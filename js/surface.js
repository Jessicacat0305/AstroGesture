// surface.js — landing on a world: the way down and up, looking round, and what your finger touches there.
// The nine places themselves are in js/landings/, one file each. Each is built when it is first needed.

import * as THREE from 'three';
import { camera, composer, grade, renderPass, renderer, scene, small } from './scene.js';
import { solarSystem } from './bodies.js';
import { isFlying } from './camera.js';
import { state } from './state.js';
import { onControls, pointer } from './interaction.js';
import { steering } from './steer.js';
import { clamp, damp, reducedMotion } from './helpers.js';
import { direction, smooth } from './landings/detail.js';
import { createWeather, updateWeather } from './landings/weather.js';
import { breathe, CHANGE, fall, glide, makeWay, melt, SECONDS } from './landings/way.js';
import { closeLens, lean, lens } from './landings/lens.js';
import { dab, listIn, picture } from './landings/bake.js';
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
const DIP = .11;             // how far along the way down a push already takes you. Let go before you are through and you come back up
const DOWN = reducedMotion ? .36 : SECONDS.down, UP = reducedMotion ? .36 : SECONDS.up, PATIENCE = 2.5;   // PATIENCE: how long you may have to wait in the cloud, at most, for a place that isn't ready
const HEAD_TURN = 1.05, HEAD_EASE = 4.5, MIN_PITCH = -1.24, MAX_PITCH = 1.35;   // how far a drag turns your head, and how gently the view follows (lower = calmer, steadier)
const SUN_FLARES = [.19, .40, .13, 0, 0, .055, .025, .02, 0];
const sites = { Mercury: mercury, Venus: venus, Earth: earth, Mars: mars, Jupiter: jupiter, Saturn: saturn, Uranus: uranus, Neptune: neptune, Sun: sun };

export const landingSite = () => sites[state.targetPlanet?.mesh.name];
const surfaceCamera = new THREE.PerspectiveCamera(51, 1, 0.12, 22000);
const projectedSun = new THREE.Vector3(), viewDirection = new THREE.Vector3();
const renderHeight = { value: 1 }, NEAR = camera.near, lantern = { x: 0, y: 0, w: 0 };
let visit = null, charge = 0, chargedAt = 0, chargePlanet = null, showing = null;
let preview = 0, previewSite = null;

export const canLand = () => !!landingSite() && !visit && !isFlying() && !state.sheet && state.allow.land;
export const surfaceObjects = () => surfaceMode() === 'landed' ? visit.world.landmarks : null;
export const leansTo = () => visit?.world?.wonders?.map(w => w.direction);   // which ways there is something to hold still on in the sky (js/landings/lens.js)
export const surfaceMode = () => visit && (visit.back ? 'lifting' : visit.progress < 1 ? 'diving' : 'landed');
export function readSurfaceSound(out) {
    out.kind = visit?.site.kind;
    out.mode = surfaceMode();
    out.progress = visit?.progress ?? 0;
    out.rush = visit?.site.way.air && !reducedMotion ? smooth(.04, .40, out.progress) * (1 - smooth(.62, .97, out.progress)) : 0;   // how loudly the air goes past
    out.gust = visit?.world?.weather.gust.value ?? 0;
    out.flash = visit?.world?.weather.flash.value ?? 0;
    out.heard = visit?.world?.heard; out.hush = lens.open;   // what your finger does to it and what it sets going (see js/sound.js), and how far you have leant in to something in the sky
}

