// interaction.js — one set of controls for every input.
//
//   point  = move the mouse, or your open hand
//   choose = click, or pinch
//   move   = drag, or pinch (or make a fist) and move
//   zoom   = wheel, or push and pull while holding
//
// An open hand held at the edge of the window turns the view too (js/steer.js).
// Mouse, touch and hand all call pointTo / press / release / zoomBy, so they always behave
// the same. What's under the pointer is kept in `pointer.over`.

import * as THREE from 'three';
import { atlas, openSky, state, resetView, ZOOM_MIN, ZOOM_MAX } from './state.js';
import { grade } from './scene.js';
import { planets, SUN_INDEX } from './bodies.js';
import { planetAt, behindSun, isFlying } from './camera.js';
import { selectPlanet, exitSelection, cyclePlanet, goBack, onUI } from './ui.js';
import { clamp, damp, mix } from './helpers.js';
import { FOCUS_NEAR, clearDive, pushDive, beginDive, canLand, surfaceMode, lookSurface, takesFinger, turnSurface, recentreSurface } from './surface.js';
import { lens } from './landings/lens.js';
import { GIVES } from './finale/timeline.js';

const { smoothstep } = THREE.MathUtils;
const TURN_X = 3.2, TURN_Y = 1.4;          // radians per screen half
const TIGHT = { mouse: 14, hand: 22 };     // how closely the view follows. A mouse moves in little steps, which it smooths over; a hand has been smoothed already
const PITCH_MIN = -1.2, PITCH_MAX = 1.3, FOCUS_PITCH = 0.9;
const SPIN_FRICTION = 2.4;                 // how quickly a thrown view comes to rest
const THROW = 1.1;                         // fastest you can throw it, in screen halves per second
const TAP_MS = { mouse: 700, hand: 2000 };         // a hand takes its time
const TAP_SLOP = { mouse: 0.014, touch: 0.03, hand: 0.06 };   // how far you may drift before it counts as moving the view
const PLANET_PX = { mouse: 22, hand: 46 };       // how close to its edge counts as pointing at a planet
const PLANET_REACH = { alone: 0.4, starry: 0.25 };   // with your hand, in the whole-system view: the nearest planet within this much of the screen's height is yours, so you only have to point roughly. Less of it once the constellations are out: they need room too
const PLANET_SLOP = 0.16, GRAB_MS = 300, GRAB_SLOP = 0.26;   // a hand choosing a planet may drift this far; in the first moments, while the fingers are still closing, further
const MAKE_UP = 4;                               // how soon the view makes up for what it held back until it was sure, for every half screen your hand goes on
const CHOICE_MS = 700;                           // how long closing fingers keep their planet before it counts as a resting, half-closed hand
const MAGNET_PX = 30, DOCK_PX = 55;              // buttons pull the hand cursor in from this far; the row of worlds from further
const STICKY_PX = 8;                             // the one you point at lets go only this far past its edge, or a hand that trembles would flicker between two in a row
const PINCH_MEMORY_MS = 160, CLOSING_MEMORY_MS = 450;   // closing your fingers nudges the cursor, so a pinch counts for what you were just pointing at, and for longer if you'd already started closing

export const pointer = { x: 0, y: 0, source: 'mouse', touch: false, draws: false, visible: false, pressed: false, dragging: false, zooming: false, touchPinch: false, strength: 0, over: null, crush: 0, shut: false, owed: [0, 0], lastInput: performance.now() };   // touch = the 'mouse' is a finger on the screen; draws = and it began on the ground where you have landed, so it draws there; crush = how far you've squeezed the Sun, 0 to 1; shut = the film closes the stand-in hand for you; owed = how far the view still is from where a holding hand has led it while the camera couldn't see it, in screen halves
const events = new EventTarget();
export const on = (type, fn) => events.addEventListener(type, e => { if (fn(e.detail) === true) e.preventDefault(); });
const emit = (type, detail) => !events.dispatchEvent(new CustomEvent(type, { detail, cancelable: true }));   // true if a listener claimed it

let drag = null, spin = { x: 0, y: 0 }, recent = null, recentAt = 0, closing = false, overUI = false;

