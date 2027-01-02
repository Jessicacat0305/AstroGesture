// atlas.js — among the constellations: what happens when you leave the planets for one of the 22, go from one to the next, wake it,
// walk round it, take it in your hand, and go home.
//
// It is the same as visiting a world (`state.isSelectionMode`), with `state.figure` in place of `state.targetPlanet`. shot.js says where the
// camera stands, js/camera.js flies there, figures.js draws the figure, and this tells each of them what you are doing. The rest of the app
// reaches all of it through `atlas` in js/state.js.

import * as THREE from 'three';
import { camera, scene } from '../scene.js';
import { atlas, openSky, state } from '../state.js';
import { belt, corona, cometOrbit, planets, sun } from '../bodies.js';
import { flight, isFlying } from '../camera.js';
import { holdingFigure, on, onControls, pointer } from '../interaction.js';
import { exitSelection, onUI, selectFigure } from '../ui.js';
import { gate } from '../dock.js';
import { steering } from '../steer.js';
import { clamp, damp, reducedMotion, spring } from '../helpers.js';
import * as figures from './figures.js';
import { facts, order, signs } from './facts.js';
import { shotOf, skyShot } from './shot.js';
import { fill, rollNumbers } from './card.js';
import { lightAll, standsIn, updateLamp, warmLamp } from './lamp.js';
import { prepare, updateLabels } from './labels.js';
import { glint, updateGlint, warmGlint } from './glint.js';
import { button, face, mark, onPoint, ready } from './row.js';
import { arrived, click, leave, noteOf, opened, pointed, setOff, sing, singing, sounds } from './sounds.js';

const SHOW_AT = .42;                                       // how far along the flight out is when its stars begin to light
const HOLD_S = .5, GATHER_S = .7;                          // how long you hold still before it comes to your hand, and how long it takes
const IN_HAND = .27, ABOVE = .035, HAND_AWAY = .6;   // there: how much of the window's height it fills, how far over your fingers, and how far off, as js/main.js has the hand
const REACH = { mouse: 14, touch: 28, hand: 44 };          // how close to it counts as pointing at it, in px
const DRAG_X = 2.1, DRAG_Y = 1.25, PEEK = [.95, .3];       // radians for each half of the window, and how far the arrow keys take you round
const LET_GO_AT = .12, HAND_OVER_S = .4, GONE_S = .85;     // from one to the next: how far along the old one lets go, so that you see it burst and its dust flies with you; how long it waits for dust that has still to come; and how long it takes to be gone
const REST_MS = 140;                                       // how long you rest on one in the row before it is fetched
const IN_LINE = .035;                                      // so little out of line that it looks right again, in radians
const OUT_OF_SIGHT = 1.75, TOWARDS = Math.cos(.55), KEEPS = .02;   // in the open sky: the Sun is so far from where you look, in radians, that nothing of its worlds can be in the picture; and how near to the middle one of the 22 has to be for you to be looking towards it, and how much nearer the next, as cosines
const { smoothstep } = THREE.MathUtils;

scene.add(figures.stage);

// --- Where you are, and where you were ---
let last = 'Ori', from = null, showing = null, there = false;
atlas.has = id => id in facts; atlas.note = noteOf;
atlas.visit = (id = null) => {
    id ??= last; if (!facts[id] || state.figure?.id === id) return;
    selectFigure(shotOf(id));
};
atlas.open = () => { if (!openSky()) selectFigure(skyShot()); };
atlas.next = step => { if (openSky()) return; done.next = 1; atlas.visit(order[(order.indexOf(state.figure.id) + step + order.length) % order.length]); };
atlas.tap = id => { if (id !== state.figure?.id) return atlas.visit(id); if (showing === id && !isFlying() && figures.act()) done.wake = 1; };
atlas.fill = () => { if (state.figure.id) fill(state.figure.id); };

onUI('stars', () => {
    const { id, rises } = state.figure; there = false; since = 0; if (!id) { from = null; looked = 0; mark(null); opened(); if (rises) lightAll(); return; }
    if (from) done.next = 1; if (looked !== null) done.pick = 1; looked = null; from = last = id; aside.copy(offset); if (signs.includes(id)) done.sign = 1;
    mark(id); setOff(id); load(id);
});
for (const type of ['select', 'leave']) onUI(type, () => { if (from && type === 'leave') leave(from); from = null; if (looked !== null && type === 'leave') done.down = 1; looked = null; });
onUI('begin', () => { since = 0; });

