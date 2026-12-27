// lights.js: what is sharp in a constellation: its real stars, the hairlines between them, and everything that flies off it, sparks, water, an arrow.
// There are few enough of these to work them out here and send them to the graphics card every frame. All places are in the scene, not in the figure's frame.

import * as THREE from 'three';
import { catalog } from '../sky-data.js';
import { starDirections, starLook } from '../sky.js';

const raw = m => new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending, ...m });
const pixel = { value: new THREE.Vector2() }, resize = () => pixel.value.set(2 / innerWidth, 2 / innerHeight); addEventListener('resize', resize); resize();
// Quads that are placed by numbers of ours, `size` of them each
function many(most, size, corners, names, material) {
    const geo = new THREE.InstancedBufferGeometry(), data = new THREE.InstancedInterleavedBuffer(new Float32Array(most * size), size); data.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(corners), 3)); geo.setIndex([0, 1, 2, 0, 2, 3]); let at = 0; for (const [name, n] of names) { geo.setAttribute(name, new THREE.InterleavedBufferAttribute(data, n, at)); at += n; }
    geo.instanceCount = 0; const mesh = new THREE.Mesh(geo, raw(material)); mesh.frustumCulled = false; mesh.visible = false;
    let n = 0; return { mesh, begin() { n = 0; }, room: () => n < most, put(a, b, c, d, e, f, g, h, i, j, k, l, m) { if (n >= most) return; const o = n++ * size, q = data.array; q[o] = a; q[o + 1] = b; q[o + 2] = c; q[o + 3] = d; q[o + 4] = e; q[o + 5] = f; q[o + 6] = g; q[o + 7] = h; q[o + 8] = i; q[o + 9] = j; q[o + 10] = k; if (size > 11) { q[o + 11] = l; q[o + 12] = m; } }, end() { geo.instanceCount = n; mesh.visible = n > 0; if (n) { data.clearUpdateRanges(); data.addUpdateRange(0, n * size); data.needsUpdate = true; } } };
}

// --- Stars ---
// Drawn exactly as the sky draws them (js/sky.js), so that one can take the other's place unseen. how: size, glow, how far it has been lit (then it is a jewel: a white-hot point,
// its colour round it, and rays as fine as hairs), and how it flares
export const stars = many(120, 11, [-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], [['centre', 3], ['tint', 3], ['how', 4], ['power', 1]], {
    uniforms: { pixel },
    vertexShader: `precision highp float; uniform vec2 pixel; uniform mat4 modelViewMatrix, projectionMatrix; in vec3 position, centre, tint; in vec4 how; in float power; out vec2 vAt; flat out vec3 vTint; flat out vec4 vHow; flat out float vPower;
void main(){ vTint=tint; vHow=how; vPower=power; float wide=how.z+how.w<.003?(how.y>0.?4.5:2.):min(7.+26.*power*how.z+34.*sqrt(how.w),160.); vAt=position.xy*wide; gl_Position=projectionMatrix*modelViewMatrix*vec4(centre,1.); gl_Position.xy+=vAt*pixel*gl_Position.w; }`,
    fragmentShader: `precision highp float; in vec2 vAt; flat in vec3 vTint; flat in vec4 vHow; flat in float vPower; out vec4 o;
void main(){ float r2=dot(vAt,vAt), r=sqrt(r2), core=exp(-.5*r2/(vHow.x*vHow.x))*(1.-smoothstep(1.5,2.,r)), halo=vHow.y*exp(-r2*.23)*(1.-smoothstep(3.4,4.5,r)), lit=vHow.z, k=vHow.w, p=vPower;
  vec3 c=vTint*(core+halo); if(lit+k>.003){ vec3 deep=vTint/max(max(vTint.r,max(vTint.g,vTint.b)),1e-4), warm=pow(deep,vec3(2.2)), white=mix(deep,vec3(1.),.55); vec2 a=abs(vAt);
    float s=.70+.88*p, wide=2.6+7.5*p, far=1.6+13.*p*p, end=smoothstep(1.,.5,r/(7.+26.*p));
    c=mix(c,white*exp(-.5*r2/(s*s))*(1.15+4.2*p*p),lit)+lit*end*(warm*(exp(-r/wide*2.7)*(.10+.8*p)+exp(-r2/(s*s*5.))*.7*p)+(deep*.7+.3)*(exp(-a.x/far*1.6)*exp(-a.y*a.y*3.)+exp(-a.y/far*1.6)*exp(-a.x*a.x*3.))*1.25*p*p);
    if(k>.003){ float w=sqrt(k), f=2.+13.*w, in1=max(0.,1.-r/(7.+34.*w)); c+=(deep*.6+.4)*k*in1*in1*((exp(-a.x/f*2.2)*exp(-a.y*a.y*2.6)+exp(-a.y/f*2.2)*exp(-a.x*a.x*2.6))*1.1+exp(-r2/(1.+5.*k))*1.7+exp(-r/(2.+9.*w))*.24); } }
  o=vec4(c,1.); }`,
});

