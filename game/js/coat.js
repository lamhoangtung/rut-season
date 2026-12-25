// How an elk's skin, hair, eyes and nose take the light, and everything that can lie on a coat: blood, water, mud, sweat,
// dust and snow. One set of programs for every animal: what differs from one to the next is numbers, so a new wound or a
// wet leg never compiles anything.
import * as THREE from 'three';
import { uniforms, SKY_POWER } from './light.js';

export const WOUNDS = 8, // wounds one animal can show at a time
  STEPS = 8; // points along the way its blood has run

// one sun direction (view space) and one sky/ground fill for everything that skips image-based lighting
const uSun = { value: new THREE.Vector3(0, 1, 0) },
  uSky = { value: new THREE.Color(1, 1.3, 1.8) },
  uGnd = { value: new THREE.Color(0.5, 0.4, 0.2) },
  uUp = { value: new THREE.Vector3(0, 1, 0) },
  uWarm = { value: 1 }; // 1 = the sun is out, 0 = closed cloud
export const AMB = { uSky, uGnd, uUp };
const AMB_PARS = 'uniform vec3 uSky, uGnd, uUp;';
export const setSun = (v, cam) => {
  uSun.value.copy(v);
  if (cam) uUp.value.set(0, 1, 0).transformDirection(cam.matrixWorldInverse);
  const { uSunK, uSkyK } = uniforms;
  uWarm.value = THREE.MathUtils.smoothstep(uSunK.value.g / Math.max(uSkyK.value.g, 1e-4), 0.05, 0.45);
};

// ---- what lies on one animal, shared by all its materials
export const makeCoat = () => ({
  uWn: { value: 0 }, // how many wounds
  uWA: { value: new Float32Array(WOUNDS * 4) }, // place in the rest pose, half the length of the gash
  uWX: { value: new Float32Array(WOUNDS * 4) }, // its long axis, half its width
  uWS: { value: new Float32Array(WOUNDS * 4) }, // open 0..1, wet 1..0, metres the blood has run, healed 0..1
  uWB: { value: new Float32Array(WOUNDS * 4) }, // a ball around all of it
  uWP: { value: new Float32Array(WOUNDS * STEPS * 4) }, // the way the blood took: point, metres from the wound
  uSoak: { value: new THREE.Vector4(0, 0, 0, 0) }, // height of the wet line (rest pose), how wet below it, how wet all over, sweat
  uDirt: { value: new THREE.Vector4(0, 0, 0, 0) }, // mud, how dry the mud is, dust, snow
  uEye: { value: new THREE.Vector4(9, 9, 9, 1) }, // the left eyeball in the rest pose: middle and radius
  uMelt: { value: 0 }, // how wet the back is from snow that has melted on it
  uGore: { value: new THREE.Vector2() }, // blood on the antlers: how much, how wet
  uVelvet: { value: 0 }, // 1 = the antlers are still growing, in short brown fur
  uSelf: { value: new THREE.Vector4(0, 0, 0, 0) }, // this animal's own look: lightness, warmth, darkness of the mane, spots
  uNear: { value: 0 }, // 1 = fills the picture: single hairs are drawn
});

