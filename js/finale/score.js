// score.js — the music and sound of the title, the opening and the film, made live with Web Audio. No recordings.
//
// Key of D. One motif, D A G D and then a last note that keeps changing: E after the supernova (a question),
// F natural at the black hole (grief), and F sharp, for the first time, when the universe turns out to be your hand.
// Its suspended chord waits the whole of the pull back for that note. The planets are then born on the same tune.
//
// How it works. Every frame each act says which held sounds belong to this moment ("hold") and how they
// should be now ("aim"); any that isn't asked for again fades and is freed. Things that strike are listed by time in
// `events`. So a moment can be jumped to, and nothing has to remember where the film was.

import { clamp, mix } from '../helpers.js';
import { bump, ramp, random, smooth } from './kit.js';
import { CUES, GIVES, howLong, speed } from './timeline.js';

const LEVEL = .4;                     // the whole score, before it is evened out
const KNEE = .55, CEILING = .82;      // louder than the first bends, and nothing passes the second
const HALL_SECONDS = .85, TAIL_SECONDS = 4;   // the dense part of the hall, and how long it goes on dying away
const TAIL = [.293, .371, .433, .541];           // seconds: the echoes that carry it on, crossing over so no beat is heard
const LEAD = .012;                    // seconds. Sounds are placed this far ahead so none begins in the past
const JUMP = .4, GRACE = .3;          // a bigger step than this is a seek; events this recent are still played after one
const SEEK_FADE = .2, REST_SECONDS = 7;
const TITLE_LEVEL = .6;               // the title: something to read by
const OPENING_LEVEL = .5;             // the app's opening is the first thing anyone hears: smaller than the film
const REVOLUTIONS = 2;                // how often the falling gas goes round your head as the ring lights
const HEART_SECONDS = .98;            // a calm human pulse
const OPEN = 20000;                   // Hz: ears that hear everything

const NOTES = { C: -9, D: -7, E: -5, F: -4, G: -2, A: 0, B: 2 }, known = {};
const hz = name => known[name] ??= 440 * 2 ** ((NOTES[name[0]] + (name[1] === '#' ? 1 : name[1] === 'b' ? -1 : 0)) / 12 + (+name.at(-1) - 4));
const glide = (a, b, k) => a * (b / a) ** clamp(k);   // from a to b in equal musical steps
const forever = Infinity;

// --- The music -----------------------------------------------------------------------------
// Held notes: [note, from, to, loudness]
const nova = CUES.supernova, hole = CUES.blackhole, deep = CUES.inside, far = CUES.zoomout, dawn = CUES.genesis;
const spread = (from, to, steps) => steps.map(k => mix(from, to, k));
const line = (names, times, end, loud = 1) => names.map((n, i) => [n, times[i], times[i + 1] ?? end, loud]);

const NEBULA_TIMES = spread(nova.nebula, nova.end, [.05, .2, .35, .5, .66]);
const NEBULA_TUNE = ['D4', 'A4', 'G4', 'D5', 'E5'];
const NEBULA_PAD = [['D3', nova.nebula, nova.end, .8], ['A3', nova.nebula, nova.end, .6], ['D2', nova.nebula, nova.end, .7]];

const HERO_TIMES = [...spread(hole.hero, hole.cross, [0, .24, .48, .72]), hole.cross];
const HERO_TUNE = ['D4', 'A4', 'G4', 'D5', 'F5'], TURN = HERO_TIMES[2];
const chord = (names, from, to, loud = 1) => names.split(' ').map(n => [n, from, to, loud]);
const HERO_ORGAN = [
    ...chord('D2 A2', hole.ignite, hole.hero), ...chord('E3', mix(hole.ignite, hole.hero, .45), hole.hero, .8),
    ...chord('Bb1 F2 Bb2 F3 C4', hole.hero, TURN), ...chord('C2 G2 C3 E3 G3', TURN, hole.cross),
    ...chord('D2 A2 D3 F3 A3 E4', hole.cross, hole.plunge + .6)];
const HERO_LINE = line(HERO_TUNE, HERO_TIMES, hole.plunge + .4), HERO_LOW = line(['D3', 'A3', 'G3', 'D4', 'F4'], HERO_TIMES, hole.plunge + .4, .8);

const TUNNEL_ROOTS = [0, 3, -2, 5];   // semitones above D for each world the tunnel passes
const TUNNEL_CHORDS = ['D2 A2 D3', 'F2 C3 F3', 'C2 G2 C3', 'G2 D3 G3'];
const TUNNEL_PAD = TUNNEL_CHORDS.flatMap((c, i) => chord(c, mix(deep.open, deep.worlds, i / 4), mix(deep.open, deep.worlds, (i + 1) / 4)));
const WORLD_TIMES = spread(deep.worlds, deep.end, [0, .17, .34, .51, .7]);
const WORLD_CHORDS = ['Bb1 F2 D3 C4', 'Bb1 F2 D3 C4', 'Eb2 Bb2 G3 F4', 'Eb2 Bb2 G3 F4', 'C2 G2 E3 C4 G4'];
const WORLD_PAD = [...chord(WORLD_CHORDS[0], WORLD_TIMES[0], WORLD_TIMES[2]), ...chord(WORLD_CHORDS[2], WORLD_TIMES[2], WORLD_TIMES[4]), ...chord(WORLD_CHORDS[4], WORLD_TIMES[4], deep.end + 1)];
const WORLD_CHOIR = [3, 4, 5].flatMap((o, i) => line([`D${o}`, `A${o}`, `G${o}`, `D${o + 1}`, `E${o + 1}`], WORLD_TIMES, deep.end + 1, [1, .9, .5][i]));

// Pulling back: each jump in scale adds a voice further out. E and G hang there until the hand
const HOME_TIMES = [...spread(far.web, far.hand, [.02, .27, .52, .77]), far.hand], HOME_TUNE = ['D4', 'A4', 'G4', 'D5', 'F#5'];
const SKY = [
    ['organ', 'D3', far.sun, forever, 1], ['choir', 'A3', far.planets, forever, .8], ['choir', 'E4', far.stars, far.hand, .8],
    ['organ', 'D2', far.galaxy, forever, .9], ['choir', 'G4', far.galaxy, far.hand, .65], ['choir', 'A4', far.galaxies, forever, .6],
    ['halo', 'E6', far.galaxies, far.hand, .28], ['halo', 'A5', far.web, forever, .3], ['organ', 'D1', far.web, forever, .7],
    ['choir', 'F#4', far.hand, forever, .95], ['choir', 'D5', far.hand, forever, .5], ['organ', 'A2', far.hand, forever, .7], ['halo', 'F#6', far.hand, forever, .19]];

const DAWN_PAD = [
    ...chord('D2 A2 D3', dawn.bang, forever), ...chord('A3', dawn.bang, forever, .8), ...chord('F#3', dawn.bang, dawn.births[0], 1), ...chord('G3', dawn.births[0], dawn.births[4], .8),
    ...chord('F#3', dawn.births[4], forever, .9)];
const DAWN_CHOIR = [...chord('D4 F#4 A4', dawn.bang + .15, dawn.births[0], .9), ...chord('D4 F#4', dawn.births[4], forever, .6), ...chord('A4', dawn.births[5], forever, .5), ...chord('E5', dawn.births[6], dawn.births[7], .4), ...chord('D5', dawn.births[7], forever, .4)];
// Mercury to Neptune: D A G D F#, the motif, and then A E D to bring it home. [bell, note, loudness, pan, second note]
const BELLS = [['bell', 'D7', .42, -.5], ['bell', 'A5', .46, .35], ['bell', 'G5', .5, -.2], ['bell', 'D6', .44, .5],
    ['bronze', 'D2', .95, 0, 'F#3'], ['bronze', 'A2', .6, -.35, 'A3'], ['bell', 'E4', .5, .45], ['bronze', 'D3', .62, -.1, 'D4']];

// The title. The motif again, but open: no F sharp, major or minor, until the hand has closed and the planets are born.
// A bell every so often, seven and a rest, so it never quite repeats; and what the planets play as they are pulled in, quicker and quicker
const TITLE_PAD = chord('D2 A2 D3', 0, forever), TITLE_CHOIR = [...chord('A3 D4', 0, forever, .7), ...chord('E4', 0, forever, .45)];
const TITLE_TUNE = ['D5', 'A5', 'G5', 'D6', null, 'E6', null, 'A5', 'G5', 'E5', null, 'D5', null, null], TITLE_BEAT = 1.35;
const PULLED = ['D4', 'A4', 'G4', 'D5', 'E5', 'A5', 'G5', 'D6', 'E6', 'A6'], pulledAt = i => .03 + .85 * (1 - (1 - i / PULLED.length) ** 2);

