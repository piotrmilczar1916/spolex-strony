# Trasy klientów

Aplikacja na telefon: wyznacza trasę samochodową i pokazuje firmy z bazy klientów
w pasie do 30 km od trasy. Z karty firmy można zadzwonić albo otworzyć trasę w Google Maps
(także przez kilka wybranych firm naraz).

Dane firm są w repozytorium **tylko w postaci zaszyfrowanej** (`public/data.enc.json`).
Bez hasła nie da się ich odczytać. Hasło jest w `private/haslo.txt` (poza repozytorium).

## Na telefonie (Android)

1. Otwórz adres aplikacji w Chrome.
2. Wpisz hasło (telefon je zapamięta).
3. Menu Chrome (⋮) → **Dodaj do ekranu głównego** — aplikacja pojawi się jak zwykła ikona.

## Aktualizacja danych

Jawne dane leżą w `private/` (nigdy nie trafiają do repozytorium):

```bash
npm run prepare-data   # private/merged.json + people.json → private/firms.json (geokodowanie, z cache)
npm run encrypt        # private/firms.json → public/data.enc.json (hasło z private/haslo.txt)
git add public/data.enc.json && git commit -m "Aktualizacja danych" && git push
```

## Rozwój

```bash
npm install
npm run dev     # podgląd lokalny
npm test        # testy
npm run build   # wersja do publikacji (dist/)
```

Usługi (darmowe, bez kont): trasy OSRM (`router.project-osrm.org`, zapasowo
`routing.openstreetmap.de`), podpowiedzi adresów Photon (`photon.komoot.io`), mapa
OpenFreeMap. Dane mapy © OpenStreetMap.
