// What hangs over every landing: the dome of its sky, the Sun in it, and where rings cross it
import * as THREE from 'three';
import { NOISE } from './detail.js';

const SKY_RADIUS = 14500;
export const SKY_OBJECT_DISTANCE = 9800;
export const RING_OBSERVER = new THREE.Vector3(0, 1.004, 0);   // where you float, in radii of the planet

// The sky samples directions so every object maintains its angular size as you turn.
const SKY_VERTEX = `
varying vec3 vRay;
void main() {
    vRay=position;
    gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
}
`;
const SKY_SUN = `
vec3 sunlight(vec3 ray, float angle) {
    float edge=max(fwidth(angle)*.7,WORLD > 2 ? .00007 : .00019);
    float disc=1.-smoothstep(sunSize-edge,sunSize+edge,angle);
    float limb=sqrt(max(0.,1.-pow(min(angle/sunSize,1.),2.)));
#if WORLD == 1
    vec3 axis=normalize(cross(sunDir,vec3(0,1,0)));
    float arm=atan(dot(ray,axis),dot(ray,cross(axis,sunDir)));
    float rays=.42+.4*noise2(vec2(arm*12.,3.))+.18*sin(arm*19.);
    float corona=exp(-max(0.,angle-sunSize)*130.)*(.13+rays*.18)+exp(-angle*23.)*.044;
    return vec3(1.04,.89,.73)*corona+vec3(9.,8.7,8.2)*disc*(.7+.3*limb);
#elif WORLD == 0
    return vec3(.82,.91,1.15)*(.08*exp(-angle*43.)) + vec3(3.2,3.0,2.7)*disc*(1.-.36*gust);
#elif WORLD == 3 || WORLD == 8
    return vec3(0.);
#elif WORLD == 4
    vec3 vertical=normalize(vec3(0.,1.,0.)-sunDir*sunDir.y);
    float radial=length(vec2(dot(ray,normalize(cross(sunDir,vertical))),dot(ray,vertical)*1.14));
    float warmDisc=(1.-smoothstep(sunSize-edge,sunSize+edge,radial))*step(angle,.04);
    vec3 aureole=vec3(.49,.181,.034)*exp(-angle*14.)+vec3(1.18,.51,.121)*exp(-angle*65.);
    return aureole+vec3(5.7,2.85,.86)*warmDisc;
#elif WORLD > 4
    return vec3(1.,.95,.87)*(.021*exp(-angle*40.)+4.6*disc);
#else
    return vec3(.97,.77,.50)*(.046*exp(-angle*30.)) + vec3(5.,4.5,3.5)*disc;
#endif
}
`;

// glsl has to hold `vec3 worldSky(vec3 ray, float angle)`: what you see that way, `angle` being how far it is from the Sun. `more` are uniforms of your own, declared in glsl.
// disc: a `vec3 sunlight(vec3 ray, float angle)` of your own, for what shines there
export function buildSky({ site, weather, group }, glsl, more = {}, disc = SKY_SUN) {
    const { time, gust, flash } = weather;
    const sky = new THREE.Mesh(new THREE.SphereGeometry(SKY_RADIUS, 36, 22), new THREE.ShaderMaterial({
        defines: { WORLD: site.kind }, side: THREE.BackSide, depthWrite: false,
        uniforms: {
            time, gust, flash, sunDir: { value: site.sun }, sunSize: { value: site.sunSize }, ...more,
        },
        vertexShader: SKY_VERTEX,
        fragmentShader: `
            uniform float time,sunSize,gust,flash;
            uniform vec3 sunDir;
            varying vec3 vRay;
            ${NOISE}
            ${glsl}
            ${disc}
            void main() {
                vec3 ray=normalize(vRay);
                float angle=atan(length(cross(ray,sunDir)),dot(ray,sunDir));
                gl_FragColor=vec4(worldSky(ray,angle)+sunlight(ray,angle),1.);
            }
        `,
    }));
    sky.renderOrder = -10; sky.frustumCulled = false; group.add(sky);
    return sky;
}

// The rings are drawn in the sky shader. Use its plane and observer for the same line of sight.
export function ringDirection(radius, along, normal) {
    return RING_OBSERVER.clone().projectOnPlane(normal).normalize().applyAxisAngle(normal, along)
        .multiplyScalar(radius).sub(RING_OBSERVER).normalize();
}
