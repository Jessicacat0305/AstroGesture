// sun-touch.js — what your finger does on the Sun. It pulls a thread of plasma up out of the surface, which rains back down when you let it go.
// Hold it still and the field under it winds up until it snaps: a flare.

import * as THREE from 'three';
import { clamp, damp, reducedMotion } from '../helpers.js';
import { listed } from './bake.js';
import { smooth } from './detail.js';
import { DEPTH, groundY, ROUND } from './sun-floor.js';
import { FIRE, measure, threads } from './sun-plasma.js';

const POINTS = 192, FINER = 3;               // how many places of your finger's way it remembers, and how many pieces of thread there are between two
const APART = .016, OFTEN = 60, FAR = 1000;  // how far apart they are at least, as a share of their distance, and how many there are in a second at most, on any screen; and how far away you draw at the most, which is where you draw in the sky
const LIFT = .075;                           // how high it rises, as a share of its distance
const KEEP = 9, FALL = 3.4;                  // seconds before a thread rains down by itself, and how long that takes
const REST = .22, WIND = 1.15, FLARE = 11, AGAIN = 7;   // seconds: held still until it starts to wind, how long it winds, how long the flare lasts, and how long until the next can start

// The way your finger went, in two rows. First where each place is, and how long it has been there. Then how bright it is, how hard it rains, and how wide the bundle is there
const WAY = `
uniform highp sampler2D way; uniform float time;
vec4 at(int i,int row){ return texelFetch(way,ivec2((i+${POINTS})%${POINTS},row),0); }
vec3 along(int i,float f){ vec3 b=at(i,0).xyz, c=at(i+1,0).xyz, a=at(i-1,1).z>0.?at(i-1,0).xyz:b*2.-c, d=at(i+2,1).z>0.?at(i+2,0).xyz:c*2.-b; return .5*(2.*b+(c-a)*f+(2.*a-5.*b+4.*c-d)*f*f+(3.*b-a-3.*c+d)*f*f*f); }
`;
const ROPE_VERTEX = `
attribute vec4 seed; varying vec4 vAt; varying vec2 vLook; varying float vBody; ${WAY}
void main(){ float u=position.x*${POINTS}.; int i=int(min(floor(u+1e-3),${POINTS - 1}.)); float f=u-float(i); vec4 h=at(i,1), h2=at(i+1,1); vBody=seed.w; vAt=vec4(0.); vLook=vec2(0.);
    if(h.w<.5||(h.x<=0.&&h2.x<=0.)){ gone(); return; }   // nothing goes from here to the next
    vec3 p=along(i,f), q=along(i,f+.02), T=normalize(q-p+1e-5), V=normalize(p-cameraPosition), S=normalize(cross(T,V)+1e-5), U=cross(S,T); vec4 m=mix(h,h2,f); float age=mix(at(i,0).w,at(i+1,0).w,f), far=length(p-cameraPosition);
    float id=float(i)+f, b=6.2832*seed.x+id*(.05+.10*(seed.z-.5))+.3*sin(time*.5+seed.y*9.), o=m.z*far*(.10+.90*seed.y*seed.y)*(1.+.45*sin(id*.17+seed.z*20.));
    vec3 off=(S*cos(b)+U*sin(b))*o+U*o*.6*sin(id*.13+seed.x*12.-time*.7); p+=off; q+=off;
    ribbon(p,q,position.y,seed.w>.5?m.z*far*1.1:far*.00045*(.6+.9*seed.z)); vAt=vec4(id,seed.x*67.+seed.z*19.,m.y,age); vLook=vec2(m.x,seed.y); }`;
const ROPE_FRAGMENT = `uniform float time; varying vec4 vAt; varying vec2 vLook; varying float vBody, vSide, vFaint; ${FIRE}
void main(){ float knot=vn(vec3(vAt.x*.30-time*1.1*sign(fract(vAt.y*3.3)-.5),vAt.y,time*.2)), e=1.-vSide*vSide, lit=.30+1.5*smoothstep(.45,.9,knot)+1.4*exp(-vAt.w*2.2);
    // The gas round the bundle swallows the light of the ground behind it. That is why filaments look dark on the Sun, and why you can see what you drew
    if(vBody>.5){ e*=e; gl_FragColor=vec4(vec3(.42,.030,.003)*e*vLook.x*(.4+knot),e*.72*min(vLook.x*1.3,1.)); return; }
    lit*=max(exp(-vSide*vSide*2.2)-.1,0.)*vFaint*vLook.x; gl_FragColor=vec4(fire(.55+.45*exp(-vAt.w),lit)*lit*1.5,min(lit*.5,.7)); }`;
