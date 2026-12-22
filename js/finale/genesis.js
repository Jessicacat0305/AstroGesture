// genesis.js — everything begins again: a point explodes, what it throws out falls into a turning disc,
// and the planets are born from it one by one, until the app is simply there.
//
// It plays in the app's own scene, twice over: as the film's last act, where it owns the camera and lands on
// the home view, and as the app's opening (ctx.opening), where the app's camera pulls back by itself.
//
// Three things are drawn on top of the app: grains (streaks of light, each a function of time), gas (ray-marched,
// reading its lanes and wakes from a map of the disc that is redrawn every frame) and glows (the point, the newborn).

import * as THREE from 'three';
import { BASE_FOV, camera, renderer, scene } from '../scene.js';
import { belt, cometOrbit, corona, planets, sky, sun } from '../bodies.js';
import { homeShot } from '../camera.js';
import { clamp, mix } from '../helpers.js';
import { setCrush } from './crush.js';
import { BLACKBODY, bump, NOISE, ramp, random, screen, smooth, smoother } from './kit.js';
import { CUES } from './timeline.js';

const { bang, disc, births, settled, end } = CUES.genesis;
const GRAINS = 200000, SHARE = 2400;          // all of them, and how many each planet is made from
const RIM = 2750;                             // the disc's outer edge
const GAS_SCALE = 0.45;                       // how finely the gas is drawn
const MAP_SIZE = [1024, 640];                 // the map of the disc: round it, and out from the Sun
const NOISE_SIZE = 96;
const GROW = 1.15, COOL = 2.1, RING_LIGHT = 1.5;   // seconds for a planet to swell, to cool, and for its light to run round its lane
const WIND = [settled - 2.1, settled - 0.1];  // the young Sun blows the last dust away between these moments
const BELT = [births[3] + 0.3, births[5] + 0.5];
const IGNITE = 1.5;                           // seconds the Sun takes to light and settle
const LOOK_NEAR = 260;
const TAU = Math.PI * 2;
const additive = { blending: THREE.AdditiveBlending, transparent: true, depthWrite: false };

// How far round something at this distance from the Sun has been carried by time t. Angles grow the way the planets go
const TURNING = `
const float DISC=${disc.toFixed(3)};
float spun(float t){ float u=clamp((t-DISC+1.)/1.6,0.,1.); return 1.6*(u*u*u-.5*u*u*u*u)+max(t-DISC-.6,0.); }
float pace(float r){ return 1.25*pow(max(r,120.)/300.,-1.35); }`;
const AROUND = `
const float PI=3.14159265;
float wrap(float a){ return mod(a+PI,2.*PI)-PI; }`;

