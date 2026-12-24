// uranus.js — the glass world: a pale ball of haze lying on its side, inside eleven hoops as thin as wire. Its air is a still pond, and
// your finger drops rings in it. Hold still and the haze clears, and far down it is raining diamonds.

import * as THREE from 'three';
import { loadColor } from '../helpers.js';
import { WAKES } from './kit.js';
import { facing, hoops, ICE, setPole, winds } from './ice.js';

// Its real rings, 6 5 4 α β η γ δ λ and, outside them all, ε, with the dusty ζ innermost. Widths are true too; ε is five times wider on one side
const RINGS = [[1.52, .001, .14], [1.637, .0004, .34], [1.652, .0004, .36], [1.666, .0004, .36], [1.750, .0006, .60, .3, 1], [1.786, .0006, .56, .3, 4], [1.834, .0004, .42], [1.863, .0005, .62], [1.900, .0005, .66, .2, 2], [1.957, .0004, .34], [2.006, .0036, 1.35, .72, 2.4]];

export default {
    air: { tint: [.62, .92, 1], thick: .075, high: .0080, glow: [.36, .84, .98] },
    uniforms: { map: { value: loadColor('./textures/uranus.webp', true, true) }, deck: winds.deck, pole: { value: new THREE.Vector3(.5, .5, .7) } },
    fragment: `uniform sampler2D deck; uniform vec3 pole;
${ICE}
// Every second mark your finger left is a drop in a pond: a ring runs out from it, right round the world. xyz = which way the surface leans, w = how high it stands
vec4 pond(vec3 p){ if(visited<=0.) return vec4(0.); vec4 sum=vec4(0.);
  for(int i=1;i<${WAKES};i++){ float fresh=wakeHow[i].y; if(fresh<=0.||wakeAt[i].w<=0.) continue; float age=-1.6*log(fresh), c=clamp(dot(p,wakeAt[i].xyz),-1.,1.), th=acos(c), x=th-age*.46; if(x>.07||x<-.62) continue;
    float s=max(sin(th),.03), k=1.7*smoothstep(.07,-.02,x)*exp(x*7.5)*(1.-smoothstep(2.6,5.8,age))*smoothstep(0.,.12,age)/sqrt(.35+s*2.2);
    sum+=vec4((p*c-wakeAt[i].xyz)/s*cos(x*66.),sin(x*66.))*k; }
  if(touch>0.){ float c=clamp(dot(p,finger),-1.,1.), th=acos(c), k=exp(-th*7.)*touch*.8; sum+=vec4((p*c-finger)/max(sin(th),.03)*cos(th*66.-time*8.)*smoothstep(0.,.05,th),sin(th*66.-time*8.))*k; }
  return sum*visited/(1.+length(sum.xyz)*.45); }
// A few brilliant storms at the edge of the cap, trailing wisps
float storms(vec3 p){ float s=0.; for(int i=0;i<4;i++){ float f=float(i); vec3 c=turnY(normalize(vec3(cos(f*1.9),.80-.13*mod(f,2.)+.04*f,sin(f*1.9))),time*(.012+.003*f)), e=eastOf(c), o=p-c; float x=dot(o,e), y=dot(o,cross(c,e));
    if(abs(y)>.09||abs(x)>.34||dot(p,c)<.5) continue; float w=.017+.006*mod(f,3.), puff=exp(-(x*x*.22+y*y)/(w*w));
    if(near>0.){ float t=vn(vec3(x*16.+time*.05,y*150.,f*7.+time*.04))*.6+vn(vec3(x*40.,y*320.,f*3.-time*.06))*.4; puff=puff*(.55+.8*t)+smoothstep(.45,.85,t)*exp(-sq((y-.014*sin(x*18.+f))/(w*.9)))*smoothstep(-.02,.05,x)*exp(-x*13.)*.8*near; }
    s+=puff*(.7+.3*mod(f*1.7,1.)); } return min(s,1.4); }
// Diamonds, falling away from you into the dark. x, y: where in the clearing
vec3 diamonds(vec2 u){ vec3 sum=vec3(0.); for(int i=0;i<4;i++){ float f=float(i), z=fract(time*.11+f*.25), n=floor(time*.11+f*.25)+f*17.; vec2 g=u*mix(13.,58.,z), cell=floor(g); float a=h3(vec3(cell,n)), b=h3(vec3(cell,n+31.)), e=h3(vec3(cell,n+57.));
    vec2 d=g-cell-.2-.6*vec2(a,b); float px=max(length(vec2(dFdx(u.x),dFdy(u.x))),1e-5)*mix(13.,58.,z), r=max(.030,px*.75), l=length(d);
    float turn=pow(max(.5+.5*sin(time*(2.+4.*a)+b*40.),0.),10.), point=exp(-l*l/(r*r)), rays=exp(-abs(d.x)/(r*.5))*exp(-abs(d.y)/(r*4.))+exp(-abs(d.y)/(r*.5))*exp(-abs(d.x)/(r*4.));
    sum+=step(.45,e)*sin(z*3.14159)*(point*(.3+3.*turn)+rays*turn*1.1)*mix(vec3(.75,.95,1.),vec3(1.,.93,.82),b); } return sum; }
vec3 world(vec3 p, vec3 N, vec3 L, vec3 V){
  mat3 back=transpose(globe); vec3 Lg=back*L, Vg=back*V; float d=dot(N,L), v=max(dot(N,V),0.); vec4 wave=pond(p);
  vec3 q=normalize(p-wave.xyz*.055), low=normalize(q-(Vg-p*v)*.07);   // the ripples bend what is under them; the bands lie deeper than the haze
  float summer=smoothstep(-.35,.35,dot(normalize(-center+1e-6),globe[1])), yN=q.y, grain=mapAt(deck,turnY(low,time*.010)).r-.5;
  float y=low.y+grain*.05, bands=sin(y*21.+.6)*.45+sin(y*47.)*.25+sin(y*9.)*.5;
  vec3 c=mix(vec3(.17,.50,.57),vec3(.31,.68,.73),.55+.27*bands+grain*1.1);
  float edge=yN+grain*.10+.010*sin(atan(q.z,q.x+1e-6)*3.+time*.03), north=smoothstep(.60,.80,edge)*mix(.10,1.,summer), south=smoothstep(.60,.84,-edge)*mix(1.,.10,summer), collar=exp(-sq((edge-.565)/.075))*summer+exp(-sq((-edge-.565)/.075))*(1.-summer);
  c=mix(c,vec3(.10,.39,.47),collar*.72); c=mix(c,vec3(.66,.88,.90),(north+south)*(.66+.25*smoothstep(.75,1.,abs(yN)))); c*=1.+(north+south)*grain*.15;
  float puff=storms(q); c=mix(c,vec3(1.45),min(puff*1.35,1.));
  // The clearing
  vec3 s=wakeAt[0].xyz, o=p-s; float wide=wakeHow[0].x*1.5, l=length(o)/max(wide,.01), open=visited*wakeHow[0].y*smoothstep(.02,.16,wakeHow[0].x)*smoothstep(1.05,.45,l+(near>0.&&l<1.3?(fbm(p*9.+time*.05)-.5)*.5:0.)); vec3 deep=vec3(0.);
  if(open>0.){ vec3 e=eastOf(s); vec2 u=vec2(dot(o,e),dot(o,cross(s,e))); c=mix(c,mix(vec3(.030,.20,.27),vec3(.006,.045,.085),smoothstep(1.,.1,l)),open*.94); deep=diamonds(u)*open*open*smoothstep(-.15,.2,d); }
  c*=mix(vec3(.62,.86,.90),vec3(1.),sqrt(v)); albedo=c;
  vec3 n=lean(N,wave.xyz,.24), H=normalize(L+V+1e-5); float dn=dot(n,L), day=smoothstep(-.10,1.,mix(d,dn,.75));
  vec3 sun=pow(vec3(day),vec3(1.7,1.12,1.))*1.12;   // the light goes on into the haze a little past the terminator, bluer as it goes
  float shade=1.;   // the rings' shadows, thin as hairs
  if(near>0.){ vec3 up=globe[1]; float rise=dot(L,up), t=dot(center-vWP,up)/(abs(rise)<1e-3?1e-3:rise); if(t>0.){ float r=length(vWP+L*min(t,9.*size)-center)/size, w=max(fwidth(r),.0025); shade-=near*(.20*exp(-sq((r-1.76)/w))+.14*exp(-sq((r-1.655)/w))+.18*exp(-sq((r-1.88)/w))+.42*exp(-sq((r-2.006)/w))); } }
  vec3 seen=c*sun*shade; float crest=smoothstep(.35,1.2,wave.w);
  seen+=vec3(.9,1.,1.)*(pow(max(dot(n,H),0.),260.)*smoothstep(.1,.9,length(wave.xyz))*.55+pow(max(dot(N,H),0.),14.)*.07*(1.-open)+crest*crest*.26*day);   // glints on the crests, and a sheen, as on glass
  seen+=deep; float dark=smoothstep(.06,-.22,d);
  seen+=near*aurora(q,pole,dark)*.30+vec3(.05,.09,.16)*crest*dark*.5+vec3(.0012,.004,.0055)*dark;
  return mix(inAir(seen,N,L,V),seen,open*.85); }`,
    build(w) { w.tilt.rotation.y = -.66; hoops(w, RINGS, [.78, .96, 1], [.30, .95, 1.1]); },
    update(w) { if (w.near < .2) setPole(w.uniforms.pole.value, facing(w, -1.35), .54); },
};
