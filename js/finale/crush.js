// crush.js — the Sun giving way. 0 is the Sun as it is, 1 is as small as you can squeeze it by hand,
// and 2 is gone. The film takes it from 1 to 2.

import { corona, shared, sun } from '../bodies.js';
import { clamp, mix } from '../helpers.js';

const HELD = 0.24;   // how big it still is when it gives way
export function setCrush(c) {
    shared.crush.value = c;
    const k = clamp(c), last = clamp(c - 1);
    const size = Math.max(1e-3, mix(1, HELD, k * k * (1.6 - 0.6 * k)) * (1 - last) ** 2);
    sun.mesh.scale.setScalar(size); corona.scale.setScalar(size * mix(1, 1.9, k));
    sun.mesh.visible = corona.visible = c < 2;
}
