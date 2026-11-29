import { ROUTERS, RoutingError, computeDetours, fetchRoute, fetchRouteVia } from '../src/routing';
import type { Firm, LngLat, NearbyFirm } from '../src/types';

const ok = (body: unknown) => Promise.resolve(new Response(JSON.stringify(body), { status: 200 }));
const routeBody = { code: 'Ok', routes: [{ distance: 300000, duration: 12600, geometry: { coordinates: [[16.9, 52.4], [18.6, 54.3]] } }] };
const A: LngLat = [16.9, 52.4];
const B: LngLat = [18.6, 54.3];

test('fetchRoute zamienia metry i sekundy', async () => {
  const r = await fetchRoute(A, B, () => ok(routeBody));
  expect(r.distanceKm).toBe(300);
  expect(r.durationMin).toBe(210);
  expect(r.coords).toHaveLength(2);
});

test('pierwszy serwer zawodzi → drugi', async () => {  // Review Focus 1
  const calls: string[] = [];
  const f = (url: string) => {
    calls.push(url);
    return url.startsWith(ROUTERS[0]) ? Promise.reject(new Error('timeout')) : ok(routeBody);
  };
  const r = await fetchRoute(A, B, f as typeof fetch);
  expect(r.distanceKm).toBe(300);
  expect(calls[1].startsWith(ROUTERS[1])).toBe(true);
});

test('wszystkie serwery zawodzą → RoutingError', async () => {
  await expect(fetchRoute(A, B, () => Promise.reject(new Error('x')))).rejects.toBeInstanceOf(RoutingError);
  await expect(fetchRoute(A, B, () => ok({ code: 'NoRoute' }))).rejects.toBeInstanceOf(RoutingError);
});

const nf = (i: number): NearbyFirm => {
  const lngLat: LngLat = [17 + i * 0.001, 53];
  return { firm: { id: `f${i}`, lngLat } as Firm, site: { kind: 'siedziba', label: '', lngLat, approx: false }, distKm: 5, alongKm: i };
};

/** Fałszywa macierz: każda firma dokłada 10 km i 8 min; start→cel 300 km. */
function tableFetch(calls: number[]) {
  return (url: string) => {
    const coords = url.split('/table/v1/driving/')[1].split('?')[0].split(';');
    const n = coords.length - 2;
    calls.push(n);
    const sources = Array.from({ length: n + 1 }, (_, s) => s);
    const dist = sources.map((s) => Array.from({ length: n + 1 }, (_, d) => (s === 0 && d === n ? 300000 : s === 0 ? 150000 : d === n ? 160000 : 0)));
    const dur = sources.map((s) => Array.from({ length: n + 1 }, (_, d) => (s === 0 && d === n ? 12000 : s === 0 ? 6240 : d === n ? 6240 : 0)));
    return ok({ code: 'Ok', distances: dist, durations: dur });
  };
}

test('computeDetours liczy nadłożenie', async () => {
  const r = await computeDetours(A, B, [nf(1), nf(2)], tableFetch([]) as typeof fetch);
  expect(r.map((x) => x.detourKm)).toEqual([10, 10]);
  expect(r[0].detourMin).toBe(8);
});

test('120 firm → paczki 50/50/20', async () => {  // Review Focus 5
  const calls: number[] = [];
  const many = Array.from({ length: 120 }, (_, i) => nf(i));
  const r = await computeDetours(A, B, many, tableFetch(calls) as typeof fetch);
  expect(calls).toEqual([50, 50, 20]);
  expect(r.every((x) => x.detourKm === 10)).toBe(true);
});

test('błąd paczki zostawia detourKm puste', async () => {
  const r = await computeDetours(A, B, [nf(1)], () => Promise.reject(new Error('x')));
  expect(r[0].detourKm).toBeUndefined();
});

test('komórka null z OSRM (brak drogi) nie daje fałszywego „na trasie”', async () => {  // Final I4
  const f = () => ok({ code: 'Ok', distances: [[null, 300000], [160000, 0]], durations: [[null, 12000], [6000, 0]] });
  const r = await computeDetours(A, B, [nf(1)], f as typeof fetch);
  expect(r[0].detourKm).toBeUndefined();
});

test('fetchRouteVia wysyła wszystkie punkty po kolei', async () => {
  let url = '';
  const r = await fetchRouteVia([A, [17.5, 53], B], (u: any) => { url = String(u); return ok(routeBody); });
  expect(url).toContain('16.90000,52.40000;17.50000,53.00000;18.60000,54.30000');
  expect(r.distanceKm).toBe(300);
});
