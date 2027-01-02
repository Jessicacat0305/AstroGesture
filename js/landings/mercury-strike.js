// The great impact on Mercury: a point of light falls out of the black sky, and far out on the plain it throws up everything that was there. Nothing slows that down, for there is no air:
// each grain flies its own arc, and together they make a cone that opens and runs out over the ground as a ring. All without a sound. The crater stays, with its bright rays
import * as THREE from 'three';
import { clamp, mix, reducedMotion } from '../helpers.js';
import { brief } from '../shaders.js';
import { NOISE, randomFrom, smooth } from './detail.js';

export const HITS = 8;                       // craters that are kept. After that the oldest gives way
const NEAREST = 620, FURTHEST = 1500, WIDE = .118;   // metres; and how wide a crater is, as a share of how far off
const FALL = .8, OVER = 9;                   // seconds: how long you see it come down, and after how long all of it has come to rest
const SLICES = 9, COLD = 30;                  // the rays reach all round you. They are painted while it is still falling, in so many goes. COLD: when the melted rock no longer glows, in seconds

// How far what flies that way gets, and so how bright the ground is there afterwards. d: a direction on the ground. seed: every crater's own
export const SPOKES = `
float spokes(vec2 d,float seed){ return noise2(d*4.1+seed*37.)*.42+noise2(d*11.3+seed*91.)*.34+noise2(d*29.+seed*13.)*.24; }
// What lies round a crater, u radii out: a blanket near its rim, and rays as far as the eye can see
float strewn(vec2 d,float u,float seed){ if(u>16.) return 0.; vec2 w=d/max(length(d),1e-4); float s=spokes(w,seed), far=smoothstep(.47,.63,s)*(.45+.75*noise2(vec2(u*1.1,s*40.+seed*7.)))*exp(-u*.12)*(1.-smoothstep(11.,16.,u)); return (u<1.?.35:exp((1.-u)*.95)*.95+far*smoothstep(1.,1.6,u)*1.15); }
`;
// For the land (js/landings/mercury.js). hits: x, z, radius and seed of each. fresh: which of them is so new that its rays are still on their way, and how much of its crater has been dug
export const HIT_LAND = `uniform vec4 hits[${HITS}]; uniform vec2 fresh;`;

// The arcs. A place on the cone: which way, and how deep in the crater it came from (0 the middle, which flies fastest). All in shares of `far`, how far off you are
const ARC = `uniform vec4 strike; uniform vec3 how; ${NOISE}${SPOKES}
const float FALLS=.066;
vec3 arc(float turn,float s,float age,float more,out float up){ vec2 d=vec2(sin(turn),-cos(turn)); float R=how.x/how.z*(1.-.85*exp(-max(age,0.)*3.2)), v=mix(.044,.252,pow(max(0.,1.-s),1.7))*(.80+.62*(spokes(d,how.y)-.3))*more, lift=.86-.12*s, t=age-.30*s*s; up=t;
  if(t<0.) return vec3(d.x*R*(.15+.85*s),0.,d.y*R*(.15+.85*s)); float y=v*sin(lift)*t-.5*FALLS*t*t, land=2.*v*sin(lift)/FALLS; up=t/land; float x=R*(.15+.85*s)+v*cos(lift)*min(t,land); return vec3(d.x*x,max(y,0.),d.y*x); }`;
