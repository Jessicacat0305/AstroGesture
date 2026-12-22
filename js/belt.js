// belt.js — the asteroid belt between Mars and Jupiter, and the comet that falls past the Sun.

import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { camera } from './scene.js';
import { state } from './state.js';
import { additive, shared, solarSystem } from './space.js';
import { damp, narrow } from './helpers.js';
import { NOISE, RIPPLE } from './shaders.js';
import { onOrbit, orbitOf, PIXELS, pixels } from './orbits.js';
import { openness, RINGS_REACH } from './worlds/saturn.js';

const BELT_SPEED = 0.012;
const ROCKS = 9000, GRAINS = 15000, SHAPES = 4;
const CLOSE = 0.0036, CLOSEST = 90;   // a rock this big for its distance is drawn finely; at most so many of each shape at once
const MIDDLE = 1025, SPREAD = 125, TALL = 24;
const GAPS = [[996, 9], [1066, 11], [1112, 7]];   // Jupiter keeps sweeping these lanes empty

// The same numbers every time, so the belt is always the one that was checked
let turn = 7; const random = () => { turn = turn + 0x6D2B79F5 | 0; let t = Math.imul(turn ^ turn >>> 15, 1 | turn); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const gauss = () => (random() + random() + random() - 1.5) / 1.5;
const facing = () => new THREE.Vector3(gauss(), gauss(), gauss()).normalize();

// --- The shapes: a lump with sides knocked off it, and craters in it ---
function rock(detail, { cuts, pits, lumps }) {
    const high = p => {
        let r = 1; for (const [d, k] of lumps) r += k * Math.sin(p.dot(d) * 2.6 + k * 90);
        for (const [d, k] of cuts) { const c = p.dot(d); if (c > .1) { const flat = k / c, h = Math.max(.12 - Math.abs(r - flat), 0) / .12; r = Math.min(r, flat) - h * h * .03; } }   // softly, or the edges would look sawn
        for (const [d, wide, deep] of pits) { const x = Math.acos(Math.min(1, p.dot(d))) / wide; if (x < 1.6) r += deep * wide * (x < 1 ? -.55 * (1 - x * x) + .18 * x ** 6 : .18 * (1 - (x - 1) / .6) ** 2); }
        return r;
    };
    const ball = new THREE.IcosahedronGeometry(1, detail); ball.deleteAttribute('uv'); ball.deleteAttribute('normal');
    const geo = mergeVertices(ball), at = geo.attributes.position, normal = new Float32Array(at.count * 3), p = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3(), u = new THREE.Vector3(), v = new THREE.Vector3(), wide = .5 / (detail + 1);
    for (let i = 0; i < at.count; i++) {
        p.fromBufferAttribute(at, i).normalize(); u.set(p.y, p.z, p.x).cross(p).normalize(); v.crossVectors(p, u);
        const out = (way, k, to) => { to.copy(p).addScaledVector(way, k).normalize(); return to.multiplyScalar(high(to)); };
        const e = out(u, wide, a).clone().sub(out(u, -wide, b)), f = out(v, wide, a).clone().sub(out(v, -wide, b)); e.cross(f).normalize().toArray(normal, i * 3);
        p.multiplyScalar(high(p)); at.setXYZ(i, p.x, p.y, p.z);
    }
    geo.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
    return geo;
}
const shapes = Array.from({ length: SHAPES }, () => ({
    lumps: Array.from({ length: 5 }, () => [facing(), .05 + random() * .09]), cuts: Array.from({ length: 7 }, () => [facing(), .72 + random() * .2]),
    pits: Array.from({ length: 16 }, () => [facing(), .12 + random() ** 2 * .55, .35 + random() * .3]),
}));

// --- How everything in the belt moves: out of the way of your hand, and into the Sun as you crush it ---
const DRIFT = `uniform vec4 reach, late, worlds[8], rings; uniform float worldFar[8], ringsOpen, pull; varying vec3 vWP; varying float vFelt; ${PIXELS} ${RIPPLE}
// None is seen in front of a world: over a bright one they look like dirt. worlds = which way each is, and how big it looks. 0 = this one would be in the way.
// Nor in front of Saturn's rings, which look like an oval from here: rings = which way that is longest and how long it is, ringsOpen = how high it is for its length
float clearOf(vec3 w){ vec3 d=w-cameraPosition; float far=length(d), k=1.; d/=far; for(int i=0;i<8;i++) if(far<worldFar[i]&&dot(d,worlds[i].xyz)>0.) k*=smoothstep(1.02,1.25,length(cross(d,worlds[i].xyz))/worlds[i].w);
  vec3 s=worlds[5].xyz; float z=dot(d,s); if(far<worldFar[5]&&z>.5){ d=d/z-s; k*=smoothstep(1.02,1.12,length(vec2(dot(d,rings.xyz),dot(d,cross(s,rings.xyz))/ringsOpen))/rings.w); } return k; }
// The line your hand points along, and how far from it something is
vec3 aside(vec3 w, vec4 line, float swirl){ vec3 d=w-cameraPosition; float z=dot(d,line.xyz), R=clamp(z*.12,1.,150.); vec3 q=d-line.xyz*z; float l=length(q), f=line.w*exp(-l*l/(R*R))*step(0.,z);
  vFelt=max(vFelt,f*(1.-swirl*.4)); vec3 n=q/(l+R*.12); return (n*(1.-swirl*.55)+cross(line.xyz,n)*swirl)*vec3(1.,.3,1.)*R*.62*f; }   // mostly sideways, or the belt would rise in front of what you point at
vec3 drift(vec3 w, float seed, inout float big, inout float heat){
  if(pull>0.){ float go=clamp((pull-seed*.8)/.62,0.,1.), r=length(w.xz), to=mix(r,14.,go*go*go), a=1.15*log(r/to), c=cos(a), s=sin(a);   // each lets go at its own moment
    w=vec3(w.x*c+w.z*s,w.y,w.z*c-w.x*s)*(to/r); big=1.-smoothstep(.9,1.,go); heat=smoothstep(620.,60.,to)*step(1e-4,go); }
  w.y+=ripple(w); vFelt=0.;
  if(reach.w+late.w>.003) w+=aside(w,reach,0.)+aside(w,late,.8)*(.6+.6*seed);
  vec3 d=w-cameraPosition; float l=length(d); return cameraPosition+d*(pow(l*l*l*l+4.1e6,.25)/l); }   // they swing round you too: none comes nearer than 45
`;
const LIGHT = `const vec3 EMBER=vec3(1.,.43,.13);`;

const ROCK_V = `attribute vec4 place, spin; attribute vec3 squash; uniform float time; uniform vec4 eye, words; varying vec3 vN, vP; varying float vS, vHeat, vPx, vKind; ${DRIFT}
mat3 turned(vec3 a, float r){ float c=cos(r), s=sin(r), k=1.-c; return mat3(a.x*a.x*k+c,a.x*a.y*k+a.z*s,a.x*a.z*k-a.y*s,a.x*a.y*k-a.z*s,a.y*a.y*k+c,a.y*a.z*k+a.x*s,a.x*a.z*k+a.y*s,a.y*a.z*k-a.x*s,a.z*a.z*k+c); }
void main(){ float big=1.; vHeat=0.; vS=spin.w; vKind=fract(spin.w*57.31);
  vec3 w=drift((modelMatrix*vec4(place.xyz,1.)).xyz,spin.w,big,vHeat); big*=clearOf(w);
  float far=length(w-cameraPosition), px=point(far);
  // Nor is a big one seen behind the words of the card. words = which side of the picture they are on, how much they are there, and how far from the middle they begin
  if(words.z>0.){ vec4 c=projectionMatrix*viewMatrix*vec4(w,1.); big*=1.-words.z*smoothstep(words.w,words.w+.2,dot(c.xy,words.xy)/max(c.w,1.))*smoothstep(2.,5.,place.w/px); }
  float size=place.w*big, shown=max(size,px*.62*step(1e-3,big)); vPx=size/px;   // never smaller than a pixel or so: it gets fainter instead, or it would twinkle
  mat3 R=turned(spin.xyz,time*(.12+.5*fract(spin.w*13.7))/(.6+place.w*.35)+spin.w*50.+vFelt*(2.5+4.*vS));
  vP=position; vN=mat3(modelMatrix)*(R*normalize(normal/squash)); vWP=w+mat3(modelMatrix)*(R*(position*squash))*shown;
  gl_Position=projectionMatrix*viewMatrix*vec4(vWP,1.);
#ifndef FINE
  if(place.w>eye.w*distance(place.xyz,eye.xyz)) gl_Position=vec4(2.,2.,2.,1.);   // the fine ones stand in for these
#endif
}`;
const ROCK_F = `uniform float rockDim; uniform vec4 reach; varying vec3 vN, vP, vWP; varying float vS, vHeat, vPx, vKind, vFelt; ${LIGHT}
#ifdef FINE
${NOISE}
float ground(vec3 p){ float a=vn(p*3.1+vS*40.), b=vn(p*7.3+9.), c=vn(p*17.+vS*20.); return a*.10-.055*smoothstep(.55,.8,b)+.018*smoothstep(.8,.86,b)+.022*c; }
#endif
void main(){ vec3 N=normalize(vN), L=normalize(-vWP), V=normalize(cameraPosition-vWP); float mottle=.5;
#ifdef FINE
  float fine=smoothstep(5.,26.,vPx);
  if(fine>0.){ // which way the small bumps lean, from the height a little way off in the picture's own directions
    vec3 dx=dFdx(vWP), dy=dFdy(vWP), px=dFdx(vP), py=dFdy(vP); float h=ground(vP), hx=ground(vP+px)-h, hy=ground(vP+py)-h, s=length(dx)/max(length(px),1e-6);
    vec3 r1=cross(dy,N), r2=cross(N,dx); float det=dot(dx,r1); N=normalize(N-(r1*hx+r2*hy)*s*sign(det)/max(abs(det),1e-6)*fine*1.15); mottle=mix(.5,vn(vP*2.3+vS*70.)*.7+vn(vP*31.)*.3,fine); }
#endif
  float mu=dot(N,L), lit=max(mu,0.), see=max(dot(N,V),.04);
  vec3 stone=mix(vec3(.105,.095,.09),vec3(.36,.27,.195),smoothstep(.45,.95,vKind)); stone*=.65+.7*mottle; stone*=.7+.6*vS;
  float metal=step(.955,fract(vKind*31.7)), ice=step(.975,fract(vKind*17.3)); stone=mix(stone,vec3(.42,.39,.36),metal*.6); stone=mix(stone,vec3(.52,.6,.66),ice*.8);
  vec3 c=stone*2.5*lit/(lit+see)*smoothstep(0.,.12,mu)*mix(1.,1.35,lit);
  float shine=pow(max(dot(N,normalize(L+V)),0.),mix(38.,60.,ice)); c+=(metal*vec3(1.,.86,.68)+ice*vec3(.8,.93,1.))*shine*smoothstep(0.,.1,mu)*2.6;
  vec3 d=vWP-cameraPosition, to=normalize(reach.xyz*dot(d,reach.xyz)-d-reach.xyz*6.); c+=(stone+.05)*EMBER*vFelt*max(dot(N,to),0.)*2.6;   // the light of your hand
  c+=stone*.010; float faint=min(vPx/.62,1.); gl_FragColor=vec4(c*rockDim*faint*faint,1.);
  if(vHeat>0.) gl_FragColor.rgb+=mix(vec3(1.5,.36,.05),vec3(1.7,2.,2.8),vHeat*vHeat)*vHeat; }`;   // white-hot by the time they arrive

// Grit too small to have a shape: it glitters, more so with the Sun behind it
const GRAIN_V = `attribute vec4 place; uniform float time, rockDim; varying vec3 vC; ${DRIFT} ${LIGHT}
void main(){ float big=1., heat=0., s=fract(place.w*37.7); vec3 w=drift((modelMatrix*vec4(place.xyz,1.)).xyz,place.w,big,heat); big*=clearOf(w); vWP=w; vec3 d=w-cameraPosition; float far=length(d), toSun=dot(d/far,normalize(-w));
  float size=.42+1.1*s*s*s*s, px=size/point(far), wide=clamp(px*1.5,1.3,2.5), glitter=.55+.45*sin(time*(.5+1.9*s)+place.w*300.);
  vC=(mix(vec3(.62,.52,.42),vec3(.8,.82,.86),step(.8,s))*(.26+1.1*pow(max(toSun,0.),5.))*glitter+EMBER*vFelt*.9)*min(px*px*3.,1.)*big*rockDim*smoothstep(50.,190.,far)+mix(vec3(1.5,.36,.05),vec3(1.7,2.,2.8),heat)*heat*.6;
  gl_Position=big>.05?projectionMatrix*viewMatrix*vec4(w,1.):vec4(2.,2.,2.,1.); gl_PointSize=wide*pixels.y; }`;
const GRAIN_F = `varying vec3 vC, vWP; void main(){ vec2 q=gl_PointCoord*2.-1.; gl_FragColor=vec4(vC*max(1.-dot(q,q),0.),1.); }`;

// The finest dust: a thin sheet, seen through more of it the lower you look along it
const VEIL_V = `varying vec3 vWP, vP; void main(){ vP=position; vec4 w=modelMatrix*vec4(position,1.); vWP=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`;
const VEIL_F = `uniform float rockDim, pull, born; uniform vec4 reach; varying vec3 vWP, vP; ${NOISE} ${LIGHT}
void main(){ float r=length(vP.xz), a=atan(vP.z,vP.x), x=(r-${MIDDLE}.)/${SPREAD}.; vec3 d=vWP-cameraPosition; float far=length(d); d/=far; float up=abs(d.y);
  float lane=1.; ${GAPS.map(([at, wide]) => `lane*=1.-.5*exp(-(r-${at}.)*(r-${at}.)/${(wide + 3) ** 2}.);`).join(' ')}
  vec3 q=vec3(cos(a)*4.,r*.017,sin(a)*4.); float n=fbm(q+vn(q*.7+3.)*.8), dens=exp(-x*x*2.4)*lane*(.3+1.4*smoothstep(.3,.75,n));   // drawn out along the way it goes round
  float ahead=pow(max(dot(d,normalize(-vWP)),0.),4.), depth=smoothstep(.02,.13,up)/(up+.22)*smoothstep(120.,520.,far);
  vec3 h=vWP-cameraPosition; float z=dot(h,reach.xyz), R=clamp(z*.12,1.,150.), l=length(h-reach.xyz*z), f=reach.w*exp(-l*l/(R*R))*step(0.,z);
  gl_FragColor=vec4((vec3(.62,.44,.28)*(.022+.085*ahead)+EMBER*f*.05)*dens*depth*(1.-f*.75)*rockDim*max(1.-pull*1.6,0.)*born*born,1.); }`;

const look = { ...shared, pixels, worlds: { value: Array.from({ length: 8 }, () => new THREE.Vector4(0, 0, 1, 1)) }, worldFar: { value: new Array(8).fill(0) }, rings: { value: new THREE.Vector4(1, 0, 0, 0) }, ringsOpen: { value: 1 }, words: { value: new THREE.Vector4() }, born: { value: 1 }, reach: { value: new THREE.Vector4(0, 0, -1, 0) }, late: { value: new THREE.Vector4(0, 0, -1, 0) }, eye: { value: new THREE.Vector4(0, 0, 0, CLOSE) } };
// Everything in the belt turns with it. `count` is how many rocks there are: the film has them born one by one
export const belt = new THREE.Group();
const place = new Float32Array(ROCKS * 4), spin = new Float32Array(ROCKS * 4), squash = new Float32Array(ROCKS * 3), plain = [], fine = [];
let count = ROCKS;
{
    // Families: most rocks travel near others, pieces of something that broke. The lanes stay empty
    const homes = Array.from({ length: 70 }, () => [MIDDLE + gauss() * SPREAD, random() * Math.PI * 2, 22 + random() * 46, .11 + random() ** 2 * .45, gauss() * TALL * .7]);
    const spot = () => {
        for (;;) {
            const home = random() < .45 ? homes[random() ** 1.6 * homes.length | 0] : null;
            const r = home ? home[0] + gauss() * home[2] : MIDDLE + gauss() * SPREAD * 1.15, a = home ? home[1] + gauss() * home[3] : random() * Math.PI * 2;
            if (GAPS.some(([at, wide]) => Math.abs(r - at) < wide && random() < .9) || !home && random() < .45 + .45 * Math.sin(a * 3 + r * .01) * Math.sin(a * 7 + 1)) continue;
            return [Math.cos(a) * r, home ? home[4] + gauss() * TALL * .8 : gauss() * TALL * (1 + random()), Math.sin(a) * r];
        }
    };
    const v = new THREE.Vector3();
    for (let i = 0; i < ROCKS; i++) {
        place.set([...spot(), Math.min(.42 / (random() + .0012) ** .47, 8)], i * 4);   // for each boulder there are hundreds of stones
        facing().toArray(spin, i * 4); spin[i * 4 + 3] = random(); v.set(1, .62 + random() * .3, .72 + random() * .25).toArray(squash, i * 3);
    }
    const lists = (from, n, step = 1) => { const l = [new Float32Array(n * 4), new Float32Array(n * 4), new Float32Array(n * 3)]; for (let k = 0; k < n && from >= 0; k++) copy(from + k * step, l, k); return l; };
    const build = (geo, l, material) => {
        const g = new THREE.InstancedBufferGeometry(); g.index = geo.index; Object.assign(g.attributes, geo.attributes);
        ['place', 'spin', 'squash'].forEach((name, k) => g.setAttribute(name, new THREE.InstancedBufferAttribute(l[k], k < 2 ? 4 : 3)));
        const mesh = new THREE.Mesh(g, material); mesh.frustumCulled = false; belt.add(mesh); return mesh;
    };
    const how = { uniforms: look, vertexShader: ROCK_V, fragmentShader: ROCK_F }, far = new THREE.ShaderMaterial(how), near = new THREE.ShaderMaterial({ ...how, defines: { FINE: 1 } });
    shapes.forEach((shape, k) => {
        plain.push(build(rock(1, shape), lists(k, Math.ceil((ROCKS - k) / SHAPES), SHAPES), far));
        const l = lists(-1, CLOSEST), mesh = build(rock(8, shape), l, near); for (const a of ['place', 'spin', 'squash']) mesh.geometry.attributes[a].setUsage(THREE.DynamicDrawUsage); fine.push({ mesh, l });
    });

    const grains = new Float32Array(GRAINS * 4); for (let i = 0; i < GRAINS; i++) grains.set([...spot(), random()], i * 4);
    const g = new THREE.BufferGeometry(); g.setAttribute('place', new THREE.BufferAttribute(grains, 4)); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(GRAINS * 3), 3));
    const grit = new THREE.Points(g, new THREE.ShaderMaterial({ ...additive, uniforms: look, vertexShader: GRAIN_V, fragmentShader: GRAIN_F }));
    const sheet = new THREE.RingGeometry(MIDDLE - SPREAD * 1.7, MIDDLE + SPREAD * 1.7, 160, 1); sheet.rotateX(-Math.PI / 2);
    const veil = new THREE.Mesh(sheet, new THREE.ShaderMaterial({ ...additive, transparent: false, side: THREE.DoubleSide, uniforms: look, vertexShader: VEIL_V, fragmentShader: VEIL_F })); veil.renderOrder = -1;   // before anything solid, or it would cut every rock it touches in two
    grit.frustumCulled = veil.frustumCulled = false; belt.add(grit, veil); solarSystem.add(belt);
    Object.defineProperty(belt, 'count', { get: () => count, set(n) { count = n; plain.forEach((m, k) => { m.geometry.instanceCount = Math.max(0, Math.ceil((n - k) / SHAPES)); }); g.setDrawRange(0, Math.round(GRAINS * n / ROCKS)); look.born.value = n / ROCKS; } });
    belt.count = ROCKS;
}
function copy(i, l, k) { for (let j = 0; j < 4; j++) { l[0][k * 4 + j] = place[i * 4 + j]; l[1][k * 4 + j] = spin[i * 4 + j]; } for (let j = 0; j < 3; j++) l[2][k * 3 + j] = squash[i * 3 + j]; }

