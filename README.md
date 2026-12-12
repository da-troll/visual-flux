<div align="center">

<pre>
██╗░░░██╗██╗███████╗██╗░░░██╗░█████╗░██╗░░░░░░░░░███████╗██╗░░░░░██╗░░░██╗██╗░░██╗
██║░░░██║██║██╔════╝██║░░░██║██╔══██╗██║░░░░░░░░░██╔════╝██║░░░░░██║░░░██║╚██╗██╔╝
██║░░░██║██║███████╗██║░░░██║███████║██║░░░░░░░░░█████╗░░██║░░░░░██║░░░██║░╚███╔╝░
╚██╗░██╔╝██║╚════██║██║░░░██║██╔══██║██║░░░░░░░░░██╔══╝░░██║░░░░░██║░░░██║░██╔██╗░
░╚████╔╝░██║███████║╚██████╔╝██║░░██║███████╗░░░░██║░░░░░███████╗╚██████╔╝██╔╝░██╗
░░╚═══╝░░╚═╝╚══════╝░╚═════╝░╚═╝░░╚═╝╚══════╝░░░░╚═╝░░░░░╚══════╝░╚═════╝░╚═╝░░╚═╝
</pre>

**S E E &nbsp; T H E &nbsp; S O U N D**

</div>

Play a built-in track, your own file or the microphone and watch it move. Seven canvas modes, eight named palettes, kick-driven tempo detection, and frames or 5 second loops exported at 16:9, 1:1, 4:5 or 9:16 for Spotify Canvas, Reels or a video header. No backend, no install: it runs in the browser.

**Live:** <https://clawfactory.trollefsen.com/2026-05-19-visualizer/>

## Project structure

```
.
├── index.html            # Vite entry: title, description, mounts #root
├── vite.config.ts        # base path; out-next unless OUT_DIR=out; react-native-fs stub for jsmediatags
├── scripts/
│   ├── smoke.mjs         # functional smoke against a served build
│   └── shots.mjs         # proof screenshots, every state, 1440 / 1920 / 390, dark and light
├── design/d1/            # rework 2026-12-12: three directions (A picked), harness.html captures real frames
└── src/
    ├── App.tsx           # header, stage, deck (Tracks, Mode, Palette, Tune, Export), phone tabs, export
    ├── Fader.tsx         # the app's own slider (pointer, keys, aria slider)
    ├── showcase.ts       # five built-in tracks rendered with OfflineAudioContext, WAV encoder, cover art
    ├── audio.ts          # AudioContext graph, file or mic source, kick-onset beat and tempo
    ├── visualizers.ts    # the seven modes, plus the idle signal for the empty stage
    ├── palettes.ts       # eight palettes and the blend between them
    └── permalink.ts      # mode, palette, format and tuning in the URL hash
```

## Features

- **Built-in tracks**: Artemis Two Step (house, 124), Extra Time in Toronto (drum and bass, 172), Cortina Night Slalom (synthwave, 100), Comet Tail, Slowly (lo-fi, 84), Mexico City Kickoff (techno, 132). Synthesised in the browser from short patterns, so nothing is downloaded or licensed. Artists are made up.
- **Your audio**: drop a file anywhere or use Open a file (ID3 title, artist and cover via jsmediatags), or the microphone with a sensitivity fader
- **Seven modes**: bars, wave, spectrogram, radial, Lissajous, constellation, particles
- **Tempo**: kick onsets in the 64 to 215 Hz band, rolling median, settles within a few bars
- **Palettes**: Amber, Synthwave, Neon, Forest, Fire, Ocean, Monochrome, Chromatic (hue from frequency)
- **Tune**: response (fast to smooth) and sub, bass, mid, treble gain
- **Export**: pick a format and the stage shows its crop; Save frame (PNG, long side 1920) and Record 5 s loop (WebM with audio)
- **Copy link to this look**: mode, palette, format and tuning in the URL hash

## Keyboard

| Key | Action |
|-----|--------|
| `1` to `7` | Switch mode |
| `Space` | Play or pause |
| `F` | Full screen |

## Build

```bash
pnpm install
pnpm exec vite                     # dev server
pnpm exec vite build               # writes out-next/ (safe while testing)
OUT_DIR=out pnpm exec vite build   # writes out/, the folder Caddy serves live
```

## Tech stack

React 19, TypeScript, Vite, Web Audio API (`AnalyserNode`, `OfflineAudioContext`), canvas2D, `jsmediatags`, `MediaRecorder`, Phosphor icons, Manrope

## License

Apache License 2.0, see [`LICENSE`](LICENSE).
