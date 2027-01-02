// sky.js — the Milky Way, the catalog stars and the countless fainter ones share the same celestial coordinates.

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

// How star i is drawn: its colour and brightness, and how wide it and its glow are
export function starLook(i) {
    const [, , mag, bv] = catalog[i], bright = 10 ** (-0.14 * mag);   // compress apparent flux to fit the display
    return { color: starColor(bv, new THREE.Color()).multiplyScalar(0.83 * bright ** 1.28), size: 0.39 + 0.39 * bright, glow: clamp((1.6 - mag) / 3) * 0.19 };
}
// Takes stars out of the sky while a constellation has them (js/atlas/figures.js), and puts them back
let painted = null;
export function lend(stars, away) {
    for (const i of stars) if (away) painted.setXYZ(i, 0, 0, 0); else painted.setXYZ(i, ...starLook(i).color);
    painted.needsUpdate = true;
}

// How the picture of the Milky Way is shown: black where nothing is, deep and rich where it glows. The black hole's sky uses it too
export const SKY_LOOK = `
vec3 skyLook(vec3 c){
  float l=dot(c,vec3(.3,.55,.15)); c=max(mix(vec3(l),c,1.4),0.);
  return c*pow(l,.42)*2.1*mix(vec3(.74,.88,1.28),vec3(1.06,1.,.92),smoothstep(.02,.35,l));
}
// The stars too faint for the catalog, thicker where the picture is brighter, so that its glow breaks up into points and its
// dust lanes get sharp edges. The sky is cut into small patches of the same size, each with one star in it at most. As in the
// real sky, for every bright one there are a great many faint ones.
vec3 faint(vec3 d,float rows,float light,float pixel){
  float v=acos(clamp(d.y,-1.,1.))/3.14159265*rows, wide=sin((floor(v)+.5)/rows*3.14159265), cols=max(3.,floor(2.*rows*wide)); vec2 at=vec2(fract(atan(d.z,-d.x)/6.2831853)*cols,v), id=floor(at)+rows;
  vec4 h=fract(id.xyxy*vec4(.1031,.1030,.0973,.1099)); h+=dot(h,h.wzxy+33.33); h=fract((h.xxyz+h.yzzw)*h.zywx);
  vec2 off=(fract(at)-.22-.56*h.xy)*vec2(6.2831853*wide/cols,3.14159265/rows)/pixel;
  return step(fract(h.z*7.),light)*.062*pow(1.02-h.z,-.8)*exp(-dot(off,off)*.9)*mix(vec3(1.2,.86,.58),vec3(.68,.86,1.32),h.w);
}
// The sky in the direction d, as wide as one pixel. fine and soft: the picture there, and a blurred copy of it. Its darkest parts are full of blocks from being compressed, so there the copy is used
vec3 skyAt(vec3 fine,vec3 soft,vec3 d,float pixel){ float light=dot(soft,vec3(.33));
  return skyLook(mix(soft,fine,smoothstep(.015,.09,light)))+(1.+3.*light)*min(1.3,2.2e-7/(pixel*pixel))   // a star is one pixel, so where pixels are big it has to be dimmer
    *(faint(d,1700.,.02+1.8*light,pixel)*.6+faint(d,800.,.04+1.4*light,pixel)*1.2+faint(d,280.,.2+light,pixel)*2.); }`;

// How far your eyes have got used to the dark: 1 = as usual. Everything in the sky is this many times as bright, and the brighter a star is the more it stands out (js/constellations.js)
export const eyes = { value: 1 };

