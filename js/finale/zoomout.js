// zoomout.js — act four: out of the white, and away from the Sun for ever. Past the planets, past the
// stars, out of the Milky Way, past the other galaxies, until they are dust on the cosmic web and the
// web turns out to be a hand: yours.
//
// The camera never travels. It stays DISTANCE away from the middle of the picture while the world
// shrinks around that point, so numbers stay small across nine powers of ten. Each layer is built in
// a unit of its own, and scaleOf() says how big that unit is on stage at the moment.

import * as THREE from 'three';
import { renderer } from '../scene.js';
import { planets } from '../bodies.js';
import { HALO, PLANET, RING, VERT } from '../shaders.js';
import { clamp, gradual, mix } from '../helpers.js';
import { NOISE, bump, random, screen, smooth, smoother, stages } from './kit.js';
import { CUES } from './timeline.js';

const CUE = CUES.zoomout;
const DISTANCE = 10, FOV = 42;
const NARROWEST = 1.12, NARROWEST_HAND = .68;   // a window thinner than this (width / height) gets a wider lens, so the subject still fits
const PARALLAX = 0.05;      // how far pointing swings the camera, in radians
// The size of each layer's unit, as the natural log of how many Suns (radii) it is across
const GALAXY = 11, HAND = 20.2;

// How far out we are at each moment: [time, natural log of the distance, in Suns]
const ZOOM = curve([
    [0, .15], [CUE.sun, 1.75], [CUE.planets, 2.7], [mix(CUE.planets, CUE.stars, .5), 3.65], [CUE.stars, 5.6],
    [mix(CUE.stars, CUE.galaxy, .5), 8.6], [CUE.galaxy, GALAXY + .1], [mix(CUE.galaxy, CUE.galaxies, .3), GALAXY + .80],
    [mix(CUE.galaxy, CUE.galaxies, .75), GALAXY + 1.12], [CUE.galaxies, GALAXY + 1.75], [CUE.web, GALAXY + 5.3],
    [mix(CUE.web, CUE.hand, .55), HAND - 1.3], [CUE.hand, HAND + .55], [CUE.live, HAND + 1.40], [CUE.live + CUE.wait, HAND + 1.45],
]);
// Where the camera looks from as it goes: one long turn that ends square to the hand
const YAW = curve([[0, -1.0], [CUE.stars, -.78], [CUE.galaxy, -.6], [CUE.galaxies, -.3], [CUE.web, -.16], [CUE.hand, 0], [CUE.live, 0]]);
const PITCH = curve([[0, .16], [CUE.planets, .17], [CUE.stars, .24], [CUE.galaxy, .06], [CUE.galaxies, .2], [CUE.web, .1], [CUE.hand, 0], [CUE.live, 0]]);
const ROLL = curve([[0, .1], [CUE.stars, .05], [CUE.galaxy, .22], [CUE.galaxies, -.05], [CUE.web, -.12], [CUE.hand, 0], [CUE.live, 0]]);

// A smooth line through points, that never overshoots them
function curve(points) {
    const n = points.length, x = points.map(p => p[0]), y = points.map(p => p[1]), step = i => (y[i + 1] - y[i]) / (x[i + 1] - x[i]);
    const slope = x.map((_, i) => {
        if (i === 0) return step(0);
        if (i === n - 1) return step(n - 2);
        const a = step(i - 1), b = step(i);
        return a * b <= 0 ? 0 : 2 * a * b / (a + b);
    });
    return t => {
        if (t <= x[0]) return y[0];
        if (t >= x[n - 1]) return y[n - 1] + slope[n - 1] * (t - x[n - 1]);
        let i = 0; while (t > x[i + 1]) i++;
        const w = x[i + 1] - x[i], k = (t - x[i]) / w, k2 = k * k, k3 = k2 * k;
        return y[i] * (2 * k3 - 3 * k2 + 1) + y[i + 1] * (3 * k2 - 2 * k3) + w * (slope[i] * (k3 - 2 * k2 + k) + slope[i + 1] * (k3 - k2));
    };
}

const ADD = { blending: THREE.AdditiveBlending, transparent: true, depthWrite: false };
const TAU = Math.PI * 2;
const TRIANGLE = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([-1, 3, 0, -1, -1, 0, 3, -1, 0], 3));
const QUAD = [-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, -1, 0, 1, 1, 0, -1, 1, 0];
const unseen = object => { object.frustumCulled = false; return object; };   // placed by its shader, so its own bounds mean nothing

// A direction, evenly spread over the sphere
function direction(rnd, out) {
    const z = rnd() * 2 - 1, a = rnd() * TAU, s = Math.sqrt(1 - z * z);
    out[0] = s * Math.cos(a); out[1] = s * Math.sin(a); out[2] = z; return out;
}
const bell = rnd => (rnd() + rnd() + rnd() - 1.5) * .82;   // roughly a normal distribution

// Pictures painted once, on the graphics card. The director has the shader prepared first, with the act's others
function brush(fragment, uniforms) {
    const material = new THREE.ShaderMaterial({ uniforms, depthTest: false, depthWrite: false, vertexShader: 'varying vec2 vUv; void main(){ vUv=position.xy*.5+.5; gl_Position=vec4(position.xy,0.,1.); }', fragmentShader: fragment });
    const stage = new THREE.Scene(), flat = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); stage.add(unseen(new THREE.Mesh(TRIANGLE, material))); stages.push([stage, flat]);
    return {
        dispose() { material.dispose(); },
        paint(target) { const was = renderer.getRenderTarget(); renderer.setRenderTarget(target); renderer.render(stage, flat); renderer.setRenderTarget(was); },
    };
}
const picture = (size, mips = true) => new THREE.WebGLRenderTarget(size, size, { type: THREE.HalfFloatType, depthBuffer: false, generateMipmaps: mips, minFilter: mips ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter, anisotropy: 4 });

// ==== Galaxies ============================================================================
// What a galaxy is made of, seen from straight above. disc(p) gives old yellow stars, young blue stars,
// pink clouds where stars are being born, and dust. Radius 1 is where the arms run out.
const DISC = `${NOISE}
uniform float arms, twist, bar, seed, ragged, fluff, smoothness;
const float TAU=6.2831853;
// Scattered soft dots: one in some of the squares of a grid
float dots(vec2 p, float size, float chance, float r){ float s=0.; p*=size; vec2 c=floor(p);
  for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){ vec2 g=c+vec2(x,y); vec3 h=hash33(vec3(g,seed+size));
    vec2 d=p-g-h.xy; float k=step(h.z,chance)*(.25+.75*fract(h.z*91.7)); s+=k*exp(-dot(d,d)/(r*r*(.3+k))); } return s; }
vec4 disc(vec2 p0){
  float r0=length(p0);
  vec2 bend=vec2(fbm(vec3(p0*2.2,seed),4),fbm(vec3(p0*2.2+13.,seed+5.),4))-.47, fine=vec2(fbm(vec3(p0*9.,seed+2.),5),fbm(vec3(p0*9.+31.,seed+7.),5))-.48;
  vec2 p=p0+(bend*.15*r0+fine*.075*(.3+r0))*ragged*smoothstep(bar*.5,bar*1.7,r0);
  float r=max(length(p),.004), a=atan(p.y,p.x), l=log(r/bar), pitch=1./sqrt(1.+twist*twist);
  float along=a-twist*l;                                         // constant along an arm
  float f=fract(along*arms/TAU+.5)-.5, away=f*TAU/arms*r*pitch;  // how far this is from the nearest arm; the inside edge is negative
  float f2=fract(along*arms/TAU+1.+.12*sin(l*3.+seed))-.5, away2=f2*TAU/arms*r*pitch;   // fainter arms between them, further out
  float width=.012+.044*r, edge=smoothstep(1.02,.50,r), begin=smoothstep(bar*.55,bar*1.25,r);
  vec3 q=vec3(cos(along)*3.6,sin(along)*3.6,l*5.5+seed)+vec3(fine*1.1,bend.x);          // noise combed along the arms
  float comb=fbm(q*1.5,5), comb2=fbm(q*vec3(2.6,2.6,2.6)+9.,5), clump=fbm(vec3(p0*15.,seed+3.),5), grain=fbm(vec3(p0*60.,seed),4);
  float patchy=smoothstep(.30,.62,comb+.03), arm=exp(-away*away/(width*width))*begin*edge*(.22+1.05*patchy), weak=exp(-away2*away2/(width*width*1.6))*smoothstep(bar*1.5,bar*2.2,r)*edge*smoothstep(.30,.62,comb2)*fluff*.55;
  float broad=exp(-away*away/(width*width*9.))*begin*edge;
  float spur=smoothstep(.47,.66,comb2)*(broad+.25*begin*edge)*fluff;   // short feathers off the arms
  arm=max(arm,weak);
  // The bar lies along the x axis; its ends are where the arms begin
  vec2 b=(p0+fine*.02)/vec2(bar*.98,bar*.21); float barred=step(.001,1.-smoothness), barLight=exp(-pow(dot(b,b)+1e-5,.85)*1.4)*barred;
  float old=.34*exp(-r0/.075)+.040*exp(-r0/.30)*smoothstep(1.1,.4,r0)+barLight*.36+broad*.018+arm*.05;
  old*=.75+.5*grain;
  float c2=clump*clump, glow=arm*(.05+9.*c2*c2*(.5+grain))+spur*.95*c2*clump*2., near=clamp(arm*1.5+spur*.55,0.,1.);
  float young=glow*(.55+.9*grain)+near*(dots(p0,40.,.5,.10)*1.5+dots(p0,84.,.6,.13)*1.0+dots(p0,170.,.6,.17)*.8);
  young*=exp(-r*.55)*begin;
  float born=near*near*(dots(p0,21.,.40,.085)*2.6+dots(p0,38.,.42,.11)*1.7+dots(p0,75.,.34,.15)*1.1)*smoothstep(1.,.75,r)*begin;
  // Dust: a lane down the inside edge of each arm, feathers off it, and two straight lanes in the bar
  float w1=.009+.013*r, lane=away+width*.85+(comb-.45)*.05*r; lane=exp(-lane*lane/(w1*w1));
  float n1=1.-abs(2.*comb2-.98), n2=1.-abs(2.*fbm(vec3(p*8.,seed+8.),5)-.97), n3=1.-abs(2.*fbm(vec3(p0*21.,seed+18.),4)-.94); n1=clamp(n1,0.,1.); n2=clamp(n2,0.,1.); n3=clamp(n3,0.,1.);
  float dust=lane*begin*edge*(.6+1.3*comb)*1.9+pow(n1,7.)*(broad+.18)*begin*edge*1.3+pow(n2,9.)*(.35+.8*broad)*smoothstep(bar*.3,bar,r)*edge*fluff+pow(n3,8.)*broad*.55;
  float side=p0.y*sign(p0.x)-bar*.05-p0.x*p0.x/bar*.42+fine.x*.10; dust+=exp(-side*side/(bar*bar*.0016))*smoothstep(bar*1.02,bar*.75,abs(p0.x))*smoothstep(.0,bar*.25,abs(p0.x))*(.5+1.6*clump)*barred;
  dust+=pow(n2,6.)*exp(-r0/.10)*.5*barred;                                                        // wisps around the heart
  dust*=.25+1.9*clump;
  vec4 s=vec4(old,young,born,dust);
  // Old round galaxies have none of this: only a glow
  float round1=.9*exp(-r0/.10)+.16*exp(-r0/.28); s=mix(s,vec4(round1*smoothstep(1.,.5,r0),0.,0.,0.),smoothness);
  return max(s*smoothstep(1.08,.90,r0),0.);
}`;
// How those four turn into light
const STARLIGHT = `
const vec3 OLD=vec3(1.,.70,.40), YOUNG=vec3(.25,.50,1.), BORN=vec3(1.,.16,.30), REDDEN=vec3(.60,.95,1.5);`;
const discUniforms = (arms, twist, bar, seed, ragged, fluff, smoothness = 0) => ({ arms: { value: arms }, twist: { value: twist }, bar: { value: bar }, seed: { value: seed }, ragged: { value: ragged }, fluff: { value: fluff }, smoothness: { value: smoothness } });
const OURS = [2, 3.7, .24, 3.7, 1, 1];

