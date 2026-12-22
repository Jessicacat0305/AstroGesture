// lock.js — aiming and choosing, drawn in light: the armillary that opens round the world you point at, the threads that
// run to it from your fingertips, the star that leaves your hand when you choose it, and the mark under your finger
// where you would land.
//
// Everything here is a hairline with a true width on screen. Each also darkens what is right under it a little, so it
// reads as well over the Sun and white cloud as over black.

import * as THREE from 'three';
import { camera, grade, renderer } from './scene.js';
import { solarSystem } from './space.js';
import { state } from './state.js';
import { worlds } from './bodies.js';
import { behindSun, isFlying } from './camera.js';
import { surfaceMode } from './surface.js';
import { joints } from './hand.js';
import { pointer } from './interaction.js';
import { touching } from './worlds/kit.js';
import { onUI } from './ui.js';
import { clamp, damp, mix, reducedMotion, spring } from './helpers.js';

const RING_LEAST = 30;                                      // the smallest an armillary gets, in px from its middle
const CLEAR = 1.5, CLEAR_RINGED = 2.72, CLEAR_SUN = 1.42;   // how far out it stands, in radii of the world
const TILT = [.72, 2.35, .5], TURN = [.46, -.33, .27], AXIS = [.35, 1.5, 2.65], ROLL = [.10, -.07, .13], LAY = [1, 1.1, .91], RUN = [.13, .17, .10];   // the three rings: how far each leans at first, how fast it turns over and about which axis, how fast it rolls (all in radians), how wide it is beside the others, and how many times a second its bead goes round
const FOLDED = .6;                                          // the axis they all lie along when folded away
const FLIGHT = .2, OPEN = .55, BEND = .5;                   // seconds: the star's way to the world, the circle flying open, the light bending round it
const TIPS = [4, 8, 12, 16, 20], SAG = .13;                 // the fingertips among the hand's joints, and how far a thread hangs, as a share of its length
const REACH = .085, POLE = .2;                              // the landing mark: how wide and how tall, in radii of the world

const { smoothstep } = THREE.MathUtils, white = new THREE.Color(0xf5efe6), gold = new THREE.Color(0xffa850);
const shared = { halfway: { value: new THREE.Vector2() }, soft: { value: .5 } };   // half the picture in px, and how soft an edge is

// --- Lines ---
const V = `uniform vec2 halfway; varying float vX; varying float vLight; varying float vT; varying float vKind; varying vec2 vQ;
const float WIDE = 3.4;
// Moves a point sideways from the line it lies on, by a width in px
vec4 beside(vec4 a, vec4 b, float side){ vec2 d=(b.xy/b.w-a.xy/a.w)*halfway; float l=length(d); d=l>1e-4?d/l:vec2(1.,0.); a.xy+=vec2(-d.y,d.x)*side*WIDE/halfway*a.w; vX=side*WIDE; return a; }
vec4 onGlass(vec2 px){ return vec4(px/halfway,0.,1.); }`;
const F = `uniform float soft; varying float vX; varying float vLight; varying float vT; varying float vKind; varying vec2 vQ;
vec4 hair(vec3 c, float light, float under){ float x=abs(vX), a=1.-smoothstep(.55-soft,.55+soft,x); return vec4(c*light*a,min(light,1.)*under*exp(-x*x*.45)); }
vec4 spark(vec3 c, float light, float size){ float r=dot(vQ,vQ); return vec4((c*exp(-r*5.*size)*.42+exp(-r*20.*size)*2.6)*light*smoothstep(1.,.6,r),0.); }`;
function lines(geo, uniforms, vertex, fragment, order, depthTest = true) {
    uniforms = { ...shared, ...uniforms };
    const m = new THREE.Mesh(geo, new THREE.ShaderMaterial({ uniforms, vertexShader: V + vertex, fragmentShader: F + fragment, side: THREE.DoubleSide, transparent: true, depthWrite: false, depthTest,
        blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor }));
    m.frustumCulled = false; m.visible = false; m.renderOrder = order; solarSystem.add(m);
    return { mesh: m, u: uniforms };
}
// A shape made of strips. Each point is (how far along, which side, which strand) and (what it is, which end)
function strips() {
    const at = [], what = [], index = [];
    return {
        run(strand, n, kind = 0) { for (let i = 0; i <= n; i++) { const o = at.length / 3; at.push(i / n, -1, strand, i / n, 1, strand); what.push(kind, 0, kind, 0); if (i < n) index.push(o, o + 1, o + 2, o + 2, o + 1, o + 3); } return this; },
        quad(strand, t, kind) { const o = at.length / 3; at.push(t, -1, strand, t, 1, strand, t, -1, strand, t, 1, strand); what.push(kind, 0, kind, 0, kind, 1, kind, 1); index.push(o, o + 1, o + 2, o + 2, o + 1, o + 3); return this; },
        done() { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3)); g.setAttribute('what', new THREE.Float32BufferAttribute(what, 2)); g.setIndex(index); return g; },
    };
}

