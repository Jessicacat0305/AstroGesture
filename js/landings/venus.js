// Venus: cracked slabs of basalt at the bottom of an ocean of air, and a volcano that is not asleep. The light comes from the whole sky, so nothing throws a sharp shadow. The rock splits open behind your finger, and lava comes up in it
import * as THREE from 'three';
import { clamp, mix, reducedMotion } from '../helpers.js';
import { brush, mixPaint, paint, picture } from './bake.js';
import { direction, NOISE, rad, TAU, terrainNoise } from './detail.js';
import { makeDust } from './dust.js';
import { layGround } from './ground.js';
import { rockFace, strewStones } from './stones.js';
import { fireLooks, makeFire, MOUNTAIN, RIVERS } from './venus-fire.js';
import { EMBER, HAIR, HEAL, JAGGED, LAVALIGHT, makeLamps, MOLTEN, riftLooks, SPLIT } from './venus-rift.js';
import { venusSky } from './venus-sky.js';

// What the light and the air are like. Deep down here only orange is left of the daylight, and it comes from everywhere, a little more from where the Sun must be
const LOOK = `uniform vec4 fire; ${EMBER}
const vec3 SUNLIGHT=vec3(.70,.45,.22), HAND=vec3(4.2,1.45,.30);
vec3 air(vec3 ray,float angle){ float h=max(ray.y,0.); return mix(vec3(.55,.172,.026),vec3(.076,.025,.009),1.-exp(-h*3.4))+vec3(.62,.215,.030)*exp(-angle*angle*3.2); }
vec3 heaven(vec3 n){ float up=.5+.5*n.y, to=max(0.,dot(n,normalize(vec3(sun.x,.42,sun.z)))); return (vec3(.44,.385,.330)*(.08+.68*up*up)+vec3(1.45,.82,.34)*to*to*to*to)*(1.-.52*fire.w)+vec3(1.5,.24,.024)*fire.w*(.18+max(0.,dot(n,normalize(vec3(fire.x,.35,fire.z))))); }
float shaded(vec3 p){ return 1.; }
// The air itself is what you see in the distance. It lies thickest on the ground
vec3 haze(vec3 col,vec3 ray,float far){ float angle=acos(clamp(dot(ray,sun),-1.,1.)), k=ray.y*far/1500., way=far*(abs(k)<.001?1.:(1.-exp(-k))/k); vec3 there=air(vec3(ray.x,max(ray.y,.012),ray.z),angle)*vec3(.84,.80,.80)*mix(vec3(1.),vec3(.50,.29,.22),min(1.,fire.w));
  float a=max(0.,dot(ray,fire.xyz)); there+=vec3(.8,.115,.010)*fire.w*(pow(a,60.)*.55+pow(a,9.)*.16); return mix(col,there,1.-exp(-way*.000064-far*.000008)); }
`;
const PLATE = 24, PATCHED = 77;   // metres of ground on the picture of the plates, and on that of the patches, which both repeat
// The same slabs near and far: what lies where is bent a little, so that nobody sees it repeat
const BENT = `vec2 bent(vec2 p,float far){ vec2 b=p+2.6*vec2(noise2(p*.071+3.),noise2(p*.071+40.)); return far<140.?b+.22*vec2(noise2(p*.9),noise2(p*.9+9.)):b; }
// Which way each is tipped, and how far
vec2 tipped(float id){ float k=fract(id*37.1)*6.2831853; return vec2(cos(k),sin(k))*(.015+.085*fract(id*91.7)); }`;
const LAND = `${MOUNTAIN}
const vec2 OZZA=vec2(11900.,11200.);   // another volcano, behind you, asleep
const vec4 DOMES[8]=vec4[8](vec4(-3900.,900.,1350.,300.),vec4(-2500.,-700.,640.,130.),vec4(3900.,1500.,1250.,270.),vec4(-900.,4300.,1500.,290.),vec4(-1750.,-3300.,860.,150.),vec4(-3350.,-3900.,1150.,210.),vec4(-620.,-4700.,620.,120.),vec4(2300.,-3000.,520.,90.));   // x, z, how wide, how high
vec4 land(vec2 p){ float r=length(p), y=17.*exp(-r*r/9500.)-r*r/12104000., flow=0.;
  y+=(noise2(p*.024)-.5)*1.3*smoothstep(6.,50.,r)+(hills(p*.0036+2.)-.5)*19.*smoothstep(60.,520.,r);
  // Old flows, one over the other, each with a steep front; and domes like pancakes, of lava as stiff as dough
  float n=hills(p*.00105+7.)+.10*(hills(p*.009)-.5); for(int i=0;i<3;i++){ float k=smoothstep(.0,.012,n-.40-.09*float(i)); y+=k*9.; flow+=k; } y+=flow*(hills(p*.016)-.5)*2.2; float young=hills(p*.0046+3.), far=smoothstep(110.,260.,r); y+=far*(3.2*smoothstep(0.,.018,young-.47)+2.6*smoothstep(0.,.018,young-.56));
  for(int i=0;i<8;i++){ vec4 d=DOMES[i]; vec2 o=p-d.xy; float a=atan(o.y,o.x), u=length(o)/d.z*(1.+.05*sin(a*3.+d.x)+.02*sin(a*11.)); if(u<1.2){ float top=1.-smoothstep(.84,1.02,u); y+=d.w*top*(1.-.10*u*u+.05*smoothstep(.70,.84,u)-.16*(1.-smoothstep(.0,.13,u))); } }
  float m=max(mountain(p),.80*mountain(MAAT+(p-OZZA).yx*vec2(1.2,-1.2))); return vec4(y+m,flow,smoothstep(-20.,260.,m),0.); }`;

