// main.js — the starting point. Pulls in the other files and runs the animation loop.
//
// Importing a file runs its code, so importing scene.js, bodies.js, ui.js and the rest
// sets everything up. Then animate() runs once per frame to draw and move things.

import * as THREE from 'three';
import { camera, composer, grade, renderer, setSharpness } from './scene.js';
import { atlas, state } from './state.js';
import { shared, solarSystem, updateBodies } from './bodies.js';
import { canGoDark } from './space.js';
import { INTRO_SECONDS, updateCamera } from './camera.js';
import { updateSurface } from './surface.js';
import { startSound, toggleSound, updateSound } from './sound.js';
import { updateMusic } from './music.js';
import { soundOn, updateAnswers } from './answers.js';
import { updateHand, palm, handAlpha } from './hand.js';
import { updateLock } from './lock.js';
import { updateFabric } from './fabric.js';
import { updateFlight } from './flight.js';
import { initInteraction, updateInteraction, pointer, on } from './interaction.js';
import { invite, updateSteer } from './steer.js';
import { updateTouch } from './worlds/touch.js';
import { updateUI, updateCard, updateStatus, begin, onUI, say } from './ui.js';
import { drawDock, updateDock, portraits } from './dock.js';
import { updateConstellations } from './constellations.js';
import { updateOverlay } from './overlay.js';
import { startTutorial, stopTutorial, tutoring, updateTutorial, openControls, closeControls, controlsOpen } from './tutorial.js';
import { followHand, startHand, stopHand } from './gestures.js';
import { preloadModel } from './webcam.js';
import { ctx, playFinale, prepareOpening, squeezeSun } from './finale/director.js';
import { tryOut } from './tryout.js';
import { closeHand } from './title.js';
import { clamp, damp, firstPictures, loadRest, mix, reducedMotion } from './helpers.js';

const LIGHT_MS = 500, LONGEST_DOWNLOAD_MS = 6000, LONGEST_WAIT_MS = 12000, LONGEST_TRY_MS = 20000, IDLE_MS = 8000, TUTORIAL_DELAY_MS = INTRO_SECONDS * 900;
let time = 0, grip = 0, drawn = 0;

// A screen that refreshes 120 times a second is more than some computers can keep up with, and sixty even frames a second look
// smoother than ninety uneven ones. So once the app has fallen behind it sits out refreshes: for good, or until the film is over
// if it was only the film that was too much.
let seen = 0, refresh = 1 / 60, late = 0, every = 1, turn = 0, forFilm = false;
function sitOut(now) {
    const gap = Math.min((now - seen) / 1000, 0.02), { film } = state; seen = now;
    if (!film) refresh += gap < refresh ? (Math.max(gap, 1 / 250) - refresh) * 0.1 : refresh * 0.002;   // how often this screen refreshes: near the shortest wait there has been lately
    if (forFilm && !film) { every = 1; late = 0; forFilm = false; }
    if (every === 1) {
        late = damp(late, gap > refresh * 1.5 ? 1 : 0, film ? 1.5 : 0.3, gap);   // the share of refreshes missed lately
        if (late > 0.2) { every = Math.max(1, Math.round(1 / 60 / refresh)); forFilm = film; }
    }
    return ++turn % every > 0;
}

// Not every computer can draw this many pixels fifty times a second, and smooth matters more than sharp. So when the app has
// fallen behind for a few seconds it draws about half as many. If that doesn't help, the pixels weren't to blame, and they come back.
const LOOK_SECONDS = 3, SLOW = 1 / 48, AWAY = 0.6;
let span = 0, frames = 0, slow = 0, before = null, fixed = false, last = 0;
function keepUp(gap) {
    const away = gap > AWAY && last < AWAY; last = gap;   // one long gap on its own isn't a slow frame: the tab was hidden, or the computer asleep
    if (fixed || !state.started || state.film || away) { span = frames = slow = 0; return; }
    span += gap; frames++; if (span < LOOK_SECONDS) return;
    const each = span / frames, ratio = renderer.getPixelRatio(); span = frames = 0;
    if (before) { if (each > before.each * 0.9) { fixed = true; setSharpness(before.ratio); } before = null; slow = 0; return; }
    slow = each > SLOW ? slow + 1 : 0; if (slow < 2) return;
    if (ratio <= 0.8) fixed = true; else { before = { each, ratio }; setSharpness(Math.max(ratio * 0.72, 0.8)); }
}

