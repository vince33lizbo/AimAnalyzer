// Écran de jeu : toujours en paysage. Sur un téléphone tenu en portrait, tout le jeu est tourné d'un quart de tour ;
// les coordonnées de pointeur sont ramenées dans le repère du jeu par `pt`.
export type Orient = 'paysage' | 'paysage2' | 'libre';
export const app = (typeof document === 'undefined' ? null : document.getElementById('app')) as HTMLElement;
/** W, H : taille du jeu en pixels CSS, dans son propre repère. rot : 0, 1 (quart de tour horaire) ou -1. */
export const view = { W: 1280, H: 720, rot: 0 as 0 | 1 | -1, touch: false };
const coarse = () => matchMedia('(pointer:coarse)').matches && !matchMedia('(any-pointer:fine)').matches;
export function layout(mode: Orient = 'paysage') {
  const w = Math.max(1, innerWidth), h = Math.max(1, innerHeight), s = app.style; view.touch = matchMedia('(pointer:coarse)').matches; view.rot = mode !== 'libre' && coarse() && h > w * 1.08 ? (mode === 'paysage2' ? -1 : 1) : 0; view.W = view.rot ? h : w; view.H = view.rot ? w : h;
  s.width = view.W + 'px'; s.height = view.H + 'px'; s.transform = view.rot === 1 ? `translateX(${w}px) rotate(90deg)` : view.rot === -1 ? `translateY(${h}px) rotate(-90deg)` : ''; app.dataset.rot = String(view.rot);
}
export const pt = (e: { clientX: number; clientY: number }) => (view.rot === 1 ? { x: e.clientY, y: innerWidth - e.clientX } : view.rot === -1 ? { x: innerHeight - e.clientY, y: e.clientX } : { x: e.clientX, y: e.clientY });
/** Plein écran, et verrouillage en paysage quand le navigateur le permet. */
export async function fullscreen() { const d = document as any, e = document.documentElement as any; try { if (d.fullscreenElement || d.webkitFullscreenElement) { await (d.exitFullscreen ?? d.webkitExitFullscreen).call(d); return true; } const f = e.requestFullscreen ?? e.webkitRequestFullscreen; if (!f) return false; await f.call(e, { navigationUI: 'hide' }); await (screen.orientation as any)?.lock?.('landscape').catch(() => {}); return true; } catch { return false; } }
/** Densité des calques 2D (texte, carte) : celle de l'écran, plafonnée pour la mémoire. */
export const inkDpr = () => Math.min(3, devicePixelRatio || 1, Math.sqrt(4.2e6 / (view.W * view.H)));
