// webcam.js — opens the camera and finds your hand in its pictures.
//
// MediaPipe runs in the browser, on a thread of its own (hand-worker.js), and returns 21 points for the hand in each
// picture, as they are in the picture and in metres. Nothing is uploaded. What the points mean is worked out in gestures.js.

import { state } from './state.js';

const CDN = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.9';
const MODEL = 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';
const video = document.getElementById('webcam');
let stream = null;

const options = {
    baseOptions: { delegate: 'GPU' },   // the model itself joins these once it has been downloaded
    runningMode: 'VIDEO', numHands: 1,
    // How certain MediaPipe has to be before it decides something is a hand, 0 to 1.
    // Higher = pickier: it ignores things that aren't really hands, but takes longer to find yours again after a quick move in a dark room.
    // The first number at 0.5 saw a hand that wasn't there in 1 of 792 looks at photographs of faces and rooms, at 0.65 in none.
    minHandDetectionConfidence: 0.5, minHandPresenceConfidence: 0.5, minTrackingConfidence: 0.5   // once it has your hand, it holds on through blur and quick moves
};

// find() looks at the newest picture and promises the points of the hand in it, and the same in metres (world). In a worker, the page goes on drawing meanwhile.
// Browsers that can't do that find it on the page, where every look holds up the picture on screen.
let find = null, peek = null;           // peek: the promise of a second one, which looks for another hand in a single picture
async function inWorker(options) {
    const worker = new Worker(new URL('./hand-worker.js', import.meta.url));
    const ask = (source, more) => new Promise((done, fail) => {
        const now = performance.now(), picture = new VideoFrame(source, { timestamp: now * 1000 });
        worker.onmessage = ({ data }) => (data.error ? fail(data.error) : done(data));
        worker.onerror = fail;
        worker.postMessage({ picture, now, ...more }, [picture]);
    }).catch(err => { worker.terminate(); throw err; });
    await ask(document.getElementById('hand_canvas'), { CDN, options });   // the first look takes longest, so it's over with early. It also shows whether this browser can do it at all
    ask.covers = true; return ask;
}
async function onPage() {
    const { HandLandmarker, FilesetResolver } = await import(CDN);
    const model = await HandLandmarker.createFromOptions(await FilesetResolver.forVisionTasks(CDN + '/wasm'), options);
    return async picture => { const { landmarks: [points], worldLandmarks: [world] } = model.detectForVideo(picture, performance.now()); return { points, world }; };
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
    return loading ??= fetchAll().then(() => inWorker(options).catch(onPage)).then(way => { find = way; }).catch(err => { loading = null; throw err; });
}
// The model is handed over. The rest is left in the browser's cache, where MediaPipe finds it a moment later
async function fetchAll() {
    [options.baseOptions.modelAssetBuffer] = await Promise.all([MODEL, CDN, ...['js', 'wasm'].map(kind => CDN + '/wasm/vision_wasm_internal.' + kind)].map(download));
}

// The computer's own camera, if it has one: it is where you expect it, and answers soonest. An iPhone nearby offers itself too, wherever it lies and a good deal later, and a "Desk View" shows only the desk
const OWN = /built-?in|facetime|macbook|imac|integrated/i, OTHER = /desk view|iphone|ipad/i;
async function pickCamera() {
    const cameras = (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'videoinput'), usual = cameras.filter(d => !OTHER.test(d.label));
    return usual.find(d => OWN.test(d.label)) ?? usual[0] ?? cameras[0];
}
const ask = camera => navigator.mediaDevices.getUserMedia({ video: { ...(camera?.deviceId && { deviceId: camera.deviceId }), width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 60 } } });
async function getStream() {
    const known = await pickCamera(), got = await ask(known), track = got.getVideoTracks()[0];
    // Until you have let it use one, the browser doesn't say what the cameras are called. So the first time it may turn out to be the phone
    if (known?.label || !OTHER.test(track.label)) return got;
    const better = await pickCamera(); if (!better || OTHER.test(better.label)) return got;
    track.stop(); return ask(better);
}

