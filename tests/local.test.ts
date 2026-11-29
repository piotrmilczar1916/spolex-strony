import { applyOverrides, deleteOwnFirm, loadOverrides, loadOwnFirms, makeOwnFirm, saveOwnFirm, setOverride } from '../src/local';
import type { Firm } from '../src/types';

function memStore(): Storage {
  const m = new Map<string, string>();
  return {
    getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v), removeItem: (k) => void m.delete(k),
    clear: () => m.clear(), key: (i) => [...m.keys()][i] ?? null, get length() { return m.size; },
  };
}

const base = (): Firm => ({
  id: 'alfa', name: 'Alfa', priority: 'A', types: ['Ryby'], city: 'X', address: '', phone: '', email: '', www: '', brands: '',
  people: [], peopleSource: '', lngLat: [18, 52], approx: true, sites: [{ kind: 'siedziba', label: 'X', lngLat: [18, 52], approx: true }],
});

test('własna firma: zapis, odczyt, usunięcie', () => {
  const st = memStore();
  const f = makeOwnFirm({ name: 'Mroźnia Beta', types: ['Mrożonki'], priority: 'B', city: 'Betowo', lngLat: [19, 51], phone: '123', person: 'Jan Testowy', note: 'nowy klient' });
  expect(f.own).toBe(true);
  expect(f.sites[0].lngLat).toEqual([19, 51]);
  expect(f.people).toEqual([{ name: 'Jan Testowy', title: 'Osoba kontaktowa' }]);
  saveOwnFirm(f, st);
  expect(loadOwnFirms(st).map((x) => x.name)).toEqual(['Mroźnia Beta']);
  deleteOwnFirm(f.id, st);
  expect(loadOwnFirms(st)).toEqual([]);
});

test('poprawiona lokalizacja zastępuje główną i jest dokładna', () => {
  const st = memStore();
  setOverride('alfa', [18.5, 52.5], st);
  const [f] = applyOverrides([base()], loadOverrides(st));
  expect(f.lngLat).toEqual([18.5, 52.5]);
  expect(f.approx).toBe(false);
  expect(f.sites[0]).toMatchObject({ lngLat: [18.5, 52.5], approx: false });
});

test('uszkodzone dane w pamięci nie wywracają aplikacji', () => {
  const st = memStore();
  st.setItem('spolex-wlasne-firmy', '{zepsute');
  expect(loadOwnFirms(st)).toEqual([]);
});
