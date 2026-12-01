// overlay.js — things drawn over space each frame: planet names, the ring that locks onto
// what you're pointing at, and the hand cursor.

import * as THREE from 'three';
import { camera } from './scene.js';
import { state } from './state.js';
import { planets } from './bodies.js';
import { pointer } from './interaction.js';
import { isFlying } from './camera.js';
import { onUI } from './ui.js';
import { spring, clamp, damp, reducedMotion } from './helpers.js';

const v = new THREE.Vector3();
const layer = document.getElementById('names'), ring = document.getElementById('ring'), arcs = ring.querySelector('circle'), cursor = document.getElementById('cursor'), canvas = document.querySelector('canvas');
const tags = planets.map(p => { const el = document.createElement('div'); el.className = 'name'; el.innerHTML = `${p.mesh.name}<small></small>`; layer.append(el); return { el, a: 0, w: 0 }; });
document.fonts.ready.then(() => tags.forEach(t => { t.w = t.el.offsetWidth; }));

// Where a planet is on screen, in pixels, and how big
function place(p) {
    v.copy(p.position).project(camera);
    const size = p.mesh.userData.size * (p.mesh.userData.ringTex ? 1.25 : 1);
    return { x: (v.x + 1) / 2 * innerWidth, y: (1 - v.y) / 2 * innerHeight, ahead: v.z < 1, far: camera.position.distanceTo(p.position),
        r: size / camera.position.distanceTo(p.position) / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * innerHeight / 2 };
}

const ringR = spring(40), ringA = spring(0), press = spring(0); let ringAt = null;
const curA = spring(0), curS = spring(1), curX = spring(null), curY = spring(null);

let visits = 0; onUI('select', () => { visits++; });

export function updateOverlay(dt) {
    const over = pointer.over?.type === 'planet' ? pointer.over.index : -1, at = planets.map(place), calm = state.started && !isFlying();
    // Names: nearest planets first, so a name never prints over another
    const taken = [];
    [...at.keys()].sort((a, b) => (b === over) - (a === over) || at[a].far - at[b].far).forEach(i => {
        const p = at[i], t = tags[i], y = p.y + Math.max(p.r, 5) + (i === over ? 22 : 14), box = [p.x - t.w / 2 - 6, y - 4, p.x + t.w / 2 + 6, y + 22];
        const onScreen = p.ahead && p.x > 20 && p.x < innerWidth - 20 && y > 60 && y < innerHeight - 130;
        const clear = !taken.some(b => box[0] < b[2] && box[2] > b[0] && box[1] < b[3] && box[3] > b[1]);
        const show = calm && onScreen && clear && (i === over || !state.isSelectionMode);
        if (show) taken.push(box);
        t.a = damp(t.a, show ? (i === over ? 1 : 0.58) : 0, show ? 7 : 14, dt);
        t.el.style.opacity = t.a.toFixed(3);
        const help = i === over && visits < 4 ? (pointer.source === 'hand' ? 'Pinch to visit' : 'Click to visit') : '';   // until you've got the hang of it
        if (t.help !== help) { t.help = help; t.el.lastChild.textContent = help; }
        if (t.a > 0.004) t.el.style.transform = `translate(${p.x.toFixed(1)}px,${y.toFixed(1)}px) translateX(-50%)`;
    });

    // The lock-on ring: arrives a little large, settles onto the planet, and closes as you pinch
    if (over >= 0) ringAt = over;
    const squeeze = press.to(pointer.pressed ? 1 : pointer.strength * 0.6, 0.14, dt), alpha = ringA.to(over >= 0 ? 1 : 0, over >= 0 ? 0.18 : 0.12, dt);
    if (ringAt !== null && alpha > 0.004) {
        const p = at[ringAt];
        if (alpha < 0.08 && over >= 0) ringR.set(Math.max(p.r, 12) + 26);
        const r = reducedMotion ? p.r + 14 : ringR.to(Math.max(p.r, 12) + 13 - squeeze * 5, 0.2, dt);
        ring.style.transform = `translate(${p.x.toFixed(1)}px,${p.y.toFixed(1)}px) scale(${(r / 50).toFixed(4)})`;
        arcs.style.strokeDasharray = `${(13 + squeeze * 12).toFixed(2)} ${(12 - squeeze * 12).toFixed(2)}`;
    }
    ring.style.opacity = clamp(alpha).toFixed(3);

    // Hand cursor. Over a button it leans towards the middle of it.
    const hand = pointer.source === 'hand' && pointer.visible;
    let x = (pointer.x + 1) / 2 * innerWidth, y = (1 - pointer.y) / 2 * innerHeight;
    if (pointer.over?.type === 'ui') { const r = pointer.over.el.getBoundingClientRect(); x += (r.left + r.width / 2 - x) * 0.55; y += (r.top + r.height / 2 - y) * 0.55; }
    const a = curA.to(hand ? 1 : 0, 0.16, dt);
    if (a < 0.02) { curX.set(x); curY.set(y); }
    cursor.style.opacity = clamp(a).toFixed(3);
    cursor.style.transform = `translate(${curX.to(x, 0.06, dt).toFixed(1)}px,${curY.to(y, 0.06, dt).toFixed(1)}px) scale(${curS.to(1 - clamp(pointer.strength) * 0.52 - (pointer.pressed ? 0.06 : 0), 0.1, dt).toFixed(3)})`;
    cursor.classList.toggle('held', pointer.pressed);

    canvas.style.cursor = pointer.dragging ? 'grabbing' : over >= 0 ? 'pointer' : state.started ? 'grab' : 'default';
}