// --- Grains -----------------------------------------------------------------------------
// home: distance from the Sun, angle (from its planet's, if it has one), height, planet number or -1
// burst: speed outwards along the disc and up, how late it leaves, and how white-hot it is
// kind: a random number, size, nearest lane, and how far it is from that lane in lane widths
const GRAIN_V = `
attribute vec4 home, burst, kind;
uniform float t, shutter, bang, spread, start, windA, windB, dim, cut, pixel, aspect;
uniform vec4 world[8], ellipse[8]; uniform float born[8], front[8]; uniform vec3 axis;
varying vec3 vColor; varying vec2 vAt; varying float vLong;
${TURNING} ${AROUND} ${BLACKBODY}
float ease(float a,float b,float x){ float u=clamp((x-a)/(b-a),0.,1.); return u*u*u*(u*(u*6.-15.)+10.); }
vec3 place(float t,out float fallen,out float blown,out float near){
  int own=int(home.w+.5); bool belongs=home.w>=0.;
  float r=home.x, tau=max(t-bang-burst.z*spread,0.), a=home.y+pace(r)*spun(t);
  if(belongs) a=atan(-world[own].z,world[own].x)+home.y+pace(r)*(spun(t)-spun(born[own]));
  // Thrown out: fast at first, dragged to a stop
  float gone=.62*(1.-exp(-tau/.62)), out_=start+burst.x*gone, up=burst.y*gone;
  float curl=gone*gone*230.; vec3 k=vec3(cos(a)*4.+burst.y*.0012,burst.y*.002,sin(a)*4.+burst.x*.0009);
  out_+=curl*(sin(k.x*2.3+k.y*3.)+.6*sin(k.z*5.1+k.x)); up+=curl*(sin(k.z*2.7+k.x*1.7)+.6*cos(k.x*4.3+k.y*2.)); a+=.11*gone*sin(k.y*4.+k.z*3.);
  // Falls back, the near part first, and is caught in the disc
  float late=.5*clamp(r/2600.,0.,1.)+kind.x*.05, falls=ease(DISC-.75+late,DISC+.75+late,t);
  fallen=ease(DISC-.55+late,DISC+1.05+late,t);
  // Swept out of the lane once a planet's light has passed
  int l=int(kind.z+.5); float open=smoothstep(-.12,.22,front[l]-abs(wrap(a-atan(-world[l].z,world[l].x)))/PI);
  float push=exp(-kind.w*kind.w*.9)*open*ellipse[l].w*1.35*(kind.w<0.?-1.:1.);
  if(belongs) push=0.;
  r+=push;
  blown=ease(0.,1.,(t-mix(windA,windB-.7,clamp(home.x/2600.,0.,1.))-kind.x*.35)/.9);
  vec3 p=vec3(cos(a),0.,-sin(a))*(mix(out_,r,falls)+blown*blown*700.); p.y=mix(up,home.z*(1.+blown*4.),fallen);
  near=0.;
  if(belongs){   // spirals down onto its planet, or into its rings
    vec4 w=world[own]; float b=born[own]; near=ease(b-1.05+kind.x*.35,b+.1+kind.x*.5,t);
    float ring=own==5&&kind.x>.35?mix(1.42,2.45,fract(kind.x*37.7)):0.;
    float far=mix(5.5,1.2,near)*(.5+kind.x), R=w.w*mix(far,max(ring,.12),ease(.35,1.,near));
    float g=home.y*9.+kind.x*31.4+near*(5.+5.*kind.x)+(ring>0.?(t-b)*2.6/ring:0.);
    vec3 n=own==5?axis:normalize(vec3(.25*sin(float(own)*2.1),1.,.25*cos(float(own)*3.7))), u=normalize(cross(n,vec3(0.,0.,1.))), v=cross(n,u);
    p=mix(p,w.xyz+(u*cos(g)+v*sin(g))*R+n*(kind.x-.5)*w.w*.5*(1.-near),near);
  }
  return p;
}
void main(){
  float shown=smoothstep(cut-.12,cut,kind.x);   // at first only the brightest, or there'd be nothing but white
  if(shown<=0.){ gl_Position=vec4(2.,2.,2.,1.); vColor=vec3(0.); vAt=vec2(0.); vLong=0.; return; }
  float fallen,blown,near,f2,b2,n2; vec3 p=place(t,fallen,blown,near), q=place(t-shutter,f2,b2,n2);
  vec4 A=projectionMatrix*viewMatrix*vec4(p,1.), B=projectionMatrix*viewMatrix*vec4(q,1.);
  float tau=t-bang-burst.z*spread, depth=A.w;
  if(tau<=0.||depth<14.||blown>=1.){ gl_Position=vec4(2.,2.,2.,1.); vColor=vec3(0.); vAt=vec2(0.); vLong=0.; return; }
  B=mix(A,B,B.w>8.?1.:0.);
  vec2 s=vec2(aspect,1.), a=A.xy/A.w*s, b=B.xy/B.w*s, d=b-a; float len=length(d); d=len>1e-5?d/len:vec2(1.,0.); len=min(len,.16);
  // A grain is never drawn thinner than a pixel: it gets fainter instead
  float size=kind.y*mix(1.,.7,fallen)*projectionMatrix[1][1]/depth, wide=clamp(size,pixel*1.1,mix(.006,.0036,fallen)), light=min(size*size/(wide*wide),1.);
  light*=wide/(wide+len*.35);
  vec2 side=vec2(-d.y,d.x); vec2 at=mix(a,b,.5)+d*position.x*(len*.5+wide)+side*position.y*wide;
  gl_Position=vec4(at/s*A.w,A.z,A.w); vAt=position.xy*vec2((len*.5+wide)/wide,1.); vLong=len*.5/wide;
  // White-hot, then gold, then ember; in the disc, the colour of where it is
  float heat=exp(-tau*(1.9-burst.w)); vec3 hot=blackbody(1400.+1900.*heat*heat+900.*heat)*(.05+2.6*heat*heat*heat+1.2*heat)*(.12+5.*pow(kind.x,6.))*(1.+2.5*exp(-length(p)/260.));
  float r=length(p.xz), u=clamp(r/2500.,0.,1.);
  vec3 calm=mix(mix(vec3(1.5,.70,.22),vec3(1.05,.30,.07),smoothstep(.1,.36,u)),vec3(.30,.36,.46),smoothstep(.42,.9,u))*(.2+4.5*pow(kind.x,5.))*mix(1.,.8,u);
  vColor=mix(hot,calm,fallen);
  int l=int(kind.z+.5); float ahead=(front[l]-abs(wrap(atan(-p.z,p.x)-atan(-world[l].z,world[l].x)))/PI)*8.;
  if(home.w<0.) vColor+=vec3(2.6,1.2,.4)*smoothstep(-.1,.03,ahead)*exp(-max(ahead,0.))*exp(-kind.w*kind.w*.7)*step(.001,front[l])*(1.-smoothstep(.7,1.3,front[l]));
  if(home.w>=0.){ int own=int(home.w+.5); float since=t-born[own];
    vColor=mix(vColor*mix(1.,.35,fallen),vec3(2.6,1.15,.34)*(.4+near),near*.9)*(1.-smoothstep(own==5&&kind.x>.35?.9:.15,own==5&&kind.x>.35?2.:.75,since)); }
  vColor*=light*dim*shown*(1.-2.4*fallen*(1.-fallen))*(1.-blown)*smoothstep(30.,mix(170.,520.,smoothstep(DISC-.7,DISC,t)),depth)*smoothstep(0.,.03,tau);
}`;
const GRAIN_F = `varying vec3 vColor; varying vec2 vAt; varying float vLong;
void main(){ vec2 d=vec2(max(abs(vAt.x)-vLong,0.),vAt.y); float r=dot(d,d); if(r>1.) discard; float k=(1.-r)*mix(1.5,.1,smoothstep(-.8,1.,vAt.x/(vLong+1.))*min(vLong,1.)); gl_FragColor=vec4(vColor*k*(1.-r),1.); }`;   // brightest at its head

