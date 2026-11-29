import { isPreciseHit, shortName, siteSpecs } from '../src/dataprep';

const base = { name: 'Przykład Sp. z o.o.', Adres: 'do uzupełnienia', 'Uwagi handlowe': '' };

test('zakłady w nawiasie przy miejscowości', () => {
  const s = siteSpecs({ ...base, 'Miejscowość': 'Warszawa (zakłady: Alfowo, Betowo)' });
  expect(s.map((x) => [x.kind, x.label])).toEqual([['siedziba', 'Warszawa'], ['zakład', 'Alfowo'], ['zakład', 'Betowo']]);
});

test('„siedziba grupy:” — miejscowość główna to zakład', () => {
  const s = siteSpecs({ ...base, 'Miejscowość': 'Łowicz (siedziba grupy: Wadowice)' });
  expect(s.map((x) => [x.kind, x.label])).toEqual([['zakład', 'Łowicz'], ['siedziba', 'Wadowice']]);
});

test('„(zakład)” i „także X”', () => {
  expect(siteSpecs({ ...base, 'Miejscowość': 'Sobolew k. Garwolina (zakład)' }).map((x) => x.kind)).toEqual(['zakład']);
  expect(siteSpecs({ ...base, 'Miejscowość': 'Lisków (także Linne)' }).map((x) => x.label)).toEqual(['Lisków', 'Linne']);
});

test('dopiski bez zakładu są pomijane', () => {
  expect(siteSpecs({ ...base, 'Miejscowość': 'Pudliszki (gm. Krobia)' }).map((x) => x.label)).toEqual(['Pudliszki']);
  expect(siteSpecs({ ...base, 'Miejscowość': 'Łódź (biuro handlowe)' }).map((x) => x.label)).toEqual(['Łódź']);
});

test('zakład z adresem w uwagach', () => {
  const s = siteSpecs({ ...base, 'Miejscowość': 'Warszawa', Adres: 'ul. Testowa 70, 00-001 Warszawa',
    'Uwagi handlowe': 'Grupa X. Zakład: Alfowo 73, 00-002 Betowo, tel. 65 000 00 00. Drugi zakład: Gammowo, ul. Przemysłowa 4, 00-003 Deltowo.' });
  expect(s.map((x) => [x.kind, x.label])).toEqual([
    ['siedziba', 'Warszawa'],
    ['zakład', 'Alfowo 73, 00-002 Betowo'],
    ['zakład', 'Gammowo, ul. Przemysłowa 4, 00-003 Deltowo'],
  ]);
  expect(s[1].queries[0].q).toContain('00-002 Betowo');
});

test('„Siedziba:” w uwagach — adres główny to zakład', () => {
  const s = siteSpecs({ ...base, 'Miejscowość': 'Zetowo', Adres: 'ul. Polna 2, 00-005 Zetowo',
    'Uwagi handlowe': 'Specjalista. Siedziba: ul. T. Testowa 15, 00-004 Epsilon.' });
  expect(s.map((x) => [x.kind, x.label])).toEqual([['zakład', 'Zetowo'], ['siedziba', 'ul. T. Testowa 15, 00-004 Epsilon']]);
});

test('trafienie w miejscowość nie jest dokładne', () => {
  expect(isPreciseHit('place', 'city')).toBe(false);
  expect(isPreciseHit('boundary', 'administrative')).toBe(false);
  expect(isPreciseHit('building', 'yes')).toBe(true);
  expect(isPreciseHit('landuse', 'industrial')).toBe(true);
  expect(isPreciseHit(undefined, undefined)).toBe(true);
});

test('krótka nazwa do wyszukiwania po nazwie', () => {
  expect(shortName('Zakłady Mięsne Łękowo Sp. z o.o.')).toBe('Zakłady Mięsne Łękowo');
  expect(shortName('Gospodarstwo Pasieczne „Miodowy Las” Sp. z o.o.')).toBe('Miodowy Las');
  expect(shortName('Alfa Polska S.A.')).toBe('Alfa Polska');
});

test('„także X”, „oddz.” i sam „Drugi zakład” — miejscowość główna też jest zakładem', () => {
  expect(siteSpecs({ ...base, 'Miejscowość': 'Lisków (także Linne)' }).map((x) => x.kind)).toEqual(['zakład', 'zakład']);
  expect(siteSpecs({ ...base, 'Miejscowość': 'Rzeszów (oddz. Prusice)' }).map((x) => x.kind)).toEqual(['zakład', 'zakład']);
  const s = siteSpecs({ ...base, 'Miejscowość': 'Kotowo', 'Uwagi handlowe': 'Drób. Drugi zakład: ul. Polna 1, 00-001 Alfowo.' });
  expect(s.map((x) => x.kind)).toEqual(['zakład', 'zakład']);
});

import { verifiedSpecs } from '../src/dataprep';

test('sprawdzone zakłady: siedziba pod adresem zakładu łączy się z nim', () => {
  const m = { ...base, 'Miejscowość': 'Alfowo' };
  const s = verifiedSpecs(m, { hq: 'ul. Polna 1, 00-001 Alfowo', plants: ['ul. Polna 1, 00-001 Alfowo', 'Betowo'] })!;
  expect(s.map((x) => [x.kind, x.label, !!x.hq])).toEqual([
    ['zakład', 'ul. Polna 1, 00-001 Alfowo', true],
    ['zakład', 'Betowo', false],
  ]);
  expect(s[0].queries[0].q).toContain('ul. Polna 1, 00-001 Alfowo');
});

test('sprawdzone zakłady: siedziba gdzie indziej to osobna lokalizacja', () => {
  const s = verifiedSpecs({ ...base, 'Miejscowość': 'Gammowo' }, { hq: 'ul. Biurowa 5, 00-002 Gammowo', plants: ['Deltowo 3, 00-003 Deltowo'] })!;
  expect(s.map((x) => [x.kind, !!x.hq])).toEqual([['zakład', false], ['siedziba', false]]);
});

test('bez sprawdzonych zakładów — brak wyniku (zostają dane z bazy)', () => {
  expect(verifiedSpecs({ ...base, 'Miejscowość': 'Alfowo' }, { hq: 'ul. X 1, 00-001 Alfowo', plants: null })).toBeNull();
  expect(verifiedSpecs({ ...base, 'Miejscowość': 'Alfowo' }, undefined)).toBeNull();
});
