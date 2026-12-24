// inside.js — act 3: inside the black hole, where every world that ever fell in still is.
//
// The whole act is one space: spheres packed for ever. Big ones sit on a grid, and every gap between them is the
// whole grid again, turned inside out and made smaller. Each sphere, at every size, is one of the app's planets.
//   The tunnel is that space squeezed along the way we travel, so each world we pass is drawn out into a streak
//   many screens long, as slit-scan photography did it. When the squeeze lets go, the streaks curl up into worlds.
//   Then we dive at a point where the packing repeats inside itself, so the same view keeps opening out of the last.

import * as THREE from 'three';
import { planets } from '../bodies.js';
import { mix } from '../helpers.js';
import { CUES } from './timeline.js';
import { ramp, screen, smooth, smoother } from './kit.js';

const SCALE = 0.5;                     // resolution of the picture compared with the screen
const FOCUS = new THREE.Vector3(0, Math.SQRT1_2, Math.SQRT1_2 - 1);   // the packing repeats around this point, 5.8 times smaller each turn
const TUNNEL_SQUEEZE = 0.12;            // how flat the space is along the tunnel: smaller draws longer streaks
const TUNNEL = new THREE.Vector3(.16, -2.16, -7.3), TUNNEL_END = -1.2;   // it runs along a line that never meets a sphere, and comes out where the dive begins, with no world in the way.
                                       // Any faster and every frame is another picture, which flickers
const TRAIL = 0.028;                   // seconds that what rushes past goes on showing, as on film
const REPEAT = new THREE.Vector3(0, Math.SQRT2 / 4, Math.SQRT2 / 4);   // the bend that makes every turn a true copy of the last
const TURN = 3 + 2 * Math.SQRT2;        // and how much smaller each copy is
const GATE = 1, GATE_AT = 2.5;          // Earth and Jupiter stand either side this many seconds after 'worlds', seen from this far
const LIGHT = new THREE.Color(1.0, 0.72, 0.44);

