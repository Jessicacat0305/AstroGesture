// scene.js — the Three.js "stage": renderer, camera and the film pipeline.
// Everything here is created once and shared with the rest of the app via exports.

import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { CopyShader } from 'three/addons/shaders/CopyShader.js';
import { GRADE } from './shaders.js';
import { reducedMotion } from './helpers.js';

export const BASE_FOV = 42;
export const scene = new THREE.Scene();
export const camera = new THREE.PerspectiveCamera(BASE_FOV, window.innerWidth / window.innerHeight, 2, 30000);

export const renderer = new THREE.WebGLRenderer({ powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));   // full Retina costs a lot for little gain
renderer.toneMapping = THREE.NoToneMapping;                        // the grade pass does this instead
document.body.prepend(renderer.domElement);
// When the graphics card is reset, everything painted on it is gone and the page would stay half empty. So it starts again
renderer.domElement.addEventListener('webglcontextrestored', () => location.reload());

// The composer draws into its own buffer, so 4x multisampling has to be set here.
// HalfFloat keeps brightness above 1.0, which lets only the Sun and other hot spots bloom.
export const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 }));
export const renderPass = new RenderPass(scene, camera);
composer.addPass(renderPass);
export const BLOOM = { strength: 0.3, radius: 0.55 };
export const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), BLOOM.strength, BLOOM.radius, 1.05);   // the last number is the threshold
composer.addPass(bloom);
// Three.js cuts each of its five blurs off while they're still bright, so the glow around a small, fierce point comes
// out square. These reach just as far, but fade to nothing first. Each is how far it spreads, in pixels of its own size.
[1.36, 2.45, 3.53, 4.6, 5.7].forEach((spread, i) => {
    const blur = bloom.separableBlurMaterials[i], reach = Math.ceil(spread * 2.7) + 1;
    blur.defines.KERNEL_RADIUS = reach;
    blur.uniforms.gaussianCoefficients.value = Array.from({ length: reach }, (_, x) => Math.exp(-.5 * (x / spread) ** 2));
});

// Keeps a copy of one frame, so the next shot can dissolve in over it. Off except on the frame it copies.
// It copies the very first frame as well, so that its shader is ready long before it's needed.
class HoldPass extends Pass {
    constructor() {
        super();
        this.needsSwap = false;
        this.target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false });
        this.quad = new FullScreenQuad(new THREE.ShaderMaterial({ ...CopyShader, uniforms: THREE.UniformsUtils.clone(CopyShader.uniforms) }));
    }
    render(renderer, write, read) {
        this.target.setSize(read.width, read.height);
        this.quad.material.uniforms.tDiffuse.value = read.texture;
        renderer.setRenderTarget(this.target); this.quad.render(renderer);
        this.enabled = false;
    }
}
export const holdPass = new HoldPass();
composer.addPass(holdPass);
const gradePass = new ShaderPass({
    uniforms: {
        tDiffuse: { value: null }, time: { value: 0 }, aspect: { value: 1 },
        warp: { value: 0 }, bars: { value: 0 }, fade: { value: 0 },
        sun: { value: new THREE.Vector3() },   // x, y = where the Sun is on screen; z = how visible it is
        passage: { value: new THREE.Vector3() },   // cover, rushing haze, and how much atmosphere is present
        passageTint: { value: new THREE.Color() },
        earthLook: { value: 0 },
        grain: { value: reducedMotion ? 0 : 1 },
        // The film's lens (js/finale/director.js). All of these do nothing at these values
        exposure: { value: 1 }, drain: { value: 0 },   // brightness; 1 = no colour left
        flash: { value: new THREE.Vector4() },         // a colour laid over the picture, and how much of it
        shock: { value: new THREE.Vector4(.5, .5, 0, 0) },   // a ring of bent light: x, y, radius in screen heights, strength
        pinch: { value: new THREE.Vector3(.5, .5, 0) },      // the picture pulled in towards a point: x, y, strength
        held: { value: null }, hold: { value: 0 },   // the last frame of the shot before, and how much of it still shows
    },
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: GRADE,
});
composer.addPass(gradePass);
export const grade = gradePass.uniforms;
grade.held.value = holdPass.target.texture;

// Keep the render size in sync with the window.
function resize() {
    const w = window.innerWidth, h = window.innerHeight;
    camera.aspect = w / h; camera.updateProjectionMatrix();
    renderer.setSize(w, h);
    composer.setPixelRatio(renderer.getPixelRatio()); composer.setSize(w, h);
    grade.aspect.value = w / h;
}
window.addEventListener('resize', resize);
resize();
