// sun.js — the Sun: cells of boiling gas, spots, filaments and the corona streaming off it. The arches of plasma that stand on it are in plasma.js.
//
// Squeezing it (js/finale/crush.js) sets `crush`, `jolt` and `boil` in space.js and the size of both meshes.

import * as THREE from 'three';
import { camera } from './scene.js';
import { additive, shared, solarSystem } from './space.js';
import { brief, NOISE } from './shaders.js';
import { KIT, touching, WAKES } from './worlds/kit.js';
import { clamp, damp, reducedMotion } from './helpers.js';
import { clock, plasma, standOver, updatePlasma } from './plasma.js';

const TURN = .006, CALM = reducedMotion ? .35 : 1;   // how fast it turns, in radians a second, and how fast everything on it moves

// A direction on the Sun, in degrees. North is up, and 0 faces the title's camera
const spot = (lat, lon) => { const a = THREE.MathUtils.degToRad(lat), b = THREE.MathUtils.degToRad(lon); return [Math.sin(b) * Math.cos(a), Math.sin(a), Math.cos(b) * Math.cos(a)]; };
const glsl = list => list.map(v => `vec${v.length}(${v.map(x => x.toFixed(4)).join(',')})`).join(',');
// Sunspots come in groups, a big one leading and small ones trailing. Each is where, and how wide its dark heart is, in radii
const SPOTS = [[35, 17, .036], [32, 6, .020], [36.5, 9.5, .010], [38, 1.5, .013], [-14, -30, .030], [-17, -41, .021], [-12, -37, .009], [-19, 128, .038], [-16, 115, .018], [17, 205, .033], [21, 193, .019], [15, 197, .010]].map(([a, b, r]) => [...spot(a, b), r]);
const GROUPS = [[35, 9], [-15, -36], [-17, 121], [18, 199]].map(p => spot(...p));
// Filaments: long dark clouds of cooler gas. Each lies along a great circle: the middle of it, and half its length in radians
const FILAMENTS = [[48, -34, .34, .5], [12, 34, .42, -.45], [-38, 12, .36, .2], [8, 160, .45, .35], [-34, 238, .4, -.3]].map(([a, b, l, slope]) => {
    const m = new THREE.Vector3(...spot(a, b)), east = new THREE.Vector3(m.z, 0, -m.x).normalize(), pole = new THREE.Vector3().crossVectors(m, east).applyAxisAngle(m, slope);
    return [[...m.toArray(), l], pole.toArray()];
});

export const RADIUS = 100;
export const look = {
    ...shared, ...touching,
    clock,                                            // the Sun's own time for its cells and loops
    visited: { value: 0 }, awake: { value: 0 },       // you're here; your hand has found it from afar
    glare: { value: 0 },                              // small in the picture it dazzles (1); as it fills it the exposure comes down and the detail shows (0)
    globe: { value: new THREE.Matrix3() },            // turns a direction of the Sun's own into one in space
    flare: { value: new THREE.Vector4(0, 0, 1, 99) }, flareAlong: { value: new THREE.Vector3(1, 0, 0) },   // the last flare: where, how many seconds ago, and which way its ribbons run
};

// Squeezed, it buckles: dents as if from fingers, and a skin that won't keep still.
const SUN_V = `uniform float boil, crush; varying vec3 vON, vWP, vWN; ${NOISE}
float skin(vec3 n){ float k=clamp(crush,0.,1.);
 return 1.-4.*k*(1.-k)*.17*smoothstep(.46,.76,vn(n*1.8+vec3(3.1,boil*.012,7.7)))+k*(1.-k*.75)*.09*(vn(n*5.5+boil*.22)-.5); }
void main(){ vec3 n=normal, N=n; float r=skin(n); vON=n;
 if(crush>0.){ vec3 a=normalize(abs(n.y)<.9?vec3(-n.z,0.,n.x):vec3(0.,n.z,-n.y)), b=cross(n,a), p=normalize(n+a*.03), q=normalize(n+b*.03); N=normalize(cross(p*skin(p)-n*r,q*skin(q)-n*r)); }
 vWN=normalize(mat3(modelMatrix)*N); vec4 w=modelMatrix*vec4(position*r,1.); vWP=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`;

