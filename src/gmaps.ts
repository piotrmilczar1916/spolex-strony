import type { LngLat } from './types';

/** Ile przystanków pośrednich przyjmuje Google Maps — do sprawdzenia na telefonie taty. */
export const MAX_WAYPOINTS = 9;

const ll = (p: LngLat) => `${p[1].toFixed(5)},${p[0].toFixed(5)}`;

export function googleMapsUrl(origin: LngLat | 'here', destination: LngLat, waypoints: LngLat[]): string {
  if (waypoints.length > MAX_WAYPOINTS) throw new Error(`Google Maps przyjmie najwyżej ${MAX_WAYPOINTS} przystanków`);
  const params = new URLSearchParams({ api: '1' });
  if (origin !== 'here') params.set('origin', ll(origin));
  params.set('destination', ll(destination));
  if (waypoints.length) params.set('waypoints', waypoints.map(ll).join('|'));
  params.set('travelmode', 'driving');
  return `https://www.google.com/maps/dir/?${params.toString()}`;
}

export function telHref(phone: string): string | null {
  const first = (phone || '').split(/[,;/]| lub |wew/i)[0];
  let digits = first.replace(/[^\d+]/g, '');
  if (digits.startsWith('00')) digits = '+' + digits.slice(2);
  if (!digits.startsWith('+')) digits = '+48' + digits.replace(/^0+/, '');
  return digits.replace(/\D/g, '').length >= 11 ? `tel:${digits}` : null;
}
