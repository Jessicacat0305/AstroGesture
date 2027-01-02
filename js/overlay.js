// overlay.js — things drawn over space each frame: planet names and the hand cursor.
// The rings that lock onto what you're pointing at are in lock.js.

import * as THREE from 'three';
import { camera } from './scene.js';
import { state } from './state.js';
import { shared, SUN_INDEX, worlds } from './bodies.js';
import { pointer } from './interaction.js';
import { touching } from './worlds/kit.js';
import { isFlying, behindSun } from './camera.js';
import { onUI } from './ui.js';
import { surfaceMode, surfaceObjects } from './surface.js';
import { lens as telescope } from './landings/lens.js';
import { ringPx } from './lock.js';
import { spring, clamp, damp, mix, reducedMotion } from './helpers.js';

const v = new THREE.Vector3();
const layer = document.getElementById('names'), cursor = document.getElementById('cursor'), hoop = cursor.querySelector('.hoop'), spark = cursor.querySelector('.spark'), panel = document.getElementById('tutorial'), video = document.getElementById('video_container'), canvas = document.querySelector('canvas');
const tags = worlds.map(p => { const el = document.createElement('div'); el.className = 'name'; el.innerHTML = `${p.mesh.name}<small></small>`; layer.append(el); return { el, a: 0, w: 0, h: 20, help: '', aimed: false, side: 0, want: 0, since: 0 }; });
const measure = t => { t.w = t.el.offsetWidth; t.h = t.el.offsetHeight; };
document.fonts.ready.then(() => tags.forEach(measure));

// Where a planet is on screen, in pixels, and how big
function place(p) {
    v.copy(p.position).project(camera);
    const far = camera.position.distanceTo(p.position), r = p.size / far / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * innerHeight / 2;
    return { x: (v.x + 1) / 2 * innerWidth, y: (1 - v.y) / 2 * innerHeight, ahead: v.z < 1, far, r: r * (p.mesh.userData.ringTex ? 1.25 : 1), ring: ringPx(p, r) };
}

// --- Where a name stands ---
// Below its world if it can, or on another of eight sides
const SIDES = [[0, 1], [0, -1], [1, 0], [-1, 0], [.72, .72], [-.72, .72], [.72, -.72], [-.72, -.72]];
const STAY = 2.5, LOOK = 0.3;   // how much better another side must be before it moves there, and how many seconds pass between looks
const spotOf = (p, t, [dx, dy]) => { const r = t.aimed ? p.ring * 1.12 + 8 : Math.max(p.r, 5) + 4; return [p.x + dx * (r + 4 + t.w / 2), p.y + dy * (r + t.h / 2)]; };
const boxOf = (x, y, t) => [x - t.w / 2 - 6, y - t.h / 2 - 4, x + t.w / 2 + 6, y + t.h / 2 + 4];
const gapTo = (box, x, y) => Math.hypot(Math.max(box[0] - x, 0, x - box[2]), Math.max(box[1] - y, 0, y - box[3]));
// Your hand in the picture, as a list of discs: every joint, half-way along every finger bone, and the palm
const palm = [[0, 5], [0, 9], [0, 13], [0, 17], [1, 5], [1, 13]]; let discs = [];
function findHand() {
    const { points, size, present } = state.hand, thick = size * innerHeight * 0.07; discs = []; if (!present) return;
    const add = (a, b, r) => discs.push([((points[a][0] + points[b][0]) / 2 + 1) / 2 * innerWidth, (1 - (points[a][1] + points[b][1]) / 2) / 2 * innerHeight, r]);
    for (let j = 0; j < 21; j++) { add(j, j, thick); if (j % 4) add(j, j + 1, thick); }
    for (const [a, b] of palm) add(a, b, thick * 1.6);
}
// The camera's little picture, while it is up
let lens = null;
const meets = (a, b) => !!b && a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1];
// The side where nothing is in the way: not another world, not the camera's picture, not the edge of the window and, for the
// world you point at, not your hand either, and rather away from it than towards it
function bestSide(i, at, left) {
    const p = at[i], t = tags[i], { points } = state.hand;
    const hx = (points[9][0] + 1) / 2 * innerWidth - p.x, hy = (1 - points[9][1]) / 2 * innerHeight - p.y, far = Math.hypot(hx, hy) || 1;
    let best = 0, least = Infinity;
    SIDES.forEach((side, n) => {
        const box = boxOf(...spotOf(p, t, side), t);
        let cost = (n === 0 ? 0 : n < 4 ? 0.4 : 0.8) * (t.aimed ? 1 : 8);
        if (n !== t.side) cost += STAY;
        if (box[0] < left || box[2] > innerWidth - 16 || box[1] < 76 || box[3] > innerHeight - 100 || meets(box, lens)) cost += 60;
        at.forEach((q, k) => { if (k !== i && q.ahead && gapTo(box, q.x, q.y) < q.r + 3) cost += 9; });
        if (t.aimed && discs.length) { cost += 2 * (hx * side[0] + hy * side[1]) / far; for (const [x, y, r] of discs) if (gapTo(box, x, y) < r) cost += 2; }
        if (cost < least) { least = cost; best = n; }
    });
    return best;
}

