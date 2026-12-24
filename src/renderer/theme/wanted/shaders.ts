// The Wanted theme's shaders. The wall is a set of pictures (made once from a 3d scene): how it looks, how paint on it would be lit, and its light from the burning drum and the
// tube, with its depth. The live parts are drawn over them with the camera those pictures were
// taken with: flames, embers, dust in the sun, leaves, the working can.

const HEAD = `#version 300 es
precision highp float;
precision highp int;
#define sat(a) clamp(a, 0., 1.)
uniform float uT;
`;
// colours in the pictures (and in the frame, where floats can't be drawn to) are sqrt(c / (1 + c))
const CODE = `
vec3 dec(vec3 e) { vec3 r = min(e * e, .9965); return r / (1. - r); }
float dec1(float e) { float r = min(e * e, .9965); return r / (1. - r); }
`;
const OUT = `
uniform float uHdr;
vec3 enc(vec3 c) { return uHdr > .5 ? c : sqrt(c / (1. + c)); }
`;
const HASH = `
float h11(float p) { p = fract(p * .1031); p *= p + 33.33; p *= p + p; return fract(p); }
float h12(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
`;
// the picture's camera, moved sideways a little; what lies in the wall's plane stays put. screen:
// the part of the picture that is seen (offset, size), y down
const CAMERA = `
uniform mat4 uCam;
uniform vec4 uView;
uniform vec3 uEye;
uniform vec3 uShift; // x, y (metres), focal length in picture heights
uniform float uPan;
const float WALL = 1. / 10.4, ASPECT = 2.1;
vec4 place(vec3 w) {
  vec4 p = uCam * vec4(w, 1.);
  vec2 s = p.xy / p.w;
  s -= uShift.xy * uShift.z * 2. * (1. / p.w - WALL) / vec2(ASPECT, 1.);
  s.x -= uPan * uView.z * 2.;
  // picture (-1..1) to the part of it on screen
  vec2 u = vec2(s.x * .5 + .5, .5 - s.y * .5);
  u = (u - uView.xy) / uView.zw;
  return vec4((u.x * 2. - 1.) * p.w, (1. - u.y * 2.) * p.w, 0., p.w);
}
`;
// where the low sun reaches: under the deck, between the pillars, over the parapet
const SUN = `
const vec3 S = vec3(.76858, .17365, .61573);
float sunVis(vec3 p) {
  float v = 1., sl = length(S.xz), t = (6.3 - p.z) / S.z;
  if (t > 0.) { float w = .02 + .006 * t; v *= 1. - smoothstep(7.5 - w, 7.5 + w, p.y + S.y * t); }
  t = (4.6 - p.z) / S.z;
  if (t > 0.) { float d = abs(mod(p.x + S.x * t, 12.) - 6.) * S.z / sl, w = .012 + .0085 * t; v *= smoothstep(.6 - w, .6 + w, d); }
  t = (7.6 - p.z) / S.z;
  if (t > 0.) { float w = .01 + .006 * t, g = smoothstep(1.86, 1.92 + w, abs(mod(p.x + S.x * t, 4.) - 2.)); v *= max(g, smoothstep(.86 - w, .86 + w, p.y + S.y * t)); }
  return v;
}
`;

export const SCREEN_VS = `#version 300 es
out vec2 vUv;
void main() { vec2 p = vec2(gl_VertexID == 1 ? 3. : -1., gl_VertexID == 2 ? 3. : -1.); vUv = vec2(p.x * .5 + .5, .5 - p.y * .5); gl_Position = vec4(p, 0., 1.); }`;

