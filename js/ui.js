// ui.js — the 2D HTML overlay (status bar, info panel, nav arrows, reset button).
// It reads `state` to decide what to show, and the reset button writes back to `state`.
// The 3D scene never touches the DOM directly; it all funnels through here.

import { state } from './state.js';
import { planets } from './bodies.js';

const status = document.getElementById("status"), infoPanel = document.getElementById("info_panel");
const leftArrow = document.getElementById("left_arrow"), rightArrow = document.getElementById("right_arrow"), selectionHint = document.getElementById("selection_hint");
const resetBtn = document.getElementById("reset_btn");
// The lock-on reticle is positioned every frame by the animation loop, so main.js needs it.
export const reticle = document.getElementById("reticle");

// Redraw the whole overlay to match the current mode. Called whenever state changes.
export function updateUI() {
    if (!state.isSelectionMode) {
        leftArrow.style.display = "none"; rightArrow.style.display = "none"; selectionHint.style.display = "none";
        infoPanel.classList.remove("show");
        resetBtn.innerText = "Reset View";
        status.innerHTML = "👍🏻 Thumbs Up: Select Mode &nbsp;·&nbsp; ✌🏻 V-Sign: Reset View"; return;
    }
    leftArrow.style.display = "block"; rightArrow.style.display = "block"; selectionHint.style.display = "block";
    infoPanel.classList.add("show");
    resetBtn.innerText = "Exit Selection";
    const pData = planets[state.currentIdx].mesh.userData;
    document.getElementById("planet_name").innerText = pData.name;
    document.getElementById("planet_desc").innerText = pData.desc;
    document.getElementById("planet_dist").innerText = pData.dist;
    document.getElementById("planet_type").innerText = pData.type;
    const prevIdx = (state.currentIdx - 1 + planets.length) % planets.length, nextIdx = (state.currentIdx + 1) % planets.length;
    document.getElementById("prev_name").innerText = planets[prevIdx].mesh.name;
    document.getElementById("next_name").innerText = planets[nextIdx].mesh.name;
    state.targetPlanet = planets[state.currentIdx]; state.targetDistance = state.targetPlanet.mesh.userData.size * 3.5;
    status.innerHTML = "Selection Mode: Swipe or Click ◄ ► to Cycle | Open Palm to Exit";
}

// Move the selection by `step` planets (+1 = next, -1 = prev), wrapping around.
// Shared by the on-screen ◄ ► arrows and the hand-swipe gesture.
export function cyclePlanet(step) {
    if (!state.isSelectionMode) return;
    state.currentIdx = (state.currentIdx + step + planets.length) % planets.length;
    updateUI();
}

leftArrow.addEventListener('click', () => cyclePlanet(-1));
rightArrow.addEventListener('click', () => cyclePlanet(1));

resetBtn.addEventListener('click', () => {
    if (state.isSelectionMode) { state.isSelectionMode = false; state.targetPlanet = null; updateUI(); }
    else { state.cameraAngleY = 0; state.cameraAngleX = 0.3; state.freeZoom = 1500; }   // recentre the home view
});
