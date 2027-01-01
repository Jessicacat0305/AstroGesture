// The Sun: you hover over the photosphere, the layer that gives off the light we see
import * as THREE from 'three';
import { direction } from './detail.js';
import { buildSky } from './sky.js';

const SUNSPOT = new THREE.Vector3(115, -80, -270), CLOUD_DEPTH = 80;
const PROMINENCE = 0.52;   // which way the prominence stands (radians round from straight ahead); the sky shader draws it there


// Hovering just above the Sun. Below: the photosphere, a floor of churning granules split by dark lanes,
// with a sunspot. On the horizon: a fringe of spicules (thin jets), and a prominence arching up into the dark.
const SKY = `
uniform float cloudDepth;
uniform vec3 stormCenter;
vec2 granuleHash(vec2 p) { return vec2(hash21(p), hash21(p+17.31)); }
// Bright cells of rising gas parted by thin dark lanes where it sinks again. 0..1, brightest in each cell's middle.
float granules(vec2 p, float t) {
    p+=vec2(hills(p*.55+3.1),hills(p*.55+8.7))*.9+vec2(noise2(p*1.7+1.3),noise2(p*1.7+5.9))*.35;   // bend the cells so they aren't tiles
    vec2 i=floor(p), f=fract(p);
    float d1=8., d2=8., id=0.;
    for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++) {
        vec2 g=vec2(float(x),float(y)), h=granuleHash(i+g);
        vec2 o=g+.5+.36*sin(t*.58+6.2831*h)-f;
        float d=dot(o,o);
        if(d<d1) { d2=d1; d1=d; id=h.x; } else if(d<d2) d2=d;
    }
    // Brightest where the gas wells up in a cell's middle, fading into the dark lanes at its edges
    float rise=pow(smoothstep(.0,.6,sqrt(d2)-sqrt(d1)),.75);
    return rise*(.6+.4*id)*(.74+.52*noise2(p*3.1+t*.27));
}
// A sunspot: a dark core, and a lighter rim of fibres running outward
float spot(vec2 point, vec2 centre, float size) {
    vec2 d=(point-centre)/size;
    float r=length(d), fibres=noise2(vec2(atan(d.y,d.x)*11.,r*1.5));
    float umbra=1.-smoothstep(.34,.46,r+fibres*.06);
    float penumbra=1.-smoothstep(.8,1.06,r+fibres*.16);
    return mix(1.,mix(.34+.3*fibres,.05,umbra),penumbra);
}
vec3 worldSky(vec3 ray, float angle) {
    float h=max(ray.y,0.), az=atan(ray.x,-ray.z);
    // Above: black, glowing red near the horizon (the chromosphere) and a faint warm corona higher up
    vec3 col=vec3(.003,.0015,.002)+vec3(.42,.05,.015)*exp(-h*34.)+vec3(.07,.022,.009)*exp(-h*4.);
    float streamers=noise2(vec2(az*3.,2.))*noise2(vec2(az*7.,9.));
    col+=vec3(.05,.022,.012)*streamers*exp(-h*2.2)*smoothstep(.0,.1,h);
    // Spicules: a fringe of thin jets along the horizon, each its own height
    float tall=.006+.02*pow(noise2(vec2(az*55.,4.)+time*.02),2.);
    float jets=pow(noise2(vec2(az*260.,time*.04)),3.)*noise2(vec2(az*90.+3.,time*.03))*smoothstep(.3,.75,noise2(vec2(az*9.,6.)));
    col+=vec3(1.1,.16,.05)*jets*(1.-smoothstep(.0,tall,h))*2.2;
    // Magnetic loops carry hot plasma. The main arch rises, leans and slowly twists.
    for(int i=0;i<3;i++){
        float k=float(i);
        float centre=i==0?.52:i==1?-.26:.12;
        float width=i==0?.21:i==1?.105:.084;
        float u=(az-centre)/width;
        if(abs(u)>1.25)continue;
        float foot=sqrt(max(0.,1.-u*u));
        float rise=i==0?.165+.026*sin(time*.41):.062+.014*sin(time*.43+k);
        float twist=sin(time*.63+u*3.+k)*.011+u*.018*sin(time*.28+k);
        float top=(rise+twist+(noise2(vec2(u*3.,1.7))-.5)*.022)*foot;
        float strand=(h-top)/mix(.008,.016,step(k,.0));
        float threads=pow(noise2(vec2(u*26.,strand*2.2-time*.43+k)),1.5);
        float body=exp(-strand*strand), core=exp(-strand*strand*6.7);
        float ends=1.-smoothstep(.89,1.19,abs(u));
        float branch=exp(-pow((h-top*.78-u*.012)/.004,2.))*foot;
        float stream=clamp(acos(clamp(-u,-1.,1.))*.31831,0.,1.);
        float plasma=pow(.5+.5*cos(stream*30.-time*3.8+k*3.4),24.);
        float returnFlow=pow(.5+.5*cos(stream*24.+time*3.1+k),29.);
        float sparks=(plasma*core+returnFlow*branch)*foot;
        vec3 glow=vec3(1.65,.28,.071);
        float strength=i==0?1.:.32;
        col+=glow*ends*(strength*(body*(.20+.65*threads)+core*.37+branch*.3)+sparks*.91);
    }
    if(ray.y<.01) {
        float down=max(-ray.y,.006);
        vec2 point=cameraPosition.xz+ray.xz*(cloudDepth+cameraPosition.y)/down;
        vec2 q=point/34.;
        float fine=clamp(length(fwidth(q))*1.1-.12,0.,1.);   // far away the cells blur into an even glow instead of shimmering
        float b=mix(granules(q,time),.5,fine);
        b*=.8+.4*hills(point*.0024);                         // larger patches of brighter and dimmer cells
        float sp=spot(point,stormCenter.xz,170.)*spot(point,stormCenter.xz+vec2(205.,100.),70.);
        b*=sp;
        vec3 photo=mix(vec3(.1,.01,.001),vec3(2.2,.42,.04),b)+vec3(.5,.18,.02)*b*b*b;
        photo*=mix(.08,1.,smoothstep(.0,.4,sp));             // the spot's core is nearly black
        // Towards the horizon you see higher, cooler gas, so it darkens and reddens
        float limb=smoothstep(.0,.28,down);
        photo*=mix(vec3(.55,.24,.12),vec3(1.),limb);
        photo=mix(photo,vec3(.55,.08,.02),exp(-down*60.)*.85);
        // A flare lights short ribbons at the edge of the sunspot.
        float cycle=mod(time+1.9,18.);
        float flare=smoothstep(2.8,4.4,cycle)*(1.-smoothstep(5.0,8.2,cycle));
        vec2 eruption=(point-stormCenter.xz-vec2(-97.,30.))/vec2(85.,38.);
        float radius=length(eruption);
        if(radius<2.3){
            float x=eruption.x;
            float ribbon=.15*sin(x*5.3+time*.41)+.30*x*x-.40*x;
            float ends=1.-smoothstep(.34,1.3,abs(x));
            float core=exp(-pow((eruption.y-ribbon)*8.3,2.));
            float fork=exp(-pow((eruption.y-ribbon+.37+.14*x)*7.2,2.))*ends;
            float halo=exp(-pow((eruption.y-ribbon+.09)*2.5,2.))*.21;
            float knots=.41+.59*noise2(eruption*8.4+time*.42);
            photo+=flare*vec3(3.82,1.34,.27)*(core+.62*fork+halo)*knots*ends;
        }
        col=mix(col,photo,1.-smoothstep(-.016,-.004,ray.y));
    }
    return col;
}
`;

