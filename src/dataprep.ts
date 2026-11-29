import type { Firm, LngLat, Person, Site } from './types';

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
  const poiTown = post ? post[1].trim() : cleanCity(val(m['Miejscowość']));
  if (m.name && poiTown) q.push({ q: `${shortName(m.name)}, ${poiTown}, Polska`, exact: true });
  if (post) q.push({ q: `${post[1].trim()}, Polska`, exact: false });
  const city = cleanCity(val(m['Miejscowość']));
  if (city) q.push({ q: `${city}, Polska`, exact: false });
  const seen = new Set<string>();
  return q.filter((x) => (seen.has(x.q) ? false : (seen.add(x.q), true)));
}

const LEGAL = /\b(sp\.?\s*z\s*o\.?\s*o\.?|s\.\s?a\.|sp\.\s?k\.?|sp\.\s?j\.?|ska|s\.c\.|spółka (?:akcyjna|jawna|komandytowa|z ograniczoną odpowiedzialnością))/gi;

/** Rdzeń nazwy do wyszukiwania zakładu po nazwie (bez form prawnych i dopisków). */
export function shortName(name: string): string {
  const quoted = name.match(/[„"“]([^”"]+)[”"]/);
  if (quoted) return quoted[1].trim();
  const base = name.replace(/\(.*?\)/g, ' ').split(/\s[–—-]\s/)[0].replace(LEGAL, ' ').replace(/[,]/g, ' ');
  return base.split(/\s+/).filter(Boolean).slice(0, 4).join(' ');
}

/** Trafienie geokodera w miejscowość/granicę administracyjną = tylko przybliżenie. */
export function isPreciseHit(category?: string, _type?: string): boolean {
  return category !== 'place' && category !== 'boundary';
}

export interface SiteSpec {
  kind: Site['kind'];
  label: string;
  hq?: boolean;
  queries: GeoQuery[];
}

const ABBR = /\b(ul|al|os|pl|k|gm|pow|nr)\.\s|\b([A-ZĄĆĘŁŃÓŚŹŻ])\.\s/g;
const protect = (s: string) => s.replace(ABBR, (m) => m.replace('. ', '§ '));
const unprotect = (s: string) => s.replace(/§ /g, '. ');
const foldTxt = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ł/g, 'l').trim();
const towns = (s: string) => s.split(/,|\s+i\s+/).map((t) => t.trim()).filter(Boolean);

/** Lokalizacje firmy: główna (z adresu/miejscowości) i dodatkowe zakłady/siedziba z dopisków i uwag. */
export function siteSpecs(m: Record<string, any>): SiteSpec[] {
  const rawCity = val(m['Miejscowość']);
  const city = cleanCity(rawCity);
  const paren = rawCity.match(/\(([^)]*)\)/)?.[1]?.trim() ?? '';
  let primaryKind: Site['kind'] = 'siedziba';
  const extra: SiteSpec[] = [];
  const townSpec = (kind: Site['kind'], town: string): SiteSpec =>
    ({ kind, label: town, queries: geocodeQueries({ name: m.name, Adres: '', 'Miejscowość': town }) });

  let mm: RegExpMatchArray | null;
  if ((mm = paren.match(/^(?:nowy\s+)?zak[łl]ad(?:y)?\s*:\s*(.+)$/i))) towns(mm[1]).forEach((t) => extra.push(townSpec('zakład', t)));
  else if ((mm = paren.match(/^siedziba[^:]*:\s*(.+)$/i))) { primaryKind = 'zakład'; extra.push(townSpec('siedziba', mm[1].trim())); }
  else if (/^zak[łl]ad$/i.test(paren)) primaryKind = 'zakład';
  else if ((mm = paren.match(/^także\s+(.+)$/i))) { primaryKind = 'zakład'; towns(mm[1]).forEach((t) => extra.push(townSpec('zakład', t))); }
  else if ((mm = paren.match(/oddz(?:iał|\.)\s*(?:w\s+)?(.+)$/i))) { primaryKind = 'zakład'; extra.push(townSpec('zakład', mm[1].trim())); }

  const notes = protect(val(m['Uwagi handlowe']));
  const re = /(Drugi zakład|Zakłady produkcyjne|Zakład produkcyjny|Zakład uboju [A-ZĄĆĘŁŃÓŚŹŻ]+|Zakład|Siedziba)\s*:\s*([^;]+?)(?=,\s*tel|;|\.\s|\.$|$)/g;
  for (const hit of notes.matchAll(re)) {
    const label = unprotect(hit[2]).trim();
    const town = label.match(/\d{2}-\d{3}\s+([^,;()]+)/)?.[1]?.trim() ?? label.split(',')[0].trim();
    const spec: SiteSpec = { kind: hit[1] === 'Siedziba' ? 'siedziba' : 'zakład', label, queries: geocodeQueries({ name: m.name, Adres: /\d/.test(label) ? label : '', 'Miejscowość': town }) };
    if (spec.kind === 'siedziba') {
      if (foldTxt(town) === foldTxt(city) || foldTxt(label) === foldTxt(city)) continue; // siedziba = miejscowość główna
      primaryKind = 'zakład';
    }
    extra.push(spec);
  }

  // „Drugi zakład” bez „Zakład:” oznacza, że pod adresem głównym też jest zakład
  if (/Drugi zakład\s*:/.test(notes) && !/Zakład(?: produkcyjny)?\s*:/.test(notes)) primaryKind = 'zakład';
  const primary: SiteSpec = { kind: primaryKind, label: city || val(m['Adres']), queries: geocodeQueries(m) };
  const seen = new Set([foldTxt(primary.label)]);
  return [primary, ...extra.filter((e) => (seen.has(foldTxt(e.label)) ? false : (seen.add(foldTxt(e.label)), true)))];
}

export function toFirm(
  m: Record<string, any>,
  people: { people: Person[]; source: string } | undefined,
  geo: { lngLat: LngLat; approx: boolean },
  sites?: Site[],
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
    sites: sites ?? [{ kind: 'siedziba', label: cleanCity(val(m['Miejscowość'])), lngLat: geo.lngLat, approx: geo.approx }],
  };
}

/** Zakłady i siedziba sprawdzone na stronach firm (private/zaklady/wyniki-*.json). */
export interface VerifiedSites { hq: string | null; plants: string[] | null }

const addrKey = (a: string) => foldTxt(a).replace(/\b(ul|al|pl|os)\.?\s*/g, '').replace(/[^a-z0-9]/g, '');

function addrSpec(name: string, kind: Site['kind'], address: string, hq = false): SiteSpec {
  const post = address.match(/\d{2}-\d{3}\s+([^,;()]+)/);
  const town = post ? post[1].trim() : address.split(',').pop()!.trim();
  const queries = /\d/.test(address)
    ? geocodeQueries({ name, Adres: address, 'Miejscowość': town })
    : geocodeQueries({ name, Adres: '', 'Miejscowość': address });
  return { kind, label: address, hq, queries };
}

/** Lokalizacje ze sprawdzonych adresów; null gdy nie ustalono zakładów (zostają dane z bazy). */
export function verifiedSpecs(m: Record<string, any>, v: VerifiedSites | undefined): SiteSpec[] | null {
  if (!v?.plants?.length) return null;
  const hqKey = v.hq ? addrKey(v.hq) : '';
  const out = v.plants.map((p) => addrSpec(m.name, 'zakład', p, !!hqKey && addrKey(p) === hqKey));
  if (v.hq && !out.some((x) => x.hq)) out.push(addrSpec(m.name, 'siedziba', v.hq));
  return out;
}