const SOIL = `uniform sampler2D plates, patches; uniform float now; ${BENT}${MOUNTAIN}${RIVERS}${LAVALIGHT}${MOLTEN}
Soil soil(Soil s,vec2 g,float r,float far,vec2 kind,vec4 trace){
  vec4 here=textureGrad(patches,g/${PATCHED}.,gx/${PATCHED}.,gy/${PATCHED}.); float broad=noise2(g*.045+5.)*.6+here.g*.4, seen=1.-smoothstep(45.,110.,far), dusty=.4; vec2 b=far<1300.?bent(g,far):g; vec4 grain=vec4(0.,0.,.5,.5), fine=grain, rough=grain;
  vec3 stone=mix(vec3(.021,.026,.037),vec3(.076,.080,.088),broad), film=vec3(.170,.092,.038);
  if(far<140.){ grain=texture2D(grit,g*.55); rough=texture2D(grit,g*.17+.6); if(far<32.) fine=texture2D(grit,g*2.1+.37); dusty=smoothstep(.40,.72,here.r*.55+here.b*.45); }
  s.sheen=.10; float crack=0., red=0., gap=0.; vec3 ray=normalize(vAt-cameraPosition);
  // The same slabs, seven times as big, where you can't make out the small ones any more
  float wide_=smoothstep(14.,60.,far)*(1.-smoothstep(500.,1300.,far)); if(wide_>0.){ vec2 u=b/${7 * PLATE}.+.37, ux=gx/${7 * PLATE}., uy=gy/${7 * PLATE}.; vec4 t=textureGrad(plates,u,ux,uy); float px=(length(gy)*.5+length(gx)*.3)/7.; gap=(1.-smoothstep(.012,mix(.055,.13,smoothstep(50.,160.,far))+px,t.r))*wide_/(1.+px*9.); stone*=mix(1.,(.70+.6*t.g)*(1.-.75*gap),wide_); s.lean+=tipped(t.g)*.8*wide_; s.open*=1.-.55*gap; }
  if(seen>0.){ vec4 also=textureGrad(patches,g/${PATCHED}.+.43,gx/${PATCHED}.,gy/${PATCHED}.); const float P=${PLATE}.; vec2 bx=gx/P, by=gy/P, u=b/P; vec4 t=textureGrad(plates,u,bx,by); float e=.0016, w=mix(.004,.105,smoothstep(.30,.80,here.g))*(.55+.9*here.a), px=length(gy)*.5+length(gx)*.3, d=t.r, sure=seen/(1.+px*5.);
    crack=(1.-smoothstep(w-px,w+px+.006,d))*sure; stone*=mix(1.,.58+.84*t.g,seen); dusty*=mix(1.,.45+1.1*fract(t.g*7.3),seen); s.lean+=tipped(t.g)*seen; if(d<w+.07&&far<60.){ vec2 to=vec2(textureGrad(plates,u+vec2(e,0.),bx,by).r,textureGrad(plates,u+vec2(0.,e),bx,by).r)-d; s.lean-=to/max(length(to),1e-4)*smoothstep(w-.01,w+.012,d)*(1.-smoothstep(w+.012,w+.07,d))*sure*(1.-smoothstep(40.,60.,far))*.75; }
    // Layer upon layer, and where one has broken away you see its edge
    if(far<50.&&crack<.99){ float n=t.b, fade=(1.-smoothstep(18.,50.,far))*(1.-crack), soft=.010+px*.10; for(int i=0;i<3;i++){ float q=n-(.455+.095*float(i)), up_=smoothstep(-soft*.5,soft*.5,q); s.open*=1.-fade*(1.-up_)*.62*exp(min(q,0.)/.030); stone*=1.+fade*(up_*(.09+.75*exp(-max(q,0.)/.007))-.06); dusty=max(dusty,fade*(1.-up_)*exp(min(q,0.)/.05)*.8); } }
    // Finer cracks, in some of them
    if(far<34.&&crack<.99){ const float Q=P/2.7; vec4 f=textureGrad(plates,b/Q+.21,gx/Q,gy/Q); float hair=(1.-smoothstep(.012,.030+px*2.,f.r))*smoothstep(.45,.62,also.g)*(1.-smoothstep(10.,34.,far))*(1.-crack); s.open*=1.-.55*hair; stone*=1.-.4*hair; }
    s.open*=mix(1.,smoothstep(-.05,.10,d-w),.38*sure);
    // You look down into a joint: at the side of the slab behind it, or at the grit on its floor
    if(crack>.01){ float deep_=.07+.17*also.g, h=0.; vec2 to_=ray.xz/max(length(ray.xz),1e-3), slide=ray.xz/max(.14,-ray.y+dot(ray.xz,s.lean))*deep_/P; for(int i=1;i<=5;i++){ h=float(i)*.2; if(textureGrad(plates,u+slide*h,bx,by).r>w) break; if(i==5) h=1.25; }
      float floor_=step(1.1,h), bed=.7+.6*noise2(vec2(h*deep_*70.+t.g*9.,dot(g,vec2(1.7,1.3)))); red=smoothstep(.56,.74,also.r)*smoothstep(.13,.21,deep_)*crack;
      stone=mix(stone,mix(stone*bed*1.25,vec3(.040,.030,.023)*(.6+.9*grain.z),floor_),crack); s.open*=mix(1.,mix(.48-.36*min(h,1.),.20,floor_),crack); s.lean=mix(s.lean,mix(to_*1.5,s.lean,floor_),crack); dusty*=1.-crack; red*=mix(h*h*.5,1.,floor_); } }
  // Pits, where there was gas in the lava
  float pits=smoothstep(.60,.86,grain.z)*(1.-smoothstep(7.,26.,far)); stone*=(.50+1.0*mix(grain.z,fine.z,.5))*(1.-.5*pits); s.lean+=(grain.xy*.62+fine.xy*.40)*(1.-smoothstep(7.,30.,far));
  s.lean+=rough.xy*.34*(1.-smoothstep(20.,60.,far)); stone*=mix(1.,.55+.9*rough.z,1.-smoothstep(25.,70.,far));
  s.color=mix(stone,film*(.6+.8*grain.z),clamp(dusty,0.,1.)*.38);
  // The further off, the coarser the picture of the light, or every ridge would look furry
  if(far>300.){ vec4 even=textureLod(light,around(g),far>4500.?2.3:1.6); s.open=mix(s.open,even.w,smoothstep(300.,900.,far)); s.lean=mix(s.lean,even.xy,smoothstep(300.,900.,far)*.7); }
  // Flows of other ages, each a little darker than the one below
  float off=smoothstep(140.,700.,far); if(off>0.){ vec3 old=mix(vec3(.096,.073,.054),vec3(.030,.029,.033),clamp(kind.x*.34+.5*(hills(g*.0031)-.4)+.85*smoothstep(.485,.50,hills(g*.0105+9.))*(1.-smoothstep(900.,1900.,far)),0.,1.))*(1.-.85*gap); s.color=mix(s.color,old,off*.85); }
  // Deep down it has never quite gone out
  s.glow+=ember(.29*red*(.45+1.1*grain.z))*(1.-smoothstep(30.,80.,far));
  if(far>4500.&&kind.y>0.){ s.color=mix(s.color,mix(vec3(.022,.020,.022),vec3(.070,.055,.042),hills(g*.0013+4.)),kind.y); s.color*=mix(vec3(1.),clamp(1.-2.4*dot(s.lean,normalize(sun.xz+vec2(-.9,.3))),.15,2.4)*vec3(1.25,.86,.52)*s.open*s.open,kind.y); s.glow+=running(vAt)*kind.y*3.; }
  // Seen aslant, the rock shines with the sky behind it
  if(far<900.){ vec3 n=normalize(vec3(-s.lean.x,1.,-s.lean.y)), back=reflect(ray,n); back.y=abs(back.y); float gloss=pow(1.-max(0.,dot(n,-ray)),4.)*(1.-dusty*.6)*(1.-crack);
  if(gloss>.004) s.glow+=air(back,acos(clamp(dot(back,sun),-1.,1.)))*(gloss-.004)*(1.-smoothstep(120.,900.,far))*.42*s.open; }
  if(trace.z+trace.w>.01) molten_(s,g,r,trace);
  s.glow+=s.color*1.7*lavalight(vAt+vec3(0.,trace.x*r,0.),normalize(vec3(-s.lean.x,1.,-s.lean.y))); return s; }`;
