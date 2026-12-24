// moon.js — the Moon, beside Earth: real mountains and seas of lava, a hard edge to its night, and Earth's own light on the
// dark side of it.
//
// Point at it and a thread of green light leaves Earth, touches the mirror Apollo 15 left there, and comes back. People really have
// done this, from the five places below, and it really does take 1.28 seconds each way.

import * as THREE from 'three';
import { camera } from '../scene.js';
import { additive } from '../space.js';
import { damp, loadColor } from '../helpers.js';
import { ball, offGlobe, touching } from './kit.js';

const SPEED = .1, SIZE = .27, FAR = 2.8;        // the last two in radii of Earth
const AWAY = 1.2822, REST = .7;                 // how long light takes to get there, and the wait before the next one, in seconds
const UP = new THREE.Vector3(0, 1, 0), q = new THREE.Quaternion(), dir = new THREE.Vector3(), a = new THREE.Vector3();

// A place on a globe, as a direction from its middle
const place = (lat, lon) => { const f = THREE.MathUtils.degToRad(lat), l = THREE.MathUtils.degToRad(lon); return new THREE.Vector3(Math.cos(f) * Math.cos(l), Math.sin(f), -Math.cos(f) * Math.sin(l)); };
const MIRROR = place(26.13, 3.63), LASERS = [place(32.78, -105.82), place(43.75, 6.92), place(25.03, 102.80), place(20.71, -156.26), place(-35.64, 148.95)];   // New Mexico, Grasse, Kunming, Hawaii, Orroral

const data = url => { const t = loadColor(url, true); t.colorSpace = THREE.NoColorSpace; t.format = THREE.RedFormat; return t; };

const look = {
    uniforms: { map: { value: loadColor('./textures/moon.webp', true) }, relief: { value: data('./textures/moon_relief.webp') } },
    fragment: `uniform sampler2D map, relief; uniform vec3 home;
vec3 world(vec3 p, vec3 N, vec3 L, vec3 V){
  albedo=pow(max(mapAt(map,p).rgb,1e-4),vec3(1.25))*1.15; float w=max(.0022,length(fwidth(p))*.8); vec3 e=normalize(vec3(p.z,0.,-p.x)+1e-6), u=cross(p,e);
  vec3 s=vec3(mapAt(relief,p+e*w).r-mapAt(relief,p-e*w).r,mapAt(relief,p+u*w).r-mapAt(relief,p-u*w).r,0.)/(2.*w);
  vec3 n=normalize(N-globe*(e*s.x+u*s.y)*.055); float i=max(dot(n,L),0.), d=dot(N,L);
  float lit=i/(i+max(dot(N,V),0.)*.6+.12)*smoothstep(-.035,.03,d);   // dust sends light back the way it came, so a full Moon is as bright at its edge as in the middle
  return albedo*(lit*vec3(2.1,2.04,1.95)+max(dot(n,normalize(home-vWP)),0.)*vec3(.010,.017,.026)); }`,
};

// A line one and a half pixels wide between two places, however far away
const BEAM_V = `uniform vec3 from, to; uniform float tall; varying float along, side; varying vec3 vWP;
void main(){ along=position.x; side=position.y*2.; vWP=mix(from,to,along); vec4 p=projectionMatrix*viewMatrix*vec4(from,1.), q=projectionMatrix*viewMatrix*vec4(to,1.), c=mix(p,q,along);
  float wide=projectionMatrix[1][1]/projectionMatrix[0][0]; vec2 d=(q.xy/q.w-p.xy/p.w)*vec2(wide,1.); d/=max(length(d),1e-6); c.xy+=vec2(-d.y/wide,d.x)*side*c.w*6./tall; gl_Position=c; }`;
