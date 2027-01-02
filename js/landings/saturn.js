// Saturn: you hang between thin decks of honey-coloured cloud, in the shadow of the rings, with the Sun low behind them
import * as THREE from 'three';
import { planets } from '../bodies.js';
import { damp, reducedMotion } from '../helpers.js';
import { direction, rad, randomFrom } from './detail.js';
import { COVERED, GLOBE, makeClouds, POINTS } from './clouds.js';
import { buildSky, ringDirection, RING_OBSERVER } from './sky.js';
import { passingGrains } from './weather.js';

// 38° from the equator, on the winter side: there the rings' shadow falls, and you see the side of them that the Sun shines through. Their arch stands highest to the right of straight ahead
const LATITUDE = rad(38), EQUATOR = direction(rad(45), 0), RING_NORMAL = new THREE.Vector3(0, Math.sin(LATITUDE), 0).addScaledVector(EQUATOR, -Math.cos(LATITUDE)), UP = [-46, 24];
const CASSINI_INNER = 1.95, CASSINI_OUTER = 2.03, SUN = direction(rad(-12), rad(5));   // the Sun stands in the gap between the rings
const TITAN = direction(rad(-28.5), rad(14)), ENCELADUS = ringDirection(3.95, .75, RING_NORMAL);
// How the rings' shadow lies over the clouds: which way their radius grows, for a step in any direction
const SHADOW = (() => { const through = SUN.dot(RING_NORMAL), at = RING_OBSERVER.clone().addScaledVector(SUN, -RING_OBSERVER.dot(RING_NORMAL) / through).normalize(); return at.clone().addScaledVector(RING_NORMAL, -at.dot(SUN) / through); })();

const SHAPE = `float join(float a,float b,float k){ float h=max(k-abs(a-b),0.)/k; return min(a,b)-h*h*k*.25; }
float n1(vec3 q){ return texture(grains,q).b-.5; }
// One thin deck: how high, how much of it there is, and how thick it can be. It thins out to nothing at its edges, like a lens
float deck(vec3 p,float y,float much,float thick,float seed){ vec2 q=p.xz; float n=n1(vec3(q*vec2(.0045,.0105)+seed,seed))+.45*n1(vec3(q*vec2(.012,.030)+seed*1.7,seed+.3)), h=(n+much)*thick;
  float roll=n1(vec3(q*vec2(.006,.016)+seed*.6,seed+.6))*7.; return abs(p.y-y-roll)-min(h,thick*.55)*.5; }
vec2 shape(vec3 p){ vec2 q=p.xz;
  float d=join(deck(p,-10.,.02,13.,.13),deck(p,-23.,.16,15.,.41),2.); d=join(d,deck(p,-40.,.52,18.,.77),3.);
  // Above you, far off: long clouds like lenses, one on another
  for(int i=0;i<7;i++){ vec4 c=i==0?vec4(-108.,13.,-122.,24.):i==1?vec4(-104.,17.,-118.,15.):i==2?vec4(8.,8.,-250.,19.):i==3?vec4(112.,15.,-88.,26.):i==4?vec4(-120.,12.,30.,38.):i==5?vec4(60.,16.,110.,40.):vec4(-30.,13.,150.,46.);
    vec3 o=p-c.xyz; o.x*=.55; float r=length(o.xz)/c.w; d=min(d,max(abs(o.y+r*r*2.5)-2.1*(1.-r*r),(r-1.)*c.w*.3)); }
  // The storm: white heads that have risen through all of it
  float tower=30.; for(int i=0;i<15;i++){ float a=float(i)*2.4, k=sqrt(float(i)/14.); vec3 c=vec3(80.+cos(a)*30.*k,3.-20.*k*k+3.*sin(a*3.),-146.+sin(a)*24.*k); tower=join(tower,length(p-c)-(10.5-3.5*k+1.5*sin(a*5.)),3.); }
  return vec2(join(d,tower,3.),smoothstep(5.,-3.,tower)); }`;

