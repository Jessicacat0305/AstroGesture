// supernova.js — act 1 of the film: the Sun dies and takes the planets with it.
//
// It starts in the app's own scene, exactly where you were standing. Behind the white of the explosion
// everything is restaged on a line: the Sun at 0, Earth, Jupiter and Saturn out along +z, and the
// camera flying backwards along that line in one move, looking back at what is happening to them.
//
// Nothing here is simulated. Every slab, rock and spark knows where it is at any moment, and the
// moment comes from `clock`, which runs slower while Earth breaks up.

import * as THREE from 'three';
import { BASE_FOV, camera, scene } from '../scene.js';
import { belt, cometOrbit, corona, planets, shared, solarSystem, sun } from '../bodies.js';
import { clamp, gradual, mix, reducedMotion } from '../helpers.js';
import { setCrush } from './crush.js';
import { bump, ramp, random, screen, smooth, smoother } from './kit.js';
import { CUES } from './timeline.js';

const C = CUES.supernova;
const EARTH = new THREE.Vector3(0, 0, 700), EARTH_R = 28;
const JUPITER = new THREE.Vector3(-430, -50, 1150), JUPITER_R = 210;
const SATURN = new THREE.Vector3(560, 150, 2250), SATURN_R = 165, RING_IN = 1.32, RING_OUT = 2.45;
const REMNANT_R = 2450;                       // how big the wreck ends up
const SLOW = 0.13;                            // how slow the slow motion is
const DETAIL = 46, PLATES = 30, PIECES = 230, THINNEST = .085, FLYERS = 9; // Earth: how finely it is cut up, and into how many slabs and pieces of slab
const ROCKS = 16000, CHIPS = 14000, SPARKS = 9000, EMBERS = 1500, RING_DUST = 130000;
const RISE = new THREE.Vector3(0.52, 0.854, 0);   // which edge of Earth the star rises over
const FACING = { lat: 24, lon: 47 };              // the part of Earth in the middle of the night side

// ---------------------------------------------------------------------------------------- GLSL

// Noise read from a small 3D texture of random numbers: four at once, for the price of one fetch
const GRAIN = `uniform highp sampler3D grain;
vec4 n4(vec3 p){ vec3 i=floor(p), f=p-i; f=f*f*(3.-2.*f); return textureLod(grain,(i+f+.5)/64.,0.); }
float ridge(float n){ return clamp(1.-abs(2.*n-1.),0.,1.); }
float bell(float x){ return exp(-x*x); }
// The colour of hot rock: 0 black, .4 dull red, 1 yellow-white
vec3 ember(float h){ h=max(h,0.); return vec3(2.9*pow(h,1.5),1.35*pow(h,2.8),.62*pow(h,4.6)); }`;

// Where a march starts, a little different for every pixel, so its steps show as film grain and not as bands
const SPECK = `float speck(){ return texelFetch(grain,ivec3(ivec2(gl_FragCoord.xy)&63,7),0).x; }`;

// Light scattered towards you by the dust around a bright point, along the ray as far as `far`
const HAZE = `uniform vec3 heart; uniform float glow, unit;
vec3 haze(vec3 ro, vec3 rd, float far){ vec3 o=(heart-ro)/unit; float b=dot(o,rd), h=sqrt(max(dot(o,o)-b*b,0.)+.05);
  return vec3(1.,.46,.16)*glow*(atan((far/unit-b)/h)+atan(b/h))/(h*(1.+1.6*h*h)); }`;

const SPHERE_UV = `
vec4 onGlobe(sampler2D m, vec3 d){ vec2 u=vec2(atan(d.z,-d.x)*.15915494,asin(clamp(d.y,-1.,1.))*.31830989+.5), x=dFdx(u), y=dFdy(u);
  x.x-=floor(x.x+.5); y.x-=floor(y.x+.5); return textureGrad(m,vec2(fract(u.x),u.y),x,y); }`;

const TURN = `vec3 turn(vec3 p, vec3 k, float a){ float c=cos(a), s=sin(a); return p*c+cross(k,p)*s+k*dot(k,p)*(1.-c); }`;

// The held breath: a point of light in a disc of dust, seen from anywhere. Drawn at the far plane, so planets are cut out of it
const HUSH = `uniform vec3 eye; uniform float point, dust, fall; uniform vec2 px; varying vec3 vRay; ${GRAIN}
void main(){ vec3 rd=normalize(vRay), s=normalize(-eye); float d=length(eye), a=acos(clamp(dot(rd,s),-1.,1.));
  float down=-eye.y/(abs(rd.y)<1e-4?1e-4:rd.y); vec3 hit=eye+rd*max(down,0.); float r=length(hit.xz), seen=step(0.,down)*smoothstep(5200.,1800.,r);
  vec2 dir=hit.xz/max(r,1.); float w=log(r+20.)*2.6+fall, spin=log(r+20.)*1.7+fall*.35; dir=mat2(cos(spin),sin(spin),-sin(spin),cos(spin))*dir;
  float streak=n4(vec3(dir*5.,w)).x*.6+n4(vec3(dir*17.,w*1.6)).y*.4;
  vec3 c=vec3(1.,.47,.22)*dust*seen*(.25+1.5*streak*streak)*70./(r+90.)*smoothstep(0.,320.,r)*min(.5/abs(rd.y),2.);
  c+=vec3(.55,.7,1.)*dust*exp(-a*7.)*.10;
  float q=a/px.y; c+=vec3(.8,.9,1.)*point*(90.*exp(-q*q*.25)+2.2/(1.+q*q*.02)+.05/(1.+q*.05));
  gl_FragColor=vec4(c,1.); }`;

// Behind Earth: the star, the wall of light that comes from it, and Earth's own burst core
const BLAZE = `uniform vec3 center; uniform float flow, star, starGain, wall, wallGain, core, coreGain, bodyR; ${GRAIN} ${SPECK} ${HAZE}
vec3 picture(vec3 ro, vec3 rd, vec2 uv){
  vec3 s=normalize(-ro), c=vec3(0.); float a=acos(clamp(dot(rd,s),-1.,1.)); vec3 side=normalize(rd-s*dot(rd,s)+vec3(1e-5,0.,0.));
  float q=a/star; c+=vec3(9.,9.5,10.5)*starGain*exp(-q*q*q*1.2); { vec4 r1=n4(vec3(side.xy*7.,2.)), r2=n4(vec3(side.xy*23.,flow*.4)); float beams=pow(r1.x*.6+r2.x*.4,4.)*5.; c+=vec3(1.3,1.02,.80)*starGain*(.7/(1.+q*q*.9)+(.02+.16*beams)/(1.+q*q*.035)); }
  if(wallGain>0.){
    float l=log(a+.03), inside=smoothstep(wall,wall*.72,a);
    vec4 n=n4(vec3(side.xy*3.2,l*1.5-flow*1.5)), m=n4(vec3(side.xy*9.+n.xy*.9,l*2.6-flow*2.6)), k=n4(vec3(side.xy*31.+m.xy*1.2,l*4.-flow*4.));
    float rays=pow(n.x*.45+m.y*.35+k.z*.2,2.6)*5.2, knots=pow(ridge(m.x)*ridge(k.y),3.);
    vec3 hot=mix(vec3(1.6,.34,.05),vec3(2.3,1.35,.6),smoothstep(.25,1.4,rays)); hot=mix(hot,vec3(2.2,1.9,1.7),exp(-a*7.));
    float fall=.02+.26*exp(-a*2.2)+.7*exp(-a*11.);
    c+=hot*(rays*.8+knots*.9)*fall*inside*wallGain;
    // the front itself, with ripples behind it
    float x=(wall*(1.+.10*(n.z-.5)+.05*(m.z-.5))-a)/(.02+wall*.05), rip=exp(-x*x)+step(0.,x)*exp(-x*.32)*(.5+.5*cos(x*2.4+m.x*3.))*.55;
    c+=vec3(1.5,1.25,1.1)*rip*(.35+1.1*m.y)*wallGain*smoothstep(2.6,.4,wall)*.8;
  }
  if(core>0.){   // Earth's core, burst open
    vec3 o=(ro-center)/bodyR; float b=dot(o,rd), d=b*b-dot(o,o)+core*core;
    if(d>0.){ d=sqrt(d); float t0=max(-b-d,0.), t1=-b+d, dt=(t1-t0)/22., t=t0+dt*speck(), sum=0., heat=0.;
      if(t1>0.) for(int i=0;i<22;i++){ vec3 p=(o+rd*t)/core; float r=length(p); vec3 u=normalize(p+1e-4);
        vec4 w=n4(p*2.3+vec3(0.,0.,-flow*.3)); vec4 v=n4(u*5.+w.xyz*1.6+r*1.2-flow*.4), z=n4(p*11.+w.yzx*2.);
        float dens=smoothstep(1.,.62,r)*smoothstep(1.,.15,r+(w.x-.5)*1.1+(v.x-.5)*.7)*(.10+2.4*pow(ridge(v.y)*.6+ridge(z.x)*.4,3.));
        sum+=dens*dt; heat+=dens*dt*smoothstep(1.05,.1,r+(z.y-.5)*.3); t+=dt; }
      heat/=max(sum,1e-3); c+=mix(vec3(1.4,.22,.03),vec3(4.8,2.6,1.1),heat*heat)*(1.-exp(-sum*1.5))*coreGain; }
    c+=haze(ro,rd,1e5);
  }
  return c;
}`;

