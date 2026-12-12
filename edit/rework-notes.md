# Rework notes: Visual Flux (rework night 2026-12-12)

Before-state. Walk of the live build (`out/` as Caddy serves it, built 2026-06-19), one route `/`, at 1440x900, 1920x1080 and 390x844 (touch), dpr 2, dark. Walked: the empty stage, Load audio with a 12 s 120 BPM test track (kick, hat, bass and lead), all seven modes in turn, Bands opened, the 9:16 aspect, the microphone (fake device). No console errors. design-lint on src and index.html: 31 hits (most are em dashes in comments).

## Defects

| # | Defect | Rule | Fixed |
|---|---|---|---|
| D1 | Emojis as icons on every action: framed picture (PNG), microphone, link, record dot, play and pause, the fullscreen glyph renders as an empty box (tofu) | banned 2 | x Phosphor icons with words on every action |
| D2 | Every stroke and bar is drawn with canvas `shadowBlur` glow; track card, BPM badge and toast are frosted `backdrop-filter` panels | banned 3, 12 | x no shadowBlur anywhere; solid header, deck and status; no backdrop blur |
| D3 | Beat flash fills the whole canvas with the primary colour at 30 percent: on a steady kick the stage strobes amber (the 1440 bands shot and the 390 shots are a solid amber frame) | motion / a11y (flashing) | x beat lifts the background by 6 percent at most, 0 under reduced motion |
| D4 | Native range inputs for Response, mic Sensitivity and the four band sliders; `title` tooltips on palette chips, PNG, Loop, Copy link, Fullscreen | R1 | x own Fader (pointer, arrows, Home/End, aria slider); no title tooltips |
| D5 | No sound on a first visit: the stage says "Drag an audio file anywhere", so on a phone or a machine with no audio file the app does nothing. The last demo take was filmed without audio for this reason (DEMO_SKIPPED in October, "nocap" take) | states / showcase | x five built-in tracks synthesised in the browser; a start view with Play; an idle signal draws the chosen mode before any sound |
| D6 | Palette chips are unlabelled conic-gradient pies; you cannot tell Synthwave from Neon without hovering, and on touch you cannot at all. A palette is named "Trollspace" and the tab title ends "· trollspace" (household brand in a public demo) | UX / audience | x palettes listed by name with a two-tone swatch and a tone ring; Trollspace renamed Amber (old links still open); tab title is the product name |
| D7 | Controls are one undifferentiated wall: 7 modes, 8 chips, 4 aspects, Fullscreen, Load, Pause, Mic, Response, PNG, Loop, Copy link, Bands, all the same weight in two rows; no primary action; the empty-state hint points at a button ("click Load") 600 px away | R7 | x labelled deck: Tracks, Mode, Palette, Tune, Export; Record loop is the one primary |
| D8 | 390: 15 buttons in five wrapped rows take 223 px; the 16:9 canvas is 200 px tall with ~300 px of blank page above and below it; the track card and BPM badge cover a third of the canvas | layout / R11 | x phone: full-width stage, now-playing row with play, tabs Tracks / Look / Tune / Export; nothing covers the picture |
| D9 | 1440 and 1920 at 9:16, 1:1, 4:5: the frame is centred with two blank side columns of 40 percent of the screen each; nothing uses them | R11 | x the live stage fills the screen at every format; the format is a crop guide (desktop always, phone on the Export tab or while recording); Save frame and Record use it |
| D10 | Bars: with the test track the right 45 percent of the bars stay at zero (above ~3 kHz); the band is drawn but never moves | correctness (core) | x bars stop at 16 kHz and tilt +3 dB per octave above 400 Hz; the whole row moves |
| D11 | Lissajous draws a small knot off-centre (right of middle at 1440, a 20 px blob at 390); Constellation is a few dim dots on black; Wave uses the middle third of the height | correctness / look | x Lissajous is a centred phase portrait with auto-gain; Constellation fills the frame as an ellipse, brighter stars; Wave auto-gains to the height |
| D12 | Spectrogram restarts empty on every mode switch and resize, so for the first seconds it is a 10 px strip at the right edge | states | x spectrogram scrolls in proportion to width, fills in about ten seconds |
| D13 | BPM badge shows an em dash before a tempo is found and while the mic is open; no word for "listening" | banned 4 / states | x BPM reads "Finding the tempo" until there is one; mic too |
| D14 | Track card shows the file name with "Unknown artist" and an empty grey square when the file has no tags | copy / states | x untagged file reads "From your file" with a waveform tile; built-ins have cover art |
| D15 | Loop 9:16 is disabled with no reason until audio plays; PNG saves a black frame when idle; no visible progress beyond a 2 px bar; errors and confirmations are a toast that vanishes in 2.2 s | states | x disabled Record says why in words; Save frame waits for sound; recording counts down in the button and on the guide; status line stays 4 s, errors say what to do |
| D16 | Uppercase letter-spaced 9 to 10 px labels (RESPONSE, BPM, BANDS, band names); system UI stack with Roboto; font sizes 9, 10, 11 px off the scale | type | x Manrope plus JetBrains Mono for numbers; 12 px minimum, sentence case, no letter-spaced caps |
| D17 | Transitions use `ease` and `linear`; buttons have no focus ring beyond the browser default, no pressed state | motion / states | x cubic-bezier(0.22, 1, 0.36, 1) everywhere, 0.98 press, accent focus ring |
| D18 | Keyboard: Space toggles play only for files, 1 to 7 switch mode, F fullscreen: none of it is shown anywhere | UX | x Keys block in the Export column (1 to 7, Space, F); mode numbers beside each mode |
| D19 | npm lockfile (pnpm is the house rule for reworks); Vite writes straight into the live `out/` and empties it | build | x pnpm; Vite writes out-next unless OUT_DIR=out |
| D20 | Showcase: no tracks to show, so a demo is an empty stage or the mic; title and artist read "beat, Unknown artist" | showcase data | x five tracks with playful names from 2026 news (Artemis II, World Cup, Milano Cortina), fictional artists |

