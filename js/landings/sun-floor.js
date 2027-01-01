// sun-floor.js — the ground of the Sun's landing: the boiling grains as real hills on a real globe, with the sunspot sunk into them.
// Everything is to scale: one grain is 1000 km wide, you hover 5200 km up, and the horizon is where it would be.

import * as THREE from 'three';
import { NOISE } from './detail.js';
import { createGranules } from './granules.js';

export const DEPTH = 125, ROUND = 16700;                          // how far below you it is, and how big the Sun is. 24 of these units are 1000 km
export const SPOT = new THREE.Vector4(250, -430, 205, .42);      // the sunspot: where (x and z), how far out its hairs reach, and how much of that is its dark heart
const TILE = 960;                                                // one square of grains (granules.js) is this wide
const COLUMNS = 480, HORIZON = Math.sqrt(2 * DEPTH / ROUND), BEYOND = 30, NEAR_ROWS = 190, DOWN_ROWS = 110;
export const groundY = (x, z) => -DEPTH - (x * x + z * z) / (2 * ROUND);

// What the floor and everything that stands on it must agree about
export const FLOOR = `
uniform highp sampler2D grains; uniform vec4 spotAt; uniform vec4 quake, pull;
const float TILE=${TILE.toFixed(1)}, DEPTH=${DEPTH.toFixed(1)}, ROUND=${ROUND.toFixed(1)};
// How far into the sunspot: 0 outside, 1 from the edge of its dark heart inwards. r is how far from its middle, as a share of its size
float spotIn(float r){ return 1.-smoothstep(spotAt.w*.8,1.04,r); }
// A sunquake: rings that run out through the grains, like a stone in a pond. Their height, and how steeply they rise outwards
vec2 ring(vec2 p){ if(quake.w<=0.) return vec2(0.); float r=length(p-quake.xy), w=7.+quake.z*.035, x=(r-quake.z)/w, e=exp(-x*x*.10)*smoothstep(0.,40.,r)*quake.w; return vec2(cos(x*1.7),-sin(x*1.7)*1.7/w)*e; }
// Near your finger everything is drawn together, as by a magnet. Where the grain that is here now would have been
vec2 drawn(vec2 p){ vec2 o=p-pull.xy; return p+o*pull.w*.85*exp(-dot(o,o)/(pull.z*pull.z)); }
float heightOf(vec2 p, vec4 g){ float r=length(p-spotAt.xy)/spotAt.z, in_=spotIn(r); return g.r*1.15*(1.-in_*.95)-15.*in_*in_+ring(p).x*5.; }
`;

// The rows lie closer together the nearer they are to the horizon, as you see them. Each is a distance, as a share of how far away the horizon is
function rows() {
    const list = [0], deep = a => { const k = Math.tan(a) / HORIZON; return 1 / (k + Math.sqrt(k * k - 1)); };
    for (let i = 0; i < DOWN_ROWS; i++) list.push(deep(1.555 - (1.555 - .55) * i / DOWN_ROWS));
    for (let i = 0; i < NEAR_ROWS; i++) list.push(deep(.55 - (.55 - HORIZON * 1.018) * i / NEAR_ROWS));
    for (let i = 0; i < BEYOND; i++) list.push(.83 + .55 * i / (BEYOND - 1));
    return list;
}
function grid() {
    const list = rows(), w = COLUMNS + 1, at = new Float32Array(list.length * w * 3), index = new Uint32Array((list.length - 1) * COLUMNS * 6);
    list.forEach((r, j) => { for (let i = 0; i < w; i++) at.set([i - COLUMNS / 2, r, 0], (j * w + i) * 3); });
    // The farthest first, because what is nearer covers it only at the edges and a hidden pixel costs nothing when it is drawn last
    for (let j = 0, k = 0; j < list.length - 1; j++) for (let i = 0; i < COLUMNS; i++, k += 6) { const a = j * w + i, b = a + w; index.set([a, a + 1, b, b, a + 1, b + 1], k); }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(at, 3)); geo.setIndex(new THREE.BufferAttribute(index, 1)); return geo;
}

