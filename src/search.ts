import type { Firm, LngLat } from './types';

export interface Suggestion {
  label: string;
  sub: string;
  lngLat: LngLat;
  firmId?: string;
}

export const fold = (s: string) =>
  s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ł/g, 'l');

export function searchFirms(q: string, firms: Firm[], limit = 5): Suggestion[] {
  const needle = fold(q.trim());
  if (!needle) return [];
  const scored: { s: number; f: Firm }[] = [];
  for (const f of firms) {
    const hay = fold(`${f.name} ${f.brands}`);
    const idx = hay.indexOf(needle);
    if (idx < 0) continue;
    const wordStart = idx === 0 || /[^a-z0-9]/.test(hay[idx - 1]);
    scored.push({ s: (idx === 0 ? 0 : wordStart ? 1 : 2) * 1000 + idx, f });
  }
  return scored
    .sort((a, b) => a.s - b.s)
    .slice(0, limit)
    .map(({ f }) => ({ label: f.name, sub: [f.city, f.types.join(', ')].filter(Boolean).join(' · '), lngLat: f.lngLat, firmId: f.id }));
}

const PLACE_TYPES: Record<string, string> = {
  city: 'miasto', town: 'miasto', village: 'wieś', hamlet: 'wieś', locality: 'miejscowość', district: 'dzielnica',
  street: 'ulica', house: 'adres', county: 'powiat', state: 'województwo', other: 'miejsce',
};

export async function searchPlaces(q: string, fetchFn: typeof fetch = fetch): Promise<Suggestion[]> {
  try {
    const url = `https://photon.komoot.io/api/?q=${encodeURIComponent(q)}&limit=5&bbox=14.1,49.0,24.2,54.9`;
    const res = await fetchFn(url);
    if (!res.ok) return [];
    const body = await res.json();
    const seen = new Set<string>();
    const out: Suggestion[] = [];
    for (const ft of body.features ?? []) {
      const p = ft.properties ?? {};
      const street = [p.street, p.housenumber].filter(Boolean).join(' ');
      const label = p.name ?? (street || p.city || q);
      const kind = PLACE_TYPES[p.type] ?? (street ? 'adres' : '');
      const where = [p.name && street ? street : '', p.city && fold(p.city) !== fold(label) ? p.city : ''].filter(Boolean).join(', ');
      const sub = [kind, where].filter(Boolean).join(' · ');
      const key = fold(label); // jedna pozycja na nazwę — bez „Gdańsk / Gdansk / dzielnica Gdańsk”
      const prev = out.findIndex((o) => fold(o.label) === key);
      if (prev >= 0) {
        if (/[^\x00-\x7f]/.test(label) && !/[^\x00-\x7f]/.test(out[prev].label)) out[prev] = { ...out[prev], label };
        continue;
      }
      seen.add(key);
      out.push({ label, sub, lngLat: ft.geometry.coordinates as LngLat });
    }
    return out;
  } catch {
    return [];
  }
}
