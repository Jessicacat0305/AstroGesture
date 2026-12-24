// title.js — the title: a hand of night sky holds the Sun, and the planets go round it on their lanes. The tagline, made true.
//
// The Sun, the planets and their lanes are the app's own, only drawn in close (PLACES) for as long as the title is up. When you begin,
// the hand closes and everything goes into it with a flash. Behind that flash the app's opening starts (js/finale/director.js).

import * as THREE from 'three';
import { BASE_FOV, camera, renderer, scene } from './scene.js';
import { belt, cometOrbit, planets, sky } from './bodies.js';
import { onOrbit } from './orbits.js';
import { additive } from './space.js';
import { lamp } from './sun.js';
import { between, handMaterial, LINES, loadHand, poser, SKIN } from './title-hand.js';
import { clamp, damp, mix, reducedMotion } from './helpers.js';

const rad = THREE.MathUtils.degToRad, smooth = (a, b, x) => THREE.MathUtils.smoothstep(x, a, b), TAU = Math.PI * 2;
export const CLOSE_SECONDS = 1.15;       // from your press until the flash
const SPIN = .42;                        // how fast the innermost planet goes round, in radians a second
export const LOOK = {                    // the shot
    far: 1330, up: 27, above: 108,       // how far the camera stands from the Sun, how many degrees above it, and how high over it the camera looks
    hand: { size: 314, pitch: 43, yaw: -11, roll: 4, aside: -2, lift: 172, along: -.05 },   // how long the palm is; how it is held; and where the Sun is over it
    open: { fingers: [[45, -1, 15, 13], [-19, 29, 39, 27], [-6, 23, 37, 27], [11, 27, 39, 27], [29, 36, 42, 27]], wrist: 0, arm: -22, swing: 0 },
    fist: { fingers: [[26, 40, 44, 38], [-2, 64, 84, 50], [0, 66, 86, 50], [2, 68, 86, 50], [5, 70, 86, 50]], wrist: 4, arm: -18, swing: 0 },
    //  how far out, how big, and where: 0 is right of the Sun, 90 behind it, 180 left, 270 in front
    places: [[168, 9, 300], [222, 15, 176], [300, 19, 352], [398, 13, 148], [560, 54, 205], [760, 42, 30], [905, 27, 158], [1040, 24, 62]],
};
const START = LOOK.places.map(([, , at], i) => { const { node, peri } = planets[i].mesh.userData; return rad(at - node - peri); });

export const title = { up: true, closing: 0 };
let hand = null, then = null, clock = 0, leaning = 0;
const cradle = new THREE.Group(), steer = { x: 0, y: 0, tx: 0, ty: 0 }; scene.add(cradle);
if (!reducedMotion) addEventListener('pointermove', e => { steer.tx = e.clientX / innerWidth * 2 - 1; steer.ty = 1 - e.clientY / innerHeight * 2; }, { passive: true });

const uniforms = { bones: { value: Array.from({ length: 26 }, () => new THREE.Matrix4()) }, J: { value: Array.from({ length: 21 }, () => new THREE.Vector3()) }, milkyWay: { value: null },
    screen: { value: new THREE.Vector2() }, px: { value: 1 }, S: { value: 100 }, blaze: { value: 1 }, time: { value: 0 }, closing: { value: 0 }, figure: { value: 1 } };
const mesh = new THREE.Mesh(new THREE.BufferGeometry(), handMaterial(uniforms)); mesh.frustumCulled = false; mesh.renderOrder = -2; cradle.add(mesh);

