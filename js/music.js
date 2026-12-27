// music.js — the music of the spheres: every world has its own note, and your hand plays them.
//
// Kepler wrote in 1619 that each planet sings as it goes round the Sun, the faster the higher. So Mercury rings highest here and
// Neptune lowest, in a scale whose notes sound right in any order: sweep along the worlds, or along the dock, and you play a tune.
// Closing your fingers on a world tunes in to its note, and stroking a world makes it sing like the rim of a glass. All of it is
// as quiet as the rest of the sound, and goes through the same volume and mute button. The film has its own score (finale/score.js).

import { soundOutput } from './sound.js';
import { atlas, state } from './state.js';
import { SUN_INDEX } from './bodies.js';
import { on, pointer } from './interaction.js';
import { isFlying } from './camera.js';
import { readSurfaceSound, surfaceMode } from './surface.js';
import { touching } from './worlds/kit.js';
import { clamp, damp, easeInOut } from './helpers.js';

const LOWEST = 392, STEPS = [0, 2, 4, 7, 9];   // Neptune's note, a G, and the five notes of the scale, in semitones above it
const BELL = [[1, 1, 1.5], [1.0035, .6, 1.5], [2.756, .26, .45], [5.404, .09, .16]];   // what a bell is made of: how high each part is, how loud, and how many seconds it rings. The first two beat slowly against each other
const LOUD = .05, SUNG = .035, AGAIN_MS = 260, SOONEST_MS = 55, LYING_MS = 1500;   // how loud a bell is and a stroked world, how long before the same world rings again, the least time between any two, and how long a mouse lies still before the worlds that drift under it are silent

export const note = step => LOWEST * 2 ** (Math.floor(step / 5) + STEPS[(step % 5 + 5) % 5] / 12), stepOf = i => i === SUN_INDEX ? -5 : 7 - i;

let room = null;
function build({ ctx, out, noise }) {
    const gain = (level, to) => { const g = ctx.createGain(); g.gain.value = level; if (to) g.connect(to); return g; };
    // The dark between the worlds: two echoes that answer each other from left and right, each duller than the last
    const both = ctx.createChannelMerger(2), left = ctx.createDelay(1), right = ctx.createDelay(1), far = gain(.45), near = gain(1, out);
    left.delayTime.value = .29; right.delayTime.value = .43; both.connect(out); far.channelCount = 1; far.channelCountMode = 'explicit'; far.connect(left);
    for (const [from, to, side] of [[left, right, 0], [right, left, 1]]) { const dull = ctx.createBiquadFilter(); dull.frequency.value = 2100; from.connect(dull).connect(gain(.5, to)); dull.connect(both, 0, side); }
    near.connect(far);
    // A finger on the rim of a glass: two pure notes, a breath of air, and a hum an octave below for the storm that winds up under a finger held still
    const glass = gain(0, near), low = gain(0, near), breath = ctx.createBufferSource(), air = ctx.createBiquadFilter(), tones = [[1, 1, glass], [2.004, .22, glass], [.5, 1, low]].map(([ratio, level, to]) => {
        const tone = ctx.createOscillator(); tone.connect(gain(level, to)); tone.start(); return { tone, ratio };
    });
    breath.buffer = noise; breath.loop = true; air.type = 'bandpass'; air.Q.value = 9; breath.connect(air).connect(gain(.5, glass)); breath.start();
    return { ctx, near, glass: glass.gain, low: low.gain, tune: hz => { for (const { tone, ratio } of tones) tone.frequency.setTargetAtTime(hz * ratio, ctx.currentTime, .05); air.frequency.setTargetAtTime(hz * 2, ctx.currentTime, .05); }, hz: 0 };
}

// One bell. big = how big the thing that rings is: big ones ring longer. soft = seconds it takes to come up
function ring(step, loud, { big = .3, wait = 0, soft = .004, side = 0 } = {}) {
    const { ctx, near } = room, at = ctx.currentTime + wait, place = ctx.createStereoPanner(); place.pan.value = clamp(side, -1, 1) * .6; place.connect(near);
    for (const [ratio, level, seconds] of BELL) {
        const tone = ctx.createOscillator(), g = ctx.createGain(), ends = at + soft + seconds * (.7 + 1.6 * big);
        tone.frequency.value = note(step) * ratio; g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(loud * LOUD * level, at + soft); g.gain.exponentialRampToValueAtTime(1e-5, ends);
        tone.connect(g).connect(place); tone.start(at); tone.stop(ends);
    }
}