// Everything on it is painted as a temperature, and the temperature gives the colour. The harder it is squeezed the hotter it burns: gold, white, then blue
const SUN = `uniform float boil, crush, clock, visited, awake, glare, touch; uniform vec2 jolt; uniform vec4 flare; uniform vec3 flareAlong;
uniform vec3 finger; uniform vec4 wakeAt[${WAKES}]; uniform vec2 wakeHow[${WAKES}]; varying vec3 vON, vWP, vWN; ${NOISE}
${KIT.slice(KIT.indexOf('// --- Your hand'), KIT.indexOf('// Bands of cloud')).replace(/\/\/.*$/gm, '')}
const vec4 SPOT[${SPOTS.length}]=vec4[](${glsl(SPOTS)}); const vec3 GROUP[${GROUPS.length}]=vec3[](${glsl(GROUPS)});
const vec4 LIES[${FILAMENTS.length}]=vec4[](${glsl(FILAMENTS.map(f => f[0]))}); const vec3 POLE[${FILAMENTS.length}]=vec3[](${glsl(FILAMENTS.map(f => f[1]))});
vec3 rnd(vec3 p){ p=fract(p*vec3(.1031,.1030,.0973)); p+=dot(p,p.yxz+33.33); return fract((p.xxy+p.yxx)*p.zyx); }
// Cells that jostle, open and close. x: how far it is to the lane between two of them. y: a number of the cell's own
vec2 cells(vec3 p, float t){ vec3 i=floor(p), f=p-i; float a=9., b=9., own=0.;
 for(int z=0;z<3;z++) for(int y=0;y<3;y++) for(int x=0;x<3;x++){ vec3 g=mod(vec3(x,y,z)+1.,3.)-1., m=max(abs(g+.5-f)-.36,0.); if(dot(m,m)>b) continue;   // its own cell first, then only those that can still come nearer
  vec3 h=rnd(i+g), o=g+.5+.36*sin(t*(.6+.7*h.yzx)+6.2832*h)-f; float d=dot(o,o); if(d<a){ b=a; a=d; own=h.x; } else if(d<b) b=d; }
 return vec2(sqrt(b)-sqrt(a),own); }
vec3 burn(float T){ return vec3(2.0,.84,.19)*pow(vec3(max(T,0.)),vec3(1.05,2.25,3.9)); }
void main(){ vec3 n=normalize(vON), p=stir(n); float k=clamp(crush,0.,1.), mu=clamp(dot(normalize(vWN),normalize(cameraPosition-vWP)),0.,1.), px=length(fwidth(n)), dusk=1.;
 float a=vn(p*2.3+clock*.006), b=vn(p*5.1-clock*.011), c=vn(p*11.+clock*.02), live=0.;
 for(int i=0;i<${GROUPS.length};i++){ vec3 o=n-GROUP[i]; live+=exp(-dot(o,o)*26.); }

 // Granules, thousands of them: bright in the middle, dark in the lanes where the gas sinks again. Close up each has a grain of its own
 float F=54.+k*10.; vec3 q=p*F+.40*sin(p.yzx*F*.83+c*5.)+(b-.5)*1.4; float wob=vn(q*1.9+clock*.15)-.5; q+=wob*vec3(.62,-.55,.5); vec2 g=cells(q,clock*.5); float seen=smoothstep(.85,.25,px*F);
 float cell=mix(.50,(.12+.88*smoothstep(-.05,.45+.35*g.y,g.x))*(.60+.60*g.y),seen), grain=smoothstep(.5,.15,px*F*3.)*((vn(q*2.7+clock*.12)-.5)*.16+(vn(q*6.1-clock*.1)-.5)*.10);
 // They gather in larger networks, whose edges are strung with bright points. Those show best near the limb
 vec2 w=cells(p*7.+(c-.5)*1.1+(b-.5)*1.3,clock*.05); float net=smoothstep(.20,.0,w.x)*(.45+.9*smoothstep(.3,.8,vn(q*.9+3.)));
 float wisp=1.-abs(2.*vn(p*vec3(9.,13.,9.)+vec3(b,a,c)*3.2+clock*.012)-1.), T=.60+.36*cell+grain+(a-.5)*.24+(b-.5)*.20+(wisp-.55)*.14+net*(.08+.20*(1.-mu)*(1.-mu)+.20*min(live,1.))+live*.045;

 // Filaments
 for(int i=0;i<${FILAMENTS.length};i++){ float at=dot(n,LIES[i].xyz); if(at<.8) continue; float along=acos(min(at,1.))/LIES[i].w; if(along>1.) continue;
  float o=abs(dot(n,POLE[i])+(b-.5)*.075+(c-.5)*.032), thick=.024*sqrt(1.-along)*(.25+1.2*vn(p*15.+7.))*(.55+.9*vn(vec3(q.x-q.y,q.y+q.z,q.z-q.x)*.8)); T-=.34*smoothstep(thick+.003+px,thick*.15,o)*(1.-smoothstep(.7,1.,along)); }

 // Spots: a dark heart, a fringe of fine threads, and longer fainter ones that swirl out round it
 for(int i=0;i<${SPOTS.length};i++){ vec3 m=SPOT[i].xyz, o=p-m; float r=SPOT[i].w, d=length(o)/r; if(d>5.) continue;
  vec3 e=normalize(cross(vec3(0.,1.,0.),m)), f=cross(m,e); float id=float(i)*3.7; vec2 y=vec2(dot(o,e),dot(o,f))/(d*r+1e-5); float turn=.13*d+.10*sin(id*5.), s=sin(turn), z=cos(turn); y=vec2(y.x*z-y.y*s,y.x*s+y.y*z);
  float lump=(vn(vec3(y*1.7,id))-.5)*.42+(vn(vec3(y*4.,id))-.5)*.16, thread=vn(vec3(y*15.,d*1.7+id-clock*.10))*.45+vn(vec3(y*34.,d*2.3+id-clock*.13))*.55, fine=smoothstep(.9,.3,px/r*3.);
  thread=mix(.5,thread,fine); d+=lump; float heart=smoothstep(1.25,.75,d+(thread-.5)*.26), fringe=smoothstep(2.75,2.0,d+(thread-.5)*.7);
  T=mix(T,.34+.40*thread+.13*smoothstep(.8,2.4,d),fringe); T=mix(T,.24+.12*vn(q*.6),heart); dusk*=1.-.92*heart; T+=(thread-.52)*.34*smoothstep(4.4,2.2,d)*(1.-fringe); }

 // Your hand: cells burn white under it, the gas round them cools, and they stay hot for a moment where it has been
 float hot=under(n,.085)*.50+felt(n)*.12; T=T*(1.-.26*under(n,.34))+hot*(.35+1.1*cell);
 // A flare: two bright ribbons that race apart, and a wave that runs out over the face
 if(flare.w<20.){ vec3 o=n-flare.xyz, across=cross(flare.xyz,flareAlong); float t=flare.w, u=dot(o,flareAlong), v=dot(o,across), r=length(o);
  float gap=.02+.20*(1.-exp(-t*.55)), len=.13+.20*(1.-exp(-t*1.1)), y=abs(v+.045*sin(u*13.+1.)*smoothstep(0.,.2,abs(u))+(b-.5)*.07+(c-.5)*.05)-gap*(1.-.45*u*u/(len*len));
  float ends=smoothstep(len,len*.55,abs(u)), lit=smoothstep(0.,.18,t)*exp(-t*.24);
  T*=1.-.34*lit*exp(-r*r*16.);   // the lens stops down for it, so the ribbons stand out
  T+=ends*lit*(1.25*exp(-y*y*14000.)+.34*smoothstep(-.06,0.,y)*smoothstep(.008,0.,y))*(.6+.6*cell);
  T+=.7*exp(-r*r*110.)*exp(-t*3.)*smoothstep(0.,.08,t);
  float front=(r-.12-t*.42)/.05; T+=.15*exp(-front*front)*exp(-t*.7)*cell; }

 T*=mix(.46,1.12,pow(mu,.66)); vec3 col=burn(T)*dusk;
 // From afar: white-hot in the middle, deep gold and then orange towards the edge, and its marks half lost in the glare
 if(glare>0.) col=mix(col,mix(mix(vec3(1.2,.19,.012),vec3(2.1,.80,.11),smoothstep(0.,.55,mu)),vec3(2.7,1.45,.46),smoothstep(.35,1.,mu))*pow(max(T,0.),1.7)*1.25,glare);
 if(crush>0.){ float h=smoothstep(.1,.95,k), crack=smoothstep(.30,.0,w.x+(vn(p*17.+boil*.10)-.5)*.22), big=vn(p*(3.4+k*2.)+vec3(b,a,c)*2.4+boil*.05);
  float v=clamp(.10+cell*.34+(big-.5)*1.1+crack*.75,0.,1.25);
  vec3 dark=mix(vec3(.62,.11,.012),vec3(.10,.24,.95),h), white=mix(vec3(3.4,1.9,.7),vec3(3.6,4.6,6.6),h);
  col=mix(col,mix(dark,white,smoothstep(.08,1.05,v))*mix(.4,1.2,pow(mu,.7))+mix(vec3(1.5,.45,.09),vec3(.9,1.6,3.6),h)*pow(max(1.-mu,0.),2.4),smoothstep(0.,.25,k))*(1.+jolt.x*.8*exp(-jolt.y*7.)); }
 gl_FragColor=vec4(col,1.); }`;

