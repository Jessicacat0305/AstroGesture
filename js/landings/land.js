// Solid ground: a mesh that is fine near your feet and coarse far away, its soil, and the rocks on it
import * as THREE from 'three';
import { clamp, mix } from '../helpers.js';
import { addContactShadows, addPebbles, NOISE, randomFrom, roundedStone, smooth, STONE_NOISE, TAU, terrainNoise } from './detail.js';

const TERRAIN_STEPS = 226, SHADOW_SIZE = 1536;
export const FRESH_CRATERS = [[2,-13,3.9], [21,-43,14]];   // on Mercury

export function groundMaterial(site, weather, marsRock = false) {
    const mars = site.kind === 0, mercury = site.kind === 1, venus = site.kind === 3;
    const material = new THREE.MeshLambertMaterial({ vertexColors: true });
    material.customProgramCacheKey = () => marsRock ? 'Mars rocks' : site.caption;
    material.onBeforeCompile = shader => {
        shader.uniforms.surfaceTime = weather.time;
        shader.uniforms.surfaceGust = weather.gust;
        shader.uniforms.windTravel = weather.travel;
        shader.vertexShader = 'varying vec3 vLand;\n' + shader.vertexShader.replace('#include <worldpos_vertex>', `
            #include <worldpos_vertex>
            vec4 local=vec4(transformed,1.);
            #ifdef USE_INSTANCING
                local=instanceMatrix*local;
            #endif
            vLand=(modelMatrix*local).xyz;
        `);
        if (venus) shader.vertexShader = 'uniform float surfaceTime;\n' + shader.vertexShader.replace('#include <begin_vertex>', `
            #include <begin_vertex>
            // A small, slow wavering of distant silhouettes. The camera stays still.
            float farHeat=smoothstep(36.,155.,length(position.xz));
            transformed.y+=sin(position.x*.072+position.z*.031+surfaceTime*.72)*.31*farHeat;
        `);
        shader.fragmentShader = 'varying vec3 vLand;\nuniform float surfaceGust,windTravel;\n' + (marsRock ? STONE_NOISE : NOISE) + shader.fragmentShader.replace('#include <color_fragment>', `
            #include <color_fragment>
            ${marsRock ? `
            float width=length(fwidth(vLand));
            float patches=stoneNoise(vLand*2.2);
            float grain=stoneNoise(vLand*15.);
            float pits=smoothstep(.59,.82,grain)*(1.-smoothstep(.018,.095,width));
            float fault=stoneNoise(vLand*.95+vec3(patches*.24,7.,0.));
            float fracture=(1.-smoothstep(.012,.039+width*.36,abs(fault-.50)))*smoothstep(.39,.69,patches);
            diffuseColor.rgb*=mix(.73,1.13,patches)*(1.-pits*.27-fracture*.54);
            ` : `
            vec2 soil=vLand.xz+vLand.y*vec2(.34,.51);
            float drift=hills(soil*${mars ? '.54' : '.69'});
            float grit=noise2(soil*16.);
            float grains=noise2(soil*37.);
            float broad=noise2(soil*.11);
            diffuseColor.rgb*=mix(.63,1.24,drift)*mix(.75,1.22,grit)*mix(.87,1.10,grains)*mix(.74,1.17,broad);
            float windRipple=0.;
            ${mars ? `
            #ifndef USE_INSTANCING
                vec2 wind=mat2(.86,-.51,.51,.86)*soil;
                float curl=noise2(wind*vec2(.71,1.8));
                float phase=wind.y*32.+curl*2.9+drift*3.;
                float track=1.-smoothstep(.32,2.,fwidth(phase));
                windRipple=sin(phase)*track*smoothstep(.28,.66,drift);
                diffuseColor.rgb*=1.+windRipple*.17;
            #endif
            ` : ''}
            ${mercury ? `
            #ifndef USE_INSTANCING
                ${FRESH_CRATERS.map(([x,z,r],i)=>`{
                    vec2 ejecta=(vLand.xz-vec2(${x.toFixed(1)},${z.toFixed(1)}))/${r.toFixed(1)};
                    float range=length(ejecta);
                    if(range<5.4){
                        float a=atan(ejecta.y,ejecta.x);
                        float rays=sin(a*${i===0?'13.':'17.'}+broad*.92)+.52*sin(a*37.+range*.8);
                        float spray=smoothstep(.42,1.12,rays)*(1.-smoothstep(1.28,5.4,range))*smoothstep(.88,1.3,range);
                        float rim=exp(-((range-1.02)*(range-1.02))*33.64);
                        diffuseColor.rgb*=1.+.61*spray+.40*rim;
                    }
                }`).join('')}
            #endif
            ` : ''}
            ${venus ? `vec2 slabs=mat2(.84,-.55,.55,.84)*soil*.68;
                slabs+=vec2(noise2(slabs*1.25),noise2(slabs*1.16+8.))*.49;
                vec2 seam=abs(fract(slabs)-.5);
                diffuseColor.rgb*=mix(.59,1.,1.-smoothstep(.418,.49,max(seam.x,seam.y)));
                diffuseColor.rgb*=.87+.22*sin(vLand.y*22.+grit*.8);
            #ifndef USE_INSTANCING
                vec2 flow=mat2(.91,.41,-.41,.91)*vLand.xz;
                float tongue=hills(flow*vec2(.030,.115)+vec2(3.,8.));
                float glaze=.5+.5*sin(flow.y*1.1+tongue*6.+drift*1.7);
                diffuseColor.rgb*=mix(.68,1.13,smoothstep(.23,.67,tongue))*(.88+.19*glaze);
            #endif` : ''}
            `}
        `).replace('#include <normal_fragment_maps>', `
            #include <normal_fragment_maps>
            ${marsRock ? `
            float up=dot(normal,normalize(mat3(viewMatrix)*vec3(0.,1.,0.)));
            float varnish=smoothstep(.39,.75,patches)*(1.-smoothstep(.25,.71,up));
            diffuseColor.rgb*=mix(vec3(1.),vec3(.50,.53,.57),varnish*.79);
            float topDust=smoothstep(.54,.94,up)*mix(.58,.93,patches)*(1.-fracture*.76);
            diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*vec3(1.42,1.37,1.23)+vec3(.042,.024,.009),topDust);
            float relief=-pits*.010-fracture*.013;
            ` : `
            float detailFade=1.-smoothstep(.035,.17,length(fwidth(soil)));
            float relief=windRipple*.0038+(grit*.009+grains*.0025)*detailFade*${mars ? '1.' : '.47'};
            `}
            vec3 dx=dFdx(-vViewPosition), dy=dFdy(-vViewPosition);
            vec3 sx=cross(dy,normal), sy=cross(normal,dx);
            float slope=dot(dx,sx);
            normal=normalize(abs(slope)*normal-sign(slope)*(dFdx(relief)*sx+dFdy(relief)*sy)+normal*1e-7);
        `).replace('#include <opaque_fragment>', `
            ${mars ? `float dist=length(vLand-cameraPosition);
            float dust=1.-exp(-dist*(.0021+.0041*surfaceGust));
            outgoingLight=mix(outgoingLight,vec3(.58,.305,.152),dust*.92);
            ${marsRock ? '' : `
            #ifndef USE_INSTANCING
                vec3 ray=normalize(vLand-cameraPosition);
                // Look through a thin layer just above the ground before hitting the soil.
                vec2 flow=vLand.xz-ray.xz*min(6.,.19/max(.033,-ray.y));
                flow=mat2(.98,.20,-.20,.98)*(flow-vec2(windTravel,-windTravel*.20));
                vec2 q=flow*vec2(.23,.77);
                vec2 bend=q+vec2(noise2(q*.47)*1.1,noise2(q*.33+3.)*1.18);
                float strand=noise2(bend*vec2(.74,1.9));
                float eddy=noise2(bend*.53+vec2(9.,5.));
                float sheet=smoothstep(.42,.74,strand)*smoothstep(.29,.65,eddy);
                float film=sheet*smoothstep(2.,6.,dist)*(1.-smoothstep(30.,75.,dist))
                    *(1.-smoothstep(.51,2.6,length(fwidth(q))));
                // Blown dust brightens the soil a little and warms it, so it reads as dust rather than water
                outgoingLight=mix(outgoingLight,outgoingLight*vec3(1.32,1.16,1.)+vec3(.05,.018,.006),film*(.18+.62*surfaceGust));
            #endif
            `}` : ''}
            ${venus ? `float haze=1.-exp(-length(vLand-cameraPosition)*.005);
                outgoingLight=mix(outgoingLight,vec3(.385,.235,.105),haze*.96);` : ''}
            #include <opaque_fragment>
        `);
    };
    return material;
}

