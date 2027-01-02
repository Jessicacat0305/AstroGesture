// Jupiter: you hang in a canyon between towers of cloud, with the wall of the Great Red Spot far off to the right
import * as THREE from 'three';
import { clamp, damp, loadColor, reducedMotion } from '../helpers.js';
import { listed } from './bake.js';
import { direction, rad, randomFrom } from './detail.js';
import { COVERED, GLOBE, makeClouds, SHARP } from './clouds.js';
import { buildSky, ringDirection, RING_OBSERVER } from './sky.js';
import { passingGrains } from './weather.js';

const IO = direction(.05, .235), EUROPA = direction(.235, .215), RING_NORMAL = new THREE.Vector3(-.24,.73,.64).normalize(), UP = [-50, 34];

// The towers, in kilometres: where, how wide, how high above your eyes, and how far they lean with the wind
const TOWERS = [
    [-25, -27, 8, 12, 2], [-40, -58, 12, 21, 5], [-66, -112, 19, 24, 8], [-21, -92, 8, -4, 3],
    [31, -36, 8.5, -3, 3], [44, -62, 11, 7, 5], [4, -176, 11, 9, 7], [-44, -205, 24, 17, 9], [42, -120, 10, -2, 4],
    [38, 4, 9, 9, 2], [-34, 8, 10, 6, 2], [14, 38, 9, 14, 3], [-20, 56, 13, 20, 4], [84, 24, 19, 16, 5], [-84, 14, 19, 21, 5], [60, 96, 22, 19, 6],
];
const SPOT = 'vec3(294.,235.,-170.)', OVAL = 'vec3(66.,64.,-276.)';   // the Great Red Spot and a white oval: storms with walls (x, how wide, z), and we see their near sides
function puffs() {
    const rand = randomFrom(77), list = [], put = (x, y, z, r) => list.push(x, y, z, r);
    for (const [x, z, wide, top, lean] of TOWERS) {
        const base = -38, n = 5 + Math.round(wide / 4);
        for (let i = 0; i < n; i++) {   // the trunk
            const k = i / (n - 1), y = base + (top - wide * .8 - base) * k, r = wide * (1.5 - .72 * k + .10 * Math.sin(k * 9 + x));
            put(x + lean * k * k + (rand() - .5) * wide * .35, y, z + (rand() - .5) * wide * .35, r);
        }
        for (let i = 0; i < 7; i++) {   // heads that boil up out of it
            const a = i * 2.4 + rand(), far = wide * (.35 + .5 * rand()), r = wide * (.34 + .26 * rand());
            put(x + lean + Math.cos(a) * far, top - r - wide * (.1 + .9 * rand()) * (i ? 1 : .05), z + Math.sin(a) * far, r);
        }
    }
    return new Float32Array(list);
}

const SHAPE = `uniform sampler2D puffs;
float join(float a,float b,float k){ float h=max(k-abs(a-b),0.)/k; return min(a,b)-h*h*k*.25; }
vec2 shape(vec3 p){
  float d=30.; int n=textureSize(puffs,0).x; for(int i=0;i<n;i++){ vec4 b=texelFetch(puffs,ivec2(i,0),0); d=join(d,length(p-b.xyz)-b.w,b.w*.3+.6); }
  vec2 q=p.xz; float broad=texture(grains,vec3(q*vec2(.0052,.0104),.31)).b, mounds=texture(grains,vec3(q*.017,.73)).r, gaps=texture(grains,vec3(q*vec2(.007,.012)+.37,.11)).b;
  float well=exp(-dot((q-vec2(3.,-44.))/vec2(15.,17.),(q-vec2(3.,-44.))/vec2(15.,17.)));
  float top=-21.+(broad-.5)*16.+(mounds-.6)*9., thick=6.+(gaps-.44)*34.-well*26., floor_=abs(p.y-top+thick*.5)-thick*.5;
  return vec2(join(d,floor_,6.),smoothstep(-2.,6.,floor_)); }`;

