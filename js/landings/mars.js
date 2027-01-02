// Mars: dunes of fine sand under a butter-coloured sky, late in the afternoon. The Sun is white here, and the sky around it blue
import * as THREE from 'three';
import { clamp, damp, mix, reducedMotion } from '../helpers.js';
import { direction, lumps, rad, terrainNoise } from './detail.js';
import { makeDevil, makeDust } from './dust.js';
import { layGround } from './ground.js';
import { lens } from './lens.js';
import { marsSky } from './mars-sky.js';
import { raiseMesa, rockFace, strewStones } from './stones.js';

const WIND = [.848, .53];   // from far on the left to near on the right, so that the crests of the dunes lead your eye away

// What the light and the air are like
const LOOK = `uniform vec4 devil;
const vec3 SUNLIGHT=vec3(6.4,4.6,3.0), HAND=vec3(5.6,2.6,.86);
// The air that way. angle: how far it is from the Sun. Martian dust sends blue light on almost straight, and scatters the rest all over the sky
vec3 air(vec3 ray,float angle){ float h=max(ray.y,0.); vec3 col=mix(vec3(.66,.36,.185),vec3(.21,.12,.085),1.-exp(-h*2.9));
  col=mix(col,vec3(.40,.56,.78),.80*exp(-angle*angle*26.)); return col+vec3(.44,.50,.58)*exp(-angle*11.)+vec3(.20,.125,.07)*exp(-angle*2.4); }
vec3 heaven(vec3 n){ return mix(vec3(.17,.095,.06),vec3(.34,.21,.14),n.y*.5+.5)+vec3(.15,.19,.25)*max(0.,dot(n,normalize(vec3(sun.x,.3,sun.z)))); }
// A dust devil throws a long, soft shadow. up: how far up it the light passes that is on its way to p
float shaded(vec3 p){ if(devil.w<.01) return 1.; vec2 d=p.xz-devil.xz, s=normalize(sun.xz); float along=-dot(d,s), off=dot(d,vec2(-s.y,s.x)), up=(along*sun.y/length(sun.xz)+p.y-devil.y)/27.;
  if(along<0.||up<0.||up>1.) return 1.; float w=.45+2.6*pow(up,.82); return 1.-.66*devil.w*exp(-off*off/(w*w))*smoothstep(0.,1.4,along)*smoothstep(0.,.045,up)*(1.-smoothstep(.45,1.,up)); }
// Most of the dust hangs low: 700 m up there is a third as much
vec3 haze(vec3 col,vec3 ray,float far){ float angle=acos(clamp(dot(ray,sun),-1.,1.)), k=ray.y*far/700., way=far*exp(-max(cameraPosition.y,0.)/700.)*(abs(k)<.001?1.:(1.-exp(-k))/k); return mix(col,air(vec3(ray.x,max(ray.y,.012),ray.z),angle)*.94,1.-exp(-way*.00036)); }
`;
const LAND = `
// A dune: gently up its windward side, and down the other as steeply as sand will lie (steep). x: how far downwind of its crest
float dune(float x,float tall,float length_,float steep){ float up=clamp(1.+x/length_,0.,1.), lee=tall-steep*x; return x<0.?tall*up*up*(3.-2.*up):.5*(lee+sqrt(lee*lee+.02*tall)); }
float sway(float across){ return (noise2(vec2(across*.0105+20.,2.3))-.5)*74.+(noise2(vec2(across*.034,7.9))-.5)*24.+(noise2(vec2(across*.11,4.7))-.5)*5.; }
vec4 land(vec2 p){ float r=length(p), along=dot(p,wind), across=dot(p,vec2(-wind.y,wind.x)), far=smoothstep(60.,420.,r);
  float u=along+sway(across)-sway(0.)+6., k=floor(u/74.), x=u-(k+.74)*74., tall=mix(3.3,9.5,far)*(.35+1.1*noise2(vec2(across*.013+k*3.7,k*5.1)));
  float steep=mix(.30,.62,smoothstep(.30,.52,noise2(vec2(across*.026+k*2.3,k*1.7)))), y=dune(x,tall,50.,steep), lee=smoothstep(0.,.6,x)*smoothstep(tall/steep,tall/steep-1.5,x)*smoothstep(.40,.56,steep);
  y+=(noise2(p*.041+7.)-.5)*.9*smoothstep(4.,30.,r)+(hills(p*.0022+3.)-.5)*34.*smoothstep(150.,900.,r);
  float big=textureLod(ripples,vec2(along,across)/(2.3*WAVES)+noise2(p*.05)*.01,0.).r; y+=big*.10*(1.-lee)*(1.-smoothstep(90.,220.,r));
  float range=smoothstep(4300.,7600.,r)*(1.-smoothstep(10000.,17000.,r)), crag=1.-abs(2.*hills(p*.00052+11.)-1.); y+=range*(120.+760.*crag*crag);
  return vec4(y,0.,1.-lee,0.); }`;