// The corona, on a plane that always faces the camera. Every ray belongs to a place on the edge of the Sun, so they turn with it
export const CORONA_SPREAD = 1.9;   // squeezed, it reaches this many times further out compared with the Sun
const CORONA_V = `uniform float crush; varying vec2 vUv; varying vec3 vWP; varying float vR;
void main(){ vUv=uv; vR=${RADIUS.toFixed(1)}*length(modelMatrix[0].xyz)/mix(1.,${CORONA_SPREAD.toFixed(2)},clamp(crush,0.,1.)); vec4 w=modelMatrix*vec4(position,1.); vWP=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`;
const CORONA = `uniform float clock, boil, crush, awake, glare; uniform vec2 jolt; uniform vec4 flare; uniform mat3 globe; varying vec2 vUv; varying vec3 vWP; varying float vR; ${NOISE}
void main(){ float k=clamp(crush,0.,1.), far=length(vUv-.5)*2.; if(far>1.) discard;
 vec3 d=normalize(vWP-cameraPosition), q=cameraPosition-d*dot(cameraPosition,d); float r=length(q), h=r/vR-1.; if(h<-.3) discard; h=max(h,0.);   // h: how high this line of sight passes over the edge, in radii
 vec3 to=normalize(cameraPosition), u=normalize(q-to*dot(q,to))*globe, e=cross(u,to*globe); float px=fwidth(h);   // u: the place on the edge below it
 // Wide streamers that narrow as they rise, silky threads inside them, and gas moving out along those (in, when it is squeezed)
 float a=vn(u*2.1+vec3(4.,clock*.006,1.)), b=vn(u*5.3-clock*.012), lean=((a-.5)*.42+(b-.5)*.16)*h/(1.+h); vec3 v=normalize(u+e*lean);
 float away=mix(-1.,1.7,k), silk=vn(v*19.+clock*.012)*.30+vn(v*73.-clock*.016)*.34+mix(.18,vn(v*170.+clock*.02)*.36,smoothstep(.009,.004,px)), flow=vn(v*7.+vec3(0.,h*2.6*away+clock*.14,0.));
 float stream=smoothstep(.36,.80,a*.58+b*.42), reach=(.055+.23*stream*(.35+1.1*vn(v*41.+clock*.01)))*(1.+.75*awake+1.6*k+2.*glare), ray=pow(silk*1.42,2.6)*(.72+.56*flow);
 float g=exp(-h*mix(30.,13.,k))*(.16+.36*silk)*mix(1.,2.4,k)+exp(-h/reach)*(.04+.25*stream)*ray*(1.+.6*awake+2.2*glare)+exp(-h*3.2)*.014;
 g*=smoothstep(1.,.55,far);
 vec3 tint=mix(vec3(1.,.44,.16),vec3(1.7,.86,.36),exp(-h*5.)); tint=mix(tint,vec3(.32,.6,1.5)+exp(-h*5.)*vec3(.5,.6,.7),smoothstep(.3,1.,k));
 vec3 c=tint*g*(1.+k*.5+jolt.x*1.8*exp(-jolt.y*6.));
 // Spicules: a restless fringe of thin jets, too small to see from afar
 if(h<.06&&k<.5){ float s=0.; for(int i=0;i<2;i++){ float side=float(i)*2.-1.; vec3 o=normalize(u+e*h*side*(.35+.5*b)); float at=float(i)*31.;
   float tall=.006+.030*pow(vn(o*62.+vec3(at,clock*.22,at)),2.)*(.6+.9*vn(o*7.+at)); s+=smoothstep(tall,tall*.25,h)*(.35+1.1*smoothstep(.35,.75,vn(o*190.+vec3(clock*.10,at,0.)))); }
  c+=vec3(1.5,.42,.10)*s*.75*smoothstep(.012,.003,px)*(1.-k*2.)+vec3(1.4,.45,.12)*exp(-h*150.)*.8*(1.-k*2.); }
 if(flare.w<20.){ float lit=max(dot(u,flare.xyz),0.); c+=vec3(1.6,1.,.6)*pow(lit,14.)*exp(-h*3.)*ray*smoothstep(0.,.5,flare.w)*exp(-flare.w*.5)*.8; }
 if(glare>0.) c+=glare*(1.+.35*awake)*(vec3(1.7,.62,.15)*exp(-h*7.)*.62+vec3(1.,.36,.09)*exp(-h*2.6)*.12)*(.75+.5*silk)*smoothstep(1.,.4,far);   // the glow of all that light in the lens
 gl_FragColor=vec4(c,1.); }`;

