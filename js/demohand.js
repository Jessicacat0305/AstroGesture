// demohand.js — the demonstration hand. Draws your hand, as it looks in the app, acting out each control in a loop, next
// to a small planet that reacts, so you can see both what to do and what it will do.

import { planets, sky } from './bodies.js';
import { state } from './state.js';
import { clamp, mix, reducedMotion } from './helpers.js';

// A relaxed open left hand, in hand-widths, in MediaPipe's landmark order
const REST = [[0, -.95], [.28, -.75], [.5, -.5], [.68, -.28], [.84, -.08], [.3, 0], [.36, .38], [.39, .62], [.41, .82], [.04, .06], [.05, .48], [.06, .75], [.06, .98], [-.2, 0], [-.24, .38], [-.27, .63], [-.28, .84], [-.42, -.1], [-.5, .18], [-.55, .38], [-.58, .56]];
const FINGERS = [[1, 2, 3, 4], [5, 6, 7, 8], [9, 10, 11, 12], [13, 14, 15, 16], [17, 18, 19, 20]];
const between = p => [0, 1].map(k => (p[4][k] + p[8][k]) / 2);   // where the pointer is: between thumb and first finger, where a pinch closes

function joints({ pinch = 0, mid = 0 }) {
    const p = REST.map(q => [...q]);
    const curl = (f, c) => { const b = 5 + f * 4, k = REST[b]; for (let i = 1; i < 4; i++) { const w = c * [0, .35, .85, 1][i]; p[b + i][0] += (k[0] * .9 - p[b + i][0]) * w; p[b + i][1] += (k[1] - .12 - p[b + i][1]) * w; } };
    if (mid) {   // thumb to middle finger; the first finger stays up out of the way
        const at = [.12, .44];
        p[4] = [mix(p[4][0], at[0] + .05, mid), mix(p[4][1], at[1] - .04, mid)]; p[3] = [mix(p[3][0], .52, mid), mix(p[3][1], .1, mid)];
        p[12] = [mix(p[12][0], at[0], mid), mix(p[12][1], at[1] + .04, mid)]; p[11] = [mix(p[11][0], .1, mid), mix(p[11][1], .66, mid)]; p[10] = [mix(p[10][0], .05, mid), mix(p[10][1], .5, mid)];
        for (const i of [6, 7, 8]) p[i][0] += .16 * mid * (i - 5) / 3;
    }
    if (pinch) {
        const at = [.5, .52];
        p[4] = [mix(p[4][0], at[0] + .03, pinch), mix(p[4][1], at[1] - .05, pinch)]; p[3] = [mix(p[3][0], .66, pinch), mix(p[3][1], .12, pinch)];
        p[8] = [mix(p[8][0], at[0], pinch), mix(p[8][1], at[1] + .03, pinch)]; p[7] = [mix(p[7][0], .56, pinch), mix(p[7][1], .68, pinch)]; p[6] = [mix(p[6][0], .46, pinch), mix(p[6][1], .5, pinch)];
    }
    return p;
}

