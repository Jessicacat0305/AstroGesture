// rigs.js: how each constellation is built and how it moves. All places are on its drawing (data/figures): 512 units across, y downwards.
//
// bones: each turns about `at` and takes with it what lies inside `shape`, whose edge is `soft` units wide. `on` is the bone it hangs from. `quick` and `bounce`: how fast it follows, and how much it swings on.
//   A corner may have a softness of its own, for the side that leads to it: [x, y, soft]. Where two limbs only touch that is next to nothing, so that they come apart clean. starless: the stars on it stay where they are
//   A cord has `from` and `to` as well: at the one end it goes with its bone, at the other it stays, and in between it stretches
//   x, y, z turn it, in degrees: z in the plane of the picture (anticlockwise), y swings its left side towards you, x tips its top towards you. dx, dy, dz move it (dy is up, dz towards you). s makes it bigger, sz deeper
//   There is always one more, `all`: the whole figure, about `at`
// idle: what it does all the time: [how much, seconds, where it begins]. looks: how far it turns to your hand. act: what it does when you wake it: `long` seconds, and for each bone [second, value, second, value…]
// also: whatever else happens in the act, `u` seconds into it, and always: what happens all the time. Both are given the tools in figures.js
// cloth: what blows in the wind, more towards `to` than at `from`. near: what stands out. late: what the dust forms last. fine: where the grains lie closer. painted: where the light in the drawing is ours, and counts in full. dim: how much of a star's light falls on the dust, if not all of it. fade: where it dissolves into dust. flow: water, which way it runs and in how many seconds
const GOLD = [1.5, .98, .50], ICE = [.62, .84, 1.25], WARM = [1.2, .92, .62], WHITE = [1.2, 1.15, 1.05], DOWN = [.42, .52, .78];
const times = (list, k) => list.map((v, i) => i % 2 ? v * k : v), after = (list, s) => list.map((v, i) => i % 2 ? v : v && v + s);   // a movement k times as big, and one that comes s seconds later
const ease = (a, b, x) => { x = Math.min(1, Math.max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x); }, mix = (a, b, t) => a + (b - a) * t, pulse = (u, at, long) => u < at ? 0 : Math.exp(-(u - at) / long);

// The Swan's wings beat about the line from her tail to her beak
const beat = [0, 0, .32, 47, .70, -40, 1.04, 47, 1.42, -38, 1.8, 32, 2.25, -11, 2.9, 0], fold = [0, 0, .34, 0, .52, 24, .74, 2, 1.06, 0, 1.24, 24, 1.46, 2, 1.8, 0, 2.05, 14, 2.6, 0];   // and fold a little on the way back
const flap = (list, side, k) => ({ x: times(list, .68 * side), y: times(list, -.73 * side), z: times(fold, side * k) });
// The Archer's arrow, once it has left the string: from where, and which way
const arrow = { from: null, way: null };
// A way through places on the drawing, [x, y, how far in front], and where it is `k` of the way along
const weave = (way, k, s, out) => { const n = way.length - 1, i = Math.min(n - 1, k * n | 0), t = k * n - i, [a, b, c, d] = [-1, 0, 1, 2].map(j => way[Math.max(0, Math.min(n, i + j))]), at = q => .5 * (2 * b[q] + (c[q] - a[q]) * t + (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q]) * t * t + (3 * b[q] - a[q] - 3 * c[q] + d[q]) * t ** 3); return s.held('all', at(0), at(1), at(2), out); };
// Fine dust off the ends of a wing's feathers, as long as they go fast
const moult = (s, bone, ends, much) => { for (const [x, y] of ends) { const t = s.point(bone, x, y); if (t.speed > 90) s.shower(t, much * Math.min(1, t.speed / 420), { life: 1.5, throw: .16, wide: 13, color: DOWN, drag: 1.5, size: 24, fine: .45 }); } };
// The Lyre's strings: from the bar at the top to the bridge
const strings = [0, 1, 2, 3, 4, 5, 6].map(i => ({ x: 184 + i * 16.6, y: 86, X: 180 + i * 17.2, Y: 330, much: 0, tone: 0 }));
const across = (t, y) => mix(t.x, t.X, (y - t.y) / (t.Y - t.y));   // where a string is, that far down
const pluck = (i, s, how = 1) => { const t = strings[i]; t.much = how; t.tone = 0; s.pluck(i, strings.length); };

