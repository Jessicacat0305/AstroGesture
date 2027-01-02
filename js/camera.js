// camera.js — the film camera: opening fly-in, flights between planets, and the framing of
// each shot. Every flight starts from wherever the camera is now and however fast it is moving, so it can be interrupted.

import * as THREE from 'three';
import { camera, grade, BASE_FOV } from './scene.js';
import { openSky, state, HOME } from './state.js';
import { planets, worlds } from './bodies.js';
import { clamp, damp, mix, easeInOut, narrow, reducedMotion } from './helpers.js';
import { CUES, howLong } from './finale/timeline.js';
import { titleShot } from './title.js';

// The opening shot. The planets are born while it plays (js/finale/genesis.js), and it lands just after they settle
export const INTRO_SECONDS = howLong('opening', CUES.genesis.bang, CUES.genesis.settled + .5);
const FLY_IN_SECONDS = 2.5, FLY_OUT_SECONDS = 2.3, LOOK_DOWN_SECONDS = 1.3;   // the last: from the open sky, when you have hardly gone anywhere
const FULL_SPEED = 2600;       // how fast counts as flat out
const CARRY = 0.22;            // seconds it takes to lose the way it was already moving, when you change your mind
const SUN_BERTH = 330, BERTH = 2.1;   // how wide a flight passes the Sun, and any other world in its way (in radii)
const BREATH = 3.5, WIDER = 13;   // the lens leans in by this many degrees before the rush, and opens by this many in it
const HOP_SECONDS = [1.2, 1.9], OPEN = 15;   // from one constellation to another: how long a short way takes and one right across the sky, and how many degrees the lens opens in the middle of that
const FAR_OUT = 3000;          // further from the Sun than this, only constellations are left to go round
const BANK = 0.13, MOST_BANK = 0.3;   // how far it leans into a turn, in radians for each radian a second
const UP = new THREE.Vector3(0, 1, 0);
const SUN_WIDE = 1.35;   // the Sun stands further back than a planet, so its glow fits beside the card
// The opening shot starts close, with the Sun rising into the bottom of the frame
const from = new THREE.Vector3(0, 62, 330), fromLook = new THREE.Vector3(0, 152, 0), look = fromLook.clone();
// To a constellation and back it can't fly by compass, for they stand every way up, and all round you. So there it turns by quaternion, the shortest way
const turnedFrom = new THREE.Quaternion(), goal = new THREE.Quaternion(), aimed = new THREE.Quaternion(), was = new THREE.Quaternion(), step = new THREE.Quaternion(), upright = new THREE.Matrix4(), axis = new THREE.Vector3(), carried = new THREE.Vector3(), whirl = new THREE.Vector3();
let figure = null, free = false, hop = 0, lens = BASE_FOV, lensFrom = BASE_FOV;   // free: it turns that way now. hop: how far round the sky this one goes, in radians
const end = new THREE.Vector3(), endLook = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3(), last = new THREE.Vector3();
let t = reducedMotion ? 1 : 0, seconds = INTRO_SECONDS, intro = !reducedMotion, target = null;
let yaw = state.cameraAngleY, pitch = state.cameraAngleX, dist = state.freeZoom, fYaw = 0, fPitch = 0, fZoom = 1, bars = 0, flare = 0;
let first = true;
// Which way it faces, how fast that and its place are changing, and what each was when this flight began
const facing = { yaw: 0, pitch: 0, dy: 0, dp: 0 }, began = { yaw: 0, pitch: 0, dy: 0, dp: 0, move: new THREE.Vector3() }, faced = { yaw: 0, pitch: 0 }, move = new THREE.Vector3(), centre = new THREE.Vector3(), detour = [new THREE.Vector3(), new THREE.Vector3()];
let bank = 0, round = null, heading = null;   // round, heading: angles that have to run on past half a turn without a jump
// What js/flight.js and the sound need to know: how fast (0..1), how far along (0 all through the opening shot), and where to (null = the whole system)
export const flight = { rush: 0, t: 1, to: null, figure: null };
export { move, carried };   // how it moves and turns, in units and radians a second: the open sky goes on with that (js/atlas/shot.js)

export const isFlying = () => t < 0.75;

