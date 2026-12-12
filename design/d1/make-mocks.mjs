// Three direction mocks on real content: stage frames captured from the fixed renderer playing the
// built-in showcase tracks (harness.html). node design/d1/make-mocks.mjs -> design/d1/{a,b,c}/ shots
import { writeFileSync, mkdirSync } from 'node:fs';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import * as P from '@phosphor-icons/react/ssr';
const { chromium } = await import('/home/eve/workspaces/shared/tools/playwright/node_modules/playwright/index.mjs');
const here = new URL('.', import.meta.url).pathname;
const NMP = new URL('../../node_modules/', import.meta.url).pathname;
const ic = (n, s = 18, w = 'regular') => renderToStaticMarkup(h(P[n], { size: s, weight: w }));
const TRACKS = [
  ['Artemis Two Step', 'Halfway Orbit', 'House', 124],
  ['Extra Time in Toronto', 'The Late Kickoffs', 'Drum and bass', 172],
  ['Cortina Night Slalom', 'Neon Pistes', 'Synthwave', 100],
  ['Comet Tail, Slowly', 'Paper Satellites', 'Lo-fi', 84],
  ['Mexico City Kickoff', 'Lumen Drift', 'Techno', 132],
];
const COVERS = [['#1d2b3a', '#e8d9b5', '#f07a4a'], ['#122620', '#c9f27a', '#f2f2ea'], ['#241a3d', '#ff9f68', '#ffe2a8'], ['#3b2f2a', '#d8b48a', '#8fb7a8'], ['#0f1a17', '#e5483a', '#f3efe6']];
const cover = (i, s = 40) => { const [bg, a, b] = COVERS[i]; return `<svg width="${s}" height="${s}" viewBox="0 0 40 40" style="border-radius:6px;flex:none"><rect width="40" height="40" fill="${bg}"/><circle cx="${14 + i * 3}" cy="22" r="11" fill="${a}"/><rect x="22" y="${8 + i * 2}" width="10" height="24" fill="${b}"/></svg>`; };
const MODES = ['Bars', 'Wave', 'Spectrogram', 'Radial', 'Lissajous', 'Constellation', 'Particles'];
const PALS = [['Amber', '#ffab00', '#ff00aa'], ['Synthwave', '#ff3cc8', '#783cff'], ['Neon', '#50dcff', '#78ff3c'], ['Forest', '#78c850', '#f0b43c'], ['Fire', '#ff5028', '#ffb428'], ['Ocean', '#3ca0f0', '#50e6dc'], ['Monochrome', '#f0f0f0', '#a0a0a0'], ['Chromatic', '#ff3c3c', '#3c3cff']];
const fonts = `<link rel="stylesheet" href="${NMP}@fontsource-variable/manrope/index.css"><link rel="stylesheet" href="${NMP}@fontsource/jetbrains-mono/400.css">`;
const base = `*{box-sizing:border-box;margin:0;padding:0}body{font:14px/20px 'Manrope Variable',sans-serif;-webkit-font-smoothing:antialiased;background:var(--bg);color:var(--ink)}svg{display:block;flex:none}button{font:inherit;color:inherit;border:0;background:none}ul{list-style:none}.num{font-family:'JetBrains Mono',monospace;font-variant-numeric:tabular-nums}
.fader{height:4px;border-radius:2px;background:var(--line);position:relative}.fader i{position:absolute;left:0;top:0;bottom:0;border-radius:2px;background:var(--acc)}.fader b{position:absolute;top:-6px;width:16px;height:16px;border-radius:8px;background:var(--knob);box-shadow:0 0 0 1px var(--line)}`;
const page = (t, css, b) => `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${t}</title>${fonts}<style>${base}${css}</style></head><body>${b}</body></html>`;
const fader = (pct) => `<div class="fader"><i style="width:${pct}%"></i><b style="left:calc(${pct}% - 8px)"></b></div>`;
const img = (f, cls = 'frame') => `<img class="${cls}" src="${here}${f}.png">`;

