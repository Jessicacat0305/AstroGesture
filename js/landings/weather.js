// Surface weather uses local scene units. Giant wind speeds are scaled for the view from the clouds.
import * as THREE from 'three';
import { mix, reducedMotion } from '../helpers.js';
import { NOISE, randomFrom } from './detail.js';

const WIND = {
    0: { speed: 1.45, gustSpeed: 9.0, gustEvery: [15, 25], buffet: .0036 }, // Mars
    1: { speed: 0 },                                                     // Mercury
    2: { speed: 27, bob: .19, crystal: 0xffebcf, mist: [.97, .77, .54], flashEvery: [6, 12] }, // Saturn, ammonia ice
    3: { speed: .72 },                                                   // Venus, at ground level
    4: { speed: 3.2 },                                                   // Earth, onshore
    5: { speed: 16, bob: .16, crystal: 0xffeeee, mist: [.95, .81, .73], flashEvery: [6, 12] }, // Jupiter, ammonia ice
    6: { speed: 10, bob: .13, crystal: 0xcbf0ed, mist: [.61, .84, .86] }, // Uranus, methane ice
    7: { speed: 35, bob: .22, crystal: 0xc2dcff, mist: [.53, .71, 1.02] }, // Neptune, methane ice
    8: { speed: 0 },                                                     // Sun, magnetic activity below
};

export const MARS_STORM = new THREE.Vector3(147, 36, -330);
const smooth = (x, a, b) => THREE.MathUtils.smoothstep(x, a, b);
const wrap = THREE.MathUtils.euclideanModulo;

export function createWeather(site, time) {
    const wind = WIND[site.kind];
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
    if (wind.gustEvery) gust.value = smooth(age, 0, 1.25) * (1 - smooth(age, 2.1, 5));
    if (wind.flashEvery && age >= 0 && age < 1) {
        flash.value = Math.exp(-age * 14) * (1 - Math.exp(-age * 105))
            + Math.exp(-Math.abs(age - .16) * 25) * .38;
    } else {
        flash.value = 0;
    }
    travel.value += dt * (wind.speed + (wind.gustSpeed ?? 0) * gust.value);
    weather.move?.();
}

const CARD_VERTEX = `
varying vec2 vUv;
varying vec3 vWorld;
varying float vFade,vSeed;
attribute vec2 cloudData;
void main(){
    vec3 p=(modelMatrix*instanceMatrix*vec4(position,1.)).xyz;
    vUv=uv;
    vWorld=p;
    vFade=cloudData.x;
    vSeed=cloudData.y;
    gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
}
`;

function mistCards(group, weather, count, color, fragment, order) {
    const geometry = new THREE.PlaneGeometry(2, 2);
    const data = new THREE.InstancedBufferAttribute(new Float32Array(count * 2), 2);
    data.setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute('cloudData', data);
    const mesh = new THREE.InstancedMesh(geometry, new THREE.ShaderMaterial({
        uniforms: { time: weather.time, flash: weather.flash, tint: { value: new THREE.Vector3(...color) } },
        vertexShader: CARD_VERTEX,
        fragmentShader: `
            uniform float time,flash;
            uniform vec3 tint;
            varying vec2 vUv;
            varying vec3 vWorld;
            varying float vFade,vSeed;
            ${NOISE}
            ${fragment}
        `,
        transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true,
    }), count);
    mesh.frustumCulled = false;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.renderOrder = order;
    group.add(mesh);
    const pose = new THREE.Object3D();
    return place => {
        for (let i = 0; i < count; i++) {
            const fade = place(pose, i);
            pose.updateMatrix();
            mesh.setMatrixAt(i, pose.matrix);
            data.setXY(i, fade, 3.71 * i);
        }
        mesh.instanceMatrix.needsUpdate = data.needsUpdate = true;
    };
}

const WISP = `
void main(){
    vec2 p=vUv*2.-1.;
    p.y+=(p.x*p.x-.32)*.32*sin(vSeed+time*.15);
    float rim=1.-smoothstep(.12,.97,length(p));
    vec2 q=p*vec2(2.4,2.15)+vec2(vSeed-time*.18,time*.045);
    float roll=hills(q+vec2(noise2(q*.5+7.)*.7,0.));
    float fibres=noise2(q*vec2(1.1,2.8)+vec2(-time*.11,2.));
    float shape=smoothstep(.25,.70,roll*.84+fibres*.16)*rim;
    float light=.77+.35*smoothstep(.28,.70,roll)+p.y*.11;
    gl_FragColor=vec4(tint*light,shape*vFade);
}
`;