// --- The armillary: three rings, their tick marks (kind 1) and the bead that runs on each (kind 2) ---
const TICKS = 72, shape = strips();
for (let r = 0; r < 3; r++) { shape.run(r, 192); for (let i = 0; i < TICKS; i++) shape.quad(r, i / TICKS, 1); shape.quad(r, 0, 2); }
const armillary = shape.done();
const RINGS_V = `attribute vec2 what; uniform mat3 turn[3]; uniform vec3 middle, lay, bead, eye; uniform float unit, radius, close, fine; varying float vFront; varying float vRing;
vec4 on(float t, float out_){ int i=int(position.z+.5); float a=t*6.2831853; vec3 d=turn[i]*vec3(cos(a),sin(a),0.); vFront=dot(d,eye); return projectionMatrix*viewMatrix*vec4(middle+d*(radius*lay[i]+out_)*unit,1.); }
void main(){ vT=position.x; vKind=what.x; vRing=position.z; vLight=1.; vQ=vec2(0.); vX=0.;
  if(what.x<.5) gl_Position=beside(on(vT,0.),on(vT+.002,0.),position.y);
  else if(what.x<1.5){ float n=floor(vT*${TICKS}.+.5), big=step(mod(n,6.),.5), even=step(mod(n,2.),.5), tall=mix(3.,6.,big)*(1.-close);
    vLight=mix(mix(fine,smoothstep(.0,.5,fine),even),1.,big)*mix(.55,.9,big)*(1.-close); gl_Position=beside(on(vT,what.y*tall),on(vT,what.y*tall+1.),position.y); }
  else { int i=int(position.z+.5); vQ=vec2(what.y*2.-1.,position.y); gl_Position=on(bead[i],0.); gl_Position.xy+=vQ*7./halfway*gl_Position.w; } }`;
const RINGS_F = `uniform vec3 tint, pale, bead; uniform float drawn, light, close, flash, glare; varying float vFront; varying float vRing;
void main(){ int i=int(vRing+.5); float b=i==0?bead.x:i==1?bead.y:bead.z, d=fract(b-vT), front=mix(.32,1.,smoothstep(-.7,.5,vFront));   // the far side is fainter
  vec3 c=mix(pale,tint,(i==0?.35:i==1?.8:.6)*(1.-.45*close));
  if(vKind>1.5){ gl_FragColor=spark(c,light*front*(1.-close),1.); return; }
  float seen=light*vLight*smoothstep(drawn,drawn-.05,d), glow=vKind>.5?.5*front:.62*front+.75*exp(-d*11.);
  gl_FragColor=hair(c,seen*(mix(glow,.98,close)+flash)*(1.+glare*.9),.5+glare*.35); }`;
