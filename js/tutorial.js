// tutorial.js — teaches the controls one at a time, in the real scene.
//
// Each lesson shows a demonstration, unlocks only what it needs (so nothing surprising can
// happen), says what the app can see your hand doing, and notices when a move isn't
// landing. It moves on when you've actually done it.

import { atlas, openSky, state, resetView } from './state.js';
import { on, pointer, REACH, setHits } from './interaction.js';
import { onUI, updateUI, exitSelection, selectPlanet } from './ui.js';
import { drawDemo } from './demohand.js';
import { isFlying } from './camera.js';
import { beginDive, liftOff, surfaceMode } from './surface.js';
import { pictures } from './webcam.js';
import { burst, climb, gotIt, playTune, wayUp } from './answers.js';
import { clamp } from './helpers.js';

const $ = id => document.getElementById(id);
const el = $('tutorial'), orbs = $('orbs'), demo = $('t_demo'), bar = $('t_bar'), tip = $('t_tip'), sees = $('t_sees');
const KEY = 'astrogesture-tutorial', WELL_DONE_MS = 1100, STUCK_S = 7;
const SPOTS = [[.58, .34], [.82, .52], [.6, .62]];   // where practice targets appear, as fractions of the screen
const NONE = { turn: false, zoom: false, planets: false, swipe: false, back: false, dock: false, tools: false, land: false, stars: false };
const ALL = Object.fromEntries(Object.keys(NONE).map(k => [k, true]));

