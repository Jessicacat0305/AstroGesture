// Earth: a beach at golden hour. Draw in the wet sand until a wave takes it away, comb the grass, stir the sea, and hold still for the night to come
import * as THREE from 'three';
import { clamp, reducedMotion } from '../helpers.js';
import { AIR, breaker, coastX, daySun, inland, makeEvening, MOON_SIZE, SEA, SHORE } from './coast.js';
import { addSeabirds, COMBED, growGrass, MEADOW, meadow } from './coast-life.js';
import { hangMoon } from './coast-moon.js';
import { layWater, makeWake, WAKE } from './coast-sea.js';
import { paint, mixPaint } from './bake.js';
import { rad } from './detail.js';
import { makeDust } from './dust.js';
import { layGround, ROUND } from './ground.js';
import { rockFace, strewStones } from './stones.js';

const WIND = [-.94, -.34];   // in from the sea
const STONES = [[-8, .2, .76], [-13, 1.05, 1.18], [-21, -.3, .81], [-29, 1.5, 1.43], [-43, .3, 1.1], [7, .9, .62]];   // along the shore, how far out from it, and how big

// The beach, the dune you stand on, and behind it green hills that end in cliffs
const LAND = `${SHORE}${MEADOW}
float ridge(vec2 p){ return 1.-abs(2.*noise2(p)-1.); }
vec4 land(vec2 p){ float r=length(p), s=inland(p), y=profile(s), here=smoothstep(2.,9.,r), back=smoothstep(8.,90.,s); float grass=meadow(p,s);
  y+=here*((noise2(p*.17+5.)-.5)*1.5*smoothstep(9.,16.,s)+(noise2(p*.43)-.5)*.34*smoothstep(7.,11.,s)+(noise2(p*.9+3.)-.5)*.10*smoothstep(5.,8.,s)*(1.-smoothstep(60.,120.,r)));
  vec2 b=(p-vec2(-108.,-276.))/vec2(105.,195.), h=(p-vec2(-179.,-674.))/vec2(182.,227.); float bluff=exp(-dot(b,b)), head=exp(-dot(h,h)), cliff=smoothstep(7.+5.*noise2(p*.05),30.,s);
  float rise=back*(hills(p*.008+9.)*24.+noise2(p*.027)*8.)+mix(back,cliff,.55)*(58.*bluff+74.*head);
  vec2 w=p+12.*vec2(noise2(p*.02+3.),noise2(p*.02+40.)); float cut=ridge(w*.021)*.62+ridge(w*.049+7.)*.38; rise*=1.-.34*smoothstep(.35,1.,cut)*smoothstep(4.,40.,rise);
  rise+=smoothstep(500.,2600.,s)*(60.+420.*hills(p*.0007+4.));
  return vec4(y+rise,grass,0.,0.); }`;

