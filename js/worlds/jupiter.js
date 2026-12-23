// jupiter.js — paint poured into water: a deep sky of cloud that flows, folds after your finger and makes storms for you.
//
// The winds are in jupiter-flow.js; this file lights what they carry. Round it go its four big moons, with their shadows, and
// the aurora stands over both poles. Stay a while and a comet in pieces comes in, as one did in July 1994.

import * as THREE from 'three';
import { state } from '../state.js';
import { camera } from '../scene.js';
import { additive } from '../space.js';
import { clamp, damp, loadColor, reducedMotion } from '../helpers.js';
import { moons, touching, turnMoons } from './kit.js';
import { createFlow } from './jupiter-flow.js';

const flow = createFlow();
const PIECES = 9, COMET_AFTER = 24, COMET_AGAIN = 95, APART = .55, FALL = 3.8;   // the comet: how many pieces, when it comes (seconds into your visit), how far apart they land and how long one is in sight
const COMET_LAT = -.77;   // 44 degrees south, where the real one fell
const hits = { value: Array.from({ length: PIECES }, () => new THREE.Vector4(0, 1, 0, 99)) }, falling = { value: 0 };   // where each piece lands, and how many seconds ago
const AXIS = .17;         // how far the magnetic pole leans from the real one, in radians

// --- The moons: yellow Io, cream Europa, grey Ganymede and Callisto, all in one small picture
const portrait = { value: loadColor('./textures/jupiter_moons.jpg') }, jove = { value: new THREE.Vector4(0, 0, 0, 1) };
const moon = which => {
    const seen = { value: 1 };
    return { seen, uniforms: { portrait, jove, seen, which: { value: which } }, fragment: `uniform sampler2D portrait; uniform vec4 jove; uniform float seen, which;
vec3 world(vec3 p, vec3 N, vec3 L, vec3 V){ vec3 r=normalize(cross(vec3(0.,1.,0.),V)+1e-6); vec2 q=vec2(dot(N,r),dot(N,cross(V,r)))*.47+.5;   // the same face to you, wherever it is
  albedo=texture2D(portrait,vec2((q.x+which)*.25,q.y)).rgb; albedo=mix(albedo,vec3(grey(albedo)),.22); albedo*=albedo*1.1+.5;
  vec3 o=jove.xyz-vWP; float b=dot(o,L), dark=b>0.?smoothstep(jove.w*.985,jove.w*1.01,length(o-L*b)):1.;   // it goes out in Jupiter's shadow
  float d=dot(N,L); return albedo*smoothstep(-.04,.9,d)*1.75*dark*seen; }` };
};
// size and far are in radii of Jupiter: their true sizes made half as big again, their true distances drawn in. lean keeps their shadows apart
const MOONS = [
    { look: moon(0), size: .038, far: 1.72, speed: .070 },
    { look: moon(1), size: .032, far: 2.1, speed: .040 },
    { look: moon(2), size: .054, far: 2.6, speed: .020 },
    { look: moon(3), size: .049, far: 3.3, speed: .009 },
];
// Where each moon is as you set out: how far ahead of the Sun, in radians, and how far up the disc its shadow falls. On the pale zones, where it shows best
const SHADOWS = [[-.75, .03], [-1.0, -.46], [-.33, .33], [1.9, -.05]];
const SPIN = .07 * .93;   // your hand holds the globe almost still: this is most of its turn (GAS_SPIN_SPEED in bodies.js)

