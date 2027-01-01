// surface.js — landing on a world: the way down and up, looking round, and what your finger touches there.
// The nine places themselves are in js/landings/, one file each. Each is built when it is first needed.

import * as THREE from 'three';
import { camera, grade, renderPass, renderer, scene } from './scene.js';
import { solarSystem } from './bodies.js';
import { isFlying } from './camera.js';
import { state } from './state.js';
import { onControls, pointer } from './interaction.js';
import { clamp, damp, mix, reducedMotion } from './helpers.js';
import { direction, smooth } from './landings/detail.js';
import { createWeather, updateWeather } from './landings/weather.js';
import mercury from './landings/mercury.js';
import venus from './landings/venus.js';
import earth from './landings/earth.js';
import mars from './landings/mars.js';
import jupiter from './landings/jupiter.js';
import saturn from './landings/saturn.js';
import uranus from './landings/uranus.js';
import neptune from './landings/neptune.js';
import sun from './landings/sun.js';

export const FOCUS_NEAR = 0.75, LAND_HINT_AT = 0.84;
const DIVE_PUSH = 0.155, PUSH_PAUSE = 0.19, PUSH_RELAX = 2.8;
const DIVE_SECONDS = reducedMotion ? 0.36 : 2.05;
const HEAD_TURN = 1.05, HEAD_EASE = 4.5, MIN_PITCH = -1.24, MAX_PITCH = 1.35;   // how far a drag turns your head, and how gently the view follows (lower = calmer, steadier)
const SUN_FLARES = [.19, .40, .13, 0, 0, .055, .025, .02, 0];
const sites = { Mercury: mercury, Venus: venus, Earth: earth, Mars: mars, Jupiter: jupiter, Saturn: saturn, Uranus: uranus, Neptune: neptune, Sun: sun };

export const landingSite = () => sites[state.targetPlanet?.mesh.name];
const built = new Map();
const surfaceCamera = new THREE.PerspectiveCamera(51, 1, 0.12, 22000);
const projectedSun = new THREE.Vector3(), viewDirection = new THREE.Vector3();
const renderHeight = { value: 1 };
const passage = grade.passage.value;
let visit = null, charge = 0, chargedAt = 0, chargePlanet = null, showing = null;
let preview = 0, previewSite = null;

export const canLand = () => !!landingSite() && !visit && !isFlying() && !state.sheet && state.allow.land;
export const surfaceObjects = () => surfaceMode() === 'landed' ? visit.world.landmarks : null;
export const surfaceMode = () => visit && (visit.back ? 'lifting' : visit.progress < 1 ? 'diving' : 'landed');
export function readSurfaceSound(out) {
    out.kind = visit?.world.site.kind;
    out.mode = surfaceMode();
    out.progress = visit?.progress ?? 0;
    out.gust = visit?.world.weather.gust.value ?? 0;
    out.flash = visit?.world.weather.flash.value ?? 0;
}

// A place: what every one of them is made of. What `build` in its own file gives back is added to it: sky (kept round your eyes), and if it likes update(dt, time), every frame that you are there
function buildWorld(site) {
    const group = new THREE.Group(), time = { value: 0 };
    group.visible = false; group.name = site.caption;
    const world = { site, group, time, renderHeight, finger, weather: createWeather(site, time), landmarks: [{ name: 'The Sun', note: site.sunNote, direction: site.sun }] };
    Object.assign(world, site.build(world));
    scene.add(group);
    return world;
}

export function clearDive() { charge = 0; chargePlanet = null; }

export function pushDive(amount) {
    if (!canLand()) return;
    const planet = state.targetPlanet;
    if (chargePlanet !== planet) charge = 0;
    chargePlanet = planet; chargedAt = performance.now();
    charge = Math.max(0, charge + amount / DIVE_PUSH);
    if (charge >= 1) beginDive();
}

export function beginDive() {
    if (!canLand()) return false;
    const site = landingSite();
    let world = built.get(site);
    if (!world) { world = buildWorld(site); built.set(site, world); }
    world.weather.reset();
    visit = { world, weatherTime: 0, progress: 0, back: false, after: null, entryCover: passage.x, yaw: 0, pitch: site.pitch, lookYaw: 0, lookPitch: site.pitch };
    clearDive(); preview = 0;
    return true;
}

export function liftOff(after = null) {
    if (!visit) return false;
    visit.back = true; visit.after = after;
    return true;
}

export function turnSurface(dx, dy) {
    if (!visit) return false;
    if (surfaceMode() === 'landed') {
        visit.yaw -= dx * HEAD_TURN;
        visit.pitch = clamp(visit.pitch - dy * HEAD_TURN, visit.world.site.minPitch ?? MIN_PITCH, MAX_PITCH);
    }
    return true;
}

export function recentreSurface() {
    if (!visit) return false;
    visit.yaw += Math.atan2(-Math.sin(visit.yaw), Math.cos(visit.yaw));
    visit.pitch = visit.world.site.pitch;
    return true;
}

export function surfaceMoved() {
    return surfaceMode() === 'landed' && (Math.abs(Math.sin(visit.yaw / 2)) + Math.abs(visit.pitch - visit.world.site.pitch) > 0.05);
}