// Jupiter's air: thin and dark above you, and glowing with dust and ammonia ice towards the horizon. The sky and the clouds share it
const AIR = `
uniform float gloom; uniform vec2 shade;
float clear(vec3 ray,float t){ float u=ray.y/26.; return exp(-.0034*(u>1e-4?(1.-exp(-u*t))/u:t*(1.+min(-u*t,1.5)*.2))); }
vec3 haze(vec3 ray){ float c=max(dot(ray,sun),0.), low=exp(-max(ray.y,0.)*7.); return (mix(vec3(.026,.046,.090),vec3(.44,.30,.20),low)*(1.-.62*smoothstep(0.,.42,-ray.y))+vec3(.66,.36,.15)*(.50*pow(c,6.)*low+.8*pow(c,40.)))*mix(vec3(1.),vec3(.16,.20,.27),gloom); }`;

const LOOK = `
const vec3 SPOT=${SPOT}, OVAL=${OVAL};
// The wall of such a storm stands in terraces, each set back from the one below
float wall(vec3 p,vec3 s,float top){ float y=p.y+5.; return max(length(p.xz-s.xz)-s.y+4.+y*.62+3.4*sin(y*.62),p.y-top); }
void further(vec3 p,inout vec4 f){ if(dot(p.xz,p.xz)<9000.) return; float w=wall(p,SPOT,21.), o=wall(p,OVAL,8.); bool pale=o<w; w=min(w,o);
  if(w<f.r){ vec2 n=normalize(p.xz-(pale?OVAL:SPOT).xz); f=vec4(w,smoothstep(-.25,.35,dot(n,normalize(sun.xz))),.62,pale?-2.:-1.); } }
float cloud(vec3 p,float far,float base,vec4 f,int fine){
  if(base>6.) return base-3.4;
  vec3 w=vec3(time*.055,0.,time*.02);
  if(f.a<0.){ vec2 q=p.xz-SPOT.xz; p=vec3(atan(q.y,q.x)*SPOT.y*.42-time*.5,p.y*1.6,length(q)*.7); }   // it turns
  float big=max(.43,textureLod(grains,(p-w-vec3(0.,time*.05,0.))/29.,0.).r), d=base-(big-.56)*(f.a<0.?6.:mix(3.2,7.,f.a));
  if(d>1.5||fine==0) return d-.3;
  d-=(textureLod(grains,(p.zxy-w.zxy*1.6-vec3(0.,0.,time*.04))/9.3+.2,0.).g-.60)*1.9;
  if(fine>1&&far<100.&&d<.5) d-=(textureLod(grains,(p.yzx-w.yzx*2.)/2.7+.6,0.).g-.58)*.72*(1.-far/100.);
  return d;
}
vec3 lit(vec3 p,vec3 ray,float far,vec4 f,float tau,float d,float base,vec4 hand){
  float c=dot(ray,sun), strata=textureLod(grains,vec3(p.x*.004,p.y*.021,p.z*.004)+.4,0.).b-.5, y=p.y+strata*26.;
  vec3 tint=mix(vec3(.40,.115,.048),vec3(.74,.37,.165),smoothstep(-34.,-16.,y)); tint=mix(tint,vec3(.97,.82,.62),smoothstep(-15.,5.,y));
  if(f.a<-1.5) tint=mix(vec3(.70,.50,.33),vec3(1.,.93,.78),smoothstep(-.2,.3,strata+.2*sin(p.y*.9)));
  else if(f.a<0.) tint=mix(vec3(.62,.17,.075),vec3(.93,.50,.29),smoothstep(-.25,.3,strata+.2*sin(p.y*.9)));
  tint=mix(tint,vec3(.42,.115,.045),.85*smoothstep(.15,.7,hand.r));   // under the white tops it is rust
  // The round shadow of Amalthea, the little moon inside Io's orbit, runs over the cloud tops
  vec2 under=p.xz-sun.xz*(p.y/sun.y)-shade; float eclipse=1.-.93*(1.-smoothstep(21.,30.,length(under*vec2(1.,.7))));
  float sunny=eclipse*max(f.g,smoothstep(.1,.6,hand.r)*.5), s=scatter(tau,c);
  vec3 light=vec3(1.,.80,.55)*1.42*s/(1.+.22*s)*sunny*(1.-.86*gloom);
  // The shaded side: blue from the sky above, and warm from the sunlit cloud across the canyon
  float above=openness(p,vec3(0.,1.,0.),far,base,f), across=openness(p,normalize(vec3(-sun.x,.1,-sun.z)),far,base,f);
  light*=(.40+.60*min(1.,(above+across)*.72))*mix(.74,1.,smoothstep(-1.,.3,c));   // creases are darker, even with the Sun behind you
  light+=(1.-.5*gloom)*(vec3(.066,.104,.172)*above*(.35+.65*f.b)*smoothstep(-45.,10.,p.y)+vec3(.115,.060,.029)*across*(.3+.7*f.b));
  // What your finger opened still glows from it, like the inside of an ember
  if(hand.a>.01) light+=vec3(.62,.30,.11)*hand.a*pow(openness(p,normalize(vec3(0.,.8,0.)-ray),far,base,f),1.5)*smoothstep(-.3,.5,hand.r);
  return (light+lamplight(p,far,base,f))*tint;
}`;

