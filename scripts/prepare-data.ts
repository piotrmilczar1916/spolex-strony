/** private/merged.json + private/people.json → private/firms.json (z geokodowaniem Nominatim, cache). */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { geocodeQueries, toFirm } from '../src/dataprep';
import type { Firm, LngLat } from '../src/types';

const CACHE = 'private/geocode-cache.json';
const merged: Record<string, any>[] = JSON.parse(readFileSync('private/merged.json', 'utf8'));
const people = JSON.parse(readFileSync('private/people.json', 'utf8'));
const cache: Record<string, LngLat | null> = existsSync(CACHE) ? JSON.parse(readFileSync(CACHE, 'utf8')) : {};
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function geocode(q: string): Promise<LngLat | null> {
  if (q in cache) return cache[q];
  await sleep(1100);
  const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&countrycodes=pl&q=${encodeURIComponent(q)}`;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await fetch(url, { headers: { 'User-Agent': 'spolex-trasy/1.0 (aplikacja prywatna)', 'Accept-Language': 'pl' } });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const hits = await res.json();
      cache[q] = hits.length ? [Number(hits[0].lon), Number(hits[0].lat)] : null;
      writeFileSync(CACHE, JSON.stringify(cache));
      return cache[q];
    } catch (e) {
      console.warn(`  ponawiam (${q}): ${e}`);
      await sleep(3000);
    }
  }
  return null;
}

const firms: Firm[] = [];
const ids = new Set<string>();
let exact = 0, approx = 0;
const missing: string[] = [];
for (const [i, m] of merged.entries()) {
  const queries = geocodeQueries(m);
  let found: { lngLat: LngLat; approx: boolean } | null = null;
  for (const { q, exact } of queries) {
    const ll = await geocode(q);
    if (ll) { found = { lngLat: ll, approx: !exact }; break; }
  }
  if (!found) { missing.push(m.name); continue; }
  const firm = toFirm(m, people[m.name], found);
  let id = firm.id, n = 2;
  while (ids.has(id)) id = `${firm.id}-${n++}`;
  ids.add(id); firm.id = id;
  firms.push(firm);
  found.approx ? approx++ : exact++;
  if (i % 25 === 0) console.log(`${i}/${merged.length}…`);
}
writeFileSync('private/firms.json', JSON.stringify(firms, null, 1));
console.log(`Gotowe: ${firms.length} firm (dokładnie: ${exact}, przybliżone: ${approx}), nie znaleziono: ${missing.length}`);
if (missing.length) console.log('Nie znaleziono:', missing.join('; '));
