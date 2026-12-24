// saturn.js — a pale banded giant, and its rings of ice. Draw a finger through the rings and they part.
//
// The ringlets are real: Cassini's scans from the inner edge to the F ring, once with the Sun on the side you see
// (saturn_ice.png, from PIA11142) and once from the dark side, where light only comes through (saturn_ice_through.png:
// red = that light, from PIA08389; green = how much the ice hides).

import * as THREE from 'three';
import { camera, renderer } from '../scene.js';
import { loadColor, clamp, damp, reducedMotion } from '../helpers.js';
import { VERT } from '../shaders.js';
import { additive } from '../space.js';
import { KIT, offGlobe, touching, moons, turnMoons, moonShade } from './kit.js';

const INNER = 1.4, OUTER = 2.5;   // where the rings begin and end, in radii
const FLAT = .902;                // it turns so fast that it is a tenth flatter than it is wide
const DRIFT = .16;                // how fast the ice goes round at DRIFT_AT, in radians a second. Closer in it is faster, as Kepler found
const DRIFT_AT = 1.95, MARKS = 10, SNOW = 1400, SNOWS = 2.8;
const f = n => n.toFixed(4);

const across = url => { const t = loadColor(url); t.wrapS = THREE.ClampToEdgeWrapping; return t; };
const ringMap = across('./textures/saturn_ring.png'), ice = across('./textures/saturn_ice.png'), through = across('./textures/saturn_ice_through.png');
through.colorSpace = THREE.NoColorSpace;

const pace = `float pace(float r){ return ${f(DRIFT)}*pow(${f(DRIFT_AT)}/max(r,.5),1.5); }`;

