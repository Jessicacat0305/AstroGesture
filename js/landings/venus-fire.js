// Maat Mons wakes up where you hold still. Its summit brightens, a fountain of fire climbs out of it, as slowly as anything that is two kilometres high, rivers run down its side in branches,
// and the clouds above it turn red. The air is as thick as soup: what is thrown up hangs in it, and the plume spreads flat and slowly
import * as THREE from 'three';
import { clamp, mix, reducedMotion } from '../helpers.js';
import { brief } from '../shaders.js';
import { dab, mixPaint, picture } from './bake.js';
import { NOISE, randomFrom, smooth } from './detail.js';
import { EMBER } from './venus-rift.js';

const MAAT = { yaw: .14, far: 16000, tall: 3700, wide: 10500 };   // metres. It is further off and higher, but looks just as big from here
const AT = [Math.sin(MAAT.yaw) * MAAT.far, -Math.cos(MAAT.yaw) * MAAT.far], STEEP = 1.5, ACROSS = 7000;
const OVER = 26;                      // seconds, until all of it is dark again

// Its shape, for the land. x, z: where its middle is
export const MOUNTAIN = `
const vec2 MAAT=vec2(${AT[0].toFixed(1)},${AT[1].toFixed(1)});
float mountain(vec2 p){ vec2 d=p-MAAT; float r=length(d); if(r>${MAAT.wide * 1.2}.) return 0.; float a=atan(d.y,d.x), R=r*(1.+.10*(noise2(vec2(a*2.6+9.,1.))-.5)+.05*(noise2(vec2(a*9.,r*.0004))-.5)), k=max(0.,1.-R/${MAAT.wide}.), y=${MAAT.tall}.*pow(k,${STEEP});
  float gully=abs(noise2(vec2(a*17.+2.*noise2(vec2(r*.0011,a*3.)),r*.00035))-.5)*2., rough=hills(p*.0021); y-=(1.-gully)*(1.-gully)*170.*smoothstep(0.,.25,k)*(1.-smoothstep(.75,1.,k)); y+=(rough-.5)*150.*smoothstep(0.,.2,k);
  float rim=r+190.*(noise2(vec2(a*3.,7.))-.5)+70.*(noise2(vec2(a*11.,2.))-.5); return min(y,2960.+.10*rim+120.*noise2(vec2(a*5.,4.)))-420.*(1.-smoothstep(560.,820.,rim)); }`;
// Its rivers lie on a picture that hangs upright behind it: u to the side, v up. In each dot: x how near the middle of a river, y how far along it, z the warm rock beside it, w the one that never stops
export const RIVERS = `uniform sampler2D rivers; uniform vec4 flow;   // flow: how far the lava has got, how hot it is, and a clock
vec3 running(vec3 p){ if(dot(p.xz,MAAT)<0.) return vec3(0.); vec2 side=vec2(${Math.cos(MAAT.yaw).toFixed(5)},${Math.sin(MAAT.yaw).toFixed(5)}), uv=vec2(dot(p.xz-MAAT,side)/${2 * ACROSS}.+.5,p.y/${MAAT.tall}.); if(uv.x<0.||uv.x>1.||uv.y<0.||uv.y>1.) return vec3(0.); vec4 l=texture2D(rivers,uv);
  float here=smoothstep(0.,.05,flow.x-l.y)*flow.y, front=(flow.x-l.y-.03)*16., tip=exp(-front*front)*flow.y, beat=.55+.75*noise2(vec2(l.y*46.-flow.z*.9,uv.x*40.)); float thread=l.w*(.42+.16*noise2(vec2(l.y*30.-flow.z*.35,2.)));
  return ember(l.x*(.80*here*beat+.45*tip+thread))+vec3(1.25,.20,.022)*l.z*l.z*(here*.8+tip+thread*.55); }`;
