// state.js — the app's changing values, kept in one shared object.
//
// Files can't share a plain variable that one changes and another reads, but they can
// share an object (it's passed by reference). So gestures.js sets e.g. state.freeZoom and
// main.js sees the new value. Anything that changes while the app runs lives here.

export const HOME = { freeZoom: 1800, cameraAngleY: 0, cameraAngleX: 0.3 };   // the view "Reset" returns to
export const ZOOM_MIN = 620, ZOOM_MAX = 5200;

export const state = {
    isSelectionMode: false,  // false = free-fly the whole system; true = locked onto one planet
    targetPlanet: null,      // the planet object the camera is framing (selection mode)
    currentIdx: 2,           // which planet is selected (index into planets[])
    focusZoom: 1,            // selection-mode distance multiplier (mouse wheel)
    ...HOME,                 // free-mode camera: distance from the Sun and orbit angles

    // Your hand, in screen space (-1..1 both ways). Written by gestures.js from the webcam,
    // or by pointer.js as a stand-in that follows the mouse when no hand is in view.
    hand: {
        tracked: false,      // the webcam can see a real hand
        present: false,      // a hand (real or stand-in) should be drawn
        points: Array.from({ length: 21 }, () => [0, 0, 0]),
        size: 0.2,           // how big it looks
        grip: 0,             // 1 = closed fist
        hold: 0,             // 0..1 progress of a pose being held
        holdColor: '#fff',
    },
};

export function resetView() { Object.assign(state, HOME); }
