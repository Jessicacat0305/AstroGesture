// shaders.js — the GLSL that gives the app its film look, kept apart from the scene code.
// Lighting is done by hand in here: the Sun sits at the world origin, so the direction to
// the light is always -position. Brightness above 1.0 is what blooms.

// Value noise, used by the Sun's surface and corona.
export const NOISE = `
float h3(vec3 p){ p = fract(p * .3183099 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float vn(vec3 x){ vec3 i = floor(x), f = fract(x); f = f*f*(3.-2.*f);
  return mix(mix(mix(h3(i),h3(i+vec3(1,0,0)),f.x),mix(h3(i+vec3(0,1,0)),h3(i+vec3(1,1,0)),f.x),f.y),
             mix(mix(h3(i+vec3(0,0,1)),h3(i+vec3(1,0,1)),f.x),mix(h3(i+vec3(0,1,1)),h3(i+vec3(1,1,1)),f.x),f.y),f.z); }
float fbm(vec3 p){ float a=.5, s=0.; for(int i=0;i<5;i++){ s+=a*vn(p); p=p*2.03+7.1; a*=.5; } return s; }`;

// When the Sun gives way, a wave runs out from it and the orbits ring like strings. How far a point is lifted by it
export const RIPPLE = `uniform vec2 jolt;
float ripple(vec3 p){ if(jolt.x<=0.) return 0.; float r=length(p.xz), late=jolt.y-r/3400.; if(late<=0.) return 0.;
  return r*.03*jolt.x*smoothstep(0.,.05,late)*exp(-late*3.4)*sin(atan(p.z,p.x)*3.+late*24.); }`;

// Shared by everything spherical: passes world position and normal along.
export const VERT = `varying vec2 vUv; varying vec3 vWP, vWN, vON;
void main(){ vUv=uv; vON=normal; vWN=normalize(mat3(modelMatrix)*normal); vec4 w=modelMatrix*vec4(position,1.); vWP=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`;

// Planets and the Moon: soft terminator, city lights, clouds, ocean glint, ring shadow, hand light.
export const PLANET = `uniform sampler2D map, night, clouds, ringMap; uniform float time, flow, earth, atm, hasRing, ringIn, ringOut, handI, handR;
uniform vec3 glow, hand, ringN, center; uniform float molten; varying vec2 vUv; varying vec3 vWP, vWN, vON; ${NOISE}
// Lava: 0 = solid ground, a little = glowing cracks, 1 = liquid all over
vec3 lava(vec3 c, float k){
  float a=fbm(vON*3.4+time*.03), ridge=1.-abs(2.*fbm(vON*5.2+a*2.4-time*.02)-1.), hot=smoothstep(1.02-k*1.05,1.22-k*.95,ridge);
  vec3 crust=c*(1.-k*.85), melt=mix(vec3(1.5,.16,.015),vec3(4.6,2.1,.55),smoothstep(.35,1.,hot*(.55+.6*a)*(.6+k)));
  return mix(crust,melt,hot);
}
vec3 surf(vec2 uv){
  if(flow<.01) return texture2D(map,uv).rgb;
  float band=sin(uv.y*46.)+.5*sin(uv.y*101.+1.), p1=fract(time*.03), p2=fract(time*.03+.5);   // two overlapping phases: bands shear forever without smearing
  float w=abs(p1*2.-1.), s=.018*flow;
  vec2 wob=vec2(0.,sin(uv.x*90.+band*3.)*.0012*flow);
  return mix(texture2D(map,uv+wob+vec2(band*s*(p1-.5),0.)).rgb, texture2D(map,uv+wob+vec2(band*s*(p2-.5),0.)).rgb, w);
}
void main(){
  vec3 N=normalize(vWN), L=normalize(-vWP), V=normalize(cameraPosition-vWP);
  float d=dot(N,L), wrap=.02+.1*atm, day=clamp((d+wrap)/(1.+wrap),0.,1.);
  vec3 alb=surf(vUv), tint=mix(vec3(1.),vec3(1.,.5,.25),exp(-pow((d-.04)/.13,2.))*atm*.85);
  float sh=1.;
  if(hasRing>.5){ float den=dot(L,ringN), t=dot(center-vWP,ringN)/den; if(t>0.){ float r=length(vWP+L*t-center); float u=(r-ringIn)/(ringOut-ringIn);
    if(u>0.&&u<1.) sh=1.-.85*texture2D(ringMap,vec2(u,.5)).a; } }
  vec3 c=alb*day*tint*sh*1.45;
  if(earth>.5){
    vec3 H=normalize(L+V); float sea=smoothstep(.0,.06,alb.b-alb.r)*smoothstep(.35,.1,alb.r);
    c+=vec3(1.,.85,.65)*pow(max(dot(N,H),0.),38.)*sea*.22*step(0.,d);
    vec2 cu=vUv+vec2(time*.0012,0.);
    float cs=texture2D(clouds,cu+vec2(.004,.002)).a, cl=texture2D(clouds,cu).a;
    c*=1.-cs*.55*day;
    c+=texture2D(night,vUv).rgb*vec3(1.,.82,.55)*(1.-smoothstep(-.18,.06,d))*2.4*(1.-cl*.8);
    c=mix(c,vec3(1.15)*day*tint+vec3(.004,.006,.012),cl*.9);
  }
  float fr=pow(1.-max(dot(N,V),0.),3.5);
  c+=glow*fr*smoothstep(-.2,.5,d)*atm*.9;
  vec3 h=hand-vWP; float hl=handI*max(dot(N,normalize(h)),0.)/(1.+dot(h,h)/(handR*handR));
  c+=alb*vec3(1.,.72,.42)*hl*1.6;
  if(molten>0.) c=lava(c,molten);
  gl_FragColor=vec4(c+alb*.004,1.);
}`;

