// title-hand.js — the hand on the title: made of night sky, lit by the Sun it holds.
//
// Its shape and its joints are in lib/hand/hand.bin: a small, coarse hand that is rounded off here (Loop's way of cutting every
// triangle in four). It is turned to a space of its own first: x towards the thumb, y along the fingers, z out of the palm,
// the middle of the palm at 0, and as long as the palm at 1. A pose is a few angles, so the fingers can close.

import * as THREE from 'three';
import { brief } from './shaders.js';
import { mix } from './helpers.js';

const ROUNDS = 2;
export const JOINTS = 26;   // 25 as WebXR has them, then the arm
const PARENT = [-1, 0, 1, 2, 3, 0, 5, 6, 7, 8, 0, 10, 11, 12, 13, 0, 15, 16, 17, 18, 0, 20, 21, 22, 23, -1];
const FINGERS = [[1, 2, 3], [6, 7, 8], [11, 12, 13], [16, 17, 18], [21, 22, 23]];

// Every edge gets a corner in the middle, and all corners move to where the surface is smooth
function round(position, bones, index) {
    const n = position.length / 3, m = index.length, near = new Map(), mid = new Uint32Array(m), ends = [];
    for (let i = 0; i < m; i++) {
        const t = i - i % 3, a = index[i], b = index[t + (i + 1) % 3], c = index[t + (i + 2) % 3], key = a < b ? a * n + b : b * n + a; let e = near.get(key);
        if (e === undefined) { near.set(key, e = ends.length / 4); ends.push(a, b, c, -1); } else ends[e * 4 + 3] = c;
        mid[i] = e;
    }
    const edges = ends.length / 4, all = n + edges, P = new Float32Array(all * 3), B = new Float32Array(all * JOINTS);
    const sum = new Float32Array(n * 3), count = new Uint8Array(n), rim = new Float32Array(n * 3), open = new Uint8Array(n);
    for (let e = 0; e < edges; e++) {
        const [a, b, c, d] = [ends[e * 4], ends[e * 4 + 1], ends[e * 4 + 2], ends[e * 4 + 3]], whole = d >= 0;
        for (let k = 0; k < 3; k++) {
            const x = position[a * 3 + k], y = position[b * 3 + k];
            P[(n + e) * 3 + k] = whole ? .375 * (x + y) + .125 * (position[c * 3 + k] + position[d * 3 + k]) : .5 * (x + y);
            sum[a * 3 + k] += y; sum[b * 3 + k] += x; if (!whole) { rim[a * 3 + k] += y; rim[b * 3 + k] += x; }
        }
        count[a]++; count[b]++; if (!whole) { open[a]++; open[b]++; }
        for (let k = 0; k < JOINTS; k++) B[(n + e) * JOINTS + k] = .5 * (bones[a * JOINTS + k] + bones[b * JOINTS + k]);
    }
    for (let i = 0; i < n; i++) {
        const c = count[i], w = c === 3 ? 3 / 16 : 3 / (8 * c);
        for (let k = 0; k < 3; k++) P[i * 3 + k] = open[i] === 2 ? .75 * position[i * 3 + k] + .125 * rim[i * 3 + k] : (1 - c * w) * position[i * 3 + k] + w * sum[i * 3 + k];
    }
    B.set(bones);
    const I = new Uint32Array(m * 4);
    for (let t = 0; t < m; t += 3) { const [x, y, z] = [mid[t] + n, mid[t + 1] + n, mid[t + 2] + n]; I.set([index[t], x, z, index[t + 1], y, x, index[t + 2], z, y, x, y, z], t * 4); }
    return [P, B, I];
}

