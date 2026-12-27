// studio.js — a small stage of its own, where the worlds pose for the dock and for their portraits on the card.
//
// They are the same worlds as in space, wearing the same shaders, so whatever is done to a world shows up here by itself.
// Each has a camera of its own, straight in front of it, so all nine are lit and seen from the same side however far apart
// they hang. They are drawn into one small picture, which is then laid over the finished frame: solid where there is a world,
// and only adding light where there is a glow.

import * as THREE from 'three';
import { renderer } from './scene.js';
import { shared } from './space.js';
import { dress, planets } from './bodies.js';
import { corona, sunMesh } from './sun.js';
import { reducedMotion } from './helpers.js';

const AWAY = 9;                                       // how far off a camera stands, in radii of its world
const HIGH = THREE.MathUtils.degToRad(21);            // looking down a little, so Saturn's rings lie open
const SUNLIGHT = [-.5, .47, .73], FAR_OUT = 2400;    // where the light comes from as you look at it (left, up, towards you), and how far off the Sun is
const FACETS = [64, 40];                              // enough for a ball this small
const THREAD = 30, STAR = 31;                         // the layers of what isn't a world: under them all, and among them

const back = new THREE.Vector3(0, Math.sin(HIGH), Math.cos(HIGH)), up = new THREE.Vector3(0, Math.cos(HIGH), -Math.sin(HIGH)), right = new THREE.Vector3(1, 0, 0);
const spot = new THREE.Vector3().addScaledVector(right, SUNLIGHT[0]).addScaledVector(up, SUNLIGHT[1]).addScaledVector(back, SUNLIGHT[2]).normalize().multiplyScalar(-FAR_OUT);   // the light in a world's shader comes from the middle of space
const stage = new THREE.Scene(), all = new THREE.Vector4(), rig = new THREE.ArrayCamera(); rig.layers.enableAll();

const camera = layer => { const c = new THREE.PerspectiveCamera(); c.layers.set(layer); c.viewport = all; return c; };
const thread = camera(THREAD), star = camera(STAR);

// Every world has a layer to itself, which only its own camera sees
function pose(object, i, at, radius, more) {
    object.traverse(o => {
        o.layers.set(i); o.frustumCulled = false; const m = o.material, ball = o.geometry?.type === 'SphereGeometry' && o.geometry.parameters;
        if (ball) o.geometry = new THREE.SphereGeometry(ball.radius, ...FACETS);
        // A glow has to leave no mark in the picture's alpha, or it would blot out what is behind it
        const adds = m?.blending === THREE.AdditiveBlending; if (!adds && !(m?.blending === THREE.CustomBlending && m.blendDst === THREE.OneFactor)) return;
        const light = o.material = m.clone(); Object.assign(light, { uniforms: m.uniforms, blending: THREE.CustomBlending, blendSrc: adds ? THREE.SrcAlphaFactor : m.blendSrc, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor });
    });
    stage.add(object);
    const eye = camera(i); eye.position.copy(at).addScaledVector(back, radius * AWAY); eye.rotation.x = -HIGH; eye.updateMatrixWorld();
    return { eye, at, radius, ...more };
}
function sun() {
    const group = new THREE.Group(), ball = sunMesh.clone(false), glow = corona.clone(); ball.scale.setScalar(1); glow.scale.setScalar(1); glow.rotation.set(-HIGH, 0, 0); group.add(ball, glow);
    return pose(group, 0, new THREE.Vector3(), ball.geometry.parameters.radius, { name: 'Sun', ball, disc: .66 });   // disc: how much of its portrait it fills. The rest is for its glow
}
export const cast = [sun(), ...planets.map(({ data }, i) => {
    // The lamp is yours: it hangs where you point, a little in front of them
    const tilt = new THREE.Group(), lamp = { hand: { value: new THREE.Vector3() }, handI: { value: 0 }, handR: { value: data.size * 3 }, touch: { value: 0 }, pointing: { value: 0 } };
    tilt.position.copy(spot); tilt.rotation.z = THREE.MathUtils.degToRad(data.tilt);
    const w = dress(data, tilt, lamp); w.mesh.rotation.y = 3.9 + i * 1.7; if (w.moonOrbit) w.moonOrbit.visible = false;
    return pose(tilt, i + 1, spot, data.size, { name: data.name, ball: w.mesh, lamp, lean: tilt.rotation.z, uniforms: w.uniforms, disc: data.ringTex ? .42 : .97 });
})];

