// card.js — what the card says about a constellation. It is the same card as a world's (js/ui.js), with a list of facts of its own.

import { setName, setNumber } from '../ui.js';
import { reducedMotion } from '../helpers.js';
import { facts, order } from './facts.js';

const $ = id => document.getElementById(id), card = $('card'), name = $('planet_name');
const upper = s => s[0].toUpperCase() + s.slice(1), lower = s => s[0].toLowerCase() + s.slice(1);
const nth = n => n % 100 > 10 && n % 100 < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th';

// The longest names are three times as long as Mars. They get smaller letters, so that the constellation still has its part of the window
const wide = {}; document.fonts.load('200 100px Jost').catch(() => {}).then(() => { const paper = document.createElement('canvas').getContext('2d'); paper.font = '200 100px Jost'; paper.letterSpacing = '-4px'; for (const id of order) wide[id] = (paper.measureText(facts[id].name).width / 100).toFixed(3); });
// Numbers that roll measure the page again and again, and with the name that is too much for one frame. So each waits for a frame of its own
let waiting = [];
export function rollNumbers() { waiting.shift()?.(); }

export function fill(id) {
    const f = facts[id], { star, best } = f;
    card.classList.add('of-stars'); card.classList.toggle('a-sign', !!f.sign);
    name.style.setProperty('--wide', wide[id] ?? 4); setName(f.name); waiting = []; $('planet_type').textContent = `${upper(f.meaning)}, ${lower(f.kind)}`; $('planet_desc').textContent = f.desc;
    if (f.sign) { $('s_sign').textContent = f.sign; $('s_sun').textContent = f.sun; }
    $('s_star').textContent = star.name; $('s_what').textContent = upper(star.what);
    // The year its light set out is the better story, if it is known well enough
    const now = new Date(), year = now.getFullYear(), left = star.leftNote ? null : Math.floor(year + (now - new Date(year, 0)) / 316224e5 - star.ly);
    $('s_left').hidden = !left; $('s_far').hidden = !!left; $('s_light').textContent = left ? 'Its light tonight set out in' : 'How far away it is';
    waiting.push(() => (left ? setNumber('s_year', left, 0, false) : setNumber('s_ly', star.ly, 0)));
    $('s_note').textContent = left ? `${star.ly.toLocaleString()} light years away` : `When did its light set out? ${star.leftNote}`;
    $('s_month').textContent = best.month; $('s_when').textContent = upper(best.note);
    waiting.push(() => setNumber('s_rank', f.rank, 0)); $('s_nth').textContent = `${nth(f.rank)} of 88`; $('s_area').textContent = `${f.area.toLocaleString()} square degrees`;
    $('s_see').textContent = f.see; if (reducedMotion) while (waiting.length) rollNumbers();
}
