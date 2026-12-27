// dock.js — the row of worlds along the bottom: where you are, and everywhere you can go. The Sun is home.
//
// The worlds are the real ones (js/studio.js), threaded on one hairline of light like an orbit seen nearly edge on. Run your
// hand along it and the line rises under you in a wave, the worlds on it swell, and you light them from where you are. A small
// ember star circles the world you're at, and flies along the line when you go somewhere else.
// The buttons themselves are ordinary page elements, and see-through: they are what you press, what has a name, and what the
// keyboard reaches.
//
// After the last world comes the way to the constellations. Out there a row of those takes the place of this one (js/atlas/row.js):
// the Sun, the line and the star stay, and the rest of one row sinks out of sight while the other comes up.

import * as THREE from 'three';
import { atlas, state } from './state.js';
import { planets, SUN_INDEX } from './bodies.js';
import { pointer } from './interaction.js';
import { isFlying } from './camera.js';
import { selectPlanet, exitSelection, onUI } from './ui.js';
import { canPose, cast, drawRow, hang, lay, light, portrait, round, view, warmUp } from './studio.js';
import { updateGlass } from './glass.js';
import { clamp, damp, mix, spring, reducedMotion } from './helpers.js';

const ACROSS = { Sun: 33, Mercury: 18, Venus: 28, Earth: 30, Mars: 23, Jupiter: 48, Saturn: 27, Uranus: 35, Neptune: 34 };   // in px: ranked like the real thing, but all visible
const SWELL = .62, REACH = 92, LIFT = 15, ABOVE = 70;   // how much a world grows under your hand, how far along that is felt, how high the line rises, and from how far above it starts
const SAG = 9, ENDS = 74;                               // how much higher the ends of the line are than its middle, and how far it runs on past the last world
const TALL = 168, SIDE = 96;                            // the part of the window that is drawn: how high, and how far past the row on each side
const SPIN = .16, FAST = 2.6;                           // radians a second, at rest and under your hand
const TAIL = 30, TAIL_S = .42, TRAIL = 96;              // the star's tail: points, seconds, and how many places it remembers
const SETTLE_MS = 500;                                  // so long after one row has given way to the other a click is still the second half of a double click, meant for what was there before
const ROUND = 1.15, WAVE = 760;                         // how fast the star goes round, in radians a second, and how fast a pluck runs along the line, in px a second

const dock = document.getElementById('dock'), look = getComputedStyle(dock), { smoothstep } = THREE.MathUtils;
export const portraits = {};   // name -> picture, for "Beside Earth, to scale" on the card

// One place in a row: the button, and what is drawn in it. `across` is how wide that is, in px
export function place(home, name, across, go, body = null) {
    const el = document.createElement('button'); el.className = 'world'; el.dataset.hit = ''; el.setAttribute('aria-label', name);
    el.innerHTML = `<span class="world-reach"></span><span class="world-disc"></span><span class="tip" aria-hidden="true">${name}</span>`;
    el.addEventListener('click', e => { if (e.detail) el.blur(); if (performance.now() - changed > SETTLE_MS) go(); }); home.append(el);   // clicked with the mouse it lets go of the keyboard, or the arrow keys would light it up again
    return { el, body, reach: el.firstChild, disc: el.children[1], tip: el.lastChild, size: across / 2, grow: spring(1), born: spring(0), dip: spring(0), spin: SPIN, now: '', cx: 0, w: 0, x: 0, y: 0, r: 0, k: 0, lit: 0 };
}
export const goHome = () => { if (state.allow.back) exitSelection(); };
const worlds = cast.map((body, i) => place(dock, i ? body.name : 'Solar system', ACROSS[body.name], i ? () => selectPlanet(i - 1) : goHome, body)), sunAt = { x: 0, y: 0, r: 0 }, balls = [sunAt, ...worlds.slice(1)];
export const gate = place(dock, 'Constellations', 35, () => atlas.visit()); gate.el.id = 'gate';   // no picture of its own until js/atlas/row.js gives it one
// Every place is measured from the middle of the window, where both rows have theirs
const rows = [{ el: dock, items: [...worlds, gate], open: 1, seen: true, wide: 0, fit: 1, at: () => state.isSelectionMode && state.currentIdx !== SUN_INDEX ? state.currentIdx + 1 : 0 }];   // open: how much of it is there. at: which place you're at. Visiting the Sun lights the Sun
let row = rows[0], half = 0, fit = 1, picture = null, changed = -1e9;   // half: of the width of what is drawn
export function addRow(el, items, at, draw) { rows.push({ el, items, open: 0, seen: false, wide: 0, fit: 1, at }); picture = draw; measure(); }
const history = [];
export function measure() {
    for (const r of rows) {
        r.wide = r.el.offsetWidth; const from = r.wide / 2 + r.el.scrollLeft;
        for (const i of r.items) { i.w = i.el.offsetWidth; i.cx = i.el.offsetLeft + i.w / 2 - from; i.now = ''; }
        r.fit = r === rows[0] ? clamp(r.items[0].w / 56, .5, 1) : clamp(r.items[1].w / 48, .8, 1);
    }
    history.length = 0;
}
// A phone is too narrow for the constellations, and there the row slides
export function slide() { const r = rows[1]; if (!r) return; const from = r.wide / 2 + r.el.scrollLeft; for (const i of r.items) i.cx = i.el.offsetLeft + i.w / 2 - from; }