// Opens the camera and calls seen(points, taken, world) for every picture it looks at: the 21 points of the hand in it, or nothing, when it was taken, and the points in metres. And before that changed(), when they are of your other hand
export async function openCamera(seen, changed) {
    stream = await getStream();   // first of all: the browser only shows its question promptly after a click
    await loadModel();
    video.srcObject = stream; await video.play();
    document.body.style.setProperty('--camera', video.videoWidth / video.videoHeight);
    watch(stream, seen, changed);
}
export function closeCamera() { stream?.getTracks().forEach(t => t.stop()); stream = null; video.srcObject = null; }

// The model follows one hand until it loses it, even when that one rests on the table or under your chin, and it is the other that you hold up: in 148 photographs of people with
// both in view it followed the wrong one in 63. Looking for two hands all the time would make every picture wait 10 ms longer. So when your hand seems to rest, a second model, which has
// all the time it needs, looks at a picture in which that hand is covered. Yours goes on being followed meanwhile. A hand that stands is held up: of those that made a sign 95 in 100 did, of idle ones 4.
// A hand that hangs still may be pointing. So the other is only yours if it is the higher one, as in all 148 photographs, or if it was there the last time and has moved since. (Hair can look like a hand as well.)
// A chin often rests on a fist, which looks as if it held something. But so does your hand while you squeeze the Sun, and then the other must have moved, or not have been there the last time
// And when a quick move hides your hand, the model goes to the one that rests. By then it is known where that is, and it is covered until yours is back
const PEEK_AFTER_MS = 4000, PHONE = matchMedia('(pointer: coarse)').matches;   // the second model starts when the first has been at work for this long. A phone is too short of memory for two
const STANDS = 0.5, LIES_MS = 600, STILL = 0.25, STILL_MS = 1000, AGAIN_MS = 1500, SURE_MS = 150, MOVED = 0.5, GONE_MS = 1000, WAIT = 10;   // how many palm lengths the knuckles are above the wrist; how long a hand must lie, or hang still within so many palm lengths; how long until the next look, and until the one that makes sure; how far the other must have moved; and how long ago yours was seen, and how many pictures it gets to come back
export function chooser() {
    let mine = null, seenAt = 0, since = 0, anchor = null, stillAt = 0, liesAt = null, lookAt = 0, rests = null, alone = false, met = null, tries = 0, leapt = false;   // rests: where the other hand was the last time, or null when there was none, and alone when a look has shown that
    const read = (l, aspect) => {
        const dist = (a, b) => Math.hypot((l[a].x - l[b].x) * aspect, l[a].y - l[b].y), size = Math.max(dist(0, 9), dist(5, 17) * 1.35), x = l.map(p => p.x), y = l.map(p => p.y), edge = size / 2;
        return { x: (l[0].x + l[9].x) / 2 * aspect, y: (l[0].y + l[9].y) / 2, size, top: l[9].y, stands: l[0].y - l[9].y > size * STANDS, box: [Math.min(...x) - edge / aspect, Math.min(...y) - edge, Math.max(...x) + edge / aspect, Math.max(...y) + edge] };
    };
    const apart = (a, b, { size } = a) => Math.hypot(a.x - b.x, a.y - b.y) / size;
    const cover = hand => { which.cover = hand.box; which.look = null; tries = 0; };
    const which = { cover: null, look: null,   // what to cover in the next picture, and in one to look at for another hand
        // The hand that was found: whether to show it. Yes, no, or it is your 'other' one
        take(points, now, aspect) {
            const hand = points && read(points, aspect); let said = true;
            if (which.cover) {
                if (!hand) { if (++tries > (leapt ? WAIT : 3)) { which.cover = null; rests = met = null; if (leapt) mine = null; } return false; }
                which.cover = null; if (!leapt) { said = 'other'; rests = mine; since = now; anchor = liesAt = null; }
            } else {
                if (!hand) { anchor = liesAt = which.look = null; alone = false; return true; }
                leapt = !!rests && !!mine && seenAt - since > LIES_MS && now - seenAt < GONE_MS && apart(hand, rests) < MOVED && apart(mine, rests) > MOVED * 2;
                if (leapt) { cover(hand); return false; }
            }
            mine = hand; seenAt = now; if (!anchor || apart(hand, anchor) > STILL) { anchor = hand; stillAt = now; } if (hand.stands) liesAt = null; else liesAt ??= now;
            which.look = now > lookAt && (now - stillAt > STILL_MS || liesAt !== null && now - liesAt > LIES_MS) ? hand.box : null;
            return said;
        },
        // What the second model found with yours covered. A face or a sleeve can look like a hand in one picture, so it looks twice
        found(points, now, aspect, holding) {
            const hand = points && read(points, aspect), twice = hand && met && apart(hand, met) < MOVED; lookAt = now + (hand && !twice ? SURE_MS : AGAIN_MS); met = twice ? null : hand;
            if (!hand) { rests = null; alone = true; }
            if (!twice || which.cover) return;
            if (hand.stands && now - seenAt < GONE_MS && (rests ? apart(hand, rests, mine) > MOVED : (alone || !holding) && (!mine.stands || hand.top < mine.top))) { leapt = false; cover(mine); } else rests = hand;
            alone = false;
        } };
    return which;
}

