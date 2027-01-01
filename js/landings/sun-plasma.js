// sun-plasma.js — everything that stands on the Sun's landing: the great loops with their rain of light, and the forest of jets at the horizon.
// All of it is made of threads: ribbons a pixel or two wide, bent into shape on the graphics card.

import * as THREE from 'three';
import { NOISE } from '../shaders.js';
import { renderer } from '../scene.js';
import { DEPTH, ROUND } from './sun-floor.js';

const { seededRandom: chance } = THREE.MathUtils;
const SOFT = { transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor };   // it adds its light, and alpha says how much of what is behind it gets lost
const screen = { value: new THREE.Vector3() };   // the picture in pixels, and how many pixels one unit is at a distance of one

// A ribbon along the curve from p to q. wide is half its width in units. It is never thinner than about a pixel: it gets fainter instead, which `faint` says
export const RIBBON = `
uniform vec3 screen; varying float vSide, vFaint;
const float DEPTH=${DEPTH.toFixed(1)}, ROUND=${ROUND.toFixed(1)};
float chance(float n){ vec3 p=fract(vec3(n)*vec3(.1031,.1030,.0973)); p+=dot(p,p.yzx+33.33); return fract((p.x+p.y)*p.z); }
float groundAt(vec2 p){ return -DEPTH-dot(p,p)/(2.*ROUND); }
void gone(){ gl_Position=vec4(2.,2.,2.,1.); vSide=vFaint=0.; }
void ribbon(vec3 p, vec3 q, float side, float wide){
    vec4 c=projectionMatrix*viewMatrix*vec4(p,1.), n=projectionMatrix*viewMatrix*vec4(q,1.); if(c.w<1.||n.w<1.){ gone(); return; }
    vec2 way=(n.xy/n.w-c.xy/c.w)*screen.xy; way/=max(length(way),1e-5); float half_=wide*screen.z/c.w, real=max(half_,.9);
    vSide=side; vFaint=half_/real; c.xy+=vec2(-way.y,way.x)*side*real*2./screen.xy*c.w; gl_Position=c; }
`;
// `count` ribbons of `parts` pieces each. seed: four numbers of chance for every one of them
export function threads(count, parts, vertexShader, fragmentShader, uniforms, seedOf) {
    const geo = new THREE.InstancedBufferGeometry(), at = new Float32Array((parts + 1) * 6), index = [], seed = new Float32Array(count * 4);
    for (let i = 0; i <= parts; i++) { at.set([i / parts, -1, 0, i / parts, 1, 0], i * 6); if (i < parts) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 2, i * 2 + 1, i * 2 + 3); }
    for (let i = 0; i < count; i++) seed.set(seedOf?.(i) ?? [chance(), chance(), chance(), chance()], i * 4);
    geo.setIndex(index); geo.setAttribute('position', new THREE.BufferAttribute(at, 3)); geo.setAttribute('seed', new THREE.InstancedBufferAttribute(seed, 4)); geo.instanceCount = count;
    const mesh = new THREE.Mesh(geo, new THREE.ShaderMaterial({ ...SOFT, uniforms: { ...uniforms, screen }, vertexShader: RIBBON + vertexShader, fragmentShader: NOISE + fragmentShader })); mesh.frustumCulled = false; return mesh;
}
export function measure(camera) { renderer.getDrawingBufferSize(size); screen.value.set(size.x, size.y, size.y / 2 / Math.tan(camera.fov * Math.PI / 360)); }
const size = new THREE.Vector2();