// --- Lessons ---------------------------------------------------------------------------
// goal() returns progress 0..1. stuck() returns a correction, or '' if there's nothing to say.
const eye = () => { const h = state.hand; return !h.tracked ? 'I can’t see your hand. Hold it up with your palm facing the camera.' : h.near ? 'You’re very close. Move your hand back a little.' : h.far ? 'You’re a bit far away. Come a little closer.' : h.edge ? 'Your hand is leaving the picture. Move it towards the middle.' : ''; };
const dark = () => pictures.each > 58 ? 'It’s a bit dark for the camera. With more light it follows you better.' : '';
let L = {};   // what's been done in the current lesson
const HAND = [
    { title: 'Show your hand', say: 'Hold up one open hand, about an arm’s length from the camera, palm facing it.', demo: 'show', allow: {},
      goal: dt => { L.t = state.hand.tracked && !eye() ? (L.t || 0) + dt : Math.max(0, (L.t || 0) - dt); return L.t / 1.5; }, stuck: eye },
    { title: 'Point', say: 'Move your open hand. The white ring follows it. Touch the three lights.', demo: 'point', allow: {}, orbs: 'touch',
      goal: () => L.orbs / 3, stuck: () => eye() || (pointer.pressed ? 'Open your hand. Closed fingers grab things.' : L.idle > STUCK_S ? 'Move your whole hand, not just a finger. The ring goes where it goes.' : dark()) },
    { title: 'Pinch to choose', say: 'Point at a light, then tap your thumb and first finger together, like picking up a grain of salt.', demo: 'pinch', allow: {}, orbs: 'choose',
      goal: () => L.orbs / 3, stuck: () => eye() || (L.missed ? 'That pinch landed outside the light. Point at it first, then pinch.' : pointer.held > .9 ? 'Let go again quickly. A short pinch chooses.' : L.near > 1.2 || L.almost ? 'Nearly. Let your thumb and finger touch.' : L.idle > STUCK_S ? 'Point at the light until its ring closes in, then tap your thumb and first finger together.' : '') },
    { title: 'Look around', say: 'Hold your open hand at the right side, and the view turns that way. Then hold it at the top, and go up to the stars.', demo: 'edge', then: 'reach', allow: { turn: true, stars: true }, system: true,
      goal: dt => { const side = clamp(L.turned / .2), up = !atlas.has('Ori'); L.up = openSky() ? (L.up || 0) + dt : L.up || 0; L.half = side >= 1; return side * (up ? 1 : .5) + .5 * Math.max(clamp(L.up / 3), L.up ? .3 : clamp(state.reach / REACH) * .3); },
      stuck: () => eye() || (pointer.pressed ? 'Open your hand for this one.' : L.half && !L.up && L.idle > 1.2 ? 'Good. Now hold it at the top, and wait.' : L.idle > STUCK_S ? 'Move your hand all the way to the side, and keep it there.' : '') },
    { title: 'Push and pull to zoom', say: 'Pinch, and keep it closed. Push your hand towards the camera to go in, then pull it back to come out.', demo: 'zoom', allow: { turn: true, zoom: true }, system: true,
      goal: () => clamp(L.zin / .3) * .5 + clamp(L.zout / .18) * (L.zin >= .3 ? .5 : 0), stuck: () => eye() || (!pointer.pressed && L.idle > 4 ? 'Pinch and keep it closed while you push.' : L.sideways > 1 ? 'Straight towards the camera, not sideways.' : L.zin >= .3 && L.zout < .08 && L.idle > 1.2 ? 'Good. Now pull your hand back.' : '') },
    { title: 'Visit a planet', say: 'Point roughly towards a planet. The nearest one lights up. Pinch, or close your hand, to go there.', demo: 'visit', allow: { planets: true }, system: true,
      goal: () => (state.isSelectionMode ? 1 : 0), stuck: () => eye() || (L.missed ? 'Nothing was lit up. Move towards a planet first.' : L.almost ? 'Nearly. Let your thumb and finger touch.' : L.idle > STUCK_S ? 'Move your hand until a planet lights up, then pinch or make a fist.' : pointer.pressed && pointer.held > .9 ? 'Let go again quickly. A short pinch chooses.' : '') },
    { title: 'Flick to the next one', say: 'Open your hand, flick it sideways and bring it back. Or pinch another planet in the row below.', demo: 'flick', allow: { swipe: true, dock: true }, planet: true,
      goal: () => L.changed, stuck: () => eye() || (pointer.pressed && pointer.over?.type !== 'ui' ? 'Open your hand for this one.' : L.idle > STUCK_S ? 'A quick brush to the side and back, like turning a page. Or pinch a planet in the row below.' : '') },
    { title: 'Land on Mars', say: 'Pinch Mars again to land. Or pinch, hold and push in, like zooming.', demo: 'land', allow: { land: true, zoom: true, turn: true }, planet: true, world: 3,
      goal: () => (landing() ? 1 : 0), stuck: () => eye() || (L.idle > STUCK_S ? 'Point at Mars and do a quick pinch. Or hold the pinch and push towards the camera.' : '') },
    { title: 'Go back', say: 'Tap your thumb to your middle finger, once, to lift off. Keep your other fingers up.', demo: 'back', allow: { back: true, turn: true, land: true }, planet: true, world: 3, surface: true,
      goal: () => (L.landed && surfaceMode() !== 'landed' ? 1 : 0), stuck: () => eye() || (pointer.pressed && pointer.over?.type !== 'ui' ? 'That’s your first finger. Let go, and use your middle finger instead.' : state.hand.pose === 'nearly a back tap' && L.idle > 1.5 ? 'Nearly. Let the tips touch.' : L.idle > STUCK_S ? 'Thumb tip to middle fingertip, like a quiet snap, with your other fingers open. Or flick your open hand up and back down.' : '') },
];
const MOUSE = [
    { title: 'Click to choose', say: 'Click each light.', demo: 'mclick', allow: {}, orbs: 'choose', goal: () => L.orbs / 3, stuck: () => '' },
    { title: 'Drag to look around', say: 'Hold the button down on empty space and drag. The whole solar system turns with you.', demo: 'mdrag', allow: { turn: true }, system: true, goal: () => L.turned / .7, stuck: () => (!pointer.pressed && L.waved > 2 ? 'Hold the button down while you move.' : '') },
    { title: 'Scroll to zoom', say: 'Scroll to go in, then back out.', demo: 'mscroll', allow: { turn: true, zoom: true }, system: true, goal: () => clamp(L.zin / .3) * .5 + clamp(L.zout / .22) * (L.zin >= .3 ? .5 : 0), stuck: () => (L.zin >= .3 && L.idle > 2 ? 'Good. Now scroll the other way.' : '') },
    { title: 'Visit a planet', say: 'Click any planet.', demo: 'mclick', allow: { planets: true }, system: true, goal: () => (state.isSelectionMode ? 1 : 0), stuck: () => (L.idle > STUCK_S ? 'A ring appears when you’re on one. Click then.' : '') },
    { title: 'Move between planets', say: 'Click another planet in the row below, or press the ← → keys.', demo: 'mdock', allow: { swipe: true, dock: true }, planet: true, goal: () => L.changed, stuck: () => '' },
    { title: 'Land on Mars', say: 'Click Mars again to land. Or keep scrolling in.', demo: 'mland', allow: { land: true, zoom: true, turn: true }, planet: true, world: 3, goal: () => (landing() ? 1 : 0), stuck: () => (L.idle > STUCK_S ? 'Click right on Mars.' : '') },
    { title: 'Come back', say: 'Press Esc, or click the Sun in the row below, to lift off.', demo: 'msun', allow: { back: true, dock: true, turn: true, land: true }, planet: true, world: 3, surface: true, sun: true, goal: () => (L.landed && surfaceMode() !== 'landed' ? 1 : 0), stuck: () => '' },
];