export async function loadHand(url = './lib/hand/hand.bin') {
    const data = await (await fetch(url)).arrayBuffer(), [corners, sides, joints] = new Uint32Array(data, 0, 3); let at = 12;
    const take = (Kind, n) => { const list = new Kind(data, at, n); at += list.byteLength; return list; };
    const place = take(Float32Array, joints * 7), corner = take(Float32Array, corners * 3), joint = take(Uint8Array, corners * 4), share = take(Uint8Array, corners * 4), index = take(Uint16Array, sides);
    // Into its own space
    const V = i => new THREE.Vector3().fromArray(place, i * 7), Q = i => new THREE.Quaternion().fromArray(place, i * 7 + 3);
    const y = V(11).sub(V(0)), long = y.length(); y.divideScalar(long);
    const z = new THREE.Vector3(0, -1, 0).applyQuaternion(Q(10)); z.addScaledVector(y, -z.dot(y)).normalize();
    const x = new THREE.Vector3().crossVectors(y, z), middle = V(0).add(V(11)).multiplyScalar(.5);
    const own = new THREE.Matrix4().makeBasis(x, y, z).scale(new THREE.Vector3(long, long, long)).setPosition(middle).invert();
    const rest = Array.from({ length: JOINTS }, (_, i) => new THREE.Matrix4().makeRotationFromQuaternion(Q(i)).setPosition(V(i)).premultiply(own));
    for (const m of rest) { const p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3(); m.decompose(p, q, s); m.compose(p, q, s.set(1, 1, 1)); }

    const start = new Float32Array(corners * 3), v = new THREE.Vector3(), whose = new Float32Array(corners * JOINTS);
    for (let i = 0; i < corners; i++) { v.fromArray(corner, i * 3).applyMatrix4(own).toArray(start, i * 3); for (let k = 0; k < 4; k++) whose[i * JOINTS + joint[i * 4 + k]] += share[i * 4 + k] / 255; }
    let shape = [start, whose, new Uint32Array(index)]; for (let k = 0; k < ROUNDS; k++) shape = round(...shape);
    const [position, bones, faces] = shape, n = position.length / 3, four = new Uint8Array(n * 4), weight = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) {
        const best = []; for (let k = 0; k < JOINTS; k++) if (bones[i * JOINTS + k] > .004) best.push([bones[i * JOINTS + k], k]);
        best.sort((a, b) => b[0] - a[0]); const total = best.slice(0, 4).reduce((s, [w]) => s + w, 0);
        best.slice(0, 4).forEach(([w, k], j) => { four[i * 4 + j] = k; weight[i * 4 + j] = w / total; });
    }
    const geometry = new THREE.BufferGeometry(); geometry.setIndex(new THREE.BufferAttribute(faces, 1));
    geometry.setAttribute('position', new THREE.BufferAttribute(position, 3)); geometry.setAttribute('joint', new THREE.BufferAttribute(four, 4)); geometry.setAttribute('share', new THREE.BufferAttribute(weight, 4));
    geometry.computeVertexNormals();
    return { geometry, rest };
}

// A pose: for each finger from the thumb on, how far it leans aside and how far each of its three joints bends, in degrees; then how far the wrist and the arm lean back
export function poser(rest) {
    const local = rest.map((m, i) => PARENT[i] < 0 ? m.clone() : rest[PARENT[i]].clone().invert().multiply(m)), undo = rest.map(m => m.clone().invert());
    const world = rest.map(m => m.clone()), bones = rest.map(() => new THREE.Matrix4()), turn = new THREE.Matrix4(), euler = new THREE.Euler(0, 0, 0, 'YXZ'), rad = Math.PI / 180;
    const wrist = new THREE.Vector3().setFromMatrixPosition(rest[0]), there = new THREE.Matrix4().makeTranslation(wrist.x, wrist.y, wrist.z), back = there.clone().invert();
    const place = joints => joints.map(i => new THREE.Vector3().setFromMatrixPosition(world[i]));
    return {
        bones, world, place,
        set({ fingers, wrist: lean = 0, arm = 0, swing = 0 }) {
            const about = angle => turn.makeRotationFromEuler(euler.set(angle * rad, 0, swing * rad)).premultiply(there).multiply(back);
            world[0].copy(rest[0]).premultiply(about(lean));
            for (let i = 1; i < 25; i++) {
                world[i].multiplyMatrices(world[PARENT[i]], local[i]);
                const f = FINGERS.findIndex(l => l.includes(i)); if (f < 0) continue;
                const k = FINGERS[f].indexOf(i), [aside, ...bend] = fingers[f];
                world[i].multiply(turn.makeRotationFromEuler(euler.set(-bend[k] * rad, k === 0 ? -aside * rad : 0, 0)));
            }
            world[25].copy(rest[25]).premultiply(about(arm));
            bones.forEach((b, i) => b.multiplyMatrices(world[i], undo[i]));
        },
    };
}
export const between = (a, b, k) => ({ fingers: a.fingers.map((f, i) => f.map((x, j) => mix(x, b.fingers[i][j], Array.isArray(k) ? k[i] : k))), wrist: mix(a.wrist, b.wrist, Array.isArray(k) ? k[2] : k), arm: mix(a.arm, b.arm, Array.isArray(k) ? k[2] : k), swing: mix(a.swing ?? 0, b.swing ?? 0, Array.isArray(k) ? k[2] : k) });

