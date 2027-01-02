// sounds.js — what you hear among the constellations. Every star that lights rings a note, brighter ones lower and longer; the rest is breath and
// hum, made from the same noise as the wind on the planets (js/sound.js) and the same bells as the worlds (js/music.js), so M switches it all off.

import { soundOutput } from '../sound.js';
import { bell, hall, note } from '../music.js';
import { pointer } from '../interaction.js';
import { facts, order } from './facts.js';
import { clamp, damp } from '../helpers.js';

const LOUD = .5;
// Each has a note of its own, in the scale of the worlds
export const noteOf = id => order.indexOf(id) * 3 % 10 - 5;

const playing = () => { const s = soundOutput(); return s?.ctx.state === 'running' && !document.hidden ? s : null; };
// Air: noise through a narrow gate that moves. `path` is where it goes: [seconds, hz, how loud]
function air(path, sharp = 1.2, side = .25) {
    const s = playing(); if (!s) return; const { ctx, out, noise } = s, now = ctx.currentTime, end = now + path.at(-1)[0];
    const from = ctx.createBufferSource(), gate = ctx.createBiquadFilter(), g = ctx.createGain(), pan = ctx.createStereoPanner(); from.buffer = noise; gate.type = 'bandpass'; gate.Q.value = sharp; pan.pan.value = side;
    gate.frequency.setValueAtTime(path[0][1], now); g.gain.setValueAtTime(0, now);
    for (const [t, hz, level] of path) if (t) { gate.frequency.exponentialRampToValueAtTime(hz, now + t); g.gain.linearRampToValueAtTime(level * LOUD, now + t); }
    from.connect(gate).connect(g).connect(pan).connect(out); from.start(now, Math.random() * 20); from.stop(end + .05);
}
// Hum: a pure low note that swells and dies
function hum(hz, seconds, level, to = hz) {
    const s = playing(); if (!s) return; const { ctx, out } = s, now = ctx.currentTime, tone = ctx.createOscillator(), g = ctx.createGain();
    tone.frequency.setValueAtTime(hz, now); tone.frequency.exponentialRampToValueAtTime(to, now + seconds); g.gain.setValueAtTime(0, now); g.gain.linearRampToValueAtTime(level * LOUD, now + seconds * .4); g.gain.linearRampToValueAtTime(0, now + seconds);
    tone.connect(g).connect(out); tone.start(now); tone.stop(now + seconds);
}

