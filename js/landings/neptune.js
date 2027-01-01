// Neptune: you hang in the fastest wind there is, between long white ice clouds that throw their shadows on the blue deck far below
import * as THREE from 'three';
import { damp } from '../helpers.js';
import { direction, rad } from './detail.js';
import { GLOBE, makeClouds, POINTS } from './clouds.js';
import { buildSky } from './sky.js';
import { passingGrains } from './weather.js';

// The wind comes towards you from ahead on the right, at some 2,000 km/h: a kilometre every two seconds. Here it is twice as fast, or the far clouds would hardly seem to move
const FROM = direction(.40, 0), ACROSS = new THREE.Vector3(-FROM.z, 0, FROM.x), SPEED = 1.15, UP = [-17, 15], DECK = 78, SPOT = direction(.24, 0).multiplyScalar(470), TRITON = direction(.16, .285);

// The long clouds, for the march and for their shadows. how high they float, and how thick they are at a place in the wind
const STREAMS = `uniform vec2 from, across;
vec2 blown(vec2 q){ q+=from*time*${SPEED}; return vec2(dot(q,from),dot(q,across)); }
float much(vec2 w){ return textureLod(grains,vec3(w*vec2(.0011,.0049),.62),0.).a-.5; }
float lower(vec2 w){ return (textureLod(grains,vec3(w*vec2(.0030,.043)+.1,.31),0.).b-.585+much(w)*.5); }
float upper(vec2 w){ w.x*=1.1; return (textureLod(grains,vec3(w*vec2(.0024,.033)+.4,.77),0.).a-.60+much(w*.8+70.)*.55); }`;

const AIR = `
float clear(vec3 ray,float t){ float u=ray.y/24.; return exp(-.0030*(u>1e-4?(1.-exp(-u*t))/u:t*(1.+min(-u*t,1.5)*.18))); }
vec3 haze(vec3 ray){ float c=max(dot(ray,sun),0.), low=exp(-abs(ray.y)*6.5); return mix(vec3(.012,.040,.125),vec3(.150,.345,.610),low)*(1.-.35*smoothstep(0.,.3,-ray.y))+vec3(.50,.60,.66)*(.22*pow(c,7.)*low+.42*pow(c,60.)); }`;

const LOOK = STREAMS + `uniform vec3 eyeAt;
// What your hand left in the wind: ice that freezes out in its wake, in a layer below you and in one above
float wake(vec3 p,float far){ if(touched<=0.) return -2.; vec3 v=normalize(p-eye); float r=textureLod(drawn,mapped(v),0.).r*smoothstep(.02,.07,abs(v.y)); return (r-.46)*(1.1+far*.022)-.9*(1.-smoothstep(.1,.46,r)); }
// One layer lies below you and one above, and a look never goes from one to the other
void further(vec3 p,inout vec4 f){ bool low=p.y<0.; float y=low?p.y+9.:p.y-8.5, off=abs(y)-3.2; if(off>.6){ f=vec4(min(off,abs(p.y)+1.5),1.,.8,0.); return; }
  // Ice falls out of them and lags behind in slower air, so they trail; and fine fibres run along them
  vec2 w=blown(p.xz); float fine=textureLod(grains,vec3(w.x*.011,w.y*.19,p.y*.06),0.).r*.6+textureLod(grains,vec3(w.x*.023,w.y*.47,p.y*.11)+.5,0.).r*.4-.56, far=length(p.xz);
  float a=low?lower(w+vec2(y*2.6,0.)):upper(w+vec2(y*3.,0.)), ice=abs(y-a*(low?9.:6.))-(low?1.:.85)*min(a*9.-.35+fine*4.6*smoothstep(-.10,.06,a),.9), mine=abs(abs(p.y)-7.)-wake(p,far);
  // Over the eye the air sinks and warms, and the ice in it is gone
  if(eyeAt.z>0.&&p.y<-1.){ float gone=5.*(1.-smoothstep(.95,1.75,length(p.xz*(${DECK}./-p.y)-eyeAt.xy)/eyeAt.z))*smoothstep(0.,40.,eyeAt.z); ice+=gone; mine+=gone; }
  f=vec4(min(ice,mine),1.,.8,mine<ice?1.:0.); }
float cloud(vec3 p,float far,float base,vec4 f,int fine){
  if(base>1.6||fine==0) return base-.12;
  vec3 w=vec3(blown(p.xz),p.y); float d=base-(textureLod(grains,w*vec3(.022,.21,.17),0.).g-.57)*1.5;
  if(fine>1&&far<70.&&d<.4) d-=(textureLod(grains,w*vec3(.05,.72,.50)+.3,0.).g-.57)*.6*(1.-far/70.);
  return d;
}
vec3 lit(vec3 p,vec3 ray,float far,vec4 f,float tau,float d,float base,vec4 hand){
  float s=scatter(tau*1.5,dot(ray,sun)), above=openness(p,vec3(0.,1.,0.),far,base,f), below=openness(p,vec3(0.,-1.,0.),far,base,f);
  vec3 light=vec3(1.,.955,.88)*1.02*s/(1.+.24*s)+vec3(.030,.070,.160)*above+vec3(.014,.062,.190)*below;
  return light*mix(vec3(.88,.95,1.),vec3(1.,.95,.90),f.a*clamp(hand.a*1.6,0.,1.))+vec3(.20,.10,.035)*hand.a*f.a*above;
}`;

