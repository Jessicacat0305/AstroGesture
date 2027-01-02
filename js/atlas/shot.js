// shot.js — how the camera stands in front of a constellation: outside every orbit with its back to the Sun, the figure upright,
// to the right of the words, or above them if the window is taller than it is wide, and as big as the window allows. The lens does that. js/camera.js flies there and asks where to be.
//
// The camera hangs on a rig that turns about the middle of the figure. It sways a little by itself and leans after your pointer, so
// that you see the figure has depth; a drag takes it round, and when you let go it swings back to the one place where the stars line up.
//
// And how it looks about in the open sky, where there is nothing but stars, all the way round (skyShot).

import * as THREE from 'three';
import { camera } from '../scene.js';
import { atlas, openSky, state } from '../state.js';
import { carried, isFlying, move } from '../camera.js';
import { onControls, pointer } from '../interaction.js';
import { clamp, damp, mix, spring, reducedMotion, upright } from '../helpers.js';
import { AWAY, framing } from './figures.js';

const OUT = 4000;                                  // how far from the Sun you stand
export const ROUND = 1.22, OVER = .7;              // how far you can go round it before it resists, and over or under it, in radians
const GIVE = .16;                                  // and how much further it lets itself be pulled
const SWAY = [.040, .021], LEAN = [.044, .028];    // to the side, and up and down
const HOME = .9, HELD = .16;                       // seconds it takes to swing back, and to follow your hand
const MIDDLE = .62, TALL = .78;                    // where its middle stands in a wide window, and how much of the height it may fill
const LOOSE = .14, COMES_BACK = 5;                 // look away from it this far, in radians, and you are off into the open sky. Not so far, and your eyes come back, this quickly
const NARROWEST = 8, WIDEST = 76, WIDEST_TALL = 100;   // the lens, in degrees. A window that stands upright sees so little to the sides that it needs more

const card = document.getElementById('card'), rad = THREE.MathUtils.degToRad;
// The part of the window that is free, from -1 to 1: left, right, bottom, top
export function room() {
    const w = innerWidth, h = innerHeight, x = px => px / w * 2 - 1, y = px => 1 - px / h * 2;
    if (upright()) return [x(16), x(w - 16), y(h - 104 - card.offsetHeight - 14), y(Math.max(82, h * .095))];
    const left = Math.max(w * .385, card.offsetLeft + card.offsetWidth + 18), low = Math.max(h * .1, 100), high = Math.max(h * .085, 74), spare = Math.max(0, h - low - high - h * TALL) / 2;
    return [x(left), x(w * .975), y(h - low - spare), y(high + spare)];
}

const soften = (v, most) => Math.abs(v) <= most ? v : Math.sign(v) * (most + GIVE * (1 - Math.exp(-(Math.abs(v) - most) / GIVE)));
const FORWARD = new THREE.Vector3(0, 0, -1), aside = new THREE.Vector3(), p = new THREE.Vector3(), off = new THREE.Quaternion(), swing = new THREE.Quaternion(), nod = new THREE.Quaternion(), basis = new THREE.Matrix4();