const RIVER = {
    vertexShader: 'attribute vec4 how; varying vec4 vHow; void main(){ vHow=how; gl_Position=vec4(position.xy,0.,1.); }',
    fragmentShader: 'varying vec4 vHow; void main(){ float a=abs(vHow.x); gl_FragColor=vec4((1.-smoothstep(.10,.34,a))*vHow.z,a<.8?vHow.y:0.,(1.-a)*(1.-a)*vHow.z,(1.-smoothstep(.10,.34,a))*vHow.w); }',
};
function* drawRivers() {
    const STEP = .006;
    const at = [], how = [], index = [], rand = randomFrom(77), down = h => MAAT.wide * (1 - h ** (1 / STEEP));
    // u: to the side, in metres. h: how high, 1 the summit. turn: which way down the mountain it runs, 0 towards you
    function run(turn, h, gone, strong, always, most) {
        let drift = (rand() - .5) * .006, first = true; const side = rand() * 9, more = []; const wide = mix(60, 125, strong);
        for (let i = 0; h > most; i++) {
            const u = Math.sin(turn) * down(h), next = Math.sin(turn + drift) * down(h - STEP), du = next - u, dh = STEP * MAAT.tall, l = Math.hypot(du, dh), fade = Math.min(1, (h - most) * 9) * Math.min(1, i * .25 + .4), w = wide * (.8 + .3 * Math.sin(i * .31 + side)) * (.4 + .6 * fade), n = at.length / 3;
            for (const s of [-1, 1]) { at.push((u + s * w * dh / l) / ACROSS, 2 * h - 1 + s * 2 * w * du / l / MAAT.tall, 0); how.push(s, gone, strong * fade, always * fade); }
            if (!first) index.push(n - 2, n - 1, n, n - 1, n + 1, n); first = false;
            drift = drift * .86 + (rand() - .5) * .0075; turn += drift; h -= STEP; gone += STEP * 1.2;
            if (strong > .4 && i > 9 && rand() < .034) more.push([turn + .004, h, gone, strong * mix(.55, .8, rand()), 0, Math.min(.7, most + .30 * rand())]);
        }
        for (const m of more) run(...m);
    }
    run(-.28, .80, 0, 1, 1, .20); run(.30, .80, .03, 1, 0, .10); run(.02, .80, .06, .9, 0, .16); run(-.72, .80, .05, .85, 0, .24); run(.80, .80, .08, .85, 0, .22); run(-1.15, .80, .12, .7, 0, .42); run(1.2, .80, .1, .7, 0, .36);
    const shape = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(at, 3)).setAttribute('how', new THREE.Float32BufferAttribute(how, 4)).setIndex(index);
    const ink = new THREE.ShaderMaterial({ ...RIVER, side: THREE.DoubleSide, depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendEquation: THREE.MaxEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor });
    const map = picture(2048, 768, { wrapS: THREE.ClampToEdgeWrapping, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, anisotropy: 4 }), mesh = new THREE.Mesh(shape, ink); const ready = mixPaint([[ink, map]]); mesh.frustumCulled = false; yield ready; dab(map, new THREE.Scene().add(mesh)); shape.dispose(); ready.then(() => ink.dispose()); return map.texture;
}

