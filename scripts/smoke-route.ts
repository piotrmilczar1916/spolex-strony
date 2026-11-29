import { computeDetours, fetchRoute } from '../src/routing';
import type { Firm, LngLat } from '../src/types';
const A: LngLat = [16.9252, 52.4064], B: LngLat = [18.6466, 54.352];
const r = await fetchRoute(A, B);
console.log('km', r.distanceKm, 'min', r.durationMin, 'pts', r.coords.length);
const d = await computeDetours(A, B, [
  { firm: { id: 'grudziadz' } as Firm, site: { kind: 'siedziba', label: '', lngLat: [18.75, 53.48], approx: false }, distKm: 0, alongKm: 0 },
  { firm: { id: 'bydgoszcz' } as Firm, site: { kind: 'siedziba', label: '', lngLat: [18.0, 53.12], approx: false }, distKm: 0, alongKm: 0 },
]);
console.log(d.map((x) => [x.firm.id, x.detourKm, x.detourMin]));
