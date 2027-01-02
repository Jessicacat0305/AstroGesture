// fabric.js — space itself: a faint grid of light that dips round every world and gives under your hand.
//
// It lies in the plane the worlds go round in, and stays in the dark until you point at a world: then a patch of it shows, and a pinch
// sends a ring running out through it. All of it shows only while you squeeze the Sun. As soon as you look round or reach for the stars
// it is gone, so that it never comes between you and them.

import * as THREE from 'three';
import { camera } from './scene.js';
import { state } from './state.js';
import { additive, shared, solarSystem } from './space.js';
import { worlds } from './bodies.js';
import { isFlying } from './camera.js';
import { holdingSun, onControls, pointer } from './interaction.js';
import { surfaceMode } from './surface.js';
import { clamp, damp, reducedMotion, spring } from './helpers.js';
import { RIPPLE } from './shaders.js';
import { pixels } from './orbits.js';

const HALF = 3300, CELLS = 360, SPACE = 75;   // how far it reaches from the Sun, how finely it bends, and how far apart its lines are
const RINGS = 3, RING_SPEED = 1700, RING_LIFE = 2.2;
const PATCH = .20, WHOLE = 5200;              // how far round your hand it shows: pointing (as a share of how far off that is), and squeezing the Sun
const { smoothstep } = THREE.MathUtils;

const look = {
    jolt: shared.jolt, pixels, crush: shared.crush, wells: { value: Array.from({ length: worlds.length }, () => new THREE.Vector4()) },   // where each world is, how wide its dip is and how deep
    at: { value: new THREE.Vector4(0, 0, 200, 0) },        // your hand: where on the grid, how wide it presses and how deep
    show: { value: new THREE.Vector3(0, 400, 0) },         // how strongly it shows, how far round your hand, and how much of that is the Sun being squeezed
    rings: { value: Array.from({ length: RINGS }, () => new THREE.Vector4()) },   // where each began, how far out it is and how strong
};
const V = `uniform vec4 wells[${worlds.length}], at, rings[${RINGS}]; varying vec2 vP; varying vec3 vWP; varying float vCrest; ${RIPPLE}
void main(){ vec2 p=position.xz; float y=-6.; vCrest=0.;
  for(int i=0;i<${worlds.length};i++){ vec2 o=p-wells[i].xy; y-=wells[i].w/pow(1.+dot(o,o)/(wells[i].z*wells[i].z),1.25); }
  vec2 h=p-at.xy; y-=at.w*exp(-dot(h,h)/(at.z*at.z));
  for(int i=0;i<${RINGS};i++){ float x=distance(p,rings[i].xy)-rings[i].z, w=rings[i].w, c=exp(-x*x/5200.)*w; vCrest+=c; y+=(c-.45*exp(-(x+105.)*(x+105.)/7000.)*w)*52./(1.+rings[i].z*.0009); }
  y+=ripple(vec3(p.x,0.,p.y)); vP=p; vec4 v=modelMatrix*vec4(p.x,y,p.y,1.); vWP=v.xyz; gl_Position=projectionMatrix*viewMatrix*v; }`;
const F = `uniform vec4 at; uniform vec3 show; uniform vec2 pixels; varying vec2 vP; varying vec3 vWP; varying float vCrest;
// Hairlines one point wide. Where they would come closer together than a few pixels they fade out first
float lines(vec2 g, float wide){ vec2 w=vec2(length(vec2(dFdx(g.x),dFdy(g.x))),length(vec2(dFdx(g.y),dFdy(g.y)))), d=abs(fract(g-.5)-.5)/max(w,1e-6), l=clamp(wide*pixels.y*.5+.5-d,0.,1.)*(1.-smoothstep(.05,.22,w)); return max(l.x,l.y); }
void main(){ float d=distance(vP,at.xy), near=exp(-d*d/(show.y*show.y)), warm=exp(-d*d/(at.z*at.z*2.6)), out_=1.-smoothstep(1500.,${HALF}.,length(vP));
  float a=lines(vP/${SPACE}.,1.), b=lines(vP/${SPACE / 5}.,.75)*warm*.32, k=show.x*near*(1.+.9*warm)+vCrest*.5;
  vec3 c=mix(vec3(.96,.93,.88),vec3(1.,.50,.17),clamp(warm*.95+vCrest*.8,0.,1.)); gl_FragColor=vec4(c*max(a,b)*k*out_,1.); }`;