export const rigs = {
    Ari: {
        at: [150, 470],
        bones: {
            fore: { at: [150, 300], shape: [[190, 0], [512, 0], [512, 440], [300, 440], [270, 320], [215, 250], [190, 130]], soft: 46, quick: 11 },
            head: { on: 'fore', at: [330, 140], shape: [[262, 60], [310, 20], [512, 0], [512, 200], [380, 190], [345, 165], [312, 120], [268, 118]], soft: 14, quick: 13 },
            legA: { on: 'fore', at: [335, 262], shape: [[318, 250], [352, 238], [362, 430], [310, 430]], soft: 8, quick: 13 },
            legB: { on: 'fore', at: [352, 235], shape: [[348, 212], [364, 228], [425, 380], [425, 400], [372, 400], [350, 300]], soft: 8, quick: 13 },
            hindA: { at: [135, 330], shape: [[92, 350], [150, 330], [150, 390], [170, 512], [92, 512], [66, 400]], soft: 14, quick: 12 },
            hindB: { at: [165, 350], shape: [[142, 356], [185, 352], [260, 450], [260, 475], [205, 475], [140, 400]], soft: 10, quick: 12 },
        },
        late: [[330, 60], [380, 40], [440, 60], [440, 170], [380, 180], [340, 130]], fine: [[345, 50], [435, 50], [435, 172], [375, 172], [340, 120]], painted: [[336, 70], [392, 40], [442, 60], [442, 170], [384, 174], [334, 126]],
        cloth: [{ shape: [[0, 240], [60, 250], [80, 380], [40, 390], [0, 330]], from: [60, 280], to: [30, 380], much: 2.6 }],
        idle: { fore: { s: [.006, 4.1, 0], z: [.5, 8, 0] }, head: { z: [1.6, 5.7, 1], y: [3, 8.3, 0] }, legB: { z: [1, 6.1, 2] } }, looks: { head: { y: 18, z: 8 } },
        act: {
            long: 2.5, all: { dx: [0, 0, .5, -32, .72, -42, .92, 0, 1.15, -9, 1.7, -8, 2.4, 0], z: [0, 0, .5, 9, .72, 11, .92, -5, 1.2, -2, 2.2, 0], dz: [0, 0, .6, -30, .93, 26, 1.4, 6, 2.3, 0] },
            fore: { z: [0, 0, .5, 7, .9, -7, 1.3, -2, 2.2, 0] }, head: { z: [0, 0, .5, -26, .82, -34, .95, -20, 1.2, -30, 2.2, 0], y: [0, 0, .6, 10, 1.4, 6, 2.2, 0] },
            legA: { z: [0, 0, .5, 16, .72, 22, .9, 12, 1.3, 4, 2.1, 0] }, legB: { z: [0, 0, .5, 26, .72, 34, .9, 20, 1.3, 7, 2.1, 0] }, hindA: { z: [0, 0, .5, 10, .9, -14, 1.4, -4, 2.1, 0] }, hindB: { z: [0, 0, .5, 8, .9, -18, 1.4, -5, 2.1, 0] },
        },
        also(u, s) {
            const brow = s.point('head', 440, 70), hoof = s.point('hindA', 150, 480);
            if (u > .55 && u < .95) s.shower(hoof, 500, { life: .8, throw: .1, wide: 40, go: [-60, 30, 0], color: WARM, fall: 40 });
            s.once(u, .93, () => { s.ring(brow.at, 1.1, 520, 430); s.wave(brow.at, .7, 1.1, .9); for (const n of [367, 326, 494, 321]) s.flare(n, 1.3); }); if (u > .92 && u < 1.02) s.shower(brow, 7000, { life: .9, throw: 0, wide: 330, color: GOLD, drag: 2.2 }); if (u > .9) s.lamp(brow.at, 80, ...GOLD.map(c => c * 3 * pulse(u, .93, .22)));
        },
    },
    Tau: {
        bones: {
            hump: { at: [420, 250], shape: [[300, 60], [512, 60], [512, 320], [420, 320], [330, 230]], soft: 40, quick: 8 },
            head: { at: [306, 226], shape: [[-20, 70], [-20, 100], [95, 170], [165, 205], [172, 265], [198, 350], [262, 362], [288, 330], [300, 236], [292, 170], [296, 90], [258, 64], [240, 120], [100, -20], [70, -20]], soft: 24, quick: 9 },
            leg: { at: [368, 270], shape: [[340, 250], [386, 246], [400, 300], [440, 400], [440, 480], [366, 480], [366, 380], [352, 300]], soft: 11, quick: 13 }, hoof: { on: 'leg', at: [390, 392], shape: [[362, 380], [434, 380], [440, 480], [366, 480]], soft: 9, quick: 14 },
            far: { at: [286, 336], shape: [[266, 334], [306, 334], [332, 480], [262, 480]], soft: 8, quick: 12 },
        },
        near: [{ shape: [[90, 170], [170, 150], [290, 160], [292, 330], [200, 352], [170, 270]], up: 6, soft: 14 }], fade: [{ from: [440, 300], to: [512, 360] }],
        late: [[170, 160], [290, 160], [292, 340], [200, 352], [170, 270]], fine: [[172, 160], [285, 160], [285, 345], [200, 348], [172, 262]],
        idle: { hump: { s: [.012, 4.6, 0] }, head: { z: [1.6, 6.3, 0], y: [2.5, 9, 1] } }, looks: { head: { y: 14, z: 6 } },
        act: {
            long: 3.3, head: { z: [0, 0, .45, 9, 1.05, 25, 2.1, 20, 2.6, 6, 3.1, 0], x: [0, 0, 1, 10, 2, 8, 2.8, 0] }, hump: { z: [0, 0, 1, 4, 2.2, 2, 3, 0], dy: [0, 0, 1, -5, 2, 0] },
            leg: { z: [0, 0, .16, -16, .36, 17, .56, -18, .78, 20, 1.05, 0] }, hoof: { z: [0, 0, .16, -24, .36, 14, .56, -26, .78, 16, 1.05, 0] },
        },
        also(u, s) {
            const hoof = s.point('hoof', 412, 455); if (u > .24 && u < .92 && hoof.go.x > 40) s.shower(hoof, 1500, { life: 1.1, throw: .4, wide: 60, go: [60, 70, 0], color: WARM, fall: 130 });
            s.once(u, .98, () => s.flare(874, 2)); s.once(u, 1.05, () => { for (const n of [1070, 1135]) s.flare(n, 1.5); }); const eye = s.point('head', 187, 246); if (u > .9) s.lamp(eye.at, 46, ...[2.6, .9, .25].map(c => c * pulse(u, .95, .5)));
            if (u > 1.06) s.rush(u < 1.95 ? ease(.78, 1.95, u) ** 1.35 * 1.02 : 1.02 + ease(1.75, 3.05, u) * .98);
        },
    },
    Gem: {
        bones: {
            left: { at: [120, 270], shape: [[0, 0], [98, 0], [98, 110], [160, 160], [170, 280], [60, 290], [0, 200]], soft: 16, quick: 8 }, pollux: { on: 'left', at: [80, 128], shape: [[0, 20], [85, 30], [96, 88], [92, 128], [60, 140], [10, 110]], soft: 8, quick: 9 },
            right: { at: [290, 250], shape: [[100, 0], [430, 0], [430, 152], [330, 160], [252, 222], [200, 200], [128, 120]], soft: 14, quick: 8 }, castor: { on: 'right', at: [176, 108], shape: [[92, 0], [178, 0], [192, 50], [190, 104], [160, 98], [112, 70]], soft: 9, quick: 9 },
            arm: { on: 'right', at: [262, 80], shape: [[244, 60], [330, 8], [376, 16], [410, 150], [396, 168], [370, 168], [320, 160], [322, 66], [270, 102]], soft: 8, quick: 9 }, club: { on: 'arm', at: [365, 60], shape: [[352, 44], [380, 40], [408, 150], [400, 184], [380, 188], [364, 170], [346, 110]], soft: 3, quick: 7, bounce: .4 },
            legA: { at: [205, 300], shape: [[182, 296], [234, 288], [306, 440], [306, 500], [262, 480], [206, 360]], soft: 12, quick: 9 },
        },
        late: [[0, 20], [90, 30], [100, 0], [186, 0], [190, 104], [92, 134], [20, 116]], fine: [[10, 30], [180, 0], [186, 100], [92, 130], [20, 116]],
        idle: { left: { s: [.008, 4.4, 0], z: [.7, 7, 0] }, right: { s: [.008, 5.1, 2], z: [.7, 8, 2] }, pollux: { z: [1.6, 6, 0], y: [4, 9, 1] }, castor: { z: [1.6, 6.8, 2], y: [4, 8, 3] }, arm: { z: [1.4, 5.7, 1] }, club: { z: [2, 5.7, 2] } }, looks: { pollux: { y: 14, z: 5 }, castor: { y: 14, z: 5 } },
        act: {
            long: 3.1, pollux: { z: [0, 0, .4, 8, 1.2, -9, 1.36, -4, 2.1, 6, 2.34, -10, 3, 0], y: [0, 0, .4, -14, .9, -26, 1.7, -20, 2.1, 12, 2.9, 0] }, castor: { z: [0, 0, .5, -4, 1.18, 6, 1.32, 17, 1.9, 5, 2.9, 0], y: [0, 0, .6, 20, 1.1, -14, 1.8, 22, 2.9, 0] },
            left: { z: [0, 0, .4, 3, 1.2, -4, 2.28, 2, 2.42, 6, 3, 0], s: [0, 0, 2.28, 0, 2.42, .03, 3, 0] }, right: { z: [0, 0, 1.2, 0, 1.34, -4, 2.8, 0], s: [0, 0, 1.2, 0, 1.36, .03, 2.4, 0] },
        },
        // Pollux shares his endless life with his brother: a spark of it goes round them both, behind the one and in front of the other
        also(u, s) {
            const there = [[54, 85, 12], [84, 120, 44], [128, 206, 34], [188, 236, -26], [286, 200, -20], [314, 126, 26], [240, 74, 52], [176, 52, 40], [134, 24, 12]], back = [[134, 24, 12], [172, 74, 46], [168, 160, 44], [128, 214, -20], [52, 226, -22], [14, 160, 24], [22, 96, 40], [54, 85, 12]];
            const c = s.point('castor', 134, 23), p = s.point('pollux', 55, 84), run = (way, k, dim) => {
                const seen = q => ease(-9, 5, weave(way, q, s, s.spare[0]).z), at = seen(k) * dim; weave(way, k, s, s.spot.at); const t = s.move(s.spot); s.glint(t.at, 1.25 * at, 1.3 * at, 1 * at, .62 * at, 1.5 * at); s.shower(t, 2600 * at, { life: .95, throw: .07, wide: 17, color: GOLD, size: 3, drag: 1.5, fine: .6 }); s.lamp(t.at, 78, 3.8 * at, 2.5 * at, 1.15 * at);
                for (let i = 0; i < 12; i++) { const a = k - .26 * (12 - i) / 12, b = k - .26 * (11 - i) / 12; if (a <= 0) continue; const l = seen(b) * dim * ((i + 1) / 12) ** 1.6 * 2.1; s.streak(weave(way, a, s, s.spare[1]), weave(way, b, s, s.spare[2]), 1.3 * l, .92 * l, .5 * l, .45 + .035 * i, .9); }
            };
            s.once(u, .1, () => s.flare(1720, 1.8)); s.once(u, 1.24, () => { s.flare(1667, 3); s.ring(c.at, 1, 330, 420); }); s.once(u, 2.3, () => { s.flare(1720, 3.4); s.flare(1667, 1.6); s.ring(p.at, 1, 330, 440); });
            for (const [at, t] of [[1.24, c], [2.3, p]]) if (u > at && u < at + .09) s.shower(t, 5200, { life: 1.1, throw: 0, wide: 170, color: GOLD, drag: 2.1, size: 6 });
            if (u > .3 && u < 1.25) run(there, ease(.3, 1.24, u) * .5 + .5 * (u - .3) / .94, ease(.3, .42, u)); else if (u > 1.42 && u < 2.31) run(back, ease(1.42, 2.3, u) * .5 + .5 * (u - 1.42) / .88, ease(1.42, 1.54, u)); else { const k = pulse(u, 1.24, .16) * (u < 1.42) + pulse(u, 2.3, .28); s.lamp(u < 1.42 ? c.at : p.at, 90, 4 * k, 2.8 * k, 1.4 * k); }
        },
    },
    Cnc: {
        bones: {
            clawA: { at: [298, 150], shape: [[170, 0], [345, 0], [345, 96], [316, 165], [270, 160], [276, 100], [190, 90]], soft: 9, quick: 12 }, pinA: { on: 'clawA', at: [281, 20], shape: [[230, -10], [286, -10], [286, 10], [281, 16], [271, 31], [264, 44], [243, 45], [225, 47], [214, 53], [203, 66], [196, 88], [170, 90], [170, 20]], soft: .7, quick: 24, bounce: .5 },
            clawB: { at: [150, 310], shape: [[0, 150], [100, 150], [100, 270], [150, 288], [158, 330], [100, 352], [0, 340]], soft: 9, quick: 12 }, pinB: { on: 'clawB', at: [22, 274], shape: [[-20, 150], [96, 150], [96, 175], [79, 184], [62, 204], [57, 215], [51, 237], [47, 256], [41, 272], [31, 277], [12, 275], [-20, 275]], soft: .7, quick: 24, bounce: .5 },
            l1: { at: [318, 190], shape: [[312, 170], [345, 50], [386, 60], [372, 130], [326, 196]], soft: 8, quick: 13 }, l2: { at: [340, 200], shape: [[336, 206], [360, 130], [470, 140], [470, 200], [400, 170], [350, 212]], soft: 8, quick: 13 },
            l3: { at: [345, 235], shape: [[340, 250], [380, 176], [470, 196], [470, 250], [400, 210], [356, 256]], soft: 8, quick: 13 }, l4: { at: [350, 290], shape: [[342, 300], [372, 224], [410, 224], [410, 306], [350, 330]], soft: 8, quick: 13 },
            b1: { at: [180, 338], shape: [[0, 340], [178, 322], [178, 356], [100, 388], [0, 380]], soft: 7, quick: 13 }, b2: { at: [190, 360], shape: [[120, 380], [196, 352], [204, 372], [160, 440], [206, 512], [120, 480]], soft: 7, quick: 13 },
            b3: { at: [240, 366], shape: [[186, 420], [228, 360], [252, 362], [230, 440], [284, 470], [284, 496], [186, 480]], soft: 7, quick: 13 }, b4: { at: [310, 356], shape: [[238, 400], [290, 356], [360, 310], [380, 320], [330, 400], [316, 430], [238, 430]], soft: 7, quick: 13 },
        },
        late: [[140, 170], [250, 170], [250, 270], [140, 270]], fine: [[150, 165], [235, 165], [235, 275], [150, 275]],
        idle: Object.fromEntries([['clawA', { z: [3, 5.1, 0] }], ['clawB', { z: [3, 5.9, 2] }], ['pinA', { z: [2, 3.7, 1] }], ['pinB', { z: [2, 4.3, 3] }], ...['l1', 'l2', 'l3', 'l4', 'b1', 'b2', 'b3', 'b4'].map((n, i) => [n, { z: [1.8, 3.1 + i * .37, i * 1.7] }])]),
        looks: { clawA: { z: 7 }, clawB: { z: 7 } },
        act: {
            long: 3, all: { dx: [0, 0, 1.36, 0, 1.44, -6, 1.78, 40, 2.06, 38, 2.46, -20, 2.9, 0], z: [0, 0, 1.4, 0, 1.66, -7, 2.2, 7, 2.8, 0], dy: [0, 0, .3, 6, .5, -6, .85, 4, 1.02, -5, 1.4, 0, 1.52, 5, 1.68, -2, 1.84, 5, 2, -2, 2.16, 5, 2.32, -2, 2.6, 0] },
            clawA: { z: [0, 0, .32, 22, .5, -12, .8, 10, 1.3, 0] }, pinA: { z: [0, 0, .34, -40, .46, 4, .72, 0] }, clawB: { z: [0, 0, .5, -4, .84, -25, 1.02, 13, 1.4, -5, 1.9, 0] }, pinB: { z: [0, 0, .5, 0, .86, 40, .97, -4, 1.3, 0] },
            ...Object.fromEntries(['l1', 'l2', 'l3', 'l4', 'b1', 'b2', 'b3', 'b4'].map((n, i) => { const k = i % 2 ? 1 : -1; return [n, { z: [0, 0, 1.4, 0, 1.52, 15 * k, 1.68, -15 * k, 1.84, 14 * k, 2, -12 * k, 2.16, 13 * k, 2.32, -12 * k, 2.48, 9 * k, 2.8, 0] }]; })),
        },
        also(u, s) {
            const a = s.point('clawA', 202, 68), b = s.point('clawB', 84, 180); for (const [at, t] of [[.46, a], [.97, b]]) { s.once(u, at, () => s.ring(t.at, 1, 460, 380)); s.once(u, at + .001, () => t === a ? s.flare(5045, 1.8) : s.flare(2016, 1.8)); if (u > at && u < at + .09) s.shower(t, 9500, { life: .95, throw: .1, wide: 300, color: GOLD, drag: 2, size: 5 }); if (u > at && u < at + .5) { const k = pulse(u, at, .13); s.glint(t.at, 1.2 * k, 1.35 * k, 1.05 * k, .7 * k, 2.6 * k); s.lamp(t.at, 96, 4.6 * k, 3 * k, 1.5 * k); } }
            // The dust his feet throw up
            if (u > 1.5 && u < 2.5) for (const [bone, x, y] of [['b1', 30, 352], ['b3', 262, 480], ['l3', 452, 232]]) { const t = s.point(bone, x, y); if (t.speed > 60) s.shower(t, 420, { life: .9, throw: .12, wide: 34, color: WARM, drag: 1.6, fall: 60, size: 10, fine: .7 }); }
        },
    },
    Leo: {
        bones: {
            fore: { at: [196, 286], shape: [[222, 0], [512, 0], [512, 290], [330, 290], [268, 262], [236, 214], [222, 150]], soft: 40, quick: 10 },
            mane: { on: 'fore', at: [312, 90], shape: [[222, 60], [262, 20], [290, 2], [330, 40], [322, 104], [396, 118], [396, 176], [352, 196], [290, 184], [244, 158], [222, 118]], soft: 20, quick: 6.5, bounce: .34 },
            head: { on: 'fore', at: [306, 108], shape: [[268, -10], [400, -10], [400, 118], [330, 108], [302, 88], [292, 52], [268, 40]], soft: 10, quick: 13 }, jaw: { on: 'head', at: [330, 84], shape: [[326, 92], [348, 82], [364, 82], [392, 78], [400, 120], [350, 116], [324, 104]], soft: 5, quick: 22, bounce: .5 },
            paw: { on: 'fore', at: [392, 184], shape: [[388, 162], [430, 146], [462, 88], [512, 88], [512, 180], [430, 204], [396, 208]], soft: 10, quick: 12 }, arm: { on: 'fore', at: [352, 234], shape: [[352, 208], [396, 206], [430, 216], [512, 194], [512, 256], [420, 272], [352, 266]], soft: 13, quick: 12 },
            tail: { at: [134, 296], shape: [[-20, 300], [60, 300], [104, 280], [138, 284], [128, 332], [112, 385], [96, 440], [60, 480], [-20, 480]], soft: 9, quick: 5, bounce: .3 }, tuft: { on: 'tail', at: [68, 414], shape: [[-20, 300], [50, 330], [70, 390], [76, 480], [-20, 480]], soft: 16, quick: 5, bounce: .25 },
            hind: { at: [190, 330], shape: [[156, 330], [250, 300], [340, 340], [340, 440], [140, 440], [140, 360]], soft: 20, quick: 12 },
        },
        late: [[318, 0], [400, 0], [400, 116], [318, 108]], fine: [[312, 10], [394, 10], [394, 112], [312, 104]],
        cloth: [{ shape: [[216, 40], [262, 14], [312, 60], [312, 110], [280, 150], [244, 160], [216, 120]], from: [318, 84], to: [228, 104], much: 5 }, { shape: [[292, 100], [396, 104], [396, 184], [340, 196], [292, 180]], from: [330, 104], to: [352, 190], much: 4 }],
        idle: { fore: { s: [.007, 4.2, 0], z: [.5, 8.4, 0] }, head: { z: [1.4, 6, 1], y: [2.5, 9, 0] }, jaw: { z: [-1.6, 4.2, 0] }, paw: { z: [2, 5, 1] }, tail: { z: [5, 4.7, 0] }, tuft: { z: [9, 4.7, 5.4] } }, looks: { head: { y: 18, z: 7 }, fore: { y: 4 } },
        act: {
            long: 3.2, all: { dz: [0, 0, .7, -30, 1.02, 46, 1.9, 38, 2.9, 0], dx: [0, 0, .7, -4, 1.02, -22, 1.9, -20, 2.9, 0] },
            fore: { z: [0, 0, .7, -8, 1, 6, 1.9, 4, 2.9, 0], dx: [0, 0, .7, -10, 1, 8, 2.8, 0], s: [0, 0, .7, .035, 1.05, -.01, 2.6, 0] }, mane: { z: [0, 0, .7, -13, 1.03, 10, 1.9, 7, 2.8, 0], s: [0, 0, .75, -.03, 1.06, .13, 1.9, .10, 2.8, 0] },
            head: { z: [0, 0, .7, -19, 1, 13, 1.9, 9, 2.8, 0], y: [0, 0, .7, 6, 1.02, -24, 1.95, -20, 2.9, 0], x: [0, 0, .7, 8, 1.02, -8, 2, -5, 2.8, 0] }, jaw: { z: [0, 0, .7, 9, .98, -33, 1.85, -27, 2.2, 0] },
            paw: { z: [0, 0, .7, -10, 1, 20, 1.6, 12, 2.6, 0] }, arm: { z: [0, 0, .7, 6, 1, -9, 2.4, 0] }, tail: { z: [0, 0, .6, 12, 1.05, -20, 1.6, 12, 2.2, -8, 3, 0] },
        },
        also(u, s) {
            const mouth = s.point('jaw', 356, 78), roar = ease(.86, 1.02, u) * (1 - ease(1.75, 2.1, u)); if (roar > .02) { s.wind(-1.9 * roar, .5 * roar, -.4 * roar); s.lamp(mouth.at, 42, 3.4 * roar, 1.75 * roar, .6 * roar); s.shower(mouth, 3000 * roar, { life: 1, throw: 0, wide: 105, go: [230, 30, 80], color: [.95, .66, .40], drag: 1.9, size: 17, fine: .5 }); const b = s.bone('jaw'); b.now[2] += Math.sin(u * 62) * 1.5 * roar; }
            s.once(u, .98, () => { s.ring(mouth.at, 1.25, 480, 470); s.wave(mouth.at, 1, .95, 1.5); s.flare(2244, 1.6); }); s.once(u, 1.24, () => s.ring(mouth.at, .95, 480, 470)); s.once(u, 1.5, () => s.ring(mouth.at, .7, 480, 470));
        },
    },
    Vir: {
        bones: {
            chest: { at: [320, 240], shape: [[240, 0], [512, 0], [512, 330], [420, 330], [390, 220], [300, 220], [150, 300], [140, 250]], soft: 26, quick: 7 },
            head: { on: 'chest', at: [404, 108], shape: [[380, 0], [490, 0], [490, 130], [440, 130], [400, 100], [380, 80]], soft: 11, quick: 8 },
            arm: { on: 'chest', at: [424, 140], shape: [[404, 130], [446, 130], [446, 190], [404, 250], [386, 340], [376, 440], [310, 440], [330, 320], [362, 300], [372, 226], [398, 180]], soft: 11, quick: 9 }, wheat: { on: 'arm', at: [360, 322], shape: [[334, 322], [376, 322], [380, 450], [306, 450]], soft: 9, quick: 6, bounce: .22 },
            palm: { on: 'chest', at: [300, 168], shape: [[140, 280], [170, 200], [250, 150], [330, -20], [390, -20], [330, 90], [290, 180], [210, 260]], soft: 12, quick: 8 },
        },
        late: [[384, 0], [480, 0], [480, 110], [440, 124], [386, 96]], fine: [[386, 14], [462, 14], [462, 100], [390, 100]],
        cloth: [{ shape: [[420, 90], [480, 60], [480, 150], [430, 150]], from: [440, 80], to: [470, 140], much: 3.4 }, { shape: [[160, 330], [300, 250], [330, 300], [260, 470], [200, 440], [150, 380]], from: [280, 280], to: [210, 450], much: 2.6 }, { shape: [[160, 280], [240, 160], [320, -10], [380, -10], [300, 130], [200, 260]], from: [220, 200], to: [340, 20], much: 3 }],
        idle: { chest: { s: [.008, 4.7, 0], z: [.5, 9, 0] }, head: { z: [1.5, 7, 0], y: [4, 10, 1] }, arm: { z: [1.3, 5.9, 1] }, wheat: { z: [3, 4.1, 0] }, palm: { z: [1.5, 6.7, 2] } }, looks: { head: { y: 16, z: 6 } },
        act: {
            long: 3.5, chest: { z: [0, 0, .5, -4, .95, 5, 1.7, 1, 3, 0], y: [0, 0, .5, 9, 1, -9, 2.4, 0] }, head: { z: [0, 0, .5, 4, 1, 9, 2.4, 6, 3.2, 0], y: [0, 0, .5, 4, 1, 17, 2.4, 12, 3.2, 0], x: [0, 0, .9, 5, 2.4, 6, 3.2, 0] },
            arm: { z: [0, 0, .5, -13, .62, -14, .98, 50, 1.25, 44, 1.55, 6, 1.68, 4, 2, 34, 2.3, 28, 3.3, 0] }, wheat: { z: [0, 0, .5, -14, .8, -26, 1.02, 30, 1.3, 10, 1.6, -18, 2, 20, 2.4, 0] }, palm: { z: [0, 0, .7, -8, 2.4, -5, 3.3, 0], y: [0, 0, 1, 8, 2.6, 0] },
        },
        // The grain she sows stays in the sky for a moment, as stars
        also(u, s) {
            const ear = s.point('wheat', 338, 396), top = s.point('wheat', 344, 356), fast = Math.min(1, ear.speed / 420), on = Math.max(ease(.6, .72, u) * (1 - ease(1.02, 1.2, u)), .5 * ease(1.68, 1.78, u) * (1 - ease(2.02, 2.2, u))); if (on > .02) for (const t of [ear, top]) s.shower(t, 2700 * on * fast, { life: 2.3, throw: .62, wide: 40, go: [0, -10, 10], color: GOLD, drag: 1.5, fall: 52, size: 15, fine: .8 });
            s.once(u, .66, () => s.flare(2856, 3)); s.once(u, 1.72, () => s.flare(2856, 1.6)); s.once(u, 1.04, () => s.ring(ear.at, .6, 300, 300)); s.lamp(ear.at, 88, ...[3, 2.2, 1.3].map(c => c * ease(.2, .6, u) * (1 - ease(2.1, 3.2, u))));
        },
    },
    Lib: {
        bones: {
            beam: { at: [300, 150], shape: [[50, 20], [120, 30], [210, 74], [278, 112], [278, 150], [320, 150], [330, 146], [400, 158], [490, 200], [520, 380], [512, 440], [420, 440], [366, 402], [338, 366], [330, 345], [420, 240], [330, 186], [270, 168], [200, 112], [200, 345], [-10, 345], [-10, 250]], soft: 6, quick: 5, bounce: .3 },
            left: { on: 'beam', at: [93, 70], shape: [[-10, 240], [84, 76], [102, 76], [200, 280], [200, 345], [-10, 345]], soft: 6, quick: 6, bounce: .2 }, right: { on: 'beam', at: [445, 230], shape: [[330, 345], [436, 236], [456, 236], [520, 380], [512, 440], [420, 440], [366, 402], [338, 366]], soft: 6, quick: 6, bounce: .2 },
        },
        idle: { beam: { z: [1.6, 5.7, 0] }, left: { z: [-1.6, 5.7, 0] }, right: { z: [-1.6, 5.7, 0] } }, looks: {},
        act: {
            long: 3.6, beam: { z: [0, 0, .5, 0, .95, 26, 1.35, 24, 1.8, -13, 2.3, 9, 2.8, -4, 3.4, 0] }, left: { z: [0, 0, .5, 0, .95, -26, 1.35, -24, 1.8, 13, 2.3, -9, 2.8, 4, 3.4, 0] }, right: { z: [0, 0, .5, 0, .95, -26, 1.35, -24, 1.8, 13, 2.3, -9, 2.8, 4, 3.4, 0] },
        },
        // A star falls into one pan, then one into the other
        also(u, s) {
            for (const [bone, x, y, at, n] of [['left', 98, 268, .46, 3269], ['right', 424, 356, 1.38, 3276]]) {
                const pan = s.point(bone, x, y), k = (u - at + .42) / .42; if (k > 0 && k < 1) { s.spot.at.copy(pan.at); s.spot.at.y += 230 * (1 - k * k); s.spot.at.x += 30 * (1 - k); const t = s.move(s.spot); s.glint(t.at, .95, 1.1, .95, .7, .3); s.shower(t, 900, { life: .6, throw: .05, wide: 16, color: WHITE, drag: 2, size: 2 }); s.lamp(t.at, 40, 2, 1.6, 1.1); }
                else if (k >= 1 && k < 6) { const b = 1 - ease(3.6, 6, k); s.glint(pan.at, .9 * b, 1.1 * b, .95 * b, .7 * b, .8 * pulse(k, 1, .5)); s.lamp(pan.at, 52, 2.2 * b, 1.7 * b, 1.1 * b); }
                s.once(u, at, () => { s.ring(pan.at, .8, 380, 330); s.flare(n, 1.5); }); if (u > at && u < at + .09) s.shower(pan, 3600, { life: .9, throw: 0, wide: 150, go: [0, 70, 0], color: GOLD, fall: 210, size: 14 });
            }
        },
    },
    Sco: {
        bones: {
            t1: { at: [226, 370], shape: [[176, 366], [264, 366], [264, 512], [-20, 512], [-20, 338], [95, 343], [104, 452], [176, 440]], soft: 9, quick: 13, bounce: .5 }, t2: { on: 't1', at: [214, 424], shape: [[170, 418], [250, 418], [250, 512], [-20, 512], [-20, 338], [95, 343], [104, 452], [170, 440]], soft: 8, quick: 14, bounce: .5 },
            t3: { on: 't2', at: [190, 470], shape: [[193, 436], [193, 512], [-20, 512], [-20, 338], [95, 343], [104, 452]], soft: 8, quick: 15, bounce: .5 }, t4: { on: 't3', at: [138, 482], shape: [[137, 450], [137, 512], [-20, 512], [-20, 338], [95, 343], [104, 452]], soft: 7, quick: 16, bounce: .5 },
            t5: { on: 't4', at: [62, 470], shape: [[66, 456], [66, 512], [-20, 512], [-20, 338], [95, 343], [104, 452]], soft: 7, quick: 18, bounce: .5 }, sting: { on: 't5', at: [44, 372], shape: [[30, 338], [95, 343], [110, 460], [60, 446], [52, 390]], soft: 6, quick: 22, bounce: .45 },
            clawA: { at: [270, 118], shape: [[232, 130], [240, 40], [300, 20], [330, -10], [440, -10], [440, 92], [320, 80], [262, 104], [290, 130]], soft: 9, quick: 11 }, pinA: { on: 'clawA', at: [326, 40], shape: [[318, 34], [340, -10], [440, -10], [420, 34], [370, 26], [330, 42]], soft: 6, quick: 24, bounce: .5 },
            clawB: { at: [356, 148], shape: [[352, 132], [400, 128], [430, 100], [420, 0], [512, 0], [512, 170], [460, 190], [380, 186], [352, 164]], soft: 9, quick: 11 }, pinB: { on: 'clawB', at: [452, 130], shape: [[466, 40], [512, 30], [512, 170], [456, 166], [462, 100]], soft: 6, quick: 24, bounce: .5 },
        },
        near: [{ shape: [[-20, 330], [110, 330], [110, 440], [260, 372], [260, 512], [-20, 512]], up: 9, soft: 16 }], late: [[240, 110], [350, 110], [350, 190], [240, 190]],
        idle: { t1: { z: [1.2, 4.9, 0] }, t2: { z: [1.4, 4.9, .6] }, t3: { z: [1.6, 4.9, 1.2] }, t4: { z: [1.8, 4.9, 1.8] }, t5: { z: [2, 4.9, 2.4] }, sting: { z: [3, 4.9, 3] }, clawA: { z: [2.2, 5.6, 0] }, clawB: { z: [2.2, 6.1, 2] }, pinA: { z: [2.5, 3.3, 0] }, pinB: { z: [2.5, 3.9, 1] } }, looks: { clawA: { z: 6 }, clawB: { z: 6 } },
        act: {
            long: 3, clawA: { z: [0, 0, .28, 11, .46, -6, 1, 0] }, pinA: { z: [0, 0, .28, 18, .4, -12, .7, 0] }, clawB: { z: [0, 0, .45, 0, .66, -12, .84, 6, 1.3, 0] }, pinB: { z: [0, 0, .45, 0, .66, -16, .78, 12, 1.1, 0] },
            ...Object.fromEntries(['t1', 't2', 't3', 't4', 't5'].map((n, i) => [n, { z: [0, 0, .8 + i * .02, 7 - i, 1.08 + i * .012, -27 - i * 1.5, 1.4, -22, 2.9, 0], x: [0, 0, .8, 0, 1.06, 7, 1.5, 5, 2.6, 0] }])), sting: { z: [0, 0, .85, 22, 1.12, -38, 1.45, -20, 2.7, 0] },
        },
        also(u, s) {
            const sting = s.point('sting', 94, 440), heart = s.point('all', 327, 152); s.once(u, 1.1, () => { s.ring(sting.at, 1.2, 460, 420); s.flare(3712, 2); }); if (u > 1.0 && u < 1.16) s.shower(sting, 6000, { life: .9, throw: .25, wide: 230, color: [1.5, .72, .34], drag: 1.6 }); if (u > .9 && u < 1.1) s.shower(sting, 1600, { life: .6, throw: .3, wide: 40, color: WARM });
            for (const at of [.1, .75, 1.14, 1.5, 1.95]) s.once(u, at, () => s.flare(3489, at === 1.14 ? 2.6 : 1.3)); const b = [.1, .75, 1.14, 1.5, 1.95].reduce((m, at) => Math.max(m, pulse(u, at, .26) * (at === 1.14 ? 1.7 : 1)), 0); s.lamp(heart.at, 78, 2.9 * b, .72 * b, .24 * b);
        },
    },
    Sgr: {
        bones: {
            chest: { at: [272, 236], shape: [[0, 60], [240, 60], [262, 70], [420, -10], [512, -10], [512, 340], [390, 340], [330, 220], [240, 226], [200, 200], [0, 130]], soft: 18, quick: 9 },
            head: { on: 'chest', at: [296, 146], shape: [[250, 80], [345, 80], [345, 150], [300, 158], [250, 146]], soft: 9, quick: 9 },
            bow: { on: 'chest', at: [452, 164], shape: [[360, -10], [400, -10], [490, 130], [490, 190], [430, 340], [396, 340], [410, 250], [436, 180], [436, 130], [404, 90], [362, 40]], soft: 6, quick: 16, bounce: .3 },
            pull: { on: 'chest', at: [330, 166], shape: [[300, 150], [350, 60], [374, 20], [374, 34], [346, 130], [346, 200], [404, 296], [404, 316], [330, 200], [300, 182]], soft: 6, quick: 26, bounce: .22 },
            barb: { on: 'pull', at: [494, 162], shape: [[477, 146], [512, 140], [512, 184], [477, 178]], soft: .5, quick: 30, bounce: 1 },
            tail: { at: [70, 276], shape: [[-10, 380], [20, 300], [62, 262], [84, 290], [60, 380]], soft: 9, quick: 5, bounce: .3 }, leg: { at: [118, 380], shape: [[80, 380], [140, 370], [150, 470], [90, 470]], soft: 12, quick: 9 },
        },
        near: [{ shape: [[300, 140], [512, 130], [512, 195], [300, 190]], up: 7, soft: 10 }], late: [[256, 84], [340, 84], [340, 156], [256, 156]], fine: [[280, 88], [338, 88], [338, 156], [280, 156]], painted: [[284, 100], [312, 98], [332, 108], [331, 146], [304, 160], [286, 154]],
        cloth: [{ shape: [[0, 70], [250, 70], [250, 180], [200, 210], [0, 130]], from: [248, 150], to: [20, 110], much: 5 }, { shape: [[0, 280], [84, 270], [70, 390], [0, 390]], from: [70, 280], to: [20, 370], much: 3 }],
        idle: { chest: { s: [.007, 4.3, 0], z: [.5, 8, 0] }, head: { z: [1, 7, 1], y: [2, 9, 0] }, tail: { z: [5, 4.9, 0] }, leg: { z: [3, 6.1, 0] }, bow: { z: [.6, 5, 0] } }, looks: { head: { y: 10, z: 4 }, chest: { z: 3 } },
        act: {
            long: 3.5, all: { dz: [0, 0, .85, -150, 1.05, -160, 1.25, -140, 2.3, -30, 3.2, 0], dx: [0, 0, .85, -10, 1.05, -12, 1.16, -26, 2.2, -8, 3.2, 0], z: [0, 0, .85, 7, 1.05, 8, 1.2, 4, 2.4, 0] },
            chest: { z: [0, 0, .85, 12, 1.05, 13, 1.16, 6, 1.9, 3, 2.9, 0], y: [0, 0, .9, 7, 1.1, 7, 1.3, -4, 2.4, 0] }, head: { z: [0, 0, .7, 4, 1.1, 5, 2.2, 0] },
            pull: { dx: [0, 0, .85, -25, 1.05, -27, 1.14, -36, 1.7, -8, 2.3, 26, 2.45, 26, 3, 0] }, bow: { z: [0, 0, 1.05, 0, 1.16, -10, 1.6, 0], s: [0, 0, .85, -.05, 1.05, -.055, 1.09, .04, 1.5, 0] }, barb: { s: [0, 0, 1.05, 0, 1.07, -1, 2.45, -1, 2.75, 0] }, tail: { z: [0, 0, .85, -9, 1.1, -10, 1.3, 14, 2.2, -6, 3.2, 0] }, leg: { z: [0, 0, .85, 7, 1.1, 8, 1.25, -8, 2.2, 0] },
        },
        // The string and the arrow are light. He lets go: it hums, and he reaches for it again
        always(time, s, clock) {
            const on = ease(1.2, 2.2, clock), u = s.act, k = u === null ? 0 : u - 1.05, free = k <= 0 ? 0 : 1 - ease(1.24, 1.42, k), hum = k > 0 ? 11 * Math.exp(-k * 3.4) * Math.sin(k * 74) : 0, tense = u === null || k > 0 ? 0 : ease(.2, 1, u); if (on <= 0) return;
            const top = s.held('bow', 370.6, 23.5, 5, s.spare[0]), low = s.held('bow', 405, 300, 5, s.spare[1]), hand = s.held('pull', 333, 165.5, 7, s.spare[2]), mx = (top.x + low.x) / 2, my = (top.y + low.y) / 2, N = 12, b = on * (.5 + .5 * tense + .9 * Math.exp(-Math.abs(k) * 4) * (k > 0)); hand.x += (mx - hand.x) * free; hand.y += (my - hand.y) * free;
            let x = top.x, y = top.y, z = top.z; for (let i = 1; i <= N; i++) { const t = i / N, v = 1 - Math.abs(2 * t - 1), p = s.spare[3].set(x, y, z); x = top.x + (low.x - top.x) * t + (hand.x - mx) * v + hum * Math.sin(t * Math.PI); y = top.y + (low.y - top.y) * t + (hand.y - my) * v; z = top.z + (low.z - top.z) * t + (hand.z - (top.z + low.z) / 2) * v; s.streak(p, s.spare[4].set(x, y, z), .92 * b, .95 * b, 1.05 * b, .6, .999); }
            const armed = on * (k <= 0 ? 1 : ease(1.5, 1.85, k)); if (armed > .01) { const tip = s.held('barb', 500, 164, 9, s.spare[3]), l = armed * (.62 + 1.3 * tense); s.streak(hand, tip, l, 1.02 * l, 1.2 * l, .62 + .3 * tense, .6); }
        },
        // Out over the sky it is a shooting star, and where it strikes the sky trembles
        also(u, s) {
            const tip = s.point('barb', 503, 164, 9), nock = s.point('pull', 336, 165, 9); if (u < 1.05) { const k = ease(.2, 1, u); s.glint(tip.at, 1.15 * k, k, 1.05 * k, 1.2 * k, .5 * k); s.lamp(tip.at, 80, 2.1 * k, 2.3 * k, 2.8 * k); (arrow.from ??= tip.at.clone()).copy(tip.at); (arrow.way ??= tip.at.clone()).copy(tip.at).sub(nock.at).normalize(); }
            s.once(u, 1.05, () => { s.ring(nock.at, 1.1, 560, 440); s.flare(3813, 2.6); s.flare(3889, 1.8); s.flare(3871, 1.6); });
            const k = u - 1.05; if (k > 0 && k < 2 && arrow.way) {
                const { from, way } = arrow, far = (x, out) => out.set(from.x + way.x * x, from.y + way.y * x - 26 * (x / 400) ** 2, from.z + way.z * x - .34 * x), head = 1500 * k * (1 - .3 * Math.min(1, k)), fade = 1 - ease(.35, 1.5, k); if (k < .5) { far(head, s.spot.at); const t = s.move(s.spot); s.glint(t.at, 1.4, 1.1, 1.15, 1.3, 3.4); s.shower(t, 9000, { life: 1.5, throw: .05, wide: 30, color: ICE, drag: 1.4, fall: 26, size: 5, fine: .7 }); s.lamp(t.at, 120, 4.2, 4.6, 5.6); }
                const long = Math.min(head, 900); for (let i = 0; i < 18; i++) { const b = fade * ((i + 1) / 18) ** .7 * (.7 + 1.9 * Math.exp(-k * 5)); s.streak(far(long * i / 18, s.spare[0]), far(long * (i + 1) / 18, s.spare[1]), 1.25 * b, 1.35 * b, 1.65 * b, .5 + .7 * Math.exp(-k * 3), .97); }
            }
            s.once(u, 1.5, () => { if (arrow.way) s.wave(s.spare[0].copy(arrow.from).addScaledVector(arrow.way, 1200), .8, 1.15, 1); });
        },
    },
    Cap: {
        at: [250, 300],
        bones: {
            fore: { at: [236, 330], shape: [[250, 0], [512, 0], [512, 480], [350, 480], [300, 392], [250, 330], [232, 240]], soft: 40, quick: 9 }, head: { on: 'fore', at: [420, 140], shape: [[360, -10], [512, -10], [512, 230], [448, 214], [414, 170], [396, 112]], soft: 13, quick: 9 },
            legA: { on: 'fore', at: [356, 336], shape: [[336, 300], [470, 300], [470, 372], [330, 402]], soft: 11, quick: 11 }, legB: { on: 'fore', at: [446, 366], shape: [[434, 366], [474, 350], [480, 470], [430, 470]], soft: 8, quick: 12 },
            tail: { at: [86, 366], shape: [[-10, 270], [84, 300], [92, 370], [88, 430], [60, 470], [-10, 470]], soft: 9, quick: 9, bounce: .35 }, curl: { at: [176, 440], shape: [[170, 384], [290, 370], [290, 500], [176, 500]], soft: 12, quick: 7, bounce: .35 }, fin: { at: [140, 262], shape: [[50, 230], [146, 238], [130, 274], [60, 296]], soft: 7, quick: 9 },
        },
        late: [[414, 60], [512, 80], [512, 220], [430, 190]], fine: [[414, 70], [512, 90], [512, 215], [425, 180]],
        cloth: [{ shape: [[-10, 270], [84, 300], [88, 430], [-10, 470]], from: [86, 366], to: [10, 370], much: 3.6 }, { shape: [[440, 160], [512, 160], [512, 230], [440, 210]], from: [460, 160], to: [490, 215], much: 2.4 }],
        idle: { fore: { s: [.007, 4.6, 0], z: [1.1, 6.2, 0] }, head: { z: [1.5, 6.2, .8], y: [2.5, 9, 0] }, tail: { z: [4, 3.9, 0], y: [8, 3.9, 1] }, curl: { z: [2.5, 5.1, 0] }, legA: { z: [2.5, 3.7, 0] }, legB: { z: [2.5, 3.7, 2] }, fin: { z: [3, 3.3, 0] } }, looks: { head: { y: 14, z: 6 } },
        act: {
            long: 3.4, all: { z: [0, 0, .55, 15, 1.15, -52, 1.75, -62, 2.4, 8, 3.2, 0], dy: [0, 0, .5, 24, 1.15, -12, 1.7, -30, 2.35, 16, 3.1, 0], dx: [0, 0, .5, -18, 1.2, 10, 2.4, 0], dz: [0, 0, 1.2, -110, 1.7, -150, 2.5, 0] },
            fore: { z: [0, 0, .5, 9, 1, -14, 1.7, -8, 2.4, 7, 3.1, 0] }, head: { z: [0, 0, .5, 9, .95, -18, 1.8, 4, 2.5, 0] }, legA: { z: [0, 0, .5, 12, 1, -22, 1.8, -8, 2.5, 0] }, legB: { z: [0, 0, .5, 14, 1, -34, 1.8, -10, 2.5, 0] },
            tail: { z: [0, 0, .7, -10, 1.15, 22, 1.42, -24, 1.7, 20, 1.95, -10, 2.6, 0] }, curl: { z: [0, 0, 1, 14, 1.8, -8, 2.6, 0] },
        },
        also(u, s) {
            const nose = s.point('fore', 460, 440), fluke = s.point('tail', 20, 400); if (u > .98 && u < 1.14) s.shower(nose, 4600, { life: 1.3, throw: 0, wide: 130, go: [10, 190, 20], color: ICE, fall: 330, drag: .4, size: 44 }); if (u > 1.4 && u < 1.72) s.shower(fluke, 1500, { life: 1.2, throw: .5, wide: 70, go: [0, 120, 0], color: ICE, fall: 300, drag: .4, size: 26 });
            s.once(u, 1.02, () => { s.ring(nose.at, 1, 330, 420); s.flare(4449, 1.4); }); s.once(u, 1.5, () => { s.flare(4630, 2); s.flare(4599, 1.5); }); if (u > 2.1 && u < 2.3) s.shower(s.point('fore', 400, 420), 2200, { life: 1.1, throw: .2, wide: 110, go: [0, 150, 0], color: ICE, fall: 320, drag: .4, size: 60 }); s.lamp(nose.at, 80, ...ICE.map(c => c * 2.4 * (pulse(u, 1, .3) + .6 * pulse(u, 2.15, .3))));
        },
    },
    Aqr: {
        bones: {
            chest: { at: [250, 250], shape: [[60, 0], [512, 0], [512, 170], [320, 170], [320, 230], [180, 230], [180, 170], [60, 230]], soft: 22, quick: 8 },
            head: { on: 'chest', at: [208, 112], shape: [[158, 0], [266, 0], [262, 80], [232, 122], [190, 118], [160, 70]], soft: 9, quick: 9 },
            jar: { on: 'chest', at: [186, 104], shape: [[40, 96], [110, 100], [176, 70], [184, 112], [160, 150], [166, 214], [74, 214], [40, 130]], soft: 13, quick: 8 },
            arm: { on: 'chest', at: [306, 92], shape: [[292, 50], [400, 60], [440, 10], [512, 0], [512, 90], [400, 146], [300, 120]], soft: 13, quick: 8 },
            leg: { at: [180, 290], shape: [[128, 270], [186, 270], [200, 330], [226, 440], [226, 512], [160, 512], [170, 440], [128, 340]], soft: 14, quick: 9 },
            fall: { on: 'jar', at: [116, 188], shape: [[90, 186], [138, 186], [144, 430], [68, 430]], from: [116, 188], to: [106, 430], soft: 6, quick: 8 },
        },
        flow: { shape: [[96, 186], [128, 186], [132, 420], [170, 430], [178, 512], [10, 512], [20, 430], [76, 420]], by: [-6, -78], seconds: .72 },
        late: [[162, 0], [262, 0], [262, 80], [232, 122], [190, 118]], fine: [[182, 40], [250, 40], [250, 116], [190, 116]],
        cloth: [{ shape: [[150, 270], [300, 260], [320, 340], [250, 350], [160, 320]], from: [240, 240], to: [240, 340], much: 1.8 }],
        idle: { chest: { s: [.008, 4.4, 0], z: [.5, 8, 0] }, head: { z: [1.4, 6.3, 0], y: [3, 9, 1] }, jar: { z: [1.2, 5.1, 0] }, arm: { z: [1.6, 6.7, 1] } }, looks: { head: { y: 15, z: 6 }, arm: { z: 3 } },
        act: {
            long: 3.4, chest: { z: [0, 0, .6, -3, 1.2, 5, 2.4, 3, 3.2, 0], x: [0, 0, 1, 5, 2.4, 3, 3.2, 0] }, head: { z: [0, 0, .5, -4, 1.1, 10, 2.5, 7, 3.2, 0], y: [0, 0, 1.1, 13, 2.5, 9, 3.2, 0] },
            jar: { z: [0, 0, .55, -10, 1.05, 13, 2.3, 10, 3.1, 0], x: [0, 0, .55, -8, 1.05, 16, 2.3, 12, 3.1, 0] }, fall: { z: [0, 0, .55, 12, 1.05, -18, 2.3, -13, 3.1, 0] }, arm: { z: [0, 0, .6, -5, 1.2, 14, 2.4, 9, 3.2, 0] }, leg: { z: [0, 0, 1, 3, 3, 0] },
        },
        // His water never stops
        always(time, s, clock) {
            const on = ease(1.9, 2.8, clock), mouth = s.point('jar', 117, 190), pool = s.point('all', 104, 452), more = s.act === null ? 0 : ease(.6, 1.1, s.act) * (1 - ease(2.2, 3, s.act)); if (on < .02) return;
            s.shower(mouth, (150 + 2300 * more) * on, { life: 1.25, throw: .3, wide: 16 + 34 * more, go: [(pool.at.x - mouth.at.x) / 1.1, -56, 6], color: ICE, drag: 0, fall: 212, size: 11, even: true });
            s.shower(pool, (110 + 2600 * more) * on, { life: .95, throw: 0, wide: 58 + 90 * more, go: [0, 74 + 105 * more, 14], color: ICE, drag: .3, fall: 230, size: 40 + 30 * more }); s.lamp(pool.at, 60 + 45 * more, ...ICE.map(c => c * (.55 + 3 * more) * on));
        },
        also(u, s) { const pool = s.point('all', 104, 452); s.once(u, 1.35, () => { s.ring(pool.at, .9, 300, 420); for (const n of [4943, 4994, 4895]) s.flare(n, 1.4); }); s.once(u, .75, () => s.flare(4840, 1.4)); s.once(u, 1.9, () => s.ring(pool.at, .6, 300, 420)); },
    },
    Psc: {
        bones: {
            west: { at: [66, 210], shape: [[-10, 90], [118, 90], [126, 260], [172, 350], [150, 372], [40, 372], [-10, 240]], soft: 10, quick: 6 }, westHead: { on: 'west', at: [62, 206], shape: [[-10, 90], [112, 90], [112, 196], [-10, 190]], soft: 32, quick: 8 }, westTail: { on: 'west', at: [82, 262], shape: [[40, 262], [128, 262], [170, 350], [150, 376], [40, 376]], soft: 34, quick: 7, bounce: .4 },
            east: { at: [394, 216], shape: [[250, 226], [340, 190], [350, 130], [520, 120], [520, 230], [440, 270], [350, 270], [300, 358], [246, 358], [250, 290]], soft: 10, quick: 6 }, eastHead: { on: 'east', at: [420, 200], shape: [[430, 120], [520, 120], [520, 236], [440, 250]], soft: 32, quick: 8 }, eastTail: { on: 'east', at: [350, 232], shape: [[236, 220], [346, 190], [356, 270], [306, 380], [236, 380]], soft: 32, quick: 7, bounce: .4 },
            knot: { at: [112, 488], shape: [[82, 350], [120, 350], [124, 392], [146, 370], [186, 324], [240, 282], [276, 260], [292, 274], [262, 302], [216, 340], [178, 402], [154, 470], [150, 512], [84, 512], [90, 440]], soft: 5, quick: 7, bounce: .3 },
            cordW: { on: 'westTail', at: [98, 350], shape: [[78, 330], [122, 330], [122, 372], [117, 430], [113, 480], [111, 512], [84, 512], [88, 440]], from: [98, 350], to: [112, 486], soft: 4, quick: 7, bounce: .4 },
            cordE: { on: 'eastTail', at: [286, 268], shape: [[300, 250], [276, 256], [236, 282], [184, 324], [146, 370], [119, 430], [113, 512], [152, 512], [156, 470], [180, 402], [218, 341], [262, 304], [292, 282]], from: [286, 268], to: [128, 480], soft: 4, quick: 7, bounce: .4 },
        },
        late: [[-10, 100], [90, 100], [90, 170], [-10, 170]], fine: [[10, 104], [70, 104], [80, 180], [6, 180]], dim: { 5006: .28 },   // one of the reddest stars there are
        cloth: [{ shape: [[80, 352], [120, 352], [120, 444], [90, 444]], from: [96, 350], to: [104, 400], much: 2 }, { shape: [[132, 444], [146, 400], [280, 250], [300, 290], [176, 400], [156, 452]], from: [300, 262], to: [200, 360], much: 2.4 }, { shape: [[250, 260], [312, 280], [300, 350], [250, 340]], from: [290, 270], to: [272, 340], much: 4 }],
        idle: {
            west: { z: [3, 5.2, 0], dy: [4, 6.1, 0], dx: [3, 7.3, 1] }, westHead: { z: [5, 2.1, 0] }, westTail: { z: [11, 2.1, 1.9], y: [10, 2.1, 2.4] }, east: { z: [3, 5.7, 2], dy: [4, 6.7, 2], dx: [3, 5.9, 0] }, eastHead: { z: [5, 2.4, 1] }, eastTail: { z: [11, 2.4, 2.9], y: [10, 2.4, 3.4] }, knot: { dx: [4, 4.3, 0], dy: [3, 5.3, 1] }, cordW: { z: [-11, 2.1, 1.9], y: [-10, 2.1, 2.4] }, cordE: { z: [-11, 2.4, 2.9], y: [-10, 2.4, 3.4] },   // a cord hangs from a tail's end, but doesn't swing round with it
        }, looks: { westHead: { z: 7 }, eastHead: { z: 7 } },
        act: {
            long: 3.4, west: { dy: [0, 0, .5, -14, 1.1, 46, 1.35, 40, 1.8, 6, 2.5, 14, 3.2, 0], dx: [0, 0, 1.1, -14, 2, 4, 3.2, 0], z: [0, 0, .5, -6, 1.1, 8, 1.8, -7, 3, 0] }, east: { dx: [0, 0, .5, -30, 1.15, 14, 1.4, 10, 1.9, -10, 2.6, 4, 3.2, 0], dy: [0, 0, .5, -8, 1.15, 22, 1.9, 0, 2.6, 6, 3.2, 0], z: [0, 0, .5, 6, 1.15, -7, 1.9, 7, 3, 0] },
            westTail: { z: [0, 0, .3, 20, .5, -24, .7, 24, .9, -22, 1.1, 16, 1.4, -8, 2, 0] }, eastTail: { z: [0, 0, .35, -20, .55, 24, .75, -24, .95, 22, 1.15, -16, 1.45, 8, 2, 0] }, westHead: { z: [0, 0, .4, -9, .7, 9, 1, -8, 1.4, 4, 2, 0] }, eastHead: { z: [0, 0, .45, 9, .75, -9, 1.05, 8, 1.45, -4, 2, 0] },
            knot: { dy: [0, 0, .5, -6, 1.2, 34, 1.7, -8, 2.2, 4, 3, 0], dx: [0, 0, 1.2, 16, 1.7, -6, 3, 0] }, cordW: { z: [0, 0, .3, -20, .5, 24, .7, -24, .9, 22, 1.1, -16, 1.4, 8, 2, 0] }, cordE: { z: [0, 0, .35, 20, .55, -24, .75, 24, .95, -22, 1.15, 16, 1.45, -8, 2, 0] },
        },
        also(u, s) {
            const w = s.point('westTail', 90, 350), e = s.point('eastTail', 282, 280), k = s.point('knot', 112, 490); if (u > .35 && u < 1.15) { s.shower(w, 520, { life: 1.3, throw: .15, wide: 34, go: [0, -50, 0], color: ICE, drag: 1, size: 26 }); s.shower(e, 520, { life: 1.3, throw: .15, wide: 34, go: [-50, -20, 0], color: ICE, drag: 1, size: 26 }); }
            s.once(u, 1.24, () => { s.ring(k.at, .8, 330, 460); s.flare(350, 2.4); }); if (u > 1.22 && u < 1.34) s.shower(k, 4200, { life: 1, throw: 0, wide: 150, color: GOLD, drag: 1.6, size: 10 }); s.lamp(k.at, 60, ...GOLD.map(c => c * 2 * pulse(u, 1.24, .3)));
        },
    },
    Ori: {
        bones: {
            chest: { at: [288, 306], shape: [[0, 0], [512, 0], [512, 264], [440, 264], [414, 214], [380, 214], [330, 262], [306, 306], [250, 338], [204, 300], [150, 256], [100, 242], [0, 216]], soft: 20, quick: 9 },
            head: { on: 'chest', at: [212, 196], shape: [[138, 70], [215, 60], [275, 120], [285, 165], [246, 190], [214, 214], [176, 214], [140, 150]], soft: 8, quick: 8 },
            arm: { on: 'chest', at: [172, 214], shape: [[0, 0], [95, 0], [95, 130], [130, 165], [176, 186], [188, 205], [176, 232], [150, 250], [90, 235], [0, 190]], soft: 14, quick: 17 },
            fore: { on: 'arm', at: [110, 190], shape: [[0, 0], [95, 0], [90, 128], [124, 168], [112, 214], [60, 200], [0, 180]], soft: 10, quick: 20 },
            club: { on: 'fore', at: [36, 142], shape: [[0, 0], [95, 0], [80, 100], [56, 138], [46, 160], [0, 178]], soft: 5, quick: 22 },
            left: { on: 'chest', at: [292, 182], shape: [[276, 176], [300, 140], [330, 100], [338, 40], [400, 30], [512, 60], [512, 264], [440, 264], [410, 240], [365, 190], [345, 150], [318, 196], [296, 204]], soft: 10, quick: 10 },
            skin: { on: 'left', at: [380, 58], shape: [[398, 58], [512, 90], [512, 264], [440, 264], [412, 240], [362, 186], [346, 92], [372, 74]], soft: 8, quick: 5, bounce: .3 },
        },
        near: [{ shape: [[10, 100], [60, 100], [120, 180], [170, 200], [150, 240], [60, 205], [8, 175]], up: 5, soft: 12 }],
        cloth: [{ shape: [[352, 80], [512, 80], [512, 290], [430, 290], [350, 190]], from: [378, 60], to: [470, 270], much: 5 }, { shape: [[290, 290], [330, 285], [400, 320], [400, 440], [310, 462], [300, 380]], from: [310, 300], to: [360, 450], much: 2.4 }],
        late: [[140, 70], [215, 60], [275, 120], [285, 165], [246, 190], [214, 212], [176, 212], [140, 150]],
        fine: [[196, 96], [240, 96], [262, 160], [240, 188], [200, 180]],
        idle: { chest: { s: [.008, 4.3, 0], sz: [.05, 4.3, 0], z: [.5, 8.6, 1] }, head: { z: [.8, 6.1, .5], y: [2.5, 9.7, 2] }, arm: { z: [1.5, 4.3, .6] }, fore: { z: [1.2, 5.3, 1.2] }, club: { z: [1.6, 5.3, 2] }, left: { z: [1, 4.3, .4] }, skin: { z: [2.2, 5.9, 0], y: [5, 7.3, 1] } },
        looks: { head: { y: 16, z: 7 }, chest: { y: 4 } },
        act: {
            long: 2.8, all: { dx: [0, 0, .46, -9, .8, 12, 1.4, 7, 2.5, 0], dy: [0, 0, .46, -5, .72, 5, .95, -3, 2.2, 0], z: [0, 0, .46, 3, .82, -4, 1.4, -2, 2.5, 0] },
            chest: { y: [0, 0, .46, -16, .78, 20, 1.3, 13, 2.5, 0], z: [0, 0, .46, 7, .8, -10, 1.35, -6, 2.5, 0], x: [0, 0, .46, -6, .82, 10, 1.3, 6, 2.5, 0], s: [0, 0, .42, .03, .9, 0] },
            head: { y: [0, 0, .46, 12, .8, -10, 2.2, 0], z: [0, 0, .45, -5, .85, 3, 2.3, 0] },
            arm: { z: [0, 0, .46, 20, .64, -12, .8, -46, 1.35, -38, 2.6, 0], x: [0, 0, .46, -14, .8, 24, 1.3, 16, 2.5, 0] },
            fore: { z: [0, 0, .46, 26, .66, 14, .84, -25, 1.35, -15, 2.5, 0] },
            club: { z: [0, 0, .5, 38, .7, 12, .87, -30, 1.4, -12, 2.5, 0] },
            left: { z: [0, 0, .46, -9, .82, 13, 1.5, 6, 2.6, 0], y: [0, 0, .46, 12, .85, -16, 2.5, 0] },
        },
        also(u, s) {
            const tip = s.point('club', 48, 26), mid = s.point('club', 40, 84), fast = Math.min(1, tip.speed / 900); if (u < 1.2 && fast > .2) s.lamp(tip.at, 95, 2.6 * fast, 1.5 * fast, .62 * fast);
            if (u > .5 && u < 1.1) { s.shower(tip, 4200 * fast * fast, { life: 1.05, throw: .5, wide: 150, size: 14, color: [1.5, .98, .50] }); s.shower(mid, 1200 * fast * fast, { life: .7, throw: .4, wide: 80, size: 10, color: [1.2, .92, .62] }); }
            s.once(u, .88, () => { s.ring(tip.at, .9, 460, 420); s.wave(tip.at, .35, 1.1, .7); });
            s.once(u, .92, () => s.flare(1098, 1.3)); s.once(u, 1.07, () => s.flare(1127, 1.5)); s.once(u, 1.22, () => s.flare(1149, 1.7));
        },
    },
    UMa: {
        bones: {
            hump: { at: [260, 260], shape: [[230, 140], [512, 140], [512, 330], [330, 330], [240, 320]], soft: 44, quick: 7 },
            head: { on: 'hump', at: [384, 262], shape: [[370, 200], [400, 168], [512, 168], [512, 330], [420, 362], [366, 330], [352, 270]], soft: 20, quick: 7 },
            tail: { at: [164, 158], shape: [[-10, 40], [120, 40], [180, 150], [150, 170], [70, 150], [-10, 100]], soft: 9, quick: 6, bounce: .35 },
            hindA: { at: [140, 262], shape: [[60, 306], [176, 300, 24], [170, 352, 8], [166, 400, 1], [190, 440, 1], [190, 500], [60, 500]], soft: 24, quick: 9 }, hindB: { at: [186, 290], shape: [[170, 356, 1], [184, 330, 14], [228, 316, 18], [238, 346, 4], [264, 372, 1], [289, 384, 1], [289, 440, 1], [196, 440], [168, 400, 1]], soft: 14, quick: 9 },
            foreA: { at: [318, 292], shape: [[288, 346, 3], [294, 300, 14], [354, 292, 20], [368, 322, 4], [400, 350, 1], [440, 360, 1], [490, 366], [490, 430], [380, 430], [330, 384, 1], [302, 360, 1]], soft: 14, quick: 9 }, foreB: { at: [310, 350], shape: [[289, 350, 1], [304, 362, 6], [330, 386, 1], [356, 410], [340, 430], [289, 430]], soft: 6, quick: 9 },
        },
        late: [[366, 172], [512, 172], [512, 350], [370, 340]], fine: [[380, 236], [496, 236], [496, 340], [390, 340]],
        cloth: [{ shape: [[-10, 60], [80, 80], [160, 150], [70, 156], [-10, 110]], from: [160, 150], to: [30, 80], much: 2.6 }],
        idle: { hump: { s: [.009, 5.2, 0], z: [.5, 9, 0] }, head: { z: [1.6, 6.9, 0], y: [3, 9.7, 1] }, tail: { z: [3, 5.7, 0] } }, looks: { head: { y: 15, z: 6 } },
        act: {
            long: 3.6, all: { dy: [0, 0, .45, 5, .72, -4, 1.1, 5, 1.4, -4, 1.8, 5, 2.1, -4, 2.5, 4, 2.8, -3, 3.4, 0], dx: [0, 0, 1.4, 14, 2.8, 16, 3.5, 0], z: [0, 0, .7, 1.6, 1.4, -1.6, 2.1, 1.6, 2.8, -1.2, 3.5, 0] },
            hump: { z: [0, 0, .45, 2.6, .8, -2.4, 1.15, 2.6, 1.5, -2.4, 1.85, 2.4, 2.2, -2, 2.9, 0], dy: [0, 0, .5, 5, .8, -5, 1.2, 5, 1.5, -5, 1.9, 4, 2.2, -4, 3, 0] }, head: { z: [0, 0, .5, -4, .85, 4, 1.2, -4, 1.55, 4, 1.9, -3, 2.3, 2, 3.1, 0], y: [0, 0, .8, 5, 1.5, -4, 2.2, 4, 3.1, 0] },
            foreA: { z: [0, 0, .35, 17, .7, -11, 1.4, 6, 1.75, 17, 2.1, -11, 2.9, 0], dy: [0, 0, .35, 13, .7, 0, 1.4, 0, 1.75, 13, 2.1, 0] }, hindA: { z: [0, 0, .35, -6, .7, 4, 1.05, 13, 1.4, -8, 2.1, 5, 2.45, 12, 2.8, -5, 3.4, 0], dy: [0, 0, .7, 0, 1.05, 5, 1.4, 0, 2.1, 0, 2.45, 5, 2.8, 0] },
            hindB: { z: [0, 0, .35, 13, .7, -9, 1.4, 6, 1.75, 14, 2.1, -9, 3, 0], dy: [0, 0, .35, 10, .7, 0, 1.4, 0, 1.75, 10, 2.1, 0] }, foreB: { z: [0, 0, .7, -8, 1.05, 16, 1.4, -8, 2.1, -6, 2.45, 14, 2.8, 0], dy: [0, 0, .7, 0, 1.05, 11, 1.4, 0, 2.1, 0, 2.45, 10, 2.8, 0] }, tail: { z: [0, 0, .5, 8, 1.2, -8, 1.9, 8, 2.6, -5, 3.4, 0] },
        },
        // Every step is heavy
        also(u, s) {
            for (const [bone, x, y, ats, star] of [['foreA', 415, 404, [.7, 2.1], 2019], ['hindB', 235, 424, [.72, 2.12], 2286], ['hindA', 120, 462, [1.4, 2.8], 2463], ['foreB', 316, 402, [1.42, 2.82], 2269]]) for (const at of ats) { const paw = s.point(bone, x, y); s.once(u, at, () => { s.ring(paw.at, .55, 300, 210); s.flare(star, 1.3); }); if (u > at && u < at + .1) s.shower(paw, 2600, { life: .95, throw: 0, wide: 70, go: [0, 36, 10], color: WARM, fall: 90, drag: 1.5, size: 44 }); }
        },
    },
    UMi: {
        at: [31, 39],
        bones: {
            body: { at: [170, 290], shape: [[110, 300], [180, 220], [260, 200], [540, 180], [540, 540], [20, 540], [40, 340]], soft: 48, quick: 6, bounce: .34 }, head: { on: 'body', at: [362, 336], shape: [[336, 236], [420, 210], [512, 230], [512, 376], [420, 376], [372, 352]], soft: 14, quick: 8 },
            hind: { on: 'body', at: [172, 372], shape: [[50, 336], [168, 336], [176, 430], [120, 450], [50, 430]], soft: 14, quick: 8 }, front: { on: 'body', at: [356, 420], shape: [[300, 430], [384, 396], [480, 512], [300, 512]], soft: 16, quick: 8 },
        },
        late: [[340, 214], [512, 214], [512, 376], [370, 350]], fine: [[380, 250], [512, 250], [512, 350], [400, 350]],
        cloth: [{ shape: [[-10, 100], [60, 160], [180, 320], [110, 330], [30, 220]], from: [60, 100], to: [110, 300], much: 2.6 }],
        idle: { all: { z: [1.2, 6.7, 0] }, body: { s: [.008, 3.9, 0], z: [1.2, 6.7, .7] }, head: { z: [2, 5.1, 0], y: [4, 8.3, 1] }, hind: { z: [3, 4.4, 0] }, front: { z: [3, 4.1, 1] } }, looks: { head: { y: 16, z: 8 } },
        act: {
            long: 3.6, all: { s: [0, 0, .2, 0, .95, -.5, 2.3, -.5, 3.05, 0] }, body: { z: [0, 0, .4, 8, 1.3, -34, 1.9, -30, 2.6, 13, 3.1, -4, 3.5, 0] }, head: { z: [0, 0, .4, 6, 1.3, -15, 2, -11, 2.7, 9, 3.4, 0] }, hind: { z: [0, 0, .4, 9, 1.3, -32, 1.9, -27, 2.7, 17, 3.4, 0] }, front: { z: [0, 0, .4, 11, 1.3, -36, 1.9, -30, 2.75, 19, 3.4, 0] },
        },
        // One night and one day in two seconds: the pole of the sky comes to the middle, everything goes round it, and he hangs on to it by his tail
        also(u, s) {
            const T = 2.3, t = Math.min(1, Math.max(0, (u - .3) / T)), turn = t ** 3 * (6 * t * t - 15 * t + 10), fast = 30 * t * t * (1 - t) ** 2 / T; if (u < 3.15) s.spin(-6.28319 * turn, -Math.min(1.25, 6.28319 * fast * .27), ease(.05, .95, u) * (1 - ease(2.2, 3.1, u)));
            const p = s.point('all', 30, 40), k = ease(0, .5, u) * (1 - ease(2.6, 3.4, u)); s.once(u, .12, () => s.flare(433, 3.2)); s.once(u, 2.95, () => { s.flare(433, 2.4); s.ring(p.at, .8, 330, 460); }); s.lamp(p.at, 90, ...WHITE.map(c => c * 1.7 * k)); if (k > .02) s.glint(p.at, 1.1 * k, .95 * k, k, 1.1 * k, .5 * k);
        },
    },
    Cas: {
        bones: {
            chest: { at: [150, 270], shape: [[0, 0], [260, 0], [260, 215], [180, 240], [60, 260], [0, 250]], soft: 28, quick: 7 }, head: { on: 'chest', at: [88, 122], shape: [[-10, 0], [112, 0], [116, 92], [94, 124], [40, 140], [-10, 100]], soft: 10, quick: 8 },
            fore: { on: 'chest', at: [206, 200], shape: [[150, -10], [236, -10], [232, 90], [232, 200], [196, 216], [176, 130]], soft: 11, quick: 8 }, mirror: { on: 'fore', at: [189, 88], shape: [[150, -10], [232, -10], [232, 66], [204, 84], [176, 84], [150, 66]], soft: 5, quick: 10 },
            foot: { at: [420, 320], shape: [[404, 312], [440, 306], [512, 330], [512, 372], [424, 372]], soft: 10, quick: 7 },
        },
        late: [[10, 6], [112, 6], [112, 120], [30, 130]], fine: [[60, 20], [112, 20], [112, 112], [70, 112]],
        cloth: [{ shape: [[270, 320], [400, 300], [440, 340], [400, 420], [280, 430]], from: [330, 290], to: [330, 420], much: 2 }, { shape: [[20, 60], [60, 80], [60, 170], [20, 160]], from: [50, 70], to: [40, 160], much: 1.8 }],
        idle: { chest: { s: [.008, 4.8, 0], z: [.5, 9, 0] }, head: { z: [1.3, 7.1, 0], y: [3, 9.9, 1] }, fore: { z: [1, 5.7, 0] }, mirror: { y: [9, 5.3, 0], z: [1.2, 4.7, 1] }, foot: { z: [3, 4.1, 0] } }, looks: { head: { y: 14, z: 5 }, mirror: { y: 16 } },
        act: {
            long: 4.7, all: { s: [0, 0, 1.2, 0, 2.1, -.13, 3.2, -.13, 3.95, .02, 4.4, 0] },
            chest: { z: [0, 0, .5, 3, 1.2, 2, 2, -5, 2.6, -8, 3.3, 5, 3.9, -3, 4.5, 0] }, head: { z: [0, 0, .5, -5, 1.2, -7, 1.9, 7, 2.6, 15, 3.3, -3, 3.9, 4, 4.5, 0], y: [0, 0, .6, -12, 1.3, -14, 2, 12, 2.8, 6, 4.4, 0] },
            fore: { z: [0, 0, .5, -10, 1.2, -8, 1.9, 12, 2.6, 24, 3.4, -8, 4, 3, 4.6, 0] }, foot: { z: [0, 0, 1.2, 0, 1.9, -14, 2.6, -26, 3.4, 12, 3.9, -5, 4.5, 0] },
            mirror: { y: [0, 0, .35, 34, .82, -8, 1.05, -14, 1.5, 40, 2.2, 10, 3, 0], z: [0, 0, .5, -8, 1.4, -6, 2.6, 20, 3.5, -10, 4.4, 0], s: [0, 0, .6, .08, 1.3, .08, 2, 0] },
        },
        // She catches the light in her mirror, and for a moment that is in your eyes. Then the sky turns, as it does every night, and she hangs from her throne upside down with her hair on end
        also(u, s) {
            const m = s.point('mirror', 188, 42), much = Math.exp(-(((u - .9) / .17) ** 2)), soft = Math.exp(-(((u - .9) / .42) ** 2)); if (soft > .02) { s.glint(m.at, 1.1 * soft, 1.15 * soft, 1.1 * soft, soft, 11 * much); s.lamp(m.at, 150, ...WHITE.map(c => c * (1.1 * soft + 4.4 * much))); }
            s.once(u, .82, () => { s.ring(m.at, 1, 560, 480); s.wave(m.at, .6, 1.2, .8); }); if (u > .8 && u < .96) s.shower(m, 5200, { life: 1.1, throw: 0, wide: 300, color: WHITE, drag: 2.4, size: 22, fine: .7 });
            const T = 2.6, t = Math.min(1, Math.max(0, (u - 1.2) / T)), turn = 6.28319 * t ** 3 * (6 * t * t - 15 * t + 10), fast = 6.28319 * 30 * t * t * (1 - t) ** 2 / T, over = Math.max(0, -Math.cos(turn)); if (u < 3.95) s.spin(-turn, -Math.min(1.1, fast * .25), 0, true);
            s.wind(-3.2 * Math.sin(turn), 3.2 * (1 - Math.cos(turn))); if (over > .2) { s.shower(s.point('head', 84, 10), 520 * over, { life: 1.5, throw: .1, wide: 30, color: GOLD, fall: 260, size: 70 }); s.shower(s.point('chest', 236, 236), 380 * over, { life: 1.5, throw: .1, wide: 24, color: GOLD, fall: 260, size: 90, fine: .7 }); }
            s.once(u, 3.74, () => s.ring(s.point('all', 190, 300).at, .8, 460, 460)); for (const [i, n] of [27, 111, 167, 243, 325].entries()) s.once(u, 3.76 + .09 * i, () => s.flare(n, 2));
        },
    },
    And: {
        bones: {
            chest: { at: [272, 262], shape: [[40, 0], [512, 0], [512, 180], [360, 236], [230, 236], [200, 160], [40, 140]], soft: 22, quick: 8 }, head: { on: 'chest', at: [306, 128], shape: [[268, 40], [352, 40], [346, 118], [322, 136], [280, 122]], soft: 10, quick: 8 },
            armL: { on: 'chest', at: [258, 122], shape: [[40, 60], [80, 0], [130, 0], [130, 74], [262, 94], [268, 144], [190, 130], [40, 130]], soft: 13, quick: 10 }, chainL: { on: 'armL', starless: true, at: [106, 56], shape: [[84, -10], [130, -10], [120, 62], [94, 66]], soft: .5, quick: 9, bounce: .2 },
            armR: { on: 'chest', at: [348, 144], shape: [[344, 118], [410, 132], [380, 40], [512, -10], [512, 60], [446, 172], [348, 172]], soft: 13, quick: 10 }, chainR: { on: 'armR', starless: true, at: [462, 36], shape: [[446, 50], [440, 10], [512, -10], [512, 40], [462, 62]], soft: .5, quick: 9, bounce: .2 },
            chain: { starless: true, at: [160, 200], shape: [[110, 150], [160, 150], [208, 196], [208, 232], [110, 232]], soft: .5, quick: 5, bounce: .2 }, leg: { at: [180, 290], shape: [[110, 290], [178, 290], [180, 470], [110, 470]], soft: 14, quick: 8 },
        },
        late: [[270, 50], [344, 50], [344, 130], [280, 126]], fine: [[284, 74], [334, 74], [334, 130], [288, 126]],
        cloth: [{ shape: [[180, 236], [290, 240], [250, 390], [180, 400]], from: [240, 240], to: [214, 390], much: 2.4 }, { shape: [[310, 120], [352, 100], [352, 230], [304, 230]], from: [334, 116], to: [330, 224], much: 2.6 }, { shape: [[262, 90], [286, 110], [270, 200], [246, 190]], from: [276, 100], to: [258, 190], much: 1.8 }],
        idle: { chest: { s: [.008, 4.1, 0], z: [.9, 7, 0] }, head: { z: [2, 6.1, 0], y: [4, 9, 1] }, armL: { z: [1.6, 5.3, 0] }, armR: { z: [1.6, 5.9, 2] }, chainL: { z: [4, 3.7, 0] }, chainR: { z: [4, 4.1, 1] }, chain: { z: [6, 4.7, 0] } }, looks: { head: { y: 15, z: 7 } },
        act: {
            long: 3.8, all: { dy: [0, 0, 1, 0, 1.3, -13, 2.4, -8, 3.4, 0] }, chest: { z: [0, 0, .35, -5, .6, 4, .85, -6, 1.15, 7, 1.6, 0, 3, 0], x: [0, 0, .85, 7, 1.2, -9, 2.4, -4, 3.5, 0] }, head: { z: [0, 0, .5, -7, .9, 9, 1.25, -8, 2.4, -4, 3.5, 0], x: [0, 0, .85, 14, 1.25, -14, 2.5, -8, 3.5, 0] },
            armL: { z: [0, 0, .35, 11, .6, -2, .85, 15, 1.1, -30, 2.4, -24, 3.6, 0] }, armR: { z: [0, 0, .4, -9, .65, 2, .88, -13, 1.12, 24, 2.4, 19, 3.6, 0] }, leg: { z: [0, 0, .85, 4, 1.2, -4, 3, 0] },
            chainL: { dx: [0, 0, 1, 0, 1.4, -120, 2.2, -190, 3.1, -10, 3.6, 0], dy: [0, 0, 1, 0, 1.4, 90, 2.2, -160, 3.1, 0], z: [0, 0, 1, 0, 2.2, 260, 3.4, 0], s: [0, 0, 1.2, 0, 1.9, -.7, 2.6, -.7, 3.4, 0] }, chainR: { dx: [0, 0, 1, 0, 1.4, 110, 2.2, 190, 3.1, 10, 3.6, 0], dy: [0, 0, 1, 0, 1.4, 80, 2.2, -170, 3.1, 0], z: [0, 0, 1, 0, 2.2, -260, 3.4, 0], s: [0, 0, 1.2, 0, 1.9, -.7, 2.6, -.7, 3.4, 0] },
            chain: { dx: [0, 0, 1, 0, 1.4, -70, 2.2, -150, 3.1, 0], dy: [0, 0, 1.05, 0, 1.4, 30, 2.2, -190, 3.1, 0], z: [0, 0, 1, 0, 2.2, 200, 3.4, 0], s: [0, 0, 1.2, 0, 1.9, -.7, 2.6, -.7, 3.4, 0] },
        },
        also(u, s) {
            const l = s.point('armL', 110, 66), r = s.point('armR', 444, 56), w = s.point('all', 206, 216); for (const at of [.36, .86]) s.once(u, at, () => { s.flare(4981, .8); s.flare(135, .8); s.flare(150, .8); });
            s.once(u, 1.03, () => { for (const p of [l, r, w]) s.ring(p.at, .8, 430, 330); for (const n of [25, 204, 362, 106, 100, 135, 4981]) s.flare(n, 1.6); }); if (u > 1.01 && u < 1.12) for (const p of [l, r, w]) s.shower(p, 4200, { life: 1.3, throw: .1, wide: 260, color: GOLD, drag: 1.2, fall: 130, size: 14 });
            const k = pulse(u, 1.03, .25); s.lamp(u % .1 < .05 ? l.at : r.at, 110, ...GOLD.map(c => c * 3 * k));
        },
    },
    Peg: {
        bones: {
            fore: { at: [290, 330], shape: [[-10, 0], [300, 0], [310, 160], [300, 260], [270, 380], [190, 380], [-10, 330]], soft: 36, quick: 9 }, neck: { on: 'fore', at: [256, 250], shape: [[120, -10], [300, -10], [312, 150], [300, 200], [210, 210], [214, 110], [130, 90]], soft: 30, quick: 9 }, head: { on: 'neck', at: [262, 92], shape: [[120, 0], [300, -10], [296, 70], [262, 104], [200, 110], [120, 90]], soft: 14, quick: 10 },
            legA: { on: 'fore', at: [184, 240], shape: [[-10, 150], [80, 150], [186, 224], [186, 276], [120, 244], [-10, 210]], soft: 13, quick: 11 }, legB: { on: 'fore', at: [186, 300], shape: [[-10, 254], [90, 254], [190, 284], [190, 322], [100, 304], [-10, 310]], soft: 11, quick: 11 },
            wing: { on: 'fore', at: [292, 216], shape: [[266, 290, 1], [270, 256, 5], [290, 220, 8], [310, 199, 8], [330, 186, 3], [356, 186], [396, 212], [424, 236], [446, 262], [530, 384], [530, 430], [486, 424], [448, 374, .6], [416, 356, .6], [370, 350, .6], [326, 330, .6], [294, 316, .6]], soft: 8, quick: 11 }, tip: { on: 'wing', at: [400, 290], shape: [[390, 220], [446, 240], [530, 384], [530, 430], [486, 424], [430, 380], [380, 340]], soft: 30, quick: 7, bounce: .45 },
            far: { on: 'fore', at: [316, 170], shape: [[304, 130], [330, 134], [372, 166], [430, 232], [420, 248], [398, 230], [352, 194], [330, 188], [304, 192]], soft: 2, quick: 8 },
        },
        near: [{ shape: [[262, 280], [290, 196], [330, 180], [420, 240], [520, 400], [500, 420], [400, 380], [300, 320]], up: 9, soft: 12 }], fade: [{ from: [300, 350], to: [340, 430] }],
        late: [[120, 0], [290, 0], [280, 110], [130, 90]], fine: [[140, 20], [260, 20], [260, 100], [150, 90]], dim: { 4618: .5 },   // Enif is orange, and at the end of his nose
        cloth: [{ shape: [[270, 60], [300, 60], [316, 170], [292, 190]], from: [270, 60], to: [310, 130], much: 3.4 }, { shape: [[360, 230], [440, 260], [520, 400], [480, 420], [360, 350]], from: [320, 230], to: [480, 400], much: 2.4 }],
        idle: { fore: { s: [.006, 4.6, 0], z: [.8, 7.3, 0] }, neck: { z: [1, 6.1, 1] }, head: { z: [1.6, 5.3, 2] }, legA: { z: [2.4, 4.4, 0] }, legB: { z: [2.4, 4.4, 2] }, wing: { x: [4, 4.6, 0], y: [5, 4.6, .3] }, tip: { x: [3, 4.6, 1], y: [4, 4.6, 1] }, far: { z: [2, 4.6, 0] } }, looks: { head: { y: 14, z: 6 } },
        act: {
            long: 3.8, all: { dx: [0, 0, .5, -4, 1.1, -26, 2.2, -22, 3.3, 0] }, fore: { z: [0, 0, .4, 5, 1.05, -21, 2.1, -18, 2.7, 3, 3.5, 0], dy: [0, 0, .4, -8, 1.1, 16, 2.1, 12, 2.7, -4, 3.5, 0] }, neck: { z: [0, 0, .4, 7, 1.05, -13, 2.1, -9, 2.7, 5, 3.5, 0] }, head: { z: [0, 0, .4, 9, 1.05, -7, 1.4, 11, 1.8, -5, 2.7, 5, 3.4, 0] },
            legA: { z: [0, 0, .4, 9, 1, -17, 1.3, 13, 1.6, -15, 1.9, 13, 2.3, -5, 2.8, 0] }, legB: { z: [0, 0, .4, 7, 1, 15, 1.3, -14, 1.6, 15, 1.9, -13, 2.3, 5, 2.8, 0] },
            wing: { z: [0, 0, .4, -9, .98, 100, 1.4, 54, 1.8, 102, 2.2, 58, 2.6, 78, 3.4, 0], y: [0, 0, .98, -10, 1.4, 14, 1.8, -10, 2.2, 12, 2.6, -4, 3.3, 0], s: [0, 0, .4, -.05, .98, .16, 2.6, .14, 3.4, 0] }, tip: { z: [0, 0, .75, -26, 1.1, 20, 1.3, 22, 1.55, -20, 1.9, 18, 2.05, 18, 2.35, -14, 2.7, 6, 3.3, 0], y: [0, 0, 1.1, -8, 1.45, 9, 1.8, -8, 2.2, 8, 3, 0] }, far: { z: [0, 0, .4, -3, 1.03, 72, 1.45, 34, 1.85, 74, 2.25, 38, 2.65, 52, 3.4, 0], s: [0, 0, .4, 0, 1, .55, 2.6, .5, 3.4, 0], dz: [0, 0, .4, 0, .9, -60, 2.7, -60, 3.4, 0] },
        },
        also(u, s) {
            const wing = s.point('wing', 384, 296), hoof = s.point('legA', 24, 176), open = ease(.5, 1, u) * (1 - ease(2.6, 3.4, u)); if (u > .4 && u < 2.7) { moult(s, 'tip', [[505, 402], [476, 408], [446, 374]], 520); moult(s, 'wing', [[404, 352], [352, 338]], 340); } s.lamp(wing.at, 150, 2.5 * open, 2.6 * open, 2.9 * open);
            if (u > 1.12 && u < 2.4) s.wind(-.8, 1.3 * Math.sin((u - 1.1) * 8), 0);
            s.once(u, 1.02, () => { for (const n of [4874, 4879, 39, 25]) s.flare(n, 1.9); }); for (const at of [1.36, 2.16]) s.once(u, at, () => s.ring(s.point('all', 300, 300).at, .7, 420, 460)); s.once(u, 2.7, () => { s.ring(hoof.at, .5, 380, 300); s.flare(4621, 1.4); });
        },
    },
    Cyg: {
        bones: {
            wingA: { at: [346, 216], shape: [[312, 186], [330, 160], [376, 100], [420, 20], [512, -10], [512, 90], [440, 196], [380, 250], [360, 262], [340, 226]], soft: 14, quick: 9 }, tipA: { on: 'wingA', at: [416, 140], shape: [[376, 100], [400, 40], [512, -20], [512, 90], [460, 176], [420, 170]], soft: 34, quick: 8, bounce: .45 },
            wingB: { at: [280, 300], shape: [[254, 240], [276, 264], [306, 312], [240, 372], [120, 420], [-10, 420], [-10, 350], [100, 300], [190, 262]], soft: 14, quick: 9 }, tipB: { on: 'wingB', at: [168, 334], shape: [[-10, 340], [80, 300], [172, 270], [176, 396], [100, 420], [-10, 420]], soft: 34, quick: 8, bounce: .45 },
            neck: { at: [366, 326], shape: [[340, 322], [394, 300], [440, 366], [520, 420], [520, 500], [400, 460]], soft: 26, quick: 8 }, head: { on: 'neck', at: [462, 436], shape: [[452, 400], [520, 410], [520, 490], [446, 470]], soft: 10, quick: 9 }, fan: { at: [294, 214], shape: [[210, 120], [296, 120], [326, 190], [288, 232], [210, 220]], soft: 16, quick: 8 },
        },
        late: [[450, 420], [512, 430], [512, 480], [446, 460]], fine: [[440, 420], [512, 430], [512, 480], [430, 456]],
        cloth: [{ shape: [[376, 60], [420, 20], [512, -10], [512, 90], [440, 130], [376, 120]], from: [420, 160], to: [490, 20], much: 2 }, { shape: [[-10, 330], [90, 300], [120, 400], [-10, 420]], from: [160, 340], to: [10, 390], much: 2 }],
        idle: { wingA: { x: [6.1, 3.9, 0], y: [-6.6, 3.9, 0] }, tipA: { x: [4.1, 3.9, -.9], y: [-4.4, 3.9, -.9] }, wingB: { x: [-6.1, 3.9, 0], y: [6.6, 3.9, 0] }, tipB: { x: [-4.1, 3.9, -.9], y: [4.4, 3.9, -.9] }, neck: { z: [1.4, 5.1, 0] }, head: { z: [2, 5.1, 1] }, fan: { z: [1.4, 4.4, 0] } }, looks: { head: { z: 9 }, neck: { z: 5 } },
        act: {
            long: 3.4, all: { dx: [0, 0, .32, -12, .8, 10, 1.5, 26, 2.1, 24, 3.2, 0], dy: [0, 0, .32, 14, .8, -8, 1.5, -26, 2.1, -22, 3.2, 0], dz: [0, 0, .32, -34, .7, 30, 1.04, 0, 1.42, 38, 2.2, 14, 3.2, 0], z: [0, 0, .5, 3, 1.3, -4, 2.1, -2, 3.2, 0] },
            wingA: flap(beat, 1, .4), wingB: flap(beat, -1, .4), tipA: flap(after(times(beat, .66), .13), 1, 1), tipB: flap(after(times(beat, .66), .13), -1, 1), neck: { z: [0, 0, .4, 5, .8, -4, 1.2, 4, 1.6, -3, 2.4, 0] }, head: { z: [0, 0, .45, 6, .9, -6, 1.3, 5, 1.7, -4, 2.4, 0] }, fan: { z: [0, 0, .5, -5, 1, 5, 1.6, -4, 2.4, 0], s: [0, 0, .7, .1, 2, .06, 3, 0] },
        },
        // The Milky Way streams past her
        also(u, s) {
            const go = ease(.4, .8, u) * (1 - ease(2, 2.8, u)); s.wind(-1.6 * go, 1.7 * go, 0); if (u > .3 && u < 2.4) { moult(s, 'tipA', [[492, 26], [452, 60], [424, 84]], 460); moult(s, 'tipB', [[12, 386], [52, 356], [92, 334]], 460); }
            if (go > .02) { s.stream.at.set(0, 0, 0); const t = s.move(s.stream); s.shower(t, 420 * go, { life: 1.5, throw: 0, wide: 30, go: [-250, 268, 0], color: ICE, drag: .15, size: 720 }); } for (const [i, at] of [.7, 1.4].entries()) s.once(u, at, () => { s.flare(4408, 2 - i * .5); s.flare(4349, 1.5); s.flare(4156, 1.3); });
        },
    },
    Lyr: {
        bones: { bar: { at: [240, 70], shape: [[130, 40], [330, 40], [330, 92], [130, 92]], soft: 6, quick: 10 } },
        idle: { all: { z: [.9, 6.7, 0] } }, looks: {},
        act: { long: 3.6, all: { z: [0, 0, .3, 1.4, .8, -1.2, 1.4, 1.4, 2.2, -1.6, 3.2, 0], s: [0, 0, 2.05, 0, 2.2, .02, 2.8, 0] } },
        // Its strings are lines of light. Each can be plucked with the pointer
        always(time, s, clock) {
            const on = ease(1.2, 2.2, clock), f = s.brush(); if (on <= 0) return;
            for (const [i, t] of strings.entries()) {
                if (f && f.y > t.y - 8 && f.y < t.Y + 8 && (f.X - across(t, f.Y)) * (f.x - across(t, f.y)) < 0) pluck(i, s, Math.min(1.2, .5 + Math.hypot(f.x - f.X, f.y - f.Y) / 14));
                t.tone += s.beat; const much = t.much * Math.exp(-t.tone * 1.5), swing = 5.5 * much * Math.sin(t.tone * (58 + i * 5)), hot = much * 1.6, N = 14; let p = null;
                for (let k = 0; k <= N; k++) { const y = mix(t.y, t.Y, k / N), x = mix(t.x, t.X, k / N) + swing * Math.sin(Math.PI * k / N); const q = s.held('all', x, y, 9, s.spare[k % 2]); if (k) s.streak(p, q, (.42 + 1.5 * hot) * on, (.42 + 1.05 * hot) * on, (.44 + .5 * hot) * on, .62 + .2 * Math.min(1, hot), .999); p = q; }
                if (much > .3 && t.tone < .5) { const y = mix(t.y, t.Y, .25 + .5 * ((i * 7 + t.tone * 9) % 1)); s.shower(s.point('all', mix(t.x, t.X, .5), 210), 260 * much, { life: 1.3, throw: 0, wide: 22, go: [0, 74, 30], color: GOLD, drag: .8, size: 90 }); if (y > 0) s.lamp(s.point('all', mix(t.x, t.X, .5), 210).at, 74, 1.9 * much, 1.25 * much, .62 * much); }
            }
        },
        also(u, s) {
            for (const [k, i] of [0, 2, 4, 1, 3, 5, 6].entries()) s.once(u, .12 + k * .2, () => { pluck(i, s, .85); s.flare([4036, 3990, 4004, 3961, 3960, 3941, 3941][k], 1.1); });
            for (let i = 0; i < 7; i++) s.once(u, 2.02 + i * .045, () => pluck(i, s, 1.2)); s.once(u, 2.12, () => { s.flare(3941, 3.4); s.ring(s.point('all', 236, 210).at, 1, 360, 430); });
        },
    },
    CMa: {
        at: [230, 300],
        bones: {
            fore: { at: [176, 280], shape: [[200, 0], [520, 0], [520, 350], [300, 350], [270, 280], [220, 230], [200, 150]], soft: 40, quick: 10 }, head: { on: 'fore', at: [268, 112], shape: [[210, -10], [420, -10], [420, 126], [330, 126], [262, 120], [210, 96]], soft: 14, quick: 11 }, jaw: { on: 'head', at: [316, 98], shape: [[306, 100], [350, 92], [396, 96], [400, 122], [330, 122]], soft: 5, quick: 16 }, ear: { on: 'head', at: [262, 40], shape: [[210, 40], [262, 30], [262, 76], [210, 96]], soft: 7, quick: 6, bounce: .3 },
            pawA: { on: 'fore', at: [392, 214], shape: [[384, 210], [430, 150], [470, 144], [520, 150], [520, 200], [450, 230], [380, 256]], soft: 10, quick: 12 }, pawB: { on: 'fore', at: [312, 262], shape: [[296, 256], [340, 240], [350, 290], [460, 280], [460, 336], [320, 330], [296, 290]], soft: 12, quick: 12 },
            hindA: { at: [150, 366], shape: [[110, 376], [168, 372], [196, 512], [150, 512]], soft: 12, quick: 12 }, hindB: { at: [232, 306], shape: [[206, 300], [250, 290], [262, 400], [350, 480], [350, 512], [290, 512], [200, 420]], soft: 13, quick: 12 }, tail: { at: [108, 286], shape: [[-10, 330], [90, 290], [112, 270], [112, 310], [40, 340], [80, 400], [-10, 400]], soft: 7, quick: 7, bounce: .3 },
        },
        late: [[290, 0], [410, 0], [410, 124], [300, 124]], fine: [[284, 30], [400, 30], [400, 122], [294, 122]],
        idle: { fore: { s: [.007, 3.7, 0], z: [.7, 7, 0] }, head: { z: [1.6, 5.3, 0], y: [3, 8, 1] }, jaw: { z: [-1.6, 1.9, 0] }, ear: { z: [3, 4.3, 0] }, pawA: { z: [2.2, 4.7, 0] }, pawB: { z: [1.6, 5.1, 2] }, tail: { z: [8, 1.7, 0] } }, looks: { head: { y: 16, z: 8 } },
        act: {
            long: 3.4, all: { dy: [0, 0, .5, -18, 1.02, 20, 1.28, 25, 1.75, -12, 2.2, 3, 3, 0], dx: [0, 0, .5, -24, 1.1, 14, 1.75, 26, 2.4, 10, 3.2, 0], dz: [0, 0, .5, 24, 1.15, -90, 1.75, 26, 2.6, 0], z: [0, 0, .5, -7, .95, 11, 1.35, 1, 1.75, -9, 2.3, 2, 3, 0] },
            fore: { z: [0, 0, .5, -11, .95, 10, 1.4, -2, 1.8, -10, 2.4, 0] }, head: { z: [0, 0, .5, -9, 1, 14, 1.8, -6, 2.3, 5, 3, 0] }, jaw: { z: [0, 0, 1.9, 0, 2, -16, 2.12, 0, 2.26, -16, 2.4, 0] }, ear: { z: [0, 0, .5, 5, 1, -16, 1.7, 13, 2.3, 0] },
            pawA: { z: [0, 0, .5, -22, 1, 16, 1.6, -20, 2.2, 0] }, pawB: { z: [0, 0, .5, -14, 1, 30, 1.65, -16, 2.2, 0] }, hindA: { z: [0, 0, .5, 22, .95, -44, 1.4, -34, 1.8, 10, 2.4, 0] }, hindB: { z: [0, 0, .5, 16, .95, -40, 1.4, -30, 1.8, 8, 2.4, 0] }, tail: { z: [0, 0, .5, 14, 1.1, -26, 1.8, 18, 2.4, -10, 3, 0] },
        },
        // Low on a frosty night the air breaks Sirius' light into all its colours
        always(time, s, clock) { const u = s.act, k = u === null ? .16 : .16 + .84 * ease(.1, .6, u) * (1 - ease(2.4, 3.3, u)), a = Math.sin(time * 23.1) + Math.sin(time * 37.7 + 1), b = Math.sin(time * 29.3 + 2) + Math.sin(time * 41.9); s.tint(1419, 1.05 + k * .5 * a, 1.08 + k * .28 * Math.sin(time * 33 + a), 1.22 + k * .55 * b); if (clock > 3) s.flare(1419, k * (.55 + .3 * a)); },
        also(u, s) {
            const heart = s.point('fore', 325, 148), land = s.point('hindB', 320, 490); s.once(u, .98, () => { s.flare(1419, 4); s.ring(heart.at, .8, 420, 420); }); s.once(u, 1.76, () => { s.flare(1419, 2.4); s.ring(land.at, .9, 380, 380); }); const k = ease(.2, .9, u) * (1 - ease(2.3, 3.2, u)); s.lamp(heart.at, 96, 1.5 * k, 1.8 * k, 2.4 * k);
            if (u > .56 && u < .95) s.shower(s.point('hindA', 178, 490), 900, { life: 1, throw: .2, wide: 46, go: [-40, 20, 0], color: WARM, fall: 90, size: 20 }); if (u > .7 && u < 1.5) s.shower(heart, 700, { life: 1.2, throw: .2, wide: 90, color: ICE, drag: 1.4, size: 8 }); if (u > 1.74 && u < 1.86) s.shower(land, 4200, { life: 1, throw: 0, wide: 120, go: [0, 50, 0], color: WARM, fall: 130, drag: 1.4, size: 60 });
        },
    },
    Cru: {
        at: [448, 84],
        bones: {
            top: { at: [355, 171], shape: [[342, 157], [386, 116], [394, 97], [385, 72], [458, 4], [529, 80], [456, 148], [431, 136], [412, 144], [368, 184]], soft: 2, quick: 20, bounce: .4 }, right: { at: [357, 237], shape: [[369, 222], [416, 260], [425, 257], [448, 244], [525, 308], [459, 388], [382, 324], [390, 299], [391, 289], [345, 251]], soft: 2, quick: 20, bounce: .4 },
            foot: { at: [282, 239], shape: [[295, 253], [251, 294], [138, 411], [147, 436], [74, 504], [3, 428], [76, 360], [101, 372], [225, 266], [269, 225]], soft: 2, quick: 20, bounce: .4 }, left: { at: [280, 173], shape: [[268, 187], [222, 149], [188, 131], [164, 144], [87, 81], [153, 0], [230, 64], [222, 90], [246, 120], [292, 158]], soft: 2, quick: 20, bounce: .4 },
        },
        idle: { all: { z: [.8, 7.1, 0], y: [5, 8.3, 0], x: [3, 9.7, 1] } }, looks: { all: { y: 9 } },
        // As each gem flashes its arm slides out, and they all come home together
        act: {
            long: 3.5, all: { s: [0, 0, 1.02, 0, 1.34, -.27, 2.4, -.27, 3.2, 0], dy: [0, 0, 1, -8, 1.2, 12, 1.6, 4, 2.4, 4, 3.2, 0], y: [0, 0, .5, 16, 1.02, -14, 1.5, 4, 2.4, -4, 3.2, 0], x: [0, 0, 1, -9, 1.18, 11, 1.7, 0] },
            top: { dy: [0, 0, .1, 0, .2, 24, .94, 24, 1.04, 0] }, left: { dx: [0, 0, .32, 0, .42, -24, .94, -24, 1.04, 0], dy: [0, 0, .32, 0, .42, -5, .94, -5, 1.04, 0] },
            right: { dx: [0, 0, .54, 0, .64, 24, .94, 24, 1.04, 0], dy: [0, 0, .54, 0, .64, 5, .94, 5, 1.04, 0] }, foot: { dy: [0, 0, .76, 0, .86, -24, .94, -24, 1.04, 0] },
        },
        // Its long arm points to the south pole of the sky. It throws a line of light there, and the sky answers
        also(u, s) {
            const gems = [['top', 448, 84, 2683, .12], ['left', 168, 80, 2737, .34], ['right', 444, 309, 2624, .56], ['foot', 84, 424, 2665, .78]].map(([arm, x, y, n, at]) => ({ t: s.point(arm, x, y, 8), n, at })); let lit = null;
            for (const { t, n, at } of gems) { s.once(u, at, () => { s.flare(n, 4); s.ring(t.at, .9, 380, 330); }); if (u > at && u < at + .07) s.shower(t, 7000, { life: 1, throw: 0, wide: 210, color: WHITE, drag: 2.4, size: 16, fine: .8 }); if (u > at) { const k = pulse(u, at, .2) + .3 * (1 - ease(1.04, 1.3, u)); lit = [t, pulse(u, at, .24)]; s.glint(t.at, 1.3 * k, 1.1 * k, 1.12 * k, 1.2 * k, 1.6 * pulse(u, at, .12)); } }
            if (lit && u < 1.04) s.lamp(lit[0].at, 120, ...WHITE.map(c => c * 4.4 * lit[1]));
            const top = gems[0].t.at, foot = gems[3].t.at; s.once(u, 1.04, () => { s.ring(s.point('all', 319, 205).at, 1.25, 460, 460); for (const { n } of gems) s.flare(n, 3); s.wave(top, .5, .9, .5); });
            const k = u - 1.1; if (k > 0 && k < 2) {
                const long = 9 * Math.min(1, (k / .55) ** 1.5), out = 1 - ease(.75, 1.7, k), hot = Math.exp(-k * 4.2), N = 22; for (let i = 0; i < N; i++) { const b = out * (.62 + 2.6 * hot) * (1 - .55 * i / N); s.streak(s.spare[0].copy(top).lerp(foot, i / N * long), s.spare[1].copy(top).lerp(foot, (i + 1) / N * long), 1.02 * b, 1.1 * b, 1.3 * b, .55 + .75 * hot, .97); }
                if (k < .42) { s.spot.at.copy(top).lerp(foot, long); const t = s.move(s.spot); s.glint(t.at, 1.4, 1.1, 1.15, 1.3, 3.2); s.shower(t, 9000, { life: 1.5, throw: .03, wide: 26, color: ICE, drag: 1.6, size: 4, fine: .7 }); s.lamp(s.spare[0].copy(top).lerp(foot, Math.min(1, long)), 130, 3.6, 3.9, 4.6); } else s.lamp(foot, 120, ...ICE.map(c => c * 2.6 * out * hot));
            }
            s.once(u, 1.6, () => s.wave(s.spare[0].copy(top).lerp(foot, 4.5), 1, .85, .9)); s.once(u, 2.12, () => { for (const { n } of gems) s.flare(n, 2.2); s.ring(foot, .9, 420, 460); });
        },
    },
};
