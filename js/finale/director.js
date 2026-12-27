// director.js — notices you squeezing the Sun, and plays the film that follows, act by act.
//
// Each act is a file in this folder whose create function returns
//   { scene, camera, enter(ctx), update(t, dt, ctx), leave() }      and maybe `painting`: work the graphics card can do ahead
// It is a generator that yields often, so that an act can be built a little at a time (`gradual` in helpers.js).
// The director owns everything they share: the running order, cuts and dissolves, the lens (ctx.look),
// your hand (ctx.hand), the story (words.js), skipping, and getting back to the app at the end.

import * as THREE from 'three';
import { BASE_FOV, BLOOM, bloom, buildFlat, camera, composer, early, grade, holdPass, renderer, renderPass, scene } from '../scene.js';
import { atlas, state, HOME } from '../state.js';
import { planets, shared, sky, updateBodies } from '../bodies.js';
import { cast, emptyRow, sit, warmUp } from '../studio.js';
import { homeShot, isFlying } from '../camera.js';
import { holdingSun, on, pointer, release } from '../interaction.js';
import { goBack, onUI, updateUI } from '../ui.js';
import { surfaceMode } from '../surface.js';
import { tryOut } from '../tryout.js';
import { CLOSE_SECONDS, handReady, title, updateTitle } from '../title.js';
import { soundOutput } from '../sound.js';
import { clamp, damp, gradual, mix, reducedMotion } from '../helpers.js';
import { setCrush, setPull, shiver } from './crush.js';
import { bump, quality, random, smooth, stages } from './kit.js';
import { CUES, DISSOLVE, GIVES, HOLD_DELAY, HOLD_SECONDS, LET_GO_SECONDS, later, ORDER, SHORT_STORY, STORY } from './timeline.js';
import { story, tell } from './words.js';
import { createSupernova } from './supernova.js';
import { createBlackhole } from './blackhole.js';
import { createInside } from './inside.js';
import { createZoomout } from './zoomout.js';
import { createGenesis } from './genesis.js';
import { createScore } from './score.js';

const making = Object.fromEntries(Object.entries({ supernova: createSupernova, blackhole: createBlackhole, inside: createInside, zoomout: createZoomout, genesis: createGenesis }).map(([name, make]) => [name, gradual(make)]));
// With Reduce Motion on, the film leaves out the explosion, the fall and the tunnel, and fades between still shots
const QUIET = [{ act: 'blackhole', from: CUES.blackhole.hero, to: CUES.blackhole.cross }, { act: 'zoomout', from: CUES.zoomout.live, to: Infinity }];
const QUIET_SPEED = 0.7;   // and slowly, so there is time to read
const SKIP_SECONDS = 0.35, RETURN_SECONDS = 0.9, IDLE_SECONDS = 1.5;
const acts = {};
const act = name => acts[name] ??= making[name].finish();

let film = null;      // what's playing: { name, act, t, last }, or null
let opening = null;   // the planets being born behind the title and the opening shot: { t, going }
let squeeze = 0, back = 0, score = null, frame = 0.016;
let sprung = 9;       // seconds since you let the Sun go

// --- What an act is given every frame ---------------------------------------------------
// ctx.look starts from these values each frame, so an act only sets what it wants to change.
const look = { flash: new THREE.Vector4(), shock: new THREE.Vector4(), pinch: new THREE.Vector3(), flare: new THREE.Vector3() };
function neutral() {
    look.flash.set(1, 1, 1, 0);        // a colour over everything (HDR, before the film curve), and how much of it
    look.shock.set(.5, .5, 0, 0);      // a ring of bent light: x and y on screen (0..1), radius in screen heights, strength
    look.pinch.set(.5, .5, 0);         // the picture pulled in towards a point: x, y, strength
    look.flare.set(.5, .5, 0);         // the lens flare: x, y, strength
    look.bars = 1; look.warp = 0;      // letterbox, 0..1; radial blur, 0..1
    look.bloom = BLOOM.strength; look.glow = BLOOM.radius;   // glow around anything brighter than 1, and how far it spreads
    look.exposure = 1; look.drain = 0; look.black = 0;       // brightness; loss of colour; fade to black
    look.shake = 0;                    // camera shake, 0..1
}
export const ctx = {
    look,
    // Your hand, or a stand-in that follows the mouse. 21 MediaPipe landmarks as x, y, z: x right, y up, z towards
    // you, the middle of the palm at 0 and the distance from wrist to middle knuckle 1.
    hand: { points: new Float32Array(63), x: 0, y: 0, grip: 0, live: false },
    steer: { x: 0, y: 0 },   // where you're pointing, eased, -1..1: for a little parallax
    grasp: 0,                // the hand closing on the universe, 0..1 (zoomout only)
    opening: false,          // genesis only: playing behind the title and opening shot instead of in the film
    time: 0,
};

