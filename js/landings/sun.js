// The Sun: you hover over the photosphere, the layer that gives off the light we see
import * as THREE from 'three';
import { clamp, reducedMotion } from '../helpers.js';
import { direction } from './detail.js';
import { together } from './granules.js';
import { buildSky } from './sky.js';
import { createPlasma } from './sun-plasma.js';
import { createTouch } from './sun-touch.js';
import { createFloor, DEPTH, groundY, ROUND, SPOT } from './sun-floor.js';

// Above it: black, a thin red glow where the air of the Sun begins, and the corona
const SKY = `
vec3 worldSky(vec3 ray, float angle) {
    // dip: how far below straight ahead the horizon lies, in radians
    float dip=atan(sqrt(2.*(${DEPTH}.+max(cameraPosition.y,0.))/${ROUND}.)), h=max(asin(clamp(ray.y,-1.,1.))+dip,0.), az=atan(ray.x,-ray.z);
    vec3 col=vec3(.42,.036,.006)*exp(-h*46.)+vec3(.060,.0085,.0022)*exp(-h*9.);
    float streamers=.35+.65*noise2(vec2(az*2.3+9.,2.))*noise2(vec2(az*9.,h*1.5+9.))*2.;
    return col+vec3(.022,.0070,.0034)*streamers*exp(-h*2.6);
}
`;

export default {
    kind: 8, clouds: true, caption: 'Above the Sun', detail: 'Each bright grain is a bubble of hot gas about as wide as France.', tint: 0xff9a3c,
    readings: ['About 5,500 °C at the surface', 'About 28 times your Earth weight', 'None. Glowing hydrogen and helium', 'About 25 Earth days at its equator'],
    sun: new THREE.Vector3(0, -1, 0), sunSize: 0, pitch: -.12, minPitch: -.95, height: 0, way: { from: 1500, glide: 1.1, eye: 60, air: { lit: [2.2, 1.05, .34], deep: [1.3, .46, .10] } }, fov: 53,
    *build(world) {
        world.landmarks.length = 0;   // the Sun is not in its own sky
        const sky = buildSky(world, SKY); yield;
        const floor = yield* createFloor(world.group, world.time);
        yield* createPlasma(world.group, world.time);
        const touch = yield* createTouch(world.group, floor.uniforms);
        together(world.group.children); yield* floor.granules.begin();
        world.landmarks.push(
            { name: 'Sunspot', note: 'Cooler and darker, where magnetism holds back the heat', position: new THREE.Vector3(SPOT.x, groundY(SPOT.x, SPOT.y), SPOT.y) },
            { name: 'Prominence', note: 'A loop of glowing gas, many times wider than Earth', direction: direction(.40, .20) },
            { name: 'Spicules', note: 'Jets of gas shooting up from the surface', direction: direction(-.47, -.085) },
        );
        const heard = { rub: 0, thumps: 0, force: 0 }; let flare = 0;
        return { sky, heard, draws: ray => ray.y < -.1, update(dt) {
            floor.granules.update(dt * (reducedMotion ? .2 : 1));
            const was = flare, { touching, speed } = world.finger; flare = touch(dt, world.finger); world.weather.flash.value = Math.max(0, flare); world.weather.gust.value = Math.max(0, -flare);   // for the sound: the flare, and the field winding up
            if (flare > 0 && was <= 0) { heard.thumps++; heard.force = 1; } heard.rub = touching ? .6 * clamp(speed / 1.6) ** .6 : 0;
        } };
    },
};
