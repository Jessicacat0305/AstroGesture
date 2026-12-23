// kit.js — what every world is made with: its air, the slope of its ground, and the marks your hand leaves on it.
//
// A world is a file in this folder that exports
//   air       { tint, thick, high, glow }   how its air scatters light (leave it out for a bare rock)
//   uniforms  its pictures and anything else its shader needs
//   fragment  GLSL with one function,  vec3 world(vec3 p, vec3 N, vec3 L, vec3 V)  : the light it sends towards you
//   build(w)            optional: adds what goes round it (moons, rings, aurora) to w.tilt or w.mesh
//   update(w, dt, time) optional: every frame. w.near is 0 when it is a dot and 1 when it fills the picture
// bodies.js puts it on its orbit, turns it and tells it where your hand is.

import * as THREE from 'three';
import { additive, shared } from '../space.js';
import { brief, NOISE, VERT } from '../shaders.js';

export const WAKES = 16;   // how many marks your hand can leave at once
export const LET_GO = .02;   // the marks belong to one world at a time. One you leave keeps them until its `visited` is down to this, and only then does the next begin to feel your hand
// The world you're visiting feels your hand. js/touch.js keeps these up to date
export const touching = {
    touch: { value: 0 },                              // 1 while your hand (or the mouse) is over it, easing in and out
    finger: { value: new THREE.Vector3(0, 0, 1) },    // where, as a direction from its middle that turns with it
    wakeAt: { value: Array.from({ length: WAKES }, () => new THREE.Vector4(0, 0, 1, 0)) },   // the eddies you leave behind, newest first: where, and how far each is wound, in radians
    wakeHow: { value: Array.from({ length: WAKES }, () => new THREE.Vector2(.1, 0)) },       // how wide each is, as a share of the radius, and how fresh: 1 as you touch it, fading to 0
    steady: { value: .07 },                           // how far it may wander, in radii, and still be held still
    // Where you point, for things that aren't the globe itself (rings, moons): a line from the camera, in space
    pointing: { value: 0 },                           // 1 while you point anywhere in the picture of the world you're visiting, easing in and out
    ray: { value: new THREE.Vector3(0, 0, -1) },      // which way
};
// A world sets this on every frame that something off its globe answers your hand (a ring, a moon). Then no constellation lights up behind it
export const offGlobe = { on: false };

