import type { LngLat, NearbyFirm, Route } from './types';

export const ROUTERS = ['https://router.project-osrm.org', 'https://routing.openstreetmap.de/routed-car'];
const TIMEOUT_MS = 12_000;
const BATCH = 50;

export class RoutingError extends Error {
  constructor(message = 'Nie udało się wyznaczyć trasy') {
    super(message);
  }
}

const fmt = (p: LngLat) => `${p[0].toFixed(5)},${p[1].toFixed(5)}`;
const round1 = (x: number) => Math.round(x * 10) / 10;

async function getJson(url: string, fetchFn: typeof fetch): Promise<any> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const res = await fetchFn(url, { signal: ctrl.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const body = await res.json();
    if (body.code !== 'Ok') throw new Error(body.code);
    return body;
  } finally {
    clearTimeout(timer);
  }
}

/** Próbuje kolejnych serwerów OSRM; `path` zaczyna się od „/route/…” lub „/table/…”. */
async function osrm(path: string, fetchFn: typeof fetch): Promise<any> {
  for (const base of ROUTERS) {
    try {
      return await getJson(base + path, fetchFn);
    } catch {
      /* następny serwer */
    }
  }
  throw new RoutingError();
}

export function fetchRoute(from: LngLat, to: LngLat, fetchFn: typeof fetch = fetch): Promise<Route> {
  return fetchRouteVia([from, to], fetchFn);
}

/** Trasa przez wszystkie punkty po kolei (start, przystanki, cel). */
export async function fetchRouteVia(points: LngLat[], fetchFn: typeof fetch = fetch): Promise<Route> {
  const body = await osrm(`/route/v1/driving/${points.map(fmt).join(';')}?overview=full&geometries=geojson`, fetchFn);
  const r = body.routes?.[0];
  if (!r) throw new RoutingError();
  return { coords: r.geometry.coordinates, distanceKm: round1(r.distance / 1000), durationMin: Math.round(r.duration / 60) };
}

export async function computeDetours(from: LngLat, to: LngLat, nearby: NearbyFirm[], fetchFn: typeof fetch = fetch): Promise<NearbyFirm[]> {
  const out = nearby.map((n) => ({ ...n }));
  for (let start = 0; start < out.length; start += BATCH) {
    const chunk = out.slice(start, start + BATCH);
    const n = chunk.length;
    const coords = [from, ...chunk.map((c) => c.site.lngLat), to].map(fmt).join(';');
    const sources = Array.from({ length: n + 1 }, (_, i) => i).join(';');
    const destinations = Array.from({ length: n + 1 }, (_, i) => i + 1).join(';');
    try {
      const body = await osrm(`/table/v1/driving/${coords}?sources=${sources}&destinations=${destinations}&annotations=distance,duration`, fetchFn);
      const D = body.distances, T = body.durations;
      chunk.forEach((c, i) => {
        // wiersz 0 = start, wiersz i+1 = firma i; kolumna i = firma i, kolumna n = cel
        const cells = [D[0][i], D[i + 1][n], D[0][n], T[0][i], T[i + 1][n], T[0][n]];
        if (!cells.every((x) => typeof x === 'number' && Number.isFinite(x))) return; // brak drogi
        const dKm = (D[0][i] + D[i + 1][n] - D[0][n]) / 1000;
        const dMin = (T[0][i] + T[i + 1][n] - T[0][n]) / 60;
        c.detourKm = round1(Math.max(0, dKm));
        c.detourMin = Math.max(0, Math.round(dMin));
      });
    } catch {
      /* zostaw puste — UI pokaże przybliżenie */
    }
  }
  return out;
}
