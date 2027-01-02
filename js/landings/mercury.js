// Mercury: a plain of craters within craters and a cliff two kilometres high, under a black sky, for there is no air at all. Nothing has moved here for a very long time, and what you do to it stays
import * as THREE from 'three';
import { clamp, mix, reducedMotion } from '../helpers.js';
import { brush, mixPaint, paint, picture } from './bake.js';
import { direction, NOISE, rad, TAU, terrainNoise } from './detail.js';
import { makeDust } from './dust.js';
import { layGround } from './ground.js';
import { keep } from './kept.js';
import { mercurySky } from './mercury-sky.js';
import { HIT_LAND, HITS, makeStrike, SPOKES, strikeLooks } from './mercury-strike.js';
import { rockFace, strewStones } from './stones.js';

// What the light is like: straight from the Sun, or thrown back by the ground that it falls on, and nothing else
const LOOK = `uniform vec4 blast;
const vec3 SUNLIGHT=vec3(4.5,4.12,3.62), HAND=vec3(5.6,2.6,.86);
vec3 heaven(vec3 n){ float away=max(0.,dot(n,-normalize(vec3(sun.x,0.,sun.z)))); return vec3(.022,.0195,.017)*(.30+.9*away+.35*(1.-n.y)); }
float shaded(vec3 p){ return 1.; }
// Bare dust is no wall of plaster: it is made of tiny towers that stand in each other's light, and shines almost as brightly where the Sun only grazes it
float falls(vec3 n,vec3 ray){ float in_=dot(n,sun), out_=max(0.,-dot(n,ray)); return in_<=0.?0.:in_*(.50+.80/(in_+out_+.42)); }
vec3 haze(vec3 col,vec3 ray,float far){ return col; }
`;
const GRAVITY = 3.7, HOLD = .55, QUAKE = 2.5;   // metres a second, each second; for how long you hold still; and how long after an impact you feel it, in seconds
const LAND = `${SPOKES}${HIT_LAND}
vec4 hash4(vec2 p){ vec4 q=fract(p.xyxy*vec4(.1031,.1030,.0973,.1099)); q+=dot(q,q.wzxy+33.33); return fract((q.xxyz+q.yzzw)*q.zywx); }
// A crater, u radii from its middle: how high the ground is (in radii), and how much of what was thrown out lies there. fresh: old ones are worn down by all that fell on them since
vec2 crater(float u,float fresh){ if(u>2.6) return vec2(0.); float out_=exp((1.-u)*3.1)*(1.-smoothstep(1.7,2.6,u)), sharp=u<1.?-.36+.45*pow(u,2.3):.09*out_, w=(u-1.08)/.26, worn=-.15*(1.-smoothstep(.1,1.12,u))+.030*exp(-w*w); return vec2(mix(worn,sharp,fresh),fresh*(u<1.?.25*smoothstep(.5,1.,u):out_)); }
vec3 field(vec2 p,float cell,float seed,float many){ float a=seed*2.4; vec2 q=mat2(cos(a),sin(a),-sin(a),cos(a))*p/cell+seed*17.3, base=floor(q-.5); vec3 sum=vec3(0.);
  for(int i=0;i<4;i++){ vec2 c=base+vec2(i&1,i>>1); vec4 h=hash4(c+seed*91.); if(h.x>many) continue; vec2 d=q-c-.5-(h.yz-.5)*.5; float R=mix(.07,.285,h.w*h.w*h.w), u=length(d)/R; if(u>2.6) continue; u*=1.+.05*sin(atan(d.y,d.x)*3.+h.x*40.)+.03*sin(atan(d.y,d.x)*7.+h.y*50.);
    float fresh=fract(h.x*37.7); fresh=fresh>.80?1.:fresh*.55; vec2 k=crater(u,fresh); sum+=vec3(k.x*R*cell,k.y*step(.99,fresh),0.); }
  return sum; }
// Those that have a place of their own: x, z, radius, how fresh
const int OWN=9;
const vec4 CRATERS[OWN]=vec4[OWN](vec4(96.,-262.,64.,1.),vec4(-330.,-1020.,330.,.72),vec4(5.5,-19.,4.6,1.),vec4(-10.5,-15.5,2.1,.9),vec4(-34.,-76.,17.,.55),vec4(880.,-1750.,420.,.9),vec4(21.,-47.,7.5,.45),vec4(-60.,58.,24.,1.),vec4(300.,140.,110.,.8));
const vec4 CHAINS[2]=vec4[2](vec4(20.,-84.,-.80,6.5),vec4(-150.,-250.,-2.05,15.)), HOLLOWS[3]=vec4[3](vec4(-42.,-132.,30.,3.),vec4(190.,-420.,95.,8.),vec4(-330.,-1020.,210.,5.));   // x, z, which way and how far apart; x, z, how wide
const float SCARP=.40;   // which way it runs off
vec4 land(vec2 p){ float r=length(p), y=42.*exp(-r*r/17000.)-r*r/4879400., bright=0., late=0., old=1.;
  for(int i=0;i<${HITS};i++){ vec4 c=hits[i]; if(c.z<=0.) continue; vec2 d=p-c.xy; float u=length(d)/c.z; old=min(old,mix(1.,smoothstep(.8,2.2,u),i==int(fresh.x)?fresh.y:1.)); }
  float cell=.42; for(int i=0;i<14;i++){ float big=cell/max(r,2.), seen=smoothstep(.010,.030,big)*(1.-.92*smoothstep(1.2,5.,big)); if(seen>0.){ vec3 f=field(p,cell,float(i)+1.,.10+.75*smoothstep(.30,.72,noise2(p/(cell*5.)+float(i)*7.3))); y+=f.x*seen*mix(1.-.9*smoothstep(9000.,15000.,r),old,step(cell,300.)); bright+=f.y*seen*old; } cell*=2.25; }
  for(int i=0;i<OWN;i++){ vec4 c=CRATERS[i]; vec2 d=p-c.xy; float u=length(d)/c.z; if(u<16.){ float a=atan(d.y,d.x); u*=1.+.035*sin(a*3.+c.x)+.025*sin(a*8.+c.y)+.02*sin(a*13.+c.z); vec2 k=crater(u,c.w); y+=k.x*c.z; if(c.w==1.) bright+=strewn(d,u,c.z)*.45; } }
  // What a great impact throws out comes down again in rows
  for(int i=0;i<2;i++){ vec4 c=CHAINS[i]; vec2 d=p-c.xy, w=vec2(cos(c.z),sin(c.z)); float s=dot(d,w)/c.w, n=dot(d,vec2(-w.y,w.x)); if(s<-1.||s>13.||abs(n)>c.w*4.) continue; for(int k=-1;k<2;k++){ float j=floor(s)+.5+float(k); if(j<0.||j>12.) continue; vec4 h=hash4(vec2(j,c.w)); float R=c.w*(.42+.38*h.x); y+=crater(length(vec2((s-j)*c.w+(h.y-.5)*c.w*.3,n+(h.z-.5)*c.w*.5))/R,.7).x*R; } }
  // Hollows: bright bluish pits with flat floors and no rim, found nowhere but on Mercury. Something in the rock there boils away in the heat
  for(int i=0;i<3;i++){ vec4 c=HOLLOWS[i]; float u=length(p-c.xy)/c.z; if(u>1.6) continue; float s=noise2(p/(c.z*.34)+c.w)*.55+noise2(p/(c.z*.13)+c.w)*.30+noise2(p/(c.z*.05))*.15-.34*u*u, pit=smoothstep(.36,.40,s); y-=c.z*.045*pit*(1.-.25*smoothstep(.40,.60,s)); bright-=(1.2*pit+.75*smoothstep(.12,.37,s))*(1.-smoothstep(1.2,1.6,u)); }
  // And those that came down since somebody was here
  for(int i=0;i<${HITS};i++){ vec4 c=hits[i]; if(c.z<=0.) continue; vec2 d=p-c.xy; float a=atan(d.y,d.x), u=length(d)/c.z, k=i==int(fresh.x)?fresh.y:1.; if(u>16.) continue; float v=u*(1.+.03*sin(a*4.+c.w*50.)+.02*sin(a*9.+c.w*90.)+.014*sin(a*17.+c.w*20.));
    y+=(crater(v,1.).x+(v<1.?.055*exp(-v*v*40.):0.))*c.z*k; if(i==int(fresh.x)) late+=strewn(d,u,c.w); else bright+=strewn(d,u,c.w); }
  y+=(hills(p*.011+3.)-.5)*2.6*smoothstep(6.,60.,r)+(hills(p*.0013+9.)-.5)*60.*smoothstep(300.,2600.,r);
  // Discovery Rupes. Mercury shrank as it cooled, and its crust was pushed up over itself along a line of lobes
  vec2 run=vec2(sin(SCARP),-cos(SCARP)), off=vec2(run.y,-run.x); float s=dot(p,run), n=dot(p,off)-4400.+1100.*(noise2(vec2(s/7800.+3.3,1.))-.5)+900.*(noise2(vec2(s/2300.,5.))-.5)+170.*(noise2(vec2(s/520.,8.))-.5);
  float tall=1950.*(.72+.50*noise2(vec2(s/12000.+7.,2.))), t=n/2600.; if(t>0.){ float up=min(t,1.), cut=abs(noise2(vec2(s/610.+1.1*noise2(p/900.),n/3900.))-.5)*2., most=up*(1.-up)*4.;
    float face=pow(up,1.25); face+=.05*sin(up*9.4+4.*noise2(vec2(s/1900.,3.)))*up*(1.-up)*4.; y+=tall*face-130.*(1.-cut)*(1.-cut)*most+(190.*(hills(p/820.+5.)-.5)+70.*(hills(p/210.)-.5))*smoothstep(0.,.25,up)*smoothstep(-.1,.3,1.-t+.1)-max(0.,n-2600.)*.030; }
  // The rim of a basin, far off on the other side
  if(r>15000.){ float range=smoothstep(15000.,21000.,r)*(1.-smoothstep(29000.,39000.,r))*smoothstep(.25,.85,abs(atan(p.x,-p.y)-SCARP)), crag=1.-abs(2.*hills(p*.00021+11.)-1.); y+=range*(200.+1500.*crag*crag); }
  return vec4(y,bright,late,0.); }`;

