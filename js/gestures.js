// gestures.js — turns your hand into the same point / press / release / zoom calls the mouse makes.
//
// webcam.js finds 21 points of your hand in each webcam picture. see() reads what they mean, once a picture: whether you're
// pinching, making a fist, flicking or tapping. followHand() works out where your hand is by now, once a frame of the screen,
// and moves the pointer and the hand you see. Both are passed to interaction.js.

import * as THREE from 'three';
import { openSky, state } from './state.js';
import { pointTo, press, release, zoomBy, hidePointer, pointer, choosing, holdingSun } from './interaction.js';
import { surfaceMode } from './surface.js';
import { cyclePlanet, goBack, setCamera, showHold } from './ui.js';
import { openCamera, closeCamera, pictures } from './webcam.js';
import { follower, shaper } from './follow.js';
import { steering } from './steer.js';
import { tap } from './answers.js';
import { clamp, damp, mix, spring } from './helpers.js';

const { smoothstep } = THREE.MathUtils;
const video = document.getElementById('webcam'), canvas = document.getElementById('hand_canvas'), ctx = canvas.getContext('2d');

// ─── Sensitivity knobs ───────────────────────────────────────────────────────
const REACH = 1.9;                     // how many palm lengths your hand moves to go from the top of the screen to the bottom, about 18 cm. Sideways it is as sensitive as up and down
const REACH_MIN = 0.3, REACH_NEAR = 0.34, REACH_WIDE = 0.8;   // the least of the picture's height that takes, far from the camera and close to it, and the most of its width it takes to cross the screen
const ARRIVE_MS = 450, ARRIVE_X = 0.75, ARRIVE_Y = 0.6;   // while your hand comes up, the middle of the screen goes along with it by this much, so that you start near the middle wherever you hold it
const AWAY_MS = 1500;                  // gone for longer than this, and the next hand starts in the middle again
const PINCH_ON = 0.36, PINCH_OFF = 0.5;    // thumb-to-index gap in hand-lengths. The gap between the two stops flicker
const PINCH_STRAIGHT = 0.24, PINCH_SPREAD = 0.34;   // how close the thumb must be to count when the first finger is straight, and when the other fingers are up as well. People who point have those folded and rest their thumb beside the first; many pinch with all of them straight, and then the tips only seem to come this near
const DIP = 0.5, DIP_MS = 260;         // a gap that falls to this share of what it was, this quickly, counts as closed from PINCH_OFF on: a quick tap in which the tips only nearly touch, or touch between two pictures. It closed no hand of 37 people who pointed or clicked in the air
const TOUCH = 0.2;                     // closer than this and the two are touching, whatever the hand looks like
const PINCH_STEP = 0.1, QUICK_MS = 600, LOOSEN = 1.2;   // how far your fingers must part to end a tap, and close again to start another, if you only open them a little. Pinch nothing for longer than this and you are moving the view, so then they must part for good. And how quickly a hold may loosen without ending, per second
const SMEAR = 2.5, SMEAR_OFF = 1;      // the smear a quick hand leaves in a picture (js/follow.js) makes pinched fingers look a little open. For every palm length of it they must part this much further to end a tap, and this much further to end any hold
const PINCH_OPEN = 0.72;               // gap at which the cursor starts closing to show a pinch coming
const SETTLE_MS = 180;                 // closing your fingers changes how big your hand looks, so zoom starts measuring after this
const RELEASE_MS = 60, CRUSH_RELEASE_MS = 180;   // how long your fingers must be open to end a hold; higher = fewer accidental drops. The second is for squeezing the Sun, a long hold that one bad camera frame shouldn't spoil
const WENT = 0.25;                     // a hold in which your palm went further than this before your fingers opened, in palm lengths, moved the view and chose nothing
const STIR = [0.045, 0.11], RESTLESS = [0.135, 0.28], STIR_S = 0.05;   // how far your fingertips go by themselves from one picture to the next, in palm lengths. Below the first they only tremble. Above the second they are closing or opening, and then the pointer waits for them. Above the third it isn't clear yet whether you push or turn, and above the last nothing zooms. And how long that goes on after them, in seconds, for the rest of the hand is found a little late
const ON_ITS_WAY = [1, 2.5], HURRY = [1.9, 3.3], FURTHER = [0.7, 1.4], HOME = 6;   // but it never waits when your hand was going somewhere already, or goes faster than fingers can ever move a palm, both in palm lengths a second, or goes further than the fingertips do, as a multiple of their way. And how quickly it comes back to your hand when opening your fingers didn't undo all that closing them did, per second
const ZOOM_GAIN = 2.7;                 // how much a push or pull zooms
const ZOOM_START = 0.06, TURN_START = 0.16, ZOOM_SWITCH = 0.14, TURN_SWITCH = 0.3, ZOOM_LEAN = 4, DOUBT = 0.1, LATELY = 1;   // while holding: how far you push, or move sideways (in hand-lengths), before it decides which you mean; how big a push changes its mind, and how far sideways without one does; how much sideways a push may be; how much further a push must go that only the points in metres show; and how quickly it forgets what you did before, per second
const SQUEEZE = { start: 0.15, lately: 2, until: 0.5 };   // the same while you squeeze the Sun: how much bigger the push must be by the end of it, how quickly it forgets, and how far you have squeezed when pushing stops counting
const CATCH_UP = 14;                   // how quickly the view makes up for the part of a push that went by before it was sure, per second
const STANDS = 0.65, LEANS = 0.5, AGREES = 0.08;    // nothing begins unless your hand stands, its knuckles this share of a palm's length above its wrist (and once it does it may lean as far as the second: many hold it just about at the first, and it would stand and lie in turns): a hand on its way to your lap doesn't, nor does one that points at the camera, and both can look closed. It is measured in metres, because in the picture a hand that points at you is short. And you take hold of nothing unless the model is sure what it sees: then its points in metres, laid flat, lie within so many palm lengths of those in the picture. In photographs of 402 people pinching and 171 making a fist, 98 in 100 pass both; and 50 people who only pointed took hold of something in 32 of 177 clips, not in 70
const TUCKED = 0.8;                    // a finger folded further than this (measured like TIGHT) lies in your palm. When you point, the middle, ring and little finger do, and your thumb rests on them: 62 of 131 people who pointed touched their middle finger with it. In a back tap the middle finger comes out to meet the thumb, and the other two aren't both in your palm
const TAP_ON = 0.3, TAP_OFF = 0.45;    // back tap: thumb-to-middle-finger gap that counts as touching, and that counts as apart again
const TAP_CLEAR = 0.08;                // your first finger must be at least this much farther from your thumb, so an ordinary pinch never counts
const TAP_MS = 90;                     // how long thumb and middle finger must touch (about three camera frames, so one noisy frame can't do it)
const DRAG_RETURN_MS = 1800;           // after looking around, bringing your hand back the other way isn't a flick for this long
const SETTLE_AFTER_MS = 450;           // after you let go of a hold, how long before a flick or back tap can count: your hand is still moving and opening
const TAP_SHOW = 0.55;                 // gap at which the ring starts filling, to show a back tap coming
const SWIPE_TRAVEL = 0.75, SWIPE_MS = 260, SWIPE_COOLDOWN_MS = 600, SWIPE_RETURN_MS = 1300, SWIPE_UP = 0.65, SWIPE_REST_MS = 450, SWIPE_CONFIRM_MS = 130;   // a flick: an open hand crossing this many hand-lengths in this long. Higher travel = harder to set off by accident. Bringing your hand back straight afterwards doesn't count, nor does leaving a button or raising your hand into view
const SWIPE_UNSEEN_MS = 200;           // a quick hand can be out of sight on the way. This much of that time doesn't count
const FLICK_BACK = 0.4, FLICK_BACK_MS = 900;   // a flick only counts once your hand comes back this share of the way, this soon. Pointing somewhere quickly and staying there isn't a flick
const LOST_MS = 400, LOST_HOLDING_MS = 1000;   // brief dropouts are ignored, and longer ones while you hold something: a quick turn in a dark room is one long smear, and your hand is found again at the end of it. But not when you hold the Sun, which would go on giving way
const UNSEEN_MS = 160, BACK_MS = [100, 450], MAKE_UP_S = 0.45;   // out of sight for longer than the first of these, and the view makes up for what your hand did meanwhile, in about this many seconds. All of what it does in the first moments after it is back counts as that, and then less and less
const BELIEVE_MS = 500, TIGHT = 0.7, CLOSING = 0.75, LONG = 0.33;   // after this long without a clear picture your hand is what it looks like. Before that a fist only counts if at least three fingers are folded this far: how far the tip is from the wrist, compared with the middle knuckle. And the fist of a hand that was pointing, if thumb and first finger had already come this near to each other, compared with how far apart they usually are. In a smear longer than the last of these, in palm lengths, that can't be seen
const PALM_M = 0.095;                  // how long a palm is, in metres
const DRAWN_SIZE = 0.6;                // how big your hand is drawn, compared with the webcam
// ─────────────────────────────────────────────────────────────────────────────
const UNPLUGGED_MS = 1000;             // no new picture for this long, and the camera has been unplugged: let go, so the mouse works again