const SOIL = `
uniform float time, gust, travel;
Soil soil(Soil s,vec2 g,float r,float far,vec2 kind,vec4 trace){ vec2 lies_=s.lean;
  float broad=noise2(g*.021+5.), patchy=noise2(g*.37), fresh=trace.y, calm=(1.-smoothstep(.0,.5,fresh))*kind.y;
  vec2 bent=g+.16*vec2(noise2(g*.9),noise2(g*.9+7.)); vec4 small=rippled(bent,.115); float seen=calm*(.45+.75*patchy);
  s.lean+=small.yz*.075*seen; s.sun*=mix(1.,small.w,seen);
  vec4 grain=texture2D(grit,g*.74), fine=texture2D(grit,g*2.9+.37), clod=vec4(0.,0.,.5,0.);
  // Fresh sand is rougher. But on a side that you see aslant every grain would be drawn out into a hair, so there it is smooth
  if(fresh>.01){ float plain=1.-abs(dot(normalize(gx),normalize(gy))); grain=textureGrad(grit,g*.74,gx*.74,gy*.74); fine=textureGrad(grit,g*2.9+.37,gx*2.9,gy*2.9); clod=textureGrad(grit,g*.27+.6,gx*.27,gy*.27);
    vec4 none=vec4(0.,0.,.5,0.); grain=mix(none,grain,plain); fine=mix(none,fine,plain); clod=mix(none,clod,plain); s.lean+=(clod.xy*.5+grain.xy*.45)*fresh*(1.-smoothstep(12.,34.,far)); }
  s.lean+=(grain.xy*.35+fine.xy*.30)*(1.-smoothstep(6.,26.,far));
  vec3 dust=vec3(.60,.318,.158), sand=vec3(.36,.168,.082);
  s.color=mix(dust,sand,clamp(.25+.5*broad+.35*small.x*seen+.2*(grain.z-.5),0.,1.)); s.color=mix(s.color,vec3(.205,.086,.043),max(fresh*.78,trace.z*.62)); s.color*=.82+.36*mix(grain.z,fine.z,.4)+fresh*.5*(clod.z-.5);
  // A face as steep as sand will lie keeps coming down, in tongues
  float lee=1.-kind.y; if(lee>.01){ vec2 down=vec2(-wind.y,wind.x), q=vec2(dot(g,down),dot(g,wind)); q.x+=.8*noise2(q*.31); float a=noise2(q*vec2(1.2,.15)+7.), b=noise2(q*vec2(1.2,.15)+vec2(7.24,7.)), c=noise2(q*vec2(4.3,.5)+3.); s.lean+=down*(a-b)*.9*lee; s.color*=1.+lee*(.44*(a-.5)+.24*(c-.5)); }
  // In a gust sand streams over it, a hand's breadth above the ground
  vec2 f=vec2(dot(g,wind)-travel*1.6,dot(g,vec2(-wind.y,wind.x))); f.y+=1.3*noise2(f*vec2(.11,.35)+3.); float stream=smoothstep(.50,.86,noise2(f*vec2(.16,1.7))*.62+noise2(f*vec2(.5,4.6)+9.)*.42)*(.10+.90*gust)*smoothstep(3.,9.,far)*(1.-smoothstep(70.,190.,far));
  s.color=mix(s.color,dust*1.12,stream*.62); s.lean=mix(s.lean,lies_,stream*.5); s.sun=mix(s.sun,max(s.sun,.55*s.open),stream*.6);
  s.sheen=.16*(1.-.8*fresh); return s; }`;
// The track of a dust devil: the bright dust is gone, the ripples are still there
const SWEEP = `vec4 dig(vec4 m,float q,float t,float deep,vec2 at){ float n=noise2(at*36.)*.5+noise2(at*95.+4.)*.3, c=1.-smoothstep(.45,1.05,q+n-.4); m.z=max(m.z,c*deep); m.x*=1.-.05*c; return m; }`;

