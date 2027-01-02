// Uranus: you float in cyan haze with almost nothing in it. Your finger sends ripples through it. Hold still and it clears, and diamonds rain past you, one of them into your hand
import * as THREE from 'three';
import { clamp, damp, reducedMotion } from '../helpers.js';
import { brief } from '../shaders.js';
import { brush, dab, mixPaint, picture } from './bake.js';
import { GLOBE, POINTS } from './clouds.js';
import { direction, rad, randomFrom } from './detail.js';
import { buildSky, ringDirection, RING_OBSERVER } from './sky.js';

const RING_NORMAL = new THREE.Vector3(.28, .77, .60).normalize(), SUN = direction(-.36, .10);
const MOONS = [['Titania', 'Uranus’s largest moon', .24, .25, .105], ['Miranda', 'A small moon with giant cliffs', -.18, .185, .109], ['Ariel', '', .77, .265, .169], ['Oberon', '', -1.08, .35, .078]].map(([name, note, yaw, pitch, size]) => ({ name, note, direction: direction(yaw, pitch), size: rad(size) }));
// The narrow rings, from their real distances in radii of Uranus: 6, 5, 4, alpha, beta, eta, gamma, delta and epsilon, with how wide each is drawn and how dense it is
const RINGS = [[1.637, .0006, .5], [1.652, .0006, .5], [1.666, .0006, .5], [1.750, .0010, .7], [1.786, .0010, .7], [1.846, .0006, .5], [1.863, .0008, .8], [1.890, .0010, .8], [2.000, .0034, 1]];

