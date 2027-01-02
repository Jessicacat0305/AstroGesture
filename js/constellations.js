// constellations.js — find the closest figure to the shared mouse or hand pointer.

import * as THREE from 'three';
import { camera } from './scene.js';
import { sky, worlds } from './bodies.js';
import { isFlying } from './camera.js';
import { pointer, pointerOnSky } from './interaction.js';
import { shared } from './space.js';
import { atlas, openSky, state } from './state.js';
import { clamp, damp, reducedMotion } from './helpers.js';
import { figures } from './sky-data.js';
import { facts } from './constellation-facts.js';
import { eyes, STAR_RADIUS, starDirections } from './sky.js';
import { offGlobe } from './worlds/kit.js';

const DWELL = 0.25, DRAW = 0.6, FADE = 0.8, QUICK_FADE = 0.15;
const HIT_ANGLE = 3.5, REST_ANGLE = { mouse: 1.1, hand: 1.7 };
const LINE_COLOR = 0x99bfdc, LINE_OPACITY = { alone: 0.68, drawn: 0.4 };   // drawn: when the figure itself shows with them (js/atlas/lamp.js)
const IN_THE_DARK = 2.6, GLANCE = .5;   // how many times as bright the stars are once your eyes have got used to the dark in the open sky, and how much brighter when you only look at them from among the worlds
const cosine = degrees => Math.cos(THREE.MathUtils.degToRad(degrees));
const HIT_LIMIT = cosine(HIT_ANGLE);

const shapes = figures.map(([id, name, meaning, paths, labels]) => {
    const segments = paths.flatMap(path => path.slice(1).map((index, i) => {
        const a = starDirections[path[i]], b = starDirections[index];
        const normal = new THREE.Vector3().crossVectors(a, b).normalize();
        return { a, b, normal, from: normal.clone().cross(a), to: b.clone().cross(normal) };
    }));
    return { id, title: `${name} · ${meaning}`, fact: facts[id], segments, labels };
});

// A ray nearest the interior of an arc is closest to its great circle.
// Otherwise the nearest point is one of the two endpoint stars.
function nearestFigure(ray, among = shapes) {
    let figure = null, best = HIT_LIMIT;
    for (const shape of among) {
        if (shape.id === state.figure?.id) continue;   // you are standing in front of it
        for (const { a, b, normal, from, to } of shape.segments) {
            const score = ray.dot(from) >= 0 && ray.dot(to) >= 0
                ? Math.sqrt(Math.max(0, 1 - ray.dot(normal) ** 2))
                : Math.max(ray.dot(a), ray.dot(b));
            if (score > best) { best = score; figure = shape; }
        }
    }
    return figure;
}

const layer = document.createElement('div');
layer.id = 'constellation_names';
document.getElementById('names').after(layer);
const raycaster = new THREE.Raycaster(), restAt = new THREE.Vector3();
const delta = new THREE.Vector3(), projected = new THREE.Vector3(), facing = new THREE.Vector3();
const visible = new Map();
let pending = null, active = null, dwell = 0, lastSource = null, came = null;

// What the lines are drawn with. One that nobody sees hangs in the sky all the time: when the last line is gone the graphics card forgets how it drew them, and would stop to work it out again at the next
const ink = new THREE.LineBasicMaterial({ color: LINE_COLOR, transparent: true, opacity: 0, depthWrite: false });
const unseen = new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3)), ink); unseen.visible = false; sky.add(unseen);

