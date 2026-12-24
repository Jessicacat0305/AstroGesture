// earth.js — home: dark seas with the Sun on them, cloud that stands above the ground, city lights, storms and the aurora.
//
// By day the clouds swirl away behind your finger, and a hurricane is born where it rests. By night the towns wake under it, and
// a wave of light runs from each to the next.

import * as THREE from 'three';
import { additive } from '../space.js';
import { loadColor, reducedMotion } from '../helpers.js';
import { touching, WAKES } from './kit.js';
import { buildMoon, turnMoon } from './moon.js';

const WAVES = 4, EVERY = 1.25, APART = .32;   // waves of light through the towns: how many at once, and how long (seconds) and how far (radii) between them
const SKY = 1.034;                            // where the air ends, in radii

// A picture that is only one number at each place: a quarter of the memory
const data = url => { const t = loadColor(url, true); t.colorSpace = THREE.NoColorSpace; t.format = THREE.RedFormat; return t; };

// Sunlight that has come through the air: d is how high the Sun stands. Blue is lost first, so it sets red
const SUNLIGHT = 'vec3 sunset(float d){ return exp(-vec3(.10,.27,.66)*.105/(max(d,0.)+.045)); }';

const GROUND = `uniform sampler2D day, lamps, sky, relief; uniform vec4 wave[${WAVES}];
${SUNLIGHT}
// mapAt, for places whose neighbours are known already, so it can be used inside loops and branches
float look(sampler2D m, vec3 p, vec3 dx, vec3 dy){ float k=-.15915494/max(p.x*p.x+p.z*p.z,1e-4), l=.31830989/sqrt(max(1.-p.y*p.y,1e-4));
  return textureGrad(m,uvOf(p),vec2((p.x*dx.z-p.z*dx.x)*k,dx.y*l),vec2((p.x*dy.z-p.z*dy.x)*k,dy.y*l)).r; }
vec3 drift(vec3 p){ float a=time*.0075; return vec3(p.x*cos(a)+p.z*sin(a),p.y,p.z*cos(a)-p.x*sin(a)); }

// What your hand does to the cloud. q: where the cloud now at p came from. t: a direction along the ground, turned the same way.
// Gives how much of it to believe: a swirl never unwinds, the sky as it was comes back through it
float swirl(inout vec3 q, inout vec3 t, inout float warm){ float m=0.;
  for(int i=0;i<${WAKES};i++){ vec2 how=wakeHow[i]; if(how.y<.004) continue; vec3 a=wakeAt[i].xyz, o=q-a; float k=dot(o,o)/(how.x*how.x);
    warm+=how.y*exp(-k/1.4); m=max(m,smoothstep(.03,.22,how.y)*(1.-smoothstep(5.,8.,k)));
    float w=wakeAt[i].w*exp(-k)*(i==0?-1.:1.); if(abs(w)>.003){ float c=cos(w), s=sin(w); q=q*c+cross(a,q)*s+a*dot(a,q)*(1.-c); t=t*c+cross(a,t)*s+a*dot(a,t)*(1.-c); } }
  return m; }

// The hurricane: how thick its cloud is at p. Arms that curl in to a bright wall, and a clear eye
float hurricane(vec3 p, float grown){ vec3 a=wakeAt[0].xyz, o=p-a, e=normalize(vec3(a.z,0.,-a.x)+1e-5), n=cross(a,e); float r=length(o)/(.13+.14*grown), hand=sign(wakeAt[0].w); if(r>1.5) return 0.;
  float turn=atan(dot(o,n),dot(o,e)+1e-6)*hand+log(r+.03)*2.3-time*.32, arms=.5+.5*cos(turn*2.+.9*sin(turn)); vec2 c=vec2(cos(turn),sin(turn));
  float fine=vn(vec3(c*4.5,r*7.))*.6+vn(vec3(c*13.,r*19.+4.))*.4, body=smoothstep(1.12,.38,r+(1.-arms)*.50*smoothstep(.18,.62,r)+(fine-.5)*.62);
  float w=(r-.135)/.055, wall=exp(-w*w);
  return clamp(body*(.62+.38*fine)+wall*.5,0.,1.15)*smoothstep(.055,.105,r+(fine-.5)*.02); }

// Lightning inside the clouds. The sky is cut into cells, and now and then one of them flashes, twice or three times running
float lightning(vec3 p, float more){ ${reducedMotion ? 'return 0.; ' : ''}vec3 g=p*9., i=floor(g), f=g-i-.5; float h=h3(i), t=time*(.55+h*.3)+h*37., n=floor(t), x=(t-n)*1.6, go=step(.87-more*.6,h3(i+n*1.713+.5));
  vec3 o=f-(vec3(h3(i+3.1+n),h3(i+5.7),h3(i+9.3))-.5)*.34; float b=smoothstep(0.,.02,x)*exp(-x*16.)+.8*smoothstep(.17,.19,x)*exp(-max(x-.18,0.)*22.)+.6*smoothstep(.33,.35,x)*exp(-max(x-.34,0.)*9.);
  float d=dot(o,o); return go*b*(exp(-d*34.)+.35*exp(-d*300.))*smoothstep(.25,.16,d); }

vec3 world(vec3 p, vec3 N, vec3 L, vec3 V){
  float d=dot(N,L), mu=max(dot(N,V),0.), px=max(length(dFdx(p)),length(dFdy(p))), dark=1.-smoothstep(-.13,.03,d);
  albedo=mapAt(day,p).rgb; float sea=smoothstep(.30,.55,(albedo.b-albedo.r)/(albedo.b+.01));
  vec3 l=transpose(globe)*L, v=transpose(globe)*V; l-=p*dot(l,p); v-=p*dot(v,p);   // along the ground, towards the Sun and towards you

  // Cloud. It floats, so it slides against the ground as you move round it
  vec3 q=p, t=l; float warm=0., m=0., grown=0.; if(visited>0.){ m=swirl(q,t,warm)*visited; grown=smoothstep(.5,4.4,abs(wakeAt[0].w))*smoothstep(.05,.45,wakeHow[0].y)*visited; }
  vec3 dx=dFdx(p), dy=dFdy(p), ax=drift(dx), ay=drift(dy), bx=drift(dFdx(q)), by=drift(dFdy(q)), over=v*.0035/(mu+.25)*near, c=vec3(0.);
  float reach=min(.0045/(max(d,0.)+.16),.018);
  // c: the cloud here, a little nearer the Sun, and the cloud whose shadow falls on the ground here
  for(int i=0;i<3;i++){ if(i==1&&near<=0.) continue; vec3 o=i==2?vec3(0.):over; float k=i==0?0.:i==1?reach*.55:reach, a=0., b=0.;
    if(m<1.) a=look(sky,drift(p+o+l*k),ax,ay);
    if(m>0.){ b=look(sky,drift(q+o+t*k),bx,by); if(grown>0.){ vec3 e=p+l*k, f=e-wakeAt[0].xyz; b=max(b*(1.-.55*grown*exp(-dot(f,f)*18.)),hurricane(e,grown)*smoothstep(0.,.75,grown)); } }
    c[i]=mix(a,b,m); }
  float fine=smoothstep(.0022,.0010,px)*near; if(fine>0.){ vec3 w=drift(q)*210.; float a=vn(w+3.*vn(w*.31)), b=vn(w*2.3+a*2.); c.xy+=((a-.5)*.34+(b-.5)*.22)*fine*c.x*(1.3-c.x); }
  c=clamp(c,0.,1.15); if(near<=0.) c.y=c.x;
  // From far away each dot of the picture holds sea and cloud together, which makes grey. So there the cloud draws in, and the sea is bluer
  float far=smoothstep(.007,.035,px); c=mix(c,smoothstep(.34,.86,c),far); albedo*=mix(vec3(1.),vec3(.4,2.4,5.2),far*sea);
  float cloud=1.-exp(-c.x*c.x*3.9-c.x*.35), shade=1.-exp(-c.z*c.z*2.6-c.z*.7);

  // By day
  float ground=look(relief,p,dx,dy), rise=fwidth(ground); vec3 n=N; if(near>0.&&sea<.99&&d>-.1){ vec3 e=normalize(vec3(p.z,0.,-p.x)+1e-6), u=cross(p,e); float w=max(.0016,px);
    n=normalize(N-globe*(e*(look(relief,p+e*w,dx,dy)-ground)+u*(look(relief,p+u*w,dx,dy)-ground))/w*.020*near*(1.-sea)); }
  float sunUp=smoothstep(-.02,.10,d), light=max(mix(dot(n,L),d,.25),0.)*sunUp; vec3 sun=sunset(d);
  vec3 g=albedo*sun*light*mix(2.3,1.25,sea)*(1.-.74*shade);
  if(d>-.05&&sea>0.){ vec3 H=normalize(L+V+1e-5); float nh=clamp(dot(N,H),0.,1.), away=1.-clamp(dot(V,H),0.,1.), calm=vn(p*7.+3.)*.6+vn(p*23.)*.4, edge=away*away*away*away;
    float path=mix(.15*pow(nh,44.),1.05*pow(nh,300.),smoothstep(.35,.7,calm))+.022*pow(nh,14.)+.17*pow(nh,90.), glit=1.; float k=smoothstep(.0034,.0016,px)*near; if(k>0.) { float s=vn(p*190.+time*vec3(.8,.6,-.7)); glit=mix(1.,.72+1.15*s*s,k); }
    g+=sun*vec3(1.,.86,.62)*path*glit*sea*(1.+edge*3.)*(1.-.85*shade)*sunUp*1.5; }
  // The cloud's own light: bright towards the Sun, grey away from it, and the last to lose the Sun at evening
  float high=d+.035, late=(d+.010)/.050, slope=(c.x-c.y)*mix(1.5,3.8,smoothstep(.6,.05,d)), lit=smoothstep(-.03,.16,high)*(.16+.84*pow(max(high,1e-4),.72))*clamp(.86+slope,.24,1.5);
  vec3 white=sunset(high)*lit*(.78+.78*c.x)+vec3(.50,.18,.055)*exp(-late*late)*(.3+c.x)*clamp(.8+slope*.8,.2,1.6)*.55;
  vec3 col=mix(g,white,cloud*.96);

  // The air: a blue film, thicker towards the edge
  float path=1./(mu+.13), glow=smoothstep(-.10,.22,d); vec3 thin=1.-exp(-vec3(.045,.120,.31)*.088*path);
  col=col*(1.-thin*.75)+thin*glow*sunset(d+.05)*vec3(.62,.86,1.12)*(1.+.5*awake);

  // By night
  if(dark>0.){ float lamp=look(lamps,p,dx,dy), one=lamp*lamp, soft=1.-cloud*.86; vec3 gold=mix(vec3(1.,.50,.14),vec3(1.,.80,.50),smoothstep(.25,.95,lamp));
    vec3 lit=gold*one*3.4*soft;
    if(visited>0.){ float shore=smoothstep(1.6,.4,abs(ground-.493)/max(rise,.004))*(1.-smoothstep(.02,.07,rise)*.6), run=under(p,.15)*.9, far=0.;
      float town=(vn(p*16.)-.5)*.13; for(int i=0;i<${WAVES};i++){ float x=wave[i].w*.52-acos(clamp(dot(p,wave[i].xyz),-1.,1.))-town; if(wave[i].w>=0.) far=max(far,smoothstep(0.,.03,x)*exp(-max(x,0.)*5.5)*exp(-wave[i].w*.75)); }
      run=max(run,(1.-exp(-warm*.5))*.8*visited); float wake=max(run,far); lit+=gold*(pow(max(lamp,1e-4),.9)*4.2*wake+vec3(1.,.72,.42)*shore*wake*.55)*soft; }
    col+=lit*dark;
    col+=cloud*vec3(.0045,.0060,.0105)*dark+albedo*vec3(.05,.07,.12)*dark;
    float gather=grown*exp(-dot(p-wakeAt[0].xyz,p-wakeAt[0].xyz)*28.); if(near>0.) col+=vec3(.70,.82,1.25)*lightning(p,gather)*c.x*(.35+c.x)*2.6*dark*near; }
  albedo=mix(albedo,vec3(mix(.55,.09,dark)),cloud);   // your hand's light falls on the cloud too, but by night only just, or it would drown the towns
  return col; }`;