// --- The line and the star ---
const line = { size: view, thread: lay.thread, wave: { value: new THREE.Vector2() }, pluck: { value: new THREE.Vector3(0, 9, 0) }, here: lay.here, hand: { value: new THREE.Vector2() }, drawn: { value: 0 } };
// How high the line is at x, from the middle. The same sum twice: here for the worlds, and below for the line itself
function height(x) {
    x += half; const t = lay.thread.value, u = (x - t.x) / t.z, w = (x - line.wave.value.x) / REACH, p = line.pluck.value, d = (Math.abs(x - p.x) - p.y * WAVE) / 30;
    return t.y + t.w * u * u + line.wave.value.y * Math.exp(-w * w) + p.z * Math.exp(-d * d - p.y * 2.6);
}
// A ribbon of n pairs of points: x is how far along it, y which side
function strip(n) {
    const at = new Float32Array(n * 6), index = [], geo = new THREE.BufferGeometry();
    for (let i = 0; i < n; i++) { const x = i / (n - 1), o = i * 2; at.set([x, -1, 0, x, 1, 0], i * 6); if (i) index.push(o - 2, o - 1, o, o, o - 1, o + 1); }
    geo.setAttribute('position', new THREE.BufferAttribute(at, 3)); geo.setIndex(index); return geo;
}
const glow = { transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor };   // only adds light, and leaves no mark in the picture's alpha
hang(new THREE.Mesh(strip(220), new THREE.ShaderMaterial({ ...glow, uniforms: line,
    vertexShader: `uniform vec3 size; uniform vec2 wave; uniform vec4 thread; uniform vec3 pluck; varying float x, off;
void main(){ x=thread.x+(position.x*2.-1.)*thread.z; off=position.y*2.; float u=(x-thread.x)/thread.z, w=(x-wave.x)/${REACH.toFixed(1)}, d=(abs(x-pluck.x)-pluck.y*${WAVE.toFixed(1)})/30.;
 float y=thread.y+thread.w*u*u+wave.y*exp(-w*w)+pluck.z*exp(-d*d-pluck.y*2.6); gl_Position=vec4(vec2(x+size.z,y+off)/size.xy*2.-1.,.9999,1.); }`,
    fragmentShader: `uniform vec4 thread; uniform vec2 hand; uniform vec3 pluck; uniform float here, drawn; varying float x, off;
void main(){ float u=(x-thread.x)/thread.z, a=(x-here)/64., b=(x-hand.x)/70., d=(abs(x-pluck.x)-pluck.y*${WAVE.toFixed(1)})/34.; a=exp(-a*a); b=exp(-b*b)*hand.y; d=exp(-d*d-pluck.y*2.6)*step(.01,pluck.z);
 vec3 c=vec3(1.,.93,.84)*.075+vec3(1.,.56,.22)*a*.6+vec3(1.,.72,.42)*b*.9+vec3(1.,.6,.28)*d*2.;
 gl_FragColor=vec4(c*exp(-off*off*4.5)*smoothstep(1.,.7,abs(u))*smoothstep(0.,.08,drawn-u*.5-.5),1.); }` })), false);

