/* Orb core: shader, renderer, loop clock and settings→uniform mapping.
 *
 * Everything lives inside orbModule() with no outside dependencies, so the code
 * exporter can inline orbModule.toString() into a standalone embed.
 *
 * Control units follow orb-studio (Size 100% = zoom 1, Swirl detail 186% = scale 1.86, …).
 * Time never enters the shader: every motion term is a loop-safe phase from the clock. */
function orbModule(extra) {
  'use strict';

  /* Credits (kept inside the function so exported code carries them):
   * - Marble style (MARBLE_FS): after "Magical Marbles in Three.js" by Matt Rossman
   *   (https://github.com/mattrossman/magic-marble-tutorial). MIT License, Copyright (c) 2009 - 2020
   *   Codrops. Permission is hereby granted, free of charge, to any person obtaining a copy of this
   *   software and associated documentation files, to deal in the Software without restriction,
   *   subject to including the copyright notice and this permission notice in all copies or
   *   substantial portions of the Software. THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF
   *   ANY KIND. */

  const TAU = Math.PI * 2;
  const MAX_RAYS = 24;
  const OUT_GLSL = (extra && extra.outGlsl) || 'uniform vec2 uOut; vec4 orbOut(vec3 fg, float a) { return vec4(fg, a); }';

  const VS = `
attribute vec2 pos;
void main() { gl_Position = vec4(pos, 0.0, 1.0); }
`;

  /* ── Marble style ──
   * After Matt Rossman's "Magical Marbles in Three.js" (Codrops, 2021): a fake interior volume
   * made by marching the view ray through the sphere and stacking height-field slices.
   * The height and displacement textures are replaced by 3D noise sampled by direction,
   * so there is no texture seam. Lighting follows the tutorial: the volume is the diffuse colour of a
   * MeshStandardMaterial (roughness 0.1) lit only by an environment, here a procedural studio. */
  const MARBLE_FS = `
precision highp float;

uniform vec2  uResolution;
uniform vec2  uCenter;
uniform float uSize;
uniform float uExposure;
uniform vec3  uBackground;
${OUT_GLSL}
uniform float uSpin;
uniform float uTumble;
uniform vec3  uSwirlFlow;      /* drift offset, travels a closed circle each loop */

uniform vec3  uMarbleBase;
uniform vec3  uMarbleGlow;
uniform float uMarbleIntensity; /* environment light strength */
uniform float uMarbleGloss;     /* reflection strength */
uniform float uMarbleRough;     /* surface roughness */
uniform float uMarbleScale;     /* height-field frequency */
uniform float uMarbleSeed;
uniform float uMarbleDepth;     /* march length through the sphere */
uniform float uMarbleLayers;    /* march steps (slices) */
uniform float uMarbleSoft;      /* slice smoothing */
uniform float uMarbleWarp;      /* displacement strength */

#define MAX_LAYERS 48

/* rotation by a radians, for v *= rot2(a) */
mat2 rot2(float a) { vec2 k = vec2(cos(a), sin(a)); return mat2(k.x, -k.y, k.y, k.x); }
/* camera: 5 units away, FOCAL is the lens length */
#define FOCAL 2.142857
/*STUDIO*/

float hash3(vec3 p) {
  return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453);
}

float noise3(in vec3 p) {
  vec3 ip = floor(p);
  vec3 f  = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float n000 = hash3(ip);
  float n100 = hash3(ip + vec3(1,0,0));
  float n010 = hash3(ip + vec3(0,1,0));
  float n110 = hash3(ip + vec3(1,1,0));
  float n001 = hash3(ip + vec3(0,0,1));
  float n101 = hash3(ip + vec3(1,0,1));
  float n011 = hash3(ip + vec3(0,1,1));
  float n111 = hash3(ip + vec3(1,1,1));
  return mix(
    mix(mix(n000,n100,f.x), mix(n010,n110,f.x), f.y),
    mix(mix(n001,n101,f.x), mix(n011,n111,f.x), f.y),
    f.z
  );
}

vec3 noiseVec(vec3 p) {
  return vec3(noise3(p), noise3(p + vec3(31.7, 7.3, 13.1)), noise3(p + vec3(5.9, 47.2, 23.8))) - 0.5;
}

/* the "height map": a seamless field over sphere directions. The tutorial's noise.jpg is
   high-contrast blobs spanning the full 0..1 range, so the noise is stretched to match. */
float heightField(vec3 dir) {
  vec3 q = dir * uMarbleScale + vec3(uMarbleSeed * 0.731, uMarbleSeed * 1.37, uMarbleSeed * 0.519);
  float n = noise3(q) * 0.62 + noise3(q * 2.03 + 11.7) * 0.28 + noise3(q * 4.11 + 3.1) * 0.1;
  return smoothstep(0.3, 0.7, n);
}

/* article's two counter-scrolling displacement lookups, here on a closed loop */
vec3 displace(vec3 p) {
  vec3 d = normalize(p) * 1.7;
  vec3 a = noiseVec(d + uSwirlFlow);
  vec3 b = noiseVec(d * vec3(1., -1., 1.) - uSwirlFlow + 19.3);
  return p + uMarbleWarp * (a + b);
}

float marchMarble(vec3 rayOrigin, vec3 rayDir) {
  float perIteration = 1. / uMarbleLayers;
  vec3 deltaRay = rayDir * perIteration * uMarbleDepth;
  /* per-pixel jitter of the start point turns slice banding into fine grain */
  vec3 p = rayOrigin + deltaRay * fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
  float totalVolume = 0.;
  for (int i = 0; i < MAX_LAYERS; i++) {
    if (float(i) >= uMarbleLayers) break;
    float h = heightField(normalize(displace(p)));
    float cutoff = 1. - float(i) * perIteration;
    float slice = smoothstep(cutoff, cutoff + uMarbleSoft, h);
    totalVolume += slice * perIteration;
    p += deltaRay;
  }
  return totalVolume;
}

void main() {
  vec2 p = (gl_FragCoord.xy - uCenter) / uResolution.y;
  vec3 ro = vec3(0., 0., 5.);
  vec3 rd = normalize(vec3(p / uSize, -FOCAL));

  mat2 mx = rot2(uSpin);
  mat2 my = rot2(uTumble);
  ro.xz *= mx; rd.xz *= mx;
  ro.xy *= my; rd.xy *= my;

  /* unit sphere, with a one-pixel soft silhouette */
  float b = dot(ro, rd);
  float c = dot(ro, ro) - 1.;
  float h = b * b - c;
  float pixel = 4.9 / (FOCAL * uSize * uResolution.y);
  float edge = sqrt(max(dot(ro, ro) - b * b, 0.)); /* ray's closest distance to the centre */
  float cover = clamp((1. - edge) / pixel + 0.5, 0., 1.);
  if (h < 0. || b > 0. || cover <= 0.) {
    gl_FragColor = vec4(0.0);
    return;
  }

  vec3 pos = ro + rd * (-b - sqrt(max(h, 0.)));
  vec3 n = normalize(pos);

  float vol = marchMarble(pos, rd);
  vec3 albedo = mix(toLinear(uMarbleBase), toLinear(uMarbleGlow), vol);
  vec3 col = studioShade(albedo, toWorld(n), toWorld(-rd), uMarbleRough, uMarbleIntensity, uMarbleGloss);
  col = toSrgb(acesFilmic(col, uExposure));
  gl_FragColor = orbOut(col * cover, cover);
}
`;

  /* [uniform, type, key in the uniforms object] per program */
  const COMMON = [
    ['uResolution', '2f', 'viewport'], ['uCenter', '2f', 'center'], ['uSize', '1f', 'size'],
    ['uExposure', '1f', 'exposure'], ['uBackground', '3fv', 'background'], ['uOut', '2f', 'out'],
    ['uSpin', '1f', 'spin'], ['uTumble', '1f', 'tumble'], ['uSwirlFlow', '3fv', 'swirlFlow'],
  ];
  const PROGRAMS = {
    marble: { fs: MARBLE_FS, uniforms: COMMON.concat([
      ['uMarbleBase', '3fv', 'marbleBase'], ['uMarbleGlow', '3fv', 'marbleGlow'],
      ['uMarbleIntensity', '1f', 'marbleIntensity'], ['uMarbleGloss', '1f', 'marbleGloss'], ['uMarbleRough', '1f', 'marbleRough'],
      ['uMarbleScale', '1f', 'marbleScale'], ['uMarbleSeed', '1f', 'marbleSeed'],
      ['uMarbleDepth', '1f', 'marbleDepth'], ['uMarbleLayers', '1f', 'marbleLayers'],
      ['uMarbleSoft', '1f', 'marbleSoft'], ['uMarbleWarp', '1f', 'marbleWarp'],
    ]) },
  };
  /* the shared studio lighting lives in orb-styles.js */
  const STUDIO = (extra && extra.studio) || '';
  PROGRAMS.marble.fs = PROGRAMS.marble.fs.replace('/*STUDIO*/', STUDIO);
  /* extra styles from orb-styles.js share the common uniforms */
  const RATES = (extra && extra.rates) || [];
  if (extra) Object.keys(extra.programs).forEach((k) => {
    PROGRAMS[k] = { fs: extra.programs[k].fs, uniforms: COMMON.concat(extra.programs[k].uniforms) };
  });
  const BAND = 256;

  /* ── wrappers (after Orbkit's) ──
   * Decoration drawn around the orb: a glass bubble, bezels, a viewfinder, print and CRT
   * screens. Orbkit paints these with CSS over its canvas; here they are a second shader pass
   * so PNG, video and code exports carry them. As in Orbkit a wrapper keeps the orb's
   * footprint: the box is the orb's size, and the orb shrinks by the wrapper's inset (glass,
   * negative, grows it to fill the bubble). Lengths Orbkit gives in CSS px use uPx (device px
   * per CSS px), so a line stays a hairline. Rotation and the scan band run on whole cycles
   * of the loop. */
  const WRAPS = ['none', 'glass', 'ring', 'dotted', 'ticks', 'reticle', 'grid', 'halftone', 'scanlines'];
  const WRAP_INSET = { none: 0, glass: -4, ring: 9, dotted: 10, ticks: 12, reticle: 13, grid: 8, halftone: 6, scanlines: 0 };
  const WRAP_FS = `
precision highp float;
uniform vec2  uCenter;
uniform float uBox;     /* wrapper radius, px */
uniform float uPx;      /* device px per CSS px */
uniform float uWrap;    /* index into WRAPS */
uniform float uLayer;   /* 0: under the orb, 1: over it */
uniform vec3  uInk;     /* the wrapper's line colour (Orbkit's currentColor) */
uniform float uTurn;    /* dotted ring rotation, rad */
uniform float uRoll;    /* scanline band position, 0..1 */

const float PI = 3.14159265;
vec4 acc;
void lay(vec3 c, float a) { a = clamp(a, 0.0, 1.0); acc = vec4(c * a, a) + acc * (1.0 - a); }
float ramp(float a, float b, float x) { return clamp((x - a) / (b - a), 0.0, 1.0); }
/* one-pixel anti-aliased band of half-width hw px around distance d px */
float band(float d, float hw) { return clamp(hw + 0.5 - abs(d), 0.0, 1.0); }
float seg(vec2 p, vec2 a, vec2 b) { vec2 pa = p - a, ba = b - a; return length(pa - ba * clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0)); }
/* CSS inset box-shadow on the disc: hole radius rh, offset o (px, y up), blur radius bl */
float insetShadow(vec2 d, float rh, vec2 o, float bl) { return 1.0 - smoothstep(-bl, bl, rh - length(d - o)); }

void main() {
  vec2 d = gl_FragCoord.xy - uCenter;
  float len = length(d);
  float D = 2.0 * uBox;
  float t = len / uBox;                               /* closest-side radius */
  vec2 uv = vec2(d.x, -d.y) / D + 0.5;                /* CSS box coords, top-left origin */
  float edge = uBox - len;
  float disc = clamp(edge + 0.5, 0.0, 1.0);
  vec3 W = vec3(1.0), K = vec3(0.0);
  /* a 1px CSS border inside a disc of radius r */
  #define BORDER(r) (clamp((r) - len + 0.5, 0.0, 1.0) * clamp(len - ((r) - uPx) + 0.5, 0.0, 1.0))
  acc = vec4(0.0);
  int w = int(uWrap + 0.5);
  bool over = uLayer > 0.5;

  if (w == 1) {                                         /* glass */
    if (!over) {
      float sh = 1.0 - smoothstep(-48.0 * uPx, 48.0 * uPx, length(d - vec2(0.0, -24.0 * uPx)) - (uBox - 26.0 * uPx));
      lay(K, 0.55 * sh * (1.0 - disc));
    } else {
      vec2 e = (uv - vec2(0.28, 0.20)) / vec2(0.8, 0.7);
      float te = length(e);
      lay(W, disc * (te < 0.45 ? mix(0.16, 0.03, te / 0.45) : mix(0.03, 0.0, ramp(0.45, 0.72, te))));
      lay(W, disc * (t < 0.995 ? 0.05 * ramp(0.55, 0.995, t) : 0.05 * (1.0 - ramp(0.995, 1.0, t))));
      lay(W, disc * 0.125 * insetShadow(d, uBox, vec2(3.0, -6.0) * uPx, 10.0 * uPx));
      lay(K, disc * (t < 0.93 ? 0.05 * ramp(0.78, 0.93, t) : mix(0.05, 0.02, ramp(0.93, 1.0, t))));
      lay(W, disc * 0.05 * insetShadow(d, uBox + 7.0 * uPx, vec2(0.0, -6.0) * uPx, 12.0 * uPx));
      lay(W, disc * 0.10 * insetShadow(d, uBox + 9.0 * uPx, vec2(0.0, 9.0) * uPx, 16.0 * uPx));
      lay(K, 0.07 * clamp(uBox + uPx - len + 0.5, 0.0, 1.0) * (1.0 - disc));
      /* the window highlight: an ellipse 38% x 22% of the box, turned -25deg, blurred */
      vec2 q = uv - vec2(0.34, 0.21);
      float cs = cos(0.4363), sn = sin(0.4363);
      q = vec2(cs * q.x - sn * q.y, sn * q.x + cs * q.y) / vec2(0.19, 0.11);
      float th = length(q);
      float soft = 1.0 + 10.0 * uPx / (0.11 * D);
      float hl = th < 0.55 ? mix(0.9, 0.3, th / 0.55) : 0.3 * (1.0 - smoothstep(0.55, soft, th));
      lay(W, hl * 0.85);
    }
  } else if (w == 2 && over) {                          /* ring */
    lay(uInk, 0.22 * BORDER(uBox));
    lay(uInk, 0.10 * BORDER(uBox * 0.9));
  } else if (w == 3 && over) {                          /* dotted: 64 dots turning slowly */
    float stp = 2.0 * PI / 64.0;
    float a = atan(d.y, d.x) - uTurn;
    float k = floor(a / stp + 0.5) * stp + uTurn;
    vec2 c = 0.94 * uBox * vec2(cos(k), sin(k));
    lay(uInk, 0.45 * clamp(0.017 * uBox - length(d - c) + 0.5, 0.0, 1.0));
  } else if (w == 4 && over) {                          /* ticks: minor every 6deg, major every 30deg */
    float ang = degrees(atan(d.x, d.y));
    float dm = abs(fract(ang / 6.0 + 0.5) - 0.5) * 6.0;
    float dM = abs(fract(ang / 30.0 + 0.5) - 0.5) * 30.0;
    float toPx = radians(1.0) * len;
    lay(uInk, 0.32 * band(dm * toPx, 0.2 * toPx) * ramp(0.88, 0.90, t) * (1.0 - ramp(0.97, 0.99, t)));
    lay(uInk, 0.60 * band(dM * toPx, 0.375 * toPx) * ramp(0.80, 0.82, t) * (1.0 - ramp(0.97, 0.99, t)));
    lay(uInk, 0.12 * BORDER(uBox));
  } else if (w == 5 && over) {                          /* reticle */
    vec2 v = uv * 100.0;
    vec2 q = 50.0 - abs(v - 50.0);                      /* fold to the top-left quadrant */
    float u = D / 100.0;                                /* px per viewBox unit */
    float br = min(seg(q, vec2(1.0, 1.0), vec2(1.0, 13.0)), seg(q, vec2(1.0, 1.0), vec2(13.0, 1.0)));
    float tk = min(seg(q, vec2(50.0, 1.0), vec2(50.0, 9.0)), seg(q, vec2(1.0, 50.0), vec2(9.0, 50.0)));
    lay(uInk, 0.50 * band(br * u, 0.6 * u));
    lay(uInk, 0.38 * band(tk * u, 0.5 * u));
    lay(uInk, 0.22 * band((length(v - 50.0) - 46.0) * u, 0.35 * u));
  } else if (w == 6) {                                  /* grid: graph paper under the orb */
    if (!over) {
      vec2 pp = uv * D;
      vec2 f = mod(pp, 0.125 * D);
      float lx = clamp(uPx + 0.5 - f.x, 0.0, 1.0), ly = clamp(uPx + 0.5 - f.y, 0.0, 1.0);
      lay(uInk, 0.18 * (1.0 - (1.0 - lx) * (1.0 - ly)) * disc * (1.0 - ramp(0.86, 0.99, t)));
    } else lay(uInk, 0.20 * BORDER(uBox));
  } else if (w == 7 && over) {                          /* halftone over the outer band */
    float cell = 7.0 * uPx;
    vec2 l = mod(uv * D, cell) - 0.5 * cell;
    float hd = clamp((1.14 * uPx - length(l)) / max(0.1 * uPx, 1.0) + 0.5, 0.0, 1.0);
    lay(uInk, 0.5 * hd * disc * ramp(0.40, 0.80, t) * (1.0 - ramp(0.94, 1.0, t)));
  } else if (w == 8 && over) {                          /* scanlines */
    float fy = mod(uv.y * D, 3.0 * uPx);
    lay(K, 0.45 * clamp(uPx + 0.5 - fy, 0.0, 1.0) * disc * (1.0 - ramp(0.84, 1.0, t)));
    float top = mix(-0.33, 1.08, uRoll);
    float bt = (uv.y - top) / 0.3;
    lay(W, 0.07 * disc * clamp(1.0 - abs(2.0 * bt - 1.0), 0.0, 1.0));
    lay(K, 0.5 * disc * insetShadow(d, uBox + 8.0 * uPx, vec2(0.0), 40.0 * uPx));
  }
  gl_FragColor = acc;
}
`;
  const WRAP_UNIFORMS = [
    ['uCenter', '2f', 'center'], ['uBox', '1f', 'wrapBox'], ['uPx', '1f', 'px'], ['uWrap', '1f', 'wrap'],
    ['uLayer', '1f', 'wrapLayer'], ['uInk', '3fv', 'wrapInk'], ['uTurn', '1f', 'wrapTurn'], ['uRoll', '1f', 'wrapRoll'],
  ];

  function compile(gl, type, src, name) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) {
      throw new Error(name + ' shader failed to compile:\n\n' + (gl.getShaderInfoLog(s) || '(no log)'));
    }
    return s;
  }

  /* opts.preserveDrawingBuffer: keep pixels readable after drawing (exports). */
  function createRenderer(canvas, opts) {
    const gl = canvas.getContext('webgl', {
      antialias: false, alpha: true, premultipliedAlpha: true, depth: false, stencil: false,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: !!(opts && opts.preserveDrawingBuffer),
    });
    if (!gl) throw new Error('WebGL is not available in this browser.');

    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const vs = compile(gl, gl.VERTEX_SHADER, VS, 'Vertex');

    /* programs compile on first use, so the unused style costs nothing */
    const built = {};
    function program(style) {
      if (built[style]) return built[style];
      const def = style === '__wrap' ? { fs: WRAP_FS, uniforms: WRAP_UNIFORMS } : PROGRAMS[style] || PROGRAMS.marble;
      const prog = gl.createProgram();
      gl.attachShader(prog, vs);
      gl.attachShader(prog, compile(gl, gl.FRAGMENT_SHADER, def.fs, style + ' fragment'));
      gl.linkProgram(prog);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS) && !gl.isContextLost()) {
        throw new Error(style + ' shader failed to link:\n\n' + (gl.getProgramInfoLog(prog) || '(no log)'));
      }
      const pos = gl.getAttribLocation(prog, 'pos');
      const setters = def.uniforms.map(([name, type, key]) => [gl.getUniformLocation(prog, name), type, key]);
      return (built[style] = { prog, pos, setters });
    }

    function setUniform(loc, type, v) {
      if (loc === null) return;
      if (type === '1f') gl.uniform1f(loc, v);
      else if (type === '2f') gl.uniform2f(loc, v[0], v[1]);
      else if (type === '1fv') gl.uniform1fv(loc, v);
      else if (type === '2fv') gl.uniform2fv(loc, v);
      else if (type === '3fv') gl.uniform3fv(loc, v);
    }

    return {
      canvas,
      /* compile a style ahead of time (throws on shader errors) */
      prepare(style) { program(style); },
      /* banded: draw in 256px tiles, flushing each, so large exports stay under GPU timeouts */
      draw(u, banded) {
        const w = u.viewport[0], h = u.viewport[1];
        const x0 = u.origin || 0;
        gl.viewport(x0, 0, w, h);
        /* the background, premultiplied: alpha 0 leaves the canvas transparent */
        const bgA = u.transparent ? 0 : 1;
        gl.clearColor(u.background[0] * bgA, u.background[1] * bgA, u.background[2] * bgA, bgA);
        gl.disable(gl.SCISSOR_TEST);
        gl.clear(gl.COLOR_BUFFER_BIT);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        const pass = (P) => {
          gl.useProgram(P.prog);
          gl.bindBuffer(gl.ARRAY_BUFFER, buf);
          gl.enableVertexAttribArray(P.pos);
          gl.vertexAttribPointer(P.pos, 2, gl.FLOAT, false, 0, 0);
          for (const [loc, type, key] of P.setters) setUniform(loc, type, u[key]);
          if (!banded) { gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); return; }
          gl.enable(gl.SCISSOR_TEST);
          for (let y = 0; y < h; y += BAND) {
            for (let x = 0; x < w; x += BAND) {
              gl.scissor(x0 + x, y, Math.min(BAND, w - x), Math.min(BAND, h - y));
              gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
              gl.flush();
            }
          }
          gl.disable(gl.SCISSOR_TEST);
        };
        const orb = program(u.style);
        const wrap = u.wrap > 0 ? program('__wrap') : null;
        if (wrap) { u.wrapLayer = 0; pass(wrap); }
        pass(orb);
        if (wrap) { u.wrapLayer = 1; pass(wrap); }
        gl.disable(gl.BLEND);
      },
    };
  }

  /* ── loop clock ──
   * Accumulates angles per frame, so a speed change never jumps. With constant whole-number
   * settings every accumulator gains whole turns per loop, so loops are seamless. */
  function createClock() {
    const x = {};
    RATES.forEach(([, k]) => { x[k] = 0; });
    return { phase: 0, spin: 0, tumble: 0, ray: new Float32Array(MAX_RAYS), rip: new Float32Array(3), x };
  }
  const wrap = (a, m) => ((a % m) + m) % m;

  /* m: motion values { spin, tumble, rayDrift, ripple }, loop in seconds */
  function step(c, m, loop, dt) {
    const f = dt / loop;
    const wrapped = c.phase + f >= 1;
    c.phase = (c.phase + f) % 1;
    if (extra && extra.step) extra.step(c, m, loop, dt, wrapped);
    c.spin = wrap(c.spin + m.spin * TAU * f, TAU);
    c.tumble = wrap(c.tumble + m.tumble * TAU * f, TAU);
    for (let j = 1; j <= MAX_RAYS; j++) {
      const sign = j % 2 ? 1 : -1; /* neighbouring filaments drift in opposite directions */
      c.ray[j - 1] = wrap(c.ray[j - 1] + m.rayDrift * sign * TAU * f, TAU);
    }
    for (let i = 0; i < 3; i++) c.rip[i] = wrap(c.rip[i] + m.ripple * (i + 1) * f, 1);
    if (!c.x) c.x = {};
    for (const [mk, ck] of RATES) c.x[ck] = wrap((c.x[ck] || 0) + (m[mk] || 0) * TAU * f, TAU);
  }

  function hexToRgb(hex, out) {
    const n = parseInt(String(hex).slice(1), 16) || 0;
    out[0] = ((n >> 16) & 255) / 255; out[1] = ((n >> 8) & 255) / 255; out[2] = (n & 255) / 255;
  }

  function createUniforms() {
    return {
      style: 'plasma',
      viewport: [1, 1], center: [0, 0], size: 1, exposure: 1, background: new Float32Array(3),
      out: [0, 0], transparent: false, wrap: 0, wrapBox: 1, px: 1, wrapLayer: 0, wrapInk: new Float32Array([1, 1, 1]), wrapTurn: 0, wrapRoll: 0,
      spin: 0, tumble: 0, swirlFlow: new Float32Array(3),
      frontGlow: new Float32Array(3), backGlow: new Float32Array(3),
      shellIntensity: 1, swirlDetail: 1, swirlOctaves: 4,
      rayDrift: new Float32Array(MAX_RAYS), rayCount: 13, rayThickness: 0.011,
      rayBrightness: 1, rayHue: 0, raySeed: 0,
      ripple: new Float32Array(3), flicker: new Float32Array(2),
      marbleBase: new Float32Array(3), marbleGlow: new Float32Array(3), marbleIntensity: 1.6,
      marbleGloss: 1, marbleRough: 0.1, glass: 0.6, marbleScale: 2.8, marbleSeed: 0, marbleDepth: 0.6, marbleLayers: 24,
      marbleSoft: 0.1, marbleWarp: 0.15,
    };
  }

  /* v: control values, m: (eased) motion values, c: clock,
     view: { w, h, cx, cy, dragX, dragY } in drawing-buffer px */
  function fill(u, v, m, c, view) {
    u.style = PROGRAMS[v.style] ? v.style : 'plasma';
    u.viewport[0] = view.w; u.viewport[1] = view.h;
    u.center[0] = (view.x0 || 0) + view.cx; u.center[1] = view.cy;
    u.size = v.size / 100;
    u.exposure = v.exposure / 100;
    hexToRgb(v.background || '#040008', u.background);
    u.origin = view.x0 || 0;
    u.dragX = view.dragX || 0; u.dragY = view.dragY || 0;
    u.spin = c.spin + (view.dragX || 0);
    u.tumble = c.tumble + (view.dragY || 0);
    const a = c.phase * TAU;
    const rf = m.swirlFlow / 100;
    u.swirlFlow[0] = rf * Math.cos(a); u.swirlFlow[1] = rf * Math.sin(a); u.swirlFlow[2] = rf * Math.sin(a);

    /* plasma */
    hexToRgb(v.frontGlow, u.frontGlow);
    hexToRgb(v.backGlow, u.backGlow);
    u.shellIntensity = v.shellIntensity / 100;
    u.swirlDetail = v.swirlDetail / 100;
    /* 186% → 4 layers (orb-studio's look); 25% → ~1.4 smooth layers, 400% → 7 fine layers */
    u.swirlOctaves = Math.min(7, Math.max(1, 1 + v.swirlDetail / 62));
    u.rayDrift.set(c.ray);
    u.rayCount = v.rayCount;
    u.rayThickness = v.rayThickness / 1000;
    u.rayBrightness = v.rayBrightness / 100;
    u.rayHue = v.rayHue * Math.PI / 180;
    u.raySeed = v.raySeed;
    u.glass = (v.glass ?? 60) / 100;
    u.ripple.set(c.rip);
    u.flicker[0] = m.flicker * Math.cos(a); u.flicker[1] = m.flicker * Math.sin(a);

    /* marble */
    hexToRgb(v.marbleBase || '#0D0620', u.marbleBase);
    hexToRgb(v.marbleGlow || '#C77DFF', u.marbleGlow);
    u.marbleIntensity = (v.marbleIntensity ?? 100) / 100;
    u.marbleRough = (v.marbleRough ?? 10) / 100;
    u.marbleGloss = (v.marbleGloss ?? 100) / 100;
    u.marbleScale = (v.marbleScale ?? 140) / 100 * 2;
    u.marbleSeed = v.marbleSeed ?? 128;
    u.marbleDepth = (v.marbleDepth ?? 60) / 100;
    u.marbleLayers = v.marbleLayers ?? 24;
    u.marbleSoft = (v.marbleSoft ?? 50) / 100 * 0.4;
    u.marbleWarp = (v.marbleWarp ?? 20) / 100 * 0.5;

    /* wrapper: the box keeps the orb's footprint (the orb's radius sits at 0.9 of it, as in
       Orbkit) and the orb shrinks by the wrapper's inset */
    const wk = WRAPS.includes(v.wrapper) ? v.wrapper : 'none';
    const R = 0.437 * u.size * view.h;
    u.px = view.px || 1;
    u.transparent = !!v.transparent;
    u.wrap = WRAPS.indexOf(wk);
    u.wrapBox = R / 0.9;
    u.size *= 1 - 2 * WRAP_INSET[wk] / 100;
    u.out[0] = wk === 'glass' ? Math.max(1, u.wrapBox - 4 * u.px) : 0;
    u.out[1] = u.transparent ? 1 : 0;
    hexToRgb(v.wrapColor || '#FFFFFF', u.wrapInk);
    const loop = v.loop || 12;
    u.wrapTurn = -c.phase * Math.max(1, Math.round(64 * loop / 48)) * TAU / 64;
    u.wrapRoll = (c.phase * Math.max(1, Math.round(loop / 7))) % 1;

    u.loopAngle = a;
    if (extra) extra.fill(u, v, m, c);
  }


  /* ── agent states (after Orbkit's runtime) ──
   * idle / thinking / speaking. Each state synthesizes two voice volumes, input (the user)
   * and output (the agent); playback speed follows the output volume; each style's state
   * preset glides in on a critically damped spring. Unlike Orbkit, the volume waves run on
   * whole cycles of the loop, so a loop recorded in any state is still seamless. */
  const STATES = ['idle', 'thinking', 'speaking'];
  const EASE = 4; /* Orbkit's PARAM_EASE */
  function spring(x, v, target, dt, omega) {
    const f = 1 + 2 * dt * omega, oo = omega * omega, hoo = dt * oo, hhoo = dt * hoo, inv = 1 / (f + hhoo);
    return [(f * x + dt * v + hhoo * target) * inv, (v + hoo * (target - x)) * inv];
  }
  const clamp01 = (n) => Math.min(1, Math.max(0, n));
  /* whole cycles per loop closest to a frequency in rad/s */
  const cyc = (w, loop) => Math.max(1, Math.round(w * loop / TAU)) * TAU;
  function stateVolumes(state, phase, loop) {
    const p = phase;
    if (state === 'speaking') return [clamp01(0.65 + Math.sin(cyc(4.8, loop) * p) * 0.22), clamp01(0.75 + Math.sin(cyc(3.6, loop) * p) * 0.22)];
    if (state === 'thinking') {
      const base = 0.38 + 0.07 * Math.sin(cyc(0.7, loop) * p);
      const wander = 0.05 * Math.sin(cyc(2.1, loop) * p) * Math.sin(cyc(0.37, loop) * p + 1.2);
      return [clamp01(base + wander), clamp01(0.48 + 0.12 * Math.sin(cyc(1.05, loop) * p + 0.6))];
    }
    return [0, 0.3];
  }
  /* Orbkit's flow speed for an output volume, relative to idle's */
  const flow = (out) => (0.1 + (1 - Math.pow(out - 1, 2)) * 0.9) / 0.559;

  function createDriver() {
    const w = {}, wv = {};
    STATES.forEach((s) => { w[s] = s === 'idle' ? 1 : 0; wv[s] = 0; });
    return { w, wv, vin: 0, vout: 0.3, rate: 1, rateV: 0, values: {}, motion: {}, ready: false };
  }
  function mixHex(a, b, t) {
    const x = parseInt(String(a).slice(1), 16) || 0, y = parseInt(String(b).slice(1), 16) || 0;
    return [16, 8, 0].map((sh) => ((x >> sh) & 255) + (((y >> sh) & 255) - ((x >> sh) & 255)) * t);
  }
  /* v: settings, m: (eased) motion values, opts: { state, snap, input, output, bands, amount }.
     Writes the effective settings into d.values / d.motion, and d.rate (playback speed). */
  function drive(d, v, m, dt, phase, opts) {
    const o = opts || {};
    const state = STATES.includes(o.state) ? o.state : 'idle';
    const snap = o.snap || !d.ready || !(dt > 0);
    d.ready = true;
    for (const s of STATES) {
      const t = s === state ? 1 : 0;
      if (snap) { d.w[s] = t; d.wv[s] = 0; } else { [d.w[s], d.wv[s]] = spring(d.w[s], d.wv[s], t, dt, EASE); }
    }
    let [ti, to] = stateVolumes(state, phase, v.loop || 12);
    if (Number.isFinite(o.input)) ti = Math.max(ti, o.input);
    if (Number.isFinite(o.output)) to = Math.max(to, o.output);
    const kv = snap ? 1 : 1 - Math.exp(-dt * 12);
    d.vin += (ti - d.vin) * kv;
    d.vout += (to - d.vout) * kv;
    const rt = o.fixedRate ? 1 : flow(d.vout);
    if (snap) { d.rate = rt; d.rateV = 0; } else { [d.rate, d.rateV] = spring(d.rate, d.rateV, rt, dt, EASE); }

    const V = Object.assign(d.values, v), M = Object.assign(d.motion, m);
    const wt = d.w.thinking, ws = d.w.speaking;
    const sp = extra && extra.statePresets[v.style];
    if (sp) for (const key in sp) {
      const p = sp[key];
      const delta = wt * (p.thinking - p.idle) + ws * (p.speaking - p.idle);
      if (!delta) continue;
      if (key in V) V[key] = Math.min(p.max, Math.max(p.min, V[key] + delta));
      if (key in M) M[key] = Math.min(p.max, Math.max(p.min, M[key] + delta));
    }
    const sc = extra && extra.stateColors[v.style];
    if (sc) for (const key in sc) {
      const p = sc[key];
      const base = V[key] || p.idle;
      const a = mixHex(p.idle, p.thinking, 1), b = mixHex(p.idle, p.speaking, 1), i0 = mixHex(p.idle, p.idle, 0), c0 = mixHex(base, base, 0);
      const rgb = c0.map((x, j) => Math.round(Math.min(255, Math.max(0, x + wt * (a[j] - i0[j]) + ws * (b[j] - i0[j])))));
      V[key] = '#' + rgb.map((x) => x.toString(16).padStart(2, '0')).join('').toUpperCase();
    }
    /* voice reaction for styles whose shader doesn't read the volumes itself */
    const k = Number.isFinite(o.amount) ? o.amount : 1;
    const ob = o.bands || {};
    const lo = clamp01((d.vout - 0.3) / 0.7);
    const bands = { all: Math.max(lo, ob.all || 0), low: Math.max(lo, ob.low || 0), mid: Math.max(d.vin, ob.mid || 0), high: Math.max(d.vin * 0.8, ob.high || 0) };
    const mods = extra && extra.voiceFor ? extra.voiceFor(v.style) : [];
    for (const [key, band, amt, kind] of mods) {
      if (!Number.isFinite(v[key])) continue;
      const b = bands[band] * k;
      V[key] = Math.max(0, kind === 'rel' ? v[key] * (1 + amt * b) : v[key] + amt * b);
    }
    V.__in = d.vin;
    V.__out = d.vout;
    return d;
  }

  return { TAU, MAX_RAYS, STATES, WRAPS, createDriver, drive, stateVolumes, createRenderer, createClock, step, createUniforms, fill, fluids: extra ? extra.fluids : null, orbkit: extra && extra.orbkit ? extra.orbkit : [] };
}

window.OrbCore = orbModule(typeof orbStyles === 'function' ? orbStyles() : null);
window.OrbCore.source = orbModule.toString();
window.OrbCore.stylesSource = typeof orbStyles === 'function' ? orbStyles.toString() : '';
window.OrbCore.fluidsSource = typeof orbFluids === 'function' ? orbFluids.toString() : '';
window.OrbCore.orbkitSource = typeof orbkitOrbs === 'function' ? orbkitOrbs.toString() : '';