// Sixteen different galaxies on one sheet, for all the others. The first is ours.
const TILES = 4, SHEET = 2048;
function galaxySheet() {
    const target = picture(SHEET), tile = SHEET / TILES, look = discUniforms(...OURS);
    const one = brush(`varying vec2 vUv; ${DISC} ${STARLIGHT}
        void main(){ vec4 s=disc((vUv*2.-1.)*1.16); vec3 c=(OLD*s.x*1.7+YOUNG*s.y*1.5+BORN*s.z*1.2)*exp(-s.w*REDDEN*1.5); gl_FragColor=vec4(c,1.); }`, look);
    return { texture: target.texture, *paint() {
        const rnd = random(41); target.scissorTest = true;
        for (let i = 0; i < TILES * TILES; i++) {
            const kind = i === 0 ? OURS : i > 13 ? [2, 3, .2, i, 0, 0, 1] : [i % 5 === 4 ? 3 : i % 5 === 3 ? 4 : 2, 1.9 + rnd() * 2.8, .08 + rnd() * .22, 11 + i * 3.1, .7 + rnd() * .9, .4 + rnd()];
            const x = i % TILES * tile, y = Math.floor(i / TILES) * tile, next = discUniforms(...kind);
            for (const k in next) look[k].value = next[k].value;
            target.viewport.set(x, y, tile, tile); target.scissor.set(x, y, tile, tile);
            target.texture.generateMipmaps = i === TILES * TILES - 1;
            one.paint(target); yield;
        }
        one.dispose();
    } };
}

// ==== The hand ============================================================================
// A relaxed open hand in MediaPipe's order, in the same units as ctx.hand: palm length 1, middle of the palm at 0
const RELAXED = [[0, -.95], [.28, -.75], [.5, -.5], [.68, -.28], [.84, -.08], [.3, 0], [.36, .38], [.39, .62], [.41, .82], [.04, .06], [.05, .48], [.06, .75], [.06, .98], [-.2, 0], [-.24, .38], [-.27, .63], [-.28, .84], [-.42, -.1], [-.5, .18], [-.55, .38], [-.58, .56]]
    .flatMap(([x, y]) => [(x - .02) / 1.011, (y + .445) / 1.011, 0]);
const WRIST = 21, FOREARM = .55;   // one more joint, below the wrist, so the hand can trail away instead of stopping
// Each bone: the joints it joins, and how thick the flesh is at each end
const BONES = [
    [0, 1, .15, .13], [1, 2, .135, .11], [2, 3, .105, .088], [3, 4, .086, .068],
    [0, 5, .15, .112], [5, 6, .102, .083], [6, 7, .081, .072], [7, 8, .071, .058],
    [0, 9, .15, .118], [9, 10, .106, .086], [10, 11, .084, .074], [11, 12, .073, .060],
    [0, 13, .15, .114], [13, 14, .100, .081], [14, 15, .079, .070], [15, 16, .069, .057],
    [0, 17, .15, .104], [17, 18, .090, .071], [18, 19, .069, .061], [19, 20, .060, .050],
    [2, 5, .085, .085], [WRIST, 0, .125, .15],
    [1, 5, .10, .09], [5, 9, .092, .096], [9, 13, .096, .092], [13, 17, .092, .085],   // these fill the palm between the others
];
const PALM = BONES.length, FRAMES = PALM + 1;   // the last frame is the palm as a whole
const CHAINS = [[0, 1, 2, 3], [4, 5, 6, 7], [8, 9, 10, 11], [12, 13, 14, 15], [16, 17, 18, 19], [21]];
const HIGHER = .13;                             // how far above the middle of the picture the hand sits, clear of the words
const LAGS = 8, LAG = .045, MEMORY = 64;        // the poses grains can trail behind in, how many seconds apart, and how many frames are remembered

// Turn 21 landmarks into a set of axes for every bone: 12 numbers each, across / out of the palm / along / where it starts
const joint = new Float32Array(66), acrossV = new THREE.Vector3(), up = new THREE.Vector3(), out = new THREE.Vector3(), X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3(), W = new THREE.Vector3();
const at = (v, i) => v.fromArray(joint, i * 3);
function skeleton(points, axes) {
    let far = 0;
    for (let i = 0; i < 21; i++) far = Math.max(far, Math.hypot(points[i * 3], points[i * 3 + 1], points[i * 3 + 2]));
    const fit = Math.min(1, 1.9 / (far || 1));   // a palm turned away from the camera looks short, which would make everything else huge
    for (let i = 0; i < 63; i++) joint[i] = points[i] * fit;
    for (let k = 0; k < 3; k++) joint[WRIST * 3 + k] = joint[k] + (joint[k] - joint[27 + k]) * FOREARM;
    at(up, 9).sub(at(W, 0)).normalize(); at(acrossV, 5).sub(at(W, 17)); acrossV.addScaledVector(up, -acrossV.dot(up)).normalize(); out.crossVectors(acrossV, up).normalize();
    for (let b = 0; b < FRAMES; b++) {
        const o = b * 12, thumb = b < 4 || b > 21;
        if (b === PALM) { X.copy(acrossV); Y.copy(out); Z.copy(up); W.set(0, 0, 0); }
        else {
            at(W, BONES[b][0]); at(Z, BONES[b][1]).sub(W);
            const long = Math.max(Z.length(), 1e-3); Z.divideScalar(long);
            // A finger bends about the line across the palm, so that line keeps it from twisting; the thumb, and whatever
            // lies across the palm, go by the way the palm faces
            X.copy(thumb ? out : acrossV).addScaledVector(up, .02); X.addScaledVector(Z, -X.dot(Z)).normalize();
            Y.crossVectors(Z, X); if (thumb) { up.copy(X); X.crossVectors(X, Z); Y.copy(up); at(up, 9).sub(at(W, 0)).normalize(); at(W, BONES[b][0]); }
            Z.multiplyScalar(long);
        }
        X.toArray(axes, o); Y.toArray(axes, o + 3); Z.toArray(axes, o + 6); W.toArray(axes, o + 9);
    }
    return axes;
}
const REST = skeleton(RELAXED, new Float32Array(FRAMES * 12));

