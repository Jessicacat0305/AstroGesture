// Jupiter: you float above its belts, with the Great Red Spot ahead
import * as THREE from 'three';
import { direction, rad } from './detail.js';
import { GIANT_SKY } from './giants.js';
import { addMoon, buildSky, ringDirection, RING_OBSERVER } from './sky.js';
import { buildWeather } from './weather.js';

const RING_NORMAL = new THREE.Vector3(-.24,.73,.64).normalize(), RED_SPOT = new THREE.Vector3(255, -105, -985), OVAL = new THREE.Vector3(-310,-105,-802), CLOUD_DEPTH = 105;

export default {
    kind: 5, clouds: true, caption: 'Above Jupiter', detail: 'Its bands are clouds of ammonia and water.', tint: 0xc3926c,
    readings: ['About −110 °C at the cloud tops', 'About 240% of your Earth weight', 'Winds reach about 600 km/h in major storms', '9 h 56 min'],
    sunNote: 'About one-fifth as wide as from Earth', sun: direction(-.33,.17), sunSize: rad(.051), pitch: -.11, minPitch: -.5, height: 0, way: { from: 1470, glide: 1.1, eye: 60, air: { lit: [1.25, .98, .72], deep: [.42, .26, .17], blaze: [2.6, 1.0, .75] } }, fov: 53,
    build(world) {
        const { landmarks } = world, sky = buildSky(world, GIANT_SKY, { cloudDepth: { value: CLOUD_DEPTH }, stormCenter: { value: RED_SPOT }, whiteOval: { value: OVAL }, ringNormal: { value: RING_NORMAL }, ringObserver: { value: RING_OBSERVER } });
        landmarks.push(
            { name: 'Great Red Spot', note: 'Jupiter’s long-lived storm', position: RED_SPOT },
            { name: 'White oval', note: 'A pale high-pressure storm', position: OVAL },
            { name: 'Main ring', note: 'A faint sheet of dust', direction: ringDirection(1.76, .015, RING_NORMAL) },
            { name: 'Io', note: 'The most volcanically active world', position: addMoon(world, .15, .245, .247, 41, 0xffe5ae).position },
            { name: 'Europa', note: 'An ocean beneath ice', position: addMoon(world, .40, .165, .143, 79, 0xe5edf2).position },
        );
        buildWeather(world);
        return { sky };
    },
};
