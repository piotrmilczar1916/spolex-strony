export type LngLat = [number, number];

export interface Person {
  name: string;
  title: string;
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
}

export interface NearbyFirm {
  firm: Firm;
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
