import type { Suggestion } from './search';
import type { Firm, LngLat, NearbyFirm, Route } from './types';

export interface Origin {
  label: string;
  lngLat: LngLat | null;
  isHere: boolean;
}

export interface AppState {
  firms: Firm[];
  origin: Origin;
  destination: Suggestion | null;
  route: Route | null;
  nearby: NearbyFirm[];
  maxKm: number;
  priorities: Set<string>;
  types: Set<string>;
  selected: string[];
  sortMode: 'route' | 'detour';
  status: 'idle' | 'loading' | 'error';
  error?: string;
}

export const DEFAULT_MAX_KM = 30;

export function initialState(firms: Firm[]): AppState {
  return {
    firms,
    origin: { label: 'Moja lokalizacja', lngLat: null, isHere: true },
    destination: null,
    route: null,
    nearby: [],
    maxKm: DEFAULT_MAX_KM,
    priorities: new Set(['A', 'B', 'C']),
    types: new Set(),
    selected: [],
    sortMode: 'route',
    status: 'idle',
  };
}

export const originFromGeoError = (): Origin => ({ label: 'Wpisz adres początkowy', lngLat: null, isHere: false });

export const sortKey = (n: NearbyFirm) => n.detourKm ?? 2 * n.distKm;

export function visibleNearby(s: AppState): NearbyFirm[] {
  return s.nearby
    .filter((n) => n.distKm <= s.maxKm)
    .filter((n) => n.firm.priority === '' || s.priorities.has(n.firm.priority))
    .filter((n) => s.types.size === 0 || n.firm.types.some((t) => s.types.has(t)))
    .sort((a, b) => (s.sortMode === 'route' ? a.alongKm - b.alongKm : sortKey(a) - sortKey(b)));
}

export function createStore(init: AppState) {
  let state = init;
  const subs = new Set<(s: AppState) => void>();
  return {
    get: () => state,
    set(partial: Partial<AppState>) {
      state = { ...state, ...partial };
      subs.forEach((fn) => fn(state));
    },
    subscribe(fn: (s: AppState) => void) {
      subs.add(fn);
      return () => subs.delete(fn);
    },
  };
}
export type Store = ReturnType<typeof createStore>;
