// kit.js — what the acts of the film share: easing, GLSL, the real sky as a cube map, and pictures
// computed for every pixel on screen.

import * as THREE from 'three';
import { renderer } from '../scene.js';
import { sky } from '../bodies.js';
import { clamp } from '../helpers.js';
import { later, real } from './timeline.js';

export const ramp = (a, b, x) => clamp((x - a) / (b - a));
export const smooth = (a, b, x) => { const t = ramp(a, b, x); return t * t * (3 - 2 * t); };
export const smoother = (a, b, x) => { const t = ramp(a, b, x); return t * t * t * (t * (t * 6 - 15) + 10); };
export const bump = (a, b, c, d, x) => smooth(a, b, x) * (1 - smooth(c, d, x));   // up between a and b, down between c and d
// 0 to 1 in the last few frames before an explosion. Its light breaks out of the point it comes from and has filled the picture by the bang,
// so the white isn't a cut, and nobody sees the view change behind it
export const bursting = (act, bang, t) => ramp(later(act, bang, -.085), bang, t);

// A camera path through a few poses, the way a steady hand would film it. Each row is a moment of the act and then the numbers
// of its pose. What you get back at any moment is the average of a line through the poses over the moments around it, in real
// time: however quickly the running order moves on, one move eases into the next and nothing jolts. It keeps exactly to the
// first and last rows, and rests there, unless the act begins with it `moving`
const SAMPLES = 60;   // a second
export function path(act, rows, { seconds = .3, moving = false } = {}) {
    const n = rows.length, width = rows[0].length - 1, when = rows.map(r => real(act, r[0])), rate = (i, j) => (rows[i + 1][j] - rows[i][j]) / (when[i + 1] - when[i]);
    // The line: smooth, and never beyond the poses it runs through (Fritsch and Carlson)
    const slope = rows.map((_, i) => Array.from({ length: width }, (_, k) => {
        const j = k + 1; if (i === 0) return moving ? rate(0, j) : 0; if (i === n - 1) return 0;
        const a = rate(i - 1, j), b = rate(i, j), h0 = when[i] - when[i - 1], h1 = when[i + 1] - when[i]; return a * b <= 0 ? 0 : 3 * (h0 + h1) / ((2 * h1 + h0) / a + (h1 + 2 * h0) / b);
    }));
    const line = at => {
        let i = 0; while (i < n - 2 && at > when[i + 1]) i++;
        const h = when[i + 1] - when[i], x = clamp((at - when[i]) / h), x2 = x * x, x3 = x2 * x;
        return slope[i].map((m, k) => rows[i][k + 1] * (2 * x3 - 3 * x2 + 1) + rows[i + 1][k + 1] * (3 * x2 - 2 * x3) + h * (m * (x3 - 2 * x2 + x) + slope[i + 1][k] * (x3 - x2)));
    };
    const first = when[0], last = Math.ceil((when[n - 1] - first) * SAMPLES), rough = Array.from({ length: last + 1 }, (_, i) => line(first + i / SAMPLES)), calm = rough.map((row, i) => {
        const wide = Math.min(seconds * SAMPLES, Math.min(i, last - i) / 2.5), reach = Math.ceil(wide * 2.5), sum = row.map(() => 0); if (!reach) return row;
        let all = 0; for (let k = -reach; k <= reach; k++) { const w = Math.exp(-.5 * (k / wide) ** 2), at = rough[clamp(i + k, 0, last)]; all += w; for (let j = 0; j < width; j++) sum[j] += w * at[j]; }
        return sum.map(v => v / all);
    }), out = [...calm[0]];
    return t => {   // always the same array, so take what you need from it before you ask again
        const at = clamp((real(act, t) - first) * SAMPLES, 0, last), i = Math.min(last - 1, Math.floor(at)), k = at - i;
        for (let j = 0; j < width; j++) out[j] = calm[i][j] + (calm[i + 1][j] - calm[i][j]) * k;
        return out;
    };
}

// How finely the heavy pictures are drawn. The director lowers it when frames take too long.
export const quality = { scale: 1 };

