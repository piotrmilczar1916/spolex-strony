import { cleanCity, geocodeQueries, toFirm } from '../src/dataprep';

const przyklad = {
  name: 'Przykładowa Spółka S.A.', sheets: ['Warzywa'], 'Miejscowość': 'Warszawa (zakłady: Alfa, Beta)',
  Adres: 'ul. Testowa 2, 00-001 Warszawa', Telefon: '+48 22 111 22 33', 'E-mail': 'do uzupełnienia',
  WWW: 'przyklad.pl', Marki: 'Przykład', Priorytet: 'A',
};

test('kolejność zapytań: pełny adres, uproszczony adres, potem miasto', () => {
  const q = geocodeQueries(przyklad);
  expect(q[0]).toEqual({ q: 'ul. Testowa 2, 00-001 Warszawa, Polska', exact: true });
  expect(q[1]).toEqual({ q: 'Testowa 2, Warszawa, Polska', exact: true });
  expect(q[q.length - 1]).toEqual({ q: 'Warszawa, Polska', exact: false });
  expect(new Set(q.map((x) => x.q)).size).toBe(q.length);
});

test('brak adresu → tylko miejscowość', () => {
  const q = geocodeQueries({ ...przyklad, Adres: 'do uzupełnienia', 'Miejscowość': 'Żabokliki k. Siedlec' });
  expect(q).toEqual([{ q: 'Przykładowa Spółka, Żabokliki, Polska', exact: true }, { q: 'Żabokliki, Polska', exact: false }]);
});

test('cleanCity', () => {
  expect(cleanCity('Lublin (dżemy: oddział w Lubawie)')).toBe('Lublin');
  expect(cleanCity('Lisów / Skołyszyn')).toBe('Lisów');
  expect(cleanCity('Błonie k. Warszawy')).toBe('Błonie');
});

test('toFirm czyści „do uzupełnienia” i mapuje branże', () => {
  const f = toFirm({ ...przyklad, sheets: ['Mięso – wieprzowina, wołowina', 'Cukry (miody, kremy)'], Telefon: 'do uzupełnienia' },
    { people: [{ name: 'Jan Testowy', title: 'Prezes Zarządu' }], source: 'KRS' }, { lngLat: [21, 52.2], approx: false });
  expect(f.phone).toBe('');
  expect(f.email).toBe('');
  expect(f.types).toEqual(['Mięso – wieprzowina/wołowina', 'Cukry, miody, kremy']);
  expect(f.people[0].name).toBe('Jan Testowy');
  expect(f.id).toBe('przykladowa-spolka-s-a');
  expect(f.city).toBe('Warszawa');
});

test('przybliżona lokalizacja jest oznaczona', () => {  // Review Focus 2
  expect(toFirm(przyklad, undefined, { lngLat: [21, 52.2], approx: true }).approx).toBe(true);
});
