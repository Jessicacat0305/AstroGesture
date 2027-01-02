// marks.js — what your finger draws on the ground stays there. This is the picture that remembers it.
// It is wrapped round your feet: across it once round you, with straight ahead in the middle, and up it how far away, each step longer than the last, so that a line
// looks equally wide wherever you draw it. Heights are kept as a share of the distance, for the same reason.
//   const marks = makeMarks({ dig, settle, life, pens });  marks.line(a, b, c, from, to, pen, width)  marks.update(dt)  and in the shader of the ground MARKS, with marks.uniforms
// In each dot: x how far the ground is raised (or dug out, below 0), y how freshly it was turned over, z how far it has been swept clean, w free for the place itself.
import * as THREE from 'three';
import { renderer } from '../scene.js';
import { clamp } from '../helpers.js';
import { NOISE, TAU } from './detail.js';
import { brush, dab, listed, mixPaint, picture } from './bake.js';

export const REACH = [1.7, 1.7 * Math.exp(Math.PI)];   // metres: nearer than this is under your feet, and further than that too flat to draw on
const WIDE = Math.min(renderer.capabilities.maxTextureSize, 16384) >= 16384 && !matchMedia('(pointer: coarse)').matches ? 4096 : 2048, HIGH = WIDE / 2, COPY = WIDE / 8, STRIPS = 32;
const LINE = .0165, CELLS = [128, 64], KEEP = 12;   // half the width of a line, in radians. The cells know where there is anything at all. KEEP: times its `life` that a mark is looked after

const SIZES = 'const float DUG=.0088, HEAPED=.0046;';   // the deepest hole and the highest heap
export const MARKS = `${SIZES}
uniform sampler2D marks, drawn;
const float REACH=${REACH[0].toFixed(2)};
vec2 markAt(vec2 p){ return vec2(atan(p.x,-p.y)/6.28318531+.5,log(max(length(p),.01)/REACH)/3.14159265); }
// Evenly smooth between the dots. The card's own way would show facets
vec4 marked(vec2 uv){ vec2 size=vec2(textureSize(marks,0)), at=uv*size-.5, f=fract(at), o=1.-f, i=at-f+.5, a=o*o*o/6., d=f*f*f/6., b=(4.-6.*f*f+3.*f*f*f)/6., c=1.-a-b-d, l=a+b, r=c+d, p=(i-1.+b/l)/size, q=(i+1.+d/r)/size;
  return (texture2D(marks,p)*l.x+texture2D(marks,vec2(q.x,p.y))*r.x)*l.y+(texture2D(marks,vec2(p.x,q.y))*l.x+texture2D(marks,q)*r.x)*r.y; }
`;

// What a stroke does to loose, dry sand: a furrow with its sides as steep as sand will lie, and what came out of it heaped up along both edges.
// q: how far from the middle of the stroke, in half-widths. t: how far along it. deep: 0 to 1. at: where, in radians
const SAND = `
vec4 dig(vec4 m,float q,float t,float deep,vec2 at){
  float crumb=noise2(at*97.), lump=noise2(at*29.+3.)*.62+noise2(at*61.+8.)*.38, edge=q*(.92+.16*lump);
  float hole=-DUG*deep*(1.-smoothstep(.08,1.06,edge)), heap=HEAPED*deep*smoothstep(.80,1.20,edge)*(1.-smoothstep(1.22,2.3,edge))*(.52+.72*lump);
  m.x=mix(min(m.x,hole),m.x+max(0.,heap-max(m.x,0.))*smoothstep(-.003,0.,m.x)*step(1e-4,t),smoothstep(.84,1.02,edge));   // a furrow stays open, behind it (t = 0) and where it turns back beside itself
  m.y=max(m.y,(1.-smoothstep(1.62,1.94,edge+(crumb-.5)*.6))*mix(.35,1.,deep));
  return m; }`;
// And what the wind makes of it: the edges slump first, then it fills in. around: the same dot and its neighbours, averaged
const WIND = `
vec4 settle(vec4 m,vec4 around,float dt){ m.x=mix(m.x,around.x,1.-exp(-dt*.30))*exp(-dt/life); m.y*=exp(-dt/(life*.55)); m.z*=exp(-dt/(life*1.6)); return m; }`;