// --- The loops. Each returns where the hand is and how the little planet reacts, for k = 0..1 ---
const ease = t => t < .5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2;
const seg = (k, a, b) => ease(clamp((k - a) / (b - a)));   // 0 before a, 1 after b
const bump = (k, a, b, c, d) => seg(k, a, b) * (1 - seg(k, c, d));
const LOOPS = {
    show: k => ({ x: 0, y: mix(-.9, 0, seg(k, 0, .3)) - .9 * seg(k, .85, 1), s: 1.15, planet: 0 }),
    point: k => { const m = seg(k, .08, .45); return { x: mix(-.75, .28, m) - .95 * seg(k, .8, 1), y: mix(-.35, .18, m) - .5 * seg(k, .8, 1), px: .28, py: .18, ring: bump(k, .38, .46, .8, .86) }; },
    pinch: k => ({ x: .0, y: .12, pinch: bump(k, .25, .42, .5, .62), ring: 1 - bump(k, .46, .52, .88, 1), squeeze: bump(k, .25, .42, .5, .62), px: 0, py: .12, grow: bump(k, .5, .68, .88, 1) }),
    visit: k => { const m = seg(k, .04, .24), on = bump(k, .16, .24, .88, .96); return { x: mix(-.85, -.42, m), y: mix(-.3, -.12, m), pinch: bump(k, .34, .46, .54, .64), ring: on * (1 - seg(k, .54, .6)), tether: on * (1 - seg(k, .5, .56)), shot: clamp((k - .47) / .08), squeeze: bump(k, .34, .46, .54, .64), px: .38, py: .2, grow: bump(k, .54, .72, .88, 1) }; },
    // at the edge of the picture the view goes on by itself: sideways, and up to the stars. This is the same way round for both hands
    edge: k => { const m = seg(k, .05, .25), back = seg(k, .85, .97), on = bump(k, .22, .32, .82, .9); return { same: 1, x: mix(.1, 1.06, m) - .96 * back, y: mix(-.05, .1, m) - .15 * back, px: -.3, py: .2, big: 1, spin: -3.4 * clamp((k - .3) / .54), right: on }; },
    reach: k => { const m = seg(k, .05, .25), back = seg(k, .86, .98), on = bump(k, .22, .32, .7, .8), up = seg(k, .3, .72), out = 1 - seg(k, .9, .99); return { x: mix(.45, .5, m), y: mix(-.35, .74, m) - 1.09 * back, px: -.45, py: mix(.2, -1.9, up), big: 1, top: on, lion: up * out, lines: seg(k, .5, .76), lx: -.45, ly: mix(1.7, .28, up), ls: .52 }; },
    turn: k => { const h = bump(k, .12, .24, .78, .88), m = seg(k, .28, .72); return { x: mix(-.5, .5, m) * (1 - seg(k, .88, 1)) - .5 * seg(k, .88, 1), y: -.1, pinch: h, px: 0, py: .22, spin: m * 2.4, big: 1 }; },
    zoom: k => { const h = bump(k, .1, .2, .84, .92), m = bump(k, .26, .48, .56, .78); return { x: 0, y: -.12, pinch: h, s: mix(.8, 1.35, m), px: 0, py: .22, scale: mix(.75, 1.7, m), big: 1 }; },
    flick: k => { const m = seg(k, .34, .48); return { x: mix(.6, -.6, m) + 1.2 * seg(k, .55, .72), y: -.12, slide: m, blur: bump(k, .34, .4, .44, .5) }; },
    back: k => { const t = bump(k, .3, .4, .48, .58), m = seg(k, .4, .56); return { x: .72, y: .02, mid: t, glow: t, leave: m * (1 - seg(k, .9, 1)) }; },
    land: k => { const p = bump(k, .22, .32, .4, .5), g = seg(k, .48, .86); return { x: .05, y: .02, pinch: p, squeeze: p, ring: 1 - seg(k, .42, .48), px: 0, py: .1, big: 1, rust: 1, scale: mix(1, 4.4, g), dust: g * (1 - seg(k, .9, 1)), blur: g * .6 }; },
    sun: k => { const m = seg(k, .05, .38); return { x: mix(-.4, 0, m), y: mix(.15, -.3, m), pinch: bump(k, .46, .56, .64, .74), px: 0, py: -.3, sun: 1, ring: bump(k, .34, .4, .7, .78), squeeze: bump(k, .46, .56, .64, .74) }; },
    crush: k => { const c = seg(k, .2, .8), gone = seg(k, .82, .88); return { x: .02, y: .04, pinch: bump(k, .08, .18, .92, 1), px: 0, py: .1, sun: 1, big: 1, scale: mix(1.2, .24, c) * (1 - gone), hot: c, rays: c * (1 - gone), burst: seg(k, .84, 1) }; },
    // the Lion instead of a planet: how lit he is, how much of his lines is drawn, how big he is, and where
    stars: k => { const m = seg(k, .04, .26), p = bump(k, .34, .44, .5, .6), g = seg(k, .46, .74), out = 1 - seg(k, .93, 1); return { x: mix(-.8, -.04, m), y: mix(-.42, -.02, m), pinch: p, lion: (.45 + .55 * seg(k, .18, .3)) * out * seg(k, 0, .06), lines: .35 * seg(k, .18, .3) + .65 * g, lx: .1 * (1 - g), ly: mix(.06, .16, g), ls: mix(.2, .66, g) }; },
    grasp: k => { const h = bump(k, .1, .2, .8, .88), g = bump(k, .28, .46, .82, .96), c = seg(k, .5, .7), x = mix(-.12, .34, c) * (1 - seg(k, .9, 1)) - .12 * seg(k, .9, 1); return { x, y: mix(.02, -.3, g), pinch: h * (1 - .7 * g), lion: 1, lines: 1, lx: mix(0, x + .08, g), ly: mix(.14, .24, g), ls: mix(.66, .27, g) }; },
    // the mouse versions move an arrow instead of a hand
    mclick: k => ({ mouse: 1, ...LOOPS.pinch(k), x: .02, y: .1 }),
    mdrag: k => ({ mouse: 1, ...LOOPS.turn(k), y: .16 }),
    mscroll: k => ({ mouse: 1, ...LOOPS.zoom(k), x: .04, y: .2, pinch: 0, scroll: bump(k, .2, .3, .7, .8) }),
    mdock: k => ({ mouse: 1, ...LOOPS.sun(k), sun: 0 }),
    msun: k => ({ mouse: 1, ...LOOPS.sun(k) }),
    mland: k => ({ mouse: 1, ...LOOPS.land(k) }),
    mcrush: k => ({ mouse: 1, ...LOOPS.crush(k), x: .03, y: .07 }),
    mstars: k => ({ mouse: 1, ...LOOPS.stars(k), x: mix(-.8, .1, seg(k, .04, .26)), y: mix(-.42, .06, seg(k, .04, .26)) }),
};
const SECONDS = { edge: 4, reach: 4.6, land: 3.4, mland: 3.4, visit: 3.4, turn: 3.6, zoom: 3.8, mdrag: 3.6, mscroll: 3.8, back: 3.2, crush: 4.4, mcrush: 4.4, stars: 4, mstars: 4, grasp: 4.4 }, STILL = { edge: .5, reach: .78, stars: .8, mstars: .8, grasp: .6, crush: .66, mcrush: .66, land: .36, mland: .36, back: .44, visit: .46, show: .6, point: .6, pinch: .46, turn: .5, zoom: .5, flick: .42, sun: .6, mclick: .46, mdrag: .5, mscroll: .5, mdock: .5, msun: .5 };