function readHand(dt) {
    const from = state.hand, out = ctx.hand, aspect = innerWidth / innerHeight, w = from.points[0], m = from.points[9];
    const long = Math.hypot((m[0] - w[0]) * aspect, m[1] - w[1]) || 1, x = (w[0] + m[0]) / 2, y = (w[1] + m[1]) / 2, k = 1 - Math.exp(-24 * dt);
    out.live = from.tracked;
    for (let i = 0; i < 21; i++) {
        const p = from.points[i], o = i * 3;
        // A stand-in hand is never quite still
        const alive = out.live ? 0 : .02 * (i % 4 === 0 ? 1.6 : 1) * (i > 0 ? 1 : 0), s = ctx.time * .9 + Math.floor((i - 1) / 4) * .8;
        out.points[o] += ((p[0] - x) * aspect / long + alive * Math.sin(s) - out.points[o]) * k;
        out.points[o + 1] += ((p[1] - y) / long + alive * Math.sin(s * .7 + 1) - out.points[o + 1]) * k;
        out.points[o + 2] += (-p[2] / long * (out.live ? 1.6 : 1) + alive * Math.cos(s * .8) - out.points[o + 2]) * k;
    }
    const here = out.live || pointer.visible;
    out.x = damp(out.x, here ? pointer.x : 0, 6, dt); out.y = damp(out.y, here ? pointer.y : 0, 6, dt);
    out.grip = damp(out.grip, out.live ? from.grip : pointer.pressed || pointer.shut ? 1 : 0, 9, dt);
    ctx.steer.x = damp(ctx.steer.x, here ? pointer.x : 0, 2.2, dt); ctx.steer.y = damp(ctx.steer.y, here ? pointer.y : 0, 2.2, dt);
}

// --- Putting it on screen ---------------------------------------------------------------
const wobble = random(7), phase = Array.from({ length: 6 }, () => wobble() * 100);
function shake(view, k) {
    const t = ctx.time, n = (i, hz) => Math.sin(t * hz + phase[i]) * .6 + Math.sin(t * hz * 1.83 + phase[i] * 2.1) * .4;
    view.rotateX(n(0, 31) * k * .016); view.rotateY(n(1, 27) * k * .016); view.rotateZ(n(2, 19) * k * .011);
    view.updateMatrixWorld();
}
function apply(view) {
    grade.flash.value.copy(look.flash); grade.shock.value.copy(look.shock); grade.pinch.value.copy(look.pinch);
    grade.exposure.value = look.exposure; grade.drain.value = look.drain; grade.fade.value *= 1 - clamp(look.black);
    bloom.strength = look.bloom; bloom.radius = look.glow;
    if (film) { grade.bars.value = look.bars; grade.warp.value = look.warp; grade.sun.value.copy(look.flare); grade.passage.value.set(0, 0, 0); grade.earthLook.value = 0; }
    if (look.shake > 0 && !reducedMotion) shake(view, look.shake);
}

// Draw the heavy pictures smaller if this computer can't keep up. In steps, because each new size needs new buffers
let pace = 1;
function keepPace(dt) {
    frame = damp(frame, dt, 1.5, dt);
    if (frame > 1 / 45) pace = Math.max(.4, pace * (1 - .35 * dt));
    else if (frame < 1 / 57) pace = Math.min(1, pace * (1 + .08 * dt));
    if (Math.abs(pace - quality.scale) > .07 || pace === 1) quality.scale = pace;
}

