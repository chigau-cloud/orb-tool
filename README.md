# Orb Tool

A browser tool for designing animated orbs, the kind used for voice and AI
agents. Tune the look with live controls, preview agent states, then export a
still image, a seamless video loop or a standalone code embed.

Plain HTML, CSS and JavaScript with raw WebGL. No build step, no dependencies.

## Features

- **32 styles**: Plasma, Marble, Eye, Gradient, Iridescent and Liquid, 14 Orbkit orbs and 12 glass-liquid fluids, with a preview dock to switch between them.
- **Agent states**: Idle, Thinking and Speaking, as in Orbkit. Keys `1` `2` `3`.
- **Sound**: the orb can react to your microphone or an audio file. Everything stays in the browser.
- **Seamless loops**: every motion setting counts whole cycles per loop, so videos loop without a jump.
- **Wrappers**: glass bubble, ring, dotted bezel, ticks, reticle, grid, halftone, scanlines.
- **Transparent background** for PNG and code exports.
- **Export**: PNG, WebM/MP4 loop, or a self-contained HTML/JS embed with `setState()`, `setVolumes()` and `set()`.
- Settings are saved in your browser. `Space` plays or pauses, `H` hides the panels, `S` shuffles Plasma and Marble, `Cmd`/`Ctrl`+`Z` undoes, double-click a slider to reset it.

## Run it

Serve the folder with any static server, then open it:

```bash
python3 -m http.server 4173
```


## Credits and licences

This tool builds on work by zzzzshawn (Orbkit), LerSent001 and Matt
Rossman / Codrops. See [CREDITS.md](CREDITS.md) for every source, and the
Licences & credits link in the tool for a summary.

The code is [MIT](LICENSE). Keep the third-party MIT notices with any copy.
