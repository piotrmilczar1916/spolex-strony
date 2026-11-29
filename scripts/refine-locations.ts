/**
 * Doprecyzowanie przybliżonych lokalizacji (środek miejscowości) dla firm A i B.
 * private/firms.json → private/firms.json (+ private/precise.json: znalezione punkty, także ręczne).
 * Źródła: Photon (adres z numerem), Overpass (obiekt z nazwą firmy w pobliżu).
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { shortName } from '../src/dataprep';
import { haversineKm } from '../src/geo';
import type { Firm, LngLat } from '../src/types';

const FIRMS = 'private/firms.json';
const PRECISE = 'private/precise.json';
const CACHE = 'private/refine-cache.json';
type Fix = { ll: LngLat; src: string };
const firms: Firm[] = JSON.parse(readFileSync(FIRMS, 'utf8'));
const precise: Record<string, Fix> = existsSync(PRECISE) ? JSON.parse(readFileSync(PRECISE, 'utf8')) : {};
const cache: Record<string, any> = existsSync(CACHE) ? JSON.parse(readFileSync(CACHE, 'utf8')) : {};
// ręcznie znalezione adresy: „Nazwa firmy||etykieta lokalizacji” → pełny adres
const manualAddr: Record<string, string> = existsSync('private/reczne-adresy.json') ? JSON.parse(readFileSync('private/reczne-adresy.json', 'utf8')) : {};
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const UA = { 'User-Agent': 'spolex-trasy/1.0 (aplikacja prywatna)' };
const key = (f: Firm, label: string) => `${f.name}||${label}`;
const fold = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ł/g, 'l');

async function getJson(url: string, init?: RequestInit): Promise<any> {
  const ck = init?.body ? `${url}#${init.body}` : url;
  if (ck in cache) return cache[ck];
  for (let i = 0; i < 3; i++) {
    try {
      await sleep(url.includes('gugik') ? 150 : 1100);
      const res = await fetch(url, { ...init, headers: { ...UA, ...(init?.headers ?? {}) } });
      if (res.status === 429 || res.status >= 500) throw new Error(`HTTP ${res.status}`);
      const body = res.ok ? await res.json() : null;
      cache[ck] = body;
      writeFileSync(CACHE, JSON.stringify(cache));
      return body;
    } catch (e) {
      console.warn(`  ponawiam: ${e}`);
      await sleep(5000);
    }
  }
  return null;
}

const PLACE_TYPES = new Set(['city', 'town', 'village', 'hamlet', 'suburb', 'county', 'state', 'district', 'locality', 'neighbourhood', 'quarter']);

/** Photon. Tryb „address”: trafienie musi mieć ten sam numer domu i ulicę/miejscowość z adresu.
 *  Tryb „name”: nazwa obiektu musi zawierać charakterystyczne słowo z nazwy firmy. */
async function photon(q: string, near: LngLat, mode: 'address' | 'name', word = ''): Promise<Fix | null> {
  const url = `https://photon.komoot.io/api/?limit=5&lat=${near[1]}&lon=${near[0]}&q=${encodeURIComponent(q)}`;
  const body = await getJson(url);
  const lab = fold(q);
  for (const f of body?.features ?? []) {
    const p = f.properties ?? {};
    if (p.countrycode !== 'PL' || PLACE_TYPES.has(p.type) || ['place', 'boundary', 'highway', 'railway', 'public_transport'].includes(p.osm_key)) continue;
    const ll = f.geometry.coordinates as LngLat;
    if (haversineKm(ll, near) > 12) continue;
    if (mode === 'address') {
      const hn = fold(String(p.housenumber ?? ''));
      const where = fold(String(p.street ?? p.city ?? p.district ?? p.name ?? ''));
      if (!hn || !new RegExp(`(^|[^0-9])${hn.replace(/[^a-z0-9]/g, '')}([^0-9]|$)`).test(lab.replace(/\s+/g, ''))) continue;
      if (!where || !lab.includes(where.split(' ').pop()!)) continue;
    } else if (!word || !fold(String(p.name ?? '')).includes(word)) continue;
    return { ll, src: `photon:${p.osm_key}=${p.osm_value} „${p.name ?? p.street ?? ''} ${p.housenumber ?? ''}”` };
  }
  return null;
}