// --- The haze ---
const SKY = GLOBE + POINTS + `
uniform vec3 ringNormal,ringObserver,finger; uniform vec4 moons[4],hole,glint; uniform float warm; uniform sampler2D ripples;
// One deck in the haze: how thick it is there, and how much its near side leans towards the Sun
vec2 deck(vec2 q,float seed){ q=q*vec2(.34,.52)+vec2(time*.010,seed); float a=hills(q), b=hills(q+sunDir.xz*.16); return vec2(smoothstep(.34,.70,a),clamp((a-b)*3.2,-1.,1.)); }
vec3 worldSky(vec3 ray,float angle){
  // Ripples: haze a little thicker and thinner, lit on the side that faces the Sun
  vec4 wave=texture2D(ripples,vec2(atan(ray.x,-ray.z)*.15915494+.5,asin(clamp(ray.y,-1.,1.))*.31830989+.5)); float yaw=atan(ray.x,-ray.z); vec3 east=vec3(cos(yaw),0.,sin(yaw)), up=cross(east,ray);
  vec2 to=vec2(dot(sunDir,east),dot(sunDir,up)); float side=dot(wave.ba,to/(length(to)+.25)), steep=min(dot(wave.ba,wave.ba),.5); side/=1.+abs(side)*1.5;
  float far=acos(clamp(dot(ray,hole.xyz),-1.,1.)), clear=hole.w>0.?1.-smoothstep(hole.w-.55,hole.w,far+wave.r*3.):0., h=ray.y;
  // What lies behind it
  vec2 own; float star=points(ray,130.,.022,70.,own); vec3 col=vec3(.002,.008,.018)+mix(vec3(1.,.88,.74),vec3(.74,.88,1.),own.y)*star*(.3+1.4*own.y*own.y);
  for(int i=0;i<4;i++){ vec4 g=globe(ray,moons[i].xyz,moons[i].w*1.6); col=mix(col,vec3(1.,1.04,1.06)*(smoothstep(-.05,.9,dot(g.xyz,sunDir))*2.4+.18),g.a); }
  float along=dot(ray,ringNormal); vec3 ring=ringObserver-ray*dot(ringObserver,ringNormal)/min(along,-.00001); float r=length(ring), fine=max(fwidth(r),.0002), dust=0.;
  if(along<0.&&r<2.1&&r>1.6){ ${RINGS.map(([at, wide, much]) => `{ float x=(r-${at.toFixed(4)})/(${wide.toFixed(4)}+fine*.75); dust+=${much.toFixed(2)}*${(wide * 2).toFixed(4)}/(${(wide * 2).toFixed(4)}+fine)*exp(-x*x); }`).join(' ')} }
  col+=vec3(.50,.62,.66)*dust*(.55+1.6*exp(-angle*3.));
  // Below, where it has cleared: deeper and deeper air, with a few thin white clouds of methane far down
  if(h<0.){ vec2 q=ray.xz/max(-h,.03); float band=hills(q*vec2(.35,.7)+vec2(time*.004,3.)), wisp=smoothstep(.52,.95,band+.35*(hills(q*vec2(1.5,2.1)+vec2(time*.010,9.)+band*2.)-.5)); vec3 down=mix(vec3(.022,.150,.200),vec3(.002,.022,.044),smoothstep(0.,.62,-h)); col=mix(down*(.8+.4*band)+vec3(.20,.42,.45)*wisp*smoothstep(.03,.25,-h)*.55,col,smoothstep(-.012,0.,h)); }
  // The haze itself: a veil that is thickest along the horizon. Cleared, only a thin band of it is left there
  float thick=mix(1.05+3.4*exp(-max(h,0.)*3.4)+1.4*smoothstep(.1,-.5,h),.012+2.3*exp(-abs(h+.01)*19.)+.20*exp(-abs(h)*5.),clear)*(1.+.55*side), veil=1.-exp(-max(thick,0.));
  float low=exp(-abs(h+.03)*2.6), c=max(cos(angle),0.); vec3 haze=mix(vec3(.062,.285,.365),vec3(.215,.585,.640),low)*mix(1.,.80,smoothstep(0.,-.7,h));
  haze+=vec3(.20,.36,.33)*(.42*pow(c,5.)*low+.80*pow(c,46.)); haze*=1.+(hills(vec2(ray.x*1.3+ray.z*.8+time*.004,h*15.))-.5)*.10*low; haze*=1.+side*2.2+steep*.7;
  // Three soft decks drift by, two below you and one above, and between them it is darker the deeper you look
  if(clear<1.){ float a=abs(h), seen=(1.-clear)*smoothstep(.02,.22,a); vec2 q=ray.xz/max(a,.02);
    if(h<0.){ vec2 near=deck(q*1.3,3.), deep=deck(q*3.4+1.7,11.); haze=mix(haze,haze*vec3(.14,.34,.44),seen*(1.-.55*deep.x)*(1.-.75*near.x)*.85); haze*=1.+seen*(.26*deep.y+.46*near.y*near.x); haze+=vec3(.035,.060,.055)*near.x*seen; }
    else { vec2 high=deck(q*1.1,23.); haze*=1.+seen*(.24*high.y+.20*(high.x-.5)); } }
  haze+=vec3(1.,.50,.20)*warm*(.16*exp(-acos(clamp(dot(ray,finger),-1.,1.))*13.)*(1.+2.*side));   // your hand lights the haze round it
  col=mix(col,haze,veil)+vec3(1.,.97,.90)*(.9*exp(-angle*190.)+.16*exp(-angle*34.))*mix(1.,.8,clear);
  if(glint.w>0.){ vec3 o=ray-glint.xyz; col+=vec3(.90,1.,1.)*glint.w*exp(-dot(o,o)*380000.); }   // a diamond far off, for a moment
  return max(col,0.);
}`;

