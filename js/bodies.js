// bodies.js — builds everything visible in space: sky, Sun, planets, Moon, asteroid belt
// and comet. Runs once when imported and adds it all to the scene. updateBodies() moves
// things each frame.

import * as THREE from 'three';
import { scene, camera } from './scene.js';
import { loadColor, makeGlowTexture, makeDotTexture, damp, clamp } from './helpers.js';
import { state, ZOOM_MAX } from './state.js';
import { VERT, PLANET, HALO, SUN, CORONA, ROCK_V, ROCK_F, RING } from './shaders.js';

// How fast things move. Planet speeds below are relative; ORBIT_SPEED scales them all.
const ORBIT_SPEED = 2.6, SPIN_SPEED = 0.045, GAS_SPIN_SPEED = 0.07, MOON_SPEED = 0.1, BELT_SPEED = 0.012, COMET_SPEED = 0.12;

// Uniforms every shader shares. main.js moves handPos/handLight to where your hand is.
export const shared = {
    time: { value: 0 },
    hand: { value: new THREE.Vector3(0, 1e6, 0) },   // the hand's position in space
    handI: { value: 0 },                              // how bright its light is
    rockDim: { value: 1 },                            // the belt steps back while a planet is selected, so it doesn't fight the text
    handR: { value: 200 },                            // how far that light reaches
};
export const solarSystem = new THREE.Group();
scene.add(solarSystem);
export const starMap = loadColor('./textures/stars_milky_way.jpg');
const additive = { blending: THREE.AdditiveBlending, transparent: true, depthWrite: false };

