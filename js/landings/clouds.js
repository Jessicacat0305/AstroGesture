// clouds.js — clouds you can hang among: a ray-marcher in a picture of its own, and the map of what your hand does to them. Each world brings its own shapes and colours.
//
// Everything here is measured in kilometres, with your eyes at 0. The big forms (`shape`, in the world's own file) are worked out once while building, into a
// small 3D picture: how far each place is from the nearest cloud, how much Sun reaches it, how much sky it sees. Every frame then only carves billows into
// them, with noise that the wind carries. Of each 2x2 points of the picture one is done per frame. Your eyes only turn, so the others can be taken from the last one.
import * as THREE from 'three';
import { renderer } from '../scene.js';
import { clamp, damp, reducedMotion } from '../helpers.js';
import { brief } from '../shaders.js';
import { listed } from './bake.js';

export const KM = .03;   // kilometres to one unit of the scene
const GRAIN = 128, FORM = [192, 192, 84], DRAWN = [1440, 720];   // the sizes of the noise, of the big forms, and of what your finger drew
const half = { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false, generateMipmaps: false };

// --- Small helpers for pictures drawn into pictures ---
const flat = new THREE.PlaneGeometry(2, 2), still = new THREE.Camera();
const FLAT = 'out vec2 at; void main(){ at=position.xy*.5+.5; gl_Position=vec4(position.xy,0.,1.); }';
function pass(fragmentShader, uniforms, more = {}) {
    const scene = new THREE.Scene(), material = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, uniforms, vertexShader: FLAT, depthTest: false, depthWrite: false, blending: THREE.NoBlending, ...more,
        fragmentShader: `precision highp sampler2D; precision highp sampler3D;\nin vec2 at; out vec4 o;\n${fragmentShader}` });
    const mesh = new THREE.Mesh(flat, material); mesh.frustumCulled = false; scene.add(mesh);
    return { scene, material, u: uniforms, draw(target, layer = 0) { const was = renderer.getRenderTarget(); renderer.setRenderTarget(target, layer); renderer.render(scene, still); renderer.setRenderTarget(was); } };
}
function volume(w, h, d, how) {
    const v = new THREE.WebGL3DRenderTarget(w, h, d); Object.assign(v.texture, { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, wrapR: THREE.ClampToEdgeWrapping, generateMipmaps: false }, how); v.depthBuffer = false;
    return v;
}

// A picture looked up along a curve that keeps its edges sharp (Catmull-Rom), however often it is done
export const SHARP = `vec4 sharp(sampler2D m,vec2 uv){ vec2 size=vec2(textureSize(m,0)), s=uv*size, t=floor(s-.5)+.5, f=s-t, a=f*(-.5+f*(1.-.5*f)), b=1.+f*f*(-2.5+1.5*f), c=f*(.5+f*(2.-1.5*f)), e=f*f*(-.5+.5*f), g=b+c; vec2 l=(t-1.)/size, k=(t+c/g)/size, r=(t+2.)/size;
  return (textureLod(m,vec2(k.x,l.y),0.)*g.x*a.y+textureLod(m,vec2(l.x,k.y),0.)*a.x*g.y+textureLod(m,k,0.)*g.x*g.y+textureLod(m,vec2(r.x,k.y),0.)*e.x*g.y+textureLod(m,vec2(k.x,r.y),0.)*g.x*e.y)/(g.x*a.y+a.x*g.y+g.x*g.y+e.x*g.y+g.x*e.y); }`;