const sets = Array.from({ length: 3 }, () => {
    const u = { turn: { value: [0, 1, 2].map(() => new THREE.Matrix3()) }, middle: { value: new THREE.Vector3() }, lay: { value: new THREE.Vector3(1, 1, 1) }, bead: { value: new THREE.Vector3() }, eye: { value: new THREE.Vector3() },
        unit: { value: 1 }, radius: { value: 0 }, close: { value: 0 }, fine: { value: 0 }, tint: { value: new THREE.Color() }, pale: { value: white }, drawn: { value: 0 }, light: { value: 0 }, flash: { value: 0 }, glare: { value: 0 } };   // glare = 1 before the Sun, where it has more to shine against
    return { ...lines(armillary, u, RINGS_V, RINGS_F, 30), world: -1, open: spring(0), close: spring(0), o: 0, s: 0, drawn: 0, flash: 0, angle: [0, 0, 0], home: [0, 0, 0], flat: [0, 0, 0], roll: [0, 0, 0], pressed: false, chosen: null };
});
// How far from the middle of a world its rings stand, in px. `r` is the world's own radius
export const ringPx = (w, r) => Math.max(RING_LEAST, r * (w.star ? CLEAR_SUN : w.mesh.userData.ringTex ? CLEAR_RINGED : CLEAR));

const tintOf = (w, out) => w.star ? out.copy(gold) : out.set(w.mesh.userData.glow ?? 0xd8cfc4).lerp(white, .12);
const at = new THREE.Vector3(), q = new THREE.Quaternion(), about = new THREE.Quaternion(), turnBy = new THREE.Quaternion(), m4 = new THREE.Matrix4(), X = new THREE.Vector3(1, 0, 0), Z = new THREE.Vector3(0, 0, 1);
let lens = 1;   // px across one unit of space that is one unit away
// Where a place in space is on screen, in px from the middle of the picture. False if it is behind you
function toScreen(p, out) { at.copy(p).project(camera); out.set(at.x * innerWidth / 2, at.y * innerHeight / 2); return at.z < 1; }