// The air past the edge of the world, seen against the dark: white where it is thickest, then blue, then deeper blue. The Sun
// reaches it through ever more air as it sets, so there it is red below and blue above. High over the night, oxygen glows green
const AIR = `uniform float size, awake, molten, near; uniform vec3 center; varying vec3 vWP;
void main(){ vec3 o=cameraPosition-center, d=normalize(vWP-cameraPosition), q=o-d*dot(o,d); float r=max(length(q)/max(size,1e-4),1e-4), h=max(r-1.,0.), thick=exp(-h/.0042);
  vec3 up=q/max(length(q),1e-4), L=normalize(-(center+q)); float s=dot(up,L), dip=max(-s,0.), shadow=smoothstep(-.006,.010,h-dip*dip*.5+.004*step(0.,s)+s*.06);
  vec3 left=exp(-vec3(.10,.27,.66)*(.12+5.2*exp(-max(s+.02,0.)*22.))*exp(-h/.0062));
  vec3 c=(1.-exp(-vec3(.22,.50,1.15)*2.6*thick))*left*shadow*smoothstep(-.24,.04,s)*(1.+.35*pow(max(dot(-L,-d),0.),5.));
  float w=(h-.0165)/.0011; c+=vec3(.10,.34,.13)*.13*exp(-w*w)*(1.-smoothstep(-.25,.10,s))*near;
  gl_FragColor=vec4(c*(1.+.5*awake)*(1.-molten)*smoothstep(${SKY.toFixed(3)},${(SKY - .008).toFixed(3)},r),1.); }`;

