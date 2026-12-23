// hand.js — draws your hand as a window cut out of the night, and works out where it is in space.
//
// Inside its outline there is another, deeper sky, which stays where it is while the hand moves over it. A thin rim of
// light runs round it, as round an eclipse, and what lies behind bends at its edge. The bones are a constellation.
// It is painted once a frame into two small pictures of its own, only as big as the hand: its light with how much it
// hides, and how far it bends the view. The last pass (GRADE in shaders.js) lays them over everything else.
// It is a lantern too: main.js passes `palm` to the shaders of the worlds, which light up near it.

import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { brief } from './shaders.js';
import { scene, camera, early, renderer, grade } from './scene.js';
import { state } from './state.js';
import { pointer } from './interaction.js';
import { worlds, sun, sky } from './bodies.js';
import { onUI } from './ui.js';
import { clamp, damp, mix, reducedMotion } from './helpers.js';

const APPEAR = 1 / 3;                // seconds it takes to come or go
const FOLLOW = 45, REST = 10;        // how closely it follows a webcam hand, per second: tightly when it moves, loosely when it only trembles, so a hand held still is still
const SMOOTH_DEEP = 14;              // the camera's guess at depth shakes more, so that follows less
const NEARBY = .25;                  // a hand lost for a moment that comes back this close is still the same one
const DEEP = 1.4;                    // how much of the camera's guess at depth to believe
const WRIST = .8;                    // how far the arm goes on past the wrist before it has faded away, in palm lengths
const STEP = 128;                    // the hand's pictures grow in steps of this many pixels, so they aren't made anew all the time
const RING = .5;                     // seconds the ring takes to open when you let go
const DUST = 900, DUST_LIFE = 1.1, FAST = 1.1;   // grains, seconds they hang, and how fast your hand has to go to shed any, in screen heights per second

export const joints = Array.from({ length: 21 }, () => new THREE.Vector3());   // where every joint is in space, in MediaPipe's order (4, 8, 12, 16 and 20 are the fingertips)
export const palm = new THREE.Vector3();
export let handAlpha = 0;            // fades in and out as the hand comes and goes

const uniforms = {
    J: { value: Array.from({ length: 21 }, () => new THREE.Vector3()) },   // the joints in pixels of the picture, from the bottom left. z is towards you
    arm: { value: new THREE.Vector3() },               // where the arm has faded away
    origin: { value: new THREE.Vector2() },            // the bottom left corner of the hand's own picture
    reach: { value: new THREE.Vector4() },             // the part of it there is anything in: left, bottom, right, top
    S: { value: 100 }, px: { value: 1 },               // how long the palm is; and one point of the screen, in pixels
    screen: { value: new THREE.Vector2(1, 1) },
    here: { value: 0 },                                // 0 to 1 as it comes
    light: { value: new THREE.Vector3() },             // where the Sun is on screen, in pixels, and how wide
    aim: { value: new THREE.Vector4() }, tip: { value: new THREE.Vector4() },   // the circles it clears for the world you aim at, and round the pointer: x, y, radius, how clear
    glow: { value: new THREE.Color() }, caught: { value: 0 },                   // that world's colour, and how much of it your fingertips have caught
    spark: { value: new THREE.Vector4() },             // between thumb and first finger: x, y, how close they are, and how fiercely it burns
    ring: { value: new THREE.Vector4() },              // the ring it leaves: x, y, radius, brightness
    torch: { value: 0 },                               // how much of the Sun shines through your hand
    slide: { value: new THREE.Vector2() },             // how far the sky has moved as you looked round, in pixels
    time: { value: 0 }, milkyWay: { value: null },
};

