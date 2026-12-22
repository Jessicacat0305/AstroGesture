// space.js — what everything in space shares: the values every shader reads, and the group it all hangs in.
// The Sun stands at the middle of it, so the direction to the light is always -position.

import * as THREE from 'three';
import { scene } from './scene.js';

export const shared = {
    time: { value: 0 },
    hand: { value: new THREE.Vector3(0, 1e6, 0) },   // the hand's position in space (main.js moves it)
    handI: { value: 0 },                              // how bright its light is
    handR: { value: 200 },                            // how far that light reaches
    rockDim: { value: 1 },                            // the belt steps back while a planet is selected, so it doesn't fight the text
    // The Sun being crushed (js/finale/crush.js). All of these are 0 the rest of the time
    crush: { value: 0 },                              // how hard it is being squeezed: 1 = as far as a hold can, 2 = gone
    pull: { value: 0 },                               // how far everything round it is being dragged in
    jolt: { value: new THREE.Vector2(0, 9) },         // the last time it gave way: how hard, and how many seconds ago
    boil: { value: 0 },                               // the Sun's own clock, which runs faster while it's squeezed
};
export const solarSystem = new THREE.Group();
scene.add(solarSystem);
export const additive = { blending: THREE.AdditiveBlending, transparent: true, depthWrite: false };
