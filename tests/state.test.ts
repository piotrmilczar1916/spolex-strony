import { createStore, initialState, originFromGeoError, visibleNearby } from '../src/state';
import type { Firm, NearbyFirm } from '../src/types';

const nf = (id: string, priority: Firm['priority'], types: string[], distKm: number, alongKm: number, detourKm?: number): NearbyFirm => ({
  firm: { id, name: id, priority, types } as Firm, site: { kind: 'siedziba', label: '', lngLat: [18, 52], approx: false }, distKm, alongKm, detourKm,
});
const sample = () => ({
  ...initialState([]),
  nearby: [nf('a', 'A', ['Ryby'], 5, 120, 20), nf('b', 'B', ['Ryby'], 2, 10, 3), nf('c', 'C', ['Owoce'], 1, 60, 1), nf('far', 'A', ['Ryby'], 35, 5, 1)],
});

test('domyślnie kolejność po drodze od startu, z pasem km', () => {
  expect(visibleNearby(sample()).map((n) => n.firm.id)).toEqual(['b', 'c', 'a']);
});

test('sortowanie wg nadłożenia na życzenie', () => {
  expect(visibleNearby({ ...sample(), sortMode: 'detour' }).map((n) => n.firm.id)).toEqual(['c', 'b', 'a']);
});

test('domyślnie widoczne A, B i C; wyłączenie litery ukrywa firmy', () => {
  const s = sample();
  expect([...s.priorities].sort()).toEqual(['A', 'B', 'C']);
  expect(visibleNearby({ ...s, priorities: new Set(['A', 'B']) }).map((n) => n.firm.id)).toEqual(['b', 'a']);
});

test('firmy bez priorytetu (własne) zawsze widoczne', () => {
  const s = { ...sample(), priorities: new Set(['A']), nearby: [nf('own', '', ['Mrożonki'], 3, 30)] };
  expect(visibleNearby(s).map((n) => n.firm.id)).toEqual(['own']);
});

test('filtr branż i odległości', () => {
  expect(visibleNearby({ ...sample(), types: new Set(['Owoce']) }).map((n) => n.firm.id)).toEqual(['c']);
  expect(visibleNearby({ ...sample(), maxKm: 3 }).map((n) => n.firm.id)).toEqual(['b', 'c']);
});

test('odmowa GPS → prośba o adres', () => {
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
