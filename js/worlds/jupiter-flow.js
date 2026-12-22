// jupiter-flow.js — the winds of Jupiter: a fluid that carries its clouds, and that your hand stirs.
//
// It never moves the picture itself, which would smear it. For every place on the globe it keeps where the cloud that is
// there now came from, and carries that along with the wind. Left alone the threads would be drawn out for ever, so there are two
// such maps: each starts afresh every LIFE seconds, while the other one is the one you see.
// Beside them it carries dyes: white cloud welling up where you stir, the red of your storm, and soot.

import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { renderer } from '../scene.js';
import { damp, reducedMotion } from '../helpers.js';
import { touching, WAKES } from './kit.js';
import { NOISE } from '../shaders.js';

const WIND = [512, 256], MAP = [1024, 512], LIFE = 22;
export const SPOT = { lon: 2.285, lat: -.349, wide: .172, high: .108 };   // the Great Red Spot in the picture: radians
const RAD = Math.PI / 180, STILL = .3;   // hold for this many seconds and a storm begins

// The winds as spacecraft measured them: latitude, how wide the stream is (degrees) and its speed (metres a second, east is +)
const JETS = [[-60, 4, 22], [-52, 3, 32], [-43, 2.6, 34], [-36, 2.4, 32], [-32, 2.2, -24], [-26.5, 2.4, 44], [-17.5, 2.8, -58], [-7, 3.4, 128], [0, 5, 74], [7, 3, 104], [17, 2.6, -28], [23.5, 2.2, 150], [31, 2.6, -32], [35.5, 2.2, 32], [41, 2.4, -14], [47.5, 2.6, 26], [56, 3, 18], [65, 3, 14]];
const WINDS = 2.2e-4;   // far faster than life, so you can see them
const TURN = .40;       // how fast the Spot turns at its edge, in radians a second. In life it takes six days
const bell = (x, w) => Math.exp(-x * x / (w * w));

// The part of the wind that never changes: the jets and the Spot. In b, how restless the air is
function steady() {
    const [w, h] = WIND, d = new Float32Array(w * h * 4);
    for (let y = 0; y < h; y++) {
        const lat = ((y + .5) / h - .5) * Math.PI, deg = lat / RAD, jet = JETS.reduce((s, [at, wide, speed]) => s + speed * bell(deg - at, wide), 0) * WINDS;
        // The two brown belts churn the most. The string of pearls and the poles are left in peace
        const churn = (.34 + 1.0 * bell(deg - 13, 5) + .75 * bell(deg + 13, 5.5) + .25 * bell(deg - 40, 12) + .2 * bell(deg + 48, 9)) * (1 - .75 * bell(deg + 37, 3)) * THREE.MathUtils.smoothstep(78 - Math.abs(deg), 0, 14);
        const pole = THREE.MathUtils.smoothstep(82 - Math.abs(deg), 0, 10);
        for (let x = 0; x < w; x++) {
            const lon = (x + .5) / w * Math.PI * 2, o = (y * w + x) * 4, away = Math.atan2(Math.sin(lon - SPOT.lon), Math.cos(lon - SPOT.lon));
            const a = away / SPOT.wide, b = (lat - SPOT.lat) / SPOT.high, r2 = a * a + b * b, out = 1 - Math.exp(-((r2 / 1.55) ** 3)), spin = TURN * (.45 + .75 * Math.min(r2, 1.2)) * Math.exp(-((r2 / 1.25) ** 4));
            // West of the Spot the belt breaks up into its wake
            const wake = 1.5 * bell(away + .62, .52) * bell(deg + 15.5, 4.6);
            d[o] = (jet * out - b * SPOT.wide * spin) * pole / Math.cos(lat); d[o + 1] = a * SPOT.high * spin * pole; d[o + 2] = (churn + wake) * out;
        }
    }
    const t = new THREE.DataTexture(d, w, h, THREE.RGBAFormat, THREE.FloatType); t.needsUpdate = true; return t;
}

