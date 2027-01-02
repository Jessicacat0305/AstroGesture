// tryout.js — has the browser draw each kind of glass, soft shadow and blur on the page once, too faint to see, before you need it.
//
// The first time a browser meets one of these it stops for up to a tenth of a second to work out how to draw it, and the whole picture
// stops with it: just as you press a button, point at a planet or read the first words of the story. So they are gone through one by one
// under the title's photograph, for as long as you haven't pressed anything, and what is left then whenever nothing is moving (director.js).

import { STORY } from './finale/timeline.js';
import { ghosts } from './finale/words.js';
import { reducedMotion } from './helpers.js';

const LONGEST_FRAME_MS = 400, BLURS = 16;
// Each puts something on the page and gives back what takes it away again. What you can see already needs no trying out. The soonest needed come first
const inUse = el => { const { visibility, opacity } = getComputedStyle(el); return visibility === 'visible' && opacity > .01; };
const part = selector => () => { const el = document.querySelector(selector); if (inUse(el)) return null; el.classList.add('trying'); return () => el.classList.remove('trying'); };
const name = (size, kind = '') => () => { const el = document.createElement('div'); el.className = `name trying ${kind}`; el.ariaHidden = 'true'; el.textContent = 'Mars'; el.style.fontSize = size; document.body.append(el); return () => el.remove(); };
const words = (_, i) => () => ghosts([STORY[0], STORY.find(line => line.how)], .78 ** i);   // the first line, and one with a note under it
const tries = ['#tools', '#shade', '#cursor', '#notice'].map(part).concat(name(''), name('150px'), ['#back_btn', '#card', '#tutorial', '#video_container'].map(part), name('', 'sky-name'), reducedMotion ? [] : Array.from({ length: BLURS }, words));

// The numbers on the cards roll through a mask with soft edges, and only in the card itself is that drawn as you will see it. This has to wait until what
// makes them roll is here. Until it has been tried the numbers just change (js/ui.js)
export const tried = { numbers: false };
const roll = (from, to, how = 'trying') => () => {
    const card = document.getElementById('card'), el = document.createElement('number-flow'), line = document.createElement('p'); if (!el.update || inUse(card)) return null;
    line.textContent = 'Mars'; card.classList.add('trying', how); card.append(line); card.querySelector('dd').append(el); el.update(from); el.update(to);
    return () => { el.remove(); line.remove(); card.classList.remove('trying', how); tried.numbers = true; };
};
const later = reducedMotion ? [] : [roll(26, 12), roll(12, 1475), roll(1475, 12756, 'rising')];   // the last: a comma that stays, on a card that is just coming in

const frame = () => new Promise(done => { requestAnimationFrame(done); setTimeout(done, LONGEST_FRAME_MS); });
let going = false;
// Goes on for as long as `may()` says so. Call it again for the rest
export async function tryOut(may) {
    if (customElements.get('number-flow')) tries.unshift(...later.splice(0));
    if (going || !tries.length) return;
    going = true;
    try { while (tries.length && await may()) { const away = tries.shift()(); if (away) { await frame(); await frame(); away(); } } }
    catch (err) { console.warn('Could not try out part of the page', err); } finally { going = false; }
}