// The matrix that carries each part of the relaxed hand to where it is now, as three rows of four
const now = new Float32Array(FRAMES * 12);
function carry(points, x, y, rows) {
    skeleton(points, now);
    for (let b = 0; b < FRAMES; b++) {
        const o = b * 12, zz = REST[o + 6] ** 2 + REST[o + 7] ** 2 + REST[o + 8] ** 2;
        for (let r = 0; r < 3; r++) {
            let shift = now[o + 9 + r] + (r === 0 ? x : r === 1 ? y : 0);
            for (let c = 0; c < 3; c++) {
                const m = now[o + r] * REST[o + c] + now[o + 3 + r] * REST[o + 3 + c] + now[o + 6 + r] * REST[o + 6 + c] / zz;
                rows[o + r * 4 + c] = m; shift -= m * REST[o + 9 + c];
            }
            rows[o + r * 4 + 3] = shift;
        }
    }
}

// How far a point is from the skin of the relaxed hand (negative inside), which way is out, and which two bones it belongs to
const SOFT = .03, REACH = SOFT * 5 + .15, part = BONES.map(([a, b, ra, rb]) => {
    const o = BONES.findIndex(q => q[0] === a && q[1] === b) * 12;
    return { x: REST[o + 9], y: REST[o + 10], z: REST[o + 11], dx: REST[o + 6], dy: REST[o + 7], dz: REST[o + 8], l2: REST[o + 6] ** 2 + REST[o + 7] ** 2 + REST[o + 8] ** 2, ra, rb };
});
const gap = new Float32Array(PALM), nx = new Float32Array(PALM), ny = new Float32Array(PALM), nz = new Float32Array(PALM);
const skin = { d: 0, near: 0, x: 0, y: 0, z: 0, a: 0, b: 0, w: 0 };
function feel(x, y, z) {
    let near = 1e9;
    for (let i = 0; i < PALM; i++) {
        const p = part[i], px = x - p.x, py = y - p.y, pz = z - p.z, along = (px * p.dx + py * p.dy + pz * p.dz) / p.l2, h = along < 0 ? 0 : along > 1 ? 1 : along;
        const ex = px - p.dx * h, ey = py - p.dy * h, ez = pz - p.dz * h, l2 = ex * ex + ey * ey + ez * ez, reach = near + REACH;
        if (l2 > reach * reach) { gap[i] = 1e9; continue; }   // too far off to matter, which is most of them
        const l = Math.sqrt(l2) + 1e-6;
        nx[i] = ex / l; ny[i] = ey / l; nz[i] = ez / l; gap[i] = l - p.ra - (p.rb - p.ra) * h; if (gap[i] < near) near = gap[i];
    }
    let sum = 0, gx = 0, gy = 0, gz = 0, wa = 0, wb = 0, a = 0, b = 0;
    for (let i = 0; i < PALM; i++) {
        const e = (gap[i] - near) / SOFT; if (e > 5) continue;
        const w = Math.exp(-e); sum += w; gx += nx[i] * w; gy += ny[i] * w; gz += nz[i] * w;
        if (w > wa) { wb = wa; b = a; wa = w; a = i; } else if (w > wb) { wb = w; b = i; }
    }
    const l = Math.sqrt(gx * gx + gy * gy + gz * gz) + 1e-6;
    skin.near = near; skin.d = near - SOFT * Math.log(sum); skin.x = gx / l; skin.y = gy / l; skin.z = gz / l; skin.a = a; skin.b = b; skin.w = wb / (wa + wb);
    return skin;
}
// A place on the skin, picked evenly
const areas = part.map(p => Math.sqrt(p.l2) * (p.ra + p.rb)), allArea = areas.reduce((a, b) => a + b);
function onSkin(rnd, spot) {
    for (let tries = 0; tries < 40; tries++) {
        let pick = rnd() * allArea, i = 0; while (i < PALM - 1 && (pick -= areas[i]) > 0) i++;
        const p = part[i], o = i * 12, tip = rnd() < .12 && [3, 7, 11, 15, 19].includes(i), h = tip ? 1 : rnd(), a = rnd() * TAU, r = p.ra + (p.rb - p.ra) * h, l = Math.sqrt(p.l2);
        const lift = tip ? rnd() : 0, flat = Math.sqrt(1 - lift * lift), c = Math.cos(a) * r * flat, s = Math.sin(a) * r * flat, e = h + lift * r / l;
        let x = p.x + p.dx * e + REST[o] * c + REST[o + 3] * s, y = p.y + p.dy * e + REST[o + 1] * c + REST[o + 4] * s, z = p.z + p.dz * e + REST[o + 2] * c + REST[o + 5] * s;
        feel(x, y, z); if (skin.near < -.02) continue;   // inside another part of the hand
        x -= skin.x * skin.d; y -= skin.y * skin.d; z -= skin.z * skin.d;
        spot[0] = x; spot[1] = y; spot[2] = z; return true;
    }
    return false;
}

// ==== The web =============================================================================
// Every grain of the web and of the hand is in one cloud, in the relaxed hand's own space. Five kinds:
// the web around the middle of the palm, spread evenly over the powers of ten we fly out through;
// threads and knots over the skin; dust on the skin; caps for the knuckles, where skin would tear when a
// finger folds; and strands along the bones, knotted at the joints.
const COUNT = { web: 170000, threads: 120000, dust: 80000, knuckles: 14000, bones: 40000 };
const WEB_FROM = 3e-4, WEB_TO = .27;   // how close to the middle of the palm the web begins and ends
const FILL = .1;                      // marks the dust between the threads, which appears last
const KNUCKLE = .3, CAP = 4;          // marks the grains that cap a bent finger, which carry the cap's radius (times CAP) instead of a second bone's share
const VIOLET = [.30, .27, 1], ROSE = [.95, .38, .62], GOLD = [1, .70, .34], AMBER = [1, .434, .133], ICE = [.55, .74, 1];

