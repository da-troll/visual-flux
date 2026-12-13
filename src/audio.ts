// Web Audio engine.
//
// Beat detection (post-simplification): direct bass-bin onset detection.
//
// v1.9, DUAL-ANALYSER A/B PATH for onset detection:
//   - 'smoothed' (default, v1.6-v1.8 behaviour): read bass bins from the
//     displayAnalyser. Smoothing 0.8 introduces ~50-80ms of phase delay on
//     transients but matches the painted bars perfectly.
//   - 'raw' (NEW): read bass bins from a dedicated beatAnalyser with
//     smoothingTimeConstant=0. Cuts the dominant latency contributor; the
//     onset fires on the raw transient instead of the smoothed envelope.
//
// Switch at runtime via `engine.setBeatPath('raw' | 'smoothed')`. The display
// bars are unaffected, they always read from displayAnalyser. Toggle exposed
// in App.tsx via `?beatpath=raw|smoothed` query param.
//
// Watch: with smoothing=0 the flash arrives ~50-80ms earlier; combined with
// AudioContext.outputLatency (which already pulls the flash slightly EARLY
// relative to audible audio on low-latency wired setups), the corrected flash
// can OVERSHOOT to slightly early. Compare by ear, expected.

export type InputSource = 'idle' | 'file' | 'mic';
export type BeatPath = 'smoothed' | 'raw';

export interface AudioFrame {
  freq: Uint8Array;
  time: Uint8Array;
  timeFloat: Float32Array;
  sampleRate: number;
  fftSize: number;
  beat: boolean;
  bpm: number;
  centroidHz: number;
  bands: { sub: number; bass: number; mid: number; treble: number };
  rms: number;
  flux: number;
  idle?: boolean; // the synthetic idle signal, not audio
}

const FFT_SIZE = 2048;             // 21.5 Hz bins at 44.1 kHz
const DISPLAY_SMOOTHING = 0.8;
const DISPLAY_MIN_DB = -90;   // extended floor, treble is typically quieter per-bin than bass
const DISPLAY_MAX_DB = -25;
// Bass onset thresholds, bins 3..9 cover ~64–215 Hz at 44.1 kHz / fftSize 2048.
const BASS_BIN_LO = 3;
const BASS_BIN_HI = 10;
const BASS_ENERGY_FLOOR = 0.35;       // absolute floor, silence baseline
const BASS_RISE_TRIG = 0.08;          // minimum jump for an onset
const ADAPTIVE_RATIO = 0.6;           // threshold = rollingMax * 0.6
const ADAPTIVE_WINDOW_MS = 3333;
const FRAME_MS = 1000 / 60;           // the frame the smoothing and rise thresholds were tuned at
const TEMPO_CONFIRM_BEATS = 4;
// Beats kept for the estimate: the error is the frame grid at the two ends over the whole span, so a longer span reads truer.
const BPM_HISTORY = 25;
// Below ~15 fps a frame spans most of a kick's rise, kicks get missed and a sparse tempo (87, 92 for a 132 track at
// CPU throttle 4x, 10 fps) looked settled. Slower than this the tempo stays on Finding.
const SLOW_FRAME_MS = 66;
const REFRACTORY_MS = 250;

export class AudioEngine {
  ctx: AudioContext | null = null;
  displayAnalyser: AnalyserNode | null = null;
  // Dedicated beat-detection analyser with smoothing=0 (v1.9). Reads same
  // post-HPF signal as displayAnalyser. fftSize is kept at 2048 so bass-bin
  // indices (3..9) and thresholds carry over unchanged from the smoothed path.
  beatAnalyser: AnalyserNode | null = null;
  beatFreq = new Uint8Array(FFT_SIZE / 2);
  beatPath: BeatPath = 'smoothed';
  gain: GainNode | null = null;
  hpf: BiquadFilterNode | null = null;
  source: AudioBufferSourceNode | MediaStreamAudioSourceNode | MediaElementAudioSourceNode | null = null;
  audioEl: HTMLAudioElement | null = null;
  micStream: MediaStream | null = null;
  inputType: InputSource = 'idle';
  playing = false;
  micSensitivity = 0.5;
  smoothing = DISPLAY_SMOOTHING;
  freq = new Uint8Array(FFT_SIZE / 2);
  time = new Uint8Array(FFT_SIZE);
  timeFloat = new Float32Array(FFT_SIZE);