const SKY = COVERED + AIR.replaceAll('sun)', 'sunDir)') + `
uniform vec3 ringNormal,ringObserver,io,europa; uniform sampler2D portrait; uniform float near;   // near: how close you have come to Io
${GLOBE + SHARP}
vec3 moon(vec4 g,vec3 m,float which,inout float hides){ if(g.a<=0.) return vec3(0.); vec3 r=normalize(cross(vec3(0.,1.,0.),m)); vec2 q=vec2(dot(g.xyz,r),dot(g.xyz,cross(m,r)))*.47+.5;
  vec2 at=vec2((q.x+which)*.25,q.y); vec3 c=textureLod(portrait,at,2.).rgb; hides=max(hides,g.a);
  // Close to, the photograph is soft. So its edges are frayed and drawn sharper, and it gets flows and frost too fine for it to show
  if(near>0.&&which<.5){ vec2 k=q+(vec2(hills(q*38.),hills(q*38.+9.))-.5)*.016+(vec2(hills(q*110.+3.),hills(q*110.+21.))-.5)*.007; float fine=hills(q*60.)*.55+hills(k*150.+7.)*.45, flow=smoothstep(.56,.70,hills(k*26.+4.))*smoothstep(.45,.62,hills(k*70.));
    vec3 a=sharp(portrait,vec2((k.x+which)*.25,k.y)).rgb, b=textureLod(portrait,vec2(k.x*.25,k.y),2.5).rgb; a=max(a+(a-b)*.75,a*.25); a*=(.62+.76*fine)*(1.-.35*flow); c=mix(c,a,near); } return g.a*c*(smoothstep(-.02,.5,dot(g.xyz,sunDir))*3.6+vec3(.24,.19,.14)); }   // its night is lit by Jupiter
// Io throws sulphur up 300 km high, a sixth of its own size. It falls back all round like the water of a fountain, and the Sun shines through it
vec3 plume(vec3 ray){ vec3 side=normalize(cross(io,vec3(0.,1.,0.))); vec2 p=vec2(dot(ray,side),dot(ray,cross(side,io)))/sin(.0115), up=vec2(-.853,.522); float h=dot(p,up)-.985, w=abs(dot(p,vec2(-up.y,up.x))), top=.19*(1.-w*w/.030), d=h-top;
  float veil=exp(-max(d,0.)*130.)*exp(-max(-d,0.)*16.)*smoothstep(-.05,.03,top), jet=exp(-w*w/(.0006+.006*max(h,0.)))*exp(-max(h,0.)*9.)*.6*smoothstep(-.1,0.,h)*smoothstep(.02,-.05,d); return vec3(.34,.50,.95)*(veil+jet)*smoothstep(1.,1.012,length(p))*(.75+.5*noise2(p*60.+vec2(0.,-time*.6))); }
vec3 worldSky(vec3 ray,float angle){
  // First what the card works out from the dots beside this one, because some of those may be covered
  float along=dot(ray,ringNormal); vec3 ring=ringObserver-ray*dot(ringObserver,ringNormal)/min(along,-.00001); float r=length(ring), fine=fwidth(r); vec4 a=globe(ray,io,.0115), b=globe(ray,europa,.0078);
  if(covered()) return vec3(0.);
  vec3 col=vec3(.004,.006,.012)+vec3(1.,.80,.52)*(1.6*exp(-angle*130.)+.30*exp(-angle*26.));
  col+=vec3(.06,.045,.031)*smoothstep(1.735,1.795,r)*(1.-smoothstep(1.797,1.806,r))*(.8+.2*sin(r*900.)*(1.-smoothstep(.001,.004,fine)))*smoothstep(-.018,.064,ray.y)*step(along,-.00001);
  // Far below the gaps lies an older, darker deck
  if(ray.y<-.01){ float t=74./-ray.y; vec2 p=ray.xz*t*vec2(.011,.034)+vec2(time*.012,0.); p.y+=(hills(p*.5)-.5)*2.6; float n=hills(p+vec2(hills(p*1.7+3.)*1.5,0.)), up=hills(p+vec2(hills(p*1.7+3.)*1.5,0.)+normalize(sunDir.xz)*.16);
    col=mix(vec3(.040,.010,.006),vec3(.40,.118,.040),smoothstep(.22,.78,n))*clamp(1.+(n-up)*5.,.25,2.2); return mix(haze(ray),col,clear(ray,t)); }
  float hides=0.; vec3 moons=moon(a,io,0.,hides)+moon(b,europa,1.,hides); if(near>0.) moons+=plume(ray)*near;
  return mix(haze(ray)*(1.-.6*near),col*(1.-hides)+moons*1.25,clear(ray,6000.));
}`;