// The curtains of light over the poles. How far round (x) and how high (y) comes in uv
const AURORA_V = `attribute vec2 place; varying vec2 vUv; varying vec3 vWP; varying float vTurned;
void main(){ vUv=place; vec4 w=modelMatrix*vec4(position,1.); vWP=w.xyz; vTurned=dot(normalize(mat3(modelMatrix)*vec3(position.x,0.,position.z)+1e-6),normalize(cameraPosition-vWP)); gl_Position=projectionMatrix*viewMatrix*w; }`;
const AURORA = `uniform float time, molten, near; uniform vec3 center; uniform vec4 moonAt[4]; uniform mat4 poleTo; varying vec2 vUv; varying vec3 vWP; varying float vTurned;
float h1(float n){ return fract(sin(n*127.1)*43758.5453); } float n1(float x,float m){ float i=floor(x), f=fract(x); f=f*f*(3.-2.*f); return mix(h1(mod(i,m)),h1(mod(i+1.,m)),f); }
void main(){ float a=vUv.x*6.2831853, y=clamp(vUv.y,0.,1.), t=time*.5;   // clamped: on triangles smaller than a pixel vUv runs far past its ends, and exp() would run to infinity
  float folds=n1(vUv.x*38.+sin(a*3.+t*.35)*1.3+t*.5,38.), rays=n1(vUv.x*230.-t*1.6,230.)*.6+n1(vUv.x*520.+t*2.3,520.)*.4;
  rays=mix(.5,rays,smoothstep(1.6,.5,fwidth(vUv.x)*230.));
  float top=.35+.65*folds, k=exp(-y*4.6/top)*smoothstep(0.,.05,y)*(.40+.95*folds*folds)*(.60+.75*rays*rays);
  vec3 c=mix(vec3(.30,.30,1.25),vec3(.85,.22,1.05),smoothstep(.05,.5,y))*k*1.25;
  // Its moons are wired to it: each lights a spot of its own, trailing a tail
  for(int i=0;i<3;i++){ vec3 m=transpose(mat3(poleTo))*(moonAt[i].xyz-center); float d=a-atan(m.z,m.x+1e-6); d=mod(d+3.14159265,6.2831853)-3.14159265;
    float spot=exp(-d*d*(i==0?900.:1500.))+.35*exp(-max(d,0.)*5.)*step(0.,d); c+=vec3(.85,.9,1.7)*spot*exp(-y*7.)*smoothstep(0.,.04,y)*(i==0?1.5:.6); }
  float day=smoothstep(-.35,.45,dot(normalize(vWP-center),normalize(-vWP)));
  gl_FragColor=vec4(c*mix(1.,.30,day)*smoothstep(0.,.55,abs(vTurned))*(1.-molten)*near,1.); }`;   // vTurned: it thins out where the wall turns side-on, or it would end in a hard edge

// The pieces of the comet: streaks that burn brighter as they fall
const COMET_V = `attribute float turn; uniform vec4 hits[${PIECES}]; uniform float body, falling; uniform vec3 inward; varying vec2 vUv; varying vec3 vWP; varying float vLit;
void main(){ vUv=position.xy; vec4 h=hits[int(turn)]; float before=max(-h.w,0.);
  vec3 d=normalize(mat3(modelMatrix)*inward), head=(modelMatrix*vec4((h.xyz-inward*before*.44)*body,1.)).xyz; float far=length(cameraPosition-head), tail=(.20+.10*sin(turn*2.4))*body*length(modelMatrix[0].xyz);
  vec3 side=normalize(cross(d,cameraPosition-head)+1e-6); vec3 w=head-d*(position.y*.5+.5)*tail+side*position.x*far*.0042*(1.-.55*(position.y*.5+.5));
  w+=d*far*.003*step(position.y,-.5); vLit=falling*step(h.w,0.)*smoothstep(${FALL.toFixed(1)},${(FALL - .9).toFixed(1)},before)*(.75+.25*sin(turn*5.)); vWP=w; gl_Position=projectionMatrix*viewMatrix*vec4(w,1.); }`;
const COMET = `uniform float molten, visited; varying vec2 vUv; varying vec3 vWP; varying float vLit;
void main(){ float back=clamp(vUv.y*.5+.5,0.,1.), x=clamp(vUv.x,-1.,1.), nose=(back-.03)*14.; float core=exp(-x*x*26.)*exp(-back*9.), tail=exp(-x*x*5.)*pow(1.-back,2.2)*.34, head=exp(-(x*x+nose*nose)*7.)*2.6;
  gl_FragColor=vec4((vec3(1.,.93,.82)*(core+head)+vec3(.62,.72,.95)*tail)*clamp(vLit,0.,1.)*visited*(1.-molten)*(1.-x*x),1.); }`;

