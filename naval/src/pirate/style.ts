// Style peint du mode pirate : une seule bascule, lue par les shaders de la mer, du ciel, des îles, du bois et de l'étalonnage.
// Le mode moderne garde uStyle = 0 et son image d'origine. À activer avant de monter la scène, à couper en la quittant.
import { U } from '../render/glsl';
const SEA = [0.004, 0.06, 0.078] as const; let old: [number, number, number] | null = null;
/** `uWater` sert aussi au voile sous-marin et aux reflets du dessous : il passe au turquoise avec le reste. */
export function paint(on: boolean) {
  const w = U.uWater.value; if (on && !old) { old = [w.r, w.g, w.b]; w.setRGB(...SEA); } else if (!on && old) { w.setRGB(...old); old = null; }
  U.uStyle.value = on ? 1 : 0;
}