/** GUGiK (państwowy rejestr adresów): dokładny punkt adresowy, także dla numerów na wsiach. */
async function gugik(label: string, near: LngLat): Promise<Fix | null> {
  const segs = label.split(',').map((x) => x.trim()).filter(Boolean);
  const postTown = label.match(/\d{2}-\d{3}\s+([^,;()]+)/)?.[1]?.trim();
  const clean = (x: string) => x.replace(/\d{2}-\d{3}/, '').trim();
  const streetSeg = segs.find((x) => /\d/.test(clean(x)) && /[a-ząćęłńóśźż]/i.test(x) && !/^\d{2}-\d{3}/.test(x));
  if (!streetSeg) return null;
  const num = streetSeg.match(/(\d+[a-z]?)(?:\/\d+)?\s*$/i)?.[1];
  if (!num) return null;
  const towns = [...new Set([...segs.filter((x) => x !== streetSeg).map(clean).filter((x) => x && !/\d/.test(x)), postTown].filter(Boolean))] as string[];
  const bare = streetSeg.replace(/^(ul\.|al\.|pl\.|os\.)\s*/i, '');
  const postcode = label.match(/\d{2}-\d{3}/)?.[0];
  const cands = [...new Set([streetSeg, bare, ...towns.map((t) => `${t}, ${bare}`), ...(postcode ? [`${postcode} ${bare}`] : [])])];
  const baseNum = num.replace(/[^0-9].*$/, '');
  const tries: [string, string, number][] = [
    ...cands.map((a) => [a, num, 150] as [string, string, number]),
    // numer z literą bywa w rejestrze bez litery — wtedy bierzemy ten sam budynek/posesję, ale tylko blisko
    ...(baseNum !== num ? cands.map((a) => [a.replace(num, baseNum), baseNum, 15] as [string, string, number]) : []),
  ];
  for (const [a, n, maxKm] of tries) {
    const url = `https://services.gugik.gov.pl/uug/?request=GetAddress&srid=4326&address=${encodeURIComponent(a)}`;
    const all: any[] = Object.values((await getJson(url))?.results ?? {});
    // ta sama nazwa wsi bywa w kilku województwach — wybieramy trafienie z naszym kodem pocztowym
    const r = (postcode && all.find((x) => x.code === postcode)) || all[0];
    if (!r || fold(String(r.number)) !== fold(n)) continue;
    const codeOk = !!postcode && r.code === postcode;
    // inny kod pocztowy = inna wieś o tej samej nazwie
    if (postcode && r.code && !codeOk) continue;
    // miejscowość z rejestru musi występować w adresie; wtedy wystarczy niższa zgodność (np. pełne imię w nazwie ulicy)
    const cityOk = fold(label).includes(fold(String(r.city)));
    const streetWord = fold(bare.replace(/\s*\d.*$/, '')).split(' ').pop() ?? '';
    const streetOk = !r.street || fold(String(r.street)).includes(streetWord);
    if (!cityOk || !streetOk || Number(r.accuracy) < (r.street ? 0.7 : 0.85)) continue;
    const ll: LngLat = [Number(r.x), Number(r.y)];
    if (!codeOk && haversineKm(ll, near) > maxKm) continue;
    return { ll, src: `gugik:${r.city}${r.street ? ' ' + r.street : ''} ${r.number}` };
  }
  // numeru nie ma w rejestrze, ale ulica jest — punkt na właściwej ulicy (tylko adresy z „ul.”)
  if (/^(ul\.|al\.|pl\.|os\.)/i.test(streetSeg)) {
    const streetName = bare.replace(/\s*\d.*$/, '');
    for (const t of towns) {
      const url = `https://services.gugik.gov.pl/uug/?request=GetAddress&srid=4326&address=${encodeURIComponent(`${t}, ${streetName}`)}`;
      const r = (await getJson(url))?.results?.['1'];
      if (!r?.street || !r.x || !fold(String(r.street)).includes(fold(streetName).split(' ').pop()!) || !fold(label).includes(fold(String(r.city)))) continue;
      const ll: LngLat = [Number(r.x), Number(r.y)];
      if (haversineKm(ll, near) > 30) continue;
      return { ll, src: `gugik-ulica:${r.city} ${r.street} (bez numeru ${num})` };
    }
  }
  return null;
}

