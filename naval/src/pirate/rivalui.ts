// Mode pirate, l'amiral rival à l'écran : petit portrait dessiné, dont le visage change avec l'humeur, et sa réplique.
import './rival.css';
import { h, txt } from '../ui/dom';
import type { Mood, Rival, Who } from './rival';
const face = (w: Who, m: Mood) => { const [coat, wig, skin] = w.look, brow = m === 'colère' ? 'M19 27l8 4M45 27l-8 4' : m === 'panique' ? 'M19 29l8-4M45 29l-8-4' : 'M19 27q4-3 8-1M37 26q4-2 8 1', mouth = m === 'colère' ? '<path d="M25 46q7-6 14 0z" fill="#5a1512"/>' : m === 'panique' ? '<ellipse cx="32" cy="45" rx="4.5" ry="5.5" fill="#5a1512"/>' : '<path d="M25 43q8 6 14-1" fill="none" stroke="#5a1512" stroke-width="2.4" stroke-linecap="round"/>', eye = m === 'panique' ? 3.6 : 2.6;
  const hat = w.hat === 'bicorne' ? '<path d="M8 20Q32-8 56 20Q32 12 8 20z" fill="#17203a"/><path d="M8 20Q32 12 56 20" fill="none" stroke="#f0c469" stroke-width="2.4"/>' : `<path d="M6 18Q20 8 32 4Q44 8 58 18Q32 24 6 18z" fill="#17203a"/><path d="M6 18Q32 24 58 18" fill="none" stroke="#f0c469" stroke-width="2.4"/>${w.hat === 'plume' ? '<path d="M40 9Q54-4 60 8Q50 6 42 13z" fill="#e8e2d2"/>' : ''}`;
  return `<svg viewBox="0 0 64 64" aria-hidden="true"><path d="M6 64Q10 50 32 50Q54 50 58 64z" fill="${coat}"/><path d="M27 51h10l-5 12z" fill="#f3eee0"/><path d="M12 22Q8 46 17 52L22 24zM52 22Q56 46 47 52L42 24z" fill="${wig}"/><ellipse cx="32" cy="34" rx="15" ry="18" fill="${skin}"/><path d="${brow}" stroke="#2a1a12" stroke-width="2.6" stroke-linecap="round" fill="none"/><circle cx="24" cy="33" r="${eye}" fill="#1a120e"/><circle cx="40" cy="33" r="${eye}" fill="#1a120e"/><path d="M32 34q4 5-1 6" fill="none" stroke="#a0603f" stroke-width="2"/>${mouth}${hat}</svg>`; };
export class RivalUi {
  private pic = h('div.rp'); private n = h('b'); private s = h('span'); private el = h('div.rival', { role: 'status' }, this.pic, h('div', {}, this.n, this.s)); private t = 0;
  constructor(private root: HTMLElement) { root.append(this.el); }
  update(r: Rival | null, dt: number) { if (r?.line) { this.pic.innerHTML = face(r.who, r.line.mood); txt(this.n, r.who.name); txt(this.s, r.line.t); this.t = 2.6 + r.line.t.length * 0.045; r.line = null; } const on = (this.t -= dt) > 0 && !!r; this.el.classList.toggle('on', on); this.root.classList.toggle('parle', on); }
  hush() { this.t = 0; this.el.classList.remove('on'); this.root.classList.remove('parle'); }
}