// --- Lightning ---
// Hold still and charge gathers in a cloud near your finger: it begins to glow from inside, brighter and brighter, until it strikes. The cloud goes on glowing while the next one gathers, somewhere else and a little further out.
// A picture that flashes more than three times in a second can bring on a seizure (WCAG 2.3.1). So a strike is two flashes, at least REST seconds go by before the next, and all else that shines here comes and goes softly
const FINGER = 0, EMBER = new THREE.Vector3(1.9, 1.02, .42), BOLT = new THREE.Vector3(10, 11.3, 14.5), FAR_OFF = [[-38, -14, -96], [52, -16, -70], [8, -22, -128], [-70, -8, -90], [30, -20, 10], [-20, -16, 40]];
const FIRST = .72, REST = 1.05, GLOW = 2.6;   // seconds: from holding still to the first strike, between two of them at the least, and how long a cloud glows afterwards
// The bolt from the cloud to your fingertip: a crooked line that forks, drawn anew each time
const TWIGS = 150, BOLT_V = `attribute vec3 to; attribute vec2 corner; attribute float wide; uniform float tall; varying float vSide, vWide;
void main(){ vec4 a=projectionMatrix*viewMatrix*vec4(cameraPosition+position,1.), b=projectionMatrix*viewMatrix*vec4(cameraPosition+to,1.); vec2 k=vec2(projectionMatrix[1][1]/projectionMatrix[0][0],1.), d=normalize((b.xy/b.w-a.xy/a.w)*k+1e-6); gl_Position=corner.x<.5?a:b;
  gl_Position.xy+=(vec2(-d.y,d.x)*corner.y+d*(corner.x*2.-1.)*.5)/k*wide*(2.4/tall*2.)*gl_Position.w*1.5; vSide=corner.y; vWide=wide; }`;