const GENERIC = new Set(['zaklad', 'zaklady', 'miesne', 'miesny', 'spoldzielnia', 'mleczarska', 'mleczarnia', 'przetworstwo', 'przetworstwa', 'polska', 'poland', 'drobiarskie', 'drobiarski', 'ubojnia', 'drobiu', 'firma', 'grupa', 'produkcji', 'spozywcze', 'owocowo', 'warzywnego', 'gospodarstwo', 'pasieczne', 'pszczelarskie', 'okregowa', 'rybne', 'rybnego', 'miesnego', 'handlowo', 'uslugowe', 'przedsiebiorstwo', 'producent', 'wyrobow']);

const brandWord = (f: Firm) => fold(shortName(f.name)).split(/[^a-z0-9]+/).filter((w) => w.length >= 4 && !GENERIC.has(w)).sort((a, b) => b.length - a.length)[0] ?? '';

/** Overpass: obiekt z nazwą firmy w promieniu kilku km. */
async function overpass(f: Firm, near: LngLat): Promise<Fix | null> {
  const word = brandWord(f);
  if (!word) return null;
  const q = `[out:json][timeout:25];nwr(around:6000,${near[1]},${near[0]})["name"~"${word}",i];out center 10;`;
  const body = await getJson('https://overpass-api.de/api/interpreter', { method: 'POST', body: 'data=' + encodeURIComponent(q), headers: { 'Content-Type': 'application/x-www-form-urlencoded' } } as RequestInit).catch(() => null);
  const els = (body?.elements ?? []).filter((e: any) => !e.tags?.place && !e.tags?.highway && !e.tags?.boundary);
  const score = (e: any) => (e.tags?.landuse === 'industrial' || e.tags?.man_made === 'works' || e.tags?.building === 'industrial' ? 2 : 0) + (e.tags?.building ? 1 : 0) + (e.tags?.craft || e.tags?.office || e.tags?.shop ? 1 : 0);
  els.sort((a: any, b: any) => score(b) - score(a));
  const e = els[0];
  if (!e) return null;
  const ll: LngLat = e.center ? [e.center.lon, e.center.lat] : [e.lon, e.lat];
  return { ll, src: `osm:${e.type}/${e.id} „${e.tags?.name}”` };
}

let fixed = 0, manual = 0;
const left: string[] = [];
for (const f of firms) {
  const ab = f.priority === 'A' || f.priority === 'B';
  for (const s of f.sites) {
    const k = key(f, s.label);
    if (precise[k]) { s.lngLat = precise[k].ll; s.approx = false; manual++; continue; }
    if (!s.approx) continue;
    const word = brandWord(f);
    const town = s.label.split(',').pop()!.replace(/\d{2}-\d{3}/, '').trim();
    // lokalizacja z bazy ma etykietę = miejscowość; pełny adres jest w polu „Adres”
    const addr = manualAddr[k] ? manualAddr[k] : /\d/.test(s.label) ? s.label
      : f.address && /\d/.test(f.address) && !/uzupełnienia|weryf/.test(f.address) && fold(f.address).includes(fold(s.label.split(' ')[0])) ? f.address : s.label;
    let fix = await gugik(addr, s.lngLat);
    if (!fix && !ab) continue; // dla C tylko szybkie źródło adresowe
    fix ??= /\d/.test(addr) ? await photon(addr, s.lngLat, 'address') : null;
    fix ??= word ? await photon(`${shortName(f.name)} ${town}`, s.lngLat, 'name', word) : null;
    if (process.env.OVERPASS) fix ??= await overpass(f, s.lngLat);
    if (fix) {
      precise[k] = fix;
      s.lngLat = fix.ll; s.approx = false; fixed++;
      console.log(`✓ ${f.name} — ${s.label} (${fix.src})`);
    } else if (ab) left.push(`${f.priority} | ${f.name} | ${s.kind} | ${s.label}`);
  }
  f.lngLat = f.sites[0].lngLat; f.approx = f.sites[0].approx;
}
writeFileSync(PRECISE, JSON.stringify(precise, null, 1));
writeFileSync(FIRMS, JSON.stringify(firms, null, 1));
writeFileSync('private/do-recznego.txt', left.join('\n') + '\n');
console.log(`Doprecyzowano teraz: ${fixed}, z zapisanych: ${manual}, zostało przybliżonych (A/B): ${left.length} → private/do-recznego.txt`);
