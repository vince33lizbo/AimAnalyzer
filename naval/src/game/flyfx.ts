// Effets visuels propres au pilotage : leurres, flammes du canon, missile frôlé, impact sur la cellule.
import { type FX, K } from '../render/fx';
import type { SimEvent } from '../sim/world';
const rnd = Math.random;
export function flyFx(fx: FX, e: SimEvent) {
  const p = e.pos;
  if (e.t === 'flare') {
    const v = e.dir ?? { x: 0, y: 0, z: 0 };
    for (let i = 0; i < 6; i++) {
      const s = i % 2 ? 1 : -1, vx = v.x * 0.72 + s * (12 + rnd() * 14), vy = v.y * 0.6 - 4 + rnd() * 12, vz = v.z * 0.72 + (rnd() - 0.5) * 22, delay = i * 0.07;
      fx.parts.add({ x: p.x, y: p.y - 1, z: p.z, vx, vy, vz, s0: 1.5, s1: 0.5, life: 2.6 + rnd(), kind: K.Glow, c: [14, 7.5, 3], a: 1, g: 6, drag: 0.55, wind: 0, delay });
      for (let j = 0; j < 5; j++) fx.parts.add({ x: p.x, y: p.y - 1, z: p.z, vx: vx * (0.97 - j * 0.05), vy, vz: vz * (0.97 - j * 0.05), s0: 0.4, s1: 3.4, life: 2.4 + rnd() * 1.6, kind: K.Smoke, c: [0.86, 0.86, 0.87], a: 0.42, g: 4, drag: 0.6 + j * 0.12, delay: delay + j * 0.05 });
    }
    fx.flash(p, 2600);
  } else if (e.t === 'rafale') { fx.parts.add({ x: p.x, y: p.y, z: p.z, s0: 0.9, s1: 0.4, life: 0.05, kind: K.Glow, c: [9, 6, 2.6], a: 1, wind: 0 }); fx.flash(p, 700); }
  else if (e.t === 'frole') fx.jolt(p, 0.7);
  else if (e.t === 'pilote-touche') { fx.jolt(p, 0.9); for (let i = 0; i < 14; i++) fx.parts.add({ x: p.x, y: p.y, z: p.z, vx: (rnd() - 0.5) * 40, vy: (rnd() - 0.3) * 24, vz: (rnd() - 0.5) * 40, s0: 0.08, s1: 0.03, life: 0.7, kind: K.Spark, a: 1, g: 9.8, wind: 0 }); }
}
