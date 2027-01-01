// Earth shares one atmosphere between the sky, sea reflections and coastal haze.
import * as THREE from 'three';
import { renderer } from '../scene.js';
import { addContactShadows, addPebbles, direction, NOISE, rad, randomFrom, roundedStone, terrainNoise } from './detail.js';
import { landscapeMesh } from './land.js';
import { addMoon, buildSky } from './sky.js';

const SHORE_STONES = [[-8,.2,.76],[-13,1.05,1.18],[-21,-.3,.81],[-29,1.5,1.43],[-43,.3,1.1]];
const SEA_STEPS = 164, GRASS_TUFTS = 14500, SHADOW_SIZE = 1792;
const { lerp, smoothstep } = THREE.MathUtils;
const shore = z => 13 + .135*z + Math.sin(z*.023)*11 + Math.sin(z*.008)*14;

const ATMOSPHERE = `
float coastAirMass(float h) {
    return 1./(max(h,0.)+.105*exp(-max(h,0.)*10.)+.008);
}
vec3 coastAir(vec3 ray, vec3 sun) {
    vec3 rayleigh=vec3(.047,.108,.246);
    float g=.82, mu=dot(ray,sun);
    float phaseR=.75*(1.+mu*mu);
    float phaseM=(1.-g*g)/pow(1.+g*g-2.*g*mu,1.5);
    float air=coastAirMass(ray.y);
    // Sunlight has a longer path through aerosols than the clear blue skylight.
    vec3 blue=(1.-exp(-rayleigh*air))*vec3(.21,.56,1.03)*phaseR;
    vec3 reddening=exp(-rayleigh*coastAirMass(sun.y)*.79);
    float aerosol=(1.-exp(-.036*air))*phaseM/(1.+.16*phaseM);
    float nearHorizon=exp(-max(ray.y,0.)*19.);
    float warmSector=pow(max(mu,0.),15.)*exp(-max(ray.y,0.)*4.8);
    vec3 amber=aerosol*reddening*vec3(.68,.56,.37);
    amber+=vec3(.37,.129,.024)*warmSector*(.53+.47*nearHorizon);
    amber+=vec3(.24,.094,.016)*exp(-max(ray.y,0.)*32.)*pow(max(dot(normalize(ray.xz),normalize(sun.xz)),0.),21.);
    return blue*.70*(1.-warmSector*.73)+amber+vec3(.009,.025,.064)*(1.-warmSector*.61);
}
// Integrate a feathered ellipsoid along the view ray. Thickness sets opacity,
// while the sunward face and the blue skylight tint the same column of cloud.
vec4 cloudLobe(vec2 p, vec2 radii, vec3 lightDir) {
    vec2 cell=p/radii;
    float chord=1.-dot(cell,cell);
    if(chord<=0.)return vec4(0.);
    float column=sqrt(chord);
    float tau=chord*column;
    float lit=smoothstep(-.71,.81,dot(vec3(cell,column),lightDir));
    vec3 shadow=vec3(.169,.224,.297), sunlit=vec3(.96,.64,.36);
    vec3 scatter=mix(shadow,sunlit,.17+.79*lit);
    return vec4(tau*scatter,tau);
}
vec4 cloudCluster(vec2 ray, vec2 center, vec2 radii, float seed, vec3 lightDir) {
    vec2 p=(ray-center)/radii;
    if(abs(p.x)>1.52||abs(p.y)>1.17)return vec4(0.);
    vec2 wisps=vec2(noise2(p*3.6+seed),noise2(p*4.8-seed))-.5;
    p+=wisps*vec2(.092,.15);
    vec4 mass=cloudLobe(p+vec2(.44,.06),vec2(.68,.55),lightDir)*.70;
    mass+=cloudLobe(p+vec2(.13,-.18),vec2(.58,.69),lightDir)*.80;
    mass+=cloudLobe(p-vec2(.31,.055),vec2(.59,.52),lightDir)*.71;
    mass+=cloudLobe(p-vec2(.66,-.11),vec2(.55,.31),lightDir)*.46;
    return mass;
}
vec4 coastClouds(vec3 ray, vec3 sun, float clock) {
    vec2 angles=vec2(atan(ray.x,-ray.z),ray.y);
    angles.x-=clock*.00027;
    float sunYaw=atan(sun.x,-sun.z);
    float toward=sin(sunYaw-angles.x);
    vec3 lightDir=normalize(vec3(toward*1.55,-.66,-.31));
    // Lower banks subtend smaller, flatter angles and sit in more haze.
    vec4 mass=cloudCluster(angles,vec2(.180,.161),vec2(.107,.043),7.1,lightDir)*.99;
    mass+=cloudCluster(angles,vec2(.773,.181),vec2(.105,.046),13.6,lightDir)*1.13;
    mass+=cloudCluster(angles,vec2(.414,.071),vec2(.076,.019),26.,lightDir)*.65;
    mass+=cloudCluster(angles,vec2(1.10,.084),vec2(.091,.022),4.2,lightDir)*.72;
    if(mass.a<.001)return vec4(0.);
    float depth=mass.a;
    vec3 scatter=mass.rgb/depth;
    float nearSun=pow(max(0.,dot(ray,sun)),105.);
    // Scattered light passes through the thinner volumes around the Sun.
    float transmitted=exp(-depth*1.46)*nearSun;
    scatter+=vec3(1.19,.94,.62)*transmitted*.84;
    float haze=smoothstep(.034,.151,ray.y);
    return vec4(scatter,(1.-exp(-depth*1.62))*mix(.40,.87,haze));
}
vec3 coastSky(vec3 ray, vec3 sun, float clock) {
    vec3 light=coastAir(ray,sun);
    if(ray.y>.031&&ray.y<.216){
        vec4 cloud=coastClouds(ray,sun,clock);
        light=mix(light,cloud.rgb,cloud.a);
    }
    if(ray.y>.225){
        vec2 angles=vec2(atan(ray.x,-ray.z),ray.y);
        float x=angles.x-clock*.00022;
        vec2 q=vec2(x*5.2,angles.y*76.-x*9.);
        float fibres=hills(q+vec2(1.,noise2(q*.29+8.)*1.3));
        vec2 streak=vec2((x-.31)*3.0,(angles.y-.333-x*.045)*17.);
        vec2 high=vec2((x-.85)*4.1,(angles.y-.431+x*.049)*22.);
        float veil=max(exp(-dot(streak,streak)),exp(-dot(high,high))*.76);
        light=mix(light,vec3(.459,.497,.531),smoothstep(.47,.78,fibres)*veil*.31);
    }
    return light;
}
vec3 coastHaze(vec3 toward, vec3 sunlight) {
    float glow=max(0.,dot(toward,sunlight));
    return mix(vec3(.155,.27,.43),vec3(.47,.271,.139),pow(glow,16.));
}
`;

