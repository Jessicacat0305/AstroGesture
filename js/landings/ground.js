// ground.js — solid ground: dunes, hills and stones with their light and shade, which takes what you draw on it (js/landings/marks.js).
// You never walk, so everything lies round your feet in rings, the finer the nearer. A place describes its land in GLSL. It is worked out once, bit by bit, and kept in two
// pictures that are wrapped round you: how high it is, and how it slopes and where the Sun gets to. What is drawn every frame is then little more than looking those up.
import * as THREE from 'three';
import { caughtUp, renderer } from '../scene.js';
import { clamp, mix } from '../helpers.js';
import { brief } from '../shaders.js';
import { NOISE, TAU } from './detail.js';
import { brush, dab, mixPaint, paint, picture } from './bake.js';
import { MARKS, makeMarks, REACH } from './marks.js';

const NEAR = 1.2, FAR = 40000, SPAN = Math.log(FAR / NEAR);   // metres: where the rings begin and end
const HIGH = [1024, 768], LIGHT = [2048, 1280], FELT = [512, 384], RIPPLES = 1024, GRITS = 512, WAVES = 28;   // how many dots; and how many ripples to a picture of them
const SLICES = 8, ACROSS = 96, RINGS = [[NEAR, 8, 66], [8, 500, 236], [500, FAR, 96]];   // the mesh: eight slices of a cake, and how many rings from where to where

// Across a picture of the land: once round you, with straight ahead in the middle. Up it: how far away, each step a little longer than the last
export const ROUND = `
precision highp sampler2D;
const float TAU=6.28318531, NEAR=${NEAR.toFixed(1)}, SPAN=${SPAN.toFixed(5)}, WAVES=${WAVES}.;
vec2 around(vec2 p){ return vec2(atan(p.x,-p.y)/TAU+.5,log(max(length(p),NEAR)/NEAR)/SPAN); }
vec2 place(vec2 uv){ float a=(uv.x-.5)*TAU; return NEAR*exp(uv.y*SPAN)*vec2(sin(a),-cos(a)); }
`;

// Ripples as the wind makes them. Each has a place in the row (a turn of the clock), and where two families of them don't agree about it, they fork. SEED gives every spot a turn of its own,
// and each round of AGREE brings it into line with its neighbours, mostly along the ripples, until only a few places are left where they can't agree. It all repeats without a seam.
// WAVE is then how high they stand, and SLOPES also how they slope along and across the wind, and how much of the low sunlight gets past the next ripple
const SEED = `${ROUND}${NOISE} uniform float dots;
float loose(vec2 x,float n){ vec2 p=x*n,i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(hash21(mod(i,n)),hash21(mod(i+vec2(1,0),n)),f.x),mix(hash21(mod(i+vec2(0,1),n)),hash21(mod(i+1.,n)),f.x),f.y); }
void main(){ vec2 x=gl_FragCoord.xy/dots; float a=TAU*(loose(x,13.)+loose(x+.4,7.)); gl_FragColor=vec4(cos(a),sin(a),(loose(x+.13,5.)-.5)*5.+(loose(x+.71,11.)-.5)*2.4,1.); }`;
const AGREE = `${ROUND} uniform sampler2D turns;
void main(){ ivec2 p=ivec2(gl_FragCoord.xy), s=textureSize(turns,0); vec2 a=vec2(0.); for(int j=-2;j<=2;j++) for(int i=-2;i<=2;i++) a+=texelFetch(turns,(p+ivec2(i,j*2)+s)%s,0).xy*exp(-float(i*i+j*j)*.3);
  gl_FragColor=vec4(a/sqrt(dot(a,a)+.3),texelFetch(turns,p,0).zw); }`;
const WAVE = `${ROUND} uniform sampler2D turns; uniform float dots;
void main(){ vec2 x=gl_FragCoord.xy/dots; vec4 a=texture2D(turns,x); float t=fract(WAVES*x.x+(atan(a.y,a.x)+a.z)/TAU), s=t/.67, h=t<.67?s*s*(3.-2.*s):.5+.5*cos((t-.67)/.33*3.14159265);   // up slowly, down quickly
  gl_FragColor=vec4(pow(max(h,0.),1.45)*smoothstep(.0,.7,length(a.xy)),0.,0.,1.); }`;
