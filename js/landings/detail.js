// What the landscapes have in common: noise (the same in the shaders and on the page), directions, stones, pebbles and the shade beneath them
import * as THREE from 'three';
import { clamp, mix } from '../helpers.js';

export const TAU = 2 * Math.PI, rad = THREE.MathUtils.degToRad;
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
// Which way something lies from where you stand: yaw to the right of straight ahead, pitch above the horizon
export const direction = (yaw, pitch, out = new THREE.Vector3()) => out.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch));

export const NOISE = `
float hash21(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * .1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x+p3.y)*p3.z);
}
float noise2(vec2 p) {
    vec2 i=floor(p), f=fract(p);
    f=f*f*(3.-2.*f);
    return mix(mix(hash21(i),hash21(i+vec2(1,0)),f.x),mix(hash21(i+vec2(0,1)),hash21(i+1.),f.x),f.y);
}
float hills(vec2 p) {
    mat2 r=mat2(1.62,1.18,-1.18,1.62);
    float n=noise2(p)*.53;
    p=r*p+13.7; n+=noise2(p)*.26;
    p=r*p+13.7; n+=noise2(p)*.14;
    return n+noise2(r*p)*.07;
}
`;

export const STONE_NOISE = `
float stoneHash(vec3 p) {
    p=fract(p*.1031);
    p+=dot(p,p.yzx+33.33);
    return fract((p.x+p.y)*p.z);
}
float stoneNoise(vec3 p) {
    vec3 i=floor(p), f=fract(p);
    f=f*f*(3.-2.*f);
    vec4 a=vec4(stoneHash(i),stoneHash(i+vec3(1,0,0)),stoneHash(i+vec3(0,1,0)),stoneHash(i+vec3(1,1,0)));
    i.z+=1.;
    vec4 b=vec4(stoneHash(i),stoneHash(i+vec3(1,0,0)),stoneHash(i+vec3(0,1,0)),stoneHash(i+vec3(1,1,0)));
    vec4 row=mix(a,b,f.z);
    return mix(mix(row.x,row.y,f.x),mix(row.z,row.w,f.x),f.y);
}
`;

export function randomFrom(seed) {
    return () => {
        seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
        return seed / 4294967296;
    };
}

// Repeatable terrain and rock placement without saving generated assets.
export function terrainNoise(x, z) {
    const i = Math.floor(x), j = Math.floor(z);
    const noise = (a, b) => {
        let n = Math.imul(a, 374761393) + Math.imul(b, 668265263);
        n = Math.imul(n ^ (n >>> 13), 1274126177);
        return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
    };
    const u = smooth(0, 1, x - i), v = smooth(0, 1, z - j);
    return mix(mix(noise(i, j), noise(i + 1, j), u), mix(noise(i, j + 1), noise(i + 1, j + 1), u), v);
}

// The broad faces stay rounded; a few angular shoulders break the outline.
export function roundedStone(seed, fine = false) {
    const geo = new THREE.SphereGeometry(1, fine ? 22 : 7, fine ? 14 : 5);
    const pos = geo.attributes.position, colors = new Float32Array(pos.count * 3);
    const bevel = x => Math.sign(x) * Math.abs(x) ** .83;
    for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
        const form = 1 + .12*Math.sin(x*6.7+z*4.2+seed)*Math.cos(y*3.2-z*5.1)
            + .075*Math.sin(y*7.1+x*4.7+seed*.36);
        const tilt = x*.14+z*.12;
        pos.setXYZ(i, bevel(x)*form+.17*y, Math.max(-.64,bevel(y)*form+tilt), bevel(z)*form);
        colors.fill(.86+.12*Math.sin(2.8*x+4.3*z+seed)**2, i*3, i*3+3);
    }
    geo.computeVertexNormals();
    // Join the normals where the sphere's UV seam duplicates vertices.
    const normal = geo.attributes.normal, row = (fine ? 22 : 7) + 1;
    const a = new THREE.Vector3(), b = new THREE.Vector3();
    for (let i=0;i<normal.count;i+=row) {
        a.fromBufferAttribute(normal,i).add(b.fromBufferAttribute(normal,i+row-1)).normalize();
        normal.setXYZ(i,a.x,a.y,a.z); normal.setXYZ(i+row-1,a.x,a.y,a.z);
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors,3));
    return geo;
}

// Bake small, soft footprints onto the terrain. The shadow cost stays one draw per world.
export function addContactShadows(group, height, footprints, darkness = .46) {
    const vertices = [], uv = [], index = [];
    for (const [x,z,rx,rz,angle] of footprints) {
        const start=vertices.length/3, c=Math.cos(angle), s=Math.sin(angle);
        for (let j=0;j<=2;j++) for (let i=0;i<=2;i++) {
            const u=(i-1)*rx, v=(j-1)*rz;
            const px=x+u*c-v*s, pz=z+u*s+v*c;
            vertices.push(px,height(px,pz)+.009,pz); uv.push(i*.5,j*.5);
        }
        for (let j=0;j<2;j++) for (let i=0;i<2;i++) {
            const a=start+j*3+i;
            index.push(a,a+3,a+1,a+3,a+4,a+1);
        }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
    geo.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
    geo.setIndex(index);
    const material = new THREE.ShaderMaterial({
        transparent:true, depthWrite:false, polygonOffset:true, polygonOffsetFactor:-2, polygonOffsetUnits:-2,
        uniforms:{darkness:{value:darkness}},
        vertexShader:`varying vec2 vUv; void main(){vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
        fragmentShader:`varying vec2 vUv; uniform float darkness;
            void main(){vec2 p=vUv*2.-1.; float r=dot(p,p);
            gl_FragColor=vec4(.009,.008,.008,(1.-smoothstep(.13,1.,r))*darkness);}`,
    });
    group.add(new THREE.Mesh(geo,material));
}

export function addPebbles(group, height, material, { seed, palette, count, radius, accept = () => true, footprints = [], fine = false, sizeRange = [.026,.221] }) {
    const rand=randomFrom(seed), dummy=new THREE.Object3D(), paint=new THREE.Color();
    const light=new THREE.Color(palette[0]), dark=new THREE.Color(palette[1]);
    const stones=new THREE.InstancedMesh(roundedStone(seed,fine),material,count);
    let used=0;
    for(let i=0;i<count*3 && used<count;i++) {
        const angle=rand()*Math.PI*2, d=1.3+radius*rand()**1.5;
        const x=Math.cos(angle)*d,z=Math.sin(angle)*d;
        if(!accept(x,z))continue;
        const size=THREE.MathUtils.lerp(...sizeRange,rand()**3), width=size*(.64+rand()*.52), yaw=rand()*Math.PI*2;
        dummy.position.set(x,height(x,z)+size*.08,z);
        dummy.scale.set(size,size*(.43+rand()*.21),width);
        dummy.rotation.set((rand()-.5)*.42,yaw,(rand()-.5)*.31); dummy.updateMatrix();
        stones.setMatrixAt(used,dummy.matrix);
        stones.setColorAt(used,paint.copy(light).lerp(dark,rand()));
        if(d<18 && size>.064) footprints.push([x,z,size*1.36,width*1.52,-yaw]);
        used++;
    }
    stones.count=used; stones.receiveShadow=true; group.add(stones);
}

// Lumps to carve smoke, dust and clouds from: a cube of noise that repeats. They all share one
let cube;
export function* lumps() { return cube ??= yield* carve(); }
function* carve(n = 64) {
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