const SKY = ATMOSPHERE + `
vec3 worldSky(vec3 ray, float angle) {
    return coastSky(ray,sunDir,time);
}
`;
// Both the water and the sand use the same distance and wave phase at their seam.
const SURF = `
float shoreDistance(vec2 p) {
    float z=p.y;
    float coast=13.+.135*z+sin(z*.023)*11.+sin(z*.008)*14.;
    float slope=.135+.253*cos(z*.023)+.112*cos(z*.008);
    return (p.x-coast+1.25/.36)*inversesqrt(1.+slope*slope);
}

float surfCycle(float time) {
    return time*.125+.046*sin(time*.20)+.022*sin(time*.351);
}

float swell(vec2 p, float distance, float cycle) {
    float uneven=noise2(vec2(p.y*.108,distance*.16));
    return cycle+distance*.226+.18*sin(distance*.37)+uneven*.69;
}

float foamFlecks(vec2 p) {
    float fleck=noise2(p*vec2(3.6,6.9));
    float aa=clamp(fwidth(fleck),.015,.19);
    return smoothstep(.49-aa,.76+aa,fleck);
}
`;


function coastHeight(x, z, noise) {
    const inland = shore(z)-x;
    const hills = noise(x*.008+9,z*.009)*22+noise(x*.024,z*.027+9)*9;
    const bluff = 55*Math.exp(-(((x+108)/101)**2+((z+276)/195)**2));
    const headland = 69*Math.exp(-(((x+179)/182)**2+((z+674)/227)**2));
    const ridge = 7.5*noise(x*.046+12,z*.035)+3.6*noise(x*.096,z*.078);
    const turf = noise(x*.085+4,z*.095)*1.45;
    const escarpment = Math.exp(-(((inland-28)/27)**2))*smoothstep(-z,44,125)*smoothstep(inland,7,23);
    const channels=(noise(x*.38+4,z*.11)-.5)*.38*smoothstep(inland,4,13);
    const draw=noise(inland*.017+14,z*.056+noise(x*.018,z*.021)*1.4);
    const gullies=smoothstep(draw,.56,.80)*smoothstep(inland,14,42)*smoothstep(-z,42,119);
    const hummocks=(noise(x*.17-13,z*.14+5)-.5)*1.36*smoothstep(inland,13,45)*smoothstep(-z,32,85);
    return Math.min(inland*.36-1.25,4.3)+(hills+bluff+headland+turf)*smoothstep(inland,7,84)
        +escarpment*(ridge+bluff*.42)+turf*.45*smoothstep(inland,4,16)+channels-gullies*3.8+hummocks;
}

