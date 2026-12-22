// blackhole.js — act 2: what is left of the Sun has become a black hole, and we go in after it.
//
// Every pixel's path is followed back through curved space until it leaves for the stars, meets the
// ring of fire, or never comes out. Lengths are in units of the hole's radius: light can circle at 1.5,
// the ring's inner edge is at 3, and anything passing closer than 2.6 falls in.
//
// The hole sits at the origin with the ring flat in the xz plane. The sky is turned to fit instead, so
// that the act opens on whatever stars the one before ended on.

import * as THREE from 'three';
import { camera as appCamera, renderer } from '../scene.js';
import { sky } from '../bodies.js';
import { clamp, mix } from '../helpers.js';
import { BLACKBODY, NOISE, bump, quality, ramp, random, screen, smooth, smoother } from './kit.js';
import { CUES } from './timeline.js';

const C = CUES.blackhole;
const SCALE = 0.7, CLOSE = 0.55; // resolution of the traced picture, and while we are so near the ring that its threads are huge
const FOV = 42, NARROW = 0.3;    // the lens; and half the width it must always take in, for tall windows
const DISC = { inner: 3, outer: 15 };
const SPIN = 7.5;                // how much faster than life the ring turns: 7.5 is one turn in 6 s at the inner edge
const HEAT = 5300;               // kelvin at the ring's inner edge. The true figure would be blue-white all over
const CRITICAL = Math.sqrt(27) / 2;   // light aimed closer to the hole than this falls in
const rad = THREE.MathUtils.degToRad;

const FADE = `float fade(float a,float b,float x){ return 1.-smoothstep(a,b,x); }   // 1 up to a, 0 from b
`;

// --- GLSL: light in curved space --------------------------------------------------------
// A ray stays in one plane, so it is followed in two dimensions: a runs from the hole to the camera, b is at
// right angles to it. The only force is -1.5 h² / r⁴ towards the hole (Schwarzschild, exact).
const RAY = `
#define SHEETS 5
uniform float hole;      // its radius: it grows from nothing at the start
uniform float squash;    // sqrt(1 - hole / r) at the camera: how someone hovering there sees angles change
struct Ray { vec3 a, b; vec2 p, v; float h, k; };
Ray launch(vec3 ro, vec3 rd){
  Ray q; float r=length(ro); q.a=ro/r; float c=dot(rd,q.a); vec3 s=rd-q.a*c; float l=length(s);
  q.b=l>1e-6?s/l:normalize(cross(q.a,vec3(.31,.2,.93))); q.p=vec2(r,0.); q.v=vec2(c,l/squash); q.h=r*q.v.y; q.k=-1.5*hole*q.h*q.h; return q;
}
vec2 pull(vec2 p,float k){ float i=inversesqrt(dot(p,p)), i2=i*i; return p*(k*i2*i2*i); }
void advance(inout Ray q,float s){   // Runge-Kutta
  vec2 a1=pull(q.p,q.k), v2=q.v+a1*s*.5, a2=pull(q.p+q.v*s*.5,q.k), v3=q.v+a2*s*.5, a3=pull(q.p+v2*s*.5,q.k), v4=q.v+a3*s, a4=pull(q.p+v3*s,q.k);
  q.p+=s/6.*(q.v+2.*(v2+v3)+v4); q.v+=s/6.*(a1+2.*(a2+a3)+a4);
}
// Beyond the ring what bending remains is slight, and has a formula
vec3 leave(Ray q){
  float R=length(q.p), l=length(q.v); vec2 d=q.v/l; float s=dot(q.p,d), b=abs(q.h);
  vec2 n=b>1e-4?(q.p-d*s)/b:vec2(0.); d-=n*hole*(b/(R*(R+s))-s*b/(2.*R*R*R));
  return normalize(q.a*d.x+q.b*d.y);
}`;