export async function startHand() {
    if (state.hand.camera === 'on' || state.hand.camera === 'loading') return;
    setCamera('loading');
    try { await openCamera(see, () => { lose(); goneAt = -1e9; }); setCamera('on'); }   // your other hand starts in the middle
    catch (err) { console.warn('Hand control unavailable:', err); stopHand(); setCamera('blocked'); }
}
export function stopHand() { closeCamera(); lose(); setCamera('off'); }

// Where the middle of your palm is, which way it points and how big it looks: each followed by itself, so that a moving hand doesn't zoom and a still one doesn't turn
const place = follower(), arrow = follower(), large = follower(), shape = shaper();
let seenAt = 0, takenAt = 0, clearAt = 0, foundAt = 0, goneAt = -1e9, unseen = true, wide = 0, sized = 0, near = 0, pose = null, parted = Infinity, usual = 1;   // parted: how far thumb and first finger were apart in the last picture, if that could be seen. usual: how far they are while you point
let flick = null, uiAt = 0, releasedAt = -1e9, held = null, back = null, holding = false, fresh = false, low = 0, high = Infinity, openSince = null, intent = null, owed = 0, tapAt = null, tapped = true, lastSwipe = -1e9, lastDir = 0, path = [], gaps = [], raised = false, known = false;   // fresh: your fingers have been seen open since the last hold. known: your hand has been something else than a fist since it came. One that comes as a fist may only hold up your chin, and takes hold of nothing until then
function lose() {
    if (state.hand.tracked && seenAt - foundAt > ARRIVE_MS) goneAt = seenAt;   // what was there for a moment wasn't your hand
    holding = false; fresh = pointer.crush > 0; held = null; flick = null; high = Infinity; intent = null; pointer.zooming = false; path = []; gaps = []; tapAt = null; tapped = true; state.hand.tracked = false; unseen = true; showHold(0);
    for (const f of [place, arrow, large, shape]) f.reset(); for (const m of madeUp) m.set(0); owing = [0, 0]; made = [0, 0];
    wide = sized = near = stirred = going = 0; slip = [0, 0]; last = middleWas = null; hidePointer(); pointer.strength = 0;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
}

