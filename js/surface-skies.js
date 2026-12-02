// The new landing skies use the same camera-centred dome and noise as the original three.
export const VENUS_SKY = `
vec3 worldSky(vec3 ray, float angle) {
    float h=max(ray.y,0.);
    vec2 p=ray.xz/(.44+h);
    float sheet=hills(p*vec2(3.2,6.2)+vec2(time*.007,4.));
    float film=noise2(p*vec2(8.,19.)+vec2(time*.005,2.));
    vec3 col=mix(vec3(.38,.233,.105),vec3(.18,.095,.041),smoothstep(.02,.84,h));
    col*=.83+sheet*.29+film*.08;
    // The overcast scatters the sunlight into a broad patch instead of a disc.
    return col+vec3(.19,.124,.057)*exp(-angle*angle*6.5);
}
`;

export const GIANT_SKY = `
vec3 worldSky(vec3 ray, float angle) {
    float h=max(ray.y,0.);
#if WORLD == 5
    vec3 horizon=vec3(.62,.41,.26), zenith=vec3(.015,.028,.062);
#else
    vec3 horizon=vec3(.17,.38,.74), zenith=vec3(.009,.033,.15);
#endif
    vec3 col=mix(horizon,zenith,1.-exp(-h*7.5));
    col+=vec3(.13,.095,.066)*exp(-angle*4.-h*4.);

#if WORLD == 5
    float along=dot(ray,ringNormal);
    vec3 ring=ringObserver-ray*dot(ringObserver,ringNormal)/min(along,-.00001);
    float ringRadius=length(ring);
    float mask=smoothstep(-.018,.064,ray.y)*step(along,-.00001);
    float mainRing=smoothstep(1.72,1.744,ringRadius)*(1.-smoothstep(1.79,1.802,ringRadius));
    col+=vec3(.038,.026,.016)*mainRing*mask;
#endif

    if(ray.y<-.022) {
        float down=max(-ray.y,.024);
        float distanceToCloud=(cloudDepth+cameraPosition.y)/down;
        vec2 point=cameraPosition.xz+ray.xz*distanceToCloud;
    #if WORLD == 5
        // East-west jets bend around the oval storm without pulling the camera along.
        vec2 storm=(point-stormCenter.xz)/vec2(340.,460.);
        float r=length(storm);
        vec2 q=point*vec2(.00175,.0048);
        float curl=hills(q*vec2(.42,.77)+vec2(time*.007,5.));
        float bands=.5+.5*sin(point.y*.010+curl*5.6);
        float wisp=hills(q+vec2(time*.008,0.));
        vec3 belt=mix(vec3(.31,.128,.066),vec3(.92,.72,.51),smoothstep(.08,.87,bands+wisp*.28));
        belt*=.64+.64*wisp;
        float edgeOfBelt=1.-smoothstep(.09,.32,abs(bands-.53));
        float tongue=.5+.5*sin(q.x*6.1+q.y*1.24+curl*6.3);
        float festoon=smoothstep(.38,.81,tongue)*edgeOfBelt*wisp;
        belt=mix(belt,vec3(.24,.21,.23),festoon*.47);
        vec2 oval=(point-whiteOval.xz-vec2(time*.22,0.))/vec2(126.,171.);
        vec2 further=(point-vec2(671.,-1185.)+vec2(time*.16,0.))/vec2(112.,140.);
        float ovalShape=min(length(oval),length(further));
        float whiteStorm=1.-smoothstep(.69,1.16,ovalShape+(wisp-.5)*.42);
        float skirt=smoothstep(.74,1.1,ovalShape)*(1.-smoothstep(1.11,1.52,ovalShape));
        belt=mix(belt,vec3(.45,.35,.31),skirt*.35);
        belt=mix(belt,vec3(1.07,.94,.80)*(.87+.22*wisp),whiteStorm*.86);
        if(r<1.45) {
            float spin=atan(storm.y,storm.x);
            float fold=.5+.5*sin(r*23.+sin(spin*3.-r*7.)*2.4+cos(spin-r*5.)*1.7+wisp*7.);
            float rim=smoothstep(.74,.95,r)*(1.-smoothstep(.99,1.23,r));
            vec3 red=mix(vec3(.36,.077,.039),vec3(.97,.31,.125),.31+fold*.54);
            red=mix(red,vec3(1.04,.69,.44),rim*.68);
            belt=mix(belt,red,1.-smoothstep(.92,1.35,r+(wisp-.5)*.21));
        }
        float highDistance=(cloudDepth*.39+cameraPosition.y)/down;
        vec2 high=(cameraPosition.xz+ray.xz*highDistance)*vec2(.0043,.0091)+vec2(time*.008,8.);
        float highCloud=hills(high+vec2(noise2(high*.42)*1.3,0.));
        float flank=noise2(high+normalize(sunDir.xz)*.24);
        float edge=smoothstep(.46,.63,highCloud)*smoothstep(.075,.20,-ray.y);
        float billow=clamp(.43+(highCloud-flank)*1.73,0.,1.);
        vec3 crest=mix(vec3(.41,.30,.25),vec3(1.14,1.01,.83),billow);
        belt=mix(belt,crest,edge*.84*smoothstep(.83,1.2,min(r,ovalShape)));
        vec3 deck=mix(belt,horizon,1.-exp(-distanceToCloud*.00017));
    #else
        vec2 q=point*vec2(.0024,.004)+vec2(time*.007,7.);
        float field=hills(q);
        vec3 deck=mix(vec3(.045,.152,.51),vec3(.19,.43,.78),field);
        vec2 vortex=(point-stormCenter.xz)/vec2(199.,273.);
        float radius=length(vortex);
        if(radius<2.25){
            float swirl=hills(vortex*4.5+vec2(time*.005,4.));
            float rolled=radius+(swirl-.5)*.22+vortex.y*.09;
            float core=1.-smoothstep(.71,1.24,rolled);
            float rim=smoothstep(.78,1.14,rolled)*(1.-smoothstep(1.22,1.60,rolled));
            vec3 dark=mix(vec3(.011,.028,.153),vec3(.051,.103,.304),swirl);
            deck=mix(deck,dark,core*.89);
            deck=mix(deck,vec3(.21,.42,.74),rim*.19);
            vec2 companions=vortex+vec2(.13,-.78);
            float train=length(companions*vec2(.87,2.45));
            float tuft=1.-smoothstep(.25,1.14,train+(swirl-.5)*.95);
            float streak=1.-smoothstep(.15,.65,length((vortex-vec2(-.86,-.42))*vec2(1.22,2.55)));
            deck=mix(deck,vec3(.81,.92,1.09),min(1.,tuft*.81+streak*.51));
        }
        float nearDistance=(cameraPosition.y+cloudDepth*.38)/down;
        vec2 high=(cameraPosition.xz+ray.xz*nearDistance)*vec2(.004,.013)+vec2(time*.008,2.);
        float curl=noise2(high*.37);
        float cirrus=hills(high+vec2(curl*1.5,curl*.77));
        float filaments=smoothstep(.51,.72,cirrus);
        deck=mix(deck,vec3(.79,.91,1.14),filaments*.88*mix(.20,1.,smoothstep(.76,1.48,radius)));
        deck=mix(deck,horizon,1.-exp(-distanceToCloud*.00019));
    #endif
        col=mix(col,deck,smoothstep(.022,.12,-ray.y));
    }

#if WORLD == 7
    // Thin high-altitude filaments also catch the light above the horizon.
    if(h>.054) {
        vec2 w=ray.xz/(h+.18)*vec2(2.8,8.5)+vec2(time*.005,3.);
        float streak=smoothstep(.53,.75,hills(w));
        col=mix(col,vec3(.60,.75,.97),streak*.54*smoothstep(.054,.22,h));
    }
#endif
    return col;
}
`;


