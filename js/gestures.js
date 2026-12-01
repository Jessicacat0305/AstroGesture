// gestures.js — turns the webcam into camera commands.
//
// MediaPipe runs in the browser (WebAssembly + GPU) and returns 21 hand points every
// frame. This file reads those points to spot poses (thumbs-up, open palm, V-sign) and
// motions (swipe, push/pull), then writes the result into `state`. camera.js reads `state`
// to move the camera, and hand.js draws state.hand in space.

import { state, resetView, ZOOM_MIN, ZOOM_MAX } from './state.js';
import { selectPlanet, exitSelection, cyclePlanet, showNoCamera } from './ui.js';
import { HandLandmarker, FilesetResolver } from "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.9";

const video = document.getElementById("webcam"), canvasElement = document.getElementById("hand_canvas"), canvasCtx = canvasElement.getContext("2d");
let handLandmarker, lastVideoTime = -1;

// Load the MediaPipe model, then start the webcam. Called once from main.js.
// If the model or the webcam isn't available the app carries on with the mouse.
export async function initMediaPipe() {
    try { await loadModel(); } catch (err) { console.warn('Hand tracking unavailable:', err); showNoCamera(); return; }
    startCamera().catch(err => { console.warn('Webcam unavailable:', err); showNoCamera(); });
}

async function loadModel() {
    const vision = await FilesetResolver.forVisionTasks("https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.9/wasm");
    // The three settings below control how certain MediaPipe has to be before it
    // decides something is a hand. Each is a number from 0 (not sure) to 1 (certain).
    // At 0.7 it must be about 70% sure. Higher = pickier, so it ignores things that
    // aren't really hands. Lower = it treats almost anything as a hand.
    handLandmarker = await HandLandmarker.createFromOptions(vision, {
        baseOptions: { modelAssetPath: `https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task`, delegate: "GPU" },
        runningMode: "VIDEO", numHands: 1,
        minHandDetectionConfidence: 0.7, minHandPresenceConfidence: 0.7, minTrackingConfidence: 0.7
    });
}

async function startCamera() {
    const videoDevices = (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'videoinput');
    let sel = videoDevices.find(d => d.label.toLowerCase().includes('built-in')) || videoDevices[0];
    const stream = await navigator.mediaDevices.getUserMedia({ video: { deviceId: sel?.deviceId } });
    video.addEventListener("loadeddata", () => { video.parentElement.classList.add('live'); canvasElement.width = video.videoWidth; canvasElement.height = video.videoHeight; predictWebcam(); });
    video.srcObject = stream;
}

// Values kept between frames. Local to this file.
let prevPF = null, prevScale = null, prevRawX = null, prevRawT = 0, thumbHoldStart = null, palmHoldStart = null, victoryHoldStart = null, lastSwipe = 0;
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

// ─── Sensitivity knobs ───────────────────────────────────────────────────────
// These control how easy each command is to trigger. For a live showcase, RAISE the
// HOLD_*/SWIPE_* values (more deliberate = fewer accidents); lower them for snappier feel.
const HOLD_ENTER_MS = 1000;     // 👍🏻 thumbs-up hold to enter selection mode (was 700)
const HOLD_EXIT_MS  = 900;      // ✋🏻 open-palm hold to exit selection mode (was 600)
const HOLD_RESET_MS = 1200;     // ✌🏻 V-sign hold to reset the view (was 700)
const HOLD_STEADY   = 0.12;     // max hand drift per frame (in hand-widths) while holding;
                                // lower it if "waving while talking" still triggers things
const SWIPE_VEL     = 3.0;      // min flick speed (hand-widths/sec) to cycle planets; lower = easier swipe
const SWIPE_COOLDOWN_MS = 650;  // min gap between swipes (was 500)
const MIN_CONTROL_FINGERS = 2;  // fingers up to rotate/zoom; raise to 3 if the view drifts during gestures
const EXT_MARGIN    = 1.05;     // a finger counts as UP   above this × knuckle distance
const CURL_MARGIN   = 0.95;     // a finger counts as DOWN below this × knuckle distance (clearly folded)
// ─────────────────────────────────────────────────────────────────────────────

