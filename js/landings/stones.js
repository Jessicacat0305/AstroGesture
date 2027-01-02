// stones.js — rock on solid ground, from pebbles to table mountains (js/landings/ground.js has the ground itself)
import * as THREE from 'three';
import { brief } from '../shaders.js';
import { clamp, mix } from '../helpers.js';
import { NOISE, randomFrom, STONE_NOISE, TAU, terrainNoise } from './detail.js';

// A ball whose corners are each there only once, so that the faces around one share a smooth normal
export function ball(detail) {
    const shape = new THREE.IcosahedronGeometry(1, detail), at = shape.attributes.position, seen = new Map(), corners = [], index = [], near = v => Math.round(v * 4000) + 8192;
    for (let i = 0; i < at.count; i++) { const x = at.getX(i), y = at.getY(i), z = at.getZ(i), key = (near(x) * 16384 + near(y)) * 16384 + near(z); let k = seen.get(key); if (k === undefined) { seen.set(key, k = corners.length / 3); corners.push(x, y, z); } index.push(k); }
    return new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(corners, 3)).setIndex(index);
}
// A boulder: such a ball with flat sides cut off it, as if it had been knocked off a cliff, and then worn by blown sand for a very long time
function boulder(seed, detail, sides = 26) {
    const rand = randomFrom(seed), shape = ball(detail), at = shape.attributes.position, v = new THREE.Vector3();
    const cuts = Array.from({ length: sides }, () => { const y = rand() * 2 - 1, a = rand() * TAU, r = Math.sqrt(1 - y * y); return [new THREE.Vector3(r * Math.cos(a), y, r * Math.sin(a)), mix(.66, .93, rand())]; });
    for (let i = 0; i < at.count; i++) {
        v.fromBufferAttribute(at, i).normalize(); let worn = 0; for (const [n, far] of cuts) { const k = v.dot(n); if (k > .05) worn += (k / far) ** 30; }
        v.multiplyScalar(Math.min(1.12, worn ** (-1 / 30)) * (1 + .13 * (terrainNoise(v.x * 3.1 + seed, v.z * 3.1 + v.y * 2.7) - .5) + .07 * (terrainNoise(v.x * 9 + v.y * 5, v.z * 9 - v.y * 7 + seed) - .5))); at.setXYZ(i, v.x, v.y, v.z);
    }
    shape.computeVertexNormals(); return shape;
}

// skin: GLSL with `void rock(inout vec3 n, inout vec3 color, inout float open, float far)`. mesa: it is for a whole mountain (MESA is defined there)
export const rockFace = ({ look, skin, mesa }, ground) => new THREE.ShaderMaterial({
    defines: mesa ? { MESA: 1 } : {}, uniforms: ground.uniforms,
    vertexShader: `varying vec3 vAt, vOn, vLocal; varying float vSun, vSeed;
        #ifdef USE_INSTANCING
        attribute vec2 kept;
        #endif
        void main(){ vec4 p=vec4(position,1.); vOn=normal; vSun=1.; vSeed=0.; vLocal=position;
        #ifdef USE_INSTANCING
        p=instanceMatrix*p; mat3 m=mat3(instanceMatrix); vOn=m*(normal/vec3(dot(m[0],m[0]),dot(m[1],m[1]),dot(m[2],m[2]))); vSun=kept.x; vSeed=kept.y; vLocal=position*length(m[0]);
        #endif
        vec4 w=modelMatrix*p; vAt=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`,
    fragmentShader: brief(`varying vec3 vAt, vOn, vLocal; varying float vSun, vSeed; uniform vec3 sun; uniform vec4 lamp; ${NOISE}${STONE_NOISE}${look}${skin}
        void main(){ vec3 sight=vAt-cameraPosition; float far=length(sight), open=1.; vec3 ray=sight/far, n=normalize(vOn), color=vec3(.3); rock(n,color,open,far);
        vec3 col=color*(SUNLIGHT*vSun*shaded(vAt)*max(0.,dot(n,sun))+heaven(n)*open);
        if(lamp.w>0.){ vec3 d=lamp.xyz-vAt; float near=length(d), size=.11*length(lamp.xz); col+=color*HAND*lamp.w*open*max(0.,dot(n,d/near))/(1.+pow(near/size,3.)); }
        gl_FragColor=vec4(haze(col,ray,far),1.); }`),
});

