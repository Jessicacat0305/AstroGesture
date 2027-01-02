// lamp.js — the night sky is full of figures, too faint to see, and your hand is a lamp. Where it goes, dust gathers into their drawings and
// lights up, warm close to it, and behind it they cool and scatter again. The one you point at draws itself and stays lit. Go there, and
// it is still lit when you arrive, until its own body of stardust takes its place (figures.js).
//
// They are the same drawings (data/figures), and hang exactly where the figures will stand. All 22 are one cloud of points on the inside
// of the sky, with a little loose dust everywhere else, and only what is in the light is drawn.

import * as THREE from 'three';
import { camera, composer, renderer, scene } from '../scene.js';
import { atlas, state } from '../state.js';
import { sky } from '../bodies.js';
import { flight } from '../camera.js';
import { behindBody } from '../constellations.js';
import { pointer, pointerOnSky } from '../interaction.js';
import { onUI } from '../ui.js';
import { CUES, howLong } from '../finale/timeline.js';
import { STAR_RADIUS, skyDirection } from '../sky.js';
import { damp, reducedMotion } from '../helpers.js';
import { along, read } from './dust.js';
import { order } from './facts.js';
import { hasBody } from './figures.js';
import { plates } from './plates.js';
import { button, onPoint } from './row.js';

const APART = .00085, INSIDE = .0042, LOOSE = 26000;        // how far apart the grains are on a line and in a body, in radians: a pixel is about .0007. And how many belong to no figure
const WIDER = { hand: 1.6, finger: 1.3 };                  // how much wider the light is when a hand covers part of it
const TRAIL = 12, EVERY = .085, COOLS = .5;                // how many places the light remembers, how many seconds apart they are, and how long until what it leaves behind is down to a third
const WAVE = { at: -1.05, speed: .5, long: 5 };           // as the opening lands, light goes out from the Sun over the whole sky, and every figure shows for a moment: when it sets off, in seconds from landing, how fast it goes, in radians a second, and how long that takes
const DRAWS = 1.5, TAKEN = [1.1, 1.4];                     // how fast the one you point at draws itself, in radians a second. When its own body forms: how long until this one lets go, and how long that takes

