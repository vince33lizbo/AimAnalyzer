// Version « appli » du jeu : installation, plein écran, hors ligne, mises à jour. Absent de la page Claude.
(() => {
  const nav = navigator, phone = /iPhone|iPod/.test(nav.userAgent), fine = matchMedia('(pointer:fine)').matches;
  const installed = nav.standalone === true || ['fullscreen', 'standalone', 'minimal-ui'].some(m => matchMedia(`(display-mode:${m})`).matches);
  const app = document.getElementById('app'), el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };

  // iOS annonce parfois une mauvaise taille juste après l'ouverture ou une rotation : le jeu se remet en place.
  if (installed) { const again = () => dispatchEvent(new Event('resize')); for (const t of [150, 600, 1500]) setTimeout(again, t); addEventListener('pageshow', () => setTimeout(again, 200)); addEventListener('orientationchange', () => setTimeout(again, 700)); }

  // Sur ordinateur, la fenêtre de l'appli passe en plein écran au premier clic (le navigateur exige un geste).
  if (installed && fine && !phone) addEventListener('pointerup', () => { if (!document.fullscreenElement) document.documentElement.requestFullscreen?.({ navigationUI: 'hide' }).catch(() => {}); }, { once: true, capture: true });

  // iPhone, dans Safari : comment installer.
  if (phone && !installed) {
    const box = el('div', 'appli-aide'), card = el('div'), list = el('ol');
    for (const t of ['Touche le bouton Partager de Safari (le carré avec une flèche vers le haut). S’il n’est pas visible, touche d’abord « … ».', 'Choisis « Sur l’écran d’accueil ».', 'Laisse « Ouvrir comme app web » activé, puis touche « Ajouter ».', 'Ouvre le jeu avec sa nouvelle icône.']) list.append(el('li', '', t));
    const go = el('button', '', 'Jouer ici sans installer'); go.onclick = () => box.remove();
    card.append(el('h2', '', 'Jouer en plein écran'), list, go); box.append(card); document.body.append(box);
  }

  // Hors ligne et mises à jour.
  if (!('serviceWorker' in nav)) return;
  nav.storage?.persist?.().catch(() => {});
  let touched = false, asked = false, had = !!nav.serviceWorker.controller, pill = null;
  for (const t of ['pointerdown', 'keydown']) addEventListener(t, () => { touched = true; }, { capture: true });
  /** Vrai seulement au menu principal, sans partie en cours : on peut recharger sans rien perdre. */
  const idle = () => { const g = window.game, p = window.pirate; return !!window.ui?.menus.visible && !g?.session && !p?.active && !p?.loading; };
  const apply = w => { asked = true; w.postMessage('installer'); };
  nav.serviceWorker.addEventListener('controllerchange', () => { if (had && asked) location.reload(); had = true; });
  const offer = w => {
    if (!touched) { apply(w); return; } // l'appli vient de s'ouvrir : la nouvelle version s'installe toute seule
    if (pill) pill.remove(); pill = el('button', 'appli-maj', 'Nouvelle version prête : installer'); pill.onclick = () => { if (idle()) apply(w); }; app.append(pill);
  };
  setInterval(() => { if (pill) pill.hidden = !idle(); }, 500);
  nav.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(reg => {
    const ready = () => { if (reg.waiting && nav.serviceWorker.controller) offer(reg.waiting); };
    const follow = () => reg.installing?.addEventListener('statechange', ready);
    ready(); follow(); reg.addEventListener('updatefound', follow);
    const check = () => { if (!document.hidden && nav.onLine) reg.update().catch(() => {}); };
    document.addEventListener('visibilitychange', check); setInterval(check, 30 * 60e3); check(); // register() seul ne vérifie rien quand sw.js est déjà installé
  }).catch(e => console.warn('Hors ligne indisponible', e));
})();