// What the rings are made of, for the rings themselves, the shadow they throw on the globe and the air behind them.
// ringN, ringX, ringZ = which way they face, and two directions along them. rings = how far out they have spread (the film sweeps them up)
const RINGS = `
#define MARKS ${MARKS}
#define DRIFT_AT ${f(DRIFT_AT)}
uniform sampler2D ice, through; uniform float rings; uniform vec3 ringN, ringX, ringZ;
uniform vec4 moonlet; uniform vec3 marks[MARKS]; uniform vec2 markHow[MARKS]; uniform float marked;
${pace}
// Where it is in the plane of the rings, in radii
vec2 onRings(vec3 w){ vec3 o=(w-center)/(size*rings); return vec2(dot(o,ringX),dot(o,ringZ)); }
float inTo(float r){ return (r-${f(INNER)})/${f(OUTER - INNER)}; }
float around(float a){ return a-6.2831853*floor(a/6.2831853+.5); }
// Your finger is a little moon. It clears a lane, and its pull sets the ice on either side swinging, so waves run off along the
// ringlets: ahead of it on the inside, behind it on the outside, tighter the further they get. That is what Daphnis does.
// moonlet = how far out, where round the rings, how wide it has opened, how far its waves have run
float lane(float s){ return .088*moonlet.z*(.34*exp(-abs(s)/(.10+moonlet.w))+.66*exp(-s*s/.040)); }
// One wave at x from the lane and s along it: how far it swings, and how far through its swing it is. It is gone before it is too fine for px
vec2 swing(float x, float s, float px){ float side=-sign(x)*s, away=max(abs(x),.03), run=max(side,0.), a=run/away*3.4; return vec2(moonlet.z*smoothstep(0.,.14,side)*exp(-run/(.10+moonlet.w))*exp(-max(away-.05,0.)/.15)*(1.-smoothstep(10.,24.,a))*(1.-smoothstep(.5,1.5,a/away*px)),a); }
// What a mark of your finger does later: the ice it pushed swings to and fro as it is carried round, sooner further in, so it winds up
vec3 wound(int i, float r, float turn){ float x=r-marks[i].x, age=markHow[i].x, s=around(turn-marks[i].y-pace(r)*age)*r, w=marks[i].z; return vec3(markHow[i].y*exp(-(x*x+s*s*.45)/(w*w)),age*5.2*pow(DRIFT_AT/r,3.)+abs(x)*16.,x); }
// Gives back how far the ice here was pushed, how much of it is left, and how its waves lean towards the light. px = the width of a pixel
vec3 parted(vec2 q, float r, float px){ if(moonlet.z<.001&&marked<.5) return vec3(0.,1.,0.);
  float turn=atan(q.y,q.x), moved=0., there=1., tilt=0.;
  if(moonlet.z>.001){ float x=r-moonlet.x, s=around(turn-moonlet.y)*moonlet.x; vec2 w=swing(x,s,px); w.x*=.043;
    moved+=w.x*sin(w.y); tilt+=w.x*34.*cos(w.y); x-=w.x*sin(w.y);
    float open=lane(s), far=max(abs(x)-open,0.);
    moved+=sign(x)*open*exp(-far/.07); there*=mix(1.,smoothstep(open-px,open+px,abs(x)),smoothstep(0.,px*1.5,open)); tilt+=open*8.*sign(x)*exp(-far/.03); }
  for(int i=0;i<MARKS;i++){ if(float(i)>=marked) break; vec3 w=wound(i,r,turn); if(w.x<.004) continue; float x=w.z, age=markHow[i].x;
    moved+=.048*w.x*(x/marks[i].z*1.6*exp(-age*1.6)+.6*sin(w.y)*sign(x)*smoothstep(0.,.03,abs(x))); tilt+=w.x*.9*cos(w.y)*sign(x); there*=1.-.8*w.x*exp(-age*2.)*exp(-x*x/.0025); }
  return vec3(clamp(moved,-.12,.12),there,clamp(tilt,-1.1,1.1)); }
// How high it is lifted off the plane, in radii
float lifted(float r, float turn){ float h=0.; if(moonlet.z>.001){ float x=r-moonlet.x, s=around(turn-moonlet.y)*moonlet.x, open=lane(s), rim=max(abs(x)-open,0.)/.045; vec2 w=swing(x,s,.012); h+=open*.80*exp(-rim*rim)+w.x*.034*cos(w.y); }
  for(int i=0;i<MARKS;i++){ if(float(i)>=marked) break; vec3 w=wound(i,r,turn); h+=w.x*.040*cos(w.y)*exp(-markHow[i].x*.35); } return h; }
// How much ice there is at u, as the share of light it stops coming straight down, turned into how thick it is
float sq(float x){ return x*x; }
float thick(float g){ return -log(1.-min(g,.985)); }
`;
// Seen edge on from afar the rings would be thinner than a pixel, and break up into a row of dots. So from there they never lie flatter than FLATTEST (the sine of it): they swing over quickly instead
const FLATTEST = .12;
// The same for js/belt.js, which keeps its rocks out of the picture of them: how open they look when the sine of your height above them is `s`
export const RINGS_REACH = OUTER, openness = (s, visited) => Math.abs(s) + FLATTEST * (1 - visited) * smoothstep(-Math.abs(s), -FLATTEST * 3, -FLATTEST) * clamp(Math.abs(s) / .015);
const RING_V = `uniform vec3 center; uniform float size, visited; varying vec2 vUv; varying vec3 vWP, vWN, vON; varying float vOpen; ${RINGS}
void main(){ vec4 w=modelMatrix*vec4(position,1.); vec2 q=onRings(w.xyz); vOpen=1.;
 if(visited<1.){ vec3 v=normalize(cameraPosition-center), e=cross(v,ringN); float s=dot(v,ringN), l=length(e), much=${f(FLATTEST)}*(1.-visited)*smoothstep(${f(FLATTEST * 3)},${f(FLATTEST)},abs(s))*clamp(s/.015,-1.,1.); e/=max(l,1e-4);   // turned about the line that is their long side as you see them
  vec3 o=w.xyz-center; float a=dot(o,e), c=cos(much), z=sin(much); w.xyz=center+e*a+(o-e*a)*c+cross(e,o)*z; vOpen=mix(smoothstep(.004,.022,abs(s+much)),1.,visited); }   // and for the moment they are edge on, they are gone
 if(moonlet.z>.001||marked>.5) w.xyz+=ringN*sign(dot(cameraPosition-center,ringN))*lifted(length(q),atan(q.y,q.x))*size; vUv=uv; vON=normal; vWN=ringN; vWP=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`;