// --- How to get out ----------------------------------------------------------------------
// Said at the start, and whenever you move the mouse or touch the screen. You can press it too: a phone has no Esc
const skipHint = document.getElementById('film_skip');
function hint(t) {
    const how = pointer.source === 'hand' ? 'Tap thumb to middle finger to skip' : pointer.touch ? 'Tap here to skip' : 'Esc to skip'; if (skipHint.textContent !== how) skipHint.textContent = how;
    const stay = pointer.touch ? 2600 : 900, moved = pointer.source === 'mouse' ? 1 - smooth(stay, stay + 1000, performance.now() - pointer.lastInput) : 0;
    const clear = Math.max(film.first ? bump(2.8, 3.4, 7, 8, t) : 0, film.total > 1.5 ? moved : 0) * (1 - look.black);
    skipHint.style.opacity = clear.toFixed(3); if (skipHint.inert !== clear < .3) skipHint.inert = clear < .3;
}
skipHint.addEventListener('click', goBack);

// --- Playing it -------------------------------------------------------------------------
// The first act takes over from your hand in mid-squeeze, so the lens eases from where that left it
const CARRY_SECONDS = 0.45, EASED = ['exposure', 'drain', 'shake', 'bloom', 'glow'];
const carried = { pinch: new THREE.Vector3(), shock: new THREE.Vector4() };
function carry() { carried.pinch.copy(look.pinch); carried.shock.copy(look.shock); EASED.forEach(k => { carried[k] = look[k]; }); }
function handOver(t, dt) {
    const k = smooth(0, CARRY_SECONDS, t), { silence, bang } = CUES.supernova, jolt = shared.jolt.value;
    if (k < 1) {
        EASED.forEach(name => { look[name] = mix(carried[name], look[name], k); });
        look.pinch.lerpVectors(carried.pinch, look.pinch, k);
        if (!look.shock.w) look.shock.copy(carried.shock).setZ(jolt.y * 1.5).setW(carried.shock.w * (1 - k));
    }
    jolt.y += dt; setPull(t < bang ? 1 + .6 * smooth(0, silence, t) : 0);   // everything still on its way in goes in, and by the bang it's gone
}
export const playing = () => film?.name ?? null;
function enter(name, extra = {}) {
    const next = act(name);
    film?.act.leave();
    film = { name, act: next, t: 0, total: film?.total ?? 0, first: !film, leaving: film?.leaving, ...extra };
    renderPass.scene = next.scene; renderPass.camera = next.camera;
    ctx.grasp = 0; ctx.opening = pointer.shut = false;
    next.enter(ctx);
}
function begin() {
    release(true); endOpening(); carry(); sprung = 9;
    state.film = true; state.isSelectionMode = false; squeeze = 0; pointer.crush = 0;
    document.body.classList.add('filming'); document.body.classList.remove('crushing'); updateUI();
    if (reducedMotion) setCrush(0);
    orStop(() => reducedMotion ? enter(QUIET[0].act, { t: QUIET[0].from, shot: 0 }) : enter(ORDER[0]));
}
function finish() {
    film?.act.leave(); film = null; ctx.grasp = 0; pointer.shut = false;
    renderPass.scene = scene; renderPass.camera = camera; grade.hold.value = 0; holdPass.enabled = false;
    setCrush(0); setPull(0); shared.jolt.value.set(0, 9); skipHint.style.opacity = 0; skipHint.inert = true;
    Object.assign(state, HOME, { film: false, follow: 14 });
    homeShot(ctx.time, camera.position, new THREE.Vector3()); camera.fov = BASE_FOV; camera.updateProjectionMatrix();
    document.body.classList.remove('filming'); updateUI();
}
function stop() { finish(); back = 1; listen().stop(.4); return null; }
// If an act ever fails, you get the app back instead of a picture that never moves again
function orStop(work) { try { return work(); } catch (err) { console.error('The film stopped early.', err); return stop(); } }
// While you're holding the universe, "back" lets go of it, which starts the last act; anywhere else it leaves the film
onUI('skip', () => {
    if (!film || film.leaving) return;
    if (film.name === 'zoomout' && film.t > CUES.zoomout.live && !film.closing) film.closing = pointer.shut = true;
    else film.leaving = 1e-6;
});
on('miss', () => { if (film) film.clicked = true; });   // a click can begin and end between two frames

