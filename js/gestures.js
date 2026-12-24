// gestures.js — turns the webcam into the same point / press / release / zoom calls the mouse makes.
//
// MediaPipe runs in the browser, on a thread of its own (hand-worker.js), and returns 21 hand
// points for each webcam picture. Nothing is uploaded. This file works out where you're pointing
// and whether you're pinching, and passes that to interaction.js.

import { state } from './state.js';
import { pointTo, press, release, zoomBy, hidePointer, pointer } from './interaction.js';
import { surfaceMode } from './surface.js';
import { cyclePlanet, goBack, setCamera, showHold } from './ui.js';
import { clamp } from './helpers.js';

const CDN = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.9';
const MODEL = 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';
const video = document.getElementById('webcam'), canvas = document.getElementById('hand_canvas'), ctx = canvas.getContext('2d');
let stream = null;

// ─── Sensitivity knobs ───────────────────────────────────────────────────────
const REACH_X = 1.55;                  // >1 means you reach the screen edges without leaving the camera's view
const REACH_MIN = 0.28, REACH_MAX = 0.36;   // how much of the picture's height takes you from the top of the screen to the bottom
const REST_Y = 0.45;                   // height in the picture that means mid-screen, when there's room. Close hands get a higher one, so your wrist stays in view down at the dock
const PINCH_ON = 0.36, PINCH_OFF = 0.5;    // thumb-to-index gap in hand-lengths. The gap between the two stops flicker
const PINCH_STRAIGHT = 0.24;           // how close the thumb must be to count when the first finger is straight
const PINCH_STEP = 0.1;                // how far your fingers must part to end a tap, and close again to start another, if you only open them a little
const PINCH_OPEN = 0.72;               // gap at which the cursor starts closing to show a pinch coming
const SETTLE_MS = 180;                 // closing your fingers changes how big your hand looks, so zoom starts measuring after this
const RELEASE_MS = 60, CRUSH_RELEASE_MS = 180;   // how long your fingers must be open to end a hold; higher = fewer accidental drops. The second is for squeezing the Sun, a long hold that one bad camera frame shouldn't spoil
const ZOOM_GAIN = 2.7;                 // how much a push or pull zooms
const ZOOM_START = 0.06, TURN_START = 0.09, ZOOM_SWITCH = 0.2;   // while holding: how far you push, or move sideways, before it decides which you mean; and how big a push changes its mind
const TAP_ON = 0.3, TAP_OFF = 0.45;    // back tap: thumb-to-middle-finger gap that counts as touching, and that counts as apart again
const TAP_CLEAR = 0.08;                // your first finger must be at least this much farther from your thumb, so an ordinary pinch never counts
const TAP_MS = 90;                     // how long thumb and middle finger must touch (about three camera frames, so one noisy frame can't do it)
const DRAG_RETURN_MS = 1800;           // after looking around, bringing your hand back the other way isn't a flick for this long
const SETTLE_AFTER_MS = 450;           // after you let go of a hold, how long before a flick or back tap can count: your hand is still moving and opening
const TAP_SHOW = 0.55;                 // gap at which the ring starts filling, to show a back tap coming
const SWIPE_TRAVEL = 0.75, SWIPE_MS = 260, SWIPE_COOLDOWN_MS = 600, SWIPE_RETURN_MS = 1300, SWIPE_UP = 0.65, SWIPE_REST_MS = 450, SWIPE_CONFIRM_MS = 130;   // a flick: an open hand crossing this many hand-lengths in this long. Higher travel = harder to set off by accident. Bringing your hand back straight afterwards doesn't count, nor does leaving a button or raising your hand into view
const FLICK_BACK = 0.4, FLICK_BACK_MS = 900;   // a flick only counts once your hand comes back this share of the way, this soon. Pointing somewhere quickly and staying there isn't a flick
const LOST_MS = 250;                   // brief dropouts are ignored
const DRAWN_SIZE = 0.6;                // how big your hand is drawn, compared with the webcam
// ─────────────────────────────────────────────────────────────────────────────

const options = {
    baseOptions: { delegate: 'GPU' },   // the model itself joins these once it has been downloaded
    runningMode: 'VIDEO', numHands: 1,
    // How certain MediaPipe has to be before it decides something is a hand, 0 to 1.
    // Higher = pickier, so it ignores things that aren't really hands.
    minHandDetectionConfidence: 0.65, minHandPresenceConfidence: 0.5, minTrackingConfidence: 0.5   // once it has your hand, it holds on through blur and quick moves
};