const FRAGMENT = `
uniform float time, pixel, dense, veil, lit, rim, heat, spark, sparkAge, skyLight, blue, gain;
uniform sampler2D threads, milky; uniform mat3 toMap;
${NOISE} ${BLACKBODY} ${FADE} ${RAY}
const float INNER=${DISC.inner.toFixed(1)}, OUTER=${DISC.outer.toFixed(1)}, EDGE=18., TURN=6.2831853, CYCLE=7.;

// The ring's gas: a texture wound up by the ring's own rotation, faster further in. Two copies half a cycle apart fade over each
// other, so it never winds up for ever
float orbit(float r){ return ${SPIN.toFixed(1)}*sqrt(.5/(r*r*r)); }
vec4 wound(float phi,float r,vec2 along,vec2 across,float cell,float shift){   // along, across: the pixel's footprint as (angle, radius)
  vec4 s=vec4(0.); float w2=0.; vec2 tile=vec2(1./TURN,1./12.)*cell; tile.x=max(1.,floor(cell*.5+.5))/TURN;
  for(int i=0;i<2;i++){
    float c=time/CYCLE+float(i)*.5, f=fract(c), w=1.-abs(f*2.-1.), o=orbit(r)*CYCLE*f, twist=1.5*o/r;   // twist: angle gained per unit of radius
    vec2 uv=vec2(phi-o,r)*tile+vec2(floor(c)*.37+float(i)*.21,shift+floor(c)*.13);
    s+=w*(textureGrad(threads,uv,vec2(along.x+along.y*twist,along.y)*tile,vec2(across.x+across.y*twist,across.y)*tile)-.5); w2+=w*w;
  }
  return s/sqrt(w2)+.5;
}
float smoothEdge(float e,float w,float x){ return smoothstep(e-w,e+w,x); }
// One sheet of the ring, met at w going along d. foot is the width of a pixel there. Returns light and how much it hides
vec4 fire(vec3 w,vec3 d,float r,float foot,float level,float swing){
  float phi=atan(w.z,w.x), lean=max(abs(d.y),1e-3); vec2 er=w.xz/r, et=vec2(-er.y,er.x), f=d.xz/max(length(d.xz),1e-4), g=vec2(-f.y,f.x);
  vec2 along=vec2(dot(f,et)/r,dot(f,er))*min(foot/lean,r*.6), across=vec2(dot(g,et)/r,dot(g,er))*foot;
  vec4 a=wound(phi,r,along,across,1.,level*.013), b=abs(level)>1.5?a:wound(phi,r,along,across,5.,level*.071+.3);   // the outermost sheets are too faint to need detail
  float soft=min(foot/lean,1.);
  float bands=smoothstep(.2,.75,a.g+(b.g-.5)*.25), fine=clamp(.5+(a.r-.5)*.8+(b.r-.5)*.55,0.,1.), knots=a.b;
  float body=smoothEdge(INNER+(a.g-.5)*.35,.12+soft,r)*(1.-smoothstep(OUTER*.52,OUTER,r+(a.g-.5)*5.));
  float inside=smoothstep(1.7,2.9,r)*(1.-smoothEdge(INNER,.2+soft,r))*.3*fine*fine;   // the last wisps, already falling
  float have=body*mix(.07,1.,bands)*(.12+1.5*fine*fine)+inside;
  // Doppler and gravity: the side coming towards us is bluer and brighter
  float shiftBy=sqrt(max(1.-1.5/r,.06))/max(1.-orbit(r)/${SPIN.toFixed(1)}*swing,.25), g1=mix(1.,shiftBy,.62);
  float T=heat*pow(INNER/r,.62)*g1*(.72+.5*fine)*(.55+.45*smoothstep(1.8,3.3,r));
  float beads=max(knots-.52,0.)*fine, power=pow(INNER/r,1.5)*(1.+1.3*exp((INNER-r)*1.1))*g1*g1*g1*(.22*fine+3.2*fine*fine*fine*fine+9.*beads*beads)*mix(.22,1.,bands);
  float on=fade(rim-1.2,rim+1.2,r), edge=exp(-(r-rim)*(r-rim)*.8)*lit;
  vec3 c=blackbody(clamp(T,1100.,15000.))*mix(vec3(1.,.86,.68),vec3(.8,.92,1.15),blue)*(power*7.5*on+edge*2.2*fine); c*=mix(vec3(1.05,.66,.36),vec3(1.),max(blue,smoothstep(.3,5.,power*7.5)));   // gas that shines less is cooler
  return vec4(c,(1.-exp(-1.5*have/max(lean,.12)*.55))*max(on,edge*.6));
}
// The thread of fire that falls in: a spiral, drawn from the outside in as its head (spark, an angle) goes round
float strand(vec2 uv,vec2 g){ return textureGrad(threads,uv,vec2(g.x*.05,0.),vec2(0.,g.y*.9)).r; }
vec4 falling(vec3 w,float r,float foot){
  float path=7.*log(EDGE/r)+orbit(r)*sparkAge, phi=atan(w.z,w.x), off=mod(phi-path+3.14159265,TURN)-3.14159265, across=abs(off)*r*.14, behind=spark-path;
  if(behind<0.) return vec4(0.);
  float wide=.035+.0125*behind+.004*r+foot*.7, core, sheath=exp(-across/(wide*3.2))*fade(0.,1.3,across);
  float live=smoothstep(0.,.35,behind)*exp(-behind*.10)*fade(EDGE*.72,EDGE,r)*smoothstep(2.2,3.,r);
  float head=exp(-behind*1.6);
  vec2 fall=vec2(path*.9-time*1.2,off*r*.14), grad=vec2(foot/r,foot);   // torn into strands that run along it
  float weft=strand(fall*vec2(.05,.9),grad), grain=.15+1.7*weft*weft; wide*=.45+1.1*weft;
  core=exp(-across*across/(wide*wide));
  vec3 c=vec3(1.,.42,.12)*sheath*.9*grain+mix(vec3(1.,.55,.2),vec3(1.,.8,.55),head)*core*(.5+3.6*weft+16.*head);
  return vec4(c*live*(1.-smoothstep(.2,1.3,sparkAge)),core*.6*live);
}
float sum(float y,float H){ return sign(y)*H*(1.-exp(-abs(y)/H)); }

vec3 stars(vec3 d,vec3 dx,vec3 dy){   // the Milky Way, from the app's own map
  vec3 m=toMap*d, mx=toMap*dx, my=toMap*dy; float flat2=max(dot(m.xz,m.xz),1e-5);
  vec2 uv=vec2(1.-atan(m.z,-m.x)/TURN,.5+asin(clamp(m.y,-1.,1.))/3.14159265); float up=sqrt(flat2);
  vec2 ux=vec2((m.z*-mx.x+m.x*mx.z)/flat2/TURN,mx.y/up/3.14159265), uy=vec2((m.z*-my.x+m.x*my.z)/flat2/TURN,my.y/up/3.14159265);
  return textureGrad(milky,uv,clamp(ux,-.3,.3),clamp(uy,-.3,.3)).rgb;
}
vec4 trace(vec3 ro,vec3 rd,out vec3 away){   // rgb = light met on the way; a = how much of the sky still shows
  Ray q=launch(ro,rd); vec3 c=vec3(0.); float T=1., gone=0., swing=q.h*cross(q.a,q.b).y; bool free=false; away=rd;
  bool burning=lit>0.||spark>0.; float squeezed=1.;   // each time round the hole, the picture of the ring is squeezed thinner
  for(int i=0;i<96;i++){
    float r=length(q.p); if(r<hole){ T=0.; break; }
    if(r>EDGE&&dot(q.p,q.v)>0.){ free=true; break; }
    float speed=length(q.v), s=(.17+.14*smoothstep(4.,16.,r))*r/speed; vec2 p0=q.p, v0=q.v; float y0=q.a.y*p0.x+q.b.y*p0.y; advance(q,s); float y1=q.a.y*q.p.x+q.b.y*q.p.y, len=s*speed;
    if(burning&&r<EDGE*1.4&&min(y0,y1)<.5&&max(y0,y1)>-.5){
      float m0=(q.a.y*v0.x+q.b.y*v0.y)*s, m1=(q.a.y*q.v.x+q.b.y*q.v.y)*s, way=y1<y0?-1.:1.;
      if(min(y0,y1)<=.0701&&max(y0,y1)>=-.0701) for(int j=0;j<SHEETS;j++){
        float level=float(j-SHEETS/2)*way, plane=level*.035;
        if((y0-plane)*(y1-plane)>0.||y0==plane||squeezed>1.&&level!=0.||squeezed>100.) continue;   // seen again round the hole, one sheet is enough; a fourth time, none
        float x=(plane-y0)/(y1-y0); vec2 at, dir;
        for(int n=0;n<2;n++){   // where exactly: the path between two steps is a cubic
          float x2=x*x, x3=x2*x, y=(2.*x3-3.*x2+1.)*y0+(x3-2.*x2+x)*m0+(3.*x2-2.*x3)*y1+(x3-x2)*m1, dy=(6.*x2-6.*x)*(y0-y1)+(3.*x2-4.*x+1.)*m0+(3.*x2-2.*x)*m1;
          x=clamp(x-(y-plane)/(abs(dy)>1e-6?dy:1e-6),0.,1.);
        }
        float x2=x*x, x3=x2*x; at=(2.*x3-3.*x2+1.)*p0+(x3-2.*x2+x)*s*v0+(3.*x2-2.*x3)*q.p+(x3-x2)*s*q.v; dir=mix(v0,q.v,x);
        float R=length(at); if(R<1.6||R>EDGE) continue;
        vec3 w=q.a*at.x+q.b*at.y, d=normalize(q.a*dir.x+q.b*dir.y); float way2=gone+x*len, foot=min(pixel*dense*way2*squeezed,1.5), near=smoothstep(.0,.4,way2); bool first=squeezed==1.; if(level==0.) squeezed*=squeezed>1.?9.:5.;
        if(R<OUTER&&lit>0.){ float thin=level==0.?first?1.:1.6:abs(level)<1.5?.7:.35; vec4 f=fire(w,d,R,foot,level,swing); f.a*=thin*near; c+=T*f.rgb*f.a; T*=1.-f.a; }
        if(level==0.&&spark>0.){ vec4 f=falling(w,R,foot); c+=T*f.rgb; T*=1.-f.a; }
      }
      if(lit>0.){   // thin haze above and below, summed exactly along the step so it has no edges
        float R=.5*(r+length(q.p)), H=.03+.007*R, dy=y1-y0, amount=abs(dy)>1e-4?(sum(y1,H)-sum(y0,H))/dy:exp(-abs(y0)/H);
        float a=1.-exp(-amount*len*(.12+.06*veil)*smoothstep(2.4,4.,R)*fade(6.,OUTER,R)*fade(rim-1.5,rim+1.5,R));
        if(a>.001) c+=T*a*blackbody(heat*.7*pow(INNER/R,.62))*mix(vec3(2.6),vec3(6.2,4.2,2.6),veil)*pow(INNER/R,1.7); T*=1.-a*.6;
      }
      if(T<.004) break;
    }
    gone+=len;
  }
  if(free) away=leave(q); else T=0.;
  return vec4(c,T);
}
vec3 picture(vec3 ro,vec3 rd,vec2 uv){
  vec3 away, spare, ex=dFdx(rd), ey=dFdy(rd); vec4 f=trace(ro,rd,away); vec3 dx=dFdx(away), dy=dFdy(away);
  // Near the shadow's edge the whole ring is squeezed into a hair of light: trace those pixels four times over
  float aim=length(cross(ro,rd))/squash/max(hole,1e-3);
  float hair=(aim-${CRITICAL.toFixed(5)})*hole*squash/length(ro)/pixel;   // how many pixels from the edge, near enough
  if(hole>.02&&hair>-2.5&&hair<5.){   // and the last images of the ring are thinner than a pixel: add them up across the edge
    vec3 n=normalize(cross(cross(ro,rd),rd))*pixel; vec4 all=vec4(0.); float weight=0.;
    for(int i=0;i<26;i++){ float x=(float(i)+.5)/26.*4.-2., w=exp(-x*x*.9); vec4 g=trace(ro,normalize(rd+n*x),spare); g.rgb=min(g.rgb,vec3(4.)); all+=g*w; weight+=w; }
    f=all/weight;
  } else if(hole>.02&&hair>0.&&hair<(dense>14.?90.:14.)){ f+=trace(ro,normalize(rd+ex*.25+ey*.5),spare)+trace(ro,normalize(rd+ex*.5-ey*.25),spare)+trace(ro,normalize(rd-ex*.25-ey*.25),spare); f*=.25; }
  vec3 night=stars(away,dx,dy)*skyLight; night=mix(night,dot(night,vec3(.3,.5,.2))*vec3(.55,.85,1.7),blue);
  return (f.rgb+night*f.a)*gain;
}`;