// --- Lines and sparks ---
// Each runs from a to b. light: its colour. ends: how bright it is at a and at b, how thick it is, and 1 for something that flies: that is thin at its tail and round at its head, b
export const threads = many(9000, 13, [0, -1, 0, 1, -1, 0, 1, 1, 0, 0, 1, 0], [['a', 3], ['b', 3], ['light', 3], ['ends', 4]], {
    uniforms: { pixel },
    vertexShader: `precision highp float; uniform vec2 pixel; uniform mat4 modelViewMatrix, projectionMatrix; in vec3 position, a, b, light; in vec4 ends; out vec2 vAt; flat out float vLong; flat out vec3 vLight; flat out vec4 vEnds;
void main(){ vec4 p=modelViewMatrix*vec4(a,1.), q=modelViewMatrix*vec4(b,1.); vLight=light; vEnds=ends; vAt=vec2(0.); vLong=0.; gl_Position=vec4(2.,2.,2.,1.); const float near=-4.; if(p.z>near&&q.z>near) return; if(p.z>near) p=mix(q,p,(near-q.z)/(p.z-q.z)); if(q.z>near) q=mix(p,q,(near-p.z)/(q.z-p.z));
  vec4 P=projectionMatrix*p, Q=projectionMatrix*q; vec2 s=P.xy/P.w/pixel, e=Q.xy/Q.w/pixel, d=e-s; float l=length(d); vec2 dir=l>.01?d/l:vec2(1.,0.); float r=ends.z, w=r*2.7, cap=ends.w>.5?w:0.;
  vLong=l/r; vAt=vec2(mix(-cap,l+cap,position.x),position.y*w)/r; vec4 mid=position.x>.5?Q:P; gl_Position=vec4((s+(dir*vAt.x+vec2(-dir.y,dir.x)*vAt.y)*r)*pixel*mid.w,mid.z,mid.w); }`,
    fragmentShader: `precision highp float; in vec2 vAt; flat in float vLong; flat in vec3 vLight; flat in vec4 vEnds; out vec4 o;
void main(){ float x=clamp(vAt.x,0.,vLong), u=vLong>.01?x/vLong:1.; vec2 d=vec2(vEnds.w>.5?vAt.x-x:0.,vAt.y); o=vec4(vLight*mix(vEnds.x,vEnds.y,vEnds.w>.5?u*u:u)*exp(-.5*dot(d,d)),1.); }`,
});

// How the sky draws a star, by its number in the catalogue: colour, size, glow, and its power from 0 to about 1.2
export function lookOf(i) { const s = starLook(i), power = 10 ** (-.14 * catalog[i][2]); return { ...s, power }; }