function* buildCloud() {
    const total = COUNT.web + COUNT.threads + COUNT.dust + COUNT.knuckles + COUNT.bones, v = [0, 0, 0];
    // Millions of random numbers are needed, so a long list of them is made once and read again and again, shifted each time so that nothing repeats
    const list = new Float32Array(131071), roll = random(90210); for (let i = 0; i < list.length; i++) list[i] = roll();
    let next = 0, shift = 0; const rnd = () => { if (++next === list.length) { next = 0; shift = (shift + .381966) % 1; } const r = list[next] + shift; return r < 1 ? r : r - 1; };
    const position = new Float32Array(total * 3), size = new Float32Array(total), normal = new Int8Array(total * 4), bones = new Uint8Array(total * 4), tint = new Uint8Array(total * 4);
    let n = 0;
    // `inner` is 1 for what lies inside the flesh, so it can shine through the skin above it
    function grain(x, y, z, s, colour, light, inner, faces) {
        if (n >= total) return;
        const o = n * 3, q = n * 4;
        position[o] = x; position[o + 1] = y; position[o + 2] = z; size[n] = s;
        if (faces) { normal[q] = skin.x * 127; normal[q + 1] = skin.y * 127; normal[q + 2] = skin.z * 127; }
        normal[q + 3] = inner * 127;
        bones[q + 3] = rnd() * 255;
        for (let k = 0; k < 3; k++) tint[q + k] = clamp(colour[k]) * 255;
        tint[q + 3] = clamp(light) * 255; n++;
    }
    const belongs = () => { const q = (n - 1) * 4; bones[q] = skin.a; bones[q + 1] = skin.b; bones[q + 2] = skin.w * 255; };
    const colour = [0, 0, 0], blend = (a, b, k) => { for (let i = 0; i < 3; i++) colour[i] = a[i] + (b[i] - a[i]) * k; return colour; };

    // Join each knot to its nearest few, then hang grains on the lines: thin in the middle, thick at the knots
    function* weave(knots, mass, links, count, span, reach, put) {   // span: how far along the list a neighbour can be
        const edges = [], best = new Float32Array(links), who = new Int32Array(links), seen = new Set(), m = mass.length;
        let long = 0;
        for (let i = 0; i < m; i++) {
            if (i % 8 === 0) yield;
            best.fill(1e9); who.fill(-1);
            const x = knots[i * 3], y = knots[i * 3 + 1], z = knots[i * 3 + 2], ri = reach(i);
            for (let j = Math.max(0, i - span); j < Math.min(m, i + span); j++) {
                if (j === i) continue;
                const dx = knots[j * 3] - x, dy = knots[j * 3 + 1] - y, dz = knots[j * 3 + 2] - z, d = (dx * dx + dy * dy + dz * dz) / (ri * reach(j)) / (.5 + mass[j]);   // heavy knots draw more threads
                if (d >= best[links - 1]) continue;
                let k = links - 1; while (k > 0 && best[k - 1] > d) { best[k] = best[k - 1]; who[k] = who[k - 1]; k--; }
                best[k] = d; who[k] = j;
            }
            for (let k = 0; k < links; k++) { const j = who[k], key = Math.min(i, j) * 65536 + Math.max(i, j); if (j < 0 || seen.has(key)) continue; seen.add(key); edges.push(i, j, .35 + rnd() * rnd() * 1.6); long += edges[edges.length - 1]; }
        }
        for (let e = 0; e < edges.length; e += 3) {
            yield;
            const i = edges[e] * 3, j = edges[e + 1] * 3, heavy = edges[e + 2], many = Math.round(count * heavy / long), strands = 2 + (rnd() * 3 | 0);
            const dx = knots[j] - knots[i], dy = knots[j + 1] - knots[i + 1], dz = knots[j + 2] - knots[i + 2], l = Math.sqrt(dx * dx + dy * dy + dz * dz);
            const bow = Array.from({ length: strands }, () => [bell(rnd) * .16, bell(rnd) * .16, bell(rnd) * .16, 1 + (rnd() * 3 | 0), rnd() * TAU]);
            for (let k = 0; k < many; k++) {
                // Most grains sit near one end: threads drain into knots
                let u = rnd(); if (rnd() < .45) u = u * u * u * .5; if (rnd() < .5) u = 1 - u;
                const b = bow[rnd() * strands | 0], arc = Math.sin(u * Math.PI), wave = arc * (1 + .5 * Math.sin(u * b[3] * 5 + b[4])), end = 1 - arc, loose = l * (.006 + .035 * end ** 4) * (rnd() < .15 ? 4 : 1);
                put(knots[i] + dx * u + (b[0] * wave * l + bell(rnd) * loose), knots[i + 1] + dy * u + (b[1] * wave * l + bell(rnd) * loose), knots[i + 2] + dz * u + (b[2] * wave * l + bell(rnd) * loose),
                    end, u < .5 ? mass[edges[e]] : mass[edges[e + 1]], heavy);
            }
        }
    }

    // 1. The web we fly out through
    const decades = Math.log(WEB_TO / WEB_FROM), many = 900, knots = new Float32Array(many * 3), mass = new Float32Array(many);
    for (let i = 0; i < many; i++) {
        if (i % 16 === 0) yield;
        let best = -1, bx = 0, by = 0, bz = 0;
        for (let tries = 0; tries < 5; tries++) {   // keep the loneliest of a few places, which leaves real voids between them
            direction(rnd, v); const r = WEB_FROM * Math.exp(decades * (i + rnd()) / many); let lonely = 1e9;
            for (let j = Math.max(0, i - 110); j < i; j++) { const o = j * 3; lonely = Math.min(lonely, ((knots[o] - v[0] * r) ** 2 + (knots[o + 1] - v[1] * r) ** 2 + (knots[o + 2] - v[2] * r) ** 2) / (r * r)); }
            if (lonely > best) { best = lonely; bx = v[0] * r; by = v[1] * r; bz = v[2] * r; }
        }
        knots[i * 3] = bx; knots[i * 3 + 1] = by; knots[i * 3 + 2] = bz; mass[i] = rnd() ** 4;
    }
    const radius = i => Math.hypot(knots[i * 3], knots[i * 3 + 1], knots[i * 3 + 2]);
    yield* weave(knots, mass, 3, COUNT.web, 170, radius, (x, y, z, end, m, heavy) => {
        const r = Math.hypot(x, y, z), hot = end * end * end * end, haze = rnd() < .03;
        const flat = Math.min(1, .1 / (Math.abs(z) + 1e-6));   // stay inside the palm
        blend(VIOLET, ROSE, clamp(hot * 1.3 + rnd() * .25)); if (hot > .5) blend(ROSE, GOLD, clamp((hot - .5) * 2 + rnd() * .2));
        grain(x, y, z * flat, r * (haze ? .085 : .0046 * (.6 + rnd() ** 8 * 3)), colour, haze ? .03 : (.26 + .5 * hot * (.2 + m)) * (.45 + .55 * heavy), 1);
        bones[(n - 1) * 4] = bones[(n - 1) * 4 + 1] = PALM;
    });

    // 2. The same web over the skin
    const dense = 1250, spots = new Float32Array(dense * 3), weight = new Float32Array(dense), spot = [0, 0, 0];
    let placed = 0;
    for (let tries = 0; tries < dense * 5 && placed < dense; tries++) {
        if (tries % 16 === 0) yield;
        if (!onSkin(rnd, spot)) continue;
        const deep = rnd() < .2 ? rnd() * .06 : rnd() * .012; feel(spot[0], spot[1], spot[2]);
        const x = spot[0] - skin.x * deep, y = spot[1] - skin.y * deep, z = spot[2] - skin.z * deep; let free = true;
        for (let j = 0; j < placed && free; j++) free = (spots[j * 3] - x) ** 2 + (spots[j * 3 + 1] - y) ** 2 + (spots[j * 3 + 2] - z) ** 2 > .0017;
        if (!free) continue;
        spots[placed * 3] = x; spots[placed * 3 + 1] = y; spots[placed * 3 + 2] = z; weight[placed++] = rnd() ** 4;
    }
    const upTo = n + COUNT.threads;
    yield* weave(spots.subarray(0, placed * 3), weight.subarray(0, placed), 3, COUNT.threads, placed, () => 1, (x, y, z, end, m, heavy) => {
        const hot = end ** 4, haze = rnd() < .03; feel(x, y, z);
        blend(VIOLET, ROSE, clamp(hot * 1.2 + rnd() * .3)); if (hot > .55) blend(ROSE, GOLD, clamp((hot - .55) * 2.2 + rnd() * .2));
        grain(x, y, z, haze ? .028 : .0028 * (.65 + rnd() ** 6 * 2.4), colour, haze ? .055 : (.26 + .8 * hot * (.3 + m)) * (.5 + .5 * heavy), 0, true); belongs();
    });

    // 3. Dust on the skin
    while (n < upTo + COUNT.dust && onSkin(rnd, spot)) {
        if (n % 128 === 0) yield;
        feel(spot[0], spot[1], spot[2]);
        const deep = rnd() ** 3 * .02 - (rnd() < .06 ? rnd() * .03 : 0), x = spot[0] - skin.x * deep, y = spot[1] - skin.y * deep, z = spot[2] - skin.z * deep;
        const haze = rnd() < .05; grain(x, y, z, haze ? .034 : .0024 * (.6 + rnd() ** 8 * 3), rnd() < .3 ? ICE : AMBER, haze ? .035 : .12 + .24 * rnd(), FILL, true); belongs();
    }

    // 4. Round caps on the knuckles, seen only when the finger is bent
    for (let k = 0; k < COUNT.knuckles; k++) {
        if (k % 512 === 0) yield;
        const b = [1, 2, 4, 5, 6, 8, 9, 10, 12, 13, 14, 16, 17, 18][k % 14], p = part[b]; direction(rnd, v);
        skin.x = v[0]; skin.y = v[1]; skin.z = v[2]; skin.a = b; skin.b = b + 1; skin.w = p.rb * CAP;
        grain(p.x + p.dx + v[0] * p.rb, p.y + p.dy + v[1] * p.rb, p.z + p.dz + v[2] * p.rb, .0024 * (.6 + rnd() ** 8 * 3), rnd() < .3 ? ICE : AMBER, .14 + .2 * rnd(), KNUCKLE, true); belongs();
    }

    // 5. Strands along the bones
    while (n < total) {
        if (n % 128 === 0) yield;
        const chain = CHAINS[Math.min(5, rnd() * 5.25 | 0)], b = chain[Math.min(chain.length - 1, rnd() * chain.length | 0)], p = part[b], o = b * 12, joints = rnd() < .34;
        const h = joints ? 1 : rnd(), strand = rnd() * 4 | 0, turn = strand * TAU / 4 + h * 4.2 + b * 1.7, wide = joints ? 0 : .021 * Math.sin(h * Math.PI) + .004, c = Math.cos(turn) * wide, s = Math.sin(turn) * wide;
        const loose = joints ? .003 / (.07 + rnd()) : .0035 * (rnd() < .2 ? 4 : 1); direction(rnd, v);
        const x = p.x + p.dx * h + REST[o] * c + REST[o + 3] * s + v[0] * loose, y = p.y + p.dy * h + REST[o + 1] * c + REST[o + 4] * s + v[1] * loose, z = p.z + p.dz * h + REST[o + 2] * c + REST[o + 5] * s + v[2] * loose;
        feel(x, y, z);
        blend(ICE, joints ? GOLD : VIOLET, joints ? clamp(rnd() * 1.4) : rnd() * .7);
        grain(x, y, z, .0026 * (.6 + rnd() ** 6 * (joints ? 4 : 2)), colour, joints ? .34 : .3, 1); belongs();
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(position, 3)); geometry.setAttribute('size', new THREE.BufferAttribute(size, 1));
    geometry.setAttribute('facing', new THREE.BufferAttribute(normal, 4, true)); geometry.setAttribute('bones', new THREE.BufferAttribute(bones, 4)); geometry.setAttribute('tint', new THREE.BufferAttribute(tint, 4, true));
    return geometry;
}
export const groundwork = gradual(buildCloud);   // the slow part of this act, which the director has done a little at a time, ahead

// Carries a point of the relaxed hand to where that part of your hand was `row` steps ago
const POSE = `uniform sampler2D pose;
vec3 carried(vec4 p, int bone, int row){ return vec3(dot(texelFetch(pose,ivec2(bone*3,row),0),p),dot(texelFetch(pose,ivec2(bone*3+1,row),0),p),dot(texelFetch(pose,ivec2(bone*3+2,row),0),p)); }`;

