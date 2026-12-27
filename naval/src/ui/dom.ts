type Attrs = Record<string, any>;
/** Fabrique d'éléments DOM minimale. */
export function h(tag: string, at: Attrs = {}, ...kids: (Node | string | null | undefined | false)[]): HTMLElement { const [t, ...cl] = tag.split('.'), [n, id] = t.split('#'), e = document.createElement(n || 'div'); if (id) e.id = id; if (cl.length) e.className = cl.join(' '); for (const [k, v] of Object.entries(at)) { if (v === undefined || v === null || v === false) continue; if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (k === 'html') e.innerHTML = v; else if (k in e && k !== 'list' && k !== 'style') (e as any)[k] = v; else e.setAttribute(k, v === true ? '' : v); } for (const c of kids) if (c || c === '') e.append(c as any); return e; }
export const btn = (label: string, fn: (e?: Event) => void, at: Attrs = {}) => h('button', { type: 'button', onclick: fn, ...at }, label);
export const txt = (e: Element, s: string) => { if (e.textContent !== s) e.textContent = s; };
const AZ: Record<string, string> = { KeyW: 'Z', KeyZ: 'W', KeyA: 'Q', KeyQ: 'A', KeyM: ',', Semicolon: 'M', Space: 'Espace', Escape: 'Échap', Tab: 'Tab', Comma: ';' }, learned: Record<string, string> = {}; let az = /^fr\b(?!-CA)/i.test(navigator.language || 'fr');
(navigator as any).keyboard?.getLayoutMap?.().then((m: Map<string, string>) => m.forEach((v, k) => (learned[k] = v.toUpperCase()))).catch(() => {});
export const learn = (e: KeyboardEvent) => { /* une seule lettre déplacée suffit à reconnaître le clavier */ const k = e.key.toUpperCase(); if (/^[AZQWM]$/.test(k)) az = AZ[e.code] === k; if (e.key.length === 1 && e.key !== ' ' && !e.shiftKey && !e.altKey && !e.ctrlKey) learned[e.code] = e.key.toUpperCase(); };
/** Nom de touche selon la disposition réelle du clavier (AZERTY par défaut en français). */
export const keyName = (c: string) => (c === 'Space' ? 'Espace' : learned[c] ?? (az ? AZ[c] : undefined) ?? c.replace(/^Key|^Digit/, '').replace('Arrow', ''));