// big soft patches in the rest pose, 0..1
const PATCHES = `float patches(vec3 p) { return .5 + .5 * sin(p.x * 2.1 + 1.9 * sin(p.z * 1.7 + p.y * .6)) * sin(p.y * 2.3 + 1.6 * sin(p.x * 1.3 - p.z * 1.1) + p.z); }`;
// where a point lies in the rest pose, whether it is near a wound, and its shade of the coat: the slow mottling every animal
// has and the small differences from one to the next change so slowly over the body that the corners of the triangles will do
const DRESS_V_PARS = `
varying vec3 vRest, vRestN, vOwn; varying float vHurt; uniform int uWn; uniform vec4 uWB[${WOUNDS}], uSelf; uniform vec3 uSunW; ${PATCHES}
void restPose(vec3 p, vec3 n) { vRest = p; vRestN = n; vHurt = -1.; for (int i = 0; i < uWn; i++) vHurt = max(vHurt, 1. - distance(p, uWB[i].xyz) / uWB[i].w);
  float a = patches(p * 3.1 + uSelf.xyz * 7.) - .5, b = patches(vec3(p.x * 9., p.y * 6., p.z * 3.2) + 5.) - .5, c = patches(vec3(p.x * 31., p.y * 24., p.z * 11.)) - .5;
  vOwn = (1. + uSelf.x + .16 * a + .12 * b + .10 * c) * mix(vec3(1.), vec3(1.10, 1., .86), clamp(uSelf.y + .55 * a + .35 * b, -1., 1.) * .5) * mix(1., 1. - uSelf.z, smoothstep(.55, .75, p.z)); }
`;
// The shadow map is coarse for a round body: where the sun only grazes it, the body would shade itself in steps. The point that asks
// for shadow therefore stands off the skin, the further the flatter the light falls: just as far as the soft edge of the map reaches
const SHADOW_V = `#include <shadowmap_vertex>
#if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
  { float nl = dot(shadowWorldNormal, uSunW); vDirectionalShadowCoord[0] = directionalShadowMatrix[0] * (worldPosition + vec4(shadowWorldNormal * (.012 + .036 * sqrt(max(0., 1. - nl * nl))), 0.)); }
#endif`;
// LIFT = how far above the skin this layer may lie and still belong to the wound under it
const DRESS_F_PARS = lift => `
varying vec3 vRest, vRestN, vOwn; varying float vHurt; ${PATCHES}
uniform float uWarm; uniform int uWn; uniform vec4 uWA[${WOUNDS}], uWX[${WOUNDS}], uWS[${WOUNDS}], uWB[${WOUNDS}], uWP[${WOUNDS * STEPS}], uSoak, uDirt, uEye; uniform float uMelt;
float hash3(vec3 p) { p = fract(p * .1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
float cloud(vec3 p) { vec3 i = floor(p), f = p - i; f = f * f * (3. - 2. * f); vec2 e = vec2(0., 1.);
  return mix(mix(mix(hash3(i), hash3(i + e.yxx), f.x), mix(hash3(i + e.xyx), hash3(i + e.yyx), f.x), f.y), mix(mix(hash3(i + e.xxy), hash3(i + e.yxy), f.x), mix(hash3(i + e.xyy), hash3(i + vec3(1.)), f.x), f.y), f.z); }
struct Hurt { float blood, wet, flesh, deep, lip, crust, scar, dent, bare; };
float steep = 0.; // slope of the relief added to the skin: where it is steep, light scatters instead of glinting pixel by pixel
float naked = 0.; // 1 = leather, lids and lips: no snow settles there
float shine = 1.; // how much of the reflections is left: none come out of a hole, few out of matted hair
// What has run out of a wound: s = metres down its path (negative above the wound), lat = metres beside it, L = how far it has
// come. It is a braid of streaks, wide where it leaves the gash, and every streak has got a different way down
float runs(float lat, float s, float L, float w, float hl, float seed, float rag, float clump) {
  lat += .0060 * sin(s * 23. + seed) + .0032 * sin(s * 61. + seed * 2.3);
  float W = w * (.92 + .56 * sin(s * 31. + seed * 2.) * sin(s * 12. + seed)) + hl * .62 * exp(-max(s, 0.) * 17.), v = lat / (W * (1. - .42 * clamp(s / (L + .03), 0., 1.))), k = lat * 330. + 1.9 * sin(s * 17. + seed * 3.) + 2.2 * rag + 6. * clump, st = .5 + .5 * sin(k + seed) * cos(k * .43 + seed * 5. + s * 9.);
  float first = smoothstep(.95, .22, abs(v + .25 * sin(s * 31. + seed))), f = L * max(first * (.93 + .07 * st), .45 + .45 * st + .45 * first) - s;
  float dens = max(first * (.70 + .30 * sin(s * 29. + seed * 4.) * st), (.44 + .50 * st)) * smoothstep(1.30, .45, abs(v) - rag * .75 - clump * 1.7) * mix(1., .74, clamp(s / (L + .05), 0., 1.)) + .25 * first * exp(-f * f * 2200.);
  dens = max(dens, .30 * smoothstep(1.95, .8, abs(v) - rag * .9 - clump * 2.)); // the hair beside it has drawn some of it up
  return dens * smoothstep(-.014, .012, f + rag * .009 + clump * .020) * smoothstep(-.010, .006, s) * step(.004, L);
}
// rag = height of this hair against its neighbours, clump = the same for a whole tuft: edges follow the hair instead of cutting across it
void hurtAt(vec3 p, vec3 n, float rag, float clump, inout Hurt H) {
  for (int i = 0; i < uWn; i++) {
    vec3 q = p - uWB[i].xyz; if (dot(q, q) > uWB[i].w * uWB[i].w) continue;
    vec4 A = uWA[i], X = uWX[i], S = uWS[i]; float seed = fract(dot(A.xyz, vec3(13.7, 31.1, 23.3))) * 6.28, heal = S.w, live = 1. - smoothstep(.10, .42, heal);
    vec3 d = p - A.xyz; float h = dot(d, n), up = max(abs(h) - ${lift}, 0.); d -= n * h;
    float along = dot(d, X.xyz), hl = A.w * (.35 + .65 * S.x), u = clamp(along / max(hl, .003), -1., 1.); vec3 e = d - X.xyz * hl * u;
    // the way it took: the nearest stretch of the line, and which side of it this is
    float best = 1., s = 0., sd = 1.; int o = i * ${STEPS};
    for (int j = 0; j < ${STEPS - 1}; j++) {
      vec4 a = uWP[o + j], b = uWP[o + j + 1]; if (a.w > S.z || b.w <= a.w) break;
      vec3 ab = b.xyz - a.xyz, c = p - a.xyz; float t0 = dot(c, ab) / dot(ab, ab), t = clamp(t0, 0., 1.); c -= ab * t;
      float k = dot(c, n); c -= n * k; k = max(abs(k) - ${lift}, 0.); float D = dot(c, c) + k * k * 9.;
      if (D < best) { best = D; s = mix(a.w, b.w, j == 0 ? min(t0, 1.) : t); sd = dot(c, cross(n, ab)); }
    }
    // most points inside the sphere are neither at the gash nor on the way the blood took: done with them before the costly part.
    // Both bounds are the widest these shapes can get
    float w = .0052 + .72 * X.w;
    if (sqrt(best) > .0095 + 2. * (1.5 * w + .62 * hl * exp(-max(s, 0.) * 17.)) && length(e) + up > .050 + 9. * X.w + .10 * hl) continue;
    float n1 = patches(p * 34.) - .5, n2 = patches(p.yzx * 92. + 4.) - .5;
    // deepest where the point went in, trailing off to a scratch where it came out; the two edges tear differently
    float across = dot(e, cross(n, X.xyz)) + .16 * hl * (u * u - .4) * sin(seed) + .22 * X.w * sin(u * 7. + seed * 2.), side = smoothstep(-X.w, X.w, across),
      tear = mix(.34 * sin(u * 5.3 + seed) + .34 * n1 + .10 * sin(u * 15. + seed * 3.), .30 * sin(u * 6.7 + seed * 1.7) + .40 * n2 + .10 * sin(u * 19. + seed * 2.1), side),
      wide = X.w * S.x * sqrt(max(0., 1. - u * u)) * (1. - .42 * u) * (1. + tear),
      g0 = length(vec2(max(abs(along) - hl, 0.), across)) + up * 2. - wide, g = g0 + rag * .0036 + clump * .0060 + n2 * .0018; // metres from the torn edge
    float cut = smoothstep(.0013, -.0013, g) * smoothstep(0., .25, S.x);
    H.flesh = max(H.flesh, cut * live); H.deep = max(H.deep, cut * live * smoothstep(-.05, -.62, (g0 + rag * .0015) / max(X.w, .002) + .25 * n2));
    // a rim of raw skin shows here and there, mostly on the far side of the cut
    H.lip = max(H.lip, live * smoothstep(.0040, .0004, g) * smoothstep(-.0026, -.0002, g) * smoothstep(-.10, .55, sin(u * 4.3 + seed * 2.) + .9 * n2 + .5 * side - .2) * S.x);
    H.dent += live * (-.0038 * smoothstep(.0014, -.9 * X.w - .0010, g0) + .0012 * exp(-g0 * g0 * 26000.)) * S.x;
    float crust = smoothstep(.0030, -.0030, g + rag * .0050 + .45 * X.w * smoothstep(.3, .8, heal)) * smoothstep(.10, .34, heal) * (1. - smoothstep(.62, .88, heal));
    H.crust = max(H.crust, crust); H.dent += .0022 * crust * (.4 + 1.2 * cloud(p * 310.));
    H.scar = max(H.scar, smoothstep(.0020, -.0020, g + rag * .0040 + .30 * X.w) * smoothstep(.55, .85, heal));
    H.bare = max(H.bare, smoothstep(.0050, .0002, g) * (1. - .55 * smoothstep(.6, 1., heal)));
    float L = S.z, run = runs(sqrt(best) * sign(sd), s, L, w, hl, seed, rag, clump);
    // hair around the wound soaks it up, most of all below it
    float below = clamp(s * 9., -1., 1.), R = (.006 + 1.9 * X.w) * (1. + .9 * max(below, 0.) - .60 * max(-below, 0.)) * (.50 + .45 * smoothstep(0., .12, L)) * (1. + 1.3 * (patches(p * 47. + seed) - .5));
    float soak = smoothstep(R, R * -.45, g0 + rag * .007 + clump * .034 + n1 * .022) * S.x, b = max(run, soak) * live;
    H.blood = max(H.blood, b); H.wet = max(H.wet, smoothstep(0., .55, S.y - .45 * (1. - b)) * step(.02, b));
  }
}
// col = colour of the hair, ro = roughness, tn = tilt of the painted hair, rag and clump as above. Returns the height of what was added
float dress(inout vec3 col, inout float ro, inout vec2 tn, float hair, float rag, float clump, out float bare) {
  float dent = 0.; bare = 0.; shine = 1.;
  if (dot(uSoak, vec4(1.)) + dot(uDirt, vec4(1.)) + uMelt > .004) {
    float big = cloud(vRest * vec3(6., 5., 5.)) - .5, mid = cloud(vRest * vec3(24., 26., 17.) + 7. * big) - .5, bit = cloud(vRest * vec3(88., 90., 52.) + 9.) - .5;
    float y = vRest.y, up = vRestN.y;
    // dust sits on the tips and takes the contrast out
    float dust = uDirt.z * clamp(.34 + .30 * up + .55 * smoothstep(.75, .25, y) + .8 * big + .5 * mid + .9 * rag, 0., 1.); col = mix(col, vec3(.27, .215, .150), dust * .46); ro = mix(ro, .95, dust);
    // sweat: neck, behind the elbow, flank and between the hind legs
    vec2 at = vec2(vRest.z, y) + vec2(mid, big) * .16;
    float warm = .75 * smoothstep(.34, .0, length((at - vec2(.40, .92)) * vec2(1.25, 1.))) + smoothstep(.40, .06, distance(at, vec2(.86, 1.18))) + .8 * smoothstep(.26, .02, distance(at, vec2(-.30, .84)));
    float wet = max(uSoak.y * smoothstep(.045, -.045, y - uSoak.x + big * .09 + rag * .05), max(uSoak.z * clamp(.75 + .5 * up + .4 * big, 0., 1.), uSoak.w * smoothstep(.05, 1.15, warm * (1. + 1.1 * mid + .8 * bit) + .8 * clump * warm) * .74));
    wet = max(wet, uMelt * smoothstep(.10, .75, up + .7 * big + .5 * mid + .3 * bit) * smoothstep(.60, .85, y));
    wet = clamp(wet, 0., 1.);
    // mud: thick on legs, belly and the underside of the neck, and more on the side it lay on
    float low = smoothstep(1.28, .50, y - .10 * vRest.x / .25) + .55 * smoothstep(.55, .85, vRest.z) * smoothstep(1.42, 1.05, y), cover = uDirt.x * (low + .30) + big * .75 + mid * .62 + bit * .34 + rag * .30 + clump * .9 - .62;
    float mud = smoothstep(0., .20, cover) * step(.01, uDirt.x), thick = smoothstep(.14, .62, cover + .5 * clump + .3 * bit) * mud, dry = uDirt.y * (1. - .6 * wet);
    vec3 earth = mix(vec3(.034, .023, .014), vec3(.112, .083, .056), dry) * (.60 + .50 * hair + .5 * mid + .5 * bit + .25 * big);
    col = mix(col, earth, mud * mix(.52 + .20 * (1. - dry), .97, thick)); ro = mix(ro, mix(.52, .96, dry), mud); shine *= 1. - mud * mix(.45, .8, dry); tn *= 1. - .45 * thick; dent += .0018 * thick * (1. + mid + bit + clump);
    // water: hair darkens, lies down and hangs together in points
    float hang = smoothstep(-.30, .30, rag * .6 + clump * 1.6 + .25 * mid);
    col *= mix(vec3(1.), vec3(.40, .355, .32) * (.55 + .85 * hang), wet * (1. - .6 * mud)); ro = mix(ro, mix(.58, .40, hang), wet); tn *= 1. + .35 * wet; shine *= 1. - .30 * wet;
    // snow lies in the hair where the back faces the sky: closed along the spine, thinner and broken into slipped streaks further
    // down, where the tips of the hair stand through it. At the rim only the tips are white
    if (uDirt.w > .01) {
      float lay = uDirt.w * (1.55 * smoothstep(.28, .94, up) + .42) - 1.02 + .62 * big + .55 * mid, slip = cloud(vec3(vRest.z * 31., y * 8., vRest.x * 11.) + 3. * mid) - .5, head = smoothstep(.98, 1.26, vRest.z), top = (1. - naked) * smoothstep(1.5, 2.4, length(vec3(abs(vRest.x), vRest.yz) - uEye.xyz) / uEye.w) * smoothstep(.05, .35, up) * smoothstep(.60, .80, y),
        lie = lay + .70 * slip + .25 * bit - .65 * head, deep = smoothstep(.05, .85, lie),
        frost = .60 * smoothstep(-.85, .05, lie) * smoothstep(-.12, .20, rag + .7 * clump + .30 * bit + .25 * slip), snow = max(frost, smoothstep(-.05, .52, lie - (1.5 * rag + 1.2 * clump) * (1. - .8 * deep) + .3 * bit)) * top;
      col = mix(col, vec3(.52, .572, .65) * (.84 + .16 * hair + .34 * mid + .26 * bit + .6 * clump), snow * mix(.80, .96, deep)); ro = mix(ro, .85, snow); tn *= 1. - .7 * snow * deep; dent += .006 * top * smoothstep(-.3, 1.2, lay); shine *= 1. - .7 * snow; }
  }
  if (vHurt > 0.) {
    Hurt H = Hurt(0., 0., 0., 0., 0., 0., 0., 0., 0.); hurtAt(vRest, normalize(vRestN), rag, clump, H);
    // the raw rim and its relief are a few millimetres wide: leave them out where a pixel covers more than that
    float near = smoothstep(.0020, .0007, length(fwidth(vRest))); H.lip *= near; H.dent *= near;
    if (H.blood + H.flesh + H.lip + H.crust + H.scar + H.bare + abs(H.dent) > 1e-5) { // most of the neighbourhood of a wound is clean coat
    // a thin stain only tints the hair; where it is thick the hair hangs together in dark points. Red while it runs, brown when dry
    float stain = smoothstep(.02, .70, H.blood), thick = smoothstep(.20, .74, H.blood + .22 * clump), tip = smoothstep(-.35, .30, rag + .5 * clump);
    col *= mix(vec3(1.), mix(vec3(.50, .31, .22), vec3(.60, .175, .130), H.wet) * (.72 + .36 * tip), stain);
    vec3 red = mix(vec3(.040, .0120, .0072), mix(vec3(.108, .0080, .0062), vec3(.066, .0046, .0037), thick), H.wet) * (.40 + 1. * tip) * (.55 + .9 * cloud(vRest * vec3(64., 38., 64.)));
    col = mix(col, red, thick * .92); ro = mix(ro, mix(.80, mix(.72, .46, thick), H.wet), stain); tn *= 1. - .45 * thick * H.wet;
    // matted hair is all shade between the points: no white veil over the red, only a wet glint on a strand here and there
    shine *= 1. - .92 * stain + thick * H.wet * (.06 + .80 * smoothstep(.60, .88, cloud(vRest * vec3(190., 70., 190.))) * tip);
    // inside: raw and wet near the edge, black further down
    vec3 meat = mix(mix(vec3(.034, .010, .0075), vec3(.052, .0052, .0042) * (1. + 1.4 * smoothstep(.45, .85, cloud(vRest * 210.))), H.wet), mix(vec3(.010, .0032, .0024), vec3(.021, .0020, .0016), H.wet), H.deep) * (.70 + .60 * tip);
    vec3 skin = mix(vec3(.105, .050, .036), vec3(.200, .062, .048), H.wet); // where the hair is gone
    col = mix(col, skin, H.lip * .26); ro = mix(ro, .66, H.lip); tn *= 1. - .6 * H.lip;
    col = mix(col, meat, H.flesh); ro = mix(ro, mix(.66, .33, H.wet), H.flesh); tn *= 1. - .85 * H.flesh; shine = mix(shine * (1. - .8 * H.lip), .04 + .60 * near * H.wet * smoothstep(.60, .92, cloud(vRest * 150.)), H.flesh) * (1. - .97 * H.deep); // a few glints, not a line of light all round
    float bits = cloud(vRest * 260.), dark = cloud(vRest * 90.); col = mix(col, mix(vec3(.018, .0062, .0045), vec3(.072, .032, .019), smoothstep(.25, .85, bits * .6 + dark * .5)), H.crust); ro = mix(ro, .92, H.crust); shine *= 1. - .8 * H.crust;
    col = mix(col, (col * .28 + vec3(.152, .106, .092)) * (.86 + .28 * hair), H.scar); ro = mix(ro, .62, H.scar); tn *= 1. - .6 * H.scar; shine *= 1. - .5 * H.scar; dent += H.dent; bare = max(max(H.flesh, H.crust), H.bare);
    }
  }
  return dent;
}
// leans a normal along the slope of a height in metres. The last number is slope that is known already, from pixel to pixel
vec3 lean(vec3 nv, vec3 pos, float h, vec2 more) {
  vec3 X = dFdx(pos), Y = dFdy(pos), R1 = cross(Y, nv), R2 = cross(nv, X); float D = dot(X, R1); vec2 dh = vec2(dFdx(h), dFdy(h)) + more, most = .7 * vec2(length(X), length(Y)); dh = clamp(dh, -most, most); steep = length(dh / max(most, 1e-6));
  return normalize(abs(D) * nv - sign(D) * (dh.x * R1 + dh.y * R2));
}
`;