function groundWisps(group, weather, height, mars) {
    const rand = randomFrom(mars ? 821 : 412), count = mars ? 43 : 27;
    const setCards = mistCards(group, weather, count, mars ? [.5, .235, .105] : [.53, .338, .159], WISP, 3);   // linear colours: the grade lifts them
    const puffs = Array.from({length: count}, (_, i) => ({
        x: rand(), z: i < 7 ? mix(-6, -55, rand()) : mix(-112, 93, rand()),
        w: mars ? mix(2.8, 13., rand()) : mix(9., 29., rand()),
        h: mars ? mix(.19, .70, rand()) : mix(.85, 3.65, rand()),
        along: mix(.83, 1.16, rand()),
    }));
    return () => setCards((pose, i) => {
        const puff = puffs[i], near = i < 7;
        const span = near ? (mars ? 51 : 79) : 220;
        const u = wrap(puff.x + weather.travel.value * puff.along / span, 1);
        const x = (u - .5) * span, z = puff.z + x * (mars ? -.21 : .16);
        const y = height(x,z);
        const yaw = mars ? .20 : -.16;
        const reach = puff.w * .65;
        const slope = Math.atan2(height(x + reach, z - reach * Math.sin(yaw)) -
            height(x - reach, z + reach * Math.sin(yaw)), 2 * reach);
        pose.position.set(x, y + puff.h * .56, z);
        pose.rotation.set(-.35, yaw, slope, 'YXZ');
        pose.scale.set(puff.w, puff.h * (1 + weather.gust.value * .4), 1);
        const edge = smooth(u, .0, .12) * (1 - smooth(u, .88, 1));
        const nearFade = smooth(Math.hypot(x,z), 2, 9);
        return edge * nearFade * (mars ? .24 + weather.gust.value * .48 : .42);
    });
}

const DEVIL = `
void main(){
    float h=vUv.y, x=vUv.x*2.-1.;
    float t=time+vSeed*3.1;
    float sway=h*(.29*sin(t*.69+h*4.1)+.09*sin(t*1.41-h*6.));
    float funnel=.12+.32*pow(h,1.25)+.22*exp(-h*23.);
    vec2 q=vec2(x*5.6-t*1.14,h*9.7-t*.72)+vSeed;
    float rolls=hills(q+vec2(noise2(q*.51)*.85,0.));
    float spun=noise2(vec2(x*7.+h*7.3-t*1.8,h*19.-t*.90)+vSeed);
    float rim=1.-smoothstep(funnel*.20,funnel*1.14,abs(x-sway)+(rolls-.54)*.21);
    float foot=(1.-smoothstep(.10,.87,abs(x-.10)))*exp(-h*21.);
    float dissolve=1.-smoothstep(.66,1.,h+(spun-.5)*.19);
    float density=rim*dissolve*(.23+.54*rolls+.25*spun)+.57*foot*rolls;
    float base=1.-exp(-h*11.);
    vec3 color=mix(vec3(.37,.185,.083),tint,base)*(.84+.27*rolls);
    gl_FragColor=vec4(color,min(.86,density)*vFade);
}
`;

function dustDevils(group, weather, height) {
    const setCards = mistCards(group, weather, 2, [.56, .29, .14], DEVIL, 2);
    return () => setCards((pose, i) => {
        const duration = 38 + i * 9;
        const time = weather.time.value + (i ? 21 : 8);
        const cycle = Math.floor(time / duration), age = time - cycle * duration;
        const x = (i ? 24 : -22) + Math.sin(cycle * 2.7 + i) * 9 + (age - 15) * .53;
        const z = (i ? -112 : -94) + Math.sin(time * .13 + i) * 4;
        const tall = (i ? 43 : 34) * (.96 + .04 * Math.sin(time * .35 + i));
        pose.position.set(x, height(x,z) + tall * .5 - .13, z);
        pose.rotation.set(0, Math.atan2(-x,-z), 0);
        pose.scale.set(i ? 11.7 : 8.7, tall * .5, 1);
        return smooth(age, 0, 5) * (1 - smooth(age, duration - 8, duration));
    });
}

function regionalStorm(group, weather) {
    const setCards = mistCards(group, weather, 1, [.415, .203, .082], `
        void main(){
            vec2 p=vUv*2.-1.;
            vec2 q=p*vec2(4.2,2.4)+vec2(-time*.036,-time*.049);
            float billow=hills(q+vec2(hills(q*.55+16.)*1.1,0.));
            float upper=.30+.27*sin(p.x*4.8+.8)-p.x*p.x*.61;
            float crown=1.-smoothstep(-.16,.10,p.y-upper-(billow-.5)*.80);
            float sides=1.-smoothstep(.52,1.,abs(p.x)+(billow-.50)*.20);
            float footing=smoothstep(-1.,-.85,p.y);
            float lobes=hills(q*1.55+vec2(time*.014,5.));
            float light=smoothstep(.22,.70,billow*.69+lobes*.31);
            vec3 color=mix(tint*.50,tint*1.65,light);
            color=mix(color,tint*1.09,smoothstep(.1,.75,p.y)*.34);
            gl_FragColor=vec4(color,sides*crown*footing*(.86+.13*light));
        }
    `, 1);
    setCards(pose => {
        pose.position.copy(MARS_STORM);
        pose.rotation.set(0, Math.atan2(-MARS_STORM.x,-MARS_STORM.z), 0);
        pose.scale.set(142, 88, 1);
        return 1;
    });
}

