// camera.js — the film camera: opening fly-in, flights between planets, and the framing of
// each shot. Every flight starts from wherever the camera is now, so it can be interrupted.

import * as THREE from 'three';
import { camera, grade, BASE_FOV } from './scene.js';
import { state, HOME } from './state.js';
import { planets, worlds } from './bodies.js';
import { clamp, damp, mix, easeInOut, reducedMotion } from './helpers.js';
import { CUES, howLong } from './finale/timeline.js';

// The opening shot. The planets are born while it plays (js/finale/genesis.js), and it lands just after they settle
export const INTRO_SECONDS = howLong('opening', CUES.genesis.bang, CUES.genesis.settled + .5);
const FLY_IN_SECONDS = 2.6, FLY_OUT_SECONDS = 2.4;
const UP = new THREE.Vector3(0, 1, 0);
const SUN_WIDE = 1.35;   // the Sun stands further back than a planet, so its glow fits beside the card
// The title shot: the Sun rising into the bottom of the frame
const from = new THREE.Vector3(0, 62, 330), fromLook = new THREE.Vector3(0, 152, 0), look = fromLook.clone();
const end = new THREE.Vector3(), endLook = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3(), last = new THREE.Vector3();
let t = reducedMotion ? 1 : 0, seconds = INTRO_SECONDS, intro = !reducedMotion, target = null;
let yaw = state.cameraAngleY, pitch = state.cameraAngleX, dist = state.freeZoom, fYaw = 0, fPitch = 0, fZoom = 1, warp = 0, bars = 0, flare = 0;
camera.position.copy(from); last.copy(from);

export const isFlying = () => t < 0.75;

// Where the camera should be for the current mode
function aim(time) {
    const sway = reducedMotion ? 0 : 1;
    if (target) {
        const { size, ringTex } = target.mesh.userData, wide = ringTex ? 1.75 : target.star ? SUN_WIDE : 1, p = target.position;
        if (target.star) {
            // Every side of the Sun is lit: face it from wherever you were looking at the system from
            end.set(Math.sin(yaw), 0.16, Math.cos(yaw)).normalize();
        } else {
            // Stand on the sunlit side, off to one side, so the terminator is always in shot
            a.copy(p).normalize().negate(); b.crossVectors(UP, a).normalize();
            end.copy(a).multiplyScalar(0.62).addScaledVector(b, -0.78).addScaledVector(UP, 0.16).normalize();
        }
        end.applyAxisAngle(UP, fYaw + sway * Math.sin(time * 0.12) * 0.06);
        b.crossVectors(UP, end).normalize(); end.applyAxisAngle(b, -fPitch);
        end.multiplyScalar(size * 4.1 * wide * fZoom).add(p);
        // Look past the planet so it sits right of centre, leaving room for the title
        b.subVectors(p, end).cross(UP).normalize(); endLook.copy(p).addScaledVector(b, -size * 0.85 * wide);
    } else {
        const y = yaw + sway * Math.sin(time * 0.05) * 0.12;
        end.set(Math.sin(y) * Math.cos(pitch), Math.sin(pitch), Math.cos(y) * Math.cos(pitch)).multiplyScalar(dist); endLook.set(0, 0, 0);
    }
}

// The home view as it will be at `time`, for the film's last shot to land on without a jump
export function homeShot(time, position, lookAt) {
    target = null; t = 1; intro = false; yaw = HOME.cameraAngleY; pitch = HOME.cameraAngleX; dist = HOME.freeZoom; warp = bars = 0;
    aim(time); position.copy(end); lookAt.copy(endLook);
}

// Before you begin: almost still, breathing slightly
function titleShot(time) {
    const s = reducedMotion ? 0 : 1;
    camera.position.set(Math.sin(time * 0.13) * 9 * s, 62 + Math.sin(time * 0.17) * 3 * s, 330); look.copy(fromLook);
    camera.lookAt(look); camera.updateMatrixWorld(); from.copy(camera.position);
}