const SOIL = `${SHORE.replace('uniform float clock;', '')}${WAKE}${COMBED}
uniform sampler2D foam, chop; uniform float night;
vec3 gN; float gWet, gGone;   // how the wet sand lies, how much it shines and for how long the water has been gone: haze() lays the sky in it
Soil soil(Soil s,vec2 g,float r,float far,vec2 kind,vec4 trace){
  vec2 gx=dFdx(vAt.xz), gy=dFdy(vAt.xz); float in_=inland(g), y=vAt.y-SEA, grass=kind.x, pixel=length(gx)+length(gy), near=1.-smoothstep(.03,.18,pixel), steep=length(s.lean), broad=noise2(g*.05+2.), patchy=noise2(g*.37);
#define TILE(t,k,o) textureGrad(t,g*k+o,gx*k,gy*k)
#define SIDE(c,a,b,k) textureGrad(foam,vec2(g.c*a,bed*b)*k,vec2(gx.c*a,hx*b)*k,vec2(gy.c*a,hy*b)*k)
  vec4 turf=vec4(.5), turfs=turf, one=turf, two=turf; float fleck=.5, bed=0., cliff=0.; if(grass>.004||y>4.){ turf=TILE(foam,.053,.3); turfs=TILE(foam,.0061,0.); fleck=TILE(foam,.21,0.).r;
    // On a steep slope it lies in beds, seen from the side: from above it would be drawn out all the way down
    bed=y+5.*noise2(g*.021)+.16*dot(g,vec2(.6,.3)); cliff=smoothstep(.45,.85,steep)*smoothstep(3.,8.,y); if(cliff>0.){ float turned=smoothstep(.35,.65,abs(s.lean.x)/max(steep,.01)), hx=dFdx(vAt.y), hy=dFdy(vAt.y);
      one=mix(SIDE(x,.13,1.,.060),SIDE(y,.13,1.,.060),turned); two=mix(SIDE(x,.22,1.,.17),SIDE(y,.22,1.,.17),turned); turf=mix(turf,one,cliff); fleck=mix(fleck,two.r,cliff); }
    grass=smoothstep(.25,.75,grass+((turf.g-.5)*7.+(TILE(foam,.53,.1).r-.5)*12.*near)*grass*(1.-grass)); }
  gWet=0.; gGone=90.; vec3 sand=vec3(0.);
  if(grass<.995||far<26.){
    // Sand: wet where the water has just been, and dark for a while after. Dry sand lies in small ripples
    vec4 grain=vec4(0.,0.,.5,0.), fine=grain; if(near>0.){ grain=TILE(grit,.74,0.); fine=TILE(grit,2.9,.37); } float wet=(1.-smoothstep(.3,2.6+1.5*patchy,in_))*.85, film=0.; if(in_<9.){ gGone=since(in_,g.y); wet=max(wet,exp(-gGone/16.)*.95); film=exp(-gGone/2.6); } gWet=max(film*.95,wet*.35);
    float dry=1.-smoothstep(.05,.6,wet), seen=dry*(1.-smoothstep(0.,.4,abs(trace.x)*90.))*near*smoothstep(5.,8.,in_)*(1.-grass)*(.4+.8*patchy);
    if(seen>.01){ vec4 small=rippled(g+.2*vec2(noise2(g*.8),noise2(g*.8+7.)),.13); s.lean+=small.yz*.06*seen; s.sun*=mix(1.,small.w,seen*.7); } s.lean+=(grain.xy*.20+fine.xy*.26)*near*mix(.28,1.,dry);
    sand=mix(vec3(.56,.455,.335),vec3(.41,.32,.225),clamp(.2+.6*broad+.25*(grain.z-.5)*near,0.,1.)); sand=mix(sand,vec3(.135,.098,.064),wet*.90); sand*=.86+.28*mix(.5,fine.z,near);
    // What you drew. Under the level of the wet sand, water seeps in and stands in it
    float dug=-trace.x*r; if(dug>0.){ sand=mix(sand,vec3(.15,.108,.070),smoothstep(0.,.03,dug)*.75*dry); float pool=smoothstep(0.,.010,dug-.012-.025*max(in_,0.))*(1.-smoothstep(3.2,4.6,in_)); s.lean=mix(s.lean,vec2(0.),pool); sand*=1.-.55*pool; gWet=max(gWet,pool); }
    float dry_=smoothstep(-2.4,0.,in_); s.sheen=mix(.05,.5,wet)*(1.-grass)*(1.-gWet*.5)*dry_; gWet*=(1.-grass)*dry_;   // under water nothing shines
  }
  s.color=sand;
  if(grass>.004||y>4.){
    // Green: short turf that closes up to a meadow with distance
    vec3 lie=TILE(chop,.035,0.).rgb, green=mix(vec3(.052,.074,.024),vec3(.125,.118,.042),smoothstep(.34,.66,turfs.g*.6+turf.g*.4)); green=mix(green,vec3(.20,.150,.068),smoothstep(.52,.70,turf.g)*.55)*(.55+.9*fleck);
    s.lean+=lie.xy*.9*grass*smoothstep(8.,40.,far); s.color=mix(mix(sand,mix(vec3(.25,.195,.125),vec3(.15,.125,.075),turfs.g)*(.6+.8*fleck),smoothstep(4.,11.,y)),green*mix(.7,1.,smoothstep(12.,45.,far)),grass*mix(.42,1.,smoothstep(4.,18.,far)));   // close by you see the sand between the blades
    // Bare rock where it is too steep: beds of it, one on the other, cracked from top to bottom. Seen from the side, so that it isn't drawn out down the cliff
    float bare=steep+(turf.g-.5)*1.3+(fleck-.5)*.5; if(y>4.&&bare>.55){
      float layer=noise2(vec2(bed*.42,1.))*.6+noise2(vec2(bed*1.9,5.))*.4, dark=smoothstep(.56,.40,one.g)*.7+smoothstep(.52,.36,two.g)*.5; vec3 rock=mix(vec3(.19,.155,.120),vec3(.37,.305,.225),layer)*(.55+.9*two.r)*(1.-.62*dark);
      bare=smoothstep(.72,.92,bare)*smoothstep(4.,12.,y); s.color=mix(s.color,rock,bare); s.lean+=(vec2(one.r-.5,two.r-.5)*vec2(1.5,1.9)+(two.g-.5)*1.6)*bare*(1.-smoothstep(.8,4.,pixel)*.6); s.open*=1.-.45*dark*bare; }
  }
  gN=normalize(vec3(-s.lean.x,1.,-s.lean.y)); return s; }`;
