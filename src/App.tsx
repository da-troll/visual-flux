import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowsIn, ArrowsOut, FolderOpen, Image as ImageIcon, LinkSimple, Microphone, MicrophoneSlash, Pause, Play, Record, Stop, Waveform } from '@phosphor-icons/react';
import { AudioEngine, type AudioFrame, type BeatPath } from './audio';
import { MODE_LIST, type ModeId, renderMode, idleSignal, type ScratchState, type RenderContext } from './visualizers';
import { PALETTES, PALETTE_BY_ID, lerpPalette, rgb, type Palette } from './palettes';
import { encodeHash, decodeHash } from './permalink';
import { SHOWCASE, showcaseFile, coverUrl, type ShowcaseTrack } from './showcase';
import { Fader } from './Fader';

type Aspect = '16:9' | '1:1' | '4:5' | '9:16';
const ASPECTS: Aspect[] = ['16:9', '1:1', '4:5', '9:16'];
const ASPECT_RATIO: Record<Aspect, number> = { '16:9': 16 / 9, '1:1': 1, '4:5': 4 / 5, '9:16': 9 / 16 };
// Export size per format: the long side is 1920 px.
const EXPORT_SIZE: Record<Aspect, [number, number]> = { '16:9': [1920, 1080], '1:1': [1080, 1080], '4:5': [1080, 1350], '9:16': [1080, 1920] };
const LOOP_SECONDS = 5;
const OLD_PALETTE_IDS: Record<string, string> = { trollspace: 'amber' };
type Tab = 'tracks' | 'look' | 'tune' | 'export';

interface TrackMeta { id: string; title: string; artist: string; cover?: string }
const DEFAULT_BAND_SCALE = { sub: 1, bass: 1, mid: 1, treble: 1 };
const responseWord = (r: number) => (r < 0.6 ? 'Fast' : r < 0.85 ? 'Balanced' : 'Smooth');