// They are fetched one at a time: the one you want, and then the ones beside it. If one won't come, its stars and lines are still there
let queue = Promise.resolve(); const have = new Set(), here = new Set();   // have: asked for, here: come
function load(id, after = null) { if (have.has(id)) return; have.add(id); const got = (after ? after.then(() => figures.load(id)) : figures.load(id)).then(() => { here.add(id); }, () => { have.delete(id); }); if (after) queue = got; }
function beside(id) { const i = order.indexOf(id), n = order.length; for (const d of [1, n - 1]) load(order[(i + d) % n], queue); }

// --- What your hand does there ---
atlas.turn = (dx, dy) => { const f = state.figure; if (!f.id) return f.turn(dx, dy); if (f.held) return; state.focusYaw -= dx * DRAG_X; state.focusPitch -= dy * DRAG_Y; };
atlas.look = (right, up) => state.figure.look(right, up);
// With the arrow keys you look at it from one side for as long as you keep one down
atlas.peek = way => { const f = state.figure; if (!f.id || f.held || isFlying()) return; f.peeking = way; state.focusYaw = PEEK[0] * way; state.focusPitch = PEEK[1]; };
addEventListener('keyup', e => { if (state.figure && /^Arrow(Up|Down)$/.test(e.key)) state.figure.peeking = 0; if (e.key === 'Enter') key = 0; });
let key = 0; addEventListener('keydown', e => { if (e.key === 'Enter' && !e.repeat && state.figure && !state.sheet && e.target.tagName !== 'BUTTON') key = performance.now(); });
addEventListener('blur', () => { key = 0; if (state.figure) state.figure.peeking = 0; });   // you let go of the key somewhere else
atlas.under = p => {
    const { id } = state.figure, reach = REACH[p.source === 'mouse' && p.touch ? 'touch' : p.source] * (p.over?.id === id ? 1.5 : 1);
    return id && showing === id && figures.touching(p.x, p.y) < reach ? id : atlas.inSky();
};
on('over', over => { if (over.type === 'figure' && over.id !== state.figure?.id) { pointed(over.id); load(over.id, queue); } });
// Rest on one in the row, and it is fetched before you choose it. Not while you only pass over it on your way to another
let resting = null; onPoint(id => { resting = id; setTimeout(() => { if (resting === id) load(id, queue); }, REST_MS); });

// --- Everything out there that is behind you needn't be drawn ---
const behind = [sun.mesh, corona, belt, cometOrbit, ...planets.flatMap(p => [p.tilt, p.path])]; let put = null;
function away(gone) {
    if (gone === !!put) return;
    if (gone) { put = behind.filter(o => o.visible); for (const o of put) o.visible = false; } else { for (const o of put) o.visible = true; put = null; }
}