// --- Sky: the Milky Way map turned down, with crisp stars on top ---
solarSystem.add(new THREE.Mesh(new THREE.SphereGeometry(14000, 48, 32),
    new THREE.MeshBasicMaterial({ map: starMap, side: THREE.BackSide, color: 0x77839c, depthWrite: false })));
{
    const count = 5200, pos = new Float32Array(count * 3), col = new Float32Array(count * 3), size = new Float32Array(count);
    const v = new THREE.Vector3(), c = new THREE.Color();
    for (let i = 0; i < count; i++) {
        v.randomDirection(); if (i % 3 === 0) v.y *= 0.18;   // a third of them thicken the galactic plane
        v.normalize().multiplyScalar(13000).toArray(pos, i * 3);
        c.setHSL(Math.random() < 0.3 ? 0.07 : 0.6, 0.45 * Math.random(), 0.75).multiplyScalar(0.25 + Math.random() ** 9 * 4).toArray(col, i * 3);
        size[i] = 1 + Math.random() ** 7 * 2.6;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.setAttribute('size', new THREE.BufferAttribute(size, 1));
    solarSystem.add(new THREE.Points(geo, new THREE.ShaderMaterial({ ...additive,
        vertexShader: `attribute float size; attribute vec3 color; varying vec3 vC; void main(){ vC = color; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_PointSize = size * 2.0; }`,
        fragmentShader: `varying vec3 vC; void main(){ float d = length(gl_PointCoord - 0.5) * 2.0; gl_FragColor = vec4(vC * exp(-d * d * 4.0) * step(d, 1.0), 1.0); }` })));
}

// --- The Sun ---
// You can visit it like a planet, so it carries the same facts. Its "distance" is Earth's, and its "year" is one trip round the galaxy.
const sunMesh = new THREE.Mesh(new THREE.SphereGeometry(100, 96, 64), new THREE.ShaderMaterial({ uniforms: shared, vertexShader: VERT, fragmentShader: SUN }));
sunMesh.name = 'Sun';
sunMesh.userData = { name: 'Sun', the: 'the Sun', size: 100, star: true, type: 'Star', realDist: 149.6, km: 1392700, day: '25 days', year: '230 million years', temp: 5500,
    desc: 'A star. It holds 99.8% of everything in the solar system.',
    labels: { dist: 'From Earth', day: 'One turn', year: 'Once round the galaxy', temp: 'At the surface' } };
solarSystem.add(sunMesh);
const corona = new THREE.Mesh(new THREE.PlaneGeometry(1000, 1000), new THREE.ShaderMaterial({ ...additive, uniforms: shared, vertexShader: VERT, fragmentShader: CORONA }));
solarSystem.add(corona);

// --- The planets ---
// dist is the distance in the scene (squeezed to fit); realDist is the true distance in million km.
// Real orbit shapes: e = how oval, inc = tilt against Earth's orbit, node = which way that tilt faces, peri = where the closest point to the Sun is (degrees).
const planetData = [
    { name: "Mercury", e: 0.206, inc: 7, node: 48.3, peri: 29.1, dist: 300, size: 15, speed: 0.047, tex: './textures/mercury.jpg', tilt: 0.03, type: "Terrestrial", realDist: 57.9, km: 4879, day: "58.6 days", year: "88 days", temp: 167, desc: "Smallest, fastest, and closest to the Sun." },
    { name: "Venus", e: 0.007, inc: 3.4, node: 76.7, peri: 54.9, dist: 450, size: 25, speed: 0.035, tex: './textures/venus_atmosphere.jpg', tilt: 177, glow: 0xffd9a0, type: "Terrestrial", realDist: 108.2, km: 12104, day: "243 days", year: "225 days", temp: 464, desc: "Hotter than Mercury, under a sky of acid cloud." },
    { name: "Earth", e: 0.017, inc: 0, node: 0, peri: 114.2, dist: 650, size: 28, speed: 0.029, tex: './textures/earth.jpg', tilt: 23.4, glow: 0x4fa8ff, type: "Terrestrial", realDist: 149.6, km: 12756, day: "23.9 hours", year: "365 days", temp: 15, desc: "The only world we know that looks back.", moon: true, dayNight: true },
    { name: "Mars", e: 0.093, inc: 1.85, node: 49.6, peri: 286.5, dist: 850, size: 20, speed: 0.024, tex: './textures/mars.jpg', tilt: 25, glow: 0xff7755, type: "Terrestrial", realDist: 227.9, km: 6792, day: "24.6 hours", year: "687 days", temp: -65, desc: "A cold desert with the tallest volcano we have found." },
    { name: "Jupiter", e: 0.049, inc: 1.3, node: 100.5, peri: 273.9, dist: 1200, size: 65, speed: 0.013, tex: './textures/jupiter.jpg', tilt: 3, glow: 0xf0d9b5, flow: 1, type: "Gas giant", realDist: 778.5, km: 142984, day: "9.9 hours", year: "11.9 years", temp: -110, desc: "Heavier than every other planet put together." },
    { name: "Saturn", e: 0.057, inc: 2.49, node: 113.7, peri: 339.4, dist: 1600, size: 58, speed: 0.009, tex: './textures/saturn.jpg', tilt: 26.7, glow: 0xf5e6c8, flow: 0.5, ringTex: './textures/saturn_ring.png', type: "Gas giant", realDist: 1432, km: 120536, day: "10.7 hours", year: "29.4 years", temp: -140, desc: "Rings of ice, in places only tens of metres thick." },
    { name: "Uranus", e: 0.046, inc: 0.77, node: 74, peri: 96.9, dist: 2000, size: 42, speed: 0.006, tex: './textures/uranus.jpg', tilt: 98, glow: 0x9fe6ff, type: "Ice giant", realDist: 2867, km: 51118, day: "17.2 hours", year: "83.7 years", temp: -195, desc: "Knocked on its side, rolling around the Sun." },
    { name: "Neptune", e: 0.01, inc: 1.77, node: 131.8, peri: 273.2, dist: 2400, size: 42, speed: 0.005, tex: './textures/neptune.jpg', tilt: 28, glow: 0x6699ff, type: "Ice giant", realDist: 4515, km: 49528, day: "16.1 hours", year: "163.7 years", temp: -200, desc: "The last planet, and the windiest." },
];
const TRAIL = 0.2;   // how much of its orbit a planet's fading trail covers
const Y = new THREE.Vector3(0, 1, 0), X = new THREE.Vector3(1, 0, 0);
// Where a planet is on its ellipse. M is how far round it is in time; solving Kepler's equation turns that into
// a place, so planets speed up near the Sun and slow down far from it, like the real ones.
function onOrbit(o, M, out = new THREE.Vector3()) {
    let E = M; for (let k = 0; k < 5; k++) E -= (E - o.e * Math.sin(E) - M) / (1 - o.e * Math.cos(E));
    return out.set(o.a * (Math.cos(E) - o.e), 0, -o.b * Math.sin(E)).applyQuaternion(o.q);
}
const TRAIL_V = `attribute float m; varying float vM; void main(){ vM = m; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
// Brightest just behind the planet, fading to nothing; 'full' adds the whole orbit faintly
const TRAIL_F = `uniform float head, trail, full; uniform vec3 color; varying float vM;
void main(){ float d = fract(head - vM); float t = pow(max(0.0, 1.0 - d / ${TRAIL.toFixed(2)}), 2.4);
  gl_FragColor = vec4(color * (t * trail * 0.6 + full * 0.17), 1.0); }`;
const RING_INNER = 1.4, RING_OUTER = 2.5, HALO_SIZE = 1.05;
const nightMap = loadColor('./textures/earth_night.png'), cloudMap = loadColor('./textures/earth_clouds.png', true), ringMap = loadColor('./textures/saturn_ring.png');

export const planets = planetData.map((data, i) => {
    const rad = THREE.MathUtils.degToRad, orbit = { a: data.dist, e: data.e, b: data.dist * Math.sqrt(1 - data.e ** 2),
        q: new THREE.Quaternion().setFromAxisAngle(Y, rad(data.node)).multiply(new THREE.Quaternion().setFromAxisAngle(X, rad(data.inc))).multiply(new THREE.Quaternion().setFromAxisAngle(Y, rad(data.peri))) };
    // Axial tilt: a pivot that rides along the orbit; the planet spins around its (tilted) axis inside it.
    // The axis keeps pointing the same way all year, as Earth's does, which is what gives it seasons
    const tilt = new THREE.Group(); tilt.rotation.z = rad(data.tilt); solarSystem.add(tilt);

    const uniforms = { ...shared,
        map: { value: loadColor(data.tex, true) }, night: { value: nightMap }, clouds: { value: cloudMap }, ringMap: { value: ringMap },
        flow: { value: data.flow || 0 },            // drifting cloud bands (gas giants)
        earth: { value: data.dayNight ? 1 : 0 },    // city lights, clouds and ocean glint
        atm: { value: data.glow ? 1 : 0 }, glow: { value: new THREE.Color(data.glow || 0) },
        hasRing: { value: data.ringTex ? 1 : 0 }, ringIn: { value: data.size * RING_INNER }, ringOut: { value: data.size * RING_OUTER },
        ringN: { value: new THREE.Vector3(0, 1, 0) }, center: { value: new THREE.Vector3() } };
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(data.size, 96, 64), new THREE.ShaderMaterial({ uniforms, vertexShader: VERT, fragmentShader: PLANET }));
    mesh.name = data.name; mesh.userData = data; tilt.add(mesh);

    if (data.glow) tilt.add(new THREE.Mesh(new THREE.SphereGeometry(data.size * HALO_SIZE, 64, 48), new THREE.ShaderMaterial({ ...additive, side: THREE.BackSide,
        // k is how much the shell faces the camera right at the planet's edge, where the halo is brightest
        uniforms: { glow: uniforms.glow, k: { value: Math.sqrt(1 - 1 / HALO_SIZE ** 2) } }, vertexShader: VERT, fragmentShader: HALO })));

    if (data.ringTex) {
        const inner = data.size * RING_INNER, outer = data.size * RING_OUTER, geo = new THREE.RingGeometry(inner, outer, 200), p = geo.attributes.position;
        // The ring texture is a strip running from the inner edge to the outer edge, so each vertex's U is how far out it is.
        for (let v = 0; v < p.count; v++) geo.attributes.uv.setXY(v, (Math.hypot(p.getX(v), p.getY(v)) - inner) / (outer - inner), 0.5);
        const ring = new THREE.Mesh(geo, new THREE.ShaderMaterial({ uniforms: { ...uniforms, R: { value: data.size } }, vertexShader: VERT, fragmentShader: RING, side: THREE.DoubleSide, transparent: true, depthWrite: false }));
        ring.rotation.x = Math.PI / 2; tilt.add(ring);   // in the tilted plane, but not spinning with the planet
    }

    let moonOrbit = null;
    if (data.moon) {   // Earth's Moon, orbiting in the planet's tilted plane
        moonOrbit = new THREE.Object3D(); tilt.add(moonOrbit);
        const moon = new THREE.Mesh(new THREE.SphereGeometry(data.size * 0.27, 48, 32), new THREE.ShaderMaterial({ uniforms: { ...uniforms, map: { value: loadColor('./textures/moon.jpg') }, earth: { value: 0 }, atm: { value: 0 } }, vertexShader: VERT, fragmentShader: PLANET }));
        moon.position.x = data.size * 2.8; moonOrbit.add(moon);
    }

    // Its path: points spaced evenly in time, each knowing how far round it is, so the trail can fade behind the planet
    const N = 512, pts = [], m = new Float32Array(N);
    for (let s = 0; s < N; s++) { m[s] = s / N; pts.push(onOrbit(orbit, m[s] * Math.PI * 2)); }
    const geo = new THREE.BufferGeometry().setFromPoints(pts); geo.setAttribute('m', new THREE.BufferAttribute(m, 1));
    const look = { head: { value: 0 }, trail: { value: 0 }, full: { value: 0 }, color: { value: new THREE.Color(data.glow || 0xcfd8e6).lerp(new THREE.Color(0xdbe6f5), 0.55) } };
    const path = new THREE.LineLoop(geo, new THREE.ShaderMaterial({ ...additive, uniforms: look, vertexShader: TRAIL_V, fragmentShader: TRAIL_F }));
    path.frustumCulled = false; solarSystem.add(path);
    const M = i * 2.4 + 0.6;   // spread the planets around the Sun instead of starting in a line
    onOrbit(orbit, M, tilt.position);
    return { mesh, orbit, M, tilt, moonOrbit, path, look, uniforms, speed: data.speed, position: new THREE.Vector3() };   // position = where it is in the world right now
});

// Everything you can visit: the planets, then the Sun. Keeping the Sun last leaves every planet's number as it was
export const sun = { mesh: sunMesh, position: new THREE.Vector3(), star: true };
export const worlds = [...planets, sun];
export const SUN_INDEX = worlds.length - 1;

// --- Asteroid belt between Mars (850) and Jupiter (1200) ---
const beltCount = 7000, rockGeo = new THREE.IcosahedronGeometry(1, 0);
const belt = new THREE.InstancedMesh(rockGeo, new THREE.ShaderMaterial({ uniforms: shared, vertexShader: ROCK_V, fragmentShader: ROCK_F }), beltCount);
{
    // Bell-curve radius: densest in the middle with soft, faded edges so it reads as a field, not a hard ring
    const gauss = () => (Math.random() + Math.random() + Math.random() - 1.5) / 1.5;
    const dummy = new THREE.Object3D(), seed = new Float32Array(beltCount);
    for (let i = 0; i < beltCount; i++) {
        const r = 1025 + gauss() * 120, a = Math.random() * Math.PI * 2, s = 0.5 + Math.random() ** 4 * 5;   // mostly small, a few big
        dummy.position.set(Math.cos(a) * r, gauss() * 26, Math.sin(a) * r);
        dummy.scale.set(s, s * (0.6 + Math.random() * 0.4), s * (0.7 + Math.random() * 0.3));
        dummy.rotation.set(Math.random() * 6, Math.random() * 6, 0);
        dummy.updateMatrix(); belt.setMatrixAt(i, dummy.matrix); seed[i] = Math.random();
    }
    rockGeo.setAttribute('seed', new THREE.InstancedBufferAttribute(seed, 1));
    belt.frustumCulled = false; solarSystem.add(belt);
}

// --- Comet on an inclined orbit, with a fading tail ---
const cometOrbit = new THREE.Object3D(), COMET_DIST = 2900;
cometOrbit.rotation.z = 0.5; cometOrbit.rotation.x = 0.25;
solarSystem.add(cometOrbit);
{
    const comet = new THREE.Mesh(new THREE.SphereGeometry(8, 24, 16), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.6, 1.9, 2.2) }));   // above 1.0 so it blooms
    comet.position.x = COMET_DIST;
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ ...additive, map: makeGlowTexture('220,240,255', '90,170,255') }));
    halo.scale.set(190, 190, 1); comet.add(halo); cometOrbit.add(comet);
    // The tail is an arc of points trailing behind the head along its orbit. It is a child of
    // cometOrbit, so it follows the comet at the same length on any screen refresh rate.
    const n = 900, pos = new Float32Array(n * 3), col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
        const t = Math.random() ** 1.6, a = t * 0.4, spread = 4 + t * 70;
        pos.set([Math.cos(a) * COMET_DIST + (Math.random() - 0.5) * spread, (Math.random() - 0.5) * spread, Math.sin(a) * COMET_DIST + (Math.random() - 0.5) * spread], i * 3);
        const f = (1 - t) ** 2 * 0.5; col.set([f * 0.6, f * 0.85, f], i * 3);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    cometOrbit.add(new THREE.Points(geo, new THREE.PointsMaterial({ ...additive, map: makeDotTexture(), vertexColors: true, size: 26 })));
}

// --- Per-frame motion ---
const q = new THREE.Quaternion(), moonDir = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
let pace = 1;   // orbits slow almost to a stop while a planet is selected, or while your hand is on one, so it holds still to be picked
// aimed = the planet you're pointing at, or -1. Its whole orbit shows; so do all of them when you zoom right out. O hides every line
export function updateBodies(dt, time, selected, waiting, aimed = -1) {
    shared.time.value = time;
    shared.rockDim.value = damp(shared.rockDim.value, selected ? 0.3 : 1, 2, dt);
    pace = damp(pace, selected ? 0.02 : waiting ? 0.06 : 1, waiting ? 5 : 2, dt);
    planets.forEach(p => {
        p.M = (p.M + p.speed * dt * ORBIT_SPEED * pace) % (Math.PI * 2); onOrbit(p.orbit, p.M, p.tilt.position);
        p.mesh.rotation.y += dt * (p.mesh.userData.flow ? GAS_SPIN_SPEED : SPIN_SPEED);
        p.tilt.getWorldPosition(p.position); p.tilt.getWorldQuaternion(q);
        p.uniforms.center.value.copy(p.position); p.uniforms.ringN.value.copy(UP).applyQuaternion(q);
        const wide = clamp((state.freeZoom - 3000) / (ZOOM_MAX - 3000)) * 0.7, i = planets.indexOf(p);
        p.look.head.value = p.M / (Math.PI * 2);
        p.look.trail.value = damp(p.look.trail.value, selected || !state.orbits ? 0 : 1, 3, dt);
        p.look.full.value = damp(p.look.full.value, selected || !state.orbits ? 0 : Math.max(wide, aimed === i ? 1 : 0), aimed === i ? 6 : 3, dt);
        if (!p.moonOrbit) return;
        if (selected === p) {
            // Park the Moon to the right of the planet and a little behind, clear of the title
            moonDir.subVectors(p.position, camera.position).normalize();
            const away = moonDir.clone(); moonDir.cross(UP).normalize().addScaledVector(away, 1.0).applyQuaternion(q.invert());
            let turn = Math.atan2(-moonDir.z, moonDir.x) - p.moonOrbit.rotation.y;
            turn = Math.atan2(Math.sin(turn), Math.cos(turn));   // go the short way round
            p.moonOrbit.rotation.y += turn * (1 - Math.exp(-2.2 * dt));
        } else p.moonOrbit.rotation.y += dt * MOON_SPEED;
    });
    belt.rotation.y += dt * BELT_SPEED;
    cometOrbit.rotation.y += dt * COMET_SPEED;
    corona.quaternion.copy(camera.quaternion);
}
