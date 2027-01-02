// follow.js — works out where your hand is at this moment, from pictures that are already old.
//
// A webcam sends 15 to 30 pictures a second, each a few hundredths of a second late, and what is found in them trembles.
// The screen wants a place for the hand 60 to 120 times a second. So this keeps an idea of where the hand is, how fast it
// goes and whether it is speeding up (a Kalman filter), and carries it on from the newest picture to now.
// It only does sums on lists of numbers, and knows nothing of the page, so it can be tried out without a camera.

const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), mix = (a, b, t) => a + (b - a) * t, step = (a, b, x) => { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };

// Found by trying thousands of values on recordings of a moving hand, in good light and bad, at 15 and at 30 pictures a second
export const KNOBS = {
    push: 0.45,                           // seconds a change of speed lasts, if nothing more is seen of it
    calm: 1.4, lively: 80, learn: 0.6,    // how suddenly a hand may change its speed: at rest, at its liveliest, and how quickly it is believed to have livened up
    quiet: 0.0007, loud: 0.004, trust: 1.95,   // how much the points tremble, in picture heights: at the least, at the most, and as a multiple of what is measured
    behind: 0.95,                         // it is shown this share of a picture's time late. Lower = nearer to your hand, but it shoots past more when you stop
    most: 2, brake: 0.14,                 // carried on for this many pictures at the most, and then brought to rest in about this many seconds
    ahead: 1.05, slack: 0.5, room: 1.2,   // but no further than this many times the way it has just gone, give or take `slack` palm lengths a second, and hardly more than `room` palm lengths. A quick hand soon stops, often while a picture is missing, and would fly on
    slow: 0.22, quick: 0.48, rest: 0.16,  // in palm lengths a second: below the first the hand is standing still, so only what stays true for `rest` seconds moves it. Above the second it is on its way
    glide: 42,                            // how quickly it makes up for what a new picture changes, per second
    agree: 0.3, part: 0.25,               // after a missing picture the old idea has to fit this well, or it starts again from there with this share of the speed it had on the way
    gap: 0.2, jump: 1.3,                  // after more than `gap` seconds it starts again from rest. And a place more than `jump` palm lengths off isn't believed until it has been seen twice
};

