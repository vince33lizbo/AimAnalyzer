// Captures : node tools/shot.mjs sortie.png "page?params" [largeur hauteur]  (serveur vite sur 5173)
import { createRequire } from 'module';
const { chromium } = createRequire(import.meta.url)('playwright');
const [, , ...a] = process.argv; const W = +(process.env.W || 960), H = +(process.env.H || 540);
const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
for (let i = 0; i + 1 < a.length; i += 2) {
  const pg = await b.newPage({ viewport: { width: W, height: H } }); const t = Date.now();
  pg.on('console', m => { const s = m.text(); if (!/GPU stall|swiftshader|\[vite\]|INVALID_OPERATION/i.test(s)) console.log(' ', s.slice(0, 1500)); }); let bad; const fail = new Promise(r => (bad = r)); pg.on('pageerror', e => { bad(); console.log('ERR', e.message, e.stack?.split('\n')[1]); });
  await pg.goto((process.env.BASE || 'http://localhost:5173/') + a[i + 1]); try { await Promise.race([fail, pg.waitForFunction(() => document.title === 'ready', null, { timeout: +(process.env.T || 240000) })]); } catch { console.log('timeout'); }
  await pg.screenshot({ path: a[i], timeout: 120000 }); console.log(a[i], ((Date.now() - t) / 1000).toFixed(1) + 's', JSON.stringify(await pg.evaluate(() => window.info ?? null))); await pg.close();
}
await b.close();
