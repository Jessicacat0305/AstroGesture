// Mars: dunes of fine sand under a butter-coloured sky, late in the afternoon. The Sun is white here, and the sky around it blue
import * as THREE from 'three';
import { direction, rad, terrainNoise } from './detail.js';
import { layGround } from './ground.js';
import { addMoon, addSkyPlanet, buildSky, SKY_OBJECT_DISTANCE } from './sky.js';
import { raiseMesa, rockFace, strewStones } from './stones.js';

const WIND = [.848, .53];   // from far on the left to near on the right, so that the crests of the dunes lead your eye away

// What the light and the air are like
const LOOK = `
const vec3 SUNLIGHT=vec3(6.4,4.6,3.0), HAND=vec3(5.6,2.6,.86);
// The air that way. angle: how far it is from the Sun. Martian dust sends blue light on almost straight, and scatters the rest all over the sky
vec3 air(vec3 ray,float angle){ float h=max(ray.y,0.); vec3 col=mix(vec3(.66,.36,.185),vec3(.21,.12,.085),1.-exp(-h*2.9));
  col=mix(col,vec3(.40,.56,.78),.80*exp(-angle*angle*26.)); return col+vec3(.44,.50,.58)*exp(-angle*11.)+vec3(.20,.125,.07)*exp(-angle*2.4); }
vec3 heaven(vec3 n){ return mix(vec3(.17,.095,.06),vec3(.34,.21,.14),n.y*.5+.5)+vec3(.15,.19,.25)*max(0.,dot(n,normalize(vec3(sun.x,.3,sun.z)))); }
float shaded(vec3 p){ return 1.; }
vec3 haze(vec3 col,vec3 ray,float far){ float angle=acos(clamp(dot(ray,sun),-1.,1.)); return mix(col,air(vec3(ray.x,max(ray.y,.012),ray.z),angle)*.94,1.-exp(-far*.00036)); }
`;
const SKY = `${LOOK.replace(/\bsun\b/g, 'sunDir')}
vec3 worldSky(vec3 ray,float angle){ vec3 col=air(ray,angle); float h=max(ray.y,0.);
  // High, thin clouds of ice, which shimmer like the inside of a shell near the Sun. Curiosity has seen them at dusk
  vec2 q=ray.xz/(h+.16); q=vec2(q.x*.94+q.y*.34,q.y*.94-q.x*.34)*vec2(.55,1.25)+vec2(time*.006,0.); vec2 w=vec2(hills(q*1.3+4.),hills(q*1.1+19.)); float veil=hills(q*1.7+w*1.9), thread=hills(q*vec2(2.2,8.)+w*4.1+7.);
  float ice=smoothstep(.46,.78,veil*.72+thread*.34)*smoothstep(.03,.22,h); vec3 pearl=.5+.5*cos(6.2831853*(angle*3.4+veil*1.5+vec3(.02,.35,.62)));
  col+=ice*(vec3(.20,.17,.15)+mix(vec3(.5),pearl,.55)*vec3(.34,.36,.40)*exp(-angle*3.)); return col; }`;

const LAND = `
// A dune: gently up its windward side, and down the other as steeply as sand will lie. x: how far downwind of its crest
float dune(float x,float tall,float length_){ float up=clamp(1.+x/length_,0.,1.), lee=tall-.62*x; return x<0.?tall*up*up*(3.-2.*up):.5*(lee+sqrt(lee*lee+.02*tall)); }
float sway(float across){ return (noise2(vec2(across*.0105+20.,2.3))-.5)*74.+(noise2(vec2(across*.034,7.9))-.5)*17.; }
vec4 land(vec2 p){ float r=length(p), along=dot(p,wind), across=dot(p,vec2(-wind.y,wind.x)), far=smoothstep(60.,420.,r);
  float u=along+sway(across)-sway(0.)+6., k=floor(u/74.), x=u-(k+.74)*74., tall=mix(3.3,9.5,far)*(.35+1.1*noise2(vec2(across*.013+k*3.7,k*5.1)));
  float y=dune(x,tall,50.), lee=smoothstep(0.,.6,x)*smoothstep(tall/.62,tall/.62-1.5,x);
  y+=(noise2(p*.041+7.)-.5)*.9*smoothstep(4.,30.,r)+(hills(p*.0022+3.)-.5)*34.*smoothstep(150.,900.,r);
  float big=textureLod(ripples,vec2(along,across)/(2.3*WAVES)+noise2(p*.05)*.01,0.).r; y+=big*.10*(1.-lee)*(1.-smoothstep(90.,220.,r));
  float range=smoothstep(4300.,7600.,r)*(1.-smoothstep(10000.,17000.,r)), crag=1.-abs(2.*hills(p*.00052+11.)-1.); y+=range*(120.+760.*crag*crag);
  return vec4(y,0.,1.-lee,0.); }`;

