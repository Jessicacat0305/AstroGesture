// Mercury: craters and a great scarp under a black sky, for there is no air at all
import * as THREE from 'three';
import { renderer } from '../scene.js';
import { starMap } from '../bodies.js';
import { mix } from '../helpers.js';
import { direction, rad, randomFrom, smooth, TAU, terrainNoise } from './detail.js';
import { buildGround, FRESH_CRATERS } from './land.js';
import { addSkyPlanet, buildSky } from './sky.js';
import { buildWeather } from './weather.js';

const SCARP = [28,-330];

const SKY = `
uniform sampler2D stars;
vec3 worldSky(vec3 ray, float angle) {
    vec2 st=vec2(atan(ray.z,ray.x)*.1591549+.5, asin(ray.y)*.3183099+.49);
    vec3 col=texture2D(stars,st).rgb*.19;
    // Sparse pinpoints over the dim Milky Way.
    vec2 cells=st*vec2(640.,320.), cell=floor(cells);
    float seed=hash21(cell);
    vec2 center=.22+.56*vec2(hash21(cell+23.6),hash21(cell-53.2));
    float d=length(fract(cells)-center);
    float starsAt=step(.973,seed)*exp(-d*d*180.)*pow(seed,15.);
    return col+mix(vec3(.47,.61,.8),vec3(.8,.67,.54),hash21(cell+11.))*starsAt*.64;
}
`;

function makeTerrain() {
    const rand = randomFrom(1948);
    const craters = [[-11, -31, 11, 0.98], ...FRESH_CRATERS.map(c => [...c,1]), [52, -103, 26, 1], [-61, -121, 35, 0.68]];
    for (const [count, area, small, large] of [[21, 34, .44, 1.8], [64, 125, 1.4, 13], [43, 410, 10, 47], [31, 1420, 24, 155]]) {
        for (let i = 0; i < count; i++) {
            const a = rand() * TAU, d = mix(11, area, Math.sqrt(rand()));
            craters.push([Math.cos(a) * d, Math.sin(a) * d, mix(small, large, rand() ** 2), mix(0.44, 1, rand())]);
        }
    }
    // The ground is built a row at a time, so only check the craters that reach the current row.
    // Same heights as checking all of them, about ten times quicker (landing on Mercury used to stall).
    let rowZ = NaN, near = craters;
    return (x, z) => {
        if (z !== rowZ) { rowZ = z; near = craters.filter(([, cz, r]) => { const dz = (z - cz) / r; return dz * dz <= 2.8; }); }
        const d = Math.hypot(x, z);
        let y = (terrainNoise(x * .032 + 17, z * .032 + 6) - .5) * 2.7 + terrainNoise(x * .16, z * .16) * .45;
        y += (terrainNoise(x * .003 + 2, z * .003 + 5) - .41) * smooth(18, 190, d) * 24;
        for (const [cx, cz, r, sharp] of near) {
            const dx = (x - cx) / r, dz = (z - cz) / r, q = dx * dx + dz * dz;
            if (q > 2.8) continue;
            const u = Math.sqrt(q) + (terrainNoise(dx * 4.2 + cx, dz * 4.2 + cz) - .5) * .083;
            const bowl = (1 - smooth(.42, .99, u)) * -.235;
            const lip = Math.exp(-((u - 1) ** 2) * 105) * .100;
            const ejecta = (1 - smooth(1, 1.65, u)) * smooth(.90, 1.05, u) * .035;
            y += (bowl + lip + ejecta) * r * sharp;
        }
        const [sx,sz]=SCARP, along=x-sx;
        const bend=-2.50*along*Math.exp(-((along/118)**2));
        const face=sz+bend+.23*along+Math.sin(along*.021)*8+Math.sin(along*.049)*2;
        const above=face-z;
        const length=1-smooth(130,290,Math.abs(along));
        const rise=.78*smooth(-8,41,above)+.22*smooth(-25,71,above);
        const step=rise*(1-smooth(76,285,above));
        return y + step*length*(32+terrainNoise(x*.024+7,z*.021)*8) - d * d * .000009;
    };
}

export default {
    kind: 1, caption: 'On Mercury', detail: 'The Sun looks 2.6 times as wide as it does from Earth.', tint: 0x211f24,
    readings: ['430 °C in sunlight, −180 °C at night', '38% of your Earth weight', 'No air at all', '176 Earth days from one sunrise to the next'],
    sunNote: '2.6 times as wide as from Earth', sun: direction(0.49, 0.135), sunSize: rad(0.69), pitch: -0.13, height: 5.3, way: { from: 185, glide: 1.1 }, fov: 49,
    build(world) {
        const { group, landmarks } = world, sky = buildSky(world, SKY, { stars: { value: starMap } }), ground = buildGround(world, makeTerrain()), { height } = ground, [x, z] = SCARP;
        landmarks.push(
            { name: 'Discovery Rupes', note: 'A scarp formed as Mercury contracted', position: new THREE.Vector3(x, height(x, z - 26), z - 26) },
            { name: 'Venus', position: addSkyPlanet(group, -.29, .22, new THREE.Color(3.8, 3.55, 3.3)) },
            { name: 'Earth', position: addSkyPlanet(group, -.71, .15, new THREE.Color(2.0, 2.5, 3.5)) },
        );
        renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
        buildWeather(world, ground);
        return { sky, ground };
    },
};