// Noise that repeats without a seam, n steps along
const SOFT = `float soft(vec2 x,float n){ vec2 p=x*n,i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(hash21(mod(i,n)),hash21(mod(i+vec2(1,0),n)),f.x),mix(hash21(mod(i+vec2(0,1),n)),hash21(mod(i+1.,n)),f.x),f.y); }`;
// Four kinds of patches, from large to small, for whatever differs from place to place
const PATCHES = `precision highp float; ${NOISE}${SOFT} uniform float dots; void main(){ vec2 x=gl_FragCoord.xy/dots; gl_FragColor=vec4(soft(x,10.),soft(x+.31,28.),soft(x+.57,62.),soft(x+.83,146.)); }`;
// The plates: how far it is to the edge of this one, in metres (x), a number that only this one has (y), and how worn it is, which bares its layers (z). It repeats without a seam
const PLATES = `precision highp float; ${NOISE}${SOFT} uniform float dots; const float N=11.;
vec2 corner(vec2 c){ c=mod(c,N); return .5+.42*(vec2(hash21(c+1.3),hash21(c+57.1))*2.-1.); }
void main(){ vec2 x=gl_FragCoord.xy/dots, p=x*N+.20*vec2(soft(x,37.)-.5,soft(x+.3,37.)-.5)+.07*vec2(soft(x,113.)-.5,soft(x+.3,113.)-.5), c=floor(p), f=p-c, mine=vec2(0.), to=vec2(0.); float best=9., edge=9.;
  for(int j=-1;j<=1;j++) for(int i=-1;i<=1;i++){ vec2 o=vec2(i,j), d=o+corner(c+o)-f; float l=dot(d,d); if(l<best){ best=l; mine=o; to=d; } }
  for(int j=-2;j<=2;j++) for(int i=-2;i<=2;i++){ vec2 o=mine+vec2(i,j), d=o+corner(c+o)-f; if(dot(d-to,d-to)>1e-5) edge=min(edge,dot(.5*(to+d),normalize(d-to))); }
  float one=hash21(mod(c+mine,N)+3.1); gl_FragColor=vec4(edge*${PLATE}./N,one,soft(x+one*3.1,15.)*.60+soft(x+one*1.7,46.)*.26+soft(x,170.)*.09+soft(x,408.)*.05,1.); }`;