const VERTEX = `
uniform float yaw, wide; varying vec3 vWorld; varying vec2 vAt; varying float vFar;
${FLOOR}
void main(){
    vec2 eye=cameraPosition.xz; float up=cameraPosition.y+DEPTH+dot(eye,eye)/(2.*ROUND), edge=sqrt(2.*up*ROUND), d=position.y*edge;
    // A fan that turns with your head, but in whole steps, so that its corners stay where they are on the ground
    float a=atan((up+d*d/(2.*ROUND))/max(d,.01)), c=cos(a), across=(1.+wide*wide)*c*c-wide*wide, half_=atan(wide,sqrt(max(across,1e-4)));
    float whole=acos(min(1.,wide/sqrt(1.+wide*wide))); half_=min(3.1416,max(half_*1.07,3.1416*smoothstep(whole-.45,whole-.02,a)));
    float step_=half_*2./${COLUMNS}.; a=(floor(yaw/step_+.5)+position.x)*step_;
    vec2 p=eye+d*vec2(sin(a),-cos(a)); float lod=log2(max(d*step_*${(1024 / TILE).toFixed(4)},1.));
    vec4 g=textureLod(grains,drawn(p)/TILE,lod);
    vWorld=vec3(p.x,-DEPTH-dot(p,p)/(2.*ROUND)+heightOf(p,g),p.y); vAt=p; vFar=d/edge;
    gl_Position=projectionMatrix*viewMatrix*vec4(vWorld,1.);
}`;
const FRAGMENT = `
uniform float time, heat; uniform sampler2D dust; uniform vec4 flare; uniform vec3 flareWay; varying vec3 vWorld; varying vec2 vAt; varying float vFar;
${NOISE}
${FLOOR}
// The same picture without the corners that show when it is this close
vec4 soft(vec2 uv){ vec2 s=uv*1024., i=floor(s-.5)+.5, f=s-i, f2=f*f, f3=f2*f, a=(1.-f)*(1.-f)*(1.-f)/6., b=(4.-6.*f2+3.*f3)/6., d=f3/6., c=1.-a-b-d, g=a+b, h=c+d; vec2 l=(i-1.+b/g)/1024., r=(i+1.+d/h)/1024.;
    return (textureLod(grains,l,0.)*g.x+textureLod(grains,vec2(r.x,l.y),0.)*h.x)*g.y+(textureLod(grains,vec2(l.x,r.y),0.)*g.x+textureLod(grains,r,0.)*h.x)*h.y; }
// How a glowing gas looks at each heat: 0 nearly black, .5 deep orange, 1 white gold
vec3 glow(float t){ t=max(t,0.); return vec3(1.45,.37,.020)*pow(vec3(t),vec3(1.55,3.,5.))+vec3(.9,1.0,.36)*pow(smoothstep(.66,1.4,t),1.7); }
void main(){
    vec2 uv=drawn(vAt)/TILE; float close=max(length(dFdx(uv)),length(dFdy(uv)))*1024.;
    vec4 g=texture2D(grains,uv); if(close<.8) g=mix(soft(uv),g,smoothstep(.45,.8,close));
    vec3 V=normalize(cameraPosition-vWorld); vec2 q=vAt-spotAt.xy; float r=length(q)/spotAt.z, in_=spotIn(r);
    // The gas streams from the middle of each grain down into the lanes, and carries its fine texture along. Two rounds of it, and only the one you can't see starts afresh
    vec2 way=-g.gb*.0012; float p1=fract(time*.25), p2=fract(time*.25+.5); vec2 w=uv*15.;
    vec2 n=mix(texture2D(dust,w-way*p1*60.).rg,texture2D(dust,w+.37-way*p2*60.).gr,abs(p1*2.-1.))-.5;
    vec3 N=normalize(vec3(-g.g*.7,1.,-g.b*.7)*vec3(1.-in_,1.,1.-in_)); float mu=max(dot(N,V),0.);
    // Hottest where it wells up, and cooler all the way to the edge. No two grains are equally hot, and each boils in itself
    float lane=smoothstep(.2,3.,g.a), well=smoothstep(1.3,-1.5,g.a), big=texture2D(dust,uv*.9+.2).r-.5, small=texture2D(grains,uv*3.+.31-way*.02).a;
    float t=(.34+.66*well)*(1.-lane*.66)+.06*(g.r-3.9)+big*.55-.13*smoothstep(-.4,2.2,small)*(1.-lane)+(n.x+n.y*.6)*(.12+.30*well); t*=.86+.14*mu; t+=.16*pow(1.-mu,3.)*(1.-lane);
    // The sunspot. Magnetism lets no gas well up there, so it is dark; round it the gas can only run along the field, in hairs as long as a country and as thin as a city
    if(r<1.3){ float turn=atan(q.y,q.x)*.15915494+.5+.05*r, in2=length(dFdx(q))+length(dFdy(q)); vec2 k=vec2(turn*4.,r*.13+time*.0016), m=vec2(turn*11.,r*.34-time*.004);
        float hair=textureGrad(dust,k,vec2(0.,0.),vec2(0.,in2*.0005)).r*.62+textureGrad(dust,m,vec2(0.,0.),vec2(in2*.004,0.)).g*.38;
        float shore=r+(hair-.5)*.30, dark=1.-smoothstep(spotAt.w-.05,spotAt.w+.07,r+(hair-.5)*.34), within=1.-smoothstep(.93,1.,shore);
        float seam=abs(q.x*.5+q.y*.86+18.*sin(q.x*.03)+6.*sin(q.x*.11)+14.), bridge=(1.-smoothstep(2.,7.,seam))*.55;   // a bridge of light across its heart
        float dots=smoothstep(.62,.8,texture2D(dust,vAt*.012+time*.002).g)*.22;
        float thread=smoothstep(.30,.72,hair), s=mix(.22+.62*thread*mix(.75,1.05,smoothstep(spotAt.w,1.,r)),.10+dots+bridge*(.6+.4*n.x*4.),dark);
        t=mix(t,s,within); }
    // The ring of a sunquake squeezes the gas, which glows; and the light your finger has gathered
    vec2 wave=ring(vAt), o=vAt-pull.xy; t+=wave.x*.20; float near=dot(o,o)/(pull.z*pull.z); t+=pull.w*((.30+.35*heat)*exp(-near*9.)*(1.-lane*.5)-.20*exp(-near*1.1)); vec3 more=vec3(0.);
    if(flare.w>=0.){ vec2 e=vAt-flare.xy; float S=flare.z, x=dot(e,flareWay.xy)/S, y=dot(e,vec2(-flareWay.y,flareWay.x)), T=flare.w, wide=flareWay.z*(1.-.35*x*x);
        // Two ribbons of light where the field comes down. They follow the grains, and their outer edge is the sharp one
        float bend=(texture2D(dust,vAt*.0045).r-.5)*S*.30+(texture2D(dust,vAt*.016).g-.5)*S*.10-g.a*S*.008, edge=(abs(y+bend)-wide*.95)/(S*.05), ends=1.-smoothstep(.55,1.05,abs(x)+bend/S*.5);
        float line=edge>0.?exp(-edge*edge*5.):exp(edge*.55), on=smoothstep(.05,.30,T)*(1.-smoothstep(3.5,8.5,T)), core=exp(-edge*edge*3.);
        more=(vec3(1.2,.28,.03)*line*.8+vec3(1.9,1.25,.50)*core*(.45+.9*texture2D(dust,vAt*.03+T*.02).r))*ends*on*mix(1.,.45,smoothstep(1.,6.,T));
        t+=.45*exp(-dot(e,e)/(S*S*1.8))*exp(-T*1.1)*smoothstep(0.,.12,T)*(1.-lane*.6); }
    gl_FragColor=vec4(glow(t)+more,1.);
}`;

