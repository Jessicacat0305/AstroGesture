// surface.js — landing, lift-off and the nine landscapes (eight planets and the Sun). Worlds are built on first use.

import * as THREE from 'three';
import { BASE_FOV, camera, grade, renderPass, renderer, scene } from './scene.js';
import { planets, solarSystem, starMap } from './bodies.js';
import { isFlying } from './camera.js';
import { state } from './state.js';
import { addContactShadows, addPebbles, NOISE, randomFrom, roundedStone } from './surface-detail.js';
import { GIANT_SKY, SUN_SKY, URANUS_SKY, VENUS_SKY } from './surface-skies.js';
import { buildCoast, EARTH_SKY } from './surface-earth.js';
import { buildWeather, createWeather, MARS_STORM, updateWeather } from './surface-weather.js';
import { clamp, damp, makeDotTexture, mix, reducedMotion } from './helpers.js';

export const FOCUS_NEAR = 0.75, LAND_HINT_AT = 0.84;
const DIVE_PUSH = 0.155, PUSH_PAUSE = 0.19, PUSH_RELAX = 2.8;
const DIVE_SECONDS = reducedMotion ? 0.36 : 2.05;
const TERRAIN_STEPS = 226, SHADOW_SIZE = 1536, SKY_RADIUS = 14500;
const HEAD_TURN = 1.05, HEAD_EASE = 4.5, MIN_PITCH = -1.24, MAX_PITCH = 1.35;   // how far a drag turns your head, and how gently the view follows (lower = calmer, steadier)
const rad = THREE.MathUtils.degToRad, TAU = 2 * Math.PI, SKY_OBJECT_DISTANCE = 9800;
const RING_NORMAL = new THREE.Vector3(-.21, .72, .66).normalize();
const RING_OBSERVER = new THREE.Vector3(0, 1.004, 0);
const JUPITER_RING_NORMAL = new THREE.Vector3(-.24,.73,.64).normalize();
const URANUS_RING_NORMAL = new THREE.Vector3(.28,.77,.60).normalize();
const JUPITER_STORM = new THREE.Vector3(255, -105, -985);
const NEPTUNE_STORM = new THREE.Vector3(204, -112, -805);
const SUNSPOT = new THREE.Vector3(115, -80, -270);
const PROMINENCE = 0.52;   // which way the prominence stands (radians round from straight ahead); the sky shader draws it there
const JUPITER_OVAL = new THREE.Vector3(-310,-105,-802);
const SATURN_BANK = new THREE.Vector2(-295,-1160);
const MARS_MESA = [-99,-273], MERCURY_SCARP = [28,-330], MAAT_MONS = [101,-413];
const FRESH_CRATERS = [[2,-13,3.9], [21,-43,14]];
const CASSINI_INNER = 1.95, CASSINI_OUTER = 2.03;
const SUN_FLARES = [.19, .40, .13, 0, 0, .055, .025, .02, 0];
const direction = (yaw, pitch, out = new THREE.Vector3()) => out.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };

const worlds = {
    Mars: { kind: 0, caption: 'On Mars', detail: 'The Sun looks two-thirds as wide as it does from Earth.', tint: 0xa56142,
        readings: ['About −65 °C', '38% of your Earth weight', 'Less than 1% as thick as Earth’s', '24 h 39 min'],
        sunNote: 'Two-thirds as wide as from Earth', sun: direction(-0.28, 0.135), sunSize: rad(0.175), pitch: -0.07, height: 2.65, descent: 155, fov: 51 },
    Mercury: { kind: 1, caption: 'On Mercury', detail: 'The Sun looks 2.6 times as wide as it does from Earth.', tint: 0x211f24,
        readings: ['430 °C in sunlight, −180 °C at night', '38% of your Earth weight', 'No air at all', '176 Earth days from one sunrise to the next'],
        sunNote: '2.6 times as wide as from Earth', sun: direction(0.49, 0.135), sunSize: rad(0.69), pitch: -0.13, height: 5.3, descent: 185, fov: 49 },
    Saturn: { kind: 2, clouds: true, caption: 'Above Saturn', detail: 'Sunlight takes about 80 minutes to reach the cloud tops.', tint: 0xcfaa7b,
        readings: ['About −140 °C at the cloud tops', 'About 107% of your Earth weight', 'Winds up to 1,800 km/h', '10 h 33 min'],
        sunNote: 'Sunlight takes 80 minutes to get here', sun: direction(-2.76, -0.068), sunSize: rad(0.028), pitch: 0.016, minPitch: -0.5, height: 0, descent: 1650, fov: 53 },   // no staring straight down into clouds streaming past
    Venus: { kind: 3, caption: 'On Venus', detail: 'A solar day lasts almost 117 Earth days.', tint: 0xbe752e,
        readings: ['About 465 °C', '91% of your Earth weight', 'About 90× Earth’s pressure, mostly carbon dioxide', '243 Earth days per rotation, about 117 from sunrise to sunrise'],
        sunNote: 'Hidden behind the overcast', sun: direction(-.26,.23), sunSize: rad(.367), pitch: -.065, height: 2.5, descent: 130, fov: 51 },
    Earth: { kind: 4, caption: 'On Earth', detail: 'Liquid oceans cover about 71% of Earth’s surface.', tint: 0x94bde4,
        readings: ['15 °C on average', '100% of your Earth weight', 'About 78% nitrogen and 21% oxygen', '24 h'],
        sunNote: 'Light reaches Earth in about 8 minutes', sun: direction(.67,rad(8.4)), sunSize: rad(.368), pitch: -.105, height: 2.05, descent: 170, fov: 53 },
    Jupiter: { kind: 5, clouds: true, caption: 'Above Jupiter', detail: 'Its bands are clouds of ammonia and water.', tint: 0xc3926c,
        readings: ['About −110 °C at the cloud tops', 'About 240% of your Earth weight', 'Winds reach about 600 km/h in major storms', '9 h 56 min'],
        sunNote: 'About one-fifth as wide as from Earth', sun: direction(-.33,.17), sunSize: rad(.051), pitch: -.11, minPitch: -.5, height: 0, descent: 1470, fov: 53, cloudDepth: 105, ringNormal: JUPITER_RING_NORMAL },
    Uranus: { kind: 6, clouds: true, caption: 'Above Uranus', detail: 'Uranus rotates almost on its side.', tint: 0x77bdbd,
        readings: ['About −195 °C', 'About 90% of your Earth weight', 'Winds up to about 900 km/h', '17 h 14 min'],
        sunNote: 'About 1/19 as wide as from Earth', sun: direction(-.36,.10), sunSize: rad(.014), pitch: -.045, minPitch: -.5, height: 0, descent: 1340, fov: 53, cloudDepth: 125, ringNormal: URANUS_RING_NORMAL },
    Neptune: { kind: 7, clouds: true, caption: 'Above Neptune', detail: 'Neptune has the fastest planetary winds in the solar system.', tint: 0x466ab2,
        readings: ['About −200 °C', 'About 110% of your Earth weight', 'Winds up to about 2,100 km/h', '16 h 6 min'],
        sunNote: 'About 1/30 as wide as from Earth', sun: direction(-.32,.13), sunSize: rad(.0088), pitch: -.08, minPitch: -.5, height: 0, descent: 1390, fov: 53, cloudDepth: 112 },
    // Nothing could really stand here: you hover over the photosphere, the layer that gives off the light we see
    Sun: { kind: 8, clouds: true, caption: 'Above the Sun', detail: 'Each bright grain is a bubble of hot gas about as wide as France.', tint: 0xff9a3c,
        readings: ['About 5,500 °C at the surface', 'About 28 times your Earth weight', 'None. Glowing hydrogen and helium', 'About 25 Earth days at its equator'],
        sun: new THREE.Vector3(0, -1, 0), sunSize: 0, pitch: -.12, minPitch: -.95, height: 0, descent: 1500, fov: 53, cloudDepth: 80 },
};

