// coast-moon.js — the Moon over Earth's coast, two days old: a thin crescent, and on its dark side the light that Earth throws up to it. Hold still on it and you see its seas and craters (js/landings/lens.js).
import * as THREE from 'three';
import { loadColor } from '../helpers.js';
import { brief } from '../shaders.js';
import { skyDirection } from '../sky.js';
import { listed } from './bake.js';
import { AIR, CLOUDS, MOON_SIZE } from './coast.js';
import { NOISE } from './detail.js';
import { SKY_OBJECT_DISTANCE } from './sky.js';

const EDGE = 1.08;   // the square it is drawn on is a little wider than the Moon
const FACE = `uniform float clock, near, night; uniform sampler2D map, relief; uniform vec3 sun, lit; varying vec2 vOn; varying vec3 vAt; ${NOISE}${AIR}${CLOUDS}
vec2 at(vec3 p){ return vec2(.5+atan(p.x,p.z)/6.2831853,.5+asin(clamp(p.y,-1.,1.))/3.14159265); }
void main(){ float r2=dot(vOn,vOn), wide=fwidth(length(vOn)), disc=1.-smoothstep(1.-wide,1.+wide,sqrt(r2)); if(disc<=0.) discard;
  // It always shows us the same face, which is the middle of the map. Its mountains stand out where the Sun is low over them
  vec3 n=vec3(vOn,sqrt(max(1.-r2,0.))), e=normalize(vec3(n.z,0.,-n.x)+1e-5), u=cross(n,e), ground=pow(texture2D(map,at(n)).rgb,vec3(1.25)); float w=max(.0022,wide);
  vec2 s=vec2(texture2D(relief,at(n+e*w)).r-texture2D(relief,at(n-e*w)).r,texture2D(relief,at(n+u*w)).r-texture2D(relief,at(n-u*w)).r)/(2.*w);
  vec3 m=normalize(n-(e*s.x+u*s.y)*.055), ray=normalize(vAt-cameraPosition); float i=max(dot(m,lit),0.), day=i/(i+n.z*.6+.12)*smoothstep(-.035,.03,dot(n,lit));
  vec3 col=ground*(day*vec3(2.5,2.4,2.2)*mix(1.+night*1.6,1.1+1.9*night,near)+(.55+.45*max(m.z,0.))*vec3(.070,.098,.135)*night*mix(.55,2.1,near))*exp(-.05/(max(ray.y,.01)+.03));
  vec4 cloud=clouds(ray); float dark=mix(1.,.42,near*night); gl_FragColor=vec4(mix(air(ray)*dark+col,cloud.rgb*dark,cloud.a*smoothstep(0.,.05,ray.y)*mix(1.,.35,near)),disc); }`;

// Gives back a function that hangs it in the sky: towards `way`, when the sky has turned to `toSky`
export function hangMoon(group, looks, sun) {
    const data = listed(loadColor('./textures/moon_relief.webp', true)); data.colorSpace = THREE.NoColorSpace; data.format = THREE.RedFormat;
    const uniforms = { ...looks, sun: { value: sun }, lit: { value: new THREE.Vector3() }, map: { value: listed(loadColor('./textures/moon.webp', true)) }, relief: { value: data } };
    const moon = new THREE.Mesh(new THREE.PlaneGeometry(2 * EDGE, 2 * EDGE), new THREE.ShaderMaterial({ uniforms, transparent: true, depthWrite: false, fragmentShader: brief(FACE),
        vertexShader: 'varying vec2 vOn; varying vec3 vAt; void main(){ vOn=position.xy; vec4 w=modelMatrix*vec4(position,1.); vAt=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }' }));
    moon.scale.setScalar(Math.tan(MOON_SIZE) * SKY_OBJECT_DISTANCE); moon.renderOrder = 1; moon.frustumCulled = false; group.add(moon);
    const NORTH = skyDirection(270, 66.56), right = new THREE.Vector3(), up = new THREE.Vector3(), to = new THREE.Vector3(), turn = new THREE.Matrix4();   // the Moon stands upright on the path of the planets
    return (way, toSky) => {
        to.copy(way).negate(); right.crossVectors(up.copy(NORTH).applyQuaternion(toSky), to).normalize(); up.crossVectors(to, right);
        moon.position.copy(way).multiplyScalar(SKY_OBJECT_DISTANCE); moon.quaternion.setFromRotationMatrix(turn.makeBasis(right, up, to)); uniforms.lit.value.set(sun.dot(right), sun.dot(up), sun.dot(to));
    };
}