const SLOPES = `${ROUND} uniform sampler2D wave; uniform float dots, steep; uniform vec3 sunAlong;
float h(vec2 x){ return textureLod(wave,x,0.).r; }
void main(){ vec2 x=gl_FragCoord.xy/dots, e=vec2(1.5/dots,0.); float here=h(x), lit=1.;
  for(int i=1;i<=40;i++){ float t=float(i)*.05; lit=min(lit,.5+(here*steep+t*sunAlong.z-h(x+sunAlong.xy*t/WAVES)*steep)/(.006+t*.012)); }
  gl_FragColor=vec4(here,vec2(h(x+e)-h(x-e),h(x+e.yx)-h(x-e.yx))*dots/(3.*WAVES),clamp(lit,0.,1.)); }`;
// Grains: how the ground leans at each, how bright it is there, and which of them glint
const GRIT = `${ROUND}${NOISE} uniform float dots;
float soft(vec2 x,float n){ vec2 p=x*n,i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(hash21(mod(i,n)),hash21(mod(i+vec2(1,0),n)),f.x),mix(hash21(mod(i+vec2(0,1),n)),hash21(mod(i+1.,n)),f.x),f.y); }
float lumps(vec2 x){ return soft(x,96.)*.5+soft(x+.37,176.)*.34+soft(x+.11,48.)*.3; }
void main(){ vec2 x=gl_FragCoord.xy/dots, e=vec2(1./dots,0.); gl_FragColor=vec4(lumps(x+e)-lumps(x-e),lumps(x+e.yx)-lumps(x-e.yx),soft(x+.71,128.)*.55+soft(x,32.)*.25+soft(x+.2,251.)*.2,hash21(floor(x*256.)+3.)); }`;

// How high it is (x), the same with whatever stands on it and throws a shadow (y), and two things the place may keep about its soil (z, w)
const SHAPE = (land, [across, up]) => `${ROUND}${NOISE} uniform sampler2D ripples; uniform vec2 wind; ${land}
void main(){ vec2 p=place(gl_FragCoord.xy/vec2(${across}.,${up}.)); vec4 l=land(p); float r=length(p), y=l.x*.2, feet=land(vec2(0.)).x;
  for(int i=0;i<8;i++){ float a=float(i)*.785398; y+=.1*land(p+vec2(cos(a),sin(a))*r*(i%2==0?${(11.264 / across).toFixed(5)}:${(20.48 / across).toFixed(5)})).x; }   // the mesh can't follow an edge as sharp as the crest of a dune: it would come out like a saw
  gl_FragColor=vec4(y-feet,l.x-feet,l.yz); }`;
