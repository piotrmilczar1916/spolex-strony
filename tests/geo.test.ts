import { firmsNearRoute, haversineKm, pointToRouteKm } from '../src/geo';
import type { Firm, LngLat } from '../src/types';

const firm = (id: string, lngLat: LngLat): Firm => ({
  id, name: id, priority: 'A', types: [], city: '', address: '', phone: '', email: '', www: '',
  brands: '', people: [], peopleSource: '', lngLat, approx: false,
});

test('haversine Poznań–Gdańsk', () => {
  const d = haversineKm([16.9252, 52.4064], [18.6466, 54.352]);
  expect(d).toBeGreaterThan(240);
  expect(d).toBeLessThan(260);
});

test('punkt na trasie ma zerową odległość', () => {
  expect(pointToRouteKm([18, 52.5], [[18, 52], [18, 53]]).distKm).toBeLessThan(0.01);
});

test('punkt 10 km na wschód od odcinka w połowie', () => {
  const east10km: LngLat = [18 + 10 / (111.32 * Math.cos((52.5 * Math.PI) / 180)), 52.5];
  const r = pointToRouteKm(east10km, [[18, 52], [18, 53]]);
  expect(r.distKm).toBeGreaterThan(9.5);
  expect(r.distKm).toBeLessThan(10.5);
  expect(r.alongKm).toBeGreaterThan(54);
  expect(r.alongKm).toBeLessThan(57);
});

test('firmsNearRoute zostawia firmy do maxKm, sortuje po alongKm', () => {
  const kmLng = (km: number) => km / (111.32 * Math.cos((52.5 * Math.PI) / 180));
  const line: LngLat[] = [[18, 52], [18, 53]];
  const firms = [
    firm('far', [18 + kmLng(35), 52.5]),
    firm('late', [18 + kmLng(5), 52.9]),
    firm('early', [18 + kmLng(25), 52.1]),
  ];
  const near = firmsNearRoute(firms, line, 30);
  expect(near.map((n) => n.firm.id)).toEqual(['early', 'late']);
});