// --- Noise ---
// Round heads with creases between them, small ones on big ones (r: big, g: finer), and two smooth ones. It repeats without a seam
const GRAINS = `uniform float slice;
uvec3 stir(uvec3 v){ v=v*1664525u+1013904223u; v.x+=v.y*v.z; v.y+=v.z*v.x; v.z+=v.x*v.y; v^=v>>16u; v.x+=v.y*v.z; v.y+=v.z*v.x; v.z+=v.x*v.y; return v; }
vec3 any3(ivec3 c,int n,int s){ return vec3(stir(uvec3((c%n+n)%n+s*57)))/4294967295.; }
float heads(vec3 p,int n,int s){ p*=float(n); ivec3 i=ivec3(floor(p)); vec3 f=fract(p); float m=1.;
  for(int k=0;k<27;k++){ ivec3 g=ivec3(k%3,(k/3)%3,k/9)-1; vec3 r=vec3(g)+any3(i+g,n,s)-f; m=min(m,dot(r,r)); } return 1.-m; }
float lean(ivec3 c,int n,int s,vec3 f){ return dot(any3(c,n,s)*2.-1.,f); }
float soft(vec3 p,int n,int s){ p*=float(n); ivec3 i=ivec3(floor(p)); vec3 f=fract(p), u=f*f*f*(f*(f*6.-15.)+10.); const ivec2 e=ivec2(0,1);
  return mix(mix(mix(lean(i,n,s,f),lean(i+e.yxx,n,s,f-vec3(e.yxx)),u.x),mix(lean(i+e.xyx,n,s,f-vec3(e.xyx)),lean(i+e.yyx,n,s,f-vec3(e.yyx)),u.x),u.y),
             mix(mix(lean(i+e.xxy,n,s,f-vec3(e.xxy)),lean(i+e.yxy,n,s,f-vec3(e.yxy)),u.x),mix(lean(i+e.xyy,n,s,f-vec3(e.xyy)),lean(i+e.yyy,n,s,f-vec3(e.yyy)),u.x),u.y),u.z); }
void main(){ vec3 p=vec3(at,slice);
  o=vec4(.60*heads(p,4,1)+.27*heads(p,9,2)+.13*heads(p,18,3), .56*heads(p,7,4)+.28*heads(p,15,5)+.16*heads(p,30,6),
    .5+.62*soft(p,4,7)+.31*soft(p,8,8)+.16*soft(p,16,9), .5+.62*soft(p,3,10)+.31*soft(p,7,11)+.16*soft(p,15,12)); }`;
let grains = null;
function* makeGrains() {
    if (grains) return grains;
    const v = volume(GRAIN, GRAIN, GRAIN, { wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, wrapR: THREE.RepeatWrapping, minFilter: THREE.LinearMipmapLinearFilter }), p = pass(brief(GRAINS), { slice: { value: 0 } });
    const ready = renderer.compileAsync(p.scene, still); yield ready;
    for (let i = 0; i < GRAIN; i++) { p.u.slice.value = (i + .5) / GRAIN; p.draw(v, i); if (i % 8 === 7) yield; }
    const gl = renderer.getContext(); renderer.state.activeTexture(gl.TEXTURE0); renderer.state.bindTexture(gl.TEXTURE_3D, renderer.properties.get(v.texture).__webglTexture); gl.generateMipmap(gl.TEXTURE_3D); renderer.state.unbindTexture();
    ready.then(() => p.material.dispose()); yield;   // three.js still asks after it if nobody waited
    return grains = v;
}

// --- The big forms ---
// Small near you and wider further out, so the whole land fits in one small picture. up: the lowest and the highest place in it
const PLACE = `uniform vec2 up; const float NEAR=12., WIDE=3.75;
vec3 placed(vec3 p){ vec2 q=p.xz/NEAR, s=log(abs(q)+sqrt(q*q+1.))*sign(q)/WIDE; return vec3(s*.5+.5,(p.y-up.x)/(up.y-up.x)); }
vec3 found(vec3 s){ vec2 q=(s.xy*2.-1.)*WIDE; q=.5*(exp(q)-exp(-q))*NEAR; return vec3(q.x,mix(up.x,up.y,s.z),q.y); }`;
const SHADE = `uniform sampler3D raw; uniform vec3 sun; uniform float slice;
float d(vec3 p){ return textureLod(raw,placed(p),0.).r; }
void main(){ vec3 p=found(vec3(at,slice)); vec4 f=texture(raw,vec3(at,slice)); float deep=0., t=2.6, sky=0., all=0.;
  for(int i=0;i<30;i++){ vec3 q=p+sun*t; if(q.y>up.y) break; float h=.9+t*.055; deep+=clamp(.35-d(q)/(1.+t*.03),0.,1.)*h; t+=h; }
  for(int i=0;i<15;i++){ float a=float(i%5)*2.5133+float(i/5), r=3.2*pow(2.1,float(i/5)); vec3 v=normalize(vec3(cos(a),i%5==0?2.:.55,sin(a))); float w=i%5==0?1.6:1.; sky+=w*clamp(.5+d(p+v*r)/(r*.8),0.,1.); all+=w; }
  o=vec4(f.r,exp(-deep*.42),sky/all,f.a); }`;