// --- Dust: most of it in a thin disc round the Sun, the rest coming off the hand ---
const DISC = 7000, SHED = 4500;
const dust = new THREE.Points(new THREE.BufferGeometry(), new THREE.ShaderMaterial({ ...additive, uniforms,
    vertexShader: `attribute vec4 seed; uniform float time, px, closing; varying vec3 vC; ${SKIN}
void main(){ vec3 p; float light; vec3 tint; float t=time;
  if(seed.w<0.){   // the disc: each grain on a path of its own, quicker the nearer it is
    float r=mix(135.,1150.,pow(seed.x,1.25)), lane=.5+.5*sin(r*.083+sin(r*.021)*3.), turn=seed.y*${TAU.toFixed(4)}+t*${SPIN.toFixed(2)}*pow(r/160.,-1.5);
    float in1=closing*closing*(3.-2.*closing); in1=clamp(in1*1.5-seed.z*.3,0.,1.); r*=1.-in1*in1; turn+=in1*in1*3.;
    p=vec3(cos(turn)*r,(seed.z-.5)*r*.07*(1.-in1),-sin(turn)*r); light=(.10+1.5*pow(fract(seed.z*17.3),9.))*(.25+.75*lane)*mix(1.,.35,smoothstep(300.,1100.,r))*(1.-smoothstep(.85,1.,in1));
    tint=mix(vec3(1.5,.80,.32),vec3(.62,.78,1.25),smoothstep(230.,950.,r)); }
  else {           // off the skin it rises, and the Sun draws it in
    float life=fract(seed.w+t*(.055+.05*seed.y)); vec3 n; skinned(p,n); float away=life*life; vec3 to=-p; float far=length(to);
    p+=n*(3.+34.*away)+vec3(sin(t*.7+seed.x*40.),cos(t*.6+seed.y*40.),sin(t*.5+seed.z*40.))*9.*away+vec3(0.,70.*away,0.)+to*away*.16; p*=1.-closing*closing*.9;
    light=(.16+1.8*pow(seed.x,8.))*smoothstep(0.,.08,life)*pow(1.-life,1.4)*(1.-closing); tint=mix(vec3(.55,.72,1.3),vec3(1.4,.85,.42),smoothstep(420.,150.,far)); }
  light*=.65+.35*sin(t*(1.+3.*seed.x)+seed.y*50.);
  vC=tint*light; gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); gl_PointSize=px*(1.5+2.*pow(fract(seed.z*31.7),5.)); }`,
    fragmentShader: `varying vec3 vC; void main(){ vec2 q=gl_PointCoord*2.-1.; gl_FragColor=vec4(vC*exp(-dot(q,q)*2.6),1.); }` }));
dust.frustumCulled = false; dust.renderOrder = 3; cradle.add(dust);
function scatter(skin) {
    const n = DISC + SHED, seed = new Float32Array(n * 4), chance = THREE.MathUtils.seededRandom, all = { position: new Float32Array(n * 3), normal: new Float32Array(n * 3), joint: new Uint8Array(n * 4), share: new Float32Array(n * 4) }; chance(7);
    for (let i = 0; i < n; i++) {
        seed.set([chance(), chance(), chance(), i < DISC ? -1 : chance()], i * 4); if (i < DISC) continue;
        const from = Math.floor(chance() * skin.attributes.position.count); for (const name in all) { const { array, itemSize: k } = skin.attributes[name]; for (let j = 0; j < k; j++) all[name][i * k + j] = array[from * k + j]; }
    }
    for (const name in all) dust.geometry.setAttribute(name, new THREE.BufferAttribute(all[name], name === 'joint' || name === 'share' ? 4 : 3)); dust.geometry.setAttribute('seed', new THREE.BufferAttribute(seed, 4));
}

// Without the hand, the title still has its Sun and planets
export const handReady = loadHand().then(({ geometry, rest }) => { scatter(geometry); mesh.geometry = geometry; hand = poser(rest); uniforms.bones.value = hand.bones; }).catch(err => { scene.remove(cradle); console.warn('The title goes without its hand.', err); });

// --- The shot ---
// On a tall, narrow window the picture goes by its width instead of its height, so the hand always fits. Only the lens changes, so its photograph still fits as well (#dawn in css/app.css)
const NARROW = 18 / 25, lens = () => camera.aspect < NARROW ? 2 * Math.atan(Math.tan(rad(BASE_FOV / 2)) * NARROW / camera.aspect) / rad(1) : BASE_FOV;
export function titleShot(time, look) {
    const sway = reducedMotion ? 0 : smooth(0, 6, time), c = title.closing, near = c * c * (3 - 2 * c);   // it starts from still, as it is in the photograph
    const up = rad(LOOK.up + steer.y * -4.5 + sway * Math.sin(time * .19) * 1.1 - near * 6), round = rad(steer.x * 7 + sway * Math.sin(time * .13) * 2.2), far = LOOK.far * mix(1, .60, near);
    camera.position.set(Math.sin(round) * Math.cos(up), Math.sin(up), Math.cos(round) * Math.cos(up)).multiplyScalar(far);
    look.set(0, LOOK.above * (1 - near), 0); camera.fov = lens(); camera.updateProjectionMatrix(); camera.lookAt(look); camera.updateMatrixWorld();
}

const v = new THREE.Vector3(), size = new THREE.Vector2(), begins = document.querySelectorAll('#title button');
// Close the hand, and call back behind the flash. With Reduce Motion on it is simply gone
export function closeHand(done) { if (then) return; if (reducedMotion || !title.up) { leave(); return done(); } then = done; document.body.classList.add('closing'); }