const SOIL = `uniform vec4 strike; uniform vec3 how; uniform float front; uniform sampler2D pocks;
Soil soil(Soil s,vec2 g,float r,float far,vec2 kind,vec4 trace){
  float broad=noise2(g*.0021+5.)*.40+noise2(g*.017)*.35+noise2(g*.11)*.25, fresh=trace.y;
  // Pocked and rough all over, as finely as you can just make out from here
  float size=log2(far*.42), k=floor(size), f=size-k, n_=exp2(-k), calm=1.-smoothstep(0.,.4,fresh); float plain=1.; if(fresh>.01) plain-=.85*fresh*abs(dot(normalize(gx),normalize(gy))); vec2 hx=gx*n_, hy=gy*n_, h=g*n_+k*.37; vec4 grain=mix(textureGrad(pocks,h,hx,hy),textureGrad(pocks,h*.5+.13,hx*.5,hy*.5),f);
  s.lean+=grain.xy*mix(.35,1.,calm)*plain;
  s.color=mix(vec3(.060,.050,.042),vec3(.122,.104,.088),smoothstep(.28,.72,broad)); s.color=mix(s.color,vec3(.50,.47,.435),clamp(1.25*kind.x,0.,1.)*.92); s.color=mix(s.color,vec3(.245,.268,.300),clamp(-kind.x,0.,1.)*.9); s.color=mix(s.color,vec3(.50,.47,.435),clamp(1.25*kind.y*(1.-smoothstep(front*.8,front,length(g-strike.xz))),0.,1.)*.92); s.color*=.60+.80*grain.z;
  s.color*=1.-.30*fresh;
  // The flash of an impact lights every slope, and everything throws a new shadow, which moves as the glowing cloud goes up
  if(blast.w>.004){ vec3 d=blast.xyz-vAt; float L=length(d), lit=1.; vec3 n=normalize(vec3(-s.lean.x,1.,-s.lean.y)); d/=L; if(dot(n,d)<=0.) lit=0.;
    else for(int i=0;i<10;i++){ float t=far*.012*exp2(float(i)*.75); if(t>L*.92) break; vec2 q=g+d.xz*t; lit=min(lit,.6+(vAt.y+d.y*t+far*.001-textureLod(high,around(q),0.).g)/(far*.0016+t*.010)); if(lit<0.) break; }
    s.glow+=s.color*vec3(30.,27.5,24.)*blast.w*clamp(lit,0.,1.)*max(0.,dot(n,d))/(1.+L*L/(how.z*how.z*1.1)); }
  // The rock that melted glows on for a while
  float u=length(g-strike.xz)/how.x; if(u<1.15&&strike.w>0.&&strike.w<30.){ float crust=noise2(g*(9./how.x))*.6+noise2(g*(27./how.x))*.4, hot=clamp(exp(-strike.w*.16)*1.35-crust*(1.-exp(-strike.w*.5))*1.1,0.,1.)*(1.-smoothstep(.55,1.05,u)); s.color*=1.-.7*hot; s.glow+=vec3(2.4,.60,.10)*hot*hot+vec3(1.2,.8,.4)*pow(hot,6.); }
  return s; }`;
