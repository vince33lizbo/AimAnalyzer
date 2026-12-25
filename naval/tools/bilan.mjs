// Lance le banc d'équilibrage. Exemples :
//   node tools/bilan.mjs guerre force=flotte map=ocean,archipel diff=0,1,2,3 seed=1-4
//   node tools/bilan.mjs campagne mission=m5,m8 diff=1 seed=1-6
// Options : ship=…, inert=1, max=secondes simulées, hz=pas par seconde (30 = comme en jeu), out=fichier.json, jobs=nombre de processus.
import { fork } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { availableParallelism, tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

if (process.env.BILAN_WORKER) {
  const { play } = await import(process.env.BILAN_WORKER);
  process.on('message', c => { let r; try { r = play(c); } catch (e) { r = { ...c, error: String(e?.stack ?? e) }; } process.send(r); });
} else {
  const [mode = 'guerre', ...rest] = process.argv.slice(2), opt = Object.fromEntries(rest.map(a => a.split('=')));
  const list = v => v.split(',').flatMap(x => { const m = /^(\d+)-(\d+)$/.exec(x); return m ? Array.from({ length: m[2] - m[1] + 1 }, (_, i) => String(+m[1] + i)) : [x]; });
  const { jobs = availableParallelism(), out, ...axes } = opt; axes.diff ??= '1'; axes.seed ??= '1'; if (mode === 'guerre') { axes.force ??= 'flotte'; axes.map ??= 'ocean'; } else if (mode === 'campagne') axes.mission ??= 'm1,m2,m3,m5,m6,m7,m8';
  let cases = [{ mode }]; for (const [k, v] of Object.entries(axes)) cases = cases.flatMap(c => list(v).map(x => ({ ...c, [k]: k === 'inert' ? x === '1' : ['diff', 'seed', 'max', 'hz'].includes(k) ? +x : x })));
  const { build } = await import('vite'), dir = mkdtempSync(join(tmpdir(), 'bilan-')), here = fileURLToPath(new URL('.', import.meta.url));
  await build({ configFile: false, root: join(here, '..'), logLevel: 'error', ssr: { noExternal: true }, build: { ssr: join(here, 'bilan.ts'), outDir: dir, emptyOutDir: true, minify: false, copyPublicDir: false, rollupOptions: { output: { entryFileNames: 'bilan.mjs' } } } });
  const queue = [...cases], done = []; const line = r => r.error ? `ERREUR ${r.error}` : [r.mission ?? `${r.force ?? ''}/${r.map ?? ''}`, r.ship ?? '', `diff${r.diff}`, `tirage${r.seed}`, r.win === null ? 'INACHEVÉ' : r.win ? 'victoire' : 'défaite', `${(r.t / 60).toFixed(1)}min`, `1ercoup ${r.firstHit}s`, `creux ${r.lull}s`, `à vue ${r.near}s`, `écart ${(r.gap / 1000).toFixed(1)}km`, `pertes ${r.lost.join('/')}`, r.curve.at(-1) ? `valeur ${r.curve.at(-1).join('/')}` : '', `calcul ${r.sec}s`].join(' | ');
  // Un processus neuf par partie : les numéros d'identité repartent de 1, donc un même tirage rejoue la même partie.
  const one = c => new Promise(res => { const p = fork(fileURLToPath(import.meta.url), { env: { ...process.env, BILAN_WORKER: join(dir, 'bilan.mjs') } }); p.on('message', r => { done.push(r); console.log(line(r)); p.kill(); }); p.on('exit', res); p.send(c); });
  await Promise.all(Array.from({ length: Math.min(+jobs, cases.length) }, async () => { while (queue.length) await one(queue.shift()); }));
  const ok = done.filter(r => !r.error), avg = f => ok.reduce((a, r) => a + f(r), 0) / Math.max(1, ok.length);
  console.log(`\n${ok.length} parties : ${ok.filter(r => r.win).length} victoires, ${ok.filter(r => r.win === false).length} défaites, ${ok.filter(r => r.win === null).length} inachevées ; durée moyenne ${(avg(r => r.t) / 60).toFixed(1)} min, plus long creux moyen ${avg(r => r.lull).toFixed(0)} s, pertes ${avg(r => r.lost[0]).toFixed(1)} / ${avg(r => r.lost[1]).toFixed(1)}`);
  if (out) writeFileSync(out, JSON.stringify(done, null, 1));
}