// --- Ripples ---
// A map of the directions round you. r: how dense the haze is there, more or less than usual, g: how fast that changes, b and a: how it slopes to the east and up. It moves as waves do, and they run through each other. Towards the poles of the map they die down
const SIZE = [1024, 512], SPEED = .30, WAVES = `uniform sampler2D was; uniform vec3 tip, tail; uniform float push, dt, keep;
vec4 see(ivec2 p){ return texelFetch(was,ivec2((p.x+${SIZE[0]})%${SIZE[0]},clamp(p.y,0,${SIZE[1] - 1})),0)*keep; }
void main(){ ivec2 p=ivec2(gl_FragCoord.xy); vec2 at=gl_FragCoord.xy/vec2(${SIZE[0]}.,${SIZE[1]}.); float yaw=(at.x-.5)*6.2831853, up=(at.y-.5)*3.14159265, wide=1./max(cos(up),.60); const float STEP=${(Math.PI / SIZE[1]).toFixed(7)};
  vec4 c=see(p), e=see(p+ivec2(1,0)), w=see(p-ivec2(1,0)), n=see(p+ivec2(0,1)), s=see(p-ivec2(0,1)); vec2 lap=((e.rg+w.rg-2.*c.rg)*wide*wide+n.rg+s.rg-2.*c.rg)/(STEP*STEP);
  vec3 v=vec3(sin(yaw)*cos(up),sin(up),-cos(yaw)*cos(up)), a=tip-tail; float k=clamp(dot(v-tail,a)/max(dot(a,a),1e-8),0.,1.), r=length(v-tail-a*k)/.022;
  float speed=c.g+dt*(${(SPEED * SPEED).toFixed(4)}*lap.r+.00012*lap.g-.42*c.g-push*(1.-r*r)*exp(-r*r)), high=(c.r+dt*speed)*(1.-dt*(.30+12.*smoothstep(1.,1.3,abs(up))));
  gl_FragColor=clamp(vec4(high,speed,vec2((e.r-w.r)*wide,n.r-s.r)/(2.*STEP)),-3.,3.); }`;
function makeRipples({ finger }) {
    const pages = [0, 1].map(() => picture(...SIZE, { wrapT: THREE.ClampToEdgeWrapping })), u = { was: { value: null }, tip: { value: new THREE.Vector3(0, 0, -1) }, tail: { value: new THREE.Vector3(0, 0, -1) }, push: { value: 0 }, dt: { value: 1 / 120 }, keep: { value: 1 } }, wave = brush(WAVES, u), seen = { value: pages[0].texture };
    const from = new THREE.Vector3(), to = new THREE.Vector3(); let owed = 0, rest = 0, touched = false, beat = 0;
    const step = () => { u.was.value = pages[0].texture; dab(pages[1], wave); pages.reverse(); seen.value = pages[0].texture; };
    return {
        seen, ready: () => mixPaint([[wave, pages[1]]]), warm: step,
        arrive() { u.push.value = u.keep.value = rest = owed = 0; touched = false; step(); u.keep.value = 1; },   // the haze lies still again
        update(dt) {
            if (finger.touching && !touched) { from.copy(finger.ray); beat = 0; } touched = finger.touching; rest = touched ? 14 : rest - dt; if (rest <= 0) return;
            // A finger that moves skips over it like a stone over water; one that stays still taps, softer and softer
            beat += dt; const still = Math.exp(-finger.still * .7) * Math.max(0, Math.sin(beat * 7)) ** 2 * 7, hard = touched ? Math.min(finger.speed, 1.3) * 42 * Math.max(0, Math.sin(beat * 17)) + still : 0, steps = Math.min(8, Math.floor((owed += dt) * 120)); owed = Math.min(owed - steps / 120, 1 / 120);
            to.copy(finger.ray); for (let i = 1; i <= steps; i++) { u.tail.value.lerpVectors(from, to, (i - 1) / steps); u.tip.value.lerpVectors(from, to, i / steps); u.push.value = hard; step(); } if (steps) from.copy(to);
        },
    };
}