// Saturn's air: butter-yellow low down, where the haze is thick, and the blue of its winter higher up
const AIR = `uniform float veil;
float clear(vec3 ray,float t){ float u=ray.y/22.; return exp(-.0040*(u>1e-4?(1.-exp(-u*t))/u:t*(1.+min(-u*t,1.5)*.25))); }
vec3 haze(vec3 ray){ float c=max(dot(ray,sun),0.), low=exp(-max(ray.y,0.)*6.); return mix(vec3(.044,.082,.150),vec3(.60,.385,.165),low)*(1.-.55*smoothstep(0.,.42,-ray.y))*(1.-.3*veil)+vec3(.95,.57,.23)*(.30*pow(c,5.)*low+.75*pow(c,42.)); }`;

const LOOK = `uniform vec3 across;
void further(vec3 p,inout vec4 f){}
float cloud(vec3 p,float far,float base,vec4 f,int fine){
  if(base>4.) return base-2.2;
  vec3 w=vec3(time*.085,0.,time*.012);
  float d=base-(textureLod(grains,(p*vec3(.45,1.3,1.)-w)/19.,0.).b-.5)*mix(3.6,2.,f.a)-(max(.43,textureLod(grains,(p-w*.5-vec3(0.,time*.04,0.))/24.,0.).r)-.56)*6.*f.a;
  if(d>1.||fine==0) return d-.15;
  d-=(textureLod(grains,(p.zxy*vec3(1.,.5,1.2)-w.zxy*1.6)/8.1+.2,0.).g-.60)*mix(.75,1.9,f.a);
  if(fine>1&&far<90.&&d<.4) d-=(textureLod(grains,(p.yzx*vec3(1.,1.,.6)-w.yzx*2.)/2.3+.6,0.).g-.58)*.42*(1.-far/90.);
  return d;
}
// The shadow of the rings, in bands. The Sun is a disc, so each has a soft edge
float banded(vec3 p){ float u=dot(p,across)*.0045+time*.0009; return mix(.10,1.,smoothstep(-.07,.08,textureLod(grains,vec3(u,.37,.52),0.).b-.5+.5*(textureLod(grains,vec3(u*2.7,.81,.12),0.).b-.5))); }
vec3 lit(vec3 p,vec3 ray,float far,vec4 f,float tau,float d,float base,vec4 hand){
  float c=dot(ray,sun), strata=textureLod(grains,vec3(p.x*.003,p.y*.030,p.z*.005)+.4,0.).b-.5, y=p.y+strata*16.;
  vec3 tint=mix(vec3(.40,.17,.055),vec3(.80,.47,.185),smoothstep(-44.,-25.,y)); tint=mix(tint,vec3(1.,.85,.56),smoothstep(-21.,-8.,y)); tint=mix(tint,vec3(1.,.95,.84),f.a*.8);
  float cut=smoothstep(.15,.8,hand.r); tint=mix(tint,vec3(.60,.27,.08),.75*cut);
  float band=banded(p), sunny=band*max(f.g,smoothstep(.1,.6,hand.r)*.4), s=scatter(tau,c);
  vec3 light=vec3(1.,.74,.41)*1.6*s/(1.+.24*s)*sunny*(1.-.35*veil)*(1.-.62*cut);
  float above=openness(p,vec3(0.,1.,0.),far,base,f), side=openness(p,normalize(vec3(-sun.x,.2,-sun.z)),far,base,f);
  light*=(.45+.55*min(1.,(above+side)*.72))*mix(.74,1.,smoothstep(-1.,.3,c));
  light+=vec3(.085,.112,.150)*above*(.35+.65*f.b)*smoothstep(-52.,4.,p.y)+vec3(.150,.090,.040)*side*(.3+.7*f.b);
  if(hand.a>.01) light+=vec3(.40,.20,.07)*hand.a*above*smoothstep(-.3,.5,hand.r);
  return (light+lamplight(p,far,base,f))*tint;
}`;