const FLAT = 'out vec2 at; void main(){ at=position.xy*.5+.5; gl_Position=vec4(position.xy,0.,1.); }';
// How fast the air moves everywhere right now (radians of longitude and latitude a second), and where dye wells up
const BLOW = `in vec2 at; out vec4 o; uniform sampler2D still; uniform float time, calm; uniform vec4 wakeAt[${WAKES}]; uniform vec2 wakeHow[${WAKES}]; uniform vec3 finger, push; uniform float touch; uniform vec4 storm;
${NOISE}
const mat3 ASKEW=mat3(.36,.48,-.8,-.8,.6,0.,.48,.64,.6);   // the noise is laid slantwise, or its grid would show as steps along the belts
float roll(vec3 p){ return vn(ASKEW*p*11.+vec3(0.,time*.045,3.))+.26*vn(ASKEW*(p.zxy*25.)-vec3(time*.07,0.,time*.05)); }
void main(){ float lon=at.x*6.2831853, lat=(at.y-.5)*3.14159265, c=max(cos(lat),.05); vec3 p=vec3(-cos(lon)*cos(lat),sin(lat),sin(lon)*cos(lat)), e=vec3(sin(lon),0.,cos(lon)), n=cross(p,e);
  vec4 s=texelFetch(still,ivec2(gl_FragCoord.xy),0); vec2 w=s.xy*calm;
  // Eddies: the air runs round the hills and hollows of a slowly changing landscape, so it never piles up
  float h=.012; vec2 slope=vec2(roll(p+e*h)-roll(p-e*h),roll(p+n*h)-roll(p-n*h))/(2.*h); w+=vec2(-slope.y,slope.x)*vec2(1./c,1.)*s.z*.0014*calm;
  vec3 v=vec3(0.); vec2 dye=vec2(0.);
  for(int i=1;i<${WAKES};i++){ vec4 a=wakeAt[i]; vec2 k=wakeHow[i]; if(k.y<.02) continue; vec3 d=p-a.xyz; float r=dot(d,d)/(k.x*k.x);
    v-=cross(a.xyz,p)*a.w*k.y*1.35*exp(-r); dye.x+=k.y*k.y*2.6*exp(-r*9.); }
  // The storm you make by holding still
  { float k=storm.w; if(k>.004){ vec3 d=p-storm.xyz; float r=length(d)/.155, way=storm.y<0.?1.:-1., arms=.5+.5*sin(2.*atan(dot(d,n),dot(d,e)+1e-6)*way+7.*log(r+.12)-time*2.2);
    v+=cross(storm.xyz,p)*way*k*(.75+.95*exp(-r*r*4.))*exp(-r*r*r*r*.8); dye.y+=k*1.7*exp(-r*r*r*r*2.2)*mix(1.,arms,smoothstep(.1,.5,r)); dye.x+=k*.42*exp(-(r-1.10)*(r-1.10)*30.)*(.3+.7*arms); } }
  // The finger itself drags the cloud it is on, and the air streams back past it on both sides
  float speed=length(push); if(touch>.01&&speed>.01){ vec3 d=p-finger, along=push/speed, side=cross(finger,along); float x=dot(d,along), y=dot(d,side), r=.075, k=exp(-(x*x+y*y)/(r*r));
    v+=k*touch*speed*.85*(along*(1.-2.*y*y/(r*r))+side*(2.*x*y/(r*r))); dye.x+=touch*min(speed,1.5)*2.2*exp(-(y*y)/(.011*.011)-(x*x)/(.05*.05)); }
  o=vec4(w+vec2(dot(v,e)/c,dot(v,n))*smoothstep(1.45,1.2,abs(lat)),dye); }`;
// One step: look back along the wind to what was there a moment ago. The samples are weighted (Catmull-Rom) so that nothing blurs, however many steps there are
const CARRY = `in vec2 at; layout(location=0) out vec4 o; layout(location=1) out vec4 d; uniform sampler2D wind, from, dyes; uniform float dt, dyed; uniform vec4 keep; uniform vec4 hit; uniform vec2 px;
vec4 sharp(sampler2D m, vec2 uv){ vec2 s=uv/px, t=floor(s-.5)+.5, f=s-t, a=f*(-.5+f*(1.-.5*f)), b=1.+f*f*(-2.5+1.5*f), c=f*(.5+f*(2.-1.5*f)), e=f*f*(-.5+.5*f), g=b+c; vec2 l=(t-1.)*px, m0=(t+c/g)*px, r=(t+2.)*px;
  return (texture(m,vec2(m0.x,l.y))*g.x*a.y+texture(m,vec2(l.x,m0.y))*a.x*g.y+texture(m,m0)*g.x*g.y+texture(m,vec2(r.x,m0.y))*e.x*g.y+texture(m,vec2(m0.x,r.y))*g.x*e.y)/(g.x*a.y+a.x*g.y+g.x*g.y+e.x*g.y+g.x*e.y); }
// These maps are made from themselves, so a value that isn't a number would stay and spread: it becomes still air instead. (Asked of its bits, because isnan() may be optimised away)
vec4 sound(vec4 v){ return mix(v,vec4(0.),equal(floatBitsToUint(v)&uvec4(0x7f800000u),uvec4(0x7f800000u))); }
void main(){ vec4 w=sound(texture(wind,at)); vec2 back=w.xy*dt, uv=at-back/vec2(6.2831853,3.14159265); uv.y=clamp(uv.y,px.y,1.-px.y);
  o=sound(mix(sharp(from,uv),texture(from,uv),.14)-back.xyxy)*keep;   // a touch of the plain average, or the sharpest folds would break up into combs
  vec4 c=max(sound(sharp(dyes,uv)),0.)*dyed; c.xy+=w.zw*dt*(1.-c.xy*vec2(.8,.8)); c*=exp(-dt/vec4(2.7,4.2,30.,1.));
  // Where a piece of the comet went in: a dark bruise, with soot thrown back the way it came
  if(hit.w>0.){ float lon=at.x*6.2831853, lat=(at.y-.5)*3.14159265; vec3 q=vec3(-cos(lon)*cos(lat),sin(lat),sin(lon)*cos(lat))-hit.xyz; float r=length(q), ring=(r-.062)/.011;
    c.z+=hit.w*(exp(-r*r/(.024*.024))*1.2+.42*exp(-ring*ring)*smoothstep(-.02,.045,-q.y)); }
  d=min(c,vec4(1.6)); }`;