const FRAGMENT = `
#define LEVELS 7
#define STEPS 80
#define TURN 1.762747        // each turn of the repeat is 3+2*sqrt(2) times smaller than the last: this is the log of that
#define REPEAT vec3(0.,.35355339,.35355339)   // with this bend the turns are true copies, centred on the focus
uniform sampler2D map0,map1,map2,map3,map4,map5,map6,map7,night;
uniform vec3 focus,bend,light,farW;   // bend: how far the packing is turned inside out around the focus; farW: where that sends infinity
uniform float farM,rho,squeeze,curve,twist,smallest,power,glow,white,emit,time,open,bore,front; uniform vec4 reign;

struct Hit { float d, go, r; int level; };   // how far the nearest sphere is, how far it is safe to go before looking again, and its radius

// How far to the nearest sphere, measured exactly for each sphere met on the way down. 'tiny' is the smallest radius worth drawing here
Hit pack(vec3 p,float tiny){
  vec3 x=p-focus; float xx=dot(x,x), lam=1./max(1.-2.*dot(bend,x)+dot(bend,bend)*xx,1e-5);
  vec3 q=focus+(x-bend*xx)*lam, w=farW; float mu=farM, k; Hit h=Hit(1e5,1e5,1.,0);
  for(int i=0;i<LEVELS;i++){
    vec3 s=2.*floor(q*.5+.5); q-=s; w-=s;
    vec3 c=vec3(q.x<0.?-1.:1.,q.y<0.?-1.:1.,q.z<0.?-1.:1.), e=q-c, g=w-c; float ee=dot(e,e), gg=dot(g,g);
    float f=(ee-1.)/(2.*lam), b=(gg-1.)/mu, d=2.*f/(1.+sqrt(max(1.+2.*f*b,0.)));
    float r=1./max(abs(b),1e-4), R=r*rho*smoothstep(tiny,tiny*3.,r); d+=r-R;   // drawn a little smaller than its place, and melting away when too small to see
    if(r>tiny&&d<h.d) h=Hit(d,d,R,i);
    if(ee<1.){ k=(1.-ee)/(2.*lam); k=2.*k/(1.+sqrt(max(1.-2.*k*b,0.)))+tiny*.45; h.go=min(h.d,k); return h; }
    if(lam*tiny>4.) break;
    k=2./max(dot(q,q),1e-6); q*=k; lam*=k; k=2./max(dot(w,w),1e-6); w*=k; mu*=k;
  }
  h.go=min(h.d,max(.5/lam,tiny*.45)); return h;            // lost among worlds too small to draw: go carefully
}
vec4 invert(vec4 s,float k){ float m=dot(s.xyz,s.xyz)-s.w*s.w; k/=abs(m)<1e-6?1e-6:m; return vec4(s.xyz*k,s.w*k); }
vec3 turnover(vec3 v){ return vec3(-v.x,v.z,v.y); }   // half a turn about the line we travel along
// The way back out from the last sphere met, and where its centre was on the way in
vec3 back[LEVELS], middle, lamp; int depth;
// A sphere on that level's grid as it really is: centre and radius. The radius is negative if it has been turned inside out and holds everything else
vec4 outside(vec4 s){
  for(int i=LEVELS-1;i>=0;i--) if(i<depth){ s=invert(s,2.); s.xyz+=back[i]; }
  s.xyz-=focus; s=invert(s,1.); s.xyz+=bend; s=invert(s,1.); s.xyz+=focus; return s;
}
// The sphere met at this level. Which world it is depends only on where it is in one turn of the repeat, so the same worlds come back in every turn:
// name is its number and home its place in that one turn, over is true if this turn is the other way up, and way is how far down the tunnel it stands
vec4 sphere(vec3 p,int level,out vec3 name,out vec3 home,out bool over,out float way){
  vec3 x=p-focus; float xx=dot(x,x); vec3 q=focus+(x-bend*xx)/max(1.-2.*dot(bend,x)+dot(bend,bend)*xx,1e-5); middle=vec3(1.); depth=level;
  for(int i=0;i<LEVELS;i++){
    vec3 s=2.*floor(q*.5+.5); q-=s; back[i]=s;
    if(i==level){ middle=vec3(q.x<0.?-1.:1.,q.y<0.?-1.:1.,q.z<0.?-1.:1.)+s; break; }
    q*=2./max(dot(q,q),1e-6);
  }
  vec4 whole=vec4(middle,1.);
  for(int i=LEVELS-1;i>=0;i--) if(i<level){ whole=invert(whole,2.); whole.xyz+=back[i]; }
  way=whole.z; whole.xyz-=focus; whole=invert(whole,1.); whole.xyz+=REPEAT; whole=invert(whole,1.);      // to where each turn is the last one, smaller
  float turn=floor(log(max(length(whole.xyz),1e-6))/TURN+.1357); whole*=exp(-TURN*turn); over=mod(turn,2.)>.5; if(over) whole.xyz=turnover(whole.xyz);
  whole=invert(whole,1.); whole.xyz-=REPEAT; whole=invert(whole,1.); whole.xyz+=focus;
  home=whole.xyz; whole.w=abs(whole.w); name=floor(whole.xyz/whole.w+.5); name.z+=floor(1./whole.w+.5)*.37;   // whole numbers, exactly, in this packing
  return outside(vec4(middle,1.));
}
float hash(vec3 p){ p=fract(p*vec3(.1031,.1030,.0973)); p+=dot(p,p.yxz+33.33); return fract((p.x+p.y)*p.z); }

vec3 chart(int k,vec2 uv,vec2 a,vec2 b){
  if(k==0) return textureGrad(map0,uv,a,b).rgb; if(k==1) return textureGrad(map1,uv,a,b).rgb; if(k==2) return textureGrad(map2,uv,a,b).rgb;
  if(k==3) return textureGrad(map3,uv,a,b).rgb; if(k==4) return textureGrad(map4,uv,a,b).rgb; if(k==5) return textureGrad(map5,uv,a,b).rgb;
  if(k==6) return textureGrad(map6,uv,a,b).rgb; if(k==7) return textureGrad(map7,uv,a,b).rgb; return textureGrad(night,uv,a,b).rgb; }
vec3 air(int k){ return k==0?vec3(.0):k==1?vec3(1.,.72,.38):k==2?vec3(.28,.58,1.):k==3?vec3(1.,.42,.26):k==4?vec3(1.,.8,.58):k==5?vec3(1.,.86,.6):k==6?vec3(.5,.88,1.):vec3(.3,.46,1.); }

float fibre(float x,float y){ float i=floor(x), f=x-i; f=f*f*(3.-2.*f); return mix(hash(vec3(i,y,1.7)),hash(vec3(i+1.,y,1.7)),f); }

// What the eye gets back from a world: p is where the ray met it, T how far along the ray that was, Z the same in unsqueezed space
vec3 shade(vec3 p,vec3 u,float T,float Z,float pix,float reach,float tiny,int level,bool main){
  vec3 name,home; bool over; float way; vec4 s=sphere(p,level,name,home,over,way); float hollow=s.w<0.?-1.:1.; s.w=abs(s.w); s.w*=rho*max(smoothstep(tiny,tiny*3.,s.w),.02);
  // The sphere is known exactly, so where the ray meets it can be too, however roughly we got here
  vec3 out0=p-s.xyz; float b=dot(out0,u), inside=b*b-dot(out0,out0)+s.w*s.w; if(inside>0.) p-=u*(b+hollow*sqrt(inside))*smoothstep(.3,.7,open);
  vec3 n=normalize(p-s.xyz); p=s.xyz+n*s.w; n*=hollow;
  float id=hash(name+7.3), id2=hash(name.zxy+31.7);
  int k=int(id*7.999);
  bool gate=abs(home.y-1.)+abs(home.z+1.)+abs(abs(home.x)-1.)<.1; k=gate?(home.x>0.?2:4):k==2?0:k==4?5:k;    // the two we go in between, every turn, are Earth and Jupiter, and no other world is
  // In the tunnel one world rules at a time, taking over from the last
  float at=way+(id2-.5)*1.5; int rule=at<reign.x?3:at<reign.y?4:at<reign.z?2:8;
  if(at<reign.w&&id2<.88) k=rule;
  // The planet's own axis, tilted its own way, turning slowly
  float ta=(id2-.5)*1.1, tb=id*6.283, tc=time*.05*(id2<.5?-1.:1.)+id*40.;
  if(gate) ta=k==2?1.734:1.059, tb=k==2?-1.761:-1.722, tc=(k==2?2.642:2.348)+(time-6.)*.02;       // Earth shows its cities
  vec3 up=normalize(vec3(sin(ta)*cos(tb),cos(ta),sin(ta)*sin(tb))), ex=normalize(cross(up,vec3(.31,.2,.93))), ez=cross(ex,up);
  ex=ex*cos(tc)+ez*sin(tc); ez=cross(ex,up); if(over) ex=turnover(ex), up=turnover(up), ez=turnover(ez);
  vec3 g=vec3(dot(n,ex),dot(n,up),dot(n,ez));
  float facing=max(dot(n,-u),0.), foot=pix*T/s.w; vec3 along=normalize(u-n*dot(u,n)+vec3(1e-5)), across=cross(n,along);
  along*=min(foot/max(facing,.08),.25)+(1.-open)*.2; across*=foot;
  vec3 ga=vec3(dot(along,ex),dot(along,up),dot(along,ez)), gb=vec3(dot(across,ex),dot(across,up),dot(across,ez));
  float c2=max(g.x*g.x+g.z*g.z,.004), c1=sqrt(c2);
  vec2 st=vec2(atan(g.z,-g.x)*.15915494+.5,asin(clamp(g.y,-1.,1.))*.31830989+.5);
  vec2 da=vec2((g.x*ga.z-g.z*ga.x)/c2*-.15915494,ga.y/c1*.31830989), db=vec2((g.x*gb.z-g.z*gb.x)/c2*-.15915494,gb.y/c1*.31830989);
  vec3 skin=chart(k,st,da,db), col=vec3(0.);
  if(open<1.){   // drawn out into silk: the map glows by itself, in fibres as fine as the eye can hold
    float a=atan(n.y,n.x)*s.w, w=max(foot*s.w,1e-4), y=floor(id*97.);
    float silk=mix(.5,fibre(a*70.,y),clamp(.012/w,0.,1.))*mix(.5,fibre(a*21.+3.,y+5.),clamp(.04/w,0.,1.))*4.;
    vec3 glowing=k==8?smoothstep(.015,.30,skin.g)*vec3(9.,4.7,1.3)*silk*silk+vec3(.003,.007,.022):skin*(.30+1.5*skin);
    col=glowing*mix(1.,mix(.35,1.,silk),1.-smoothstep(.02,.45,open))*(.15+.85*smoothstep(0.,.55,facing/length(n.xy)))*emit*smoothstep(front,front*1.4+.5,Z)*(.35+1.3*smoothstep(1.,14.,Z))*exp(-max(length(u.xy)*T-.7,0.)*1.1);
  }
  if(open>0.){
    if(k==8){ k=2; skin=chart(2,st,da,db); }                                       // Earth again, with a day side
    // Close up a map runs out of detail, so it is given its own, smaller
    float close=1.-smoothstep(.0008,.003,foot); if(close>0.&&main&&(k==0||k==3)){ vec2 q=st*vec2(9.,9.); vec3 W=vec3(.3,.5,.2);
      skin*=mix(1.,clamp(dot(chart(k,q,da*9.,db*9.),W)/max(dot(chart(k,q,vec2(.12,0.),vec2(0.,.12)),W),.02),.7,1.35),close*.45); }
    // Lit by the light deep inside, with soft shadows, and darkness where worlds crowd together
    vec3 L=lamp-p; float dist=length(L); L/=dist; float lit=dot(n,L), sun=1., ao=1.;
    if(main&&lit>-.35&&T<reach*2.4) for(int i=0;i<6;i++){   // its six neighbours are what stands in the way: no need on the dark side or deep in the haze
      vec3 e=vec3(i/2==0,i/2==1,i/2==2)*((i&1)==0?2.:-2.); vec4 o=outside(vec4(middle+e,1.)); if(o.w<0.) continue; o.w*=rho*smoothstep(tiny,tiny*3.,o.w); vec3 c=o.xyz-p; float D=length(c), t=dot(c,L);
      float miss=length(c-L*t)-o.w, soft=.05*s.w+.16*max(t,0.); sun*=1.-(1.-smoothstep(-soft,soft,miss))*smoothstep(0.,o.w*.4,t)*smoothstep(0.,dist*.2,dist-t);
      ao*=1.-.85*smoothstep(-.3,1.,dot(n,c)/D)*min(o.w*o.w/(D*D),1.);
    }
    vec3 beam=LIGHTCOLOR*power/(.42+dist*dist/(reach*reach));
    vec3 body=skin*(beam*smoothstep(-.06,.3,lit)*max(lit+.06,0.)*sun*(.45+.55*ao)+(LIGHTCOLOR*.007+vec3(.002,.003,.006))*ao);
    if(k==2){ vec3 city=textureGrad(night,st,da,db).rgb; body+=city*city*vec3(16.,8.5,3.2)*(1.-smoothstep(-.10,.10,lit))*ao; }
    // The light is behind most of them, so what shows is the edge it burns round
    float edge=1.-max(facing,min(sqrt(foot),.5)), against=max(dot(u,L),0.); body+=(air(k)*pow(edge,k==2?3.:5.)*.9+LIGHTCOLOR*pow(edge,12.)*2.6*against*clamp(.04/foot,0.,1.))*smoothstep(.55,1.,open)*beam*mix(.3,1.,sun)*smoothstep(-.8,.25,lit)*(.2+.8*against);
    body*=hollow<0.?.15:1.;                                                        // one world is turned inside out round all the others: keep it dark
    col=mix(col,body,smoothstep(0.,.7,open));
  }
  return col;
}

vec3 picture(vec3 ro,vec3 rd,vec2 uv){
  vec3 u=vec3(rd.xy,rd.z*squeeze); float stretch=1./length(u); u*=stretch;
  float zr=rd.z*stretch, pix=2.*lens.y/resolution.y*stretch;
  float T=.004+min(bore/max(length(u.xy),.02),5.);      // nothing blocks the middle of the tunnel
  Hit h=Hit(1e5,1e5,1.,0); bool hit=false; vec3 p=ro, pe=ro; float edge=1e3, whole=1., was=1e5, Te=0., Ze=0., Z=0.; int le=0;
  vec3 toward=light-ro; float reach=max(length(toward),1e-4); lamp=focus+toward*.16;   // the worlds are lit from a little beyond, so that those beside the light are half dark
  float far=mix(9.,reach*3.2,open);
  if(open<=0.&&front>59.) T=far+1.;                     // before the light arrives there is nothing to see
  for(int i=0;i<STEPS;i++){
    if(T>far) break;
    Z=T*zr; p=ro+u*T; vec2 m=u.xy*T; float tw=twist*Z, cs=cos(tw), sn=sin(tw); p.xy=ro.xy+mat2(cs,sn,-sn,cs)*m+vec2(curve,curve*.45)*Z*Z;
    float px=pix*T, tiny=max(smallest,px*3.);
    h=pack(p,tiny); if(h.d<px*.3&&h.r>px||(i==STEPS-1&&h.d<px*mix(50.,1.,open))){ hit=true; break; }
    if(h.d<edge*px){ edge=h.d/px; whole=min(h.r/px,1.); pe=p; le=h.level; Te=T; Ze=Z; }   // a world this ray only just missed, or one smaller than a pixel, covers part of it
    float stride=h.d>was?1.7:.95; was=h.d;                                             // moving away from the nearest world: longer strides are safe
    T+=max(h.go*stride,px*min(.6+.005*float(i*i),max(h.r/px*.5,.6)))/(1.+abs(zr)*(abs(curve*Z)*2.2+abs(twist)*length(m)));
  }
  if(!hit) T=max(T,far);                                // out of steps: whatever is there is lost in the haze
  vec3 col=hit?shade(p,u,T,Z,pix,reach,max(smallest,pix*T*3.),h.level,true):vec3(0.);
  if(edge<1.25&&(!hit||Te<T*.985)) col=mix(col,shade(pe,u,Te,Ze,pix,reach,max(smallest,pix*Te*3.),le,false),(1.-smoothstep(.3,1.25,edge))*.9*whole);
  // The far worlds sink into the haze the light makes, brightest towards the light
  float beside=length(cross(normalize(toward),u)), deep=min(T,far)/reach, veil=max(1.-exp(-pow(max(deep-.35,0.)*.75,1.6)),smoothstep(.7,1.,T/far));
  col=mix(col,LIGHTCOLOR*LIGHTCOLOR*(.004+.13/(1.+beside*beside*26.)),veil*smoothstep(0.,.8,open));
  col*=1.-.5*(1.-open)*exp(-pow((uv.y-.165)/.07,2.));   // a calmer strip under the words
  // The light itself, and the warm haze round it: how much of it this ray passes through
  float tc=dot(toward,u), off=sqrt(max(dot(toward,toward)-tc*tc,0.)+reach*reach*.00012), end=min(T,far);
  float haze=max(atan((end-tc)/(off+reach*.14))+atan(tc/off),0.)/off*reach;
  col+=LIGHTCOLOR*(haze*mix(.35,.12,open)+haze*haze*.16)*glow;
  col+=white*haze*haze*vec3(.06,.045,.031);
  return col;
}`;