export default {
    air: { tint: [.42, .62, 1], thick: .024, high: .0055, glow: [1.05, .98, .92] },
    uniforms: { map: { value: loadColor('./textures/jupiter_clouds.webp', true) }, ...flow.look, hits, falling },
    fragment: `uniform sampler2D map, flowAt, flowDye; uniform float flowPart, flowing, falling; uniform vec4 moonAt[4], hits[${PIECES}];
vec3 at(float lon, float lat){ lat=clamp(lat,-1.5707,1.5707); float c=cos(lat); return vec3(-cos(lon)*c,sin(lat),sin(lon)*c); }
// The deck of cloud at p: its colour, and how high it stands. a, b: where the cloud that is here started out, by each of the two maps. k: how far the second has taken over. dye: what wells up here
struct Deck { vec3 c; float h; vec3 a, b; float k; vec4 dye; };
Deck deck(vec3 p){ Deck o; o.dye=vec4(0.); o.k=0.;
  if(flowing<.5){ o.a=o.b=stir(p); o.c=near>0.?bands(map,o.a,1.):mapAt(map,p).rgb; o.dye.x=felt(p)*.5; }
  else { vec2 uv=uvOf(p); vec4 f=textureLod(flowAt,uv,0.); o.dye=textureLod(flowDye,uv,0.); float lon=uv.x*6.2831853, lat=(uv.y-.5)*3.14159265;
    o.a=at(lon+f.x,lat+f.y); o.b=at(lon+f.z,lat+f.w); vec3 ca=mapAt(map,o.a).rgb, cb=mapAt(map,o.b).rgb;
    // One gives way to the other cloud by cloud, the brightest first, so it never looks like a double exposure
    o.k=smoothstep(.22,.78,flowPart*1.5-.25+(grey(cb)-grey(ca))*1.1*(1.-abs(flowPart*2.-1.))); o.c=mix(ca,cb,o.k); }
  o.h=sqrt(grey(o.c))+o.dye.x*.34+o.dye.y*.16; return o; }
// Fine threads for when you push right in: they are carried along with the cloud, so they fold where it folds
const vec3 FINE=vec3(170.,420.,170.);
float threads(vec3 p, float w){ vec3 q=p*FINE; float k=smoothstep(1.5,.45,w); if(k<=0.) return 0.;   // w: how much of it one pixel spans
  float a=vn(q+3.*vn(p*60.)), b=vn(q*2.3+a*2.); return ((a-.5)+(b-.5)*.6*smoothstep(1.5,.5,w*2.3))*k; }
float rags(vec3 p){ return vn(p*42.)*.62+vn(p*96.+4.)*.38; }
// The shadows of its moons. The Sun is no point of light, so the further off the moon, the softer the edge
float moonShade(vec3 L){ float s=1.; for(int i=0;i<4;i++){ vec3 o=moonAt[i].xyz-vWP; float b=dot(o,L), r=max(moonAt[i].w,1e-5), soft=clamp(.24*b/size,.18,.6); if(b>0.) s*=mix(1.,.05+.95*smoothstep(1.-soft,1.+soft,length(o-L*b)/r),near); } return s; }
// Lightning, deep down. The sky is cut into squares; in some of them a storm flickers for a while
float lightning(vec3 p){ ${reducedMotion ? 'return 0.; ' : ''}vec2 q=uvOf(p)*vec2(30.,17.), i=floor(q); if(abs(p.y)>.93) return 0.;
  float storm=h3(vec3(i,floor(time*.11+h3(vec3(i,3.))*5.))), near_=under(p,.34), t=time*1.7+storm*9., slot=floor(t), go=h3(vec3(i.yx,slot));
  float on=step(.80-near_*.75,storm)*step(.45,go), f=fract(t); vec2 c=vec2(h3(vec3(i,slot)),h3(vec3(i,slot+7.)))*.36+.32, d=(q-i-c)*vec2(6.2831853/30.*sqrt(1.-p.y*p.y),3.14159265/17.);
  float beat=exp(-f*7.)+.8*exp(-abs(f-.22)*26.)*step(.6,go)+.5*exp(-abs(f-.36)*30.); vec2 e=fract(q)-.5; float room=smoothstep(.5,.32,max(abs(e.x),abs(e.y)));
  if(on*beat*room<.004) return 0.;
  // The cloud above lets the light through in rags, and each flash is a handful of bolts, not one
  float torn=exp((.5-vn(p*64.)*.62-vn(p*150.)*.38)*5.), sum=.17*exp(-dot(d,d)*torn/.0019);
  for(float j=0.;j<3.;j++){ vec2 o=d-(vec2(h3(vec3(i,slot+j+11.)),h3(vec3(i,slot+j+17.)))-.5)*.075; sum+=(.9-j*.25)*exp(-dot(o,o)*torn/.00011); }
  return on*beat*room*sum; }
vec3 world(vec3 p, vec3 N, vec3 L, vec3 V){
  float d=dot(N,L), v=max(dot(N,V),0.); Deck o=deck(p); vec3 c=o.c; float h=o.h, rise=0., cover=1.;
  if(near>0.){
    float wa=length(fwidth(o.a*FINE)), wb=length(fwidth(o.b*FINE)), fine=mix(o.k<1.?threads(o.a,wa):0.,o.k>0.?threads(o.b,wb):0.,o.k); c*=1.+fine*.42; h+=fine*.05;
    // White cloud wells up along your stroke, torn by the threads of the cloud it comes through; at its thin edge the deep colours show
    float up=o.dye.x*(.62+.9*h+fine*.8), white=smoothstep(.30,1.05,up), edge=smoothstep(.04,.26,up)*(1.-white)*(1.-smoothstep(.02,.2,o.dye.y));
    white*=1.-.7*smoothstep(.02,.3,o.dye.y);
    c=mix(c,c*c*vec3(1.55,1.02,.72)+c*vec3(.30,.12,.05),edge*.75); c=mix(c,vec3(1.02,.95,.84)*(.70+.42*h),white*.86);
    // Your own storm: a red heart wound out of the cloud that was there, inside a pale collar
    if(o.dye.y>.03){ float wound=mix(o.k<1.?rags(o.a):0.,o.k>0.?rags(o.b):0.,o.k), red=smoothstep(.10,.80,o.dye.y+(wound-.5)*.55+fine*.12);
      c=mix(c,mix(vec3(.50,.105,.030),vec3(.98,.50,.24),smoothstep(.30,.92,wound+fine*.25))*(.55+.55*h),red*.86); h+=(wound-.5)*.16*red; }
    c*=1.-.90*smoothstep(.05,.85,o.dye.z*(.8+.4*h));
    // Cloud tops lean towards the light or away from it, and the tall ones shade what lies behind them
    vec3 to=transpose(globe)*L; to=normalize(to-p*dot(to,p)+1e-5); float e=mix(.006,.0024,smoothstep(.0035,.0012,length(fwidth(p))));
    float ahead=deck(normalize(p+to*e)).h, behind=deck(normalize(p-to*e)).h, far=deck(normalize(p+to*e*3.2)).h, low=sqrt(max(1.-d*d,0.));
    rise=(behind-ahead)/(2.*e)*.0072; rise*=low*near/(1.+abs(rise)*2.2); cover=1.-.62*near*smoothstep(.05,.34,max(far,ahead)-h)*smoothstep(-.05,.35,low);
  }
  albedo=c; float lit=d+rise*(.35+.65*smoothstep(-.12,.10,d)), day=smoothstep(-.045,.93,lit)*smoothstep(-.16,.03,d);
  float shade=mix(1.,moonShade(L),smoothstep(.02,.26,v)*smoothstep(.02,.24,d)); albedo*=.02+.98*shade; vec3 low_=mix(vec3(1.25,.60,.30),vec3(1.),smoothstep(-.02,.36,d));
  vec3 s=c*sunlight(d)*low_*day*cover*shade*1.10*mix(.62,1.,pow(v,.42));
  // The dark side
  float night=smoothstep(.05,-.14,d);
  if(near>0.&&night>0.){ float z=lightning(p); s+=night*near*(c*vec3(.55,.70,1.25)*z*(.15+4.5*h*h*h*h)+vec3(.8,.9,1.2)*max(z-.80,0.)*2.); s+=c*vec3(.006,.008,.014)*night; }
  // Fireballs, and the wave that runs out from each
  if(falling>0.) for(int i=0;i<${PIECES};i++){ float t=hits[i].w; if(t<0.||t>7.) continue; vec3 q=p-hits[i].xyz; float r=length(q), w=(r-.012-t*.034)/.0032;
    s+=visited*(vec3(6.,3.4,1.5)*exp(-t*3.4)*exp(-r*r/(.00012+t*.0005))+vec3(1.5,.62,.22)*exp(-t*1.8)*exp(-r*r/.0032)*(.4+h)+vec3(1.,.80,.60)*.30*exp(-w*w)*exp(-t*.75)*smoothstep(0.,.3,t)*max(day,.12)); }
  return inAir(s,N,L,V)*mix(.06,1.,shade); }`,
    build(w) {
        const r = w.data.size; w.moonLooks = MOONS.map(m => m.look); moons(w, MOONS);
        // Two ovals of light round the magnetic poles, a wall one part in fifteen of the radius high
        w.aurora = [1, -1].map(side => {
            const ROUND = 256, UP = 5, geo = new THREE.BufferGeometry(), pos = [], place = [], index = [];
            for (let i = 0; i <= ROUND; i++) for (let j = 0; j <= UP; j++) {
                const a = i / ROUND * Math.PI * 2, open = .285 + .045 * Math.cos(a * 2 + .6) + .018 * Math.sin(a * 3), high = r * (1.002 + j / UP * .066);
                pos.push(Math.sin(open) * Math.cos(a) * high, Math.cos(open) * high * side, Math.sin(open) * Math.sin(a) * high); place.push(i / ROUND, j / UP);
                if (i < ROUND && j < UP) { const k = i * (UP + 1) + j; index.push(k, k + 1, k + UP + 1, k + 1, k + UP + 2, k + UP + 1); }
            }
            geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('place', new THREE.Float32BufferAttribute(place, 2)); geo.setIndex(index);
            const mesh = new THREE.Mesh(geo, new THREE.ShaderMaterial({ ...additive, side: THREE.DoubleSide, uniforms: { ...w.uniforms, poleTo: { value: null } }, vertexShader: AURORA_V, fragmentShader: AURORA }));
            mesh.material.uniforms.poleTo.value = mesh.matrixWorld; mesh.rotation.z = AXIS; w.mesh.add(mesh); return mesh;
        });
        // The comet: a ribbon for each piece, drawn only while it falls
        const geo = new THREE.BufferGeometry(), corner = [], turn = [], index = [];
        for (let i = 0; i < PIECES; i++) { corner.push(-1, -1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0); turn.push(i, i, i, i); index.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4 + 1, i * 4 + 3, i * 4 + 2); }
        geo.setAttribute('position', new THREE.Float32BufferAttribute(corner, 3)); geo.setAttribute('turn', new THREE.Float32BufferAttribute(turn, 1)); geo.setIndex(index);
        w.comet = new THREE.Mesh(geo, new THREE.ShaderMaterial({ ...additive, side: THREE.DoubleSide, uniforms: { hits, falling, inward: { value: new THREE.Vector3(0, 1, 0) }, body: { value: r }, molten: w.uniforms.molten, visited: w.uniforms.visited }, vertexShader: COMET_V, fragmentShader: COMET }));
        w.comet.frustumCulled = false; w.comet.visible = false; w.mesh.add(w.comet); w.stay = w.held = 0; w.here = false;
    },
    update(w, dt) {
        const here = state.targetPlanet === w && !state.film, r = w.size;
        if (here && !w.here) { w.stay = 0; if (w.visited < .1) arrive(w); }
        w.here = here; turnMoons(w, dt); jove.value.set(w.position.x, w.position.y, w.position.z, r);
        w.held = damp(w.held, here ? touching.touch.value : 0, 4, dt); w.mesh.rotation.y -= dt * SPIN * w.held;
        if (w.uniforms.visited.value) flow.step(dt); else falling.value = 0;   // the winds drop when you're gone, and go on from there when you come back
        // From afar its moons would only be specks, so they grow as you come. One that passes in front of the words on the left fades until it's past them
        side.subVectors(w.position, camera.position).cross(UP).normalize(); const grown = smoothstep(w.near, .3, .7);
        w.moons.forEach((m, i) => {
            const { goal } = m; if (goal) { goal.turn += m.speed * dt; const k = grown > 0 && !reducedMotion ? 1 - Math.exp(-3 * dt) : 1, off = goal.turn - m.round.rotation.y; m.round.rotation.y += Math.atan2(Math.sin(off), Math.cos(off)) * k; m.round.parent.quaternion.slerp(goal.lean, k); }
            const x = a.setFromMatrixPosition(m.mesh.matrixWorld).sub(w.position).dot(side) / r; w.moonLooks[i].seen.value = 1 - w.visited * (1 - clamp((x + 1.6) / .5)); m.mesh.scale.setScalar(Math.max(grown, 1e-4)); m.mesh.visible = grown > 0;
        });
        if ((here && w.near > .9 || falling.value) && !reducedMotion) fall(w, dt); w.comet.visible = falling.value > 0;
    },
};