const STAR = '#f5efe6', EMBER = '#ffb066', EARTH = 2, MARS = 3, TURN = Math.PI * 2;
const canvasOf = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h });
const inside = canvasOf(1, 1), rim = canvasOf(1, 1);
// The processor draws them, not the graphics card: for that one they'd be some twenty kinds of drawing it has never met, and in a new browser the whole picture
// would stop for each of them, just as the first lesson begins. What is copied from one canvas to another goes pixel for pixel, which is sharper and far quicker
const pen = canvas => canvas.getContext('2d', { willReadFrequently: true });
const copy = (to, from) => { const as = to.getTransform(); to.resetTransform(); to.drawImage(from, 0, 0); to.setTransform(as); };

// The graphics card has the pictures the worlds and the sky wear, and nothing here can read them there. So this asks for its own copy, and gives nothing until it's in
const pictures = {}, pictureOf = ({ name }) => { if (!(name in pictures)) { const p = new Image(); pictures[name] = null; p.src = name; p.decode().then(() => { pictures[name] = p; }, () => {}); } return pictures[name]; };
// The sky your hand is a window onto: the heart of the Milky Way. It's the same for every picture, so it stays where it is while the hand moves over it
let night, nightAt;   // nightAt: how many pixels to one of the page's it was drawn for
function drawNight(dpr) {
    const picture = pictureOf(sky.children[0].material.map); if (!picture) return;
    nightAt = dpr; night = canvasOf(420 * dpr, 250 * dpr); const c = pen(night), { width: w, height: h } = picture; let seed = 7; const any = () => (seed = seed * 16807 % 2147483647) / 2147483647;
    c.scale(dpr / 2, dpr / 2); c.drawImage(picture, w * .665, h * .53, w * .17, w * .17 * 500 / 840, 0, 0, 840, 500);
    c.globalCompositeOperation = 'multiply'; copy(c, night); c.fillStyle = '#a8a4e8'; c.fillRect(0, 0, 840, 500);   // deeper, and a little bluer
    c.globalCompositeOperation = 'lighter'; c.fillStyle = '#04061a'; c.fillRect(0, 0, 840, 500);
    for (let i = 0; i < 1300; i++) { const bright = any() ** 6; c.globalAlpha = .35 + .65 * bright; c.fillStyle = ['#ffffff', '#cfdcff', '#ffe2bd'][i % 3]; c.beginPath(); c.arc(any() * 840, any() * 500, .6 + bright * 1.7, 0, TURN); c.fill(); }
}

// The loops are made for a left hand. With a right one everything is the other way round, so that you see here what you see of your own hand, as in a mirror.
// It is the hand you are holding up, or a right one until there is any
let yours = -1, over = 1;   // -1: turned over
function whose() {
    const { tracked, pose, points: p } = state.hand, wide = innerWidth / innerHeight; if (!tracked || pose !== 'open hand') return yours;
    const across = (p[2][0] - p[17][0]) * wide / Math.hypot((p[9][0] - p[0][0]) * wide, p[9][1] - p[0][1]); return yours = Math.abs(across) > .4 ? Math.sign(across) : yours;
}
export function drawDemo(canvas, name, time) {
    const dpr = Math.min(devicePixelRatio, 2), w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) { canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr); }
    const ctx = pen(canvas), u = Math.min(w, h * 1.5) / 2 * .78, cx = w / 2, cy = h * .4;   // u = one unit of the loops above, in px
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, w, h);
    const f = LOOPS[name](reducedMotion ? STILL[name] : (time / (SECONDS[name] || 2.8)) % 1);
    over = f.mouse ? 1 : whose(); const X = x => cx + x * u * (f.same ? 1 : over), Y = y => cy - y * u * .8, t = reducedMotion ? 0 : time;
    if (f.lion !== undefined) lion(ctx, f, X, Y, u, t); if (f.planet !== 0 && (f.lion === undefined || f.top !== undefined)) planet(ctx, f, X, Y, u, t);
    if (f.right || f.top) rimLight(ctx, f.right ? w : X(f.x), f.right ? Y(f.y) : 0, f.right ? [w * .2, h * .46] : [w * .36, h * .3], f.right || f.top);
    if (f.scroll !== undefined) return wheel(ctx, f, X, Y, time);
    f.mouse ? arrow(ctx, f, X, Y) : hand(ctx, f, X, Y, u, dpr, w, h, t);
}

