// Fabrique l'appli installable (iPhone, Windows) à partir de dist/ : node tools/appli.mjs → dist-appli/
// Le jeu lui-même n'est pas modifié ; seules s'ajoutent l'icône, le manifeste, le hors-ligne et les mises à jour.
import { createHash } from 'crypto'; import { cpSync, existsSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'fs'; import { fileURLToPath } from 'url';
const at = p => fileURLToPath(new URL('../' + p, import.meta.url)), out = at('dist-appli');
if (!existsSync(at('dist/index.html'))) throw new Error('dist/ manque : lancer npm run appli');
rmSync(out, { recursive: true, force: true }); cpSync(at('dist'), out, { recursive: true });
for (const f of ['manifest.webmanifest', 'appli.js', 'appli.css', 'icone-180.png', 'icone-192.png', 'icone-512.png', 'icone-masque-512.png']) cpSync(at('appli/' + f), `${out}/${f}`);
const head = `<link rel="manifest" href="manifest.webmanifest"><link rel="icon" type="image/png" href="icone-192.png"><link rel="apple-touch-icon" href="icone-180.png"><link rel="stylesheet" href="appli.css"><meta name="mobile-web-app-capable" content="yes"><meta name="apple-mobile-web-app-capable" content="yes"><meta name="apple-mobile-web-app-status-bar-style" content="black-translucent"><meta name="apple-mobile-web-app-title" content="Mer de fer"><meta name="robots" content="noindex">`;
const put = (s, mark, add) => { if (s.split(mark).length !== 2) throw new Error('Repère introuvable dans index.html : ' + mark); return s.replace(mark, () => add + mark); };
let html = readFileSync(`${out}/index.html`, 'utf8'); html = put(put(html, '</head>', head), '</body>', '<script src="appli.js" defer></script>'); writeFileSync(`${out}/index.html`, html);
const files = {}; for (const e of readdirSync(out, { recursive: true, withFileTypes: true })) if (e.isFile()) { const p = `${e.parentPath}/${e.name}`; files[p.slice(out.length + 1).replaceAll('\\', '/')] = createHash('sha256').update(readFileSync(p)).digest('hex'); }
const list = Object.fromEntries(Object.entries(files).sort(([a], [b]) => (a < b ? -1 : 1))), sw = readFileSync(at('appli/sw.js'), 'utf8');
const version = createHash('sha256').update(sw + JSON.stringify(list)).digest('hex').slice(0, 12);
writeFileSync(`${out}/sw.js`, sw.replace('__VERSION__', () => version).replace('__FILES__', () => JSON.stringify(list))); writeFileSync(`${out}/.nojekyll`, '');
console.log(`Appli ${version} : ${Object.keys(list).length} fichiers dans dist-appli/`);
