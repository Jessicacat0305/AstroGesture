// row.js — the row at the bottom while you are among the constellations: the Sun, which is home, the twelve star signs, and ten others.
//
// Each is a small drawing of its own real stars and the lines between them, the way up it stands in the sky. They hang on the same thread
// of light as the worlds, and js/dock.js moves both. The signs have the marks people know them by under them, so yours is quick to find.
// The last place in the row of worlds, the way out here, is drawn with these too: it looks like the one you would arrive at.

import * as THREE from 'three';
import { atlas, state } from '../state.js';
import { catalog, figures } from '../sky-data.js';
import { starDirections } from '../sky.js';
import { addRow, gate, goHome, place, slide } from '../dock.js';
import { hangLater, view } from '../studio.js';
import { onUI } from '../ui.js';
import { on, pointer } from '../interaction.js';
import { clamp, damp, reducedMotion } from '../helpers.js';
import { framing } from './figures.js';
import { facts, order, signs } from './facts.js';

const ACROSS = 37, GATE = order.length, STAR_PX = 8;     // how big each is, in px, which number the way out here has among them, and how far a star's glow reaches
const GLINT_S = 5.5, EDGE = 70, SLIDE = 520;             // how often a star of the last one glints. Near the edge of a row that is too long your hand slides it, so many px a second

// The marks of the twelve, in the order of the year, drawn with one thin line in a square of 24
const ring = (x, y, r) => `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0z`;
const MARKS = [
    'M12 20.5V9.8C12 6 9.9 4 7.6 4 5.5 4 4 5.6 4 7.6c0 1.6.9 2.9 2.4 3.4M12 9.8C12 6 14.1 4 16.4 4 18.5 4 20 5.6 20 7.6c0 1.6-.9 2.9-2.4 3.4',
    `M5.5 3.5C6.2 7.2 8.7 9 12 9s5.8-1.8 6.5-5.5${ring(12, 14.8, 5.8)}`,
    'M5 3.8c4.4 2 9.6 2 14 0M5 20.2c4.4-2 9.6-2 14 0M9 5.2v13.6M15 5.2v13.6',
    `M4.4 9.4C6.2 5.4 14.2 3.8 20 7.6${ring(7.1, 9.8, 2.7)}M19.6 14.6C17.8 18.6 9.8 20.2 4 16.4${ring(16.9, 14.2, 2.7)}`,
    `${ring(7.2, 15, 2.8)}M9.2 13C8.3 11 6.9 9.4 6.9 7.4 6.9 5 8.9 3.5 11.5 3.5s4.8 1.6 4.8 4.2c0 3.4-3 6.4-3 9.8 0 1.8 1 3 2.6 3 1.3 0 2.2-.7 2.7-1.9`,
    'M3 5.4c1.4 0 2.2.9 2.2 2.6v10M5.2 8c0-1.6 1-2.6 2.3-2.6S9.8 6.4 9.8 8v10M9.8 8c0-1.6 1-2.6 2.3-2.6s2.3 1 2.3 2.6v8.6c0 2.3 1.6 4 4.2 4.2M14.4 10.6c.7-1.4 1.7-2.1 2.9-2.1 1.6 0 2.6 1.1 2.6 2.8 0 3.3-3.4 6.8-8.2 9.2',
    'M3.5 20h17M3.5 15.6h5.7a5.7 5.7 0 1 1 5.6 0h5.7',
    'M3 5.4c1.4 0 2.2.9 2.2 2.6v10M5.2 8c0-1.6 1-2.6 2.3-2.6S9.8 6.4 9.8 8v10M9.8 8c0-1.6 1-2.6 2.3-2.6s2.3 1 2.3 2.6v9.2c0 1.8 1.1 2.8 2.7 2.8H21M18.6 17.6 21 20l-2.4 2.4',
    'M4 20 20 4M12.4 4H20v7.6M6.4 11.6l6 6',
    `M3 4.8c1.8.5 2.8 2.1 2.8 4.6V16M5.8 9.6c0-2.8 1.4-4.6 3.4-4.6s3.2 1.8 3.2 4.6V17c0 2.6-1.2 4-3.2 4.2${ring(16.2, 16.4, 3.8)}`,
    'M2.8 9.8 6.4 6.6l3.1 3.2 3.6-3.2 3.1 3.2 3.6-3.2 1.6 1.7M2.8 17.2 6.4 14l3.1 3.2 3.6-3.2 3.1 3.2 3.6-3.2 1.6 1.7',
    'M5.4 3.5c3.6 5 3.6 12 0 17M18.6 3.5c-3.6 5-3.6 12 0 17M4 12h16',
];

