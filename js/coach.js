// coach.js — teaches the controls by having you do them. Each step waits until you've
// actually done it. Shown once, then available from the ? button.

import { on, pointer } from './interaction.js';
import { state } from './state.js';

const el = document.getElementById('coach'), text = document.getElementById('coach_text'), art = document.getElementById('coach_art'), dots = [...document.querySelectorAll('#coach_dots i')];
const WORDS = {
    hand: ['Point your open hand at a planet', 'Pinch your thumb and finger to visit it', 'Keep pinching and move to look around', 'Pinch the Sun below to come back'],
    mouse: ['Move to a planet', 'Click to visit it', 'Drag to look around', 'Click the Sun below to come back'],
};
const ART = ['point', 'pinch', 'move', 'home'], DONE_MS = 900, KEY = 'astrogesture-coached';
let step = -1, progress = 0, timer = 0, busy = false;

const seen = source => { try { return (localStorage.getItem(KEY) || '').includes(source); } catch { return false; } };
const remember = source => { try { localStorage.setItem(KEY, (localStorage.getItem(KEY) || '') + source + ' '); } catch { /* private window: just show it again next time */ } };
const source = () => (state.hand.camera === 'on' ? 'hand' : 'mouse');

function show() {
    const s = source();
    text.textContent = WORDS[s][step]; art.dataset.step = ART[step]; art.dataset.source = s;
    dots.forEach((d, i) => { d.className = i < step ? 'done' : i === step ? 'now' : ''; });
    el.classList.remove('did'); el.classList.add('open'); progress = 0; busy = false;
}
export function startCoach(force = false) {
    if (!force && seen(source())) return;
    step = state.isSelectionMode ? 2 : 0; show();
}
export function stopCoach() { if (step < 0) return; remember(source()); step = -1; clearTimeout(timer); el.classList.remove('open', 'did'); }
export const coaching = () => step >= 0;

function did(which) {
    if (step !== which || busy) return;
    busy = true; el.classList.add('did'); dots[step].className = 'done';
    clearTimeout(timer);
    timer = setTimeout(() => {
        step++;
        if (step >= ART.length) return stopCoach();
        if (step === 1 && state.isSelectionMode) step = 2;   // they're already ahead of us
        show();
    }, DONE_MS);
}
on('drag', d => { if (step === 2) { progress += d; if (progress > 0.2) did(2); } });
export function coachSelected() { if (step === 0 && !busy) { step = 1; show(); } did(1); }
export function coachLeft() { if (step >= 2) { step = 3; did(3); } }
let pointing = 0;
export function updateCoach(dt) {
    if (step === 0) { pointing = pointer.over?.type === 'planet' ? pointing + dt : 0; if (pointing > 0.4) did(0); }
}
document.getElementById('coach_skip').addEventListener('click', stopCoach);
