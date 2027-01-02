// What the landscapes have in common: noise (the same in the shaders and on the page), chance, directions, and lumps to carve clouds from
import * as THREE from 'three';
import { clamp, mix } from '../helpers.js';

export const TAU = 2 * Math.PI, rad = THREE.MathUtils.degToRad;
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
// Which way something lies from where you stand: yaw to the right of straight ahead, pitch above the horizon
export const direction = (yaw, pitch, out = new THREE.Vector3()) => out.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch));

export const NOISE = `
float hash21(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * .1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x+p3.y)*p3.z);
}
float noise2(vec2 p) {
    vec2 i=floor(p), f=fract(p);
    f=f*f*(3.-2.*f);
    return mix(mix(hash21(i),hash21(i+vec2(1,0)),f.x),mix(hash21(i+vec2(0,1)),hash21(i+1.),f.x),f.y);
}
float hills(vec2 p) {
    mat2 r=mat2(1.62,1.18,-1.18,1.62);
    float n=noise2(p)*.53;
    p=r*p+13.7; n+=noise2(p)*.26;
    p=r*p+13.7; n+=noise2(p)*.14;
    return n+noise2(r*p)*.07;
}
`;

export const STONE_NOISE = `
float stoneHash(vec3 p) {
    p=fract(p*.1031);
    p+=dot(p,p.yzx+33.33);
    return fract((p.x+p.y)*p.z);
}
float stoneNoise(vec3 p) {
    vec3 i=floor(p), f=fract(p);
    f=f*f*(3.-2.*f);
    vec4 a=vec4(stoneHash(i),stoneHash(i+vec3(1,0,0)),stoneHash(i+vec3(0,1,0)),stoneHash(i+vec3(1,1,0)));
    i.z+=1.;
    vec4 b=vec4(stoneHash(i),stoneHash(i+vec3(1,0,0)),stoneHash(i+vec3(0,1,0)),stoneHash(i+vec3(1,1,0)));
    vec4 row=mix(a,b,f.z);
    return mix(mix(row.x,row.y,f.x),mix(row.z,row.w,f.x),f.y);
}
`;

export function randomFrom(seed) {
    return () => {
        seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
        return seed / 4294967296;
    };
}

// Repeatable terrain and rock placement without saving generated assets.
export function terrainNoise(x, z) {
    const i = Math.floor(x), j = Math.floor(z);
    const noise = (a, b) => {
        let n = Math.imul(a, 374761393) + Math.imul(b, 668265263);
        n = Math.imul(n ^ (n >>> 13), 1274126177);
        return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
    };
    const u = smooth(0, 1, x - i), v = smooth(0, 1, z - j);
    return mix(mix(noise(i, j), noise(i + 1, j), u), mix(noise(i, j + 1), noise(i + 1, j + 1), u), v);
}

// Lumps to carve smoke, dust and clouds from: a cube of noise that repeats. They all share one
let cube;
export function* lumps() { return cube ??= yield* carve(); }
function* carve(n = 64) {
    const cells = [[8, .52], [16, .30], [32, .18]].map(([c, k]) => { const rand = randomFrom(c * 77); return [c, k, Float32Array.from({ length: c ** 3 }, rand)]; }), data = new Uint8Array(n ** 3), ease = t => t * t * (3 - 2 * t);
    for (let z = 0; z < n; z++) {
        for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
            let v = 0; for (const [c, k, at] of cells) {
                const s = c / n, X = x * s, Y = y * s, Z = z * s, i = X | 0, j = Y | 0, l = Z | 0, u = ease(X - i), w = ease(Y - j), q = ease(Z - l), i1 = (i + 1) % c, j1 = (j + 1) % c, l1 = (l + 1) % c, g = (a, b, d) => at[(d * c + b) * c + a];
                v += k * mix(mix(mix(g(i, j, l), g(i1, j, l), u), mix(g(i, j1, l), g(i1, j1, l), u), w), mix(mix(g(i, j, l1), g(i1, j, l1), u), mix(g(i, j1, l1), g(i1, j1, l1), u), w), q);
            }
            data[(z * n + y) * n + x] = v * 255;
        }
        if (z % 3 === 2) yield;
    }
    const t = new THREE.Data3DTexture(data, n, n, n); t.format = THREE.RedFormat; t.minFilter = t.magFilter = THREE.LinearFilter; t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping; t.unpackAlignment = 1; t.needsUpdate = true; return t;
}