// --- Running it ------------------------------------------------------------------------
const landing = () => surfaceMode() === 'diving' || surfaceMode() === 'landed';
let lessons = null, n = 0, done = 0, right = 0, time = 0, shown = 0, tipFor = 0, half = 0;   // right: how many you have got right this time
export const tutoring = () => !!lessons;
const seen = s => { try { return (localStorage.getItem(KEY) || '').includes(s); } catch { return false; } };
const remember = s => { try { localStorage.setItem(KEY, (localStorage.getItem(KEY) || '') + s + ' '); } catch { /* private window: it just runs again next time */ } };
const source = () => (state.hand.camera === 'on' ? 'hand' : 'mouse');

export function startTutorial(force = true) {
    if (!state.started || !force && seen(source())) return;
    closeControls(); lessons = source() === 'hand' ? HAND : MOUSE; n = right = 0;
    el.dataset.source = source(); document.body.classList.add('tutoring');
    $('t_dots').innerHTML = lessons.map(() => '<i></i>').join('');
    begin();
}
function begin() {
    const l = lessons[n];
    L = { orbs: 0, turned: 0, waved: 0, net: 0, zin: 0, zout: 0, changed: 0, idle: 0, near: 0, peak: 0, almost: 0, sideways: 0, missed: 0, climbed: 0, px: pointer.x, py: pointer.y }; done = 0; shown = 0; tipFor = 0;
    Object.assign(state.allow, NONE, l.allow);
    if (l.system) toSystem();
    else if (!l.surface && surfaceMode()) liftOff();   // stepping back from the surface lesson
    if (l.world !== undefined && (state.currentIdx !== l.world || !state.targetPlanet)) selectPlanet(l.world);
    else if (l.planet && !state.targetPlanet) selectPlanet(state.currentIdx);
    document.body.classList.toggle('point-sun', !!l.sun); document.body.classList.toggle('show-names', !!l.allow.planets);
    updateUI(); L.changed = 0; L.at = state.currentIdx;
    $('t_count').textContent = `${n + 1} of ${lessons.length}`; $('t_title').textContent = l.title; $('t_say').textContent = l.say;
    $('t_back').disabled = n === 0;
    [...$('t_dots').children].forEach((d, i) => { d.className = i < n ? 'done' : i === n ? 'now' : ''; });
    el.classList.remove('did'); el.classList.add('open'); el.inert = false;
    const body = $('t_body'); body.classList.remove('enter'); void body.offsetWidth; body.classList.add('enter');
    orbs.replaceChildren(); if (l.orbs) nextOrb(l);
    setHits(null);
}
// Back to the whole system. On a surface, lift off first and finish when the camera is back up.
function toSystem() { if (liftOff(toSystem)) return; exitSelection(); resetView(); }
function step(by) { if (!lessons) return; n = clamp(n + by, 0, lessons.length); if (n >= lessons.length) finish(); else begin(); }
function close() {
    if (!lessons) return;
    lessons = null; orbs.replaceChildren(); el.classList.remove('open'); el.inert = true; document.body.classList.remove('tutoring', 'point-sun', 'show-names');
    Object.assign(state.allow, ALL); toSystem(); updateUI(); setHits(null);
}
function finish() { remember(el.dataset.source); close(); openControls(true); if (right) celebrate(); }
// Every lesson gave you one note of a tune. Now you hear all of it, and what you have learned lights up along with it
function celebrate() {
    const times = playTune(), rows = [...$('c_rows').children], light = { duration: 900, easing: 'ease-out' };
    rows.forEach((row, i) => { const delay = times[Math.round(i * (times.length - 1) / (rows.length - 1))] * 1000; row.animate({ color: ['var(--lamp)', 'var(--ink)'] }, { ...light, delay }); row.firstChild.animate({ boxShadow: ['0 0 0 3px rgba(255, 176, 102, 1)', '0 0 0 3px rgba(255, 176, 102, 0)'] }, { ...light, delay }); });
}
// keep = false when it stops because you switched to the camera: those lessons weren't finished, so they run again next time
export function stopTutorial(keep = true) { if (!lessons) return; if (keep) remember(el.dataset.source); close(); }