const tail = strip(TAIL), tailAt = tail.attributes.position; tailAt.setUsage(THREE.DynamicDrawUsage);
tail.setAttribute('way', new THREE.BufferAttribute(tailAt.array.slice(), 3));   // how old, and which side
const starLook = { size: view, at: { value: new THREE.Vector3() }, bright: { value: 0 } }, glows = { ...glow, uniforms: starLook };
hang(new THREE.Mesh(tail, new THREE.ShaderMaterial({ ...glows, vertexShader: 'uniform vec3 size; attribute vec3 way; varying vec2 v; void main(){ v=way.xy; gl_Position=vec4((position.xy+vec2(size.z,0.))/size.xy*2.-1.,position.z,1.); }',
    fragmentShader: 'uniform float bright; varying vec2 v; void main(){ float k=1.-v.x; gl_FragColor=vec4(vec3(1.,.5,.16)*k*k*exp(-v.y*v.y*5.)*1.5*bright,1.); }' })), true);
hang(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ ...glows, vertexShader: 'uniform vec3 size, at; varying vec2 p; void main(){ p=position.xy*15.; gl_Position=vec4((at.xy+vec2(size.z,0.)+p)/size.xy*2.-1.,at.z,1.); }',
    fragmentShader: 'uniform float bright; varying vec2 p; void main(){ float r=length(p); gl_FragColor=vec4((vec3(5.,3.1,1.5)*exp(-r*r*.42)+vec3(1.,.42,.12)*(.42*exp(-r*.62)))*smoothstep(15.,9.,r)*bright,1.); }' })), true);

const along = spring(null), circling = spring(1), far = spring(null), offset = new THREE.Vector3(); let turn = 1.2, clock = 0, pace = .5;
function moveStar(dt, it) {
    const flying = isFlying(); clock += dt;
    pace = damp(pace, flying ? 2.1 : .5, flying ? 30 : 5, dt);   // it takes as long as you do
    const x = along.to(it.x, reducedMotion ? .01 : pace, dt), there = Math.abs(x - it.x) < 22 * fit;
    const k = circling.to(there ? 1 : 0, reducedMotion ? .01 : .55, dt), reach = far.to(it.r * (it.body?.name === 'Saturn' ? 2.55 : 1) + 8 * fit, .4, dt);
    if (reducedMotion) turn = 1.2; else turn = (turn + ROUND * dt) % (Math.PI * 2);
    round(it.body ?? cast[0], turn, offset).multiplyScalar(reach * k);
    const place = history.length >= TRAIL ? history.pop() : {}; place.x = x + offset.x; place.y = height(x) + offset.y; place.z = offset.z < -.5 ? .999 : -.999; place.t = clock;
    history.unshift(place); lay.here.value = x + half;
    starLook.at.value.set(place.x + half, place.y, place.z); starLook.bright.value = clamp(line.drawn.value * 2 - 1);
    // The tail is where it was, up to TAIL_S ago
    let n = 0, sx = 0, sy = 1;
    for (let i = 0; i < TAIL; i++) {
        const t = clock - (i / (TAIL - 1)) * (reducedMotion ? 0 : TAIL_S);
        while (n < history.length - 2 && history[n + 1].t > t) n++;
        const a = history[n], b = history[Math.min(n + 1, history.length - 1)], f = a.t > b.t ? clamp((a.t - t) / (a.t - b.t)) : 0, px = a.x + (b.x - a.x) * f, py = a.y + (b.y - a.y) * f;
        const dx = a.x - b.x, dy = a.y - b.y, l = Math.hypot(dx, dy); if (l > 1e-3) { sx = -dy / l; sy = dx / l; }
        const thick = 2.6 * (1 - i / TAIL * .6), z = f < .5 ? a.z : b.z;
        tailAt.setXYZ(i * 2, half + px - sx * thick, py - sy * thick, z); tailAt.setXYZ(i * 2 + 1, half + px + sx * thick, py + sy * thick, z);
    }
    tailAt.needsUpdate = true;
}
addEventListener('resize', measure); document.fonts.ready.then(measure); measure();