export const landingSite = () => worlds[state.targetPlanet?.mesh.name];
const built = new Map();
const surfaceCamera = new THREE.PerspectiveCamera(51, 1, 0.12, 22000);
const projectedSun = new THREE.Vector3(), viewDirection = new THREE.Vector3();
const renderHeight = { value: 1 };
const passage = grade.passage.value;
let visit = null, charge = 0, chargedAt = 0, chargePlanet = null, showing = null;
let preview = 0, previewSite = null;

export const canLand = () => !!landingSite() && !visit && !isFlying() && !state.sheet && state.allow.land;
export const surfaceObjects = () => surfaceMode() === 'landed' ? visit.world.landmarks : null;
export const surfaceMode = () => visit && (visit.back ? 'lifting' : visit.progress < 1 ? 'diving' : 'landed');
export function readSurfaceSound(out) {
    out.kind = visit?.world.site.kind;
    out.mode = surfaceMode();
    out.progress = visit?.progress ?? 0;
    out.gust = visit?.world.weather.gust.value ?? 0;
    out.flash = visit?.world.weather.flash.value ?? 0;
}

export function clearDive() { charge = 0; chargePlanet = null; }

export function pushDive(amount) {
    if (!canLand()) return;
    const planet = state.targetPlanet;
    if (chargePlanet !== planet) charge = 0;
    chargePlanet = planet; chargedAt = performance.now();
    charge = Math.max(0, charge + amount / DIVE_PUSH);
    if (charge >= 1) beginDive();
}

export function beginDive() {
    if (!canLand()) return false;
    const site = landingSite();
    let world = built.get(site);
    if (!world) { world = buildWorld(site); built.set(site, world); }
    world.weather.reset();
    visit = { world, weatherTime: 0, progress: 0, back: false, after: null, entryCover: passage.x, yaw: 0, pitch: site.pitch, lookYaw: 0, lookPitch: site.pitch };
    clearDive(); preview = 0;
    return true;
}

export function liftOff(after = null) {
    if (!visit) return false;
    visit.back = true; visit.after = after;
    return true;
}

export function turnSurface(dx, dy) {
    if (!visit) return false;
    if (surfaceMode() === 'landed') {
        visit.yaw -= dx * HEAD_TURN;
        visit.pitch = clamp(visit.pitch - dy * HEAD_TURN, visit.world.site.minPitch ?? MIN_PITCH, MAX_PITCH);
    }
    return true;
}

export function recentreSurface() {
    if (!visit) return false;
    visit.yaw += Math.atan2(-Math.sin(visit.yaw), Math.cos(visit.yaw));
    visit.pitch = visit.world.site.pitch;
    return true;
}

export function surfaceMoved() {
    return surfaceMode() === 'landed' && (Math.abs(Math.sin(visit.yaw / 2)) + Math.abs(visit.pitch - visit.world.site.pitch) > 0.05);
}

export function updateSurface(dt) {
    grade.earthLook.value = 0;
    if (!visit) {
        if (chargePlanet !== state.targetPlanet || state.sheet || state.focusZoom > FOCUS_NEAR) clearDive();
        if (performance.now() - chargedAt > PUSH_PAUSE * 1000) charge = Math.max(0, charge - PUSH_RELAX * dt);
        const site = landingSite();
        if (site !== previewSite) { preview = 0; previewSite = site; }
        preview = damp(preview, charge, charge > preview ? 23 : 10, dt);
        if (preview < .001) preview = 0;
        if (preview > 0 && site) grade.passageTint.value.setHex(site.tint);
        passage.set(preview * (reducedMotion ? 0.15 : 0.61), 0, 0);
        return camera;
    }

    const { world, back } = visit, { site } = world;
    visit.progress = clamp(visit.progress + dt / DIVE_SECONDS * (back ? -1 : 1));
    const p = visit.progress;
    const inside = p >= 0.5;
    if (inside && site.kind === 4) grade.earthLook.value = smooth(.53,.89,p);
    if (inside !== !!showing) {
        if (inside) { solarSystem.visible = false; world.group.visible = true; showing = world; }
        else { solarSystem.visible = true; showing.group.visible = false; showing = null; }
        renderPass.camera = inside ? surfaceCamera : camera;
    }

    const cover = smooth(0.05, 0.44, p) * (1 - smooth(0.54, 0.91, p));
    grade.passageTint.value.setHex(site.tint);
    visit.entryCover *= Math.exp(-6 * dt);
    passage.set(Math.max(cover, visit.entryCover * (back ? smooth(0, 0.12, p) : 1)),
        reducedMotion ? 0 : smooth(0, 0.23, p) * (1 - smooth(0.82, 1, p)), site.kind === 1 ? 0 : 1);
    if (back && p === 0) {
        const after = visit.after;
        visit = null; passage.set(0, 0, 0); after?.();
        return camera;
    }
    if (!inside) {
        if (!reducedMotion) {
            const approach = smooth(0, 0.49, p);
            camera.fov = mix(camera.fov, 29, approach);
            camera.updateProjectionMatrix();
            grade.bars.value *= 1 - approach;
        }
        return camera;
    }

    const { weather } = world;
    visit.weatherTime += dt;
    world.time.value = reducedMotion ? 0 : visit.weatherTime;
    renderHeight.value = renderer.domElement.height;
    updateWeather(weather, dt);

    const fall = reducedMotion ? 0 : (1 - smooth(0.5, 1, p)) ** 1.5;
    visit.lookYaw = damp(visit.lookYaw, visit.yaw, HEAD_EASE, dt);
    visit.lookPitch = damp(visit.lookPitch, visit.pitch, HEAD_EASE, dt);
    surfaceCamera.aspect = camera.aspect;
    surfaceCamera.fov = site.fov + 13 * fall;
    surfaceCamera.position.set(0, site.height + site.descent * fall, fall * (site.clouds ? 1000 : 66));
    let yaw = visit.lookYaw, pitch = visit.lookPitch - fall * (site.clouds && site.kind !== 2 ? .31 : .53);
    if (!reducedMotion) {
        const { wind, gust } = weather, t = world.time.value, settled = 1 - fall;
        const buffet = (wind.buffet ?? 0) * gust.value * settled;
        const bob = (wind.bob ?? 0) * settled;
        surfaceCamera.position.x += bob * (1.2 * Math.sin(t*.47) + .4 * Math.sin(t*.91));
        surfaceCamera.position.y += bob * Math.sin(t*.72);
        yaw += buffet * Math.sin(t*7.3) + bob * .011 * Math.sin(t*.81);
        pitch += buffet * .57 * Math.sin(t*9.1) + bob * .009 * Math.sin(t*.67);
    }
    surfaceCamera.lookAt(projectedSun.copy(surfaceCamera.position).add(direction(yaw, pitch, viewDirection)));
    surfaceCamera.updateProjectionMatrix(); surfaceCamera.updateMatrixWorld();
    world.sky.position.copy(surfaceCamera.position);
    if (world.phobos) direction(0.27 - Math.sin(world.time.value * .028) * .59, 0.29, world.phobos.position).multiplyScalar(SKY_OBJECT_DISTANCE);
    grade.bars.value = grade.warp.value = 0;
    projectedSun.copy(surfaceCamera.position).addScaledVector(site.sun, 1000).project(surfaceCamera);
    grade.sun.value.set((projectedSun.x + 1) / 2, (projectedSun.y + 1) / 2,
        projectedSun.z < 1 && Math.abs(projectedSun.x) < 1 && Math.abs(projectedSun.y) < 1 ? SUN_FLARES[site.kind] * (1 - .42 * weather.gust.value) : 0);
    return surfaceCamera;
}

