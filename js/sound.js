// sound.js — quiet procedural ambience, driven by the same cues as the picture.
import { grade } from './scene.js';
import { readSurfaceSound } from './surface.js';
import { state } from './state.js';
import { flight } from './camera.js';
import { damp, gradual } from './helpers.js';

const SETTINGS_KEY = 'astrogesture-sound';
const FADE_PLACE = .40, FOLLOW_CUE = .055, FADE_MUTE = .30, RING_OUT = 3; // seconds
const NOISE_SECONDS = 32, NOISE_SEAM_SECONDS = .12, NOISE_RATE = 48000, NOISE_SLICE = 20000;   // the last: samples worked out at a time
const PEAK_LIMIT = .70, LIMIT_KNEE = .53;
const SPACE_LEVEL = .018, FLIGHT_LEVEL = .55, PASSAGE_LEVEL = .75, MADE_ROOM = .25;   // the last: what is left of the rush of a flight while it makes room
const MARS_LEVEL = .68, MARS_GUST = .34, MARS_GRIT = .075;
const VENUS_LEVEL = 1.12, EARTH_BREEZE = .30, EARTH_BREAKER = .92;
const GIANT_LEVEL = .66;
const SUN_LEVEL = .78, SUN_ROAR = .35, SUN_CRACKLE = .035;
const THUNDER_DELAY_MIN = .5, THUNDER_DELAY_MAX = 2, THUNDER_LEVEL = 1.32;
const FLASH_EDGE = .08, FLASH_REARM = .015;
const RUB_LEVEL = .22, WHIRL_LEVEL = .36, SPARK_LEVEL = .5, THUMP_LEVEL = .42;   // what your finger and your feet do to the ground

// World kinds match the landing sites. Relative wind strength follows the weather there.
const MARS = 0, MERCURY = 1, SATURN = 2, VENUS = 3, EARTH = 4, JUPITER = 5, URANUS = 6, NEPTUNE = 7, SUN = 8;
const GIANT_WIND = { [SATURN]: .91, [JUPITER]: .78, [URANUS]: .65, [NEPTUNE]: 1 };

const button = document.getElementById('sound_btn');
const tip = document.getElementById('sound_tip');
const surface = {};
let muted = false, audio, muteTimer;
let flashHigh = false, sparks = 0, thumps = 0, place = null;
let fadeFrom = 0, fadeTo = 0, fadeStart = 0;
let roomUntil = 0, room = 1;
try { muted = localStorage.getItem(SETTINGS_KEY) === 'off'; } catch {}

const mix = (a, b, t) => a + (b - a) * t;
const unit = t => Math.min(1, Math.max(0, t));
const smooth = (a, b, t) => { const x = unit((t - a) / (b - a)); return x * x * (3 - 2 * x); };
const between = (a, b) => mix(a, b, Math.random());

function showSound() {
    button.setAttribute('aria-pressed', !muted);
    tip.textContent = muted ? 'Turn the sound on (M)' : 'Turn the sound off (M)';
}
showSound();

// The noise everything is made from is worked out while the textures load, so the first click doesn't wait for it
const noise = gradual(function* () {
    const frames = NOISE_SECONDS * NOISE_RATE, seam = Math.round(NOISE_SEAM_SECONDS * NOISE_RATE), data = new Float32Array(frames);
    const lowStep = 1 - Math.exp(-2 * Math.PI * 85 / NOISE_RATE);
    const midStep = 1 - Math.exp(-2 * Math.PI * 850 / NOISE_RATE);
    let low = 0, mid = 0;
    for (let i = 0; i < frames + seam; i++) {
        const white = between(-1, 1);
        low += (white - low) * lowStep;
        mid += (white - mid) * midStep;
        const sample = 2.5 * low + 1.05 * mid + .24 * white;
        // Overlap the ends so the low frequencies also loop smoothly.
        if (i < frames) data[i] = sample;
        else data[i - frames] = mix(sample, data[i - frames], (i - frames) / seam);
        if (i % NOISE_SLICE === 0) yield;
    }
    return data;
});
(function more() { if (noise.work()) setTimeout(more, 10); })();
// Asking which devices there are also wakes the browser's sound system, without holding anything up. Left asleep,
// it keeps the first click waiting for up to half a second
navigator.mediaDevices?.enumerateDevices().catch(() => {});

function loopBuffer(ctx) {
    const samples = noise.finish(), buffer = ctx.createBuffer(1, samples.length, NOISE_RATE);
    buffer.copyToChannel(samples, 0);
    return buffer;
}

