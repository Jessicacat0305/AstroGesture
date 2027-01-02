// coast-sea.js — the sea on Earth's coast: swell, breaking waves and the thin sheets of water that run up the sand, and what your finger stirs up in them.
import * as THREE from 'three';
import { clamp } from '../helpers.js';
import { brief } from '../shaders.js';
import { brush, dab, picture } from './bake.js';
import { AIR, CLOUDS, SHORE } from './coast.js';
import { NOISE, TAU } from './detail.js';
import { ROUND } from './ground.js';
import { REACH } from './marks.js';

// --- The water round your finger ---
// Ripples that spread, and the light that tiny creatures give off when the water is stirred. Kept like js/landings/marks.js keeps the ground: wrapped round you, each step further out longer than the last, so that
// a ring looks equally wide wherever it is. In each dot: x how high the water is, y how fast it rises, z how much light there is, w spray
const WIDE = 1024, HIGH = 512, ROUNDS = 60, WIDTH = .021;   // dots round and out; rounds a second; how wide your finger is, in radians
export const WAKE = `uniform sampler2D wake; vec2 wakeAt(vec2 p){ return vec2(atan(p.x,-p.y)/6.28318531+.5,log(max(length(p),.01)/${REACH[0].toFixed(2)})/3.14159265); }`;
const SPREAD = `precision highp sampler2D; uniform sampler2D was; uniform vec2 a, b; uniform float press, dt;
vec4 at(ivec2 p){ return texelFetch(was,ivec2((p.x+${WIDE})%${WIDE},clamp(p.y,0,${HIGH - 1})),0); }
void main(){ ivec2 p=ivec2(gl_FragCoord.xy); vec4 m=at(p); float round_=(at(p+ivec2(1,0)).x+at(p-ivec2(1,0)).x+at(p+ivec2(0,1)).x+at(p-ivec2(0,1)).x)*.2+(at(p+ivec2(1,1)).x+at(p-ivec2(1,1)).x+at(p+ivec2(1,-1)).x+at(p-ivec2(1,-1)).x)*.05;
  m.y=(m.y+(round_-m.x)*.62)*exp(-dt*1.5); m.x=(m.x+m.y)*exp(-dt*.5); m.z*=exp(-dt*1.15); m.w*=exp(-dt*.9);
  if(press>0.){ vec2 o=gl_FragCoord.xy*${(TAU / WIDE).toFixed(9)}, v=b-a; o.x+=floor((a.x-o.x)/6.28318531+.5)*6.28318531; float l=max(length(v),1e-6), s=dot(o-a,v)/l, q=length(o-a-v*clamp(s/l,0.,1.))/${WIDTH}, in_=exp(-q*q*1.6);
    vec2 ends=tanh(clamp(vec2(s,l-s)/${(WIDTH * .4).toFixed(4)},-8.,8.)); in_*=mix(1.,.5*(ends.x+ends.y),smoothstep(.6,1.6,l/${WIDTH}));   // a quick finger goes far in one step: where two steps meet each presses half as hard, or there would be a row of beads
    m.x=mix(m.x,-press*.9,in_*.45); m.z=max(m.z,press*exp(-q*q*.9)); m.w=max(m.w,press*exp(-pow(abs(q-.9)*2.6,2.))*.9); }
  gl_FragColor=m; }`;
export function makeWake() {
    let [now, next] = [0, 1].map(() => picture(WIDE, HIGH)), owed = 0, awake = 0, down = false;
    const from = new THREE.Vector2(), to = new THREE.Vector2(), spread = brush(SPREAD, { was: { value: null }, a: { value: new THREE.Vector2() }, b: { value: new THREE.Vector2() }, press: { value: 0 }, dt: { value: 1 / ROUNDS } });
    return {
        wake: { value: now.texture }, spread, jobs: [[spread, now]],
        // spot: where your finger touches it (x, z), or null
        update(dt, spot, speed) {
            if (spot) { to.set(Math.atan2(spot.x, -spot.z) + Math.PI, Math.log(Math.hypot(spot.x, spot.z) / REACH[0])); if (!down) from.copy(to); from.x += Math.round((to.x - from.x) / TAU) * TAU; awake = 8; }
            down = !!spot; awake -= dt; if (awake <= 0) return;
            owed = Math.min(owed + dt * ROUNDS, 3); const n = Math.floor(owed), u = spread.uniforms; if (!n) return; owed -= n;
            for (let i = 0; i < n; i++) { u.a.value.lerpVectors(from, to, i / n); u.b.value.lerpVectors(from, to, (i + 1) / n); u.press.value = spot ? .12 + .88 * clamp(speed / 1.1) : 0; u.was.value = now.texture; dab(next, spread); [now, next] = [next, now]; }
            this.wake.value = now.texture; from.copy(to);
        },
    };
}

