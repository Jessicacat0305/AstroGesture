// figures.js: the constellations, alive. Real stars that catch fire, hairlines between them, and a body of stardust that forms on them, moves, feels your hand,
// comes apart into the true depths of its stars, and can be held in your palm. This knows nothing of the page: js/atlas/atlas.js says which one shows, and when.
//
// How they are built and how they move is in rigs.js, their drawings in data/figures, what grows dust from a drawing in dust.js, the dust itself in grains.js, stars, lines and sparks in lights.js.

import * as THREE from 'three';
import { camera, caughtUp, composer, grade, renderer, scene } from '../scene.js';
import { figures as drawn } from '../sky-data.js';
import { sky } from '../bodies.js';
import { lend, skyDirection, starDirections } from '../sky.js';
import { clamp, damp, gradual, mix, reducedMotion } from '../helpers.js';
import { facts } from './facts.js';
import { plates } from './plates.js';
import { rigs } from './rigs.js';
import { GAP, grow, read, spread } from './dust.js';
import { AWAY, UNIT, WIDE, check, dress, frame, lens, look, materials, pack, ready, rig, step, still, sum } from './grains.js';
import { heavens, lookOf, stars, threads } from './lights.js';

export { AWAY };
// The picture has black bars above and below, and he reaches out over them, as your hand does. For as long as he is there they are drawn here, in front of the sky and behind him
const bars = new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array([1, -1].flatMap(y => [-1, y, 0, 1, y, 0, -1, y, 1, 1, y, 1])), 3)).setIndex([0, 1, 2, 2, 1, 3, 4, 5, 6, 6, 5, 7]), new THREE.ShaderMaterial({ transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide, uniforms: { bars: grade.bars },
    vertexShader: 'uniform float bars; void main(){ gl_Position=vec4(position.x,position.y*(1.-position.z*bars*.17),0.,1.); }', fragmentShader: 'void main(){ gl_FragColor=vec4(0.,0.,0.,1.); }' })); bars.frustumCulled = false;
export const stage = new THREE.Group(); stage.visible = false; stage.add(frame, heavens.mesh, bars, threads.mesh, stars.mesh); heavens.mesh.renderOrder = .4; bars.renderOrder = .5; threads.mesh.renderOrder = 2; stars.mesh.renderOrder = 4;
export let shown = null;
export const cues = { star() {}, line() {}, gather() {}, act() {}, hold() {}, letGo() {}, pluck() {} };

const { smoothstep } = THREE.MathUtils, RAD = Math.PI / 180;
// When things happen, in seconds after show(): out of nothing, and from another figure. fuse: the stars catch fire, one after the other. dust: first grain in its place, how much later the last, how long they fly, and from their star to their place
const FIRST = { fuse: [.05, .95], dust: [1.25, .85, 1.15, .42], act: 2.55 }, NEXT = { fuse: [.22, .8], dust: [.8, .5, .95, .3], act: 1.75 };
const GONE = .8, HOME = .4;             // letting go of the dust; a star on its way back to its place in the sky
export const APART = [4 * RAD, 25 * RAD];      // how far you go round it before its stars are where they really are
const NEAR = .62, FAR = 1.5;            // where its nearest star stands and its farthest, in times AWAY
const LINE = [.30, .335, .38];

const v = new THREE.Vector3(), w = new THREE.Vector3(), m4 = new THREE.Matrix4(), turn = new THREE.Euler(0, 0, 0, 'YXZ'), nowhere = new THREE.Matrix4();
const pole = skyDirection(192.859, 27.128), north = skyDirection(0, 90);   // what the Milky Way lies round, and what the whole sky turns round

// --- What is known of a figure before anything is fetched ---
const sets = new Map();
function about(id) {
    if (sets.has(id)) return sets.get(id);
    const plate = plates[id], paths = drawn.find(f => f[0] === id)[3], ahead = skyDirection(...plate.at), up = skyDirection(...plate.up), right = v.crossVectors(ahead, up).normalize().clone(); up.crossVectors(right, ahead);
    const ids = [...new Set(paths.flat())], index = new Map(ids.map((n, i) => [n, i])), links = paths.flatMap(p => p.slice(1).map((b, i) => [index.get(p[i]), index.get(b)]));
    const [a, b, , c, d] = plate.map, away = UNIT / Math.sqrt(Math.abs(a * d - b * c));   // how far off you are in its own units, see js/atlas/grains.js
    const all = ids.map(star => {
        const dir = starDirections[star], k = away / dir.dot(ahead), rest = new THREE.Vector3(dir.dot(right) * k, dir.dot(up) * k, 0), { color, size, glow, power } = lookOf(star);
        const top = Math.max(color.r, color.g, color.b), hue = [color.r, color.g, color.b, 1].map((c, i) => i < 3 ? (c / top) ** 2 : 1);   // a star's own colour, deepened, for the dust
        return { star, dir, rest, power, color, hue, size, glow, ly: facts[id].stars[star]?.[1] ?? plate.ly?.[star] ?? 0, far: 1, grip: [0, 0, 0], at: rest.clone(), is: null, go: new THREE.Vector3(), warm: 0, place: new THREE.Vector3(), when: 0, lit: 0, flare: 0, own: 0, out: false };
    });
    // How far off they really are, squeezed until they fit in the picture, in their true order
    const far = all.map(s => s.ly ** .55), least = Math.min(...far), most = Math.max(...far); all.forEach((s, i) => { s.far = most > least ? mix(NEAR, FAR, (far[i] - least) / (most - least)) : 1; });
    // The fuse burns from the first star along the lines to all the others
    const when = ids.map((_, i) => i ? Infinity : 0), left = new Set(ids.keys()), long = (a, b) => all[a].rest.distanceTo(all[b].rest);
    while (left.size) { let a = -1; for (const i of left) if (a < 0 || when[i] < when[a]) a = i; if (when[a] === Infinity) for (const i of left) for (const j of ids.keys()) if (!left.has(j)) when[i] = Math.min(when[i], when[j] + long(i, j)); if (when[a] === Infinity) continue;
        left.delete(a); for (const [p, q] of links) if (p === a || q === a) { const b = p === a ? q : p; when[b] = Math.min(when[b], when[a] + long(a, b)); } }
    const last = Math.max(...when); all.forEach((s, i) => { s.when = when[i] / last; });
    const lines = links.map(([a, b]) => { if (when[a] > when[b]) [a, b] = [b, a]; return { a: all[a], b: all[b], from: when[a] / last, to: (when[a] + long(a, b)) / last }; });
    const s = { id, plate, ahead, up, right, away, size: AWAY / away, axes: new THREE.Matrix4().makeBasis(right, up, ahead.clone().negate()), all, links, lines, bones: skeleton(rigs[id]), rig: rigs[id], dust: null, off: null, loading: null, back: 0, seconds: new Map() };
    all.forEach((s, i) => { s.k = i; }); s.order = all.slice().sort((a, b) => a.when - b.when); sets.set(id, s); return s;
}
export function framing(id) { const { ahead, up, plate } = about(id); return { direction: ahead.clone(), up: up.clone(), wide: plate.wide, high: plate.high }; }

