// interaction.js — one set of controls for every input.
//
//   point  = move the mouse, or your open hand
//   choose = click, or pinch
//   move   = drag, or pinch (or make a fist) and move
//   zoom   = wheel, or push and pull while holding
//
// Mouse, touch and hand all call pointTo / press / release / zoomBy, so they always behave
// the same. What's under the pointer is kept in `pointer.over`.

import { state, resetView, ZOOM_MIN, ZOOM_MAX } from './state.js';
import { planets } from './bodies.js';
import { planetAt, isFlying } from './camera.js';
import { selectPlanet, exitSelection, cyclePlanet, goBack } from './ui.js';
import { clamp, damp } from './helpers.js';

const TURN_X = 3.2, TURN_Y = 1.4;          // radians per screen half
const PITCH_MIN = -1.2, PITCH_MAX = 1.3, FOCUS_PITCH = 0.9;
const SPIN_FRICTION = 2.4;                 // how quickly a thrown view comes to rest
const THROW = 1.1;                         // fastest you can throw it, in screen halves per second
const TAP_MS = 700;
const TAP_SLOP = { mouse: 0.014, hand: 0.06 };   // how far you may drift and still count as a tap
const PLANET_PX = { mouse: 30, hand: 58 };       // how close counts as pointing at a planet
const MAGNET_PX = 30;                            // buttons pull the hand cursor in from this far
const PINCH_MEMORY_MS = 160;                     // closing your fingers nudges the cursor, so a pinch counts for what you were just pointing at

export const pointer = { x: 0, y: 0, source: 'mouse', visible: false, pressed: false, dragging: false, zooming: false, strength: 0, over: null, lastInput: performance.now() };
const events = new EventTarget();
export const on = (type, fn) => events.addEventListener(type, e => { if (fn(e.detail) === true) e.preventDefault(); });
const emit = (type, detail) => !events.dispatchEvent(new CustomEvent(type, { detail, cancelable: true }));   // true if a listener claimed it

let drag = null, spin = { x: 0, y: 0 }, recent = null, recentAt = 0, tx = 0, ty = 0, overUI = false;

const turn = (dx, dy) => {
    if (!state.allow.turn) return;
    if (state.isSelectionMode) { state.focusYaw -= dx * TURN_X * 0.7; state.focusPitch = soft(state.focusPitch, -dy * TURN_Y, -FOCUS_PITCH, FOCUS_PITCH); }
    else { state.cameraAngleY -= dx * TURN_X; state.cameraAngleX = soft(state.cameraAngleX, -dy * TURN_Y, PITCH_MIN, PITCH_MAX); }
};
// Past the limit the view resists more and more instead of stopping dead
function soft(v, d, lo, hi) {
    const past = v > hi ? v - hi : v < lo ? lo - v : 0;
    return v + d * (past > 0 && Math.sign(d) === (v > hi ? 1 : -1) ? 1 / (1 + past * 14) : 1);
}

export function wake() { pointer.lastInput = performance.now(); }

export function pointTo(x, y, source) {
    wake(); pointer.source = source; pointer.visible = true;
    if (source === 'mouse') { pointer.x = x; pointer.y = y; }   // the mouse is exact; the hand is smoothed in updateInteraction
    tx = x; ty = y;
    if (!drag || state.sheet) return;
    const dx = x - drag.x, dy = y - drag.y, now = performance.now(), dt = Math.max((now - drag.t) / 1000, 1e-3);
    drag.travel = Math.max(drag.travel, Math.hypot(x - drag.x0, y - drag.y0));
    if (!pointer.dragging && drag.travel > TAP_SLOP[source] && drag.over?.type !== 'ui') { pointer.dragging = true; drag.x = x; drag.y = y; drag.t = now; return; }
    drag.x = x; drag.y = y; drag.t = now;
    if (!pointer.dragging) return;
    if (pointer.zooming) { drag.vx = drag.vy = 0; return; }   // pushing or pulling: hold the view still
    turn(dx, dy);
    const k = Math.min(1, dt * 18);   // a short memory of speed, for the throw
    drag.vx += (dx / dt - drag.vx) * k; drag.vy += (dy / dt - drag.vy) * k;
    emit('drag', Math.hypot(dx, dy));
}

export function press() {
    if (drag || !state.started && pointer.source === 'mouse') return;
    wake(); spin.x = spin.y = 0; state.follow = 14;   // catching a moving view stops it
    const over = pointer.over ?? (pointer.source === 'hand' && performance.now() - recentAt < PINCH_MEMORY_MS ? recent : null);
    pointer.pressed = true;
    drag = { x: tx, y: ty, x0: tx, y0: ty, t: performance.now(), t0: performance.now(), vx: 0, vy: 0, travel: 0, over };
    over?.el?.classList.add('is-pressed');
}

