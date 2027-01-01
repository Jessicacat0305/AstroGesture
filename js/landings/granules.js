// granules.js — the boiling skin of the Sun, worked out on the graphics card: hot gas wells up in bright cells, spreads, and sinks again at their dark edges.
//
// It is the Kuramoto–Sivashinsky equation, which draws the very same picture: domes that swell until their middle gives way and they split, while
// others are squeezed out between them, for ever, and never twice the same. The square joins on to itself, so it can lie side by side.

import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { camera, renderer } from '../scene.js';
import { clamp } from '../helpers.js';

const SIDE = 512, FINE = 1024;   // the sums are done on a square of this many points, and then drawn out to this many
const STEP = .014, PACE = 1.7;   // how far one round takes it, and how far it gets in a second. A cell lives for about ten
const MOST = 8, BEGIN = 1600;    // rounds in one frame at the most, and before anybody sees it

// Asks for the shaders of all these at once, without waiting for them: a browser that has never been here builds them side by side
export function together(things) {
    const sheet = new THREE.Group(), old = renderer.getRenderTarget(); sheet.children.push(...things);
    renderer.setRenderTarget(ANY); const ready = renderer.compileAsync(sheet, camera); renderer.setRenderTarget(old); return ready;
}
const ANY = new THREE.WebGLRenderTarget(1, 1);   // a shader that draws into a picture is not the same as one that draws on the screen

const FLAT = 'void main(){ gl_Position=vec4(position.xy,0.,1.); }';
// The height h changes by -∇²h (which makes domes grow) -∇⁴h (which keeps them round) +½|∇h|² (which pushes them apart, until they meet in sharp lanes)
const BOIL = `precision highp float; uniform highp sampler2D was; uniform float seed; out vec4 o;
float at(int x,int y){ return texelFetch(was,(ivec2(gl_FragCoord.xy)+ivec2(x,y))&${SIDE - 1},0).r; }
float chance(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
void main(){ if(seed>0.){ o=vec4(chance(gl_FragCoord.xy)*3.+10.,0.,0.,1.); return; }
  float h=at(0,0), a=at(1,0), b=at(-1,0), c=at(0,1), d=at(0,-1), e=at(1,1)+at(-1,1)+at(1,-1)+at(-1,-1), f=at(2,0)+at(-2,0)+at(0,2)+at(0,-2), g=at(2,1)+at(2,-1)+at(-2,1)+at(-2,-1)+at(1,2)+at(-1,2)+at(1,-2)+at(-1,-2), i=at(2,2)+at(-2,2)+at(2,-2)+at(-2,-2);
  const float S=1./(.7*.7); float s=a+b+c+d, l=(4.*s+e-20.*h)*S/6., l2=(468.*h-144.*s-8.*e+18.*f+8.*g+i)*S*S/36.; vec2 v=vec2(a-b,c-d)*.5/.7;
  h+=${STEP}*(-l-l2+.5*min(dot(v,v),80.)-.1*h); o=abs(h)<200.?vec4(h,l,0.,1.):vec4(10.,0.,0.,1.); }`;
// Drawn out larger, and smooth enough to ask how it slopes. In r the height, with flat tops and steep sides; in g and b how it slopes; in a how much of a lane it is: below 0 on the tops, and up to 3 in the lanes
const DRAW = `precision highp float; uniform highp sampler2D was; uniform sampler2D dust; out vec4 o;
void main(){ vec2 at=gl_FragCoord.xy/${FINE}., p=(at+(texture(dust,at).rg-.5)*.024+(texture(dust,at*3.).gr-.5)*.007)*${SIDE}.-.5,   // bent a little, or they would all be as round as pebbles
  f=fract(p); ivec2 k=ivec2(floor(p));
  vec4 X=vec4(1.,f.x,f.x*f.x,f.x*f.x*f.x), Y=vec4(1.,f.y,f.y*f.y,f.y*f.y*f.y), dX=vec4(0.,1.,2.*f.x,3.*f.x*f.x), dY=vec4(0.,1.,2.*f.y,3.*f.y*f.y);
  const mat4 M=mat4(1.,-3.,3.,-1.,4.,0.,-6.,3.,1.,3.,3.,-3.,0.,0.,0.,1.)/6.;   // columns: what each of the four neighbours weighs, as a cubic
  vec4 x=X*M, y=Y*M, dx=dX*M, dy=dY*M; vec2 h=vec2(0.), hx=vec2(0.), hy=vec2(0.);
  for(int j=0;j<4;j++){ vec2 a=vec2(0.), b=vec2(0.); for(int i=0;i<4;i++){ vec2 v=texelFetch(was,(k+ivec2(i-1,j-1))&${SIDE - 1},0).rg; a+=v*x[i]; b+=v*dx[i]; } h+=a*y[j]; hx+=b*y[j]; hy+=a*dy[j]; }
  float deep=exp(-max(h.g-.3,0.)*.8), steep=h.g>.3?.8*deep:0.;   // a lane drops away quickly and then levels out
  o=vec4((h.r-12.)*.30+deep*4.2, hx.r*.30-hx.g*steep*4.2, hy.r*.30-hy.g*steep*4.2, h.g); }`;

export function createGranules(dust) {
    const shader = (fragmentShader, uniforms) => new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: FLAT, fragmentShader, uniforms, depthTest: false, depthWrite: false });
    const was = { value: null }, boil = shader(BOIL, { was, seed: { value: 1 } }), draw = shader(DRAW, { was, dust }), quad = new FullScreenQuad(boil);
    const point = { type: THREE.FloatType, format: THREE.RGFormat, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: false };
    let [now, next] = [0, 1].map(() => new THREE.WebGLRenderTarget(SIDE, SIDE, point)), owed = 0;
    const relief = new THREE.WebGLRenderTarget(FINE, FINE, { type: THREE.HalfFloatType, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, minFilter: THREE.LinearMipmapLinearFilter, generateMipmaps: true, anisotropy: 16, depthBuffer: false });
    const paint = (material, target) => { quad.material = material; renderer.setRenderTarget(target); quad.render(renderer); };
    const round = n => { for (let i = 0; i < n; i++) { was.value = now.texture; paint(boil, next); [now, next] = [next, now]; boil.uniforms.seed.value = 0; } };
    const show = () => { was.value = now.texture; paint(draw, relief); };
    return {
        texture: relief.texture, ready: together([boil, draw].map(m => new THREE.Mesh(new THREE.PlaneGeometry(2, 2), m))),
        // Lets it boil for a while, so that it is in full swing when somebody comes
        *begin() {
            yield this.ready;
            for (let i = 0; i < BEGIN; i += 40) { const old = renderer.getRenderTarget(); round(40); renderer.setRenderTarget(old); yield Promise.resolve(); }
            const old = renderer.getRenderTarget(); show(); renderer.setRenderTarget(old);
        },
        update(dt) {
            owed = clamp(owed + dt * PACE / STEP, 0, MOST); const n = Math.floor(owed); if (!n) return; owed -= n;
            const old = renderer.getRenderTarget(); round(n); show(); renderer.setRenderTarget(old);
        },
    };
}