function openRound(i) {
    let a = sets.find(s => s.world === i); if (a) return a;
    a = sets.find(s => s.world < 0) ?? sets.reduce((m, s) => s.o < m.o ? s : m);
    a.world = i; a.open.set(0); a.o = a.drawn = a.flash = 0; a.close.set(a.s = reducedMotion ? 1 : 0); a.chosen = null;
    for (let k = 0; k < 3; k++) { a.angle[k] = TILT[k]; a.roll[k] = k * 2.1; } tintOf(worlds[i], a.u.tint.value); a.u.glare.value = worlds[i].star ? 1 : 0;
    return a;
}
function drawRings(a, dt, aimed, away) {
    const w = worlds[a.world], u = a.u, held = aimed && pointer.pressed;
    if (held && !a.pressed) a.flash = 1; a.pressed = held;
    let wide = 1, fade = 1;
    if (a.chosen !== null) {   // the star is on its way; when it arrives the circle flies open past you
        const was = a.chosen; a.chosen += dt; if (was < FLIGHT && a.chosen >= FLIGHT) a.flash = 1;
        const k = clamp((a.chosen - FLIGHT) / OPEN); wide = reducedMotion ? 1 : 1 + 24 * k ** 2.3; fade = 1 - smoothstep(k, .35, 1);
        if (k >= 1) { a.world = -1; a.mesh.visible = false; return; }
    }
    a.flash = damp(a.flash, 0, 7, dt);
    a.o = a.open.to(aimed || a.chosen !== null ? 1 : 0, a.chosen !== null ? .12 : aimed ? .5 : .3, dt); const more = Math.max(0, a.o - a.drawn); a.drawn += more;
    a.s = a.close.to(a.chosen !== null || held || reducedMotion ? 1 : aimed ? clamp(pointer.strength) * .94 : a.s * .6, a.chosen !== null || held ? .09 : .16, dt);
    if (a.o < .004 && !aimed) { a.world = -1; a.mesh.visible = false; return; }
    const s = a.s, o = reducedMotion ? 1 : a.o, far = camera.position.distanceTo(w.position), px = w.size * lens / far, R = ringPx(w, px);
    u.middle.value.copy(w.position); u.eye.value.subVectors(camera.position, w.position).normalize(); u.unit.value = far / lens;
    u.radius.value = R * (.72 + .28 * o) * (1 - .09 * s - .04 * a.flash) * wide;
    u.fine.value = smoothstep(R, 44, 120) * o; u.close.value = s; u.flash.value = a.flash * .8 + s * (held ? .25 : 0);
    u.drawn.value = (reducedMotion ? 1 : a.drawn) * 1.06; u.light.value = smoothstep(a.o, 0, .3) * fade * away; a.mesh.visible = u.light.value > .003; a.mesh.material.depthTest = a.chosen === null || a.chosen < FLIGHT;
    // Every ring turns over about a line across the picture, so it can always come round to face you the short way
    m4.lookAt(camera.position, w.position, camera.up); q.setFromRotationMatrix(m4);
    for (let k = 0; k < 3; k++) {
        a.angle[k] += TURN[k] * dt * (1 - s); a.roll[k] += ROLL[k] * dt;
        if (s < .004) a.home[k] = Math.round(a.angle[k] / Math.PI) * Math.PI;   // the nearest way to face you, and to lie edge on when folded: chosen once, so it can't change its mind half-way
        if (o < .01 || o > .99) a.flat[k] = (Math.floor(a.angle[k] / Math.PI) + .5) * Math.PI;
        const lean = mix(mix(a.flat[k], a.angle[k], o), a.home[k], s), axis = mix(FOLDED, AXIS[k], o);
        about.setFromAxisAngle(Z, axis); turnBy.copy(q).multiply(about).multiply(about.setFromAxisAngle(X, lean)).multiply(about.setFromAxisAngle(Z, a.roll[k] - axis));
        u.turn.value[k].setFromMatrix4(m4.makeRotationFromQuaternion(turnBy));
        u.lay.value.setComponent(k, mix(LAY[k], 1, s)); u.bead.value.setComponent(k, (u.bead.value.getComponent(k) + RUN[k] * dt + more) % 1);   // the bead draws its ring as it opens
    }
}

// --- The threads: strands 0 to 4 are your fingers'. They hang on springs, and twist together round a sixth, unseen one as you pinch ---
const web = strips(); for (let i = 0; i < 5; i++) web.run(i, 96);
const THREADS_V = `uniform vec2 from[6], hang[6], to; uniform float close, span, stop, light, run;
vec2 curve(int i, float t){ return mix(mix(from[i],hang[i],t),mix(hang[i],to,t),t); }
float wound(float t){ return smoothstep(0.,1.,close*1.9-(1.-t)*.9); }   // it starts at the world and comes down to your hand
vec2 strand(float t){ vec2 c=curve(5,t), d=normalize(curve(5,t+.01)-c+1e-4); float a=t*span/21.-run*2.6+position.z*1.2566;
  return mix(curve(int(position.z+.5),t),c+vec2(-d.y,d.x)*sin(a)*4.5*smoothstep(1.,.7,close)*smoothstep(0.,.06,t),wound(t)); }
void main(){ float t=position.x; vT=t*span; vKind=position.z; vQ=vec2(0.); vec2 p=strand(t);
  vLight=light*smoothstep(stop,stop+22.,distance(p,to))*smoothstep(4.,18.,distance(p,from[int(position.z+.5)])+close*30.)*mix(1.,.62,wound(t));
  gl_Position=beside(onGlass(p),onGlass(strand(t+.004)),position.y); }`;
const THREADS_F = `uniform vec3 tint, pale; uniform float close, run;
void main(){ float d=fract(vT/170.-run*1.5+vKind*.381), pulse=exp(-(1.-d)*13.)*smoothstep(1.,.985,d);
  gl_FragColor=hair(mix(pale,tint,.45),vLight*(.42+pulse*mix(1.1,.5,close)),.5); }`;
