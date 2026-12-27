// webcam.js — opens the camera and finds your hand in its pictures.
//
// MediaPipe runs in the browser, on a thread of its own (hand-worker.js), and returns 21 points for the hand in each
// picture. Nothing is uploaded. What the points mean is worked out in gestures.js.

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
    await ask(document.getElementById('hand_canvas'), { CDN, options });   // the first look takes longest, so it's over with early. It also shows whether this browser can do it at all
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

// Opens the camera and calls seen(points, taken) for every picture it looks at: the 21 points of the hand in it, or nothing, and when it was taken
export async function openCamera(seen) {
    stream = await getStream();   // first of all: the browser only shows its question promptly after a click
    await loadModel();
    video.srcObject = stream; await video.play();
    document.body.style.setProperty('--camera', video.videoWidth / video.videoHeight);
    watch(stream, seen);
}
export function closeCamera() { stream?.getTracks().forEach(t => t.stop()); stream = null; video.srcObject = null; }

// Looks at each picture as soon as it comes, one at a time. The page goes on drawing until the answer is there
export const pictures = { last: 0, each: 33 };   // when the newest one came, and how long they are apart, in ms. In the dark that doubles
function watch(from, seen) {
    let fresh = null, busy = false;
    const look = async () => {
        if (busy || fresh === null || stream !== from) return;
        const taken = fresh; let points; fresh = null; busy = true;
        try { points = await find().catch(async err => { console.warn('Finding the hand on the page instead:', err); find = await onPage(); }); } finally { busy = false; }
        if (stream !== from) return;   // the camera has been switched off since
        seen(points, taken); look();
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
