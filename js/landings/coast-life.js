// coast-life.js — what lives on Earth's coast: the dune grass, which bows where your hand passes and swings back, and the birds.
import * as THREE from 'three';
import { mix } from '../helpers.js';
import { brief } from '../shaders.js';
import { AIR, inland, SHORE } from './coast.js';
import { NOISE, randomFrom, smooth, TAU } from './detail.js';
import { ROUND } from './ground.js';
import { MARKS } from './marks.js';

// Where the grass grows, 0 to 1: the same in the shader of the ground as here, or the blades would stand on bare sand
export const MEADOW = `float meadow(vec2 p,float s){ float edge=mix(6.,10.5,noise2(p*.12+8.))+(noise2(p*.27+11.)-.5)*5.-4.5*exp(-dot(p+vec2(8.,7.),p+vec2(8.,7.))*.022); return smoothstep(edge,edge+3.5,s)*smoothstep(.10,.38,noise2(p*.38+9.)+.35*smoothstep(14.,24.,s)); }`;
const fract = x => x - Math.floor(x);
const hash = (x, y) => { let a = fract(x * .1031), b = fract(y * .1031), c = a; const k = a * (b + 33.33) + b * (c + 33.33) + c * (a + 33.33); a += k; b += k; c += k; return fract((a + b) * c); };
const noise = (x, y) => { const i = Math.floor(x), j = Math.floor(y), u = smooth(0, 1, x - i), v = smooth(0, 1, y - j); return mix(mix(hash(i, j), hash(i + 1, j), u), mix(hash(i, j + 1), hash(i + 1, j + 1), u), v); };
export const meadow = (x, z) => { const s = inland(x, z), edge = mix(6, 10.5, noise(x * .12 + 8, z * .12 + 8)) + (noise(x * .27 + 11, z * .27 + 11) - .5) * 5 - 4.5 * Math.exp(-((x + 8) ** 2 + (z + 7) ** 2) * .022); return smooth(edge, edge + 3.5, s) * smooth(.10, .38, noise(x * .38 + 9, z * .38 + 9) + .35 * smooth(14, 24, s)); };

// What your finger does to the grass stays in the picture of the ground (js/landings/marks.js): which way it went in z, and when in w
export const COMBED = 'const float ROUNDS=64.; float age(float w,float clock){ return mod(clock+1.-w,ROUNDS); }';   // w is the clock, which starts again every 64 seconds. 0: never touched