// --- Every frame, after the camera ---
const feel = { eye: new THREE.Vector3(), pointer: { x: 0, y: 0, near: 0 }, turned: 0, hold: 0, palm: new THREE.Vector3(), size: 100 };
const offset = new THREE.Vector3(), aside = new THREE.Vector3(), rest = new THREE.Vector3(), ray = new THREE.Vector3(), ahead = new THREE.Vector3(), held = spring(0), px = spring(0), py = spring(0);
const body = document.body.classList; let since = 0, far = 0, loose = 0, looked = null;   // looked: how far you have looked round in the open sky, in radians
let waited = 0, gone = 0, onward = false;   // onward: to another one, not home
function letGo() { figures.hide(); showing = null; gone = 0; onward = true; }
atlas.update = (dt, time) => {
    const any = state.figure, id = any?.id ?? null, shot = id ? any : null; rollNumbers(); updateLamp(dt, time); updateSky(any && !id ? any : null);   // any: the open sky as well
    if (!any && !figures.stage.visible && !put && !body.contains('going-round') && !singing()) return;   // its stars may still be on their way back, or its last note
    if (!shot) { if (showing) letGo(); onward = false; }
    if (shot && (shot.free || showing === id && !isFlying() && !standsIn(id))) shot.free = damp(shot.free, 1, 1.4, dt);
    if (any && !id) away(flight.t === 1 && any.sun > OUT_OF_SIGHT); else if (!shot || flight.t < 1) away(false); else if (!there) { there = true; away(true); arrived(id); beside(id); }

    // The figure looks right from one place only. On the way there that place comes along with you, so that every star lights exactly where it shines in
    // the sky, and by the time you arrive it is where it belongs
    if (shot) offset.lerpVectors(aside, rest.subVectors(shot.position, shot.eye), flight.t < 1 ? smoothstep(flight.t, 0, 1) : 1);
    feel.eye.subVectors(camera.position, offset);
    // From one to the next its dust goes along and becomes the other. Until that one is here the old one stays itself, in its own place, but not for long
    gone += dt; if (shot && showing !== id) {
        waited += dt;
        if (showing ? here.has(id) && flight.t > LET_GO_AT : onward ? here.has(id) || gone > GONE_S : flight.t > SHOW_AT || flight.t === 1) { figures.show(id); showing = id; waited = 0; }
        else if (showing && waited > (reducedMotion ? 0 : HAND_OVER_S)) letGo();
    } else waited = 0;

    // Held still, it comes to your hand
    const still = shot && showing === id && !isFlying() ? Math.max(holdingFigure(), key ? (performance.now() - key) / 1000 : 0) : 0;
    if (shot) { if (!shot.held && still > HOLD_S && figures.hasBody(id)) { shot.held = true; done.hold = 1; } else if (shot.held && !pointer.pressed && !key) shot.held = false; }
    feel.hold = held.to(shot?.held ? 1 : 0, reducedMotion ? .01 : GATHER_S, dt); if (feel.hold < .001) feel.hold = 0; else if (feel.hold > .999) feel.hold = 1;
    if (feel.hold || shot?.held) carry(shot?.held, dt);

    const over = shot && pointer.visible && !shot.held && !pointer.dragging && !onControls() && !isFlying(); if (over) far = figures.touching(pointer.x, pointer.y);
    feel.pointer.x = pointer.x; feel.pointer.y = pointer.y; feel.pointer.near = damp(feel.pointer.near, over ? 1 - smoothstep(far, 0, innerHeight * .2) : 0, 7, dt);
    const was = feel.turned; feel.turned = shot ? shot.turned : damp(feel.turned, 0, 8, dt);
    if (shot && !pointer.dragging && !shot.peeking && was > IN_LINE && feel.turned <= IN_LINE && loose > .14) { click(id); glint(id); loose = 0; } else loose = Math.max(loose, feel.turned > .02 ? feel.turned : 0);
    if (feel.turned > .2) done.drag = 1;
    sing(dt, showing === id ? id : null, feel.turned, smoothstep(feel.turned, ...figures.APART));

    figures.update(dt, time, feel); updateGlint(dt, id);
    // The words step aside while you go round it: then the whole window is sky, and its stars go right across it
    const round = !!shot && !isFlying() && feel.turned > (body.contains('going-round') ? .09 : .16); if (round !== body.contains('going-round')) body.toggle('going-round', round);
    updateLabels(dt, id, feel.turned, !!shot && !shot.held && !isFlying() && showing === id);
};
// In the open sky there are no words about anything, and the row shows which one you are looking towards
const ways = Object.fromEntries(order.map(id => [id, figures.framing(id).direction])), seen = new THREE.Vector3(); let towards = null;
function updateSky(sky) {
    if (!!sky !== body.contains('open-sky')) { body.toggle('open-sky', !!sky); towards = null; } if (!sky) return;
    camera.getWorldDirection(seen); const near = id => seen.dot(ways[id]); let best = towards, most = towards ? near(towards) + KEEPS : TOWARDS;
    for (const id of order) { const n = near(id); if (n > most) { most = n; best = id; } } if (best && near(best) < TOWARDS) best = null;
    if (best !== towards) face(towards = best); looked += sky.went; if (looked > .7) done.look = 1; if (sky.home) exitSelection();
}
// Over your fingertips, or a hand's breadth above the arrow; never off the edge of the picture
function carry(on, dt) {
    const { points, tracked } = state.hand, byHand = pointer.source === 'hand' && tracked, shape = innerWidth / innerHeight, wide = IN_HAND / shape;
    const x = byHand ? (points[4][0] + points[8][0]) / 2 : key ? .24 : pointer.x, y = byHand ? (points[4][1] + points[8][1]) / 2 : key ? -.3 : pointer.y;
    if (on) { const to = [clamp(x, wide - .98, .98 - wide), clamp(y + IN_HAND + ABOVE * 2, IN_HAND - .98, .98 - IN_HAND)]; if (feel.hold < .02) { px.set(to[0]); py.set(to[1]); } px.to(to[0], .14, dt); py.to(to[1], .14, dt); } else { px.to(px.to(0, 1, 0), 1, 0); }
    const depth = figures.AWAY * HAND_AWAY; camera.getWorldDirection(ahead); ray.set(px.to(0, 1, 0), py.to(0, 1, 0), .5).unproject(camera).sub(camera.position); ray.multiplyScalar(depth / ray.dot(ahead));
    feel.palm.copy(camera.position).add(ray); feel.size = 2 * depth * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * IN_HAND;
}

