// Proof shots against a served build: node scripts/shots.mjs <url> <outdir> [names...]
// Every route state Eve walks: fresh, playing per mode, phone tabs, mic, file drop. Dark and light.
const { chromium } = await import(process.env.PLAYWRIGHT ?? '/home/eve/workspaces/shared/tools/playwright/node_modules/playwright/index.mjs');
const [url, out] = process.argv.slice(2);
const only = new Set(process.argv.slice(4));
const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] });
const errs = [];
// Known tempo of each built-in track: a shot that shows a number more than 2 BPM off is refused, so no proof set carries a wrong tempo.
const TEMPO = { artemis: 124, comet: 84, cortina: 100, 'extra-time': 172, kickoff: 132 };
const shot = async (p, name) => {
  await p.waitForTimeout(150);
  const id = await p.getAttribute('[data-track][aria-pressed=true]', 'data-track', { timeout: 500 }).catch(() => null);
  const shown = parseInt((await p.textContent('.bpm .num', { timeout: 500 }).catch(() => '')) || '', 10);
  if (id && TEMPO[id] && shown && Math.abs(shown - TEMPO[id]) > 2) throw new Error(`REFUSED ${name}: shows ${shown} BPM, ${id} is ${TEMPO[id]}`);
  await p.screenshot({ path: `${out}/${name}.png` });
  console.log('shot', name, id ? `${id} ${shown || 'finding'}` : '');
};
const scenes = {
  fresh: async (p, tag) => { await shot(p, `fresh-${tag}`); },
  bars: async (p, tag) => { await p.getByRole('button', { name: /Artemis Two Step/ }).first().click(); await p.waitForTimeout(13000); await shot(p, `bars-${tag}`); },
  radial: async (p, tag) => { await p.getByRole('button', { name: /Cortina Night Slalom/ }).click(); await p.keyboard.press('4'); await p.getByRole('button', { name: 'Synthwave', exact: true }).click(); await p.waitForTimeout(13000); await shot(p, `radial-${tag}`); },
  spectrogram: async (p, tag) => { await p.getByRole('button', { name: /Mexico City Kickoff/ }).click(); await p.keyboard.press('3'); await p.getByRole('button', { name: 'Fire', exact: true }).click(); await p.waitForTimeout(13000); await shot(p, `spectrogram-${tag}`); },
  constellation: async (p, tag) => { await p.getByRole('button', { name: /Extra Time in Toronto/ }).click(); await p.keyboard.press('6'); await p.getByRole('button', { name: 'Ocean', exact: true }).click(); await p.getByRole('radio', { name: '9:16' }).click(); await p.waitForTimeout(13000); await shot(p, `constellation-${tag}`); },
};
const phoneScenes = {
  fresh: scenes.fresh,
  playing: async (p, tag) => { await p.getByRole('button', { name: /Comet Tail, Slowly/ }).click(); await p.waitForTimeout(13000); await shot(p, `tracks-${tag}`); },
  look: async (p, tag) => { await p.getByRole('button', { name: 'Play Artemis Two Step' }).click(); await p.getByRole('tab', { name: 'Look' }).click(); await p.getByRole('button', { name: /^Lissajous/ }).click(); await p.getByRole('button', { name: 'Neon', exact: true }).click(); await p.waitForTimeout(13000); await shot(p, `look-${tag}`); },
  tune: async (p, tag) => { await p.getByRole('button', { name: /Cortina Night Slalom/ }).click(); await p.getByRole('tab', { name: 'Tune' }).click(); await p.waitForTimeout(13000); await shot(p, `tune-${tag}`); },
  export: async (p, tag) => { await p.getByRole('button', { name: /Extra Time in Toronto/ }).click(); await p.getByRole('tab', { name: 'Export' }).click(); await p.getByRole('radio', { name: '4:5' }).click(); await p.waitForTimeout(13000); await shot(p, `export-${tag}`); },
  mic: async (p, tag) => { await p.getByRole('button', { name: 'Microphone' }).click(); await p.waitForTimeout(13000); await shot(p, `mic-${tag}`); },
};
for (const [w, h, set] of [[1440, 900, scenes], [1920, 1080, scenes], [390, 844, phoneScenes]]) {
  for (const scheme of ['dark', 'light']) {
    for (const [k, fn] of Object.entries(set)) {
      if (only.size && !only.has(k)) continue;
      const ctx = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, colorScheme: scheme, isMobile: w < 500, hasTouch: w < 500 });
      const p = await ctx.newPage();
      p.on('pageerror', (e) => errs.push(`${k} ${w} ${e}`));
      p.on('console', (m) => m.type() === 'error' && errs.push(`${k} ${w} ${m.text()}`));
      await p.goto(url);
      await p.waitForTimeout(500);
      await fn(p, `${w}-${scheme}`);
      await ctx.close();
    }
  }
}
await b.close();
console.log(errs.length ? 'ERRORS\n' + errs.join('\n') : 'no console errors');
