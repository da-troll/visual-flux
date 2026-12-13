import type { AudioFrame } from './audio';
import { hueFromHz, lerpRGB, rgb, type Palette } from './palettes';

export type ModeId = 'bars' | 'wave' | 'spectrogram' | 'radial' | 'lissajous' | 'constellation' | 'particles';

export interface RenderContext {
  ctx: CanvasRenderingContext2D;
  w: number;
  h: number;
  palette: Palette;
  frame: AudioFrame;
  now: number;
  beatFlash: number; // 0..1
  bandScale: { sub: number; bass: number; mid: number; treble: number }; // 0..2 multipliers
  scratch: ScratchState;
}

export interface ScratchState {
  spectrogram?: { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D; x: number; w: number; h: number; palette: string; last: number; carry: number; since: number; quietAt: number };
  constellation?: { stars: { angle: number; r: number; bin: number }[]; bursts: { x: number; y: number; vx: number; vy: number; life: number }[] };
  particles?: { items: { x: number; y: number; vx: number; vy: number; life: number; hue: number; size: number }[] };
  radial?: { rotation: number };
  lissajous?: { trail: { x: number; y: number }[] };
}

const TWO_PI = Math.PI * 2;
const SPECTRO_SILENCE = 0.002; // rms below this is pre-roll or a pause
const SPECTRO_FILL_S = 10;
const SPECTRO_WARMUP_MS = 600;

function hslToRgb(hDeg: number, sat: number, l: number): [number, number, number] {
  const a = sat * Math.min(l, 1 - l);
  const f = (n: number) => { const k = (n + hDeg / 30) % 12; return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))); };
  return [f(0), f(8), f(4)];
}

function bandMultiplier(hz: number, bs: RenderContext['bandScale']): number {
  if (hz < 60) return bs.sub;
  if (hz < 250) return bs.bass;
  if (hz < 4000) return bs.mid;
  return bs.treble;
}


export function clearStage(rc: RenderContext) {
  const { ctx, w, h, palette, beatFlash } = rc;
  ctx.fillStyle = rgb(palette.bg, 1);
  ctx.fillRect(0, 0, w, h);
  if (beatFlash > 0) {
    ctx.fillStyle = rgb(palette.primary, Math.min(0.06, beatFlash * 0.06));
    ctx.fillRect(0, 0, w, h);
  }
}

export function drawBars(rc: RenderContext) {
  const { ctx, w, h, palette, frame } = rc;
  const bins = frame.freq;
  const nyquist = frame.sampleRate / 2;
  const binHz = nyquist / bins.length;
  const numBars = 64;
  const F_LO = 30;
  const F_HI = Math.min(16000, nyquist); // lossy encodes stop at 16 kHz; above it the bars never move
  const ratio = F_HI / F_LO;
  const barWPad = w * 0.05;
  const usableW = w - barWPad * 2;
  const barW = usableW / numBars * 0.78;
  const gap = usableW / numBars * 0.22;

  for (let i = 0; i < numBars; i++) {
    // Log-spaced frequency grouping: each bar covers a constant ratio of the spectrum.
    const hz0 = F_LO * Math.pow(ratio, i / numBars);
    const hz1 = F_LO * Math.pow(ratio, (i + 1) / numBars);
    const hzMid = Math.sqrt(hz0 * hz1); // geometric mean, log-space centre
    const bin0 = Math.max(1, Math.floor(hz0 / binHz));
    const bin1 = Math.min(bins.length, Math.ceil(hz1 / binHz));
    // If the bar spans 2+ bins, take MAX (preserves transients in wide treble bars).
    // If it spans <=1 bin, INTERPOLATE between adjacent bins at the bar's centre freq
    // This fixes the low-end staircase where many bars share the same bin.
    let amp: number;
    if (bin1 - bin0 >= 2) {
      let max = 0;
      for (let b = bin0; b < bin1; b++) if (bins[b] > max) max = bins[b];
      amp = max / 255;
    } else {
      const fbin = hzMid / binHz;
      const lo = Math.max(1, Math.min(bins.length - 1, Math.floor(fbin)));
      const hi = Math.min(bins.length - 1, lo + 1);
      const t = Math.max(0, Math.min(1, fbin - lo));
      amp = (bins[lo] * (1 - t) + bins[hi] * t) / 255;
    }
    if (amp > 0.02) amp = Math.min(1, amp + Math.max(0, Math.log2(hzMid / 400)) * 0.045); // music falls ~3 dB/octave
    const mul = bandMultiplier((hz0 + hz1) / 2, rc.bandScale);
    const hh = Math.pow(amp, 0.9) * mul * h * 0.78;

    const x = barWPad + i * (barW + gap);
    const y = h - hh;

    if (palette.chromatic) {
      const hue = hueFromHz((hz0 + hz1) / 2);
      ctx.fillStyle = `hsl(${hue}, 90%, ${40 + amp * 30}%)`;
    } else {
      const t = i / numBars;
      const r = palette.primary[0] * (1 - t) + palette.secondary[0] * t;
      const g = palette.primary[1] * (1 - t) + palette.secondary[1] * t;
      const b = palette.primary[2] * (1 - t) + palette.secondary[2] * t;
      ctx.fillStyle = `rgba(${r | 0}, ${g | 0}, ${b | 0}, 1)`;
    }
    const radius = Math.min(barW / 2, 6);
    roundedRect(ctx, x, y, barW, hh, radius);
    ctx.fill();
  }
}

function roundedRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  if (h < 2) { ctx.beginPath(); ctx.rect(x, y, w, Math.max(1, h)); return; }
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h);
  ctx.lineTo(x, y + h);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

export function drawWave(rc: RenderContext) {
  const { ctx, w, h, palette, frame } = rc;
  const time = frame.timeFloat;
  ctx.lineWidth = 3;
  ctx.strokeStyle = rgb(palette.primary, 1);
  ctx.beginPath();
  let peak = 0;
  for (let i = 0; i < time.length; i++) peak = Math.max(peak, Math.abs(time[i]));
  const gain = 0.42 / Math.max(0.25, peak);
  const step = Math.max(1, Math.floor(time.length / w));
  for (let i = 0, x = 0; i < time.length; i += step, x = (i / time.length) * w) {
    const y = h / 2 + time[i] * h * gain;
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  ctx.stroke();
  // Inner highlight
  ctx.lineWidth = 1;
  ctx.strokeStyle = rgb(palette.accent, 0.8);
  ctx.stroke();
}

export function drawSpectrogram(rc: RenderContext) {
  const { ctx, w, h, palette, frame, scratch, now } = rc;
  // A new history on resize or palette change, so no column in another palette's colours survives at the left edge.
  if (!scratch.spectrogram || scratch.spectrogram.w !== w || scratch.spectrogram.h !== h || scratch.spectrogram.palette !== palette.id) {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const cctx = c.getContext('2d')!;
    cctx.fillStyle = rgb(palette.bg, 1);
    cctx.fillRect(0, 0, w, h);
    scratch.spectrogram = { canvas: c, ctx: cctx, x: 0, w, h, palette: palette.id, last: now, carry: 0, since: 0, quietAt: 0 };
  }
  const sp = scratch.spectrogram;
  // Scroll by time, not by frame: the history spans the stage after SPECTRO_FILL_S at any frame rate. Per-frame
  // scrolling took 15 s+ at 40 fps, and until then the first instants of the track were stretched into a smeared block.
  sp.carry += (w / SPECTRO_FILL_S) * Math.min(0.25, Math.max(0, (now - sp.last) / 1000));
  sp.last = now;
  // One column per frame holds one spectrum, so a long frame (the thread is busy as a track starts) must not paint a
  // wide flat block: cap a column at a 33 ms frame's worth and drop the rest of the time.
  const dx = Math.min(Math.floor(sp.carry), Math.ceil(w / SPECTRO_FILL_S / 30));
  // Only real audio adds columns. The idle signal plays on the stage while a track is synthesised (~2 s); recording
  // it put a flat smeared block into the history. The smoothed analyser then takes ~0.5 s to rise from silence, which
  // drew a dark wedge (the seam), so the first SPECTRO_WARMUP_MS of sound are skipped too.
  // A dip under 250 ms (a busy thread starves the analyser for a moment) only pauses the scroll; re-arming the
  // warm-up on every dip stalled the history for 600 ms at a time, so it was still mirror-filling at 13 s.
  const loud = !frame.idle && frame.rms > SPECTRO_SILENCE;
  if (loud) { sp.quietAt = 0; if (!sp.since) sp.since = now; }
  else { if (!sp.quietAt) sp.quietAt = now; if (now - sp.quietAt > 250) sp.since = 0; }
  const sounding = loud && sp.since > 0 && now - sp.since >= SPECTRO_WARMUP_MS;
  if (!sounding) sp.carry = 0;
  if (sounding && dx >= 1) {
    sp.carry = Math.min(1, sp.carry - dx); // keep the fraction, drop time a capped column could not hold
    const col = sp.ctx.createImageData(dx, h);
    sp.ctx.drawImage(sp.canvas, -dx, 0);
    const bins = frame.freq;
    const nyquist = frame.sampleRate / 2;
    const px = col.data;
    for (let y = 0; y < h; y++) {
      const t = 1 - y / h; // 0 at bottom, 1 at top: log frequency, low at the bottom
      const hz = 20 * Math.pow(nyquist / 20, t);
      const amp = bins[Math.min(bins.length - 1, Math.floor((hz / nyquist) * bins.length))] / 255;
      let c: [number, number, number];
      if (amp < 0.04) c = palette.bg;
      else if (palette.chromatic) c = hslToRgb(hueFromHz(hz), 0.95, Math.min(70, 8 + amp * 75) / 100);
      else {
        c = lerpRGB(palette.bg, palette.primary, amp);
        if (amp > 0.6) c = lerpRGB(c, palette.secondary, (amp - 0.6) / 0.4); // mix with secondary at high amp
      }
      for (let k = 0; k < dx; k++) {
        const o = (y * dx + k) * 4;
        px[o] = c[0]; px[o + 1] = c[1]; px[o + 2] = c[2]; px[o + 3] = 255;
      }
    }
    sp.ctx.putImageData(col, w - dx, 0);
    sp.x = Math.min(w, sp.x + dx);
  }
  if (sp.x === 0) { ctx.fillStyle = rgb(palette.bg, 1); ctx.fillRect(0, 0, w, h); return; }
  if (sp.x >= w) { ctx.drawImage(sp.canvas, 0, 0); return; }
  // Until the history spans the stage, fill the left with mirrored copies of it (R11: no black left side while it fills).
  // Each boundary is a reflection, so there is no seam, and nothing is stretched into a smear. Only the first
  // instants, while the history is under 1/16 of the width, are stretched, to keep the copy count small.
  if (sp.x < w / 16) { ctx.drawImage(sp.canvas, w - sp.x, 0, sp.x, h, 0, 0, w, h); return; }
  // The two oldest columns stay out of the copies: the first column after the warm-up is a shade dark, and
  // two copies meet oldest to oldest, so it read as a thin line at every join.
  const tw = sp.x - 2;
  for (let k = 0, right = w; right > 0; k++, right -= tw) {
    if (k % 2 === 0) ctx.drawImage(sp.canvas, w - tw, 0, tw, h, right - tw, 0, tw, h);
    else {
      ctx.save(); ctx.translate(right, 0); ctx.scale(-1, 1);
      ctx.drawImage(sp.canvas, w - tw, 0, tw, h, 0, 0, tw, h);
      ctx.restore();
    }
  }
}

export function drawRadial(rc: RenderContext) {
  const { ctx, w, h, palette, frame, scratch, bandScale } = rc;
  const time = frame.timeFloat;
  const bins = frame.freq;
  if (!scratch.radial) scratch.radial = { rotation: 0 };
  scratch.radial.rotation += 0.0015 + frame.rms * 0.01;
  const m = Math.min(w, h);
  const baseR = m * 0.24;
  // Spokes may run past the short side so a loud bin reaches toward the stage's far edges.
  const spokeMax = Math.hypot(w, h) * 0.5 - baseR;
  ctx.save();
  ctx.translate(w / 2, h / 2);
  ctx.rotate(scratch.radial.rotation);
  // Spectrum spokes, mirrored left and right so the ring has no seam.
  const half = 90;
  const binHz = frame.sampleRate / 2 / bins.length;
  const F_LO = 30, F_HI = Math.min(16000, frame.sampleRate / 2), ratio = F_HI / F_LO;
  ctx.lineCap = 'round';
  ctx.lineWidth = Math.max(2, m * 0.006);
  for (let i = 0; i < half; i++) {
    const hz0 = F_LO * Math.pow(ratio, i / half), hz1 = F_LO * Math.pow(ratio, (i + 1) / half);
    const b0 = Math.max(1, Math.floor(hz0 / binHz)), b1 = Math.max(b0 + 1, Math.min(bins.length, Math.ceil(hz1 / binHz)));
    let max = 0;
    for (let b = b0; b < b1; b++) if (bins[b] > max) max = bins[b];
    const hzMid = Math.sqrt(hz0 * hz1);
    const amp = Math.min(1, (max / 255) * bandMultiplier(hzMid, bandScale) + Math.max(0, Math.log2(hzMid / 400)) * 0.045);
    const len = m * 0.03 + Math.pow(amp, 2.2) * spokeMax * 0.75;
    ctx.strokeStyle = rgb(lerpRGB(palette.primary, palette.secondary, i / half), 0.35 + amp * 0.65);
    for (const sign of [1, -1]) {
      const a = sign * (i + 0.5) / half * Math.PI - Math.PI / 2;
      const c = Math.cos(a), sn = Math.sin(a);
      ctx.beginPath();
      ctx.moveTo(c * (baseR + 6), sn * (baseR + 6));
      ctx.lineTo(c * (baseR + 6 + len), sn * (baseR + 6 + len));
      ctx.stroke();
    }
  }
  // Waveform ring inside, mirrored the same way.
  let peak = 0.05;
  for (let i = 0; i < time.length; i++) peak = Math.max(peak, Math.abs(time[i]));
  const gain = Math.min(8, 0.6 / peak);
  ctx.lineWidth = Math.max(2, m * 0.004);
  ctx.strokeStyle = rgb(palette.accent, 0.9);
  ctx.beginPath();
  const N = 360;
  for (let k = 0; k <= N; k++) {
    const t = k / N;
    const u = t <= 0.5 ? t * 2 : (1 - t) * 2;
    const amp = time[Math.floor(u * (time.length - 1))] * gain;
    const r = baseR * (0.82 + amp * 0.16);
    const a = t * TWO_PI - Math.PI / 2;
    if (k === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r); else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  ctx.closePath();
  ctx.stroke();
  ctx.restore();
}

export function drawLissajous(rc: RenderContext) {
  const { ctx, w, h, palette, frame, scratch } = rc;
  if (!scratch.lissajous) scratch.lissajous = { trail: [] };
  const time = frame.timeFloat;
  const freq = frame.freq;
  const cx = w / 2, cy = h / 2;
  // Phase portrait: x(t) against x(t + lag), centred on the mean so DC never pushes it off-centre.
  const lag = 96;
  const samples = Math.min(700, time.length - lag);
  let mean = 0, peak = 0;
  for (let i = 0; i < samples; i++) mean += time[i];
  mean /= samples;
  for (let i = 0; i < samples; i++) peak = Math.max(peak, Math.abs(time[i] - mean));
  const R = (Math.min(w, h) * 0.42) / Math.max(0.2, peak);
  const trail = scratch.lissajous.trail;
  for (let i = 0; i < samples; i++) trail.push({ x: cx + (time[i] - mean) * R, y: cy + (time[i + lag] - mean) * R });
  while (trail.length > 1400) trail.shift();
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  for (let i = 0; i < trail.length; i++) {
    const p = trail[i];
    if (i === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y);
  }
  ctx.strokeStyle = palette.chromatic
    ? `hsl(${hueFromHz(frame.centroidHz)}, 90%, 60%)`
    : rgb(palette.primary, 0.85);
  ctx.stroke();
  void freq;
}

export function drawConstellation(rc: RenderContext) {
  const { ctx, w, h, palette, frame, scratch, bandScale } = rc;
  const bins = frame.freq;
  const nyquist = frame.sampleRate / 2;
  const binHz = nyquist / bins.length;
  const F_LO = 30, F_HI = Math.min(16000, nyquist);
  if (!scratch.constellation) {
    const stars: { angle: number; r: number; bin: number }[] = [];
    const N = 220;
    for (let i = 0; i < N; i++) {
      // Fixed golden-angle layout; each star listens to a log-spaced frequency so the whole field moves.
      const angle = ((i * 137.508) % 360) / 360 * TWO_PI;
      const r = 0.12 + ((i * 33) % 100) / 100 * 0.84;
      const hz = F_LO * Math.pow(F_HI / F_LO, ((i * 61) % N) / N);
      stars.push({ angle, r, bin: Math.max(1, Math.min(bins.length - 1, Math.round(hz / binHz))) });
    }
    scratch.constellation = { stars, bursts: [] };
  }
  const c = scratch.constellation;
  const cx = w / 2, cy = h / 2, m = Math.min(w, h);
  const pts = c.stars.map((s) => {
    const hz = s.bin * binHz;
    const amp = Math.min(1, (bins[s.bin] / 255) * bandMultiplier(hz, bandScale) + Math.max(0, Math.log2(hz / 400)) * 0.05);
    return { x: cx + Math.cos(s.angle) * s.r * w * 0.48, y: cy + Math.sin(s.angle) * s.r * h * 0.48, amp, hz, t: Math.log(hz / F_LO) / Math.log(F_HI / F_LO) };
  });
  const col = (p: typeof pts[number], a: number) => palette.chromatic
    ? `hsla(${hueFromHz(p.hz)}, 95%, 65%, ${a})`
    : rgb(lerpRGB(palette.primary, palette.secondary, p.t), a);
  // Constellation lines: each loud star links to its next neighbour in the layout when that one is loud too.
  ctx.lineWidth = Math.max(1, m * 0.0015);
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 13) % pts.length];
    const k = Math.min(a.amp, b.amp);
    if (k < 0.35) continue;
    ctx.strokeStyle = col(a, (k - 0.35) * 0.9);
    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
  }
  for (const p of pts) {
    ctx.fillStyle = col(p, 0.45 + p.amp * 0.55);
    ctx.beginPath();
    ctx.arc(p.x, p.y, m * (0.003 + p.amp * 0.011), 0, TWO_PI);
    ctx.fill();
  }
  // On beat, a ring of short streaks leaves the centre.
  if (frame.beat) {
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * TWO_PI, v = m * (0.006 + Math.random() * 0.008);
      c.bursts.push({ x: cx, y: cy, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 1 });
    }
  }
  ctx.lineWidth = Math.max(1.4, m * 0.002);
  for (let i = c.bursts.length - 1; i >= 0; i--) {
    const b = c.bursts[i];
    b.x += b.vx; b.y += b.vy; b.life -= 0.025;
    if (b.life <= 0) { c.bursts.splice(i, 1); continue; }
    ctx.strokeStyle = rgb(palette.secondary, b.life);
    ctx.beginPath(); ctx.moveTo(b.x - b.vx * 2, b.y - b.vy * 2); ctx.lineTo(b.x, b.y); ctx.stroke();
  }
}

