// flight.js — the dust you fly through. It hangs still in space, so going past it shows how fast you are.
//
// Every mote is a hair-thin line from where it is on screen to where it was a moment ago: a point while you are still, a needle of
// light when you rush. The stars are drawn out a little in the same way, and the world you're going to blooms ahead of you.

import * as THREE from 'three';
import { camera } from './scene.js';
import { state } from './state.js';
import { flight } from './camera.js';
import { additive, shared, solarSystem } from './space.js';
import { catalog } from './sky-data.js';
import { starDirections, STAR_RADIUS } from './sky.js';
import { clamp, damp, mix, reducedMotion } from './helpers.js';

const SHUTTER = 1 / 20;                 // how long each needle remembers, in seconds
const REACH = [150, 460, 1400], EACH = 5200;   // the dust repeats in boxes this big, with so many motes in each: fine dust for close by, coarser for crossing the system
const RESTING = .1;                     // the share of it you can see any of while you are still
const FAINTEST = 4.6;                   // stars dimmer than this magnitude are not drawn out
const GOLD = new THREE.Color(1, .62, .27), GREY = new THREE.Color(.78, .72, .66), CUT = 500;   // CUT: further than this in one frame is a cut, not a flight

const look = {
    before: { value: new THREE.Matrix4() },     // from the space of this frame's camera to that of the last frame's
    since: { value: 0 },                        // how many of those frames the shutter is open for
    grown: { value: new THREE.Vector2(1, 1) },  // how much wider the lens was then
    pixel: { value: new THREE.Vector2() }, eye: { value: new THREE.Vector3() },
    rush: { value: 0 }, show: { value: 0 }, step: { value: 0 },   // step: how far you go while the shutter is open
    reading: { value: 0 },                      // 1 while there is text on the left
    ahead: { value: new THREE.Vector3(0, 0, -1) }, going: { value: new THREE.Vector3(0, 0, -1) }, tint: { value: new THREE.Color() },   // which way the world you're going to is, which way you are moving, and that world's colour
};

// Draws a line one pixel wide from `now` to `was`, both as seen by the camera
const NEEDLE = `uniform mat4 before; uniform vec2 grown, pixel; uniform vec3 eye, ahead, going, tint; uniform float since, rush, show, step_, reading;
varying vec2 vAt; varying float vLong; varying vec3 vLight;
const float NEAR=-4.;
void draw(vec3 now, vec3 was, vec3 gone, vec3 light){
  gl_Position=vec4(2.,2.,2.,1.); vLight=light; vAt=vec2(0.); vLong=0.;
  if(now.z>NEAR||max(light.r,max(light.g,light.b))<.002) return;
  if(was.z>NEAR) was=mix(now,was,(NEAR-now.z)/(was.z-now.z));   // it was beside or behind you: as far back as the lens can see
  if(gone.z>NEAR) gone=mix(now,gone,(NEAR-now.z)/(gone.z-now.z));
  vec4 a=projectionMatrix*vec4(now,1.), b=projectionMatrix*vec4(was,1.); vec2 p=a.xy/a.w/pixel, q=b.xy/b.w*mix(vec2(1.),grown,since)/pixel, d=p-q; float l=length(d);
  vec4 g=projectionMatrix*vec4(gone,1.); vec2 e=p-g.xy/g.w/pixel;   // where it would have been if you had only moved, and not turned
  vLight*=mix(1.,smoothstep(.6,.97,dot(d,e)/max(l*length(e),1e-3)),smoothstep(.08,.3,rush))*pow(min(1.,90./max(l,1.)),.3);   // drop the few that cut across the stream
  vec2 dir=l>.001?d/l:vec2(1.,0.); vLong=l; vAt=vec2(mix(-2.,l+2.,position.x),position.y*2.);
  gl_Position=vec4((q+dir*vAt.x+vec2(-dir.y,dir.x)*vAt.y)*pixel*a.w,a.z,a.w); }
float clearOfText(vec3 now){ vec4 a=projectionMatrix*vec4(now,1.); return mix(1.,mix(.0,.45,rush),reading*(1.-smoothstep(-.32,.02,a.x/a.w))); }`;
const needle = {
    ...additive, uniforms: { ...look, step_: look.step },
    // Brightest at its head, and as thin as a line can be
    fragmentShader: `varying vec2 vAt; varying float vLong; varying vec3 vLight;
void main(){ float x=clamp(vAt.x,0.,vLong), u=vLong>.5?x/vLong:1.; vec2 d=vec2(vAt.x-x,vAt.y);
  gl_FragColor=vec4(vLight*exp(-dot(d,d)*2.1)*mix(1.,u*u,min(vLong*.2,1.)),1.); }`,
};
const quad = new THREE.BufferGeometry(); quad.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, -1, 0, 1, -1, 0, 1, 1, 0, 0, 1, 0]), 3)); quad.setIndex([0, 1, 2, 0, 2, 3]);
function needles(attributes, count, vertexShader) {
    const geo = new THREE.InstancedBufferGeometry(); geo.index = quad.index; geo.setAttribute('position', quad.attributes.position); geo.instanceCount = count;
    for (const [name, [data, size]] of Object.entries(attributes)) geo.setAttribute(name, new THREE.InstancedBufferAttribute(data, size));
    const mesh = new THREE.Mesh(geo, new THREE.ShaderMaterial({ ...needle, vertexShader: NEEDLE + vertexShader }));
    mesh.frustumCulled = false; solarSystem.add(mesh); return mesh;
}