// Follows a few numbers at once, such as x and y. All of them in picture heights
export function follower(knobs) {
    const { push, calm, lively, learn, quiet, loud, trust, behind, most, brake, ahead, slack, room, slow, quick, rest, glide, agree, part, gap, jump } = { ...KNOBS, ...knobs };
    let x = null, P, still, taken = 0, shown = 0, change = calm, size = 0.2, each = 1 / 30, tremble = 0.001, past = [], odd = 0, seen, lately = 0, out = null, speed, off, offSpeed;
    const begin = (z, share = 0) => { x = z.map((p, i) => [p, share && (p - x[i][0]) * share, 0]); still = [...z]; P = [[tremble ** 2, 0, 0], [0, 1, 0], [0, 0, 25]]; past = [z]; };
    // Place, speed and change of speed, dt seconds on
    const carry = ([p, v, a], dt) => { const e = Math.exp(-dt / push); return [p + v * dt + a * push * push * (e - 1 + dt / push), v + a * push * (1 - e), a * e]; };
    const pace = () => Math.hypot(...x.map(c => c[1])) / size;

    function believe(z, dt) {
        const e = Math.exp(-dt / push), F = [[1, dt, push * push * (e - 1 + dt / push)], [0, 1, push * (1 - e)], [0, 0, e]], w = 2 * change * change / push, d2 = dt * dt, d3 = d2 * dt;
        const A = F.map(f => [0, 1, 2].map(j => f[0] * P[0][j] + f[1] * P[1][j] + f[2] * P[2][j])), M = A.map(a => F.map(f => a[0] * f[0] + a[1] * f[1] + a[2] * f[2]));
        [[d3 * d2 / 20, d2 * d2 / 8, d3 / 6], [d2 * d2 / 8, d3 / 3, d2 / 2], [d3 / 6, d2 / 2, dt]].forEach((g, i) => g.forEach((v, j) => { M[i][j] += w * v; }));
        const S = M[0][0] + Math.max(tremble * trust, quiet) ** 2, K = M.map(m => m[0] / S); let missed = 0;
        x = x.map((c, i) => { const y = carry(c, dt), by = z[i] - y[0]; missed += by * by; return y.map((v, k) => v + K[k] * by); });
        P = M.map((m, i) => m.map((v, j) => v - K[i] * M[0][j]));
        change = clamp(change * Math.exp(learn * clamp(Math.log(Math.max(missed / z.length / S, 1e-3)), -1.2, 2.4)), calm, lively);   // more surprised than it should be: the hand is livelier than thought
        const k = 1 - Math.exp(-dt / Math.max(rest * (1 - step(slow, quick, pace())), 1e-6)); x.forEach((c, i) => { still[i] += (c[0] - still[i]) * k; });
    }
    // How much the points tremble by themselves: a third of the time they are nearer than this to going straight on
    function listen(z) {
        past.push(z); if (past.length > 3) past.shift(); if (past.length < 3) return;
        const bent = Math.hypot(...z.map((p, i) => p - 2 * past[1][i] + past[0][i])) / Math.sqrt(6 * z.length) / 0.668;
        tremble = clamp(tremble * (bent > tremble ? 1.01 : 0.982), quiet / trust, loud / trust);
    }
    // Where it is at t, and how fast it goes
    function guess(t) {
        const d = (t - taken) / 1000 - behind * each, far = most * each, k = Math.exp(-Math.max(0, d - far) / brake), h = clamp(d, -each, far) + brake * (1 - k), going = step(slow, quick, pace());
        const there = x.map(c => carry(c, h)), lead = Math.hypot(...there.map(([p], i) => p - x[i][0])), long = Math.min(lead, ahead * (lately + slack * size) * Math.abs(h)), q = lead && long / lead / Math.hypot(1, long / (room * size));
        return there.map(([p, v], i) => [mix(still[i], mix(x[i][0], p, q), going), v * q * going * k]);
    }
    return {
        // What was found in the picture taken at `when`, in ms. `palm` is how long the palm looks in it
        see(z, when, palm) {
            const dt = clamp((when - taken) / 1000, 0.004, 0.5); size = palm;
            if (!x) { begin(z); seen = z; taken = when; return; }
            const away = f => Math.hypot(...z.map((p, i) => p - f(x[i]))), missed = away(c => carry(c, dt)[0]), moved = away(c => c[0]), skipped = dt > 1.5 * each, lost = skipped && dt > gap, far = Math.min(missed, moved) > jump * size;
            if (far && !lost && !odd++) return; odd = 0;
            lately = Math.hypot(...z.map((p, i) => p - seen[i])) / dt; seen = z; taken = when; each += lost ? (Math.min(dt, 0.08) - each) * 0.02 : (dt - each) * 0.1;
            if (far || skipped && moved > 0.1 * size && missed > agree * moved) { begin(z, far || lost ? 0 : part / dt); change = lively; }
            else { if (skipped) past = []; listen(z); believe(z, dt); }   // a missing picture is only a longer step
            if (out) { const g = guess(shown); off = g.map(([p], i) => out[i] - p); offSpeed = g.map(([, v], i) => speed[i] - v); }
        },
        // Where it is now. What the last picture changed is made up for little by little, so neither the place nor the speed ever jumps
        at(now) {
            const g = guess(now), dt = Math.max(0, now - shown) / 1000, m = Math.exp(-glide * dt); shown = now;
            if (!out) { off = g.map(() => 0); offSpeed = g.map(() => 0); }
            off.forEach((o, i) => { const c = offSpeed[i] + glide * o; off[i] = (o + c * dt) * m; offSpeed[i] = (offSpeed[i] - c * glide * dt) * m; });
            speed = g.map(([, v], i) => v + offSpeed[i]); return out = g.map(([p], i) => p + off[i]);
        },
        get last() { return out; },   // where it was last shown
        reset() { x = out = null; change = calm; odd = 0; },
    };
}