// The glow at the edge, beside your hand (#edges in css/app.css)
function rimLight(ctx, x, y, [wide, high], a) {
    for (const [sx, sy, color, k] of [[wide, high, '255, 158, 84', .34], [wide > high ? wide * .7 : 2.2, wide > high ? 2.2 : high * .7, '255, 236, 208', .95]]) {
        ctx.save(); ctx.translate(x, y); ctx.scale(sx, sy); const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1); g.addColorStop(0, `rgba(${color}, ${(k * a).toFixed(3)})`); g.addColorStop(1, `rgba(${color}, 0)`); ctx.fillStyle = g; ctx.fillRect(-1, -1, 2, 2); ctx.restore();
    }
}

// --- The planet ------------------------------------------------------------------------
// A world that really turns: the picture it wears in space, wrapped round a ball and lit, pixel by pixel
const SIZE = 200, WIDE = 1024, maps = {}, worlds = {}; let where, looks;
function measure() {   // for every pixel: its place in the map; and how much light, how much air, and how much of it is the ball
    where = new Int32Array(SIZE * SIZE * 2); looks = new Float32Array(SIZE * SIZE * 3);
    for (let i = 0; i < SIZE * SIZE; i++) {
        const x = (i % SIZE + .5) / SIZE * 2 - 1, y = 1 - (Math.floor(i / SIZE) + .5) / SIZE * 2, r = Math.hypot(x, y), z = Math.sqrt(Math.max(0, 1 - r * r)), lean = .38;
        const px = x * Math.cos(lean) + y * Math.sin(lean), py = y * Math.cos(lean) - x * Math.sin(lean), light = -.62 * x + .42 * y + .66 * z;
        where.set([Math.floor(Math.acos(clamp(py, -1, 1)) / Math.PI * (WIDE / 2 - .01)) * WIDE, Math.floor((Math.atan2(px, z) / TURN + .5) * WIDE)], i * 2);
        looks.set([(clamp(light * 1.25 + .06) + .003) ** .5 * 1.18, (1 - z) ** 3 * clamp(light * 1.6 + .35), clamp((1 - r) * SIZE / 2) * 255], i * 3);
    }
}
function globe(which, spin, nth) {   // nth: which one, where there are several
    const picture = maps[which] ? null : pictureOf(planets[which].uniforms.map.value); if (picture) { const c = pen(canvasOf(WIDE, WIDE / 2)); c.drawImage(picture, 0, 0, WIDE, WIDE / 2); maps[which] = c.getImageData(0, 0, WIDE, WIDE / 2).data; }
    const map = maps[which]; if (!map) return null;
    const w = worlds[`${which} ${nth}`] ??= { canvas: canvasOf(SIZE, SIZE), out: new ImageData(SIZE, SIZE) }, shift = Math.floor((spin / TURN % 1 + 1) * WIDE); if (w.shift === shift) return w.canvas; w.shift = shift;   // it hasn't turned since
    if (!where) measure();
    const d = w.out.data, [r, g, b] = which === EARTH ? [70, 135, 235] : [150, 90, 60];
    for (let i = 0, n = 0, m = 0; i < d.length; i += 4, n += 2, m += 3) {
        const at = (where[n] + (where[n + 1] + shift) % WIDE) * 4, light = looks[m], air = looks[m + 1];
        d[i] = map[at] * light + r * air; d[i + 1] = map[at + 1] * light + g * air; d[i + 2] = map[at + 2] * light + b * air; d[i + 3] = looks[m + 2];
    }
    pen(w.canvas).putImageData(w.out, 0, 0); return w.canvas;
}
function ball(ctx, x, y, r, f, spin = 0) {
    if (r < .5) return;
    const glow = (reach, stops) => { const g = ctx.createRadialGradient(x, y, 0, x, y, r * reach); stops.forEach(([o, c]) => g.addColorStop(o, c)); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r * reach, 0, TURN); ctx.fill(); };
    if (f.sun) {   // white-gold in the middle, deep orange at the edge, and a breath of corona. Squeezed, it goes white and then blue
        const hot = f.hot || 0; glow(2.6, [[0, 'rgba(255, 190, 110, .5)'], [.38, `rgba(255, ${150 + 60 * hot}, ${70 + 170 * hot}, .32)`], [1, 'rgba(255, 120, 40, 0)']]);
        glow(1, [[0, '#fffaf0'], [.55, '#ffd993'], [.86, '#ff9f3f'], [1, '#e8641c']]); if (hot) { ctx.save(); ctx.globalAlpha *= hot; glow(1.02, [[0, '#ffffff'], [1, '#dfe9ff']]); ctx.restore(); }
        return;
    }
    const picture = globe(f.rust ? MARS : EARTH, spin, f.n || 0); if (picture) ctx.drawImage(picture, x - r, y - r, r * 2, r * 2); else glow(1, [[0, '#8fb4dc'], [1, '#172c4d']]);
}
// Three rings turning round it like an armillary sphere, which close into one circle as you pinch. Half of each passes behind
function rings(ctx, x, y, r, f, t, behind) {
    if (!(f.ring > .01)) return;
    const q = f.squeeze || 0, R = r + 12 - q * 5; ctx.save(); ctx.translate(x, y); ctx.lineWidth = 1.1 + q * .5; ctx.strokeStyle = STAR;
    for (let i = 0; i < 3; i++) {
        const facing = mix(Math.abs(Math.cos(1.2 + i * 1.9 + t * (.5 + i * .13))), 1, q), lean = i * 1.05 + t * (.22 - i * .17), size = R * mix(1 + i * .1, 1, q);
        ctx.save(); ctx.rotate(lean); ctx.globalAlpha = f.ring * (behind ? .4 : .95);
        ctx.beginPath(); ctx.ellipse(0, 0, size, size * facing, 0, behind ? Math.PI : 0, behind ? TURN : Math.PI); ctx.stroke();
        ctx.globalAlpha *= .6 * (1 - q); ctx.setLineDash([1, 4]); ctx.lineWidth = 3; ctx.beginPath(); ctx.ellipse(0, 0, size + 2.5, size * facing + 2.5 * facing, 0, behind ? Math.PI : 0, behind ? TURN : Math.PI); ctx.stroke(); ctx.setLineDash([]); ctx.lineWidth = 1.1 + q * .5;
        const a = t * (1.1 + i * .3) + i * 2, back = Math.sin(a) < 0;   // a bead that runs round it
        if (back === behind) { ctx.globalAlpha = f.ring * (1 - q); ctx.fillStyle = EMBER; ctx.beginPath(); ctx.arc(Math.cos(a) * size, Math.sin(a) * size * facing, 1.7, 0, TURN); ctx.fill(); }
        ctx.restore();
    }
    ctx.restore();
}
function planet(ctx, f, X, Y, u, t) {
    if (f.slide !== undefined) { for (let i = -1; i < 3; i++) { const p = (i - f.slide) * 1.5, r = u * .26 * (1 - Math.min(Math.abs(p), 1) * .35); ctx.globalAlpha = Math.max(0, 1 - Math.abs(p) * .5); ball(ctx, X(p), Y(.28), r, { rust: i & 1, n: i }, i * 1.9 + t * .2); } ctx.globalAlpha = 1; return; }
    if (f.leave !== undefined) {   // the planet shrinks into its place around the Sun
        const q = f.leave; ctx.globalAlpha = q; ball(ctx, X(-.4), Y(.12), u * .13, { sun: 1 }); ctx.strokeStyle = 'rgba(245, 239, 230, .35)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.ellipse(X(-.4), Y(.12), u * .62, u * .24, 0, 0, TURN); ctx.stroke(); ctx.globalAlpha = 1;
        return ball(ctx, X(mix(-.4, .2, q)), Y(mix(.12, .06, q)), u * mix(.42, .07, q), {}, t * .2);
    }
    const x = X(f.px || 0), y = Y(f.py || 0), r = u * (f.big ? .3 : .17) * (f.scale ?? 1) * (1 + (f.grow || 0) * 1.1);
    if (f.rays > .01) {   // light bursting out between your fingers
        ctx.save(); ctx.globalCompositeOperation = 'lighter';
        for (let i = 0; i < 40; i++) {
            const a = i * 2.4 + t * .05 * (i % 3 - 1), long = u * (.3 + .62 * Math.abs(Math.sin(i * 7.3)) ** 2) * (.4 + .6 * f.rays), wide = .005 + .018 * Math.abs(Math.sin(i * 3.1)) ** 3, g = ctx.createRadialGradient(x, y, 0, x, y, long);
            g.addColorStop(0, `rgba(238, 243, 255, ${(.95 * f.rays).toFixed(3)})`); g.addColorStop(.3, `rgba(255, 216, 168, ${(.42 * f.rays).toFixed(3)})`); g.addColorStop(1, 'rgba(255, 150, 80, 0)');
            ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(a - wide) * long, y + Math.sin(a - wide) * long); ctx.lineTo(x + Math.cos(a + wide) * long, y + Math.sin(a + wide) * long); ctx.fill();
        }
        ctx.restore();
    }
    if (f.burst > 0 && f.burst < 1) for (const late of [0, .16]) { const b = clamp((f.burst - late) / (1 - late)); ctx.globalAlpha = (1 - b) * (late ? .5 : 1); ctx.strokeStyle = STAR; ctx.lineWidth = .6 + 2.4 * (1 - b); ctx.beginPath(); ctx.arc(x, y, u * 1.2 * b, 0, TURN); ctx.stroke(); ctx.globalAlpha = 1; }
    rings(ctx, x, y, r, f, t, true); ball(ctx, x, y, r, f, (f.spin || 0) * over + t * .2); rings(ctx, x, y, r, f, t, false);
    if (f.dust > .01) { ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = f.dust * .75; ctx.fillStyle = '#b5704a'; ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height); ctx.restore(); }   // the dust you land through
}

