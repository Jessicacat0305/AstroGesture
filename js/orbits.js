// orbits.js — the paths the planets follow, and the fine lines of light that show them.

import * as THREE from 'three';
import { renderer } from './scene.js';
import { additive, shared, solarSystem } from './space.js';
import { clamp, reducedMotion } from './helpers.js';
import { RIPPLE } from './shaders.js';

const WAKE = 0.42;            // how much of its orbit a planet's fading wake covers
const POINTS = 512, SPARKS = 170;
const RUN_SECONDS = 0.4;      // point at a world, and this is how long its light takes to the far side
const Y = new THREE.Vector3(0, 1, 0), X = new THREE.Vector3(1, 0, 0), rad = THREE.MathUtils.degToRad;

// Lines and grains are a fixed number of pixels wide: the height of the window in points, and how many pixels to a point
export const pixels = { value: new THREE.Vector2() };
const measure = () => pixels.value.set(innerHeight, renderer.getPixelRatio());
addEventListener('resize', measure); measure();
// How big one point of the screen is in space, at this distance in front of the camera
export const PIXELS = `uniform vec2 pixels; float point(float far){ return 2.*far/(projectionMatrix[1][1]*pixels.x); }`;

// The shape of a planet's orbit, from the real numbers in bodies.js
export const orbitOf = ({ dist, e, inc, node, peri }) => ({ a: dist, e, b: dist * Math.sqrt(1 - e ** 2),
    q: new THREE.Quaternion().setFromAxisAngle(Y, rad(node)).multiply(new THREE.Quaternion().setFromAxisAngle(X, rad(inc))).multiply(new THREE.Quaternion().setFromAxisAngle(Y, rad(peri))) });

// Where a planet is on its ellipse. M is how far round it is in time; solving Kepler's equation turns that into
// a place, so planets speed up near the Sun and slow down far from it, like the real ones.
export function onOrbit(o, M, out = new THREE.Vector3()) {
    let E = M; for (let k = 0; k < 5; k++) E -= (E - o.e * Math.sin(E) - M) / (1 - o.e * Math.cos(E));
    return out.set(o.a * (Math.cos(E) - o.e), 0, -o.b * Math.sin(E)).applyQuaternion(o.q);
}

// A ribbon that always faces you. Its width grows with distance, so on screen it never changes
const LINE_V = `attribute vec3 along; attribute vec2 at; varying vec3 vWP; varying float vM, vAcross, vFar; ${PIXELS} ${RIPPLE}
void main(){ vec3 p=position; p.y+=ripple(p); vWP=(modelMatrix*vec4(p,1.)).xyz; vM=at.x; vAcross=at.y*2.5;
  vec3 v=(modelViewMatrix*vec4(p,1.)).xyz, t=normalize(mat3(modelViewMatrix)*along), side=cross(t,normalize(v)); float flat_=length(side);
  vFar=mix(.3,1.,smoothstep(0.,.45,flat_))*mix(.42,1.,smoothstep(5200.,1300.,-v.z));   // fainter where it is far away or runs straight at you
  gl_Position=projectionMatrix*vec4(v+side/max(flat_,1e-4)*vAcross*point(-v.z),1.); }`;
// Brightest just behind the planet, fading to nothing. 'full' adds the whole orbit, and 'run' is the light that carries it round: 0 at the planet, 1 on the far side
const LINE_F = `uniform float head, trail, full, run, base; uniform vec3 color; uniform vec2 pixels; varying vec3 vWP; varying float vM, vAcross, vFar;
void main(){ float behind=fract(head-vM), d=1.-abs(behind*2.-1.), ahead=run-d, reached=smoothstep(0.,.012,ahead);
  float wake=max(1.-behind/${WAKE},0.); wake*=wake*wake*.62+wake*wake*wake*wake*.5;
  float ring=mix(base,full,reached), light=reached*exp(-max(ahead,0.)*13.)*step(run,1.9);
  float wide=.625*mix(.75,1.,vFar)+light*.5, line=clamp((wide-abs(vAcross))*pixels.y+.5,0.,1.);
  vec3 c=color*(wake*trail+ring*.36+.035*trail)*vFar+mix(color,vec3(1.,.93,.84),.6)*light*2.1;
  gl_FragColor=vec4(c*line*smoothstep(.008,.018,d),1.); }`;   // it starts at the planet's edge, not in its middle