// --- The sea ---
// The mesh follows the line of the shore: rows along it, close together where the waves break. Each corner only knows how many metres out it is, and where along the shore
function water(from, to, out) {
    const along = [], rows = 250; for (let j = 0; j <= rows; j++) { const v = j / rows * 2 - 1; along.push(-6 + Math.sign(v) * (Math.abs(v) * 42 + Math.abs(v) ** 3 * 150 + Math.abs(v) ** 9 * 40000)); }
    const columns = out.filter(d => d >= from && d <= to), w = columns.length, at = new Float32Array(along.length * w * 3), index = new Uint32Array((along.length - 1) * (w - 1) * 6);
    along.forEach((z, j) => columns.forEach((d, i) => at.set([d, 0, z], (j * w + i) * 3)));
    for (let j = 0, k = 0; j < along.length - 1; j++) for (let i = 0; i < w - 1; i++, k += 6) { const a = j * w + i, b = a + w; index.set([a, b, a + 1, a + 1, b, b + 1], k); }
    return new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(at, 3)).setIndex(new THREE.BufferAttribute(index, 1));
}
const SHEET = 7.5, CLEAR = 14;   // how far up the sand the mesh goes, and how far out you can still see the bottom

const COMMON = `${ROUND}${NOISE}${SHORE} uniform sampler2D high, chop;
`;
const VERTEX = `${COMMON} varying vec3 vAt; varying vec2 vIs; varying vec2 vLean;
float heave(vec2 p,float d){ return (sin(dot(p,vec2(.47,.21))+clock*.67)*.10+sin(dot(p,vec2(1.08,-.15))+clock*.89)*.045+sin(dot(p,vec2(1.21,1.23))+clock*1.1)*.022)*smoothstep(3.,16.,d)*(1.-smoothstep(60.,140.,d)); }
float top(vec2 p,float d,float z){ return surf(d,z).x+heave(p,d); }
void main(){ float d=position.x, z=position.z, k=bend(z), s=-d; vec2 out_=vec2(1.,-k)*inversesqrt(1.+k*k), side=vec2(k,1.)*inversesqrt(1.+k*k), p=vec2(coastX(z)+d*sqrt(1.+k*k),z);
  float here=top(p,d,z), e=.10+.004*abs(d); vLean=vec2(0.); if(d<170.){ vec2 slope=vec2(top(p+out_*e,d+e,z)-here,top(p+side*e,d,z+e*side.y)-here)/e; vLean=out_*slope.x+side*slope.y; }
  float ground=textureLod(high,around(p),0.).r, y=SEA+here, front=-9.; if(s>-4.){ float b=beat(z), n=floor(b); front=reachOf(n,z)*surge(b-n)-s; float r=length(p), up=smoothstep(-1.,1.5,s);
    float thin=ground+.022+.0011*r, film=thin+(.10*smoothstep(0.,2.2,front)*smoothstep(0.,2.,s)+here*exp(-max(s,0.)*1.1)*smoothstep(0.,.5,front))*(1.-.5*(b-n)*smoothstep(0.,1.,s)); y=mix(max(y,thin),front>-.6-.02*r?film:ground-.15,smoothstep(-.7,.5,s)); vLean*=1.-up; }
  vAt=vec3(p.x,y,p.y); vIs=vec2(d,y-ground); gl_Position=projectionMatrix*viewMatrix*vec4(vAt,1.); }`;
