# Rework notes: Visual Flux (rework night 2026-12-12)

Before-state. Walk of the live build (`out/` as Caddy serves it, built 2026-06-19), one route `/`, at 1440x900, 1920x1080 and 390x844 (touch), dpr 2, dark. Walked: the empty stage, Load audio with a 12 s 120 BPM test track (kick, hat, bass and lead), all seven modes in turn, Bands opened, the 9:16 aspect, the microphone (fake device). No console errors. design-lint on src and index.html: 31 hits (most are em dashes in comments).

## Defects

| # | Defect | Rule | Fixed |
|---|---|---|---|
| D1 | Emojis as icons on every action: framed picture (PNG), microphone, link, record dot, play and pause, the fullscreen glyph renders as an empty box (tofu) | banned 2 | |
| D2 | Every stroke and bar is drawn with canvas `shadowBlur` glow; track card, BPM badge and toast are frosted `backdrop-filter` panels | banned 3, 12 | |
| D3 | Beat flash fills the whole canvas with the primary colour at 30 percent: on a steady kick the stage strobes amber (the 1440 bands shot and the 390 shots are a solid amber frame) | motion / a11y (flashing) | |
| D4 | Native range inputs for Response, mic Sensitivity and the four band sliders; `title` tooltips on palette chips, PNG, Loop, Copy link, Fullscreen | R1 | |
| D5 | No sound on a first visit: the stage says "Drag an audio file anywhere", so on a phone or a machine with no audio file the app does nothing. The last demo take was filmed without audio for this reason (DEMO_SKIPPED in October, "nocap" take) | states / showcase | |
| D6 | Palette chips are unlabelled conic-gradient pies; you cannot tell Synthwave from Neon without hovering, and on touch you cannot at all. A palette is named "Trollspace" and the tab title ends "· trollspace" (household brand in a public demo) | UX / audience | |
| D7 | Controls are one undifferentiated wall: 7 modes, 8 chips, 4 aspects, Fullscreen, Load, Pause, Mic, Response, PNG, Loop, Copy link, Bands, all the same weight in two rows; no primary action; the empty-state hint points at a button ("click Load") 600 px away | R7 | |
| D8 | 390: 15 buttons in five wrapped rows take 223 px; the 16:9 canvas is 200 px tall with ~300 px of blank page above and below it; the track card and BPM badge cover a third of the canvas | layout / R11 | |
| D9 | 1440 and 1920 at 9:16, 1:1, 4:5: the frame is centred with two blank side columns of 40 percent of the screen each; nothing uses them | R11 | |
| D10 | Bars: with the test track the right 45 percent of the bars stay at zero (above ~3 kHz); the band is drawn but never moves | correctness (core) | |
| D11 | Lissajous draws a small knot off-centre (right of middle at 1440, a 20 px blob at 390); Constellation is a few dim dots on black; Wave uses the middle third of the height | correctness / look | |
| D12 | Spectrogram restarts empty on every mode switch and resize, so for the first seconds it is a 10 px strip at the right edge | states | |
| D13 | BPM badge shows an em dash before a tempo is found and while the mic is open; no word for "listening" | banned 4 / states | |
| D14 | Track card shows the file name with "Unknown artist" and an empty grey square when the file has no tags | copy / states | |
| D15 | Loop 9:16 is disabled with no reason until audio plays; PNG saves a black frame when idle; no visible progress beyond a 2 px bar; errors and confirmations are a toast that vanishes in 2.2 s | states | |
| D16 | Uppercase letter-spaced 9 to 10 px labels (RESPONSE, BPM, BANDS, band names); system UI stack with Roboto; font sizes 9, 10, 11 px off the scale | type | |
| D17 | Transitions use `ease` and `linear`; buttons have no focus ring beyond the browser default, no pressed state | motion / states | |
| D18 | Keyboard: Space toggles play only for files, 1 to 7 switch mode, F fullscreen: none of it is shown anywhere | UX | |
| D19 | npm lockfile (pnpm is the house rule for reworks); Vite writes straight into the live `out/` and empties it | build | |
| D20 | Showcase: no tracks to show, so a demo is an empty stage or the mic; title and artist read "beat, Unknown artist" | showcase data | |

## Design
(three directions in design/d1, sent to Eve)

## Name
(pending)
