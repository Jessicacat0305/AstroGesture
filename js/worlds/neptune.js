// neptune.js — the wind world: a deep blue ball under long white streaks of methane ice, torn along by the fastest winds there are.
// Your finger is the wind: cloud condenses along your stroke and is blown to threads. Hold still and you wind up a dark spot of your own.

import * as THREE from 'three';
import { loadColor, reducedMotion } from '../helpers.js';
import { moons, moonShade, turnMoons, WAKES } from './kit.js';
import { facing, hoops, ICE, setPole, winds } from './ice.js';

const SPOT_LAT = -.27, DRIFT = -.026;   // the Great Dark Spot: how far south it lies, and how fast it slips back round the world, in radians a second

// Triton: pink nitrogen snow in the south, blue-green frost round the edge of it
const triton = { fragment: `
vec3 world(vec3 p, vec3 N, vec3 L, vec3 V){
  float a=fbm(p*3.+3.), b=near>0.?fbm(p*17.):.5, cap=smoothstep(.12,-.18,p.y+(a-.5)*.9), pits=near>0.?smoothstep(.55,.75,vn(p*34.)):0.;
  albedo=mix(mix(vec3(.50,.55,.55),vec3(.72,.70,.66),b),mix(vec3(.84,.58,.52),vec3(.95,.76,.69),b),cap)*(1.-.18*pits*(1.-cap));
  float s=cap*smoothstep(.62,.8,vn(vec3(p.x*9.,p.y*16.,p.z*9.)))*.4; albedo*=1.-s; float d=dot(N,L); return albedo*smoothstep(-.03,.9,d)*1.15; }` };

