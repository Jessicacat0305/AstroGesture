// The rock of Venus splits open behind your finger. What it looks like is in GLSL: how the picture of what is drawn (js/landings/marks.js) changes, and what you then see in the ground.
// In each dot of that picture: x how high the broken plates stand, or how deep the crack is; y when the lava came up there, on a clock that starts again every ROUND seconds;
// z whether this is the crack itself, and w how dark a split in the rock there is
import * as THREE from 'three';
import { reducedMotion } from '../helpers.js';

const ROUND = 256, LAMPS = 9, SIZE = .046;   // SIZE: how large a lamp is, as a share of how far off it stands
const COOLS = 20;   // seconds until the lava is dark

// A crack doesn't run smoothly: it goes in straight steps, from one weak spot to the next
export const JAGGED = `
float steps(float x,float row){ float i=floor(x), f=x-i; return mix(hash21(vec2(i,row)),hash21(vec2(i+1.,row)),f)-.5; }
vec2 bend(vec2 at){ return vec2(steps(at.y*17.,3.)+.26*steps(at.y*53.+9.,5.),steps(at.x*17.+4.,7.)+.26*steps(at.x*53.,11.))*vec2(.030,.024); }`;
// The plates beside it: pieces with an edge of their own, each a little higher or lower than the next. Gives back how far it is to the edge, and a number that only this piece has
const PIECES = `
vec2 piece(vec2 x){ vec2 c=floor(x), best=vec2(9.), id=vec2(0.); for(int i=0;i<9;i++){ vec2 o=c+vec2(i%3-1,i/3-1); vec2 d=o+.15+.7*vec2(hash21(o),hash21(o+31.7))-x; float l=dot(d,d); if(l<best.x){ best.y=best.x; best.x=l; id=o; } else best.y=min(best.y,l); }
  return vec2(sqrt(best.y)-sqrt(best.x),hash21(id+7.3)); }`;
export const SPLIT = `uniform float now; ${PIECES}
vec4 dig(vec4 m,float q,float t,float deep,vec2 at){ vec2 p=piece(at*17.+bend(at)*9.); float core=.16+(.16+.34*noise2(at*31.+2.))*(.35+.65*deep), in_=1.-smoothstep(core-.13,core+.13,q), near=1.-smoothstep(core,2.3+.6*p.y,q);
  float up=HEAPED*(.35+.65*deep)*(.25+1.25*p.y)*near*smoothstep(0.,.07,p.x);
  if(q<core+.34||near>.02&&m.z<.05) m.y=now; m.x=mix(max(m.x,up*(1.-m.z)),-DUG*(.20+.16*deep),in_); m.z=max(m.z,in_);
  m.w=max(m.w,(1.-smoothstep(.02,.085,p.x))*smoothstep(.1,.5,near)*(1.-in_)); return m; }`;
// And before the lava there is only a hair, which runs on ahead of your finger
export const HAIR = `uniform float now; vec4 dig(vec4 m,float q,float t,float deep,vec2 at){ float c=(1.-smoothstep(.045,.10,q))*(1.-m.z); if(c>.3&&m.w<.2) m.y=now; m.w=max(m.w,c*deep); m.x=min(m.x,mix(m.x,-DUG*.16,c*deep)); return m; }`;
// How long ago that was. A dot keeps its moment only roughly, so the newest may seem to be still to come
const SINCE = `float since(float y){ return max(0.,mod(now-y+1.,${ROUND}.)-1.); }`;
// It stays for a minute, and then grit fills it
export const HEAL = `uniform float now; ${SINCE} vec4 settle(vec4 m,vec4 around,float dt){ if(since(m.y)>70.) m.xzw*=exp(-dt*.085); return m; }`;

