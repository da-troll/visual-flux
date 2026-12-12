// Built-in showcase tracks, synthesised in the browser with an OfflineAudioContext.
// No audio files ship and nothing is licensed: each track is a few bars of drums, bass,
// chords and a lead, rendered once to a WAV and played through the normal file path.

export interface ShowcaseTrack {
  id: string;
  title: string;
  artist: string;
  genre: string;
  bpm: number;
  bars: number;
  root: number; // MIDI note of the key's root (bass octave)
  minor: boolean;
  chords: number[]; // scale degrees, one per bar, cycled
  kick: string; snare: string; hat: string; bass: string; lead: string; // 16-step patterns
  leadNotes: number[]; // scale degrees cycled over lead hits
  bassWave: OscillatorType;
  leadWave: OscillatorType;
  cover: [string, string, string]; // background, shape, accent
}

// Steps: x = hit, o = open hat / accent, . = rest.
export const SHOWCASE: ShowcaseTrack[] = [
  {
    id: 'artemis', title: 'Artemis Two Step', artist: 'Halfway Orbit', genre: 'House', bpm: 124, bars: 8,
    root: 36, minor: true, chords: [0, 5, 3, 4],
    kick: 'x...x...x...x...', snare: '....x.......x...', hat: '..o...o...o...o.', bass: '..x...x...x..xx.', lead: 'x.x...x.x...x...',
    leadNotes: [4, 2, 0, 2, 4, 6, 4, 2], bassWave: 'sawtooth', leadWave: 'square',
    cover: ['#1d2b3a', '#e8d9b5', '#f07a4a'],
  },
  {
    id: 'extra-time', title: 'Extra Time in Toronto', artist: 'The Late Kickoffs', genre: 'Drum and bass', bpm: 172, bars: 8,
    root: 38, minor: true, chords: [0, 0, 5, 6],
    kick: 'x...x...x...x...', snare: '..x.......x.....', hat: 'xxxxxxxxxxxxxxxx', bass: '.x....x...x..x..', lead: '..x.....x.x.....',
    leadNotes: [0, 4, 7, 4, 2], bassWave: 'sawtooth', leadWave: 'sawtooth',
    cover: ['#122620', '#c9f27a', '#f2f2ea'],
  },
  {
    id: 'cortina', title: 'Cortina Night Slalom', artist: 'Neon Pistes', genre: 'Synthwave', bpm: 100, bars: 8,
    root: 33, minor: true, chords: [0, 5, 2, 6],
    kick: 'x.......x.......', snare: '....x.......x...', hat: 'x.x.x.x.x.x.x.x.', bass: '..xx..xx..xx..xx', lead: 'x...x...x.x.x...',
    leadNotes: [7, 6, 4, 6, 7, 9, 7, 4], bassWave: 'sawtooth', leadWave: 'square',
    cover: ['#241a3d', '#ff9f68', '#ffe2a8'],
  },
  {
    id: 'comet', title: 'Comet Tail, Slowly', artist: 'Paper Satellites', genre: 'Lo-fi', bpm: 84, bars: 8,
    root: 41, minor: false, chords: [0, 5, 3, 4],
    kick: 'x...x...x...x...', snare: '....x.......x...', hat: 'x.x.x.xxx.x.x.x.', bass: 'x.......x.......', lead: '..x...x.....x...',
    leadNotes: [2, 4, 1, 0], bassWave: 'triangle', leadWave: 'triangle',
    cover: ['#3b2f2a', '#d8b48a', '#8fb7a8'],
  },
  {
    id: 'kickoff', title: 'Mexico City Kickoff', artist: 'Lumen Drift', genre: 'Techno', bpm: 132, bars: 8,
    root: 35, minor: true, chords: [0, 0, 1, 0],
    kick: 'x...x...x...x...', snare: '........x.......', hat: '..x...x...x...x.', bass: '.xx..xx..xx..xx.', lead: '.x..x..x..x..x..',
    leadNotes: [0, 0, 3, 0, 5, 0, 3, 1], bassWave: 'square', leadWave: 'sawtooth',
    cover: ['#0f1a17', '#e5483a', '#f3efe6'],
  },
];

const MAJOR = [0, 2, 4, 5, 7, 9, 11];
const MINOR = [0, 2, 3, 5, 7, 8, 10];
const hz = (m: number) => 440 * Math.pow(2, (m - 69) / 12);
SHOWCASE.sort((a, b) => a.title.localeCompare(b.title, 'en')); // R2: alphabetical; Artemis stays first, the start button plays it
export const degree = (t: ShowcaseTrack, d: number) => {
  const s = t.minor ? MINOR : MAJOR;
  return t.root + 12 * Math.floor(d / 7) + s[((d % 7) + 7) % 7];
};