// How long the current act lasts, and what follows. zoomout waits for you to close your hand
function lengthOf(name) { return name === 'zoomout' ? Infinity : CUES[name].end; }
function waitForHand(dt) {
    const { hand, live, wait, grasp } = CUES.zoomout, clicked = (film.clicked || pointer.pressed) && !ctx.hand.live; film.clicked = false;
    if (film.name !== 'zoomout') return false;
    film.open ||= film.t > hand && ctx.hand.grip < .4;   // a hand that has been closed since the Sun has to open first, or you'd never see it
    if (film.t < live) return false;
    film.held = film.open && ctx.hand.grip > .6 ? (film.held ?? 0) + dt : 0;
    if (film.open && clicked || film.t > live + wait) pointer.shut = true;
    if (film.held > .25 || film.t > live + wait + .4) film.closing = true;   // you see the fist first, and wiggling your fingers doesn't end it
    if (film.closing) ctx.grasp = Math.min(1, ctx.grasp + dt / grasp);
    return ctx.grasp >= 1;
}

// Plays the film for one frame. Returns the camera it is looking through, or null when it isn't playing
export function playFinale(dt, time) { ctx.time = time; return film && orStop(() => play(dt, time)); }
function play(dt, time) {
    if (film.last) {   // the act before has drawn its final frame
        const next = film.next, from = film.from ?? 0;
        if (!next) { finish(); return null; }
        enter(next, { t: from, shot: film.shot }); grade.hold.value = DISSOLVE[next] && !reducedMotion ? 1 : 0;
    }
    neutral(); readHand(dt); keepPace(dt);
    const closed = waitForHand(dt), end = reducedMotion ? QUIET[film.shot].to : lengthOf(film.name);
    const t = film.t = Math.min(reducedMotion ? film.t + dt * QUIET_SPEED : later(film.name, film.t, dt), end); film.total += dt;
    const own = film.act.camera; own.aspect = innerWidth / innerHeight;
    if (!reducedMotion) film.act.update(t, dt, ctx);
    else {   // still shots: time barely moves, and each one fades in and out
        const shot = QUIET[film.shot]; film.act.update(shot.from === CUES.zoomout.live ? t : mix(shot.from, shot.from + .6, (t - shot.from) / (shot.to - shot.from)), dt * .15, ctx);
        neutral(); look.black = 1 - smooth(shot.from, shot.from + 1, t) * (end === Infinity ? 1 : 1 - smooth(end - 1, end, t)) * (1 - ctx.grasp);
    }
    if (film.act.scene === scene) { updateBodies(dt, time, null, false, -1, true); sky.position.copy(camera.position); }
    if (film.name === 'supernova') handOver(t, dt);
    if (film.leaving) { film.leaving += dt / SKIP_SECONDS; look.black = Math.max(look.black, clamp(film.leaving)); }
    apply(own); own.updateProjectionMatrix(); own.updateMatrixWorld();
    grade.hold.value = Math.max(0, grade.hold.value - dt / (DISSOLVE[film.name] || 1));
    const line = film.leaving || film.closing ? null : story(reducedMotion ? SHORT_STORY : STORY, film.name, t);
    tell(line, dt, 1 - look.black, line?.how?.[ctx.hand.live ? 'hand' : pointer.touch ? 'touch' : 'mouse']); hint(t); listen().play(film.name, t, ctx); rehearse(dt);

    if (film.leaving >= 1) return stop();
    if (t >= end || closed) {
        film.last = true;
        if (reducedMotion) { film.shot++; film.next = QUIET[film.shot]?.act; film.from = QUIET[film.shot]?.from; if (!film.next) back = 1; }
        else { film.next = ORDER[ORDER.indexOf(film.name) + 1]; if (DISSOLVE[film.next]) holdPass.enabled = true; }
    }
    return own;
}

