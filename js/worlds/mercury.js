// mercury.js — a bare, cratered rock under the harshest light there is, trailing a golden tail. Where your finger goes, meteors fall.

import * as THREE from 'three';
import { loadColor, reducedMotion } from '../helpers.js';
import { additive } from '../space.js';
import { state } from '../state.js';
import { ground, loadNumbers } from './rock.js';
import { touching } from './kit.js';

const KM = 1 / 2439.4, GROUND = { steep: .5, low: -7 * KM, high: 6.5 * KM, tall: 3.2, wide: 2048 };
const HITS = 16, CROWD = 10, LIFE = 11;        // craters at once; past this many the oldest fade sooner; seconds one lasts
const STEP = .17, SOONEST = .09, FALL = .13;   // how far your finger moves between meteors (in radii), the shortest time between two, and how long one is seen falling
const HELD = 1.1, GREAT = .115;                // hold still this long and the great one comes, this wide
const SPARKS = 44;                             // glowing stones thrown up by each

const { smoothstep } = THREE.MathUtils;
const hitAt = { value: Array.from({ length: HITS }, () => new THREE.Vector4(0, 1, 0, -9)) };    // where each struck, and how many seconds ago; below 0 it is still falling
const hitHow = { value: Array.from({ length: HITS }, () => new THREE.Vector4(.04, 0, 0, 0)) };   // how wide its crater is, its own number, how bright its flash is, and how much of it is left

// Which way the stones of a hit fly, and the way it came in. dir: where it struck; both in the world's own frame
const SPARK_V = `uniform vec4 hitAt[${HITS}], hitHow[${HITS}]; uniform mat3 globe; uniform vec3 center; uniform float size; attribute vec4 seed; attribute float which; varying vec3 vWP; varying vec3 vGlow; varying vec2 vAt;
void main(){ int i=int(which+.5); vec4 a=hitAt[i], h=hitHow[i]; vec3 up=a.xyz, e=normalize(cross(up,vec3(.31,.90,.17))+1e-5), n=cross(up,e), from, to; float t=a.w, wide=.0040, glow=0.;
  if(seed.w<0.){ // the meteor itself: a streak of light, gone soon after it strikes
    float s=h.y*6.2832, far=max(-t,0.)*mix(3.2,5.,step(2.,h.z)), late=max(t,0.); vec3 way=normalize(up*1.1+e*cos(s)+n*sin(s)); to=up+way*far; from=to+way*(.10+.22*h.z)*(1.-smoothstep(0.,.16,late)); glow=step(${(-FALL * 3).toFixed(2)},t)*smoothstep(.18,.0,late)*(3.+3.*h.z)*step(.001,h.z); wide=.0045+.0035*h.z; }
  else { float turn=seed.x*6.2832, rise=.55+.75*seed.y, v=sqrt(max(h.x,0.))*(.75+1.9*seed.z*seed.z), g=1.5, b=max(t,0.), end=2.*v*sin(rise)/g; vec3 go=(e*cos(turn)+n*sin(turn))*cos(rise)*v; float up1=sin(rise)*v, b0=max(b-.035-.03*seed.y,0.);
    to=up*(1.+up1*b-.5*g*b*b)+go*b; from=up*(1.+up1*b0-.5*g*b0*b0)+go*b0; glow=step(0.,t)*step(b,end)*exp(-b*(1.6+2.*seed.y))*(1.6+3.*seed.w)*h.w*step(.001,h.z); wide=.0022+.0022*seed.w; }
  vec3 A=center+globe*from*size, B=center+globe*to*size, line=B-A, eye=normalize(cameraPosition-B), side=cross(line,eye); side/=max(length(side),1e-6); vAt=position.xy;
  vWP=mix(A,B,position.y)+side*position.x*wide*size*mix(seed.w<0.?.25:.6,1.,position.y); float hot=exp(-max(t,0.)*2.2); vGlow=mix(vec3(1.,.20,.03),vec3(1.,.82,.58),hot)*glow;
  gl_Position=glow<=.004?vec4(2.,2.,2.,1.):projectionMatrix*viewMatrix*vec4(vWP,1.); }`;