function* makeForms(shape, uniforms, sun, up) {
    const [w, h, d] = FORM, raw = volume(w, h, d, { type: THREE.HalfFloatType }), out = listed(volume(w, h, d, { type: THREE.HalfFloatType }));
    const first = pass(brief(`${PLACE}\nuniform float slice; uniform sampler3D grains;\n${shape}\nvoid main(){ vec2 s=shape(found(vec3(at,slice))); o=vec4(clamp(s.x,-16.,16.),0.,0.,s.y); }`), { ...uniforms, up: { value: up }, slice: { value: 0 } });
    const then = pass(brief(PLACE + SHADE), { raw: { value: raw.texture }, sun: { value: sun }, up: { value: up }, slice: { value: 0 } });
    const ready = Promise.all([first, then].map(p => renderer.compileAsync(p.scene, still))); yield ready;
    for (const [p, into] of [[first, raw], [then, out]]) { for (let i = 0; i < d; i++) { p.u.slice.value = (i + .5) / d; p.draw(into, i); if (i % 3 === 2) yield; } ready.then(() => p.material.dispose()); }
    raw.dispose();
    return out;
}

// --- What your finger drew ---
// A map of the directions round you. r: how far the cloud is open there (below 0 it is heaped up), g and b: how the air moves, to the east and up, in radians a second, a: warmth your hand left
const WAY = 'vec2 mapped(vec3 v){ return vec2(atan(v.x,-v.z)*.15915494+.5,asin(clamp(v.y,-1.,1.))*.31830989+.5); }';
const DRAW = `uniform sampler2D from; ${SHARP} uniform vec3 tip, tail, push, wind; uniform vec2 brush; uniform float dt, time, heal, keep, calm, shear; uniform sampler3D grains; ${WAY}
const mat3 ASLANT=mat3(.36,.48,-.8,-.8,.6,0.,.48,.64,.6);   // noise has a grain along its axes, which would show as corners if you looked straight along one
void main(){ float yaw=(at.x-.5)*6.2831853, up=(at.y-.5)*3.14159265, c=max(cos(up),.2); vec3 v=vec3(sin(yaw)*cos(up),sin(up),-cos(yaw)*cos(up)), e=vec3(cos(yaw),0.,sin(yaw)), n=cross(e,v);
  // Most of the sky has nothing drawn in it, nor anywhere near
  vec4 here=texture(from,at)*keep, most=abs(here); vec2 px=1./vec2(textureSize(from,0)); for(int i=0;i<4;i++) most=max(most,abs(texture(from,at+px*vec2(i%2*4-2,i/2*4-2)))*keep);
  vec3 a=tip-tail; float k=clamp(dot(v-tail,a)/max(dot(a,a),1e-8),0.,1.), r=length(v-tail-a*k)/brush.y; if(max(max(most.r,most.a),max(most.g,most.b))<.003&&(brush.x<=0.||r>3.5)){ o=vec4(0.); return; }
  // Air runs round the hills of a slowly changing landscape, so that it curls and never piles up. It does so everywhere: if it stood still outside what you drew, the edges would be stuck and turn square
  float h=.032; vec3 w=v*1.1+vec3(0.,time*.006,0.);
  #define ROLL(q) (textureLod(grains,ASLANT*(q),0.).b+.5*textureLod(grains,(q)*ASLANT*2.3+.3,0.).a)
  vec2 slope=vec2(ROLL(w+e*h)-ROLL(w-e*h),ROLL(w+n*h)-ROLL(w-n*h))/(2.*h);
  vec2 air=here.gb+vec2(-slope.y,slope.x)*.0105;
  vec3 blown=(wind-v*dot(wind,v))*abs(v.y); if(shear>0.){ float lane=dot(v.xz,normalize(vec2(-wind.z,wind.x)))/max(abs(v.y),.06); blown*=1.+shear*(textureLod(grains,vec3(lane*1.3,.37,time*.01),0.).b+.6*textureLod(grains,vec3(lane*4.1,.81,time*.01),0.).a-.8); } air+=vec2(dot(blown,e),dot(blown,n));   // and the wind takes it along, faster where the layer of cloud is nearer to you. Some lanes of it run ahead of others, which draws things out into threads
  ${reducedMotion ? 'air=here.gb;' : ''}   // with Reduce Motion nothing but your finger moves it
  vec2 back=at-air*dt*vec2(1./c,1.)*vec2(.15915494,.31830989); vec4 mild=textureLod(from,back,0.), low=mild, high=mild;
  for(int i=0;i<4;i++){ vec4 q=textureLod(from,back+px*1.5*vec2(i%2*2-1,i/2*2-1),0.); low=min(low,q); high=max(high,q); }
  vec4 s=clamp(mix(sharp(from,back),mild,.25),low,high);   // never more than what was there, or the sharp edges would ring
  vec2 soft=vec2(0.); for(int i=0;i<4;i++) soft+=textureLod(from,back+px*3.*vec2(i%2*2-1,i/2*2-1),0.).gb*.25; s.gb=mix(s.gb,soft,.5);   // air drags along the air beside it
  s*=keep; s.r*=exp(-dt/heal); s.r-=sign(s.r)*min(abs(s.r),dt*.005); s.gb*=exp(-dt*calm); s.a*=exp(-dt/3.2);
  if(brush.x>0.){ r*=.58+.5*textureLod(grains,v*2.9,0.).b+.35*textureLod(grains,v*5.3+.4,0.).a; float fast=length(push);
    float hole=exp(-r*r*r*r*.9)*brush.x, rim=exp(-(r-1.5)*(r-1.5)*8.)*.5*brush.x*(1.-smoothstep(-.1,.25,s.r));
    s.r=max(s.r-rim*min(1.,dt*16.),mix(s.r,max(s.r,hole),1.-exp(-dt*70.)));
    vec3 o=v-tip; vec2 q=vec2(dot(o,e),dot(o,n)), m=vec2(dot(push,e),dot(push,n)); float l=length(q)/brush.y;
    // The air goes along with your finger and streams back past it on both sides
    vec2 f=fast>1e-4?m/fast:vec2(0.); float x=dot(q,f)/brush.y, y=dot(q,vec2(-f.y,f.x))/brush.y, near=exp(-l*l*.55);
    s.gb=mix(s.gb,(min(fast,1.6)*.42*(f*(1.-.9*y*y)+vec2(-f.y,f.x)*.9*x*y)+q/brush.y*.05*min(1.,fast*5.)*exp(-l*l*.3)),near*(1.-exp(-dt*10.))*brush.x);
    s.a=max(s.a,exp(-l*l*.7)*brush.x); }
  o=any(equal(floatBitsToUint(s)&0x7f800000u,uvec4(0x7f800000u)))?vec4(0.):clamp(s,-4.,4.); }`;

