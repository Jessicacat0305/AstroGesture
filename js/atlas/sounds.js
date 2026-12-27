// sounds.js — what you hear among the constellations. Every star that lights rings a note, brighter ones lower and longer; the rest is breath and
// hum, made from the same noise as the wind on the planets (js/sound.js) and the same bells as the worlds (js/music.js), so M switches it all off.

import { soundOutput } from '../sound.js';
import { bell } from '../music.js';
import { pointer } from '../interaction.js';
import { order } from './facts.js';
import { clamp } from '../helpers.js';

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
// The stars fall back into line: two high, dry notes, close together
export function click(id) { bell(noteOf(id) + 7, .5, { big: .1 }); bell(noteOf(id) + 12, .3, { big: .5, wait: .045 }); air([[0, 3000, 0], [.012, 2600, .2], [.07, 1500, 0]], 1); }
// Off to one, there, and home again: as for the worlds. And one of the others in the sky, when you point at it
export const pointed = id => { if (performance.now() - pointer.lastInput < 1500) bell(noteOf(id), .5, { big: .9, side: pointer.x }); };
export const setOff = id => [-5, -3, 0].forEach((d, k) => bell(noteOf(id) + d, .5 + .25 * k, { big: .7, wait: k * .085, soft: .008 }));
export const arrived = id => { for (const d of [-5, -10]) bell(noteOf(id) + d, .7, { big: 1.8, soft: .5 }); };
export const leave = id => [0, -2, -5].forEach((d, k) => bell(noteOf(id) + d, .6 - .15 * k, { big: .7, wait: k * .085, soft: .008 }));
