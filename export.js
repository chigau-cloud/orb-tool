/* Exports: still PNG, one seamless video loop, and a standalone HTML embed.
 * Renders into a separate hidden canvas so output size is independent of the window. */
(function () {
  'use strict';

  const Core = window.OrbCore;

  function download(blob, name) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }

  let target = null;
  function exportRenderer(w, h) {
    if (!target) {
      const canvas = document.createElement('canvas');
      canvas.setAttribute('aria-hidden', 'true');
      canvas.style.cssText = 'position:fixed;left:-20000px;top:0;width:16px;height:16px;pointer-events:none;';
      document.body.appendChild(canvas);
      target = { canvas, renderer: Core.createRenderer(canvas, { preserveDrawingBuffer: true }), u: Core.createUniforms() };
    }
    if (target.canvas.width !== w) target.canvas.width = w;
    if (target.canvas.height !== h) target.canvas.height = h;
    return target;
  }

  /* s.prepare (optional) returns the effective settings for the agent state */
  function drawFrame(t, s, w, h, banded, live, opaque) {
    const d = live || (s.prepare ? s.prepare(0, true) : s);
    const vals = opaque && d.values.transparent ? Object.assign({}, d.values, { transparent: false }) : d.values;
    Core.fill(t.u, vals, d.motion, s.clock, { w, h, cx: w / 2, cy: h / 2, px: s.pxPerHeight ? h * s.pxPerHeight : 1 });
    t.renderer.draw(t.u, banded);
  }

  /* ── still ── */
  function exportImage(s, w, h) {
    const t = exportRenderer(w, h);
    drawFrame(t, s, w, h, true);
    return new Promise((resolve, reject) => {
      t.canvas.toBlob((blob) => {
        if (!blob) { reject(new Error('Could not encode the image.')); return; }
        download(blob, `orb-${w}x${h}.png`);
        resolve();
      }, 'image/png');
    });
  }

  /* ── video loop ── */
  const VIDEO_TYPES = [
    ['video/mp4;codecs=avc1.640033', 'mp4'],
    ['video/mp4;codecs=avc1', 'mp4'],
    ['video/mp4', 'mp4'],
    ['video/webm;codecs=vp9', 'webm'],
    ['video/webm;codecs=vp8', 'webm'],
    ['video/webm', 'webm'],
  ];
  function videoType() {
    if (typeof MediaRecorder === 'undefined') return null;
    for (const [type, ext] of VIDEO_TYPES) if (MediaRecorder.isTypeSupported(type)) return { type, ext };
    return null;
  }

  /* Records exactly one loop in real time. The app hands frame timing to the returned
   * object (frame(dt)) while it runs, and stops drawing the live view.
   * Because every motion value turns a whole number of times per loop, frame N+1 after
   * the last frame would equal the first, so the file loops without a seam. */
  function recordLoop(s, w, h, hooks) {
    const vt = videoType();
    if (!vt) throw new Error('This browser cannot record video from a canvas.');
    const t = exportRenderer(w, h);
    let stream = t.canvas.captureStream(0);
    let track = stream.getVideoTracks()[0];
    if (!track || typeof track.requestFrame !== 'function') {
      stream = t.canvas.captureStream(60);
      track = null;
    }
    const chunks = [];
    const rec = new MediaRecorder(stream, { mimeType: vt.type, videoBitsPerSecond: Math.round(w * h * 60 * 0.12) });
    rec.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };

    let started = false, done = 0, cancelled = false, finished = false;
    const loop = s.values.loop;

    let live = s.prepare ? s.prepare(0, true) : s;
    function draw() {
      drawFrame(t, s, w, h, false, live, true); /* video has no alpha: always the background */
      if (track) track.requestFrame();
    }
    function finish() {
      if (finished) return;
      finished = true;
      rec.stop();
    }
    rec.onstop = () => {
      stream.getTracks().forEach((tr) => tr.stop());
      if (!cancelled) download(new Blob(chunks, { type: vt.type.split(';')[0] }), `orb-loop-${w}x${h}.${vt.ext}`);
      hooks.onEnd(cancelled);
    };
    rec.onerror = () => { cancelled = true; finish(); };
    /* Start recording and feed the first frame right away: with manual frame capture the
       recorder waits for a frame before it reports 'start'. */
    rec.start(250);
    started = true;
    draw();

    return {
      ext: vt.ext,
      loop,
      get progress() { return done; },
      frame(dt) {
        if (!started || finished) return;
        if (s.prepare) live = s.prepare(dt, false);
        /* the state's playback speed shortens the real-time loop; the phase still runs 0 → 1 */
        const rate = live.rate || 1;
        const f = dt * rate / loop;
        if (done + f >= 1) { finish(); return; }
        Core.step(s.clock, live.motion, loop, dt * rate);
        done += f;
        draw();
      },
      cancel() { cancelled = true; finish(); },
    };
  }

  /* ── code ── */
  /* The embed follows Orbkit's integration standard: the orb takes an agent state rather than
     animation props, live voice volumes can override the synthesized ones, any setting can be
     overridden, it pauses off-screen and honours reduced motion. Only the selected style's data
     ships with it. */
  function orbkitSourceFor(style) {
    const item = (Core.orbkit || []).find((o) => o.id === style);
    if (!item) return '';
    return `/* Orbkit (https://github.com/zzzzshawn/orbkit), MIT License, Copyright (c) 2026 zzzzshawn.
   Permission is hereby granted, free of charge, to any person obtaining a copy of this software and
   associated documentation files, to deal in the Software without restriction, subject to including the
   copyright notice and this permission notice in all copies or substantial portions of the Software.
   THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND. */
function orbkitOrbs() { return [${JSON.stringify(item)}]; }
`;
  }

  function buildEmbed(values) {
    const settings = JSON.stringify(values, null, 2);
    return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>Orb</title>
<style>
  html, body { margin: 0; width: 100%; height: 100%; background: ${values.transparent ? 'transparent' : values.background}; overflow: hidden; }
  canvas { display: block; width: 100%; height: 100%; }
</style>
</head>
<body>
<canvas id="orb" data-state="${values.state || 'idle'}" aria-label="Animated orb"></canvas>
<script>
/* Exported from Orb Tool. Edit SETTINGS to change the look; values use the tool's units.

   Agent states (the Orbkit model): the orb takes a state, not animation props.
     orb.setState('thinking');            'idle' | 'thinking' | 'speaking'
     <canvas data-state="speaking">       the same, from markup
     orb.setVolumes({ input, output });   live voice levels 0..1, e.g. from your audio pipeline;
                                          pass null to go back to the state's synthesized voice
     orb.set({ size: 90 });               override any setting, e.g.
     orb.set({ wrapper: 'glass' });       'none' | 'glass' | 'ring' | 'dotted' | 'ticks' | 'reticle' | 'grid' | 'halftone' | 'scanlines'
     orb.set({ transparent: true });      see-through background, to sit the orb on your own page
     orb.pause(); orb.play(); orb.destroy();

   Typical wiring:
     orb.setState(status === 'connecting' ? 'thinking' : isAgentSpeaking ? 'speaking' : 'idle');

   More orbs on one page: const other = mountOrb(document.querySelector('#other'), { ...SETTINGS }); */
const SETTINGS = ${settings};

${Core.orbkitSource ? orbkitSourceFor(values.style) : ''}${Core.fluidsSource || ''}
const Orb = (${Core.source})(${Core.stylesSource ? '(' + Core.stylesSource + ')()' : 'null'});

function mountOrb(canvas, initial) {
  const settings = Object.assign({}, initial);
  let renderer;
  try { renderer = Orb.createRenderer(canvas); } catch (e) { console.error(e); return null; }
  const clock = Orb.createClock();
  const driver = Orb.createDriver();
  const u = Orb.createUniforms();
  let state = Orb.STATES.includes(canvas.dataset.state) ? canvas.dataset.state : (settings.state || 'idle');
  let volumes = null;
  let last = performance.now(), raf = 0, onScreen = true, paused = false, dead = false;
  const reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  let dpr = 1;
  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    canvas.width = Math.max(1, Math.round(canvas.clientWidth * dpr));
    canvas.height = Math.max(1, Math.round(canvas.clientHeight * dpr));
    if (reduceMotion || paused) frame(0);
  }
  function frame(dt) {
    const opts = { state, amount: (settings.aAmount ?? 100) / 100, snap: dt === 0 && !driver.ready };
    if (volumes) { opts.input = volumes.input; opts.output = volumes.output; }
    Orb.drive(driver, settings, settings, dt, clock.phase, opts);
    if (dt > 0) Orb.step(clock, driver.motion, settings.loop, dt * driver.rate);
    Orb.fill(u, driver.values, driver.motion, clock, { w: canvas.width, h: canvas.height, cx: canvas.width / 2, cy: canvas.height / 2, px: dpr });
    renderer.draw(u);
  }
  function tick(now) {
    raf = requestAnimationFrame(tick);
    const dt = Math.min(0.1, Math.max(0, (now - last) / 1000));
    last = now;
    frame(dt);
  }
  function run() {
    const should = !dead && onScreen && !document.hidden && !paused && !reduceMotion;
    if (should && !raf) { last = performance.now(); raf = requestAnimationFrame(tick); }
    else if (!should && raf) { cancelAnimationFrame(raf); raf = 0; }
  }
  const ro = new ResizeObserver(resize);
  ro.observe(canvas);
  const io = new IntersectionObserver((e) => { onScreen = e[0].isIntersecting; run(); });
  io.observe(canvas);
  const mo = new MutationObserver(() => api.setState(canvas.dataset.state));
  mo.observe(canvas, { attributes: true, attributeFilter: ['data-state'] });
  document.addEventListener('visibilitychange', run);
  resize();
  frame(0);
  run();

  const api = {
    get state() { return state; },
    setState(s) {
      if (!Orb.STATES.includes(s) || s === state) return;
      state = s;
      if (canvas.dataset.state !== s) canvas.dataset.state = s;
      if (reduceMotion || paused) { driver.ready = false; frame(0); }
    },
    setVolumes(v) { volumes = v ? { input: v.input, output: v.output } : null; },
    set(patch) { Object.assign(settings, patch); if (reduceMotion || paused) frame(0); },
    pause() { paused = true; run(); },
    play() { paused = false; run(); },
    destroy() { dead = true; run(); ro.disconnect(); io.disconnect(); mo.disconnect(); document.removeEventListener('visibilitychange', run); },
  };
  return api;
}

window.orb = mountOrb(document.getElementById('orb'), SETTINGS);
<\/script>
</body>
</html>
`;
  }

  window.OrbExport = { exportImage, recordLoop, buildEmbed, download, canRecord: () => !!videoType() };
})();
