// coast.js — what everything on Earth's coast has to agree about: the line of the shore and how the waves come in to it, the light and the air, and the evening that falls while you hold still.
import * as THREE from 'three';
import { clamp, damp, mix } from '../helpers.js';
import { sky as stars } from '../bodies.js';
import { SKY_LOOK, skyDirection } from '../sky.js';
import { brush, picture } from './bake.js';
import { direction, NOISE, rad, smooth } from './detail.js';
import { buildSky } from './sky.js';

// --- The shore ---
export const PERIOD = 8;   // seconds from one wave to the next
// The beach across: how high it lies so many metres inland of where still water ends. It is nearly flat where the waves run up, and behind that the wind has heaped up a dune
const profile = s => .07 * s + 3 * smooth(4, 12, s);
export const coastX = z => 9.53 + .135 * z + Math.sin(z * .023) * 11 + Math.sin(z * .008) * 14;
export const inland = (x, z) => (coastX(z) - x) / Math.sqrt(1 + (.135 + .253 * Math.cos(z * .023) + .112 * Math.cos(z * .008)) ** 2);
export const SEA = -profile(inland(0, 0));   // how far below your feet the sea is

// Waves roll in, each a little different, rise where it gets shallow, break, and run up the sand. Everything asks these few lines where they are
export const SHORE = `
uniform float clock;
const float PERIOD=${PERIOD.toFixed(1)}, SEA=${SEA.toFixed(4)};
float coastX(float z){ return 9.53+.135*z+sin(z*.023)*11.+sin(z*.008)*14.; }
float bend(float z){ return .135+.253*cos(z*.023)+.112*cos(z*.008); }
float inland(vec2 p){ float k=bend(p.y); return (coastX(p.y)-p.x)*inversesqrt(1.+k*k); }
float profile(float s){ return s>0.?.07*s+3.*smoothstep(4.,12.,s):max(.07*s-.012*s*s,-400.); }
// How many waves have got to the waterline here. A wave never gets to all of the beach at once
float beat(float z){ return clock/PERIOD+.9*noise2(vec2(z*.037,3.7))+.08*noise2(vec2(z*.31,9.)); }
// How far up the sand wave n runs, and how far it has got when it has had so much of its time: quickly up, slowly back
float reachOf(float n,float z){ float big=hash21(vec2(n,17.)); return (2.1+4.6*big*big)*(.70+.42*noise2(vec2(z*.23,n*3.7))+.16*noise2(vec2(z*1.1,n*2.3))); }
float surge(float u){ return sin(3.14159*pow(max(u,1e-4),.6)); }
// For how many seconds the water has been gone from a place s metres inland: 0 while it is there
float since(float s,float z){ if(s<=0.) return 0.; float b=beat(z), n=floor(b), u=b-n, best=90.;
  for(int i=0;i<3;i++){ float q=s/reachOf(n-float(i),z); if(q<1.){ float a=asin(q)/3.14159, left=pow(1.-a,1.6667); if(i==0&&u<pow(a,1.6667)) continue; best=min(best,max(0.,(u+float(i)-left)*PERIOD)+50.*smoothstep(.84,1.,q)); } }   // it only just got to the last of it
  return best; }
// A wave d metres out. How high, where in the wave that is (0 at its crest, less in front of it), how far it has broken, and how big a wave it is
vec4 surf(float d,float z){ float b=beat(z)+.3*(sqrt(.833*max(d,0.)+2.45)-1.5652), n=floor(b+.5), x=b-n, big=hash21(vec2(n,17.)), at=4.5+5.5*noise2(vec2(z*.05,n*1.7));
  float steep=1.-smoothstep(at,at+22.,d), tall=mix(1.,.28,smoothstep(at+1.,48.,d))*mix(.28,1.,smoothstep(0.,at,d))*(.72+.5*noise2(vec2(z*.11,n*5.1)));
  float h=x<0.?exp(-x*x/pow(mix(.15,.022,steep),2.)):exp(-pow(x/mix(.20,.085,steep),1.5));
  return vec4((.30+.34*big)*tall*h*(1.-smoothstep(90.,170.,d)),x,1.-smoothstep(at-1.,at+1.6,d),big); }
`;