// The aurora: curtains of light standing in an oval round each pole, on the night side. x: how far round, y: how high, z: which curtain
const CURTAINS = 3, AROUND = 420;
// Its folds are often seen exactly edge on, where slopes taken from the screen are no use. So which way it faces (vFace) and how fine its rays look (vFine) are worked out here
const AURORA_V = `uniform float time, size; uniform vec3 center; varying vec3 vWP, vAt, vFace; varying float vNight, vFine;
float t, k, pole; vec3 mid, e, n;
vec3 stands(float a){ float off=.36+k*.032+.020*sin(a*3.+t*1.7+k*2.+pole)+.013*sin(a*8.-t*2.9+k*4.)+.006*sin(a*21.+t*5.+k)+.0030*sin(a*47.-t*8.+k*3.); return mid*cos(off)+(e*cos(a)+n*sin(a))*sin(off); }
void main(){ vAt=position; float a=position.x*6.2831853, up=1.012+position.y*.052; pole=position.z<3.?1.:-1.; k=mod(position.z,3.); t=time*.10;
  vec3 L=normalize(-center), axis=normalize(mat3(modelMatrix)*vec3(0.,pole,0.)); mid=normalize(axis-.16*(L-axis*dot(L,axis))); e=normalize(cross(mid,vec3(.31,.2,.93))); n=cross(mid,e);
  vec3 here=stands(a), next=stands(a+.004); vFace=normalize(cross(next-here,here)); vNight=smoothstep(.02,-.20,dot(here,L)); vWP=center+here*size*up; gl_Position=projectionMatrix*viewMatrix*vec4(vWP,1.);
  vec4 q=projectionMatrix*viewMatrix*vec4(center+next*size*up,1.); vFine=smoothstep(.5,.1,.41/max(length(q.xy/max(q.w,1e-3)-gl_Position.xy/max(gl_Position.w,1e-3))*750.,1e-3)); }`;
