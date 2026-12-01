// gestures.js — turns the webcam into the same point / press / release / zoom calls the mouse makes.
//
// MediaPipe runs in the browser (WebAssembly + GPU) and returns 21 hand points every frame.
// Nothing is uploaded. This file works out where you're pointing and whether you're
// pinching, and passes that to interaction.js.

import { state } from './state.js';
import { pointTo, press, release, zoomBy, hidePointer, pointer } from './interaction.js';
import { cyclePlanet, goBack, setCamera, showHold } from './ui.js';
import { clamp } from './helpers.js';

const CDN = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.9';
const video = document.getElementById('webcam'), canvas = document.getElementById('hand_canvas'), ctx = canvas.getContext('2d');
let model = null, stream = null, lastVideoTime = -1;

// ─── Sensitivity knobs ───────────────────────────────────────────────────────
const REACH_X = 1.55, REACH_Y = 2.1;   // >1 means you reach the screen edges without leaving the camera's view
const CENTRE_Y = 0.38;                 // height in the webcam picture that means mid-screen. A little high, so reaching the dock keeps your wrist in view
const PINCH_ON = 0.27, PINCH_OFF = 0.42;   // thumb-to-index gap in hand-lengths. The gap between the two stops flicker
const PINCH_OPEN = 0.62;               // gap at which the cursor starts closing to show a pinch coming
const RELEASE_MS = 60;                 // how long your fingers must be open to end a hold; higher = fewer accidental drops
const ZOOM_GAIN = 1.9;                 // how much a push or pull zooms
const ZOOM_START = 0.06, TURN_START = 0.09, ZOOM_SWITCH = 0.2;   // while holding: how far you push, or move sideways, before it decides which you mean; and how big a push changes its mind
const BACK_HOLD_MS = 800;              // ✌🏻 hold to go back
const HOLD_STEADY = 3.5;               // fastest drift (hand-lengths a second) while holding a V
const SWIPE_TRAVEL = 1.0, SWIPE_MS = 220, SWIPE_COOLDOWN_MS = 700;   // a flick: an open hand crossing this many hand-lengths in this long. Higher travel = harder to set off by accident
const LOST_MS = 250;                   // brief dropouts are ignored
const DRAWN_SIZE = 0.6;                // how big your hand is drawn, compared with the webcam
// ─────────────────────────────────────────────────────────────────────────────

