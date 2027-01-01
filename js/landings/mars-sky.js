// What hangs over Mars at the end of the afternoon, and what you see if you hold still on it (js/landings/lens.js):
// the Sun, with Phobos crossing it; Phobos itself, lit by the Sun on one side and by Mars all over; and Earth, the evening star, with its Moon beside it
import * as THREE from 'three';
import { mix, reducedMotion } from '../helpers.js';
import { direction, NOISE, rad, smooth, STONE_NOISE, TAU } from './detail.js';
import { lens } from './lens.js';
import { buildSky, SKY_OBJECT_DISTANCE } from './sky.js';
import { ball } from './stones.js';

const SKY = `uniform vec3 near;   // how close you have come to the Sun, to Earth and to Phobos: then it gets darker round them
vec3 worldSky(vec3 ray,float angle){ vec3 col=air(ray,angle); float h=max(ray.y,0.), yaw=atan(ray.x,-ray.z);
  // A storm far off on the right: a wall of dust higher than any mountain here, with the Sun on its side
  if(h<.17&&yaw>.42&&yaw<2.2){ float x=yaw*9.-time*.003, top=.118*smoothstep(.46,.86,yaw)*smoothstep(2.2,1.5,yaw)*(.55+.62*hills(vec2(x*.55,3.)))+.022*(hills(vec2(x*2.1,h*34.+time*.008))-.5)+.006*(noise2(vec2(x*9.,h*130.-time*.02))-.5);
    vec2 b=vec2(x*1.25,h*24.-time*.005); float n=hills(b), lit=clamp(.44+2.9*(n-hills(b+vec2(-.20,.17))),0.,1.), high=clamp(h/max(top,.001),0.,1.);
    col=mix(col,mix(mix(vec3(.27,.135,.070),vec3(.92,.54,.29),lit*(.30+.70*high)),col,.38+.34*(1.-high)),smoothstep(0.,.010,top-h)); }
  // High, thin clouds of ice, which shimmer like the inside of a shell near the Sun. Curiosity has seen them at dusk
  vec2 q=ray.xz/(h+.16); q=vec2(q.x*.94+q.y*.34,q.y*.94-q.x*.34)*vec2(.55,1.25)+vec2(time*.006,0.); vec2 w=vec2(hills(q*1.3+4.),hills(q*1.1+19.)); float veil=hills(q*1.7+w*1.9), thread=hills(q*vec2(2.2,8.)+w*4.1+7.);
  float ice=smoothstep(.46,.78,veil*.72+thread*.34)*smoothstep(.03,.22,h); vec3 pearl=.5+.5*cos(6.2831853*(angle*3.4+veil*1.5+vec3(.02,.35,.62)));
  col+=ice*(vec3(.20,.17,.15)+mix(vec3(.5),pearl,.55)*vec3(.34,.36,.40)*exp(-angle*3.)); return col*mix(1.,.010,near.x)*mix(1.,.07,near.y)*mix(1.,.13,near.z); }`;