const row = document.createElement('div'); row.id = 'signs'; row.setAttribute('role', 'group'); row.setAttribute('aria-label', 'Constellations'); document.getElementById('dock').append(row);
const items = [place(row, 'Solar system', 33, goHome), ...order.map((id, i) => {
    const { name, sign } = facts[id], it = place(row, name, ACROSS, () => atlas.tap(id));
    if (sign) { it.el.setAttribute('aria-label', `${name}, star sign from ${sign}`); it.tip.insertAdjacentHTML('beforeend', `<small>${sign}</small>`); it.el.insertAdjacentHTML('beforeend', `<svg class="mark" viewBox="0 0 24 24" aria-hidden="true"><path d="${MARKS[i]}"/></svg>`); }
    return it;
})];
export const button = id => items[order.indexOf(id) + 1].el;
// Tells which one you point at, with your hand or with the mouse
export function onPoint(fn) { const tell = el => { const i = items.findIndex(it => it.el === el); if (i > 0) fn(order[i - 1]); }; on('over', over => tell(over.el)); row.addEventListener('pointerover', e => tell(e.target.closest('.world'))); }

// --- The drawings ---
// Flat, upright, and as big as fits in a circle. Lines first and then stars: a, b: from where to where. kind: whose it is, how big a star (0 is a line), when it is drawn, and how warm its colour
const v = new THREE.Vector3(), side = new THREE.Vector3();
function drawing(id) {
    const { direction, up } = framing(id), paths = figures.find(f => f[0] === id)[3], used = [...new Set(paths.flat())]; side.crossVectors(direction, up);
    const at = new Map(used.map(s => { v.copy(starDirections[s]); const z = v.dot(direction); return [s, [v.dot(side) / z, v.dot(up) / z]]; })), xs = [...at.values()].map(p => p[0]), ys = [...at.values()].map(p => p[1]);
    const cx = (Math.min(...xs) + Math.max(...xs)) / 2, cy = (Math.min(...ys) + Math.max(...ys)) / 2, k = 1 / Math.max(...[...at.values()].map(([x, y]) => Math.hypot(x - cx, y - cy))); for (const p of at.values()) { p[0] = (p[0] - cx) * k; p[1] = (p[1] - cy) * k; }
    const lines = paths.flatMap(p => p.slice(1).map((s, i) => [at.get(p[i]), at.get(s)])), first = Math.min(...used.map(s => catalog[s][2])), small = Math.min(1, (9 / used.length) ** .35);   // many stars in the same small circle have to be finer
    return [...lines.map(([a, b], i) => [...a, ...b, 0, i / lines.length, 0]), ...used.map(s => [...at.get(s), ...at.get(s), clamp(1.42 - .22 * (catalog[s][2] - first), .62, 1.42) * small, 0, clamp((catalog[s][3] ?? .4) / 1.6)])];
}
const drawings = Object.fromEntries(order.map(id => [id, drawing(id)])), most = Math.max(...order.map(id => drawings[id].length)), total = order.reduce((n, id) => n + drawings[id].length, 0);
const ends = new THREE.InstancedBufferAttribute(new Float32Array((total + most) * 4), 4), kind = new THREE.InstancedBufferAttribute(new Float32Array((total + most) * 4), 4), geo = new THREE.InstancedBufferGeometry();
geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); geo.setIndex([0, 1, 2, 0, 2, 3]); geo.setAttribute('ends', ends); geo.setAttribute('kind', kind);
let n = 0; const put = (id, who) => { for (const [x, y, u, w, size, when, warm] of drawings[id]) { ends.setXYZW(n, x, y, u, w); kind.setXYZW(n++, who, size, when, warm); } };
order.forEach(put);
function like(id) { n = total; put(id, GATE); geo.instanceCount = n; for (const a of [ends, kind]) { a.clearUpdateRanges(); a.addUpdateRange(total * 4, most * 4); a.needsUpdate = true; } }

