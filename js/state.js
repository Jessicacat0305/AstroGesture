// state.js — the app's changing values, kept in one shared object.
//
// Files can't share a plain variable that one changes and another reads, but they can
// share an object (it's passed by reference). So gestures.js sets e.g. state.freeZoom and
// main.js sees the new value. Anything that changes while the app runs lives here.

export const HOME = { freeZoom: 1800, cameraAngleY: 0, cameraAngleX: 0.3 };   // the view "Recentre" returns to
export const ZOOM_MIN = 620, ZOOM_MAX = 5200;

export const state = {
    started: false,          // false while the title is up
    isSelectionMode: false,  // false = the whole system; true = visiting one planet
    targetPlanet: null,      // the planet object the camera is framing (selection mode)
    figure: null,            // the constellation it is framing instead, or the open sky, which has no id (js/atlas/shot.js). Then targetPlanet is null
    currentIdx: 2,           // which planet is selected (index into planets[])
    ...HOME,                 // free-mode camera: distance from the Sun and orbit angles
    focusYaw: 0, focusPitch: 0, focusZoom: 1,   // selection-mode camera, relative to the default framing
    reach: 0,                // how far you have raised your eyes above the whole system, in radians. A little further and you are up among the stars (js/steer.js)
    sheet: false,            // the controls sheet is open
    film: false,             // the film that starts when you crush the Sun is playing (js/finale/director.js)
    orbits: true,            // orbit lines and the grid of space; O turns them off for a clean sky
    allow: { turn: true, zoom: true, planets: true, swipe: true, back: true, dock: true, tools: true, land: true, stars: true },   // the tutorial switches these off and on
    follow: 14,              // how tightly the camera follows your hand; low = glides

    // Your hand, in screen space (-1..1 both ways). Written by gestures.js from the webcam,
    // or by interaction.js as a stand-in that follows the mouse when no hand is in view.
    hand: {
        camera: 'off',       // 'off' | 'loading' | 'on' | 'blocked'
        tracked: false,      // the webcam can see a real hand
        raised: true,        // it is held up. One that lies on the table or is on its way to your lap isn't
        present: false,      // a hand (real or stand-in) should be drawn
        points: Array.from({ length: 21 }, () => [0, 0, 0]),
        size: 0.2,           // how big it looks
        grip: 0,             // 1 = closed
        meant: false,        // and it was open before. A hand that comes in closed may only be under your chin
        pose: 'open hand',   // what gestures.js thinks it's seeing, in words
        near: false, far: false, edge: false,   // too close / too far / leaving the webcam picture
    },
};

// The constellations you can visit (js/atlas) are fetched once the title is ready. Until they are here these do nothing, except remember what you asked for
export const atlas = {
    asked: undefined,        // the one you wanted before they had come, or null for wherever you were last
    inSky: () => null,       // the one you're resting on in the sky (js/constellations.js)
    waving: false,           // the Sun's light is on its way over the whole sky (js/atlas/lamp.js)
    visit(id = null) { atlas.asked = id; }, open() {}, has: () => false, note: () => 2, next() {}, tap() {}, turn() {}, look() {}, peek() {}, under: () => null, fill() {}, hint: () => '', update() {},
};
// The open sky: among the stars, but not at any one constellation (openSky in js/atlas/shot.js)
export const openSky = () => !!state.figure && !state.figure.id;

const TURN = Math.PI * 2;
export const turned = () => Math.abs(state.cameraAngleY - Math.round(state.cameraAngleY / TURN) * TURN);   // how far from facing home

export function resetView() {
    state.follow = 3;        // glide back instead of snapping
    if (state.isSelectionMode) Object.assign(state, { focusYaw: 0, focusPitch: 0, focusZoom: 1 });
    else Object.assign(state, HOME, { cameraAngleY: Math.round(state.cameraAngleY / TURN) * TURN });   // the short way round
}
