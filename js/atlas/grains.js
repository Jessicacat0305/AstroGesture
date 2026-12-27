// grains.js: the stardust of the constellations. 65,536 grains that live on the graphics card. Each has a place, a speed, a warmth and a light, and they are carried
// from one frame to the next, so whatever happens to a grain it goes on from where it is and as fast as it was going: nothing can jump, and anything can be interrupted.
//
// Everything here is measured in the figure's own frame: x to the right, y up, z towards you, its middle at 0. One unit of its drawing is always UNIT of its frame's, however big it looks in the
// sky, so that your finger, a gust or a ring is as big on the Southern Cross as on the Virgin. Only the eye it looks right from is further off for a small one: at [0, 0, away].

import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { renderer } from '../scene.js';
import { reducedMotion } from '../helpers.js';
import { GAP, GRAINS } from './dust.js';

export const AWAY = 600, UNIT = .6, BONES = 32, STARS = 40;   // AWAY: how far from you it stands in the scene
const SIDE = 256, STEP = 1 / 30;   // GRAINS is SIDE × SIDE. A frame that took longer than STEP seconds is worked out in several steps
export let ready = renderer.extensions.has('EXT_color_buffer_float');   // a few phones and old tablets can't keep places this exactly, or not so much at once (see check). They get the stars, the lines and the drawing

// What the bones and the stars are doing now. First row: each bone's matrix, in three rows of four. Second: where each star is in the figure, and how many times as far off it stands
// as the figure does. Third: the light it is giving to the dust round it just now, and how much of its steady light has been lit. Fourth: its colour
export const rig = new Float32Array(BONES * 3 * 4 * 4), WIDE = BONES * 3;
const table = (data, w, h, type = THREE.UnsignedByteType) => { const t = new THREE.DataTexture(data, w, h, THREE.RGBAFormat, type); t.needsUpdate = true; return t; };
const rigTable = table(rig, WIDE, 4, THREE.FloatType);

export const look = {
    rig: { value: rigTable }, time: { value: 0 }, clock: { value: 0 },          // clock: seconds since this figure began to form
    pace: { value: new THREE.Vector4(1.2, 1, 1.1, .4) },                        // when the first grain is in its place, how much later the last one is, how long they fly, and how long they take from their star to their place
    finger: { value: new THREE.Vector4(0, 0, 0, 0) }, push: { value: new THREE.Vector3() },   // your hand: where, how much it is there, and how fast it goes
    palm: { value: new THREE.Vector4(0, 0, 0, .1) }, hold: { value: 0 },        // where it is held, how small, and how far it has got there
    wave: { value: [0, 1, 2].map(() => new THREE.Vector4(0, 0, 0, 0)) },        // rings running outwards: from where, how far they have got, how strong
    gust: { value: new THREE.Vector3() }, rush: { value: 0 }, flow: { value: new THREE.Vector4(0, 0, 0, 1) },   // flow: which way water runs, how far, and in how many seconds
                                                                                // a blast of wind; and a charge: 0 he stands there, 1 he goes through you, 2 he is back out of the deep
    lamp: { value: new THREE.Vector4(0, 0, 0, 40) }, lampLight: { value: new THREE.Vector3() },   // a light that an act carries about: where, how far it reaches, its colour
    away: { value: AWAY }, pitch: { value: 9 },                                 // how far off the eye is in its own units, and how many points of the page lie between two of its strokes
    seer: { value: new THREE.Vector3(0, 0, AWAY) }, truth: { value: 0 }, wind: { value: 1 }, kindled: { value: 1 },   // where you are, how far it has come apart, how hard cloth and hair blow and how far loose dust and water drift (not at all with Reduce Motion: there they only fade), how bright it is lit
};