// --- Bones ---
const WAYS = ['x', 'y', 'z', 'dx', 'dy', 'dz', 's', 'sz'];
// A curve through [second, value, second, value…]: smooth, and never beyond the values it is given
function curve(list) {
    const n = list.length / 2, t = i => list[i * 2], y = i => list[i * 2 + 1], slope = Array(n).fill(0);
    for (let i = 1; i < n - 1; i++) { const a = (y(i) - y(i - 1)) / (t(i) - t(i - 1)), b = (y(i + 1) - y(i)) / (t(i + 1) - t(i)); if (a * b > 0) slope[i] = 2 * a * b / (a + b); }
    return u => { if (u <= t(0)) return y(0); if (u >= t(n - 1)) return y(n - 1); let i = 0; while (u > t(i + 1)) i++; const d = t(i + 1) - t(i), k = (u - t(i)) / d; return y(i) + (y(i + 1) - y(i)) * k * k * (3 - 2 * k) + d * k * (1 - k) * (slope[i] * (1 - k) - slope[i + 1] * k); };
}
function skeleton(rig = {}) {
    const names = Object.keys(rig.bones ?? {}), { long, ...act } = rig.act ?? {};
    return [{ name: 'all' }, ...names.map(name => ({ name, ...rig.bones[name] }))].map((b, i) => ({
        name: b.name, i, on: b.on ? names.indexOf(b.on) + 1 : 0, quick: b.quick ?? 12, bounce: b.bounce ?? .62, joint: new THREE.Vector3(), matrix: new THREE.Matrix4(), now: new Float64Array(8), speed: new Float64Array(8),
        act: WAYS.map(k => act[b.name]?.[k] && curve(act[b.name][k])), idle: WAYS.map(k => rig.idle?.[b.name]?.[k]), looks: WAYS.map(k => rig.looks?.[b.name]?.[k] ?? 0),
    }));
}
// Every bone is on a spring, so weight, following through and settling come by themselves
function bend(s, dt, time) {
    const still = reducedMotion, u = acting;
    for (const b of s.bones) {
        for (let c = 0; c < 8; c++) {
            const idle = b.idle[c], act = b.act[c]; let to = 0; if (!still) {
                if (idle) { const a = time * 6.2832 / idle[1] + idle[2]; to += idle[0] * (.75 * Math.sin(a) + .25 * Math.sin(a * 1.618 + 1)); }
                if (act && u !== null) to += act(u);
                if (b.looks[c]) to += b.looks[c] * gaze[c === 0 ? 1 : 0] * gaze[2] * (c === 2 ? gaze[1] : 1);
            }
            for (let left = Math.min(dt, .1); left > 1e-5; left -= 1 / 240) { const d = Math.min(left, 1 / 240); b.speed[c] += ((to - b.now[c]) * b.quick * b.quick - 2 * b.bounce * b.quick * b.speed[c]) * d; b.now[c] += b.speed[c] * d; }
        }
        const n = b.now, k = UNIT, j = b.joint, e = b.matrix.makeRotationFromEuler(turn.set(n[0] * RAD, n[1] * RAD, n[2] * RAD)).elements, g = 1 + n[6], z = g + n[7];
        for (let i = 0; i < 3; i++) { e[i] *= g; e[i + 4] *= g; e[i + 8] *= z; }
        e[12] = j.x + n[3] * k - (e[0] * j.x + e[4] * j.y + e[8] * j.z); e[13] = j.y + n[4] * k - (e[1] * j.x + e[5] * j.y + e[9] * j.z); e[14] = j.z + n[5] * k - (e[2] * j.x + e[6] * j.y + e[10] * j.z);
        if (b.i) b.matrix.premultiply(s.bones[b.on].matrix);
        const o = b.i * 12, q = b.matrix.elements; for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) rig[o + r * 4 + c] = q[c * 4 + r];
    }
}
const bent = (s, p, [a, b, k], out) => { out.copy(p).applyMatrix4(s.bones[a].matrix); if (k) out.lerp(w.copy(p).applyMatrix4(s.bones[b].matrix), k); return out; };

