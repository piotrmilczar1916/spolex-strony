export type LngLat = [number, number];

export interface Person {
  name: string;
  title: string;
}

export interface Site {
  kind: 'siedziba' | 'zakład';
  label: string;
  lngLat: LngLat;
  approx: boolean;
  /** Zakład, w którym jest też siedziba firmy. */
  hq?: boolean;
}

export interface Firm {
  id: string;
  name: string;
  priority: 'A' | 'B' | 'C' | '';
  types: string[];
  city: string;
  address: string;
  phone: string;
  email: string;
  www: string;
  brands: string;
  people: Person[];
  peopleSource: string;
  lngLat: LngLat;
  approx: boolean;
  /** Wszystkie lokalizacje firmy (siedziba i zakłady); pierwsza = główna. */
  sites: Site[];
  /** Firma dodana ręcznie na telefonie (nie z bazy). */
  own?: boolean;
  note?: string;
}

export interface NearbyFirm {
  firm: Firm;
  /** Lokalizacja firmy najbliższa trasie (siedziba albo zakład). */
  site: Site;
  distKm: number;
  alongKm: number;
  detourKm?: number;
  detourMin?: number;
}

export interface Route {
  coords: LngLat[];
  distanceKm: number;
  durationMin: number;
}
