// bodies.js — builds everything visible in space: the starry skybox, Sun, planets,
// Moon, asteroid belt and comet. Runs once when imported and adds it all to the scene.
// What it exports are the objects main.js needs to move each frame.

import * as THREE from 'three';
import { scene } from './scene.js';
import { textureLoader, makeGlowTexture, makeAtmosphere } from './helpers.js';

// --- Milky Way skybox (the 360° galactic background) ---
const skyGeo = new THREE.SphereGeometry(8000, 64, 64);
const skyMat = new THREE.MeshBasicMaterial({ map: textureLoader.load('./textures/stars_milky_way.jpg'), side: THREE.BackSide, color: 0x556070 });
scene.add(new THREE.Mesh(skyGeo, skyMat));

// --- The Sun, its glowing corona, and lighting ---
const sunGeometry = new THREE.SphereGeometry(100, 64, 64);
const sunMaterial = new THREE.MeshBasicMaterial({ map: textureLoader.load('./textures/sun.jpg') });
export const sun = new THREE.Mesh(sunGeometry, sunMaterial);
sun.name = "Sun";
scene.add(sun);

// Layered additive corona around the sun
const corona = new THREE.Sprite(new THREE.SpriteMaterial({ map: makeGlowTexture(), blending: THREE.AdditiveBlending, transparent: true, depthWrite: false }));
corona.scale.set(700, 700, 1); sun.add(corona);
const coronaOuter = new THREE.Sprite(new THREE.SpriteMaterial({ map: makeGlowTexture('255,200,120', '255,90,20'), blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, opacity: 0.6 }));
coronaOuter.scale.set(1100, 1100, 1); sun.add(coronaOuter);

const sunLight = new THREE.PointLight(0xffffff, 3, 0, 0);
scene.add(sunLight);
scene.add(new THREE.AmbientLight(0x444444));

// (Background stars come from the Milky Way skybox; no separate particle starfield — it speckled the Sun's glow)

// --- The planets ---
// planets[] and moons[] hold the objects the animation loop spins each frame.
// earthClouds is set while building Earth (it drifts independently of the surface).
export const planets = [], moons = [];
export let earthClouds = null;
const planetData = [
    { name: "Mercury", dist: 300, size: 15, speed: 0.047, tex: './textures/mercury.jpg', type: "Terrestrial", desc: "Smallest planet, closest to the Sun.", tilt: 0.03 },
    { name: "Venus", dist: 450, size: 25, speed: 0.035, tex: './textures/venus.jpg', type: "Terrestrial", desc: "Venus is the hottest planet in our solar system.", glow: 0xffd9a0, tilt: 177 },
    { name: "Earth", dist: 650, size: 28, speed: 0.029, tex: './textures/earth.jpg', type: "Terrestrial", desc: "Our home planet, the only known world with life.", glow: 0x4fa8ff, tilt: 23.4, moon: true, dayNight: true },
    { name: "Mars", dist: 850, size: 20, speed: 0.024, tex: './textures/mars.jpg', type: "Terrestrial", desc: "The red planet.", glow: 0xff7755, tilt: 25 },
    { name: "Jupiter", dist: 1200, size: 65, speed: 0.013, tex: './textures/jupiter.jpg', type: "Gas Giant", desc: "Largest gas giant.", glow: 0xf0d9b5, tilt: 3 },
    { name: "Saturn", dist: 1600, size: 58, speed: 0.009, tex: './textures/saturn.jpg', hasRings: true, ringTex: './textures/saturn_ring.png', type: "Gas Giant", desc: "Unique ring system.", glow: 0xf5e6c8, tilt: 26.7 },
    { name: "Uranus", dist: 2000, size: 42, speed: 0.006, tex: './textures/uranus.jpg', type: "Ice Giant", desc: "Rotates on its side.", glow: 0x9fe6ff, tilt: 98 },
    { name: "Neptune", dist: 2400, size: 42, speed: 0.005, tex: './textures/neptune.jpg', type: "Ice Giant", desc: "Most distant major planet.", glow: 0x6699ff, tilt: 28 }
];