// The sky in the wet sand, and by night the sparks that your finger and the last wave leave there
const LOOK = `uniform float clock;
${AIR.replace('vec3 haze(', 'vec3 through(')}
vec3 gleam(vec3 ray);
vec3 haze(vec3 col,vec3 ray,float far){ return through(col+gleam(ray),ray,far); }`;
const DRY = LOOK.replace('vec3 gleam(vec3 ray);', 'vec3 gleam(vec3 ray){ return vec3(0.); }');   // for what is never wet
const GLEAM = `
vec3 gleam(vec3 ray){ if(gWet<.01) return vec3(0.); vec3 back=reflect(ray,gN); back.y=abs(back.y)+.02; float F=.03+.97*pow(1.-clamp(dot(-ray,gN),0.,1.),4.); vec3 col=air(normalize(back))*F*gWet+daylight*.5*gWet*pow(max(dot(normalize(back),sun),0.),90.)*smoothstep(-.01,.03,sun.y);
  if(night>.01){ vec2 w=wakeAt(vAt.xz); float stir=w.y>0.&&w.y<1.?texture2D(wake,w).z:0., spark=smoothstep(.55,.95,texture2D(foam,vAt.zx*.8).a), s=inland(vAt.xz), left=exp(-gGone/1.1)*smoothstep(0.,.5,gGone)*smoothstep(.0,.4,s)*.22*spark*(1.-smoothstep(12.,45.,length(vAt.xz))); col+=night*(seaGlow*(stir*(.35+1.2*spark)+left)+vec3(.45,.85,1.)*stir*spark*.5)*min(1.,gWet*2.); }
  return col; }`;

// Dark, wave-worn stone with barnacles along the waterline
const ROCK = `${SHORE.replace('uniform float clock;', '')}
void rock(inout vec3 n,inout vec3 color,inout float open,float far){ vec3 p=vLocal*3.+vSeed; float lump=stoneNoise(p*1.7), pit=stoneNoise(p*7.3), fine=stoneNoise(p*19.), y=vAt.y-SEA, near=1.-smoothstep(8.,40.,far), wet=(1.-smoothstep(.05,.55+.25*lump,y))*step(inland(vAt.xz),5.);
  color=mix(vec3(.085,.074,.064),vec3(.215,.185,.15),lump*.65+fine*.35)*(1.-.35*smoothstep(.55,.85,stoneNoise(p*12.))*near); color=mix(color,vec3(.27,.25,.21),smoothstep(.66,.86,stoneNoise(p*31.)*.7+pit*.4)*smoothstep(.1,.35,y)*(1.-smoothstep(.45,.8,y))*near*.45); color*=1.-.62*wet;
  n=normalize(n+near*(vec3(pit,lump,fine)-.5)*.55); open=.45+.55*smoothstep(-.6,.6,n.y); }`;

// What a stroke does here: a furrow in the sand, with what came out of it along its edges; and the grass goes down the same way, over a wider stretch
const DIG = `uniform float clock;
vec4 dig(vec4 m,float q,float t,float deep,vec2 at){ float lump=noise2(at*31.+3.), edge=q*(.96+.07*lump), hole=-DUG*.8*deep*(1.-smoothstep(.10,1.06,edge)), heap=HEAPED*.55*deep*smoothstep(.82,1.15,edge)*(1.-smoothstep(1.18,2.,edge))*(.72+.45*lump);
  m.x=mix(min(m.x,hole),m.x+max(0.,heap-max(m.x,0.))*smoothstep(-.003,0.,m.x)*step(1e-4,t)*step(t,.9999),smoothstep(.84,1.02,edge));
  float down=1.-smoothstep(1.5,2.95,q); if(down>.01){ vec2 way=c-a; float old=m.w>0.?mod(clock+1.-m.w,64.):9.; m.y=max(m.y*exp(-old*.7),down); m.z=fract(atan(way.y,way.x)/6.28318531); m.w=mod(clock,64.)+1.; }
  return m; }`;
// And what becomes of it: the next wave that gets there takes it away. Further up only the wind does, and that takes its time
const WASH = `${ROUND.replace('precision highp sampler2D;', '')}${SHORE}
vec4 settle(vec4 m,vec4 around_,float dt){ vec2 uv=gl_FragCoord.xy/float(textureSize(before,0).x)*vec2(1.,2.); float a=(uv.x-.5)*TAU, r=1.7*exp(uv.y*3.14159265), s=inland(r*vec2(sin(a),-cos(a))), gone=s<9.?since(s,-r*cos(a)):90.;
  float washed=s<-.5?1.:1.-smoothstep(0.,dt+.05,gone); m.x=mix(m.x,around_.x,1.-exp(-dt*(.10+washed*7.)))*exp(-dt*(washed*2.6+1./life)); if(mod(clock+1.-m.w,64.)>8.) m.yzw=vec3(0.); return m; }`;