// ---- single hairs for an animal that fills the picture. The painted coat has a hair every few millimetres, which looks like wax
// from two metres. A small tile of strands is laid along the combing direction, patch by patch: every point takes the nearer of
// two staggered lattices of patches, so the strands stay straight however the direction turns, and seams look like tufts
const strandTile = () => {
  const W = 128,
    H = 256,
    h = new Float32Array(W * H),
    d = new Uint8Array(W * H * 4);
  let s = 7,
    mean = 0;
  const R = () => (s = (s * 16807) % 2147483647) / 2147483647,
    // broad tufts first, then the strands on top of them, each as high as the tuft it lies on allows
    paint = (n, long, wide, deep) => {
      const under = h.slice();
      for (let i = 0; i < n; i++) {
        const x0 = R() * W,
          y0 = R() * H,
          l = H * (long + 0.35 * R()),
          w = wide * (0.6 + 1.2 * R() * R()),
          top = deep * (0.35 + 0.65 * R()),
          lean = (R() - 0.5) * 18,
          bow = (R() - 0.5) * 16;
        for (let y = 0; y < l; y++) {
          const t = y / l,
            x = x0 + lean * t + bow * t * t,
            r = w * Math.sqrt(1 - t) + 0.35,
            a = top * Math.min(1, t * 5) * (1 - 0.4 * t);
          for (let k = Math.ceil(x - r); k <= x + r; k++) {
            const q = (((y0 + y) | 0) % H) * W + (((k % W) + W) % W);
            h[q] = Math.max(h[q], under[q] * 0.8 + a * (1 - ((k - x) / r) ** 2 * 0.7));
          }
        }
      }
    };
  paint(70, 0.45, 6.5, 0.55);
  paint(900, 0.2, 1.25, 0.5);
  for (const v of h) mean += v / h.length;
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const i = y * W + x,
        across = h[y * W + ((x + W - 1) % W)] - h[y * W + ((x + 1) % W)];
      d[i * 4] = 255 * Math.max(0, Math.min(1, 0.5 + h[i] - mean));
      d[i * 4 + 1] = 127.5 + 127.5 * Math.max(-1, Math.min(1, across * 0.9));
      d[i * 4 + 3] = 255;
    }
  const t = new THREE.DataTexture(d, W, H);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
};
let tile;
const strands = () => ({ uStrand: { value: (tile ||= strandTile()) } });
// p, n, t = place, normal and combing direction in the rest pose. Returns height (-1..1, 0 on average) and
// the lean across the strand. The tile is 14 cm wide and 22 cm long, a strand 2 to 4 mm: what one can tell apart from two metres
const STRANDS = `
uniform sampler2D uStrand; uniform float uNear;
vec2 lot(vec3 c) { return fract(sin(vec2(dot(c, vec3(12.98, 78.23, 37.72)), dot(c, vec3(39.35, 11.14, 83.16)))) * 4375.85); }
vec2 strandsAt(vec3 p, vec3 n, vec3 t, vec3 px, vec3 py, vec2 size) {
  vec3 b = normalize(cross(n, t)), g = p * 11., d1 = fract(g) - .5, d2 = fract(g + .5) - .5, a1 = abs(d1), a2 = abs(d2);
  vec2 gx = vec2(dot(px, b), dot(px, t)) * size, gy = vec2(dot(py, b), dot(py, t)) * size, one = vec2(0.), two = vec2(0.);
  // where two patches meet, the higher hair of the two lies on top: no edge to be seen
  float w = clamp(.5 + 4.5 * (max(a2.x, max(a2.y, a2.z)) - max(a1.x, max(a1.y, a1.z))), 0., 1.);
  if (w > 0.) one = textureGrad(uStrand, vec2(dot(d1, b), dot(d1, t)) / 11. * size + lot(floor(g)), gx, gy).rg * 2. - 1.;
  if (w < 1.) two = textureGrad(uStrand, vec2(dot(d2, b), dot(d2, t)) / 11. * size + lot(floor(g + .5) + 57.), gx, gy).rg * 2. - 1.;
  return mix(two, one, smoothstep(.25, .75, w + 3. * (one.x - two.x) * w * (1. - w))); }
`;