planetData.forEach(data => {
    let material;
    if (data.dayNight) {
        // Earth: custom day/night shader — sunlit day texture, glowing city lights on the dark side
        const dayTex = textureLoader.load(data.tex); dayTex.colorSpace = THREE.SRGBColorSpace;
        const nightTex = textureLoader.load('./textures/earth_night.png'); nightTex.colorSpace = THREE.SRGBColorSpace;
        material = new THREE.ShaderMaterial({
            uniforms: { dayMap: { value: dayTex }, nightMap: { value: nightTex }, sunPos: { value: new THREE.Vector3(0, 0, 0) } },
            vertexShader: `varying vec2 vUv; varying vec3 vWP; varying vec3 vWN;
                void main(){ vUv = uv; vWN = normalize(mat3(modelMatrix) * normal); vec4 wp = modelMatrix * vec4(position, 1.0); vWP = wp.xyz; gl_Position = projectionMatrix * viewMatrix * wp; }`,
            fragmentShader: `uniform sampler2D dayMap; uniform sampler2D nightMap; uniform vec3 sunPos;
                varying vec2 vUv; varying vec3 vWP; varying vec3 vWN;
                vec3 s2l(vec3 c){ return pow(c, vec3(2.2)); }
                void main(){
                    vec3 L = normalize(sunPos - vWP);
                    float d = dot(normalize(vWN), L);
                    float day = smoothstep(-0.12, 0.30, d);
                    vec3 dayC = s2l(texture2D(dayMap, vUv).rgb) * (0.06 + 1.1 * max(d, 0.0));
                    vec3 nightC = s2l(texture2D(nightMap, vUv).rgb) * (1.0 - day) * 1.8;
                    gl_FragColor = vec4(dayC + nightC, 1.0);
                }`
        });
    } else {
        material = new THREE.MeshStandardMaterial({ map: textureLoader.load(data.tex), roughness: 1.0, metalness: 0.0 });
    }
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(data.size, 64, 64), material);
    mesh.name = data.name; mesh.userData = data;
    const orbit = new THREE.Object3D(); scene.add(orbit);
    // Axial tilt: a static pivot at the planet's orbit position; the planet spins around its (tilted) axis inside it
    const tilt = new THREE.Group(); tilt.position.x = data.dist; tilt.rotation.z = THREE.MathUtils.degToRad(data.tilt || 0);
    orbit.add(tilt); tilt.add(mesh);

    if (data.glow) mesh.add(makeAtmosphere(data.size, data.glow));

    // Simple LineLoop — no joint geometry, no vertex dots
    const orbitPts = [];
    for (let s = 0; s < 128; s++) { const a = (s / 128) * Math.PI * 2; orbitPts.push(new THREE.Vector3(Math.cos(a) * data.dist, 0, Math.sin(a) * data.dist)); }
    const path = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(orbitPts), new THREE.LineBasicMaterial({ color: 0x00cc55, transparent: true, opacity: 0.4 }));
    scene.add(path);

    if (data.hasRings) {
        const ring = new THREE.Mesh(new THREE.RingGeometry(data.size * 1.4, data.size * 2.8, 64), new THREE.MeshStandardMaterial({ map: textureLoader.load(data.ringTex), side: THREE.DoubleSide, transparent: true, opacity: 0.7 }));
        ring.rotation.x = Math.PI / 2.3; mesh.add(ring);   // rings inherit the planet's tilt
    }
    if (data.moon) {   // Earth's Moon, orbiting in the planet's tilted plane
        const moonOrbit = new THREE.Object3D(); tilt.add(moonOrbit);
        const moonMesh = new THREE.Mesh(new THREE.SphereGeometry(data.size * 0.27, 32, 32), new THREE.MeshStandardMaterial({ map: textureLoader.load('./textures/moon.jpg'), roughness: 1.0 }));
        moonMesh.position.x = data.size * 2.8; moonOrbit.add(moonMesh);
        moons.push({ orbit: moonOrbit, speed: 0.04 });
    }
    if (data.dayNight) {
        // Drifting cloud shell, lit by the Sun (so clouds darken on the night side too)
        const cloudTex = textureLoader.load('./textures/earth_clouds.png'); cloudTex.colorSpace = THREE.SRGBColorSpace;
        earthClouds = new THREE.Mesh(new THREE.SphereGeometry(data.size * 1.03, 48, 48),
            new THREE.MeshLambertMaterial({ map: cloudTex, transparent: true, opacity: 0.85, depthWrite: false }));
        tilt.add(earthClouds);
    }
    planets.push({ mesh, orbit, speed: data.speed });
});

// --- Asteroid belt between Mars (850) and Jupiter (1200) ---
const beltCount = 4000;
const asteroidGeo = new THREE.DodecahedronGeometry(1, 0);
const asteroidMat = new THREE.MeshStandardMaterial({ roughness: 1.0, metalness: 0.1 }); // white base; per-rock colour below
export const belt = new THREE.InstancedMesh(asteroidGeo, asteroidMat, beltCount);
const dummy = new THREE.Object3D(), rockColor = new THREE.Color();
// Bell-curve radius: densest in the middle with soft, faded edges so it reads as a field, not a hard ring
const gauss = () => (Math.random() + Math.random() + Math.random() - 1.5) / 1.5;
for (let i = 0; i < beltCount; i++) {
    const r = 1030 + gauss() * 150;             // ~880..1180, dense core, fuzzy edges (between Mars & Jupiter)
    const a = Math.random() * Math.PI * 2;
    dummy.position.set(Math.cos(a) * r, gauss() * 25, Math.sin(a) * r); // slight vertical puff
    const s = 1.2 + Math.random() * 4.5;
    dummy.scale.set(s, s, s);
    dummy.rotation.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
    dummy.updateMatrix();
    belt.setMatrixAt(i, dummy.matrix);
    rockColor.setHSL(0.07 + Math.random() * 0.04, 0.25, 0.28 + Math.random() * 0.22); // varied brown-grey rocks
    belt.setColorAt(i, rockColor);
}
belt.instanceColor.needsUpdate = true;
scene.add(belt);

// --- Comet on an inclined orbit, with a fading particle tail ---
export const cometOrbit = new THREE.Object3D();
cometOrbit.rotation.z = 0.5; cometOrbit.rotation.x = 0.25;
scene.add(cometOrbit);
export const comet = new THREE.Mesh(new THREE.SphereGeometry(11, 16, 16), new THREE.MeshBasicMaterial({ color: 0xddf3ff }));
comet.position.set(2900, 0, 0);
const cometHalo = new THREE.Sprite(new THREE.SpriteMaterial({ map: makeGlowTexture('220,240,255', '90,170,255'), blending: THREE.AdditiveBlending, transparent: true, depthWrite: false }));
cometHalo.scale.set(210, 210, 1); comet.add(cometHalo);
cometOrbit.add(comet);

export const tailLen = 100;
export const tailPositions = new Float32Array(tailLen * 3);
export const tailGeo = new THREE.BufferGeometry();
tailGeo.setAttribute('position', new THREE.BufferAttribute(tailPositions, 3));
const tailMat = new THREE.PointsMaterial({ color: 0x99ddff, size: 22, transparent: true, opacity: 0.7, blending: THREE.AdditiveBlending, depthWrite: false, sizeAttenuation: true });
const cometTail = new THREE.Points(tailGeo, tailMat);
scene.add(cometTail);
export const cometWorld = new THREE.Vector3();