const RING = `varying float vOpen; ${KIT}${RINGS}
float cell(vec2 p){ p=fract(p*vec2(.1031,.1127)); p+=dot(p,p.yx+33.33); return fract((p.x+p.y)*p.x*7.13); }
// A field of single pieces of ice. Each lane goes round at its own speed, and every piece turns, and flashes when a face meets the Sun
float pieces(float r, float turn, float fine){ float lane=floor(r*fine), at=(lane+.5)/fine, n=floor(6.2831853*at*fine/1.6), a=fract((turn-pace(at)*time)/6.2831853+cell(vec2(lane,7.)))*n, i=floor(a);
  float k=cell(vec2(i,lane)), m=cell(vec2(lane*1.7+3.,i)); vec2 o=vec2(fract(a)-.3-.4*k,fract(r*fine)-.3-.4*m)*vec2(1.6,1.);
  float flash=.5+.5*sin(time*(.7+1.8*m)+k*40.); flash*=flash; flash*=flash; return smoothstep(.27,.04,length(o))*(.10+2.6*flash*flash*step(.74,m)); }
void main(){ vec3 V=normalize(cameraPosition-vWP), L=normalize(-vWP), o=(vWP-center)/size; vec2 q=onRings(vWP); float r=length(q), turn=atan(q.y,q.x);
  float wide=fwidth(r); vec3 hit=parted(q,r,max(wide,.0015)); vec2 gx=vec2(dFdx(r),0.)/${f(OUTER - INNER)}, gy=vec2(dFdy(r),0.)/${f(OUTER - INNER)}; float u=inTo(r-hit.x), near1=near*(1.-molten);
  vec3 c=textureGrad(ice,vec2(u,.5),gx,gy).rgb; c*=mix(.72,1.12,smoothstep(.1,.75,grey(c))); vec2 t=textureGrad(through,vec2(u,.5),gx,gy).rg; t.r=t.r*t.r*1.1;
  float mu=max(abs(dot(V,ringN)),.02), sun=dot(L,ringN)*sign(dot(V,ringN)), high=abs(dot(L,ringN));
  float tau=thick(t.g)*hit.y*step(0.,u)*step(u,1.);

  // Finer than the picture goes: ringlets inside the ringlets
  float close=near1*smoothstep(.0016,.0006,wide), thin=0.;
  if(close>0.){ float a=vn(vec3((r-hit.x)*1700.,turn*2.,3.))-.5, b=vn(vec3((r-hit.x)*640.,turn*1.2,9.))-.5; thin=(a*.55+b*.6)*close; c*=1.+thin*.55; tau*=1.+thin*.5; }

  // Spokes: smudges of dust that hang over the B ring and turn with the planet, not with the ice
  float spoke=0.; if(near1>.01){ float s=around(turn-time*.05), k=(r-1.96)*1.4; float a=vn(vec3(cos(s+k*.25),sin(s+k*.25),.3)*7.), b=vn(vec3(cos(s+k*.12),sin(s+k*.12),.9)*26.);
    spoke=smoothstep(.56,.86,a*.62+b*.44)*smoothstep(1.74,1.90,r)*smoothstep(2.12,2.02,r)*near1; }

  // On the side the Sun is on, ice throws light back. On the other side it only comes through where the ice is thin
  float lit=smoothstep(-.03,.04,sun), round=dot(-L,V), back=pow(max(round,0.),5.), edge=acos(clamp(-round,-1.,1.));
  vec3 day=c*(1.28+.42*smoothstep(.05,.42,high))*(1.-spoke*.42*(1.-back)), dusk=t.r*vec3(1.,.83,.62)*mix(vec3(1.),c/max(grey(c),.02),.4)*(.62+.2*high);
  day*=1.+.5*exp(-edge/.022)+.30*exp(-edge/.13);   // straight opposite the Sun every piece hides its own shadow
  vec3 light=mix(dusk*.80+day*.50,day,lit)+(t.r*vec3(1.,.86,.66)*2.6+spoke*vec3(.30,.27,.22))*back;
  light*=1.+hit.z*(.65-.2*lit); light+=c*max(abs(hit.z)-.25,0.)*.22;

  // Close up it is no sheet but a field of ice
  if(near1>.01){ float fine=.20/max(wide,1e-5), l=log2(fine), k=fract(l), a=exp2(floor(l)); float g=mix(pieces(r-hit.x,turn,a),pieces(r-hit.x,turn,a*2.),smoothstep(.25,.75,k));
    float much=(1.-exp(-tau*1.4))*near1*smoothstep(.0052,.0016,wide); light=mix(light,light*(.80+1.05*g),much); light+=c*max(g-1.1,0.)*1.1*much*(.35+lit); }

  // The planet's shadow. Its air bends and reddens the last of the light, so the edge is warm
  vec3 e=o+ringN*dot(o,ringN)*${f(1 / FLAT - 1)}, s=normalize(L+ringN*dot(L,ringN)*${f(1 / FLAT - 1)}); float b=dot(e,s), miss=length(e-s*b), soft=.010+.012*max(-b-1.,0.)+wide;
  vec3 shade=b<0.?smoothstep(vec3(.978,.990,1.)-soft,vec3(1.,1.018,1.034)+soft,vec3(miss)):vec3(1.);
  light*=shade; light+=c*vec3(1.,.86,.64)*.022;

  vec3 h=hand-vWP; light+=c*vec3(1.,.72,.42)*handI*1.1/(1.+dot(h,h)/(handR*handR)); light*=(1.+.25*awake)*hit.y*step(0.,u)*step(u,1.);
  float hides=1.-exp(-tau/mu); gl_FragColor=vec4(light*(1.-molten*.55)*mix(1.,.6+.4*hides,lit),hides)*vOpen; }`;

// The air past the edge, like SHELL in kit.js, but round a flattened world, and with the rings in front of it
const AIR = `${KIT}${RINGS}
vec3 squash(vec3 v){ return v+ringN*dot(v,ringN)*${f(1 / FLAT - 1)}; }
void main(){ vec3 d0=normalize(vWP-cameraPosition), o=squash(cameraPosition-center), d=normalize(squash(d0)); float along=dot(o,d); vec3 q=o-d*along; float r=max(length(q)/size,1e-4), h=max(r-1.,0.)/airHigh;
  vec3 up=q/(r*size), L=normalize(-center); float s=dot(up,L);
  vec3 c=haze(slant()*exp(-h))*airLit(s+sqrt(2.*h*airHigh)*.5)*phase(L,-d);
  float down=dot(d0,ringN), t=dot(center-cameraPosition,ringN)/(abs(down)<1e-4?1e-4:down), u=inTo(length(onRings(cameraPosition+d0*t)));
  if(t>0.&&t<-along&&u>0.&&u<1.) c*=exp(-2.*thick(texture2D(through,vec2(u,.5)).g)/max(abs(down),.02));
  gl_FragColor=vec4(c*(1.+.6*awake)*(1.-molten),1.); }`;