// --- Diamonds ---
// Rough ones, as they grow: octahedra with their edges and corners cut. Light is followed through each of them for real: bent on its way in, thrown back inside from facet to facet, and split into colours on its way out
const MANY = matchMedia('(pointer: coarse)').matches ? 46 : 84, GIFT = MANY - 1, REACH = 2.3;   // the last one is for your hand. REACH: how far off it hangs
const STONE = `uniform float clear, warm; varying vec3 vPoint; flat varying vec3 vFrom, vUp, vSun, vHand; flat varying vec4 vTurn; flat varying vec2 vHow; varying vec2 vFlat;
const float A=.57735, B=.70711; const vec4 CUT[13]=vec4[13](vec4(A,A,A,.577),vec4(-A,A,A,.560),vec4(A,-A,A,.590),vec4(A,A,-A,.570),vec4(1.,0.,0.,.80),vec4(0.,1.,0.,.86),vec4(0.,0.,1.,.82),vec4(B,B,0.,.665),vec4(B,-B,0.,.650),vec4(B,0.,B,.660),vec4(B,0.,-B,.672),vec4(0.,B,B,.655),vec4(0.,B,-B,.668));
// What a diamond sees round it: the dark above, the bright band of haze, the Sun, and your hand
vec3 around(vec3 d){ float h=dot(d,vUp), s=max(dot(d,vSun),0.), w=max(dot(d,vHand),0.); return mix(vec3(.004,.020,.034),vec3(.30,.80,.90),exp(-abs(h+.02)*(h>0.?5.5:3.2)))*(h<0.?vec3(.55,.8,.85):vec3(1.))+vec3(1.,.95,.86)*(44.*pow(s,520.)+3.4*pow(s,70.)+.10*pow(s,6.))+vec3(1.,.46,.15)*warm*(1.5*pow(w,14.)+.05*w); }
void main(){
  float much=vHow.x; vec3 col; float cover;
  if(vHow.y<5.){ float r=length(vFlat); cover=1.-smoothstep(.35,.9,r); float g=pow(max(0.,.5+.5*sin(dot(vTurn,vec4(31.,17.,23.,11.)))),18.); col=vec3(.20,.40,.43)+(.55+.45*cos(vTurn.x*40.+vec3(0.,2.1,4.2)))*g*5.; }
  else { vec3 ray=normalize(vPoint), d=ray+2.*cross(-vTurn.xyz,cross(-vTurn.xyz,ray)+vTurn.w*ray), n=vec3(0.), p=vFrom; float in_=-1e9, out_=1e9;
    for(int i=0;i<13;i++){ vec3 m=CUT[i].xyz; float b=dot(m,d), a=dot(m,p), s=b<0.?-1.:1.; b=abs(b)<1e-5?1e-5*s:b; float t=(-CUT[i].w*s-a)/b, x=(CUT[i].w*s-a)/b; if(t>in_){ in_=t; n=-m*s; } out_=min(out_,x); }
    float deep=out_-in_; cover=clamp(deep/clamp(fwidth(deep),1./vHow.y,4./vHow.y)*.8+.5,0.,1.); if(cover<=0.) discard;
    float f=.172+.828*pow(max(0.,1.-max(-dot(d,n),0.)),5.); col=around(reflect(d,n))*f; vec3 left=vec3(1.-f); p+=d*max(in_,0.); d=refract(d,n,1./2.42);
    for(int k=0;k<6;k++){ float far=1e9; for(int i=0;i<13;i++){ vec3 m=CUT[i].xyz; float b=dot(m,d), s=b<0.?-1.:1., x=(CUT[i].w*s-dot(m,p))/(abs(b)<1e-5?1e-5*s:b); if(x<far&&x>-1e-3){ far=x; n=m*s; } } p+=d*far;
      vec3 back=vec3(1.), r=refract(d,-n,2.380), g=refract(d,-n,2.425), b=refract(d,-n,2.490);   // red is bent least; what isn't let out at all is thrown back whole
      if(r!=vec3(0.)){ back.r=.172+.828*pow(max(0.,1.-dot(r,n)),5.); col.r+=left.r*(1.-back.r)*around(r).r; } if(g!=vec3(0.)){ back.g=.172+.828*pow(max(0.,1.-dot(g,n)),5.); col.g+=left.g*(1.-back.g)*around(g).g; } if(b!=vec3(0.)){ back.b=.172+.828*pow(max(0.,1.-dot(b,n)),5.); col.b+=left.b*(1.-back.b)*around(b).b; }
      left*=back; if(max(left.r,left.b)<.03) break; d=reflect(d,n); }
    col+=left*around(d)*.5; }
  gl_FragColor=vec4(min(col,vec3(9.)),cover*much); }`;