let visits = 0; onUI('select', () => { visits++; });

export function updateOverlay(dt, view) {
    const pointed = pointer.over?.type === 'planet' ? pointer.over.index : -1;
    const landing = pointed >= 0 && state.isSelectionMode && pointed === state.currentIdx;
    const over = !surfaceMode() && !landing ? pointed : -1, at = worlds.map(place), calm = !surfaceMode() && state.started && !isFlying();
    updateSkyNames(view); findHand();
    const eye = video.classList.contains('open') && video.getBoundingClientRect(); lens = eye ? [eye.left, eye.top, eye.right, eye.bottom] : null;
    // Names: nearest planets first, so a name never prints over another
    const taken = lens ? [lens] : [], left = panel.inert ? 20 : panel.getBoundingClientRect().right + 10;   // not over the tutorial
    [...at.keys()].sort((a, b) => (b === over) - (a === over) || at[a].far - at[b].far).forEach(i => {
        const p = at[i], t = tags[i], aimed = i === over;
        const visit = visits < 4 ? (pointer.source === 'hand' ? 'Pinch to visit' : 'Click to visit') : '';   // until you've got the hang of it
        const help = !aimed ? '' : i === SUN_INDEX ? [visit, 'hold to crush'].filter(Boolean).join(', ').replace(/^h/, 'H') : visit;
        // A name moves by fading out here and in there: gliding would take it across the planet
        const look = aimed === t.aimed && !pointer.pressed && !(pointer.crush > 0) && (t.since += dt) > LOOK;   // it keeps still while you press or squeeze
        if (look) { t.since = 0; t.want = bestSide(i, at, left); }
        const moving = aimed !== t.aimed || t.want !== t.side;
        if (moving && t.a < 0.06) {
            const arrives = aimed && !t.aimed; t.aimed = aimed; t.since = 0;
            t.el.classList.toggle('aimed', aimed); if (t.help !== help) { t.help = help; t.el.lastChild.textContent = help; } measure(t);
            t.side = t.want = bestSide(i, at, left);   // now that its real size is known
            if (arrives && !reducedMotion) t.el.animate({ letterSpacing: ['.2em', '.015em'] }, { duration: 420, easing: 'cubic-bezier(.23, 1, .32, 1)' });
        } else if (aimed && t.aimed && t.help !== help) { t.help = help; t.el.lastChild.textContent = help; measure(t); }
        const [x, y] = spotOf(p, t, SIDES[t.side]), box = boxOf(x, y, t);
        const onScreen = p.ahead && !behindSun(i) && p.x > left && p.x < innerWidth - 20 && (aimed || y > 60) && (aimed || y < innerHeight - 120);
        const clear = aimed || !taken.some(b => meets(box, b)) && !discs.some(([x, y, r]) => gapTo(box, x, y) < r);   // nor over your hand, which hides the world itself
        const lost = !aimed && at.some((q, k) => k !== i && q.ahead && (gapTo(box, q.x, q.y) < q.r || q.far < p.far && Math.hypot(p.x - q.x, p.y - q.y) < q.r));   // over another world, or its own world is behind one
        const show = calm && onScreen && clear && !lost && (aimed || !state.isSelectionMode && shared.gaze.value < .3) && aimed === t.aimed && !(moving && t.a >= 0.06);
        if (aimed) taken.push([p.x - p.ring * 0.9, p.y - p.ring * 0.9, p.x + p.ring * 0.9, p.y + p.ring * 0.9]);   // the rings
        if (show) taken.push(box);
        t.a = damp(t.a, show ? (aimed ? 1 : 0.58) : 0, show ? (aimed ? 9 : 7) : moving ? 32 : 14, dt);
        t.el.style.opacity = t.a.toFixed(3);
        if (t.a > 0.004) t.el.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) translate(-50%,-50%)`;
    });
    updateCursor(dt, landing);
    canvas.style.cursor = pointer.dragging || state.figure?.held ? 'grabbing' : pointed >= 0 || pointer.over?.type === 'figure' ? 'pointer' : state.started ? 'grab' : 'default';
}

// --- The hand cursor: a tiny star in a hoop. The hoop closes as you pinch, and over a button it becomes the button's outline ---
const HOOP = 32, CLOSED = 13;   // px across: open, and as you hold
const curA = spring(0), curX = spring(null), curY = spring(null), pinch = spring(0), caught = spring(0), hoopX = spring(null), hoopY = spring(null), hoopW = spring(HOOP), hoopH = spring(HOOP), hoopR = spring(HOOP / 2);
let button = null, corner = 0;
function updateCursor(dt, landing) {
    const x = (pointer.x + 1) / 2 * innerWidth, y = (1 - pointer.y) / 2 * innerHeight, el = pointer.over?.type === 'ui' ? pointer.over.el : null;
    const a = curA.to(pointer.source === 'hand' && pointer.visible ? 1 : 0, 0.16, dt); cursor.style.opacity = clamp(a).toFixed(3);
    if (a < 0.02) { [curX, hoopX].forEach(s => s.set(x)); [curY, hoopY].forEach(s => s.set(y)); [hoopW, hoopH].forEach(s => s.set(HOOP)); hoopR.set(HOOP / 2); if (!a || pointer.source !== 'hand') return; }
    const s = pinch.to(pointer.pressed ? 1 : clamp(pointer.strength) * 0.86, 0.1, dt), on = caught.to(el ? 1 : 0, 0.2, dt), late = mix(0.05, 0.17, clamp(on));   // loose while it flows into a button, tight while it follows you
    let hx = x, hy = y, w = mix(HOOP, CLOSED, s), h = w, r = w / 2, sx = x, sy = y;
    if (el) {
        const disc = el.querySelector('.world-disc'), box = (disc ?? el).getBoundingClientRect(), cx = box.left + box.width / 2, cy = box.top + box.height / 2;
        if (el !== button) { button = el; corner = parseFloat(getComputedStyle(el).borderRadius) || 0; if (/%/.test(getComputedStyle(el).borderRadius)) corner = 1e3; }
        const room = (el.classList.contains('orb') ? 0 : 8) - s * 7;   // pressing presses it in
        w = box.width + room; h = box.height + room; if (disc) w = h = Math.max(w, h, 34 - s * 7) + 4;
        r = disc ? w / 2 : Math.min((corner || 8) + room / 2, h / 2, w / 2);
        hx = cx + clamp((x - cx) * 0.07, -4, 4); hy = cy + clamp((y - cy) * 0.07, -3, 3); sx = mix(x, cx, 0.55); sy = mix(y, cy, 0.55);
    } else button = null;
    // Free, it is exactly where you point. A button draws it in, and lets it go again
    const wide = hoopW.to(w, late, dt), high = hoopH.to(h, late, dt), k = clamp(on); if (k < 0.02) { hoopX.set(hx); hoopY.set(hy); }
    const px = mix(x, hoopX.to(hx, 0.17, dt), k), py = mix(y, hoopY.to(hy, 0.17, dt), k), starX = mix(x, curX.to(sx, 0.05, dt), k), starY = mix(y, curY.to(sy, 0.05, dt), k);
    hoop.style.width = `${wide.toFixed(1)}px`; hoop.style.height = `${high.toFixed(1)}px`; hoop.style.borderRadius = `${(hoopR.to(r, late, dt) + .3).toFixed(1)}px`;   // a little more than half its width, or it isn't quite a circle, and its glow takes far more work
    cursor.style.transform = `translate(${starX.toFixed(2)}px,${starY.toFixed(2)}px)`;
    hoop.style.transform = `translate(${(px - starX - wide / 2).toFixed(2)}px,${(py - starY - high / 2).toFixed(2)}px)`;
    spark.style.transform = `rotate(${(s * 45).toFixed(1)}deg) scale(${(mix(1, 0.6, clamp(on)) * mix(1, 0.72, Math.max(s, landing ? 0.8 : 0))).toFixed(3)})`; spark.style.opacity = (1 - clamp(on)).toFixed(2);   // over a button the ring says it all, and the star would cover its sign
    cursor.classList.toggle('held', pointer.pressed);
    const lands = landing && !surfaceMode(); cursor.classList.toggle('landable', lands); cursor.classList.toggle('marked', lands && touching.touch.value > .3);   // just off its edge there is no ground to mark, so there the hoop says it
}

// A label follows the same point the sky renderer uses.
const skyNames = document.getElementById('sky_names'), surfaceCaption = document.getElementById('surface_caption');
const sight = new THREE.Vector3(), target = new THREE.Vector3(), sightLimit = Math.cos(THREE.MathUtils.degToRad(25));
let lastObjects = null, skyTags = [];

function labelFits(box, taken) {
    return box.left >= 12 && box.right <= innerWidth - 12 && box.top >= 54 && box.bottom <= innerHeight - 67
        && !taken.some(b => box.left < b.right + 6 && box.right > b.left - 6 && box.top < b.bottom + 7 && box.bottom > b.top - 7);
}

function updateSkyNames(view) {
    const objects = state.sheet ? null : surfaceObjects();
    if (objects !== lastObjects) {
        lastObjects = objects;
        skyTags = (objects ?? []).map(object => {
            const el = document.createElement('div');
            el.className = 'name sky-name'; el.setAttribute('aria-hidden', 'true');
            el.append(object.name);
            if (object.note) { const small = document.createElement('small'); small.textContent = object.note; el.append(small); }
            return { el, object };
        });
        skyNames.replaceChildren(...skyTags.map(({ el }) => el));
    }
    if (!objects) return;

    const caption = [...surfaceCaption.children].find(el => !el.inert);
    const taken = caption ? [caption.getBoundingClientRect()] : [], candidates = [];
    view.getWorldDirection(sight);
    for (const tag of skyTags) {
        const { position, direction, size = 0, hidden } = tag.object; if (hidden) continue;
        if (direction) target.copy(direction);
        else target.subVectors(position, view.position).normalize();
        const angle = target.dot(sight);
        if (angle < sightLimit) continue;
        target.multiplyScalar(9800).add(view.position).project(view);
        if (Math.abs(target.x) > .98 || Math.abs(target.y) > .98) continue;
        candidates.push({ tag, angle, x: (target.x + 1) * innerWidth / 2, y: (1 - target.y) * innerHeight / 2, r: size / THREE.MathUtils.degToRad(view.fov) * innerHeight,
            w: tag.el.offsetWidth, h: tag.el.offsetHeight });
    }

    const visible = new Set();
    candidates.sort((a, b) => b.angle - a.angle);
    for (const { tag, x, y, r, w, h } of candidates) {
        const top = y - 8;
        const right = { left: x + r, right: x + r + w, top, bottom: top + h };   // beside it, however big it is (js/landings/lens.js)
        const left = { ...right, left: x - r - w, right: x - r };
        const first = (telescope.open > .5 && pointer.source === 'hand' ? x < (pointer.x + 1) / 2 * innerWidth : tag.side === 'left') ? left : right, second = first === left ? right : left;   // not over your hand, when it is beside what you look at
        const box = labelFits(first, taken) ? first : labelFits(second, taken) ? second : null;
        if (!box) continue;
        tag.side = box === left ? 'left' : 'right';
        tag.el.classList.toggle('left', box === left);
        tag.el.style.transform = `translate(${box.left.toFixed(1)}px,${top.toFixed(1)}px)`;
        taken.push(box); visible.add(tag);
    }
    for (const tag of skyTags) {
        const shown = visible.has(tag);
        if (shown === tag.visible) continue;
        tag.visible = shown; tag.el.classList.toggle('open', shown);
        tag.el.setAttribute('aria-hidden', String(!shown));
    }
}