// The fountain and the plume: one sheet that stands on the summit and faces you. In kilometres from the vent. how: seconds since it began, how strong the fountain is, how thick the smoke
const COLUMN = look => ({
    vertexShader: 'varying vec3 vAt; varying vec2 vKm; void main(){ vKm=position.xy; vec4 w=modelMatrix*vec4(position,1.); vAt=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }',
    fragmentShader: brief(`varying vec3 vAt; varying vec2 vKm; uniform vec3 sun, how; ${NOISE}${look}
        // Smoke this thick is made of lumps, which melt into each other. xy: which way it is turned here, z: how far it bulges
        vec3 lump(vec2 q){ vec2 c=floor(q); vec3 sum=vec3(0.,0.,1e-4); for(int i=0;i<9;i++){ vec2 o=c+vec2(i%3-1,i/3-1); float one=hash21(o); vec2 d=q-o-.5-.7*(vec2(one,hash21(o+17.3))-.5); float h=1.-dot(d,d)*mix(.9,2.1,fract(one*13.7)); float w=exp(5.*h); sum+=vec3(d*w,w); } return vec3(sum.xy/sum.z,clamp(log(sum.z)*.2-.12,0.,1.)); }
        void main(){ float t=how.x; vec2 p=vKm; vec3 ray=normalize(vAt-cameraPosition); float tall=2.7*(1.-exp(-t*.36))*(.35+.65*how.y);
        // Smoke: up in a column, and out as a flat roof once the air is as warm as it is
        float roof=min(2.7,.55*t), y=p.y+.35, wide=.20+.16*max(y,0.)+.05*t*smoothstep(0.,1.5,y), x=p.x-.10*y*y; vec2 q=vec2(p.x*1.15-y*.12,y*1.15-t*.16);
        float column=exp(-x*x/(wide*wide))*(1.-smoothstep(roof-.5,roof+.3,y)), out_=min(5.,.5+.40*max(0.,t-3.)), lie=(y-roof+.12*abs(x)/out_)/(.30+.05*min(t,9.)), flat_=exp(-lie*lie)*(1.-smoothstep(out_*.55,out_*1.25,abs(x)))*smoothstep(3.,7.,t);
        float some=max(column,flat_), body=.5; vec2 face=vec2(0.,1.); if(some>.04){ vec2 w_=vec2(noise2(q*1.3+3.),noise2(q*1.3+vec2(9.,1.+t*.02)))-.5; vec3 a_=lump(q*2.1+w_*1.3), b_=lump(q*4.9+w_*2.6+7.), c_=lump(q*11.+w_*5.+3.); body=a_.z*.50+b_.z*.32+c_.z*.18; face=a_.xy*1.3+b_.xy*.85+c_.xy*.35; }
        float thick=smoothstep(.0,.34,some*1.55-(1.-body)*.95)*how.z*smoothstep(-.2,.15,p.y);
        float crease=.25+.75*smoothstep(.15,.80,body); vec2 to=vec2(0.,tall*.55)-p; float off=length(to); to/=max(off,.05); float lit=max(0.,dot(face,to)+.18); vec3 smoke=(mix(vec3(.014,.007,.005),vec3(.105,.046,.018),clamp(.45+.75*face.y,0.,1.))+vec3(2.1,.21,.014)*how.y*(lit*exp(-off*.75)*1.3+.25*exp(-off*1.3)))*crease;
        // Fire
        float u=p.y/max(tall,.05), core=(.055+.10*u+.20*u*u)*(.6+.4*how.y), s=p.x/core, strand=noise2(vec2(s*3.2+2.*noise2(vec2(s,p.y*2.-t*1.1)),p.y*3.2-t*1.9))*.6+noise2(vec2(s*8.,p.y*6.-t*3.1))*.4, jet=exp(-s*s*1.5)*(1.-smoothstep(.62,1.06,u+.38*(strand-.5)))*smoothstep(-.12,.02,p.y)*smoothstep(0.,.35,u+.3);
        float k=how.y*jet*(.55+1.05*strand); vec3 col=smoke*thick, fire_=ember(k*.74)+vec3(1.2,.13,.009)*how.y*exp(-length(vec2(p.x,(p.y-tall*.4)*.55))*2.3)*.55;
        float a=thick*.95; col=haze(col/max(a,1e-3),ray,length(vAt-cameraPosition)*.13)*a; gl_FragColor=vec4(col+fire_*(1.-a*.45)*min(1.,how.y*3.),a); }`),
});
// What flies out of it, each clot a short stroke along its way. The air holds it back, and it sinks more than it falls
const CLOTS = {
    vertexShader: `attribute vec4 one; uniform vec3 how, vent, across; uniform vec2 pixel; varying vec3 vLight; varying vec2 vAt; ${EMBER}
        vec2 way(float s){ float a=(one.x-.5)*(.25+1.0*one.y*one.y), v=mix(.7,2.1,one.y)*(.4+.6*how.y), k=.55, e=(1.-exp(-k*s))/k; return vec2(sin(a)*v*e+.03*sin(s*1.7+one.w*40.)*s,(cos(a)*v+.24/k)*e-.24/k*s); }
        void main(){ float life=mix(5.,9.,one.z), t=how.x*1.+one.w*life, turn=floor(t/life), s=t-turn*life; gl_Position=vec4(0.,0.,2.,1.); vAt=position.xy; if(how.y<.02||turn<1.&&how.x<s) return; vec2 a=way(s), b=way(s+.16); if(b.y<-.25) return;
        vec4 p=projectionMatrix*viewMatrix*vec4(vent+(across*a.x+vec3(0.,a.y,0.))*1000.,1.), q=projectionMatrix*viewMatrix*vec4(vent+(across*b.x+vec3(0.,b.y,0.))*1000.,1.); vec2 d=(q.xy/q.w-p.xy/p.w)/pixel; float l=length(d); d=l>1e-4?d/l:vec2(0.,1.); vec4 m=mix(p,q,position.y*.5+.5); float big=.9+1.9*pow(fract(one.w*7.3),5.);
        m.xy+=(vec2(-d.y,d.x)*position.x*big+d*position.y*big)*pixel*m.w; gl_Position=m; vLight=ember(mix(1.0,.34,smoothstep(0.,life*.8,s)))*(1.-smoothstep(life*.7,life,s))*smoothstep(0.,.15,how.y)*.26; }`,
    fragmentShader: 'varying vec3 vLight; varying vec2 vAt; void main(){ gl_FragColor=vec4(vLight*(1.-abs(vAt.x))*(1.-vAt.y*vAt.y*.5),1.); }',
};