// How rock glows, from dull red to white-gold. k: 0 to about 1.5
export const EMBER = 'vec3 ember(float k){ k=max(k,0.); return vec3(6.4,2.35,.52)*vec3(k*k,k*k*k,k*k*k*k); }';
// The light of the newest lava on everything round it. lava: where the last few lamps are, and how brightly each still shines. molten: a circle on the ground (x, z and how wide) that none of that light gets out of
export const LAVALIGHT = `uniform vec4 lava[${LAMPS}]; uniform vec3 molten;
vec3 lavalight(vec3 p,vec3 n){ vec2 off=p.xz-molten.xy; if(dot(off,off)>=molten.z*molten.z) return vec3(0.); vec3 sum=vec3(0.); for(int i=0;i<${LAMPS};i++){ vec4 l=lava[i]; if(l.w<.01) continue; vec3 d=l.xyz-p; float q=dot(d,d), size=${SIZE ** 2}*dot(l.xz,l.xz), k=1.+q/size; sum+=vec3(1.,.30+.14*l.w,.05+.05*l.w)*l.w*(max(0.,dot(n,d)/sqrt(q+1e-6))+.10)/(k*sqrt(k)); } return sum*5.5; }`;
// What you see of it. s.glow: its light
export const MOLTEN = `${SINCE}
void molten_(inout Soil s,vec2 g,float r,vec4 trace){ float in_=smoothstep(.24,.70,trace.z), split=clamp(trace.w,0.,1.)*(1.-in_), age=since(trace.y); if(in_<.01&&split<.01) return;
  vec2 at=vec2(atan(g.x,-g.y),log(r))*vec2(1.,.8); float deep_=exp(-age*.11);
  s.color*=1.-.90*split; s.open*=1.-.6*split; s.glow+=ember(.62*deep_)*split*split*step(age,60.);
  if(in_<.01) return;
  // First it is bare; then a skin grows over it, which wrinkles, and tears where it is pulled
  float creep=${reducedMotion ? '0.' : '(1.-exp(-age*.12))*.10'}, a=noise2(at*70.+creep*9.), b=noise2(at*190.+a*2.3-creep*14.), rope=.5+.5*sin(at.x*300.+at.y*210.+9.*a+5.*b), cool=clamp(age/${COOLS}.,0.,1.);
  float skin=smoothstep(-.10,.08,cool*2.5-.22-(a*.55+b*.45)), tear=max(1.-smoothstep(0.,.030+.05*(1.-cool),abs(a*.5+b*.5-.5)),.7*(1.-smoothstep(0.,.03,abs(b-.36))))*(1.-smoothstep(.60,1.,cool)), hot=.80*exp(-age*.070)+.42*exp(-age*1.8);
  s.glow*=1.-.93*in_; float k=mix(hot*(.70+.60*b),hot*.14+tear*.86*(1.-.50*cool),skin); s.glow+=ember(k)*in_*(1.-smoothstep(.8,1.15,age/${COOLS}.));
  s.color=mix(s.color,mix(vec3(.003,.0027,.0033),vec3(.017,.012,.010),rope*a),in_); s.lean+=in_*skin*(vec2(a,b)-.5)*.9+in_*skin*(rope-.5)*vec2(.22,.10); s.sheen=mix(s.sheen,mix(.05,.22,cool),in_); }`;

// The lamps: where the lava came up last. Each stands a hand above it, and goes out as it cools
export function makeLamps({ lava, molten, now }) {
    const list = lava.value, born = new Float32Array(LAMPS).fill(-99), full = new Float32Array(LAMPS); let next = 0, clock = 0, lastX = 1e6, lastZ = 1e6;
    return {
        // The lava is at this spot now. deep: how wide the crack is, 0 to 1
        at({ x, y, z, r }, deep) { if (Math.hypot(x - lastX, z - lastZ) < r * .07) return; lastX = x; lastZ = z; list[next].set(x, y + r * .012, z, 0); born[next] = clock; full[next] = .45 + .55 * deep; next = (next + 1) % LAMPS; },
        lift() { lastX = 1e6; },
        rest() { born.fill(-99); },
        update(dt) {
            clock += dt; now.value = clock % ROUND; let n = 0, x = 0, z = 0, wide = 0;
            list.forEach((l, i) => { const age = clock - born[i]; l.w = age > 24 ? 0 : full[i] * Math.min(1, age * 7) * Math.exp(-age * .20) * (reducedMotion ? 1 : .93 + .07 * Math.sin(clock * 9 + i * 2)); if (l.w > .01) { n++; x += l.x; z += l.z; } });
            if (n) { x /= n; z /= n; for (const l of list) if (l.w > .01) wide = Math.max(wide, Math.hypot(l.x - x, l.z - z) + 14 * SIZE * Math.hypot(l.x, l.z)); } molten.value.set(x, z, wide);
        },
    };
}
export const riftLooks = () => ({ now: { value: 0 }, molten: { value: new THREE.Vector3() }, lava: { value: Array.from({ length: LAMPS }, () => new THREE.Vector4(0, -99, 0, 0)) } });