export function *createFloor(group, time) {
    const dust = new THREE.DataTexture(new Uint8Array(256 * 256 * 4), 256, 256); yield;
    dusty(dust.image.data); Object.assign(dust, { wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: true, anisotropy: 8, needsUpdate: true }); yield;
    const granules = createGranules({ value: dust });
    const uniforms = { time, grains: { value: granules.texture }, dust: { value: dust }, spotAt: { value: SPOT }, quake: { value: new THREE.Vector4() }, pull: { value: new THREE.Vector4(0, 0, 1, 0) }, flare: { value: new THREE.Vector4(0, 0, 1, -1) }, flareWay: { value: new THREE.Vector3(1, 0, 1) }, heat: { value: 0 }, yaw: { value: 0 }, wide: { value: 1 } };
    const mesh = new THREE.Mesh(grid(), new THREE.ShaderMaterial({ uniforms, vertexShader: VERTEX, fragmentShader: FRAGMENT })); mesh.frustumCulled = false; group.add(mesh); yield;
    yield* granules.begin();
    const look = new THREE.Vector3();
    mesh.onBeforeRender = (r, s, camera) => { camera.getWorldDirection(look); uniforms.yaw.value = Math.atan2(look.x, -look.z); uniforms.wide.value = camera.aspect * Math.tan(camera.fov * Math.PI / 360); };
    return { uniforms, update: granules.update };
}

// Fine, soft noise that joins on to itself: two kinds of it, in r and g
function dusty(out) {
    const N = 256, field = (cells, seed) => { const v = Float32Array.from({ length: cells * cells }, (_, i) => { const x = Math.sin(i * 127.1 + seed * 311.7) * 43758.5453; return x - Math.floor(x); }); return (x, y) => { const u = x / N * cells, w = y / N * cells, i = Math.floor(u), j = Math.floor(w), e = u - i, f = w - j, a = e * e * (3 - 2 * e), b = f * f * (3 - 2 * f), at = (p, q) => v[(q % cells) * cells + p % cells]; return (at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b) + (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b; }; };
    [1, 2].forEach((seed, c) => { const parts = [16, 32, 64, 128].map(n => field(n, seed + n)); for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) out[(y * N + x) * 4 + c] = 255 * parts.reduce((s, f, k) => s + f(x, y) * [.42, .28, .18, .12][k], 0); });
}