// Puts a world at x, y in a picture w by h, r in radius. y counts upwards
function frame({ eye, radius }, x, y, r, w, h) {
    const near = radius * (AWAY - 3), k = near / (r * Math.sqrt(AWAY * AWAY - 1));
    eye.projectionMatrix.makePerspective(-x * k, (w - x) * k, (h - y) * k, -y * k, near, radius * (AWAY + 3)); eye.projectionMatrixInverse.copy(eye.projectionMatrix).invert();
}
// Where a circle round a world is, `turn` round it in the plane of its equator: across, up, and towards you
export function round({ lean = 0 }, turn, out) {
    const x = Math.cos(lean) * Math.cos(turn), y = Math.sin(lean) * Math.cos(turn), z = Math.sin(turn);
    return out.set(x, y * up.y + z * up.z, y * back.y + z * back.z);
}
// Things that aren't worlds. Their shaders put them in place themselves
export function hang(mesh, among) { mesh.layers.set(among ? STAR : THREAD); mesh.frustumCulled = false; stage.add(mesh); }
// The same for something that comes when the rest is already on show: its shader is built first, on another thread
export async function hangLater(mesh, among) {
    const apart = new THREE.Scene(), was = renderer.getRenderTarget(); apart.add(mesh);
    renderer.setRenderTarget(buffer); const ready = renderer.compileAsync(apart, thread); renderer.setRenderTarget(was); await ready; hang(mesh, among);
}

export const view = { value: new THREE.Vector3(1, 1, 0) };   // how wide and high the picture of the row is, and how far in it starts: that is less than a pixel, so that its pixels are the canvas's

// --- Laying the picture over the frame ---
const buffer = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 });
export const lay = {
    picture: { value: buffer.texture }, box: { value: new THREE.Vector4(0, 0, 1, 1) },   // where it goes on the canvas, in pixels: left, bottom, width, height
    canvas: { value: new THREE.Vector2(1, 1) }, scale: { value: 1 }, shown: { value: 1 }, time: shared.time, grain: { value: reducedMotion ? 0 : 1 },
    thread: { value: new THREE.Vector4() },        // the line they hang on: its middle, how low it hangs there, half its length, how far its ends rise
    light: { value: new THREE.Vector4() },         // what you point at is brighter: where, and by how much. Then the same for the one you're asked to choose
    here: { value: 0 }, dusk: { value: .6 },        // so is where you are. And how dark it is behind them
};
const over = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    uniforms: lay, transparent: true, depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    vertexShader: 'uniform vec4 box; uniform vec2 canvas; void main(){ gl_Position=vec4((box.xy+(position.xy*.5+.5)*box.zw)/canvas*2.-1.,0.,1.); }',
    fragmentShader: `uniform sampler2D picture; uniform vec4 box, thread, light; uniform float scale, shown, time, grain, here, dusk;
float h(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453); }
void main(){ vec2 q=(gl_FragCoord.xy-box.xy)/box.zw, p=(gl_FragCoord.xy-box.xy)/scale;
 vec4 c=texture2D(picture,q); vec3 col=c.rgb; float a=min(c.a,1.);
 vec3 near=(p.x-vec3(light.x,here,light.z))/vec3(40.,26.,22.); near=exp(-near*near); if(dusk>0.) col*=1.+dot(near,vec3(light.y,.3,light.w));
 // the same film as the rest of the picture (GRADE in shaders.js)
 col=1.-exp(-col*1.15); float lum=dot(col,vec3(.21,.72,.07)); col=mix(col,col*vec3(.93,1.,1.1),(1.-lum)*.35);
 col=mix(col*12.92,1.055*pow(max(col,vec3(0.)),vec3(1./2.4))-.055,step(.0031308,col));
 float n=h(q*vec2(box.z/box.w,1.)*900.+fract(time)*61.)-.5; col=max(col+n*.03*grain*a*step(1e-4,dusk),0.);
 float x=(p.x-thread.x)/thread.z, y=(p.y-thread.y-thread.w*x*x)/34., dark=dusk*exp(-y*y)*smoothstep(1.12,.6,abs(x));
 vec2 e=min(p,box.zw/scale-p); col*=mix(1.,smoothstep(0.,22.,min(e.x,box.w/scale-p.y)),step(1e-4,dusk));   // a glow never ends in an edge
 if(dusk==0.) col*=mix(smoothstep(.5,.34,length(q-.5)),1.,a);   // and a portrait has no room for all of it
 float cover=1.-(1.-a)*(1.-dark-n*.012*step(.004,dark))*(1.-(dusk>0.?.8:1.)*max(col.r,max(col.g,col.b))*(1.-a));
 gl_FragColor=vec4(col,cover)*shown; }`,
}));
over.frustumCulled = false; over.layers.set(THREAD);

