// hand.js — draws your hand in space as glowing dust, and works out where it is in 3D.
//
// Each grain chases its place on the hand at its own speed, so the hand smears into trails
// when you move fast and settles when you hold still. It also acts as a lantern: main.js
// passes `palm` to the planet and asteroid shaders, which light up near it.

import * as THREE from 'three';
import { scene, camera } from './scene.js';
import { state } from './state.js';
import { makeDotTexture, damp } from './helpers.js';

const COUNT = 1800, MAX_OPACITY = 0.85, GRAIN = 0.0127;
// Pairs of MediaPipe landmarks joined by a bone, and triangles that fill in the palm
const BONES = [[0, 1], [1, 2], [2, 3], [3, 4], [0, 5], [5, 6], [6, 7], [7, 8], [5, 9], [9, 10], [10, 11], [11, 12], [9, 13], [13, 14], [14, 15], [15, 16], [13, 17], [17, 18], [18, 19], [19, 20], [0, 17], [0, 9], [0, 13]];
const PALM = [[5, 0, 17], [0, 9, 13], [5, 9, 0], [13, 17, 0]];
const any = list => list[(Math.random() * list.length) | 0];

const grains = Array.from({ length: COUNT }, (_, i) => {
    const inPalm = i % 4 === 0, spread = inPalm ? 0.05 : 0.035 + Math.random() ** 3 * 0.16;
    let u = Math.random(), v = inPalm ? Math.random() : 0;
    if (u + v > 1) { u = 1 - u; v = 1 - v; }
    return { on: any(inPalm ? PALM : BONES), u, v, speed: 5 + Math.random() ** 2 * 26, off: [0, 1, 2].map(() => (Math.random() - 0.5) * spread) };
});
const pos = new Float32Array(COUNT * 3), geo = new THREE.BufferGeometry();
geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
const mat = new THREE.PointsMaterial({ color: 0xffb066, map: makeDotTexture(), transparent: true, opacity: 0, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending });
const dust = new THREE.Points(geo, mat); dust.frustumCulled = false; dust.renderOrder = 20;
scene.add(dust);

const joints = Array.from({ length: 21 }, () => new THREE.Vector3());
export const palm = new THREE.Vector3();
export let handAlpha = 0;   // fades in and out as the hand comes and goes
let snap = true;            // after an absence, jump to the hand instead of flying in from where it left

// depth = how far in front of the camera the hand floats
let lastView = camera;
const lastPosition = new THREE.Vector3();
export function updateHand(dt, depth, view = camera) {
    if (view !== lastView || view !== camera && lastPosition.distanceToSquared(view.position) > depth * depth * .07) snap = true;
    lastView = view; lastPosition.copy(view.position);
    const hand = state.hand, half = Math.tan(THREE.MathUtils.degToRad(view.fov / 2)) * depth, s = hand.size * half;
    joints.forEach((j, i) => {
        const [x, y, z] = hand.points[i];
        j.set(x * half * view.aspect, y * half, -depth - z * half * 1.4).applyMatrix4(view.matrixWorld);
    });
    palm.copy(joints[9]).add(joints[0]).multiplyScalar(0.5);
    for (let i = 0; i < COUNT; i++) {
        const g = grains[i], A = joints[g.on[0]], B = joints[g.on[1]], C = joints[g.on[2] ?? g.on[0]];
        const w = 1 - g.u - g.v, k = snap ? 1 : 1 - Math.exp(-g.speed * dt), o = i * 3;
        pos[o] += (A.x * w + B.x * g.u + C.x * g.v + g.off[0] * s - pos[o]) * k;
        pos[o + 1] += (A.y * w + B.y * g.u + C.y * g.v + g.off[1] * s - pos[o + 1]) * k;
        pos[o + 2] += (A.z * w + B.z * g.u + C.z * g.v + g.off[2] * s - pos[o + 2]) * k;
    }
    snap = !hand.present && handAlpha < 0.02;
    handAlpha = damp(handAlpha, hand.present ? 1 : 0, 6, dt);
    mat.opacity = handAlpha * MAX_OPACITY; mat.size = half * GRAIN * Math.max(0.85, hand.size / 0.2) ** 0.7;   // bigger grains when the hand is close, so it doesn't thin out
    geo.attributes.position.needsUpdate = true;
}
