/** Dane zapisywane tylko na tym telefonie: własne firmy i poprawione lokalizacje. */
import type { Firm, LngLat } from './types';

const OWN = 'spolex-wlasne-firmy';
const FIX = 'spolex-poprawki-lokalizacji';

function read<T>(key: string, fallback: T, st: Storage): T {
  try {
    const raw = st.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

export function loadOwnFirms(st: Storage = localStorage): Firm[] {
  const list = read<Firm[]>(OWN, [], st);
  return Array.isArray(list) ? list : [];
}

export function saveOwnFirm(f: Firm, st: Storage = localStorage) {
  st.setItem(OWN, JSON.stringify([...loadOwnFirms(st).filter((x) => x.id !== f.id), f]));
}

export function deleteOwnFirm(id: string, st: Storage = localStorage) {
  st.setItem(OWN, JSON.stringify(loadOwnFirms(st).filter((x) => x.id !== id)));
}

export interface OwnFirmInput {
  name: string;
  types: string[];
  priority: Firm['priority'];
  city: string;
  lngLat: LngLat;
  phone?: string;
  person?: string;
  note?: string;
}

export function makeOwnFirm(i: OwnFirmInput): Firm {
  return {
    id: `own-${Date.now().toString(36)}`,
    name: i.name.trim(),
    priority: i.priority,
    types: i.types,
    city: i.city.trim(),
    address: '',
    phone: i.phone?.trim() ?? '',
    email: '',
    www: '',
    brands: '',
    people: i.person?.trim() ? [{ name: i.person.trim(), title: 'Osoba kontaktowa' }] : [],
    peopleSource: 'Dodane ręcznie na telefonie',
    lngLat: i.lngLat,
    approx: false,
    sites: [{ kind: 'siedziba', label: i.city.trim(), lngLat: i.lngLat, approx: false }],
    own: true,
    note: i.note?.trim() || undefined,
  };
}

export function loadOverrides(st: Storage = localStorage): Record<string, LngLat> {
  return read<Record<string, LngLat>>(FIX, {}, st);
}

export function setOverride(id: string, ll: LngLat, st: Storage = localStorage) {
  st.setItem(FIX, JSON.stringify({ ...loadOverrides(st), [id]: ll }));
}

export function applyOverrides(firms: Firm[], fixes: Record<string, LngLat>): Firm[] {
  return firms.map((f) => {
    const ll = fixes[f.id];
    if (!ll) return f;
    const sites = f.sites.length ? f.sites.map((s, i) => (i === 0 ? { ...s, lngLat: ll, approx: false } : s)) : [{ kind: 'siedziba' as const, label: f.city, lngLat: ll, approx: false }];
    return { ...f, lngLat: ll, approx: false, sites };
  });
}