const points = n => ({ value: Array.from({ length: n }, () => new THREE.Vector2()) });
const threads = lines(web.done(), { from: points(6), hang: points(6), to: { value: new THREE.Vector2() }, close: { value: 0 }, span: { value: 1 }, stop: { value: 0 }, light: { value: 0 }, tint: { value: new THREE.Color() }, pale: { value: white }, run: { value: 0 } }, THREADS_V, THREADS_F, 31, false);
const swing = Array.from({ length: 6 }, () => [spring(null), spring(null)]), endX = spring(null), endY = spring(null), stops = spring(0), shown = spring(0), wind = spring(0);
const hue = new THREE.Color(), end = new THREE.Vector2(), fingers = new THREE.Vector2();
function drawThreads(dt, over, away) {
    const u = threads.u, held = over >= 0 && pointer.source === 'hand', was = u.light.value, from = u.from.value, to = u.to.value;
    u.light.value = shown.to(held ? 1 : 0, held ? .22 : .14, dt) * away; threads.mesh.visible = u.light.value > .004;
    if (!threads.mesh.visible) return;
    const s = u.close.value = wind.to(pointer.pressed ? 1 : clamp(pointer.strength) * .94, .12, dt);
    TIPS.forEach((j, i) => toScreen(joints[j], from[i])); betweenFingers(from[5]);
    for (let i = 0; i < 5; i++) from[i].lerp(from[5], smoothstep(s, .55, 1));
    const first = was <= .004; if (first) [endX, endY, ...swing.flat()].forEach(x => x.set(null));
    if (held) {   // point elsewhere and they swing across
        const w = worlds[over]; toScreen(w.position, end); tintOf(w, hue); if (first) u.tint.value.copy(hue); else u.tint.value.lerp(hue, 1 - Math.exp(-9 * dt));
        to.set(endX.to(end.x, .14, dt), endY.to(end.y, .14, dt)); if (first) stops.set(0);
        u.stop.value = stops.to(w.size * lens / camera.position.distanceTo(w.position) * 1.1, .14, dt);   // up to its edge
    }
    u.span.value = Math.max(from[5].distanceTo(to), 1); if (!reducedMotion) u.run.value = (u.run.value + dt) % 1000;
    swing.forEach(([x, y], i) => {   // each hangs by its middle, which follows your hand a moment later
        const late = reducedMotion ? .02 : .24 + i * .02, sag = from[i].distanceTo(to) * SAG * (1 + (i % 3) * .35);
        u.hang.value[i].set(x.to((from[i].x + to.x) / 2, late, dt), y.to((from[i].y + to.y) / 2 - sag, late, dt));
    });
}
// Where the star between your fingers is
function betweenFingers(out) { toScreen(joints[4], out); toScreen(joints[8], fingers); out.add(fingers).multiplyScalar(.5); }

// --- The star that leaves your hand when you choose: a tail (kind 0) and a head with four fine rays (kind 2) ---
const STAR_V = `attribute vec2 what; uniform vec2 from, hang, to; uniform float head, tail, light, size;
vec2 curve(float t){ return mix(mix(from,hang,t),mix(hang,to,t),t); }
void main(){ vKind=what.x; vT=position.x; vLight=light; vX=0.; vQ=vec2(what.y*2.-1.,position.y); float t=mix(tail,head,vT);
  if(what.x>.5) gl_Position=onGlass(curve(head)+vQ*38.*size); else gl_Position=beside(onGlass(curve(t)),onGlass(curve(t+.004)),position.y); }`;
const STAR_F = `uniform vec3 tint; void main(){ if(vKind<.5){ gl_FragColor=hair(mix(tint,vec3(1.),vT*vT),vLight*2.2*vT*vT*vT,.5); return; }
  vec2 a=abs(vQ); float ray=exp(-a.x*70.)*pow(max(1.-a.y,0.),4.)+exp(-a.y*70.)*pow(max(1.-a.x,0.),4.); gl_FragColor=spark(tint,vLight,7.)+vec4(mix(vec3(1.),tint,.5)*ray*vLight*1.3,0.); }`;