export function createFlow() {
    const ready = renderer.extensions.has('EXT_color_buffer_float') && renderer.extensions.has('OES_texture_float_linear');
    // map: where the cloud came from, twice over (longitude and latitude, in radians). part: how much the second one shows
    const look = { flowAt: { value: null }, flowDye: { value: null }, flowPart: { value: 0 }, flowing: { value: 0 } };
    if (!ready) return { look, step() {}, hit() {} };   // some phones can't: there the bands and eddies are worked out in the picture itself
    const how = { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, depthBuffer: false, type: THREE.FloatType };
    const wind = new THREE.WebGLRenderTarget(...WIND, { ...how, type: THREE.HalfFloatType }), maps = [0, 1].map(() => { const m = new THREE.WebGLMultipleRenderTargets(...MAP, 2, how); m.texture[1].type = THREE.HalfFloatType; return m; });
    const pass = (fragmentShader, uniforms) => new FullScreenQuad(new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, uniforms, vertexShader: FLAT, fragmentShader, depthTest: false, depthWrite: false }));
    const time = { value: 0 }, push = { value: new THREE.Vector3() }, storm = { value: new THREE.Vector4(0, 0, 1, 0) }, was = new THREE.Vector3(), tip = new THREE.Vector3(), hits = [];
    const blow = pass(BLOW, { still: { value: steady() }, time, storm, calm: { value: reducedMotion ? .3 : 1 }, push, wakeAt: touching.wakeAt, wakeHow: touching.wakeHow, finger: touching.finger, touch: touching.touch });
    const carry = pass(CARRY, { wind: { value: wind.texture }, from: { value: null }, dyes: { value: null }, dt: { value: 0 }, dyed: { value: 1 }, keep: { value: new THREE.Vector4() }, hit: { value: new THREE.Vector4() }, px: { value: new THREE.Vector2(1 / MAP[0], 1 / MAP[1]) } });
    let now = 0, clock = 0, clean = true;   // clean: still air. The next step starts from nothing
    // Hold still and a storm winds up under your finger, anticlockwise in the south, like the Spot. You can begin another at once:
    // the one you leave lives on in the cloud until the winds have pulled it to pieces
    let still = 0; const rest = new THREE.Vector3();
    function windUp(dt) {
        const f = touching.finger.value, s = storm.value, here = touching.touch.value > .4 && !reducedMotion;
        const reach = touching.steady.value; rest.lerp(f, 1 - Math.exp(-1.5 * dt)); still = here && rest.distanceTo(f) < reach ? still + dt : 0; if (!still) rest.copy(f);
        const on = still > STILL, same = was.set(s.x, s.y, s.z).distanceTo(f) < reach * 1.5;
        if (on && !same && s.w < .03) { s.x = f.x; s.y = f.y; s.z = f.z; }
        s.w = damp(s.w, on && same ? 1 : 0, on && same ? .9 : 2.4, dt);
    }
    function step(dt) {
        windUp(dt);
        const u = carry.material.uniforms, before = clock / LIFE; clock += dt; time.value += dt; const after = clock / LIFE;
        const f = touching.finger.value; if (touching.touch.value > .1 && dt > 0) push.value.lerp(was.subVectors(f, tip).divideScalar(dt).clampLength(0, 2.6), 1 - Math.exp(-dt * 26)); else push.value.set(0, 0, 0); tip.copy(f);
        u.dt.value = dt; const first = Math.floor(before) === Math.floor(after) ? 1 : 0, second = Math.floor(before + .5) === Math.floor(after + .5) ? 1 : 0; u.dyed.value = clean ? 0 : 1; if (clean) u.keep.value.set(0, 0, 0, 0); else u.keep.value.set(first, first, second, second);
        const h = hits.shift(); if (h) u.hit.value.copy(h); else u.hit.value.w = 0;
        const old = renderer.getRenderTarget(), from = maps[now], to = maps[now ^= 1];
        renderer.setRenderTarget(wind); blow.render(renderer);
        u.from.value = from.texture[0]; u.dyes.value = from.texture[1]; renderer.setRenderTarget(to); carry.render(renderer); renderer.setRenderTarget(old);
        look.flowAt.value = to.texture[0]; look.flowDye.value = to.texture[1]; look.flowPart.value = Math.abs(after % 1 * 2 - 1); look.flowing.value = 1; clean = false;
    }
    step(0); clean = true;   // so its shaders are ready long before you get here
    for (const m of maps) for (const t of m.texture) { t.isRenderTargetTexture = false; t.version = 0; }   // the film copies every material, and Three.js complains about copying one that wears this kind of picture
    return { look, step, hit(at, how) { hits.push(new THREE.Vector4(at.x, at.y, at.z, how)); } };
}