function filter(ctx, input, type, hz, q) {
    const node = ctx.createBiquadFilter();
    node.type = type; node.frequency.value = hz; node.Q.value = q;
    input.connect(node);
    return node;
}

function voice(ctx, input, output) {
    const node = ctx.createGain();
    node.gain.value = 0;
    input.connect(node).connect(output);
    return { param: node.gain, last: 0 };
}

function ceiling(ctx) {
    const limiter = ctx.createWaveShaper(), curve = new Float32Array(1025);
    for (let i = 0; i < curve.length; i++) {
        const x = 2 * i / (curve.length - 1) - 1, magnitude = Math.abs(x);
        const room = PEAK_LIMIT - LIMIT_KNEE;
        curve[i] = magnitude <= LIMIT_KNEE ? x :
            Math.sign(x) * (LIMIT_KNEE + room * Math.tanh((magnitude - LIMIT_KNEE) / room));
    }
    limiter.curve = curve;
    return limiter;
}

function createSound(ctx) {
    const bus = ctx.createGain(), master = ctx.createGain();
    master.gain.value = 0;
    bus.connect(ceiling(ctx)).connect(master).connect(ctx.destination);
    const buffer = loopBuffer(ctx), noise = ctx.createBufferSource();
    noise.buffer = buffer; noise.loop = true; noise.start();

    const tones = ctx.createGain(), drone = voice(ctx, tones, bus);
    for (const [hz, level] of [[49, .78], [73.4, .22]]) {
        const tone = ctx.createOscillator(), gain = ctx.createGain();
        tone.frequency.value = hz; gain.gain.value = level;
        tone.connect(gain).connect(tones); tone.start();
    }

    const bass = filter(ctx, noise, 'highpass', 28, -.7);
    const low = filter(ctx, bass, 'lowpass', 110, -.7);
    const air = filter(ctx, noise, 'bandpass', 670, .7);
    const grain = filter(ctx, noise, 'bandpass', 1850, .8);
    const whistle = filter(ctx, noise, 'bandpass', 590, 3.1);
    const travel = filter(ctx, noise, 'bandpass', 820, .65), rub = filter(ctx, noise, 'bandpass', 3400, .45), whirl = filter(ctx, noise, 'bandpass', 300, 1.9);
    const thunderBus = ctx.createGain(), thunder = voice(ctx, thunderBus, bus);
    return { ctx, bus, master: master.gain, output: master, buffer, drone, thunderBus, thunder,
        rub: voice(ctx, rub, bus), whirl: voice(ctx, whirl, bus), whirlHz: { param: whirl.frequency, last: 300 },
        low: voice(ctx, low, bus), lowHz: { param: low.frequency, last: 110 },
        air: voice(ctx, air, bus), grain: voice(ctx, grain, bus),
        whistle: voice(ctx, whistle, bus), whistleHz: { param: whistle.frequency, last: 590 },
        travel: voice(ctx, travel, bus), travelHz: { param: travel.frequency, last: 820 } };
}

function updatePlayback() {
    if (!audio) return;
    const { ctx, master } = audio;
    clearTimeout(muteTimer);
    const now = ctx.currentTime, target = muted || document.hidden ? 0 : 1;
    if (fadeTo !== target) {
        // Keep the ramp continuous even if the button is pressed halfway through it.
        const current = mix(fadeFrom, fadeTo, unit((now - fadeStart) / FADE_MUTE));
        master.cancelScheduledValues(now);
        master.setValueAtTime(current, now);
        master.linearRampToValueAtTime(target, now + FADE_MUTE);
        fadeFrom = current; fadeTo = target; fadeStart = now;
    }
    if (document.hidden) ctx.suspend().catch(() => {});
    else if (!muted) ctx.resume().catch(() => {});
    else if (ctx.state === 'running' && fadeFrom > 0 && now < fadeStart + FADE_MUTE) {
        // It runs on in silence for a little, so that notes still to come don't wait and ring when the sound comes back.
        muteTimer = setTimeout(() => {
            if (muted) ctx.suspend().catch(() => {});
        }, (fadeStart + RING_OUT - now) * 1000);
    } else ctx.suspend().catch(() => {});
}

export function startSound() {
    if (audio) return;
    const Context = window.AudioContext ?? window.webkitAudioContext;
    if (!Context) return;
    audio = createSound(new Context());
    updatePlayback();
}

// Where the film's score plays: through the same volume, mute button and all. Null until there is sound
export const soundOutput = () => audio && { ctx: audio.ctx, out: audio.output, noise: audio.buffer };