export function passingGrains(group, weather, renderHeight, mars) {
    const rand = randomFrom(80), count = mars ? 89 : 135;
    const seeds = Float32Array.from({length: count * 3}, rand);
    const geometry = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(seeds, 3));
    const points = new THREE.Points(geometry, new THREE.ShaderMaterial({
        defines: { MARS: Number(mars) },
        uniforms: {
            time: weather.time, travel: weather.travel, gust: weather.gust, renderHeight,
            tint: { value: new THREE.Color(mars ? 0xc98a5c : weather.wind.crystal) },
        },
        transparent: true, depthWrite: false,
        vertexShader: `
            uniform float travel,time,gust,renderHeight;
            varying float vFade,vGlint;
            void main(){
                vec3 s=position;
                float path=fract(s.x+travel*mix(.74,1.25,s.z)/42.);
                float x=(path-.5)*42.;
            #if MARS == 1
                vec3 p=vec3(x,.42+1.67*s.y+.2*sin(time*1.9+s.z*23.),(s.z-.57)*30.-x*.22);
                float strength=(.14+gust*.71)*mix(.38,1.,s.y);
            #else
                vec3 p=vec3(x,(s.y-.57)*11.+sin(time*.8+s.z*15.)*.67,(s.z-.5)*37.-x*.29);
                float strength=.59;
            #endif
                vec4 view=viewMatrix*vec4(p,1.);
                float distanceToEye=length(view.xyz);
                gl_Position=projectionMatrix*view;
                gl_PointSize=clamp(mix(.013,.036,s.y)*renderHeight*projectionMatrix[1][1]/max(1.,-view.z),1.35,5.2);
                vGlint=pow(.5+.5*sin(time*mix(2.,7.,s.y)+s.x*91.),4.);
                vFade=strength*smoothstep(1.7,4.,distanceToEye)*(1.-smoothstep(13.,25.,distanceToEye))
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

function giantWisps(group, weather) {
    const rand = randomFrom(672), count = 28;
    const setCards = mistCards(group, weather, count, weather.wind.mist, `
        void main(){
            vec2 p=vUv*2.-1.;
            float curl=noise2(vec2(p.x*2.3+vSeed-time*.16,8.));
            p.y+=(p.x*p.x-.34)*.38*sin(vSeed+time*.13)+(curl-.5)*.32;
            vec2 q=p*vec2(2.45,2.7)+vec2(vSeed-time*.144,time*.029);
            float fold=noise2(q*.71+8.);
            float cloud=hills(q+vec2(fold*.72,fold*.8));
            float filament=noise2(q*vec2(1.4,2.15)+vec2(-time*.25,8.));
            float fringe=1.-smoothstep(.08,.94,length(p));
            float alpha=smoothstep(.25,.70,cloud*.75+filament*.25)*fringe;
            float glow=exp(-dot(vWorld.xz-vec2(80.,-120.),vWorld.xz-vec2(80.,-120.))*.00012);
            gl_FragColor=vec4(tint*(.86+.30*cloud)+vec3(.50,.62,1.)*flash*glow,alpha*vFade);
        }
    `, 3);
    const puffs = Array.from({length: count}, (_, i) => ({
        x: rand(), z: i < 10 ? mix(-21, -112, rand()) : mix(-236, 228, rand()),
        height: mix(-32, 16, rand()), w: mix(8, 29, rand()), h: mix(1.8, 5.8, rand()),
        stride: mix(.64, 1.23, rand()),
    }));
    return () => setCards((pose, i) => {
        const puff = puffs[i], span = i < 10 ? 250 : 490;
        const u = wrap(puff.x + weather.travel.value * puff.stride / span, 1);
        const x = (u - .5) * span, z = puff.z - x * .21;
        const t = weather.time.value;
        pose.position.set(x, puff.height + Math.sin(t*.32 + i*2) * 1.9, z);
        pose.rotation.set(-.18, Math.atan2(-x,-z), .07 * Math.sin(i*3));
        pose.scale.set(puff.w, puff.h, 1);
        const edge = smooth(u, 0, .16) * (1 - smooth(u, .84, 1));
        return edge * smooth(Math.hypot(x,z), 8, 30) * .43;
    });
}

export function buildWeather({ group, weather, renderHeight }, { height, light } = {}) {
    const { wind, gust, time } = weather;
    if (wind.gustEvery) {
        const wisps = groundWisps(group, weather, height, true);
        const devils = dustDevils(group, weather, height);
        regionalStorm(group, weather);
        passingGrains(group, weather, renderHeight, true);
        const intensity = light.intensity;
        weather.move = () => {
            wisps();
            devils();
            light.intensity = intensity * (1 - .25 * gust.value);
        };
    } else if (height && wind.speed) {
        const wisps = groundWisps(group, weather, height, false);
        const intensity = light.intensity;
        weather.move = () => {
            wisps();
            light.intensity = intensity * (1 + .11 * Math.sin(time.value*.57) + .05 * Math.sin(time.value*.94));
        };
    } else if (wind.crystal) {
        weather.move = giantWisps(group, weather);
        passingGrains(group, weather, renderHeight, false);
    }
}