// --- Pictures of spray, mist and ripples ---
// They repeat without a seam. TEXTURES.foam: r mist, g the same in heaps, b a net of bubbles as it is left on the water, a fine bubbles. TEXTURES.chop: how the water leans (r, g), and how high it is
const TILE = `${NOISE} uniform float dots;
float loose(vec2 x,float n){ vec2 p=x*n,i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(hash21(mod(i,n)),hash21(mod(i+vec2(1,0),n)),f.x),mix(hash21(mod(i+vec2(0,1),n)),hash21(mod(i+1.,n)),f.x),f.y); }
float mist(vec2 x,float n){ float s=0., a=.5; for(int i=0;i<6;i++){ s+=a*loose(x+float(i)*.137,n); n*=2.; a*=.5; } return s/.984; }
float net(vec2 x,float n){ vec2 p=x*n, i=floor(p), f=fract(p); float a=9., b=9.; for(int j=-1;j<=1;j++) for(int k=-1;k<=1;k++){ vec2 c=vec2(k,j), h=mod(i+c,n); float d=length(c+.15+.7*vec2(hash21(h+.3),hash21(h+7.7))-f); if(d<a){ b=a; a=d; } else b=min(b,d); } return b-a; }
`;
const FOAM = `${TILE} void main(){ vec2 x=gl_FragCoord.xy/dots, w=vec2(mist(x+.2,5.),mist(x+.7,5.))-.5, y=x+w*.10; float wide=net(y,11.), small=net(y+.3,25.);
  gl_FragColor=vec4(mist(x,4.),mist(x+w*.16,7.),max((1.-smoothstep(0.,.30,wide))*.95,(1.-smoothstep(0.,.34,small))*.66)*(.6+.7*loose(x+w*.2,40.)),1.-smoothstep(.05,.7,net(x,90.))*.7); }`;
const CHOP = `${TILE} float h(vec2 x){ vec2 w=vec2(mist(x,3.),mist(x+.5,3.))-.5; x+=w*.14; float s=0., a=1., n=7.; for(int i=0;i<5;i++){ float v=loose(x*vec2(1.)+float(i)*.31,n); s+=a*(1.-abs(2.*v-1.)*.8-.2*v); n=floor(n*1.9); a*=.52; } return s; }
  void main(){ vec2 x=gl_FragCoord.xy/dots, e=vec2(1./dots,0.); gl_FragColor=vec4(h(x+e)-h(x-e),h(x+e.yx)-h(x-e.yx),h(x)*.5,1.); }`;
export function paintTiles() {
    const fine = { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, anisotropy: 8, wrapT: THREE.RepeatWrapping }, foam = picture(1024, 1024, { ...fine, type: THREE.UnsignedByteType, anisotropy: 4 }), chop = picture(512, 512, fine);
    return { foam, chop, jobs: [[brush(FOAM, { dots: { value: 1024 } }), foam, 12], [brush(CHOP, { dots: { value: 512 } }), chop, 4]] };
}

// --- The sky of one evening ---
// It is a real one: the first days of November on a beach 28° north, as on the Canary Islands. So the Sun, the young Moon two days old and the middle of the Milky Way set where and when they should, one after the other
const sunAt = 222, moonAt = sunAt + 24, turned = 26, aside = -.08;
const ecliptic = degrees => { const l = rad(degrees), e = rad(23.44); return skyDirection(THREE.MathUtils.radToDeg(Math.atan2(Math.cos(e) * Math.sin(l), Math.cos(l))), THREE.MathUtils.radToDeg(Math.asin(Math.sin(e) * Math.sin(l)))); };
const axes = (a, b) => { const z = new THREE.Vector3().crossVectors(a, b).normalize(); return new THREE.Matrix4().makeBasis(a, new THREE.Vector3().crossVectors(z, a), z); };
const night = new THREE.Quaternion().setFromRotationMatrix(axes(direction(.67 + aside, rad(-13)), direction(-.05 + aside, rad(20))).multiply(axes(ecliptic(sunAt), skyDirection(266.4, -29)).transpose()));
const pole = skyDirection(0, 90).applyQuaternion(night), SUN = ecliptic(sunAt), MOON = ecliptic(moonAt), turn = new THREE.Quaternion(), toSky = new THREE.Quaternion();
// Where everything is when so much of the evening has passed, 0 to 1
function turnSky(dusk) { return toSky.copy(night).premultiply(turn.setFromAxisAngle(pole, rad((1 - dusk) * turned))); }
export const daySun = SUN.clone().applyQuaternion(turnSky(0));
export const MOON_SIZE = rad(.257);