// Stones at [x, z, size] and many more strewn by chance. tallness: how high they are for their size. Gives back what ground.js needs for their shadows
export function* strewStones({ group }, ground, { face, seed, big = [], many = 0, pebbles = 0, near = 4, reach = 60, sizes = [.05, .5], small = [.012, .055], tallness = [.5, .92], sunk = .24, accept = () => true }) {
    const rand = randomFrom(seed), pose = new THREE.Object3D(), casts = [];
    const lay = (shape, list) => {
        const mesh = new THREE.InstancedMesh(shape, face, list.length), kept = new Float32Array(list.length * 2);
        list.forEach(([x, z, s], i) => {
            const y = ground.height(x, z), wide = s * mix(.72, 1.2, rand()), tall = s * mix(...tallness, rand()), turn = rand() * TAU;
            pose.position.set(x, y + tall * (1 - sunk * 2) * .5, z); pose.rotation.set((rand() - .5) * .5, turn, (rand() - .5) * .5); pose.scale.set(s, tall, wide); pose.updateMatrix(); mesh.setMatrixAt(i, pose.matrix);
            kept[i * 2] = ground.sunlit(x, z); kept[i * 2 + 1] = rand() * 50; if (s > .03) casts.push([x, z, y - .02, pose.position.y - y + tall * .84, s * .84, wide * .84, turn, 2.4]);
        });
        shape.setAttribute('kept', new THREE.InstancedBufferAttribute(kept, 2)); mesh.frustumCulled = false; group.add(mesh);
    };
    const strewn = (n, from, to, [low, high], power) => { const out = []; for (let i = 0; i < n * 6 && out.length < n; i++) { const a = rand() * TAU, r = from * (to / from) ** rand(), x = Math.sin(a) * r, z = -Math.cos(a) * r; if (accept(x, z, rand)) out.push([x, z, mix(low, high, rand() ** power)]); } return out; };
    for (let i = 0; i < big.length; i += 2) { lay(boulder(seed + i * 7, 16), big.slice(i, i + 2)); yield; }
    for (let k = 0; k < 4 && many; k++) { lay(boulder(seed + 50 + k * 13, 6, 20), strewn(many / 4, near * 1.6, reach, sizes, 3)); yield; }
    for (let k = 0; k < 3 && pebbles; k++) { lay(boulder(seed + 90 + k * 17, 2, 12), strewn(pebbles / 3, near * .7, reach * .5, small, 2)); yield; }
    return casts;
}

// A table mountain: hard layers that stand as cliffs and soft ones that crumble to slopes, cut by gullies. Each layer: [metres down, how steep in degrees]
const LAYERS = [[13, 84], [9, 44], [15, 82], [5, 40], [8, 80], [17, 41], [9, 79], [12, 37], [5, 74], [36, 31]];
export function* raiseMesa({ group }, ground, { face, x, z, wide, deep, tall, turn = 0, seed = 1, sides = 340 }) {
    const scale = tall / LAYERS.reduce((s, [d]) => s + d, 0), rows = [[0, .0, 0], [0, .45, 0], [0, .8, 0]]; let down = 0, out = 0;
    for (const [d, angle] of LAYERS) { const hard = angle > 60, n = hard ? 4 : Math.ceil(d / 4); for (let i = 1; i <= n; i++) rows.push([down + d * i / n, 1, out + d * i / n / Math.tan(angle * Math.PI / 180), hard]); down += d; out += d / Math.tan(angle * Math.PI / 180); }
    const at = new Float32Array(rows.length * (sides + 1) * 3), index = [], foot = ground.height(x, z) - 6, rand = randomFrom(seed * 97), shift = rand() * 90;
    for (let j = 0; j < rows.length; j++) {
        const [drop, share, run, hard] = rows[j];
        for (let i = 0; i <= sides; i++) {
            const a = i % sides / sides * TAU, c = Math.cos(a), s = Math.sin(a), ring = (f, k) => terrainNoise(c * f + shift + k, s * f + k * 3.1);
            const cut = n => (1 - Math.hypot(2 * n - 1, .10)) ** 2, gully = cut(ring(4.3, 4)) * .74 + cut(ring(11, 9)) * .30, loose = clamp(drop / 50);
            const edge = .74 + .42 * ring(1.3, 1) + .22 * ring(3.1, 2), flute = (ring(31, drop * .07) - .5) * (hard ? 4.5 : 2) + (ring(83, drop * .21) - .5) * (hard ? 2.4 : .8);
            const r = share * edge, far = share === 1 ? (run * (1 - .25 * gully * loose) + flute - gully * 15 * (1 - loose * .5)) * scale : 0, o = (j * (sides + 1) + i) * 3, px = c * (wide * r + far), pz = s * (deep * r + far), ct = Math.cos(turn), st = Math.sin(turn);
            at[o] = x + px * ct - pz * st; at[o + 2] = z + px * st + pz * ct; at[o + 1] = foot + tall - (drop + (share < 1 ? 0 : (ring(9, 5) - .5) * 5 * clamp(drop / 8) * (1 - clamp(drop / 110))) + (share < 1 ? (ring(6, 7) - .5) * 3 : 0)) * scale;
            if (j && i < sides) { const q = j * (sides + 1) + i, p = q - sides - 1; index.push(p, p + 1, q, p + 1, q + 1, q); }
        }
        if (j % 3 === 2) yield;
    }
    const shape = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(at, 3)).setIndex(index); shape.computeVertexNormals(); yield;
    const mesh = new THREE.Mesh(shape, face); mesh.frustumCulled = false; group.add(mesh);
    return [x, z, foot, tall, wide + out * scale * .62, deep + out * scale * .62, -turn, 5];
}