export function updateCamera(dt, time) {
    if (!state.started) { titleShot(time); last.copy(camera.position); updateFlare(dt); return; }
    const k = state.follow;
    yaw = damp(yaw, state.cameraAngleY, k, dt); pitch = damp(pitch, state.cameraAngleX, k, dt); dist = Math.exp(damp(Math.log(dist), Math.log(state.freeZoom), Math.min(k, 8), dt));
    fYaw = damp(fYaw, state.focusYaw, k, dt); fPitch = damp(fPitch, state.focusPitch, k, dt); fZoom = damp(fZoom, state.focusZoom, Math.min(k, 8), dt);
    if (state.targetPlanet !== target) {
        target = state.targetPlanet;
        from.copy(camera.position); fromLook.copy(look); t = reducedMotion ? 1 : 0; seconds = target ? FLY_IN_SECONDS : FLY_OUT_SECONDS; intro = false; fYaw = fPitch = 0; fZoom = 1;
    }
    aim(time);
    t = Math.min(1, t + dt / seconds);
    const e = easeInOut(t);
    if (t < 1) {
        // Bend the path outward so it never cuts through the Sun
        a.copy(from).add(end).multiplyScalar(0.5); b.copy(a).setY(0).normalize();
        a.addScaledVector(b, Math.max(0, 420 - a.length())).addScaledVector(UP, intro ? 60 : from.distanceTo(end) * 0.12);
        camera.position.set(0, 0, 0).addScaledVector(from, (1 - e) ** 2).addScaledVector(a, 2 * e * (1 - e)).addScaledVector(end, e * e);
        look.lerpVectors(fromLook, endLook, easeInOut(clamp(t * (intro ? 1 : 1.35))));
    } else { camera.position.copy(end); look.copy(endLook); }
    camera.lookAt(look);

    // Warp streaks and a wider lens while travelling fast
    const speed = camera.position.distanceTo(last) / Math.max(dt, 1e-3); last.copy(camera.position);
    warp = damp(warp, t < 1 && !intro && !reducedMotion ? clamp(speed / 2600) : 0, 7, dt);
    camera.fov = mix(BASE_FOV, BASE_FOV + 12, warp); camera.updateProjectionMatrix(); camera.updateMatrixWorld();
    bars = damp(bars, target && t > 0.3 ? 1 : 0, 3.5, dt);
    grade.warp.value = warp; grade.bars.value = bars;
    updateFlare(dt);
}

// The lens flare only shows while the Sun is really in view
function updateFlare(dt) {
    a.set(0, 0, 0).project(camera); const x = a.x, y = a.y;
    let seen = a.z < 1 && Math.abs(x) < 1.1 && Math.abs(y) < 1.1 ? 1 : 0;
    const d = camera.position.length(); b.copy(camera.position).negate().normalize();
    planets.forEach(p => {
        a.subVectors(p.position, camera.position); const along = a.dot(b);
        if (along > 0 && along < d && a.addScaledVector(b, -along).length() < p.mesh.userData.size) seen = 0;
    });
    flare = damp(flare, seen, 8, dt); grade.sun.value.set(x * 0.5 + 0.5, y * 0.5 + 0.5, flare);
}

// Is the Sun in the way?
export function behindSun(i) {
    if (worlds[i].star) return false;
    b.copy(planets[i].position).sub(camera.position); const far = b.length(); b.normalize();
    const along = -camera.position.dot(b);
    return along > 0 && along < far && Math.sqrt(Math.max(0, camera.position.lengthSq() - along * along)) < 100;
}

// Nearest planet to a point on screen (-1..1), or -1. It may be up to `reach` px from the planet's edge,
// and the one already held keeps its claim until another is clearly nearer. `skip(x, y, i)` rules planets out.
// The Sun only counts when you're on it or just off its edge, so the planets crowding round it stay easy to pick.
const SUN_REACH = 24;
export function planetAt(x, y, reach = 30, held = -1, skip = null) {
    let best = -1, bestD = Infinity;
    worlds.forEach((p, i) => {
        a.copy(p.position).project(camera); if (a.z > 1) return;
        if (Math.abs(a.x) > 0.98 || Math.abs(a.y) > 0.98 || skip?.((a.x + 1) / 2 * innerWidth, (1 - a.y) / 2 * innerHeight, i)) return;
        const d = Math.hypot((a.x - x) * innerWidth / 2, (a.y - y) * innerHeight / 2);
        const r = p.mesh.userData.size / camera.position.distanceTo(p.position) / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * innerHeight / 2;
        const gap = Math.max(0, d - r) * (i === held ? 0.65 : 1);
        if (gap < (p.star ? Math.min(reach, SUN_REACH) : reach) && gap < bestD) { bestD = gap; best = i; }
    });
    return best;
}