// Where the camera should be for the current mode
function aim(time) {
    const sway = reducedMotion ? 0 : 1;
    if (figure) { end.copy(figure.position); endLook.copy(figure.centre); }
    else if (target) {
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
        // Look past the planet, so there is room for the words: it sits right of them. On a tall narrow screen it sits above them, and far enough back to fit
        const above = narrow(), back = wide * (above ? Math.max(0.76 / camera.aspect, 1.3) : 1);
        end.multiplyScalar(size * 4.1 * back * fZoom).add(p);
        a.subVectors(p, end).normalize(); b.crossVectors(a, UP).normalize(); if (above) b.cross(a);
        endLook.copy(p).addScaledVector(b, -size * (above ? 0.7 : 0.85) * back);
    } else {
        const y = yaw + sway * Math.sin(time * 0.05) * 0.12;
        end.set(Math.sin(y) * Math.cos(pitch), Math.sin(pitch), Math.cos(y) * Math.cos(pitch)).multiplyScalar(dist); endLook.set(0, 0, 0);
    }
    if (state.reach && !figure) { a.subVectors(endLook, end); const far = a.length(); a.normalize(); b.crossVectors(a, UP).normalize().cross(a); endLook.copy(end).addScaledVector(a, far * Math.cos(state.reach)).addScaledVector(b, far * Math.sin(state.reach)); }   // on your way up to the stars
}

// The home view as it will be at `time`, for the film's last shot to land on without a jump
export function homeShot(time, position, lookAt) {
    target = figure = flight.figure = null; free = false; lens = BASE_FOV; state.reach = 0; t = 1; intro = false; yaw = HOME.cameraAngleY; pitch = HOME.cameraAngleX; dist = HOME.freeZoom; bars = bank = flight.rush = 0; flight.t = 1; flight.to = null;
    aim(time); position.copy(end); lookAt.copy(endLook);
    last.copy(end); look.copy(endLook); move.set(0, 0, 0); face(0, end);   // a cut is not a movement: a flight from here starts from still
}

const wrap = x => x - Math.round(x / (Math.PI * 2)) * Math.PI * 2;
const yawOf = v => Math.atan2(v.x, v.z), pitchOf = v => Math.atan2(v.y, Math.hypot(v.x, v.z));
const point = (out, y, p) => out.set(Math.sin(y) * Math.cos(p), Math.sin(p), Math.cos(y) * Math.cos(p));
// How far along a flight is: away at once, flat out a third of the way in, then a long, soft brake
const along = t => { const u = 1 - t; return t ** 3 * (35 * u ** 4 + 35 * t * u ** 3 + 21 * t * t * u * u + 7 * t ** 3 * u + t ** 4); };
const smooth = (a, b, x) => THREE.MathUtils.smoothstep(x, a, b);

// Where the flight is at t. It spirals in on wherever it is going: straight at it first, then round to its sunny side as it brakes.
// The distance shrinks by the same share at every step, so a world grows evenly instead of all at once at the end
const held = t => t * seconds * Math.exp(-t * seconds / CARRY) * (1 - t);   // how far it still goes the way it was going
const aside = [t => 90 * t * t * (1 - t) ** 6, t => { const e = along(t); return 4 * e * (1 - e); }];   // two ways to lean out of the way: as it sets off, and in the middle
function place(t, out) {
    if (hop) return circle(t, out);
    if (figure) return out.lerpVectors(from, end, along(t)).addScaledVector(began.move, held(t)).addScaledVector(detour[0], aside[0](t)).addScaledVector(detour[1], aside[1](t));   // straight out, past the planets
    if (target) centre.copy(target.position); else centre.set(0, 0, 0);
    a.subVectors(from, centre); b.subVectors(end, centre);
    const e = along(t), swing = e ** (target ? 1.5 : 1), far = a.length(), near = b.length(), y0 = yawOf(a), y1 = yawOf(b), p0 = pitchOf(a);
    round = round === null ? wrap(y1 - y0) : round + wrap(y1 - y0 - round);
    const over = 0.34 * Math.abs(round) / Math.PI * Math.sin(Math.PI * swing);
    point(a, y0 + round * swing, mix(p0, pitchOf(b), swing) + over);
    return out.copy(centre).addScaledVector(a, far * (near / far) ** e).addScaledVector(began.move, held(t)).addScaledVector(detour[0], aside[0](t)).addScaledVector(detour[1], aside[1](t));
}
// From one constellation to the next the camera only turns: it goes round the Sun in a wide circle, always on the side it is looking away from
function circle(t, out) {
    a.copy(from).normalize(); b.copy(end).normalize(); const e = along(t);
    axis.crossVectors(a, b); if (axis.lengthSq() < 1e-6) axis.set(b.y, -b.x, 0); axis.normalize();
    return out.copy(a).applyAxisAngle(axis, a.angleTo(b) * e).multiplyScalar(mix(from.length(), end.length(), e)).addScaledVector(began.move, held(t));
}
// Turns the camera from how it was when it set off to how it has to be when it gets there. It may take more than half a turn if the goal moved on
// the way: changing its mind about which way round is shorter would be a jump
function turn(t) {
    const k = hop ? along(t) : smooth(0, 0.6, t);
    if (figure) goal.copy(figure.quaternion); else goal.setFromRotationMatrix(upright.lookAt(camera.position, endLook, UP));
    if (goal.dot(t > 0 && aimed.w !== 9 ? aimed : turnedFrom) < 0) goal.set(-goal.x, -goal.y, -goal.z, -goal.w); aimed.copy(goal);
    const spun = whirl.length(), way = held(t) * spun; camera.quaternion.copy(turnedFrom); if (way > 1e-5) camera.quaternion.premultiply(step.setFromAxisAngle(axis.copy(whirl).divideScalar(spun), way));
    const q = camera.quaternion, half = Math.acos(clamp(q.dot(goal), -1, 1)), s = Math.sin(half); if (s < 1e-4) { q.copy(goal); return; }
    const i = Math.sin((1 - k) * half) / s, j = Math.sin(k * half) / s; q.set(q.x * i + goal.x * j, q.y * i + goal.y * j, q.z * i + goal.z * j, q.w * i + goal.w * j).normalize();
}
// Before setting off, look along the way for anything to steer round, and bend the whole flight a little, so it never has to swerve
function plan() {
    for (const d of detour) d.set(0, 0, 0);
    const sunny = Math.min(SUN_BERTH, 0.85 * from.length(), 0.85 * end.length()), berth = w => w.star ? sunny : w.size * BERTH;   // Mercury is nearer the Sun than we would like to pass
    for (let tries = 0; tries < 14; tries++) {
        let worst = 1, when = 0, block = null;
        for (let k = 3; k < 52; k++) {
            place(k / 70, last);
            for (const w of worlds) if (w !== target) { const room = last.distanceTo(w.position) / berth(w); if (room < worst) { worst = room; when = k / 70; block = w; } }
        }
        if (!block) break;
        b.subVectors(place(when, last), block.position); const near = b.length(); b.divideScalar(Math.max(near, 1e-3)).addScaledVector(UP, 0.25).normalize();   // over it rather than under
        const [soon, later] = aside.map(f => f(when)), i = later > soon ? 1 : 0;
        detour[i].addScaledVector(b, Math.min((berth(block) * 1.05 - near) / Math.max(soon, later), 500));
    }
}