// Atmosphere shell outside a planet, fading on the night side.
export const HALO = `uniform vec3 glow; uniform float k; varying vec3 vWP, vWN;
void main(){ vec3 N=normalize(vWN), V=normalize(cameraPosition-vWP), L=normalize(-vWP);
 float f=clamp(abs(dot(N,V))/k,0.,1.), d=dot(N,L), day=smoothstep(-.35,.6,d);
 vec3 c=mix(vec3(.5,.2,.08),glow,smoothstep(-.2,.2,d));
 gl_FragColor=vec4(c*pow(f,3.)*day*.85,1.); }`;

// The Sun. Squeezed, it buckles: dents as if from fingers, and a skin that won't keep still.
export const SUN_V = `uniform float boil, crush; varying vec3 vON, vWP, vWN; ${NOISE}
float skin(vec3 n){ float k=clamp(crush,0.,1.);
 return 1.-4.*k*(1.-k)*.17*smoothstep(.46,.76,vn(n*1.8+vec3(3.1,boil*.012,7.7)))+k*(1.-k*.75)*.09*(vn(n*5.5+boil*.22)-.5); }
void main(){ vec3 n=normal, N=n; float r=skin(n); vON=n;
 if(crush>0.){ vec3 a=normalize(abs(n.y)<.9?vec3(-n.z,0.,n.x):vec3(0.,n.z,-n.y)), b=cross(n,a), p=normalize(n+a*.03), q=normalize(n+b*.03); N=normalize(cross(p*skin(p)-n*r,q*skin(q)-n*r)); }
 vWN=normalize(mat3(modelMatrix)*N); vec4 w=modelMatrix*vec4(position*r,1.); vWP=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`;

