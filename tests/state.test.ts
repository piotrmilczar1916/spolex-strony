import { createStore, initialState, originFromGeoError, visibleNearby } from '../src/state';
import type { Firm, NearbyFirm } from '../src/types';

const nf = (id: string, priority: Firm['priority'], types: string[], distKm: number, detourKm?: number): NearbyFirm => ({
  firm: { id, name: id, priority, types } as Firm, distKm, alongKm: 0, detourKm,
});

test('filtry i sortowanie po nadłożeniu', () => {
  const s = {
    ...initialState([]),
    maxKm: 30,
    nearby: [nf('a', 'A', ['Ryby'], 5, 20), nf('b', 'B', ['Ryby'], 2, 3), nf('c', 'C', ['Owoce'], 1, 1), nf('far', 'A', ['Ryby'], 35, 1)],
  };
  expect(visibleNearby(s).map((n) => n.firm.id)).toEqual(['c', 'b', 'a']);
  expect(visibleNearby({ ...s, priorities: new Set(['A', 'B']) }).map((n) => n.firm.id)).toEqual(['b', 'a']);
  expect(visibleNearby({ ...s, types: new Set(['Owoce']) }).map((n) => n.firm.id)).toEqual(['c']);
  expect(visibleNearby({ ...s, maxKm: 10 }).map((n) => n.firm.id)).toEqual(['c', 'b', 'a']);
  expect(visibleNearby({ ...s, maxKm: 3 }).map((n) => n.firm.id)).toEqual(['c', 'b']);
});

test('bez dokładnego nadłożenia sortuje po 2×odległość', () => {
  const s = { ...initialState([]), nearby: [nf('x', 'A', [], 10), nf('y', 'A', [], 3, 8)] };
  expect(visibleNearby(s).map((n) => n.firm.id)).toEqual(['y', 'x']);
});

test('odmowa GPS → prośba o adres', () => {  // Review Focus 4
  expect(originFromGeoError()).toEqual({ label: 'Wpisz adres początkowy', lngLat: null, isHere: false });
});

test('store powiadamia subskrybentów', () => {
  const st = createStore(initialState([]));
  let seen = 0;
  st.subscribe(() => seen++);
  st.set({ maxKm: 20 });
  expect(st.get().maxKm).toBe(20);
  expect(seen).toBe(1);
});