function fly() {
    place(t, camera.position);
    // Turn to face it a little sooner than getting there
    a.subVectors(endLook, camera.position); const k = smooth(0, 0.56, t), want = yawOf(a);
    heading = heading === null ? facing.yaw + wrap(want - facing.yaw) : heading + wrap(want - heading);
    facing.yaw = mix(began.yaw + began.dy * held(t), heading, k); facing.pitch = mix(began.pitch + began.dp * held(t), pitchOf(a), k);
    look.copy(camera.position).add(point(a, facing.yaw, facing.pitch));
}

export function updateCamera(dt, time) {
    if (!state.started) { titleShot(time, look); updateFlare(dt); return; }
    if (first) { first = false; last.copy(from); look.copy(fromLook); face(0, from); }   // behind the flash (js/title.js)
    const k = state.follow, near = k > 14 ? 13 : Math.min(k, 8);   // near: how closely the zoom follows. A wheel's steps are bigger than a hand's
    yaw = damp(yaw, state.cameraAngleY, k, dt); pitch = damp(pitch, state.cameraAngleX, k, dt); dist = Math.exp(damp(Math.log(dist), Math.log(state.freeZoom), near, dt));
    fYaw = damp(fYaw, state.focusYaw, k, dt); fPitch = damp(fPitch, state.focusPitch, k, dt); fZoom = damp(fZoom, state.focusZoom, near, dt);
    if (state.targetPlanet !== target || state.figure !== figure) {
        const left = figure; target = state.targetPlanet; figure = state.figure; free = !!(figure || left || free && t < 1); aimed.w = 9;
        turnedFrom.copy(camera.quaternion); whirl.copy(carried); lensFrom = lens;   // whatever it was doing when you changed your mind, the lens goes on from there
        from.copy(camera.position); began.move.copy(move); Object.assign(began, facing); round = heading = null;
        t = reducedMotion || openSky() ? 1 : 0; seconds = target ? FLY_IN_SECONDS : FLY_OUT_SECONDS;   // the open sky is all round you already: there is nowhere to fly
        intro = false; fYaw = fPitch = 0; fZoom = 1;
        figure?.aim(0, time); aim(time); if (left && !left.id && !target && !figure) seconds = mix(LOOK_DOWN_SECONDS, FLY_OUT_SECONDS, clamp(from.distanceTo(end) / FAR_OUT)); hop = figure && from.length() > FAR_OUT ? Math.max(turnedFrom.angleTo(figure.quaternion), .01) : 0; if (hop) seconds = mix(...HOP_SECONDS, hop / Math.PI);
        if (t < 1 && !hop) { plan(); last.copy(from); }
    }
    figure?.aim(dt, time); aim(time);
    t = Math.min(1, t + dt / seconds);
    if (free) { if (t < 1) { place(t, camera.position); turn(t); } else { camera.position.copy(end); if (figure) camera.quaternion.copy(figure.quaternion); else { look.copy(endLook); camera.lookAt(look); free = false; } } if (free) look.set(0, 0, -400).applyQuaternion(camera.quaternion).add(camera.position); }
    else if (t < 1 && !intro) fly();
    else if (t < 1) {
        const e = easeInOut(t);
        // Bend the path outward so it never cuts through the Sun
        a.copy(from).add(end).multiplyScalar(0.5); b.copy(a).setY(0).normalize();
        a.addScaledVector(b, Math.max(0, 420 - a.length())).addScaledVector(UP, 60);
        camera.position.set(0, 0, 0).addScaledVector(from, (1 - e) ** 2).addScaledVector(a, 2 * e * (1 - e)).addScaledVector(end, e * e);
        look.lerpVectors(fromLook, endLook, e);
    } else { camera.position.copy(end); look.copy(endLook); }
    const turning = face(dt), flying = t < 1 && !intro;
    if (!free) camera.lookAt(look);
    bank = free ? 0 : damp(bank, flying ? clamp(turning * BANK, -MOST_BANK, MOST_BANK) * (1 - smooth(0.6, 0.95, t)) : 0, 6, dt);
    if (Math.abs(bank) > 1e-4) camera.rotateZ(bank);

    if (dt > 0) move.subVectors(camera.position, last).divideScalar(dt); last.copy(camera.position);
    if (dt > 0) {   // how it is turning, for the next flight to set off with
        step.copy(was).invert().premultiply(camera.quaternion); if (step.w < 0) step.set(-step.x, -step.y, -step.z, -step.w);
        const s = Math.sqrt(Math.max(0, 1 - step.w * step.w)); if (s > 1e-6) carried.set(step.x, step.y, step.z).multiplyScalar(2 * Math.atan2(s, step.w) / s / dt); else carried.set(0, 0, 0);
    }
    was.copy(camera.quaternion);
    flight.rush = damp(flight.rush, flying && !hop ? clamp(move.length() / FULL_SPEED) : 0, 9, dt); flight.t = intro && t < 1 ? 0 : t; flight.to = target; flight.figure = figure;
    // A breath as the lens leans in, then it opens as you rush
    const breath = flying ? smooth(0, 0.07, t) * (1 - smooth(0.07, 0.3, t)) : 0;
    lens = mix(lensFrom, figure ? figure.lens : BASE_FOV, t < 1 ? smooth(hop ? 0 : 0.1, 1, t) : 1);
    lens += (hop && t < 1 ? OPEN * Math.sin(Math.PI * along(t)) * smooth(0.25, 1.6, hop) : 0) - (hop ? 0 : BREATH * breath); camera.fov = lens + WIDER * flight.rush; camera.updateProjectionMatrix(); camera.updateMatrixWorld();
    bars = damp(bars, (target || figure?.id) && t > 0.3 ? 1 : 0, 3.5, dt);
    grade.warp.value = 0; grade.bars.value = bars;
    updateFlare(dt);
}