export default {
    kind: 8, clouds: true, caption: 'Above the Sun', detail: 'Each bright grain is a bubble of hot gas about as wide as France.', tint: 0xff9a3c,
    readings: ['About 5,500 °C at the surface', 'About 28 times your Earth weight', 'None. Glowing hydrogen and helium', 'About 25 Earth days at its equator'],
    sun: new THREE.Vector3(0, -1, 0), sunSize: 0, pitch: -.12, minPitch: -.95, height: 0, way: { from: 1500, glide: 1.1, eye: 60, air: { lit: [2.2, 1.05, .34], deep: [1.3, .46, .10] } }, fov: 53,
    build(world) {
        world.landmarks.length = 0;   // the Sun is not in its own sky
        const sky = buildSky(world, SKY, { cloudDepth: { value: CLOUD_DEPTH }, stormCenter: { value: SUNSPOT } });
        world.landmarks.push(
            { name: 'Sunspot', note: 'Cooler and darker, where magnetism holds back the heat', position: SUNSPOT },
            { name: 'Prominence', note: 'A loop of glowing gas, many times wider than Earth', direction: direction(PROMINENCE, .17) },
            { name: 'Spicules', note: 'Jets of gas shooting up from the surface', direction: direction(-.45, .012) },
        );
        return { sky };
    },
};