// Gas driven past a ball: the bow shock that stands in front of it, and what is stripped off it streaming away behind.
// Worked out with the ball at the origin, radius 1, and the wind blowing towards +z
const WAKE = `uniform vec3 center; uniform float bodyR, ball, front, flow, shock, tail, tone, spread; uniform mat3 globe; uniform sampler2D map; ${GRAIN} ${SPECK}
vec3 picture(vec3 ro, vec3 rd, vec2 uv){
  vec3 o=(ro-center)/bodyR; float near=0., far=60.;
  float iz=1./(abs(rd.z)<1e-4?1e-4:rd.z), za=(-1.7-o.z)*iz, zb=(spread*2.4-o.z)*iz; near=max(near,min(za,zb)); far=min(far,max(za,zb));
  float A=dot(rd.xy,rd.xy)+1e-6, B=dot(o.xy,rd.xy), D=B*B-A*(dot(o.xy,o.xy)-spread*spread);
  if(D<=0.) return vec3(0.); D=sqrt(D); near=max(near,(-B-D)/A); far=min(far,(-B+D)/A);
  float b=dot(o,rd), d=b*b-dot(o,o)+ball*ball; if(d>0.&&-b-sqrt(d)>0.) far=min(far,-b-sqrt(d));
  if(far<=near) return vec3(0.);
  float dt=(far-near)/float(STEPS), t=near+dt*speck(); vec3 c=vec3(0.);
  for(int i=0;i<STEPS;i++){ vec3 p=o+rd*t; float r=length(p.xy), z=p.z;
    // most of the box is empty: noise is only worth reading near the shock and in the tail
    float here=smoothstep(front,front-.5,z), arch=sqrt(max(2.5*(z+1.32),0.)), y0=(r-1.02-.10*max(z,0.))/(.05+.13*max(z+.4,0.));
    if(here>.001&&((z<4.5&&r<arch*1.09+.25&&r>arch*.85-.8)||(z>-.75&&y0>-1.9&&y0<7.))){
      float open=1./(1.+.16*max(z,0.)); vec3 q=vec3(p.xy*open,z*.34-flow);
      vec4 w=n4(vec3(p.xy*open*1.7,z*.25-flow*.6)), a=n4(vec3(q.xy*4.2+w.xy*1.3,q.z*1.2)), e=n4(vec3(q.xy*13.+a.xy*1.4,q.z*2.1)), g=n4(vec3(q.xy*37.+e.xy,q.z*2.6));
      // the shock: a thin curved sheet, rippled
      float bow=sqrt(max(2.5*(z+1.32+.10*(w.z-.5)),0.)), x=(r-bow*(1.+.10*(w.w-.5)+.05*(a.w-.5)))/(.045+.022*max(z+1.,0.));
      float sheet=exp(-x*x)*(.35+1.2*a.z*a.z)+exp(-max(-x,0.)*.35)*step(x,0.)*.05*(.3+e.x);
      sheet*=smoothstep(4.5,-.5,z);
      // the tail: threads that leave from the edge of the ball
      float edge=1.02+.10*max(z,0.)+.05*(w.x-.5), thick=.05+.13*max(z+.4,0.), y=(r-edge)/thick;
      float skin=smoothstep(-1.3,0.,y)*exp(-max(y,0.)*.75)*smoothstep(-.75,.1,z)*exp(-max(z,0.)*.22);
      float threads=pow(a.x*.5+e.y*.32+g.x*.18,4.6)*17.+pow(ridge(e.z)*ridge(g.y),4.)*1.6;
      vec3 lit;
      if(tone>.5){ vec3 k=globe*normalize(vec3(p.xy/max(r,1e-3)+(a.xy-.5)*.3,.35-.2*z)); vec2 m=vec2(atan(k.z,-k.x)*.15915494+.5,asin(clamp(k.y,-1.,1.))*.31830989+.5);
        lit=textureLod(map,m,2.).rgb; lit=pow(lit,vec3(1.8))*vec3(2.1,1.15,.58)+vec3(.35,.12,.03)*exp(-max(z+.3,0.)*1.4); }
      else lit=mix(vec3(1.5,1.7,2.1),mix(vec3(1.7,.62,.16),vec3(.32,.85,1.15),smoothstep(.42,.62,w.y)),smoothstep(-.4,1.1,z));
      c+=(lit*skin*threads*tail*.7+mix(vec3(1.25,1.05,1.),vec3(1.6,.6,.2),tone)*sheet*shock*.55)*here*dt*smoothstep(0.,.7,t);
    }
    t+=dt; }
  return c;
}`;

// The wreck of the star, like the Crab or Cassiopeia A. Its gas lies in thin crumpled sheets, one inside another. The ray looks
// for the places where it passes through one and works out the threads on the sheet exactly there, so they stay needle-sharp;
// a sheet seen edge-on is brighter, as in the real ones. Red and rust outside, gold, then teal inside.
// At the end everything runs down into the middle: gas now at r came from the radius (r³ + sink³)^⅓, so the middle goes first
const REMNANT = `uniform float size, gain, sink, heat; ${GRAIN} ${SPECK}
uniform float steps; const float SHEETS=8.; vec4 fold; vec3 whence;
float sheet(vec3 p){ p*=vec3(.80,1.06,.95); float now=length(p)+1e-4, r=pow(now*now*now+sink*sink*sink,1./3.), tw=.9*sink*sink/(now*now+.08);
  p*=r/now; p.xy=mat2(cos(tw),sin(tw),-sin(tw),cos(tw))*p.xy; whence=p; vec3 lean=(n4(p*.85+9.4).xyz-.5)*.55; fold=n4(p*1.45+3.1); vec4 v=n4(p*3.7+fold.xyz*1.3), k=n4(p*9.+v.xyz); r=length(p+lean*smoothstep(0.,.5,r));
  r*=1.+.22*smoothstep(-.70,-1.05,whence.y);   // nothing hangs down into the caption
  return r*(1.+.44*(fold.w-.5)+.34*(v.w-.5)+.11*(k.w-.5))*SHEETS; }
vec3 threads(float id){ vec3 q=whence+(fold.xyz-.5)*.38; float out_=id/SHEETS;
  vec4 a=n4(q*4.3+id*5.7), b=n4(q*10.7+a.xyz*1.1), g=n4(q*27.+b.xyz), h=n4(q*68.+g.xyz*.8);
  float one=pow(ridge(a.x*.78+b.x*.17+g.z*.05),19.), two=pow(ridge(b.y*.76+g.x*.24),17.), three=pow(ridge(g.y*.62+h.x*.38),6.), patchy=smoothstep(.43,.64,fold.z*.65+a.z*.35);
  float lace=one*(.35+2.4*three+1.5*two)*(.12+patchy)+two*(.15+1.2*three)*patchy*.8+three*.03*patchy, knot=pow(h.y*.6+g.w*.4,12.)*9.*one, veil=(.010+.05*b.z*b.z)*patchy;
  vec3 gold=mix(vec3(1.9,.58,.10),vec3(2.3,1.45,.72),smoothstep(.15,1.1,lace)), rust=vec3(1.55,.20,.05), teal=vec3(.10,.78,.86);
  vec3 tint=mix(gold,rust,smoothstep(.62,.95,out_+(a.w-.5)*.7)); tint=mix(tint,teal,smoothstep(.62,.30,out_+(a.y-.5)*.55)*.9);
  vec3 c=(tint*(lace*1.5+veil)+vec3(2.4,1.7,1.)*knot)*mix(.10,1.,smoothstep(3.5,7.,id)); return c*(1.+heat)+heat*vec3(1.7,.52,.12)*veil*2.; }
vec3 picture(vec3 ro, vec3 rd, vec2 uv){
  vec3 o=ro/size; float b=dot(o,rd), d=b*b-dot(o,o)+2.1; if(d<=0.) return vec3(0.); d=sqrt(d);
  float near=max(-b-d,0.), far=-b+d; if(far<=near) return vec3(0.);
  float dt=(far-near)/steps, t=near+dt*speck()*.5, was=sheet(o+rd*t), clear=1.; vec3 c=vec3(0.);
  for(int i=0;i<STEPS;i++){ if(float(i)>=steps||clear<.02) break; t+=dt; vec3 p=o+rd*t; float is=sheet(p), id=max(floor(was),floor(is));
    if(floor(was)!=floor(is)&&id>3.5&&id<7.5&&clear>.02){
      float x=clamp((id-was)/(is-was),0.,1.), at=t-dt*(1.-x), slope=abs(is-was)/dt; sheet(o+rd*at);
      vec3 e=threads(id)*min(SHEETS/(slope+.5),1.9)*.36*smoothstep(0.,.35,at); c+=e*clear; clear*=1.-min(.10+.22*dot(e,vec3(.33)),.6);
    }
    float r=length(p); c+=(heat*vec3(1.6,.9,.45)*exp(-r*r*60.)*1.2+vec3(.05,.13,.17)*smoothstep(.75,.35,is/SHEETS)*smoothstep(.08,.35,is/SHEETS)*fold.y*1.3)*dt*clear; was=is; }
  return c*gain;
}`;

// Earth, whole and in pieces. Each piece of crust moves as one: its own tumble inside its slab's
const SLAB_V = `attribute vec4 info; uniform highp sampler2D moves; uniform float after, swell, bodyR; uniform vec3 center, lens;
varying vec3 vDir, vW, vN; varying vec4 vInfo; ${TURN}
void main(){ int id=int(info.y+.5); vec4 a=texelFetch(moves,ivec2(0,id),0), b=texelFetch(moves,ivec2(1,id),0), c=texelFetch(moves,ivec2(2,id),0);
  vec4 A=texelFetch(moves,ivec2(3,id),0), B=texelFetch(moves,ivec2(4,id),0), V=texelFetch(moves,ivec2(5,id),0);
  float big=max(after-A.w,0.), own=max(big-a.w,0.); vec3 p=position, n=normalize(position), m=a.xyz;
  p=m+turn(p-m,b.xyz,b.w*own)+c.xyz*own; n=turn(n,b.xyz,b.w*own);
  p=A.xyz+turn(p-A.xyz,B.xyz,B.w*big)+V.xyz*big; n=turn(n,B.xyz,B.w*big);
  vec3 mid=A.xyz+turn(m-A.xyz,B.xyz,B.w*big)+V.xyz*big;
  p+=A.xyz*swell*(.4+V.w); vec3 off=mid-lens; float l=length(off); p+=off/max(l,.01)*.9*exp(-l*l*1.6)*step(.001,big);   // never through the lens
  vDir=normalize(position); vInfo=info; vN=n; vW=center+p*bodyR; gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.); }`;