const turn = (dx, dy) => {
    if (state.film || !state.allow.turn || turnSurface(dx, dy)) return;
    if (state.figure) atlas.turn(dx, dy);
    else if (state.isSelectionMode) { state.focusYaw -= dx * TURN_X * 0.7; state.focusPitch = soft(state.focusPitch, -dy * TURN_Y, -FOCUS_PITCH, FOCUS_PITCH); }
    else { state.cameraAngleY -= dx * TURN_X; state.cameraAngleX = soft(state.cameraAngleX, -dy * TURN_Y, PITCH_MIN, PITCH_MAX); }
};
// What your hand does at the edge of the window: how far your eyes go to the right and up, in radians. Raise them this far, and they go on up to the stars
export const REACH = .2;
export function steer(right, up) {
    spin.x = spin.y = 0; state.follow = TIGHT.hand; emit('steer', Math.hypot(right, up));
    if (lookSurface(right, up)) return;
    if (state.figure) return atlas.look(right, up);
    if (state.isSelectionMode) state.focusYaw -= right; else state.cameraAngleY -= right;
    if (up > 0 && (state.reach += up) > REACH) { atlas.open(); if (openSky()) atlas.look(right, up); }   // and on from there as quickly as they were going
}
// Past the limit the view resists more and more instead of stopping dead
function soft(v, d, lo, hi) {
    const past = v > hi ? v - hi : v < lo ? lo - v : 0;
    return v + d * (past > 0 && Math.sign(d) === (v > hi ? 1 : -1) ? 1 / (1 + past * 14) : 1);
}

const isVisited = i => state.isSelectionMode && !state.figure && i === state.currentIdx;
// While the Sun is giving way you'd have to pull right off it to stop
const CRUSH_SLOP = { mouse: 0.12, hand: 0.36 };
// a planet you could choose or land on gets the same allowance for the drift of closing fingers
// While a constellation is in your hand you carry it about, and the view stays
// While a finger on glass holds the telescope, that decides when it has gone too far (js/landings/lens.js)
const slop = (source, now) => state.figure?.held || pointer.touch && lens.held ? Infinity : pointer.crush > 0 ? CRUSH_SLOP[source] : (source === 'hand' && drag.over && drag.over.type !== 'ui' && (!isVisited(drag.over.index) || canLand()) ? (now - drag.t0 < GRAB_MS ? GRAB_SLOP : PLANET_SLOP) : TAP_SLOP[pointer.touch ? 'touch' : source]);

export function wake() { pointer.lastInput = performance.now(); }
export const onControls = () => pointer.source === 'mouse' ? overUI : pointer.over?.type === 'ui';   // it's on a button, not on what is behind it

// How fast a holding hand went between so many milliseconds ago, in screen halves per second. Opening your fingers moves your hand a little by itself, so whether you are throwing the view shows in what it did before that
const BEFORE = [130, 300];
function lately(trail, from, to, view = false) { const now = performance.now(), k = view ? 1 : 3; let x = 0, y = 0; for (const m of trail) if (now - m[0] >= from && now - m[0] < to) { x += m[k]; y += m[k + 1]; } return [x * 1000 / (to - from), y * 1000 / (to - from)]; }
function thrown(d) {
    if (!d.trail.length) return [d.vx, d.vy];
    const a = lately(d.trail, ...BEFORE), b = lately(d.trail, 0, BEFORE[0]); if (a[0] * b[0] + a[1] * b[1] <= 0) return [0, 0];
    return Math.hypot(...a) < Math.hypot(...b) ? a : b;
}

