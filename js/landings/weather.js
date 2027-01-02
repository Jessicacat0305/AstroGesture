// What the air does where you land: its wind, its gusts and its lightning, and the ice that streams past you above the clouds
import * as THREE from 'three';
import { mix, reducedMotion } from '../helpers.js';
import { randomFrom, smooth } from './detail.js';

// By the kind of place. The winds of the giants are slowed down to suit the view from among the clouds.
// buffet, bob: how hard a gust shakes you, and how far the air rocks you (js/surface.js). crystal: the colour of the ice in it
const WIND = {
    0: { speed: 1.45, gustSpeed: 9, gustEvery: [15, 25], buffet: .0036 },   // Mars
    2: { speed: 27, bob: .19, crystal: 0xffebcf, flashEvery: [6, 12] },     // Saturn, ammonia ice
    4: { speed: 3.2 },                                                      // Earth, onshore
    5: { speed: 16, bob: .16, crystal: 0xffeeee, flashEvery: [6, 12] },     // Jupiter, ammonia ice
    6: { speed: 0, bob: .13 },                                              // Uranus
    7: { speed: 35, bob: .22, crystal: 0xc2dcff },                          // Neptune, methane ice
};
const CALM = { speed: 0 };   // Mercury and the Sun have no air, and that of Venus hardly stirs near the ground

export function createWeather(site, time) {
    const wind = WIND[site.kind] ?? CALM;
    return {
        wind, time, gust: { value: 0 }, travel: { value: 0 }, flash: { value: 0 },
        reset() {
            this.rand = randomFrom(1923 + site.kind);
            this.next = wind.gustEvery ? 1.15 : 2.1;
            this.travel.value = 0;
            this.gust.value = this.flash.value = 0;
            this.frozen = false;
        },
    };
}

export function updateWeather(weather, dt) {
    const { wind, time, gust, travel, flash } = weather;
    if (reducedMotion) {
        if (!weather.frozen) weather.move?.();
        weather.frozen = true;
        return;
    }
    const age = time.value - weather.next;
    const interval = wind.gustEvery ?? wind.flashEvery;
    if (interval && age > (wind.gustEvery ? 5 : 1)) weather.next += mix(...interval, weather.rand());
    if (wind.gustEvery) gust.value = smooth(0, 1.25, age) * (1 - smooth(2.1, 5, age));
    if (wind.flashEvery && age >= 0 && age < 1) {
        flash.value = Math.exp(-age * 14) * (1 - Math.exp(-age * 105))
            + Math.exp(-Math.abs(age - .16) * 25) * .38;
    } else {
        flash.value = 0;
    }
    travel.value += dt * (wind.speed + (wind.gustSpeed ?? 0) * gust.value);
    weather.move?.();
}

// Crystals of ice, which the wind carries past you
export function passingGrains(group, weather, renderHeight) {
    const rand = randomFrom(80), count = 135;
    const seeds = Float32Array.from({length: count * 3}, rand);
    const geometry = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(seeds, 3));
    const points = new THREE.Points(geometry, new THREE.ShaderMaterial({
        uniforms: {
            time: weather.time, travel: weather.travel, renderHeight,
            tint: { value: new THREE.Color(weather.wind.crystal) },
        },
        transparent: true, depthWrite: false,
        vertexShader: `
            uniform float travel,time,renderHeight;
            varying float vFade,vGlint;
            void main(){
                vec3 s=position;
                float path=fract(s.x+travel*mix(.74,1.25,s.z)/42.);
                float x=(path-.5)*42.;
                vec3 p=vec3(x,(s.y-.57)*11.+sin(time*.8+s.z*15.)*.67,(s.z-.5)*37.-x*.29);
                vec4 view=viewMatrix*vec4(p,1.);
                float distanceToEye=length(view.xyz);
                gl_Position=projectionMatrix*view;
                gl_PointSize=clamp(mix(.013,.036,s.y)*renderHeight*projectionMatrix[1][1]/max(1.,-view.z),1.35,5.2);
                vGlint=pow(.5+.5*sin(time*mix(2.,7.,s.y)+s.x*91.),4.);
                vFade=.59*smoothstep(1.7,4.,distanceToEye)*(1.-smoothstep(13.,25.,distanceToEye))
                    *smoothstep(0.,.10,path)*(1.-smoothstep(.90,1.,path));
            }
        `,
        fragmentShader: `
            uniform vec3 tint;
            varying float vFade,vGlint;
            void main(){
                vec2 p=gl_PointCoord*2.-1.;
                float r=dot(p,p);
                float alpha=(1.-smoothstep(.04,1.,r))*vFade;
                gl_FragColor=vec4(tint*(.85+vGlint*1.55),alpha*(.40+.60*vGlint));
            }
        `,
    }));
    points.frustumCulled = false;
    points.renderOrder = 5;
    group.add(points);
}