// The Sun, with spots on it, and the evening star
const LIGHTS = `uniform vec3 home;
float spot(vec2 q,vec2 at,float size){ vec2 d=(q-at)*vec2(1.,1.2); float r=length(d)/size+.22*(noise2(q*190.)-.5); return 1.-.30*(1.-smoothstep(.86,1.04,r))-.52*(1.-smoothstep(.36,.50,r)); }
vec3 star(vec3 ray,float dot_){ vec3 d=ray-home; vec3 side=normalize(cross(home,vec3(0.,1.,0.))), up=cross(side,home); vec2 p=vec2(dot(d,side),dot(d,up)), lit=normalize(vec2(dot(sunDir-home,side),dot(sunDir-home,up))); float r=length(p);
  float big=max(4.26e-5,dot_*1.25), day=mix(1.,smoothstep(-.18,.50,dot(p,lit)/big),near.y); vec2 q=p/big*1.5;
  vec3 col=mix(mix(vec3(.10,.30,.95),vec3(.34,.44,.22),smoothstep(.56,.64,hills(q+3.))*near.y*.7),vec3(1.5),smoothstep(.46,.72,hills(q*vec2(1.3,2.6)+9.))*mix(.5,1.,near.y));
  col=mix(vec3(2.1,2.9,4.4),col*2.1,near.y)*(1.-smoothstep(big-dot_*.8,big+dot_*.8,r))*day+vec3(.30,.50,1.)*(.22*exp(-r/(dot_*3.2))+.05*exp(-r/(dot_*11.)))*mix(1.,1.3,near.y);
  vec2 m=p-vec2(-1.12e-3,4.6e-4); r=length(m); big=max(1.16e-5,dot_*.95); return col+near.y*vec3(.92,.86,.78)*((1.-smoothstep(big-dot_*.7,big+dot_*.7,r))*smoothstep(-.3,.5,dot(m,lit)/big)+.07*exp(-r/(dot_*2.6))); }
vec3 sunlight(vec3 ray,float angle){ float dot_=fwidth(angle)*.8, edge=max(dot_,.00002), r=angle/sunSize, mu=sqrt(max(0.,1.-r*r)), disc=1.-smoothstep(sunSize-edge,sunSize+edge,angle); vec3 dd=fwidth(ray);
  vec3 far=vec3(.82,.91,1.15)*(.08*exp(-angle*43.))+vec3(3.2,3.0,2.7)*disc*(1.-.36*gust), col=far;
  if(near.x>0.){ vec3 side=normalize(cross(sunDir,vec3(0.,1.,0.))); vec2 q=vec2(dot(ray-sunDir,side),dot(ray-sunDir,cross(side,sunDir)))/sunSize;
    float marks=spot(q,vec2(-.34,.31),.066)*spot(q,vec2(-.235,.34),.032)*spot(q,vec2(-.28,.30),.016)*spot(q,vec2(.46,-.27),.050)*spot(q,vec2(.545,-.24),.024)*spot(q,vec2(.12,.52),.018)
      *(1.+.16*(noise2(q*52.)*.6+noise2(q*23.+5.)*.4-.5)+.30*smoothstep(.55,.95,r)*smoothstep(.56,.80,hills(q*5.+3.)));
    vec3 through=vec3(1.30,1.02,.70)*pow(vec3(max(mu,.03)),vec3(.36,.52,.80))*disc*marks+vec3(.070,.062,.060)*exp(-max(0.,r-1.)*3.4)*(1.-disc); col=mix(far,through,near.x); }
  float g=dot(ray-home,ray-home); if(g<.0016) col+=star(ray,max(dd.x,max(dd.y,dd.z))*.75); return col; }`;

// Phobos: a dark, battered rock, 27 km long, with one crater a third as wide as itself. In front of it is the same air as in front of everything else up there
const MOON = look => ({
    vertexShader: 'varying vec3 vAt, vOn, vLocal; void main(){ vLocal=position; vOn=mat3(modelMatrix)*normal; vec4 w=modelMatrix*vec4(position,1.); vAt=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }',
    fragmentShader: `uniform float time, sunSize, gust; uniform vec3 sunDir; varying vec3 vAt, vOn, vLocal; ${NOISE}${STONE_NOISE}${look}${SKY}
        void main(){ vec3 ray=normalize(vAt-cameraPosition), n=normalize(vOn), p=vLocal; float fine=stoneNoise(p*17.), pits=smoothstep(.60,.80,stoneNoise(p*9.+4.)), groove=sin(dot(p,vec3(5.,29.,9.))+3.*stoneNoise(p*2.3));
        n=normalize(n+.22*(vec3(stoneNoise(p*11.+2.),fine,stoneNoise(p*11.+8.))-.5)+.05*groove*vec3(0.,1.,0.)); float lit=max(0.,dot(n,sunDir));
        vec3 rock=vec3(.60,.50,.42)*(.72+.42*stoneNoise(p*3.1))*(1.-.35*pits)*(.86+.28*fine);
        gl_FragColor=vec4(worldSky(ray,atan(length(cross(ray,sunDir)),dot(ray,sunDir)))+rock*(mix(.9,2.3,near.z)*lit*vec3(1.,.93,.84)+mix(.0,.085,near.z)*vec3(1.,.62,.40)*(.6-.4*n.y))*(1.-near.x),1.); }`,
});
function battered() {
    const shape = ball(15), at = shape.attributes.position, v = new THREE.Vector3(), holes = [[.62, .18, .76, .60, .20]];
    for (let i = 0; i < 26; i++) { const y = Math.sin(i * 7.31) * .95, a = i * 2.399, r = Math.sqrt(1 - y * y); holes.push([Math.cos(a) * r, y, Math.sin(a) * r, mix(.09, .30, Math.abs(Math.sin(i * 3.7)) ** 2), .06]); }
    for (let i = 0; i < at.count; i++) {
        v.fromBufferAttribute(at, i).normalize(); let r = 1 + .05 * Math.sin(v.x * 3.1 + 1) * Math.sin(v.y * 2.7 + 2) + .05 * Math.sin(v.z * 4.3 + v.x * 2.2);
        for (const [x, y, z, wide, deep] of holes) { const d = Math.acos(Math.min(1, v.x * x + v.y * y + v.z * z)) / wide; if (d < 2) r += deep * (wide / .6) * (d < 1 ? .30 - 1.1 * (1 - d * d) : .30 * Math.exp(-(((d - 1) / .22) ** 2))); }
        at.setXYZ(i, v.x * r * 1.14, v.y * r * .92, v.z * r * 1.3);
    }
    shape.computeVertexNormals(); return shape;
}