// Normal maps carry the tangent-space tilt in RG and the height of the painted hair in B.
const NRM = `vec3 mapN; mapN.xy = texture2D(normalMap, vNormalMapUv).xy * 2. - 1.; mapN.z = sqrt(max(0., 1. - dot(mapN.xy, mapN.xy))); mapN.xy *= normalScale; normal = normalize(tbn * mapN);`;
// With the sun behind, a wet rim one pixel wide would flash pure white: the brighter a reflection of the sun, the more it is held back
const AGAINST = 'smoothstep(-.10, .60, -dot(normalize(vViewPosition), uSun))', // 1 = the viewer looks towards the sun
  HAIR_MOST = `mix(.55, .13, ${AGAINST})`; // hair seen against the light glows in its own colour, it does not turn white
const HELD = (v, most) => `${v} /= sqrt(1. + pow(max(${v}.r, max(${v}.g, ${v}.b)) / ${most}, 2.));`;
// Hair catches light at grazing angles and glows when the sun is behind it, most of all along the outline; thin ears let some through.
// past = how much light goes on beyond the edge of the sunny side: it runs in between the hairs and comes out further round, a little
// warmer for the way it took, so a coat has no hard line where the sun ends
const GLOW = (rim, thin, extra = '', past = '') => `
  { vec3 gN = normalize(vNormal), gV = normalize(vViewPosition); float gE = 1. - abs(dot(gN, gV)), gF = gE * gE * gE, gB = pow(max(0., dot(-gV, uSun)), 2.), gS = dot(gN, uSun); float lit = treeLit * mapLit;
    vec3 sc = directionalLights[0].color; outgoingLight += diffuseColor.rgb * sc * (${rim} * gF * (.08 * lit + 2.1 * gF * gB * gB * treeLit) * smoothstep(-.70, .35, gS) ${thin ? '+ .16 * vec3(1., .45, .28) * max(0., -gS) * gB * treeLit' : ''});
    ${past ? `float gP = clamp((gS + .62) / 1.62, 0., 1.); outgoingLight += diffuseColor.rgb * sc * vec3(.36, .30, .235) * ${past} * treeLit * mix(1., mapLit, smoothstep(-.05, .40, gS)) * max(0., gP * sqrt(gP) - max(gS, 0.));` : ''} ${extra} }
  #include <opaque_fragment>`;
// Light runs along a strand and flashes where the strand stands across it: one tight band and a wider one in the hair's own
// colour, broken up strand by strand. This is what makes a coat look combed instead of sprayed on.
const SHEEN = `
    float cl = length(vComb); if (cl > .2 && bald < .9) { vec3 gT = vComb / cl; gT = normalize(gT + gN * ((hairH - .6) * .55 - .10)); vec3 gH = normalize(uSun + gV); float tl = dot(gT, gH), t2 = max(0., 1. - tl * tl), nl = smoothstep(-.10, .55, dot(gN, uSun));
      vec3 own = sqrt(max(diffuseColor.rgb, vec3(0.))); outgoingLight += sc * lit * nl * shine * (1. - bald) * (.010 * pow(t2, 90.) * vec3(1., .93, .84) * (.4 + 1.2 * hairH) + .020 * pow(t2, 14.) * own); }`;
// On the side away from the sun there is only what meadow and sky throw back, and a picture set for the sunny side loses eyes and
// expression in it. So that side gets more of this light, and dark hair there shows the little it throws back between the hairs
const AWAY = 'smoothstep(.35, -.55, dot(normalize(vNormal), uSun))',
  LIFT = `diffuseColor.rgb += vec3(.034, .029, .0235) * exp2(-28. * dot(diffuseColor.rgb, vec3(.35, .50, .15))) * mix(.10, 1., ${AWAY});`,
  // Light that has gone in and out of many brown hairs is brown. Snow, mud and leather are left alone, and under closed cloud
  // the coat turns a little grey like everything around it
  BROWN =
    'mix(vec3(1.), mix(vec3(.94, 1., 1.10), vec3(1.10, .93, .74), uWarm), clamp(1.6 * (diffuseColor.r - diffuseColor.b) / max(diffuseColor.r, .001), 0., 1.))',
  FILL = `mix(vec3(1.), mix(vec3(1.16, 1.16, 1.14), vec3(1.72, 1.72, 1.58), uWarm), ${AWAY}) * ${BROWN}`,
  // The shells and the loose hair are lit like the skin they grow from, or one sees where they begin. The sky of the game is one
  // photograph, tinted by the hour: its light as a function of the way a surface faces (tools/skylight.mjs) replaces the look-ups the
  // skin makes at every pixel, and is worked out per corner. Then a wide gleam of the sun, the same as the skin's.
  GLOSS = '.52', // how wide that gleam is
  SKYLIGHT = `
uniform vec3 uEnv; varying vec3 vSky;
vec3 skyLight(vec3 n) { vec3 q = n.xyz * n.yzx;
  return max(vec3(0.), vec3(.8281, .9665, 1.1874) + vec3(.2102, .2703, .2862) * n.x + vec3(.3064, .5621, .9121) * n.y + vec3(.2105, .2507, .2584) * n.z
    + vec3(.2369, .2395, .2282) * q.x + vec3(.1497, .1742, .1847) * q.y + vec3(.3143, .3425, .3461) * q.z + vec3(.0262, .0254, .0212) * (3. * n.z * n.z - 1.) + vec3(.1689, .1714, .1551) * (n.x * n.x - n.y * n.y)) * uEnv * ${SKY_POWER}; }
`,
  AMBIENT = `
  { vec3 fill = open * ${FILL}; outgoingLight += reflectedLight.indirectDiffuse * (fill - 1.) + vSky * fill * (diffuseColor.rgb * .3183 + .0064 * shine * shine);
    vec3 aN = normal, aV = normalize(vViewPosition), aH = normalize(aV + uSun); float nl = dot(aN, uSun);
    if (nl > 0.) { float nv = max(abs(dot(aN, aV)), .02), nh = max(dot(aN, aH), 0.), vh = max(dot(aV, aH), 0.), f = nh * nh * (${GLOSS} - 1.) + 1.;
      vec3 gleam = directionalLights[0].color * treeLit * mapLit * shine * nl * ${GLOSS} / (3.1416 * f * f) * .5 / (nl * sqrt(${GLOSS} + (1. - ${GLOSS}) * nv * nv) + nv * sqrt(${GLOSS} + (1. - ${GLOSS}) * nl * nl)) * (.04 + .96 * exp2((-5.55473 * vh - 6.98316) * vh)); ${HELD('gleam', HAIR_MOST)} outgoingLight += gleam; } }`;