// --- The Lion, for the constellations: his real stars, and the lines between them
const LION = [[-1, .62], [-.3, .53], [.35, -.07], [.55, .09], [1, .01], [1, -.19], [-.54, .27], [.16, -.63], [.38, -.37]], BIG = [1.5, 1.3, 1.5, 1, .9, 1, 1, 1.8, 1], MANE = [[0, 1, 2, 3, 4, 5], [0, 6, 7, 8, 2]];
function lion(ctx, f, X, Y, u, t) {
    if (f.lion < .01) return;
    const at = LION.map(([x, y]) => [X(f.lx) + x * f.ls * u, Y(f.ly) - y * f.ls * u]);
    ctx.save(); ctx.strokeStyle = STAR; ctx.fillStyle = '#fff'; ctx.lineWidth = 1; ctx.globalAlpha = .6 * f.lion;
    for (const path of MANE) { const gone = f.lines * (path.length - 1); ctx.beginPath(); path.forEach((p, i) => { if (!i) return ctx.moveTo(...at[p]); const k = clamp(gone - i + 1), a = at[path[i - 1]]; if (k) ctx.lineTo(mix(a[0], at[p][0], k), mix(a[1], at[p][1], k)); }); ctx.stroke(); }
    at.forEach(([x, y], i) => { const r = BIG[i] * (.75 + .25 * f.ls), a = f.lion * (.85 + .15 * Math.sin(t * 2.3 + i * 1.7)); ctx.globalAlpha = a; ctx.beginPath(); ctx.arc(x, y, r, 0, TURN); ctx.fill(); ctx.globalAlpha = a * .16; ctx.beginPath(); ctx.arc(x, y, r * 2.6, 0, TURN); ctx.fill(); });
    ctx.restore();
}