const SMALLER = `${ROUND} uniform sampler2D high; void main(){ gl_FragColor=vec4(textureLod(high,gl_FragCoord.xy/vec2(${FELT[0]}.,${FELT[1]}.),0.).r,0.,0.,1.); }`;
// Stones and cliffs are heaped onto that picture as plain lumps, for their shadows only
const LUMP = {
    vertexShader: `${ROUND} attribute vec4 lump, size; uniform float turn; varying vec2 vAt; varying vec4 vLump, vSize;
        void main(){ float r=length(lump.xy), reach=max(size.x,size.y); vec2 room=vec2(asin(min(reach/r,.99))/TAU,log(r/max(r-reach,NEAR))/SPAN); vAt=around(lump.xy)+position.xy*room; vLump=lump; vSize=size; gl_Position=vec4((vAt+vec2(turn,0.))*2.-1.,0.,1.); }`,
    fragmentShader: `${ROUND} varying vec2 vAt; varying vec4 vLump, vSize;
        void main(){ vec2 d=place(vAt)-vLump.xy; float c=cos(vSize.z), s=sin(vSize.z), q=length(vec2(c*d.x-s*d.y,s*d.x+c*d.y)/vSize.xy); if(q>1.) discard; gl_FragColor=vec4(-1e4,vLump.z+vLump.w*sqrt(1.-pow(q,vSize.w)),-1e4,-1e4); }`,
};
// wide: how soft the edge of a shadow gets for each metre that it is away from what throws it
// How it slopes (x, y), how much of the Sun gets there (z) and how open it lies to the sky (w)
const SHADE = (land, [across, up], wide) => `${ROUND}${NOISE} uniform sampler2D ripples, high; uniform vec2 wind; uniform vec3 sun; ${land}
float top(vec2 p){ return textureLod(high,around(p),0.).g; }
void main(){ vec2 uv=gl_FragCoord.xy/vec2(${across}.,${up}.), p=place(uv); float r=length(p), e=r*${(4.3 / across).toFixed(6)}, here=textureLod(high,uv,0.).r, lit=1., open=0.;
  vec2 lean=vec2(land(p+vec2(e,0.)).x-land(p-vec2(e,0.)).x,land(p+vec2(0.,e)).x-land(p-vec2(0.,e)).x)/(2.*e), way=normalize(sun.xz); float rise=sun.y/length(sun.xz);
  for(int i=0;i<68;i++){ float t=r*.006*exp(float(i)*.15); lit=min(lit,.5+(here+r*.0006+t*rise-top(p+way*t))/(${(.82 / across).toFixed(6)}*r+t*${wide.toFixed(4)})); if(lit<0.||t*rise>1400.) break; }
  for(int a=0;a<8;a++){ float k=float(a)*.785398+hash21(gl_FragCoord.xy)*.785, most=0.; for(int i=0;i<4;i++){ float t=r*.009*exp2(float(i)*1.1); most=max(most,(top(p+vec2(cos(k),sin(k))*t)-here)/t); } open+=1./sqrt(1.+most*most); }
  gl_FragColor=vec4(lean,clamp(lit,0.,1.),open*.125); }`;

