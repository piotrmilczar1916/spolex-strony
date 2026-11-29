import { googleMapsUrl, telHref } from '../gmaps';
import type { AppState } from '../state';
import type { Firm, LngLat, NearbyFirm } from '../types';
import { fmtKm, h, priorityBadge } from './dom';

/** Punkt, do którego jedziemy w danej firmie: lokalizacja najbliższa trasie albo główna. */
export function firmPoint(s: AppState, f: Firm): LngLat {
  return s.nearby.find((n) => n.firm.id === f.id)?.site.lngLat ?? f.lngLat;
}

/** Przystanki (bez firmy docelowej) w kolejności jazdy. */
export function orderedStops(s: AppState, ids: string[]): Firm[] {
  const firms = new Map(s.firms.map((f) => [f.id, f]));
  const along = new Map(s.nearby.map((n) => [n.firm.id, n.alongKm]));
  return ids
    .filter((id) => id !== s.destination?.firmId)
    .map((id) => firms.get(id))
    .filter((f): f is Firm => !!f)
    .sort((a, b) => (along.get(a.id) ?? 0) - (along.get(b.id) ?? 0));
}

export function navigateUrl(s: AppState, viaIds: string[]): string | null {
  const origin = s.origin.isHere ? 'here' : s.origin.lngLat;
  if (!origin) return null;
  const via = orderedStops(s, viaIds);
  if (!s.destination) {
    const last = via.pop();
    return last ? googleMapsUrl(origin, firmPoint(s, last), via.map((f) => firmPoint(s, f))) : null;
  }
  return googleMapsUrl(origin, s.destination.lngLat, via.map((f) => firmPoint(s, f)));
}

export interface CardHandlers {
  onBack(): void;
  onToggleStop(): void;
  onFixLocation(): void;
  onDelete(): void;
}

export function renderCard(s: AppState, firmId: string, near: NearbyFirm | undefined, order: number, hd: CardHandlers): HTMLElement {
  const f = s.firms.find((x) => x.id === firmId)!;
  const isDest = s.destination?.firmId === f.id;
  const tel = telHref(f.phone);
  const nav = isDest ? navigateUrl(s, []) : navigateUrl(s, [f.id]);
  const isStop = s.selected.includes(f.id);
  const detour = isDest
    ? 'Cel podróży'
    : near?.detourKm != null
      ? near.detourKm < 0.5 ? 'Leży przy trasie — bez nadkładania drogi' : `+${fmtKm(near.detourKm)} km, ok. ${near.detourMin} min do trasy`
      : near ? `ok. ${fmtKm(near.distKm)} km od trasy` : '';
  const site = near?.site;
  const hq = f.sites.find((x) => x.kind === 'siedziba');
  const plants = f.sites.filter((x) => x.kind === 'zakład');
  const approx = (site ?? f.sites[0])?.approx ?? f.approx;

  // zakłady najpierw (tam jeździ tata), siedziba na końcu — chyba że mieści się w zakładzie
  const sitesBox = f.own ? null : plants.length
    ? h('div', { class: 'sites' },
        ...plants.map((p) => h('div', { class: 'site-row' }, h('span', { class: 'site-ico plant' }, 'Z'),
          h('span', {}, h('b', {}, p.hq ? 'Zakład i siedziba: ' : 'Zakład: '), p.label,
            site && site.label === p.label && plants.length > 1 ? h('em', {}, ' · przy trasie') : null))),
        hq ? h('div', { class: 'site-row' }, h('span', { class: 'site-ico hq' }, 'S'), h('span', {}, h('b', {}, 'Siedziba: '), hq.label)) : null,
      )
    : h('div', { class: 'sites' }, h('div', { class: 'site-row' }, h('span', { class: 'site-ico hq' }, 'S'),
        h('span', {}, h('b', {}, 'Adres: '), f.address && !/uzupełnienia/.test(f.address) ? f.address : (hq?.label ?? f.city),
          h('span', { class: 'muted' }, ' · nie wiadomo, czy to zakład'))));

  const more = h('details', { class: 'more' },
    h('summary', {}, 'Więcej'),
    f.address ? h('div', { class: 'kv' }, h('span', {}, 'Adres'), h('span', {}, f.address)) : null,
    f.email ? h('div', { class: 'kv' }, h('span', {}, 'E-mail'), h('a', { href: `mailto:${f.email}` }, f.email)) : null,
    f.www ? h('div', { class: 'kv' }, h('span', {}, 'WWW'), h('a', { href: f.www.startsWith('http') ? f.www : `https://${f.www}`, target: '_blank', rel: 'noopener' }, f.www)) : null,
    f.brands ? h('div', { class: 'kv' }, h('span', {}, 'Marki'), h('span', {}, f.brands)) : null,
    f.note ? h('div', { class: 'kv' }, h('span', {}, 'Notatka'), h('span', {}, f.note)) : null,
    f.peopleSource ? h('div', { class: 'kv' }, h('span', {}, 'Źródło osób'), h('span', { class: 'muted' }, f.peopleSource)) : null,
    h('button', { class: 'btn btn-ghost btn-block', type: 'button', onclick: hd.onFixLocation }, '📍 Popraw lokalizację'),
    f.own ? h('button', { class: 'btn btn-ghost btn-block danger', type: 'button', onclick: hd.onDelete }, 'Usuń tę firmę') : null,
  );

  return h('div', { class: 'card' },
    h('div', { class: 'card-top' },
      h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Wróć do listy', onclick: hd.onBack }, '‹'),
      h('div', { class: 'card-title' },
        order > 0 ? h('span', { class: 'order-badge', style: { background: priorityColor(f.priority) } }, String(order)) : null,
        h('h2', {}, f.name),
        priorityBadge(f.priority)),
    ),
    h('div', { class: 'card-meta' }, [f.types.join(', '), f.city].filter(Boolean).join(' · ')),
    isDest ? h('div', { class: 'tag tag-dest' }, 'Cel podróży') : null,
    f.own ? h('div', { class: 'tag' }, 'Dodana przez Ciebie') : null,
    approx ? h('div', { class: 'approx' }, 'Lokalizacja przybliżona (wg miejscowości)') : null,
    detour && !isDest ? h('div', { class: 'detour' }, detour) : null,
    sitesBox,
    f.people.length
      ? h('div', { class: 'people' }, ...f.people.slice(0, 3).map((p) => h('div', { class: 'person' }, h('strong', {}, p.name), h('span', {}, p.title))))
      : h('div', { class: 'people muted' }, 'Brak danych o osobach decyzyjnych'),
    tel ? h('a', { class: 'secretariat', href: tel }, h('span', {}, 'Sekretariat'), h('b', {}, f.phone)) : null,
    h('div', { class: 'card-actions one' },
      nav ? h('a', { class: 'btn btn-nav', href: nav, target: '_blank', rel: 'noopener' }, isDest ? '➜ Nawiguj do celu' : '➜ Nawiguj przez tę firmę') : h('span', { class: 'btn btn-disabled' }, 'Ustaw start'),
    ),
    s.route && !isDest ? h('button', { class: `btn btn-ghost btn-block ${isStop ? 'on' : ''}`, type: 'button', onclick: hd.onToggleStop }, isStop ? '✓ Na liście przystanków' : '+ Dodaj jako przystanek') : null,
    more,
  );
}

const COLORS: Record<string, string> = { A: '#2f9e6b', B: '#e6a700', C: '#9aa3ad', '': '#5b6470' };
export const priorityColor = (p: string) => COLORS[p] ?? COLORS[''];