// moved = how far a hand really went, for it goes on past the edge of the screen and the view goes with it. really = the same, when the view is still making up for what the hand did before
export function pointTo(x, y, source, moved = null, really = moved) {
    wake(); pointer.source = source; pointer.visible = true; if (source === 'hand') pointer.touch = false;
    pointer.x = x; pointer.y = y;   // a hand has been smoothed before it gets here (js/follow.js)
    if (!drag || state.sheet) return;
    const [dx, dy] = moved ?? [x - drag.x, y - drag.y], now = performance.now(), dt = Math.max((now - drag.t) / 1000, 1e-3);
    drag.travel = Math.max(drag.travel, Math.hypot(x - drag.x0, y - drag.y0));
    // A hand that caught a button (the dock pulls it in from far) and then moves well away meant to look around, not to press it
    if (source === 'hand' && !pointer.dragging && drag.over?.type === 'ui' && drag.travel > (now - drag.t0 < GRAB_MS ? GRAB_SLOP : PLANET_SLOP)) { drag.over.el.classList.remove('is-pressed'); drag.over = null; }
    let give = 0, calm = 1, more = [0, 0];
    if (!pointer.dragging && drag.over?.type !== 'ui' && state.allow.turn) {
        give = drag.travel / slop(source, now); if (give > 1) { pointer.dragging = true; drag.began = now; }
        if (source === 'mouse' || drag.over?.index === SUN_INDEX) give = 0;
    }
    drag.x = x; drag.y = y; drag.t = now;
    if (source === 'mouse') drag.give = 1;
    else {
        // The view begins to give as soon as a holding hand moves, and more and more until it is sure you aren't choosing something. So it never tears itself loose.
        // And as your fingers open it stays where you left it, unless you are throwing it
        drag.trail.push([now, dx, dy, ...(really ?? [dx, dy])]); while (now - drag.trail[0][0] > BEFORE[1]) drag.trail.shift();
        drag.firm = damp(drag.firm, pointer.strength, 3, dt);   // how firmly you hold it: loosely is fine
        const opening = smoothstep(drag.firm - pointer.strength, 0.04, 0.2) * (1 - smoothstep(Math.hypot(...lately(drag.trail, ...BEFORE)), 0.25, 0.7)), want = pointer.dragging ? 1 - opening : Math.min(give, 1) ** 2;
        drag.give = damp(drag.give, want, want < drag.give ? 40 : 14, dt);
        calm = smoothstep(Math.hypot(...lately(drag.trail, 0, BEFORE[0], true)), 0.008, 0.04);   // no hand is ever quite still, but the view is
        // What it held back until it was sure, it makes up for as your hand goes on
        if (drag.due && !pointer.zooming) {
            if (want >= drag.give || !pointer.dragging) drag.due = [dx, dy].map((d, i) => drag.due[i] + d * (1 - drag.give));
            if (pointer.dragging) { more = drag.due.map(d => d * (1 - Math.exp(-MAKE_UP * Math.hypot(dx, dy)))); drag.due = drag.due.map((d, i) => d - more[i]); }
        }
    }
    if (pointer.zooming) { drag.vx = drag.vy = 0; drag.trail = []; return; }   // pushing or pulling: hold the view still
    if (pointer.dragging || give) turn(dx * drag.give * calm + more[0], dy * drag.give * calm + more[1]);
    if (!pointer.dragging) return;
    const k = Math.min(1, dt * 18);   // a short memory of speed, for the throw
    drag.vx += (dx / dt - drag.vx) * k; drag.vy += (dy / dt - drag.vy) * k;
    emit('drag', Math.hypot(dx, dy));
}

// found = your hand had only just come back into sight. How far it goes now isn't all your doing, because the pointer has to catch up with it. meant = it was open before. One that comes in closed may only be under your chin
export function press(found = false, meant = true) {
    if (drag || !state.started && pointer.source === 'mouse') return;
    wake(); spin.x = spin.y = 0; state.follow = TIGHT[pointer.source];   // catching a moving view stops it
    const remembered = surfaceMode() && recent?.type === 'planet' ? null : recent;
    const over = pointer.over ?? (pointer.source === 'hand' && performance.now() - recentAt < (closing ? CLOSING_MEMORY_MS : PINCH_MEMORY_MS) && !remembered?.el?.disabled ? remembered : null);
    pointer.pressed = true; pointer.draws = pointer.touch && takesFinger();   // on a phone, what begins on the ground draws there
    drag = { x: pointer.x, y: pointer.y, x0: pointer.x, y0: pointer.y, t: performance.now(), t0: performance.now(), vx: 0, vy: 0, travel: 0, give: 0, firm: pointer.strength, trail: [], due: found ? null : [0, 0], zoomed: 0, meant, over };
    over?.el?.classList.add('is-pressed'); emit('press', over);
}