const CURTAIN = look => ({
    vertexShader: `${ARC} attribute vec2 from; varying vec3 vAt, vOn; varying vec3 vArc; void main(){ float a=from.x*6.28318531, up, x; vec3 p=arc(a,from.y,strike.w,1.,up), q=arc(a+.01,from.y,strike.w,1.,x), r=arc(a,from.y+.01,strike.w,1.,x); vArc=vec3(from,up); vOn=cross(q-p,r-p); vOn/=max(length(vOn),1e-9);
        vAt=strike.xyz+p*how.z; gl_Position=projectionMatrix*viewMatrix*vec4(vAt,1.); }`,
    fragmentShader: brief(`uniform vec4 strike; uniform vec3 how, sun; varying vec3 vAt, vOn, vArc; ${NOISE}${look}
        void main(){ if(vArc.z<=0.||vArc.z>=1.) discard; vec3 ray=normalize(vAt-cameraPosition); float a=vArc.x, s=vArc.y, t=strike.w; vec2 d=vec2(sin(a*6.28318531),cos(a*6.28318531));
        float thread=noise2(d*34.+how.y*9.)*.35+noise2(d*90.+s*1.5)*.33+mix(noise2(d*230.+s*3.),noise2(d*720.+s*5.),smoothstep(1.,4.,t))*.32, lump=noise2(vec2(a*260.,s*9.-t*.5))*.5+noise2(d*19.+s*5.)*.5;
        float body=smoothstep(.30,.72,thread)*(.35+.9*lump)*mix(1.,smoothstep(.35,.62,noise2(vec2(a*700.,s*26.-t*1.3))),smoothstep(1.5,5.,t)*.75)*smoothstep(0.,.16,s)*mix(1.,.55,s), thin=1./(1.+t*t*.55), edge=1./max(.22,abs(dot(vOn,ray)));
        float solid=1.-exp(-body*thin*edge*2.1*smoothstep(1.,.80,vArc.z)), ahead=max(dot(ray,sun),0.), side=.5+.5*dot(vOn*sign(dot(vOn,sun)+1e-4),sun);
        vec3 col=vec3(.27,.245,.215)*SUNLIGHT*(.16+.34*side+.9*pow(ahead,6.))*(.35+1.1*thread)*mix(.4,1.,smoothstep(0.,1.4,t)); col+=vec3(1.9,.58,.13)*exp(-t*1.7)*smoothstep(.1,.9,s)+vec3(1.6,1.4,1.2)*exp(-t*6.);
        gl_FragColor=vec4(col,clamp(solid,0.,1.)*.93); }`),
});
// Grains and clods, each a short stroke along its way. Where one comes down it leaps once more
const GRAINS = {
    vertexShader: `${ARC} attribute vec4 one; uniform vec2 pixel; varying vec3 vLight; varying vec2 vAt;
        vec3 way(float t){ float up, more=.86+.34*one.z; vec3 p=arc(one.x*6.28318531,one.y,t,more,up); if(up>1.){ float v=mix(.05,.25,pow(max(0.,1.-one.y),1.7)), land=t*(1.-1./up), k=.014+.018*one.w, y=k*land-.5*FALLS*land*land*3.; p.y=max(0.,y); p+=vec3(sin(one.w*90.),0.,cos(one.w*90.))*k*.5*min(land,2.*k/(FALLS*3.)); } return p; }
        void main(){ float t=strike.w, up; arc(one.x*6.28318531,one.y,t,.86+.34*one.z,up); vec3 a=way(t-.030-.03*one.w), b=way(t); gl_Position=vec4(0.,0.,2.,1.); vAt=position.xy; if(t<.02||up<=0.||up>1.9||(up>1.&&b.y<=0.)) return;
        vec4 p=projectionMatrix*viewMatrix*vec4(strike.xyz+a*how.z,1.), q=projectionMatrix*viewMatrix*vec4(strike.xyz+b*how.z,1.); if(p.w<1.||q.w<1.) return; vec2 d=(q.xy/q.w-p.xy/p.w)/pixel; float l=length(d); d=l>1e-4?d/l:vec2(0.,1.); vec4 m=mix(p,q,position.y*.5+.5); float big=1.+1.6*pow(one.w,6.);
        m.xy+=(vec2(-d.y,d.x)*position.x*big+d*position.y)*pixel*m.w; gl_Position=m; vLight=(vec3(1.05,1.,.93)*(.10+.62*pow(one.z,3.))+vec3(2.2,.62,.13)*exp(-t*(1.1+2.*one.w)))*(1.-smoothstep(1.3,1.9,up))*min(1.,5./(l+4.)+.15)*mix(.25,1.,smoothstep(.0,1.3,t)); }`,
    fragmentShader: 'varying vec3 vLight; varying vec2 vAt; void main(){ float x=1.-abs(vAt.x); gl_FragColor=vec4(vLight*x*(1.-vAt.y*vAt.y*.6),1.); }',
};
// What falls: a rock in the sunlight, no more than a star. And the flash, and the glowing gas that is gone again at once
const SPARK = {
    vertexShader: `uniform vec4 strike; uniform vec3 how, fall; uniform vec2 pixel; varying vec2 vAt; varying float vKind; void main(){ vAt=position.xy; vKind=position.z; float t=strike.w; gl_Position=vec4(0.,0.,2.,1.);
        if(vKind<.5){ if(t>=0.) return; vec4 p=projectionMatrix*viewMatrix*vec4(strike.xyz+fall*(-t+.028)*how.z*2.6,1.), q=projectionMatrix*viewMatrix*vec4(strike.xyz+fall*-t*how.z*2.6,1.); if(p.w<1.||q.w<1.) return; vec2 d=(q.xy/q.w-p.xy/p.w)/pixel; d/=max(length(d),1e-4); vec4 m=mix(p,q,position.y*.5+.5); float w=mix(1.6,4.2,smoothstep(-.8,0.,t)); m.xy+=(vec2(-d.y,d.x)*position.x+d*position.y)*w*pixel*m.w; gl_Position=m; }
        else { if(t<0.||t>1.6) return; vec4 p=viewMatrix*vec4(strike.xyz+vec3(0.,how.z*.012,0.),1.); p.xy+=position.xy*how.z*.62; gl_Position=projectionMatrix*p; gl_Position.z=gl_Position.w*.0; } }`,
    fragmentShader: `uniform vec4 strike; varying vec2 vAt; varying float vKind; void main(){ float t=strike.w; if(vKind<.5){ gl_FragColor=vec4(vec3(5.,4.8,4.4)*(1.-abs(vAt.x))*(1.-vAt.y*vAt.y)*smoothstep(-.8,-.5,t),1.); return; }
        float r=length(vAt)*1.6, grown=.10+.75*(1.-exp(-t*5.)), ball=exp(-pow(r/grown,2.)*3.2)*exp(-t*6.5)*4., core=exp(-r*r*900./(1.+t*90.))*exp(-t*9.)*60.; gl_FragColor=vec4(mix(vec3(1.,.50,.20),vec3(1.,.97,.93),exp(-t*4.))*(ball+core)*smoothstep(1.6,1.,r),1.); }`,
};

