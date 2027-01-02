// Neptune: you hang in the fastest wind there is, between thin sheets of combed ice that throw their shadows on the blue deck far below
import * as THREE from 'three';
import { damp } from '../helpers.js';
import { direction, rad } from './detail.js';
import { GLOBE, KM, makeTrace, POINTS } from './clouds.js';
import { buildSky } from './sky.js';
import { passingGrains } from './weather.js';

// The wind comes towards you from ahead on the right, at some 2,000 km/h: a kilometre every two seconds. Here it is twice as fast, or the far clouds would hardly seem to move
const FROM = direction(.40, 0), ACROSS = new THREE.Vector3(-FROM.z, 0, FROM.x), SPEED = 1.15, LOW = -9, HIGH = 9, DECK = 78, SPOT = direction(.24, 0).multiplyScalar(470), TRITON = direction(.16, .285);

// The ice: combed into strands by the wind, so thin that the deck shows through it. Two sheets, LOW and HIGH kilometres from your eyes. gx, gy: how far a step of one point on the screen goes there, so that strands too fine to see blur instead of breaking up
const ICE = `uniform vec2 from, across; uniform float high;
#define GRAIN(f,z,c) (textureGrad(grains,vec3(w*(f),z),vec3(gx*(f),0.),vec3(gy*(f),0.)).c-.5)
vec2 wound(vec2 q){ return vec2(dot(q,from),dot(q,across)); }
vec2 blown(vec2 q){ return wound(q+from*time*${SPEED}); }
float hump(float x){ return exp(-x*x); }
// Where there is any, and how much (0 to 1), and how the strands swing
float body(vec2 w,vec2 gx,vec2 gy,float seed){ return smoothstep(.05,.44,GRAIN(vec2(.0028,.031),seed+.31+w.y*.0017,b)+GRAIN(vec2(.0011,.0049),seed,a)*.75); }
vec2 swung(vec2 w,vec2 gx,vec2 gy,float seed){ return w+vec2(0.,GRAIN(vec2(.0036,.0060),seed+.17,b)*12.); }
// x: how much light it stops, y: how many fibres there are just here, whether there is ice or not
vec2 ice(vec2 w,vec2 gx,vec2 gy,float seed){ float much=body(w,gx,gy,seed), strand=GRAIN(vec2(.0060,.150),seed+.5,a), thread=clamp(.42+strand*1.1+GRAIN(vec2(.021,.071),seed+.64,b)*1.5+GRAIN(vec2(.012,.46),seed+.73,b)*1.7+GRAIN(vec2(.030,1.35),seed+.9,a)*1.3,0.,1.5);
  much=clamp(much+strand*.5*smoothstep(0.,.2,much),0.,1.); return vec2(much*(thread*thread*(.5+1.9*thread)+much*much*.8),thread); }`;

const AIR = `
float clear(vec3 ray,float t){ float u=ray.y/24.; return exp(-.0030*(u>1e-4?(1.-exp(-u*t))/u:t*(1.+min(-u*t,1.5)*.18))); }
vec3 haze(vec3 ray){ float c=max(dot(ray,sun),0.), low=exp(-abs(ray.y)*6.5); return mix(vec3(.012,.040,.125),vec3(.150,.345,.610),low)*(1.-.35*smoothstep(0.,.3,-ray.y))+vec3(.50,.60,.66)*(.22*pow(c,7.)*low+.42*pow(c,60.)); }`;