let dust, stars, bloom;
if (!reducedMotion) {
    // x, y, z: where in its box, 0..1. w: which one it is, 0..1; the first of them are the few that show while you are still
    const n = EACH * REACH.length, mote = new Float32Array(n * 4), box = new Float32Array(n);
    for (let i = 0; i < n; i++) { mote.set([Math.random(), Math.random(), Math.random(), i / n], i * 4); box[i] = REACH[i % REACH.length]; }
    dust = needles({ mote: [mote, 4], box: [box, 1] }, n, `attribute vec4 mote; attribute float box;
void main(){
  vec3 o=(fract(mote.xyz-eye/box+.5)-.5)*box, now=(viewMatrix*vec4(o,0.)).xyz; float r=length(o), id=fract(mote.w*7919.3);   // it wraps round the camera, out of sight
  float light=smoothstep(.5,.34,r/box)*smoothstep(.012,.05,r/box)*(1.-smoothstep(.16,.42,step_/box));   // the fine dust fades as you outrun it, and the coarse takes over
  vec3 way=o/max(r,1e-3), toSun=normalize(-(eye+o)); float glare=max(dot(way,toSun),0.);
  float calm=step(mote.w,${RESTING.toFixed(2)})*mix(.05,.42,id*id*id)*(.55+2.2*pow(glare,6.));
  float fast=mix(.08,2.6,pow(id,5.))*(.75+.9*pow(glare,4.));
  vec3 sunlit=mix(vec3(1.,.95,.88),vec3(1.,.68,.34),.25+.6*glare*glare), c=mix(sunlit,tint*1.2,rush*(.3+.7*smoothstep(.1,.9,dot(way,ahead))));
  draw(now,mix(now,(before*vec4(now,1.)).xyz,since),now+mat3(viewMatrix)*going*step_,c*light*show*mix(calm,fast,smoothstep(.02,.4,rush))*clearOfText(now)); }`);

    // The stars are too far off to move, so they are drawn out by a set share, away from where you are heading
    const seen = catalog.map((s, i) => [i, s[2]]).filter(s => s[1] < FAINTEST), star = new Float32Array(seen.length * 4);
    seen.forEach(([i, mag], j) => { starDirections[i].toArray(star, j * 4); star[j * 4 + 3] = 10 ** (-.14 * mag); });
    stars = needles({ star: [star, 4] }, seen.length, `attribute vec4 star;
void main(){ vec3 now=mat3(viewMatrix)*star.xyz*${STAR_RADIUS.toFixed(1)}, was=mix(now,mat3(before)*now,since)+mat3(viewMatrix)*going*rush*${(STAR_RADIUS * .035).toFixed(1)};
  draw(now,was,now+mat3(viewMatrix)*going*1e3,vec3(.93,.96,1.)*star.w*.42*smoothstep(.04,.5,rush)*show*clearOfText(now)); }`);

    // The world's own light, spilling round it from behind while you race towards it: a thin bright edge and fine rays
    bloom = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ ...additive, uniforms: { tint: look.tint, reading: look.reading, power: { value: 0 }, body: { value: 0 } },
        vertexShader: 'varying vec2 vUv; varying float vX; void main(){ vUv=position.xy; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); vX=gl_Position.x/gl_Position.w; }',
        fragmentShader: `uniform vec3 tint; uniform float power, body, reading; varying vec2 vUv; varying float vX;
float h(float n){ return fract(sin(n)*43758.5453); } float ray(float a, float n){ float x=a*n, i=floor(x), f=fract(x); f=f*f*(3.-2.*f); return mix(h(mod(i,n)),h(mod(i+1.,n)),f); }
// Rays narrower than a pixel melt into an even glow, or they would sparkle
void main(){ float r=length(vUv); if(r>1.) discard; float a=atan(vUv.y,vUv.x)*.15915494+.5, o=max(r-body,0.)/(1.-body);
  float fine=length(fwidth(vUv))*.159/max(r,1e-3), rays=mix(.08,pow(ray(a,720.),6.)*.8,1.-smoothstep(.2,.45,fine*720.))+mix(.08,pow(ray(a+.37,310.),7.),1.-smoothstep(.2,.45,fine*310.)), reach=mix(5.,14.,ray(a,47.)), glow=exp(-o*60.)*.9+exp(-o*14.)*.10+exp(-o*reach)*.42*rays;
  gl_FragColor=vec4(mix(tint,vec3(1.,.96,.9),exp(-o*45.)*.6)*power*glow*smoothstep(1.,.5,r)*mix(1.,.25+.75*smoothstep(-.4,.0,vX),reading),1.); }` }));
    bloom.frustumCulled = false; solarSystem.add(bloom);
}