const SWAY = `uniform float time; float sway(vec2 p){ float r=length(p), a=atan(p.x,-p.y); return smoothstep(250.,2600.,r)*min(r,9000.)*.0011*(noise2(vec2(a*60.,time*1.5))-.5+.6*(noise2(vec2(a*170.+time*.5,time*2.9))-.5)); }`;

const ROCK = `${LAVALIGHT}
void rock(inout vec3 n,inout vec3 color,inout float open,float far){ vec3 p=vLocal*3.+vSeed; float lump=stoneNoise(p*1.5), pit=stoneNoise(p*8.3), fine=stoneNoise(p*23.), layer=stoneNoise(vec3(0.,dot(vLocal,vec3(.08,1.,.05))*34.+vSeed+lump*1.3,0.)), seen=1.-smoothstep(9.,46.,far);
  color=mix(vec3(.060,.056,.060),vec3(.185,.158,.130),lump*.55+layer*.45)*(1.-.45*smoothstep(.60,.80,pit)*seen)*(.78+.44*fine); n=normalize(n+seen*(vec3(pit,lump,fine)-.5)*.40+.40*(layer-.5)*vec3(0.,1.,0.)*(1.-abs(n.y)));
  color=mix(color,vec3(.255,.158,.078),smoothstep(.70,.98,n.y)*.45); open=(.30+.70*smoothstep(-.35,.75,n.y)); color*=1.+lavalight(vAt,n)*2.2; }`;