export const KIT = `
uniform float time, size, near, awake, visited, molten, handI, handR;   // near: 0 a dot, 1 filling the picture. awake: your hand has found it. visited: you're here
uniform vec3 center, hand; uniform mat3 globe;   // globe turns a direction of the world's own into one in space
uniform vec3 airTint, airGlow; uniform float airThick, airHigh;
uniform float touch; uniform vec3 finger; uniform vec4 wakeAt[${WAKES}]; uniform vec2 wakeHow[${WAKES}];
varying vec2 vUv; varying vec3 vWP, vWN, vON;
vec3 albedo=vec3(0.);   // set this to the plain colour of what is there: the light of your hand falls on it
${NOISE}

// --- Pictures. Always look one up through these: p is a direction from the middle, and the seam and the mipmaps are taken care of
vec2 uvOf(vec3 p){ return vec2(fract(atan(p.z,1e-7-p.x)*.15915494),asin(clamp(p.y,-1.,1.))*.31830989+.5); }
vec4 mapAt(sampler2D m, vec3 p){ vec3 dx=dFdx(p), dy=dFdy(p); float k=.15915494/max(p.x*p.x+p.z*p.z,1e-4), l=.31830989/sqrt(max(1.-p.y*p.y,1e-4));
  return textureGrad(m,uvOf(p),vec2((p.x*dx.z-p.z*dx.x)*-k,dx.y*l),vec2((p.x*dy.z-p.z*dy.x)*-k,dy.y*l)); }
float grey(vec3 c){ return dot(c,vec3(.3,.59,.11)); }
// Which way the ground slopes, from a picture that is brighter where it is higher. Give it to lean()
vec3 slopeOf(sampler2D m, vec3 p, float wide){ vec3 e=normalize(vec3(p.z,0.,-p.x)+1e-6), n=cross(p,e);
  float a=grey(mapAt(m,p-e*wide).rgb), b=grey(mapAt(m,p+e*wide).rgb), c=grey(mapAt(m,p-n*wide).rgb), d=grey(mapAt(m,p+n*wide).rgb); return (e*(b-a)+n*(d-c))/(2.*wide); }
// The way the ground faces once it slopes: tall = how high the ground stands, as a share of the radius
vec3 lean(vec3 N, vec3 slope, float tall){ return normalize(N-globe*slope*tall); }

// --- Air. d is how high the Sun stands: 1 overhead, 0 on the horizon
// Sunlight that has come down through it: whiter overhead, red as it sets
vec3 sunlight(float d){ return exp(-airTint*airThick/(max(d,0.)+.055)); }
vec3 airLit(float d){ return sunlight(d+.05)*smoothstep(-.20,.10,d)*airGlow; }
// How much light the air itself adds along a path through it, and how much it hides
vec3 haze(float path){ return 1.-exp(-airTint*airThick*path); }
float slant(){ return 2.5/sqrt(airHigh); }   // the longest path: right along the edge of the world
float phase(vec3 L, vec3 V){ float c=dot(-L,V); return .8+.35*c*c+1.6*pow(max(c,0.),6.); }   // brighter with the Sun behind it
// Lays the air over what is on the ground
vec3 inAir(vec3 c, vec3 N, vec3 L, vec3 V){ if(airThick<=0.) return c;
  float d=dot(N,L), path=1./(max(dot(N,V),0.)+1./slant()); vec3 h=haze(path); return c*(1.-h*.55)+h*airLit(d)*phase(L,V)*(1.+.6*awake); }

// --- Your hand
// Where the thing now at p came from, before you stirred it: look clouds up with this
vec3 stir(vec3 p){ if(visited<=0.) return p;
  for(int i=0;i<${WAKES};i++){ vec3 a=wakeAt[i].xyz, o=p-a; float w=wakeAt[i].w*visited*exp(-dot(o,o)/(wakeHow[i].x*wakeHow[i].x));
    if(abs(w)>.003){ float c=cos(w), s=sin(w); p=p*c+cross(a,p)*s+a*dot(a,p)*(1.-c); } }
  return p; }
// How freshly you touched it here, 0 to 1
float felt(vec3 p){ if(visited<=0.) return 0.; float s=0.;
  for(int i=0;i<${WAKES};i++){ vec3 o=p-wakeAt[i].xyz; float r=wakeHow[i].x; s+=wakeHow[i].y*exp(-dot(o,o)/(r*r*1.4)); }
  return (1.-exp(-s))*visited; }
// How near the tip of your finger is, 1 right under it
float under(vec3 p, float wide){ vec3 o=p-finger; return touch*visited*exp(-dot(o,o)/(wide*wide)); }

// Bands of cloud that blow at different speeds. Two overlapping phases, so they can shear for ever without smearing
vec3 bands(sampler2D m, vec3 p, float flow){ float y=asin(clamp(p.y,-1.,1.))*.31830989+.5, band=sin(y*46.)+.5*sin(y*101.+1.), a=fract(time*.03), b=fract(time*.03+.5), s=.113*flow;
  float x=band*s*(a-.5), z=band*s*(b-.5); vec3 u=vec3(p.x*cos(x)+p.z*sin(x),p.y,p.z*cos(x)-p.x*sin(x)), v=vec3(p.x*cos(z)+p.z*sin(z),p.y,p.z*cos(z)-p.x*sin(z));
  return mix(mapAt(m,u).rgb,mapAt(m,v).rgb,abs(a*2.-1.)); }

// Lava, for when a world is born: 0 = solid ground, a little = glowing cracks, 1 = liquid all over
vec3 lava(vec3 c, float k){
  float a=fbm(vON*3.4+time*.03), ridge=1.-abs(2.*fbm(vON*5.2+a*2.4-time*.02)-1.), hot=smoothstep(1.02-k*1.05,1.22-k*.95,ridge);
  vec3 crust=c*(1.-k*.85), melt=mix(vec3(1.5,.16,.015),vec3(4.6,2.1,.55),smoothstep(.35,1.,hot*(.55+.6*a)*(.6+k)));
  return mix(crust,melt,hot); }
`;
const MAIN = `
void main(){
  vec3 N=normalize(vWN), L=normalize(-vWP), V=normalize(cameraPosition-vWP), c=world(normalize(vON),N,L,V);
  vec3 h=hand-vWP; c+=albedo*vec3(1.,.72,.42)*handI*max(dot(N,normalize(h)),0.)/(1.+dot(h,h)/(handR*handR))*1.6;
  if(molten>0.) c=lava(c,molten);
  gl_FragColor=vec4(c+albedo*.004,1.); }`;