function buildGrains(lanes) {
    const rnd = random(20), gauss = () => (rnd() + rnd() + rnd() + rnd() - 2) * 1.2;
    const home = new Float32Array(GRAINS * 4), burst = new Float32Array(GRAINS * 4), kind = new Float32Array(GRAINS * 4);
    // Strands: narrow jets that many grains share, strung out along their length
    const strands = Array.from({ length: 420 }, () => { const s = rnd() * 2 - 1; return { a: rnd() * TAU, up: Math.sin(s * 1.45), speed: 900 + 5600 * rnd() ** 1.6, wide: .006 + .03 * rnd() ** 2 }; });
    const reach = new Float32Array(GRAINS);
    for (let i = 0; i < GRAINS; i++) {
        const o = i * 4, planet = i < SHARE * 8 ? Math.floor(i / SHARE) : -1, which = rnd();
        let a = planet < 0 ? rnd() * TAU : gauss() * (.9 - .06 * planet), rise, speed;
        if (which < .5) {        // a strand
            const j = strands[Math.floor(rnd() ** 1.5 * strands.length)], along = .25 + .75 * Math.sqrt(rnd());
            if (planet < 0) a = j.a + gauss() * j.wide * 2;
            rise = clamp(j.up + gauss() * j.wide, -.99, .99); speed = j.speed * along;
        } else if (which < .8) { // a shell, wrinkled
            rise = rnd() * 2 - 1; const w = Math.sin(a * 9 + Math.sin(rise * 11) * 1.7) * Math.sin(rise * 13 + Math.sin(a * 7) * 1.3);
            speed = (which < .68 ? 3300 : 1700) * (1 + .16 * w + .02 * gauss());
        } else { rise = rnd() * 2 - 1; speed = 300 + 4200 * rnd() ** 2; }
        const out = speed * Math.sqrt(1 - rise * rise); reach[i] = out * (.8 + .4 * rnd());
        home.set([0, a, 0, planet], o); burst.set([out, speed * rise, rnd() ** 1.6, rnd()], o);
    }
    // The further it was thrown, the further out it settles, so neighbours fall back side by side
    const order = Float32Array.from(reach).sort(), place = x => { let lo = 0, hi = GRAINS; while (lo < hi) { const m = lo + hi >> 1; if (order[m] < x) lo = m + 1; else hi = m; } return lo / GRAINS; };
    for (let i = 0; i < GRAINS; i++) {
        const o = i * 4, planet = home[o + 3], r = planet >= 0 ? lanes[planet].a + gauss() * lanes[planet].wide * 1.4 : 170 + (RIM - 170) * place(reach[i]) ** .82;
        home[o] = r; home[o + 2] = gauss() * (7 + r * .016);
        // Which lane it is near, and which side of it
        let lane = 0, off = 1e9;
        lanes.forEach((l, n) => { const d = (r - l.a) / l.wide; if (Math.abs(d) < Math.abs(off)) { off = d; lane = n; } });
        kind.set([rnd(), .55 + 1.5 * rnd() ** 7 + r * .0003, lane, off], o);
    }
    const geo = new THREE.InstancedBufferGeometry(), quad = new THREE.PlaneGeometry(2, 2);
    geo.index = quad.index; geo.setAttribute('position', quad.attributes.position);
    geo.setAttribute('home', new THREE.InstancedBufferAttribute(home, 4)); geo.setAttribute('burst', new THREE.InstancedBufferAttribute(burst, 4)); geo.setAttribute('kind', new THREE.InstancedBufferAttribute(kind, 4));
    geo.instanceCount = GRAINS;
    return geo;
}

// --- Gas --------------------------------------------------------------------------------
// A block of noise that repeats: r = billows, g = ridges, b = fine billows, a = fine ridges
const NOISE_F = `uniform float layer; varying vec2 vUv; ${NOISE}
float tiled(vec3 x,float n){ vec3 i=floor(x), f=fract(x), a=mod(i,n), b=mod(i+1.,n); f=f*f*f*(f*(f*6.-15.)+10.);
  return mix(mix(mix(hash13(a),hash13(vec3(b.x,a.y,a.z)),f.x),mix(hash13(vec3(a.x,b.y,a.z)),hash13(vec3(b.x,b.y,a.z)),f.x),f.y),
             mix(mix(hash13(vec3(a.x,a.y,b.z)),hash13(vec3(b.x,a.y,b.z)),f.x),mix(hash13(vec3(a.x,b.y,b.z)),hash13(b),f.x),f.y),f.z); }
vec2 both(vec3 p,float n){ float s=0.,g=0.,a=.5; for(int i=0;i<4;i++){ float v=tiled(p*n+float(i)*17.,n); s+=a*v; g+=a*(1.-abs(2.*v-1.)); a*=.5; n*=2.; } return vec2(s,g)/.9375; }
void main(){ vec3 p=vec3(vUv,layer); gl_FragColor=vec4(both(p,4.),both(p+.37,9.)); }`;
const FLAT_V = `varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }`;