// ─── Once a picture ──────────────────────────────────────────────────────────
// Closing your hand moves what looks like the middle of your palm, by up to a fifth of its length, and opening it moves that back. But your hand is still where it was, so this takes it off again, and choosing something never moves the pointer
let stirred = 0, going = 0, slip = [0, 0], middleWas = null;   // how much your fingertips stir, how fast your hand goes while they don't, and how far they have moved the middle
function steady(middle, bent, size, apart, again) {
    const went = middleWas ? middle.map((m, i) => m - middleWas[i]) : [0, 0], far = Math.hypot(...went) / size, speed = far / Math.max(apart, 4e-3); middleWas = middle;
    stirred = again ? 0 : Math.max(bent, stirred * Math.exp(-apart / STIR_S));
    const share = smoothstep(stirred, ...STIR) * (1 - smoothstep(going, ...ON_ITS_WAY)) * (1 - smoothstep(speed, ...HURRY)) * (1 - smoothstep(far, ...FURTHER.map(f => f * stirred)));   // how much of the way it went was only your fingers
    if (stirred < STIR[1] || going > ON_ITS_WAY[0] || speed > HURRY[1]) going = damp(going, speed, 20, apart);
    const stays = holding ? 1 : Math.exp((share - 1) * HOME * apart);   // while you hold something nothing moves by itself
    slip = slip.map((s, i) => (s + went[i] * share) * stays); return middle.map((m, i) => m - slip[i]);
}