// The sky samples directions so every object maintains its angular size as you turn.
const STONE_NOISE = `
float stoneHash(vec3 p) {
    p=fract(p*.1031);
    p+=dot(p,p.yzx+33.33);
    return fract((p.x+p.y)*p.z);
}
float stoneNoise(vec3 p) {
    vec3 i=floor(p), f=fract(p);
    f=f*f*(3.-2.*f);
    vec4 a=vec4(stoneHash(i),stoneHash(i+vec3(1,0,0)),stoneHash(i+vec3(0,1,0)),stoneHash(i+vec3(1,1,0)));
    i.z+=1.;
    vec4 b=vec4(stoneHash(i),stoneHash(i+vec3(1,0,0)),stoneHash(i+vec3(0,1,0)),stoneHash(i+vec3(1,1,0)));
    vec4 row=mix(a,b,f.z);
    return mix(mix(row.x,row.y,f.x),mix(row.z,row.w,f.x),f.y);
}
`;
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

const MERCURY_SKY = `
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

const MARS_SKY = `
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

const SATURN_SKY = `
vec3 lightning(vec2 point) {
    vec2 offset=(point-vec2(-92.,-482.))*vec2(.0056,.0042);
    return vec3(.97,1.26,1.99)*flash*exp(-dot(offset,offset));
}

vec4 clouds(vec3 ray, float depth, float scale, float layer) {
    float drop=max(-ray.y-.054,0.);
    float y=max(drop,.013);
    float travel=(depth+cameraPosition.y)/y;
    vec2 p=(cameraPosition.xz+ray.xz*travel)*scale;
    p+=vec2(time*(.009+layer*.0025), layer*36.3);
    vec2 bend=vec2(noise2(p*.32),noise2(p*.32+9.))*1.65;
    vec2 wind=p*vec2(.93,1.5)+bend;
    float coarse=hills(wind);
    float detail=noise2(wind*5.5);
    float crown=coarse*.88+detail*.12;
    float density=smoothstep(.35,.64,crown);
    float lit=clamp(.39+(coarse-hills(wind+normalize(sunDir.xz)*.24))*5.7,0.,1.);
    lit=mix(lit,smoothstep(.42,.72,crown),.35);
    vec3 col=mix(vec3(.21,.116,.073),vec3(1.22,.95,.61),lit);
    col+=vec3(.12,.087,.055)*layer;
    col=mix(col,vec3(.99,.75,.46),smoothstep(.56,.72,crown)*.41);
    vec2 point=cameraPosition.xz+ray.xz*travel;
    col+=lightning(point)*density*(.45+layer*.24);
    if(layer<1. && travel>590.){
        vec2 drift=vec2(time*.35,0.);
        vec2 bank=(point-vec2(${SATURN_BANK.x.toFixed(1)},${SATURN_BANK.y.toFixed(1)})-drift)/vec2(285.,207.);
        vec2 other=(point-vec2(530.,-1570.)+drift*.71)/vec2(195.,278.);
        float shape=min(dot(bank,bank),dot(other,other));
        if(shape<2.5){
            float scallop=noise2(point*.025);
            float towers=1.-smoothstep(.25,1.7,shape+(scallop-.5)*.78);
            vec3 rimColor=mix(vec3(.39,.226,.133),vec3(.94,.74,.51),clamp(lit*.64+scallop*.52,0.,1.));
            col=mix(col,rimColor,towers*.72);
            density=max(density,towers*.65);
        }
    }
    float haze=1.-exp(-travel*.000082);
    return vec4(mix(col,vec3(.73,.52,.315),haze),density*smoothstep(0.,.036,drop));
}

// Six samples through the nearest cloud layer give its tops and troughs depth.
vec4 upperClouds(vec3 ray) {
    float down=max(-ray.y-.046,.013);
    float start=(cameraPosition.y+15.)/down;
    float stride=15./down;
    vec3 sum=vec3(0.);
    float opacity=0.;
    for (int i=0; i<6; i++) {
        float level=float(i), distanceToCloud=start+level*stride;
        vec2 point=cameraPosition.xz+ray.xz*distanceToCloud;
        vec2 p=point*vec2(.0084,.0109)+vec2(time*.014,9.3)+level*vec2(.08,.16);
        float shape=hills(p);
        float density=smoothstep(.47,.65,shape+level*.019);
        float spread=clamp((shape-hills(p+normalize(sunDir.xz)*.20))*4.6+.39,0.,1.);
        vec3 cloud=mix(vec3(.29,.159,.082),vec3(1.17,.89,.58),spread);
        cloud=mix(cloud,vec3(.26,.135,.059),.43*level/5.);
        cloud+=lightning(point)*level*.11;
        cloud=mix(cloud,vec3(.73,.52,.315),1.-exp(-distanceToCloud*.00014));
        float visible=(1.-opacity)*density*.48;
        sum+=visible*cloud;
        opacity+=visible;
        if (opacity>.96) break;
    }
    return vec4(sum,opacity);
}

vec3 worldSky(vec3 ray, float angle) {
    float h=max(ray.y,0.);
    vec3 horizon=vec3(.72,.53,.345);
    vec3 night=vec3(.006,.011,.027);
    vec3 col=mix(horizon,night,1.-exp(-h*12.));
    col+=vec3(.20,.12,.065)*exp(-angle*4.)*exp(-h*6.);

    // The observer sits above 46° latitude. Intersect the equatorial plane in Saturn radii.
    vec3 n=ringNormal;
    float along=dot(ray,n);
    vec3 o=ringObserver;
    float t=-dot(o,n)/min(along,-.00001);
    vec3 ring=o+ray*t;
    float r=length(ring);
    if (along<0. && r>1.37 && r<2.50 && ray.y>-.08) {
        // Line up the dark gap in the existing texture with the radius of the division.
        float u=r<${CASSINI_INNER} ? (r-1.37)*.67/(${CASSINI_INNER}-1.37)
            : r<${CASSINI_OUTER} ? .67+(r-${CASSINI_INNER})*.07/(${CASSINI_OUTER}-${CASSINI_INNER})
            : .74+(r-${CASSINI_OUTER})*.26/(2.50-${CASSINI_OUTER});
        vec4 band=texture2D(rings,vec2(u,.5));
        float behind=dot(ring,sunDir);
        float shadow=behind<0.?smoothstep(.992,1.008,length(ring-sunDir*behind)):1.;
        float fine=.96+.04*sin(r*1120.)*sin(r*382.)*(1.-smoothstep(.001,.004,fwidth(r)));
        float air=1.-exp(-h*8.);
        float density=1.-pow(max(1.-band.a,0.),1./max(.35,abs(along)));
        vec3 ice=band.rgb*vec3(1.45,1.38,1.27)*shadow*fine;
        col=mix(col,ice,density*mix(.44,.98,air)*smoothstep(-.078,-.008,ray.y));
    }

    if (ray.y<-.054) {
        vec4 bottom=clouds(ray,430.,.00136,1.7);
        vec4 middle=clouds(ray,155.,.00245,.8);
        vec3 deck=mix(vec3(.43,.277,.173),bottom.rgb,bottom.a);
        deck=mix(deck,middle.rgb,middle.a*.93);
        if (ray.y<-.084) {
            vec4 top=upperClouds(ray);
            deck=mix(deck,deck*(1.-top.a)+top.rgb,smoothstep(.084,.157,-ray.y));
        }
        // The upper cloud shoulders soften the light from the deeper discharge.
        float t=(cameraPosition.y+65.)/max(-ray.y,.062);
        vec2 point=cameraPosition.xz+ray.xz*t;
        float cloud=hills(point*.006+time*.012);
        deck+=lightning(point)*(.24+.54*cloud)*smoothstep(.054,.135,-ray.y);
        col=mix(col,deck,smoothstep(.055,.105,-ray.y));
    }
    return col;
}
`;