// ---- the skin itself: every painted hair, wounds and weather, the leather of the nose, the horn of the hooves
export function skinMaterial(sh, tint, C) {
  const m = new THREE.MeshStandardMaterial({
    map: sh.map,
    normalMap: sh.normalMap,
    normalScale: new THREE.Vector2(0.95, 0.95),
    roughness: 0.82,
    color: tint,
    envMapIntensity: 0.9,
    // the side towards the sun has to cast as well, or light gets in through the far side of the head and lights the edge of the lids from
    // within. The hair is lit from a little way off the skin (SHADOW_V), so nothing shades itself
    shadowSide: THREE.DoubleSide,
  });
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, uniforms, { uSun, uWarm }, strands(), C);
    s.vertexShader = s.vertexShader
      .replace('#include <shadowmap_vertex>', SHADOW_V)
      .replace(
        '#include <common>',
        '#include <common>\nattribute float gloss, open; attribute vec4 fur; varying float vGloss, vOpen, vMean; varying vec3 vComb; varying vec4 vFlow;' +
          DRESS_V_PARS,
      )
      .replace(
        '#include <skinning_vertex>',
        `#include <skinning_vertex>
      vGloss = gloss; vFlow = fur; vOpen = open; vMean = mix(.35, .69, smoothstep(.002, .030, fur.w)) + .10 * smoothstep(.04, .07, fur.w); vComb = normalMatrix * (skinMatrix * vec4(fur.xyz, 0.)).xyz; restPose(position, normal);`,
      );
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <common>',
        '#include <common>\nuniform vec3 uSun; varying float vGloss, vOpen, vMean; varying vec3 vComb; varying vec4 vFlow;' +
          STRANDS +
          DRESS_F_PARS('.012') +
          LEATHER,
      )
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = roughness;')
      .replace(
        '#include <normal_fragment_maps>',
        `vec2 uvX = dFdx(vNormalMapUv), uvY = dFdy(vNormalMapUv); vec3 hairT = texture2D(normalMap, vNormalMapUv).xyz; float hairH = hairT.z, bald, bump; vec3 leather = vec3(0.); vec2 tilt = (hairT.xy * 2. - 1.) * normalScale;
        diffuseColor.rgb *= vOwn; ${LIFT}
        diffuseColor.rgb *= mix(1., .66 + .40 * hairH / vMean, (1. - vGloss) * .8);
        float horny = smoothstep(.04, .36, vGloss); if (vGloss > .02) leather = hide(vRest, horny, diffuseColor.rgb, roughnessFactor);
        float clump = 0.; if (vHurt > 0. || uNear > 0. || uDirt.x + uDirt.w + uMelt + uSoak.y + uSoak.z + uSoak.w > .01) clump = textureGrad(normalMap, vNormalMapUv, 6. * uvX, 6. * uvY).z - vMean;
        // up close every strand has a lit back and a dark gap beside it, whatever the light: that is most of what shows in the shade
        vec3 rpx = dFdx(vRest), rpy = dFdy(vRest); vec2 st = vec2(0.); float fine = uNear * (1. - smoothstep(.02, .22, vGloss)) * smoothstep(.0008, .0030, vFlow.w) * step(.04, dot(vFlow.xyz, vFlow.xyz));
        if (fine > 0.) { fine *= mix(1., .40, smoothstep(.74, .46, vRest.z) * smoothstep(.55, .72, vRest.y)); /* the body is sleek, neck and head are not */ float coarse = smoothstep(.003, .018, vFlow.w); st = strandsAt(vRest, normalize(vRestN), normalize(vFlow.xyz), rpx, rpy, mix(vec2(13., 15.), vec2(7., 4.6), step(.5, coarse))) * fine * mix(.55, 1., coarse);
          diffuseColor.rgb *= max(.25, 1. + 1.15 * st.x + .9 * clamp(clump, -.10, .14) * fine); hairH = clamp(hairH + .45 * st.x, 0., 1.); }
        naked = max(smoothstep(.01, .06, vGloss), smoothstep(.95, .75, vOpen)); bump = dress(diffuseColor.rgb, roughnessFactor, tilt, hairH, hairH - vMean, clump, bald); bald = max(bald, horny);
        normal = normalize(tbn * vec3(tilt, sqrt(max(.05, 1. - dot(tilt, tilt)))));
        if (fine > 0.) normal = normalize(normal + normalize(cross(normal, vComb)) * st.y * .55 * (1. - bald));
        if (vHurt > 0. || vGloss > .02 || uDirt.x + uDirt.w > .01) normal = lean(normal, -vViewPosition, bump, vec2(dot(leather, dFdx(vRest)), dot(leather, dFdy(vRest))));
        vec3 jump = fwidth(normal); roughnessFactor = min(1., sqrt(roughnessFactor * roughnessFactor + min(.42 * dot(jump, jump), .30) + .35 * steep * steep)); shine *= 1. - .92 * min(steep * 1.6, 1.);`,
      )
      .replace(
        '#include <aomap_fragment>',
        `float shut = mix(1., vOpen, .85), wetSkin = smoothstep(.01, .05, vGloss); reflectedLight.indirectDiffuse *= shut * ${FILL}; reflectedLight.directSpecular *= shine; ${HELD('reflectedLight.directSpecular', `mix(${HAIR_MOST}, .13, wetSkin * smoothstep(-.2, .4, -dot(normalize(vViewPosition), uSun)))`)} reflectedLight.directSpecular *= mix(1., smoothstep(.86, 1., vOpen), wetSkin); reflectedLight.indirectSpecular *= ${BROWN} * shine * shine * shut * shut * (1. - .5 * (1. - roughnessFactor) * step(.5, vRest.y) * step(.5, vGloss));`,
      )
      .replace('#include <opaque_fragment>', GLOW('.55', false, SHEEN, '(1. - horny) * (1. - wetSkin) * shut'));
  };
  m.customProgramCacheKey = () => 'skin32';
  return m;
}
// Nose leather is a mosaic of small moist pads; hooves are horn with rings. Returns the slope of the pattern (metres per metre):
// differences between neighbouring pixels would show as little squares
const LEATHER = `
vec3 hide(vec3 p, float g, inout vec3 col, inout float ro) {
  if (p.y < .30) { float ring = sin(p.y * 900. + 3. * sin(p.z * 40.)) * .5 + .5; ro = mix(ro, .52 + .20 * ring, g); col = mix(col, vec3(.030, .024, .020) * (.8 + .5 * ring), g * .7); return vec3(0., .09 * cos(p.y * 900. + 3. * sin(p.z * 40.)) * g * smoothstep(.0035, .0012, fwidth(p.y)), 0.); }
  vec3 q = p * 420.; vec2 a = vec2(q.x, q.y + q.z * .6), c = floor(a), wa = fwidth(a); float fine = smoothstep(.50, .14, max(wa.x, wa.y)), d1 = 9., d2 = 9.; vec2 r1 = vec2(0.), r2 = vec2(0.);
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 o = c + vec2(x, y); vec2 r = o + .5 + .38 * sin(vec2(dot(o, vec2(127.1, 311.7)), dot(o, vec2(269.5, 183.3)))) - a; float d = dot(r, r); if (d < d1) { d2 = d1; r2 = r1; d1 = d; r1 = r; } else if (d < d2) { d2 = d; r2 = r; } }
  d1 = sqrt(d1); d2 = sqrt(d2); float k = clamp((d2 - d1) / .45, 0., 1.), pad = mix(.62, k * k * (3. - 2. * k), fine), damp = .5 + .5 * sin(p.x * 160. + 2. * sin(p.y * 210.)) * sin(p.z * 190.);
  ro = mix(ro, .57 - .23 * damp * pad, g); col = mix(col, mix(vec3(.030, .022, .020), vec3(.060, .047, .043), pad), g * .85); 
  vec2 away = (r1 / max(d1, 1e-3) - r2 / max(d2, 1e-3)) * (6. * k * (1. - k) / .45) * (.00038 * 420.) * fine * g; return vec3(away.x, away.y, .6 * away.y);
}`;

