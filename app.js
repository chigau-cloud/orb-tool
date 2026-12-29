/* App glue: settings state, persistence, the animation clock, transport, keyboard. */
(function () {
  'use strict';

  const Core = window.OrbCore;
  const PANEL_W = 300;
  const DOCK_W = 232;
  const FL = Core.fluids;
  const OK = Core.orbkit || [];
  const OK_IDS = OK.map((o) => o.id);
  const okKey = (id, k) => 'k_' + id + '_' + k;
  /* Orbkit shows an orb's idle preset when nothing is overridden, so that is the panel default */
  const okIdle = (o, p) => (o.statePresets.idle && o.statePresets.idle[p.key] !== undefined ? o.statePresets.idle[p.key] : p.default);
  const okIdleColor = (o, c) => (o.stateColors.idle && o.stateColors.idle[c.key]) || c.default;
  const chunk = (a, n) => a.reduce((r, x, i) => { if (i % n === 0) r.push([]); r[r.length - 1].push(x); return r; }, []);
  /* the 3D styles; the glass-liquid fluids are flat and ignore spin, tumble and swirl flow */
  const SOLID = ['plasma', 'marble', 'hydrogen', 'nimbus', 'ion', 'mosaic', 'eye', 'gradient', 'iridescent', 'liquid'];
  const FLUID_IDS = FL ? FL.styles.map((x) => x.id) : [];
  const FL_DEF = FL ? FL.panelDefaults('wave') : {};
  const STORAGE_KEY = 'orb-tool:v1';
  const MAX_DPR = 1.5;
  const LOW_RES_SCALE = 0.6;

  /* ── schema ──
   * Defaults are the screenshot values, in orb-studio units (see orb.js fill()). */
  const SCHEMA = [
    { id: 'orb', title: 'Orb', controls: [
      { key: 'size', label: 'Size', min: 50, max: 140, step: 1, def: 85, unit: '%', tip: 'How big the orb sits in the frame.' },
      { key: 'exposure', label: 'Exposure', min: 50, max: 250, step: 1, def: 120, unit: '%', tip: 'Overall brightness of the whole image.' },
      { type: 'colors', items: [
        { key: 'background', label: 'Background', def: '#040008', tip: 'Colour of the scene behind the orb. Included in image, video and code exports.' },
      ] },
      { key: 'transparent', type: 'toggle', label: 'Transparent', def: false, tip: 'Drop the background: PNG and code exports keep a see-through background for placing the orb over your own page. Video always records the background colour, since common video formats have no transparency.' },
    ] },
    { id: 'wrapper', title: 'Wrapper', controls: [
      { key: 'wrapper', type: 'select', label: 'Wrapper', def: 'none', tip: "Decoration around the orb, from Orbkit. It keeps the orb's footprint: the orb shrinks to make room. Included in every export.",
        options: [
          { value: 'none', label: 'None' }, { value: 'glass', label: 'Glass bubble' }, { value: 'ring', label: 'Ring' },
          { value: 'dotted', label: 'Dotted bezel' }, { value: 'ticks', label: 'Ticks' }, { value: 'reticle', label: 'Reticle' },
          { value: 'grid', label: 'Grid' }, { value: 'halftone', label: 'Halftone' }, { value: 'scanlines', label: 'Scanlines' },
        ] },
      { type: 'colors', when: (v) => !['none', 'glass', 'scanlines'].includes(v.wrapper), items: [
        { key: 'wrapColor', label: 'Line colour', def: '#FFFFFF', tip: 'Colour of the wrapper lines and dots.' },
      ] },
    ] },
    { id: 'shell', title: 'Shell', styles: ['plasma'], controls: [
      { type: 'colors', items: [
        { key: 'frontGlow', label: 'Front glow', def: '#1F1F80', tip: 'Colour of the swirl on the near side of the shell.' },
        { key: 'backGlow', label: 'Back glow', def: '#8C338C', tip: 'Colour of the swirl seen through the shell.' },
      ] },
      { key: 'shellIntensity', label: 'Intensity', min: 0, max: 300, step: 1, def: 174, unit: '%', tip: 'How strong the shell glow is compared to the rays.' },
      { key: 'swirlDetail', label: 'Swirl detail', min: 25, max: 400, step: 1, def: 186, unit: '%', tip: 'Scale and fine detail of the shell swirl. Low = broad, smooth swirls; high = small, wispy ones.' },
      { key: 'glass', label: 'Glass reflections', min: 0, max: 200, step: 1, def: 60, unit: '%', tip: 'Studio windows reflected in the glass globe, strongest towards the edge.' },
    ] },
    { id: 'rays', title: 'Rays', styles: ['plasma'], controls: [
      { key: 'rayCount', label: 'Count', min: 1, max: 24, step: 1, def: 19, unit: '', tip: 'Number of light filaments inside the orb. More rays cost more to render.' },
      { key: 'rayThickness', label: 'Thickness', min: 2, max: 40, step: 1, def: 17, unit: '', tip: 'Width of each filament.' },
      { key: 'rayBrightness', label: 'Brightness', min: 0, max: 300, step: 1, def: 127, unit: '%', tip: 'Glow of the filaments relative to the shell.' },
      { key: 'rayHue', label: 'Hue shift', min: 0, max: 360, step: 1, def: 0, unit: '°', tip: 'Rotates the filament colours around the colour wheel.' },
      { key: 'raySeed', label: 'Seed', min: 0, max: 999, step: 1, def: 797, unit: '', tip: 'Picks the starting direction of every filament. The same seed always gives the same orb.' },
      { type: 'button', action: 'shuffle', label: 'Shuffle rays (S)', icon: 'shuffle' },
    ] },
    { id: 'marble', title: 'Marble', styles: ['marble'], controls: [
      { type: 'colors', items: [
        { key: 'marbleBase', label: 'Base', def: '#0D0620', tip: 'Colour of the empty, deep parts of the marble.' },
        { key: 'marbleGlow', label: 'Fill', def: '#C77DFF', tip: 'Colour of the dense ribbons inside the marble.' },
      ] },
      { key: 'marbleIntensity', label: 'Light', min: 0, max: 300, step: 1, def: 100, unit: '%', tip: 'Strength of the studio light falling on the marble.' },
      { key: 'marbleGloss', label: 'Reflections', min: 0, max: 200, step: 1, def: 100, unit: '%', tip: 'How strongly the glass reflects the studio windows and lights.' },
      { key: 'marbleRough', label: 'Roughness', min: 0, max: 100, step: 1, def: 10, unit: '%', tip: 'Blurs the reflections. 0 = mirror-sharp glass, high = frosted.' },
      { key: 'marbleScale', label: 'Pattern scale', min: 25, max: 400, step: 1, def: 140, unit: '%', tip: 'Size of the pattern inside. Higher = smaller, busier shapes.' },
      { key: 'marbleSeed', label: 'Seed', min: 0, max: 999, step: 1, def: 128, unit: '', tip: 'Picks the pattern. The same seed always gives the same marble.' },
      { type: 'button', action: 'shuffleMarble', label: 'Shuffle marble (S)', icon: 'shuffle' },
    ] },
    { id: 'volume', title: 'Volume', styles: ['marble'], controls: [
      { key: 'marbleDepth', label: 'Depth', min: 10, max: 150, step: 1, def: 60, unit: '%', tip: 'How far into the marble you can see. Deeper = more layered, 3D look.' },
      { key: 'marbleLayers', label: 'Layers', min: 4, max: 48, step: 1, def: 32, unit: '', tip: 'Number of slices stacked to fake the volume. More = smoother, but costs more to render.' },
      { key: 'marbleSoft', label: 'Softness', min: 0, max: 100, step: 1, def: 50, unit: '%', tip: 'Blends the slices together. 0 = crisp, stepped layers.' },
      { key: 'marbleWarp', label: 'Warp', min: 0, max: 100, step: 1, def: 20, unit: '%', tip: 'How much the pattern is twisted and pulled. Swirl flow animates it.' },
    ] },
    { id: 'hydrogen', title: 'Orbital', styles: ['hydrogen'], controls: [
      { key: 'hZoom', label: 'Orbital zoom', min: 20, max: 400, step: 1, def: 100, unit: '%', tip: 'Scale of the wave function on the surface. Higher = more lobes and finer bands.' },
      { key: 'hGain', label: 'Brightness', min: 20, max: 800, step: 1, def: 300, unit: '%', tip: 'How strongly the probability cloud lights up.' },
      { key: 'hGlow', label: 'Glow', min: 0, max: 300, step: 1, def: 90, unit: '%', tip: 'How much the rainbow glow takes over the metal.' },
      { key: 'hChroma', label: 'Chroma spread', min: 0, max: 150, step: 1, def: 18, unit: '%', tip: 'How far apart the rainbow channels sit. 0 = white glow, high = vivid bands.' },
      { key: 'hWaves', label: 'Waves', min: 1, max: 12, step: 1, def: 4, unit: '', tip: 'Number of spiral waves travelling around the orb.' },
      { key: 'hRefl', label: 'Reflections', min: 0, max: 200, step: 1, def: 100, unit: '%', tip: 'Studio lights mirrored in the polished metal, tinted by the glow.' },
      { key: 'hMetal', label: 'Metal', min: 0, max: 100, step: 1, def: 0, unit: '%', tip: 'Lightness of the metal between the glowing lobes.' },
      { key: 'hBaseVis', label: 'Base visibility', min: 0, max: 100, step: 1, def: 12, unit: '%', tip: 'How visible the sphere is where there is no glow.' },
      { key: 'hFlowAmp', label: 'Flow amount', min: 0, max: 400, step: 1, def: 100, unit: '%', tip: 'How much the drifting noise smears the orbital. Swirl flow animates it.' },
      { key: 'hFlowScale', label: 'Flow scale', min: 50, max: 1000, step: 1, def: 100, unit: '%', tip: 'Size of the smearing noise. Higher = finer turbulence.' },
    ] },
    { id: 'nimbus', title: 'Cloud', styles: ['nimbus'], controls: [
      { type: 'colors', items: [
        { key: 'nLight', label: 'Light', def: '#FFD7A3', tip: 'Colour of the light shining through the cloud.' },
        { key: 'nShadow', label: 'Shadow', def: '#3A4A8C', tip: 'Colour of the cloud where it shades itself.' },
      ] },
      { key: 'nPower', label: 'Light power', min: 10, max: 800, step: 1, def: 190, unit: '%', tip: 'Brightness of the light scattered by the cloud.' },
      { key: 'nDensity', label: 'Density', min: 10, max: 1000, step: 1, def: 400, unit: '%', tip: 'How thick the cloud is. Low = wispy and see-through.' },
      { key: 'nThreshold', label: 'Clumping', min: 0, max: 90, step: 1, def: 25, unit: '%', tip: 'Higher leaves sparse separate wisps; low fills the sphere with even fog.' },
      { key: 'nScale', label: 'Cloud scale', min: 20, max: 300, step: 1, def: 160, unit: '%', tip: 'Size of the cloud puffs. Higher = smaller, busier puffs.' },
      { key: 'nShadowAbsorb', label: 'Shadow depth', min: 0, max: 1000, step: 1, def: 160, unit: '%', tip: 'How dark the self-shadowed side gets.' },
      { key: 'nAniso', label: 'Forward scatter', min: -90, max: 90, step: 1, def: 45, unit: '%', tip: 'Positive blooms the edge facing the light; negative lights the side facing you.' },
    ] },
    { id: 'ion', title: 'Filaments', styles: ['ion'], controls: [
      { type: 'colors', items: [
        { key: 'ionInner', label: 'Nucleus', def: '#FF70D8', tip: 'Colour of the hot core and the filament roots.' },
        { key: 'ionArc', label: 'Arc', def: '#5A5CFF', tip: 'Colour the filaments turn as they reach the glass.' },
      ] },
      { key: 'ionFils', label: 'Density', min: 30, max: 200, step: 1, def: 100, unit: '%', tip: 'How many filaments there are. Higher = more, finer streamers.' },
      { key: 'ionSharp', label: 'Sharpness', min: 15, max: 500, step: 1, def: 100, unit: '%', tip: 'How thin and crisp each arc is.' },
      { key: 'ionWrithe', label: 'Writhe', min: 0, max: 300, step: 1, def: 100, unit: '%', tip: 'How much the filaments bend and twist on their way out.' },
      { key: 'ionCore', label: 'Nucleus glow', min: 0, max: 300, step: 1, def: 100, unit: '%', tip: 'Brightness of the hot centre.' },
      { key: 'ionTip', label: 'Glass flare', min: 0, max: 300, step: 1, def: 100, unit: '%', tip: 'Extra glow where the streamers land on the glass.' },
      { key: 'ionFill', label: 'Haze', min: 0, max: 500, step: 1, def: 100, unit: '%', tip: 'Faint glowing gas filling the globe.' },
    ] },
    { id: 'mosaic', title: 'Tiles', styles: ['mosaic'], controls: [
      { type: 'colors', items: [
        { key: 'mLit', label: 'Lit tile', def: '#FFF2DD', tip: 'Colour of a lit tile.' },
        { key: 'mWall', label: 'Wall', def: '#161616', tip: 'Colour of unlit tiles and frames.' },
      ] },
      { key: 'mCells', label: 'Tiles across', min: 12, max: 120, step: 1, def: 44, unit: '', tip: 'Number of tiles across the orb.' },
      { key: 'mCover', label: 'Coverage', min: 0, max: 120, step: 1, def: 52, unit: '%', tip: 'How much of the wall is lit.' },
      { key: 'mScale', label: 'Blob scale', min: 25, max: 400, step: 1, def: 100, unit: '%', tip: 'Size of the lit blobs. Higher = more, smaller blobs.' },
      { key: 'mSwirl', label: 'Fluidity', min: 0, max: 300, step: 1, def: 120, unit: '%', tip: 'How much the blobs curl and stretch like liquid.' },
      { key: 'mConfetti', label: 'Confetti', min: 0, max: 100, step: 1, def: 22, unit: '%', tip: 'Share of lit tiles shown in random bright colours.' },
      { key: 'mLight', label: 'Key light', min: 0, max: 300, step: 1, def: 60, unit: '%', tip: 'Lights tiles on the upper-left side more readily, so the wall reads as a sphere.' },
      { key: 'mPulse', label: 'Pulse', min: 0, max: 200, step: 1, def: 0, unit: '%', tip: 'Rings radiating out from the centre, three per loop.' },
    ] },
    { id: 'eye', title: 'Eye', styles: ['eye'], controls: [
      { type: 'colors', items: [
        { key: 'eCore', label: 'Core', def: '#FFE08A', tip: 'Hottest fire, around the pupil.' },
        { key: 'eFire', label: 'Fire', def: '#FF5A12', tip: 'Main flame colour of the iris.' },
        { key: 'eDeep', label: 'Embers', def: '#6A0C02', tip: 'Coolest fire, at the edges and between streaks.' },
      ] },
      { key: 'eHeat', label: 'Heat', min: 0, max: 300, step: 1, def: 100, unit: '%', tip: 'Overall intensity of the fire. High values burn white-hot.' },
      { key: 'ePupil', label: 'Pupil width', min: 0, max: 100, step: 1, def: 35, unit: '%', tip: 'From a razor-thin slit to a wide-open pupil.' },
      { key: 'eGaze', label: 'Gaze', min: 0, max: 100, step: 1, def: 40, unit: '%', tip: 'How far the eye looks around. Spin sweeps it left and right, Tumble up and down.' },
      { key: 'eStreaks', label: 'Streaks', min: 25, max: 300, step: 1, def: 100, unit: '%', tip: 'Number of fire streaks around the iris.' },
      { key: 'eBubble', label: 'Bubble', min: 0, max: 200, step: 1, def: 100, unit: '%', tip: 'Glass bubble around the eye: reflections, rim glow and lens bulge. 0 removes it.' },
      { key: 'eReach', label: 'Flame reach', min: 0, max: 200, step: 1, def: 100, unit: '%', tip: 'How far the flames lick out beyond the iris.' },
    ] },
    { id: 'gradient', title: 'Gradient', styles: ['gradient'], controls: [
      { type: 'colors', items: [
        { key: 'gA', label: 'Colour 1', def: '#FF6A9A', tip: 'Main colour of the blend.' },
        { key: 'gB', label: 'Colour 2', def: '#7B5CFF', tip: 'Second colour, mixed in by drifting noise.' },
        { key: 'gC', label: 'Colour 3', def: '#3BD6FF', tip: 'Accent colour, mixed in by a finer noise layer.' },
      ] },
      { key: 'gScale', label: 'Blend scale', min: 25, max: 400, step: 1, def: 100, unit: '%', tip: 'Size of the colour patches. Higher = more, smaller patches.' },
      { key: 'gSoft', label: 'Softness', min: 5, max: 200, step: 1, def: 50, unit: '%', tip: 'How smoothly the colours blend into each other.' },
      { key: 'gHalo', label: 'Halo', min: 0, max: 200, step: 1, def: 80, unit: '%', tip: 'Soft glow around the orb.' },
      { key: 'gHue', label: 'Hue shift', min: 0, max: 360, step: 1, def: 0, unit: '°', tip: 'Rotates all three colours around the colour wheel.' },
    ] },
    { id: 'iridescent', title: 'Film', styles: ['iridescent'], controls: [
      { key: 'iBands', label: 'Bands', min: 10, max: 400, step: 1, def: 100, unit: '%', tip: 'How many colour bands the thin film shows from centre to rim.' },
      { key: 'iRim', label: 'Rim width', min: 0, max: 100, step: 1, def: 45, unit: '%', tip: 'How far the colour reaches in from the edge.' },
      { key: 'iCore', label: 'Core', min: 0, max: 100, step: 1, def: 8, unit: '%', tip: 'Brightness of the dark centre. 100% shows colour across the whole orb.' },
      { key: 'iGloss', label: 'Reflections', min: 0, max: 200, step: 1, def: 100, unit: '%', tip: 'Studio windows reflected in the film, coloured by it.' },
      { key: 'iMorph', label: 'Morph', min: 0, max: 100, step: 1, def: 40, unit: '%', tip: 'How much noise bends the bands and wobbles the edge. Swirl flow animates it.' },
      { key: 'iHue', label: 'Hue shift', min: 0, max: 360, step: 1, def: 0, unit: '°', tip: 'Rotates the film colours around the colour wheel.' },
    ] },
    { id: 'liquid', title: 'Liquid', styles: ['liquid'], controls: [
      { type: 'colors', items: [
        { key: 'lA', label: 'Top', def: '#7DE2FF', tip: 'Colour of the upper part of the drop.' },
        { key: 'lB', label: 'Bottom', def: '#6B4BFF', tip: 'Colour of the lower part of the drop.' },
      ] },
      { key: 'lAmp', label: 'Ripple size', min: 0, max: 100, step: 1, def: 40, unit: '%', tip: 'How far the edge ripples in and out, and how strong the inner rings are.' },
      { key: 'lLobes', label: 'Lobes', min: 1, max: 12, step: 1, def: 5, unit: '', tip: 'Number of ripple bumps around the edge.' },
      { key: 'lGloss', label: 'Gloss', min: 0, max: 200, step: 1, def: 100, unit: '%', tip: 'Strength of the studio reflections on the surface.' },
    ] },
    { id: 'fluid', title: 'Fluid', styles: FLUID_IDS, controls: [
      { type: 'colors', items: [
        { key: 'fA', label: 'Colour 1', def: FL_DEF.fA, tip: 'First stop of the colour ramp: usually the deepest tone.' },
        { key: 'fB', label: 'Colour 2', def: FL_DEF.fB, tip: 'Second stop of the colour ramp.' },
      ] },
      { type: 'colors', items: [
        { key: 'fC', label: 'Colour 3', def: FL_DEF.fC, tip: 'Third stop of the colour ramp.' },
        { key: 'fD', label: 'Colour 4', def: FL_DEF.fD, tip: 'Last stop of the colour ramp: usually the brightest tone.' },
      ] },
      { type: 'colors', items: [
        { key: 'fHi', label: 'Highlight', def: FL_DEF.fHi, tip: 'Colour of crests, glints and the top-left highlight.' },
      ] },
      { key: 'fScale', label: 'Scale', min: 0, max: 150, step: 1, def: FL_DEF.fScale, unit: '', tip: 'Zoom of the fluid pattern. Higher = smaller, busier shapes.' },
      { key: 'fWarp', label: 'Warp', min: 0, max: 100, step: 1, def: FL_DEF.fWarp, unit: '', tip: 'How hard the fluid is bent and folded. Waves get more separation; liquids get more swirl.' },
      { key: 'fRidge', label: 'Ridges', min: 0, max: 100, step: 1, def: FL_DEF.fRidge, unit: '%', tip: 'Blend between soft bodies and sharp vein-like ridges. On waves: band height and crispness.' },
      { key: 'fSharp', label: 'Sharpness', min: 5, max: 80, step: 1, def: FL_DEF.fSharp, unit: '', tip: 'Thinness of veins and filaments.' },
      { key: 'fShade', label: 'Shading', min: 0, max: 100, step: 1, def: FL_DEF.fShade, unit: '%', tip: 'Highlight top-left, shadow bottom-right and a darker limb.' },
      { key: 'fGlass', label: 'Glass', min: 0, max: 100, step: 1, def: FL_DEF.fGlass, unit: '%', tip: 'Strength of the glass lens bending the fluid near the rim. 0 turns the glass off; Wave and Prism then glow on their own.' },
      { key: 'fGloss', label: 'Dispersion', min: 0, max: 200, step: 1, def: FL_DEF.fGloss, unit: '%', tip: 'Colour fringes where the glass bends light at the rim.' },
      { key: 'fSheen', label: 'Sheen', min: 0, max: 200, step: 1, def: FL_DEF.fSheen, unit: '%', tip: 'Highlights on the glass rim.' },
      { key: 'fWobble', label: 'Wobble', min: 0, max: 40, step: 1, def: FL_DEF.fWobble, unit: '%', tip: 'How much the outline ripples. Moves once round per loop.' },
      { key: 'fGlow', label: 'Edge glow', min: 0, max: 100, step: 1, def: 0, unit: '%', tip: 'Soft halo outside the orb in the style\'s glow colour.' },
      { key: 'fFlow', label: 'Flow speed', min: 0, max: 300, step: 1, def: 100, unit: '%', tip: 'How fast the fluid moves. The last fifth of each loop blends back into the start, so it stays seamless at any speed.' },
    ] },
    /* Orbkit orbs: one section each, generated from the orb's own param schema */
    ...OK.map((o) => ({ id: 'ok-' + o.id, title: o.label, styles: [o.id], controls: [
      ...chunk(o.colors, 2).map((pair) => ({ type: 'colors', items: pair.map((c) => ({
        key: okKey(o.id, c.key), label: c.label, def: okIdleColor(o, c).toUpperCase(), tip: `${c.label} colour. Thinking and Speaking shift it by the orb's own state palette.`,
      })) })),
      ...o.params.map((p) => ({
        key: okKey(o.id, p.key), label: p.label, min: p.min, max: p.max, step: p.step, def: okIdle(o, p), unit: '',
        tip: p.integrate ? `${p.label}: a rate. Thinking and Speaking raise or lower it by the orb's own state preset, and it eases instead of jumping.` : `${p.label}. Thinking and Speaking move it by the orb's own state preset.`,
      })),
    ] })),
    { id: 'sound', title: 'Sound', controls: [
      { key: 'aGain', label: 'Sensitivity', min: 0, max: 400, step: 1, def: 100, unit: '%', tip: 'Boosts quiet input. Raise it for a distant microphone or soft music.' },
      { key: 'aAmount', label: 'Reaction', min: 0, max: 200, step: 1, def: 100, unit: '%', tip: 'How strongly the orb reacts to the agent state and to sound: size and brightness follow the voice, and each style moves its own controls. Orbkit orbs react in their own shaders.' },
    ] },
    { id: 'motion', title: 'Motion', controls: [
      { key: 'spin', styles: SOLID, label: 'Spin', min: -3, max: 3, step: 1, def: -1, unit: 'turns', tip: 'Turns around the vertical axis per loop.' },
      { key: 'tumble', styles: SOLID, label: 'Tumble', min: -3, max: 3, step: 1, def: -1, unit: 'turns', tip: 'Turns around the viewing axis per loop.' },
      { key: 'rayDrift', styles: ['plasma'], label: 'Ray drift', min: -2, max: 6, step: 1, def: 2, unit: 'turns', tip: 'Turns each light ray drifts per loop. Neighbouring rays drift in opposite directions.' },
      { key: 'ripple', styles: ['plasma'], label: 'Ripple', min: 0, max: 8, step: 1, def: 6, unit: '', tip: 'How many times the ripples travel along each ray per loop.' },
      { key: 'flare', styles: ['eye'], label: 'Flames', min: 1, max: 8, step: 1, def: 3, unit: '', tip: 'Waves of fire streaming outward per loop.' },
      { key: 'crawl', styles: ['ion'], label: 'Crawl', min: 0, max: 6, step: 1, def: 1, unit: 'turns', tip: 'How fast the filaments crawl and writhe: cycles per loop.' },
      { key: 'shuffle', styles: ['mosaic'], label: 'Shuffle', min: 0, max: 8, step: 1, def: 1, unit: '', tip: 'Times the confetti colours reshuffle per loop.' },
      { key: 'churn', styles: ['nimbus', 'mosaic'], label: 'Churn', min: 0, max: 6, step: 1, def: 1, unit: 'turns', tip: 'How many times the pattern folds over itself per loop.' },
      { key: 'lightOrbit', styles: ['nimbus'], label: 'Light orbit', min: -3, max: 3, step: 1, def: 1, unit: 'turns', tip: 'Turns the back light circles around the cloud per loop.' },
      { key: 'hueCycles', styles: ['gradient', 'iridescent'], label: 'Hue cycles', min: -3, max: 3, step: 1, def: 1, unit: 'turns', tip: 'Times the colours go round the full colour wheel per loop.' },
      { key: 'breathCycles', styles: ['gradient', 'liquid'], label: 'Breaths', min: 0, max: 8, step: 1, def: 3, unit: '', tip: 'Breathing pulses per loop.' },
      { key: 'breathAmount', styles: ['gradient', 'liquid'], label: 'Breath size', min: 0, max: 100, step: 1, def: 30, unit: '%', tip: 'How much the orb swells and brightens on each breath.' },
      { key: 'rippleSpeed', styles: ['liquid'], label: 'Ripple speed', min: -6, max: 6, step: 1, def: 2, unit: 'turns', tip: 'Times the ripples travel around the edge per loop.' },
      { key: 'swirlFlow', styles: SOLID, label: 'Swirl flow', min: 0, max: 300, step: 1, def: 152, unit: '%', tip: 'How far the inner pattern drifts each loop.' },
      { key: 'flicker', styles: ['plasma'], label: 'Flicker', min: 0, max: 30, step: 1, def: 17, unit: '', tip: 'How fast the rays shimmer. 0 = steady.' },
      { key: 'loop', label: 'Loop', min: 4, max: 30, step: 1, def: 12, unit: 's', tip: 'Length of one seamless loop. Every motion value is counted per loop.' },
    ] },
  ];

  const CREDITS = { footer: 'Full texts are in CREDITS.md and LICENSE. Code exports keep each notice.', items: [
        { name: 'Orbkit', url: 'https://github.com/zzzzshawn/orbkit', by: 'zzzzshawn', use: '14 orbs, agent states, wrappers, embed', licence: 'MIT' },
        { name: 'orb', url: 'https://github.com/lersent001/orb', by: 'LerSent001', use: '12 fluids, sound', licence: 'MIT' },
        { name: 'Magical Marbles', url: 'https://github.com/mattrossman/magic-marble-tutorial', by: 'Matt Rossman, Codrops', use: 'Marble', licence: 'MIT' },
        { name: 'Inspiration', url: 'https://github.com/DavidHDev/react-bits', by: 'uicapsule, React Bits, beUi', use: 'Gradient, Iridescent, Liquid (written from scratch)', licence: 'No code used' },
  ] };

  const CONTROLS = {};
  SCHEMA.forEach((sec) => sec.controls.forEach((c) => {
    if (c.type === 'button') return;
    if (c.type === 'colors') c.items.forEach((i) => { CONTROLS[i.key] = Object.assign({ type: 'color', section: sec.id }, i); });
    else CONTROLS[c.key] = Object.assign({ type: 'slider', section: sec.id }, c);
  }));
  const KEYS = Object.keys(CONTROLS);
  const SCHEMA_CTRL = {};
  SCHEMA.forEach((sec) => sec.controls.forEach((c) => {
    if (c.type === 'colors') c.items.forEach((i) => { SCHEMA_CTRL[i.key] = i; });
    else if (c.key) SCHEMA_CTRL[c.key] = c;
  }));
  const MOTION_KEYS = ['spin', 'tumble', 'rayDrift', 'ripple', 'swirlFlow', 'flicker', 'churn', 'lightOrbit', 'hueCycles', 'breathCycles', 'breathAmount', 'rippleSpeed', 'crawl', 'shuffle', 'flare', 'fFlow']
    .concat(...OK.map((o) => o.params.filter((p) => p.integrate).map((p) => okKey(o.id, p.key))));

  function defaults(section) {
    const out = {};
    KEYS.forEach((k) => { if (!section || CONTROLS[k].section === section) out[k] = CONTROLS[k].def; });
    return out;
  }
  function sanitize(key, v) {
    const c = CONTROLS[key];
    if (!c) return undefined;
    if (c.type === 'color') return window.OrbPanel.normalizeHex(v) || undefined;
    if (c.type === 'toggle') return typeof v === 'boolean' ? v : undefined;
    if (c.type === 'select') return c.options.some((o) => o.value === v) ? v : undefined;
    const n = Number(v);
    if (!Number.isFinite(n)) return undefined;
    return Math.min(c.max, Math.max(c.min, Math.round(n / c.step) * c.step));
  }
  function sanitizeAll(obj) {
    const out = {};
    if (obj && typeof obj === 'object') {
      KEYS.forEach((k) => { if (k in obj) { const v = sanitize(k, obj[k]); if (v !== undefined) out[k] = v; } });
    }
    return out;
  }

  /* ── persisted state ── */
  let stored = {};
  try { stored = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}') || {}; } catch (e) { stored = {}; }
  const STYLES = [
    { id: 'plasma', label: 'Plasma', tip: 'Light filaments inside a swirling glass shell' },
    { id: 'marble', label: 'Marble', tip: 'Layered glowing volume inside a glass marble' },
    { id: 'hydrogen', label: 'Hydrogen', tip: 'Quantum orbital: rainbow probability lobes over dark metal (Orbkit)' },
    { id: 'nimbus', label: 'Nimbus', tip: 'Back-lit volumetric cloud with self-shadowing (Orbkit)' },
    { id: 'ion', label: 'Ion', tip: 'Plasma globe: filaments crawling from a hot nucleus to the glass (Orbkit)' },
    { id: 'mosaic', label: 'Mosaic', tip: 'LED tile wall lighting up in flowing blobs (Orbkit)' },
    { id: 'eye', label: 'Eye', tip: 'Flaming slit-pupil eye wreathed in fire' },
    { id: 'gradient', label: 'Gradient', tip: 'Soft glowing colour blend that breathes' },
    { id: 'iridescent', label: 'Iridescent', tip: 'Dark glass with a shifting thin-film rim' },
    { id: 'liquid', label: 'Liquid', tip: 'Glossy drop that ripples and breathes' },
  ].concat(FL ? FL.styles : []).concat(OK.map((o) => ({ id: o.id, label: o.label, tip: o.tip })));
  const isFluid = (id) => FLUID_IDS.includes(id);
  const FLUID_KEYS = Object.keys(FL_DEF);
  /* the Fluid section is shared by every fluid style; each style keeps its own tuning here */
  let fluidStore = stored.fluid && typeof stored.fluid === 'object' ? stored.fluid : {};
  function fluidValues(id) {
    return Object.assign({}, FL.panelDefaults(id), sanitizeAll(fluidStore[id]));
  }
  /* double-click and section reset go back to the current fluid style's own look */
  function setFluidDefaults(id) {
    if (!isFluid(id)) return;
    const d = FL.panelDefaults(id);
    FLUID_KEYS.forEach((k) => { CONTROLS[k].def = d[k]; if (SCHEMA_CTRL[k]) SCHEMA_CTRL[k].def = d[k]; });
  }
  /* Marble's lighting changed meaning (glow → studio-lit), so settings saved before it
     drop the reinterpreted values once */
  if (stored.values && !('marbleRough' in stored.values)) {
    ['marbleIntensity', 'marbleGloss', 'marbleLayers', 'marbleSoft', 'marbleWarp'].forEach((k) => { delete stored.values[k]; });
  }
  /* Orbkit values saved before their defaults became the idle presets start over once */
  if (stored.values && !stored.okIdle) Object.keys(stored.values).forEach((k) => { if (k.startsWith('k_')) delete stored.values[k]; });
  const values = Object.assign(defaults(), sanitizeAll(stored.values));
  values.style = stored.values && STYLES.some((x) => x.id === stored.values.style) ? stored.values.style : 'plasma';
  setFluidDefaults(values.style);
  values.state = stored.values && Core.STATES.includes(stored.values.state) ? stored.values.state : 'idle';
  const ui = {
    panelOpen: stored.ui && typeof stored.ui.panelOpen === 'boolean' ? stored.ui.panelOpen : true,
    collapsed: (stored.ui && stored.ui.collapsed && typeof stored.ui.collapsed === 'object') ? stored.ui.collapsed : {},
  };
  /* ── undo history ──
   * Snapshots of the look: every setting, the style and each fluid's own tuning. Not the agent
   * state, which is a preview mode. Changes are gathered until things go quiet, so one slider
   * drag or a run of arrow-key nudges is a single step. Kept for this session only. */
  const HISTORY_MAX = 100;
  const hist = { past: [], now: '', future: [], timer: 0 };
  const snapshot = () => JSON.stringify({ values: Object.assign({}, values, { state: undefined }), fluid: fluidStore });
  function queueHistory() {
    clearTimeout(hist.timer);
    hist.timer = setTimeout(recordHistory, 350);
  }
  function recordHistory() {
    clearTimeout(hist.timer);
    if (!hist.now) return;
    if (interacting > 0) { queueHistory(); return; }
    const s = snapshot();
    if (s === hist.now) return;
    hist.past.push(hist.now);
    if (hist.past.length > HISTORY_MAX) hist.past.shift();
    hist.now = s;
    hist.future = [];
    syncHistory();
  }
  let saveTimer = 0;
  function save() {
    queueHistory();
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      try { localStorage.setItem(STORAGE_KEY, JSON.stringify({ values, ui, fluid: fluidStore, okIdle: 1 })); } catch (e) { /* storage full or blocked */ }
    }, 150);
  }

  /* ── DOM ── */
  const canvas = document.getElementById('orb');
  const panelEl = document.getElementById('panel');
  const dockEl = document.getElementById('dock');
  const showBtn = document.getElementById('panel-show');
  const playBtn = document.getElementById('play');
  const progressEl = document.getElementById('progress');
  const timeEl = document.getElementById('time');
  const errorEl = document.getElementById('gl-error');
  const toastEl = document.getElementById('toast');

  let toastTimer = 0;
  function toast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.add('is-visible');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove('is-visible'), 1600);
  }

  function showError(err) {
    errorEl.textContent = String(err && err.message ? err.message : err);
    errorEl.hidden = false;
  }
  let renderer = null;
  try {
    renderer = Core.createRenderer(canvas);
    renderer.prepare(values.style);
  } catch (err) {
    renderer = null;
    showError(err);
  }

  /* ── animation state ── */
  const smooth = {};
  MOTION_KEYS.forEach((k) => { smooth[k] = values[k]; });
  const acc = Core.createClock();
  /* exports render the current agent state (never live sound) through their own driver */
  const exportDriver = Core.createDriver();
  const exportState = {
    values, motion: smooth, clock: acc,
    /* wrapper hairlines scale with the export so it matches the preview */
    get pxPerHeight() { return scale / canvas.height; },
    prepare(dt, snap) {
      return Core.drive(exportDriver, values, smooth, dt, acc.phase, { state: values.state, amount: values.aAmount / 100, snap });
    },
  };
  let recording = null; /* active video export; takes over frame timing */
  let playing = true;
  let dirty = true;

  const drag = { active: false, x: 0, y: 0, lastX: 0, lastY: 0, id: null };
  let interacting = 0; /* slider drags + canvas drag */
  let lowRes = false;
  let fpsEma = 60;
  let interactFrames = 0;

  let panelAnim = ui.panelOpen ? 1 : 0;

  /* ── controls ── */
  const handlers = {
    onChange(key, v) { values[key] = v; dirty = true; save(); panel.sync(values); if (key === 'loop') updateVideoNote(); if (key === 'transparent') syncTransparent(); thumbsFor(key); },
    onInteract(on) { setInteracting(on); },
    onCollapse(id, v) { ui.collapsed[id] = v; save(); },
    onResetSection(id) { applyValues(defaults(id)); if (id === 'fluid') delete fluidStore[values.style]; },
    onAction(action) {
      const key = action === 'shuffle' ? 'raySeed' : action === 'shuffleMarble' ? 'marbleSeed' : null;
      if (key) {
        let s;
        do { s = Math.floor(Math.random() * 1000); } while (s === values[key]);
        applyValues({ [key]: s });
      }
    },
  };
  const panel = window.OrbPanel.buildPanel(document.getElementById('sections'), SCHEMA, ui, handlers);
  panel.set(values);
  panel.sync(values);
  panel.setStyle(values.style);
  /* compact picker for narrow windows; the left dock replaces it on wide ones */
  const stylePicker = window.OrbPanel.buildStylePicker(document.getElementById('style-picker'), STYLES, values.style, setStyle);
  const dock = window.OrbPanel.buildStyleDock(document.getElementById('dock-body'), [
    { title: 'Studio', styles: STYLES.filter((x) => !isFluid(x.id) && !OK_IDS.includes(x.id)) },
    { title: 'Glass liquid', styles: STYLES.filter((x) => isFluid(x.id)) },
    { title: 'Orbkit', styles: STYLES.filter((x) => OK_IDS.includes(x.id)) },
  ], values.style, setStyle);
  function setStyle(id) {
    if (id === values.style) return;
    if (renderer) {
      try { renderer.prepare(id); } catch (err) { showError(err); return; }
    }
    const prev = values.style;
    if (isFluid(prev)) {
      fluidStore[prev] = {};
      FLUID_KEYS.forEach((k) => { fluidStore[prev][k] = values[k]; });
    }
    values.style = id;
    if (isFluid(id)) {
      setFluidDefaults(id);
      Object.assign(values, fluidValues(id));
      panel.set(values);
      panel.sync(values);
    }
    stylePicker.set(id);
    dock.set(id);
    panel.setStyle(id);
    dirty = true;
    save();
    queueThumb(prev);
    queueThumb(id);
  }

  /* ── undo / redo ── */
  const undoBtn = document.getElementById('undo');
  const redoBtn = document.getElementById('redo');
  const isMac = /Mac|iPhone|iPad/.test(navigator.platform);
  undoBtn.title = isMac ? 'Undo (⌘Z)' : 'Undo (Ctrl+Z)';
  redoBtn.title = isMac ? 'Redo (⇧⌘Z)' : 'Redo (Ctrl+Shift+Z)';
  function syncHistory() {
    undoBtn.disabled = !hist.past.length;
    redoBtn.disabled = !hist.future.length;
  }
  function travel(from, to) {
    if (recording || interacting > 0) return false;
    recordHistory(); /* a change made a moment ago counts as its own step */
    if (!hist[from].length) return false;
    const target = hist[from].pop();
    hist[to].push(hist.now);
    const s = JSON.parse(target);
    if (renderer) {
      try { renderer.prepare(s.values.style); } catch (err) { showError(err); }
    }
    const shared = [...SHARED].some((k) => values[k] !== s.values[k]);
    const prev = values.style;
    fluidStore = s.fluid;
    Object.assign(values, s.values);
    setFluidDefaults(values.style);
    panel.set(values);
    panel.sync(values);
    panel.setStyle(values.style);
    stylePicker.set(values.style);
    dock.set(values.style);
    if (values.style !== prev) dock.reveal(values.style);
    syncTransparent();
    updateVideoNote();
    hist.now = snapshot();
    syncHistory();
    dirty = true;
    save();
    if (shared) queueAllThumbs(); else { queueThumb(prev); queueThumb(values.style); }
    return true;
  }
  const undo = () => { if (travel('past', 'future')) toast('Undo'); };
  const redo = () => { if (travel('future', 'past')) toast('Redo'); };
  undoBtn.addEventListener('click', undo);
  redoBtn.addEventListener('click', redo);

  function syncTransparent() { document.body.classList.toggle('is-transparent', !!values.transparent); }
  syncTransparent();

  function applyValues(obj) {
    Object.assign(values, obj);
    panel.set(values);
    panel.sync(values);
    dirty = true;
    save();
    updateVideoNote();
    syncTransparent();
    Object.keys(obj).filter((k) => !['wrapper', 'wrapColor', 'transparent'].includes(k)).forEach(thumbsFor);
  }

  /* ── agent state + sound: the driver writes an effective copy of the settings each frame;
     the saved settings never change. Microphone = the user's voice (input), a file = the
     agent's (output), as in Orbkit. ── */
  const driver = Core.createDriver();
  let level = { all: 0, low: 0, mid: 0, high: 0 };
  let audioOn = false;
  function driveOpts(snap) {
    const o = { state: values.state, amount: values.aAmount / 100, snap };
    if (audioOn) {
      o.bands = level;
      if (window.OrbAudio.mode === 'mic') o.input = level.all; else o.output = 0.3 + 0.7 * level.all;
    }
    return o;
  }

  const soundInner = document.querySelector('#sec-sound .section-inner');
  const soundBox = document.createElement('div');
  soundBox.className = 'sound-src';
  soundBox.innerHTML = `
    <div class="btn-pair">
      <button type="button" class="wide-btn" id="snd-mic" aria-pressed="false">Microphone</button>
      <button type="button" class="wide-btn" id="snd-file" aria-pressed="false">Audio file…</button>
    </div>
    <input type="file" id="snd-input" accept="audio/*" hidden>
    <div class="sound-status">
      <span class="sound-label" id="snd-label">Off. Nothing leaves this browser.</span>
      <span class="meter" aria-hidden="true"><i data-b="low"></i><i data-b="mid"></i><i data-b="high"></i></span>
    </div>`;
  soundInner.insertBefore(soundBox, soundInner.firstChild);
  const sndMic = soundBox.querySelector('#snd-mic');
  const sndFile = soundBox.querySelector('#snd-file');
  const sndInput = soundBox.querySelector('#snd-input');
  const sndLabel = soundBox.querySelector('#snd-label');
  const meterBars = [...soundBox.querySelectorAll('.meter i')];
  function updateMeter(b) {
    level = b;
    meterBars.forEach((m) => { m.style.transform = `scaleY(${Math.max(0.06, b[m.dataset.b]).toFixed(3)})`; });
  }
  window.OrbAudio.onChange((mode, label) => {
    sndMic.setAttribute('aria-pressed', String(mode === 'mic'));
    sndFile.setAttribute('aria-pressed', String(mode === 'file'));
    sndMic.textContent = mode === 'mic' ? 'Stop mic' : 'Microphone';
    sndFile.textContent = mode === 'file' ? 'Stop file' : 'Audio file…';
    sndLabel.textContent = mode === 'mic' ? 'Listening to the microphone' : mode === 'file' ? `Playing ${label}` : 'Off. Nothing leaves this browser.';
    soundBox.classList.toggle('is-live', mode !== 'off');
    dirty = true;
  });
  sndMic.addEventListener('click', async () => {
    if (window.OrbAudio.mode === 'mic') { window.OrbAudio.stop(); return; }
    try { await window.OrbAudio.startMic(); toast('Microphone on'); }
    catch (e) { toast(e && e.name === 'NotAllowedError' ? 'Microphone access was blocked' : (e.message || 'Could not open the microphone')); }
  });
  sndFile.addEventListener('click', () => {
    if (window.OrbAudio.mode === 'file') { window.OrbAudio.stop(); return; }
    sndInput.click();
  });
  sndInput.addEventListener('change', async () => {
    const f = sndInput.files && sndInput.files[0];
    sndInput.value = '';
    if (!f) return;
    try { await window.OrbAudio.startFile(f); } catch (e) { toast(e.message || 'Could not play that file'); }
  });

  /* ── style previews: rendered off-screen one at a time, current settings, mid-loop ── */
  const THUMB_W = 200, THUMB_H = 150;
  const SHARED = new Set(['size', 'exposure', 'background', 'loop', 'spin', 'tumble', 'swirlFlow']);
  const thumbQueue = [];
  let thumbGL = null, thumbTimer = 0, thumbDebounce = 0;
  function thumbsFor(key) {
    if (key === 'aGain' || key === 'aAmount' || key === 'wrapper' || key === 'wrapColor' || key === 'transparent') return;
    clearTimeout(thumbDebounce);
    thumbDebounce = setTimeout(() => { if (SHARED.has(key)) queueAllThumbs(); else queueThumb(values.style); }, 500);
  }
  function queueThumb(id) {
    if (!thumbQueue.includes(id)) thumbQueue.push(id);
    if (!thumbTimer) thumbTimer = setTimeout(renderNextThumb, 120);
  }
  function queueAllThumbs() {
    queueThumb(values.style);
    STYLES.forEach((x) => queueThumb(x.id));
  }
  function renderNextThumb() {
    thumbTimer = 0;
    if (recording) { thumbTimer = setTimeout(renderNextThumb, 1000); return; }
    const id = thumbQueue.shift();
    if (!id) return;
    try {
      if (!thumbGL) {
        const c = document.createElement('canvas');
        c.width = THUMB_W; c.height = THUMB_H;
        thumbGL = { canvas: c, renderer: Core.createRenderer(c, { preserveDrawingBuffer: true }), u: Core.createUniforms() };
      }
      const v = Object.assign({}, values, isFluid(id) && id !== values.style ? fluidValues(id) : null, { style: id, wrapper: 'none', transparent: false });
      const clock = Core.createClock();
      Core.step(clock, v, v.loop, v.loop * 0.3);
      Core.fill(thumbGL.u, v, v, clock, { w: THUMB_W, h: THUMB_H, cx: THUMB_W / 2, cy: THUMB_H / 2 });
      thumbGL.renderer.draw(thumbGL.u);
      dock.setThumb(id, thumbGL.canvas.toDataURL('image/jpeg', 0.88));
    } catch (err) { /* a preview failing must never block the tool */ }
    if (thumbQueue.length) thumbTimer = setTimeout(renderNextThumb, 60);
  }

  function setInteracting(on) {
    interacting = Math.max(0, interacting + (on ? 1 : -1));
    if (interacting > 0 && on) { interactFrames = 0; }
    if (interacting === 0 && lowRes) { lowRes = false; resize(); }
  }

  document.getElementById('reset-all').addEventListener('click', () => {
    fluidStore = {};
    applyValues(defaults());
    queueAllThumbs();
    toast('All settings reset');
  });

  /* ── export ── */
  const exportBtn = document.getElementById('export-btn');
  const exportPop = document.getElementById('export-pop');
  const recEl = document.getElementById('rec');
  const recFill = document.getElementById('rec-fill');
  const recLabel = document.getElementById('rec-label');
  const parseSize = (id) => document.getElementById(id).value.split('x').map(Number);

  function setExportOpen(open) {
    exportPop.hidden = !open;
    exportBtn.setAttribute('aria-expanded', String(open));
  }
  exportBtn.addEventListener('click', () => setExportOpen(exportPop.hidden));
  document.addEventListener('pointerdown', (e) => {
    if (!exportPop.hidden && !exportPop.contains(e.target) && !exportBtn.contains(e.target)) setExportOpen(false);
  });
  exportPop.addEventListener('keydown', (e) => { if (e.key === 'Escape') { setExportOpen(false); exportBtn.focus(); } });
  exportPop.querySelectorAll('.seg-btn').forEach((b) => b.addEventListener('click', () => {
    exportPop.querySelectorAll('.seg-btn').forEach((x) => x.setAttribute('aria-selected', String(x === b)));
    exportPop.querySelectorAll('.export-tab').forEach((p) => { p.hidden = p.dataset.panel !== b.dataset.tab; });
  }));
  if (!window.OrbExport.canRecord()) {
    document.getElementById('export-video').disabled = true;
    document.getElementById('video-note').textContent = 'This browser cannot record video from a canvas.';
  }
  function updateVideoNote() {
    if (window.OrbExport.canRecord()) {
      document.getElementById('video-note').textContent = `Records one seamless ${values.loop}s loop in the ${values.state} state, in real time. Keep this tab in front while it records.`;
    }
  }

  document.getElementById('export-image').addEventListener('click', async () => {
    const [w, h] = parseSize('image-size');
    try { await window.OrbExport.exportImage(exportState, w, h); toast(`Saved ${w} × ${h} PNG`); }
    catch (e) { toast(e.message || 'Image export failed'); }
  });

  document.getElementById('export-video').addEventListener('click', () => {
    if (recording) return;
    const [w, h] = parseSize('video-size');
    setExportOpen(false);
    try {
      recording = window.OrbExport.recordLoop(exportState, w, h, {
        onEnd(cancelled) {
          recording = null;
          recEl.hidden = true;
          panelEl.inert = !ui.panelOpen;
          dockEl.inert = !ui.panelOpen;
          dirty = true;
          toast(cancelled ? 'Recording cancelled' : `Saved ${w} × ${h} loop`);
        },
      });
    } catch (e) { toast(e.message || 'Video export failed'); return; }
    panelEl.inert = true;
    dockEl.inert = true;
    recLabel.textContent = `Recording ${w} × ${h}`;
    recFill.style.transform = 'scaleX(0)';
    recEl.hidden = false;
    document.getElementById('rec-cancel').focus();
  });
  document.getElementById('rec-cancel').addEventListener('click', () => { if (recording) recording.cancel(); });

  document.getElementById('export-code-copy').addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(window.OrbExport.buildEmbed(values)); toast('Embed code copied'); }
    catch (e) { toast('Clipboard unavailable, use Download instead'); }
  });
  document.getElementById('export-code-dl').addEventListener('click', () => {
    window.OrbExport.download(new Blob([window.OrbExport.buildEmbed(values)], { type: 'text/html' }), 'orb.html');
    toast('Saved orb.html');
  });

  /* ── panel visibility ── */
  function setPanelOpen(open) {
    ui.panelOpen = open;
    panelEl.inert = !open;
    dockEl.inert = !open;
    showBtn.classList.toggle('is-visible', !open);
    if (open) { panelEl.classList.remove('is-hidden'); dockEl.classList.remove('is-hidden'); }
    save();
  }
  document.getElementById('panel-hide').addEventListener('click', () => { setPanelOpen(false); showBtn.focus(); });
  showBtn.addEventListener('click', () => setPanelOpen(true));
  setPanelOpen(ui.panelOpen);
  applyPanelTransform();

  function applyPanelTransform() {
    panelEl.style.transform = `translateX(${((1 - panelAnim) * 100).toFixed(3)}%)`;
    dockEl.style.transform = `translateX(${((panelAnim - 1) * 100).toFixed(3)}%)`;
    document.body.style.setProperty('--dock-x', `${(dockOcclusion()).toFixed(1)}px`);
    document.body.style.setProperty('--panel-x', `${(panelOcclusion()).toFixed(1)}px`);
    if (panelAnim < 0.001 && !ui.panelOpen) { panelEl.classList.add('is-hidden'); dockEl.classList.add('is-hidden'); }
  }
  /* both side panels cover the canvas only on wide windows; on narrow ones they overlay it */
  function dockOcclusion() { return window.innerWidth >= 900 ? DOCK_W * panelAnim : 0; }
  function panelOcclusion() { return window.innerWidth >= 640 ? PANEL_W * panelAnim : 0; }

  /* ── agent state ── */
  const stateBtns = [...document.querySelectorAll('.state-btn')];
  function setAgentState(st) {
    if (!Core.STATES.includes(st)) return;
    values.state = st;
    updateVideoNote();
    stateBtns.forEach((b) => {
      const on = b.dataset.state === st;
      b.setAttribute('aria-checked', String(on));
      b.tabIndex = on ? 0 : -1;
    });
    dirty = true;
    save();
  }
  stateBtns.forEach((b, i) => {
    b.addEventListener('click', () => setAgentState(b.dataset.state));
    b.addEventListener('keydown', (e) => {
      const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
      if (!d) return;
      e.preventDefault();
      const n = stateBtns[(i + d + stateBtns.length) % stateBtns.length];
      setAgentState(n.dataset.state);
      n.focus();
    });
  });
  setAgentState(values.state);
  hist.now = snapshot(); /* the starting point: loading and setup are not undoable */

  /* ── transport ── */
  function setPlaying(p) {
    playing = p;
    playBtn.classList.toggle('is-paused', !p);
    playBtn.setAttribute('aria-label', p ? 'Pause (Space)' : 'Play (Space)');
  }
  playBtn.addEventListener('click', () => setPlaying(!playing));

  /* ── canvas drag: rotate, release eases back into the animation ── */
  canvas.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || drag.active || recording) return;
    drag.active = true; drag.id = e.pointerId;
    drag.lastX = e.clientX; drag.lastY = e.clientY;
    canvas.setPointerCapture(e.pointerId);
    canvas.classList.add('is-dragging');
    setInteracting(true);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!drag.active || e.pointerId !== drag.id) return;
    const k = 6 / Math.max(1, window.innerHeight);
    drag.x += (e.clientX - drag.lastX) * k;
    drag.y -= (e.clientY - drag.lastY) * k;
    drag.lastX = e.clientX; drag.lastY = e.clientY;
    dirty = true;
  });
  function endDrag(e) {
    if (!drag.active || e.pointerId !== drag.id) return;
    drag.active = false;
    canvas.classList.remove('is-dragging');
    setInteracting(false);
  }
  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', endDrag);

  /* ── keyboard ── */
  /* ── licences & credits: a modal dialog, so it takes no room in the panel ── */
  const creditsDialog = document.getElementById('credits-dialog');
  window.OrbPanel.buildCredits(document.getElementById('credits-body'), CREDITS);
  let creditsOpener = null;
  document.querySelectorAll('[data-credits]').forEach((b) => b.addEventListener('click', () => { creditsOpener = b; creditsDialog.showModal(); }));
  document.getElementById('credits-close').addEventListener('click', () => creditsDialog.close());
  /* a click on the backdrop (outside the box) closes it */
  creditsDialog.addEventListener('click', (e) => { if (e.target === creditsDialog) creditsDialog.close(); });
  creditsDialog.addEventListener('close', () => { if (creditsOpener) creditsOpener.focus(); });

  window.addEventListener('keydown', (e) => {
    if (creditsDialog.open) return;
    const t = e.target;
    const typing = t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable);
    /* text fields keep their own undo; the colour picker swatch isn't one */
    const textField = typing && !['color', 'file'].includes(t.type);
    if (!textField && !e.altKey && (e.metaKey || e.ctrlKey)) {
      const k = e.key.toLowerCase();
      if (k === 'z' || (k === 'y' && e.ctrlKey)) {
        e.preventDefault();
        if (k === 'y' || e.shiftKey) redo(); else undo();
        return;
      }
    }
    if (typing || recording || e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.code === 'Space') { e.preventDefault(); setPlaying(!playing); }
    else if (e.key === 'h' || e.key === 'H') { e.preventDefault(); setPanelOpen(!ui.panelOpen); }
    else if (e.key === 's' || e.key === 'S') {
      const a = { plasma: 'shuffle', marble: 'shuffleMarble' }[values.style];
      if (a) { e.preventDefault(); handlers.onAction(a); }
    }
    else if (e.key === '1' || e.key === '2' || e.key === '3') { e.preventDefault(); setAgentState(Core.STATES[Number(e.key) - 1]); }
  });

  /* ── sizing ── */
  let cssW = 0, cssH = 0, scale = 1;
  function resize() {
    cssW = window.innerWidth;
    cssH = window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, MAX_DPR);
    scale = dpr * (lowRes ? LOW_RES_SCALE : 1);
    const w = Math.max(1, Math.round(cssW * scale));
    const h = Math.max(1, Math.round(cssH * scale));
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    dirty = true;
  }
  window.addEventListener('resize', () => { resize(); applyPanelTransform(); });
  resize();

  /* ── frame loop ── */
  const uniforms = Core.createUniforms();

  let last = performance.now();
  let raf = 0;

  function tick(now) {
    raf = requestAnimationFrame(tick);
    const dt = Math.min(0.1, Math.max(0, (now - last) / 1000));
    last = now;
    let active = dirty || playing || drag.active;

    /* ease motion values (~150ms settle) so speed changes never jump */
    const ke = 1 - Math.exp(-dt / 0.05);
    for (const k of MOTION_KEYS) {
      const d = values[k] - smooth[k];
      if (Math.abs(d) > 1e-4) { smooth[k] += d * ke; active = true; } else smooth[k] = values[k];
    }

    /* panel slide */
    const pTarget = ui.panelOpen ? 1 : 0;
    if (panelAnim !== pTarget) {
      panelAnim += (pTarget - panelAnim) * (1 - Math.exp(-dt / 0.055));
      if (Math.abs(pTarget - panelAnim) < 0.001) panelAnim = pTarget;
      applyPanelTransform();
      active = true;
    }

    /* drag release eases back to the animated pose */
    if (!drag.active && (drag.x !== 0 || drag.y !== 0)) {
      const kd = Math.exp(-dt * 3.5);
      drag.x *= kd; drag.y *= kd;
      if (Math.abs(drag.x) < 1e-4 && Math.abs(drag.y) < 1e-4) { drag.x = 0; drag.y = 0; }
      active = true;
    }

    /* video export drives the clock itself and the live view pauses */
    if (recording) {
      recording.frame(dt);
      if (recording) recFill.style.transform = `scaleX(${recording.progress.toFixed(4)})`;
      updateTransport();
      return;
    }

    /* advance the loop */
    if (audioOn || window.OrbAudio.mode !== 'off') {
      const b = window.OrbAudio.sample(dt, values.aGain / 100);
      audioOn = window.OrbAudio.active;
      updateMeter(b);
    }
    /* states and sound move the orb, so the driver runs every frame it is visible */
    Core.drive(driver, values, smooth, playing ? dt : 0, acc.phase, driveOpts(false));
    if (values.state !== 'idle' || audioOn || driver.w.idle < 0.999) active = true;
    if (playing && dt > 0) Core.step(acc, driver.motion, values.loop, dt * driver.rate);

    /* adaptive resolution while dragging */
    if (dt > 0) fpsEma += (1 / dt - fpsEma) * 0.15;
    if (interacting > 0) {
      interactFrames++;
      if (!lowRes && interactFrames > 8 && fpsEma < 50) { lowRes = true; resize(); }
    }

    updateTransport();
    if (!active || !renderer) return;
    dirty = false;
    draw();
  }

  function draw() {
    const left = dockOcclusion();
    const x0 = Math.round(left * scale);
    const vw = Math.max(1, Math.round((cssW - left - panelOcclusion()) * scale));
    const vh = canvas.height;
    const u = uniforms;
    Core.fill(u, driver.values, driver.motion, acc, { x0, w: vw, h: vh, cx: vw / 2, cy: vh / 2, dragX: drag.x, dragY: drag.y, px: scale });
    renderer.draw(u);
  }

  function updateTransport() {
    progressEl.style.transform = `scaleX(${acc.phase.toFixed(4)})`;
    timeEl.textContent = `${(acc.phase * values.loop).toFixed(1)}s / ${values.loop}s`;
  }

  /* stop the loop when the tab is hidden */
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { cancelAnimationFrame(raf); raf = 0; }
    else if (!raf) { last = performance.now(); dirty = true; raf = requestAnimationFrame(tick); }
  });

  updateVideoNote();
  setPlaying(true);
  raf = requestAnimationFrame(tick);
  queueAllThumbs();
  dock.reveal(values.style);

  /* debug/test hook */
  window.__orb = { values, acc, get fps() { return fpsEma; }, get lowRes() { return lowRes; }, get live() { return driver; } };
})();