// --- The threads ------------------------------------------------------------------------
// Drawn once and wrapped round the ring: x goes round it, y goes outwards. r = long fine threads, g = broad bands and
// gaps, b = knots
const WEAVE = `varying vec2 vUv; ${NOISE}
float n2(vec2 p,vec2 wrap,float seed){ vec2 i=floor(p), f=fract(p); f=f*f*f*(f*(f*6.-15.)+10.); vec2 a=mod(i,wrap)+seed, b=mod(i+1.,wrap)+seed;
  return mix(mix(hash12(a),hash12(vec2(b.x,a.y)),f.x),mix(hash12(vec2(a.x,b.y)),hash12(b),f.x),f.y); }
void main(){
  vec2 u=vUv; float drift=0., a=.5; for(int i=0;i<3;i++){ vec2 k=vec2(3,5)*exp2(float(i)); drift+=a*(n2(u*k,k,11.+float(i))-.5); a*=.5; }
  vec2 v=u+vec2(0.,drift*.075); float line=0., all=0.; a=1.;
  for(int i=0;i<6;i++){ vec2 k=vec2(4.+3.*float(i),18.*exp2(float(i)*.9)); k=floor(k); float n=n2(v*k,k,31.+float(i)*7.), ridge=1.-abs(n*2.-1.); line+=a*mix(n,ridge*ridge,.55); all+=a; a*=.78; }
  line=smoothstep(.22,.78,line/all);
  float bands=n2(v*vec2(2,9),vec2(2,9),71.)*.5+n2(v*vec2(3,21),vec2(3,21),83.)*.32+n2(v*vec2(4,47),vec2(4,47),97.)*.18;
  float knots=n2(v*vec2(38,60),vec2(38,60),101.)*.5+n2(v*vec2(90,140),vec2(90,140),113.)*.5;
  gl_FragColor=vec4(line,smoothstep(.2,.8,bands),knots,1.); }`;
