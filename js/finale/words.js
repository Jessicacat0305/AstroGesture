// words.js — the story, told low in the picture, a line at a time (the lines are in timeline.js).
//
// The words of a line come out of a soft blur one just after another, the way you'd say them, and leave together.
// They keep real time, however fast the film is running, so every line comes and goes the same way.

import { clamp, easeOut, reducedMotion } from '../helpers.js';
import { smooth } from './kit.js';

const ARRIVE = .8, APART = reducedMotion ? 0 : .1, LEAVE = .45;   // seconds a word takes to arrive, how long after the one before it starts, and how long a line takes to leave
const RISE = .42, SINK = .2, BLUR = .24;      // how far a word rises as it comes and as it goes, and how blurred it starts, as a share of the size of the type
const PAUSE = .3;                             // and how long the next line waits for it, so you never read one through the other
const place = document.getElementById('film_caption');
let telling = null, lines = [];               // the line being told, and every line on screen: one may still be leaving as the next arrives

// Which line belongs to a moment of an act
export const story = (lines, act, t) => lines.find(l => l.act === act && t >= l.from && t < l.to) ?? null;

function write(line) {
    const el = document.createElement('span'), words = line.text.split(' ').map((word, i) => { const w = document.createElement('i'); w.textContent = word; if (i) el.append(' '); el.append(w); return w; });
    const note = document.createElement('small'); el.append(note); place.append(el);
    return { line, el, words, note, age: lines.length ? -PAUSE : 0, gone: 0, still: false };
}
// The turn is too small to see, but without it browsers move text a whole pixel at a time, and the words climb in steps
function pose(el, here, up, blur) {
    el.style.opacity = here.toFixed(3); if (reducedMotion) return;
    el.style.transform = `translateY(${up.toFixed(4)}em) rotate(.03deg)`; el.style.filter = blur > .004 ? `blur(${blur.toFixed(3)}em)` : '';
}

// These lines as they are on their way in, too faint to see, so that the browser has met them (tryout.js). `come`: 1 as they set out, 0 once they are there.
// Every strength of a blur is something new to it, so it has to see many
export function ghosts(lines, come) {
    const all = lines.map(line => {
        const { el, words, note } = write(line); el.ariaHidden = 'true'; note.textContent = line.how?.mouse ?? '';
        for (const w of [...words, note]) pose(w, .004, come * RISE, come * BLUR); return el;
    });
    return () => { for (const el of all) el.remove(); };
}

// Every frame: the line for this moment or null, how bright the picture is (0..1), and a smaller note to go under the line
export function tell(line, dt, light = 1, note = '') {
    if (line !== telling) { telling = line; if (line) lines.push(write(line)); }
    if (!lines.length) return;
    place.style.opacity = light.toFixed(3);
    lines = lines.filter(l => {
        const leaving = l.line !== telling || l !== lines.at(-1); l.age += dt; if (leaving) l.gone += l.line.cut ? LEAVE : dt;
        if (l.gone >= LEAVE) { l.el.remove(); return false; }
        if (!leaving && l.note.textContent !== note) l.note.textContent = note;
        if (l.still && !leaving) return true;
        const out = l.gone / LEAVE, here = 1 - smooth(0, 1, out);
        l.still = true;
        [...l.words, l.note].forEach((el, i) => {
            const k = clamp((l.age - i * APART) / ARRIVE), come = 1 - easeOut(k); if (k < 1) l.still = false;
            pose(el, smooth(0, .7, k) * here, come * RISE - out * out * SINK, come * BLUR + out * out * BLUR * .6);
        });
        return true;
    });
}