function buildSky(site, weather) {
    const { time, gust, flash } = weather;
    const sky = new THREE.Mesh(new THREE.SphereGeometry(SKY_RADIUS, 36, 22), new THREE.ShaderMaterial({
        defines: { WORLD: site.kind }, side: THREE.BackSide, depthWrite: false,
        uniforms: {
            time, gust, flash, stars: { value: starMap }, rings: planets[5].uniforms.ringMap,
            sunDir: { value: site.sun }, sunSize: { value: site.sunSize },
            ringNormal: { value: site.ringNormal ?? RING_NORMAL }, ringObserver: { value: RING_OBSERVER },
            cloudDepth: { value: site.cloudDepth ?? 0 }, stormCenter: { value: site.kind === 7 ? NEPTUNE_STORM : site.kind === 8 ? SUNSPOT : JUPITER_STORM }, whiteOval: { value: JUPITER_OVAL },
        },
        vertexShader: SKY_VERTEX,
        fragmentShader: `
            uniform float time,sunSize,cloudDepth,gust,flash;
            uniform vec3 sunDir,ringNormal,ringObserver,stormCenter,whiteOval;
            uniform sampler2D stars,rings;
            varying vec3 vRay;
            ${NOISE}
            ${SKY_SUN}
            ${[MARS_SKY, MERCURY_SKY, SATURN_SKY, VENUS_SKY, EARTH_SKY, GIANT_SKY, URANUS_SKY, GIANT_SKY, SUN_SKY][site.kind]}
            void main() {
                vec3 ray=normalize(vRay);
                float angle=atan(length(cross(ray,sunDir)),dot(ray,sunDir));
                gl_FragColor=vec4(worldSky(ray,angle)+sunlight(ray,angle),1.);
            }
        `,
    }));
    sky.renderOrder = -10; sky.frustumCulled = false;
    return sky;
}

// Repeatable terrain and rock placement without saving generated assets.
function terrainNoise(x, z) {
    const i = Math.floor(x), j = Math.floor(z);
    const noise = (a, b) => {
        let n = Math.imul(a, 374761393) + Math.imul(b, 668265263);
        n = Math.imul(n ^ (n >>> 13), 1274126177);
        return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
    };
    const u = smooth(0, 1, x - i), v = smooth(0, 1, z - j);
    return mix(mix(noise(i, j), noise(i + 1, j), u), mix(noise(i, j + 1), noise(i + 1, j + 1), u), v);
}

function marsTerrain(x, z) {
    const d = Math.hypot(x, z), local = smooth(12, 135, d);
    const drifts = terrainNoise(x * 0.038 + 8, z * 0.03) * 2.6 + terrainNoise(x * 0.12, z * 0.11) * 0.57;
    const hills = (terrainNoise(x * 0.009 + 9, z * 0.01) * 9 + terrainNoise(x * 0.021, z * 0.024 + 18) * 4) * local;
    const rim = Math.hypot((x + 114) * 0.61, (z + 68) * 0.89);
    const brokenRim = 1 - smooth(25, 66, Math.abs(rim - 367 - terrainNoise(x * 0.018, z * 0.012) * 31));
    const mesa = smooth(0.15, 0.78, brokenRim) * (22 + terrainNoise(x * 0.008 + 18, z * 0.01) * 37);
    const [mx,mz]=MARS_MESA;
    const cap=Math.hypot((x-mx)/58,(z-mz)/41)+(terrainNoise(x*.047,z*.048)-.5)*.18;
    const outcrop=(1-smooth(.39,1.14,cap))*8+(1-smooth(.37,.65,cap))*16;
    return drifts + hills + mesa + outcrop - 1.68 - d * d * 0.000005;
}

function mercuryTerrain() {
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
        const [sx,sz]=MERCURY_SCARP, along=x-sx;
        const bend=-2.50*along*Math.exp(-((along/118)**2));
        const face=sz+bend+.23*along+Math.sin(along*.021)*8+Math.sin(along*.049)*2;
        const above=face-z;
        const length=1-smooth(130,290,Math.abs(along));
        const rise=.78*smooth(-8,41,above)+.22*smooth(-25,71,above);
        const step=rise*(1-smooth(76,285,above));
        return y + step*length*(32+terrainNoise(x*.024+7,z*.021)*8) - d * d * .000009;
    };
}

