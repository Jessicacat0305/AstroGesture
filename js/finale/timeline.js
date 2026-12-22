// timeline.js — the film's running order. Picture and sound both read their moments from here,
// so changing a number moves everything that belongs to it. Times are seconds from the start of an act,
// on a clock that SPEED below runs faster than a real one. To make the film longer or shorter, change that.
//
// The film: hold the Sun until it gives way. It explodes and takes the planets with it, falls into a
// black hole, and you go in after it. Coming out the other side you pull back from the Sun, past the
// galaxy, past every galaxy, until the whole universe turns out to be a hand: yours. Close it, and
// everything begins again.

export const HOLD_DELAY = 0.45;      // a hold this short is still a tap
export const HOLD_SECONDS = 2.6;     // how long the Sun takes to give way after that
export const LET_GO_SECONDS = 0.9;   // how long it takes to recover if you let go
export const GIVES = [.12, .34, .53, .69, .82, .92];   // how far through the squeeze (0..1) it gives way with a jolt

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

// How fast each act's clock runs, as [moment, times real speed], easing from each to the next: quick on the way to
// something, slower once it's there. The film takes about half a minute and the app's opening, which is genesis, about 4 seconds
const { supernova: nova, blackhole: hole, inside: deep, zoomout: far, genesis: dawn } = CUES;
const SPEED = {
    supernova: [[0, 1.4], [nova.bang, 1.4], [nova.earth, 1.6], [nova.hit, 1.8], [nova.shatter, 1.5], [nova.giants - .4, 1.5], [nova.nebula, 2]],
    blackhole: [[0, 4.4], [hole.ignite, 2.8], [hole.hero, 1.7], [hole.cross - 1, 1.7], [hole.plunge, 2.5], [hole.close, 2.8]],
    inside: [[0, 2], [deep.open, 2.7], [deep.worlds, 2.2], [deep.worlds + 1, 1.6], [deep.white, 1.7]],
    zoomout: [[0, 1.8], [far.stars, 2.5], [far.galaxy, 1.9], [far.galaxies, 2], [far.hand, 1.7], [far.live, 1]],   // from here on it's your hand, in your time
    genesis: [[0, 1.4], [dawn.bang, 1.5], [dawn.disc, 2.2], [dawn.settled, 2]],
};
export function speed(act, t) {
    const points = SPEED[act], i = points.findIndex(([at]) => at > t);
    if (i < 1) return points.at(i)[1];
    const [a, from] = points[i - 1], [b, to] = points[i];
    return from + (to - from) * (t - a) / (b - a);
}
// Real seconds between two moments of an act
export function howLong(act, from, to) {
    const steps = 200, step = (to - from) / steps; let sum = 0;
    for (let i = 0; i < steps; i++) sum += step / speed(act, from + (i + .5) * step);
    return sum;
}

// How each act begins: seconds the last frame of the one before takes to dissolve away. 0 is a straight cut
export const DISSOLVE = { supernova: 0, blackhole: .5, inside: 0, zoomout: 0, genesis: .35 };

// Words, low in the frame. `mouse` replaces `note` when there's no hand on camera.
// The clock runs fast, so these are only up for a second or two: five words at most
export const CAPTIONS = [
    { act: 'supernova', from: 9.4, to: 12.4, text: 'You did that.' },
    { act: 'blackhole', from: 5.0, to: 8.4, text: 'Even light falls in.' },
    { act: 'inside', from: .8, to: 5.1, text: 'Nobody knows what’s in here.' },
    { act: 'zoomout', from: 4.5, to: 7.5, text: 'Over 100 billion suns.' },
    { act: 'zoomout', from: 8.2, to: 10.9, text: 'Every speck is a galaxy.' },
    { act: 'zoomout', from: 11.5, to: 99, text: 'Hold the universe in your hand.', note: 'Close it to begin again', mouse: 'Click to begin again' },
];