// How a place on the body is held by its bones and lit. The grains and the veil share this
const BODY = `precision highp float; precision highp int; precision highp sampler2D;
uniform sampler2D rig; uniform float time, clock, hold, truth, wind, kindled, rush, away, pitch; uniform vec4 pace, finger, palm, lamp, wave[3]; uniform vec3 seer, lampLight, gust;
#define EYE vec3(0.,0.,away)
const vec3 KEY=vec3(-.6016,.6417,.4756);   // the light that shapes it comes from high on the left, in front
struct Grain{ vec3 at, faces, along, drawn; float kind, small, stirred, turned, near, loose, whole, torn; vec4 star; };
void carry(int b, vec3 p, vec3 n, vec3 t, out vec3 q, out vec3 m, out vec3 u, out float big){ vec4 x=texelFetch(rig,ivec2(b,0),0), y=texelFetch(rig,ivec2(b+1,0),0), z=texelFetch(rig,ivec2(b+2,0),0), o=vec4(p,1.); mat3 r=mat3(x.xyz,y.xyz,z.xyz); q=vec3(dot(x,o),dot(y,o),dot(z,o)); m=n*r; u=t*r; big=dot(x.xyz,x.xyz); }
// rest: place, and in one number a third bone, how much of it, and how many seconds it lags. way: which way the body faces, what it is, a random number. bone: two bones, how much of the second, its star. more: how late it comes, how close to its star, how loose, a random number. run: which way its stroke runs
Grain stand(vec4 rest, vec4 way, vec4 bone, vec4 more, vec4 run){ Grain g; vec3 p=rest.xyz, n=vec3((way.xy*255.-128.)/127.,0.); n.z=sqrt(max(0.,1.-dot(n.xy,n.xy))); g.drawn=n; g.kind=floor(way.z*255./40.+.5); vec3 t=vec3(cos(run.x*6.28319),sin(run.x*6.28319),0.);
  float h=hold<=0.?0.:smoothstep(0.,1.,clamp(hold*1.55-more.x*.55,0.,1.));
  // Strokes too close together to be seen melt into an even tone
  if(g.kind<.5) p.xy+=vec2(-t.y,t.x)*(way.w*2.-1.)*${GAP * UNIT / 2}*(1.-smoothstep(1.9,2.7,pitch*mix(1.,palm.w,h)));
  t.z=-dot(n.xy,t.xy)/max(n.z,.3);
  float f=more.z*10.*wind; if(f>.01){ float a=dot(p.xy,vec2(.052,.034)), c=dot(p.xy,vec2(-.031,.061)); p+=f*(gust+vec3(sin(a-time*1.7)+.45*sin(c*1.7-time*2.9),.7*sin(c-time*1.3)+.3*sin(a*2.1-time*2.5),1.3*sin(a*.8+c-time*2.1))); }
  g.torn=0.; ivec4 b=ivec4(bone*255.+.5); vec3 q, m, u; float big, more3=floor(rest.w); carry(b.x*3,p,n,t,q,m,u,big);
  if(b.z>0){ vec3 r, k, l; float w=bone.z, w3=mod(more3,512.)/511., e, w1=1.-w-w3; carry(b.y*3,p,n,t,r,k,l,e); g.torn=smoothstep(4.,14.,4.*w*w1*length(r-q)); q=q*w1+r*w; m=m*w1+k*w; u=u*w1+l*w; big=big*w1+e*w; if(w3>0.){ carry(int(more3)/512*3,p,n,t,r,k,l,e); q+=r*w3; m+=k*w3; u+=l*w3; big+=e*w3; } } g.whole=min(1.,big*1.15);   // what shrinks away takes its light with it
  g.stirred=0.; for(int i=0;i<3;i++) if(wave[i].w>0.){ vec2 d=q.xy-wave[i].xy; float r=length(d), x=(r-wave[i].z)/(9.+wave[i].z*.07), k=wave[i].w*exp(-x*x); q+=k*vec3(d/max(r,1.)*7.,11.); m.xy-=d/max(r,1.)*x*k*1.3; g.stirred=max(g.stirred,k); }
  g.faces=normalize(m+1e-5); g.along=normalize(u+1e-5); g.star=texelFetch(rig,ivec2(b.w,1),0); g.turned=clamp((1.-dot(n,g.faces))*1.3,0.,1.);
 // A charge: right through where you are, horns first, and out of the deep again
  g.near=g.loose=0.; if(rush>0.){ float r=clamp(rush*1.3-more.x*.24-way.w*.06,0.,2.), a=way.w*39., k=r<1.?r*r*r:pow(2.-r,2.4), wide=r<1.?r*r*r*r*(26.+90.*way.w*way.w):k*150.; q.xy=q.xy*(r<1.?1.+.25*k:1.+.7*k)+wide*vec2(cos(a),sin(a)); q.z+=k*away*(r<1.?1.1:-1.8); g.near=smoothstep(.1,.7,q.z/away); g.loose=r<1.?smoothstep(.1,.6,r):smoothstep(0.,.1,k); }
  // Seen from the eye nothing moves when it comes apart: everything slides along the line from there to where it is
  float c=more.y; q=EYE+(q-EYE)*mix(1.,g.star.w,c);
  // Into your hand: first what is by the stars. It comes on a curve
  if(h>0.){ vec3 s=palm.xyz+q*palm.w, way1=s-q; q+=way1*h+cross(vec3(0.,0.,1.),way1)*.22*sin(h*3.14159); }
  g.small=h; g.at=q; return g; }
// lit: the light of its own stars on it, and how much of any light it gives back
vec3 shine(Grain g, vec4 lit, vec4 more, vec3 at){ vec3 n=g.faces, V=normalize(seer-at); vec4 mine=texelFetch(rig,ivec2(int(more.a),2),0);
  float key=pow(max(max(dot(n,KEY),.86*dot(g.drawn,KEY)),0.),mix(2.3,1.2,g.turned))*(1.+1.1*g.turned),   // the drawing has its light painted in, so a limb that turns away keeps most of it, and needs some help
    side=dot(n.xy,KEY.xy), edge=pow(1.-clamp(dot(n,V),0.,1.),2.6);
  vec3 stars=lit.rgb*lit.rgb*6.2*mine.w; key*=.78/(1.+1.2*max(stars.r,max(stars.g,stars.b)));   // where a star is close, that is what lights him
  vec3 c=vec3(1.,.9,.78)*key+vec3(.020,.036,.080)*(.7+.3*n.y)+edge*(vec3(.62,.55,.47)*max(0.,side)+vec3(.07,.13,.28)*max(0.,-side));
  c*=kindled*(1.-.38*finger.w*(1.-g.small)); c+=stars+mine.rgb*more.y*(.35+.65*max(0.,n.z));
  return c; }
// Your hand is a lantern a little in front of him, and an act can carry one too
vec3 lantern(vec3 at, vec3 n){ vec3 c=vec3(0.);
  if(finger.w>.003){ vec3 d=finger.xyz+vec3(0.,0.,17.)-at; float r=length(d); c=vec3(1.,.60,.27)*finger.w*3.6*pow(max(dot(n,d/r)*.9+.1,0.),1.4)/(1.+pow(r/36.,3.)); }
  if(lampLight.r+lampLight.b>.003){ vec3 d=lamp.xyz-at; float r=length(d); c+=lampLight*pow(max(dot(n,d/r)*.85+.15,0.),1.3)/(1.+pow(r/lamp.w,2.6)); }
  return c; }
`;

