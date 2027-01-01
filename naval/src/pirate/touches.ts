// Touches du mode pirate : une touche, une seule action. Le code du jeu raisonne sur les touches d'origine (`canon`),
// l'écran affiche la vraie (`label`). Une touche changée dans les réglages gagne ; l'action qui l'occupait prend une lettre libre.
import { DEFAULT_KEYS } from '../game/profile';
import { keyName } from '../ui/dom';

/** Actions du navire modifiables dans les réglages, communes avec le mode moderne. */
export const SHIP = ['plus', 'moins', 'gauche', 'droite', 'feu', 'viseur'] as const;
/** Touches propres au mode pirate, à la barre et à pied. Aucune ne reprend une touche de `SHIP`. */
export const FIXED: Record<string, string> = { KeyQ: 'regarder à bâbord ; à pied, coup de pied', KeyE: 'regarder à tribord ; à pied, action affichée', KeyC: 'vue à la barre ; à pied, pistolet', KeyT: 'ennemi suivant', KeyR: 'réparer ; à pied, autre pirate', KeyG: 'harpon', KeyX: 'couper les cordes', KeyN: 'brûlot', KeyB: 'quitter ou reprendre la barre', KeyO: 'vue du ciel', KeyF: 'plein écran', KeyH: 'aide', KeyP: 'pause', Semicolon: 'grande carte' };
const FREE = ['KeyJ', 'KeyK', 'KeyL', 'KeyU', 'KeyI', 'KeyY', 'KeyZ', 'KeyW', 'KeyS', 'KeyA', 'KeyD', 'KeyV'];
export type Keys = Record<string, string>;
/** Touche réelle -> touche d'origine, pour ces réglages. `map` : place de la touche « grande carte » sur ce clavier. */
export function table(K: Keys, map = 'KeyM'): Map<string, string> {
  const T = new Map<string, string>(); for (const a of SHIP) T.set(K[a], DEFAULT_KEYS[a]); const lost: string[] = [];
  for (const f of Object.keys(FIXED)) { const real = f === 'Semicolon' ? map : f; if (T.has(real)) lost.push(f); else T.set(real, f); }
  for (const f of lost) { const c = FREE.find(c => c !== map && !T.has(c)); if (c) T.set(c, f); } return T;
}
let keys: () => Keys = () => DEFAULT_KEYS, memo = { id: '', T: new Map<string, string>() };
export const bind = (f: () => Keys) => { keys = f; };
const now = () => { const K = keys(), map = keyName('Semicolon') === 'M' ? 'Semicolon' : 'KeyM', id = SHIP.map(a => K[a]).join() + map; if (memo.id !== id) memo = { id, T: table(K, map) }; return memo.T; };
/** Touche d'origine de l'action que porte cette touche ; vide pour une lettre qui ne sert à rien ici. Chiffres, flèches, Maj, Échap et Tab ne changent jamais. */
export const canon = (c: string) => now().get(c) ?? (/^Key|^Semicolon$|^Space$/.test(c) ? '' : c);
/** Nom, sur ce clavier, de la touche qui porte cette action. */
export const label = (f: string) => { for (const [real, o] of now()) if (o === f) return keyName(real); return ''; };