// --- Squeezing the Sun, the opening, and coming back ------------------------------------
const middle = new THREE.Vector3(), JOLT_FADE = 5, WIDE_FOV = 78, SPRING_BACK = .14;
let given = 0, tightest = 0;   // how many times it has given way, and how far you got
export function squeezeSun(dt) {
    const pushing = !opening?.going && holdingSun() > HOLD_DELAY, was = squeeze, jolt = shared.jolt.value;
    squeeze = clamp(squeeze + (pushing ? dt / HOLD_SECONDS : -dt / LET_GO_SECONDS));
    pointer.crush = squeeze; jolt.y += dt; sprung += dt;
    neutral();
    if (opening) playOpening(dt);
    if (title.up) holdTitle(dt); else if (state.started && flash > 0) { flash = Math.max(0, flash - dt / FLASH_SECONDS); whiten(flash, 6); }
    if (squeeze > 0) {
        const k = squeeze * squeeze, steps = GIVES.filter(g => squeeze >= g).length;
        if (steps > given && pushing && !reducedMotion) jolt.set(mix(.45, 1, squeeze), 0);
        given = steps; tightest = pushing ? squeeze : tightest; sprung = 0;
        setCrush(squeeze);
        middle.set(0, 0, 0).project(camera); const x = middle.x / 2 + .5, y = middle.y / 2 + .5;
        if (!reducedMotion) {
            const kick = jolt.x * Math.exp(-jolt.y * JOLT_FADE);
            setPull(squeeze); shiver(squeeze, ctx.time);
            // The camera rushes in as the lens widens, so the Sun holds its place while everything behind it falls away
            const wide = mix(camera.fov, WIDE_FOV, k), closer = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) / Math.tan(THREE.MathUtils.degToRad(wide / 2));
            camera.position.multiplyScalar(closer * (1 - .025 * kick)); camera.fov = wide; camera.updateProjectionMatrix(); camera.updateMatrixWorld();
            look.shock.set(x, y, jolt.y * 1.5, .8 * jolt.x * Math.exp(-jolt.y * 3.6)); look.shake = .55 * k + .9 * kick; grade.warp.value = Math.max(grade.warp.value, .35 * kick);
            look.pinch.set(x, y, .26 * k + .14 * kick);
        }
        // The lens stops down as it burns brighter, so the rest of the world sinks into the dark
        look.exposure = mix(1, .55, k); look.drain = .2 * k; look.bloom = mix(BLOOM.strength, .42, k); look.glow = mix(BLOOM.radius, .7, k);
    } else if (was > 0) { given = 0; setPull(0); setCrush(0); }
    // Let go, and it springs back a little too big before it settles
    if (squeeze === 0 && sprung < 1.6 && !reducedMotion) setCrush(0, sprung > 1.5 ? 0 : tightest * SPRING_BACK * Math.exp(-sprung * 4.5) * Math.sin(sprung * 15));
    document.body.classList.toggle('crushing', squeeze > .06);
    if (back > 0) { back = Math.max(0, back - dt / RETURN_SECONDS); look.black = smooth(0, 1, back); }
    tell(pushing && !reducedMotion ? story(STORY, 'squeeze', squeeze) : null, dt, 1 - look.black);
    apply(camera);
    if (title.up) listen().play('title', ctx.time, { closing: title.closing, left: (1 - title.closing) * CLOSE_SECONDS }); else listen().crush(squeeze, pushing);
    if (squeeze >= 1) begin(); else if (!opening?.going) rehearse(dt);
}