let last = 99;
export const sounds = id => { const at = () => noteOf(id()); return {
    star(n, of, brightness) { let step = Math.round(9 - 13 * clamp((brightness - .3) / .85)); if (step === last) step++; last = step; bell(step, .22 + .42 * clamp(brightness), { big: .15 + 1.1 * clamp(brightness), side: .2 + .6 * (n / of - .5) }); },
    line() { air([[0, 700, 0], [.25, 1500, .05], [1.1, 3400, .02], [1.3, 3600, 0]], 9); },
    gather() { hum(98, 2.2, .16, 130); air([[0, 180, 0], [.7, 620, .34], [1.6, 260, .12], [2.1, 200, 0]], .8); },
    act(_, seconds = 1.5) { const long = clamp(seconds, .8, 2.6); air([[0, 160, 0], [long * .35, 260, .2], [long * .55, 760, .5], [long, 180, 0]], .9); hum(82, long, .2, 55); bell(at() - 5, .7, { big: 1.4, wait: long * .5, soft: .02 }); bell(at(), .35, { big: .8, wait: long * .58 }); },
    pluck(n = 0, of = 7, much = .6) { bell(at() - 3 + n * 2, .7 * much, { big: .7 - .4 * n / of, side: .3 * (n / of - .5) }); },   // one string of the lyre, the low ones first
    hold() { air([[0, 420, 0], [.5, 1700, .16], [.75, 2300, 0]], 2.4); [0, 2, 5].forEach((d, k) => bell(at() + d, .3 + .1 * k, { big: .4, wait: .12 + k * .13 })); },
    letGo() { air([[0, 2100, 0], [.08, 1500, .24], [.9, 260, 0]], 1.4); [5, 2, 0].forEach((d, k) => bell(at() + d, .36 - .06 * k, { big: .5, wait: k * .09 })); },
}; };
// From here its stars stand side by side, and they all sing one note. Go round it, and each slides away to where it really is and to a note of its own:
// the farther, the lower. Stars that truly belong together stay in tune, like the three of Orion's belt. Let go, and the chord falls back into one note.
// turned: how far round you are, in radians. apart: how far each star is on its way, from 0 to 1
const SUNG = .02, HIGHEST = 8, LOWEST = -9, NEAR = 25, FAR = 2000, OUT_OF_TUNE = 5;   // how loud; the notes of a star 25 light years away and of one 2,000 away; and how far each is out of tune, in cents, so that one note is a choir
let choir = null, pace = 0, was = 0, silent = 0; export const singing = () => !!choir;
export function sing(dt, id, turned, apart) {
    pace = damp(pace, Math.min(Math.abs(turned - was) / Math.max(dt, .004), 1.5), 3.5, dt); was = turned;
    const room = hall(), mine = choir && choir.id === id && choir.room === room;
    if (!choir && room && id && turned > .03) {
        const out = room.ctx.createGain(), stars = Object.values(facts[id].stars).map(([, ly]) => ly).sort((a, b) => a - b); out.gain.value = 0; out.connect(room.near);
        choir = { id, room, out, voices: stars.map((ly, k) => {
            const own = Math.round(HIGHEST + (LOWEST - HIGHEST) * Math.log(ly / NEAR) / Math.log(FAR / NEAR)), g = room.ctx.createGain(), pan = room.ctx.createStereoPanner(); pan.pan.value = stars.length > 1 ? (k % 2 ? 1 : -1) * .75 * (1 - k / stars.length) : 0; g.connect(pan).connect(out);
            const tones = [[1, 1], [2.004, .2]].map(([ratio, level]) => { const tone = room.ctx.createOscillator(), soft = room.ctx.createGain(); soft.gain.value = level; tone.detune.value = (k * 7 % stars.length / stars.length - .5) * 2 * OUT_OF_TUNE; tone.connect(soft).connect(g); tone.start(room.ctx.currentTime); return [tone, ratio]; });
            return { from: note(noteOf(id) - 5), to: note(own), g, tones };
        }) }; silent = 0; return;
    }
    if (!choir) return;
    const { ctx } = choir.room, now = ctx.currentTime, loud = mine ? clamp((turned - .03) / .2) * (.4 + .6 * clamp(pace / .8)) : 0;
    choir.out.gain.setTargetAtTime(loud * SUNG * Math.sqrt(5 / choir.voices.length), now, mine ? .07 : .12);
    if (mine) for (const { from, to, g, tones } of choir.voices) { const hz = from * (to / from) ** apart; g.gain.setTargetAtTime(Math.min(1.3, Math.sqrt(300 / hz)), now, .05); for (const [tone, ratio] of tones) tone.frequency.setTargetAtTime(hz * ratio, now, .03); }
    silent = loud ? 0 : silent + dt; if (silent > 1.2) { for (const { tones } of choir.voices) for (const [tone] of tones) tone.stop(now); choir.out.disconnect(); choir = null; }
}
// The stars fall back into line: two high, dry notes, close together
export function click(id) { bell(noteOf(id) + 7, .5, { big: .1 }); bell(noteOf(id) + 12, .3, { big: .5, wait: .045 }); air([[0, 3000, 0], [.012, 2600, .2], [.07, 1500, 0]], 1); }
// Off to one, there, and home again: as for the worlds. And one of the others in the sky, when you point at it
export const pointed = id => { if (performance.now() - pointer.lastInput < 1500) bell(noteOf(id), .5, { big: .9, side: pointer.x }); };
export const setOff = id => [-5, -3, 0].forEach((d, k) => bell(noteOf(id) + d, .5 + .25 * k, { big: .7, wait: k * .085, soft: .008 }));
export const arrived = id => { for (const d of [-5, -10]) bell(noteOf(id) + d, .7, { big: 1.8, soft: .5 }); };
export const opened = () => [[-10, .8, 0], [-5, .6, .25], [0, .4, .5], [5, .26, .8], [9, .16, 1.15]].forEach(([d, loud, wait]) => bell(d, loud, { big: 1.8, wait, soft: .5 }));   // up into the open sky: one after the other, each higher and softer
export const leave = id => [0, -2, -5].forEach((d, k) => bell(noteOf(id) + d, .6 - .15 * k, { big: .7, wait: k * .085, soft: .008 }));
