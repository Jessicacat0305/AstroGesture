// bodies.js — puts the solar system together and keeps it moving: the sky, the Sun, the planets on their orbits, the
// belt and the comet. It runs once when imported; updateBodies() moves everything each frame.
//
// What each world looks like is in js/worlds/, the Sun is in sun.js, the belt and comet in belt.js, the orbit lines in orbits.js.

import * as THREE from 'three';
import { camera } from './scene.js';
import { loadColor, damp, clamp, spring } from './helpers.js';
import { buildSky } from './sky.js';
import { openSky, state, ZOOM_MAX } from './state.js';
import { canGoDark, shared, solarSystem } from './space.js';
import { corona, RADIUS, sunMesh, updateSun } from './sun.js';
import { belt, cometOrbit, updateBelt } from './belt.js';
import { onOrbit, orbitLine, orbitOf } from './orbits.js';
import { ball, LET_GO } from './worlds/kit.js';
import mercury from './worlds/mercury.js';
import venus from './worlds/venus.js';
import earth from './worlds/earth.js';
import mars from './worlds/mars.js';
import jupiter from './worlds/jupiter.js';
import saturn from './worlds/saturn.js';
import uranus from './worlds/uranus.js';
import neptune from './worlds/neptune.js';

export { shared, solarSystem, corona, belt, cometOrbit };

// How fast things move. Planet speeds below are relative; ORBIT_SPEED scales them all.
const ORBIT_SPEED = 2.6, SPIN_SPEED = 0.045, GAS_SPIN_SPEED = 0.07;
// The planet you point at in the whole system swells until you can see what it is: to this many pixels across the middle, but never more than MOST times its size
const SHOW_PX = 40, LEAST = 1.25, MOST = 3;

export const starMap = loadColor('./textures/stars_milky_way.webp', false, true);
export const sky = buildSky();
solarSystem.add(sky);

// You can visit the Sun like a planet, so it carries the same facts. Its "distance" is Earth's, and its "year" is one trip round the galaxy.
sunMesh.name = 'Sun';
sunMesh.userData = { name: 'Sun', the: 'the Sun', size: RADIUS, star: true, type: 'Star', realDist: 149.6, km: 1392700, day: '25 days', year: '230 million years', temp: 5500,
    desc: 'A star. It holds 99.8% of everything in the solar system.',
    labels: { dist: 'From Earth', day: 'One turn', year: 'Once round the galaxy', temp: 'At the surface' } };

// --- The planets ---
// dist is the distance in the scene (squeezed to fit); realDist is the true distance in million km.
// Real orbit shapes: e = how oval, inc = tilt against Earth's orbit, node = which way that tilt faces, peri = where the closest point to the Sun is (degrees).
const planetData = [
    { name: "Mercury", look: mercury, e: 0.206, inc: 7, node: 48.3, peri: 29.1, dist: 300, size: 15, speed: 0.047, tilt: 0.03, type: "Terrestrial", realDist: 57.9, km: 4879, day: "58.6 days", year: "88 days", temp: 167, desc: "Smallest, fastest, and closest to the Sun." },
    { name: "Venus", look: venus, e: 0.007, inc: 3.4, node: 76.7, peri: 54.9, dist: 450, size: 25, speed: 0.035, tilt: 177, glow: 0xffd9a0, type: "Terrestrial", realDist: 108.2, km: 12104, day: "243 days", year: "225 days", temp: 464, desc: "Hotter than Mercury, under a sky of acid cloud." },
    { name: "Earth", look: earth, e: 0.017, inc: 0, node: 0, peri: 114.2, dist: 650, size: 28, speed: 0.029, tilt: 23.4, glow: 0x4fa8ff, type: "Terrestrial", realDist: 149.6, km: 12756, day: "23.9 hours", year: "365 days", temp: 15, desc: "The only world we know that looks back." },
    { name: "Mars", look: mars, e: 0.093, inc: 1.85, node: 49.6, peri: 286.5, dist: 850, size: 20, speed: 0.024, tilt: 25, glow: 0xff7755, type: "Terrestrial", realDist: 227.9, km: 6792, day: "24.6 hours", year: "687 days", temp: -65, desc: "A cold desert with the tallest volcano we have found." },
    { name: "Jupiter", look: jupiter, e: 0.049, inc: 1.3, node: 100.5, peri: 273.9, dist: 1200, size: 65, speed: 0.013, tilt: 3, glow: 0xf0d9b5, gas: true, type: "Gas giant", realDist: 778.5, km: 142984, day: "9.9 hours", year: "11.9 years", temp: -110, desc: "Heavier than every other planet put together." },
    { name: "Saturn", look: saturn, e: 0.057, inc: 2.49, node: 113.7, peri: 339.4, dist: 1600, size: 58, speed: 0.009, tilt: 26.7, glow: 0xf5e6c8, gas: true, ringTex: './textures/saturn_ring.png', type: "Gas giant", realDist: 1432, km: 120536, day: "10.7 hours", year: "29.4 years", temp: -140, desc: "Rings of ice, in places only tens of metres thick." },
    { name: "Uranus", look: uranus, e: 0.046, inc: 0.77, node: 74, peri: 96.9, dist: 2000, size: 42, speed: 0.006, tilt: 98, glow: 0x9fe6ff, type: "Ice giant", realDist: 2867, km: 51118, day: "17.2 hours", year: "83.7 years", temp: -195, desc: "Knocked on its side, rolling around the Sun." },
    { name: "Neptune", look: neptune, e: 0.01, inc: 1.77, node: 131.8, peri: 273.2, dist: 2400, size: 42, speed: 0.005, tilt: 28, glow: 0x6699ff, type: "Ice giant", realDist: 4515, km: 49528, day: "16.1 hours", year: "163.7 years", temp: -200, desc: "The last planet, and the windiest." },
];