// How dense the rings are at a radius, and their colour: the picture's own gap moved to where the division really is
const RINGS = `uniform vec3 ringNormal,ringObserver; uniform sampler2D rings;
vec4 ringAt(float r){ return textureLod(rings,vec2(r<${CASSINI_INNER}?(r-1.24)*.67/(${CASSINI_INNER}-1.24):r<${CASSINI_OUTER}?.67+(r-${CASSINI_INNER})*.07/(${CASSINI_OUTER}-${CASSINI_INNER}):.74+(r-${CASSINI_OUTER})*.26/(2.27-${CASSINI_OUTER}),.5),0.); }`;
const SKY = COVERED + AIR.replaceAll('sun)', 'sunDir)') + RINGS + GLOBE + POINTS + `
uniform vec3 titan,enceladus; uniform sampler2D drawn; uniform float near;   // near: how close you have come to Titan
float hump(float x){ return exp(-x*x); }
vec3 worldSky(vec3 ray,float angle){
  // First what the card works out from the dots beside this one, because some of those may be covered
  float along=dot(ray,ringNormal); vec3 ring=ringObserver-ray*dot(ringObserver,ringNormal)/min(along,-.00001); float r=length(ring), fine=fwidth(r); vec4 e=globe(ray,enceladus,.0055), g=globe(ray,titan,.0105);
  if(covered()) return vec3(0.);
  vec2 own; float star=points(ray,130.,.022,70.,own); vec3 col=vec3(.006,.010,.018)+mix(vec3(1.,.82,.62),vec3(.75,.86,1.),own.y)*star*(.25+own.y*own.y)*pow(max(0.,1.-near),4.);
  // Ice blows from the south pole of Enceladus, and shows because the Sun is behind it
  float far=acos(clamp(dot(ray,enceladus),-1.,1.))/.0055, plume=max(0.,dot(normalize(ray-enceladus),-ringNormal)); col+=vec3(.55,.62,.72)*.16*pow(plume,9.)*exp(-max(far-1.,0.)*.42)*step(1.,far);
  col=mix(col,vec3(1.,1.02,1.05)*(smoothstep(-.1,.7,dot(e.xyz,sunDir))*1.6+.16),e.a);
  // Titan is lit from behind as well, and its air carries the sunlight right round it
  float off=length(ray-titan)/.0105, side=dot(normalize(ray-titan),normalize(sunDir-titan));
  col=mix(col,vec3(.95,.52,.19)*(smoothstep(-.35,.35,dot(g.xyz,sunDir))*1.3+.10),g.a); vec3 lit=vec3(1.,.60,.26)*(hump((off-1.)*9.)*(.22+.9*smoothstep(-.3,1.,side))+.12*exp(-max(off-1.,0.)*2.4)*step(1.,off));
  // Close to: a thick orange haze that reaches higher on the side of the Sun, and over it a thin blue one that floats free, as Cassini saw them
  if(near>0.){ float sunny=.10+.90*smoothstep(-1.1,1.,side), x=off-1., low=x<0.?exp(x*16.):exp(-x*(44.-14.*side)), free=hump((x-.082)*90.)+.28*hump((x-.050)*60.), band=.9+.2*noise2(vec2(x*130.,3.+side)); lit=mix(lit,(vec3(1.5,.74,.27)*low*band+vec3(.26,.36,.85)*free)*sunny,near); }
  col+=lit;
  if(along<0.&&r>1.24&&r<2.28){
    vec4 band=(ringAt(r)*2.+ringAt(r-fine*.6)+ringAt(r+fine*.6))*.25; float grain=noise2(vec2(r*420.,3.))*.5+noise2(vec2(r*1300.,7.))*.5; grain=mix(.5,grain,1.-smoothstep(.0006,.003,fine));
    float thick=band.a*(.60+.80*grain), through=1.-exp(-thick*2.6/max(.3,-along)), shine=through*exp(-thick*2.5)*3.4;
    float behind=dot(ring,sunDir), day=behind<0.?smoothstep(.992,1.012,length(ring-sunDir*behind)):1., hand=texture2D(drawn,vec2(atan(ray.x,-ray.z)*.15915494+.5,asin(clamp(ray.y,-1.,1.))*.31830989+.5)).a;
    vec3 ice=vec3(1.,.85,.60)*(shine*(.30+.9*exp(-angle*2.2)+2.2*exp(-angle*20.))*day+through*band.rgb*.07)*(1.-.0042/(.0042+fine)*(1.-smoothstep(.0012,.0026+fine,abs(r-2.214))));
    ice*=1.+hand*3.*smoothstep(.35,.8,noise2(vec2(r*260.-time*.4,11.)));   // where you stroke them, one ringlet after another lights up
    float edge=smoothstep(1.24,1.25,r)*(1.-smoothstep(2.272-max(.003,fine),2.272+max(.003,fine),r)); col=mix(col,col*(1.-through),edge)+ice*edge;
  }
  col+=vec3(1.,.82,.55)*(7.*exp(-angle*520.)+1.1*exp(-angle*130.)+.30*exp(-angle*30.));
  return mix(haze(ray)*(1.-.62*near),col,clear(ray,5200.)*smoothstep(-.02,.085,ray.y));
}`;