// The distance to a smooth curve from a to c that leans towards b, and how far along it that is
const CURVE = `
vec2 curve(vec2 p,vec2 a,vec2 b,vec2 c){ vec2 u=b-a, v=a-2.*b+c, w=u*2., d=a-p; float vv=dot(v,v);
  if(vv<1e-9){ float t=clamp(dot(p-a,c-a)/max(dot(c-a,c-a),1e-9),0.,1.); return vec2(length(p-mix(a,c,t)),t); }
  float k=1./vv, kx=k*dot(u,v), ky=k*(2.*dot(u,u)+dot(d,v))/3., kz=k*dot(d,u), P=ky-kx*kx, Q=kx*(2.*kx*kx-3.*ky)+kz, h=Q*Q+4.*P*P*P; vec2 best;
  if(h>=0.){ h=sqrt(h); vec2 x=(vec2(h,-h)-Q)/2., s=sign(x)*pow(abs(x),vec2(1./3.)); float t=clamp(s.x+s.y-kx,0.,1.); vec2 e=d+(w+v*t)*t; best=vec2(dot(e,e),t); }
  else { float z=sqrt(-P), n=acos(clamp(Q/(P*z*2.),-1.,1.))/3., m=cos(n), o=sin(n)*1.732050808; vec2 t=clamp(vec2(m+m,-o-m)*z-kx,0.,1.), e=d+(w+v*t.x)*t.x, f=d+(w+v*t.y)*t.y; float i=dot(e,e), j=dot(f,f); best=i<j?vec2(i,t.x):vec2(j,t.y); }
  return vec2(sqrt(best.x),best.y); }`;