// --- Instruments, made before they're needed --------------------------------------------------
// Each is played once into a buffer on the browser's audio thread: a whole section of slightly different players then
// costs one node. Loops are [seconds, note, ...]; the players differ in tuning, vibrato and place.
const ah = [[720, 130, 1], [1150, 150, .55], [2750, 260, .2], [3500, 400, .1]];
const vowel = f => ah.reduce((s, [at, wide, much]) => s + much * Math.exp(-(((f - at) / wide) ** 2) / 2.5), .06);
// The fifth harmonic of a note is its major third. It is held back, so there is no F sharp in the air before its time
const sung = (n, f, dark) => (vowel(f) / n ** dark + (n === 1 ? .3 : 0)) * (n % 5 ? 1 : .18);
const PIPES = [0, 1, .62, .42, .4, .03, .22, .05, .2, .03, .02, .02, .06, 0, 0, 0, .04];
const LOOPS = {
    organLow: { note: 'D2', players: 7, cents: 7, vibrato: 2, breath: .05, tone: n => PIPES[n] ?? 0 },
    organHigh: { note: 'D4', players: 7, cents: 6, vibrato: 3, breath: .08, tone: n => (PIPES[n] ?? 0) / n ** .25 },
    choirLow: { note: 'D3', players: 11, cents: 14, vibrato: 16, breath: .1, tone: (n, f) => sung(n, f, .55) },
    choirHigh: { note: 'A4', players: 11, cents: 13, vibrato: 18, breath: .1, tone: (n, f) => sung(n, f, .7) },
    halo: { note: 'D6', players: 6, cents: 4, vibrato: 2, breath: .04, tone: n => [0, 1, .16, .05, .02][n] ?? 0 },   // a wet finger on glass
};
const LOOP_SECONDS = 7, SEAM_SECONDS = 1.2, LOOP_LOUDNESS = .1;

const later = (ctx, frames) => { const Make = window.OfflineAudioContext ?? window.webkitOfflineAudioContext; return new Make(2, Math.ceil(frames), ctx.sampleRate); };
function wave(ctx, count, tone, seed = 1) {
    const roll = random(seed), real = new Float32Array(count), imag = new Float32Array(count);
    for (let n = 1; n < count; n++) { const a = tone(n), p = roll() * 6.283; real[n] = a * Math.cos(p); imag[n] = a * Math.sin(p); }
    return ctx.createPeriodicWave(real, imag);
}
async function makeLoop(ctx, noise, { note, players, cents, vibrato, breath, tone }, seed) {
    const rate = ctx.sampleRate, length = LOOP_SECONDS * rate, seam = Math.round(SEAM_SECONDS * rate), off = later(ctx, length + seam), roll = random(seed), f = hz(note);
    const shape = wave(off, Math.min(48, Math.floor(rate * .32 / f)), n => tone(n, n * f), seed);
    const node = (n, value, param = 'gain') => { n[param].value = value; return n; };
    for (let i = 0; i < players; i++) {
        const side = players > 1 ? i / (players - 1) * 2 - 1 : 0, player = off.createOscillator(), wobble = off.createOscillator(), swell = off.createOscillator();
        player.setPeriodicWave(shape); player.frequency.value = f; player.detune.value = (roll() * 2 - 1) * cents;
        wobble.frequency.value = 4.5 + roll() * 1.3; swell.frequency.value = .13 + roll() * .4;
        const loud = node(off.createGain(), .7), place = node(off.createStereoPanner(), side * .85, 'pan');
        wobble.connect(node(off.createGain(), vibrato * (.6 + roll() * .8))).connect(player.detune);
        swell.connect(node(off.createGain(), .3)).connect(loud.gain);
        player.connect(loud).connect(place).connect(off.destination);
        for (const s of [player, wobble, swell]) s.start(0);
    }
    const air = off.createBufferSource(), mouth = node(off.createBiquadFilter(), Math.min(2600, f * 5), 'frequency'); mouth.type = 'bandpass'; mouth.Q.value = .8;
    air.buffer = noise; air.connect(mouth).connect(node(off.createGain(), breath * players)).connect(off.destination); air.start(0, seed);
    const played = await off.startRendering(), loop = ctx.createBuffer(2, length, rate);
    for (let c = 0; c < 2; c++) {
        const from = played.getChannelData(c), to = loop.getChannelData(c); let sum = 0;
        to.set(from.subarray(0, length));
        for (let i = 0; i < seam; i++) { const k = i / seam * Math.PI / 2; to[i] = from[i] * Math.sin(k) + from[length + i] * Math.cos(k); }
        for (let i = 0; i < length; i += 7) sum += to[i] * to[i];
        const k = LOOP_LOUDNESS / Math.sqrt(sum * 7 / length); for (let i = 0; i < length; i++) to[i] *= k;
    }
    return loop;
}

// Things that are struck: [ratio, loudness, seconds to die away]. Only the great bronze bell has a third in it, and
// it isn't rung until the hand
const STRUCK = {
    bell: { note: 'D4', seconds: 7, noise: .10, tones: [[.5, .5, 6], [1, .8, 4.5], [1.5, .26, 3.2], [2, .7, 2.6], [2.76, .16, 1.5], [3.01, .26, 1.3], [4.1, .2, .8], [5.43, .12, .5], [6.8, .07, .3], [8.2, .05, .2]] },
    bronze: { note: 'D2', seconds: 9, noise: .5, tones: [[.5, .55, 9], [1, .9, 8], [1.25, .3, 6], [1.5, .3, 5], [2, .9, 5], [2.5, .5, 4.2], [3, .4, 3.4], [4, .42, 2.8], [5.04, .3, 2], [6.1, .24, 1.5], [8.2, .2, 1], [10.9, .15, .7], [14.3, .1, .4], [19.1, .06, .25]] },
    ping: { note: 'D6', seconds: 2.4, noise: .05, tones: [[1, .8, 1.9], [2.76, .26, .9], [5.4, .1, .35], [.5, .1, 2]] },
};
const CRASH_SECONDS = 3.6;
function strikeInto(off, noise, { note, seconds, tones, noise: knock }) {
    const f = hz(note), loud = (value, tail, side) => {
        const g = off.createGain(), p = off.createStereoPanner(); g.gain.setValueAtTime(0, 0); g.gain.linearRampToValueAtTime(value, .002);
        g.gain.setTargetAtTime(0, .002, tail / 6); g.gain.setValueAtTime(0, seconds); p.pan.value = side; g.connect(p).connect(off.destination); return g;
    };
    tones.forEach(([ratio, value, tail], i) => [-1, 1].forEach(side => {   // each tone is a close pair, one to each side: the slow beat of real metal
        const tone = off.createOscillator(); tone.frequency.value = f * ratio + side * (.25 + .11 * i); tone.connect(loud(value * .2, tail, side * (.3 + .4 * (i % 2)))); tone.start(0);
    }));
    const hit = off.createBufferSource(), tip = off.createBiquadFilter(); hit.buffer = noise; tip.type = 'bandpass'; tip.frequency.value = Math.min(7000, f * 9); tip.Q.value = .6;
    hit.connect(tip).connect(loud(knock, .12, 0)); hit.start(0, 3);
}
function crashInto(off, noise) {
    const roll = random(31);
    for (let i = 0; i < 54; i++) {
        const tone = off.createOscillator(), g = off.createGain(), p = off.createStereoPanner(), f = 340 * 28 ** roll();
        tone.frequency.value = f; g.gain.setValueAtTime(.022 * (.4 + roll()), 0); g.gain.setTargetAtTime(0, .01, (.2 + 1.1 * roll()) * (1400 / (f + 900)) + .12); p.pan.value = roll() * 1.8 - .9;
        tone.connect(g).connect(p).connect(off.destination); tone.start(0);
    }
    for (const side of [-1, 1]) {
        const hiss = off.createBufferSource(), high = off.createBiquadFilter(), g = off.createGain(), p = off.createStereoPanner();
        hiss.buffer = noise; high.type = 'highpass'; high.frequency.value = 3200; g.gain.setValueAtTime(1.1, 0); g.gain.setTargetAtTime(0, .01, .55); p.pan.value = side * .8;
        hiss.connect(high).connect(g).connect(p).connect(off.destination); hiss.start(0, 9 + side * 4);
    }
}
function backwards(ctx, buffer) {
    const out = ctx.createBuffer(2, buffer.length, ctx.sampleRate);
    for (let c = 0; c < 2; c++) out.getChannelData(c).set(buffer.getChannelData(c).slice().reverse());
    return out;
}
async function makeInstruments(ctx, noise, to) {
    const made = Object.entries(STRUCK).map(async ([name, s]) => { const off = later(ctx, s.seconds * ctx.sampleRate); strikeInto(off, noise, s); to[name] = await off.startRendering(); });
    made.push((async () => { const off = later(ctx, CRASH_SECONDS * ctx.sampleRate); crashInto(off, noise); to.crash = await off.startRendering(); to.hsarc = backwards(ctx, to.crash); })());
    made.push(...Object.entries(LOOPS).map(async ([name, l], i) => { to[name] = await makeLoop(ctx, noise, l, i + 2); }));
    await Promise.all(made);
}

