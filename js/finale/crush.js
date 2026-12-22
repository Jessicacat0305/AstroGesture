// crush.js — the Sun giving way in your hand, and what that does to everything round it.

import * as THREE from 'three';
import { corona, planets, shared, solarSystem, sun } from '../bodies.js';
import { camera } from '../scene.js';
import { CORONA_SPREAD } from '../sun.js';
import { NOISE } from '../shaders.js';
import { clamp, mix, reducedMotion } from '../helpers.js';
import { GIVES } from './timeline.js';
import { random } from './kit.js';

const HELD = 0.24;            // how big it still is when you can't squeeze it any further
const TREMBLE = 0.05;         // how hard the planets shake, as a share of their size
const GRAINS = 2600;          // in the stream pulled off each planet
const LAST_ORBIT = 14;        // how close to the middle everything ends up

// It doesn't shrink evenly. It holds, then gives a little too far and springs back, faster and faster
const settle = x => (x <= 0 ? 0 : 1 - Math.exp(-x / .02) * Math.cos(x / .011));
const shrunk = c => reducedMotion ? c : .14 * c + .86 * GIVES.reduce((n, g) => n + settle(c - g), 0) / GIVES.length;

// 0 is the Sun as it is, 1 is as small as you can squeeze it by hand, and 2 is gone. The film takes it from 1 to 2.
// `swell` makes it a little bigger or smaller, for when it springs back
export function setCrush(c, swell = 0) {
    shared.crush.value = c;
    const size = Math.max(1e-3, mix(1, HELD, clamp(shrunk(clamp(c)))) * (1 - clamp(c - 1)) ** 2 * (1 + swell));
    sun.mesh.scale.setScalar(size); corona.scale.setScalar(size * mix(1, CORONA_SPREAD, clamp(c)));
    sun.mesh.visible = corona.visible = c < 2;
}

// --- Dragged in: rocks out of the belt, a stream off every planet, and light bursting out between your fingers ---
// 0 is nothing, 1 is as far as squeezing by hand takes it, and by 1.5 everything has gone in.
export function setPull(p) {
    shared.pull.value = p;
    streams.visible = shafts.visible = p > 0;
    if (p > 0) { shafts.quaternion.copy(camera.quaternion); planets.forEach((w, i) => at[i].copy(w.tilt.position)); }
}

const glow = { blending: THREE.AdditiveBlending, transparent: true, depthWrite: false };
const shafts = new THREE.Mesh(new THREE.PlaneGeometry(4400, 4400), new THREE.ShaderMaterial({ ...glow, uniforms: shared,
    vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
    fragmentShader: `uniform float boil, pull, crush; uniform vec2 jolt; varying vec2 vUv; ${NOISE}
        void main(){ vec2 p=(vUv-.5)*2.; float r=length(p); if(r>1.) discard; vec2 a=p/max(r,1e-4);
          float k=clamp(pull,0.,1.), kick=jolt.x*exp(-jolt.y*4.5), gap=vn(vec3(a*3.3,boil*.008))*.6+vn(vec3(a*10.,4.+boil*.014))*.28+vn(vec3(a*37.,9.+boil*.02))*.12;
          float open=smoothstep(mix(.7,.5,k)-kick*.07,.8,gap), reach=exp(-r*mix(11.,5.2,k))*smoothstep(1.,.3,r);
          vec3 tint=mix(mix(vec3(1.9,.8,.22),vec3(.8,1.2,2.4),smoothstep(.3,.9,crush)),vec3(1.7,.5,.09),smoothstep(0.,.26,r));   // blue-white at the source, ember far out
          gl_FragColor=vec4(tint*open*open*open*reach*(k*2.2+kick*1.6)*(1.-smoothstep(1.,1.35,pull)),1.); }` }));
shafts.renderOrder = -5; solarSystem.add(shafts);