const SKY = 'precision highp sampler3D; uniform sampler3D grains;\n' + AIR.replaceAll('sun)', 'sunDir)') + ICE + GLOBE + POINTS + `
uniform vec3 spot,triton,eyeAt; uniform sampler2D drawn;
// How much Sun gets down to a place on the deck. With the Sun this low, a shadow falls some 250 km beyond the cloud that throws it
float shadow(vec2 q,vec2 gx,vec2 gy){ vec2 off=sunDir.xz/sunDir.y*${(DECK + LOW).toFixed(1)}, w=swung(blown(q+off),gx,gy,.10), u=swung(blown(q+off*${((DECK + HIGH) / (DECK + LOW)).toFixed(3)}),gx,gy,.57); gx*=1.6; gy*=1.6; return 1.-.94*(1.-(1.-.95*body(w,gx,gy,.10))*(1.-.6*body(u,gx,gy,.57))); }
// One sheet of ice laid over what is behind it
vec3 sheet(vec3 behind,vec3 ray,float y,float seed,vec2 gx,vec2 gy,vec3 air){
  float t=(y-high)/ray.y; if(t<=0.) return behind; vec2 q=ray.xz*t, w=swung(blown(q),gx,gy,seed), sunward=wound(normalize(sunDir.xz)); vec2 here=ice(w,gx,gy,seed); float much=here.x, gone=0.;
  // Over the eye the air sinks and warms, and the ice in it is gone
  if(eyeAt.z>0.&&y<0.) gone=(1.-smoothstep(.95,1.75,length(q*(${DECK}./-y)-eyeAt.xy)/eyeAt.z))*smoothstep(0.,40.,eyeAt.z);
  // What your hand left in the wind: ice that freezes out in its wake. Some strands of it reach further than others
  vec3 v=normalize(vec3(q+from*(here.y-.45)*abs(y)*.6,y-high).xzy); vec4 hand=textureLod(drawn,vec2(atan(v.x,-v.z)*.15915494+.5,asin(clamp(v.y,-1.,1.))*.31830989+.5),0.); float mine=smoothstep(.02,.8,hand.r)*(.05+1.4*here.y*here.y)*smoothstep(.01,.17,abs(ray.y)); much=(much+mine)*(1.-gone); if(much<.004) return behind;
  // Each strand is bright where the Sun gets to it, and blue-grey behind others
  float before=ice(w+sunward*1.5,gx,gy,seed).x+.6*body(w+sunward*7.,gx,gy,seed), c=dot(ray,sunDir), lit=exp(-before*.95);
  vec3 col=vec3(1.,.97,.92)*(.05+1.22*lit)*(1.+.35*pow(max(c,0.),6.))+vec3(.065,.160,.320)*(1.-.35*lit); col=mix(col,col*vec3(1.1,.95,.84),clamp(hand.a*mine*2.,0.,1.));
  return mix(behind,mix(air,col,clear(ray,t)),(1.-exp(-much))*smoothstep(0.,5.,t)); }
// The deck's own wind is slower. Its weather is drawn out along the wind, and bends round the dark storm
float deckAt(vec2 q,out float fine){ q+=from*time*.42; vec2 w=vec2(dot(q,from),dot(q,across)); w.y+=(noise2(w*vec2(.0052,.019)+7.)-.5)*64.; fine=textureLod(grains,vec3(w*vec2(.0070,.030),.55),0.).a; return .74*hills(w*vec2(.0042,.020))+.26*fine; }
vec3 deck(vec2 q){
  vec2 o=q-spot.xz; o=vec2(dot(o,from),dot(o,across))/vec2(125.,105.); float r=length(o), turn=1.5*exp(-r*r*.55); vec2 bent=spot.xz+(from*(o.x*cos(turn)-o.y*sin(turn))*125.+across*(o.x*sin(turn)+o.y*cos(turn))*105.);
  float fine, n=deckAt(bent,fine), up, m=deckAt(bent+sunDir.xz*14.,up), rolled=r+(fine-.5)*.55;
  vec3 c=mix(vec3(.012,.060,.225),vec3(.045,.170,.450),smoothstep(.25,.80,n)); c*=clamp(1.+(n-m)*1.1,.75,1.3);
  c=mix(c,vec3(.006,.018,.085)+vec3(.010,.030,.090)*fine,(1.-smoothstep(.62,1.05,rolled))*.9);
  // White clouds where the air has to rise over the edge of the storm
  float edge=hump((rolled-1.12)*5.)*smoothstep(.15,.95,dot(o/max(r,.01),normalize(vec2(-.35,.94))))+.8*exp(-dot((o-vec2(-.25,.05))*vec2(3.,8.),(o-vec2(-.25,.05))*vec2(3.,8.)));
  return mix(c,vec3(.62,.76,.92),edge*smoothstep(.40,.62,fine)*.85); }
vec3 worldSky(vec3 ray,float angle){
  vec2 way=ray.xz/(abs(ray.y)<.002?.002:ray.y), gx=wound(dFdx(way))*.8, gy=wound(dFdy(way))*.8; vec3 air=haze(ray);
  vec2 own; float star=points(ray,130.,.022,70.,own); vec3 col=vec3(.003,.007,.020)+mix(vec3(1.,.86,.70),vec3(.72,.85,1.),own.y)*star*(.3+1.3*own.y*own.y);
  if(ray.y<-.012){
    float t=(${DECK}.+high)/-ray.y; vec2 q=ray.xz*t, hx=gx*(${DECK}.+high), hy=gy*(${DECK}.+high), o=(q-eyeAt.xy)/max(eyeAt.z,1.); float r=length(o), sunny=1.; vec3 c; vec2 into=normalize(ray.xz)*(ray.y<-.05?1.:0.)*length(ray.xz)/-ray.y;
    if(eyeAt.z>.5&&r<2.4){
      // The eye: the deck winds down into a funnel. Followed downwards along your sight until it meets the wall
      float deep=0., edge=length(o)*step(dot(o,into),0.), went=0., left=1.; for(int i=0;i<18;i++){ float gap=.52*(1.-smoothstep(.12,1.,length(o+into*deep)))-deep; if(gap<=0.){ deep+=went*gap/(left-gap+1e-5); break; } left=gap; went=max(gap*.5,.006); deep+=went; }
      o+=into*deep; r=length(o); float a=atan(o.y,o.x), l=log(max(r,.02)), puff=textureLod(grains,vec3(o*1.3-time*.02,.2),0.).g-.58, arm=a*.3183099+l*1.15+time*.11+puff*.05, side=.5-.5*dot(o/max(r,.01),normalize(sunDir.xz));
      // Its arms: long threads of cloud that wind inwards, each lit on the side that faces the Sun
      float tiny=t*t*.0016/max(eyeAt.z*r*${DECK}.,1.), la=log2(max(1.,tiny*147.)), lb=log2(max(1.,tiny*442.)), n=.62*textureLod(grains,vec3(arm,l*.20,.4),la).b+.38*textureLod(grains,vec3(arm*3.,l*.55+.3,.7),lb).r+puff*.28, m=.62*textureLod(grains,vec3(arm+.05,l*.20,.4),la).b+.38*textureLod(grains,vec3(arm*3.+.09,l*.55+.3,.7),lb).r+(textureLod(grains,vec3((o+normalize(sunDir.xz)*.05)*1.3-time*.02,.2),0.).g-.58)*.28;
      float inside=1.-smoothstep(.80,1.10,r+(n-.55)*.5), lip=hump((r-1.04-(n-.55)*.6)*(r<1.04?6.:3.2)), depth=smoothstep(.10,.85,r), bend=2.1*exp(-r*r*.45);
      vec3 around=deck(eyeAt.xy+vec2(o.x*cos(bend)-o.y*sin(bend),o.x*sin(bend)+o.y*cos(bend))*eyeAt.z);
      vec3 iris=mix(vec3(.010,.055,.215),vec3(.30,.62,.92),smoothstep(.44,.74,n)*(.25+.75*depth))*clamp(1.+(n-m)*6.,.4,2.)*(.45+.85*side)*mix(.04,1.,depth);
      iris+=vec3(.05,.20,.17)*exp(-r*r*70.)*(.5+n);   // right down at the bottom shines a greener, deeper cloud
      iris=mix(iris,vec3(.40,.58,.78)*(.35+.65*side),smoothstep(.80,.96,edge));   // the near rim is soft
      c=mix(around,iris,inside); c=mix(c,vec3(.76,.90,1.)*(.52+.65*side)*clamp(1.+(n-m)*4.,.6,1.5),lip*smoothstep(.40,.62,n)); c=mix(deck(q),c,smoothstep(2.4,1.5,r)*smoothstep(2.,14.,eyeAt.z));
      sunny=mix(1.,shadow(q,hx,hy),smoothstep(1.1,1.9,r));
    } else { c=deck(q); sunny=shadow(q,hx,hy); }
    c*=mix(vec3(.10,.15,.26),vec3(1.75,1.65,1.45),sunny); col=mix(air,c,clear(ray,t));
  } else {
  vec4 g=globe(ray,triton,.0150); float mottled=hills(g.xy*5.+3.), cap=smoothstep(-.05,.25,-g.y+mottled*.3-.15); vec3 ice=mix(vec3(.70,.66,.62),vec3(.98,.84,.78),cap)*(.72+.5*mottled);
  col=mix(col,ice*(smoothstep(-.45,.75,dot(g.xyz,sunDir))*2.3+vec3(.04,.06,.11)),g.a);
  col+=vec3(.90,.95,1.)*(6.*exp(-angle*560.)+.7*exp(-angle*120.)+.16*exp(-angle*26.));
  col=mix(air,col,clear(ray,6000.)*smoothstep(-.012,.05,ray.y));
  }
  col=sheet(col,ray,${LOW.toFixed(1)},.10,gx*(${LOW.toFixed(1)}-high),gy*(${LOW.toFixed(1)}-high),air);
  return sheet(col,ray,${HIGH.toFixed(1)},.57,gx*(${HIGH.toFixed(1)}-high),gy*(${HIGH.toFixed(1)}-high),air);
}`;