// One-Euro filter: smooths jittery landmarks with minimal lag (far better than a fixed low-pass)
function makeOneEuro(minCutoff = 1.2, beta = 0.03, dCutoff = 1.0) {
    let xPrev = null, dxPrev = 0, tPrev = 0;
    const alpha = (cutoff, dt) => { const r = 2 * Math.PI * cutoff * dt; return r / (r + 1); };
    return (x, t) => {
        if (xPrev === null) { xPrev = x; tPrev = t; return x; }
        const dt = Math.max((t - tPrev) / 1000, 1e-3);
        const dx = (x - xPrev) / dt;
        const aD = alpha(dCutoff, dt); dxPrev = aD * dx + (1 - aD) * dxPrev;
        const a = alpha(minCutoff + beta * Math.abs(dxPrev), dt);
        const xHat = a * x + (1 - a) * xPrev;
        xPrev = xHat; tPrev = t; return xHat;
    };
}
const fPalmX = makeOneEuro(), fPalmY = makeOneEuro(), fScale = makeOneEuro(1.0, 0.01);
// A finger is "up" when its tip is farther from the wrist than its middle knuckle.
// (Measuring from the wrist makes this work at any hand size or angle.)
const extended = (lms, tip, pip) => dist(lms[tip], lms[0]) > dist(lms[pip], lms[0]) * EXT_MARGIN;
// "Down" (curled) is the opposite: the tip is closer to the wrist than the knuckle.
const curled   = (lms, tip, pip) => dist(lms[tip], lms[0]) < dist(lms[pip], lms[0]) * CURL_MARGIN;

