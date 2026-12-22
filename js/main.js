// main.js — the starting point. Pulls in the other files and runs the animation loop.
//
// Importing a file runs its code, so importing scene.js, bodies.js, ui.js and the rest
// sets everything up. Then animate() runs once per frame to draw and move things.

import * as THREE from 'three';
import { camera, composer, grade, renderer } from './scene.js';
import { state } from './state.js';
import { shared, updateBodies } from './bodies.js';
import { INTRO_SECONDS, updateCamera } from './camera.js';
import { updateSurface } from './surface.js';
import { startSound, toggleSound, updateSound } from './sound.js';
import { updateHand, palm, handAlpha } from './hand.js';
import { initInteraction, updateInteraction, pointer, on } from './interaction.js';
import { updateUI, updateCard, updateStatus, begin, onUI, say } from './ui.js';
import { updateDock, portraits } from './dock.js';
import { updateConstellations } from './constellations.js';
import { updateOverlay } from './overlay.js';
import { startTutorial, stopTutorial, tutoring, updateTutorial, openControls, closeControls, controlsOpen } from './tutorial.js';
import { preloadModel, startHand, stopHand } from './gestures.js';
import { playFinale, prepareOpening, squeezeSun } from './finale/director.js';
import { clamp, damp, easeOut, mix, reducedMotion } from './helpers.js';

const FADE_SECONDS = 1.6, LONGEST_WAIT_MS = 6000, IDLE_MS = 8000, TUTORIAL_DELAY_MS = INTRO_SECONDS * 900;
let time = 0, grip = 0, drawn = 0;

// A screen that refreshes 120 times a second is more than the film can always keep up with, and sixty even frames a second
// look smoother than ninety uneven ones. So once the film has fallen behind, it sits out refreshes until it is over.
let seen = 0, refresh = 1 / 60, late = 0, every = 1, turn = 0;
function sitOut(now) {
    const gap = Math.min((now - seen) / 1000, 0.02); seen = now;
    if (!state.film) { refresh += gap < refresh ? (Math.max(gap, 1 / 250) - refresh) * 0.1 : refresh * 0.002; late = 0; every = 1; }   // how often this screen refreshes: near the shortest wait there has been lately
    else if (every === 1) { late = damp(late, gap > refresh * 1.5 ? 1 : 0, 1.5, gap); if (late > 0.2) every = Math.max(1, Math.round(1 / 60 / refresh)); }
    return ++turn % every > 0;
}

function animate(now) {
    requestAnimationFrame(animate);
    if (sitOut(now)) return;
    // Seconds since the last frame, so motion is the same at 60Hz and 120Hz. By the screen's clock, not by when this code
    // gets its turn: hand tracking can hold that up, and uneven steps look like stutter even when every frame is on time.
    // Capped so nothing jumps after the tab has been in the background.
    const dt = clamp((now - drawn) / 1000, 0, 0.05); drawn = now; time += dt;
    grade.time.value = time; grade.fade.value = reducedMotion ? 1 : easeOut(clamp(time / FADE_SECONDS));

    updateInteraction(dt);
    // The film that starts when you crush the Sun runs instead of the app until it's over
    const film = playFinale(dt, time);
    if (!film) {
        updateBodies(dt, time, state.targetPlanet, pointer.source === 'hand' && pointer.over?.type === 'planet', pointer.over?.type === 'planet' ? pointer.over.index : -1);
        updateCamera(dt, time); squeezeSun(dt);
    }
    const view = film ?? updateSurface(dt, time);
    updateSound(dt);

    // Your hand floats between the camera and whatever you're looking at, and lights what's near it
    const focus = state.targetPlanet; if (film) state.hand.present = false;   // the film draws it itself
    const depth = view !== camera ? 2.4 : Math.max(focus ? camera.position.distanceTo(focus.position) * 0.62 : camera.position.length() * 0.5, 12);
    updateHand(dt, depth, view);
    grip = damp(grip, state.hand.grip, 9, dt);
    shared.hand.value.copy(palm); shared.handI.value = handAlpha * mix(1, 2.2, grip); shared.handR.value = depth * 0.22;

    if (!film) updateDock(dt);
    updateCard(dt, portraits); updateStatus(dt, pointer.source); updateOverlay(dt, view); updateTutorial(dt);
    updateConstellations(dt);
    // Controls step back when nobody is using them, and return on any movement
    document.body.classList.toggle('idle', state.started && !film && !tutoring() && !controlsOpen() && !pointer.pressed && performance.now() - pointer.lastInput > IDLE_MS);
    composer.render(dt);
}

const $ = id => document.getElementById(id);
const toggleHand = () => (state.hand.camera === 'on' ? stopHand() : startHand());
$('begin_hand').addEventListener('click', () => { begin(); startHand(); });
$('begin_mouse').addEventListener('click', begin);
$('hand_btn').addEventListener('click', toggleHand);
$('sound_btn').addEventListener('click', toggleSound);
onUI('begin', startSound);
// C switches the camera and M switches the sound.
addEventListener('keydown', e => {
    if (!state.started || e.repeat || e.metaKey || e.ctrlKey || e.altKey || /INPUT|TEXTAREA/.test(e.target.tagName)) return;
    const key = e.key.toLowerCase();
    if (key === 'c') toggleHand();
    if (key === 'm') toggleSound();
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

updateUI(); say('');
initInteraction(renderer.domElement);
// Hold the first shot until the textures are in, so nothing pops. After LONGEST_WAIT_MS the show starts anyway.
const textures = new Promise(done => { THREE.DefaultLoadingManager.onLoad = done; });
Promise.race([prepareOpening(textures), new Promise(done => setTimeout(done, LONGEST_WAIT_MS))]).then(() => {
    document.body.classList.add('ready'); drawn = performance.now(); animate(drawn);
    setTimeout(preloadModel, 1500);   // after the title has faded in, so loading can't stutter that
});
