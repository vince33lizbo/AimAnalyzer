// Trophées rapportés des combats spéciaux et gardés sur cet appareil. La salle des coffres les montre et les vend.
export type Trophy = 'tentacule';
const KEY = 'merdefer.pirate.tresor';
/** Trophées en réserve, par sorte. */
export function stash(): Record<Trophy, number> { let n = 0; try { n = Math.floor(Number(JSON.parse(localStorage.getItem(KEY) ?? '{}')?.tentacule)); } catch { /* rien de lisible : réserve vide */ } return { tentacule: n > 0 && Number.isFinite(n) ? n : 0 }; }
const keep = (s: Record<Trophy, number>) => { try { localStorage.setItem(KEY, JSON.stringify(s)); return true; } catch { return false; } };
/** Range `n` trophées de plus. */
export function stow(k: Trophy, n: number) { const s = stash(); s[k] += Math.max(0, Math.floor(n)); keep(s); }
/** Retire `n` trophées, à la vente. Faux, et rien ne change, s'il n'y en a pas assez. */
export function spend(k: Trophy, n = 1): boolean { const s = stash(); if (!(n > 0) || s[k] < n) return false; s[k] -= n; return keep(s); }
