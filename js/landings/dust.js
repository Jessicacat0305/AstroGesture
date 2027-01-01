// dust.js — dust and sand in the air over solid ground: what your finger throws up, what a landing blows away, and the dust devil that winds itself up where you hold still
import * as THREE from 'three';
import { brief } from '../shaders.js';
import { clamp, mix } from '../helpers.js';
import { NOISE, randomFrom, TAU } from './detail.js';

// --- Puffs and grains ---
// Each is given a place, a push and a time to live when it is born. Where it is after that the card works out for itself
const PUFF = {
    vertexShader: `attribute vec4 born, going, how; uniform float clock; uniform vec2 breeze; uniform vec3 sun; varying vec2 vUv, vSide; varying vec3 vAt; varying vec4 vHow; varying float vFoot;
        void main(){ float age=clock-born.w, old=age/going.w; vUv=position.xy; vHow=vec4(old,how.y,how.z,0.); vFoot=how.w; gl_Position=vec4(0.,0.,2.,1.); if(old<0.||old>=1.) return;
        float size=how.x*(.45+1.9*pow(old,.55)); vec3 p=born.xyz+going.xyz*(1.-exp(-2.6*age))/2.6; p.xz+=breeze*age*(.35+.65*min(1.,old*1.6)); p.y+=size*.30+.12*age;
        vec3 right=vec3(viewMatrix[0][0],viewMatrix[1][0],viewMatrix[2][0]), up=vec3(viewMatrix[0][1],viewMatrix[1][1],viewMatrix[2][1]); vSide=vec2(dot(sun,right),dot(sun,up)); vHow.w=size;
        vAt=p+(right*position.x*1.25+up*position.y)*size; gl_Position=projectionMatrix*viewMatrix*vec4(vAt,1.); }`,
    fragmentShader: look => brief(`varying vec2 vUv, vSide; varying vec3 vAt; varying vec4 vHow; varying float vFoot; uniform vec3 sun, tint; ${NOISE}${look}
        float body(vec2 p){ float n=hills(p*1.5+vHow.z+vec2(0.,-vHow.x*.8))*.72+noise2(p*5.3+vHow.z*3.)*.28; return clamp((1.-length(p))*1.7-(1.-n)*1.25,0.,1.); }
        void main(){ float d=body(vUv); if(d<.004) discard; vec3 sight=vAt-cameraPosition; float far=length(sight), c=dot(sight/far,sun), lit=exp(-1.9*body(vUv+vSide*.36));
        vec3 col=tint*(SUNLIGHT*shaded(vAt)*lit*(.17+.16*max(c,0.)+.75*pow(max(c,0.),10.))+heaven(vec3(0.,1.,0.))*.85);
        float a=d*vHow.y*smoothstep(0.,.10,vHow.x)*(1.-smoothstep(.22,1.,vHow.x))*smoothstep(0.,.42*vHow.w,vAt.y-vFoot)*smoothstep(.7,2.4,far); gl_FragColor=vec4(haze(col,sight/far,far),a); }`),
};
const GRAIN = {
    vertexShader: `attribute vec4 born, going; uniform float clock, renderHeight, weight; varying float vSee; varying vec3 vAt;
        void main(){ float age=clock-born.w, old=age/abs(going.w); gl_Position=vec4(0.,0.,2.,1.); gl_PointSize=1.; if(old<0.||old>=1.) return; vAt=born.xyz+going.xyz*age-vec3(0.,.5*weight*age*age,0.);
        vec4 v=viewMatrix*vec4(vAt,1.); gl_Position=projectionMatrix*v; float size=(.005+.011*fract(born.w*91.7+born.x*13.))*renderHeight*projectionMatrix[1][1]/max(1.,-v.z); gl_PointSize=clamp(size,1.3,4.); vSee=min(1.,size/1.3)*(1.-smoothstep(.55,1.,old)); }`,
    fragmentShader: look => `varying float vSee; varying vec3 vAt; uniform vec3 sun, tint; ${look}
        void main(){ vec2 p=gl_PointCoord*2.-1.; float r=dot(p,p); if(r>1.) discard; vec3 ray=normalize(vAt-cameraPosition); gl_FragColor=vec4(tint*(SUNLIGHT*shaded(vAt)*(.22+.5*pow(max(dot(ray,sun),0.),6.))+heaven(vec3(0.,1.,0.))*.7),vSee*(1.-r*.6)); }`,
};