function animate(now) {
    requestAnimationFrame(animate);
    if (sitOut(now)) return;
    // Seconds since the last frame, so motion is the same at 60Hz and 120Hz. By the screen's clock, not by when this code
    // gets its turn: hand tracking can hold that up, and uneven steps look like stutter even when every frame is on time.
    // Capped so nothing jumps after the tab has been in the background.
    const gap = (now - drawn) / 1000, dt = clamp(gap, 0, 0.05); drawn = now; time += dt;
    keepUp(gap);
    grade.time.value = time; grade.fade.value = 1;

    followHand(now, dt); updateInteraction(dt); updateSteer(dt);
    // The film that starts when you crush the Sun runs instead of the app until it's over
    const film = playFinale(dt, time);
    if (!film) {
        const aimed = pointer.over?.type === 'planet' && !ctx.opening ? pointer.over.index : -1;   // while they are being born, how big each is isn't up to your hand
        updateBodies(dt, time, state.targetPlanet, pointer.source === 'hand' && pointer.over?.type === 'planet', aimed);
        updateCamera(dt, time); squeezeSun(dt); updateTouch(dt);
    }
    atlas.update(dt, time);
    const view = film ?? updateSurface(dt, time);
    updateSound(dt); updateMusic(dt); updateAnswers();

    // Your hand floats between the camera and whatever you're looking at, and lights what's near it
    const focus = state.targetPlanet; if (film) state.hand.present = false;   // the film draws it itself
    const depth = view !== camera ? 2.4 : Math.max(state.figure ? camera.position.distanceTo(state.figure.centre) * 0.6 : focus ? camera.position.distanceTo(focus.position) * 0.62 : camera.position.length() * 0.5, 12);
    updateHand(dt, depth, view);
    grip = damp(grip, state.hand.grip, 9, dt);
    shared.hand.value.copy(palm); shared.handI.value = handAlpha * mix(1, 2.2, grip); shared.handR.value = depth * 0.22;

    const free = !film; updateLock(dt, time, free); updateFabric(dt, time, free); updateFlight(dt, time, free);
    if (free) updateDock(dt);
    updateCard(dt, portraits); updateStatus(dt, pointer.source, invite(dt)); updateOverlay(dt, view); updateTutorial(dt);
    updateConstellations(dt);
    // Controls step back when nobody is using them, and return on any movement
    document.body.classList.toggle('idle', state.started && !film && !tutoring() && !controlsOpen() && !pointer.pressed && performance.now() - pointer.lastInput > IDLE_MS);
    composer.render(dt); if (free) drawDock(dt);
}

const $ = id => document.getElementById(id);
const toggleHand = () => (state.hand.camera === 'on' ? stopHand() : startHand()), switchSound = () => { if (toggleSound()) soundOn(); };
// The hand on the title closes, and behind its flash the opening begins. Most browsers only let sound start with a press
const enter = () => { startSound(); closeHand(begin); };
$('begin_hand').addEventListener('click', () => { enter(); startHand(); });
$('begin_mouse').addEventListener('click', enter);
$('hand_btn').addEventListener('click', toggleHand);
$('sound_btn').addEventListener('click', switchSound);
// C switches the camera and M switches the sound, which there is on the title too.
addEventListener('keydown', e => {
    if (e.repeat || e.metaKey || e.ctrlKey || e.altKey || /INPUT|TEXTAREA/.test(e.target.tagName)) return;
    const key = e.key.toLowerCase();
    if (key === 'c' && state.started) toggleHand();
    if (key === 'm') switchSound();
});
$('help_btn').addEventListener('click', () => openControls());
on('escape', () => { if (controlsOpen()) { closeControls(); return true; } if (tutoring() && !state.allow.back) { stopTutorial(); return true; } });

// The first time, the tutorial starts by itself once the opening shot has landed
let landed = false;
const teach = () => { if (landed && !state.film && state.hand.camera !== 'loading' && !tutoring() && !controlsOpen()) startTutorial(false); };
onUI('begin', () => setTimeout(() => { landed = true; teach(); }, reducedMotion ? 600 : TUTORIAL_DELAY_MS));
onUI('camera', s => {
    if (s === 'on') { if (tutoring()) stopTutorial(false); teach(); }
    else if (s === 'blocked') teach();
});

// The constellations you can visit come last: nobody has to wait for them. If they can't be fetched now, asking for one tries again
function seekStars(again = '') {
    import(`./atlas/atlas.js${again}`).catch(() => { atlas.visit = id => { atlas.asked = id; atlas.visit = () => {}; seekStars(`?${performance.now()}`); }; });
}

updateUI(); say('');
initInteraction(renderer.domElement);
canGoDark(solarSystem);
// Hold the first shot until every world has a picture and the graphics card has met everything, so nothing pops or stutters. But not for ever:
// on a slow line the pictures get LONGEST_DOWNLOAD_MS, and after LONGEST_WAIT_MS the show starts anyway.
const wait = ms => new Promise(done => setTimeout(done, ms)), pictures = Promise.race([firstPictures, wait(LONGEST_DOWNLOAD_MS)]), { dataset, classList } = document.body;
Promise.race([prepareOpening(pictures), wait(LONGEST_WAIT_MS)]).then(async () => {
    loadRest(); preloadModel(); seekStars();
    await tryOut(() => !('asked' in dataset) && performance.now() < LONGEST_TRY_MS);   // the title's photograph hides every hitch, so this is the time: up to LONGEST_TRY_MS, and for as long as you aren't waiting for it
    for (const { animationName, effect, currentTime } of $('dawn').getAnimations()) if (animationName === 'settle') renderer.domElement.animate(effect.getKeyframes(), effect.getTiming()).currentTime = currentTime;   // if the photograph is still settling, the real one settles with it
    startSound();   // most browsers keep it silent until you press something, but then it is there at once
    classList.add('ready'); drawn = performance.now(); animate(drawn);
    if (dataset.asked) setTimeout(() => $(dataset.asked).click(), LIGHT_MS);   // what you pressed before it could do anything
});