const halo = { value: 0 };   // the corona's own glare
export const sunMesh = new THREE.Mesh(new THREE.SphereGeometry(RADIUS, 128, 96), new THREE.ShaderMaterial({ uniforms: look, vertexShader: SUN_V, fragmentShader: brief(SUN) }));
export const corona = new THREE.Mesh(new THREE.PlaneGeometry(1000, 1000), new THREE.ShaderMaterial({ ...additive, uniforms: { ...look, glare: halo }, vertexShader: CORONA_V, fragmentShader: CORONA }));
for (const { material } of [sunMesh, corona]) material.userData.shines = true;   // the dark comes from here (canGoDark in space.js)
solarSystem.add(sunMesh, corona);
sunMesh.add(plasma);
standOver(GROUPS.slice(0, 2).map(g => { const at = new THREE.Vector3(...g); return { at, along: new THREE.Vector3(at.z, .15, -at.x).normalize() }; }));

export const lamp = { glare: 1 };   // how much of its glare it has from afar. On the title (js/title.js) less, so that you see its face
const turned = new THREE.Matrix4(), ahead = new THREE.Vector3(), toSun = new THREE.Vector3(), { smoothstep } = THREE.MathUtils;
// Every frame. `visited` is true while you're visiting the Sun, and `found` while you're pointing at it in the whole system. Gives how far the visit has come, 0 to 1
export function updateSun(dt, time, visited, found) {
    corona.quaternion.setFromUnitVectors(ahead.set(0, 0, -1).applyQuaternion(camera.quaternion), toSun.copy(camera.position).negate().normalize()).multiply(camera.quaternion);   // it faces your eye, and near the edge of a wide picture that isn't where the picture faces
    look.clock.value += dt * CALM * (1 + 2.5 * clamp(shared.crush.value));
    look.awake.value = damp(look.awake.value, found && !visited ? 1 : 0, found ? 5 : 2.5, dt); look.visited.value = damp(look.visited.value, visited ? 1 : 0, visited ? 2 : 6, dt); if (look.visited.value < .002) look.visited.value = 0;
    sunMesh.rotation.y += dt * TURN * CALM; sunMesh.updateMatrixWorld(); look.globe.value.setFromMatrix4(turned.extractRotation(sunMesh.matrixWorld));
    // How far its edge is from its middle, in halves of the picture's shorter side. Squeezed or still being born, it is lit as the film wants it
    const size = RADIUS / camera.position.length() / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) / Math.min(1, camera.aspect);
    halo.value = (1 - smoothstep(size, .17, .47)) * (1 - smoothstep(shared.crush.value, 0, .1)) * smoothstep(sunMesh.scale.x, .85, 1);
    look.glare.value = halo.value * lamp.glare;
    updatePlasma(dt, look, sunMesh); return look.visited.value;
}
