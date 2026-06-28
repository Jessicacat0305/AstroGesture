// state.js — the app's changing values, kept in one shared object.
//
// Files can't share a plain variable that one changes and another reads, but they can
// share an object (it's passed by reference). So gestures.js sets e.g. state.freeZoom and
// main.js sees the new value. Anything that changes while the app runs lives here.

export const state = {
    isSelectionMode: false,  // false = free-fly the whole system; true = locked onto one planet
    targetPlanet: null,      // the planet object the camera is framing (selection mode)
    currentIdx: 0,           // which planet is selected (index into planets[])
    targetDistance: 1500,    // how far the camera sits from the focused planet
    freeZoom: 1500,          // camera distance from the Sun in free mode (hand push/pull changes this)
    cameraAngleY: 0,         // free-mode orbit angle, left/right
    cameraAngleX: 0.3,       // free-mode orbit angle, up/down
};