// --- Practice targets ---
function nextOrb(l) {
    const [x, y] = SPOTS[L.orbs], o = document.createElement('button');
    o.className = 'orb'; o.dataset.hit = ''; o.dataset.note = wayUp(n, lessons.length, L.orbs + 1);   // so it rings when your hand is on it (js/music.js), each higher than the last
    o.setAttribute('aria-label', 'Practice light'); o.style.left = x * 100 + '%'; o.style.top = y * 100 + '%';
    if (l.orbs === 'choose') o.addEventListener('click', () => pop(o, l));
    orbs.append(o);
}
function pop(o, l) {
    if (o.classList.contains('gone')) return;
    o.classList.add('gone'); o.disabled = true; L.orbs++; burst(+o.dataset.note, SPOTS[L.orbs - 1][0] * 2 - 1); L.idle = L.missed = 0; setTimeout(() => o.remove(), 400);
    if (L.orbs < 3) nextOrb(l);
}

// --- What you've been doing ---
on('drag', d => { if (lessons) { L.turned += d; L.idle = 0; if (lessons[n].allow.zoom) L.sideways += d; } });
on('steer', a => { if (lessons) { L.turned += a / 3.2; L.idle = 0; } });   // at the edge of the window the view goes on by itself
on('zoom', k => { if (lessons) { const z = -Math.log(k); L.net += z; L.zin = Math.max(L.zin, L.net); L.zout = L.zin >= .3 ? L.zin - L.net : 0; if (Math.abs(z) > .004) L.idle = 0; L.sideways = 0; } });
on('miss', () => { if (lessons && (lessons[n].orbs === 'choose' || lessons[n].allow.planets)) L.missed = 1; });
onUI('select', () => { if (lessons && L.seenSelect !== undefined && state.currentIdx !== L.at) L.changed = 1; });   // choosing the same planet again isn't moving on

export function updateTutorial(dt, t) {
    time += dt;
    if (controls.open) { const all = document.querySelectorAll('#controls canvas'); all.forEach((c, i) => { if (all.length < 10 || i % 2 === half) drawDemo(c, c.dataset.demo, time); }); half = 1 - half; }   // ten hands are too much for one frame: every other one each time
    if (!lessons) return;
    const l = lessons[n], h = state.hand;
    if (el.dataset.source === 'hand' && h.camera !== 'on') return close();   // camera switched off part-way
    drawDemo(demo, L.half ? l.then : l.demo, time);
    L.seenSelect = true;
    const slot = $('t_video').getBoundingClientRect(), box = $('video_container').style;   // dock the webcam view into the panel
    box.setProperty('--vx', slot.left + 'px'); box.setProperty('--vy', slot.top + 'px');

    // What the app sees
    sees.textContent = el.dataset.source !== 'hand' ? '' : !h.tracked ? 'no hand' : pointer.pressed ? (h.pose === 'fist' ? 'fist, holding' : 'pinch, holding') : h.pose;
    el.classList.toggle('holding', pointer.pressed); el.classList.toggle('lost', el.dataset.source === 'hand' && !h.tracked);
    $('t_pinch').style.transform = `scaleX(${clamp(pointer.strength).toFixed(3)})`;

    if (done) { done = Math.max(done - dt, .001); if (done <= .001 && !isFlying() && !['diving', 'lifting'].includes(surfaceMode())) step(1); return; }
    // The going-back lesson starts on the surface; if you skipped here, take you down first
    if (l.surface) { if (surfaceMode() === 'landed') L.landed = 1; else if (!L.landed && !surfaceMode()) beginDive(); }   // say so at once; move on when the camera arrives
    const moved = Math.hypot(pointer.x - L.px, pointer.y - L.py); L.px = pointer.x; L.py = pointer.y;
    L.idle += dt; if (!pointer.pressed) L.waved += moved; else L.waved = 0;
    pointer.held = pointer.pressed ? (pointer.held || 0) + dt : 0;
    // Fingers that came close and opened again without touching: a pinch that didn't count
    if (pointer.pressed) { L.peak = 0; L.opening = true; } else if (L.opening) L.opening = pointer.strength > .2; else { L.peak = Math.max(L.peak, pointer.strength); if (L.peak > .35 && pointer.strength < L.peak - .3) { L.almost = 1; L.peak = 0; } }
    L.near = !pointer.pressed && pointer.strength > .3 ? L.near + dt : Math.max(0, L.near - dt * 2);

    // Touching a light counts after a moment, so sweeping past doesn't
    if (l.orbs === 'touch') {
        const o = orbs.querySelector('.orb:not(.gone)');
        if (o) { const r = o.getBoundingClientRect(), d = Math.hypot((pointer.x + 1) / 2 * innerWidth - r.left - r.width / 2, (1 - pointer.y) / 2 * innerHeight - r.top - r.height / 2); L.on = pointer.visible && d < 58 ? (L.on || 0) + dt : 0; o.style.setProperty('--fill', clamp(L.on / .35)); if (L.on > .35) { L.on = 0; pop(o, l); } }
    }
    const p = l.system && surfaceMode() ? 0 : clamp(l.goal(dt));   // a lesson in the whole system waits until you're back up there
    shown += (p - shown) * (1 - Math.exp(-14 * dt)); bar.style.transform = `scaleX(${shown.toFixed(3)})`;
    const quarter = Math.min(Math.floor(p * 4 + 1e-6), 3); if (quarter > L.climbed) { L.climbed = quarter; if (p < 1 && !l.orbs) climb(n, lessons.length, quarter); }   // you can hear that you are doing it right
    if (p >= 1) {
        done = WELL_DONE_MS / 1000; right++; gotIt(n, lessons.length); el.classList.add('did'); $('t_dots').children[n].className = 'done'; say('Got it'); bar.style.transform = 'scaleX(1)'; Object.assign(state.allow, NONE); updateUI(); return;
    }
    // Corrections hold for a moment so they can be read
    const s = l.stuck();
    if (s) { say(s); tipFor = .7; if (L.missed || L.almost) { L.missed = L.almost = 0; tipFor = 3; } } else if ((tipFor -= dt) <= 0) say('');
}
function say(s) { if (s) tip.textContent = s; tip.classList.toggle('open', !!s); }