// Finer towards the middle, where the dips are close together
const sheet = new THREE.PlaneGeometry(2, 2, CELLS, CELLS); {
    const p = sheet.attributes.position, far = u => (u * .42 + u ** 3 * .58) * HALF; for (let i = 0; i < p.count; i++) p.setXYZ(i, far(p.getX(i)), 0, far(p.getY(i)));
    sheet.deleteAttribute('uv'); sheet.deleteAttribute('normal');
}
const fabric = new THREE.Mesh(sheet, new THREE.ShaderMaterial({ ...additive, side: THREE.DoubleSide, uniforms: look, vertexShader: V, fragmentShader: F }));
fabric.frustumCulled = false; solarSystem.add(fabric);

const px = spring(0), pz = spring(0), wide = spring(300), depth = spring(0), ray = new THREE.Vector3(), rings = [];
let patch = 300, shown = 0, held = 0, was = false, met = false;

// Every frame, after the hand. `free` is false while the film plays: then nothing of this may show
export function updateFabric(dt, time, free) {
    const home = free && state.started && state.orbits && !state.targetPlanet && !state.figure && !isFlying() && !surfaceMode() && !state.sheet, pointing = home && pointer.visible && !onControls() && pointer.over?.type === 'planet' && !pointer.dragging;
    // Where you point, on the plane. Above the horizon there is no such place, so it stays at the far side
    ray.set(pointer.x, pointer.y, .5).unproject(camera).sub(camera.position).normalize(); const far = camera.position.length(), t = -camera.position.y / ray.y, hit = t > 0 && t < far * 2.2;
    const press = pointing && pointer.pressed, whole = press && holdingSun() ? 1 : 0;
    if (hit && pointing) {
        const x = camera.position.x + ray.x * t, z = camera.position.z + ray.z * t; if (shown < .004) { px.set(x); pz.set(z); }
        look.at.value.x = px.to(x, .22, dt); look.at.value.y = pz.to(z, .22, dt); patch = wide.to(t * PATCH, .5, dt); look.at.value.z = clamp(t * .11, 60, 330);
    }
    held = damp(held, whole, whole ? 3.2 : 2.2, dt); shown = damp(shown, pointing && (hit || press) ? 1 : 0, pointing || pointer.dragging ? 6 : free ? 3 : 30, dt);
    const strength = shown * (1 - smoothstep(shared.crush.value, .45, .95));
    look.at.value.w = depth.to(press ? look.at.value.z * .42 : 0, .5, dt) * (reducedMotion ? 0 : 1);
    look.show.value.set(strength * (.065 + .02 * held), patch * (1 - held) + WHOLE * held ** 2, held);
    if (press && !was && hit && !reducedMotion) { rings.unshift({ x: look.at.value.x, z: look.at.value.y, age: 0 }); rings.length = Math.min(rings.length, RINGS); }
    was = press;
    for (const r of rings) r.age += dt; while (rings.length && (rings.at(-1).age > RING_LIFE)) rings.pop();
    look.rings.value.forEach((to, i) => { const r = rings[i]; if (r) to.set(r.x, r.z, r.age * RING_SPEED, smoothstep(r.age, 0, .12) * (1 - smoothstep(r.age, .5, RING_LIFE)) * strength); else to.w = 0; });
    worlds.forEach((w, i) => { const p = w.star ? null : w.tilt.position, s = w.star ? w.size : w.mesh.userData.size; look.wells.value[i].set(p?.x ?? 0, p?.z ?? 0, w.star ? 190 : s * 1.9, w.star ? 300 * (1 + 1.2 * clamp(shared.crush.value)) : s * 2.1); });
    fabric.visible = free && strength > .003;
    if (!met) fabric.visible = met = true;   // drawn once as nothing, so the graphics card has met it before you point
}