// given: what the ground's shaders know. redo(which, yaw, wide, near, far): has the land worked out again (js/landings/ground.js)
export function makeStrike({ group }, ground, { look, kept }) {
    const u = ground.uniforms, { strike, how, blast, hits, fresh, front } = u, rand = randomFrom(5), sheet = new THREE.PlaneGeometry(2, 2), parts = [], add = (mesh, order) => { mesh.frustumCulled = false; mesh.renderOrder = order; mesh.visible = false; group.add(mesh); parts.push(mesh); return mesh; };
    const pixel = { value: new THREE.Vector2() }, fall = { value: new THREE.Vector3(.30, .92, -.12).normalize() }, given = { ...u, pixel, fall }, see = { transparent: true, depthWrite: false, side: THREE.DoubleSide }, add_ = { ...see, blending: THREE.AdditiveBlending };
    const n = 320, m = 40, from = new Float32Array((n + 1) * (m + 1) * 2), index = []; for (let j = 0; j <= m; j++) for (let i = 0; i <= n; i++) { const k = j * (n + 1) + i; from[k * 2] = i / n; from[k * 2 + 1] = (j / m) ** 1.3; if (i < n && j < m) index.push(k, k + 1, k + n + 1, k + 1, k + n + 2, k + n + 1); }
    const cone = new THREE.BufferGeometry().setAttribute('from', new THREE.BufferAttribute(from, 2)).setAttribute('position', new THREE.BufferAttribute(new Float32Array(from.length * 1.5), 3)).setIndex(index); add(new THREE.Mesh(cone, new THREE.ShaderMaterial({ uniforms: given, ...CURTAIN(look), ...see })), 3);
    const many = matchMedia('(pointer: coarse)').matches ? 3000 : 9000, grains = new THREE.InstancedBufferGeometry(); grains.index = sheet.index; grains.attributes.position = sheet.attributes.position; grains.setAttribute('one', new THREE.InstancedBufferAttribute(Float32Array.from({ length: many * 4 }, (_, i) => i % 4 === 1 ? .04 + .92 * rand() ** 1.2 : rand()), 4)); grains.instanceCount = many;
    add(new THREE.Mesh(grains, new THREE.ShaderMaterial({ uniforms: given, ...GRAINS, ...add_ })), 4);
    const two = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([0, 1].flatMap(k => [-1, -1, k, 1, -1, k, 1, 1, k, -1, 1, k]), 3)).setIndex([0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7]); add(new THREE.Mesh(two, new THREE.ShaderMaterial({ uniforms: given, ...SPARK, ...add_, depthTest: true })), 5);

    const list = hits.value; let next = list.filter(h => h.z > 0).length % HITS, newest = -1, slice = SLICES, yaw = 0, turn = 0;
    const bounds = Array.from({ length: SLICES + 1 }, (_, i) => 1.2 * (38000 / 1.2) ** (i / SLICES)), all = () => { ground.again(0, 0, Math.PI, bounds[slice], bounds[slice + 1]); slice++; };
    const dig = which => { const far = how.value.z, wide = 3.2 * how.value.x / far; ground.again(which, yaw, Math.atan(wide), far * Math.max(.3, 1 - wide), far * (1 + wide * (which ? 1.5 : 1))); };
    const it = {
        busy: false, age: -9, get yaw() { return yaw; },
        // Something comes down at so far off in the direction of a ray, never nearer than is safe
        call(ray, r) {
            if (it.busy || slice < SLICES) return false; const far = clamp(r, NEAREST, FURTHEST); yaw = Math.atan2(ray.x, -ray.z); const x = Math.sin(yaw) * far, z = -Math.cos(yaw) * far, old = list[next];
            how.value.set(far * WIDE * mix(.85, 1.1, Math.random()), Math.random(), far); strike.value.set(x, ground.height(x, z), z, -FALL); front.value = 1; old.set(x, z, how.value.x, how.value.y); newest = next; fresh.value.set(newest, 0); next = (next + 1) % HITS; slice = 0; it.busy = true; it.age = -FALL;
            kept.set('hits', list.filter(h => h.z > 0).map((_, i, a) => list[(next + i) % a.length].toArray().map(v => +v.toFixed(4)))); return true;
        },
        // Everything lies still at once, and has gone cold
        rest() { if (it.busy) it.age = COLD; else if (strike.value.w >= 0) strike.value.w = COLD; },
        update(dt) {
            if (!it.busy) { if (slice < SLICES) all(); if (strike.value.w >= 0) strike.value.w += dt; return; }
            it.age += dt; const t = it.age, { z: far } = how.value; strike.value.w = t; for (const p of parts) p.visible = !reducedMotion && t < OVER - 1; parts[2].visible &&= t < 1.6; pixel.value.set(2 / innerWidth, 2 / innerHeight);
            if (slice < SLICES) { do all(); while (t > -.1 && slice < SLICES); }
            if (t > 0) {
                // With Reduce Motion it is simply there, and its light comes and goes softly
                front.value = reducedMotion ? 1e6 : far * .10 + far * 1.5 * (1 - Math.exp(-Math.max(0, t - .5) * .42)); const grown = 1 - Math.exp(-t * 4.2);
                if (fresh.value.y < 1) { fresh.value.y = reducedMotion || t > 1.15 ? 1 : grown; if (fresh.value.y < 1) dig(turn = 1 - turn); else { dig(0); dig(1); } }   // its shape and its light take turns, which nobody can tell
                blast.value.set(strike.value.x, strike.value.y + far * (.012 + .30 * (reducedMotion ? 1 : 1 - Math.exp(-t * 2.1))), strike.value.z, reducedMotion ? .25 * smooth(0, .6, t) * Math.exp(-t * .9) : (Math.exp(-t * 2.5) + .25 * Math.exp(-t * .9)) * smooth(0, .03, t));
            }
            if (t >= OVER) { it.busy = false; front.value = 1e6; blast.value.w = 0; fresh.value.set(-1, 1); slice = 0; for (const p of parts) p.visible = false; }   // and now its rays belong to the land like all others
        },
    };
    return it;
}
// What the shaders know of it from the first. kept: the craters that were made on earlier days, if they can still be read
const whole = hit => Array.isArray(hit) && hit.length === 4 && hit.every(Number.isFinite) ? hit : [0, 0, 0, 0];
export const strikeLooks = kept => ({ strike: { value: new THREE.Vector4(0, 0, -1000, -99) }, how: { value: new THREE.Vector3(1, 0, 1000) }, blast: { value: new THREE.Vector4(0, 0, -1000, 0) }, hits: { value: Array.from({ length: HITS }, (_, i) => new THREE.Vector4(...whole(kept.more.hits?.[i]))) }, fresh: { value: new THREE.Vector2(-1, 1) }, front: { value: 1e6 } });