// --- Hold still: what ice does with the Sun ---
// If Saturn's ammonia ice forms eight-sided crystals, sunlight should make a ring about 40° from the Sun with four mock suns on it, where water ice gives us two. Nobody has seen it yet. The fainter inner ring is our own calculation: light through a face and a cut corner.
// The mock suns stand where crystals that float flat on a face would put them, 35° round the ring from the level of the Sun. Red is bent least, so it is on the inside. Single crystals glint before the whole ring is there
const ICE = `uniform vec3 sun; uniform vec3 much; uniform float time; varying vec3 vRay;
float hash21(vec2 p){ p=fract(p*vec2(234.34,435.345)); p+=dot(p,p+34.23); return fract(p.x*p.y); }
${POINTS}
vec3 bent(float angle,float from,float fade){ vec3 x=vec3(angle)-from-vec3(-.0045,.0005,.0065); return vec3(1.,.96,.90)*smoothstep(-.011,.009,x)*exp(-max(x,0.)*fade); }
void main(){ vec3 ray=normalize(vRay); float angle=atan(length(cross(ray,sun)),dot(ray,sun)); vec3 side=normalize(cross(sun,vec3(0.,1.,0.))); float x=dot(ray,side), y=dot(ray,cross(side,sun)), off=atan(abs(y),abs(x))-.6155;
  vec3 inner=bent(angle,.489,25.), outer=bent(angle,.733,27.), mock=bent(angle,.733,11.)*exp(-off*off*190.);
  vec3 col=inner*.26*much.x+outer*.20*much.y+mock*(.95+1.9*exp(-off*off*900.)*exp(-max(angle-.737,0.)*60.))*much.z;
  vec2 own, two; float g=points(ray,70.,.10,60.,own), h=points(ray,150.,.10,70.,two), on=dot(inner+outer,vec3(.33))*.8+.20*exp(-angle*3.);
  float a=sin(time*(1.6+3.*own.y)+own.x*900.), b=sin(time*(2.+3.*two.y)+two.x*900.);
  col+=mix(vec3(1.,.78,.5),vec3(.8,.9,1.),own.y)*on*(g*pow(max(a,0.),14.)*5.+h*pow(max(b,0.),10.)*2.2)*much.x;
  gl_FragColor=vec4(col*smoothstep(-.62,-.15,ray.y),1.); }`;