const at = planets.map(() => new THREE.Vector3());
const streams = (() => {
    const rnd = random(11), n = planets.length * GRAINS, world = new Float32Array(n * 2), end = new Float32Array(n * 2), seed = new Float32Array(n * 8);
    for (let i = 0; i < n; i++) {
        const s = [rnd(), rnd(), rnd(), rnd()];
        for (const e of [0, 1]) { world[i * 2 + e] = i % planets.length; end[i * 2 + e] = e; seed.set(s, (i * 2 + e) * 4); }   // each grain is a short line, from where it was to where it is
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 6), 3));
    geo.setAttribute('world', new THREE.BufferAttribute(world, 1)); geo.setAttribute('end', new THREE.BufferAttribute(end, 1)); geo.setAttribute('seed', new THREE.BufferAttribute(seed, 4));
    const lines = new THREE.LineSegments(geo, new THREE.ShaderMaterial({ ...glow,
        uniforms: { ...shared, at: { value: at }, wide: { value: planets.map(p => p.mesh.userData.size) }, tint: { value: planets.map(p => new THREE.Color(p.mesh.userData.glow ?? 0xb9a48c).lerp(new THREE.Color(0xffc890), .25)) } },
        vertexShader: `attribute float world, end; attribute vec4 seed; uniform vec3 at[8], tint[8]; uniform float wide[8], boil, pull; varying vec3 vC;
            // s runs from 0 at the planet's face to 1 in the Sun, round and round and faster and faster
            vec3 fall(float s, vec3 from, float size){
              float R=length(from.xz), e=s*s*(.25+.75*s), r=mix(R,${LAST_ORBIT.toFixed(1)},e), turn=.95*log(R/r), c=cos(turn), z=sin(turn);
              vec3 p=vec3(from.x*c+from.z*z,from.y,from.z*c-from.x*z)*(r/R);
              return p+(seed.yzw-.5)*size*2.*mix(1.,.16,smoothstep(0.,.45,s)); }
            void main(){ int i=int(world+.5); vec3 from=at[i]; float size=wide[i];
              float s=fract(seed.x*7.+boil*.05*(.6+.8*seed.y)), reach=pull*1.35-.1-world*.02;
              float here=smoothstep(reach,reach-.12,s)*step(s,reach)*smoothstep(0.,.1,s);
              vec3 p=fall(min(1.,s+end*(.006+.02*s)),from,size); float r=length(p);
              vec3 c=mix(tint[i],vec3(1.7,.75,.22),smoothstep(700.,260.,r)); c=mix(c,vec3(.9,1.25,2.2),smoothstep(300.,60.,r));
              vC=c*here*(.16+.5*seed.z*seed.z)*mix(.10,1.,smoothstep(20.,420.,r))*(1.-smoothstep(1.2,1.5,pull));   // eight streams end in one place: thinner there, or it all burns out
              gl_Position=here>0.?projectionMatrix*modelViewMatrix*vec4(p,1.):vec4(2.,2.,2.,1.); }`,
        fragmentShader: `varying vec3 vC; void main(){ gl_FragColor=vec4(vC,1.); }` }));
    lines.frustumCulled = false; solarSystem.add(lines);
    return lines;
})();
// Both are drawn once, as nothing, in the app's first frame. That way the graphics card has met them before you squeeze
for (const o of [shafts, streams]) o.onAfterRender = () => { if (!shared.pull.value) o.visible = false; };

// Each time it gives way a wave runs out through the orbits (RIPPLE in shaders.js). This is the same wave, so the planets ride it too
function ripple(p) {
    const { x: hard, y: ago } = shared.jolt.value, r = Math.hypot(p.x, p.z), late = ago - r / 3400;
    return hard > 0 && late > 0 ? r * .03 * hard * clamp(late / .05) * Math.exp(-late * 3.4) * Math.sin(Math.atan2(p.z, p.x) * 3 + late * 24) : 0;
}
// The planets shiver. updateBodies puts them back in place every frame, so this only ever adds to that
export function shiver(c, time) {
    planets.forEach((w, i) => {
        const p = w.tilt.position, k = c * c * w.mesh.userData.size * TREMBLE, lift = ripple(p);
        p.x += Math.sin(time * 47 + i * 5) * k; p.y += Math.sin(time * 53 + i * 9) * k + lift; p.z += Math.sin(time * 41 + i * 13) * k;
    });
}