function App() {
  const engineRef = useRef<AudioEngine | null>(null);
  if (!engineRef.current) engineRef.current = new AudioEngine();
  const engine = engineRef.current;
  if (import.meta.env.DEV) (window as unknown as { __engine: AudioEngine }).__engine = engine; // dev-only probe hook for the tempo log

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const scratchRef = useRef<ScratchState>({});
  const lastBeatRef = useRef<number>(0);
  const paletteCurrentRef = useRef<Palette>(PALETTES[0]);
  const paletteTargetRef = useRef<Palette>(PALETTES[0]);
  const paletteLerpRef = useRef<number>(1);
  const idleTimerRef = useRef<number | null>(null);
  const statusTimerRef = useRef<number | null>(null);
  const reducedMotion = useRef(window.matchMedia('(prefers-reduced-motion: reduce)').matches);

  const [mode, setMode] = useState<ModeId>('bars');
  const [paletteId, setPaletteId] = useState<string>('amber');
  const [aspect, setAspect] = useState<Aspect>('9:16');
  const [response, setResponse] = useState(0.8);
  const [bandScale, setBandScale] = useState({ ...DEFAULT_BAND_SCALE });
  const [meta, setMeta] = useState<TrackMeta | null>(null);
  const [playing, setPlaying] = useState(false);
  const [loading, setLoading] = useState<string | null>(null);
  const [inputType, setInputType] = useState<'idle' | 'file' | 'mic'>('idle');
  const [micSens, setMicSens] = useState(0.6);
  const [bpm, setBpm] = useState(0);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [idle, setIdle] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [status, setStatus] = useState<{ text: string; error?: boolean } | null>(null);
  const [recording, setRecording] = useState<number | null>(null);
  const [stageDims, setStageDims] = useState({ w: 800, h: 450 });
  const [tab, setTab] = useState<Tab>('tracks');

  const say = useCallback((text: string, error = false) => {
    setStatus({ text, error });
    if (statusTimerRef.current) window.clearTimeout(statusTimerRef.current);
    statusTimerRef.current = window.setTimeout(() => setStatus(null), 4000);
  }, []);

  // Restore a shared look from the URL hash
  useEffect(() => {
    const s = decodeHash(window.location.hash);
    if (!s) return;
    const pal = OLD_PALETTE_IDS[s.palette] ?? s.palette;
    if (s.mode && MODE_LIST.some((m) => m.id === s.mode)) setMode(s.mode);
    if (PALETTE_BY_ID[pal]) {
      setPaletteId(pal);
      paletteCurrentRef.current = paletteTargetRef.current = PALETTE_BY_ID[pal];
    }
    if (ASPECTS.includes(s.aspect as Aspect)) setAspect(s.aspect as Aspect);
    if (typeof s.response === 'number') setResponse(s.response);
    if (s.sub != null) setBandScale({ sub: s.sub, bass: s.bass, mid: s.mid, treble: s.treble });
  }, []);

  useEffect(() => { engine.setSmoothing(response); }, [response, engine]);
  useEffect(() => { engine.setMicSensitivity(micSens); }, [micSens, engine]);

  // ?beatpath=raw|smoothed: A/B for beat-detection latency (v1.9), kept from the original build.
  useEffect(() => {
    const bp = new URLSearchParams(window.location.search).get('beatpath');
    if (bp === 'raw' || bp === 'smoothed') engine.setBeatPath(bp as BeatPath);
  }, [engine]);

  // The live stage fills its box; the export format is a crop guide on top of it.
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const fit = () => {
      // No scratch reset here: the observer also fires with an unchanged size (the BPM readout appearing did),
      // which wiped the spectrogram history mid-track. The render loop resets it when the canvas size really changes.
      setStageDims({ w: Math.max(120, Math.floor(el.clientWidth)), h: Math.max(120, Math.floor(el.clientHeight)) });
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    paletteTargetRef.current = PALETTE_BY_ID[paletteId];
    paletteLerpRef.current = 0;
  }, [paletteId]);

  // Render loop
  useEffect(() => {
    let raf = 0;
    let last = performance.now();
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      const dt = now - last;
      last = now;
      if (paletteLerpRef.current < 1) {
        paletteLerpRef.current = Math.min(1, paletteLerpRef.current + dt / 500);
        paletteCurrentRef.current = paletteLerpRef.current >= 1
          ? paletteTargetRef.current
          : lerpPalette(paletteCurrentRef.current, paletteTargetRef.current, 0.2);
      }
      const canvas = canvasRef.current;
      if (!canvas) return;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const { w, h } = stageDims;
      if (canvas.width !== w * dpr || canvas.height !== h * dpr) {
        canvas.width = w * dpr;
        canvas.height = h * dpr;
        scratchRef.current = {};
      }
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const frame: AudioFrame = (engine.inputType !== 'idle' && engine.sample(now)) || idleSignal(now);
      if (frame.beat) lastBeatRef.current = now;
      const beatFlash = reducedMotion.current ? 0 : Math.max(0, 1 - (now - lastBeatRef.current) / 80);
      setBpm((b) => (Math.round(frame.bpm) !== Math.round(b) ? frame.bpm : b));
      renderMode(mode, { ctx, w, h, palette: paletteCurrentRef.current, frame, now, beatFlash, bandScale, scratch: scratchRef.current });
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [mode, stageDims, bandScale, engine]);

  const playFile = useCallback(async (file: File, known?: TrackMeta) => {
    setLoading(known?.id ?? 'file');
    try {
      await engine.loadFile(file);
      setPlaying(true);
      setInputType('file');
      setBpm(0);
      const fallback = { id: 'file', title: file.name.replace(/\.[^.]+$/, ''), artist: 'From your file' };
      if (known) { setMeta(known); return; }
      setMeta(fallback);
      try {
        const jsmediatags = (await import('jsmediatags')).default;
        jsmediatags.read(file, {
          onSuccess: (r) => {
            const t = r.tags;
            let cover: string | undefined;
            if (t.picture) cover = URL.createObjectURL(new Blob([new Uint8Array(t.picture.data)], { type: t.picture.format }));
            setMeta({ id: 'file', title: t.title || fallback.title, artist: t.artist || fallback.artist, cover });
          },
          onError: () => {},
        });
      } catch { /* tags are optional */ }
    } catch (e) {
      say(`That file would not play (${(e as Error).message}). Try an MP3, WAV, OGG or M4A.`, true);
    } finally {
      setLoading(null);
    }
  }, [engine, say]);

  const playShowcase = useCallback(async (t: ShowcaseTrack) => {
    if (meta?.id === t.id && inputType === 'file') {
      await engine.togglePlay();
      setPlaying(engine.playing);
      return;
    }
    setLoading(t.id);
    await engine.stop(); // the old track's tempo must not show while the new one renders
    setBpm(0);
    const file = await showcaseFile(t);
    await playFile(file, { id: t.id, title: t.title, artist: `${t.artist}, ${t.genre}`, cover: coverUrl(t) });
  }, [engine, inputType, meta, playFile]);

  // Drop an audio file anywhere on the page
  useEffect(() => {
    const over = (e: DragEvent) => { e.preventDefault(); setDragOver(true); };
    const leave = (e: DragEvent) => { if (!e.relatedTarget) setDragOver(false); };
    const drop = (e: DragEvent) => {
      e.preventDefault();
      setDragOver(false);
      const f = e.dataTransfer?.files?.[0];
      if (f) playFile(f);
    };
    window.addEventListener('dragover', over);
    window.addEventListener('dragleave', leave);
    window.addEventListener('drop', drop);
    return () => { window.removeEventListener('dragover', over); window.removeEventListener('dragleave', leave); window.removeEventListener('drop', drop); };
  }, [playFile]);

  const toggleMic = useCallback(async () => {
    if (inputType === 'mic') {
      await engine.stop();
      setInputType('idle');
      setPlaying(false);
      setMeta(null);
      return;
    }
    try {
      await engine.startMic();
      setInputType('mic');
      setPlaying(true);
      setBpm(0);
      setMeta({ id: 'mic', title: 'Microphone', artist: 'Listening to the room' });
    } catch {
      say('The microphone is blocked. Allow it in the browser’s site settings, then try again.', true);
    }
  }, [inputType, engine, say]);

  const togglePlay = useCallback(async () => {
    if (inputType === 'idle') return playShowcase(SHOWCASE[0]);
    if (inputType === 'file') {
      await engine.togglePlay();
      setPlaying(engine.playing);
    }
  }, [inputType, engine, playShowcase]);

  const toggleFullscreen = useCallback(() => {
    if (!document.fullscreenElement) document.documentElement.requestFullscreen?.().catch(() => {});
    else document.exitFullscreen?.().catch(() => {});
  }, []);
  useEffect(() => {
    const onFs = () => setIsFullscreen(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', onFs);
    return () => document.removeEventListener('fullscreenchange', onFs);
  }, []);

  // In full screen the chips hide after 4 s without input
  useEffect(() => {
    const wake = () => {
      setIdle(false);
      if (idleTimerRef.current) window.clearTimeout(idleTimerRef.current);
      idleTimerRef.current = window.setTimeout(() => setIdle(true), 4000);
    };
    wake();
    ['mousemove', 'touchstart', 'keydown'].forEach((ev) => window.addEventListener(ev, wake));
    return () => {
      ['mousemove', 'touchstart', 'keydown'].forEach((ev) => window.removeEventListener(ev, wake));
      if (idleTimerRef.current) window.clearTimeout(idleTimerRef.current);
    };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t?.tagName === 'INPUT' || t?.getAttribute('role') === 'slider') return;
      if (e.key === 'f' || e.key === 'F') toggleFullscreen();
      else if (e.key === ' ' && t?.tagName !== 'BUTTON') { e.preventDefault(); togglePlay(); }
      else if (e.key >= '1' && e.key <= '7') setMode(MODE_LIST[+e.key - 1].id);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [toggleFullscreen, togglePlay]);

  const stamp = () => new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const download = (blob: Blob, name: string) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  };

  // The crop guide for the chosen format, centred in the stage, in CSS pixels
  const guide = (() => {
    const r = ASPECT_RATIO[aspect];
    let gw = stageDims.w, gh = gw / r;
    if (gh > stageDims.h) { gh = stageDims.h; gw = gh * r; }
    return { x: (stageDims.w - gw) / 2, y: (stageDims.h - gh) / 2, w: gw, h: gh };
  })();
  const guideShown = Math.abs(guide.w - stageDims.w) > 8 || Math.abs(guide.h - stageDims.h) > 8;

  const saveFrame = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const [ow, oh] = EXPORT_SIZE[aspect];
    const scale = canvas.width / stageDims.w;
    const off = document.createElement('canvas');
    off.width = ow;
    off.height = oh;
    off.getContext('2d')!.drawImage(canvas, guide.x * scale, guide.y * scale, guide.w * scale, guide.h * scale, 0, 0, ow, oh);
    off.toBlob((blob) => {
      if (!blob) return;
      download(blob, `hertz-so-good-${stamp()}.png`);
      say(`Frame saved, ${ow} by ${oh} PNG.`);
    }, 'image/png');
  }, [aspect, guide.x, guide.y, guide.w, guide.h, stageDims.w, say]);

  const recordLoop = useCallback(() => {
    if (recording !== null || inputType === 'idle') return;
    const [ow, oh] = EXPORT_SIZE[aspect];
    const off = document.createElement('canvas');
    off.width = ow;
    off.height = oh;
    const offCtx = off.getContext('2d')!;
    const stream = off.captureStream(60);
    engine.getCaptureStream()?.getAudioTracks().forEach((t) => stream.addTrack(t));
    const mime = MediaRecorder.isTypeSupported('video/webm;codecs=vp9,opus') ? 'video/webm;codecs=vp9,opus' : 'video/webm';
    const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 6_000_000 });
    const chunks: Blob[] = [];
    rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
    const scratch: ScratchState = {};
    const start = performance.now();
    let raf = 0;
    const tick = () => {
      const now = performance.now();
      const t = (now - start) / (LOOP_SECONDS * 1000);
      setRecording(Math.min(1, t));
      if (t >= 1) { rec.stop(); return; }
      const frame = engine.sample(now);
      if (frame) {
        const rc: RenderContext = {
          ctx: offCtx, w: ow, h: oh, palette: paletteCurrentRef.current, frame, now,
          beatFlash: reducedMotion.current ? 0 : Math.max(0, 1 - (now - lastBeatRef.current) / 80),
          bandScale, scratch,
        };
        renderMode(mode, rc);
      }
      raf = requestAnimationFrame(tick);
    };
    rec.onstop = () => {
      cancelAnimationFrame(raf);
      download(new Blob(chunks, { type: 'video/webm' }), `hertz-so-good-loop-${aspect.replace(':', 'x')}-${stamp()}.webm`);
      setRecording(null);
      say(`Loop saved, ${LOOP_SECONDS} s WebM at ${ow} by ${oh}.`);
    };
    rec.start();
    raf = requestAnimationFrame(tick);
  }, [aspect, bandScale, engine, inputType, mode, recording, say]);

  const copyShareLink = useCallback(() => {
    const h = encodeHash({ mode, palette: paletteId, aspect, response, ...bandScale });
    history.replaceState(null, '', window.location.pathname + window.location.search + h);
    navigator.clipboard?.writeText(window.location.href).then(
      () => say('Link copied. It opens with this mode, palette, format and tuning.'),
      () => say('Could not reach the clipboard. The link is in the address bar.', true),
    );
  }, [mode, paletteId, aspect, response, bandScale, say]);

  const active = inputType !== 'idle';
  const bpmShown = bpm >= 60 && bpm <= 200;
  const bandsTouched = Object.values(bandScale).some((v) => v !== 1);

  const nowPlaying = (
    <div className="now">
      {meta?.cover ? <img src={meta.cover} alt="" /> : <span className="cover-blank"><Waveform size={18} /></span>}
      <div className="now-text">
        <b>{meta?.title ?? 'Nothing playing'}</b>
        <span>{meta?.artist ?? 'Pick a track to start'}</span>
      </div>
    </div>
  );

  const tracks = (
    <section className={`col col-tracks ${tab === 'tracks' ? 'on' : ''}`} aria-label="Tracks">
      <h2>Tracks</h2>
      <ul className="tracks">
        {SHOWCASE.map((t) => {
          const on = meta?.id === t.id;
          return (
            <li key={t.id}>
              <button className={`track ${on ? 'on' : ''}`} data-track={t.id} onClick={() => playShowcase(t)} aria-pressed={on}>
                <img src={coverUrl(t)} alt="" />
                <span className="track-text"><b>{t.title}</b><span>{t.artist}, {t.genre}</span></span>
                <span className="track-end">
                  {loading === t.id ? <span className="num">Loading</span>
                    : on && playing ? <Pause size={16} weight="fill" aria-label="Pause" />
                    : <span className="num">{t.bpm}</span>}
                </span>
              </button>
            </li>
          );
        })}
        {meta?.id === 'file' && (
          <li>
            <button className="track on" onClick={togglePlay} aria-pressed>
              {meta.cover ? <img src={meta.cover} alt="" /> : <span className="cover-blank"><Waveform size={18} /></span>}
              <span className="track-text"><b>{meta.title}</b><span>{meta.artist}</span></span>
              <span className="track-end">{playing ? <Pause size={16} weight="fill" aria-label="Pause" /> : <Play size={16} weight="fill" aria-label="Play" />}</span>
            </button>
          </li>
        )}
      </ul>
      <div className="sources">
        <input ref={fileInputRef} type="file" accept="audio/*" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) playFile(f); e.target.value = ''; }} />
        <button className="btn" onClick={() => fileInputRef.current?.click()}><FolderOpen size={18} />Open a file</button>
        <button className={`btn ${inputType === 'mic' ? 'sel' : ''}`} onClick={toggleMic} aria-pressed={inputType === 'mic'}>
          {inputType === 'mic' ? <MicrophoneSlash size={18} /> : <Microphone size={18} />}{inputType === 'mic' ? 'Stop microphone' : 'Microphone'}
        </button>
      </div>
      {inputType === 'mic' && <Fader label="Mic sensitivity" value={micSens} min={0} max={1} step={0.01} display={`${Math.round(micSens * 100)}%`} onChange={setMicSens} />}
    </section>
  );

  return (
    <div className={`app tab-${tab} ${isFullscreen ? 'fullscreen' : ''} ${idle && isFullscreen ? 'idle' : ''}`}>
      <header className="top">
        <h1 className="wm">Hertz So Good</h1>
        <div className="top-now">{nowPlaying}</div>
        <div className="bpm" aria-live="polite">
          {active ? (bpmShown ? <><span className="num">{Math.round(bpm)}</span>BPM</> : <span className="finding">Finding the tempo</span>) : null}
        </div>
        <button className="btn fs" onClick={toggleFullscreen} aria-label={isFullscreen ? 'Exit full screen' : 'Full screen'}>
          {isFullscreen ? <ArrowsIn size={18} /> : <ArrowsOut size={18} />}<span>{isFullscreen ? 'Exit full screen' : 'Full screen'}</span>
        </button>
      </header>

      <div className={`stage ${dragOver ? 'drag' : ''}`} ref={stageRef} onClick={() => inputType === 'file' && togglePlay()}>
        <canvas ref={canvasRef} className={active ? '' : 'resting'} style={{ width: stageDims.w, height: stageDims.h }} />
        {guideShown && active && (
          <div className={`guide ${recording !== null ? 'recording' : ''}`} style={{ left: guide.x, top: guide.y, width: guide.w, height: guide.h }} aria-hidden>
            <span>{aspect} {recording !== null ? `recording, ${Math.ceil(LOOP_SECONDS * (1 - recording))} s left` : 'export'}</span>
          </div>
        )}
        {recording !== null && <div className="rec-bar" aria-hidden><i style={{ transform: `scaleX(${recording})` }} /></div>}
        {!active && (
          <div className="start" onClick={(e) => e.stopPropagation()}>
            <div className="start-card">
            <p className="start-title">Pick a track and watch it move</p>
            <button className="btn pri" data-act="start" onClick={(e) => { e.stopPropagation(); playShowcase(SHOWCASE[0]); }}>
              <Play size={18} weight="fill" />Play {SHOWCASE[0].title}
            </button>
            <p className="start-sub">or drop an audio file anywhere on the page</p>
            </div>
          </div>
        )}
        {dragOver && <div className="drop">Drop to play this file</div>}
        {isFullscreen && <div className="fs-chip">{nowPlaying}{active && bpmShown && <span className="num">{Math.round(bpm)} BPM</span>}</div>}
      </div>

      <div className="np">
        {nowPlaying}
        <button className="play" onClick={inputType === 'mic' ? toggleMic : togglePlay} aria-label={inputType === 'mic' ? 'Stop microphone' : playing ? 'Pause' : 'Play'}>
          {inputType === 'mic' ? <Stop size={20} weight="fill" /> : playing ? <Pause size={20} weight="fill" /> : <Play size={20} weight="fill" />}
        </button>
      </div>
      <div className="tabs" role="tablist">
        {(['tracks', 'look', 'tune', 'export'] as Tab[]).map((t) => (
          <button key={t} data-tab={t} role="tab" aria-selected={tab === t} className={tab === t ? 'on' : ''} onClick={() => setTab(t)}>{t[0].toUpperCase() + t.slice(1)}</button>
        ))}
      </div>

      <main className="deck">
        {tracks}
        <section className={`col col-mode ${tab === 'look' ? 'on' : ''}`} aria-label="Mode">
          <h2>Mode</h2>
          <div className="modes">
            {MODE_LIST.map((m, i) => (
              <button key={m.id} data-mode={m.id} className={mode === m.id ? 'on' : ''} aria-pressed={mode === m.id} onClick={() => setMode(m.id)}>
                {m.label}<span className="num">{i + 1}</span>
              </button>
            ))}
          </div>
        </section>
        <section className={`col col-palette ${tab === 'look' ? 'on' : ''}`} aria-label="Palette">
          <h2>Palette</h2>
          <ul className="pals">
            {PALETTES.map((p) => (
              <li key={p.id}>
                <button data-palette={p.id} className={paletteId === p.id ? 'on' : ''} aria-pressed={paletteId === p.id} onClick={() => setPaletteId(p.id)}>
                  <span className="sw" aria-hidden><i style={{ background: rgb(p.primary) }} /><i style={{ background: rgb(p.chromatic ? [60, 200, 90] : p.secondary) }} />{p.chromatic && <i style={{ background: rgb([60, 60, 255]) }} />}</span>
                  {p.name}
                </button>
              </li>
            ))}
          </ul>
        </section>
        <section className={`col col-tune ${tab === 'tune' ? 'on' : ''}`} aria-label="Tune">
          <h2>Tune {bandsTouched && <button className="link" onClick={() => setBandScale({ ...DEFAULT_BAND_SCALE })}>Reset bands</button>}</h2>
          <Fader label="Response" value={response} min={0.4} max={0.95} step={0.01} display={responseWord(response)} onChange={setResponse} />
          <Fader label="Sub, 20 to 60 Hz" value={bandScale.sub} min={0} max={2} step={0.05} display={`${bandScale.sub.toFixed(1)}x`} onChange={(v) => setBandScale((s) => ({ ...s, sub: v }))} />
          <Fader label="Bass, 60 to 250 Hz" value={bandScale.bass} min={0} max={2} step={0.05} display={`${bandScale.bass.toFixed(1)}x`} onChange={(v) => setBandScale((s) => ({ ...s, bass: v }))} />
          <Fader label="Mid, 250 Hz to 4 kHz" value={bandScale.mid} min={0} max={2} step={0.05} display={`${bandScale.mid.toFixed(1)}x`} onChange={(v) => setBandScale((s) => ({ ...s, mid: v }))} />
          <Fader label="Treble, 4 kHz and up" value={bandScale.treble} min={0} max={2} step={0.05} display={`${bandScale.treble.toFixed(1)}x`} onChange={(v) => setBandScale((s) => ({ ...s, treble: v }))} />
        </section>
        <section className={`col col-export ${tab === 'export' ? 'on' : ''}`} aria-label="Export">
          <h2>Export</h2>
          <div className="seg" role="radiogroup" aria-label="Format">
            {ASPECTS.map((a) => (
              <button key={a} data-aspect={a} role="radio" aria-checked={aspect === a} className={aspect === a ? 'on' : ''} onClick={() => setAspect(a)}>{a}</button>
            ))}
          </div>
          <button className="btn pri wide" onClick={recordLoop} disabled={!active || recording !== null}>
            <Record size={18} weight="fill" />{recording !== null ? `Recording, ${Math.ceil(LOOP_SECONDS * (1 - recording))} s left` : `Record ${LOOP_SECONDS} s loop`}
          </button>
          <button className="btn wide" onClick={saveFrame} disabled={!active}><ImageIcon size={18} />Save frame</button>
          <button className="btn wide" onClick={copyShareLink}><LinkSimple size={18} />Copy link to this look</button>
          {/* Hidden, not removed, while playing: removing it shrank the deck 44 px and reflowed the stage. */}
          <p className="hint" style={active ? { visibility: 'hidden' } : undefined} aria-hidden={active}>Play a track to record a loop or save a frame.</p>
          <div className="keys" aria-label="Keyboard">
            <h3>Keys</h3>
            <span className="key"><kbd>1 to 7</kbd>Switch mode</span>
            <span className="key"><kbd>Space</kbd>Play and pause</span>
            <span className="key"><kbd>F</kbd>Full screen</span>
          </div>
        </section>
      </main>

      <div className={`status ${status?.error ? 'err' : ''}`} role="status" aria-live="polite">{status?.text}</div>
    </div>
  );
}

export default App;