// Its boiling surface. The harder it is squeezed, the finer it boils and the hotter it burns: gold, white, then blue.
export const SUN = `uniform float boil, crush; uniform vec2 jolt; varying vec3 vON, vWP, vWN; ${NOISE}
void main(){ float k=clamp(crush,0.,1.); vec3 p=vON*(3.2+k*1.9); float t=boil*.07;
 vec3 q=vec3(fbm(p+t),fbm(p+vec3(5.2,1.3,-t)),fbm(p-vec3(2.8,t,4.1)));
 float n=fbm(p*1.6+q*2.6+t*.6), cell=vn(vON*46.+q*4.+boil*.25);
 float v=smoothstep(.28,.72,n)+(cell-.5)*.16, mu=max(dot(normalize(vWN),normalize(cameraPosition-vWP)),0.);
 vec3 c=mix(vec3(.34,.035,.004),vec3(1.5,.36,.045),smoothstep(0.,.6,v)); c=mix(c,vec3(3.4,1.9,.62),smoothstep(.55,1.1,v));
 c*=mix(.5,1.15,pow(mu,.6)); c+=vec3(1.6,.42,.07)*pow(1.-mu,3.);
 if(crush>0.){ float h=smoothstep(.1,.95,k);
  vec3 dark=mix(vec3(.5,.06,.006),vec3(.10,.24,.95),h), hot=mix(vec3(3.8,2.,.6),vec3(3.6,4.6,6.6),h);
  vec3 s=mix(dark,hot,smoothstep(.12,1.05,v))*mix(.4,1.2,pow(mu,.7))+mix(vec3(1.6,.42,.07),vec3(.9,1.6,3.6),h)*pow(1.-mu,2.4);
  c=mix(c,s,smoothstep(0.,.2,k))*(1.+jolt.x*.8*exp(-jolt.y*7.)); }
 gl_FragColor=vec4(c,1.); }`;

// The Sun's streaming corona, drawn on a plane that always faces the camera.
export const CORONA_SPREAD = 1.9;   // squeezed, it reaches this many times further out compared with the Sun
export const CORONA = `uniform float time, boil, crush; uniform vec2 jolt; varying vec2 vUv; ${NOISE}
void main(){ float k=clamp(crush,0.,1.), R=.2/mix(1.,${CORONA_SPREAD.toFixed(2)},k); vec2 p=(vUv-.5)*2.; float r=length(p); if(r>1.) discard; vec2 a=p/max(r,1e-4); float o=max(r-R,0.)/(1.-R);
 float flow=mix(-1.,1.7,k);   // squeezed, it streams inwards instead of out
 float s=fbm(vec3(a*3.4,boil*.05+r*1.1*flow)), f=fbm(vec3(a*8.,boil*.09+r*2.4*flow));
 float ray=pow(s,2.2)*1.9+pow(f,3.)*1.3;
 float g=exp(-o*15.)*1.1+exp(-o*6.5)*.42*ray;
 g*=smoothstep(1.,.45,r)*smoothstep(R*mix(.9,.8,k),R*mix(1.,.94,k),r);
 vec3 tint=mix(vec3(1.,.24,.04),vec3(1.5,.85,.42),exp(-o*9.)); tint=mix(tint,vec3(.32,.6,1.5)+exp(-o*12.)*vec3(.5,.6,.7),smoothstep(.3,1.,k));
 gl_FragColor=vec4(tint*g*(1.+k*.5+jolt.x*1.8*exp(-jolt.y*6.)),1.); }`;

