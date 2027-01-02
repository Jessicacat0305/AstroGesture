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
import { card, reducedMotion } from './helpers.js';

export const BASE_FOV = 42;
export const scene = new THREE.Scene();
export const camera = new THREE.PerspectiveCamera(BASE_FOV, window.innerWidth / window.innerHeight, 2, 30000);

export const renderer = new THREE.WebGLRenderer({ powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));   // full Retina costs a lot for little gain
renderer.toneMapping = THREE.NoToneMapping;                        // the grade pass does this instead
document.body.prepend(renderer.domElement);
card.take = tex => renderer.initTexture(tex);
// A big picture sent in one go holds everything up for 90 ms, but a strip of it takes less than one. So the strips go to a place of their own, a few at a
// time, and the texture goes on showing what it did until they are all there. Two textures with the same Source share one place on the graphics card
const STRIP = 128, BUSY_MS = 2, REST_MS = 6;   // how many rows to a strip; work for so long, then let the page draw
card.change = async (tex, picture) => {
    const { width, height } = picture, full = tex.clone(), at = new THREE.Vector2(); let from = performance.now();
    full.source = new THREE.Source({ width, height }); full.isFramebufferTexture = true;   // that is, make room for it and send nothing yet
    full.flipY = false; full.needsUpdate = true; renderer.initTexture(full);
    for (; at.y < height; at.y += STRIP) {
        const image = await createImageBitmap(picture, 0, at.y, width, Math.min(STRIP, height - at.y), { premultiplyAlpha: 'none' });
        if (performance.now() - from > BUSY_MS) { await new Promise(done => setTimeout(done, REST_MS)); from = performance.now(); }
        full.generateMipmaps = at.y + STRIP >= height;   // its smaller copies, once, after the last strip
        renderer.copyTextureToTexture(at, { image }, full); image.close();
    }
    picture.close(); tex.dispose(); tex.flipY = false; tex.source = full.source; tex.version++; renderer.initTexture(tex);
    full.dispose();   // from now on the place is only tex's, and is given back with it
};
// When the graphics card is reset, everything painted on it is gone and the page would stay half empty. So it starts again
renderer.domElement.addEventListener('webglcontextrestored', () => location.reload());

// The composer draws into its own buffer, so 4x multisampling has to be set here.
// HalfFloat keeps brightness above 1.0, which lets only the Sun and other hot spots bloom.
export const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 }));
export const renderPass = new RenderPass(scene, camera);
composer.addPass(renderPass);
// The glow round everything brighter than 1. It stays in a picture of its own, and the last pass adds it to the scene. Three.js would lay it
// over the scene right here, but that has four samples to a pixel, and fetching and storing all of those once more takes longer than the glow itself
class GlowPass extends UnrealBloomPass {
    get texture() { return this.renderTargetsHorizontal[0].texture; }
    render(renderer, write, read) {
        const draw = (target, material, values) => {
            for (const name in values) material.uniforms[name].value = values[name];
            this.fsQuad.material = material; renderer.setRenderTarget(target); this.fsQuad.render(renderer);
        };
        draw(this.renderTargetBright, this.materialHighPassFilter, { tDiffuse: read.texture, luminosityThreshold: this.threshold });
        let from = this.renderTargetBright;
        this.separableBlurMaterials.forEach((blur, i) => {   // each half the size of the last
            const across = this.renderTargetsHorizontal[i], down = this.renderTargetsVertical[i];
            draw(across, blur, { colorTexture: from.texture, direction: UnrealBloomPass.BlurDirectionX });
            draw(down, blur, { colorTexture: across.texture, direction: UnrealBloomPass.BlurDirectionY }); from = down;
        });
        draw(this.renderTargetsHorizontal[0], this.compositeMaterial, { bloomStrength: this.strength, bloomRadius: this.radius });
    }
}
export const BLOOM = { strength: 0.3, radius: 0.55 };
export const bloom = new GlowPass(new THREE.Vector2(1, 1), BLOOM.strength, BLOOM.radius, 1.05);   // the last number is the threshold
bloom.compositeMaterial.fragmentShader = bloom.compositeMaterial.fragmentShader.replace(/\}\s*$/, ' gl_FragColor.rgb *= gl_FragColor.a; }');   // as three.js does when it lays it over
composer.addPass(bloom);
// Three.js cuts each of its five blurs off while they're still bright, so the glow around a small, fierce point comes
// out square. These reach just as far, but fade to nothing first. Each is how far it spreads, in pixels of its own size.
[1.36, 2.45, 3.53, 4.6, 5.7].forEach((spread, i) => {
    const blur = bloom.separableBlurMaterials[i], reach = Math.ceil(spread * 2.7) + 1;
    blur.defines.KERNEL_RADIUS = reach;
    blur.uniforms.gaussianCoefficients.value = Array.from({ length: reach }, (_, x) => Math.exp(-.5 * (x / spread) ** 2));
});