// The disc from above, unrolled: x is the angle, y the distance. r = how much dust, g = how the Sun's raking light
// catches it, b = the light running along a new lane
const FROM_Y = `float outAt(float y){ return 110.+${(RIM - 110).toFixed(1)}*pow(y,1.4); }`;
const TO_Y = `float yAt(float r){ return pow(clamp((r-110.)/${(RIM - 110).toFixed(1)},0.,1.),1./1.4); }`;
const MAP_F = `precision highp sampler3D; uniform sampler3D fog; uniform float t; uniform vec4 world[8], ellipse[8]; uniform float front[8], wake[8]; varying vec2 vUv;
${TURNING} ${AROUND} ${FROM_Y}
float glint;
float dust(float r,float a){
  float b=a-pace(r)*spun(t); vec3 c=vec3(cos(b),sin(b),0.);
  float n=texture(fog,vec3(c.xy*.16,r*.0011)).r, m=texture(fog,vec3(c.xy*.42,r*.0036)+.3).g, f=texture(fog,vec3(c.xy*.7,r*.012)+.6).b;
  float d=smoothstep(.28,.72,n)*1.1+smoothstep(.35,.75,m)*.8+f*.3-.38;
  float bands=.5+.5*sin(r*.021+3.*n+sin(r*.007)*2.); d*=.45+.85*bands;
  d=max(d,0.); glint=0.;
  for(int i=0;i<8;i++){
    vec4 e=ellipse[i]; float at=atan(-world[i].z,world[i].x), away=wrap(a-at), l=e.x*(1.-e.y*e.y)/(1.+e.y*cos(a-e.z)), x=(r-l)/e.w;
    float far=front[i]-abs(away)/PI, open=smoothstep(-.03,.16,far), x2=x*x;
    d*=1.-.96*open*exp(-x2*x2*.8);
    d+=open*.55*exp(-(abs(x)-1.55)*(abs(x)-1.55)*9.);                    // piled up at the edges
    float arm=wrap(away+sign(x)*(pow(abs(r/l-1.)+.0001,.62)*3.4)), w=exp(-arm*arm*70.)*exp(-abs(r/l-1.)*3.2)*smoothstep(.5,1.4,abs(x));
    d+=w*wake[i]*1.5;                                                   // the wake it drags through the dust
    glint+=smoothstep(-.012,.004,far)*exp(-max(far,0.)*7.)*exp(-(abs(x)-1.1)*(abs(x)-1.1)*mix(80.,20.,smoothstep(0.,.16,far)))*step(.0005,front[i])*(1.-smoothstep(.7,1.3,front[i]));
  }
  return d*smoothstep(130.,240.,r)*(1.-smoothstep(${(RIM * .74).toFixed(1)},${(RIM * .99).toFixed(1)},r+500.*(n-.5)));
}
void main(){ float r=outAt(vUv.y), a=vUv.x*2.*PI, step_=5.+r*.007; float d=dust(r,a), g=glint, inner=dust(r-step_,a);
  gl_FragColor=vec4(d,clamp(.5+(d-inner)*1.1,0.,2.2),g,1.); }`;

