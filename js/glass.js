// glass.js — the round buttons are clear dark glass with a hairline edge, and the side of it nearest your pointer catches the light.
// This tells each one where the pointer is; `.glass` in app.css does the rest.

import { pointer } from './interaction.js';

const REACH = 260;   // how near the pointer has to be for an edge to catch any light, in pixels
const panes = [...document.querySelectorAll('.glass:not(dialog)')].map(el => ({ el, lit: false }));
let x = NaN, y = NaN, seen = null;

export function updateGlass() {
    const px = Math.round((pointer.x + 1) / 2 * innerWidth), py = Math.round((1 - pointer.y) / 2 * innerHeight);
    if (px === x && py === y && pointer.visible === seen) return;
    x = px; y = py; seen = pointer.visible;
    const boxes = panes.map(p => p.el.getBoundingClientRect());
    panes.forEach((p, i) => {
        const b = boxes[i], lit = seen && Math.hypot(Math.max(b.left - x, 0, x - b.right), Math.max(b.top - y, 0, y - b.bottom)) < REACH;
        if (lit) { p.el.style.setProperty('--x', `${(x - b.left).toFixed(0)}px`); p.el.style.setProperty('--y', `${(y - b.top).toFixed(0)}px`); }
        if (lit !== p.lit) { p.lit = lit; p.el.classList.toggle('lit', lit); }
    });
}
