// mars.js — a cold desert under thin, dusty air: true heights in low sunlight, ice cloud on the volcanoes, and dust that billows up where you touch it.

import * as THREE from 'three';
import { loadColor } from '../helpers.js';
import { ground, loadNumbers, potato, RUBBLE } from './rock.js';
import { moons, moonShade, touching, turnMoons } from './kit.js';

const KM = 1 / 3389.5, GROUND = { steep: .3, low: -8.2 * KM, high: 21.2 * KM, tall: 7, wide: 2048 };
const PUFFS = 20, CROWD = 13, STEP = .10, LIFE = 10;   // clouds of dust: how many at once, past how many the oldest settle sooner, how far your finger moves between them (in radii), and how many seconds one lasts

// Phobos and Deimos: captured-looking lumps, as dark as coal
const lump = (...tone) => ({
    uniforms: { tone: { value: new THREE.Vector3(...tone) } },
    fragment: `${RUBBLE} uniform vec3 tone;
vec3 world(vec3 p, vec3 N, vec3 L, vec3 V){ vec4 a=pits(p,2.6,.9), b=pits(p,6.,.8); albedo=tone*(.8+.4*vn(p*4.)+.25*b.w);
  vec3 n=normalize(N-globe*(a.xyz*.9+b.xyz*.6)); return albedo*max(dot(n,L),0.)*smoothstep(-.02,.1,dot(N,L))*1.25; }`,
});

