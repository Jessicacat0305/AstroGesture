// ui.js — the 2D HTML overlay (hint, planet card, buttons, hover label, hold ring).
// It reads `state` to decide what to show, and its buttons write back to `state`.

import { state, resetView } from './state.js';
import { planets } from './bodies.js';

const $ = id => document.getElementById(id);
const hint = $('hint'), card = $('card'), label = $('hover_label'), holdRing = $('hold_ring'), resetBtn = $('reset_btn');
const FREE_HINT = '👍🏻 Thumbs up to select &nbsp;·&nbsp; ✌🏻 V-sign to reset the view';
const SELECT_HINT = 'Swipe to change planet &nbsp;·&nbsp; ✋🏻 Open palm to leave';
const MOUSE_HINT = 'Click a planet &nbsp;·&nbsp; Drag to turn &nbsp;·&nbsp; Scroll to zoom';
const MOUSE_SELECT_HINT = '← → to change planet &nbsp;·&nbsp; Esc to leave';
let cameraAvailable = true;

// Redraw the whole overlay to match the current mode. Called whenever state changes.
export function updateUI() {
    document.body.dataset.mode = state.isSelectionMode ? 'selection' : 'free';
    hint.innerHTML = state.isSelectionMode ? (cameraAvailable ? SELECT_HINT : MOUSE_SELECT_HINT) : (cameraAvailable ? FREE_HINT : MOUSE_HINT);
    if (!state.isSelectionMode) { state.targetPlanet = null; return; }
    state.targetPlanet = planets[state.currentIdx];
    const d = state.targetPlanet.mesh.userData, n = planets.length;
    $('planet_name').textContent = d.name;
    $('planet_desc').textContent = d.desc;
    $('planet_facts').innerHTML = [
        ['Planet type', d.type],
        ['From the Sun', d.realDist.toLocaleString() + ' million km'],
        ['Across', d.km.toLocaleString() + ' km'],
        ['A day', d.day],
        ['A year', d.year],
        ['Typical temperature', (d.temp > 0 ? '+' : '−') + Math.abs(d.temp) + ' °C'],
    ].map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('');
    $('prev_name').textContent = planets[(state.currentIdx - 1 + n) % n].mesh.name;
    $('next_name').textContent = planets[(state.currentIdx + 1) % n].mesh.name;
    card.classList.remove('enter'); void card.offsetWidth; card.classList.add('enter');   // replay the entrance
}

export function selectPlanet(i) { state.currentIdx = i; state.isSelectionMode = true; state.focusZoom = 1; updateUI(); }
export function exitSelection() { if (!state.isSelectionMode) return; state.isSelectionMode = false; updateUI(); }

// Move the selection by `step` planets (+1 = next, -1 = prev), wrapping around.
// Shared by the on-screen buttons, the arrow keys and the hand-swipe gesture.
export function cyclePlanet(step) {
    if (state.isSelectionMode) selectPlanet((state.currentIdx + step + planets.length) % planets.length);
}

// No webcam (or permission refused): the app still works with the mouse, so say how.
export function showNoCamera() { cameraAvailable = false; $('video_container').hidden = true; updateUI(); }

// Name of the planet under the hand. i = -1 hides it. x, y are -1..1.
export function showHover(i, x, y) {
    label.hidden = i < 0; if (i < 0) return;
    label.textContent = planets[i].mesh.name;
    label.style.transform = `translate(${(x + 1) / 2 * innerWidth}px, ${(1 - y) / 2 * innerHeight}px)`;
}

// Progress ring around the palm, so a held pose is visibly registering
export function showHold({ hold, holdColor, points }) {
    holdRing.style.opacity = hold > 0.05 ? 1 : 0;
    if (hold <= 0.05) return;
    holdRing.style.setProperty('--p', hold); holdRing.style.setProperty('--c', holdColor);
    holdRing.style.transform = `translate(${(points[9][0] + 1) / 2 * innerWidth}px, ${(1 - points[9][1]) / 2 * innerHeight}px)`;
}

$('prev_btn').addEventListener('click', () => cyclePlanet(-1));
$('next_btn').addEventListener('click', () => cyclePlanet(1));
$('exit_btn').addEventListener('click', exitSelection);
resetBtn.addEventListener('click', resetView);