const material = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3, uniforms, depthTest: false, depthWrite: false,
    vertexShader: `void main(){ gl_Position=vec4(position.xy,0.,1.); }`,
    fragmentShader: brief(`precision highp float;
layout(location=0) out vec4 outLight; layout(location=1) out vec4 outBend;
uniform vec3 J[21], arm, light, glow; uniform vec4 reach, aim, tip, spark, ring; uniform vec2 origin, screen, slide;
uniform float S, px, here, caught, torch, time; uniform sampler2D milkyWay;
const vec3 STARLIGHT=vec3(1.,.93,.82), EMBER=vec3(1.,.47,.13);
// How thick the hand is at every joint, in palm lengths
const float R[21]=float[21](.2,.19,.132,.112,.086, .112,.102,.092,.074, .114,.105,.094,.076, .110,.100,.090,.072, .098,.086,.077,.063);

vec3 h3(vec2 p){ vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973)); q+=dot(q,q.yxz+33.33); return fract((q.xxy+q.yzz)*q.zyx); }

// One bone and the flesh round it. How far outside it p is, and: a = which way is out (xy), how high the flesh stands towards you (z), how high the bone (w); b = how far along (x), how far off the bone as a share of the flesh (y), how thick it is there (z), how long it is as a share of that (w)
float limb(vec2 p,vec3 from,vec3 to,float r0,float r1,out vec4 a,out vec4 b){
  vec2 d=to.xy-from.xy,q=p-from.xy; float s=clamp(dot(q,d)/(dot(d,d)+1e-3),0.,1.); q-=d*s;
  float l=length(q),r=mix(r0,r1,s)*S,z=mix(from.z,to.z,s),deep=sqrt(max(r*r-l*l,0.));
  a=vec4(q/max(l,1e-3),z+deep,z); b=vec4(s,l/r,deep*2.,length(d)/r); return l-r; }
// The bone in it, from x0 to x1 along: slim in the middle and rounded at the ends. 1 = bone
float bone(vec4 b,float x0,float x1){ float t=abs(b.x-(x0+x1)*.5)/((x1-x0)*.5); vec2 q=vec2(b.y-.20-.17*t*t*t,(t-1.)*(x1-x0)*.5*b.w)+.18; return smoothstep(.12,-.12,length(max(q,0.))+min(max(q.x,q.y),0.)-.18-.02); }
// Joins two shapes with a soft crease k wide
void join(inout float d,inout vec4 a,float e,vec4 b,float k){ float h=clamp(.5+.5*(d-e)/k,0.,1.); d=mix(d,e,h)-k*h*(1.-h); a=mix(a,b,h); }

// Stars, one to a square of the grid, each a round point a pixel or so across. They come out one after another as the hand arrives
float stars(vec2 p,float cell,float many,float wide,vec2 seed){
  vec2 g=p/(cell*px),i=floor(g); vec3 h=h3(mod(i,2048.)+seed); if(h.z>many) return 0.;
  float k=h.z/many,b=pow(1.-k,5.)*1.9+.16; vec2 o=(g-i-.22-.56*h.xy)*cell; float r=dot(o,o)/(wide*wide*(.55+b*.45));
  return b*exp(-r)*smoothstep(k,k+.12,here*1.13); }
// The sky inside: wider than the one outside, and lined up with the heart of the Milky Way. That lies over it in bands,
// each fading into the dark before the next, so there is always some of it in your hand
vec3 sky(vec2 p,vec2 lens){
  vec2 q=p-slide,m=((p+lens-screen*.5)-slide*vec2(1.,.4))/screen.y*1.35;
  m=vec2(m.x*.80-m.y*.60,m.x*.60+m.y*.80); float row=floor(m.y/.44+.5),lat=m.y-row*.44,l=m.x+row*.83;
  l=abs(mod(l+1.05,4.2)-2.1)-1.05;   // there and back again, along the brightest part
  float cb=cos(lat); vec3 g=vec3(cb*cos(l),-cb*sin(l),sin(lat));   // galactic
  vec3 e=vec3(dot(g,vec3(-.0548756,.4941094,-.8676661)),dot(g,vec3(-.8734371,-.4448296,-.1980764)),dot(g,vec3(-.4838350,.7469822,.4559838)));   // the map's own directions
  vec2 uv=vec2(.5-atan(e.y,e.x)*.15915494,.5+asin(clamp(e.z,-1.,1.))*.31830989);
  vec3 c=textureLod(milkyWay,uv,1.4).rgb; float y=dot(c,vec3(.3,.6,.1)),cloud=smoothstep(.02,.30,y)*(1.-smoothstep(.12,.22,abs(lat)));
  c=mix(vec3(y),c,1.6)*mix(vec3(.50,.68,1.45),vec3(1.06,.97,.92),smoothstep(.04,.34,y))*cloud*(.55+y*3.4); c/=1.+.7*dot(c,vec3(.33));
  vec3 s=stars(q,5.,.42,.58,vec2(3.))*vec3(.62,.74,1.)*.8+stars(q+slide*.1,10.,.5,.7,vec2(71.))*vec3(1.,.95,.88)*1.1+stars(q+slide*.22,27.,.5,.80,vec2(133.))*vec3(1.,.9,.76)*2.2;
  return c*here+s*(.55+.75*cloud)+vec3(.006,.008,.020)*here; }

// A fine line of light
float line(float d,float w){ d/=px; return exp(-d*d/(w*w)); }

void main(){
  outLight=outBend=vec4(0.); vec2 p=gl_FragCoord.xy+origin;
  if(p.x<reach.x||p.y<reach.y||p.x>reach.z||p.y>reach.w) return;

  // Every finger, then the palm: how far off, which way out, how high
  float D[6],along[6],fold[5]; vec4 A[6]; vec4 a,b; float marrow=0.;
  for(int f=0;f<5;f++){ int n=f*4+1; float d=1e5,most=0.; vec4 w=vec4(0.); float at=0.;
    for(int k=0;k<3;k++){ float e=limb(p,J[n+k],J[n+k+1],R[n+k],R[n+k+1],a,b); if(e<d) at=(float(k)+b.x)/3.; if(k==0){ d=e; w=a; } else join(d,w,e,a,.025*S);
      if(torch>0.){ most=max(most,k==0?b.z*smoothstep(.0,.5,b.x):b.z); marrow=max(marrow,bone(b,.05,.95)); } }
    D[f]=d; A[f]=w; along[f]=at; fold[f]=most; }
  float d=1e5; vec4 w=vec4(0.);
  vec3 K[4]; for(int f=0;f<4;f++) K[f]=mix(J[f*4+5],J[f*4+6],.30);   // the palm goes on a little past the knuckles, to where the fingers part
  for(int k=0;k<6;k++){ float e=k<4?limb(p,J[0],K[k],.21,.105,a,b):k==4?limb(p,J[1],K[0],.15,.1,a,b):limb(p,K[0],K[3],.1,.085,a,b); if(k==0){ d=e; w=a; } else join(d,w,e,a,.10*S);
    if(torch>0.&&k<4){ b.y*=1.35; marrow=max(marrow,.8*bone(b,.24,.86)); } }
  float e=limb(p,J[0],arm,.235,.26,a,b); join(d,w,e,a,.24*S); float armAt=b.x;
  D[5]=d; A[5]=w; along[5]=0.;

  // The outline of them all. Each finger runs softly into the palm, but never into the finger beside it
  float all=d,sum=0.; vec2 out2=w.xy,lean=vec2(0.); float top=-1e5,second=-1e5; int who=-1;   // lean = which way is out, turning smoothly from one finger to the next
  for(int f=0;f<6;f++){
    if(f<5){ float u=d; vec4 g=A[5]; join(u,g,D[f],A[f],(f==0?.16:.07)*S); float k=exp(-max(u,-S)/(.025*S+1.5*px)); lean+=g.xy*k; sum+=k; if(u<all){ all=u; out2=g.xy; } }
    if(D[f]<0.){ float h=A[f].z; if(h>top){ second=top; top=h; who=f; } else second=max(second,h); } }
  all/=clamp(length(out2),.4,1.); out2/=max(length(out2),1e-3); lean/=max(sum,1e-6);
  if(all>.3*S+12.*px&&spark.z+ring.w<=0.&&torch<=0.) return;   // empty sky, too far off for any of it to reach
  float inside=clamp(.5-all,0.,1.),gone=smoothstep(1.,.1,armAt);
  // It arrives from the wrist to the fingertips
  vec2 axis=J[9].xy-arm.xy; float up=dot(p-arm.xy,axis)/(dot(axis,axis)*1.7),come=smoothstep(up-.05,up+.25,here*1.35-.1);

  // Clear round what you aim at, and round the pointer
  vec2 q=p-aim.xy; float clear=1.-aim.w*(1.-smoothstep(aim.z,aim.z*1.12+5.*px,length(q)));
  q=p-tip.xy; clear*=1.-tip.w*(1.-smoothstep(tip.z*.55,tip.z,length(q)));

  vec3 c=vec3(0.); float hide=0.;
  // Which way the surface faces, for its thickness. A finger folded over the palm is a shape of its own, otherwise it is all one
  float folded=who<0||who>4?0.:smoothstep(.06*S,.3*S,A[who].w-A[5].w),r=clamp(1.+(folded>0.?mix(all,D[who],folded):all)/(.1*S),0.,1.);
  vec3 n=vec3((folded>0.?mix(out2,A[who].xy,folded):out2)*r,sqrt(max(1.-r*r,0.)));
  vec2 toSun=light.xy-p; float sunFar=length(toSun); toSun/=max(sunFar,1.);

  if(inside>0.){
    c=sky(p,-n.xy*r*r*.035*S);
    c*=1.-.45*pow(1.-n.z,2.);
    c+=STARLIGHT*(.018+.10*max(dot(n.xy,toSun),0.))*pow(1.-n.z,2.5)*here;   // the thickness of it, seen at its edges
    hide=.86*here;
  }

  // A finger in front of the rest of the hand: its edge is drawn and it throws a little shade
  float edge=0.,shade=1.; float facing=0.;
  if(who>=0) for(int f=0;f<5;f++){
    float behind=who==f?second:top; if(behind<-9e4) continue;
    float over=smoothstep(-.07*S,.03*S,A[f].w-behind)*smoothstep(.2,.6,along[f]); if(over<=0.) continue;
    float m=over*line(D[f],.62); if(m>edge){ edge=m; facing=dot(A[f].xy,toSun); }
    if(who!=f) shade=min(shade,1.-.62*over*exp(-max(D[f],0.)/(.055*S)));
  }
  c*=shade; c+=STARLIGHT*edge*(.16+.6*max(facing,0.))*inside*here;

  // The rim, brightest where it faces the Sun
  float side=dot(all>2.*px?lean:out2,toSun),bright=.42+.95*smoothstep(-.35,1.,side)+2.2*pow(max(side,0.),14.);
  float fine=clamp(S/(100.*px),.55,1.25),outer=max(all,0.)/px,fade=gone*come;
  float rim=line(all,.62)*bright+(exp(-outer/1.5)*.09+exp(-outer/(7.*fine))*.035)*fine*bright*step(0.,all)+exp(all/(2.6*px))*.06*bright*step(all,0.);
  vec3 rimTint=mix(EMBER*1.1,STARLIGHT,smoothstep(-.2,.7,side)*.85);

  // The bones, as a constellation
  float joint=0.,hair=0.; vec3 tipLight=vec3(0.);
  if(inside>0.||all<8.*px) for(int f=0;f<5;f++) for(int k=0;k<4;k++){
    int i=f*4+1+k; vec3 v=J[i]; float r2=length(p-v.xy)/px,vis=smoothstep(-.16*S,-.02*S,v.z+R[i]*S-max(top,v.z));
    float big=(k==3?1.25:k==0?1.05:.85)*fine; joint+=vis*(exp(-r2*r2/(big*big))*2.2+exp(-r2/(2.6*big))*.22);
    if(k==3) tipLight+=vis*(exp(-r2/(S*.045/px))*.17+exp(-r2/(2.*big))*.8);
    vec3 from=v,to; if(k<3) to=J[i+1]; else { from=f==0?J[0]:J[f*4+1]; to=f==0?J[1]:f==4?J[0]:J[f*4+5]; }   // the fourth line of each finger runs round the palm
    vec2 q=p-from.xy,g=to.xy-from.xy; float L=length(g),s=clamp(dot(q,g)/(L*L+1e-3),0.,1.),l=length(q-g*s);
    float ends=min(s,1.-s)*L/px,z=mix(from.z,to.z,s)+.09*S; hair=max(hair,line(l,.46)*smoothstep(2.5,6.,ends)*smoothstep(-.16*S,-.02*S,z-max(top,z-.09*S)));
  }
  float wrist=length(p-J[0].xy)/px; joint+=exp(-wrist*wrist/(fine*fine))*2.2+exp(-wrist/(2.6*fine))*.22;
  vec3 figure=STARLIGHT*(joint+hair*.30)*inside;

  // The Sun through your hand: red where it is thick, gold where it is thin, dark along the bones
  if(torch>0.){
    // As thick as the outline is wide, and thicker where a finger is folded over the palm
    float r=clamp(1.+all/(.17*S),0.,1.),deep=.34*S*sqrt(1.-r*r); for(int f=0;f<5;f++) deep+=fold[f]*smoothstep(.05*S,.4*S,A[f].w-A[5].w);
    float away=max(sunFar-light.z,0.)/S,lit=torch/(1.+away*away*2.6+away*.7)*(.72+1.25*exp(-sunFar*sunFar/(S*S*.30))); vec3 flesh=vec3(4.2,2.7,1.2)*lit*exp(-deep/S*vec3(2.,11.5,25.));
    flesh*=mix(vec3(1.),vec3(.26,.16,.14),marrow)*(1.-.25*edge)*(.8+.5*dot(c,vec3(.6)));
    c=mix(c*(1.-torch*.92),flesh,torch*inside*gone); hide=mix(hide,1.,torch*gone); figure*=1.-torch*.9;
    float gap=exp(-outer/(5.+.05*S/px))*step(0.,all); rim*=1.+torch*(1.6/(1.+away*away*3.)); rimTint=mix(rimTint,vec3(1.,.62,.24),torch);
    c+=vec3(1.5,.8,.25)*gap*lit*.35*torch;
  }

  // Between thumb and first finger
  vec3 fire=vec3(0.); q=p-spark.xy; float far=length(q)/px;
  if(spark.w>0.) c+=EMBER*inside*spark.w*max(dot(n,normalize(vec3(-q,.10*S))),0.)*1.5/(1.+far*far/(S*S*.02/(px*px)))*shade;
  if(spark.z>0.){
    vec2 t0=J[4].xy,t1=J[8].xy,g=t1-t0; float L=max(length(g),1e-3); vec2 u=g/L,v=vec2(-u.y,u.x); float s=dot(p-t0,u)/L;
    if(s>0.&&s<1.&&L>3.*px){ float x=dot(p-t0,v),bow=sin(3.14159*s);
      for(int i=0;i<4;i++){ float k=float(i),t=time*(1.7+k*.6)+k*9.,y=bow*L*.16*(sin(s*5.1+t)*.55+sin(s*9.7-t*1.7+k)*.32+(k-1.5)*.34)*(1.-spark.z*.75);
        fire+=mix(STARLIGHT,EMBER,.25+.2*k)*line(x-y,.5)*(.35+.65*sin(s*14.-time*(9.+k*2.)+k*2.))*smoothstep(0.,.12,s)*smoothstep(1.,.88,s)*spark.z*1.5; } fire=max(fire,0.); }
    float size=.5+.9*fine; fire+=vec3(1.,.86,.62)*(exp(-far*far/(size*size*mix(1.,3.2,spark.w)))*mix(1.2,5.,spark.w)+exp(-far/(2.8*size))*mix(.15,.9,spark.w))*spark.z*spark.z;
  }
  if(spark.w>0.){ float L=mix(8.,22.,spark.w)*fine*(1.+.05*sin(time*11.)+.04*sin(time*17.3)); for(int i=0;i<4;i++){ float t=float(i)*.785398+.21; vec2 u=vec2(cos(t),sin(t)); float x=abs(dot(q,u))/px,y=abs(dot(q,vec2(-u.y,u.x)))/px; fire+=vec3(1.,.72,.4)*exp(-y*y/.32)*exp(-x/(i==0||i==2?L*.42:L*.2))*1.5*spark.w; } }
  if(ring.w>0.){ q=p-ring.xy; fire+=mix(EMBER,STARLIGHT,.5)*line(length(q)-ring.z,.6)*ring.w; }

  // All of it together
  float seen=inside*fade,calm=mix(.24,1.,clear);
  c=c*seen*clear+rimTint*rim*fade*calm*mix(1.,.8,torch)+figure*fade*mix(.3,1.,clear)+glow*(tipLight*inside*fade)*caught+fire;
  outLight=vec4(c,hide*seen*clear);
  // Behind its edge the view bends inwards
  float w0=(4.+.055*S/px)*px; outBend=vec4(-lean*w0*.72*exp(all>0.?-all/w0:all/(w0*.6))*fade*clear*here/screen,0.,0.);
}`) });
const quad = new FullScreenQuad(material);
const target = new THREE.WebGLMultipleRenderTargets(1, 1, 2, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
function paint() { const was = renderer.getRenderTarget(); renderer.setRenderTarget(target); quad.render(renderer); renderer.setRenderTarget(was); met = true; }
early.flat.push(material); early.meet.push(paint);

// --- The dust it sheds ---
const dust = (() => {
    const geo = new THREE.BufferGeometry(), at = new THREE.BufferAttribute(new Float32Array(DUST * 3), 3), go = new THREE.BufferAttribute(new Float32Array(DUST * 3), 3), born = new THREE.BufferAttribute(new Float32Array(DUST * 2).fill(-99), 2);
    for (const a of [at, go, born]) a.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', at); geo.setAttribute('go', go); geo.setAttribute('born', born);
    const points = new THREE.Points(geo, new THREE.ShaderMaterial({
        uniforms: { time: uniforms.time, px: uniforms.px }, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, depthTest: false,
        vertexShader: `attribute vec3 go; attribute vec2 born; uniform float time,px; varying float vA; varying vec3 vC;
            void main(){ float t=time-born.x,k=t/(${DUST_LIFE.toFixed(2)}*(.45+.55*fract(born.y*7.3)));
              gl_Position=k<0.||k>1.?vec4(2.,2.,2.,1.):projectionMatrix*viewMatrix*vec4(position+go*(1.-exp(-t*3.2))/3.2,1.);
              float flash=pow(.5+.5*sin(t*(9.+14.*born.y)+born.y*40.),6.); vA=(1.-k)*(1.-k)*(.6+3.5*flash); vC=mix(vec3(1.,.93,.82),vec3(1.,.52,.18),fract(born.y*13.7));
              gl_PointSize=px*(2.2+2.6*pow(fract(born.y*31.),4.)); }`,
        fragmentShader: `varying float vA; varying vec3 vC; void main(){ vec2 p=gl_PointCoord*2.-1.; gl_FragColor=vec4(vC*vA*exp(-dot(p,p)*3.),1.); }`,
    }));
    points.frustumCulled = false; points.renderOrder = 20; scene.add(points);
    return { points, at, go, born, next: 0, owed: 0, last: -99 };
})();
const v = new THREE.Vector3(), w = new THREE.Vector3(), smooth = Array.from({ length: 21 }, () => [0, 0, 0]);
const [before, were] = [0, 1].map(() => Array.from({ length: 21 }, () => new THREE.Vector3()));   // where the joints were a frame ago, on screen and in space
function shed(dt, half) {
    const time = uniforms.time.value, J = uniforms.J.value, H = uniforms.screen.value.y, speed = J[9].distanceTo(before[9]) / H / dt;
    dust.owed += speed > FAST && !reducedMotion && handAlpha > .6 ? Math.min(speed - FAST, 3) * 320 * dt : 0;
    const n = Math.min(Math.floor(dust.owed), 24); dust.owed -= Math.floor(dust.owed);
    if (n) {
        const { at, go, born } = dust, wide = uniforms.S.value / H * half * 2 * .1;
        for (let k = 0; k < n; k++) {
            const i = dust.next, f = Math.random() * 5 | 0, s = Math.random() * 3, a = f * 4 + 1 + (s | 0), part = s % 1, back = Math.random();   // somewhere along a finger, at some moment since the last frame
            v.copy(joints[a]).lerp(joints[a + 1], part); w.copy(were[a]).lerp(were[a + 1], part).sub(v);
            go.setXYZ(i, -w.x / dt * .13 + (Math.random() - .5) * wide * 5, -w.y / dt * .13 + (Math.random() - .5) * wide * 5, -w.z / dt * .13);
            v.addScaledVector(w, back); at.setXYZ(i, v.x + (Math.random() - .5) * wide * 2, v.y + (Math.random() - .5) * wide * 2, v.z);
            born.setXY(i, time - back * dt, Math.random()); dust.next = (i + 1) % DUST;
        }
        dust.last = time; at.needsUpdate = go.needsUpdate = born.needsUpdate = true;
    }
    dust.points.visible = !met || time - dust.last < DUST_LIFE && !state.film;   // it is drawn at the start, as nothing, so that the graphics card has met it before your first swipe
}

// --- Every frame ---
let snap = true, real = false, leaving = true, lastView = null, met = false, spent = false, pinched = 0, burning = 0, ringAt = 9, held = false, caught = 0, aimed = 0, aimIndex = -1;   // snap: after an absence, jump to the hand instead of flying in from where it left. real: the one shown is the webcam's
const ahead = new THREE.Vector3(), size = new THREE.Vector2();
// Choosing a world: the star leaves for it at once (js/lock.js)
onUI('select', () => { burning = pinched = 0; ringAt = 9; held = false; spent = true; });

// depth = how far in front of the camera the hand floats
export function updateHand(dt, depth, view = camera) {
    const hand = state.hand, u = uniforms, tan = Math.tan(THREE.MathUtils.degToRad(view.fov / 2)), half = tan * depth;
    renderer.getDrawingBufferSize(size); const W = size.x, H = size.y, lens = H / 2 / tan, J = u.J.value, px = u.px.value = renderer.getPixelRatio();
    u.time.value += dt; u.screen.value.copy(size);
    // When it goes, or the webcam's hand gives way to the mouse's, it leaves from where it was before anything else comes
    const back = hand.present && hand.tracked === real && Math.hypot(hand.points[9][0] - smooth[9][0], hand.points[9][1] - smooth[9][1]) < NEARBY;
    if (!hand.present || hand.tracked !== real) leaving = true;
    else if (back) leaving = false;
    handAlpha = state.film ? 0 : clamp(handAlpha + (leaving ? -dt * (hand.present ? 2 : 1) : dt) / APPEAR);
    if (!handAlpha && leaving) { snap = true; real = hand.tracked; leaving = !hand.present; }

    // Where it is, in space and on screen
    if (view !== lastView) snap = true;
    const deep = snap ? 1 : 1 - Math.exp(-SMOOTH_DEEP * dt);
    smooth.forEach((s, i) => {
        const p = hand.points[i], moved = Math.hypot(p[0] - s[0], p[1] - s[1]), k = snap || !hand.tracked ? 1 : 1 - Math.exp(-mix(REST, FOLLOW, clamp((moved - .0015) / .008)) * dt);
        if (!leaving) { s[0] += (p[0] - s[0]) * k; s[1] += (p[1] - s[1]) * k; s[2] += (p[2] - s[2]) * deep; }
        before[i].copy(J[i]); were[i].copy(joints[i]);
        J[i].set((s[0] + 1) / 2 * W, (s[1] + 1) / 2 * H, -s[2] * DEEP * H / 2);
        joints[i].set(s[0] * half * view.aspect, s[1] * half, -depth - s[2] * half * DEEP).applyMatrix4(view.matrixWorld);
    });
    palm.copy(joints[9]).add(joints[0]).multiplyScalar(.5);
    if (snap) before.forEach((b, i) => { b.copy(J[i]); were[i].copy(joints[i]); });
    const S = u.S.value = Math.max(J[0].distanceTo(J[9]), J[5].distanceTo(J[17]) * 1.35, 8 * px);

    // The sky inside moves as you look round, though not as you move your hand
    if (view === lastView) {
        ahead.transformDirection(view.matrixWorldInverse);
        if (ahead.z < -.3) { u.slide.value.x += ahead.x / -ahead.z * lens; u.slide.value.y += ahead.y / -ahead.z * lens; }
    }
    view.getWorldDirection(ahead); lastView = view; snap = false;
    shed(Math.max(dt, 1e-3), half);

    if (!handAlpha && met) { grade.handBox.value.set(0, 0, 0, 0); burning = pinched = 0; ringAt = 9; held = pointer.pressed; return; }

    // The Sun: a planet's own sky has it somewhere else, and grade.sun knows
    const inSpace = view === camera, g = grade.sun.value;
    if (inSpace) {
        v.copy(sun.position).applyMatrix4(view.matrixWorldInverse); const d = v.length();
        if (v.z < 0) u.light.value.set(W / 2 - v.x / v.z * lens, H / 2 - v.y / v.z * lens, sun.size * sun.mesh.scale.x / d * lens);
        else { const l = Math.hypot(v.x, v.y) || 1; u.light.value.set(W / 2 + v.x / l * W * 4, H / 2 + v.y / l * W * 4, 0); }
    } else u.light.value.set(g.x * W, g.y * H, 0);
    u.torch.value = inSpace ? THREE.MathUtils.smoothstep(pointer.crush, 0, .22) : 0;

    // What you aim at stays clear
    const found = inSpace && pointer.over?.type === 'planet' ? pointer.over.index : -1;
    if (found >= 0 && aimed < .06) aimIndex = found;   // from one world to the next the one circle closes before the other opens
    if (aimIndex >= 0 && inSpace) {
        const p = worlds[aimIndex];
        const r = p.size * (p.mesh.userData.ringTex ? 1.5 : 1.1) / view.position.distanceTo(p.position) * lens; v.copy(p.position).project(view);
        aimed = damp(aimed, found === aimIndex && r < S * 1.6 ? 1 : 0, found === aimIndex ? 14 : 26, dt);   // a world you're visiting fills the view, so only the pointer needs room
        u.aim.value.set((v.x + 1) / 2 * W, (v.y + 1) / 2 * H, r + 4 * px, aimed * (1 - u.torch.value));
        u.glow.value.set(p.mesh.userData.glow ?? 0xffb066);
    } else aimed = u.aim.value.w = 0;
    caught = damp(caught, found >= 0 ? 1 : 0, 9, dt); u.caught.value = caught * (1 - u.torch.value);
    u.tip.value.set((pointer.x + 1) / 2 * W, (pointer.y + 1) / 2 * H, Math.min(S * .3, 34 * px), (pointer.over ? .95 : .6) * (1 - u.torch.value));

    // Thumb and first finger. In a fist they aren't what is touching
    const near = 1 - THREE.MathUtils.smoothstep(J[4].distanceTo(J[8]) / S, .55, .95); if (pointer.strength < .3) spent = false;
    const x = (J[4].x + J[8].x) / 2, y = (J[4].y + J[8].y) / 2, shut = pointer.pressed && !spent && !pointer.crush;
    pinched = damp(pinched, spent || pointer.crush ? 0 : clamp(pointer.strength * 1.15 - .1) * near, 24, dt); burning = damp(burning, shut ? near : 0, shut ? 26 : 34, dt);
    if (held && !pointer.pressed && burning > .3) { ringAt = 0; u.ring.value.set(x, y, 0, 0); }
    held = pointer.pressed; ringAt += dt;
    u.spark.value.set(x, y, pinched < .004 ? 0 : pinched, burning < .004 ? 0 : burning);
    const open = clamp(ringAt / RING); u.ring.value.z = (3 + 24 * (1 - (1 - open) ** 3)) * px * clamp(S / (90 * px), .6, 1.5); u.ring.value.w = reducedMotion ? 0 : (1 - open) ** 2 * 1.6;

    // Only the part of the picture the hand covers is painted
    u.arm.value.subVectors(J[0], J[9]).multiplyScalar(WRIST * S / Math.max(J[0].distanceTo(J[9]), 1)).add(J[0]);
    let l = u.arm.value.x, r = l, b = u.arm.value.y, t = b;
    for (const j of J) { l = Math.min(l, j.x); r = Math.max(r, j.x); b = Math.min(b, j.y); t = Math.max(t, j.y); }
    const room = S * .42 + 22 * px;
    l = Math.max(0, Math.floor(l - room)); b = Math.max(0, Math.floor(b - room)); r = Math.min(W, Math.ceil(r + room)); t = Math.min(H, Math.ceil(t + room));
    if (r <= l || t <= b) { grade.handBox.value.set(0, 0, 0, 0); return; }
    const wide = Math.ceil((r - l) / STEP) * STEP, high = Math.ceil((t - b) / STEP) * STEP;
    if (wide > target.width || high > target.height) target.setSize(Math.max(wide, target.width), Math.max(high, target.height));
    else if (wide < target.width * .5 && high < target.height * .5) target.setSize(wide, high);
    u.origin.value.set(l, b); u.reach.value.set(l, b, r, t); u.here.value = handAlpha;
    u.milkyWay.value = sky.children[0].material.map;
    paint();
    grade.handLight.value = target.texture[0]; grade.handBend.value = target.texture[1];
    grade.handBox.value.set(l / W, b / H, W / target.width, H / target.height);
}