export default {
    air: { tint: [1, .84, .70], thick: .020, high: .0042, glow: [1, .84, .72] },
    uniforms: { map: { value: loadColor('./textures/mars.webp', true, true) }, colour: { value: loadColor('./textures/mars_colour.webp', true) }, slopes: { value: loadNumbers('./textures/mars_slopes.webp') }, heights: { value: loadNumbers('./textures/mars_height.webp') } },
    fragment: `uniform sampler2D colour; uniform vec4 puffAt[${PUFFS}]; uniform vec2 puffHow[${PUFFS}]; uniform float dusty;
${ground(GROUND)}
${moonShade(2)}
const vec3 PEAKS[5]=vec3[5](vec3(-.656,.320,.684),vec3(-.245,.206,.947),vec3(-.391,.026,.920),vec3(-.508,-.146,.849),vec3(-.762,.423,-.491));   // Olympus, Ascraeus, Pavonis, Arsia, Elysium

// The storm's arms, wound up as far as it has turned, round a clear eye
float arms(vec3 o, float r){ vec3 a=wakeAt[0].xyz, x=normalize(cross(a,vec3(.31,.90,.17))+1e-5), y=cross(a,x); float far=length(o)/r, w=wakeAt[0].w;
  return mix(1.,(.62+.55*cos(2.*atan(dot(o,y),dot(o,x)+1e-6)-sign(w)*far*5.2-w*1.6))*smoothstep(.03,.16,far),smoothstep(1.6,4.5,abs(w))*smoothstep(1.9,.7,far)); }
// --- Dust. How much hangs here, and in xyz which way it thickens
vec4 dustAt(vec3 p){ vec4 s=vec4(0.); if(dusty<=0.) return s;
  for(int i=0;i<${PUFFS};i++){ float a=puffHow[i].y; if(a<=0.) continue; vec3 o=p-puffAt[i].xyz; float k=1./(puffHow[i].x*puffHow[i].x), m=a*exp(-dot(o,o)*k); s+=vec4(-2.*k*o*m,m); }
  vec3 o=p-wakeAt[0].xyz; float r=wakeHow[0].x, a=wakeHow[0].y*visited*smoothstep(0.,1.6,abs(wakeAt[0].w)), k=.55/(r*r), m=1.5*a*exp(-dot(o,o)*k); s+=vec4(-2.*k*o*m,m)*arms(o,r); float e=exp(-s.w*1.3); return vec4(s.xyz*e*1.3,1.-e); }
// The storm turns its dust round with it
vec3 wound(vec3 p){ vec3 a=wakeAt[0].xyz, o=p-a; float r=wakeHow[0].x, w=wakeAt[0].w; w=w/(1.+abs(w)*.28)*visited*exp(-dot(o,o)/(r*r)*.8); if(abs(w)<.003) return p; float c=cos(w), s=sin(w); return p*c+cross(a,p)*s+a*dot(a,p)*(1.-c); }
// Heads like a cauliflower: round domes that melt together where they meet. xyz: which way they rise; w: how high
vec4 domes(vec3 x){ vec3 i=floor(x-.5); vec4 s=vec4(0.,0.,0.,1e-4); for(int k=0;k<8;k++){ vec3 c=i+vec3(k&1,(k>>1)&1,k>>2), a=any3(c+3.), o=x-c-.5-(a-.5)*.7; float r=.46+.36*a.y, m=1.-dot(o,o)/(r*r); if(m<-.8) continue; m=exp(m*5.); s+=vec4(-2.*o/(r*r)*m,m); } return vec4(s.xyz/s.w,clamp(log(max(s.w,1e-4))*.2,0.,1.)); }

vec3 world(vec3 p, vec3 N, vec3 L, vec3 V){
  float d=dot(N,L), px=length(fwidth(p)), h=highAt(p,0.); vec3 l=transpose(globe)*L, sun=sunlight(d)*moonShadow(L);
  albedo=mapAt(colour,p).rgb;
  vec3 up=climb(p)*mix(.6,1.,near); float steep=length(up);
  // Closer than the maps go: broken ground, ripples of sand and small craters
  float a=fine(190.,px), b=fine(420.,px), c1=fine(900.,px);
  if(near>.5&&a>0.){ vec4 r1=rough(p*190.), r2=b>0.?rough(p*420.+5.):vec4(0.,0.,0.,.5), r3=c1>0.?rough(p*900.+9.):vec4(0.,0.,0.,.5), k=pits(p,75.,.30);
    vec3 s=r1.xyz*a*.5+r2.xyz*b*.42+r3.xyz*c1*.36; s-=p*dot(s,p); up+=s*(.10+.55*min(steep,1.))+k.xyz*a*.55;
    albedo*=1.+((r1.w-.5)*a*.16+(r2.w-.5)*b*.16+(r3.w-.5)*c1*.14); }
  vec3 n=normalize(N-globe*up); float lit=max(dot(n,L),0.), seen=sunSeen(p,l,d,h);

  // Dust hangs above the ground, so look for it a little higher up the line of sight
  vec3 v=transpose(globe)*V, q=normalize(p+(v-p*dot(v,p))*.03/max(dot(v,p),.35)), lay=normalize(l-p*dot(l,p)+1e-5); vec4 dust=dustAt(q); float cover=0., tops=0., side=0., crease=1.;
  if(dust.w>.004){ vec3 w=wound(q); w+=(vec3(vn(w*7.),vn(w*7.+5.),vn(w*7.+11.))-.5)*.10+(vec3(vn(w*22.),vn(w*22.+5.),vn(w*22.+11.))-.5)*.030+vec3(0.,time*.0035,0.); vec4 a1=domes(w*7.), a2=domes(w*17.+7.), a3=fine(44.,px)>0.?domes(w*44.+3.):vec4(0.,0.,0.,.5);
    float x=a1.w*.46+a2.w*.32+a3.w*.22; tops=dust.w*.80+(x-.42)*.75*smoothstep(0.,.45,dust.w); vec3 rise=dust.xyz*.055+dust.w*(a1.xyz*.20+a2.xyz*.15+a3.xyz*.10);
    cover=max(smoothstep(.14,.46,tops),smoothstep(0.,.7,dust.w)*.55); side=-dot(rise-q*dot(rise,q),lay); crease=smoothstep(.05,.70,x); }
  float under_=dusty>0.?smoothstep(.12,.75,dustAt(normalize(p+lay*.035)).w):0.;   // and its shade falls on the ground beside it

  float day=lit*seen*(1.-.6*under_); vec3 sky=vec3(1.,.72,.52)*smoothstep(-.12,.5,d)*.065;
  vec3 c=albedo*(sun*day*1.7+sky+vec3(.0045,.005,.007));

  // Mist lies in the canyons and craters until the Sun is well up
  float low=clamp((highAt(p,5.)-h)*34.,0.,1.), morning=smoothstep(-.06,.10,d)*smoothstep(.62,.12,d);
  c=mix(c,vec3(.80,.70,.64)*(sun*smoothstep(-.05,.4,d)*.95+.01),low*low*morning*.34*near);
  // Water ice: a cap of cloud on each great volcano, combed out downwind, and a thin hood round the north
  float ice=0.; for(int i=0;i<5;i++){ if(dot(p,PEAKS[i])<.8) continue; vec3 o=p-PEAKS[i]; float e=dot(o,normalize(vec3(PEAKS[i].z,0.,-PEAKS[i].x))), y=o.y, z=e+.07; ice+=exp(-(z*z*(e<-.07?46.:190.)+y*y*190.)); }
  ice+=.55*smoothstep(.72,.93,p.y);
  if(ice>.02){ vec3 w=p*vec3(9.,26.,9.)+vec3(time*.03,0.,time*.02); float f=vn(w)*.44+vn(w*2.3+4.)*.28+vn(w*vec3(4.,7.,4.)+1.)*.18+vn(w*vec3(9.,17.,9.)+2.)*.10; ice=smoothstep(.44,1.24,ice*.42+f*.97)*smoothstep(.02,.45,ice);
    c=mix(c,vec3(.97,.96,.95)*(sun*smoothstep(-.08,.7,d)*1.45+.004),ice*.74); }

  if(cover>0.){ vec3 ochre=mix(vec3(.33,.080,.022),vec3(.66,.205,.070),smoothstep(.10,.95,tops)); float across=sqrt(max(1.-d*d,0.)), face=max(d+side*across*1.1,0.);
    vec3 t=ochre*mix(.42,1.,crease)*(sun*(face*1.38+smoothstep(-.12,.5,d)*.20)+sky+vec3(1.,.55,.30)*.016);
    // Dry dust rubs itself electric: now and then the dark heart of the storm flickers
    float beat=floor(time*3.1), when=fract(time*3.1); vec3 z=any3(vec3(beat,3.,7.)); vec3 o=q-normalize(wakeAt[0].xyz+(z-.5)*wakeHow[0].x*.9); float heart=wakeHow[0].y*smoothstep(3.,5.,abs(wakeAt[0].w))*visited;
    t*=1.-.45*heart*exp(-dot(q-wakeAt[0].xyz,q-wakeAt[0].xyz)/(wakeHow[0].x*wakeHow[0].x*.12)); if(z.x>.55) t+=vec3(.85,.80,1.)*heart*(exp(-dot(o,o)*260.)*.45+exp(-dot(o,o)*1300.)*.8)*exp(-when*6.)*crease*crease*crease*1.9;   // it lights the billows from inside
    c=mix(c,t,cover); albedo=mix(albedo,ochre,cover); }

  // The air: a fine pale line along the edge, and the blue that gathers round a Martian sunset
  float path=1./(max(dot(N,V),0.)+1./slant()); c=inAir(c,N,L,V);
  float set=(d-.01)/.06; return c+vec3(.10,.26,.62)*exp(-set*set)*(.010+.009*min(path,6.))*mix(.5,1.,near); }`,

    build(w) {
        Object.assign(w.uniforms, { puffAt: { value: Array.from({ length: PUFFS }, () => new THREE.Vector4()) }, puffHow: { value: Array.from({ length: PUFFS }, () => new THREE.Vector2(.1, 0)) }, dusty: { value: 0 } });
        moons(w, [{ look: lump(.115, .095, .080), size: .038, far: 1.62, speed: .30, from: 1.2, lean: .10 }, { look: lump(.150, .125, .105), size: .022, far: 2.35, speed: -.055, from: 3.6, lean: -.16 }]);
        potato(w.moons[0].mesh, [1.22, .86, .94], 1); potato(w.moons[1].mesh, [1.15, .88, .98], 4);
        Object.assign(w, { puffs: [], last: new THREE.Vector3(), touched: 0 });
    },
    update(w, dt) {
        turnMoons(w, dt);
        const { finger, touch, wakeHow } = touching, { puffAt, puffHow, dusty } = w.uniforms, here = w.visited > .3 && touch.value > .04 && touch.value >= w.touched - 1e-4;
        w.puffs.forEach((p, i) => { p.age += dt * (i >= CROWD ? 7 : 1); });
        w.puffs = w.puffs.filter(p => p.age < LIFE);
        if (here && (!w.puffs.length || w.last.distanceTo(finger.value) > STEP)) {
            w.last.copy(finger.value); w.puffs.unshift({ at: finger.value.clone(), age: 0, wide: .095 + Math.random() * .05 }); w.puffs.length = Math.min(w.puffs.length, PUFFS);
        }
        w.touched = touch.value;
        for (let i = 0; i < PUFFS; i++) {
            const p = w.puffs[i]; if (!p) { puffHow.value[i].set(.1, 0); continue; }
            const t = p.age, gone = 1 - THREE.MathUtils.smoothstep(t, 2.5, LIFE);
            puffAt.value[i].set(p.at.x, p.at.y, p.at.z, 0); puffHow.value[i].set(p.wide * (.55 + .75 * (1 - Math.exp(-t * 1.1)) + t * .05), (1 - Math.exp(-t * 7)) * gone * w.visited);
        }
        dusty.value = w.puffs.length || wakeHow.value[0].y > .01 && w.visited > .01 ? 1 : 0;
    },
};
