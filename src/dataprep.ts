import type { Firm, LngLat, Person } from './types';

const EMPTY = new Set(['', 'do uzupełnienia', '—', '-', 'do ustalenia']);
const TYPE_NAMES: Record<string, string> = {
  'Cukry (miody, kremy)': 'Cukry, miody, kremy',
  'Mięso – wieprzowina, wołowina': 'Mięso – wieprzowina/wołowina',
};

const val = (v: unknown): string => {
  const s = String(v ?? '').trim();
  return EMPTY.has(s.toLowerCase()) || s.startsWith('—') ? '' : s;
};

export function cleanCity(raw: string): string {
  return raw.replace(/\(.*?\)/g, ' ').split('/')[0].split(/\s+k\.\s+/)[0].replace(/\s+/g, ' ').trim();
}

export function slug(name: string): string {
  return name.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ł/g, 'l')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

export interface GeoQuery {
  q: string;
  exact: boolean;
}

/** Zapytania do geokodera od najdokładniejszego; `exact` = wynik na poziomie ulicy. */
export function geocodeQueries(m: Record<string, any>): GeoQuery[] {
  const q: GeoQuery[] = [];
  const address = val(m['Adres']);
  const usable = address && !/do weryf|zakład|centrala/i.test(address);
  const post = address.match(/\d{2}-\d{3}\s+([^,;()]+)/);
  if (usable) {
    q.push({ q: `${address}, Polska`, exact: true });
    const street = address.split(',')[0].replace(/^\s*(ul\.|al\.|os\.|pl\.)\s*/i, '').trim();
    const town = post ? post[1].trim() : cleanCity(val(m['Miejscowość']));
    if (/\d/.test(street) && town) q.push({ q: `${street}, ${town}, Polska`, exact: true });
  }
  if (post) q.push({ q: `${post[1].trim()}, Polska`, exact: false });
  const city = cleanCity(val(m['Miejscowość']));
  if (city) q.push({ q: `${city}, Polska`, exact: false });
  const seen = new Set<string>();
  return q.filter((x) => (seen.has(x.q) ? false : (seen.add(x.q), true)));
}

export function toFirm(
  m: Record<string, any>,
  people: { people: Person[]; source: string } | undefined,
  geo: { lngLat: LngLat; approx: boolean },
): Firm {
  const pr = val(m['Priorytet']).toUpperCase();
  return {
    id: slug(m.name),
    name: m.name,
    priority: (['A', 'B', 'C'].includes(pr) ? pr : '') as Firm['priority'],
    types: [...new Set<string>((m.sheets ?? []).map((s: string) => TYPE_NAMES[s] ?? s))],
    city: cleanCity(val(m['Miejscowość'])),
    address: val(m['Adres']),
    phone: val(m['Telefon']),
    email: val(m['E-mail']),
    www: val(m['WWW']),
    brands: val(m['Marki']),
    people: people?.people ?? [],
    peopleSource: people?.source ?? '',
    lngLat: geo.lngLat,
    approx: geo.approx,
  };
}