export function* createInside() {
    const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(60, 1, 0.01, 100);
    const color = v => `vec3(${v.r.toFixed(4)},${v.g.toFixed(4)},${v.b.toFixed(4)})`;
    const maps = Object.fromEntries(planets.map((p, i) => ['map' + i, p.uniforms.map]));
    const view = screen({ trails: true, scale: SCALE, fragment: FRAGMENT.replaceAll('LIGHTCOLOR', color(LIGHT)), uniforms: {
        ...maps, night: planets[2].uniforms.night, focus: { value: FOCUS },
        bend: { value: new THREE.Vector3() }, light: { value: new THREE.Vector3() }, farW: { value: new THREE.Vector3() }, farM: { value: 1 },
        reign: { value: new THREE.Vector4() },
        ...Object.fromEntries(['rho', 'squeeze', 'curve', 'twist', 'smallest', 'power', 'glow', 'white', 'emit', 'time', 'open', 'bore', 'front'].map(k => [k, { value: 0 }])),
    } });
    scene.add(view.mesh);
    const u = view.uniforms, C = CUES.inside;
    const at = new THREE.Vector3(), aim = new THREE.Vector3(), x = new THREE.Vector3(), b = new THREE.Vector3();

    return {
        scene, camera,
        enter() {},
        update(t, dt, ctx) {
            const burst = smooth(C.open - .12, C.open + .06, t) * (1 - smooth(C.open + .06, C.open + .8, t));
            const open = smoother(C.worlds - 2.4, C.worlds + 2, t);
            // Down the tunnel, then straight in at the focus. 'turns' counts the times the same view has come back, each sooner than the last
            const left = 1 - ramp(C.open, C.worlds, t), since = Math.max(t - C.worlds - GATE, -2.6), turns = since * (.13 + .028 * since);
            const whole = Math.max(Math.floor(turns), 0), part = turns - whole;   // every turn is the same place, so we only ever need to draw the first
            const r = GATE_AT * Math.pow(TURN, -part);
            at.copy(REPEAT).multiplyScalar(-2 * r / (1 + r / 2)).add(FOCUS);
            x.copy(TUNNEL).setZ(mix(TUNNEL_END, TUNNEL.z, Math.pow(left, 1.6) * (1.6 - .6 * left)));
            at.lerpVectors(x, at, smoother(C.worlds - 2.33, C.worlds + 1.5, t));
            b.copy(REPEAT).multiplyScalar(mix(.01, 1, smooth(C.worlds - 2.2, C.worlds + 2, t))); u.bend.value.copy(b);
            const bb = b.lengthSq(); u.farW.value.copy(FOCUS).addScaledVector(b, -1 / bb); u.farM.value = 1 / bb;
            at.sub(FOCUS); const xx = at.lengthSq(), under = 1 + 2 * b.dot(at) + bb * xx; at.addScaledVector(b, xx).divideScalar(under).add(FOCUS);
            const dist = at.distanceTo(FOCUS);
            camera.position.copy(at); camera.fov = mix(74, 52 + 60 * Math.max(1 - camera.aspect, 0), open);   // wider on a tall screen, to keep both great worlds in it
            const light = u.light.value.copy(FOCUS).lerp(x.set(at.x, at.y, at.z + 6), 1 - open);   // straight ahead in the tunnel, and in the end at the focus
            aim.subVectors(light, at); aim.z /= Math.pow(TUNNEL_SQUEEZE, 1 - open); aim.add(at);   // where it appears to be while space is still squeezed
            camera.lookAt(aim);
            // Each turn is the last one upside down, so we roll half way round on the way to it
            const begin = Math.max(1 + turns / .25, 0), roll = turns < 0 ? .0875 * (begin * begin - 1) : part - .3 * Math.sin(part * 2 * Math.PI) / (2 * Math.PI);
            camera.rotateZ(.6 * (1 - smoother(C.open, C.worlds + 2.4, t)) - Math.PI * roll);
            camera.rotateY(-ctx.steer.x * .06); camera.rotateX(.11 * open + ctx.steer.y * .04);
            u.squeeze.value = Math.pow(TUNNEL_SQUEEZE, 1 - open); u.curve.value = .012 * (1 - open) * Math.sin(t * 1.3); u.twist.value = .10 * (1 - open);
            u.rho.value = mix(.78, .68, open); u.smallest.value = mix(.045, dist * (.055 + .05 * (1 - smooth(C.worlds, C.worlds + 1, t))), open); u.open.value = open; u.time.value = t;
            u.power.value = 2.4; u.glow.value = mix(.004, .0014, open) * smooth(.08, C.open - .05, t); u.white.value = smooth(C.white, C.end, t) + .05 * burst; u.emit.value = 1.5;
            u.reign.value.set(-5.9, -4.6, -3.2, t < C.worlds + .4 ? -1.4 : -1e3);   // the tunnel's worlds are behind us by then, and the repeat takes over
            u.bore.value = .3 * (1 - open);
            u.front.value = 60 * Math.pow(1 - ramp(C.open, C.open + .6, t), 3);   // the light rushes out along the walls to meet us
            view.trail = t < C.open ? 0 : Math.exp(-dt / TRAIL) * (1 - smooth(.3, 1, open));   // the worlds themselves are sharp
            view.draw(camera);
            ctx.look.flare.set(.5, .5, burst * 1.2);
            ctx.look.warp = .4 * smooth(C.open, C.open + 1, t) * (1 - open) + .5 * smooth(C.white, C.end, t);
            ctx.look.flash.set(6, 6, 6, smooth(C.end - .35, C.end - .03, t));
        },
        leave() {},
    };
}