// For so many seconds the rush of a flight sinks, so that a few notes can be heard over it (js/answers.js)
export function makeRoom(seconds) { if (audio) roomUntil = Math.max(roomUntil, audio.ctx.currentTime + seconds); }

// Returns whether it is on now
export function toggleSound() {
    muted = !muted;
    try { localStorage.setItem(SETTINGS_KEY, muted ? 'off' : 'on'); } catch {}
    showSound();
    updatePlayback();
    return !muted;
}
document.addEventListener('visibilitychange', updatePlayback);
// Browsers only let sound start with a press, Safari only during it. The title's music waits for the first one, anywhere;
// and a button pressed before the app was ready comes too late, so the next press starts it
for (const press of ['click', 'keydown']) document.addEventListener(press, () => { if (audio && audio.ctx.state !== 'running') updatePlayback(); }, true);

function aim(voice, value, now, seconds = FADE_PLACE) {
    if (voice.last === value) return;
    voice.param.setTargetAtTime(value, now, seconds);
    voice.last = value;
}

function thunderRoll(now) {
    const { ctx, buffer, thunderBus } = audio;
    const start = now + between(THUNDER_DELAY_MIN, THUNDER_DELAY_MAX);
    const source = ctx.createBufferSource(), envelope = ctx.createGain();
    source.buffer = buffer; source.playbackRate.value = between(.59, .78);
    filter(ctx, source, 'bandpass', 86, .67).connect(envelope).connect(thunderBus);
    const gain = envelope.gain, level = THUNDER_LEVEL * between(.77, 1);
    gain.setValueAtTime(0, start);
    gain.linearRampToValueAtTime(level, start + .24);
    gain.linearRampToValueAtTime(level * .40, start + .81);
    gain.linearRampToValueAtTime(level * .58, start + 1.26);
    gain.exponentialRampToValueAtTime(level * .004, start + 4.2);
    gain.linearRampToValueAtTime(0, start + 4.5);
    source.start(start, between(0, NOISE_SECONDS - 5));
    source.stop(start + 4.5);
}

// A moment of noise: a crackle, or a puff of dust
function burst(start, type, hz, q, level, rise, fall) {
    if (level <= 0) return;   // no curve leads down from nothing
    const { ctx, buffer, bus } = audio, source = ctx.createBufferSource(), envelope = ctx.createGain(), gain = envelope.gain;
    source.buffer = buffer; filter(ctx, source, type, hz, q).connect(envelope).connect(bus);
    gain.setValueAtTime(0, start); gain.linearRampToValueAtTime(level, start + rise); gain.exponentialRampToValueAtTime(level * .003, start + rise + fall);
    source.start(start, between(0, NOISE_SECONDS - 5)); source.stop(start + rise + fall);
}
function thump(now, force) {
    if (force <= 0) return;
    const { ctx, bus } = audio, tone = ctx.createOscillator(), envelope = ctx.createGain(), gain = envelope.gain, level = THUMP_LEVEL * force;
    tone.connect(envelope).connect(bus); tone.frequency.setValueAtTime(74, now); tone.frequency.exponentialRampToValueAtTime(36, now + .22);
    gain.setValueAtTime(0, now); gain.linearRampToValueAtTime(level, now + .012); gain.exponentialRampToValueAtTime(level * .003, now + .42); tone.start(now); tone.stop(now + .45);
    burst(now, 'bandpass', 520, .5, level * .8, .03, 1.3);
}