function coastalMaterial(site, time, seaY, stone) {
    const material = new THREE.MeshStandardMaterial({vertexColors:true, roughness:.83});
    material.customProgramCacheKey = () => stone ? 'Coastal stone' : 'Coastal terrain';
    material.onBeforeCompile = shader => {
        Object.assign(shader.uniforms,{clock:time, coastSun:{value:site.sun}, seaY:{value:seaY}});
        shader.vertexShader = 'varying vec3 coastPos;\n' + shader.vertexShader.replace('#include <worldpos_vertex>',`
            #include <worldpos_vertex>
            vec4 place=vec4(transformed,1.);
            #ifdef USE_INSTANCING
                place=instanceMatrix*place;
            #endif
            coastPos=(modelMatrix*place).xyz;
        `);
        shader.fragmentShader = `varying vec3 coastPos;
            uniform float clock,seaY;
            uniform vec3 coastSun;
            ${NOISE}${SURF}${ATMOSPHERE}
        ` + shader.fragmentShader.replace('#include <color_fragment>',`
            #include <color_fragment>
            vec3 wp=coastPos;
            vec2 p=wp.xz;
            float shoreX=shoreDistance(p);
            float zone=shoreX+wp.y*.06;
            float pixel=length(fwidth(p));
            float detailFade=1.-smoothstep(.027,.15,pixel);
            float stipple=mix(.5,noise2(p*7.1+wp.y*5.3),1.-smoothstep(.061,.25,pixel));
            float grit=mix(.5,noise2(p*29.+wp.y*vec2(17.,24.)),1.-smoothstep(.012,.069,pixel));
            float phase=fract(swell(p,0.,surfCycle(clock)));
            float spread=noise2(vec2(p.y*.21,2.));
            float run=smoothstep(.28,.53,phase)*(1.-smoothstep(.56,.94,phase));
            float reach=.16+run*(.64+spread*1.45);
            float wet=(1.-smoothstep(reach,reach+.9,-zone))*(1.-smoothstep(.6,3.4,zone));
            ${stone ? `
            wet*=1.-smoothstep(.18,1.0,wp.y-seaY);
            vec2 face=p+wp.y*vec2(.73,-1.31);
            float mottled=hills(face*2.7);
            float salt=smoothstep(.622,.765,mottled+.079*stipple)*(1.-wet*.93);
            float seam=1.-smoothstep(.025,.092,abs(noise2(face*1.5+24.)-.48));
            diffuseColor.rgb=mix(diffuseColor.rgb*(.69+.49*mottled-.13*seam),vec3(.30,.309,.245),salt*.73);
            float relief=(stipple*.011+grit*.0025-seam*.005)*detailFade;
            ` : `
            vec2 meadowUV=p*.034+vec2(wp.y*.026,-wp.y*.013);
            vec2 warp=vec2(noise2(meadowUV*.78+5.2),noise2(meadowUV*.92-7.4))-.5;
            float meadow=hills(meadowUV+warp*.94);
            float scrub=mix(.5,hills(meadowUV*4.15+warp*2.9),1.-smoothstep(.37,3.7,pixel));
            float edgePatch=hills(p*.19+warp*1.8);
            float turf=smoothstep(5.1,10.6,-shoreX+wp.y*.16+(edgePatch-.51)*8.8);
            vec2 scrubUV=p*.65+warp*1.31;
            float canopyFade=1.-smoothstep(.42,2.65,pixel);
            float canopy=.5, neighbor=.5;
            if(turf>.008&&canopyFade>.008){
                canopy=hills(scrubUV);
                neighbor=hills(scrubUV+normalize(coastSun.xz)*.31);
            }
            float crown=smoothstep(.42,.66,canopy+(scrub-.46)*.45)*canopyFade;
            float plantShadow=smoothstep(.026,.22,neighbor-canopy)*smoothstep(.42,.67,neighbor+(scrub-.45)*.41)*canopyFade;
            float warmTips=smoothstep(.01,.18,canopy-neighbor)*crown;
            vec3 greens=mix(vec3(.034,.079,.021),vec3(.121,.180,.045),smoothstep(.22,.72,meadow));
            greens=mix(greens,vec3(.236,.201,.064),smoothstep(.56,.75,meadow+scrub*.18)*.64);
            greens=mix(greens,vec3(.032,.067,.028),crown*.65);
            greens*=.78+scrub*.46;
            greens=mix(greens,greens*vec3(.44,.59,.80),plantShadow*.70);
            greens+=vec3(.057,.040,.010)*warmTips;
            float dry=smoothstep(1.,6.6,-shoreX+spread-.4);
            vec3 sand=mix(vec3(.29,.215,.137),diffuseColor.rgb*vec3(1.03,1.06,1.04),dry);
            vec2 sandRipple=vec2(p.x*.50+p.y*.18,p.y*.67-p.x*.19);
            float phaseRipple=sandRipple.x*19.+hills(sandRipple*.92)*5.3;
            float ripples=sin(phaseRipple)*dry*(1.-turf)*(1.-smoothstep(.39,1.94,fwidth(phaseRipple)));
            sand*=1.+ripples*.052;
            float wrackHeight=abs(shoreX+2.9+(spread-.5)*1.32);
            float wrack=(1.-smoothstep(.035,.23,wrackHeight))*smoothstep(.45,.69,noise2(vec2(p.y*.38,7.)));
            float fragments=smoothstep(.39,.71,noise2(p*vec2(5.1,2.7)))*(1.-smoothstep(.095,.55,pixel));
            sand=mix(sand,vec3(.084,.067,.035),wrack*(.26+fragments*.56));
            diffuseColor.rgb=mix(sand,greens,turf);
            vec2 strata=vec2(wp.y*.30+(hills(meadowUV*2.6)-.5)*1.65,p.x*.116+p.y*.24);
            float ledge=mix(.5,hills(strata*vec2(1.77,.66)),1.-smoothstep(.25,1.6,length(fwidth(strata))));
            float rockGrain=hills(meadowUV*4.6+warp*1.7);
            float relief=(stipple*.009+grit*.0027)*detailFade+ripples*.008;
            `}
            diffuseColor.rgb*=mix(1.,.51,wet)*(.80+.27*stipple+.12*grit);
        `).replace('#include <roughnessmap_fragment>',`
            #include <roughnessmap_fragment>
            roughnessFactor=mix(.89,${stone ? '.26' : '.37'},wet);
        `).replace('#include <normal_fragment_maps>',`
            #include <normal_fragment_maps>
            ${stone ? '' : `
            float up=dot(normal,mat3(viewMatrix)*vec3(0.,1.,0.));
            float exposed=turf*(1.-smoothstep(.50,.72,up+(scrub-.5)*.22));
            vec3 scree=mix(vec3(.116,.128,.122),vec3(.208,.199,.163),rockGrain);
            diffuseColor.rgb=mix(diffuseColor.rgb,scree*(.80+ledge*.40),exposed);
            relief+=ledge*.029*exposed*(1.-smoothstep(.10,.36,length(fwidth(strata))));
            relief+=(crown*.115+(canopy-.5)*canopyFade*.048)*turf*(1.-exposed);
            `}
            vec3 dx=dFdx(-vViewPosition), dy=dFdy(-vViewPosition);
            vec3 sx=cross(dy,normal), sy=cross(normal,dx);
            float slope=dot(dx,sx);
            normal=normalize(abs(slope)*normal-sign(slope)*(dFdx(relief)*sx+dFdy(relief)*sy)+normal*1e-7);
        `).replace('#include <opaque_fragment>',`
            vec3 toward=wp-cameraPosition;
            float dist=length(toward);
            vec3 viewDir=toward/max(.01,dist);
            if(wet>.001){
                vec3 wetNormal=${stone ? 'normalize(transpose(mat3(viewMatrix))*normal)' : 'normalize(vec3(-.035,1.,.008))'};
                vec3 reflected=reflect(viewDir,wetNormal);
                float fresnel=.022+.48*pow(1.-clamp(dot(-viewDir,wetNormal),0.,1.),4.);
                float film=wet;
                ${stone ? '' : `
                float wash=(1.-smoothstep(.025,.62,abs(zone+reach)))*run;
                film=max(film*.58,wash);
                outgoingLight=mix(outgoingLight,vec3(.50,.53,.51),wash*foamFlecks(p)*.075);
                `}
                outgoingLight=mix(outgoingLight,coastAir(reflected,coastSun),min(.63,film*fresnel));
            }
            float fog=1.-exp(-dist*.00082);
            outgoingLight=mix(outgoingLight,coastHaze(viewDir,coastSun),fog*.85);
            #include <opaque_fragment>
        `);
    };
    return material;
}

