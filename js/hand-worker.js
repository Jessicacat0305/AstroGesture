// hand-worker.js — finds your hand on a thread of its own, so the picture on screen never waits for it.
//
// gestures.js sends one webcam picture at a time and gets back the 21 points of the hand in it, or
// nothing if there is no hand. Pictures are handed over, not copied, and thrown away once looked at.

let model = null;

// The first message also says where MediaPipe is and how to set it up
onmessage = async ({ data: { picture, now, CDN, options } }) => {
    try {
        model ??= await load(CDN, options);
        picture.videoWidth = picture.displayWidth; picture.videoHeight = picture.displayHeight;   // where MediaPipe looks for the size
        postMessage({ points: model.detectForVideo(picture, now).landmarks?.[0] });
        picture.close();
    } catch (err) { postMessage({ error: String(err) }); }   // gestures.js then finds the hand on the page instead
};

async function load(CDN, options) {
    const { HandLandmarker, FilesetResolver } = await import(CDN);
    const canvas = new OffscreenCanvas(1, 1);   // Safari would try to make one from the page, and there is no page here
    return HandLandmarker.createFromOptions(await FilesetResolver.forVisionTasks(CDN + '/wasm'), { ...options, canvas });
}
