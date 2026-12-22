// helpers.js — small reusable pieces: texture loading, easing maths and glow textures.

import * as THREE from 'three';

// Every picture in the app is loaded here. It is unpacked on another thread, handed to the graphics card when it arrives, and then let go
// of: unpacking all of them on this thread keeps the title waiting for a second, and the big ones take thirty megabytes each.
// Safari's createImageBitmap has a history of faults, so there (and wherever it fails) it goes the plain way.
const turned = { imageOrientation: 'flipY', premultiplyAlpha: 'none' }, plain = new THREE.TextureLoader(), rest = [];
const canUnpack = typeof createImageBitmap === 'function' && !/^((?!chrome|android).)*safari/i.test(navigator.userAgent);
export const card = { take: () => {} };   // scene.js puts in what sends a picture to the graphics card

// `later` is for pictures only the film needs: the title doesn't wait for those, and they come when loadRest() is called
export function loadPicture(url, later = false) {
    const tex = new THREE.Texture(), manager = later ? new THREE.LoadingManager() : THREE.DefaultLoadingManager; tex.name = url; tex.userData.later = later;
    const arrive = picture => { tex.image = picture; tex.needsUpdate = true; card.take(tex); };
    const simply = () => plain.load(url, t => { tex.flipY = true; arrive(t.image); });
    const go = () => canUnpack ? new THREE.ImageBitmapLoader(manager).setOptions(turned).load(url, picture => { tex.flipY = false; tex.onUpdate = () => { tex.onUpdate = null; picture.close(); }; arrive(picture); }, undefined, simply) : simply();
    if (later) rest.push(go); else go();
    return tex;
}
export const loadRest = () => rest.splice(0).forEach(go => go());

// Load a colour texture. Photos are stored in sRGB, so Three.js must be told that,
// otherwise it treats them as linear light and everything comes out pale and washed out.
export function loadColor(url, repeat = false, later = false) {
    const tex = loadPicture(url, later);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;   // keeps textures sharp at grazing angles
    if (repeat) tex.wrapS = THREE.RepeatWrapping;
    return tex;
}

export const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const mix = (a, b, t) => a + (b - a) * t;
// Ease a towards b at the same speed on any screen refresh rate.
export const damp = (a, b, rate, dt) => a + (b - a) * (1 - Math.exp(-rate * dt));
export const easeInOut = t => t < 0.5 ? 8 * t ** 4 : 1 - (-2 * t + 2) ** 4 / 2;
export const easeOut = t => 1 - (1 - t) ** 4;
export const narrow = () => innerWidth <= 820;   // then the words about a world are at the bottom instead of on the left (css/app.css)
export const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

// Long work done a little at a time, so nothing on screen has to wait for it. `steps` is a generator that yields often
// and returns the result. step() does the next piece and work() carries on for about `ms`, and both say whether there is
// more to do. finish() does all that is left.
export function gradual(steps) {
    const run = steps(); let result, more = true;
    const step = () => { if (more) { const { value, done } = run.next(); if (done) { more = false; result = value; } } return more; };
    return {
        step, work(ms = 4) { const from = performance.now(); while (step() && performance.now() - from < ms); return more; },
        finish() { while (step()); return result; },
    };
}

// Reusable radial-gradient glow sprite texture (comet head).
export function makeGlowTexture(inner, mid) {
    const c = document.createElement('canvas'); c.width = c.height = 256;
    const ctx = c.getContext('2d');
    // Opaque, fading to BLACK (not transparent). For additive blending black adds nothing,
    // so the glow looks identical — but there's no semi-transparent alpha for Safari/WebKit to
    // premultiply differently than Chrome (that mismatch was leaking green into the additive blend).
    ctx.fillStyle = '#000'; ctx.fillRect(0, 0, 256, 256);
    const g = ctx.createRadialGradient(128, 128, 0, 128, 128, 128);
    g.addColorStop(0.0, `rgb(${inner})`);
    g.addColorStop(0.25, `rgb(${mid})`);
    g.addColorStop(0.55, `rgb(${mid.split(',').map(v => Math.round(v * 0.22)).join(',')})`);
    g.addColorStop(1.0, 'rgb(0,0,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, 256, 256);
    const tex = new THREE.CanvasTexture(c);
    tex.premultiplyAlpha = false;
    tex.colorSpace = THREE.SRGBColorSpace;   // without this the faint outer glow is lifted into a flat disc
    return tex;
}

// Soft round dot for points. Same black-background trick as above.
export function makeDotTexture() {
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
    x.fillStyle = '#000'; x.fillRect(0, 0, 64, 64);
    g.addColorStop(0, '#fff'); g.addColorStop(0.3, '#8c8c8c'); g.addColorStop(1, '#000');
    x.fillStyle = g; x.fillRect(0, 0, 64, 64);
    return new THREE.CanvasTexture(c);
}

// A critically damped spring: reaches its target quickly, never overshoots, and can be given
// a new target at any moment without a jolt. `response` is roughly how many seconds it takes.
export function spring(value) {
    let x = value, v = 0;
    return {
        set(n) { x = n; v = 0; },
        to(target, response, dt) {
            if (x === null) { x = target; return x; }
            const w = 2 * Math.PI / response, d = x - target, e = Math.exp(-w * dt), c = v + w * d;
            x = target + (d + c * dt) * e; v = (v - c * w * dt) * e;
            return x;
        },
    };
}
