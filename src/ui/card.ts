import { googleMapsUrl, telHref } from '../gmaps';
import type { AppState } from '../state';
import type { NearbyFirm } from '../types';
import { fmtKm, h, priorityBadge } from './dom';

export function navigateUrl(s: AppState, viaIds: string[]): string | null {
  const origin = s.origin.isHere ? 'here' : s.origin.lngLat;
  if (!origin) return null;
  const firms = new Map(s.firms.map((f) => [f.id, f]));
  const along = new Map(s.nearby.map((n) => [n.firm.id, n.alongKm]));
  const via = viaIds.map((id) => firms.get(id)!).filter(Boolean).sort((a, b) => (along.get(a.id) ?? 0) - (along.get(b.id) ?? 0));
  if (!s.destination) {
    // bez celu: jedź prosto do (ostatniej) firmy
    const last = via.pop();
    return last ? googleMapsUrl(origin, last.lngLat, via.map((f) => f.lngLat)) : null;
  }
  return googleMapsUrl(origin, s.destination.lngLat, via.map((f) => f.lngLat));
}

export function renderCard(s: AppState, firmId: string, near: NearbyFirm | undefined, onBack: () => void, onToggleStop: () => void): HTMLElement {
  const f = s.firms.find((x) => x.id === firmId)!;
  const tel = telHref(f.phone);
  const nav = navigateUrl(s, [f.id]);
  const isStop = s.selected.includes(f.id);
  const detour = near?.detourKm != null
    ? near.detourKm < 0.5 ? 'Leży przy trasie — bez nadkładania drogi' : `+${fmtKm(near.detourKm)} km, ok. ${near.detourMin} min do trasy`
    : near ? `ok. ${fmtKm(near.distKm)} km od trasy` : '';

  const more = h('details', { class: 'more' },
    h('summary', {}, 'Więcej'),
    f.address ? h('div', { class: 'kv' }, h('span', {}, 'Adres'), h('span', {}, f.address)) : null,
    f.phone ? h('div', { class: 'kv' }, h('span', {}, 'Telefon'), h('span', {}, f.phone)) : null,
    f.email ? h('div', { class: 'kv' }, h('span', {}, 'E-mail'), h('a', { href: `mailto:${f.email}` }, f.email)) : null,
    f.www ? h('div', { class: 'kv' }, h('span', {}, 'WWW'), h('a', { href: f.www.startsWith('http') ? f.www : `https://${f.www}`, target: '_blank', rel: 'noopener' }, f.www)) : null,
    f.brands ? h('div', { class: 'kv' }, h('span', {}, 'Marki'), h('span', {}, f.brands)) : null,
    f.peopleSource ? h('div', { class: 'kv' }, h('span', {}, 'Źródło osób'), h('span', { class: 'muted' }, f.peopleSource)) : null,
  );

  return h('div', { class: 'card' },
    h('div', { class: 'card-top' },
      h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Wróć do listy', onclick: onBack }, '‹'),
      h('div', { class: 'card-title' }, h('h2', {}, f.name), priorityBadge(f.priority)),
    ),
    h('div', { class: 'card-meta' }, [f.types.join(', '), f.city].filter(Boolean).join(' · ')),
    f.approx ? h('div', { class: 'approx' }, 'Lokalizacja przybliżona (wg miejscowości)') : null,
    detour ? h('div', { class: 'detour' }, detour) : null,
    f.people.length
      ? h('div', { class: 'people' }, ...f.people.slice(0, 3).map((p) => h('div', { class: 'person' }, h('strong', {}, p.name), h('span', {}, p.title))))
      : h('div', { class: 'people muted' }, 'Brak danych o osobach decyzyjnych'),
    h('div', { class: 'card-actions' },
      tel ? h('a', { class: 'btn btn-call', href: tel }, '📞 Zadzwoń') : h('span', { class: 'btn btn-disabled' }, 'Brak telefonu'),
      nav ? h('a', { class: 'btn btn-nav', href: nav, target: '_blank', rel: 'noopener' }, '➜ Nawiguj') : h('span', { class: 'btn btn-disabled' }, 'Ustaw start'),
    ),
    s.route ? h('button', { class: `btn btn-ghost btn-block ${isStop ? 'on' : ''}`, type: 'button', onclick: onToggleStop }, isStop ? '✓ Na liście przystanków' : '+ Dodaj jako przystanek') : null,
    more,
  );
}