const SLAB_F = `uniform sampler2D map, night, clouds; uniform mat3 globe; uniform vec3 rise; uniform float dark, burn, crack, after, time, coreLight, fire;
varying vec3 vDir, vW, vN; varying vec4 vInfo; ${GRAIN} ${HAZE} ${SPHERE_UV}
void main(){ vec3 g=globe*vDir, V=normalize(cameraPosition-vW), flat_=normalize(cross(dFdx(vW),dFdy(vW))+1e-9), N=vInfo.w<.5?normalize(vN):flat_, c;
  float cut=max(vInfo.x,0.), deep=clamp(vInfo.z,0.,1.); vec3 at=vDir*(1.-.22*deep*step(.5,vInfo.w)); vec4 a=n4(at*7.), b=n4(at*23.+a.xyz), f=n4(at*71.+b.xyz*.6), h=n4(at*mix(330.,190.,step(.5,vInfo.w)));
  vec3 toCore=heart-vW; float dc=length(toCore)/unit; toCore/=max(length(toCore),1e-3);
  vec3 K=normalize(vec3(-.62,.55,.50)); vec3 key=vec3(1.,.84,.70)*fire, back=vec3(1.,.62,.3)*fire*1.6;
  if(vInfo.w<.5){   // the ground
    vec3 alb=onGlobe(map,g).rgb; float ang=acos(clamp(-vDir.z,-1.,1.));
    float lands=ang+.35*(a.x-.5)+.12*(b.x-.5), burnt=smoothstep(burn,burn-.10,lands), line=bell((lands-burn)/.045);
    // before: city lights, and clouds you can only just make out
    vec3 lamp=onGlobe(night,g).rgb; float lit=smoothstep(.012,.55,lamp.r-lamp.b*.30), cl=onGlobe(clouds,normalize(g+vec3(0.,0.,time*.004))).a;
    float dots=pow(h.x*.6+f.y*.4,3.)*6., turnOff=dot(rise,vDir)*-.5+.5;
    vec3 block=floor(g*34.+a.xyz*2.); float when=turnOff*.62+.38*fract(sin(dot(block,vec3(12.9,78.2,37.7)))*4375.85), left=1.-smoothstep(when-.012,when+.012,dark*1.08);
    float gasp=bell((dark*1.08-when+.02)/.02)*step(.001,dark);
    c=vec3(1.,.60,.27)*min((lit*.75+lit*lit*1.1)*(.35+dots*.75),1.9)*(left+gasp*.6)*(1.-cl*.75)*(1.-burnt);
    c+=(alb*vec3(.008,.010,.015)+vec3(.006,.008,.012)*cl);
    // after: scorched, still the map you know, lit by the burning gas
    vec3 bump=normalize(N+(b.xyz-.5)*.55+(f.xyz-.5)*.45); float lamb=max(dot(bump,K),0.), lum=dot(alb,vec3(.3,.6,.1));
    vec3 ash=mix(alb*vec3(1.,.90,.80),vec3(lum)*vec3(.55,.42,.34),.25)*(.22+.75*b.y*(.5+f.y));
    vec3 s=ash*(key*lamb*1.05+back*pow(1.-max(dot(N,V),0.),3.)*.55+vec3(.05,.035,.03)*fire);
    float hair=pow(ridge(b.z)*ridge(a.y),9.)*1.2, near_=exp(-cut*70.)*smoothstep(0.,.1,after);
    s+=ember(hair*.7+near_*.55*(.4+b.w))*.7;
    c=mix(c,s,burnt)+vec3(3.4,1.7,.75)*line*step(.01,burn-1.)*(.5+f.x)*(1.-smoothstep(0.,.05,after));
    // the cracks themselves run ahead of the fire
    float ran=smoothstep(crack,crack-.25,3.14159-ang+.9*(a.z-.5)+.4*(dot(rise,vDir)*-.5+.5));
    float big=smoothstep(crack-.3,crack-2.2,3.14159-ang), w=.0018+.0085*big; float slit=bell(max(deep,0.)/w)*1.3+.16*exp(-deep/(w*6.))+bell(cut/.0013)*.45*smoothstep(.0,.7,b.x*.6+big*.6);
    c+=(vec3(4.6,2.1,.7)*slit*(.6+.8*b.x)+ember(pow(ridge(b.y*.7+f.y*.3),16.)*.8*exp(-min(cut,deep)*26.)))*ran*(1.-.93*smoothstep(0.,.22,after));
  } else {   // the broken sides and the molten underneath
    float rough=b.x*.5+f.x*.3+h.x*.2, layer=n4(vec3(deep*13.+a.x*2.5+b.y*.8,a.y*3.,3.)).x;
    N=normalize(N+(b.xyz-.5)*.8+(f.xyz-.5)*.9);
    vec3 rock=mix(vec3(.10,.075,.06),vec3(.30,.21,.15),layer*.7+rough*.4);
    float cool=1./(1.+after*.5), hot=smoothstep(.30,1.25,deep+(rough-.5)*.95)*cool*.95;
    if(vInfo.w>1.5) hot=(.10+1.05*pow(ridge(b.x)*.65+ridge(f.y)*.35,5.)+.22*smoothstep(.55,.75,a.y)-.10*a.x)*cool;
    c=rock*(key*max(dot(N,K),0.)*.8+vec3(1.,.50,.20)*coreLight*max(dot(N,toCore)*.8+.2,0.)/(.35+dc*dc)*1.5)+ember(hot);
  }
  float far=distance(cameraPosition,vW); c+=haze(cameraPosition,-V,far);
  gl_FragColor=vec4(c,1.); }`;

// Earth's air with the star behind it: real scattering, summed along the line of sight. Heights are in units of Earth's radius
const AIR_V = `varying vec3 vW; void main(){ vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`;
const AIR_F = `uniform vec3 center; uniform float bodyR, light, thick; varying vec3 vW;
const float H=.0085, TOP=1.06;
// How much air a ray crosses on its way out, after Chapman and Schüler
float chapman(float r, float mu){ float X=1./H, x=r/H, c=sqrt(x), h=exp(X-x);
  if(mu>=0.) return c/(c*mu+1.)*h; float x0=sqrt(max(1.-mu*mu,0.))*x; return max(2.*sqrt(x0)*exp(min(X-x0,50.))-c/(1.-c*mu)*h,0.); }
void main(){ vec3 o=(cameraPosition-center)/bodyR, rd=normalize(vW-cameraPosition), s=normalize(-center);
  float b=dot(o,rd), q=dot(o,o), d=b*b-q+TOP*TOP; if(d<=0.) discard; d=sqrt(d); float t0=max(-b-d,0.), t1=-b+d, g=b*b-q+1.; if(g>0.&&-b-sqrt(g)>0.) t1=-b-sqrt(g);
  const vec3 BR=vec3(5.8,13.5,33.1)*.050; float dt=(t1-t0)/18., mu=dot(rd,s), seen=0.; vec3 sum=vec3(0.), haze_=vec3(0.);
  for(int i=0;i<18;i++){ vec3 p=o+rd*(t0+dt*(float(i)+.5)); float r=max(length(p),1.0001), dens=exp((1.-r)/H)*dt/H; seen+=dens*.5;
    float sunward=chapman(r,dot(p,s)/r); vec3 T=exp(-(BR+.03)*(sunward+seen)*H*thick*9.); seen+=dens*.5; sum+=T*dens; haze_+=T*dens; }
  float ray=.0597*(1.+mu*mu), mie=.0796*(1.-.80)/pow(max(1.80-1.79*mu,.01),1.5)*2.6;
  vec3 c=(sum*BR*ray*1.5+haze_*vec3(1.,.86,.7)*mie*.22)*H*light*thick;
  gl_FragColor=vec4(c,1.); }`;

// Broken rock, thrown out of Earth. Thousands of small tumbling lumps
const ROCK_V = `attribute vec4 seed, way; uniform float after, bodyR; uniform vec3 center, lens; varying vec3 vW, vO; varying float vHeat, vTone; ${TURN}
void main(){ vO=position+seed.xyz*40.; float t=max(after-way.w*.12,0.), v=.5+3.2*seed.x*seed.x; vec3 d=way.xyz, p=d*(.72+.2*seed.y)+d*v*t+vec3(0.,0.,1.)*(.35+seed.y)*t*(.6+t);
  vec3 off=p-lens; float l=length(off); p+=off/max(l,.01)*.55*exp(-l*l*3.);
  vec3 k=normalize(way.zxy+.3), q=position*(1.+.55*sin(position.yzx*3.+seed.w*40.)); float s=.0030+.026*pow(seed.z,12.);
  q=turn(q*vec3(1.,.7,.85),k,t*(2.+9.*seed.y)*(1.-.7*seed.z)+seed.w*9.);
  vHeat=(1.-.65*seed.w)/(1.+t*(1.3+seed.y*1.8)); vTone=seed.w; vW=center+(p+q*s*smoothstep(0.,.05,t))*bodyR; gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.); }`;
const ROCK_F = `uniform float fire, coreLight; varying vec3 vW, vO; varying float vHeat, vTone; ${GRAIN} ${HAZE}
void main(){ vec3 N=normalize(cross(dFdx(vW),dFdy(vW))+1e-9), V=normalize(cameraPosition-vW), o=heart-vW; float d=length(o)/unit; o/=max(length(o),1e-3);
  vec4 g=n4(vO*3.1), k=n4(vO*9.); N=normalize(N+(k.xyz-.5)*.7); vec3 alb=mix(vec3(.07,.055,.045),vec3(.22,.16,.12),vTone*.5+g.y*.5);
  vec3 c=alb*(vec3(1.,.72,.5)*fire*max(dot(N,normalize(vec3(-.62,.55,.5))),0.)*1.4+vec3(1.,.55,.24)*coreLight*max(dot(N,o),0.)/(.35+d*d)*2.6)+ember(vHeat*(.25+1.1*pow(ridge(g.x*.6+k.x*.4),4.)+.25*max(dot(N,o),0.)));
  gl_FragColor=vec4(c+haze(cameraPosition,-V,distance(cameraPosition,vW)),1.); }`;