// --- The cloud ---
const uniforms = {
    lamps: { value: Array.from({ length: TRAIL }, () => new THREE.Vector4()) }, glow: { value: new Float32Array(order.length) }, dark: { value: new Float32Array(order.length) }, from: { value: new THREE.Vector4(0, 0, 1, 0) },
    wave: { value: new THREE.Vector4(0, 0, 1, -1) }, wide: { value: 1 }, time: { value: 0 }, px: { value: 1 }, pixel: { value: new THREE.Vector2() }, still: { value: reducedMotion ? 1 : 0 },
};
const material = new THREE.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `uniform vec4 lamps[${TRAIL}], from, wave; uniform float glow[${order.length}], dark[${order.length}], wide, time, px, still; uniform vec2 pixel; attribute vec4 what; varying vec3 vC;
    void main(){
      vec3 d=position; int id=int(what.x*255.+.5); bool loose=id>=${order.length}; float seed=fract(what.y*57.31+what.w*13.7), light=0., heat=0.;
      // How near it is to the way the light has come, and how long ago that was
      for(int i=0;i<${TRAIL - 1};i++){ vec4 a=lamps[i], b=lamps[i+1]; if(a.w+b.w<=0.) continue;
        vec3 ab=b.xyz-a.xyz, off=d-a.xyz; float t=clamp(dot(off,ab)/max(dot(ab,ab),1e-9),0.,1.); off-=ab*t; float q=dot(off,off)/(wide*wide), lit=mix(a.w,b.w,t);
        light=max(light,lit*exp(-q/.021)); heat=max(heat,lit*lit*exp(-q/.0075)); }
      float edge=0.;
      if(!loose){
        light*=1.-dark[id]; heat*=1.-dark[id];
        // The one you point at draws itself, starting from there
        float reach=from.w-acos(clamp(dot(d,from.xyz),-1.,1.)), g=glow[id]; edge=exp(-reach*reach/.0011)*step(.004,from.w)*g; light=max(light,g*smoothstep(0.,.05,reach)*.84); }
      // And the light that goes out from the Sun
      if(wave.w>0.){ float far=wave.w-acos(clamp(dot(d,wave.xyz),-1.,1.)), wash=smoothstep(-.04,.06,far)*exp(-max(far,0.)*max(far,0.)*2.2); light=max(light,wash*.95); heat=max(heat,wash*exp(-max(far,0.)*5.)*.9); }
      // Each grain has its own moment. Out of the light it is loose: it finds its line as the light comes, and drifts off as it goes
      float lit=smoothstep(what.y*.42,what.y*.42+.3,light), adrift=(1.-smoothstep(.1,.72,light))*(1.-still);
      float b=loose?light*light*what.z*(.35+.65*sin(time*(.7+2.*seed)+seed*40.)*sin(time*.9+seed*90.)):lit*what.z*(.5+.5*light)*(.74+.26*sin(time*(1.5+3.*seed)+seed*40.))+edge*what.z*1.5;
      if(b<.004){ gl_Position=vec4(2.,2.,2.,1.); gl_PointSize=0.; return; }
      vec3 cool=mix(vec3(.62,.75,1.),vec3(.94,.95,1.),seed), warm=mix(vec3(1.,.6,.28),vec3(1.,.87,.68),clamp(heat*1.15,0.,1.));
      float spark=step(.988,seed); vC=mix(cool,warm,smoothstep(.1,.62,heat))*b*(1.05+1.5*heat+1.7*spark*lit);
      float way=what.w*6.2832+time*.5+seed*4.; vec2 blown=(vec2(cos(way),sin(way))*(2.+16.*seed*seed)+vec2(7.,-3.)*seed)*(loose?1.-still:adrift);
      gl_Position=projectionMatrix*modelViewMatrix*vec4(d*${STAR_RADIUS.toFixed(1)},1.); gl_Position.xy+=blown*pixel*gl_Position.w; gl_PointSize=px*(1.4+.8*seed+1.5*spark);
    }`,
    fragmentShader: `varying vec3 vC; void main(){ float r=length(gl_PointCoord-.5); gl_FragColor=vec4(vC*smoothstep(.5,.12,r),1.); }`,
});
// The light itself, on what little there is in between
const haze = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `uniform vec4 lamps[${TRAIL}]; uniform float wide; varying vec2 at; void main(){ at=position.xy; gl_Position=projectionMatrix*(modelViewMatrix*vec4(lamps[0].xyz*${STAR_RADIUS.toFixed(1)},1.)+vec4(at*wide*${(STAR_RADIUS * .24).toFixed(1)},0.,0.)); }`,
    fragmentShader: `uniform vec4 lamps[${TRAIL}]; varying vec2 at; void main(){ float r=1.-min(length(at),1.); gl_FragColor=vec4(vec3(1.,.7,.42)*r*r*r*.04*lamps[0].w*lamps[0].w,1.); }`,
})); haze.frustumCulled = false; haze.renderOrder = -2;
const speck = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(3), 3)).setAttribute('what', new THREE.BufferAttribute(new Uint8Array([255, 0, 0, 0]), 4, true)), points = new THREE.Points(speck, material), both = new THREE.Group().add(points, haze); points.frustumCulled = false; points.renderOrder = -1; both.visible = false;
let cloud = null, warm = null;
// The graphics card meets all this on the title, with a single grain that you can't see, so that the first wave of light isn't held up by it
export const warmLamp = () => warm ??= meet();
async function meet() {
    const aside = work => { const was = renderer.getRenderTarget(), auto = renderer.autoClear; renderer.autoClear = false; renderer.setRenderTarget(composer.readBuffer); const done = work(); renderer.setRenderTarget(was); renderer.autoClear = auto; return done; };
    await aside(() => renderer.compileAsync(both, camera, scene)); aside(() => { both.visible = true; renderer.render(both, camera); both.visible = false; }); sky.add(both);
}