const AURORA_F = `uniform float time, near, molten; varying vec3 vWP, vAt, vFace; varying float vNight, vFine;
float r1(float x){ return fract(sin(x*127.1)*43758.5453); } float wavy(float x, float n){ float i=floor(x), f=fract(x); f=f*f*(3.-2.*f); return mix(r1(mod(i,n)),r1(mod(i+1.,n)),f); }
void main(){ float x=clamp(vAt.x,0.,1.), y=clamp(vAt.y,0.,1.), k=floor(vAt.z+.5)*17.3, t=time; vec3 V=normalize(cameraPosition-vWP);   // on a triangle thinner than a pixel these can come in far out of range, and exp() of that is infinite
  float rays=mix(.5,wavy(x*640.+t*.9+k,640.)*.6+wavy(x*233.-t*.5+k,233.)*.4,clamp(vFine,0.,1.));
  float patch_=smoothstep(.30,.72,wavy(x*13.+t*.05+k,13.)*.65+wavy(x*37.-t*.13+k,37.)*.35), tall=.35+.65*rays;
  float up=smoothstep(0.,.05,y)*exp(-y*4.4/tall)*smoothstep(1.,.6,y); vec3 c=mix(vec3(.10,1.,.36),vec3(.62,.10,.72),smoothstep(.12,.62,y))+vec3(.55,.05,.35)*exp(-y*30.);
  float edge=min(1./max(abs(dot(vFace,V)),.18),4.); gl_FragColor=vec4(clamp(c*up*(.25+1.1*rays*rays)*patch_*edge*clamp(vNight,0.,1.)*.42*(1.-molten)*mix(.4,1.,near),0.,8.),1.); }`;
