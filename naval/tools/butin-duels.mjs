// Effet réel des améliorations, en duels à armes égales : node tools/butin-duels.mjs [navire] [duels par réglage] [réglages, ex. 0-0-0,5-5-5]
// Réglages essayés : canons-coque-équipage. 50 % = aucun effet.
import { fork } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { availableParallelism, tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
if (process.env.DUEL_WORKER) { const { duels } = await import(process.env.DUEL_WORKER); process.on('message', c => process.send(duels(c))); } else {
  const ship = process.argv[2] ?? 'qar', n = +(process.argv[3] ?? 48), SET = process.argv[4]?.split(',') ?? ['0-0-0', '1-1-1', '3-3-3', '5-5-5', '5-0-0', '0-5-0', '0-0-5'], { build } = await import('vite'), dir = mkdtempSync(join(tmpdir(), 'duels-')), here = fileURLToPath(new URL('.', import.meta.url));
  await build({ configFile: false, root: join(here, '..'), logLevel: 'error', ssr: { noExternal: true }, build: { ssr: join(here, 'butin.ts'), outDir: dir, emptyOutDir: true, minify: false, copyPublicDir: false, rollupOptions: { output: { entryFileNames: 'butin.mjs' } } } });
  const jobs = SET.flatMap(k => { const [canons, coque, equipage] = k.split('-').map(Number); return Array.from({ length: Math.ceil(n / 8) }, (_, i) => ({ k, ship, canons, coque, equipage, n: 8, from: 1 + i * 8 })); }), sum = {};
  await Promise.all(Array.from({ length: availableParallelism() }, () => new Promise(res => { const p = fork(fileURLToPath(import.meta.url), { env: { ...process.env, DUEL_WORKER: join(dir, 'butin.mjs') } }), next = () => { const j = jobs.shift(); if (j) p.send(j); else { p.kill(); res(); } }; p.on('message', r => { const s = (sum[r.k] ??= { n: 0, win: 0, t: 0 }); s.n += r.n; s.win += r.win; s.t += r.t; next(); }); next(); })));
  for (const k of SET) { const s = sum[k]; console.log(`${ship} ${k} : ${Math.round((100 * s.win) / s.n)} % de victoires sur ${s.n}, ${Math.round(s.t / s.n)} s`); }
}