function groundMaterial(site, weather, marsRock = false) {
    const mars = site.kind === 0, mercury = site.kind === 1, venus = site.kind === 3;
    const material = new THREE.MeshLambertMaterial({ vertexColors: true });
    material.customProgramCacheKey = () => marsRock ? 'Mars rocks' : site.caption;
    material.onBeforeCompile = shader => {
        shader.uniforms.surfaceTime = weather.time;
        shader.uniforms.surfaceGust = weather.gust;
        shader.uniforms.windTravel = weather.travel;
        shader.vertexShader = 'varying vec3 vLand;\n' + shader.vertexShader.replace('#include <worldpos_vertex>', `
            #include <worldpos_vertex>
            vec4 local=vec4(transformed,1.);
            #ifdef USE_INSTANCING
                local=instanceMatrix*local;
            #endif
            vLand=(modelMatrix*local).xyz;
        `);
        if (venus) shader.vertexShader = 'uniform float surfaceTime;\n' + shader.vertexShader.replace('#include <begin_vertex>', `
            #include <begin_vertex>
            // A small, slow wavering of distant silhouettes. The camera stays still.
            float farHeat=smoothstep(36.,155.,length(position.xz));
            transformed.y+=sin(position.x*.072+position.z*.031+surfaceTime*.72)*.31*farHeat;
        `);
        shader.fragmentShader = 'varying vec3 vLand;\nuniform float surfaceGust,windTravel;\n' + (marsRock ? STONE_NOISE : NOISE) + shader.fragmentShader.replace('#include <color_fragment>', `
            #include <color_fragment>
            ${marsRock ? `
            float width=length(fwidth(vLand));
            float patches=stoneNoise(vLand*2.2);
            float grain=stoneNoise(vLand*15.);
            float pits=smoothstep(.59,.82,grain)*(1.-smoothstep(.018,.095,width));
            float fault=stoneNoise(vLand*.95+vec3(patches*.24,7.,0.));
            float fracture=(1.-smoothstep(.012,.039+width*.36,abs(fault-.50)))*smoothstep(.39,.69,patches);
            diffuseColor.rgb*=mix(.73,1.13,patches)*(1.-pits*.27-fracture*.54);
            ` : `
            vec2 soil=vLand.xz+vLand.y*vec2(.34,.51);
            float drift=hills(soil*${mars ? '.54' : '.69'});
            float grit=noise2(soil*16.);
            float grains=noise2(soil*37.);
            float broad=noise2(soil*.11);
            diffuseColor.rgb*=mix(.63,1.24,drift)*mix(.75,1.22,grit)*mix(.87,1.10,grains)*mix(.74,1.17,broad);
            float windRipple=0.;
            ${mars ? `
            #ifndef USE_INSTANCING
                vec2 wind=mat2(.86,-.51,.51,.86)*soil;
                float curl=noise2(wind*vec2(.71,1.8));
                float phase=wind.y*32.+curl*2.9+drift*3.;
                float track=1.-smoothstep(.32,2.,fwidth(phase));
                windRipple=sin(phase)*track*smoothstep(.28,.66,drift);
                diffuseColor.rgb*=1.+windRipple*.17;
            #endif
            ` : ''}
            ${mercury ? `
            #ifndef USE_INSTANCING
                ${FRESH_CRATERS.map(([x,z,r],i)=>`{
                    vec2 ejecta=(vLand.xz-vec2(${x.toFixed(1)},${z.toFixed(1)}))/${r.toFixed(1)};
                    float range=length(ejecta);
                    if(range<5.4){
                        float a=atan(ejecta.y,ejecta.x);
                        float rays=sin(a*${i===0?'13.':'17.'}+broad*.92)+.52*sin(a*37.+range*.8);
                        float spray=smoothstep(.42,1.12,rays)*(1.-smoothstep(1.28,5.4,range))*smoothstep(.88,1.3,range);
                        float rim=exp(-((range-1.02)*(range-1.02))*33.64);
                        diffuseColor.rgb*=1.+.61*spray+.40*rim;
                    }
                }`).join('')}
            #endif
            ` : ''}
            ${venus ? `vec2 slabs=mat2(.84,-.55,.55,.84)*soil*.68;
                slabs+=vec2(noise2(slabs*1.25),noise2(slabs*1.16+8.))*.49;
                vec2 seam=abs(fract(slabs)-.5);
                diffuseColor.rgb*=mix(.59,1.,1.-smoothstep(.418,.49,max(seam.x,seam.y)));
                diffuseColor.rgb*=.87+.22*sin(vLand.y*22.+grit*.8);
            #ifndef USE_INSTANCING
                vec2 flow=mat2(.91,.41,-.41,.91)*vLand.xz;
                float tongue=hills(flow*vec2(.030,.115)+vec2(3.,8.));
                float glaze=.5+.5*sin(flow.y*1.1+tongue*6.+drift*1.7);
                diffuseColor.rgb*=mix(.68,1.13,smoothstep(.23,.67,tongue))*(.88+.19*glaze);
            #endif` : ''}
            `}
        `).replace('#include <normal_fragment_maps>', `
            #include <normal_fragment_maps>
            ${marsRock ? `
            float up=dot(normal,normalize(mat3(viewMatrix)*vec3(0.,1.,0.)));
            float varnish=smoothstep(.39,.75,patches)*(1.-smoothstep(.25,.71,up));
            diffuseColor.rgb*=mix(vec3(1.),vec3(.50,.53,.57),varnish*.79);
            float topDust=smoothstep(.54,.94,up)*mix(.58,.93,patches)*(1.-fracture*.76);
            diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*vec3(1.42,1.37,1.23)+vec3(.042,.024,.009),topDust);
            float relief=-pits*.010-fracture*.013;
            ` : `
            float detailFade=1.-smoothstep(.035,.17,length(fwidth(soil)));
            float relief=windRipple*.0038+(grit*.009+grains*.0025)*detailFade*${mars ? '1.' : '.47'};
            `}
            vec3 dx=dFdx(-vViewPosition), dy=dFdy(-vViewPosition);
            vec3 sx=cross(dy,normal), sy=cross(normal,dx);
            float slope=dot(dx,sx);
            normal=normalize(abs(slope)*normal-sign(slope)*(dFdx(relief)*sx+dFdy(relief)*sy)+normal*1e-7);
        `).replace('#include <opaque_fragment>', `
            ${mars ? `float dist=length(vLand-cameraPosition);
            float dust=1.-exp(-dist*(.0021+.0041*surfaceGust));
            outgoingLight=mix(outgoingLight,vec3(.58,.305,.152),dust*.92);
            ${marsRock ? '' : `
            #ifndef USE_INSTANCING
                vec3 ray=normalize(vLand-cameraPosition);
                // Look through a thin layer just above the ground before hitting the soil.
                vec2 flow=vLand.xz-ray.xz*min(6.,.19/max(.033,-ray.y));
                flow=mat2(.98,.20,-.20,.98)*(flow-vec2(windTravel,-windTravel*.20));
                vec2 q=flow*vec2(.23,.77);
                vec2 bend=q+vec2(noise2(q*.47)*1.1,noise2(q*.33+3.)*1.18);
                float strand=noise2(bend*vec2(.74,1.9));
                float eddy=noise2(bend*.53+vec2(9.,5.));
                float sheet=smoothstep(.42,.74,strand)*smoothstep(.29,.65,eddy);
                float film=sheet*smoothstep(2.,6.,dist)*(1.-smoothstep(30.,75.,dist))
                    *(1.-smoothstep(.51,2.6,length(fwidth(q))));
                // Blown dust brightens the soil a little and warms it, so it reads as dust rather than water
                outgoingLight=mix(outgoingLight,outgoingLight*vec3(1.32,1.16,1.)+vec3(.05,.018,.006),film*(.18+.62*surfaceGust));
            #endif
            `}` : ''}
            ${venus ? `float haze=1.-exp(-length(vLand-cameraPosition)*.005);
                outgoingLight=mix(outgoingLight,vec3(.385,.235,.105),haze*.96);` : ''}
            #include <opaque_fragment>
        `);
    };
    return material;
}

