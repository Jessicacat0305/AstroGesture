// shot.js — how the camera stands in front of a constellation: outside every orbit with its back to the Sun, the figure upright,
// to the right of the words, or above them if the window is taller than it is wide, and as big as the window allows. The lens does that. js/camera.js flies there and asks where to be.
//
// The camera hangs on a rig that turns about the middle of the figure. It sways a little by itself and leans after your pointer, so
// that you see the figure has depth; a drag takes it round, and when you let go it swings back to the one place where the stars line up.

import * as THREE from 'three';
import { state } from '../state.js';
import { pointer } from '../interaction.js';
import { clamp, damp, spring, reducedMotion, upright } from '../helpers.js';
import { AWAY, framing } from './figures.js';

const OUT = 4000;                                  // how far from the Sun you stand
export const ROUND = 1.22, OVER = .7;              // how far you can go round it before it resists, and over or under it, in radians
const GIVE = .16;                                  // and how much further it lets itself be pulled
const SWAY = [.040, .021], LEAN = [.044, .028];    // to the side, and up and down
const HOME = .9, HELD = .16;                       // seconds it takes to swing back, and to follow your hand
const MIDDLE = .62, TALL = .78;                    // where its middle stands in a wide window, and how much of the height it may fill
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
    const yaw = spring(0), pitch = spring(0); let zoom = 1, leanX = 0, leanY = 0, fitted = '';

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
        },
    };
    return shot;
}