const CLOUD_V = `attribute float size; attribute vec4 facing, bones, tint; uniform float unit, time, height, web, hand, amber, grasp, shimmer; varying vec3 vColor; ${POSE}
vec3 where(vec4 p, float row, bool cap){ int r=int(row), a=int(bones.x+.5), b=int(bones.y+.5); float f=row-float(r), w=cap?0.:bones.z/255.;
  vec3 q=carried(p,a,r); if(w>.02) q=mix(q,carried(p,b,r),w);
  if(f>.01){ vec3 o=carried(p,a,r+1); if(w>.02) o=mix(o,carried(p,b,r+1),w); q=mix(q,o,f); } return q; }
void main(){
  float seed=bones.w/255., other=fract(seed*157.31+position.x*911.7+position.y*377.1), palm=step(${PALM - .5},bones.x);
  float lag=pow(other,5.)*${(LAGS - 1.01).toFixed(2)}*(1.-palm);           // most grains keep up with you; a few trail behind
  bool skin=dot(facing.xyz,facing.xyz)>.1, cap=facing.w>.2&&facing.w<.4; float round1=cap?bones.z/${(255 * CAP).toFixed(1)}:0.;
  vec3 n=skin?normalize(carried(vec4(facing.xyz,0.),int(bones.x+.5),0)+1e-5):vec3(0.), p=where(vec4(position-facing.xyz*round1,1.),lag,cap)+n*round1;   // a cap stays round however short its bone looks
  float light=tint.a, r=length(position);
  // Closing: everything falls into the palm, the near parts first, turning faster as it goes
  float gone=0.;
  if(grasp>0.){ float begin=.30*other*min(r,1.), f=clamp((grasp-begin)/(.62+.34*min(r*.7+seed*.3,1.)-begin),0.,1.), in1=1.-f*f*f; float a=3.2*f*f*f*(.6+seed); mat2 m=mat2(cos(a),sin(a),-sin(a),cos(a));
    p.xy=m*p.xy*in1; p.z*=in1; gone=smoothstep(.9,1.,f); light*=mix(1.15,.05,smoothstep(.15,.95,f)); if(size>.012||palm>.5) light*=1.-smoothstep(0.,.35,f); }
  vec4 v=viewMatrix*vec4(p*unit,1.); float away=max(-v.z,1e-3);
  float real=size*unit*projectionMatrix[1][1]*.5/away*height, least=height*.00125, px=max(real,least);
  light*=min(1.,real*real/(least*least))+.02;
  // The web around the middle of the palm: seen while it is as big as the picture, gone once it is a dot
  float seen=r*unit/${DISTANCE.toFixed(1)};
  light*=mix(hand,web*smoothstep(.02,.16,seen),palm);
  light*=smoothstep(.02,.30,away/${DISTANCE.toFixed(1)});                  // nothing bursts on the lens
  light*=mix(facing.w>.05?1.-smoothstep(.0016,.0040,real/height*min(1.,.003/size)):1.-smoothstep(.0045,.0125,real/height*min(1.,.003/size)),1.-smoothstep(.008,.022,real/height)*step(size,r*.05),palm);   // the hand is too close to be seen until its grains are small
  light*=smoothstep(-.66,-.36,position.y);                               // the wrist trails away
  vec3 c=tint.rgb;
  if(skin){ vec3 look=normalize(v.xyz); float edge=1.-abs(dot(mat3(viewMatrix)*n,look)); light*=.75+2.8*edge*edge*edge; }   // skin shows most where it turns away, which draws the outline
  if(cap) light*=smoothstep(.12,.7,1.-dot(normalize(carried(vec4(0.,1.,0.,0.),int(bones.x+.5),0)+1e-5),normalize(carried(vec4(0.,1.,0.,0.),int(bones.y+.5),0)+1e-5)));
  float lum=dot(c,vec3(.45,.4,.15)); c=mix(c,mix(vec3(1.,.434,.133)*lum*1.7,c,step(.72,other)*.8),amber*(1.-.6*max(facing.w,0.)));
  float twinkle=.75+.25*sin(time*(1.2+seed*2.6)+other*6.283); light*=mix(1.,twinkle,shimmer);
  float beat=fract(time*.24)*2.6-.9, wave=position.y-beat; light*=1.+shimmer*1.3*exp(-wave*wave*22.)*(.3+max(facing.w,0.));   // a slow pulse of light from the wrist to the fingertips
  vColor=c*light*(1.-gone);
  gl_PointSize=min(px*2.2,height*.12);
  vec4 q=projectionMatrix*v; if(facing.w>.5){ vec4 up=projectionMatrix*vec4(v.xy,v.z+min(.17*unit,away*.5),1.); q.z=up.z/up.w*q.w; }   // what lies inside a finger shows through its own skin, but not through another finger
  gl_Position=light*(1.-gone)<.0004?vec4(0.,0.,-9.,1.):q;
}`;
const DOT_F = `varying vec3 vColor; void main(){ vec2 p=gl_PointCoord*2.-1.; float r=dot(p,p); if(r>1.) discard; gl_FragColor=vec4(vColor*(exp(-r*4.5)-.011),1.); }`;

// A solid hand nobody sees. It only hides what is behind it, so that a closed hand has fingers in front of a palm
function buildFlesh() {
    const RINGS = 12, SIDES = 12, THINNER = .74, position = [], bone = [], index = [];
    part.forEach((p, b) => {
        const o = b * 12, l = Math.sqrt(p.l2), first = position.length / 3;
        for (let i = 0; i <= RINGS; i++) {
            const cap = i < 4 ? i / 4 - 1 : i > RINGS - 4 ? 1 - (RINGS - i) / 4 : 0, h = clamp((i - 4) / (RINGS - 8)), r = mix(p.ra, p.rb, h) * THINNER, wide = Math.sqrt(1 - cap * cap) * r, e = h + Math.sin(cap * Math.PI / 2) * r / l;
            for (let s = 0; s < SIDES; s++) {
                const a = s / SIDES * TAU, c = Math.cos(a) * wide, d = Math.sin(a) * wide;
                for (let k = 0; k < 3; k++) position.push(REST[o + 9 + k] + REST[o + 6 + k] * e + REST[o + k] * c + REST[o + 3 + k] * d);
                bone.push(b);
                if (i < RINGS) { const q = first + i * SIDES + s, t = first + i * SIDES + (s + 1) % SIDES; index.push(q, t, q + SIDES, t, t + SIDES, q + SIDES); }
            }
        }
    });
    // A sheet across the palm, from bone to bone, so the back of the hand can't be seen through the gaps
    const sheet = position.length / 3;
    for (const [b, end] of [[4, 0], [1, 0], [1, 1], [4, 1], [8, 1], [12, 1], [16, 1]]) {   // the joints at the wrist, along the thumb, then across the knuckles
        for (let k = 0; k < 3; k++) position.push(REST[b * 12 + 9 + k] + REST[b * 12 + 6 + k] * end);
        bone.push(b);
    }
    for (let i = 1; i < 6; i++) index.push(sheet, sheet + i, sheet + i + 1);
    const geometry = new THREE.BufferGeometry(); geometry.setIndex(index);
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3)); geometry.setAttribute('bone', new THREE.Float32BufferAttribute(bone, 1));
    return geometry;
}