const { smoothstep } = THREE.MathUtils, UP = new THREE.Vector3(0, 1, 0), side = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3(), q = new THREE.Quaternion();
// Sends the moons round to where their shadows will be crossing the clouds as you get there
function arrive(w) {
    w.tilt.getWorldQuaternion(q).invert(); a.copy(w.position).negate().normalize().applyQuaternion(q); const sun = Math.atan2(-a.z, a.x); b.set(a.x, 0, a.z).normalize().cross(UP);
    w.moons.forEach((m, i) => { const { far } = MOONS[i], [ahead, y] = SHADOWS[i]; m.goal = { turn: sun + ahead, lean: new THREE.Quaternion().setFromAxisAngle(b, Math.asin(y / far)) }; });
}
// The comet comes back: nine pieces in a row, each landing further round
function fall(w, dt) {
    const before = w.stay; w.stay += dt;
    if (!falling.value) {
        if (before >= COMET_AFTER || w.stay < COMET_AFTER) { if (w.stay > COMET_AFTER + COMET_AGAIN) w.stay = COMET_AFTER - dt; return; }
        // Where you're looking from, turned with the globe. They come in from below on the right and land from right to left
        w.mesh.getWorldQuaternion(q).invert(); a.subVectors(camera.position, w.position).normalize(); b.crossVectors(UP, a).normalize();
        w.comet.material.uniforms.inward.value.copy(b).multiplyScalar(-.90).addScaledVector(UP, .16).addScaledVector(a, -.40).normalize().applyQuaternion(q);
        a.applyQuaternion(q); const middle = Math.atan2(a.z, -a.x);
        hits.value.forEach((h, i) => { const lon = middle + .58 - i * .135 + Math.sin(i * 7.3) * .02, lat = COMET_LAT + Math.sin(i * 4.1) * .012; h.set(-Math.cos(lon) * Math.cos(lat), Math.sin(lat), Math.sin(lon) * Math.cos(lat), -FALL - i * APART); });
        falling.value = 1; return;
    }
    let last = 0; for (const h of hits.value) { const was = h.w; h.w += dt; if (was < 0 && h.w >= 0) flow.hit(h, .85 + .35 * Math.abs(h.x)); last = h.w; }
    if (last > 7) falling.value = 0;
}
