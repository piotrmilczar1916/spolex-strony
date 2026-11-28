import type { Firm, LngLat, NearbyFirm } from './types';

const R = 6371.0088;
const rad = (d: number) => (d * Math.PI) / 180;

export function haversineKm(a: LngLat, b: LngLat): number {
  const dLat = rad(b[1] - a[1]);
  const dLng = rad(b[0] - a[0]);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a[1])) * Math.cos(rad(b[1])) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Rzut punktu na najbliższy odcinek trasy (lokalna projekcja równoodległościowa). */
export function pointToRouteKm(p: LngLat, line: LngLat[]): { distKm: number; alongKm: number } {
  let best = { distKm: Infinity, alongKm: 0 };
  let walked = 0;
  for (let i = 0; i < line.length - 1; i++) {
    const a = line[i];
    const b = line[i + 1];
    const kx = 111.32 * Math.cos(rad((a[1] + b[1] + p[1]) / 3));
    const ky = 110.574;
    const bx = (b[0] - a[0]) * kx;
    const by = (b[1] - a[1]) * ky;
    const px = (p[0] - a[0]) * kx;
    const py = (p[1] - a[1]) * ky;
    const segLen2 = bx * bx + by * by;
    const t = segLen2 > 0 ? Math.max(0, Math.min(1, (px * bx + py * by) / segLen2)) : 0;
    const dx = px - t * bx;
    const dy = py - t * by;
    const d = Math.sqrt(dx * dx + dy * dy);
    const segLen = Math.sqrt(segLen2);
    if (d < best.distKm) best = { distKm: d, alongKm: walked + t * segLen };
    walked += segLen;
  }
  if (line.length === 1) best = { distKm: haversineKm(p, line[0]), alongKm: 0 };
  return best;
}

export function firmsNearRoute(firms: Firm[], line: LngLat[], maxKm: number): NearbyFirm[] {
  if (line.length === 0) return [];
  let [minLng, minLat, maxLng, maxLat] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [lng, lat] of line) {
    minLng = Math.min(minLng, lng); maxLng = Math.max(maxLng, lng);
    minLat = Math.min(minLat, lat); maxLat = Math.max(maxLat, lat);
  }
  const padLat = maxKm / 110;
  const padLng = maxKm / (111.32 * Math.cos(rad((minLat + maxLat) / 2)));
  const result: NearbyFirm[] = [];
  for (const firm of firms) {
    const [lng, lat] = firm.lngLat;
    if (lng < minLng - padLng || lng > maxLng + padLng || lat < minLat - padLat || lat > maxLat + padLat) continue;
    const { distKm, alongKm } = pointToRouteKm(firm.lngLat, line);
    if (distKm <= maxKm) result.push({ firm, distKm, alongKm });
  }
  return result.sort((a, b) => a.alongKm - b.alongKm);
}