  // Bass-onset beat detector state
  private prevBassEnergy = 0;
  private refractoryUntil = 0;
  private bassHistory: number[] = []; // rolling window for adaptive threshold
  private bassHistT: number[] = []; // sample times for bassHistory, so the window is 3.3 s at any frame rate
  private bassEnv = 0;
  private lastSampleAt = 0;
  private frameMs = FRAME_MS; // running average of the time between samples
  private bpmAgree = 0; // consecutive estimates within 2 BPM of the anchor
  private lastMediaT = 0; // the looping track's position, to see it wrap
  private bpmBeatTimes: number[] = [];
  private bpmEstimate = 0;
  private bpmRaw = 0;
  private bpmAnchor = 0;
  private bpmAnchorSince = 0;

  ensureContext() {
    if (!this.ctx) {
      const Ctor = window.AudioContext || (window as any).webkitAudioContext;
      this.ctx = new Ctor();
      this.gain = this.ctx.createGain();
      this.gain.gain.value = 1;

      this.displayAnalyser = this.ctx.createAnalyser();
      this.displayAnalyser.fftSize = FFT_SIZE;
      this.displayAnalyser.smoothingTimeConstant = this.smoothing;
      this.displayAnalyser.minDecibels = DISPLAY_MIN_DB;
      this.displayAnalyser.maxDecibels = DISPLAY_MAX_DB;

      // Beat-detection analyser: zero smoothing so transients aren't averaged
      // away before the rising-edge detector sees them. Same fftSize / dB
      // range as display so bass-bin indices are identical.
      this.beatAnalyser = this.ctx.createAnalyser();
      this.beatAnalyser.fftSize = FFT_SIZE;
      this.beatAnalyser.smoothingTimeConstant = 0;
      this.beatAnalyser.minDecibels = DISPLAY_MIN_DB;
      this.beatAnalyser.maxDecibels = DISPLAY_MAX_DB;

      this.hpf = this.ctx.createBiquadFilter();
      this.hpf.type = 'highpass';
      this.hpf.frequency.value = 30;
      this.hpf.Q.value = 0.7;

      this.gain.connect(this.hpf);
      this.hpf.connect(this.displayAnalyser);
      // Tap the same post-HPF signal into the beat analyser. Doesn't affect
      // playback, analysers are pass-through and beatAnalyser has no
      // downstream connection.
      this.hpf.connect(this.beatAnalyser);
      this.displayAnalyser.connect(this.ctx.destination);
    }
  }

  setSmoothing(v: number) {
    this.smoothing = v;
    if (this.displayAnalyser) this.displayAnalyser.smoothingTimeConstant = v;
    // beatAnalyser smoothing intentionally stays at 0 regardless of the
    // user-adjustable "response" slider, the slider tunes the look of the
    // bars, not the onset latency.
  }

  setBeatPath(p: BeatPath) {
    this.beatPath = p;
  }

  setMicSensitivity(v: number) {
    this.micSensitivity = v;
    if (this.inputType === 'mic' && this.displayAnalyser) {
      this.displayAnalyser.minDecibels = DISPLAY_MIN_DB + (1 - v) * 30;
    }
  }

  async loadFile(file: File) {
    this.ensureContext();
    if (!this.ctx || !this.gain) return;
    await this.stop();

    const url = URL.createObjectURL(file);
    const el = new Audio();
    el.src = url;
    el.crossOrigin = 'anonymous';
    el.loop = true;
    this.audioEl = el;
    const node = this.ctx.createMediaElementSource(el);
    node.connect(this.gain);
    this.source = node;
    this.inputType = 'file';
    if (this.displayAnalyser) this.displayAnalyser.minDecibels = DISPLAY_MIN_DB;
    await this.ctx.resume();
    await el.play();
    this.playing = true;
  }

  async startMic() {
    this.ensureContext();
    if (!this.ctx || !this.gain || !this.displayAnalyser || !this.hpf) return;
    await this.stop();
    const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
    this.micStream = stream;
    const node = this.ctx.createMediaStreamSource(stream);
    // Mic mode bypasses gain → destination (avoids feedback) but still flows through HPF + analyser.
    node.connect(this.hpf);
    this.source = node;
    this.inputType = 'mic';
    this.setMicSensitivity(this.micSensitivity);
    await this.ctx.resume();
    this.playing = true;
  }

  async togglePlay() {
    if (this.inputType === 'file' && this.audioEl) {
      if (this.audioEl.paused) { await this.audioEl.play(); this.playing = true; }
      else { this.audioEl.pause(); this.playing = false; }
    }
  }

