// Banc du butin : grande guerre totale pirate sans écran, le navire du joueur étant tenu par l'ordinateur.
//   node tools/butin.mjs seed=1-6 niveau=0,5 diff=1 ship=qar        (geants=1 ship=cabo : flottes de géants ; niveau : des trois améliorations)
import { fork } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { availableParallelism, tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
if (process.env.BUTIN_WORKER) { const { play } = await import(process.env.BUTIN_WORKER); process.on('message', c => process.send(play(c))); } else {
  const opt = { seed: '1-4', niveau: '0,5', diff: '1', ship: 'qar', geants: '0', ...Object.fromEntries(process.argv.slice(2).map(a => a.split('='))) }, { jobs = availableParallelism(), ...axes } = opt;
  const list = v => v.split(',').flatMap(x => { const m = /^(\d+)-(\d+)$/.exec(x); return m ? Array.from({ length: m[2] - m[1] + 1 }, (_, i) => String(+m[1] + i)) : [x]; });
  let cases = [{}]; for (const [k, v] of Object.entries(axes)) cases = cases.flatMap(c => list(v).map(x => ({ ...c, [k]: k === 'ship' ? x : +x })));
  const { build } = await import('vite'), dir = mkdtempSync(join(tmpdir(), 'butin-')), here = fileURLToPath(new URL('.', import.meta.url));
  await build({ configFile: false, root: join(here, '..'), logLevel: 'error', ssr: { noExternal: true }, build: { ssr: join(here, 'butin.ts'), outDir: dir, emptyOutDir: true, minify: false, copyPublicDir: false, rollupOptions: { output: { entryFileNames: 'butin.mjs' } } } });
  const queue = [...cases], done = []; const one = c => new Promise(res => { const p = fork(fileURLToPath(import.meta.url), { env: { ...process.env, BUTIN_WORKER: join(dir, 'butin.mjs') } }); p.on('message', r => { done.push(r); console.log(JSON.stringify(r)); p.kill(); }); p.on('exit', res); p.send(c); });
  await Promise.all(Array.from({ length: +jobs }, async () => { while (queue.length) await one(queue.shift()); }));
  for (const [k, L] of Object.entries(Object.groupBy(done, r => `${r.ship}, difficulté ${r.diff}, niveau ${r.niveau}${r.geants ? ', géants' : ''}`)).sort()) { const m = f => (L.reduce((a, r) => a + f(r), 0) / L.length).toFixed(1); console.log(`${k} : ${L.length} parties, ${L.filter(r => r.win).length} gagnées, ${m(r => r.min)} min, premier bateau tenu ${m(r => r.tenu)} min, prises ${m(r => r.prises)}, or ${m(r => r.or)} (prises ${m(r => r.won.prises)}, aides ${m(r => r.won.aides)}, flotte ${m(r => r.won.flotte)})`); }
}
