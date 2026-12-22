// demohand.js — the demonstration hand. Draws a hand acting out each control in a loop, next
// to a small planet that reacts, so you can see both what to do and what it will do.

import { clamp, mix, reducedMotion } from './helpers.js';

// A relaxed open hand, in hand-widths, in MediaPipe's landmark order
const REST = [[0, -.95], [.28, -.75], [.5, -.5], [.68, -.28], [.84, -.08], [.3, 0], [.36, .38], [.39, .62], [.41, .82], [.04, .06], [.05, .48], [.06, .75], [.06, .98], [-.2, 0], [-.24, .38], [-.27, .63], [-.28, .84], [-.42, -.1], [-.5, .18], [-.55, .38], [-.58, .56]];
const FINGERS = [[1, 2, 3, 4], [5, 6, 7, 8], [9, 10, 11, 12], [13, 14, 15, 16], [17, 18, 19, 20]];
const TIP = [.2, .78];   // where the cursor sits, in hand-widths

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
    visit: k => { const m = seg(k, .04, .24), on = bump(k, .16, .24, .88, .96); return { x: mix(-.85, -.42, m), y: mix(-.3, -.12, m), pinch: bump(k, .34, .46, .54, .64), ring: on * (1 - seg(k, .54, .6)), tether: on * (1 - seg(k, .5, .56)), squeeze: bump(k, .34, .46, .54, .64), px: .38, py: .2, grow: bump(k, .54, .72, .88, 1) }; },
    turn: k => { const h = bump(k, .12, .24, .78, .88), m = seg(k, .28, .72); return { x: mix(-.5, .5, m) * (1 - seg(k, .88, 1)) - .5 * seg(k, .88, 1), y: -.1, pinch: h, px: 0, py: .22, spin: m * 2.4, big: 1 }; },
    zoom: k => { const h = bump(k, .1, .2, .84, .92), m = bump(k, .26, .48, .56, .78); return { x: 0, y: -.12, pinch: h, s: mix(.8, 1.35, m), px: 0, py: .22, scale: mix(.75, 1.7, m), big: 1 }; },
    flick: k => { const m = seg(k, .34, .48); return { x: mix(.6, -.6, m) + 1.2 * seg(k, .55, .72), y: -.12, slide: m, blur: bump(k, .34, .4, .44, .5) }; },
    back: k => { const t = bump(k, .3, .4, .48, .58), m = seg(k, .4, .56); return { x: .72, y: .02, mid: t, glow: t, leave: m * (1 - seg(k, .9, 1)) }; },
    land: k => { const p = bump(k, .22, .32, .4, .5), g = seg(k, .48, .86); return { x: .05, y: .02, pinch: p, squeeze: p, ring: 1 - seg(k, .42, .48), px: 0, py: .1, big: 1, rust: 1, scale: mix(1, 4.4, g), dust: g * (1 - seg(k, .9, 1)), blur: g * .6 }; },
    sun: k => { const m = seg(k, .05, .38); return { x: mix(-.4, 0, m), y: mix(.15, -.3, m), pinch: bump(k, .46, .56, .64, .74), px: 0, py: -.3, sun: 1, ring: bump(k, .34, .4, .7, .78), squeeze: bump(k, .46, .56, .64, .74) }; },
    crush: k => { const c = seg(k, .2, .8), gone = seg(k, .82, .88); return { x: .02, y: .04, pinch: bump(k, .08, .18, .92, 1), px: 0, py: .1, sun: 1, big: 1, scale: mix(1.2, .24, c) * (1 - gone), hot: c, rays: c * (1 - gone), burst: seg(k, .84, 1) }; },
    // the mouse versions move an arrow instead of a hand
    mclick: k => ({ mouse: 1, ...LOOPS.pinch(k), x: .02, y: .1 }),
    mdrag: k => ({ mouse: 1, ...LOOPS.turn(k), y: .16 }),
    mscroll: k => ({ mouse: 1, ...LOOPS.zoom(k), x: .04, y: .2, pinch: 0, scroll: bump(k, .2, .3, .7, .8) }),
    mdock: k => ({ mouse: 1, ...LOOPS.sun(k), sun: 0 }),
    msun: k => ({ mouse: 1, ...LOOPS.sun(k) }),
    mland: k => ({ mouse: 1, ...LOOPS.land(k) }),
    mcrush: k => ({ mouse: 1, ...LOOPS.crush(k), x: .03, y: .07 }),
};
const SECONDS = { land: 3.4, mland: 3.4, visit: 3.4, turn: 3.6, zoom: 3.8, mdrag: 3.6, mscroll: 3.8, back: 3.2, crush: 4.4, mcrush: 4.4 }, STILL = { crush: .66, mcrush: .66, land: .36, mland: .36, back: .44, visit: .46, show: .6, point: .6, pinch: .46, turn: .5, zoom: .5, flick: .42, sun: .6, mclick: .46, mdrag: .5, mscroll: .5, mdock: .5, msun: .5 };