// Low-amplitude swells displace the mesh. The same wave phases give it analytical normals.
const WAVES = `
vec4 wavePhase(vec2 p,float t) {
    return vec4(dot(p,vec2(.91,.414))*.52+t*.67,
        dot(p,vec2(.99,-.141))*1.09+t*.89,
        dot(p,vec2(.70,.714))*1.73+t*.98,
        dot(p,vec2(.42,-.907))*2.73+t*1.17);
}
vec3 swellOffset(vec4 phase) {
    vec4 crest=cos(phase)*vec4(.079,.029,.013,.009);
    float height=dot(sin(phase),vec4(.148,.065,.029,.017));
    return vec3(dot(crest,vec4(.91,.99,.70,.42)),height,dot(crest,vec4(.414,-.141,.714,-.907)));
}
`;
function makeSea(site, time, seaY, rocks) {
    const mesh = new THREE.PlaneGeometry(2,2,SEA_STEPS,SEA_STEPS);
    mesh.rotateX(-Math.PI/2);
    const pos=mesh.attributes.position;
    const spacing=u=>u*76+u**3*390+u**7*4700;
    for(let i=0;i<pos.count;i++)pos.setXYZ(i,spacing(pos.getX(i)),seaY,spacing(pos.getZ(i)));
    const material = new THREE.ShaderMaterial({
        uniforms: { time, sunDir: {value:site.sun}, shoreRocks: {value:rocks} },
        vertexShader: `
            uniform float time;
            varying vec3 waterPoint;
            varying vec2 waterGrid;
            ${WAVES}
            void main() {
                waterGrid=position.xz;
                float distanceToEye=length(position.xz-cameraPosition.xz);
                waterPoint=position+swellOffset(wavePhase(waterGrid,time))*(1.-smoothstep(39.,100.,distanceToEye));
                gl_Position=projectionMatrix*viewMatrix*vec4(waterPoint,1.);
            }
        `,
        fragmentShader: `
            uniform float time;
            uniform vec3 sunDir,shoreRocks[${SHORE_STONES.length}];
            varying vec3 waterPoint;
            varying vec2 waterGrid;
            ${NOISE}${SURF}${ATMOSPHERE}${WAVES}
            void main() {
                vec2 p=waterGrid;
                vec3 ray=normalize(waterPoint-cameraPosition);
                float distanceToEye=length(waterPoint-cameraPosition);
                float depth=max(0.,shoreDistance(waterPoint.xz));
                float footprint=length(fwidth(p));
                float swellJitter=noise2(p*vec2(.103,.071));
                float eddy=noise2(p*vec2(.153,.243)+vec2(4.,12.));
                vec4 phase=wavePhase(p,time)+vec4(.75,3.7,-3.1,4.9)*(swellJitter-.5)+vec4(0.,1.4,2.5,-2.)*(eddy-.5);
                vec4 slope=cos(phase)*vec4(.077,.071,.050,.046)*mix(.53,1.22,eddy);
                slope*=1.-smoothstep(vec4(.35),vec4(2.6),footprint*vec4(.52,1.09,1.73,2.73));
                vec2 gradient=vec2(dot(slope,vec4(.91,.99,.70,.42)),dot(slope,vec4(.414,-.141,.714,-.907)));
                // Offshore swells cross each other and break into uneven packets.
                float packet=noise2(p*vec2(.048,.052)+13.1);
                vec3 trains=vec3(dot(p,vec2(.176,-.085))+time*.36,
                    dot(p,vec2(.107,.251))+time*.46,dot(p,vec2(-.194,.063))+time*.31);
                trains+=vec3(5.8,-5.1,5.5)*(packet-.5)+vec3(2.,1.3,-1.8)*(swellJitter-.5);
                vec3 swells=cos(trains)*mix(vec3(.02,.11,.045),vec3(.116,.035,.098),packet);
                swells*=mix(vec3(.67,.88,1.15),vec3(1.23,.65,.79),eddy);
                swells*=(1.-smoothstep(.55,3.7,footprint*.22))*(1.-smoothstep(105.,380.,distanceToEye)*.78);
                vec2 crossed=vec2(dot(swells,vec3(.90,.39,-.95)),dot(swells,vec3(-.435,.92,.31)));
                gradient=mix(gradient,crossed,smoothstep(24.,108.,distanceToEye)*.91);
                float roll=noise2(p*vec2(.16,.12)+vec2(time*.033,0.));
                vec2 q=vec2(p.x*3.+p.y*1.8,p.y*2.1-p.x*.6)+vec2(time*.31,-time*.22)+eddy*.62;
                float micro=noise2(q);
                vec2 ripple=vec2(noise2(q+vec2(.28,0.)),noise2(q+vec2(0.,.31)))-micro;
                gradient+=ripple*.25*(1.-smoothstep(.10,.78,footprint))*(1.-smoothstep(40.,150.,distanceToEye));
                gradient+=(vec2(swellJitter,eddy)-.5)*.065;
                gradient*=mix(.64,1.,smoothstep(0.,4.,depth));
                vec3 normal=normalize(vec3(-gradient.x,1.,-gradient.y));
                vec3 incoming=-ray;
                float facing=clamp(dot(normal,incoming),.015,1.);
                float fresnel=.0204+.9796*pow(1.-facing,5.);
                vec3 reflected=reflect(ray,normal);
                reflected.y=sqrt(reflected.y*reflected.y*.81+.00072);
                reflected=normalize(reflected);
                vec3 reflectionRay=normalize(mix(reflected,vec3(ray.x,.058,ray.z),smoothstep(65.,360.,distanceToEye)*.88));
                vec3 reflectedSky=coastAir(reflectionRay,sunDir)*vec3(.76,.83,.89);
                // A softened cloud reflection is filtered by the rippled surface.
                if(reflected.y>.041&&reflected.y<.216&&distanceToEye<450.){
                    vec4 cloud=coastClouds(reflected,sunDir,time);
                    float falloff=1.-smoothstep(230.,450.,distanceToEye);
                    reflectedSky=mix(reflectedSky,cloud.rgb*.76,cloud.a*.46*falloff);
                }
                float visibility=exp(-depth*.109);
                vec3 water=mix(vec3(.018,.103,.137),vec3(.065,.322,.279),visibility);
                water+=vec3(.22,.172,.095)*exp(-depth*.77)*(.53+.47*roll);
                water*=.81+.27*roll+.076*mix(sin(phase.x),dot(sin(trains),vec3(.36,.34,.30)),smoothstep(24.,105.,distanceToEye));
                float crest=smoothstep(.26,.96,sin(phase.x))*(.48+.52*roll);
                float transmission=pow(max(dot(ray,sunDir),0.),5.)*smoothstep(1.,7.,depth);
                water+=vec3(.027,.17,.131)*transmission*crest;
                vec3 col=mix(water,reflectedSky,fresnel*.94);
                // A wider lobe at distance keeps unresolved glints from strobing.
                vec3 halfWay=normalize(sunDir+incoming);
                float shine=max(dot(normal,halfWay),0.);
                float gloss=mix(487.,185.,smoothstep(.18,2.,footprint));
                float alignment=pow(max(dot(normalize(ray.xz),normalize(sunDir.xz)),0.),55.);
                float glitter=pow(shine,gloss)*alignment*(.25+.75*pow(1.-facing,1.7));
                col+=vec3(1.55,.81,.32)*glitter*(.45+.48*roll+.12*eddy);
                float foam=0.;
                if(depth<18.) {
                    float wave=swell(p,depth,surfCycle(time));
                    float phase=fract(wave);
                    float chopAlong=noise2(vec2(p.y*.27,floor(wave)*1.71));
                    float streaks=noise2(vec2(p.y*.83,floor(wave)+depth*.097));
                    float broken=smoothstep(.28,.72,chopAlong*.70+streaks*.30);
                    float spread=smoothstep(.18,.62,phase);
                    float crestWidth=.043+.054*broken;
                    float crest=1.-smoothstep(crestWidth,crestWidth+.048,abs(phase-.35));
                    vec2 froth=p*vec2(1.,.88)+vec2(spread*.9,roll*.17);
                    float flecks=foamFlecks(froth);
                    float patches=smoothstep(.30,.72,noise2(p*vec2(.94,1.13)));
                    float trailing=smoothstep(.32,.45,phase)*(1.-smoothstep(.52,.92,phase));
                    float fade=1.-smoothstep(9.,18.,depth);
                    foam=(crest*broken*(.14+.35*patches+.16*flecks)+trailing*broken*flecks*.23)*fade;
                    if(depth<6.){
                        for(int i=0;i<${SHORE_STONES.length};i++){
                            vec2 rock=p-shoreRocks[i].xy;
                            float r=shoreRocks[i].z;
                            if(dot(rock,rock)<r*r*12.){
                                float wrap=length(rock*vec2(.83,1.12))/r;
                                float wake=(1.-smoothstep(1.0,2.45,wrap))*smoothstep(-.22,.62,rock.x/r);
                                float shade=1.-smoothstep(.65,1.44,length(rock/r+sunDir.xz*.38));
                                col=mix(col,col*vec3(.53,.67,.72),shade*.66);
                                foam=max(foam,wake*flecks*(crest*.31+trailing*.12));
                            }
                        }
                    }
                }
                float foamLight=.70+.30*clamp(dot(normal,sunDir)*2.1,0.,1.);
                col=mix(col,mix(vec3(.34,.42,.46),vec3(.80,.80,.69),foamLight),foam*.77);
                float fog=1.-exp(-distanceToEye*.00089);
                vec3 horizon=coastAir(normalize(vec3(ray.x,.003,ray.z)),sunDir);
                col=mix(col,mix(coastHaze(ray,sunDir),horizon,smoothstep(230.,1000.,distanceToEye)),fog*.99);
                gl_FragColor=vec4(col,1.);
            }
        `,
    });
    const sea=new THREE.Mesh(mesh,material);
    sea.frustumCulled=false;
    return sea;
}

