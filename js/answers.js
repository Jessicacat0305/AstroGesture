// answers.js — the small sounds that answer you: fingers that meet, a button, your hand coming into view, a lesson you have got right.
//
// They ring on the same bells as the worlds (js/music.js), so they are in tune with whatever else you hear. A pinch is a soft tap, and what
// you have caught with it rings along, which is how you know that you have it. In the tutorial the notes climb for as long as you are doing
// it right, and every lesson ends on the next note of the title's tune. After the last one you have played all of it, and you hear it whole.

import { makeRoom, soundOutput } from './sound.js';
import { bell, hall, noteUnder, singingFor } from './music.js';
import { on, pointer } from './interaction.js';
import { onUI } from './ui.js';
import { state } from './state.js';
import { isFlying } from './camera.js';
import { clamp } from './helpers.js';

const TAP = .25, SKIN = .5, SOONEST_MS = 90;   // how loud a tap is, how much of it is skin, and the least time between two
const CAUGHT = .7, OCTAVE = 5;                 // how loud what you have caught rings along; and an octave, in steps of the scale
const AWAY_MS = 10000, THERE_MS = 450, SETTLED_MS = 800;   // a hand that was gone for longer than the first is greeted, once it has been there for the second: less isn't a hand. And not until the view has been still for the third, for after the opening the tutorial may have the first word

// --- Fingers and buttons ---
// A low note that falls as they meet and rises as they part, too quick to hear as a note, and a breath of noise where skin touches skin
const TAPS = { meet: [560, 230, 1, .016, 1800], part: [380, 560, .42, .01, 3200], back: [430, 175, 1.1, .019, 1200], button: [740, 450, .75, .012, 2400] };   // from and to which pitch, how loud, how many seconds it dies away in, and the pitch of the skin
let tapped = -1e9;
export function tap(kind) {
    const room = hall(), clock = performance.now(); if (!room || state.film || clock - tapped < SOONEST_MS) return; tapped = clock;
    const [from, to, loud, dies, skin] = TAPS[kind], { ctx } = room, { out, noise } = soundOutput(), now = ctx.currentTime, off = 2 ** ((Math.random() - .5) / 12), place = ctx.createStereoPanner(); place.pan.value = clamp(pointer.x, -1, 1) * .5; place.connect(out);   // no two quite alike
    const dying = (level, seconds) => { const g = ctx.createGain(); g.gain.setValueAtTime(0, now); g.gain.linearRampToValueAtTime(level * loud * TAP, now + .002); g.gain.setTargetAtTime(0, now + .002, seconds); g.connect(place); return g; };
    const tone = ctx.createOscillator(); tone.frequency.setValueAtTime(from * off, now); tone.frequency.setTargetAtTime(to * off, now, dies * .5); tone.connect(dying(1, dies)); tone.start(now); tone.stop(now + dies * 9);
    const air = ctx.createBufferSource(), gate = ctx.createBiquadFilter(); air.buffer = noise; gate.type = 'bandpass'; gate.frequency.value = skin; gate.Q.value = .8; air.connect(gate).connect(dying(SKIN, dies * .3)); air.start(now, Math.random() * 20); air.stop(now + dies * 4);
}
// A mouse clicks by itself, so only a hand is answered here
on('press', over => { if (pointer.source !== 'hand' || state.film) return; tap('meet'); const step = over && noteUnder(over); if (step !== null) bell(step + OCTAVE, CAUGHT, { big: -.3, side: pointer.x }); });
on('let go', () => { if (pointer.source === 'hand') tap('part'); });
// The worlds, the lights of the tutorial and the way back answer by what they do
document.addEventListener('click', e => { if (e.target.closest?.('#tools button, #tutorial button, #controls button')) tap('button'); });

// --- Your hand, coming and going ---
const rise = () => { bell(3, .75, { big: .3, soft: .02 }); bell(6, .85, { big: .5, soft: .02, wait: .12 }); };
const fall = () => { bell(6, .6, { big: .2, soft: .01 }); bell(3, .55, { big: .3, soft: .01, wait: .12 }); };
let here = false, cameAt = 0, goneAt = -1e9, flownAt = 0, greet = false, camera = 'off';
export function updateAnswers() {
    const { tracked } = state.hand, now = performance.now();
    if (tracked && !here) { cameAt = now; greet = now - goneAt > AWAY_MS; } else if (here && !tracked && now - cameAt > THERE_MS) goneAt = now;
    here = tracked; if (!tracked || state.film) greet = false; if (!state.started || isFlying()) flownAt = now;
    if (!greet || now - cameAt < THERE_MS || now - flownAt < SETTLED_MS) return;
    greet = false; if (!document.body.classList.contains('tutoring')) rise();   // there, the lesson says it
}
onUI('camera', s => { if (s === 'off' && camera === 'on' && !state.film) fall(); camera = s; });
// The sound has been switched on again. In space there is next to nothing to hear, so it says so itself
export function soundOn() { if (state.started && !state.film) soundOutput()?.ctx.resume().then(() => setTimeout(rise, 150)).catch(() => {}); }

// --- The tutorial ---
// The title's tune (TITLE_TUNE in js/finale/score.js): which step of the worlds' scale each note is, and the beat it falls on. It has nine notes, and nine lessons teach the hand
const TUNE = [[3, 0], [6, 1], [5, 2], [8, 3], [9, 5], [6, 7], [5, 8], [4, 9], [3, 11]], BEAT = .15, LEAD = .5;
export const lastNote = (n, of) => TUNE[Math.round((n + 1) * TUNE.length / of) - 1][0];   // the one that lesson n ends on
export const wayUp = (n, of, k) => lastNote(n, of) - 6 + k;                                // the three before it, k = 1 to 3
export const climb = (n, of, k) => bell(wayUp(n, of, k), .8, { big: .15 });
export function burst(step, side) { bell(step, 1.3, { big: .3, side }); bell(step + OCTAVE, .5, { big: 0, side, wait: .02 }); }
// Up a fourth: got it. If a world is still singing because you have just chosen it, it finishes first
export function gotIt(n, of) {
    const step = lastNote(n, of), first = singingFor() + (singingFor() ? .1 : .08), then = first + .1; makeRoom(then + .8);   // the right move often sets off a flight, which rushes in your ears
    bell(step - 2, .8, { big: .1, wait: first }); bell(step, 1.6, { big: .7, wait: then }); bell(step + OCTAVE, .5, { big: .4, wait: then }); bell(step - OCTAVE, .8, { big: 1, soft: .02, wait: then });
}
// All of it, once the world you are leaving has sung, and a chord to end on. Returns when each note sounds, in seconds
export function playTune() {
    const times = TUNE.map(([, beat]) => LEAD + beat * BEAT), end = times.at(-1); TUNE.forEach(([step], i) => bell(step, 1.1, { big: .4, wait: times[i], side: i / 4 - 1 }));
    makeRoom(end + 1); [-5, -2, 0, 2, 5].forEach((step, k) => bell(step, .75, { big: 1.4, soft: .01, wait: end + .03 * (k + 1) })); return [...times, end + .15];
}