export async function renderTrack(t: ShowcaseTrack, sampleRate = 44100): Promise<AudioBuffer> {
  const step = 60 / t.bpm / 4;
  const len = t.bars * 16 * step;
  const ctx = new OfflineAudioContext(2, Math.ceil(len * sampleRate), sampleRate);
  const master = ctx.createDynamicsCompressor();
  master.threshold.value = -14; master.ratio.value = 4;
  const out = ctx.createGain(); out.gain.value = 0.9;
  master.connect(out).connect(ctx.destination);

  const noise = ctx.createBuffer(1, sampleRate, sampleRate);
  const nd = noise.getChannelData(0);
  let seed = 7;
  for (let i = 0; i < nd.length; i++) { seed = (seed * 16807) % 2147483647; nd[i] = (seed / 2147483647) * 2 - 1; }

  const env = (g: GainNode, at: number, peak: number, a: number, d: number) => {
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(peak, at + a);
    g.gain.exponentialRampToValueAtTime(0.0001, at + a + d);
  };
  const kick = (at: number) => {
    const o = ctx.createOscillator(); const g = ctx.createGain();
    o.frequency.setValueAtTime(150, at); o.frequency.exponentialRampToValueAtTime(45, at + 0.12);
    env(g, at, 1, 0.002, 0.42); o.connect(g).connect(master); o.start(at); o.stop(at + 0.5);
  };
  const noiseHit = (at: number, type: BiquadFilterType, f: number, peak: number, d: number) => {
    const s = ctx.createBufferSource(); s.buffer = noise;
    const flt = ctx.createBiquadFilter(); flt.type = type; flt.frequency.value = f;
    const g = ctx.createGain(); env(g, at, peak, 0.001, d);
    s.connect(flt).connect(g).connect(master); s.start(at, (at * 7.31) % 0.5); s.stop(at + d + 0.05);
  };
  const snare = (at: number) => {
    noiseHit(at, 'bandpass', 1900, 0.55, 0.2);
    const o = ctx.createOscillator(); o.type = 'triangle'; o.frequency.value = 240; // above the 64 to 215 Hz kick band the beat detector reads
    const g = ctx.createGain(); env(g, at, 0.35, 0.001, 0.09); o.connect(g).connect(master); o.start(at); o.stop(at + 0.15);
  };
  const tone = (at: number, f: number, dur: number, wave: OscillatorType, cutoff: number, peak: number, detune = 0) => {
    const o = ctx.createOscillator(); o.type = wave; o.frequency.value = f; o.detune.value = detune;
    const flt = ctx.createBiquadFilter(); flt.type = 'lowpass'; flt.frequency.setValueAtTime(cutoff, at); flt.Q.value = 3;
    flt.frequency.exponentialRampToValueAtTime(Math.max(200, cutoff / 4), at + dur);
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(peak, at + Math.min(0.02, dur / 4));
    g.gain.setValueAtTime(peak, at + dur * 0.7); g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    o.connect(flt).connect(g).connect(master); o.start(at); o.stop(at + dur + 0.02);
  };

  let leadIdx = 0;
  for (let bar = 0; bar < t.bars; bar++) {
    const chord = t.chords[bar % t.chords.length];
    const barAt = bar * 16 * step;
    // pad: the triad, two detuned voices each, held for the bar
    for (const d of [0, 2, 4]) for (const det of [-7, 7]) tone(barAt, hz(degree(t, chord + d) + 24), 16 * step, 'sawtooth', 2400, 0.035, det);
    for (let s = 0; s < 16; s++) {
      const at = barAt + s * step;
      if (t.kick[s] === 'x') kick(at);
      if (t.snare[s] === 'x') snare(at);
      if (t.hat[s] !== '.') noiseHit(at, 'highpass', 7500, t.hat[s] === 'o' ? 0.28 : 0.18, t.hat[s] === 'o' ? 0.22 : 0.045);
      if (t.bass[s] === 'x') tone(at, hz(degree(t, chord)), step * 1.2, t.bassWave, 900, 0.32); // off the kick steps, so the kick onset stands out
      if (t.lead[s] === 'x') {
        const n = t.leadNotes[leadIdx++ % t.leadNotes.length];
        tone(at, hz(degree(t, chord + n) + 36), step * 1.6, t.leadWave, 5200, 0.09);
      }
    }
  }
  return ctx.startRendering();
}

export function toWav(buf: AudioBuffer): Blob {
  const ch = buf.numberOfChannels, n = buf.length, rate = buf.sampleRate;
  const dv = new DataView(new ArrayBuffer(44 + n * ch * 2));
  const str = (o: number, s: string) => { for (let i = 0; i < s.length; i++) dv.setUint8(o + i, s.charCodeAt(i)); };
  str(0, 'RIFF'); dv.setUint32(4, 36 + n * ch * 2, true); str(8, 'WAVE'); str(12, 'fmt ');
  dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, ch, true); dv.setUint32(24, rate, true);
  dv.setUint32(28, rate * ch * 2, true); dv.setUint16(32, ch * 2, true); dv.setUint16(34, 16, true);
  str(36, 'data'); dv.setUint32(40, n * ch * 2, true);
  const data = Array.from({ length: ch }, (_, c) => buf.getChannelData(c));
  let o = 44;
  for (let i = 0; i < n; i++) for (let c = 0; c < ch; c++) {
    const v = Math.max(-1, Math.min(1, data[c][i]));
    dv.setInt16(o, v < 0 ? v * 0x8000 : v * 0x7fff, true); o += 2;
  }
  return new Blob([dv], { type: 'audio/wav' });
}

const cache = new Map<string, Promise<File>>();
export function showcaseFile(t: ShowcaseTrack): Promise<File> {
  if (!cache.has(t.id)) cache.set(t.id, renderTrack(t).then((b) => new File([toWav(b)], `${t.title}.wav`, { type: 'audio/wav' })));
  return cache.get(t.id)!;
}

// Flat two-shape cover art for a built-in track, as a data URL for <img>.
export function coverUrl(t: ShowcaseTrack): string {
  const i = SHOWCASE.indexOf(t);
  const [bg, a, b] = t.cover;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40"><rect width="40" height="40" fill="${bg}"/><circle cx="${14 + i * 3}" cy="22" r="11" fill="${a}"/><rect x="22" y="${8 + i * 2}" width="10" height="24" fill="${b}"/></svg>`;
  return 'data:image/svg+xml,' + encodeURIComponent(svg);
}
