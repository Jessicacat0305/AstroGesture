// ice.js — what the two ice giants share: hair-thin rings, auroras round poles that are nowhere near their axis, and maps of their winds.

import * as THREE from 'three';
import { loadColor } from '../helpers.js';

const chart = url => { const t = loadColor(url, true); t.colorSpace = THREE.NoColorSpace; t.format = THREE.RedFormat; t.wrapT = THREE.MirroredRepeatWrapping; return t; };   // these hold heights, not colours
// Combed streaks of high cloud, and the soft grain of the deck far below. Both were drawn by a small simulation of the wind
export const winds = { streaks: { value: chart('./textures/ice_streaks.webp') }, deck: { value: chart('./textures/ice_deck.webp') } };

const SQ = 'float sq(float x){ return x*x; }';   // pow() of anything below zero is a broken pixel on some graphics cards

// --- Rings: ribbons that are always about a pixel wide, however far away or edge-on they are, so they never break into steps.
// Each is [radius, how wide it really is (both in radii of the world), brightness, how uneven (below 0: gathered into arcs), and which way its brightest part lies]
const SEGMENTS = 512;
const HOOP_V = `attribute float side; attribute vec4 kind; uniform float size, near, visited, pointing, time; uniform vec3 center, ray; uniform vec2 px;
varying vec3 vWP; varying vec2 vOn; varying float vAcross, vHalf, vPluck; varying vec4 vKind;
// Your finger parts them, and they spring back
vec3 place(vec3 p){ vec3 w=(modelMatrix*vec4(p,1.)).xyz, q=w-cameraPosition, off=(q-ray*dot(q,ray))/size; float d=length(off); vPluck=exp(-d*d*22.)*pointing*visited;
  return w+off/(d+.05)*size*.085*vPluck; }
void main(){ vec3 on=position; vec4 b=projectionMatrix*viewMatrix*vec4(place(on+vec3(-on.z,0.,on.x)*.012),1.); vWP=place(on); vec4 a=projectionMatrix*viewMatrix*vec4(vWP,1.);
  vec2 along=(b.xy*a.w-a.xy*b.w)*px; along/=max(length(along),1e-9);
  float unit=px.y*.5*projectionMatrix[1][1]*size/max(a.w,1e-3);   // how many pixels one radius is
  vKind=kind; vOn=on.xz; vHalf=max(kind.x*unit*.5,mix(.42,.62,near)); vAcross=side*(vHalf+1.);
  a.xy+=vec2(-along.y,along.x)*vAcross*2./px*a.w; gl_Position=a; }`;
const HOOP_F = `uniform vec3 center, hoopTint, hoopGlow; uniform float size, molten, near, awake, visited; uniform vec2 px; varying vec3 vWP; varying vec2 vOn; varying float vAcross, vHalf, vPluck; varying vec4 vKind;
${SQ}
void main(){ vec3 L=normalize(-center+1e-6), V=normalize(cameraPosition-vWP), o=(vWP-center)/size; float b=dot(o,L), m=length(o-L*b), r=length(o);
  float line=clamp(vHalf+.5-abs(vAcross),0.,1.), shade=b<0.?smoothstep(.985,1.03,m):1., edge=b<0.?exp(-sq((m-1.045)/.035)):0.;   // the last light into the shadow has come through the world's air
  float turn=atan(vOn.y,vOn.x), lump=1.-vKind.z*(.5-.5*cos(turn-vKind.w)); if(vKind.z<0.){ lump=.26; for(int i=0;i<4;i++){ float f=float(i), a=turn-vKind.w-f*.21-f*f*.035; a-=6.2831853*floor(a/6.2831853+.5); lump+=(1.15-.2*f)*exp(-sq(a/(.045+.012*f))); } }   // short bright arcs, one after another
  float through=pow(clamp(.5-.5*b/r,0.,1.),3.)*1.5+pow(max(dot(-L,V),0.),4.)*3.;   // ice dust glows when the light comes from behind it
  float glow=vKind.y*lump*(.22+through+.5*awake)*shade; vec3 c=hoopTint*glow+hoopGlow*edge*vKind.y*1.1+vec3(1.,.69,.4)*vPluck*vKind.y*1.5;
  float quiet=1.-.88*visited*smoothstep(.50,.32,gl_FragCoord.x/px.x), k=line*(1.-molten)*quiet*mix(smoothstep(.7,1.3,vKind.y),1.,near);   // fainter behind the words on the left
  gl_FragColor=vec4(c*k,min(1.,.62*vKind.y*lump)*k); }`;
