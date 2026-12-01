// bodies.js — builds everything visible in space: sky, Sun, planets, Moon, asteroid belt
// and comet. Runs once when imported and adds it all to the scene. updateBodies() moves
// things each frame.

import * as THREE from 'three';
import { scene, camera } from './scene.js';
import { loadColor, makeGlowTexture, makeDotTexture, damp } from './helpers.js';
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
const additive = { blending: THREE.AdditiveBlending, transparent: true, depthWrite: false };

// --- Sky: the Milky Way map turned down, with crisp stars on top ---
scene.add(new THREE.Mesh(new THREE.SphereGeometry(14000, 48, 32),
    new THREE.MeshBasicMaterial({ map: loadColor('./textures/stars_milky_way.jpg'), side: THREE.BackSide, color: 0x77839c, depthWrite: false })));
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
    scene.add(new THREE.Points(geo, new THREE.ShaderMaterial({ ...additive,
        vertexShader: `attribute float size; attribute vec3 color; varying vec3 vC; void main(){ vC = color; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_PointSize = size * 2.0; }`,
        fragmentShader: `varying vec3 vC; void main(){ float d = length(gl_PointCoord - 0.5) * 2.0; gl_FragColor = vec4(vC * exp(-d * d * 4.0) * step(d, 1.0), 1.0); }` })));
}

// --- The Sun ---
scene.add(new THREE.Mesh(new THREE.SphereGeometry(100, 96, 64), new THREE.ShaderMaterial({ uniforms: shared, vertexShader: VERT, fragmentShader: SUN })));
const corona = new THREE.Mesh(new THREE.PlaneGeometry(1000, 1000), new THREE.ShaderMaterial({ ...additive, uniforms: shared, vertexShader: VERT, fragmentShader: CORONA }));
scene.add(corona);

// --- The planets ---
// dist is the distance in the scene (squeezed to fit); realDist is the true distance in million km.
const planetData = [
    { name: "Mercury", dist: 300, size: 15, speed: 0.047, tex: './textures/mercury.jpg', tilt: 0.03, type: "Terrestrial", realDist: 57.9, km: 4879, day: "58.6 days", year: "88 days", temp: 167, desc: "Smallest, fastest, and closest to the Sun." },
    { name: "Venus", dist: 450, size: 25, speed: 0.035, tex: './textures/venus_atmosphere.jpg', tilt: 177, glow: 0xffd9a0, type: "Terrestrial", realDist: 108.2, km: 12104, day: "243 days", year: "225 days", temp: 464, desc: "Hotter than Mercury, under a sky of acid cloud." },
    { name: "Earth", dist: 650, size: 28, speed: 0.029, tex: './textures/earth.jpg', tilt: 23.4, glow: 0x4fa8ff, type: "Terrestrial", realDist: 149.6, km: 12756, day: "23.9 hours", year: "365 days", temp: 15, desc: "The only world we know that looks back.", moon: true, dayNight: true },
    { name: "Mars", dist: 850, size: 20, speed: 0.024, tex: './textures/mars.jpg', tilt: 25, glow: 0xff7755, type: "Terrestrial", realDist: 227.9, km: 6792, day: "24.6 hours", year: "687 days", temp: -65, desc: "A cold desert with the tallest volcano we have found." },
    { name: "Jupiter", dist: 1200, size: 65, speed: 0.013, tex: './textures/jupiter.jpg', tilt: 3, glow: 0xf0d9b5, flow: 1, type: "Gas giant", realDist: 778.5, km: 142984, day: "9.9 hours", year: "11.9 years", temp: -110, desc: "Heavier than every other planet put together." },
    { name: "Saturn", dist: 1600, size: 58, speed: 0.009, tex: './textures/saturn.jpg', tilt: 26.7, glow: 0xf5e6c8, flow: 0.5, ringTex: './textures/saturn_ring.png', type: "Gas giant", realDist: 1432, km: 120536, day: "10.7 hours", year: "29.4 years", temp: -140, desc: "Rings of ice, in places only tens of metres thick." },
    { name: "Uranus", dist: 2000, size: 42, speed: 0.006, tex: './textures/uranus.jpg', tilt: 98, glow: 0x9fe6ff, type: "Ice giant", realDist: 2867, km: 51118, day: "17.2 hours", year: "83.7 years", temp: -195, desc: "Knocked on its side, rolling around the Sun." },
    { name: "Neptune", dist: 2400, size: 42, speed: 0.005, tex: './textures/neptune.jpg', tilt: 28, glow: 0x6699ff, type: "Ice giant", realDist: 4515, km: 49528, day: "16.1 hours", year: "163.7 years", temp: -200, desc: "The last planet, and the windiest." },
];
const RING_INNER = 1.4, RING_OUTER = 2.5, HALO_SIZE = 1.05;
const nightMap = loadColor('./textures/earth_night.png'), cloudMap = loadColor('./textures/earth_clouds.png', true), ringMap = loadColor('./textures/saturn_ring.png');

export const planets = planetData.map((data, i) => {
    const orbit = new THREE.Object3D(); scene.add(orbit);
    orbit.rotation.y = i * 2.4 + 0.6;   // spread the planets around the Sun instead of starting in a line
    // Axial tilt: a static pivot at the planet's orbit position; the planet spins around its (tilted) axis inside it
    const tilt = new THREE.Group(); tilt.position.x = data.dist; tilt.rotation.z = THREE.MathUtils.degToRad(data.tilt);
    orbit.add(tilt);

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

    const pts = [];
    for (let s = 0; s < 256; s++) { const a = (s / 256) * Math.PI * 2; pts.push(new THREE.Vector3(Math.cos(a) * data.dist, 0, Math.sin(a) * data.dist)); }
    const path = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: 0x9fb4d0, transparent: true, opacity: 0.13, depthWrite: false }));
    scene.add(path);
    return { mesh, orbit, tilt, moonOrbit, path, uniforms, speed: data.speed, position: new THREE.Vector3() };   // position = where it is in the world right now
});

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
    belt.frustumCulled = false; scene.add(belt);
}

// --- Comet on an inclined orbit, with a fading tail ---
const cometOrbit = new THREE.Object3D(), COMET_DIST = 2900;
cometOrbit.rotation.z = 0.5; cometOrbit.rotation.x = 0.25;
scene.add(cometOrbit);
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
let pace = 1;   // orbits slow almost to a stop while a planet is selected
export function updateBodies(dt, time, selected) {
    shared.time.value = time;
    shared.rockDim.value = damp(shared.rockDim.value, selected ? 0.3 : 1, 2, dt);
    pace = damp(pace, selected ? 0.02 : 1, 2, dt);
    planets.forEach(p => {
        p.orbit.rotation.y += p.speed * dt * ORBIT_SPEED * pace;
        p.mesh.rotation.y += dt * (p.mesh.userData.flow ? GAS_SPIN_SPEED : SPIN_SPEED);
        p.tilt.getWorldPosition(p.position); p.tilt.getWorldQuaternion(q);
        p.uniforms.center.value.copy(p.position); p.uniforms.ringN.value.copy(UP).applyQuaternion(q);
        p.path.material.opacity = damp(p.path.material.opacity, selected ? 0 : 0.13, 4, dt);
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
