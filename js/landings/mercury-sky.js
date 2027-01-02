// What hangs over Mercury: no air at all, so the stars and the Milky Way are out at noon. The Sun stands among them with its corona round it, which on Earth only shows in an eclipse.
// Hold still on it, or on Earth, and you see more (js/landings/lens.js)
import * as THREE from 'three';
import { sky as night } from '../bodies.js';
import { SKY_LOOK, skyDirection } from '../sky.js';
import { brush, mixPaint, paint, picture } from './bake.js';
import { direction, NOISE } from './detail.js';
import { buildSky } from './sky.js';

const REACH = 26;   // how far out the corona is painted, in radii of the Sun

// The corona, unrolled: across it once round the Sun, and up it how far out, each step longer than the last. Red: how bright. Green: the loops of gas that stand on its edge
const CORONA = `precision highp sampler2D; ${NOISE} uniform vec2 size; const float TAU=6.28318531;
float ring(float a,float n,float y){ float x=a*n, i=floor(x), f=fract(x); f=f*f*(3.-2.*f); vec2 s=vec2(mod(i,n),mod(i+1.,n)), v=vec2(floor(y),fract(y)); v.y=v.y*v.y*(3.-2.*v.y); return mix(mix(hash21(vec2(s.x,v.x)),hash21(vec2(s.y,v.x)),f),mix(hash21(vec2(s.x,v.x+1.)),hash21(vec2(s.y,v.x+1.)),f),v.y); }
float turn(float a,float b){ return abs(fract(a-b+.5)-.5); }
void main(){ vec2 uv=gl_FragCoord.xy/size; float a=uv.x, l=uv.y*${Math.log(REACH).toFixed(4)}, r=exp(l);
  float pole=pow(abs(sin(a*TAU+.35)),2.5), b=a+(ring(a,7.,l*.9)-.5)*.018*l+(ring(a,19.,l*1.6+4.)-.5)*.008*l;
  float hair=ring(b,90.,l*.7)*.34+ring(b,210.,l*1.1+3.)*.30+ring(b,470.,l*1.5+7.)*.22+ring(b,1000.,l*2.+11.)*.14; hair=smoothstep(.30,.78,hair);
  // The great streamers: a wide foot, drawn together to a point, and a thin stalk on from there as far as you can see
  float arms=0.; vec3 S[9]; S[0]=vec3(.015,.060,1.5); S[1]=vec3(.093,.036,.8); S[2]=vec3(.455,.066,1.7); S[3]=vec3(.545,.034,1.0); S[4]=vec3(.900,.042,1.1); S[5]=vec3(.390,.026,.6); S[6]=vec3(.632,.030,.55); S[7]=vec3(.165,.022,.5); S[8]=vec3(.835,.020,.45);
  for(int i=0;i<9;i++){ float d=turn(b,S[i].x), w=S[i].y*(.16+.84*exp(-(r-1.)*.62)); arms+=S[i].z*exp(-d*d/(w*w))*(exp(-(r-1.)*.34)+.10*exp(-(r-1.)*.10)); }
  float plume=pole*smoothstep(.35,.8,ring(a,64.,l*.35+2.)*.7+ring(a,150.,l*.5)*.3)*exp(-(r-1.)*.62);
  float light=exp(-(r-1.)*3.2)*.9+(.10+.72*arms+.40*plume)*pow(r,-1.5)*(.16+1.15*hair)+.006*pow(r,-.8); light*=1.-smoothstep(.72,1.,uv.y);
  float red=0.; for(int i=0;i<7;i++){ float k=float(i), c=fract(.061+k*.381966), h=.035+.085*hash21(vec2(k,3.)), w=.007+.015*hash21(vec2(k,9.)), x=(a-c)+(ring(a,300.,r*30.)-.5)*.003, arch=length(vec2(x/w,(r-1.)/h)); red+=(smoothstep(.34,.0,abs(arch-.82))+.5*smoothstep(1.,.3,arch)*ring(a,900.,r*70.))*step(1.,r+.02); }
  red+=.55*smoothstep(1.012,1.,r-.012*ring(a,500.,1.)); gl_FragColor=vec4(light,red,0.,1.); }`;