// --- Fetching and growing ---
let thread = null, waiting = new Map(), built = null;
const rested = () => new Promise(done => setTimeout(done, 5));
function grown(id, file, args) {
    if (thread === null) try { thread = new Worker(new URL('./dust-worker.js', import.meta.url), { type: 'module' }); thread.onmessage = ({ data }) => { waiting.get(data.id)?.(data.made ?? null); waiting.delete(data.id); }; thread.onerror = () => { thread = false; for (const f of waiting.values()) f(null); waiting.clear(); }; } catch { thread = false; }
    const alone = async () => { const run = gradual(() => grow(read(file), ...args)); while (run.work(3)) await rested(); return run.finish(); };   // where there are no such threads it is done here, a little at a time
    return thread ? new Promise(done => { waiting.set(id, done); thread.postMessage({ id, file, args }); }).then(made => made ?? alone()) : alone();
}
// The shaders are built once, for all of them, and each draws nothing once, so that no first time is slow
function build() {
    const all = new THREE.Group(), shape = new THREE.PlaneGeometry(2, 2); for (const m of [...materials, sum, bars.material, stars.mesh.material, threads.mesh.material]) all.add(new THREE.Mesh(shape, m)); all.add(new THREE.Mesh(heavens.mesh.geometry, heavens.mesh.material));
    const before = renderer.getRenderTarget(); renderer.setRenderTarget(composer.readBuffer); const built = renderer.compileAsync(all, camera, scene); renderer.setRenderTarget(before);   // for the picture they are drawn into, or they would be built again there
    return built.then(caughtUp).then(() => {
        check(); if (!ready) return;
        const was = renderer.getRenderTarget(), auto = renderer.autoClear; renderer.autoClear = false; still.dt.value = 0; step(0); for (const m of [stars, threads]) { m.begin(); m.put(...Array(m === stars ? 11 : 13).fill(0)); m.end(); }
        renderer.setRenderTarget(composer.readBuffer); for (const o of [...frame.children, heavens.mesh, bars, stars.mesh, threads.mesh]) { const seen = o.visible; o.visible = true; renderer.render(o, camera); o.visible = seen; } renderer.setRenderTarget(was); renderer.autoClear = auto; still.fresh.value = 1;
    });
}
async function bring(s) {
    const answer = await fetch(`./data/figures/${s.id}.bin`); if (!answer.ok) throw new Error(`No drawing of ${s.id}`);
    const file = await answer.arrayBuffer(), image = await createImageBitmap(new Blob([read(file).picture], { type: 'image/webp' })), sheet = document.createElement('canvas'); sheet.width = sheet.height = 256;
    const ink = sheet.getContext('2d', { willReadFrequently: true }); ink.drawImage(image, 0, 0); image.close(); const seen = ink.getImageData(0, 0, 256, 256).data, paint = new Uint8Array(65536); for (let i = 0; i < 65536; i++) paint[i] = seen[i * 4];
    const h = s.plate.map, back = new THREE.Matrix3().set(h[0], h[3], h[6], h[1], h[4], h[7], h[2], h[5], h[8]).invert(), on = s.all.map(({ star, rest, color, power }) => { v.set(rest.x / s.away, rest.y / s.away, 1).applyMatrix3(back); return { x: v.x / v.z, y: v.y / v.z, color: [color.r, color.g, color.b].map(c => c / (.83 * power ** (1.28))), power, dim: s.rig?.dim?.[star] }; });
    const { bones = {}, at, cloth, near, late, fine, painted, fade, flow } = s.rig ?? {}, made = await grown(s.id, file, [paint, { bones: [{ at }, ...Object.values(bones)], cloth, near, late, fine, painted, fade, flow }, on, s.links, h, s.away]);
    s.all.forEach((star, i) => { star.rest.fromArray(made.heart, i * 3); star.grip = [made.grip[i * 4], made.grip[i * 4 + 1], made.grip[i * 4 + 2] / 255]; }); s.bones.forEach((b, i) => b.joint.fromArray(made.joints, i * 3)); if (flow) s.flow = flow.by.map(n => n * UNIT);
    s.off = made.off; if (ready) await (built ??= build()); if (ready) s.dust = await pack(made, rested);
}
export const load = async id => { const s = about(id); return s.loading ??= bring(s).catch(e => { s.loading = null; throw e; }); };

// --- What shows ---
let now = null, worn = null, clock = 0, acting = null, acted = false, times = FIRST, late = 0, ahead = 0, gone = 0, held = 0, wasHeld = 0, gathering = false, fresh = false, settled = true, lined = false;   // now: the set that shows. worn: whose places the dust has. late: how long the dust kept us waiting. ahead: seconds to skip
const leaving = new Set(), eye = new THREE.Vector3(), last = new THREE.Vector3(), gaze = [0, 0, 0], finger = new THREE.Vector3(), rings = [{ on: 0 }, { on: 0 }, { on: 0 }], wide = { on: 0, r: 0, speed: 1 };   // rings run through the figure, the wide one through all the sky
let blowing = false, spun = 0, leant = 0, hub = north, spinning = false, rushing = false;   // how far an act has turned the sky, round what, and how far that has come to the middle of the picture
const tilt = heavens.tilt.value, middle = new THREE.Quaternion();
const lent = new Map();   // the stars the sky has given us, and to how many figures
const borrow = (s, on) => { const mine = s.all.filter(({ star }) => { const n = (lent.get(star) ?? 0) + (on ? 1 : -1); lent.set(star, n); return on ? n === 1 : n === 0; }); if (mine.length) lend(mine.map(m => m.star), on); };