// The hair only shows where the skin turns away from the viewer, yet the shells wrap the whole animal: triangles that face the
// viewer, or the far side, are thrown away before they are drawn. A corner without a place (not a number) does that on every
// graphics chip we know, but no standard promises it, so it is tried once on a scrap of a picture; if not, nothing is thrown away
let drops;
const canDrop = () => {
  if (drops !== undefined) return drops;
  drops = false;
  if (typeof document === 'undefined') return drops;
  const c = document.createElement('canvas');
  c.width = c.height = 4;
  const g = c.getContext('webgl2', { antialias: false, preserveDrawingBuffer: true });
  if (!g) return drops;
  const p = g.createProgram();
  for (const [kind, text] of [
    [
      g.VERTEX_SHADER,
      '#version 300 es\nuniform vec4 gone; uniform int which; void main() { vec2 q = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 4. - 1.; if (gl_VertexID == which) { gl_Position = gone; return; } gl_Position = vec4(q, 0., 1.); }',
    ],
    [g.FRAGMENT_SHADER, '#version 300 es\nprecision mediump float; out vec4 o; void main() { o = vec4(1.); }'],
  ]) {
    const s = g.createShader(kind);
    g.shaderSource(s, text);
    g.compileShader(s);
    g.attachShader(p, s);
  }
  g.linkProgram(p);
  if (g.getProgramParameter(p, g.LINK_STATUS)) {
    g.useProgram(p);
    g.uniform4f(g.getUniformLocation(p, 'gone'), NaN, NaN, NaN, NaN);
    const px = new Uint8Array(64),
      lit = which => {
        g.clearColor(0, 0, 0, 0);
        g.clear(g.COLOR_BUFFER_BIT);
        g.uniform1i(g.getUniformLocation(p, 'which'), which);
        g.drawArrays(g.TRIANGLES, 0, 3);
        g.readPixels(0, 0, 4, 4, g.RGBA, g.UNSIGNED_BYTE, px);
        return px.some(x => x > 0);
      };
    drops = lit(-1) && !lit(0) && !lit(1) && !lit(2);
  }
  g.getExtension('WEBGL_lose_context')?.loseContext();
  return drops;
};