const VERTEX = sway => `${ROUND}${sway && NOISE + sway} uniform sampler2D high; varying vec3 vAt; void main(){ vAt=mat3(modelMatrix)*position; vAt.y=textureLod(high,around(vAt.xz),0.).r${sway && '+sway(vAt.xz)'}; gl_Position=projectionMatrix*viewMatrix*vec4(vAt,1.); }`;
// look: what the light and the air are like here. In it there may be `float falls(vec3 n,vec3 ray)`: how brightly a slope shines in the Sun. soil: what the ground is made of (see js/landings/mars.js)
const FRAGMENT = (look, soil, sharp, casts) => `${ROUND}${NOISE}${MARKS}
uniform sampler2D high, light, ripples, grit; uniform vec3 sun; uniform vec2 wind; uniform vec4 lamp; varying vec3 vAt;
struct Soil { vec3 color; vec2 lean; float sun, open, sheen; vec3 glow; };   // glow: light of its own
vec2 gx, gy;   // how far it is on the ground from one dot of the screen to the next. In a furrow the card can't tell, and would blur every grain, so it is worked out from how steep the sand is
${look}${look.includes('falls(') ? '' : 'float falls(vec3 n,vec3 ray){ return max(0.,dot(n,sun)); }'}
// The ripples here: how high, how they lean (in the world's own directions) and how much sun gets past them. long: from one to the next, in metres
vec4 rippled(vec2 g,float length_){ vec4 t=texture2D(ripples,vec2(dot(g,wind),dot(g,vec2(-wind.y,wind.x)))/(length_*WAVES)); return vec4(t.x,wind*t.y+vec2(-wind.y,wind.x)*t.z,t.w); }
${soil}
void main(){ vec2 g=vAt.xz, uv=around(g); gx=dFdx(g); gy=dFdy(g); vec3 sight=vAt-cameraPosition; float far=length(sight), r2=max(dot(g,g),NEAR*NEAR), r=sqrt(r2); vec3 ray=sight/far;
  vec2 ux=vec2((g.x*gx.y-g.y*gx.x)/TAU,dot(g,gx)/SPAN)/r2, uy=vec2((g.x*gy.y-g.y*gy.x)/TAU,dot(g,gy)/SPAN)/r2;
  vec4 lies=textureGrad(light,uv,ux,uy), kind=textureGrad(high,uv,ux,uy), trace=vec4(0.); Soil s=Soil(vec3(.5),lies.xy,${sharp === 1 ? 'lies.z' : `clamp((lies.z-.5)*${sharp.toFixed(1)}+.5,0.,1.)`},lies.w,0.,vec3(0.));
  // Nearer than the first ring there is no picture, and a shadow on that ring would run to a point at your feet. There it is as it is all round you
  float feet=1.-smoothstep(NEAR*.9,NEAR*1.8,length(g)); if(feet>0.){ vec4 a=vec4(0.), b=vec4(0.); for(int i=0;i<8;i++){ vec2 v=vec2((float(i)+.5)*.125,uv.y); a+=textureLod(light,v,5.); b+=textureLod(high,v,5.); } s.lean=mix(s.lean,a.xy*.125,feet); s.sun=mix(s.sun,a.z*.125,feet); s.open=mix(s.open,a.w*.125,feet); kind=mix(kind,b*.125,feet); }
  vec2 out_=g/r, side=vec2(-out_.y,out_.x), m=markAt(g);   // away from you, and to the right
  if(m.y>0.&&m.y<1.&&texture2D(drawn,m).r>.003){
    // You look along the columns of that picture. So walk along this one until your eye meets the sand, heaped up or dug out
    float look_=max(.05,-ray.y/length(ray.xz)+dot(s.lean,out_)), t=-1.2*HEAPED/look_, step_=(DUG+1.2*HEAPED)/look_/24., was=0., over=0.;
    for(int i=0;i<25;i++){ over=-look_*t-texture2D(marks,m+vec2(0.,t/3.14159265)).x; if(over<0.) break; was=over; t+=step_; }
    t-=step_*clamp(-over/max(was-over,1e-5),0.,1.); m.y+=t/3.14159265; g*=exp(t);
    vec2 e=vec2(.0012,0.); trace=marked(m); vec2 tilt=vec2(marked(m+e/vec2(TAU)).x-marked(m-e/vec2(TAU)).x,marked(m+e.yx/3.14159265).x-marked(m-e.yx/3.14159265).x)/(2.*e.x);
    s.lean+=side*tilt.x+out_*(trace.x+tilt.y); vec2 bent=(lies.xy-s.lean)/max(.06,dot(s.lean,ray.xz)-ray.y); gx+=ray.xz*dot(bent,gx); gy+=ray.xz*dot(bent,gy);
    ${casts ? `// And then towards the Sun, to see whether a heap is in its way
    vec2 way=normalize(sun.xz); way=vec2(dot(way,side),dot(way,out_)); float rise=max(.05,sun.y/length(sun.xz)-dot(lies.xy,normalize(sun.xz))), lit=1., most=(1.2*HEAPED-trace.x)/rise;
    for(int i=1;i<=16;i++){ float d=most*float(i)/16.; lit=min(lit,1.+(trace.x+d*rise-texture2D(marks,m+way*d/vec2(TAU,3.14159265)).x)/(.0018+d*.03)); }
    s.sun*=clamp(lit,0.,1.);` : ''}
    s.open*=1.-clamp(-trace.x*46.,0.,.5);
  }
  s=soil(s,g,r,far,kind.zw,trace);
  vec3 n=normalize(vec3(-s.lean.x,1.,-s.lean.y)), col=s.color*(SUNLIGHT*s.sun*shaded(vAt)*falls(n,ray)+heaven(n)*s.open)+s.glow;
  vec3 half_=normalize(sun-ray); col+=SUNLIGHT*s.sun*s.sheen*pow(max(dot(n,half_),0.),14.)*pow(max(1.-max(dot(-ray,half_),0.),0.),4.);   // looking towards the Sun, rough ground shines
  // Your hand
  if(lamp.w>0.){ vec3 d=lamp.xyz-vAt; float near=length(d), size=.11*length(lamp.xz); col+=s.color*HAND*lamp.w*s.open*max(0.,dot(n,d/near))/(1.+pow(near/size,3.)); }
  gl_FragColor=vec4(haze(col,ray,far),1.); }`;