export function show(id, at = 0) {
    if (shown === id) return;
    const s = about(id); load(id).catch(() => {}); stage.visible = true;
    if (now && now !== s) { leaving.add(now); now.back = 0; }
    if (leaving.has(s)) leaving.delete(s); else borrow(s, true);
    now = s; shown = id; times = worn && gone < GONE && !fresh ? NEXT : FIRST; if (worn === s) { look.pace.value.fromArray(times.dust); gone = 0; } clock = 0; acting = null; acted = false; late = 0; ahead = at; gathering = lined = false; settled = false; held = 0; s.seconds.clear();
    for (const star of s.all) { star.lit = reducedMotion ? 1 : 0; star.flare = star.own = 0; star.rung = false; }
}
export function hide() { if (!now) return; leaving.add(now); now.back = 0; now = null; shown = null; gone = 1e-3; acting = null; }
export function act() {
    if (!now || worn !== now || !acted && clock < times.act + late || acting !== null && acting < (now.rig?.act?.long ?? 2) * .8) return false;
    acting = 0; acted = true; now.seconds.clear(); if (reducedMotion) for (const s of now.all) s.flare = .5 * s.power; cues.act(now.id, now.rig?.act?.long ?? 2); return true;
}
export const hasBody = id => !!now && worn === now && now.id === id;   // true from the moment its own dust has set off
// Where a point of the screen meets the figure's sheet, in its own frame
const ray = new THREE.Raycaster(), seen = new THREE.Vector2(), local = new THREE.Vector3(), way = new THREE.Vector3();
function aim(x, y, height, out) {
    ray.setFromCamera(seen.set(x, y), camera); m4.copy(frame.matrix).invert(); local.copy(ray.ray.origin).applyMatrix4(m4); way.copy(ray.ray.direction).transformDirection(m4);
    const t = (height - local.z) / (way.z || -1e-6); return out.copy(local).addScaledVector(way, t > 0 ? t : 1e4);
}
// And where on the drawing that is
const m3 = new THREE.Matrix3(), paper = new THREE.Vector3(), onPaper = p => { const h = now.plate.map; m3.set(h[0], h[3], h[6], h[1], h[4], h[7], h[2], h[5], h[8]).invert(); paper.set(p.x / now.away, p.y / now.away, 1).applyMatrix3(m3); return paper.divideScalar(paper.z); };
export function touching(x, y) {
    if (!now) return Infinity;
    const px = innerHeight * camera.projectionMatrix.elements[5] / 2, near = s => { v.copy(s.place).project(camera); return v.z > 1 ? Infinity : Math.hypot((v.x - x) * innerWidth / 2, (v.y - y) * innerHeight / 2); };
    if (held > .5) { v.copy(palm).project(camera); return Math.max(0, Math.hypot((v.x - x) * innerWidth / 2, (v.y - y) * innerHeight / 2) - now.plate.high * AWAY * look.palm.value.w * px / camera.position.distanceTo(palm) * .55); }
    let best = Infinity; for (const s of now.all) best = Math.min(best, near(s)); best = Math.max(0, best - 14);
    if (!now.off) return best;
    const { x: X, y: Y } = onPaper(aim(x, y, 0, v)), i = clamp(X / 2 | 0, 0, 255), j = clamp(Y / 2 | 0, 0, 255);
    return Math.min(best, (now.off[j * 256 + i] + Math.max(0, Math.abs(X - 256) - 256, Math.abs(Y - 256) - 256)) * UNIT * px / now.away);
}
const m2 = new THREE.Matrix4(), palm = new THREE.Vector3();
const report = [];
export function starsNow(id) { const s = about(id); if (s !== now && !leaving.has(s)) for (const star of s.all) star.place.copy(star.dir).multiplyScalar(AWAY).add(camera.position); return s.report ??= s.all.map(({ star, place, ly }) => ({ star, place, ly })); }

