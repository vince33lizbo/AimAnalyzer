// Enregistrements CC0 (public/sons, voir LICENCE.txt), chargés en arrière-plan. S'il en manque un, la synthèse suffit.
export const NAMES = ['vague1', 'vague2', 'vague3', 'vague4', 'sillage', 'pluie', 'vent', 'rotor', 'jet', 'salle', 'moteur', 'tonnerre', 'mouette1', 'mouette2', 'mouette3', 'gerbe1', 'gerbe2', 'bulles', 'coup1', 'coup2', 'boum1', 'boum2', 'boum3', 'metal1', 'metal2', 'douilles'] as const;
export type Snd = (typeof NAMES)[number];
const LOOPED = new Set<Snd>(['sillage', 'pluie', 'vent', 'rotor', 'jet', 'salle', 'moteur']);
/** Boucle sans couture : bords d'encodage retirés, fin fondue dans le début à puissance constante. */
export function seamless(src: Float32Array, rate: number, fade = 0.7): Float32Array<ArrayBuffer> {
  const cut = Math.round(rate * 0.06), F = Math.min(Math.round(rate * fade), Math.floor((src.length - 2 * cut) / 3)), n = src.length - 2 * cut - F, o = new Float32Array(n);
  for (let i = 0; i < n; i++) { const k = i / F; o[i] = i < F ? src[cut + i] * Math.sin((k * Math.PI) / 2) + src[cut + n + i] * Math.cos((k * Math.PI) / 2) : src[cut + i]; } return o;
}
export class Samples {
  private b = new Map<Snd, AudioBuffer>(); ready = 0; failed = 0;
  async load(c: AudioContext, base = './sons/') {
    await Promise.all(NAMES.map(async n => { try { const r = await fetch(`${base}${n}.mp3`); if (!r.ok) throw new Error(String(r.status)); let a = await c.decodeAudioData(await r.arrayBuffer()); if (LOOPED.has(n)) { const d = seamless(a.getChannelData(0), a.sampleRate), l = c.createBuffer(1, d.length, a.sampleRate); l.copyToChannel(d, 0); a = l; } this.b.set(n, a); this.ready++; } catch { this.failed++; } }));
  }
  get(n: Snd): AudioBuffer | undefined { return this.b.get(n); }
}