export function shotOf(id) {
    const { direction, up, wide, high } = framing(id), right = new THREE.Vector3().crossVectors(direction, up).normalize(), eye = direction.clone().multiplyScalar(OUT);
    const straight = new THREE.Quaternion().setFromRotationMatrix(basis.makeBasis(right, up, p.copy(direction).negate())), facing = new THREE.Quaternion();
    const yaw = spring(0), pitch = spring(0), eyes = [0, 0]; let zoom = 1, leanX = 0, leanY = 0, fitted = '', looking = false;

    // Which way to look, and through what lens, so that all of it fits the free part of the window
    function fit() {
        const [x0, x1, y0, y1] = room(), shape = innerWidth / innerHeight, tw = Math.tan(wide / 2), th = Math.tan(high / 2), most = Math.tan(rad(upright() ? WIDEST_TALL : WIDEST) / 2), least = Math.tan(rad(NARROWEST) / 2);
        let t = .3, x = (x0 + x1) / 2, y = (y0 + y1) / 2;
        for (let tries = 0; tries < 16; tries++) {
            off.setFromUnitVectors(aside.set(x * shape * t, y * t, -1).normalize(), FORWARD); nod.copy(off).invert();
            let l = 9, r = -9, b = 9, a = -9;
            for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) { p.set(i * tw, j * th, -1).applyQuaternion(nod); const u = p.x / -p.z / t / shape, v = p.y / -p.z / t; l = Math.min(l, u); r = Math.max(r, u); b = Math.min(b, v); a = Math.max(a, v); }
            const w = r - l, h = a - b; t = clamp(t * Math.max(w / (x1 - x0), h / (y1 - y0)), least, most);
            const mid = upright() ? (x0 + x1) / 2 : clamp(MIDDLE * 2 - 1, Math.min(x0 + w / 2, (x0 + x1) / 2), Math.max(x1 - w / 2, (x0 + x1) / 2));
            x += mid - (l + r) / 2; y += (y0 + y1) / 2 - (a + b) / 2;
        }
        facing.copy(straight).multiply(off.setFromUnitVectors(aside.set(x * shape * t, y * t, -1).normalize(), FORWARD));
        shot.lens = THREE.MathUtils.radToDeg(2 * Math.atan(t));
    }

    const shot = {
        id, eye, centre: direction.clone().multiplyScalar(OUT + AWAY), position: eye.clone(), quaternion: straight.clone(), lens: 42,
        turned: 0,      // how far you have gone round it, in radians
        held: false,    // it is in your hand
        look(right, up) { eyes[0] += right; eyes[1] += up; looking = true; if (Math.hypot(...eyes) > LOOSE) { atlas.open(); if (openSky()) atlas.look(right, up); } },   // to the right and up, in radians (js/steer.js)
        free: 0,        // how much it sways and leans. Not at all while its drawing in the sky still stands in for its body (lamp.js), or you would see the two apart
        aim(dt, time) {
            const now = `${innerWidth} ${innerHeight} ${upright() ? card.offsetHeight : card.offsetWidth}`; if (now !== fitted) { fitted = now; fit(); }
            const mine = state.figure === shot, dragging = mine && (pointer.dragging || shot.peeking), slow = dragging ? shot.peeking ? .7 : HELD : HOME;
            const a = yaw.to(dragging ? soften(state.focusYaw, ROUND) : 0, slow, dt), b = pitch.to(dragging ? soften(state.focusPitch, OVER) : 0, slow, dt);
            if (!dragging && mine) { state.focusYaw = a; state.focusPitch = b; }   // so that you can catch it on its way back
            zoom = dt ? Math.exp(damp(Math.log(zoom), Math.log(state.focusZoom), Math.min(state.follow, 8), dt)) : zoom;
            if (!reducedMotion) {
                const near = mine && pointer.visible && !dragging && !shot.held;
                if (!dragging) { leanX = damp(leanX, near ? pointer.x * LEAN[0] : 0, 2.2, dt); leanY = damp(leanY, near ? pointer.y * LEAN[1] : 0, 2.2, dt); }
            }
            shot.turned = Math.acos(clamp(Math.cos(a) * Math.cos(b), -1, 1)); if (shot.turned < 1e-3) shot.turned = 0;
            const drift = reducedMotion ? 0 : shot.free;
            swing.setFromAxisAngle(up, a + drift * (leanX + SWAY[0] * Math.sin(time * .21))); swing.multiply(nod.setFromAxisAngle(right, -(b + drift * (leanY + SWAY[1] * Math.sin(time * .16 + 1.3)))));
            shot.position.copy(direction).multiplyScalar(-AWAY * zoom).applyQuaternion(swing).add(shot.centre);
            shot.quaternion.copy(swing).multiply(facing);
            if (!looking) for (const i of [0, 1]) eyes[i] = Math.abs(eyes[i]) < 1e-4 ? 0 : eyes[i] * Math.exp(-COMES_BACK * dt); looking = false;
            if (eyes[0] || eyes[1]) shot.quaternion.multiply(nod.setFromAxisAngle(OVERHEAD, -eyes[0])).multiply(nod.setFromAxisAngle(SIDEWAYS, eyes[1]));
        },
    };
    return shot;
}