// ---------- A: Deck. The stage fills the width; one deck below with every control under a label. Graphite + amber.
const A = page('A Deck', `
:root{--bg:#151517;--card:#1f1f22;--line:#333337;--ink:#f5f5f7;--ink2:#a1a1a8;--acc:#ffab00;--accink:#1a1300;--knob:#f5f5f7;--sel:#2a2a2e}
@media (prefers-color-scheme:light){:root{--bg:#f3f2ef;--card:#ffffff;--line:#dedcd6;--ink:#1b1b1d;--ink2:#64646b;--acc:#b86e00;--accink:#fff;--knob:#fff;--sel:#efece4}}
.top{display:flex;align-items:center;gap:16px;height:56px;padding:0 24px}.wm{font-weight:700;font-size:18px;letter-spacing:-.01em}.now{display:flex;align-items:center;gap:12px;margin-left:24px}.now b{display:block;font-weight:600}.now span{color:var(--ink2);font-size:12px;line-height:16px}
.bpm{margin-left:auto;display:flex;align-items:baseline;gap:6px;color:var(--ink2)}.bpm .num{font-size:20px;color:var(--ink)}.fs{display:flex;gap:8px;align-items:center;height:36px;padding:0 12px;border:1px solid var(--line);border-radius:8px}
.stage{margin:0 24px;border-radius:12px;overflow:hidden;position:relative;height:548px;background:#111}.stage .frame{width:100%;height:100%;object-fit:cover;display:block}
.guide{position:absolute;top:0;bottom:0;left:50%;width:308px;transform:translateX(-50%);box-shadow:0 0 0 9999px rgba(0,0,0,.45);border:1px dashed rgba(255,255,255,.5)}.guide span{position:absolute;top:8px;left:8px;font-size:12px;color:#fff}
.deck{display:grid;grid-template-columns:1.3fr 1fr 1fr 1.1fr 1fr;gap:24px;padding:24px}.deck h3{font-size:12px;line-height:16px;color:var(--ink2);font-weight:600;margin-bottom:8px}
.tr li{display:flex;gap:12px;align-items:center;padding:6px 8px;margin:0 -8px;border-radius:8px}.tr li.on{background:var(--sel)}.tr b{font-weight:600;display:block}.tr span{color:var(--ink2);font-size:12px;line-height:16px}.tr .num{margin-left:auto;color:var(--ink2);font-size:12px}
.src{display:flex;gap:8px;margin-top:8px}.src button{flex:1;display:flex;gap:6px;align-items:center;justify-content:center;height:36px;border:1px solid var(--line);border-radius:8px}
.modes{display:grid;grid-template-columns:1fr 1fr;gap:4px}.modes button{display:flex;justify-content:space-between;height:32px;align-items:center;padding:0 10px;border-radius:6px;text-align:left}.modes button span{color:var(--ink2);font-size:12px}.modes .on{background:var(--sel);font-weight:600;box-shadow:inset 2px 0 var(--acc)}
.pals li{display:flex;align-items:center;gap:10px;height:30px;padding:0 8px;margin:0 -8px;border-radius:6px}.pals li.on{background:var(--sel);font-weight:600}.sw{width:28px;height:14px;border-radius:3px;display:flex;overflow:hidden}.sw i{flex:1}
.knob{margin-bottom:14px}.knob div:first-child{display:flex;justify-content:space-between;margin-bottom:8px}.knob .num{color:var(--ink2);font-size:12px}
.seg{display:flex;border:1px solid var(--line);border-radius:8px;padding:2px;margin-bottom:12px}.seg button{flex:1;height:32px;border-radius:6px;color:var(--ink2)}.seg .on{background:var(--sel);color:var(--ink);font-weight:600}
.pri{width:100%;height:44px;border-radius:8px;background:var(--acc);color:var(--accink);font-weight:600;display:flex;gap:8px;align-items:center;justify-content:center}.sec{width:100%;height:36px;margin-top:8px;border-radius:8px;border:1px solid var(--line);display:flex;gap:8px;align-items:center;justify-content:center}
.hint{color:var(--ink2);font-size:12px;line-height:16px;margin-top:8px}
@media (max-width:600px){.top{padding:0 16px;height:52px}.now,.fs span{display:none}.stage{margin:0;border-radius:0;height:220px}.guide{width:124px}
.np{display:flex;gap:12px;align-items:center;padding:12px 16px}.np b{display:block;font-weight:600}.np span{color:var(--ink2);font-size:12px}.np .play{margin-left:auto;width:44px;height:44px;border-radius:22px;background:var(--acc);color:var(--accink);display:grid;place-items:center}
.tabs{display:flex;margin:0 16px;border-bottom:1px solid var(--line)}.tabs button{flex:1;height:44px;color:var(--ink2)}.tabs .on{color:var(--ink);font-weight:600;box-shadow:inset 0 -2px var(--acc)}
.deck{display:block;padding:16px}.deck>section{display:none}.deck>section.m{display:block}.deck>section.m+section.m{margin-top:24px}}
@media (min-width:601px){.np,.tabs{display:none}}`,
`<header class="top"><div class="wm">Visual Flux</div><div class="now">${cover(0, 32)}<div><b>Artemis Two Step</b><span>Halfway Orbit</span></div></div><div class="bpm"><span class="num">124</span>BPM</div><button class="fs">${ic('ArrowsOut')}<span>Full screen</span></button></header>
<div class="stage">${img('f-a1440')}<div class="guide"><span>9:16 crop</span></div></div>
<div class="np">${cover(0)}<div><b>Artemis Two Step</b><span>Halfway Orbit, House</span></div><button class="play">${ic('Pause', 20, 'fill')}</button></div>
<div class="tabs"><button>Tracks</button><button class="on">Look</button><button>Tune</button><button>Export</button></div>
<main class="deck">
<section><h3>Tracks</h3><ul class="tr">${TRACKS.map((t, i) => `<li class="${i ? '' : 'on'}">${cover(i, 32)}<div><b>${t[0]}</b><span>${t[1]}, ${t[2]}</span></div><span class="num">${t[3]}</span></li>`).join('')}</ul><div class="src"><button>${ic('FolderOpen')}Open a file</button><button>${ic('Microphone')}Microphone</button></div></section>
<section class="m"><h3>Mode</h3><div class="modes">${MODES.map((m, i) => `<button class="${i ? '' : 'on'}">${m}<span class="num">${i + 1}</span></button>`).join('')}</div></section>
<section class="m"><h3>Palette</h3><ul class="pals">${PALS.map((p, i) => `<li class="${i ? '' : 'on'}"><span class="sw"><i style="background:${p[1]}"></i><i style="background:${p[2]}"></i></span>${p[0]}</li>`).join('')}</ul></section>
<section><h3>Tune</h3>${[['Response', 'Smooth', 64], ['Sub', '1.0x', 50], ['Bass', '1.2x', 60], ['Mid', '1.0x', 50], ['Treble', '1.4x', 70]].map(([l, v, p]) => `<div class="knob"><div><span>${l}</span><span class="num">${v}</span></div>${fader(p)}</div>`).join('')}</section>
<section><h3>Export</h3><div class="seg">${['16:9', '1:1', '4:5', '9:16'].map((a) => `<button class="${a === '9:16' ? 'on' : ''}">${a}</button>`).join('')}</div><button class="pri">${ic('Record', 18, 'fill')}Record 5 s loop</button><button class="sec">${ic('Image')}Save frame</button><button class="sec">${ic('LinkSimple')}Copy link to this look</button><p class="hint">Space plays and pauses, 1 to 7 switch mode, F is full screen.</p></section>
</main>`);

