/* Extra orb styles: Plasma, Hydrogen, Nimbus, Ion, Mosaic, Gradient, Iridescent, Liquid, Eye.
 *
 * Self-contained like orbModule() so the code exporter can inline orbStyles.toString().
 * Each style is a fragment shader made of PRELUDE + style code + MAIN, plus a list of
 * [uniform, type, key] bindings and a fill step that maps panel values to those keys.
 *
 * Hydrogen, Nimbus, Ion and Mosaic are ported from Orbkit (MIT, Copyright (c) 2026 zzzzshawn,
 * https://github.com/zzzzshawn/orbkit, orbs shdr-11, shdr-21, shdr-13 and shdr-29). Gradient, Iridescent
 * and Liquid are original, written from the published descriptions of the uicapsule
 * Gradient Orb, the React Bits Orb/Iridescence look and the beUi Voice Orb.
 *
 * Every time-based term is loop-safe: fixed motion uses whole cycles of uLoop, and
 * user-set rates arrive as accumulated angles, so changing them never jumps. */
function orbStyles() {
  'use strict';

  /* Credits: Hydrogen, Nimbus, Ion, Mosaic and the Orbkit adapter are from Orbkit
   * (https://github.com/zzzzshawn/orbkit), MIT License, Copyright (c) 2026 zzzzshawn. Permission is
   * hereby granted, free of charge, subject to including the copyright notice and this permission
   * notice in all copies or substantial portions of the Software. THE SOFTWARE IS PROVIDED "AS IS",
   * WITHOUT WARRANTY OF ANY KIND. The studio lighting follows "Magical Marbles in Three.js"
   * (MIT, Copyright (c) 2009 - 2020 Codrops). */


  /* ── Studio lighting ──
   * A procedural stand-in for the "warehouse" HDR environment the Magical Marbles tutorial lights
   * its MeshStandardMaterial with: a dim room, two big windows in front, an overhead strip and
   * two back lights for rim reflections. Lighting runs in linear colour and ends with three.js's
   * ACES filmic tone mapping and sRGB encoding, like the tutorial.
   * The room is fixed in "world" space (the spin frame, tumble undone), so spinning the orb works
   * like the tutorial's orbiting camera: reflections slide across the surface.
   * Needs rot2() and uTumble declared before it. */
  const STUDIO = `
vec3 toWorld(vec3 o) { o.xy *= rot2(-uTumble); return o; }
vec3 toLinear(vec3 c) { return pow(max(c, 0.0), vec3(2.2)); }
vec3 toSrgb(vec3 c) { return pow(clamp(c, 0.0, 1.0), vec3(1.0 / 2.2)); }

/* three.js ACESFilmicToneMapping */
vec3 acesFilmic(vec3 color, float exposure) {
  const mat3 inM = mat3(vec3(0.59719, 0.07600, 0.02840), vec3(0.35458, 0.90834, 0.13383), vec3(0.04823, 0.01566, 0.83777));
  const mat3 outM = mat3(vec3(1.60475, -0.10208, -0.00327), vec3(-0.53108, 1.10813, -0.07276), vec3(-0.07367, -0.00605, 1.07602));
  color *= exposure / 0.6;
  color = inM * color;
  vec3 a = color * (color + 0.0245786) - 0.000090537;
  vec3 b = color * (0.983729 * color + 0.4329510) + 0.238081;
  return clamp(outM * (a / b), 0.0, 1.0);
}

/* soft rectangle in (azimuth, elevation); rect = az0, az1, el0, el1 */
float studioPanel(vec2 ae, vec4 rect, float soft) {
  vec2 lo = smoothstep(rect.xz - soft, rect.xz + soft, ae);
  vec2 hi = 1.0 - smoothstep(rect.yw - soft, rect.yw + soft, ae);
  return lo.x * lo.y * hi.x * hi.y;
}
vec3 studioDir(float az, float el) { return vec3(sin(az) * cos(el), sin(el), cos(az) * cos(el)); }

/* radiance seen in direction d (world space; +z faces the camera, +y up), blurred by roughness */
vec3 studioEnv(vec3 d, float rough) {
  d = normalize(d);
  vec2 ae = vec2(atan(d.x, d.z), asin(clamp(d.y, -1.0, 1.0)));
  float s = 0.025 + rough * 0.7;
  vec3 col = mix(vec3(0.025, 0.022, 0.02), vec3(0.16, 0.15, 0.14), smoothstep(-0.35, 0.3, d.y));
  col += vec3(0.12) * smoothstep(0.4, 1.0, d.y);
  col += vec3(1.0, 0.96, 0.9) * 9.0 * studioPanel(ae, vec4(-1.4, -0.35, 0.1, 0.5), s);
  col += vec3(0.92, 0.96, 1.0) * 5.0 * studioPanel(ae, vec4(0.55, 1.10, 0.02, 0.45), s);
  col += vec3(1.0) * 7.0 * studioPanel(ae, vec4(-0.9, 0.9, 1.12, 1.32), s);
  col += vec3(1.0, 0.94, 0.88) * 4.0 * (studioPanel(ae, vec4(2.35, 3.3, 0.0, 0.42), s) + studioPanel(ae, vec4(-3.3, -2.35, 0.0, 0.42), s));
  return col;
}

/* matching diffuse irradiance for a surface facing n (world space) */
vec3 studioIrr(vec3 n) {
  vec3 c = mix(vec3(0.04), vec3(0.17), n.y * 0.5 + 0.5);
  c += vec3(1.0, 0.96, 0.9) * 1.25 * max(dot(n, studioDir(-0.85, 0.35)), 0.0);
  c += vec3(0.92, 0.96, 1.0) * 0.42 * max(dot(n, studioDir(0.82, 0.24)), 0.0);
  c += vec3(1.0) * 0.30 * max(dot(n, vec3(0.0, 1.0, 0.0)), 0.0);
  c += vec3(1.0, 0.94, 0.88) * 0.30 * (max(dot(n, studioDir(2.8, 0.2)), 0.0) + max(dot(n, studioDir(-2.8, 0.2)), 0.0));
  return c;
}

/* Schlick fresnel with three.js's roughness term */
float studioFresnel(float nv, float f0, float rough) {
  return f0 + (max(1.0 - rough, f0) - f0) * pow(1.0 - nv, 5.0);
}

/* MeshStandardMaterial-style dielectric: lit diffuse colour plus environment reflection.
   n, v (towards the eye) in world space; albedo linear. */
vec3 studioShade(vec3 albedo, vec3 n, vec3 v, float rough, float light, float gloss) {
  float nv = clamp(dot(n, v), 0.0, 1.0);
  float F = studioFresnel(nv, 0.04, rough);
  vec3 spec = studioEnv(reflect(-v, n), rough) * F * gloss;
  return (albedo * (1.0 - F) * studioIrr(n) + spec) * light;
}
`;

  const OUT_GLSL = `
/* The orb is drawn as a premultiplied foreground; the renderer composites it over the
   background (or leaves it transparent). uOut.x: clip radius in px (0 = none, the glass
   wrapper holds the orb inside its bubble); uOut.y: 1 when the background is transparent,
   where additive glow counts as coverage so it stays visible over any page. */
uniform vec2 uOut;
vec4 orbOut(vec3 fg, float a) {
  if (uOut.x > 0.0) {
    float k = clamp(uOut.x + 0.5 - length(gl_FragCoord.xy - uCenter), 0.0, 1.0);
    fg *= k; a *= k;
  }
  if (uOut.y > 0.5) a = max(a, max(fg.r, max(fg.g, fg.b)));
  return vec4(fg, clamp(a, 0.0, 1.0));
}
`;

  const PRELUDE = `
precision highp float;

uniform vec2  uResolution;
uniform vec2  uCenter;
uniform float uSize;
uniform float uExposure;
uniform vec3  uBackground;
${OUT_GLSL}
uniform float uSpin;
uniform float uTumble;
uniform float uLoop;       /* loop phase as an angle, 0..2pi */
uniform vec3  uSwirlFlow;  /* closed-circle drift, radius = Swirl flow */

#define TAU 6.28318530718
#define PI  3.14159265359

/* rotation by a radians, for v *= rot2(a) */
mat2 rot2(float a) { vec2 k = vec2(cos(a), sin(a)); return mat2(k.x, -k.y, k.y, k.x); }
/* camera: 5 units away, FOCAL is the lens length */
#define FOCAL 2.142857
${STUDIO}

/* view space (camera looks down -z) to the orb's rotating object space */
vec3 toObject(vec3 v) {
  v.xz *= rot2(uSpin);
  v.xy *= rot2(uTumble);
  return v;
}

float hash2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123); }
float noise2(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash2(i), hash2(i + vec2(1.0, 0.0)), f.x),
             mix(hash2(i + vec2(0.0, 1.0)), hash2(i + vec2(1.0, 1.0)), f.x), f.y);
}
float fbm2(vec2 p) {
  float v = 0.0, a = 0.5;
  for (int i = 0; i < 5; i++) { v += a * noise2(p); p = p * 2.03 + vec2(11.7, 7.3); a *= 0.5; }
  return v;
}
float hash3(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
float noise3(vec3 p) {
  vec3 ip = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(hash3(ip), hash3(ip + vec3(1,0,0)), f.x), mix(hash3(ip + vec3(0,1,0)), hash3(ip + vec3(1,1,0)), f.x), f.y),
    mix(mix(hash3(ip + vec3(0,0,1)), hash3(ip + vec3(1,0,1)), f.x), mix(hash3(ip + vec3(0,1,1)), hash3(ip + vec3(1,1,1)), f.x), f.y),
    f.z);
}
float fbm3(vec3 p) {
  float v = 0.0, a = 0.5;
  for (int i = 0; i < 4; i++) { v += a * noise3(p); p = p * 2.02 + vec3(5.1, 9.7, 3.3); a *= 0.5; }
  return v;
}
vec3 tanh3(vec3 x) { x = clamp(x, -10.0, 10.0); vec3 e = exp(2.0 * x); return (e - 1.0) / (e + 1.0); }
vec3 hueRotate(vec3 c, float a) {
  const vec3 k = vec3(0.57735);
  float ca = cos(a);
  return c * ca + cross(k, c) * sin(a) + k * dot(k, c) * (1.0 - ca);
}

/* camera ray in object space; p2 is the screen offset from the orb centre (height units) */
vec2 p2;
float pixelWorld;
void camera(out vec3 ro, out vec3 rd) {
  p2 = (gl_FragCoord.xy - uCenter) / uResolution.y;
  ro = toObject(vec3(0.0, 0.0, 5.0));
  rd = toObject(normalize(vec3(p2 / uSize, -FOCAL)));
  pixelWorld = 4.9 / (FOCAL * uSize * uResolution.y);
}
/* ray / sphere(radius r) entry and exit distances, or (-1, -1) */
vec2 sphereHit(vec3 ro, vec3 rd, float r) {
  float b = dot(ro, rd);
  float h = b * b - (dot(ro, ro) - r * r);
  if (h < 0.0 || b > 0.0) return vec2(-1.0);
  h = sqrt(h);
  return vec2(-b - h, -b + h);
}
/* the ray's closest distance to the centre, for silhouettes and halos */
float rayEdge(vec3 ro, vec3 rd) { float b = dot(ro, rd); return sqrt(max(dot(ro, ro) - b * b, 0.0)); }
/* one-pixel anti-aliased coverage of a sphere of radius r */
float coverage(float edge, float r) { return clamp((r - edge) / pixelWorld + 0.5, 0.0, 1.0); }
`;

  /* style code defines: vec4 shade(vec3 ro, vec3 rd) → premultiplied rgb, alpha */
  const MAIN = `
void main() {
  vec3 ro, rd;
  camera(ro, rd);
  vec4 c = shade(ro, rd);
  gl_FragColor = orbOut(c.rgb, clamp(c.a, 0.0, 1.0));
}
`;

  /* ── Plasma (original) ──
   * Light filaments in a glass globe. No ray marching: every filament is a curve from the
   * electrode to the glass, flattened onto the plane across the view ray, and its glow comes
   * from the pixel's distance to that drawing. Around it, two veils of folded noise on the
   * near and far glass, and the studio's reflections. */
  const PLASMA = `
uniform vec3  uFrontGlow;
uniform vec3  uBackGlow;
uniform float uShellIntensity;
uniform float uSwirlDetail;     /* wisp frequency */
uniform float uSwirlOctaves;    /* how many wisp layers, fractional */
uniform float uRayDrift[24];    /* each filament's travel round its own circle (rad) */
uniform float uRayCount;
uniform float uRayThickness;
uniform float uRayBrightness;
uniform float uRayHue;
uniform float uRaySeed;
uniform float uGlass;
uniform vec3  uRipple;          /* travelling-wave phases (cycles) */
uniform vec2  uFlicker;         /* walks a closed circle each loop */

#define LINKS 12
#define ROOT 0.13    /* filaments start inside the core... */
#define REACH 0.93   /* ...and stop just short of the glass, so nothing leaves the globe */

/* two axes across the view ray: seen along the ray, a 3D curve is a flat drawing */
vec3 axA, axB, eye;
vec2 flatten3(vec3 p) { p -= eye; return vec2(dot(p, axA), dot(p, axB)); }

/* x: distance from the pixel (the origin) to the link a-b, y: where along it, 0..1 */
vec2 linkGap(vec2 a, vec2 b) {
  vec2 ab = b - a;
  float k = clamp(-dot(a, ab) / max(dot(ab, ab), 1e-6), 0.0, 1.0);
  return vec2(length(a + ab * k), k);
}

vec4 rnd4(float n) { return fract(sin(vec4(n, n + 17.3, n + 41.9, n + 73.7) * 12.9898) * 24634.6345); }

/* One filament. Its heading wanders with two slow waves that run outward along it, plus a
   faint tremble, and is re-normalised so s is always the distance from the centre. dir, u, v
   are at right angles, which lets the whole curve be drawn from their flattened copies. */
const vec3 WAVES_X = vec3(0.45, 0.9, 2.1);
const vec3 WAVES_Y = vec3(0.55, 1.05, 1.9);
const vec3 SWAY = vec3(0.10, 0.045, 0.014);
vec3 waveX(vec4 r, float s) { return TAU * (WAVES_X * s - uRipple + r.xyz); }
vec3 waveY(vec4 r, float s) { return TAU * (WAVES_Y * s - uRipple + r.wxy + 0.37); }

vec3 strandTip(vec3 dir, vec3 u, vec3 v, vec4 r) {
  return normalize(dir + u * dot(sin(waveX(r, REACH)), SWAY) + v * dot(sin(waveY(r, REACH)), SWAY));
}

/* glow of one filament: x = light, y = distance from the centre at the closest point.
   The waves are stepped along the curve by rotating (sin, cos) pairs, one sine per wave. */
vec2 strandGlow(mat3 flat3, vec2 mid, vec4 r, float width) {
  float ds = (REACH - ROOT) / float(LINKS);
  vec3 wx = waveX(r, ROOT), wy = waveY(r, ROOT);
  vec3 sx = sin(wx), cx = cos(wx), sy = sin(wy), cy = cos(wy);
  vec3 dx = TAU * WAVES_X * ds, dy = TAU * WAVES_Y * ds;
  vec3 sdx = sin(dx), cdx = cos(dx), sdy = sin(dy), cdy = cos(dy);
  vec2 o = vec2(dot(sx, SWAY), dot(sy, SWAY));
  vec2 a = mid + (flat3 * vec3(1.0, o)).xy * ROOT * inversesqrt(1.0 + dot(o, o));
  float best = 0.0, at = ROOT;
  for (int i = 1; i <= LINKS; i++) {
    vec3 t = sx * cdx + cx * sdx; cx = cx * cdx - sx * sdx; sx = t;
    t = sy * cdy + cy * sdy; cy = cy * cdy - sy * sdy; sy = t;
    float s = ROOT + ds * float(i);
    o = vec2(dot(sx, SWAY), dot(sy, SWAY));
    vec2 b = mid + (flat3 * vec3(1.0, o)).xy * s * inversesqrt(1.0 + dot(o, o));
    vec2 g = linkGap(a, b);
    /* the brightest link wins, so a filament folding over itself never shows a seam.
       flared where it leaves the core and again where it meets the glass */
    float here = s - ds * (1.0 - g.y);
    float w = width * (1.0 + 1.0 * smoothstep(0.36, 0.14, here) + 0.8 * smoothstep(0.82, REACH, here));
    float near1 = 1.0 / (1.0 + g.x * g.x / (w * w * 3.2));
    near1 *= near1;
    float lit = (near1 * near1 * 0.85 + near1 * 0.16) * smoothstep(0.12, 0.38, here);
    if (lit > best) { best = lit; at = here; }
    a = b;
  }
  return vec2(best, at);
}

/* wispy veil on the sphere: noise folded into thin ridges, read through a bent domain */
float veil(vec3 n, float way) {
  vec3 drift = uSwirlFlow * vec3(way, 1.0, -way);
  vec3 q = n * uSwirlDetail * 0.72 + drift * 0.55 + way * 7.7;
  vec3 bend = vec3(noise3(q * 0.9 + 3.1), noise3(q * 0.9 + 19.4), noise3(q * 0.9 + 42.8)) - 0.5;
  q += bend * 2.0;
  float sum = 0.0, amp = 1.0, total = 0.0;
  for (int i = 0; i < 7; i++) {
    float on = clamp(uSwirlOctaves - float(i), 0.0, 1.0);
    if (on <= 0.0) break;
    float fold = 1.0 - abs(noise3(q) * 2.0 - 1.0);
    sum += on * amp * fold * fold;
    total += on * amp;
    q = q.yzx * 1.93 + drift * 0.4 + 5.7;
    amp *= 0.55;
  }
  sum /= total;
  /* let it gather in patches instead of covering the whole globe */
  float patchy = smoothstep(0.46, 0.78, noise3(n * 1.7 + drift * 0.35 + way * 3.3));
  return pow(smoothstep(0.30, 1.0, sum), 2.0) * (0.25 + 1.6 * patchy);
}

vec4 shade(vec3 ro, vec3 rd) {
  /* everything lives inside the glass: past the edge there is nothing to draw */
  vec2 hit = sphereHit(ro, rd, 1.0);
  if (hit.x < 0.0) return vec4(0.0);
  float edge = rayEdge(ro, rd);
  float cover = min(coverage(edge, 1.0) * 2.0 - 1.0, 1.0);
  eye = ro;
  axA = normalize(cross(rd, abs(rd.y) < 0.9 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0)));
  axB = cross(rd, axA);
  vec2 mid = flatten3(vec3(0.0));

  vec3 near = ro + rd * hit.x;
  vec3 far = ro + rd * hit.y;
  float facing = clamp(-dot(near, rd), 0.0, 1.0);

  vec3 light = vec3(0.0);
  /* never thinner than a pixel (it would break into dots): dim it instead */
  float width = max(uRayThickness * 1.15, pixelWorld);
  float thin = min(uRayThickness * 1.15 / width + 0.25, 1.0);
  for (int i = 0; i < 24; i++) {
    float id = float(i);
    if (id >= uRayCount || uRayBrightness <= 0.0) break;
    vec4 r = rnd4(id * 3.17 + uRaySeed * 0.619 + 1.0);

    /* headings spread evenly over the sphere (golden-angle spiral), nudged by the seed; each
       one circles its own axis, so whole turns of drift close the loop */
    float lat = 1.0 - 2.0 * (id + 0.5) / max(uRayCount, 1.0);
    lat = clamp(lat + (r.x - 0.5) * 0.35, -0.98, 0.98);
    float lon = id * 2.39996 + uRaySeed * 0.77 + (r.y - 0.5) * 1.2;
    vec3 axis = vec3(sqrt(1.0 - lat * lat) * vec2(cos(lon), sin(lon)), lat).xzy;
    vec3 u = normalize(cross(axis, abs(axis.y) < 0.9 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0)));
    vec3 v = cross(axis, u);
    float turn = uRayDrift[i] + r.z * TAU;
    vec3 dir = normalize(axis + (u * cos(turn) + v * sin(turn)) * (0.25 + 0.3 * r.w));

    /* skip filaments whose straight chord is nowhere near this pixel */
    vec2 end = flatten3(dir);
    u = normalize(cross(dir, axis));
    v = cross(dir, u);
    vec2 g = vec2(0.0, 1.0);
    if (linkGap(mid, end).x < 0.4) {
      mat3 flat3 = mat3(vec3(end - mid, 0.0), vec3(flatten3(u) - mid, 0.0), vec3(flatten3(v) - mid, 0.0));
      g = strandGlow(flat3, mid, r, width);
    }

    /* shimmer: every filament reads its own patch of noise along the flicker circle */
    float shimmer = 0.65 + 0.7 * noise2(uFlicker + r.zw * 57.0 + g.y * 1.5);

    /* violet at the core, blue along the way, pink where it lands */
    vec3 tint = mix(vec3(0.78, 0.36, 0.86), vec3(0.22, 0.27, 1.0), smoothstep(0.20, 0.40, g.y));
    tint = mix(tint, vec3(0.92, 0.36, 0.90), smoothstep(0.74, REACH, g.y));
    vec3 glow = tint * g.x + vec3(0.40, 0.44, 0.50) * pow(g.x, 3.0) * 0.35;

    /* the discharge spreads over the glass where the tip meets it */
    vec3 tip = strandTip(dir, u, v, r);
    float a = 1.0 - dot(near, tip), b = 1.0 - dot(far, tip);
    glow += vec3(0.86, 0.22, 0.74) * (exp(-a * 75.0) * 0.50 + exp(-a * 24.0) * 0.07
                                    + exp(-b * 75.0) * 0.28 + exp(-b * 24.0) * 0.03);

    light += glow * shimmer * thin;
  }
  /* the electrode in the middle: a soft magenta ball */
  float core = edge / 0.21;
  light += (vec3(0.62, 0.20, 0.52) * exp(-core * core * core * 0.9) * 0.62
          + vec3(0.55, 0.18, 0.55) * 0.07 / (1.0 + core * core)) * step(0.5, uRayCount);
  light = max(hueRotate(light, uRayHue), 0.0) * uRayBrightness * 0.85;

  float limb = pow(1.0 - facing, 2.2);
  light += uFrontGlow * veil(near, 1.0) * (0.35 + 1.3 * limb) * uShellIntensity;
  light += uBackGlow * veil(far, -1.0) * (0.16 + 0.5 * limb) * uShellIntensity;
  light += (uFrontGlow + uBackGlow) * 0.22 * pow(1.0 - facing, 5.0) * uShellIntensity;
  float F = studioFresnel(facing, 0.04, 0.05);
  light += toSrgb(studioEnv(toWorld(reflect(rd, near)), 0.05) * F) * uGlass;

  /* roll highlights off softly instead of clipping them */
  light *= uExposure;
  light = (1.0 - exp(-light * 1.1)) * max(cover, 0.0);
  return vec4(light, max(light.r, max(light.g, light.b)));
}
`;

  /* ── Hydrogen (Orbkit shdr-11, MIT) ──
   * |psi|^2 of a hydrogen-like wave function on the orb's surface, rainbow chromatic bands
   * over dark metal. Changes from the original: it runs on the real 3D sphere hit (so Spin
   * and Tumble replace its own rotation and precession), the clock-driven offsets became
   * loop-safe circles and whole cycles, and the agent volume inputs were removed. */
  const HYDROGEN = `
uniform float uHZoom;
uniform float uHFlowAmp;
uniform float uHFlowScale;
uniform float uHWaves;
uniform float uHChroma;
uniform float uHGlow;
uniform float uHMetal;
uniform float uHBaseVis;
uniform float uHGain;
uniform float uHRefl;

vec4 shade(vec3 ro, vec3 rd) {
  vec2 hit = sphereHit(ro, rd, 1.0);
  float mask = coverage(rayEdge(ro, rd), 1.0);
  if (hit.x < 0.0 || mask <= 0.0) return vec4(0.0);
  vec3 n = normalize(ro + rd * hit.x);
  float z = clamp(dot(n, -rd), 0.0, 1.0);

  vec3 pos = n * uHZoom;
  vec2 fo = uSwirlFlow.xy;
  vec3 w;
  w.x = fbm2(pos.yz * uHFlowScale + vec2(fo.x * 0.70, -fo.y * 0.40));
  w.y = fbm2(pos.zx * uHFlowScale + vec2(-fo.x * 0.55, fo.y * 0.62) + 3.7);
  w.z = fbm2(pos.xy * uHFlowScale + vec2(fo.x * 0.50, fo.y * 0.85) + 7.1);
  pos += (w - 0.5) * uHFlowAmp;

  float r = length(pos) + 0.001;
  float theta = acos(clamp(pos.y / r, -1.0, 1.0));
  float phi = atan(pos.z, pos.x);

  float rho = 2.0 * r / 2.5;
  float radial = pow(rho, 0.5) * exp(-rho);
  float angular = pow(sin(theta), 3.0) * cos(phi + uLoop);
  float probability = radial * angular;
  probability *= probability;

  float waveN = max(1.0, floor(uHWaves + 0.5));
  probability *= 0.85 + 0.15 * sin(phi * waveN + theta * 2.5 - uLoop * 2.0);
  float patches = fbm2(pos.xy * 1.6 + vec2(fo.x * 0.4, -fo.y * 0.3));
  probability *= 0.65 + 0.7 * patches;
  probability = clamp(pow(probability, 0.4) * uHGain, 0.0, 1.0);

  float fresnel = pow(1.0 - z, 1.5);
  float chromaOffset = phi * 2.0 + theta * 1.5 + uLoop + probability * 3.0;
  vec3 rainbow = vec3(sin(chromaOffset), sin(chromaOffset + uHChroma), sin(chromaOffset + uHChroma * 2.0)) * 0.5 + 0.5;
  rainbow = normalize(rainbow + 0.01) * length(rainbow);
  float bandFreq = chromaOffset * 3.0 + fresnel * 2.4;
  vec3 bands = vec3(sin(bandFreq), sin(bandFreq + 2.094), sin(bandFreq + 4.189)) * 0.5 + 0.5;
  vec3 glowColor = pow(mix(rainbow, bands, 0.12), vec3(0.8));

  vec3 lightMetal = mix(vec3(0.9, 0.92, 0.95), glowColor, 0.7);
  vec3 metalColor = mix(vec3(uHMetal), lightMetal, smoothstep(0.0, 1.0, probability * 0.7 + fresnel * 0.3));
  float glowAmount = clamp(pow((0.25 + fresnel * 0.6 + probability * 0.8) * uHGlow, 0.7), 0.0, 1.0);
  vec3 col = mix(metalColor, glowColor, glowAmount);

  float a = mask * clamp(probability * 1.2 + fresnel * 0.3 + uHBaseVis, 0.0, 1.0);
  vec3 rgb = clamp(col * uExposure, 0.0, 1.0) * a;

  /* the dark metal is polished: it mirrors the studio, tinted by the glow (metals colour
     their reflections), so the sphere reads even where the orbital is dark */
  vec3 nw = toWorld(n), vw = toWorld(-rd);
  float F = studioFresnel(clamp(dot(nw, vw), 0.0, 1.0), 0.35, 0.25);
  vec3 refl = studioEnv(reflect(-vw, nw), 0.25) * F * mix(vec3(0.85), glowColor, 0.5) * uHRefl;
  refl = toSrgb(acesFilmic(refl, uExposure)) * mask;
  return vec4(rgb + refl * (1.0 - a), max(a, max(refl.r, max(refl.g, refl.b))));
}
`;

  /* ── Nimbus (Orbkit shdr-21, MIT) ──
   * Light diffusing through a cloud: volumetric march with Beer-Lambert transmittance, a short
   * march toward the light for self-shadowing and a Henyey-Greenstein phase function.
   * Changes: marches between the real sphere hits, churn and light orbit are accumulated
   * loop-safe angles, and step counts were trimmed for live preview. */
  const NIMBUS = `
#define STEPS 48
#define LIGHT_STEPS 3
#define DENSITY_OCT 4
#define CLOUD_R 2.0

uniform vec3  uNLight;
uniform vec3  uNShadow;
uniform float uNScale;
uniform float uNThreshold;
uniform float uNDensity;
uniform float uNAniso;
uniform float uNPower;
uniform float uNShadowAbsorb;
uniform float uNChurn;      /* accumulated angle */
uniform float uNOrbit;      /* accumulated angle */

float density(vec3 p) {
  float shell = 1.0 - length(p) / CLOUD_R;
  if (shell <= 0.0) return 0.0;
  vec3 q = p * uNScale;
  float f = 1.0;
  for (int k = 0; k < DENSITY_OCT; k++) {
    q += cos(q.yzx * f + uNChurn) / f;
    f *= 1.8;
  }
  float n = (sin(q.x) + sin(q.y) + sin(q.z)) / 3.0 * 0.5 + 0.5;
  return smoothstep(uNThreshold, 1.0, n) * pow(shell, 0.8) * uNDensity;
}

float phaseHG(float c, float g) {
  float g2 = g * g;
  return (1.0 - g2) / pow(max(1.0 + g2 - 2.0 * g * c, 0.0001), 1.5);
}

vec4 shade(vec3 ro, vec3 rd) {
  vec2 hit = sphereHit(ro, rd, 1.0);
  if (hit.x < 0.0) return vec4(0.0);

  /* back light (behind the cloud, i.e. -z in view space) slowly orbiting */
  vec3 L = toObject(normalize(vec3(cos(uNOrbit) * 0.7, 0.45, -(sin(uNOrbit) * 0.35 + 0.65))));
  float phase = phaseHG(dot(rd, L), uNAniso);

  float dtw = 2.0 / float(STEPS);
  float dt = dtw * CLOUD_R;
  float T = 1.0;
  vec3 scattered = vec3(0.0);
  /* per-pixel start offset hides step banding as fine grain */
  float jitter = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
  for (int i = 0; i < STEPS; i++) {
    float t = hit.x + (float(i) + jitter) * dtw;
    if (t > hit.y) break;
    vec3 p = (ro + rd * t) * CLOUD_R;
    float dn = density(p);
    if (dn > 0.001) {
      float shadow = 1.0;
      float lstep = CLOUD_R / float(LIGHT_STEPS);
      for (int k = 1; k <= LIGHT_STEPS; k++) {
        shadow *= exp(-density(p + L * (float(k) - 0.5) * lstep) * lstep * uNShadowAbsorb);
      }
      vec3 lit = mix(uNShadow * 0.55, uNLight, shadow);
      scattered += T * dn * dt * lit * phase * uNPower;
      T *= exp(-dn * dt * 1.4);
      if (T < 0.01) break;
    }
  }
  float body = 1.0 - T;
  scattered += uNShadow * body * 0.12;
  return vec4(tanh3(scattered * uExposure * 0.6), clamp(body * 1.5, 0.0, 1.0));
}
`;

  /* ── Gradient (original) ──
   * A soft glowing orb: three colours blended by drifting noise, an overall hue rotation,
   * a breathing pulse in size and brightness, and a halo. */
  const GRADIENT = `
uniform vec3  uGA;
uniform vec3  uGB;
uniform vec3  uGC;
uniform float uGScale;
uniform float uGSoft;
uniform float uGHalo;
uniform float uGHue;        /* static hue shift + accumulated hue cycles */
uniform float uGBreath;     /* breath amount */
uniform float uGBreathA;    /* accumulated breath angle */

vec4 shade(vec3 ro, vec3 rd) {
  float pulse = sin(uGBreathA);
  float R = 1.0 + uGBreath * pulse;
  float edge = rayEdge(ro, rd);
  float cover = coverage(edge, R);
  vec3 avg = hueRotate((uGA + uGB + uGC) / 3.0, uGHue);
  float halo = exp(-max(edge - R, 0.0) * 7.0) * uGHalo * (1.0 + 2.0 * uGBreath * pulse);
  vec3 haloCol = avg * halo;

  vec2 hit = sphereHit(ro, rd, R);
  if (hit.x < 0.0 || cover <= 0.0) return vec4(haloCol * uExposure, clamp(halo, 0.0, 1.0) * 0.9);

  vec3 n = normalize(ro + rd * hit.x);
  float z = clamp(dot(n, -rd), 0.0, 1.0);
  float f1 = fbm3(n * uGScale + uSwirlFlow * 0.5);
  float f2 = fbm3(n * uGScale * 1.6 - uSwirlFlow * 0.4 + 5.2);
  vec3 col = mix(uGA, uGB, smoothstep(0.5 - uGSoft, 0.5 + uGSoft, f1));
  col = mix(col, uGC, smoothstep(0.52 - uGSoft, 0.52 + uGSoft, f2));
  col = max(hueRotate(col, uGHue), 0.0);
  col *= 0.55 + 0.5 * pow(z, 0.8);                     /* brighter centre */
  col += pow(1.0 - z, 3.0) * 0.45 * mix(col, vec3(1.0), 0.3); /* rim */
  col *= 1.0 + 2.0 * uGBreath * pulse;                 /* brighter as it swells */
  col = tanh3(col * uExposure);
  return vec4(col * cover + haloCol * uExposure * (1.0 - cover), cover + halo * 0.9 * (1.0 - cover));
}
`;

  /* ── Iridescent (original) ──
   * Dark glass with a thin-film rim: colour bands from a cosine palette driven by view angle
   * and morphing noise, a softly wobbling silhouette, highlight and halo. */
  const IRIDESCENT = `
uniform float uIHue;        /* static hue shift + accumulated hue cycles */
uniform float uIBands;
uniform float uIMorph;
uniform float uIRim;
uniform float uICore;
uniform float uIGloss;

vec3 film(float t) { return 0.5 + 0.5 * cos(TAU * (t + vec3(0.0, 0.33, 0.67))); }

vec4 shade(vec3 ro, vec3 rd) {
  float b = dot(ro, rd);
  vec3 closest = normalize(ro - rd * b + 1e-4);
  float edge = rayEdge(ro, rd);
  float R = 1.0 + uIMorph * 0.07 * (noise3(closest * 2.2 + uSwirlFlow * 0.7) - 0.5) * 2.0;
  float cover = coverage(edge, R);
  float halo = exp(-max(edge - R, 0.0) * 10.0) * 0.55;
  vec3 haloCol = film(uIBands * 0.9 + uIHue / TAU + 0.15) * halo;

  vec2 hit = sphereHit(ro, rd, R);
  if (hit.x < 0.0 || cover <= 0.0) return vec4(haloCol * uExposure, halo * 0.8);

  vec3 n = normalize(ro + rd * hit.x);
  float z = clamp(dot(n, -rd), 0.0, 1.0);
  float fres = 1.0 - z;
  float morph = (fbm3(n * 2.4 + uSwirlFlow * 0.6) - 0.5) * uIMorph * 1.6;
  vec3 tint = film(fres * uIBands + morph + uIHue / TAU);
  float rim = pow(fres, mix(4.0, 0.6, uIRim));
  /* soft glow of the film itself, dark in the core */
  vec3 lin = toLinear(tint) * mix(uICore * 0.5, 1.0, rim) * mix(uICore, 1.0, rim) * 0.4;
  /* a thin film colours what it reflects: studio reflections tinted by the interference colour */
  vec3 nw = toWorld(n), vw = toWorld(-rd);
  float F = studioFresnel(z, 0.04, 0.08);
  lin += studioEnv(reflect(-vw, nw), 0.08) * mix(vec3(1.0), toLinear(tint) * 2.0, 0.8) * mix(F, 1.0, 0.08 * rim) * uIGloss;
  vec3 col = toSrgb(acesFilmic(lin, uExposure));
  return vec4(col * cover + haloCol * uExposure * (1.0 - cover), cover);
}
`;

  /* ── Liquid (original) ──
   * A glossy liquid drop: the silhouette ripples in travelling lobes and breathes, colours
   * flow top to bottom with marbling, caustic rings run inward, two highlights. */
  const LIQUID = `
uniform vec3  uLA;
uniform vec3  uLB;
uniform float uLAmp;
uniform float uLLobes;
uniform float uLGloss;
uniform float uLRippleA;    /* accumulated ripple angle */
uniform float uLBreath;
uniform float uLBreathA;    /* accumulated breath angle */

vec4 shade(vec3 ro, vec3 rd) {
  float ang = atan(p2.y, p2.x) + uTumble;
  float lobes = max(1.0, floor(uLLobes + 0.5));
  float wave = sin(ang * lobes + uLRippleA) * 0.6 + sin(ang * (lobes + 2.0) - uLRippleA * 2.0 + 1.3) * 0.4;
  float R = 1.0 + uLBreath * sin(uLBreathA) + uLAmp * 0.09 * wave;
  float edge = rayEdge(ro, rd);
  float cover = coverage(edge, R);
  float halo = exp(-max(edge - R, 0.0) * 9.0) * 0.35;
  vec3 haloCol = mix(uLA, uLB, 0.5) * halo;
  if (cover <= 0.0) return vec4(haloCol * uExposure, halo * 0.8);

  /* pseudo-sphere of the rippled radius, in view space */
  float s = clamp(edge / R, 0.0, 1.0);
  float z = sqrt(max(1.0 - s * s, 0.0));
  vec2 dir = p2 / max(length(p2), 1e-5);
  vec3 nv = vec3(dir * s, z);
  vec3 nw = toObject(nv);

  float marble = fbm3(nw * 1.8 + uSwirlFlow * 0.5);
  float t = nv.y * 0.5 + 0.5 + (marble - 0.5) * 0.9;
  vec3 col = mix(uLB, uLA, smoothstep(0.1, 0.9, t));
  float rings = 0.5 + 0.5 * sin(18.0 * (1.0 - z) - uLRippleA * 2.0 + marble * 4.0);
  col += rings * 0.12 * uLAmp * mix(uLA, vec3(1.0), 0.5);
  /* glossy liquid in the studio: lit body, sharp window reflections, plus a little
     self-glow so it still reads as a luminous voice orb on dark backgrounds */
  vec3 albedo = toLinear(col);
  vec3 nwv = nv; nwv.xz *= rot2(uSpin);
  vec3 vwv = vec3(0.0, 0.0, 1.0); vwv.xz *= rot2(uSpin);
  vec3 lin = studioShade(albedo, nwv, vwv, 0.04, 1.0, uLGloss) + albedo * (0.1 + 0.3 * pow(1.0 - z, 2.0));
  col = toSrgb(acesFilmic(lin, uExposure));
  return vec4(col * cover + haloCol * uExposure * (1.0 - cover), cover);
}
`;


  /* ── Ion (Orbkit shdr-13, MIT) ──
   * A plasma globe: pink-to-violet filaments crawling from a hot nucleus to the glass. Each
   * streamer is the joint zero set of two animated fields over the direction sphere. Changes:
   * marches the real sphere in object space (Spin/Tumble replace its precession and tilt), the
   * crawl speeds are rounded to whole multiples of one loop-safe angle, agent inputs removed.
   * Works in the original's units: globe radius 2.6. */
  const ION = `
#define ION_STEPS 64
#define ION_R 2.6

uniform vec3  uIonInner;
uniform vec3  uIonArc;
uniform float uIonFils;
uniform float uIonWrithe;
uniform float uIonSharp;
uniform float uIonCore;
uniform float uIonTip;
uniform float uIonFill;
uniform float uIonCrawl;    /* accumulated angle */

vec4 shade(vec3 ro, vec3 rd) {
  float mask = coverage(rayEdge(ro, rd), 1.0);
  vec2 hit = sphereHit(ro, rd, 1.0);
  if (hit.x < 0.0 || mask <= 0.0) return vec4(0.0);
  float t = uIonCrawl;
  float stepW = (hit.y - hit.x) / float(ION_STEPS);
  float stepLen = stepW * ION_R;
  float start = hit.x + (hash2(gl_FragCoord.xy) - 0.5) * stepW;

  vec3 acc = vec3(0.0);
  float T = 1.0;
  for (int i = 0; i < ION_STEPS; i++) {
    vec3 pr = (ro + rd * (start + (float(i) + 0.5) * stepW)) * ION_R;
    float r = length(pr);
    vec3 dir = pr / max(r, 1e-4);
    float rr = r / ION_R;

    float wr = uIonWrithe * smoothstep(0.0, ION_R * 0.35, r);
    vec3 q = dir * uIonFils;
    q += wr * vec3(
      sin(r * 1.6        - t * 2.0 + q.y * 1.8),
      sin(r * 1.6 * 0.83 + t * 2.0 + q.z * 1.8),
      sin(r * 1.6 * 1.19 - t       + q.x * 1.8));
    float f1 = sin(q.x + t) + sin(q.y * 1.31 - t) + sin(q.z * 1.13 + t * 2.0);
    float f2 = sin(q.y * 1.21 + t + 1.7) + sin(q.z * 1.43 - t * 2.0 + 3.1) + sin(q.x * 0.87 + t + 5.0);
    float g = 1.0 / ((f1 * f1 + f2 * f2) * uIonSharp + 0.06);

    g *= 1.0 + uIonTip * smoothstep(0.55, 0.95, rr);
    float core = uIonCore / (r * r * 8.0 + 0.05);

    vec3 fCol = mix(uIonInner, uIonArc, smoothstep(0.1, 0.75, rr));
    vec3 w = (fCol + vec3(0.008) * g) * g + uIonInner * core + vec3(uIonFill);
    w = min(w, vec3(40.0)) * stepLen;
    acc += T * w;
    T *= exp(-dot(w, vec3(0.299, 0.587, 0.114)) * 0.012);
    if (T < 0.004) break;
  }

  vec3 col = clamp(tanh3(acc / 11.0 * uExposure), 0.0, 1.0);
  float lum = dot(col, vec3(0.299, 0.587, 0.114));
  col = max(mix(vec3(lum), col, 1.2), 0.0);
  float a = clamp(max(col.r, max(col.g, col.b)) * 2.5, 0.0, 1.0);
  return vec4(col * mask, a * mask);
}
`;

  /* ── Mosaic (Orbkit shdr-29, MIT) ──
   * An LED tile wall lighting up in flowing blobs: bevelled tiles that stay faintly present when
   * unlit, a domain-warped fbm field gating them, and confetti-coloured tiles reshuffling in the
   * bright regions. Changes: the grid is sized to the orb and centred on it, the field is 3D noise
   * on the sphere (so Spin/Tumble roll it), drift/churn are closed circles and the shuffle counts
   * whole cycles per loop. */
  const MOSAIC = `
uniform vec3  uMLit;
uniform vec3  uMWall;
uniform float uMCells;
uniform float uMScale;
uniform float uMCover;
uniform float uMSwirl;
uniform float uMConfetti;
uniform float uMLight;
uniform float uMPulse;
uniform float uMChurn;      /* accumulated angle */
uniform float uMShuffle;    /* accumulated angle */

vec4 shade(vec3 ro, vec3 rd) {
  /* tile grid centred on the orb, cells counted across its diameter */
  float orbPx = 2.0 * 0.437 * uSize * uResolution.y;
  float cellPx = max(orbPx / uMCells, 3.0);
  vec2 rel = (gl_FragCoord.xy - uCenter) / cellPx;
  vec2 cellIdx = floor(rel);
  vec2 g = fract(rel);

  /* one ray per tile, through its centre: the silhouette is cut on the grid */
  vec2 pc = (cellIdx + 0.5) * cellPx / uResolution.y;
  vec3 rdc = toObject(normalize(vec3(pc / uSize, -FOCAL)));
  vec2 hit = sphereHit(ro, rdc, 1.0);
  if (hit.x < 0.0) return vec4(0.0);
  vec3 n = normalize(ro + rdc * hit.x);

  vec3 q = n * uMScale * 2.4;
  vec3 f2 = 0.8 * vec3(cos(uMChurn), sin(uMChurn), -sin(uMChurn));
  vec3 warp = vec3(fbm3(q * 0.9 + f2), fbm3(q * 0.9 + f2.yzx + 13.7), fbm3(q * 0.9 + f2.zxy + 27.1)) - 0.5;
  float field = fbm3(q + uSwirlFlow * 0.5 + warp * uMSwirl * 2.4);
  /* fbm3 has 4 octaves and a narrower spread than the original's 5-octave 2D fbm */
  field = (field - 0.5) * 1.3 + 0.44;

  float lambert = clamp(dot(n, toObject(normalize(vec3(-0.45, 0.55, 0.7)))), 0.0, 1.0);
  float vz = clamp(dot(n, -rdc), 0.0, 1.0);
  float lum = smoothstep(1.0 - uMCover, 1.14 - uMCover, field
    + 0.25 * uMLight * lambert
    + uMPulse * 0.3 * sin(sqrt(max(1.0 - vz * vz, 0.0)) * 5.0 - uLoop * 3.0));

  vec2 d2 = abs(g - 0.5);
  float d = max(d2.x, d2.y);
  float face = 1.0 - smoothstep(0.26, 0.36, d);
  float tile = 1.0 - smoothstep(0.42, 0.48, d);
  float hot = 1.0 - smoothstep(0.0, 0.34, length(d2));

  float h1 = hash2(cellIdx * 1.618 + 7.3);
  float h2 = hash2(cellIdx * 2.113 + 41.7);
  float promoted = step(1.0 - uMConfetti, fract(h1 + uMShuffle / TAU));
  vec3 confetti = 0.5 + 0.5 * cos(TAU * (h2 + vec3(0.0, 0.33, 0.67)));
  confetti = normalize(confetti + 0.05) * 1.2;
  vec3 litCol = mix(uMLit, confetti, promoted);

  vec3 col = uMWall * tile + litCol * (face * 1.05 + hot * 0.5) * lum;
  col = clamp(col * uExposure, 0.0, 1.0);
  return vec4(col, 1.0);
}
`;


  /* ── Eye (original) ──
   * A flaming slit-pupil eye: fire streaks stream outward from the pupil through the iris and
   * spill past its edge as a corona. The outward flow is two noise phases crossfaded on a whole
   * number of cycles per loop, so it streams forever yet loops seamlessly. Spin and Tumble don't
   * rotate it; they sweep the gaze left-right and up-down. */
  const EYE = `
uniform vec3  uECore;
uniform vec3  uEFire;
uniform vec3  uEDeep;
uniform float uEPupil;
uniform float uEGaze;
uniform float uEReach;
uniform float uEStreaks;
uniform float uEHeat;
uniform float uEBubble;
uniform float uEFlare;      /* accumulated angle */

/* radial streak noise flowing outward: two phases, each fades out before it resets */
float flames(vec2 dir, float r, float tf, float freq) {
  float t1 = fract(tf), t2 = fract(tf + 0.5);
  float w1 = 1.0 - abs(2.0 * t1 - 1.0);
  vec3 a = vec3(dir * freq, r * 2.2) + uSwirlFlow * 0.25;
  float n1 = fbm3(a - vec3(0.0, 0.0, t1 * 1.6) + 3.1);
  float n2 = fbm3(a - vec3(0.0, 0.0, t2 * 1.6) + 17.7);
  return n1 * w1 + n2 * (1.0 - w1);
}

vec3 fireRamp(float h) {
  vec3 c = mix(vec3(0.0), uEDeep, smoothstep(0.0, 0.25, h));
  c = mix(c, uEFire, smoothstep(0.2, 0.6, h));
  c = mix(c, uECore, smoothstep(0.55, 0.95, h));
  return c * (1.0 + 1.5 * smoothstep(0.85, 1.4, h));     /* white-hot past the core colour */
}

/* the burning eye; uv = 1 at the bubble's edge */
vec4 eyeFire(vec2 uv) {
  uv *= mix(1.0, 1.3, step(0.001, uEBubble));              /* fit the flames inside the bubble */
  vec2 gaze = vec2(sin(uSpin), sin(uTumble) * 0.6) * uEGaze * 0.28;
  vec2 c = gaze * 0.6;                                      /* iris follows, pupil leads */
  vec2 q = uv - c;
  float r = length(q);
  vec2 dir = q / max(r, 1e-4);
  float tf = uEFlare / TAU;

  float n = flames(dir, r, tf, 2.6 * uEStreaks);
  float streak = smoothstep(0.3, 0.75, n);
  /* coarser flame tongues tear the outer edge */
  float tongue = flames(dir, r * 0.7, tf + 0.25, 1.3);

  /* one continuous fire field: hottest at the pupil, streaked, burning out at a ragged edge
     that reaches further where a tongue flares */
  float edge = 0.8 + (0.1 + 0.32 * uEReach) * smoothstep(0.3, 0.75, tongue);
  float body = 1.0 - smoothstep(0.05, 0.95, r / edge) * 0.7;
  float heat = body * mix(0.2, 1.35, streak) * (1.0 - smoothstep(edge - 0.18, edge + 0.04, r));
  heat += 0.35 * (1.0 - smoothstep(0.0, 0.55, r));          /* inner glow behind the pupil */

  /* slit pupil with pointed ends, and a white-hot rim around it */
  vec2 e = uv - gaze;
  float h = 0.6;
  float halfW = (0.02 + 0.14 * uEPupil) * max(1.0 - (e.y / h) * (e.y / h), 0.0);
  float sx = abs(e.x) - halfW;                              /* horizontal distance to the slit edge */
  float inSlit = step(abs(e.y), h);
  heat += 0.9 * exp(-max(sx, 0.0) * 16.0) * (1.0 - smoothstep(h * 0.7, h * 1.05, abs(e.y)));
  heat *= uEHeat;

  float flick = 0.94 + 0.06 * sin(uLoop * 6.0 + n * 9.0);
  vec3 col = fireRamp(heat * flick);
  float pupil = inSlit * (1.0 - smoothstep(-0.012, 0.004, sx));
  col = mix(col, uEDeep * 0.08, pupil);

  col = tanh3(col * uExposure);
  float a = clamp(max(col.r, max(col.g, col.b)) * 1.6, 0.0, 1.0);
  a = max(a, pupil * (1.0 - smoothstep(0.75, 0.9, r)));     /* the pupil stays solid black */
  return vec4(col, a);
}

/* glass bubble in view space: it holds still while the eye looks around inside it */
vec4 shade(vec3 ro, vec3 rd) {
  float Rs = 0.437 * uSize;                                 /* orb radius in screen units */
  vec2 uv = p2 / Rs;
  vec3 rov = vec3(0.0, 0.0, 5.0);
  vec3 rdv = normalize(vec3(p2 / uSize, -FOCAL));
  float edge = rayEdge(rov, rdv);
  float cover = coverage(edge, 1.0) * step(0.001, uEBubble);
  vec2 hit = sphereHit(rov, rdv, 1.0);

  float z = 1.0;
  vec3 n = vec3(0.0, 0.0, 1.0);
  if (hit.x > 0.0) { n = normalize(rov + rdv * hit.x); z = clamp(n.z, 0.0, 1.0); }

  /* a thick lens: the fire is magnified towards the rim, and held back from the glass */
  float lens = cover * uEBubble * 0.5 * 0.18 * pow(1.0 - z, 1.5);
  vec4 fire = eyeFire(uv * (1.0 - min(lens, 0.3)));
  fire *= 1.0 - cover * smoothstep(0.86, 1.0, edge) * 0.85;
  if (cover <= 0.0) return fire;

  /* studio reflections on the front surface and, fainter, on the inside of the back */
  float F = studioFresnel(z, 0.04, 0.03);
  /* keep the centre clear so the eye reads; the glass shows mostly towards the rim */
  vec3 refl = studioEnv(reflect(rdv, n), 0.03) * F * mix(0.15, 1.0, smoothstep(0.0, 0.6, 1.0 - z));
  vec3 n2 = normalize(rov + rdv * hit.y);
  float F2 = studioFresnel(clamp(-dot(n2, -rdv), 0.0, 1.0), 0.04, 0.05);
  refl += studioEnv(reflect(rdv, -n2), 0.08) * F2 * 0.12 * pow(1.0 - z, 1.5);
  /* the fire lights the glass from inside: a warm rim glow */
  refl += toLinear(uEFire) * pow(1.0 - z, 3.0) * 0.18 * uEHeat;
  vec3 glass = toSrgb(acesFilmic(refl * uEBubble, uExposure)) * cover;

  vec3 col = fire.rgb * (1.0 - F * cover) + glass;
  float a = max(fire.a, max(glass.r, max(glass.g, glass.b)));
  a = max(a, cover * 0.06 * uEBubble);                      /* the glass body slightly dims the background */
  return vec4(col, clamp(a, 0.0, 1.0));
}
`;

  function hex(u, key, h) {
    if (!u[key]) u[key] = new Float32Array(3);
    const n = parseInt(String(h || '#000000').slice(1), 16) || 0;
    u[key][0] = ((n >> 16) & 255) / 255; u[key][1] = ((n >> 8) & 255) / 255; u[key][2] = (n & 255) / 255;
  }
  const num = (v, k, d) => (typeof v[k] === 'number' ? v[k] : d);

  const programs = {
    plasma: { code: PLASMA, uniforms: [
      ['uFrontGlow', '3fv', 'frontGlow'], ['uBackGlow', '3fv', 'backGlow'],
      ['uShellIntensity', '1f', 'shellIntensity'], ['uSwirlDetail', '1f', 'swirlDetail'], ['uSwirlOctaves', '1f', 'swirlOctaves'],
      ['uRayDrift', '1fv', 'rayDrift'], ['uRayCount', '1f', 'rayCount'], ['uRayThickness', '1f', 'rayThickness'],
      ['uRayBrightness', '1f', 'rayBrightness'], ['uRayHue', '1f', 'rayHue'], ['uRaySeed', '1f', 'raySeed'],
      ['uGlass', '1f', 'glass'], ['uRipple', '3fv', 'ripple'], ['uFlicker', '2fv', 'flicker'],
    ] },
    hydrogen: { code: HYDROGEN, uniforms: [
      ['uHZoom', '1f', 'hZoom'], ['uHFlowAmp', '1f', 'hFlowAmp'], ['uHFlowScale', '1f', 'hFlowScale'],
      ['uHWaves', '1f', 'hWaves'], ['uHChroma', '1f', 'hChroma'], ['uHGlow', '1f', 'hGlow'],
      ['uHMetal', '1f', 'hMetal'], ['uHBaseVis', '1f', 'hBaseVis'], ['uHGain', '1f', 'hGain'], ['uHRefl', '1f', 'hRefl'],
    ] },
    nimbus: { code: NIMBUS, uniforms: [
      ['uNLight', '3fv', 'nLight'], ['uNShadow', '3fv', 'nShadow'], ['uNScale', '1f', 'nScale'],
      ['uNThreshold', '1f', 'nThreshold'], ['uNDensity', '1f', 'nDensity'], ['uNAniso', '1f', 'nAniso'],
      ['uNPower', '1f', 'nPower'], ['uNShadowAbsorb', '1f', 'nShadowAbsorb'],
      ['uNChurn', '1f', 'nChurnA'], ['uNOrbit', '1f', 'nOrbitA'],
    ] },
    gradient: { code: GRADIENT, uniforms: [
      ['uGA', '3fv', 'gA'], ['uGB', '3fv', 'gB'], ['uGC', '3fv', 'gC'], ['uGScale', '1f', 'gScale'],
      ['uGSoft', '1f', 'gSoft'], ['uGHalo', '1f', 'gHalo'], ['uGHue', '1f', 'gHue'],
      ['uGBreath', '1f', 'gBreath'], ['uGBreathA', '1f', 'breathA'],
    ] },
    iridescent: { code: IRIDESCENT, uniforms: [
      ['uIHue', '1f', 'iHue'], ['uIBands', '1f', 'iBands'], ['uIMorph', '1f', 'iMorph'],
      ['uIRim', '1f', 'iRim'], ['uICore', '1f', 'iCore'], ['uIGloss', '1f', 'iGloss'],
    ] },
    liquid: { code: LIQUID, uniforms: [
      ['uLA', '3fv', 'lA'], ['uLB', '3fv', 'lB'], ['uLAmp', '1f', 'lAmp'], ['uLLobes', '1f', 'lLobes'],
      ['uLGloss', '1f', 'lGloss'], ['uLRippleA', '1f', 'rippleA'], ['uLBreath', '1f', 'lBreath'],
      ['uLBreathA', '1f', 'breathA'],
    ] },
    ion: { code: ION, uniforms: [
      ['uIonInner', '3fv', 'ionInner'], ['uIonArc', '3fv', 'ionArc'], ['uIonFils', '1f', 'ionFils'],
      ['uIonWrithe', '1f', 'ionWrithe'], ['uIonSharp', '1f', 'ionSharp'], ['uIonCore', '1f', 'ionCore'],
      ['uIonTip', '1f', 'ionTip'], ['uIonFill', '1f', 'ionFill'], ['uIonCrawl', '1f', 'crawlA'],
    ] },
    mosaic: { code: MOSAIC, uniforms: [
      ['uMLit', '3fv', 'mLit'], ['uMWall', '3fv', 'mWall'], ['uMCells', '1f', 'mCells'],
      ['uMScale', '1f', 'mScale'], ['uMCover', '1f', 'mCover'], ['uMSwirl', '1f', 'mSwirl'],
      ['uMConfetti', '1f', 'mConfetti'], ['uMLight', '1f', 'mLight'], ['uMPulse', '1f', 'mPulse'],
      ['uMChurn', '1f', 'nChurnA'], ['uMShuffle', '1f', 'shuffleA'],
    ] },
    eye: { code: EYE, uniforms: [
      ['uECore', '3fv', 'eCore'], ['uEFire', '3fv', 'eFire'], ['uEDeep', '3fv', 'eDeep'],
      ['uEPupil', '1f', 'ePupil'], ['uEGaze', '1f', 'eGaze'], ['uEReach', '1f', 'eReach'],
      ['uEStreaks', '1f', 'eStreaks'], ['uEHeat', '1f', 'eHeat'], ['uEBubble', '1f', 'eBubble'], ['uEFlare', '1f', 'flareA'],
    ] },
  };
  /* glass-liquid fluids (LerSent001, MIT) live in orb-fluids.js */
  const fluids = typeof orbFluids === 'function' ? orbFluids() : null;
  if (fluids) Object.assign(programs, fluids.programs);
  /* ── Orbkit adapter ──
   * Orbkit's own orbs (orbkit-orbs.js, MIT) run unchanged: their fragment shader, param schema and
   * state presets are data. The adapter supplies what Orbkit's runtime would:
   *   - a virtual square canvas centred on the orb (gl_FragCoord → okFrag, uRes), sized so the
   *     tool's Size control scales the orb and one virtual pixel is one real pixel;
   *   - uTime, uAnim and every `integrate: true` param as clocks. Orbkit integrates them forever;
   *     here they run inside the loop and the last fifth crossfades into the previous lap, so the
   *     loop stays seamless while a rate change still eases instead of jumping;
   *   - uInput / uOutput, Orbkit's user and agent voice volumes, from the state driver. */
  const OK_SPEED = 0.559; /* Orbkit's flow speed at idle: 0.1 + 0.9·(1 − (0.3 − 1)²) */
  const OK_RADIUS = 0.9;  /* orbUV units that match the tool's orb radius */
  const OK_HELPERS = `
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123); }
float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}
float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 5; i++) { v += a * noise(p); p = p * 2.03 + vec2(11.7, 7.3); a *= 0.5; }
  return v;
}
vec2 orbUV() { return (2.0 * okFrag.xy - uRes) / min(uRes.x, uRes.y); }
vec3 tanh3(vec3 x) { x = clamp(x, -10.0, 10.0); vec3 e = exp(2.0 * x); return (e - 1.0) / (e + 1.0); }
`;
  const orbkit = typeof orbkitOrbs === 'function' ? orbkitOrbs() : [];
  const okById = {};
  const okKey = (id, k) => 'k_' + id + '_' + k;
  orbkit.forEach((o) => {
    okById[o.id] = o;
    const ints = o.params.filter((p) => p.integrate);
    const decl = [
      'precision highp float;',
      'uniform vec2 uResolution; uniform vec2 uCenter; uniform float uSize; uniform float uExposure; uniform vec3 uBackground;',
      'uniform vec2 uOkT; uniform vec2 uOkAnim; uniform float uOkMix; uniform float uInput; uniform float uOutput;',
      'vec2 uRes; float uTime; float uAnim; vec4 okFrag; vec4 okOut;',
      OUT_GLSL,
    ].concat(o.params.map((p) => (p.integrate ? `uniform vec2 uPI_${p.key}; float uP_${p.key};` : `uniform float uP_${p.key};`)))
      .concat(o.colors.map((c) => `uniform vec3 uC_${c.key};`)).join('\n');
    const frag = o.frag.replace(/gl_FragCoord/g, 'okFrag').replace(/gl_FragColor/g, 'okOut').replace(/void\s+main\s*\(\s*(void)?\s*\)/, 'void okMain()');
    const pick = `void okPick(float k) {
  uTime = mix(uOkT.x, uOkT.y, k) * 0.5;
  uAnim = mix(uOkAnim.x, uOkAnim.y, k);
${ints.map((p) => `  uP_${p.key} = mix(uPI_${p.key}.x, uPI_${p.key}.y, k);`).join('\n')}
}
void main() {
  float m = 2.0 * 0.437 * uSize * uResolution.y / ${OK_RADIUS.toFixed(2)};
  uRes = vec2(m);
  okFrag = vec4(gl_FragCoord.xy - uCenter + 0.5 * m, gl_FragCoord.zw);
  okPick(0.0); okOut = vec4(0.0); okMain();
  vec4 c = okOut;
  if (uOkMix > 0.0) { okPick(1.0); okOut = vec4(0.0); okMain(); c = mix(c, okOut, uOkMix); }
  float a = clamp(c.a, 0.0, 1.0);
  gl_FragColor = orbOut(max(c.rgb, 0.0) * uExposure / 1.2, a);
}
`;
    programs[o.id] = {
      fs: decl + '\n' + OK_HELPERS + frag + '\n' + pick,
      uniforms: [['uOkT', '2f', 'okT'], ['uOkAnim', '2f', 'okAnim'], ['uOkMix', '1f', 'okMix'], ['uInput', '1f', 'okIn'], ['uOutput', '1f', 'okOut']]
        .concat(o.params.map((p) => (p.integrate ? ['uPI_' + p.key, '2f', 'okc_' + p.key] : ['uP_' + p.key, '1f', 'okp_' + p.key])))
        .concat(o.colors.map((c) => ['uC_' + c.key, '3fv', 'okcol_' + c.key])),
    };
  });

  /* clocks for the integrated params, uTime and uAnim; f = loop fraction this step */
  function stepOrbkit(c, m, loop, dt, wrapped) {
    const k = c.k || (c.k = { __t: 0, __anim: 0 });
    const adv = (key, rate) => {
      k[key] = (k[key] || 0) + dt * rate;
      if (wrapped) k[key] -= loop * rate; /* back by one lap: the clock repeats every loop */
    };
    adv('__t', 1);
    adv('__anim', OK_SPEED);
    orbkit.forEach((o) => o.params.forEach((p) => {
      if (!p.integrate) return;
      const key = okKey(o.id, p.key);
      const idle = o.statePresets.idle && o.statePresets.idle[p.key] !== undefined ? o.statePresets.idle[p.key] : p.default;
      adv(key, OK_SPEED * (Number.isFinite(m[key]) ? m[key] : idle));
    }));
  }
  function fillOrbkit(u, v, m, c, phase) {
    const o = okById[v.style];
    if (!o) return;
    const k = c.k || {};
    const lap = num(v, 'loop', 12);
    const pair = (name, a, rate) => { const p = u[name] || (u[name] = [0, 0]); p[0] = a; p[1] = a - lap * rate; };
    pair('okT', k.__t || 0, 1);
    pair('okAnim', k.__anim || 0, OK_SPEED);
    const w = Math.min(1, Math.max(0, (phase - 0.8) / 0.2));
    u.okMix = w * w * (3 - 2 * w);
    u.okIn = num(v, '__in', 0);
    u.okOut = num(v, '__out', 0.3);
    o.params.forEach((p) => {
      const key = okKey(o.id, p.key);
      if (p.integrate) {
        const rate = OK_SPEED * (Number.isFinite(m[key]) ? m[key] : (o.statePresets.idle && o.statePresets.idle[p.key] !== undefined ? o.statePresets.idle[p.key] : p.default));
        /* dragging turns the orb: it adds to the spin clock */
        const drag = p.key === 'spin' ? -(u.dragX || 0) : 0;
        pair('okc_' + p.key, (k[key] || 0) + drag, rate);
      } else {
        u['okp_' + p.key] = num(v, key, o.statePresets.idle && o.statePresets.idle[p.key] !== undefined ? o.statePresets.idle[p.key] : p.default);
      }
    });
    o.colors.forEach((cl) => hex(u, 'okcol_' + cl.key, v[okKey(o.id, cl.key)] || (o.stateColors.idle && o.stateColors.idle[cl.key]) || cl.default));
  }

  /* ── agent states ──
   * Per-style state presets in panel keys: { key: { idle, thinking, speaking, min, max } }.
   * Orbkit orbs bring their own; the panel value is the idle look and the other states add
   * their preset's difference from idle. Colours work the same way in RGB. */
  const statePresets = {};
  const stateColors = {};
  orbkit.forEach((o) => {
    const sp = {}, sc = {};
    const P = o.statePresets || {}, C = o.stateColors || {};
    o.params.forEach((p) => {
      const idle = P.idle && P.idle[p.key] !== undefined ? P.idle[p.key] : p.default;
      const th = P.thinking && P.thinking[p.key] !== undefined ? P.thinking[p.key] : idle;
      const spk = P.speaking && P.speaking[p.key] !== undefined ? P.speaking[p.key] : idle;
      if (th !== idle || spk !== idle) sp[okKey(o.id, p.key)] = { idle, thinking: th, speaking: spk, min: p.min, max: p.max };
    });
    o.colors.forEach((cl) => {
      const idle = (C.idle && C.idle[cl.key]) || cl.default;
      const th = (C.thinking && C.thinking[cl.key]) || idle;
      const spk = (C.speaking && C.speaking[cl.key]) || idle;
      if (th !== idle || spk !== idle) sc[okKey(o.id, cl.key)] = { idle, thinking: th, speaking: spk };
    });
    statePresets[o.id] = sp;
    stateColors[o.id] = sc;
  });

  /* Voice reaction for every non-Orbkit style (Orbkit shaders read uInput/uOutput themselves):
     [key, band, amount, 'rel' (× value) | 'abs' (+ units)] at Reaction 100% and a full band.
     Bands: low/all follow the agent's voice (output), mid/high the user's (input). */
  const voice = {
    all: [['size', 'low', 0.08, 'rel'], ['exposure', 'all', 0.22, 'rel']],
    plasma: [['rayBrightness', 'high', 0.8, 'rel'], ['shellIntensity', 'low', 0.5, 'rel']],
    marble: [['marbleWarp', 'mid', 40, 'abs'], ['marbleIntensity', 'all', 0.6, 'rel']],
    hydrogen: [['hGain', 'all', 0.8, 'rel'], ['hFlowAmp', 'mid', 1, 'rel']],
    nimbus: [['nPower', 'all', 0.9, 'rel'], ['nDensity', 'low', 0.3, 'rel']],
    ion: [['ionCore', 'low', 0.8, 'rel'], ['ionTip', 'high', 0.9, 'rel'], ['ionWrithe', 'mid', 0.6, 'rel']],
    mosaic: [['mCover', 'all', 25, 'abs'], ['mLight', 'high', 0.6, 'rel']],
    eye: [['eHeat', 'all', 0.6, 'rel'], ['ePupil', 'low', -20, 'abs'], ['eReach', 'mid', 0.4, 'rel']],
    gradient: [['gHalo', 'low', 1, 'rel'], ['gScale', 'mid', 0.3, 'rel']],
    iridescent: [['iMorph', 'mid', 40, 'abs'], ['iRim', 'low', 25, 'abs']],
    liquid: [['lAmp', 'low', 35, 'abs'], ['lGloss', 'high', 0.5, 'rel']],
    fluid: [['fWarp', 'mid', 0.35, 'rel'], ['fRidge', 'high', 20, 'abs'], ['fWobble', 'all', 14, 'abs'], ['fGlow', 'low', 35, 'abs'], ['fSheen', 'high', 0.8, 'rel']],
    orbkit: [['size', 'low', 0.04, 'rel']],
  };
  function voiceFor(style) {
    if (okById[style]) return voice.orbkit;
    if (fluids && fluids.presets[style]) return voice.all.concat(voice.fluid);
    return voice.all.concat(voice[style] || []);
  }

  Object.keys(programs).forEach((k) => {
    if (!programs[k].fs) programs[k].fs = PRELUDE + programs[k].code + MAIN;
    programs[k].uniforms.push(['uLoop', '1f', 'loopAngle']);
  });

  /* rates accumulated by the clock: [motion value key, clock angle key] */
  const rates = [['flare', 'flare'], ['crawl', 'crawl'], ['shuffle', 'shuffle'], ['churn', 'churn'], ['lightOrbit', 'lightOrbit'], ['hueCycles', 'hue'], ['breathCycles', 'breath'], ['rippleSpeed', 'ripple']];

  /* v: panel values, c.x: accumulated angles */
  function fill(u, v, m, c) {
    const x = c.x || {};
    /* hydrogen */
    u.hZoom = num(v, 'hZoom', 100) / 100 * 0.5;
    u.hFlowAmp = num(v, 'hFlowAmp', 100) / 100 * 0.45;
    u.hFlowScale = num(v, 'hFlowScale', 100) / 100 * 0.3;
    u.hWaves = num(v, 'hWaves', 4);
    u.hChroma = num(v, 'hChroma', 18) / 100;
    u.hGlow = num(v, 'hGlow', 90) / 100;
    u.hMetal = num(v, 'hMetal', 0) / 100;
    u.hBaseVis = num(v, 'hBaseVis', 12) / 100;
    u.hGain = num(v, 'hGain', 300) / 100;
    u.hRefl = num(v, 'hRefl', 100) / 100;
    /* nimbus */
    hex(u, 'nLight', v.nLight || '#FFD7A3');
    hex(u, 'nShadow', v.nShadow || '#3A4A8C');
    u.nScale = num(v, 'nScale', 160) / 100;
    u.nThreshold = num(v, 'nThreshold', 25) / 100;
    u.nDensity = num(v, 'nDensity', 400) / 100;
    u.nAniso = num(v, 'nAniso', 45) / 100;
    u.nPower = num(v, 'nPower', 190) / 100;
    u.nShadowAbsorb = num(v, 'nShadowAbsorb', 160) / 100;
    u.nChurnA = x.churn || 0;
    u.nOrbitA = x.lightOrbit || 0;
    /* gradient */
    hex(u, 'gA', v.gA || '#FF6A9A');
    hex(u, 'gB', v.gB || '#7B5CFF');
    hex(u, 'gC', v.gC || '#3BD6FF');
    u.gScale = num(v, 'gScale', 100) / 100 * 1.2;
    u.gSoft = num(v, 'gSoft', 50) / 100 * 0.3;
    u.gHalo = num(v, 'gHalo', 80) / 100;
    u.gHue = num(v, 'gHue', 0) * Math.PI / 180 + (x.hue || 0);
    u.gBreath = num(v, 'breathAmount', 30) / 100 * 0.08;
    u.breathA = x.breath || 0;
    /* iridescent */
    u.iHue = num(v, 'iHue', 0) * Math.PI / 180 + (x.hue || 0);
    u.iBands = num(v, 'iBands', 100) / 100 * 2;
    u.iMorph = num(v, 'iMorph', 40) / 100;
    u.iRim = num(v, 'iRim', 45) / 100;
    u.iCore = num(v, 'iCore', 8) / 100;
    u.iGloss = num(v, 'iGloss', 100) / 100;
    /* liquid */
    hex(u, 'lA', v.lA || '#7DE2FF');
    hex(u, 'lB', v.lB || '#6B4BFF');
    u.lAmp = num(v, 'lAmp', 40) / 100;
    u.lLobes = num(v, 'lLobes', 5);
    u.lGloss = num(v, 'lGloss', 100) / 100;
    u.rippleA = x.ripple || 0;
    u.lBreath = num(v, 'breathAmount', 30) / 100 * 0.08;
    /* ion (orbkit defaults at 100%) */
    hex(u, 'ionInner', v.ionInner || '#FF70D8');
    hex(u, 'ionArc', v.ionArc || '#5A5CFF');
    u.ionFils = num(v, 'ionFils', 100) / 100 * 6;
    u.ionWrithe = num(v, 'ionWrithe', 100) / 100 * 0.9;
    u.ionSharp = num(v, 'ionSharp', 100) / 100 * 4;
    u.ionCore = num(v, 'ionCore', 100) / 100 * 1.6;
    u.ionTip = num(v, 'ionTip', 100) / 100 * 1.8;
    u.ionFill = num(v, 'ionFill', 100) / 100 * 0.02;
    u.crawlA = x.crawl || 0;
    /* mosaic */
    hex(u, 'mLit', v.mLit || '#FFF2DD');
    hex(u, 'mWall', v.mWall || '#161616');
    u.mCells = num(v, 'mCells', 44);
    u.mScale = num(v, 'mScale', 100) / 100 * 1.3;
    u.mCover = num(v, 'mCover', 52) / 100;
    u.mSwirl = num(v, 'mSwirl', 120) / 100;
    u.mConfetti = num(v, 'mConfetti', 22) / 100;
    u.mLight = num(v, 'mLight', 60) / 100;
    u.mPulse = num(v, 'mPulse', 0) / 100;
    u.shuffleA = x.shuffle || 0;
    /* eye */
    hex(u, 'eCore', v.eCore || '#FFE08A');
    hex(u, 'eFire', v.eFire || '#FF5A12');
    hex(u, 'eDeep', v.eDeep || '#6A0C02');
    u.ePupil = num(v, 'ePupil', 35) / 100;
    u.eGaze = num(v, 'eGaze', 40) / 100;
    u.eReach = num(v, 'eReach', 100) / 100;
    u.eStreaks = num(v, 'eStreaks', 100) / 100;
    u.eHeat = num(v, 'eHeat', 100) / 100;
    u.eBubble = num(v, 'eBubble', 100) / 100;
    u.flareA = x.flare || 0;
    if (fluids) fluids.fill(u, v, m, c);
    fillOrbkit(u, v, m, c, c.phase);
  }

  return { programs, rates, fill, step: stepOrbkit, studio: STUDIO, outGlsl: OUT_GLSL, fluids, orbkit, statePresets, stateColors, voiceFor };
}