// --- Things that fly off ---
const MOST = 5000, bit = { at: new Float32Array(MOST * 3), go: new Float32Array(MOST * 3), color: new Float32Array(MOST * 3), how: new Float32Array(MOST * 4), fine: new Float32Array(MOST) }; let next = 0, bits = 0;   // how: seconds left, of how many, how much the emptiness holds it back, how fast it falls. fine: 1 a spark, less a speck of dust
function spark(p, q, life, r, g, b, drag = .6, fall = 0, fine = 1) {
    const i = next; next = (next + 1) % MOST; bits = Math.max(bits, i + 1); bit.at[i * 3] = p.x; bit.at[i * 3 + 1] = p.y; bit.at[i * 3 + 2] = p.z; bit.go[i * 3] = q.x; bit.go[i * 3 + 1] = q.y; bit.go[i * 3 + 2] = q.z;
    bit.color[i * 3] = r; bit.color[i * 3 + 1] = g; bit.color[i * 3 + 2] = b; bit.how[i * 4] = bit.how[i * 4 + 1] = life; bit.how[i * 4 + 2] = drag; bit.how[i * 4 + 3] = fall; bit.fine[i] = fine;
}
function fly(dt) {
    let end = 0; const down = now?.up; for (let i = 0; i < bits; i++) {
        const h = i * 4, o = i * 3; if (bit.how[h] <= 0) continue; bit.how[h] -= dt; if (bit.how[h] <= 0) continue; end = i + 1; const k = Math.exp(-bit.how[h + 2] * dt), f = bit.how[h + 3] * dt, u = bit.how[h] / bit.how[h + 1], b = Math.min(1, u * 1.5);
        for (let c = 0; c < 3; c++) { bit.go[o + c] *= k; if (f && down) bit.go[o + c] -= down.getComponent(c) * f; bit.at[o + c] += bit.go[o + c] * dt; }
        const s = bit.fine[i] / 42; threads.put(bit.at[o] - bit.go[o] * s, bit.at[o + 1] - bit.go[o + 1] * s, bit.at[o + 2] - bit.go[o + 2] * s, bit.at[o], bit.at[o + 1], bit.at[o + 2], bit.color[o] * b, bit.color[o + 1] * b, bit.color[o + 2] * b, 0, 1, (.42 + .2 * u) * (.8 + .2 * bit.fine[i]), 1);
    }
    bits = end; if (!end) next = 0;
}
// What the acts in rigs.js can use. Points are on the drawing, as the bones hold them now
const loose = () => ({ at: new THREE.Vector3(), was: new THREE.Vector3(), last: new THREE.Vector3(), go: new THREE.Vector3(), speed: 0, clock: -1 });   // a point that an act moves by itself
const tips = new Map(), brush = { x: 0, y: 0, X: 0, Y: 0, clock: -1 }, xyz = [], tool = {
    point(bone, x, y, up = 0) {
        const key = bone + x + ',' + y, s = now; let t = tips.get(key); if (!t) tips.set(key, t = { rest: new THREE.Vector3().fromArray(spread(s.plate.map, s.away, x, y, up, [])), at: new THREE.Vector3(), was: null, go: new THREE.Vector3(), speed: 0, clock: -1 });
        if (t.clock !== tick) { const was = t.was ?? new THREE.Vector3(); was.copy(t.at); const b = s.bones.find(b => b.name === bone); t.at.copy(t.rest).applyMatrix4(b.matrix); if (t.was && tick === t.clock + 1 && beat) t.go.subVectors(t.at, was).divideScalar(beat); else t.go.set(0, 0, 0); t.was = was; t.speed = t.go.length(); t.clock = tick; }
        return t;
    },
    // The same for a place that is another one every time
    held(bone, x, y, up, out) { spread(now.plate.map, now.away, x, y, up, xyz); return out.fromArray(xyz).applyMatrix4(now.bones.find(b => b.name === bone).matrix); },
    spot: loose(), stream: loose(), spare: [0, 1, 2, 3, 4].map(() => new THREE.Vector3()),
    // Once it has been put in its new place, this says how fast it goes
    move(t) { const on = t.clock === tick - 1 && beat; t.was.copy(on ? t.last : t.at); if (on) t.go.subVectors(t.at, t.was).divideScalar(beat); else t.go.set(0, 0, 0); t.last.copy(t.at); t.speed = t.go.length(); t.clock = tick; return t; },
    // Your hand on the drawing: from X, Y to x, y in this frame. Nothing if it isn't there
    brush() { if (look.finger.value.w < .3) return null; const { x, y } = onPaper(finger), on = brush.clock === tick - 1; brush.X = on ? brush.x : x; brush.Y = on ? brush.y : y; brush.x = x; brush.y = y; brush.clock = tick; return brush; },
    // Sparks off a moving point: so many a second, flying on with a share of its speed, spreading out
    shower(t, rate, { life = 1, throw: part = .5, wide = 100, color = [1.4, 1, .6], drag = .7, fall = 0, size = 4, go = [0, 0, 0], even = false, fine = 1 } = {}) {
        t.owed = Math.min(400, (t.owed ?? 0) + rate * beat); for (; t.owed > 1; t.owed--) {
            const a = Math.random(), z = Math.random() * 2 - 1, o = Math.random() * 6.2832, r = Math.sqrt(1 - z * z) * wide * Math.random() ** .5, p = v.copy(t.was).lerp(t.at, a); p.x += (Math.random() - .5) * size; p.y += (Math.random() - .5) * size;
            way.set(t.go.x * part + Math.cos(o) * r, t.go.y * part + Math.sin(o) * r, t.go.z * part + z * wide * .7).multiplyScalar(even ? 1 : .45 + .8 * Math.random()); way.x += go[0]; way.y += go[1]; way.z += go[2]; turnBy(way, frame.matrix);
            const hot = .25 + 1.6 * Math.random() ** 3; spark(p.applyMatrix4(frame.matrix), way, life * (.3 + .9 * Math.random()), color[0] * hot, color[1] * hot, color[2] * hot, drag, fall * now.size, fine);
        }
    },
    flare(star, much) { const s = now.all.find(s => s.star === star); if (s) s.flare = Math.max(s.flare, much); },
    ring(p, much, speed = 420, to = 420) { const r = rings.reduce((a, b) => a.on <= b.on ? a : b); Object.assign(r, { on: much, much, r: 6, speed, to, at: p.clone() }); },
    // The same through every star of the sky, in radians
    wave(p, much, speed = 1.2, to = 1.6) { Object.assign(wide, { on: much, much, r: .02, speed, to }); heavens.fine.value = clamp(now.plate.high / .56, .25, 1); v.copy(p).applyMatrix4(frame.matrix).sub(camera.position).normalize(); heavens.wave.value.set(v.x, v.y, v.z, .02); },
    wind(x, y, z = 0) { look.gust.value.lerp(v.set(x, y, z), 1 - Math.exp(-9 * beat)); blowing = true; },
    // The whole sky goes round, and the figure with it. trail: how long a stroke each star draws behind it. lean: how far the pole they go round has come to the middle of the picture. own: they go round the figure's own middle instead
    spin(angle, trail, lean = 0, own = false) { spun = angle; leant = lean; hub = own ? now.ahead : north; middle.setFromUnitVectors(north, now.ahead); heavens.pole.value.w = trail; spinning = true; },
    rush(k) { look.rush.value = k; rushing = k > 0; },
    // One more star, for as long as this is called. And a stroke of light from p to q, brightest at q
    glint(p, power, r, g, b, flare = 0) { v.copy(p).applyMatrix4(frame.matrix); stars.put(v.x, v.y, v.z, r, g, b, .39 + .39 * power, 0, 1, flare, power); },
    streak(p, q, r, g, b, thick = .8, tail = 0) { v.copy(p).applyMatrix4(frame.matrix); w.copy(q).applyMatrix4(frame.matrix); threads.put(v.x, v.y, v.z, w.x, w.y, w.z, r, g, b, tail, 1, thick, tail ? 0 : 1); },
    tint(star, r, g, b) { const s = now.all.find(s => s.star === star); if (s) (s.tint ??= new THREE.Color()).setRGB(r, g, b), s.tinted = true; },
    bone: name => now.bones.find(b => b.name === name), finger, hand: () => look.finger.value.w,
    lamp(p, reach, r, g, b) { look.lamp.value.set(p.x, p.y, p.z + 10, reach); look.lampLight.value.set(r, g, b); },
    once(u, at, f) { if (u >= at && !now.seconds.has(at)) { now.seconds.set(at, true); f(); } },
    pluck: (string, of) => cues.pluck(string, of), get act() { return acting; }, get beat() { return beat; },   // act: how many seconds into it we are, or nothing
};
const turnBy = (d, m) => { const e = m.elements, { x, y, z } = d; return d.set(e[0] * x + e[4] * y + e[8] * z, e[1] * x + e[5] * y + e[9] * z, e[2] * x + e[6] * y + e[10] * z); };   // a direction and its length
let tick = 0, beat = 0; const seat = new THREE.Vector3();   // seat: where the camera was a frame ago