// --- The march ---
// A world's own glsl gives: `float cloud(vec3 p, float far, float base, vec4 f, int fine)` (the distance to the cloud, f being the big forms there and base how far they are, with your hole in them; fine: how many sizes of billow are wanted, 0 to 2),
// `void further(vec3 p, inout vec4 f)` (forms too far off or too fine for that picture),
// `vec3 lit(vec3 p, vec3 ray, float far, vec4 f, float tau, float d, float base, vec4 hand)` (its light; hand: what your finger drew there) and `vec3 haze(vec3 ray)`, `float clear(vec3 ray, float t)` (the air, and how much gets through it)
const MARCH = `uniform sampler3D forms, grains; uniform sampler2D drawn; uniform mat3 turn; uniform vec3 eye, sun; uniform vec4 screen; uniform float time, touched, frame, reach; uniform vec2 deep; uniform vec4 lamp[LAMPS]; uniform vec3 lampHue[LAMPS];
${PLACE}${WAY}
void further(vec3 p,inout vec4 f);
vec4 opening(vec3 v){ return touched>0.?textureLod(drawn,mapped(v),0.):vec4(0.); }
float cloud(vec3 p,float far,float base,vec4 f,int fine);
// Light from the lamps, with one look towards each for what stands in between. The first is at your finger, in front of the cloud; the others are inside it and shine through, held back where they are brightest so that the folds of the cloud still show
vec3 lamplight(vec3 p,float far,float base,vec4 f){ vec3 sum=vec3(0.); for(int i=0;i<LAMPS;i++){ vec4 a=lamp[i]; if(a.w<=0.) continue; vec3 v=a.xyz-p; float r=length(v), k=r/a.w; if(k>2.6) continue;
  float h=min(a.w*.16,r*.6); vec3 light=lampHue[i]*exp(-k*k*.9)/(.16+k*k)*.16; if(i>0) light/=1.+.4*light.b; sum+=light*(i==0?.12+.88*exp(-max(0.,-cloud(p+v/r*h,far,base,f,1))*1.3):.4+2.*exp(-max(0.,-cloud(p+v/r*h*.6,far,base,f,1))*.7))*smoothstep(2.6,2.,k); } return sum/(1.+.16*max(sum.r,sum.b)); }
// Sunlight scattered towards you: once, and what is left of it after many times. tau: how much cloud it came through, c: the cosine of how far you look from the Sun
float lobe(float c,float g){ float q=1.+g*g-2.*g*c; return (1.-g*g)/(q*sqrt(q)); }
float scatter(float tau,float c){ float s=0., a=1., b=1., e=1.; for(int i=0;i<3;i++){ s+=a*exp(-tau*b)*(.62*lobe(c,.78*e)+.38*lobe(c,-.22*e)); a*=.56; b*=.30; e*=.5; } return s; }
// How open the cloud is that way, for the light that comes from everywhere
float openness(vec3 p,vec3 way,float far,float base,vec4 f){ return exp(-max(0.,-cloud(p+way*(.7+far*.008),far,base+way.y*.5,f,1))*1.15); }
vec4 form(vec3 p){ vec4 f=textureLod(forms,placed(p),0.); further(p,f); return f; }`;
const WALK = `
// Your hole: the first so many kilometres of cloud along your sight are gone, or it bulges towards you. What sticks out of the big forms belongs to them, so it is measured from HULL outside them
const float HULL=4.5;
float holed(float d, float open, float gone, float t){ return max(d+min(open,0.)*(3.+t*.07),open>0.?HULL*smoothstep(0.,.6,open)+open*(deep.x+t*deep.y)-gone:-99.); }
void main(){
  vec2 px=(floor(gl_FragCoord.xy)*2.+screen.zw+.5)/screen.xy; vec3 ray=normalize(turn*vec3(px*2.-1.,-1.));
  float j=fract(52.9829189*fract(dot(gl_FragCoord.xy+5.588238*mod(frame,64.),vec2(.06711056,.00583715))));
  vec2 ends=(up.yx-eye.y)/(abs(ray.y)<1e-4?1e-4:ray.y); float t=max(0.,min(ends.x,ends.y)), last=min(reach,max(ends.x,ends.y));
  // Thin sheets tear into long level wisps. Cut straight, they would end like bricks
  vec3 torn=ray; if(TORN>0.&&touched>0.){ vec3 q=ray*vec3(1.7,13.,1.7)+vec3(0.,time*.004,0.); torn+=vec3(-ray.z,0.,ray.x)*TORN*(textureLod(grains,q,0.).b-.5+.6*(textureLod(grains,q*2.3+.4,0.).a-.5)); }
  vec4 hand=opening(torn); float open=hand.r, gone=0., near=HULL, T=1., mass=0., depth=0.; vec3 sum=vec3(0.), c=vec3(0.);
  t+=j*(.1+t*.008);
  for(int i=0;i<STEPS;i++){
    if(t>last||T<.012) break;
    vec3 p=eye+ray*t; vec4 f=form(p); float base=holed(f.r,open,gone,t), d=cloud(p,t,base,f,2), edge=.045+t*.0022, ds=max(d*.82,(.07+t*.0048)*STRIDE*(.7+.6*j));
    if(d<0.){
      float rho=min(1.,-d/edge)*DENSE;
      if(T>.28){ float tau=0., l=.18+t*.004, k=0.;
      for(int s=0;s<LIGHTS;s++){ k+=l; vec3 q=p+sun*k; vec4 g=form(q); float o=open,w=gone; if(touched>0.){ vec3 v=q-eye; float a=length(v); o=opening(v/a).r; w=gone+a-t; }
        tau+=min(1.,max(0.,-cloud(q,t,holed(g.r,o,w,t),g,s<2?1:0)/(edge+l*.45)))*l*DENSE; l*=2.3; }
        c=lit(p,ray,t,f,tau,d,base,hand); }   // what lies deeper hardly shows, and looks the same
      ds*=1.+1.6*(1.-T);
      float thin=exp(-rho*ds), part=T*(1.-thin); sum+=part*c; mass+=part; depth+=part*t; T*=thin;
    }
    if(open!=0.&&f.r>HULL) ds=min(ds,f.r-HULL+.4);   // not past the place where the hole begins
    gone+=f.r<=0.?ds:max(0.,near-f.r); near=min(f.r,HULL);   // on the way in only what you came nearer counts, however flat you look along it
    t+=ds;
  }
  if(mass>0.){ float a=clear(ray,depth/mass); sum=sum*a+haze(ray)*mass*(1.-a); }
  o=vec4(sum,T<.012?0.:T);
}`;
// Each point of the whole picture is the average of what has been seen that way lately, as far as that still fits what is there now
const GATHER = `uniform sampler2D now, before; uniform mat3 turn, was; uniform vec4 screen; uniform vec3 moved; uniform float fresh;
void main(){
  vec2 px=floor(gl_FragCoord.xy), low=floor(px*.5); ivec2 most=textureSize(now,0)-1; vec4 sum=vec4(0.), m=vec4(0.), m2=vec4(0.); float all=0., near=0.;
  for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){ vec2 n=low+vec2(x,y); vec4 c=texelFetch(now,clamp(ivec2(n),ivec2(0),most),0); vec2 d=n*2.+screen.zw-px; float w=exp(-dot(d,d)*mix(.42,.16,min(1.,fresh*3.))); sum+=c*w; all+=w; near=max(near,w); m+=c; m2+=c*c; }
  vec4 c=sum/all; m/=9.; vec4 dev=sqrt(max(m2/9.-m*m,0.))*1.35+.004;
  // On the way down your eyes do move, and most of what they see is some 45 km away
  vec3 v=was*(normalize(turn*vec3((px+.5)/screen.xy*2.-1.,-1.))*45.+moved); vec2 uv=v.xy/-v.z*.5+.5; bool lost=v.z>=0.||any(lessThan(uv,vec2(0.)))||any(greaterThan(uv,vec2(1.)))||fresh>.99;
  vec4 h=clamp(texture(before,uv),m-dev,m+dev); o=lost?c:mix(h,c,max(fresh,mix(.05,.30,near)));
  if(any(equal(floatBitsToUint(o)&0x7f800000u,uvec4(0x7f800000u)))) o=vec4(0.,0.,0.,1.);
}`;
// Laid over the sky, drawn larger
const LAY = `uniform sampler2D picture; uniform vec2 whole; ${SHARP}
void main(){ vec4 v=sharp(picture,gl_FragCoord.xy/whole); o=vec4(max(v.rgb,0.),clamp(v.a,0.,1.)); }`;

