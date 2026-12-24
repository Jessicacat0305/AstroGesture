// rock.js — bare ground, for Mars and Mercury: true heights with shadows that fall the way they should, and finer ground than the maps hold.
//
// The heights were measured by laser from orbit (MOLA at Mars, MESSENGER at Mercury). <world>_slopes.webp holds how steeply the ground
// climbs, eastwards in its upper half and northwards in its lower half; <world>_height.webp holds how high it stands.

import * as THREE from 'three';
import { loadPicture } from '../helpers.js';

// A picture of numbers rather than colours, one to a pixel
export function loadNumbers(url) { const t = loadPicture(url); t.format = THREE.RedFormat; t.wrapS = THREE.RepeatWrapping; t.anisotropy = 8; return t; }

// Ground too fine for any map: small craters and broken rock
export const RUBBLE = `
vec3 any3(vec3 p){ p=fract(p*vec3(.1031,.1030,.0973)); p+=dot(p,p.yxz+33.33); return fract((p.xxy+p.yxx)*p.zyx); }
// Small craters, f of them to a radius: which way the ground slopes in them, and in w how freshly dug it is. They are balls cut by the surface, so there is no seam and no pole
vec4 pits(vec3 p, float f, float many){ vec3 x=p*f, i=floor(x-.5); vec4 s=vec4(0.);
  for(int k=0;k<8;k++){ vec3 c=i+vec3(k&1,(k>>1)&1,k>>2), a=any3(c+f); if(a.x>many) continue;
    vec3 b=any3(c+f+19.), o=x-c-.5-(b-.5)*.6; o-=p*dot(o,p)*.35; float r=length(o), wide=mix(.07,.30,a.y*a.y), u=r/wide; if(u>2.3) continue;
    float in_=u*(1.-smoothstep(.86,1.06,u)), out_=smoothstep(.92,1.1,u)*exp((1.-u)*3.2); s.xyz+=o/max(r,1e-4)*(in_*.75-out_*.42)*(.45+.55*a.z); s.w+=(in_*.6+out_)*a.z*a.z; }
  s.xyz-=p*dot(s.xyz,p); return s; }
// Rolling, broken ground: value noise, and which way it slopes
vec4 rough(vec3 x){ vec3 i=floor(x), f=x-i, u=f*f*(3.-2.*f), g=6.*f*(1.-f);
  float a=h3(i), b=h3(i+vec3(1,0,0)), c=h3(i+vec3(0,1,0)), d=h3(i+vec3(1,1,0)), e=h3(i+vec3(0,0,1)), q=h3(i+vec3(1,0,1)), r=h3(i+vec3(0,1,1)), s=h3(i+vec3(1,1,1));
  float k1=b-a, k2=c-a, k3=e-a, k4=a-b-c+d, k5=a-c-e+r, k6=a-b-e+q, k7=b+c+e-a-d-q-r+s;
  return vec4(g*vec3(k1+k4*u.y+k6*u.z+k7*u.y*u.z,k2+k5*u.z+k4*u.x+k7*u.z*u.x,k3+k6*u.x+k5*u.y+k7*u.x*u.y),a+k1*u.x+k2*u.y+k3*u.z+k4*u.x*u.y+k5*u.y*u.z+k6*u.z*u.x+k7*u.x*u.y*u.z); }
// 1 while something that comes f to a radius is wide enough on the screen to draw, 0 before it would shimmer
float fine(float f, float px){ return 1.-smoothstep(.16,.42,f*px); }
`;

// steep: the slope at the ends of the picture's scale. low, high: the heights at the ends of its scale, in radii. tall: how many times taller than life it stands. wide: how many pixels the height picture is across
export const ground = ({ steep, low, high, tall, wide }) => `
uniform sampler2D slopes, heights;
const float TALL=${tall.toFixed(3)};
// How the ground climbs here, as a direction uphill (in the world's own frame) as long as the climb is steep
vec3 climb(vec3 p){ vec3 e=normalize(vec3(p.z,0.,-p.x)+1e-6), n=cross(p,e), dx=dFdx(p), dy=dFdy(p); float k=.13/max(p.x*p.x+p.z*p.z,1e-4), l=.13/sqrt(max(1.-p.y*p.y,1e-4)), v=clamp(uvOf(p).y,.0015,.9985)*.5, u=uvOf(p).x;
  vec2 x=vec2((p.x*dx.z-p.z*dx.x)*-k,dx.y*l), y=vec2((p.x*dy.z-p.z*dy.x)*-k,dy.y*l);
  float a=textureGrad(slopes,vec2(u,v+.5),x,y).r, b=textureGrad(slopes,vec2(u,v),x,y).r;
  return (e*(a*2.-1.)+n*(b*2.-1.))*${(steep * tall).toFixed(4)}*smoothstep(.02,.16,length(p.xz)); }   // the maps are guesswork right at the poles
float highAt(vec3 p, float lod){ return (${low.toFixed(6)}+${(high - low).toFixed(6)}*textureLod(heights,uvOf(p),lod).r)*TALL; }
// Is the Sun above the hills? Walks towards it, further each step, over ground seen ever more coarsely. l: the way to the Sun, in the world's own frame; d: how high it stands
float sunSeen(vec3 p, vec3 l, float d, float h){ if(d>.62) return 1.; if(d<-.3) return 0.;
  float s=1., t=.0055; vec3 from=p*(1.+h+.0004);
  for(int i=0;i<10;i++){ vec3 q=from+l*t; float r=length(q); s=min(s,(r-1.-highAt(q/r,log2(t*${(wide * .05).toFixed(1)}+1.)))/t); t*=1.55; }
  return mix(smoothstep(-.035,.03,s),1.,smoothstep(.45,.62,d)); }
${RUBBLE}`;

// A moon the shape of a potato: its ball, pushed about
export function potato(mesh, [x, y, z], seed) {
    const g = mesh.geometry, p = g.attributes.position, v = new THREE.Vector3(), r = g.parameters.radius;
    for (let i = 0; i < p.count; i++) {
        v.fromBufferAttribute(p, i).divideScalar(r);
        const lump = 1 + .10 * Math.sin(v.x * 3.1 + seed) * Math.cos(v.y * 2.7 + seed * 2) + .07 * Math.sin(v.z * 5.3 + v.x * 2 + seed * 3) - .22 * Math.exp(-((v.x - .75) ** 2 + (v.y - .35) ** 2 + (v.z - .5) ** 2) * 7);   // the last is one great crater
        p.setXYZ(i, v.x * x * lump * r, v.y * y * lump * r, v.z * z * lump * r);
    }
    g.computeVertexNormals();
}
