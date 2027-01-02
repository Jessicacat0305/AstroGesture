// way.js — the way down to a place, and up again, in one shot. From beside its world you fall until the horizon lies flat, burn through the top of its air, and come out of the clouds above the
// place itself. The world and the place are two scenes: one takes over from the other in the thick of the cloud, where the cloud is all there is to see. Without air, one melts into the other.
// A place says how in `way`: from (how high you come out, in metres), glide (how far you go on for each metre down), and air: { lit, deep (the cloud in the Sun and in the shade), blaze (the glow of the air you hit) }
import * as THREE from 'three';
import { camera, grade, holdPass, renderer } from '../scene.js';
import { clamp, mix } from '../helpers.js';
import { brush, dab, mixPaint, picture } from './bake.js';
import { direction, lumps, NOISE, smooth } from './detail.js';

export const CHANGE = .5, SECONDS = { down: 3, up: 1.9 };   // CHANGE: how far along one scene takes over from the other
const LOW = .05, SWING = .55, WIDE = 60;     // LOW: how high you are at that moment, in radii of the world. SWING: how far round it you go on the way there. WIDE: how wide the lens is then, in degrees
const NOSE = .93;                            // you look a little higher than where you are going
const SMALL = 3;                             // the cloud is drawn in a picture this many times smaller

// --- Where you are ---
// What both halves leave behind for the cloud. high: in heights of the CHANGE. along: how far you have yet to go over the ground, below 0. axes: to the right, up, and back. to: which way you are going
const now = { high: 9, along: 0, axes: new THREE.Matrix3(), to: new THREE.Vector3(), eye: camera };
const out = new THREE.Vector3(), on = new THREE.Vector3(), up = new THREE.Vector3(), ahead = new THREE.Vector3(), side = new THREE.Vector3(), turned = new THREE.Matrix4(), goal = new THREE.Quaternion();
const steep = (glide, more = 1) => Math.atan2(1, glide * more);

// Falls towards the world: straight down at first, then along its curve, the way the top of your view points. p: how far along the whole way
export function fall({ position, size }, { way: { glide } }, p) {
    const u = p / CHANGE, e = u ** 1.4, left = h => SWING * (1 - Math.exp(-glide * (h - LOW) / SWING));
    out.subVectors(camera.position, position); const far = out.length() / size - 1; out.normalize();
    on.set(0, 1, 0).applyQuaternion(camera.quaternion); on.addScaledVector(out, -on.dot(out)).normalize();
    const high = far ** (1 - e) * LOW ** e, turn = left(far) - left(high), down = steep(glide, Math.exp(-glide * (high - LOW) / SWING) * (1 + high));
    up.copy(out).multiplyScalar(Math.cos(turn)).addScaledVector(on, Math.sin(turn)); ahead.copy(on).multiplyScalar(Math.cos(turn)).addScaledVector(out, -Math.sin(turn)); side.crossVectors(ahead, up);
    now.to.copy(ahead).multiplyScalar(Math.cos(down)).addScaledVector(up, -Math.sin(down));
    // A camera looks back along its z
    const nose = down * NOSE, c = Math.cos(nose), s = Math.sin(nose); turned.set(side.x, ahead.x * s + up.x * c, up.x * s - ahead.x * c, 0, side.y, ahead.y * s + up.y * c, up.y * s - ahead.y * c, 0, side.z, ahead.z * s + up.z * c, up.z * s - ahead.z * c, 0, 0, 0, 0, 1);
    camera.quaternion.slerp(goal.setFromRotationMatrix(turned), smooth(0, .6, u)); camera.position.copy(position).addScaledVector(up, size * (1 + high));
    camera.fov = mix(camera.fov, WIDE, smooth(0, 1, u)); camera.near = Math.min(camera.near, size * high * .05); camera.updateProjectionMatrix(); camera.updateMatrixWorld();
    now.high = high / LOW; now.along = -left(high) / LOW - glide; now.axes.set(side.x, up.x, -ahead.x, side.y, up.y, -ahead.y, side.z, up.z, -ahead.z); now.eye = camera;
}

// Comes down over the place, backwards from where you will stand and the way you will look. Each second takes off the same share of the height, until the ground is there. height(x, z): how high that is
export function glide(eye, site, p, yaw, pitch, height) {
    const { from, glide } = site.way, v = (p - CHANGE) / (1 - CHANGE), tall = site.way.eye ?? site.height, high = tall * (from / tall) ** ((1 - v) ** 1.3) - tall, back = high * glide * from / (from - tall), down = steep(glide);
    const x = -Math.sin(yaw) * back, z = Math.cos(yaw) * back; eye.position.set(x, site.height + high, z);
    if (height && back > .5) eye.position.y = Math.max(eye.position.y, height(x, z) + tall * .8);
    eye.fov = mix(WIDE, site.fov, smooth(0, .9, v)); eye.near = clamp(high * .02, site.near ?? .12, 12); eye.far = (site.far ?? 22000) + high * 16;
    direction(yaw, -down, now.to); now.high = (high + tall) / from; now.along = -back / from; now.axes.set(Math.cos(yaw), 0, -Math.sin(yaw), 0, 1, 0, Math.sin(yaw), 0, Math.cos(yaw)); now.eye = eye;
    return mix(-down * NOSE, pitch, smooth(.15, 1, v));
}