// Each drawing, laid on the inside of the sky: its lines and its outline as grains evenly far apart, and a little dust in between
function lay(n, file, paint, put) {
    const { at, up: top, map } = plates[order[n]], { strokes, rims } = read(file), ahead = skyDirection(...at), up = skyDirection(...top), right = new THREE.Vector3().crossVectors(ahead, up).normalize(), v = new THREE.Vector3(); up.crossVectors(right, ahead);
    const scale = Math.sqrt(Math.abs(map[0] * map[4] - map[1] * map[3])), step = APART / scale, room = .45 + .55 * Math.min(1, scale / .0009);   // room: in a small one the lines are close together, so each is fainter
    const at2 = (x, y, light) => put(v.set(0, 0, 0).addScaledVector(right, x * map[0] + y * map[3] + map[6]).addScaledVector(up, x * map[1] + y * map[4] + map[7]).addScaledVector(ahead, x * map[2] + y * map[5] + map[8]).normalize(), n, light);
    // Dust lies along a line, not like beads on a string
    const line = (l, light) => { for (const [x, y, r, dx, dy] of along(l, step, Math.random() * step)) { const on = (Math.random() - .5) * step * 1.6, off = (Math.random() + Math.random() + Math.random() - 1.5) * step * .9; at2(x + dx * on - dy * off, y + dy * on + dx * off, light(r) * room * (.35 + .9 * Math.random() ** 1.5)); } };
    for (const s of strokes) line(s, r => Math.min(.85, .26 + r * .28)); for (const r of rims) line(r, () => .8);
    // The body, as light as it was painted
    const row = INSIDE / scale, tones = []; for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) if (paint[(y * 64 + x) * 4] > 20) tones.push(paint[(y * 64 + x) * 4]); tones.sort((a, b) => a - b); const white = tones[tones.length * .85 | 0] || 255;
    for (let y = row / 2; y < 512; y += row) {
        const cross = []; for (const r of rims) for (let i = 0, k = r.length / 3; i < k; i++) { const j = (i + 1) % k, a = r[i * 3 + 1], b = r[j * 3 + 1]; if (a <= y !== b <= y) cross.push(r[i * 3] + (y - a) / (b - a) * (r[j * 3] - r[i * 3])); }
        cross.sort((a, b) => a - b); for (let i = 0; i + 1 < cross.length; i += 2) for (let x = cross[i] + Math.random() * row; x < cross[i + 1]; x += row * (.5 + Math.random())) {
            const tone = Math.min(1.2, paint[((Math.min(511, y) >> 3) * 64 + (Math.min(511, Math.max(0, x)) >> 3)) * 4] / white); if (Math.random() < .2 + tone * .8) at2(x, y + (Math.random() - .5) * row, (.06 + .34 * tone * tone) * (.45 + .75 * Math.random() ** 2));
        }
    }
}
// One bad moment on the line mustn't lose them until you come back another day. Each time it waits a little longer
async function get(id) {
    for (const wait of [1, 3, 9, 27, 0]) {
        const answer = await fetch(new URL(`../../data/figures/${id}.bin`, import.meta.url)).catch(() => null), file = answer?.ok ? await answer.arrayBuffer().catch(() => null) : null;
        if (file || !wait || answer?.status === 404) return file; await new Promise(done => setTimeout(done, wait * 1000));
    }
}
let asked = null;
async function light() {
    const at = [], what = [], put = (v, n, light) => { at.push(v.x, v.y, v.z); what.push(n, Math.random() * 255, light * 255, Math.random() * 255); }, rest = () => new Promise(done => setTimeout(done, 12));   // one at a time, so that nothing on screen waits for it
    const files = await Promise.all(order.map(get));
    const sheet = Object.assign(document.createElement('canvas'), { width: 64, height: 64 }), ink = sheet.getContext('2d', { willReadFrequently: true });
    for (const [n, file] of files.entries()) if (file) try { const image = await createImageBitmap(new Blob([read(file).picture], { type: 'image/webp' })); ink.drawImage(image, 0, 0, 64, 64); image.close(); lay(n, file, ink.getImageData(0, 0, 64, 64).data, put); await rest(); } catch (e) { console.warn(`No light on ${order[n]}:`, e); }
    const v = new THREE.Vector3(); for (let i = 0; i < LOOSE; i++) put(v.randomDirection(), 255, .25 + .75 * Math.random() ** 3);
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(at), 3)); geo.setAttribute('what', new THREE.BufferAttribute(new Uint8Array(what), 4, true)); geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1); await rest();   // its size is known: that saves going through all of them
    await warmLamp(); points.geometry = geo; speck.dispose(); cloud = both;
}
const lightUp = () => { asked ??= light().catch(e => { console.warn('No light on the figures:', e); }); };

