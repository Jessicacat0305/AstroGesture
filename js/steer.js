// steer.js — looking round without a pinch: hold your open hand at the edge of the window, and the view goes on turning that way until you
// bring it back. Up is the way to the stars.
//
// The app makes this movement, not your hand. So it is perfectly even however much a hand trembles, and it can go all the way round.

import { atlas, openSky, state } from './state.js';
import { shared } from './space.js';
import { worlds } from './bodies.js';
import { isFlying } from './camera.js';
import { onControls, pointer, REACH, steer, wake } from './interaction.js';
import { raised, surfaceMode } from './surface.js';
import { lit } from './constellations.js';
import { lens } from './landings/lens.js';
import { clamp, damp, reducedMotion } from './helpers.js';

const BEGINS = .87, FULL = .985;                    // how far out your hand has to be before the view turns, as a share of the way from the middle to the edge, and before it turns as fast as it can
const INSIDE = .76;                                 // when you have only just arrived, at the stars too, or your hand has only just come up, it has to have been this far in first
const WAIT = { free: .28, near: .45, right: 1.1 };   // how many seconds at the edge before anything happens. Longer with something near that you could be choosing, and longest right on a world: by then you would have pinched
const OPEN = [.5, .65];                             // no more closed than this your hand turns the view, and then goes on turning it: a relaxed hand is never quite open, nor quite still
const SPEED = { home: .62, world: .8, stars: .5, ground: .6 }, BACK = 1.8;   // in radians a second; and from the stars down to the worlds so many times as quick
const STARTS = 3.4, STOPS = 12, FALLS = 4.5;        // how gently it gets going, how soon it stands still, and how quickly your eyes come down again when you didn't reach up far enough, per second
const LOWERED = -.35, STANDS = .5, STILL = .25, CORNER = .15;   // on the ground your eyes come down again when your hand is lower than this. How long your hand has to stand still below the row in the open sky, and at the top before you go up: a hand on its way to the side often passes along the top. And from how much turning on you are in a corner
const AWAY_S = 1.5;                                 // gone for longer than this, it is a hand that has only just come up
const CLEAR = 4, LINGERS = .9, RETURNS = 1.6;       // how quickly everything in front of the stars steps back, how many seconds it stays away after you have looked, and how quickly it comes again