// find() looks at the newest picture and promises the points of the hand in it. In a worker, the page goes on drawing meanwhile.
// Browsers that can't do that find it on the page, where every look holds up the picture on screen.
let find = null;
async function inWorker() {
    const worker = new Worker(new URL('./hand-worker.js', import.meta.url));
    const ask = (source, more) => new Promise((done, fail) => {
        const now = performance.now(), picture = new VideoFrame(source, { timestamp: now * 1000 });
        worker.onmessage = ({ data }) => (data.error ? fail(data.error) : done(data.points));
        worker.onerror = fail;
        worker.postMessage({ picture, now, ...more }, [picture]);
    }).catch(err => { worker.terminate(); throw err; });
    await ask(canvas, { CDN, options });   // the first look takes longest, so it's over with early. It also shows whether this browser can do it at all
    return () => ask(video);
}
async function onPage() {
    const { HandLandmarker, FilesetResolver } = await import(CDN);
    const model = await HandLandmarker.createFromOptions(await FilesetResolver.forVisionTasks(CDN + '/wasm'), options);
    return async () => model.detectForVideo(video, performance.now()).landmarks?.[0];
}

// Downloads a file for as long as it keeps coming. MediaPipe would wait for ever for a site that has gone silent, and you with it
const SILENT_MS = 10000;               // nothing heard for this long: carry on with the mouse. Pressing C tries again
async function download(url) {
    const stop = new AbortController(), parts = []; let timer;
    const heard = () => { clearTimeout(timer); timer = setTimeout(() => stop.abort(new Error('Nothing heard from ' + url)), SILENT_MS); };
    try {
        heard();
        const from = await fetch(url, { signal: stop.signal }); if (!from.ok) throw new Error(from.status + ' from ' + url);
        const reader = from.body.getReader();
        for (let part; heard(), !(part = await reader.read()).done;) parts.push(part.value);
        return new Uint8Array(await new Blob(parts).arrayBuffer());
    } finally { clearTimeout(timer); }
}