// --- Light and air ---
// SUNLIGHT, heaven, shaded and haze are what ground.js and stones.js ask for
export const AIR = `
#define SUNLIGHT daylight
const vec3 HAND=vec3(2.5,1.15,.36);
uniform vec3 daylight, skyHigh, skyLow, seaGlow;
float airMass(float h){ return 1./(h+.105*exp(-h*10.)+.008); }
// The air that way, without its clouds: day, the colours after the Sun has gone, and night, each as strong as the height of the Sun makes it
vec3 air(vec3 ray){ float h=max(ray.y,0.), up=max(sun.y,.045), mu=dot(ray,sun), m=airMass(h), flat_=dot(ray.xz,sun.xz)/max(length(ray.xz)*length(sun.xz),1e-4), side=max(0.,.5+.5*flat_), day=smoothstep(-.11,.12,sun.y);
  vec3 blue=(1.-exp(-vec3(.047,.108,.246)*m))*vec3(.15,.56,.93)*.75*(1.+mu*mu), red=exp(-vec3(.047,.108,.246)*airMass(up)*.79);
  float warm=pow(max(mu,0.),12.)*exp(-h*4.2), dust=(1.-exp(-.036*m))*.33/pow(1.68-1.64*mu,1.5); dust/=1.+1.7*dust;
  vec3 col=(blue*.62*(1.-warm*.92)+dust*red*vec3(.95,.80,.47)+vec3(.40,.185,.05)*warm*(.5+.5*exp(-h*17.))+vec3(.009,.022,.056)*(1.-warm*.6))*day*day;
  float gone=1.-smoothstep(-.23,.02,sun.y), dusk_=(1.-smoothstep(-.02,.13,sun.y))*mix(1.,.085,gone), low=1.+1.9*gone;
  col+=dusk_*(vec3(1.10,.34,.055)*exp(-h*11.*low)*pow(side,4.)+vec3(.72,.38,.14)*exp(-h*4.6*low)*pow(side,3.)+vec3(.16,.085,.11)*exp(-pow((h-.30/low)/.20,2.))*(.25+.75*side)+vec3(.035,.135,.28)*exp(-h*1.1)+vec3(.20,.085,.13)*exp(-pow((h-.15)/.085,2.))*(1.-side));
  return col+vec3(.0020,.0062,.0140)+vec3(.0050,.0090,.0130)*exp(-h*6.); }
vec3 heaven(vec3 n){ return mix(skyLow,skyHigh,.5+.5*n.y)+skyLow*1.3*max(0.,dot(n,normalize(vec3(sun.x,.25,sun.z)))); }
float shaded(vec3 p){ return 1.; }
// Most of it hangs low over the water: 900 m up there is a third as much
vec3 distance_(vec3 ray){ return air(vec3(ray.x,max(ray.y,.014),ray.z))*.86; }
vec3 haze(vec3 col,vec3 ray,float far){ float k=ray.y*far/900., way=far*exp(-max(cameraPosition.y,0.)/900.)*(abs(k)<.001?1.:(1.-exp(-k))/k); return mix(col,distance_(ray),1.-exp(-way*.00062)); }
`;