// --- One thing to try at a time, each until you have done it ---
const KEY = 'astrogesture-stars', done = {}; try { Object.assign(done, JSON.parse(localStorage.getItem(KEY) ?? '{}')); } catch { /* a private window: it tells you again next time */ }
const FIRST_S = 4.5, EACH_S = 8, BREAK_S = 1.6, HINTS = {
    wake: (how, who) => `${{ hand: 'Pinch', mouse: 'Click', touch: 'Tap' }[how]} to wake ${who}`,
    drag: how => `${how === 'hand' ? 'Pinch and move' : 'Drag'} to see how far apart the stars really are`,
    hold: (how, who) => `${how === 'hand' ? 'Pinch' : how === 'mouse' ? 'Press' : 'Touch'} and keep still to take ${who} in your hand`,
    sign: () => 'Your own star sign is in the row below',
    next: how => ({ hand: 'Flick sideways for the next one', mouse: 'Press → for the next one', touch: 'Choose the next one from the row below' })[how],
}, OPEN_SKY = {   // the same, in the open sky
    look: how => how === 'hand' ? 'Hold your hand at any edge to look that way' : 'Drag to look around',
    pick: how => `${{ hand: 'Point at the stars, and pinch', mouse: 'Move over the stars, and click', touch: 'Tap' }[how]} a constellation to go there`,
    down: () => 'Look all the way down to come back to the planets',
}; let hinting = null, kept = ''; const told = new Set();   // told: since you last did something
atlas.hint = (dt, source) => {
    const all = Object.keys(done).length; if (all !== kept) { kept = all; try { localStorage.setItem(KEY, JSON.stringify(done)); } catch { /* the same */ } }
    const { id } = state.figure, hints = id ? HINTS : OPEN_SKY; if (isFlying() || state.figure.held || pointer.dragging || steering()) { hinting = null; since = Math.min(since, FIRST_S - 1); return ''; }
    since += dt; const t = (since - FIRST_S) % EACH_S; if (t < 0) { hinting = null; told.clear(); return ''; } if (t > EACH_S - BREAK_S) { hinting = null; return ''; }
    // Nothing to wake or to hold until its body is there
    if (!hinting && t < 1) { const solid = figures.hasBody(id); hinting = Object.keys(hints).find(k => !done[k] && !told.has(k) && (solid || k !== 'wake' && k !== 'hold')); told.add(hinting); }
    if (!hints[hinting] || done[hinting]) return '';
    return hints[hinting](source === 'hand' ? 'hand' : pointer.touch ? 'touch' : 'mouse', facts[id]?.meaning);
};

// --- Ready ---
Object.assign(figures.cues, sounds(() => state.figure?.id ?? last));
for (const id of order) { button(id).dataset.note = noteOf(id); button(id).addEventListener('pointerdown', () => load(id)); } gate.el.dataset.note = noteOf(last);
load(last); ready.then(() => { prepare(last); return warmGlint(); }).then(warmLamp);
if (atlas.asked !== undefined) atlas.visit(atlas.asked);