// Gas that hangs from the thread and falls back to the surface, in drops. Each stays with the place it hangs from
const DRIP_VERTEX = `
attribute vec4 seed; varying vec4 vAt; varying vec2 vLook; ${WAY}
void main(){ int i=int(seed.x); vec4 h=at(i,1); vAt=vec4(0.); vLook=vec2(0.); if(h.w<.5||h.x+h.y<=.01||seed.y>.55+h.y*.45){ gone(); return; }
    vec3 from=along(i,fract(seed.y*17.)), S=normalize(cross(from,vec3(0.,1.,0.))); float s=position.x, far=length(from-cameraPosition), deep=from.y-groundAt(from.xz); vec2 to=from.xz+S.xz*vec2(sin(from.x*.02+seed.x*.05),0.).x*min(deep,300.)*.16+S.xz*(seed.z-.5)*far*.05-from.xz/far*seed.w*min(deep,200.)*.25;
    vec3 a=from+S*(seed.z-.5)*far*.012, p=vec3(mix(a.xz,to,s*s*.4+s*.6),mix(a.y,groundAt(to),s)).xzy, q=p+vec3((to-a.xz)*(.6+.8*s),-deep).xzy*.02;
    ribbon(p,q,position.y,far*.00042*(.7+.8*seed.w)); vAt=vec4(s,seed.y*71.+seed.x*3.7,h.y,deep/far); vLook=vec2(h.x,at(i,0).w); }`;
const DRIP_FRAGMENT = `uniform float time; varying vec4 vAt; varying vec2 vLook; varying float vSide, vFaint; ${FIRE}
void main(){ float s=vAt.x, drop=vn(vec3(sqrt(s+.02)*(5.+vAt.w*16.)-time*1.5,vAt.y,2.)), lit=pow(smoothstep(.5,.92,drop),1.5)*1.7+.10; lit*=mix(1.-smoothstep(.1,.75,s),1.,smoothstep(.1,.5,vAt.z));
    lit*=(vLook.x*.9+vAt.z)*(1.-vSide*vSide)*vFaint*smoothstep(0.,.5,vLook.y); gl_FragColor=vec4(fire(.35,lit)*lit,min(lit*.4,.5)); }`;

// --- The field under your finger ---
// spot: where it stands (x, z), how big it is, and how much of it there is. how: how far it is wound (0 to 1), seconds since it snapped, how far apart the two ribbons are, and which way they run
const FIELD = `uniform vec4 spot, how; uniform float time;
vec3 foot(){ return vec3(spot.x,groundAt(spot.xy),spot.y); }`;
const CROWN_VERTEX = `
attribute vec4 seed; varying vec4 vAt; varying vec2 vLook; ${FIELD}
// At rest a crown of fine arches stands round your finger, like iron filings round a magnet. It winds up into a rope. When that snaps, the rope tears loose and leaves
vec3 line(float s){ float w=how.x, S=spot.z, up=sin(3.14159*s), a=6.2832*seed.x+(seed.y-.5)*.5, out_=(.16+.62*seed.y)*S, turn=a+w*(2.+2.*seed.z)*s+.10*sin(time*.9+seed.z*30.)*s;
    vec3 rest=foot()+vec3(cos(turn),0.,sin(turn))*(out_*s*(1.-.5*w)+S*.02)+vec3(0.,up*out_*(.52+.8*w),0.);
    float t=max(how.y,0.), fly=t*t/(t*t+2.4), d=how.w, b=6.2832*seed.x+(s-.5)*(1.+15.*w-9.*fly)+time*1.2*w; vec3 L=vec3(cos(d),0.,sin(d)), M=vec3(-L.z,0.,L.x);
    float half_=S*(.34+.06*w+1.1*fly), tall=S*(.34+.22*w+5.4*fly*(1.-.10*seed.y)), o=S*(.105-.045*w+.85*fly)*(.25+.75*seed.y)*(.12+.88*up);
    vec3 rope=foot()-L*cos(3.14159*s)*half_*(1.+.35*up*up)+vec3(0.,1.,0.)*pow(up,.85)*tall+(vec3(0.,1.,0.)*up-L*cos(3.14159*s))*cos(b)*o+M*sin(b)*o+M*sin(s*6.2832)*S*.10*w;   // wound that far, it kinks
    return mix(rest,rope,smoothstep(.10,.62,w)); }
void main(){ float s=position.x; if(spot.w<=.003||(how.y<0.&&how.x<.02&&seed.w>.6)){ gone(); vAt=vec4(0.); vLook=vec2(0.); return; } vec3 p=line(s), q=line(s+.004); float far=length(p-cameraPosition);
    ribbon(p,q,position.y,far*.00050*(.6+.9*seed.z+how.x*.5)); vAt=vec4(s,seed.x*83.+seed.y*17.,seed.w,0.); vLook=vec2(spot.w,p.y-groundAt(p.xz)); }`;