export function buildSky() {
    const sky = new THREE.Group();
    const sphere = new THREE.SphereGeometry(MAP_RADIUS, 192, 96);
    const uv = sphere.attributes.uv;
    // NASA's map has RA 0 in the middle and increases to the left.
    for (let i = 0; i < uv.count; i++) uv.setX(i, 1 - uv.getX(i));
    const milkyWay = new THREE.Mesh(sphere, new THREE.MeshBasicMaterial({
        map: loadColor('./textures/milky_way_celestial.webp', true),
        side: THREE.BackSide, color: new THREE.Color().setScalar(MAP_LIGHT), depthWrite: false,
    }));
    milkyWay.material.onBeforeCompile = shader => {
        shader.uniforms.eyes = eyes;
        shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vSky;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvSky = position;');
        shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vSky; uniform float eyes;${SKY_LOOK}`).replace('#include <map_fragment>', 'vec3 d = normalize(vSky); diffuseColor.rgb *= mix(1., eyes, .75) * skyAt(texture2D(map, vMapUv).rgb, texture2D(map, vMapUv, 2.2).rgb, d, length(fwidth(d)) * .75);');
    };
    milkyWay.quaternion.copy(toEcliptic);
    milkyWay.renderOrder = -10;
    sky.add(milkyWay);

    const pos = new Float32Array(catalog.length * 3), col = new Float32Array(pos.length);
    const size = new Float32Array(catalog.length), glow = new Float32Array(catalog.length);
    const v = new THREE.Vector3();
    catalog.forEach((_, i) => {
        const star = starLook(i);
        v.copy(starDirections[i]).multiplyScalar(STAR_RADIUS).toArray(pos, i * 3);
        star.color.toArray(col, i * 3); size[i] = star.size; glow[i] = star.glow;
    });
    // Screen-aligned quads keep the star centres on their exact subpixel positions.
    const geo = new THREE.InstancedBufferGeometry();
    const quad = new THREE.PlaneGeometry(2, 2);
    geo.index = quad.index;
    geo.setAttribute('position', quad.attributes.position);
    geo.setAttribute('centre', new THREE.InstancedBufferAttribute(pos, 3));
    geo.setAttribute('starColor', painted = new THREE.InstancedBufferAttribute(col, 3));
    geo.setAttribute('size', new THREE.InstancedBufferAttribute(size, 1));
    geo.setAttribute('glow', new THREE.InstancedBufferAttribute(glow, 1));
    geo.instanceCount = catalog.length;
    const pixel = new THREE.Vector2();
    const resize = () => pixel.set(2 / innerWidth, 2 / innerHeight);
    addEventListener('resize', resize); resize();
    const stars = new THREE.Mesh(geo, new THREE.ShaderMaterial({
        uniforms: { pixel: { value: pixel }, eyes },
        blending: THREE.AdditiveBlending, transparent: true, depthWrite: false,
        vertexShader: `uniform vec2 pixel; uniform float eyes; attribute float size, glow; attribute vec3 centre, starColor;
            varying vec3 vColor; varying vec2 vOffset; varying float vGlow, vWidth, vGrown;
            void main() {
                float b = size / .39 - 1.; vColor = starColor * pow(eyes, 1. / (1. + b)); vGlow = glow; vWidth = size;   // b: how bright a star is. The faint ones gain the most light, the bright ones size, and so they keep their colour
                vOffset = position.xy * (glow > 0. ? 4.5 : 2.);
                gl_Position = projectionMatrix * modelViewMatrix * vec4(centre, 1.);
                vGrown = 1. + (eyes - 1.) * 3.4 * b / (1. + .9 * b); gl_Position.xy += vOffset * vGrown * pixel * gl_Position.w;
            }`,
        fragmentShader: `varying vec3 vColor; varying vec2 vOffset; varying float vGlow, vWidth, vGrown;
            void main() {
                float r2 = dot(vOffset, vOffset);
                float core = exp(-.5 * r2 / (vWidth * vWidth)) * (1. - smoothstep(1.5, 2., sqrt(r2)));
                float halo = vGlow * exp(-r2 * .23 * sqrt(vGrown)) * (1. - smoothstep(3.4, 4.5, sqrt(r2)));
                gl_FragColor = vec4(vColor * (core + halo), 1.);
            }`,
    }));
    stars.frustumCulled = false;
    sky.add(stars);
    return sky;
}