const HOLD = .6, TREMOR = 2.8, MOVED = .12;   // for how long you hold still, when you feel it, both in seconds; and how quickly your finger has to have moved before that
export default {
    kind: 3, caption: 'On Venus', detail: 'A solar day lasts almost 117 Earth days.', tint: 0xbe752e,
    readings: ['About 465 °C', '91% of your Earth weight', 'About 90× Earth’s pressure, mostly carbon dioxide', '243 Earth days per rotation, about 117 from sunrise to sunrise'],
    sunNote: 'Hidden behind the overcast', sun: direction(-.26, .23), sunSize: rad(.367), pitch: -.065, height: 2.5, way: { from: 420, glide: 1.1, air: { lit: [1.25, .98, .58], deep: [.55, .34, .13], blaze: [3.2, 1.7, .55] } }, fov: 51,
    *build(world) {
        const { landmarks, time, finger } = world, plates = picture(2048, 2048, { wrapT: THREE.RepeatWrapping, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, anisotropy: 8 }), patches = picture(512, 512, { wrapT: THREE.RepeatWrapping, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
        const inks = [[plates, PLATES], [patches, PATCHES]].map(([map, glsl]) => [brush(glsl, { dots: { value: map.width } }), map]), mixed = mixPaint(inks); yield mixed; for (const [ink, map] of inks) yield* paint(map, ink, map.width / 128); mixed.then(() => { for (const [ink] of inks) ink.dispose(); });
        const rift = riftLooks(), looks = { time, plates: { value: plates.texture }, patches: { value: patches.texture }, ...rift, ...yield* fireLooks() }; yield;
        const ground = yield* layGround(world, { land: LAND, look: LOOK, soil: SOIL, looks, wide: .55, high: [2048, 1024], lit: [3072, 1792], across: 128, sway: SWAY, casts: false, marks: { dig: SPLIT, settle: HEAL, bend: JAGGED, pens: { hair: HAIR }, life: 20, looks: { now: rift.now } }, *things(ground) {
            const stone = rockFace({ look: LOOK, skin: ROCK }, ground);
            return yield* strewStones(world, ground, { face: stone, seed: 61, big: [[-4.9, -8.2, 1.15], [7.6, -10.8, 1.5], [-11.5, -17, 2.3], [14.5, -19, 1.7], [-1.9, -13.5, .62], [3.4, -7.1, .34], [24, -34, 3.0], [-27, -41, 2.6], [6, 8, 1.3]], tallness: [.16, .34], many: 110, pebbles: 620, near: 3.4, reach: 80, sizes: [.08, .75], accept: (x, z, rand) => terrainNoise(x * .08 + 9, z * .08) > .42 + .35 * rand() });
        } });
        const sky = venusSky(world, LOOK, { fire: looks.fire }), fire = makeFire(world, ground, { look: LOOK }), lamps = makeLamps(rift), { lamp, marks } = ground;
        landmarks.push({ name: 'Maat Mons', note: 'A shield volcano with signs of recent activity', direction: fire.direction });
        const dust = makeDust(world, ground, { look: LOOK, wind: [.10, .04], tint: [.50, .33, .19], weight: 1.5, drag: 2.9 }), heard = { rub: 0, whirl: 0, sparks: 0, thumps: 0, force: 0 };
        const before = { x: 0, z: 0, on: false }, here = new THREE.Vector2(), from = new THREE.Vector2(), tip = new THREE.Vector2(), middle = new THREE.Vector2(); let ready = false, touched = false, stood = 0, shook = 9, owed = 0;
        // What your finger throws up doesn't fly, it swims
        function stir(spot, x, z, dt) {
            const fast = Math.hypot(x, z), push = Math.min(1, fast / (spot.r * 1.2)), size = spot.r * .03; if (fast < spot.r * .05) return;
            for (owed += dt * (20 + 110 * push); owed > 1; owed--) { const a = Math.random() * TAU, out = spot.r * (.05 + .22 * Math.random()); dust.grain(spot.x, spot.y + .02, spot.z, x * .3 * Math.random() + Math.cos(a) * out, spot.r * (.10 + .30 * Math.random()), z * .3 * Math.random() + Math.sin(a) * out, mix(1.6, 3.6, Math.random())); }
            if (Math.random() < dt * (3 + 7 * push)) { const a = Math.random() * TAU; dust.puff(spot.x + Math.cos(a) * size, spot.y, spot.z + Math.sin(a) * size, x * .16 + Math.cos(a) * size * 2, .10, z * .16 + Math.sin(a) * size * 2, size * mix(1, 2, Math.random()), mix(3, 5.5, Math.random()), .20 * mix(.6, 1, Math.random())); }
        }
        // A split runs on ahead of your finger, and now and then another to one side
        function ahead(spot) {
            ground.onMap(spot, before.on && from, here); if (!before.on) { from.copy(here); return; }
            const gone = here.distanceTo(from); if (gone < .030) return;
            const turn = Math.random() < .35 ? (Math.random() < .5 ? -1 : 1) * mix(.5, 1.1, Math.random()) : 0, c = Math.cos(turn), s = Math.sin(turn), x = (here.x - from.x) / gone, y = (here.y - from.y) / gone, far = mix(.07, .13, Math.random());
            tip.set(here.x + (x * c - y * s) * far, here.y + (x * s + y * c) * far); marks.line(here, middle.copy(here).lerp(tip, .5), tip, 1, turn ? .3 : .7, marks.pens.hair); from.copy(here); heard.sparks++;
        }
        function tremble() { shook = 0; heard.thumps++; heard.force = 1; if (!reducedMotion) for (let i = 0; i < 26; i++) { const a = (Math.random() - .5) * 2, r = mix(3, 24, Math.random()), x = Math.sin(a) * r, z = -Math.cos(a) * r; dust.puff(x, ground.height(x, z), z, 0, .25, 0, r * .035, mix(3, 5, Math.random()), .16); } }
        const quiet = () => { stood = 0; shook = 9; ready = false; before.on = false; fire.rest(); lamps.rest(); marks.clear(); dust.rest(); };   // each time you land, nobody has been here
        return { sky, ground, wonders: [], heard, arrive: quiet, touch: k => { dust.burst(k * .55); heard.thumps++; heard.force = k; }, draws: ray => !!ground.hit(ray), warm: [() => marks.warm()], update(dt, t, camera) {
            const spot = ground.draw(dt), was = fire.age; if (spot) lamp.set(spot.x * .97, spot.y + spot.r * .055, spot.z * .97, Math.min(1, lamp.w + dt * 5)); else lamp.w = Math.max(0, lamp.w - dt * 3);
            const vx = spot && before.on ? (spot.x - before.x) / Math.max(dt, 1e-3) : 0, vz = spot && before.on ? (spot.z - before.z) / Math.max(dt, 1e-3) : 0; heard.rub = spot ? .5 * clamp(Math.hypot(vx, vz) / (spot.r * 1.6)) ** .6 : 0;
            if (spot) { ahead(spot); if (before.on) { if (!reducedMotion) stir(spot, vx, vz, dt); if (Math.hypot(vx, vz) > spot.r * .03) lamps.at(spot, clamp(1.2 - finger.speed / 3)); } } else lamps.lift();
            stood += dt; if (finger.speed > MOVED || finger.touching && !touched && stood > 2) ready = true; touched = finger.touching;
            if (ready && finger.touching && finger.still > HOLD && finger.ray.y < .35 && fire.call()) ready = false;
            if (spot) Object.assign(before, { x: spot.x, z: spot.z }); before.on = !!spot; fire.update(dt, t); lamps.update(dt); if (was < TREMOR && fire.age >= TREMOR) tremble();
            heard.whirl = .55 * looks.fire.value.w; shook += dt; if (shook < 3.5 && !reducedMotion) { const k = .030 * Math.exp(-shook * 1.1) * Math.min(1, shook * 3); camera.position.y += k * Math.sin(shook * 31); camera.position.x += k * .7 * Math.sin(shook * 23 + 1); camera.updateMatrixWorld(); }
            dust.update(dt); marks.update(dt); ground.turn(camera);
        } };
    },
};
