// Smoke test against a served build: node scripts/smoke.mjs <url> <some-audio-file>
const { chromium } = await import(process.env.PLAYWRIGHT ?? '/home/eve/workspaces/shared/tools/playwright/node_modules/playwright/index.mjs');
const [url, wav] = process.argv.slice(2);
let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'ok  ' : 'FAIL'} ${m}`); if (!c) fails++; };
const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] });
const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
await ctx.grantPermissions(['clipboard-read', 'clipboard-write']);
const external = [];
await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)/, (r) => { external.push(r.request().url()); r.abort(); });
const p = await ctx.newPage();
const errs = [];
p.on('pageerror', (e) => errs.push(String(e)));
p.on('console', (m) => m.type() === 'error' && errs.push(m.text()));
await p.goto(url);
ok(await p.getByText('Pick a track and watch it move').isVisible(), 'fresh stage invites a first play');
ok(await p.getByRole('button', { name: /Record 5 s loop/ }).isDisabled(), 'Record waits for sound');
ok(await p.getByText('Play a track to record a loop or save a frame.').isVisible(), 'and says why');

// Tempo, every built-in track: sampled once a second for 12 s. Nothing shown may be off by more than 2 BPM
// (no climbing numbers while it settles), and the last 3 samples must all be the settled value.
const deckY = async () => (await p.locator('.deck').boundingBox())?.y;
const deckIdle = await deckY();
await p.getByRole('button', { name: 'Play Artemis Two Step' }).click();
// The card clears once the track has been synthesised, so wait for it (an instant isVisible() read raced it).
ok(await p.getByText('Pick a track and watch it move').waitFor({ state: 'hidden', timeout: 5000 }).then(() => true, () => false), 'the start button plays and clears the invite');
await p.waitForTimeout(2000);
const deckPlaying = await deckY();
ok(deckIdle === deckPlaying, `the deck stays put when playback starts (${deckIdle} then ${deckPlaying})`);
const TEMPO = [['comet', 84], ['cortina', 100], ['artemis', 124], ['kickoff', 132], ['extra-time', 172]];
for (const [id, want] of TEMPO) {
  await p.click(`[data-track=${id}]`);
  const seen = [];
  for (let s = 0; s < 15; s++) { await p.waitForTimeout(1000); seen.push(parseInt(await p.textContent('.bpm'), 10) || 0); }
  const wrong = seen.filter(v => v && Math.abs(v - want) > 2);
  const settled = seen.slice(-3).every(v => Math.abs(v - want) <= 2);
  ok(!wrong.length && settled, `tempo ${id} (${want}): ${seen.map(v => v || '-').join(' ')}`);
}
await p.click('[data-track=artemis]');
await p.waitForTimeout(1500);
ok((await p.textContent('.top-now')).includes('Halfway Orbit, House'), 'header names track and artist');

// the stage is painting: canvas not one flat colour
const lit = await p.evaluate(() => { const c = document.querySelector('canvas'); const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 0; i < d.length; i += 4 * 97) if (d[i] + d[i + 1] + d[i + 2] > 200) n++; return n; });
ok(lit > 50, `bars paint the stage (${lit} bright samples)`);

for (const [k, name] of [['2', 'Wave'], ['7', 'Particles'], ['1', 'Bars']]) {
  await p.keyboard.press(k);
  ok(await p.getByRole('button', { name: new RegExp('^' + name) }).getAttribute('aria-pressed') === 'true', `key ${k} selects ${name}`);
}
await p.getByRole('button', { name: 'Ocean', exact: true }).click();
ok(await p.getByRole('button', { name: 'Ocean', exact: true }).getAttribute('aria-pressed') === 'true', 'palette is picked by its name');

// fader: keyboard moves it, Reset bands appears and restores
await p.getByRole('slider', { name: /Treble/ }).focus();
await p.keyboard.press('End');
ok((await p.getByRole('slider', { name: /Treble/ }).getAttribute('aria-valuenow')) === '2', 'End takes treble to 2x');
await p.getByRole('button', { name: 'Reset bands' }).click();
ok((await p.getByRole('slider', { name: /Treble/ }).getAttribute('aria-valuenow')) === '1', 'Reset bands restores 1x');

// Save frame in 9:16 is 1080 x 1920
await p.getByRole('radio', { name: '9:16' }).click();
const [dl] = await Promise.all([p.waitForEvent('download'), p.getByRole('button', { name: 'Save frame' }).click()]);
const png = await dl.path();
const { readFileSync } = await import('node:fs');
const buf = readFileSync(png);
ok(buf.readUInt32BE(16) === 1080 && buf.readUInt32BE(20) === 1920, `frame PNG is ${buf.readUInt32BE(16)} x ${buf.readUInt32BE(20)}`);

// Record loop downloads a webm after 5 s
await p.getByRole('radio', { name: '1:1' }).click();
const t0 = Date.now();
const [dl2] = await Promise.all([p.waitForEvent('download', { timeout: 15000 }), p.getByRole('button', { name: /Record 5 s loop/ }).click()]);
const webm = readFileSync(await dl2.path());
ok(dl2.suggestedFilename().startsWith('hertz-so-good-loop-1x1-') && webm.length > 20000, `loop saved: ${dl2.suggestedFilename()} ${webm.length} bytes after ${Date.now() - t0} ms`);

// Copy link restores the look on a fresh load
await p.getByRole('button', { name: 'Copy link to this look' }).click();
const link = await p.evaluate(() => navigator.clipboard.readText());
const p2 = await ctx.newPage();
await p2.goto(link);
ok(await p2.getByRole('button', { name: 'Ocean', exact: true }).getAttribute('aria-pressed') === 'true' && await p2.getByRole('radio', { name: '1:1' }).getAttribute('aria-checked') === 'true', 'shared link restores palette and format');
// an old link with the retired palette id still opens
await p2.goto(url + '#v=' + Buffer.from(JSON.stringify({ mode: 'radial', palette: 'trollspace', aspect: '16:9', response: 0.8, sub: 1, bass: 1, mid: 1, treble: 1 })).toString('base64').replace(/=+$/, ''));
await p2.reload();
ok(await p2.getByRole('button', { name: 'Amber' }).getAttribute('aria-pressed') === 'true' && await p2.getByRole('button', { name: /^Radial/ }).getAttribute('aria-pressed') === 'true', 'old link: retired palette id opens as Amber');

// your own file: name from the file, honest artist line
if (wav) {
  await p.setInputFiles('input[type=file]', wav);
  await p.waitForTimeout(1500);
  ok((await p.textContent('.top-now')).includes('From your file'), 'untagged file reads "From your file", not Unknown artist');
}
// mic
await p.getByRole('button', { name: 'Microphone' }).click();
await p.waitForTimeout(800);
ok((await p.textContent('.top-now')).includes('Listening to the room'), 'mic is labelled');
ok(await p.getByRole('slider', { name: 'Mic sensitivity' }).isVisible(), 'mic sensitivity appears');

// The exact proof-shot sequence at 1920 dpr 2, where the spectrogram ran the page at ~44 fps and the old
// frame-rate-bound detector showed 89 for Kickoff (132). It must settle on 132 with no wrong number on the way.
{
  const c2 = await b.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 2, colorScheme: 'dark' });
  const q = await c2.newPage();
  await q.goto(url); await q.waitForTimeout(500);
  await q.getByRole('button', { name: /Mexico City Kickoff/ }).click(); await q.keyboard.press('3'); await q.getByRole('button', { name: 'Fire', exact: true }).click();
  const seen = [];
  for (let s = 0; s < 13; s++) { await q.waitForTimeout(1000); seen.push(parseInt(await q.textContent('.bpm'), 10) || 0); }
  const fps = await q.evaluate(() => new Promise((r) => { let n = 0; const t0 = performance.now(); const f = () => (performance.now() - t0 < 1000 ? (n++, requestAnimationFrame(f)) : r(n)); requestAnimationFrame(f); }));
  ok(!seen.some((v) => v && Math.abs(v - 132) > 2) && seen.slice(-3).every((v) => Math.abs(v - 132) <= 2), `tempo at 1920 dpr 2 in the spectrogram (${fps} fps): ${seen.map((v) => v || '-').join(' ')}`);
  await c2.close();
}
// The same sequence on a slow page (CPU throttle 4x, ~10 fps): frames too far apart to see every kick read 87 and
// 92 for Kickoff (132) and Eve saw 66. Below ~15 fps the tempo must stay on Finding, never show a wrong number.
{
  const c4 = await b.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 2, colorScheme: 'dark' });
  const q = await c4.newPage();
  await (await c4.newCDPSession(q)).send('Emulation.setCPUThrottlingRate', { rate: 4 });
  await q.goto(url); await q.waitForTimeout(500);
  await q.getByRole('button', { name: /Mexico City Kickoff/ }).click(); await q.keyboard.press('3'); await q.getByRole('button', { name: 'Fire', exact: true }).click();
  const seen = [];
  for (let s = 0; s < 15; s++) { await q.waitForTimeout(1000); seen.push(parseInt(await q.textContent('.bpm'), 10) || 0); }
  ok(!seen.some((v) => v && Math.abs(v - 132) > 2), `tempo at CPU throttle 4x shows nothing wrong: ${seen.map((v) => v || '-').join(' ')}`);
  await c4.close();
}

// The spectrogram's left edge at 1920 dpr 2, mid-fill and filled: no dark seam (a column far darker than the stage)
// and no flat block (the left edge far smoother, column to column, than the middle). Both were in round 2's shot,
// whose worst read 0.12 here. Ordinary music reads 0.6 to 1.0, so these thresholds catch only the gross cases;
// a thin line is the next check's job.
{
  const c3 = await b.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 2, colorScheme: 'dark' });
  const q = await c3.newPage();
  await q.goto(url); await q.waitForTimeout(500);
  // the shot order: radial on Cortina first, then the switch to Kickoff in the spectrogram
  await q.getByRole('button', { name: /Cortina Night Slalom/ }).click(); await q.keyboard.press('4'); await q.getByRole('button', { name: 'Synthwave', exact: true }).click(); await q.waitForTimeout(13000);
  await q.getByRole('button', { name: /Mexico City Kickoff/ }).click(); await q.keyboard.press('3'); await q.getByRole('button', { name: 'Fire', exact: true }).click();
  for (const at of [4, 13]) {
    await q.waitForTimeout(at === 4 ? 4000 : 9000);
    const m = await q.evaluate(() => {
      const cv = document.querySelector('.stage canvas') || document.querySelector('canvas');
      const { width: W, height: H } = cv; const d = cv.getContext('2d').getImageData(0, 0, W, H).data;
      const col = []; for (let x = 0; x < W; x += 2) { let s = 0; for (let y = 0; y < H; y += 8) { const o = (y * W + x) * 4; s += d[o] + d[o + 1] + d[o + 2]; } col.push(s / (H / 8)); }
      const med = [...col].sort((a, b) => a - b)[col.length >> 1];
      const n = 150; // 150 sampled columns = 300 device px = 150 css px
      const varOf = (a) => { let t = 0; for (let i = 1; i < a.length; i++) t += Math.abs(a[i] - a[i - 1]); return t / (a.length - 1); };
      const left = col.slice(2, n), mid = col.slice((col.length >> 1) - n / 2, (col.length >> 1) + n / 2);
      // and across the whole width, any single column under 80% of its neighbours 3 px either side: a 1 px line
      // where two mirrored copies met (round 3, before the fix) passed the left-edge numbers above.
      const all = []; for (let x = 0; x < W; x++) { let s = 0; for (let y = 0; y < H; y += 8) { const o = (y * W + x) * 4; s += d[o] + d[o + 1] + d[o + 2]; } all.push(s); }
      const lines = []; for (let x = 3; x < W - 3; x++) if (all[x] < ((all[x - 3] + all[x + 3]) / 2) * 0.8) lines.push(x);
      return { darkest: Math.min(...left) / med, smooth: varOf(left) / varOf(mid), lines };
    });
    ok(m.darkest > 0.5 && m.smooth > 0.3, `spectrogram left edge at ${at} s: darkest column ${m.darkest.toFixed(2)} of median, texture ${m.smooth.toFixed(2)} of the middle`);
    ok(!m.lines.length, `spectrogram has no dark line across the width at ${at} s${m.lines.length ? ': device x ' + m.lines.join(',') : ''}`);
  }
  await c3.close();
}
ok(external.length === 0, `no external requests (${external.join(', ')})`);
ok(errs.length === 0, `no console errors ${errs.join(' | ')}`);
await b.close();
console.log(fails ? `${fails} FAILED` : 'ALL OK');
process.exit(fails ? 1 : 0);
