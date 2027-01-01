// Mars: a plain of dust under a butter-coloured sky, with a layered mesa, dust devils and a storm far off
import * as THREE from 'three';
import { renderer } from '../scene.js';
import { direction, rad, smooth, terrainNoise } from './detail.js';
import { buildGround } from './land.js';
import { addMoon, addSkyPlanet, buildSky, SKY_OBJECT_DISTANCE } from './sky.js';
import { buildWeather, MARS_STORM } from './weather.js';

const MESA = [-99,-273];

const SKY = `
vec3 worldSky(vec3 ray, float angle) {
    float h=max(ray.y,0.);
    vec3 amber=vec3(.63,.35,.18);
    vec3 col=mix(amber,vec3(.27,.143,.095),1.-exp(-h*3.1));
    float blue=exp(-angle*angle*64.)*.71;
    col=mix(col,vec3(.37,.51,.69),blue);
    col+=vec3(.22,.13,.074)*exp(-angle*3.4);
    vec2 sky=ray.xz/(.32+h);
    float veil=smoothstep(.40,.74,hills(sky*2.8+vec2(time*.018,5.)));
    float stria=noise2(sky*vec2(1.2,7.)+vec2(time*.012,8.));
    col+=vec3(.13,.077,.032)*veil*stria*smoothstep(.025,.24,h);
    return mix(col,vec3(.62,.339,.172),gust*.29*exp(-h*5.));
}
`;

function terrain(x, z) {
    const d = Math.hypot(x, z), local = smooth(12, 135, d);
    const drifts = terrainNoise(x * 0.038 + 8, z * 0.03) * 2.6 + terrainNoise(x * 0.12, z * 0.11) * 0.57;
    const hills = (terrainNoise(x * 0.009 + 9, z * 0.01) * 9 + terrainNoise(x * 0.021, z * 0.024 + 18) * 4) * local;
    const rim = Math.hypot((x + 114) * 0.61, (z + 68) * 0.89);
    const brokenRim = 1 - smooth(25, 66, Math.abs(rim - 367 - terrainNoise(x * 0.018, z * 0.012) * 31));
    const mesa = smooth(0.15, 0.78, brokenRim) * (22 + terrainNoise(x * 0.008 + 18, z * 0.01) * 37);
    const [mx,mz]=MESA;
    const cap=Math.hypot((x-mx)/58,(z-mz)/41)+(terrainNoise(x*.047,z*.048)-.5)*.18;
    const outcrop=(1-smooth(.39,1.14,cap))*8+(1-smooth(.37,.65,cap))*16;
    return drifts + hills + mesa + outcrop - 1.68 - d * d * 0.000005;
}

export default {
    kind: 0, caption: 'On Mars', detail: 'The Sun looks two-thirds as wide as it does from Earth.', tint: 0xa56142,
    readings: ['About −65 °C', '38% of your Earth weight', 'Less than 1% as thick as Earth’s', '24 h 39 min'],
    sunNote: 'Two-thirds as wide as from Earth', sun: direction(-0.28, 0.135), sunSize: rad(0.175), pitch: -0.07, height: 2.65, descent: 155, fov: 51,
    build(world) {
        const { group, landmarks } = world, sky = buildSky(world, SKY), ground = buildGround(world, terrain), { height } = ground, [x, z] = MESA;
        const stormEdge = MARS_STORM.clone(); stormEdge.x -= 27; stormEdge.y = 9;
        const phobos = addMoon(world, 0.27, 0.29, 0.087, 74).position;
        landmarks.push(
            { name: 'Layered mesa', note: 'Erosion left these rock layers standing', position: new THREE.Vector3(x, height(x, z) + 1, z) },
            { name: 'Dust storm', note: 'Can grow to cover the whole planet', position: stormEdge },
            { name: 'Phobos', note: 'Circles Mars three times a day', position: phobos },
            { name: 'Earth', note: 'A bright evening star, as Curiosity saw it', position: addSkyPlanet(group, .23, .142, new THREE.Color(2.1, 2.8, 4.2)) },
        );
        renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
        buildWeather(world, ground);
        return { sky, ground, update(dt, t) { direction(0.27 - Math.sin(t * .028) * .59, 0.29, phobos).multiplyScalar(SKY_OBJECT_DISTANCE); } };
    },
};