// --- Every frame ---
export function update(dt, time, feel) {
    if (!stage.visible) return;
    if (ahead > 0) { const skip = ahead; ahead = 0; for (let t = 0; t < skip; t += 1 / 30) update(1 / 30, time - skip + t, feel); }
    dt = Math.min(dt, .25); tick++; beat = dt; const s = now; clock += dt; stars.begin(); threads.begin();
    // Where it is looked at from. While you are still on your way there, or on your way from one figure to the next, that is wherever you are, as with the sky
    if (s) { if (settled) last.multiplyScalar(Math.exp(-7 * dt)); else { last.subVectors(camera.position, feel.eye); settled = last.length() < 60 || clock > 4; } eye.copy(feel.eye).add(last); }
    if (!spinning && (spun || leant)) { const round = Math.round(spun / 6.2832) * 6.2832; spun = damp(spun, round, 6, dt); leant = damp(leant, 0, 6, dt); heavens.pole.value.w = damp(heavens.pole.value.w, 0, 6, dt); if (Math.abs(spun - round) + leant < 1e-3) { spun = leant = heavens.pole.value.w = 0; hub = north; sky.quaternion.identity(); } }
    if (spun || leant) { tilt.identity().slerp(middle, leant); v.copy(hub).applyQuaternion(tilt); heavens.pole.value.set(v.x, v.y, v.z, heavens.pole.value.w); heavens.turned.value = spun; sky.quaternion.setFromAxisAngle(hub, spun).premultiply(tilt); }
    if (s) { m4.copy(frame.matrix); frame.matrix.copy(s.axes).scale(w.setScalar(s.size)).setPosition(v.copy(eye).addScaledVector(s.ahead, AWAY)); if (spun || leant) { frame.matrix.setPosition(v.sub(eye)).premultiply(m2.makeRotationFromQuaternion(sky.quaternion)); frame.matrix.elements[12] += eye.x; frame.matrix.elements[13] += eye.y; frame.matrix.elements[14] += eye.z; } frame.matrixWorldNeedsUpdate = true; }
    else if (worn) { frame.matrix.setPosition(v.setFromMatrixPosition(frame.matrix).add(camera.position).sub(seat)); frame.matrixWorldNeedsUpdate = true; }   // let go of, it goes along with you as its stars do
    seat.copy(camera.position); spinning = false;
    if (s && worn !== s && s.dust) {   // the dust changes hands: every grain stays where it is, and sets off for its new place
        const first = !worn || gone >= GONE || fresh; if (first) still.fresh.value = 1; else { still.burst.value = 1; still.moved.value.copy(frame.matrix).invert().multiply(m4); } late = Math.max(0, clock - .05); gone = 0; fresh = false;
        cues.gather(); worn = s; dress(s.dust); if (s.flow) look.flow.value.set(s.flow[0], s.flow[1], 0, s.rig.flow.seconds); tips.clear(); look.pace.value.fromArray(times.dust); look.pace.value.x += late; still.band.value.copy(pole).transformDirection(m4.copy(s.axes).transpose());
    }
    const turned = Math.abs(feel.turned ?? 0), truth = smoothstep(turned, ...APART); held = feel.hold ?? 0;
    if (s) {
        // Your hand: where it is on him, gliding a little, and how fast it goes
        const near = (feel.pointer?.near ?? 0) * (1 - clamp(held * 3)); if (near > .01) { aim(feel.pointer.x, feel.pointer.y, 6, v); if (look.finger.value.w < .02) finger.copy(v); w.copy(finger); finger.lerp(v, 1 - Math.exp(-26 * dt)); if (dt) { w.subVectors(finger, w).divideScalar(dt).clampLength(0, 900); look.push.value.lerp(w, 1 - Math.exp(-14 * dt)); } } else look.push.value.multiplyScalar(Math.exp(-6 * dt));
        look.finger.value.set(finger.x, finger.y, finger.z, damp(look.finger.value.w, near, 9, dt));
        gaze[0] = damp(gaze[0], clamp(finger.x / 150, -1, 1), 3, dt); gaze[1] = damp(gaze[1], clamp(finger.y / 150, -1, 1), 3, dt); gaze[2] = damp(gaze[2], near, 2.5, dt);
        // The act
        if (!acted && clock > times.act + late) act(); if (acting !== null) { acting += dt; if (acting > (s.rig?.act?.long ?? 2) + 1) acting = null; }
        bend(s, dt, time); look.lampLight.value.multiplyScalar(Math.exp(-7 * dt));
        for (const [i, r] of rings.entries()) { if (r.on > 0) { r.r += r.speed * dt; r.on = r.much * (1 - smoothstep(r.r, r.to * .45, r.to)); if (r.r > r.to) r.on = 0; look.wave.value[i].set(r.at.x, r.at.y, r.r, r.on); } else look.wave.value[i].w = 0; }
        rushing = blowing = false;
        if (acting !== null && s.rig?.also && !reducedMotion) s.rig.also(acting, tool); if (!reducedMotion) s.rig?.always?.(time, tool, clock - late); if (!rushing) look.rush.value = 0; if (!blowing) look.gust.value.multiplyScalar(Math.exp(-3 * dt));
        // In your hand
        look.hold.value = held; palm.copy(feel.palm ?? v.set(0, 0, 0)); look.palm.value.set(0, 0, 0, clamp((feel.size ?? 60) / (s.plate.high * AWAY), .01, 1)); v.copy(palm).applyMatrix4(m4.copy(frame.matrix).invert()); look.palm.value.x = v.x; look.palm.value.y = v.y; look.palm.value.z = v.z;
        if (held > wasHeld && held > .02 && !gathering) { gathering = true; cues.hold(); } else if (held < wasHeld && gathering) { gathering = false; cues.letGo(); } wasHeld = held;
        kindle(s, dt, truth, feel); draw(s, dt, 1);
    }
    if (wide.on > 0) { wide.r += wide.speed * dt; if (!s) wide.much *= Math.exp(-4 * dt); wide.on = wide.much * (1 - smoothstep(wide.r, wide.to * .4, wide.to)); heavens.wave.value.w = wide.r; } heavens.strong.value = Math.max(0, wide.on);
    for (const old of leaving) goHome(old, dt);
    fly(dt);
    // The dust
    if (!now && worn) { gone += dt; if (gone > GONE) { worn = null; dress(null); } }
    if (worn) {
        look.time.value = time; look.clock.value = clock; still.gone.value = now ? 0 : gone; look.truth.value = smoothstep(truth, 0, .4); look.seer.value.copy(camera.position).applyMatrix4(m4.copy(frame.matrix).invert());
        const point = innerHeight * camera.projectionMatrix.elements[5] / 2 / AWAY, px = worn.size * UNIT * point / 1.49; look.away.value = worn.away; look.pitch.value = GAP * UNIT * worn.size * point * (1 + worn.bones[0].now[6]);   // px: how big it is on this screen, against Orion on the one it was made for
        lens.pixel.value.set(2 / innerWidth, 2 / innerHeight); lens.dots.value = renderer.getPixelRatio(); lens.fine.value = clamp(.66 * px ** .4, .5, 1.15); lens.gain.value = clamp((px * .66 / lens.fine.value) ** 1.1, .1, 1.6); lens.longest.value = 46;
        look.kindled.value = times === FIRST ? smoothstep(clock - late, 1, 2.3) : 1; if (reducedMotion) settle(); step(dt);
    }
    heavens.mesh.visible = heavens.strong.value > .01 || Math.abs(heavens.pole.value.w) > .002; stars.end(); threads.end(); if (!now && !worn && !leaving.size && !bits && !spun && !leant) { stage.visible = false; for (const r of rings) r.on = 0; wide.on = heavens.strong.value = 0; }
    grade.over.value = stage.visible ? 1 : 0;
}
// With Reduce Motion the dust doesn't fly: it is there, and only its light comes and goes
function settle() { look.pace.value.set(-9, .1, .1, .1); look.kindled.value = smoothstep(clock - late, 0, .9); }

