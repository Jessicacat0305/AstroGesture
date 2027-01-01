// shaders.js — the GLSL that more than one file uses, and the last pass that gives the app its film look.
// Lighting is done by hand: the Sun sits at the world origin, so the direction to the light is always
// -position. Brightness above 1.0 is what blooms.

// Value noise
export const NOISE = `
float h3(vec3 p){ p = fract(p * .3183099 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float vn(vec3 x){ vec3 i = floor(x), f = fract(x); f = f*f*(3.-2.*f);
  return mix(mix(mix(h3(i),h3(i+vec3(1,0,0)),f.x),mix(h3(i+vec3(0,1,0)),h3(i+vec3(1,1,0)),f.x),f.y),
             mix(mix(h3(i+vec3(0,0,1)),h3(i+vec3(1,0,1)),f.x),mix(h3(i+vec3(0,1,1)),h3(i+vec3(1,1,1)),f.x),f.y),f.z); }
float fbm(vec3 p){ float a=.5, s=0.; for(int i=0;i<5;i++){ s+=a*vn(p); p=p*2.03+7.1; a*=.5; } return s; }`;

// Before a graphics card can use a shader its compiler likes to write every round of a short loop out in full. The picture is no quicker for it, but
// the first visit is slower: with a planet's shader it can take twice as long. It can't when it doesn't know how many rounds there are. (Nobody ever sets `nought`, so it is 0.)
export const brief = glsl => 'uniform int nought;\n' + glsl.replace(/(for\(int \w+=\d+;\w+<=?[^;]+)/g, '$1+nought');

// When the Sun gives way, a wave runs out from it and the orbits ring like strings. How far a point is lifted by it
export const RIPPLE = `uniform vec2 jolt;
float ripple(vec3 p){ if(jolt.x<=0.) return 0.; float r=length(p.xz), late=jolt.y-r/3400.; if(late<=0.) return 0.;
  return r*.03*jolt.x*smoothstep(0.,.05,late)*exp(-late*3.4)*sin(atan(p.z,p.x)*3.+late*24.); }`;

// Shared by everything spherical: passes world position and normal along.
export const VERT = `varying vec2 vUv; varying vec3 vWP, vWN, vON;
void main(){ vUv=uv; vON=normal; vWN=normalize(mat3(modelMatrix)*normal); vec4 w=modelMatrix*vec4(position,1.); vWP=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`;

// The last pass over the picture: the stretch at the edges when something hits, lens flare, film tone curve, vignette,
// grain and letterbox. It also converts to sRGB, so nothing may run after it.
export const GRADE = `uniform sampler2D tDiffuse,glow; uniform float time,warp,bars,over,aspect,grain,fade,earthLook,cover,veiled,grown; uniform vec3 sun,coverTint,pinch; uniform vec4 flash,shock,blaze; uniform vec2 ahead; uniform sampler2D held,handLight,handBend,veil; uniform vec4 handBox; uniform float hold,exposure,drain; varying vec2 vUv;
vec3 seen(vec2 p){ return texture2D(tDiffuse,p).rgb+texture2D(glow,p).rgb; }
float h(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453); }
float cloud(vec2 p,float period){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
 vec2 a=vec2(mod(i.x,period),i.y),b=vec2(mod(i.x+1.,period),i.y),y=vec2(0,1);
 return mix(mix(h(a),h(b),f.x),mix(h(a+y),h(b+y),f.x),f.y); }
void main(){ vec2 c=vUv-.5; float r2=dot(c,c), ring=0.; vec3 col=vec3(0.);
 if(pinch.z>0.){ vec2 d=(vUv-pinch.xy)*vec2(aspect,1.); float r=length(d); c-=(vUv-pinch.xy)*pinch.z*smoothstep(0.,.16,r)/(r*r*22.+.35); }   // light bent towards a heavy point
 if(shock.w>0.){ vec2 d=(vUv-shock.xy)*vec2(aspect,1.); float r=length(d)+1e-4, x=(r-shock.z)/(.03+shock.z*.10); vec2 e=min(vUv,1.-vUv); ring=exp(-x*x)*shock.w; c+=d/r/vec2(aspect,1.)*ring*x*-.09*smoothstep(0.,.06,r)*smoothstep(0.,.08,min(e.x,e.y)); }   // still at the edges, where there is nothing further out to bend in
 // your hand (js/hand.js)
 vec4 palm=vec4(0.); if(handBox.z>0.){ vec2 q=(vUv-handBox.xy)*handBox.zw; if(max(abs(q.x-.5),abs(q.y-.5))<.5){ palm=texture2D(handLight,q); c+=texture2D(handBend,q).rg; } }

 // The edges of the picture are drawn outwards when the Sun gives way, and in the film. The middle stays sharp, and each
 // colour is drawn out a little further than the last, so what smears is light and not mud
 float ca=.0016*r2+ring*.02;   // the lens parts the colours a little towards the edges: less than the width of a line, or one line would look like three
 col=vec3(seen(.5+c*(1.+ca)).r,seen(.5+c).g,seen(.5+c*(1.-ca)).b);
 if(warp>.004){ float j=h(vUv+fract(time)), reach=warp*.34*smoothstep(0.,.40,r2); vec3 sum=vec3(0.), all=vec3(0.);
  for(int i=0;i<12;i++){ float k=(float(i)+j)/12.; vec3 w=(1.-k*.7)*(1.+vec3(.5,0.,-.5)*(1.-2.*k)); sum+=w*seen(.5+c*(1.-reach*k)); all+=w; }
  col=mix(col,sum/all,min(warp*12.,1.)); }
 if(hold>0.){ vec2 p=ahead+(vUv-ahead)/grown, e=min(p,1.-p); col=mix(col,texture2D(held,p).rgb,hold*(grown==1.?1.:smoothstep(0.,.08,min(e.x,e.y)))); }
 if(veiled>0.){ vec2 p=.5+c, e=.8/vec2(textureSize(veil,0)), f=vec2(e.x,-e.y); vec4 v=(texture2D(veil,p+e)+texture2D(veil,p-e)+texture2D(veil,p+f)+texture2D(veil,p-f))*.25; col=col*(1.-v.a)+v.rgb; }   // the cloud you go through on your way down (js/landings/way.js)
 col=col*(1.-palm.a)+palm.rgb;
 // Your hand reaches out over the letterbox. So does a constellation: it brings black bars of its own, which lie behind it (js/atlas/figures.js)
 float shut=1.-step(bars*.085,min(vUv.y,1.-vUv.y)); col=mix(col,palm.rgb,shut*(1.-over)); float dark=shut*(1.-min(1.,palm.a+dot(palm.rgb,vec3(4.))+over*dot(col,vec3(12.))));
 col*=exposure;
 vec2 s=(vUv-sun.xy)*vec2(aspect,1.); float dim=sun.z*max(0.,1.-dot(col,vec3(.4)));   // the lens: a short, fine streak that goes from warm to cool. Never over what is already bright
 col+=dim*exp(-abs(s.y)*620.)*exp(-abs(s.x)*8.)*mix(vec3(.16,.08,.03),vec3(.03,.05,.10),smoothstep(.05,.30,abs(s.x)));
 // The air you hit glows at the edges of the picture, and streams off your hand
 if(blaze.a>.003){ vec2 way=(vUv-ahead)*vec2(aspect,1.); float r=length(way), turn=atan(way.y,way.x)*.15915494+.5, run=log(r+.06)*2.6-time*7.;
  float fine=cloud(vec2(turn*360.,run),360.), broad=cloud(vec2(turn*52.+9.,run*.6),52.), edge=smoothstep(.34,1.12,r), fire=edge*edge*(.05+.50*broad*broad)+edge*pow(fine*.62+broad*.38,5.)*1.9+.45*pow(edge,5.), wake=0.;
  if(handBox.z>0.){ float j=h(vUv+fract(time)); for(int i=0;i<12;i++){ float k=(float(i)+j)/12.; vec2 q=(ahead+(vUv-ahead)*(1.-k*.46)-handBox.xy)*handBox.zw; if(max(abs(q.x-.5),abs(q.y-.5))<.5) wake=max(wake,smoothstep(.2,.9,texture2D(handLight,q).a)*(1.-k)); }
   fire=fire*(1.-.75*palm.a)+wake*wake*(.16+2.1*fine*fine*broad+.45*broad)*(1.-palm.a); }
  col+=blaze.rgb*blaze.a*fire*mix(vec3(1.,.66,.52),vec3(1.1,1.1,1.1),min(fire*1.4,1.)); }
 if(cover>0.) col=mix(col,coverTint,cover);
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
 col*=1.-dark;
 gl_FragColor=vec4(col*fade,1.); }`;