const PHOBOS = rad(.087), FAR = SKY_OBJECT_DISTANCE;
// look: what the air is like, as GLSL (js/landings/mars.js)
export function marsSky(world, look) {
    const { site, group, landmarks } = world, there = look.replace(/\bsun\b/g, 'sunDir'), near = { value: new THREE.Vector3() }, home = direction(.06, .205);
    const sky = buildSky(world, there + SKY, { near, home: { value: home } }, LIGHTS);
    const moon = new THREE.Mesh(battered(), new THREE.ShaderMaterial({ uniforms: sky.material.uniforms, ...MOON(there) })); moon.scale.setScalar(Math.tan(PHOBOS) * FAR); moon.rotation.set(.35, .5, .42); moon.frustumCulled = false; moon.renderOrder = -9; group.add(moon);
    const toMoon = new THREE.Vector3(), side = new THREE.Vector3().crossVectors(site.sun, new THREE.Vector3(0, 1, 0)).normalize(), up = new THREE.Vector3().crossVectors(side, site.sun);
    const sun = { direction: site.sun, wide: .84 }, earth = { direction: home, wide: .22 }, rock = { direction: toMoon, wide: .46 };
    landmarks[0].size = site.sunSize;
    const name = { name: 'Phobos', note: 'Circles Mars three times a day', direction: new THREE.Vector3(), size: 0 };
    landmarks.push(name, { name: 'Earth', note: 'A bright evening star, as Curiosity saw it', direction: home, size: 4.3e-5 });
    const START = -2.1, OVER = 1.9, SPEED = .5, AGAIN = 5;   // in radii of the Sun, and seconds
    let along = START, which = 1;
    return { sky, wonders: [sun, earth, rock], update(dt, t) {
        near.value.set(sun.near ?? 0, earth.near ?? 0, rock.near ?? 0);
        // While you look at the Sun, Phobos goes across it. Otherwise it is on its way from the west to the east, faster than Mars turns
        const crossing = lens.open > .12 && near.value.x > 0 || lens.open > .12 && along > START; if (!crossing) { along = START; which = 1; }
        if (crossing) {
            if (reducedMotion) along = .35; else if (near.value.x > .9 || along > START) along += dt * SPEED; if (along > OVER + AGAIN * SPEED) { along = START; which = -which; }
            const tilt = .34 * which, off = .24 * which, u = Math.min(along, OVER), x = u * Math.cos(tilt) - off * Math.sin(tilt), y = u * Math.sin(tilt) + off * Math.cos(tilt);
            toMoon.copy(site.sun).addScaledVector(side, x * site.sunSize).addScaledVector(up, y * site.sunSize).normalize();
            name.direction.copy(site.sun).addScaledVector(up, y * site.sunSize).normalize(); name.size = site.sunSize; name.hidden = Math.abs(u) > 1.5; moon.visible = Math.abs(u) < 1.62;   // its name stands beside the Sun
        } else { direction(.37 + .5 * (1 - Math.cos(t * .005)), .268, toMoon); name.direction.copy(toMoon); name.size = PHOBOS * 1.35; name.hidden = false; moon.visible = true; }
        moon.position.copy(toMoon).multiplyScalar(FAR).add(sky.position);
    } };
}