const list = () => Array.from({ length: GATE + 1 }, () => new THREE.Vector4());
const look = { size: view, at: { value: list() }, tone: { value: list() }, glint: { value: 0 } };   // at: x, y, how big, how much of it is there. tone: how golden, how bright, how much of its lines is drawn
const mesh = new THREE.Mesh(geo, new THREE.ShaderMaterial({ uniforms: look, transparent: true, depthWrite: false, depthTest: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
    vertexShader: `uniform vec3 size; uniform vec4 at[${GATE + 1}], tone[${GATE + 1}]; uniform float glint; attribute vec4 ends, kind; varying vec2 q; varying vec3 light; varying float star, far, shine;
void main(){ int who=int(kind.x+.5); vec4 p=at[who], t=tone[who]; gl_Position=vec4(2.,2.,2.,1.); if(p.w<.004) return;
 vec2 a=p.xy+ends.xy*p.z, b=p.xy+ends.zw*p.z; star=kind.y; far=0.; shine=0.; vec2 to;
 if(star>0.){ q=position.xy*${STAR_PX.toFixed(1)}*(who==${GATE}?1.6:1.); to=a+q; shine=who==${GATE}?glint*step(1.25,star):0.;
  light=mix(mix(vec3(.72,.86,1.2),vec3(1.2,.74,.42),smoothstep(.05,.95,kind.w)),vec3(1.5,.82,.36),t.x*.75)*(.42+star*star*.72)*(.62+.38*t.y); }
 else { float drawn=clamp(t.z*1.6-kind.z*.6,0.,1.); if(drawn<=0.) return; b=mix(a,b,drawn); vec2 d=b-a; far=length(d); d/=max(far,1e-3); q=vec2(mix(-1.,far+1.,position.x*.5+.5),position.y*1.8); to=a+d*q.x+vec2(-d.y,d.x)*q.y;
  light=mix(vec3(1.,.94,.86)*.2,vec3(1.,.55,.21)*.62,t.x)*t.y; }
 light*=p.w; gl_Position=vec4((to+vec2(size.z,0.))/size.xy*2.-1.,-.5,1.); }`,
    fragmentShader: `varying vec2 q; varying vec3 light; varying float star, far, shine;
void main(){ float k; if(star>0.){ float r=dot(q,q); k=2.4*exp(-r*2.1/(star*star))+.05*star*star*exp(-r*.15)+shine*(1.6*exp(-r*.5)+exp(-abs(q.x)*3.2-abs(q.y)*.42)+exp(-abs(q.y)*3.2-abs(q.x)*.42)); }
 else k=exp(-q.y*q.y*2.4)*smoothstep(.6,3.4,min(q.x,far-q.x));   // a line stops just short of its stars
 gl_FragColor=vec4(light*k,1.); }` }));

let here = -1, liked = null, clock = 0, sliding = 0;
function draw(r, middle, dt) {
    if (r.seen || state.figure) items.forEach((it, i) => {
        if (!i) return; const p = look.at.value[i - 1], t = look.tone.value[i - 1], mine = i === here ? 1 : 0;
        p.set(it.x + middle, it.y, it.r, it.k); t.x = damp(t.x, mine, 7, dt); t.y = 1 + 1.7 * it.lit + .5 * t.x; t.z = it.k;
        if (it.gold !== mine) { it.gold = mine; it.el.classList.toggle('here', !!mine); if (mine) it.el.setAttribute('aria-current', 'true'); else it.el.removeAttribute('aria-current'); }
    });
    clock = (clock + dt) % GLINT_S; const g = gate, p = look.at.value[GATE], t = look.tone.value[GATE];
    p.set(g.x + middle, g.y, g.r, g.k); t.x = damp(t.x, g.lit, 8, dt); t.y = 2 + g.lit; t.z = g.k; look.glint.value = reducedMotion ? 0 : Math.exp(-(((clock - .6) / .16) ** 2)) + .8 * g.lit;
    // Your hand can't take hold of the row, so near its end the row comes to meet you
    const over = row.scrollWidth - row.clientWidth;
    if (over > 4 && state.figure) {
        const x = (pointer.x + 1) / 2 * innerWidth, near = !pointer.touch && pointer.visible && (1 - pointer.y) / 2 * innerHeight > innerHeight - 92 ? clamp((x - innerWidth + EDGE) / EDGE) - clamp((EDGE - x) / EDGE) : 0;
        sliding = damp(sliding, near, 6, dt); if (Math.abs(sliding) > .01) row.scrollLeft += sliding * SLIDE * dt;
    }
}
row.addEventListener('scroll', slide, { passive: true });

// Marks the one you're at, and brings it into view if the row is too long for the window
export function mark(id) {
    here = id ? order.indexOf(id) + 1 : -1; if (!id) return;
    if (liked !== id) { liked = id; like(id); }
    const el = items[here].el, keys = document.activeElement; if (keys && (row.contains(keys) || keys === gate.el) && keys !== el) el.focus({ preventScroll: true });
    row.scrollTo({ left: el.offsetLeft + el.offsetWidth / 2 - row.clientWidth / 2, behavior: reducedMotion || !row.scrollLeft ? 'auto' : 'smooth' });
}
// In the open sky it is the one you point at, or are looking towards
export function face(id) { here = id ? order.indexOf(id) + 1 : -1; if (id && row.scrollWidth > row.clientWidth) { const { el } = items[here]; row.scrollTo({ left: el.offsetLeft + el.offsetWidth / 2 - row.clientWidth / 2, behavior: reducedMotion ? 'auto' : 'smooth' }); } }
addEventListener('resize', () => { const { figure } = state; if (figure?.id) mark(figure.id); else if (figure && here > 0) face(order[here - 1]); });
for (const type of ['select', 'leave']) onUI(type, () => { if (row.contains(document.activeElement)) (type === 'leave' ? gate.el : document.querySelectorAll('#dock > .world')[state.currentIdx === 8 ? 0 : state.currentIdx + 1]).focus({ preventScroll: true }); mark(null); });

like(state.figure?.id ?? 'Ori'); liked = 'Ori';
export const ready = hangLater(mesh, true).then(() => { gate.el.classList.add('there'); addRow(row, items, () => Math.max(here, 0), draw); });