// Anything small and bright is a streak from where it was a moment ago to where it is now. `PLACE` says where that is
const streakV = place => `attribute vec4 seed, more; uniform float now, before, wide; uniform vec2 px; uniform vec3 eye, eyeBefore; varying vec3 vTint; varying vec2 vAt; ${GRAIN}
${place}
void main(){ vec3 tint=vec3(0.), t2; float w=wide; vec4 a=viewMatrix*vec4(put(now,eye,tint,w),1.); float w2=wide; vec3 old=put(before,eyeBefore,t2,w2)-eyeBefore+eye; vec4 b=viewMatrix*vec4(old,1.);
  gl_Position=vec4(2.,2.,2.,1.); vTint=vec3(0.); vAt=position.xy;
  if(a.z<-4.&&b.z<-4.&&dot(tint,tint)>1e-7){ vec4 A=projectionMatrix*a, B=projectionMatrix*b; vec2 s=(A.xy/A.w-B.xy/B.w)/px; float l=length(s); vec2 d=l>.001?s/l:vec2(1.,0.);
    float r=max(w*projectionMatrix[1][1]/A.w/px.y,.75), dim=min(w*projectionMatrix[1][1]/A.w/px.y/.75,1.); vec4 at=position.x>0.?A:B;
    at.xy+=(d*sign(position.x)*r+vec2(-d.y,d.x)*position.y*r)*px*at.w; gl_Position=at; vTint=tint*dim*r*2.4/(r*2.4+l); vAt=vec2(position.x,position.y); } }`;
const STREAK_F = `varying vec3 vTint; varying vec2 vAt; void main(){ float e=1.-abs(vAt.y); gl_FragColor=vec4(vTint*e*e*(3.-2.*e)*smoothstep(-1.,.3,vAt.x)*smoothstep(1.,.7,vAt.x),1.); }`;
// out of Earth as it breaks
const CHIP = `uniform vec3 center, lens; uniform float bodyR; vec3 put(float t, vec3 at, out vec3 tint, inout float w){ vec3 d=normalize(more.xyz+1e-3); float s=max(t-seed.w*.1,0.), v=1.2+6.5*seed.x*seed.x;
  vec3 p=d*(.8+.15*seed.y)+d*v*s/(1.+s*.35)+(n4(d*4.+seed.y).xyz-.5)*s*.8+vec3(0.,0.,1.)*s*(.6+s); float h=(1.1-.5*seed.z)/(1.+s*(.9+1.2*seed.y)); w*=.4+1.6*pow(seed.z,6.);
  tint=vec3(6.,2.6,.8)*h*h*h*step(.0001,s)*smoothstep(.0,.35,length(p-lens)); return center+p*bodyR; }`;
// the asteroid belt and everything else that is on the move, in a box that travels with the camera
const SPARK = `uniform float crowd; uniform vec3 box; vec3 put(float t, vec3 at, out vec3 tint, inout float w){
  vec3 drift=vec3(0.,0.,900.*(.3+seed.w)*t); vec3 p=seed.xyz*box+drift; p=at+mod(p-at,box)-box*vec3(.5,.5,1.); float z=-(p.z-at.z)/box.z; w*=.35+2.4*pow(more.x,7.);
  float r=length(p.xy-at.xy); tint=mix(vec3(3.4,1.15,.25),vec3(3.2,2.3,1.5),more.y*more.y)*(.25+2.*more.z*more.z)*step(more.w,crowd)*smoothstep(1.,.6,z)*smoothstep(0.,.06,z)*smoothstep(40.,160.,r); return p; }`;
// the last embers, falling in
const EMBER = `uniform float size, lit; vec3 put(float t, vec3 at, out vec3 tint, inout float w){ float r0=.16+.95*seed.x, k=r0*r0*r0-t*t*t; vec3 d=normalize(more.xyz+1e-3); float r=pow(max(k,0.),1./3.), a=.7*t*t/(r*r+.08);
  d.xy=mat2(cos(a),-sin(a),sin(a),cos(a))*d.xy; w*=.5+1.5*seed.z*seed.z; tint=vec3(2.6,.95,.25)*(.25+seed.y)*lit*step(.0001,k)*smoothstep(.0,.05,r); return d*r*size; }`;

// Jupiter and Saturn, lit by the glowing gas and losing their clouds downwind
const GIANT_V = `varying vec3 vDir, vW, vN; void main(){ vDir=normalize(position); vN=normalize(mat3(modelMatrix)*normal); vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`;
const GIANT_F = `uniform sampler2D map; uniform mat3 globe; uniform float strip, light, flow; varying vec3 vDir, vW, vN; ${GRAIN} ${SPHERE_UV}
void main(){ vec3 N=normalize(vN), V=normalize(cameraPosition-vW), S=normalize(-vW), L=normalize(S+vec3(-sign(vW.x)*1.05,.45,.35)), g=globe*vDir;
  vec4 a=n4(vec3(N.xy*5.,N.z*2.-flow*2.)), b=n4(vec3(N.xy*16.+a.xy,N.z*4.-flow*4.)); vec3 pull=vec3(a.xy-.5,0.)*.22*strip*smoothstep(-.6,.7,N.z);
  vec3 alb=onGlobe(map,normalize(g+globe*pull)).rgb; float lam=max(dot(N,L),0.), wind=max(dot(N,S),0.), rim=pow(1.-max(dot(N,V),0.),3.);
  vec3 c=alb*(vec3(1.,.80,.58)*(lam*1.5+.05)+vec3(1.,.5,.2)*rim*.3)*light;
  float torn=smoothstep(.35,.85,a.z*.6+b.z*.4+strip*.55-.25)*strip; vec4 band=n4(vec3(N.x*3.,g.y*24.+a.x*2.,N.z*3.)); c=mix(c,c*.4+ember(.12+.55*band.x*band.x+.12*b.y),torn*.85);
  c+=vec3(1.5,.75,.3)*pow(wind,1.5)*strip*(.3+b.y)+vec3(1.6,.8,.35)*rim*strip*smoothstep(-.3,.5,dot(N,S))*.8;
  gl_FragColor=vec4(c,1.); }`;
// Saturn's rings are dust: each grain sits still in its place until the wind gets to it
const RING_WIND = `float blown(vec3 p){ return max(wind-(p.z+RING_OUT)*.085-n4(p*1.3+2.).w*.22,0.); }`;
const RING_V = `attribute vec4 seed; uniform sampler2D map; uniform float wind, bodyR, light, tall; uniform vec3 center, X, Y; varying vec3 vTint; ${GRAIN} ${RING_WIND}
void main(){ float r=mix(RING_IN,RING_OUT,seed.x), a=seed.y*6.2831853; vec3 p=(X*cos(a)+Y*sin(a))*r, rnd=n4(vec3(seed.xy*61.,seed.z*61.)).xyz-.5; vec4 k=textureLod(map,vec2(seed.x,.5),0.);
  float t=blown(p), go=t*t/(t+.12); vec3 sw=n4(vec3(p.xy*2.2,go*1.1)).xyz-.5;
  p+=vec3(0.,0.,1.)*go*(3.2+4.*seed.z)+(sw*vec3(1.6,1.6,.8)+rnd*.8)*go*1.6+normalize(vec3(p.xy,0.)+1e-3)*go*.8;
  vec3 v=center+p*bodyR; vec4 m=viewMatrix*vec4(v,1.); gl_Position=projectionMatrix*m; float s=(.006+.012*seed.w*seed.w)*bodyR*tall*projectionMatrix[1][1]/max(-m.z,1.); gl_PointSize=clamp(s,1.2,14.);
  vTint=(k.rgb*vec3(1.,.82,.60)*k.a*1.6+vec3(1.6,.55,.14)*exp(-t*3.))*smoothstep(0.,.06,t)*(.55+.9*seed.w)*light*min(s/1.2,1.)*exp(-go*.55); if(-m.z<8.) vTint=vec3(0.); }`;
const RING_F = `varying vec3 vTint; void main(){ vec2 p=gl_PointCoord*2.-1.; float d=max(1.-dot(p,p),0.); gl_FragColor=vec4(vTint*d,1.); }`;

const DISC_V = `varying vec3 vP; uniform vec3 center, X, Y; uniform float bodyR; void main(){ vP=X*position.x+Y*position.y; gl_Position=projectionMatrix*viewMatrix*vec4(center+vP*bodyR,1.); }`;
const DISC_F = `uniform sampler2D map; uniform float wind, light; varying vec3 vP; ${GRAIN} ${RING_WIND}
void main(){ float t=blown(vP); vec4 k=texture2D(map,vec2((length(vP)-RING_IN)/(RING_OUT-RING_IN),.5)), g=n4(vP*24.); float there=1.-smoothstep(0.,.10,t+(g.x-.5)*.05*step(.0001,t));
  gl_FragColor=vec4(k.rgb*vec3(1.,.84,.64)*1.5*light+vec3(3.,1.2,.3)*smoothstep(0.,.05,t),k.a*there*min(light*2.,1.)); }`;

// ------------------------------------------------------------------------------------- building

// 64³ random numbers, four to a cell
function makeGrain() {
    const next = random(11), values = Uint16Array.from({ length: 1024 }, (_, i) => THREE.DataUtils.toHalfFloat(i / 1023)), data = new Uint16Array(64 ** 3 * 4);
    for (let i = 0; i < data.length; i++) data[i] = values[next() * 1024 | 0];
    const map = new THREE.Data3DTexture(data, 64, 64, 64);
    map.type = THREE.HalfFloatType; map.minFilter = map.magFilter = THREE.LinearFilter; map.wrapS = map.wrapT = map.wrapR = THREE.RepeatWrapping; map.needsUpdate = true;
    return map;
}

const direction = (next, out = new THREE.Vector3()) => { const y = next() * 2 - 1, a = next() * Math.PI * 2, r = Math.sqrt(1 - y * y); return out.set(Math.cos(a) * r, y, Math.sin(a) * r); };