// Fetch the hand model early so switching it on feels instant.
export function preloadModel() { return loadModel().catch(() => {}); }
let loading = null;
function loadModel() {
    return loading ??= fetchAll().then(() => inWorker().catch(onPage)).then(way => { find = way; }).catch(err => { loading = null; throw err; });
}
// The model is handed over. The rest is left in the browser's cache, where MediaPipe finds it a moment later
async function fetchAll() {
    [options.baseOptions.modelAssetBuffer] = await Promise.all([MODEL, CDN, ...['js', 'wasm'].map(kind => CDN + '/wasm/vision_wasm_internal.' + kind)].map(download));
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
    stream?.getTracks().forEach(t => t.stop()); stream = null; points = null; video.srcObject = null;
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

let flick = null, reachSize = 0, uiAt = 0, foundAt = 0;
let releasedAt = -1e9, held = null, back = null, holding = false, low = 0, high = Infinity, openSince = null, intent = null, prev = null, seenAt = 0, tapAt = null, tapped = false, lastSwipe = -1e9, lastDir = 0, path = [];
function lose() {
    holding = false; held = null; flick = null; high = Infinity; intent = null; pointer.zooming = false; path = []; prev = null; tapAt = null; tapped = false; state.hand.tracked = false; showHold(0);
    fX.reset(); fY.reset(); fSize.reset(); hidePointer(); pointer.strength = 0;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
}

// Counts the camera's pictures, so each is looked at once. (In Chrome a camera's currentTime is just a clock, which moves on without a new picture)
let shown = 0;
const count = () => { shown++; video.requestVideoFrameCallback?.(count); };
count();
const newest = () => (video.requestVideoFrameCallback ? shown : video.currentTime);

const REPEAT_MS = 50;                  // how long read() goes on with one picture. Shorter than RELEASE_MS, so a single bad picture can't end a hold
const UNPLUGGED_MS = 1000;             // no new picture for this long, and the camera has been unplugged: let go, so the mouse works again
let points = null, looking = false, lookedAt = -1;
function track() {
    if (!stream) return;
    requestAnimationFrame(track);
    if (looking) return;
    const now = performance.now();
    if (newest() !== lookedAt) look();
    else if (points && now - seenAt < REPEAT_MS) read(points, now);   // no new picture yet, but read() eases towards the hand a little with every frame
    else if (state.hand.tracked && now - seenAt > UNPLUGGED_MS) lose();
}

// Looks at the newest picture, one at a time. The page goes on drawing until the answer comes
async function look() {
    const from = stream;
    looking = true; lookedAt = newest();
    const l = await find().catch(async err => { console.warn('Finding the hand on the page instead:', err); find = await onPage(); }).finally(() => { looking = false; });
    if (stream !== from) return;   // the camera has been switched off since
    const now = performance.now();
    points = l;
    if (!l) { if (state.hand.tracked && now - seenAt > LOST_MS) lose(); return; }
    if (!state.hand.tracked) foundAt = now;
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
    const gap = dist(4, 8) / size, mid = dist(4, 12) / size;
    const straight = dist(8, 0) > dist(6, 0) * 1.2;   // a pinch bends the first finger; a thumb resting beside a straight one isn't a pinch
    // A pinch with the other fingers tucked in isn't a fist
    const fist = down[0] && down.filter(Boolean).length >= 3, open = up.every(Boolean);
    // Thumb on the middle finger while the first finger stays away from it: the back tap (Meta's glasses use the same one)
    const toMiddle = !fist && !down[0] && mid + TAP_CLEAR < gap;

    // Where you're pointing: just past the knuckles. Those don't move when you pinch, so the cursor stays put.
    const ax = (l[5].x + l[9].x) / 2 + (l[9].x - l[0].x) * 0.5, ay = (l[5].y + l[9].y) / 2 + (l[9].y - l[0].y) * 0.5;
    if (!holding) reachSize = reachSize && state.hand.tracked ? reachSize + (smooth - reachSize) * 0.03 : smooth;   // changes slowly, so the cursor doesn't slide
    const top = 0.03 + 0.48 * reachSize, bottom = 0.97 - 1.45 * reachSize, range = clamp(bottom - top, REACH_MIN, REACH_MAX);   // keeps fingertips and wrist both in the picture
    const middle = (top + bottom) / 2, spare = Math.max(0, (bottom - top - range) / 2), centre = clamp(REST_Y, middle - spare, middle + spare);
    const x = fX(clamp((1 - 2 * ax) * REACH_X, -1, 1), now), y = fY(clamp((centre - ay) / range * 1.8, -1, 1), now);
    pointTo(x, y, 'hand');
    pointer.strength = fist ? 1 : toMiddle && mid < TAP_SHOW ? 0 : clamp((PINCH_OPEN - gap) / (PINCH_OPEN - PINCH_ON));

    // Pinch or fist = hold
    if (holding) low = Math.min(low, gap); else high = Math.max(high, gap);
    const tapping = holding && !pointer.dragging && !pointer.zooming && !pointer.crush;   // once you're moving the view or squeezing the Sun, only clearly open fingers let go
    const closed = fist || (holding ? gap < PINCH_OFF && !(tapping && gap > low + PINCH_STEP) : !toMiddle && gap < (straight ? PINCH_STRAIGHT : PINCH_ON) && gap < high - PINCH_STEP);
    openSince = closed ? null : openSince ?? now;
    if (closed && !holding) { holding = true; low = fist ? Infinity : gap; intent = { size: smooth, x, y, t: now, mode: null }; path = []; flick = null; held = { ax, ay }; press(); }
    else if (holding && openSince !== null && now - openSince >= (pointer.crush > 0 ? CRUSH_RELEASE_MS : RELEASE_MS)) { holding = false; high = gap; intent = null; pointer.zooming = false; path = []; releasedAt = now;
        // remember which way the hold moved, so the stroke back to where you started doesn't count as a flick
        const mx = held ? (ax - held.ax) * aspect / size : 0, my = held ? (ay - held.ay) / size : 0;
        back = Math.hypot(mx, my) > 0.3 ? { x: Math.sign(mx), y: my > 0.3 ? 1 : 0, until: now + DRAG_RETURN_MS } : null; held = null;
        release(); }
    const settled = now - releasedAt > SETTLE_AFTER_MS;

    if (prev) {
        // While holding, decide early whether you mean to turn or to zoom, then stick with it,
        // so a push doesn't also swing the view
        if (intent && pointer.crush > 0) Object.assign(intent, { size: smooth, x, y });   // squeezing the Sun: a hand held out for this long drifts, and that isn't a zoom
        else if (intent) {
            if (now - intent.t < SETTLE_MS) intent.size = smooth;
            const push = Math.abs(Math.log(smooth / intent.size)), across = Math.hypot(x - intent.x, y - intent.y);
            if (push > (intent.mode === 'turn' ? ZOOM_SWITCH : ZOOM_START) && (intent.mode === 'turn' || push * 2.2 > across)) intent.mode = 'zoom';
            else if (!intent.mode && across > TURN_START) intent.mode = 'turn';
            pointer.zooming = intent.mode === 'zoom';
            if (pointer.zooming && pointer.pressed && smooth !== prev.smooth) zoomBy(Math.exp(-Math.log(smooth / prev.smooth) * ZOOM_GAIN));
        }
        // Open-hand flick sideways: next / previous planet
        path = path.filter(p => now - p.t < SWIPE_MS); path.push({ ax, ay, t: now });
        const sx = (ax - path[0].ax) * aspect / size, sy = (ay - path[0].ay) / size;
        const dir = Math.sign(sx), since = now - lastSwipe, loose = !holding && !fist && up.filter(Boolean).length >= 3;
        if (pointer.over?.type === 'ui') uiAt = now;
        const free = loose && settled && state.isSelectionMode && pointer.over?.type !== 'ui' && now - foundAt > SWIPE_REST_MS;
        // Standing on a planet, a sideways flick would yank you off it, so only the back tap or a flick up leaves
        const returning = back && now < back.until;
        const start = path[0];
        if (!flick && free && !surfaceMode() && !(returning && dir === -back.x) && Math.abs(sx) > SWIPE_TRAVEL && Math.abs(sx) > Math.abs(sy) * 2.5 && since > (dir === lastDir ? SWIPE_COOLDOWN_MS : SWIPE_RETURN_MS)) flick = { go: () => cyclePlanet(dir), t: now, dir, up: false, start, far: 0 };
        // Upwards: back to the whole system
        else if (!flick && free && !(returning && back.y > 0) && now - uiAt > SWIPE_REST_MS && sy < -SWIPE_UP && -sy > Math.abs(sx) * 2 && since > SWIPE_COOLDOWN_MS) flick = { go: goBack, t: now, dir: 0, up: true, start, far: 0 };
        if (flick) {
            // How far out the hand is along the flick. It fires on the way back, so pointing quickly at something and staying there never does
            const out = flick.up ? (flick.start.ay - ay) / size : (ax - flick.start.ax) * aspect / size * flick.dir;
            flick.far = Math.max(flick.far, out);
            if (pointer.over?.type === 'ui' || holding || now - flick.t > FLICK_BACK_MS) flick = null;   // on your way to a button, or never came back
            else if (now - flick.t > SWIPE_CONFIRM_MS && flick.far - out > flick.far * FLICK_BACK) { lastSwipe = now; lastDir = flick.dir; path = []; flick.go(); flick = null; }
        }
    }
    // Back tap: thumb to middle finger, once. It fires as they touch; part them to tap again
    const touching = toMiddle && !holding && settled && mid < TAP_ON;
    if (mid > TAP_OFF || !toMiddle) tapped = false;
    tapAt = touching && !tapped ? tapAt ?? now : null;
    if (tapAt !== null && now - tapAt >= TAP_MS) { tapAt = null; tapped = true; flick = null; goBack(); }
    showHold(tapped && toMiddle ? 1 : toMiddle && !holding ? (TAP_SHOW - mid) / (TAP_SHOW - TAP_ON) : 0);
    prev = { x, y, ax, ay, smooth, t: now };

    // The pose for hand.js: your hand's own shape, drawn around the cursor and mirrored so it moves the way you do
    const squeeze = aspect / (innerWidth / innerHeight), follow = hand.tracked ? 0.55 : 1;
    l.forEach((p, i) => {
        const to = [x - 2 * (p.x - ax) * squeeze * DRAWN_SIZE, y - 2 * (p.y - ay) * DRAWN_SIZE, p.z * DRAWN_SIZE];
        for (let k = 0; k < 3; k++) hand.points[i][k] += (to[k] - hand.points[i][k]) * follow;
    });
    hand.pose = fist ? 'fist' : toMiddle && (tapped || touching) ? 'back tap' : toMiddle && mid < TAP_OFF ? 'nearly a back tap' : open ? 'open hand' : gap < PINCH_OFF ? 'pinch' : 'hand';
    hand.near = smooth > 0.46; hand.far = smooth < 0.1; hand.edge = [0, 5, 9, 17, 8].some(i => l[i].x < -0.02 || l[i].x > 1.02 || l[i].y < -0.02 || l[i].y > 1.06);
    hand.tracked = hand.present = true;
    hand.size = clamp(smooth * 2 * DRAWN_SIZE, 0.1, 0.6); hand.grip = holding ? 1 : 0;

    ctx.clearRect(0, 0, canvas.width, canvas.height); ctx.fillStyle = holding ? '#ffb066' : '#fff';
    l.forEach(p => { ctx.beginPath(); ctx.arc(p.x * canvas.width, p.y * canvas.height, 5, 0, 2 * Math.PI); ctx.fill(); });
}
