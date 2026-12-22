// timeline.js — the film's running order and its story. Picture and sound both read their moments from here,
// so changing a number moves everything that belongs to it.
//
// The film: hold the Sun until it gives way. It explodes and takes the planets with it, falls into a
// black hole, and you go in after it. Coming out the other side you pull back from the Sun, past the
// galaxy, past every galaxy, until the whole universe turns out to be a hand: yours. Close it, and
// everything begins again.

import { clamp } from '../helpers.js';

export const HOLD_DELAY = 0.45;      // a hold this short is still a tap
export const HOLD_SECONDS = 2.6;     // how long the Sun takes to give way after that
export const LET_GO_SECONDS = 0.9;   // how long it takes to recover if you let go
export const GIVES = [.12, .34, .53, .69, .82, .92];   // how far through the squeeze (0..1) it gives way with a jolt

// The moments of each act, on a clock of its own. PACE below says when they really come
export const CUES = {
    supernova: {
        silence: 0.7,      // the Sun has shrunk to a point; nothing moves, no sound
        bang: 1.6,         // it explodes: white
        earth: 2.5,        // the white clears: behind Earth, on its night side
        lightsOut: 3.3,    // the cities go dark
        hit: 4.6,          // the shock front reaches Earth and strips its air
        shatter: 5.9,      // Earth breaks up
        giants: 7.6,       // carried outwards past Jupiter and Saturn as they are torn apart
        nebula: 9.8,       // far back: the whole wreck, glowing
        end: 12.8,
    },
    blackhole: {
        lens: 0,           // darkness that bends the stars
        ignite: 3.0,       // gas falls in and the ring of fire lights
        hero: 5.0,         // the full view
        cross: 8.2,        // skimming through the ring
        plunge: 11.0,      // falling in
        close: 14.1,       // the sky has shrunk to a point behind you, and goes out
        end: 15.0,
    },
    inside: {
        open: 0.5,         // a point of light bursts into a tunnel
        worlds: 4.8,       // the tunnel opens into worlds within worlds
        white: 7.9,        // light ahead, growing
        end: 8.9,          // white
    },
    zoomout: {
        sun: 0.6,          // the white shrinks to the Sun's glare
        planets: 1.4,      // pulling back through the orbits
        stars: 3.0,
        galaxy: 4.6,       // the Milky Way, whole
        galaxies: 7.6,     // one of many
        web: 8.8,          // strung along the cosmic web
        hand: 10.8,        // the web is a hand
        live: 12.2,        // and it moves when you do
        wait: 5,           // seconds it waits for you to close it before it closes by itself
        grasp: 1.1,        // seconds it takes to close and fall into a point
    },
    genesis: {
        bang: 0.5,
        disc: 2.2,         // what was thrown out falls into a spinning disc
        births: [3.2, 3.6, 4.0, 4.4, 4.9, 5.4, 5.9, 6.4],   // Mercury to Neptune
        settled: 8.4,      // the camera is home
        end: 9.4,
    },
};
export const ORDER = ['supernova', 'blackhole', 'inside', 'zoomout', 'genesis'];