const off = document.createElement('canvas');
export function drawDemo(canvas, name, time) {
    const dpr = Math.min(devicePixelRatio, 2), w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) { canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr); }
    const ctx = canvas.getContext('2d'), u = Math.min(w, h * 1.5) / 2 * .78, cx = w / 2, cy = h * .4;   // u = one unit of the loops above, in px
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, w, h);
    const f = LOOPS[name](reducedMotion ? STILL[name] : (time / (SECONDS[name] || 2.8)) % 1);
    const X = x => cx + x * u, Y = y => cy - y * u * .8;
    if (f.planet !== 0) planet(ctx, f, X, Y, u);
    if (f.scroll !== undefined) return wheel(ctx, f, X, Y, time);
    f.mouse ? arrow(ctx, f, X, Y) : hand(ctx, f, X, Y, u, dpr, w, h);
}

function ball(ctx, x, y, r, sun, spin = 0, rust = false, hot = 0) {
    if (r < .5) return;
    ctx.save(); ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.clip();
    const g = ctx.createRadialGradient(x - r * .4, y - r * .45, r * .1, x, y, r * 1.1);
    (sun ? [[0, '#fff3d2'], [.55, '#ffc76b'], [1, '#e8832a']] : rust ? [[0, '#f2b48a'], [.5, '#c2643a'], [1, '#4a1c0e']] : [[0, '#b9d6f5'], [.5, '#5b8fca'], [1, '#172c4d']]).forEach(([o, c]) => g.addColorStop(o, c));
    ctx.fillStyle = g; ctx.fillRect(x - r, y - r, r * 2, r * 2);
    if (hot > 0) { ctx.globalAlpha = hot; ctx.fillStyle = '#eaf2ff'; ctx.fillRect(x - r, y - r, r * 2, r * 2); }   // squeezed: from gold to blue-white
    if (!sun && !rust) {   // a few continents, so turning it shows
        ctx.globalAlpha = .4; ctx.fillStyle = '#e9f1df';
        for (const [a, b, s] of [[0, .3, .34], [.9, -.25, .42], [2, .15, .36], [3.1, -.4, .3], [4, .35, .4], [5.1, -.1, .38]]) {
            const t = a + spin; if (Math.cos(t) < 0) continue;
            ctx.beginPath(); ctx.ellipse(x + Math.sin(t) * r, y - b * r, s * r * Math.cos(t), s * r * .62, 0, 0, 7); ctx.fill();
        }
    }
    ctx.restore();
}
function planet(ctx, f, X, Y, u) {
    if (f.slide !== undefined) { for (let i = -1; i < 3; i++) { const p = (i - f.slide) * 1.5, r = u * .26 * (1 - Math.min(Math.abs(p), 1) * .35); ctx.globalAlpha = Math.max(0, 1 - Math.abs(p) * .5); ball(ctx, X(p), Y(.28), r, false, i * 1.9); } ctx.globalAlpha = 1; return; }
    if (f.tether > .02) { ctx.globalAlpha = f.tether * .7; ctx.strokeStyle = '#f5efe6'; ctx.lineWidth = 1.25; ctx.beginPath(); ctx.moveTo(X(f.x), Y(f.y)); ctx.lineTo(X(f.px), Y(f.py)); ctx.stroke(); ctx.globalAlpha = 1; }
    if (f.leave !== undefined) {   // the planet shrinks into its place around the Sun
        const q = f.leave; ctx.globalAlpha = q; ball(ctx, X(-.4), Y(.12), u * .17, true); ctx.strokeStyle = 'rgba(245,239,230,.3)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.ellipse(X(-.4), Y(.12), u * .62, u * .24, 0, 0, 7); ctx.stroke(); ctx.globalAlpha = 1;
        return ball(ctx, X(mix(-.4, .2, q)), Y(mix(.12, .06, q)), u * mix(.42, .07, q), false);
    }
    const x = X(f.px || 0), y = Y(f.py || 0), r = u * (f.big ? .3 : .17) * (f.scale ?? 1) * (1 + (f.grow || 0) * 1.1);
    if (f.rays > .01) for (let i = 0; i < 9; i++) {   // light bursting out between your fingers
        const a = i * .698 + .3 * Math.sin(i * 5), long = u * (.5 + .3 * Math.sin(i * 7)) * (.4 + .6 * f.rays), g = ctx.createLinearGradient(x, y, x + Math.cos(a) * long, y + Math.sin(a) * long);
        g.addColorStop(0, `rgba(226,236,255,${(.75 * f.rays).toFixed(3)})`); g.addColorStop(1, 'rgba(255,150,60,0)');
        ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(a - .07) * long, y + Math.sin(a - .07) * long); ctx.lineTo(x + Math.cos(a + .07) * long, y + Math.sin(a + .07) * long); ctx.fill();
    }
    if (f.burst > 0 && f.burst < 1) { ctx.globalAlpha = 1 - f.burst; ctx.strokeStyle = '#fff3d2'; ctx.lineWidth = 6 * (1 - f.burst); ctx.beginPath(); ctx.arc(x, y, u * 1.1 * f.burst, 0, 7); ctx.stroke(); ctx.globalAlpha = 1; }
    ball(ctx, x, y, r, f.sun, f.spin || 0, f.rust, f.hot);
    if (f.dust > .01) { ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = f.dust * .75; ctx.fillStyle = '#b5704a'; ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height); ctx.restore(); }   // the dust you land through
    if (f.ring) {
        const q = f.squeeze || 0; ctx.globalAlpha = f.ring; ctx.strokeStyle = '#f5efe6'; ctx.lineWidth = 1.5;
        for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + .66, l = mix(.82, 1.56, q); ctx.beginPath(); ctx.arc(x, y, r + 11 - q * 4, a, a + l); ctx.stroke(); }
        ctx.globalAlpha = 1;
    }
}
function hand(ctx, f, X, Y, u, dpr, w, h) {
    const s = u * .42 * (f.s || 1), P = joints(f).map(([x, y]) => [X(f.x) + (x - TIP[0]) * s, Y(f.y) - (y - TIP[1]) * s]);
    // Drawn solid on its own canvas first, so overlapping fingers don't show through each other
    off.width = w * dpr; off.height = h * dpr; const o = off.getContext('2d'); o.setTransform(dpr, 0, 0, dpr, 0, 0);
    o.lineCap = o.lineJoin = 'round';
    const skin = o.createLinearGradient(0, P[12][1], 0, P[0][1] + s * .4); skin.addColorStop(0, '#fff0da'); skin.addColorStop(1, '#d9ae7c');
    const path = (pts, width, color) => { o.strokeStyle = color; o.lineWidth = width; o.beginPath(); pts.forEach((p, n) => (n ? o.lineTo(...p) : o.moveTo(...p))); o.stroke(); };
    const bend = ids => { const pts = ids.map(i => P[i]), out = [pts[0]]; for (let n = 1; n < pts.length - 1; n++) for (let t = 0; t < 1; t += .25) { const a = n === 1 && t < .5 ? pts[0] : pts[n - 1], m = [(pts[n - 1][0] + pts[n][0]) / 2, (pts[n - 1][1] + pts[n][1]) / 2], e = [(pts[n][0] + pts[n + 1][0]) / 2, (pts[n][1] + pts[n + 1][1]) / 2], q = n === 1 ? a : m; out.push([(1 - t) ** 2 * q[0] + 2 * t * (1 - t) * pts[n][0] + t * t * e[0], (1 - t) ** 2 * q[1] + 2 * t * (1 - t) * pts[n][1] + t * t * e[1]]); } out.push(pts[pts.length - 1]); return out; };   // rounded knuckles
    // wrist and palm
    path([[P[0][0] + s * .02, P[0][1] - s * .1], [P[0][0] + s * .05, P[0][1] + s * .9]], s * .52, skin);
    o.fillStyle = o.strokeStyle = skin; o.lineWidth = s * .3; o.beginPath(); [0, 1, 5, 9, 13, 17].forEach((i, n) => (n ? o.lineTo(...P[i]) : o.moveTo(...P[i]))); o.closePath(); o.fill(); o.stroke();
    // fingers; a soft edge only where one folds over the palm
    const W = [.27, .235, .245, .23, .2];
    (f.mid ? [4, 3, 0, 2, 1] : [4, 3, 2, 1, 0]).forEach(n => {   // for the back tap the thumb goes behind, so the bent middle finger shows
         const line = bend(FINGERS[n]), folded = n === 0 ? f.pinch : n === 2 ? f.mid : n === 1 ? f.pinch : 0; if (folded > .05) path(line.slice(3), s * (W[n] + .05), `rgba(96, 58, 22, ${(.42 * folded).toFixed(2)})`); path(line, s * W[n], skin); });
    ctx.globalAlpha = 1 - (f.blur || 0) * .4; ctx.drawImage(off, 0, 0, w, h); ctx.globalAlpha = 1;
    // Thumb and fingertip light up as they close
    if (f.pinch > .02 || f.glow > .02) for (const i of f.glow ? [4, 12] : [4, 8]) { ctx.globalAlpha = f.glow || f.pinch; ctx.fillStyle = '#ff9a3d'; ctx.beginPath(); ctx.arc(...P[i], s * .12, 0, 7); ctx.fill(); ctx.globalAlpha = 1; }
}
// A little mouse with its wheel turning, beside the arrow
function wheel(ctx, f, X, Y, time) {
    arrow(ctx, f, X, Y);
    const x = X(.95), y = Y(0), up = f.scale > (wheel.was ?? f.scale) ? -1 : 1; wheel.was = f.scale;
    ctx.strokeStyle = 'rgba(245,239,230,.75)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.roundRect(x - 13, y - 20, 26, 40, 13); ctx.stroke();
    ctx.fillStyle = '#ffb066'; const s = f.scroll * ((time * 2.2) % 1) * up; ctx.beginPath(); ctx.roundRect(x - 2.5, y - 12 + s * 6, 5, 10, 2.5); ctx.fill();
}
function arrow(ctx, f, X, Y) {
    const x = X(f.x), y = Y(f.y), k = 1 - (f.pinch || 0) * .14;
    if (f.pinch > .02) { ctx.globalAlpha = f.pinch * .5; ctx.fillStyle = '#ffb066'; ctx.beginPath(); ctx.arc(x, y, 18, 0, 7); ctx.fill(); ctx.globalAlpha = 1; }
    ctx.save(); ctx.translate(x, y); ctx.scale(1.7 * k, 1.7 * k); ctx.beginPath(); [[0, 0], [0, 15], [3.6, 11.8], [6.2, 17.6], [8.6, 16.5], [6, 10.9], [10.8, 10.6]].forEach(([a, b], i) => (i ? ctx.lineTo(a, b) : ctx.moveTo(a, b))); ctx.closePath();
    ctx.fillStyle = '#fff'; ctx.strokeStyle = 'rgba(0,0,0,.6)'; ctx.lineWidth = 1.1; ctx.fill(); ctx.stroke(); ctx.restore();
}
