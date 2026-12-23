// plasma.js — what stands on the Sun: prominences, which are arches of glowing gas hung on loops of magnetism, the thin hot loops over
// its spots, the loop that rises to follow your finger, and the flare it lets go when you hold still.
//
// Each arch is a bundle of strands, and each strand a ribbon one or two pixels wide that is bent into shape on the graphics card. In front of the
// Sun the cool ones turn dark, as they really do: what astronomers call a filament is a prominence seen from above.

import * as THREE from 'three';
import { camera, renderer } from './scene.js';
import { NOISE } from './shaders.js';
import { clamp, damp, mix, reducedMotion } from './helpers.js';

const R = 100, SEGMENTS = 60;
const PROMINENCES = 3, FINGER = 3, ARCADE = 4, HOT = 5, SLOTS = 7;       // which arch is which: the first three are prominences, the last two stand over spots
const STRANDS = [150, 150, 150, 50, 44, 26, 26];
const RISE = 8, STAY = [13, 24], BREAK = 7;                              // the life of a prominence, in seconds
const WIND = 2.4, LAUNCH = 3.2, FLARE = 13;                 // hold a finger still, and after WIND seconds it lets go
const FAR = 99;                                                          // seconds since a flare that never was

const { smoothstep, seededRandom: chance } = THREE.MathUtils, between = (a, b) => a + (b - a) * chance(), V = () => new THREE.Vector3(), V4 = () => new THREE.Vector4();
chance(10);   // the same Sun every time you come, because a photograph of it is shown until this one can be drawn (textures/title.webp)
export const clock = { value: 0 };                                         // the Sun's own time (sun.js moves it)
const uniforms = {
    clock,
    from: { value: Array.from({ length: SLOTS }, V4) },    // one foot, as a direction, and how high the arch stands, in radii
    to: { value: Array.from({ length: SLOTS }, V4) },      // the other, and how thick the bundle is
    how: { value: Array.from({ length: SLOTS }, V4) },     // how far it has broken, 0 to 1; how many times it is twisted; how hot, 0 cool to 1 white; how bright
    row: { value: new Array(SLOTS).fill(0) },              // above 0 it is a row of loops this long, side by side, and not a bundle
    lens: { value: V() },                                  // the picture in pixels, and how many pixels the Sun's radius is
};

const VERTEX = `attribute vec4 seed; attribute float slot; uniform vec4 from[${SLOTS}], to[${SLOTS}], how[${SLOTS}]; uniform float row[${SLOTS}], clock; uniform vec3 lens; varying vec3 vWP; varying vec4 vAt; varying vec4 vLook; varying float vSide, vBody;
vec3 arch(float s, int i){ vec3 A=from[i].xyz, B=to[i].xyz, Y=normalize(A+B), X=normalize(B-A), Z=cross(X,Y); float a=3.14159*s, up=sin(a), far=-cos(a), half_=length(B-A)*.5, broken=how[i].x, tall=from[i].w*(1.+broken*.55), wide=to[i].w;
 vec3 p=Y*(dot(A,Y)-.012); float own=1.+(seed.z-.5)*.24;
 if(row[i]>0.){ float z=(seed.x-.5)*row[i], arc=1.-1.6*(seed.x-.5)*(seed.x-.5); p+=Z*z-Y*z*z*.5+X*(far*half_*(1.+.22*up*up)*mix(.78,1.1,seed.y)+(seed.w-.5)*.03)+Y*up*tall*mix(.70,1.08,seed.y)*arc; }
 else { float b=6.2832*seed.x+how[i].y*6.2832*(s-.5)+.15*sin(clock*.23+seed.w*6.), o=wide*(.25+1.5*seed.y*seed.y)*(.42+.58*up)*(1.+broken*1.6);
  p+=X*far*half_*(1.+.30*up*up)+Y*up*tall*own+(X*far*.8+Y*up)*cos(b)*o+Z*sin(b)*o;
  float part=floor(fract(seed.w*5.17)*5.), m=sin(part*2.4+from[i].x*9.), l=sin(part*3.9+from[i].y*7.+1.);   // five smaller bundles, no two alike, and the whole of it leans
  p+=Y*up*tall*m*.20+X*(l*half_*.14+how[i].y*.8*tall*up*up)+Z*m*wide*.8; }
 float t=clock*.35+seed.w*40.; return p+up*(.006+.03*broken)*(vec3(sin(s*11.+t),sin(s*8.-t*.8+2.),sin(s*13.+t*1.2+4.))+.22*vec3(sin(s*31.-t*1.3),sin(s*27.+t*1.7),sin(s*36.+t))); }
void main(){ int i=int(slot+.5); vec4 h=how[i]; float s=position.x, few=clamp(lens.z/170.,.3,1.);
 if(h.w<=.002||seed.z>few){ gl_Position=vec4(2.,2.,2.,1.); return; }   // from afar there is no room for all of them
 vec3 p=arch(s,i), q=arch(s+.012,i); vec4 w=modelMatrix*vec4(p*${R.toFixed(1)},1.), c=projectionMatrix*viewMatrix*w, n=projectionMatrix*modelViewMatrix*vec4(q*${R.toFixed(1)},1.);
 vec2 along=(n.xy/n.w-c.xy/c.w)*lens.xy; along/=max(length(along),1e-4); float body=row[i]>0.?0.:step(.78,fract(seed.w*7.31)), half_=mix(max(1.2,lens.z*.0026*(.5+1.1*seed.w)),max(2.,lens.z*to[i].w*.55),body);   // one in five is a wide veil, the gas between the threads
 c.xy+=vec2(-along.y,along.x)*position.y*half_*2./lens.xy*c.w;
 vWP=w.xyz; vSide=position.y; vBody=body; vAt=vec4(s,seed.x,seed.w,h.x); vLook=vec4(h.z,h.w*mix(min(1.,2.2/half_),.30-.25*h.z,body)*pow(min(lens.z/700.,1.),.5),row[i],length(p)-1.); gl_Position=c; }`;