export function drawParticles(rc: RenderContext) {
  const { ctx, w, h, palette, frame, scratch } = rc;
  if (!scratch.particles) scratch.particles = { items: [] };
  const items = scratch.particles.items;

  // Spawn on transients (beat or strong flux)
  const spawn = frame.beat ? 60 : (frame.flux > 5 ? 12 : 2);
  for (let i = 0; i < spawn; i++) {
    const ang = -Math.PI / 2 + (Math.random() - 0.5) * 1.4;
    const speed = 2 + Math.random() * 5 + frame.rms * 12;
    items.push({
      x: w * (0.1 + Math.random() * 0.8),
      y: h,
      vx: Math.cos(ang) * speed,
      vy: Math.sin(ang) * speed,
      life: 1,
      hue: palette.chromatic ? hueFromHz(frame.centroidHz) : -1,
      size: 1.5 + Math.random() * 2.5,
    });
  }
  while (items.length > 600) items.shift();

  for (let i = items.length - 1; i >= 0; i--) {
    const p = items[i];
    p.x += p.vx;
    p.y += p.vy;
    p.vy += 0.05; // mild gravity
    p.vx *= 0.99;
    p.life -= 0.012;
    if (p.life <= 0 || p.y > h + 20 || p.x < -20 || p.x > w + 20) { items.splice(i, 1); continue; }
    const a = Math.max(0, Math.min(1, p.life));
    if (p.hue >= 0) ctx.fillStyle = `hsla(${p.hue}, 95%, 65%, ${a})`;
    else ctx.fillStyle = rgb(palette.primary, a * 0.9);
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.size, 0, TWO_PI);
    ctx.fill();
  }
}

