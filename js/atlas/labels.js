// labels.js — the names of a constellation's stars, and how far off each one is. They come up beside the stars as you go round it,
// which is when you see that the stars are nowhere near each other. One line at the bottom says so, once for each constellation.

import * as THREE from 'three';
import { camera } from '../scene.js';
import { clamp, damp } from '../helpers.js';
import { figures as drawn } from '../sky-data.js';
import { facts } from './facts.js';
import * as figures from './figures.js';

const FROM = .14, TO = .3;             // how far round you have to be, in radians, before they begin to show, and before they are all there
const SIDES = [[1, 0], [-1, 0], [1, -1], [1, 1], [-1, -1], [-1, 1], [0, -1], [0, 1]], GAP = 9, CORNER = 3;   // the best place first, and how far from the star, in px
const STRUCK_S = .25, STAY_S = 2;      // a line may cross a name for this long. Then it looks for a better place, and stays there for a while
const OUTWARDS = .45;                  // how much it matters that a name stands on the outside, against one line less through it

const layer = document.createElement('div'); layer.id = 'star_names'; layer.setAttribute('aria-hidden', 'true'); document.getElementById('names').after(layer);
const line = document.createElement('p'); line.id = 'truth'; line.setAttribute('role', 'status'); layer.after(line);
const v = new THREE.Vector3(), said = new Set(), sets = {}, dock = document.getElementById('dock'); let now = null, saying = 0, words = '', taken = [], lines = [], middle = [0, 0], room = null;   // room: what the line at the bottom takes up

function tagsOf(id) {
    return sets[id] ??= Object.entries(facts[id].stars).map(([star, [name, ly]]) => {
        const el = document.createElement('span'); el.className = 'name star-name'; el.innerHTML = `${name}<small>${ly.toLocaleString()} light years</small>`; layer.append(el);
        return { star: +star, el, a: 0, side: 0, struck: 0, w: el.offsetWidth, h: el.offsetHeight, x: 0, y: 0 };
    });
}
export const prepare = id => { tagsOf(id); };
const meets = ([a, b, c, d]) => a < 8 || c > innerWidth - 8 || b < 74 || d > innerHeight - 96 || taken.some(t => a < t[2] + 6 && c > t[0] - 6 && b < t[3] + 3 && d > t[1] - 3);
const boxOf = (t, [sx, sy]) => { const gap = sx && sy ? CORNER : GAP, x = t.x + sx * (t.w / 2 + gap), y = t.y + sy * (t.h / 2 + gap); return [x - t.w / 2, y - t.h / 2, x + t.w / 2, y + t.h / 2]; };

// How many of the figure's lines run through a name there
function crossed([a, b, c, d]) {
    let n = 0; for (const [x, y, x2, y2] of lines) {
        const dx = x2 - x, dy = y2 - y; let from = 0, to = 1;
        for (const [p, q] of [[-dx, x - a], [dx, c - x], [-dy, y - b], [dy, d - y]]) if (p) { const r = q / p; if (p < 0) from = Math.max(from, r); else to = Math.min(to, r); } else if (q < 0) to = -1;
        if (from < to) n++;
    }
    return n;
}
// The side with room where the fewest lines are, and how many that is. Rather outwards, for the dust shines brightest in the middle
function best(t) {
    const out = Math.atan2(t.y - middle[1], t.x - middle[0]); let side = -1, least = Infinity, through = 0;
    for (const [i, s] of SIDES.entries()) { const box = boxOf(t, s); if (meets(box)) continue; const n = crossed(box), much = n - OUTWARDS * Math.cos(Math.atan2(s[1], s[0]) - out); if (much < least) { least = much; side = i; through = n; } }
    return [side, through];
}

// `on` is false while there is nothing to name: on the way, or in your hand
export function updateLabels(dt, id, turned, on) {
    const show = on ? clamp((turned - FROM) / (TO - FROM)) : 0;
    if (show > 0 && now !== id) { for (const t of now ? sets[now] : []) if (t.a) { t.a = 0; t.el.style.opacity = 0; } now = id; }
    if (now) {
        const tags = tagsOf(now), places = new Map(); taken = []; lines = []; let any = false;
        for (const { star, place } of figures.starsNow(now)) { v.copy(place).project(camera); if (v.z < 1) places.set(star, [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight]); }
        if (show) for (const path of drawn.find(f => f[0] === now)[3]) for (let i = 1; i < path.length; i++) { const p = places.get(path[i - 1]), q = places.get(path[i]); if (p && q) lines.push([...p, ...q]); }
        middle = [0, 0]; for (const p of places.values()) { middle[0] += p[0] / places.size; middle[1] += p[1] / places.size; }
        for (const t of tags) { const p = places.get(t.star); t.seen = !!p && show > 0 && now === id; if (!p) continue; [t.x, t.y] = p; if (t.seen) taken.push([t.x - 3, t.y - 3, t.x + 3, t.y + 3]); }
        if (saying) taken.push(room);
        for (const t of tags) {
            // It keeps its side for as long as there is room there and no line runs through it, and changes it only while it can't be seen
            let box = boxOf(t, SIDES[t.side]), fits = t.seen && !meets(box), through = fits ? crossed(box) : 0; if (!through) t.struck = 0;
            if (t.seen && (!fits || through || t.a < .05)) { const [i, n] = best(t); if (t.a < .05) { if (i >= 0) { t.side = i; box = boxOf(t, SIDES[i]); fits = true; t.struck = n ? -STAY_S : 0; } } else if (n < through && (t.struck += dt) > STRUCK_S) fits = false; }
            if (fits) taken.push(box);
            t.a = damp(t.a, fits ? show : 0, fits ? 7 : 12, dt); if (t.a < .004) t.a = 0; else { any = true; t.el.style.transform = `translate(${box[0].toFixed(1)}px,${box[1].toFixed(1)}px)`; } t.el.style.opacity = t.a.toFixed(3);
        }
        if (!any && !show) now = null;
    }
    // What you are looking at, in one line, for as long as you hold it there the first time
    if (show > .3 && !said.has(id)) { said.add(id); words = id; saying = 1e-6; line.innerHTML = ''; line.append(`From anywhere else, there is no ${facts[id].name}`, Object.assign(document.createElement('small'), { textContent: facts[id].spread })); const r = line.getBoundingClientRect(); room = [r.left - 12, r.top - 12, r.right + 12, r.bottom + 4]; }
    if (saying) { saying += dt; if (words !== id || !on || saying > 1.6 && show < .05 || saying > 14) saying = 0; }
    line.classList.toggle('open', saying > 0);
}