// Banks of cloud far out over the sea and long feathers high up. They take the colours of the evening one after the other, and then stand black against what is left of it
export const CLOUDS = `
uniform sampler2D foam; uniform vec3 cloudLit, cloudDark;
#ifndef CLOUD
#define CLOUD(p) texture2D(foam,p)
#endif
vec4 clouds(vec3 ray){ if(ray.y<.012) return vec4(0.); vec2 q=ray.xz/(ray.y+.085), to=normalize(sun.xz), drift=vec2(clock*.0011,clock*.0004); float mu=max(dot(ray,sun),0.);
  vec2 f=vec2(dot(q,vec2(.86,.51)),dot(q,vec2(-.51,.86)))*vec2(.060,.018)+drift; vec2 warp=(CLOUD(f*.7+.3).rg-.5)*.10;
  float high=CLOUD(f+warp).r*.62+CLOUD(f*vec2(2.3,4.1)+warp*1.7).g*.38, feather=smoothstep(.49,.74,high)*smoothstep(.10,.30,ray.y)*(1.-smoothstep(.62,.95,ray.y)*.7);
  vec2 b=q*.031+drift*1.6+vec2(.37,.12); float heap=CLOUD(b).g*.70+CLOUD(b*3.7).r*.30, next=CLOUD(b+to*.010).g*.70+CLOUD(b*3.7+to*.03).r*.30;
  float bank=smoothstep(.505,.66,heap)*smoothstep(.014,.05,ray.y)*(1.-smoothstep(.17,.30,ray.y)), lit=clamp(.45+(heap-next)*7.,0.,1.);
  vec3 col=mix(cloudDark,cloudLit,lit*(.55+.45*mu))+cloudLit*pow(mu,60.)*(1.-bank)*.3; float a=1.-(1.-bank*.90)*(1.-feather*.42); return vec4(mix(mix(cloudDark,cloudLit,.72),col,bank/max(bank+feather*.5,.01)),a); }
`;
const SKY = `uniform sampler2D milky; uniform mat3 toMap; uniform float stars, near, night;   // near: how close you have come to the Moon. Then it gets darker round it
${SKY_LOOK}
vec3 worldSky(vec3 ray,float angle){ vec3 col=mix(distance_(ray),air(ray),smoothstep(-.012,.0,ray.y)); vec4 cloud=clouds(ray);
  // The Milky Way, from the app's own map. Close to the horizon the air swallows it
  if(stars>.01&&ray.y>0.){ vec3 m=toMap*ray; vec2 uv=vec2(1.-atan(m.z,-m.x)/6.2831853,.5+asin(clamp(m.y,-1.,1.))/3.14159265), dx=dFdx(uv), dy=dFdy(uv); dx.x-=floor(dx.x+.5); dy.x-=floor(dy.x+.5);
    col+=skyAt(textureGrad(milky,uv,dx,dy).rgb,textureGrad(milky,uv,dx*4.6,dy*4.6).rgb,m,length(fwidth(m))*.75)*stars*.20*exp(-.06/(ray.y+.03)); }
  return mix(col,cloud.rgb,cloud.a*smoothstep(.0,.05,ray.y))*mix(1.,.42,near*night); }`;

// The same for the ears: how far the wave has got that breaks nearest to you, from 0, far out, to 1, when it has run back, and how big it is
const hash = (x, y) => { const f = v => v - Math.floor(v), a = f(x * .1031), b = f(y * .1031), d = a * (b + 33.33) + b * (a + 33.33) + a * (a + 33.33); return f((a + b + 2 * d) * (a + d)); };
const FIRST = .56 + .9 * mix(hash(0, 3), hash(0, 4), smooth(0, 1, .7)) + .08 * hash(0, 9);   // it breaks half a turn before it gets to your feet
export function breaker(clock, out) { const b = clock / PERIOD + FIRST, n = Math.floor(b); out.wave = b - n; out.big = hash(n, 17); }

// --- The evening ---
// Hold still and the Sun sets. What the light is like by the height of the Sun (as its sine): the sunlight, the sky from above and from below, and clouds lit and in shade
const LIGHTS = [
    [.16, [4.5, 3.25, 1.95], [.40, .50, .74], [.27, .22, .17], [1.15, .88, .62], [.30, .33, .44]],
    [.075, [3.7, 1.75, .56], [.33, .36, .56], [.28, .17, .12], [1.35, .68, .32], [.27, .24, .34]],
    [.012, [1.15, .28, .045], [.22, .20, .34], [.24, .12, .09], [1.50, .42, .15], [.20, .14, .22]],
    [-.045, [0, 0, 0], [.115, .115, .22], [.12, .058, .058], [.62, .17, .10], [.070, .066, .115]],
    [-.13, [0, 0, 0], [.034, .052, .105], [.024, .024, .034], [.085, .040, .040], [.016, .022, .042]],
    [-.225, [0, 0, 0], [.018, .033, .062], [.009, .013, .021], [.020, .018, .026], [.0045, .0065, .0135]],
];
const FALLS = 3.1, LINGERS = 2.6, DAWNS = 6;   // seconds: how long the Sun takes to set, how long the night stays when you let go, and how long the day takes to come back