const GAS_F = `precision highp sampler3D; uniform sampler3D fog; uniform sampler2D map;
uniform float t, blast, blastHeat, blastLight, thick, amount, starlight, starSize, windAt; uniform vec4 world[8]; uniform float girth[8];
${AROUND} ${TO_Y}
float ball(vec3 o,vec3 d,vec3 c,float r){ vec3 q=o-c; float b=dot(q,d), h=b*b-dot(q,q)+r*r; if(h<0.) return 1e9; h=sqrt(h); return -b-h>0.?-b-h:1e9; }
vec3 fire(vec3 ro,vec3 rd,float stop,float j){   // the explosion's own gas: ridges that swell with it
  float b=dot(ro,rd), h=b*b-dot(ro,ro)+blast*blast; if(h<=0.) return vec3(0.);
  h=sqrt(h); float a=max(-b-h,0.), z=min(-b+h,stop); if(z<=a) return vec3(0.);
  vec3 sum=vec3(0.); float clear=1., len=(z-a)/18.;
  for(int i=0;i<18;i++){
    vec3 p=(ro+rd*(a+(float(i)+j)*len))/blast; float r=length(p);
    vec3 dir=p/max(r,1e-3); vec4 n=textureLod(fog,dir*.3+r*.1,0.), m=textureLod(fog,dir*1.3+r*.3+(n.rgb-.5)*.4,0.);   // drawn out along the way it flew
    float fil=smoothstep(.70,.92,m.a*.55+m.g*.45), shell=exp(-pow((r-.72-.5*(n.r-.5))/.13,2.));
    float d=fil*(.3+.7*fil)*smoothstep(1.,.8,r)*(.12+shell)*smoothstep(.05,.6,length(p-ro/blast))*.22;
    vec3 c=mix(vec3(1.,.20,.025),vec3(1.,.60,.20),clamp(blastHeat*1.1-r*.6+fil*.3,0.,1.));
    float o=d*len/blast*9.; sum+=clear*c*o; clear*=exp(-o*.8);
  }
  return sum*blastLight;
}
vec3 sheet(vec3 ro,vec3 rd,float stop,float j){
  float top=thick*3.2*62.; float ry=abs(rd.y)<1e-4?1e-4:rd.y; float a=(-top-ro.y)/ry, z=(top-ro.y)/ry; if(a>z){ float s=a; a=z; z=s; }
  vec2 e=ro.xz, g=rd.xz; float A=max(dot(g,g),1e-5), B=dot(e,g), C=dot(e,e)-${(RIM * RIM).toFixed(1)}, h=B*B-A*C; if(h<=0.) return vec3(0.);
  h=sqrt(h); a=max(max(a,(-B-h)/A),0.); z=min(min(z,(-B+h)/A),stop); if(z<=a) return vec3(0.);
  float mid=clamp(-ro.y/ry,a,z); vec3 sum=vec3(0.); float clear=1., was=a;
  for(int i=0;i<28;i++){   // steps crowd together where the ray crosses the middle of the disc
    float u=(float(i)+1.)/28., v=u*2.-1., s=v<0.?mix(mid,a,pow(-v,2.)):mix(mid,z,pow(v,2.)), len=s-was; vec3 p=ro+rd*(was+len*(.15+.7*j)); was=s;
    float r=length(p.xz); if(r<115.) continue;
    // How much of the disc's thickness this step really passes through, so few steps are enough
    float H=(9.+r*.0165)*thick, y=p.y/H, y0=(ro.y+rd.y*(s-len))/H, y1=(ro.y+rd.y*s)/H, k=abs(y1-y0)<.02?exp(-y*y):.886*(tanh(1.2*y1)-tanh(1.2*y0))/(y1-y0); if(k<.004) continue;
    vec4 m=textureLod(map,vec2(atan(-p.z,p.x)/(2.*PI),yAt(r)),0.); if(m.r*k<.004&&m.b<.01) continue;
    float fine=textureLod(fog,p*.0042+vec3(0.,t*.02,0.),0.).a, d=m.r*k*mix(1.,smoothstep(.25,.85,fine)*1.7,.55);
    float wind=smoothstep(windAt-40.,windAt+260.,r+120.*(fine-.5)); d*=wind;
    float edge=exp(-pow((r-windAt-120.)/150.,2.))*step(1.,windAt);
    float o=d*len*.0105*amount*smoothstep(30.,480.,s);
    // Sunlight skims the surface: the middle of the disc is in its own shadow
    float lit=(.16+1.05*smoothstep(.1,1.25,abs(y))+.25*(1.-k))*mix(.2,1.8,clamp(m.g-.1,0.,1.6)), fall=min(pow(330./r,.95),1.5);
    float q=clamp(r/2500.,0.,1.); vec3 tint=mix(mix(vec3(1.45,.54,.13),vec3(1.05,.27,.06),smoothstep(.09,.34,q)),vec3(.34,.42,.56),smoothstep(.38,.85,q));
    vec3 L=normalize(p); float fwd=pow(max(dot(L,-rd),0.),5.);   // dust glows brightest when the Sun is behind it
    vec3 c=tint*fall*starlight*(lit*(1.+.6*fwd)+edge*.8)*1.15+tint*.03+vec3(2.6,1.15,.32)*m.b*1.3;
    sum+=clear*c*(1.-exp(-o)); clear*=exp(-o*1.25); if(clear<.02) break;
  }
  return sum;
}
vec3 picture(vec3 ro,vec3 rd,vec2 uv){
  float stop=1e8; if(starSize>1.) stop=min(stop,ball(ro,rd,vec3(0.),starSize));
  for(int i=0;i<8;i++) if(girth[i]>1.) stop=min(stop,ball(ro,rd,world[i].xyz,girth[i]));
  vec3 seed=fract(vec3(gl_FragCoord.xyx)*.1031); seed+=dot(seed,seed.yzx+33.33); float j=fract((seed.x+seed.y)*seed.z);   // a random start for each ray: grain instead of bands
  vec3 c=vec3(0.);
  if(blastLight>.002) c+=fire(ro,rd,stop,j);
  if(amount>.002) c+=sheet(ro,rd,stop,j);
  return min(c,vec3(40.));
}`;

// --- Glows ------------------------------------------------------------------------------
// The point it all starts from, and each planet's light as it is born
const GLOW_V = `attribute float which; uniform vec4 glow[9], glowColor[9]; varying vec2 vAt; varying vec4 vC;
void main(){ int i=int(which+.5); vec4 g=glow[i]; vC=glowColor[i]; vAt=position.xy; vec4 v=viewMatrix*vec4(g.xyz,1.); v.xyz*=1.-min(vC.w/max(length(v.xyz),1.),.9);
  v.xy+=position.xy*g.w; gl_Position=dot(vC.rgb,vec3(1.))<1e-4?vec4(2.,2.,2.,1.):projectionMatrix*v; }`;
const GLOW_F = `varying vec2 vAt; varying vec4 vC;
void main(){ float r=length(vAt); if(r>=1.) discard; float e=1.-r; gl_FragColor=vec4(vC.rgb*(exp(-r*r*900.)*3.+.028*e*e*e/(r*r*7.+.012)),1.); }`;