const star = lines(strips().run(0, 48).quad(0, 0, 2).done(), { from: { value: new THREE.Vector2() }, hang: { value: new THREE.Vector2() }, to: { value: new THREE.Vector2() }, head: { value: 0 }, tail: { value: 0 }, light: { value: 0 }, size: { value: 1 }, tint: { value: new THREE.Color() } }, STAR_V, STAR_F, 32, false);
let choice = null, before = -1;   // the world you've just chosen and how long ago, and the one you were visiting last frame
onUI('select', () => {
    const i = state.currentIdx, w = worlds[i], u = star.u;
    // Only what you can see happen: not the world you're at, one out of view, or one chosen from the keyboard
    const aimed = aimedAt === i || pointer.over?.index === i, pointed = pointer.visible && (aimed || document.querySelector('.world:is(.is-over, :hover)'));
    if (i === before || !pointed || surfaceMode() || !toScreen(w.position, u.to.value) || behindSun(i) || Math.abs(at.x) > 1 || Math.abs(at.y) > 1) return;
    if (pointer.source === 'hand' && aimed) betweenFingers(u.from.value); else u.from.value.set(pointer.x * innerWidth / 2, pointer.y * innerHeight / 2);
    u.hang.value.addVectors(u.from.value, u.to.value).multiplyScalar(.5).y -= u.from.value.distanceTo(u.to.value) * SAG; tintOf(w, u.tint.value);
    choice = { i, t: 0 }; openRound(i).chosen = 0;
});
function drawChoice(dt) {
    star.mesh.visible = false; if (!choice) return;
    const u = star.u, w = worlds[choice.i], ahead = toScreen(w.position, u.to.value), t = choice.t += dt, hit = t - FLIGHT;
    if (!ahead || hit > BEND || reducedMotion) { choice = null; return; }
    const k = clamp(t / FLIGHT), go = x => mix(x, x * x, .55);
    u.head.value = go(k); u.tail.value = go(clamp((t - .085) / FLIGHT)); u.light.value = hit < 0 ? 1 : Math.exp(-hit * 16); u.size.value = 1 + Math.max(hit, 0) * 5;
    star.mesh.visible = u.light.value > .01;
    if (hit > 0) {
        const x = hit / BEND, r = ringPx(w, w.size * lens / camera.position.distanceTo(w.position)) / innerHeight;
        grade.shock.value.set(u.to.value.x / innerWidth + .5, u.to.value.y / innerHeight + .5, r * .6 + .42 * (1 - (1 - x) ** 2), .26 * smoothstep(x, 0, .08) * (1 - x) ** 1.6);
    }
}

// --- Where you would land: a ring lying on the ground under your finger, four marks round it (kind 1), and a beacon standing in it (kind 3) down which a light (kind 2) falls ---
const pad = strips().run(0, 96); for (let i = 0; i < 4; i++) pad.quad(0, i / 4 + .125, 1); pad.quad(0, 0, 3).quad(0, 0, 2);
const PAD_V = `attribute vec2 what; uniform mat3 base; uniform vec3 middle; uniform float size, reach, gap, tall, fall;
vec4 on(vec2 q, float up){ return projectionMatrix*viewMatrix*vec4(middle+base*vec3(q,sqrt(max(1.-dot(q,q),0.)))*size*(1.003+up),1.); }
void main(){ vKind=what.x; vT=position.x; vLight=1.; vX=0.; vQ=vec2(what.y*2.-1.,position.y); float a=vT*6.2831853; vec2 d=vec2(cos(a),sin(a));
  if(what.x<.5) gl_Position=beside(on(d*reach,0.),on(vec2(cos(a+.01),sin(a+.01))*reach,0.),position.y);
  else if(what.x<1.5) gl_Position=beside(on(d*reach*(gap+what.y*.45),0.),on(d*reach*(gap+what.y*.45+.1),0.),position.y);
  else if(what.x<2.5){ gl_Position=on(vec2(0.),fall*tall); gl_Position.xy+=vQ*7./halfway*gl_Position.w; }
  else { vT=what.y; gl_Position=beside(on(vec2(0.),what.y*tall),on(vec2(0.),what.y*tall+.01),position.y); } }`;