// --- The open sky ---
// You look about as you would lying in a field at night: as far up as straight overhead, and what is level stays level. That is the plane the worlds go round in, so the signs of the zodiac stand
// upright. It begins where you are, looking the way you look, so that nothing jumps. If you were among the worlds your eyes go on up by themselves and you rise, until all of them lie far below you
const OVERHEAD = new THREE.Vector3(0, 1, 0), SIDEWAYS = new THREE.Vector3(1, 0, 0);
const OPEN = 60, OPEN_TALL = 84, OPENS_S = 2.8;    // the lens, in degrees, and how long it takes to open
const RISES = 1900, RISES_S = 3.6, LIFTED = .29, LIFTS = 1.7;   // how far you rise and how long that takes; how high your eyes go by themselves, in radians, and how quickly. So high that the signs of the zodiac stand all round you, just above the row
const HIGHEST = 1.45, AMONG = 3000;                // how far up and down you can look; and nearer to the Sun than this you are among the worlds
const LEVELS = 1.6, SPINS = .8, EASES = 4;         // how quickly the horizon comes level, for every radian you turn; never quicker than this, in radians a second; and how gently that begins
const CARRIES = .4, FASTEST = 4000;                // for about how many seconds the camera goes on with what it was doing when you came, and the most of that that counts
const DOWN = .42, DOWN_S = .45, LOW = -1, HELD_LOW = -.62;   // look at the worlds you came from, the Sun so near to the middle, and rest there for so long, and you are on your way home. Or look this far down, from wherever you came, and you are at once. Sooner with your hand held at the bottom: by then you have seen the lowest of the 22, the Southern Cross
const smoother = t => t <= 0 ? 0 : t >= 1 ? 1 : t * t * t * (t * (t * 6 - 15) + 10), { smoothstep } = THREE.MathUtils;

// How fast it is turning round, up and over, in radians a second
function turningNow(yaw, pitch) {
    const c = Math.cos(yaw), s = Math.sin(yaw), over = (carried.x * s + carried.z * c) / Math.max(Math.cos(pitch), .3);
    return [carried.y + over * Math.sin(pitch), carried.x * c - carried.z * s, over];
}

