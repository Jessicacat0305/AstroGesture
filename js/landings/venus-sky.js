// The lid of Venus: cloud from one horizon to the other, twenty kilometres thick, which runs round the whole planet in four days. The Sun is no more than a brighter place in it
import { buildSky } from './sky.js';

// The light is the same wherever you look from, so the ground (js/landings/venus.js) uses `air` too. fire: which way Maat Mons lies, and how brightly it burns
const SKY = `
vec3 worldSky(vec3 ray,float angle){ float h=max(ray.y,0.); vec3 col=air(ray,angle); vec2 p=ray.xz/(h*.82+.115), run=vec2(time*.050,time*.021);
  vec2 q=vec2(p.x*.80+p.y*.60,p.y*.80-p.x*.60)*vec2(.42,.86)+run; vec2 w=vec2(hills(q*.8+3.),hills(q*.9+17.)); q+=(w-.5)*1.7;
  float big=hills(q), sun_=hills(q+vec2(.10,-.16)), thin=noise2(q*vec2(3.1,7.)+w*6.-run*3.)*.6+noise2(q*vec2(7.,17.)+w*9.-run*5.)*.4, high=smoothstep(.015,.20,h);
  // Straight above you it is near, and you see what it is made of
  float over=smoothstep(.08,.55,h), fine=over>0.?noise2(q*3.3+w*4.7+thin*1.3-run)*.50+noise2(q*vec2(8.,19.)+w*13.-run*6.)*.24+noise2(q*vec2(19.,41.)+w*24.-run*9.)*.16+noise2(q*vec2(41.,83.)+w*40.-run*15.)*.10:.5;
  float body=big*.80+thin*.20+(fine-.5)*.85*over, edge=clamp((big-sun_)*3.4,-.6,.9), glow=exp(-angle*angle*1.5);
  float shade=.42+1.25*(1.-smoothstep(.30,.70,body))+edge*.60; col*=mix(1.,shade,high); col=mix(col,col*vec3(.60,.62,.80),high*smoothstep(.46,.72,body));
  col+=vec3(.70,.25,.035)*glow*high*(1.-smoothstep(.10,.62,body))*.85;
  // What burns below lights it from underneath
  if(fire.w>.004){ col*=mix(vec3(1.),vec3(.46,.24,.17),min(1.,fire.w)); float a=dot(ray,fire.xyz), d=acos(clamp(a,-1.,1.)); vec2 e=vec2(d,max(0.,ray.y-fire.y)); col+=vec3(1.30,.115,.007)*fire.w*(.30+1.5*smoothstep(.36,.70,body)+.9*max(0.,edge))*(exp(-d*d*13.)*.85+exp(-d*2.8)*.46)*smoothstep(.0,.12,h); }
  return col; }`;

// look: what the air is like, as GLSL
export const venusSky = (world, look, more) => buildSky(world, look.replace(/\bsun\b/g, 'sunDir') + SKY, more);