/** the wall with its paint */
export const WALL_FS = `${HEAD}${CODE}${OUT}${HASH}
in vec2 vUv;
out vec4 o;
uniform sampler2D uPlate, uLight, uPaint, uArtA, uArtB, uRev, uNoise;
uniform vec4 uView;
uniform vec3 uShift;
uniform mat3 uWall; // picture (y down) to the artwork's place on the bay
uniform float uPan, uProg, uHasWall, uFire, uTube;
const vec2 A0 = vec2(.02, .2), A1 = vec2(.96, .8);
vec4 art(sampler2D s, vec2 b) { vec2 u = (b - A0) / A1; return u.x < 0. || u.x > 1. || u.y < 0. || u.y > 1. ? vec4(0.) : textureLod(s, u, 0.); }
void main() {
  vec2 u = uView.xy + vUv * uView.zw;
  u.x += uPan * uView.z;
  u.x = 1. - abs(1. - mod(u.x, 2.)); // past its ends the picture turns round
  vec2 k = uShift.xy * uShift.z * vec2(1. / 2.1, -1.);
  vec2 v = u;
  for (int i = 0; i < 2; i++) v = clamp(u + k * (textureLod(uLight, v, 0.).b / 1.5 - 1. / 10.4), 0., 1.);
  vec3 c = dec(texture(uPlate, v).rgb), l = textureLod(uLight, v, 0.).rgb;
  c += vec3(2., .66, .1) * dec1(l.r) * uFire - vec3(.69, 1.28, .38) * dec1(l.g) * (1. - uTube);
  if (uHasWall > .5) {
    vec3 q = uWall * vec3(v, 1.);
    vec2 b = q.xy / q.z;
    float water = step(1., b.y);
    // in the puddles the wall stands on its head
    if (water > .5) { float w = textureLod(uNoise, vec2(b.x * 3., b.y * 9. + uT * .05), 0.).r - .5; b = vec2(b.x + w * .012, 2. - b.y); }
    vec4 a = art(uArtA, b), n = uProg > 0. ? art(uArtB, b) : vec4(0.);
    // most of the wall is bare
    if (max(a.a, n.a) > 0.) {
      vec3 m = dec(textureLod(uPaint, v, 0.).rgb);
      float lum = max(m.r, m.g), g = h12(floor(b * vec2(1980., 990.))), s = 0., fr = 0.;
      if (uProg > 0.) {
        fr = uProg * 1.06 - textureLod(uRev, (b - A0) / A1, 0.).r - (textureLod(uNoise, b * vec2(11.4, 5.7), 0.).g - .5) * .03 - (g - .5) * .02;
        s = uProg >= 1. ? 1. : smoothstep(-.004, .022, fr);
      }
      vec4 p = mix(a, n, s);
      float cov = p.a, hard = smoothstep(g - .18, g + .18, cov * 1.02);
      cov = mix(cov, hard, .8 * step(.004, cov) * step(cov, .996));
      cov *= step(.015, lum);
      vec3 pc = pow(p.rgb / max(p.a, .004), vec3(2.2));
      float top = max(pc.r, max(pc.g, pc.b));
      vec3 lit = pc * mix(.62, 1., smoothstep(0., .35, top)) * m;
      c = mix(mix(c, lit + vec3(.05, .043, .025), cov * smoothstep(.015, .1, lum)), max(c + cov * (lit - .2 * m), 0.), water);
      // wet paint flashes as it lands
      if (uProg > 0. && lum > .015) c += pow(n.rgb / max(n.a, .004), vec3(2.2)) * step(.01, n.a) * exp(-fr * fr * 900.) * step(.001, uProg) * step(uProg, .999) * .9 * (1. - water);
    }
  }
  o = vec4(enc(c), 1.);
}`;