// --- The hand: a window cut out of the night, with a thin bright rim and its bones drawn as a constellation ----------
const WIDTH = [[.17, .13], [.135, .1], [.14, .102], [.132, .098], [.118, .085]];   // each finger's radius at its root and at its tip
function bend(points) {   // rounded knuckles
    const out = [points[0]], half = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    for (let n = 1; n < points.length - 1; n++) { const from = n === 1 ? points[0] : half(points[n - 1], points[n]), to = n === points.length - 2 ? points[n + 1] : half(points[n], points[n + 1]); for (let i = 1; i <= 8; i++) { const t = i / 8, a = (1 - t) ** 2, b = 2 * t * (1 - t), c = t * t; out.push([a * from[0] + b * points[n][0] + c * to[0], a * from[1] + b * points[n][1] + c * to[1]]); } }
    return out;
}
// The outline of a finger: up one side, round the tip, down the other and round the root. Everything goes round clockwise, for paths that wind both ways cut holes in each other
function limb(path, line, from, to) {
    const last = line.length - 1, side = line.map((p, i) => { const a = line[Math.max(i - 1, 0)], b = line[Math.min(i + 1, last)], x = b[0] - a[0], y = b[1] - a[1], r = mix(from, to, i / last) / (Math.hypot(x, y) || 1); return [y * r, -x * r]; });
    const turn = Math.atan2(side[last][1], side[last][0]), back = Math.atan2(-side[0][1], -side[0][0]);
    line.forEach((p, i) => path[i ? 'lineTo' : 'moveTo'](p[0] + side[i][0], p[1] + side[i][1])); path.arc(...line[last], to, turn, turn + Math.PI);
    for (let i = last; i >= 0; i--) path.lineTo(line[i][0] - side[i][0], line[i][1] - side[i][1]); path.arc(...line[0], from, back, back + Math.PI); path.closePath();
}
function shape(P, s, grow, only = null) {   // the whole hand, or one finger; `grow` makes it a little bigger all round
    const path = new Path2D();
    if (only === null) {
        const palm = (P[17][0] < P[1][0] ? [17, 13, 9, 5, 1, 0] : [0, 1, 5, 9, 13, 17]).map(i => P[i]), facing = (a, b) => Math.atan2(a[0] - b[0], b[1] - a[1]);
        palm.forEach((p, i) => { const a = palm.at(i - 1), b = palm[(i + 1) % 6], from = facing(a, p), to = facing(p, b), x = p[0] + Math.cos(from) * (s * .15 + grow), y = p[1] + Math.sin(from) * (s * .15 + grow); i ? path.lineTo(x, y) : path.moveTo(x, y); path.arc(...p, s * .15 + grow, from, to); }); path.closePath();
        limb(path, [[P[0][0] + s * .02, P[0][1] - s * .1], [P[0][0] + s * .05, P[0][1] + s * .95]], s * .25 + grow, s * .29 + grow);
    }
    FINGERS.forEach((ids, n) => { if (only === null || only === n) limb(path, bend(ids.map(i => P[i])), s * WIDTH[n][0] + grow, s * WIDTH[n][1] + grow); });
    return path;
}
const BONES = [[0, 1, 2, 3, 4], [0, 5, 6, 7, 8], [5, 9, 10, 11, 12], [9, 13, 14, 15, 16], [0, 17, 18, 19, 20], [13, 17]];
function hand(ctx, f, X, Y, u, dpr, w, h, t) {
    if (nightAt !== dpr) drawNight(dpr);
    const s = u * .42 * (f.s || 1), all = joints(f), tip = between(f.mid ? REST : all), P = all.map(([x, y]) => [X(f.x) + (x - tip[0]) * s * over, Y(f.y) - (y - tip[1]) * s]);
    for (const c of [inside, rim]) if (c.width !== ctx.canvas.width || c.height !== ctx.canvas.height) { c.width = ctx.canvas.width; c.height = ctx.canvas.height; }
    const o = pen(inside), e = pen(rim), px = X(f.px || 0), py = Y(f.py || 0), body = shape(P, s, 0), aimed = f.ring || 0;
    for (const c of [o, e]) { c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, c.canvas.width, c.canvas.height); c.setTransform(dpr, 0, 0, dpr, 0, 0); }

    // The window
    o.save(); o.clip(body); o.globalAlpha = .92; if (night) copy(o, night); else { o.fillStyle = '#0b0e20'; o.fillRect(0, 0, w, h); } o.globalAlpha = 1;
    if (f.hot > .01) { const g = o.createRadialGradient(px, py, 0, px, py, u * .95); g.addColorStop(0, `rgba(255, 214, 160, ${f.hot * .9})`); g.addColorStop(.25, `rgba(255, 92, 30, ${f.hot * .75})`); g.addColorStop(1, 'rgba(120, 10, 0, 0)'); o.fillStyle = g; o.fillRect(0, 0, w, h); }   // the light shines through it, as through a hand held over a torch
    o.restore();
    if (aimed > .01) { const r = u * .17 * 2.1, g = o.createRadialGradient(px, py, r * .45, px, py, r); g.addColorStop(0, `rgba(0, 0, 0, ${aimed * .96})`); g.addColorStop(1, 'rgba(0, 0, 0, 0)'); o.globalCompositeOperation = 'destination-out'; o.fillStyle = g; o.beginPath(); o.arc(px, py, r, 0, TURN); o.fill(); o.globalCompositeOperation = 'source-over'; }   // and turns clear round what you point at

    // The rim, brighter on the side the light comes from, and the edges of the fingers that fold over the palm
    e.fillStyle = '#fff'; for (const [grow, a] of [[4, .06], [2, .16], [.85, 1]]) { e.globalAlpha = a; e.fill(shape(P, s, grow)); }
    e.globalAlpha = 1; e.globalCompositeOperation = 'destination-out'; e.fill(body);
    const left = Math.min(...P.map(p => p[0])) - s * .4, wide = Math.max(...P.map(p => p[0])) + s * .4 - left, top = Math.min(...P.map(p => p[1])) - s * .4, light = e.createLinearGradient(left + s * .1, P[12][1], left + wide - s * .1, P[0][1] + s * .4); light.addColorStop(0, '#ffffff'); light.addColorStop(.55, STAR); light.addColorStop(1, '#807e7d');
    e.globalCompositeOperation = 'source-atop'; e.fillStyle = light; e.fillRect(left, top, wide, h); e.globalCompositeOperation = 'source-over'; e.fillStyle = '#fff';   // once over everything: a gradient costs the processor five times what a plain colour does
    for (const [n, q] of f.mid ? [[0, f.mid], [2, f.mid]] : [[1, f.pinch], [0, f.pinch]]) if (q > .05) {
        const root = P[FINGERS[n][n ? 0 : 1]], end = P[FINGERS[n][3]], fade = e.createLinearGradient(...root, ...end); fade.addColorStop(0, 'rgba(245, 239, 230, 0)'); fade.addColorStop(.6, STAR);
        e.globalAlpha = 1; e.globalCompositeOperation = 'destination-out'; e.fill(shape(P, s, 0, n)); e.globalCompositeOperation = 'destination-over'; e.fillStyle = fade; e.globalAlpha = .8 * q; e.fill(shape(P, s, .7, n));
        e.globalCompositeOperation = 'destination-out'; e.globalAlpha = 1; e.fill(shape(P, s, 0, n)); e.globalCompositeOperation = 'source-over';
    }
    // The bones
    e.strokeStyle = e.fillStyle = STAR; e.lineWidth = .6; e.globalAlpha = .38; e.beginPath(); for (const line of BONES) line.forEach((i, n) => (n ? e.lineTo(...P[i]) : e.moveTo(...P[i]))); e.stroke();
    e.globalAlpha = .95; for (let i = 0; i < 21; i++) { e.beginPath(); e.arc(...P[i], i % 4 || !i ? .9 : 1.5, 0, TURN); e.fill(); }

    // Both together. It comes out of the dark at the wrist
    copy(o, rim); const g = o.createLinearGradient(0, P[0][1] + s * .1, 0, P[0][1] + s * 1.15); g.addColorStop(0, 'rgba(0, 0, 0, 0)'); g.addColorStop(1, '#000'); o.globalCompositeOperation = 'destination-out'; o.fillStyle = g; o.fillRect(left, P[0][1], wide, h); o.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1 - (f.blur || 0) * .4; copy(ctx, inside); ctx.globalAlpha = 1;

    // Threads from the fingertips to the planet they hold. As you pinch they gather into one, and a star leaves along it
    const close = f.pinch || f.mid || 0, [a, b] = f.mid ? [4, 12] : [4, 8], mx = (P[a][0] + P[b][0]) / 2, my = (P[a][1] + P[b][1]) / 2;
    const thread = i => { const x = mix(P[i][0], mx, close), y = mix(P[i][1], my, close), away = Math.hypot(px - x, py - y), edge = 1 - u * .24 / away; return [x, y, (x + px) / 2, (y + py) / 2 + away * .1, mix(x, px, edge), mix(y, py, edge)]; };
    if (f.tether > .02) for (const i of [4, 8, 12, 16, 20]) { const [x0, y0, x1, y1, x2, y2] = thread(i); ctx.globalAlpha = f.tether * .5; ctx.strokeStyle = STAR; ctx.lineWidth = .8; ctx.beginPath(); ctx.moveTo(x0, y0); ctx.quadraticCurveTo(x1, y1, x2, y2); ctx.stroke(); const q = (t * .9 + i * .13) % 1; ctx.globalAlpha = f.tether * Math.sin(q * Math.PI); ctx.fillStyle = EMBER; ctx.beginPath(); ctx.arc((1 - q) ** 2 * x0 + 2 * q * (1 - q) * x1 + q * q * x2, (1 - q) ** 2 * y0 + 2 * q * (1 - q) * y1 + q * q * y2, 1.2, 0, TURN); ctx.fill(); ctx.globalAlpha = 1; }
    if (!f.mid && close < .98) {   // the star in its ring that you point with. The ring closes with your fingers
        ctx.save(); ctx.translate(X(f.x), Y(f.y)); ctx.globalAlpha = 1 - close ** 3; ctx.strokeStyle = STAR; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(0, 0, mix(7.5, 3, close), 0, TURN); ctx.stroke();
        ctx.fillStyle = '#fff'; ctx.beginPath(); for (let i = 0; i < 8; i++) { const r = i & 1 ? .9 : 4.4; ctx.lineTo(Math.sin(i * Math.PI / 4) * r, -Math.cos(i * Math.PI / 4) * r); } ctx.fill(); ctx.restore();
    }
    if (f.shot > 0 && f.shot < 1) star(ctx, mix(mx, px, f.shot), mix(my, py, f.shot), s * .3, 1);
    else if (!(f.shot >= 1)) star(ctx, mx, my, s * .42, close ** 2 * (1 - (f.hot || 0) * .8));
}
// The spark between your fingers
function star(ctx, x, y, r, a) {
    if (a < .02) return;
    ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = a; ctx.translate(x, y);
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, r); g.addColorStop(0, '#fff'); g.addColorStop(.1, '#ffe9c4'); g.addColorStop(.28, 'rgba(255, 176, 102, .45)'); g.addColorStop(1, 'rgba(255, 140, 60, 0)'); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, r, 0, TURN); ctx.fill();
    ctx.fillStyle = '#fff'; for (let i = 0; i < 4; i++) { ctx.rotate(Math.PI / 4); const long = r * (i & 1 ? 1.7 : .9); ctx.beginPath(); ctx.moveTo(-long, 0); ctx.lineTo(0, -.7); ctx.lineTo(long, 0); ctx.lineTo(0, .7); ctx.fill(); }
    ctx.restore();
}

