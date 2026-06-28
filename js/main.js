// main.js — the starting point. Pulls in the other files and runs the animation loop.
//
// Importing a file runs its code, so importing scene.js, bodies.js, ui.js and gestures.js
// sets everything up. Then animate() runs once per frame to draw and move things.

import * as THREE from 'three';
import { camera, controls, composer } from './scene.js';
import { state } from './state.js';
import { planets, moons, earthClouds, sun, belt, comet, cometOrbit, cometWorld, tailLen, tailPositions, tailGeo } from './bodies.js';
import { updateUI, reticle } from './ui.js';
import { initMediaPipe } from './gestures.js';

let tick = 0;
function animate() {
    requestAnimationFrame(animate);
    tick++;

    planets.forEach(p => { if (!state.isSelectionMode) p.orbit.rotation.y += p.speed; p.mesh.rotation.y += 0.01; });
    moons.forEach(m => m.orbit.rotation.y += m.speed);
    if (earthClouds) earthClouds.rotation.y += 0.012;
    sun.rotation.y += 0.0012;
    belt.rotation.y += 0.0008;

    // Comet motion + trailing particle tail (newest point at the head)
    cometOrbit.rotation.y += 0.004;
    comet.getWorldPosition(cometWorld);
    for (let i = tailLen - 1; i > 0; i--) {
        tailPositions[i * 3] = tailPositions[(i - 1) * 3];
        tailPositions[i * 3 + 1] = tailPositions[(i - 1) * 3 + 1];
        tailPositions[i * 3 + 2] = tailPositions[(i - 1) * 3 + 2];
    }
    tailPositions[0] = cometWorld.x; tailPositions[1] = cometWorld.y; tailPositions[2] = cometWorld.z;
    tailGeo.attributes.position.needsUpdate = true;

    if (state.targetPlanet) {
        const worldPos = new THREE.Vector3(); state.targetPlanet.mesh.getWorldPosition(worldPos);
        controls.target.lerp(worldPos, 0.1);
        const currentPos = camera.position.clone();
        const direction = currentPos.sub(worldPos).normalize();
        camera.position.lerp(worldPos.clone().add(direction.multiplyScalar(state.targetDistance)), 0.1);

        // Project planet to screen and lock the reticle onto it
        const sp = worldPos.clone().project(camera);
        if (sp.z < 1) {
            reticle.style.display = "block";
            reticle.style.left = (sp.x * 0.5 + 0.5) * window.innerWidth + "px";
            reticle.style.top = (-sp.y * 0.5 + 0.5) * window.innerHeight + "px";
        } else { reticle.style.display = "none"; }
    } else {
        reticle.style.display = "none";
        const targetX = state.freeZoom * Math.sin(state.cameraAngleY) * Math.cos(state.cameraAngleX);
        const targetY = state.freeZoom * Math.sin(state.cameraAngleX);
        const targetZ = state.freeZoom * Math.cos(state.cameraAngleY) * Math.cos(state.cameraAngleX);
        camera.position.x += (targetX - camera.position.x) * 0.05;
        camera.position.y += (targetY - camera.position.y) * 0.05;
        camera.position.z += (targetZ - camera.position.z) * 0.05;
        controls.target.lerp(new THREE.Vector3(0, 0, 0), 0.05);
    }
    controls.update();
    composer.render();
}

updateUI(); initMediaPipe(); animate();