export function makeEvening(world) {
    const { site, time } = world, sun = site.sun, tiles = paintTiles(), v = () => ({ value: new THREE.Vector3() }), [milkyWay, points] = stars.children;
    const looks = { clock: { value: 0 }, daylight: v(), skyHigh: v(), skyLow: v(), cloudLit: v(), cloudDark: v(), seaGlow: v(), night: { value: 0 }, near: { value: 0 }, foam: { value: tiles.foam.texture }, chop: { value: tiles.chop.texture } };
    const more = { ...looks, milky: { value: milkyWay.material.map }, toMap: { value: new THREE.Matrix3() }, stars: { value: 0 } };
    const sky = buildSky(world, `uniform float clock; ${AIR}${CLOUDS}${SKY}`.replace(/\bsun\b/g, 'sunDir'), more);
    // The stars of the catalog are the same ones as in space: only the evening and the air near the horizon dim them
    const far = new THREE.Mesh(points.geometry, points.material.clone()); far.frustumCulled = false; far.material.uniforms.pixel = points.material.uniforms.pixel; far.material.uniforms.stars = more.stars;
    far.material.vertexShader = far.material.vertexShader.replace('void main() {', 'varying float vHigh; void main() { vHigh = (mat3(modelMatrix) * centre).y / 13000.;');
    far.material.fragmentShader = far.material.fragmentShader.replace('void main() {', 'uniform float stars; varying float vHigh; void main() {').replace('vec4(vColor *', 'vec4(vColor * stars * 3.8 * exp(-.05 / max(vHigh, .004)) *'); sky.add(far);
    const moon = { direction: new THREE.Vector3(), wide: .78 }, map = new THREE.Matrix4(), light = [looks.daylight, looks.skyHigh, looks.skyLow, looks.cloudLit, looks.cloudDark].map(u => u.value);
    let dusk = 0, speed = 0, late = 0;

    function show() {
        turnSky(dusk); sun.copy(SUN).applyQuaternion(toSky); moon.direction.copy(MOON).applyQuaternion(toSky); far.quaternion.copy(toSky);
        more.toMap.value.setFromMatrix4(map.makeRotationFromQuaternion(turn.copy(toSky).multiply(milkyWay.quaternion).invert()));
        let k = 0; while (k < LIGHTS.length - 2 && sun.y < LIGHTS[k + 1][0]) k++;
        const a = LIGHTS[k], b = LIGHTS[k + 1], t = clamp((a[0] - sun.y) / (a[0] - b[0])); light.forEach((c, i) => c.set(...[0, 1, 2].map(n => mix(a[i + 1][n], b[i + 1][n], t))));
        looks.night.value = smooth(-.05, -.20, sun.y); more.stars.value = smooth(-.06, -.215, sun.y);
    }
    show();
    return {
        sky, moon, toSky, looks, tiles, get dusk() { return dusk; },
        // keep: it stays night though your finger moves, because it is stirring up the light in the water
        update(dt, { touching, still }, keep) {
            looks.clock.value = time.value;
            if (touching && still > .3) late = LINGERS + FALLS * .2; else if (keep && dusk > .5) late = Math.max(late, LINGERS); else late -= dt;
            const falling = touching && still > .3; speed = damp(speed, falling ? 1 / FALLS : late > 0 && dusk > .35 ? 0 : -1 / DAWNS, falling ? 5 : 2, dt);
            const was = dusk; dusk = clamp(dusk + speed * dt); if (dusk === 0 || dusk === 1) speed *= dusk === was ? 0 : 1; if (dusk !== was) show();
        },
    };
}