function weave() {
    const target = new THREE.WebGLRenderTarget(1024, 2048, { depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, anisotropy: 8 });
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }', fragmentShader: WEAVE, depthTest: false }));
    quad.frustumCulled = false; const stage = new THREE.Scene(); stage.add(quad);
    const was = renderer.getRenderTarget();
    renderer.setRenderTarget(target); renderer.render(stage, new THREE.Camera()); renderer.setRenderTarget(was);
    quad.geometry.dispose(); quad.material.dispose();
    return target.texture;
}

// --- The stars --------------------------------------------------------------------------
// The app's own stars, each drawn twice: its light comes round the hole both ways. Where on screen that puts it is read
// from a table, worked out every frame by following a fan of rays from the camera
const TABLE = 512, FAN = 140;
function bendTable() {
    const data = new Float32Array(TABLE * 4), texture = new THREE.DataTexture(data, TABLE, 1, THREE.RGBAFormat, THREE.FloatType);
    const seen = new Float64Array(FAN), from = new Float64Array(FAN);
    // Where light seen at an angle `see` from the hole's middle really comes from, also as an angle; it can go round several times
    function trace(see, r0, hole, squash) {
        let x = r0, y = 0, vx = -Math.cos(see), vy = Math.sin(see) / squash; const h = r0 * vy, k = -1.5 * hole * h * h;
        let angle = Math.atan2(vy, -vx), turned = 0, last = Math.atan2(vy, vx);
        for (let i = 0; i < 90; i++) {
            const r = Math.hypot(x, y); if (r < hole) return -99;
            if (r > 18 && x * vx + y * vy > 0) break;
            const s = .18 * r / Math.hypot(vx, vy);
            let f = k / r ** 5; const ax = x * f, ay = y * f, bx = vx + ax * s / 2, by = vy + ay * s / 2;
            let px = x + vx * s / 2, py = y + vy * s / 2; f = k / Math.hypot(px, py) ** 5; const cx = px * f, cy = py * f, dx = vx + cx * s / 2, dy = vy + cy * s / 2;
            px = x + bx * s / 2; py = y + by * s / 2; f = k / Math.hypot(px, py) ** 5; const ex = px * f, ey = py * f, gx = vx + ex * s, gy = vy + ey * s;
            px = x + dx * s; py = y + dy * s; f = k / Math.hypot(px, py) ** 5; const ix = px * f, iy = py * f;
            x += s / 6 * (vx + 2 * (bx + dx) + gx); y += s / 6 * (vy + 2 * (by + dy) + gy);
            vx += s / 6 * (ax + 2 * (cx + ex) + ix); vy += s / 6 * (ay + 2 * (cy + ey) + iy);
            const now = Math.atan2(vy, vx); let d = now - last; if (d < -Math.PI) d += 2 * Math.PI; else if (d > Math.PI) d -= 2 * Math.PI; turned += d; last = now;
        }
        const R = Math.hypot(x, y), v = Math.hypot(vx, vy), s = (x * vx + y * vy) / v;
        return angle - turned - hole * (h / (R * (R + s)) - s * h / (2 * R ** 3));
    }
    return {
        texture,
        update(r0, hole, squash, shadow) {
            const K = 6, scale = Math.exp(K) - 1;
            for (let i = 0; i < FAN; i++) {   // close together near the shadow's edge, where everything happens
                seen[i] = shadow + (Math.PI - shadow) * (Math.exp(K * i / (FAN - 1)) - 1) / scale + 1e-5;
                from[i] = i === FAN - 1 ? Math.PI : hole > 0 ? trace(Math.min(seen[i], Math.PI), r0, hole, squash) : seen[i];
            }
            for (let j = 0, i = 0; j < TABLE; j++) {
                const want = (j / (TABLE - 1) * 2 - 1) * Math.PI;
                while (i < FAN - 2 && from[i + 1] < want) i++;
                const low = from[i], high = from[i + 1], f = clamp((want - low) / Math.max(high - low, 1e-9));
                data[j * 4] = low < -50 || want < low ? shadow : mix(seen[i], seen[i + 1], f);
                data[j * 4 + 1] = want < low || low < -50 ? 0 : (seen[i + 1] - seen[i]) / Math.max(high - low, 1e-9);
            }
            texture.needsUpdate = true;
        },
    };
}
function buildStars(uniforms) {
    const from = sky.children[1].geometry, geometry = new THREE.InstancedBufferGeometry(), count = from.instanceCount;
    geometry.index = from.index; geometry.setAttribute('position', from.attributes.position);
    for (const name of ['centre', 'starColor', 'size', 'glow']) {   // everything twice, then which way round
        const a = from.attributes[name].array, twice = new Float32Array(a.length * 2); twice.set(a); twice.set(a, a.length);
        geometry.setAttribute(name, new THREE.InstancedBufferAttribute(twice, from.attributes[name].itemSize));
    }
    geometry.setAttribute('way', new THREE.InstancedBufferAttribute(Float32Array.from({ length: count * 2 }, (_, i) => i < count ? 1 : -1), 1));
    geometry.instanceCount = count * 2;
    const stars = new THREE.Mesh(geometry, new THREE.ShaderMaterial({
        uniforms, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false,
        vertexShader: `${FADE} ${RAY} uniform sampler2D table; uniform mat3 toFilm; uniform vec2 pixel2; uniform float boost, blue, rim, lit;
            attribute float size, glow, way; attribute vec3 centre, starColor; varying vec3 vColor; varying vec2 vOffset; varying float vGlow, vWidth, vLong, vBend;
            void main(){
                vec3 star=toFilm*normalize(centre), a=-normalize(cameraPosition); float c=clamp(dot(star,a),-1.,1.), from=acos(c); vec3 side=star-a*c; float l=length(side); side=l>1e-5?side/l*way:vec3(1.,0.,0.);
                float x=(from*way/3.14159265*.5+.5)*float(${TABLE - 1}), i=min(floor(x),float(${TABLE - 2})); vec4 t=mix(texelFetch(table,ivec2(int(i),0),0),texelFetch(table,ivec2(int(i)+1,0),0),x-i);
                float around=sin(t.x)/max(sin(from),.004), bright=max(around*t.y-.004,0.);   // how far a lens stretches it, and how much brighter it makes it
                vec3 d=a*cos(t.x)+side*sin(t.x), tangent=cross(a,side); float clear=1.;
                if(lit>0.&&bright>0.){   // does the ring stand in the way?
                    Ray q=launch(cameraPosition,d);
                    for(int n=0;n<30;n++){ float r=length(q.p); if(r>18.&&dot(q.p,q.v)>0.) break; float y=q.a.y*q.p.x+q.b.y*q.p.y; advance(q,(.3+.15*smoothstep(4.,16.,r))*r/length(q.v)); float z=q.a.y*q.p.x+q.b.y*q.p.y;
                        if(y*z<0.){ float R=mix(r,length(q.p),y/(y-z)); clear*=1.-.94*smoothstep(2.6,3.2,R)*fade(8.,15.,R)*fade(rim-1.,rim+1.,R); } }
                }
                vLong=clamp(around,1.,26.); vWidth=size; vGlow=glow*clear;
                vColor=mix(starColor,dot(starColor,vec3(.33))*vec3(.6,.9,1.7),blue)*clear*boost*min(pow(max(bright,0.),.6),1.9);
                vec4 at=projectionMatrix*viewMatrix*vec4(cameraPosition+d*50.,1.), to=projectionMatrix*viewMatrix*vec4(cameraPosition+d*50.+tangent*.05,1.);
                vec2 px=1./pixel2, dir=(to.xy/to.w-at.xy/at.w)*px; float dl=length(dir); dir=dl>1e-6?dir/dl:vec2(1.,0.);
                vec4 mid=projectionMatrix*viewMatrix*vec4(cameraPosition+a*50.,1.); vec2 out2=(at.xy/at.w-mid.xy/mid.w)*px; float turn=dot(out2,vec2(-dir.y,dir.x)); vBend=mid.w>0.&&abs(turn)>30.?.5/turn:0.;
                float reach=glow>0.?4.5:2.; vOffset=position.xy*reach*vec2(vLong,1.); vOffset.y*=1.+abs(vBend)*vLong*vLong*reach*.5;
                gl_Position=at; gl_Position.xy+=(dir*vOffset.x+vec2(-dir.y,dir.x)*vOffset.y)*pixel2*at.w;
                if(bright<=0.||clear<.01||at.w<=0.) gl_Position=vec4(2.,2.,2.,1.);
            }`,
        fragmentShader: `varying vec3 vColor; varying vec2 vOffset; varying float vGlow, vWidth, vLong, vBend;
            void main(){
                vec2 o=vec2(vOffset.x/vLong,vOffset.y+vBend*vOffset.x*vOffset.x*step(1.05,vLong)); float r2=dot(o,o), r=sqrt(r2);
                float core=exp(-.5*r2/(vWidth*vWidth))*(1.-smoothstep(1.5,2.,r)), halo=vGlow*exp(-r2*.23)*(1.-smoothstep(3.4,4.5,r));
                gl_FragColor=vec4(vColor*(core+halo),1.);
            }`,
    }));
    stars.frustumCulled = false;
    return stars;
}