// The rocks close enough to see properly are handed to the finely made shapes. If there are too many, only the nearest are
const from = new THREE.Vector3();
function sort() {
    const e = look.eye.value; from.copy(camera.position); belt.worldToLocal(from); e.set(from.x, from.y, from.z, CLOSE);
    for (let tries = 0; tries < 12; tries++, e.w *= 1.25) {
        const n = [0, 0, 0, 0], k2 = (e.w * .98) ** 2; let full = false;
        for (let i = 0, o = 0; i < count && !full; i++, o += 4) {
            const x = place[o] - e.x, y = place[o + 1] - e.y, z = place[o + 2] - e.z, s = place[o + 3];
            if (s * s > k2 * (x * x + y * y + z * z)) { const k = i % SHAPES; if (n[k] === CLOSEST) full = true; else copy(i, fine[k].l, n[k]++); }
        }
        if (full) continue;
        fine.forEach(({ mesh, l }, k) => { const g = mesh.geometry; mesh.visible = n[k] > 0; g.instanceCount = n[k]; ['place', 'spin', 'squash'].forEach((a, j) => { const list = g.attributes[a]; list.clearUpdateRanges(); list.addUpdateRange(0, n[k] * list.itemSize); list.needsUpdate = true; }); });
        return;
    }
}