// Dresses a world in its look and hangs it from `tilt`, a pivot that leans over like its axis. The dock (js/studio.js) and the film build theirs with this too, so that all of them share their shaders
export function dress(data, tilt, more) {
    const { mesh, halo, uniforms } = ball(data.look, data.size, more);
    const world = { data, look: data.look, tilt, mesh, halo, uniforms, size: data.size };
    tilt.add(mesh); if (halo) tilt.add(halo);
    data.look.build?.(world); canGoDark(tilt);
    return world;
}

// Where on its orbit each planet is when the page opens (radians): chosen so that all eight are in the first view, and for a minute after, and Saturn's rings lie open
const START = [0.6, 3, 5.9, 2.9, 0.2, 5.25, 4.8, 0.8];
export const planets = planetData.map((data, i) => {
    // Axial tilt: a pivot that rides along the orbit; the planet spins around its (tilted) axis inside it.
    // The axis keeps pointing the same way all year, as Earth's does, which is what gives it seasons
    const tilt = new THREE.Group(); tilt.rotation.z = THREE.MathUtils.degToRad(data.tilt); solarSystem.add(tilt);
    const { look: worn, ...world } = dress(data, tilt), orbit = orbitOf(data), M = START[i];
    world.mesh.name = data.name; world.mesh.userData = data;
    onOrbit(orbit, M, tilt.position);
    // position = where it is in the world right now; size = how big it is right now; near, awake and visited: see js/worlds/kit.js
    return { ...world, worn, orbit, M, ...orbitLine(orbit, data.glow || 0xcfd8e6), speed: data.speed, position: new THREE.Vector3(), swell: spring(1), near: 0, awake: 0, visited: 0 };
});

// Everything you can visit: the planets, then the Sun. Keeping the Sun last leaves every planet's number as it was
export const sun = { mesh: sunMesh, position: new THREE.Vector3(), size: RADIUS, star: true, visited: 0 };
export const worlds = [...planets, sun];
export const SUN_INDEX = worlds.length - 1;

// --- Per-frame motion ---
let pace = 1;   // orbits slow almost to a stop while a planet is selected, or while your hand is on one, so it holds still to be picked
// aimed = the planet you're pointing at, or -1. It swells and wakes, and its whole orbit shows; so do all of them when you zoom right out. O hides every line
// film = the film is playing: orbits stand still, and it looks after the orbit lines and how big each planet is by itself
export function updateBodies(dt, time, selected, waiting, aimed = -1, film = false) {
    shared.time.value = time; shared.boil.value += dt * (1 + 9 * clamp(shared.crush.value));
    const clear = openSky() ? 0 : 1 - .88 * shared.gaze.value; shared.rockDim.value = damp(shared.rockDim.value, selected ? 0.3 : clear, 2 + 6 * shared.gaze.value, dt);   // clear: how much of the lines is left while you look at the stars
    pace = film ? 0 : damp(pace, selected ? 0.02 : waiting ? 0.06 : 1, waiting ? 5 : 2, dt);
    const lens = innerHeight / 2 / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)), wide = clamp((state.freeZoom - 3000) / (ZOOM_MAX - 3000)) * 0.7;
    const mine = worlds.every(w => w === selected || w.visited < LET_GO);   // where you've just been has let go of your hand
    planets.forEach((p, i) => {
        const { data, uniforms: u } = p, here = selected === p && mine, found = aimed === i && !film;
        p.M = (p.M + p.speed * dt * ORBIT_SPEED * pace) % (Math.PI * 2); onOrbit(p.orbit, p.M, p.tilt.position);
        p.mesh.rotation.y += dt * (data.gas ? GAS_SPIN_SPEED : SPIN_SPEED);
        p.position.copy(p.tilt.position);
        const px = data.size * lens / Math.max(camera.position.distanceTo(p.position), 1);   // how big it looks when it's its own size
        if (film) p.swell.set(1); const grown = film ? 1 : p.swell.to(found && !selected ? clamp(SHOW_PX / px, LEAST, MOST) : 1, 0.42, dt);
        p.size = data.size * grown; if (!film) p.tilt.scale.setScalar(grown);
        p.near = THREE.MathUtils.smoothstep(px * grown, 24, 130);
        p.awake = damp(p.awake, found ? 1 : 0, found ? 7 : 3, dt); p.visited = damp(p.visited, here ? 1 : 0, here ? 2 : 6, dt);
        u.near.value = p.near; u.awake.value = p.awake; u.visited.value = p.visited < 0.002 ? 0 : p.visited;
        p.worn.update?.(p, dt, time);
        p.look.head.value = p.M / (Math.PI * 2);
        if (film) return;
        p.look.trail.value = damp(p.look.trail.value, selected || !state.orbits ? 0 : clear, 3 + 5 * shared.gaze.value, dt);
        p.look.full.value = damp(p.look.full.value, selected || !state.orbits ? 0 : Math.max(wide, found ? 1 : 0) * clear, found ? 6 : 3 + 5 * shared.gaze.value, dt);
    });
    updateBelt(dt, planets, worlds.reduce((most, w) => Math.max(most, w.visited), 0));
    sun.visited = updateSun(dt, time, !!selected?.star && mine, aimed === SUN_INDEX && !film);
}