export function makeDust({ group, renderHeight }, ground, { look, tint = [.66, .385, .21], wind, weight = 3.71, puffs = 96, grains = 800 }) {
    const clock = { value: 0 }, given = { ...ground.uniforms, clock, breeze: { value: new THREE.Vector2(...wind) }, tint: { value: new THREE.Color(...tint) }, renderHeight, weight: { value: weight } }, rand = Math.random;
    const pool = (count, base, make) => { const shape = new THREE.InstancedBufferGeometry(), lists = base.map(name => new THREE.InstancedBufferAttribute(new Float32Array(count * 4).fill(-99), 4).setUsage(THREE.DynamicDrawUsage)); return { count, next: 0, shape, lists, add(...rows) { rows.forEach((r, k) => lists[k].set(r, this.next * 4)); this.next = (this.next + 1) % count; this.fresh = true; } }; };
    const clouds = pool(puffs, ['born', 'going', 'how']), sand = pool(grains, ['born', 'going']), sheet = new THREE.PlaneGeometry(2, 2);
    clouds.shape.index = sheet.index; clouds.shape.attributes.position = sheet.attributes.position; ['born', 'going', 'how'].forEach((n, k) => clouds.shape.setAttribute(n, clouds.lists[k])); clouds.shape.instanceCount = puffs;
    const dots = new THREE.BufferGeometry(); ['born', 'going'].forEach((n, k) => { const a = new THREE.BufferAttribute(sand.lists[k].array, 4).setUsage(THREE.DynamicDrawUsage); dots.setAttribute(n, a); sand.lists[k] = a; }); dots.setAttribute('position', new THREE.BufferAttribute(new Float32Array(grains * 3), 3));
    const add = (thing, order) => { thing.frustumCulled = false; thing.renderOrder = order; thing.visible = false; group.add(thing); return thing; };
    const mist = add(new THREE.Mesh(clouds.shape, new THREE.ShaderMaterial({ uniforms: given, vertexShader: PUFF.vertexShader, fragmentShader: PUFF.fragmentShader(look), transparent: true, depthWrite: false })), 4);
    const spray = add(new THREE.Points(dots, new THREE.ShaderMaterial({ uniforms: given, vertexShader: GRAIN.vertexShader, fragmentShader: GRAIN.fragmentShader(look), transparent: true, depthWrite: false })), 5);
    let last = -99, owed = 0;
    const dust = {
        clock,
        puff(x, y, z, vx, vy, vz, size, life, thick) { clouds.add([x, y, z, clock.value], [vx, vy, vz, life], [size, thick, rand() * 60, y]); last = clock.value + life; },
        grain(x, y, z, vx, vy, vz, life) { sand.add([x, y, z, clock.value - rand() * .016], [vx, vy, vz, life]); last = Math.max(last, clock.value + life); },
        // What a finger throws up as it ploughs through: (x, z) is how fast it goes over the ground, in metres a second
        plough(spot, x, z, dt) {
            const fast = Math.hypot(x, z), size = spot.r * .034; if (fast < spot.r * .05) return; const push = Math.min(1, fast / (spot.r * 1.2));
            for (owed += dt * (30 + 200 * push); owed > 1; owed--) { const a = rand() * TAU, out = spot.r * (.02 + .10 * rand()) * (.4 + push); this.grain(spot.x + Math.cos(a) * size * .5, spot.y + .02, spot.z + Math.sin(a) * size * .5, x * .24 * rand() + Math.cos(a) * out * 2.2, spot.r * (.05 + .13 * rand() * (.5 + push)), z * .24 * rand() + Math.sin(a) * out * 2.2, .35 + .5 * rand()); }
            if (rand() < dt * (5 + 13 * push)) this.puff(spot.x, spot.y, spot.z, x * .22, .12, z * .22, size * mix(1.1, 2.1, rand()), mix(1.3, 2.4, rand()), mix(.16, .34, push) * mix(.6, 1, rand()));
        },
        // A landing blows it away on every side
        burst(strength = 1) {
            for (let i = 0; i < 44; i++) { const a = (i + rand()) / 44 * TAU, r = mix(2.6, 4.6, rand()), fast = mix(7, 15, rand()) * strength, x = Math.sin(a) * r, z = -Math.cos(a) * r; this.puff(x, ground.height(x, z), z, Math.sin(a) * fast, mix(.2, 1.1, rand()), -Math.cos(a) * fast, mix(.7, 1.5, rand()), mix(1.5, 3.1, rand()), mix(.30, .62, rand()) * strength); }
            for (let i = 0; i < 300; i++) { const a = rand() * TAU, r = mix(1.8, 4, rand()), fast = mix(3, 13, rand()) * strength, x = Math.sin(a) * r, z = -Math.cos(a) * r; this.grain(x, ground.height(x, z), z, Math.sin(a) * fast, mix(.4, 3.2, rand() ** 2), -Math.cos(a) * fast, mix(.5, 1.5, rand())); }
        },
        update(dt) { clock.value += dt; for (const p of [clouds, sand]) if (p.fresh) { for (const l of p.lists) l.needsUpdate = true; p.fresh = false; } mist.visible = spray.visible = clock.value < last; },
    };
    return dust;
}

