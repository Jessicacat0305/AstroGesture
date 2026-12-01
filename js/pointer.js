// pointer.js — mouse and keyboard, for when there's no webcam (or you just want to click).
// Drag turns, wheel zooms, click picks a planet. While no real hand is in view, a stand-in
// hand follows the mouse and closes into a fist while you hold the button.

import { state, ZOOM_MIN, ZOOM_MAX } from './state.js';
import { planetAt } from './camera.js';
import { selectPlanet, exitSelection, cyclePlanet } from './ui.js';
import { clamp, damp } from './helpers.js';

// A relaxed open hand, in hand-widths, in MediaPipe's landmark order
const REST = [[0, -.95], [.28, -.75], [.5, -.5], [.68, -.28], [.84, -.08], [.3, 0], [.36, .38], [.39, .62], [.41, .82], [.04, .06], [.05, .48], [.06, .75], [.06, .98], [-.2, 0], [-.24, .38], [-.27, .63], [-.28, .84], [-.42, -.1], [-.5, .18], [-.55, .38], [-.58, .56]];
const IDLE_MS = 2500, SIZE = 0.2;
const mouse = { x: 0, y: 0, sx: 0, sy: 0, moved: -Infinity, held: false, fist: 0 };
let press = null;

export function initPointer(canvas) {
    const at = e => ({ x: e.clientX / innerWidth * 2 - 1, y: 1 - e.clientY / innerHeight * 2 });
    canvas.addEventListener('pointermove', e => {
        Object.assign(mouse, at(e)); mouse.moved = performance.now();
        if (!press) return;
        state.cameraAngleY -= e.movementX * 0.0045;
        state.cameraAngleX = clamp(state.cameraAngleX + e.movementY * 0.0035, -1.4, 1.4);
        press.travel += Math.abs(e.movementX) + Math.abs(e.movementY);
    });
    canvas.addEventListener('pointerdown', e => { press = { t: performance.now(), travel: 0 }; mouse.held = true; canvas.setPointerCapture(e.pointerId); });
    const release = (e, cancelled) => {
        if (press && !cancelled && press.travel < 6 && performance.now() - press.t < 350) {
            const p = at(e), i = planetAt(p.x, p.y);
            if (i >= 0) selectPlanet(i);
        }
        press = null; mouse.held = false;
    };
    canvas.addEventListener('pointerup', e => release(e, false));
    canvas.addEventListener('pointercancel', e => release(e, true));
    document.documentElement.addEventListener('pointerleave', () => { mouse.moved = -Infinity; });
    canvas.addEventListener('wheel', e => {
        e.preventDefault();
        const k = Math.exp(e.deltaY * 0.0012);
        if (state.isSelectionMode) state.focusZoom = clamp(state.focusZoom * k, 0.75, 1.6);
        else state.freeZoom = clamp(state.freeZoom * k, ZOOM_MIN, ZOOM_MAX);
    }, { passive: false });
    window.addEventListener('keydown', e => {
        if (e.metaKey || e.ctrlKey || e.altKey || e.repeat || e.target.tagName === 'BUTTON' && (e.key === 'Enter' || e.key === ' ')) return;
        const k = e.key;
        if (k === 'ArrowLeft') cyclePlanet(-1);
        else if (k === 'ArrowRight') cyclePlanet(1);
        else if (k === 'Escape') exitSelection();
        else if (k === 'Enter' || k === ' ') { e.preventDefault(); state.isSelectionMode ? exitSelection() : selectPlanet(state.currentIdx); }
    });
}

// Pose the stand-in hand. Does nothing while the webcam can see a real one.
export function updatePointer(dt) {
    const hand = state.hand;
    mouse.fist = damp(mouse.fist, mouse.held ? 1 : 0, 9, dt);
    if (hand.tracked) return;
    hand.present = mouse.held || performance.now() - mouse.moved < IDLE_MS;
    hand.size = SIZE; hand.grip = mouse.held ? 1 : 0; hand.hold = 0;
    mouse.sx = hand.present ? damp(mouse.sx, mouse.x, 18, dt) : mouse.x; mouse.sy = hand.present ? damp(mouse.sy, mouse.y, 18, dt) : mouse.y;
    REST.forEach(([rx, ry], i) => {
        const finger = i > 4 ? Math.floor((i - 5) / 4) : -1, knuckle = finger >= 0 ? REST[5 + finger * 4] : null;
        const curl = mouse.fist * (knuckle ? [0, .35, .85, 1][(i - 5) % 4] : (i > 2 ? .45 : 0));
        const tx = knuckle ? knuckle[0] * .9 : .1, ty = knuckle ? knuckle[1] - .18 : -.15;
        hand.points[i][0] = mouse.sx + (rx + (tx - rx) * curl) * SIZE / (innerWidth / innerHeight);
        hand.points[i][1] = mouse.sy + (ry + (ty - ry) * curl - .05) * SIZE;
        hand.points[i][2] = knuckle ? -curl * .05 : 0;
    });
}