export function skyShot() {
    const eye = camera.position.clone(), turn = new THREE.Euler().setFromQuaternion(camera.quaternion, 'YXZ'), ahead = new THREE.Vector3(), first = Math.log(Math.tan(rad(camera.fov) / 2));
    const among = eye.length() < AMONG || !state.figure && !isFlying(), rises = among && !reducedMotion, high = RISES + Math.max(0, -eye.y);   // at home you can pull back further than that. And from under the worlds it is a longer way up
    let yaw = turn.y, pitch = turn.x, roll = turn.z, [round, up, over] = reducedMotion ? [0, 0, 0] : turningNow(yaw, pitch); const drift = move.clone().clampLength(0, reducedMotion ? 0 : FASTEST);
    let toYaw = yaw, toPitch = pitch, age = 0, zoom = 1, carriedOn = 0, lifting = rises && pitch < LIFTED, speed = up, push = 0, rolling = 0, turning = 0, before = yaw, freely = among ? 0 : 1, gone = false, rest = 0, sinking = false;
    const wide = () => 1 / Math.max(Math.cos(pitch), .3), limit = p => clamp(p, -HIGHEST, HIGHEST), level = (x, y) => [x * Math.cos(roll) - y * Math.sin(roll), x * Math.sin(roll) + y * Math.cos(roll)];   // wide: near the top, the same step sideways is a bigger share of the way round. level: coming from a constellation your head may still lean
    const shot = {
        id: null, eye, centre: new THREE.Vector3(), position: eye.clone(), quaternion: camera.quaternion.clone(), lens: camera.fov, turned: 0, held: false, free: 1, rises,
        went: 0,        // how far you turned since the last picture, in radians. What it does by itself doesn't count
        home: false,    // you are looking at the worlds again
        // You take hold of the sky, and it goes along with your hand
        turn(dx, dy) { const tall = Math.tan(rad(shot.lens) / 2), [x, y] = level(dx * tall * camera.aspect, dy * tall); lifting = false; toYaw += x * wide(); toPitch = limit(toPitch - y); },
        // While your eyes go up by themselves, you can only make them go quicker. Once they are there they are yours
        look(right, rise) {
            if (!age) round = up = over = 0;   // your hand is turning it already, and goes on doing so
            if (rise < 0) { lifting = false; sinking = true; }
            const [x, y] = level(right, rise), r = x * wide(), u = y * smoothstep(HIGHEST - pitch * Math.sign(y), 0, .3); yaw -= r; toYaw -= r; turning += Math.abs(x) + Math.abs(u);
            if (lifting && pitch < LIFTED) push = u; else { if (u) lifting = false; pitch += u; toPitch += u; }
        },
        aim(dt) {
            const k = 1 - Math.exp(-state.follow * dt), on = CARRIES * (1 - Math.exp(-(age += dt) / CARRIES)), more = on - carriedOn; carriedOn = on;
            yaw += round * more; toYaw += round * more; before += round * more; roll += over * more; if (!lifting) { pitch = limit(pitch + up * more); toPitch = limit(toPitch + up * more); }
            const was = [yaw, pitch], alone = lifting;
            if (lifting && dt) { speed += (Math.max(0, LIFTED - pitch) * LIFTS - 2 * speed) * LIFTS * dt; if (push) speed = Math.max(speed, push / dt); push = 0; pitch += speed * dt; toPitch = pitch; lifting = LIFTED - pitch > .003 || speed > .02; }
            yaw += (toYaw - yaw) * k; pitch += (toPitch - pitch) * k; zoom = Math.exp(damp(Math.log(zoom), Math.log(state.focusZoom), Math.min(state.follow, 8), dt));
            const went = turning + Math.abs(yaw - was[0]) / wide() + Math.abs(pitch - was[1]); turning = 0; shot.went = alone ? 0 : went;
            // The horizon comes level as you turn, and among the worlds, where it only leans if you come out of a flight, by itself. At a constellation your head went whichever way you liked, and from that it goes over to turning round what is overhead
            if (dt) { rolling = damp(rolling, clamp(-roll * (among ? 1 : Math.min(LEVELS * went / dt, 1)), -SPINS, SPINS), EASES, dt); roll += rolling * dt + (yaw - before) * Math.sin(pitch) * freely; freely *= Math.exp(-EASES * dt); before = yaw; }
            shot.quaternion.setFromEuler(turn.set(pitch, yaw, roll)); shot.position.copy(eye).addScaledVector(drift, on); if (rises) shot.position.y += high * smoother(age / RISES_S);
            const last = Math.log(Math.tan(rad(upright() ? OPEN_TALL : OPEN) / 2) * zoom); shot.lens = THREE.MathUtils.radToDeg(2 * Math.atan(Math.exp(mix(first, last, reducedMotion ? 1 : smoother(age / OPENS_S)))));
            ahead.copy(FORWARD).applyQuaternion(shot.quaternion); shot.centre.copy(shot.position).addScaledVector(ahead, AWAY); const sun = ahead.angleTo(p.copy(shot.position).negate());   // how far the Sun is from the middle of what you see
            if (sun > DOWN + .25) gone = true; rest = among && gone && sun < DOWN && !pointer.pressed && !onControls() && went < .03 * dt ? rest + dt : 0; shot.home = rest > DOWN_S || gone && pitch < (sinking ? HELD_LOW : LOW) && !pointer.pressed; if (dt) sinking = false;
        },
    };
    return shot;
}