// --- The loops ---
// Which way (radians to the right) and how far off its middle is, which way it lies (0: side on), half its width, its height, how thick the bundle is, how hot (0 red, 1 gold), how many threads, and how far they stand apart: 0 one rope, 1 loops within loops
const LOOPS = [
    [.46, 3500, .42, 1100, 1900, 160, .10, 300, 0.75], [.60, 3900, -.25, 520, 760, 90, .05, 110, 0.3], [-.30, 3100, .55, 330, 640, 60, .10, 130, 0.55], [-.06, 3900, .2, 210, 400, 40, .05, 60, 0.9],
    [-1.18, 3200, -.35, 820, 1180, 130, .10, 240, 0.9], [-.82, 2700, .8, 250, 420, 45, .15, 80, 0.3], [1.42, 3300, .35, 760, 1500, 120, .10, 220, 0.6], [1.08, 2900, -.5, 260, 420, 45, .2, 80, 0.9], [2.35, 3400, .3, 900, 1250, 140, .08, 200, 0.8], [-2.3, 3200, -.3, 640, 1100, 110, .1, 180, 0.5],
];
const LOOP_VERTEX = `
attribute vec4 seed; attribute float which; uniform vec4 foot[${LOOPS.length}], how[${LOOPS.length}]; uniform float time; varying vec4 vAt; varying vec2 vLook; varying float vBody;
// foot: its two feet on the ground. how: height, thickness, heat, and how far its loops stand apart
vec3 arch(float s, int i){ vec2 A=foot[i].xy, B=foot[i].zw, M=(A+B)*.5; vec3 X=vec3(B-A,0.).xzy; float half_=length(X)*.5; X/=half_*2.; vec3 Z=vec3(-X.z,0.,X.x);
    float a=3.14159*s, up=sin(a), far=-cos(a), part=floor(seed.x*7.), m=chance(part+float(i)*13.)-.5, l=chance(part*3.7+float(i)*5.+2.)-.5, own=(seed.y-.5);   // seven smaller bundles in each, no two alike
    float loose=how[i].w, size=1.-loose*.62*chance(part*5.1+float(i)*3.+1.), tall=how[i].x*size*(1.+m*.20+own*.10), t=time*.16+part*2.;
    float b=6.2832*seed.z+(1.6+m)*3.1416*(s-.5)*1.3, o=how[i].y*(.10+.9*seed.w*seed.w)*(.16+.84*up);
    vec3 p=vec3(M.x,groundAt(M)-10.,M.y)+X*far*half_*mix(1.,size,.8)*(1.+.24*up*up+m*.2)+vec3(0.,1.,0.)*up*tall+(X*far*.75+vec3(0.,1.,0.)*up)*cos(b)*o+Z*(sin(b)*o+l*how[i].y*2.2*up+m*how[i].y*1.4);
    p+=X*l*half_*.30*up*up;   // it leans
    return p+up*how[i].y*(vec3(sin(s*9.+t),sin(s*7.-t*.8+2.),sin(s*11.+t*1.2+4.))*.11+vec3(sin(s*31.+own*9.-t*1.7),sin(s*27.+own*7.+t*1.3),0.)*.030); }
void main(){ int i=int(which+.5); float s=position.x; vec3 p=arch(s,i), q=arch(s+.01,i); vBody=step(.86,fract(seed.x*71.3)); float broad=mix(1.3+1.5*seed.w,how[i].y*.34,vBody);
    ribbon(p,q,position.y,broad); vAt=vec4(s,seed.x*57.+seed.w*91.,seed.y,abs(s-.5)*2.); vLook=vec2(how[i].z,p.y-groundAt(p.xz)); }`;
// Cool gas gathers high up and rains down both legs in knots, faster the further it has fallen
export const FIRE = `
float rain(float foot, float id, float pace, float time){ float f=sqrt(foot+.02); float a=vn(vec3(f*9.-time*pace,id,1.)), b=vn(vec3(f*24.-time*pace*2.1,id*1.7,5.)); return .10+2.1*pow(smoothstep(.42,.95,a*.66+b*.34),1.7); }
vec3 fire(float heat, float lit){ vec3 cool=mix(vec3(1.,.085,.008),vec3(1.9,.52,.09),smoothstep(.35,1.7,lit)), hot=mix(vec3(1.5,.48,.10),vec3(2.3,1.45,.62),smoothstep(.3,1.3,lit)); return mix(cool,hot,heat); }`;
const LOOP_FRAGMENT = `uniform float time; varying vec4 vAt; varying vec2 vLook; varying float vBody, vSide, vFaint; ${FIRE}
void main(){ float s=vAt.x, id=vAt.y+(s<.5?0.:31.), lit=rain(vAt.w,id,.16+.14*vAt.z,time), e=1.-vSide*vSide;
    lit*=.35+1.2*smoothstep(.3,.75,vn(vec3(s*5.+2.,vAt.y*.6,time*.07)));
    if(vBody>.5){ lit=.11*(.3+lit*.5)*(.3+1.4*vn(vec3(s*14.-time*.1,vSide*2.+id,time*.06))); e*=e; } else e=exp(-vSide*vSide*2.6)-.07;
    lit*=max(e,0.)*vFaint*smoothstep(0.,60.,vLook.y); gl_FragColor=vec4(fire(vLook.x,lit)*lit*1.15,min(lit*.4,.5)); }`;

