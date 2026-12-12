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
  for (let s = 0; s < 12; s++) { await p.waitForTimeout(1000); seen.push(parseInt(await p.textContent('.bpm'), 10) || 0); }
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

ok(external.length === 0, `no external requests (${external.join(', ')})`);
ok(errs.length === 0, `no console errors ${errs.join(' | ')}`);
await b.close();
console.log(fails ? `${fails} FAILED` : 'ALL OK');
process.exit(fails ? 1 : 0);