// For the skies: what the clouds hide completely need not be worked out. `over` is what makeClouds gives back
export const COVERED = 'uniform sampler2D over; uniform vec2 whole; bool covered(){ return textureLod(over,gl_FragCoord.xy/whole,0.).a<.0005; }\n';

// For the skies: fine points of light all round you, none of them stretched. how: how finely the sky is divided, much: how many of the divisions have one, size: higher is smaller, own: two random numbers of its own
export const POINTS = `float points(vec3 ray,float how,float much,float size,out vec2 own){ vec3 q=ray*how, c=floor(q); own=vec2(hash21(c.xy+c.z*17.3),hash21(c.yz+c.x*31.7+5.)); if(own.x>much) return 0.; vec3 m=normalize(c+.5+.5*(vec3(own.x/much,own.y,fract(own.y*57.))-.5))*how, k=abs(m-c-.5), o=m-q; if(max(k.x,max(k.y,k.z))>.36) return 0.; return exp(-dot(o,o)*size); }`;
// A globe in the direction m, lit by the Sun as it really would be there. xyz: which way its ground faces, a: how much of it this point covers
export const GLOBE = `vec4 globe(vec3 ray,vec3 m,float size){ float b=dot(ray,m); vec3 o=(ray-m*b)/sin(size); float r=length(o), aa=fwidth(r)+1e-5; if(b<0.||r>1.+aa) return vec4(0.); return vec4(normalize(o-m*sqrt(max(0.,1.-r*r))),1.-smoothstep(1.-aa,1.+aa*.3,r)); }`;

