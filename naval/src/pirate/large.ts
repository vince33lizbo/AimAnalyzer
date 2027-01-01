// Aventure, ordinateur : la vie de la mer entre les missions. Marchands, patrouilles du roi, pêcheurs, pirates de passage, épaves à fouiller. Règles seulement.
// Rien ici n'est obligatoire : on prend, on évite, ou on passe son chemin.
import { HULLS } from './chantier';
import { LIEUX, type LieuId } from './monde';
import type { PShip } from './sim';
import type { Sortie } from './sortie';
/** Réglages : navires de passage au plus, secondes entre deux rencontres, distances d'apparition et d'oubli (m). */
export const LARGE = { most: 5, every: [16, 34], from: 620, to: 950, forget: 1500, /** une patrouille voit de loin, puis abandonne */ see: 400, lose: 620, tired: 14, /** le roi n'approche pas de notre port */ port: 620, /** autour de Fort-Royal, la mer est à lui */ royal: 800 };
/** Navires du roi envoyés en patrouille, selon la coque du joueur. */
const PATROL = [['chaloupe'], ['chaloupe', 'lougre'], ['lougre', 'henry'], ['henry', 'nymph'], ['nymph', 'rose'], ['rose', 'lyme'], ['lyme', 'pearl'], ['pearl', 'lyme'], ['pearl', 'lyme']];
type Kind = 'marchand' | 'patrouille' | 'pecheur' | 'ami' | 'epave';
interface Passer { s: PShip; kind: Kind; to: { x: number; z: number }; hunt: boolean; lost: number; said: boolean; prey?: PShip }
const NEWS = ['Le roi paie ses soldats avec l’or des marchands. Coulez l’un, l’autre a faim.', 'Il y a toujours une épave du côté de la Roche aux Mouettes.', 'N’approchez pas de Fort-Royal, les patrouilles tournent jour et nuit.', 'Beau temps pour la pêche. Pas pour la vôtre, remarquez.', 'Les gros vaisseaux ne passent pas au Banc des Noyés. Vous, peut-être.'];
export class Large {
  readonly ships: Passer[] = []; private t = 5; private seen = new Set<LieuId>(); private spent = new Set<LieuId>(); readonly tier: number; private last: Kind | '' = '';
  constructor(private S: Sortie) { this.tier = Math.max(0, HULLS.findIndex(h => h.id === S.me.spec.id)); const h = S.home; for (const k of Object.keys(LIEUX) as LieuId[]) if (k === 'port' || h && S.dist(S.at(LIEUX[k].x, LIEUX[k].z)) < 450) this.seen.add(k); }
  /** Une autre fois peut-être : tout ce qui passait rentre dans la brume quand la mission commence. */
  clear() { const w = this.S.w; for (const q of this.ships) if (q.s.alive && this.S.dist(q.s) > 520) w.ships.splice(w.ships.indexOf(q.s), 1); this.ships.length = 0; }
  step(dt: number) {
    const S = this.S, w = S.w, me = S.me; w.hub.x = me.pos.x; w.hub.z = me.pos.z; this.places(); if (!me.alive) return;
    for (let i = this.ships.length - 1; i >= 0; i--) { const q = this.ships[i], d = S.dist(q.s); if (!q.s.alive || q.s.side !== (q.kind === 'marchand' || q.kind === 'patrouille' ? 1 : 0)) { this.ships.splice(i, 1); continue; } if (d > LARGE.forget || (S.dist(q.to, q.s) < 130 && d > 500 && !q.hunt)) { this.ships.splice(i, 1); const k = w.ships.indexOf(q.s); if (k >= 0) { w.cut(q.s); w.ships.splice(k, 1); } continue; } this.mind(q, d, dt); }
    if ((this.t -= dt) > 0 || this.ships.length >= LARGE.most) return; this.t = S.r.range(LARGE.every[0], LARGE.every[1]); this.meet();
  }
  /** Conduite d'un navire de passage. */
  private mind(q: Passer, d: number, dt: number) {
    const S = this.S, s = q.s, a = s.ai, home = S.home!; if (!a) return;
    if (!q.said && d < 330) { q.said = true; if (q.kind === 'pecheur' && d < 330) S.say(['pecheur', S.r.pick(NEWS)]); else if (q.kind === 'marchand' && S.once('marchand croisé')) S.say(['nine', 'Un marchand du roi. On le dépouille si vous voulez. Personne ne nous attend.']); }
    if (q.kind === 'ami') { /* il s'en prend au premier navire du roi venu */ if (q.prey && !q.prey.alive) { q.prey = undefined; a.order.to = q.to; if (d < 500) S.tell(`${s.name} vous salue et reprend sa route`, 0); } return; }
    if (q.kind !== 'patrouille' || q.prey) return; const safe = S.dist(home) < LARGE.port * 0.7, can = !safe && S.threat(S.me.pos, LARGE.see) === s;
    if (!q.hunt) { if (can || s.lastHit > 0 && S.w.time - s.lastHit < 3) { q.hunt = true; q.lost = 0; S.wake(s); S.tell(`${s.name} vous a vu et vous prend en chasse`, 2); if (S.once('chasse')) S.say(['nine', 'On peut se battre, se cacher derrière une île, ou filer vers le port : ils n’iront pas jusque-là.']); } return; }
    if (safe || d > LARGE.lose || S.threat(S.me.pos, LARGE.lose) === null) { if ((q.lost += dt) > (safe ? 4 : LARGE.tired)) { q.hunt = false; a.order.to = q.to; a.order.pace = 0.5; S.tell(`${s.name} abandonne la poursuite`, 1); } } else q.lost = 0;
  }
  /** Une nouvelle rencontre, un peu devant nous. */
  private meet() {
    const S = this.S, r = S.r, me = S.me, home = S.home!, R = S.at(LIEUX.royal.x, LIEUX.royal.z), hot = S.dist(R) < LARGE.royal; let k: Kind = hot ? (r.chance(0.7) ? 'patrouille' : 'marchand') : r.pick(['marchand', 'marchand', 'patrouille', 'pecheur', 'ami', 'epave'] as Kind[]); if (!this.tier && k === 'patrouille') k = 'pecheur'; if (k === this.last && !hot) k = k === 'marchand' ? 'epave' : 'marchand'; const p = this.free(); if (!p || (k !== 'pecheur' && k !== 'epave' && S.dist(home, { pos: p } as PShip) < LARGE.port)) { this.t = 5; return; } this.last = k;
    const dest = (Object.keys(LIEUX) as LieuId[]).filter(i => i !== 'port' && i !== 'gouffre').map(i => S.at(LIEUX[i].x, LIEUX[i].z)).filter(q => Math.hypot(q.x - p.x, q.z - p.z) > 600), to = k === 'marchand' && r.chance(0.6) && Math.hypot(R.x - p.x, R.z - p.z) > 600 ? R : r.pick(dest), h = Math.atan2(to.x - p.x, -(to.z - p.z)), T = this.tier, e = { skill: 6.4 - T * 0.25, lag: 4.5 - T * 0.14, soft: 1.9 - T * 0.05 }, put = (s: PShip, kind: Kind, prey?: PShip) => { const q: Passer = { s, kind, to, hunt: false, lost: 0, said: false, prey }; this.ships.push(q); return q; }, side = (d: number) => ({ x: p.x + Math.cos(h) * d, z: p.z + Math.sin(h) * d });
    if (k === 'marchand') { const s = S.foe(T > 1 && r.chance(0.6) ? 'goelette' : 'lougre', r.pick(['La Dîme', 'Le Bon Compte', 'La Balance', 'Le Gros Sou', 'La Belle Facture']), p.x, p.z, h, { ...e, skill: e.skill + 0.6, to, pace: 0.36 }); s.gold = 1; put(s, k); if (T > 1 && r.chance(0.45)) { const g = side(50); put(S.foe(T > 3 ? 'henry' : 'chaloupe', 'Escorte', g.x, g.z, h, { ...e, to, pace: 0.4 }), k); } }
    else if (k === 'patrouille') { const L = PATROL[Math.min(T, PATROL.length - 1)], n = hot && T > 1 ? 2 : 1; for (let i = 0; i < n; i++) { const g = side(i * 60); put(S.foe(i ? L[0] : r.pick(L), i ? 'Seconde patrouille' : 'Patrouille du roi', g.x, g.z, h, { ...e, to, pace: 0.5 }), k); } }
    else if (k === 'pecheur') put(S.civil('chaloupe', 'Barque de pêche', p.x, p.z, h, to, 0.35), k);
    else if (k === 'ami') { /* une bataille qui ne nous attendait pas */ const g = side(130), a = S.civil(T > 2 ? 'henry' : 'lougre', r.pick(['Le Rat Musqué', 'La Mauvaise Foi', 'Le Tord-Boyaux']), p.x, p.z, h, to, 0.6), b = S.foe(T > 2 ? 'nymph' : 'lougre', 'Garde-côte du roi', g.x, g.z, h, { ...e, soft: e.soft * 1.2 }); a.ai!.order.to = null; put(a, k, b); put(b, 'patrouille', a); S.tell('Des coups de canon au loin : un pirate se bat contre un garde-côte', 1); }
    else { S.loot.spill(p.x, p.z, r.int(3, 5), 30 + T * 12, r.chance(0.3) ? 1 : 0); S.say(['nine', 'Des débris à l’horizon. Une épave, ou ce qu’il en reste. Les points dorés sur la petite carte.']); }
  }
  /** Eau profonde, hors de la terre, plutôt devant la proue. */
  private free() { const S = this.S, me = S.me, r = S.r; for (let i = 0; i < 18; i++) { const a = me.heading + r.range(-1.3, 1.3) * (1 + i * 0.12), d = r.range(LARGE.from, LARGE.to), x = me.pos.x + Math.sin(a) * d, z = me.pos.z - Math.cos(a) * d; if (Math.max(Math.abs(x), Math.abs(z)) > 2900) continue; let ok = true; for (let b = 0; b < 8 && ok; b++) ok = S.w.land.empty || S.w.land.depth(x + Math.cos(b * 0.785) * 140, z + Math.sin(b * 0.785) * 140) > 14; if (ok) return { x, z }; } return null; }
  /** Les lieux se nomment quand on les approche ; en fouillant un peu, on y trouve quelque chose. */
  private places() {
    const S = this.S; for (const k of Object.keys(LIEUX) as LieuId[]) { const q = S.at(LIEUX[k].x, LIEUX[k].z), d = S.dist(q); if (d < 420 && !this.seen.has(k)) { this.seen.add(k); S.tell(LIEUX[k].name, 1); if (k === 'royal') S.say(['nine', 'Fort-Royal. C’est chez eux, ici. Restons loin des quais.', 'panique']); else if (k !== S.ch.place && this.spent.size < 3 && S.r.chance(0.7) && !this.spent.has(k)) { this.spent.add(k); S.loot.spill(q.x, q.z, 3, 40 + this.tier * 10, S.r.chance(0.35) ? 1 : 0); S.say(['nine', 'Regardez là-bas, des caisses abandonnées. Personne pour les surveiller.']); } } }
  }
}