// ==== The act =============================================================================
export function createZoomout() {
    const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(FOV, 1, .02, 4000), rnd = random(1977), v = [0, 0, 0];
    const height = { value: 1 }, clock = { value: 0 }, buffer = new THREE.Vector2();
    const add = object => { scene.add(unseen(object)); return object; };

    // --- The Sun: white fire filling the picture, then a disc, then a star
    const sun = add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ ...ADD, uniforms: { radius: { value: 1 }, reach: { value: 1 }, gain: { value: 1 }, time: clock },
        vertexShader: `uniform float reach; varying vec2 p; void main(){ p=position.xy; vec4 v=viewMatrix*vec4(0.,0.,0.,1.); v.xy+=position.xy*reach; gl_Position=projectionMatrix*v; }`,
        fragmentShader: `uniform float radius, reach, gain, time; varying vec2 p; ${NOISE}
            void main(){ float l=length(p), r=l*reach/radius, soft=fwidth(r)+.012; vec2 a=p/max(l,1e-4);
              float ray=fbm(vec3(a*2.6,time*.25),4), fine=fbm(vec3(a*9.,time*.4+4.),3), o=max(r-1.,0.);
              float disc=1.-smoothstep(1.-soft,1.+soft,r);
              vec3 c=mix(vec3(4.2,3.2,2.1),vec3(5.),smoothstep(1.,.5,r))*disc;
              c+=(1.-disc)*(vec3(3.,1.7,.75)*exp(-o*4.5)+vec3(1.,.42,.12)*exp(-o*1.5)*ray*(.4+2.2*fine)+vec3(.20,.078,.024)*exp(-o*.7)*(.3+1.4*ray));
              gl_FragColor=vec4(c*gain*smoothstep(1.,.35,l),1.); }` })));

    // --- The planets, as they were
    const system = new THREE.Group(); scene.add(system);
    const PASSING = [.55, -.42, .17, -1.5, -.12, .10, -.5, .62];   // how far to the side of our path each one is, in radians
    const PLANET_SCALE = .01;                                     // the app's units to Suns
    const from = YAW(CUE.planets + .4), worlds = planets.map((planet, i) => {
        const { size, dist, tilt, ringTex } = planet.mesh.userData, a = from + PASSING[i], group = new THREE.Group();
        group.position.set(Math.sin(a) * dist * PLANET_SCALE, 0, Math.cos(a) * dist * PLANET_SCALE); group.rotation.z = THREE.MathUtils.degToRad(tilt); system.add(group);
        const uniforms = { ...planet.uniforms, time: clock, handI: { value: 0 }, molten: { value: 0 }, ringIn: { value: 1 }, ringOut: { value: 1 }, center: { value: new THREE.Vector3() }, ringN: { value: new THREE.Vector3(0, 1, 0) }, R: { value: 1 } };
        const ball = new THREE.Mesh(planet.mesh.geometry, new THREE.ShaderMaterial({ uniforms, vertexShader: VERT, fragmentShader: PLANET })); ball.scale.setScalar(PLANET_SCALE); ball.rotation.y = i * 1.3 + 2; group.add(ball);
        for (const part of planet.tilt.children) {   // its air and its rings, if it has them
            const kind = part.material?.fragmentShader; if (kind !== HALO && kind !== RING) continue;
            const same = new THREE.Mesh(part.geometry, part.material.clone()); same.material.uniforms = kind === RING ? { ...uniforms } : part.material.uniforms;
            same.rotation.copy(part.rotation); same.scale.setScalar(PLANET_SCALE); group.add(same);
        }
        return { group, uniforms, size: size * PLANET_SCALE };
    });
    const radii = planets.map(p => p.mesh.userData.dist * PLANET_SCALE), WIDEST = 27;
    const orbits = new THREE.Mesh(new THREE.PlaneGeometry(WIDEST * 2, WIDEST * 2), new THREE.ShaderMaterial({ ...ADD, side: THREE.DoubleSide, uniforms: { gain: { value: 1 }, radii: { value: radii }, heads: { value: PASSING.map(a => from + a) } },
        vertexShader: 'varying vec2 p; void main(){ p=vec2(position.x,-position.y); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
        fragmentShader: `uniform float gain, radii[8], heads[8]; varying vec2 p;
            void main(){ float r=length(p), w=max(fwidth(r),1e-5), a=atan(p.x,p.y), s=0.;
              for(int i=0;i<8;i++){ float d=abs(r-radii[i])/w, behind=fract((heads[i]-a)/6.2831853); s+=exp(-d*d*.9)*(.10+.9*pow(1.-behind,5.)); }
              gl_FragColor=vec4(vec3(.62,.76,1.)*s*gain*smoothstep(1.,.12,w),1.); }` }));
    orbits.rotation.x = -Math.PI / 2; orbits.frustumCulled = false; system.add(orbits);

    // --- Stars: spread evenly over the powers of ten between here and the edge of the galaxy, and drawn as streaks when they rush
    const lean = new THREE.Quaternion().setFromEuler(new THREE.Euler(.72, .3, .24)), out = new THREE.Matrix3().setFromMatrix4(new THREE.Matrix4().makeRotationFromQuaternion(lean)), into = out.clone().transpose();
    const STARS = 26000, NEAREST = GALAXY - 6.6, FURTHEST = GALAXY - .9, THICK = .03;
    const starAt = new Float32Array(STARS * 3), starTint = new Float32Array(STARS * 4), HEAT = [[1, .55, .30], [1, .78, .55], [1, .95, .88], [.72, .84, 1], [.50, .68, 1]];
    for (let i = 0; i < STARS; i++) {
        direction(rnd, v); const r = Math.exp(mix(NEAREST, FURTHEST, rnd()) - GALAXY), flat = Math.min(1, THICK * (.3 + rnd()) / (Math.abs(v[2]) * r + 1e-9));
        starAt.set([v[0] * r, v[2] * r * flat, v[1] * r], i * 3);
        const c = HEAT[Math.min(4, rnd() * 5 | 0)]; starTint.set([c[0], c[1], c[2], .05 + .16 / (.05 + rnd() * 1.6) * rnd()], i * 4);
    }
    const starShape = new THREE.InstancedBufferGeometry(); starShape.setAttribute('position', new THREE.Float32BufferAttribute(QUAD, 3)); starShape.instanceCount = STARS;
    starShape.setAttribute('place', new THREE.InstancedBufferAttribute(starAt, 3)); starShape.setAttribute('tint', new THREE.InstancedBufferAttribute(starTint, 4));
    const stars = add(new THREE.Mesh(starShape, new THREE.ShaderMaterial({ ...ADD, uniforms: { unit: { value: 1 }, before: { value: 1 }, gain: { value: 1 }, height, aspect: { value: 1 }, outOf: { value: out } },
        vertexShader: `attribute vec3 place; attribute vec4 tint; uniform float unit, before, gain, height, aspect; uniform mat3 outOf; varying vec3 vColor; varying vec2 p; varying float vLong;
            void main(){ vec3 w=outOf*place; vec4 a=viewMatrix*vec4(w*unit,1.), b=viewMatrix*vec4(w*before,1.); const float near=-.05;
              if(a.z>near){ gl_Position=vec4(0.,0.,-9.,1.); vColor=vec3(0.); p=vec2(0.); vLong=1.; return; }
              if(b.z>near) b=mix(a,b,clamp((near-a.z)/(b.z-a.z),0.,1.));
              vec4 A=projectionMatrix*a, B=projectionMatrix*b; vec2 s=A.xy/A.w, e=B.xy/B.w, k=vec2(aspect,1.);
              float seen=length(w)*unit/${DISTANCE.toFixed(1)}, bright=tint.a*smoothstep(.015,.12,seen)*gain, wide=.0016+.0026*min(sqrt(tint.a),1.5);
              vec2 d=(e-s)*k; float l=min(length(d),.7); d=l>1e-5?d/max(length(d),1e-6):vec2(1.,0.); vec2 side=vec2(-d.y,d.x);
              vec2 at=s*k+d*(position.x*.5+.5)*l+d*position.x*wide+side*position.y*wide; vLong=1.+l*.5/wide; p=vec2(position.x*vLong,position.y);
              vColor=tint.rgb*bright*3.2/pow(vLong,.62); gl_Position=vec4(at/k,.99999,1.); }`,
        fragmentShader: `varying vec3 vColor; varying vec2 p; varying float vLong; void main(){ vec2 q=vec2(max(abs(p.x)-vLong+1.,0.),p.y); gl_FragColor=vec4(vColor*max(exp(-dot(q,q)*5.)-.007,0.),1.); }` })));

    // --- The Milky Way: a map of it from above, then light and dust worked out along every line of sight through the disc
    const map = picture(2048), sunSpot = new THREE.Vector3(.42, .004, .30), middle = new THREE.Vector3();
    const ours = brush(`varying vec2 vUv; ${DISC} void main(){ gl_FragColor=disc((vUv*2.-1.)*1.16); }`, discUniforms(...OURS)), sheet = galaxySheet();
    // Painted a piece at a time, if there is time for that before the act starts
    const painting = gradual(function* () {
        const strips = 16, tall = map.height / strips; map.scissorTest = true;
        for (let i = 0; i < strips; i++) { map.scissor.set(0, i * tall, map.width, tall); map.texture.generateMipmaps = i === strips - 1; ours.paint(map); yield; }
        ours.dispose(); yield* sheet.paint();
    });
    const turn = { value: [1, 0, 0, 1] }, galaxyUnit = { value: 1 };
    const galaxy = screen({ scale: .7, uniforms: { map: { value: map.texture }, into: { value: into }, middle: { value: middle }, unit: galaxyUnit, spin: turn, gain: { value: 1 } }, fragment: `
        uniform sampler2D map; uniform mat3 into; uniform mat2 spin; uniform vec3 middle; uniform float unit, gain; ${STARLIGHT}
        const float TOP=.30;
        // How much of a layer lies between two heights: exact, so thin dust never breaks into steps
        float layer(float y, float h){ return y>0.?1.-.5*exp(-y/h):.5*exp(y/h); }
        vec3 picture(vec3 ro, vec3 rd, vec2 uv){
          vec3 o=into*(ro-middle)/unit, d=into*rd; float dy=abs(d.y)<.004?(d.y<0.?-.004:.004):d.y;
          float b=dot(o,d), c=dot(o,o)-1.32, h=b*b-c; if(h<0.) return vec3(0.); h=sqrt(h);
          float t0=(-sign(dy)*TOP-o.y)/dy, t1=(sign(dy)*TOP-o.y)/dy; t0=max(max(t0,-b-h),0.); t1=min(t1,-b+h); if(t1<=t0) return vec3(0.);
          vec3 light=vec3(0.), through=vec3(1.); float t=t0, first=dither(), fine=2.*lens.y/resolution.y*2048./2.32*1.1;   // how many of the map's pixels one of ours covers, per unit of distance
          vec2 cross0=o.xz-d.xz*o.y/dy; float outside=.85*smoothstep(.08,.45,abs(o.y));   // from outside, detail is read where we look through the disc, so it stays sharp
          for(int i=0;i<48;i++){
            if(t>=t1) break;
            vec3 p=o+d*t; float s=clamp(abs(p.y)*.45/abs(dy),.0055,.075); if(i==0) s*=.4+.6*first; s=min(s,t1-t);
            vec3 q=p+d*s; vec3 m=(p+q)*.5; vec2 e=spin*mix(m.xz,cross0,outside*smoothstep(.05,.02,abs(m.y))); vec4 k=textureLod(map,e/2.32+.5,log2(max(t*fine,1e-6)));
            float y0=min(p.y,q.y), y1=max(p.y,q.y), per=s/max(y1-y0,1e-5);
            if(y1-y0<1e-4){ y1=y0+1e-4; per=s/1e-4; }
            float thin=(layer(y1,.0055)-layer(y0,.0055))*per, thick=(layer(y1,.030)-layer(y0,.030))*per, dusty=(layer(y1,.0042)-layer(y0,.0042))*per;
            float ball=length(m*vec3(1.,1.35,1.)); float core=(9.*exp(-ball/.036)+.55*exp(-ball/.075))*s;
            vec3 glow=OLD*(k.x*thick*1.25+core*1.25)+vec3(1.,.90,.72)*14.*exp(-ball/.018)*s+(YOUNG*(k.y+.35*k.y*k.y)*2.3+BORN*k.z*2.2)*thin;
            vec3 fade=exp(-REDDEN*k.w*2.6*dusty);
            light+=through*glow*(1.+fade)*.5; through*=fade; t+=s;
          }
          return light*gain; }` });
    scene.add(galaxy.mesh);

    // Its brightest stars and clusters, sharp, on top. The map says how bright each one may be
    const SPARKS = 90000, sparkAt = new Float32Array(SPARKS * 3), sparkSeed = new Float32Array(SPARKS);
    for (let i = 0; i < SPARKS; i++) {
        const r = Math.sqrt(rnd()) * .98, a = rnd() * TAU; sparkAt.set([Math.cos(a) * r, bell(rnd) * .012, Math.sin(a) * r], i * 3); sparkSeed[i] = rnd();
    }
    const sparkShape = new THREE.BufferGeometry(); sparkShape.setAttribute('position', new THREE.BufferAttribute(sparkAt, 3)); sparkShape.setAttribute('seed', new THREE.BufferAttribute(sparkSeed, 1));
    const sparks = add(new THREE.Points(sparkShape, new THREE.ShaderMaterial({ ...ADD, uniforms: { map: { value: map.texture }, outOf: { value: out }, spin: turn, middle: { value: middle }, unit: galaxyUnit, gain: { value: 1 }, height },
        vertexShader: `attribute float seed; uniform sampler2D map; uniform mat3 outOf; uniform mat2 spin; uniform vec3 middle; uniform float unit, gain, height; varying vec3 vColor; ${STARLIGHT}
            void main(){ vec4 k=texture2D(map,position.xz/2.32+.5); vec2 e=position.xz*spin; vec4 v=viewMatrix*vec4(middle+outOf*vec3(e.x,position.y,e.y)*unit,1.);
              float rare=pow(seed,14.), light=(min(k.y,1.6)*(.25+2.2*rare)+min(k.x,.5)*.10*(.4+rare))*exp(-k.w*1.6*step(position.y,.004));
              vColor=mix(YOUNG*1.1+.15,mix(OLD,BORN,step(.4,k.z)),step(.62,fract(seed*37.7)))*light*gain*smoothstep(.02,.2,-v.z/unit);
              gl_PointSize=height*(.0021+.0022*rare); gl_Position=light<.02||v.z>-.05?vec4(0.,0.,-9.,1.):projectionMatrix*v; }`, fragmentShader: DOT_F })));

    // --- Every other galaxy, each a disc with its own tilt
    const OTHERS = 5200, RANGE = [7, 3400], place = new Float32Array(OTHERS * 4), axis = new Float32Array(OTHERS * 4), kind = new Float32Array(OTHERS * 4);
    const clusters = Array.from({ length: 260 }, () => { direction(rnd, v); const r = RANGE[0] * Math.exp(Math.log(RANGE[1] / RANGE[0]) * rnd() ** .5); return [v[0] * r, v[1] * r, v[2] * r, r]; });
    for (let i = 0; i < OTHERS; i++) {
        const c = clusters[rnd() * clusters.length | 0], loose = .16 + rnd() * .5; direction(rnd, v);
        const x = c[0] + v[0] * c[3] * loose, y = c[1] + v[1] * c[3] * loose, z = c[2] + v[2] * c[3] * loose, r = Math.hypot(x, y, z), push = Math.max(1, RANGE[0] * 1.3 / r);
        place.set([x * push, y * push, z * push, (.22 + rnd() ** 3 * .75) ], i * 4);
        direction(rnd, v); axis.set([v[0], v[1], v[2], rnd() * TAU], i * 4);
        const tile = 1 + Math.min(14, rnd() * 15 | 0), warm = rnd(); kind.set([tile, warm, .5 + rnd() * .9, rnd()], i * 4);
    }
    place.set([0, 0, 0, 1], 0); { const n = new THREE.Vector3(0, 1, 0).applyQuaternion(lean); axis.set([n.x, n.y, n.z, 0], 0); kind.set([0, .5, 1, .5], 0); }   // ours, once it is small
    const otherShape = new THREE.InstancedBufferGeometry(); otherShape.setAttribute('position', new THREE.Float32BufferAttribute(QUAD, 3)); otherShape.instanceCount = OTHERS;
    otherShape.setAttribute('place', new THREE.InstancedBufferAttribute(place, 4)); otherShape.setAttribute('axis', new THREE.InstancedBufferAttribute(axis, 4)); otherShape.setAttribute('kind', new THREE.InstancedBufferAttribute(kind, 4));
    const others = add(new THREE.Mesh(otherShape, new THREE.ShaderMaterial({ ...ADD, uniforms: { sheet: { value: sheet.texture }, unit: galaxyUnit, gain: { value: 1 }, ours: { value: 0 }, height, into: { value: into }, middle: { value: middle }, shown: { value: 0 } },
        vertexShader: `attribute vec4 place, axis, kind; uniform float unit, gain, ours, height, shown; uniform mat3 into; uniform vec3 middle; varying vec2 p; varying vec3 vTilt; varying vec4 vKind; varying float vLight;
            void main(){ vec4 v=viewMatrix*vec4(place.xyz*unit,1.); float away=max(-v.z,.001), real=place.w*unit, least=2.2*away/(projectionMatrix[1][1]*height*.5), r=max(real,least);
              vec3 n=normalize(mat3(viewMatrix)*axis.xyz), to=normalize(-v.xyz); vec3 e=normalize(cross(vec3(0.,1.,0.),to)), u=cross(to,e);
              vTilt=vec3(dot(n,e),dot(n,u),dot(n,to)); p=position.xy*1.16; vKind=vec4(kind.x,kind.y,axis.w,kind.w);
              float seen=length(place.xyz)*unit/${DISTANCE.toFixed(1)}; bool mine=place.w>.999&&length(place.xyz)<.01;
              vLight=kind.z*gain*min(1.,real*real/(least*least)+.05)*(mine?ours:smoothstep(.03,.2,seen)*smoothstep(.06,.4,away/${DISTANCE.toFixed(1)}));
              if(shown>0.&&!mine){ vec3 o=into*(cameraPosition-middle)/unit, d=into*(place.xyz*unit-cameraPosition)/unit; float k=-o.y/(abs(d.y)<1e-4?1e-4:d.y); if(k>0.&&k<1.) vLight*=mix(1.,smoothstep(.55,1.05,length(o.xz+d.xz*k)),shown); }   // ours hides what is behind it
              gl_Position=v.z>-.05||vLight<.001?vec4(0.,0.,-9.,1.):projectionMatrix*vec4(v.xyz+(e*position.x+u*position.y)*r*1.16,1.); }`,
        fragmentShader: `uniform sampler2D sheet; varying vec2 p; varying vec3 vTilt; varying vec4 vKind; varying float vLight; ${STARLIGHT}
            void main(){ float l=dot(p,p); float flatness=length(vTilt.xy); vec2 minor=flatness>1e-3?vTilt.xy/flatness:vec2(0.,1.), major=vec2(minor.y,-minor.x);
              float c=max(abs(vTilt.z),.11), a=dot(p,major), b=dot(p,minor)/(vKind.x>13.5?mix(1.,c,.4):c)*(vTilt.z<0.?-1.:1.);   // round galaxies are round from every side
              vec2 q=vec2(a,b), s=vec2(sin(vKind.z),cos(vKind.z)); q=vec2(q.x*s.y-q.y*s.x,q.x*s.x+q.y*s.y);
              vec2 at=clamp(q/2.32+.5,.004,.996), tile=vec2(mod(vKind.x,${TILES}.),floor(vKind.x/${TILES}.+.001));
              vec2 dx=dFdx(q)/2.32/${TILES}., dy=dFdy(q)/2.32/${TILES}.; vec3 light=textureGrad(sheet,(tile+at)/${TILES}.,dx,dy).rgb*step(max(abs(q.x),abs(q.y)),1.16);
              light*=mix(1.,.55,smoothstep(.3,.12,c));                                                                                   // edge on, the dust hides half of it
              light+=OLD*.55*exp(-length(vec2(a,dot(p,minor)*1.25))/.075)*step(vKind.x,13.5);                                            // the bulge stands out of the disc
              vec3 tone=mix(vec3(.80,.92,1.18),vec3(1.2,.92,.68),vKind.y);
              gl_FragColor=vec4(light*tone*vLight*smoothstep(1.34,.9,l),1.); }` })));

    // --- The web, and the hand
    const poseData = new Float32Array(FRAMES * 12 * LAGS), pose = new THREE.DataTexture(poseData, FRAMES * 3, LAGS, THREE.RGBAFormat, THREE.FloatType); pose.needsUpdate = true;
    const handUnit = { value: 1 }, grasp = { value: 0 };
    const cloud = add(new THREE.Points(groundwork.finish(), new THREE.ShaderMaterial({ ...ADD, uniforms: { pose: { value: pose }, unit: handUnit, time: clock, height, web: { value: 0 }, hand: { value: 0 }, amber: { value: 0 }, grasp, shimmer: { value: 0 } }, vertexShader: CLOUD_V, fragmentShader: DOT_F })));
    const flesh = add(new THREE.Mesh(buildFlesh(), new THREE.ShaderMaterial({ colorWrite: false, side: THREE.DoubleSide, uniforms: { pose: { value: pose }, unit: handUnit }, vertexShader: `attribute float bone; uniform float unit; ${POSE} void main(){ gl_Position=projectionMatrix*viewMatrix*vec4(carried(vec4(position,1.),int(bone+.5),0)*unit,1.); }`, fragmentShader: 'void main(){ gl_FragColor=vec4(0.); }' })));
    flesh.renderOrder = -10;

    // What everything falls into
    const point = add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ ...ADD, depthTest: false, uniforms: { radius: { value: .1 }, gain: { value: 0 }, aspect: { value: 1 } },
        vertexShader: 'uniform float aspect; varying vec2 p; void main(){ p=position.xy*vec2(aspect,1.); gl_Position=vec4(position.xy,0.,1.); }',
        fragmentShader: `uniform float radius, gain; varying vec2 p; void main(){ float r=length(p)/radius; gl_FragColor=vec4(gain*(vec3(14.,11.5,8.5)*exp(-r*r*1.4)+vec3(1.1,.55,.2)*exp(-r*.55)+vec3(.16,.08,.03)/(1.+r*r*.12)*exp(-r*.12)),1.); }` })));

    // The last few poses, so that some grains can arrive late
    const past = Array.from({ length: MEMORY }, () => new Float32Array(FRAMES * 12)), when = new Float64Array(MEMORY).fill(-1);
    let latest = 0, last = -1;
    function remember(t, hand, x, y, landing) {
        const fresh = t <= last || t - last > .25;   // the film jumped: there is no past
        latest = (latest + 1) % MEMORY; last = t; when[latest] = t;
        let top = -9, low = 9; for (let i = 1; i < 63; i += 3) { top = Math.max(top, hand.points[i]); low = Math.min(low, hand.points[i]); }
        carry(hand.points, x, y + (HIGHER - clamp((top + low) / 2, -.6, .6)) * landing, past[latest]);   // open or closed, it sits in the middle of the picture
        const size = FRAMES * 12;
        for (let k = 0; k < LAGS; k++) {
            let i = latest, j = latest; const want = t - k * LAG;
            if (!fresh) for (let n = 1; n < MEMORY && when[i] > want; n++) { const older = (latest - n + MEMORY) % MEMORY; if (when[older] < 0 || when[older] > when[i]) break; j = i; i = older; }
            const a = past[i], b = past[j], f = i === j ? 0 : clamp((want - when[i]) / (when[j] - when[i]));
            for (let n = 0; n < size; n++) poseData[k * size + n] = a[n] + (b[n] - a[n]) * f;
        }
        if (fresh) { when.fill(-1); when[latest] = t; }
        pose.needsUpdate = true;
    }

    const scaleOf = (layer, t) => DISTANCE * Math.exp(layer - ZOOM(t)), spun = new THREE.Vector3(), eye = new THREE.Vector3(), worldAt = new THREE.Vector3();
    return {
        scene, camera, painting,
        enter() { last = -1; },
        update(t, dt, ctx) {
            painting.finish();
            const { look, hand, steer } = ctx, g = ctx.grasp, rate = (ZOOM(t + .02) - ZOOM(t)) / .02;
            renderer.getDrawingBufferSize(buffer); height.value = buffer.y; clock.value = t;

            // The camera
            const yaw = YAW(t) - steer.x * PARALLAX, pitch = PITCH(t) - steer.y * PARALLAX * .7;
            camera.position.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)).multiplyScalar(DISTANCE);
            camera.up.set(0, 1, 0); camera.lookAt(0, 0, 0); camera.rotateZ(ROLL(t));
            camera.fov = 2 * THREE.MathUtils.radToDeg(Math.atan(Math.tan(THREE.MathUtils.degToRad(FOV / 2)) * Math.max(1, mix(NARROWEST, NARROWEST_HAND, smooth(CUE.web, CUE.live, t)) / camera.aspect)));
            camera.updateProjectionMatrix(); camera.updateMatrixWorld();

            // The Sun
            const unit = scaleOf(0, t), glare = 1 - smooth(CUE.stars, mix(CUE.stars, CUE.galaxy, .35), t);
            sun.visible = glare > 0;
            sun.material.uniforms.radius.value = Math.max(unit, .018); sun.material.uniforms.reach.value = Math.max(unit, .018) * 16; sun.material.uniforms.gain.value = glare;
            look.flash.set(8, 8, 8, 1 - smooth(CUE.sun * .1, CUE.sun * .8, t));
            look.bloom = mix(.16, look.bloom, smooth(CUE.planets, CUE.stars, t));   // the Sun is so big here that its glow would fog the picture
            look.flare.set(.5, .5, 1.1 * bump(CUE.sun * .4, CUE.sun, CUE.planets, CUE.stars, t));

            // The planets
            const there = 1 - smooth(CUE.stars, CUE.stars + .5, t); system.visible = there > 0 && t > CUE.sun * .3;
            if (system.visible) {
                system.scale.setScalar(unit); system.updateMatrixWorld(true); orbits.material.uniforms.gain.value = .5 * there * smooth(CUE.sun * .5, CUE.planets, t);
                for (const w of worlds) {
                    const u = w.uniforms; w.group.getWorldPosition(worldAt); u.center.value.copy(worldAt); u.ringN.value.set(0, 1, 0).applyQuaternion(w.group.quaternion);
                    u.R.value = w.size * unit; u.ringIn.value = w.size * unit * 1.4; u.ringOut.value = w.size * unit * 2.5;
                }
            }

            // The stars. Their streaks are the way they have come in the last 1/40 s
            const G = galaxyUnit.value = scaleOf(GALAXY, t), leave = smoother(mix(CUE.stars, CUE.galaxy, .8), mix(CUE.galaxy, CUE.galaxies, .42), t);
            stars.visible = t < CUE.galaxy + 1.4;
            const S = stars.material.uniforms; S.unit.value = G; S.before.value = scaleOf(GALAXY, t - .025); S.aspect.value = camera.aspect; S.gain.value = smooth(CUE.sun * .4, CUE.planets, t) * (1 - smooth(CUE.galaxy, CUE.galaxy + 1.4, t));

            // Our galaxy. The middle of the picture slides from the Sun to the heart of it as it comes into view
            const a = .045 * (t - CUE.galaxy), c = Math.cos(a), s = Math.sin(a); turn.value[0] = turn.value[3] = c; turn.value[1] = -s; turn.value[2] = s;
            spun.set(sunSpot.x * c + sunSpot.z * s, sunSpot.y, -sunSpot.x * s + sunSpot.z * c).applyMatrix3(out);
            middle.copy(spun).multiplyScalar(-G * (1 - leave)).addScaledVector(spun.set(0, 1, 0).applyQuaternion(camera.quaternion), .42 * bump(CUE.galaxy, CUE.galaxy + 1, mix(CUE.galaxy, CUE.galaxies, .7), CUE.galaxies, t));   // held a little high, clear of the words
            const small = smooth(GALAXY + 2.3, GALAXY + 2.9, ZOOM(t)), shown = smooth(CUE.stars - .1, CUE.galaxy - .4, t) * (1 - small);
            galaxy.mesh.visible = shown > 0; galaxy.uniforms.gain.value = shown; if (shown > 0) galaxy.draw(camera);
            sparks.visible = shown > 0; sparks.material.uniforms.gain.value = .8 * shown * smooth(CUE.galaxy - .6, CUE.galaxy + .4, t);

            // The others
            const O = others.material.uniforms; others.visible = t > CUE.galaxy - .5 && t < CUE.hand;
            O.gain.value = mix(.5, 1.5, smooth(mix(CUE.galaxy, CUE.galaxies, .8), CUE.galaxies + .3, t)) * smooth(CUE.galaxy, CUE.galaxy + 1, t) * (1 - smooth(CUE.web, CUE.hand - .4, t)); O.ours.value = small; O.shown.value = shown;

            // The web, then the hand
            handUnit.value = scaleOf(HAND, t);
            const landing = smoother(CUE.hand - .9, CUE.live - .1, t), C = cloud.material.uniforms;
            remember(t, hand, hand.x * .42 * landing, hand.y * .14 * landing, landing);
            C.web.value = .12 * smooth(CUE.galaxies - .6, CUE.galaxies, t) + .88 * smooth(CUE.galaxies + .2, CUE.web, t) - .6 * smooth(CUE.hand - .85, CUE.hand - .4, t);   // it steps back as the hand's own threads take over
            C.hand.value = smooth(CUE.web + .2, CUE.hand - .6, t); C.amber.value = smooth(CUE.hand - .2, CUE.live, t); C.shimmer.value = smooth(CUE.hand, CUE.live, t); grasp.value = g;
            cloud.visible = C.web.value > 0 && g < 1; flesh.visible = t > CUE.hand - 1 && g < .25;

            // Closing
            const P = point.material.uniforms; point.visible = g > 0; P.aspect.value = camera.aspect;
            P.radius.value = mix(.008, .05, smoother(.3, .92, g)) * mix(1, .3, smooth(.9, 1, g)); P.gain.value = smooth(.1, .6, g);
            look.pinch.set(.5, .5, .14 * bump(.05, .7, .8, 1, g));
            if (g > 0) look.flare.set(.5, .5, 1.1 * smooth(.45, .95, g));
            look.warp = .14 * smooth(1.8, 4.5, rate) + .3 * bump(.3, .75, .85, 1, g);
            look.shake = .35 * bump(.2, .75, .88, 1, g);
        },
        leave() {},
    };
}
