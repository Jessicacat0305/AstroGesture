// dock.js — the row of worlds along the bottom: where you are, and everywhere you can go.
// The Sun is home. Items swell towards the pointer on springs, like a real dock.

import { state } from './state.js';
import { planets, SUN_INDEX } from './bodies.js';
import { pointer } from './interaction.js';
import { selectPlanet, exitSelection } from './ui.js';
import { paintPlanet, paintSun } from './thumbs.js';
import { spring, reducedMotion } from './helpers.js';

const SWELL = 0.42, REACH_PX = 105, LIFT_PX = 9;
const dock = document.getElementById('dock'), dot = document.getElementById('dock_dot');
const DISC = { Mercury: 17, Venus: 24, Earth: 25, Mars: 20, Jupiter: 40, Saturn: 54, Uranus: 31, Neptune: 31 };   // drawn size in px: ranked like the real thing, but all visible
const items = [];
export const portraits = {};   // name -> picture, shared with the size comparison

function add(name, size, go) {
    const el = document.createElement('button');
    el.className = 'world'; el.dataset.hit = ''; el.setAttribute('aria-label', name);
    el.innerHTML = `<span class="world-disc" style="width:${size}px;height:${size}px"></span><span class="tip" aria-hidden="true">${name}</span>`;
    el.addEventListener('click', go); dock.append(el);
    const item = { el, disc: el.firstChild, s: spring(1), w: 0, cx: 0 };
    items.push(item); return item;
}
const sun = add('Solar system', 42, () => { if (state.allow.back) exitSelection(); });
portraits.Sun = paintSun(); sun.disc.style.backgroundImage = `url(${portraits.Sun})`;
planets.forEach((p, i) => {
    const d = p.mesh.userData, item = add(d.name, DISC[d.name], () => selectPlanet(i));
    paintPlanet(d).then(url => { portraits[d.name] = url; item.disc.style.backgroundImage = `url(${url})`; item.disc.classList.add('in'); }).catch(() => {});
});

let left = 0;
function measure() {
    items.forEach(i => { i.el.style.transform = ''; });
    left = dock.getBoundingClientRect().left;
    items.forEach(i => { i.w = i.el.offsetWidth; i.cx = i.el.offsetLeft + i.w / 2; });
}
addEventListener('resize', measure); document.fonts.ready.then(measure); measure();

const dotX = spring(null), hot = spring(0);
export function updateDock(dt) {
    const active = state.isSelectionMode && state.currentIdx !== SUN_INDEX ? state.currentIdx + 1 : 0;   // visiting the Sun lights the Sun
    items.forEach((it, i) => it.el.toggleAttribute('aria-current', i === active));
    // How near the pointer is to the dock, and where along it
    const px = (pointer.x + 1) / 2 * innerWidth - left, py = (1 - pointer.y) / 2 * innerHeight, top = innerHeight - dock.offsetHeight - 40;
    const near = !dock.inert && pointer.visible && !pointer.dragging && !reducedMotion && py > top && px > -60 && px < dock.offsetWidth + 60;
    const heat = hot.to(near ? 1 : 0, 0.22, dt);
    let shift = 0, total = 0;
    items.forEach(it => {
        const d = (px - it.cx) / REACH_PX, want = 1 + SWELL * Math.exp(-d * d * 1.6) * heat;
        it.v = it.s.to(want, 0.16, dt); it.extra = it.w * (it.v - 1) * 0.8; total += it.extra;
    });
    items.forEach(it => {
        it.x = shift + it.extra / 2 - total / 2; shift += it.extra;
        it.el.style.transform = `translateX(${it.x.toFixed(2)}px)`;   // neighbours make room
        it.disc.style.transform = `translateY(${(-(it.v - 1) * LIFT_PX / SWELL * 1).toFixed(2)}px) scale(${it.v.toFixed(3)})`;
    });
    const a = items[active];
    dot.style.transform = `translateX(${dotX.to(a.cx + a.x, reducedMotion ? 0.01 : 0.28, dt).toFixed(2)}px)`;
}