// --- Something to measure it by ---------------------------------------------------------
// What is left of a world: one big piece and the rubble it is shedding, crossing in front of the hole. It is a
// speck until we catch it up on the way down
const WRECK = { pieces: 900, size: .085, tail: 3.4, radius: 13.4, height: 1.2 };
function buildWreck() {
    const rnd = random(41), group = new THREE.Group(), material = new THREE.ShaderMaterial({
        uniforms: { time: { value: 0 } },
        vertexShader: `attribute vec4 spin; uniform float time; varying vec3 vAt, vRock; ${NOISE}
            void main(){
                vec3 p=position+spin.w*7., n=normalize(position); float big=fbm(n*1.6+spin.w*31.,3);   // no two alike
                vec3 cut=normalize(hash33(vec3(spin.w*91.,3.,7.))-.5); vec3 q=n*(.35+1.1*big+.22*fbm(n*5.+spin.w*17.,4))*(1.+.5*(hash33(vec3(spin.w*53.,1.,2.))-.5)); q-=cut*max(dot(q,cut)-.30,0.)*.92;   // and broken across one side
                vRock=q*2.+spin.w*40.; float a=time*spin.y+spin.w*6.; vec3 k=normalize(spin.xzy+.01); q=q*cos(a)+cross(k,q)*sin(a)+k*dot(k,q)*(1.-cos(a));
                vec4 w=modelMatrix*instanceMatrix*vec4(q,1.); vAt=w.xyz; gl_Position=projectionMatrix*viewMatrix*w;
            }`,
        fragmentShader: `varying vec3 vAt, vRock; ${NOISE} ${FADE}
            void main(){
                vec3 N=normalize(cross(dFdx(vAt),dFdy(vAt))), L=normalize(-vAt), V=normalize(cameraPosition-vAt); float close=fade(1.,4.,distance(cameraPosition,vAt));
                float grain=fbm(vRock*3.,4); N=normalize(N+(hash33(floor(vRock*24.))-.5)*.25*close);
                float side=max(dot(N,L)*.95+.05,0.), under=max(-N.y*.8+.2,0.), rim=pow(1.-max(dot(N,V),0.),3.);
                vec3 c=vec3(.22,.18,.155)*(.2+grain*grain*2.4)*(vec3(1.,.66,.36)*side*side*3.2+vec3(1.,.42,.14)*under*.22+vec3(1.,.7,.4)*rim*side*5.);
                gl_FragColor=vec4(c,1.);
            }`,
    }), m = new THREE.Matrix4(), place = [], spin = [];
    for (let i = 0; i < WRECK.pieces; i++) {
        const back = i ? rnd() ** 1.7 : 0, wide = .03 + .2 * back, size = i ? WRECK.size * (.018 + .42 * rnd() ** 14) * (1 - .4 * back) : WRECK.size;
        const g = () => (rnd() + rnd() + rnd() - 1.5) * wide * 1.6;
        m.makeScale(size, size, size).setPosition(-back * WRECK.tail - (i ? .05 : 0), g() + .12 * back * back, g());   // the tail lies along x
        place.push(...m.elements); spin.push(rnd() - .5, i ? .5 + rnd() * 2.5 : .35, rnd() - .5, rnd());
    }
    for (const [from, to, detail] of [[0, 1, 9], [1, WRECK.pieces, 2]]) {   // only the big one is ever seen close to
        const geometry = new THREE.IcosahedronGeometry(1, detail), mesh = new THREE.InstancedMesh(geometry, material, to - from);
        mesh.instanceMatrix.array.set(place.slice(from * 16, to * 16)); mesh.frustumCulled = false;
        geometry.setAttribute('spin', new THREE.InstancedBufferAttribute(new Float32Array(spin.slice(from * 4, to * 4)), 4)); group.add(mesh);
    }
    return {
        mesh: group,
        at(t, time) {
            group.visible = t > C.hero - 1 && t < C.cross + 2.2; material.uniforms.time.value = time;
            const a = rad(PATH.wreck(t));
            group.position.set(Math.cos(a) * WRECK.radius, WRECK.height, Math.sin(a) * WRECK.radius); group.rotation.y = -a - Math.PI / 2;
        },
    };
}
// Sparks in the gas, drawn as streaks as long as the shutter is open. Only the nearest show, as we skim the ring
const EMBERS = 5000;
function buildEmbers(pixel2) {
    const rnd = random(5), geometry = new THREE.InstancedBufferGeometry(), quad = new THREE.PlaneGeometry(2, 2), orbit = new Float32Array(EMBERS * 4);
    for (let i = 0; i < EMBERS; i++) orbit.set([Math.sqrt(mix(16, 150, rnd())), rnd() * 2 * Math.PI, (rnd() + rnd() + rnd() - 1.5) * .55, rnd()], i * 4);
    geometry.index = quad.index; geometry.setAttribute('position', quad.attributes.position); geometry.setAttribute('orbit', new THREE.InstancedBufferAttribute(orbit, 4)); geometry.instanceCount = EMBERS;
    const uniforms = { pixel2, time: { value: 0 }, before: { value: new THREE.Matrix4() }, show: { value: 0 } };
    const mesh = new THREE.Mesh(geometry, new THREE.ShaderMaterial({
        uniforms, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false,
        vertexShader: `${FADE} uniform vec2 pixel2; uniform float time, show; uniform mat4 before; attribute vec4 orbit; varying vec2 vAcross; varying vec3 vColor;
            vec3 at(float t){ float a=orbit.y+t*${SPIN.toFixed(1)}*sqrt(.5/(orbit.x*orbit.x*orbit.x)); return vec3(cos(a)*orbit.x,orbit.z+.03*sin(t*2.+orbit.w*40.),sin(a)*orbit.x); }
            void main(){
                vec3 now=at(time); vec4 a=projectionMatrix*viewMatrix*vec4(now,1.), b=before*vec4(at(time-.05),1.); float d=distance(now,cameraPosition);
                vec2 along=(b.xy/max(b.w,.01)-a.xy/max(a.w,.01))/pixel2; float l=length(along); along=l>.01?along/l:vec2(1.,0.); float wide=clamp(2.6*(.3+orbit.w*orbit.w)/d,.7,3.2);
                vec4 p=position.x>0.?b:a; p.xy+=(along*position.x*wide+vec2(-along.y,along.x)*position.y*wide)*pixel2*p.w; vAcross=position.xy; gl_Position=p;
                vColor=mix(vec3(1.,.34,.06),vec3(1.,.72,.38),orbit.w*orbit.w)*(.15+orbit.w*orbit.w*orbit.w)*show*smoothstep(.04,.3,d)*fade(1.,4.5,d)*12./(1.+l/wide*.12);
                if(a.w<.06||b.w<.06||show<=0.||d>4.5) gl_Position=vec4(2.,2.,2.,1.);
            }`,
        fragmentShader: `varying vec2 vAcross; varying vec3 vColor; void main(){ float s=1.-smoothstep(0.,1.,abs(vAcross.y)); gl_FragColor=vec4(vColor*s*s*(1.-smoothstep(.6,1.,abs(vAcross.x))),1.); }`,
    }));
    mesh.frustumCulled = false; mesh.renderOrder = 2;
    return {
        mesh, uniforms,
        at(t) { uniforms.show.value = bump(C.cross + .4, C.cross + 1.2, C.plunge - .2, C.plunge + .5, t); mesh.visible = uniforms.show.value > 0; uniforms.time.value = t + 20; },
    };
}

