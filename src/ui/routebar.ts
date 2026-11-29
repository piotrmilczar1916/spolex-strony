import { searchFirms, searchPlaces, type Suggestion } from '../search';
import type { Store } from '../state';
import { h } from './dom';

export const RADII = [10, 20, 30, 50];
export const ALL_TYPES = [
  'Warzywa', 'Owoce', 'Tłuszcze', 'Cukry, miody, kremy', 'Majonezy i sosy', 'Dania gotowe',
  'Mleczarskie i inne', 'Mięso – drób', 'Mięso – wieprzowina/wołowina', 'Ryby',
];

/** Wszystkie branże: stała lista z bazy + nowe kategorie z firm dodanych na telefonie. */
export function allTypes(firms: { types: string[] }[]): string[] {
  const extra = new Set<string>();
  firms.forEach((f) => f.types.forEach((t) => !ALL_TYPES.includes(t) && extra.add(t)));
  return [...ALL_TYPES, ...[...extra].sort((a, b) => a.localeCompare(b, 'pl'))];
}

export interface RouteBarHandlers {
  onOrigin(s: Suggestion | 'here'): void;
  onDestination(s: Suggestion): void;
  onRetry(): void;
  onFiltersChanged(): void;
  onSearchFocus(): void;
}

function debounce<T extends (...a: any[]) => void>(fn: T, ms: number) {
  let t: ReturnType<typeof setTimeout>;
  return (...a: Parameters<T>) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
}