// The air past the edge of the world. Along the edge you look through the most of it, so it is brightest there, and it thins with
// height: red goes first and blue lasts longest
const SHELL = `uniform float size, awake, molten, airThick, airHigh; uniform vec3 center, airTint, airGlow; varying vec3 vWP;
${/* the same air as over the ground */ KIT.slice(KIT.indexOf('// --- Air.'), KIT.indexOf('// Lays the air')).replace(/\/\/.*$/gm, '')}
void main(){ vec3 o=cameraPosition-center, d=normalize(vWP-cameraPosition), q=o-d*dot(o,d); float r=length(q)/size, h=max(r-1.,0.)/airHigh;
  vec3 up=q/(r*size), L=normalize(-(center+q)); float s=dot(up,L);
  vec3 c=haze(slant()*exp(-h))*airLit(s+sqrt(2.*h*airHigh)*.5)*phase(L,-d);
  gl_FragColor=vec4(c*(1.+.6*awake)*(1.-molten),1.); }`;
const SHELL_HEIGHTS = 7;   // how many times the air thins to a third before the shell ends

// Builds a ball that wears `look`. `more` are extra uniforms: where the look has one of the same name, the look's is used. For the planets, and for any moon that wants the same light
export function ball(look, size, more = {}) {
    const air = { tint: [0, 0, 0], thick: 0, high: .01, glow: [1, 1, 1], ...look.air };
    const uniforms = { ...shared, ...touching, size: { value: size }, near: { value: 0 }, awake: { value: 0 }, visited: { value: 0 }, molten: { value: 0 },
        center: { value: new THREE.Vector3() }, globe: { value: new THREE.Matrix3() },
        airTint: { value: new THREE.Vector3(...air.tint) }, airGlow: { value: new THREE.Vector3(...air.glow) }, airThick: { value: air.thick }, airHigh: { value: air.high }, ...more, ...look.uniforms };
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(size, 128, 96), new THREE.ShaderMaterial({ uniforms, vertexShader: VERT, fragmentShader: brief(KIT + look.fragment + MAIN) }));
    const halo = air.thick ? new THREE.Mesh(new THREE.SphereGeometry(size * (1 + SHELL_HEIGHTS * air.high), 128, 96), new THREE.ShaderMaterial({ ...additive, side: THREE.BackSide, uniforms, vertexShader: VERT, fragmentShader: SHELL })) : null;
    // Its shaders are told where it is and which way it is turned at the last moment, so they are right whoever moved it
    mesh.onBeforeRender = () => tell(mesh, uniforms, size); if (halo) halo.onBeforeRender = mesh.onBeforeRender;
    return { mesh, halo, uniforms };
}
// Moons. Each of the list is { look, size, far, speed, from, lean }: how big and how far out, in radii of the world; how fast it goes round, in
// radians a second; where it starts; and how far its orbit leans. Call it from build(w), then turnMoons(w, dt) from update(w, dt).
// Put moonShade(n) at the top of the world's fragment to have their shadows cross it: multiply the sunlight by moonShadow(L)
export function moons(w, list) {
    const r = w.data.size, at = Array.from(list, () => new THREE.Vector4()); w.moonOrbit = new THREE.Group(); w.tilt.add(w.moonOrbit);   // the film grows this as the world cools
    w.moons = list.map(({ look, size, far, speed, from = 0, lean = 0 }, i) => {
        const moon = ball(look, r * size), plane = new THREE.Group(), round = new THREE.Group();
        plane.rotation.x = lean; round.rotation.y = from; moon.mesh.position.x = r * far; plane.add(round); round.add(moon.mesh); if (moon.halo) { moon.halo.position.x = r * far; round.add(moon.halo); }
        w.moonOrbit.add(plane); return { ...moon, round, speed, at: at[i] };
    });
    w.uniforms.moonAt = { value: at };
    const before = w.mesh.onBeforeRender;
    w.mesh.onBeforeRender = () => { before(); for (const m of w.moons) { const p = m.mesh.matrixWorld; scale.setFromMatrixPosition(p); m.at.set(scale.x, scale.y, scale.z, m.mesh.geometry.parameters.radius * scale.setFromMatrixScale(p).x); } };
}
export function turnMoons(w, dt) { for (const m of w.moons) { m.round.rotation.y += m.speed * dt; m.mesh.rotation.y = 0; m.uniforms.near.value = w.near; } }   // they always show their world the same face, like ours
export const moonShade = n => `uniform vec4 moonAt[${n}];
float moonShadow(vec3 L){ float s=1.; for(int i=0;i<${n};i++){ vec3 o=moonAt[i].xyz-vWP; float b=dot(o,L), r=moonAt[i].w; if(b>0.) s*=smoothstep(r*.72,r*1.22,length(o-L*b)); } return s; }`;

const turn = new THREE.Matrix4(), scale = new THREE.Vector3();
export function tell(mesh, uniforms, radius) {
    const m = mesh.matrixWorld; scale.setFromMatrixScale(m);
    uniforms.center.value.setFromMatrixPosition(m); uniforms.size.value = radius * scale.x; uniforms.globe.value.setFromMatrix4(turn.extractRotation(m));
}
