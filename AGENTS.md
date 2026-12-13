# AGENTS.md: Hertz So Good

Operating manual for agents working on this repo. `CLAUDE.md` is a symlink to this file; edit this one.

## What it is

A static, browser-only music visualizer. Play a built-in track, your own audio file or the microphone; seven Canvas2D modes react to it; export a PNG frame or a 5 second WebM loop at 16:9, 1:1, 4:5 or 9:16. No backend. The folder is `2026-05-19-visualizer`, the repo `da-troll/visual-flux` (the app was called Visual Flux until the 2026-12-12 rework); the product name lives in `src/App.tsx` (the `wm` heading), `index.html` and `metadata.json`.

## Layout

| Path | Job |
|---|---|
| `src/App.tsx` | Everything on screen: header, stage (ResizeObserver, crop guide), start card, deck (Tracks, Mode, Palette, Tune, Export), phone tabs, full screen, export, permalink restore |
| `src/audio.ts` | AudioEngine: one AudioContext, file or mic source, two analysers (fftSize 2048), kick-onset beat on bins 3 to 9 with an adaptive threshold, rolling-median BPM |
| `src/visualizers.ts` | The seven draw functions, `MODE_LIST`, and `idleSignal(now)`, a fake frame that keeps the empty stage alive behind the start card |
| `src/showcase.ts` | The five built-in tracks, rendered with OfflineAudioContext from short step patterns, encoded to WAV, cached as File objects, plus SVG cover art |
| `src/palettes.ts` | Eight palettes and the 500 ms blend |
| `src/permalink.ts` | Mode, palette, format and tuning in the URL hash |
| `src/Fader.tsx` | The app's own slider (role=slider, pointer capture, arrows, PageUp/Down, Home/End). Never a native range input |
| `scripts/smoke.mjs` | Functional smoke, incl. tempo per track, at 1920 dpr 2 and at CPU throttle 4x |
| `scripts/check-take.py` | Refuses a demo take whose tempo readout is more than 2 BPM off (templates from `take-templates.mjs`, regions in `take-regions.json`) |
| `scripts/shots.mjs` | Proof screenshots at 1440, 1920 and 390, dark and light |
| `scripts/demo-scenes.json` | Hand-authored demo plan; built-in tracks only, ends on two hovers |
| `design/d1/` | Rework 2026-12-12 directions A, B, C; A ("Deck") picked |

## Build and run

- pnpm only. `pnpm exec vite build` writes `out-next/`. Only `OUT_DIR=out pnpm exec vite build` writes `out/`, the folder Caddy serves live. The config whitelists exactly `out` and `out-next`; anything else (an empty `OUT_DIR=` included) falls back to `out-next`. Never build into `out/` while testing.
- Dev: `pnpm exec vite --host 127.0.0.1 --port <p>`; the app lives under `/2026-05-19-visualizer/`.
- Smoke: `node scripts/smoke.mjs <url> <a short wav>`; it imports Playwright from the box's shared install and launches Chromium with autoplay allowed and a fake mic.

## Rules that bite here

- The built-in tracks are made in the browser on purpose: nothing downloaded, nothing licensed, nothing from the household. Track and artist names are invented. Keep it that way for the public demo.
- Tempo detection needs regular kicks on the beat and bass OFF the kick steps; a new showcase pattern that breaks either makes the BPM wander. The smoke test waits for 124 plus or minus 5.
- Below about 15 fps (frame average over 66 ms) the tempo stays on Finding: kicks get missed and a wrong tempo looked settled (87 for 132 at throttle 4x). Do not lower the gate without the throttle smoke block passing.
- Run `python3 scripts/check-take.py <url> edit/_raw_debug/raw_*.webm` on every new take before it replaces demo.mp4; the recorder films under load.
- `playShowcase` stops the engine and clears the BPM before rendering a new track, or the old tempo leaks into the new one.
- No glow (`shadowBlur`), no em dashes or CJK in shipped text, no emoji, Phosphor icons only, no title tooltips (design skill and finalize lint).
- Old share links used the palette id `trollspace`; `OLD_PALETTE_IDS` maps it to `amber`. Do not remove the alias.
- The crop guide on phones shows only on the Export tab or while recording; on desktop it is always on.

## Rework history

Rework night 2026-12-12 (HIVE-1936): notes in `edit/rework-notes.md` (D1 to D20), directions in `design/d1`, proof shots in `proof/` (PNG files are not committed).