export default {
    air: { tint: [.50, .74, 1], thick: .080, high: .0080, glow: [.14, .38, 1.15] },
    uniforms: { map: { value: loadColor('./textures/neptune.webp', true, true) }, ...winds, spot: { value: new THREE.Vector3(0, -.34, .94) }, pole: { value: new THREE.Vector3(.5, .6, .6) }, gale: { value: reducedMotion ? .25 : 1 } },
    fragment: `uniform sampler2D streaks, deck; uniform vec3 spot, pole; uniform float gale;
${ICE}${moonShade(1)}
const float TURN=20.;   // seconds before a streak has thinned out and another has formed
// How fast it blows west at each height above the equator, in radians a second: against the world's own turning, except near the poles
float wind(float y){ return (.082-.150*y*y+.012*sin(y*19.+.7)+.005*sin(y*41.))*gale; }
vec2 turnZ(vec2 u, float a){ return vec2(u.x*cos(a)-u.y*sin(a),u.x*sin(a)+u.y*cos(a)); }
// Where p lies in an oval storm round c: 1 = its edge
vec2 oval(vec3 p, vec3 c, vec2 r){ vec3 e=eastOf(c), o=p-c; return dot(p,c)<.3?vec2(9.):vec2(dot(o,e),dot(o,cross(c,e)))/r; }
// The wind goes round a storm as water goes round a stone, and everything it carries goes with it. It has forgotten the storm before oval() stops looking, or there would be a crack
vec3 part(vec3 p, vec3 c, vec2 r, float k){ vec2 u=oval(p,c,r); float s=dot(u,u); if(s>30.||k<=0.) return p; float to=u.y*max(0.,1.-1./max(s,.3)); vec3 e=eastOf(c); return normalize(p+cross(c,e)*(to-u.y)*r.y*k*exp(-s*.10)*smoothstep(.30,.62,dot(p,c))); }
float pick(sampler2D m, vec3 p, float w, float at){ float n=floor(at); return mapAt(m,turnY(p,w*TURN*(at-n-.5)+n*2.399)).r; }
float blown(sampler2D m, vec3 p){ float w=wind(p.y), a=time/TURN; return mix(pick(m,p,w,a),pick(m,p,w,a+.5),abs(fract(a)*2.-1.)); }
float thread(vec2 u, float t){ return vn(vec3(u.x*2.2-t*.30,u.y*13.+u.x*1.6,t*.06))*.6+vn(vec3(u.x*5.-t*.5,u.y*31.+u.x*3.,t*.1+5.))*.4; }
// Combed strands, out of the same simulated wind as the rest. x along them, y across
float strands(vec2 u, vec2 dx, vec2 dy){ return clamp((textureGrad(deck,u,dx,dy).r-.5)*2.2+.5,0.,1.); }
// White cloud draped over the edge of a storm: a thick brush of it along the side nearer the pole, a hook at one end, wisps over the top
float crest(vec2 u, float t){ vec2 a=dFdx(u), b=dFdy(u); float r=length(u); if(r>4.2) return 0.;
  const vec2 K=vec2(.085,.115), F=vec2(.19,.31); vec2 bent=vec2(u.x,u.y+.10*u.x-.10*u.x*u.x), go=vec2(t*.0042,t*.0011);
  float f=strands(bent*K+go,a*K,b*K)*.55+strands(bent*F+go*2.3+.37,a*F,b*F)*.45;
  float brush=exp(-sq((bent.y+1.12)/.29))*exp(-sq((u.x+.24)/.86))*1.15, hook=exp(-sq((r-1.)/.065))*smoothstep(-.10,-.75,u.x)*smoothstep(.62,-.35,u.y)*.80; f=mix(f,.60,hook);
  float top=exp(-sq((u.y-.90-.10*u.x)/.10))*exp(-sq((u.x+.02)/.80))*.70, tail=exp(-sq((u.y-.40+.16*u.x)/.16))*smoothstep(.8,1.5,u.x)*smoothstep(2.75,1.3,u.x)*.60, whole=brush+hook+top+tail;
  return smoothstep(.56,.98,f*.72+whole*.58)*min(1.,whole*2.4); }
// What condensed along your stroke. Each latitude blows it away at a speed of its own, so it is torn into threads
float blow(vec3 p){ if(visited<=0.) return 0.; vec2 uv=uvOf(p+vec3(1e-6,0.,0.)); vec3 dx=dFdx(p), dy=dFdy(p); float squash=1./max(1.-p.y*p.y,.05), s=0.; vec2 ax=vec2((p.z*dx.x-p.x*dx.z)*squash*.159,dx.y*.33), by=vec2((p.z*dy.x-p.x*dy.z)*squash*.159,dy.y*.33); uv.x=fract(uv.x+time*.006);
  const vec2 K=vec2(1.,3.), F=vec2(3.,9.); float rough=strands(uv*K,ax*K,by*K), fine=strands(uv*F,ax*F,by*F), go=-(.04+.40*rough*rough+.14*fine)*clamp((.78-abs(p.y))*4.,-1.,1.);
  for(int i=1;i<${WAKES};i++){ float fresh=wakeHow[i].y; if(fresh<=0.) continue; vec3 a=wakeAt[i].xyz, o=p-a; if(abs(o.y)>.16||dot(p,a)<.2) continue;
    float age=-1.6*log(fresh), x=dot(o,eastOf(a)), y=o.y/sqrt(max(1.-a.y*a.y,.1225)), far=go*age, reach=.050+abs(far)*.54; x-=far*.5;
    s+=exp(-x*x/(reach*reach)-y*y*420.)*smoothstep(-.02,.10,age)*(1.-smoothstep(2.4,5.9,age))*inversesqrt(reach/.055); }
  s+=under(p,.045)*.8; return s<=.01?0.:smoothstep(.22,1.15,s*(.05+.80*rough+.95*fine))*visited; }
// How much high cloud stands over p
float high(vec3 where, vec3 p, vec3 q, vec3 mine, float own){ float c=0.;
  c=blown(streaks,q)*1.15; vec2 u=oval(p,spot,vec2(.34,.155)); c*=smoothstep(.75,1.25,length(u)); c=max(c,crest(u,time*gale));
  vec2 s=oval(p,vec3(spot.x*.86-spot.z*.32,-.80,spot.z*.86+spot.x*.32)*vec3(.64,1.,.64),vec2(.085,.042)); if(dot(s,s)<6.) c=max(c,smoothstep(.45,.85,thread(s*.9,time*gale*.7)+.45*exp(-dot(s,s)*1.6)-.05)*exp(-dot(s,s)*.7)*.9);
  vec3 fast=turnY(vec3(spot.x,-.66,spot.z)*vec3(.8,1.,.8),-.9+.5*sin(time*.021)); vec2 k=oval(p,normalize(fast),vec2(.055,.026)); if(dot(k,k)<14.) c=max(c,smoothstep(.42,.80,thread(k*.7,time*gale)+.6*exp(-dot(k,k)*.55)-.18)*exp(-dot(k,k)*.22));
  if(own>0.){ vec2 o=oval(p,mine,vec2(.30,.16)*max(wakeHow[0].x,.01)/.30); o.y*=mine.y<0.?1.:-1.; c*=mix(1.,smoothstep(.75,1.25,length(o)),own); c=max(c,crest(o,time*1.5)*own); }
  return min(max(c,blow(where)),1.); }
vec3 world(vec3 p, vec3 N, vec3 L, vec3 V){
  mat3 back=transpose(globe); vec3 Lg=back*L, Vg=back*V, mine=wakeAt[0].xyz; float d=dot(N,L), own=visited*wakeHow[0].y*smoothstep(.6,4.2,abs(wakeAt[0].w)); vec2 GREAT=vec2(.34,.155);
  vec3 s=stir(p), q=part(s,spot,GREAT,1.); if(own>0.) q=part(q,mine,vec2(.30,.16)*max(wakeHow[0].x,.01)/.30,own);
  // The deck of blue: paler round the middle, dark belts towards the poles
  float g=blown(deck,q)-.5, y=q.y+g*.07, tone=.60-.34*smoothstep(.42,.80,-y)-.30*smoothstep(.52,.86,y)+.10*exp(-sq((y+.08)/.20))+.05*sin(y*17.+1.)+.03*sin(y*39.)+g*1.05;
  tone-=.16*exp(-sq((y+.70)/.055));
  vec2 u=oval(s,spot,GREAT); float r=length(u)+(g*.5), dark=smoothstep(1.12,.70,r)*(.92+.32*(vn(vec3(turnZ(u,time*.10*gale+2.2*exp(-dot(u,u)*1.4))*vec2(2.6,3.4),time*.05))-.5)); 
  vec2 small=oval(s,vec3(spot.x*.86-spot.z*.32,-.80,spot.z*.86+spot.x*.32)*vec3(.64,1.,.64),vec2(.15,.075)); dark=max(dark,.75*smoothstep(1.15,.6,length(small)));
  if(own>0.) dark=max(dark,own*smoothstep(1.12,.68,length(oval(p,mine,vec2(.30,.16)*max(wakeHow[0].x,.01)/.30))+g*.5));
  tone=clamp(tone,0.,1.); vec3 c=mix(mix(vec3(.004,.010,.105),vec3(.012,.056,.44),smoothstep(0.,.55,tone)),vec3(.050,.175,.82),smoothstep(.5,1.,tone)); c=mix(c,vec3(.002,.005,.052),dark*.93);
  // The white streaks stand far above it. Their shadows fall on the blue, longer as the Sun sinks
  vec3 along=(Lg-p*d)/max(d,.16); float cloud=high(p,s,q,mine,own), shade=near>0.?high(normalize(p+along*.0125),normalize(s+along*.0125),normalize(q+along*.0125),mine,own):cloud*.5;
  if(near>0.&&cloud>0.){ vec2 k=vec2(3.,11.); vec3 px=dFdx(q), py=dFdy(q); float w=.159/max(1.-q.y*q.y,.05); cloud*=1.-near*.42*(1.-strands((uvOf(q+vec3(1e-6,0.,0.))+vec2(time*.004,0.))*k,vec2((q.z*px.x-q.x*px.z)*w,px.y*.33)*k,vec2((q.z*py.x-q.x*py.z)*w,py.y*.33)*k)); }
  float ridge=clamp((cloud-shade)*1.0,-.5,.5), day=smoothstep(-.06,1.,d); float sun=moonShadow(L);
  c*=1.-min(shade,1.)*.62*smoothstep(-.02,.12,d); vec3 white=vec3(1.02,1.03,1.06)*(.90+ridge*.7); albedo=mix(c,white,cloud*.93);
  vec3 o=albedo*mix(pow(vec3(day),vec3(1.25,1.12,1.)),vec3(smoothstep(-.14,.75,d)),cloud*.7)*sun*1.35;   // up there they still catch the light when it has set on the blue
  float night=smoothstep(.05,-.2,d);
  if(near>0.&&night>0.){ o+=near*aurora(p,pole,night)*.22;
    for(int i=0;i<2;i++){ float f=float(i), t=time*.43+f*.5, n=floor(t), k=t-n, a=h3(vec3(n,f,3.)), b=h3(vec3(n,f,8.)); vec3 at=normalize(-Lg+(vec3(a,b,h3(vec3(n,f,5.)))-.5)*2.1+Vg*1.15), e=p-at;   // lightning, deep under the cloud
      float flash=exp(-k*26.)+.7*exp(-sq((k-.16)*30.))+.4*exp(-sq((k-.27)*22.)), l=dot(e,e); o+=vec3(.42,.58,1.)*flash*near*(exp(-l*900.)*1.1+exp(-l*110.)*.22)*(.35+1.3*clamp(g+.5,0.,1.))*step(.35,a)*night*gale*smoothstep(.05,.35,dot(N,V)); } }
  o*=.74+.26*sqrt(max(dot(N,V),0.)); o+=vec3(.0008,.0018,.006)*night;
  return inAir(o,N,L,V); }`,
    build(w) {
        // Le Verrier's ring, faint; and Adams's, where the dust has gathered into short bright arcs that nothing seems to hold together
        hoops(w, [[2.148, .0006, .16], [2.541, .0006, .50, -1, 2.2]], [.72, .80, 1], [.25, .5, 1.2]);
        moons(w, [{ look: triton, size: .058, far: 1.5, speed: -.022, from: -2.72 }]); w.moons[0].round.parent.rotation.z = -.40;
    },
    update(w, dt) {
        turnMoons(w, dt); const { spot, pole } = w.uniforms;
        // Until you're close, the spot keeps to the side you'll arrive on
        if (w.near < .2) { w.spotAt = facing(w, .25); setPole(pole.value, facing(w, -1.35), .75); w.moons[0].round.rotation.y = -2.72; }
        w.spotAt -= DRIFT * dt; setPole(spot.value, w.spotAt, SPOT_LAT + .03 * Math.sin(w.uniforms.time.value * .05));
    },
};