// --- All the other stars ---
// For the few acts that reach the whole sky. Each of its stars draws a stroke of light: outwards as a wave goes through them, or round a pole, as they all do every night.
// wave: from where, as a direction, and how far it has got, in radians. strong: how strong. fine: how wide it is and how long its strokes, less for a small figure, which you see closer up.
// pole: what they go round, and how long their strokes are. turned: how far they have gone round it. tilt: how far the whole sky has been turned to bring that into the picture
export const heavens = { wave: { value: new THREE.Vector4(0, 0, 1, 0) }, strong: { value: 0 }, pole: { value: new THREE.Vector4(0, 1, 0, 0) }, turned: { value: 0 }, tilt: { value: new THREE.Quaternion() }, fine: { value: 1 }, mesh: null };
{
    const ALONG = 20, geo = new THREE.InstancedBufferGeometry(), at = [], faces = [], ways = new Float32Array(catalog.length * 3), tints = new Float32Array(catalog.length * 3);
    for (let i = 0; i <= ALONG; i++) { at.push(i / ALONG, -1, 0, i / ALONG, 1, 0); if (i) faces.push(i * 2 - 2, i * 2, i * 2 - 1, i * 2 - 1, i * 2, i * 2 + 1); }
    catalog.forEach((_, i) => { starDirections[i].toArray(ways, i * 3); starLook(i).color.toArray(tints, i * 3); });
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(at), 3)); geo.setIndex(faces); geo.setAttribute('way', new THREE.InstancedBufferAttribute(ways, 3)); geo.setAttribute('tint', new THREE.InstancedBufferAttribute(tints, 3)); geo.instanceCount = catalog.length;
    heavens.mesh = new THREE.Mesh(geo, raw({ depthTest: true, uniforms: { pixel, wave: heavens.wave, strong: heavens.strong, pole: heavens.pole, turned: heavens.turned, tilt: heavens.tilt, fine: heavens.fine },
        vertexShader: `precision highp float; uniform vec2 pixel; uniform mat4 viewMatrix, projectionMatrix; uniform vec4 wave, pole, tilt; uniform float strong, turned, fine; in vec3 position, way, tint; out float vAcross; flat out vec3 vTint; out float vAlong;
float hit(vec3 d){ float x=(acos(clamp(dot(d,wave.xyz),-1.,1.))-wave.w)/(.075*fine); return strong*exp(-x*x); }
vec4 at(float t){ vec3 d=way+2.*cross(tilt.xyz,cross(tilt.xyz,way)+tilt.w*way); float a=turned+pole.w*(t-1.); d=d*cos(a)+cross(pole.xyz,d)*sin(a)+pole.xyz*dot(pole.xyz,d)*(1.-cos(a)); d=normalize(d+(d*dot(d,wave.xyz)-wave.xyz)*hit(way)*.05*fine*t); return projectionMatrix*vec4(mat3(viewMatrix)*d*3000.,1.); }
void main(){ float t=position.x, k=hit(way)+min(1.,abs(pole.w)*6.); vAcross=0.; vAlong=t; vTint=tint*(hit(way)*3.2+min(1.,abs(pole.w)*6.)*1.5); gl_Position=vec4(2.,2.,2.,1.); if(k<.01) return; vec4 p=at(t), q=at(t+.05); if(p.w<1.||q.w<1.) return;
  vec2 dir=q.xy/q.w-p.xy/p.w; dir/=pixel; float l=length(dir); dir=l>1e-4?dir/l:vec2(1.,0.); vAcross=position.y*2.6; p.xy+=vec2(-dir.y,dir.x)*vAcross*.62*pixel*p.w; gl_Position=p; }`,
        fragmentShader: 'precision highp float; in float vAcross, vAlong; flat in vec3 vTint; out vec4 o; void main(){ float u=clamp(vAlong,0.,1.); o=vec4(vTint*u*u*exp(-.5*vAcross*vAcross),1.); }' }));
    heavens.mesh.frustumCulled = false; heavens.mesh.visible = false;
}
