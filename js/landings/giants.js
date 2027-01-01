// The cloud tops of Jupiter and Neptune: one sky, with other numbers
export const GIANT_SKY = `
uniform float cloudDepth;
uniform vec3 stormCenter,whiteOval,ringNormal,ringObserver;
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
        // A deep discharge shows through a local patch of the overlying clouds.
        if(flash>.001){
            vec2 burst=(point-vec2(-158.,-565.))*vec2(.0058,.0039);
            float glow=exp(-dot(burst,burst))*(.22+.78*highCloud);
            deck+=vec3(1.18,1.46,2.49)*flash*glow;
        }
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