// Sparks the planet leaves behind it: each has its own place along the path, lights as the planet passes, and drifts off it as it dies
const SPARK_V = `attribute vec4 seed; uniform float head, trail, time; varying vec3 vWP; varying float vLit; ${PIXELS} ${RIPPLE}
void main(){ float age=fract(head-seed.x)/${WAKE}; vec3 p=position+(vec3(seed.y,seed.z,fract(seed.y*7.3+.5))-.5)*vec3(26.,16.,26.)*(.12+age); p.y+=ripple(p);
  vWP=(modelMatrix*vec4(p,1.)).xyz; vec4 v=modelViewMatrix*vec4(p,1.); float k=max(1.-age,0.);
  vLit=trail*k*k*smoothstep(0.,.02,age)*(.25+1.5*seed.w*seed.w*seed.w)*(.7+.3*sin(time*(.8+seed.y*1.7)+seed.z*40.))*smoothstep(6000.,1200.,-v.z);
  gl_Position=vLit>.004?projectionMatrix*v:vec4(2.,2.,2.,1.); gl_PointSize=(1.7+1.5*seed.w*seed.w)*pixels.y; }`;
const SPARK_F = `uniform vec3 color; varying vec3 vWP; varying float vLit;
void main(){ vec2 q=gl_PointCoord*2.-1.; gl_FragColor=vec4(mix(color,vec3(1.,.96,.9),.45)*vLit*max(1.-dot(q,q),0.),1.); }`;

// A planet's line. `look` is what moves it: head = where the planet is (0..1 round), trail = how much of the fading wake
// shows, full = how much of the whole orbit. The film fades these itself
export function orbitLine(orbit, color) {
    // Points spaced evenly in time, each knowing how far round it is, so the wake can fade behind the planet
    const n = POINTS + 1, pos = new Float32Array(n * 6), along = new Float32Array(n * 6), at = new Float32Array(n * 4), index = [], p = new THREE.Vector3(), q = new THREE.Vector3();
    for (let s = 0; s < n; s++) {
        const M = s / POINTS * Math.PI * 2; onOrbit(orbit, M, p); onOrbit(orbit, M + 1e-3, q).sub(p).normalize();
        for (const side of [0, 1]) { const i = s * 2 + side; p.toArray(pos, i * 3); q.toArray(along, i * 3); at.set([s / POINTS, side * 2 - 1], i * 2); }
        if (s < POINTS) index.push(s * 2, s * 2 + 1, s * 2 + 2, s * 2 + 2, s * 2 + 1, s * 2 + 3);
    }
    const geo = new THREE.BufferGeometry(); geo.setIndex(index);
    for (const [name, list, size] of [['position', pos, 3], ['along', along, 3], ['at', at, 2]]) geo.setAttribute(name, new THREE.BufferAttribute(list, size));
    const look = { jolt: shared.jolt, time: shared.time, pixels, head: { value: 0 }, trail: { value: 0 }, full: { value: 0 }, run: { value: 2 }, base: { value: 0 },
        color: { value: new THREE.Color(color).lerp(new THREE.Color(0xf5efe6), 0.12) } };
    const path = new THREE.Mesh(geo, new THREE.ShaderMaterial({ ...additive, side: THREE.DoubleSide, uniforms: look, vertexShader: LINE_V, fragmentShader: LINE_F }));

    const spots = [], seed = new Float32Array(SPARKS * 4);
    for (let s = 0; s < SPARKS; s++) { const m = (s + Math.random()) / SPARKS; spots.push(onOrbit(orbit, m * Math.PI * 2)); seed.set([m, Math.random(), Math.random(), Math.random()], s * 4); }
    const dots = new THREE.BufferGeometry().setFromPoints(spots); dots.setAttribute('seed', new THREE.BufferAttribute(seed, 4));
    const sparks = new THREE.Points(dots, new THREE.ShaderMaterial({ ...additive, uniforms: look, vertexShader: SPARK_V, fragmentShader: SPARK_F }));
    path.frustumCulled = sparks.frustumCulled = false; path.add(sparks); solarSystem.add(path);

    // `full` leaps up when you point at the world: that sends the light round, and the ring behind it is lit. What was
    // still glowing from the last time stays until the light has passed. A slow rise, as you zoom out, just fades in,
    // and so does everything on the title (js/title.js), where the path is `quiet`
    let then = 0, was = 0, armed = true;
    path.onBeforeRender = () => {
        const dt = clamp(shared.time.value - then, 0, .05), { full, run, base } = look; then = shared.time.value; if (!dt) return;
        const rate = (full.value - was) / dt;
        if (armed && rate > 1 && !reducedMotion && !path.userData.quiet) { base.value = was; run.value = 0; armed = false; } else if (rate < -.05) armed = true;
        run.value = Math.min(run.value + dt / RUN_SECONDS, 2); base.value = Math.min(base.value, full.value); was = full.value;
    };
    return { path, look };
}