// Asteroids. The vertex shader pushes them out of the way of your hand, and spirals them into the Sun as you crush it.
export const ROCK_V = `attribute float seed; uniform vec3 hand; uniform float handI, handR, time, pull; varying vec3 vN, vWP; varying float vS, vHeat; ${RIPPLE}
void main(){ vec4 w=modelMatrix*instanceMatrix*vec4(0.,0.,0.,1.); float big=1.; vHeat=0.;
 if(pull>0.){ float go=clamp((pull-seed*.8)/.62,0.,1.), r=length(w.xz), to=mix(r,14.,go*go*go), turn=1.15*log(r/to), c=cos(turn), s=sin(turn);   // each lets go at its own moment
  w.xyz=vec3(w.x*c+w.z*s,w.y,w.z*c-w.x*s)*(to/r); big=1.-smoothstep(.9,1.,go); vHeat=smoothstep(620.,60.,to)*step(1e-4,go); }
 w.y+=ripple(w.xyz);
 vec3 d=w.xyz-hand; float l=length(d); w.xyz+=normalize(d+1e-3)*handI*handR*.75*exp(-l*l/(handR*handR));   // your hand parts the belt
 float a=time*(.2+seed), c=cos(a), s=sin(a); mat3 R=mat3(c,0.,s,0.,1.,0.,-s,0.,c);
 mat3 M=mat3(modelMatrix*instanceMatrix); vec3 q=M*(R*position)*big; vN=normalize(M*(R*normal)); vWP=w.xyz+q; vS=seed; gl_Position=projectionMatrix*viewMatrix*vec4(vWP,1.); }`;

export const ROCK_F = `uniform vec3 hand; uniform float handI, handR, rockDim; varying vec3 vN, vWP; varying float vS, vHeat;
void main(){ vec3 N=normalize(cross(dFdx(vWP),dFdy(vWP))); float d=max(dot(N,normalize(-vWP)),0.); vec3 h=hand-vWP;
 vec3 alb=mix(vec3(.2,.16,.13),vec3(.34,.28,.22),vS);
 gl_FragColor=vec4(alb*d*1.1+alb*vec3(1.,.7,.4)*handI*max(dot(N,normalize(h)),0.)/(1.+dot(h,h)/(handR*handR))*3.+alb*.012,1.)*vec4(vec3(rockDim),1.);
 if(vHeat>0.) gl_FragColor.rgb+=mix(vec3(1.5,.36,.05),vec3(1.7,2.,2.8),vHeat*vHeat)*vHeat; }`;   // white-hot by the time they arrive

// Saturn's rings, with the planet's shadow falling across them.
export const RING = `uniform sampler2D ringMap; uniform vec3 center; uniform float R; varying vec2 vUv; varying vec3 vWP;
          void main(){ vec4 t=texture2D(ringMap,vUv); vec3 L=normalize(-vWP), V=normalize(cameraPosition-vWP), o=vWP-center; float b=dot(o,L), m=length(o-L*b);
          float sh=b<0.?smoothstep(R*.96,R*1.03,m):1.; float fwd=pow(max(dot(-L,V),0.),6.);
          gl_FragColor=vec4(t.rgb*sh*(1.15+fwd*2.2)+t.rgb*.01,t.a); }`;