/* The map of what your finger draws in the air, by itself. brush: how wide your finger is, in radians, heal: how many seconds it takes to close again. wind: what carries it off (kilometres a second, for each one of height between you and that layer),
   shear: how unevenly, calm: how soon the air there rests, moving: it only draws while it moves.
   Gives back: drawn and touched (for shaders), noise (round heads in r and g, soft hills in b and a), rub (how loudly your finger goes through cloud, if there is any below that height), arrive (to be called whenever you land), update(dt, time) and warm */
export function* makeTrace(world, { brush = .058, heal = 13, wind = new THREE.Vector3(), shear = 0, calm = 1.1, moving = false }) {
    const noise = yield* makeGrains(), map = () => listed(new THREE.WebGLRenderTarget(...DRAWN, { ...half, wrapS: THREE.RepeatWrapping })), maps = [map(), map()], drawn = { value: maps[0].texture }, touched = { value: 0 }, keep = { value: 0 };
    const pen = pass(DRAW, { from: { value: null }, grains: { value: noise.texture }, tip: { value: new THREE.Vector3(0, 0, -1) }, tail: { value: new THREE.Vector3(0, 0, -1) }, push: { value: new THREE.Vector3() }, brush: { value: new THREE.Vector2(0, brush) }, dt: { value: 0 }, time: { value: 0 }, heal: { value: heal }, keep, wind: { value: wind }, shear: { value: shear }, calm: { value: calm } });
    yield renderer.compileAsync(pen.scene, still);
    const { finger } = world, u = pen.u, tail = new THREE.Vector3(); let pressed = 0, left = 0;
    return {
        noise: noise.texture, drawn, touched,
        rub: top => finger.touching && finger.ray.y < top ? .5 * clamp(finger.speed / 1.6) ** .6 : 0,
        warm: () => { u.from.value = maps[0].texture; pen.draw(maps[1]); },
        arrive() { left = keep.value = pressed = 0; },   // another visit: nothing is drawn yet
        update(dt, time) {
            pressed = damp(pressed, finger.touching ? 1 : 0, finger.touching ? 16 : 9, dt);
            if (finger.touching && u.brush.value.x === 0) tail.copy(finger.ray);
            u.tail.value.copy(tail); u.tip.value.copy(finger.ray); if (finger.touching) u.push.value.lerp(tail.subVectors(finger.ray, tail).divideScalar(Math.max(dt, 1e-3)).clampLength(0, 3), 1 - Math.exp(-dt * 20)); tail.copy(finger.ray);
            u.brush.value.x = pressed < .02 ? 0 : moving ? pressed * clamp(1.6 - finger.still * 4) : pressed; left = finger.touching ? heal * 4 : Math.max(0, left - dt);
            touched.value = left > 0 ? 1 : 0; if (!left && keep.value) return;
            u.time.value = time; u.dt.value = dt; u.from.value = maps[0].texture; pen.draw(maps[1]); maps.reverse(); drawn.value = maps[0].texture; keep.value = 1;
        },
    };
}