function grassGeometry() {
    const positions=[], bladeData=[], index=[], rand=randomFrom(349);
    // Curved ribbons have a raised central rib and taper to individual tips.
    for(let blade=0;blade<6;blade++){
        const start=positions.length/3, yaw=rand()*Math.PI*2, c=Math.cos(yaw), s=Math.sin(yaw);
        const h=lerp(.19,.53,rand()), w=lerp(.010,.026,rand()), bend=lerp(.06,.24,rand());
        const x=rand()*.31-.155, z=rand()*.31-.155, shade=rand();
        const yLevels=[0,.35,.70,1];
        yLevels.forEach((y,j)=>{
            for(let side=-1;side<=1;side++){
                const across=side*w*(j===3?.025:1.-y*.63);
                const forward=bend*y*y+(side===0?.008:0);
                positions.push(x+c*forward-s*across,h*y,z+s*forward+c*across);
                bladeData.push(y,c,shade);
            }
            if(j===3)return;
            for(let edge=0;edge<2;edge++){
                const i=start+j*3+edge;
                index.push(i,i+3,i+1,i+1,i+3,i+4);
            }
        });
    }
    const mesh=new THREE.BufferGeometry();
    mesh.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
    mesh.setAttribute('blade',new THREE.Float32BufferAttribute(bladeData,3));
    mesh.setIndex(index);
    return mesh;
}

