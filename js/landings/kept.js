// kept.js — what you leave behind in a place where nothing ever moves is still there when you come back another day. It is kept in the browser: lines as points, and anything else as a short list
const MOST = 24000, BYTES = 5, APART = .004;   // points at most, the oldest stroke goes first; and how near to each other they may be, in radians
const VISITS = 3, CAME = 255;                  // you find what you drew on your last few visits. Everything you ever drew would be nothing but lines in the end. A point that says so stands between two visits
const TAU = 2 * Math.PI, WIDE = 65536 / TAU, HIGH = 65535 / Math.PI;

export function keep(name) {
    let points = [], changed = false, more = {}, lastX = 9, lastY = 9, waited = 0;   // each point: x, y, how deep (0 to 127, and 128 more where a line begins)
    try {
        const { lines = '', ...rest } = JSON.parse(localStorage.getItem(name) ?? '{}'), raw = atob(lines); more = rest;
        for (let i = 0; i + BYTES <= raw.length; i += BYTES) { const at = k => raw.charCodeAt(i + k); points.push([(at(0) << 8 | at(1)) / WIDE, (at(2) << 8 | at(3)) / HIGH, at(4)]); }
        let from = points.length; for (let n = 0; from && n < VISITS; from--) if (points[from - 1][2] === CAME) n++;
        points = points.slice(from); if (points.length) points.push([0, 0, CAME]);
    } catch { /* a private window, or nothing there yet */ }
    const save = () => {
        if (!changed) return; changed = false; waited = 0;
        if (points.length > MOST) { let from = points.length - MOST; while (from < points.length && points[from][2] < 128) from++; points = points.slice(from); }
        let raw = ''; for (const [x, y, deep] of points) { const a = Math.round(x * WIDE) & 65535, b = Math.round(y * HIGH); raw += String.fromCharCode(a >> 8, a & 255, b >> 8, b & 255, deep); }
        try { localStorage.setItem(name, JSON.stringify({ lines: btoa(raw), ...more })); } catch { /* the same */ }
    };
    addEventListener('pagehide', save);
    return {
        more, save,
        set(key, value) { more[key] = value; changed = true; },
        // A line begins at (x, y) on the picture of what is drawn (js/landings/marks.js), or goes on to there
        add(begins, { x, y }, deep) { if (!begins && Math.hypot(x - lastX, y - lastY) < APART) return; lastX = x; lastY = y; points.push([(x % TAU + TAU) % TAU, Math.min(Math.PI, Math.max(0, y)), Math.round(deep * 127) + (begins ? 128 : 0)]); changed = true; },
        // Writes it down once your finger has rested for a moment
        update(dt, busy) { waited = busy ? 0 : waited + dt; if (waited > .6) save(); },
        // Draws it all again, a few lines at a time
        *again(marks, { Vector2 }) {
            const start = new Vector2(), last = new Vector2(), pen = new Vector2(), middle = new Vector2(); let was = 0, n = 0;
            for (const [x, y, deep] of points) {
                if (deep === CAME) continue; pen.set(x, y); if (deep >= 128) { start.copy(pen); last.copy(pen); was = deep / 127 - 128 / 127; continue; }
                pen.x += Math.round((last.x - x) / TAU) * TAU; marks.line(start, last, middle.copy(last).lerp(pen, .5), was, deep / 127); was = deep / 127; start.copy(middle); last.copy(pen); if (++n % 24 === 0) yield;
            }
        },
    };
}
