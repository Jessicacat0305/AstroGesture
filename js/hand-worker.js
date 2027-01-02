// hand-worker.js — finds your hand on a thread of its own, so the picture on screen never waits for it.
//
// webcam.js sends one webcam picture at a time and gets back the 21 points of the hand in it, in the picture and in metres, or
// nothing if there is no hand. Pictures are handed over, not copied, and thrown away once looked at. Part of one can be
// covered first, and then it is a hand that isn't there that is found. A second of these looks at single pictures (webcam.js).

let model = null, single = false;

// The page is drawn by the same graphics card, and MediaPipe brings it dozens of new shaders. Ask it for one that isn't ready and it stops until it is, a tenth of a
// second at a time, and the page stops with it. So this thread does the waiting: until each shader is ready, and after its first use, if that took long, for a frame
const card = WebGL2RenderingContext.prototype, { linkProgram, useProgram, drawArrays, drawElements } = card, READY = 0x91B1, LONGEST_MS = 2000, FRAME_MS = 17, SHORT_MS = 6;
let clock = null; try { clock = new Int32Array(new WebAssembly.Memory({ initial: 1, maximum: 1, shared: true }).buffer); } catch { /* then rest() counts */ }
function rest(ms) { try { Atomics.wait(clock, 0, 0, ms); } catch { for (const until = performance.now() + ms; performance.now() < until;); } }
card.linkProgram = function (program) {
    const canTell = this.getExtension('KHR_parallel_shader_compile'), latest = performance.now() + LONGEST_MS; linkProgram.call(this, program); this.flush();
    if (canTell) while (!this.getProgramParameter(program, READY) && performance.now() < latest) rest(1);
};
const met = new WeakSet(); let using = null, busy = 0;
card.useProgram = function (program) { using = program; useProgram.call(this, program); };
const gently = draw => function (...how) {
    draw.apply(this, how); if (!using || met.has(using)) return;
    const from = performance.now(); met.add(using); this.checkFramebufferStatus(this.FRAMEBUFFER);   // the answer comes once it has drawn
    busy += performance.now() - from; if (busy > SHORT_MS) { busy = 0; rest(FRAME_MS); }
};
card.drawArrays = gently(drawArrays); card.drawElements = gently(drawElements);

// The first message also says where MediaPipe is and how to set it up
onmessage = async ({ data: { picture, now, cover, CDN, options } }) => {
    try {
        if (!model) { model = await load(CDN, options); single = options.runningMode === 'IMAGE'; }
        picture.videoWidth = picture.displayWidth; picture.videoHeight = picture.displayHeight;   // where MediaPipe looks for the size
        if (cover) { const kept = picture; picture = covered(picture, cover); kept.close(); }
        const found = single ? model.detect(picture) : model.detectForVideo(picture, now);
        postMessage({ points: found.landmarks?.[0], world: found.worldLandmarks?.[0] });
        picture.close?.();
    } catch (err) { postMessage({ error: String(err) }); }   // webcam.js then finds the hand on the page instead
};

const sheet = new OffscreenCanvas(1, 1), paper = sheet.getContext('2d');
function covered(picture, [left, top, right, bottom]) {
    const w = sheet.width = picture.displayWidth, h = sheet.height = picture.displayHeight;
    paper.drawImage(picture, 0, 0); paper.fillStyle = '#777'; paper.fillRect(left * w, top * h, (right - left) * w, (bottom - top) * h); return sheet;
}

async function load(CDN, options) {
    const { HandLandmarker, FilesetResolver } = await import(CDN);
    const canvas = new OffscreenCanvas(1, 1);   // Safari would try to make one from the page, and there is no page here
    return HandLandmarker.createFromOptions(await FilesetResolver.forVisionTasks(CDN + '/wasm'), { ...options, canvas });
}