const deepen = (c, grey) => Math.max(grey + (c - grey) * 1.55, .05);   // these are pale colours, and light this thin needs a stronger one
const last = { view: new THREE.Matrix4(), eye: new THREE.Vector3(), wide: 1, tall: 1, fresh: false }, middle = new THREE.Vector3(), colour = new THREE.Color(), { smoothstep } = THREE.MathUtils;
let lit = null;   // the world the bloom is behind
// Every frame, after the camera. `free` is false while the film plays: then nothing of this may show
export function updateFlight(dt, time, free) {
    if (reducedMotion) return;
    dust.visible = free; stars.visible = bloom.visible = free && (flight.rush > .004 || flight.t > 0 && flight.t < 1);
    if (!free) { look.show.value = 0; last.fresh = false; return; }
    const { to, t, rush, figure } = flight, eye = look.eye.value.copy(camera.position), px = camera.projectionMatrix.elements;
    const moved = eye.distanceTo(last.eye); if (!last.fresh || moved > CUT || !dt) { last.view.copy(camera.matrixWorldInverse); last.eye.copy(eye); last.wide = px[0]; last.tall = px[5]; last.fresh = true; }
    look.before.value.multiplyMatrices(last.view, camera.matrixWorld); look.grown.value.set(last.wide / px[0], last.tall / px[5]);
    look.since.value = dt ? SHUTTER / dt * mix(.25, 1, smoothstep(rush, 0, .3)) : 0;   // still, they are points and not dashes
    look.step.value = dt ? eye.distanceTo(last.eye) * SHUTTER / dt : 0;
    if (moved > .01) look.going.value.subVectors(eye, last.eye).normalize();
    last.view.copy(camera.matrixWorldInverse); last.eye.copy(eye); last.wide = px[0]; last.tall = px[5];

    look.pixel.value.set(2 / innerWidth, 2 / innerHeight); look.rush.value = rush;
    look.show.value = damp(look.show.value, state.started && t > 0 ? 1 - clamp(shared.crush.value * 2) : 0, 1.5, dt);
    look.reading.value = damp(look.reading.value, to || figure ? 1 : 0, 5, dt);
    dust.geometry.instanceCount = Math.ceil(EACH * REACH.length * (rush > .015 ? 1 : RESTING));   // at rest only the first few are drawn at all

    const glow = to?.mesh.userData.glow; if (glow) colour.set(glow); else colour.copy(figure || to && !to.star ? GREY : GOLD);
    const c = colour, grey = (c.r + c.g + c.b) / 3; c.setRGB(deepen(c.r, grey), deepen(c.g, grey), deepen(c.b, grey)); look.tint.value.lerp(c, 1 - Math.exp(-9 * dt));
    // Change your mind on the way, and the light goes out behind the first world before it comes up behind the next
    const { power, body } = bloom.material.uniforms;
    if (lit !== to) { power.value = damp(power.value, 0, 16, dt); if (power.value < .02) lit = to; }
    else power.value = damp(power.value, smoothstep(t, .04, .3) * (1 - smoothstep(t, .36, .74)) * (to ? 1.1 : figure ? 0 : .5), 20, dt);
    if (to) middle.copy(to.position); else if (figure) middle.copy(figure.centre); else middle.set(0, 0, 0);
    look.ahead.value.subVectors(middle, eye); look.ahead.value.normalize();
    if (lit) middle.copy(lit.position); else middle.set(0, 0, 0);
    const far = eye.distanceTo(middle), size = lit?.size ?? 100, wide = Math.max(size * 3.4, far * .16); bloom.position.copy(middle); bloom.quaternion.copy(camera.quaternion); bloom.scale.setScalar(wide); body.value = Math.min(size / wide, .9);
}