// Cuts a ball into slabs of crust. Every corner of a fine icosphere belongs to its nearest seed, after the
// space around the seeds has been crumpled, which gives ragged edges. Corners next to a border are slid onto it, so breaks
// run smoothly instead of in zigzags. Each piece gets an outside, an inside and broken sides.
function* makeSlabs() {
    const next = random(5), plates = Array.from({ length: PLATES }, () => ({ at: direction(next) }));
    for (let round = 0; round < 3; round++) for (const p of plates) {   // push them apart a little, so none is a sliver
        const push = new THREE.Vector3(); for (const q of plates) if (q !== p) push.addScaledVector(p.at.clone().sub(q.at), .012 / Math.max(p.at.distanceToSquared(q.at), .02));
        p.at.add(push).normalize();
    }
    const pieces = []; while (pieces.length < PIECES) {   // uneven: some corners are shattered small
        const at = direction(next); pieces.push({ at }); if (next() < .3) for (let k = 0; k < 3 && pieces.length < PIECES; k++) {
            const near = at.clone().add(direction(next).multiplyScalar(.14)).normalize(); if (pieces.every(p => p.at.distanceTo(near) > THINNEST)) pieces.push({ at: near });
        }
    }
    const nearest = (list, v) => list.reduce((best, p) => p.at.distanceToSquared(v) < best.at.distanceToSquared(v) ? p : best, list[0]);
    for (const p of pieces) p.plate = nearest(plates, p.at);

    // crumple: a few random waves are enough
    const waves = Array.from({ length: 27 }, (_, i) => ({ k: direction(next).multiplyScalar([5, 13, 34][i / 9 | 0]), to: direction(next).multiplyScalar([.060, .018, .0050][i / 9 | 0]), at: next() * 6.283 }));
    const crumple = (v, out) => { out.copy(v); for (const w of waves) out.addScaledVector(w.to, Math.sin(v.dot(w.k) + w.at)); return out; };
    // the two nearest pieces, and how far it is to the border between them
    const near = { a: 0, b: 0, edge: 0, slab: 0 }, bent = new THREE.Vector3(), seeds = new Float32Array(PIECES * 3), gaps = new Float32Array(PIECES); pieces.forEach((p, i) => p.at.toArray(seeds, i * 3));
    function find(v) {
        crumple(v, bent); let one = 9, two = 9; near.a = near.b = 0;
        for (let i = 0; i < PIECES; i++) { const x = seeds[i * 3] - bent.x, y = seeds[i * 3 + 1] - bent.y, z = seeds[i * 3 + 2] - bent.z, d = x * x + y * y + z * z; if (d < one) { two = one; near.b = near.a; one = d; near.a = i; } else if (d < two) { two = d; near.b = i; } gaps[i] = d; }
        let other = 9, c = near.b; for (let i = 0; i < PIECES; i++) if (gaps[i] < other && pieces[i].plate !== pieces[near.a].plate) { other = gaps[i]; c = i; }
        near.slab = (other - one) / (2 * pieces[near.a].at.distanceTo(pieces[c].at));
        near.edge = (two - one) / (2 * pieces[near.a].at.distanceTo(pieces[near.b].at));
        return near;
    }
    const REACH = 1.6 / DETAIL;   // further than the next corner there is no border to find
    const ball = new THREE.IcosahedronGeometry(1, DETAIL).attributes.position, corners = new Map(), index = new Uint32Array(ball.count), points = [];
    const v = new THREE.Vector3(), slide = new THREE.Vector3();
    yield;
    for (let i = 0; i < ball.count; i++) {
        if (i % 256 === 0) yield;
        v.fromBufferAttribute(ball, i).normalize(); const key = `${Math.round(v.x * 1e4)},${Math.round(v.y * 1e4)},${Math.round(v.z * 1e4)}`;
        if (!corners.has(key)) { corners.set(key, points.length); points.push({ v: v.clone(), a: find(v).a, b: near.b, edge: near.edge, slab: near.slab }); }
        index[i] = corners.get(key);
    }
    const owner = new Uint16Array(ball.count / 3), touched = new Uint8Array(points.length), first = new Int32Array(points.length).fill(-1), across = new Int32Array(points.length).fill(-1);
    for (let f = 0; f < owner.length; f++) {
        const a = points[index[f * 3]].a, b = points[index[f * 3 + 1]].a, c = points[index[f * 3 + 2]].a;
        owner[f] = a === b || a === c ? a : b;
        for (let k = 0; k < 3; k++) {
            const i = index[f * 3 + k], mine = points[i].a; if (first[i] < 0) first[i] = owner[f]; else if (first[i] !== owner[f]) touched[i] = 1;
            across[i] = a !== mine ? a : b !== mine ? b : c !== mine ? c : across[i];
        }
    }
    // walk towards the piece next door until it is the nearer one, then close in on the border
    const from = new THREE.Vector3(), nearer = (a, b) => { crumple(v, bent); return bent.distanceToSquared(pieces[a].at) - bent.distanceToSquared(pieces[b].at); };
    yield;
    for (const [i, p] of points.entries()) {
        if (!touched[i] || across[i] < 0) continue;
        if (i % 8 === 0) yield;
        const a = p.a, b = across[i], go = d => v.copy(from).addScaledVector(slide, d).normalize(); from.copy(p.v);
        slide.subVectors(pieces[b].at, pieces[a].at); slide.addScaledVector(from, -slide.dot(from)).normalize();
        let near_ = 0, far = .006; while (far < REACH && (go(far), nearer(a, b) < 0)) { near_ = far; far += .006; }
        for (let k = 0; k < 6; k++) { const mid = (near_ + far) / 2; go(mid); if (nearer(a, b) < 0) near_ = mid; else far = mid; }
        p.v.copy(go((near_ + far) / 2)); p.edge = 0; if (pieces[a].plate !== pieces[b].plate) p.slab = 0;
    }

    // every edge that has different pieces either side of it gets a broken face on both
    const edges = new Map();
    for (let f = 0; f < owner.length; f++) for (let k = 0; k < 3; k++) {
        if (f % 512 === 0) yield;
        const p = index[f * 3 + k], q = index[f * 3 + (k + 1) % 3], key = p < q ? p * 1e6 + q : q * 1e6 + p, seen = edges.get(key);
        if (!seen) edges.set(key, { f, p, q }); else if (owner[seen.f] !== owner[f]) { seen.other = f; seen.p2 = p; seen.q2 = q; } else edges.delete(key);
    }
    const cut = [...edges.values()].filter(e => e.other !== undefined), ROWS = 3;
    // iron out the odd sawtooth left where three pieces crowd together: each corner on a break moves towards the two beside it
    const beside = points.map(() => []); for (const e of cut) { beside[e.p].push(e.q); beside[e.q].push(e.p); }
    for (let round = 0; round < 4; round++) points.map((p, i) => beside[i].length === 2 ? points[beside[i][0]].v.clone().add(points[beside[i][1]].v).addScaledVector(p.v, 2).normalize() : p.v).forEach((to, i) => points[i].v.copy(to));
    // a triangle with all its corners on borders would light up all over as one big crack, so it gets a middle
    const middles = new Map();
    for (let f = 0; f < owner.length; f++) {
        if (f % 256 === 0) yield;
        const [p, q, r] = [points[index[f * 3]], points[index[f * 3 + 1]], points[index[f * 3 + 2]]]; if (p.edge || q.edge || r.edge) continue;
        v.copy(p.v).add(q.v).add(r.v).normalize(); const n = find(v); middles.set(f, points.length); points.push({ v: v.clone(), edge: Math.max(n.edge, .004), slab: Math.max(n.slab, .004) });
    }
    const total = owner.length * 6 + middles.size * 6 + cut.length * 2 * ROWS * 6;
    const position = new Float32Array(total * 3), info = new Float32Array(total * 4); let n = 0;
    for (const p of plates) p.thick = .10 + .13 * next();
    const rough = (v, row) => .5 + .25 * Math.sin(v.x * 31 + v.y * 17 + row * 2.1) * Math.sin(v.z * 27 - v.y * 23 + row) + .25 * Math.sin(v.x * 19 - v.z * 25 + row * 4.7);
    const put = (i, id, depth, kind) => {
        const p = points[i], thick = pieces[id].plate.thick * (.8 + .4 * rough(p.v, 9)); v.copy(p.v);
        if (kind === 1 && depth > 0) v.lerp(pieces[id].at, .16 * (rough(p.v, depth * 3) - .2) * (depth < 1 ? 1 : 0));
        v.multiplyScalar(1 - thick * depth).toArray(position, n * 3); info.set([p.edge, id, kind ? depth : p.slab, kind], n * 4); n++;
    };
    for (let f = 0; f < owner.length; f++) {
        if (f % 256 === 0) yield;
        const id = owner[f], [p, q, r] = [index[f * 3], index[f * 3 + 1], index[f * 3 + 2]];
        const m = middles.get(f); for (const [x, y, z] of m === undefined ? [[p, q, r]] : [[p, q, m], [q, r, m], [r, p, m]]) { put(x, id, 0, 0); put(y, id, 0, 0); put(z, id, 0, 0); }
        put(p, id, 1, 2); put(r, id, 1, 2); put(q, id, 1, 2);
    }
    for (const [i, e] of cut.entries()) {
        if (i % 64 === 0) yield;
        for (const [f, p, q] of [[e.f, e.p, e.q], [e.other, e.p2, e.q2]]) for (let row = 0; row < ROWS; row++) {
            const id = owner[f], a = row / ROWS, b = (row + 1) / ROWS;
            put(p, id, a, 1); put(p, id, b, 1); put(q, id, a, 1); put(q, id, a, 1); put(p, id, b, 1); put(q, id, b, 1);
        }
    }

    // how everything moves, in Earth radii and seconds: outwards, and downwind
    const moves = new Float32Array(PIECES * 6 * 4), axis = new THREE.Vector3(), go = new THREE.Vector3(), wind = new THREE.Vector3(0, 0, 1); let flying = 0;
    for (const p of plates) {
        p.axis = direction(next); p.spin = (next() - .5) * 1.8; p.wait = .05 * next() + .05 * (1 - p.at.z);
        p.go = p.at.clone().multiplyScalar(1.7 + 1.5 * next()).addScaledVector(wind, .55 + .5 * next()).add(direction(next).multiplyScalar(.25)); p.puff = next();
    }
    pieces.forEach((p, i) => {
        const o = i * 24, q = p.plate; direction(next, axis); go.copy(p.at).sub(q.at).multiplyScalar(.30 + .6 * next()).addScaledVector(p.at, .35 * (next() - .3));
        moves.set([p.at.x * .92, p.at.y * .92, p.at.z * .92, .16 + .7 * next() ** 1.5, axis.x, axis.y, axis.z, (next() - .5) * 1.8, go.x, go.y, go.z, 0], o);
        let wait = q.wait, spin = q.spin;
        if (p.at.z > .45 && flying < FLYERS && next() < .3) {   // a few come straight at you and slide past the lens in slow motion
            const when = .34 + .20 * flying / FLYERS, a = flying * 2.4 + .6, wide = .62 + .35 * next(); flying++; wait = spin = 0; moves[o + 3] = 0; moves[o + 7] *= 1.6;
            go.set(Math.cos(a) * wide * 1.25 + .2, Math.sin(a) * wide * .8 + .35, 4.25).sub(p.at).divideScalar(when).sub(q.go).toArray(moves, o + 8);
        }
        moves.set([q.at.x, q.at.y, q.at.z, wait, q.axis.x, q.axis.y, q.axis.z, spin, q.go.x, q.go.y, q.go.z, q.puff], o + 12);
    });
    const table = new THREE.DataTexture(moves, 6, PIECES, THREE.RGBAFormat, THREE.FloatType); table.needsUpdate = true;
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(position, 3)); geo.setAttribute('info', new THREE.BufferAttribute(info, 4));
    return { geo, table };
}
export const groundwork = gradual(makeSlabs);   // the slow part of this act, which the director has done a little at a time, ahead

