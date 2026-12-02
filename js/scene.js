// scene.js — the Three.js "stage": renderer, camera and the film pipeline.
// Everything here is created once and shared with the rest of the app via exports.

import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { GRADE } from './shaders.js';
import { reducedMotion } from './helpers.js';

export const BASE_FOV = 42;
export const scene = new THREE.Scene();
export const camera = new THREE.PerspectiveCamera(BASE_FOV, window.innerWidth / window.innerHeight, 2, 30000);

export const renderer = new THREE.WebGLRenderer({ powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));   // full Retina costs a lot for little gain
renderer.toneMapping = THREE.NoToneMapping;                        // the grade pass does this instead
document.body.prepend(renderer.domElement);

// The composer draws into its own buffer, so 4x multisampling has to be set here.
// HalfFloat keeps brightness above 1.0, which lets only the Sun and other hot spots bloom.
export const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 }));
export const renderPass = new RenderPass(scene, camera);
composer.addPass(renderPass);
composer.addPass(new UnrealBloomPass(new THREE.Vector2(1, 1), 0.3, 0.55, 1.05));   // strength, radius, threshold
const gradePass = new ShaderPass({
    uniforms: {
        tDiffuse: { value: null }, time: { value: 0 }, aspect: { value: 1 },
        warp: { value: 0 }, bars: { value: 0 }, fade: { value: 0 },
        sun: { value: new THREE.Vector3() },   // x, y = where the Sun is on screen; z = how visible it is
        passage: { value: new THREE.Vector3() },   // cover, rushing haze, and how much atmosphere is present
        passageTint: { value: new THREE.Color() },
        earthLook: { value: 0 },
        grain: { value: reducedMotion ? 0 : 1 },
    },
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: GRADE,
});
composer.addPass(gradePass);
export const grade = gradePass.uniforms;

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