function makeBolt({ group, renderHeight }, rand) {
    const geometry = new THREE.BufferGeometry(), from = new Float32Array(TWIGS * 12), to = new Float32Array(TWIGS * 12), wide = new Float32Array(TWIGS * 4), corner = new Float32Array(TWIGS * 8), index = [];
    for (let i = 0; i < TWIGS; i++) { corner.set([0, -1, 0, 1, 1, -1, 1, 1], i * 8); index.push(...[0, 1, 2, 2, 1, 3].map(k => k + i * 4)); }
    for (const [name, data, n] of [['position', from, 3], ['to', to, 3], ['wide', wide, 1], ['corner', corner, 2]]) geometry.setAttribute(name, new THREE.BufferAttribute(data, n)); geometry.setIndex(index);
    const light = { value: 0 }, mesh = new THREE.Mesh(geometry, new THREE.ShaderMaterial({ uniforms: { light, tall: renderHeight }, vertexShader: BOLT_V, fragmentShader: 'uniform float light; varying float vSide, vWide; void main(){ gl_FragColor=vec4(vec3(5.6,6.1,7.4)*light*min(1.,vWide*1.6)*max(0.,1.-vSide*vSide),1.); }',
        transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
    mesh.frustumCulled = false; mesh.renderOrder = 4; mesh.visible = false; group.add(mesh);
    const points = Array.from({ length: 33 }, () => new THREE.Vector3()), tip = new THREE.Vector3(), off = new THREE.Vector3(); let used = 0;
    const put = (a, b, w) => { if (used === TWIGS) return; for (let k = 0; k < 4; k++) { a.toArray(from, used * 12 + k * 3); b.toArray(to, used * 12 + k * 3); wide[used * 4 + k] = w; } used++; };
    // Halve it again and again, and push each middle aside by less each time
    function crooked(a, b, n, rough) {
        points[0].copy(a); points[n].copy(b);
        for (let step = n; step > 1; step /= 2) for (let i = step / 2; i < n; i += step) { const p = points[i - step / 2], q = points[i + step / 2]; points[i].addVectors(p, q).multiplyScalar(.5).add(off.set(rand() - .5, rand() - .5, rand() - .5).multiplyScalar(rough * p.distanceTo(q))); }
    }
    return {
        light, mesh,
        strike(a, b) {
            used = 0; const forks = []; crooked(a, b, 32, .42); const long = a.distanceTo(b);
            for (let i = 0; i < 32; i++) { put(points[i], points[i + 1], .55 + .45 * i / 32); if (i > 2 && i < 27 && rand() < .22) forks.push(points[i].clone(), tip.subVectors(b, points[i]).normalize().multiplyScalar(long * (.16 + .26 * rand())).add(off.set(rand() - .5, rand() - .5, rand() - .5).multiplyScalar(long * .42)).add(points[i]).clone()); }
            for (let i = 0; i < forks.length; i += 2) { crooked(forks[i], forks[i + 1], 16, .5); for (let k = 0; k < 16; k++) put(points[k], points[k + 1], .46 * (1 - k / 20)); }
            geometry.setDrawRange(0, used * 6); for (const name of ['position', 'to', 'wide']) geometry.attributes[name].needsUpdate = true;
        },
    };
}

function storm(world, clouds, list, gloom) {
    const { finger, weather } = world, { lamps, hues } = clouds, rand = randomFrom(19), at = new THREE.Vector3(), way = new THREE.Vector3(), side = new THREE.Vector3();
    const flashes = lamps.slice(1).map(() => ({ age: 9, lead: 0, second: 0, size: 0, power: 0, left: 1, soft: false, shine: 0 })), bolt = makeBolt(world, randomFrom(5)), mine = new THREE.Vector3(), cloud = new THREE.Vector3();
    let coming = null, struck = null, glow = 0, next = 0, held = 0, mutter = 0, natural = false, reach = 30;
    // How far off the cloud is in that direction
    function distance(ray) {
        let t = 2;
        for (let i = 0; i < 48 && t < 240; i++) {
            let d = ray.y * t + 25; for (let k = 0; k < list.length; k += 4) d = Math.min(d, Math.hypot(ray.x * t - list[k], ray.y * t - list[k + 1], ray.z * t - list[k + 2]) - list[k + 3]);
            if (d < 1.4) break; t += Math.max(d - 1, .6);
        }
        return Math.min(t, 240);
    }
    // Takes the lamp that shines least. lead: for how many seconds the cloud gathers charge first. soft: sheet lightning far inside, which swells and dies away
    function strike(place, size, power, lead = 0, soft = false) {
        const f = flashes.reduce((a, b) => b.shine < a.shine && b !== coming || a === coming ? b : a); if (f === struck) { struck = null; bolt.mesh.visible = false; }
        lamps[flashes.indexOf(f) + 1].copy(place); return Object.assign(f, { age: -lead, lead, second: .09 + .07 * rand(), size, power, left: 1, soft });
    }
    // A place inside the nearest cloud round about there, for that is where it shows best. from, to: how far beside your finger, in radians. Your hand hides what is nearer, and what is straight below
    function near(from, to, deep) {
        let best = 999;
        for (let i = 0; i < 9; i++) { side.set(rand() - .5, rand() * .65 - .15, rand() - .5); side.addScaledVector(finger.ray, -side.dot(finger.ray)).setLength(from + (to - from) * rand()).add(finger.ray).normalize(); const t = distance(side) + (side.y < finger.ray.y - .06 ? 400 : 0); if (t < best) { best = t; way.copy(side); } }
        return at.copy(way).multiplyScalar(Math.min(best, 120) + deep);
    }
    const gather = lead => { const to = near(.20, .34 + .05 * Math.min(held, 4), 2 + 3 * rand()); coming = strike(to, (5.5 + to.length() * .2) * (.85 + .4 * rand()), (1.1 + .4 * rand()) * clamp(to.length() / 55, .42, 1), lead); };   // a cloud close by would be nothing but white
    // The bolt comes out of the cloud to your finger, and another cloud behind it lights up with it
    function land(f) {
        const i = flashes.indexOf(f) + 1; cloud.copy(lamps[i]).setLength(100);
        if (!reducedMotion && cloud.angleTo(finger.ray) > .05) { bolt.strike(cloud, mine.copy(finger.ray).multiplyScalar(100)); struck = f; }
        const to = near(.3, .6, 9); strike(to, 6 + to.length() * .2, .42).second = f.second; coming = null;
    }
    return { arrive() { for (const f of flashes) f.age = 9; coming = struck = null; natural = bolt.mesh.visible = false; glow = next = held = mutter = gloom.value = 0; }, update(dt) {
        const { touching } = finger, still = touching ? finger.still : 0, holds = still > .22; glow = damp(glow, touching ? 1 : 0, touching ? 9 : 4, dt);
        if (touching) { reach = damp(reach, distance(finger.ray), 14, dt); lamps[FINGER].set(0, 0, 0, 0).copy(at.copy(finger.ray).multiplyScalar(reach * .93 - .6)); }
        lamps[FINGER].w = glow < .01 ? 0 : 2 + reach * .13; hues[FINGER].copy(EMBER).multiplyScalar(glow);
        // The storm's own lightning, far off. While yours is going on it is only heard
        const own = reducedMotion ? 0 : weather.flash.value; if (own > .05 && !natural && !holds) strike(at.fromArray(FAR_OFF[Math.floor(rand() * FAR_OFF.length)]), 15, .8); natural = own > .02;
        next -= dt;
        if (holds) { held = Math.min(held + dt, 5); if (!coming) gather(Math.max(next, held > dt ? REST + .4 * rand() : FIRST)); if (held > 1) mutter = 2.6; }
        else { held = 0; if (mutter > 0) { mutter -= dt; if (next < 0) { const to = near(.1, .3 + .1 * (2.6 - mutter), 7); strike(to, 6 + to.length() * .17, .16 * mutter, 0, true); next = .9 + .5 * rand(); } } }
        gloom.value = damp(gloom.value, still > .3 ? 1 : 0, still > .3 ? 2.1 : .8, dt);   // the storm takes the Sun away while it gathers
        let bright = own * .3; const pulse = a => a < 0 ? 0 : Math.min(1, a * 60) * Math.exp(-a * 15);
        flashes.forEach((f, i) => {
            const waits = f.age < 0; if (f === coming && !holds) { f.left *= Math.exp(-dt * 5); if (f.left < .03) { f.age = 9; coming = null; } } else { f.age += dt; f.left = Math.min(1, f.left + dt * 3); }   // move on, and the charge drains away again
            if (waits && f.age >= 0 && f === coming) { land(f); next = REST; }
            const { age } = f, calm = f.soft || reducedMotion, sharp = calm ? 0 : pulse(age) + .8 * pulse(age - f.second), charge = f.lead ? age < 0 ? .16 * (1 + age / f.lead) ** 2 : .16 * Math.exp(-age * 5) : 0;
            f.shine = age > GLOW ? 0 : (charge + (age < 0 ? 0 : calm ? .5 * Math.sin(Math.min(age / 1.2, 1) * Math.PI) : sharp + .42 * Math.min(1, age * 60) * Math.exp(-age * 1.9))) * f.power * f.left;
            if (f === struck) { const k = 1 - age / .9; bolt.mesh.visible = k > 0; bolt.light.value = k > 0 ? (sharp + .30 * k) * k : 0; if (k <= 0) struck = null; }
            lamps[i + 1].w = f.shine < .003 ? 0 : f.size; hues[i + 1].copy(BOLT).multiplyScalar(f.shine); bright = Math.max(bright, sharp * f.power * .8);
        });
        weather.flash.value = Math.min(1, bright);
    } };
}

export default {
    kind: 5, clouds: true, caption: 'Above Jupiter', detail: 'Its bands are clouds of ammonia and water.', tint: 0xc3926c,
    readings: ['About −110 °C at the cloud tops', 'About 240% of your Earth weight', 'Winds reach about 600 km/h in major storms', '9 h 56 min'],
    sunNote: 'About one-fifth as wide as from Earth', sun: direction(-.30,.205), sunSize: rad(.051), pitch: -.11, minPitch: -.62, height: 0, way: { from: 1470, glide: 1.1, eye: 60, air: { lit: [1.34, .95, .60], deep: [.42, .23, .12], blaze: [2.6, 1.0, .75] } }, fov: 53,
    *build(world) {
        const { landmarks } = world, gloom = { value: 0 }, shade = { value: new THREE.Vector2(-999, 0) }, near = { value: 0 }, look = { direction: IO, wide: 3.1 }, heard = { rub: 0 }, sky = buildSky(world, SKY, { gloom, shade, near, io: { value: IO }, europa: { value: EUROPA }, portrait: { value: listed(loadColor('./textures/jupiter_moons.jpg')) }, ringNormal: { value: RING_NORMAL }, ringObserver: { value: RING_OBSERVER } });
        landmarks.push(
            { name: 'Great Red Spot', note: 'Jupiter’s long-lived storm', direction: direction(.36, .07) },
            { name: 'White oval', note: 'A pale high-pressure storm', direction: direction(.185, .005) },
            { name: 'Main ring', note: 'A faint sheet of dust', direction: ringDirection(1.76, .015, RING_NORMAL) },
            { name: 'Io', note: 'The most volcanically active world', direction: IO, size: .0115 },
            { name: 'Europa', note: 'An ocean beneath ice', direction: EUROPA, size: .0078 },
        );
        passingGrains(world.group, world.weather, world.renderHeight); yield;
        const list = puffs(), data = listed(new THREE.DataTexture(list, list.length / 4, 1, THREE.RGBAFormat, THREE.FloatType)); data.needsUpdate = true;
        const clouds = yield* makeClouds(world, { shape: SHAPE, air: AIR, look: LOOK, up: UP, uniforms: { gloom, shade, puffs: { value: data } } }), thunder = storm(world, clouds, list, gloom);
        Object.assign(sky.material.uniforms, clouds.over);   // the sky leaves out what the clouds hide
        return { sky, wonders: [look], heard, draws: ray => ray.y < .11, warm: clouds.warm, arrive() { clouds.arrive(); thunder.arrive(); }, update(dt, time, camera) { near.value = look.near ?? 0; heard.rub = clouds.rub(.3); const way = (time + 52) % 64 - 32; shade.value.set(way * 9, -95 - way * 1.5); thunder.update(dt); clouds.update(dt, time, camera); } };
    },
};