const OFFSETS = [[0, 0], [1, 1], [1, 0], [0, 1]], LAMPS = 5;   // the order in which each 2x2 points are done
/* Builds the clouds of one world. shape: glsl `vec2 shape(vec3 p)`, the distance to the big forms and how billowy they are. look: the glsl described at MARCH. up: the lowest and highest place with cloud. reach: how far you can see it. sharp, steps and lights: the size of the picture, how many steps along each sight and towards the Sun, which is what it costs. dense: how thick the cloud is. deep: how much cloud your finger takes away, close to you and more for each kilometre further off. stride: longer steps for softer clouds. torn: above 0 the edges of a hole are ragged, for thin sheets of cloud. finger: what makeTrace takes.
   Gives back what makeTrace does, and lamps and hues (lights inside the cloud: where and how far they reach, 0 for none, and their colours) */
export function* makeClouds(world, { shape, look, up, uniforms = {}, air = '', reach = 330, deep = [1.2, .085], sharp = .5, steps = 86, lights = 4, dense = 3.8, stride = 1, torn = 0, finger = {} }) {
    const { site, group } = world, trace = yield* makeTrace(world, finger), grains = { value: trace.noise }, forms = yield* makeForms(shape, { ...uniforms, grains }, site.sun, new THREE.Vector2(...up));
    const phone = matchMedia('(pointer: coarse)').matches, scale = phone ? .46 : sharp;
    const now = listed(new THREE.WebGLRenderTarget(4, 4, half)), past = [0, 1].map(() => listed(new THREE.WebGLRenderTarget(8, 8, half)));
    const turn = { value: new THREE.Matrix3() }, was = { value: new THREE.Matrix3() }, screen = { value: new THREE.Vector4(8, 8, 0, 0) }, time = { value: 0 };
    const lamps = Array.from({ length: LAMPS }, () => new THREE.Vector4()), hues = Array.from({ length: LAMPS }, () => new THREE.Vector3(1, 1, 1));
    const shared = { ...uniforms, forms: { value: forms.texture }, grains, drawn: trace.drawn, time, sun: { value: site.sun }, eye: { value: new THREE.Vector3() }, touched: trace.touched, lamp: { value: lamps }, lampHue: { value: hues } };
    const march = pass(brief(MARCH + air + look + WALK), { ...shared, turn, screen, up: { value: new THREE.Vector2(...up) }, frame: { value: 0 }, reach: { value: reach }, deep: { value: new THREE.Vector2(...deep) } }, { defines: { STEPS: phone ? Math.round(steps * .7) : steps, LIGHTS: lights, LAMPS, DENSE: dense.toFixed(2), STRIDE: stride.toFixed(2), TORN: torn.toFixed(2) } });
    const gather = pass(GATHER, { now: { value: now.texture }, before: { value: null }, turn, was, screen, moved: { value: new THREE.Vector3() }, fresh: { value: 1 } });
    const whole = { value: new THREE.Vector2() }, lay = pass(LAY, { picture: { value: past[0].texture }, whole }, { transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.SrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor });
    const sheet = lay.scene.children[0]; sheet.renderOrder = 1; group.add(sheet);
    yield Promise.all([march, gather].map(p => renderer.compileAsync(p.scene, still)));

    const fit = () => {
        const size = renderer.getDrawingBufferSize(whole.value), w = Math.round(size.x * scale / 2), h = Math.round(size.y * scale / 2);
        if (now.width === w && now.height === h) return false;
        now.setSize(w, h); for (const p of past) p.setSize(w * 2, h * 2); screen.value.set(w * 2, h * 2, 0, 0);
        return true;
    };
    let frame = 0, landed = true;
    const face = new THREE.Matrix3(), lens = new THREE.Matrix3(), eyeWas = new THREE.Vector3(1e9);
    function update(dt, t, camera) {
        const fresh = fit() || landed; landed = false; time.value = t; trace.update(dt, t);
        const tall = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)); face.setFromMatrix4(camera.matrixWorld); lens.set(tall * camera.aspect, 0, 0, 0, tall, 0, 0, 0, 1);
        turn.value.multiplyMatrices(face, lens); shared.eye.value.copy(camera.position).multiplyScalar(KM);
        const o = OFFSETS[frame % 4]; screen.value.z = o[0]; screen.value.w = o[1]; march.u.frame.value = frame++; march.draw(now);
        gather.u.before.value = past[0].texture; gather.u.moved.value.subVectors(shared.eye.value, eyeWas); gather.u.fresh.value = fresh ? 1 : clamp(gather.u.moved.value.length() * 1.5); eyeWas.copy(shared.eye.value);
        gather.draw(past[1]); past.reverse(); lay.u.picture.value = past[0].texture; was.value.copy(turn.value).invert();
    }
    return { ...trace, over: { over: lay.u.picture, whole }, lamps, hues, update, arrive() { trace.arrive(); landed = true; }, warm: [() => { fit(); trace.warm(); }, () => march.draw(now), () => { gather.u.before.value = past[0].texture; gather.draw(past[1]); }] };
}
