// glint.js — the light that runs through a constellation's lines, from its middle outwards, as its stars fall back into line.

import * as THREE from 'three';
import { camera, composer, renderer, scene } from '../scene.js';
import { figures as drawn } from '../sky-data.js';
import { reducedMotion } from '../helpers.js';
import { starsNow } from './figures.js';

const SECONDS = .9, MOST = 64, PX = 1.5;
const ends = ['a', 'b'].map(() => new THREE.InstancedBufferAttribute(new Float32Array(MOST * 4), 4).setUsage(THREE.DynamicDrawUsage)), geo = new THREE.InstancedBufferGeometry();
geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, -1, 0, 1, -1, 0, 1, 1, 0, 0, 1, 0]), 3)); geo.setIndex([0, 1, 2, 0, 2, 3]); geo.setAttribute('a', ends[0]); geo.setAttribute('b', ends[1]);
const look = { size: { value: new THREE.Vector2(1, 1) }, front: { value: 0 }, power: { value: 0 } };
const mesh = new THREE.Mesh(geo, new THREE.ShaderMaterial({ uniforms: look, transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    // xyz: where a line starts and ends. w: how far that is from the middle, from 0 to 1
    vertexShader: `uniform vec2 size; attribute vec4 a, b; varying float out_, off;
void main(){ vec4 p=projectionMatrix*viewMatrix*vec4(a.xyz,1.), q=projectionMatrix*viewMatrix*vec4(b.xyz,1.); vec2 along=normalize((q.xy/q.w-p.xy/p.w)*size+1e-4);
 gl_Position=mix(p,q,position.x); gl_Position.xy+=vec2(-along.y,along.x)*position.y*3./size*2.*gl_Position.w; out_=mix(a.w,b.w,position.x); off=position.y*3.; }`,
    fragmentShader: `uniform float front, power; varying float out_, off;
void main(){ float d=front-out_, k=d<0.?exp(-d*d*700.):exp(-d*7.); gl_FragColor=vec4(vec3(1.,.8,.55)*k*power*exp(-off*off/${(PX * PX / 2).toFixed(2)}),1.); }` }));
mesh.frustumCulled = false; mesh.visible = false; mesh.renderOrder = 9;

let id = null, age = 0, paths = [], middle = new THREE.Vector3();
export async function warmGlint() {
    const was = renderer.getRenderTarget(); renderer.setRenderTarget(composer.readBuffer); const ready = renderer.compileAsync(mesh, camera, scene); renderer.setRenderTarget(was); await ready; scene.add(mesh);
}
export function glint(which) { if (reducedMotion || !mesh.parent) return; id = which; age = 1e-6; paths = drawn.find(f => f[0] === id)[3]; }
export function updateGlint(dt, present) {
    mesh.visible = false; if (!age) return; age += dt; if (age > SECONDS || present !== id) { age = 0; return; }
    const stars = new Map(starsNow(id).map(s => [s.star, s.place])); if (!stars.size) return;
    middle.set(0, 0, 0); for (const p of stars.values()) middle.addScaledVector(p, 1 / stars.size); let far = 0, n = 0; for (const p of stars.values()) far = Math.max(far, p.distanceTo(middle));
    for (const path of paths) for (let i = 1; i < path.length && n < MOST; i++) { const p = stars.get(path[i - 1]), q = stars.get(path[i]); if (!p || !q) continue; ends[0].setXYZW(n, p.x, p.y, p.z, p.distanceTo(middle) / far); ends[1].setXYZW(n++, q.x, q.y, q.z, q.distanceTo(middle) / far); }
    geo.instanceCount = n; for (const e of ends) e.needsUpdate = true;
    const t = age / SECONDS; look.size.value.set(innerWidth, innerHeight); look.front.value = 1.25 * (1 - (1 - t) ** 2); look.power.value = 2.6 * (1 - t) ** .6 * Math.min(1, t * 12); mesh.visible = true;
}