// Notes which way it faces now, and returns how fast it is turning
function face(dt, eye = camera.position) {
    a.subVectors(look, eye); const y = yawOf(a), p = pitchOf(a);
    if (dt > 0) { facing.dy = wrap(y - faced.yaw) / dt; facing.dp = (p - faced.pitch) / dt; } else facing.dy = facing.dp = 0;
    facing.yaw = faced.yaw = y; facing.pitch = faced.pitch = p;
    return facing.dy;
}

// The lens flare only shows while the Sun is really in view
function updateFlare(dt) {
    a.set(0, 0, 0).project(camera); const x = a.x, y = a.y;
    let seen = a.z < 1 && Math.abs(x) < 1.1 && Math.abs(y) < 1.1 ? 1 : 0;
    const d = camera.position.length(); b.copy(camera.position).negate().normalize();
    planets.forEach(p => {
        a.subVectors(p.position, camera.position); const along = a.dot(b);
        if (along > 0 && along < d && a.addScaledVector(b, -along).length() < p.size) seen = 0;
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
        const r = p.size / camera.position.distanceTo(p.position) / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * innerHeight / 2;
        const gap = Math.max(0, d - r) * (i === held ? 0.65 : 1);
        if (gap < (p.star ? Math.min(reach, SUN_REACH) : reach) && gap < bestD) { bestD = gap; best = i; }
    });
    return best;
}
