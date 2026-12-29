/* Sound input: microphone or a local audio file, analysed into smoothed level bands.
 * Band split, gate and attack/release follow LerSent001's orb (MIT). Everything runs locally;
 * the microphone is analysed only, never played back. A file plays through the speakers. */
(function () {
  'use strict';

  const BANDS = { low: [30, 200], mid: [200, 2000], high: [2000, 16000] };
  const ATTACK = 0.07, RELEASE = 0.24;

  let ctx = null, analyser = null, source = null, stream = null, media = null, mediaUrl = '';
  let freq = null, wave = null;
  let mode = 'off', label = '';
  const raw = { all: 0, low: 0, mid: 0, high: 0 };
  const out = { all: 0, low: 0, mid: 0, high: 0 };
  const listeners = new Set();

  function emit() { listeners.forEach((fn) => fn(mode, label)); }

  function ensureContext() {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) throw new Error('This browser has no Web Audio support.');
      ctx = new AC();
      analyser = ctx.createAnalyser();
      analyser.fftSize = 2048;
      analyser.smoothingTimeConstant = 0.65;
      freq = new Uint8Array(analyser.frequencyBinCount);
      wave = new Uint8Array(analyser.fftSize);
    }
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  }

  function release() {
    if (source) { try { source.disconnect(); } catch (e) { /* already gone */ } source = null; }
    try { analyser && analyser.disconnect(); } catch (e) { /* not connected */ }
    if (stream) { stream.getTracks().forEach((t) => t.stop()); stream = null; }
    if (media) { media.pause(); media.removeAttribute('src'); media.load(); media = null; }
    if (mediaUrl) { URL.revokeObjectURL(mediaUrl); mediaUrl = ''; }
    for (const k in raw) raw[k] = 0;
  }

  async function startMic() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw new Error('Microphone access is not available here.');
    ensureContext();
    const s = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
    });
    release();
    stream = s;
    source = ctx.createMediaStreamSource(stream);
    source.connect(analyser); /* analysed only: never routed to the speakers */
    mode = 'mic'; label = 'Microphone';
    const track = stream.getAudioTracks()[0];
    if (track) track.addEventListener('ended', stop);
    emit();
  }

  async function startFile(file) {
    ensureContext();
    release();
    mediaUrl = URL.createObjectURL(file);
    media = new Audio();
    media.src = mediaUrl;
    media.loop = true;
    source = ctx.createMediaElementSource(media);
    source.connect(analyser);
    analyser.connect(ctx.destination);
    mode = 'file'; label = file.name;
    emit();
    try { await media.play(); } catch (e) { stop(); throw new Error('Could not play that file.'); }
  }

  function stop() {
    release();
    mode = 'off'; label = '';
    emit();
  }

  function bandLevel(lo, hi) {
    const hz = ctx.sampleRate / analyser.fftSize;
    const a = Math.max(1, Math.floor(lo / hz)), b = Math.min(freq.length - 1, Math.ceil(hi / hz));
    let sum = 0;
    for (let i = a; i <= b; i++) sum += freq[i];
    return Math.min(1, sum / Math.max(1, b - a + 1) / 255 * 2);
  }

  /* smoothed 0..1 levels; gain 1 = as analysed */
  function sample(dt, gain) {
    if (mode !== 'off' && analyser) {
      analyser.getByteFrequencyData(freq);
      analyser.getByteTimeDomainData(wave);
      let sq = 0;
      for (let i = 0; i < wave.length; i++) { const x = (wave[i] - 128) / 128; sq += x * x; }
      raw.all = Math.min(1, Math.max(0, (Math.sqrt(sq / wave.length) - 0.004) * 5.5));
      for (const k in BANDS) raw[k] = raw.all > 0 ? bandLevel(BANDS[k][0], BANDS[k][1]) : 0;
    }
    for (const k in out) {
      const target = Math.min(1, raw[k] * gain);
      const tau = target > out[k] ? ATTACK : RELEASE;
      out[k] += (target - out[k]) * (1 - Math.exp(-dt / tau));
      if (out[k] < 1e-4) out[k] = 0;
    }
    return out;
  }

  window.OrbAudio = {
    startMic, startFile, stop, sample,
    get mode() { return mode; },
    get label() { return label; },
    get active() { return mode !== 'off' || out.all > 0 || out.low > 0 || out.mid > 0 || out.high > 0; },
    onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); },
  };
})();
