// ui.js — the 2D overlay: title, planet card, buttons and messages.
// It reads `state` to decide what to show, and its buttons write back to `state`.

import { atlas, openSky, state, resetView, turned, HOME } from './state.js';
import { worlds } from './bodies.js';
import { clamp, spring } from './helpers.js';
import { isFlying } from './camera.js';
import { tried } from './tryout.js';
import { LAND_HINT_AT, canLand, clearDive, landingSite, liftOff, recentreSurface, surfaceMode, surfaceMoved } from './surface.js';

const $ = id => document.getElementById(id);
const card = $('card'), hold = $('hold_ring'), notice = $('notice');
const backLabel = $('back_label'), caption = $('surface_caption');
const readings = $('lander_readings'), summary = $('surface_summary'), values = [...readings.querySelectorAll('dd')];
const listeners = { select: [], stars: [], leave: [], camera: [], begin: [], skip: [] };   // select: a world. stars: a constellation
export const onUI = (type, fn) => listeners[type].push(fn);
const tell = (type, ...a) => listeners[type].forEach(fn => fn(...a));

// --- Animated text. If these libraries can't load, plain text does the job. ---
let morph = null;
import('torph').then(({ TextMorph }) => {
    morph = new TextMorph({ element: $('planet_name'), duration: 420, ease: 'cubic-bezier(0.23, 1, 0.32, 1)', locale: 'en' });
    if (state.isSelectionMode) updateUI();
}).catch(() => {});
import('number-flow').then(() => document.body.classList.add('numbers')).catch(() => {});
export const setName = name => { if (morph) morph.update(name); else $('planet_name').textContent = name; };
export function setNumber(id, value, digits, useGrouping = true) {   // a year is written without a comma
    const el = $(id); el.format = { maximumFractionDigits: digits, minimumFractionDigits: digits, useGrouping };
    if (el.update) { el.animated = tried.numbers; el.update(value); } else el.textContent = value.toLocaleString(undefined, el.format);
}

// --- Planet card ---
const EARTH_KM = 12756, LIGHT = 299792.458;
const [cmpA, cmpB] = [spring(1), spring(1)]; let cmp = { a: 1, b: 1 };
export let comparison = null;   // what main.js animates: the two discs' sizes
function sunlight(millionKm) {
    const s = millionKm * 1e6 / LIGHT, h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60);
    return h ? `${h} h ${m} min` : `${m} min ${Math.round(s % 60)} s`;
}
const times = r => (r >= 10 ? Math.round(r) : r.toFixed(r < 1 ? 2 : 1));
// The headings over each fact. The Sun swaps a few: it has no distance from itself, and no year of its own
const headings = Object.fromEntries(['dist', 'day', 'year', 'temp'].map(k => [k, $(`f_${k}`).closest('div').querySelector('dt')]));
const usual = Object.fromEntries(Object.entries(headings).map(([k, el]) => [k, el.textContent]));
const split = text => { const [n, ...unit] = text.split(' '); return [n, unit.join(' ')]; };
function fillCard(d) {
    setName(d.name); card.classList.remove('of-stars');   // js/atlas/card.js fills it in for a constellation
    $('planet_desc').textContent = d.desc; $('planet_type').textContent = d.type;
    for (const k in headings) headings[k].textContent = d.labels?.[k] ?? usual[k];
    setNumber('f_dist', d.realDist, d.realDist < 1000 ? 1 : 0); $('f_light').textContent = d.star ? `Its light takes ${sunlight(d.realDist)} to reach us` : `Sunlight takes ${sunlight(d.realDist)}`;
    setNumber('f_km', d.km, 0); $('f_times').textContent = d.name === 'Earth' ? 'Home' : `${times(d.km / EARTH_KM)} times Earth`;
    const [day, dayUnit] = split(d.day), [year, yearUnit] = split(d.year);
    setNumber('f_day', +day, day.includes('.') ? 1 : 0); $('f_day_unit').textContent = dayUnit;
    setNumber('f_year', +year, year.includes('.') ? 1 : 0); $('f_year_unit').textContent = yearUnit;
    setNumber('f_temp', d.temp, 0);
    const big = Math.max(d.km, EARTH_KM); cmp = { a: d.km / big, b: EARTH_KM / big };
    comparison = d; $('cmp').hidden = d.name === 'Earth'; $('cmp_a_name').textContent = d.name;
}
export function updateCard(dt, portraits) {
    if (!comparison) return;
    const a = cmpA.to(cmp.a, 0.3, dt), b = cmpB.to(cmp.b, 0.3, dt);
    $('cmp_a').style.transform = `scale(${a.toFixed(4)})`; $('cmp_b').style.transform = `scale(${Math.max(b, 0.02).toFixed(4)})`;
    for (const [id, name] of [['cmp_a', comparison.name], ['cmp_b', 'Earth']]) if ($(id).dataset.of !== name && (portraits[name] || $(id).dataset.of)) {
        $(id).dataset.of = portraits[name] ? name : ''; $(id).style.backgroundImage = portraits[name] ? `url(${portraits[name]})` : 'none';   // no picture of it yet: rather none than the last world's
        $(id).classList.toggle('ringed', name === 'Saturn');   // its portrait includes the rings, so the disc is smaller in the picture
        $(id).classList.toggle('glowing', name === 'Sun');     // the same for the Sun's glow
    }
}