// The same numbers every time, so a shot looks the same however often you see it
export function random(seed) {
    let a = seed >>> 0;
    return () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}

// GLSL: hashes without sin (the same on every graphics card), value noise and fractal noise
export const NOISE = `
float hash11(float p){ p=fract(p*.1031); p*=p+33.33; p*=p+p; return fract(p); }
float hash12(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
float hash13(vec3 p){ p=fract(p*.1031); p+=dot(p,p.zyx+31.32); return fract((p.x+p.y)*p.z); }
vec3 hash33(vec3 p){ p=fract(p*vec3(.1031,.1030,.0973)); p+=dot(p,p.yxz+33.33); return fract((p.xxy+p.yxx)*p.zyx); }
float noise(vec3 x){ vec3 i=floor(x), f=fract(x); f=f*f*(3.-2.*f);
  return mix(mix(mix(hash13(i),hash13(i+vec3(1,0,0)),f.x),mix(hash13(i+vec3(0,1,0)),hash13(i+vec3(1,1,0)),f.x),f.y),
             mix(mix(hash13(i+vec3(0,0,1)),hash13(i+vec3(1,0,1)),f.x),mix(hash13(i+vec3(0,1,1)),hash13(i+vec3(1,1,1)),f.x),f.y),f.z); }
float fbm(vec3 p,int octaves){ float a=.5,s=0.; for(int i=0;i<octaves;i++){ s+=a*noise(p); p=p*2.03+vec3(7.1,3.7,5.3); a*=.5; } return s; }`;

// The colour of something glowing at a temperature in kelvin, brightest channel 1
export const BLACKBODY = `
vec3 blackbody(float T){ float t=T/100.; vec3 c;
  c.r=t<=66.?1.:clamp(1.292936*pow(t-60.,-.1332047),0.,1.);
  c.g=t<=66.?clamp(.3900816*log(t)-.6318414,0.,1.):clamp(1.1298909*pow(t-60.,-.0755148),0.,1.);
  c.b=t>=66.?1.:t<=19.?0.:clamp(.5432068*log(t-10.)-1.1962541,0.,1.);
  return c*c; }`;

// The stars and the Milky Way as the app draws them, as a cube map: textureCube(map, worldDirection).
// Brightness matches the app, so a shot that uses it can be cut against one that shows the sky itself.
let cube = null;
export function skyCube(size = 2048) {
    if (cube) return cube.texture;
    cube = new THREE.WebGLCubeRenderTarget(size, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, depthBuffer: false });
    const stage = new THREE.Scene(), home = sky.parent, at = sky.position.clone(), pixel = sky.children[1].material.uniforms.pixel.value, was = pixel.clone();
    stage.add(sky); sky.position.set(0, 0, 0); pixel.setScalar(2 / size);   // stars are drawn a fixed number of pixels wide
    new THREE.CubeCamera(1, 30000, cube).update(renderer, stage);
    home.add(sky); sky.position.copy(at); pixel.copy(was);
    return cube.texture;
}