// --- The camera's path ------------------------------------------------------------------
// A smooth curve through [time, value] pairs that never overshoots them (Fritsch and Carlson)
function curve(...keys) {
    const n = keys.length, m = keys.map((k, i) => {
        if (i === 0 || i === n - 1) return 0;
        const a = (k[1] - keys[i - 1][1]) / (k[0] - keys[i - 1][0]), b = (keys[i + 1][1] - k[1]) / (keys[i + 1][0] - k[0]);
        return a * b <= 0 ? 0 : 2 * a * b / (a + b);
    });
    return t => {
        if (t <= keys[0][0]) return keys[0][1];
        let i = 0; while (i < n - 1 && t > keys[i + 1][0]) i++;
        if (i === n - 1) return keys[i][1];
        const h = keys[i + 1][0] - keys[i][0], x = (t - keys[i][0]) / h, x2 = x * x, x3 = x2 * x;
        return (2 * x3 - 3 * x2 + 1) * keys[i][1] + (x3 - 2 * x2 + x) * h * m[i] + (3 * x2 - 2 * x3) * keys[i + 1][1] + (x3 - x2) * h * m[i + 1];
    };
}
// Past 1.5 it is easier to say how much sky is left: the angle from its middle to its edge, in degrees
const TURNED = 1.35;
const PATH = {
    sky: curve([C.plunge + TURNED, 90], [C.plunge + 1.9, 50], [C.plunge + 2.35, 19], [C.plunge + 2.7, 5.5], [C.close, .25]),
    far: curve([C.lens, 34], [C.ignite, 28], [C.hero, 24], [C.cross, 19.5], [C.cross + 1.5, 9.5], [C.plunge, 5.6], [C.plunge + TURNED, 1.5]),   // distance from the hole
    round: curve([C.lens, 62], [C.ignite, 78], [C.hero, 96], [C.cross, 104], [C.plunge, 165], [C.close, 190]),   // degrees round the ring
    above: curve([C.lens, 17], [C.ignite, 15], [C.hero, 5.2], [C.cross, 4.2], [C.cross + 1.6, 1.2], [C.cross + 2, 0], [C.plunge, -12], [C.plunge + 1.4, -40]),   // degrees above it
    yaw: curve([C.lens, 3], [C.ignite, 1.5], [C.hero, -3], [C.cross, -5], [C.cross + 1.5, -24], [C.plunge, 0]),   // where we look, from the hole's middle. Less far to the side in a narrow window
    pitch: curve([C.lens, 0], [C.ignite, -1], [C.hero, -1.2], [C.cross, -1], [C.plunge, 0], [C.plunge + .75, 6], [C.plunge + 2, 180]),
    wreck: curve([C.hero - 1, 82], [C.hero, 88], [C.cross, 106], [C.cross + 1.2, 114], [C.cross + 2.2, 119]),   // degrees round the ring, for the wreck
    roll: curve([C.lens, 0], [C.ignite, 4], [C.hero, -5], [C.cross, -7], [C.cross + 1.6, 9], [C.plunge, 0]),
    fov: curve([C.lens, FOV], [C.hero, FOV], [C.cross, FOV], [C.cross + 1.6, 62], [C.plunge + 1, 70], [C.close, 58]),
};
// How wide the hole's shadow looks from a distance r: the angle from its middle to its edge
function shadowAngle(r, hole) {
    const s = Math.asin(clamp(CRITICAL * hole * Math.sqrt(1 - hole / r) / r, 0, 1));
    return r > 1.5 * hole ? s : Math.PI - s;
}

