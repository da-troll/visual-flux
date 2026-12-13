// node scripts/take-templates.mjs <url> <outdir>: renders what the top bar can show, at the recorder's 1920x1080
// capture scale 2, for check-take.py: each track's title, and the tempo readout for 50..210, Finding, and empty.
const { chromium } = await import(process.env.PLAYWRIGHT ?? '/home/eve/workspaces/shared/tools/playwright/node_modules/playwright/index.mjs');
const { TITLE, READOUT } = JSON.parse((await import('fs')).readFileSync(new URL('./take-regions.json', import.meta.url), 'utf8'));
const [url, out] = process.argv.slice(2);
const clip = ([x, y, w, h]) => ({ x: x / 2, y: y / 2, width: w / 2, height: h / 2 });
const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
const c = await b.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 2, colorScheme: 'dark' });
const q = await c.newPage(); await q.goto(url); await q.waitForSelector('[data-act=start]');
await q.screenshot({ path: `${out}/bpm_empty.png`, clip: clip(READOUT) });
await q.screenshot({ path: `${out}/track_none.png`, clip: clip(TITLE) });
const set = (html) => q.evaluate((h) => { document.querySelector('.bpm').innerHTML = h; }, html);
await set('<span class="finding">Finding the tempo</span>');
await q.screenshot({ path: `${out}/bpm_finding.png`, clip: clip(READOUT) });
for (let v = 50; v <= 210; v++) { await set(`<span class="num">${v}</span>BPM`); await q.screenshot({ path: `${out}/bpm_${v}.png`, clip: clip(READOUT) }); }
for (const id of ['artemis', 'comet', 'cortina', 'extra-time', 'kickoff']) {
  const before = await q.textContent('.top-now');
  await q.click(`[data-track=${id}]`);
  await q.waitForFunction((t) => document.querySelector('.top-now').textContent !== t, before);
  await q.waitForTimeout(300);
  await q.screenshot({ path: `${out}/track_${id}.png`, clip: clip(TITLE) });
}
await b.close();
