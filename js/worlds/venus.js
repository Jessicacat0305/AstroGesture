// venus.js — a pearl from outside, a furnace inside. Her clouds race round in days while the ground hardly turns, and on the
// night side the heat of that ground shines through them. Your finger parts the clouds, and there it lies.
//
// The mesh turns with the clouds, so a hole you make travels with them and the ground slides by underneath.

import * as THREE from 'three';
import { loadColor, clamp, damp, reducedMotion } from '../helpers.js';
import { touching } from './kit.js';

const HOLES = 32, KEEP = 19, STEP = .085, STAYS = 4.2;            // how many marks can stand open at once, how many before the oldest hurry to close, how far apart (in radii), and the seconds until one starts to roll shut
const NARROW = .088, WIDE = .235, SLOW = .16;                      // how wide a hole is under a moving finger and under one that rests, and how slow counts as resting, in radii a second
const { smoothstep } = THREE.MathUtils, move = new THREE.Vector3(), side = new THREE.Vector3();

// The clouds as made by hand from her winds: red is the cloud tops in ultraviolet, green is where heat gets out from below, blue is the high haze
const clouds = loadColor('./textures/venus_clouds.webp', true); clouds.colorSpace = THREE.NoColorSpace;

// The air past the edge: the haze on the cloud tops, and a thin line of more haze standing off above it. It scatters light far round into the night: her horns
const SHELL = `uniform float size, awake, molten; uniform vec3 center; varying vec3 vWP;
void main(){ vec3 o=cameraPosition-center, d=normalize(vWP-cameraPosition), q=o-d*dot(o,d); float r=length(q)/size, h=max(r-1.,0.); vec3 up=q/max(length(q),1e-5), L=normalize(-(center+q));
  float s=dot(up,L), on=smoothstep(-.62,.35,s), low=exp(-h/.0052), off=(h-.0215)/.0034, line=exp(-off*off), fwd=max(dot(-L,-d),0.); fwd*=fwd; fwd*=fwd;
  vec3 c=vec3(1.,.80,.52)*low*on*on*1.15+vec3(1.,.84,.60)*(line*.065+exp(-h/.012)*.20)*on;
  gl_FragColor=vec4(c*(1.+2.*fwd)*(1.+.5*awake)*(1.-molten),1.); }`;