const GLOBE = `${moonShade(4)}
uniform sampler2D map, ringMap; uniform vec4 stormAt; uniform vec2 stormHow; ${RINGS}
vec3 spin(vec3 p, float a){ float c=cos(a), s=sin(a); return vec3(p.x*c+p.z*s,p.y,p.z*c-p.x*s); }
// Streaks drawn out along the wind, down to threads: too fine for the picture, and gone before they are smaller than a pixel
float streaks(vec3 p, float wide){ float l=p.y+(vn(p*vec3(4.,9.,4.)+2.)-.5)*.030, s=0.;
  s+=(vn(vec3(p.x*1.6,l*46.,p.z*1.6))-.5)*.9; s+=(vn(vec3(p.x*3.4+5.,l*118.,p.z*3.4))-.5)*.75*smoothstep(.011,.004,wide);
  float w=smoothstep(.0045,.0016,wide); if(w>0.) s+=(vn(vec3(p.x*7.,l*290.,p.z*7.+3.))-.5)*.65*w; w=smoothstep(.0022,.0008,wide); if(w>0.) s+=(vn(vec3(p.x*15.,l*640.+vn(p*40.)*3.,p.z*15.))-.5)*.6*w; return s; }
vec3 world(vec3 p, vec3 N, vec3 L, vec3 V){
  N=normalize(globe*vec3(p.x,p.y/${f(FLAT)},p.z)); float d=dot(N,L), wide=length(fwidth(p));
  // touch.js takes it for a perfect ball, so find where the ball would be seen here
  vec3 o=cameraPosition-center, t0=p; if(visited>0.){ float b=dot(o,-V), k=b*b-dot(o,o)+size*size; t0=normalize(transpose(globe)*(o-V*(-b-sqrt(max(k,0.))))); }
  vec3 from=stir(t0)-t0, s=normalize(p+from); float fresh=felt(t0);

  albedo=bands(map,s,.5); float l=grey(albedo); albedo=max(mix(vec3(l),albedo,1.25),0.); albedo=(albedo*albedo*.42+albedo*.44)*vec3(1.07,.985,.87);
  albedo*=mix(vec3(1.),vec3(.80,.93,1.10),smoothstep(.45,.95,p.y)*.75);   // blue-grey towards the north
  if(near>0.){ float y=asin(clamp(s.y,-1.,1.))*.31830989+.5, blow=(sin(y*46.)+.5*sin(y*101.+1.))*.09, a=fract(time*.02), b=fract(time*.02+.5);
    float k=mix(streaks(spin(s,blow*(a-.5)),wide),streaks(spin(s,blow*(b-.5)),wide),abs(a*2.-1.)); albedo*=1.+k*near*(.24+.30*fresh); }

  // The hexagon: six straight winds round the north pole, each wider than Earth, and a storm in the eye of it
  float a=atan(s.z,s.x+1e-6)+time*.012, k=length(s.xz)/.235, x=k/mix(1.,.909/cos(mod(a,1.0471976)-.5235988),smoothstep(.25,.8,k)*(1.-.35*smoothstep(.40,.5236,abs(mod(a,1.0471976)-.5235988))))+(near>0.&&p.y>.88?(vn(s*24.)-.5)*.022+(vn(s*vec3(90.,30.,90.))-.5)*.012:0.), px=clamp(fwidth(x),.004,.1), heat=0.;
  if(p.y>.9&&near>0.){ float lines=vn(vec3(x*17.,3.,1.))*.6+vn(vec3(x*41.,9.,2.))*.4-.5, swirl=vn(vec3(cos(a+k*5.-time*.05)*3.*k,sin(a+k*5.-time*.05)*3.*k,k*9.))-.5;
    vec3 in1=mix(vec3(.36,.47,.55),vec3(.62,.56,.42),smoothstep(.62,.22,x)); in1*=1.+lines*.55+swirl*.45; float eye=smoothstep(.13,.05,k); in1=mix(in1,vec3(.20,.13,.10),eye); in1+=vec3(.42,.36,.27)*exp(-sq((k-.16)/.035));
    float jet=exp(-sq((x-1.)/(.035+px))); albedo=mix(albedo,in1,smoothstep(1.+.03+px,1.-.03-px,x)*near*.88); albedo=mix(albedo,vec3(.80,.72,.55),jet*.55*near); albedo*=1.-.30*near*exp(-sq((x-1.10)/.05));
    heat=(smoothstep(1.03+px,.97-px,x)*(.10+.9*sq(clamp(.55+lines*.9+swirl*.8,0.,1.)))*(1.-eye)*.62+jet*(.30+.5*vn(s*vec3(40.,10.,40.)+time*.05)))*smoothstep(.9,.93,p.y); }

  // Hold still and a great white storm wells up, and the wind draws it out along its band, as in 2011
  float up=stormAt.w*visited, relief=0.;   // stormAt = where, and how far it has risen. stormHow = how far its tail has been drawn out, in radians, and how far it has frayed
  if(up>.003){ vec3 c=stormAt.xyz; float flat2=max(length(c.xz),.05), dy=t0.y-c.y, dx=atan(c.x*t0.z-c.z*t0.x,dot(c.xz,t0.xz)+1e-6), head=dx*flat2, tail=smoothstep(.02,.16,head), along1=max(dx,0.)/(.06+stormHow.x);
    float wave=sin(dx*8.-time*.22)*.022*tail, high1=mix(.135,.050+.022*sin(dx*5.+1.),tail)*(.45+.55*up), body=exp(-sq((dy+wave)/high1)-sq(min(head,0.)/.105))*(1.-smoothstep(.72,1.05,along1));
    if(body>.02){ vec3 b=vec3(head*9.-time*.16*tail,dy*15.,2.+time*.05), e=globe*normalize(vec3(-c.z,0.,c.x+1e-5)); float turn=2.6*exp(-(head*head+dy*dy)/.012)*sign(c.y); b.xy=mat2(cos(turn),-sin(turn),sin(turn),cos(turn))*b.xy; vec2 curl=vec2(vn(b*1.2)-.5,vn(b*1.2+9.)-.5); b.xy+=curl*2.4;
      float n=fbm(b), n2=fbm(b+vec3(dot(L,e)*.35,dot(L,globe[1])*.35,0.)), cover=smoothstep(.0,.26,body*(.25+.75*up)+n*.85-.62-stormHow.y*.75); relief=(n-n2)*cover; albedo=mix(albedo,vec3(.97,.94,.88)*(.62+.72*n),cover*.94); } }
  albedo*=1.+fresh*.10;

  // Sunlight, less what the rings and the moons keep from it. The ringlets are far finer than the Sun could blur, so their shadows are hairlines
  float down=dot(L,ringN), t=dot(center-vWP,ringN)/(abs(down)<1e-4?1e-4:down); vec2 q=onRings(vWP+L*max(t,0.)); float r=length(q), soft=fwidth(r)*1.5, k1=1./${f(OUTER - INNER)}, sh=1.; vec2 gx=vec2(dFdx(r)*k1,0.), gy=vec2(dFdy(r)*k1,0.);
  if(t>0.&&r>${f(INNER - .15)}&&r<2.45+soft){ vec3 hit=parted(q,r,max(fwidth(r)*1.4,.009)); float u=inTo(r-hit.x); if(u>0.) sh=mix(1.,exp(-thick(textureGrad(through,vec2(min(u,1.),.5),gx,gy).g)*hit.y/max(abs(down),.06)),.96*smoothstep(2.45+soft,2.45-soft,r)); }
  float lit=smoothstep(-.05,1.,d); vec3 c=albedo*sunlight(d)*pow(lit,.92)*max(1.+relief*3.6,.1)*sh*moonShadow(L)*1.42;

  // Night: the bright face of the rings lights the dark side, except where they lie in the planet's own shadow
  float side=dot(N,ringN)*sign(down), dark=smoothstep(.12,-.16,d); vec3 flat1=normalize(L-ringN*down+1e-4); float az=dot(normalize(N-ringN*dot(N,ringN)+1e-4),flat1);
  c+=albedo*vec3(1.,.88,.70)*(.075*smoothstep(-.10,.42,side)+.022*smoothstep(.10,-.4,side))*smoothstep(.99,.62,abs(p.y))*smoothstep(-1.,-.15,az)*smoothstep(.02,.4,abs(down))*dark*rings;
  c+=vec3(1.,.42,.13)*heat*.085*dark*near*(1.-molten);   // in the dark of its winter Cassini saw it by the planet's own heat
  if(near>0.){ float a=atan(p.z,p.x+1e-6), ray=vn(vec3(cos(a)*9.,sin(a)*9.,time*.35))*.7+vn(vec3(cos(a)*31.,sin(a)*31.,time*.6))*.5, oval=(abs(p.y)-.955-.008*sin(a*2.+time*.1))/.016;
    c+=(vec3(.58,.25,.33)*exp(-oval*oval*2.6)+vec3(.16,.10,.26)*exp(-abs(oval+1.2)*1.3))*ray*ray*.15*dark*near*(1.-molten); }
  return inAir(c,N,L,V)-inAir(vec3(0.),N,L,V)*(1.-sh)*.8; }`;   // the haze stands in the shadow of the rings too