// --- With a mouse ----------------------------------------------------------------------
// A little mouse with its wheel turning, beside the arrow
function wheel(ctx, f, X, Y, time) {
    arrow(ctx, f, X, Y);
    const x = X(.95), y = Y(0), up = f.scale > (wheel.was ?? f.scale) ? -1 : 1; wheel.was = f.scale;
    ctx.strokeStyle = 'rgba(245, 239, 230, .75)'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.roundRect(x - 13, y - 20, 26, 40, 13); ctx.stroke();
    ctx.fillStyle = EMBER; const s = f.scroll * ((time * 2.2) % 1) * up; ctx.beginPath(); ctx.roundRect(x - 2.5, y - 12 + s * 6, 5, 10, 2.5); ctx.fill();
}
function arrow(ctx, f, X, Y) {
    const x = X(f.x), y = Y(f.y), q = f.pinch || 0, k = 1 - q * .14;
    ctx.lineWidth = 1.2 + q * .6; ctx.strokeStyle = q > .5 ? EMBER : STAR; ctx.globalAlpha = .4 + q * .6; ctx.beginPath(); ctx.arc(x, y, mix(17, 9, q), 0, TURN); ctx.stroke(); ctx.globalAlpha = 1; star(ctx, x, y, 16, q);
    ctx.save(); ctx.translate(x, y); ctx.scale(1.7 * k, 1.7 * k); ctx.beginPath(); [[0, 0], [0, 15], [3.6, 11.8], [6.2, 17.6], [8.6, 16.5], [6, 10.9], [10.8, 10.6]].forEach(([a, b], i) => (i ? ctx.lineTo(a, b) : ctx.moveTo(a, b))); ctx.closePath();
    ctx.fillStyle = '#fff'; ctx.strokeStyle = 'rgba(0, 0, 0, .6)'; ctx.lineWidth = 1.1; ctx.fill(); ctx.stroke(); ctx.restore();
}
