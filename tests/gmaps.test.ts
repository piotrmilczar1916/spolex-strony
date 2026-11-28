import { MAX_WAYPOINTS, googleMapsUrl, telHref } from '../src/gmaps';
import type { LngLat } from '../src/types';

test('link z bieżącej lokalizacji, z przystankiem', () => {
  const u = googleMapsUrl('here', [18.6466, 54.352], [[18.0, 53.1]]);
  expect(u.startsWith('https://www.google.com/maps/dir/?api=1')).toBe(true);
  expect(u).toContain('destination=54.35200%2C18.64660');
  expect(u).toContain('waypoints=53.10000%2C18.00000');
  expect(u).toContain('travelmode=driving');
  expect(u).not.toContain('origin=');
});

test('link z adresu startowego i kilku przystanków', () => {
  const u = googleMapsUrl([16.9, 52.4], [18.6, 54.3], [[17, 53], [18, 53.5]]);
  expect(u).toContain('origin=52.40000%2C16.90000');
  expect(u).toContain('waypoints=53.00000%2C17.00000%7C53.50000%2C18.00000');
});

test('za dużo przystanków → błąd', () => {
  const wps = Array.from({ length: MAX_WAYPOINTS + 1 }, (_, i): LngLat => [17 + i * 0.01, 53]);
  expect(() => googleMapsUrl('here', [18, 54], wps)).toThrow();
});

test('telHref', () => {
  expect(telHref('+48 22 111 22 33')).toBe('tel:+48221112233');
  expect(telHref('25 640 82 00')).toBe('tel:+48256408200');
  expect(telHref('(81) 74 88 304')).toBe('tel:+48817488304');
  expect(telHref('')).toBeNull();
  expect(telHref('brak')).toBeNull();
});

test('numer wewnętrzny nie dokleja się do numeru', () => {
  expect(telHref('61 123 45 67 wew. 12')).toBe('tel:+48611234567');
});