// A dark hall: noise that dies away, its highs first. Only the first second is made this way, which is dense but
// costly; build() feeds it round a ring of long echoes for the rest
function makeHall(ctx) {
    const rate = ctx.sampleRate, n = Math.round(HALL_SECONDS * rate), hall = ctx.createBuffer(2, n, rate), first = Math.round(.018 * rate);
    for (let c = 0; c < 2; c++) {
        const out = hall.getChannelData(c), roll = random(71 + c); let low = 0, step = 0, fade = 0, down = 1;
        for (let i = first; i < n; i++) {
            if ((i - first) % 64 === 0) {
                const t = (i - first) / rate; step = 1 - Math.exp(-6.283 * (7200 * Math.exp(-t / .7) + 420) / rate);
                const next = Math.exp(-t * 6.9 / TAIL_SECONDS) * Math.min(1, .35 + t / .06) * (1 - smooth(.25, HALL_SECONDS, t)) / Math.sqrt(step);
                down = (next - fade) / 64;
            }
            fade += down; low += (roll() * 2 - 1 - low) * step; out[i] = low * fade;
        }
    }
    return hall;
}
// The same noise in both ears would sit in the middle of your head, so the right ear hears a later part of it
function makeWide(ctx, noise) {
    const wide = ctx.createBuffer(2, noise.length, ctx.sampleRate), data = noise.getChannelData(0), k = Math.round(noise.length * .37);
    wide.copyToChannel(data, 0); wide.copyToChannel(data.subarray(k), 1, 0); wide.copyToChannel(data.subarray(0, k), 1, noise.length - k);
    return wide;
}
function bend(limit, knee, drive = 1) {
    const curve = new Float32Array(4097), room = limit - knee;
    for (let i = 0; i < 4097; i++) { const x = (i / 2048 - 1) * drive, a = Math.abs(x); curve[i] = a <= knee ? x : Math.sign(x) * (knee + room * Math.tanh((a - knee) / room)); }
    return curve;
}