// --- A dust devil ---
// Lumps to carve it from: a cube of noise that repeats, made once
export function* lumps(n = 64) {
    const cells = [[8, .52], [16, .30], [32, .18]].map(([c, k]) => { const rand = randomFrom(c * 77); return [c, k, Float32Array.from({ length: c ** 3 }, rand)]; }), data = new Uint8Array(n ** 3), ease = t => t * t * (3 - 2 * t);
    for (let z = 0; z < n; z++) {
        for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
            let v = 0; for (const [c, k, at] of cells) {
                const s = c / n, X = x * s, Y = y * s, Z = z * s, i = X | 0, j = Y | 0, l = Z | 0, u = ease(X - i), w = ease(Y - j), q = ease(Z - l), i1 = (i + 1) % c, j1 = (j + 1) % c, l1 = (l + 1) % c, g = (a, b, d) => at[(d * c + b) * c + a];
                v += k * mix(mix(mix(g(i, j, l), g(i1, j, l), u), mix(g(i, j1, l), g(i1, j1, l), u), w), mix(mix(g(i, j, l1), g(i1, j, l1), u), mix(g(i, j1, l1), g(i1, j1, l1), u), w), q);
            }
            data[(z * n + y) * n + x] = v * 255;
        }
        if (z % 3 === 2) yield;
    }
    const t = new THREE.Data3DTexture(data, n, n, n); t.format = THREE.RedFormat; t.minFilter = t.magFilter = THREE.LinearFilter; t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping; t.unpackAlignment = 1; t.needsUpdate = true; return t;
}

// `look` has to declare `uniform vec4 devil`: where its foot stands (xyz) and how strong it is (w). big: its size, and how far it has turned. spark: where a spark is, from its foot, and how bright
const DEVIL = look => brief(`precision highp sampler3D; varying vec3 vAt; uniform vec3 sun, tint; uniform vec4 spark, lamp; uniform vec2 big; uniform sampler3D lumps; uniform vec2 breeze; ${NOISE}${look}
mat2 spin(float a){ float c=cos(a), s=sin(a); return mat2(c,s,-s,c); }
float tall_;
float stuff(vec3 q){ float h=q.y/tall_; if(h>1.||h<-.02) return 0.; float t=big.y; vec2 p=q.xz-h*(vec2(sin(h*3.1+t*.9),cos(h*2.3-t*.7))*1.1+vec2(sin(h*8.-t*1.9),cos(h*7.+t*1.6))*.22)-breeze*h*h*2.2;
  float r=length(p), w=.24+2.5*pow(max(h,0.),.82)*devil.w+.16*exp(-q.y*2.); if(r>w*2.2+1.9*exp(-q.y*1.1)) return 0.;
  float a=texture(lumps,vec3(spin(t*4.6+q.y*.62)*p/(w*3.1),q.y*.085-t*.22)).r, b=texture(lumps,vec3(spin(t*6.9+q.y*1.3)*p/(w*1.45)+.4,q.y*.21-t*.5)).r;
  float shell=exp(-pow((r-w*.70)/(w*.40),2.))+.30*exp(-r*r/(w*w*.6)), foot=exp(-q.y*1.7)*exp(-r*r*.42)*1.5;
  return (shell*smoothstep(.36,.66,a*.6+b*.42)*(1.1-.55*h)*(1.-smoothstep(.50,1.,h+(a-.5)*.5))+foot*smoothstep(.30,.66,b))*devil.w; }
void main(){ tall_=mix(2.5,27.,pow(devil.w,.8)); vec3 eye=(cameraPosition-devil.xyz)/big.x, ray=normalize(vAt-cameraPosition); float a=dot(ray.xz,ray.xz), b=dot(eye.xz,ray.xz), h=b*b-a*(dot(eye.xz,eye.xz)-25.); if(h<=0.) discard; h=sqrt(h);
  float near=max((-b-h)/a,.1), end=(-b+h)/a; if(ray.y<0.) end=min(end,-(eye.y+.1)/ray.y); else end=min(end,(tall_-eye.y)/ray.y); if(end<=near) discard;
  // Most of that is empty. Go quickly until there is something, and carefully where there is
  float step_=(end-near)/34., t=near+step_*hash21(gl_FragCoord.xy)*.9, clear=1.; vec3 sum=vec3(0.); float c=dot(ray,sun), glow=.16+.18*max(c,0.)+.9*pow(max(c,0.),9.); vec3 sky=heaven(vec3(0.,1.,0.))*.8;
  for(int i=0;i<34;i++){ vec3 q=eye+ray*t; float d=stuff(q); if(d>.01){ float lit=exp(-2.1*stuff(q+sun*.75)-.7*d), k=1.-exp(-d*step_*1.25); vec3 e=q-spark.xyz;
    sum+=clear*k*(tint*(SUNLIGHT*lit*glow+sky*(.55+.45*lit))+vec3(1.9,1.75,2.1)*spark.w*exp(-dot(e,e)*2.2)+tint*HAND*lamp.w*.16*exp(-q.y*.9)); clear*=1.-k; if(clear<.03) break; } t+=step_; }
  float solid=1.-clear; if(solid<.003) discard; float far=length(devil.xyz-cameraPosition); gl_FragColor=vec4(haze(sum/solid,ray,far),solid*smoothstep(1.2,4.,far)); }`);
