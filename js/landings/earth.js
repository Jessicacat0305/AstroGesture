// Earth: a beach at golden hour. Draw in the wet sand until a wave takes it away, comb the grass, stir the sea, and hold still for the night to come
import * as THREE from 'three';
import { reducedMotion } from '../helpers.js';
import { AIR, coastX, daySun, inland, makeEvening, SEA, SHORE } from './coast.js';
import { addSeabirds, COMBED, growGrass, MEADOW } from './coast-life.js';
import { layWater, makeWake, WAKE } from './coast-sea.js';
import { paint, mixPaint } from './bake.js';
import { rad } from './detail.js';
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
  vec2 w=p+12.*vec2(noise2(p*.02+3.),noise2(p*.02+40.)); float cut=ridge(w*.021)*.62+ridge(w*.049+7.)*.28+ridge(w*.11)*.10; rise*=1.-.34*smoothstep(.35,1.,cut)*smoothstep(4.,40.,rise); rise+=(ridge(w*.21)-.5)*.8*smoothstep(12.,40.,rise);
  rise+=smoothstep(500.,2600.,s)*(60.+420.*hills(p*.0007+4.));
  return vec4(y+rise,grass,0.,0.); }`;

const SOIL = `${SHORE.replace('uniform float clock;', '')}${WAKE}${COMBED}
uniform sampler2D foam; uniform float night;
vec3 gN; float gWet;   // how the wet sand lies and how much it shines: haze() lays the sky in it
Soil soil(Soil s,vec2 g,float r,float far,vec2 kind,vec4 trace){
  float in_=inland(g), y=vAt.y-SEA, grass=kind.x, pixel=length(fwidth(g)), near=1.-smoothstep(.02,.12,pixel), steep=length(s.lean);
  vec4 grain=texture2D(grit,g*.74), fine=texture2D(grit,g*2.9+.37); float patchy=noise2(g*.37), broad=noise2(g*.05+2.), fbm=texture2D(foam,g*.021).g;
  // Sand: wet where the water has just been, and dark for a while after. Dry sand lies in small ripples
  float gone=in_<9.?since(in_,g.y):90., wet=in_<9.?exp(-gone/16.)*.95:0.; wet=max(wet,(1.-smoothstep(.3,2.6+1.5*patchy,in_))*.85); float film=in_<9.?exp(-gone/2.6):0.; gWet=max(film*.95,wet*.35);
  float dry=1.-smoothstep(.05,.6,wet), calm=(1.-smoothstep(0.,.4,abs(trace.x)*90.)); vec4 small=rippled(g+.2*vec2(noise2(g*.8),noise2(g*.8+7.)),.13); float seen=dry*calm*near*smoothstep(5.,8.,in_)*(1.-grass)*(.4+.8*patchy);
  s.lean+=small.yz*.06*seen+(grain.xy*.20+fine.xy*.26)*near*mix(.28,1.,dry); s.sun*=mix(1.,small.w,seen*.7);
  vec3 sand=mix(vec3(.56,.455,.335),vec3(.41,.32,.225),clamp(.2+.6*broad+.5*(fbm-.5)+.25*(grain.z-.5)*near,0.,1.)); sand=mix(sand,vec3(.135,.098,.064),wet*.90); sand*=.86+.28*mix(.5,fine.z,near);
  float wrack=(1.-smoothstep(.0,.30,abs(in_-6.3-.9*(noise2(vec2(g.y*.35,7.))-.5)*2.)))*smoothstep(.50,.66,noise2(g*vec2(4.,2.4)+3.))*smoothstep(.35,.6,noise2(vec2(g.y*.21,2.)))*near; sand=mix(sand,vec3(.060,.040,.022),wrack*.8);
  // What you drew. Under the level of the wet sand, water seeps in and stands in it
  float dug=-trace.x*r, damp_=smoothstep(.0,.03,dug)*(1.-grass); sand=mix(sand,vec3(.15,.108,.070),damp_*.75*dry); float level=.012+.05*max(in_,0.)/2., pool=smoothstep(0.,.012,dug-level)*(1.-smoothstep(3.2,4.6,in_)); s.lean=mix(s.lean,vec2(0.),pool); sand*=1.-.55*pool; gWet=max(gWet,pool);
  // Green: short turf that closes up to a meadow with distance, and bare rock where it is too steep
  float tone=texture2D(foam,g*.0061).g, turfy=texture2D(foam,g*.053+.3).g, fleck=texture2D(foam,g*.21).r; vec3 green=mix(vec3(.052,.074,.024),vec3(.125,.118,.042),smoothstep(.34,.66,tone*.6+turfy*.4)); green=mix(green,vec3(.20,.150,.068),smoothstep(.52,.70,turfy)*.55)*(.55+.9*fleck);
  float under=mix(1.,.42,(1.-smoothstep(12.,45.,far))*grass); vec2 bump=vec2(texture2D(foam,g*.053+vec2(.302,.3)).g-turfy,texture2D(foam,g*.053+vec2(.3,.302)).g-turfy)*6.+vec2(texture2D(foam,g*.21+vec2(.003,0.)).r-fleck,texture2D(foam,g*.21+vec2(0.,.003)).r-fleck)*2.5; s.lean+=bump*grass*.55*smoothstep(8.,40.,far); s.color=mix(sand,green*under,grass);
  s.color=mix(s.color,mix(vec3(.25,.195,.125),vec3(.15,.125,.075),tone),smoothstep(5.,13.,y)*(1.-grass)); float bare=smoothstep(.68,1.05,steep+(turfy-.5)*1.1)*smoothstep(4.,14.,y); if(bare>.01){ float bed=y*.55+3.*noise2(g*.03)+.10*dot(g,vec2(.6,.3)), strata=mix(.5,hash21(vec2(floor(bed),3.)),.8)*.6+.4*noise2(vec2(bed*3.1,2.)), crack=texture2D(foam,vec2(dot(g,vec2(.03,.05)),y*.02)).g;
    vec3 rock=mix(vec3(.105,.088,.072),vec3(.33,.27,.20),strata*.6+crack*.45); s.color=mix(s.color,rock,bare); s.lean+=(crack-.5)*vec2(1.6,1.1)*bare; }
  s.sheen=mix(.05,.5,wet)*(1.-grass)*(1.-pool); gN=normalize(vec3(-s.lean.x*mix(.5,1.,pool),1.,-s.lean.y*mix(.5,1.,pool)));
  return s; }`;
// The sky in the wet sand, and by night the sparks that your finger and the last wave leave there
const LOOK = `uniform float clock;
${AIR.replace('vec3 haze(', 'vec3 through(')}
vec3 gleam(vec3 ray);
vec3 haze(vec3 col,vec3 ray,float far){ return through(col+gleam(ray),ray,far); }`;
const GLEAM = `
vec3 gleam(vec3 ray){ if(gWet<.01) return vec3(0.); vec3 back=reflect(ray,gN); back.y=abs(back.y)+.02; float F=.03+.97*pow(1.-clamp(dot(-ray,gN),0.,1.),4.); vec3 col=air(normalize(back))*F*gWet+daylight*.5*gWet*pow(max(dot(normalize(back),sun),0.),90.)*smoothstep(-.01,.03,sun.y);
  if(night>.01){ vec2 w=wakeAt(vAt.xz); float stir=w.y>0.&&w.y<1.?texture2D(wake,w).z:0., spark=smoothstep(.55,.95,texture2D(foam,vAt.zx*.8).a), s=inland(vAt.xz), left=exp(-since(s,vAt.z)/1.1)*step(0.,s)*.10; col+=night*(seaGlow*(stir*(.35+1.2*spark)+left*(.04+2.2*spark))+vec3(.45,.85,1.)*stir*spark*.5)*min(1.,gWet*2.); }
  return col; }`;

// Dark, wave-worn stone with barnacles along the waterline
const ROCK = `${SHORE.replace('uniform float clock;', '')}
void rock(inout vec3 n,inout vec3 color,inout float open,float far){ vec3 p=vLocal*3.+vSeed; float lump=stoneNoise(p*1.7), pit=stoneNoise(p*7.3), fine=stoneNoise(p*19.), y=vAt.y-SEA, near=1.-smoothstep(8.,40.,far), wet=(1.-smoothstep(.05,.55+.25*lump,y))*step(inland(vAt.xz),5.);
  color=mix(vec3(.085,.074,.064),vec3(.215,.185,.15),lump*.65+fine*.35)*(1.-.5*smoothstep(.6,.8,pit)*near); color=mix(color,vec3(.30,.285,.24),smoothstep(.62,.8,pit+.25*fine)*smoothstep(.2,.5,y)*(1.-smoothstep(.6,1.1,y))*near*.6); color*=1.-.62*wet;
  n=normalize(n+near*(vec3(pit,lump,fine)-.5)*.55); open=.45+.55*smoothstep(-.6,.6,n.y); }`;

// What a stroke does here: a furrow in the sand, with what came out of it along its edges; and the grass goes down the same way, over a wider stretch
const DIG = `uniform float clock;
vec4 dig(vec4 m,float q,float t,float deep,vec2 at){ float lump=noise2(at*44.+3.), crumb=noise2(at*97.), edge=q*(.92+.12*lump+.04*crumb), hole=-DUG*.8*deep*(1.-smoothstep(.10,1.06,edge)), heap=HEAPED*.55*deep*smoothstep(.82,1.15,edge)*(1.-smoothstep(1.18,2.,edge))*(.55+.7*lump);
  m.x=mix(min(m.x,hole),m.x+max(0.,heap-max(m.x,0.))*smoothstep(-.003,0.,m.x)*step(1e-4,t),smoothstep(.84,1.02,edge));
  float down=1.-smoothstep(1.,2.95,q); if(down>.01){ vec2 way=c-a; float old=m.w>0.?mod(clock+1.-m.w,64.):9.; m.y=max(m.y*exp(-old*.85),down); m.z=fract(atan(way.y,way.x)/6.28318531); m.w=mod(clock,64.)+1.; }
  return m; }`;
// And what becomes of it: the next wave that gets there takes it away. Further up only the wind does, and that takes its time
const WASH = `${ROUND.replace('precision highp sampler2D;', '')}${SHORE}
vec4 settle(vec4 m,vec4 around_,float dt){ vec2 uv=gl_FragCoord.xy/float(textureSize(before,0).x)*vec2(1.,2.); float a=(uv.x-.5)*TAU, r=1.7*exp(uv.y*3.14159265), s=inland(r*vec2(sin(a),-cos(a))), gone=s<9.?since(s,-r*cos(a)):90.;
  float washed=s<-.5?1.:1.-smoothstep(0.,dt+.05,gone); m.x=mix(m.x,around_.x,1.-exp(-dt*(.10+washed*7.)))*exp(-dt*(washed*2.6+1./life)); if(mod(clock+1.-m.w,64.)>8.) m.yzw=vec3(0.); return m; }`;

export default {
    kind: 4, caption: 'On Earth', detail: 'Liquid oceans cover about 71% of Earth’s surface.', tint: 0x94bde4,
    readings: ['15 °C on average', '100% of your Earth weight', 'About 78% nitrogen and 21% oxygen', '24 h'],
    sunNote: 'Light reaches Earth in about 8 minutes', sun: daySun, sunSize: rad(.368), pitch: -.105, height: 2.05, way: { from: 2000, glide: 1.6, air: { lit: [1.55, 1.18, .86], deep: [.34, .38, .50], blaze: [3.4, 1.35, .42] } }, fov: 53,
    *build(world) {
        const { group, weather, finger, landmarks } = world, evening = makeEvening(world), { looks, tiles } = evening, waves = makeWake(), wake = { value: waves.wake.value }; yield;
        looks.seaGlow.value.set(.020, .34, .62); yield mixPaint([...tiles.jobs, ...waves.jobs]);
        for (const [material, target, strips] of tiles.jobs) yield* paint(target, material, strips);
        const rocks = STONES.map(([z, out, size]) => new THREE.Vector3(coastX(z) + out, z, size));
        const shared = { ...looks, wake, travel: weather.travel, calm: { value: reducedMotion ? 0 : 1 } };
        const ground = yield* layGround(world, { land: LAND, look: LOOK, soil: SOIL + GLEAM, looks: shared, wind: WIND, steep: .05, marks: { dig: DIG, settle: WASH, life: 90, looks: { clock: looks.clock } }, *things(ground) {
            return yield* strewStones(world, ground, { face: rockFace({ look: LOOK.replace('vec3 gleam(vec3 ray);', 'vec3 gleam(vec3 ray){ return vec3(0.); }'), skin: ROCK }, ground), seed: 39, big: rocks.map(({ x, y, z }) => [x, y, z]), many: 60, pebbles: 300, near: 4, reach: 60, sizes: [.05, .34], accept: (x, z, rand) => { const s = inland(x, z); return s > 1 && rand() < (s < 7 ? .30 : .7); } });
        } });
        layWater(group, ground.uniforms, rocks); yield;
        const turnGrass = yield* growGrass(group, ground.uniforms); weather.move = addSeabirds(group, weather, looks); weather.move();
        landmarks.push({ name: 'The Moon', note: 'Earth’s only natural satellite', position: evening.moon.position });
        const { lamp } = ground, on = new THREE.Vector3();
        // The sea in front of the sand: where a line from your eyes meets the water, if it does before it meets the ground
        const afloat = spot => { const { ray } = finger; if (ray.y > -.05) return null; const t = (SEA - 2.05) / ray.y; if (spot && spot.r < t * Math.hypot(ray.x, ray.z) * .985) return null; on.set(ray.x * t, SEA, ray.z * t); return inland(on.x, on.z) < 0 ? on : null; };
        return { sky: evening.sky, ground, update(dt, time, camera) {
            const spot = ground.draw(dt), sea = finger.touching ? afloat(spot) : null, at = sea ?? spot, damp = at && inland(at.x, at.z) < 4.5; evening.update(dt, finger, damp);
            waves.update(dt, damp ? at : null, finger.speed); wake.value = waves.wake.value; weather.flash.value = evening.looks.night.value;   // for the sound: how far the night has come
            if (at) lamp.set(at.x * .97, at.y + Math.hypot(at.x, at.z) * .055, at.z * .97, Math.min(1, lamp.w + dt * 5)); else lamp.w = Math.max(0, lamp.w - dt * 3);
            ground.marks.update(dt); ground.turn(camera); turnGrass(camera);
        } };
    },
};