// Rock: dark where the wind keeps it clean, with dust on everything that lies flat
const ROCK = `
void rock(inout vec3 n,inout vec3 color,inout float open,float far){ vec3 dust=vec3(.58,.315,.16);
#ifdef MESA
  float y=vAt.y+4.*noise2(vAt.xz*.02), bed=hash21(vec2(floor(y*.31),3.))*.55+hash21(vec2(floor(y*.83+.3),9.))*.30+hash21(vec2(floor(y*2.3),5.))*.15, run=noise2(vec2(dot(vAt.xz,vec2(.31,.27)),y*.035));
  color=mix(vec3(.235,.105,.056),vec3(.60,.345,.20),bed*.75+run*.30); color=mix(color,dust,smoothstep(.42,.80,n.y)*.85); n=normalize(n+.34*(vec3(noise2(vAt.xy*.33),bed,noise2(vAt.zy*.33))-.5)); open=.62+.38*n.y;
#else
  vec3 p=vLocal*3.+vSeed; float lump=stoneNoise(p*1.7), pit=stoneNoise(p*7.3), fine=stoneNoise(p*19.), layer=stoneNoise(vec3(0.,dot(vLocal,vec3(.35,1.,.2))*26.+vSeed+lump*2.,0.)), seen=1.-smoothstep(8.,40.,far);
  color=mix(vec3(.155,.088,.062),vec3(.34,.185,.115),lump*.7+layer*.3)*(1.-.45*smoothstep(.62,.8,pit)*seen)*(.8+.4*fine); n=normalize(n+seen*(vec3(pit,lump,fine)-.5)*.34+.22*(layer-.5)*vec3(0.,1.,0.));
  color=mix(color,dust*.92,smoothstep(.45,.95,n.y)*.62); open=.5+.5*smoothstep(-.5,.6,n.y);
#endif
}`;