// A spark between grains that have rubbed against each other: no longer than your arm, and gone at once
const SPARK = { vertexShader: `uniform vec4 devil, spark; uniform vec3 lies; varying vec2 vUv; void main(){ vUv=position.xy; vec3 p=devil.xyz+spark.xyz, d=normalize(lies), s=normalize(cross(d,p-cameraPosition)); gl_Position=projectionMatrix*viewMatrix*vec4(p+d*position.y*length(lies)+s*position.x*length(lies)*.5,1.); }`,
    fragmentShader: `varying vec2 vUv; uniform vec4 spark; uniform float seed; ${NOISE} void main(){ float y=vUv.y*.5+.5, x=vUv.x-((noise2(vec2(y*5.,seed))-.5)*.9+(noise2(vec2(y*19.,seed+4.))-.5)*.34)*(1.-vUv.y*vUv.y), branch=vUv.x-(y-.45)*.9-(noise2(vec2(y*13.,seed+9.))-.5)*.3;
        float line=.010/(abs(x)+.006)+(y>.45&&y<.86?.004/(abs(branch)+.006):0.); gl_FragColor=vec4(vec3(1.,.93,1.1)*line*3.2*spark.w*(1.-vUv.y*vUv.y)*(1.-smoothstep(.5,1.,abs(vUv.x))),1.); }` };

export function makeDevil({ group }, ground, { look, tint = [.72, .43, .24], lumps, wind }) {
    const own = { devil: ground.uniforms.devil, big: { value: new THREE.Vector2(1, 0) }, spark: { value: new THREE.Vector4() }, lies: { value: new THREE.Vector3(0, 1, 0) }, seed: { value: 0 } }, given = { ...ground.uniforms, ...own, lumps: { value: lumps }, tint: { value: new THREE.Color(...tint) }, breeze: { value: new THREE.Vector2(...wind) } };
    const shape = new THREE.PlaneGeometry(2, 1); shape.translate(0, .5, 0);
    const column = new THREE.Mesh(shape, new THREE.ShaderMaterial({ uniforms: given, transparent: true, depthWrite: false, side: THREE.DoubleSide, fragmentShader: DEVIL(look),
        vertexShader: 'uniform vec4 devil; uniform vec2 big; varying vec3 vAt; void main(){ vec3 to=devil.xyz-cameraPosition; vec2 side=normalize(vec2(-to.z,to.x)); float tall=mix(2.5,27.,pow(devil.w,.8)), y=position.y*(tall+.6)-.6; vAt=devil.xyz+vec3(side.x*position.x*5.,y,side.y*position.x*5.)*big.x; float far=length(vAt-cameraPosition); vAt=mix(cameraPosition,vAt,max(.3,1.-3.4*big.x/far)); gl_Position=projectionMatrix*viewMatrix*vec4(vAt,1.); }' }));   // drawn nearer than it is, or the ground before its foot would cut it off
    const bolt = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ uniforms: given, ...SPARK, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
    for (const [m, order] of [[column, 3], [bolt, 6]]) { m.frustumCulled = false; m.renderOrder = order; m.visible = false; group.add(m); }
    let wait = 1.2, bright = 0;
    return {
        at: own.devil.value,
        // Spins on for a moment; sparks: whether any may jump
        update(dt, size = 1, sparks = false) {
            const d = own.devil.value, s = own.spark.value; column.visible = d.w > .004; own.big.value.x = size; own.big.value.y += dt * (.55 + .45 * d.w); bright = Math.max(0, bright - dt);
            if (!sparks) wait = Math.max(wait, .35); else if ((wait -= dt) < 0) { const a = Math.random() * TAU, y = .25 + 2.3 * Math.random() ** 1.5, r = .25 + .16 * y; s.set(Math.cos(a) * r, y, Math.sin(a) * r, 0); own.lies.value.set(Math.random() - .5, Math.random() * .7 + .1, Math.random() - .5).multiplyScalar(.62); own.seed.value = Math.random() * 90; bright = .11; wait = .12 + .7 * Math.random() ** 2; this.sparked = true; }
            s.w = bright > 0 ? (bright > .07 || bright < .035 ? 1 : .35) * d.w : 0; bolt.visible = s.w > 0;
        },
    };
}