// Tells where a place's soil, light and stones come from, and builds it all. Gives back { height(x, z), hit(ray), draw(dt), marks, lamp, ... }
// No wind: then there are no ripples either. wide, sharp: how soft its shadows are far from what throws them, and how much crisper than the picture of them. high, lit, across: more dots and a finer mesh, for a place without haze.
// sway: GLSL with a `float sway(vec2 p)`, how far hot air lifts what you see there. casts: whether what you heap up throws a shadow. keeps: the land may change later on, with ground.again(which, yaw, wide, near, far)
export function* layGround(world, { land, look, soil, looks = {}, wind, steep = .07, things, marks: how, wide = .016, sharp = 1, high: tall = HIGH, lit = LIGHT, across = ACROSS, keeps = false, sway = '', casts = true }) {
    const { group, site, finger } = world, { sun } = site, flat = Math.hypot(sun.x, sun.z), w = new THREE.Vector2(...wind ?? [1, 0]).normalize(), RIPPLED = wind ? RIPPLES : 1;
    const along = new THREE.Vector3((sun.x * w.x + sun.z * w.y) / flat, (-sun.x * w.y + sun.z * w.x) / flat, sun.y / flat);   // the Sun, as the ripples see it
    const fine = { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, anisotropy: 8 };
    const again = { wrapT: THREE.RepeatWrapping }, turns = [0, 1].map(() => picture(256, 256, again)), wave = picture(RIPPLED, RIPPLED, again), ripples = picture(RIPPLED, RIPPLED, { ...fine, ...again }), grit = picture(GRITS, GRITS, { ...fine, ...again });
    const high = picture(...tall, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }), light = picture(...lit, fine), felt = new THREE.WebGLRenderTarget(...FELT, { type: THREE.FloatType, format: THREE.RedFormat, depthBuffer: false });
    const given = { ripples: { value: ripples.texture }, high: { value: high.texture }, light: { value: light.texture }, grit: { value: grit.texture }, wind: { value: w }, sun: { value: sun } };
    const agree = brush(AGREE, { turns: { value: null } }), jobs = [[brush(SEED, { dots: { value: 256 } }), turns[0], 1], [brush(WAVE, { turns: { value: turns[0].texture }, dots: { value: RIPPLED } }), wave, 2], [brush(SLOPES, { wave: { value: wave.texture }, dots: { value: RIPPLED }, steep: { value: steep }, sunAlong: { value: along } }), ripples, 8],
        [brush(GRIT, { dots: { value: GRITS } }), grit, 1], [brush(SHAPE(land, tall), { ...looks, ...given }), high, Math.round(tall[0] * tall[1] / 98304)], [brush(SMALLER, given), felt, 1], [brush(SHADE(land, lit, wide), { ...looks, ...given }), light, Math.round(lit[0] * lit[1] / 65536)]];
    const marks = makeMarks(how), { dots: _, ...uniforms } = { ...given, ...looks, ...marks.uniforms, lamp: { value: new THREE.Vector4() } };
    const lumps = new THREE.ShaderMaterial({ ...LUMP, uniforms: { turn: { value: 0 } }, blending: THREE.CustomBlending, blendEquation: THREE.MaxEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, depthTest: false, depthWrite: false });
    const mixed = mixPaint([...jobs, [agree, turns[0]], [lumps, high]]); yield Promise.all([mixed, marks.ready()]);
    if (wind) { yield* paint(turns[0], jobs[0][0]); for (let i = 0; i < 16; i++) { agree.uniforms.turns.value = turns[i % 2].texture; dab(turns[1 - i % 2], agree); } yield; }
    for (const [material, target, strips] of jobs.slice(wind ? 1 : 3, 6)) yield* paint(target, material, strips);

    // What your finger and the stones need to know of it comes back from the card, once it has finished
    yield caughtUp(); const heights = new Float32Array(FELT[0] * FELT[1]); renderer.readRenderTargetPixels(felt, 0, 0, ...FELT, heights); yield;
    const height = (x, z) => {
        const u = (Math.atan2(x, -z) / TAU + .5) * FELT[0] - .5, v = clamp(Math.log(Math.max(Math.hypot(x, z), NEAR) / NEAR) / SPAN * FELT[1] - .5, 0, FELT[1] - 1.001), i = Math.floor(u), j = Math.floor(v), at = (a, b) => heights[b * FELT[0] + (a + FELT[0]) % FELT[0]];
        return mix(mix(at(i, j), at(i + 1, j), u - i), mix(at(i, j + 1), at(i + 1, j + 1), u - i), v - j);
    };
    const ground = { height, marks, uniforms, lamp: uniforms.lamp.value, sunlit: (x, z) => { for (let t = .5; t < 400; t *= 1.2) if (height(x + sun.x / flat * t, z + sun.z / flat * t) > height(x, z) + .3 + t * sun.y / flat) return 0; return 1; } };
    const heap = new THREE.Scene(), heaped = () => { for (const turn of [-1, 0, 1]) { lumps.uniforms.turn.value = turn; dab(high, heap); } };
    const standing = things ? yield* things(ground) : [];   // [x, z, how high its foot is, how tall, half its width and depth, which way it is turned, how square it is]
    if (standing.length) {
        const shape = new THREE.InstancedBufferGeometry(), sheet = new THREE.PlaneGeometry(2, 2); shape.index = sheet.index; shape.attributes.position = sheet.attributes.position;
        shape.setAttribute('lump', new THREE.InstancedBufferAttribute(Float32Array.from(standing.flatMap(t => t.slice(0, 4))), 4)); shape.setAttribute('size', new THREE.InstancedBufferAttribute(Float32Array.from(standing.flatMap(t => t.slice(4))), 4)); shape.instanceCount = standing.length;
        const all = new THREE.Mesh(shape, lumps); all.frustumCulled = false; heap.add(all); heaped(); yield; if (!keeps) shape.dispose();
    }
    yield* paint(light, jobs[6][0], jobs[6][2]); mixed.then(() => { for (const [material] of [...jobs.filter(j => !keeps || j !== jobs[4] && j !== jobs[6]), [agree], ...keeps ? [] : [[lumps]]]) material.dispose(); }); for (const p of [...turns, wave, felt]) p.dispose(); yield;

    // The mesh. Only how far out its rings are is known to the page; the card looks up how high they lie
    const rings = [.0002, ...RINGS.flatMap(([a, b, n], k) => Array.from({ length: n + (k === RINGS.length - 1) }, (_, i) => a * (b / a) ** (i / n)))], row = across + 1, at = new Float32Array(rings.length * row * 3), index = new Uint16Array((rings.length - 1) * across * 6); let o = 0;
    rings.forEach((r, j) => { for (let i = 0; i < row; i++) { const a = (i / across - .5) * TAU / SLICES, k = (j * row + i) * 3; at[k] = Math.sin(a) * r; at[k + 2] = -Math.cos(a) * r; } });
    for (let j = 0; j < rings.length - 1; j++) for (let i = 0; i < across; i++) { const a = j * row + i, b = a + row; index.set([a, a + 1, b, a + 1, b + 1, b], o); o += 6; }
    const slice = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(at, 3)).setIndex(new THREE.BufferAttribute(index, 1)), material = new THREE.ShaderMaterial({ uniforms, vertexShader: VERTEX(sway), fragmentShader: brief(FRAGMENT(look, soil, sharp, casts)) });
    const cake = Array.from({ length: SLICES }, (_, i) => { const m = new THREE.Mesh(slice, material); m.rotation.y = -i * TAU / SLICES; m.frustumCulled = false; group.add(m); return m; }); yield;

    // --- Your finger on it ---
    // Where a line from your eyes meets the ground, or null if it doesn't within reach. `out`: x, z, how far, and where on the picture of what is drawn
    const spot = { x: 0, y: 0, z: 0, r: 0 };
    function hit(ray, from = site.height, reach = REACH[1]) {
        const away = Math.hypot(ray.x, ray.z), x = ray.x / away, z = ray.z / away, fall = ray.y / away; let r0 = NEAR, gap0 = from + NEAR * fall - height(x * NEAR, z * NEAR);
        for (let r = NEAR * 1.04; r < reach; r *= 1.04) {
            const gap = from + r * fall - height(x * r, z * r);
            if (gap < 0) { const s = mix(r0, r, gap0 / (gap0 - gap)); spot.x = x * s; spot.z = z * s; spot.r = s; spot.y = height(spot.x, spot.z); return s > REACH[0] ? spot : null; }
            r0 = r; gap0 = gap;
        }
        return null;
    }
    const onMap = (s, near, out) => { out.set(Math.atan2(s.x, -s.z) + Math.PI, Math.log(s.r / REACH[0])); if (near) out.x += Math.round((near.x - out.x) / TAU) * TAU; return out; };
    const pen = new THREE.Vector2(), last = new THREE.Vector2(), middle = new THREE.Vector2(), start = new THREE.Vector2(), between = new THREE.Vector3(), before = new THREE.Vector3(); let down = false, deep = 0;
    const begin = () => { start.copy(pen); last.copy(pen); before.copy(finger.ray); deep = 0; ground.kept?.(true, pen, 0); };   // kept: a place may want to know of every line (js/landings/kept.js)
    const SLOW = .5, QUICK = 3.2;   // radians a second: slower than this it digs in, quicker it only brushes the sand
    // Draws where the finger goes. Gives back the spot that it is on
    ground.draw = (dt, digs = true) => {
        const here = finger.touching ? hit(finger.ray) : null; if (!here) { down = false; return null; }
        onMap(here, down && last, pen); const { x, y, z, r } = here;
        if (!digs) { down = false; return here; }
        const press = clamp(1 - (finger.speed - SLOW) / (QUICK - SLOW)) * .86 + .14;
        if (!down) { down = true; begin(); return here; }
        if (pen.distanceTo(last) < .0016) return here;
        // Has it gone over the edge of a dune, to ground far behind? Then look half-way: if there is no ground between the two, this is another line
        if (Math.abs(pen.y - last.y) > .12) { const half = hit(between.copy(before).add(finger.ray).normalize()), v = half && Math.log(half.r / REACH[0]); if (!half || Math.min(Math.abs(v - pen.y), Math.abs(v - last.y)) < .04 * Math.abs(pen.y - last.y)) { begin(); return Object.assign(here, { x, y, z, r }); } }
        const was = deep; deep = mix(deep, press, 1 - Math.exp(-dt * 16)); marks.line(start, last, middle.copy(last).lerp(pen, .5), was, deep); start.copy(middle); last.copy(pen); before.copy(finger.ray); ground.kept?.(false, pen, deep);
        return Object.assign(here, { x, y, z, r });
    };
    ground.hit = hit; ground.onMap = onMap;
    // Works out the land again, and the light on it, between two distances and so far (an angle) to either side of a direction. which: 0 how high it is, 1 the light
    ground.again = (which, yaw, wide, near, far) => {
        const [material, target] = jobs[which ? 6 : 4], { width, height } = target, up = r => clamp(Math.log(Math.max(r, NEAR) / NEAR) / SPAN) * height, y = Math.floor(up(near)), h = Math.ceil(up(far)) - y, x = Math.floor((yaw - wide) / TAU * width + width / 2), w = Math.min(width, Math.ceil(wide * 2 / TAU * width)), left = (x % width + width) % width;
        target.scissorTest = true; for (const [a, b] of left + w > width ? [[left, width - left], [0, left + w - width]] : [[left, w]]) { target.scissor.set(a, y, b, h); target.texture.generateMipmaps = !a || left + w <= width; dab(target, material); if (!which && heap.children.length) heaped(); } target.scissorTest = false; target.texture.generateMipmaps = true;
    };
    // Only the slices in front of you. On the way down you aren't in the middle yet
    ground.turn = camera => { const off = Math.hypot(camera.position.x, camera.position.z) > 1, d = camera.getWorldDirection(between), yaw = Math.atan2(d.x, -d.z), wide = Math.atan(Math.tan(camera.fov * Math.PI / 360) * camera.aspect) / Math.max(.25, Math.cos(Math.asin(clamp(d.y, -1, 1)))) + .45; cake.forEach((m, i) => { const a = i * TAU / SLICES - yaw; m.visible = wide > 2 || off || Math.abs(Math.atan2(Math.sin(a), Math.cos(a))) < wide; }); };
    return ground;
}