const FUR_V = `
uniform vec4 uGone; uniform float uCoarse, uNear; flat varying float vLow;
attribute vec4 fur; attribute float open; uniform float uLayers; uniform vec3 uSway; uniform float uFurK; uniform vec4 uSoak; varying float vH, vLen, vOpen, vMean; varying vec4 vFlow; `;
// Shells lift the painted hairs off the skin: the same height map decides how far each one reaches.
export function furMaterial(sh, layers, k, tint, C) {
  const m = new THREE.MeshLambertMaterial({ map: sh.map, normalMap: sh.normalMap, normalScale: new THREE.Vector2(0.9, 0.9), color: tint });
  covered(m);
  m.defines = { FEW_TAPS: '' };
  m.userData.u = {
    uLayers: { value: layers },
    uSway: { value: new THREE.Vector3() },
    uFurK: { value: k },
    uHair: { value: sh.normalMap },
    uSun,
    uCoarse: { value: 0 },
    uGone: { value: new THREE.Vector4(NaN, NaN, NaN, NaN) },
  };
  if (canDrop()) m.defines.DROPS = '';
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, uniforms, m.userData.u, { uWarm }, strands(), C);
    s.vertexShader = s.vertexShader
      .replace('#include <shadowmap_vertex>', SHADOW_V)
      .replace('#include <common>', '#include <common>' + FUR_V + SKYLIGHT + DRESS_V_PARS)
      .replace(
        '#include <normal_vertex>',
        `#include <normal_vertex>
      // how far the skin has to turn away before a hair can reach up to this shell (the fragments work it out from the same numbers)
      float need = clamp(.04 + .72 * (float(gl_InstanceID) + 1.) / uLayers, 0., 1.); vLow = mix(mix(.42, .33, uNear), mix(.80, .74, uNear), .5 - sin(asin(1. - 2. * need) / 3.));
      #ifdef DROPS
      { float face = dot(vNormal, normalize(-(modelViewMatrix * (skinMatrix * vec4(position, 1.))).xyz)); if (fur.w < .0008 || face < -.25 - .20 * uCoarse || 1. - face < vLow - .16 - .16 * uCoarse) { gl_Position = uGone; return; } }
      #endif
      vSky = skyLight(inverseTransformDirection(vNormal, viewMatrix));`,
      )
      .replace(
        '#include <skinning_vertex>',
        `#include <skinning_vertex>
      float soaked = max(uSoak.z, uSoak.y * smoothstep(.05, -.05, position.y - uSoak.x));
      float h = (float(gl_InstanceID) + 1.) / uLayers; vec3 comb = (skinMatrix * vec4(fur.xyz, 0.)).xyz; float len = min(fur.w, .055) * uFurK * (1. - .5 * soaked);
      len *= mix(.45, 1., smoothstep(vLow, vLow + .30, 1. - dot(vNormal, normalize(-(modelViewMatrix * (skinMatrix * vec4(position, 1.))).xyz)))); // lying on the skin where the shell begins
      transformed += normalize(objectNormal) * len * (.42 * h - .12 * h * h) + (comb * .85 + uSway * (5. * len + .1) + vec3(0., -.35, 0.) * smoothstep(.04, .09, fur.w)) * len * pow(h, 1.4);
      vH = h; vLen = len; vFlow = fur; vOpen = open; vMean = mix(.35, .69, smoothstep(.002, .030, fur.w)) + .10 * smoothstep(.04, .07, fur.w); restPose(position, normal);`,
      );
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <common>',
        '#include <common>\nflat varying float vLow; varying float vH, vLen, vOpen, vMean; varying vec4 vFlow; uniform sampler2D uHair; uniform vec3 uSun; varying vec3 vSky;' +
          STRANDS +
          DRESS_F_PARS('.030'),
      )
      .replace(
        '#include <map_fragment>',
        `vec3 rpx = dFdx(vRest), rpy = dFdy(vRest); float edge = 1. - abs(dot(normalize(vNormal), normalize(vViewPosition))); if (edge < vLow || vLen < .0015) discard;
      #include <map_fragment>
      vec3 hairT = texture2D(uHair, vMapUv).xyz; float hairH = hairT.z; vec2 st = vec2(0.);
      if (uNear > 0. && dot(vFlow.xyz, vFlow.xyz) > .04) { st = strandsAt(vRest, normalize(vRestN), normalize(vFlow.xyz), rpx, rpy, vec2(7., 4.6)) * uNear; hairH = clamp(hairH + .70 * st.x, 0., 1.); }
      // from further off all hairs of a patch look equally tall, and the shell would end in a line: there it thins out over a hand's breadth
      vec2 tx = fwidth(vMapUv) * vec2(textureSize(uHair, 0)); float blur = smoothstep(1.2, 5., max(tx.x, tx.y)) * (1. - .6 * uNear);
      float tall = hairH * smoothstep(mix(.42, .33, uNear), mix(.80, .74, uNear), edge), cut = .20 + .72 * vH, e = max(fwidth(tall) * .6, mix(.05, .26, blur)), al = smoothstep(cut - e, cut + e, tall) * smoothstep(vLow, vLow + mix(.04, .26, blur), edge); if (al < .06) discard;`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `float bald, none = 0.; vec2 tilt = (hairT.xy * 2. - 1.) * normalScale;
        diffuseColor.rgb *= vOwn; ${LIFT}
        diffuseColor.rgb *= mix(.95, 1.08, vH) * (1. + .55 * st.x);
        naked = smoothstep(.95, .75, vOpen); dress(diffuseColor.rgb, none, tilt, hairH, hairH - vMean, 0., bald); if (bald > .5) discard; diffuseColor.a = al;
        normal = normalize(tbn * vec3(tilt, sqrt(max(.05, 1. - dot(tilt, tilt)))));`,
      )
      .replace('#include <opaque_fragment>', 'float open = mix(1., vOpen, .85);' + AMBIENT + GLOW('.55', false, '', 'open'));
  };
  m.customProgramCacheKey = () => 'fur23';
  return m;
}
const LOCK = new THREE.Color().setRGB(2.0, 2.12, 2.3, THREE.LinearSRGBColorSpace); // the picture of a lock is grey and darker than the coat it stands on
// loose locks: mane, throat, belly and the back of the thighs
export function lockMaterial(sh, tint, C) {
  const m = new THREE.MeshLambertMaterial({ map: sh.lock, vertexColors: true, side: THREE.DoubleSide, color: new THREE.Color(tint).multiply(LOCK) });
  covered(m);
  m.defines = { FEW_TAPS: '' };
  m.userData.u = { uSway: { value: new THREE.Vector3() }, uCoat: { value: sh.map }, uShow: { value: 1 }, uMane: { value: 0 } }; // uMane: 1 = it has the dark mane of an elk
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, uniforms, m.userData.u, { uSun, uWarm }, C);
    s.vertexShader = s.vertexShader
      .replace('#include <shadowmap_vertex>', SHADOW_V)
      .replace(
        '#include <common>',
        '#include <common>\nattribute vec3 sway; attribute vec2 root; varying float vPick, vOpen; varying vec2 vRoot; uniform vec3 uSway; uniform vec4 uSoak;' +
          SKYLIGHT +
          DRESS_V_PARS,
      )
      .replace('#include <normal_vertex>', '#include <normal_vertex>\nvSky = skyLight(inverseTransformDirection(vNormal, viewMatrix));')
      .replace(
        '#include <skinning_vertex>',
        `#include <skinning_vertex>
        float soaked = max(uSoak.z, uSoak.y * smoothstep(.05, -.05, position.y - uSoak.x));
        // long hair hangs: when the neck goes down the locks swing round until they point at the ground again, but not into the skin
        vec3 out_ = normalize(objectNormal), hang = (vec3(0., -1., 0.) - (skinMatrix * vec4(0., -1., 0., 0.)).xyz) * sway.x * .9; hang -= out_ * min(dot(hang, out_), 0.);
        transformed += hang + uSway * sway.x * 7. * (1. - .5 * soaked) - out_ * sway.x * .16 * soaked; vPick = sway.y; vOpen = sway.z; vRoot = root; restPose(position, normal);`,
      );
    s.fragmentShader = s.fragmentShader
      .replace('#include <normal_fragment_begin>', 'float faceDirection = 1.; vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;')
      .replace(
        '#include <common>',
        '#include <common>\nuniform vec3 uSun; uniform sampler2D uCoat; uniform float uShow, uMane; varying float vPick, vOpen; varying vec2 vRoot; varying vec3 vSky;' +
          DRESS_F_PARS('.060'),
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        // the long hair of mane and throat hangs in many layers and keeps the light out: it is the darkest of the coat
        float deep = mix(1., .35, smoothstep(.58, .82, vRest.z) * step(0., vPick) * uMane);
        float strand = clamp((diffuseColor.r / diffuse.r - .35) * 1.9, 0., 1.); diffuseColor.rgb *= mix(.60, 1., deep);
        diffuseColor.rgb *= textureLod(uCoat, vRoot, log2(float(textureSize(uCoat, 0).x)) - 9.).rgb; /* the coat around its root, not one single hair */ float edge = 1. - abs(dot(normalize(vNormal), normalize(vViewPosition))); diffuseColor.a *= smoothstep(vPick - .10, vPick + .16, edge) * uShow; if (diffuseColor.a < .12) discard; diffuseColor.a = smoothstep(.12, .62, diffuseColor.a);`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `float bald, none = 0.; vec2 tilt = vec2(0.); diffuseColor.rgb *= vOwn; ${LIFT} dress(diffuseColor.rgb, none, tilt, .4 + .6 * strand, strand - .5, 0., bald); if (bald > .8 && vPick < .4) discard;`,
      )
      .replace('#include <opaque_fragment>', 'float open = mix(1., vOpen, .85);' + AMBIENT + GLOW('(vPick < 0. ? .28 : .5)', false, '', 'open * deep')); // the pale hair in the ears would burn out
  };
  m.customProgramCacheKey = () => 'lock26';
  return m;
}
// ears and antlers: rain and snow reach them, and the front tines keep the blood of whoever they went into
export function plainMaterial(o, { rim, thin, key, horn = false }, C) {
  const m = new THREE.MeshStandardMaterial(o);
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, uniforms, { uSun, uSoak: C.uSoak, uDirt: C.uDirt, uGore: C.uGore, uVelvet: C.uVelvet });
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vRestN, vRest;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRestN = normal; vRest = position;');
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <common>',
        '#include <common>\nuniform vec3 uSun; uniform vec4 uSoak, uDirt; uniform vec2 uGore; uniform float uVelvet; varying vec3 vRestN, vRest;',
      )
      .replace(
        '#include <normal_fragment_maps>',
        NRM +
          'diffuseColor.rgb *= 1. - .42 * uSoak.z; roughnessFactor = mix(roughnessFactor, .34, uSoak.z * .8); { float sn = smoothstep(.55, .95, vRestN.y + .25 * mapN.x) * smoothstep(.25, .9, uDirt.w); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.78, .82, .88), sn); roughnessFactor = mix(roughnessFactor, .7, sn); }' +
          (horn ? GORE : ''),
      )
      .replace('#include <opaque_fragment>', horn ? GLOW(`mix(${rim}, .85, uVelvet)`, thin, '', 'uVelvet') : GLOW(rim, thin));
  };
  m.customProgramCacheKey = () => key;
  return m;
}
// only the ends of the brow and bez tines go in: a thin film there, wiped into streaks, with the horn showing through
const GORE = `
  if (uVelvet > 0.) { vec3 q = vRest * 620.; float fuzz = .5 + .5 * sin(q.x + 2. * sin(q.y * .7)) * sin(q.y * 1.1 + 2. * sin(q.z * .6)), blot = .5 + .5 * sin(vRest.x * 60. + 2. * sin(vRest.y * 43.)) * sin(vRest.z * 51. + vRest.y * 24.);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.140, .092, .060) * (.66 + .36 * fuzz + .32 * blot), uVelvet); roughnessFactor = mix(roughnessFactor, .96, uVelvet); normal = normalize(mix(normal, normalize(vNormal), .85 * uVelvet)); }
  if (uGore.x * (1. - uVelvet) > .01) { float front = smoothstep(1.43, 1.64, vRest.z) * smoothstep(2.35, 2.05, vRest.y), bend = vRest.z * 15., streak = (.5 + .5 * sin(vRest.x * 210. + 2. * sin(bend) + 9. * vRest.y)) * (.55 + .45 * sin(vRest.y * 170. - 60. * vRest.z + 2. * sin(bend * 1.7)));
    float gore = smoothstep(.62, 1.02, front * (.35 + .60 * uGore.x) + .55 * streak * min(1., front * 3.)) * smoothstep(0., .2, uGore.x), thick = gore * smoothstep(.45, .85, streak + .25 * front);
    diffuseColor.rgb *= mix(vec3(1.), mix(vec3(.52, .30, .20), vec3(.66, .150, .110), uGore.y), gore); diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(.045, .012, .007), vec3(.105, .0070, .0055), uGore.y), thick * .75); roughnessFactor = mix(roughnessFactor, mix(.7, .32, uGore.y), gore); }`;
// Tongue, gums, teeth, lids: colour and moisture come with the points of the mesh. It gets darker towards the throat, and flesh
// lets a little red light through where the sun grazes it.
export function fleshMaterial(o, muzzle = null) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, envMapIntensity: 0.55, ...o });
  m.onBeforeCompile = s => {
    if (muzzle) s.uniforms.uMuzzle = { value: new THREE.Vector2(muzzle.head, muzzle.front) };
    s.uniforms.uFur = { value: muzzle?.fur ? 1 : 0 }; // a lid: it takes as much light of the sky as the hair around it
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float gloss; varying float vGloss, vDeep; varying vec3 vBit; uniform vec2 uMuzzle;')
      // how far back in the mouth a point is: where it lies at rest, or, with a muzzle given (the joint of the head and how far the mouth
      // reaches), where it is now, seen from the head, so that a tongue that hangs out is in the open
      .replace(
        '#include <skinning_vertex>',
        !muzzle
          ? '#include <skinning_vertex>\nvBit = position; vGloss = gloss; vDeep = smoothstep(1.40, 1.64, position.z);'
          : `#include <skinning_vertex>
      mat4 skull = getBoneMatrix(uMuzzle.x); vBit = position; vGloss = gloss; vDeep = smoothstep(uMuzzle.y - .20, uMuzzle.y + .02, dot(skull[2].xyz, (skinMatrix * vec4(position, 1.)).xyz - skull[3].xyz) / dot(skull[2].xyz, skull[2].xyz));`,
      );
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vGloss, vDeep; varying vec3 vBit; uniform float uFur;')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(mix(roughness, .30, vGloss), .24, fleshy);')
      // tongue and gums are painted red, to be told from teeth and leather. Alive they are a greyish pink, paler where the paint is paler
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        float fleshy = smoothstep(1.5, 2.6, vColor.r / (vColor.g + .02)) * smoothstep(.10, .20, vColor.r);
        diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(dot(diffuseColor.rgb, vec3(.45, .35, .20))), diffuseColor.rgb, .34) * vec3(1.38, 1.30, 1.46), fleshy);`,
      )
      // fine bumps all over the tongue break up the wet shine; too small to see, they are gone before they could flicker
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        { vec3 q = vBit * 2300.; normal = normalize(normal + .30 * fleshy * smoothstep(2.6, .9, length(fwidth(q))) * vec3(sin(q.x + 1.7 * sin(q.z * .43)), sin(q.y + 2.1 * sin(q.x * .37)), sin(q.z + 1.9 * sin(q.y * .41)))); }`,
      )
      .replace(
        '#include <aomap_fragment>',
        `float shut = mix(.22, .80, vDeep); float out_ = fleshy * vDeep; reflectedLight.indirectDiffuse *= shut * (1. + 1.1 * out_ + 1.8 * uFur); reflectedLight.indirectSpecular *= shut * shut * mix(.55, 1.5, out_); reflectedLight.directSpecular *= mix(.6, 1.8, out_); ${HELD('reflectedLight.directSpecular', '.30')}
        reflectedLight.directDiffuse = mix(reflectedLight.directDiffuse, reflectedLight.directDiffuse * vec3(1.05, .97, .96), fleshy) * mix(.45, .85, vDeep);`,
      );
  };
  m.customProgramCacheKey = () => (muzzle ? 'flesh6' : 'flesh6r');
  return m;
}
// Eyes: a dark brown iris with a level bar of a pupil under a wet cornea. The cornea mirrors a sharp horizon, which the soft
// reflections of the scene can't, and the upper lid throws a shadow over the top of the ball.
export function eyeMaterial(ball) {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.3, envMapIntensity: 0.12 });
  m.userData.u = { uGlint: { value: new THREE.Vector2(0, 1) } }; // the bright window in the eye: how far it has given way to the lid, and how small it is
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, uniforms, m.userData.u, { uSun, uBall: { value: new THREE.Vector4(ball.x, ball.y, ball.z, ball.r) } }, AMB);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vRest, vLevel, vBrow;')
      .replace(
        '#include <skinning_vertex>',
        '#include <skinning_vertex>\nvRest = position; vLevel = vec3(0., 1., 0.) * mat3(skinMatrix); vBrow = normalMatrix * (mat3(skinMatrix) * vec3(0., 1., 0.));',
      );
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <common>',
        '#include <common>\nvarying vec3 vLevel, vBrow; uniform vec2 uGlint; uniform vec3 uSun, uSunC; uniform vec4 uBall; varying vec3 vRest; float shadeL;' +
          AMB_PARS,
      )
      .replace(
        '#include <map_fragment>',
        `vec3 look = (vRest - vec3(sign(vRest.x) * uBall.x, uBall.yz)) / uBall.w; look.x *= sign(vRest.x); look = normalize(look);
        // the ball rolls in its socket: the bar stays level with the horizon while the head goes down to graze
        vec3 lv = normalize(vLevel); lv.x *= sign(vRest.x); lv = normalize(mix(vec3(0., 1., 0.), lv, .85)); vec3 ax = normalize(vec3(.99, -.03, .14)), rt = normalize(cross(lv, ax)), hi = cross(ax, rt); vec2 e = vec2(dot(look, rt), dot(look, hi)); float r = length(e), an = atan(e.y, e.x);
        float fib = .5 + .25 * sin(an * 47. + 3. * sin(an * 9.)) + .25 * sin(an * 83. + r * 20.), iris = smoothstep(.80, .74, r);
        float bar = length(max(abs(e) - vec2(.30, .055), 0.)) - .115, pupil = smoothstep(.030, -.015, bar);
        vec3 c = mix(vec3(.018, .0095, .0062), vec3(.052, .025, .0125), fib * smoothstep(.75, .30, r)) * mix(1., .45, smoothstep(.55, .78, r)); c = mix(vec3(.040, .026, .020), c, iris); c = mix(vec3(.26, .205, .175), c, smoothstep(.22, .36, dot(look, ax))); c = mix(c, vec3(.0030, .0034, .0048), pupil);
        shadeL = 1. - .82 * smoothstep(.02, .62, look.y + .10 * look.z); diffuseColor.rgb = c * mix(.35, 1., shadeL);`,
      )
      .replace(
        '#include <opaque_fragment>',
        `{ vec3 V = normalize(vViewPosition), N = normalize(vNormal), R = reflect(-V, N); float up = dot(R, uUp), F = .025 + .975 * pow(1. - max(dot(N, V), 0.), 5.), tree = .055 * sin(R.x * 23. + 2. * sin(R.z * 17.)) + .03 * sin(R.x * 61. + R.z * 44.);
          float sky = smoothstep(.02, .055, up - .10 - tree), sunny = max(dot(R, uSun), 0.); vec3 mirror = mix(uGnd * .30, uSky * (.75 + 1.1 * pow(sunny, 6.)), sky);
          // the bright part of the sky behind whoever looks: a small soft window in the upper half of the eye, there in any light. A lid that
          // comes down pushes it along and makes it smaller, but an eye that is open at all keeps it
          vec3 aside = normalize(cross(uUp, V)), brow = normalize(vBrow); vec2 win = vec2(dot(R, aside) + .16, dot(R, uUp) - .52) + uGlint.x * vec2(dot(brow, aside), dot(brow, uUp));
          float open_ = smoothstep(.29, .15, length(win * vec2(1., 1.5)) * uGlint.y) * smoothstep(0., .3, dot(R, V));
          outgoingLight += uSky / (1. + .9 * uSky) * open_ * .68 + mirror * F * .85 * mix(.10, 1., shadeL) + uSunC * treeLit * mapLit * F * 22. * smoothstep(.9975, .9992, sunny); }
        #include <opaque_fragment>`,
      );
  };
  m.customProgramCacheKey = () => 'eye8';
  return m;
}

// soft edges through multisampling: no sorting, no blending
export const covered = m => {
  m.alphaToCoverage = true;
  return m;
};