// When each moment really comes, in seconds from the start of its act. To make the film longer or shorter, change these.
// Time runs smoothly from each to the next, and after the last one at its own speed: from there it's your hand, in your time.
// The app's opening is genesis too, only quicker, because nobody has asked to see it
const { supernova: nova, blackhole: hole, inside: deep, zoomout: far, genesis: dawn } = CUES;
const PACE = {
    supernova: [[0, 0], [nova.silence, .5], [nova.bang, 1.95], [nova.earth, 2.5], [nova.lightsOut, 3.15], [nova.hit, 4.1], [nova.shatter, 5.0], [nova.giants, 6.3], [nova.nebula, 8.1], [nova.end, 10]],
    blackhole: [[0, 0], [hole.ignite, .85], [hole.hero, 1.65], [hole.cross, 3.1], [hole.plunge, 4.55], [hole.close, 6.15], [hole.end, 6.4]],
    inside: [[0, 0], [deep.open, .2], [deep.worlds, 1.7], [deep.white, 3.6], [deep.end, 4.1]],
    zoomout: [[0, 0], [far.sun, .35], [far.planets, .8], [far.stars, 1.7], [far.galaxy, 2.9], [far.galaxies, 4.4], [far.web, 5.2], [far.hand, 6.5], [far.live, 7.4]],
    genesis: [[0, 0], [dawn.bang, .4], [dawn.disc, 1.6], [dawn.births[0], 2.05], [dawn.births[7], 3.3], [dawn.settled, 4.3], [dawn.end, 4.75]],
    opening: [[0, 0], [dawn.bang, .35], [dawn.disc, 1.3], [dawn.settled, 4.15], [dawn.end, 4.65]],
};
const TICKS = 120;   // a second
const clocks = Object.fromEntries(Object.entries(PACE).map(([act, points]) => {
    // A smooth curve through the points that never runs backwards or overshoots (Fritsch and Carlson)
    const n = points.length, rate = i => (points[i + 1][0] - points[i][0]) / (points[i + 1][1] - points[i][1]);
    const slope = points.map((_, i) => i === 0 ? rate(0) : i === n - 1 ? act === 'zoomout' ? 1 : rate(n - 2) : 2 * rate(i - 1) * rate(i) / (rate(i - 1) + rate(i)));
    const last = points[n - 1][1], ticks = Array.from({ length: Math.ceil(last * TICKS) + 1 }, (_, k) => {
        const at = Math.min(k / TICKS, last); let i = 0; while (i < n - 2 && at > points[i + 1][1]) i++;
        const [t0, a] = points[i], [t1, b] = points[i + 1], h = b - a, x = (at - a) / h, x2 = x * x, x3 = x2 * x;
        return t0 * (2 * x3 - 3 * x2 + 1) + t1 * (3 * x2 - 2 * x3) + h * (slope[i] * (x3 - 2 * x2 + x) + slope[i + 1] * (x3 - x2));
    });
    return [act, { ticks, last, end: points[n - 1][0], after: slope[n - 1] }];
}));
// Real seconds from the start of an act to its moment t, and the other way round
export function real(act, t) {
    const { ticks, last, end, after } = clocks[act]; if (t >= end) return last + (t - end) / after;
    let lo = 0, hi = ticks.length - 1; while (hi - lo > 1) { const mid = lo + hi >> 1; if (ticks[mid] > t) hi = mid; else lo = mid; }
    return Math.min(last, (lo + clamp((t - ticks[lo]) / (ticks[hi] - ticks[lo]))) / TICKS);
}
function moment(act, seconds) {
    const { ticks, last, end, after } = clocks[act]; if (seconds >= last) return end + (seconds - last) * after;
    const k = Math.max(0, seconds) * TICKS, i = Math.min(ticks.length - 2, Math.floor(k)); return ticks[i] + (ticks[i + 1] - ticks[i]) * Math.min(1, k - i);
}
// The act's moment, some real seconds after t
export const later = (act, t, seconds) => moment(act, real(act, t) + seconds);
// Real seconds between two moments of an act, and how many times faster than real time it is running at one
export const howLong = (act, from, to) => real(act, to) - real(act, from);
export const speed = (act, t) => (later(act, t, .02) - t) / .02;

// How each act begins: seconds the last frame of the one before takes to dissolve away. 0 is a straight cut
export const DISSOLVE = { supernova: 0, blackhole: .5, inside: 0, zoomout: 0, genesis: .35 };

// The story: one voice, a line at a time, told in the picture. Each line begins where the last one left off, and it ends on the
// words it began with. `from` and `to` are moments of the act; for 'squeeze' they are how far the Sun has given way, 0 to 1.
// `cut` goes at once instead of fading. `how` is a smaller note underneath: how to do what the line says, on camera or without one
export const STORY = [
    { act: 'squeeze', from: .16, to: .83, text: 'Once there was a star.' },
    { act: 'supernova', from: .14, to: nova.bang, text: 'Then you closed your hand.', cut: true },
    { act: 'supernova', from: nova.nebula - .5, to: nova.end - .55, text: 'The star took everything with it.' },
    { act: 'blackhole', from: hole.hero - .3, to: hole.cross + .1, text: 'Even the light.' },
    { act: 'blackhole', from: hole.plunge + .35, to: hole.close - .5, text: 'Even you.' },
    { act: 'inside', from: deep.worlds + .4, to: deep.white, text: 'But nothing was lost.' },
    { act: 'zoomout', from: far.sun + .3, to: far.stars - .1, text: 'There it was,' },
    { act: 'zoomout', from: far.stars + .6, to: far.galaxies - 1, text: 'one star among billions,' },
    { act: 'zoomout', from: far.galaxies, to: far.hand - .65, text: 'in one galaxy among billions,' },
    { act: 'zoomout', from: far.hand + .1, to: far.live + .9, text: 'in the palm of your hand.' },
    { act: 'zoomout', from: far.live + 1.35, to: Infinity, text: 'Now close it again.', how: { mouse: 'Click', touch: 'Tap' } },
    { act: 'genesis', from: dawn.disc - .3, to: dawn.settled, text: 'And there was a star.' },
];
// With Reduce Motion on only two still shots are shown, so the story is told in two lines
export const SHORT_STORY = [
    { act: 'blackhole', from: hole.hero, to: hole.cross, text: 'Once there was a star. Then you closed your hand.' },
    { act: 'zoomout', from: far.live, to: Infinity, text: 'But nothing was lost. It was in the palm of your hand.', how: { hand: 'Close your hand', mouse: 'Click to close your hand', touch: 'Tap to close your hand' } },
];
