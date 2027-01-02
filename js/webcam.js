// webcam.js — opens the camera and finds your hand in its pictures.
//
// MediaPipe runs in the browser, on a thread of its own (hand-worker.js), and returns 21 points for the hand in each
// picture, as they are in the picture and in metres. Nothing is uploaded. What the points mean is worked out in gestures.js.

import { state } from './state.js';
import { beat } from './follow.js';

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
let find = null, peek = null, starting = null;   // peek: a second one, which looks for another hand in a single picture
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
// both in view it followed the wrong one in 63. Looking for two hands all the time would make every picture wait 10 ms longer. So whenever yours hangs still, or lies, a second model, which has
// all the time it needs, looks at a picture in which yours is covered. Meanwhile yours goes on being followed.
// The app goes over to the other one if it stands (of hands that made a sign 95 in 100 did, of idle ones 4) and has just come or moved, and yours lies, or hadn't done anything for a while by then:
// you may be pointing, or squeezing the Sun, and only scratch your nose with it.
// When yours can't be seen, the first model would go to the one that rests. So that one is covered until yours is back, for as long as the second still sees it there
const PEEK_AFTER_MS = 4000, PHONE = matchMedia('(pointer: coarse)').matches;   // the second model starts when the first has been at work for this long. A phone is too short of memory for two
const STANDS = 0.5, STILL = 0.25, MOVED = 0.5, SHIFTED = 1, LEAPT = 2;   // in palm lengths: how far the knuckles of a hand that stands are above its wrist, how little one moves that hangs still, how far it goes when it does something, how far it may shift while it rests, and how far none goes from one picture to the next
const LIES_MS = 600, IDLE_MS = 6000, COMES_MS = 1500, RECENT_MS = 2000;   // how long yours must lie, or have done nothing. How long it takes a hand to come up, or to your chin: that isn't doing something. And for how long the other one has just come
const PAUSE_MS = 300, AGAIN_MS = 500, SURE_MS = 150, BLIND_MS = 3000, GONE_MS = 300, TRY_MS = 400, MISSES = 3;   // how long yours hangs still before the second model looks; how long until its next look, and until one that makes sure; how long something stays covered without one; after how long a hand has come anew; how long the first model gets to go over; and how many looks it takes to believe that there is none
const NOTHING = [0, 0, 0, 0];
export function chooser() {
    let mine = null, seenAt = -1e9, cameAt = 0, anchor = null, stillAt = 0, liesAt = null, was = null, didAt = -1e9, held = false;   // your hand, and when it was seen last, when it came, since when it hangs still and lies, and when it last did something: went somewhere, took hold or let go
    let other = null, spot = null, movedAt = -1e9, left = false, alone = false, met = null, missed = 0, lookAt = 0, sureAt = 0, next = null, tryAt = 0;   // the other one, where it was when it last came or moved, and when that was; whether it has left since, or there never was one; what the last look saw; when the next is; and the hand that the first model should go over to
    const read = (l, aspect) => {
        const dist = (a, b) => Math.hypot((l[a].x - l[b].x) * aspect, l[a].y - l[b].y), size = Math.max(dist(0, 9), dist(5, 17) * 1.35), x = l.map(p => p.x), y = l.map(p => p.y), edge = size / 2;
        return { x: (l[0].x + l[9].x) / 2 * aspect, y: (l[0].y + l[9].y) / 2, size, top: l[9].y, stands: l[0].y - l[9].y > size * STANDS, box: [Math.min(...x) - edge / aspect, Math.min(...y) - edge, Math.max(...x) + edge / aspect, Math.max(...y) + edge] };
    };
    const apart = (a, b, { size } = a) => Math.hypot(a.x - b.x, a.y - b.y) / size, lies = now => liesAt !== null && now - liesAt > LIES_MS;
    const comes = (hand, now) => { mine = anchor = was = hand; cameAt = stillAt = seenAt = now; liesAt = null; didAt = -1e9; }, leave = (hand, worked) => { other = spot = hand; other.worked = worked; movedAt = -1e9; left = false; met = null; };
    const which = { cover: null, look: null,   // what to cover in the next picture, and in one for the second model, when it should look
        // The hand that was found in a picture with `asked` covered. Shall the app see it? Yes, not now, it is your 'other' one, or there is 'none'
        take(points, now, aspect, asked, holds) {
            if (which.cover && which.cover !== asked) return true;   // the picture is from before
            const hand = points && read(points, aspect); let said = true; which.look = null;
            if (next) {
                if (!hand && now - tryAt < TRY_MS) return false;
                const over = hand && apart(hand, next) < apart(hand, mine); leave(over ? mine : next, over && didAt > 0); next = which.cover = null;
                if (!hand) return 'none'; if (over) { comes(hand, now); didAt = now; said = 'other'; }
            }
            if (!hand || which.cover && apart(hand, other) < SHIFTED) {
                if (other && !left && !which.cover && !(other.worked && other.stands)) { which.cover = other.box; sureAt = now; missed = 0; lookAt = now + PAUSE_MS; }
                if (now - sureAt > BLIND_MS) which.cover = null; else if (which.cover && now > lookAt) which.look = NOTHING;
                return 'none';
            }
            if (now - seenAt > GONE_MS) { const did = now - seenAt < COMES_MS && apart(hand, mine) < LEAPT ? didAt : -1e9; comes(hand, now); didAt = did; }   // back after a moment it is the same one
            else if (apart(hand, mine) > LEAPT) { if (!which.cover) { leave(mine, didAt > 0); left = true; } comes(hand, now); }   // the first model went over by itself. Or yours was very quick, and there is no other: so nothing is covered until the second has seen one
            else if (apart(hand, was) > MOVED || holds !== held) { was = hand; if (now - cameAt > COMES_MS) didAt = now; }
            if (apart(hand, anchor) > STILL) { anchor = hand; stillAt = now; }
            which.cover = null; liesAt = hand.stands ? null : liesAt ?? now; held = holds; mine = hand; seenAt = now;
            if (now > lookAt && (now - stillAt > PAUSE_MS || lies(now))) which.look = hand.box;
            return said;
        },
        // What the second model saw in a picture with `asked` covered. A face or a sleeve can look like a hand in one picture, and a hand can be missed in one. So it makes sure
        found(points, now, aspect, asked) {
            const hand = points && read(points, aspect), gone = asked === NOTHING; lookAt = now + SURE_MS;
            if (next || gone !== !!which.cover || hand && !gone && apart(hand, mine) < MOVED) return;   // yours has come back since, or gone, or the first model went over by itself
            if (hand && !(gone && (apart(hand, other) > SHIFTED || hand.stands && !other.stands))) missed = 0; else if (++missed < MISSES) return;   // it has gone somewhere, or stood up: so it is the one you use now
            if (gone) { if (!missed) { which.cover = hand.box; sureAt = now; } else { which.cover = null; left = true; } }
            else if (missed) { met = null; left = true; alone = !other; }
            else {
                if (spot ? apart(hand, spot, mine) > MOVED : alone || !mine.stands || hand.top < mine.top) { spot = hand; movedAt = now; }
                const before = met; spot ??= hand; hand.worked = !left && other?.worked; other = met = hand; left = alone = false; if (!before) return;
                if ((hand.stands || before.stands) && now - movedAt < RECENT_MS && now - seenAt < GONE_MS && (lies(now) || now - cameAt > COMES_MS && movedAt - didAt > IDLE_MS)) { next = hand; tryAt = now; which.cover = mine.box; }
            }
            lookAt = now + AGAIN_MS;
        } };
    return which;
}