export function updateTitle(dt, time, look) {
    if (!title.up) return;
    steer.x = damp(steer.x, steer.tx, 2.2, dt); steer.y = damp(steer.y, steer.ty, 2.2, dt); clock += dt * smooth(0, 3, time);   // the planets set off slowly, from where they are in the photograph
    if (then) title.closing = Math.min(1, title.closing + dt / CLOSE_SECONDS);
    const c = title.closing, pull = smooth(.05, .82, c), shut = smooth(0, .62, c);
    leaning = damp(leaning, [...begins].some(b => b.matches(':hover, :focus-visible')) ? 1 : 0, 5, dt);   // about to press? The fingers already know

    if (reducedMotion) belt.visible = cometOrbit.visible = false;   // otherwise they aren't born yet
    planets.forEach((p, i) => {
        const [out, big] = LOOK.places[i], k = out / p.orbit.a, u = p.uniforms, M = START[i] + (reducedMotion ? 0 : clock * SPIN * (out / 160) ** -1.5) + pull * pull * (2.4 + i * .12), in1 = 1 - pull ** 2.2 * .97;
        onOrbit(p.orbit, M, p.tilt.position).multiplyScalar(k * in1); p.position.copy(p.tilt.position);
        p.tilt.visible = p.path.visible = p.path.userData.quiet = true; p.tilt.scale.setScalar(big / p.mesh.userData.size * mix(1, .25, pull ** 3)); p.path.scale.setScalar(k * in1);
        u.molten.value = 0; if (p.moonOrbit) p.moonOrbit.scale.setScalar(1); if (p.ring) { p.ring.scale.setScalar(1); u.rings.value = 1; } u.near.value = smooth(8, 40, big);
        p.look.head.value = (M / TAU % 1 + 1) % 1; p.look.trail.value = .62 * (1 - pull); p.look.full.value = p.look.base.value = .30 * (1 - pull);
    });

    const h = LOOK.hand, live = reducedMotion ? 0 : smooth(0, 4, time) * (1 - shut), wave = (hz, at) => Math.sin(time * hz + at) * live;
    if (hand) {
        cradle.rotation.set(-rad(90 - h.pitch + steer.y * 5 + wave(.5, 0) * 1.2 - c * 8), rad(h.yaw + steer.x * 6), rad(h.roll - steer.x * 5 + wave(.37, 2) * 1.3), 'YXZ'); cradle.scale.setScalar(h.size);
        const pose = between(LOOK.open, LOOK.fist, [0, 1, 2, 3, 4].map(i => clamp(leaning * .13 + smooth(i * .02, .52 + i * .025, c))));   // the little finger last
        pose.fingers.forEach((f, i) => { const at = i * 1.1; f[1] += wave(.62, at) * 2.6; f[2] += wave(.62, at - .6) * 3.2; f[0] += wave(.41, at) * 1.1; });
        hand.set(pose); v.set(0, h.along * h.size, h.lift * mix(1, .62, shut) + wave(.5, 1) * 5).applyEuler(cradle.rotation); cradle.position.set(h.aside - v.x, -v.y, -v.z); cradle.updateMatrixWorld(true);
    }
    const squeeze = smooth(.42, .95, c); lamp.glare = .2; uniforms.blaze.value = 1 + .22 * leaning + 2.6 * squeeze; uniforms.closing.value = pull; uniforms.figure.value = 1 - .8 * shut; uniforms.time.value = time;
    renderer.getDrawingBufferSize(size); uniforms.screen.value.copy(size); uniforms.px.value = renderer.getPixelRatio(); uniforms.milkyWay.value = sky.children[0].material.map;
    const lensPx = size.y / 2 / Math.tan(rad(camera.fov / 2)); uniforms.S.value = h.size / camera.position.length() * lensPx;
    if (hand) [...LINES, 0].forEach((j, i) => { v.setFromMatrixPosition(hand.world[j]).applyMatrix4(cradle.matrixWorld).project(camera); uniforms.J.value[i].set((v.x + 1) / 2 * size.x, (v.y + 1) / 2 * size.y, v.z); });
    if (c >= 1) { leave(); then(); }
}
// Everything back where it belongs
export function leave() {
    if (!title.up) return; title.up = false; lamp.glare = 1; setTimeout(() => document.body.classList.remove('closing'), 500);   // the buttons wait until the flash is over
    for (const p of planets) { p.path.scale.setScalar(1); p.tilt.scale.setScalar(1); p.path.userData.quiet = false; }
    if (reducedMotion) belt.visible = cometOrbit.visible = true;
    camera.fov = BASE_FOV; camera.updateProjectionMatrix(); scene.remove(cradle);
    for (const o of [mesh, dust]) { o.geometry.dispose(); o.material.dispose(); }
}