/** the wall and the sprites together, and the picture's grade: a yellow filter, hard contrast, murk in the shadows, a vignette, grain */
export const POST_FS = `${HEAD}${CODE}${HASH}
in vec2 vUv;
out vec4 o;
uniform sampler2D uFrame, uParts;
uniform float uHdr, uExp, uMurk, uYel, uBlur, uFade, uShow;
vec3 light(vec3 c) { return uHdr > .5 ? min(c, 40.) : dec(min(c, 1.)); }
vec3 S(vec2 u) { return light(texture(uFrame, vec2(u.x, 1. - u.y)).rgb); }
void main() {
  vec3 c;
  if (uBlur > .002) {
    float j = h12(gl_FragCoord.xy) - .5;
    c = vec3(0.);
    for (int i = 0; i < 14; i++) c += S(vec2(vUv.x + ((float(i) + j) / 13. - .5) * uBlur, vUv.y));
    c /= 14.;
  } else {
    // the wall with what flies in front of it, pixel for pixel
    ivec2 at = ivec2(gl_FragCoord.xy);
    c = texelFetch(uFrame, at, 0).rgb;
    if (uShow > .5) { vec4 p = texelFetch(uParts, at, 0); c = c * (1. - p.a) + p.rgb; }
    c = light(c);
  }
  c *= uExp * (1. - .26 * uMurk) * mix(vec3(1.), vec3(1.13, 1., .6), uYel);
  c = sat((c * (2.51 * c + .03)) / (c * (2.43 * c + .59) + .14));
  const vec3 L = vec3(.30, .59, .11);
  float l = dot(c, L), s = max(c.r, max(c.g, c.b)) - min(c.r, min(c.g, c.b));
  vec3 tone = mix(vec3(.66, .60, .38), vec3(1.05, .985, .78), smoothstep(0., .75, l)) * l * 1.04;
  c = mix(c, tone, uYel * .42 * (1. - .75 * smoothstep(.25, .7, s)));
  c = max(c - .02, 0.) * 1.02;
  c = mix(c, c * c * (3. - 2. * c), .58);
  c *= mix(vec3(1.), vec3(1., .975, .84), uYel);
  float g = dot(c, L);
  c = mix(c, mix(c, vec3(g), .24) * mix(vec3(.5, .66, .52), vec3(1., .93, .7), smoothstep(0., .55, g)), uMurk * .95);
  c = pow(sat(c), vec3(1. / 2.2));
  c *= 1. - (.42 + .26 * uMurk) * smoothstep(.32, .95, length((vUv - .5) * vec2(1.05, 1.12)));
  c += (h12(gl_FragCoord.xy + fract(uT) * 61.) - .5) * .045 * (1. - .6 * g);
  o = vec4(sat(c) * uFade, 1.);
}`;

/** flames over the drum */
export const FLAME_VS = `${HEAD}${CAMERA}
uniform vec3 uAt;
out vec2 vUv;
void main() {
  vUv = vec2(gl_VertexID & 1, gl_VertexID >> 1);
  vec3 r = normalize(cross(vec3(0., 1., 0.), uEye - uAt));
  gl_Position = place(uAt + r * (vUv.x - .5) * .95 + vec3(0., (vUv.y - .5) * 1.45, 0.));
}`;
export const FLAME_FS = `${HEAD}${OUT}
in vec2 vUv;
out vec4 o;
uniform sampler2D uNoise;
uniform float uSeed;
void main() {
  vec2 u = vUv;
  float s = uSeed;
  float n = texture(uNoise, vec2(u.x * .42 + s, u.y * .34 - uT * .42)).r * .6 + texture(uNoise, vec2(u.x * .9 - s, u.y * .7 - uT * .85)).g * .4;
  float n2 = texture(uNoise, vec2(u.x * .75 + s * 1.7, u.y * .28 - uT * .62)).g;
  float sway = (texture(uNoise, vec2(s, u.y * .16 - uT * .3)).r - .5) * .75 * u.y;
  float w = .40 * pow(max(1. - u.y, 0.), .55) * (.72 + .28 * sin(min(u.y * 5., 1.57)));
  float x = abs(u.x - .5 + sway + (n - .5) * .42 * sqrt(u.y));
  float d = 1. - smoothstep(w * .25, w + .02, x);
  float f = smoothstep(.20, .95, d * (1.15 - .55 * u.y) - (1. - n2) * (.45 + 1.35 * u.y) * .95 + n * .5) * smoothstep(0., .05, u.y) * (1. - smoothstep(.80, .98, u.y));
  vec3 c = mix(vec3(1.5, .2, .01), vec3(3.4, 1.5, .22), smoothstep(.3, 1., f)) * f;
  // and their glow in the air
  c += vec3(.5, .16, .03) * exp(-dot((u - vec2(.5, .35)) * vec2(3.2, 2.6), (u - vec2(.5, .35)) * vec2(3.2, 2.6))) * smoothstep(0., .2, min(u.x, 1. - u.x)) * smoothstep(0., .12, 1. - u.y) * smoothstep(0., .1, u.y);
  o = vec4(enc(c), 0.);
}`;

