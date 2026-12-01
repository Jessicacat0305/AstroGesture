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
const RELEASE_FRAMES = 2;              // how many open frames end a hold; higher = fewer accidental drops
const ZOOM_GAIN = 1.7, ZOOM_DEADZONE = 0.006;   // push/pull while holding
const BACK_HOLD_MS = 800;              // ✌🏻 hold to go back
const HOLD_STEADY = 0.12;              // max drift per frame (in hand-lengths) while holding a V
const SWIPE_VEL = 3.4, SWIPE_COOLDOWN_MS = 700;   // open-hand flick between planets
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

let holding = false, openFrames = 0, prev = null, seenAt = 0, backStart = null, lastSwipe = 0;
function lose() {
    holding = false; prev = null; backStart = null; state.hand.tracked = false; showHold(0);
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
    openFrames = closed ? 0 : openFrames + 1;
    if (closed && !holding) { holding = true; press(); }
    else if (holding && openFrames >= RELEASE_FRAMES) { holding = false; release(); }

    if (prev) {
        // Push and pull while holding zooms, when that's clearly the main movement
        const depth = Math.log(smooth / prev.smooth), planar = Math.hypot(x - prev.x, y - prev.y);
        if (holding && pointer.dragging !== null && Math.abs(depth) > ZOOM_DEADZONE && Math.abs(depth) > planar * 0.6) zoomBy(Math.exp(-depth * ZOOM_GAIN));
        // Open-hand flick: next / previous planet
        const s = Math.max((now - prev.t) / 1000, 1e-3), vx = (ax - prev.ax) * aspect / s / size, vy = (ay - prev.ay) / s / size;
        if (open && !holding && state.isSelectionMode && Math.abs(vx) > SWIPE_VEL && Math.abs(vx) > Math.abs(vy) * 2 && now - lastSwipe > SWIPE_COOLDOWN_MS) { cyclePlanet(vx > 0 ? 1 : -1); lastSwipe = now; }
        // V-sign held steady: back
        const steady = Math.hypot((ax - prev.ax) * aspect, ay - prev.ay) / size < HOLD_STEADY;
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
    hand.tracked = hand.present = true;
    hand.size = clamp(smooth * 2 * DRAWN_SIZE, 0.1, 0.6); hand.grip = holding ? 1 : 0;

    ctx.clearRect(0, 0, canvas.width, canvas.height); ctx.fillStyle = holding ? '#ffb066' : '#fff';
    l.forEach(p => { ctx.beginPath(); ctx.arc(p.x * canvas.width, p.y * canvas.height, 5, 0, 2 * Math.PI); ctx.fill(); });
}
