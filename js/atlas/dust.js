// dust.js — makes a constellation's figure out of stardust. From a drawing's strokes, outline and painted light (data/figures) come 65,536 grains: each knows
// its place, which way the body faces there, whose light falls on it, which bones move it and when it arrives. Nothing here knows about the page or the graphics
// card, so it runs on a thread of its own (dust-worker.js).
//
// A drawing is 512 units across, and y counts downwards. Its body gets a real relief: a skin blown up over the outline and held down along the ink, so
// that limbs are round and faces have features. And it is engraved, as the figures in the old star atlases are: its grains lie on fine strokes that go
// round the limbs and bend with the relief, close together where it is light, single dots in the shade, and nothing at all in the dark.

export const GRAINS = 65536;      // the same number for every figure, so they can turn into each other
const N = 256, U = 512 / N;       // the relief and the painted light are N by N
const LOOSE = 9000;               // grains that belong to nothing: what the wind carries off
const WIND = [.93, .37];          // which way it blows, on the drawing: away from the light that shapes him
const STEP = .6;                  // how far apart the grains on a line are
export const GAP = 2.35;          // and how far apart the strokes

// The same every time, so that a figure looks the same whenever you meet it
function dice(seed) { return () => { seed = seed + 0x6d2b79f5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const clamp = (v, a = 0, b = 1) => v < a ? a : v > b ? b : v, ease = (a, b, x) => { x = clamp((x - a) / (b - a)); return x * x * (3 - 2 * x); };

// --- Reading ---
// A file: how many strokes, how many outlines, how long they are together (in pairs of bytes), then each line, then the painted light as a WebP picture
export function read(file) {
    const [strokes, rims, long] = new Uint16Array(file, 0, 3), words = new Uint16Array(file, 6, long), bytes = new Int8Array(file, 6, long * 2), lines = []; let at = 0;
    for (let i = 0; i < strokes + rims; i++) {
        const n = words[at], points = new Float32Array(n * 3); let x = words[at + 2] - 4096, y = words[at + 3] - 4096, b = at * 2 + 8;
        points.set([x / 32, y / 32, (bytes[b] & 255) / 16]); b += 2;
        for (let k = 1; k < n; k++, b += 3) { x += bytes[b]; y += bytes[b + 1]; points.set([x / 32, y / 32, (bytes[b + 2] & 255) / 16], k * 3); }
        lines.push(points); at = b + 1 >> 1;
    }
    return { strokes: lines.slice(0, strokes), rims: lines.slice(strokes), picture: new Uint8Array(file, 6 + long * 2) };
}
// A smooth curve through a line's points: x, y, half its width and its direction, every `step` units, starting a little way in
export function* along(line, step, start = 0) {
    const n = line.length / 3, p = (i, k) => line[clamp(i, 0, n - 1) * 3 + k]; let left = start;
    for (let i = 0; i < n - 1; i++) {
        const long = Math.hypot(p(i + 1, 0) - p(i, 0), p(i + 1, 1) - p(i, 1)) || 1e-6;
        for (; left < long; left += step) {
            const t = left / long, a = -.5 * t + t * t - .5 * t ** 3, b = 1 - 2.5 * t * t + 1.5 * t ** 3, c = .5 * t + 2 * t * t - 1.5 * t ** 3, d = -.5 * t * t + .5 * t ** 3;
            yield [a * p(i - 1, 0) + b * p(i, 0) + c * p(i + 1, 0) + d * p(i + 2, 0), a * p(i - 1, 1) + b * p(i, 1) + c * p(i + 1, 1) + d * p(i + 2, 1), p(i, 2) * (1 - t) + p(i + 1, 2) * t, (p(i + 1, 0) - p(i, 0)) / long, (p(i + 1, 1) - p(i, 1)) / long];
        }
        left -= long;
    }
}

// --- The body ---
// How much of each square of the grid is inside the outlines: 0..1
function fill(rims) {
    const inside = new Float32Array(N * N), FINE = 4;
    for (let row = 0; row < N * FINE; row++) {
        const y = (row + .5) / FINE * U, cross = [];
        for (const r of rims) for (let i = 0, n = r.length / 3; i < n; i++) { const j = (i + 1) % n, y0 = r[i * 3 + 1], y1 = r[j * 3 + 1]; if (y0 <= y !== y1 <= y) cross.push((r[i * 3] + (y - y0) / (y1 - y0) * (r[j * 3] - r[i * 3])) / U); }
        cross.sort((a, b) => a - b);
        for (let k = 0; k + 1 < cross.length; k += 2) for (let x = Math.max(0, Math.floor(cross[k])); x < Math.min(N, cross[k + 1]); x++) inside[(row / FINE | 0) * N + x] += Math.max(0, Math.min(cross[k + 1], x + 1) - Math.max(cross[k], x)) / FINE;
    }
    return inside;
}
// A skin blown up over it, from coarse to fine: nothing outside, pushed out evenly inside, and held down where `pull` says. The square root of that is round, like a limb
function* swell(inside, pull) {
    let skin = null, was = 0; const HASTE = 1.7;   // each step goes a little too far, which gets there in a third of the time
    for (const [size, rounds] of [[16, 260], [32, 130], [64, 80], [128, 50], [256, 34]]) {
        const f = N / size, body = new Uint8Array(size * size), hold = new Float32Array(size * size), next = new Float32Array(size * size), push = 2 * f * f;
        for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
            let sum = 0, most = 0; for (let b = 0; b < f; b++) for (let a = 0; a < f; a++) { const i = (y * f + b) * N + x * f + a; sum += inside[i]; if (pull[i] > most) most = pull[i]; }
            const i = y * size + x; body[i] = sum > f * f / 2 && x && y && x < size - 1 && y < size - 1 ? 1 : 0; hold[i] = HASTE / (4 + most * f * f);
            if (skin) next[i] = skin[(y >> 1) * was + (x >> 1)];
        }
        skin = next; was = size;
        for (let k = 0; k < rounds; k++) {
            for (let odd = 0; odd < 2; odd++) for (let y = 1; y < size - 1; y++) for (let i = y * size + 1 + (y + odd & 1); i < y * size + size - 1; i += 2) if (body[i]) skin[i] += (skin[i - 1] + skin[i + 1] + skin[i - size] + skin[i + size] + push) * hold[i] - skin[i] * HASTE;
            if (k % 8 === 7) yield;
        }
        yield;
    }
    for (let i = 0; i < skin.length; i++) skin[i] = Math.sqrt(Math.max(0, skin[i])) * U;
    return skin;
}
function look(grid, x, y) { x = clamp(x / U - .5, 0, N - 1.001); y = clamp(y / U - .5, 0, N - 1.001); const i = x | 0, j = y | 0, u = x - i, v = y - j, o = j * N + i; return (grid[o] * (1 - u) + grid[o + 1] * u) * (1 - v) + (grid[o + N] * (1 - u) + grid[o + N + 1] * u) * v; }

// How deep inside a shape with straight sides a point is. Less than 0 outside. A side along the edge of the drawing doesn't count: there the shape goes on.
// soft: what counts as 1. A corner may have a number of its own for the side that leads to it: [x, y, soft]
function within(shape, x, y, soft = 1) {
    let near = 1e6, inside = false;
    for (let i = 0, j = shape.length - 1; i < shape.length; j = i++) {
        const [ax, ay] = shape[j], [bx, by, own = soft] = shape[i], dx = bx - ax, dy = by - ay; if (ay > y !== by > y && x < dx * (y - ay) / dy + ax) inside = !inside;
        if (ax <= 0 && bx <= 0 || ax >= 512 && bx >= 512 || ay <= 0 && by <= 0 || ay >= 512 && by >= 512) continue;
        const t = clamp(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)), d = ((x - ax - dx * t) ** 2 + (y - ay - dy * t) ** 2) / (own * own); if (d < near) near = d;
    }
    return inside ? Math.sqrt(near) : -Math.sqrt(near);
}
const onward = ([ax, ay], [bx, by], x, y) => clamp(((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2));   // how far a place is on the way from one to the other: 0..1
const box = (shape, wide) => { const xs = shape.map(p => p[0]), ys = shape.map(p => p[1]); return [Math.min(...xs) - wide, Math.min(...ys) - wide, Math.max(...xs) + wide, Math.max(...ys) + wide]; };
const near = (b, x, y) => x > b[0] && y > b[1] && x < b[2] && y < b[3];
// Spreads what is in each square over those `r` squares round it, some times over
function soften(grid, r, times = 3) {
    const line = new Float32Array(N), w = 1 / (2 * r + 1);
    for (let k = 0; k < times * 2; k++) for (let y = 0, d = k % 2 ? N : 1, next = k % 2 ? 1 : N; y < N; y++) { let sum = 0; for (let x = 0; x < N; x++) line[x] = grid[y * next + x * d]; for (let x = -r; x < N; x++) { if (x + r < N) sum += line[x + r]; if (x - r > 0) sum -= line[x - r - 1]; if (x >= 0) grid[y * next + x * d] = sum * w; } }
    return grid;
}

// --- Engraving ---
// Strokes that follow a flow (its direction, for every square of the grid), evenly far apart: each begins beside another one, and ends at the outline or where there is no room for it. Gives back lists of
// points, how far it is from each to the next stroke on its left and on its right, and whether it has run out of room at its beginning and at its end, where a burin would lift
function* engrave(inside, fx, fy, from, tight) {
    const STRIDE = .8, W = Math.ceil(512 / GAP) + 2, first = new Int32Array(W * W).fill(-1), then = [], X = [], Y = [], whose = [], strokes = [];
    const room = (x, y, d) => { const i = x / GAP + 1 | 0, j = y / GAP + 1 | 0, dd = d * d; for (let b = j - 1; b <= j + 1; b++) for (let a = i - 1; a <= i + 1; a++) for (let q = first[b * W + a]; q >= 0; q = then[q]) if ((X[q] - x) * (X[q] - x) + (Y[q] - y) * (Y[q] - y) < dd) return false; return true; };
    const go = (x, y, way, path) => {
        for (let k = 0; k < 800; k++) {
            let a = look(fx, x, y), b = look(fy, x, y), l = way * STRIDE / (Math.hypot(a, b) || 1); const mx = x + a * l / 2, my = y + b * l / 2; a = look(fx, mx, my); b = look(fy, mx, my); l = way * STRIDE / (Math.hypot(a, b) || 1); x += a * l; y += b * l;
            if (x < 2 || y < 2 || x > 510 || y > 510 || look(inside, x, y) < .5) return false; if (!room(x, y, tight(x, y) * .6)) return true; path.push([x, y]);
        }
        return true;
    };
    let steps = 0; const trace = (x, y) => {
        const back = [], on = [[x, y]], a = go(x, y, -1, back), b = go(x, y, 1, on), path = back.reverse().concat(on); if (path.length < 5) return; for (const [x, y] of path) { const o = (y / GAP + 1 | 0) * W + (x / GAP + 1 | 0); then.push(first[o]); first[o] = X.length; X.push(x); Y.push(y); whose.push(strokes.length); } steps += path.length; strokes.push({ path, lifted: [a, b] });
    };
    let done = 0; for (const [x, y] of from) {   // from one, then from what is beside it, until all is full. Then from the next place that is still empty
        if (look(inside, x, y) < .5 || !room(x, y, tight(x, y) * .97)) continue; trace(x, y);
        for (; done < strokes.length; done++) {
            const { path } = strokes[done]; for (let i = 1; i < path.length - 1; i += 3) { const [x, y] = path[i], dx = path[i + 1][0] - path[i - 1][0], dy = path[i + 1][1] - path[i - 1][1], l = tight(x, y) / Math.hypot(dx, dy); for (const side of [l, -l]) { const a = x - dy * side, b = y + dx * side; if (a > 2 && b > 2 && a < 510 && b < 510 && look(inside, a, b) > .5 && room(a, b, l * Math.hypot(dx, dy) * .97)) trace(a, b); } }
            if (steps > 1500) { steps = 0; yield; }
        }
    }
    yield; for (const [n, s] of strokes.entries()) {
        const { path } = s, last = path.length - 1; s.room = new Float32Array(path.length * 2); steps += last;
        for (let k = 0; k <= last; k++) {
            if (k % 2 && k < last) continue; const [x, y] = path[k], [px, py] = path[Math.max(0, k - 1)], [qx, qy] = path[Math.min(last, k + 1)], l = Math.hypot(qx - px, qy - py), dx = (qx - px) / l, dy = (qy - py) / l, i = x / GAP + 1 | 0, j = y / GAP + 1 | 0; let left = GAP * 1.5, right = GAP * 1.5;
            for (let b = j - 1; b <= j + 1; b++) for (let a = i - 1; a <= i + 1; a++) for (let q = first[b * W + a]; q >= 0; q = then[q]) if (whose[q] !== n) { const ex = X[q] - x, ey = Y[q] - y, off = dx * ey - dy * ex; if (Math.abs(ex * dx + ey * dy) < .8) { if (off > 0) { if (off < right) right = off; } else if (-off < left) left = -off; } }
            s.room[k * 2] = left; s.room[k * 2 + 1] = right; if (k > 1 && k % 2 === 0) { s.room[k * 2 - 2] = (left + s.room[k * 2 - 4]) / 2; s.room[k * 2 - 1] = (right + s.room[k * 2 - 3]) / 2; }
        }
        if (steps > 1500) { steps = 0; yield; }
    }
    return strokes;
}

// From a place on the drawing, z units in front of it, to the figure's own frame (js/atlas/grains.js). Seen from the eye its height changes nothing: it slides along the line to it
export function spread(m, away, x, y, z, out, o = 0) {
    const w = x * m[2] + y * m[5] + m[8], deep = z * Math.sqrt(Math.abs(m[0] * m[4] - m[1] * m[3])), k = away * (1 - deep) / w;
    out[o] = (x * m[0] + y * m[3] + m[6]) * k; out[o + 1] = (x * m[1] + y * m[4] + m[7]) * k; out[o + 2] = deep * away; return out;
}

// --- All of it, a little at a time ---
// stars: { x, y, color: [r, g, b], power, dim } on the drawing. links: which of them its lines join, in pairs. rig: its bones and soft parts (rigs.js). map, away: from the drawing to the figure's
// own frame, see spread(). Gives back plain lists of numbers for the graphics card
export function* grow({ strokes, rims }, paint, rig, stars, links, map, away) {
    const random = dice(7), inside = fill(rims); yield;
    // A drawing may hang at an angle, so that he stands upright: from right and up on it to right and up in his own frame, and back
    const long = Math.hypot(map[0], map[1]), cos = map[0] / long, sin = map[1] / long, hung = (a, b) => [a * cos - b * sin, a * sin + b * cos], flat = (a, b) => [a * cos + b * sin, b * cos - a * sin];
    // Every drawing is brought to the same strength: how light it is, measured against its own light parts
    const tones = []; for (let i = 0; i < paint.length; i += 3) if (inside[i] > .5) tones.push(paint[i]); tones.sort((a, b) => a - b); const white = tones[tones.length * .85 | 0] * 1.03;
    // They are painted in flat patches, whose edges would cut through a round body. So most of the light is a softer version of it, but not where we painted it ourselves
    const wide = soften(Float32Array.from(paint, (v, i) => v * inside[i]), 6), cover = soften(inside.slice(), 6), soft = wide.map((v, i) => { const k = rig.painted ? .28 + .6 * ease(-3, 3, within(rig.painted, (i % N + .5) * U, ((i / N | 0) + .5) * U)) : .28; v = (v / Math.max(cover[i], .02) * (1 - k) + paint[i] * k) / white; return v > .9 ? .9 + .3 * (1 - Math.exp((.9 - v) / .3)) : v; }), shade = (x, y) => look(soft, x, y);
    // Where the ink is: how far from the edge of the nearest stroke, up to 4 units
    const FINE = 1024, HALO = 4, ink = new Float32Array(FINE * FINE).fill(HALO), pull = new Float32Array(N * N); let n = 0;
    for (const s of strokes) for (const [x, y, r] of along(s, .7)) {
        const reach = HALO + r, x1 = Math.min(FINE, (x + reach) * 2), y1 = Math.min(FINE, (y + reach) * 2);
        for (let j = Math.max(0, (y - reach) * 2 | 0); j < y1; j++) for (let i = Math.max(0, (x - reach) * 2 | 0); i < x1; i++) { const d = Math.hypot(i / 2 + .25 - x, j / 2 + .25 - y) - r, o = j * FINE + i; if (d < ink[o]) ink[o] = d; }
        const o = (clamp(y / U, 0, N - 1) | 0) * N + (clamp(x / U, 0, N - 1) | 0); pull[o] = Math.max(pull[o], .5 + r * .5); if (++n % 1500 === 0) yield;
    }
    const inkless = (x, y) => ink[(clamp(y * 2, 0, FINE - 1) | 0) * FINE + (clamp(x * 2, 0, FINE - 1) | 0)];
    const whole = yield* swell(inside, new Float32Array(N * N)), parts = yield* swell(inside, pull), high = whole.map((v, i) => v * .45 + parts[i] * .8), lift = new Float32Array(N * N);
    for (const { shape, up, soft = 14 } of rig.near ?? []) { const b = box(shape, soft); for (let y = Math.max(0, b[1] / U | 0); y < Math.min(N, b[3] / U); y++) for (let x = Math.max(0, b[0] / U | 0); x < Math.min(N, b[2] / U); x++) lift[y * N + x] += up * ease(-soft, soft, within(shape, (x + .5) * U, (y + .5) * U)); }
    yield;
    // Where the old drawings stop in the middle of an animal it dissolves into dust. 1: all there
    const there = (x, y) => { let k = 1; for (const { from, to } of rig.fade ?? []) k = Math.min(k, 1 - ease(0, 1, onward(from, to, x, y))); return k; };
    // Close to the outline the body turns away, and which way is known better from the line than from the relief: for every 2 units, the nearest bit of outline and which way is out there
    const outward = (x, y, dx, dy) => look(inside, x - dy * 3, y + dx * 3) > look(inside, x + dy * 3, y - dx * 3) ? -1 : 1, BAND = 9, brink = new Float32Array(N * N).fill(BAND), out = new Float32Array(N * N * 2);
    for (const l of rims) for (const [x, y, , dx, dy] of along(l, 1.2)) {
        const side = outward(x, y, dx, dy); for (let j = Math.max(0, (y - BAND) / U | 0); j < Math.min(N, (y + BAND) / U); j++) for (let i = Math.max(0, (x - BAND) / U | 0); i < Math.min(N, (x + BAND) / U); i++) { const d = Math.hypot((i + .5) * U - x, (j + .5) * U - y), o = j * N + i; if (d < brink[o]) { brink[o] = d; out[o * 2] = -dy * side; out[o * 2 + 1] = dx * side; } }
    }
    yield;
    // How far it stands out. Close to the outline that comes from how far in a place is, because the relief is made of squares, whose corners would show as teeth on a limb that tilts
    const rise = (x, y) => { const d = look(brink, x, y), z = look(high, x, y), up = look(lift, x, y); if (d >= 4) return up + z; const o = (clamp(y / U, 0, N - 1) | 0) * N + (clamp(x / U, 0, N - 1) | 0), a = x - out[o * 2] * (4 - d), b = y - out[o * 2 + 1] * (4 - d), k = ease(2.4, 3.6, look(brink, a, b)); return up + z * (1 - k) + look(high, a, b) * Math.sqrt(d / 4) * k; };
    // Which way the body faces, and the light of its own stars on it
    const facing = (x, y) => { const e = 1.8, gx = (look(high, x + e, y) - look(high, x - e, y)) / (2 * e), gy = (look(high, x, y + e) - look(high, x, y - e)) / (2 * e), l = 1 / Math.hypot(gx, gy, 1), i = clamp(x / U, 0, N - 1) | 0, j = clamp(y / U, 0, N - 1) | 0, o = j * N + i; let nx = -gx * l, ny = gy * l;
        if (brink[o] < BAND) { const t = clamp(look(brink, x, y) / BAND), k = 1 - ease(.15, 1, t), lean = Math.sqrt(1 - t * t * .8) * .96; nx += (out[o * 2] * lean - nx) * k; ny += (-out[o * 2 + 1] * lean - ny) * k; }
        return [nx, ny, Math.sqrt(Math.max(.01, 1 - nx * nx - ny * ny))]; };
    // The stars are his lamps: each lights what is round it, a long way out, in its own colour. The reddest are like embers: pure red would turn pink where it meets white and blue
    const boost = clamp((.62 / Math.max(...stars.map(s => s.power))) ** .75, 1, 1.9);   // the faint constellations' stars count for more
    const lamps = stars.map(s => { const m = (s.color[0] + s.color[1] + s.color[2]) / 3, power = s.power * boost * (s.dim ?? 1), reach = 30 + 34 * power; const deep = s.color.map(c => Math.max(0, m + (c - m) * 2.3) * 1.8 * power); deep[1] = Math.max(deep[1], deep[0] * .28); return { ...s, deep, high: rise(s.x, s.y) + 15 + 10 * power, near: 1 / (reach * reach), far: 1 / (reach * reach * 16) }; });
    const starlight = (x, y, z, [nx, ny, nz], out) => {
        out[0] = out[1] = out[2] = 0;
        for (const s of lamps) { const dx = s.x - x, dy = s.y - y, dz = s.high - z, dd = dx * dx + dy * dy + dz * dz, end = 1 - dd * s.far; if (end <= 0) continue; const lit = nx * dx - ny * dy + nz * dz; if (lit <= 0) continue; const e = lit / Math.sqrt(dd) / (1 + dd * s.near) * end * end; out[0] += s.deep[0] * e; out[1] += s.deep[1] * e; out[2] += s.deep[2] * e; }
        return out;
    };
    const [kx, ky] = flat(-.52, .62), glow = [0, 0, 0], bright = new Float32Array(N * N), glows = [0, 1, 2].map(() => new Float32Array(N * N));   // how light each place is, for how close together the grains lie
    for (let y = 0; y < N; y++) { for (let x = 0; x < N; x++) { const o = y * N + x; if (inside[o] > 0 || brink[o] < 5) { const X = (x + .5) * U, Y = (y + .5) * U, f = facing(X, Y); starlight(X, Y, rise(X, Y), f, glow); for (let k = 0; k < 3; k++) glows[k][o] = glow[k]; bright[o] = Math.max(0, f[0] * kx + f[1] * ky + f[2] * .58) ** 1.7 + (glow[0] + glow[1] + glow[2]) * .33; } } if (y % 24 === 23) yield; }

    // Which bones hold a place: the one that does most, two more, and how much of it those have. Each lies over the ones before it, and where its shape is soft they show through
    const bones = rig.bones.map((b, i) => { const soft = b.soft ?? 9; return { ...b, i, soft, box: b.shape && box(b.shape, Math.max(soft, ...b.shape.map(p => p[2] ?? 0))) }; }), hold = [0, 0, 0, 0, 0], who = [], much = [];
    const held = (x, y, stars = false) => {
        let n = 1; who[0] = 0; much[0] = 1; x = clamp(x, .5, 511.5); y = clamp(y, .5, 511.5);
        for (const b of bones) if (b.shape && !(stars && b.starless) && near(b.box, x, y)) { const w = ease(-1, 1, within(b.shape, x, y, b.soft)) * (b.from ? 1 - onward(b.from, b.to, x, y) : 1); if (w >= 1) { n = 1; who[0] = b.i; much[0] = 1; } else if (w > 0) { for (let k = 0; k < n; k++) much[k] *= 1 - w; who[n] = b.i; much[n++] = w; } }
        let all = 0; for (let k = 0; k < 3; k++) { let best = 0; for (let i = 1; i < n; i++) if (much[i] > much[best]) best = i; const w = n > 0 ? Math.max(0, much[best]) : 0; hold[k ? k * 2 - 1 : 0] = who[best]; if (k) hold[k * 2] = w; all += w; much[best] = -1; }
        hold[2] /= all; hold[4] /= all; return hold;
    }, third = (lag = 0) => hold[3] * 512 + Math.round(hold[4] * 511) + lag;   // the last bone, how much of it and a time below one second, in one number
    // Which way the strokes run: across the light, but across a limb where there is one, and they rise with the relief as hoops do. Each bone's part of the body is measured to see how long it is, and which way
    const water = rig.flow ? box(rig.flow.shape, 0) : null, wet = (x, y) => water && near(water, x, y) && within(rig.flow.shape, x, y) > 0, [ax, ay] = flat(.574, -.819), part = new Uint8Array(N * N * 3), sums = bones.map(() => [0, 0, 0, 0, 0, 0]), vx = new Float32Array(N * N), vy = new Float32Array(N * N);
    for (let y = 0; y < N; y += 2) { for (let x = 0; x < N; x += 2) { const o = y * N + x; if (inside[o] + inside[o + 1] + inside[o + N] < .5) continue; const X = (x + 1) * U, Y = (y + 1) * U; held(X, Y); part.set([hold[0], hold[1], hold[2] * 255], o * 3); const m = sums[hold[0]]; m[0]++; m[1] += X; m[2] += Y; m[3] += X * X; m[4] += X * Y; m[5] += Y * Y; } if (y % 32 === 0) yield; }
    const ways = []; for (const b of bones) {
        const [n, x, y, xx, xy, yy] = sums[b.i], parent = ways[b.on ?? 0] ?? [ax, -ay]; let [a, c] = [ax, -ay], k = 0; if (n > 6) { const p = xx / n - (x / n) ** 2, q = xy / n - x * y / n / n, r = yy / n - (y / n) ** 2, t = .5 * Math.atan2(2 * q, p - r), d = Math.hypot((p - r) / 2, q), slim = 1 - Math.sqrt(Math.max(0, (p + r) / 2 - d) / ((p + r) / 2 + d)); a = Math.cos(t); c = Math.sin(t); k = ease(.38, .66, slim) * .86; if (a * parent[0] + c * parent[1] < 0) { a = -a; c = -c; } }
        if (b.etch !== undefined) { a = Math.cos(b.etch * Math.PI / 180); c = -Math.sin(b.etch * Math.PI / 180); k = 1; } a = ax * (1 - k) + a * k; c = -ay * (1 - k) + c * k; const l = Math.hypot(a, c) || 1; ways.push([a / l, c / l]);
    }
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const o = y * N + x, q = ((y & ~1) * N + (x & ~1)) * 3; if (inside[o] <= 0) continue; const a = ways[part[q]], b = ways[part[q + 1]], k = part[q + 2] / 255; vx[o] = a[0] * (1 - k) + b[0] * k; vy[o] = a[1] * (1 - k) + b[1] * k; if (wet((x + .5) * U, (y + .5) * U)) { vx[o] = 1; vy[o] = 0; } }
    soften(vx, 2); yield; soften(vy, 2); yield;
    const form = soften(high.map((v, i) => v + lift[i]), 1, 2), LEAN = .95; yield;
    for (let y = 1; y < N - 1; y++) for (let x = 1; x < N - 1; x++) { const o = y * N + x, l = Math.hypot(vx[o], vy[o]); if (!l) continue; const gx = (form[o + 1] - form[o - 1]) / (2 * U), gy = (form[o + N] - form[o - N]) / (2 * U), k = LEAN / Math.sqrt(1 + (gx * gx + gy * gy) * 1.5), a = vx[o] / l - gx * k, b = vy[o] / l - gy * k; vx[o] = b; vy[o] = -a; }
    soften(vx, 1, 1); soften(vy, 1, 1); yield;

    // The grains. First those on lines: x, y, what they are, how bright, and about their line: which way it runs, how it curves, its number, and how far it goes back from here and on
    const BODY = 0, INK = 1, RIM = 2, DRIFT = 3, WATER = 4, X = new Float32Array(GRAINS), Y = new Float32Array(GRAINS), turned = new Float32Array(GRAINS * 2), what = new Uint8Array(GRAINS), light = new Float32Array(GRAINS), rank = new Float32Array(GRAINS), run = new Float32Array(GRAINS * 6); let count = 0;
    const put = (x, y, kind, b, dx = WIND[0], dy = WIND[1], bend = 0, number = random(), ago = 60, more = ago) => { if (count >= GRAINS || kind !== DRIFT && rig.fade && random() > there(x, y) ** 1.5) return; X[count] = x; Y[count] = y; what[count] = kind; light[count] = b; run.set([dx, dy, bend, number, ago, more], count * 6); rank[count++] = random(); };
    for (const s of strokes) { const number = random(); for (const [x, y, r, dx, dy] of along(s, STEP, random() * STEP)) { const o = (random() - .5) * .14; put(x - dy * o, y + dx * o, INK, Math.min(1, .42 + r * .42), dx, dy, 0, number, 14); } }
    yield;
    for (const r of rims) for (const [x, y, , dx, dy] of along(r, STEP, random() * STEP)) { const o = (random() + random() + random() - 1.5) * .5, side = outward(x, y, dx, dy); turned[count * 2] = -dy * side; turned[count * 2 + 1] = dx * side; put(x - dy * o, y + dx * o, RIM, 1, dx, dy, 0, 0, 14); }
    yield;
    // Then the body, dealt out along the strokes. How many a place gets is how light it is, and a stroke is as wide
    const lined = count, enough = GRAINS - LOOSE - lined, body = []; for (let i = 0; i < N * N; i++) if (inside[i] > .1) body.push(i);
    const from = body.map(i => [whole[i], (i % N + .5) * U, ((i / N | 0) + .5) * U]).sort((a, b) => b[0] - a[0]).map(([, x, y]) => [x, y]), rare = rig.fine ? box(rig.fine, 0) : null, tight = (x, y) => rare && near(rare, x, y) && within(rig.fine, x, y) > 0 ? GAP * .84 : GAP; yield;
    const cut = yield* engrave(inside, vx, vy, from, tight), dealt = []; let all = 0;
    for (const [i, { path, lifted, room }] of cut.entries()) { const n = path.length; for (let k = 0; k < n; k++) {
        const [x, y] = path[k]; if (inkless(x, y) < .45 || stars.some(s => (s.x - x) ** 2 + (s.y - y) ** 2 < (1 + 2 * s.power) ** 2)) continue; const p = shade(x, y), b = Math.min(1.2, look(bright, x, y) * p * (.35 + .65 * p)), lift = (lifted[0] ? ease(-1, 7, k) : 1) * (lifted[1] ? ease(-1, 7, n - 1 - k) : 1), w = (.07 + 1.05 * b ** .85) * (.25 + .75 * lift) * (room[k * 2] + room[k * 2 + 1]) / 2 / GAP; all += w; dealt.push([i, k, all, b * lift]);
    } if (i % 60 === 59) yield; }
    let next = random() * all / enough; const numbers = cut.map(() => random()); for (const [i, k, upto, b] of dealt) while (next < upto && count - lined < enough) {
        next += all / enough * (.8 + .4 * random()); const { path, room } = cut[i], n = path.length, [x, y] = path[k], [px, py] = path[Math.max(0, k - 2)], [qx, qy] = path[Math.min(n - 1, k + 2)], l = Math.hypot(qx - px, qy - py) || 1, dx = (qx - px) / l, dy = (qy - py) / l, [rx, ry] = path[Math.max(0, k - 5)], [sx, sy] = path[Math.min(n - 1, k + 5)];
        const bend = ((x - rx) * (sy - y) - (y - ry) * (sx - x)) / Math.max(1, Math.hypot(x - rx, y - ry) * Math.hypot(sx - x, sy - y)) / 4, e = random() + random() - 1, o = e * room[k * 2 + (e > 0 ? 1 : 0)] * Math.min(.5, .1 + .42 * b), a = (random() - .5) * .8, X = x + dx * a - dy * o, Y = y + dy * a + dx * o; put(X, Y, wet(X, Y) ? WATER : BODY, 1, dx, dy, bend, numbers[i], k * .8, (n - 1 - k) * .8);
    }
    // And the drift: a wind from where the light is wears him away, so most of it trails off the edges on the far side
    const edge = [], [bx, by] = flat(WIND[0], -WIND[1]), lees = [bx, -by]; for (const r of rims) for (const [x, y, , dx, dy] of along(r, 3)) { if (there(x, y) < .2) continue; const side = outward(x, y, dx, dy); edge.push([x, y, -dy * side, dx * side]); }
    while (count < GRAINS) {
        const [x, y, nx, ny] = edge[random() * edge.length | 0], lee = nx * lees[0] + ny * lees[1]; if (random() > .10 + .9 * Math.max(0, lee)) continue;
        const far = -Math.log(1 - random() * .985), blown = far * (3 + 26 * Math.max(0, lee)), off = (random() - .3) * 5; put(x + lees[0] * blown + nx * off, y + lees[1] * blown + ny * off, DRIFT, Math.exp(-far * .55), ...lees); if (count % 4000 === 0) yield;
    }

    // What each one carries. They are shuffled, for each will become some grain of the next figure
    const order = Uint32Array.from({ length: GRAINS }, (_, i) => i).sort((a, b) => rank[a] - rank[b]); yield;
    const rest = new Float32Array(GRAINS * 4), way = new Uint8Array(GRAINS * 4), bone = new Uint8Array(GRAINS * 4), lit = new Uint8Array(GRAINS * 4), more = new Uint8Array(GRAINS * 4), line = new Uint8Array(GRAINS * 4);
    const cloth = (rig.cloth ?? []).map(c => ({ ...c, box: box(c.shape, 10) })), late = rig.late && box(rig.late, 0);
    const sway = (x, y) => { let most = 0; for (const c of cloth) if (near(c.box, x, y)) { const t = onward(c.from, c.to, x, y); most = Math.max(most, c.much * t * (.35 + .65 * t) * ease(-6, 6, within(c.shape, x, y))); } return most; };
    const carry = (x, y, out) => {   // how soon it comes: those by the stars and lines first
        let line = 1e9, d1 = 1e9, d2 = 1e9, who = 0; stars.forEach((s, i) => { const d = Math.hypot(s.x - x, s.y - y); if (d < d1) { d2 = d1; d1 = d; who = i; } else if (d < d2) d2 = d; });
        for (const [i, j] of links) { const a = stars[i], b = stars[j], dx = b.x - a.x, dy = b.y - a.y, t = clamp(((x - a.x) * dx + (y - a.y) * dy) / (dx * dx + dy * dy)); line = Math.min(line, Math.hypot(x - a.x - dx * t, y - a.y - dy * t)); }
        out[0] = who; out[1] = (1 - (d1 / d2) ** 2) * Math.exp(-((d1 / 105) ** 2)); out[2] = clamp(Math.min(line * 1.2, d1 * .8) / 105) * .72 + (late && near(late, x, y) ? .26 * ease(0, 10, within(rig.late, x, y)) : 0); return out;
    };
    const thin = clamp(.51 * body.length * U * U / (count - lined - LOOSE), .3, 1.3), c3 = [0, 0, 0],   // thin: where the grains lie closer than on Orion each gives less light, so that all figures are as bright
        tint = c => Math.round(255 * Math.sqrt(clamp(c / 4)));
    for (let k = 0; k < GRAINS; k++) {
        const i = order[k], x = X[i], y = Y[i], kind = what[i], f = kind === RIM ? [turned[i * 2] * .93, -turned[i * 2 + 1] * .93, .37] : facing(x, y), z = rise(x, y), o = k * 4, spark = random(), p = shade(x, y);
        held(x, y); carry(x, y, c3); if (kind === DRIFT) starlight(x, y, z, f, glow); else for (let c = 0; c < 3; c++) glow[c] = look(glows[c], x, y);
        // Every now and then there is a bright one. In the strokes they are nearly alike, or the strokes would fall apart
        const many = kind === DRIFT ? .5 + .3 / (1.03 - spark) ** .47 : .8 + .2 * (.5 + .3 / (1.03 - spark) ** .47), crease = .5 + .5 * Math.min(1, inkless(x, y) / 3.2), self = kind === BODY || kind === WATER ? p * p * many * crease * thin * there(x, y) : kind === INK ? light[i] * (.8 + .4 * spark) : kind === RIM ? .4 + 1.1 * spark * spark : light[i] * many * .3;
        spread(map, away, x, y, kind === DRIFT ? z + (random() - .5) * 46 : z, rest, o); rest[o + 3] = third(kind === DRIFT ? .06 + .3 * random() : kind === BODY || kind === WATER ? .02 * random() + (spark > .9 ? .08 * random() : 0) : 0);   // and how many seconds it is behind when the body moves
        const [fx, fy] = hung(f[0], f[1]), [dx, dy, bend, number, gone, left] = run.subarray(i * 6, i * 6 + 6), out1 = dx * (x - stars[c3[0]].x) + dy * (y - stars[c3[0]].y) < 0 ? -1 : 1, [lx, ly] = hung(dx * out1, -dy * out1);   // a line grows away from its star
        line[o] = (Math.atan2(ly, lx) / 6.28319 + 1) * 255 % 255; line[o + 1] = 128 - clamp(bend * out1 / .08, -1, 1) * 127; line[o + 2] = number * 255; line[o + 3] = Math.min(64, out1 > 0 ? gone : left) * 3.98;
        way[o] = fx * 127 + 128; way[o + 1] = fy * 127 + 128; way[o + 2] = kind * 40; way[o + 3] = random() * 255;
        bone[o] = hold[0]; bone[o + 1] = hold[1]; bone[o + 2] = hold[2] * 255; bone[o + 3] = c3[0];
        lit[o] = tint(glow[0]); lit[o + 1] = tint(glow[1]); lit[o + 2] = tint(glow[2]); lit[o + 3] = tint(self);
        more[o] = 255 * clamp(c3[2] + (kind === DRIFT ? .1 : .13 * number + .02) * (random() * .2 + .8)); more[o + 1] = 255 * c3[1]; more[o + 2] = 255 * clamp(sway(x, y) / 16 + (kind === DRIFT ? .25 + .2 * random() : 0)); more[o + 3] = random() * 255;
        if (k % 1200 === 1199) yield;
    }
    // The body itself, dim and whole: a net over it, whose corners carry the same things
    const NET = 128, V = 512 / NET, at = new Int32Array((NET + 1) ** 2).fill(-1), corners = [], faces = [], want = (i, j) => { const o = j * (NET + 1) + i; if (at[o] < 0) { at[o] = corners.length; corners.push([i * V, j * V]); } return at[o]; };
    for (let j = 0; j < NET; j++) for (let i = 0; i < NET; i++) { let some = 0; for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 1]]) some = Math.max(some, look(whole, (i + a) * V, (j + b) * V)); if (some > .5) { const a = want(i, j), b = want(i + 1, j), c = want(i, j + 1), d = want(i + 1, j + 1); faces.push(a, c, b, b, c, d); } }
    const M = corners.length, net = { rest: new Float32Array(M * 4), way: new Uint8Array(M * 4), bone: new Uint8Array(M * 4), lit: new Uint8Array(M * 4), more: new Uint8Array(M * 4), guide: new Float32Array(M).fill(-1), faces: new Uint16Array(faces) };
    corners.forEach(([x, y], k) => {
        const o = k * 4, f = facing(x, y); held(x, y); carry(x, y, c3); starlight(x, y, rise(x, y), f, glow);
        spread(map, away, x, y, rise(x, y) - .8, net.rest, o); net.rest[o + 3] = third(); const [fx, fy] = hung(f[0], f[1]); net.way.set([fx * 127 + 128, fy * 127 + 128, 0, 127.5], o); net.bone.set([hold[0], hold[1], hold[2] * 255, c3[0]], o);
        net.lit.set([tint(glow[0]), tint(glow[1]), tint(glow[2]), tint(shade(x, y) * look(inside, x, y))], o); net.more.set([255 * c3[2], 255 * c3[1], 255 * sway(x, y) / 16, 255 * ease(1, 13, look(whole, x, y)) * there(x, y)], o);
    });
    // Each corner goes along with the grain nearest to it, so the net is always where the dust is: behind on a quick limb, parted by a finger, lifted by a ring. Those grains all follow their limb equally fast
    const closest = new Float32Array(M).fill(1e9);
    for (let k = 0; k < GRAINS; k++) if (what[order[k]] === BODY) {
        const x = X[order[k]], y = Y[order[k]], c = at[Math.round(y / V) * (NET + 1) + Math.round(x / V)]; if (c === undefined || c < 0 || net.bone[c * 4] !== bone[k * 4]) continue;
        const d = (x - corners[c][0]) ** 2 + (y - corners[c][1]) ** 2; if (d < closest[c]) { closest[c] = d; net.guide[c] = k; }
    }
    for (let i = 0; i < 24; i++) { const was = net.guide.slice(); corners.forEach(([x, y], c) => { if (was[c] < 0) for (const [a, b] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) { const n = at[(y / V + b) * (NET + 1) + x / V + a]; if (n >= 0 && was[n] >= 0 && (i > 5 || net.bone[n * 4] === net.bone[c * 4])) net.guide[c] = was[n]; } }); }   // where there are none it asks its neighbours
    for (const k of net.guide) if (k >= 0) rest[k * 4 + 3] = Math.floor(rest[k * 4 + 3]) + .01;
    yield;
    // How far off it each place is, in units: for knowing when you point at it
    const off = new Float32Array(N * N); for (let i = 0; i < off.length; i++) off[i] = inside[i] > .3 ? 0 : 1e4;
    for (const [from, to, d] of [[1, N, 1], [N - 2, -1, -1]]) for (let y = from; y !== to; y += d) for (let x = from; x !== to; x += d) { const i = y * N + x, l = i - d, u = i - d * N; off[i] = Math.min(off[i], off[l] + U, off[u] + U, off[u - d] + U * 1.41, (x + 1 < N && x > 0 ? off[u + d] : 1e4) + U * 1.41); }
    // Where its stars and the joints of its bones are, and which bones hold the stars
    const heart = new Float32Array(stars.length * 3), grip = new Uint8Array(stars.length * 4), joints = new Float32Array(rig.bones.length * 3);
    stars.forEach((s, i) => { spread(map, away, s.x, s.y, look(inside, s.x, s.y) > .3 ? rise(s.x, s.y) + 3 : 0, heart, i * 3); held(s.x, s.y, true); grip.set([hold[0], hold[1], hold[2] / (1 - hold[4]) * 255], i * 4); });
    rig.bones.forEach((b, i) => { if (b.at) spread(map, away, ...b.at, rise(...b.at) * .5, joints, i * 3); });
    return { rest, way, bone, lit, more, line, net, off, heart, grip, joints };
}