export default {
    kind: 7, clouds: true, caption: 'Above Neptune', detail: 'Neptune has the fastest planetary winds in the solar system.', tint: 0x466ab2,
    readings: ['About −200 °C', 'About 110% of your Earth weight', 'Winds up to about 2,100 km/h', '16 h 6 min'],
    sunNote: 'About 1/30 as wide as from Earth', sun: direction(-.33, .27), sunSize: rad(.0088), pitch: -.08, minPitch: -.85, height: 0, way: { from: 1390, glide: 1.1, eye: 60, air: { lit: [.62, .86, 1.35], deep: [.09, .18, .46], blaze: [1.6, 1.4, 2.1] } }, fov: 53,
    *build(world) {
        const { finger } = world, from = { value: new THREE.Vector2(FROM.x, FROM.z) }, across = { value: new THREE.Vector2(ACROSS.x, ACROSS.z) }, eyeAt = { value: new THREE.Vector3() }, high = { value: 0 };
        world.landmarks.push(
            { name: 'Great Dark Spot', note: 'Storm seen by Voyager 2 in 1989', direction: SPOT.clone().setY(-DECK).normalize() },
            { name: 'Triton', note: 'Orbits opposite Neptune’s spin', direction: TRITON },
        );
        passingGrains(world.group, world.weather, world.renderHeight, false); yield;
        const trace = yield* makeTrace(world, { brush: .034, moving: true, heal: 5, wind: FROM.clone().multiplyScalar(-SPEED / 3), shear: 1.7, calm: .9 });
        const sky = buildSky(world, SKY, { from, across, high, grains: { value: trace.noise }, drawn: trace.drawn, eyeAt, spot: { value: SPOT }, triton: { value: TRITON } });
        let open = 0; const heard = { rub: 0, whirl: 0 };
        return {
            sky, heard, draws: ray => ray.y < -.01, warm: [trace.warm], arrive() { trace.arrive(); open = 0; }, update(dt, time, camera) {
                // Hold still and the deck opens under your finger. An eye that is still closing elsewhere closes first
                const { ray } = finger, still = finger.touching ? finger.still : 0, t = DECK / Math.max(.17, -ray.y), flat = t / Math.hypot(ray.x, ray.z) * Math.sqrt(1 - Math.min(ray.y, -.17) ** 2), x = ray.x * flat, z = ray.z * flat, e = eyeAt.value, here = open < .02 || Math.hypot(x - e.x, z - e.y) < t * .09, on = still > .25 && here;
                if (on && open < .02) e.set(x, z, 0);
                open = damp(open, on ? 1 : 0, on ? 1.15 : still > .25 ? 3 : .55, dt); e.z = open < .004 ? 0 : open * .36 * Math.hypot(e.x, e.y, DECK);
                high.value = camera.position.y * KM; trace.update(dt, time); heard.rub = trace.rub(-.01); heard.whirl = open * .5;
            },
        };
    },
};