export function landscapeMesh(height, color, material, resolution = TERRAIN_STEPS) {
    const ground = new THREE.PlaneGeometry(2, 2, resolution, resolution);
    ground.rotateX(-Math.PI / 2);
    const position = ground.attributes.position, colors = new Float32Array(position.count * 3);
    const paint = new THREE.Color();
    const space = s => s * 24 + s ** 3 * 235 + s ** 7 * 1900;
    for (let i = 0; i < position.count; i++) {
        const x = space(position.getX(i)), z = space(position.getZ(i)), y = height(x, z);
        position.setXYZ(i, x, y, z);
        color(paint, x, z, y).toArray(colors, i * 3);
    }
    ground.setAttribute('color', new THREE.BufferAttribute(colors, 3)); ground.computeVertexNormals();
    const mesh = new THREE.Mesh(ground, material);
    const axis=Array.from({length:resolution+1},(_,i)=>space(i/resolution*2-1));
    const cell=value=>{
        let lo=0,hi=resolution;
        while(hi-lo>1){const mid=(lo+hi)>>1;if(axis[mid]<=value)lo=mid;else hi=mid;}
        return lo;
    };
    // Match the rendered triangles to keep stones and their contact shadows on the ground.
    mesh.userData.heightAt=(x,z)=>{
        const i=cell(x), j=cell(z), a=j*(resolution+1)+i;
        const u=clamp((x-axis[i])/(axis[i+1]-axis[i])), v=clamp((z-axis[j])/(axis[j+1]-axis[j]));
        const topLeft=position.getY(a), topRight=position.getY(a+1);
        const bottomLeft=position.getY(a+resolution+1), bottomRight=position.getY(a+resolution+2);
        return u+v<=1 ? topLeft+u*(topRight-topLeft)+v*(bottomLeft-topLeft)
            : bottomRight+(1-u)*(bottomLeft-bottomRight)+(1-v)*(topRight-bottomRight);
    };
    return mesh;
}

