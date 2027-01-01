// Venus: slabs of basalt and a shield volcano, under air so thick that the Sun is only a glow in it
import * as THREE from 'three';
import { mix } from '../helpers.js';
import { addContactShadows, addPebbles, direction, rad, randomFrom, smooth, TAU, terrainNoise } from './detail.js';
import { groundMaterial, landscapeMesh } from './land.js';
import { buildSky } from './sky.js';
import { buildWeather } from './weather.js';

const MAAT_MONS = [101,-413];

const SKY = `
vec3 worldSky(vec3 ray, float angle) {
    float h=max(ray.y,0.);
    vec2 p=ray.xz/(.44+h);
    // The turbulent upper deck outruns the haze at ground level.
    vec2 wind=vec2(-time*.098,time*.024);
    vec2 q=p*vec2(3.2,6.2)+wind+vec2(0.,4.);
    float sheet=hills(q+vec2(noise2(q*.56)*1.35,0.));
    float film=noise2(p*vec2(7.,20.)+wind*1.65+vec2(0.,2.));
    vec3 col=mix(vec3(.38,.233,.105),vec3(.18,.095,.041),smoothstep(.02,.84,h));
    col*=.66+sheet*.54+film*.19;
    // The overcast scatters the sunlight into a broad patch instead of a disc.
    return col+vec3(.19,.124,.057)*exp(-angle*angle*6.5)*(.84+.29*sheet+.06*sin(time*.57));
}
`;

function terrain(x, z) {
    const distance = Math.hypot(x, z);
    const plain = terrainNoise(x*.075 + 4, z*.068) * .66 + terrainNoise(x*.19, z*.21 + 2) * .18;
    const rise = terrainNoise(x*.006 + 18, z*.007 + 9) * 17 * smooth(38, 270, distance);
    const [mx,mz]=MAAT_MONS, dx=(x-mx)/160, dz=(z-mz)/117;
    const range=Math.hypot(dx,dz)+(terrainNoise(x*.031,z*.035)-.5)*.10;
    const shield=51*(1-smooth(0,1.25,range)) + 12*(1-smooth(.02,.37,range));
    return plain + rise + shield - distance * distance * .000005;
}

function buildGround({ group, site, weather }) {
    const base = terrain(0, 0), level = (x, z) => terrain(x, z) - base;
    const low = new THREE.Color(0x856144), high = new THREE.Color(0xb68b62);
    const material = groundMaterial(site, weather);
    const mesh=landscapeMesh(level, (paint, x, z) => paint.copy(low).lerp(high, terrainNoise(x*.17, z*.16)), material, 186);
    group.add(mesh);
    const height=mesh.userData.heightAt, footprints=[];

    const rand = randomFrom(792), holder = new THREE.Object3D(), paint = new THREE.Color();
    const basalt = new THREE.Color(0x56413b), rim = new THREE.Color(0x957765);
    const foreground = [[-2.5,-5,1.3], [2.2,-6,.92], [6,-12,2], [-7,-12,1.07], [-.8,-10,.55]];
    for (let shape = 0; shape < 2; shape++) {
        const outline=new THREE.Shape(), edges=7+shape;
        for(let i=0;i<edges;i++){
            const a=i/edges*TAU, r=.78+.19*terrainNoise(i*2.7,shape*3.1);
            const x=Math.cos(a)*r, z=Math.sin(a)*r;
            if(i===0)outline.moveTo(x,z);else outline.lineTo(x,z);
        }
        outline.closePath();
        const slab = new THREE.ExtrudeGeometry(outline,{depth:.78,bevelSize:.11,bevelThickness:.11,bevelSegments:1,curveSegments:1});
        slab.rotateX(-Math.PI/2).translate(0,-.39,0);
        const pos = slab.attributes.position, colors = new Float32Array(pos.count * 3);
        for (let j = 0; j < pos.count; j++) {
            const x = pos.getX(j), y = pos.getY(j), z = pos.getZ(j);
            const edge = .8 + terrainNoise(x*3.8 + shape, z*3.8) * .4;
            pos.setXYZ(j, x * edge + y * .13, y + x*.16 + z*.18, z * edge);
            colors.fill(y > 0 ? 1 : .63, j * 3, j*3 + 3);
        }
        slab.setAttribute('color', new THREE.BufferAttribute(colors, 3)); slab.computeVertexNormals();
        const slabs = new THREE.InstancedMesh(slab, material, 238);
        for (let i = 0; i < slabs.count; i++) {
            const angle = rand() * TAU, distance = mix(3, 145, rand() ** 1.9);
            let x = Math.cos(angle)*distance, z = Math.sin(angle)*distance, size = mix(.045, 1.95, rand() ** 4.8);
            if (shape === 0 && i < foreground.length) [x, z, size] = foreground[i];
            holder.position.set(x, height(x,z)+size*.02, z);
            holder.scale.set(size, size*mix(.12,.28,rand()), size*mix(.46,1.05,rand()));
            holder.rotation.set((rand()-.5)*.15, rand()*TAU, (rand()-.5)*.15); holder.updateMatrix();
            slabs.setMatrixAt(i,holder.matrix);
            slabs.setColorAt(i,paint.copy(basalt).lerp(rim,rand()));
            if(distance<28&&size>.16)footprints.push([x,z,size*1.12,holder.scale.z*1.15,-holder.rotation.y]);
        }
        group.add(slabs);
    }
    addPebbles(group,height,material,{seed:733,palette:[0x998071,0x5c4841],count:680,radius:23,footprints});
    addContactShadows(group,height,footprints,.51);
    const light = new THREE.DirectionalLight(0xffbc6d, .42);
    light.position.copy(site.sun);
    group.add(light, new THREE.HemisphereLight(0xffdab1, 0x79503c, 1.62));
    return { height, light };
}

export default {
    kind: 3, caption: 'On Venus', detail: 'A solar day lasts almost 117 Earth days.', tint: 0xbe752e,
    readings: ['About 465 °C', '91% of your Earth weight', 'About 90× Earth’s pressure, mostly carbon dioxide', '243 Earth days per rotation, about 117 from sunrise to sunrise'],
    sunNote: 'Hidden behind the overcast', sun: direction(-.26,.23), sunSize: rad(.367), pitch: -.065, height: 2.5, way: { from: 130, glide: 1.1, air: { lit: [1.25, .98, .58], deep: [.55, .34, .13], blaze: [3.2, 1.7, .55] } }, fov: 51,
    build(world) {
        const sky = buildSky(world, SKY), ground = buildGround(world), [x, z] = MAAT_MONS;
        world.landmarks.push({ name: 'Maat Mons', note: 'A shield volcano with signs of recent activity', position: new THREE.Vector3(x, ground.height(x, z) + 2, z) });
        buildWeather(world, ground);
        return { sky, ground };
    },
};