// --- Mode ---
export function updateUI() {
    document.body.dataset.mode = !state.started ? 'title' : state.isSelectionMode ? 'planet' : 'system';
    if (!state.isSelectionMode) state.figure = null;
    state.targetPlanet = state.isSelectionMode && !state.figure ? worlds[state.currentIdx] : null;
    document.body.classList.toggle('among-stars', !!state.figure);
    card.inert = !state.isSelectionMode || openSky();
    const ok = state.started && !state.sheet && !state.film;
    $('back_btn').disabled = !ok || !state.isSelectionMode || !state.allow.back; $('back_btn').inert = $('back_btn').disabled;
    $('dock').inert = !ok || !state.allow.dock; $('tools').inert = !ok || !state.allow.tools;
    if (state.figure) atlas.fill(); else if (state.isSelectionMode) fillCard(state.targetPlanet.mesh.userData);
}
export function selectPlanet(i) {
    if (!state.started || state.film) return;
    if (surfaceMode() && liftOff(i === state.currentIdx ? null : () => selectPlanet(i))) return;
    clearDive();
    state.currentIdx = i; state.figure = null; arrive(); tell('select');
}
// A constellation is a place like a world is, and what works at one works at the other
export function selectFigure(shot) {
    if (!state.started || state.film || !state.allow.stars) return;
    if (surfaceMode() && liftOff(() => selectFigure(shot))) return;
    clearDive(); state.figure = shot; arrive(); tell('stars');
}
function arrive() { atlas.asked = undefined; state.isSelectionMode = true; Object.assign(state, { focusYaw: 0, focusPitch: 0, focusZoom: 1 }); updateUI(); }
export function exitSelection() {
    atlas.asked = undefined; if (!state.isSelectionMode || liftOff(exitSelection)) return;
    clearDive(); state.isSelectionMode = false; updateUI(); tell('leave');
}
export function goBack() {
    if (state.film) return tell('skip');
    if (!state.allow.back || state.sheet || liftOff()) return;
    state.isSelectionMode ? exitSelection() : resetView();
}
export function cyclePlanet(step) {
    if (!state.isSelectionMode || !state.allow.swipe || state.sheet) return;
    if (state.figure) atlas.next(step); else selectPlanet((state.currentIdx + step + worlds.length) % worlds.length);
}

// --- Hand control status ---
let cameraNote = 0;
const CAMERA_NOTE_S = 4;   // how long "Camera off" shows after you switch it off
export function setCamera(s) {
    if (s === 'off' && state.hand.camera === 'on') cameraNote = CAMERA_NOTE_S;
    if (s !== 'off') cameraNote = 0;
    state.hand.camera = s; document.body.dataset.camera = s;
    $('hand_btn').setAttribute('aria-pressed', s === 'on');
    $('hand_tip').textContent = { off: 'Turn the camera on (C)', loading: 'Starting camera', on: 'Turn the camera off (C)', blocked: 'Couldn’t start the camera. Try again (C)' }[s];
    tell('camera', s);
}
export function say(message) { if (message && notice.textContent !== message) notice.textContent = message; notice.classList.toggle('open', !!message); }