// The points in metres, laid flat on those in the picture: how large a metre is where your hand is, in heights of the picture, and how far they are off. A hand that tilts looks shorter, but this stays as it is
function lay(flat, solid) {
    const around = points => { const middle = [0, 1].map(k => points.reduce((sum, p) => sum + p[k], 0) / points.length); return points.flatMap(p => [p[0] - middle[0], p[1] - middle[1]]); };
    const a = around(flat), b = around(solid), times = (v, w) => v.reduce((sum, x, i) => sum + x * w[i], 0), scale = times(a, b) / times(b, b);
    return { scale, off: Math.hypot(...a.map((x, i) => x - b[i] * scale)) / Math.sqrt(flat.length) };
}

// `l` is the hand in it, if there is one, `now` is when it was taken, and `world` the same points in metres, as far as the model can tell
function see(l, now, world) {
    const hand = state.hand, aspect = video.videoWidth / video.videoHeight, clock = performance.now();
    if (!l) {
        const chose = holding && held.fresh && held.parting > 0; unseen = true;   // your fingers had begun to open when your hand went out of sight
        if (hand.tracked && clock - seenAt > (holding && !pointer.crush && !chose ? LOST_HOLDING_MS : LOST_MS)) { if (chose) release(false, true, held.partedAt); lose(); }
        return;
    }
    const wasUnseen = unseen; unseen = false;   // a computer that is slow to look at the pictures hasn't lost your hand
    if (!hand.tracked) { foundAt = clock; pose = null; usual = 1; if (clock - goneAt > AWAY_MS) known = fresh = false; }   // back after a moment it is the same hand, and goes on squeezing the Sun if it did
    else if (wasUnseen && clock - seenAt > UNSEEN_MS) { if (intent?.mode === 'zoom') foundAgain = clock; else backAt = clock; }   // you came too close for the camera while you pushed: the way back into the picture isn't turning the view
    const late = now - takenAt, apart = clamp(late / 1000, 0, 0.2); takenAt = now; seenAt = clock;
    const dist = (a, b) => Math.hypot((l[a].x - l[b].x) * aspect, l[a].y - l[b].y);
    // How long the palm looks. Everything is measured against it, so near and far hands behave the same.
    const size = Math.max(dist(0, 9), dist(5, 17) * 1.35, 1e-4), smooth = wide || size;
    // As you see yourself in a mirror, in heights of the picture from its middle. A recording may not have the points in metres
    const flat = l.map(p => [(0.5 - p.x) * aspect, 0.5 - p.y, p.z * aspect]), solid = world?.map(p => [-p.x, -p.y, p.z]) ?? flat, { middle, arrow: points, smear, sure, bent } = shape.see(flat, size);
    place.see(steady(middle, bent, size, apart, wasUnseen), now, smooth); arrow.see(points, now, smooth); sized = mix(sized || size, size, sure); const laid = lay(flat, solid); near = !world ? sized : laid.scale > 0 ? mix(near || laid.scale * PALM_M, laid.scale * PALM_M, sure) : near || sized; large.see([sized], now, smooth);
    if (wasUnseen) parted = Infinity; if (sure > 0.5 || wasUnseen) clearAt = now;
    const clear = sure > 0.5 || now - clearAt > BELIEVE_MS;   // in a smear your hand still is what it was in the last clear picture, for a while

    // A finger is up when its tip is farther from the wrist than its middle knuckle, down when clearly closer
    const folds = [[8, 6], [12, 10], [16, 14], [20, 18]].map(([t, p]) => dist(t, 0) / dist(p, 0)), up = folds.map(f => f > 1.05), down = folds.map(f => f < 0.95);
    const sides = [dist(0, 9), dist(5, 17)], gap = dist(4, 8) / size, mid = dist(4, 12) / size;
    const palm = solid[9].map((v, i) => v - solid[0][i]); raised = palm[1] > Math.hypot(...palm) * (raised && hand.tracked ? LEANS : STANDS) || !clear && hand.tracked && raised;   // a smear can hide that it still stands
    const straight = dist(8, 0) > dist(6, 0) * 1.2;   // a pinch bends the first finger; a thumb resting beside a straight one isn't a pinch
    // A pinch with the other fingers tucked in isn't a fist
    const fist = down[0] && down.filter(Boolean).length >= 3, open = up.every(Boolean);
    // Thumb on the middle finger while the first finger stays away from it: the back tap (Meta's glasses use the same one)
    const toMiddle = !fist && !down[0] && mid + TAP_CLEAR < gap, snap = toMiddle && raised && folds[1] > TUCKED && Math.max(folds[2], folds[3]) > TUCKED;
    // In a smear a finger that points disappears as if it were folded, and those of an open hand look half folded. So a hand that seems to have closed since the last clear picture is doubtful.
    // But a finger disappears from one picture to the next, and what is left looks like a fist. So a hand that points is believed when it was seen to be closing, and when it looks like a pinch.
    // One that has just come may have been pointing all along, and the first picture of it can look like anything
    const closing = parted < (fist ? usual * CLOSING : Infinity), doubt = !clear && (!hand.tracked || (pose && pose !== 'pointing' ? fist && folds.filter(f => f < TIGHT).length < 3 : !up[1] && !up[2] && !closing)), strength = fist ? 1 : toMiddle && mid < TAP_SHOW ? 0 : clamp((PINCH_OPEN - gap + (holding ? SMEAR * smear * (1 - sure) : 0)) / (PINCH_OPEN - PINCH_ON));
    pointer.strength = doubt && !holding ? Math.min(pointer.strength, strength) : strength; parted = fist || smear > LONG || wasUnseen ? Infinity : gap;

    // Pinch or fist = hold
    const ax = (l[5].x + l[9].x) / 2 + (l[9].x - l[0].x) * 0.5, ay = (l[5].y + l[9].y) / 2 + (l[9].y - l[0].y) * 0.5;   // just past the knuckles, where a flick shows most
    gaps = gaps.filter(g => now - g[0] < DIP_MS); const dip = clear && going < ON_ITS_WAY[0] && up[2] && up[3] && gaps.some(([, g, at]) => gap < g * DIP && Math.hypot(...middle.map((m, i) => m - at[i])) < size * WENT); gaps.push([now, gap, middle]);
    if (holding) low = Math.min(gap, damp(low, gap, LOOSEN, apart)); else high = Math.max(high, gap);
    const tapping = holding && !pointer.dragging && !pointer.zooming && !pointer.crush && (choosing() || now - intent.t < QUICK_MS);   // once you're moving the view or squeezing the Sun, only clearly open fingers let go
    // What you chose with a fist you let go as soon as your first finger is up. But if that still touches the thumb, it never was a fist: a pinch on its way can look like one
    const pinched = low + PINCH_STEP + SMEAR * smear, risen = held?.fist && up[0] && gap > TOUCH, closed = fist || (holding ? gap < PINCH_OFF + SMEAR_OFF * smear && !(tapping && (risen || gap > pinched)) : !toMiddle && gap < (dip ? PINCH_OFF : !straight ? PINCH_ON : open ? PINCH_SPREAD : PINCH_STRAIGHT) && gap < high - PINCH_STEP);
    // Did your fingers open before your hand went, or after? You choose something and are off at once, so there is often one picture of it, with your fingers only half open, and then your hand is a smear or out of sight.
    // So while your hand is where it closed, every picture counts for as much as they are further apart than pinched fingers look. After that it can only count against it: fingers that are still closed then hadn't opened
    if (holding && !fist) {
        const says = gap - (held.fist ? PINCH_ON : Math.min(PINCH_OFF + PINCH_STEP, pinched)), still = Math.hypot(...middle.map((m, i) => m - held.middle[i])) / sized < WENT;
        if (still && held.parting <= 0) { held.parting = 0; held.partedAt = clock; } held.parting += still ? says : Math.min(says, 0);
    }
    // When a clear picture showed them well apart, a smear in which they look closed again is only your hand on its way
    if (holding && !closed) { openSince ??= now; held.opened ||= clear && (risen || gap > PINCH_OFF + PINCH_STEP); }
    else if (holding && (clear || !held.opened)) { openSince = null; held.opened = false; }
    if (closed && !holding && !doubt && raised && known && laid.off < AGREES * size) { holding = true; low = fist ? 9 : gap; intent = { size: sized, near, sides, x: middle[0] / near, y: middle[1] / near, t: now, mode: null }; path = []; flick = null; held = { ax, ay, middle, fist, fresh, opened: false, parting: 0, partedAt: clock }; openSince = null; fresh = false; const found = clock - backAt < BACK_MS[1]; backAt = -1e9; press(found, held.fresh); }
    else if (holding && openSince !== null && now - openSince >= (pointer.crush > 0 ? CRUSH_RELEASE_MS : RELEASE_MS)) { holding = false; high = gap; intent = null; pointer.zooming = false; path = []; releasedAt = now;
        // remember which way the hold moved, so the stroke back to where you started doesn't count as a flick
        const mx = (ax - held.ax) * aspect / size, my = (ay - held.ay) / size;
        back = Math.hypot(mx, my) > 0.3 ? { x: Math.sign(mx), y: my > 0.3 ? 1 : 0, until: now + DRAG_RETURN_MS } : null;
        const chose = held.fresh && held.parting > 0, opened = held.partedAt; held = null;
        release(false, chose, opened); }
    if (clear && !closed) fresh = true; known ||= hand.tracked && open || clear && !fist;   // a smear makes open fingers look folded, and not the other way round. Only the first picture can look like anything
    const settled = now - releasedAt > SETTLE_AFTER_MS;

    // While holding, decide early whether you mean to turn or to zoom, and stick with it until you clearly do the other,
    // so a push doesn't also swing the view
    const x = middle[0] / near, y = middle[1] / near;   // in hand-lengths, so a hand that is only pushed straight ahead stays where it is
    if (intent) {
        // Holding the Sun begins to squeeze it, and then only a quick push is one: a hand held out for that long drifts
        const squeezing = pointer.crush > 0 && intent.mode !== 'zoom';
        if (now - intent.t < SETTLE_MS || !intent.mode && stirred > RESTLESS[0] || squeezing && pointer.crush > SQUEEZE.until || clock - foundAgain < BACK_MS[1]) Object.assign(intent, { size: sized, near, sides, x, y });
        // Nearer makes your palm both longer and wider. A fist that opens only changes its length, and a hand that turns only its width. But whoever pulls back tilts their hand too, and it shrinks far more one way than the other. So the points in metres, which say how near it is, count as well: less at first, for they jump when fingers close, and in full once you are pushing
        const { mode } = intent, grown = [smooth / intent.size, sized / intent.size, ...sides.map((s, i) => s / intent.sides[i])].map(Math.log), both = grown.every(g => g * grown[0] > 0) ? Math.min(...grown.map(Math.abs)) : 0, nearer = Math.log(near / intent.near), push = mode === 'zoom' ? Math.max(both, Math.abs(nearer)) : Math.max(both, nearer * grown[0] > 0 ? Math.abs(nearer) - DOUBT : 0), across = Math.hypot(x - intent.x, y - intent.y);
        if (push > (mode === 'turn' ? ZOOM_SWITCH : squeezing ? ZOOM_START + pointer.crush * SQUEEZE.start : ZOOM_START) && push * ZOOM_LEAN > across) { if (!mode) owed = grown[0]; intent.mode = 'zoom'; }
        else if (!squeezing && across > (mode ? Math.max(TURN_SWITCH, push * ZOOM_LEAN) : TURN_START)) intent.mode = 'turn';
        // To change its mind it goes by what you did lately. An arm swings in a curve, so a long turn brings your hand nearer or takes it away, little by little
        if (mode || squeezing) { const k = intent.mode === mode ? 1 - Math.exp(-(squeezing ? SQUEEZE.lately : LATELY) * apart) : 1; intent.size = mix(intent.size, sized, k); intent.near = mix(intent.near, near, k); intent.sides = sides.map((s, i) => mix(intent.sides[i], s, k)); intent.x = mix(intent.x, x, k); intent.y = mix(intent.y, y, k); }
        pointer.zooming = intent.mode === 'zoom';
    }
    // Open-hand flick sideways: next / previous planet
    if (wasUnseen && smear / late * SWIPE_MS > SWIPE_TRAVEL) for (const p of path) p.t += clamp(late - pictures.each * 1.5, 0, SWIPE_UNSEEN_MS);
    const loose = raised && !holding && !fist && up.filter(Boolean).length >= 3;
    if (steering()) path = [];   // held at the side to turn the view: what it does there isn't a flick. But a wide flick may get that far
    path = path.filter(p => now - p.t < SWIPE_MS); path.push({ ax, ay, t: now, loose });
    const start = path[0], sx = (ax - start.ax) * aspect / size, sy = (ay - start.ay) / size;
    const dir = Math.sign(sx), since = now - lastSwipe;
    if (pointer.over?.type === 'ui') uiAt = now;
    const free = loose && start.loose && settled && state.isSelectionMode && !openSky() && pointer.over?.type !== 'ui' && now - foundAt > SWIPE_REST_MS;   // among the stars your hand goes all over the sky
    // Standing on a planet, a sideways flick would yank you off it, so only the back tap or a flick up leaves
    const returning = back && now < back.until;
    if (!flick && free && !surfaceMode() && !(returning && dir === -back.x) && Math.abs(sx) > SWIPE_TRAVEL && Math.abs(sx) > Math.abs(sy) * 2.5 && since > (dir === lastDir ? SWIPE_COOLDOWN_MS : SWIPE_RETURN_MS)) flick = { go: () => cyclePlanet(dir), t: now, dir, up: false, start, far: 0 };
    // Upwards: back to the whole system
    else if (!flick && free && !(returning && back.y > 0) && now - uiAt > SWIPE_REST_MS && sy < -SWIPE_UP && -sy > Math.abs(sx) * 2 && since > SWIPE_COOLDOWN_MS) flick = { go: goBack, t: now, dir: 0, up: true, start, far: 0 };
    if (flick) {
        // How far out the hand is along the flick. It fires on the way back, so pointing quickly at something and staying there never does
        const out = flick.up ? (flick.start.ay - ay) / size : (ax - flick.start.ax) * aspect / size * flick.dir;
        flick.far = Math.max(flick.far, out);
        if (pointer.over?.type === 'ui' || holding || now - flick.t > FLICK_BACK_MS) flick = null;   // on your way to a button, or never came back
        else if (now - flick.t > SWIPE_CONFIRM_MS && flick.far - out > flick.far * FLICK_BACK && loose) { lastSwipe = now; lastDir = flick.dir; path = []; flick.go(); flick = null; }
    }
    // Back tap: thumb to middle finger, once. It fires as they touch; part them to tap again
    const touching = snap && !holding && settled && mid < TAP_ON;
    if (clear && mid > TAP_OFF) tapped = false;
    tapAt = touching && !tapped ? tapAt ?? now : null;
    if (tapAt !== null && now - tapAt >= TAP_MS) { tapAt = null; tapped = true; flick = null; tap('back'); goBack(); }
    showHold(tapped && snap ? 1 : snap && !holding ? (TAP_SHOW - mid) / (TAP_SHOW - TAP_ON) : 0);

    if (clear) usual = pose === 'pointing' ? mix(usual, gap, 1 - Math.exp(-4 * apart)) : gap;
    if (clear || intent?.t === now) pose = fist ? 'fist' : up[0] && !up[1] && !up[2] && !up[3] && gap > PINCH_OFF ? 'pointing' : 'hand';
    hand.pose = fist ? 'fist' : snap && (tapped || touching) ? 'back tap' : snap && mid < TAP_OFF ? 'nearly a back tap' : open ? 'open hand' : gap < PINCH_OFF ? 'pinch' : 'hand';
    hand.near = smooth > 0.46; hand.far = smooth < 0.1; hand.edge = [0, 5, 9, 17, 8].some(i => l[i].x < -0.02 || l[i].x > 1.02 || l[i].y < -0.02 || l[i].y > 1.06);
    hand.tracked = true; hand.raised = raised; hand.grip = holding ? 1 : 0;

    if (canvas.width !== video.videoWidth || canvas.height !== video.videoHeight) { canvas.width = video.videoWidth; canvas.height = video.videoHeight; }
    ctx.clearRect(0, 0, canvas.width, canvas.height); ctx.fillStyle = holding ? '#ffb066' : '#fff';
    l.forEach(p => { ctx.beginPath(); ctx.arc(p.x * canvas.width, p.y * canvas.height, canvas.height / 96, 0, 2 * Math.PI); ctx.fill(); });
}