// Draws whatever `rig` is looking at into `buffer`, and then lays it on `to`
function shoot(w, h, to) {
    const was = renderer.getRenderTarget(), alpha = renderer.getClearAlpha(), clears = renderer.autoClear;
    if (buffer.width !== w || buffer.height !== h) buffer.setSize(w, h); all.set(0, 0, w, h);
    renderer.setClearAlpha(0); renderer.autoClear = true; renderer.setRenderTarget(buffer); renderer.render(stage, rig);
    renderer.setRenderTarget(to); if (to) renderer.clear(); renderer.autoClear = false; renderer.render(over, thread);
    renderer.setClearAlpha(alpha); renderer.autoClear = clears; renderer.setRenderTarget(was);
}
// The row of them, in the part of the window that starts at `left` and is w by h, along its bottom edge. `at` says where each one hangs: x (from `middle`), y and radius
export function drawRow(left, w, h, at, middle = 0) {
    const k = renderer.getDrawingBufferSize(lay.canvas.value).x / innerWidth, box = lay.box.value;
    box.set(Math.floor(left * k), 0, Math.ceil(w * k) + 1, Math.ceil(h * k)); lay.scale.value = k; view.value.set(box.z / k, box.w / k, left - box.x / k);
    rig.cameras.length = 0; rig.cameras.push(thread);
    cast.forEach((c, i) => { const { x, y, r } = at[i]; if (r < .3) return; frame(c, x + middle + view.value.z, y, r, view.value.x, view.value.y); rig.cameras.push(c.eye); });
    rig.cameras.push(star); shoot(box.z, box.w, null);
}
// The line and its sparks with nothing on it, unseen: so that the graphics card meets those early too
export function emptyRow() { lay.shown.value = 0; drawRow(0, 64, 64, cast.map(() => ({ r: 0 }))); lay.shown.value = 1; }
// Hangs your lamp x, y from the middle of a world and z in front of it, where it is r in radius
export function light({ lamp, at, radius }, x, y, z, r, bright) {
    if (!lamp) return; const k = radius / Math.max(r, .1); lamp.handI.value = bright;   // while the title shows they have no size yet, and a lamp endlessly far away would turn its portrait black
    lamp.hand.value.copy(at).addScaledVector(right, x * k).addScaledVector(up, y * k).addScaledVector(back, z * k);
}

// --- Portraits ---
const PX = 256, paper = new THREE.WebGLRenderTarget(PX, PX, { depthBuffer: false }), sheet = document.createElement('canvas'); sheet.width = sheet.height = PX;
const pause = ms => new Promise(done => setTimeout(done, ms));
// Its pictures have to be in first, but for those only the film needs
export const canPose = ({ ball }) => Object.values(ball.material.uniforms).every(({ value }) => !value?.isTexture || value.image || value.userData.later);
// Draws a world's portrait on `paper`
export function sit(c) {
    const { box, scale, shown, dusk } = lay, keep = [box.value.clone(), scale.value, shown.value, dusk.value], lit = c.lamp?.handI.value, awake = c.uniforms?.awake.value, r = PX / 2 * c.disc;
    box.value.set(0, 0, PX, PX); lay.canvas.value.set(PX, PX); scale.value = shown.value = 1; dusk.value = 0; if (c.lamp) { c.lamp.handI.value = 0; c.uniforms.awake.value = 0; }
    frame(c, PX / 2, PX / 2, r, PX, PX); rig.cameras.length = 0; rig.cameras.push(c.eye); shoot(PX, PX, paper);
    box.value.copy(keep[0]); [, scale.value, shown.value, dusk.value] = keep; if (c.lamp) { c.lamp.handI.value = lit; c.uniforms.awake.value = awake; }
}
// Takes one and gives back where to find it. Reading from the graphics card would hold everything up until it had finished, so
// this asks for a copy and collects it when it's ready
export async function portrait(c) {
    sit(c);
    const gl = renderer.getContext(), bytes = new Uint8ClampedArray(PX * PX * 4), copy = gl.createBuffer(), was = renderer.getRenderTarget();
    renderer.setRenderTarget(paper); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, copy); gl.bufferData(gl.PIXEL_PACK_BUFFER, bytes.length, gl.STREAM_READ); gl.readPixels(0, 0, PX, PX, gl.RGBA, gl.UNSIGNED_BYTE, 0);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null); renderer.setRenderTarget(was);
    const done = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); gl.flush();
    do await pause(8); while (gl.clientWaitSync(done, 0, 0) === gl.TIMEOUT_EXPIRED); gl.deleteSync(done);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, copy); gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, bytes); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null); gl.deleteBuffer(copy);
    // The card counts rows from the bottom, and its colours are already multiplied by how solid they are
    const out = new ImageData(PX, PX);
    for (let y = 0, o = 0; y < PX; y++) for (let x = 0, i = (PX - 1 - y) * PX * 4; x < PX; x++, i += 4, o += 4) { const a = bytes[i + 3]; for (let n = 0; n < 3; n++) out.data[o + n] = a ? bytes[i + n] * 255 / a : 0; out.data[o + 3] = a; }
    sheet.getContext('2d').putImageData(out, 0, 0);
    return new Promise(give => sheet.toBlob(b => give(URL.createObjectURL(b))));
}

// Its shaders, on other threads, before anything here has to be seen
export function warmUp() {
    const was = renderer.getRenderTarget(); renderer.setRenderTarget(buffer);
    const ready = [renderer.compileAsync(stage, rig)]; renderer.setRenderTarget(null); ready.push(renderer.compileAsync(over, thread)); renderer.setRenderTarget(was);
    return Promise.all(ready);
}