$('t_skip').addEventListener('click', () => step(1));
$('t_back').addEventListener('click', () => step(-1));
$('t_end').addEventListener('click', () => stopTutorial());

// --- The controls sheet: everything on one page ----------------------------------------
const controls = $('controls');
const ROWS = {
    hand: [['point', 'Point', 'Move your open hand'], ['pinch', 'Choose', 'Pinch, then let go'], ['edge', 'Look around', 'Hold your hand at the side'], ['reach', 'See the stars', 'Hold your hand at the top'], ['zoom', 'Zoom', 'Pinch, hold, push or pull'], ['flick', 'Next planet', 'Flick sideways and back'], ['land', 'Land', 'Pinch the planet again'], ['back', 'Go back', 'Tap thumb to middle finger'], ['crush', 'Crush the Sun', 'Pinch it and keep holding'], ['grasp', 'Hold a constellation', 'Pinch it and keep still']],
    mouse: [['mclick', 'Choose', 'Click'], ['mdrag', 'Look around', 'Drag'], ['mscroll', 'Zoom', 'Scroll'], ['mdock', 'Next planet', 'Click the row, or ← →'], ['mland', 'Land', 'Click the planet again'], ['msun', 'Go back', 'Click the Sun, or Esc'], ['mcrush', 'Crush the Sun', 'Hold the button down on it'], ['mstars', 'Visit the stars', 'Click the last one in the row, or S']],
};
export const controlsOpen = () => controls.open;
export function openControls(justLearned = false) {
    const s = source();
    $('c_title').textContent = justLearned ? 'You’ve got it' : 'Controls';
    $('c_rows').classList.toggle('wide', ROWS[s].length > 6); $('c_rows').classList.toggle('five', ROWS[s].length > 8);
    $('c_rows').innerHTML = ROWS[s].map(([d, a, b]) => `<li><canvas data-demo="${d}"></canvas><b>${a}</b><span>${b}</span></li>`).join('');
    $('c_learn').textContent = justLearned ? 'Do it again' : 'Start the tutorial'; $('c_done').textContent = justLearned ? 'Start exploring' : 'Close';
    if (!controls.open) controls.show();
    state.sheet = true; updateUI(); setHits(controls); controls.focus?.();
}
export function closeControls() { if (!controls.open) return; controls.close(); state.sheet = false; updateUI(); setHits(null); }
$('c_learn').addEventListener('click', () => startTutorial()); $('c_done').addEventListener('click', closeControls);