// ─── Once a frame ────────────────────────────────────────────────────────────
// Which part of the picture stands for the whole screen: its middle, and how high it is, in heights of the picture. It starts where you hold up your hand.
// Reach past the edge of the screen and it comes along, as a mouse does on its mat, so the way back always starts at once
const part = { x: 0, y: 0, high: 0 }; let last = null;
function onScreen(x, y, size, nearer, now, dt) {
    const [lastX, lastY] = last ?? [x, y]; last = [x, y];
    const screen = innerWidth / innerHeight, most = video.videoWidth / video.videoHeight * REACH_WIDE, across = high => Math.min(high * screen, most) / 2;
    const want = clamp(REACH * size, REACH_MIN, Math.max(REACH_NEAR, 0.94 - 1.93 * size));   // close to the camera there is less room to move before your fingertips or wrist leave the picture
    if (!part.high || now - foundAt < ARRIVE_MS && foundAt - goneAt > AWAY_MS) {
        part.high = want; const room = video.videoWidth / video.videoHeight / 2 - across(want) - size * 0.4, level = -0.25 * size;   // level: where there is as much room above your fingertips as below your wrist
        part.x = room > 0 ? clamp(x * ARRIVE_X, -room, room) : 0; part.y = mix(level, y, ARRIVE_Y);
    } else {
        const was = across(part.high), u = (x - part.x) / was, v = (y - part.y) / part.high * 2;
        if (!holding) part.high = damp(part.high, want, 1.2, dt);
        part.x = x - clamp(u, -1, 1) * across(part.high); part.y = y - clamp(v, -1, 1) * part.high / 2;   // so the pointer stays where it is while the part grows
    }
    // Where it points, and how far it moved, which goes on past the edge. A hand that comes nearer goes outwards in the picture by as much as it grows, and that isn't moving
    const wide = across(part.high), moved = n => [(x - lastX * n) / wide, (y - lastY * n) / part.high * 2], all = moved(1), own = moved(nearer);
    return [clamp((x - part.x) / wide, -1, 1), clamp((y - part.y) / part.high * 2, -1, 1), ...Math.hypot(...own) < Math.hypot(...all) ? own : all];
}