export function createScore({ ctx, out, noise }) {
    const table = {}, ready = makeInstruments(ctx, noise, table).catch(err => console.warn('The score is missing some instruments', err)), hallSound = makeHall(ctx), wide = makeWide(ctx, noise);
    const BUZZ = wave(ctx, 24, n => 1 / n ** 1.1, 5), SUB = wave(ctx, 6, n => [0, 1, .3, .16, .07, .03][n], 3), MAINS = wave(ctx, 20, n => (n % 2 ? 1 : .35) / n ** .9, 8);
    const CURVE = bend(CEILING, KNEE), DRIVE = bend(.9, .2, 2.2), roll = random(2024);

    // --- The room, and the sounds in it ---
    let now = 0, room = null, quietSince = 0, muffle = OPEN, volume = 1;
    let frame = 0;               // counts frames, to see which held sounds were asked for
    const gone = [];             // rooms fading out
    const dial = (...params) => ({ params, last: NaN });
    // Move something towards a value. `ease` is how many seconds it takes to get most of the way
    function aim(d, value, ease = .03) {
        if (Math.abs(value - d.last) <= Math.abs(value) * .001) return;
        for (const p of d.params) p.setTargetAtTime(value, now, ease);
        d.last = value;
    }
    function build() {
        const nodes = [], add = n => { nodes.push(n); return n; }, gain = v => { const g = add(ctx.createGain()); g.gain.value = v; return g; };
        const filter = (type, f, q) => { const b = add(ctx.createBiquadFilter()); b.type = type; b.frequency.value = f; b.Q.value = q; b.frequency.automationRate = 'k-rate'; return b; };
        const send = gain(1), wet = gain(1.5), ears = filter('lowpass', OPEN, -1), floor = filter('highpass', 23, -3);   // `floor` directly is for what you hear past your ears
        const hall = add(ctx.createConvolver()), squash = add(ctx.createDynamicsCompressor()), level = gain(LEVEL), all = gain(-2 / TAIL.length), top = add(ctx.createWaveShaper()), gate = gain(1);
        hall.buffer = hallSound; top.curve = CURVE;
        squash.threshold.value = -15; squash.knee.value = 12; squash.ratio.value = 3; squash.attack.value = .004; squash.release.value = .28;
        send.connect(hall).connect(wet).connect(ears); ears.connect(floor);
        for (const seconds of TAIL) {
            const line = add(ctx.createDelay(1)), dark = filter('lowpass', 2600, -3), keep = gain(10 ** (-3 * seconds / TAIL_SECONDS));
            line.delayTime.value = seconds; hall.connect(line); line.connect(dark).connect(keep); keep.connect(wet); keep.connect(line); keep.connect(all); all.connect(line);
        }
        const gust = filter('lowpass', 7, .5), glitter = gain(1), shine = gain(.7), slow = add(ctx.createBufferSource());
        slow.buffer = wide; slow.loop = true; slow.playbackRate.value = .35; slow.connect(gust); slow.start(now);
        glitter.connect(floor); glitter.connect(shine).connect(send);
        floor.connect(level).connect(squash).connect(top).connect(gate).connect(out);
        return { nodes, input: ears, clear: floor, send, slow, gust, glitter, gate, ears: dial(ears.frequency), level: dial(level.gain), sounds: new Set(), held: new Map() };
    }
    const here = () => room ??= build();
    // Everything stops, hall and all, over this many seconds. What follows starts in a fresh room
    function cut(seconds, again = true) {
        if (room) {
            const g = room.gate.gain; g.setValueAtTime(1, now); g.linearRampToValueAtTime(0, now + seconds);
            for (const s of room.sounds) s.end(seconds + .02);
            room.slow.stop(now + seconds + .02);
            gone.push({ room, at: now + seconds + .1 });
        }
        room = again ? build() : null; quietSince = now;
    }
    function free(r) { for (const s of r.sounds) s.free(); for (const n of r.nodes) n.disconnect(); }
    function tidy() {
        while (gone.length && gone[0].at < now) free(gone.shift().room);
        if (!room) return;
        for (const s of room.sounds) if (s.until < now) { s.free(); room.sounds.delete(s); }
        if (room.sounds.size) quietSince = now;
        else if (now - quietSince > REST_SECONDS) cut(.02, false);   // the hall has died away: cost nothing
    }

    // One sound: some sources and what they go through, into a single volume (`level`) that starts at 0
    function sound(to, echo = 0) {
        const r = here(), nodes = [], sources = [], gusts = [], add = n => { nodes.push(n); return n; };
        const begin = (s, at, ...rest) => { sources.push(add(s)); s.start(at, ...rest); return s; };
        const s = {
            until: Infinity, fall: .5, add,
            gain(v = 1) { const g = add(ctx.createGain()); g.gain.value = v; return g; },
            filter(type, f, q = 1) { const b = add(ctx.createBiquadFilter()); b.type = type; b.frequency.value = f; b.Q.value = q; b.frequency.automationRate = 'k-rate'; return b; },
            pan(p = 0) { const n = add(ctx.createStereoPanner()); n.pan.value = p; return n; },
            shape(curve) { const w = add(ctx.createWaveShaper()); w.curve = curve; return w; },
            tone(shape, f, cents = 0) { const o = ctx.createOscillator(); if (shape) o.setPeriodicWave(shape); o.frequency.value = f; o.detune.value = cents; o.frequency.automationRate = o.detune.automationRate = 'k-rate'; return begin(o, now); },
            play(buffer, rate = 1, loop = false, offset = 0) { const b = ctx.createBufferSource(); b.buffer = buffer; b.playbackRate.value = rate; b.loop = loop; return begin(b, now, offset); },
            hiss(rate = 1) { return s.play(wide, rate, true, roll() * (wide.duration - 1)); },
            end(seconds) { const at = now + seconds; if (at < s.until) { s.until = at; for (const n of sources) n.stop(at); } },
            release(seconds) { aim(s.level, 0, seconds / 7); s.end(seconds); },
            // Let the slow gusts everything shares move `param` about
            flicker(much, param) { const g = s.gain(much); r.gust.connect(g).connect(param); gusts.push(g); },
            free() { for (const g of gusts) r.gust.disconnect(g); for (const n of nodes) n.disconnect(); },
        };
        s.out = s.gain(0); s.level = dial(s.out.gain); s.out.connect(to ?? r.input);
        if (echo) s.out.connect(s.gain(echo)).connect(r.send);
        r.sounds.add(s);
        return s;
    }
    // A sound that lasts for as long as it's asked for every frame
    function hold(name, make) {
        const held = here().held; let s = held.get(name);
        if (!s) { s = make(); if (!s) return null; held.set(name, s); }
        s.asked = frame; return s;
    }
    function letGo() { if (room) for (const [name, s] of room.held) if (s.asked !== frame) { s.release(s.fall); room.held.delete(name); } }
    // A volume or pitch drawn as points: [seconds, value], curving between them, or straight when it touches 0
    function draw(param, points) {
        param.setValueAtTime(points[0][1], now);
        for (let i = 1; i < points.length; i++) { const [t, v] = points[i]; v > 0 && points[i - 1][1] > 0 ? param.exponentialRampToValueAtTime(v, now + t) : param.linearRampToValueAtTime(v, now + t); }
    }
    function strike(s, points) { draw(s.out.gain, points); s.end(points.at(-1)[0] + .01); return s; }

    // --- Voices ---
    const player = (kind, f) => kind === 'organ' ? (f < 170 ? 'organLow' : 'organHigh') : kind === 'choir' ? (f < 280 ? 'choirLow' : 'choirHigh') : kind;
    const baseOf = name => hz((LOOPS[name] ?? STRUCK[name]).note);
    function singer(kind, f, to, echo) {
        const name = player(kind, f); if (!table[name]) return null;   // still being made
        const s = sound(to, echo), rate = f / baseOf(name), source = s.play(table[name], rate, true, roll() * (LOOP_SECONDS - .5));
        source.connect(s.out); s.base = rate; s.rate = dial(source.playbackRate); s.rate.last = rate; return s;
    }
    // Hold every note of a part that belongs to this moment
    function sing(id, kind, part, t, { to, echo = 0, level = 1, rise = .25, fall = 1.6, pitch = 1 } = {}) {
        for (let i = 0; i < part.length; i++) {
            const [note, from, until, loud] = part[i]; if (t < from || t >= until) continue;
            const s = hold(id + i, () => singer(kind, hz(note), to, echo)); if (!s) continue;
            s.fall = fall; aim(s.level, level * loud, rise); aim(s.rate, s.base * pitch, .03);
        }
    }
    function ring(name, note, loud, pan = 0, { echo = .5, to, seconds } = {}) {
        if (!table[name]) return;
        const s = sound(to, echo), rate = (typeof note === 'string' ? hz(note) : note) / baseOf(name), long = Math.min(seconds ?? 6, STRUCK[name].seconds / rate);
        s.play(table[name], rate).connect(s.pan(pan)).connect(s.out); strike(s, [[0, loud], [long * .7, loud * .6], [long, 0]]);
    }
    // A share of the noise, tuned and placed: wind, fire, breath. `gusts` makes it flicker
    function wind(name, { type = 'bandpass', q = .9, echo = .15, gusts = 0, rate = 1, to } = {}) {
        return hold(name, () => {
            const s = sound(to, echo), f = s.filter(type, 400, q), p = s.pan(), g = s.gain(1);
            s.hiss(rate).connect(f).connect(p).connect(g).connect(s.out);
            if (gusts) s.flicker(gusts, g.gain);
            s.tune = dial(f.frequency); s.side = dial(p.pan); return s;
        });
    }
    function blow(s, level, f, side = 0, ease = .04) { aim(s.level, level, ease); aim(s.tune, f, ease); aim(s.side, side, ease); }
    // Strings under load: a few detuned buzzes through a closing filter, trembling
    function drone(name, { cents = [-9, 0, 11], q = 2.5, echo = .2, shape = BUZZ, to } = {}) {
        return hold(name, () => {
            const s = sound(to, echo), f = s.filter('lowpass', 120, q), g = s.gain(.8), tremble = s.tone(null, 5), much = s.gain(0), tones = cents.map(c => s.tone(shape, 36, c));
            for (const o of tones) o.connect(f);
            f.connect(g).connect(s.out); tremble.connect(much).connect(g.gain);
            s.pitch = dial(...tones.map(o => o.frequency)); s.tune = dial(f.frequency); s.speed = dial(tremble.frequency); s.depth = dial(much.gain); return s;
        });
    }
    function pull(s, level, f, cutoff, speed, depth, ease = .03) { aim(s.level, level, ease); aim(s.pitch, f, ease); aim(s.tune, cutoff, ease); aim(s.speed, speed, .1); aim(s.depth, depth, .06); }
    // Something huge sticking and slipping: a slow uneven pulse ringing a few hard resonances
    function creak(level, speed, size) {
        const s = hold('creak', () => {
            const s = sound(null, .35), slip = s.tone(BUZZ, 9), bodies = [[410, 11, 1], [930, 14, .8], [1930, 17, .5]].map(([f, q, much]) => { const b = s.filter('bandpass', f, q); slip.connect(b).connect(s.gain(much * 2.6)).connect(s.out); return b; });
            s.flicker(4200, slip.detune);
            s.speed = dial(slip.frequency); s.size = [410, 930, 1930].map((f, i) => [f, dial(bodies[i].frequency)]); return s;
        });
        aim(s.level, level, .04); aim(s.speed, speed, .05); for (const [f, d] of s.size) aim(d, f * size, .05);
    }

    // --- Things that strike ---
    function boom(loud, { from = 90, to = 28, seconds = 3.2, echo = .3, drop = 1.1 } = {}) {
        const s = sound(null, echo), o = s.tone(null, from), body = s.gain(1);
        draw(o.frequency, [[0, from], [drop, to]]);
        o.connect(body).connect(s.shape(DRIVE)).connect(s.out); draw(body.gain, [[0, 1], [seconds * .3, .7], [seconds, .05]]);   // bent into its own harmonics: small speakers can say it too
        strike(s, [[0, 0], [.004, loud], [seconds * .35, loud * .6], [seconds, loud * .004], [seconds + .08, 0]]);
    }
    function burst(loud, { type = 'lowpass', from, to, q = .5, seconds, attack = .003, echo = .3, pan = 0, out: into } = {}) {
        const s = sound(into, echo), f = s.filter(type, from, q);
        s.hiss().connect(f).connect(s.pan(pan)).connect(s.out); draw(f.frequency, [[0, from], [seconds * .85, to]]);
        strike(s, [[0, 0], [attack, loud], [attack + (seconds - attack) * .35, loud * .34], [seconds, loud * .003], [seconds + .03, 0]]);
    }
    function crash(loud, rate = 1, backwardsInto = 0, echo = .4) {
        const buffer = backwardsInto ? table.hsarc : table.crash; if (!buffer) return;
        const s = sound(null, echo), long = CRASH_SECONDS / rate;
        if (backwardsInto) { s.play(buffer, rate, false, Math.max(0, (long - backwardsInto) * rate)).connect(s.out); strike(s, [[0, 0], [backwardsInto * .5, loud * .5], [backwardsInto, loud], [backwardsInto + .02, 0]]); }
        else { s.play(buffer, rate).connect(s.out); strike(s, [[0, loud], [long * .4, loud * .8], [long * .8, 0]]); }
    }
    function explode(warm) {
        const k = warm ? .62 : 1;
        if (!warm) { burst(1.5, { type: 'highpass', from: 900, to: 300, seconds: .07, attack: .001 }); boom(.8, { from: 210, to: 52, seconds: .4, drop: .12 }); }
        boom(1.2 * k, { to: warm ? hz('D1') : 28, seconds: warm ? 1.4 : 2 });
        burst(1.5 * k, { from: warm ? 7000 : 16000, to: warm ? 240 : 130, seconds: warm ? 1.7 : 2.2, attack: warm ? .05 : .002, echo: .5 });
        crash(.5 * k, warm ? 1 : .75, 0, .6);
    }
    function thump(loud, f = 50) {
        for (const [at, much] of [[0, 1], [.29, .62]]) {
            const s = sound(null, .12), o = s.tone(SUB, f), start = now + at;
            o.frequency.setValueAtTime(f * 1.7, start); o.frequency.exponentialRampToValueAtTime(f, start + .06);
            s.hiss().connect(s.filter('lowpass', 150, .7)).connect(s.gain(.5)).connect(s.out); o.connect(s.out);
            const g = s.out.gain; g.setValueAtTime(0, start); g.linearRampToValueAtTime(loud * much, start + .014); g.setTargetAtTime(0, start + .03, .055); s.end(at + .5);
        }
    }
    // It gives way in several places, one just after another
    function snap(loud, f, pan) {
        const s = sound(null, .7), g = s.gain(0), p = s.pan(pan); s.hiss().connect(s.filter('bandpass', f, 1.1)).connect(g).connect(p).connect(s.out);
        g.gain.setValueAtTime(0, now); for (const [at, much] of [[0, 1], [.021, .7], [.055, .85], [.12, .5], [.2, .4]]) { g.gain.setTargetAtTime(much, now + at, .0012); g.gain.setTargetAtTime(0, now + at + .006, .022 + at * .3); }
        s.out.gain.setValueAtTime(loud * 2.4, now); s.end(.7);
    }
    function crack(loud, f, pan) { snap(loud, f, pan); boom(loud * .5, { from: 78, to: 31, seconds: .9, drop: .5, echo: .4 }); }

    // --- Squeezing the Sun ---
    // It holds, and holds, and gives way with a jolt at each of GIVES: harder and higher every time
    let gave = 0, joltAt = -9, most = 0, pushed = false;
    function jolt(i) {
        const k = i / (GIVES.length - 1); joltAt = now;
        boom(mix(.3, 1.15, k), { from: 96 * 2 ** (.9 * k), to: hz('D1') * 2 ** (.75 * k), seconds: mix(.75, .5, k), drop: .16, echo: .35 });
        burst(mix(.3, 1.2, k), { from: 2200 + 5000 * k, to: 160, seconds: .16, attack: .001, echo: .3 });
        snap(mix(.2, .95, k), 420 * 2 ** (1.9 * k), (i % 2 ? .35 : -.35) * k);
    }
    // `last` is the final collapse, after your hand has done its part: 0..1
    function strain(c, last = 0) {
        const k = c * c, sink = 2 ** (-2.6 * last * last), slip = Math.exp(-Math.max(0, now - joltAt) / .09);
        const held = ramp(GIVES[gave - 1] ?? 0, GIVES[gave] ?? 1, c);   // how close the next jolt is
        pull(drone('strain'), (.42 * smooth(0, .12, c) * (.22 + .78 * c)) * (1 - .3 * last) * (1 - .55 * slip), hz('D1') * 2 ** (1.3 * k - .12 * slip) * sink, glide(85, 1100, c * (1 - .7 * last)), 4 + 13 * k, .1 + .32 * k);
        blow(wind('inhale', { q: 1.3 }), .9 * k + 1.6 * last * last, glide(420, 5200, k * .8 + last * .2));
        creak(.75 * smooth(.04, .8, c) * (.25 + .75 * held * held + .8 * slip) * (1 - last), 6 + 20 * k + 9 * held + 26 * slip, .8 + .55 * c);
        if (c > .3) { const pitch = 2 ** (.5 * k) * sink; for (const [i, n] of ['D4', 'Eb4', 'A4', 'Bb4'].entries()) { const s = hold(`nerve${i}`, () => singer('choir', hz(n), null, .35)); if (s) { s.fall = .15; aim(s.level, .6 * smooth(.3, 1, c) ** 2 * (1 - .6 * last), .04); aim(s.rate, s.base * pitch, .03); } } }
        for (const n of ['strain', 'inhale', 'creak']) { const s = room.held.get(n); if (s) s.fall = .15; }
    }
    function relief(c) {
        burst(1.1 * c, { type: 'bandpass', from: 1500, to: 260, q: .8, seconds: 1.5, attack: .16, echo: .5 });
        for (const n of ['D3', 'A3', 'D4']) { const s = singer('choir', hz(n), null, .5); if (s) strike(s, [[0, 0], [.35, .55 * c], [2.2, 0]]); }
    }
    // The Sun springs back to its full size, and wobbles
    function whump(k) {
        const s = sound(null, .35), o = s.tone(SUB, 80); o.connect(s.out); s.hiss().connect(s.filter('lowpass', 190, .6)).connect(s.gain(.7)).connect(s.out);
        draw(o.frequency, [[0, 86], [.07, 49], [.17, 63], [.29, 52], [.43, 57], [.6, 55]]); strike(s, [[0, 0], [.03, .62 * k], [.16, .3 * k], [.24, .36 * k], [.7, .01], [.8, 0]]);
    }

    // --- The acts, held sounds ---
    const LAMPS = ['A3', 'E4', 'D3', 'A4', 'E3', 'A2', 'D2'], lampOut = i => mix(nova.lightsOut, nova.hit, i * .125);
    let lastHand = [0, 0], stir = 0, tuneAt = null, rung = -1, pulled = 0;   // the last three: when the title's tune began, which beat of it this is, and how many planets the hand has pulled in
    // A giant going past: lower as it leaves, across from one ear to the other
    function pass(name, t, at, width, side, f, level) {
        const x = (t - at) / width; if (Math.abs(x) > 2.4) return;
        const v = 2 ** (-.5 * Math.tanh(1.7 * x)), near = 1 / (1 + 6 * x * x) * (1 - smooth(1.6, 2.4, Math.abs(x)));
        const pan = side * Math.tanh(1.6 * x), roar = wind(`${name} wind`, { q: .7, gusts: 1.2 }); blow(roar, 1.7 * level * near, f * 11 * v, pan, .02);
        const s = hold(name, () => { const s = sound(null, .3), p = s.pan(), l = s.filter('lowpass', f * 9, 1), tones = [1, 1.5, 2.01].map(r => { const o = s.tone(BUZZ, f * r); o.connect(l); return [r, dial(o.frequency)]; }); l.connect(p).connect(s.out); s.side = dial(p.pan); s.tones = tones; return s; });
        aim(s.level, .34 * level * near, .02); aim(s.side, pan * .9, .02); for (const [r, d] of s.tones) aim(d, f * r * v, .02);
    }
    // A fall that never lands: octaves sliding down together, new ones fading in at the top. `turns` counts octaves fallen
    const STAIRS = 7;
    function endless(turns, level, narrow) {
        const all = hold('stairs', () => { const s = sound(null, .35); s.in = s.gain(1); s.in.connect(s.out); s.fall = .1; return s; }); aim(all.level, 1);
        for (let i = 0; i < STAIRS; i++) {
            const x = ((i - turns) % STAIRS + STAIRS) % STAIRS, f = 27.5 * 2 ** x, loud = Math.sin(Math.PI * x / STAIRS) ** 2 / (1 + x * .28);
            const s = hold(`stair${i}`, () => { const s = sound(all.in), p = s.pan(i % 2 ? .7 : -.7), tones = [[1, -6], [1.5, 5]].map(([r, c]) => { const o = s.tone(SUB, f * r, c); o.connect(p); return [r, o.frequency]; }); p.connect(s.out); s.tones = tones; s.side = dial(p.pan); return s; });
            // The one that starts again at the top does so while it can't be heard
            const wrapped = s.x !== undefined && x - s.x > 1; s.x = x;
            for (const [r, p] of s.tones) wrapped ? p.setValueAtTime(f * r, now) : p.setTargetAtTime(f * r, now, .02);
            aim(s.level, level * loud, .03); aim(s.side, (i % 2 ? .7 : -.7) * (1 - narrow), .05); s.fall = .1;
        }
    }
    const filterBus = (name, q = .5) => hold(name, () => { const s = sound(null, .55); s.in = s.filter('lowpass', 300, q); s.in.connect(s.out); s.tune = dial(s.in.frequency); s.fall = 2.6; return s; });
    // Echoes that cross from ear to ear, each darker than the last
    const echoes = () => hold('echoes', () => {
        const s = sound(null, .35); s.in = s.gain(1); s.in.connect(s.out); s.fall = 1.4;
        const sides = [[.217, -1], [.331, 1]].map(([time, side]) => { const d = s.add(ctx.createDelay(1)), dark = s.filter('lowpass', 4200, -3), thin = s.filter('highpass', 220, -3); d.delayTime.value = time; s.in.connect(d); d.connect(dark).connect(thin); thin.connect(s.pan(side * .9)).connect(s.out); return [d, thin]; });
        for (const i of [0, 1]) sides[i][1].connect(s.gain(.64)).connect(sides[1 - i][0]);
        return s;
    });

    const acts = {
        supernova(t) {
            if (t < nova.silence) { strain(1, t / nova.silence); return; }
            if (t < nova.bang) return;
            // The blast deafens you; the shock front brings your hearing back; time slows as Earth breaks
            muffle = t < nova.hit ? glide(OPEN, 420, ramp(nova.bang + .25, nova.earth + .2, t)) : t < nova.shatter ? glide(420, OPEN, ramp(nova.hit, nova.hit + .12, t))
                : t < nova.giants ? glide(OPEN, 1500, smooth(nova.shatter, nova.shatter + .5, t)) : glide(1500, OPEN, ramp(nova.giants, nova.giants + .35, t));
            const ringing = bump(nova.bang + .1, nova.bang + .5, nova.earth + .3, nova.hit - .2, t);
            if (ringing) { const s = hold('ringing', () => { const s = sound(here().clear); for (const f of [4699, 4707, 7040]) s.tone(null, f).connect(s.gain(f > 5000 ? .25 : 1)).connect(s.out); return s; }); aim(s.level, .011 * ringing, .05); }
            if (t > nova.earth - .3 && t < nova.hit) blow(wind('roar', { type: 'lowpass', q: .6, gusts: 2, echo: .3 }), .5 * bump(nova.earth - .3, nova.earth + .3, nova.lightsOut, mix(nova.lightsOut, nova.hit, .7), t), 210);
            if (t > nova.earth && t < nova.hit) LAMPS.forEach((n, i) => {
                const off = lampOut(i), dying = ramp(off, off + .13, t); if (dying >= 1) return;
                const s = hold(`lamp${i}`, () => { const s = sound(here().clear, .12), o = s.tone(MAINS, hz(n), i * 3 - 9), p = s.pan(i / 3 - 1); o.connect(s.filter('lowpass', 900, 1)).connect(p).connect(s.out); s.pitch = dial(o.frequency); s.fall = .05; return s; });
                aim(s.level, .06 * smooth(nova.earth, nova.earth + .5, t) * (1 - dying) * (i > 4 ? 1.7 : 1), .02); aim(s.pitch, hz(n) * (1 - .4 * dying * dying), .015);
            });
            if (t >= nova.hit && t < nova.nebula + .6) {
                const slow = smooth(nova.shatter - .1, nova.shatter + .5, t) * (1 - ramp(nova.giants - .1, nova.giants + .3, t)), gone = smooth(nova.giants + 1, nova.nebula + .5, t);
                const much = ramp(nova.hit, nova.hit + .12, t) * mix(1, .3, slow) * (1 - gone);
                blow(wind('gale', { q: 1, gusts: 2.4 }), 1.6 * much, glide(1350, 230, slow) * (1 + .22 * Math.sin(t * 2.1) + .1 * Math.sin(t * 5.3)), .5 * Math.sin(t * 1.7));
                blow(wind('matter', { type: 'lowpass', q: .5, gusts: 1.5 }), .8 * much, 150);
            }
            if (t >= nova.shatter && t < nova.giants + .2) {
                const k = ramp(nova.shatter, nova.giants, t), e = bump(0, .2, .8, 1, k);
                creak(1.0 * e, 6 + 9 * Math.sin(k * 3), .5 - .14 * k);
                pull(drone('groan', { q: 7, echo: .5 }), .36 * e, glide(58, 33, k), glide(620, 170, k), 3.2, .3);
            }
            pass('jupiter', t, nova.giants + .62, .42, 1, 43, 1); pass('saturn', t, nova.giants + 1.45, .3, -1, 65, .8);
            if (t >= nova.nebula - .4) {
                const away = smooth(mix(nova.nebula, nova.end, .68), nova.end, t), pitch = 2 ** (-.9 * away * away);
                muffle = glide(OPEN, 160, away);
                sing('pad', 'choir', NEBULA_PAD, t, { echo: .6, level: .4, rise: .5, pitch });
                sing('tune', 'choir', line(NEBULA_TUNE, NEBULA_TIMES, nova.end), t, { echo: .8, level: .4, rise: .12, fall: 1.4, pitch });
                if (away) blow(wind('drain', { q: 1.4 }), 1.0 * away * away, glide(2600, 190, away));
            }
        },
        blackhole(t) {
            muffle = t < hole.plunge ? glide(160, OPEN, ramp(.1, 2.6, t)) : glide(OPEN, 260, ramp(hole.plunge + .3, hole.close, t) ** 1.4);
            if (t >= hole.close) return;
            const swell = .8 + .2 * Math.sin(t * .9);
            const hum = hold('hum', () => { const s = sound(null, .1); for (const [f, much, side] of [[36.71, 1, -.3], [37.16, 1, .3], [55, .5, .5], [55.62, .5, -.5], [73.42, .22, 0]]) s.tone(SUB, f).connect(s.gain(much)).connect(s.pan(side)).connect(s.out); s.fall = 1; return s; });
            aim(hum.level, .15 * swell * smooth(0, 1.6, t) * (1 - .55 * bump(hole.hero - .5, hole.hero + .5, hole.cross, hole.plunge, t)), .15);
            // The stars slide apart, and so do these, onto the notes of the chord to come
            if (t < hole.ignite + 1.2) { const k = ramp(.4, hole.ignite, t); ['A5', 'A5', 'D6', 'D6'].forEach((n, i) => { const s = hold(`bent${i}`, () => singer('halo', hz(n), null, .9)); if (s) { s.fall = 2; aim(s.level, .24 * smooth(.3, 1.8, t), .3); aim(s.rate, s.base * 2 ** ((i % 2 ? -4 : 1) * k * k / 12), .05); } }); }
            if (t >= hole.ignite && t < hole.hero + .8) { const k = ramp(hole.ignite, hole.hero + .5, t), round = REVOLUTIONS * 6.283 * k ** 1.4, front = .5 + .5 * Math.cos(round); blow(wind('gas', { q: 1.5, gusts: 2, echo: .3 }), .6 * bump(0, .2, .6, 1, k) * mix(.5, 1, front), glide(420, 2300, .25 * front + .75 * k), Math.sin(round)); }
            if (t >= hole.ignite && t < hole.close) {
                const organ = filterBus('organ'), open = smooth(hole.hero - .35, hole.hero + .5, t);
                aim(organ.level, mix(.42, 1.12, open) * (1 - .45 * smooth(hole.cross + .5, hole.plunge, t)) * (1 - .7 * smooth(hole.plunge, hole.close - 1, t)), .15); aim(organ.tune, glide(glide(190, 620, ramp(hole.ignite, hole.hero, t)), 5200, open), .1);
                sing('organ', 'organ', HERO_ORGAN, t, { to: organ.in, level: .82, rise: .22, fall: 1.7 });
                sing('line', 'organ', HERO_LINE, t, { to: organ.in, level: .8, rise: .1, fall: 1.7 }); sing('low', 'choir', HERO_LOW, t, { to: organ.in, level: .95, rise: .2, fall: 1.8 });
            }
            if (t > hole.cross - .5 && t < hole.plunge) for (const side of [-1, 1]) {
                const at = mix(hole.cross, hole.plunge, side < 0 ? .3 : .42), x = (t - at) / .55, near = Math.exp(-x * x * .5) + .3 * bump(hole.cross - .5, hole.cross + .4, hole.plunge - 1, hole.plunge, t);
                blow(wind(`fire${side}`, { q: .75, gusts: 4, echo: .2 }), 1.0 * near, glide(3400, 420, .5 + .5 * Math.tanh(x)), side * .92);
            }
            if (t >= hole.plunge) {
                const k = ramp(hole.plunge, hole.close, t);
                endless(1.1 * k + 2.6 * k * k, mix(.17, .6, k) * smooth(0, .15, k), k);
                blow(wind('pressure', { type: 'lowpass', q: 1.2, gusts: 1 }), 1.7 * k * k * k, glide(70, 240, k));
                pull(drone('weight'), .6 * k ** 3, hz('D1') * 2 ** (.6 * k), 170, 5 + 9 * k, .3 * k);
            }
        },
        inside(t) {
            const k = ramp(deep.open, deep.worlds, t), through = smooth(deep.worlds, deep.worlds + .5, t), white = ramp(deep.white, deep.end, t);
            if (t < deep.open + .3) { ['D7', 'A6'].forEach((n, i) => { const s = hold(`pin${i}`, () => singer('halo', hz(n), null, .5)); if (s) aim(s.level, (i ? .05 : .16) * smooth(.02, deep.open, t) * (1 + .3 * Math.sin(t * 37)), .03); }); }
            if (t < deep.open) return;
            const into = echoes(); aim(into.level, 1 - .5 * white, .05);
            if (through < 1) {
                const spin = 2 + 26 * k * k, much = bump(0, .06, .93, 1, k) + .0001;
                for (const side of [-1, 1]) blow(wind(`tunnel${side}`, { q: 1, gusts: 1.6 }), (.12 + .8 * k * k) * much, glide(320, 3300, k) * (side < 0 ? 1 : 1.35), side * .9 * Math.cos(spin), .03);
                pull(drone('pulse', { q: 4 }), (.14 + .24 * k) * much, hz('D1') * 2 ** (TUNNEL_ROOTS[Math.min(3, Math.floor(k * 4))] / 12), glide(130, 900, k), 3.4 + 7 * k, .55, .02);
                sing('walls', 'organ', TUNNEL_PAD, t, { echo: .2, level: .28 + .4 * k, rise: .06, fall: .35 });
            }
            if (t >= deep.worlds) {
                const sky = filterBus('sky'); sky.fall = .5; aim(sky.level, 1.15 + .45 * white, .1); aim(sky.tune, glide(1500, 9500, .55 * smooth(deep.worlds, deep.worlds + 2.4, t) + .45 * white), .1);
                sing('ground', 'organ', WORLD_PAD, t, { to: sky.in, level: .5, rise: .3, fall: 1.6 }); sing('worlds', 'choir', WORLD_CHOIR, t, { to: sky.in, level: .85, rise: .2, fall: 1.7 });
                ['D6', 'A6'].forEach((n, i) => { const s = hold(`dust${i}`, () => singer('halo', hz(n), sky.in)); if (s) aim(s.level, (.2 + .1 * Math.sin(t * 1.7 + i * 2)) * through * (1 - i * .4), .2); });
            }
            if (white) { const s = wind('white', { type: 'highpass', q: .3, echo: .3 }); s.fall = .5; blow(s, 1.5 * white ** 2.2, glide(5200, 700, white)); }
        },
        zoomout(t, live) {
            const g = live.grasp, shut = t >= far.live ? live.hand.grip : 0, here = smooth(far.live - .3, far.live + 1, t);
            // How fast the hand is moving, so it can stir the light
            const moved = Math.hypot(live.hand.x - lastHand[0], live.hand.y - lastHand[1]); lastHand = [live.hand.x, live.hand.y];
            stir += (clamp(moved * 18) - stir) * .08;
            const breath = 1 + .13 * here * Math.sin((t - far.live) * 1.25), bus = filterBus('home');
            aim(bus.level, 1, .1); bus.fall = .1;
            aim(bus.tune, glide(glide(glide(700, 4200, ramp(far.sun, far.hand, t)), 7600, here * (1 - shut) * .8 * breath), 520, shut * here * .75), .09);
            let voices = 0; for (const [, , from, to] of SKY) if (t >= from && t < to) voices++;
            const level = 1.05 / Math.sqrt(Math.max(1, voices)) * mix(.45, 1, smooth(far.sun, far.galaxy, t)) * mix(1, 1.45, smooth(far.hand - .1, far.hand + .5, t)) * breath;
            SKY.forEach(([kind, n, from, to, loud], i) => {
                if (t < from || t >= to) return;
                const f = hz(n), s = hold(`sky${i}`, () => singer(kind, f, bus.in)); if (!s) return;
                const low = f < 200, light = kind === 'halo' ? 1 + here * (1.6 * (1 - shut) + 2 * stir) * (1 + .35 * Math.sin(t * (5 + i))) - .6 * shut * here : 1;
                s.fall = g ? .1 : 1.8;
                // Closing: every voice climbs towards one high note and goes out on the way, the deepest first
                aim(s.level, level * loud * light * (1 - smooth(low ? 0 : .15, low ? .55 : .92, g)), t < from + 1.5 ? .35 : .08); aim(s.rate, s.base * glide(1, hz('D6') / f, g * g), .03);
            });
            sing('tune', 'choir', HOME_LINE, t, { to: bus.in, level: .55 * (1 - smooth(.1, .8, g)), rise: .12, fall: 1.5 });
            if (g) {
                ['D7', 'D6'].forEach((n, i) => { const s = hold(`point${i}`, () => singer('halo', hz(n), null, .5)); if (s) { s.fall = .05; aim(s.level, (i ? .75 : .62) * smooth(.15, .95, g), .04); } });
                blow(wind('gather', { q: 1.6 }), 1.0 * bump(0, .8, .9, 1.02, g), glide(260, 6000, g * g));
            }
            const rush = [far.planets, far.stars, far.galaxy, far.galaxies, far.web].reduce((s, at) => s + bump(at - .55, at, at + .1, at + .9, t), 0);
            blow(wind('pull', { q: .8, echo: .4 }), .2 * rush + .1 * stir, 300 + 420 * rush + 900 * stir, .7 * live.hand.x * here, .08);
        },
        // The title, for as long as you read it. `closing` goes from 0 to 1 as the hand closes on the Sun, which takes another `left` seconds
        title(t, { closing: c, left }) {
            volume = TITLE_LEVEL;
            const sky = filterBus('sky'), breath = .5 + .5 * Math.sin(t * .37), k = c * c; sky.fall = .12;
            aim(sky.level, .8, 1.2); aim(sky.tune, glide(mix(620, 1150, breath), 7000, k), c ? .03 : .4);
            sing('title', 'organ', TITLE_PAD, t, { to: sky.in, level: .5, rise: 1.6, fall: .12 }); sing('title voices', 'choir', TITLE_CHOIR, t, { to: sky.in, level: mix(.42 + .2 * breath, 1.1, c), rise: c ? .1 : 1.4, fall: .12 });
            blow(wind('fire', { type: 'lowpass', q: .5, gusts: 2.2, echo: .1 }), .3 + .9 * c, glide(150, 700, c), 0, c ? .04 : 1);   // the Sun, close by
            tuneAt ??= t + .4; const n = Math.floor((t - tuneAt) / TITLE_BEAT), note = TITLE_TUNE[n % TITLE_TUNE.length];   // from its first note, whenever you let it sound
            if (n > rung && note && !c) ring('bell', note, .62, [-.5, .4, -.15, .55, -.35][n % 5], { echo: 1.1 }); rung = Math.max(rung, n);
            if (!c) { pulled = 0; return; }
            if (!pulled) { boom(.2, { from: 88, to: hz('D1'), seconds: 1, drop: .5, echo: .4 }); crash(.7, 1, left); }
            while (pulled < PULLED.length && c >= pulledAt(pulled)) { ring(pulled % 5 ? 'ping' : 'bell', PULLED[pulled], .42 + .04 * pulled, (pulled % 2 ? .9 : -.9) * (1 - c), { echo: .7, seconds: 1.2 }); pulled++; }
            pull(drone('grip', { q: 1.6 }), .3 * k, hz('D1') * 2 ** k, glide(90, 1300, c), 5 + 15 * k, .1 + .3 * k); blow(wind('inhale', { q: 1.1, echo: .3 }), 1.1 * k, glide(380, 5600, c), 0, .03);
            for (const name of ['grip', 'inhale', 'fire']) room.held.get(name).fall = .1;
        },
        genesis(t, live) {
            if (t < dawn.bang || t >= dawn.end) return;
            const small = live.opening ? OPENING_LEVEL : 1, first = dawn.births[0], last = dawn.births.at(-1);
            volume = small * (1 - .7 * smooth(last + .4, dawn.end, t));
            const sun = filterBus('sun'), rise = smooth(dawn.bang, dawn.disc, t), rest = smooth(dawn.disc + .4, first + .4, t);
            aim(sun.level, mix(1.05, .42, rest), .2); aim(sun.tune, glide(glide(260, live.opening ? 3000 : 6500, rise), 1500, rest * (1 - .5 * smooth(first, last, t))), .1);
            sing('dawn', 'organ', DAWN_PAD, t, { to: sun.in, level: .72, rise: .3, fall: 1.4 }); sing('voices', 'choir', DAWN_CHOIR, t, { to: sun.in, level: .8, rise: .35, fall: 1.5 });
            // The disc, turning
            const dust = bump(dawn.bang + .5, dawn.disc, first + 1, last, t);
            if (dust) blow(wind('dust', { q: .8, gusts: 1.5, echo: .3 }), .5 * dust, 420 + 160 * Math.cos(t * 2.4), .85 * Math.sin(t * 2.4), .05);
        },
    };
    const HOME_LINE = line(HOME_TUNE, HOME_TIMES, far.live + 1.5);

    // --- The acts, things that strike: [seconds, what] ---
    function clunk(i) { burst(.4, { from: 2400, to: 300, seconds: .09, echo: .5, pan: i / 3 - 1, out: here().clear }); boom(.13, { from: 95, to: 48, seconds: .3, drop: .1, echo: .5 }); }
    const events = {
        title: [],
        supernova: [
            [0, () => crash(1.5, 1, howLong('supernova', 0, nova.silence), .1)], [nova.silence, () => cut(.006)], [nova.bang, () => explode(false)],
            ...LAMPS.map((_, i) => [lampOut(i), () => clunk(i)]),
            [nova.hit, () => { boom(.85, { from: 72, to: 30, seconds: 1.4 }); burst(1.3, { from: 9000, to: 260, seconds: 1.4, attack: .02 }); crash(.3, .8); }],
            ...[0, .22, .37, .61, .8].map((k, i) => [mix(nova.shatter, nova.giants, k), () => crack([.9, .5, .7, .45, .6][i], [340, 620, 260, 480, 210][i], [0, -.6, .3, .7, -.3][i])]),
            // Splinters of the crust go by from left to right
            ...Array.from({ length: 18 }, (_, i) => { const k = (i + roll()) / 18, f = 1500 * 4.2 ** roll(), loud = .05 + .1 * roll() ** 2, side = clamp(mix(-1, 1, k) + (roll() - .5) * .5, -1, 1); return [mix(nova.shatter + .1, nova.giants + .1, k), () => ring('ping', f, loud, side, { to: here().glitter, seconds: .75, echo: 0 })]; }),
            ...NEBULA_TUNE.map((n, i) => [NEBULA_TIMES[i], () => ring('bell', n, .26, [-.4, .3, -.1, .4, 0][i], { echo: .9 })]),
        ],
        blackhole: [
            [hole.ignite, () => boom(.3, { from: 60, to: hz('D1'), seconds: 1.2, echo: .5 })],
            [hole.hero, () => { boom(.6, { from: 70, to: hz('Bb0'), seconds: 1.8 }); crash(.16, .5, 0, .8); }],
            [hole.cross, () => boom(.35, { from: 74, to: hz('D1'), seconds: 1.3 })],
            [hole.close, () => cut(.02)],
        ],
        inside: [
            [deep.open, () => { boom(.5, { from: 80, to: hz('D1'), seconds: 1.1 }); crash(.3, 1.1); burst(.8, { from: 12000, to: 700, seconds: .9, attack: .01 }); }],
            ...torrent(),
            [deep.worlds, () => { boom(.6, { from: 80, to: hz('Bb0'), seconds: 1.7, echo: .5 }); crash(.3, .55, 0, .9); }],
            ...['D4', 'A4', 'G4', 'D5', 'E5'].map((n, i) => [WORLD_TIMES[i], () => { ring('bell', hz(n) / 4, .4, 0, { echo: .6, seconds: 5 }); ring('bell', hz(n) * 2, .22, i % 2 ? .5 : -.5, { echo: .8 }); }]),
            [WORLD_TIMES[4], () => crash(.6, 1, howLong('inside', WORLD_TIMES[4], deep.end))],
        ],
        zoomout: [
            [0, () => cut(.7)],   // the white shrinks away, and leaves one note
            ...[far.planets, far.stars, far.galaxy, far.galaxies, far.web].map((at, i) => [at, () => boom(.11 + .015 * i, { from: 66, to: hz('D1'), seconds: .9, echo: .6 })]),
            ...HOME_TUNE.map((n, i) => [HOME_TIMES[i], () => ring('bell', n, i === 4 ? .34 : .24, [-.3, .3, -.2, .2, 0][i], { echo: .8 })]),
            [far.hand, () => { boom(.4, { from: 72, to: hz('D1'), seconds: 1.8, echo: .5 }); ring('bronze', 'D2', .5, 0, { echo: .6, seconds: 6 }); }],
        ],
        genesis: [
            [0, () => cut(.008)], [dawn.bang, () => explode(true)],
            ...dawn.births.map((at, i) => [at, () => {
                const [kind, note, loud, side, also] = BELLS[i];
                ring(kind, note, loud, side, { echo: .55 }); if (also) ring('bell', also, loud * .4, side, { echo: .6 });
                if (i === 5) for (let j = 0; j < 11; j++) rings.push([at + .08 + j * .075, j]);
            }]),
            [dawn.end, () => cut(1.4, false)],   // the picture is home, and the last chord dies away over it
        ],
    };
    // The motif as a flood, faster and faster, moving to a new root with each world
    function torrent() {
        const steps = [0, 7, 5, 12, 14], list = []; let t = deep.open + .04, i = 0;
        while (t < deep.worlds) {
            const k = ramp(deep.open, deep.worlds, t), up = [0, 12, 24, 12][Math.floor(i / 5) % 4] + TUNNEL_ROOTS[Math.min(3, Math.floor(k * 4))], f = hz('D4') * 2 ** ((steps[i % 5] + up) / 12), side = Math.sin(i * mix(.35, .9, k)), loud = (i % 5 ? .24 : .34) * (f > 1500 ? .6 : 1);
            list.push([t, () => ring(i % 5 ? 'ping' : 'bell', f, loud, side, { to: echoes().in, echo: 0, seconds: .45 })]);
            t += speed('inside', t) / mix(8, 20, k); i++;
        }
        return list;
    }

    // --- Keeping time ---
    let act = null, last = 0, heard = -1, squeezed = -1, playedAt = -1;
    const rings = [];   // Saturn's glitter, waiting its turn
    function moment(name, t, live) {
        const jumped = act !== null && act !== name && t > .1 || act === name && (t < last || t - last > now - playedAt + JUMP);
        if (jumped) { cut(SEEK_FADE); rings.length = 0; }
        const from = act !== name || jumped ? (t < .1 ? -1 : t - GRACE) : last;
        for (const [at, go] of events[name]) if (at > from && at <= t) go();
        frame++; muffle = OPEN; volume = 1;
        acts[name](t, live);
        if (name === 'zoomout' && t >= far.hand && !live.grasp) { const beat = x => Math.floor((x - far.hand) / HEART_SECONDS); if (beat(t) !== beat(from)) thump(.42, hz('A1')); }
        while (rings.length && rings[0][0] <= t) { const [, j] = rings.shift(); ring('ping', ['A6', 'D7', 'E7', 'F#7', 'A7'][j * 2 % 5], .05, Math.sin(j * 1.3) * .9, { to: here().glitter, echo: 0, seconds: 1.1 }); }
        letGo();
        if (room) { aim(room.ears, muffle, .025); aim(room.level, LEVEL * volume, .04); }
        act = name; last = t; playedAt = now;
    }
    const over = () => { act = null; rings.length = 0; gave = most = 0; pushed = false; };

    // While the sound is off the audio clock stands still: wait, and pick the film up where it is when it moves again
    return {
        ready,
        crush(c, pushing) {
            if (!room && !gone.length && !c) return;
            if (ctx.currentTime === squeezed) return;
            squeezed = ctx.currentTime; now = squeezed + LEAD;
            tidy();
            if (act && now - playedAt > .1) { cut(.5, false); over(); }   // the film has ended
            if (act) return;                                               // the opening is still playing
            frame++;
            if (c > 0) {
                const count = GIVES.filter(g => c >= g).length;
                if (pushing && count > gave) jolt(count - 1);
                gave = count; most = Math.max(most, c); strain(c);
                if (pushed && !pushing && c > .12) relief(c);
            } else { if (most > .3) whump(mix(.6, 1, most)); gave = most = 0; }
            pushed = pushing;
            letGo(); if (room) { aim(room.ears, OPEN, .05); aim(room.level, LEVEL, .05); }
        },
        play(name, t, live) {
            if (ctx.currentTime === heard) return;
            heard = ctx.currentTime; now = heard + LEAD; tidy(); moment(name, t, live);
        },
        stop(seconds = .4) { now = ctx.currentTime + LEAD; cut(seconds, false); over(); },
    };
}