// Where each star is now and how it burns
function kindle(s, dt, truth, feel) {
    const [from, long] = times.fuse, pw = look.palm.value; let n = 0;
    for (const [i, star] of s.order.entries()) {
        const at = from + star.when * long, k = star.k;
        if (!star.rung && clock >= at) { star.rung = true; if (!reducedMotion) star.flare = .5 + .9 * star.power; cues.star(i, s.order.length, star.power, star.color); if (!lined) { lined = true; cues.line(); } }
        if (star.rung) star.lit = damp(star.lit, 1, 5, dt); star.flare *= Math.exp(-dt * 3.4); if (star.flare < .002) star.flare = 0;
        bent(s, star.rest, star.grip, star.at);
        star.warm *= Math.exp(-dt * 2.4); for (const r of rings) if (r.on > 0) { const dx = star.at.x - r.at.x, dy = star.at.y - r.at.y, d = Math.hypot(dx, dy), x = (d - r.r) / (9 + r.r * .07), e = r.on * Math.exp(-x * x); star.at.x += dx / Math.max(d, 1) * e * 7; star.at.y += dy / Math.max(d, 1) * e * 7; star.at.z += e * 11; star.flare = Math.max(star.flare, e * .55 * star.power); star.warm = Math.max(star.warm, e * .8); }
        // It is on the same spring as the dust around it, so the two stay together
        if (!star.is || worn !== s) { (star.is ??= new THREE.Vector3()).copy(star.at); star.go.set(0, 0, 0); } else {
            const stiff = mix(200, 9.5, smoothstep(star.warm, .02, .5)), z = Math.exp(-stiff * dt); v.subVectors(star.is, star.at); w.copy(v).multiplyScalar(stiff).add(star.go); star.is.copy(star.at).addScaledVector(v, z).addScaledVector(w, dt * z); star.go.addScaledVector(w, -stiff * dt).multiplyScalar(z); star.at.copy(star.is);
        }
        const deep = mix(1, star.far, truth), o = (WIDE + k) * 4, l = (WIDE * 2 + k) * 4; rig[o] = star.at.x; rig[o + 1] = star.at.y; rig[o + 2] = star.at.z; rig[o + 3] = deep;
        rig.set(star.hue, (WIDE * 3 + k) * 4); const f = star.flare * 1.5 + star.own; rig[l] = star.color.r * f; rig[l + 1] = star.color.g * f; rig[l + 2] = star.color.b * f; rig[l + 3] = star.lit;
        star.at.x *= deep; star.at.y *= deep; star.at.z = s.away + (star.at.z - s.away) * deep;
        star.h = held > 0 ? smoothstep(clamp(held * 1.55), 0, 1) : 0; if (star.h > 0) { v.set(pw.x + star.at.x * pw.w, pw.y + star.at.y * pw.w, pw.z + star.at.z * pw.w).sub(star.at); const c = .22 * Math.sin(star.h * Math.PI); w.set(-v.y * c, v.x * c, 0); star.at.addScaledVector(v, star.h).add(w); }
        star.place.copy(star.at).applyMatrix4(frame.matrix);
    }
    stage.updateMatrixWorld();
}
function draw(s, dt, much) {
    const [from, long] = times.fuse, small = held > 0 && s === now ? mix(1, look.palm.value.w, smoothstep(clamp(held * 1.55), 0, 1)) : 1;
    for (const star of s.all) {
        const { place: p } = star, c = star.tinted ? star.tint : star.color, on = star.lit * much; star.tinted = false; if (star.double) continue;
        stars.put(p.x, p.y, p.z, c.r, c.g, c.b, star.size, star.glow, on, star.flare * much, star.power * mix(.72, 1, small));
    }
    for (const { a, b, from: f, to } of s.lines) {   // each stops just short of its stars
        const u = s === now ? clamp((clock - from - f * long) / ((to - f) * long + 1e-3)) : 1; if (u <= 0 || reducedMotion && !s) continue;
        const p = a.place, q = b.place, d = p.distanceTo(q), g = (3.4 + 2.2 * a.power) * small * s.size, h = (3.4 + 2.2 * b.power) * small * s.size; if (d < (g + h) * 1.1) continue; const e = Math.min(u * d, d - h), k = much * (reducedMotion ? smoothstep(clock, 0, .9) : 1) * mix(1, 1.5, 1 - small); if (e <= g) continue;
        v.lerpVectors(p, q, g / d); w.lerpVectors(p, q, e / d); threads.put(v.x, v.y, v.z, w.x, w.y, w.z, LINE[0] * k, LINE[1] * k, LINE[2] * k, 1, 1, .5, 0);
        if (u < 1) { const t = Math.max(g, e - 26 * s.size); v.lerpVectors(p, q, t / d); threads.put(v.x, v.y, v.z, w.x, w.y, w.z, 1.9, 1.75, 1.5, 0, 1, .62, 1); }   // the fuse's burning end
    }
}
// The stars of a figure you leave go back to where the sky has them. There the sky takes over again
function goHome(s, dt) {
    s.back = Math.min(1, s.back + dt / HOME); const k = s.back * s.back * (3 - 2 * s.back);
    for (const star of s.all) { star.flare *= Math.exp(-dt * 6); star.lit *= Math.exp(-dt * 7); star.double = !!now?.all.some(o => o.star === star.star); star.from ??= new THREE.Vector3(); if (s.back <= dt / HOME) star.from.subVectors(star.place, camera.position); star.place.copy(star.from).lerp(v.copy(star.dir).applyQuaternion(sky.quaternion).multiplyScalar(AWAY), k).add(camera.position); }
    if (s.back < 1) draw(s, dt, 1 - k); else { leaving.delete(s); borrow(s, false); for (const star of s.all) star.double = false; }
}