export const LINES = [[1, 2, 3, 4], [6, 7, 8, 9], [11, 12, 13, 14], [16, 17, 18, 19], [21, 22, 23, 24]].flat();   // the joints its constellation is strung on

// Where a corner of the hand is in space, in the pose it has now, and which way its skin faces
export const SKIN = `uniform mat4 bones[${JOINTS}]; attribute vec4 joint, share;
void skinned(out vec3 p,out vec3 n){ mat4 m=bones[int(joint.x+.5)]*share.x+bones[int(joint.y+.5)]*share.y+bones[int(joint.z+.5)]*share.z+bones[int(joint.w+.5)]*share.w;
  p=(modelMatrix*(m*vec4(position,1.))).xyz; n=normalize(mat3(modelMatrix)*(mat3(m)*normal)); }`;

export function handMaterial(uniforms) {
    return new THREE.ShaderMaterial({
        uniforms, transparent: true,
        vertexShader: `varying vec3 vWP, vN, vAt; ${SKIN}
void main(){ skinned(vWP,vN); vAt=position; gl_Position=projectionMatrix*viewMatrix*vec4(vWP,1.); }`,
        fragmentShader: brief(`varying vec3 vWP, vN, vAt; uniform sampler2D milkyWay; uniform vec3 J[21]; uniform vec2 screen; uniform float px, S, blaze, figure, time;
const vec3 STARLIGHT=vec3(1.,.93,.82), EMBER=vec3(1.,.42,.10), GOLD=vec3(1.,.66,.28), ICE=vec3(.42,.62,1.);
vec3 h3(vec2 p){ vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973)); q+=dot(q,q.yxz+33.33); return fract((q.xxy+q.yzz)*q.zyx); }
float stars(vec2 p,float cell,float many,float wide,vec2 seed){
  vec2 g=p/(cell*px),i=floor(g); vec3 h=h3(mod(i,2048.)+seed); if(h.z>many) return 0.;
  float k=h.z/many,b=pow(1.-k,5.)*1.9+.16; vec2 o=(g-i-.22-.56*h.xy)*cell; float r=dot(o,o)/(wide*wide*(.55+b*.45));
  return b*exp(-r)*(.8+.2*sin(time*(.7+h.x*2.)+h.y*40.)); }
vec3 sky(vec2 p,vec2 lens){
  vec2 q=p,m=(p+lens-screen*.5)/min(screen.y,screen.x/.72)*1.05;
  m=vec2(m.x*.80-m.y*.60,m.x*.60+m.y*.80); float row=floor(m.y/.44+.5),lat=m.y-row*.44,l=m.x+row*.83; l=abs(mod(l+1.05,4.2)-2.1)-1.05;
  float cb=cos(lat); vec3 g=vec3(cb*cos(l),-cb*sin(l),sin(lat));
  vec3 e=vec3(dot(g,vec3(-.0548756,.4941094,-.8676661)),dot(g,vec3(-.8734371,-.4448296,-.1980764)),dot(g,vec3(-.4838350,.7469822,.4559838)));
  vec2 uv=vec2(.5-atan(e.y,e.x)*.15915494,.5+asin(clamp(e.z,-1.,1.))*.31830989);
  vec3 c=textureLod(milkyWay,uv,1.4).rgb; float y=dot(c,vec3(.3,.6,.1)),cloud=smoothstep(.02,.30,y)*(1.-smoothstep(.12,.22,abs(lat)));
  float w=cloud*(.55+y*3.4), k=smoothstep(.05,.42,y); c=y*w*mix(mix(vec3(.10,.26,1.25),vec3(.72,.30,1.30),k),vec3(1.30,.92,1.05),k*k); c/=1.+.7*dot(c,vec3(.33));   // violet and blue, so it is another night than the one outside
  vec3 s=stars(q,5.,.42,.58,vec2(3.))*vec3(.62,.74,1.)*.8+stars(q,10.,.5,.7,vec2(71.))*vec3(1.,.95,.88)*1.1+stars(q,27.,.5,.80,vec2(133.))*vec3(1.,.9,.76)*2.2;
  return c+s*(.55+.75*cloud)+vec3(.004,.007,.026); }
void main(){
  vec2 p=gl_FragCoord.xy; vec3 N=normalize(vN), V=normalize(cameraPosition-vWP); if(!gl_FrontFacing) N=-N;
  float far=length(vWP), d=far/100.; vec3 L=-vWP/far; float nv=clamp(dot(N,V),0.,1.), nl=dot(N,L), edge=1.-nv;
  vec2 lean=(viewMatrix*vec4(N,0.)).xy;
  // The Sun is a wide lamp, and close: its light wraps round
  float fall=1.35/(d*d*(.35+.65*d)), wrap=max((nl+.35)/1.35,0.), got=wrap*wrap*fall;
  vec3 c=sky(p,-lean*edge*S*.16)*(.30+.70*nv*nv)*(1.-.75*min(got,1.));
  c+=mix(EMBER,GOLD,smoothstep(.1,.9,got))*got*smoothstep(0.,.22,got)*1.9*blaze;
  // and shines through where the flesh is thin
  c+=vec3(1.,.15,.04)*edge*sqrt(edge)*min(fall,1.2)*(.30+.70*smoothstep(.35,-.6,nl))*1.7*blaze;
  // Rims: gold towards the Sun, starlight on the far side
  float rim=pow(edge,2.6); c+=rim*(GOLD*smoothstep(-.3,.6,nl)*min(fall,1.5)*2.4*blaze+ICE*.95*(1.-smoothstep(-.4,.5,nl))+vec3(.10,.09,.12));
  // Its bones are a constellation
  float joint=0., hair=0.;
  for(int f=0;f<5;f++) for(int k=0;k<4;k++){ int i=f*4+k; vec3 v=J[i]; float r=length(p-v.xy)/px, big=k==3?1.5:k==0?1.3:1.05; joint+=exp(-r*r/(big*big))*2.6+exp(-r/(3.4*big))*.30;
    vec2 from=v.xy, to; if(k<3) to=J[i+1].xy; else { from=f==0?J[20].xy:J[f*4].xy; to=f==0?J[0].xy:f==4?J[20].xy:J[f*4+4].xy; }
    vec2 q=p-from,g=to-from; float l=length(g), s=clamp(dot(q,g)/(l*l+1e-3),0.,1.), o=length(q-g*s)/px; hair=max(hair,exp(-o*o/.32)*smoothstep(3.,8.,min(s,1.-s)*l/px)); }
  { float r=length(p-J[20].xy)/px; joint+=exp(-r*r/1.7)*2.6+exp(-r/4.)*.30; }
  c+=STARLIGHT*(joint+hair*.42)*figure;
  c*=mix(.22,1.,smoothstep(-2.3,-.75,vAt.y));   // the arm sinks into the dark, and the words stand on it
  gl_FragColor=vec4(c,smoothstep(-3.4,-2.2,vAt.y)); }`),
    });
}