export function updateSound(dt) {
    if (!audio) return;
    readSurfaceSound(surface);
    const { kind, mode, progress, rush, gust, flash, heard, hush } = surface;
    const { ctx } = audio, now = ctx.currentTime;
    const storm = mode === 'landed' && (kind === JUPITER || kind === SATURN);
    // Lightning has a second pulse, so latch one roll for the whole flash.
    const lightning = storm && !flashHigh && flash >= FLASH_EDGE;
    if (!storm || flash < FLASH_REARM) flashHigh = false;
    if (lightning) flashHigh = true;
    if (ctx.state !== 'running' || muted || document.hidden) return;
    if (lightning) thunderRoll(now);

    const settled = smooth(.51, 1, progress) * (1 - .8 * hush);   // it grows quiet as you look through the telescope
    const warp = mode ? 0 : Math.max(grade.warp.value, flight.rush);
    const slow = Math.sin(now * .61) * .65 + Math.sin(now * 1.37) * .35;
    const space = 1 - smooth(0, .68, progress);
    const quiet = state.film ? 0 : 1;   // the film has its own score
    aim(audio.drone, quiet * SPACE_LEVEL * space * (.88 + .12 * Math.sin(now * .16)), now,
        kind === MERCURY ? FOLLOW_CUE : FADE_PLACE);
    room = now < roomUntil ? damp(room, MADE_ROOM, 25, dt) : damp(room, 1, 3, dt);
    aim(audio.travel, quiet * room * (FLIGHT_LEVEL * warp + PASSAGE_LEVEL * rush), now, FOLLOW_CUE);
    aim(audio.travelHz, 700 + 850 * warp + 370 * rush, now, FOLLOW_CUE);
    aim(audio.thunder, storm ? 1 : 0, now);
    // A place says in `heard` what your finger does there: how fast it goes through something loose and how strong a whirlwind is, both 0 to 1. sparks and thumps count up, one for each
    const { rub = 0, whirl = 0 } = heard ?? {}; if (heard !== place) { place = heard; sparks = heard?.sparks; thumps = heard?.thumps; }   // what a place had counted before you came is not news
    aim(audio.rub, RUB_LEVEL * rub * settled, now, FOLLOW_CUE);
    aim(audio.whirl, WHIRL_LEVEL * whirl * settled * (1 + .30 * Math.sin(now * 4.6) + .16 * Math.sin(now * 7.1)), now, FOLLOW_CUE);
    aim(audio.whirlHz, 210 + 260 * whirl + 46 * Math.sin(now * 4.6) * whirl, now, FOLLOW_CUE);
    if (heard && heard.sparks > sparks) for (let i = 0, t = now; i < 3; i++, t += between(.008, .05)) burst(t, 'highpass', between(2600, 5200), .7, SPARK_LEVEL * between(.4, 1) * settled, .0006, between(.008, .03));
    if (heard && heard.thumps > thumps) thump(now, heard.force * settled);
    sparks = heard?.sparks ?? 0; thumps = heard?.thumps ?? 0;

    let low = 0, air = 0, grain = 0, whistle = 0, lowHz = 110, whistleHz = 590;
    if (kind === MARS) {
        low = MARS_LEVEL * (1 + .07 * slow) + MARS_GUST * gust;
        lowHz = 103 + 34 * gust;
        grain = MARS_GRIT * gust ** 3;
    } else if (kind === VENUS) {
        low = VENUS_LEVEL * (.94 + .09 * Math.sin(now * .34) + .06 * slow);
        lowHz = 86 + 9 * slow;
    } else if (kind === EARTH) {
        // The wave you see (js/landings/coast.js). It takes its time, breaks, then leaves a longer wash on the sand. flash: how far the night has come. Then the breeze drops
        const { wave: x = 0, big = 0 } = heard ?? {}, size = .66 + .34 * big;
        const swell = size * smooth(.08, .41, x) * (1 - smooth(.43, .98, x));
        const foam = size * smooth(.28, .43, x) * (1 - smooth(.44, .83, x));
        low = .23 + .46 * swell;
        air = EARTH_BREEZE * (1 - .5 * flash) + EARTH_BREAKER * swell;
        grain = .08 + .30 * foam;
        lowHz = 170;
    } else if (GIANT_WIND[kind]) {
        const speed = GIANT_WIND[kind], gustiness = 1 + .14 * slow + .05 * Math.sin(now * 2.3);
        low = 1.15 * GIANT_LEVEL * speed * gustiness;
        air = .65 * GIANT_LEVEL * speed * gustiness;
        whistle = .72 * GIANT_LEVEL * speed * (1 + .31 * slow);
        lowHz = 118 + 50 * speed;
        whistleHz = 350 + 350 * speed + 45 * slow;
    } else if (kind === SUN) {
        // gust: how tightly its field is wound up. flash: how much of a flare there is
        low = SUN_LEVEL * (1 + .11 * slow + .35 * gust);
        lowHz = 174 + 60 * gust;
        air = SUN_ROAR * (.93 + .18 * slow + .5 * gust + 1.1 * flash);
        grain = SUN_CRACKLE * (1 + 2 * Math.max(0, Math.sin(now * 2.7) * Math.sin(now * 4.1)) + 3 * flash);
    }
    const follow = kind === MARS ? FOLLOW_CUE : FADE_PLACE;
    // Progress blends both directions. Keep the weather response quicker than the place fade.
    aim(audio.low, low * settled, now, follow);
    aim(audio.lowHz, lowHz, now, follow);
    aim(audio.air, air * settled, now);
    aim(audio.grain, grain * settled, now, follow);
    aim(audio.whistle, whistle * settled, now);
    aim(audio.whistleHz, whistleHz, now);
}