// chose = whether this could be choosing something. A hand can go far while the pointer, which is smoothed, has hardly begun to move. opened = when your fingers were first seen open: what your hand did after that isn't moving the view
export function release(cancelled = false, chose = !cancelled, opened = Infinity) {
    if (!drag) return;
    const d = drag, held = performance.now() - d.t0, still = performance.now() - d.t > 90;
    drag = null; pointer.pressed = pointer.draws = false; d.over?.el?.classList.remove('is-pressed'); wake(); let answered = cancelled;   // what you choose, and what you give back, has a sound of its own (js/answers.js)
    if (chose && d.began > opened) pointer.dragging = false;
    if (pointer.dragging) {
        pointer.dragging = false;
        if (!cancelled && !still && !state.figure?.id) { const [x, y] = surfaceMode() ? [0, 0] : thrown(d), [ox, oy] = pointer.source === 'hand' ? pointer.owed : [0, 0]; spin.x = clamp(x + ox * SPIN_FRICTION, -THROW, THROW); spin.y = clamp(clamp(y, -THROW, THROW) * 0.6 + oy * SPIN_FRICTION, -THROW, THROW); }   // let go while moving and it keeps turning. Your head doesn't, when you stand somewhere, and a constellation goes back by itself
    } else if (pointer.crush > GIVES[0] && d.over?.index === SUN_INDEX) {   // the Sun had begun to give way, and you let it go: that wasn't a tap
        answered = true;
    } else if (state.figure?.held) {   // you had it in your hand, and it flies back out
        answered = true;
    } else if (chose && held < TAP_MS[pointer.source] && d.zoomed < 0.15 && d.over) {
        answered = true;
        if (d.over.type === 'ui') d.over.el.click();
        else if (d.over.type === 'figure') atlas.tap(d.over.id);
        else if (isVisited(d.over.index) && beginDive()) spin.x = spin.y = 0;
        else selectPlanet(d.over.index);
    } else if (chose && d.zoomed < 0.15) emit('miss');
    if (!answered) emit('let go');
}

// There is something under the pinch that you could be choosing
export const choosing = () => !!drag?.over;

// How long the Sun has been held without moving, in seconds, or 0. Holding it is what crushes it (js/finale/director.js)
export function holdingSun() {
    const free = !state.film && !state.sheet && !surfaceMode() && !isFlying() && state.allow.planets && state.allow.land && state.allow.back;
    return free && drag?.meant && !pointer.dragging && !pointer.zooming && drag.over?.type === 'planet' && drag.over.index === SUN_INDEX ? (performance.now() - drag.t0) / 1000 : 0;
}

// The same for the constellation you're visiting: that takes it into your hand (js/atlas/atlas.js)
export function holdingFigure() {
    return drag?.meant && drag.over?.type === 'figure' && drag.over.id === state.figure?.id && !pointer.dragging && !pointer.zooming && !state.sheet && !isFlying() ? (performance.now() - drag.t0) / 1000 : 0;
}

const FIGURE_NEAR = 1 / 2.2;   // how near you can come to a constellation
const FOCUS_FAR = 1.35, LEAVE_PULL = 0.08, LEAVE_REST_MS = 900;   // how far back you can pull from a planet, and how much further lets go of it
let pulled = 0, leftAt = -1e9;
export function zoomBy(k) {
    wake(); if (state.film || !state.allow.zoom || state.sheet || performance.now() - leftAt < LEAVE_REST_MS) return;
    if (surfaceMode() || state.figure?.held) return;
    state.follow = TIGHT[pointer.source]; if (drag) drag.zoomed += Math.abs(Math.log(k));
    if (state.isSelectionMode) {
        // Keep pulling back past the limit and you let go of the planet
        const want = state.focusZoom * k, past = Math.log(want / FOCUS_FAR);
        pulled = pointer.dragging ? 0 : past > 0 ? pulled + past : k > 1 ? pulled : 0;
        state.focusZoom = clamp(want, state.figure ? FIGURE_NEAR : FOCUS_NEAR, FOCUS_FAR);
        if (k > 1) clearDive();
        else if (want < FOCUS_NEAR && !state.figure && !isFlying()) {
            pushDive(Math.log(FOCUS_NEAR / want));
            if (surfaceMode()) { spin.x = spin.y = 0; release(true); }
        }
        // A hold that started by turning the view only zooms out to the limit: your hand drifting back while you look around mustn't leave
        if (pulled > LEAVE_PULL && state.allow.back && !pointer.dragging) { pulled = 0; leftAt = performance.now(); release(true); if (state.figure?.id) atlas.open(); else exitSelection(); }   // back from a constellation there is the whole sky first
    } else state.freeZoom = clamp(state.freeZoom * k, ZOOM_MIN, ZOOM_MAX);
    emit('zoom', k);
}