const FRAGMENT = `uniform float clock; varying vec3 vWP; varying vec4 vAt; varying vec4 vLook; varying float vSide, vBody; ${NOISE}
void main(){ float s=vAt.x, foot=abs(s-.5)*2., hot=vLook.x, id=vAt.y*37.+vAt.z*91., side=s<.5?0.:19.;
 // Matter gathers at the top and rains down both legs, faster as it falls
 float drop=vn(vec3(foot*foot*5.5+foot*1.5-clock*(.30+.25*vAt.z),id,side)), knot=vn(vec3(s*17.,id,clock*.12)), lit=.10+1.5*pow(smoothstep(.30,.92,drop),1.6)+.4*(knot-.42)*(1.-foot); lit*=.25+1.5*smoothstep(.25,.85,vn(vec3(s*13.+drop*2.,id*1.7,clock*.2)));
 lit=mix(lit,.62+.7*smoothstep(.4,.9,vn(vec3(s*5.-clock*.5*sign(vAt.z-.5),id,3.))),smoothstep(.3,.9,hot)*.7);
 if(vBody>0.) lit=(.35+lit*.5)*(.25+1.5*vn(vec3(s*9.+drop,vSide*2.2+id,clock*.1))*vn(vec3(s*24.,vSide*5.+id,clock*.16)));
 float gap=vAt.w*1.25-.2+(vn(vec3(id,s*6.,1.))-.5)*.4; lit*=vAt.w>0.?smoothstep(gap-.12,gap+.12,foot):1.;   // it breaks at the top, and the rest falls back
 float edge=mix(exp(-vSide*vSide*3.2)-.04,(1.-vSide*vSide)*(1.-vSide*vSide),vBody); lit*=max(edge,0.)*vLook.y*smoothstep(-.004,.012,vLook.w);
 vec3 d=normalize(vWP-cameraPosition), o=cameraPosition-d*dot(cameraPosition,d); float before=smoothstep(1.004,.985,length(o)/${R.toFixed(1)});   // 1 in front of the face of the Sun
 vec3 cool=mix(vec3(1.,.13,.016),vec3(1.5,.40,.08),smoothstep(.2,1.1,lit)), white=mix(vec3(1.7,.72,.24),vec3(2.6,1.75,.95),smoothstep(.2,1.2,lit)), c=mix(cool,white,hot);
 float dark=before*(1.-smoothstep(.1,.5,hot))*smoothstep(.02,.07,vLook.w);
 gl_FragColor=vec4(c*lit*mix(1.,.05,dark),min(lit*.55,.6)*max(dark,before*.75*(1.-vBody))); }`;