const PAD_F = `uniform vec3 pale, tint; uniform float light, close, fall; void main(){
  if(vKind>1.5&&vKind<2.5){ gl_FragColor=spark(tint,light*.8*(1.-fall*fall),1.4); return; }
  gl_FragColor=hair(vKind<.5?mix(pale,tint,close):pale,light*(vKind>2.5?.7*(1.-vT):mix(.8,1.2,close)),.6); }`;
const landing = lines(pad.done(), { base: { value: new THREE.Matrix3() }, middle: { value: new THREE.Vector3() }, size: { value: 1 }, reach: { value: 0 }, gap: { value: 1.5 }, tall: { value: 0 }, fall: { value: 0 }, light: { value: 0 }, close: { value: 0 }, pale: { value: white }, tint: { value: gold } }, PAD_V, PAD_F, 29);
const padA = spring(0), padS = spring(0), up = new THREE.Vector3(), across = new THREE.Vector3(), along = new THREE.Vector3(); let clock = 0, ground = null;   // the world it is on, or was, while it fades
function drawLanding(dt, on, away) {
    if (on) ground = state.targetPlanet; const u = landing.u, w = ground, a = u.light.value = padA.to(on ? 1 : 0, .24, dt) * touching.touch.value * away;
    landing.mesh.visible = !!w && a > .004; if (!landing.mesh.visible) { clock = 0; return; }
    clock += dt; const s = u.close.value = padS.to(pointer.pressed ? 1 : clamp(pointer.strength) * .9, .1, dt), beat = reducedMotion ? 0 : clock / 1.7 % 1;
    up.copy(touching.finger.value).applyQuaternion(w.mesh.getWorldQuaternion(q)).normalize(); across.setFromMatrixColumn(camera.matrixWorld, 0); across.addScaledVector(up, -across.dot(up)).normalize(); along.crossVectors(up, across);
    u.base.value.set(across.x, along.x, up.x, across.y, along.y, up.y, across.z, along.z, up.z);
    u.middle.value.copy(w.position); u.size.value = w.size; u.reach.value = REACH * mix(1.25, 1, a) * mix(1, .5, s); u.gap.value = mix(1.3, 1.12, s); u.tall.value = POLE * a * (1 - s * .6); u.fall.value = (1 - beat) ** 2;
}

// --- Every frame, after the hand. `free` is false while the film plays: then nothing of this may show ---
let away = 1, aimedAt = -1;
export function updateLock(dt, time, free) {
    const awake = free && state.started && !surfaceMode();
    if (!awake) {
        for (const a of sets) { a.world = -1; a.mesh.visible = false; }
        threads.mesh.visible = star.mesh.visible = landing.mesh.visible = false; threads.u.light.value = 0; shown.set(0); padA.set(0); choice = null; aimedAt = before = -1; return;
    }
    shared.halfway.value.set(innerWidth / 2, innerHeight / 2); shared.soft.value = .5 / Math.min(renderer.getPixelRatio(), 1.6);
    lens = innerHeight / 2 / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    away = damp(away, pointer.crush > 0 ? 0 : 1, pointer.crush > 0 ? 30 : 6, dt);
    const pointed = pointer.over?.type === 'planet' ? pointer.over.index : -1, here = state.isSelectionMode && pointed === state.currentIdx, over = here || isFlying() ? -1 : pointed;
    aimedAt = pointed; before = state.isSelectionMode ? state.currentIdx : -1;
    if (over >= 0) openRound(over);
    for (const a of sets) if (a.world >= 0) drawRings(a, dt, a.world === over, away);
    drawThreads(dt, over, away); drawChoice(dt); drawLanding(dt, here, away);
}