// head: how far the light has got, 0 at Earth, 1 at the Moon, 2 back again
const BEAM_F = `uniform float head, gain; varying float along, side; varying vec3 vWP;
void main(){ float s=abs(side)*3., line=exp(-s*s*5.), x=head<1.?head-along:along-(2.-head), k=exp(-max(x,0.)*7.)*step(0.,x), tip=exp(-x*x*9000.);
  float end=head<1.?0.:exp(-(head-1.)*9.), back=head<2.?0.:exp(-(head-2.)*9.), a=(1.-along)*90., b=along*90., hit=exp(-a*a)*end+exp(-b*b)*back;
  vec3 c=vec3(.16,1.,.34)*line*(.10+k*.9)+vec3(.7,1.5,.9)*(tip*1.4*step(head,2.)*exp(-s*s*2.)+hit*2.2*exp(-s*s*.7));
  gl_FragColor=vec4(c*gain,1.); }`;

export function buildMoon(w) {
    const home = { value: new THREE.Vector3() }, { mesh, uniforms } = ball({ ...look, uniforms: { ...look.uniforms, home } }, w.data.size * SIZE);
    w.moonOrbit = new THREE.Object3D(); w.tilt.add(w.moonOrbit); w.moonOrbit.add(mesh); mesh.position.x = w.data.size * FAR; mesh.rotation.y = Math.PI;   // it always shows us the same face
    home.value = w.uniforms.center.value;
    const shape = new THREE.PlaneGeometry(1, 1).translate(.5, 0, 0), thread = { from: { value: new THREE.Vector3() }, to: { value: new THREE.Vector3() }, tall: { value: 1 }, head: { value: 0 }, gain: { value: 0 } };
    const beam = new THREE.Mesh(shape, new THREE.ShaderMaterial({ ...additive, side: THREE.DoubleSide, uniforms: thread, vertexShader: BEAM_V, fragmentShader: BEAM_F }));
    beam.frustumCulled = false; beam.visible = false; w.tilt.add(beam);
    w.moon = { mesh, uniforms, beam, thread, laser: LASERS[0], time: 0 };
}

export function turnMoon(w, dt) {
    const { moonOrbit, moon } = w;
    if (w.visited > .01) {
        // Park the Moon to the right of the planet and a little behind, clear of the title
        w.tilt.getWorldQuaternion(q); a.subVectors(w.position, camera.position).normalize(); dir.crossVectors(a, UP).normalize().add(a).applyQuaternion(q.invert());
        let turn = Math.atan2(-dir.z, dir.x) - moonOrbit.rotation.y;
        turn = Math.atan2(Math.sin(turn), Math.cos(turn));   // go the short way round
        moonOrbit.rotation.y += turn * (1 - Math.exp(-2.2 * dt));
    } else moonOrbit.rotation.y += dt * SPEED;
    moon.uniforms.near.value = w.near;
    shine(w, moon, dt);
}

// The laser. On its way for as long as you point at the Moon, and the one that has left always gets home
function shine(w, moon, dt) {
    const { beam, thread, mesh } = moon, { ray, pointing } = touching, { from, to, head, gain, tall } = thread;
    let on = false;
    if (w.visited > .5 && pointing.value > .3) { mesh.getWorldPosition(a).sub(camera.position); const far = a.dot(ray.value); on = far > 0 && a.addScaledVector(ray.value, -far).length() < w.size * SIZE * 1.35; }
    if (on) offGlobe.on = true;
    if (!on && !beam.visible) return;
    if (!beam.visible) { moon.time = 0; gain.value = 0; choose(w, moon); }
    moon.time += dt; if (moon.time > AWAY * 2 + REST) { moon.time = 0; choose(w, moon); }
    gain.value = damp(gain.value, on && w.visited > .5 ? 1 : 0, on ? 14 : 3, dt); head.value = moon.time / AWAY; tall.value = innerHeight;
    w.mesh.localToWorld(from.value.copy(moon.laser).multiplyScalar(w.data.size * 1.001)); mesh.localToWorld(to.value.copy(MIRROR).multiplyScalar(w.data.size * SIZE));
    beam.visible = on || gain.value > .004;
}
// Whichever of them has the Moon highest in its sky
function choose(w, moon) {
    moon.mesh.getWorldPosition(a); w.mesh.worldToLocal(a).normalize(); let best = -9;
    for (const l of LASERS) if (l.dot(a) > best) { best = l.dot(a); moon.laser = l; }
}