// A tile of ground with craters too small for the picture of the land, and crumbs: how it leans (x, y) and how bright it is (z). It repeats without a seam
const POCKS = `precision highp float; ${NOISE} uniform float dots;
vec4 hash4(vec2 p){ vec4 q=fract(p.xyxy*vec4(.1031,.1030,.0973,.1099)); q+=dot(q,q.wzxy+33.33); return fract((q.xxyz+q.yzzw)*q.zywx); }
float soft(vec2 x,float n){ vec2 p=x*n,i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(hash21(mod(i,n)),hash21(mod(i+vec2(1,0),n)),f.x),mix(hash21(mod(i+vec2(0,1),n)),hash21(mod(i+1.,n)),f.x),f.y); }
vec3 dents(vec2 x,float n,float many){ vec2 q=x*n, base=floor(q-.5); vec3 sum=vec3(0.); for(int i=0;i<4;i++){ vec2 c=base+vec2(i&1,i>>1); vec4 h=hash4(mod(c,n)+n*3.1); if(h.x>many) continue; vec2 d=q-c-.5-(h.yz-.5)*.5; float R=mix(.09,.28,h.w*h.w), l=length(d), u=l/R; if(u>2.2) continue; float new=.25+.75*fract(h.x*37.7)*fract(h.x*37.7);
  sum+=vec3(d/max(l,1e-4)*(u*(1.-smoothstep(.80,1.08,u))*.80-smoothstep(.90,1.08,u)*exp((1.-u)*3.)*.32),(smoothstep(.85,1.05,u)*exp((1.-u)*2.5)-.35*(1.-smoothstep(.6,1.,u)))*.5)*new; } return sum; }
float crumbs(vec2 x){ return soft(x,90.)*.45+soft(x+.37,190.)*.33+soft(x+.11,42.)*.5; }
void main(){ vec2 x=gl_FragCoord.xy/dots, e=vec2(1./dots,0.); float some=smoothstep(.35,.75,soft(x,5.)), other=smoothstep(.35,.75,soft(x+.4,7.)); vec3 s=dents(x,9.,.20)+dents(x+.3,23.,.10+.35*some)+dents(x+.7,57.,.06+.5*other)+dents(x+.1,131.,.05+.4*some)*.7;
  float rough=mix(.35,1.25,soft(x+.2,6.)); gl_FragColor=vec4(s.xy+vec2(crumbs(x+e)-crumbs(x-e),crumbs(x+e.yx)-crumbs(x-e.yx))*1.5*rough,.5+s.z+.5*(soft(x,251.)*.4+soft(x+.2,33.)*.6-.5),1.); }`;