const SKY = `uniform sampler2D milky; uniform mat3 celestial; uniform vec3 near; ${SKY_LOOK}
vec3 worldSky(vec3 ray,float angle){ vec3 d=celestial*ray; float pixel=length(fwidth(ray))*.75; vec2 uv=vec2(1.-atan(d.z,-d.x)/6.28318531,asin(clamp(d.y,-1.,1.))/3.14159265+.5);
  float lod=log2(max(1.,pixel*float(textureSize(milky,0).x)/6.2831853)); return skyAt(textureLod(milky,uv,lod).rgb*.13,textureLod(milky,uv,lod+2.2).rgb*.13,d,max(pixel,2e-5))*(1.-.96*near.x)*(1.-.6*near.y); }`;

const LIGHTS = `uniform sampler2D corona; uniform vec3 home, venus;
float spot(vec2 q,vec2 at,float size){ vec2 d=(q-at)*vec2(1.,1.2); float r=length(d)/size+.22*(noise2(q*190.)-.5); return 1.-.34*(1.-smoothstep(.86,1.04,r))-.50*(1.-smoothstep(.36,.50,r)); }
// Another world, far off: a disc of its own once you lean in
vec3 star(vec3 ray,vec3 to,float big,float dot_,vec3 far,vec3 close,float in_){ vec3 d=ray-to, side=normalize(cross(to,vec3(0.,1.,0.))), up=cross(side,to); vec2 p=vec2(dot(d,side),dot(d,up)), lit=normalize(vec2(dot(sunDir-to,side),dot(sunDir-to,up))); float r=length(p); big=max(big,dot_*1.3);
  vec3 col=mix(far,close*mix(1.,smoothstep(-.85,.35,dot(p,lit)/big),in_),in_)*(1.-smoothstep(big-dot_*.8,big+dot_*.8,r)); return col+far*(.035*exp(-r/(dot_*3.))+.008*exp(-r/(dot_*10.))); }
vec3 sunlight(vec3 ray,float angle){ float dot_=max(fwidth(angle)*.8,1e-6), r=angle/sunSize, disc=1.-smoothstep(sunSize-dot_,sunSize+dot_,angle); vec3 col=vec3(0.), dd=fwidth(ray);
  if(r<${REACH.toFixed(1)}){ vec3 side=normalize(cross(sunDir,vec3(0.,1.,0.))); vec2 q=vec2(dot(ray-sunDir,side),dot(ray-sunDir,cross(side,sunDir)))/sunSize; float a=atan(q.y,q.x)/6.28318531+.5, l=log(max(r,1.))/${Math.log(REACH).toFixed(4)};
    vec2 c=textureLod(corona,vec2(a,l),max(0.,log2(dot_/max(angle,1e-5)*float(textureSize(corona,0).x)/6.28))).rg;
    col=vec3(.98,.99,1.04)*(c.r*(1.-near.x)+near.x*pow(c.r,1.35)*.95)*(1.-disc)+vec3(1.7,.26,.34)*c.g*(.2+1.5*near.x)*(1.-disc);
    vec3 face=vec3(4.6,4.5,4.3);
    if(near.x>0.){ float mu=sqrt(max(.0009,1.-r*r)); vec2 s=q/(.35+.65*mu);
      float grain=noise2(s*64.)*.55+noise2(s*128.+5.)*.45, marks=spot(q,vec2(-.34,.31),.066)*spot(q,vec2(-.235,.34),.032)*spot(q,vec2(-.28,.30),.016)*spot(q,vec2(.46,-.27),.050)*spot(q,vec2(.545,-.24),.024)*spot(q,vec2(.12,.52),.018)*(1.+.26*(smoothstep(.25,.6,grain)-.55)+.34*smoothstep(.55,.95,r)*smoothstep(.56,.80,hills(q*5.+3.)));
      face=mix(face,vec3(1.42,1.24,.98)*pow(vec3(mu),vec3(.34,.46,.66))*marks,near.x); }
    col+=face*disc; }
  float g=dot(ray-home,ray-home), pixel=max(dd.x,max(dd.y,dd.z))*.75;
  if(g<.0009){ vec3 d=ray-home; col+=star(ray,home,3.26e-5,pixel,vec3(1.8,2.5,3.9),mix(mix(vec3(.10,.28,.85),vec3(.30,.38,.20),smoothstep(.56,.64,hills(d.xy*3.4e4+3.))*.7),vec3(1.5),smoothstep(.44,.70,hills(d.xy*vec2(3.,6.)*1e4+9.)))*1.7,near.y);
    vec3 moon=normalize(home+vec3(-3.4e-4,1.5e-4,0.)); col+=star(ray,moon,8.9e-6,pixel,vec3(.20,.19,.17)*(1.+3.*near.y),vec3(.95,.90,.84),near.y); }
  g=dot(ray-venus,ray-venus); if(g<.0016) col+=star(ray,venus,3.74e-5,pixel*1.35,vec3(6.5,6.2,5.5),vec3(3.),0.);
  return col; }`;

