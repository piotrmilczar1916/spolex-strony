import type { Firm, LngLat, NearbyFirm } from './types';

const R = 6371.0088;
const rad = (d: number) => (d * Math.PI) / 180;

export function haversineKm(a: LngLat, b: LngLat): number {
  const dLat = rad(b[1] - a[1]);
  const dLng = rad(b[0] - a[0]);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a[1])) * Math.cos(rad(b[1])) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

/**
 * Rzut punktu na najbliższy odcinek trasy (lokalna projekcja równoodległościowa).
 * `overshootKm` > 0, gdy najbliższy rzut wypada przed początkiem albo za końcem trasy
 * (punkt leży „za plecami” albo za celem).
 */
export function pointToRouteKm(p: LngLat, line: LngLat[]): { distKm: number; alongKm: number; overshootKm: number } {
  if (line.length === 1) return { distKm: haversineKm(p, line[0]), alongKm: 0, overshootKm: haversineKm(p, line[0]) };
  let best = { distKm: Infinity, alongKm: 0, overshootKm: 0 };
  let walked = 0;
  const last = line.length - 2;
  for (let i = 0; i <= last; i++) {
    const a = line[i];
    const b = line[i + 1];
    const kx = 111.32 * Math.cos(rad((a[1] + b[1] + p[1]) / 3));
    const ky = 110.574;
    const bx = (b[0] - a[0]) * kx;
    const by = (b[1] - a[1]) * ky;
    const px = (p[0] - a[0]) * kx;
    const py = (p[1] - a[1]) * ky;
    const segLen2 = bx * bx + by * by;
    const segLen = Math.sqrt(segLen2);
    const raw = segLen > 0 ? (px * bx + py * by) / segLen : 0; // km wzdłuż odcinka, bez obcinania
    const t = segLen > 0 ? Math.max(0, Math.min(1, raw / segLen)) : 0;
    const dx = px - t * bx;
    const dy = py - t * by;
    const d = Math.sqrt(dx * dx + dy * dy);
    if (d < best.distKm) {
      let overshootKm = 0;
      if (i === 0 && raw < 0) overshootKm = -raw;
      if (i === last && raw > segLen) overshootKm = raw - segLen;
      best = { distKm: d, alongKm: walked + t * segLen, overshootKm };
    }
    walked += segLen;
  }
  return best;
}

/** Firmy w pasie `maxKm` od trasy, tylko „w kierunku celu”: bez firm za startem i za celem (tolerancja `endTolKm`). */
export function firmsNearRoute(firms: Firm[], line: LngLat[], maxKm: number, endTolKm = 3): NearbyFirm[] {
  if (line.length === 0) return [];
  let [minLng, minLat, maxLng, maxLat] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [lng, lat] of line) {
    minLng = Math.min(minLng, lng); maxLng = Math.max(maxLng, lng);
    minLat = Math.min(minLat, lat); maxLat = Math.max(maxLat, lat);
  }
  const padLat = maxKm / 110;
  const padLng = maxKm / (111.32 * Math.cos(rad((minLat + maxLat) / 2)));
  const result: NearbyFirm[] = [];
  const inBox = ([lng, lat]: LngLat) =>
    lng >= minLng - padLng && lng <= maxLng + padLng && lat >= minLat - padLat && lat <= maxLat + padLat;
  for (const firm of firms) {
    const sites = firm.sites?.length ? firm.sites : [{ kind: 'siedziba' as const, label: firm.city, lngLat: firm.lngLat, approx: firm.approx }];
    // tatę interesują zakłady: jeśli firma je ma, siedziba (często biuro) nie liczy się do trasy
    const plants = sites.filter((x) => x.kind === 'zakład');
    const candidates = plants.length ? plants : sites;
    let best: NearbyFirm | null = null;
    for (const site of candidates) {
      if (!inBox(site.lngLat)) continue;
      const { distKm, alongKm, overshootKm } = pointToRouteKm(site.lngLat, line);
      if (distKm <= maxKm && overshootKm <= endTolKm && (!best || distKm < best.distKm)) best = { firm, site, distKm, alongKm };
    }
    if (best) result.push(best);
  }
  return result.sort((a, b) => a.alongKm - b.alongKm);
}