// One step for every grain
const MOVE = `${BODY}
uniform sampler2D at, going, glow, rest, way, bone, lit, more, line; uniform float dt, gone, fresh, burst; uniform vec3 push, band; uniform vec4 flow; uniform mat4 moved;
layout(location=0) out vec4 X; layout(location=1) out vec4 V; layout(location=2) out vec4 L; layout(location=3) out vec4 D;   // place and how much it shows, speed and warmth, light and size, how far it is from where it belongs
vec3 eddy(vec3 p){ vec3 a=vec3(sin(p.z)+cos(p.y),sin(p.x)+cos(p.z),sin(p.y)+cos(p.x)), q=p.yzx*2.3+a*.7+time*.23; return a+.5*vec3(sin(q.z)+cos(q.y),sin(q.x)+cos(q.z),sin(q.y)+cos(q.x)); }
// The smoothest way from here, at the speed it has, to a standstill \`d\` further on, \`left\` seconds from now: one step along it
void glide(vec3 d, float left){ float s=min(dt/left,1.); vec3 q=V.xyz*left; X.xyz+=d*s*s*(3.-2.*s)+q*s*(1.-s)*(1.-s); V.xyz=(d*6.*s*(1.-s)+q*(1.-s)*(1.-3.*s))/left; }
// Where the dust is before it comes: here and there all over the sky, but most of it along the Milky Way, in as many clouds as there are rivers
vec3 cloud(float star, vec4 a){ float i=star*2.+step(.62,a.z), h=fract(i*.61803+.17), k=fract(i*.38197+.53); vec2 b=sqrt(-2.*log(mix(1e-4,1.,a.x)))*vec2(cos(a.y*6.2832),sin(a.y*6.2832));
  vec3 near=normalize(vec3(0.,0.,-1.)-band*-band.z), side=cross(band,near); float along=(h-.5)*3.2+b.x*.13, off=(k>.8?(k-.9)*9.:(k-.4)*.16)+b.y*.06;
  return EYE+(near*cos(along)+side*sin(along)+band*off)*away*(.87+.43*a.w); }
void main(){ ivec2 id=ivec2(gl_FragCoord.xy); X=texelFetch(at,id,0); V=texelFetch(going,id,0); vec4 r=texelFetch(rest,id,0), w=texelFetch(way,id,0), o=texelFetch(bone,id,0), l=texelFetch(lit,id,0), m=texelFetch(more,id,0), ln=texelFetch(line,id,0);
  float q=w.w, q2=m.w, q3=fract(q*13.7+q2*7.3), nr=float(id.x+id.y*${SIDE}); Grain g=stand(r,w,o,m,ln); vec3 to=g.at; bool loose=g.kind>2.5&&g.kind<3.5, water=g.kind>3.5;
  // Loose dust drifts by and fades, and begins again somewhere else
  float there=1., life=0., turn=0.; if(loose){ float lives=5.5+5.*q2, a=time/lives+q*7.; life=fract(a); turn=floor(a); vec3 wander=eddy(r.xyz*.019+vec3(turn*1.7,0.,time*.05)); to+=(wander*vec3(7.,8.,9.)+vec3(15.,-6.,0.))*(life-.5)*2.*(1.-g.small)*wind; there=sin(life*3.14159); there*=there; }
  if(water){ float a=time/flow.w*(.8+.4*q2)+q*7.; life=fract(a); turn=floor(a); to+=flow.xyz*(life-.5)*(1.-g.small)*wind; there=min(1.,sin(life*3.14159)*1.6); }
  X.xyz=(moved*vec4(X.xyz,1.)).xyz; V.xyz=mat3(moved)*V.xyz;
  if(fresh>.5){ X=vec4(cloud(floor(o.w*255.+.5),fract(sin(vec4(nr+1.)*vec4(.129898,.78233,.37719,.24631))*43758.547)),0.); V=vec4(0.); }
  float left=pace.x+m.x*pace.y+q*.06-clock, spread=pace.w*(.55+.9*(1.-m.y)), fly=pace.z*(.72+.56*q2), warm=V.w*exp(-dt*2.4), show=1.;
  if(gone>0.){   // let go of: it drifts off and goes out
    float a=gone-q*.22; if(a>0.) V.xyz+=(eddy(X.xyz*.016)*150.+vec3(120.,70.,60.))*dt; V.xyz*=exp(-dt*1.4); X.xyz+=V.xyz*dt; show=0.; X.w*=exp(-dt*(a>0.?7.5:0.));
  } else if(left>0.){
    if(left>=fly+spread){ V.xyz*=exp(-dt*1.8); X.xyz+=V.xyz*dt; show=X.w; }   // its turn hasn't come
    else if(left>spread){   // on its way to its star, in a spiral round the eye and never through it
      vec3 a=X.xyz-EYE, b=(g.star.xyz-EYE)*(1.+(q-.5)*.03)+eddy(vec3(nr))*1.6; float in1=left-spread+.07, ra=length(a), rb=length(b); vec3 na=a/ra, nb=b/rb, t=nb-na*dot(na,nb); float s=length(t); vec3 e=s>1e-5?t/s*atan(s,dot(na,nb))*ra:vec3(0.);
      float late=clamp(in1/fly,0.,1.), bend=late*(mod(floor(o.w*255.+.5),2.)<.5?1.15:-1.15); e=e*cos(bend)+cross(na,e)*sin(bend)+na*(rb-ra);
      e+=eddy(X.xyz*.0085+q*.5)*late*vec3(46.,46.,30.); glide(e,in1); vec3 nc=normalize(X.xyz-EYE); V.xyz+=cross(cross(na,nc),V.xyz); warm=max(warm,.75);
    } else {   // from there to its stroke, and the last stretch of its way it runs along that: so the strokes draw themselves
      float run=min(spread*.55,.24), far=(3.+ln.w*64.)*${UNIT}, k=(ln.y-128./255.)*${(.16 / UNIT).toFixed(4)}, x=min(left/run,1.), s=far*x*sqrt(x), speed=1.5*far/run*sqrt(x); vec3 side=cross(g.faces,g.along), v=speed*(g.along-side*k*s), p=to-g.along*s+side*k*s*s*.5;
      if(left>run){ float l=left-run; V.xyz-=v; glide(p-v*l-X.xyz,l); X.xyz+=v*dt; V.xyz+=v; } else { X.xyz=mix(X.xyz,p,1.-exp(-dt*30.)); V.xyz=v; } warm=max(warm,.75);
    }
    there=max(there,.6);
  } else {   // in its place, on a spring that is loose at first. Warm grains are looser
    if(X.z-to.z>1.17*away){ X=vec4(to,0.); V.xyz=vec3(0.); }   // it went through you
    vec2 d=X.xy-g.at.xy; vec3 f=X.xyz-finger.xyz; float k=finger.w*(1.-g.small)*exp(-(dot(f.xy,f.xy)+f.z*f.z*.2)/260.), fast=min(length(push)/260.,1.); warm=max(warm,k*(.35+.65*fast)); warm=max(warm,g.stirred*.8);
    if(k>.004) V.xyz+=dt*k*((normalize(f.xy+1e-4)*(900.+2600.*fast)).xyx*vec3(1.,1.,0.)+push*7.+vec3(-f.y,f.x,0.)*fast*160.);
    float stiff=mix(min(2./max(fract(r.w),.009),200.),loose?5.:9.5,smoothstep(.02,.5,warm)); stiff=mix(8.,stiff,smoothstep(0.,.5,-left));
    if(loose&&turn!=floor((time-dt)/(5.5+5.*q2)+q*7.)||water&&turn!=floor((time-dt)/flow.w*(.8+.4*q2)+q*7.)){ X.xyz=to; V.xyz=vec3(0.); X.w=0.; }
    vec3 e=X.xyz-to, c=V.xyz+stiff*e; float z=exp(-stiff*dt); X.xyz=to+(e+c*dt)*z; V.xyz=(V.xyz-stiff*c*dt)*z;
  }
  X.w=gone>0.?X.w:mix(X.w,min(show,there),1.-exp(-dt*9.)); V.w=warm; D=vec4(X.xyz-to,0.);
  // Its light
  float self=l.a*l.a*4.*(1.+.5*g.turned)*g.whole, placed=smoothstep(.16,-.10,left); vec3 n=g.faces, c=shine(g,l,vec4(m.xyz,floor(o.w*255.+.5)),X.xyz)*mix(.25,1.,placed), hand=lantern(X.xyz,n), toYou=normalize(seer-X.xyz);
  float side=dot(n.xy,KEY.xy), size=1.; c+=hand;
  // Light on engraved metal: it lies across the strokes in bands, and those slide over him as the light sways a little, or as he moves
  vec3 sun=normalize(KEY+.24*vec3(sin(time*.43),cos(time*.31),0.)), H=normalize(sun+toYou); float gleam=dot(g.along,H); gleam=1.-gleam*gleam; gleam*=gleam; gleam*=gleam; gleam*=gleam; if(g.kind<1.5||water) c+=vec3(1.,.95,.88)*gleam*gleam*max(dot(n,sun),0.)*.42*kindled*placed;
  if(g.kind<.5||water){ c*=self*(water?1.35:1.); size=.92+.22*step(.93,q3); }
  else if(g.kind<1.5){ float b=min(1.,dot(c,vec3(.333))); c=(.055+.44*b)*mix(vec3(.98,.94,.89),c/max(b,.04),.5)*self*(.55+.9*q3); }                 // ink: a groove with a hair of light in it
  else if(g.kind<2.5){ c=(c*.22+vec3(1.,.94,.86)*.62*pow(max(0.,side),1.5)*kindled+vec3(.022,.04,.08)*max(0.,-side))*self; }            // the outline, lost in the shadow and found in the light
  else c=(vec3(.21,.23,.28)*kindled*.7+l.rgb*l.rgb*2.2+hand*.5)*self;
  // Each grain is a tiny mirror as well, and turns a little: now and then one flashes
  float a=6.2832*q3+time*(.25+.5*q), b=.55*q2; vec3 tiny=normalize(n+b*vec3(cos(a),sin(a),0.)); float flash=pow(max(dot(tiny,H),0.),160.)*step(g.kind,2.5)*placed;
  vec3 lamp=normalize(finger.xyz+vec3(0.,0.,17.)-X.xyz+1e-3); flash=flash*kindled*g.whole*2.2; c+=vec3(1.,.95,.88)*flash*(.3+self)+hand*pow(max(dot(tiny,normalize(lamp+toYou)),0.),70.)*3.2;
  // On its way it has the colours of the Milky Way, a few bright and many faint. It takes on its star's as it gets there, carries that to its place, and cools
  vec3 star=texelFetch(rig,ivec2(int(floor(o.w*255.+.5)),3),0).rgb; if(placed<1.&&gone<=0.){ float met=smoothstep(.5,.0,left-spread), b=.10+1.1*q2*q2*q2*q2*q2+.22*q; c=mix(c,mix(q3<.68?vec3(1.,.76,.48):vec3(.74,.86,1.12),star*1.5+.10,met*.85)*b*mix(1.,1.9,met),1.-placed); size*=mix(.78+.3*step(.9,q2),1.,placed);
    if(left>0.&&fresh<.5) c=max(c,texelFetch(glow,id,0).rgb*(burst>.5?1.6+16.*pow(q2,12.):1.)*exp(-dt*mix(2.3,.6,q2))); }   // what has just been let go keeps the light it had, and that cools on the way. A few grains fly off as sparks
  float lines=step(g.kind,2.5)*placed; c*=mix(1.,1.38/(1.+1.38*max(c.r,max(c.g,c.b))),lines);   // the brightest strokes stay strokes: they never run together into a white patch
  c+=(vec3(1.,.50,.17)+star*.35)*warm*warm*.62*(.2+self)*placed;
  float way1=4.*g.small*(1.-g.small); c+=vec3(1.,.52,.19)*way1*(.12+.5*self)+c*g.near*1.5;   // embers on the way to your hand
  L=vec4(c*mix(1.,palm.w*palm.w*2.4,g.small*g.small*g.small),size*mix(1.,.86,g.small)); }`;