// ---------- B: Theatre. Full-bleed stage, one solid bar at the bottom, sheets for the rest. Ink black + magenta.
const B = page('B Theatre', `
:root{--bg:#0d0d10;--card:#1c1c20;--line:#34343a;--ink:#f5f5f7;--ink2:#a5a5ad;--acc:#ff4fa3;--knob:#fff;--sel:#2b2b31}
@media (prefers-color-scheme:light){:root{--card:#fbfaf8;--line:#e2dfd9;--ink:#18181b;--ink2:#66666e;--acc:#c2185b;--sel:#f0ede8}}
body{height:100vh;overflow:hidden;position:relative;background:#0d0d10}.full{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
.chip{position:absolute;top:24px;left:24px;display:flex;gap:12px;align-items:center;color:#fff}.chip b{display:block;font-size:16px;line-height:24px}.chip span{font-size:12px;color:rgba(255,255,255,.7)}
.bp{position:absolute;top:24px;right:24px;color:#fff;text-align:right}.bp .num{font-size:30px;line-height:36px}.bp span{display:block;font-size:12px;color:rgba(255,255,255,.7)}
.bar{position:absolute;left:24px;right:24px;bottom:24px;height:64px;border-radius:16px;background:var(--card);display:flex;align-items:center;gap:8px;padding:0 12px}
.ib{width:44px;height:44px;border-radius:22px;display:grid;place-items:center}.ib.pri{background:var(--acc);color:#fff}
.pills{display:flex;gap:2px;margin:0 auto}.pills button{height:40px;padding:0 14px;border-radius:20px;color:var(--ink2)}.pills .on{background:var(--sel);color:var(--ink);font-weight:600}
.tb{height:40px;padding:0 14px;border-radius:20px;display:flex;gap:8px;align-items:center;border:1px solid var(--line)}
.sheet{position:absolute;right:24px;bottom:100px;width:360px;border-radius:16px;background:var(--card);padding:20px}.sheet h3{font-size:12px;color:var(--ink2);font-weight:600;margin:0 0 8px}.sheet h3+*{margin-bottom:16px}
.pg{display:grid;grid-template-columns:1fr 1fr;gap:6px}.pg button{display:flex;gap:8px;align-items:center;height:36px;padding:0 8px;border-radius:8px;text-align:left}.pg .on{background:var(--sel);font-weight:600}.sw{width:24px;height:12px;border-radius:3px;display:flex;overflow:hidden}.sw i{flex:1}
.knob{margin-bottom:12px}.knob div:first-child{display:flex;justify-content:space-between;margin-bottom:8px}.knob .num{color:var(--ink2);font-size:12px}
@media (max-width:600px){.chip{top:16px;left:16px}.bp{top:16px;right:16px}.bar{left:8px;right:8px;bottom:8px;height:auto;flex-wrap:wrap;padding:8px}.pills{order:3;width:100%;overflow:hidden;margin:4px 0 0}.pills button{padding:0 12px}.sheet{left:8px;right:8px;width:auto;bottom:128px}.tb span{display:none}}`,
`<img class="full" src="${here}f-b1440.png" srcset="${here}f-b390.png 390w, ${here}f-b1440.png 1440w" sizes="100vw">
<div class="chip">${cover(2, 44)}<div><b>Cortina Night Slalom</b><span>Neon Pistes, Synthwave</span></div></div>
<div class="bp"><span class="num">100</span><span>BPM</span></div>
<div class="sheet"><h3>Palette</h3><div class="pg">${PALS.map((p, i) => `<button class="${i === 1 ? 'on' : ''}"><span class="sw"><i style="background:${p[1]}"></i><i style="background:${p[2]}"></i></span>${p[0]}</button>`).join('')}</div><h3>Tune</h3><div>${[['Response', 'Smooth', 64], ['Bass', '1.2x', 60], ['Treble', '1.4x', 70]].map(([l, v, p]) => `<div class="knob"><div><span>${l}</span><span class="num">${v}</span></div>${fader(p)}</div>`).join('')}</div></div>
<nav class="bar"><button class="ib">${ic('Queue', 22)}</button><button class="ib pri">${ic('Pause', 22, 'fill')}</button>
<div class="pills">${MODES.map((m, i) => `<button class="${i === 3 ? 'on' : ''}">${m}</button>`).join('')}</div>
<button class="tb">${ic('Palette')}<span>Look</span></button><button class="tb">${ic('Export')}<span>Export</span></button><button class="ib">${ic('ArrowsOut', 22)}</button></nav>`);