// One broken pixel, which any shader can make by dividing by nothing, would be spread by those blurs until the whole picture is black. So none gets in
bloom.materialHighPassFilter.fragmentShader = bloom.materialHighPassFilter.fragmentShader.replace('vec3 luma',
    'if (any(equal(floatBitsToUint(texel.rgb) & 0x7f800000u, uvec3(0x7f800000u)))) texel = vec4(0.);\n vec3 luma');

// Keeps a copy of one frame, so the next shot can dissolve in over it. Off except on the frame it copies.
// It copies the very first frame as well, so that its shader is ready long before it's needed.
class HoldPass extends Pass {
    constructor() {
        super();
        this.needsSwap = false;
        this.target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false });
        this.quad = new FullScreenQuad(new THREE.ShaderMaterial({ uniforms: { tDiffuse: { value: null }, glow: { value: bloom.texture } }, vertexShader: CopyShader.vertexShader,
            fragmentShader: 'uniform sampler2D tDiffuse, glow; varying vec2 vUv; void main(){ gl_FragColor = vec4(texture2D(tDiffuse, vUv).rgb + texture2D(glow, vUv).rgb, 1.); }' }));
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
        tDiffuse: { value: null }, glow: { value: null },   // the scene, and the light that spills from it
        time: { value: 0 }, aspect: { value: 1 },
        warp: { value: 0 }, bars: { value: 0 }, over: { value: 0 }, fade: { value: 0 },   // over: 1 while a constellation is there, which reaches out over the bars
        sun: { value: new THREE.Vector3() },   // x, y = where the Sun is on screen; z = how visible it is
        // On the way down to a place (js/landings/way.js)
        veil: { value: null }, veiled: { value: 0 },         // the cloud you go through, and whether there is any
        blaze: { value: new THREE.Vector4() },               // the glow of the air you hit: a colour, and how much of it
        ahead: { value: new THREE.Vector2(.5, .5) },         // where on screen you are going
        cover: { value: 0 }, coverTint: { value: new THREE.Color() },   // a plain colour over everything, where nothing may rush at you
        earthLook: { value: 0 },
        grain: { value: reducedMotion ? 0 : 1 },
        // The film's lens (js/finale/director.js). All of these do nothing at these values
        exposure: { value: 1 }, drain: { value: 0 },   // brightness; 1 = no colour left
        flash: { value: new THREE.Vector4() },         // a colour laid over the picture, and how much of it
        shock: { value: new THREE.Vector4(.5, .5, 0, 0) },   // a ring of bent light: x, y, radius in screen heights, strength
        pinch: { value: new THREE.Vector3(.5, .5, 0) },      // the picture pulled in towards a point: x, y, strength
        held: { value: null }, hold: { value: 0 }, grown: { value: 1 },   // the last frame of the shot before, how much of it still shows, and how much bigger
        // Your hand (js/hand.js), painted on its own and laid over the picture here, so it can bend what is behind it
        handLight: { value: null },                  // its light, and in alpha how much of the view it hides
        handBend: { value: null },                   // how far it bends the view behind it: x and y, as a share of the picture
        handBox: { value: new THREE.Vector4() },     // the part of the picture those two cover: left, bottom, 1 / width, 1 / height. All 0 = no hand
    },
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: GRADE,
});
gradePass.needsSwap = false;   // it draws to the page, so the next frame can go into the same buffer, and there is only ever one of those (hundreds of megabytes each)
composer.addPass(gradePass);
export const grade = gradePass.uniforms;
grade.held.value = holdPass.target.texture; grade.glow.value = bloom.texture;