// While your hand couldn't be seen the view stood still. It makes up for that gently, where your hand and the pointer are back at once
const madeUp = [spring(0), spring(0)]; let backAt = -1e9, foundAgain = -1e9, owing = [0, 0], made = [0, 0];
function makeUp(moved, now, dt) {
    if (!holding || pointer.zooming) { owing = [0, 0]; made = [0, 0]; pointer.owed = [0, 0]; for (const m of madeUp) m.set(0); return moved; }   // pushing or pulling holds the view still
    const later = 1 - smoothstep(now - backAt, ...BACK_MS), out = moved.map((m, i) => { const before = made[i]; owing[i] += m * later; made[i] = madeUp[i].to(owing[i], MAKE_UP_S, dt); return m * (1 - later) + made[i] - before; });
    pointer.owed = owing.map((o, i) => o - made[i]); return out;   // let go before it has made up for all of it, and the view glides the rest of the way
}

// The hand is drawn so that the pointer lies between your thumb and first finger, where a pinch closes. If you point with one finger it lies at its tip, and a fist closes round it
const round = spring(0), single = spring(0), CHANGE_S = 0.25, INSIDE = [0.2, 0];   // how much it is a fist and how much a single finger, how quickly that changes, and where the middle of a fist is, seen from the palm
export function followHand(now, dt) {
    const hand = state.hand; if (!hand.tracked) return;
    if (performance.now() - pictures.last > UNPLUGGED_MS) return lose();
    const [mx, my] = place.at(now), [ax, ay] = arrow.at(now), [size] = large.at(now), joints = shape.at(dt);
    const [x, y, ...moved] = onScreen(mx, my, size, wide && intent && !intent.mode ? size / wide : 1, now, dt); pointTo(x, y, 'hand', makeUp(moved, now, dt), moved);   // nearer: until it is sure that you are turning the view
    if (wide && pointer.zooming && pointer.pressed) { const late = owed * (1 - Math.exp(-CATCH_UP * dt)); owed -= late; zoomBy((wide / size) ** (ZOOM_GAIN * (1 - smoothstep(stirred, ...RESTLESS))) * Math.exp(-ZOOM_GAIN * late)); }
    if (!wide) { round.set(0); single.set(0); } wide = size;

    const [thumb, knuckle, first] = [4, 7, 8].map(i => joints[i]), fist = round.to(pose === 'fist' || pointer.crush > 0 || holdingSun() > 0 ? 1 : 0, CHANGE_S, dt), one = single.to(pose === 'pointing' ? 1 : 0, CHANGE_S, dt);
    const at = INSIDE.map((inside, k) => mix(mix((thumb[k] + first[k]) / 2, first[k] * 1.3 - knuckle[k] * 0.3, one), inside, fist));
    const long = Math.hypot(ax, ay), screen = innerWidth / innerHeight;
    joints.forEach(([u, v, z], i) => {
        const p = hand.points[i]; u -= at[0]; v -= at[1];
        p[0] = x + (u * ax - v * ay) * 2 * DRAWN_SIZE / screen; p[1] = y + (u * ay + v * ax) * 2 * DRAWN_SIZE; p[2] = z * long * DRAWN_SIZE * 0.75;
    });
    hand.present = true; hand.size = clamp(size * 2 * DRAWN_SIZE, 0.1, 0.6);
}