// Looks at each picture as soon as it comes, one at a time. The page goes on drawing until the answer is there
export const pictures = { last: 0, each: 33 };   // when the newest one came, and how long they are apart, in ms. In the dark that doubles
function watch(from, seen, changed) {
    const which = chooser(), now = () => [performance.now(), video.videoWidth / video.videoHeight]; let fresh = null, busy = false, peeking = false;
    // It computes on the processor, not on the graphics card that draws the page. Where the first can't work on a thread of its own, there is no second
    setTimeout(() => { if (stream === from && find.covers && !PHONE) starting ??= inWorker({ ...options, runningMode: 'IMAGE', baseOptions: { ...options.baseOptions, delegate: 'CPU' } }).then(way => { peek = way; }, () => {}); }, PEEK_AFTER_MS);
    const lookAround = async () => {
        const cover = which.look; if (!cover || !peek || peeking || !find.covers) return;
        peeking = true;
        try { const { points } = await peek(video, { cover }); if (stream === from) which.found(points, ...now(), cover); } catch { peek = null; }   // then yours is the only one
        peeking = false;
    };
    const look = async () => {
        if (busy || fresh === null || stream !== from) return;
        const taken = fresh, { cover } = which; let got; fresh = null; busy = true;
        try { got = await find(video, cover && { cover }).catch(async err => { console.warn('Finding the hand on the page instead:', err); find = await onPage(); }); } finally { busy = false; }
        if (stream !== from) return;   // the camera has been switched off since
        const { points, world } = got ?? {}, said = which.take(points, ...now(), cover, state.hand.grip > 0); lookAround();
        if (said === 'other') changed?.(); if (said) seen(said === 'none' ? null : points, taken, world); look();
    };
    let count = 0;   // how many the camera has sent. A page that draws slowly doesn't get to see all of them
    const came = (now, about) => { if (stream !== from) return; const at = performance.now(), sent = Math.max(1, (about?.presentedFrames ?? 0) - count); count = about?.presentedFrames ?? 0; pictures.each += (Math.min((at - pictures.last) / sent, 200) - pictures.each) * 0.04; pictures.last = at; fresh = dated(now, about); look(); };
    clock = null; before = -1; steady = beat(); pictures.last = performance.now(); pictures.each = 33;
    if (video.requestVideoFrameCallback) { const next = (now, about) => { came(now, about); if (stream === from) video.requestVideoFrameCallback(next); }; video.requestVideoFrameCallback(next); }
    else { let shown = -1; const next = now => { if (stream !== from) return; if (video.currentTime !== shown) { shown = video.currentTime; came(now); } requestAnimationFrame(next); }; next(performance.now()); }
}

// When a picture was taken. They arrive a little early or late, and if they were dated by that your hand would seem to speed up and slow down.
// So the camera's own clock says how far they are apart, and the picture that came through quickest says how that clock runs against ours. That clock can be late as well, so the dates are put on the beat of the camera
let clock = null, before = -1, steady = beat();
function dated(now, { captureTime, mediaTime, presentationTime = now } = {}) {
    const own = captureTime ?? mediaTime * 1000, late = presentationTime - own, ticks = own > before; before = own;
    if (!ticks) return steady(now);   // it has no clock, or one that stands still
    clock = clock === null || Math.abs(late - clock) > 100 ? late : Math.min(late, clock + 0.05);
    return steady(own + clock);
}
