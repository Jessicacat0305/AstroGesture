// Uranus: you float in its haze, with its narrow rings overhead
import * as THREE from 'three';
import { starMap } from '../bodies.js';
import { direction, rad } from './detail.js';
import { addMoon, buildSky, ringDirection, RING_OBSERVER } from './sky.js';
import { buildWeather } from './weather.js';

const RING_NORMAL = new THREE.Vector3(.28,.77,.60).normalize(), CLOUD_DEPTH = 125;

const SKY = `
uniform float cloudDepth;
uniform vec3 ringNormal,ringObserver;
uniform sampler2D stars;
float convectiveCloud(vec2 p) {
    if(dot(p,p)>3.)return 0.;
    float scallop=hills(p*2.5+9.);
    return (1.-smoothstep(.48,1.27,length(p)+(scallop-.5)*.88))*(.59+.41*scallop);
}

vec3 worldSky(vec3 ray, float angle) {
    float h=max(ray.y,0.);
    vec3 cyan=vec3(.27,.62,.67), space=vec3(.0032,.009,.026);
    float column=exp(-h*10.8);
    vec3 col=mix(space,cyan,column);
    float sunHaze=exp(-angle*angle*16.);
    col+=vec3(.24,.245,.18)*sunHaze*(.22+.78*column);

    if(h>.22) {
        vec2 st=vec2(atan(ray.z,ray.x)*.1591549+.5,asin(ray.y)*.3183099+.5);
        vec2 grid=st*vec2(208.,104.), cell=floor(grid);
        float seed=hash21(cell);
        vec2 centre=.22+.56*vec2(hash21(cell+11.),hash21(cell+32.));
        vec2 dotToStar=fract(grid)-centre;
        float star=step(.981,seed)*exp(-dot(dotToStar,dotToStar)*345.)*(.32+.68*hash21(cell+7.));
        col+=(vec3(.48,.64,.84)*star+texture2D(stars,st).rgb*.026)*smoothstep(.22,.58,h);
    }

    float along=dot(ray,ringNormal);
    vec3 ring=ringObserver-ray*dot(ringObserver,ringNormal)/min(along,-.00001);
    float r=length(ring), aa=clamp(fwidth(r),.001,.008);
    float epsilon=1.-smoothstep(.0055,.0055+aa,abs(r-2.));
    float delta=1.-smoothstep(.0015,.0015+aa,abs(r-1.91));
    float gamma=1.-smoothstep(.0012,.0012+aa,abs(r-1.81));
    float mask=smoothstep(-.018,.077,ray.y)*step(along,-.00001);
    float glint=exp(-angle*angle*9.);
    vec3 dust=mix(vec3(.017,.042,.058),vec3(.16,.21,.22),glint*.70);
    col=mix(col,dust,mask*(epsilon*.72+delta*.34+gamma*.23));
    col+=vec3(.11,.12,.105)*glint*mask*(epsilon*.72+delta*.15+gamma*.10);

    if(ray.y<-.018) {
        float down=max(-ray.y,.023);
        float t=(cloudDepth+cameraPosition.y)/down;
        vec2 point=cameraPosition.xz+ray.xz*t;
        vec2 q=point*vec2(.0017,.0037)+vec2(time*.0045,8.);
        float folds=hills(q);
        float band=.5+.5*sin(q.y*1.29+folds*1.8);
        vec3 deck=mix(vec3(.16,.39,.46),vec3(.38,.68,.69),.21+.42*folds+.19*band);

        float highT=(cloudDepth*.49+cameraPosition.y)/down;
        vec2 high=cameraPosition.xz+ray.xz*highT;
        vec2 veil=high*vec2(.0028,.0052)+vec2(time*.0035,4.);
        float billow=hills(veil);
        float shoulder=noise2(veil+vec2(.23,-.11));
        float layer=smoothstep(.35,.75,billow);
        vec3 lit=mix(vec3(.18,.40,.46),vec3(.56,.76,.75),clamp(.34+billow*.71+(billow-shoulder)*.44,0.,1.));
        deck=mix(deck,lit,.70*layer);
        vec2 drift=vec2(time*.44,0.);
        vec2 patchA=(high-vec2(216.,-640.)-drift)/vec2(75.,105.);
        vec2 patchB=(high-vec2(-238.,-950.)-drift*.7)/vec2(67.,115.);
        float cloud=min(1.,convectiveCloud(patchA)+.82*convectiveCloud(patchB));
        deck=mix(deck,vec3(.88,.98,1.01),cloud*.91);
        deck=mix(deck,cyan,1.-exp(-t*.00020));
        float toward=max(0.,dot(normalize(ray.xz),normalize(sunDir.xz)));
        deck+=vec3(.17,.164,.117)*pow(toward,16.)*exp(-down*7.1);
        col=mix(col,deck,smoothstep(.018,.081,-ray.y));
    }
    return col;
}
`;

export default {
    kind: 6, clouds: true, caption: 'Above Uranus', detail: 'Uranus rotates almost on its side.', tint: 0x77bdbd,
    readings: ['About −195 °C', 'About 90% of your Earth weight', 'Winds up to about 900 km/h', '17 h 14 min'],
    sunNote: 'About 1/19 as wide as from Earth', sun: direction(-.36,.10), sunSize: rad(.014), pitch: -.045, minPitch: -.5, height: 0, way: { from: 1340, glide: 1.1, eye: 60, air: { lit: [.85, 1.18, 1.2], deep: [.18, .38, .42], blaze: [1.7, 1.5, 1.9] } }, fov: 53,
    build(world) {
        const sky = buildSky(world, SKY, { stars: { value: starMap }, cloudDepth: { value: CLOUD_DEPTH }, ringNormal: { value: RING_NORMAL }, ringObserver: { value: RING_OBSERVER } });
        world.landmarks.push(
            { name: 'Epsilon ring', note: 'Uranus’s brightest main ring', direction: ringDirection(2, -.045, RING_NORMAL) },
            { name: 'Titania', note: 'Uranus’s largest moon', position: addMoon(world, .24, .25, .105, 57, 0xd7e1e5).position },
            { name: 'Miranda', note: 'A small moon with giant cliffs', position: addMoon(world, -.18, .185, .109, 52, 0xd0d9de).position },
            { name: 'Ariel', note: '', position: addMoon(world, .77, .265, .169, 68, 0xdce3e8).position },
            { name: 'Oberon', note: '', position: addMoon(world, -1.08, .35, .078, 83, 0xc6c4ca).position },
        );
        buildWeather(world);
        return { sky };
    },
};