// The last pass over the picture: warp blur while flying, lens flare, film tone curve, vignette,
// grain and letterbox. It also converts to sRGB, so nothing may run after it.
export const GRADE = `uniform sampler2D tDiffuse; uniform float time,warp,bars,aspect,grain,fade,earthLook; uniform vec3 sun,passage,passageTint,pinch; uniform vec4 flash,shock; uniform sampler2D held; uniform float hold,exposure,drain; varying vec2 vUv;
float h(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453); }
float cloud(vec2 p,float period){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
 vec2 a=vec2(mod(i.x,period),i.y),b=vec2(mod(i.x+1.,period),i.y),y=vec2(0,1);
 return mix(mix(h(a),h(b),f.x),mix(h(a+y),h(b+y),f.x),f.y); }
void main(){ vec2 c=vUv-.5; float r2=dot(c,c), ring=0.; vec3 col=vec3(0.);
 if(pinch.z>0.){ vec2 d=(vUv-pinch.xy)*vec2(aspect,1.); float r=length(d); c-=(vUv-pinch.xy)*pinch.z*smoothstep(0.,.16,r)/(r*r*22.+.35); }   // light bent towards a heavy point
 if(shock.w>0.){ vec2 d=(vUv-shock.xy)*vec2(aspect,1.); float r=length(d)+1e-4, x=(r-shock.z)/(.03+shock.z*.10); vec2 e=min(vUv,1.-vUv); ring=exp(-x*x)*shock.w; c+=d/r/vec2(aspect,1.)*ring*x*-.09*smoothstep(0.,.06,r)*smoothstep(0.,.08,min(e.x,e.y)); }   // still at the edges, where there is nothing further out to bend in
 float ca=.0016*r2+warp*.006+ring*.02;   // the lens parts the colours a little towards the edges: less than the width of a line, or one line would look like three
 if(warp>.004){ float j=h(vUv+time)*.06; for(int i=0;i<12;i++){ float k=1.-warp*.2*(float(i)/12.+j)*smoothstep(.0,.35,r2+.05); vec2 u=.5+c*k;
   col+=vec3(texture2D(tDiffuse,.5+(u-.5)*(1.+ca)).r,texture2D(tDiffuse,u).g,texture2D(tDiffuse,.5+(u-.5)*(1.-ca)).b); } col/=12.; }
 else col=vec3(texture2D(tDiffuse,.5+c*(1.+ca)).r,texture2D(tDiffuse,.5+c).g,texture2D(tDiffuse,.5+c*(1.-ca)).b);
 if(hold>0.) col=mix(col,texture2D(held,vUv).rgb,hold);
 col*=exposure;
 vec2 s=(vUv-sun.xy)*vec2(aspect,1.);   // anamorphic streak + one soft ghost
 col+=sun.z*((exp(-abs(s.y)*420.)*.4+exp(-abs(s.y)*90.)*.1)*exp(-abs(s.x)*3.6)*vec3(.2,.4,1.)+exp(-dot(s,s)*22.)*vec3(1.,.45,.16)*.05);
 vec2 g=(vUv-(1.-sun.xy))*vec2(aspect,1.); col+=sun.z*smoothstep(.10,.04,length(g))*vec3(.08,.16,.22)*.04;
 if(passage.x>.001){
   vec2 ray=c*vec2(aspect,1.);
   float radius=length(ray), angle=atan(ray.y,ray.x)*.15915494+.5;
   float travel=log(radius+.045)*7.-time*8.;
   float wisps=cloud(vec2(angle*48.,travel),48.)*.68
       +cloud(vec2(angle*96.+17.4,travel*2.05+17.4),96.)*.32;
   float banks=cloud(ray*4.3+vec2(time*.61,time*1.28),256.);
   float textureMask=passage.y*passage.z;
   float edge=smoothstep(.10,.63,radius);
   vec3 fog=passageTint*(1.0+textureMask*((wisps-.5)*1.7*smoothstep(.018,.14,radius)+banks*.72-.13));
   float coverage=mix(passage.x,1.-pow(1.-passage.x,1.+1.15*edge+wisps*.7),textureMask);
   col=mix(col,fog,coverage);
 }
 col=mix(col,flash.rgb,flash.a);
 col=1.-exp(-col*1.15);                                         // filmic shoulder that lets hot orange roll to white
 float lum=dot(col,vec3(.21,.72,.07)); col=mix(col,col*vec3(.93,1.,1.1),(1.-lum)*.35);
 col=mix(col,vec3(lum),drain);
 if(earthLook>.001){
   vec3 contrast=pow(max(col,vec3(0.)),vec3(1.12))*1.07;
   float luma=dot(contrast,vec3(.2126,.7152,.0722));
   col=mix(col,max(vec3(0.),mix(vec3(luma),contrast,1.19)),earthLook);
 }
 col*=1.-r2*.75;
 col=mix(col*12.92,1.055*pow(max(col,vec3(0.)),vec3(1./2.4))-.055,step(.0031308,col));
 col+=(h(vUv*vec2(aspect,1.)*900.+fract(time)*61.)-.5)*.035*grain;
 col*=step(bars*.085,min(vUv.y,1.-vUv.y));
 gl_FragColor=vec4(col*fade,1.); }`;