// bend: GLSL with a `vec2 bend(vec2 at)`, how far a stroke is pushed aside at a spot, for lines that aren't smooth. settle: null where nothing ever moves. pens: more things than a finger that leave their mark, each a name and its own `dig`. looks: what else `dig` and `settle` need to know here, as uniforms
export function makeMarks({ dig = SAND, settle = WIND, life = 45, pens = {}, looks = {}, bend = '' } = {}) {
    const map = picture(WIDE, HIGH), before = copyOf(COPY, COPY), row = copyOf(WIDE, HIGH / STRIPS + 2), cells = new Uint8Array(CELLS[0] * CELLS[1]), lives = new Float32Array(cells.length);
    const drawn = listed(new THREE.DataTexture(cells, ...CELLS, THREE.RedFormat)); drawn.magFilter = drawn.minFilter = THREE.LinearFilter; drawn.wrapS = THREE.RepeatWrapping; drawn.unpackAlignment = 1; drawn.needsUpdate = true;
    const head = `precision highp sampler2D; ${SIZES} uniform sampler2D before; uniform vec2 from; uniform float life, dt;${NOISE}`;
    const penFor = dig => brush(`${head} uniform vec2 a,b,c,deep; uniform float turn,wide;${CURVE}${bend}${dig}
        void main(){ vec4 m=texelFetch(before,ivec2(gl_FragCoord.xy-from),0); vec2 at=vec2(gl_FragCoord.xy*${(TAU / WIDE).toFixed(9)}+vec2(turn,0.)), q=curve(at${bend && '+bend(at)'},a,b,c); gl_FragColor=dig(m,q.x/wide,q.y,mix(deep.x,deep.y,q.y)*smoothstep(0.,.06,at.y),at); }`,
    { before: { value: before }, from: { value: new THREE.Vector2() }, a: { value: new THREE.Vector2() }, b: { value: new THREE.Vector2() }, c: { value: new THREE.Vector2() }, deep: { value: new THREE.Vector2() }, turn: { value: 0 }, wide: { value: LINE }, life: { value: life }, dt: { value: 0 }, ...looks });
    const pen = penFor(dig), others = Object.fromEntries(Object.entries(pens).map(([name, dig]) => [name, penFor(dig)]));
    const rest = brush(`${head}${settle ?? WIND}
        vec4 dot_(ivec2 p){ ivec2 s=textureSize(before,0); return texelFetch(before,ivec2((p.x+s.x)%s.x,clamp(p.y,0,s.y-1)),0); }
        void main(){ ivec2 p=ivec2(gl_FragCoord.xy-from); vec4 m=dot_(p); gl_FragColor=settle(m,(dot_(p+ivec2(1,0))+dot_(p-ivec2(1,0))+dot_(p+ivec2(0,1))+dot_(p-ivec2(0,1))+2.*m)/6.,dt); }`,
    { before: { value: row }, from: { value: new THREE.Vector2() }, life: { value: life }, dt: { value: 0 }, ...looks });
    const waited = new Float32Array(STRIPS), corner = new THREE.Vector2(); let strip = 0, changed = false, age = 0;

    // Draws inside so much of the picture (in dots), and again on the other side where that runs out behind you
    function within(x0, y0, x1, y1, material) {
        y0 = Math.max(0, Math.floor(y0)); y1 = Math.min(HIGH, Math.ceil(y1)); if (y1 <= y0) return;
        for (const turn of [-1, 0, 1]) {
            const left = Math.max(0, Math.floor(x0 - turn * WIDE)), right = Math.min(WIDE, Math.ceil(x1 - turn * WIDE)); if (right <= left) continue;
            const was = renderer.getRenderTarget(); renderer.setRenderTarget(map); renderer.copyFramebufferToTexture(corner.set(left, y0), before); renderer.setRenderTarget(was);
            material.uniforms.from.value.set(left, y0); material.uniforms.turn.value = turn * TAU;
            map.scissorTest = true; map.scissor.set(left, y0, right - left, y1 - y0); dab(map, material); map.scissorTest = false;
        }
    }
    function wake(a, room) {
        const [w, h] = CELLS, each = TAU / w, n = Math.ceil(room / each), x = Math.floor(a.x / each), y = Math.floor(a.y / each);
        for (let j = Math.max(0, y - n); j <= Math.min(h - 1, y + n); j++) for (let i = x - n; i <= x + n; i++) { const k = j * w + (i % w + w) % w; lives[k] = life * KEEP; if (cells[k] !== 255) { cells[k] = 255; changed = true; } }
    }
    const tip = new THREE.Vector2();
    return {
        uniforms: { marks: { value: map.texture }, drawn: { value: drawn } }, pens: others,
        // A curve from a to c that leans towards b, each so many radians round (from behind you) and up the picture. deep: how deep at either end, 0 to 1
        line(a, b, c, from, to, material = pen, wide = LINE) {
            const u = material.uniforms, room = wide * 3 + (bend && .022), dot = WIDE / TAU, x0 = Math.min(a.x, b.x, c.x) - room, x1 = Math.max(a.x, b.x, c.x) + room, y0 = Math.min(a.y, b.y, c.y) - room, y1 = Math.max(a.y, b.y, c.y) + room;
            if (Math.max(x1 - x0, y1 - y0) * dot > COPY - 2) {   // too big for one go: two halves, each a curve of its own
                if (Math.max(a.distanceTo(c), a.distanceTo(b)) < .02) return;
                const p = a.clone().lerp(b, .5), q = b.clone().lerp(c, .5), m = p.clone().lerp(q, .5), half = (from + to) / 2; this.line(a, p, m, from, half, material, wide); this.line(m, q, c, half, to, material, wide); return;
            }
            u.a.value.copy(a); u.b.value.copy(b); u.c.value.copy(c); u.deep.value.set(from, to); u.wide.value = wide;
            within(x0 * dot, y0 * dot, x1 * dot, y1 * dot, material);
            for (let t = 0; t <= 1.001; t += 1 / 8) wake(tip.copy(a).multiplyScalar((1 - t) ** 2).addScaledVector(b, 2 * t * (1 - t)).addScaledVector(c, t * t), wide * 2.5 + .06);
        },
        // The wind goes over a strip of it each frame. gust: how many times quicker than in a calm
        update(dt, gust = 1) {
            if (!settle) { if (changed) { drawn.needsUpdate = true; changed = false; } return; }
            for (let i = 0; i < STRIPS; i++) waited[i] += dt * gust; age += dt * gust;
            const high = HIGH / STRIPS, y = strip * high, some = CELLS[0] * CELLS[1] / STRIPS; let any = false;
            for (let k = strip * some; k < (strip + 1) * some && !any; k++) any = lives[k] > 0;
            if (any) {
                const was = renderer.getRenderTarget(); renderer.setRenderTarget(map); renderer.copyFramebufferToTexture(corner.set(0, y - 1), row); renderer.setRenderTarget(was);
                rest.uniforms.from.value.set(0, y - 1); rest.uniforms.dt.value = waited[strip]; map.scissorTest = true; map.scissor.set(0, y, WIDE, high); dab(map, rest); map.scissorTest = false;
            }
            waited[strip] = 0; strip = (strip + 1) % STRIPS;
            if (age > .25) { for (let k = 0; k < lives.length; k++) if (lives[k] > 0) { lives[k] -= age; const v = clamp(lives[k] / life) * 255 | 0; if (v !== cells[k]) { cells[k] = v; changed = true; } } age = 0; }
            if (changed) { drawn.needsUpdate = true; changed = false; }
        },
        clear() { const was = renderer.getRenderTarget(), alpha = renderer.getClearAlpha(); renderer.setRenderTarget(map); renderer.setClearAlpha(0); renderer.clear(); renderer.setClearAlpha(alpha); renderer.setRenderTarget(was); lives.fill(0); cells.fill(0); drawn.needsUpdate = true; },
        ready: () => mixPaint([pen, rest, ...Object.values(others)].map(b => [b, map])),
        warm() { for (const b of [pen, rest, ...Object.values(others)]) { map.scissorTest = true; map.scissor.set(0, 0, 1, 1); dab(map, b); map.scissorTest = false; } this.clear(); },   // the card's first use of each takes a moment
    };
}
function copyOf(width, height) { const t = listed(new THREE.FramebufferTexture(width, height)); t.type = THREE.HalfFloatType; return t; }