// The shape of your hand by itself: its 21 joints as they lie round the palm, however you hold or turn it. Moving the whole hand
// therefore doesn't change them, and they can be smoothed without anything lagging behind
const PALM = [0, 5, 9, 13, 17], TIPS = [4, 8, 12, 16, 20], CALM = 0.2, LIVELY = 0.85, SAME = 0.012, OTHER = 0.09, DEEP = 0.35, EASE = 45;   // how much of a change it takes over from one picture: of one below SAME palm lengths, of one above OTHER, and of a change in depth. And how quickly it eases there, per second
const SMEARED = [0.05, 0.13], STILL = 0.05;   // a quick hand is a smear in the picture: its palm looks wider, and a finger can disappear as if it were folded. A smear shorter than the first of these, in palm lengths, does no harm; one longer than the second isn't believed, and the shape takes over only this share of it
export function shaper() {
    let q = null, now = null, whole = 1, was = null, old = null;
    // How far the hand went since the last picture, in all and by itself: one that comes nearer also goes outwards in the picture, by as much as it grows. A smear makes the palm longer or wider, nearer makes it both. And nobody knows how far a hand went that has only just come
    function way(middle, points) {
        const sides = [[0, 9], [5, 17]].map(([a, b]) => Math.hypot(points[a][0] - points[b][0], points[a][1] - points[b][1]) || 1e-6), before = was; was = { middle, sides }; if (!before) return [0, Infinity];
        const [a, b] = sides.map((s, i) => s / before.sides[i]), grown = a > 1 && b > 1 ? Math.min(a, b) : a < 1 && b < 1 ? Math.max(a, b) : 1;
        const [all, own] = [1, grown].map(k => Math.hypot(...middle.map((m, i) => m - before.middle[i] * k))); return [all, Math.min(all, own)];
    }
    const spread = () => PALM.reduce((s, i) => s + q[i][0] ** 2 + q[i][1] ** 2, 0);
    return {
        // Gives the middle of the palm, and which way it points and how long it is as one arrow. Turning and stretching the shape by that arrow gives the joints.
        // And smear, how long a smear your hand can be in this picture, in palm lengths: at the most as long as the way it went since the last one. And sure, how far the picture can be believed, 0 to 1.
        // And bent, how far the fingertips went by themselves since the last picture, in palm lengths: the root of the mean square, in which two fingers that pinch stand out from five that tremble.
        // size is how long the palm looks
        see(points, size) {
            const middle = [0, 1].map(k => PALM.reduce((s, i) => s + points[i][k], 0) / PALM.length), d = points.map(p => [p[0] - middle[0], p[1] - middle[1], p[2]]);
            let ax = points[9][0] - points[0][0], ay = points[9][1] - points[0][1];
            if (q) { ax = ay = 0; for (const i of PALM) { ax += (q[i][0] * d[i][0] + q[i][1] * d[i][1]) / whole; ay += (q[i][0] * d[i][1] - q[i][1] * d[i][0]) / whole; } }   // the arrow that fits the whole palm best
            const long = Math.max(ax * ax + ay * ay, 1e-6), [went, moved] = way(middle, points), smear = went / size, sure = 1 - step(...SMEARED, moved / size), k0 = mix(STILL, 1, sure);
            const seen = d.map(([x, y, z]) => [(x * ax + y * ay) / long, (y * ax - x * ay) / long, z / Math.sqrt(long)]);
            const bent = old ? Math.sqrt(TIPS.reduce((s, i) => s + (seen[i][0] - old[i][0]) ** 2 + (seen[i][1] - old[i][1]) ** 2, 0) / TIPS.length) : 0, found = { middle, arrow: [ax, ay], smear, sure, bent }; old = seen;
            if (!q) { q = seen; now = q.map(p => [...p]); whole = spread(); return found; }
            seen.forEach(([x, y, z], i) => { const p = q[i], k = mix(CALM, LIVELY, step(SAME, OTHER, Math.hypot(x - p[0], y - p[1]))) * k0; p[0] += (x - p[0]) * k; p[1] += (y - p[1]) * k; p[2] += (z - p[2]) * DEEP * k0; });
            const fit = Math.sqrt(whole / spread()); for (const p of q) { p[0] *= fit; p[1] *= fit; }
            return found;
        },
        at(dt) { const k = 1 - Math.exp(-EASE * dt); now.forEach((p, i) => p.forEach((v, n) => { p[n] += (q[i][n] - v) * k; })); return now; },
        reset() { q = now = was = old = null; },
    };
}

// A camera takes its pictures on a beat, but the dates they come with can be up to a whole picture's time late, now and then, and never early. A hand would seem to leap each time.
// So this listens for the beat, and answers when the picture that says it was taken at `date` must have been. It may miss pictures in between. Where most of them are off the beat it has changed, or there is none: then the dates stay as they are until it is found again
const BEAT = { early: 0.5, late: 0.04, learn: 0.006, room: 0.25, near: 0.15, lost: 0.6, hears: 10 };   // how much of what a picture is off by moves the beat, if it is early and if it is late, and how much of it changes its pace; how early one may be, as a share of the beat; within how much of it one is on it; how many may be off it; and how many pictures it takes to find it
export function beat() {
    const { early, late, learn, room, near, lost, hears } = BEAT; let last = -1e9, given = -1e9, steps = [], each = 0, at = 0, off = 0;
    const listen = date => {
        const step = date - last; last = date; if (step <= 0 || step > 500) { steps = []; each = 0; return date; }
        steps.push(step); if (steps.length > hears) steps.shift();
        if (!each) {
            if (steps.length < hears) return date;
            const usual = [...steps].sort((a, b) => a - b)[hears >> 1], sum = list => list.reduce((a, b) => a + b);
            each = sum(steps) / sum(steps.map(s => Math.max(1, Math.round(s / usual)))); at = date; off = 0; return date;
        }
        // A camera that slows down in the dark may go on at a pace that only now and then falls in with the old one. The last few then agree with each other, and not with the beat
        const few = steps.slice(-4), mean = few.reduce((a, b) => a + b) / few.length, many = mean / each; if (few.every(s => Math.abs(s - mean) < near * each) && Math.abs(many - Math.max(1, Math.round(many))) > near) { each = 0; steps = few; return date; }
        const n = Math.max(1, Math.floor((date - at) / each + room)), by = date - at - n * each;
        off += ((Math.abs(by) > near * each) - off) * 0.07; if (off > lost) { each = 0; steps = []; return date; }
        if (by < -0.5 * each) return at = date;   // the one before was later than it seemed
        at += n * each + by * (by < 0 ? early : late); each += clamp(by, -0.2 * each, 0.2 * each) * learn / n;
        return Math.min(at, date);
    };
    return date => given = Math.max(date < given - 200 ? 0 : given + 1, listen(date));
}