// --- Getting a place ready ---
// Building one takes a while, and so does the graphics card's first look at each of its shaders. So it is done bit by bit while you look at that world from
// space, and if you dive sooner, on the way down. What `build` in the place's own file gives back is added to its world: sky (kept round your eyes),
// update(dt, time) for every frame that you are there, and warm: a list of brushes, or of functions, that each draw something for the first time
const BUILD_MS = 3, HURRY_MS = 6, places = new Map(), stamp = picture(1, 1); let latest = null;
const KEPT = matchMedia('(pointer: coarse)').matches ? 1 : 2;   // all nine together would fill more than 800 MB of the graphics card. So only the last ones you were at are kept, and another is made again when you come back
function* make(site, it) {
    if (!reducedMotion) yield* makeWay();
    const group = it.group = new THREE.Group(), time = { value: 0 }; group.name = site.caption;
    const world = { site, group, time, renderHeight, finger, weather: createWeather(site, time), landmarks: [{ name: 'The Sun', note: site.sunNote, direction: site.sun }] };
    const made = site.build(world); Object.assign(world, made?.next ? yield* made : made); yield;
    const was = renderer.getRenderTarget(); renderer.setRenderTarget(composer.renderTarget2); const ready = renderer.compileAsync(group, surfaceCamera); renderer.setRenderTarget(was);
    yield ready;   // the browser builds them on other threads
    for (let more = true; more && !it.hurry;) { more = small(group, surfaceCamera, true, 1); yield; }
    for (const draw of world.warm ?? []) { if (it.hurry) break; if (draw.isMaterial) dab(stamp, draw); else draw(); yield; }
    group.traverse(o => { if (o.castShadow && o.shadow) o.shadow.needsUpdate = true; });   // shadows that are drawn once were drawn of that postage stamp
    group.visible = false; scene.add(group);
    return world;
}
function forget(it) {
    places.delete(it.site); it.world?.leave?.(); it.group?.removeFromParent(); it.group?.traverse(o => { o.geometry?.dispose(); o.dispose?.(); }); for (const thing of it.made) thing.dispose();
}
function place(site) {
    let it = places.get(site); if (it && it === latest) return it;
    if (!it) { while (places.size >= KEPT) forget(places.values().next().value); it = { site, world: null, group: null, made: [], over: false, waits: false, hurry: false }; it.steps = make(site, it); }
    places.delete(site); places.set(site, it); return latest = it;   // the one you were at last is at the end
}
function step(it) { listIn(it.made); try { return it.steps.next(); } finally { listIn(null); } }
// Carries on for about so many milliseconds, or as far as it gets without waiting
function work(it, ms) {
    for (const from = performance.now(); !it.over && !it.waits && performance.now() - from < ms;) {
        const { value, done } = step(it);
        if (done) { it.over = true; it.world = value; } else if (value?.then) { it.waits = true; value.finally(() => { it.waits = false; }); }
    }
}
function finish(it) { it.hurry = true; while (!it.over) { const { value, done } = step(it); if (done) { it.over = true; it.world = value; } } }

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
    visit = { site, world: null, weatherTime: 0, progress: reducedMotion ? 0 : preview * DIP, pace: 0, waited: 0, stood: 0, back: false, after: null, yaw: 0, pitch: site.pitch, lookYaw: 0, lookPitch: site.pitch };
    clearDive(); closeLens(); preview = 0;
    return true;
}

export function liftOff(after = null) {
    if (!visit) return false;
    if (surfaceMode() === 'landed') visit.world.touch?.(.55);
    visit.back = true; visit.after = after;
    return true;
}

export function turnSurface(dx, dy) {
    if (!visit) return false;
    if (surfaceMode() === 'landed' && !pointer.draws) {
        visit.yaw -= dx * HEAD_TURN;
        visit.pitch = clamp(visit.pitch - dy * HEAD_TURN, visit.site.minPitch ?? MIN_PITCH, MAX_PITCH);
    }
    return true;
}

// The other way about: how far to the right and up your eyes go, in radians (js/steer.js)
export const lookSurface = (right, up) => turnSurface(-right / HEAD_TURN, -up / HEAD_TURN);
// How far your eyes have left the place where they were when you arrived: above 0 you are looking up at the sky
export const raised = () => visit ? visit.pitch - visit.site.pitch : 0;

export function recentreSurface() {
    if (!visit) return false;
    visit.yaw += Math.atan2(-Math.sin(visit.yaw), Math.cos(visit.yaw));
    visit.pitch = visit.site.pitch;
    return true;
}

export function surfaceMoved() {
    return surfaceMode() === 'landed' && (Math.abs(Math.sin(visit.yaw / 2)) + Math.abs(visit.pitch - visit.site.pitch) > 0.05);
}

