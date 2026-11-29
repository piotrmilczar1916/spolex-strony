import { searchFirms, searchPlaces } from '../src/search';
import type { Firm } from '../src/types';

const f = (name: string, brands = ''): Firm => ({
  id: name, name, brands, priority: 'A', types: ['Ryby'], city: 'X', address: '', phone: '', email: '', www: '',
  people: [], peopleSource: '', lngLat: [18, 52], approx: false, sites: [],
});
const firms = [f('MLEKOALFA'), f('SM MLEKOWO w Betowie', 'Łąkowe'), f('Zakłady Mięsne Łękowo Sp. z o.o.'), f('Gamma Mlekowska')];

test('wyszukuje bez polskich znaków i wielkości liter', () => {
  expect(searchFirms('mlek', firms).map((s) => s.label)).toEqual(['MLEKOALFA', 'SM MLEKOWO w Betowie', 'Gamma Mlekowska']);
  expect(searchFirms('lekowo', firms)[0].label).toBe('Zakłady Mięsne Łękowo Sp. z o.o.');
  expect(searchFirms('lakowe', firms)[0].label).toBe('SM MLEKOWO w Betowie');
  expect(searchFirms('ml', firms, 2)).toHaveLength(2);
  expect(searchFirms('', firms)).toEqual([]);
});

test('searchPlaces: błąd sieci → pusta lista', async () => {
  expect(await searchPlaces('Gdańsk', () => Promise.reject(new Error('x')))).toEqual([]);
});

test('searchPlaces: mapuje odpowiedź Photona', async () => {
  const body = { features: [{ geometry: { coordinates: [18.64, 54.35] }, properties: { name: 'Gdańsk', state: 'pomorskie', type: 'city' } }] };
  const r = await searchPlaces('Gdańsk', () => Promise.resolve(new Response(JSON.stringify(body))));
  expect(r[0]).toMatchObject({ label: 'Gdańsk', lngLat: [18.64, 54.35] });
});

test('searchPlaces nie wysyła nieobsługiwanego lang=pl', async () => {
  let url = '';
  await searchPlaces('Poznań', (u: any) => { url = String(u); return Promise.resolve(new Response('{"features":[]}')); });
  expect(url).not.toContain('lang=pl');
  expect(url).toContain('q=Pozna%C5%84');
});

test('searchPlaces usuwa duplikaty i opisuje typ po polsku', async () => {
  const feat = (name: string, type: string, lng: number) => ({ geometry: { coordinates: [lng, 52.4] }, properties: { name, type, state: 'Greater Poland Voivodeship' } });
  const body = { features: [feat('Poznań', 'city', 16.92), feat('Poznan', 'city', 16.93), feat('Poznań', 'district', 16.9)] };
  const r = await searchPlaces('Poznań', () => Promise.resolve(new Response(JSON.stringify(body))));
  expect(r.map((x) => x.label)).toEqual(['Poznań']);
  expect(r[0].sub).toBe('miasto');
  expect(r.every((x) => !x.sub.includes('Voivodeship'))).toBe(true);
});

test('przy duplikacie zostaje nazwa z polskimi znakami', async () => {
  const feat = (name: string) => ({ geometry: { coordinates: [16.92, 52.4] }, properties: { name, type: 'city' } });
  const r = await searchPlaces('Poznan', () => Promise.resolve(new Response(JSON.stringify({ features: [feat('Poznan'), feat('Poznań')] }))));
  expect(r.map((x) => x.label)).toEqual(['Poznań']);
});