function makeGrass(site,weather,height,noise) {
    const material = new THREE.ShaderMaterial({
        side:THREE.DoubleSide,
        uniforms:{time:weather.time,windTravel:weather.travel,sunDir:{value:site.sun}},
        vertexShader:`
            attribute vec3 blade;
            uniform float time,windTravel;
            varying vec3 color, world;
            varying float leaf, translucence;
            void main(){
                vec3 origin=instanceMatrix[3].xyz;
                float air=windTravel+origin.x+origin.z*.41;
                float pulse=pow(.5+.5*sin(air*.39+.6*sin(origin.z*.18)),2.);
                float breeze=.19+.59*pulse+.22*sin(time*2.1+origin.x*.63+blade.z*2.);
                vec4 p=modelMatrix*instanceMatrix*vec4(position,1.);
                // A gust leans whole patches inland, with a little flutter at the tips.
                p.xz+=vec2(-.17,-.039)*breeze*blade.x*blade.x*length(instanceMatrix[0].xz);
                world=p.xyz;
                color=instanceColor*(.64+.56*blade.z);
                leaf=blade.x;
                translucence=.58+.42*blade.y;
                gl_Position=projectionMatrix*viewMatrix*p;
            }
        `,
        fragmentShader:`
            uniform vec3 sunDir;
            varying vec3 color,world;
            varying float leaf,translucence;
            void main(){
                vec3 eye=cameraPosition-world;
                float distanceToEye=length(eye);
                float back=pow(max(dot(-eye/distanceToEye,sunDir),0.),3.);
                vec3 shade=color*mix(vec3(.32,.48,.60),vec3(1.32,1.17,.65),smoothstep(.04,.94,leaf));
                shade+=vec3(.25,.142,.031)*back*translucence*leaf;
                gl_FragColor=vec4(mix(shade,vec3(.37,.45,.51),1.-exp(-distanceToEye*.001)),1.);
            }
        `,
    });
    const grass=new THREE.InstancedMesh(grassGeometry(),material,GRASS_TUFTS);
    const rand=randomFrom(705), holder=new THREE.Object3D(), paint=new THREE.Color();
    const fresh=new THREE.Color(0x627a38), dry=new THREE.Color(0xbeb073), dark=new THREE.Color(0x44572c);
    let count=0;
    for(let i=0;i<GRASS_TUFTS*4&&count<GRASS_TUFTS;i++){
        const yaw=rand()*Math.PI*2, distance=.48+rand()**1.95*61;
        const x=Math.cos(yaw)*distance, z=Math.sin(yaw)*distance;
        const patch=noise(x*.39+9,z*.48), meadow=noise(x*.116,z*.126+8);
        const grassEdge=lerp(6.4,12.5,meadow)+(noise(x*.24+11,z*.18)-.5)*6.9;
        if(shore(z)-x<grassEdge||patch<.24||rand()<smoothstep(distance,17,60)*.67)continue;
        const scale=lerp(.34,.94,rand())*(1.-smoothstep(distance,37,61)*.69);
        holder.position.set(x,height(x,z)-.022,z);
        holder.rotation.set(0,rand()*Math.PI*2,0);
        holder.scale.set(scale,scale*lerp(.65,1.26,rand()),scale);
        holder.updateMatrix();
        paint.copy(dark).lerp(fresh,patch).lerp(dry,smoothstep(meadow, .44,.74)*rand()*.87);
        grass.setMatrixAt(count,holder.matrix);
        grass.setColorAt(count++,paint);
    }
    grass.count=count;
    return grass;
}

