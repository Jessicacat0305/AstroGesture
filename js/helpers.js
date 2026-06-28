// helpers.js — small reusable factory functions for textures and glow effects.
// These are pure builders: each takes parameters and returns a Three.js object.

import * as THREE from 'three';

// One shared loader for every texture in the app.
export const textureLoader = new THREE.TextureLoader();

// Reusable radial-gradient glow sprite texture (for sun corona + comet head).
export function makeGlowTexture(inner = '255,230,160', mid = '255,150,40') {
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
    return tex;
}

// Atmospheric rim-glow shell builder (classic Fresnel halo).
export function makeAtmosphere(size, color) {
    return new THREE.Mesh(
        new THREE.SphereGeometry(size * 1.18, 48, 48),
        new THREE.ShaderMaterial({
            uniforms: { glowColor: { value: new THREE.Color(color) } },
            vertexShader: `varying float intensity;
                void main(){ vec3 vNormal = normalize(normalMatrix * normal);
                intensity = pow(0.72 - dot(vNormal, vec3(0.0,0.0,1.0)), 3.5);
                gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
            fragmentShader: `uniform vec3 glowColor; varying float intensity;
                void main(){ gl_FragColor = vec4(glowColor, 1.0) * clamp(intensity, 0.0, 1.0); }`,
            side: THREE.BackSide, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false
        })
    );
}