export function hidePointer() { pointer.visible = false; if (drag) release(true); setOver(null); }

// --- What is under the pointer ---
function setOver(next) {
    const a = pointer.over, same = a && next && a.type === next.type && a.index === next.index && a.id === next.id && a.el === next.el;
    if (same || (!a && !next)) { if (same) a.loose = next.loose; return; }
    a?.el?.classList.remove('is-over'); next?.el?.classList.add('is-over');
    pointer.over = next;
    if (!next && !pointer.pressed) { recent = a; recentAt = performance.now(); closing = pointer.strength > 0.2; }
    if (next) { recent = next; recentAt = performance.now(); closing = false; emit('over', next); }
}
// While a sheet is open, only its own buttons can be pointed at
let hitRoot = null;
export function setHits(root) { hitRoot = root; }
// Whether an element is drawn. Safari before 17.4 has no checkVisibility, and calling it there would stop every frame.
const shows = (el, opacity = false) => el.checkVisibility ? el.checkVisibility({ opacityProperty: opacity, visibilityProperty: true })
    : el.getClientRects().length > 0 && (s => s.visibility !== 'hidden' && !(opacity && +s.opacity === 0))(getComputedStyle(el));
function buttonNear(px, py) {
    const within = hitRoot || document, mine = pointer.over?.type === 'ui' && pointer.over.el, works = el => !el.disabled && !el.closest('[inert]') && shows(el);
    const away = el => { const r = el.getBoundingClientRect(); return Math.hypot(Math.max(r.left - px, 0, px - r.right), Math.max(r.top - py, 0, py - r.bottom)); };
    if (mine && within.contains(mine) && works(mine) && away(mine) < STICKY_PX) return mine;
    let best = null, bd = 1;
    for (const el of within.querySelectorAll('[data-hit]')) {
        if (!works(el)) continue;
        const d = away(el) / (el.classList.contains('world') ? DOCK_PX : MAGNET_PX);
        if (d < bd) { bd = d; best = el; if (d === 0) break; }
    }
    return best;
}
const panel = document.getElementById('tutorial');
const hidden = (x, y, i) => (isVisited(i) ? !canLand() : !state.allow.planets) || behindSun(i) || (!panel.inert && x < panel.getBoundingClientRect().right + 10);
let closeAt = 0;
function look() {
    if (state.film || !pointer.visible || pointer.dragging) return setOver(null);
    const now = performance.now(); if (pointer.strength <= 0.3) closeAt = now;
    if (!surfaceMode() && pointer.source === 'hand' && ['planet', 'figure'].includes(pointer.over?.type) && !isFlying() && state.allow.planets && !state.sheet && (pointer.pressed || pointer.strength > 0.3 && now - closeAt < CHOICE_MS)) return;   // once your fingers start to close, the choice is made
    if (pointer.source === 'hand') {
        const el = buttonNear((pointer.x + 1) / 2 * innerWidth, (1 - pointer.y) / 2 * innerHeight);
        if (el) return setOver({ type: 'ui', el });
    } else if (overUI) return setOver(null);   // the browser handles the mouse over buttons
    if (surfaceMode() || !state.started || isFlying() || !(state.allow.planets || canLand()) || state.sheet) return setOver(null);   // in the tutorial's landing lesson, only the planet you're visiting
    if (state.figure) { const id = atlas.under(pointer); if (id || !openSky()) return setOver(id ? { type: 'figure', id } : null); }
    const held = pointer.over?.type === 'planet' ? pointer.over.index : -1;   // hold on a little past the edge, so it doesn't flicker
    const roughly = pointer.source === 'hand' && !state.isSelectionMode;
    const nearest = reach => planetAt(pointer.x, pointer.y, reach, held, hidden), on = nearest(PLANET_PX[pointer.source]);
    const i = on < 0 && roughly ? nearest(innerHeight * PLANET_REACH[state.allow.stars && atlas.has('Ori') ? 'starry' : 'alone']) : on, loose = i !== on;   // loose = yours from a distance. Your hand itself is in the empty sky, so it still lights the sky up,
    const star = on < 0 && !state.isSelectionMode && atlas.inSky(); setOver(star ? { type: 'figure', id: star } : i < 0 ? null : { type: 'planet', index: i, loose });   // and a constellation that answers there comes first
}