export function createRouteBar(store: Store, handlers: RouteBarHandlers): HTMLElement {
  const suggest = h('div', { class: 'suggest', hidden: true });
  let activeField: 'from' | 'to' | null = null;
  let seq = 0;

  const fromInput = h('input', { class: 'field-input', placeholder: 'Skąd', autocomplete: 'off', enterkeyhint: 'search' });
  const toInput = h('input', { class: 'field-input', placeholder: 'Dokąd jedziesz?', autocomplete: 'off', enterkeyhint: 'search' });

  const pick = (field: 'from' | 'to', s: Suggestion | 'here') => {
    suggest.hidden = true;
    (document.activeElement as HTMLElement | null)?.blur();
    if (field === 'from') handlers.onOrigin(s);
    else if (s !== 'here') handlers.onDestination(s);
  };

  const row = (s: Suggestion, field: 'from' | 'to') =>
    h('button', { class: 'suggest-row', type: 'button', onclick: () => pick(field, s) },
      h('span', { class: `suggest-ico ${s.firmId ? 'is-firm' : ''}` }, s.firmId ? '●' : '⌖'),
      h('span', { class: 'suggest-text' }, h('span', { class: 'suggest-label' }, s.label), s.sub ? h('span', { class: 'suggest-sub' }, s.sub) : null),
    );

  const render = async (field: 'from' | 'to', q: string) => {
    const my = ++seq;
    const firms = searchFirms(q, store.get().firms, 4);
    const items: HTMLElement[] = [];
    if (field === 'from') {
      items.push(h('button', { class: 'suggest-row', type: 'button', onclick: () => pick('from', 'here') },
        h('span', { class: 'suggest-ico is-here' }, '◎'), h('span', { class: 'suggest-text' }, h('span', { class: 'suggest-label' }, 'Moja lokalizacja'))));
    }
    if (firms.length) items.push(h('div', { class: 'suggest-head' }, 'Firmy z bazy'), ...firms.map((s) => row(s, field)));
    suggest.replaceChildren(...items);
    suggest.hidden = items.length === 0;
    if (q.trim().length >= 3) {
      const places = await searchPlaces(q);
      if (my !== seq || activeField !== field) return;
      if (places.length) suggest.append(h('div', { class: 'suggest-head' }, 'Miejsca'), ...places.map((s) => row(s, field)));
      suggest.hidden = suggest.childElementCount === 0;
    }
  };
  const renderDebounced = debounce(render, 250);

  for (const [input, field] of [[fromInput, 'from'], [toInput, 'to']] as const) {
    input.addEventListener('focus', () => { handlers.onSearchFocus(); activeField = field; input.select(); render(field, field === 'from' ? '' : input.value); });
    input.addEventListener('input', () => renderDebounced(field, input.value));
    input.addEventListener('blur', () => setTimeout(() => { if (activeField === field) { activeField = null; suggest.hidden = true; sync(); } }, 200));
  }

  // --- filtry ---
  const radiusChip = h('button', { class: 'chip chip-strong', type: 'button' });
  radiusChip.addEventListener('click', () => {
    const i = RADII.indexOf(store.get().maxKm);
    store.set({ maxKm: RADII[(i + 1) % RADII.length] });
    handlers.onFiltersChanged();
  });
  const prioChips = (['A', 'B', 'C'] as const).map((p) => {
    const b = h('button', { class: `chip chip-prio prio-${p}`, type: 'button' }, p);
    b.addEventListener('click', () => {
      const s = new Set(store.get().priorities);
      s.has(p) ? s.delete(p) : s.add(p);
      store.set({ priorities: s });
      handlers.onFiltersChanged();
    });
    return b;
  });
  const typesChip = h('button', { class: 'chip', type: 'button', onclick: () => openTypes() });

  function openTypes() {
    const chosen = new Set(store.get().types);
    const list = h('div', { class: 'types-list' }, ...allTypes(store.get().firms).map((t) => {
      const cb = h('input', { type: 'checkbox', checked: chosen.has(t) });
      cb.addEventListener('change', () => (cb.checked ? chosen.add(t) : chosen.delete(t)));
      return h('label', { class: 'types-row' }, cb, h('span', {}, t));
    }));
    const close = () => (history.state?.ui === 'modal' ? history.back() : modal.remove());
    const modal = h('div', { class: 'modal', onclick: (e: Event) => e.target === modal && close() },
      h('div', { class: 'modal-card' },
        h('div', { class: 'modal-title' }, 'Branże'),
        list,
        h('div', { class: 'modal-actions' },
          h('button', { class: 'btn btn-ghost', type: 'button', onclick: () => { chosen.clear(); store.set({ types: new Set() }); handlers.onFiltersChanged(); close(); } }, 'Wszystkie'),
          h('button', { class: 'btn btn-primary', type: 'button', onclick: () => { store.set({ types: new Set(chosen) }); handlers.onFiltersChanged(); close(); } }, 'Pokaż'),
        ),
      ));
    history.pushState({ ui: 'modal' }, '');
    document.body.append(modal);
  }

  const errorBox = h('div', { class: 'bar-error', hidden: true });

  function sync() {
    const s = store.get();
    if (activeField !== 'from') fromInput.value = s.origin.isHere ? 'Moja lokalizacja' : s.origin.lngLat ? s.origin.label : '';
    fromInput.placeholder = s.origin.lngLat || s.origin.isHere ? 'Skąd' : s.origin.label;
    fromInput.classList.toggle('needs-input', !s.origin.isHere && !s.origin.lngLat);
    if (activeField !== 'to') toInput.value = s.destination?.label ?? '';
    radiusChip.textContent = `${s.maxKm} km od trasy`;
    prioChips.forEach((c) => c.classList.toggle('on', s.priorities.has(c.textContent!)));
    typesChip.textContent = s.types.size ? `Branże (${s.types.size})` : 'Wszystkie branże';
    typesChip.classList.toggle('on', s.types.size > 0);
    errorBox.hidden = s.status !== 'error';
    if (s.status === 'error') {
      errorBox.replaceChildren(h('span', {}, s.error ?? 'Coś poszło nie tak'), h('button', { class: 'link', type: 'button', onclick: handlers.onRetry }, 'Spróbuj ponownie'));
    }
  }
  store.subscribe(sync);
  sync();

  return h('div', { class: 'topbar' },
    h('div', { class: 'route-card' },
      h('div', { class: 'field' }, h('span', { class: 'dot dot-from' }), fromInput),
      h('div', { class: 'field-sep' }),
      h('div', { class: 'field' }, h('span', { class: 'dot dot-to' }), toInput),
    ),
    suggest,
    errorBox,
    h('div', { class: 'chips' }, radiusChip, ...prioChips, typesChip),
  );
}