  async stop() {
    if (this.audioEl) { try { this.audioEl.pause(); } catch {} this.audioEl = null; }
    if (this.micStream) { this.micStream.getTracks().forEach(t => t.stop()); this.micStream = null; }
    if (this.source) { try { this.source.disconnect(); } catch {} this.source = null; }
    this.inputType = 'idle';
    this.playing = false;
    this.prevBassEnergy = 0;
    this.refractoryUntil = 0;
    this.bassHistory = [];
    this.bassHistT = [];
    this.bassEnv = 0;
    this.lastSampleAt = 0;
    this.bpmAgree = 0;
    this.frameMs = FRAME_MS;
    this.lastMediaT = 0;
    this.bpmBeatTimes = [];
    this.bpmEstimate = 0;
    this.bpmRaw = 0;
    this.bpmAnchor = 0;
    this.bpmAnchorSince = 0;
  }

  sample(now: number): AudioFrame | null {
    if (!this.displayAnalyser || !this.ctx) return null;
    this.displayAnalyser.getByteFrequencyData(this.freq);
    this.displayAnalyser.getByteTimeDomainData(this.time);
    this.displayAnalyser.getFloatTimeDomainData(this.timeFloat);
    // Pull raw (unsmoothed) FFT for the beat detector. Even when beatPath is
    // 'smoothed' the cost is one extra getByteFrequencyData call; keeping
    // both buffers fresh makes runtime toggling instant with no glitch.
    if (this.beatAnalyser) this.beatAnalyser.getByteFrequencyData(this.beatFreq);

    const sampleRate = this.ctx.sampleRate;
    const dispBins = this.freq.length;
    const nyquist = sampleRate / 2;

    let rms = 0;
    for (let i = 0; i < this.timeFloat.length; i++) rms += this.timeFloat[i] * this.timeFloat[i];
    rms = Math.sqrt(rms / this.timeFloat.length);

    // --- Bass-onset beat detection ---
    // Bass bin range 3..9 (~64-215Hz @ 44.1kHz/2048) shared by both paths.
    // 'smoothed' reads from the displayAnalyser (v1.6-v1.8 behaviour).
    // 'raw' reads from the dedicated beatAnalyser with smoothing=0 (v1.9),
    // catching transients ~50-80ms earlier.
    // The detector must not depend on the frame rate: at 1920 dpr 2 the page ran at ~44 fps, the analyser's
    // per-call smoothing then caught a fraction of the kicks, and a sparse estimate (89 for a 132 track) got shown.
    // So read the unsmoothed analyser and apply our own time-based smoothing (0.8 per 60 fps frame, ~75 ms),
    // with the rise scaled to a 60 fps step. beatPath 'raw' skips the smoothing (the v1.9 A/B path).
    const raw = this.beatAnalyser ? this.beatFreq : this.freq;
    let bassMax = 0;
    for (let i = BASS_BIN_LO; i < BASS_BIN_HI; i++) {
      if (raw[i] > bassMax) bassMax = raw[i];
    }
    const dt = this.lastSampleAt ? Math.min(250, Math.max(1, now - this.lastSampleAt)) : FRAME_MS;
    this.lastSampleAt = now;
    this.frameMs += 0.1 * (dt - this.frameMs);
    const x = bassMax / 255;
    const smoothed = this.beatAnalyser && this.beatPath !== 'raw';
    this.bassEnv = smoothed ? this.bassEnv + (1 - Math.pow(DISPLAY_SMOOTHING, dt / FRAME_MS)) * (x - this.bassEnv) : x;
    const bassEnergy = this.bassEnv;
    const bassRise = (bassEnergy - this.prevBassEnergy) * (smoothed ? FRAME_MS / dt : 1);
    this.prevBassEnergy = bassEnergy;

    // Adaptive threshold: rolling max over the last 3.3 s x ratio, with an absolute floor so silence doesn't trigger.
    this.bassHistory.push(bassEnergy);
    this.bassHistT.push(now);
    while (this.bassHistT.length && now - this.bassHistT[0] > ADAPTIVE_WINDOW_MS) { this.bassHistT.shift(); this.bassHistory.shift(); }
    let rollingMax = 0;
    for (let i = 0; i < this.bassHistory.length; i++) {
      if (this.bassHistory[i] > rollingMax) rollingMax = this.bassHistory[i];
    }
    const energyThreshold = Math.max(BASS_ENERGY_FLOOR, rollingMax * ADAPTIVE_RATIO);

    // The loop seam is not music: the restart gap reads as a stray interval (65 BPM under load), so start the
    // beat history again when the track wraps. The shown tempo stays until a new one is confirmed.
    const mediaT = this.audioEl ? this.audioEl.currentTime : 0;
    if (mediaT < this.lastMediaT - 1) this.bpmBeatTimes = [];
    // Too few frames to see every kick: drop what was gathered and start again once the page is fast enough.
    if (this.frameMs > SLOW_FRAME_MS) { this.bpmBeatTimes = []; this.bpmAnchor = 0; this.bpmAgree = 0; }
    this.lastMediaT = mediaT;

    let beat = false;
    if (this.playing && bassEnergy > energyThreshold && bassRise > BASS_RISE_TRIG && now > this.refractoryUntil) {
      beat = true;
      this.refractoryUntil = now + REFRACTORY_MS;
      this.bpmBeatTimes.push(now);
      if (this.bpmBeatTimes.length > BPM_HISTORY) this.bpmBeatTimes.shift();
      if (this.bpmBeatTimes.length >= 5) {
        // Fold every interval into 60..200 BPM before the median, so half-time kicks agree with full-time ones.
        const beats: number[] = [];
        for (let i = 1; i < this.bpmBeatTimes.length; i++) {
          let bpm = 60000 / (this.bpmBeatTimes[i] - this.bpmBeatTimes[i - 1]);
          while (bpm < 60) bpm *= 2;
          while (bpm > 200) bpm /= 2;
          beats.push(bpm);
        }
        beats.sort((a, b) => a - b);
        // The median picks the beat period; the estimate is then total time over total periods, each interval
        // counted as its whole number of periods. Averaging cancels the frame-grid quantisation a single
        // interval carries (at 44 fps a median alone read 129 for a 132 track).
        const period = 60000 / beats[Math.floor(beats.length / 2)];
        let sumIv = 0, sumN = 0;
        for (let i = 1; i < this.bpmBeatTimes.length; i++) {
          const iv = this.bpmBeatTimes[i] - this.bpmBeatTimes[i - 1];
          const n = Math.round(iv / period);
          if (n >= 1 && Math.abs(iv / period - n) < 0.2) { sumIv += iv; sumN += n; }
        }
        const est = sumN ? (60000 * sumN) / sumIv : 60000 / period;
        if (Math.abs(est - this.bpmAnchor) > 2) { this.bpmAnchor = est; this.bpmAnchorSince = now; this.bpmAgree = 0; }
        else this.bpmAgree++;
        this.bpmRaw = est;
      }
    }
    // Show a tempo only when it is backed by beats, not by time alone: it must have held within 2 BPM for 3 s
    // AND for 4 consecutive detected beats. Sparse detection (no new beats) can no longer confirm a guess.
    // A confirmed value is kept until a new candidate passes the same test.
    if (this.bpmRaw && now - this.bpmAnchorSince >= 3000 && this.bpmAgree >= TEMPO_CONFIRM_BEATS) this.bpmEstimate = this.bpmRaw;

    // --- Spectral centroid ---
    let weighted = 0, total = 0;
    for (let i = 0; i < dispBins; i++) {
      const mag = this.freq[i];
      const hz = (i / dispBins) * nyquist;
      weighted += hz * mag;
      total += mag;
    }
    const centroidHz = total > 0.0001 ? weighted / total : 0;

    const bandEnergy = (lo: number, hi: number) => {
      const loBin = Math.max(0, Math.floor((lo / nyquist) * dispBins));
      const hiBin = Math.min(dispBins, Math.ceil((hi / nyquist) * dispBins));
      let sum = 0;
      for (let i = loBin; i < hiBin; i++) sum += this.freq[i];
      return sum / Math.max(1, hiBin - loBin) / 255;
    };

    return {
      freq: this.freq,
      time: this.time,
      timeFloat: this.timeFloat,
      sampleRate,
      fftSize: FFT_SIZE,
      beat,
      bpm: this.bpmEstimate,
      centroidHz,
      bands: {
        sub: bandEnergy(20, 60),
        bass: bandEnergy(60, 250),
        mid: bandEnergy(250, 4000),
        treble: bandEnergy(4000, 16000),
      },
      rms,
      flux: bassRise,
    };
  }

  getCaptureStream(): MediaStream | null {
    if (!this.ctx) return null;
    const dest = this.ctx.createMediaStreamDestination();
    if (this.displayAnalyser) this.displayAnalyser.connect(dest);
    return dest.stream;
  }
}