// Behind the title the planets don't exist yet. When you begin, they are born while the camera pulls back.
// `loaded` resolves once the textures are in; what this returns resolves once the opening can play without a hitch.
// The graphics card meets everything it needs, the worlds in the dock as well, while the pictures are still on their way: a first visit has enough to wait for
export async function prepareOpening(loaded) {
    try {
        // What to draw so that it has been met. Each is done again for as long as it says there is more, and `meet` adds some once their shaders are built
        const plan = [() => small(scene, camera, true)], stamps = []; let building = 0, built;
        const meet = (built, ...draw) => { building++; built.then(() => { plan.push(...draw); }).catch(console.error).finally(() => { building--; }); };
        meet(buildFlat(), ...early.meet);
        if (reducedMotion) built = build([scene, camera]);
        else {
            const a = act('genesis'); ctx.opening = true; opening = { t: CUES.genesis.bang, going: false }; a.enter(ctx);
            waiting.splice(waiting.indexOf('genesis'), 1);
            built = shaders(a, true); stamps.push(...[.6, 1.4, 2.6, 4, 5.6, 7, 8.6].map(t => () => stamp(a, t, true)));
        }
        meet(built, ...stamps); meet(Promise.all([built, handReady]), plan[0]); meet(Promise.all([built, warmUp()]), ...cast.map(c => () => sit(c)), emptyRow);
        for (let heard = false, last = performance.now(); !state.started && (building || plan.length);) {
            const idle = !plan.length; if (!plan[0]?.()) plan.shift();
            const press = !heard && 'asked' in document.body.dataset; heard ||= press;   // you pressed a button already: time to say what it is waiting for
            if (press || idle || performance.now() - last > 12) { await breath(press ? 200 : 0); last = performance.now(); }
        }
        if (!state.started) composer.render(0);
        let come = false; const now = () => { come = true; }; loaded.then(now, now); await tryOut(() => !come);   // there is time while they are still coming in
        await loaded;
        // Each planet's pictures are big enough to hold up the frame it first appears in
        if (!state.started) for (const { uniforms } of planets) for (const { value } of Object.values(uniforms)) if (value?.isTexture) renderer.initTexture(value);
    } catch (err) { console.error('The app starts without its opening.', err); endOpening(); }
    return loaded;
}
function playOpening(dt) {
    if (state.started) opening.going = true;
    if (opening.going) opening.t = later('opening', opening.t, dt * (state.isSelectionMode ? 2.5 : 1));   // you've already chosen somewhere to go: hurry up
    ctx.opening = true; acts.genesis.update(Math.min(opening.t, CUES.genesis.end), dt, ctx);
    if (opening.going) listen().play('genesis', opening.t, ctx);
    if (opening.t >= CUES.genesis.end) endOpening();
}
// The title's hand closing on the Sun: the light breaks out between its fingers, and then it is all there is
const FLASH_SECONDS = .45; let flash = 0;
const whiten = (k, power) => { look.flash.set(9, mix(3.4, 7.8, k), mix(.7, 6.2, k), k ** power); };   // it goes out through gold and orange
function holdTitle(dt) {
    updateTitle(dt, ctx.time); const c = title.closing, k = smooth(.25, .95, c);
    if (!title.up) { setCrush(0); setPull(0); }
    if (c > 0) {
        if (title.up) { setCrush(.92 * smooth(.1, .8, c)); setPull(k * .9); } look.shake = .8 * k; look.bloom = mix(BLOOM.strength, .6, k); look.glow = mix(BLOOM.radius, .8, k);
        look.pinch.set(.5, .5, .10 * k); flash = smooth(.84, 1, c); look.bloom += 1.6 * flash; look.glow = mix(look.glow, 1, flash); whiten(flash, 4);
    }
}
function endOpening() { if (!opening) return; opening = null; acts.genesis.leave(); ctx.opening = false; }

// Sound starts with the first click, so there may be nothing to play through yet
const silent = { crush() {}, play() {}, stop() {} };
function listen() { const to = score ? null : soundOutput(); if (to) score = createScore(to); return score ?? silent; }