// Looks at each picture as soon as it comes, one at a time. The page goes on drawing until the answer is there
export const pictures = { last: 0, each: 33 };   // when the newest one came, and how long they are apart, in ms. In the dark that doubles
function watch(from, seen, changed) {
    const which = chooser(), now = () => [performance.now(), video.videoWidth / video.videoHeight]; let fresh = null, busy = false, peeking = false;
    // It computes on the processor, not on the graphics card that draws the page. Where the first can't work on a thread of its own, there is no second
    setTimeout(() => { if (stream === from && find.covers && !PHONE) peek ??= inWorker({ ...options, runningMode: 'IMAGE', baseOptions: { ...options.baseOptions, delegate: 'CPU' } }).catch(() => null); }, PEEK_AFTER_MS);
    const lookAround = async () => {
        if (!which.look || peeking || !peek || !find.covers) return;
        const cover = which.look; peeking = true;
        try { const look = await peek; if (look && stream === from) which.found((await look(video, { cover })).points, ...now(), state.hand.grip); peeking = false; } catch { peek = null; }   // then yours is the only one
    };
    const look = async () => {
        if (busy || fresh === null || stream !== from) return;
        const taken = fresh; let got; fresh = null; busy = true;
        try { got = await find(video, which.cover && { cover: which.cover }).catch(async err => { console.warn('Finding the hand on the page instead:', err); find = await onPage(); }); } finally { busy = false; }
        if (stream !== from) return;   // the camera has been switched off since
        const { points, world } = got ?? {}, next = which.take(points, ...now()); lookAround();
        if (next === 'other') changed?.(); if (next) seen(points, taken, world); look();
    };
    let count = 0;   // how many the camera has sent. A page that draws slowly doesn't get to see all of them
    const came = (now, about) => { if (stream !== from) return; const at = performance.now(), sent = Math.max(1, (about?.presentedFrames ?? 0) - count); count = about?.presentedFrames ?? 0; pictures.each += (Math.min((at - pictures.last) / sent, 200) - pictures.each) * 0.04; pictures.last = at; fresh = dated(now, about); look(); };
    clock = null; before = -1; pictures.last = performance.now(); pictures.each = 33;
    if (video.requestVideoFrameCallback) { const next = (now, about) => { came(now, about); if (stream === from) video.requestVideoFrameCallback(next); }; video.requestVideoFrameCallback(next); }
    else { let shown = -1; const next = now => { if (stream !== from) return; if (video.currentTime !== shown) { shown = video.currentTime; came(now); } requestAnimationFrame(next); }; next(performance.now()); }
}

// When a picture was taken. They arrive a little early or late, and if they were dated by that your hand would seem to speed up and slow down.
// So the camera's own clock says how far they are apart, and the picture that came through quickest says how that clock runs against ours
let clock = null, before = -1;
function dated(now, { captureTime, mediaTime, presentationTime = now } = {}) {
    const own = captureTime ?? mediaTime * 1000, late = presentationTime - own, ticks = own > before; before = own;
    if (!ticks) return now;   // it has no clock, or one that stands still
    clock = clock === null || Math.abs(late - clock) > 100 ? late : Math.min(late, clock + 0.05);
    return own + clock;
}