const CROWN_FRAGMENT = `uniform vec4 how; uniform float time; varying vec4 vAt; varying vec2 vLook; varying float vSide, vFaint; ${FIRE}
void main(){ float s=vAt.x, w=how.x, run=vn(vec3(s*6.-time*(1.2+2.*w),vAt.y,time*.3)), lit=(.16+.75*smoothstep(.45,.85,run))*(1.-.62*w*w), hot=.25+.45*w*w;
    if(how.y>=0.){ float t=how.y, gap=(t-.55)*.62+(vn(vec3(vAt.y,s*5.,1.))-.5)*.5; lit=(.30+1.1*smoothstep(.4,.8,run))*(.40+.6*smoothstep(0.,1.,t))*(1.-smoothstep(1.1,2.9,t))*(1.-smoothstep(gap-.15,gap+.15,0.)*smoothstep(gap+.12,gap-.12,1.-abs(s-.5)*2.)); hot=mix(.85,.12,smoothstep(.1,1.6,t)); }   // the legs tear first
    lit*=max(exp(-vSide*vSide*2.2)-.1,0.)*vFaint*vLook.x*smoothstep(0.,6.,vLook.y+2.); gl_FragColor=vec4(fire(hot,lit)*lit*1.25,min(lit*.4,.6)); }`;
// Where it snapped the field closes again underneath: a tunnel of loops, one behind the other, between the two ribbons. New ones form on the outside, white hot, and they cool and rain inside
const ARCADE_VERTEX = `
attribute vec4 seed; varying vec4 vAt; varying vec2 vLook; ${FIELD}
vec3 loop(float s){ float S=spot.z, d=how.w, x=seed.x*2.-1.; vec3 L=vec3(cos(d),0.,sin(d)), M=vec3(-L.z,0.,L.x); float a=3.14159*s, up=sin(a), shell=(floor(seed.y*6.)+.5+(fract(seed.y*6.)-.5)*.45)/6., wide=how.z*(.25+.80*sqrt(shell))*(1.-.35*x*x), slant=(seed.z-.5)*.05+.16;
    vec2 m=spot.xy+L.xz*x*S*.95; return vec3(m.x,groundAt(m)-3.,m.y)+M*-cos(a)*wide*(1.+.16*up*up)-L*cos(a)*wide*slant+vec3(0.,up*wide*(1.15+.25*seed.w),0.)+(L*sin(s*9.+time*.8+seed.w*20.)+M*sin(s*7.-time*.6+seed.z*30.))*wide*.02*up; }
void main(){ float s=position.x, t=how.y; if(t<0.||spot.w<=.003){ gone(); vAt=vec4(0.); vLook=vec2(0.); return; } vec3 p=loop(s), q=loop(s+.01); float far=length(p-cameraPosition);
    ribbon(p,q,position.y,far*.00048*(.6+.9*seed.z)); vAt=vec4(s,seed.x*91.+seed.y*37.,seed.y,seed.w); vLook=vec2(spot.w,p.y-groundAt(p.xz)); }`;
