/* Glass-liquid orbs, ported from LerSent001's "orb" (MIT License, Copyright (c) 2026 LerSent001,
 * https://github.com/lersent001/orb). WGSL → WebGL1 GLSL.
 *
 * Each style is a flat 2D "fluid" seen through a shared glass layer: a refracting lens band,
 * RGB dispersion near the limb, a thin optical rim and two-colour highlight lobes.
 * Changes from the original: the free-running clock became the tool's loop clock. Each fluid
 * runs on loop time t = phase·T and, over the last fifth of the loop, crossfades into its own
 * t − T copy, so the last frame meets the first exactly. The contour wobble and the lens's
 * normal noise run on whole turns of the loop. Drag nudges the fluid instead of rotating it.
 * Custom palettes and the particle-ribbon preset were not ported. */
function orbFluids() {
  'use strict';
  /* Fluid styles ported from "orb" by LerSent001 (https://github.com/lersent001/orb).
   * MIT License, Copyright (c) 2026 LerSent001. Permission is hereby granted, free of charge,
   * to any person obtaining a copy of this software and associated documentation files, to deal
   * in the Software without restriction, subject to including the copyright notice and this
   * permission notice in all copies or substantial portions of the Software. THE SOFTWARE IS
   * PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND. Full text: the repository's LICENSE file. */

  const COMMON = `
uniform vec3 uFA; uniform vec3 uFB; uniform vec3 uFC; uniform vec3 uFD; uniform vec3 uFHi;
uniform vec3 uFShellIn; uniform vec3 uFShellMid; uniform vec3 uFShellEdge;
uniform vec3 uFSheenC; uniform vec3 uFSpecC; uniform vec3 uFGlowC; uniform vec3 uFCanvas;
uniform float uFZoom; uniform float uFWarp; uniform float uFRidge; uniform float uFSharp;
uniform float uFShade; uniform float uFGloss; uniform float uFSheen; uniform float uFGlassOp;
uniform float uFGlassOn; uniform float uFMidA; uniform float uFEdgeA; uniform float uFContour;
uniform float uFEdgeGlow; uniform float uFExpo; uniform float uFEmissive; uniform float uFVoice;
uniform float uFT; uniform float uFT2; uniform float uFMix; uniform vec2 uFDrag;

float lqHash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float lqNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(lqHash(i), lqHash(i + vec2(1.0, 0.0)), f.x),
             mix(lqHash(i + vec2(0.0, 1.0)), lqHash(i + vec2(1.0, 1.0)), f.x), f.y);
}
/* pre-blurred fbm: .x the attenuated value, .y the spread of the detail the blur removed */
vec2 lqFbm(vec2 p, float bs) {
  float s = 0.0, a = 0.5, m = 0.0, vr = 0.0, g = 1.0;
  float e = -6.0 * bs * bs;
  for (int i = 0; i < 5; i++) {
    float b = exp(e * g);
    s += a * (0.5 + b * (lqNoise(p) - 0.5));
    vr += a * a * (1.0 - b * b);
    m += a;
    a *= 0.5;
    g *= 4.1209;
    p = vec2(0.8 * p.x - 0.6 * p.y, 0.6 * p.x + 0.8 * p.y) * 2.03;
  }
  return vec2(s / m, 0.32 * sqrt(vr) / m);
}
float lqRidge(float v, float k) { return pow(clamp(1.0 - abs(v * 2.0 - 1.0), 0.0, 1.0), k); }
vec3 lqRamp(float v, vec3 a, vec3 b, vec3 c, vec3 d) {
  vec3 col = mix(a, b, smoothstep(0.0, 0.45, v));
  col = mix(col, c, smoothstep(0.38, 0.72, v));
  return mix(col, d, smoothstep(0.68, 1.0, v));
}
const float GH = 1.73205081;
float lqRidgeS(vec2 vs, float k) {
  float d = GH * vs.y;
  return (lqRidge(vs.x - d, k) + 4.0 * lqRidge(vs.x, k) + lqRidge(vs.x + d, k)) / 6.0;
}
float lqStepS(vec2 vs, float a, float b) {
  float d = GH * vs.y;
  return (smoothstep(a, b, vs.x - d) + 4.0 * smoothstep(a, b, vs.x) + smoothstep(a, b, vs.x + d)) / 6.0;
}
vec2 glsRotate(vec2 p, float a) { float c = cos(a), s = sin(a); return vec2(c * p.x - s * p.y, s * p.x + c * p.y); }

vec3 finishPreset(vec3 col, vec2 p) {
  col = mix(col, uFHi, uFShade * 0.22 * smoothstep(0.15, 1.15, dot(p, vec2(-0.32, 0.78))));
  col *= 1.0 - uFShade * 0.34 * smoothstep(-0.1, 1.2, dot(p, vec2(0.45, -0.62)));
  col *= 1.0 - uFShade * 0.22 * smoothstep(0.72, 1.08, length(p));
  return clamp(col, 0.0, 1.0);
}
vec3 finishEmission(vec3 col, vec2 p) {
  col = mix(col, uFHi, uFGlassOn * uFShade * 0.22 * smoothstep(0.15, 1.15, dot(p, vec2(-0.32, 0.78))));
  col *= 1.0 - uFShade * 0.34 * smoothstep(-0.1, 1.2, dot(p, vec2(0.45, -0.62)));
  col *= 1.0 - uFShade * 0.22 * smoothstep(0.72, 1.08, length(p));
  return clamp(col, 0.0, 1.0);
}
`;

  /* ── the shared glass shell ── */
  const SHELL = `
vec3 fluidAt(vec2 p) {
  vec3 c = fluid(p, uFT);
  if (uFMix > 0.0) c = mix(c, fluid(p, uFT2), uFMix);
  return c;
}
/* rim wobble, on whole turns of the loop */
vec2 contourWave(float ang) {
  if (uFVoice > 0.5) {
    return vec2(sin(ang * 2.0 + uLoop) * 0.72 + sin(ang * 4.0 - uLoop + 2.1) * 0.28,
                cos(ang * 2.0 + uLoop) * 1.44 + cos(ang * 4.0 - uLoop + 2.1) * 1.12);
  }
  return vec2(sin(ang * 3.0 + uLoop) * 0.52 + sin(ang * 5.0 - uLoop + 1.7) * 0.31 + sin(ang * 2.0 + uLoop + 3.1) * 0.17,
              cos(ang * 3.0 + uLoop) * 1.56 + cos(ang * 5.0 - uLoop + 1.7) * 1.55 + cos(ang * 2.0 + uLoop + 3.1) * 0.34);
}
float edgeGlow(float r, float rad, float aa) {
  if (uFEdgeGlow <= 0.0) return 0.0;
  return uFEdgeGlow * exp(-max(r - rad, 0.0) * 7.7) * smoothstep(rad - aa, rad + aa, r);
}
float lobe(vec2 n, vec2 dir, float cut, float pw) {
  return pow(clamp((dot(n, dir) - cut) / max(1.0 - cut, 0.001), 0.0, 1.0), pw);
}
vec2 lensNormal(vec2 base, vec2 p);

vec4 shade(vec3 ro, vec3 rd) {
  float R = 0.437 * uSize;
  vec2 uv = p2 / R;                 /* |uv| == 1 on the undeformed edge */
  float aa = 1.2 / (R * uResolution.y);
  float r = length(uv);
  float ang = atan(uv.y, uv.x);
  vec2 cw = contourWave(ang);
  float strength = uFVoice > 0.5 ? 0.11 : 0.12;
  float crad = 1.0 + clamp(uFContour, 0.0, 1.0) * strength * cw.x;
  if (r > crad + 3.0 * aa) {
    vec3 halo = uFGlowC * edgeGlow(r, crad, aa);
    return vec4(clamp(halo, 0.0, 1.0), clamp(max(halo.r, max(halo.g, halo.b)), 0.0, 1.0));
  }
  vec2 p = uv / crad;
  float pd = length(p);
  vec2 radial = uv / max(r, 0.0001);
  vec2 tang = vec2(-radial.y, radial.x);
  vec2 n = normalize(radial - tang * (clamp(uFContour, 0.0, 1.0) * strength * cw.y / max(r, 0.0001)));
  n = lensNormal(n, p);
  float edgeDepth = max(1.0 - pd, 0.0);
  float rw = 0.015 + 0.95 * clamp(uFMidA, 0.0, 1.0);
  float tt = clamp(edgeDepth / max(rw, 0.001), 0.0, 1.0);
  float prof = pow(1.0 - sqrt(max(1.0 - (1.0 - tt) * (1.0 - tt), 0.0)), 0.68);
  float glassOp = clamp(uFGlassOp, 0.0, 1.0);
  float clearFa = 1.0 - smoothstep(0.995, 1.04, pd);
  vec2 fo = vec2(-uFDrag.x, -uFDrag.y) * 0.18;

  vec3 fcol = vec3(0.0);
  if (uFGlassOn > 0.5) {
    vec2 rp = p - n * (1.6 * glassOp * prof) + fo;
    float split = 0.14 * clamp(uFGloss, 0.0, 2.0) * glassOp * prof;
    vec3 g = fluidAt(rp);
    if (split > 0.0005) fcol = vec3(fluidAt(rp - n * split).r, g.g, fluidAt(rp + n * split).b);
    else fcol = g;
  } else {
    fcol = fluidAt(p + fo);
  }

  float lum = dot(fcol, vec3(0.213, 0.715, 0.072));
  vec3 cs = clamp(vec3(lum) + (fcol - vec3(lum)) * 1.22, 0.0, 1.0);
  vec3 col = mix(uFCanvas, cs, 0.99 * clearFa);
  bool emissionOnly = uFGlassOn < 0.5 && uFEmissive > 0.5;
  if (emissionOnly) col = cs * smoothstep(0.025, 0.16, max(cs.r, max(cs.g, cs.b)));
  if (uFGlassOn > 0.5) {
    float sw = 0.026 + 0.055 * clamp(uFEdgeA, 0.0, 1.0);
    float rim = pow((1.0 - smoothstep(0.0, sw, edgeDepth)) * clearFa, 1.8);
    col = mix(col, uFShellIn, clamp(rim * glassOp * 0.45, 0.0, 1.0));
    float disp = rim * clamp(uFGloss, 0.0, 2.0) * (0.8 + 0.8 * uFEdgeA);
    col = mix(col, uFShellMid, clamp(disp * lobe(n, normalize(vec2(0.84, 0.54)), -0.32, 1.8), 0.0, 1.0));
    col = mix(col, uFShellEdge, clamp(disp * lobe(n, normalize(vec2(-0.62, -0.78)), -0.28, 2.0), 0.0, 1.0));
    col *= 1.0 - rim * (0.015 + 0.15 * uFEdgeA) * (0.15 + 0.85 * max(dot(n, vec2(0.45, -0.89)), 0.0));
    float sh = clamp(uFSheen, 0.0, 2.0);
    col = mix(col, uFSheenC, clamp(rim * lobe(n, normalize(vec2(-0.68, 0.73)), 0.2, 2.8) * sh * 1.4, 0.0, 1.0));
    col = mix(col, uFSpecC, clamp(rim * lobe(n, normalize(vec2(0.74, -0.67)), 0.4, 3.6) * sh, 0.0, 1.0));
  }
  float ballA = 1.0 - smoothstep(1.0 - aa, 1.0 + aa, pd);
  col = clamp(col * max(uFExpo, 0.0), 0.0, 1.0) * ballA;
  col = clamp(col + uFGlowC * edgeGlow(r, crad, aa), 0.0, 1.0);
  float ea = max(col.r, max(col.g, col.b));
  return vec4(col, emissionOnly ? ea : clamp(max(ballA, ea), 0.0, 1.0));
}
`;
  const PLAIN_LENS = 'vec2 lensNormal(vec2 base, vec2 p) { return base; }\n';

  /* ── the fluids ── */
  const WAVE = `
vec2 siriBand(vec2 q, float drift, float ph, float amp, float mainY, float env, float soft) {
  float y = amp * env * sin(q.x + drift + ph);
  float d = abs(q.y - y);
  float line = 0.018 / (sqrt(d * d + soft * soft) + 0.026);
  float bd = max(0.0, max(q.y - max(mainY, y), min(mainY, y) - q.y));
  return vec2(line, 0.018 / (bd + 0.075));
}
vec3 fluid(vec2 p, float t) {
  vec2 q = p / (0.74 + uFZoom * 0.34);
  float eb = cos(1.57079633 * min(abs(0.9 * q.x), 1.0));
  float env = eb * eb;
  float low = 0.5 + 0.5 * cos(t * 0.37);
  float mid = 0.5 + 0.5 * sin(t * 0.51 + 1.2);
  float high = 0.5 + 0.5 * cos(t * 0.73 + 2.1);
  float drift = t * 2.4;
  float mainAmp = 0.25 + uFRidge * 0.075 + low * 0.018;
  float bandAmp = mainAmp + mid * 0.025 + high * 0.018;
  float mainY = mainAmp * env * sin(q.x * 1.1 + drift);
  float sep = 1.85 + uFWarp * 0.2 + mid * 0.28;
  float soft = 0.035 + (1.0 - uFRidge) * 0.018 + mid * 0.006;
  vec2 b0 = siriBand(q, drift, -sep, bandAmp, mainY, env, soft);
  vec2 b1 = siriBand(q, drift, -sep * 0.34, bandAmp, mainY, env, soft);
  vec2 b2 = siriBand(q, drift, sep * 0.34, bandAmp, mainY, env, soft);
  vec2 b3 = siriBand(q, drift, sep, bandAmp, mainY, env, soft);
  float w0 = b0.x + b0.y, w1 = b1.x + b1.y, w2 = b2.x + b2.y, w3 = b3.x + b3.y;
  float total = w0 + w1 + w2 + w3;
  vec3 spectral = (uFA * w0 * w0 + uFC * w1 * w1 + uFB * w2 * w2 + uFD * w3 * w3)
                / max(w0 * w0 + w1 * w1 + w2 * w2 + w3 * w3, 0.0001);
  float energy = (1.0 - exp(-total * 0.58)) * env;
  float md = abs(q.y - mainY);
  float core = exp(-md * md / 0.0028) * env;
  vec3 col = mix(uFD, uFB, smoothstep(-0.7, 0.7, q.y)) * 0.018 * uFGlassOn + spectral * energy * 1.14;
  col += uFHi * core * (0.18 + 0.1 * low);
  col *= mix(smoothstep(0.08, 0.25, energy + core * 0.12), 1.0, uFGlassOn);
  col = col / (1.0 + col * 0.18);
  return finishEmission(col, p);
}
`;

  const PRISM = `
float specH(vec2 q, float t, float fr, float ph, float amp) {
  float x = q.x * 2.15;
  float env = pow(4.0 / (4.0 + x * x), 4.0);
  return env * amp * (0.82 + 0.18 * sin(t * 0.48 + ph * 0.7)) * (0.28 + 0.72 * abs(sin(fr * x - t * 1.36 + ph)));
}
float specL(vec2 q, float h, float soft) {
  return (1.0 - smoothstep(max(h - soft, 0.0), h + soft, abs(q.y))) * smoothstep(0.0, 0.045, h);
}
vec3 fluid(vec2 p, float t) {
  vec2 q = p / (0.74 + uFZoom * 0.34);
  float amp = 0.26 + uFRidge * 0.27;
  float fr = 0.72 + uFWarp * 0.095;
  float soft = 0.026 + (1.0 - uFRidge) * 0.032;
  float l0 = specL(q, specH(q, t, fr * 0.82, -1.2, amp * 0.72), soft);
  float l1 = specL(q, specH(q, t, fr, 0.45, amp), soft);
  float l2 = specL(q, specH(q, t, fr * 1.17, 2.05, amp * 0.82), soft);
  float sx = q.x * 2.15;
  float support = exp(-q.y * q.y / 0.00072) * pow(4.0 / (4.0 + sx * sx), 4.0);
  float total = l0 + l1 + l2;
  vec3 spectral = (uFB * l0 + uFC * l1 + uFD * l2) / max(total, 0.001);
  vec3 col = uFD * 0.025 * uFGlassOn + spectral * (1.0 - exp(-total * 0.86));
  col += uFA * support * 0.58;
  col = col / (1.0 + col * 0.2);
  return finishEmission(col, p);
}
`;

  const AURORA = `
float auroraLayer(vec2 p, float t, float off) {
  float drift = t * 0.18 + off * 2.5;
  float w = sin(p.x * (2.0 + uFWarp * 0.13) + drift + off * 6.0) * 0.25
          + sin(p.x * 3.7 + drift * 1.3 + off * 4.0) * 0.12
          + sin(p.x * 7.2 + drift * 0.7 + off * 8.0) * 0.055;
  float nv = lqFbm(vec2(p.x * 1.6 + drift * 0.35, p.y * 0.8 + off * 3.0), 0.018).x;
  float d = abs(p.y - (off * 0.46 + w + (nv - 0.5) * 0.28));
  float glow = exp(-d * d * (13.0 - 5.0 * uFRidge));
  float shimmer = lqFbm(vec2(p.x * 4.0 + t * 0.22, p.y * 7.0 + off * 5.0), 0.012).x;
  return glow * (0.64 + 0.36 * shimmer);
}
vec3 fluid(vec2 p, float t) {
  vec2 q = p * (0.82 + uFZoom * 0.58);
  float l0 = auroraLayer(q, t, -0.72);
  float l1 = auroraLayer(q, t, 0.0);
  float l2 = auroraLayer(q, t, 0.72);
  vec3 col = uFA * (0.46 + 0.18 * (q.y + 1.0));
  col += uFB * l0 * 1.3 + uFC * l1 * 1.15 + uFD * l2 * 1.2;
  col += mix(uFB, uFD, 0.5) * min(l0 * l2, l1) * 0.65;
  vec2 su = (q + 1.0) * 18.0;
  float sh = lqHash(floor(su));
  vec2 fu = fract(su) - 0.5;
  float stars = step(0.965, sh) * exp(-dot(fu, fu) * 90.0) * (0.55 + 0.45 * sin(t * (1.0 + sh * 2.0) + sh * 6.28));
  col += uFHi * stars * (1.0 - clamp(l0 + l1 + l2, 0.0, 1.0));
  col = col / (1.0 + col * 0.28);
  return finishPreset(col, p);
}
`;

  const NEURO = `
float neuroShape(vec2 p, float t) {
  p *= 0.34 + 0.08 * uFZoom;
  vec2 sa = vec2(0.0), res = vec2(0.0);
  float sc = 8.0;
  for (int j = 0; j < 11; j++) {
    p = glsRotate(p, 1.0);
    sa = glsRotate(sa, 1.0);
    vec2 layer = p * sc + vec2(float(j)) + sa - vec2(t * 0.34);
    sa += sin(layer);
    res += (0.5 + 0.5 * cos(layer)) / sc;
    sc *= 1.16;
  }
  return res.x + res.y;
}
vec3 fluid(vec2 p, float t) {
  float shape = neuroShape(p, t);
  float phase = shape * (10.0 + uFWarp) + p.x * 1.7 - p.y * 1.3 - t * 0.52;
  float rwid = 0.62 - 0.24 * uFRidge;
  float primary = pow(abs(cos(phase)), max(1.3, uFSharp * rwid));
  float secondary = pow(abs(cos(phase * 0.53 + atan(p.y, p.x) * 2.0 + t * 0.21)), max(1.6, uFSharp * (rwid + 0.1)));
  float fil = max(primary, secondary * 0.64);
  float core = pow(primary, 4.0);
  float pol = 0.5 + 0.5 * sin(phase * 0.37 + shape * 3.0);
  vec3 col = mix(uFA * 0.42, uFD * 0.48, pol * 0.46);
  col = mix(col, uFB, fil * 0.72);
  col = mix(col, uFC, core * 0.68);
  col += uFHi * pow(core, 3.0) * 0.16;
  col = col / (1.0 + col * 0.34);
  return finishPreset(col, p);
}
`;

  const CHROME = `
vec3 fluid(vec2 p, float t) {
  vec2 q = p * (1.0 + uFZoom * 0.35);
  float amp = 0.028 * uFWarp;
  for (int i = 1; i <= 9; i++) {
    float fi = float(i);
    q.x += amp / fi * cos(fi * 2.7 * q.y + t * 0.46);
    q.y += amp / fi * cos(fi * 3.1 * q.x - t * 0.4);
  }
  float flare = clamp(1.0 / max(abs(sin(t * 0.24 - q.y - q.x)), 0.045), 0.0, 18.0);
  float metal = smoothstep(1.15, 7.5, flare);
  float fold = 0.5 + 0.5 * cos((q.x - q.y) * (3.2 + uFSharp * 0.28) + t * 0.32);
  vec3 col = lqRamp(clamp(metal * 0.74 + fold * 0.36, 0.0, 1.0), uFD, uFC, uFB, uFA);
  col = mix(col, uFA, pow(metal, 5.0) * 0.62);
  return finishPreset(col, p);
}
`;

  const METAL = `
uniform float uFMAngle; uniform float uFMScale; uniform float uFMStretch; uniform float uFMEvo;
uniform float uFMRough; uniform float uFMDepth; uniform float uFMBands; uniform float uFMShift;
float metalPhase(vec2 p, float t) {
  float stretch = mix(0.48, 1.58, clamp(uFMStretch, 0.0, 1.0));
  vec2 q = glsRotate(p / max(uFMScale, 0.05), uFMAngle);
  q = vec2(q.x / stretch, q.y * stretch);
  float cyc = t * 0.46;
  float ev = clamp(uFMEvo, 0.0, 2.0);
  q.x += sin(q.y * 1.86 - cyc) * 0.095 * ev;
  q.x += sin((q.x + q.y) * 1.28 + cyc * 2.0 + 1.4) * 0.045 * ev;
  q.y += sin(q.x * 1.52 + cyc + 0.8) * 0.07 * ev;
  float rep = max(uFMBands, 1.0);
  return q.x * rep * 2.18
       + sin(q.y * (1.3 + rep * 0.26) - cyc) * 0.56 * ev
       + sin((q.x - q.y) * 1.34 + cyc * 2.0 + 1.7) * 0.27 * ev
       + sin((q.x * 0.72 + q.y) * 2.1 - cyc * 3.0 + 0.35) * 0.11 * ev
       + sin(cyc) * 0.1 + sin(cyc * 3.0 + 0.7) * 0.035 + cyc;
}
float metalTone(float ph) {
  float wave = 0.5 + 0.5 * cos(ph);
  float ro = clamp(uFMRough, 0.0, 1.0), de = clamp(uFMDepth, 0.0, 1.0);
  float edge = 0.025 + ro * 0.18;
  float broad = smoothstep(0.5 - edge, 0.5 + edge, wave);
  float hard = pow(wave, mix(13.0, 4.0, ro));
  float fold = pow(1.0 - wave, mix(9.0, 3.0, ro));
  float body = mix(wave, broad, 0.2 + de * 0.3);
  return clamp(0.018 + body * (0.46 + de * 0.12) + hard * (0.3 + de * 0.42) - fold * (0.07 + de * 0.11), 0.0, 1.0);
}
vec3 metalSample(vec2 p, float t, out float tone) {
  vec2 bp = glsRotate(p / max(uFMScale, 0.05), uFMAngle);
  float brushed = sin(bp.y * 146.0 + sin(bp.x * 11.0) * 0.58) + 0.48 * sin(bp.y * 317.0 - bp.x * 5.0);
  tone = metalTone(metalPhase(p, t));
  float v = clamp(tone + brushed * (0.004 + clamp(uFMRough, 0.0, 1.0) * 0.014), 0.0, 1.0);
  return lqRamp(v, uFD, uFB, uFC, uFA);
}
vec3 fluid(vec2 p, float t) {
  vec2 split = glsRotate(vec2(0.0, 1.0), uFMAngle) * uFMShift * 0.045;
  float tc, tx;
  vec3 neutral = metalSample(p, t, tc);
  vec3 optical = vec3(metalSample(p + split, t, tx).r, neutral.g, metalSample(p - split, t, tx).b);
  float fringe = clamp(length(optical - neutral) * 4.0, 0.0, 1.0);
  vec3 col = mix(neutral, optical, clamp(uFMShift * (0.72 + fringe * 0.28), 0.0, 1.0));
  float ro = clamp(uFMRough, 0.0, 1.0), de = clamp(uFMDepth, 0.0, 1.0);
  col = mix(col, uFHi, pow(tc, mix(12.0, 5.0, ro)) * de * 0.06);
  vec3 n = normalize(vec3(p, sqrt(max(1.0 - clamp(dot(p, p), 0.0, 1.0), 0.0))));
  float key = pow(max(dot(n, normalize(vec3(-0.48, 0.62, 0.62))), 0.0), mix(7.0, 3.0, ro));
  float fill = pow(max(dot(n, normalize(vec3(0.7, -0.34, 0.63))), 0.0), mix(10.0, 4.0, ro));
  float limb = 1.0 - n.z;
  col *= 0.86 + n.z * 0.14;
  col = mix(col, uFHi, key * (0.05 + de * 0.13));
  col = mix(col, uFC, fill * (0.025 + de * 0.07));
  col = mix(col, uFD, pow(limb, 3.0) * (0.12 + de * 0.15));
  col = mix(col, uFHi, pow(limb, 10.0) * (0.035 + de * 0.055));
  return finishPreset(col, p);
}
`;

  const OPAL = `
vec3 fluid(vec2 p, float t) {
  vec2 q = p * (0.8 + uFZoom * 0.64);
  float cx = 0.76 + uFWarp * 0.085;
  float d = -t * 0.42, a = 0.0;
  for (int i = 0; i < 8; i++) {
    float fi = float(i);
    a += cos(fi - d - a * q.x * cx);
    d += sin(q.y * fi * cx + a);
  }
  d += t * 0.42;
  vec2 c1 = cos(q * vec2(d, a)) * 0.6 + 0.4;
  float c2 = cos(a + d) * 0.5 + 0.5;
  vec3 inter = 0.5 + 0.5 * cos(vec3(c1.x, c1.y, c2) * cos(vec3(d, a, 2.5)) * 0.5 + 0.5);
  float tone = fract(inter.r * 0.37 + inter.g * 0.51 + inter.b * 0.73 + c1.x * 0.22 - c1.y * 0.15);
  vec3 col = lqRamp(tone, uFB, uFC, uFD, uFA);
  col = mix(col, uFA, 0.16 + 0.1 * inter.b);
  col = col / (1.0 + col * 0.16);
  return finishPreset(col, p);
}
`;

  const FROST = `
vec3 fluid(vec2 p, float t) {
  vec2 q = p * (0.66 + uFZoom * 0.92);
  q.y += t * 0.055;
  float blur = 0.011 + 0.006 * uFZoom;
  vec2 wf = vec2(lqFbm(q * 1.14 + vec2(t * 0.055, 0.0), blur).x,
                 lqFbm(q * 1.14 + vec2(6.8, -t * 0.048), blur).x);
  vec2 w = q + (wf - 0.5) * (0.28 + uFWarp * 0.17);
  vec2 body = lqFbm(w * 1.48 + vec2(t * 0.032, -t * 0.02), blur * 1.48);
  float veins = lqRidgeS(lqFbm(w * 2.36 + vec2(3.1, -t * 0.024), blur * 2.36), uFSharp);
  float v = mix(lqStepS(body, 0.1, 0.9), clamp(veins * 0.8 + body.x * 0.46, 0.0, 1.0), uFRidge);
  vec3 col = lqRamp(v, uFA, uFB, uFC, uFD);
  col = mix(col, uFA, 0.08 * smoothstep(0.62, 0.92, body.x));
  return finishPreset(col, p);
}
`;

  const MEMBRANE = `
vec3 fluid(vec2 p, float t) {
  vec2 q = p / (0.76 + uFZoom * 0.34);
  float rimE = pow(max(1.0 - q.x * q.x, 0.0), 0.72);
  float drift = t * 0.82;
  float amp = 0.2 + uFWarp * 0.018;
  float mainY = rimE * (amp * sin(q.x * 1.48 + drift) + 0.055 * sin(q.x * 3.2 - drift * 0.43 + 1.1));
  float d = q.y - mainY;
  float w = 0.11 + (1.0 - uFRidge) * 0.075;
  float ww = max(w * w, 0.001);
  float membrane = exp(-d * d / ww) * rimE;
  float up = exp(-(d - 0.105) * (d - 0.105) / max(w * w * 2.4, 0.001)) * rimE;
  float lo = exp(-(d + 0.115) * (d + 0.115) / max(w * w * 2.8, 0.001)) * rimE;
  float crest = exp(-d * d / 0.0026) * rimE;
  float depth = sqrt(max(1.0 - clamp(dot(p, p), 0.0, 1.0), 0.0));
  vec3 col = mix(uFA * 0.7, uFD * 0.34, smoothstep(-0.82, 0.82, q.y));
  col = mix(col, uFB, up * 0.7);
  col = mix(col, uFC, lo * 0.62);
  col += mix(uFB, uFC, 0.46) * membrane * 0.34;
  col += uFHi * crest * 0.14;
  col *= 0.58 + 0.42 * depth;
  return finishPreset(col, p);
}
`;

  const DROP = `
vec3 fluid(vec2 p, float t) {
  float depth = sqrt(max(1.0 - clamp(dot(p, p), 0.0, 1.0), 0.0));
  vec2 q = p * mix(0.72, 1.0, depth * 0.62 + 0.38);
  q = glsRotate(q, -0.24 + 0.06 * sin(t * 0.17));
  float sc = 1.0 + uFZoom * 1.12;
  float blur = 0.012 + 0.006 * uFZoom;
  vec2 da = lqFbm(q * 1.28 + vec2(t * 0.095, -t * 0.034), blur * 1.28);
  vec2 db = lqFbm(glsRotate(q, 1.08) * 1.62 + vec2(-t * 0.042, t * 0.078), blur * 1.62);
  vec2 f = q + vec2(da.x - 0.5, db.x - 0.5) * (0.24 + uFWarp * 0.1);
  f.x += sin(f.y * 2.15 + t * 0.24) * (0.035 + uFWarp * 0.012);
  f.y += sin(f.x * 1.38 - t * 0.18) * (0.045 + uFWarp * 0.01);
  vec2 body = lqFbm(f * sc + vec2(t * 0.025, -t * 0.018), blur * sc);
  float ms = 1.72 + uFZoom * 0.9;
  float marble = lqRidgeS(lqFbm(f * ms + vec2(2.7, -t * 0.035), blur * ms), 0.8 + uFSharp * 0.46);
  float v = clamp(mix(body.x, body.x * 0.62 + marble * 0.58, uFRidge), 0.0, 1.0);
  vec3 col = lqRamp(v, uFA, uFB, uFC, uFD);
  float light = pow(max(dot(normalize(vec3(p, depth)), normalize(vec3(-0.48, 0.62, 0.92))), 0.0), 3.2);
  col = mix(col, uFHi, light * (0.035 + 0.05 * uFShade));
  col *= 0.74 + 0.26 * depth;
  return finishPreset(col, p);
}
`;

  const EMBER = `
vec3 fluid(vec2 p, float t) {
  float sc = 1.08 + uFZoom * 1.18;
  float blur = 0.011 + 0.005 * uFZoom;
  float rad = length(p);
  float tw = t * 0.055 + rad * (0.72 + uFWarp * 0.11) + 0.08 * sin(t * 0.31 + rad * 4.0);
  vec2 q = glsRotate(p * sc, tw);
  vec2 low = lqFbm(q * 1.18 + vec2(t * 0.068, -t * 0.105), blur * 1.18);
  vec2 cr = lqFbm(glsRotate(q, -1.12) * 1.52 + vec2(-t * 0.094, t * 0.042) + vec2(low.x * 1.35, -low.x * 0.72), blur * 1.52);
  vec2 w = q + vec2(low.x - 0.5, cr.x - 0.5) * (0.3 + uFWarp * 0.12);
  vec2 melt = lqFbm(w * 1.34 + vec2(cr.x * 1.48, low.x * 1.12), blur * 1.34);
  float vs = 2.05 + uFZoom * 0.72;
  float veins = lqRidgeS(lqFbm(w * vs + vec2(-2.1, t * 0.052), blur * vs), 0.82 + uFSharp * 0.58);
  float heat = smoothstep(0.18, 0.92, melt.x * (0.72 - uFRidge * 0.16) + veins * (0.32 + uFRidge * 0.5));
  vec3 col = lqRamp(heat, uFA, uFB, uFC, uFD);
  col *= 0.94 + 0.06 * sin(t * 0.44 + melt.x * 5.0);
  col = mix(col, uFHi, pow(veins, 4.0) * 0.045);
  return finishPreset(col, p);
}
`;

  const LENS = `
vec3 fluid(vec2 p, float t) {
  float depth = sqrt(max(1.0 - clamp(dot(p, p), 0.0, 1.0), 0.0));
  float sc = 0.82 + uFZoom * 1.08;
  float blur = 0.012 + 0.005 * uFZoom;
  vec2 q = glsRotate(p * sc, 0.08 * sin(t * 0.17));
  vec2 da = lqFbm(q * 1.16 + vec2(t * 0.052, -t * 0.078), blur * 1.16);
  vec2 db = lqFbm(glsRotate(q, 1.21) * 1.34 + vec2(-t * 0.064, t * 0.041), blur * 1.34);
  q += vec2(da.x - 0.5, db.x - 0.5) * (0.34 + uFWarp * 0.105);
  vec2 body = lqFbm(q * 1.42 + vec2(db.x * 0.82, da.x * 0.66), blur * 1.42);
  float rp = q.y * (2.2 + uFWarp * 0.11) + sin(q.x * 1.72 - t * 0.19) * 0.92 + sin((q.x + q.y) * 1.08 + t * 0.13) * 0.46;
  float ribbon = pow(clamp(1.0 - abs(sin(rp)), 0.0, 1.0), 0.82 + uFSharp * 0.23);
  float fold = lqRidgeS(lqFbm(q * 2.05 + vec2(2.8, -t * 0.037), blur * 2.05), 0.9 + uFSharp * 0.32);
  float v = clamp(body.x * 0.5 + da.x * 0.16 + ribbon * (0.2 + uFRidge * 0.2) + fold * uFRidge * 0.18, 0.0, 1.0);
  vec3 col = lqRamp(v, uFA, uFB, uFC, uFD);
  col = mix(col, uFD, clamp(pow(ribbon, 3.1) * (0.24 + 0.28 * uFRidge) + pow(fold, 4.2) * 0.08, 0.0, 0.52));
  col *= 0.7 + depth * 0.3;
  float key = pow(max(dot(normalize(vec3(p, depth)), normalize(vec3(-0.42, 0.58, 0.9))), 0.0), 4.0);
  col = mix(col, uFHi, key * 0.055);
  return finishPreset(col, p);
}
`;
  /* the lens preset bends its rim with a slow noise field; on a loop circle here */
  const LENS_NORMAL = `
vec2 lensNormal(vec2 base, vec2 p) {
  vec2 o = vec2(cos(uLoop), sin(uLoop)) * 0.6;
  vec2 tg = vec2(-base.y, base.x);
  float a = lqFbm(p * 2.15 + o, 0.018).x;
  float b = lqFbm(glsRotate(p, 1.37) * 2.55 - o.yx, 0.021).x;
  return normalize(base + tg * ((a - b) * 0.76 + sin(atan(p.y, p.x) * 3.0 + uLoop) * 0.08));
}
`;

  /* reference presets. Panel keys: colours fA–fD, highlight fHi; Scale = zoom×100, Warp = warp×10,
     Ridges = ridgeAmt×100, Sharpness = sharp×10, Shading, Glass, Gloss, Sheen ×100, Wobble = contour×100.
     The rest are fixed per style. */
  const BASE = {
    speed: 1, contour: 0, zoom: 0.3, warp: 3, ridge: 0.5, sharp: 2.2, shade: 0.3, sheen: 0.36, gloss: 0.28,
    glass: 0.42, midA: 0.2, edgeA: 0.22, exposure: 1,
    hi: '#FFFFFF', shellIn: '#FFFFFF', sheenC: '#EAF4FF', specC: '#DCEAFF',
  };
  const P = (o) => Object.assign({}, BASE, o);
  const presets = {
    wave: P({ speed: 0.82, zoom: 0.36, warp: 3.2, ridge: 0.5, sharp: 2.2, shade: 0.12, sheen: 0.28, gloss: 0.24, glass: 0.44, midA: 0.18, edgeA: 0.18, exposure: 2,
      a: '#FFD86B', b: '#82F4FF', c: '#FF7BD5', d: '#8E6CFF', shellMid: '#9BF4FF', shellEdge: '#C5A9FF', canvas: '#030409', glow: '#956CFF' }),
    membrane: P({ speed: 0.95, contour: 0.1, zoom: 0.36, warp: 2.6, ridge: 0.46, shade: 0.08, sheen: 0.22, gloss: 0.36, glass: 0.48, midA: 0.18, edgeA: 0.2, exposure: 1.35,
      a: '#09030E', b: '#CE2CCB', c: '#FF5C71', d: '#7B53FF', hi: '#FFD9F0', shellMid: '#E48BFF', shellEdge: '#FF7890', sheenC: '#FFF1FA', specC: '#E7D9FF', canvas: '#020105', glow: '#CE2CCB' }),
    aurora: P({ speed: 3, contour: 0.08, zoom: 0.4, warp: 4.2, ridge: 0.62, sharp: 2.1, shade: 0.18, exposure: 1.18,
      a: '#030816', b: '#20F0B6', c: '#32A8FF', d: '#A34BFF', shellMid: '#32A8FF', shellEdge: '#20F0B6', canvas: '#010207', glow: '#20F0B6' }),
    neuro: P({ speed: 1.32, contour: 0.05, zoom: 0.55, warp: 5.4, ridge: 0.78, sharp: 4.2, shade: 0.16, exposure: 1.25,
      a: '#06020E', b: '#0099FF', c: '#258BFF', d: '#1375FF', shellMid: '#1951C2', shellEdge: '#00E9FF', canvas: '#020105', glow: '#0099FF' }),
    chrome: P({ speed: 2, zoom: 0.36, warp: 3.8, ridge: 0.44, sharp: 5.2, shade: 0.58, exposure: 1.08,
      a: '#FFFFFF', b: '#B9C0CA', c: '#343A43', d: '#030405', shellMid: '#B9C0CA', shellEdge: '#FFFFFF', canvas: '#050608', glow: '#FFFFFF' }),
    opal: P({ speed: 1.5, zoom: 0.3, warp: 2.8, ridge: 0.36, sharp: 2, shade: 0.1, sheen: 0.3, gloss: 0.26, glass: 0.38, midA: 0.2, edgeA: 0.2, exposure: 1.12,
      a: '#FFF6E8', b: '#6EF2CF', c: '#FF91D8', d: '#756BFF', shellMid: '#CDE5FF', shellEdge: '#D9C8FF', canvas: '#07080D', glow: '#9E8CFF' }),
    prism: P({ speed: 1.8, contour: 0.03, zoom: 0.46, warp: 4.4, ridge: 0.72, shade: 0.06, sheen: 0.26, gloss: 0.24, glass: 0.4, midA: 0.18, edgeA: 0.18, exposure: 1.5,
      a: '#FFFFFF', b: '#1677FF', c: '#F249A0', d: '#35E6B2', shellMid: '#66E8FF', shellEdge: '#D26CFF', canvas: '#03040A', glow: '#1677FF' }),
    frost: P({ speed: 2.22, contour: 0.04, zoom: 0.36, warp: 3.7, ridge: 0.45, sharp: 2.05, shade: 0.3, sheen: 0.34, gloss: 0.28, glass: 0.42, midA: 0.2, edgeA: 0.22, exposure: 1,
      a: '#F7FBFF', b: '#D6E8F7', c: '#A8C8F0', d: '#6F9EE8', shellMid: '#D6E8F7', shellEdge: '#6F9EE8', canvas: '#000000', glow: '#6F9EE8' }),
    drop: P({ speed: 0.9, contour: 0.08, zoom: 0.48, warp: 2.65, ridge: 0.42, sharp: 2.4, shade: 0.16, sheen: 0.22, gloss: 0.42, glass: 0.66, midA: 0.32, edgeA: 0.24, exposure: 1.24,
      a: '#020B1D', b: '#0756B8', c: '#1EC8FF', d: '#DDFBFF', hi: '#EAFBFF', shellIn: '#F6FDFF', shellMid: '#4FD7FF', shellEdge: '#466DFF', sheenC: '#DDFBFF', specC: '#A8D9FF', canvas: '#010207', glow: '#168DFF' }),
    ember: P({ speed: 1.12, contour: 0.04, zoom: 0.58, warp: 4.7, ridge: 0.73, sharp: 3.3, shade: 0.18, sheen: 0.2, gloss: 0.34, glass: 0.62, midA: 0.28, edgeA: 0.24, exposure: 1.28,
      a: '#100016', b: '#4A0E8F', c: '#A52EFF', d: '#F1A7FF', hi: '#FFD6FF', shellIn: '#FCF5FF', shellMid: '#C257FF', shellEdge: '#6C2DFF', sheenC: '#F8E6FF', specC: '#D4B7FF', canvas: '#030006', glow: '#A52EFF' }),
    lens: P({ speed: 0.76, contour: 0.16, zoom: 0.46, warp: 3.65, ridge: 0.58, sharp: 2.7, shade: 0.14, sheen: 0.14, gloss: 0.52, glass: 0.82, midA: 0.42, edgeA: 0.2, exposure: 1.2,
      a: '#1B102B', b: '#7056A8', c: '#BFA5F5', d: '#F1E8FF', shellIn: '#F6F0FF', shellMid: '#D9C7FF', shellEdge: '#B59AE8', specC: '#E9DEFF', sheenC: '#FFFFFF', canvas: '#050208', glow: '#B18CFF' }),
    metal: P({ speed: 1.12, shade: 0.1, sheen: 0.14, gloss: 0.46, glass: 0.54, midA: 0.2, edgeA: 0.16, exposure: 1.08,
      /* metal: Scale = metalScale×100, Warp = evolution×10, Ridges = band density×25, Sharpness = (1 − roughness)×10 */
      zoom: 0.77, warp: 1, ridge: 0.5, sharp: 8.4,
      a: '#FBFCFB', b: '#7F8683', c: '#D6DAD8', d: '#33373A', shellIn: '#F7FCFF', shellMid: '#6EDCFF', shellEdge: '#FF806D', sheenC: '#F7FCFF', specC: '#D9F3FF', canvas: '#050606', glow: '#BDEFFF' }),
  };
  const CODE = { wave: WAVE, membrane: MEMBRANE, aurora: AURORA, neuro: NEURO, chrome: CHROME, opal: OPAL,
    prism: PRISM, frost: FROST, drop: DROP, ember: EMBER, lens: LENS, metal: METAL };

  /* panel values for a style's reference look */
  function panelDefaults(style) {
    const p = presets[style];
    if (!p) return null;
    return {
      fA: p.a, fB: p.b, fC: p.c, fD: p.d, fHi: p.hi,
      fScale: Math.round(p.zoom * 100), fWarp: Math.round(p.warp * 10), fRidge: Math.round(p.ridge * 100),
      fSharp: Math.round(p.sharp * 10), fShade: Math.round(p.shade * 100), fGlass: Math.round(p.glass * 100),
      fGloss: Math.round(p.gloss * 100), fSheen: Math.round(p.sheen * 100), fWobble: Math.round(p.contour * 100),
      fGlow: 0, fFlow: 100,
    };
  }

  const U = [
    ['uFA', '3fv', 'fA'], ['uFB', '3fv', 'fB'], ['uFC', '3fv', 'fC'], ['uFD', '3fv', 'fD'], ['uFHi', '3fv', 'fHi'],
    ['uFShellIn', '3fv', 'fShellIn'], ['uFShellMid', '3fv', 'fShellMid'], ['uFShellEdge', '3fv', 'fShellEdge'],
    ['uFSheenC', '3fv', 'fSheenC'], ['uFSpecC', '3fv', 'fSpecC'], ['uFGlowC', '3fv', 'fGlowC'], ['uFCanvas', '3fv', 'fCanvas'],
    ['uFZoom', '1f', 'fZoom'], ['uFWarp', '1f', 'fWarp'], ['uFRidge', '1f', 'fRidge'], ['uFSharp', '1f', 'fSharp'],
    ['uFShade', '1f', 'fShade'], ['uFGloss', '1f', 'fGloss'], ['uFSheen', '1f', 'fSheen'], ['uFGlassOp', '1f', 'fGlassOp'],
    ['uFGlassOn', '1f', 'fGlassOn'], ['uFMidA', '1f', 'fMidA'], ['uFEdgeA', '1f', 'fEdgeA'], ['uFContour', '1f', 'fContour'],
    ['uFEdgeGlow', '1f', 'fEdgeGlow'], ['uFExpo', '1f', 'fExpo'], ['uFEmissive', '1f', 'fEmissive'], ['uFVoice', '1f', 'fVoice'],
    ['uFT', '1f', 'fT'], ['uFT2', '1f', 'fT2'], ['uFMix', '1f', 'fMix'], ['uFDrag', '2f', 'fDrag'],
  ];
  const METAL_U = [
    ['uFMAngle', '1f', 'fMAngle'], ['uFMScale', '1f', 'fMScale'], ['uFMStretch', '1f', 'fMStretch'], ['uFMEvo', '1f', 'fMEvo'],
    ['uFMRough', '1f', 'fMRough'], ['uFMDepth', '1f', 'fMDepth'], ['uFMBands', '1f', 'fMBands'], ['uFMShift', '1f', 'fMShift'],
  ];

  const programs = {};
  Object.keys(CODE).forEach((k) => {
    programs[k] = {
      code: COMMON + CODE[k] + (k === 'lens' ? LENS_NORMAL : PLAIN_LENS) + SHELL,
      uniforms: U.concat(k === 'metal' ? METAL_U : []),
    };
  });

  function rgb(hex, out) {
    const n = parseInt(String(hex || '#000000').slice(1), 16) || 0;
    out[0] = ((n >> 16) & 255) / 255; out[1] = ((n >> 8) & 255) / 255; out[2] = (n & 255) / 255;
    return out;
  }
  function n(v, k, d) { const x = Number(v[k]); return Number.isFinite(x) ? x : d; }
  const vec = (u, k) => (u[k] || (u[k] = new Float32Array(3)));

  function fill(u, v, m, c) {
    const p = presets[v.style];
    if (!p) return;
    const d = panelDefaults(v.style);
    rgb(v.fA || d.fA, vec(u, 'fA')); rgb(v.fB || d.fB, vec(u, 'fB'));
    rgb(v.fC || d.fC, vec(u, 'fC')); rgb(v.fD || d.fD, vec(u, 'fD'));
    rgb(v.fHi || d.fHi, vec(u, 'fHi'));
    rgb(p.shellIn, vec(u, 'fShellIn')); rgb(p.shellMid, vec(u, 'fShellMid')); rgb(p.shellEdge, vec(u, 'fShellEdge'));
    rgb(p.sheenC, vec(u, 'fSheenC')); rgb(p.specC, vec(u, 'fSpecC')); rgb(p.glow, vec(u, 'fGlowC'));
    /* the disc behind the fluid follows the scene background, tinted by the style's own */
    const bg = rgb(v.background || '#040008', [0, 0, 0]), cv = rgb(p.canvas, [0, 0, 0]), canvas = vec(u, 'fCanvas');
    for (let i = 0; i < 3; i++) canvas[i] = bg[i] * 0.5 + cv[i] * 0.5;
    const scale = n(v, 'fScale', d.fScale) / 100, warp = n(v, 'fWarp', d.fWarp) / 10;
    const ridge = n(v, 'fRidge', d.fRidge) / 100, sharp = n(v, 'fSharp', d.fSharp) / 10;
    u.fZoom = scale; u.fWarp = warp; u.fRidge = ridge; u.fSharp = sharp;
    u.fShade = n(v, 'fShade', d.fShade) / 100;
    u.fGloss = n(v, 'fGloss', d.fGloss) / 100;
    u.fSheen = n(v, 'fSheen', d.fSheen) / 100;
    u.fGlassOp = n(v, 'fGlass', d.fGlass) / 100;
    u.fGlassOn = u.fGlassOp > 0.005 ? 1 : 0;
    u.fMidA = p.midA; u.fEdgeA = p.edgeA;
    u.fContour = n(v, 'fWobble', d.fWobble) / 100;
    u.fEdgeGlow = n(v, 'fGlow', 0) / 100;
    u.fExpo = p.exposure * n(v, 'exposure', 120) / 120;
    u.fEmissive = v.style === 'wave' || v.style === 'prism' ? 1 : 0;
    u.fVoice = v.style === 'membrane' ? 1 : 0;
    /* loop time with a crossfade into the previous lap over the last fifth */
    const lap = n(v, 'loop', 12) * p.speed * n(m, 'fFlow', 100) / 100;
    u.fT = c.phase * lap;
    u.fT2 = (c.phase - 1) * lap;
    const w = Math.min(1, Math.max(0, (c.phase - 0.8) / 0.2));
    u.fMix = w * w * (3 - 2 * w);
    u.fDrag = u.fDrag || [0, 0];
    u.fDrag[0] = u.dragX || 0; u.fDrag[1] = u.dragY || 0;
    /* chromatic metal */
    u.fMScale = scale; u.fMEvo = warp; u.fMBands = Math.max(1, ridge * 4);
    u.fMRough = Math.min(1, Math.max(0, 1 - sharp / 10)); u.fMDepth = 0.38;
    u.fMAngle = 65 * Math.PI / 180; u.fMStretch = 0.23; u.fMShift = 0.42;
  }

  const styles = [
    { id: 'wave', label: 'Wave', tip: 'Voice-assistant wave: four coloured bands round a hot crest (LerSent001)' },
    { id: 'membrane', label: 'Membrane', tip: 'One broad voice membrane with soft veils (LerSent001)' },
    { id: 'prism', label: 'Prism', tip: 'Three filled spectrum waves on a bright support line (LerSent001)' },
    { id: 'aurora', label: 'Aurora', tip: 'Northern-light curtains over a starfield (LerSent001)' },
    { id: 'drop', label: 'Blue drop', tip: 'Slow liquid marbling under a thick lens (LerSent001)' },
    { id: 'ember', label: 'Ember', tip: 'Molten violet folds in a breathing spiral (LerSent001)' },
    { id: 'lens', label: 'Lens', tip: 'Soft cells and caustic ribbons bent by a wobbling lens (LerSent001)' },
    { id: 'metal', label: 'Metal', tip: 'Brushed chromatic metal bands with colour fringes (LerSent001)' },
    { id: 'chrome', label: 'Chrome', tip: 'Liquid chrome folds and flares (LerSent001)' },
    { id: 'opal', label: 'Opal', tip: 'Iridescent opal interference (LerSent001)' },
    { id: 'frost', label: 'Frost', tip: 'Cloudy frost with adjustable veins (LerSent001)' },
    { id: 'neuro', label: 'Neuro', tip: 'Electric filament field (LerSent001)' },
  ];

  return { programs, fill, presets, panelDefaults, styles };
}