function makeHalo({ group, site, finger, weather }, veil) {
    const much = { value: new THREE.Vector3() }, mesh = new THREE.Mesh(new THREE.SphereGeometry(9000, 24, 16), new THREE.ShaderMaterial({ uniforms: { sun: { value: site.sun }, much, time: weather.time }, side: THREE.BackSide, transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending,
        vertexShader: 'varying vec3 vRay; void main(){ vRay=position; gl_Position=projectionMatrix*viewMatrix*vec4(position+cameraPosition,1.); }', fragmentShader: ICE }));
    mesh.frustumCulled = false; mesh.renderOrder = 3; group.add(mesh);
    return { arrive() { much.value.set(0, 0, 0); }, update(dt) {
        const t = finger.touching ? finger.still : 0, m = much.value, to = (v, after, up, down) => damp(v, t > after ? 1 : 0, t > after ? up : down, dt);
        m.set(to(m.x, .2, 1.7, .7), to(m.y, .7, 1.5, .8), to(m.z, .9, 1.5, .9)); veil.value = m.x; mesh.visible = m.x > .004;
    } };
}

// --- Stroke the rings ---
// Ice falls from where you touch them. It really does rain from the rings on to Saturn, though in grains far too fine to see. Here they turn as they fall, and flash when a face meets the Sun. With Reduce Motion they hang where they came loose, and go out
const GRAINS = 700, FALL = `attribute float born, seed; uniform float clock, tall; varying vec3 vCol;
void main(){ float age=clock-born, life=3.4+1.8*seed, k=age/life, fall=${reducedMotion ? '0.' : 'age'}; vec3 ray=normalize(position+vec3(.012*sin(seed*80.+fall*.9),-.020*fall-.017*fall*fall,0.)*(.6+.8*fract(seed*17.)));
  float flash=pow(abs(sin(fall*(2.2+5.*fract(seed*7.))+seed*40.)),9.), on=step(0.,age)*smoothstep(0.,.10,k)*(1.-smoothstep(.55,1.,k))*smoothstep(-.03,.06,ray.y);
  vCol=mix(vec3(1.,.80,.52),vec3(.82,.92,1.),fract(seed*29.))*(.34+5.*flash)*on; gl_Position=on<=0.?vec4(9.,9.,9.,1.):projectionMatrix*viewMatrix*vec4(cameraPosition+ray*8000.,1.); gl_PointSize=(1.5+1.5*fract(seed*3.)+1.3*flash)*tall/982.; }`;
function makeRain({ group, finger, renderHeight }) {
    const rand = randomFrom(31), place = new Float32Array(GRAINS * 3), born = new Float32Array(GRAINS).fill(-99), geometry = new THREE.BufferGeometry(), clock = { value: 0 }; let next = 0, owed = 0;
    for (const [name, data, n] of [['position', place, 3], ['born', born, 1], ['seed', Float32Array.from(born, rand), 1]]) geometry.setAttribute(name, new THREE.BufferAttribute(data, n));
    const points = new THREE.Points(geometry, new THREE.ShaderMaterial({ uniforms: { clock, tall: renderHeight }, vertexShader: FALL, fragmentShader: 'varying vec3 vCol; void main(){ vec2 p=gl_PointCoord*2.-1.; gl_FragColor=vec4(vCol*max(0.,1.-dot(p,p)),1.); }', transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending }));
    points.frustumCulled = false; points.renderOrder = 0; group.add(points); const was = new THREE.Vector3(), at = new THREE.Vector3();
    const inRings = ray => { const along = ray.dot(RING_NORMAL); if (along > -.02 || ray.y < .03) return false; const r = at.copy(RING_OBSERVER).addScaledVector(ray, -RING_OBSERVER.dot(RING_NORMAL) / along).length(); return r > 1.26 && r < 2.27; };
    return { inRings, arrive() { clock.value += 9; owed = 0; }, update(dt) {   // after 9 seconds they have all gone out
        clock.value += dt; if (!finger.touching || !inRings(finger.ray)) { owed = 0; was.copy(finger.ray); return; }
        owed = Math.min(owed + dt * (30 + 520 * Math.min(1, was.distanceTo(finger.ray) / Math.max(dt, .001))), 24);
        for (; owed > 1; owed--) { at.lerpVectors(was, finger.ray, rand()); for (let k = 0; k < 3; k++) place[next * 3 + k] = at.getComponent(k) + (rand() - .5) * .07; born[next] = clock.value - rand() * dt; next = (next + 1) % GRAINS; }
        geometry.attributes.position.needsUpdate = geometry.attributes.born.needsUpdate = true; was.copy(finger.ray);
    } };
}