export default {
    kind: 4, caption: 'On Earth', detail: 'Liquid oceans cover about 71% of Earth’s surface.', tint: 0x94bde4,
    readings: ['15 °C on average', '100% of your Earth weight', 'About 78% nitrogen and 21% oxygen', '24 h'],
    sunNote: 'Light reaches Earth in about 8 minutes', sun: daySun, sunSize: rad(.267), pitch: -.105, height: 2.05, way: { from: 2000, glide: 1.6, air: { lit: [1.55, 1.18, .86], deep: [.34, .38, .50], blaze: [3.4, 1.35, .42] } }, fov: 53,
    *build(world) {
        const { group, weather, finger, landmarks } = world, evening = makeEvening(world), { looks, tiles } = evening, waves = makeWake(), wake = { value: waves.wake.value }; yield;
        looks.seaGlow.value.set(.020, .34, .62); yield mixPaint([...tiles.jobs, ...waves.jobs]);
        for (const [material, target, strips] of tiles.jobs) yield* paint(target, material, strips);
        const rocks = STONES.map(([z, out, size]) => new THREE.Vector3(coastX(z) + out, z, size));
        const shared = { ...looks, wake, travel: weather.travel, calm: { value: reducedMotion ? 0 : 1 } };
        const ground = yield* layGround(world, { land: LAND, look: LOOK, soil: SOIL + GLEAM, looks: shared, wind: WIND, steep: .05, marks: { dig: DIG, settle: WASH, life: 90, looks: { clock: looks.clock } }, *things(ground) {
            return yield* strewStones(world, ground, { face: rockFace({ look: DRY, skin: ROCK }, ground), seed: 39, big: rocks.map(({ x, y, z }) => [x, y, z]), many: 60, pebbles: 300, near: 4, reach: 60, sizes: [.05, .34], accept: (x, z, rand) => { const s = inland(x, z); return s > 1 && rand() < (s < 7 ? .30 : .7); } });
        } });
        layWater(group, ground.uniforms, rocks); yield;
        const turnGrass = yield* growGrass(group, ground.uniforms); weather.move = addSeabirds(group, weather, looks); weather.move();
        const { moon } = evening, turnMoon = hangMoon(group, looks, world.site.sun); landmarks.push({ name: 'The Moon', note: 'Earth’s only natural satellite', direction: moon.direction, size: MOON_SIZE }); yield;
        const dust = makeDust(world, ground, { look: DRY, tint: [.86, .68, .48], wind: WIND, weight: 9.81, puffs: 60, grains: 500 }), before = new THREE.Vector3(); let drew = false; yield;
        const { lamp } = ground, on = new THREE.Vector3();
        // The sea in front of the sand: where a line from your eyes meets the water, if it does before it meets the ground
        const afloat = (ray, spot) => { if (ray.y > -.05) return null; const t = (SEA - 2.05) / ray.y; if (spot && spot.r < t * Math.hypot(ray.x, ray.z) * .985) return null; on.set(ray.x * t, SEA, ray.z * t); return inland(on.x, on.z) < 0 ? on : null; };
        const heard = { rub: 0, thumps: 0, force: 0, wave: 0, big: 0 }; let tide = 0;
        return { sky: evening.sky, ground, wonders: [moon], heard, touch: k => { dust.burst(k * .6); heard.thumps++; heard.force = k * .5; }, draws: ray => !!(ground.hit(ray) ?? afloat(ray)), warm: [() => ground.marks.warm(), waves.spread], update(dt, time, camera) {
            const spot = ground.draw(dt), sea = finger.touching ? afloat(finger.ray, spot) : null, at = sea ?? spot, damp = at && inland(at.x, at.z) < 4.5; evening.update(dt, finger, damp || moon.near > 0); looks.near.value = moon.near ?? 0; turnMoon(moon.direction, evening.toSky);
            waves.update(dt, damp ? at : null, finger.speed); wake.value = waves.wake.value; weather.flash.value = evening.looks.night.value;   // for the sound: how far the night has come
            if (at) lamp.set(at.x * .97, at.y + Math.hypot(at.x, at.z) * .055, at.z * .97, Math.min(1, lamp.w + dt * 5)); else lamp.w = Math.max(0, lamp.w - dt * 3);
            heard.rub = at ? clamp(finger.speed / 1.6) ** .6 * (sea ? .5 : .8) : 0; tide = reducedMotion ? tide + dt : time; breaker(tide, heard);   // in a picture that stands still you still hear them
            const dry = spot && !sea && inland(spot.x, spot.z) > 4.5 && meadow(spot.x, spot.z) < .3; if (dry && drew && !reducedMotion) dust.plough(spot, (spot.x - before.x) / dt, (spot.z - before.z) / dt, dt); if (dry) before.copy(spot); drew = dry; dust.update(dt);
            ground.marks.update(dt); ground.turn(camera); turnGrass(camera);
        } };
    },
};