async function predictWebcam() {
    if (lastVideoTime !== video.currentTime) {
        lastVideoTime = video.currentTime;
        const nowMs = performance.now();
        const results = handLandmarker.detectForVideo(video, nowMs);
        canvasCtx.clearRect(0, 0, canvasElement.width, canvasElement.height);
        if (results.landmarks && results.landmarks.length > 0) {
            const lms = results.landmarks[0], palm = lms[9];
            // How big the hand looks on screen. Thresholds are divided by this so they
            // behave the same whether the hand is near or far from the camera.
            const handScale = Math.max(dist(lms[0], lms[9]), 1e-4);

            const extIndex = extended(lms, 8, 6), extMiddle = extended(lms, 12, 10);
            const extRing = extended(lms, 16, 14), extPinky = extended(lms, 20, 18);
            const extThumb = dist(lms[4], lms[0]) > dist(lms[3], lms[0]) * 1.02;
            const nExt = extIndex + extMiddle + extRing + extPinky;
            // Same idea, for fingers that need to be clearly folded down.
            const curlIndex = curled(lms, 8, 6), curlMiddle = curled(lms, 12, 10);
            const curlRing = curled(lms, 16, 14), curlPinky = curled(lms, 20, 18);

            // Recognise each pose. The stricter the check, the fewer accidental triggers.
            const isThumbsUp = extThumb && (lms[4].y < lms[2].y - handScale * 0.25) && (lms[4].y < lms[5].y) && curlIndex && curlMiddle && curlRing && curlPinky;  // thumb up, rest in a fist
            const isPalmOpen = nExt === 4 && extThumb;                          // all five fingers open
            const isVictory = extIndex && extMiddle && curlRing && curlPinky;   // ✌🏻 index+middle up, others down (reset, free mode)
            const isControlPose = nExt >= MIN_CONTROL_FINGERS;                  // open-ish hand: rotate + zoom

            const px = fPalmX(palm.x, nowMs), py = fPalmY(palm.y, nowMs);
            // Hand size is a proxy for distance to the camera: bigger = closer. Drives push/pull zoom.
            const sScale = fScale(handScale, nowMs);
            const dScale = prevScale !== null ? sScale - prevScale : 0;
            // A hold only counts while the hand is roughly still, so waving around
            // during conversation doesn't slowly add up to a command.
            const palmMove = prevPF ? Math.hypot(px - prevPF.x, py - prevPF.y) / handScale : 0;
            const steady = palmMove < HOLD_STEADY;
            const zooming = isControlPose && !isVictory && !state.isSelectionMode && Math.abs(dScale) > sScale * 0.008;

            // Landmark dots, colour-coded by detected pose
            canvasCtx.fillStyle = isThumbsUp ? "#ffb066" : (isPalmOpen && state.isSelectionMode ? "#ff4400" : (isVictory && !state.isSelectionMode ? "#ffcc00" : (zooming ? "#33ddff" : "#ffffff")));
            lms.forEach(p => { canvasCtx.beginPath(); canvasCtx.arc(p.x * canvasElement.width, p.y * canvasElement.height, 4, 0, 2 * Math.PI); canvasCtx.fill(); });

            // Holding a pose still fires a command. Each timer starts when the pose shows up
            // and the hand is steady, and resets the moment either stops, so triggers are deliberate.
            thumbHoldStart = (isThumbsUp && steady) ? (thumbHoldStart ?? nowMs) : null;
            if (thumbHoldStart !== null && !state.isSelectionMode && nowMs - thumbHoldStart > HOLD_ENTER_MS) { selectPlanet(state.currentIdx); thumbHoldStart = null; }
            palmHoldStart = (isPalmOpen && state.isSelectionMode && steady) ? (palmHoldStart ?? nowMs) : null;
            if (palmHoldStart !== null && nowMs - palmHoldStart > HOLD_EXIT_MS) { exitSelection(); palmHoldStart = null; }
            victoryHoldStart = (isVictory && !state.isSelectionMode && steady) ? (victoryHoldStart ?? nowMs) : null;
            if (victoryHoldStart !== null && nowMs - victoryHoldStart > HOLD_RESET_MS) { resetView(); victoryHoldStart = null; }

            // Progress ring around the palm so a hold is visibly registering
            let holdP = 0, holdColor = "#ffffff";
            if (thumbHoldStart !== null && !state.isSelectionMode) holdP = Math.min(1, (nowMs - thumbHoldStart) / HOLD_ENTER_MS);
            if (palmHoldStart !== null) { holdP = Math.min(1, (nowMs - palmHoldStart) / HOLD_EXIT_MS); holdColor = "#ff8a4c"; }
            if (victoryHoldStart !== null) { holdP = Math.min(1, (nowMs - victoryHoldStart) / HOLD_RESET_MS); holdColor = "#ffd47a"; }
            if (holdP > 0) {
                canvasCtx.strokeStyle = holdColor; canvasCtx.lineWidth = 5;
                canvasCtx.beginPath(); canvasCtx.arc(palm.x * canvasElement.width, palm.y * canvasElement.height, 30, -Math.PI / 2, -Math.PI / 2 + holdP * 2 * Math.PI); canvasCtx.stroke();
            }

            if (state.isSelectionMode) {
                // A quick sideways flick of the palm cycles planets. Speed comes from the raw
                // (unsmoothed) position, measured in hand-widths/sec so frame rate doesn't matter.
                if (prevRawX !== null && nowMs - lastSwipe > SWIPE_COOLDOWN_MS) {
                    const vel = (palm.x - prevRawX) / Math.max((nowMs - prevRawT) / 1000, 1e-3) / handScale;
                    // A fast horizontal flick (any hand shape) cycles to the next/previous planet.
                    if (Math.abs(vel) > SWIPE_VEL) {
                        cyclePlanet(vel > 0 ? 1 : -1);
                        lastSwipe = nowMs;
                    }
                }
            } else if (isControlPose && !isVictory && prevPF) {
                // One open hand drives both axes, weighted by whichever motion dominates this frame:
                const dx = px - prevPF.x, dy = py - prevPF.y;
                const planar = Math.hypot(dx, dy);                       // moving across the screen -> rotate
                const depth = Math.abs(dScale) / Math.max(sScale, 1e-4); // moving toward/away -> zoom
                const tot = planar + depth + 1e-5;
                // Rotate: orbit the camera (eased off when the motion is mostly a push/pull)
                state.cameraAngleY -= dx * 2.6 * (planar / tot);
                state.cameraAngleX += dy * 2.1 * (planar / tot);
                state.cameraAngleX = Math.max(-1.4, Math.min(state.cameraAngleX, 1.4));
                // Zoom: move hand toward the camera (gets bigger) to zoom in, pull back to zoom out
                if (depth > 0.008) {
                    state.freeZoom -= dScale * 20000 * (depth / tot);
                    state.freeZoom = Math.max(ZOOM_MIN, Math.min(state.freeZoom, ZOOM_MAX));
                }
            }
            // Hand the pose to hand.js, mirrored so it moves the way you do
            const hand = state.hand, follow = hand.tracked ? 0.5 : 1;   // ease towards new positions; jump when the hand first appears
            // The webcam is narrower than the screen: spread positions across the whole width, but keep the hand's own shape
            const squeeze = (video.videoWidth / video.videoHeight) / (innerWidth / innerHeight);
            lms.forEach((p, i) => {
                const to = [1 - 2 * (palm.x + (p.x - palm.x) * squeeze), 1 - 2 * p.y, p.z];
                for (let k = 0; k < 3; k++) hand.points[i][k] += (to[k] - hand.points[i][k]) * follow;
            });
            hand.tracked = hand.present = true;
            hand.size = Math.max(0.12, Math.min(sScale * 2, 0.9));
            hand.grip = (curlIndex + curlMiddle + curlRing + curlPinky >= 3) && !isThumbsUp ? 1 : 0;
            hand.hold = holdP; hand.holdColor = holdColor;

            prevPF = { x: px, y: py };
            prevScale = sScale;
            prevRawX = palm.x; prevRawT = nowMs;
        } else { state.hand.tracked = false; state.hand.hold = 0; prevPF = null; prevScale = null; prevRawX = null; thumbHoldStart = null; palmHoldStart = null; victoryHoldStart = null; }
    }
    requestAnimationFrame(predictWebcam);
}