export function buildGround({ group, site, weather }, height) {
    const mars = site.kind === 0, base = height(0, 0);
    const near = new THREE.Color(mars ? 0xb47650 : 0x85817d), far = new THREE.Color(mars ? 0x794e39 : 0xaaa8a5);
    const material = groundMaterial(site, weather), terrain = (x, z) => height(x, z) - base;
    const landscape = landscapeMesh(terrain, (paint, x, z) => paint.copy(near).lerp(far, terrainNoise(x * .055 + 6.6, z * .061 + 19.1)), material);
    landscape.receiveShadow = landscape.castShadow = true; group.add(landscape);
    const rockMaterial = mars ? groundMaterial(site, weather, true) : material;
    buildRocks(group, mars, rockMaterial, landscape.userData.heightAt);

    const sunlight = new THREE.DirectionalLight(mars ? 0xffce9e : 0xfff4e9, mars ? 3.25 : 4.05);
    sunlight.position.copy(site.sun).multiplyScalar(140);
    sunlight.castShadow = true;
    const shadow = sunlight.shadow;
    shadow.mapSize.set(SHADOW_SIZE, SHADOW_SIZE);
    Object.assign(shadow.camera, { left: -112, right: 112, top: 92, bottom: -65, near: 2, far: 300 });
    shadow.camera.updateProjectionMatrix();
    shadow.normalBias = 0.12; shadow.bias = -0.00012;
    shadow.autoUpdate = false; shadow.needsUpdate = true;
    group.add(sunlight);
    if (mars) group.add(new THREE.HemisphereLight(0xffc998, 0x9e492a, 0.87));
    return { height: landscape.userData.heightAt, light: sunlight };
}

