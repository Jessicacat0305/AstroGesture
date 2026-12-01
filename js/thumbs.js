// thumbs.js — paints the little planet portraits used in the dock and the size comparison.
// Each one is the real texture wrapped onto a lit sphere, pixel by pixel, once at startup.

const PX = 144;   // sharp at 2x even when the dock magnifies
const LIGHT = [-0.55, 0.55, 0.63];

async function sampler(url, w, h) {
    const img = new Image(); img.src = url; await img.decode();
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(img, 0, 0, w, h);
    const d = x.getImageData(0, 0, w, h).data;
    return (u, v) => { const o = ((Math.min(h - 1, Math.max(0, v * h)) | 0) * w + ((((u % 1) + 1) % 1) * w | 0)) * 4; return [d[o], d[o + 1], d[o + 2], d[o + 3] / 255]; };
}

// Saturn's disc is drawn smaller to leave room for its rings
export async function paintPlanet({ tex, ringTex }) {
    const map = await sampler(tex, 512, 256), ring = ringTex && await sampler(ringTex, 512, 4);
    const c = document.createElement('canvas'); c.width = c.height = PX;
    const ctx = c.getContext('2d'), out = ctx.createImageData(PX, PX), R = ringTex ? 0.42 : 0.97;
    const tilt = -0.38, ct = Math.cos(tilt), st = Math.sin(tilt);
    for (let py = 0; py < PX; py++) for (let px = 0; px < PX; px++) {
        const x = (px + .5) / PX * 2 - 1, y = 1 - (py + .5) / PX * 2, r = Math.hypot(x, y) / R;
        let rgb = [0, 0, 0], a = 0;
        if (r < 1) {
            const nx = x / R, ny = y / R, nz = Math.sqrt(1 - r * r);
            const s = map(Math.atan2(nx, nz) / 6.2832 + 0.35, 0.5 - Math.asin(ny) / Math.PI);
            const lit = 0.12 + 1.22 * Math.max(0, nx * LIGHT[0] + ny * LIGHT[1] + nz * LIGHT[2]);
            rgb = [s[0] * lit, s[1] * lit, s[2] * lit]; a = Math.min(1, (1 - r) * R * PX / 2);   // soft one-pixel edge
        }
        if (ring) {
            const rx = x * ct - y * st, ry = (x * st + y * ct) / 0.34, u = (Math.hypot(rx, ry) / R - 1.35) / 0.95;
            if (u > 0 && u < 1 && (r >= 1 || ry < 0)) { const s = ring(u, .5), ra = s[3] * .9; rgb = rgb.map((v, i) => v * a * (1 - ra) / Math.max(a + ra - a * ra, 1e-3) + s[i] * ra / Math.max(a + ra - a * ra, 1e-3)); a = a + ra - a * ra; }
        }
        out.data.set([...rgb, a * 255], (py * PX + px) * 4);
    }
    ctx.putImageData(out, 0, 0);
    return c.toDataURL();
}

export function paintSun() {
    const c = document.createElement('canvas'); c.width = c.height = PX;
    const x = c.getContext('2d'), m = PX / 2;
    const glow = x.createRadialGradient(m, m, m * .5, m, m, m); glow.addColorStop(0, 'rgba(255,170,70,.55)'); glow.addColorStop(1, 'rgba(255,120,30,0)');
    x.fillStyle = glow; x.fillRect(0, 0, PX, PX);
    const g = x.createRadialGradient(m * .9, m * .85, 0, m, m, m * .66); g.addColorStop(0, '#fff3d2'); g.addColorStop(.6, '#ffcf7a'); g.addColorStop(1, '#f08a2c');
    x.fillStyle = g; x.beginPath(); x.arc(m, m, m * .66, 0, 7); x.fill();
    return c.toDataURL();
}