export function release(cancelled = false) {
    if (!drag) return;
    const d = drag, held = performance.now() - d.t0, still = performance.now() - d.t > 90;
    drag = null; pointer.pressed = false; d.over?.el?.classList.remove('is-pressed'); wake();
    if (pointer.dragging) {
        pointer.dragging = false;
        if (!cancelled && !still) { spin.x = clamp(d.vx, -THROW, THROW); spin.y = clamp(d.vy, -THROW, THROW) * 0.6; }   // let go while moving and it keeps turning
    } else if (!cancelled && held < TAP_MS && d.over) {
        if (d.over.type === 'ui') d.over.el.click(); else selectPlanet(d.over.index);
    } else if (!cancelled) emit('miss');
}

export function zoomBy(k) {
    wake(); if (!state.allow.zoom || state.sheet) return;
    state.follow = 14;
    if (state.isSelectionMode) state.focusZoom = clamp(state.focusZoom * k, 0.75, 1.7);
    else state.freeZoom = clamp(state.freeZoom * k, ZOOM_MIN, ZOOM_MAX);
    emit('zoom', k);
}

export function hidePointer() { pointer.visible = false; if (drag) release(true); setOver(null); }

// --- What is under the pointer ---
function setOver(next) {
    const a = pointer.over, same = a && next && a.type === next.type && a.index === next.index && a.el === next.el;
    if (same || (!a && !next)) return;
    a?.el?.classList.remove('is-over'); next?.el?.classList.add('is-over');
    pointer.over = next;
    if (next) { recent = next; recentAt = performance.now(); emit('over', next); }
}
// While a sheet is open, only its own buttons can be pointed at
let hitRoot = null;
export function setHits(root) { hitRoot = root; }
function buttonNear(px, py) {
    let best = null, bd = MAGNET_PX;
    for (const el of (hitRoot || document).querySelectorAll('[data-hit]')) {
        if (el.disabled || el.closest('[inert]') || !el.checkVisibility({ visibilityProperty: true })) continue;
        const r = el.getBoundingClientRect();
        const d = Math.hypot(Math.max(r.left - px, 0, px - r.right), Math.max(r.top - py, 0, py - r.bottom));
        if (d < bd) { bd = d; best = el; if (d === 0) break; }
    }
    return best;
}
function look() {
    if (!pointer.visible || pointer.dragging) return setOver(null);
    if (pointer.source === 'hand') {
        const el = buttonNear((pointer.x + 1) / 2 * innerWidth, (1 - pointer.y) / 2 * innerHeight);
        if (el) return setOver({ type: 'ui', el });
    } else if (overUI) return setOver(null);   // the browser handles the mouse over buttons
    if (!state.started || isFlying() || !state.allow.planets || state.sheet) return setOver(null);
    const held = pointer.over?.type === 'planet' ? pointer.over.index : -1;   // hold on a little past the edge, so it doesn't flicker
    let i = planetAt(pointer.x, pointer.y, PLANET_PX[pointer.source], held);
    if (state.targetPlanet && planets[i] === state.targetPlanet) i = -1;
    setOver(i < 0 ? null : { type: 'planet', index: i });
}