const SPARK_F = `varying vec3 vWP; varying vec3 vGlow; varying vec2 vAt; void main(){ float s=1.-abs(vAt.x); gl_FragColor=vec4(vGlow*s*s*vAt.y*vAt.y,1.); }`;

// Sunlight pushes sodium off the ground and out into a tail millions of kilometres long, shining the yellow of a street lamp
const TAIL_LONG = 16;
const TAIL_V = `uniform vec3 center; uniform float size; varying vec3 vWP; varying vec2 vAt;
void main(){ vAt=vec2(position.x*2.,position.y+.5); vec3 away=center/max(length(center),1e-4), side=cross(away,cameraPosition-center); side/=max(length(side),1e-4); vWP=center+away*size*vAt.y*${TAIL_LONG.toFixed(1)}+side*size*vAt.x*(1.15+1.35*vAt.y); gl_Position=projectionMatrix*viewMatrix*vec4(vWP,1.); }`;
const TAIL_F = `uniform float time, near, molten; varying vec3 vWP; varying vec2 vAt;
float h(float n){ return fract(sin(n*127.1)*43758.5453); } float n1(float x){ float i=floor(x), f=fract(x); f=f*f*(3.-2.*f); return mix(h(i),h(i+1.),f); }
void main(){ float x=vAt.x, y=vAt.y, body=exp(-x*x*5.5)*smoothstep(1.,.6,abs(x)), fall=smoothstep(.0,.10,y)*exp(-y*4.2)*smoothstep(1.,.5,y);
  float gust=n1(y*9.-time*.5+x*1.5)*.6+n1(y*23.-time*1.1+4.-x*2.)*.4, strands=n1(x*5.+3.)*.6+n1(x*13.+11.)*.4;   // it streams away
  gl_FragColor=vec4(vec3(1.,.55,.13)*body*fall*(.7+.5*strands)*(.75+.4*gust)*.034*near*(1.-molten),1.); }`;

