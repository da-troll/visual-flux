# Redesign directions (rework night 2026-12-12)

Mocks on real content: every stage picture is a frame from the fixed renderer (no glow, no strobe, treble tilt, centred Lissajous) playing the five built-in showcase tracks, captured with `harness.html`. `make-mocks.mjs` builds all three. 1440 and 390, light and dark: `<dir>/<dir>-<width>-<theme>.png`. The stage stays dark in every theme; only the chrome changes.

Shared by all three: five built-in tracks synthesised in the browser (no files, no licences), so the app makes sound on a first visit and on a phone (D5, D20); named palettes (D6); Phosphor icons, no emojis, no glass (D1, D2); own sliders (R1); the export format is chosen separately from the live view, so the live stage can fill the screen (D9).

- **A, Deck.** The stage fills the width under a slim header (now playing, BPM, Full screen). One deck below with five labelled columns: Tracks (built-ins, Open a file, Microphone), Mode (with its 1 to 7 keys), Palette (named swatches), Tune (Response and four bands), Export (format, Record loop as the one primary action, Save frame, Copy link, the keyboard line). The chosen export format shows as a crop guide on the stage. Graphite with amber. Phone: stage, now-playing row with play, then tabs Tracks / Look / Tune / Export.
- **B, Theatre.** The stage is the whole screen; one solid bar at the bottom (track list, play, the seven modes, Look, Export, full screen) and solid sheets for palette and tune. Ink and magenta.
- **C, Loop maker.** Export first: a phone-shaped 9:16 preview in the middle, a Crate of tracks on the left, Format (Spotify Canvas, Reel, Square, Video header) and Palette on the right with Record 8 s loop. Paper and ink green.

Pick (Wilson): **A**. Every control sits under a word, which is the D7 fix, and nothing is hidden behind a sheet, so a first-time visitor sees what the app can do. It fills 1440 and 1920 by construction: the stage takes the width and the deck the rest. B is the most beautiful screen but it hides the palette, tune and export behind two buttons and leaves modes as a row of tiny words on a phone. C is the clearest pitch for one job (canvas loops) but makes listening a side feature and its Crate column is half empty at 1440 (R11).

One change away for A: the deck is taller than the 900 px viewport at 1440 (Tracks runs under the fold); the stage shrinks to fit so the deck shows whole, and Tracks scrolls inside its column only if there are more than six.