// --- Mouse, touch and keyboard ---
export function initInteraction(canvas) {
    const at = e => [e.clientX / innerWidth * 2 - 1, 1 - e.clientY / innerHeight * 2];
    const touches = new Map(); let pinch = 0;
    const handBusy = () => state.hand.tracked;
    window.addEventListener('pointermove', e => {
        if (handBusy()) { if (Math.abs(e.movementX) + Math.abs(e.movementY) > 2) wake(); return; }
        overUI = e.target !== canvas && !drag;
        if (touches.has(e.pointerId)) touches.set(e.pointerId, e);
        if (touches.size === 2) {
            const [a, b] = [...touches.values()], d = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
            if (pinch) zoomBy(pinch / d); pinch = d; return;
        }
        pointTo(...at(e), 'mouse');
    });
    canvas.addEventListener('pointerdown', e => {
        if (handBusy()) return;
        touches.set(e.pointerId, e); canvas.setPointerCapture(e.pointerId);
        if (touches.size === 2) { release(true); pinch = 0; return; }
        overUI = false; pointTo(...at(e), 'mouse'); look(); press();
    });
    const up = e => { touches.delete(e.pointerId); pinch = 0; if (!handBusy()) release(e.type === 'pointercancel'); };
    canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
    document.documentElement.addEventListener('pointerleave', () => { if (!handBusy()) hidePointer(); });
    canvas.addEventListener('wheel', e => { e.preventDefault(); if (state.started) zoomBy(Math.exp(e.deltaY * (e.ctrlKey ? 0.008 : 0.0012))); }, { passive: false });
    window.addEventListener('keydown', e => {
        if (!state.started && e.key === 'Enter' && e.target.tagName !== 'BUTTON') return document.getElementById('begin_hand').click();
        if (!state.started || e.metaKey || e.ctrlKey || e.altKey || e.repeat) return;
        const k = e.key, n = parseInt(k, 10);
        if (e.target.tagName === 'BUTTON' && (k === 'Enter' || k === ' ')) return;
        wake();
        if (k === 'Escape' && emit('escape')) return;
        if (state.sheet) return;
        if (k === 'ArrowLeft') state.isSelectionMode ? cyclePlanet(-1) : turn(0.12, 0);
        else if (k === 'ArrowRight') state.isSelectionMode ? cyclePlanet(1) : turn(-0.12, 0);
        else if (k === 'ArrowUp') turn(0, -0.12);
        else if (k === 'ArrowDown') turn(0, 0.12);
        else if (k === 'Escape') goBack();
        else if (k === 'Enter') { if (state.allow.planets) selectPlanet(pointer.over?.type === 'planet' ? pointer.over.index : state.currentIdx); }
        else if (n >= 1 && n <= planets.length) { if (state.allow.dock) selectPlanet(n - 1); }
        else if (n === 0) { if (state.allow.back) exitSelection(); }
        else if (k === 'r') resetView();
    });
}

export function updateInteraction(dt) {
    if (pointer.source === 'hand') { pointer.x = damp(pointer.x, tx, 28, dt); pointer.y = damp(pointer.y, ty, 28, dt); }
    look();
    // A thrown view coasts; a view past its limit springs back
    if (!pointer.dragging) {
        if (Math.abs(spin.x) + Math.abs(spin.y) > 0.002) { turn(spin.x * dt, spin.y * dt); const f = Math.exp(-SPIN_FRICTION * dt); spin.x *= f; spin.y *= f; }
        state.cameraAngleX = damp(state.cameraAngleX, clamp(state.cameraAngleX, PITCH_MIN, PITCH_MAX), 9, dt);
        state.focusPitch = damp(state.focusPitch, clamp(state.focusPitch, -FOCUS_PITCH, FOCUS_PITCH), 9, dt);
    }
    if (pointer.source === 'mouse') pointer.strength = damp(pointer.strength, pointer.pressed ? 1 : 0, 22, dt);
    standIn(dt);
}

// --- The stand-in hand ---
// A relaxed open hand, in hand-widths, in MediaPipe's landmark order
const REST = [[0, -.95], [.28, -.75], [.5, -.5], [.68, -.28], [.84, -.08], [.3, 0], [.36, .38], [.39, .62], [.41, .82], [.04, .06], [.05, .48], [.06, .75], [.06, .98], [-.2, 0], [-.24, .38], [-.27, .63], [-.28, .84], [-.42, -.1], [-.5, .18], [-.55, .38], [-.58, .56]];
const SIZE = 0.15, IDLE_MS = 2500;
let sx = 0, sy = 0, fist = 0;
function standIn(dt) {
    const hand = state.hand;
    fist = damp(fist, pointer.pressed ? 1 : 0, 9, dt);
    if (hand.tracked) return;
    hand.present = state.started && pointer.visible && !overUI && (pointer.pressed || performance.now() - pointer.lastInput < IDLE_MS);
    hand.size = SIZE; hand.grip = pointer.pressed ? 1 : 0;
    sx = hand.present ? damp(sx, pointer.x, 18, dt) : pointer.x; sy = hand.present ? damp(sy, pointer.y, 18, dt) : pointer.y;
    REST.forEach(([rx, ry], i) => {
        const finger = i > 4 ? Math.floor((i - 5) / 4) : -1, knuckle = finger >= 0 ? REST[5 + finger * 4] : null;
        const curl = fist * (knuckle ? [0, .35, .85, 1][(i - 5) % 4] : (i > 2 ? .45 : 0));
        const ax = knuckle ? knuckle[0] * .9 : .1, ay = knuckle ? knuckle[1] - .18 : -.15;
        // The arrow sits at the index fingertip, so the hand points instead of covering what you're looking at
        hand.points[i][0] = sx + (rx + (ax - rx) * curl - .41) * SIZE / (innerWidth / innerHeight);
        hand.points[i][1] = sy + (ry + (ay - ry) * curl - .86) * SIZE;
        hand.points[i][2] = knuckle ? -curl * .05 : 0;
    });
}