// A picture worked out for every pixel, such as a ray-marched scene. It is drawn into its own buffer at
// `scale` times the resolution of a 14-inch laptop's screen, then stretched over the frame, sharpened, behind
// anything else in the scene. Put `mesh` in the act's scene and call draw(camera) once per update.
// A bigger or smaller window gets the same number of pixels, so a picture costs the same everywhere.
// The fragment shader must define   vec3 picture(vec3 ro, vec3 rd, vec2 uv)
// where ro and rd are the camera's position and the direction of this pixel in world space, and uv is 0..1.
const LAPTOP = 1512 * 982 * 1.75 ** 2;
export const stages = [];   // every one made so far and what it is drawn into, so the director can have its shader prepared ahead of time
const CORNERS = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([-1, 3, 0, -1, -1, 0, 3, -1, 0], 3));
const FLAT = `varying vec2 vUv; void main(){ vUv=position.xy*.5+.5; gl_Position=vec4(position.xy,1.,1.); }`;
export function screen({ fragment, uniforms = {}, scale = 1, defines = {}, trails = false }) {
    const target = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false });
    const own = { resolution: { value: new THREE.Vector2(4, 4) }, eye: { value: new THREE.Vector3() }, turn: { value: new THREE.Matrix3() }, lens: { value: new THREE.Vector2() }, fresh: { value: 1 } };
    const material = new THREE.ShaderMaterial({
        uniforms: { ...own, ...uniforms }, defines, transparent: trails, depthTest: false, depthWrite: false, vertexShader: FLAT,
        fragmentShader: `uniform vec2 resolution, lens; uniform float fresh; uniform vec3 eye; uniform mat3 turn; varying vec2 vUv;
            float dither(){ return fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715)))); }   // hides banding and step edges
            ${fragment}
            void main(){ vec2 p=vUv*2.-1.; gl_FragColor=vec4(max(picture(eye,normalize(turn*vec3(p*lens,-1.)),vUv),0.),fresh); }`,
    });
    const quad = new THREE.Mesh(CORNERS, material); quad.frustumCulled = false;
    const stage = new THREE.Scene(); stage.add(quad);
    const flat = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); stages.push([stage, flat, target]);
    const mesh = new THREE.Mesh(CORNERS, new THREE.ShaderMaterial({
        uniforms: { map: { value: target.texture }, size: own.resolution, gain: { value: 1 } }, depthTest: false, depthWrite: false, vertexShader: FLAT,
        // Catmull-Rom in 9 taps: a stretched picture stays crisp
        fragmentShader: `uniform sampler2D map; uniform vec2 size; uniform float gain; varying vec2 vUv;
            void main(){ vec2 p=vUv*size, c=floor(p-.5)+.5, f=p-c;
              vec2 w0=f*(-.5+f*(1.-.5*f)), w1=1.+f*f*(-2.5+1.5*f), w2=f*(.5+f*(2.-1.5*f)), w3=f*f*(-.5+.5*f), w12=w1+w2;
              vec2 a=(c-1.)/size, b=(c+w2/w12)/size, d=(c+2.)/size; vec3 s=
                texture2D(map,vec2(b.x,a.y)).rgb*w12.x*w0.y+texture2D(map,vec2(a.x,b.y)).rgb*w0.x*w12.y+texture2D(map,b).rgb*w12.x*w12.y
                +texture2D(map,vec2(d.x,b.y)).rgb*w3.x*w12.y+texture2D(map,vec2(b.x,d.y)).rgb*w12.x*w3.y;
              float w=w12.x*w0.y+w0.x*w12.y+w12.x*w12.y+w3.x*w12.y+w12.x*w3.y;
              gl_FragColor=vec4(max(s/w,0.)*gain,1.); }`,
    }));
    mesh.frustumCulled = false; mesh.renderOrder = -100;
    const buffer = new THREE.Vector2();
    return {
        mesh, material, uniforms: material.uniforms, stage, flat, target, scale,
        gain: mesh.material.uniforms.gain,   // brightness of the finished picture, for fades
        trail: 0,   // with `trails`: how much of the last picture shows through the new one, as on film. What rushes past then streaks instead of flickering
        draw(camera) {
            renderer.getDrawingBufferSize(buffer);
            const k = Math.min(1, this.scale * quality.scale * Math.sqrt(LAPTOP / (buffer.x * buffer.y))), w = Math.max(4, Math.round(buffer.x * k)), h = Math.max(4, Math.round(buffer.y * k));
            own.fresh.value = 1 - this.trail;
            if (target.width !== w || target.height !== h) { target.setSize(w, h); own.resolution.value.set(w, h); own.fresh.value = 1; }   // a new size starts out black
            camera.updateMatrixWorld();
            const half = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)); own.lens.value.set(half * camera.aspect, half);
            own.eye.value.setFromMatrixPosition(camera.matrixWorld); own.turn.value.setFromMatrix4(camera.matrixWorld);
            const was = renderer.getRenderTarget(), clears = renderer.autoClear; renderer.autoClear = !trails;
            renderer.setRenderTarget(target); renderer.render(stage, flat); renderer.setRenderTarget(was); renderer.autoClear = clears;
        },
        dispose() { target.dispose(); material.dispose(); mesh.material.dispose(); },
    };
}