function addSurfSpray(group, weather, seaY) {
    const count=16, geo=new THREE.PlaneGeometry(2,2);
    const material=new THREE.ShaderMaterial({
        uniforms:{time:weather.time, windTravel:weather.travel},
        transparent:true,depthWrite:false,side:THREE.DoubleSide,forceSinglePass:true,
        vertexShader:`
            uniform float time,windTravel;
            varying vec2 vUv;
            varying vec2 waveAt;
            varying float vSeed;
            void main(){
                vec3 origin=instanceMatrix[3].xyz;
                vUv=uv;
                vSeed=-origin.z*.31;
                waveAt=origin.xz;
                vec4 p=instanceMatrix*vec4(position,1.);
                float lean=.77+.42*sin(windTravel*.22+vSeed);
                p.x-=uv.y*lean;
                p.z-=uv.y*.48;
                gl_Position=projectionMatrix*viewMatrix*p;
            }
        `,
        fragmentShader:`
            uniform float time;
            varying vec2 vUv,waveAt;
            varying float vSeed;
            ${NOISE}${SURF}
            void main(){
                float phase=fract(swell(waveAt,0.,surfCycle(time)));
                float lift=smoothstep(.21,.44,phase)*(1.-smoothstep(.58,.95,phase));
                vec2 p=vec2(vUv.x*2.-1.,vUv.y);
                vec2 q=vec2(p.x*3.+vSeed,p.y*4.-phase*3.);
                float cloud=hills(q+vec2(time*.28,-time*.16));
                float puff=(1.-smoothstep(.2,1.,length(vec2(p.x,p.y*1.36))))*smoothstep(0.,.16,p.y);
                gl_FragColor=vec4(.65,.69,.66,puff*smoothstep(.25,.75,cloud)*lift*.52);
            }
        `,
    });
    const spray=new THREE.InstancedMesh(geo,material,count), pose=new THREE.Object3D(), rand=randomFrom(527);
    for(let i=0;i<count;i++){
        const z=-11-i*4.1+rand()*2.8;
        const x=shore(z)-1.25/.36+.72+rand()*1.1;
        const tall=.42+rand()*1.0;
        pose.position.set(x,seaY+tall*.39,z);
        pose.rotation.set(0,-.78+rand()*.52,0);
        pose.scale.set(1.8+rand()*3.3,tall*.62,1);
        pose.updateMatrix();
        spray.setMatrixAt(i,pose.matrix);
    }
    spray.renderOrder=2;
    group.add(spray);
}

function addSeabirds(group, weather) {
    // Wing outline runs from the shoulder to the swept tip and back along the trailing edge.
    const wing=[[.04,.15],[.28,.22],[.57,.09],[.98,-.26],[.73,-.19],[.45,-.07],[.20,-.10],[.04,-.20]];
    const positions=[], index=[];
    for(const side of [-1,1]){
        const start=positions.length/3;
        for(const [x,z] of wing)positions.push(side*x,-x*x*.025,-z);
        for(let i=1;i<wing.length-1;i++)index.push(start,start+i,start+i+1);
    }
    const body=positions.length/3;
    positions.push(0,0,-.30,-.085,0,-.04,-.067,0,.30,0,0,.24,.067,0,.30,.085,0,-.04);
    index.push(body,body+1,body+3,body+1,body+2,body+3,body,body+3,body+5,body+3,body+4,body+5);
    const geo=new THREE.BufferGeometry();
    geo.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
    geo.setIndex(index);
    const material=new THREE.ShaderMaterial({
        uniforms:{time:weather.time},side:THREE.DoubleSide,
        vertexShader:`
            uniform float time;
            attribute float offset;
            void main(){
                float t=time+offset;
                float stroke=smoothstep(.69,.74,fract(t*.169))*(1.-smoothstep(.93,.99,fract(t*.169)));
                vec3 p=position;
                float swing=.14+stroke*.77*sin(t*16.);
                p.y+=pow(abs(p.x),1.26)*swing;
                p.x*=cos(swing*.72);
                gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(p,1.);
            }
        `,
        fragmentShader:`void main(){gl_FragColor=vec4(.045,.043,.049,1.);}`,
    });
    const phases=[.0,1.28,2.05], pose=new THREE.Object3D();
    geo.setAttribute('offset',new THREE.InstancedBufferAttribute(new Float32Array(phases),1));
    const birds=new THREE.InstancedMesh(geo,material,phases.length);
    birds.frustumCulled=false;
    birds.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    group.add(birds);
    return () => {
        phases.forEach((phase,i)=>{
            const n=weather.time.value*.21+phase;
            const dx=17*Math.cos(n), dz=19*Math.sin(n);
            pose.position.set(19+17*Math.sin(n),4.9+i*.9+.69*Math.sin(n*2),-57-19*Math.cos(n)-i*8);
            pose.rotation.set(.065*Math.cos(n*2),Math.atan2(-dx,-dz),-.29-.12*Math.sin(n),'YXZ');
            pose.scale.setScalar(.91-i*.11);
            pose.updateMatrix();
            birds.setMatrixAt(i,pose.matrix);
        });
        birds.instanceMatrix.needsUpdate=true;
    };
}

