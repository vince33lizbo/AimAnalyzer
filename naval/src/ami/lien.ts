// Jeu avec un ami : le lien entre les deux appareils. Rien de payant, aucun compte, aucun serveur à nous.
// Des relais publics (réseau Nostr, par la bibliothèque Trystero) ne servent qu'à la prise de contact, chiffrée avec le code ;
// la partie passe ensuite directement d'un appareil à l'autre. Choix de Vincent, 2026-12-25.
import type { Room } from '@trystero-p2p/nostr';
export interface Link { /** message, dans l'ordre et sans perte */ send(m: any): void; /** image de la bataille */ frame(b: ArrayBuffer): void; on: { msg: (m: any) => void; frame: (b: ArrayBuffer) => void; up: () => void; down: () => void; error: (why: 'plein' | 'relais' | 'direct') => void }; readonly up: boolean; close(): void }
export const handlers = (): Link['on'] => ({ msg: () => {}, frame: () => {}, up: () => {}, down: () => {}, error: () => {} });
/** Ni O ni 0, ni I ni 1 : on doit pouvoir dicter le code. */
const ABC = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const CODE = 6;
export const newCode = () => [...crypto.getRandomValues(new Uint8Array(CODE))].map(v => ABC[v % ABC.length]).join('');
/** Ce que l'on a tapé, ou reçu dans un lien, ramené à un code ; vide si ce n'en est pas un. */
export const cleanCode = (s: string) => { const c = [...s.toUpperCase()].filter(k => ABC.includes(k)).join(''); return c.length === CODE ? c : ''; };
/** Relais imposés, pour les essais hors ligne : `?relais=ws://…`, seulement vers cette machine. */
const local = () => { const u = new URLSearchParams(location.search).get('relais'); return u && /^wss?:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/|$)/.test(u) ? [u] : null; };
export async function open(code: string): Promise<Link> {
  const { joinRoom } = await import('@trystero-p2p/nostr'), on = handlers(), test = local(); let room: Room | null = null, peer = '', closed = false, say: ((m: any) => void) | null = null, show: ((b: ArrayBuffer) => void) | null = null;
  const enter = () => {
    const R = joinRoom({ appId: 'mer-de-fer-entre-amis-1', password: code, maxUsers: 2, ...(test ? { relayConfig: { urls: test, redundancy: 1 } } : {}) }, code); room = R; const M = R.makeAction<string>('m'), F = R.makeAction<ArrayBuffer>('f');
    say = m => { if (peer) void M.send(JSON.stringify(m), { target: peer }).catch(() => {}); }; show = b => { if (peer) void F.send(b, { target: peer }).catch(() => {}); };
    M.onMessage((d, c) => { if (c.peerId === peer) on.msg(JSON.parse(d)); }); F.onMessage((d, c) => { if (c.peerId === peer) on.frame(d instanceof ArrayBuffer ? d : (d as Uint8Array).slice().buffer as ArrayBuffer); });
    R.onPeerJoin(c => { if (peer) return; peer = c.peerId; on.up(); }); R.onPeerLeave(c => { if (c.peerId !== peer) return; peer = ''; on.down(); });
    R.onError(e => { if (e.code === 'room-full') on.error('plein'); else if (e.code === 'relay-failed') on.error('relais'); else if (e.code === 'peer-connect-failed') on.error('direct'); });
  };
  enter(); return { on, get up() { return !closed && !!peer; }, send: m => say?.(m), frame: b => show?.(b), close: () => { closed = true; peer = ''; void room?.leave(); } };
}
/** Deux bouts reliés dans la même page, avec un retard donné : pour les essais. */
export function loop(delay = 0): [Link, Link] {
  const on = [handlers(), handlers()]; let up = true; const make = (i: 0 | 1): Link => ({ on: on[i], get up() { return up; }, send: m => { const s = JSON.stringify(m); setTimeout(() => on[1 - i].msg(JSON.parse(s)), delay); }, frame: b => { const c = b.slice(0); setTimeout(() => on[1 - i].frame(c), delay); }, close: () => { up = false; on[1 - i].down(); } }); return [make(0), make(1)];
}
