// dust-worker.js: runs dust.js on a thread of its own, so that nothing on screen waits for it.
import { grow, read } from './dust.js';

onmessage = ({ data: { id, file, args } }) => {
    try {
        const run = grow(read(file), ...args); let step; while (!(step = run.next()).done);
        const { net, ...all } = step.value; postMessage({ id, made: step.value }, [...Object.values(all), ...Object.values(net)].map(a => a.buffer));
    } catch (e) { postMessage({ id, failed: String(e) }); }
};