export const URANUS_SKY = `
float convectiveCloud(vec2 p) {
    if(dot(p,p)>3.)return 0.;
    float scallop=hills(p*2.5+9.);
    return (1.-smoothstep(.48,1.27,length(p)+(scallop-.5)*.88))*(.59+.41*scallop);
}

vec3 worldSky(vec3 ray, float angle) {
    float h=max(ray.y,0.);
    vec3 cyan=vec3(.27,.62,.67), space=vec3(.0032,.009,.026);
    float column=exp(-h*10.8);
    vec3 col=mix(space,cyan,column);
    float sunHaze=exp(-angle*angle*16.);
    col+=vec3(.24,.245,.18)*sunHaze*(.22+.78*column);

    if(h>.22) {
        vec2 st=vec2(atan(ray.z,ray.x)*.1591549+.5,asin(ray.y)*.3183099+.5);
        vec2 grid=st*vec2(208.,104.), cell=floor(grid);
        float seed=hash21(cell);
        vec2 centre=.22+.56*vec2(hash21(cell+11.),hash21(cell+32.));
        vec2 dotToStar=fract(grid)-centre;
        float star=step(.981,seed)*exp(-dot(dotToStar,dotToStar)*345.)*(.32+.68*hash21(cell+7.));
        col+=(vec3(.48,.64,.84)*star+texture2D(stars,st).rgb*.026)*smoothstep(.22,.58,h);
    }

    float along=dot(ray,ringNormal);
    vec3 ring=ringObserver-ray*dot(ringObserver,ringNormal)/min(along,-.00001);
    float r=length(ring), aa=clamp(fwidth(r),.001,.008);
    float epsilon=1.-smoothstep(.0055,.0055+aa,abs(r-2.));
    float delta=1.-smoothstep(.0015,.0015+aa,abs(r-1.91));
    float gamma=1.-smoothstep(.0012,.0012+aa,abs(r-1.81));
    float mask=smoothstep(-.018,.077,ray.y)*step(along,-.00001);
    float glint=exp(-angle*angle*9.);
    vec3 dust=mix(vec3(.017,.042,.058),vec3(.16,.21,.22),glint*.70);
    col=mix(col,dust,mask*(epsilon*.72+delta*.34+gamma*.23));
    col+=vec3(.11,.12,.105)*glint*mask*(epsilon*.72+delta*.15+gamma*.10);

    if(ray.y<-.018) {
        float down=max(-ray.y,.023);
        float t=(cloudDepth+cameraPosition.y)/down;
        vec2 point=cameraPosition.xz+ray.xz*t;
        vec2 q=point*vec2(.0017,.0037)+vec2(time*.0045,8.);
        float folds=hills(q);
        float band=.5+.5*sin(q.y*1.29+folds*1.8);
        vec3 deck=mix(vec3(.16,.39,.46),vec3(.38,.68,.69),.21+.42*folds+.19*band);

        float highT=(cloudDepth*.49+cameraPosition.y)/down;
        vec2 high=cameraPosition.xz+ray.xz*highT;
        vec2 veil=high*vec2(.0028,.0052)+vec2(time*.0035,4.);
        float billow=hills(veil);
        float shoulder=noise2(veil+vec2(.23,-.11));
        float layer=smoothstep(.35,.75,billow);
        vec3 lit=mix(vec3(.18,.40,.46),vec3(.56,.76,.75),clamp(.34+billow*.71+(billow-shoulder)*.44,0.,1.));
        deck=mix(deck,lit,.70*layer);
        vec2 drift=vec2(time*.44,0.);
        vec2 patchA=(high-vec2(216.,-640.)-drift)/vec2(75.,105.);
        vec2 patchB=(high-vec2(-238.,-950.)-drift*.7)/vec2(67.,115.);
        float cloud=min(1.,convectiveCloud(patchA)+.82*convectiveCloud(patchB));
        deck=mix(deck,vec3(.88,.98,1.01),cloud*.91);
        deck=mix(deck,cyan,1.-exp(-t*.00020));
        float toward=max(0.,dot(normalize(ray.xz),normalize(sunDir.xz)));
        deck+=vec3(.17,.164,.117)*pow(toward,16.)*exp(-down*7.1);
        col=mix(col,deck,smoothstep(.018,.081,-ray.y));
    }
    return col;
}
`;
