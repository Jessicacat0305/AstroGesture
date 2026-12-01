// main.js — the starting point. Pulls in the other files and runs the animation loop.
//
// Importing a file runs its code, so importing scene.js, bodies.js, ui.js and gestures.js
// sets everything up. Then animate() runs once per frame to draw and move things.

import * as THREE from 'three';
import { camera, composer, grade, renderer } from './scene.js';
import { state } from './state.js';
import { planets, shared, updateBodies } from './bodies.js';
import { updateCamera, planetAt, isFlying } from './camera.js';
import { updateHand, palm, handAlpha } from './hand.js';
import { initPointer, updatePointer } from './pointer.js';
import { updateUI, showHover, showHold } from './ui.js';
import { initMediaPipe } from './gestures.js';
import { clamp, damp, easeOut, mix, reducedMotion } from './helpers.js';

const FADE_SECONDS = 1.4, LONGEST_WAIT_MS = 6000;
const clock = new THREE.Clock(), v = new THREE.Vector3();
let time = 0, grip = 0;

function animate() {
    requestAnimationFrame(animate);
    // Seconds since the last frame, so motion is the same at 60Hz and 120Hz.
    // Capped so nothing jumps after the tab has been in the background.
    const dt = Math.min(clock.getDelta(), 0.05); time += dt;
    grade.time.value = time; grade.fade.value = reducedMotion ? 1 : easeOut(clamp(time / FADE_SECONDS));

    updatePointer(dt);
    updateBodies(dt, time, state.targetPlanet);
    updateCamera(dt, time);

    // Your hand floats between the camera and whatever you're looking at, and lights what's near it
    const focus = state.targetPlanet;
    const depth = Math.max(focus ? camera.position.distanceTo(focus.position) * 0.62 : camera.position.length() * 0.5, 12);
    updateHand(dt, depth);
    grip = damp(grip, state.hand.grip, 9, dt);
    shared.hand.value.copy(palm); shared.handI.value = handAlpha * mix(1, 2.2, grip); shared.handR.value = depth * 0.22;

    // In free mode, the planet under your hand is the one that gets selected
    const [x, y] = state.hand.points[9];
    const i = !state.isSelectionMode && state.hand.present && !isFlying() ? planetAt(x, y, 40) : -1;
    if (i >= 0) { state.currentIdx = i; v.copy(planets[i].position).project(camera); }
    showHover(i, v.x, v.y); showHold(state.hand);

    composer.render(dt);
}

updateUI();
initPointer(renderer.domElement);
// Hold the opening shot until the textures and the hand model are in, so loading doesn't stutter it.
// (The model load never blocks for long: after LONGEST_WAIT_MS the show starts anyway.)
const textures = new Promise(done => { THREE.DefaultLoadingManager.onLoad = done; });
const model = initMediaPipe();
Promise.race([Promise.all([textures, model]), new Promise(done => setTimeout(done, LONGEST_WAIT_MS))]).then(() => {
    document.body.classList.add('ready'); clock.start(); animate();
});