export function createGenesis() {
    // --- What the shaders need to know about the planets
    const v = new THREE.Vector3(), home = new THREE.Vector3(), homeLook = new THREE.Vector3();
    const four = () => Array.from({ length: 8 }, () => new THREE.Vector4());
    const world = { value: four() }, ellipse = { value: four() }, born = { value: births }, front = { value: new Float32Array(8) }, wake = { value: new Float32Array(8) }, girth = { value: new Float32Array(8) };
    const lanes = planets.map((p, i) => {
        const { a, e, q } = p.orbit, wide = 16 + p.mesh.userData.size * .85;
        v.set(1, 0, 0).applyQuaternion(q); ellipse.value[i].set(a, e, Math.atan2(-v.z, v.x), wide);
        return { a, wide };
    });
    const now = { value: 0 }, aspect = { value: 1 };
    const stuff = new THREE.Group(); stuff.visible = false; scene.add(stuff);

    // --- Grains
    const grainLook = {
        t: now, aspect, world, ellipse, born, front, shutter: { value: 1 / 40 }, bang: { value: bang }, spread: { value: .1 }, start: { value: 5 },
        windA: { value: WIND[0] }, windB: { value: WIND[1] }, dim: { value: 1 }, cut: { value: 0 }, pixel: { value: .002 }, axis: { value: new THREE.Vector3(0, 1, 0) },
    };
    const grains = new THREE.Mesh(buildGrains(lanes), new THREE.ShaderMaterial({ ...additive, uniforms: grainLook, vertexShader: GRAIN_V, fragmentShader: GRAIN_F }));
    grains.renderOrder = 6;

    // --- Noise, the map and the gas
    const flat = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), stage = new THREE.Scene(), sheet = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); sheet.frustumCulled = false; stage.add(sheet);
    const fog = new THREE.WebGL3DRenderTarget(NOISE_SIZE, NOISE_SIZE, NOISE_SIZE, { depthBuffer: false });
    Object.assign(fog.texture, { format: THREE.RGBAFormat, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, wrapR: THREE.RepeatWrapping, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    const noiseMaterial = new THREE.ShaderMaterial({ uniforms: { layer: { value: 0 } }, vertexShader: FLAT_V, fragmentShader: NOISE_F, depthTest: false, depthWrite: false });
    const screenWas = renderer.getRenderTarget(); sheet.material = noiseMaterial;
    for (let i = 0; i < NOISE_SIZE; i++) { noiseMaterial.uniforms.layer.value = (i + .5) / NOISE_SIZE; renderer.setRenderTarget(fog, i); renderer.render(stage, flat); }
    renderer.setRenderTarget(screenWas); noiseMaterial.dispose();
    const map = new THREE.WebGLRenderTarget(...MAP_SIZE, { type: THREE.HalfFloatType, depthBuffer: false, wrapS: THREE.RepeatWrapping });
    sheet.material = new THREE.ShaderMaterial({ uniforms: { fog: { value: fog.texture }, t: now, world, ellipse, front, wake }, vertexShader: FLAT_V, fragmentShader: MAP_F, depthTest: false, depthWrite: false });
    const gas = screen({ fragment: GAS_F, scale: GAS_SCALE, uniforms: {
        fog: { value: fog.texture }, map: { value: map.texture }, t: now, world, girth, blast: { value: 1 }, blastHeat: { value: 1 }, blastLight: { value: 0 },
        thick: { value: 1 }, amount: { value: 0 }, starlight: { value: 1 }, starSize: { value: 0 }, windAt: { value: 0 },
    } });
    Object.assign(gas.mesh.material, additive); gas.mesh.renderOrder = 5;

    // --- Glows
    const glow = { value: Array.from({ length: 9 }, () => new THREE.Vector4()) }, glowColor = { value: Array.from({ length: 9 }, () => new THREE.Vector4()) };
    const glowGeo = new THREE.InstancedBufferGeometry(), quad = new THREE.PlaneGeometry(2, 2);
    glowGeo.index = quad.index; glowGeo.setAttribute('position', quad.attributes.position);
    glowGeo.setAttribute('which', new THREE.InstancedBufferAttribute(Float32Array.from({ length: 9 }, (_, i) => i), 1)); glowGeo.instanceCount = 9;
    const glows = new THREE.Mesh(glowGeo, new THREE.ShaderMaterial({ ...additive, uniforms: { glow, glowColor }, vertexShader: GLOW_V, fragmentShader: GLOW_F })); glows.renderOrder = 7;

    // Black between the stars and everything else: the sky waits until there is a universe for it to be in
    const veil = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, depthTest: false, uniforms: { k: { value: 0 } },
        vertexShader: `void main(){ gl_Position=vec4(position.xy,1.,1.); }`, fragmentShader: `uniform float k; void main(){ gl_FragColor=vec4(0.,0.,0.,k); }` })); veil.renderOrder = 1;
    for (const m of [veil, gas.mesh, grains, glows]) { m.frustumCulled = false; stuff.add(m); }

    // --- The parts of the app this act moves
    const parts = planets.map((p, i) => ({ ...p, size: p.mesh.userData.size, birth: births[i],
        halo: p.tilt.children.find(c => c.material?.side === THREE.BackSide), ring: p.tilt.children.find(c => c.geometry?.type === 'RingGeometry') }));
    const saturn = parts.find(p => p.ring), rocks = belt.count;

    function put(t, opening) {
        parts.forEach((p, i) => {
            const since = t - p.birth, grown = smoother(-.12, GROW, since), cool = .45 * smooth(0, .7, since) + .55 * smooth(.6, COOL, since), there = since > -.12;
            // It overshoots a little as the last of its share lands
            const size = there ? Math.max(1e-3, grown * (1 + .10 * Math.sin(Math.PI * ramp(.35, 1.5, since)))) : 1e-3;
            p.tilt.visible = there; p.tilt.scale.setScalar(size); p.uniforms.molten.value = 1 - cool;
            if (p.halo) p.halo.scale.setScalar(mix(.94, 1, smooth(.9, 2, since)));   // inside the planet until it has a sky
            if (p.moonOrbit) p.moonOrbit.scale.setScalar(Math.max(1e-3, smoother(.5, 1.9, since)));
            if (p.ring) {
                const k = mix(.38, 1, smoother(.35, 1.7, since)); p.ring.scale.setScalar(k);
                p.uniforms.ringIn.value = p.size * 1.4 * k; p.uniforms.ringOut.value = p.size * 2.5 * k;
            }
            front.value[i] = since > .1 ? 1.35 * smooth(.1, RING_LIGHT + .25, since) : 0; wake.value[i] = smooth(-.8, .5, since);
            world.value[i].set(p.tilt.position.x, p.tilt.position.y, p.tilt.position.z, p.size); girth.value[i] = there ? p.size * size : 0;
            const drawn = smooth(settled - 1.5 + i * .09, settled - .3 + i * .09, t);
            p.path.visible = drawn > 0;
            p.look.trail.value = opening ? Math.min(p.look.trail.value, drawn) : drawn; if (!opening) p.look.full.value = 0;
            // The knot: a coal that flares as the planet comes, and dies as it cools
            const lit = smooth(-.75, .1, since) * (1 - smooth(.1, 1.1, since));
            glow.value[i].set(p.tilt.position.x, p.tilt.position.y, p.tilt.position.z, p.size * mix(3, 7.5, smooth(-.7, .3, since)));
            glowColor.value[i].set(2.6, 1.25, .45, p.size * 1.3).multiplyScalar(lit); glowColor.value[i].w = p.size * 1.3;
        });
        grainLook.axis.value.set(0, 1, 0).applyQuaternion(saturn.tilt.quaternion);
        belt.count = Math.round(rocks * smooth(...BELT, t)); belt.visible = belt.count > 0;
        const out = smoother(settled - 3.2, settled - .2, t); cometOrbit.visible = out > 0; cometOrbit.scale.setScalar(Math.max(1e-3, out));
    }

    // The Sun's heat (setCrush's colours, 0 to 1) and its size, on their own: here it swells evenly, not in jolts
    function shine(heat, size) {
        setCrush(heat); size = Math.max(size, 1e-3);
        corona.scale.multiplyScalar(size / sun.mesh.scale.x); sun.mesh.scale.setScalar(size);
    }

    // --- The film's camera: distance and angles measured from the home view, each eased through these moments
    const KEYS = [   // time, distance / home, turned round, raised, lens
        [0, .30, -2.25, -.10, 46], [bang, .29, -2.2, -.08, 46], [disc - .7, .78, -1.85, .22, 52], [disc + .6, .80, -1.25, .52, 46], [births[2], .78, -.85, .36, 42],
        [births[4], 1.55, -.55, .40, 47], [births[6], 1.95, -.28, .38, 50], [births[7] + .1, 1.98, -.14, .32, 49], [settled - .15, 1, 0, 0, BASE_FOV], [end, 1, 0, 0, BASE_FOV]];
    function along(t, n) {   // a smooth curve through the keys that never overshoots them
        let i = 0; while (i < KEYS.length - 2 && t > KEYS[i + 1][0]) i++;
        const slope = j => { if (j <= 0 || j >= KEYS.length - 1) return 0; const a = (KEYS[j][n] - KEYS[j - 1][n]) / (KEYS[j][0] - KEYS[j - 1][0]), b = (KEYS[j + 1][n] - KEYS[j][n]) / (KEYS[j + 1][0] - KEYS[j][0]); return a * b <= 0 ? 0 : 2 * a * b / (a + b); };
        const A = KEYS[i], B = KEYS[i + 1], h = B[0] - A[0], u = clamp((t - A[0]) / h), u2 = u * u, u3 = u2 * u;
        return A[n] * (2 * u3 - 3 * u2 + 1) + slope(i) * h * (u3 - 2 * u2 + u) + B[n] * (3 * u2 - 2 * u3) + slope(i + 1) * h * (u3 - u2);
    }
    function film(t, ctx) {
        homeShot(ctx.time, home, homeLook);
        const away = 1 - smooth(settled - 1.6, settled - .2, t), far = home.length(), tall = Math.max(1, 1.15 / camera.aspect);
        const angle = Math.atan2(home.x, home.z) + along(t, 2) + ctx.steer.x * -.05 * away, up = clamp(Math.asin(home.y / far) + along(t, 3) + ctx.steer.y * -.035 * away, -1.4, 1.4);
        const d = far * along(t, 1) * mix(1, tall, away * smooth(disc - 1, disc, t));
        camera.position.set(Math.sin(angle) * Math.cos(up), Math.sin(up), Math.cos(angle) * Math.cos(up)).multiplyScalar(d);
        // Look a little towards us while it's wide, so the near side of the disc stays clear of the letterbox
        homeLook.addScaledVector(v.copy(camera.position).setY(0).normalize(), LOOK_NEAR * bump(births[2], births[5], births[7], settled - .3, t));
        camera.up.set(0, 1, 0); camera.lookAt(homeLook); camera.fov = along(t, 4);
        camera.updateProjectionMatrix(); camera.updateMatrixWorld();
    }

    return {
        scene, camera,
        enter(ctx) { stuff.visible = true; corona.renderOrder = ctx.opening ? 0 : 2; put(0, ctx.opening); },
        update(t, dt, ctx) {
            const { look, opening } = ctx, since = t - bang;
            if (!opening) film(t, ctx);
            put(t, opening); now.value = t; aspect.value = camera.aspect;

            // The Sun: in the film it lights as the disc forms; in the opening it is there, and convulses
            let burning = 1;
            if (opening) {
                const going = since > 0 && since < 1.5;
                shine(going ? .1 * bump(0, .1, .16, 1.2, since) : 0, going ? 1 - .12 * Math.exp(-since * 3.2) * Math.sin(since * 13) * (1 - smooth(1, 1.5, since)) : 1);
            } else {
                const lit = t - disc; burning = smooth(0, IGNITE * .5, lit);
                if (lit <= 0) setCrush(2);
                else shine(1 - smooth(IGNITE * .35, IGNITE, lit), smooth(0, .22, lit) * mix(.3, 1, smoother(.1, IGNITE, lit)) * (1 + .07 * Math.sin(Math.PI * ramp(IGNITE * .6, IGNITE * 1.5, lit))));
            }


            // Gas
            const storm = 1 - Math.exp(-Math.max(since, 0) / .6), u = gas.uniforms;
            u.blast.value = (opening ? 100 : 5) + 3000 * storm; u.blastHeat.value = Math.exp(-Math.max(since, 0) * 1.1);
            u.blastLight.value = since > 0 ? (opening ? .3 : 1) * smooth(0, .08, since) * (1 - smooth(.45, 1.25, since)) : 0;
            u.thick.value = 1 + (opening ? 1.5 : 5) * (1 - smoother(disc - .9, disc + 1.1, t)); u.amount.value = smooth(disc - .55, disc + .6, t) / Math.sqrt(u.thick.value) * (1 - smooth(settled - .5, settled, t));
            u.starlight.value = opening ? .85 : mix(.35, 1, burning) + .7 * bump(0, .35, .5, 1.6, t - disc); u.starSize.value = sun.mesh.visible ? 100 * sun.mesh.scale.x : 0;
            u.windAt.value = t > WIND[0] ? mix(100, RIM + 200, smooth(WIND[0], WIND[1], t)) : 0;
            gas.mesh.visible = u.blastLight.value > .002 || u.amount.value > .002;
            if (gas.mesh.visible) {
                if (u.amount.value > .002) { const was = renderer.getRenderTarget(); renderer.setRenderTarget(map); renderer.render(stage, flat); renderer.setRenderTarget(was); }
                gas.draw(camera);
            }

            // Grains
            grains.visible = since > 0 && t < settled + .6;
            grainLook.spread.value = opening ? .75 : .1; grainLook.start.value = opening ? 88 : 5; grainLook.dim.value = mix(opening ? .08 : .05, 1, smooth(.05, opening ? 1.7 : 1.1, since));
            grainLook.cut.value = .82 * (1 - smooth(.15, 1.1, since));
            grainLook.shutter.value = mix(1 / 26, 1 / 48, smooth(disc - .8, disc, t));
            grainLook.pixel.value = 1 / (innerHeight * .5 * renderer.getPixelRatio());

            // The point, and what is left of it until the Sun takes over
            const tremble = opening ? 0 : .8 + .2 * Math.sin(t * 61) * Math.sin(t * 37 + 1), core = opening ? 0 : since < 0 ? tremble : mix(1.6, .5, smooth(0, .9, since)) * (1 - smooth(.2, .9, t - disc));
            glow.value[8].set(0, 0, 0, since < 0 ? camera.position.length() * .22 : mix(260, 420, smooth(0, .7, since)));
            glowColor.value[8].set(4.2, 3.7, 3.4, 0).multiplyScalar(core);
            glows.visible = core > 0 || t > births[0] - 1;

            // The lens
            veil.material.uniforms.k.value = opening ? .55 * bump(0, .3, 1.6, 5, since) : 1 - .55 * smooth(0, 1.4, since) - .45 * smooth(disc, births[6], t); veil.visible = veil.material.uniforms.k.value > .001;
            v.set(0, 0, 0).project(camera); const x = v.x * .5 + .5, y = v.y * .5 + .5;
            if (since > 0 && since < 1.6) look.shock.set(x, y, .08 + 1.5 * (1 - Math.exp(-since * 1.6)), .35 * smooth(0, .06, since) * (1 - smooth(.35, 1.4, since)));
            if (!opening) {
                const cooled = smooth(.04, .35, since);   // the white goes out through gold and orange
                look.flash.set(9, mix(7.8, 3.4, cooled), mix(6.2, .7, cooled), since > 0 ? smooth(0, .035, since) * (1 - smooth(.05, .5, since)) ** 3 : 0);
                look.flare.set(x, y, since < 0 ? .5 * tremble : Math.max(1.3 * (1 - smooth(.2, 1.6, since)), smooth(disc, disc + .5, t) * (1 + .8 * (1 - smooth(disc + .5, disc + 1.6, t)))));
                look.bars = 1 - smooth(settled, end - .05, t); look.shake = .7 * Math.exp(-Math.max(since, 0) * 2.4) * (since > 0 ? 1 : 0);
                look.bloom = mix(.3, .42, bump(bang, bang + .1, disc, births[1], t));
            } else if (since > 0) { look.bloom = mix(.3, .7, bump(0, .08, .2, 1.4, since)); look.exposure = 1 + .5 * bump(0, .07, .12, .9, since); look.shake = .35 * bump(0, .06, .15, 1.3, since); }
        },
        leave() {
            stuff.visible = false; setCrush(0); corona.renderOrder = 0; belt.count = rocks; belt.visible = cometOrbit.visible = sky.visible = true; cometOrbit.scale.setScalar(1);
            for (const p of parts) {
                p.tilt.visible = p.path.visible = true; p.tilt.scale.setScalar(1); p.uniforms.molten.value = 0; p.halo?.scale.setScalar(1); p.moonOrbit?.scale.setScalar(1);
                if (p.ring) { p.ring.scale.setScalar(1); p.uniforms.ringIn.value = p.size * 1.4; p.uniforms.ringOut.value = p.size * 2.5; }
            }
        },
    };
}