// --- Every frame ---
const { smoothstep } = THREE.MathUtils, dir = new THREE.Vector3(), sun = new THREE.Vector3(), trail = Array.from({ length: TRAIL }, () => ({ at: new THREE.Vector3(0, 0, 1), power: 0, age: 0 })), glow = uniforms.glow.value, dark = uniforms.dark.value, { classList, dataset } = document.body;
let since = 0, power = 0, active = -1, formed = 0, waved = Infinity, named = null;
onUI('begin', () => { lightUp(); if (!reducedMotion) waved = -howLong('opening', CUES.genesis.bang, CUES.genesis.settled) - WAVE.at; });
onPoint(id => { named = id; });   // point at one in the row, and it shows where it is in the sky
if (state.started) lightUp();
export const lightAll = () => { if (!reducedMotion) waved = 0; };   // and again as you come up into the open sky (js/atlas/atlas.js)
export const standsIn = id => !!cloud && glow[order.indexOf(id)] > .02;   // its drawing can still be seen
export function updateLamp(dt, time) {
    const u = uniforms, { figure } = state; formed = figure && hasBody(figure.id) ? formed + dt : 0;
    waved += dt; if (!cloud) { if (waved > 0) waved = Infinity; return; }
    // The light goes along with your hand, and leaves its trail behind
    const on = state.started && !state.film && !state.sheet && !dataset.surface && !figure?.held && !(figure?.turned > .1) && flight.t === 1 && !classList.contains('idle') && pointerOnSky(); if (on) dir.set(pointer.x, pointer.y, .5).unproject(camera).sub(camera.position).normalize();
    power = damp(power, !on || behindBody(dir) ? 0 : figure?.id || classList.contains('tutoring') ? .6 : 1, on ? 7 : 5, dt); since += dt;
    if (since > EVERY) { since %= EVERY; const old = trail.pop(); old.at.copy(trail[0].at); old.power = trail[0].power; old.age = 0; trail.splice(1, 0, old); }
    if (on) { if (trail[0].power < .02) for (const s of trail) if (s.power < .02) s.at.copy(dir); trail[0].at.copy(dir); } trail[0].power = power; let most = 0;
    u.wide.value = damp(u.wide.value, pointer.source === 'hand' ? WIDER.hand : pointer.touch ? WIDER.finger : 1, 5, dt);
    for (const [i, s] of trail.entries()) { if (i) s.age += dt; const p = s.power * Math.exp(-s.age / COOLS) * Math.min(1, (TRAIL - 1 - i) / 3); most = Math.max(most, p); u.lamps.value[i].set(s.at.x, s.at.y, s.at.z, p > .01 ? p : 0); }
    // The one you are on your way to, or point at. When it has a body of its own it lets go of these lines
    const taken = smoothstep(formed, TAKEN[0], TAKEN[0] + TAKEN[1]), going = figure ? order.indexOf(figure.id) : -1;
    if (named && !(pointer.source === 'hand' ? pointer.over?.el === button(named) : button(named).matches(':hover'))) named = null;
    const id = figure?.id && taken < 1 ? figure.id : atlas.inSky() ?? named, n = id ? order.indexOf(id) : -1;
    if (n !== active) { active = n; if (n >= 0 && glow[n] < .05) { const from = on && !named ? dir : skyDirection(...plates[id].at); u.from.value.set(from.x, from.y, from.z, 0); } } u.from.value.w += dt * DRAWS;
    for (let i = 0; i < glow.length; i++) { glow[i] = damp(glow[i], i !== n ? 0 : i === going ? (1 - taken) * (1 - smoothstep(figure.turned, .04, .3)) : named ? .7 : 1, i === n ? 9 : 3.5, dt); dark[i] = i === going ? taken : damp(dark[i], 0, 1.5, dt); most = Math.max(most, glow[i]); }
    // As the opening lands, and as you come up into the open sky, the Sun's light goes out over all of it
    const wave = atlas.waving = waved > 0 && waved < WAVE.long && !figure?.id; if (wave) { sun.copy(camera.position).negate().normalize(); u.wave.value.set(sun.x, sun.y, sun.z, waved * WAVE.speed); } else u.wave.value.w = -1;
    cloud.visible = wave || most > .01; if (!cloud.visible) return;
    u.time.value = time; u.px.value = renderer.getPixelRatio(); u.pixel.value.set(2 / innerWidth, 2 / innerHeight);
}