function reveal(shape) {
    const positions = new THREE.BufferAttribute(new Float32Array(shape.segments.length * 6), 3);
    positions.setUsage(THREE.DynamicDrawUsage);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', positions);
    const lines = new THREE.LineSegments(geo, ink.clone());
    lines.frustumCulled = false;
    sky.add(lines);

    const group = document.createElement('div'), caption = document.createElement('div');
    caption.className = 'name constellation-caption'; caption.style.opacity = 0;
    const title = document.createElement('strong');
    title.textContent = shape.title; caption.append(title);
    if (shape.fact) {
        const fact = document.createElement('small');
        fact.textContent = shape.fact; caption.append(fact);
    }
    let go = null; if (atlas.has(shape.id) && state.allow.stars) caption.append(go = Object.assign(document.createElement('small'), { className: 'go' }));   // js/atlas/atlas.js takes you there
    const labels = shape.labels.map(([index, name]) => {
        const el = document.createElement('span');
        el.className = 'name constellation-star';
        el.textContent = name; el.setAttribute('aria-hidden', 'true');
        return { el, direction: starDirections[index] };
    });
    group.append(caption, ...labels.map(({ el }) => el));
    layer.append(group);
    return { lines, positions, group, caption, go, labels, progress: reducedMotion ? 1 : 0, alpha: 0, captionAlpha: 0 };
}

function remove(shape, entry) {
    sky.remove(entry.lines);
    entry.lines.geometry.dispose(); entry.lines.material.dispose();
    entry.group.remove();
    visible.delete(shape);
}

function draw(shape, entry) {
    const last = Math.max(1, shape.segments.length - 1);
    shape.segments.forEach(({ a, b }, i) => {
        const t = clamp((entry.progress - 0.48 * i / last) / 0.52);
        delta.copy(a).lerp(b, t).multiplyScalar(STAR_RADIUS);
        entry.positions.setXYZ(i * 2, a.x * STAR_RADIUS, a.y * STAR_RADIUS, a.z * STAR_RADIUS);
        entry.positions.setXYZ(i * 2 + 1, delta.x, delta.y, delta.z);
    });
    entry.positions.needsUpdate = true;
}

export function behindBody(direction) {
    return worlds.some(body => {
        delta.subVectors(body.position, camera.position);
        const along = direction.dot(delta), size = body.size;
        return along > 0 && delta.lengthSq() - along ** 2 < size ** 2;
    });
}

function placeLabels(entry, shown) {
    const taken = [entry.caption.getBoundingClientRect()];
    const opacity = entry.alpha * clamp((entry.progress - 0.35) / 0.65);
    camera.getWorldDirection(facing);
    const pixelsPerUnit = innerHeight / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)));
    for (const body of worlds) {
        delta.subVectors(body.position, camera.position);
        const depth = delta.dot(facing);
        if (depth <= 0) continue;
        projected.copy(body.position).project(camera);
        const x = (projected.x + 1) * innerWidth / 2, y = (1 - projected.y) * innerHeight / 2;
        const radius = body.size * pixelsPerUnit / depth;
        taken.push({ left: x - radius, right: x + radius, top: y - radius, bottom: y + radius });
    }
    for (const { el, direction } of entry.labels) {
        el.style.opacity = 0;
        if (!opacity || direction.dot(facing) < 0 || behindBody(direction)) continue;
        projected.copy(direction).multiplyScalar(STAR_RADIUS).add(camera.position).project(camera);
        const x = (projected.x + 1) / 2 * innerWidth, y = (1 - projected.y) / 2 * innerHeight;
        const top = y - 19, bottom = y - 3, width = el.offsetWidth;
        if (x < 0 || x > innerWidth || top < 76 || bottom > innerHeight - 88) continue;
        for (const left of [x + 6, x - 6 - width]) {
            const right = left + width;
            if (left < 10 || right > innerWidth - 10 || taken.some(b =>
                left < b.right + 5 && right > b.left - 5 && top < b.bottom + 4 && bottom > b.top - 4)) continue;
            el.style.transform = `translate(${left.toFixed(1)}px, ${top.toFixed(1)}px)`;
            el.style.opacity = opacity;
            taken.push({ left, right, top, bottom });
            break;
        }
    }
    entry.caption.setAttribute('aria-hidden', String(!shown));
}