export default {
    air: { tint: [.50, .74, 1], thick: .13, high: .011, glow: [1.15, 1, .76] },
    uniforms: { map: { value: loadColor('./textures/venus_atmosphere.webp', true, true) }, clouds: { value: clouds }, ground: { value: loadColor('./textures/venus.webp', true) } },
    fragment: `uniform sampler2D clouds, ground; uniform vec4 holeAt[${HOLES}], bolt; uniform float holeWide[${HOLES}]; uniform int holes;   // holeAt: where, and how far open. bolt: where lightning strikes, and how bright
const float DEEP=.062;   // from the cloud tops to the ground, as a share of the radius. Really it is a hundredth
vec2 gx, gy, fx, fy; vec3 bent;   // how fast the picture passes from pixel to pixel, for the clouds and for the ground; how far your finger has dragged the cloud here
vec3 unit(vec3 v){ return v/max(length(v),1e-6); }   // normalize, but safe when there is nothing to go by: one broken pixel would spread through the glow and black out the picture
vec3 turned(vec3 p, float a){ float c=cos(a), s=sin(a); return vec3(p.x*c+p.z*s,p.y,p.z*c-p.x*s); }
vec3 sky(vec3 p){ return textureGrad(clouds,uvOf(p),gx,gy).rgb; }
void pace(vec3 p, out vec2 x, out vec2 y){ vec3 dx=dFdx(p), dy=dFdy(p); float w=max(p.x*p.x+p.z*p.z,1e-4), k=-.15915494/w, l=.31830989/sqrt(w); x=vec2((p.x*dx.z-p.z*dx.x)*k,dx.y*l); y=vec2((p.x*dy.z-p.z*dy.x)*k,dy.y*l); }
float ahead(float w){ return 1.55*(1./max(w,.3)-1.); }   // the winds get round sooner further from the equator. w is how far from the axis
// The cloud tops, drawn out by those winds: two overlapping pictures, so it can go on for ever
float deck(vec3 p){ float a=fract(time*.021), b=fract(time*.021+.5), k=ahead(length(p.xz))*.42; return mix(sky(turned(p,-k*(a-.5))).r,sky(turned(p,-k*(b-.5))).r,abs(a*2.-1.)); }

// How open the clouds are here: above 0 in a hole, more towards its middle
float parted(vec3 q){ float s=1e-5; for(int i=0;i<${HOLES};i++){ if(i>=holes) break; vec3 o=q-holeAt[i].xyz; s+=holeAt[i].w*exp(-dot(o,o)/(holeWide[i]*holeWide[i])); } return log(s)+1.25; }
// How far down the clouds reach there, 0 to 1. Ragged, and it rolls
float ragged(vec3 q, float r){ vec3 u=q+bent*.3; float f=parted(q); return f+((vn(u*13.+vec3(0.,time*.10,r*26.))-.5)*1.1+(vn(u*31.-vec3(time*.13,0.,r*50.))-.5)*.5)*smoothstep(-1.,-.1,f); }
float down(vec3 q, float r){ return smoothstep(0.,1.05,ragged(q,r)); }
float fold(vec3 q, float r){ return smoothstep(0.,1.05,ragged(q,r)+(vn((q+bent*.3)*72.+vec3(0.,r*110.,time*.12))-.5)*.20*near); }   // with the small folds you only see in its shading

// The ground: radar's picture of it. Rough places are bright, so the ridges, rings and volcanoes are; the snow on the highest tops is metal
vec3 floorAt(vec3 q, vec3 l, float day, float night){ vec3 g=turned(q,time*.0435); vec2 uv=uvOf(g); vec3 e=unit(l-q*dot(l,q));
  float a=grey(textureGrad(ground,uv,fx*1.6,fy*1.6).rgb), up=grey(textureGrad(ground,uvOf(turned(q+e*.008,time*.0435)),fx*1.6,fy*1.6).rgb), wide=grey(textureGrad(ground,uv,fx*22.,fy*22.).rgb);
  float n=vn(g*46.), fine=vn(g*140.), rough=smoothstep(.02,.19,a-wide+(fine-.5)*.05);
  vec3 rock=mix(vec3(.10,.034,.010),vec3(.95,.44,.14),smoothstep(.05,.62,a))*(.75+.5*fine); float lit=clamp(1.+(a-up)*5.5,.25,2.);
  rock=mix(rock,vec3(.80,.76,.72),smoothstep(.50,.80,wide));
  float hot=rough*smoothstep(.42,.72,vn(g*6.+3.)+.25*(n-.5)), beat=.75+.25*sin(time*.9+n*9.);
  return rock*lit*(vec3(1.,.50,.19)*day*.52+vec3(.55,.10,.015)*.35)+(vec3(1.7,.27,.018)*pow(max(smoothstep(.06,.62,a),1e-4),1.6)*night+vec3(3.6,.72,.07)*hot*(1.+.6*night))*beat; }

vec3 world(vec3 p, vec3 N, vec3 L, vec3 V){
  vec3 l=transpose(globe)*L, v=transpose(globe)*V, s=stir(p); bent=s-p;
  pace(s,gx,gy); pace(p,fx,fy); float w=max(s.x*s.x+s.z*s.z,1e-4);
  float d=dot(N,L), face=max(dot(N,V),0.); vec3 along=unit(l-p*d);

  // The cloud tops, and what stands up in them: it is brighter where it faces the Sun and shaded where something taller is in the way
  float px=length(fwidth(s)), tex=deck(s), h1=deck(s+along*.0045), h2=deck(s+along*.016), fine=0.;
  if(near>0.){ vec3 u=turned(s,-ahead(sqrt(w))*2.6); float f1=1.-smoothstep(.25,.6,px*150.), f2=1.-smoothstep(.25,.6,px*330.);
    if(f1>0.) fine=((vn(u*95.)-.5)*.6+(vn(u*150.)-.5)*.5)*f1; if(f2>0.) fine+=(vn(u*330.)-.5)*.35*f2; fine*=near; }
  // Where the Sun stands overhead the clouds boil up in cells
  float noon=smoothstep(.55,.95,d)*near, cell=0.; if(noon>0.){ float n=abs(vn(s*21.+vec3(0.,time*.05,0.))*2.-1.)+.5*abs(vn(s*44.-time*.04)*2.-1.); cell=(n-.62)*noon; }
  float hz=sky(turned(s,time*.011)).b, hs=sky(turned(s+along*.022/(.35+max(d,0.)),time*.011)).b;   // the high haze, and the haze its shadow falls from
  float t=clamp((tex-.5)*1.28+.50+fine*.10+cell*.14,0.,1.);
  vec3 tone=mix(vec3(.16,.050,.008),vec3(.76,.40,.115),smoothstep(-.30,.50,t)); tone=mix(tone,vec3(.93,.66,.33),smoothstep(.32,.72,t)); tone=mix(tone,vec3(1.,.90,.71),smoothstep(.60,1.,t));
  float relief=(tex-h1)*1.5+(tex-h2)*.75+fine*.05+cell*.10, dd=d+relief*(.20+.34*(1.-smoothstep(0.,.5,d))), day=pow(clamp((dd+.05)/1.05,1e-5,1.),.82);
  float veil=smoothstep(.52,.95,hz); albedo=tone*(.03+.97*smoothstep(-.12,.35,d));
  vec3 sun=sunlight(max(dd,d*.6))*mix(vec3(1.,.50,.22),vec3(1.),smoothstep(-.02,.42,dd)), c=tone*sun*day*(1.-.26*smoothstep(.5,.95,hs))*1.62; c=mix(c,vec3(1.,.74,.38)*sun*pow(max(d+.07,1e-5)/1.07,.7)*1.5,veil*.24);

  // The night side: heat from the ground, and the clouds black against it. From far away it is only a dull red breath
  float dark=1.-smoothstep(-.26,.03,d); vec3 ember=vec3(0.);
  if(dark>0.){ float g=sky(turned(s,time*-.008)).g; g=clamp(g+fine*.25,0.,1.); float out_=g*g*(3.-2.*g)*(.35+.65*sqrt(face));
    ember=mix(vec3(.058,.0080,.0022)*(.8+.4*out_)*(.45+.55*face)*(1.-smoothstep(-.45,.05,d)),(vec3(.85,.085,.008)*out_*.55+vec3(1.5,.42,.05)*out_*out_*out_*.75)*dark,near); c+=ember; }

  // Your finger has parted the clouds
  float clear=1.;
  if(holes>0&&visited>0.){ float f=parted(p);
    if(f>-1.6){
      // Down along the line of sight until it meets cloud, or the ground
      vec3 q=p; float r=1., deep=0., at=0., miss=1.; bool wall=false; float go=min(DEEP/max(face,.22),.2)/11.;
      deep=down(p,1.);
      if(deep>.004){ float gap=0., old=0.;
        for(int i=1;i<=13;i++){ vec3 o=p-v*go*float(i); r=length(o); q=o/r; float low=(1.-r)/DEEP; if(low>=1.) { at=1.; break; } float rag=ragged(q,r); gap=low-smoothstep(0.,1.05,rag); if(gap>0.){ wall=true; float m=gap/(gap+old+1e-4); o+=v*go*m; r=length(o); q=o/r; at=(1.-r)/DEEP; break; } miss=min(miss,rag-low*.9); old=-gap; at=low; }
        if(!wall&&at<1.) at=1.;
      } else wall=true;
      float sunny=smoothstep(-.10,.5,d), night=1.-smoothstep(-.25,.15,d); float mist=vn((q+bent)*9.+time*.12)*.6+vn((q+bent)*21.-time*.10)*.4; vec3 murk=mix(vec3(1.,.36,.07),vec3(1.,.17,.012),night)*(sunny*.19+.03+night*.10)*(.6+.8*mist);
      if(wall){
        // The walls: thick, soft and white where the Sun gets in, amber and lit from below further down
        vec3 e=along, n2=cross(q,e); float r0=1.-at*DEEP, h=fold(q,r0), a=(fold(q+e*.005,r0)-h)/.005*DEEP, b=(fold(q+n2*.005,r0)-h)/.005*DEEP; vec3 n=unit(q+e*a+n2*b);
        float shade=0.; for(int i=1;i<=3;i++){ float t2=.014*float(i); vec3 o=q*r0+l*t2; float ro=length(o); shade+=max((1.-down(o/ro,ro)*DEEP-ro)/DEEP,0.); }
        float hit=clamp(dot(n,l)*.8+.2,0.,1.)*exp(-shade*1.6)*smoothstep(-.02,.24,d), sink=1.-exp(-at*2.2);
        vec3 cream=mix(tone,vec3(1.,.90,.73),.55)*mix(vec3(1.),vec3(.95,.55,.24),sink), lit=cream*(sun*hit*1.5+mix(vec3(1.,.50,.20),vec3(1.,.20,.02),night)*sunny*.15*(1.-sink*.5));
        lit+=vec3(1.5,.27,.02)*(at*at*.60+.07*at)*(.30+.90*night)+ember*exp(-at*3.);
        clear=1.-.7*at; c=mix(c,mix(lit,murk,smoothstep(.45,.98,at)*.96),smoothstep(0.,.10,deep)); albedo=mix(albedo,vec3(.05,.02,.01),at);
      } else {
        vec3 g=floorAt(q,l,sunny,night); float edge=1.-smoothstep(1.05,2.1,ragged(q,1.-DEEP));
        c=mix(g,murk,mix((.10+.40*mist*mist)*(1.-.6*night),.96,edge)); c=mix(c,mix(tone*sun*.6,murk,.5+.5*night),(1.-smoothstep(.12,.30,miss))*(1.-edge)*.7);
        albedo=vec3(.05,.02,.01); clear=.3;
      }
      // Light from below spills onto the clouds round the hole
      c+=vec3(1.3,.30,.035)*exp(min(f,0.)*2.2)*smoothstep(-1.6,-.9,f)*(1.-smoothstep(-.2,.3,f))*(.03+.60*night)*near;
      if(bolt.w>0.){ vec3 o=q-bolt.xyz; float o2=dot(o,o), jag=(vn(q*38.+bolt.xyz*90.)-.5)*.9+(vn(q*96.+bolt.xyz*50.)-.5)*.5, x=abs(f-.10+jag), th=max(px*16.,.012);
        c+=vec3(.78,.84,1.)*bolt.w*(exp(-o2/.009)*.26*(1.-.5*at)+exp(-o2/.0085)*(1.-smoothstep(th*.6,th*1.8,x))*5.); }
    }
  }

  // The air, and its light creeping round into the night
  float path=1./(face+1./slant()); vec3 hzy=haze(path*path*.09+path*.14)*clear; float round_=smoothstep(-.42,.30,d);
  return c*(1.-hzy*.5)+hzy*mix(vec3(1.05,.42,.13),vec3(1.05,.84,.56),smoothstep(-.1,.4,d))*round_*round_*(.55+.55*phase(L,V))*(1.+.6*awake); }`,

    build(w) {
        Object.assign(w.uniforms, { holeAt: { value: Array.from({ length: HOLES }, () => new THREE.Vector4(0, 0, 1, 0)) }, holeWide: { value: new Float32Array(HOLES).fill(.1) }, holes: { value: 0 }, bolt: { value: new THREE.Vector4(0, 0, 1, 0) } });
        w.halo.material.fragmentShader = SHELL;
        w.trail = []; w.tip = { at: new THREE.Vector3(0, 0, 1), was: new THREE.Vector3(), going: new THREE.Vector3(), open: 0, wide: NARROW, resting: 0 }; w.storm = { wait: .3, age: 9, turn: 0 };
    },

    // The hole under your finger, and the ones it has left behind
    update(w, dt) {
        const { trail, tip, uniforms: u } = w, { finger, touch } = touching, on = w.visited > .05 && touch.value > .04;
        if (on) {
            if (!tip.on) { tip.at.copy(finger.value); tip.was.copy(finger.value); tip.going.set(0, 0, 0); tip.open = 0; tip.wide = NARROW; tip.resting = 0; }
            // Where it is going, smoothed: a hand held still in the air always trembles
            tip.going.lerp(move.subVectors(finger.value, tip.at).divideScalar(Math.max(dt, 1e-3)), 1 - Math.exp(-5 * dt)); tip.at.copy(finger.value);
            tip.resting = tip.going.length() < SLOW ? tip.resting + dt : Math.max(0, Math.min(tip.resting, .5) - dt * 3);
            tip.open = damp(tip.open, 1, 9, dt); tip.wide = damp(tip.wide, tip.resting > .3 ? WIDE : NARROW, tip.resting > .3 ? .55 : 2.2, dt);
            // A fast finger goes a long way between two frames, so several marks may be due
            for (let gap = tip.was.distanceTo(tip.at), n = 0; gap > STEP && n < 6; n++, gap -= STEP) { move.copy(tip.at).sub(tip.was).multiplyScalar(STEP / gap); leave(trail, tip.was, tip.wide, tip.open); tip.was.add(move).normalize(); }
        } else if (tip.on) leave(trail, tip.at, tip.wide, tip.open);
        tip.on = on;
        let n = 0; const put = (at, open, wide) => { if (n < HOLES) { u.holeAt.value[n].set(at.x, at.y, at.z, open); u.holeWide.value[n++] = wide; } };
        if (on) put(tip.at, tip.open, tip.wide);
        for (let i = trail.length - 1; i >= 0; i--) {
            const m = trail[i]; m.age += dt * (1 + 2.5 * Math.max(0, trail.length - i - KEEP)); m.open = damp(m.open, 1, 9, dt);
            const left = Math.exp(-((m.age / STAYS) ** 2)); if (left < .008 || w.visited < .01) { trail.splice(i, 1); continue; }
            put(m.at, m.open * left, m.wide);
        }
        u.holes.value = n; strike(w, dt, on);
    },
};

function leave(trail, at, wide, open) { if (trail.length >= HOLES - 1) trail.shift(); trail.push({ at: at.clone(), wide, open, age: 0 }); }

// Lightning walks round the rim of a hole you hold open: two or three flickers in one place, then on to the next
function strike(w, dt, on) {
    const { storm, tip, uniforms: { bolt } } = w; storm.age += dt; storm.wait -= dt;
    if (on && tip.resting > 1.1 && storm.wait < 0 && !reducedMotion) {
        storm.turn += .7 + Math.random() * 1.1; storm.age = 0; storm.wait = .55 + Math.random() * .9;
        side.set(tip.at.z, 0, -tip.at.x).normalize(); move.crossVectors(tip.at, side); const r = tip.wide * 1.08;
        side.multiplyScalar(Math.cos(storm.turn) * r).addScaledVector(move, Math.sin(storm.turn) * r).add(tip.at).normalize(); bolt.value.set(side.x, side.y, side.z, 0);
    }
    const a = storm.age; bolt.value.w = a < .5 ? clamp(Math.exp(-a * 11) + .7 * Math.exp(-(((a - .15) / .035) ** 2))) * (1 - smoothstep(a, .3, .5)) : 0;
}