// --- The cloud ---
// A layer of it, from BOTTOM to TOP heights of the CHANGE, which bends with the world under it. where: how high you are, how far along, how much it bends, how much of it there is
const VEIL = `precision highp sampler3D; ${NOISE}
uniform sampler3D lumps; uniform mat3 look; uniform vec3 sun, lit, deep, to; uniform vec2 lens, size; uniform vec4 where, palm; uniform float inside, clock, reach;
const float BOTTOM=.42, TOP=2.4;
// t: how far off. What is small is lost with distance, or it would only be noise
float thick(vec3 p,float t){ float y=(p.y-BOTTOM)/(TOP-BOTTOM); if(y<=0.||y>=1.) return 0.; vec3 q=vec3(p.x,p.y*1.25,p.z);
  float n=texture(lumps,q*.083+.3).r*.58+mix(.5,texture(lumps,q*.24+vec3(0.,clock*.03,.5)).r,smoothstep(13.,4.,t))*.30+mix(.5,texture(lumps,q*.77).r,smoothstep(5.,1.5,t))*.12, shape=smoothstep(0.,.22,y)*(1.-smoothstep(.30,1.,y));
  return smoothstep(.455-.004*t,.66+.008*t,n+.20*(shape-.62)); }
void main(){ vec3 ray=normalize(look*vec3((gl_FragCoord.xy/size*2.-1.)*lens,-1.)); float h=where.x, dy=ray.y, q=(1.-dy*dy)*where.z*.5, t0=0., t1=-1.;
  if(h>TOP){ float d=dy*dy-4.*q*(h-TOP), e=dy*dy-4.*q*(h-BOTTOM); if(dy<0.&&d>0.){ d=sqrt(d); t0=2.*(h-TOP)/(d-dy); t1=e>0.?2.*(h-BOTTOM)/(sqrt(e)-dy):(d-dy)/(2.*q); } }
  else if(h>BOTTOM){ float e=dy*dy-4.*q*(h-BOTTOM), f=sqrt(dy*dy+4.*q*(TOP-h)); t1=dy>=0.?2.*(TOP-h)/max(dy+f,.01):e>0.?2.*(h-BOTTOM)/(sqrt(e)-dy):(f-dy)/max(2.*q,1e-5); }
  else { float d=dy+sqrt(dy*dy+4.*q*(BOTTOM-h)), e=dy+sqrt(dy*dy+4.*q*(TOP-h)); if(d>.01){ t0=2.*(BOTTOM-h)/d; t1=2.*(TOP-h)/e; } }
  t1=min(t1,t0+8.); vec3 sum=vec3(0.); float j_=fract(52.98*fract(dot(gl_FragCoord.xy+floor(clock*60.)*5.59,vec2(.06711,.00584)))), clear=1., c=max(dot(ray,sun),0.), glow=.62+.34*c+1.5*pow(c,12.);
  if(t1>t0){ float was=t0; vec3 eye=vec3(0.,h,-where.y);
    for(int i=0;i<30;i++){ float t=t0+(t1-t0)*pow((float(i)+j_)/30.,1.4), d=0.; vec3 p=eye+ray*t; p.y=h+dy*t+q*t*t; d=thick(p,t)*(1.-smoothstep(reach*.55,reach,t)); if(d>.004){
        float shade=thick(p+sun*.16,t)*.8+thick(p+sun*.45,t), y=clamp((p.y-BOTTOM)/(TOP-BOTTOM),0.,1.), k=1.-exp(-d*(t-was)*3.4);
        sum+=clear*k*(lit*glow*exp(-1.9*shade)*(.45+.75*y)+deep*(.55+.6*y)); clear*=1.-k; if(clear<.02) break; } was=t; } }
  float solid=1.-clear; if(h<BOTTOM){ float air_=exp(-t0*t0*.05); solid*=air_; sum*=air_; }   // from below it is lost in the haze before it gets to the horizon
  if(inside>0.){ float near=0.; for(int i=0;i<4;i++){ vec3 p=vec3(0.,h,-where.y)+to*(float(i)+j_)*.055; near+=texture(lumps,(p+ray*.55)*.31).r*.16+texture(lumps,(p+ray*1.3)*.19+.5).r*.09; }   // what is right before your eyes goes by too fast to be sharp
    vec3 all=solid>.02?sum/solid:deep; all=mix(mix(lit,deep,.55)*.85,all,smoothstep(.02,.35,solid))*(.42+1.15*smoothstep(.36,.64,near)); sum=mix(sum,all,inside); solid=mix(solid,1.,inside); }
  vec2 d=(gl_FragCoord.xy/size-palm.xy)*vec2(size.x/size.y,1.); sum*=1.+palm.w*exp(-dot(d,d)*26.);   // your hand lights it
  gl_FragColor=vec4(sum,solid)*where.w; }`;