export default {
    kind: 2, clouds: true, caption: 'Above Saturn', detail: 'Sunlight takes about 80 minutes to reach the cloud tops.', tint: 0xcfaa7b,
    readings: ['About −140 °C at the cloud tops', 'About 107% of your Earth weight', 'Winds up to 1,800 km/h', '10 h 33 min'],
    sunNote: 'Sunlight takes 80 minutes to get here', sun: SUN, sunSize: rad(.028), pitch: .055, minPitch: -.62, height: 0, way: { from: 1650, glide: 1.1, eye: 60, air: { lit: [1.34, 1.02, .58], deep: [.48, .30, .12], blaze: [2.6, 1.3, .6] } }, fov: 53,
    *build(world) {
        const map = { value: null }, veil = { value: 0 }, near = { value: 0 }, look = { direction: TITAN, wide: 2.7 }, heard = { rub: 0, sparks: 0 }, sky = buildSky(world, SKY, { near, rings: planets[5].uniforms.ringMap, ringNormal: { value: RING_NORMAL }, ringObserver: { value: RING_OBSERVER }, titan: { value: TITAN }, enceladus: { value: ENCELADUS }, drawn: map, veil });
        const along = (radius, angle) => ringDirection(radius, angle, RING_NORMAL);
        world.landmarks.push(
            { name: 'A ring', direction: along(2.16, .62) },
            { name: 'B ring', direction: along(1.72, .33) },
            { name: 'Cassini Division', note: 'A 4,800 km gap', direction: along((CASSINI_INNER + CASSINI_OUTER) / 2, .48) },
            { name: 'Titan', note: 'Bigger than Mercury', direction: TITAN, size: .0105 },
            { name: 'Enceladus', note: 'Sprays ice into space', direction: ENCELADUS },
            { name: 'Storm clouds', note: 'High clouds rise above Saturn’s deeper belts', direction: direction(.42, .035) },
        );
        passingGrains(world.group, world.weather, world.renderHeight); yield;
        const clouds = yield* makeClouds(world, { torn: .11, shape: SHAPE, air: AIR, look: LOOK, up: UP, uniforms: { across: { value: SHADOW }, veil }, finger: { brush: .046, heal: 24 }, dense: 2.6, deep: [1.1, .038], stride: 1.6, lights: 3, sharp: .47, steps: 76 }), halo = makeHalo(world, veil), rain = makeRain(world), { inRings } = rain;
        Object.assign(sky.material.uniforms, clouds.over);   // the sky leaves out what the clouds hide
        const { flash } = world.weather, { lamps: [, storm], hues: [, glow] } = clouds;   // lightning inside the storm, which you hear as well
        let ringing = 0;   // the falling ice tinkles, now and then
        return { sky, wonders: [look], heard, draws: ray => ray.y < -.01 || inRings(ray), warm: clouds.warm, arrive() { clouds.arrive(); halo.arrive(); rain.arrive(); }, update(dt, time, camera) {
            near.value = look.near ?? 0; heard.rub = clouds.rub(-.01); ringing += world.finger.touching && inRings(world.finger.ray) ? dt * Math.min(world.finger.speed, 1.5) * 4 : 0; if (ringing > 1) { ringing = 0; heard.sparks++; }
            storm.set(84, -2, -136, flash.value > .01 ? 20 : 0); glow.set(.72, .82, 1).multiplyScalar(flash.value * 2); halo.update(dt); rain.update(dt); clouds.update(dt, time, camera); map.value = clouds.drawn.value; } };
    },
};