// Fine dust that holds together: cut as if with a knife, pressed smooth at the bottom, and a few crumbs along the edges
const CUT = `vec4 dig(vec4 m,float q,float t,float deep,vec2 at){ float lump=noise2(at*60.+3.), crumb=noise2(at*150.), edge=q*(.965+.09*lump);
  float hole=-DUG*(.35+.65*deep)*(1.-smoothstep(.74,1.0,edge))*(.95+.07*lump), heap=HEAPED*(.3+.7*deep)*(smoothstep(.96,1.10,edge)*(1.-smoothstep(1.10,1.55,edge))*(.20+.34*lump)+.26*smoothstep(.66,.86,crumb)*smoothstep(1.,1.2,edge)*(1.-smoothstep(1.3,2.1,edge)));
  m.x=mix(min(m.x,hole),m.x+max(0.,heap-max(m.x,0.))*smoothstep(-.003,0.,m.x)*step(1e-4,t),smoothstep(.92,1.02,edge)); m.y=max(m.y,1.-smoothstep(1.02,1.45+.5*crumb,edge)); return m; }`;

const ROCK = `
void rock(inout vec3 n,inout vec3 color,inout float open,float far){ vec3 p=vLocal*3.+vSeed; float lump=stoneNoise(p*1.7), pit=stoneNoise(p*6.1), fine=stoneNoise(p*21.), seen=1.-smoothstep(10.,60.,far);
  color=mix(vec3(.085,.075,.066),vec3(.205,.182,.158),lump)*(1.-.5*smoothstep(.60,.78,pit)*seen)*(.78+.44*fine); n=normalize(n+seen*(vec3(pit,lump,fine)-.5)*.62); if(blast.w>.004){ vec3 d=blast.xyz-vAt; float L=length(d); color*=1.+9.*blast.w*max(0.,dot(n,d/L)); }
  color=mix(color,vec3(.150,.131,.112),smoothstep(.72,.98,n.y)*.6); open=(.7+1.9*(1.-smoothstep(.0,.8,n.y)))*smoothstep(-1.1,.1,n.y); }`;