const BIG = [.1, .3, .3, .2, 1, .9, .6, .6, 1.3], STARS = .35;   // the last: how big a constellation rings
let last = null, lastAt = -1e9;
// One bell for whatever wants it: the constellations ring in the same room (js/atlas/sounds.js). While the sound is off they would pile up, and all ring at once when it comes back
export function bell(...note) { if (room && room.ctx.state === 'running') ring(...note); }
export const hall = () => (room && room.ctx.state === 'running' && !document.hidden ? room : null);   // the room itself, for what sings on and on
function chime(who, step, big) {
    const now = performance.now(); if (now - lastAt < (who === last ? AGAIN_MS : SOONEST_MS)) return;
    last = who; lastAt = now; bell(step, 1, { big, side: pointer.x });
}
// What you point at has a note if it is a world, out there or in the dock (its places are in the order of the planets, with the Sun first), if it is a constellation, or if it
// carries one: the constellations' own place in the dock (js/atlas/atlas.js), a light of the tutorial (js/tutorial.js). Gives [who it is, its step, how big it rings], or null
const dock = document.getElementById('dock');
function under({ type, index, id, el }) {
    if (type === 'figure') return [id, atlas.note(id), STARS]; const { note } = el?.dataset ?? {}; if (note) return [note, +note, STARS];
    const at = el ? [...dock.querySelectorAll('.world')].indexOf(el) : index + 1, i = at > 0 ? at - 1 : at ? -1 : SUN_INDEX; return i < 0 ? null : [i, stepOf(i), BIG[i]];
}
export const noteUnder = over => under(over)?.[1] ?? null;
const sound = over => { const it = under(over); if (it) chime(...it); };
on('over', over => { if (!state.film && over.type !== 'figure' && performance.now() - pointer.lastInput < LYING_MS) sound(over); });
dock.addEventListener('pointerover', e => { const el = e.target.closest('.world'); if (el && !el.contains(e.relatedTarget) && e.pointerType === 'mouse') sound({ el }); });

const TOUCHES_AT = .86;   // how far along a dive is when you feel the ground coming
let visiting = -1, flying = false, down = false, stroke = 0, sung = 0; const was = touching.finger.value.clone(), ground = {};
export const singingFor = () => (room ? Math.max(0, sung - room.ctx.currentTime) : 0);   // how much longer the three notes of the world you have just chosen take, in seconds
export function updateMusic(dt) {
    const output = soundOutput(), playing = output && output.ctx.state === 'running' && !document.hidden;
    if (playing) room ??= build(output);
    const now = state.targetPlanet && !state.film ? state.currentIdx : -1, left = visiting, landed = flying && !isFlying();
    visiting = now; flying = isFlying(); readSurfaceSound(ground);
    const lands = ground.mode === 'landed' || ground.mode === 'diving' && ground.progress > TOUCHES_AT, touches = lands && !down; down = lands;
    const at = touching.finger.value, moved = touching.touch.value > .05 ? Math.min(at.angleTo(was) / Math.max(dt, .004), 4) : 0; was.copy(at); stroke = damp(stroke, moved, moved > stroke ? 9 : 3, dt);
    if (!room || !playing) return;

    // Off you go: three notes running up to the world you chose. Down again when you leave it. And a deep, slow one as you arrive.
    // The constellations have their own (js/atlas/sounds.js)
    if (now !== left && !state.film && !state.figure) { const to = stepOf(now >= 0 ? now : left), run = now >= 0 ? [-5, -3, 0] : [0, -2, -5]; run.forEach((d, k) => ring(to + d, now >= 0 ? .5 + .25 * k : .6 - .15 * k, { big: .7, wait: k * .085, soft: .008 })); sung = output.ctx.currentTime + .34; }
    if (landed && now >= 0) for (const d of [-5, -10]) ring(stepOf(now) + d, .8, { big: 1.8, soft: .5 });
    // It rings once more, all the way down, as you come to rest on it
    if (touches && now >= 0) [[-10, 1.1], [-5, .9], [0, .4]].forEach(([d, loud]) => ring(stepOf(now) + d, loud, { big: 1.8, soft: .3 }));

    // A world you stroke sings, higher towards its north. Closing fingers tune in to the note of the world they are about to choose
    const free = !state.film && !surfaceMode() && !state.sheet, over = free && pointer.over?.type === 'planet' && pointer.over.index !== now ? pointer.over.index : -1;
    const closing = over >= 0 && !pointer.pressed && pointer.source === 'hand' ? easeInOut(clamp((pointer.strength - .3) / .6)) : 0, touch = free && now >= 0 ? touching.touch.value : 0;
    const step = closing ? stepOf(over) : now >= 0 ? stepOf(now) - 5 + Math.round(at.y * 3) : null, hz = step === null ? room.hz : note(step) * (closing ? 1 - .06 * (1 - closing) : 1);
    if (Math.abs(hz - room.hz) > .01) { room.hz = hz; room.tune(hz); }
    const level = SUNG * Math.max(closing * closing * .6, touch * clamp(stroke / 1.4)), storm = SUNG * .8 * touch * clamp(Math.abs(touching.wakeAt.value[0].w) / 5);
    for (const [name, value] of [['glass', level], ['low', storm]]) { const v = value < 1e-4 ? 0 : value; if (v !== room[name + 'Was']) { room[name].setTargetAtTime(v, output.ctx.currentTime, .06); room[name + 'Was'] = v; } }
}
