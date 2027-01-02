// lens.js — leaning in. Hold still on something small in the sky and you see it as through a telescope, until your finger moves away.
// A place says what there is to see in `wonders`: [{ direction, wide }]. direction: where it is, which may change. wide: how many degrees of sky you then see from top to
// bottom. It gets back `near` in each, from 0 to 1: with that its shaders can turn the light down, as anyone does before they look at the Sun
import { grade } from '../scene.js';
import { clamp, mix, reducedMotion, spring } from '../helpers.js';
import { rad, smooth } from './detail.js';

const AFTER = .45;                           // for how many seconds you have to hold still
const AIM = { mouse: .045, hand: .09 };      // how near to it, in radians
const LETS_GO = { mouse: .13, hand: .24 };   // and how far your finger then goes before it lets go of it, in screen halves
const IN = 1.5, OUT = .8, BLINK = .36;       // seconds. The last: with Reduce Motion the picture changes behind a blink instead

export const lens = { held: false, open: 0, near: false };   // near: your finger points at something to lean in to
let of = null, x = 0, y = 0, aside = 0, blink = 0; const way = spring(0);
export function closeLens() { if (of) of.near = 0; lens.held = false; lens.open = blink = 0; way.set(0); of = null; }

// view: { yaw, pitch, fov }, which way you look without it, and comes back changed
export function lean(dt, wonders, finger, pointer, view, aspect) {
    const one = finger.free && wonders?.find(w => w.direction.angleTo(finger.ray) < AIM[pointer.source]); lens.near = !!one;
    if (!lens.held && lens.open < .02 && finger.still > AFTER) {
        if (one) { if (of) of.near = 0; of = one; lens.held = true; x = pointer.x; y = pointer.y; aside = pointer.source === 'hand' ? -.3 * Math.sign(x) : 0; }   // beside your hand, not behind it
    } else if (lens.held && (!finger.free || Math.hypot(pointer.x - x, pointer.y - y) > LETS_GO[pointer.source])) lens.held = false;
    if (!of) return view;
    if (reducedMotion) { blink = clamp(blink + (lens.held ? dt : -dt) / BLINK); lens.open = blink > .5 ? 1 : 0; grade.cover.value = Math.max(grade.cover.value, 1 - Math.abs(2 * blink - 1)); }
    else lens.open = way.to(lens.held ? 1 : 0, lens.held ? IN : OUT, dt);
    const k = clamp(lens.open); of.near = smooth(.15, .88, k); if (k < .0005 && !lens.held && !blink) { closeLens(); return view; }
    // Where it is on the picture now, and how you have to look so that it glides from there to the middle while all around it flies apart
    const { direction: to, wide } = of, cy = Math.cos(view.yaw), sy = Math.sin(view.yaw), cp = Math.cos(view.pitch), sp = Math.sin(view.pitch);
    const flat = to.x * sy - to.z * cy, right = to.x * cy + to.z * sy, up = to.y * cp - flat * sp, ahead = flat * cp + to.y * sp; if (ahead < .2) { lens.held = false; return view; }
    const f0 = Math.tan(rad(view.fov) / 2), f = f0 * (Math.tan(rad(wide) / 2) / f0) ** k, e = smooth(0, 1, k), a = mix(right / ahead / f0, aside * aspect, e) * f, b = mix(up / ahead / f0, 0, e) * f;
    view.pitch = Math.asin(clamp(to.y * Math.hypot(a, b, 1) / Math.hypot(b, 1), -1, 1)) - Math.atan(b);
    view.yaw = Math.atan2(to.x, -to.z) - Math.atan2(a, Math.cos(view.pitch) - b * Math.sin(view.pitch));
    view.fov = Math.atan(f) * 360 / Math.PI;
    return view;
}