const CAST = `attribute vec4 place, turn; attribute float seen; uniform vec3 sun, hand; uniform float tall; varying vec3 vPoint; flat varying vec3 vFrom, vUp, vSun, vHand; flat varying vec4 vTurn; flat varying vec2 vHow; varying vec2 vFlat;
vec3 inside(vec3 v){ vec3 q=-turn.xyz; return v+2.*cross(q,cross(q,v)+turn.w*v); }
void main(){ vec3 c=place.xyz, way=normalize(c), side=normalize(cross(way,vec3(0.,1.,0.))), up=cross(side,way); vPoint=c+(side*position.x+up*position.y)*place.w*.92; vFlat=position.xy;
  vFrom=inside(-c/place.w); vUp=inside(vec3(0.,1.,0.)); vSun=inside(sun); vHand=inside(normalize(hand*${REACH.toFixed(1)}-c+vec3(0.,-.04,0.))); vTurn=turn; vHow=vec2(seen,place.w/length(c)*tall);
  gl_Position=seen<=.002?vec4(9.,9.,9.,1.):projectionMatrix*viewMatrix*vec4(cameraPosition+vPoint,1.); }`;
// The light that the one in your hand throws: small patches, each spread from red to violet, that go round as it turns
const THROWN = `uniform float much, turned; varying vec2 vFlat;
float hump(float x){ return exp(-x*x); }
vec3 split(float x){ return vec3(hump((x-.16)*5.2)+.35*hump((x-.95)*7.),hump((x-.45)*5.2),hump((x-.78)*5.)); }
void main(){ vec3 col=vec3(0.); float r=length(vFlat); if(r>1.) discard;
  for(int i=0;i<13;i++){ float k=float(i), a=k*2.39996+turned*(i%3==0?-.55:.8)+.3*sin(k*4.), from=.20+.46*fract(k*.618), wide=.15+.19*fract(k*.37), bright=.5+.5*sin(turned*(1.1+.7*fract(k*.77))+k*1.9); vec2 d=vec2(cos(a),sin(a)); float x=dot(vFlat,d), y=dot(vFlat,vec2(-d.y,d.x))-.10*x*x*sin(k*7.);
    col+=split((x-from)/wide)*hump(y/(.006+.020*max(x,0.)))*step(0.,x)*bright*bright*(.35+.65*fract(k*.53)); }
  gl_FragColor=vec4(col*much*.75*smoothstep(1.,.7,r),1.); }`;