/** embers rising from the drum (uKind 0) and dust in the sun (uKind 1) */
export const POINTS_VS = `${HEAD}${HASH}${CAMERA}${SUN}
uniform vec3 uAt;
uniform float uKind, uPx;
out vec3 vC;
void main() {
  float i = float(gl_VertexID);
  vec4 r = vec4(h11(i + .7), h11(i * 1.7 + 3.1), h11(i * 2.3 + 9.7), h11(i * 3.1 + 17.3));
  vec3 w;
  if (uKind < .5) {
    float t = fract(uT * (.16 + .2 * r.w) + r.y);
    w = vec3(uAt.x + (r.z - .5) * .4 + sin(t * 9. + r.w * 40.) * .28 * t + t * .7, .95 + t * 3.1, -3.7 + (r.w - .5) * .5 + cos(t * 7. + r.z * 30.) * .3 * t);
    vC = vec3(9., 2.6, .35) * (1. - t) * smoothstep(0., .06, t) * (.55 + .45 * sin(uT * 17. + r.w * 60.));
  } else {
    vec3 b = vec3(16., 5.5, 9.);
    w = r.xyz * b + vec3(uT * .10 + sin(uT * .3 + r.y * 20.) * .3, uT * .035 + sin(uT * .4 + r.x * 30.) * .15, sin(uT * .23 + r.z * 17.) * .4);
    vec3 a = vec3(uEye.x - b.x * .5, 0., -4.9);
    w = mod(w - a, b) + a;
    float d = distance(w, uEye);
    float v = sunVis(w) * smoothstep(1., 2.4, d) * (.35 + 1.8 * pow(max(dot((w - uEye) / d, S), 0.), 4.)) * (.4 + .6 * sin(uT * 1.7 + r.x * 90.));
    vC = vec3(5., 3.6, 1.7) * max(v, 0.) * .8;
  }
  vec4 p = place(w);
  gl_Position = p;
  gl_PointSize = clamp(uPx * (uKind < .5 ? .013 : .011 * (.5 + r.y)) / p.w, 1., 9.);
}`;
export const POINTS_FS = `${HEAD}${OUT}
in vec3 vC;
out vec4 o;
void main() { o = vec4(enc(vC * smoothstep(.5, .12, length(gl_PointCoord - .5))), 0.); }`;

/** leaves drifting through the sun */
export const LEAF_VS = `${HEAD}${HASH}${CAMERA}
out vec2 vUv;
out vec3 vW, vN;
out float vH;
mat3 rx(float a) { float c = cos(a), s = sin(a); return mat3(1, 0, 0, 0, c, s, 0, -s, c); }
mat3 ry(float a) { float c = cos(a), s = sin(a); return mat3(c, 0, -s, 0, 1, 0, s, 0, c); }
mat3 rz(float a) { float c = cos(a), s = sin(a); return mat3(c, s, 0, -s, c, 0, 0, 0, 1); }
void main() {
  float i = float(gl_InstanceID);
  vec4 r = vec4(h11(i + 1.3), h11(i * 1.9 + 5.1), h11(i * 2.7 + 11.7), h11(i * 3.3 + 23.3));
  vUv = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2. - 1.;
  vH = r.w;
  float t = uT * (.55 + .5 * r.w) + r.x * 50.;
  vec3 b = vec3(22., 7.2, 8.5), c = vec3(r.x * b.x - t * .9, r.y * b.y - t * .42, r.z * b.z);
  c.x += sin(t * 1.3 + r.y * 9.) * .45;
  c.z += cos(t * .9 + r.x * 12.) * .5;
  vec3 a = vec3(uEye.x - 11., 0., -4.7);
  c = mod(c - a, b) + a;
  mat3 M = ry(t * 1.7) * rx(t * 2.3 + r.z * 6.) * rz(r.w * 6.);
  vW = c + M * vec3(vUv * .06, 0.);
  vN = M * vec3(0., 0., 1.);
  gl_Position = place(vW);
}`;
export const LEAF_FS = `${HEAD}${OUT}${SUN}
in vec2 vUv;
in vec3 vW, vN;
in float vH;
out vec4 o;
void main() {
  // five points and a stalk
  float a = atan(vUv.x, vUv.y), r = length(vUv);
  float edge = .52 + .36 * pow(abs(cos(a * 2.5 * (1. - .08 * abs(a)))), .8) * (1. - .16 * abs(a));
  if (r > edge && !(abs(vUv.x) < .05 && vUv.y < 0.)) discard;
  vec3 al = mix(mix(vec3(.60, .22, .03), vec3(.72, .42, .06), vH), vec3(.42, .09, .02), step(.8, vH));
  float d = dot(normalize(vN), S), v = sunVis(vW);
  vec3 c = al * (vec3(5.2, 3.8, 1.85) * v * (max(d, 0.) + max(-d, 0.) * .75) + vec3(.44, .39, .275));
  o = vec4(enc(c), 1.);
}`;