// Titan, the only moon with a real sky; Enceladus, the whitest thing there is; and two sparks at the edge of the rings
const titan = { air: { tint: [.75, .55, 1], thick: .5, high: .035, glow: [1.0, .74, .62] },
    fragment: `vec3 world(vec3 p, vec3 N, vec3 L, vec3 V){ albedo=mix(vec3(.80,.47,.16),vec3(.66,.38,.14),smoothstep(-.3,.6,p.y+.15*vn(p*3.))); float d=dot(N,L); return inAir(albedo*smoothstep(-.18,1.,d)*1.35,N,L,V); }` };
const snowball = { fragment: `vec3 world(vec3 p, vec3 N, vec3 L, vec3 V){ float crack=smoothstep(.06,.0,abs(vn(p*3.4+1.)-.5))*smoothstep(-.2,-.8,p.y); albedo=mix(vec3(.94,.96,1.),vec3(.50,.72,.86),crack*.7); return albedo*pow(max(dot(N,L),0.),.7)*1.5; }` };
const MOONS = [
    { look: titan, size: .046, far: 3.55, speed: .010, from: .5 },
    { look: snowball, size: .0135, far: 2.92, speed: .022, from: 2.2 },
    { look: snowball, size: .0068, far: 2.535, speed: .035, from: 4.1 },
    { look: snowball, size: .0060, far: 2.452, speed: .037, from: 5.0 },
];
const TITAN_REST = .62;   // while you visit it stays this far round from straight behind the planet, clear of the text