// Going somewhere plucks the line there, and it runs out both ways
let plucked = 0;
function pluck() { if (!reducedMotion) { const r = state.figure && rows[1] || rows[0]; plucked = r.items[r.at()].x; line.pluck.value.set(plucked, 0, 6); } }
for (const type of ['select', 'stars', 'leave']) onUI(type, () => { if ((state.figure && rows[1] || rows[0]) !== row) changed = performance.now(); pluck(); });

// --- Portraits, one at a time while nothing is moving, and at once if the card is waiting for one ---
let posing = false, rest = 0;
function takePortraits(dt) {
    rest = posing || isFlying() && state.started ? 0 : rest + dt; if (posing || !ready) return;
    const visited = state.targetPlanet?.mesh.name, wanted = visited && ['Earth', visited].find(n => !portraits[n]);
    const c = cast.find(c => c.name === wanted) ?? (rest > .12 && cast.find(c => !portraits[c.name] && canPose(c))); if (!c || !canPose(c)) return;
    posing = true; portrait(c).then(url => { portraits[c.name] = url; }, () => {}).finally(() => { posing = false; });
}

// --- Every frame ---
let ready = false, warming = false, shown = 0, at = 0, px = 0, warm = 0, breath = 0;
const heat = spring(0), hand = spring(0), length = spring(null), away = spring(0), CHANGE_S = .55, LATE = .62;   // how long one row takes to give way to the other, and how much of that its far end waits
export function updateDock(dt) {
    row = state.figure && rows[1] || rows[0];
    // Read where the page has it first: it slides and fades with the rest of the controls, and this has to do the same
    const box = dock.getBoundingClientRect(), centre = box.left + box.width / 2; shown = look.visibility === 'hidden' ? 0 : +look.opacity;
    const low = innerHeight - box.bottom + box.height / 2 - 4 * rows[0].fit, { items } = row; fit = row.fit;
    updateGlass(); if (!warming) { warming = true; warmUp().then(() => { ready = true; }); }
    for (const r of rows) r.open = clamp(r.open + (reducedMotion ? 1 : dt / CHANGE_S) * (r === row ? 1 : -1));
    half = SIDE + Math.max(row.wide, rows[0].seen ? rows[0].wide : 0, rows[1]?.seen ? rows[1].wide : 0) / 2;

    // Where your hand is along the row, and how near. The keyboard counts as a hand on the one it has reached
    const open = shown > .1 && !dock.inert, focus = open && dock.contains(document.activeElement) && document.activeElement.matches(':focus-visible') ? items.findIndex(i => i.el === document.activeElement) : -1;
    const x = (pointer.x + 1) / 2 * innerWidth - centre; let near = open && pointer.visible && !pointer.dragging && !state.figure?.held && Math.abs(x) < row.wide / 2 + 60 ? smoothstep((1 - pointer.y) / 2 * innerHeight, box.top - ABOVE, box.top) : 0;
    if (near > .01) px = x; else if (focus >= 0) { px = items[focus].cx; near = 1; }
    if (warm < .01) hand.set(px);   // it starts where you come in, not where you last left
    const h = warm = heat.to(near, .24, dt); at = hand.to(px, .08, dt);
    const over = near > .6 ? items.reduce((best, it, i) => Math.abs(px - it.x) < Math.abs(px - items[best].x) ? i : best, 0) : -1;

    line.thread.value.set(half, low, length.to(row.wide / 2 + ENDS * fit, .6, dt), SAG * fit); line.wave.value.set(half + at, reducedMotion ? 0 : LIFT * h * fit); line.hand.value.set(half + at, h); line.pluck.value.x = plucked + half; line.pluck.value.y += dt;
    line.drawn.value = ready && shown > 0 ? damp(line.drawn.value, 1.1, reducedMotion ? 60 : 3.4, dt) : line.drawn.value;
    // "This one": the Sun breathes while the tutorial asks you to choose it (.point-sun)
    if (document.body.classList.contains('point-sun')) breath += dt; else breath = 0;
    const call = !breath ? 0 : reducedMotion ? .6 : .5 - .5 * Math.cos(breath * 2.86), room = clamp((innerWidth - row.wide) / 100, .3, 1);   // room: neighbours are pushed aside less on a phone, where the ends would go off the screen
    for (const r of rows) {
        const live = r === row, last = r.items.length - 1; if (!live && !r.open && !r.seen) continue;
        // They swell, and neighbours make room: outwards from your hand, so what you point at stays under it
        let shift = 0, before = 0; r.seen = false;
        for (const it of r.items) { const d = (at - it.cx) / REACH; it.v = it.grow.to(reducedMotion || !live ? 1 : 1 + SWELL * Math.exp(-d * d * 1.5) * h, .15, dt); it.extra = it.w * (it.v - 1) * .72 * room; before += it.extra * clamp((at - it.cx) / it.w + .5); }
        r.items.forEach((it, i) => {
            it.x = it.cx + shift + it.extra / 2 - before; shift += it.extra;
            // Pressed, it dips. They come up and go down one after another, beginning at the end where the way to the constellations is. The Sun is in both rows, so it stays
            const here = live && i === over, dip = it.dip.to(here && it.el.matches('.is-pressed, :active') ? 1 : 0, .12, dt), wake = here && !reducedMotion;
            const due = line.drawn.value > .2 + Math.min(i, 9) * .08 && (!i || r.open > (live ? (last - i) / last * LATE : 1 - LATE * (last - i + .5) / last)); it.k = it.born.to(due ? 1 : 0, reducedMotion && it.body ? .01 : .4, dt); if (it.k < .002) it.k = 0; if (i && it.k) r.seen = true;
            it.y = height(it.x) - dip * 5 * fit - (reducedMotion || it.body && r.open === 1 ? 0 : (1 - it.k) * 12); it.r = it.size * r.fit * it.v * (1 - dip * .12) * (i || reducedMotion ? 1 : 1 + call * .22) * (it.body ? it.k : mix(.7, 1, it.k)); it.lit = damp(it.lit, here ? 1 : 0, 10, dt);
            if (it.body) {
                it.spin = damp(it.spin, wake ? FAST : reducedMotion ? 0 : SPIN, wake ? 6 : 2, dt); if (i || r === rows[0]) it.body.ball.rotation.y += it.spin * dt;
                // At rest the lamp hangs low on their right, just bright enough to show where the night side ends
                light(it.body, mix(26, at - it.x, h), mix(-20, low + 26 - it.y, h), mix(12, 40, h), it.r, mix(.2, 1.1, h)); if (it.body.uniforms) it.body.uniforms.awake.value = damp(it.body.uniforms.awake.value, here ? 1 : 0, 8, dt);
            }
            // The button goes where its world goes. At rest nothing changes, so the page is left alone
            if (!live) return;
            const up = it.y - low, move = (it.x - it.cx).toFixed(1), now = `${move} ${up.toFixed(1)} ${it.r.toFixed(1)} ${i === focus}`; if (now === it.now) return; it.now = now;
            it.el.style.transform = `translateX(${move}px)`; it.reach.style.transform = `translateY(${-up.toFixed(1)}px) scale(${it.v.toFixed(3)})`; it.disc.style.transform = `translateY(${-up.toFixed(1)}px) scale(${(it.r / 10).toFixed(3)})`; it.tip.style.transform = `translateY(${-(up + it.r).toFixed(1)}px)`;
            if (i === focus) { it.el.style.setProperty('--r', `${(it.r + 7).toFixed(1)}px`); it.el.style.setProperty('--up', `${up.toFixed(1)}px`); }
        });
    }
    const s = away.to(row === rows[0] ? 0 : 1, reducedMotion ? .01 : .6, dt), [a, b] = [rows[0].items[0], rows[1]?.items[0] ?? rows[0].items[0]]; sunAt.x = mix(a.x, b.x, s); sunAt.y = mix(a.y, b.y, s); sunAt.r = mix(a.r, b.r, s);
    lay.light.value.set(half + at, h * .45, half + sunAt.x, call * 1.1);
    moveStar(dt, items[row.at()]); takePortraits(dt); picture?.(rows[1], half, dt);
}

// Called after the picture is finished, to draw on top of it
export function drawDock() {
    if (!ready || shown < .004) return;
    lay.shown.value = shown; drawRow(innerWidth / 2 - half, half * 2, TALL, balls, half);
}