export const plasma = (() => {
    const geo = new THREE.InstancedBufferGeometry(), at = new Float32Array((SEGMENTS + 1) * 6), index = [], n = STRANDS.reduce((a, b) => a + b), seed = new Float32Array(n * 4).map(() => chance()), slot = new Float32Array(n);
    for (let i = 0; i <= SEGMENTS; i++) { at.set([i / SEGMENTS, -1, 0, i / SEGMENTS, 1, 0], i * 6); if (i < SEGMENTS) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 2, i * 2 + 1, i * 2 + 3); }
    let k = 0; STRANDS.forEach((count, i) => { for (let j = 0; j < count; j++, k++) { slot[k] = i; seed[k * 4] = (j + seed[k * 4]) / count; seed[k * 4 + 2] = ((j * 7) % count + .5) / count; } });   // evenly round the bundle, but never in step
    geo.setIndex(index); geo.setAttribute('position', new THREE.BufferAttribute(at, 3)); geo.setAttribute('seed', new THREE.InstancedBufferAttribute(seed, 4)); geo.setAttribute('slot', new THREE.InstancedBufferAttribute(slot, 1)); geo.instanceCount = n;
    const mesh = new THREE.Mesh(geo, new THREE.ShaderMaterial({ uniforms, vertexShader: VERTEX, fragmentShader: FRAGMENT, side: THREE.DoubleSide, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor }));
    mesh.frustumCulled = false; return mesh;
})();

// --- Where everything stands ---
const eye = V(), a = V(), b = V(), c = V(), middle = V(), axis = V(), lag = new THREE.Vector3(0, 0, 1), rest = new THREE.Vector3(0, 0, 1);
const arches = Array.from({ length: PROMINENCES }, (_, i) => ({ age: 0, stay: 0, at: V(), from: V(), to: V(), tall: 0, wide: 0, twist: 0, born: false, first: [6, 15, 2][i] }));
const over = [];
// `list` holds the groups of spots with loops over them, each as { at, along }: where it is, and which way it stretches
export function standOver(list) { for (const { at, along } of list) { const from = V(), to = V(); feet(from, to, at, along, .24); over.push({ at, from, to }); } }
let still = 0, launched = FAR, wound = 0;

// Two feet either side of m, `apart` radians from each other along x
function feet(from, to, m, x, apart) { from.copy(m).multiplyScalar(Math.cos(apart / 2)).addScaledVector(x, -Math.sin(apart / 2)); to.copy(m).multiplyScalar(Math.cos(apart / 2)).addScaledVector(x, Math.sin(apart / 2)); }

// A new prominence: somewhere on the edge as you see it now, in the picture, and away from the others
function erupt(p, sun, limb) {
    let best = -1; const wide = p.born ? 1 : camera.aspect / 1.5;   // the first ones stand in the same place whatever the shape of the window
    a.set(0, 1, 0).cross(eye).normalize(); b.crossVectors(eye, a);
    for (let i = 0; i < 14; i++) {
        const round = chance() * Math.PI * 2, over = limb + between(-.04, .14);
        middle.copy(eye).multiplyScalar(Math.cos(over)).addScaledVector(a, Math.cos(round) * Math.sin(over)).addScaledVector(b, Math.sin(round) * Math.sin(over));
        c.copy(middle).multiplyScalar(R * 1.1).applyMatrix4(sun.matrixWorld).project(camera);
        let score = chance() * .3 + Math.min(1.2, ...arches.filter(o => o !== p && o.born).map(o => o.at.distanceTo(middle))) - (Math.abs(c.x * wide) > .92 || Math.abs(c.y) > .84 ? 2 : 0);
        if (score > best || i === 0) { best = score; p.at.copy(middle); }
    }
    // Mostly side on, so you can see through the arch
    axis.crossVectors(eye, p.at).normalize().applyAxisAngle(p.at, between(-.5, .5)); const apart = between(.18, .48);
    feet(p.from, p.to, p.at, axis, apart);
    Object.assign(p, { age: 0, born: true, stay: between(...STAY), tall: apart * between(.42, .86), wide: between(.030, .065), twist: between(.10, .34) * (chance() < .5 ? -1 : 1) });
}
function put(i, from, to, tall, wide, broken, twist, hot, bright, row = 0) {
    uniforms.from.value[i].set(from.x, from.y, from.z, tall); uniforms.to.value[i].set(to.x, to.y, to.z, wide); uniforms.how.value[i].set(broken, twist, hot, bright); uniforms.row.value[i] = row;
}
const ease = t => { const x = clamp(t); return x * x * (3 - 2 * x); };