// And the other way: how far down you are when the sky has shrunk to this angle
function lowDown(sky) {
    let r = 1; for (let i = 0; i < 12; i++) r = 1 / (1 - (Math.sin(sky) * r / CRITICAL) ** 2);
    return r;
}

export function createBlackhole() {
    const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(FOV, 1, .1, 100);
    const bend = bendTable(), [milkyWay] = sky.children, own = {
        hole: { value: 0 }, squash: { value: 1 }, rim: { value: 0 }, lit: { value: 0 }, blue: { value: 0 },
        pixel2: { value: new THREE.Vector2() }, table: { value: bend.texture }, toFilm: { value: new THREE.Matrix3() }, boost: { value: 1 },
    };
    const view = screen({
        fragment: FRAGMENT, scale: SCALE, uniforms: {
            ...own, time: { value: 0 }, pixel: { value: .001 }, dense: { value: 1 }, veil: { value: 0 }, heat: { value: HEAT }, spark: { value: 0 }, sparkAge: { value: 0 }, skyLight: { value: 1 }, gain: { value: 1 },
            threads: { value: weave() }, milky: { value: milkyWay.material.map }, toMap: { value: new THREE.Matrix3() },
        },
    });
    const u = view.uniforms;
    const stars = buildStars(own), wreck = buildWreck(), embers = buildEmbers(own.pixel2);
    scene.add(view.mesh, stars, wreck.mesh, embers.mesh);

    const film = new THREE.Quaternion(), turn = new THREE.Matrix4(), UP = new THREE.Vector3(0, 1, 0), O = new THREE.Vector3();
    function place(t, steer) {
        const loose = smooth(.8, 2.4, t) * (1 - smooth(C.plunge, C.plunge + 1.5, t));
        const r = t < C.plunge + TURNED ? PATH.far(t) : lowDown(rad(PATH.sky(t)));
        const az = rad(PATH.round(t) + steer.x * 3 * loose), el = rad(PATH.above(t) + steer.y * 1.2 * loose);
        camera.position.set(Math.cos(el) * Math.cos(az), Math.sin(el), Math.cos(el) * Math.sin(az)).multiplyScalar(r);
        camera.up.copy(UP); camera.lookAt(O);
        camera.rotateY(rad(PATH.yaw(t)) * Math.min(1, camera.aspect / 1.5)); camera.rotateX(rad(PATH.pitch(t))); camera.rotateZ(rad(PATH.roll(t)));
        const tall = Math.max(Math.tan(rad(PATH.fov(t) / 2)), NARROW / camera.aspect);
        camera.fov = mix(PATH.fov(t), THREE.MathUtils.radToDeg(Math.atan(tall)) * 2, smooth(.8, C.ignite, t));
        return r;
    }
    const still = { x: 0, y: 0 }, middle = new THREE.Vector3();
    return {
        scene, camera,
        enter() {
            // Turn the sky so that our first frame looks at the same stars as the app's camera
            appCamera.updateMatrixWorld(); place(0, still);
            film.copy(camera.quaternion).multiply(appCamera.quaternion.clone().invert());
            own.toFilm.value.setFromMatrix4(turn.makeRotationFromQuaternion(film));
            u.toMap.value.setFromMatrix4(turn.makeRotationFromQuaternion(film.multiply(milkyWay.quaternion).invert()));
        },
        update(t, dt, ctx) {
            // Where the camera was when the shutter opened, for the streaks
            place(t - .05, ctx.steer); camera.updateProjectionMatrix(); camera.updateMatrixWorld(); embers.uniforms.before.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
            const r = place(t, ctx.steer), look = ctx.look; camera.updateProjectionMatrix();
            own.hole.value = smoother(.7, C.ignite, t);
            const hole = own.hole.value, squash = Math.sqrt(1 - hole / r);
            own.squash.value = squash; bend.update(r, hole, squash, shadowAngle(r, hole));
            u.veil.value = Math.exp(-((camera.position.y / .28) ** 2)) * bump(C.cross + 1, C.cross + 1.7, C.plunge - .6, C.plunge, t);   // inside the gas itself, it is bright all round
            own.pixel2.value.set(2 / innerWidth, 2 / innerHeight);
            view.scale = t > C.cross + 1.8 && t < C.plunge + 2.45 ? CLOSE : SCALE;
            u.time.value = t + 20; u.pixel.value = 2 * Math.tan(rad(camera.fov / 2)) / (renderer.domElement.height * view.scale * quality.scale); u.dense.value = 1 / (r < 3 ? mix(squash, 1, ramp(1.5, 3, r)) : 1);   // low down, a pixel takes in much more
            u.skyLight.value = milkyWay.material.color.r;
            u.spark.value = 14 * ramp(C.ignite - .4, C.ignite + 1, t) ** 1.4; u.sparkAge.value = Math.max(0, t - C.ignite - .9);
            own.lit.value = t > C.ignite + .5 ? 1 - smooth(C.hero - .6, C.hero + .4, t) + 1e-3 : 0;
            own.rim.value = mix(1.5, 18, smooth(C.ignite + .5, C.hero + .3, t));
            const squeezed = smooth(C.plunge + 1.6, C.close - .3, t), wake = bump(1, 2.6, C.ignite + .6, C.hero, t);   // the sky's light, falling in after us, gains energy; at the start our eyes get used to the dark
            own.blue.value = squeezed * .85; own.boost.value = (1 + .7 * wake) * (1 + 3 * squeezed); u.skyLight.value *= (1 + 1.1 * wake) * (1 + 7 * squeezed); u.gain.value = 1 + 1.6 * squeezed; u.heat.value = HEAT * (1 + 2.2 * squeezed);
            look.exposure = 1 - .5 * bump(C.cross + 1, C.cross + 2.4, C.plunge + .8, C.plunge + 1.6, t); const calm = smooth(1, C.ignite, t); look.bloom = mix(look.bloom, .2, calm); look.glow = mix(look.glow, .45, calm);
            view.mesh.visible = stars.visible = true; wreck.at(t, u.time.value); embers.at(t);
            // Too small to see as a circle any more, what is left of the universe is one star
            const star = smooth(C.close - .55, C.close - .08, t) * (1 - smooth(C.close - .07, C.close, t));
            middle.copy(camera.position).multiplyScalar(2).project(camera); look.flare.set(middle.x / 2 + .5, middle.y / 2 + .5, star * .28); u.gain.value *= 1 + 1.5 * star; look.bloom += .15 * star;
            look.black = t >= C.close ? 1 : 0;
            for (const part of scene.children) part.visible = part.visible && t < C.close;
            if (t < C.close) view.draw(camera);
        },
        leave() {},
    };
}
