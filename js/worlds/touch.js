// touch.js — the world you're visiting feels your hand: where it is, and the eddies it leaves behind in cloud, dust and ice.
//
// Drag a finger across a world and it leaves a street of small whirlpools, like an oar through water. Hold still and one
// storm winds up under it. js/worlds/kit.js turns these into something every world's shader can use. The Sun feels it too.

import * as THREE from 'three';
import { camera } from '../scene.js';
import { state } from '../state.js';
import { onControls, pointer } from '../interaction.js';
import { isFlying } from '../camera.js';
import { surfaceMode } from '../surface.js';
import { clamp, damp, reducedMotion } from '../helpers.js';
import { LET_GO, touching, WAKES } from './kit.js';

const RIM = 1.12;                          // how far off its edge still counts as touching it, in radii
const STEP = .085, EDDY = .115, TURNS = 2.3;   // how far you move between eddies, how wide one is (both as a share of the radius), and how far round it winds, in radians
const PAUSE = .045;                        // and the least time between two, in seconds: a fast stroke leaves fewer, wider ones
const LIFE = 8, FRESH = 1.6;               // seconds an eddy lasts, and how long it stays bright
const TREMOR = .06;                        // how much of the window (as a share of half its height) a hand held still in the air wanders over: more of a small globe than of a big one
const STILL = .35, STORM = 5.2, STORM_SIZE = .30, STORM_LIFE = 12;   // the storm: after this long in one place it starts to wind up, to this many radians, this wide

const { smoothstep } = THREE.MathUtils, ray = new THREE.Raycaster(), aim = new THREE.Vector2(), middle = new THREE.Vector3(), q = new THREE.Quaternion();
const at = new THREE.Vector3(), was = new THREE.Vector3(), along = new THREE.Vector3(), side = new THREE.Vector3(), rest = new THREE.Vector3();
let world = null, hand = 1, still = 0, since = 0, hurry = false, storm = null, eddies = [];

// Where your hand is on a world, as a direction from its middle that turns with it. False if it isn't on it
function find(w) {
    ray.setFromCamera(aim.set(pointer.x, pointer.y), camera); middle.copy(w.position).sub(ray.ray.origin);
    const { direction } = ray.ray, near = middle.dot(direction), off = middle.lengthSq() - near * near, r = w.size;
    if (near < 0 || off > (r * RIM) ** 2) return false;
    at.copy(direction).multiplyScalar(near - Math.sqrt(Math.max(0, r * r - off))).sub(middle).normalize();   // past the edge it is the edge that you touch
    at.applyQuaternion(w.mesh.getWorldQuaternion(q).invert());
    return true;
}

export function updateTouch(dt) {
    const w = state.targetPlanet, { touch, finger, wakeAt, wakeHow, pointing, steady } = touching;
    // Leave, and what you stirred goes on turning until that world is out of your hands
    if (w !== world && (!world || world.visited < LET_GO)) { world = w; eddies = []; storm = null; still = 0; touch.value = pointing.value = 0; }
    const free = !!w && w === world && !isFlying() && !surfaceMode() && !state.film && !state.sheet && pointer.visible && !onControls(), on = free && find(world);
    pointing.value = damp(pointing.value, free ? 1 : 0, free ? 6 : 3, dt); if (free) touching.ray.value.copy(ray.ray.direction); if (pointing.value < .002) pointing.value = 0;
    if (on) {
        steady.value = Math.max(.07, pointer.source === 'hand' ? TREMOR * camera.position.distanceTo(world.position) * Math.tan(camera.fov * Math.PI / 360) / world.size : 0);
        if (touch.value < .02) { finger.value.copy(at); was.copy(at); rest.copy(at); still = 0; }
        finger.value.lerp(at, 1 - Math.exp(-16 * dt)).normalize();
        const f = finger.value;
        along.subVectors(f, was); since += dt; const moved = along.length();
        if (moved > STEP && since > PAUSE && !reducedMotion) {
            // One each side in turn, spinning opposite ways, like the wake of a ship
            side.crossVectors(f, along).normalize(); hand = -hand; since = 0; const wide = EDDY * Math.min(2, Math.sqrt(moved / STEP));
            eddies.unshift({ at: was.clone().addScaledVector(along, .5).addScaledVector(side, hand * wide * .55).normalize(), age: 0, room: 1, life: LIFE * (.75 + Math.random() * .5), wide: wide * (.75 + Math.random() * .6), turns: -hand * TURNS * (.7 + Math.random() * .5) });
            was.copy(f);
        }
        // Held in one place, a storm winds up: anticlockwise in the north and clockwise in the south, as on Earth
        still = rest.distanceTo(f) < steady.value ? still + dt : 0; if (!still) rest.copy(f);
        rest.lerp(f, 1 - Math.exp(-1.5 * dt));   // the world turns under a finger held still, and that isn't a stroke
        // There is only ever one. If the last is still blowing itself out, it goes on when you come back to it, and hurries off when you rest somewhere else
        hurry = false;
        if (still > STILL && !reducedMotion) {
            if (!storm) storm = { at: f.clone(), age: 0, life: STORM_LIFE, wide: 0, turns: 0, fresh: 1, spin: f.y < 0 ? -1 : 1, held: true };
            else if (!storm.held) { if (storm.at.distanceTo(f) < STORM_SIZE * .7) storm.held = true; else hurry = true; }
        }
        if (storm?.held) { if (!still) storm.held = false; else { storm.turns = damp(storm.turns, STORM * storm.spin, .55, dt); storm.wide = damp(storm.wide, STORM_SIZE, .7, dt); } }
    } else { still = 0; hurry = false; if (storm) storm.held = false; }
    touch.value = damp(touch.value, on ? 1 : 0, on ? 6 : 3, dt); if (touch.value < .002) touch.value = 0;

    if (storm) {
        const pace = hurry ? 9 : 1; storm.fresh = damp(storm.fresh, storm.held ? 1 : 0, storm.held ? 6 : pace / 3, dt);
        storm.age = storm.held ? damp(storm.age, 0, 4, dt) : storm.age + dt * pace; if (storm.age > storm.life) storm = null;
    }
    eddies.forEach((e, i) => { e.age += dt; e.room = damp(e.room, i < WAKES - 5 ? 1 : 0, 12, dt); });   // the oldest melt away before their places are needed
    eddies = eddies.filter(e => e.age < e.life).slice(0, WAKES - 1);
    // The first place is the storm's. The rest are the eddies, newest first
    for (let i = 0; i < WAKES; i++) {
        const e = i ? eddies[i - 1] : storm, to = wakeAt.value[i], how = wakeHow.value[i];
        if (!e) { to.w = 0; how.set(.1, 0); continue; }
        const t = e.age / e.life, wound = e === storm ? 1 : 1 - Math.exp(-e.age / .45), closing = 1 - smoothstep(t, .35, 1) * .8;   // it winds up quickly, then slowly closes
        to.set(e.at.x, e.at.y, e.at.z, e.turns * wound * (1 - smoothstep(t, .6, 1)) * (e.room ?? 1)); how.set(Math.max(e.wide * closing, .004), e === storm ? clamp(e.fresh) : Math.exp(-e.age / FRESH) * e.room);
    }
}