const STREAK = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0], 3)).setIndex([0, 1, 2, 2, 1, 3]);
// `count` copies of a shape, each with random numbers of its own. `aim` turns the second set into a direction
function many(shape, count, seedValue, names, aim) {
    const geo = new THREE.InstancedBufferGeometry(), next = random(seedValue), d = new THREE.Vector3(); geo.index = shape.index; geo.instanceCount = count;
    for (const key in shape.attributes) geo.setAttribute(key, shape.attributes[key]);
    names.forEach((name, k) => {
        const data = new Float32Array(count * 4);
        for (let i = 0; i < count; i++) if (aim && k === 1) { direction(next, d).toArray(data, i * 4); data[i * 4 + 3] = next(); } else for (let j = 0; j < 4; j++) data[i * 4 + j] = next();
        geo.setAttribute(name, new THREE.InstancedBufferAttribute(data, 4));
    });
    return geo;
}

// Smooth curves through a few poses. Each row is a moment followed by its numbers; it never overshoots them
function curve(rows) {
    const n = rows.length, width = rows[0].length - 1, slope = rows.map(() => new Float64Array(width)), out = new Float64Array(width);
    for (let j = 0; j < width; j++) for (let i = 1; i < n - 1; i++) {
        const h0 = rows[i][0] - rows[i - 1][0], h1 = rows[i + 1][0] - rows[i][0], a = (rows[i][j + 1] - rows[i - 1][j + 1]) / h0, b = (rows[i + 1][j + 1] - rows[i][j + 1]) / h1;
        slope[i][j] = a * b <= 0 ? 0 : 3 * (h0 + h1) / ((2 * h1 + h0) / a + (h1 + 2 * h0) / b);
    }
    return t => {
        let i = 0; while (i < n - 2 && t > rows[i + 1][0]) i++;
        const h = rows[i + 1][0] - rows[i][0], x = clamp((t - rows[i][0]) / h), x2 = x * x, x3 = x2 * x;
        for (let j = 0; j < width; j++) out[j] = rows[i][j + 1] * (2 * x3 - 3 * x2 + 1) + rows[i + 1][j + 1] * (3 * x2 - 2 * x3) + h * (slope[i][j] * (x3 - 2 * x2 + x) + slope[i + 1][j] * (x3 - x2));
        return out;
    };
}

// Where the camera is after the white: x, y, log z, then yaw, pitch, roll in degrees, and the lens
const behindEarth = (t, away, off, ...rest) => { const r = away * EARTH_R, a = THREE.MathUtils.degToRad(off); return [t, RISE.x * r * Math.sin(a), RISE.y * r * Math.sin(a), Math.log(EARTH.z + r * Math.cos(a)), ...rest]; };
const flight = curve([
    behindEarth(C.bang, 2.16, 26.3, 10, -9.5, -5, 40),
    behindEarth(C.earth, 2.2, 28.0, 9.5, -9, -4.5, 40),
    behindEarth(C.lightsOut, 2.26, 29.9, 9, -9.5, -3.5, 40),
    behindEarth(C.hit, 2.5, 28, 8.5, -11, -2, 41),
    behindEarth(C.shatter, 3.7, 15, 6, -10, 1, 44),
    behindEarth(C.shatter + .8, 4.95, 7, 4.5, -5.2, 3, 42),
    behindEarth(C.giants - .2, 5.35, 3, 3, -2, 4, 43),
    [C.giants + .3, 10, 14, Math.log(1330), 9, -1, 5, 56],
    [C.giants + .75, 20, 40, Math.log(2150), 11, -1, 2, 56],
    [C.giants + 1.35, 10, 90, Math.log(3500), -5, 0, -4, 50],
    [C.nebula - .1, 0, 120, Math.log(7300), -1, -1, -3, 45],
    [C.nebula + .9, 0, 120, Math.log(9300), 0, -1.3, -1, BASE_FOV],
    [C.end - .4, 0, 110, Math.log(10100), 0, -1.2, 0, BASE_FOV],
    [C.end, 0, 110, Math.log(10120), 0, -1.2, 0, BASE_FOV],
]);

// Time inside the shot. Earth bursts at full speed, then almost stops, then everything snaps back
const TICKS = 1024, elapsed = new Float32Array(TICKS + 1);
for (let i = 1; i <= TICKS; i++) { const t = (i - .5) / TICKS * C.end; elapsed[i] = elapsed[i - 1] + C.end / TICKS * mix(1, SLOW, bump(C.shatter + .16, C.shatter + .42, C.giants - .55, C.giants + .05, t)); }
const clock = t => { const x = clamp(t / C.end) * TICKS, i = Math.min(TICKS - 1, Math.floor(x)); return mix(elapsed[i], elapsed[i + 1], x - i); };

// ------------------------------------------------------------------------------------- the act