function landscapeMesh(height, color, material, resolution = TERRAIN_STEPS) {
    const ground = new THREE.PlaneGeometry(2, 2, resolution, resolution);
    ground.rotateX(-Math.PI / 2);
    const position = ground.attributes.position, colors = new Float32Array(position.count * 3);
    const paint = new THREE.Color();
    const space = s => s * 24 + s ** 3 * 235 + s ** 7 * 1900;
    for (let i = 0; i < position.count; i++) {
        const x = space(position.getX(i)), z = space(position.getZ(i)), y = height(x, z);
        position.setXYZ(i, x, y, z);
        color(paint, x, z, y).toArray(colors, i * 3);
    }
    ground.setAttribute('color', new THREE.BufferAttribute(colors, 3)); ground.computeVertexNormals();
    const mesh = new THREE.Mesh(ground, material);
    const axis=Array.from({length:resolution+1},(_,i)=>space(i/resolution*2-1));
    const cell=value=>{
        let lo=0,hi=resolution;
        while(hi-lo>1){const mid=(lo+hi)>>1;if(axis[mid]<=value)lo=mid;else hi=mid;}
        return lo;
    };
    // Match the rendered triangles to keep stones and their contact shadows on the ground.
    mesh.userData.heightAt=(x,z)=>{
        const i=cell(x), j=cell(z), a=j*(resolution+1)+i;
        const u=clamp((x-axis[i])/(axis[i+1]-axis[i])), v=clamp((z-axis[j])/(axis[j+1]-axis[j]));
        const topLeft=position.getY(a), topRight=position.getY(a+1);
        const bottomLeft=position.getY(a+resolution+1), bottomRight=position.getY(a+resolution+2);
        return u+v<=1 ? topLeft+u*(topRight-topLeft)+v*(bottomLeft-topLeft)
            : bottomRight+(1-u)*(bottomLeft-bottomRight)+(1-v)*(topRight-bottomRight);
    };
    return mesh;
}

function buildGround(group, site, weather) {
    const mars = site.kind === 0, height = mars ? marsTerrain : mercuryTerrain(), base = height(0, 0);
    const near = new THREE.Color(mars ? 0xb47650 : 0x85817d), far = new THREE.Color(mars ? 0x794e39 : 0xaaa8a5);
    const material = groundMaterial(site, weather), terrain = (x, z) => height(x, z) - base;
    const landscape = landscapeMesh(terrain, (paint, x, z) => paint.copy(near).lerp(far, terrainNoise(x * .055 + 6.6, z * .061 + 19.1)), material);
    landscape.receiveShadow = landscape.castShadow = true; group.add(landscape);
    const rockMaterial = mars ? groundMaterial(site, weather, true) : material;
    buildRocks(group, mars, rockMaterial, landscape.userData.heightAt);

    const sunlight = new THREE.DirectionalLight(mars ? 0xffce9e : 0xfff4e9, mars ? 3.25 : 4.05);
    sunlight.position.copy(site.sun).multiplyScalar(140);
    sunlight.castShadow = true;
    const shadow = sunlight.shadow;
    shadow.mapSize.set(SHADOW_SIZE, SHADOW_SIZE);
    Object.assign(shadow.camera, { left: -112, right: 112, top: 92, bottom: -65, near: 2, far: 300 });
    shadow.camera.updateProjectionMatrix();
    shadow.normalBias = 0.12; shadow.bias = -0.00012;
    shadow.autoUpdate = false; shadow.needsUpdate = true;
    group.add(sunlight);
    if (mars) group.add(new THREE.HemisphereLight(0xffc998, 0x9e492a, 0.87));
    return { height: landscape.userData.heightAt, light: sunlight };
}

function venusTerrain(x, z) {
    const distance = Math.hypot(x, z);
    const plain = terrainNoise(x*.075 + 4, z*.068) * .66 + terrainNoise(x*.19, z*.21 + 2) * .18;
    const rise = terrainNoise(x*.006 + 18, z*.007 + 9) * 17 * smooth(38, 270, distance);
    const [mx,mz]=MAAT_MONS, dx=(x-mx)/160, dz=(z-mz)/117;
    const range=Math.hypot(dx,dz)+(terrainNoise(x*.031,z*.035)-.5)*.10;
    const shield=51*(1-smooth(0,1.25,range)) + 12*(1-smooth(.02,.37,range));
    return plain + rise + shield - distance * distance * .000005;
}