// The breath of Enceladus: ice from cracks at its south pole, seen best with the Sun behind it
const BREATH = `uniform float near, molten; varying vec2 vUv; varying vec3 vWP;
void main(){ float y=1.-vUv.y, x=(vUv.x-.5)*2., w=.10+.75*y, a=x/w; float c=exp(-a*a*2.6)*pow(clamp(1.-y,0.,1.),2.2)*(.75+.25*sin(x/(w+.1)*11.)); gl_FragColor=vec4(vec3(.62,.80,1.)*c*.55*near*(1.-molten),1.); }`;
const BREATH_V = `varying vec2 vUv; varying vec3 vWP; uniform float tall; void main(){ vUv=uv; vec4 w=modelMatrix*vec4(0.,0.,0.,1.); vec3 up=normalize(mat3(modelMatrix)*vec3(0.,1.,0.)), side=normalize(cross(up,cameraPosition-w.xyz)+1e-6); float k=length(modelMatrix[0].xyz)*tall;
  w.xyz+=side*position.x*k+up*(position.y-.62)*k; vWP=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`;

// Ice that your finger lifts out of the rings: it rises, catches the Sun as it tumbles, and settles back
const SNOW_V = `attribute vec4 from, go; uniform float time, size, tall; uniform vec3 center, ringN; varying float vLit; varying vec3 vWP; ${pace}
void main(){ float age=time-go.w, life=1.1+from.w*1.5, k=clamp(age/life,0.,1.), slow=(1.-exp(-age*2.4))/2.4, r=from.x+go.x*slow, a=from.y+go.y*slow+pace(from.x)*age;
  vec4 w=modelMatrix*vec4(cos(a)*r*size,go.z*4.*k*(1.-k)*size*(1.-.25*k),sin(a)*r*size,1.); vWP=w.xyz; vec3 L=normalize(-w.xyz), o=(w.xyz-center)/size; float b=dot(o,L), miss=length(o-L*b);
  float turn=sin(age*(5.+from.w*9.)+from.z*50.)*.5+.5; turn*=turn; vLit=(.22+2.3*turn*turn)*smoothstep(0.,.05,age)*(1.-smoothstep(.55,1.,k))*(b<0.?smoothstep(.96,1.02,miss):1.);
  gl_Position=age<life?projectionMatrix*viewMatrix*w:vec4(2.,2.,2.,1.); gl_PointSize=tall*(1.1+1.5*from.z*from.z); }`;
const SNOW_F = `varying float vLit; varying vec3 vWP; void main(){ vec2 p=gl_PointCoord*2.-1.; float d=max(1.-dot(p,p),0.); gl_FragColor=vec4(vec3(1.,.95,.87)*vLit*d,1.); }`;

let fine;
const P = new THREE.Vector3(), Q = new THREE.Vector3(), turned = new THREE.Quaternion(), { smoothstep } = THREE.MathUtils, TAU = Math.PI * 2;
const around = a => a - TAU * Math.floor(a / TAU + .5), pull = r => DRIFT * (DRIFT_AT / r) ** 1.5;

