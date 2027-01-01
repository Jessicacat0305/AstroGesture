// Neptune: you float in the fastest winds there are, above its blue deck
import * as THREE from 'three';
import { direction, rad } from './detail.js';
import { GIANT_SKY } from './giants.js';
import { addMoon, buildSky } from './sky.js';
import { buildWeather } from './weather.js';

const DARK_SPOT = new THREE.Vector3(204, -112, -805), CLOUD_DEPTH = 112;

export default {
    kind: 7, clouds: true, caption: 'Above Neptune', detail: 'Neptune has the fastest planetary winds in the solar system.', tint: 0x466ab2,
    readings: ['About −200 °C', 'About 110% of your Earth weight', 'Winds up to about 2,100 km/h', '16 h 6 min'],
    sunNote: 'About 1/30 as wide as from Earth', sun: direction(-.32,.13), sunSize: rad(.0088), pitch: -.08, minPitch: -.5, height: 0, way: { from: 1390, glide: 1.1, eye: 60, air: { lit: [.62, .86, 1.35], deep: [.09, .18, .46], blaze: [1.6, 1.4, 2.1] } }, fov: 53,
    build(world) {
        const sky = buildSky(world, GIANT_SKY, { cloudDepth: { value: CLOUD_DEPTH }, stormCenter: { value: DARK_SPOT } });
        world.landmarks.push(
            { name: 'Great Dark Spot', note: 'Storm seen by Voyager 2 in 1989', position: DARK_SPOT },
            { name: 'Triton', note: 'Orbits opposite Neptune’s spin', position: addMoon(world, .23, .255, .194, 96, 0xe6d5e0).position },
        );
        buildWeather(world);
        return { sky };
    },
};