// Each is drawn as a fine line from where it was a moment ago to where it is: a point when it rests, a needle when it flies
const DRAW = {
    vertexShader: `precision highp float; precision highp int; precision highp sampler2D;
uniform sampler2D at, going, glow; uniform mat4 modelViewMatrix, projectionMatrix; uniform vec2 pixel; uniform float fine, shutter, gain, longest; in vec3 position; out vec2 vAt; flat out float vLong; flat out vec3 vLight;
void main(){ ivec2 id=ivec2(gl_InstanceID&${SIDE - 1},gl_InstanceID/${SIDE}); vec4 x=texelFetch(at,id,0), l=texelFetch(glow,id,0); vec3 c=l.rgb*x.w*gain; gl_Position=vec4(2.,2.,2.,1.); vAt=vec2(0.); vLong=0.; vLight=c;
  if(max(c.r,max(c.g,c.b))<.0016) return; vec3 v=texelFetch(going,id,0).xyz; vec4 a=modelViewMatrix*vec4(x.xyz,1.), b=modelViewMatrix*vec4(x.xyz-v*shutter,1.); if(a.z>-6.) return; if(b.z>-6.) b=mix(a,b,(-6.-a.z)/(b.z-a.z));
  vec4 p=projectionMatrix*a, q=projectionMatrix*b; vec2 s=p.xy/p.w/pixel, d=s-q.xy/q.w/pixel; float far=length(d), r=fine*l.w, w=r*2.6; vec2 dir=far>.05?d/far:vec2(1.,0.); float drawn=min(far,longest);
  vAt=vec2(mix(-drawn-w,w,position.x),position.y*w)/r; vLong=drawn/r; vLight=c/(1.+.42*vLong); gl_Position=vec4((s+(dir*vAt.x+vec2(-dir.y,dir.x)*vAt.y)*r)*pixel*p.w,p.z,p.w); }`,
    fragmentShader: `precision highp float; in vec2 vAt; flat in float vLong; flat in vec3 vLight; out vec4 o;
void main(){ float x=clamp(vAt.x,-vLong,0.), u=vLong>.01?1.+x/vLong:1.; vec2 d=vec2(vAt.x-x,vAt.y); o=vec4(vLight*exp(-.5*dot(d,d))*mix(1.,u*u,min(vLong*.25,1.)),1.); }`,
};
// The body itself, dim and whole. It hides half of the sky behind it, which is what makes him solid
const VEIL = {
    vertexShader: `${BODY} uniform mat4 modelViewMatrix, projectionMatrix; uniform float gone, dots; uniform sampler2D drift; in vec4 rest, way, bone, lit, more; in float guide; out vec4 vLight; out float vSolid; out vec2 vRest;
void main(){ Grain g=stand(rest,way,bone,vec4(more.xyz,.5),vec4(0.)); vec4 l=lit; float self=l.a*l.a*4.*g.whole, come=smoothstep(.1,.75,clock-pace.x-more.x*pace.y)*exp(-gone*9.);
  if(guide>=0.&&come>0.) g.at+=texelFetch(drift,ivec2(int(guide)%${SIDE},int(guide)/${SIDE}),0).xyz;   // where its grains are, but only once they are here: before that they are all over the sky, and it would be too, thousands of times over
  vec3 c=(shine(g,l,vec4(more.xyz,floor(bone.w*255.+.5)),g.at)+lantern(g.at,g.faces))*self*.10; vLight=vec4(c,.62*more.w)*come*more.w*(1.-truth)*mix(1.,.6,g.small); vLight.a=.62*more.w*come*(1.-truth); float whole=(1.-smoothstep(.0,.25,g.small*(1.-g.small)))*(1.-g.loose)*(1.-g.torn); vLight*=whole;
  gl_Position=projectionMatrix*modelViewMatrix*vec4(g.at,1.); vec4 back=projectionMatrix*modelViewMatrix*vec4(g.at-normalize(seer-g.at)*mix(4.5,.6,g.small),1.); gl_Position.z=back.z/back.w*gl_Position.w; vSolid=more.w*come*(1.-truth)*whole; vRest=rest.xy*pitch*dots/${GAP * UNIT}*mix(1.,palm.w,g.small); }`,
    // What is behind him is hidden, his own far arm too, but only once he stands there. Where a claw opens or a wing lifts the net is drawn out: there it is gone
    // At the rim of a sliver these are worked out for the middle of a pixel, which may lie well outside it, so they are kept within what they can be
    fragmentShader: 'precision highp float; in vec4 vLight; in float vSolid; in vec2 vRest; out vec4 o; void main(){ vec2 a=clamp(dFdx(vRest),-99.,99.), b=clamp(dFdy(vRest),-99.,99.); float A=dot(a,a), B=dot(b,b), C=dot(a,b), whole=smoothstep(.1,.35,.5*(A+B-sqrt(max(0.,(A-B)*(A-B)+4.*C*C)))); o=clamp(vLight,vec4(0.),vec4(4.,4.,4.,1.))*whole; gl_FragDepth=clamp(vSolid,0.,1.)*whole>.55?gl_FragCoord.z:1.; }',
};