// --- The comet: a long, leaning path that takes it close round the Sun ---
// It falls faster and faster, whips round, and climbs away. Its tails point away from the Sun the whole time
export const cometOrbit = new THREE.Group();
const COMET = { ...orbitOf({ dist: 1720, e: .74, inc: 0, node: 0, peri: 0 }), seconds: 88 }, START = -1.55;   // START: how far round it is when you arrive, on its way in
cometOrbit.quaternion.setFromRotationMatrix((() => {
    const close = new THREE.Vector3(.62, -.34, .70).normalize(), way = new THREE.Vector3(-.62, .34, .55).normalize(), up = new THREE.Vector3().crossVectors(close, way).normalize();
    return new THREE.Matrix4().makeBasis(close, up, new THREE.Vector3().crossVectors(close, up));   // the first is where it passes nearest, the last points back the way it came
})());
solarSystem.add(cometOrbit);
const tail = { time: shared.time, rockDim: shared.rockDim, pixels, at: { value: new THREE.Vector3() }, away: { value: new THREE.Vector3(1, 0, 0) }, back: { value: new THREE.Vector3() }, heat: { value: 0 } };   // where it is, which way is away from the Sun, which way it came from, and how hard the Sun is boiling it
const CLEAR = `mix(.35,1.,rockDim)`;   // quieter while you visit a world
{
    const flat = (across, along) => { const g = new THREE.PlaneGeometry(2, 1, across, along); g.translate(0, .5, 0); return g; };
    const add = (geo, vertexShader, fragmentShader) => { const m = new THREE.Mesh(geo, new THREE.ShaderMaterial({ ...additive, side: THREE.DoubleSide, uniforms: tail, vertexShader, fragmentShader })); m.frustumCulled = false; cometOrbit.add(m); };
    // Dust: heavier grains lag further behind, so the tail opens into a fan and bends. x = how heavy, y = how far out
    add(flat(24, 64), `uniform vec3 at, away, back; uniform float heat; varying vec2 vAt; varying vec3 vWP; varying float vTurn;
      void main(){ vAt=vec2(position.x*.5+.5,position.y); float s=vAt.y*(260.+780.*heat), lag=mix(.10,1.,vAt.x)*.029*pow(s,1.5)*(.35+.65*heat);
        vec3 p=at+away*s*mix(1.,.86,vAt.x)+back*(lag+(vAt.x-.4)*(1.-exp(-s*.02))*16.), n=normalize(mat3(modelMatrix)*cross(away,back)); vec4 w=modelMatrix*vec4(p,1.); vWP=w.xyz; vTurn=abs(dot(n,normalize(cameraPosition-vWP))); gl_Position=projectionMatrix*viewMatrix*w; }`,
      `uniform float heat, time, rockDim; varying vec2 vAt; varying vec3 vWP; varying float vTurn; ${NOISE}
      void main(){ float x=vAt.x, y=clamp(vAt.y,0.,1.), band=fbm(vec3(x*9.+y*1.2,y*1.6-time*.05,2.)), streak=fbm(vec3(x*34.,y*2.2-time*.07,7.)), across=x*22.-y*30.+fbm(vec3(x*3.,y*4.,1.))*5., rib=.5+.5*sin(across+time*.25);
        float edge=smoothstep(0.,.16,x)*smoothstep(1.,.35,x), along=pow(1.-y,1.9)*(1.+1.1*exp(-y*16.))*smoothstep(0.,.02,y), dens=edge*along*(.25+.9*smoothstep(.2,.75,band)+.5*smoothstep(.35,.75,streak))*mix(1.,.72+.5*rib,smoothstep(.1,.5,y));
        gl_FragColor=vec4(mix(vec3(1.,.80,.52),vec3(1.,.56,.24),smoothstep(0.,.7,y+x*.3))*dens*(.10+.36*heat)*smoothstep(.02,.35,vTurn)*${CLEAR},1.); }`);
    // Gas: straight, thin and blue, in threads that stream outwards
    add(flat(1, 40), `uniform vec3 at, away; uniform float heat; varying vec3 vAt, vWP; varying float vTurn;
      void main(){ vec3 p=at+away*position.y*(420.+1150.*heat); vec3 w=(modelMatrix*vec4(p,1.)).xyz, a=normalize(mat3(modelMatrix)*away), side=cross(a,normalize(w-cameraPosition)); vTurn=length(side);
        float wide=2.+13.*(1.-exp(-position.y*24.))+58.*position.y; vAt=vec3(position.x*wide,position.y,wide); w+=side/max(vTurn,1e-3)*vAt.x*length(modelMatrix[0]); vWP=w; gl_Position=projectionMatrix*viewMatrix*vec4(w,1.); }`,
      `uniform float heat, time, rockDim; varying vec3 vAt, vWP; varying float vTurn; ${NOISE}
      void main(){ float x=vAt.x/vAt.z, y=clamp(vAt.y,0.,1.), px=fwidth(x), s=0.; for(int i=0;i<7;i++){ float k=float(i), o=(fract(k*.618+.13)*2.-1.)*.72, wave=(vn(vec3(y*5.-time*.55,k*9.,1.))-.5)*.34*y+(vn(vec3(y*15.-time*1.1,k*5.,4.))-.5)*.08*y, w=max(.022+.05*fract(k*.37),px*.8), d=(x-o*smoothstep(0.,.5,y)-wave)/w;
          s+=exp(-d*d)*(.35+.65*fract(k*.77))*min(1.,.05/w)*(.45+1.1*vn(vec3(y*9.-time*.9,k*3.,8.)))*smoothstep(1.,.45+.5*fract(k*.53),y); }
        float soft=exp(-x*x*7.)*.12*(1.-y); gl_FragColor=vec4(mix(vec3(.55,.80,1.),vec3(.22,.46,1.),smoothstep(0.,.35,y))*(s*pow(1.-y,.8)+soft)*(1.+.6*exp(-y*20.))*smoothstep(0.,.012,y)*(.14+.34*heat)*smoothstep(.0,.3,vTurn)*(1.-x*x)*${CLEAR},1.); }`);
    // The head: a grain of white fire in a green breath, brightest on the side that faces the Sun
    add(new THREE.PlaneGeometry(2, 2), `uniform vec3 at, away; uniform float heat; varying vec2 vAt, vSun; varying vec3 vWP; varying float vPx; ${PIXELS}
      void main(){ vec4 v=viewMatrix*modelMatrix*vec4(at,1.); float size=max((34.+40.*heat)*length(modelMatrix[0]),0.); vAt=position.xy; vSun=-(mat3(viewMatrix)*(mat3(modelMatrix)*away)).xy; vSun/=max(length(modelMatrix[0]),1e-4); vPx=size/point(-v.z);
        v.xy+=position.xy*size; vWP=(modelMatrix*vec4(at,1.)).xyz; gl_Position=projectionMatrix*v; }`,
      `uniform float heat, time, rockDim; varying vec2 vAt, vSun; varying vec3 vWP; varying float vPx; ${NOISE}
      void main(){ float r=length(vAt), edge=max(1.-r,0.), side=dot(vAt/max(r,1e-3),vSun); edge*=edge;
        float breath=.030/(r+.045)*(1.+.55*side), shell=0.; for(int i=0;i<3;i++){ float q=.16+.14*float(i)+.02*sin(time*.7+float(i)*2.); float z=(r*(1.25-.35*side)-q)/.022; shell+=exp(-z*z)*smoothstep(-.1,.9,side)*(.5-.13*float(i)); }
        float jet=pow(vn(vec3(vAt/max(r,1e-3)*2.6,time*.23)),3.)*exp(-r*6.)*smoothstep(-.3,.6,side), k=r*vPx, core=exp(-k*k*.42);
        gl_FragColor=vec4((mix(vec3(.62,1.,.80),vec3(.30,.92,.62),smoothstep(0.,.5,r))*(breath+shell*.09+jet*.8)*edge*(.5+.6*heat)+vec3(1.,1.,.94)*core*(1.3+2.2*heat))*${CLEAR},1.); }`);
}