const SLICES = 8, TUFTS = 4600, BLADES = 9, KNOTS = 4;
function tuft(blades, knots, seed) {
    const rand = randomFrom(seed), at = [], blade = [], index = [];
    for (let b = 0; b < blades; b++) {
        const a = rand() * TAU, r = .11 * Math.sqrt(rand()), turn = rand() * TAU, tall = mix(.55, 1, rand()), lean = mix(.15, .95, rand() ** 1.4), start = at.length / 3;
        for (let k = 0; k <= knots; k++) for (const side of k === knots ? [0] : [-1, 1]) { at.push(Math.cos(a) * r, k / knots, Math.sin(a) * r); blade.push(turn, side, tall, lean); }
        for (let k = 0; k < knots; k++) { const i = start + k * 2; index.push(i, i + 1, i + 2); if (k < knots - 1) index.push(i + 1, i + 3, i + 2); }
    }
    return new THREE.InstancedBufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(at, 3)).setAttribute('blade', new THREE.Float32BufferAttribute(blade, 4)).setIndex(index);
}
const VERTEX = `${ROUND}${NOISE}${MARKS}${SHORE}${COMBED} uniform sampler2D high, light; uniform float travel, calm; attribute vec4 blade, root; varying vec3 vAt, vN; varying vec4 vIs;
void main(){ vec2 g=root.xy; float y=position.y, r=length(g), ground=textureLod(high,around(g),0.).r, tall=root.w*blade.z, a=blade.x+root.z; vec2 way=vec2(cos(a),sin(a)), flat_=position.xz*min(1.,root.w*2.2); flat_=vec2(flat_.x*cos(root.z)-flat_.y*sin(root.z),flat_.x*sin(root.z)+flat_.y*cos(root.z));
  // The wind comes in from the sea in gusts, which you see running over the grass
  float gust=noise2(g*.13+vec2(travel*.16,travel*.05)), flutter=sin(clock*3.1+g.x*1.7+blade.x*3.)*.045; vec2 lean=way*blade.w*.85+vec2(-.90,-.25)*(.10+.48*gust*gust+flutter*calm);
  // Your hand: the blades go down the way it went, and swing back past upright
  vec2 m=markAt(g); if(m.y<1.){ vec4 t=textureLod(marks,m,0.); if(t.w>0.){ float old=age(t.w,clock), rest=max(0.,old-.3), down=t.y*exp(-rest*.7)*cos(rest*3.1)*(1.-smoothstep(5.,7.,old)), c=t.z*6.28318531; vec2 o=g/r; lean+=(vec2(-o.y,o.x)*cos(c)+o*sin(c)+way*.35)*down*2.7; } }
  float bow=length(lean), up=y*(1.-.20*bow*y)/sqrt(1.+bow*bow*.55*y); vec2 off=lean*y*y*.62/(1.+.35*bow); vec2 across=vec2(-way.y,way.x);
  float wide=(.0042+.0008*r*.35)*(1.-y*.82)*(.8+.5*blade.z); vAt=vec3(g.x,ground-.02,g.y)+vec3(flat_.x,0.,flat_.y)+vec3(off.x,up,off.y)*tall+vec3(across.x,0.,across.y)*blade.y*wide;
  vec3 along=normalize(vec3(lean.x*y*1.24,1.,lean.y*y*1.24)); vN=normalize(cross(along,vec3(across.x,0.,across.y))+vec3(across.x,0.,across.y)*blade.y*.55);
  vIs=vec4(y,textureLod(light,around(g),0.).z,fract(root.z*7.3+blade.x*1.7),noise2(g*.21+5.)); gl_Position=projectionMatrix*viewMatrix*vec4(vAt,1.); }`;
const FRAGMENT = `${NOISE} uniform vec3 sun; uniform vec4 lamp; varying vec3 vAt, vN; varying vec4 vIs; ${AIR}
void main(){ vec3 sight=vAt-cameraPosition; float far=length(sight), y=vIs.x; vec3 ray=sight/far, n=normalize(vN); if(dot(n,ray)>0.) n=-n;
  vec3 fresh=mix(vec3(.060,.092,.026),vec3(.105,.120,.036),vIs.w), straw=vec3(.36,.27,.125), color=mix(fresh,straw,clamp(smoothstep(.55,.95,vIs.z)*.75+smoothstep(.35,1.,y)*.45*(.4+vIs.w),0.,1.)); float deep=mix(.22,1.,smoothstep(0.,.62,y));
  float side=dot(n,sun), behind=max(0.,-side)*.5+pow(max(dot(ray,sun),0.),5.)*.75;
  vec3 col=color*(daylight*vIs.y*(max(side,0.)*.75+.10)+heaven(normalize(n+vec3(0.,.8,0.)))*.95)*deep+color*vec3(1.25,1.15,.45)*daylight*vIs.y*behind*deep*.85;
  col+=daylight*vIs.y*.030*pow(max(dot(n,normalize(sun-ray)),0.),18.)*y;
  if(lamp.w>0.){ vec3 d=lamp.xyz-vAt; float near=length(d), size=.11*length(lamp.xz); col+=color*HAND*lamp.w*deep*(.35+.65*abs(dot(n,d/near)))/(1.+pow(near/size,3.)); }
  gl_FragColor=vec4(haze(col,ray,far),1.); }`;