/** the can at work, and its mist on the way to the wall */
export const CAN_VS = `${HEAD}${CAMERA}
uniform vec3 uAt;
uniform float uCell, uAngle;
out vec2 vUv;
void main() {
  vec2 q = vec2(gl_VertexID & 1, gl_VertexID >> 1);
  vUv = vec2((q.x + uCell) / 4., 1. - q.y);
  vec2 p = (q - .5) * vec2(.532, 1.044);
  p = mat2(cos(uAngle), sin(uAngle), -sin(uAngle), cos(uAngle)) * p;
  gl_Position = place(uAt + vec3(p + vec2(.0857, .555), 0.));
}`;
export const CAN_FS = `${HEAD}${CODE}${OUT}
in vec2 vUv;
out vec4 o;
uniform sampler2D uCans;
uniform float uShow;
void main() { vec4 t = texture(uCans, vUv); float a = t.a * uShow; o = vec4(enc(dec(t.rgb)) * a, a); }`;
export const MIST_VS = `${HEAD}${CAMERA}
uniform vec3 uFrom, uTo;
out vec2 vUv;
void main() {
  vUv = vec2(gl_VertexID & 1, float(gl_VertexID >> 1) * 2. - 1.);
  vec4 a = place(uFrom), b = place(uTo);
  vec2 pa = a.xy / a.w, pb = b.xy / b.w, d = normalize((pb - pa) * vec2(1.7, 1.) + 1e-5);
  vec2 n = vec2(-d.y / 1.7, d.x);
  vec2 p = mix(pa, pb, vUv.x) + n * vUv.y * mix(.006, .085, vUv.x);
  gl_Position = vec4(p, 0., 1.);
}`;
export const MIST_FS = `${HEAD}${OUT}${HASH}
in vec2 vUv;
out vec4 o;
uniform vec3 uColor;
uniform float uShow;
void main() {
  float e = sat(1. - abs(vUv.y));
  float a = e * e * (3. - 2. * e) * mix(.75, .12, vUv.x) * uShow * (.8 + .4 * h12(gl_FragCoord.xy + fract(uT) * 31.));
  o = vec4(enc(uColor * 1.6) * a, a);
}`;