export default {
    kind: 0, caption: 'On Mars', detail: 'The Sun looks two-thirds as wide as it does from Earth.', tint: 0xa56142,
    readings: ['About −65 °C', '38% of your Earth weight', 'Less than 1% as thick as Earth’s', '24 h 39 min'],
    sunNote: 'Two-thirds as wide as from Earth', sun: direction(-0.28, 0.135), sunSize: rad(0.175), pitch: -0.07, height: 2.65, way: { from: 2200, glide: 1.9, air: { lit: [1.22, .80, .50], deep: [.40, .205, .11], blaze: [3.4, 1.35, .38] } }, fov: 51,
    *build(world) {
        const { landmarks, time, weather, finger } = world, { sky, wonders, update: turnSky } = marsSky(world, LOOK);
        const mesas = [[250, -718, 128, 82, 124, .5, 3], [-900, -1290, 210, 120, 168, 1.1, 5], [330, -2700, 330, 190, 232, 2.2, 8], [1010, -930, 150, 100, 118, .2, 11], [760, 620, 160, 95, 130, .9, 14], [-980, 880, 190, 110, 150, 2.6, 17]];
        const ground = yield* layGround(world, { land: LAND, look: LOOK, soil: SOIL, looks: { time, gust: weather.gust, travel: weather.travel, devil: { value: new THREE.Vector4(0, 0, 0, 0) } }, wind: WIND, marks: { pens: { sweep: SWEEP } }, *things(ground) {
            const stone = rockFace({ look: LOOK, skin: ROCK }, ground), cliff = rockFace({ look: LOOK, skin: ROCK, mesa: true }, ground);
            const casts = yield* strewStones(world, ground, { face: stone, seed: 41, big: [[-6.8, -8.6, .62], [9.4, -11.5, .85], [-15.5, -14, 1.15], [13.5, -21, 1.5], [-8.1, -7.4, .26], [10.9, -10.4, .30], [17, -30, .9], [5.2, 7.5, .8]], many: 90, pebbles: 420, near: 5, reach: 90, accept: (x, z, rand) => terrainNoise(x * .07 + 3, z * .07) > .56 + .2 * rand() });
            for (const [x, z, wide, deep, tall, turn, seed] of mesas) casts.push(yield* raiseMesa(world, ground, { face: cliff, x, z, wide, deep, tall, turn, seed }));
            return casts;
        } });
        landmarks.push(
            { name: 'Layered mesa', note: 'Erosion left these rock layers standing', direction: new THREE.Vector3(mesas[0][0], ground.height(mesas[0][0], mesas[0][1]) + mesas[0][4], mesas[0][1]).normalize() },
            { name: 'Dust storm', note: 'Can grow to cover the whole planet', direction: direction(.98, .07) },
        );
        const { lamp, marks } = ground, dust = makeDust(world, ground, { look: LOOK, wind: WIND }), devil = makeDevil(world, ground, { look: LOOK, lumps: yield* lumps(), wind: WIND });
        const here = new THREE.Vector2(), from = new THREE.Vector2(), middle = new THREE.Vector2(), before = { x: 0, z: 0, on: false }; let held = false, left = 0, size = 1, swept = false;
        // Hold still and the air begins to turn. While it is under your hand it grows and goes where you go. Let go, and it wanders off with the wind and falls apart
        function whirl(dt, t, spot) {
            const d = devil.at, away = spot ? Math.hypot(spot.x - d.x, spot.z - d.z) : Infinity;
            if (held && away > .6 * spot?.r || !spot) held = false;
            if (!held && spot && finger.still > .32 && (d.w < .04 || away < .25 * spot.r)) { held = true; if (d.w < .04) { d.set(spot.x, spot.y, spot.z, .02); size = mix(.72, 1.5, clamp(spot.r / 34)); swept = false; } }
            if (held) { const k = 1 - Math.exp(-2.6 * dt), most = .9 * spot.r * dt / Math.max(away, 1e-3); d.x += (spot.x - d.x) * Math.min(k, most); d.z += (spot.z - d.z) * Math.min(k, most); d.w = damp(d.w, 1, 1.55, dt); left = 3.2; }
            else if (d.w > 0) { left -= reducedMotion ? 9 : dt; if (!reducedMotion) { d.x += (WIND[0] * 1.5 + Math.sin(t * .9) * .9) * dt; d.z += (WIND[1] * 1.5 + Math.cos(t * .7) * .9) * dt; } d.w = Math.max(0, d.w - dt * (spot && finger.still > .32 ? 2.4 : left < 0 ? .34 : .03)); }
            devil.update(dt, size, held && d.w > .62, clamp(lens.open * 3)); if (d.w < .02) return;
            d.y = ground.height(d.x, d.z); const r = Math.hypot(d.x, d.z);
            if (Math.random() < dt * 26 * d.w) { const a = Math.random() * 7, R = size * mix(.35, 1, Math.random()), v = mix(2, 4.5, Math.random()), x = d.x + Math.cos(a) * R, z = d.z + Math.sin(a) * R; for (let i = 0; i < 5; i++) dust.grain(x, d.y, z, -Math.sin(a) * v, mix(.6, 3.4, Math.random()), Math.cos(a) * v, mix(.4, 1.2, Math.random())); if (Math.random() < .5) dust.puff(x, d.y, z, -Math.sin(a) * v * .6, .3, Math.cos(a) * v * .6, size * mix(.35, .8, Math.random()), mix(.9, 1.8, Math.random()), .20 * d.w); }
            if (r > 2.2 && r < 36) { ground.onMap({ x: d.x, z: d.z, r }, swept && from, here); if (!swept) from.copy(here); const wide = clamp(.62 * size / r, .03, .12); if (!swept || here.distanceTo(from) > wide * .12) { marks.line(from, middle.copy(from).lerp(here, .5), here, .9 * d.w, .9 * d.w, marks.pens.sweep, wide); from.copy(here); swept = true; } }
        }
        const heard = { rub: 0, whirl: 0, sparks: 0, thumps: 0, force: 0 };
        // There is one out there when you come, so that you know of them
        const arrive = () => { dust.rest(); if (reducedMotion) return; devil.at.set(2, 0, -56, .9); size = 1.8; left = 4.2; swept = false; };
        return { sky, ground, dust, wonders, arrive, touch: k => { dust.burst(k); heard.thumps++; heard.force = k; }, heard, draws: ray => !!ground.hit(ray), warm: [() => marks.warm()], update(dt, t, camera) {
            turnSky(dt, t);
            const spot = ground.draw(dt, !held); if (spot) lamp.set(spot.x * .97, spot.y + spot.r * .055, spot.z * .97, Math.min(1, lamp.w + dt * 5)); else lamp.w = Math.max(0, lamp.w - dt * 3);
            const vx = spot && before.on ? (spot.x - before.x) / Math.max(dt, 1e-3) : 0, vz = spot && before.on ? (spot.z - before.z) / Math.max(dt, 1e-3) : 0; heard.rub = spot && !held ? clamp(Math.hypot(vx, vz) / (spot.r * 1.6)) ** .6 : 0;
            if (spot && before.on && !held && !reducedMotion) dust.plough(spot, vx, vz, dt);
            if (spot) Object.assign(before, { x: spot.x, z: spot.z }); before.on = !!spot;
            whirl(dt, t, spot); const { at } = devil; heard.whirl = at.w / (1 + (Math.hypot(at.x, at.z) / 15) ** 2); if (devil.sparked) { devil.sparked = false; heard.sparks++; } dust.update(dt); marks.update(dt, 1 + 3 * weather.gust.value); ground.turn(camera);
        } };
    },
};