const SOIL = `
uniform float time;
Soil soil(Soil s,vec2 g,float r,float far,vec2 kind,vec4 trace){
  float broad=noise2(g*.021+5.), patchy=noise2(g*.37), fresh=trace.y, calm=(1.-smoothstep(.0,.5,fresh))*kind.y;
  vec2 bent=g+.16*vec2(noise2(g*.9),noise2(g*.9+7.)); vec4 small=rippled(bent,.115); float seen=calm*(.45+.75*patchy);
  s.lean+=small.yz*.075*seen; s.sun*=mix(1.,small.w,seen);
  vec4 grain=texture2D(grit,g*.74), fine=texture2D(grit,g*2.9+.37); s.lean+=(grain.xy*.35+fine.xy*.30)*(1.-smoothstep(6.,26.,far));
  vec3 dust=vec3(.60,.318,.158), sand=vec3(.36,.168,.082);
  s.color=mix(dust,sand,clamp(.25+.5*broad+.35*small.x*seen+.2*(grain.z-.5),0.,1.)); s.color=mix(s.color,vec3(.215,.092,.046),fresh*.72); s.color*=.82+.36*mix(grain.z,fine.z,.4);
  s.sheen=.16; return s; }`;

// Rock: dark where the wind keeps it clean, with dust on everything that lies flat
const ROCK = `
void rock(inout vec3 n,inout vec3 color,inout float open,float far){ vec3 dust=vec3(.58,.315,.16);
#ifdef MESA
  float y=vAt.y+4.*noise2(vAt.xz*.02), bed=hash21(vec2(floor(y*.31),3.))*.55+hash21(vec2(floor(y*.83+.3),9.))*.30+hash21(vec2(floor(y*2.3),5.))*.15, run=noise2(vec2(dot(vAt.xz,vec2(.31,.27)),y*.035));
  color=mix(vec3(.235,.105,.056),vec3(.60,.345,.20),bed*.75+run*.30); color=mix(color,dust,smoothstep(.42,.80,n.y)*.85); n=normalize(n+.34*(vec3(noise2(vAt.xy*.33),bed,noise2(vAt.zy*.33))-.5)); open=.62+.38*n.y;
#else
  vec3 p=vLocal*3.+vSeed; float lump=stoneNoise(p*1.7), pit=stoneNoise(p*7.3), fine=stoneNoise(p*19.), layer=stoneNoise(vec3(0.,dot(vLocal,vec3(.35,1.,.2))*26.+vSeed+lump*2.,0.)), seen=1.-smoothstep(8.,40.,far);
  color=mix(vec3(.155,.088,.062),vec3(.34,.185,.115),lump*.7+layer*.3)*(1.-.45*smoothstep(.62,.8,pit)*seen)*(.8+.4*fine); n=normalize(n+seen*(vec3(pit,lump,fine)-.5)*.42+.18*(layer-.5)*vec3(0.,1.,0.));
  color=mix(color,dust*.92,smoothstep(.35,.92,n.y)*.72); open=.5+.5*smoothstep(-.5,.6,n.y);
#endif
}`;

export default {
    kind: 0, caption: 'On Mars', detail: 'The Sun looks two-thirds as wide as it does from Earth.', tint: 0xa56142,
    readings: ['About −65 °C', '38% of your Earth weight', 'Less than 1% as thick as Earth’s', '24 h 39 min'],
    sunNote: 'Two-thirds as wide as from Earth', sun: direction(-0.28, 0.135), sunSize: rad(0.175), pitch: -0.07, height: 2.65, descent: 155, fov: 51,
    *build(world) {
        const { group, landmarks, time } = world, sky = buildSky(world, SKY);
        const mesas = [[250, -718, 128, 82, 124, .5, 3], [-900, -1290, 210, 120, 168, 1.1, 5], [330, -2700, 330, 190, 232, 2.2, 8], [1010, -930, 150, 100, 118, .2, 11], [760, 620, 160, 95, 130, .9, 14], [-980, 880, 190, 110, 150, 2.6, 17]];
        const ground = yield* layGround(world, { land: LAND, look: LOOK, soil: SOIL, looks: { time }, wind: WIND, *things(ground) {
            const stone = rockFace({ look: LOOK, skin: ROCK }, ground), cliff = rockFace({ look: LOOK, skin: ROCK, mesa: true }, ground);
            const casts = yield* strewStones(world, ground, { face: stone, seed: 41, big: [[-6.8, -8.6, .62], [9.4, -11.5, .85], [-15.5, -14, 1.15], [13.5, -21, 1.5], [-8.1, -7.4, .26], [10.9, -10.4, .30], [17, -30, .9], [5.2, 7.5, .8]], many: 90, pebbles: 420, near: 5, reach: 90, accept: (x, z, rand) => terrainNoise(x * .07 + 3, z * .07) > .56 + .2 * rand() });
            for (const [x, z, wide, deep, tall, turn, seed] of mesas) casts.push(yield* raiseMesa(world, ground, { face: cliff, x, z, wide, deep, tall, turn, seed }));
            return casts;
        } });
        const phobos = addMoon(world, 0.27, 0.29, 0.087, 74).position;
        landmarks.push(
            { name: 'Phobos', note: 'Circles Mars three times a day', position: phobos },
            { name: 'Earth', note: 'A bright evening star, as Curiosity saw it', position: addSkyPlanet(group, .23, .142, new THREE.Color(2.1, 2.8, 4.2)) },
        );
        const { lamp } = ground;
        return { sky, ground, update(dt, t, camera) {
            direction(0.27 - Math.sin(t * .028) * .59, 0.29, phobos).multiplyScalar(SKY_OBJECT_DISTANCE);
            const spot = ground.draw(dt); if (spot) lamp.set(spot.x * .97, spot.y + spot.r * .055, spot.z * .97, Math.min(1, lamp.w + dt * 5)); else lamp.w = Math.max(0, lamp.w - dt * 3);
            ground.marks.update(dt); ground.turn(camera);
        } };
    },
};