// --- Getting ready ----------------------------------------------------------------------
// Building the acts and preparing their shaders takes a moment, so it is done a piece at a time behind the
// title, and after that while nothing is moving. If you're quicker than that, it carries on while the film plays.
const tiny = new THREE.WebGLRenderTarget(16, 16, { type: THREE.HalfFloatType, samples: 4 }), waiting = reducedMotion ? QUIET.map(shot => shot.act) : [...ORDER];
const TITLE_SECONDS = 2.2;   // how long the title has to itself first
const PHONE = matchMedia('(pointer: coarse)').matches;   // short of memory, so nothing is built until you squeeze the Sun
const breath = (ms = 90) => new Promise(done => setTimeout(done, ms));
let resting = 0, busy = false;
const closing = () => title.up && title.closing > 0;   // you have pressed a button, and the title's hand is closing on the Sun
const still = () => !closing() && !opening?.going && !atlas.waving && !isFlying() && !surfaceMode() && !state.isSelectionMode && !pointer.pressed && performance.now() - pointer.lastInput > IDLE_SECONDS * 1000;
function rehearse(dt) {
    resting = !state.started && !closing() || still() ? resting + dt : 0;
    const idle = !film && !squeeze, rested = resting >= (state.started ? .4 : TITLE_SECONDS); if (idle && rested) tryOut(() => calm(30));
    if (busy || !waiting.length || idle && (PHONE || !rested)) return;
    const name = waiting.shift(); busy = true;
    prepare(name).catch(err => console.warn('Could not prepare', name, err)).finally(() => { busy = false; });
}
const calm = async ms => { do await breath(ms); while ((state.started || closing()) && !film && !still()); return !film; };   // waits until nothing is moving. No: the film has begun
// Puts an act on for a moment, between two real frames, and then everything back as it was
function aside(a, asOpening, work) {
    const seat = camera.position.clone(), turn = camera.quaternion.clone(), fov = camera.fov, was = renderer.getRenderTarget();
    ctx.opening = asOpening; neutral();
    try { a.enter(ctx); return work(); }
    finally {
        a.leave(); neutral(); renderer.setRenderTarget(was);
        camera.position.copy(seat); camera.quaternion.copy(turn); camera.fov = fov; camera.updateProjectionMatrix(); camera.updateMatrixWorld();
        if (opening) { ctx.opening = true; acts.genesis.enter(ctx); }   // the title goes on as it was
    }
}
// The browser prepares these on other threads if it is asked ahead of time
function build(...list) {
    const was = renderer.getRenderTarget(); renderer.setRenderTarget(composer.renderTarget2);   // the buffer everything is drawn into. (The other is never used, so it never takes up memory.)
    const built = list.map(([s, c]) => renderer.compileAsync(s, c)); renderer.setRenderTarget(was); return Promise.all(built);
}
const shaders = (a, asOpening = false) => aside(a, asOpening, () => build([a.scene, a.camera], ...stages.splice(0)));
// From here on you may be looking, so each new thing gets a moment of its own: one that takes the card a frame or two is hard to see, but five in a row are not
async function prepare(name) {
    while (making[name].work()) await breath(12);
    const a = act(name), long = name === 'zoomout' ? CUES.zoomout.live + 2 : CUES[name].end, flat = [...stages];
    await breath(); if (film?.act !== a) await shaders(a);
    while (a.painting?.step()) await breath(30);
    for (const [stage, eye, target] of flat) if (target) { if (!await calm()) return; const was = renderer.getRenderTarget(); renderer.setRenderTarget(target); renderer.render(stage, eye); renderer.setRenderTarget(was); }
    for (const at of [.06, .2, .35, .5, .65, .8, .95]) for (let more = true; more;) { if (!await calm()) return; more = stamp(a, at * long, false, 1); }
}
const stamp = (a, t, asOpening = false, few = FEW) => aside(a, asOpening, () => {
    a.camera.aspect = innerWidth / innerHeight; a.update(t, 1 / 60, ctx);
    a.camera.updateProjectionMatrix(); a.camera.updateMatrixWorld();
    return small(a.scene, a.camera, false, few);
});
// A frame the size of a postage stamp, so the graphics card has met everything before it matters, whichever way the camera happens to look. It takes its
// time over each shader it hasn't met, and nothing else gets done meanwhile, so there are only a FEW of those in one go. Gives back whether there are more.
// `all`: only what it hasn't met, but also what is hidden, because that comes out when you touch something.
// SOME of each thing will do: half a million grains on a postage stamp are drawn on top of each other thousands of times over, and that takes the card longer than a whole frame
const FEW = 3, SOME = 96, met = new WeakSet();
function small(scene, camera, all = false, few = FEW) {
    const was = renderer.getRenderTarget(), before = [], whole = new Map(); let more = false;
    scene.traverse(o => { before.push([o, o.visible, o.frustumCulled, o.layers.mask]); o.frustumCulled = false; if (all) o.visible = true; });
    scene.traverseVisible(o => {
        const program = o.material && renderer.properties.get(o.material).currentProgram; if (!program) return;
        if (!o.geometry.attributes.position) { o.layers.mask = 0; return; }   // the title's hand, still on its way
        const known = met.has(program), now = !known && few > 0 && program.isReady(); if (now) { few--; met.add(program); }
        if (!known && !now) more = true; if (known ? all : !now) { o.layers.mask = 0; return; }
        const g = o.geometry; if (whole.has(g)) return;
        whole.set(g, [g.drawRange.count, g.instanceCount]); g.drawRange.count = Math.min(g.drawRange.count, SOME); if (g.isInstancedBufferGeometry) g.instanceCount = Math.min(g.instanceCount, SOME);
    });
    renderer.setRenderTarget(tiny); renderer.render(scene, camera); renderer.setRenderTarget(was);
    for (const [o, visible, choosy, mask] of before) { o.visible = visible; o.frustumCulled = choosy; o.layers.mask = mask; }
    for (const [g, [count, copies]] of whole) { g.drawRange.count = count; if (g.isInstancedBufferGeometry) g.instanceCount = copies; }
    return more;
}

// Jump to a moment in the film. Used for testing
export function seek(name, t = 0) {
    if (!film) { squeeze = 0; setCrush(1); neutral(); begin(); }
    if (film.name !== name) enter(name, { shot: Math.max(0, QUIET.findIndex(q => q.act === name)) });
    film.t = t; film.last = film.closing = pointer.shut = false; ctx.grasp = 0; grade.hold.value = 0;
}