// --- Empty sky ---
let canvas;
const skyCover = ['card', 'notice', 'video_container'].map(id => document.getElementById(id));
// Passive overlays still take up screen space even though clicks pass through them.
export function pointerOnSky() {
    const { over, visible } = pointer; if (!visible || over && !over.loose && (over.type !== 'figure' || over.id === state.figure?.id)) return false;
    const x = (pointer.x + 1) / 2 * innerWidth, y = (1 - pointer.y) / 2 * innerHeight;
    if (document.elementFromPoint(x, y) !== canvas) return false;
    return !skyCover.some(el => {
        if (!shows(el, true)) return false;
        const box = el.getBoundingClientRect();
        return x >= box.left && x <= box.right && y >= box.top && y <= box.bottom;
    });
}

// --- Mouse, touch and keyboard ---
export function initInteraction(element) {
    canvas = element;
    for (const type of ['select', 'stars', 'leave']) onUI(type, () => { spin.x = spin.y = 0; if (drag) drag.over = null; });   // a throw doesn't come along. And what you went away from while you held it isn't chosen any more when you let go
    const at = e => [e.clientX / innerWidth * 2 - 1, 1 - e.clientY / innerHeight * 2];
    const touches = new Map(); let pinch = 0;
    const handBusy = () => state.hand.tracked;
    window.addEventListener('pointermove', e => {
        if (handBusy()) { if (Math.abs(e.movementX) + Math.abs(e.movementY) > 2) wake(); return; }
        overUI = e.target !== canvas && !drag; pointer.touch = e.pointerType === 'touch';
        if (touches.has(e.pointerId)) touches.set(e.pointerId, e);
        if (touches.size === 2) {
            const [a, b] = [...touches.values()], d = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
            if (pinch) zoomBy(pinch / d); pinch = d; return;
        }
        pointTo(...at(e), 'mouse');
    });
    canvas.addEventListener('pointerdown', e => {
        if (handBusy()) return;
        touches.set(e.pointerId, e); canvas.setPointerCapture(e.pointerId); pointer.touch = e.pointerType === 'touch';
        if (touches.size > 1) { pointer.touchPinch = true; release(true); pinch = 0; return; }
        overUI = false; pointTo(...at(e), 'mouse'); look(); press();
    });
    const up = e => { touches.delete(e.pointerId); pointer.touchPinch = touches.size > 1; pinch = 0; if (!handBusy()) release(e.type === 'pointercancel'); };
    canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
    canvas.addEventListener('contextmenu', e => { if (pointer.touch) e.preventDefault(); else if (!handBusy()) release(true); });   // the menu can keep the release to itself, and the Sun would go on being squeezed. With a finger, this is only a long press
    document.documentElement.addEventListener('pointerleave', () => { if (!handBusy()) hidePointer(); });
    canvas.addEventListener('wheel', e => { e.preventDefault(); if (state.started) zoomBy(Math.exp(e.deltaY * (e.ctrlKey ? 0.008 : 0.0012))); }, { passive: false });
    window.addEventListener('keydown', e => {
        if (!state.started && e.key === 'Enter' && e.target.tagName !== 'BUTTON' && document.body.classList.contains('ready')) return document.getElementById('begin_hand').click();
        if (!state.started || e.metaKey || e.ctrlKey || e.altKey || e.repeat) return;
        const k = e.key, n = parseInt(k, 10);
        if (e.target.tagName === 'BUTTON' && (k === 'Enter' || k === ' ')) return;
        wake();
        if (k === 'Escape' && emit('escape')) return;
        if (state.film) { if (k === 'Escape') goBack(); return; }   // the only thing to press during the film is skip
        if (state.sheet) return;
        const round = state.isSelectionMode && !openSky();   // here the arrows go from one to the next, and everywhere else they turn the view
        if (k === 'ArrowLeft') round ? cyclePlanet(-1) : turn(0.12, 0);
        else if (k === 'ArrowRight') round ? cyclePlanet(1) : turn(-0.12, 0);
        else if (k === 'ArrowUp') state.figure?.id ? atlas.peek(1) : turn(0, -0.12);
        else if (k === 'ArrowDown') state.figure?.id ? atlas.peek(-1) : turn(0, 0.12);
        else if (k === 'Escape') goBack();
        else if (k === 'Enter' && (state.figure?.id || pointer.over?.type === 'figure')) atlas.tap(pointer.over?.id ?? state.figure.id);
        else if (k === 'Enter' && !surfaceMode()) {   // like a click: the planet you're visiting lands you, any other is chosen (Esc lifts off)
            const i = pointer.over?.type === 'planet' ? pointer.over.index : state.currentIdx;
            if (isVisited(i)) beginDive(); else if (state.allow.planets) selectPlanet(i);
        }
        else if (n >= 1 && n <= planets.length) { if (state.allow.dock) selectPlanet(n - 1); }
        else if (n === 0) { if (state.allow.back) exitSelection(); }
        else if (k === 'r' && !recentreSurface()) resetView();
        else if (k === 'o') state.orbits = !state.orbits;
        else if (k === 's') state.figure?.id ? atlas.open() : atlas.visit();
    });
}