function makeDiamonds({ site, group, finger, renderHeight }) {
    const rand = randomFrom(57), geometry = new THREE.InstancedBufferGeometry(), sheet = new THREE.PlaneGeometry(2, 2); geometry.index = sheet.index; geometry.attributes.position = sheet.attributes.position; geometry.instanceCount = MANY;
    const attribute = (name, n) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(MANY * n), n); a.setUsage(THREE.DynamicDrawUsage); geometry.setAttribute(name, a); return a; };
    const place = attribute('place', 4), turn = attribute('turn', 4), seen = attribute('seen', 1), hand = { value: finger.ray }, warm = { value: 0 }, tall = { value: 1 };
    const mesh = new THREE.Mesh(geometry, new THREE.ShaderMaterial({ uniforms: { sun: { value: site.sun }, hand, warm, tall }, vertexShader: CAST, fragmentShader: brief(STONE), transparent: true, depthTest: false, depthWrite: false })); mesh.frustumCulled = false; mesh.renderOrder = 4; group.add(mesh);
    const much = { value: 0 }, turned = { value: 0 }, thrown = new THREE.Mesh(sheet, new THREE.ShaderMaterial({ uniforms: { much, turned }, vertexShader: 'varying vec2 vFlat; void main(){ vFlat=position.xy; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: brief(THROWN), transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending })); thrown.frustumCulled = false; thrown.renderOrder = 3; group.add(thrown);
    // With Reduce Motion they hang still, and only the one for your hand comes nearer.
    // Far ones first, so that the near ones lie over them. Those beyond NEAR were falling all along: the haze hid them
    const NEAR = 11, stones = Array.from({ length: MANY }, (_, i) => { const far = 1 - i / (MANY - 1), d = i === GIFT ? REACH : 3.1 * 22 ** (far ** 1.15); return { d, size: i === GIFT ? .165 : .09 + .22 * rand() ** 3 + d * .0009, yaw: 0, y: -99, fall: 1.35 + .6 * rand(), axis: new THREE.Vector3(rand() - .5, rand() - .5, rand() - .5).normalize(), angle: rand() * 6, spin: (.5 + 1.1 * rand()) * (rand() < .5 ? -1 : 1), on: false }; });
    const gift = stones[GIFT], at = new THREE.Vector3(), goal = new THREE.Vector3(), quaternion = new THREE.Quaternion(); const heard = { sparks: 0 }; let raining = false, age = 0, held = false, dropping = 0;   // all is silent here, but for the one that lands in your hand
    return {
        heard, get held() { return held; },
        arrive() { for (const s of stones) s.on = false; raining = held = false; much.value = warm.value = dropping = 0; },
        update(dt, clear, wanted, camera) {
            tall.value = renderHeight.value / 2 / Math.tan(rad(camera.fov / 2)); warm.value = damp(warm.value, finger.touching ? 1 : 0, 6, dt); const ahead = Math.atan2(finger.ray.x, -finger.ray.z);
            if (wanted && !raining) { age = 0; for (const s of stones) if (!s.on && s !== gift) { s.on = true; s.yaw = ahead + (rand() - .5) * (s.d > NEAR ? 2.3 : 1.7); s.y = s.d > NEAR || reducedMotion ? s.d * (rand() * 1.5 - .6) : s.d * (.72 + .9 * rand()); } } raining = wanted; if (wanted) age += dt;
            stones.forEach((s, i) => {
                if (!reducedMotion) s.angle += s.spin * dt * (s === gift && held ? .55 : 1);
                if (s === gift) {
                    goal.copy(finger.ray); goal.y += .078; goal.normalize().multiplyScalar(REACH);
                    if (!s.on && wanted && age > .9) { s.on = true; at.copy(goal); at.y += reducedMotion ? .5 : 1.9; dropping = 0; }
                    const yours = s.on && dropping === 0 && finger.touching && (held ? finger.speed < 2.2 : wanted);
                    if (yours) { const k = 1 - Math.exp(-dt * (held ? 9 : 3.2)); at.x += (goal.x - at.x) * k; at.z += (goal.z - at.z) * k; at.y += Math.max((goal.y - at.y) * k, held ? -1 : -1.9 * dt); if (!held && at.distanceTo(goal) < .05) { held = true; heard.sparks++; } }
                    else if (s.on) { held = false; if (!reducedMotion) { dropping = Math.min(dropping + dt * 2.6 + 1e-4, 2.2); at.y -= dropping * dt; } if (at.y < -REACH * 1.1 || reducedMotion && clear < .05) s.on = false; }
                } else if (s.on && !reducedMotion) {
                    s.y -= s.fall * dt; if (s.y < -s.d * .85) { s.on = wanted; s.y = s.d * (.75 + .25 * rand()); s.yaw = ahead + (rand() - .5) * 1.8; }
                }
                if (s === gift) place.setXYZW(i, at.x, at.y, at.z, s.size); else place.setXYZW(i, Math.sin(s.yaw) * s.d, s.y, -Math.cos(s.yaw) * s.d, s.size);
                quaternion.setFromAxisAngle(s.axis, s.angle); turn.setXYZW(i, quaternion.x, quaternion.y, quaternion.z, quaternion.w);
                seen.setX(i, !s.on ? 0 : s.d > NEAR || reducedMotion ? clear * clear * Math.exp(-s.d * .012) : Math.exp(-s.d * .30 * (1 - clear)));
            });
            place.needsUpdate = turn.needsUpdate = seen.needsUpdate = true; if (!raining && clear < .01) for (const s of stones) if (s.d > NEAR || reducedMotion) s.on = false;
            much.value = damp(much.value, held ? 1 : 0, held ? 2.6 : 7, dt); thrown.visible = much.value > .004; turned.value = gift.angle * 1.3;
            thrown.position.copy(camera.position).add(at); thrown.quaternion.copy(camera.quaternion); thrown.scale.setScalar(REACH * .46); mesh.visible = stones.some(s => s.on);
        },
    };
}

export default {
    kind: 6, clouds: true, caption: 'Above Uranus', detail: 'Uranus rotates almost on its side.', tint: 0x77bdbd,
    readings: ['About −195 °C', 'About 90% of your Earth weight', 'Winds up to about 900 km/h', '17 h 14 min'],
    sunNote: 'About 1/19 as wide as from Earth', sun: SUN, sunSize: rad(.014), pitch: .045, minPitch: -.62, height: 0, way: { from: 1340, glide: 1.1, eye: 60, air: { lit: [.62, 1.02, 1.06], deep: [.15, .44, .52], blaze: [1.7, 1.5, 1.9] } }, fov: 53,
    *build(world) {
        const { finger } = world, ripples = makeRipples(world), hole = { value: new THREE.Vector4(0, 0, -1, 0) }, pointed = { value: finger.ray }, warm = { value: 0 }, glint = { value: new THREE.Vector4(0, 0, -1, 0) }, ahead = new THREE.Vector3(), rand = randomFrom(91);
        const sky = buildSky(world, SKY, { ripples: ripples.seen, hole, finger: pointed, warm, glint, moons: { value: MOONS.map(m => new THREE.Vector4(...m.direction, m.size)) }, ringNormal: { value: RING_NORMAL }, ringObserver: { value: RING_OBSERVER } });
        const behind = [{ name: 'Epsilon ring', note: 'Uranus’s brightest main ring', direction: ringDirection(2, -.045, RING_NORMAL) }, ...MOONS]; world.landmarks.push(...behind);
        yield; const diamonds = makeDiamonds(world); yield ripples.ready();
        let clear = 0, wide = 0, due = 2.5, yaw = 0, from = 0;
        return {
            sky, heard: diamonds.heard, draws: ray => ray.y < .06, warm: [ripples.warm], arrive() { ripples.arrive(); diamonds.arrive(); clear = wide = warm.value = glint.value.w = 0; due = 2.5; }, update(dt, time, camera) {
                // It clears from your finger outwards, and comes back everywhere at once
                const wanted = finger.touching && (finger.still > .3 || diamonds.held); if (wanted && clear < .02) { hole.value.set(...finger.ray, 0); wide = 0; }
                clear = damp(clear, wanted ? 1 : 0, wanted ? 2.4 : 1.1, dt); wide = wanted ? Math.min(3.8, wide + dt * (.5 + wide * 1.5)) : wide * Math.exp(-dt * .9); hole.value.w = clear < .004 ? 0 : wide;
                for (const one of behind) one.hidden = hole.value.w - .3 < Math.acos(clamp(one.direction.dot(hole.value), -1, 1));   // what the haze still covers has no name yet
                warm.value = damp(warm.value, finger.touching ? 1 : 0, 6, dt); ripples.update(dt);
                // Now and then, far away in the haze, one catches the Sun as it falls: a promise of what you find when you hold still
                if (!reducedMotion) due -= dt; if (due < -2.6 || clear > .1) due = 4 + 4 * rand(); else if (due < 0) { if (!glint.value.w) { camera.getWorldDirection(ahead); yaw = Math.atan2(ahead.x, -ahead.z) + (rand() - .5) * .8; from = .07 + .16 * rand(); } const t = -due / 2.6; direction(yaw, from - .15 * t, ahead); glint.value.set(ahead.x, ahead.y, ahead.z, 1e-4 + Math.sin(Math.PI * t) * (.3 + 4.5 * Math.max(0, Math.sin(t * 19)) ** 6)); } if (due > 0) glint.value.w = 0;
                diamonds.update(dt, clamp(wide / 1.6), wanted, camera);
            },
        };
    },
};