const SKY = 'precision highp sampler3D; uniform sampler3D grains;\n' + AIR.replaceAll('sun)', 'sunDir)') + STREAMS + GLOBE + POINTS + `
uniform vec3 spot,triton,eyeAt; uniform sampler2D drawn;
// How much Sun gets down to a place on the deck, past the long clouds and past what your hand left
float shadow(vec3 p){ vec3 a=p+sunDir*((-9.-p.y)/sunDir.y), b=p+sunDir*((8.5-p.y)/sunDir.y), c=p+sunDir*((-7.-p.y)/sunDir.y); vec3 v=normalize(c);
  float mine=texture2D(drawn,vec2(atan(v.x,-v.z)*.15915494+.5,asin(v.y)*.31830989+.5)).r;
  return 1.-.92*max(smoothstep(-.045,.05,lower(blown(a.xz))),max(.75*smoothstep(-.045,.06,upper(blown(b.xz))),smoothstep(.35,.6,mine))); }
// The deck's own wind is slower. Its weather is drawn out along the wind, and bends round the dark storm
float deckAt(vec2 q,out float fine){ q+=from*time*.42; vec2 w=vec2(dot(q,from),dot(q,across)); w.y+=(noise2(w*vec2(.0052,.019)+7.)-.5)*64.; fine=textureLod(grains,vec3(w*vec2(.0070,.030),.55),0.).a; return .64*hills(w*vec2(.0042,.026))+.36*fine; }
vec3 deck(vec2 q){
  vec2 o=q-spot.xz; o=vec2(dot(o,from),dot(o,across))/vec2(125.,105.); float r=length(o), turn=1.5*exp(-r*r*.55); vec2 bent=spot.xz+(from*(o.x*cos(turn)-o.y*sin(turn))*125.+across*(o.x*sin(turn)+o.y*cos(turn))*105.);
  float fine, n=deckAt(bent,fine), up, m=deckAt(bent+sunDir.xz*14.,up), rolled=r+(fine-.5)*.55;
  vec3 c=mix(vec3(.012,.060,.225),vec3(.045,.170,.450),smoothstep(.28,.74,n)); c*=clamp(1.+(n-m)*2.2,.6,1.5);
  c=mix(c,vec3(.006,.018,.085)+vec3(.010,.030,.090)*fine,(1.-smoothstep(.62,1.05,rolled))*.9);
  // White clouds where the air has to rise over the edge of the storm
  float edge=exp(-pow((rolled-1.12)*5.,2.))*smoothstep(.15,.95,dot(o/max(r,.01),normalize(vec2(-.35,.94))))+.8*exp(-dot((o-vec2(-.25,.05))*vec2(3.,8.),(o-vec2(-.25,.05))*vec2(3.,8.)));
  return mix(c,vec3(.62,.76,.92),edge*smoothstep(.40,.62,fine)*.85); }
vec3 worldSky(vec3 ray,float angle){
  vec2 own; float star=points(ray,130.,.022,70.,own); vec3 col=vec3(.003,.007,.020)+mix(vec3(1.,.86,.70),vec3(.72,.85,1.),own.y)*star*(.3+1.3*own.y*own.y);
  if(ray.y<-.012){
    float t=${DECK}./-ray.y; vec3 p=ray*t; vec2 q=p.xz, o=(q-eyeAt.xy)/max(eyeAt.z,1.); float r=length(o), sunny=1.; vec3 c; vec2 into=normalize(ray.xz)*(ray.y<-.05?1.:0.)*length(ray.xz)/-ray.y;
    if(eyeAt.z>.5&&r<2.4){
      // The eye: the deck winds down into a funnel. Followed downwards along your sight until it meets the wall
      float deep=0., wall=0.; for(int i=0;i<14;i++){ float k=length(o+into*deep); wall=.52*(1.-smoothstep(.12,1.,k)); if(deep>=wall) break; deep+=max((wall-deep)*.5,.006); }
      o+=into*deep; r=length(o); float a=atan(o.y,o.x), l=log(max(r,.02)), puff=textureLod(grains,vec3(o*1.3-time*.02,.2),0.).g-.58, arm=a*.3183099+l*1.15+time*.11+puff*.05, side=.5-.5*dot(o/max(r,.01),normalize(sunDir.xz));
      // Its arms: long threads of cloud that wind inwards, each lit on the side that faces the Sun
      float n=.62*textureLod(grains,vec3(arm,l*.20,.4),0.).b+.38*textureLod(grains,vec3(arm*3.,l*.55+.3,.7),0.).r+puff*.28, m=.62*textureLod(grains,vec3(arm+.05,l*.20,.4),0.).b+.38*textureLod(grains,vec3(arm*3.+.09,l*.55+.3,.7),0.).r+(textureLod(grains,vec3((o+normalize(sunDir.xz)*.05)*1.3-time*.02,.2),0.).g-.58)*.28;
      float inside=1.-smoothstep(.80,1.10,r+(n-.55)*.5), lip=exp(-pow((r-1.04-(n-.55)*.6)*(r<1.04?6.:3.2),2.)), depth=smoothstep(.10,.85,r), bend=2.1*exp(-r*r*.45);
      vec3 around=deck(eyeAt.xy+vec2(o.x*cos(bend)-o.y*sin(bend),o.x*sin(bend)+o.y*cos(bend))*eyeAt.z);
      vec3 iris=mix(vec3(.010,.055,.215),vec3(.30,.62,.92),smoothstep(.44,.74,n)*(.25+.75*depth))*clamp(1.+(n-m)*6.,.4,2.)*(.45+.85*side)*mix(.04,1.,depth);
      iris+=vec3(.05,.20,.17)*exp(-r*r*70.)*(.5+n);   // right down at the bottom shines a greener, deeper cloud
      c=mix(around,iris,inside); c=mix(c,vec3(.76,.90,1.)*(.52+.65*side)*clamp(1.+(n-m)*4.,.6,1.5),lip*smoothstep(.40,.62,n)); c=mix(deck(q),c,smoothstep(2.4,1.5,r)*smoothstep(2.,14.,eyeAt.z));
      sunny=mix(1.,shadow(p),smoothstep(1.1,1.9,r));
    } else { c=deck(q); sunny=shadow(p); }
    c*=mix(.12,1.,sunny)*vec3(1.35,1.25,1.15)+vec3(0.,.02,.05); return mix(haze(ray),c,clear(ray,t));
  }
  vec4 g=globe(ray,triton,.0150); float mottled=hills(g.xy*5.+3.), cap=smoothstep(-.05,.25,-g.y+mottled*.3-.15); vec3 ice=mix(vec3(.70,.66,.62),vec3(.98,.84,.78),cap)*(.72+.5*mottled);
  col=mix(col,ice*(smoothstep(-.45,.75,dot(g.xyz,sunDir))*2.3+vec3(.04,.06,.11)),g.a);
  col+=vec3(.90,.95,1.)*(6.*exp(-angle*560.)+.7*exp(-angle*120.)+.16*exp(-angle*26.));
  return mix(haze(ray),col,clear(ray,6000.)*smoothstep(-.012,.05,ray.y));
}`;