// ---------- C: Loop maker. Export first: a phone-shaped frame, a crate of tracks, format and style. Paper + ink green.
const C = page('C Loop maker', `
:root{--bg:#f2efe8;--card:#fffdf8;--line:#ddd8cc;--ink:#1e231f;--ink2:#636a63;--acc:#1f5c45;--knob:#fff;--sel:#e7efe9}
@media (prefers-color-scheme:dark){:root{--bg:#1b1c1b;--card:#252725;--line:#383b38;--ink:#f2f3ef;--ink2:#a9ada7;--acc:#79c3a1;--sel:#26352e}}
.top{display:flex;align-items:center;height:64px;padding:0 32px;border-bottom:1px solid var(--line)}.wm{font-weight:700;font-size:18px}.top p{margin-left:16px;color:var(--ink2)}
.wrap{display:grid;grid-template-columns:320px 1fr 340px;gap:32px;padding:32px;height:calc(100vh - 64px)}
.card{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:20px}h3{font-size:16px;line-height:24px;margin-bottom:12px}
.tr li{display:flex;gap:12px;align-items:center;padding:10px 12px;margin:0 -12px;border-radius:8px}.tr li.on{background:var(--sel)}.tr b{font-weight:600;display:block}.tr span{color:var(--ink2);font-size:12px;line-height:16px}.tr .num{margin-left:auto;color:var(--ink2);font-size:12px}
.add{margin-top:12px;display:flex;flex-direction:column;gap:8px}.add button{height:40px;border:1px dashed var(--line);border-radius:8px;display:flex;gap:8px;align-items:center;justify-content:center;color:var(--ink2)}
.mid{display:flex;flex-direction:column;align-items:center;gap:16px}.phone{height:640px;aspect-ratio:9/16;border-radius:28px;overflow:hidden;border:8px solid #111;position:relative;background:#111}.phone img{width:100%;height:100%;object-fit:cover}
.phone .cap{position:absolute;left:16px;right:16px;bottom:20px;color:#fff;display:flex;gap:10px;align-items:center}.phone .cap b{display:block}.phone .cap span{font-size:12px;opacity:.75}
.strip{display:flex;gap:6px}.strip button{height:36px;padding:0 12px;border-radius:18px;border:1px solid var(--line);background:var(--card)}.strip .on{background:var(--ink);color:var(--bg);border-color:var(--ink)}
.fmt li{display:flex;justify-content:space-between;padding:10px 12px;margin:0 -12px;border-radius:8px}.fmt li.on{background:var(--sel);font-weight:600}.fmt span{color:var(--ink2)}
.pals{display:grid;grid-template-columns:repeat(4,1fr);gap:8px}.pals div{display:flex;flex-direction:column;gap:6px;font-size:12px;align-items:center}.pals i{width:100%;height:28px;border-radius:6px;display:flex;overflow:hidden}.pals i b{flex:1}.pals .on i{box-shadow:0 0 0 2px var(--card),0 0 0 4px var(--acc)}
.rec{margin-top:16px;width:100%;height:48px;border-radius:10px;background:var(--acc);color:#fff;font-weight:600;font-size:16px;display:flex;gap:8px;align-items:center;justify-content:center}.rec+p{color:var(--ink2);font-size:12px;margin-top:8px;text-align:center}
.card+.card{margin-top:24px}
@media (max-width:600px){.top{padding:0 16px}.top p{display:none}.wrap{display:block;padding:16px;height:auto}.wrap>.card:first-child{display:none}.phone{height:444px}.strip{overflow:hidden;width:100%}.right{margin-top:16px}}`,
`<header class="top"><div class="wm">Visual Flux</div><p>Make a looping video for your track: Spotify Canvas, Reels, Shorts.</p></header>
<div class="wrap"><section class="card"><h3>Crate</h3><ul class="tr">${TRACKS.map((t, i) => `<li class="${i === 1 ? 'on' : ''}">${cover(i)}<div><b>${t[0]}</b><span>${t[1]}</span></div><span class="num">${t[3]}</span></li>`).join('')}</ul><div class="add"><button>${ic('Plus')}Add your own track</button><button>${ic('Microphone')}Use the microphone</button></div></section>
<section class="mid"><div class="phone"><img src="${here}f-c1440.png" srcset="${here}f-c390.png 250w, ${here}f-c1440.png 360w" sizes="(max-width:600px) 250px, 360px"><div class="cap">${cover(1, 36)}<div><b>Extra Time in Toronto</b><span>The Late Kickoffs</span></div></div></div><div class="strip">${MODES.map((m, i) => `<button class="${i === 5 ? 'on' : ''}">${m}</button>`).join('')}</div></section>
<section class="right"><div class="card"><h3>Format</h3><ul class="fmt"><li class="on">Spotify Canvas<span>9:16, 8 s</span></li><li>Reel or Short<span>9:16, 15 s</span></li><li>Square post<span>1:1, 15 s</span></li><li>Video header<span>16:9, 10 s</span></li></ul></div>
<div class="card"><h3>Palette</h3><div class="pals">${PALS.map((p, i) => `<div class="${i === 5 ? 'on' : ''}"><i><b style="background:${p[1]}"></b><b style="background:${p[2]}"></b></i>${p[0]}</div>`).join('')}</div><button class="rec">${ic('Record', 20, 'fill')}Record 8 s loop</button><p>Saves a WebM with the audio, ready to upload.</p></div></section></div>`);

const b = await chromium.launch();
for (const [k, html] of Object.entries({ a: A, b: B, c: C })) {
  mkdirSync(here + k, { recursive: true });
  writeFileSync(`${here}${k}/mock.html`, html);
  for (const [w, hh] of [[1440, 900], [390, 844]]) for (const scheme of ['dark', 'light']) {
    const p = await b.newPage({ viewport: { width: w, height: hh }, deviceScaleFactor: 2, colorScheme: scheme });
    await p.goto(`file://${here}${k}/mock.html`); await p.waitForTimeout(300);
    await p.screenshot({ path: `${here}${k}/${k}-${w}-${scheme}.png`, fullPage: w < 600 });
    await p.close();
  }
}
await b.close();
console.log('ok');