export function* mercurySky(world) {
    const { site, group, landmarks } = world, corona = picture(2048, 512, { type: THREE.HalfFloatType, format: THREE.RGFormat, wrapT: THREE.ClampToEdgeWrapping, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
    const ink = brush(CORONA, { size: { value: new THREE.Vector2(corona.width, corona.height) } }); const ready = mixPaint([[ink, corona]]); yield ready; yield* paint(corona, ink, 8); ready.then(() => ink.dispose());
    // The same sky as out in space, turned so that the Milky Way rises from behind the scarp and goes over the Sun
    const core = skyDirection(266.4, -29), along = skyDirection(283, 2).addScaledVector(core, -skyDirection(283, 2).dot(core)).normalize(), there = direction(.02, .15), up = direction(.28, .42).addScaledVector(there, -direction(.28, .42).dot(there)).normalize(), frame = (a, b) => new THREE.Matrix4().makeBasis(a, b, new THREE.Vector3().crossVectors(a, b));
    const turned = new THREE.Quaternion().setFromRotationMatrix(frame(there, up).multiply(frame(core, along).transpose())), axes = [skyDirection(0, 0), skyDirection(0, 90), skyDirection(270, 0)].map(v => v.applyQuaternion(turned));
    const near = { value: new THREE.Vector3() }, home = direction(-.10, .262), venus = direction(.16, .175);
    const sky = buildSky(world, SKY, { milky: { value: night.children[0].material.map }, celestial: { value: new THREE.Matrix3().set(...axes.flatMap(a => a.toArray())) }, near, corona: { value: corona.texture }, home: { value: home }, venus: { value: venus } }, LIGHTS);
    const far = night.children[1], stars = new THREE.Mesh(far.geometry, far.material.clone()); stars.material.uniforms = { ...far.material.uniforms, near };
    stars.material.fragmentShader = far.material.fragmentShader.replace('void main', 'uniform vec3 near; void main').replace('(core + halo)', '(core + halo) * .6 * (1. - .97 * near.x)'); stars.material.vertexShader = far.material.vertexShader.replace(/}\s*$/, 'gl_Position.z = gl_Position.w * .9999995; }');   // behind the furthest mountain
    stars.quaternion.copy(turned); stars.frustumCulled = false; stars.renderOrder = -9; group.add(stars);
    const sun = { direction: site.sun, wide: 4.6 }, earth = { direction: home, wide: .06 }; landmarks[0].size = site.sunSize;
    landmarks.push({ name: 'Discovery Rupes', note: 'A scarp formed as Mercury contracted', direction: direction(-.30, .06) }, { name: 'Venus', direction: venus, size: 3e-4 }, { name: 'Earth', direction: home, size: 3e-4 });
    return { sky, wonders: [sun, earth], update() { near.value.set(sun.near ?? 0, earth.near ?? 0, 0); stars.position.copy(sky.position); } };
}