const raw = m => new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, transparent: true, depthTest: false, depthWrite: false, ...m });
export const frame = new THREE.Group(); frame.matrixAutoUpdate = false;   // the figure's own frame, in the scene
const nothing = table(new Uint8Array(4), 1, 1), pages = { rest: { value: nothing }, way: { value: nothing }, bone: { value: nothing }, lit: { value: nothing }, more: { value: nothing }, line: { value: nothing } };
const states = ready ? [0, 1].map(() => { const t = new THREE.WebGLMultipleRenderTargets(SIDE, SIDE, 4, { type: THREE.FloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: false }); t.texture[1].type = t.texture[2].type = t.texture[3].type = THREE.HalfFloatType; return t; }) : [];
export const still = { dt: { value: 0 }, gone: { value: 0 }, fresh: { value: 1 }, burst: { value: 0 }, moved: { value: new THREE.Matrix4() }, band: { value: new THREE.Vector3(0, 1, 0) } };   // band: the pole of the Milky Way
const mover = new FullScreenQuad(raw({ uniforms: { ...look, ...pages, ...still, at: { value: null }, going: { value: null }, glow: { value: null } }, blending: THREE.NoBlending, vertexShader: 'in vec3 position; void main(){ gl_Position=vec4(position.xy,0.,1.); }', fragmentShader: MOVE }));
export const lens = { pixel: { value: new THREE.Vector2() }, fine: { value: .66 }, shutter: { value: 1 / 50 }, gain: { value: 1 }, longest: { value: 46 }, dots: { value: 1 } };   // fine: how thick a grain is, in points of the page. longest: a needle. dots: of the screen, in a point