// --- Getting ready ---
// To a computer that has never been here every shader is new. It takes its time to build one, though it can build many side by side if they are asked for
// together, and takes it again when something is first drawn with it. So what is needed early goes on these lists, and prepareOpening in
// js/finale/director.js sees to them while the pictures are still on their way
export const early = {
    flat: [bloom.materialHighPassFilter, ...bloom.separableBlurMaterials, bloom.compositeMaterial, holdPass.quad.material],   // shaders for something that fills a whole picture
    meet: [],   // draws each of the others there once
};
export function buildFlat() {
    const sheet = new THREE.Scene(), shape = new THREE.PlaneGeometry(2, 2), was = renderer.getRenderTarget();
    const build = (materials, target) => { sheet.clear(); for (const m of materials) sheet.add(new THREE.Mesh(shape, m)); renderer.setRenderTarget(target); return renderer.compileAsync(sheet, camera); };
    const ready = [build(early.flat, holdPass.target), build([gradePass.material], null)]; renderer.setRenderTarget(was); return Promise.all(ready);
}

// A frame the size of a postage stamp, so the graphics card has met everything before it matters, whichever way the camera happens to look. It takes its
// time over each shader it hasn't met, and nothing else gets done meanwhile, so there are only a FEW of those in one go. Gives back whether there are more.
// `all`: only what it hasn't met, but also what is hidden, because that comes out when you touch something.
// SOME of each thing will do: half a million grains on a postage stamp are drawn on top of each other thousands of times over, and that takes the card longer than a whole frame
const FEW = 3, SOME = 96, met = new WeakSet(), tiny = new THREE.WebGLRenderTarget(16, 16, { type: THREE.HalfFloatType, samples: 4 });
export function small(scene, camera, all = false, few = FEW) {
    const was = renderer.getRenderTarget(), before = [], whole = new Map(); let more = false;
    scene.traverse(o => { before.push([o, o.visible, o.frustumCulled, o.layers.mask]); o.frustumCulled = false; if (all) o.visible = true; });
    scene.traverseVisible(o => {
        const program = o.material && renderer.properties.get(o.material).currentProgram; if (!program) return;
        if (!o.geometry.attributes.position) { o.layers.mask = 0; return; }   // the title's hand, still on its way
        const known = met.has(program), now = !known && few > 0 && program.isReady(); if (now) { few--; met.add(program); }
        if (!known && !now) more = true; if (known ? all : !now) { o.layers.mask = 0; return; }
        const g = o.geometry; if (whole.has(g)) return;
        whole.set(g, [g.drawRange.count, g.instanceCount]); g.drawRange.count = Math.min(g.drawRange.count, SOME); if (g.isInstancedBufferGeometry) g.instanceCount = Math.min(g.instanceCount, SOME);
    });
    renderer.setRenderTarget(tiny); renderer.render(scene, camera); renderer.setRenderTarget(was);
    for (const [o, visible, choosy, mask] of before) { o.visible = visible; o.frustumCulled = choosy; o.layers.mask = mask; }
    for (const [g, [count, copies]] of whole) { g.drawRange.count = count; if (g.isInstancedBufferGeometry) g.instanceCount = copies; }
    return more;
}

// Resolves when the graphics card has done all it was given so far. To ask it something before that holds up the page
export async function caughtUp() {
    const gl = renderer.getContext(), done = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); gl.flush();
    do await new Promise(next => setTimeout(next, 8)); while (gl.clientWaitSync(done, 0, 0) === gl.TIMEOUT_EXPIRED); gl.deleteSync(done);
}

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
// Draw more or fewer pixels for each point of the page (js/main.js decides). Whatever has a picture of its own resizes with the window
export function setSharpness(ratio) { renderer.setPixelRatio(ratio); dispatchEvent(new Event('resize')); }
