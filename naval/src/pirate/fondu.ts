// Passage d'une scène à l'autre sans écran de chargement : la dernière image reste affichée pendant la mise en place, puis se fond dans la nouvelle.
import { h, txt } from '../ui/dom';
import { app } from '../ui/view';
const still = h('canvas') as HTMLCanvasElement, word = h('p'), el = h('div#fondu', { hidden: true }, still, word); let run = 0;
still.style.cssText = 'position:absolute;inset:0;width:100%;height:100%'; word.style.cssText = 'position:absolute;left:0;right:0;bottom:9%;margin:0;text-align:center;font-size:18px;color:#f3e3bf;text-shadow:0 2px 8px #000'; el.style.cssText = 'position:absolute;inset:0;z-index:8;transition:opacity .9s';
/** `draw` dessine une dernière image, juste avant qu'on la copie ; `work` met la suite en place. */
export async function glide(canvas: HTMLCanvasElement, draw: () => void, say: string, work: () => Promise<void>) {
  const me = ++run; if (!el.isConnected) app.append(el); draw(); still.width = canvas.width; still.height = canvas.height; still.getContext('2d')!.drawImage(canvas, 0, 0); txt(word, say); el.style.transition = 'none'; el.style.opacity = '1'; el.style.pointerEvents = 'auto'; el.hidden = false; await new Promise(r => setTimeout(r, 40));
  try { await work(); } finally { /* deux images de la nouvelle scène, puis le fondu */ setTimeout(() => { if (me !== run) return; el.style.transition = 'opacity .9s'; el.style.opacity = '0'; el.style.pointerEvents = 'none'; setTimeout(() => { if (me === run) { el.hidden = true; still.width = still.height = 1; } }, 950); }, 90); }
}