export function updatePlasma(dt, look, sun) {
    const here = 1 - smoothstep(look.crush.value, .02, .15); plasma.visible = here > 0; if (!here) { still = 0; return; }
    const away = camera.position.length(), limb = Math.acos(clamp(R / Math.max(away, R * 1.01))), lift = 1 + .5 * look.awake.value, visited = look.visited.value;
    renderer.getDrawingBufferSize(lensSize); uniforms.lens.value.set(lensSize.x, lensSize.y, R / Math.sqrt(Math.max(away * away - R * R, 1)) / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * lensSize.y / 2);
    turn.copy(sun.quaternion).invert(); eye.copy(camera.position).normalize().applyQuaternion(turn);

    // Prominences rise, stay, break and come back somewhere else
    arches.forEach((p, i) => {
        if (!p.born) { erupt(p, sun, limb); p.age = p.first; }
        const off = Math.abs(p.at.angleTo(eye) - limb) > .45, rate = off ? 3 : 1;   // you have gone round to another side: make way for one you can see
        p.age += dt * rate * (reducedMotion ? .3 : 1);
        const end = RISE + p.stay, up = ease(p.age / RISE), broken = ease((p.age - end) / BREAK); if (off && p.age < end && p.age > RISE) p.age = end;
        if (broken >= 1) { erupt(p, sun, limb); return; }
        put(i, p.from, p.to, p.tall * (.15 + .85 * up) * lift * (1 + .12 * (p.age - RISE) / end * up), p.wide, broken, p.twist, .06, up * here * (1 + .5 * look.awake.value) * .62);
    });

    // The finger's loop. One foot goes with your finger and the other trails behind it
    const { finger, touch } = look, on = touch.value * visited, free = launched > LAUNCH;
    if (on < .02) { lag.copy(finger.value); rest.copy(finger.value); still = 0; }
    lag.lerp(finger.value, 1 - Math.exp(-3.2 * dt)).normalize();
    if (rest.distanceTo(finger.value) > look.steady.value) { rest.copy(finger.value); still = Math.max(0, still - .6); } else if (on > .5 && free && look.flare.value.w > FLARE * .6 && !reducedMotion) still += dt;
    wound = damp(wound, free ? clamp(still / WIND) : wound, 8, dt); launched += dt; look.flare.value.w += dt;
    if (still >= WIND) { still = 0; launched = 0; look.flare.value.set(...middle.copy(rest).toArray(), 0); look.flareAlong.value.crossVectors(axisF, rest).normalize(); }
    if (free) {
        a.subVectors(finger.value, lag); const pull = a.length(), f = finger.value;
        if (pull > .02) axisF.lerp(a.divideScalar(pull), 1 - Math.exp(-9 * dt)); axisF.addScaledVector(f, -axisF.dot(f)); if (axisF.lengthSq() < 1e-4) axisF.set(f.y, -f.x, .1); axisF.normalize();
        middle.addVectors(f, lag).normalize(); const apart = .22 + pull * 1.1 + .06 * wound; feet(a, b, middle, c.copy(axisF).addScaledVector(middle, -axisF.dot(middle)).normalize(), apart);
        put(FINGER, a, b, (.10 + apart * .42 + .10 * wound) * ease(on), .036 + .012 * wound, 0, .5 + 2.2 * wound, .55 + .45 * wound, on * here * (1.25 + .05 * wound) * ease((launched - LAUNCH) / 1.2));
    } else {
        // Let go: it tears loose and flies off
        const t = launched / LAUNCH, h = uniforms.from.value[FINGER], s = uniforms.how.value[FINGER], fly = 1 - (1 - t) ** 2; h.w = .32 + 1.7 * fly; uniforms.to.value[FINGER].w = .048 + .15 * fly; s.set(t * .85, 2.7 - 1.4 * fly, 1, here * 1.3 * (1 - ease(t * 1.15 - .15)));
        wound = 0;
    }
    // Thin hot loops always stand over two groups of spots. They show only near the edge: against the face they would be scratches
    over.forEach((o, i) => put(HOT + i, o.from, o.to, .15 * lift, 0, 0, 0, .55, here * .3 * smoothstep(o.at.angleTo(eye), limb - .5, limb - .1), .16));
    // The arcade that joins the two ribbons, growing as they part
    const since = look.flare.value.w;
    if (since < FLARE) {
        const gap = .02 + .20 * (1 - Math.exp(-since * .55)), f = middle.copy(look.flare.value); c.crossVectors(f, look.flareAlong.value).normalize(); feet(a, b, f, c, gap * 2);
        put(ARCADE, a, b, .03 + gap * 1.15 * ease(since / 4), 0, 0, 0, mix(1, .25, ease((since - 3) / 8)), here * ease((since - .25) / 1.2) * (1 - ease((since - 7) / 6)) * .85, .34);
    } else uniforms.how.value[ARCADE].w = 0;
}
const lensSize = new THREE.Vector2(), turn = new THREE.Quaternion(), axisF = new THREE.Vector3(1, 0, 0);
