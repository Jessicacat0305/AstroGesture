// bake.js — pictures that a landing paints on the graphics card: some once, strip by strip while you are still on your way, and some over and over (js/landings/marks.js).
import * as THREE from 'three';
import { renderer } from '../scene.js';
import { brief } from '../shaders.js';

const sheet = new THREE.PlaneGeometry(2, 2), leaf = new THREE.Mesh(sheet), page = new THREE.Scene().add(leaf), eye = new THREE.Camera(); leaf.frustumCulled = false;

// Whatever a place makes for itself goes on its list, so that it can all be given back when the place is forgotten (js/surface.js)
let list = null;
export const listIn = made => { list = made; };
export const listed = thing => { list?.push(thing); return thing; };
export const picture = (width, height, more = {}) => listed(new THREE.WebGLRenderTarget(width, height, { type: THREE.HalfFloatType, depthBuffer: false, wrapS: THREE.RepeatWrapping, ...more }));
export const brush = (glsl, uniforms = {}, more = {}) => new THREE.ShaderMaterial({ uniforms, fragmentShader: brief(glsl), vertexShader: 'void main(){ gl_Position=vec4(position.xy,0.,1.); }', depthTest: false, depthWrite: false, ...more });

// Has the browser build these brushes side by side, each for the picture it will paint. Resolves when they are ready
export function mixPaint(pairs) {
    const was = renderer.getRenderTarget(), ready = pairs.map(([material, target]) => { renderer.setRenderTarget(target); return renderer.compileAsync(new THREE.Scene().add(new THREE.Mesh(sheet, material)), eye); });
    renderer.setRenderTarget(was); return Promise.all(ready);
}

// Paints over what is there, without wiping it first. `what`: a brush for the whole picture, or a scene of things in the picture's own coordinates
export function dab(target, what) {
    const was = renderer.getRenderTarget(), wipes = renderer.autoClear; if (what.isMaterial) leaf.material = what;
    renderer.autoClear = false; renderer.setRenderTarget(target); renderer.render(what.isMaterial ? page : what, eye); renderer.setRenderTarget(was); renderer.autoClear = wipes;
}

// Paints a whole picture in so many strips, and lets a frame be drawn after each
export function* paint(target, material, strips = 1) {
    const { width, height, texture } = target, smaller = texture.generateMipmaps, each = Math.ceil(height / strips); target.scissorTest = true;
    for (let y = 0; y < height; y += each) { texture.generateMipmaps = smaller && y + each >= height; target.scissor.set(0, y, width, each); dab(target, material); yield; }
    target.scissorTest = false; target.scissor.set(0, 0, width, height); texture.generateMipmaps = smaller;
}