const quad = new THREE.InstancedBufferGeometry(); quad.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, -1, 0, 1, -1, 0, 1, 1, 0, 0, 1, 0]), 3)); quad.setIndex([0, 1, 2, 0, 2, 3]); quad.instanceCount = GRAINS;
const dots = new THREE.Mesh(quad, raw({ ...DRAW, uniforms: { ...lens, at: { value: null }, going: { value: null }, glow: { value: null } }, blending: THREE.AdditiveBlending, depthTest: true }));
const veiled = { ...VEIL, uniforms: { ...look, gone: still.gone, dots: lens.dots, drift: { value: null } }, depthTest: true, depthWrite: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor };
const veil = new THREE.Mesh(new THREE.BufferGeometry(), raw(veiled)), cover = new THREE.Mesh(veil.geometry, raw({ ...veiled, colorWrite: false }));   // cover: first how far off it is, so that a wing behind doesn't show through the one in front
veil.renderOrder = 1; dots.renderOrder = 3; for (const m of [cover, veil, dots]) { m.frustumCulled = false; m.visible = false; frame.add(m); }

// Sends what dust.js made to the graphics card, a piece at a time
export async function pack({ rest, way, bone, lit, more, line, net }, rested) {
    const set = { rest: table(rest, SIDE, SIDE, THREE.FloatType), way: table(way, SIDE, SIDE), bone: table(bone, SIDE, SIDE), lit: table(lit, SIDE, SIDE), more: table(more, SIDE, SIDE), line: table(line, SIDE, SIDE) };
    for (const t of Object.values(set)) { renderer.initTexture(t); await rested(); }
    const g = set.net = new THREE.BufferGeometry(); g.setIndex(new THREE.BufferAttribute(net.faces, 1)); g.setAttribute('rest', new THREE.BufferAttribute(net.rest, 4)); g.setAttribute('guide', new THREE.BufferAttribute(net.guide, 1));
    for (const name of ['way', 'bone', 'lit', 'more']) g.setAttribute(name, new THREE.BufferAttribute(net[name], 4, true));
    return set;
}
// Puts another figure's dust in place of this one's: the grains stay where they are, and set off for their new places. Nothing: there is no figure any more
export function dress(set) { for (const k in pages) pages[k].value = set ? set[k] : nothing; if (set) veil.geometry = cover.geometry = set.net; dots.visible = veil.visible = cover.visible = !!set; }