function buildVenus(group, site, weather) {
    const base = venusTerrain(0, 0), terrain = (x, z) => venusTerrain(x, z) - base;
    const low = new THREE.Color(0x856144), high = new THREE.Color(0xb68b62);
    const material = groundMaterial(site, weather);
    const mesh=landscapeMesh(terrain, (paint, x, z) => paint.copy(low).lerp(high, terrainNoise(x*.17, z*.16)), material, 186);
    group.add(mesh);
    const height=mesh.userData.heightAt, footprints=[];

    const rand = randomFrom(792), holder = new THREE.Object3D(), paint = new THREE.Color();
    const basalt = new THREE.Color(0x56413b), rim = new THREE.Color(0x957765);
    const foreground = [[-2.5,-5,1.3], [2.2,-6,.92], [6,-12,2], [-7,-12,1.07], [-.8,-10,.55]];
    for (let shape = 0; shape < 2; shape++) {
        const outline=new THREE.Shape(), edges=7+shape;
        for(let i=0;i<edges;i++){
            const a=i/edges*TAU, r=.78+.19*terrainNoise(i*2.7,shape*3.1);
            const x=Math.cos(a)*r, z=Math.sin(a)*r;
            if(i===0)outline.moveTo(x,z);else outline.lineTo(x,z);
        }
        outline.closePath();
        const slab = new THREE.ExtrudeGeometry(outline,{depth:.78,bevelSize:.11,bevelThickness:.11,bevelSegments:1,curveSegments:1});
        slab.rotateX(-Math.PI/2).translate(0,-.39,0);
        const pos = slab.attributes.position, colors = new Float32Array(pos.count * 3);
        for (let j = 0; j < pos.count; j++) {
            const x = pos.getX(j), y = pos.getY(j), z = pos.getZ(j);
            const edge = .8 + terrainNoise(x*3.8 + shape, z*3.8) * .4;
            pos.setXYZ(j, x * edge + y * .13, y + x*.16 + z*.18, z * edge);
            colors.fill(y > 0 ? 1 : .63, j * 3, j*3 + 3);
        }
        slab.setAttribute('color', new THREE.BufferAttribute(colors, 3)); slab.computeVertexNormals();
        const slabs = new THREE.InstancedMesh(slab, material, 238);
        for (let i = 0; i < slabs.count; i++) {
            const angle = rand() * TAU, distance = mix(3, 145, rand() ** 1.9);
            let x = Math.cos(angle)*distance, z = Math.sin(angle)*distance, size = mix(.045, 1.95, rand() ** 4.8);
            if (shape === 0 && i < foreground.length) [x, z, size] = foreground[i];
            holder.position.set(x, height(x,z)+size*.02, z);
            holder.scale.set(size, size*mix(.12,.28,rand()), size*mix(.46,1.05,rand()));
            holder.rotation.set((rand()-.5)*.15, rand()*TAU, (rand()-.5)*.15); holder.updateMatrix();
            slabs.setMatrixAt(i,holder.matrix);
            slabs.setColorAt(i,paint.copy(basalt).lerp(rim,rand()));
            if(distance<28&&size>.16)footprints.push([x,z,size*1.12,holder.scale.z*1.15,-holder.rotation.y]);
        }
        group.add(slabs);
    }
    addPebbles(group,height,material,{seed:733,palette:[0x998071,0x5c4841],count:680,radius:23,footprints});
    addContactShadows(group,height,footprints,.51);
    const light = new THREE.DirectionalLight(0xffbc6d, .42);
    light.position.copy(site.sun);
    group.add(light, new THREE.HemisphereLight(0xffdab1, 0x79503c, 1.62));
    return { height, light };
}

function rockGeometry(seed, detail) {
    const rand = randomFrom(seed);
    const geometry = new THREE.IcosahedronGeometry(1, detail), positions = geometry.attributes.position;
    const stretch = new Map(), colors = new Float32Array(positions.count * 3);
    for (let i = 0; i < positions.count; i++) {
        const x = positions.getX(i), y = positions.getY(i), z = positions.getZ(i);
        const key = [x, y, z].map(v => Math.round(v * 10000)).join(',');
        if (!stretch.has(key)) stretch.set(key, mix(.92, 1.08, rand()) * mix(.76, 1.17, terrainNoise(x * 1.7 + seed, z * 1.4 + y * 1.1)));
        const r = stretch.get(key);
        positions.setXYZ(i, x * r + y * .16, Math.max(-.66, y * r), z * r);
    }
    for (let i = 0; i < positions.count; i += 3) {
        const shade = mix(.80, 1, rand());
        colors.fill(shade, i * 3, (i + 3) * 3);
    }
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3)); geometry.computeVertexNormals();
    return geometry;
}

function buildRocks(group, mars, material, height) {
    const rand = randomFrom(mars ? 892 : 146), dummy = new THREE.Object3D(), tint = new THREE.Color();
    const warm = new THREE.Color(mars ? 0xc99169 : 0x918981), dark = new THREE.Color(mars ? 0x765041 : 0x625f60);
    const count = mars ? 174 : 138, footprints=[];
    const foreground = mars ? [[-3.4, -7.4, .89], [4.7, -9.9, .98], [2.6, -5.5, .36], [-8.5, -16, 1.75], [12, -24, 2.65]] : [[1.9, -8, .85], [-12, -22, 1.53], [10, -14, .6]];
    for (let variant = 0; variant < 3; variant++) {
        const rocks = new THREE.InstancedMesh(mars ? roundedStone(variant * 31 + 94,true) : rockGeometry(variant * 31 + 94, 2), material, count);
        for (let i = 0; i < count; i++) {
            const angle = rand() * TAU, d = mix(5.7, mars ? 196 : 136, rand() ** 1.5);
            let x = Math.cos(angle) * d, z = Math.sin(angle) * d, s = mix(.055, mars ? 2.16 : 1.16, rand() ** 5.8);
            if (variant === 0 && i < foreground.length) [x, z, s] = foreground[i];
            dummy.position.set(x, height(x, z) + s * .071, z);
            dummy.rotation.set((rand() - .5) * .46, rand() * TAU, (rand() - .5) * .5);
            dummy.scale.set(s, s * mix(.31, .67, rand()), s * mix(.68, 1.21, rand()));
            dummy.updateMatrix(); rocks.setMatrixAt(i, dummy.matrix);
            rocks.setColorAt(i, tint.copy(warm).lerp(dark, rand() ** 1.7));
              if(d<38 && s>.12)footprints.push([x,z,s*1.34,dummy.scale.z*1.40,-dummy.rotation.y]);
        }
        rocks.castShadow = rocks.receiveShadow = true; group.add(rocks);
    }

    addPebbles(group,height,material,{seed:mars?327:128,palette:mars?[0xbc8867,0x84604c]:[0xaaa49a,0x676563],
        count:mars?820:690,radius:26,footprints});
    addContactShadows(group,height,footprints,mars?.45:.59);
}

function addMoon(group, site, yaw, pitch, radius, seed, tint) {
    const mars = site.kind === 0;
    const moon = new THREE.Mesh(mars ? rockGeometry(seed, 2) : new THREE.SphereGeometry(1, 20, 14), new THREE.ShaderMaterial({
        uniforms: { sunDir: { value: site.sun }, seed: { value: seed }, mars: { value: Number(mars) }, moonTint: { value: tint === undefined ? new THREE.Color(.84,.75,.57) : new THREE.Color(tint).multiplyScalar(1.85) } },
        transparent: true,
        vertexShader: `
            varying vec3 vNormal;
            varying vec3 vLocal;
            void main() {
                vLocal=position;
                vNormal=normalize(mat3(modelMatrix)*normal);
                gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
            }
        `,
        fragmentShader: `
            uniform vec3 sunDir,moonTint;
            uniform float seed,mars;
            varying vec3 vNormal,vLocal;
            ${NOISE}
            void main() {
                float lit=max(0.,dot(normalize(vNormal),sunDir));
                float rock=.58+hills(vLocal.xz*8.+vLocal.y*4.+seed)*.42;
                vec3 col=mix(moonTint,vec3(.62,.49,.36),mars)*lit*rock;
                gl_FragColor=vec4(col,mix(smoothstep(.0,.31,lit)*.98,.63,mars));
            }
        `,
    }));
    moon.scale.setScalar(Math.tan(rad(radius)) * SKY_OBJECT_DISTANCE);
    moon.position.copy(direction(yaw, pitch)).multiplyScalar(SKY_OBJECT_DISTANCE); group.add(moon);
    return moon;
}