export default {
    kind: 7, clouds: true, caption: 'Above Neptune', detail: 'Neptune has the fastest planetary winds in the solar system.', tint: 0x466ab2,
    readings: ['About −200 °C', 'About 110% of your Earth weight', 'Winds up to about 2,100 km/h', '16 h 6 min'],
    sunNote: 'About 1/30 as wide as from Earth', sun: direction(-.33, .27), sunSize: rad(.0088), pitch: -.08, minPitch: -.85, height: 0, way: { from: 1390, glide: 1.1, eye: 60, air: { lit: [.62, .86, 1.35], deep: [.09, .18, .46], blaze: [1.6, 1.4, 2.1] } }, fov: 53,
    *build(world) {
        const { finger } = world, from = { value: new THREE.Vector2(FROM.x, FROM.z) }, across = { value: new THREE.Vector2(ACROSS.x, ACROSS.z) }, grains = { value: null }, drawn = { value: null }, eyeAt = { value: new THREE.Vector3() };
        const sky = buildSky(world, SKY, { from, across, grains, drawn, eyeAt, spot: { value: SPOT }, triton: { value: TRITON } });
        world.landmarks.push(
            { name: 'Great Dark Spot', note: 'Storm seen by Voyager 2 in 1989', direction: SPOT.clone().setY(-DECK).normalize() },
            { name: 'Triton', note: 'Orbits opposite Neptune’s spin', direction: TRITON },
        );
        passingGrains(world.group, world.weather, world.renderHeight, false); yield;
        const clouds = yield* makeClouds(world, { look: LOOK, air: AIR, up: UP, uniforms: { from, across, eyeAt }, parts: false, brush: .060, comb: 13, heal: 15, dense: .85, flat: true, stride: 2, steps: 64, reach: 240, lights: 2, wind: FROM.clone().multiplyScalar(-SPEED / 7), calm: .32, curl: .17 });
        grains.value = clouds.noise; let open = 0; const heard = { rub: 0, whirl: 0 };
        return {
            sky, heard, draws: ray => ray.y < -.01, warm: clouds.warm, update(dt, time, camera) {
                // Hold still and the deck opens under your finger. An eye that is still closing elsewhere closes first
                const { ray } = finger, still = finger.touching ? finger.still : 0, t = DECK / Math.max(.17, -ray.y), flat = t / Math.hypot(ray.x, ray.z) * Math.sqrt(1 - Math.min(ray.y, -.17) ** 2), x = ray.x * flat, z = ray.z * flat, e = eyeAt.value, here = open < .02 || Math.hypot(x - e.x, z - e.y) < t * .09, on = still > .25 && here;
                if (on && open < .02) e.set(x, z, 0);
                open = damp(open, on ? 1 : 0, on ? 1.15 : still > .25 ? 3 : .55, dt); e.z = open < .004 ? 0 : open * .36 * Math.hypot(e.x, e.y, DECK);
                clouds.update(dt, time, camera); drawn.value = clouds.drawn.value; heard.rub = clouds.rub(-.01); heard.whirl = open * .5;
            },
        };
    },
};
