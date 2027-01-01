// Saturn: you float above its clouds, under the rings
import * as THREE from 'three';
import { planets } from '../bodies.js';
import { direction, rad } from './detail.js';
import { addMoon, buildSky, ringDirection, RING_OBSERVER } from './sky.js';
import { buildWeather } from './weather.js';

const RING_NORMAL = new THREE.Vector3(-.21, .72, .66).normalize(), BANK = new THREE.Vector2(-295,-1160);
const CASSINI_INNER = 1.95, CASSINI_OUTER = 2.03;

const SKY = `
uniform vec3 ringNormal,ringObserver;
uniform sampler2D rings;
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
        vec2 bank=(point-vec2(${BANK.x.toFixed(1)},${BANK.y.toFixed(1)})-drift)/vec2(285.,207.);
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

export default {
    kind: 2, clouds: true, caption: 'Above Saturn', detail: 'Sunlight takes about 80 minutes to reach the cloud tops.', tint: 0xcfaa7b,
    readings: ['About −140 °C at the cloud tops', 'About 107% of your Earth weight', 'Winds up to 1,800 km/h', '10 h 33 min'],
    sunNote: 'Sunlight takes 80 minutes to get here', sun: direction(-2.76, -0.068), sunSize: rad(0.028), pitch: 0.016, minPitch: -0.5, height: 0, way: { from: 1650, glide: 1.1, eye: 60, air: { lit: [1.2, 1.0, .68], deep: [.36, .26, .15], blaze: [2.6, 1.1, .7] } }, fov: 53,   // no staring straight down into clouds streaming past
    build(world) {
        const sky = buildSky(world, SKY, { rings: planets[5].uniforms.ringMap, ringNormal: { value: RING_NORMAL }, ringObserver: { value: RING_OBSERVER } });
        const along = (radius, angle) => ringDirection(radius, angle, RING_NORMAL), titan = addMoon(world, -0.35, 0.29, 0.13, 4), enceladus = addMoon(world, 0.49, 0.26, 0.06, 12);
        world.landmarks.push(
            { name: 'A ring', direction: along(2.16, -.10) },
            { name: 'B ring', direction: along(1.76, -.19) },
            { name: 'Cassini Division', note: 'A 4,800 km gap', direction: along((CASSINI_INNER + CASSINI_OUTER) / 2, .02) },
            { name: 'Titan', note: 'Bigger than Mercury', position: titan.position },
            { name: 'Enceladus', note: 'Sprays ice into space', position: enceladus.position },
            { name: 'Storm clouds', note: 'High clouds rise above Saturn’s deeper belts', position: new THREE.Vector3(BANK.x, -155 - BANK.length() * .054, BANK.y) },
        );
        buildWeather(world);
        return { sky };
    },
};