let searching = 0, lastSurface = null, invitedTo = null, invite = 0, readingTime = 0;
const READINGS_S = 5;
const INVITE_S = 6;   // how long the landing hint shows when you arrive
export function updateStatus(dt, source, invited) {
    const surface = surfaceMode(), site = landingSite();
    if (surface !== lastSurface) {
        lastSurface = surface;
        if (surface) document.body.dataset.surface = surface;
        else delete document.body.dataset.surface;
        card.inert = !!surface || !state.isSelectionMode || openSky();
        backLabel.textContent = surface ? state.targetPlanet.mesh.name : 'Solar system';
        const landed = surface === 'landed';
        caption.inert = !landed;
        caption.classList.toggle('reading', landed);
        summary.inert = true;
        readings.inert = !landed;
        readingTime = 0;
        if (landed) {
            readings.firstElementChild.textContent = summary.firstElementChild.textContent = site.caption;
            summary.lastElementChild.textContent = site.detail;
            values.forEach((el, i) => { el.textContent = site.readings[i]; });
        }
    }
    if (surface === 'landed' && !readings.inert) {
        readingTime += dt;
        if (readingTime >= READINGS_S) {
            caption.classList.remove('reading');
            readings.inert = true;
            summary.inert = false;
        }
    }
    const h = state.hand, looking = h.camera === 'on' && !h.tracked;
    searching = looking ? searching + dt : 0;
    // While the camera is on you can always see what it sees
    $('video_container').classList.toggle('open', h.camera === 'on');
    document.body.dataset.hand = h.camera === 'on' ? (h.tracked ? 'tracked' : 'searching') : 'none';
    // Arriving at a planet you can land on says so for a few seconds; zooming in close says it again
    if (state.targetPlanet !== invitedTo) { invitedTo = state.targetPlanet; invite = INVITE_S; }
    if (isFlying() || surface) invite = INVITE_S; else invite = Math.max(0, invite - dt);
    let hint = invited;
    if (canLand()) {
        const d = state.targetPlanet.mesh.userData, name = d.the ?? d.name, clouds = site.clouds, hand = source === 'hand';
        if (state.allow.zoom && state.focusZoom <= LAND_HINT_AT) {
            hint = `Keep ${hand ? 'pushing' : 'scrolling'} in to ${d.star ? 'reach its surface' : clouds ? `reach ${name}’s clouds` : `land on ${name}`}`;
        } else if (state.allow.planets && invite > 0 && state.focusZoom <= 1.02) {
            hint = `${hand ? `Pinch ${name} again` : `Click ${name}`} to ${d.star ? 'dive down to its surface, or hold to crush it' : clouds ? `dive into ${name}’s clouds` : 'land'}`;
        }
    }
    if (state.figure) hint = atlas.hint(dt, source);
    cameraNote = Math.max(0, cameraNote - dt);
    if (state.started) say(state.film || document.body.classList.contains('tutoring') ? '' : cameraNote > 0 ? 'Camera off. Press C or the camera button to turn it back on' : h.camera === 'loading' ? 'Starting your camera' : h.camera === 'on' && searching > 2 ? 'Hold your open hand up to the camera' : hint);
    const moved = surface ? surfaceMoved() : state.figure ? Math.abs(state.focusZoom - 1) > 0.15 : state.isSelectionMode ? Math.abs(state.focusYaw) + Math.abs(state.focusPitch) + Math.abs(state.focusZoom - 1) > 0.15
        : turned() + Math.abs(state.cameraAngleX - HOME.cameraAngleX) + Math.abs(state.freeZoom / HOME.freeZoom - 1) > 0.25;
    document.body.classList.toggle('moved', moved); $('reset_btn').disabled = !moved;
}

// Ring that fills around the cursor as your thumb comes to your middle finger (the back tap)
export function showHold(p) { hold.style.opacity = p > 0.08 ? 1 : 0; hold.firstElementChild.style.strokeDashoffset = 100 - clamp(p) * 100; }

// --- Buttons ---
export function begin() { if (state.started) return; state.started = true; updateUI(); tell('begin'); }
$('back_btn').addEventListener('click', goBack);
$('reset_btn').addEventListener('click', () => { if (!recentreSurface()) resetView(); });

// Tooltips wait a moment the first time, then appear instantly while you move along the row
let warm = 0;
document.addEventListener('pointerover', e => {
    const b = e.target.closest?.('#tools button'); if (!b) return;
    b.classList.toggle('instant', performance.now() < warm);
});
document.addEventListener('pointerout', e => { if (e.target.closest?.('#tools button')) warm = performance.now() + 400; });