const small = picture(1, 1, { wrapS: THREE.ClampToEdgeWrapping }), air = brush(VEIL, { lumps: { value: null }, look: { value: new THREE.Matrix3() }, sun: { value: new THREE.Vector3(0, 1, 0) }, to: { value: new THREE.Vector3() }, lit: { value: new THREE.Vector3() }, deep: { value: new THREE.Vector3() },
    lens: { value: new THREE.Vector2(1, 1) }, size: { value: new THREE.Vector2(1, 1) }, where: { value: new THREE.Vector4(1, 0, 0, 1) }, palm: { value: new THREE.Vector4() }, inside: { value: 0 }, clock: { value: 0 }, reach: { value: 40 } });
let ready = false, steps = null, owed;
function* make() { air.uniforms.lumps.value = yield* lumps(); yield mixPaint([[air, small]]); small.setSize(16, 16); dab(small, air); grade.veil.value = small.texture; ready = true; }
// To be done before the first of them, bit by bit. It is the same for every place, so the next one goes on with it where you left the last. owed: what the graphics card is still busy with
export function* makeWay() { steps ??= make(); while (!ready) { yield owed; if (!ready) owed = steps.next().value; } }

const spin = new THREE.Matrix3(), turn = new THREE.Matrix4(), toSun = new THREE.Vector3(), target = new THREE.Vector3(), sized = new THREE.Vector2(), spot = new THREE.Vector3(); let seen = false;
// Draws what there is in the air between you and the place, and says to the last pass how it glows. hand: where your hand is on screen and how much of it there is. rising: on the way up nothing burns
export function breathe(site, world, p, dt, hand, rising) {
    const a = site.way.air, u = air.uniforms, eye = now.eye; if (!a) return;
    const hides = smooth(CHANGE - .04, CHANGE - .006, p) * (1 - smooth(CHANGE + .008, CHANGE + .04, p)), there = smooth(12, 4.4, now.high) * (1 - smooth(CHANGE + .09, CHANGE + .30, p));
    if (!ready) { grade.cover.value = smooth(CHANGE - .12, CHANGE - .01, p) * (1 - smooth(CHANGE + .01, CHANGE + .12, p)); grade.coverTint.value.setHex(site.tint); }
    else if (there > .003) {
        renderer.getDrawingBufferSize(sized).multiplyScalar(1 / SMALL).ceil(); if (small.width !== sized.x || small.height !== sized.y) small.setSize(sized.x, sized.y);
        const tall = Math.tan(eye.fov * Math.PI / 360); u.lens.value.set(tall * eye.aspect, tall); u.size.value.copy(sized); u.reach.value = mix(15, 40, smooth(7, 2.6, now.high)); u.clock.value += dt; u.inside.value = hides; u.to.value.copy(now.to).applyMatrix3(spin.copy(now.axes).transpose());
        u.look.value.copy(now.axes).transpose().multiply(spin.setFromMatrix4(turn.makeRotationFromQuaternion(eye.quaternion)));
        u.where.value.set(now.high, now.along, LOW * (1 - smooth(CHANGE - .01, CHANGE + .16, p)), there); u.lit.value.fromArray(a.lit); u.deep.value.fromArray(a.deep); u.palm.value.set(hand.x * .5 + .5, hand.y * .5 + .5, 0, hand.w * .9);
        // The Sun isn't in the same place on both sides. It goes across in the cloud, where you can't see it
        target.copy(eye !== camera || world.star ? site.sun : spot.copy(world.position).negate()).applyMatrix3(spin.copy(now.axes).transpose()).normalize(); u.sun.value.copy(seen ? toSun.lerp(target, 1 - Math.exp(-14 * dt)).normalize() : toSun.copy(target)); seen = true;
        dab(small, air); grade.veiled.value = 1;
    } else seen = false;
    spot.copy(eye.position).addScaledVector(now.to, 1000).project(eye); grade.ahead.value.set(spot.x * .5 + .5, spot.y * .5 + .5);
    if (a.blaze && !rising) grade.blaze.value.set(...a.blaze, smooth(.29, .44, p) * (1 - smooth(CHANGE - .03, CHANGE + .08, p)));
}

// Where there is no air, the last picture of the one scene melts into the other, and goes on growing as it would have
let kept = 0;
export function melt(p, back) {
    const late = back ? CHANGE - p : p - CHANGE; if (late < 0) { holdPass.enabled = late > -.09; kept = now.high; grade.hold.value = 0; grade.grown.value = 1; return; }
    spot.copy(now.eye.position).addScaledVector(now.to, 1000).project(now.eye); grade.ahead.value.set(spot.x * .5 + .5, spot.y * .5 + .5); grade.grown.value = kept / now.high; grade.hold.value = 1 - smooth(0, .10, late);
}