let planetGlow;
function addSkyPlanet(group, yaw, pitch, color) {
    planetGlow ??= makeDotTexture();
    const point = new THREE.Sprite(new THREE.SpriteMaterial({
        map: planetGlow, color, blending: THREE.AdditiveBlending, depthWrite: false,
    }));
    point.position.copy(direction(yaw, pitch)).multiplyScalar(SKY_OBJECT_DISTANCE);
    point.scale.setScalar(60);
    group.add(point);
    return point.position;
}

// The rings are drawn in the sky shader. Use its plane and observer for the same line of sight.
function ringDirection(radius, along, normal = RING_NORMAL) {
    return RING_OBSERVER.clone().projectOnPlane(normal).normalize().applyAxisAngle(normal, along)
        .multiplyScalar(radius).sub(RING_OBSERVER).normalize();
}

function buildWorld(site) {
    const group = new THREE.Group();
    group.visible = false;
    group.name = site.caption;
    const time = { value: 0 }, weather = createWeather(site, time);
    const sky = buildSky(site, weather);
    group.add(sky);
    const landmarks = site.kind === 8 ? [] : [{ name: 'The Sun', note: site.sunNote, direction: site.sun }];
    const world = { site, group, sky, time, weather, landmarks, phobos: null };
    let ground;
    if (site.kind === 2) {
        const titan = addMoon(group, site, -0.35, 0.29, 0.13, 4);
        const enceladus = addMoon(group, site, 0.49, 0.26, 0.06, 12);
        landmarks.push(
            { name: 'A ring', direction: ringDirection(2.16, -.10) },
            { name: 'B ring', direction: ringDirection(1.76, -.19) },
            { name: 'Cassini Division', note: 'A 4,800 km gap', direction: ringDirection((CASSINI_INNER + CASSINI_OUTER) / 2, .02) },
            { name: 'Titan', note: 'Bigger than Mercury', position: titan.position },
            { name: 'Enceladus', note: 'Sprays ice into space', position: enceladus.position },
            { name: 'Storm clouds', note: 'High clouds rise above Saturn’s deeper belts',
                position: new THREE.Vector3(SATURN_BANK.x,-155-SATURN_BANK.length()*.054,SATURN_BANK.y) },
        );
    } else if (site.kind > 2) {
        ground = buildNewLanding(world);
    } else {
        ground = buildGround(group, site, weather);
        const { height } = ground;
        if(site.kind===0){
            const [x,z]=MARS_MESA;
            landmarks.push({name:'Layered mesa',note:'Erosion left these rock layers standing',position:new THREE.Vector3(x,height(x,z)+1,z)});
        }else{
            const [x,z]=MERCURY_SCARP;
            landmarks.push({name:'Discovery Rupes',note:'A scarp formed as Mercury contracted',position:new THREE.Vector3(x,height(x,z-26),z-26)});
        }
        renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
        if (site.kind === 0) {
            const stormEdge = MARS_STORM.clone();
            stormEdge.x -= 27;
            stormEdge.y = 9;
            landmarks.push({ name: 'Dust storm', note: 'Can grow to cover the whole planet', position: stormEdge });
            world.phobos = addMoon(group, site, 0.27, 0.29, 0.087, 74);
            landmarks.push(
                { name: 'Phobos', note: 'Circles Mars three times a day', position: world.phobos.position },
                { name: 'Earth', note: 'A bright evening star, as Curiosity saw it',
                    position: addSkyPlanet(group, .23, .142, new THREE.Color(2.1, 2.8, 4.2)) },
            );
        } else {
            landmarks.push(
                { name: 'Venus', position: addSkyPlanet(group, -.29, .22, new THREE.Color(3.8, 3.55, 3.3)) },
                { name: 'Earth', position: addSkyPlanet(group, -.71, .15, new THREE.Color(2.0, 2.5, 3.5)) },
            );
        }
    }
    buildWeather(group, weather, { ...ground, renderHeight });
    scene.add(group);
    return world;
}


function buildNewLanding({ site, group, weather, landmarks }) {
    const moon = (name, note, yaw, pitch, radius, seed, tint) => {
        const object = addMoon(group, site, yaw, pitch, radius, seed, tint);
        landmarks.push({ name, note, position: object.position });
    };
    if (site.kind === 3) {
        const ground=buildVenus(group, site, weather), [x,z]=MAAT_MONS;
        landmarks.push({name:'Maat Mons',note:'A shield volcano with signs of recent activity',position:new THREE.Vector3(x,ground.height(x,z)+2,z)});
        return ground;
    } else if (site.kind === 4) {
        buildCoast(group, site, weather, landscapeMesh, terrainNoise);
        renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
        moon('The Moon', 'Earth’s only natural satellite', -.24, .281, .257, 87, 0xe8edf6);
    } else if (site.kind === 5) {
        landmarks.push(
            { name: 'Great Red Spot', note: 'Jupiter’s long-lived storm', position: JUPITER_STORM },
            { name: 'White oval', note: 'A pale high-pressure storm', position: JUPITER_OVAL },
            { name: 'Main ring', note: 'A faint sheet of dust', direction: ringDirection(1.76, .015, site.ringNormal) },
        );
        moon('Io', 'The most volcanically active world', .15, .245, .247, 41, 0xffe5ae);
        moon('Europa', 'An ocean beneath ice', .40, .165, .143, 79, 0xe5edf2);
    } else if (site.kind === 6) {
        landmarks.push({ name: 'Epsilon ring', note: 'Uranus’s brightest main ring', direction: ringDirection(2, -.045, site.ringNormal) });
        moon('Titania', 'Uranus’s largest moon', .24, .25, .105, 57, 0xd7e1e5);
        moon('Miranda', 'A small moon with giant cliffs', -.18, .185, .109, 52, 0xd0d9de);
        moon('Ariel', '', .77, .265, .169, 68, 0xdce3e8);
        moon('Oberon', '', -1.08, .35, .078, 83, 0xc6c4ca);
    } else if (site.kind === 8) {
        landmarks.push(
            { name: 'Sunspot', note: 'Cooler and darker, where magnetism holds back the heat', position: SUNSPOT },
            { name: 'Prominence', note: 'A loop of glowing gas, many times wider than Earth', direction: direction(PROMINENCE, .17) },
            { name: 'Spicules', note: 'Jets of gas shooting up from the surface', direction: direction(-.45, .012) },
        );
    } else {
        landmarks.push({name:'Great Dark Spot',note:'Storm seen by Voyager 2 in 1989',position:NEPTUNE_STORM});
        moon('Triton', 'Orbits opposite Neptune’s spin', .23, .255, .194, 96, 0xe6d5e0);
    }
}