/** the boat (uUp 1) and the boat upside down (uUp -1), as deep as its distance says */
export const BOAT_VS = `${HEAD}${CAMERA}
layout(location = 0) in vec3 aAt;
layout(location = 1) in vec3 aN;
layout(location = 2) in vec4 aColour;
uniform vec3 uAt;
uniform mat3 uTurn;
uniform float uUp, uFar;
out vec3 vW, vN;
flat out vec4 vC;
void main() {
  vW = uAt + uTurn * aAt;
  vN = uTurn * aN;
  vC = aColour;
  gl_Position = place(vec3(vW.x, vW.y * uUp, vW.z));
  gl_Position.z = (gl_Position.w - uFar) * gl_Position.w;
}`;
export const BOAT_FS = `${HEAD}${SUN}
in vec3 vW, vN;
flat in vec4 vC;
out vec4 o;
uniform vec3 uCan, uEye;
void main() {
  if (vW.y < 0.) discard;
  float cloth = mod(vC.a, 2.);
  vec3 n = normalize(vN), al = vC.a > 1.5 ? uCan : vC.rgb;
  // (cloth and what is inside the rail are seen from both sides)
  if (dot(n, uEye - vW) < 0.) n = -n;
  float d = dot(n, S), v = sunVis(vW);
  vec3 c = al * (vec3(5.2, 3.8, 1.85) * v * (max(d, 0.) + max(-d, 0.) * .6 * cloth) + vec3(.62, .55, .4) * (.62 + .38 * n.y) + vec3(.16, .13, .07) * max(-n.y, 0.));
  // paint shines a little, and it is wet at the waterline
  c += vec3(5.2, 3.8, 1.85) * v * .05 * pow(max(dot(n, normalize(S + normalize(uEye - vW))), 0.), 30.) * (1. - cloth);
  c *= mix(.35, 1., smoothstep(0., .035, vW.y));
  o = vec4(sqrt(c / (1. + c)), 1.);
}`;
// how much of a mirror the ground is, by how paint on the wall shows in it (0: dry). the road's
// own puddle has no such picture: an oval
const WATER = `
uniform sampler2D uPaint;
uniform float uHasWall;
float wet(vec2 u) { vec3 m = dec(textureLod(uPaint, u, 0.).rgb); return max(m.r, m.g); }
`;
export const RINGS_VS = `${HEAD}${CAMERA}
uniform vec3 uAt;
out vec2 vAt;
void main() {
  vAt = (vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2. - 1.) * 1.1;
  gl_Position = place(uAt + vec3(vAt.x, 0., vAt.y));
}`;
export const RINGS_FS = `${HEAD}${CODE}${OUT}${WATER}
in vec2 vAt;
out vec4 o;
uniform vec4 uView;
uniform vec2 uYaw, uSize;
uniform float uPan;
void main() {
  vec2 u = vec2(gl_FragCoord.x, uSize.y - gl_FragCoord.y) / uSize * uView.zw + uView.xy;
  u.x += uPan * uView.z;
  float m = uHasWall > .5 ? smoothstep(.35, 1., wet(u)) : 1. - smoothstep(.3, .5, length(vAt * vec2(1., .8)));
  // distance from the hull
  vec2 p = vec2(uYaw.x * vAt.x - uYaw.y * vAt.y, uYaw.y * vAt.x + uYaw.x * vAt.y);
  p.x -= clamp(p.x, -.26, .26);
  float d = max(length(p) - .06, 0.);
  float ring = sin(d * 44. - uT * 3.1) * .6 + sin(d * 27. - uT * 2.3 + 1.) * .4;
  float fall = exp(-d * 5.5) * smoothstep(1.1, .7, length(vAt)) * m;
  float dark = .55 * exp(-d * 26.) * m;
  o = vec4(enc(vec3(1.1, .92, .58) * max(ring, 0.) * fall * .55) * (uHdr > .5 ? 1. : .25), clamp(max(-ring, 0.) * fall * .5 + dark, 0., 1.));
}`;
export const FLOAT_FS = `${HEAD}${CODE}${OUT}${WATER}
out vec4 o;
uniform sampler2D uBoat, uNoise;
uniform vec4 uView, uCell; // the cell's size; left edge and waterline on screen, px
uniform vec2 uRoom, uSize;
vec4 part(vec4 c) { return vec4(enc(dec(c.rgb / max(c.a, .004))) * c.a, c.a); }
void main() {
  vec2 at = gl_FragCoord.xy - uCell.zw, all = vec2(uCell.x * 2., uCell.y);
  vec4 c = vec4(0.);
  if (at.y < uRoom.y) {
    vec2 u = vec2(gl_FragCoord.x, uSize.y - gl_FragCoord.y) / uSize * uView.zw + uView.xy;
    float m = uHasWall > .5 ? wet(u) / 4.2 : .3 * (1. - smoothstep(.10, .34, -at.y / uRoom.x));
    // the water breaks it, more the further it reaches
    float far = clamp(-at.y / uRoom.x, 0., 1.);
    vec2 n = textureLod(uNoise, vec2(at.x * .15, at.y * .9) / uRoom.x + vec2(uT * .02, uT * .06), 0.).rg - .5;
    vec2 q = at + n * uRoom.x * vec2(.16, .1) * (.25 + far);
    q = vec2(q.x, q.y + uRoom.x);
    if (q.x > 1. && q.x < uCell.x - 1. && q.y > 1. && q.y < uCell.y - 1.) {
      vec4 r = textureLod(uBoat, (q + vec2(uCell.x, 0.)) / all, 0.);
      vec3 l = dec(r.rgb / max(r.a, .004));
      c = vec4(enc(l * min(m, .6)) * r.a, r.a * .8 * smoothstep(.06, .22, m));
    }
  }
  if (at.y >= -uRoom.y) {
    vec4 b = part(texelFetch(uBoat, ivec2(at.x, at.y + uRoom.y), 0));
    c = c * (1. - b.a) + b;
  }
  o = c;
}`;
