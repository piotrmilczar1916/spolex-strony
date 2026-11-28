/** Mały pomocnik do tworzenia elementów — bez frameworka. */
export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs: Record<string, any> = {},
  ...children: (Node | string | null | undefined | false)[]
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'class') el.className = v;
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else el.setAttribute(k, v === true ? '' : String(v));
  }
  for (const c of children) if (c != null && c !== false) el.append(c);
  return el;
}

export const PRIORITY_COLOR: Record<string, string> = { A: '#2f9e6b', B: '#e6a700', C: '#9aa3ad', '': '#9aa3ad' };

export function priorityBadge(p: string): HTMLElement {
  return h('span', { class: 'prio', style: { background: PRIORITY_COLOR[p] ?? PRIORITY_COLOR[''] } }, p || '–');
}

export const fmtKm = (km: number) => (km < 10 ? km.toFixed(1).replace('.', ',') : String(Math.round(km)));
export function fmtDuration(min: number): string {
  const hh = Math.floor(min / 60), mm = min % 60;
  return hh ? `${hh} h ${mm} min` : `${mm} min`;
}