// The storm under a finger held still. The planet turns beneath it, so it stays with your finger and trails its cloud behind it
function blow(w, dt) {
    const t = w.storm, { finger, touch, steady } = touching, { stormAt, stormHow } = w.uniforms, on = touch.value > .5 && !reducedMotion;
    Q.copy(finger.value).applyQuaternion(w.mesh.quaternion);   // where it is while the planet turns
    t.rest.lerp(Q, 1 - Math.exp(-1.5 * dt)); if (on && Q.distanceTo(t.rest) < steady.value) t.still += dt; else { t.still = 0; t.held = false; t.rest.copy(Q); }
    if (t.still > .3 && !t.held && t.up < .12) { t.held = true; t.up = 0; stormAt.value.set(finger.value.x, finger.value.y, finger.value.z, 0); stormHow.value.set(0, 0); }
    if (t.held) { P.copy(stormAt.value).lerp(finger.value, 1 - Math.exp(-6 * dt)).normalize(); stormAt.value.set(P.x, P.y, P.z, 0); t.up = damp(t.up, 1, .9, dt); stormHow.value.x = Math.min(stormHow.value.x + dt * .30 * t.up, 2.6); }
    else if (t.up) { stormHow.value.x += dt * .22 * t.up; stormHow.value.y += dt * .17; t.up = damp(t.up, 0, .16, dt); if (stormHow.value.y > 1.35) t.up = 0; }   // let go, it frays from the edges in while the wind still draws it out
    stormAt.value.w = t.up;
}

