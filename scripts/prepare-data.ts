/** private/merged.json + private/people.json → private/firms.json (siedziby i zakłady, geokodowanie Nominatim z cache). */
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { haversineKm } from '../src/geo';
import { isPreciseHit, siteSpecs, toFirm, verifiedSpecs, type VerifiedSites } from '../src/dataprep';
import type { Firm, LngLat, Site } from '../src/types';

interface Hit { ll: LngLat; cat?: string; type?: string }
const CACHE = 'private/geocode-cache-v2.json';
const merged: Record<string, any>[] = JSON.parse(readFileSync('private/merged.json', 'utf8'));
const people = JSON.parse(readFileSync('private/people.json', 'utf8'));
const cache: Record<string, Hit | null> = existsSync(CACHE) ? JSON.parse(readFileSync(CACHE, 'utf8')) : {};
const verified: Record<string, VerifiedSites> = {};
const VDIR = 'private/zaklady';
if (existsSync(VDIR)) for (const f of readdirSync(VDIR).filter((x) => /^wyniki-.*\.json$/.test(x))) Object.assign(verified, JSON.parse(readFileSync(`${VDIR}/${f}`, 'utf8')));
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function geocode(q: string): Promise<Hit | null> {
  if (q in cache) return cache[q];
  await sleep(1100);
  const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&countrycodes=pl&q=${encodeURIComponent(q)}`;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await fetch(url, { headers: { 'User-Agent': 'spolex-trasy/1.0 (aplikacja prywatna)', 'Accept-Language': 'pl' } });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const hits = await res.json();
      cache[q] = hits.length ? { ll: [Number(hits[0].lon), Number(hits[0].lat)], cat: hits[0].category, type: hits[0].type } : null;
      writeFileSync(CACHE, JSON.stringify(cache));
      return cache[q];
    } catch (e) {
      console.warn(`  ponawiam (${q}): ${e}`);
      await sleep(3000);
    }
  }
  return null;
}

/** Pierwsze dokładne trafienie; gdy żadnego — pierwsze przybliżone. */
async function locate(queries: { q: string; exact: boolean }[]): Promise<{ lngLat: LngLat; approx: boolean } | null> {
  let fallback: { lngLat: LngLat; approx: boolean } | null = null;
  for (const { q, exact } of queries) {
    const hit = await geocode(q);
    if (!hit) continue;
    if (exact && isPreciseHit(hit.cat, hit.type)) return { lngLat: hit.ll, approx: false };
    fallback ??= { lngLat: hit.ll, approx: true };
  }
  return fallback;
}

const firms: Firm[] = [];
const ids = new Set<string>();
let exact = 0, approx = 0, plants = 0, checked = 0;
const missing: string[] = [];
for (const [i, m] of merged.entries()) {
  let sites: Site[] = [];
  const specs = verifiedSpecs(m, verified[m.name]);
  if (specs) checked++;
  for (const spec of specs ?? siteSpecs(m)) {
    const loc = await locate(spec.queries);
    if (loc) sites.push({ kind: spec.kind, label: spec.label, lngLat: loc.lngLat, approx: loc.approx, ...(spec.hq ? { hq: true } : {}) });
  }
  // siedziba w tym samym miejscu co zakład = jedna pinezka zakładu z adnotacją „tu też siedziba”
  const hqSite = sites.find((x) => x.kind === 'siedziba');
  const twin = hqSite && sites.find((x) => x.kind === 'zakład' && haversineKm(x.lngLat, hqSite.lngLat) < 0.3);
  if (hqSite && twin) { twin.hq = true; sites = sites.filter((x) => x !== hqSite); }
  // zakład pierwszy, żeby był lokalizacją główną
  sites.sort((a, b) => Number(b.kind === 'zakład') - Number(a.kind === 'zakład'));
  if (!sites.length) { missing.push(m.name); continue; }
  const firm = toFirm(m, people[m.name], { lngLat: sites[0].lngLat, approx: sites[0].approx }, sites);
  let id = firm.id, n = 2;
  while (ids.has(id)) id = `${firm.id}-${n++}`;
  ids.add(id); firm.id = id;
  firms.push(firm);
  sites[0].approx ? approx++ : exact++;
  plants += sites.length - 1;
  if (i % 25 === 0) console.log(`${i}/${merged.length}…`);
}
writeFileSync('private/firms.json', JSON.stringify(firms, null, 1));
console.log(`Sprawdzone zakłady: ${checked} firm`);
console.log(`Gotowe: ${firms.length} firm (dokładnie: ${exact}, przybliżone: ${approx}), dodatkowych lokalizacji: ${plants}, nie znaleziono: ${missing.length}`);
if (missing.length) console.log('Nie znaleziono:', missing.join('; '));