// --- Your finger ---
// Where it points from your eyes. It draws while it moves, and a place does its great thing when it is held still. Looking round (pinching, or dragging) is neither.
// A finger on glass can't point without pressing. So what it begins on the ground is drawn, and what it begins in the sky turns your head.
// free: it points at the place, and not at a button. touching: and nothing else is going on. ray: which way it points. still: for how many seconds it has pointed the same way. speed: how fast it goes, in radians a second
export const finger = { free: false, touching: false, ray: new THREE.Vector3(0, 0, -1), still: 0, speed: 0 };
const TREMOR = { mouse: .008, hand: .05 };   // how far a finger held still wanders, in radians: a hand in the air is never quite still
const rested = new THREE.Vector3(), pointed = new THREE.Vector3(); let pinched = false;
const aimed = () => pointed.set(pointer.x, pointer.y, .5).unproject(surfaceCamera).sub(surfaceCamera.position).normalize();
export const takesFinger = () => surfaceMode() === 'landed' && !lens.held && !!visit.world.draws?.(aimed());
function feel(dt) {
    const free = surfaceMode() === 'landed' && pointer.visible && !onControls() && !state.sheet && (pointer.touch ? pointer.draws || pointer.pressed && !pointer.dragging : !pointer.dragging);
    // A pinch may be the beginning of looking round. Until that is clear your finger stays where it was: what you hold, you go on holding, but it draws nothing and begins nothing. The same while your hand at the edge turns the view
    const was = pinched; pinched = pointer.pressed && !pointer.touch || steering(); const over = was && !pinched;
    aimed();
    if (!free || !finger.free || over) { finger.still = finger.speed = 0; rested.copy(pointed); }
    else if (pinched) { finger.speed = 0; pointed.copy(finger.ray); }
    else {
        finger.speed = damp(finger.speed, pointed.angleTo(finger.ray) / Math.max(dt, 1e-3), 14, dt);
        if (pointed.angleTo(rested) < TREMOR[pointer.source]) finger.still += dt; else { finger.still = 0; rested.copy(pointed); }
        rested.lerp(pointed, 1 - Math.exp(-1.2 * dt)).normalize();
    }
    finger.free = free; finger.touching = free && !over && !lens.held && lens.open < .1; finger.ray.copy(pointed);
}