export default {
    uniforms: { map: { value: loadColor('./textures/mercury.webp', true, true) }, colour: { value: loadColor('./textures/mercury_colour.webp', true) }, slopes: { value: loadNumbers('./textures/mercury_slopes.webp') }, heights: { value: loadNumbers('./textures/mercury_height.webp') }, hitAt, hitHow, struck: { value: 0 } },
    fragment: `uniform sampler2D colour; uniform vec4 hitAt[${HITS}], hitHow[${HITS}]; uniform float struck;
${ground(GROUND)}
vec3 heat(float t){ return vec3(1.,.09,.008)*smoothstep(0.,.35,t)*1.1+vec3(.9,.42,.05)*smoothstep(.25,.8,t)*1.6+vec3(.7,.8,.65)*smoothstep(.7,1.,t)*3.; }   // red, orange, white

vec3 world(vec3 p, vec3 N, vec3 L, vec3 V){
  float d=dot(N,L), px=length(fwidth(p)), h=highAt(p,0.); vec3 l=transpose(globe)*L, up=climb(p)*mix(.6,1.,near), shine=vec3(0.); albedo=mapAt(colour,p).rgb; albedo.g=min(albedo.g,(albedo.r+albedo.b)*.505); albedo=pow(max(albedo,0.),vec3(1.34))*vec3(1.74,1.52,1.33);
  // Closer than the maps go: craters on craters
  float a=fine(46.,px)*near, b=fine(110.,px)*near, e=fine(260.,px)*near;
  if(a>0.){ vec4 s=pits(p,46.,.55)*a; if(b>0.) s+=pits(p,110.,.6)*b*.9; if(e>0.) s+=pits(p,260.,.65)*e*.8; if(e>0.){ vec4 r=rough(p*420.); s.xyz+=(r.xyz-p*dot(r.xyz,p))*e*.16; s.w+=(r.w-.5)*e*.5; }
    up+=s.xyz*.62; albedo*=1.+s.w*.16; }

  // Where meteors have struck
  float ring=0.;
  if(struck>0.) for(int i=0;i<${HITS};i++){ vec4 A=hitAt[i], H=hitHow[i]; if(A.w<0.||H.w<=0.) continue; vec3 o=p-A.xyz; float r=length(o), s=H.x, t=A.w, u=r/s; 
    float light=H.z*exp(-t*7.)*5./(1.+u*u*.10); shine+=albedo*vec3(1.,.93,.82)*light;
    float at=s*(1.+11.*(1.-exp(-t*1.9))), k=(r-at)/(s*(.13+.38*t)), front=1.+12.*(1.-exp(-t*2.6)); bool dusty=t<2.2&&abs(k)<2.6;
    if(u>front*1.25&&!dusty) continue;
    vec3 x=normalize(cross(A.xyz,vec3(.31,.90,.17))+1e-5), y=cross(A.xyz,x), q=vec3(dot(o,x),dot(o,y),0.)/max(r,1e-5);   // which way round it
    float w=u, ray_=0.;
    if(u<front*1.25){
      float made=1.-exp(-t*11.); if(u<3.) w=u/(.93+.10*vn(q*3.1+H.y*37.)+.05*vn(q*9.+H.y*11.)); float in_=w*(1.-smoothstep(.84,1.06,w)), out_=smoothstep(.92,1.08,w)*exp((1.-w)*2.6);
      up+=o/max(r,1e-5)*(in_*1.9*smoothstep(.12,.55,w)-smoothstep(.0,.10,w)*smoothstep(.24,.12,w)*1.2-out_*.9)*made*H.w;   // a bowl with a peak in the middle, and a rim
      // The rays: thrown out fast, brightest near the rim, never quite reaching the same distance
      float reach=front*(.25+.95*vn(q*4.+H.y*61.));
      if(u<reach){ vec3 z=q+(vn(vec3(q.xy*4.,u*.35)+H.y*23.)-.5)*.10; float many=sqrt(max(s/.035,1.)), fan=vn(z*6.*many+H.y*91.)*.50+vn(z*15.*many+H.y*53.)*.32+vn(z*33.*many+H.y*29.)*.18, broken=vn(vec3(z.xy*9.,u*.8+H.y*17.))*.6+vn(p*(3.2/s)+H.y*9.)*.4;
      ray_=smoothstep(.44,.80,fan+.34*exp(-u*.7)+(broken-.6)*.34)*(.35+.65*broken)*smoothstep(reach,reach*.25,u)*exp(-u*.17)*smoothstep(1.,1.25,w); }
      float blanket=u<4.?smoothstep(.97,1.07,w)*exp((1.-w)*1.5)*(.5+.7*vn(p*(7./s)+H.y*5.)):0.;
      float fresh=clamp(ray_*1.15+blanket*.8+(1.-smoothstep(.75,1.,w))*.12,0.,1.)*made*H.w; albedo=mix(albedo,vec3(.80,.78,.74),fresh*.78);
    }
    // The melt inside glows, cracks as it cools, and is dark again in ten seconds
    float hot=ray_*smoothstep(3.6,.9,u)*exp(-t*1.5)*.75;
    if(w<1.05){ float cool=exp(-t*.42), crust=vn(p*(9./s)+H.y*7.)*.6+vn(p*(21./s))*.4; hot=max(hot,(1.-smoothstep(.45,1.02,w))*clamp(cool*1.5-crust*(1.-cool)*1.15,0.,1.)*(.62+.55*crust)); }
    if(hot>.003) albedo*=1.-.8*min(hot*2.,1.)*H.w; shine+=heat(hot)*H.w*smoothstep(0.,.03,t);
    // And a ring of dust runs out along the ground, lit from behind by the flash
    if(dusty) ring+=(k>0.?exp(-k*k*5.):exp(k*1.3)*smoothstep(-2.6,-1.4,k))*exp(-t*2.3)*smoothstep(2.2,1.6,t)*smoothstep(.22,.85,vn(q*5.+H.y*13.)*.45+vn(p*(3./s)+H.y)*.55)*min(H.z,1.6);
  }
  vec3 n=normalize(N-globe*up); float day=max(dot(n,L),0.)*sunSeen(p,l,d,h);
  vec3 c=albedo*(day*2.15+.0035)+shine;
  c+=ring*(vec3(.62,.58,.52)*smoothstep(-.05,.35,d)*.9+vec3(.30,.13,.045));
  return c; }`,

    build(w) {
        const quad = (n, more) => { const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); for (const [name, wide, list] of more) g.setAttribute(name, new THREE.InstancedBufferAttribute(list, wide)); g.instanceCount = n; return g; };
        const n = HITS * (SPARKS + 1), seed = new Float32Array(n * 4), which = new Float32Array(n);
        for (let i = 0; i < n; i++) { which[i] = i / (SPARKS + 1) | 0; for (let k = 0; k < 4; k++) seed[i * 4 + k] = Math.random(); if (i % (SPARKS + 1) === 0) seed[i * 4 + 3] = -1; }
        const look = { ...additive, side: THREE.DoubleSide, uniforms: w.uniforms };
        w.sparks = new THREE.Mesh(quad(n, [['seed', 4, seed], ['which', 1, which]]), new THREE.ShaderMaterial({ ...look, vertexShader: SPARK_V, fragmentShader: SPARK_F }));
        w.tail = new THREE.Mesh(new THREE.PlaneGeometry(1, 1, 1, 24), new THREE.ShaderMaterial({ ...look, vertexShader: TAIL_V, fragmentShader: TAIL_F }));
        for (const m of [w.sparks, w.tail]) { m.frustumCulled = false; m.visible = false; m.onBeforeRender = w.mesh.onBeforeRender; w.tilt.add(m); }
        Object.assign(w, { hits: [], last: new THREE.Vector3(), rest: new THREE.Vector3(), since: 9, still: 0, touched: 0, next: HELD });
    },
    update(w, dt) {
        const { finger, touch } = touching, f = finger.value, on = w.visited > .3 && touch.value > .04 && touch.value >= w.touched - 1e-4;
        w.since += dt; w.touched = touch.value;
        const strike = (at, wide, bright, fall) => { if (w.hits.length < HITS) w.hits.unshift({ at, wide, bright: reducedMotion ? 0 : bright, seed: Math.random(), age: reducedMotion ? 0 : -fall }); };
        const near = spread => new THREE.Vector3().randomDirection().multiplyScalar(spread).add(f).normalize();
        if (!on) { w.still = 0; w.next = HELD; }
        else {
            w.rest.lerp(f, 1 - Math.exp(-1.5 * dt)); w.still = w.rest.distanceTo(f) < touching.steady.value ? w.still + dt : 0; if (!w.still) { w.rest.copy(f); w.next = HELD; }   // it turns under a finger held still, and that isn't a stroke
            if (w.since > SOONEST && (!w.hits.length || w.last.distanceTo(f) > STEP)) { w.last.copy(f); w.since = 0; strike(near(w.hits.length ? .035 : 0), .020 + .026 * Math.random() ** 1.6, .7 + .5 * Math.random(), FALL); }
            else if (w.still > w.next) {   // the great one, and then what it threw up comes down round about
                const first = w.next === HELD; strike(first ? f.clone() : near(.16 + .3 * Math.random()), first ? GREAT : .014 + .02 * Math.random(), first ? 2.6 : .6, first ? FALL * 2 : FALL); w.next = w.still + (first ? 1.1 : .35 + .5 * Math.random());
            }
        }
        w.hits.forEach((h, i) => { h.age += dt * (i >= CROWD ? 4 : 1); }); w.hits = w.hits.filter(h => h.age < LIFE);
        for (let i = 0; i < HITS; i++) {
            const h = w.hits[i]; if (!h) { hitAt.value[i].w = -9; hitHow.value[i].set(.04, 0, 0, 0); continue; }
            hitAt.value[i].set(h.at.x, h.at.y, h.at.z, h.age); hitHow.value[i].set(h.wide, h.seed, h.bright, (1 - smoothstep(h.age, 5.5, LIFE)) * w.visited);
        }
        w.uniforms.struck.value = w.hits.length && w.visited > .01 ? 1 : 0;
        w.sparks.visible = w.uniforms.struck.value > 0 && !state.film; w.tail.visible = w.near > .01 && !state.film;
    },
};