const layer = document.createElement('div'); layer.id = 'edges'; layer.setAttribute('aria-hidden', 'true'); document.getElementById('cursor').before(layer);
const [side, end] = ['side', 'end'].map(name => layer.appendChild(Object.assign(document.createElement('i'), { className: name }))).map(el => ({ el, a: 0 }));
// A glow at the edge, beside your hand: faint while it waits, and as bright as the view is quick
function shine(g, level, x, y, dt) { const was = g.a; g.a = damp(g.a, level, level > g.a ? 9 : 6, dt); if (g.a < .004) g.a = 0; if (!g.a && !was) return; g.el.style.opacity = g.a.toFixed(3); if (level) g.el.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`; }

const out = v => { const a = clamp((Math.abs(v) - BEGINS) / (FULL - BEGINS)); return Math.sign(v) * a * a * (3 - 2 * a); };
function place() {
    if (!state.started || state.film || state.sheet || isFlying() || !state.allow.turn) return null;
    const down = surfaceMode(); return down ? down === 'landed' ? 'ground' : null : state.figure ? 'stars' : state.isSelectionMode ? 'world' : 'home';
}
let armed = false, last = null, stoodAt = 0, stood = 0, gone = 0, waited = 0, on = false, vx = 0, vy = 0, lingers = 0, rising = false;   // on: you have been at the edge for long enough
export const steering = () => Math.abs(vx) + Math.abs(vy) > .05;

// --- What you can do here, one thing at a time, until you have done it ---
const KEY = 'astrogesture-steer', done = {}; try { Object.assign(done, JSON.parse(localStorage.getItem(KEY) ?? '{}')); } catch { /* a private window: it tells you again next time */ }
const FIRST_S = 5, EACH_S = 7, BREAK_S = 9, INVITES = { side: 'Hold your hand at the side to turn the view', top: 'Hold your hand at the top to see nothing but stars' };
const have = name => { if (done[name]) return; done[name] = 1; try { localStorage.setItem(KEY, JSON.stringify(done)); } catch { /* the same */ } };
let quiet = 0, inviting = null, went = 0; const told = new Set();
// A line for the whole system, or ''
export function invite(dt) {
    if (place() !== 'home') { quiet = 0; inviting = null; told.clear(); return ''; }
    if (!state.hand.tracked || pointer.pressed || steering()) { inviting = null; quiet = Math.min(quiet, FIRST_S - 2); return ''; }
    quiet += dt; if (quiet < FIRST_S) return '';
    if (quiet > FIRST_S + EACH_S) { inviting = null; quiet = FIRST_S - BREAK_S; return ''; }
    if (!inviting) { inviting = Object.keys(INVITES).find(k => !done[k] && !told.has(k) && (k !== 'top' || state.allow.stars && atlas.has('Ori'))); if (!inviting) { quiet = 0; return ''; } told.add(inviting); }
    return done[inviting] ? '' : INVITES[inviting];
}

// Every frame, after the hand and before the camera
export function updateSteer(dt) {
    const where = place(), { tracked } = state.hand, heldUp = tracked && (state.hand.raised || waited > 0); gone = tracked ? 0 : gone + dt;   // a hand that lies on the table begins nothing, wherever the camera sees it
    if (!where || where !== last && !(reducedMotion && openSky()) || gone > AWAY_S) armed = false; else if (Math.abs(pointer.x) < INSIDE && Math.abs(pointer.y) < INSIDE) armed = true; last = where;
    // On the constellation you visit, or with the telescope, your hand is busy, unless it is as far out as it can be
    const { over } = pointer, furthest = Math.max(Math.abs(pointer.x), Math.abs(pointer.y)) > FULL, busy = lens.held || !waited && !furthest && over?.type === 'figure' && over.id === state.figure?.id;
    const free = armed && heldUp && pointer.source === 'hand' && pointer.visible && !pointer.pressed && pointer.strength < OPEN[waited ? 1 : 0] && !busy;
    // In the open sky the row lies along the bottom. There you look down when your hand is as low as it can be and stays where it is, for to choose something in the row it goes along it
    if (Math.abs(pointer.x - stoodAt) > .05) { stoodAt = pointer.x; stood = 0; } else stood += dt; const buttons = onControls(), below = free && openSky() && pointer.y < -FULL && stood > STANDS;
    // On the ground your eyes come back down with your hand, for that is where it draws. Not while it points at something in the sky that you can lean in to
    const low = free && where === 'ground' && pointer.y < LOWERED && raised() > .01 && !lens.near, x = free && !buttons && pointer.y > -BEGINS ? out(pointer.x) : 0, up = free && !buttons ? out(pointer.y) : 0;
    // At the top you go up, but not from a corner, where you are turning, nor while your hand still goes sideways. Once you are on your way it may do both
    const top = up > 0 && (where === 'ground' || state.allow.stars && atlas.has('Ori')), y = top ? rising || where === 'ground' || openSky() || Math.abs(x) < CORNER && stood > STILL ? up : 0 : below || low ? -1 : 0;
    // And once the view turns, whatever passes under your hand doesn't stop it
    waited = x || y || top ? waited + dt : 0; const wait = !over || below || furthest ? WAIT.free : over.type === 'planet' && !over.loose && worlds[over.index] !== state.targetPlanet ? WAIT.right : WAIT.near, speed = SPEED[where] * (reducedMotion ? .6 : 1); on = !!(x || y) && (on || waited > wait); rising = on && y > 0;
    if (!where) vx = vy = 0;
    vx = damp(vx, on ? x : 0, on && x ? STARTS : STOPS, dt); vy = damp(vy, on ? y : 0, on && y ? STARTS : STOPS, dt); if (Math.abs(vx) + Math.abs(vy) < .002) vx = vy = 0;
    went += Math.abs(vx) * speed * dt || 0; if (went > .5) have('side'); if (openSky()) have('top');
    if (vx || vy) { const rise = vy * speed * dt; wake(); steer(vx * speed * dt, rise > 0 ? rise : where === 'ground' ? Math.max(rise, -Math.max(0, raised())) : openSky() ? rise * BACK : rise); }   // on the ground never further down than where your eyes began
    if (vy < .05 && state.reach) { state.reach *= Math.exp(-FALLS * dt); if (state.reach < 3e-4) state.reach = 0; }

    const level = v => v ? on ? .4 + .6 * Math.abs(v) : .34 * clamp(waited / wait) : 0, w = innerWidth, h = innerHeight;
    shine(side, level(x), x > 0 ? w : 0, (1 - pointer.y) / 2 * h, dt); shine(end, low ? 0 : y || !top || Math.abs(x) >= CORNER ? level(y) : .34 * clamp(waited / wait), (pointer.x + 1) / 2 * w, top || y > 0 ? 0 : h, dt);

    // What lies between you and the stars steps back while you look at them
    const look = openSky() ? 1 : where !== 'home' ? 0 : Math.max(lit() ? 1 : 0, pointer.dragging || Math.abs(vx) > .1 || y > 0 ? .8 : 0, clamp(state.reach / REACH)), { gaze } = shared;
    lingers = look >= gaze.value - .02 ? LINGERS : lingers - dt; if (look > gaze.value || lingers < 0 || !where) gaze.value = damp(gaze.value, look, look > gaze.value ? CLEAR : RETURNS, dt); if (gaze.value < .002) gaze.value = 0;
}