// Some say they can and then draw nothing. Ask while nothing is waiting to be drawn, or everything has to wait for the answer
export function check() { const gl = renderer.getContext(), was = renderer.getRenderTarget(); renderer.setRenderTarget(states[0]); if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) ready = false; renderer.setRenderTarget(was); }

let now = 0;
export function step(dt) {
    rigTable.needsUpdate = true; const n = Math.max(1, Math.ceil(dt / STEP - .01)), u = mover.material.uniforms, was = renderer.getRenderTarget(), auto = renderer.autoClear, end = { time: look.time.value, clock: look.clock.value, gone: still.gone.value }; renderer.autoClear = false;
    for (let i = 1; i <= n; i++) {
        const back = (n - i) * dt / n; look.time.value = end.time - back; look.clock.value = end.clock - back; still.gone.value = end.gone && Math.max(1e-3, end.gone - back); still.dt.value = dt / n;
        const from = states[now], to = states[now ^= 1]; u.at.value = from.texture[0]; u.going.value = from.texture[1]; u.glow.value = from.texture[2]; renderer.setRenderTarget(to); mover.render(renderer);
        still.fresh.value = still.burst.value = 0; still.moved.value.identity();
    }
    renderer.setRenderTarget(was); renderer.autoClear = auto; const d = dots.material.uniforms, t = states[now].texture; d.at.value = t[0]; d.going.value = t[1]; d.glow.value = t[2]; veiled.uniforms.drift.value = t[3];
}
export const materials = [dots.material, veil.material, cover.material], sum = mover.material;   // sum: what works out the next step, for building it beforehand
if (reducedMotion) { look.wind.value = 0; lens.shutter.value = 0; }