// Fetch the hand model early so switching it on feels instant.
export function preloadModel() { return loadModel().catch(() => {}); }
let loading = null;
function loadModel() {
    return loading ??= (async () => {
        const { HandLandmarker, FilesetResolver } = await import(CDN);
        const vision = await FilesetResolver.forVisionTasks(CDN + '/wasm');
        // How certain MediaPipe has to be before it decides something is a hand, 0 to 1.
        // Higher = pickier, so it ignores things that aren't really hands.
        model = await HandLandmarker.createFromOptions(vision, {
            baseOptions: { modelAssetPath: 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task', delegate: 'GPU' },
            runningMode: 'VIDEO', numHands: 1,
            minHandDetectionConfidence: 0.7, minHandPresenceConfidence: 0.7, minTrackingConfidence: 0.7
        });
    })().catch(err => { loading = null; throw err; });
}

export async function startHand() {
    if (state.hand.camera === 'on' || state.hand.camera === 'loading') return;
    setCamera('loading');
    try {
        // Ask for the camera first: the browser only shows its prompt promptly after a click
        const devices = (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'videoinput');
        const pick = devices.find(d => d.label.toLowerCase().includes('built-in')) || devices[0];
        stream = await navigator.mediaDevices.getUserMedia({ video: pick?.deviceId ? { deviceId: pick.deviceId } : true });
        await loadModel();
        video.srcObject = stream; await video.play();
        canvas.width = video.videoWidth; canvas.height = video.videoHeight;
        setCamera('on'); track();
    } catch (err) {
        console.warn('Hand control unavailable:', err);
        stopHand(); setCamera('blocked');
    }
}

export function stopHand() {
    stream?.getTracks().forEach(t => t.stop()); stream = null; video.srcObject = null;
    lose(); setCamera('off');
}

// One-Euro filter: smooths jitter when you're still, follows tightly when you move
function makeOneEuro(minCutoff, beta, dCutoff = 1.0) {
    let xPrev = null, dxPrev = 0, tPrev = 0;
    const alpha = (cutoff, dt) => { const r = 2 * Math.PI * cutoff * dt; return r / (r + 1); };
    const f = (x, t) => {
        if (xPrev === null) { xPrev = x; tPrev = t; return x; }
        const dt = Math.max((t - tPrev) / 1000, 1e-3), dx = (x - xPrev) / dt;
        const aD = alpha(dCutoff, dt); dxPrev = aD * dx + (1 - aD) * dxPrev;
        const a = alpha(minCutoff + beta * Math.abs(dxPrev), dt);
        xPrev = a * x + (1 - a) * xPrev; tPrev = t; return xPrev;
    };
    f.reset = () => { xPrev = null; dxPrev = 0; };
    return f;
}
const fX = makeOneEuro(1.5, 2.2), fY = makeOneEuro(1.5, 2.2), fSize = makeOneEuro(1.2, 0.3);

let holding = false, openSince = null, intent = null, prev = null, seenAt = 0, backStart = null, lastSwipe = 0, path = [];
function lose() {
    holding = false; intent = null; pointer.zooming = false; path = []; prev = null; backStart = null; state.hand.tracked = false; showHold(0);
    fX.reset(); fY.reset(); fSize.reset(); hidePointer(); pointer.strength = 0;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
}

function track() {
    if (!stream) return;
    requestAnimationFrame(track);
    if (lastVideoTime === video.currentTime) return;
    lastVideoTime = video.currentTime;
    const now = performance.now(), l = model.detectForVideo(video, now).landmarks?.[0];
    if (!l) { if (state.hand.tracked && now - seenAt > LOST_MS) lose(); return; }
    seenAt = now;
    read(l, now);
}

function read(l, now) {
    const aspect = video.videoWidth / video.videoHeight, hand = state.hand;
    const dist = (a, b) => Math.hypot((l[a].x - l[b].x) * aspect, l[a].y - l[b].y);
    // How long the palm looks. Everything is measured against it, so near and far hands behave the same.
    const size = Math.max(dist(0, 9), dist(5, 17) * 1.35, 1e-4), smooth = fSize(size, now);
    // A finger is up when its tip is farther from the wrist than its middle knuckle, down when clearly closer
    const up = [[8, 6], [12, 10], [16, 14], [20, 18]].map(([t, p]) => dist(t, 0) > dist(p, 0) * 1.05);
    const down = [[8, 6], [12, 10], [16, 14], [20, 18]].map(([t, p]) => dist(t, 0) < dist(p, 0) * 0.95);
    const fist = down.filter(Boolean).length >= 3, open = up.every(Boolean), vee = up[0] && up[1] && down[2] && down[3];
    const gap = dist(4, 8) / size;

    // Where you're pointing: just past the knuckles. Those don't move when you pinch, so the cursor stays put.
    const ax = (l[5].x + l[9].x) / 2 + (l[9].x - l[0].x) * 0.5, ay = (l[5].y + l[9].y) / 2 + (l[9].y - l[0].y) * 0.5;
    const x = fX(clamp((1 - 2 * ax) * REACH_X, -1, 1), now), y = fY(clamp((CENTRE_Y - ay) * 2 * REACH_Y, -1, 1), now);
    pointTo(x, y, 'hand');
    pointer.strength = fist ? 1 : vee ? 0 : clamp((PINCH_OPEN - gap) / (PINCH_OPEN - PINCH_ON));

    // Pinch or fist = hold
    const closed = !vee && (fist || gap < (holding ? PINCH_OFF : PINCH_ON));
    openSince = closed ? null : openSince ?? now;
    if (closed && !holding) { holding = true; intent = { size: smooth, x, y, mode: null }; press(); }
    else if (holding && openSince !== null && now - openSince >= RELEASE_MS) { holding = false; intent = null; pointer.zooming = false; release(); }

    if (prev) {
        // While holding, decide early whether you mean to turn or to zoom, then stick with it,
        // so a push doesn't also swing the view
        if (intent) {
            const push = Math.abs(Math.log(smooth / intent.size)), across = Math.hypot(x - intent.x, y - intent.y);
            if (push > (intent.mode === 'turn' ? ZOOM_SWITCH : ZOOM_START) && (intent.mode === 'turn' || push * 2.2 > across)) intent.mode = 'zoom';
            else if (!intent.mode && across > TURN_START) intent.mode = 'turn';
            pointer.zooming = intent.mode === 'zoom';
            if (pointer.zooming && smooth !== prev.smooth) zoomBy(Math.exp(-Math.log(smooth / prev.smooth) * ZOOM_GAIN));
        }
        // Open-hand flick: next / previous planet
        const s = Math.max((now - prev.t) / 1000, 1e-3), vx = (ax - prev.ax) * aspect / s / size, vy = (ay - prev.ay) / s / size;
        path = path.filter(p => now - p.t < SWIPE_MS); path.push({ ax, ay, t: now });
        const sx = (ax - path[0].ax) * aspect / size, sy = (ay - path[0].ay) / size;
        if (open && !holding && state.isSelectionMode && pointer.over?.type !== 'ui' && Math.abs(sx) > SWIPE_TRAVEL && Math.abs(sx) > Math.abs(sy) * 2 && now - lastSwipe > SWIPE_COOLDOWN_MS) { cyclePlanet(sx > 0 ? 1 : -1); lastSwipe = now; path = []; }
        // V-sign held steady: back
        const steady = Math.hypot(vx, vy) < HOLD_STEADY;
        backStart = vee && steady && !holding ? backStart ?? now : null;
        showHold(backStart === null ? 0 : (now - backStart) / BACK_HOLD_MS);
        if (backStart !== null && now - backStart > BACK_HOLD_MS) { backStart = null; showHold(0); goBack(); }
    }
    prev = { x, y, ax, ay, smooth, t: now };

    // The pose for hand.js: your hand's own shape, drawn around the cursor and mirrored so it moves the way you do
    const squeeze = aspect / (innerWidth / innerHeight), follow = hand.tracked ? 0.55 : 1;
    l.forEach((p, i) => {
        const to = [x - 2 * (p.x - ax) * squeeze * DRAWN_SIZE, y - 2 * (p.y - ay) * DRAWN_SIZE, p.z * DRAWN_SIZE];
        for (let k = 0; k < 3; k++) hand.points[i][k] += (to[k] - hand.points[i][k]) * follow;
    });
    hand.pose = fist ? 'fist' : vee ? 'V-sign' : open ? 'open hand' : gap < PINCH_OFF ? 'pinch' : 'hand';
    hand.near = smooth > 0.46; hand.far = smooth < 0.1; hand.edge = [0, 5, 9, 17, 8].some(i => l[i].x < -0.02 || l[i].x > 1.02 || l[i].y < -0.02 || l[i].y > 1.06);
    hand.tracked = hand.present = true;
    hand.size = clamp(smooth * 2 * DRAWN_SIZE, 0.1, 0.6); hand.grip = holding ? 1 : 0;

    ctx.clearRect(0, 0, canvas.width, canvas.height); ctx.fillStyle = holding ? '#ffb066' : '#fff';
    l.forEach(p => { ctx.beginPath(); ctx.arc(p.x * canvas.width, p.y * canvas.height, 5, 0, 2 * Math.PI); ctx.fill(); });
}