export function updateSurface(dt) {
    grade.earthLook.value = grade.cover.value = grade.veiled.value = grade.blaze.value.w = 0;
    if (camera.near !== NEAR) { camera.near = NEAR; camera.updateProjectionMatrix(); }
    const world = state.targetPlanet;
    if (!visit) {
        if (chargePlanet !== world || state.sheet || state.focusZoom > FOCUS_NEAR) clearDive();
        if (performance.now() - chargedAt > PUSH_PAUSE * 1000) charge = Math.max(0, charge - PUSH_RELAX * dt);
        const site = landingSite();
        if (site !== previewSite) { preview = 0; previewSite = site; }
        preview = damp(preview, charge, charge > preview ? 23 : 10, dt);
        if (preview < .001) preview = 0;
        if (preview > 0 && site) { if (reducedMotion) { grade.cover.value = preview * .15; grade.coverTint.value.setHex(site.tint); } else fall(world, site, preview * DIP); }
        if (site && !isFlying()) work(place(site), BUILD_MS);
        return camera;
    }

    const { site, back } = visit, was = visit.progress;
    visit.pace = reducedMotion ? back ? -1 / UP : 1 / DOWN : damp(visit.pace, back ? -1 / UP : 1 / DOWN, 7, dt);
    let p = clamp(was + visit.pace * dt);
    if (!visit.world) {   // not there yet: slower and slower, until it is
        const it = place(site); visit.waited += Math.max(0, was - CHANGE * .9) && dt; if (visit.waited > PATIENCE || reducedMotion && p >= CHANGE) finish(it); else work(it, HURRY_MS);
        if (it.over && !it.world) visit.back = true;   // it could not be built, so you come back up
        if (it.world) { visit.world = it.world; visit.world.weather.reset(); } else p = Math.min(p, was + (CHANGE - was) * (1 - Math.exp(-7 * dt)));
    }
    visit.progress = p;
    const here = visit.world, inside = !!here && p >= CHANGE;
    if (inside !== !!showing) {
        if (inside) { solarSystem.visible = false; here.group.visible = true; showing = here; if (!back) here.arrive?.(); }
        else { solarSystem.visible = true; showing.group.visible = false; showing = null; }
        renderPass.camera = inside ? surfaceCamera : camera;
    }
    if (back && p === 0) { const after = visit.after; visit = null; grade.hold.value = 0; grade.grown.value = 1; after?.(); return camera; }
    if (reducedMotion) { grade.cover.value = smooth(.05, .44, p) * (1 - smooth(.54, .91, p)); grade.coverTint.value.setHex(site.tint); }
    const air = !reducedMotion && p < 1;
    Object.assign(lantern, { x: pointer.x, y: pointer.y, w: damp(lantern.w, pointer.visible ? 1 : 0, 5, dt) });
    if (!inside) {
        if (air) { fall(world, site, p); breathe(site, world, p, dt, lantern, back); if (!site.way.air) melt(p, back); grade.bars.value *= 1 - smooth(0, .3, p); grade.sun.value.z *= 1 - smooth(0, .12, p); }
        return camera;
    }

    const { weather } = here;
    visit.weatherTime += dt;
    here.time.value = reducedMotion ? 0 : visit.weatherTime;
    renderHeight.value = renderer.domElement.height;
    updateWeather(weather, dt);
    if (site.kind === 4) grade.earthLook.value = smooth(CHANGE, .8, p);

    visit.lookYaw = damp(visit.lookYaw, visit.yaw, HEAD_EASE, dt);
    visit.lookPitch = damp(visit.lookPitch, visit.pitch, HEAD_EASE, dt);
    surfaceCamera.aspect = camera.aspect;
    let yaw = visit.lookYaw, pitch = glide(surfaceCamera, site, reducedMotion ? 1 : p, yaw, visit.lookPitch, here.ground?.height);
    if (!back && was < .94 && p >= .94) here.touch?.(1);
    if (!reducedMotion) {
        const { wind, gust } = weather, t = here.time.value, settled = smooth(.8, 1, p);
        const buffet = (wind.buffet ?? 0) * gust.value * settled;
        const bob = (wind.bob ?? 0) * settled;
        if (p === 1) visit.stood += dt; else visit.stood = 0;
        if (!site.clouds) surfaceCamera.position.y -= .17 * Math.sin(visit.stood * 9) * Math.exp(-5.5 * visit.stood);   // your knees give a little
        surfaceCamera.position.x += bob * (1.2 * Math.sin(t*.47) + .4 * Math.sin(t*.91));
        surfaceCamera.position.y += bob * Math.sin(t*.72);
        yaw += buffet * Math.sin(t*7.3) + bob * .011 * Math.sin(t*.81);
        pitch += buffet * .57 * Math.sin(t*9.1) + bob * .009 * Math.sin(t*.67);
    }
    ({ yaw, pitch, fov: surfaceCamera.fov } = lean(dt, here.wonders, finger, pointer, { yaw, pitch, fov: surfaceCamera.fov }, surfaceCamera.aspect));
    surfaceCamera.lookAt(projectedSun.copy(surfaceCamera.position).add(direction(yaw, pitch, viewDirection)));
    surfaceCamera.updateProjectionMatrix(); surfaceCamera.updateMatrixWorld();
    here.sky.position.copy(surfaceCamera.position);
    if (air) { breathe(site, world, p, dt, lantern, back); if (!site.way.air) melt(p, back); }
    feel(dt);
    here.update?.(dt, here.time.value, surfaceCamera);
    grade.bars.value = grade.warp.value = 0;
    projectedSun.copy(surfaceCamera.position).addScaledVector(site.sun, 1000).project(surfaceCamera);
    grade.sun.value.set((projectedSun.x + 1) / 2, (projectedSun.y + 1) / 2,
        projectedSun.z < 1 && Math.abs(projectedSun.x) < 1 && Math.abs(projectedSun.y) < 1 ? SUN_FLARES[site.kind] * (1 - .42 * weather.gust.value) * smooth(.7, 1, p) * (1 - smooth(0, .3, lens.open)) : 0);
    return surfaceCamera;
}