const FRAGMENT = `${COMMON} uniform vec3 sun; uniform float night; uniform vec3 rocks[ROCKS]; uniform vec4 lamp; varying vec3 vAt; varying vec2 vIs; varying vec2 vLean;
#define CLOUD(p) textureLod(foam,p,2.)
${AIR}${CLOUDS}${WAKE}
void main(){ vec2 p=vAt.xz; float d=vIs.x, s=-d; vec3 sight=vAt-cameraPosition; float far=length(sight); vec3 ray=sight/far;
#ifdef SHALLOW
  // Each sheet's edge on the sand, to the dot
  float beats=beat(vAt.z), u=fract(beats), runs=s>-3.?reachOf(floor(beats),vAt.z)*surge(u):9., edge=runs-s; if(s>0.&&edge<0.) discard;
#endif
  float pixel=length(fwidth(p)), calm=smoothstep(-1.,9.,d); vec4 wave=surf(d,p.y);
  // Ripples on the swell, from two pictures of them that drift across each other. Far away only the broad ones are left
  vec2 lean=vLean, wind=vec2(-.16,.05)*clock; vec3 r1=texture2D(chop,p*.085+wind*.9).rgb, r2=texture2D(chop,mat2(.8,-.6,.6,.8)*p*.19-wind.yx*1.3).rgb, r3=texture2D(chop,p*.47+wind*2.6).rgb;
  float patchy=.55+.9*noise2(p*vec2(.021,.034)+vec2(clock*.02,0.)); vec3 r0=texture2D(chop,mat2(.9,.43,-.43,.9)*p*.021+wind*.35).rgb; lean+=(r0.xy*2.6+r1.xy*2.4+r2.xy*1.7+r3.xy*.8)*patchy*mix(.16,1.,calm);
  vec3 trains=vec3(dot(p,vec2(.176,-.085))+clock*.36,dot(p,vec2(.107,.251))+clock*.46,dot(p,vec2(-.194,.063))+clock*.31)+6.*noise2(p*.045+13.)*vec3(1.,-1.,1.); vec3 roll=cos(trains)*vec3(.050,.055,.050)*smoothstep(20.,70.,d)*(1.-smoothstep(.5,3.5,pixel*.25));
  lean+=vec2(dot(roll,vec3(.90,.39,-.95)),dot(roll,vec3(-.435,.92,.31)));
  // What your finger stirs up
  vec4 stir=vec4(0.), froth=vec4(0.); vec2 w=wakeAt(p); if(w.y>0.&&w.y<1.){ float e=1.5/${WIDE}.; stir=texture2D(wake,w); vec2 tilt=vec2(texture2D(wake,w+vec2(e,0.)).x-texture2D(wake,w-vec2(e,0.)).x,texture2D(wake,w+vec2(0.,e*2.)).x-texture2D(wake,w-vec2(0.,e*2.)).x); float r=length(p); vec2 o=p/r; lean+=(vec2(-o.y,o.x)*tilt.x+o*tilt.y)*3.*(1.-smoothstep(.9,1.,w.y)); stir*=1.-smoothstep(.9,1.,w.y); froth=textureLod(foam,w*vec2(10.,5.)+vec2(stir.x*.05,clock*.004),.7); }   // its foam, as fine as your finger wherever it is
  vec3 n=normalize(vec3(-lean.x,1.,-lean.y)); float face=clamp(dot(n,-ray),.02,1.), F=.02+.98*pow(1.-face,5.); F*=mix(1.,.72,smoothstep(.05,1.5,pixel));
  vec3 back=reflect(ray,n); back.y=sqrt(back.y*back.y*.86+.0009+.02*smoothstep(.05,1.5,pixel)); back=normalize(back); vec3 mirror=air(back); vec4 cloud=clouds(back); mirror=mix(mirror,cloud.rgb,cloud.a*.75);
  // Light that has been in the water. Where a wave stands up against the Sun, it shines through
  vec3 down=heaven(vec3(0.,1.,0.))+daylight*max(sun.y,0.)*.55; float shore=exp(-max(d,0.)*.055);
  vec3 body=mix(vec3(.012,.082,.125),vec3(.045,.30,.29),shore)*down*(.45+.7*r1.b+.4*r0.b); float through=pow(max(dot(ray,sun),0.),3.)*.55+.12, crest=clamp(wave.x*1.7,0.,1.); body+=daylight*vec3(.038,.185,.125)*through*crest*crest*(.5+r2.b);
  float depth=max(vIs.y,0.), murk=1.-exp(-depth*(.55+.9*calm)/max(-ray.y,.16)*.55); 
#ifndef SHALLOW
  murk=1.;
#else
  murk=mix(murk,1.,smoothstep(${(CLEAR - 5).toFixed(1)},${(CLEAR - .5).toFixed(1)},d));
#endif
  // Spray: white where the wave breaks, a torn net of bubbles behind it, and a fringe at the front of every sheet
  vec2 net=vec2(p.y+.3*p.x,d*1.25); float close=1.-smoothstep(.02,.35,pixel); vec4 f1=texture2D(foam,net*.145+vec2(0.,clock*.012)), f2=texture2D(foam,net*.41+.37); float lace=mix(f1.g*.9,f1.b*.62+f2.b*.38,close)+.25*(f1.r-.5);
  float x=wave.y, burst=wave.z*smoothstep(-.055,-.02,x)*(1.-smoothstep(.0,.055+.05*f1.r,x))*smoothstep(.25,.6,wave.w+f1.r*.5), left=wave.z*(1.-smoothstep(0.,.62,x))*step(-.02,x)*smoothstep(-.5,1.5,d)*.62; burst=max(burst,smoothstep(.75,1.,wave.x/.72)*.5*(1.-wave.z));
#ifdef SHALLOW
  if(s>-1.5){ left=max(left*smoothstep(0.,-1.5,s),(1.-smoothstep(.0,2.8,edge))*(.62-.45*u)*smoothstep(-1.5,0.,s)); burst=max(burst,(1.-smoothstep(.0,.10+.16*f1.r,edge))*(1.-.6*u)*smoothstep(-.8,.1,s)); }
#endif
  for(int i=0;i<ROCKS;i++){ float o=length((p-rocks[i].xy)*vec2(1.,1.1))-rocks[i].z*.92; left=max(left,(1.-smoothstep(0.,.9,o+.3*sin(clock*.8+float(i))))*.62); }
  float churned=smoothstep(.14,.50,stir.w*(.18+1.1*froth.b)+stir.z*froth.b*.6)*(1.-night*.8); float white=max(smoothstep(1.-left,1.45-left,lace+.18)*step(.01,left),smoothstep(.12,.75,burst*(.55+.75*f2.g+.5*lace))); white=max(white,churned); white*=mix(.92,.75,close*f2.a);
  float facing=max(dot(n,sun),0.); vec3 spray=vec3(.80,.84,.86)*(daylight*(facing*.45+.10)+heaven(vec3(0.,1.,0.))*.82);
  // The Sun's path over the water, in glints
  vec3 half_=normalize(sun-ray); float gloss=mix(620.,70.,smoothstep(.01,1.1,pixel)), glint=pow(max(dot(normalize(vec3(-lean.x*1.1,1.,-lean.y*1.1)),half_),0.),gloss)*gloss*.0105; vec3 path=daylight*glint*smoothstep(-.01,.03,sun.y)*(.25+.75*pow(1.-face,2.));
  float clear=(1.-murk)*(1.-F); vec3 col=body*murk*(1.-F)+mirror*F+path; col=mix(col,spray,white); clear*=1.-white;
  // By night the creatures in it flash where the water is torn: where waves break, along the edge on the sand, and round your finger. Up close you see them one by one
  if(night>.004){ float spark=smoothstep(.62,.97,texture2D(foam,net*1.9+vec2(clock*.03,0.)).a)*close, torn=burst*(.12+1.9*lace*lace)+smoothstep(.55,1.05,left*.7+lace*.55)*.22, star=smoothstep(.55,.68,froth.a), hand=stir.z*stir.z*(.16+1.9*froth.b*froth.b+.7*pow(stir.z,6.))+stir.w*froth.b*froth.b*.8+stir.z*star*.5; 
    col+=night*(seaGlow*(torn*(.45+1.6*spark)+hand)+vec3(.45,.85,1.)*(torn*spark*.35+stir.z*(spark*.5+star*froth.b*1.3))); }
  if(lamp.w>0.){ vec3 l=lamp.xyz-vAt; float near=length(l), size=.11*length(lamp.xz); col+=HAND*lamp.w*(.06+.5*pow(max(dot(n,normalize(l/near-ray)),0.),40.))/(1.+pow(near/size,2.))*(1.-clear); }
#ifdef SHALLOW
  // Between two waves the water thins out to nothing
  float rim=smoothstep(0.,.035+pixel*1.5+2.2*(1.-smoothstep(.1,1.3,runs)),edge); gl_FragColor=vec4(haze(col,ray,far),1.-clear)*rim;
#else
  gl_FragColor=vec4(haze(col,ray,far),1.);
#endif
}`;

export function layWater(group, uniforms, rocks) {
    const out = []; for (let d = -SHEET; d < 60; d += d < 12 ? .16 : d < 30 ? .28 : .6) out.push(d); for (let d = 60; d < 45000; d *= 1.09) out.push(d); out.push(CLEAR); out.sort((a, b) => a - b);
    for (const shallow of [false, true]) {
        const mesh = new THREE.Mesh(shallow ? water(-SHEET, CLEAR, out) : water(CLEAR, 1e5, out), new THREE.ShaderMaterial({
            uniforms: { ...uniforms, rocks: { value: rocks } }, defines: { ROCKS: rocks.length, ...(shallow && { SHALLOW: 1 }) }, vertexShader: VERTEX, fragmentShader: brief(FRAGMENT),
            transparent: shallow, depthWrite: !shallow, ...(shallow && { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -4 }),
        }));
        mesh.frustumCulled = false; mesh.renderOrder = shallow ? 2 : -5; group.add(mesh);   // the deep water first: it hides the bottom, which then costs nothing
    }
}