function curtains() {
    const at = [], index = [];
    for (let c = 0; c < CURTAINS * 2; c++) for (let i = 0; i <= AROUND; i++) for (const y of [0, .3, 1]) {
        if (i < AROUND && y < 1) { const o = at.length / 3; index.push(o, o + 3, o + 1, o + 1, o + 3, o + 4); }
        at.push(i / AROUND, y, c);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3)); g.setIndex(index); return g;
}

const PASS = 'varying vec3 vWP; void main(){ vec4 w=modelMatrix*vec4(position,1.); vWP=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }';

export default {
    // map, night and clouds are the film's (js/finale/supernova.js, inside.js). The other four are what you see here
    uniforms: { map: { value: loadColor('./textures/earth.webp', true, true) }, night: { value: loadColor('./textures/earth_night.webp', true, true) }, clouds: { value: loadColor('./textures/earth_clouds.webp', true, true) },
        day: { value: loadColor('./textures/earth_day.webp', true) }, lamps: { value: data('./textures/earth_lights.webp') }, sky: { value: data('./textures/earth_sky.webp') }, relief: { value: data('./textures/earth_relief.webp') } },
    fragment: GROUND,
    build(w) {
        w.waves = Array.from({ length: WAVES }, () => new THREE.Vector4(0, 0, 1, -1)); w.uniforms.wave = { value: w.waves }; w.nextWave = 0; w.waveIn = 0;
        const { size } = w.data, add = (geometry, vertexShader, fragmentShader, side) => {
            const m = new THREE.Mesh(geometry, new THREE.ShaderMaterial({ ...additive, side, uniforms: w.uniforms, vertexShader, fragmentShader }));
            m.frustumCulled = false; m.onBeforeRender = w.mesh.onBeforeRender; w.tilt.add(m); return m;
        };
        add(new THREE.SphereGeometry(size * SKY, 128, 96), PASS, AIR, THREE.BackSide); add(curtains(), AURORA_V, AURORA_F, THREE.DoubleSide);
        buildMoon(w);
    },
    update(w, dt) {
        turnMoon(w, dt);
        // Each touch sends a wave of light out through the towns, then another every so often while you stay, and one whenever you've gone some way
        const { touch, finger } = touching; for (const v of w.waves) if (v.w >= 0 && (v.w += dt) > 7) v.w = -1;
        if (w.visited < .5 || touch.value < .08) { w.waveIn = 0; return; }
        const last = w.waves[(w.nextWave + WAVES - 1) % WAVES]; w.waveIn -= dt;
        if (w.waveIn > 0 && (w.waveIn > EVERY - .3 || last.w < 0 || finger.value.distanceTo(last) < APART)) return;
        w.waves[w.nextWave].set(...finger.value, 0); w.nextWave = (w.nextWave + 1) % WAVES; w.waveIn = reducedMotion ? EVERY * 2 : EVERY;
    },
};