// What the land, the sky and the fire all know of it. ground.js and venus.js need these before there is a mountain
export function* fireLooks() { return { rivers: { value: yield* drawRivers() }, flow: { value: new THREE.Vector4(0, 0, 0, 0) }, fire: { value: new THREE.Vector4(0, .2, -1, 0) } }; }
export function makeFire({ group }, ground, { look }) {
    const { flow, fire } = ground.uniforms, top = ground.height(...AT), vent = new THREE.Vector3(AT[0], top + 120, AT[1]), across = new THREE.Vector3(Math.cos(MAAT.yaw), 0, Math.sin(MAAT.yaw)), how = { value: new THREE.Vector3() }, pixel = { value: new THREE.Vector2() };
    fire.value.set(vent.x, vent.y + 900, vent.z, 0).normalize().setW(0);
    const given = { ...ground.uniforms, how, pixel, vent: { value: vent }, across: { value: across } }, sheet = new THREE.PlaneGeometry(2, 2), rand = randomFrom(31), n = matchMedia('(pointer: coarse)').matches ? 800 : 2400;
    const wall = new THREE.Mesh(new THREE.PlaneGeometry(13, 5.8).translate(0, 2.3, 0), new THREE.ShaderMaterial({ uniforms: given, ...COLUMN(look), transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor }));
    wall.position.copy(vent); wall.rotation.y = -MAAT.yaw; wall.scale.setScalar(1000);
    const many = new THREE.InstancedBufferGeometry(); many.index = sheet.index; many.attributes.position = sheet.attributes.position; many.setAttribute('one', new THREE.InstancedBufferAttribute(Float32Array.from({ length: n * 4 }, rand), 4)); many.instanceCount = n;
    const clots = new THREE.Mesh(many, new THREE.ShaderMaterial({ uniforms: given, ...CLOTS, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending }));
    for (const [m, order] of [[wall, 2], [clots, 3]]) { m.frustumCulled = false; m.renderOrder = order; m.visible = false; group.add(m); }
    const it = {
        age: OVER, direction: new THREE.Vector3(vent.x, top, vent.z).normalize(),
        // Once more, as soon as the last one has almost gone dark
        call() { if (it.age < OVER - 1) return false; it.age = 0; return true; },
        rest() { it.age = OVER; },
        update(dt, t) {
            it.age = Math.min(OVER, it.age + dt); const a = it.age, burns = smooth(.5, 3.4, a) * (1 - smooth(12, 18, a)), on = a < OVER;
            how.value.set(reducedMotion ? 9 : a, burns, smooth(1.2, 4, a) * (1 - smooth(18, OVER, a))); pixel.value.set(2 / innerWidth, 2 / innerHeight);
            flow.value.set(reducedMotion ? 1.2 : clamp((a - 1.5) / 9.5) * 1.15, on ? (1 - smooth(13, OVER, a)) * smooth(0, reducedMotion ? 4 : 1.5, a) : 0, t, 0); fire.value.w = on ? (.30 * smooth(0, .9, a) * (1 - smooth(8, 18, a)) + .85 * burns) * (reducedMotion ? 1 : .93 + .07 * Math.sin(a * 5.3) * Math.sin(a * 3.1)) + .10 * (1 - smooth(18, OVER, a)) * smooth(1, 3, a) : 0;
            wall.visible = on && a > .3; clots.visible = on && burns > .01 && !reducedMotion;
        },
    };
    return it;
}