## Design
Three directions in design/d1 (README there). Eve picked A, Deck (2026-12-12 23:17 CET), with five changes:
- [x] the deck shows whole at 1440x900 and 1920 (stage takes what is left)
- [x] no column ends short: Mode is one column of seven; Keys moved under Export
- [x] 1 px tone ring on every swatch (Monochrome on light)
- [x] phone crop guide only on the Export tab or while recording
- [x] muted ochre accent in dark too (#d6982c), not the stock amber

## Walk follow-ups
- [x] Radial redrawn: mirrored log-spectrum spokes around a waveform ring, no seam; empty-space probe flagged the old thin ring at 1440 and 1920, now ok.
- [x] Eve walk round 1 bounce 1, tempo: median of folded beat intervals, shown only after it has held within 2 BPM for 3 s, and the last confirmed value is kept. Comet now kicks four to the bar and reads 84. Smoke samples all 5 tracks once a second for 12 s, fails on any shown value more than 2 BPM off, and needs the last 3 samples settled. Control: the new check fails on the old build (comet 81 to 71, artemis climbing from 86, extra-time dipping to 165).
- [x] Eve walk round 1 bounce 2, R2: Tracks and Palette lists sorted A to Z. Mode keeps its 1 to 7 key order, which the keys line names.
- [x] Eve walk round 1 bounce 3: the spectrogram stretches what it has across the full width while the history fills, so there is no black left side.
- [x] Eve walk round 1 bounce 4: constellation redrawn with 220 stars on a golden-angle field, each listening to its own log-spaced frequency, sized by the stage, and joined by lines when both ends are loud. Bright at 1920.
- [x] Found while checking the reshoot: the deck dropped 44 px a moment into playback because the "Play a track to record" hint was removed, and the 1440 dark spectrogram shot showed a stray hover on Chromatic. The hint now keeps its space and is hidden while playing. Smoke asserts the deck does not move. Control: reverting the fix fails it (472 then 516).
- [x] Shot waits raised to 13 s so every shot shows the settled tempo.

## Name
name: Hertz So Good (was Visual Flux: Visual is a generic label and flux needs explaining). Hurts so good with Hz in it: the spectrum is the mechanism. Eve's pick 2026-12-12 over Bassquiat, which breaks aloud (bass says base). Slug, URL and repo unchanged.