export function createSupernova() {
    const additive = { blending: THREE.AdditiveBlending, transparent: true, depthWrite: false }, val = value => ({ value });
    const [, , earth, , jupiter, saturn] = planets, grain = val(makeGrain()), px = val(new THREE.Vector2()), eye = val(new THREE.Vector3()), eyeBefore = val(new THREE.Vector3());
    const wreck = new THREE.Group(); wreck.visible = false; scene.add(wreck);
    const add = (geo, material, order = 0) => { const m = new THREE.Mesh(geo, material); m.frustumCulled = false; m.renderOrder = order; wreck.add(m); return m; };
    // a picture worked out per pixel, laid over the sky but behind (or, without the depth test, over) solid things
    const laid = (options, order, behind = true) => { const s = screen(options); Object.assign(s.mesh.material, additive, { depthTest: behind }); s.mesh.renderOrder = order; wreck.add(s.mesh); return s; };

    // Earth, turned so that the night side has the most cities on it
    const lat = THREE.MathUtils.degToRad(FACING.lat), lon = THREE.MathUtils.degToRad(FACING.lon);
    const globe = new THREE.Matrix3(), east = new THREE.Vector3(-Math.sin(lon), 0, -Math.cos(lon)), out = new THREE.Vector3(Math.cos(lat) * Math.cos(lon), Math.sin(lat), -Math.cos(lat) * Math.sin(lon)), north = new THREE.Vector3().crossVectors(out, east);
    globe.set(east.x, north.x, out.x, east.y, north.y, out.y, east.z, north.z, out.z);
    const lens = val(new THREE.Vector3()), wind = val(0), after = val(0), fire = val(0), coreLight = val(0), heart = val(EARTH), glow = val(0), unit = val(EARTH_R), body = { center: val(EARTH), bodyR: val(EARTH_R) };
    const lit = { grain, heart, glow, unit, fire, coreLight, after, lens, ...body };
    const slabs = groundwork.finish(), ground = { ...lit, moves: val(slabs.table), swell: val(0), map: earth.uniforms.map, night: earth.uniforms.night, clouds: earth.uniforms.clouds, globe: val(globe), rise: val(RISE), dark: val(0), burn: val(0), crack: val(0), time: val(0) };
    const crust = add(slabs.geo, new THREE.ShaderMaterial({ uniforms: ground, vertexShader: SLAB_V, fragmentShader: SLAB_F }));
    const airLight = val(0), airThick = val(1);
    const air = add(new THREE.SphereGeometry(EARTH_R * 1.06, 128, 96), new THREE.ShaderMaterial({ ...additive, uniforms: { ...body, light: airLight, thick: airThick }, vertexShader: AIR_V, fragmentShader: AIR_F }), 2); air.position.copy(EARTH);
    const rocks = add(many(new THREE.IcosahedronGeometry(1, 0), ROCKS, 21, ['seed', 'way'], true), new THREE.ShaderMaterial({ uniforms: lit, vertexShader: ROCK_V, fragmentShader: ROCK_F }));
    const streaks = (count, seedValue, place, wide, extra, aim, order) => {
        const uniforms = { grain, px, eye, eyeBefore, now: val(0), before: val(0), wide: val(wide), ...extra };
        const mesh = add(many(STREAK, count, seedValue, ['seed', 'more'], aim), new THREE.ShaderMaterial({ ...additive, uniforms, vertexShader: streakV(place), fragmentShader: STREAK_F, side: THREE.DoubleSide }), order); return { mesh, uniforms };
    };
    const chips = streaks(CHIPS, 31, CHIP, .10, { ...body, lens }, true, 5);
    const sparks = streaks(SPARKS, 41, SPARK, .9, { crowd: val(0), box: val(new THREE.Vector3(2400, 1700, 2600)) }, false, 6);
    const embers = streaks(EMBERS, 51, EMBER, 9, { size: val(REMNANT_R), lit: val(0) }, true, 6);

    // The giants
    const giant = (planet, at, r, tilt) => {
        const turnTo = new THREE.Matrix3().setFromMatrix4(new THREE.Matrix4().makeRotationZ(tilt).invert()), shared_ = { grain, map: planet.uniforms.map, globe: val(turnTo), strip: val(0), light: val(1), flow: wind };
        const mesh = add(new THREE.SphereGeometry(r, 96, 64), new THREE.ShaderMaterial({ uniforms: shared_, vertexShader: GIANT_V, fragmentShader: GIANT_F })); mesh.position.copy(at);
        return { mesh, uniforms: shared_, at, r };
    };
    const jove = giant(jupiter, JUPITER, JUPITER_R, .28), kronos = giant(saturn, SATURN, SATURN_R, -.42);
    const ringX = new THREE.Vector3(1, -.38, .12).normalize(), ringY = new THREE.Vector3(.18, .52, 1).addScaledVector(ringX, -new THREE.Vector3(.18, .52, 1).dot(ringX)).normalize();
    const dustGeo = new THREE.BufferGeometry(), dustSeed = new Float32Array(RING_DUST * 4), next = random(61); for (let i = 0; i < dustSeed.length; i++) dustSeed[i] = next();
    dustGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(RING_DUST * 3), 3)); dustGeo.setAttribute('seed', new THREE.BufferAttribute(dustSeed, 4));
    const ringLook = { grain, map: saturn.uniforms.ringMap, wind: val(0), bodyR: val(SATURN_R), light: val(1), tall: val(1), center: val(SATURN), X: val(ringX), Y: val(ringY) };
    const ring = new THREE.Points(dustGeo, new THREE.ShaderMaterial({ ...additive, uniforms: ringLook, vertexShader: RING_V, fragmentShader: RING_F, defines: { RING_IN, RING_OUT } })); ring.frustumCulled = false; ring.renderOrder = 4; wreck.add(ring);
    const disc = add(new THREE.RingGeometry(RING_IN, RING_OUT, 160), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: ringLook, vertexShader: DISC_V, fragmentShader: DISC_F, defines: { RING_IN, RING_OUT } }), 1);

    // The pictures worked out per pixel
    const veil = new THREE.Mesh(STREAK, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { cover: val(0) }, vertexShader: 'void main(){ gl_Position=vec4(position.xy,1.,1.); }', fragmentShader: 'uniform float cover; void main(){ gl_FragColor=vec4(0.,0.,0.,cover); }' }));
    veil.frustumCulled = false; veil.renderOrder = -8; wreck.add(veil);   // eyes used to a star going off can't see the Milky Way
    const blaze = laid({ scale: .55, fragment: BLAZE, uniforms: { ...body, grain, heart, glow, unit, flow: val(0), star: val(.02), starGain: val(1), wall: val(0), wallGain: val(0), core: val(0), coreGain: val(1) } }, -5);
    const remnant = laid({ scale: .55, fragment: REMNANT, defines: { STEPS: 64 }, uniforms: { grain, size: val(1), gain: val(1), sink: val(0), heat: val(0), steps: val(64) } }, -4);
    const wake = (planet, at, r, tone, spread, order, scale, steps, turnTo) => laid({ scale, fragment: WAKE, defines: { STEPS: steps }, uniforms: { grain, map: planet.uniforms.map, globe: val(turnTo), center: val(at), bodyR: val(r), ball: val(1), front: val(-9), flow: val(0), shock: val(1), tail: val(1), tone: val(tone), spread: val(spread) } }, order, false);
    const earthWake = wake(earth, EARTH, EARTH_R, 0, 4.2, 3, .46, 46, globe), joveWake = wake(jupiter, JUPITER, JUPITER_R, 1, 3.4, 3, .4, 30, jove.uniforms.globe.value), kronosWake = wake(saturn, SATURN, SATURN_R, 1, 3.2, 3, .4, 28, kronos.uniforms.globe.value);

    // Before the explosion: the point of light, and the dust that shows the planets up as black shapes
    const hushLook = { grain, eye, px: val(new THREE.Vector2()), point: val(0), dust: val(0), fall: val(0), rays: val(new THREE.Vector2()) };
    const hush = new THREE.Mesh(STREAK, new THREE.ShaderMaterial({ ...additive, uniforms: hushLook, fragmentShader: HUSH,
        vertexShader: `uniform vec2 rays; varying vec3 vRay; void main(){ vRay=transpose(mat3(viewMatrix))*vec3(position.xy*rays,-1.); gl_Position=vec4(position.xy,1.,1.); }` }));
    hush.frustumCulled = false; hush.renderOrder = 8; hush.visible = false; scene.add(hush);

    // The app's planets, able to go dark: light leaves the Sun for the last time and the dark follows it out
    const night = val(0), glint = val(0), dimmed = new Map();
    solarSystem.traverse(o => {
        const m = o.material; if (!m?.isShaderMaterial || o === sun.mesh || o === corona || !/varying[^;]*\bvWP\b/.test(m.fragmentShader)) return;
        const copy = m.clone(); copy.uniforms = { ...m.uniforms, nightfall: night, glint };
        copy.fragmentShader = m.fragmentShader.replace(/void\s+main\s*\(\s*\)/, 'void lit()') + `
            uniform float nightfall, glint; void main(){ lit(); float x=length(vWP)-nightfall; gl_FragColor.rgb*=smoothstep(-90.,0.,x)*(1.+glint*exp(-x*x/16000.)); }`;
        dimmed.set(o, { copy, was: m });
    });

    // --- What `enter` finds and `leave` puts back
    const props = [...planets.flatMap(p => [p.tilt, p.path]), belt, cometOrbit, sun.mesh, corona], shown = new Map(), trails = planets.map(() => [0, 0]);
    const from = { position: new THREE.Vector3(), turn: new THREE.Quaternion(), fov: BASE_FOV, crush: 1, sun: new THREE.Vector3(), corona: new THREE.Vector3() };
    const seat = new THREE.Vector3(), aim = new THREE.Quaternion(), look = new THREE.Matrix4(), UP = new THREE.Vector3(0, 1, 0), O = new THREE.Vector3(), spot = new THREE.Vector3(), euler = new THREE.Euler(0, 0, 0, 'YXZ');

    function poseAfter(t, steer) {
        const p = flight(t), rad = THREE.MathUtils.degToRad, z = Math.exp(p[2]);
        camera.position.set(p[0], p[1], z);
        euler.set(rad(p[4]), rad(p[3]), rad(p[5])); camera.quaternion.setFromEuler(euler);
        camera.fov = p[6];
        if (steer) { const reach = (z - EARTH.z) * .05; camera.translateX(steer.x * reach); camera.translateY(steer.y * reach); camera.rotateY(steer.x * .035); camera.rotateX(-steer.y * .035); }
    }
    // The director's shake comes after the pictures are drawn, which would pull them apart from the solid things, so this act does its own
    function shake(t, k) {
        const n = (a, b, c) => Math.sin(t * a + c) * .6 + Math.sin(t * b + c * 2.1) * .4;
        camera.rotateX(n(31, 57, 1) * k * .016); camera.rotateY(n(27, 49, 4) * k * .016); camera.rotateZ(n(19, 35, 7) * k * .011);
    }
    // How much of the star shows past Earth's edge, 0..1
    function starShowing(size) {
        spot.subVectors(EARTH, camera.position); const d = spot.length(), edge = Math.asin(Math.min(1, EARTH_R / d));
        seat.copy(camera.position).negate(); return smooth(-size, size, spot.angleTo(seat) - edge);
    }
    const falling = t => 1.12 * ramp(C.nebula + 1.35, C.end + .2, t) ** 1.7;   // the last embers are still on their way in when the act ends
    const onScreen = v => { spot.copy(v).project(camera); return spot; };

    // ---- 0 to the bang: in the app's own scene
    function collapse(t, ctx) {
        const L = ctx.look, fall = ramp(0, C.silence, t), gone = fall ** 2.6;
        setCrush(1 + gone);
        // the lens snaps back
        const k = smoother(0, C.silence + .05, t), away = clamp(from.position.length() * 1.12, 780, 1680);
        seat.copy(from.position); if (seat.lengthSq() < 1) seat.set(0, .3, 1); seat.setLength(away - 40 * ramp(C.silence, C.bang, t));
        camera.position.lerpVectors(from.position, seat, k); camera.fov = mix(from.fov, 40, k);
        look.lookAt(camera.position, O, UP); aim.setFromRotationMatrix(look); camera.quaternion.slerpQuaternions(from.turn, aim, smooth(0, .35, t));
        camera.translateX(ctx.steer.x * 18 * k); camera.translateY(ctx.steer.y * 12 * k);
        // the dark follows the last light out
        night.value = 4200 * smooth(.12, C.silence + .1, t) ** 1.5; glint.value = 2.2 * smooth(.05, .3, t);
        planets.forEach((p, i) => { const f = 1 - smooth(.1, .5, t); p.look.trail.value = trails[i][0] * f; p.look.full.value = trails[i][1] * f; });
        cometOrbit.visible = t < C.silence * .8;
        const out = 1 - smooth(C.bang - .2, C.bang - .1, t);
        hushLook.point.value = smooth(.3, C.silence, t) * out; hushLook.dust.value = .26 * smooth(.15, C.silence, t) * mix(1, .3, smooth(C.silence, C.bang - .25, t)) * out;
        hushLook.fall.value = -9 * gone - 1.2 * smooth(C.silence, C.silence + .5, t);
        const half = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)); hushLook.rays.value.set(half * camera.aspect, half); hushLook.px.value.set(0, 2 * half / innerHeight);
        camera.updateProjectionMatrix(); camera.updateMatrixWorld(); eye.value.copy(camera.position);
        const c = onScreen(O), x = c.x / 2 + .5, y = c.y / 2 + .5;
        L.pinch.set(x, y, .34 * (1 - smooth(.12, C.silence, t))); L.shake = (1 - fall) * .9 + .3 * bump(.3, .6, .66, .74, t);
        L.drain = mix(.2, .5, smooth(0, C.silence, t)); L.bloom = .42; L.exposure = .7;
        L.shock.set(x, y, .75 * (1 - fall ** 1.5), .5 * bump(.1, .4, .55, .72, t));
        L.flare.set(x, y, .8 * hushLook.point.value);
    }

    // ---- after the bang
    function aftermath(t, ctx) {
        const L = ctx.look, T = clock(t), hit = T - clock(C.hit), broken = Math.max(0, T - clock(C.shatter)), out = T - clock(C.giants);
        poseAfter(t - 1 / 90, null); camera.updateMatrixWorld(); eyeBefore.value.copy(camera.position);
        poseAfter(t, ctx.steer);
        const jolt = Math.max(0, t - C.hit), crackUp = Math.max(0, t - C.shatter);
        shake(t, reducedMotion ? 0 : .7 * smooth(0, .04, jolt) * Math.exp(-jolt * 1.7) + .16 * bump(C.hit, C.hit + .3, C.shatter - .2, C.shatter, t) + .9 * smooth(0, .03, crackUp) * Math.exp(-crackUp * 6) + .3 * bump(C.giants - .2, C.giants + .3, C.giants + 1, C.nebula, t));
        const wide = Math.max(1, 1.35 / camera.aspect) ** .75, ease = mix(wide, 1, smooth(C.nebula + 1.6, C.end - .2, t));   // tall windows need a wider lens
        camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * ease));
        camera.updateProjectionMatrix(); camera.updateMatrixWorld(); eye.value.copy(camera.position);
        px.value.set(2 / innerWidth, 2 / innerHeight); wind.value = T; lens.value.subVectors(camera.position, EARTH).divideScalar(EARTH_R);

        veil.material.uniforms.cover.value = mix(.86, 0, smooth(C.nebula, C.end - .3, t));
        const earthly = t < C.giants + .6, far = t > C.giants - .3;
        // the star and its wall of light
        const b = blaze.uniforms, size = mix(.009, .022, smooth(C.earth - .4, C.hit, t)), show = starShowing(size);
        b.star.value = size; b.starGain.value = mix(7, 1, smooth(C.earth - .5, C.earth + .3, t)) * (1 - smooth(C.shatter - .1, C.shatter + .3, t)) * mix(1, 1.8, smooth(C.lightsOut, C.hit, t));
        b.wall.value = .03 + 3.6 * smooth(C.hit - .75, C.hit + .35, t) ** 2.4; b.wallGain.value = smooth(C.hit - .8, C.hit - .45, t) * mix(1, .34, smooth(C.hit + .1, C.hit + .7, t)) * mix(1, .03, smooth(C.shatter + .05, C.shatter + .4, t)); b.flow.value = T;
        b.core.value = broken > 0 ? .55 + 2.4 * broken / (1 + broken * .7) : 0; b.coreGain.value = 1 / (1 + broken * 2.4);
        coreLight.value = 3.6 * smooth(0, .06, broken) / (1 + broken * .8); glow.value = .018 * smooth(0, .08, broken) / (1 + broken * 1.3) * (1 - smooth(C.giants, C.giants + .5, t));
        blaze.gain.value = 1 - smooth(C.giants - .1, C.giants + .5, t); blaze.mesh.visible = earthly;
        fire.value = smooth(C.hit, C.hit + .7, t);

        // Earth
        for (const m of [crust, air, rocks, chips.mesh]) m.visible = earthly;
        ground.time.value = t; ground.dark.value = ramp(C.lightsOut, C.lightsOut + .85, t); ground.burn.value = t < C.hit ? 0 : 1.05 + 2.6 * smooth(0, 1.05, hit); ground.crack.value = 4.6 * smooth(-.02, 1.15, hit) ** 1.3;
        ground.swell.value = .020 * smooth(C.hit + .5, C.shatter, t) ** 2; after.value = broken;
        airLight.value = 11 * mix(1, 2.6, smooth(C.lightsOut, C.hit, t)) * smooth(C.bang, C.earth, t); airThick.value = 1 - smooth(C.hit, C.hit + .8, t); air.visible = earthly && airThick.value > .001;
        rocks.visible = chips.mesh.visible = earthly && broken > 0; chips.uniforms.now.value = broken; chips.uniforms.before.value = Math.max(0, broken - .02 * mix(1, .3, bump(C.shatter + .1, C.shatter + .4, C.giants - .5, C.giants, t)));
        const w = earthWake.uniforms; w.front.value = -1.8 + 14 * Math.max(0, hit + .05); w.flow.value = T * 2.6; w.shock.value = .32 * (1 - smooth(C.shatter - .1, C.shatter + .2, t)); w.tail.value = .55 * smooth(0, .25, hit) * (1 - smooth(C.shatter - .1, C.shatter + .2, t));
        earthWake.mesh.material.depthTest = broken > 0;   // from here on slabs stick out past the ball the gas was cut to
        earthWake.mesh.visible = hit > -.05 && t < C.shatter + .2;

        // the giants
        const passing = (g, wakeOf, since) => {
            const strip = smooth(0, .9, since), v = wakeOf.uniforms; g.uniforms.strip.value = strip; v.front.value = -1.8 + 11 * Math.max(0, since); v.flow.value = T * 1.9; v.shock.value = .07 * strip; v.tail.value = .30 * strip;
            const dim = 1 - smooth(C.nebula - .5, C.nebula + .1, t); g.uniforms.light.value = 1.15 * dim; v.tail.value *= dim; v.shock.value *= dim;
            g.mesh.visible = far && dim > 0; wakeOf.mesh.visible = g.mesh.visible && since > 0;
        };
        passing(jove, joveWake, out - .28); passing(kronos, kronosWake, out - 1.0);
        ring.visible = disc.visible = kronos.mesh.visible; ringLook.wind.value = Math.max(0, out - .98); ringLook.light.value = (1 - smooth(C.nebula - .5, C.nebula + .1, t)); ringLook.tall.value = innerHeight * .5 * Math.min(devicePixelRatio, 1.75);
        sparks.mesh.visible = far && t < C.nebula + .3; sparks.uniforms.now.value = T; sparks.uniforms.before.value = T - 1 / 90;
        sparks.uniforms.crowd.value = bump(C.giants - .2, C.giants + .15, C.giants + .6, C.giants + 1.5, t) * .85 + .15 * (1 - smooth(C.nebula - .4, C.nebula + .3, t));

        // the wreck
        const r = remnant.uniforms, sinking = ramp(C.nebula + 1.35, C.end - .1, t);
        remnant.mesh.visible = far; r.size.value = REMNANT_R * mix(.55, 1, 1 - (1 - ramp(C.giants - .3, C.nebula + .5, t)) ** 2.2) * (1 + .03 * ramp(C.nebula, C.end, t));
        r.steps.value = mix(34, 64, smooth(C.nebula - .6, C.nebula + .1, t));   // while it rushes by, dim, nobody can count them
        r.heat.value = .5 * (1 - smooth(C.giants, C.nebula + .3, t)); r.sink.value = 1.12 * sinking ** 1.7;
        r.gain.value = smooth(C.giants - .1, C.giants + .5, t) * mix(.22, 1, smooth(C.nebula - .9, C.nebula + .2, t)) * (1 - smooth(C.nebula + 1.5, C.end - .15, t));
        embers.mesh.visible = t > C.nebula + .8; embers.uniforms.size.value = r.size.value; embers.uniforms.now.value = falling(t); embers.uniforms.before.value = falling(t - .012); embers.uniforms.lit.value = smooth(C.nebula + 1.6, C.nebula + 2.5, t) * mix(1, .7, smooth(C.end - .6, C.end, t));
        for (const s of [blaze, remnant, earthWake, joveWake, kronosWake]) if (s.mesh.visible) s.draw(camera);

        // the lens
        const white = t - C.bang, cooled = smooth(C.earth - .6, C.earth - .1, t), burnOff = smooth(C.earth - .55, C.earth + .25, t);
        L.flash.set(mix(5, 3, cooled), mix(5.4, 1.5, cooled), mix(6, .5, cooled), smooth(-.005, .03, white) * (1 - burnOff) ** 3);
        L.exposure = mix(7, 1, smooth(C.earth - .4, C.earth + .55, t) ** .5) * mix(1, .8, bump(C.hit - .3, C.hit + .1, C.shatter, C.shatter + .5, t));
        const s = onScreen(O); L.flare.set(s.x / 2 + .5, s.y / 2 + .5, show * .8 * (1 - smooth(C.hit, C.hit + .5, t)));
        L.bloom = mix(.3, .2, bump(C.shatter, C.shatter + .4, C.giants, C.giants + .5, t));
        if (t < C.shatter) L.shock.set(s.x / 2 + .5, s.y / 2 + .5, 1.7 * jolt, .16 * smooth(0, .05, jolt) * (1 - smooth(.3, .8, jolt)));
        L.warp = .14 * bump(C.shatter, C.shatter + .06, C.shatter + .12, C.shatter + .5, t) + .20 * bump(C.giants - .25, C.giants + .2, C.giants + .8, C.nebula, t);
    }

    return {
        scene, camera,
        enter() {
            from.position.copy(camera.position); from.turn.copy(camera.quaternion); from.fov = camera.fov; from.crush = shared.crush.value;
            from.sun.copy(sun.mesh.scale); from.corona.copy(corona.scale);
            shown.clear(); for (const o of props) shown.set(o, o.visible);
            planets.forEach((p, i) => { trails[i][0] = p.look.trail.value; trails[i][1] = p.look.full.value; });
            for (const [o, { copy }] of dimmed) o.material = copy;
        },
        update(t, dt, ctx) {
            const before = t < C.bang;
            for (const o of props) o.visible = before && shown.get(o);
            wreck.visible = !before; hush.visible = before;
            if (before) collapse(t, ctx); else aftermath(t, ctx);
        },
        leave() {
            wreck.visible = hush.visible = false;
            setCrush(from.crush); sun.mesh.scale.copy(from.sun); corona.scale.copy(from.corona);
            for (const [o, was] of shown) o.visible = was;
            planets.forEach((p, i) => { [p.look.trail.value, p.look.full.value] = trails[i]; });
            for (const [o, { was }] of dimmed) o.material = was;
        },
    };
}