const ARCADE_FRAGMENT = `uniform vec4 how; uniform float time; varying vec4 vAt; varying vec2 vLook; varying float vSide, vFaint; ${FIRE}
void main(){ float s=vAt.x, t=how.y, foot=abs(s-.5)*2., cool=smoothstep(1.4,7.,t+(.9-vAt.z)*2.4+(vAt.w-.5)*2.), rise=smoothstep(.15+.5*(1.-foot)+vAt.w*.5,.5+.5*(1.-foot)+vAt.w*.6,t);   // hot gas fills them from both feet
    float lit=mix(.60+1.1*smoothstep(.4,.9,vn(vec3(s*5.,vAt.y,time*.5)))+.5*(1.-foot),rain(foot,vAt.y+(s<.5?0.:31.),.9,time)*.8,cool)*rise*(1.-smoothstep(5.,10.,t+vAt.w*2.));
    lit*=max(exp(-vSide*vSide*2.2)-.1,0.)*vFaint*vLook.x*smoothstep(0.,4.,vLook.y+2.); gl_FragColor=vec4(fire(.85-cool*.75,lit)*lit*.85,min(lit*.5,.5)); }`;

export function *createTouch(group, floor) {
    const data = new Float32Array(POINTS * 8), way = listed(new THREE.DataTexture(data, POINTS, 2, THREE.RGBAFormat, THREE.FloatType)); way.needsUpdate = true;
    const own = { value: 0 }, uniforms = { time: own, way: { value: way } }, field = { time: own, spot: { value: new THREE.Vector4(0, -400, 100, 0) }, how: { value: new THREE.Vector4(0, -1, 0, 0) } };
    const rope = threads(46, POINTS * FINER, ROPE_VERTEX, ROPE_FRAGMENT, uniforms, i => [(i * .618) % 1, i < 2 ? .1 : ((i * 7) % 44 + .5) / 44, (i * .371) % 1, i < 2 ? 1 : 0]);   // the two that are not threads are the gas round them
    const drip = threads(POINTS * 5, 14, DRIP_VERTEX, DRIP_FRAGMENT, uniforms, i => [i % POINTS, THREE.MathUtils.seededRandom(), THREE.MathUtils.seededRandom(), THREE.MathUtils.seededRandom()]);
    const crown = threads(150, 110, CROWN_VERTEX, CROWN_FRAGMENT, field), arcade = threads(420, 36, ARCADE_VERTEX, ARCADE_FRAGMENT, field);
    [arcade, crown, drip, rope].forEach((m, i) => { m.renderOrder = 5 + i; m.onBeforeRender = (r, s, camera) => measure(camera); group.add(m); }); yield;

    const points = Array.from({ length: POINTS }, () => ({ at: new THREE.Vector3(), age: 99, stroke: -1, rise: 0, far: 0, near: 0 })), tip = new THREE.Vector3(), last = new THREE.Vector3(), g = new THREE.Vector3();
    let head = 0, stroke = 0, drawing = false, owed = 0, wound = 0, since = 99, touch = 0;
    // Where you draw: on the ground, or as far off as FAR, if it is further or you point at the sky. Between the two it lifts off little by little
    const reach = (ray, out) => { const a = (ray.x * ray.x + ray.z * ray.z) / (2 * ROUND), b = -ray.y, under = b * b - 4 * a * DEPTH, d = b > 0 && under > 0 ? (b - Math.sqrt(under)) / (2 * a) : 1e6; return out.copy(ray).multiplyScalar(1 / (d ** -4 + FAR ** -4) ** .25 * .93); };
    const start = at => { stroke++; for (let i = 0; i < 2; i++) put(at); };
    const put = at => { head = (head + 1) % POINTS; const p = points[head]; p.at.copy(at); p.age = 0; p.stroke = stroke; p.rise = 0; points[(head + 1) % POINTS].stroke = -1; };

    return function update(dt, finger) {
        const pace = reducedMotion ? .35 : 1; own.value += dt * pace; const { touching, ray, still } = finger;
        // --- The thread ---
        if (touching) {
            reach(ray, tip); if (!drawing) { last.copy(tip); start(tip); drawing = true; } last.lerp(tip, 1 - Math.exp(-26 * dt));
            points[head].at.copy(last); const before = points[(head + POINTS - 1) % POINTS].at; owed = Math.min(owed + dt * OFTEN, 2); if (owed >= .99 && before.distanceTo(last) > APART * last.length()) { put(last); owed = Math.max(0, owed - 1); }
        } else if (drawing) { drawing = false; for (const p of points) if (p.stroke === stroke) p.age = Math.max(p.age, KEEP - .25); }   // let go, and all of it falls together
        // Magnetism lifts it off the surface, except where it is rooted: at the first place and under your finger. near and far are how long the thread is to each side
        for (let k = 1, run = 0; k <= POINTS; k++) { const p = points[(head + k) % POINTS], q = points[(head + k - 1) % POINTS]; run = p.stroke >= 0 && p.stroke === q.stroke ? run + p.at.distanceTo(q.at) / p.at.length() : 0; p.near = run; }
        for (let k = 0, run = 0; k < POINTS; k++) { const p = points[(head - k + POINTS) % POINTS], q = points[(head - k + 1 + POINTS) % POINTS]; run = k && p.stroke >= 0 && p.stroke === q.stroke ? run + p.at.distanceTo(q.at) / p.at.length() : 0; p.far = run; }
        for (let i = 0; i < POINTS; i++) {
            const p = points[i], next = points[(i + 1) % POINTS], on = p.stroke >= 0; p.age += dt; const falling = clamp((p.age - KEEP) / FALL), o = i * 4, e = o + POINTS * 4;
            if (on && falling >= 1) p.stroke = -1;
            const ends = Math.min(p.near, p.far), sink = falling * falling;
            p.rise = damp(p.rise, LIFT * (1 - Math.exp(-ends * 7)) * smooth(0, 2.2, p.age), 5, dt); const y = p.at.y + p.rise * p.at.length();
            data[o] = p.at.x; data[o + 1] = y - (y - groundY(p.at.x, p.at.z)) * sink * .6; data[o + 2] = p.at.z; data[o + 3] = p.age;
            data[e] = on ? (1 - smooth(.15, .95, falling)) * (i === head && drawing ? 1.3 : 1) : 0; data[e + 1] = on ? smooth(0, .25, falling) * (1 - smooth(.7, 1, falling)) : 0;
            data[e + 2] = on ? .0018 + .0120 * smooth(0, 1.8, p.age) + .006 * falling : 0; data[e + 3] = on && next.stroke === p.stroke ? 1 : 0;
        }
        way.needsUpdate = true;

        // --- The field ---
        const { spot, how } = field, s = spot.value, h = how.value;
        touch = damp(touch, touching ? 1 : 0, touching ? 7 : 3, dt); since += dt * pace * (since > AGAIN && since < FLARE && still > REST ? 6 : 1);   // hold still again, and what is left of the last one is soon gone
        if (since >= FLARE) {
            h.y = -1; reach(ray, g); const k = 1 - Math.exp(-(s.w < .02 ? 99 : 9) * dt);
            if (touching && wound < .5) { s.x += (g.x - s.x) * k; s.y += (g.z - s.y) * k; s.z = clamp(.40 * Math.hypot(s.x, s.y), 70, 380); }
            if (wound === 0) h.w = Math.atan2(s.y, s.x) + .7;   // the ribbons run away from you, a little to one side, so you look into the tunnel between them
            wound = touching && still > REST ? Math.min(1, wound + dt / WIND) : Math.max(0, wound - dt * 2.2); h.x = smooth(0, 1, wound) * .9 + wound * .1; s.w = touch;
            if (wound >= 1) { since = 0; wound = 0; }
        }
        if (since < FLARE) {
            const t = since; h.x = 1; h.y = t; h.z = s.z * (.05 + .62 * (1 - Math.exp(-t * .75))); s.w = 1 - smooth(FLARE - 2, FLARE, t);
            floor.quake.value.set(s.x, s.y, 20 + 150 * t + 22 * t * t, reducedMotion ? 0 : smooth(.05, .35, t) * (1 - smooth(1.6, 5.5, t)) * Math.min(1, s.z / 160));
        } else floor.quake.value.w = 0;
        floor.flare.value.set(s.x, s.y, s.z, since < FLARE ? since : -1); floor.flareWay.value.set(Math.cos(h.w), Math.sin(h.w), h.z);
        floor.pull.value.set(s.x, s.y, s.z * .62, since < FLARE ? 0 : touch * (.55 + .45 * h.x)); floor.heat.value = since < FLARE ? 0 : h.x;
        return since < FLARE ? Math.exp(-since * 1.3) : -h.x;   // what there is to hear: above 0 the flare, below 0 the winding
    };
}