// --- Your finger ---
// Where it points from your eyes. It draws while it moves, and a place does its great thing when it is held still. Looking round (pinching, or dragging) is neither.
// touching: it is on the place and not on a button. ray: which way it points. still: for how many seconds it has pointed the same way. speed: how fast it goes, in radians a second
export const finger = { touching: false, ray: new THREE.Vector3(0, 0, -1), still: 0, speed: 0 };
const TREMOR = { mouse: .008, hand: .05 };   // how far a finger held still wanders, in radians: a hand in the air is never quite still
const rested = new THREE.Vector3(), pointed = new THREE.Vector3();
function feel(dt) {
    const on = surfaceMode() === 'landed' && pointer.visible && !pointer.dragging && !onControls() && !state.sheet;
    pointed.set(pointer.x, pointer.y, .5).unproject(surfaceCamera).sub(surfaceCamera.position).normalize();
    if (!on || !finger.touching) { finger.still = finger.speed = 0; rested.copy(pointed); }
    else {
        finger.speed = damp(finger.speed, pointed.angleTo(finger.ray) / Math.max(dt, 1e-3), 14, dt);
        if (pointed.angleTo(rested) < TREMOR[pointer.source]) finger.still += dt; else { finger.still = 0; rested.copy(pointed); }
        rested.lerp(pointed, 1 - Math.exp(-1.2 * dt)).normalize();
    }
    finger.touching = on; finger.ray.copy(pointed);
}

export function updateSurface(dt) {
    grade.earthLook.value = 0;
    if (!visit) {
        if (chargePlanet !== state.targetPlanet || state.sheet || state.focusZoom > FOCUS_NEAR) clearDive();
        if (performance.now() - chargedAt > PUSH_PAUSE * 1000) charge = Math.max(0, charge - PUSH_RELAX * dt);
        const site = landingSite();
        if (site !== previewSite) { preview = 0; previewSite = site; }
        preview = damp(preview, charge, charge > preview ? 23 : 10, dt);
        if (preview < .001) preview = 0;
        if (preview > 0 && site) grade.passageTint.value.setHex(site.tint);
        passage.set(preview * (reducedMotion ? 0.15 : 0.61), 0, 0);
        return camera;
    }

    const { world, back } = visit, { site } = world;
    visit.progress = clamp(visit.progress + dt / DIVE_SECONDS * (back ? -1 : 1));
    const p = visit.progress;
    const inside = p >= 0.5;
    if (inside && site.kind === 4) grade.earthLook.value = smooth(.53,.89,p);
    if (inside !== !!showing) {
        if (inside) { solarSystem.visible = false; world.group.visible = true; showing = world; }
        else { solarSystem.visible = true; showing.group.visible = false; showing = null; }
        renderPass.camera = inside ? surfaceCamera : camera;
    }

    const cover = smooth(0.05, 0.44, p) * (1 - smooth(0.54, 0.91, p));
    grade.passageTint.value.setHex(site.tint);
    visit.entryCover *= Math.exp(-6 * dt);
    passage.set(Math.max(cover, visit.entryCover * (back ? smooth(0, 0.12, p) : 1)),
        reducedMotion ? 0 : smooth(0, 0.23, p) * (1 - smooth(0.82, 1, p)), site.kind === 1 ? 0 : 1);
    if (back && p === 0) {
        const after = visit.after;
        visit = null; passage.set(0, 0, 0); after?.();
        return camera;
    }
    if (!inside) {
        if (!reducedMotion) {
            const approach = smooth(0, 0.49, p);
            camera.fov = mix(camera.fov, 29, approach);
            camera.updateProjectionMatrix();
            grade.bars.value *= 1 - approach;
        }
        return camera;
    }

    const { weather } = world;
    visit.weatherTime += dt;
    world.time.value = reducedMotion ? 0 : visit.weatherTime;
    renderHeight.value = renderer.domElement.height;
    updateWeather(weather, dt);

    const fall = reducedMotion ? 0 : (1 - smooth(0.5, 1, p)) ** 1.5;
    visit.lookYaw = damp(visit.lookYaw, visit.yaw, HEAD_EASE, dt);
    visit.lookPitch = damp(visit.lookPitch, visit.pitch, HEAD_EASE, dt);
    surfaceCamera.aspect = camera.aspect;
    surfaceCamera.fov = site.fov + 13 * fall;
    surfaceCamera.position.set(0, site.height + site.descent * fall, fall * (site.clouds ? 1000 : 66));
    let yaw = visit.lookYaw, pitch = visit.lookPitch - fall * (site.clouds && site.kind !== 2 ? .31 : .53);
    if (!reducedMotion) {
        const { wind, gust } = weather, t = world.time.value, settled = 1 - fall;
        const buffet = (wind.buffet ?? 0) * gust.value * settled;
        const bob = (wind.bob ?? 0) * settled;
        surfaceCamera.position.x += bob * (1.2 * Math.sin(t*.47) + .4 * Math.sin(t*.91));
        surfaceCamera.position.y += bob * Math.sin(t*.72);
        yaw += buffet * Math.sin(t*7.3) + bob * .011 * Math.sin(t*.81);
        pitch += buffet * .57 * Math.sin(t*9.1) + bob * .009 * Math.sin(t*.67);
    }
    surfaceCamera.lookAt(projectedSun.copy(surfaceCamera.position).add(direction(yaw, pitch, viewDirection)));
    surfaceCamera.updateProjectionMatrix(); surfaceCamera.updateMatrixWorld();
    world.sky.position.copy(surfaceCamera.position);
    feel(dt);
    world.update?.(dt, world.time.value);
    grade.bars.value = grade.warp.value = 0;
    projectedSun.copy(surfaceCamera.position).addScaledVector(site.sun, 1000).project(surfaceCamera);
    grade.sun.value.set((projectedSun.x + 1) / 2, (projectedSun.y + 1) / 2,
        projectedSun.z < 1 && Math.abs(projectedSun.x) < 1 && Math.abs(projectedSun.y) < 1 ? SUN_FLARES[site.kind] * (1 - .42 * weather.gust.value) : 0);
    return surfaceCamera;
}