let round = START; const ahead = new THREE.Vector3(), aim = new THREE.Vector3();
export function updateBelt(dt, planets, visited) {
    narrow() ? look.words.value.set(0, -1, visited, -.35) : look.words.value.set(-1, 0, visited, .12);
    planets.forEach(({ position, size }, i) => { ahead.subVectors(position, camera.position); const far = look.worldFar.value[i] = ahead.length(); ahead.divideScalar(far); look.worlds.value[i].set(ahead.x, ahead.y, ahead.z, size / far); });
    const { size, visited: seen, uniforms: { ringN } } = planets[5], s = look.worlds.value[5]; ahead.set(s.x, s.y, s.z); look.ringsOpen.value = Math.max(openness(ahead.dot(ringN.value), seen), .03);
    ahead.cross(ringN.value).normalize(); look.rings.value.set(ahead.x, ahead.y, ahead.z, size * RINGS_REACH / look.worldFar.value[5]);
    belt.rotation.y += dt * BELT_SPEED; belt.updateMatrixWorld(); if (belt.visible) sort();
    // Where your hand points. The second line follows it slowly, so what you parted takes its time to close
    const { reach, late } = look, r = reach.value, l = late.value, to = shared.handI.value > .02 ? Math.min(shared.handI.value, 1.5) : 0;
    aim.copy(shared.hand.value).sub(camera.position).normalize();
    if (to) { r.x = aim.x; r.y = aim.y; r.z = aim.z; if (l.w < .02) { l.x = r.x; l.y = r.y; l.z = r.z; } }
    r.w = damp(r.w, to, 6, dt); l.w = damp(l.w, to * .8, to ? 2.5 : 1, dt);
    aim.set(damp(l.x, r.x, 1.7, dt), damp(l.y, r.y, 1.7, dt), damp(l.z, r.z, 1.7, dt)).normalize(); l.x = aim.x; l.y = aim.y; l.z = aim.z;

    if (state.started) round = (round + dt * Math.PI * 2 / COMET.seconds) % (Math.PI * 2);
    const at = onOrbit(COMET, round, tail.at.value), out = tail.away.value.copy(at).normalize(), far = at.length();
    onOrbit(COMET, round + .01, ahead).sub(at); tail.back.value.copy(ahead).addScaledVector(out, -ahead.dot(out)).normalize().negate();
    tail.heat.value = Math.min(1, (520 / far) ** 1.1);
}
