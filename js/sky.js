// sky.js — the Milky Way and the catalog stars share the same celestial coordinates.

import * as THREE from 'three';
import { loadColor, clamp } from './helpers.js';
import { catalog } from './sky-data.js';

const OBLIQUITY = 23.44;
const LONGITUDE_AT_X = 185;   // the home camera looks toward the Milky Way's centre
const MAP_LIGHT = 0.105;
const MAP_RADIUS = 14000;
export const STAR_RADIUS = 13000;

const rad = THREE.MathUtils.degToRad;
const toEcliptic = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rad(-LONGITUDE_AT_X))
    .multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), rad(-OBLIQUITY)));

export function skyDirection(ra, dec) {
    const a = rad(ra), d = rad(dec);
    return new THREE.Vector3(Math.cos(a) * Math.cos(d), Math.sin(d), -Math.sin(a) * Math.cos(d)).applyQuaternion(toEcliptic);
}

export const starDirections = catalog.map(([ra, dec]) => skyDirection(ra, dec));

// Approximate B–V colours from blue-white through warm red. Missing B–V is neutral.
const bvColors = [[-0.35, 0xa9c5ff], [0, 0xd0e0ff], [0.33, 0xf1f2ff],
    [0.65, 0xfff1dc], [1.15, 0xffd4aa], [1.60, 0xffb483], [2, 0xff9869]]
    .map(([bv, hex]) => [bv, new THREE.Color(hex)]);
function starColor(bv, out) {
    if (bv === null) return out.set(0xf4f4ff);
    const i = bvColors.findIndex(([end]) => bv <= end);
    if (i <= 0) return out.copy(bvColors[i === 0 ? 0 : bvColors.length - 1][1]);
    const [a, cool] = bvColors[i - 1], [b, warm] = bvColors[i];
    return out.copy(cool).lerp(warm, (bv - a) / (b - a));
}

export function buildSky() {
    const sky = new THREE.Group();
    const sphere = new THREE.SphereGeometry(MAP_RADIUS, 192, 96);
    const uv = sphere.attributes.uv;
    // NASA's map has RA 0 in the middle and increases to the left.
    for (let i = 0; i < uv.count; i++) uv.setX(i, 1 - uv.getX(i));
    const milkyWay = new THREE.Mesh(sphere, new THREE.MeshBasicMaterial({
        map: loadColor('./textures/milky_way_celestial.jpg', true),
        side: THREE.BackSide, color: new THREE.Color().setScalar(MAP_LIGHT), depthWrite: false,
    }));
    milkyWay.quaternion.copy(toEcliptic);
    milkyWay.renderOrder = -10;
    sky.add(milkyWay);

    const pos = new Float32Array(catalog.length * 3), col = new Float32Array(pos.length);
    const size = new Float32Array(catalog.length), glow = new Float32Array(catalog.length);
    const v = new THREE.Vector3(), color = new THREE.Color();
    catalog.forEach(([, , mag, bv], i) => {
        v.copy(starDirections[i]).multiplyScalar(STAR_RADIUS).toArray(pos, i * 3);
        const bright = 10 ** (-0.14 * mag);   // compress apparent flux to fit the display
        starColor(bv, color).multiplyScalar(0.83 * bright ** 1.28).toArray(col, i * 3);
        size[i] = 0.39 + 0.39 * bright;
        glow[i] = clamp((1.6 - mag) / 3) * 0.19;
    });
    // Screen-aligned quads keep the star centres on their exact subpixel positions.
    const geo = new THREE.InstancedBufferGeometry();
    const quad = new THREE.PlaneGeometry(2, 2);
    geo.index = quad.index;
    geo.setAttribute('position', quad.attributes.position);
    geo.setAttribute('centre', new THREE.InstancedBufferAttribute(pos, 3));
    geo.setAttribute('starColor', new THREE.InstancedBufferAttribute(col, 3));
    geo.setAttribute('size', new THREE.InstancedBufferAttribute(size, 1));
    geo.setAttribute('glow', new THREE.InstancedBufferAttribute(glow, 1));
    geo.instanceCount = catalog.length;
    const pixel = new THREE.Vector2();
    const resize = () => pixel.set(2 / innerWidth, 2 / innerHeight);
    addEventListener('resize', resize); resize();
    const stars = new THREE.Mesh(geo, new THREE.ShaderMaterial({
        uniforms: { pixel: { value: pixel } },
        blending: THREE.AdditiveBlending, transparent: true, depthWrite: false,
        vertexShader: `uniform vec2 pixel; attribute float size, glow; attribute vec3 centre, starColor;
            varying vec3 vColor; varying vec2 vOffset; varying float vGlow, vWidth;
            void main() {
                vColor = starColor; vGlow = glow; vWidth = size;
                vOffset = position.xy * (glow > 0. ? 4.5 : 2.);
                gl_Position = projectionMatrix * modelViewMatrix * vec4(centre, 1.);
                gl_Position.xy += vOffset * pixel * gl_Position.w;
            }`,
        fragmentShader: `varying vec3 vColor; varying vec2 vOffset; varying float vGlow, vWidth;
            void main() {
                float r2 = dot(vOffset, vOffset);
                float core = exp(-.5 * r2 / (vWidth * vWidth)) * (1. - smoothstep(1.5, 2., sqrt(r2)));
                float halo = vGlow * exp(-r2 * .23) * (1. - smoothstep(3.4, 4.5, sqrt(r2)));
                gl_FragColor = vec4(vColor * (core + halo), 1.);
            }`,
    }));
    stars.frustumCulled = false;
    sky.add(stars);
    return sky;
}