export default {
    air: { tint: [.55, .72, 1], thick: .046, high: .0075, glow: [1.10, .98, .78] },
    uniforms: { map: { value: loadColor('./textures/saturn.webp', true) }, ringMap: { value: ringMap }, ice: { value: ice }, through: { value: through } },
    fragment: GLOBE,
    build(w) {
        const { size } = w.data, u = Object.assign(w.uniforms, { rings: { value: 1 }, ringN: { value: new THREE.Vector3() }, ringX: { value: new THREE.Vector3() }, ringZ: { value: new THREE.Vector3() },
            moonlet: { value: new THREE.Vector4(2, 0, 0, 0) }, stormAt: { value: new THREE.Vector4(0, 0, 1, 0) }, stormHow: { value: new THREE.Vector2() }, marked: { value: 0 },
            marks: { value: Array.from({ length: MARKS }, () => new THREE.Vector3(2, 0, .1)) }, markHow: { value: Array.from({ length: MARKS }, () => new THREE.Vector2()) } });
        moons(w, MOONS); w.titan = w.moons[0];
        const before = w.mesh.onBeforeRender, tell = w.mesh.onBeforeRender = () => { before(); w.tilt.matrixWorld.extractBasis(u.ringX.value, u.ringN.value, u.ringZ.value); u.ringX.value.normalize(); u.ringN.value.normalize(); u.ringZ.value.normalize(); };
        w.mesh.scale.y = w.halo.scale.y = FLAT;
        w.halo.material = new THREE.ShaderMaterial({ ...additive, side: THREE.BackSide, uniforms: u, vertexShader: VERT, fragmentShader: AIR }); w.halo.renderOrder = 1; w.halo.onBeforeRender = tell;

        // Only a visited ring can be bent into waves. From afar all those triangles would be smaller than a pixel, and would show as a row of dots
        w.shapes = [new THREE.RingGeometry(size * INNER, size * OUTER, 180, 1), fine ??= new THREE.RingGeometry(size * INNER, size * OUTER, 420, 72)];
        const ring = w.ring = new THREE.Mesh(w.shapes[0], new THREE.ShaderMaterial({ uniforms: u, vertexShader: RING_V, fragmentShader: RING, side: THREE.DoubleSide, transparent: true, depthWrite: false, premultipliedAlpha: true }));
        ring.rotation.x = Math.PI / 2; ring.onBeforeRender = tell; w.tilt.add(ring);   // in the tilted plane, but not spinning with the planet

        const icy = w.moons[1], breath = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({ ...additive, uniforms: { near: u.near, molten: u.molten, tall: { value: size * MOONS[1].size * 5.5 } }, vertexShader: BREATH_V, fragmentShader: BREATH }));
        breath.frustumCulled = false; icy.mesh.add(breath);

        const geo = new THREE.BufferGeometry(), put = (name, n) => { const a = new THREE.BufferAttribute(new Float32Array(SNOW * n), n); a.setUsage(THREE.DynamicDrawUsage); geo.setAttribute(name, a); return a; };
        put('position', 3); const from = put('from', 4), go = put('go', 4); go.array.fill(-100);
        const snow = new THREE.Points(geo, new THREE.ShaderMaterial({ ...additive, uniforms: { time: u.time, size: { value: size }, center: u.center, ringN: u.ringN, tall: { value: 1 } }, vertexShader: SNOW_V, fragmentShader: SNOW_F }));
        snow.frustumCulled = false; snow.visible = false; snow.renderOrder = 2; w.tilt.add(snow);
        w.ice = { snow, from, go, next: 0, owed: 0, last: -100, open: 0, run: 0, r: 2, a: 0, was: { r: 2, a: 0 }, marks: [] };
        w.storm = { still: 0, up: 0, held: false, rest: new THREE.Vector3() };
    },
    update(w, dt, time) {
        turnMoons(w, dt); w.moons.forEach((m, i) => { if (i > 1) m.mesh.visible = w.near > .1; });   // from afar the sparks would only flicker
        const { ice: s, uniforms: u } = w, n = u.ringN.value, seen = u.visited.value; w.ring.geometry = w.shapes[seen ? 1 : 0];
        if (w.visited > .01) {   // Titan keeps clear of the text on the left
            P.subVectors(w.position, camera.position).normalize().applyQuaternion(w.tilt.getWorldQuaternion(turned).invert());
            const want = Math.atan2(-P.z, P.x) - TITAN_REST + (reducedMotion ? 0 : Math.sin(time * .05) * .12); w.titan.round.rotation.y += around(want - w.titan.round.rotation.y) * (1 - Math.exp(-2.2 * dt));
        }
        if (!seen) { if (s.open || s.marks.length) { s.open = s.run = 0; s.marks.length = 0; u.moonlet.value.z = 0; u.marked.value = 0; } s.snow.visible = time - s.last < SNOWS; w.storm.up = w.storm.still = u.stormAt.value.w = 0; return; }
        blow(w, dt);

        // Where your line of sight meets the rings, if the globe isn't in the way
        const ray = touching.ray.value, down = ray.dot(n), far = Math.abs(down) > 1e-3 ? P.subVectors(w.position, camera.position).dot(n) / down : -1;
        let on = touching.pointing.value > .25 && far > 0, r = 0, a = 0;
        if (on) {
            P.subVectors(camera.position, w.position); const b = P.dot(ray), k = b * b - P.lengthSq() + (w.size * .95) ** 2, front = k > 0 ? -b - Math.sqrt(k) : Infinity;
            P.addScaledVector(ray, far).divideScalar(w.size); r = P.length(); a = Math.atan2(P.dot(u.ringZ.value), P.dot(u.ringX.value));
            on = far < front && r > INNER - .02 && r < OUTER + .03; if (on) offGlobe.on = true;
        }
        let speed = 0;
        if (on) {
            if (s.open < .04) { s.r = s.was.r = r; s.a = s.was.a = a; }
            const k = 1 - Math.exp(-18 * dt), dr = (r - s.r) * k, da = around(a - s.a) * k; s.r += dr; s.a += da; speed = Math.hypot(dr, da * s.r) / Math.max(dt, 1e-3);
            const gone = Math.hypot(s.r - s.was.r, around(s.a - s.was.a) * s.r);
            if (gone > .085) {   // it leaves its mark where it has been
                const m = s.marks.length < MARKS ? {} : s.marks.pop(); m.r = (s.r + s.was.r) / 2; m.a = s.was.a + around(s.a - s.was.a) / 2; m.age = 0; m.wide = .085 + .05 * Math.random(); s.marks.unshift(m); s.was.r = s.r; s.was.a = s.a;
            }
        } else if (s.open) s.a += pull(s.r) * dt;   // let go, and the ice carries the lane off while it closes
        s.open = damp(s.open, on ? 1 : 0, on ? 9 : 1.6, dt); if (!on && s.open < .003) s.open = 0;
        s.run = damp(s.run, on && !reducedMotion ? .85 * Math.exp(-speed * 1.6) : s.run, speed > .4 ? 5 : 1.1, dt);
        u.moonlet.value.set(s.r, s.a, s.open, s.run * Math.min(1, s.open * 1.3));
        for (const m of s.marks) m.age += dt; while (s.marks.length && s.marks[s.marks.length - 1].age > 9) s.marks.pop();
        u.marked.value = reducedMotion ? 0 : s.marks.length;
        s.marks.forEach((m, i) => { u.marks.value[i].set(m.r, m.a, m.wide); u.markHow.value[i].set(m.age, smoothstep(m.age, 0, .18) * (1 - smoothstep(m.age, 2, 9)) * Math.exp(-m.age * .16)); });

        // Snow
        const { snow, from, go } = s;
        if (on && !reducedMotion) {
            s.owed = Math.min(s.owed + dt * (90 + 900 * Math.min(speed, 1.2)), 40); const first = s.next, many = Math.floor(s.owed); s.owed -= many;
            for (let i = 0; i < many; i++) {
                const j = s.next++ % SNOW, side = Math.random() * TAU, out = .03 + .035 * Math.random(), x = Math.cos(side), y = Math.sin(side), hard = Math.random();
                from.setXYZW(j, clamp(s.r + x * out, INNER + .02, OUTER - .06), s.a + y * out / s.r, Math.random(), Math.random());
                go.setXYZW(j, x * (.03 + .22 * hard * hard), y * (.05 + .25 * hard * hard) / s.r, (.02 + .17 * hard ** 3) * (P.copy(camera.position).sub(w.position).dot(n) < 0 ? -1 : 1), time);
            }
            if (many) { s.last = time; from.needsUpdate = go.needsUpdate = true; } s.next %= SNOW;
        }
        snow.visible = time - s.last < SNOWS; snow.material.uniforms.tall.value = innerHeight / 982 * renderer.getPixelRatio() * 1.25; snow.material.uniforms.size.value = w.data.size;
    },
};