export function updateInteraction(dt) {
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
const AROUND_SUN = { size: .36, closed: .24, x: .02, y: -.2, curl: .22 };   // holding the Sun it is bigger, with the Sun in its palm, and closes only as fast as the Sun gives way
let sx = 0, sy = 0, fist = 0, around = 0;
function standIn(dt) {
    const hand = state.hand, holding = pointer.crush > 0 || holdingSun() > 0;
    fist = damp(fist, pointer.shut ? 1 : !pointer.pressed ? 0 : state.figure?.held ? .3 : holding ? mix(AROUND_SUN.curl, 1, pointer.crush) : 1, 9, dt);
    around = damp(around, holding ? 1 : 0, holding ? 7 : 10, dt);
    if (hand.tracked) return;
    hand.present = state.started && pointer.visible && !overUI && (pointer.pressed || performance.now() - pointer.lastInput < IDLE_MS);
    const size = hand.size = mix(SIZE, mix(AROUND_SUN.size, AROUND_SUN.closed, pointer.crush), around); hand.grip = pointer.pressed ? 1 : 0;
    sx = hand.present ? damp(sx, pointer.x, 18, dt) : pointer.x; sy = hand.present ? damp(sy, pointer.y, 18, dt) : pointer.y;
    // The arrow sits at the index fingertip, so the hand points instead of covering what you're looking at
    const x = mix(sx, grade.sun.value.x * 2 - 1, around), y = mix(sy, grade.sun.value.y * 2 - 1, around), ox = mix(.41, AROUND_SUN.x, around), oy = mix(.86, AROUND_SUN.y, around);
    REST.forEach(([rx, ry], i) => {
        const finger = i > 4 ? Math.floor((i - 5) / 4) : -1, knuckle = finger >= 0 ? REST[5 + finger * 4] : null;
        const curl = fist * (knuckle ? [0, .35, .85, 1][(i - 5) % 4] : (i > 2 ? .45 : 0));
        const ax = knuckle ? knuckle[0] * .9 : .1, ay = knuckle ? knuckle[1] - .18 : -.15;
        hand.points[i][0] = x + (rx + (ax - rx) * curl - ox) * size / (innerWidth / innerHeight);
        hand.points[i][1] = y + (ry + (ay - ry) * curl - oy) * size;
        hand.points[i][2] = knuckle ? -curl * .05 : 0;
    });
}