export function rockGeometry(seed, detail) {
    const rand = randomFrom(seed);
    const geometry = new THREE.IcosahedronGeometry(1, detail), positions = geometry.attributes.position;
    const stretch = new Map(), colors = new Float32Array(positions.count * 3);
    for (let i = 0; i < positions.count; i++) {
        const x = positions.getX(i), y = positions.getY(i), z = positions.getZ(i);
        const key = [x, y, z].map(v => Math.round(v * 10000)).join(',');
        if (!stretch.has(key)) stretch.set(key, mix(.92, 1.08, rand()) * mix(.76, 1.17, terrainNoise(x * 1.7 + seed, z * 1.4 + y * 1.1)));
        const r = stretch.get(key);
        positions.setXYZ(i, x * r + y * .16, Math.max(-.66, y * r), z * r);
    }
    for (let i = 0; i < positions.count; i += 3) {
        const shade = mix(.80, 1, rand());
        colors.fill(shade, i * 3, (i + 3) * 3);
    }
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3)); geometry.computeVertexNormals();
    return geometry;
}

function buildRocks(group, mars, material, height) {
    const rand = randomFrom(mars ? 892 : 146), dummy = new THREE.Object3D(), tint = new THREE.Color();
    const warm = new THREE.Color(mars ? 0xc99169 : 0x918981), dark = new THREE.Color(mars ? 0x765041 : 0x625f60);
    const count = mars ? 174 : 138, footprints=[];
    const foreground = mars ? [[-3.4, -7.4, .89], [4.7, -9.9, .98], [2.6, -5.5, .36], [-8.5, -16, 1.75], [12, -24, 2.65]] : [[1.9, -8, .85], [-12, -22, 1.53], [10, -14, .6]];
    for (let variant = 0; variant < 3; variant++) {
        const rocks = new THREE.InstancedMesh(mars ? roundedStone(variant * 31 + 94,true) : rockGeometry(variant * 31 + 94, 2), material, count);
        for (let i = 0; i < count; i++) {
            const angle = rand() * TAU, d = mix(5.7, mars ? 196 : 136, rand() ** 1.5);
            let x = Math.cos(angle) * d, z = Math.sin(angle) * d, s = mix(.055, mars ? 2.16 : 1.16, rand() ** 5.8);
            if (variant === 0 && i < foreground.length) [x, z, s] = foreground[i];
            dummy.position.set(x, height(x, z) + s * .071, z);
            dummy.rotation.set((rand() - .5) * .46, rand() * TAU, (rand() - .5) * .5);
            dummy.scale.set(s, s * mix(.31, .67, rand()), s * mix(.68, 1.21, rand()));
            dummy.updateMatrix(); rocks.setMatrixAt(i, dummy.matrix);
            rocks.setColorAt(i, tint.copy(warm).lerp(dark, rand() ** 1.7));
              if(d<38 && s>.12)footprints.push([x,z,s*1.34,dummy.scale.z*1.40,-dummy.rotation.y]);
        }
        rocks.castShadow = rocks.receiveShadow = true; group.add(rocks);
    }

    addPebbles(group,height,material,{seed:mars?327:128,palette:mars?[0xbc8867,0x84604c]:[0xaaa49a,0x676563],
        count:mars?820:690,radius:26,footprints});
    addContactShadows(group,height,footprints,mars?.45:.59);
}