function buildCoast({ group, site, weather }) {
    const { time }=weather, noise=terrainNoise;
    const base=coastHeight(0,0,noise), terrain=(x,z)=>coastHeight(x,z,noise)-base;
    const sand=new THREE.Color(0xdfcfb4);
    const ground=coastalMaterial(site,time,-base,false);
    const stone=coastalMaterial(site,time,-base,true);
    const landscape=landscapeMesh(terrain,(paint,x,z)=>paint.copy(sand).multiplyScalar(.77+noise(x*.20,z*.19)*.30),ground,214);
    landscape.receiveShadow=true;
    landscape.castShadow=true;
    group.add(landscape);
    const height=landscape.userData.heightAt, shadows=[];
    const rockSites=SHORE_STONES.map(([z,offset,r])=>new THREE.Vector3(shore(z)-1.25/.36+offset,z,r));
    const pose=new THREE.Object3D();
    const palette=[0x74766f,0x807567,0x7d7e78,0x726e60,0x747f80];
    rockSites.forEach((rock,i)=>{
        const x=rock.x, z=rock.y, r=rock.z;
        const mesh=new THREE.InstancedMesh(roundedStone(39+i*11,true),stone,1);
        pose.position.set(x,Math.max(height(x,z),-base-.26)+r*.12,z);
        pose.scale.set(r,r*(.65+i%2*.13),r*(.72+i%3*.12));
        pose.rotation.set(.20-i*.08,i*1.74,.14-i*.06);
        pose.updateMatrix();
        mesh.setMatrixAt(0,pose.matrix);
        mesh.setColorAt(0,new THREE.Color(palette[i]));
        mesh.castShadow=mesh.receiveShadow=true;
        group.add(mesh);
        shadows.push([x,z,r*1.38,r*1.48,-pose.rotation.y]);
    });
    addPebbles(group,height,stone,{seed:318,palette:[0xb4a88a,0x505763],count:620,radius:26,fine:true,sizeRange:[.018,.28],
        accept:(x,z)=>shore(z)-x>3.3,footprints:shadows});
    addContactShadows(group,height,shadows,.48);
    group.add(makeSea(site,time,-base,rockSites),makeGrass(site,weather,height,noise));
    addSurfSpray(group,weather,-base);
    weather.move=addSeabirds(group,weather);

    const sun=new THREE.DirectionalLight(0xffbd75,3.12);
    sun.target.position.set(0,-1,-18);
    sun.position.copy(sun.target.position).addScaledVector(site.sun,100);
    sun.castShadow=true;
    const shadow=sun.shadow;
    shadow.mapSize.set(SHADOW_SIZE,SHADOW_SIZE);
    Object.assign(shadow.camera,{left:-52,right:52,top:28,bottom:-30,near:3,far:220});
    shadow.camera.updateProjectionMatrix();
    shadow.bias=-.00018;
    shadow.normalBias=.075;
    shadow.autoUpdate=false;
    shadow.needsUpdate=true;
    group.add(sun,sun.target,new THREE.HemisphereLight(0xaacaff,0x626b68,1.05));
}

export default {
    kind: 4, caption: 'On Earth', detail: 'Liquid oceans cover about 71% of Earth’s surface.', tint: 0x94bde4,
    readings: ['15 °C on average', '100% of your Earth weight', 'About 78% nitrogen and 21% oxygen', '24 h'],
    sunNote: 'Light reaches Earth in about 8 minutes', sun: direction(.67,rad(8.4)), sunSize: rad(.368), pitch: -.105, height: 2.05, way: { from: 170, glide: 1.1, air: { lit: [1.35, 1.28, 1.18], deep: [.34, .44, .58], blaze: [3.4, 1.35, .42] } }, fov: 53,
    build(world) {
        const sky = buildSky(world, SKY); buildCoast(world);
        renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
        world.landmarks.push({ name: 'The Moon', note: 'Earth’s only natural satellite', position: addMoon(world, -.24, .281, .257, 87, 0xe8edf6).position });
        return { sky };
    },
};