export default {
    kind: 1, caption: 'On Mercury', detail: 'The Sun looks 2.6 times as wide as it does from Earth.', tint: 0x211f24,
    readings: ['430 °C in sunlight, −180 °C at night', '38% of your Earth weight', 'No air at all', '176 Earth days from one sunrise to the next'],
    sunNote: '2.6 times as wide as from Earth', sun: direction(0.47, 0.172), sunSize: rad(0.69), pitch: -0.10, height: 2.8, near: .6, far: 42000, way: { from: 2200, glide: 1.9 }, fov: 50,
    *build(world) {
        const kept = keep('astrogesture-mercury'), { sky, wonders, update: turnSky } = yield* mercurySky(world);
        const pocks = picture(1024, 1024, { wrapT: THREE.RepeatWrapping, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, anisotropy: 8 }), ink = brush(POCKS, { dots: { value: pocks.width } }), mixed = mixPaint([[ink, pocks]]); yield mixed; yield* paint(pocks, ink, 8); mixed.then(() => ink.dispose());
        const ground = yield* layGround(world, { land: LAND, look: LOOK, soil: SOIL, looks: { ...strikeLooks(kept), pocks: { value: pocks.texture } }, high: [2048, 1024], lit: [3072, 1792], across: 156, wide: .024, sharp: 2, keeps: true, marks: { dig: CUT, settle: null }, *things(ground) {
            const stone = rockFace({ look: LOOK, skin: ROCK }, ground);
            return yield* strewStones(world, ground, { face: stone, seed: 23, big: [[-5.6, -9.4, .8], [8.6, -13.5, .55], [-13.5, -24, 1.7], [15.5, -24, 1.25], [-3.2, -12.4, .24], [2.1, -8.2, .17], [26, -36, 1.9], [6, 9, .9], [38, -232, 3.4], [68, -203, 2.6], [112, -200, 4.2], [150, -226, 2.9]], many: 120, pebbles: 1300, near: 4, reach: 110, small: [.014, .13], accept: (x, z, rand) => terrainNoise(x * .09 + 3, z * .09) > .30 + .5 * rand() });
        } });
        const { lamp, marks } = ground, dust = makeDust(world, ground, { look: LOOK, wind: [0, 0], tint: [.42, .39, .35], puffs: 0 }), strike = makeStrike(world, ground, { look: LOOK, kept }), heard = { rub: 0, whirl: 0, sparks: 0, thumps: 0, force: 0 };
        yield marks.ready(); marks.warm(); yield; yield* kept.again(marks, THREE); ground.kept = (begins, pen, deep) => kept.add(begins, pen, deep);
        const before = { x: 0, z: 0, on: false }, { finger } = world; let stood = 0, ready = false, touched = false, shook = 9, owed = 0;
        // What a cut throws up. Nothing holds it up: each grain flies its own arc and lies still again
        function throwUp(spot, x, z, dt) {
            const fast = Math.hypot(x, z), push = Math.min(1, fast / (spot.r * 1.2)), wide = spot.r * .016; if (fast < spot.r * .05) return;
            for (owed += dt * (60 + 320 * push); owed > 1; owed--) { const a = Math.random() * TAU, out = spot.r * (.02 + .09 * Math.random() ** 2), up = spot.r * (.05 + .20 * Math.random() ** 2 * (.4 + push)); dust.grain(spot.x + Math.cos(a) * wide, spot.y, spot.z + Math.sin(a) * wide, x * .30 * Math.random() + Math.cos(a) * out * 2, up, z * .30 * Math.random() + Math.sin(a) * out * 2, 2 * up / GRAVITY); }
        }
        // The ground trembles, and every grain on it leaps
        function tremble() { shook = 0; heard.thumps++; heard.force = .8; if (!reducedMotion) for (let i = 0; i < 420; i++) { const a = (Math.random() - .5) * 2.2 + strike.yaw, r = mix(3, 26, Math.random() ** 1.4), x = Math.sin(a) * r, z = -Math.cos(a) * r, up = mix(.3, 1.3, Math.random() ** 2) * (.5 + r * .04); dust.grain(x, ground.height(x, z), z, (Math.random() - .5) * .3, up, (Math.random() - .5) * .3, 2 * up / GRAVITY); } }
        return { sky, ground, wonders, heard, leave: kept.close, arrive: () => { stood = 0; ready = false; strike.rest(); dust.rest(); }, touch: k => { dust.burst(k); heard.thumps++; heard.force = k; }, draws: ray => !!ground.hit(ray), update(dt, t, camera) {
            turnSky(dt, t);
            const spot = ground.draw(dt), was = strike.age; if (spot) lamp.set(spot.x * .97, spot.y + spot.r * .055, spot.z * .97, Math.min(1, lamp.w + dt * 5)); else lamp.w = Math.max(0, lamp.w - dt * 3);
            const vx = spot && before.on ? (spot.x - before.x) / Math.max(dt, 1e-3) : 0, vz = spot && before.on ? (spot.z - before.z) / Math.max(dt, 1e-3) : 0; if (spot && before.on && !reducedMotion) throwUp(spot, vx, vz, dt);
            // It comes where you hold still, once you have moved: not because a mouse happens to lie there when you land
            stood += dt; if (finger.speed > .12 || finger.touching && !touched && stood > 2) ready = true; touched = finger.touching;
            if (ready && finger.touching && finger.still > HOLD && finger.ray.y < .03) { const far = ground.hit(finger.ray, 2.8, 6000); if (strike.call(finger.ray, far?.r ?? 6000)) ready = false; }
            if (spot) Object.assign(before, { x: spot.x, z: spot.z }); before.on = !!spot; strike.update(dt); if (strike.busy && was < QUAKE && strike.age >= QUAKE) tremble();
            shook += dt; if (shook < 2 && !reducedMotion) { const k = .035 * Math.exp(-shook * 2.1) * Math.min(1, shook * 9); camera.position.y += k * Math.sin(shook * 47); camera.position.x += k * .6 * Math.sin(shook * 39 + 1); camera.updateMatrixWorld(); }
            kept.update(dt, finger.touching && finger.speed > .05); dust.update(dt); marks.update(dt); ground.turn(camera);
        } };
    },
};