export const MODE_LIST: { id: ModeId; label: string }[] = [
  { id: 'bars', label: 'Bars' },
  { id: 'wave', label: 'Wave' },
  { id: 'spectrogram', label: 'Spectrogram' },
  { id: 'radial', label: 'Radial' },
  { id: 'lissajous', label: 'Lissajous' },
  { id: 'constellation', label: 'Constellation' },
  { id: 'particles', label: 'Particles' },
];

// A quiet made-up signal for the empty stage, so the chosen mode is visible before any sound plays.
const idleFrame: AudioFrame = {
  idle: true,
  freq: new Uint8Array(1024), time: new Uint8Array(2048), timeFloat: new Float32Array(2048),
  sampleRate: 44100, fftSize: 2048, beat: false, bpm: 0, centroidHz: 900,
  bands: { sub: 0.3, bass: 0.4, mid: 0.3, treble: 0.2 }, rms: 0.1, flux: 0,
};
export function idleSignal(now: number): AudioFrame {
  const t = now / 1000;
  const f = idleFrame.freq, tf = idleFrame.timeFloat, tb = idleFrame.time;
  for (let i = 1; i < f.length; i++) {
    const oct = Math.log2((i * 21.5) / 30);
    f[i] = Math.max(0, 150 - oct * 11 + 40 * Math.sin(oct * 1.7 - t * 1.3) + 20 * Math.sin(oct * 4.1 + t * 0.7));
  }
  for (let i = 0; i < tf.length; i++) {
    const x = i / 44100;
    tf[i] = 0.22 * Math.sin(2 * Math.PI * 110 * x + t) + 0.1 * Math.sin(2 * Math.PI * 330 * x + t * 1.6) + 0.05 * Math.sin(2 * Math.PI * 990 * x);
    tb[i] = 128 + tf[i] * 127;
  }
  return idleFrame;
}

export function renderMode(mode: ModeId, rc: RenderContext) {
  if (mode !== 'spectrogram') clearStage(rc);
  // spectrogram clears its own pixels by scrolling
  switch (mode) {
    case 'bars': return drawBars(rc);
    case 'wave': return drawWave(rc);
    case 'spectrogram': return drawSpectrogram(rc);
    case 'radial': return drawRadial(rc);
    case 'lissajous': return drawLissajous(rc);
    case 'constellation': return drawConstellation(rc);
    case 'particles': return drawParticles(rc);
  }
}