export const lit = () => !!active;   // one is showing under the pointer
// Which one that is, if you can visit it. A finger on glass can't point first, so in the open sky it is the one that it comes down on
atlas.inSky = () => {
    const down = pointer.touch && openSky(); if (down ? !pointerOnSky() : !active || !atlas.has(active.id)) return null;
    raycaster.setFromCamera(pointer, camera); return nearestFigure(raycaster.ray.direction, down ? shapes.filter(({ id }) => atlas.has(id)) : [active])?.id ?? null;
};

export function updateConstellations(dt) {
    sky.position.copy(camera.position);   // distant stars have no visible parallax here
    eyes.value = damp(eyes.value, openSky() ? IN_THE_DARK : 1 + GLANCE * shared.gaze.value, 1.3, dt);
    const taken = offGlobe.on; offGlobe.on = false;
    // Where the pointer happens to lie when you arrive somewhere, you aren't pointing at anything yet
    if (isFlying()) came = null; else came ??= { x: pointer.x, y: pointer.y, moved: !state.figure }; if (came && Math.hypot(pointer.x - came.x, pointer.y - came.y) > .08) came.moved = true;
    const blocked = !state.started || !came?.moved || state.sheet || state.film || document.body.classList.contains('tutoring') ||
        document.body.dataset.surface || pointer.dragging || pointer.zooming || pointer.touchPinch || isFlying() || state.figure?.turned > .1 || state.figure?.held ||
        pointer.over?.type !== 'figure' && (pointer.pressed || pointer.source === 'hand' && pointer.strength > 0.3);   // one you can visit stays while you choose it
    if (blocked) {
        for (const [shape, entry] of visible) remove(shape, entry);
        pending = active = null; dwell = 0;
        return;
    }

    let next = null;
    const ray = raycaster.ray.direction;
    if (active && pointer.over?.type === 'figure' && pointer.over.id === active.id && (pointer.pressed || pointer.strength > .3)) next = active;
    else if (!taken && pointerOnSky()) {
        raycaster.setFromCamera(pointer, camera);
        if (!behindBody(ray)) next = nearestFigure(ray);
    }
    if (next !== active) active = null;
    if (!next || next !== pending || lastSource !== pointer.source || ray.dot(restAt) < cosine(REST_ANGLE[pointer.source])) {
        pending = next; restAt.copy(ray); lastSource = pointer.source; dwell = 0;
    } else if (next && !active) {
        dwell += dt;
        if (dwell >= DWELL) {
            active = next;
            if (!visible.has(active)) {
                const entry = reveal(active);
                if (reducedMotion) draw(active, entry);
                visible.set(active, entry);
            }
        }
    }

    for (const [shape, entry] of visible) {
        const shown = shape === active;
        entry.alpha = clamp(entry.alpha + dt * (shown ? 1 / (reducedMotion ? QUICK_FADE : DRAW) : -1 / (reducedMotion ? QUICK_FADE : FADE)));
        if (!entry.alpha && !shown) { remove(shape, entry); continue; }
        if (shown && entry.progress < 1) {
            entry.progress = clamp(entry.progress + dt / DRAW);
            draw(shape, entry);
        }
        entry.lines.material.opacity = LINE_OPACITY[atlas.has(shape.id) ? 'drawn' : 'alone'] * entry.alpha;
        // Captions share one spot, so the old heading clears while the new figure waits.
        const captionFade = reducedMotion ? QUICK_FADE : next ? DWELL : FADE;
        entry.captionAlpha = clamp(entry.captionAlpha + dt * (shown ? 1 / (reducedMotion ? QUICK_FADE : DRAW) : -1 / captionFade));
        entry.caption.style.opacity = entry.captionAlpha;
        const how = `${pointer.source === 'hand' ? 'Pinch' : pointer.touch ? 'Tap' : 'Click'} to visit`; if (shown && entry.go && entry.go.textContent !== how) entry.go.textContent = how;   // you may change from your hand to the mouse half-way
        placeLabels(entry, shown);
    }
}
