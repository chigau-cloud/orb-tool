/* Generated from Orbkit (https://github.com/zzzzshawn/orbkit) — its MIT-licensed original orbs only.
 * MIT License, Copyright (c) 2026 zzzzshawn. Permission is hereby granted, free of charge, to any person
 * obtaining a copy of this software and associated documentation files, to deal in the Software without
 * restriction, subject to including the copyright notice and this permission notice in all copies or
 * substantial portions of the Software. THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND.
 * Each entry is Orbkit's own data unchanged: fragment shader, param schema, colours, state presets.
 * The XorDev-derived orbs are not included (non-commercial terms). */
function orbkitOrbs() {
  'use strict';
  /* Orbkit (MIT, Copyright (c) 2026 zzzzshawn) — see the notice at the top of orbkit-orbs.js */
  return [
 {
  "id": "bricks",
  "slug": "shdr-12",
  "label": "Bricks",
  "tip": "Glossy toy bricks; thinking rebuilds the ball, speaking snaps it whole (Orbkit)",
  "frag": "\n#define STEPS 96\n\n// Per-fragment constants, resolved once in main().\nvec3 lgCell;  // cell sizes: (stud pitch, brick height, stud pitch)\nfloat lgGap;\n\n// Brick-lookup results (GLSL ES 1.0 has no out-struct ergonomics).\nvec3 lgBid;     // unique id of the owning brick\nfloat lgOff;    // long-axis stagger offset of its course, in studs\nfloat lgOrient; // 0: long axis runs along x, 1: along z\n\nmat2 lgRot(float a) {\n  float c = cos(a);\n  float s = sin(a);\n  return mat2(c, -s, s, c);\n}\n\n/*\n  Which 2x4 brick owns this stud cell? Layers alternate their long axis\n  and every (layer, row) course staggers by a hashed offset — brickwork\n  bonding, so vertical seams never stack.\n*/\nvoid lgBrick(vec3 cellIdx) {\n  lgOrient = mod(cellIdx.y, 2.0);\n  float lc = lgOrient < 0.5 ? cellIdx.x : cellIdx.z;\n  float sc = lgOrient < 0.5 ? cellIdx.z : cellIdx.x;\n  float srow = floor(sc / 2.0);\n  lgOff = floor(hash(vec2(cellIdx.y * 3.17, srow * 7.31)) * 4.0);\n  lgBid = vec3(floor((lc + lgOff) / 4.0), cellIdx.y, srow + lgOrient * 913.0);\n}\n\n/*\n  The world function: inside the ball, minus bricks currently blinked out\n  of the outer two courses. Interior cells answer with a single length —\n  the brick lookup only runs in the shell.\n*/\nfloat lgSolid(vec3 cc) {\n  float r = length(cc);\n  if (r >= 1.0) return 0.0;\n  if (r > 1.0 - 2.2 * lgCell.y) {\n    lgBrick(floor(cc / lgCell));\n    float blink = fract(hash(lgBid.xy * 0.173 + lgBid.z * 0.089) + uP_rebuild * 0.03);\n    if (blink < lgGap) return 0.0; // this brick is off the build right now\n  }\n  return 1.0;\n}\n\nvoid main() {\n  // Volume coupling: agent output stokes the sheen and the gain; user\n  // input brightens the key light.\n  float glossNow = uP_gloss * (0.7 + 0.9 * uOutput);\n  float gainNow = uP_gain * (0.92 + 0.25 * uOutput);\n  float lightNow = uP_light * (1.0 + 0.3 * uInput);\n\n  float pitch = 2.0 / clamp(uP_studs, 8.0, 48.0);\n  lgCell = vec3(pitch, pitch * 1.2, pitch); // real brick proportion\n  lgGap = clamp(uP_gap, 0.0, 0.9);\n\n  float bound = 1.0 + length(lgCell) * 0.5 + 0.001;\n\n  vec2 uv = orbUV() / uP_radius;\n  vec3 ro = vec3(uv * bound, 2.6);\n  vec3 rd = vec3(0.0, 0.0, -1.0);\n\n  // rotate the RAY into object space (inverse tumble) — the lattice stays\n  // axis-aligned and the studs stay up while the ball turns. Light and\n  // view rotate along, keeping the sun fixed relative to the viewer.\n  mat2 tiltM = lgRot(uP_tilt); // positive tilt looks DOWN at the studs\n  mat2 spinM = lgRot(-uP_spin); // integrated clock\n  ro.yz = tiltM * ro.yz;\n  ro.xz = spinM * ro.xz;\n  rd.yz = tiltM * rd.yz;\n  rd.xz = spinM * rd.xz;\n  vec3 Lo = normalize(vec3(-0.5, 0.7, 0.55));\n  Lo.yz = tiltM * Lo.yz;\n  Lo.xz = spinM * Lo.xz;\n  vec3 Vo = vec3(0.0, 0.0, 1.0);\n  Vo.yz = tiltM * Vo.yz;\n  Vo.xz = spinM * Vo.xz;\n\n  // DDA needs nonzero direction components — nudge, keep the sign\n  vec3 sgn = vec3(\n    rd.x >= 0.0 ? 1.0 : -1.0,\n    rd.y >= 0.0 ? 1.0 : -1.0,\n    rd.z >= 0.0 ? 1.0 : -1.0\n  );\n  rd = normalize(sgn * max(abs(rd), vec3(1.0e-4)));\n\n  // analytic bounding sphere: empty pixels exit here\n  float b = dot(rd, ro);\n  float c = dot(ro, ro) - bound * bound;\n  float disc = b * b - c;\n  if (disc < 0.0) {\n    gl_FragColor = vec4(0.0);\n    return;\n  }\n  float sq = sqrt(disc);\n  vec3 p0 = ro + rd * (-b - sq + pitch * 0.001);\n  float tSpan = 2.0 * sq;\n\n  // Amanatides & Woo, anisotropic cells: per-axis sizes throughout\n  vec3 vp = floor(p0 / lgCell);\n  vec3 tDelta = lgCell / abs(rd);\n  vec3 tMax = ((vp + step(vec3(0.0), rd)) * lgCell - p0) / rd;\n\n  float hitF = 0.0;\n  vec3 mask = vec3(0.0, 0.0, 1.0); // first-voxel fallback: face the viewer\n  float tCur = 0.0;\n\n  for (int i = 0; i < STEPS; i++) {\n    if (lgSolid((vp + 0.5) * lgCell) > 0.5) {\n      hitF = 1.0;\n      break;\n    }\n    if (tMax.x < tMax.y && tMax.x < tMax.z) {\n      tCur = tMax.x;\n      tMax.x += tDelta.x;\n      vp.x += sgn.x;\n      mask = vec3(1.0, 0.0, 0.0);\n    } else if (tMax.y < tMax.z) {\n      tCur = tMax.y;\n      tMax.y += tDelta.y;\n      vp.y += sgn.y;\n      mask = vec3(0.0, 1.0, 0.0);\n    } else {\n      tCur = tMax.z;\n      tMax.z += tDelta.z;\n      vp.z += sgn.z;\n      mask = vec3(0.0, 0.0, 1.0);\n    }\n    if (tCur > tSpan) break; // left the bound: miss\n  }\n\n  if (hitF < 0.5) {\n    gl_FragColor = vec4(0.0);\n    return;\n  }\n\n  // the hit cell, its brick, and the struck face\n  vec3 cc = (vp + 0.5) * lgCell;\n  float r = length(cc);\n  vec3 dir = cc / max(r, 1.0e-4);\n  lgBrick(vp);\n  vec3 n = -mask * sgn;\n  vec3 hp = p0 + rd * tCur;\n\n  /*\n    Brick colour: a per-brick hash picks one of the five plastic colours.\n    The patch parameter slides the pick toward a smooth field over the\n    sphere, so 0 is per-brick confetti and 1 is big moulded colour\n    regions; the field is range-stretched so all five colours appear.\n  */\n  float cph = hash(lgBid.xy * 1.37 + lgBid.z * 0.91);\n  float rn = noise(dir.xy * 2.6 + 7.0) * 0.5 + noise(dir.yz * 2.6 + 13.0) * 0.5;\n  rn = clamp(0.5 + (rn - 0.5) * 2.2, 0.0, 0.999);\n  float idx = floor(clamp(mix(cph, rn, clamp(uP_patch, 0.0, 1.0)), 0.0, 0.999) * 5.0);\n  vec3 albedo = idx < 0.5 ? uC_brickA\n    : (idx < 1.5 ? uC_brickB\n    : (idx < 2.5 ? uC_brickC\n    : (idx < 3.5 ? uC_brickD : uC_brickE)));\n  albedo *= 0.93 + 0.14 * hash(lgBid.xy * 0.53 + lgBid.z * 1.7); // mold variance\n\n  /*\n    Seams: distance to the nearest BRICK boundary along each lattice axis,\n    from the continuous within-brick coordinates. Only the two axes\n    tangent to the struck face draw — stud grid lines never do.\n  */\n  vec3 sp = hp / lgCell;\n  float lcC = lgOrient < 0.5 ? sp.x : sp.z;\n  float scC = lgOrient < 0.5 ? sp.z : sp.x;\n  float u4 = fract((lcC + lgOff) / 4.0);\n  float v2 = fract(scC / 2.0);\n  float wY = fract(sp.y);\n  float dL = min(u4, 1.0 - u4) * 4.0 * pitch;\n  float dS = min(v2, 1.0 - v2) * 2.0 * pitch;\n  float dY = min(wY, 1.0 - wY) * lgCell.y;\n  float seamD;\n  if (mask.y > 0.5) seamD = min(dL, dS);\n  else if (mask.x > 0.5) seamD = min(dY, lgOrient < 0.5 ? dS : dL);\n  else seamD = min(dY, lgOrient < 0.5 ? dL : dS);\n  float seam = (1.0 - smoothstep(0.0, 0.07 * pitch, seamD)) * clamp(uP_seam, 0.0, 1.0);\n\n  /*\n    Studs, embossed the way the real brick photographs: the normal tilts\n    hard around the stud shoulder so the light wraps it like a cylinder\n    edge, the cap lifts, a contact shadow falls on the side facing away\n    from the light, and a faint ring engraved into the cap stands in for\n    the moulded logo.\n  */\n  vec3 nEff = n;\n  float studF = 0.0;\n  float shadowF = 0.0;\n  float engrave = 0.0;\n  float studAmt = clamp(uP_stud, 0.0, 1.0);\n  if (mask.y > 0.5 && n.y > 0.5) {\n    vec2 cuv = fract(hp.xz / pitch) - 0.5;\n    float sd = length(cuv);\n    float rim = smoothstep(0.14, 0.29, sd) * (1.0 - smoothstep(0.29, 0.335, sd));\n    vec3 tiltN = normalize(vec3(cuv.x, 0.42, cuv.y));\n    nEff = normalize(mix(n, tiltN, rim * studAmt));\n    studF = 1.0 - smoothstep(0.285, 0.33, sd);\n    vec2 lxz = normalize(Lo.xz + vec2(1.0e-5));\n    float away = clamp(dot(normalize(cuv + vec2(1.0e-5)), -lxz), 0.0, 1.0);\n    shadowF = smoothstep(0.47, 0.335, sd) * (1.0 - studF) * (0.35 + 0.65 * away);\n    engrave = smoothstep(0.11, 0.135, sd) * (1.0 - smoothstep(0.155, 0.18, sd)) * studF;\n  }\n\n  // plastic shading: lambert + wrap for roundness + white Blinn sheen,\n  // dimmed toward the interior so revealed under-bricks read as inside\n  float lam = clamp(dot(nEff, Lo), 0.0, 1.0);\n  float wrap = clamp(dot(dir, Lo) * 0.5 + 0.5, 0.0, 1.0);\n  float depthDim = mix(1.0, 0.55, clamp((1.0 - r) / (3.0 * lgCell.y), 0.0, 1.0));\n  float shade = (0.34 + 0.42 * wrap * wrap + 0.8 * lam * lightNow) * depthDim;\n\n  vec3 col = albedo * shade * (1.0 + 0.1 * studF);\n  col *= 1.0 - shadowF * 0.38 * studAmt; // stud contact shadow\n  col *= 1.0 - engrave * 0.14 * studAmt; // moulded logo ring\n\n  // chamfered edge: a thin bright bevel line just inside the dark joint,\n  // catching the light the way the real brick's edges do\n  float bevel = smoothstep(0.05 * pitch, 0.085 * pitch, seamD)\n    * (1.0 - smoothstep(0.085 * pitch, 0.16 * pitch, seamD));\n  col += albedo * bevel * (0.18 + 0.5 * lam) * clamp(uP_seam, 0.0, 1.0);\n  col *= 1.0 - seam * 0.8; // dark joints\n\n  // two-lobe plastic sheen: a sharp hotspot over a broad soft gloss\n  float ndh = clamp(dot(nEff, normalize(Lo + Vo)), 0.0, 1.0);\n  float spec = pow(ndh, 48.0) + 0.22 * pow(ndh, 8.0);\n  col += vec3(1.0) * spec * glossNow * (1.0 - seam) * depthDim;\n\n  col *= gainNow;\n  col = pow(max(col, 0.0), vec3(uP_contrast));\n\n  // Surface-lit orb bounded by the hit test: alpha IS coverage, and a hit\n  // is fully opaque — premultiplied output, trivially (see shdr-28).\n  gl_FragColor = vec4(col, 1.0);\n}\n",
  "params": [
   {
    "key": "spin",
    "label": "Spin",
    "min": 0,
    "max": 5,
    "step": 0.03,
    "default": 0.25,
    "integrate": true
   },
   {
    "key": "tilt",
    "label": "Tilt",
    "min": 0,
    "max": 4,
    "step": 0.02,
    "default": 0.55
   },
   {
    "key": "rebuild",
    "label": "Rebuild rate",
    "min": 0,
    "max": 20,
    "step": 0.1,
    "default": 0.4,
    "integrate": true
   },
   {
    "key": "gap",
    "label": "Missing bricks",
    "min": 0,
    "max": 0.8,
    "step": 0.01,
    "default": 0.07
   },
   {
    "key": "studs",
    "label": "Studs",
    "min": 8,
    "max": 48,
    "step": 1,
    "default": 18
   },
   {
    "key": "radius",
    "label": "Radius",
    "min": 0.15,
    "max": 3,
    "step": 0.015,
    "default": 0.95
   },
   {
    "key": "patch",
    "label": "Colour patches",
    "min": 0,
    "max": 1,
    "step": 0.01,
    "default": 0.35
   },
   {
    "key": "stud",
    "label": "Stud relief",
    "min": 0,
    "max": 1,
    "step": 0.01,
    "default": 0.85
   },
   {
    "key": "seam",
    "label": "Seams",
    "min": 0,
    "max": 1,
    "step": 0.01,
    "default": 0.6
   },
   {
    "key": "gloss",
    "label": "Gloss",
    "min": 0,
    "max": 3,
    "step": 0.02,
    "default": 1
   },
   {
    "key": "light",
    "label": "Key light",
    "min": 0,
    "max": 3,
    "step": 0.015,
    "default": 1
   },
   {
    "key": "gain",
    "label": "Gain",
    "min": 0.05,
    "max": 5,
    "step": 0.05,
    "default": 1
   },
   {
    "key": "contrast",
    "label": "Contrast",
    "min": 0.15,
    "max": 10,
    "step": 0.05,
    "default": 1
   }
  ],
  "colors": [
   {
    "key": "brickA",
    "label": "Red",
    "default": "#c4281c"
   },
   {
    "key": "brickB",
    "label": "Yellow",
    "default": "#f2cd37"
   },
   {
    "key": "brickC",
    "label": "Blue",
    "default": "#1e5aa8"
   },
   {
    "key": "brickD",
    "label": "Green",
    "default": "#00852b"
   },
   {
    "key": "brickE",
    "label": "White",
    "default": "#f4f4f4"
   }
  ],
  "statePresets": {
   "idle": {
    "spin": 0.25,
    "rebuild": 0.4,
    "gap": 0.07,
    "gloss": 1,
    "gain": 1,
    "light": 1
   },
   "thinking": {
    "spin": 0.03,
    "tilt": 0.9,
    "rebuild": 9,
    "gap": 0.55,
    "stud": 1,
    "seam": 0.95,
    "gloss": 0.55,
    "gain": 1.05,
    "light": 1.15,
    "contrast": 1.05
   },
   "speaking": {
    "spin": 1.6,
    "tilt": 0.42,
    "rebuild": 0.5,
    "gap": 0,
    "stud": 0.6,
    "seam": 0.3,
    "gloss": 2.4,
    "gain": 1.25,
    "light": 1.35,
    "contrast": 0.95
   }
  },
  "stateColors": {
   "speaking": {
    "brickA": "#ff3b6b",
    "brickB": "#ffc93c",
    "brickC": "#21d4fd",
    "brickD": "#7af5a0",
    "brickE": "#ffffff"
   }
  }
 },
 {
  "id": "dither",
  "slug": "shdr-14",
  "label": "Dither",
  "tip": "Lit plasma dome quantized to chunky two-tone pixels (Orbkit)",
  "frag": "\n// 2x2 Bayer base: floor/fract only. (0,0)=0, (1,0)=.5, (0,1)=.75, (1,1)=.25\n// — the 0,2,3,1 ordering over 4.\nfloat bayer2(vec2 a) {\n  a = floor(a);\n  return fract(a.x / 2.0 + a.y * a.y * 0.75);\n}\n\n// 8x8 by recursion: M8 = M2(a/4)/16 + M2(a/2)/4 + M2(a). No arrays, no\n// bitwise — neither exists in GLSL ES 1.0.\nfloat bayer8(vec2 a) {\n  return bayer2(a * 0.25) * 0.0625 + bayer2(a * 0.5) * 0.25 + bayer2(a);\n}\n\nvoid main() {\n  // Volume coupling: user input deepens the waves, agent output brightens\n  // the whole tone ladder — the dot field visibly blooms while it speaks.\n  float plasmaAmt = uP_plasma * (1.0 + 0.4 * uInput);\n  float gainNow = uP_gain * (0.85 + 0.5 * uOutput);\n\n  /*\n    Chunky pixel grid, RESOLUTION-RELATIVE: uP_cells is how many cells span\n    the canvas, so a 190px gallery card and a 420px playground orb show the\n    same composition — the same wave resolved by the same number of dots.\n    Sized in device pixels instead, small canvases collapse to a few dozen\n    blotches. All content below samples at the cell centre so every dot is\n    one flat square.\n  */\n  float cellPx = max(min(uRes.x, uRes.y) / max(uP_cells, 8.0), 1.0);\n  vec2 pix = floor(gl_FragCoord.xy / cellPx);\n  vec2 cellCentre = (pix + 0.5) * cellPx;\n\n  vec2 suv = (2.0 * cellCentre - uRes) / min(uRes.x, uRes.y);\n  vec2 uv = suv / uP_radius;\n  float r2 = dot(uv, uv);\n\n  // blocky silhouette — cut on the cell grid, deliberately not smoothed\n  float mask = 1.0 - step(1.0, r2);\n\n  float z = sqrt(max(1.0 - r2, 0.0));\n  vec3 n = vec3(uv, z);\n\n  /*\n    The plasma is evaluated in a ROTATING frame: the dome point spins about\n    Y on its own integrated clock, so the wavefronts roll around the ball\n    instead of sliding across a flat disc. The light stays screen-fixed —\n    the form shading holds still while the pattern travels over it.\n  */\n  float rot = uP_spin; // integrated clock\n  float cr = cos(rot);\n  float sr = sin(rot);\n  vec3 sp = vec3(n.x * cr - n.z * sr, n.y, n.x * sr + n.z * cr);\n\n  float t = uP_speed; // integrated clock\n\n  // the classic demoscene plasma: three interfering sine waves, each on its\n  // own direction and rate\n  float f = uP_scale;\n  float v = sin(sp.x * f * 3.1 + t)\n    + sin((sp.y * 0.85 + sp.z * 0.4) * f * 3.6 - t * 1.3)\n    + sin((sp.x + sp.y + sp.z) * f * 2.2 + t * 0.7);\n\n  // a ripple source orbiting the dome — expanding rings pushed through the\n  // interference; the clock enters only as additive phase\n  vec2 src = 0.55 * vec2(cos(t * 0.5), sin(t * 0.5));\n  v += sin(length(uv - src) * f * 5.0 - t * 2.2);\n  v *= 0.25; // four unit waves back to -1..1\n\n  float lambert = clamp(dot(n, normalize(vec3(-0.45, 0.55, 0.7))), 0.0, 1.0);\n  float fres = pow(1.0 - z, 2.0);\n\n  // waves modulated by the dome shading, so the ball stays a ball under\n  // the rolling pattern; everything collapses into one luminance\n  float lum = (0.5 + 0.5 * v * plasmaAmt) * (0.3 + uP_light * lambert)\n    + uP_rim * fres;\n  lum = pow(clamp(lum * gainNow, 0.0, 1.0), uP_contrast);\n\n  // ordered dither onto the tone ladder — levels 2 is the classic 1-bit\n  // look, higher values keep the grain but add mid-tones\n  float steps = max(uP_levels - 1.0, 1.0);\n  float q = clamp(floor(lum * steps + bayer8(pix)) / steps, 0.0, 1.0);\n\n  vec3 col = mix(uC_ink, uC_paper, q);\n\n  // Surface-lit orb bounded by a mask: alpha IS coverage, so premultiply —\n  // the opposite convention from the emissive orbs (see shdr-31).\n  float a = mask;\n  gl_FragColor = vec4(col * a, a);\n}\n",
  "params": [
   {
    "key": "speed",
    "label": "Wave speed",
    "min": 0.015,
    "max": 10,
    "step": 0.05,
    "default": 0.5,
    "integrate": true
   },
   {
    "key": "spin",
    "label": "Roll",
    "min": 0,
    "max": 5,
    "step": 0.03,
    "default": 0.15,
    "integrate": true
   },
   {
    "key": "radius",
    "label": "Radius",
    "min": 0.15,
    "max": 3,
    "step": 0.015,
    "default": 0.9
   },
   {
    "key": "cells",
    "label": "Grid cells",
    "min": 32,
    "max": 320,
    "step": 2,
    "default": 140
   },
   {
    "key": "levels",
    "label": "Tone steps",
    "min": 2,
    "max": 8,
    "step": 1,
    "default": 3
   },
   {
    "key": "scale",
    "label": "Wave scale",
    "min": 0.3,
    "max": 12,
    "step": 0.1,
    "default": 1.5
   },
   {
    "key": "plasma",
    "label": "Wave amount",
    "min": 0,
    "max": 3,
    "step": 0.015,
    "default": 0.9
   },
   {
    "key": "light",
    "label": "Key light",
    "min": 0,
    "max": 3,
    "step": 0.015,
    "default": 0.9
   },
   {
    "key": "rim",
    "label": "Rim light",
    "min": 0,
    "max": 3,
    "step": 0.015,
    "default": 0.35
   },
   {
    "key": "gain",
    "label": "Brightness",
    "min": 0.05,
    "max": 5,
    "step": 0.05,
    "default": 1
   },
   {
    "key": "contrast",
    "label": "Contrast",
    "min": 0.15,
    "max": 10,
    "step": 0.05,
    "default": 1.1
   }
  ],
  "colors": [
   {
    "key": "ink",
    "label": "Ink",
    "default": "#101426"
   },
   {
    "key": "paper",
    "label": "Paper",
    "default": "#cfe6ff"
   }
  ],
  "statePresets": {
   "idle": {
    "speed": 0.5,
    "spin": 0.15,
    "plasma": 0.9,
    "gain": 1,
    "contrast": 1.1
   },
   "thinking": {
    "speed": 1.6,
    "spin": 0.05,
    "plasma": 1.15,
    "gain": 0.95,
    "contrast": 1.15
   },
   "speaking": {
    "speed": 1.3,
    "spin": 0.8,
    "plasma": 1,
    "gain": 1.3,
    "contrast": 1.05
   }
  },
  "stateColors": {
   "idle": {
    "ink": "#101426",
    "paper": "#cfe6ff"
   },
   "thinking": {
    "ink": "#140f38",
    "paper": "#a9b9ff"
   },
   "speaking": {
    "ink": "#2a1410",
    "paper": "#ffd9a4"
   }
  }
 },
 {
  "id": "caustics",
  "slug": "shdr-16",
  "label": "Caustics",
  "tip": "Sunlight-through-water caustic net crawling over the ball (Orbkit)",
  "frag": "\n// Volume- and surge-reactive values, resolved once per fragment in main().\nfloat causticWarp;\n\n/*\n  The water. The plane is folded on its own sines three times, each octave\n  at a literal frequency and on its own share of the clock, so the ripples\n  refract the net rather than scroll it. Amplitude is the one control.\n*/\nvec2 fold(vec2 p, float t) {\n  p += causticWarp        * sin(p.yx * 1.31 + vec2( t * 0.90, -t * 0.70));\n  p += causticWarp * 0.60 * sin(p.yx * 2.17 + vec2(-t * 1.30,  t * 1.10));\n  p += causticWarp * 0.35 * sin(p.yx * 3.73 + vec2( t * 1.90,  t * 1.60));\n  return p;\n}\n\n/*\n  The light. Two crossed families of crest lines, sharpened by the edge\n  exponent — the base is 1 - abs(sin), always in [0, 1], so pow is defined —\n  with their product added back so the crossings, where wavefronts focus,\n  burn hotter than the lines between them.\n*/\nfloat net(vec2 p, float t) {\n  vec2 q = fold(p, t);\n  vec2 s = 1.0 - abs(sin(q));\n  vec2 l = pow(s, vec2(uP_edge));\n  // Normalised to [0, 1]: the sum peaks at four on a crossing, and left\n  // unbounded it drove the tone knee into clipping all three channels,\n  // which turns any sun colour white. Bounded, the sun colour survives\n  // the knee at the foci and gain is a real brightness rather than a\n  // race to white.\n  return (l.x + l.y + 2.0 * l.x * l.y) * 0.25;\n}\n\n/*\n  Triplanar: the plane field read on the three axis planes of the surface\n  direction and blended by the fourth power of each component, so each\n  plane only shows where it faces squarely. No pole and no seam — the ball\n  can turn forever.\n*/\nfloat netOn(vec3 sp, float t) {\n  vec3 w = sp * sp;\n  w *= w;\n  w /= (w.x + w.y + w.z);\n  float k = uP_scale;\n  return w.x * net(sp.yz * k, t) + w.y * net(sp.zx * k, t) + w.z * net(sp.xy * k, t);\n}\n\nvoid main() {\n  vec2 uv = orbUV();\n  float rd = length(uv);\n  float R = uP_radius;\n  float mask = smoothstep(0.012, -0.012, rd - R);\n  if (mask <= 0.0) {\n    gl_FragColor = vec4(0.0);\n    return;\n  }\n\n  vec2 pl = uv / R;\n  float z = sqrt(max(1.0 - dot(pl, pl), 0.0));\n  vec3 n = vec3(pl, z);\n\n  // the ball turns about Y on its own integrated clock\n  float cr = cos(uP_spin);\n  float sr = sin(uP_spin);\n  vec3 sp = vec3(n.x * cr - n.z * sr, n.y, n.x * sr + n.z * cr);\n\n  float t = uP_flow; // integrated clock: the water\n\n  /*\n    The surge: a round trip on an integrated clock through cos, so it eases\n    through both ends and never wraps. It lifts the gain and deepens the\n    ripple together — brighter as the water heaves — and uP_swell is how\n    much of that a state takes.\n\n    Volume coupling in the family language: the agent's voice brightens the\n    light, the user's deepens the water.\n  */\n  float surge = 0.5 - 0.5 * cos(uP_swellRate);\n  float gainNow = uP_gain * mix(1.0, 0.55 + 0.9 * surge, uP_swell) * (0.8 + 0.5 * uOutput);\n  causticWarp = uP_warp * mix(1.0, 0.8 + 0.4 * surge, uP_swell) * (1.0 + 0.35 * uInput);\n\n  /*\n    Three moments of the fold, one per channel. The LIGHT is the net's\n    luminance under the sun colour, so gold is gold at the foci; the\n    per-channel disagreement is split off as a zero-mean residual and added\n    back scaled by uP_split, so the rainbow is a fringe that rides on the\n    edges where they move and vanishes where they hold — never a tint on\n    the whole net. Read once with the offset baked in and once without\n    would cost the same three evaluations, so the offset is constant and\n    the split is a plain amplitude on the residual: safe to stage.\n  */\n  float ds = 0.09;\n  vec3 c = vec3(netOn(sp, t + ds), netOn(sp, t), netOn(sp, t - ds));\n  float cLum = dot(c, vec3(1.0 / 3.0));\n  vec3 fringe = (c - cLum) * uP_split;\n\n  float lambert = clamp(dot(n, normalize(vec3(-0.45, 0.55, 0.7))), 0.0, 1.0);\n  float fres = pow(1.0 - z, 2.5);\n\n  // the floor of the pool, then the light thrown on it — dimmer round the\n  // limb, where the floor tilts away from the sun\n  vec3 col = uC_deep * (0.35 + 0.65 * uP_light * lambert);\n  col += (uC_sun * cLum + fringe) * gainNow * (0.55 + 0.45 * lambert);\n  col += uC_sheen * uP_rim * fres;\n\n  col = pow(max(col, vec3(0.0)), vec3(uP_contrast));\n  col = tanh3(col);\n\n  // Surface orb bounded by a mask: alpha IS coverage, so premultiply — the\n  // opposite convention from the emissive orbs (see shdr-31).\n  float a = mask;\n  gl_FragColor = vec4(max(col, vec3(0.0)) * a, a);\n}\n",
  "params": [
   {
    "key": "flow",
    "label": "Water flow",
    "min": 0.015,
    "max": 10,
    "step": 0.05,
    "default": 0.9,
    "integrate": true
   },
   {
    "key": "spin",
    "label": "Turn",
    "min": 0,
    "max": 5,
    "step": 0.03,
    "default": 0.08,
    "integrate": true
   },
   {
    "key": "swellRate",
    "label": "Surge rate",
    "min": 0,
    "max": 8,
    "step": 0.05,
    "default": 0.6,
    "integrate": true
   },
   {
    "key": "radius",
    "label": "Radius",
    "min": 0.15,
    "max": 3,
    "step": 0.015,
    "default": 0.9
   },
   {
    "key": "scale",
    "label": "Net scale",
    "min": 3,
    "max": 30,
    "step": 0.1,
    "default": 9
   },
   {
    "key": "warp",
    "label": "Ripple depth",
    "min": 0,
    "max": 3,
    "step": 0.02,
    "default": 0.8
   },
   {
    "key": "edge",
    "label": "Line sharpness",
    "min": 0.5,
    "max": 10,
    "step": 0.05,
    "default": 2.2
   },
   {
    "key": "split",
    "label": "Colour fringe",
    "min": 0,
    "max": 3,
    "step": 0.02,
    "default": 0.6
   },
   {
    "key": "swell",
    "label": "Surge depth",
    "min": 0,
    "max": 1,
    "step": 0.01,
    "default": 0.15
   },
   {
    "key": "gain",
    "label": "Sun power",
    "min": 0.05,
    "max": 6,
    "step": 0.05,
    "default": 1.6
   },
   {
    "key": "contrast",
    "label": "Tone knee",
    "min": 0.15,
    "max": 6,
    "step": 0.05,
    "default": 1.1
   },
   {
    "key": "light",
    "label": "Floor light",
    "min": 0,
    "max": 3,
    "step": 0.015,
    "default": 0.9
   },
   {
    "key": "rim",
    "label": "Rim sheen",
    "min": 0,
    "max": 3,
    "step": 0.015,
    "default": 0.6
   }
  ],
  "colors": [
   {
    "key": "deep",
    "label": "Water",
    "default": "#0b2f6e"
   },
   {
    "key": "sun",
    "label": "Caustic light",
    "default": "#7ff6ff"
   },
   {
    "key": "sheen",
    "label": "Sheen",
    "default": "#bfe8ff"
   }
  ],
  "statePresets": {
   "idle": {
    "flow": 0.92,
    "spin": 0.09,
    "swellRate": 0.6,
    "warp": 0.8,
    "edge": 3,
    "split": 0.6,
    "swell": 0.15,
    "gain": 6,
    "contrast": 1.3,
    "light": 0.9,
    "rim": 0.6
   },
   "thinking": {
    "flow": 3.22,
    "spin": 0.03,
    "swellRate": 2.4,
    "warp": 1.52,
    "edge": 2.8,
    "split": 0.36,
    "swell": 0.26,
    "gain": 3.35,
    "contrast": 1.15,
    "light": 0.525,
    "rim": 0.21
   },
   "speaking": {
    "flow": 1.8,
    "spin": 0.7,
    "swellRate": 5.4,
    "warp": 1.7,
    "edge": 1.7,
    "split": 1.1,
    "swell": 1,
    "gain": 3.6,
    "contrast": 0.85,
    "light": 0.96,
    "rim": 0.18
   }
  },
  "stateColors": {
   "idle": {
    "deep": "#6f0b0b",
    "sun": "#7ff6ff",
    "sheen": "#bfe8ff"
   },
   "thinking": {
    "deep": "#3a0808",
    "sun": "#ffffff",
    "sheen": "#ffffff"
   },
   "speaking": {
    "deep": "#8d2525",
    "sun": "#ffb914",
    "sheen": "#ffb3c6"
   }
  }
 },
 {
  "id": "storm",
  "slug": "shdr-17",
  "label": "Storm",
  "tip": "Grainy many-coloured jovian storm with lightning (Orbkit)",
  "frag": "\nconst float PI = 3.14159265359;\n\n// Animated white noise, one tap per grain cell per grain frame. The seed\n// decorrelates the two taps so field grain and film grain never line up.\nfloat grainNoise(vec2 gpix, float frame, float seed) {\n  return hash(gpix + vec2(frame * 13.71 + seed, frame * 7.37 - seed));\n}\n\nvoid main() {\n  // Volume coupling: user input churns the warp harder, agent output\n  // brightens the field — the lightning gate opens separately below.\n  float warpNow = uP_warp * (1.0 + 0.55 * uInput);\n  float gainNow = uP_gain * (0.85 + 0.45 * uOutput);\n\n  vec2 uv = orbUV();\n  float rd = length(uv);\n  float R = uP_radius;\n  float mask = smoothstep(0.012, -0.012, rd - R);\n\n  // The storm below costs five fbm evaluations per fragment — skip all of it\n  // outside the silhouette instead of computing weather for transparent sky.\n  if (mask <= 0.0) {\n    gl_FragColor = vec4(0.0);\n    return;\n  }\n\n  vec2 pl = uv / R;\n  float r2 = dot(pl, pl);\n  float z = sqrt(max(1.0 - r2, 0.0));\n  vec3 n = vec3(pl, z);\n\n  // roll the dome about Y on its own integrated clock\n  float cr = cos(uP_spin);\n  float sr = sin(uP_spin);\n  vec3 sp = vec3(n.x * cr - n.z * sr, n.y, n.x * sr + n.z * cr);\n\n  float t = uP_speed; // integrated clock\n\n  // stereographic wrap: the weather travels around the ball and compresses\n  // toward the limb instead of sliding across a flat disc\n  vec2 st = sp.xy / (1.3 + sp.z) * uP_scale;\n\n  /*\n    Jovian band flow: a uniform stream plus a BOUNDED traveling wave of\n    shear, so latitude rings appear to slip past each other. The obvious\n    construction — t * sin(latitude) — accumulates the differential forever\n    and rakes the field into hairline streaks within seconds of the random\n    mount phase; the wave form keeps the shear amplitude fixed while its\n    phase travels. sp.y is untouched by the Y-roll, so the bands hold\n    horizontal while the dome turns underneath them.\n  */\n  st.x -= t * 0.3;\n  st.x += uP_shear * sin(sp.y * uP_bands - t * 0.45);\n\n  // two-level domain warp, the storm-cloud construction: q says where to\n  // look, w says where q said to look, the field reads there\n  vec2 q = vec2(\n    fbm(st + vec2(0.0, t * 0.35)),\n    fbm(st + vec2(5.2, 1.3) - vec2(t * 0.28, 0.0))\n  );\n  vec2 w = vec2(\n    fbm(st + warpNow * q + vec2(1.7, 9.2) + vec2(t * 0.12, 0.0)),\n    fbm(st + warpNow * q + vec2(8.3, 2.8) - vec2(0.0, t * 0.1))\n  );\n  float f = fbm(st + uP_churn * w);\n\n  /*\n    Grain tap 1: speckle folded into the FIELD itself, before the gradient,\n    so the colour stops below dither into grain instead of smooth bands.\n    Refreshed on the ambient clock — the flicker rate stays constant across\n    states on purpose (see the header note).\n  */\n  vec2 gpix = floor(gl_FragCoord.xy / max(uP_grainSize, 1.0));\n  float frame = floor(uTime * 48.0);\n  float g1 = grainNoise(gpix, frame, 3.1);\n  f += (g1 - 0.5) * uP_grain;\n\n  f = pow(clamp(f * gainNow, 0.0, 1.0), uP_contrast);\n\n  // four-stop palette climbing the storm field\n  vec3 col = mix(uC_deep, uC_low, smoothstep(0.05, 0.35, f));\n  col = mix(col, uC_mid, smoothstep(0.35, 0.62, f));\n  col = mix(col, uC_hot, smoothstep(0.62, 0.88, f));\n\n  // iridescent shimmer: a cosine rainbow keyed to the field AND to the warp\n  // vector — q varies at storm-cell scale, so the rainbow lands as coherent\n  // coloured weather cells instead of hue noise that optically averages to\n  // grey — multiplied in so it bends hues without erasing the palette\n  vec3 shimmer = 0.5 + 0.5 * cos(2.0 * PI * (f * 0.9 + q.x * 1.1 + t * 0.06 + vec3(0.0, 0.33, 0.67)));\n  col = mix(col, col * (0.35 + 1.9 * shimmer), uP_rainbow);\n\n  /*\n    Lightning: one hashed gate per flash interval with an exponential decay,\n    so most intervals stay dark and some strike. Agent output opens the gate\n    — an idle orb flickers occasionally, a speaking one strobes. The strike\n    lands hardest on the high-pressure cells of the field.\n  */\n  float ft = t * uP_flashRate;\n  float gate = step(1.0 - (0.1 + 0.5 * uOutput), hash(vec2(floor(ft), 7.7)));\n  float flashEnv = gate * exp(-fract(ft) * 6.0);\n  // squared so the strike stays inside the storm cells — a linear weight\n  // tints the whole ball and reads as the canvas strobing, not as weather\n  float high = smoothstep(0.55, 0.95, f);\n  col += uC_flash * (flashEnv * uP_flash) * (0.06 + 0.94 * high * high);\n\n  // dome shading keeps the ball a ball under the weather\n  float lambert = clamp(dot(n, normalize(vec3(-0.45, 0.55, 0.7))), 0.0, 1.0);\n  col *= 0.35 + uP_light * lambert;\n  float fres = pow(1.0 - z, 2.5);\n  col += uC_flash * uP_rim * fres * (0.4 + 0.35 * flashEnv);\n\n  // grain tap 2: plain film grain over the final colour\n  float g2 = grainNoise(gpix, frame, 27.9);\n  col *= 1.0 + (g2 - 0.5) * uP_filmGrain;\n\n  // Surface orb bounded by a mask: alpha IS coverage, so premultiply — the\n  // opposite convention from the emissive orbs (see shdr-31).\n  float a = mask;\n  gl_FragColor = vec4(max(col, vec3(0.0)) * a, a);\n}\n",
  "params": [
   {
    "key": "speed",
    "label": "Storm speed",
    "min": 0.015,
    "max": 10,
    "step": 0.05,
    "default": 0.9,
    "integrate": true
   },
   {
    "key": "spin",
    "label": "Roll",
    "min": 0,
    "max": 5,
    "step": 0.03,
    "default": 0.12,
    "integrate": true
   },
   {
    "key": "radius",
    "label": "Radius",
    "min": 0.15,
    "max": 3,
    "step": 0.015,
    "default": 0.9
   },
   {
    "key": "scale",
    "label": "Weather scale",
    "min": 0.3,
    "max": 12,
    "step": 0.1,
    "default": 2.4
   },
   {
    "key": "bands",
    "label": "Band count",
    "min": 0,
    "max": 20,
    "step": 0.1,
    "default": 6
   },
   {
    "key": "shear",
    "label": "Band shear",
    "min": 0,
    "max": 5,
    "step": 0.03,
    "default": 1.1
   },
   {
    "key": "warp",
    "label": "Warp",
    "min": 0,
    "max": 8,
    "step": 0.05,
    "default": 2.2
   },
   {
    "key": "churn",
    "label": "Churn",
    "min": 0,
    "max": 8,
    "step": 0.05,
    "default": 1.4
   },
   {
    "key": "gain",
    "label": "Brightness",
    "min": 0.05,
    "max": 5,
    "step": 0.05,
    "default": 1.15
   },
   {
    "key": "contrast",
    "label": "Contrast",
    "min": 0.15,
    "max": 10,
    "step": 0.05,
    "default": 1.35
   },
   {
    "key": "grain",
    "label": "Field grain",
    "min": 0,
    "max": 2,
    "step": 0.01,
    "default": 0.4
   },
   {
    "key": "filmGrain",
    "label": "Film grain",
    "min": 0,
    "max": 2,
    "step": 0.01,
    "default": 0.35
   },
   {
    "key": "grainSize",
    "label": "Grain size",
    "min": 1,
    "max": 8,
    "step": 1,
    "default": 2
   },
   {
    "key": "rainbow",
    "label": "Iridescence",
    "min": 0,
    "max": 2,
    "step": 0.01,
    "default": 0.65
   },
   {
    "key": "flashRate",
    "label": "Flash rate",
    "min": 0,
    "max": 10,
    "step": 0.05,
    "default": 1.6
   },
   {
    "key": "flash",
    "label": "Flash power",
    "min": 0,
    "max": 5,
    "step": 0.03,
    "default": 1.2
   },
   {
    "key": "light",
    "label": "Key light",
    "min": 0,
    "max": 3,
    "step": 0.015,
    "default": 0.85
   },
   {
    "key": "rim",
    "label": "Rim light",
    "min": 0,
    "max": 3,
    "step": 0.015,
    "default": 0.5
   }
  ],
  "colors": [
   {
    "key": "deep",
    "label": "Deep",
    "default": "#2a0f4e"
   },
   {
    "key": "low",
    "label": "Low pressure",
    "default": "#0fd0c3"
   },
   {
    "key": "mid",
    "label": "Mid pressure",
    "default": "#ff5e9d"
   },
   {
    "key": "hot",
    "label": "High pressure",
    "default": "#ffd166"
   },
   {
    "key": "flash",
    "label": "Lightning",
    "default": "#eaf4ff"
   }
  ],
  "statePresets": {
   "idle": {
    "speed": 0.9,
    "shear": 1.1,
    "warp": 2.2,
    "churn": 1.4,
    "flash": 0.7,
    "gain": 1.15,
    "contrast": 1.35
   },
   "thinking": {
    "speed": 2.2,
    "shear": 0.6,
    "warp": 3.4,
    "churn": 2.1,
    "flash": 0.6,
    "gain": 1.05,
    "contrast": 1.5
   },
   "speaking": {
    "speed": 1.6,
    "shear": 2.2,
    "warp": 2.6,
    "churn": 1.6,
    "flash": 2.6,
    "gain": 1.45,
    "contrast": 1.2
   }
  },
  "stateColors": {
   "idle": {
    "deep": "#2a0f4e",
    "low": "#0fd0c3",
    "mid": "#ff5e9d",
    "hot": "#ffd166",
    "flash": "#eaf4ff"
   },
   "thinking": {
    "deep": "#0d1440",
    "low": "#4c4cf0",
    "mid": "#9d4ce0",
    "hot": "#4ce0ff",
    "flash": "#d5e5ff"
   },
   "speaking": {
    "deep": "#3a0f1e",
    "low": "#ff6a3d",
    "mid": "#ff2e88",
    "hot": "#ffd23f",
    "flash": "#fff3e0"
   }
  }
 },
 {
  "id": "phosphor",
  "slug": "shdr-23",
  "label": "Phosphor",
  "tip": "CRT-green ASCII glyph matrix wrapped on the ball (Orbkit)",
  "frag": "\nvoid main() {\n  // Volume coupling: user input densifies the glyphs, agent output turns\n  // the phosphor up — the matrix visibly burns brighter while it speaks.\n  float densBias = uP_density + 0.2 * uInput;\n  float gainNow = uP_gain * (0.85 + 0.5 * uOutput);\n\n  // resolution-relative glyph grid — same character count at every size\n  float cellPx = max(min(uRes.x, uRes.y) / max(uP_cells, 8.0), 4.0);\n  vec2 cellIdx = floor(gl_FragCoord.xy / cellPx);\n  vec2 cellCentre = (cellIdx + 0.5) * cellPx;\n  vec2 g = fract(gl_FragCoord.xy / cellPx); // 0..1 inside the cell\n\n  vec2 suv = (2.0 * cellCentre - uRes) / min(uRes.x, uRes.y);\n  vec2 uv = suv / uP_radius;\n  float r2 = dot(uv, uv);\n\n  // blocky silhouette, cut on the cell grid like the rest of the matrix\n  float mask = 1.0 - step(1.0, r2);\n\n  float z = sqrt(max(1.0 - r2, 0.0));\n  vec3 n = vec3(uv, z);\n\n  // rotating dome, stereographic projection — the weave compresses toward\n  // the rim and rolls around the ball as the dome turns\n  float rot = uP_spin; // integrated clock\n  float cr = cos(rot);\n  float sr = sin(rot);\n  vec3 sp = vec3(n.x * cr - n.z * sr, n.y, n.x * sr + n.z * cr);\n  vec2 p2 = sp.xy / (abs(sp.z) + 1.2) * uP_scale * 3.0;\n\n  /*\n    Three motions, one per state, each on its OWN integrated clock so a\n    state change morphs the movement instead of jumping it:\n\n      DRIFT   diagonal lava-flow streaming        (idle)\n      SCROLL  vertical paging, terminal-style     (thinking)\n      PULSE   radial waves radiating from centre  (speaking)\n\n    The clocks are rates in the presets — a rate gliding to zero freezes\n    that motion in place, phase intact. The pulse's amplitude is a separate\n    non-integrated param, so idle carries no static rings.\n  */\n  float driftT = uP_drift;   // integrated clock: diagonal stream\n  float scrollT = uP_scroll; // integrated clock: vertical paging\n  float t = uP_speed;        // integrated clock: pulse phase\n  vec2 flow = vec2(driftT * 0.6, -driftT * 0.45 - scrollT);\n\n  float field = fbm(p2 + flow);\n  float lambert = clamp(dot(n, normalize(vec3(-0.45, 0.55, 0.7))), 0.0, 1.0);\n  float dens = clamp((field - 0.5) * 1.8 + densBias + 0.4 * uP_light * lambert\n    + uP_pulse * 0.35 * sin(length(uv) * 5.5 - t * 2.4), 0.0, 1.0);\n\n  /*\n    The glyph: four dash rows split by three stripe gaps. Rows light from\n    the bottom as density rises — the step() against the row index IS the\n    ASCII quantizer, so a cell is always a whole character.\n  */\n  float rowI = floor(g.y * 4.0);\n  float bar = step(0.22, fract(g.y * 4.0)) * step(fract(g.y * 4.0), 0.9);\n  float stripe = step(0.18, fract(g.x * 3.0));\n  float lit = step(rowI + 0.5, dens * 4.0 * gainNow);\n  float glyph = bar * stripe * lit;\n\n  /*\n    Blocky dropouts: the same field, resampled on a 2x2 super-grid and\n    thresholded. Because whole super-cells fail together, the dark zones\n    become hard rectangular holes instead of dim characters.\n  */\n  vec2 superCentre = (floor(cellIdx / 2.0) * 2.0 + 1.0) * cellPx;\n  vec2 sSuv = (2.0 * superCentre - uRes) / min(uRes.x, uRes.y);\n  vec2 sUv2 = sSuv / uP_radius;\n  float sz = sqrt(max(1.0 - dot(sUv2, sUv2), 0.0));\n  vec3 ssp = vec3(sUv2.x * cr - sz * sr, sUv2.y, sUv2.x * sr + sz * cr);\n  float superField = fbm(ssp.xy / (abs(ssp.z) + 1.2) * uP_scale * 3.0 + flow);\n  float keep = step(uP_dropout, superField + 0.15 * uOutput);\n  glyph *= keep;\n\n  // phosphor ramp: deep green floor to hot glow, whitening at the top end\n  vec3 glyphCol = mix(uC_deep, uC_glow, dens);\n  glyphCol += vec3(0.7, 1.0, 0.9) * pow(dens, 3.0) * 0.35;\n\n  // a dark body under the matrix plus a glow-coloured fresnel rim, so the\n  // orb reads as a solid ball and not loose characters\n  float fres = pow(1.0 - z, 2.2);\n  vec3 col = uC_deep * 0.22 + glyphCol * glyph + uC_glow * fres * uP_rim;\n\n  col = pow(max(col, 0.0), vec3(uP_contrast));\n\n  // Surface-lit orb bounded by a mask: alpha IS coverage, so premultiply —\n  // the opposite convention from the emissive orbs (see shdr-31).\n  float a = mask;\n  gl_FragColor = vec4(col * a, a);\n}\n",
  "params": [
   {
    "key": "drift",
    "label": "Drift",
    "min": 0,
    "max": 10,
    "step": 0.05,
    "default": 0.55,
    "integrate": true
   },
   {
    "key": "scroll",
    "label": "Scroll",
    "min": 0,
    "max": 10,
    "step": 0.05,
    "default": 0.05,
    "integrate": true
   },
   {
    "key": "speed",
    "label": "Pulse rate",
    "min": 0.015,
    "max": 10,
    "step": 0.05,
    "default": 0.5,
    "integrate": true
   },
   {
    "key": "pulse",
    "label": "Pulse depth",
    "min": 0,
    "max": 2,
    "step": 0.01,
    "default": 0
   },
   {
    "key": "spin",
    "label": "Roll",
    "min": 0,
    "max": 5,
    "step": 0.03,
    "default": 0.12,
    "integrate": true
   },
   {
    "key": "radius",
    "label": "Radius",
    "min": 0.15,
    "max": 3,
    "step": 0.015,
    "default": 0.9
   },
   {
    "key": "cells",
    "label": "Glyph grid",
    "min": 16,
    "max": 120,
    "step": 2,
    "default": 40
   },
   {
    "key": "scale",
    "label": "Field scale",
    "min": 0.3,
    "max": 10,
    "step": 0.1,
    "default": 1.6
   },
   {
    "key": "density",
    "label": "Glyph density",
    "min": 0,
    "max": 2,
    "step": 0.01,
    "default": 0.48
   },
   {
    "key": "dropout",
    "label": "Dropout",
    "min": 0,
    "max": 1,
    "step": 0.01,
    "default": 0.48
   },
   {
    "key": "light",
    "label": "Key light",
    "min": 0,
    "max": 3,
    "step": 0.015,
    "default": 0.6
   },
   {
    "key": "rim",
    "label": "Rim glow",
    "min": 0,
    "max": 3,
    "step": 0.015,
    "default": 0.45
   },
   {
    "key": "gain",
    "label": "Phosphor gain",
    "min": 0.05,
    "max": 5,
    "step": 0.05,
    "default": 1
   },
   {
    "key": "contrast",
    "label": "Contrast",
    "min": 0.15,
    "max": 10,
    "step": 0.05,
    "default": 1
   }
  ],
  "colors": [
   {
    "key": "glow",
    "label": "Glow",
    "default": "#57ffc9"
   },
   {
    "key": "deep",
    "label": "Deep",
    "default": "#0b3b2d"
   }
  ],
  "statePresets": {
   "idle": {
    "drift": 0.55,
    "scroll": 0.05,
    "pulse": 0,
    "speed": 0.52,
    "spin": 0.12,
    "cells": 68,
    "scale": 5.1,
    "density": 0.31,
    "dropout": 0.24,
    "light": 1.11,
    "rim": 0.66,
    "gain": 0.9
   },
   "thinking": {
    "drift": 3.05,
    "scroll": 0.65,
    "pulse": 0.58,
    "speed": 0.45,
    "spin": 0.04,
    "cells": 86,
    "density": 0.33,
    "dropout": 0.13,
    "light": 0.855,
    "rim": 0.51,
    "contrast": 1.3,
    "gain": 0.95
   },
   "speaking": {
    "drift": 0.4,
    "scroll": 0.1,
    "pulse": 1.27,
    "speed": 2.85,
    "spin": 1.05,
    "cells": 120,
    "scale": 7.2,
    "density": 0.56,
    "dropout": 0.59,
    "light": 0.39,
    "rim": 0.51,
    "gain": 2.95
   }
  },
  "stateColors": {
   "idle": {
    "glow": "#6a57ff"
   },
   "thinking": {
    "glow": "#57ffe3"
   },
   "speaking": {
    "glow": "#ff5757"
   }
  }
 },
 {
  "id": "voxel",
  "slug": "shdr-24",
  "label": "Voxel world",
  "tip": "Block-built planet weathering through the seasons (Orbkit)",
  "frag": "\n#define STEPS 160\n\n// Per-fragment state, resolved once in main() before the march.\nvec3 ckDrift;\nfloat ckVs;\nfloat ckMaxH;\nfloat ckSeaN;\n// Climate weights (lush, desert, ice, mesa) plus the cherry grove — a\n// partition of unity driven by the integrated season clock — and the tree\n// density they imply.\nvec4 ckClim;\nfloat ckCherry;\nfloat ckTreeMul;\n\n// Tree-cell lookup results (GLSL ES 1.0 has no out-struct ergonomics).\nvec3 ckTreeDir;\nfloat ckTreeH1;\nfloat ckTreeH2;\n\nmat2 ckRot(float a) {\n  float c = cos(a);\n  float s = sin(a);\n  return mat2(c, -s, s, c);\n}\n\n// Seam-free noise on the direction sphere: tri-planar sum of the prelude's\n// 2D value noise, range-stretched (see the header) and clamped so the\n// terrain bound stays a true bound.\nfloat ckN3(vec3 p) {\n  float v = (noise(p.xy) + noise(p.yz + 19.1) + noise(p.zx + 47.3)) / 3.0;\n  return clamp(0.5 + (v - 0.5) * 1.9, 0.0, 1.0);\n}\n\n// The raw terrain field for a surface direction, 0..1. Two octaves only —\n// the voxel grid quantizes away anything finer.\nfloat ckField(vec3 dir) {\n  vec3 q = dir * uP_scale + ckDrift;\n  return ckN3(q) * 0.65 + ckN3(q * 2.6 + 31.7) * 0.35;\n}\n\n// Local terrain radius. Relief is strictly ADDITIVE above the unit sphere:\n// oceans and plains sit exactly on it, mountains climb from the shoreline.\n// Under the mesa climate the relief terraces into three-block steps —\n// flat-topped buttes and benches, the badlands profile.\nfloat ckTerrain(vec3 dir) {\n  // the mesa amplifies its relief into big banded towers\n  float h = 1.0 + uP_rough * max(ckField(dir) - ckSeaN, 0.0) * 1.2\n    * (1.0 + ckClim.w * 0.8);\n  float stepH = 3.0 * ckVs;\n  float hq = 1.0 + floor((h - 1.0) / stepH) * stepH;\n  return mix(h, hq, ckClim.w * 0.85);\n}\n\n// The continent-scale biome field: below 0.3 desert, above 0.58 forest,\n// plains between. Drifts with the terrain so biomes move with their land.\nfloat ckBiome(vec3 dir) {\n  return ckN3(dir * 1.3 + ckDrift + 57.9);\n}\n\n/*\n  Which tree cell does this direction fall in? The direction is projected\n  onto its dominant cube face and quantized there — every voxel along a\n  radial line lands in the same cell, which is what keeps a tree's trunk\n  and canopy agreeing across grid levels. The anchor direction is rebuilt\n  from the jittered cell centre.\n*/\nvoid ckTreeCell(vec3 dir) {\n  vec3 ad = abs(dir);\n  vec2 fuv;\n  float face;\n  if (ad.x >= ad.y && ad.x >= ad.z) {\n    fuv = dir.yz / ad.x;\n    face = dir.x > 0.0 ? 0.0 : 1.0;\n  } else if (ad.y >= ad.z) {\n    fuv = dir.xz / ad.y;\n    face = dir.y > 0.0 ? 2.0 : 3.0;\n  } else {\n    fuv = dir.xy / ad.z;\n    face = dir.z > 0.0 ? 4.0 : 5.0;\n  }\n  float grid = max(uP_blocks / 6.0, 2.0);\n  vec2 cell = floor((fuv * 0.5 + 0.5) * grid);\n  ckTreeH1 = hash(cell * 1.17 + face * 19.3);\n  ckTreeH2 = hash(cell * 0.71 + face * 7.7 + 9.3);\n  vec2 jit = vec2(hash(cell + 7.1 + face), hash(cell + 13.7 + face)) - 0.5;\n  vec2 auv = ((cell + 0.5 + jit * 0.3) / grid) * 2.0 - 1.0;\n  vec3 cp;\n  if (face < 1.5) cp = vec3(face < 0.5 ? 1.0 : -1.0, auv.x, auv.y);\n  else if (face < 3.5) cp = vec3(auv.x, face < 2.5 ? 1.0 : -1.0, auv.y);\n  else cp = vec3(auv.x, auv.y, face < 4.5 ? 1.0 : -1.0);\n  ckTreeDir = normalize(cp);\n}\n\n/*\n  The world function: what fills this voxel?\n    0 air   1 ground   2 trunk   3 leaves\n  Ground is the terrain sphere; caves are carved ONLY where the ground has\n  risen above the base sphere, so the smooth lowlands stay pristine. Water\n  is not a voxel here — ocean surface blocks are painted as water in the\n  material pass. Trees grow radially from dry anchors below the tree line,\n  dense where the biome says forest.\n*/\nfloat ckVoxel(vec3 cc) {\n  float r = length(cc);\n  vec3 dir = cc / max(r, 1.0e-4);\n  if (r < ckMaxH) {\n    float h = ckTerrain(dir);\n    if (r < h) {\n      // carve caves into risen ground only — mountainsides get entrances,\n      // the perfect lowland sphere keeps its silhouette\n      if (h > 1.0 + 1.5 * ckVs) {\n        float cv = ckN3(cc * (uP_scale * 1.9) + 71.3);\n        float cw = uP_cave * 0.16 * smoothstep(ckMaxH, ckMaxH - 0.45, r);\n        if (abs(cv - 0.5) < cw) return 0.0;\n      }\n      return 1.0;\n    }\n  }\n  // trees live in a thin shell above the tallest terrain\n  if (r < ckMaxH + 8.0 * ckVs && uP_trees > 0.001) {\n    ckTreeCell(dir);\n    float thrMax = clamp(uP_trees, 0.0, 1.0) * 0.8;\n    if (ckTreeH1 > 1.0 - thrMax) {\n      // forest density comes from the biome at the ANCHOR, so a whole\n      // tree agrees with itself about existing\n      float bioA = ckBiome(ckTreeDir);\n      float dens = bioA > 0.58 ? 1.0 : (bioA > 0.3 ? 0.25 : 0.0);\n      dens *= ckTreeMul; // forests thin out under desert, ice and mesa skies\n      if (ckTreeH1 > 1.0 - thrMax * dens) {\n        float fA = ckField(ckTreeDir);\n        float ha = 1.0 + uP_rough * max(fA - ckSeaN, 0.0) * 1.2;\n        // dry land only, below the stone tree line\n        if (fA > ckSeaN + 0.015 && ha < 1.0 + uP_rough * 0.42) {\n          float lat = length(cc - dot(cc, ckTreeDir) * ckTreeDir);\n          if (ckClim.z > 0.5) {\n            // ICE SPIKES: the lattice grows tapering packed-ice spires in\n            // place of trees. Squaring the height hash makes many stubs\n            // and a few tall spires, the ice-plains skyline.\n            float spikeH = (2.0 + 6.0 * ckTreeH2 * ckTreeH2) * ckVs;\n            float w = mix(1.15, 0.3, clamp((r - ha) / spikeH, 0.0, 1.0)) * ckVs;\n            if (lat < w && r > ha - ckVs && r < ha + spikeH) return 3.0;\n          } else if (ckClim.w > 0.5) {\n            // CACTI: short green columns dotting the badlands flats\n            float cacH = (1.5 + 2.0 * ckTreeH2) * ckVs;\n            if (lat < 0.6 * ckVs && r > ha - ckVs && r < ha + cacH) return 3.0;\n          } else if (ckCherry > 0.5) {\n            // CHERRY GROVE: broad flat blossom puffs on short dark trunks —\n            // the radial component of the canopy test is stretched, which\n            // squashes the puff wide and flat like the cherry grove trees\n            float trunkTop = ha + (2.0 + 1.5 * ckTreeH2) * ckVs;\n            if (lat < 0.75 * ckVs && r > ha - ckVs && r < trunkTop) return 2.0;\n            vec3 dd = cc - ckTreeDir * (trunkTop + 0.6 * ckVs);\n            dd += ckTreeDir * dot(dd, ckTreeDir) * 0.8;\n            vec3 lv = floor(cc / ckVs);\n            float rag = hash(lv.xy * 0.61 + lv.z * 2.23);\n            if (length(dd) < (2.2 + 0.5 * rag) * ckVs) return 3.0;\n          } else {\n            float trunkTop = ha + (2.5 + 2.0 * ckTreeH2) * ckVs;\n            if (lat < 0.75 * ckVs && r > ha - ckVs && r < trunkTop) return 2.0;\n            vec3 dd = cc - ckTreeDir * (trunkTop + 0.7 * ckVs);\n            // canopy radius re-hashed per voxel — ragged blocky foliage\n            vec3 lv = floor(cc / ckVs);\n            float rag = hash(lv.xy * 0.61 + lv.z * 2.23);\n            if (length(dd) < (1.7 + 0.5 * rag) * ckVs) return 3.0;\n          }\n        }\n      }\n    }\n  }\n  return 0.0;\n}\n\nvoid main() {\n  // Volume coupling: agent output stokes the glow, the gain and the molten\n  // core; user input brightens the key light.\n  float glowNow = uP_glow * (0.7 + 1.0 * uOutput);\n  float gainNow = uP_gain * (0.9 + 0.3 * uOutput);\n  float lightNow = uP_light * (1.0 + 0.3 * uInput);\n\n  // the terrain field drifts on its own integrated clock — in the thinking\n  // state it streams, and blocks pop in and out like chunks loading\n  ckDrift = vec3(uP_drift * 0.31, uP_drift * 0.17, -uP_drift * 0.23);\n\n  /*\n    CLIMATE: the integrated season clock carries the planet through four\n    worlds — lush, desert, ice, mesa — on a cycle. The triangular weights\n    overlap so exactly two adjacent climates crossfade at any moment, and\n    because the clock integrates, changing the season rate never snaps the\n    phase: the world just weathers faster or slower.\n  */\n  // five worlds in crossfade order: lush, cherry, ice, mesa, desert —\n  // blossom thaws into snow, terracotta dries into sand\n  float t5 = fract(uP_season * 0.05) * 5.0;\n  ckClim = vec4(\n    clamp(1.0 - min(abs(t5), abs(t5 - 5.0)), 0.0, 1.0), // lush (wraps)\n    clamp(1.0 - abs(t5 - 4.0), 0.0, 1.0),               // desert\n    clamp(1.0 - abs(t5 - 2.0), 0.0, 1.0),               // ice\n    clamp(1.0 - abs(t5 - 3.0), 0.0, 1.0)                // mesa\n  );\n  ckCherry = clamp(1.0 - abs(t5 - 1.0), 0.0, 1.0);      // cherry grove\n  // ice and cherry run HIGH (dense spikes / dense groves); mesa keeps cacti\n  ckTreeMul = dot(ckClim, vec4(1.0, 0.15, 0.9, 0.3)) + ckCherry * 0.9;\n\n  ckVs = 2.0 / clamp(uP_blocks, 8.0, 96.0);   // voxel size, planet radius 1\n  // sea level in FIELD space: 0.5 puts about half the sphere under water\n  ckSeaN = 0.25 + clamp(uP_sea, 0.0, 1.0) * 0.5;\n  // tallest possible terrain — sized for the mesa's amplified towers so\n  // the viewport holds steady while the seasons turn\n  ckMaxH = 1.0 + uP_rough * (1.0 - ckSeaN) * 1.2 * 1.8 + 0.001;\n  float bound = ckMaxH + 8.5 * ckVs;          // ...plus the tree shell\n\n  vec2 uv = orbUV() / uP_radius;\n\n  // orthographic camera, viewport sized to the bound so the treetops fit\n  vec3 ro = vec3(uv * bound, 2.9);\n  vec3 rd = vec3(0.0, 0.0, -1.0);\n\n  // rotate the RAY into object space (inverse tumble) — the grid stays\n  // axis-aligned, the planet appears to spin. The light rotates along,\n  // keeping the sun fixed relative to the viewer.\n  mat2 tiltM = ckRot(uP_tilt); // positive tilt looks DOWN at the north pole\n  mat2 spinM = ckRot(-uP_spin); // integrated clock\n  ro.yz = tiltM * ro.yz;\n  ro.xz = spinM * ro.xz;\n  rd.yz = tiltM * rd.yz;\n  rd.xz = spinM * rd.xz;\n  vec3 Lo = normalize(vec3(-0.5, 0.7, 0.55));\n  Lo.yz = tiltM * Lo.yz;\n  Lo.xz = spinM * Lo.xz;\n\n  // DDA needs nonzero direction components — nudge, keep the sign\n  vec3 sgn = vec3(\n    rd.x >= 0.0 ? 1.0 : -1.0,\n    rd.y >= 0.0 ? 1.0 : -1.0,\n    rd.z >= 0.0 ? 1.0 : -1.0\n  );\n  rd = normalize(sgn * max(abs(rd), vec3(1.0e-4)));\n\n  // analytic bounding sphere: empty pixels exit here, and the march below\n  // only ever walks the chord inside the bound\n  float b = dot(rd, ro);\n  float c = dot(ro, ro) - bound * bound;\n  float disc = b * b - c;\n  if (disc < 0.0) {\n    gl_FragColor = vec4(0.0);\n    return;\n  }\n  float sq = sqrt(disc);\n  vec3 p0 = ro + rd * (-b - sq + ckVs * 0.001);\n  float tSpan = 2.0 * sq;\n\n  // Amanatides & Woo init: current voxel, per-axis distance to the next\n  // grid plane, per-axis crossing stride\n  vec3 vp = floor(p0 / ckVs);\n  vec3 tDelta = ckVs / abs(rd);\n  vec3 tMax = ((vp + step(vec3(0.0), rd)) * ckVs - p0) / rd;\n\n  float mat = 0.0;\n  vec3 mask = vec3(0.0, 0.0, 1.0); // first-voxel fallback: face the viewer\n  float tCur = 0.0;\n\n  for (int i = 0; i < STEPS; i++) {\n    float m = ckVoxel((vp + 0.5) * ckVs);\n    if (m > 0.5) {\n      mat = m;\n      break;\n    }\n    // step to the next voxel across the nearest grid plane\n    if (tMax.x < tMax.y && tMax.x < tMax.z) {\n      tCur = tMax.x;\n      tMax.x += tDelta.x;\n      vp.x += sgn.x;\n      mask = vec3(1.0, 0.0, 0.0);\n    } else if (tMax.y < tMax.z) {\n      tCur = tMax.y;\n      tMax.y += tDelta.y;\n      vp.y += sgn.y;\n      mask = vec3(0.0, 1.0, 0.0);\n    } else {\n      tCur = tMax.z;\n      tMax.z += tDelta.z;\n      vp.z += sgn.z;\n      mask = vec3(0.0, 0.0, 1.0);\n    }\n    if (tCur > tSpan) break; // left the bound: miss\n  }\n\n  if (mat < 0.5) {\n    gl_FragColor = vec4(0.0);\n    return;\n  }\n\n  // the hit voxel, its radial \"up\", and the face that was struck\n  vec3 cc = (vp + 0.5) * ckVs;\n  float r = length(cc);\n  vec3 dir = cc / max(r, 1.0e-4);\n  vec3 n = -mask * sgn;\n  vec3 hp = p0 + rd * tCur;\n\n  // per-voxel hashes: core phase and material variety\n  vec2 vseed = vec2(dot(vp, vec3(1.0, 57.0, 113.0)), dot(vp, vec3(27.0, 7.0, 91.0)));\n  float h1 = hash(vseed * 0.013);\n  float h2 = hash(vseed * 0.029 + 5.7);\n\n  // block-texture grain: a 4x4 hash grid on the struck face\n  vec2 uvFace;\n  if (mask.x > 0.5) uvFace = hp.yz;\n  else if (mask.y > 0.5) uvFace = hp.xz;\n  else uvFace = hp.xy;\n  float grain = hash(floor(fract(uvFace / ckVs) * 4.0) * 0.37 + vseed * 0.11);\n  float texMul = mix(1.0, 0.72 + 0.55 * grain, uP_texture);\n\n  // flat face lambert + radial wrap for roundness + crevice AO\n  float lam = clamp(dot(n, Lo), 0.0, 1.0);\n  float wrap = clamp(dot(dir, Lo) * 0.5 + 0.5, 0.0, 1.0);\n  float ao = 0.55 + 0.45 * clamp(dot(n, dir) * 0.5 + 0.5, 0.0, 1.0);\n  float shade = (0.32 + 0.5 * wrap * wrap + 0.85 * lam * lightNow) * ao;\n\n  vec3 col;\n  if (mat < 1.5) {\n    float f = ckField(dir);\n    float h = 1.0 + uP_rough * max(f - ckSeaN, 0.0) * 1.2;\n    float depth = h - r;\n    float topF = step(depth, ckVs * 1.15);\n\n    /*\n      The climate palette. Every material the strata paint with is a\n      blend over the four climate weights: snow caps the ice world, the\n      mesa runs banded terracotta hashed per RADIAL LAYER (the same band\n      wraps the whole planet, the badlands look), desert bleaches the\n      land to sand, and lush keeps the tunable colours.\n    */\n    vec3 snow = vec3(0.92, 0.95, 1.0);\n    /*\n      Mesa strata: two-block-tall bands hashed per radial layer, weighted\n      the way real badlands run — long terracotta stretches broken by\n      thin red, white, yellow and dark-brown accent stripes. The same\n      band circles the whole planet at its height.\n    */\n    float layer = hash(vec2(floor(r / (ckVs * 2.0)) * 0.371, 5.3));\n    vec3 mesaBand = layer < 0.5 ? vec3(0.74, 0.42, 0.21)\n      : (layer < 0.68 ? vec3(0.63, 0.26, 0.15)\n      : (layer < 0.8 ? vec3(0.88, 0.79, 0.67)\n      : (layer < 0.9 ? vec3(0.84, 0.65, 0.27) : vec3(0.4, 0.25, 0.18))));\n    // mesa tops: red-sand flats low down, banded rock on the risen buttes\n    vec3 mesaTop = mix(vec3(0.72, 0.38, 0.2), mesaBand, step(1.0 + uP_rough * 0.1, h));\n    vec3 climGrass = uC_grass * ckClim.x + uC_sand * ckClim.y\n      + snow * ckClim.z + mesaTop * ckClim.w\n      + mix(uC_grass, vec3(0.62, 0.85, 0.3), 0.6) * ckCherry; // vivid meadow\n    vec3 climDirt = uC_dirt * (ckClim.x + ckClim.y + ckCherry)\n      + uC_dirt * vec3(0.75, 0.85, 1.05) * ckClim.z + mesaBand * ckClim.w;\n    vec3 climSand = uC_sand * (ckClim.x + ckClim.y + ckCherry)\n      + mix(uC_sand, snow, 0.9) * ckClim.z + vec3(0.72, 0.35, 0.2) * ckClim.w;\n    vec3 climWater = uC_water * (ckClim.x + ckClim.y + ckCherry)\n      + vec3(0.62, 0.82, 0.92) * ckClim.z\n      + mix(uC_water, vec3(0.42, 0.3, 0.22), 0.4) * ckClim.w;\n\n    if (topF > 0.5 && f < ckSeaN) {\n      // OCEAN: the surface of the perfect sphere painted as water —\n      // lighter over coastal shallows, deep blue mid-ocean, with a sun\n      // glint and a shimmer on the flow clock. The ice world stills the\n      // shimmer and pales the depths: a frozen sheet.\n      float deep = clamp((ckSeaN - f) / 0.12, 0.0, 1.0) * (1.0 - 0.55 * ckClim.z);\n      vec3 wc = climWater * mix(1.3, 0.55, deep);\n      float shim = 0.85 + 0.25 * sin(uAnim * 2.5 + grain * 6.2831 + dir.x * 4.0);\n      shim = mix(shim, 1.02, ckClim.z);\n      col = wc * (0.45 + 0.55 * wrap) * shim + wc * lam * 0.35;\n    } else {\n      /*\n        LAND. Strata by radial depth below the local surface — grass or\n        desert sand on the outward faces of surface blocks, mud with\n        hashed stone patches beneath, then ore-seamed stone. Elevation\n        overrides the biome: rising ground bares brown hillsides, peaks\n        stand as naked stone, and every shore gets a sand band.\n      */\n      float dirtF = step(depth, ckVs * 2.4);\n      float up = clamp(dot(n, dir), 0.0, 1.0);\n\n      vec3 albedo = mix(uC_stone, climDirt, dirtF);\n      // stone patches in the exposed mud, below the grass line\n      albedo = mix(albedo, uC_stone, dirtF * (1.0 - topF) * step(h2, 0.3));\n\n      float bio = ckBiome(dir);\n      float desertF = step(bio, 0.3);\n      albedo = mix(albedo, climGrass, topF * step(0.45, up) * (1.0 - desertF));\n      albedo = mix(albedo, climSand, desertF * dirtF); // desert sand runs deep\n      // elevation bands: brown hillsides, then bare stone peaks — both\n      // buried under snow when the ice climate holds (frozen peaks stay\n      // white with only crevice shadow, not brown or gray)\n      albedo = mix(albedo, climDirt,\n        topF * step(1.0 + uP_rough * 0.28, h) * 0.85 * (1.0 - 0.9 * ckClim.z));\n      albedo = mix(albedo, uC_stone,\n        topF * step(1.0 + uP_rough * 0.45, h) * (1.0 - 0.85 * ckClim.z));\n      // beach: a narrow field-space band above the shoreline turns to sand\n      albedo = mix(albedo, climSand, topF * step(abs(f - ckSeaN - 0.017), 0.018));\n\n      // the coarse cluster cells serve ore veins AND glacier patches\n      vec3 oc = floor(cc / (2.5 * ckVs));\n      vec2 oseed = vec2(dot(oc, vec3(1.0, 57.0, 113.0)), dot(oc, vec3(27.0, 7.0, 91.0)));\n      float fleck = step(0.5, hash(floor(fract(uvFace / ckVs) * 4.0) * 0.53 + oseed * 0.19));\n\n      // ICE climate: packed-ice blue patches cluster over the risen\n      // ground — glacier faces streaking the snowy mountainsides\n      float icePatch = ckClim.z * step(hash(oseed * 0.023 + 9.1), 0.5)\n        * step(1.0 + uP_rough * 0.06, h);\n      albedo = mix(albedo, vec3(0.55, 0.7, 0.92), icePatch * (0.45 + 0.4 * fleck));\n\n      /*\n        Ore veins: a coarse cell grid hashes veins into the deep stone, so\n        ore comes in multi-block clusters like the cross-section dioramas.\n        Each vein rolls a type — diamond (the tunable ore colour), lapis\n        (a deep-blue remap of it), or coal (unlit) — and each ore block is\n        stone FLECKED with the hue on its texture grain, the way the\n        actual ore tile is drawn. Only the flecks glow.\n      */\n      float veinF = (1.0 - dirtF) * step(1.0 - uP_ore, hash(oseed * 0.017)) * step(h1, 0.8);\n      float oreType = hash(oseed * 0.041 + 2.9);\n      vec3 oreHue = oreType < 0.4\n        ? uC_ore\n        : (oreType < 0.75 ? uC_ore * vec3(0.25, 0.45, 1.2) : vec3(0.16));\n      float oreLit = oreType < 0.75 ? 1.0 : 0.0;\n      albedo = mix(albedo, oreHue, veinF * (0.2 + 0.65 * fleck));\n      float twinkle = 0.55 + 0.45 * sin(uP_shuffle + hash(oseed * 0.013) * 37.0); // integrated clock\n\n      // depth below the surface darkens: cave interiors and cleft walls\n      // sink into shadow, which makes the glow read as underground\n      float depthDim = mix(1.0, 0.62, clamp(depth / max(uP_rough * 0.9, 0.05), 0.0, 1.0));\n\n      // the deeper the rock, the closer to the molten core\n      float coreR = 1.0 - uP_rough * 0.6;\n      float coreF = uP_core * smoothstep(coreR + 0.15, coreR - 0.05, r);\n\n      vec3 emis = oreHue * veinF * fleck * oreLit * glowNow * twinkle\n        + uC_lava * coreF * (0.9 + 0.4 * sin(uP_shuffle * 1.6 + h1 * 51.0))\n          * (0.6 + 1.4 * uOutput);\n\n      col = albedo * shade * depthDim + emis;\n    }\n  } else if (mat < 2.5) {\n    // trunk: dark wood, derived from the mud so the palette stays small\n    col = uC_dirt * 0.5 * shade;\n  } else {\n    // leaves: heavier grain reads as foliage clumps. Under the ice climate\n    // this material IS the spikes, so it turns packed-ice blue and the\n    // grain smooths toward faceted ice.\n    vec3 climLeaf = uC_leaf * (ckClim.x + ckClim.y * 0.9)\n      + vec3(0.62, 0.76, 0.95) * ckClim.z\n      + mix(uC_leaf, vec3(0.45, 0.62, 0.25), 0.5) * ckClim.w // cactus green\n      + vec3(0.93, 0.7, 0.82) * ckCherry; // blossom pink\n    col = climLeaf * shade;\n    float leafGrain = mix(0.5 + 0.9 * grain, 0.85 + 0.3 * grain, ckClim.z);\n    texMul = mix(1.0, leafGrain, uP_texture);\n  }\n\n  col *= texMul * gainNow;\n  col = pow(max(col, 0.0), vec3(uP_contrast));\n\n  // Surface-lit orb bounded by the hit test: alpha IS coverage, and a hit\n  // is fully opaque — premultiplied output, trivially (see shdr-28).\n  gl_FragColor = vec4(col, 1.0);\n}\n",
  "params": [
   {
    "key": "spin",
    "label": "Spin",
    "min": 0,
    "max": 5,
    "step": 0.03,
    "default": 0.22,
    "integrate": true
   },
   {
    "key": "tilt",
    "label": "Tilt",
    "min": 0,
    "max": 4,
    "step": 0.02,
    "default": 0.45
   },
   {
    "key": "drift",
    "label": "Terrain drift",
    "min": 0,
    "max": 10,
    "step": 0.05,
    "default": 0.12,
    "integrate": true
   },
   {
    "key": "season",
    "label": "Season rate",
    "min": 0,
    "max": 10,
    "step": 0.05,
    "default": 0.3,
    "integrate": true
   },
   {
    "key": "shuffle",
    "label": "Ember rate",
    "min": 0,
    "max": 20,
    "step": 0.1,
    "default": 0.8,
    "integrate": true
   },
   {
    "key": "radius",
    "label": "Radius",
    "min": 0.15,
    "max": 3,
    "step": 0.015,
    "default": 1.15
   },
   {
    "key": "blocks",
    "label": "Blocks",
    "min": 16,
    "max": 96,
    "step": 1,
    "default": 64
   },
   {
    "key": "rough",
    "label": "Mountains",
    "min": 0,
    "max": 0.8,
    "step": 0.01,
    "default": 0.45
   },
   {
    "key": "scale",
    "label": "Terrain scale",
    "min": 0.5,
    "max": 8,
    "step": 0.05,
    "default": 2.4
   },
   {
    "key": "sea",
    "label": "Sea level",
    "min": 0,
    "max": 1,
    "step": 0.01,
    "default": 0.5
   },
   {
    "key": "trees",
    "label": "Trees",
    "min": 0,
    "max": 1,
    "step": 0.01,
    "default": 0.75
   },
   {
    "key": "cave",
    "label": "Caves",
    "min": 0,
    "max": 1,
    "step": 0.01,
    "default": 0.4
   },
   {
    "key": "ore",
    "label": "Ore density",
    "min": 0,
    "max": 0.6,
    "step": 0.01,
    "default": 0.12
   },
   {
    "key": "glow",
    "label": "Ore glow",
    "min": 0,
    "max": 5,
    "step": 0.03,
    "default": 0.9
   },
   {
    "key": "core",
    "label": "Molten core",
    "min": 0,
    "max": 1,
    "step": 0.01,
    "default": 0.5
   },
   {
    "key": "texture",
    "label": "Texture grain",
    "min": 0,
    "max": 1,
    "step": 0.01,
    "default": 0.6
   },
   {
    "key": "light",
    "label": "Key light",
    "min": 0,
    "max": 3,
    "step": 0.015,
    "default": 1
   },
   {
    "key": "gain",
    "label": "Gain",
    "min": 0.05,
    "max": 5,
    "step": 0.05,
    "default": 1
   },
   {
    "key": "contrast",
    "label": "Contrast",
    "min": 0.15,
    "max": 10,
    "step": 0.05,
    "default": 1
   }
  ],
  "colors": [
   {
    "key": "grass",
    "label": "Grass",
    "default": "#6abe30"
   },
   {
    "key": "dirt",
    "label": "Mud",
    "default": "#6f4a2f"
   },
   {
    "key": "stone",
    "label": "Stone",
    "default": "#8a8a90"
   },
   {
    "key": "sand",
    "label": "Sand",
    "default": "#dbcf9c"
   },
   {
    "key": "water",
    "label": "Water",
    "default": "#2f66d0"
   },
   {
    "key": "leaf",
    "label": "Leaves",
    "default": "#3e8f27"
   },
   {
    "key": "ore",
    "label": "Ore",
    "default": "#4de3ff"
   },
   {
    "key": "lava",
    "label": "Lava",
    "default": "#ff7b26"
   }
  ],
  "statePresets": {
   "idle": {
    "spin": 0.22,
    "drift": 0.12,
    "season": 0.3,
    "shuffle": 0.8,
    "glow": 0.9,
    "core": 0.5,
    "gain": 1,
    "light": 1
   },
   "thinking": {
    "spin": 0.04,
    "drift": 1.7,
    "season": 1.8,
    "shuffle": 4.5,
    "glow": 1.3,
    "core": 0.35,
    "gain": 0.95,
    "light": 0.9
   },
   "speaking": {
    "spin": 0.85,
    "drift": 0.35,
    "season": 0.6,
    "shuffle": 1.6,
    "glow": 1.6,
    "core": 1,
    "gain": 1.1,
    "light": 1.15
   }
  },
  "stateColors": {}
 },
 {
  "id": "radar",
  "slug": "shdr-27",
  "label": "Radar",
  "tip": "Weather-radar mosaic of spiralling storm systems (Orbkit)",
  "frag": "\n#define VORTICES 6\n#define FBM3_OCT 4\n\n// Volume-reactive values, resolved once per fragment in main().\nfloat radarLoNow;\nfloat radarDensityNow;\n\n/*\n  3D value noise. The prelude's noise is 2D, and a 2D field wrapped onto\n  the ball has to be projected — and every projection either distorts\n  somewhere or seams somewhere, which is exactly what the roll dragged\n  into view. Evaluating the field ON the sphere's own points needs\n  nothing projected: the roll is just a rotation of the sample point.\n*/\nfloat hash3(vec3 p) {\n  return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453123);\n}\nfloat noise3(vec3 p) {\n  vec3 i = floor(p);\n  vec3 f = fract(p);\n  f = f * f * (3.0 - 2.0 * f);\n  float n000 = hash3(i);\n  float n100 = hash3(i + vec3(1.0, 0.0, 0.0));\n  float n010 = hash3(i + vec3(0.0, 1.0, 0.0));\n  float n110 = hash3(i + vec3(1.0, 1.0, 0.0));\n  float n001 = hash3(i + vec3(0.0, 0.0, 1.0));\n  float n101 = hash3(i + vec3(1.0, 0.0, 1.0));\n  float n011 = hash3(i + vec3(0.0, 1.0, 1.0));\n  float n111 = hash3(i + vec3(1.0, 1.0, 1.0));\n  return mix(\n    mix(mix(n000, n100, f.x), mix(n010, n110, f.x), f.y),\n    mix(mix(n001, n101, f.x), mix(n011, n111, f.x), f.y),\n    f.z\n  );\n}\nfloat fbm3(vec3 p) {\n  float v = 0.0;\n  float a = 0.5;\n  for (int i = 0; i < FBM3_OCT; i++) {\n    v += a * noise3(p);\n    p = p * 2.03 + vec3(11.7, 7.3, 3.1);\n    a *= 0.5;\n  }\n  return v;\n}\n\n// rotate v about the unit axis k by angle a (Rodrigues)\nvec3 rotateAbout(vec3 v, vec3 k, float a) {\n  float c = cos(a);\n  float s = sin(a);\n  return v * c + cross(k, v) * s + k * dot(k, v) * (1.0 - c);\n}\n\n// the precipitation intensity, 0..1, at a point of the unit sphere\nfloat intensity(vec3 sp, float t) {\n  vec3 q = sp;\n  /*\n    The vortices: hashed points on the sphere, each twisting the space\n    around itself — a rotation about the axis through it, by an angle\n    that falls off with the angular distance, alternating in sense. The\n    centres wander slowly so no spiral sits still.\n  */\n  for (int k = 0; k < VORTICES; k++) {\n    float fk = float(k);\n    vec3 c = normalize(vec3(\n      hash(vec2(fk * 3.7, 1.1)) - 0.5,\n      hash(vec2(fk * 5.9, 2.3)) - 0.5,\n      hash(vec2(fk * 7.1, 4.9)) - 0.5\n    ));\n    c = rotateAbout(c, vec3(0.0, 1.0, 0.0), sin(t * 0.09 + fk * 1.7) * 0.25);\n    float ang = acos(clamp(dot(q, c), -1.0, 1.0));\n    float fall = exp(-ang * ang / (uP_vortex * uP_vortex));\n    float a = uP_swirl * fall * (mod(fk, 2.0) < 0.5 ? 1.0 : -1.0);\n    q = rotateAbout(q, c, a);\n  }\n\n  // bend, then drift the noise through the twisted space\n  vec3 w = vec3(noise3(q * 1.3 + 2.1), noise3(q * 1.3 + 7.3), noise3(q * 1.3 + 4.4)) - 0.5;\n  q += w * uP_warp;\n  vec3 pq = q * uP_freq + vec3(t * 0.22, -t * 0.13, t * 0.07);\n\n  /*\n    Two scales multiplied, not added: a broad mask decides WHERE the storms\n    are, a finer field gives each one a core and ragged edges. Adding them\n    fills the whole sphere with mid-tones; multiplying leaves the calm\n    between systems genuinely empty and puts the peaks inside the cells,\n    which is what draws the concentric class rings.\n  */\n  float big = clamp((fbm3(pq) - 0.5) * 3.0 + 0.5, 0.0, 1.0);\n  float fine = clamp((fbm3(pq * 2.6 + 4.7) - 0.5) * 2.4 + 0.5, 0.0, 1.0);\n  float f = big * (0.55 + 0.45 * fine);\n\n  f = clamp((f - radarLoNow) / max(uP_hi - radarLoNow, 0.01), 0.0, 1.0);\n  // a response curve: the top classes are the rare peaks of a real map\n  return pow(f, uP_curve);\n}\n\nvoid main() {\n  // input lowers the window (more of the field reads as weather), output\n  // fills the dots in\n  radarLoNow = uP_lo - 0.08 * uInput;\n  radarDensityNow = uP_density * (1.0 + 0.5 * uOutput);\n\n  vec2 uv = orbUV();\n  float rd = length(uv);\n  float R = uP_radius;\n  float mask = smoothstep(0.012, -0.012, rd - R);\n\n  if (mask <= 0.0) {\n    gl_FragColor = vec4(0.0);\n    return;\n  }\n\n  vec2 pl = uv / R;\n  float r2 = dot(pl, pl);\n  float z = sqrt(max(1.0 - r2, 0.0));\n  vec3 n = vec3(pl, z);\n\n  float t = uP_speed; // integrated clock: the weather drifts\n\n  /*\n    The pixel grid lives on the UNROLLED dome: a stereographic wrap of the\n    front hemisphere as it faces the viewer, which compresses gently toward\n    the limb and never changes. The picture rolls underneath it — the\n    pixels are the screen, the weather is what is on it. Laying the grid on\n    the rolled dome instead put the projection's blow-up (the far side of\n    the ball) wherever the roll had turned it, and the cells smeared into\n    streaks there.\n  */\n  vec2 st = n.xy / (1.3 + n.z) * uP_scale;\n  vec2 g = st * uP_cells;\n  vec2 cell = floor(g);\n  vec2 fr = fract(g) - 0.5;\n\n  // the cell centre, back on the dome: invert the wrap, then roll it and\n  // read the field there — once per cell, so every dot is one flat colour\n  vec2 v = (cell + 0.5) / uP_cells / uP_scale;\n  float vv = dot(v, v);\n  float A = vv + 1.0;\n  float B = 2.6 * vv;\n  float C = 1.69 * vv - 1.0;\n  float zc = (-B + sqrt(max(B * B - 4.0 * A * C, 0.0))) / (2.0 * A);\n  vec3 nc = vec3(v * (1.3 + zc), zc);\n  float cr = cos(uP_spin);\n  float sr = sin(uP_spin);\n  vec3 spc = vec3(nc.x * cr - nc.z * sr, nc.y, nc.x * sr + nc.z * cr);\n\n  float f = intensity(spc, t);\n\n  // dither the class boundaries with a per-cell hash, then quantize into\n  // the legend's seven classes. The bands are NOT even: red is broad and\n  // green thin, as on the reference, and magenta is the rare peak.\n  float h = hash(cell + 11.7);\n  float fd = clamp(f + (h - 0.5) * uP_dither, 0.0, 1.0);\n  float cls = 0.0;\n  cls += step(0.10, fd);\n  cls += step(0.26, fd);\n  cls += step(0.38, fd);\n  cls += step(0.46, fd);\n  cls += step(0.78, fd);\n  cls += step(0.94, fd);\n\n  // dropout: density rises with the intensity; the hash re-rolls slowly\n  float frame = floor(uTime * uP_twinkle);\n  float roll = hash(cell + vec2(frame * 3.7, -frame * 1.3));\n  float density = mix(uP_sparse, 1.0, smoothstep(0.0, 0.6, f)) * radarDensityNow;\n  float keep = step(roll, density);\n\n  // the dot: a square inset in its cell\n  float dsq = max(abs(fr.x), abs(fr.y));\n  float dotMask = 1.0 - smoothstep(uP_dot - 0.06, uP_dot + 0.06, dsq);\n\n  // the class palette\n  vec3 ink = uC_c0;\n  ink = cls > 0.5 && cls < 1.5 ? uC_c1 : ink;\n  ink = cls > 1.5 && cls < 2.5 ? uC_c2 : ink;\n  ink = cls > 2.5 && cls < 3.5 ? uC_c3 : ink;\n  ink = cls > 3.5 && cls < 4.5 ? uC_c4 : ink;\n  ink = cls > 4.5 && cls < 5.5 ? uC_c5 : ink;\n  ink = cls > 5.5 ? uC_c6 : ink;\n\n  vec3 col = mix(uC_paper, ink, dotMask * keep);\n\n  // paper grain, so the flats are not dead\n  col *= 1.0 + (hash(floor(gl_FragCoord.xy / 2.0) + frame) - 0.5) * uP_grain;\n\n  // dome shading keeps the ball a ball under the mosaic\n  float lambert = clamp(dot(n, normalize(vec3(-0.45, 0.55, 0.7))), 0.0, 1.0);\n  col *= 1.0 - uP_light * (1.0 - lambert);\n  float fres = pow(1.0 - z, 3.0);\n  col = mix(col, uC_c0, fres * uP_rim);\n\n  // Surface orb bounded by a mask: alpha IS coverage, so premultiply — the\n  // opposite convention from the emissive orbs (see shdr-31).\n  float a = mask;\n  gl_FragColor = vec4(max(col, vec3(0.0)) * a, a);\n}\n",
  "params": [
   {
    "key": "speed",
    "label": "Front speed",
    "min": 0.015,
    "max": 10,
    "step": 0.05,
    "default": 0.6,
    "integrate": true
   },
   {
    "key": "spin",
    "label": "Roll",
    "min": 0,
    "max": 5,
    "step": 0.03,
    "default": 0.04,
    "integrate": true
   },
   {
    "key": "radius",
    "label": "Radius",
    "min": 0.15,
    "max": 3,
    "step": 0.015,
    "default": 0.9
   },
   {
    "key": "scale",
    "label": "Grid zoom",
    "min": 0.3,
    "max": 8,
    "step": 0.05,
    "default": 2.4
   },
   {
    "key": "cells",
    "label": "Grid",
    "min": 8,
    "max": 120,
    "step": 1,
    "default": 34
   },
   {
    "key": "dot",
    "label": "Dot size",
    "min": 0.1,
    "max": 0.5,
    "step": 0.01,
    "default": 0.36
   },
   {
    "key": "swirl",
    "label": "Swirl",
    "min": 0,
    "max": 8,
    "step": 0.05,
    "default": 1.5
   },
   {
    "key": "vortex",
    "label": "Vortex size",
    "min": 0.1,
    "max": 2,
    "step": 0.01,
    "default": 0.45
   },
   {
    "key": "freq",
    "label": "Storm scale",
    "min": 0.2,
    "max": 8,
    "step": 0.05,
    "default": 1.6
   },
   {
    "key": "warp",
    "label": "Bend",
    "min": 0,
    "max": 3,
    "step": 0.02,
    "default": 0.5
   },
   {
    "key": "lo",
    "label": "Quiet threshold",
    "min": 0,
    "max": 1,
    "step": 0.005,
    "default": 0.12
   },
   {
    "key": "hi",
    "label": "Peak threshold",
    "min": 0,
    "max": 1,
    "step": 0.005,
    "default": 0.82
   },
   {
    "key": "curve",
    "label": "Response curve",
    "min": 0.5,
    "max": 4,
    "step": 0.05,
    "default": 1.4
   },
   {
    "key": "dither",
    "label": "Class dither",
    "min": 0,
    "max": 0.6,
    "step": 0.005,
    "default": 0.12
   },
   {
    "key": "sparse",
    "label": "Quiet density",
    "min": 0,
    "max": 1,
    "step": 0.01,
    "default": 0.16
   },
   {
    "key": "density",
    "label": "Fill",
    "min": 0,
    "max": 1.5,
    "step": 0.01,
    "default": 1
   },
   {
    "key": "twinkle",
    "label": "Twinkle rate",
    "min": 0,
    "max": 30,
    "step": 0.5,
    "default": 3
   },
   {
    "key": "grain",
    "label": "Paper grain",
    "min": 0,
    "max": 1,
    "step": 0.01,
    "default": 0.1
   },
   {
    "key": "light",
    "label": "Key light",
    "min": 0,
    "max": 1,
    "step": 0.01,
    "default": 0.18
   },
   {
    "key": "rim",
    "label": "Rim",
    "min": 0,
    "max": 1,
    "step": 0.01,
    "default": 0.35
   }
  ],
  "colors": [
   {
    "key": "paper",
    "label": "Paper",
    "default": "#efe9dc"
   },
   {
    "key": "c0",
    "label": "Quiet",
    "default": "#a9a9a6"
   },
   {
    "key": "c1",
    "label": "Class 1",
    "default": "#2e5df0"
   },
   {
    "key": "c2",
    "label": "Class 2",
    "default": "#38d9ec"
   },
   {
    "key": "c3",
    "label": "Class 3",
    "default": "#22c35c"
   },
   {
    "key": "c4",
    "label": "Class 4",
    "default": "#e8322a"
   },
   {
    "key": "c5",
    "label": "Class 5",
    "default": "#f5d020"
   },
   {
    "key": "c6",
    "label": "Peak",
    "default": "#e030c0"
   }
  ],
  "statePresets": {
   "idle": {
    "speed": 1,
    "spin": 0.27,
    "lo": 0.12,
    "hi": 0.82,
    "curve": 1.4,
    "sparse": 0.16,
    "density": 1,
    "twinkle": 3,
    "warp": 0.5,
    "swirl": 1.5,
    "dither": 0.12
   },
   "thinking": {
    "speed": 2.4,
    "spin": 0.51,
    "lo": 0,
    "hi": 0.545,
    "curve": 1.7,
    "sparse": 0.22,
    "density": 0.9,
    "twinkle": 12,
    "freq": 5.2,
    "warp": 1.06,
    "swirl": 4,
    "dither": 0.18
   },
   "speaking": {
    "speed": 6.5,
    "spin": 0.51,
    "lo": 0,
    "hi": 0.8,
    "curve": 1.3,
    "sparse": 0.22,
    "density": 1.15,
    "twinkle": 5,
    "warp": 0.45,
    "swirl": 2,
    "grain": 0.35,
    "dither": 0.1
   }
  },
  "stateColors": {
   "idle": {
    "paper": "#efe9dc"
   },
   "thinking": {
    "paper": "#e6e9ee"
   },
   "speaking": {
    "paper": "#f5e6d0"
   }
  }
 },
 {
  "id": "droste",
  "slug": "shdr-30",
  "label": "Droste",
  "tip": "A flower meadow folding into itself forever (Orbkit)",
  "frag": "\n#define AA 2\n\n// Volume-reactive values, resolved once per fragment in main().\nfloat drosteHaze;\nfloat drosteCloud;\nfloat drosteBloom;\n\n/*\n  Arc length around the unit square, in [0,8), counter-clockwise from the\n  bottom-right corner — two units per face. Continuous everywhere except\n  its single wrap, which lands on a corner.\n*/\nfloat squareArc(vec2 q) {\n  if (abs(q.x) >= abs(q.y)) {\n    if (q.x > 0.0) return q.y + 1.0;\n    return 5.0 - q.y;\n  }\n  if (q.y > 0.0) return 3.0 - q.x;\n  return 7.0 + q.x;\n}\n\n/*\n  Flower colour by hash: mostly white daisies, then the planted warm, then\n  the cornflower blues — which reuse the SKY colour rather than adding a\n  sixth stop, because that is what keeps them reading as part of the same\n  picture instead of as confetti thrown over it.\n*/\nvec3 drosteFlower(float h) {\n  vec3 c = uC_cloud;\n  c = mix(c, uC_bloom, step(0.52, h));\n  c = mix(c, uC_sky, step(0.86, h));\n  return c;\n}\n\nvec3 drosteRender(vec2 fragCoord) {\n  vec2 uv = (2.0 * fragCoord - uRes) / min(uRes.x, uRes.y);\n  float R = max(uP_radius, 0.001);\n\n  // the dome: the front hemisphere of a unit ball, in screen space\n  vec2 pl = uv / R;\n  float z = sqrt(max(1.0 - dot(pl, pl), 0.0));\n\n  float fall = uP_fall;   // integrated clock: the flight inward\n  float drift = uP_drift; // integrated clock: weather\n\n  /*\n    The frame tilt is a STATIC angle, not an integrated clock like the roll\n    every other orb here gets. Those clocks seed at a random phase per\n    mount, which is exactly right for a field with no preferred direction\n    and exactly wrong for a picture: it lands the sky down one side of the\n    ball and the meadow up the other. This one has an up.\n  */\n  float sw = uP_tilt;\n\n  // stereographic wrap — the tunnel is inside the ball, and compresses\n  // toward the limb the way a texture on a sphere does\n  vec2 p = pl / (z + 1.0 + uP_bulge) * uP_scale;\n  p = mat2(cos(sw), -sin(sw), sin(sw), cos(sw)) * p;\n\n  /*\n    The Chebyshev norm makes the level sets SQUARES. The floor on it is\n    what keeps the logarithm finite at the dead centre; the haze below\n    covers that last pixel anyway.\n  */\n  float m = max(max(abs(p.x), abs(p.y)), 0.002);\n\n  float K = max(uP_ratio, 1.05);\n  float L = log2(m) / log2(K) + fall;\n\n  vec2 q = p / m;                 // direction, on the unit square boundary\n  float sm = pow(K, fract(L));    // this fragment's radius in base-frame units\n  vec2 P = q * sm;                // where it lands in the base picture\n\n  float Yn = P.y / K;             // picture height, about -1 at the bottom edge\n  float arc = squareArc(q);       // distance around the frame\n\n  // ---- sky -----------------------------------------------------------\n  vec3 col = mix(uC_sky * 0.72, uC_sky, clamp(Yn * 1.3, 0.0, 1.0));\n\n  /*\n    Cloud and land are both read in BASE-PICTURE coordinates, so every\n    frame carries the same weather at its own scale — which is the whole\n    point of a picture that contains itself.\n  */\n  float skyMask = smoothstep(uP_horizon - 0.3, uP_horizon + 0.2, Yn);\n  float cl = fbm(P * uP_cloudScale + vec2(drift, drift * 0.3));\n  cl = smoothstep(drosteCloud, drosteCloud + 0.16, cl);\n  col = mix(col, uC_cloud, cl * (0.2 + 0.8 * skyMask));\n\n  // ---- land ----------------------------------------------------------\n  /*\n    The smear. Sampled on (distance around the frame, frame index) with a\n    low frequency on the second axis, so features run LONG in the\n    direction the recursion stretches them — the streaked walls of the\n    reference, straight out of the geometry.\n  */\n  float streak = fbm(vec2(arc * uP_streakFreq, L * uP_streakRad));\n\n  vec3 land = mix(uC_canopy, uC_meadow, smoothstep(0.02, -0.62, Yn));\n  land *= 0.42 + 1.25 * streak;\n\n  // water: the low ground holds it where the streak field pools\n  float water = smoothstep(0.42, 0.16, streak) * smoothstep(0.05, -0.3, Yn);\n  land = mix(land, uC_water, water * uP_water);\n\n  /*\n    Flowers, hashed one to a cell on the same (around, index) grid, jittered\n    inside it. Densest low in the picture and gone by the horizon.\n  */\n  vec2 fg = vec2(arc * uP_flowerScale, L * uP_flowerScale * 0.3);\n  vec2 fc = floor(fg);\n  vec2 ff = fract(fg) - 0.5;\n  vec2 dcv = ff - (vec2(hash(fc + 3.7), hash(fc + 19.1)) - 0.5) * 0.6;\n  float petal = smoothstep(uP_flowerSize, uP_flowerSize * 0.35, length(dcv));\n  float present = step(1.0 - drosteBloom, hash(fc + 51.3));\n  float meadow = smoothstep(0.13, -0.38, Yn);\n  land = mix(land, drosteFlower(hash(fc + 7.9)), petal * present * meadow);\n\n  float landMask = 1.0 - smoothstep(uP_horizon - 0.12, uP_horizon + 0.16, Yn);\n  col = mix(col, land, landMask);\n\n  /*\n    The picture's own edge. Darkening across the frame and resetting hard\n    at its boundary is not an artefact to smooth away — it draws the\n    nested borders the reference is built out of.\n  */\n  col *= mix(1.0, uP_frameShade, fract(L));\n\n  /*\n    Aerial perspective, from the SCREEN radius. Every frame has the same\n    fractional part, so depth cannot come from inside a frame — it has to\n    come from how far in the fragment sits. This is what makes the middle\n    read as far away instead of merely small.\n  */\n  float deep = 1.0 - smoothstep(0.0, uP_hazeRange, m);\n  col = mix(col, uC_sky, deep * drosteHaze);\n\n  col = pow(max(col, vec3(0.0)), vec3(uP_contrast)) * uP_gain;\n\n  float lum = dot(col, vec3(0.299, 0.587, 0.114));\n  col = mix(vec3(lum), col, uP_saturation);\n\n  // dome shading, kept light — this is a window, not a lit surface\n  vec3 n = vec3(pl, z);\n  float lambert = clamp(dot(n, normalize(vec3(-0.45, 0.55, 0.72))), 0.0, 1.0);\n  col *= 0.72 + uP_light * lambert;\n\n  // the glass: a strong fresnel is what turns a picture into a sphere\n  // with a world inside it\n  float fres = 1.0 - z;\n  fres = fres * fres * fres;\n  col += uC_sheen * uP_rim * fres;\n\n  return col;\n}\n\nvoid main() {\n  // Volume coupling: the user's voice thickens the weather, the agent's\n  // clears the haze and brings the meadow into flower.\n  drosteCloud = clamp(uP_cloudCover - 0.12 * uInput, 0.02, 0.98);\n  drosteHaze = uP_haze * (1.0 - 0.25 * uOutput);\n  drosteBloom = clamp(uP_flowerDensity * (1.0 + 0.5 * uOutput), 0.0, 1.0);\n\n  vec2 uv = orbUV();\n  float mask = smoothstep(0.012, -0.012, length(uv) - max(uP_radius, 0.001));\n\n  // Two fbm evaluations and a flower grid per sample — none of it worth\n  // paying for outside the silhouette.\n  if (mask <= 0.0) {\n    gl_FragColor = vec4(0.0);\n    return;\n  }\n\n  vec3 col = vec3(0.0);\n#if AA > 1\n  for (int mx = 0; mx < AA; mx++) {\n    for (int my = 0; my < AA; my++) {\n      vec2 off = (vec2(float(mx), float(my)) + 0.5) / float(AA) - 0.5;\n      col += drosteRender(gl_FragCoord.xy + off);\n    }\n  }\n  col /= float(AA * AA);\n#else\n  col = drosteRender(gl_FragCoord.xy);\n#endif\n\n  // Surface orb bounded by a mask: alpha IS coverage, so premultiply — the\n  // opposite convention from the emissive orbs (see shdr-31).\n  float a = mask;\n  gl_FragColor = vec4(max(col, vec3(0.0)) * a, a);\n}\n",
  "params": [
   {
    "key": "fall",
    "label": "Fall speed",
    "min": 0,
    "max": 4,
    "step": 0.01,
    "default": 0.12,
    "integrate": true
   },
   {
    "key": "tilt",
    "label": "Frame tilt",
    "min": -1.6,
    "max": 1.6,
    "step": 0.01,
    "default": 0
   },
   {
    "key": "drift",
    "label": "Weather drift",
    "min": 0,
    "max": 4,
    "step": 0.02,
    "default": 0.2,
    "integrate": true
   },
   {
    "key": "radius",
    "label": "Radius",
    "min": 0.15,
    "max": 3,
    "step": 0.015,
    "default": 0.9
   },
   {
    "key": "scale",
    "label": "Tunnel scale",
    "min": 0.3,
    "max": 20,
    "step": 0.1,
    "default": 4.5
   },
   {
    "key": "bulge",
    "label": "Dome bulge",
    "min": 0,
    "max": 4,
    "step": 0.02,
    "default": 0.25
   },
   {
    "key": "ratio",
    "label": "Frame ratio",
    "min": 1.1,
    "max": 6,
    "step": 0.02,
    "default": 1.8
   },
   {
    "key": "horizon",
    "label": "Horizon",
    "min": -0.9,
    "max": 0.9,
    "step": 0.01,
    "default": 0.14
   },
   {
    "key": "cloudScale",
    "label": "Cloud scale",
    "min": 0.1,
    "max": 8,
    "step": 0.05,
    "default": 1.6
   },
   {
    "key": "cloudCover",
    "label": "Cloud cover",
    "min": 0.02,
    "max": 0.98,
    "step": 0.01,
    "default": 0.46
   },
   {
    "key": "streakFreq",
    "label": "Wall detail",
    "min": 0.2,
    "max": 20,
    "step": 0.1,
    "default": 5
   },
   {
    "key": "streakRad",
    "label": "Smear",
    "min": 0.02,
    "max": 4,
    "step": 0.02,
    "default": 0.5
   },
   {
    "key": "water",
    "label": "Water",
    "min": 0,
    "max": 1,
    "step": 0.01,
    "default": 0.7
   },
   {
    "key": "flowerScale",
    "label": "Flower scale",
    "min": 2,
    "max": 120,
    "step": 1,
    "default": 44
   },
   {
    "key": "flowerDensity",
    "label": "Flower density",
    "min": 0,
    "max": 1,
    "step": 0.01,
    "default": 0.55
   },
   {
    "key": "flowerSize",
    "label": "Flower size",
    "min": 0.05,
    "max": 0.6,
    "step": 0.01,
    "default": 0.26
   },
   {
    "key": "frameShade",
    "label": "Frame shading",
    "min": 0.2,
    "max": 1.4,
    "step": 0.01,
    "default": 0.62
   },
   {
    "key": "haze",
    "label": "Aerial haze",
    "min": 0,
    "max": 1,
    "step": 0.01,
    "default": 0.85
   },
   {
    "key": "hazeRange",
    "label": "Haze reach",
    "min": 0.005,
    "max": 1.5,
    "step": 0.005,
    "default": 0.09
   },
   {
    "key": "gain",
    "label": "Brightness",
    "min": 0.05,
    "max": 4,
    "step": 0.02,
    "default": 1.05
   },
   {
    "key": "contrast",
    "label": "Contrast",
    "min": 0.15,
    "max": 10,
    "step": 0.05,
    "default": 1.05
   },
   {
    "key": "saturation",
    "label": "Saturation",
    "min": 0,
    "max": 4,
    "step": 0.02,
    "default": 1.1
   },
   {
    "key": "light",
    "label": "Key light",
    "min": 0,
    "max": 3,
    "step": 0.015,
    "default": 0.35
   },
   {
    "key": "rim",
    "label": "Rim sheen",
    "min": 0,
    "max": 3,
    "step": 0.015,
    "default": 0.55
   }
  ],
  "colors": [
   {
    "key": "sky",
    "label": "Sky",
    "default": "#4a92e0"
   },
   {
    "key": "cloud",
    "label": "Cloud",
    "default": "#f7fbff"
   },
   {
    "key": "canopy",
    "label": "Canopy",
    "default": "#12401f"
   },
   {
    "key": "meadow",
    "label": "Meadow",
    "default": "#5aa63a"
   },
   {
    "key": "water",
    "label": "Water",
    "default": "#156f6a"
   },
   {
    "key": "bloom",
    "label": "Bloom",
    "default": "#ff6a3a"
   },
   {
    "key": "sheen",
    "label": "Sheen",
    "default": "#cfe6ff"
   }
  ],
  "statePresets": {
   "idle": {
    "fall": 0.12,
    "drift": 0.2,
    "bulge": 0.2,
    "ratio": 3.06,
    "horizon": -0.11,
    "cloudScale": 1.2,
    "cloudCover": 0.42,
    "streakFreq": 2.9,
    "streakRad": 0.54,
    "water": 0,
    "flowerScale": 24,
    "flowerDensity": 0.27,
    "flowerSize": 0.43,
    "haze": 0.8,
    "hazeRange": 0.09,
    "gain": 1.38,
    "saturation": 1.56,
    "light": 0.345,
    "rim": 0.555
   },
   "thinking": {
    "fall": 0.6,
    "drift": 0.5,
    "haze": 1,
    "hazeRange": 0.3,
    "cloudCover": 0.3,
    "flowerDensity": 0.28,
    "gain": 1.42,
    "contrast": 1.45,
    "saturation": 2,
    "light": 0.96
   },
   "speaking": {
    "fall": 1.47,
    "tilt": 0.03,
    "drift": 1.54,
    "scale": 8.7,
    "horizon": 0.03,
    "cloudScale": 3.65,
    "cloudCover": 0.44,
    "streakFreq": 11,
    "streakRad": 1.48,
    "flowerScale": 32,
    "flowerDensity": 0.95,
    "haze": 0.38,
    "hazeRange": 0.315,
    "gain": 1.36,
    "contrast": 1.45,
    "saturation": 2.32,
    "light": 0.57
   }
  },
  "stateColors": {
   "idle": {
    "sky": "#4a92e0",
    "cloud": "#f7fbff",
    "canopy": "#12401f",
    "meadow": "#5aa63a",
    "water": "#156f6a",
    "bloom": "#ff6a3a",
    "sheen": "#cfe6ff"
   },
   "thinking": {
    "sky": "#3f6fa8",
    "cloud": "#dde8f4",
    "canopy": "#0e2c2e",
    "meadow": "#3f7f5c",
    "water": "#12525f",
    "bloom": "#7d8cff",
    "sheen": "#b6cdf0"
   },
   "speaking": {
    "sky": "#6fb0ec",
    "cloud": "#fff6e8",
    "canopy": "#204a16",
    "meadow": "#7cc23f",
    "water": "#1d8a76",
    "bloom": "#ffb02e",
    "sheen": "#ffe3c4"
   }
  }
 },
 {
  "id": "galaxy",
  "slug": "shdr-32",
  "label": "Galaxy",
  "tip": "Spiral galaxy of gas and dust marched inside the ball (Orbkit)",
  "frag": "\n#define STEPS 56\n#define TURB_OCT 4\n\n// Volume-reactive values, resolved once per fragment in main().\nfloat galDensity;\nfloat galCore;\nfloat galFalloff;\n\n/*\n  The galactic density at a point in the galaxy's own frame: the disc lies\n  in xz, the normal is y. Returns the density; writes the arm weight and the\n  cylindrical radius for the colour.\n*/\nfloat galaxy(vec3 p, float t, out float arm, out float rho) {\n  rho = length(p.xz);\n  float h = p.y;\n  // atan(0, 0) is undefined; the exact axis is all bulge anyway\n  float phi = rho > 1e-4 ? atan(p.z, p.x) : 0.0;\n  float lr = log(max(rho, 0.02));\n  float armPhase = phi * uP_arms - uP_wind * lr;\n\n  // feedback curl turbulence, shared phase\n  vec3 q = p * uP_turbScale;\n  float f = 1.0;\n  for (int k = 0; k < TURB_OCT; k++) {\n    q += cos(q.yzx * f + t) / f;\n    f *= 1.9;\n  }\n  float n = (sin(q.x) + sin(q.y) + sin(q.z)) / 3.0 * 0.5 + 0.5;\n  float clump = smoothstep(uP_threshold, 1.0, n);\n\n  arm = 0.5 + 0.5 * cos(armPhase + (n - 0.5) * uP_ragged);\n  arm = pow(arm, uP_armSharp);\n\n  float scaleH = uP_thick * (0.12 + rho);\n  float disc = exp(-rho * galFalloff) * exp(-abs(h) / scaleH);\n  float bulge = exp(-dot(p, p) * uP_bulge);\n\n  float dens = disc * (0.08 + 1.6 * arm) * (0.25 + 0.75 * clump) + bulge * galCore;\n  return dens * galDensity;\n}\n\n/*\n  One lattice of hashed stars. Each cell either carries a star or not, at a\n  hashed position, with its own twinkle rate; the 3x3 neighbourhood is\n  gathered so a star near a cell wall is not clipped.\n*/\nfloat starField(vec2 p, float density, float size, float twinkleT) {\n  vec2 id = floor(p);\n  vec2 f = fract(p);\n  float acc = 0.0;\n  for (int j = -1; j <= 1; j++) {\n    for (int i = -1; i <= 1; i++) {\n      vec2 o = vec2(float(i), float(j));\n      vec2 cid = id + o;\n      float h = hash(cid);\n      if (h > density) continue;\n      vec2 sp = o + vec2(hash(cid + 1.3), hash(cid + 2.7));\n      float dd = length(f - sp);\n      float tw = 0.55 + 0.45 * sin(twinkleT * (1.5 + 5.0 * hash(cid + 5.1)) + h * 40.0);\n      float sz = size * (0.5 + 1.2 * hash(cid + 8.9) * hash(cid + 8.9));\n      acc += tw * exp(-dd * dd / (sz * sz)) * (0.4 + 0.6 * h / max(density, 0.001));\n    }\n  }\n  return acc;\n}\n\nvec4 galaxyRender(vec2 fragCoord) {\n  vec2 uv = (2.0 * fragCoord - uRes) / min(uRes.x, uRes.y);\n  vec3 ro = vec3(0.0, 0.0, uP_camDist);\n  vec3 rd = normalize(vec3(uv, -uP_focal));\n\n  float t = uP_churn; // integrated clock: the turbulence boils\n  float spin = uP_spin; // integrated clock: the disc turns\n\n  // the galaxy frame: tip about x by the tilt, then turn about the disc's\n  // own normal\n  float ct = cos(uP_tilt);\n  float st = sin(uP_tilt);\n  float cs = cos(spin);\n  float sn = sin(spin);\n\n  vec3 acc = vec3(0.0);\n  vec3 T = vec3(1.0);\n  // extinction weighted to blue, so thick gas reddens what is behind it\n  vec3 absorb = vec3(0.7, 1.0, 1.5) * uP_absorb;\n\n  // march only the span the envelope can light\n  float z = max(uP_camDist - uP_envRadius * 1.05, 0.0);\n  float zEnd = uP_camDist + uP_envRadius * 1.05;\n  float dt = (zEnd - z) / float(STEPS);\n  // a hashed start offset per pixel hides the step banding\n  z += dt * hash(fragCoord * 0.37);\n\n  for (int i = 0; i < STEPS; i++) {\n    vec3 p = ro + rd * z;\n\n    // envelope: nothing outside the ball contributes\n    float env = 1.0 - smoothstep(uP_envRadius * 0.92, uP_envRadius, length(p));\n    if (env > 0.001) {\n      // into the galaxy frame\n      vec3 g = vec3(p.x, p.y * ct - p.z * st, p.y * st + p.z * ct);\n      g = vec3(g.x * cs - g.z * sn, g.y, g.x * sn + g.z * cs);\n\n      float arm = 0.0;\n      float rho = 0.0;\n      float d = galaxy(g / uP_envRadius, t, arm, rho) * env;\n\n      // the colour ramp, keyed to radius from the core\n      vec3 ramp = mix(uC_inner, uC_outer, smoothstep(0.12, uP_hueReach, rho));\n      float coreW = exp(-rho * rho * uP_bulge * 0.6);\n      vec3 emit = mix(ramp, uC_core, coreW) * (0.6 + 0.6 * arm);\n\n      acc += T * d * emit * dt;\n      T *= exp(-d * absorb * dt);\n    }\n\n    z += dt;\n    if (T.g < 0.004 || z > zEnd) break;\n  }\n\n  return vec4(acc, 1.0 - T.g);\n}\n\nvoid main() {\n  // The beat: one wave on the core-beat clock, shared by the core flare and\n  // the disc's breathing. Both depths are amplitudes, so they stage cleanly.\n  float wave = 0.5 + 0.5 * cos(uP_beat);\n  galDensity = uP_density * (1.0 + 0.35 * uInput);\n  galCore = uP_core * (1.0 + 0.7 * uOutput) * (1.0 + uP_pulse * wave);\n  // breathing: the disc's falloff relaxes on the wave, so the whole disc\n  // swells outward and draws back — a smooth exponential, safe to sweep\n  galFalloff = uP_falloff / (1.0 + uP_breathe * wave);\n\n  vec4 acc = galaxyRender(gl_FragCoord.xy);\n\n  /*\n    Stars, at the ray's exact hit with the galactic plane. The plane is the\n    tilted xz-plane through the origin; its world normal is the tilted y.\n    The lattice lives in the disc's own turning frame, so the stars turn\n    with the gas, and the march's transmittance dims them through the dust.\n  */\n  {\n    vec3 ro = vec3(0.0, 0.0, uP_camDist);\n    vec3 rd = normalize(vec3(orbUV(), -uP_focal));\n    float ct = cos(uP_tilt);\n    float st = sin(uP_tilt);\n    vec3 N = vec3(0.0, ct, st);\n    float denom = dot(N, rd);\n    if (abs(denom) > 1e-4) {\n      float th = -dot(N, ro) / denom;\n      vec3 q = ro + rd * th;\n      if (th > 0.0 && dot(q, q) < uP_envRadius * uP_envRadius * 0.9) {\n        vec3 g = vec3(q.x, q.y * ct - q.z * st, q.y * st + q.z * ct) / uP_envRadius;\n        float cs = cos(uP_spin);\n        float sn = sin(uP_spin);\n        vec2 gp = vec2(g.x * cs - g.z * sn, g.x * sn + g.z * cs);\n        float rho = length(gp);\n        float phi = rho > 1e-4 ? atan(gp.y, gp.x) : 0.0;\n        float armW = 0.5 + 0.5 * cos(phi * uP_arms - uP_wind * log(max(rho, 0.02)));\n        float sf = starField(gp * uP_starScale, uP_starDensity * (0.3 + 0.7 * armW), 0.12, uP_twinkle);\n        float veil = 1.0 - acc.a; // what the march let through\n        acc.rgb += vec3(1.0, 0.97, 0.9) * sf * uP_stars * exp(-rho * 1.5) * (0.25 + 0.75 * veil);\n      }\n    }\n  }\n\n  // tanh tone map per channel, tunable knee\n  vec3 col = tanh3(acc.rgb / max(uP_exposure, 0.01));\n  col = pow(clamp(col, 0.0, 1.0), vec3(uP_contrast));\n\n  // saturation about luminance, then the tint\n  float lum = dot(col, vec3(0.299, 0.587, 0.114));\n  col = mix(vec3(lum), col, uP_saturation);\n  col *= uC_tint;\n\n  // alpha from the brightest channel — emitted light (see shdr-18)\n  float peak = max(col.r, max(col.g, col.b));\n  float a = clamp(peak * uP_alphaGain, 0.0, 1.0);\n\n  // the night behind: a fill so the ball is a solid sphere, not a cut-out\n  col += uC_deep * uP_fill;\n  a = max(a, uP_fill);\n\n  // Analytic silhouette — identical construction to shdr-01: exact\n  // ray-to-centre distance against the radius, colour AND alpha.\n  vec3 mrd = normalize(vec3(orbUV(), -uP_focal));\n  float closest = length(cross(vec3(0.0, 0.0, uP_camDist), mrd));\n  float band = mix(0.35, 0.012, clamp(uP_edge, 0.0, 1.0));\n  float mask = 1.0 - smoothstep(uP_envRadius * (1.0 - band), uP_envRadius * 1.005, closest);\n  col *= mask;\n  a *= mask;\n\n  // a fresnel rim on the glass, inside the mask\n  float fres = smoothstep(uP_envRadius * 0.7, uP_envRadius, closest);\n  col += uC_rim * uP_rim * fres * fres * mask;\n\n  // safety taper at the frame boundary — colour as well as alpha\n  float r2d = length(orbUV());\n  float fade = 1.0 - smoothstep(uP_edgeFade, 1.0, r2d);\n  col *= fade;\n  a *= fade;\n\n  // Emitted light, so rgb is already premultiplied — do NOT scale by alpha\n  // again (see the same note in shdr-31).\n  gl_FragColor = vec4(col, a);\n}\n",
  "params": [
   {
    "key": "spin",
    "label": "Disc turn",
    "min": 0,
    "max": 3,
    "step": 0.01,
    "default": 0.06,
    "integrate": true
   },
   {
    "key": "churn",
    "label": "Gas churn",
    "min": 0,
    "max": 5,
    "step": 0.02,
    "default": 0.25,
    "integrate": true
   },
   {
    "key": "beat",
    "label": "Core beat",
    "min": 0,
    "max": 12,
    "step": 0.05,
    "default": 0.8,
    "integrate": true
   },
   {
    "key": "twinkle",
    "label": "Twinkle rate",
    "min": 0,
    "max": 12,
    "step": 0.05,
    "default": 1.2,
    "integrate": true
   },
   {
    "key": "camDist",
    "label": "Camera distance",
    "min": 1,
    "max": 50,
    "step": 0.3,
    "default": 7
   },
   {
    "key": "focal",
    "label": "Lens",
    "min": 0.15,
    "max": 15,
    "step": 0.05,
    "default": 2.25
   },
   {
    "key": "envRadius",
    "label": "Envelope radius",
    "min": 0.15,
    "max": 15,
    "step": 0.1,
    "default": 2.6
   },
   {
    "key": "tilt",
    "label": "Tilt (0 edge-on)",
    "min": 0,
    "max": 1.5,
    "step": 0.01,
    "default": 0.85
   },
   {
    "key": "arms",
    "label": "Arm count",
    "min": 1,
    "max": 6,
    "step": 1,
    "default": 2
   },
   {
    "key": "wind",
    "label": "Arm winding",
    "min": 0,
    "max": 8,
    "step": 0.05,
    "default": 3.4
   },
   {
    "key": "ragged",
    "label": "Arm fray",
    "min": 0,
    "max": 12,
    "step": 0.05,
    "default": 3
   },
   {
    "key": "armSharp",
    "label": "Arm sharpness",
    "min": 0.3,
    "max": 8,
    "step": 0.05,
    "default": 2.2
   },
   {
    "key": "falloff",
    "label": "Disc falloff",
    "min": 0.3,
    "max": 12,
    "step": 0.05,
    "default": 1.7
   },
   {
    "key": "thick",
    "label": "Disc thickness",
    "min": 0.01,
    "max": 1,
    "step": 0.005,
    "default": 0.035
   },
   {
    "key": "bulge",
    "label": "Core tightness",
    "min": 2,
    "max": 200,
    "step": 1,
    "default": 40
   },
   {
    "key": "core",
    "label": "Core density",
    "min": 0,
    "max": 20,
    "step": 0.1,
    "default": 5
   },
   {
    "key": "turbScale",
    "label": "Turbulence scale",
    "min": 0.5,
    "max": 30,
    "step": 0.1,
    "default": 9
   },
   {
    "key": "threshold",
    "label": "Clumping",
    "min": 0,
    "max": 1,
    "step": 0.01,
    "default": 0.35
   },
   {
    "key": "density",
    "label": "Gas density",
    "min": 0.1,
    "max": 40,
    "step": 0.1,
    "default": 14
   },
   {
    "key": "absorb",
    "label": "Dust absorption",
    "min": 0,
    "max": 20,
    "step": 0.1,
    "default": 3.5
   },
   {
    "key": "stars",
    "label": "Stars",
    "min": 0,
    "max": 10,
    "step": 0.05,
    "default": 1.2
   },
   {
    "key": "starDensity",
    "label": "Star density",
    "min": 0,
    "max": 1,
    "step": 0.01,
    "default": 0.5
   },
   {
    "key": "starScale",
    "label": "Star scale",
    "min": 5,
    "max": 200,
    "step": 1,
    "default": 48
   },
   {
    "key": "hueReach",
    "label": "Hue reach",
    "min": 0.15,
    "max": 1.5,
    "step": 0.01,
    "default": 0.6
   },
   {
    "key": "pulse",
    "label": "Beat depth",
    "min": 0,
    "max": 3,
    "step": 0.01,
    "default": 0.2
   },
   {
    "key": "breathe",
    "label": "Disc breathing",
    "min": 0,
    "max": 2,
    "step": 0.01,
    "default": 0
   },
   {
    "key": "exposure",
    "label": "Exposure",
    "min": 0.05,
    "max": 50,
    "step": 0.05,
    "default": 1.1
   },
   {
    "key": "contrast",
    "label": "Contrast",
    "min": 0.15,
    "max": 6,
    "step": 0.05,
    "default": 1.15
   },
   {
    "key": "saturation",
    "label": "Saturation",
    "min": 0,
    "max": 4,
    "step": 0.02,
    "default": 1.35
   },
   {
    "key": "alphaGain",
    "label": "Alpha gain",
    "min": 0.05,
    "max": 15,
    "step": 0.1,
    "default": 2
   },
   {
    "key": "fill",
    "label": "Night fill",
    "min": 0,
    "max": 1,
    "step": 0.01,
    "default": 0.85
   },
   {
    "key": "rim",
    "label": "Rim light",
    "min": 0,
    "max": 3,
    "step": 0.015,
    "default": 0.35
   },
   {
    "key": "edge",
    "label": "Edge sharpness",
    "min": 0,
    "max": 1,
    "step": 0.01,
    "default": 1
   },
   {
    "key": "edgeFade",
    "label": "Halo falloff",
    "min": 0.1,
    "max": 3,
    "step": 0.015,
    "default": 0.98
   }
  ],
  "colors": [
   {
    "key": "tint",
    "label": "Tint",
    "default": "#ffffff"
   },
   {
    "key": "core",
    "label": "Core",
    "default": "#fff3d6"
   },
   {
    "key": "inner",
    "label": "Inner arms",
    "default": "#7fb4ff"
   },
   {
    "key": "outer",
    "label": "Outer arms",
    "default": "#c46bff"
   },
   {
    "key": "deep",
    "label": "Night",
    "default": "#04050f"
   },
   {
    "key": "rim",
    "label": "Rim",
    "default": "#8fb0ff"
   }
  ],
  "statePresets": {
   "idle": {
    "tilt": 0.85,
    "spin": 0.06,
    "churn": 0.25,
    "beat": 0.8,
    "twinkle": 1.2,
    "pulse": 0.2,
    "breathe": 0,
    "ragged": 3,
    "armSharp": 2.2,
    "thick": 0.035,
    "threshold": 0.35,
    "density": 14,
    "core": 5,
    "absorb": 3.5,
    "stars": 1.2,
    "exposure": 1.1,
    "contrast": 1.15,
    "saturation": 1.35
   },
   "thinking": {
    "tilt": 1.45,
    "spin": 0.45,
    "churn": 1.6,
    "beat": 2.4,
    "twinkle": 4.5,
    "pulse": 0.25,
    "breathe": 0,
    "ragged": 8,
    "armSharp": 1,
    "thick": 0.07,
    "threshold": 0.5,
    "density": 20,
    "core": 3,
    "absorb": 6,
    "stars": 1.8,
    "exposure": 1.05,
    "contrast": 1.3,
    "saturation": 1.2
   },
   "speaking": {
    "tilt": 1.3,
    "spin": 0.2,
    "churn": 0.6,
    "beat": 4.8,
    "twinkle": 2.4,
    "pulse": 1,
    "breathe": 0.45,
    "ragged": 2,
    "armSharp": 1.8,
    "thick": 0.04,
    "threshold": 0.25,
    "density": 18,
    "core": 12,
    "absorb": 1.6,
    "stars": 2,
    "exposure": 0.75,
    "contrast": 1.05,
    "saturation": 1.6
   }
  },
  "stateColors": {
   "idle": {
    "tint": "#ffffff",
    "core": "#fff3d6",
    "inner": "#7fb4ff",
    "outer": "#c46bff",
    "deep": "#04050f",
    "rim": "#8fb0ff"
   },
   "thinking": {
    "tint": "#ffffff",
    "core": "#e6f0ff",
    "inner": "#6fb0ff",
    "outer": "#4fe3ff",
    "deep": "#030614",
    "rim": "#7fa8ff"
   },
   "speaking": {
    "tint": "#ffffff",
    "core": "#fff4c8",
    "inner": "#ffa63c",
    "outer": "#ff3f8e",
    "deep": "#0a0508",
    "rim": "#ffb98a"
   }
  }
 },
 {
  "id": "thermal",
  "slug": "shdr-33",
  "label": "Thermal",
  "tip": "Thermal image put through a misregistered colour print (Orbkit)",
  "frag": "\nconst float PI = 3.14159265359;\n\n// Volume-reactive values, resolved once per fragment in main().\nfloat heatGainNow;\nfloat heatJitterNow;\n\nfloat grainNoise(vec2 gpix, float frame, float seed) {\n  return hash(gpix + vec2(frame * 13.71 + seed, frame * 7.37 - seed));\n}\n\nmat2 rot2(float a) {\n  float c = cos(a);\n  float s = sin(a);\n  return mat2(c, -s, s, c);\n}\n\n/*\n  One ink screen. Square dots on a grid at angle a, offset o (the\n  misregistration), sized by the coverage: coverage 0 is paper, coverage 1\n  is a solid. Returns how much of this pixel the ink covers.\n\n  The grid is laid in SCREEN space, not on the wrapped plane: a print is\n  flat, and it is the picture that curves round the ball. A screen on the\n  wrapped coordinates changes pitch toward the limb and beats against the\n  other two into moire rings.\n*/\nfloat screen(vec2 uv, float a, vec2 o, float coverage, float soft) {\n  vec2 cell = rot2(a) * uv * uP_dots + o;\n  vec2 f = fract(cell) - 0.5;\n  float d = length(f); // a round dot: reads as tone, not as a grid\n  // dot half-size from coverage; sqrt so mid-tones read as mid-tones the\n  // way a real screen's area does\n  float size = 0.5 * sqrt(clamp(coverage * uP_dotGain, 0.0, 1.0));\n  return 1.0 - smoothstep(size - soft, size + soft, d);\n}\n\nvoid main() {\n  heatGainNow = uP_gain * (1.0 + 0.6 * uOutput);\n  heatJitterNow = uP_jitter * (1.0 + 1.5 * uInput);\n\n  vec2 uv = orbUV();\n  float rd = length(uv);\n  float R = uP_radius;\n  float mask = smoothstep(0.012, -0.012, rd - R);\n\n  if (mask <= 0.0) {\n    gl_FragColor = vec4(0.0);\n    return;\n  }\n\n  vec2 pl = uv / R;\n  float r2 = dot(pl, pl);\n  float z = sqrt(max(1.0 - r2, 0.0));\n  vec3 n = vec3(pl, z);\n\n  // roll the dome about Y on its own integrated clock\n  float cr = cos(uP_spin);\n  float sr = sin(uP_spin);\n  vec3 sp = vec3(n.x * cr - n.z * sr, n.y, n.x * sr + n.z * cr);\n\n  float t = uP_speed; // integrated clock: the sources drift\n\n  // stereographic wrap of the plane onto the ball\n  vec2 st = sp.xy / (1.3 + sp.z) * uP_scale;\n\n  /*\n    The heat: a drifting, domain-warped noise field with a threshold window\n    cut out of it. Two drifts at different rates so the pools travel and\n    change shape rather than slide as one sheet; the input jitter is a fast\n    wobble on top.\n  */\n  vec2 p = st * uP_freq + vec2(t * 0.11, -t * 0.07);\n  vec2 wp = st * uP_freq * 0.55 + vec2(-t * 0.05, t * 0.08);\n  vec2 warp = vec2(noise(wp + 3.1), noise(wp + 9.4)) - 0.5;\n  p += warp * uP_warp;\n  p += vec2(sin(t * 3.7), cos(t * 4.3)) * heatJitterNow;\n  float field = noise(p) * 0.62 + noise(p * 2.1 + 5.3) * 0.26 + noise(p * 4.2 + 1.7) * 0.12;\n  float heat = clamp((field - uP_lo) * heatGainNow / max(uP_hi - uP_lo, 0.01), 0.0, 1.0);\n\n  // grain tap 1: dither the field before it is banded, so the contour\n  // edges break up into speckle instead of clean steps\n  vec2 gpix = floor(gl_FragCoord.xy / max(uP_grainSize, 1.0));\n  float frame = floor(uTime * 48.0);\n  heat += (grainNoise(gpix, frame, 3.1) - 0.5) * uP_dither;\n\n  // the contours: quantize into bands, blend back with the smooth field\n  float banded = floor(heat * uP_bands + 0.5) / uP_bands;\n  heat = clamp(mix(heat, banded, uP_banding), 0.0, 1.0);\n  heat = pow(heat, uP_contrast);\n\n  // the thermal ramp\n  vec3 base = mix(uC_cold, uC_cool, smoothstep(0.0, 0.3, heat));\n  base = mix(base, uC_warm, smoothstep(0.3, 0.55, heat));\n  base = mix(base, uC_hot, smoothstep(0.55, 0.78, heat));\n  base = mix(base, uC_core, smoothstep(0.78, 0.97, heat));\n\n  /*\n    The print. Separate the palette into CMY coverage and lay each ink down\n    as its own screen; the paper shows through the gaps. The angles are the\n    classic offsets, scaled by the misregistration, plus a per-ink shift.\n  */\n  float soft = uP_dotSoft;\n  float mis = uP_misregister;\n  float cC = screen(uv, 0.035 * mis, vec2(0.22, 0.12) * mis, 1.0 - base.r, soft);\n  float cM = screen(uv, -0.03 * mis, vec2(-0.14, 0.2) * mis, 1.0 - base.g, soft);\n  float cY = screen(uv, 0.0, vec2(0.0), 1.0 - base.b, soft);\n\n  vec3 print = uC_paper;\n  print *= mix(vec3(1.0), vec3(0.05, 0.62, 0.92), cC * uP_ink);\n  print *= mix(vec3(1.0), vec3(0.92, 0.08, 0.48), cM * uP_ink);\n  print *= mix(vec3(1.0), vec3(0.98, 0.86, 0.02), cY * uP_ink);\n\n  // the unprinted palette is mixed back a little so the blacks stay black\n  // and the screens never wash the whole ball to paper\n  vec3 col = mix(base, print, uP_printMix);\n\n  // grain tap 2: paper\n  col *= 1.0 + (grainNoise(gpix, frame, 27.9) - 0.5) * uP_grain;\n\n  // dome shading keeps the ball a ball under the print\n  float lambert = clamp(dot(n, normalize(vec3(-0.45, 0.55, 0.7))), 0.0, 1.0);\n  col *= 1.0 - uP_light * (1.0 - lambert);\n  float fres = pow(1.0 - z, 2.5);\n  col += uC_paper * uP_rim * fres * 0.5;\n\n  // Surface orb bounded by a mask: alpha IS coverage, so premultiply — the\n  // opposite convention from the emissive orbs (see shdr-31).\n  float a = mask;\n  gl_FragColor = vec4(max(col, vec3(0.0)) * a, a);\n}\n",
  "params": [
   {
    "key": "speed",
    "label": "Drift",
    "min": 0.015,
    "max": 10,
    "step": 0.05,
    "default": 0.5,
    "integrate": true
   },
   {
    "key": "spin",
    "label": "Roll",
    "min": 0,
    "max": 5,
    "step": 0.03,
    "default": 0.05,
    "integrate": true
   },
   {
    "key": "radius",
    "label": "Radius",
    "min": 0.15,
    "max": 3,
    "step": 0.015,
    "default": 0.9
   },
   {
    "key": "scale",
    "label": "Zoom",
    "min": 0.3,
    "max": 8,
    "step": 0.05,
    "default": 3
   },
   {
    "key": "freq",
    "label": "Pool scale",
    "min": 0.2,
    "max": 6,
    "step": 0.05,
    "default": 1.4
   },
   {
    "key": "warp",
    "label": "Warp",
    "min": 0,
    "max": 3,
    "step": 0.02,
    "default": 0.6
   },
   {
    "key": "lo",
    "label": "Cold threshold",
    "min": 0,
    "max": 1,
    "step": 0.005,
    "default": 0.42
   },
   {
    "key": "hi",
    "label": "Hot threshold",
    "min": 0,
    "max": 1,
    "step": 0.005,
    "default": 0.74
   },
   {
    "key": "gain",
    "label": "Heat gain",
    "min": 0.1,
    "max": 6,
    "step": 0.02,
    "default": 1
   },
   {
    "key": "jitter",
    "label": "Heat jitter",
    "min": 0,
    "max": 0.5,
    "step": 0.005,
    "default": 0.015
   },
   {
    "key": "bands",
    "label": "Contour bands",
    "min": 2,
    "max": 24,
    "step": 1,
    "default": 7
   },
   {
    "key": "banding",
    "label": "Contour strength",
    "min": 0,
    "max": 1,
    "step": 0.01,
    "default": 0.85
   },
   {
    "key": "contrast",
    "label": "Contrast",
    "min": 0.3,
    "max": 3,
    "step": 0.02,
    "default": 1
   },
   {
    "key": "dither",
    "label": "Dither",
    "min": 0,
    "max": 0.6,
    "step": 0.005,
    "default": 0.05
   },
   {
    "key": "dots",
    "label": "Screen pitch",
    "min": 4,
    "max": 120,
    "step": 1,
    "default": 46
   },
   {
    "key": "dotGain",
    "label": "Dot gain",
    "min": 0.2,
    "max": 2,
    "step": 0.01,
    "default": 1
   },
   {
    "key": "dotSoft",
    "label": "Dot softness",
    "min": 0.01,
    "max": 0.3,
    "step": 0.005,
    "default": 0.12
   },
   {
    "key": "misregister",
    "label": "Misregistration",
    "min": 0,
    "max": 3,
    "step": 0.02,
    "default": 0.5
   },
   {
    "key": "ink",
    "label": "Ink density",
    "min": 0,
    "max": 1,
    "step": 0.01,
    "default": 0.92
   },
   {
    "key": "printMix",
    "label": "Print mix",
    "min": 0,
    "max": 1,
    "step": 0.01,
    "default": 0.28
   },
   {
    "key": "grain",
    "label": "Paper grain",
    "min": 0,
    "max": 2,
    "step": 0.01,
    "default": 0.35
   },
   {
    "key": "grainSize",
    "label": "Grain size",
    "min": 1,
    "max": 8,
    "step": 1,
    "default": 2
   },
   {
    "key": "light",
    "label": "Key light",
    "min": 0,
    "max": 1,
    "step": 0.01,
    "default": 0.25
   },
   {
    "key": "rim",
    "label": "Rim light",
    "min": 0,
    "max": 3,
    "step": 0.015,
    "default": 0.25
   }
  ],
  "colors": [
   {
    "key": "cold",
    "label": "Cold",
    "default": "#0b0a1e"
   },
   {
    "key": "cool",
    "label": "Cool",
    "default": "#3b2a9a"
   },
   {
    "key": "warm",
    "label": "Warm",
    "default": "#f05a28"
   },
   {
    "key": "hot",
    "label": "Hot",
    "default": "#f6b53a"
   },
   {
    "key": "core",
    "label": "Core",
    "default": "#fff1e6"
   },
   {
    "key": "paper",
    "label": "Paper",
    "default": "#f4ecdf"
   }
  ],
  "statePresets": {
   "idle": {
    "speed": 0.5,
    "spin": 0.05,
    "gain": 1,
    "warp": 0.6,
    "lo": 0.42,
    "hi": 0.74,
    "jitter": 0.015,
    "banding": 0.85,
    "grain": 0.35,
    "contrast": 1
   },
   "thinking": {
    "speed": 10,
    "spin": 0.51,
    "gain": 1,
    "warp": 1.82,
    "lo": 0.3,
    "hi": 0.66,
    "jitter": 0,
    "banding": 0.75,
    "grain": 0.35,
    "contrast": 1,
    "scale": 4.6,
    "freq": 3.1,
    "bands": 6,
    "dots": 42
   },
   "speaking": {
    "speed": 8.8,
    "spin": 2.01,
    "gain": 1,
    "warp": 1.42,
    "lo": 0.345,
    "hi": 0.72,
    "jitter": 0,
    "banding": 0.85,
    "grain": 0.35,
    "contrast": 1,
    "freq": 1.3
   }
  },
  "stateColors": {
   "idle": {
    "cold": "#0b0a1e",
    "cool": "#3b2a9a",
    "warm": "#f05a28",
    "hot": "#f6b53a",
    "core": "#fff1e6"
   },
   "thinking": {
    "cold": "#0b0a1e",
    "cool": "#3b2a9a",
    "warm": "#f05a28",
    "hot": "#f6b53a",
    "core": "#fff1e6"
   },
   "speaking": {
    "cold": "#0b0a1e",
    "cool": "#3b2a9a",
    "warm": "#f05a28",
    "hot": "#f6b53a",
    "core": "#fff1e6"
   }
  }
 }
];
}