// --- The jets ---
// Thin fountains, as tall as ten grains are wide, that shoot up and fall back within minutes (here: seconds). They stand in bushes where the magnetism is strong. There are
// PLACES of them round you, and only those in front of you are drawn
const JETS = 7000, PLACES = 22000;
const JET_VERTEX = `
attribute vec4 seed; uniform float time, yaw; varying vec3 vJet; varying float vFade;
void main(){ float n=floor(yaw/6.2831853*${PLACES}.)+seed.x, k=mod(n,${PLACES}.), a=(n+chance(k*1.3)*2.)*6.2831853/${PLACES}.;
    float life=5.+5.*chance(k+.7), turn=time/life+chance(k*2.1+4.), born=floor(turn), t=turn-born, r1=chance(k*.91+born*7.3), r2=chance(k*.77+born*3.1+9.), far=mix(1000.,2700.,pow(chance(k*3.3+born*1.9+5.),.5));
    a+=(r2-.5)*.01; vec2 at=far*vec2(sin(a),-cos(a)); float bush=sin(at.x*.011+1.3*sin(at.y*.006))*sin(at.y*.010+1.7*sin(at.x*.005+2.)), thick=smoothstep(-.25,.85,bush);
    if(thick<r1*.55) { gone(); vJet=vec3(0.); vFade=0.; return; }
    float tall=(55.+75.*r2+170.*pow(r2,12.))*(.45+.55*thick)*(4.*t*(1.-t)), s=position.x; vec2 lean=vec2(sin(at.x*.004+2.),cos(at.y*.005))*.30+(vec2(chance(k+born),chance(k*1.7+born))-.5)*.42;
    vec3 foot=vec3(at.x,groundAt(at)-2.,at.y), up=vec3(lean.x,1.,lean.y); vec3 p=foot+up*s*tall+vec3(lean.y,0.,-lean.x)*s*s*tall*.25, q=p+up+vec3(lean.y,0.,-lean.x)*s*.5;
    ribbon(p,q,position.y,(1.4+2.4*r1)*(1.-s*.8)); vJet=vec3(s,r1,k); vFade=smoothstep(0.,.10,t)*smoothstep(1.,.72,t)*smoothstep(700.,1300.,far); }`;
const JET_FRAGMENT = `uniform float time; varying vec3 vJet; varying float vFade, vSide, vFaint;
void main(){ float s=vJet.x, lit=(1.-s)*(.30+.9*exp(-s*3.5))*(.5+vn(vec3(s*5.-time*.8,vJet.z*3.7,2.)))*vFade*vFaint*(1.-vSide*vSide); gl_FragColor=vec4(mix(vec3(1.,.07,.008),vec3(1.6,.34,.05),exp(-s*4.)*(.3+vJet.y))*lit*.8,lit*.4); }`;

export function *createPlasma(group, time) {
    chance(7);   // the same Sun every time
    const foot = [], how = [];
    for (const [yaw, far, lie, half, tall, wide, heat, , apart] of LOOPS) {
        const x = Math.sin(yaw) * far, z = -Math.cos(yaw) * far, a = yaw + lie, c = Math.cos(a) * half, s = Math.sin(a) * half;
        foot.push(new THREE.Vector4(x - c, z - s, x + c, z + s)); how.push(new THREE.Vector4(tall, wide, heat, apart));
    }
    const which = LOOPS.flatMap((loop, i) => Array(loop[7]).fill(i)), loops = threads(which.length, 72, LOOP_VERTEX, LOOP_FRAGMENT, { time, foot: { value: foot }, how: { value: how } });
    loops.geometry.setAttribute('which', new THREE.InstancedBufferAttribute(new Float32Array(which), 1)); loops.renderOrder = 2; group.add(loops); yield;
    const yaw = { value: 0 }, jets = threads(JETS, 7, JET_VERTEX, JET_FRAGMENT, { time, yaw }, i => [i - JETS / 2, 0, 0, 0]), look = new THREE.Vector3(); jets.renderOrder = 3; group.add(jets); yield;
    jets.onBeforeRender = (r, s, camera) => { measure(camera); camera.getWorldDirection(look); yaw.value = Math.atan2(look.x, -look.z); }; loops.onBeforeRender = (r, s, camera) => measure(camera);
}