const view = new THREE.Vector4();
export function hoops(w, list, tint, glow) {
    const n = list.length * (SEGMENTS + 1) * 2, at = new Float32Array(n * 3), side = new Float32Array(n), kind = new Float32Array(n * 4), index = [];
    list.forEach(([far, wide, bright, uneven = 0, from = 0], i) => { for (let s = 0; s <= SEGMENTS; s++) for (const e of [0, 1]) {
        const v = (i * (SEGMENTS + 1) + s) * 2 + e, a = s % SEGMENTS / SEGMENTS * Math.PI * 2, r = far * w.data.size;
        at.set([Math.cos(a) * r, 0, Math.sin(a) * r], v * 3); side[v] = e * 2 - 1; kind.set([wide, bright, uneven, from], v * 4);
        if (e && s < SEGMENTS) index.push(v - 1, v, v + 1, v, v + 2, v + 1);
    } });
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(at, 3)); geo.setAttribute('side', new THREE.BufferAttribute(side, 1)); geo.setAttribute('kind', new THREE.BufferAttribute(kind, 4)); geo.setIndex(index);
    const px = { value: new THREE.Vector2(1512, 982) };
    const mesh = new THREE.Mesh(geo, new THREE.ShaderMaterial({ vertexShader: HOOP_V, fragmentShader: HOOP_F, side: THREE.DoubleSide, transparent: true, depthWrite: false,
        blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, uniforms: { ...w.uniforms, px, hoopTint: { value: new THREE.Vector3(...tint) }, hoopGlow: { value: new THREE.Vector3(...glow) } } }));
    mesh.frustumCulled = false; mesh.onBeforeRender = (renderer, ...rest) => { w.mesh.onBeforeRender(renderer, ...rest); renderer.getCurrentViewport(view); px.value.set(view.z, view.w); };
    w.tilt.add(mesh); return mesh;
}

// --- GLSL for both
export const ICE = `${SQ}
vec3 turnY(vec3 p, float a){ float c=cos(a), s=sin(a); return vec3(p.x*c+p.z*s+1e-6,p.y,p.z*c-p.x*s); }   // never quite the pole, where there is no east
vec3 eastOf(vec3 c){ return normalize(vec3(c.z,1e-5,-c.x)); }
// Curtains of light in a ring round each magnetic pole. Those lean far over from the axis, and don't even pass through the middle
vec3 aurora(vec3 p, vec3 pole, float dark){ if(dark<=0.) return vec3(0.); vec3 sum=vec3(0.);
  for(int i=0;i<2;i++){ vec3 m=i==0?pole:-pole, q=normalize(p-m.zxy*.16), e=normalize(cross(m,vec3(.2,1.,.1))), n=cross(m,e); float c=dot(q,m); if(c<.55) continue;
    float a=atan(dot(q,n),dot(q,e)+1e-6), th=acos(min(c,1.)); vec2 d=vec2(cos(a),sin(a)); float bend=vn(vec3(d*1.6,time*.05+float(i)*9.))*.20+vn(vec3(d*5.,time*.09))*.06, x=th-.28-bend;
    float rays=vn(vec3(d*30.,time*.35))*.45+vn(vec3(d*11.,time*.2+4.))*.75, curtain=x>0.?exp(-x*x*420.):exp(x*11.), drift=smoothstep(.25,.75,vn(vec3(d*1.3,time*.11+7.)));
    sum+=mix(vec3(.16,.22,1.),vec3(.46,.17,1.),smoothstep(.02,-.18,x))*curtain*rays*rays*(.25+drift); }
  return sum*dark; }
`;
// The magnetic pole starts on the night side, where you'll see it, and then turns with the world. 'lat' is how far from the equator it is
export const setPole = (pole, turn, lat) => pole.set(Math.cos(turn) * Math.cos(lat), Math.sin(lat), Math.sin(turn) * Math.cos(lat));
const sunward = new THREE.Vector3(), aside = new THREE.Vector3(), q = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0);
// Which meridian of a world lies towards a visitor (js/camera.js stands them on the sunlit side, off to the left), `more` radians round from the middle of the picture
export function facing(w, more = 0) {
    sunward.copy(w.position).normalize().negate(); aside.crossVectors(UP, sunward).normalize();
    sunward.multiplyScalar(.62).addScaledVector(aside, -.78).addScaledVector(UP, .16).applyAxisAngle(UP, more).applyQuaternion(w.mesh.getWorldQuaternion(q).invert());
    return Math.atan2(sunward.z, sunward.x);
}