// Grows it in eight slices, so that only those in front of you have to be drawn. Gives back a function for every frame
export function* growGrass(group, uniforms) {
    const rand = randomFrom(705), near = tuft(BLADES, KNOTS, 349), far = tuft(7, 2, 77), slices = [];
    const material = new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms, vertexShader: VERTEX, fragmentShader: brief(FRAGMENT) });
    for (let i = 0; i < SLICES; i++) for (const [shape, from, to, count] of [[near, 1.15, 17, TUFTS], [far, 17, 95, TUFTS]]) {
        const roots = [];
        for (let k = 0; k < count; k++) {
            const a = (i + rand() - .5) * TAU / SLICES, r = from * (to / from) ** (rand() ** (shape === near ? .62 : .8)), x = Math.sin(a) * r, z = -Math.cos(a) * r, much = meadow(x, z);
            if (much < .12 + rand() * .8) continue;
            roots.push(x, z, rand() * TAU, mix(.32, .74, rand()) * (.55 + .45 * much) * mix(.55, 1, smooth(1.1, 4, r)) * (1 - .3 * smooth(50, 95, r)));
        }
        const mine = new THREE.InstancedBufferGeometry(); mine.index = shape.index; for (const name of ['position', 'blade']) mine.setAttribute(name, shape.attributes[name]);
        mine.setAttribute('root', new THREE.InstancedBufferAttribute(Float32Array.from(roots), 4)); mine.instanceCount = roots.length / 4;
        const mesh = new THREE.Mesh(mine, material); mesh.frustumCulled = false; group.add(mesh); slices.push([mesh, i * TAU / SLICES]); yield;
    }
    const sight = new THREE.Vector3();
    return camera => { camera.getWorldDirection(sight); const yaw = Math.atan2(sight.x, -sight.z), wide = Math.atan(Math.tan(camera.fov * Math.PI / 360) * camera.aspect) / Math.max(.25, Math.hypot(sight.x, sight.z)) + .5; const off = Math.hypot(camera.position.x, camera.position.z) > 1; for (const [mesh, at] of slices) mesh.visible = wide > 2 || off || Math.abs(Math.atan2(Math.sin(at - yaw), Math.cos(at - yaw))) < wide; };
}

// --- Birds ---
export function addSeabirds(group, { time }, looks) {
    // The outline of a wing runs from the shoulder to the swept tip, and back along the trailing edge
    const wing = [[.04, .15], [.28, .22], [.57, .09], [.98, -.26], [.73, -.19], [.45, -.07], [.20, -.10], [.04, -.20]], at = [], index = [];
    for (const side of [-1, 1]) { const start = at.length / 3; for (const [x, z] of wing) at.push(side * x, -x * x * .025, -z); for (let i = 1; i < wing.length - 1; i++) index.push(start, start + i, start + i + 1); }
    const body = at.length / 3; at.push(0, 0, -.30, -.085, 0, -.04, -.067, 0, .30, 0, 0, .24, .067, 0, .30, .085, 0, -.04); index.push(body, body + 1, body + 3, body + 1, body + 2, body + 3, body, body + 3, body + 5, body + 3, body + 4, body + 5);
    const phases = [0, 1.28, 2.05], shape = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(at, 3)).setAttribute('offset', new THREE.InstancedBufferAttribute(new Float32Array(phases), 1)).setIndex(index), pose = new THREE.Object3D();
    const birds = new THREE.InstancedMesh(shape, new THREE.ShaderMaterial({
        uniforms: { time, skyHigh: looks.skyHigh }, side: THREE.DoubleSide,
        vertexShader: `uniform float time; attribute float offset;
            void main(){ float t=time+offset, beat=fract(t*.169), stroke=smoothstep(.69,.74,beat)*(1.-smoothstep(.93,.99,beat)); vec3 p=position; float swing=.14+stroke*.77*sin(t*16.); p.y+=pow(abs(p.x),1.26)*swing; p.x*=cos(swing*.72); gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(p,1.); }`,
        fragmentShader: 'uniform vec3 skyHigh; void main(){ gl_FragColor=vec4(skyHigh*.09+.002,1.); }',
    }), phases.length);
    birds.frustumCulled = false; birds.instanceMatrix.setUsage(THREE.DynamicDrawUsage); group.add(birds);
    return () => {
        phases.forEach((phase, i) => {
            const n = time.value * .21 + phase; pose.position.set(19 + 17 * Math.sin(n), 4.9 + i * .9 + .69 * Math.sin(n * 2), -57 - 19 * Math.cos(n) - i * 8);
            pose.rotation.set(.065 * Math.cos(n * 2), Math.atan2(-17 * Math.cos(n), -19 * Math.sin(n)), -.29 - .12 * Math.sin(n), 'YXZ'); pose.scale.setScalar(.91 - i * .11); pose.updateMatrix(); birds.setMatrixAt(i, pose.matrix);
        });
        birds.instanceMatrix.needsUpdate = true;
    };
}
