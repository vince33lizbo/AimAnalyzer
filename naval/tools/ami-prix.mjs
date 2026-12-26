// Vérifie les prix des navires du jeu à deux : à budget égal, deux flottes doivent se valoir.
//   node tools/ami-prix.mjs paires=goelette:qar,sloop:ranger pts=60 seed=1,2
//   node tools/ami-prix.mjs paires=2qar+4sloop:3swallow aim=trésor ca=ile cb=attaque
import { fork } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { availableParallelism, tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
if (process.env.AMI_WORKER) { const { play } = await import(process.env.AMI_WORKER); process.on('message', c => process.send(play(c))); }
else {
  const o = Object.fromEntries(process.argv.slice(2).map(a => a.split('='))), seeds = (o.seed ?? '1,2').split(',').map(Number), here = fileURLToPath(new URL('.', import.meta.url)), dir = mkdtempSync(join(tmpdir(), 'ami-'));
  /* chaque paire se joue des deux côtés */ const cases = (o.paires ?? 'goelette:qar').split(',').flatMap(p => seeds.flatMap(seed => { const [a, b] = p.split(':'), k = { seed, pts: +(o.pts ?? 60), aim: o.aim ?? 'bataille' }, ca = o.ca ?? 'attaque', cb = o.cb ?? 'attaque'; return o.aim === 'assaut' || seed % 2 ? [{ a, b, ca, cb, ...k }] : [{ a: b, b: a, ca: cb, cb: ca, ...k }]; }));
  const { build } = await import('vite'); await build({ configFile: false, root: join(here, '..'), logLevel: 'error', ssr: { noExternal: true }, build: { ssr: join(here, 'ami-prix.ts'), outDir: dir, emptyOutDir: true, minify: false, copyPublicDir: false, rollupOptions: { output: { entryFileNames: 'prix.mjs' } } } });
  const T = {}; let left = cases.length; await new Promise(done => { for (let i = 0; i < Math.min(availableParallelism(), cases.length); i++) { const w = fork(fileURLToPath(import.meta.url), { env: { ...process.env, AMI_WORKER: join(dir, 'prix.mjs') } }), next = () => { const c = cases.shift(); if (c) w.send(c); else w.kill(); }; w.on('message', r => { const W = r.win ? r.b : r.a; for (const n of [r.a, r.b]) (T[n] ??= [0, 0])[1]++; T[W][0]++; console.log(`${r.a} (${r.ca}) contre ${r.b} (${r.cb}) : ${W}, ${r.why}, ${r.t} s, reste ${r.left.join(' / ')} %`, r.ile ? JSON.stringify(r.ile) : ''); if (--left) next(); else { w.kill(); done(); } }); next(); } });
  console.log(Object.entries(T).map(([k, v]) => `${k} ${v[0]}/${v[1]}`).join('   '));
}
