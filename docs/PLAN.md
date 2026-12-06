# PLAN.md — EV Charging Planner (Codibly IT Academy 26/27)

Ten plik to specyfikacja projektu dla Claude Code. Treść zadania leży obok, w `docs/` (PDF).
Pracuj krok po kroku według sekcji **Kolejność prac i commitów**. Każdy krok to jeden commit.

> **To jest plan początkowy, spisany przed pracą.** W trakcie prac część decyzji się zmieniła (m.in. rezerwacje z kontem zamiast samego anonimowego `userId`, rozpoczynanie rezerwacji co 30 minut i limit 31 dni do przodu). **Aktualny stan opisuje `README.md`**, a gdy oba dokumenty się różnią, obowiązuje README.

---

## 1. Cel

Aplikacja webowa dla kierowcy auta elektrycznego, która:

1. pokazuje, jak czysty jest miks energetyczny Wielkiej Brytanii dziś, jutro i pojutrze,
2. znajduje najczystsze okno ładowania (1–6 h),
3. pozwala zarezerwować ładowarkę na wybrany termin i zarządzać rezerwacjami.

Do tego dodatki opisane w sekcji 7. Czysta energia według zadania: `biomass`, `nuclear`, `hydro`, `wind`, `solar`.
Dane: Carbon Intensity API, `GET https://api.carbonintensity.org.uk/generation/{from}/{to}`, interwały 30-minutowe.

---

## 2. Stack

| Warstwa | Wybór |
| --- | --- |
| Backend | Node.js 22 + TypeScript, Express, Zod, Axios |
| Baza | PostgreSQL na Neon, Prisma (migracje + seed) |
| Frontend | React + Vite + TypeScript, TanStack Query, Recharts, FullCalendar, react-i18next |
| Testy | Vitest w obu aplikacjach, Supertest na backendzie, React Testing Library na froncie |
| Hosting | Render: backend jako Web Service, frontend jako Static Site, opis w `render.yaml` |
| CI | GitHub Actions: lint + testy obu aplikacji |

Prisma: użyj aktualnej stabilnej wersji i skonfiguruj połączenie zgodnie z jej dokumentacją.
Dla Neon: połączenie z poolerem dla aplikacji, bezpośrednie dla migracji.

---

## 3. Struktura repozytorium

Jedno repozytorium, dwie **niezależne** aplikacje (każda ma własny `package.json` i lockfile, bez npm workspaces).
Dzięki temu Render buduje każdą z nich z jej własnego katalogu.

```
/
├─ docs/                    # materiały informacyjne: treść zadania, ten plan, notatki
├─ apps/
│  ├─ backend/
│  │  ├─ prisma/
│  │  │  ├─ schema.prisma
│  │  │  ├─ migrations/
│  │  │  └─ seed.ts
│  │  ├─ src/
│  │  │  ├─ server.ts        # start serwera (PORT z env)
│  │  │  ├─ app.ts           # Express, CORS, routery, error handler (bez listen — do testów)
│  │  │  ├─ config.ts        # walidacja env przez Zod
│  │  │  ├─ modules/
│  │  │  │  ├─ energy/       # klient Carbon API, mapper, miks dzienny, sloty, cache
│  │  │  │  ├─ windows/      # algorytmy okien (czyste funkcje) + router
│  │  │  │  ├─ chargers/
│  │  │  │  └─ reservations/
│  │  │  └─ shared/          # błędy, error handler, czas (UTC/UK), logger, cache
│  │  └─ tests/
│  └─ frontend/
│     ├─ src/
│     │  ├─ api/             # klient HTTP, typy DTO, hooki TanStack Query
│     │  ├─ features/
│     │  │  ├─ energy-mix/
│     │  │  ├─ source-stats/
│     │  │  ├─ charging-window/
│     │  │  └─ reservations/
│     │  ├─ components/      # wspólne komponenty UI
│     │  ├─ i18n/            # pl.json, en.json
│     │  └─ lib/             # formatowanie czasu, strefy, kolory źródeł
│     └─ tests/
├─ .github/workflows/ci.yml
├─ render.yaml
├─ README.md
└─ .gitignore
```

Zasada w backendzie: **router → service → repository / client**. Logika biznesowa (miks, okna, walidacja terminów)
to czyste funkcje w plikach `*.helpers.ts`, testowane bez bazy i HTTP.

---

## 4. Baza danych

```
chargers
  id          uuid PK
  code        text UNIQUE        -- np. "LON-01"
  name        text
  location    text
  city        text               -- zmiana ładowarki w planie tylko w obrębie jednego miasta

reservations
  id          uuid PK
  charger_id  uuid FK -> chargers.id
  user_id     text               -- anonimowy identyfikator z frontendu
  plan_id     uuid NULL          -- wspólny dla części planu z przerwami (dodatek)
  starts_at   timestamptz
  ends_at     timestamptz
  created_at  timestamptz DEFAULT now()
```

Ograniczenia (część trzeba dopisać ręcznie w SQL migracji, bo Prisma ich nie modeluje):

- `CREATE EXTENSION IF NOT EXISTS btree_gist;`
- `EXCLUDE USING gist (charger_id WITH =, tstzrange(starts_at, ends_at, '[)') WITH &&)` — terminy tej samej ładowarki się nie nakładają. Zakres półotwarty `[)`, więc 10:00–12:00 i 12:00–14:00 nie kolidują.
- `CHECK (ends_at > starts_at)`
- `CHECK`: start na pełnej lub połówkowej godzinie (epoch % 1800 = 0), długość w pełnych godzinach (epoch % 3600 = 0), od 1 do 6 h.
  Decyzja autora (brak kontaktu z klientem): start co 30 min, ryzyko 30-minutowej luki bez możliwości rezerwacji opisane w README.
- „Nie w przeszłości” sprawdza serwis (CHECK z `now()` nie jest możliwy).
- Anulowanie = usunięcie wiersza (prościej, constraint działa bez warunku).

Seed: co najmniej 3 ładowarki z kodem, nazwą i lokalizacją. Zrobiono 12: po 4 w Londynie, Manchesterze i Edynburgu (LON-01…04, MAN-01…04, EDI-01…04), bo dane o energii dotyczą Wielkiej Brytanii. Migracja `uk_chargers` zmienia nazwy dawnych ładowarek KRK/WAW w miejscu, więc ich rezerwacje zostają. Podpowiedzi przy kolizji najpierw wskazują ładowarki z tego samego miasta.

---

## 5. API

Wszystkie czasy w API i bazie w **UTC (ISO 8601)**. Frontend tylko formatuje.
Użytkownik: pierwotnie nagłówek `X-User-Id` (UUID z frontendu). Zastąpiony podpisanym tokenem anonimowym wydawanym przez serwer w `Authorization: Bearer`, patrz README.

| Metoda i ścieżka | Opis |
| --- | --- |
| `GET /health` | health check dla Render |
| `GET /api/energy/mix` | 3 dni (dziś, jutro, pojutrze wg daty UK): średni udział każdego źródła, udział czystej energii, liczba slotów, flaga `complete` |
| `GET /api/energy/intervals` | sloty 30-min dla 3 dni: udział każdego źródła w miksie i w czystej energii, `cleanShare` |
| `GET /api/charging-window?hours=3&sources=wind,solar` | najlepsze okno: `start`, `end`, `cleanShare`, `sources`, `context` (sloty ±6 h), `comparison` (start od teraz, najgorsze okno) |
| `GET /api/charging-window/available?hours=3&sources=…` | okno z dostępnością: `ideal` (+ czy wolne), `bestAvailable`, `idealShorter` |
| `GET /api/charging-plan?hours=4&readyBy=…&maxParts=3` | (opcjonalne) 2–3 warianty planu z przerwami / zmianą ładowarki |
| `GET /api/chargers` | lista ładowarek |
| `GET /api/reservations` | rezerwacje bieżącego użytkownika, stronami (`limit`, `offset`, w odpowiedzi `total`) |
| `GET /api/reservations/calendar?from&to` | wszystkie zajęte terminy (cudze bez `user_id`, własne oznaczone `mine: true`) |
| `POST /api/reservations` | `{ chargerId, start, hours }` → 201 |
| `POST /api/reservation-plans` | (opcjonalne) `{ parts: [{ chargerId, start, hours }] }` (2–3 części) → 201 `{ planId, hours, reservations }`; wszystkie części albo żadna (transakcja); przy 409 `details.parts` wskazuje zajęte części |
| `DELETE /api/reservations/:id` | anulowanie własnej rezerwacji, która się nie zaczęła (inaczej 422 `ALREADY_STARTED`); dla planu usuwa części, które się nie zaczęły → 204 |

Każda odpowiedź `energy` i `charging-window` ma nagłówek `ETag` z wersją danych; przy `If-None-Match` → `304`.

### Błędy

Jeden format: `{ "code": "SLOT_TAKEN", "message": "…", "details"?: … }`. Frontend tłumaczy po `code`.

| Status | Kiedy | Przykładowe `code` |
| --- | --- | --- |
| 400 | błędne dane wejściowe (Zod) | `VALIDATION_ERROR` |
| 404 | brak ładowarki / rezerwacji | `NOT_FOUND` |
| 409 | kolizja terminu (constraint w bazie) | `SLOT_TAKEN` + `details.suggestions` |
| 422 | reguła domenowa: termin w przeszłości lub dalej niż 31 dni, za mało danych na okno | `IN_PAST`, `TOO_FAR`, `NOT_ENOUGH_DATA`, `INVALID_PLAN` (części planu nakładają się, razem >6 h albo w różnych miastach) |
| 502 | Carbon API niedostępne lub zwraca złe dane | `UPSTREAM_ERROR` |
| 500 | nieoczekiwany błąd | `INTERNAL_ERROR` |

Przy 409 backend dołącza podpowiedzi: najbliższy wolny termin tej ładowarki i inne ładowarki wolne w tym terminie.

---

## 6. Logika domenowa

**Dni.** „Dziś” to data w strefie `Europe/London`, nie w UTC. W dniu zmiany czasu doba w UK ma 46 lub 50 slotów.

**Miks dzienny.** Dla każdego dnia: średnia `perc` każdego paliwa ze slotów tego dnia; `cleanShare` = suma średnich czystych źródeł.
Gdy API zwróci mniej slotów, licz ze slotów, które są, i ustaw `complete: false` + `slots: n`.

**Udział w czystej energii.** `shareOfClean = perc(źródło) / suma perc(czyste)`. Suma 0 → `null`.
Dla źródeł nieczystych (gas, coal, imports, other) tylko `perc` miksu.

**Najlepsze okno.** Zakres: sloty z prognozy na jutro i pojutrze (data UK). Okno = `hours × 2` kolejnych slotów.
Przesuwne okno z sumą bieżącą; okno może przechodzić przez północ. Okno z luką w danych (brak slotu) jest pomijane.
Brak żadnego pełnego okna → 422 `NOT_ENOUGH_DATA`. Remis → wcześniejsze okno.
Metryka sparametryzowana: `findBestWindow(slots, hours, sources = CLEAN_SOURCES)`.
Udokumentuj w README wybraną interpretację „dwóch kolejnych dni”.

**Okno z dostępnością.** Dla każdej ładowarki siatka slotów 30-minutowych (start co 30 min, tak jak dane o energii) wolny/zajęty na zakres okna.
Sumy prefiksowe udziału czystej energii → średnia okna w O(1). Sprawdź wszystkie pary (ładowarka, start), start nie w przeszłości.
Zwróć: `ideal` (najlepsze okno, czyli to samo co zwykłe najlepsze okno, z informacją, czy jakakolwiek ładowarka jest wolna),
`bestAvailable` (najlepsze wolne na pełny czas) i `idealShorter` (najdłuższy wolny fragment w idealnym oknie, o długości w pełnych godzinach).

**Plan z przerwami (opcjonalnie).** Złożoność liniowa względem wejścia (H ≤ 6, P ≤ 3 to stałe). Zaimplementowano prostsze DP O(T·C + T·H²·P) (bez kolejki monotonicznej, bo bloki mają najwyżej 6 h); opis z kolejką poniżej to możliwa optymalizacja. Części planu startują o pełnych godzinach (siatka godzinowa), a przejście między ładowarkami jest możliwe tylko w jednym mieście.
T = liczba godzin do `readyBy`, C = liczba ładowarek, H = godziny ładowania, P = maks. liczba części.

1. `score[t]` = średni udział czystej energii w godzinie t (wybrane źródła), `pre[]` = sumy prefiksowe.
2. `reach[s]` = najdalszy koniec bloku startującego w s, wolnego w całości na JEDNEJ ładowarce
   (`run_c[t] = free_c[t] ? 1 + run_c[t+1] : 0` liczone od końca, `reach[s] = s + max_c run_c[s]`), O(T·C).
   `reach` jest niemalejące, więc dla końca bloku u dopuszczalne starty tworzą przedział `[lo(u), u-1]`, a `lo(u)` rośnie z u.
3. DP po blokach: `f[t][k][p]` = najlepszy wynik do godziny t, k naładowanych godzin, p części.
   - przerwa: `f[t+1][k][p] ← f[t][k][p]`,
   - blok [s, u): `f[u][k'][p+1] = pre[u] − kara + max_s (f[s][k'−(u−s)][p] − pre[s])`.
   Poprzednicy (s, k'−(u−s)) leżą na przekątnej `d = u − k'` (stałe d), a przedział s przesuwa się monotonicznie
   → maksimum z kolejki monotonicznej (sliding window maximum) per (d, p), amortyzowane O(1) na stan.
4. Rozróżnienie kary „przerwa” i „zmiana ładowarki” (blok zaraz po bloku): dodatkowa flaga w stanie (×2, bez zmiany złożoności).
5. Odtworzenie planu: wskaźniki na poprzednika, pamięć O(T·H·P). Ładowarkę dla każdego bloku wybierz na końcu
   (dowolna ładowarka c z `s + run_c[s] ≥ u`).
6. Testy: porównanie wyniku z brute force na małych losowych danych (property-based).

Zwróć 2–3 warianty: ciągły (p = 1), z przerwą, ze zmianą ładowarki (jeśli różne od siebie).
To samo `reach` daje okno z dostępnością w O(T·C + T): start s jest dopuszczalny dla H godzin, gdy `reach[s] ≥ s + H`.

**Rezerwacja.** Start co 30 minut (pełna lub połówkowa godzina), długość 1–6 pełnych godzin, start > teraz i nie później niż 31 dni od teraz (`TOO_FAR`). Kolizję wykrywa constraint w bazie;
błąd Postgresa o naruszeniu exclusion constraint mapuj na 409.

**Cache.** Odpowiedź Carbon API w pamięci do najbliższej pełnej lub połówkowej godziny (+1 min).
`dataVersion` = hash znormalizowanych slotów. Cache za interfejsem, żeby dało się podmienić na Redis.

- **Single-flight:** gdy cache wygasa, równoczesne requesty czekają na jedno wywołanie Carbon API, a nie wysyłają każdy swoje.
- **Okna bez dostępności:** przy zmianie `dataVersion` od razu przelicz wszystkie długości 1–6 h dla domyślnych źródeł
  (6 przebiegów O(T)). Request = odczyt z mapy w O(1). Inne zestawy źródeł (maks. 31 × 6) liczone przy pierwszym użyciu i zapamiętane.
- **Okna z dostępnością:** zależą też od rezerwacji → klucz `(dataVersion, reservationsVersion, parametry)`;
  `reservationsVersion` rośnie przy każdym utworzeniu i anulowaniu rezerwacji. Liczone leniwie.
- **Plan z przerwami:** `readyBy` ma wiele wartości → LRU z limitem wpisów (np. 500), żeby pamięć nie rosła bez końca.
- **Ochrona przed nadmiarem wywołań:** `express-rate-limit` na `/api` (osobny, ostrzejszy limit na `POST /api/reservations`),
  `ETag`/`304`, nagłówek `Cache-Control: max-age` do następnego slotu dla danych energii.
- Cache jest w pamięci jednej instancji; przy kilku instancjach podmieniamy na Redis (opisz w README).

---

## 7. Frontend

Jedna strona z trzema sekcjami (lub zakładkami): **Miks**, **Okno ładowania**, **Rezerwacje**.

1. **Miks na 3 dni** — karty dni z `cleanShare` i odznaką „Najczystszy dzień” + poziomy skumulowany wykres słupkowy (dzień = pasek, segmenty = źródła). Kolory: odcienie zieleni dla czystych źródeł, szarości/brązy dla gazu i węgla. Ostrzeżenie przy `complete: false`.
2. **Statystyki źródeł** — chipy wyboru źródeł; wykres liniowy dla 3 dni: % miksu (linia ciągła) i % czystej energii (przerywana), pionowe linie między dniami, luki w danych jako przerwy (`connectNulls={false}`). Tooltip: godzina w wybranej strefie i obie wartości dla każdego źródła. Pod wykresem: średnia, maksimum i minimum z godzinami.
3. **Okno ładowania** — wybór 1–6 h i (opcjonalnie) źródeł. Wynik: start, koniec, `cleanShare`, porównanie „od teraz” i „najgorsze okno”. Wykres kontekstu ±6 h z oknem zaznaczonym tłem (`ReferenceArea`); przy wariancie z dostępnością idealne okno zaznaczone przerywaną ramką. Przycisk **„Zarezerwuj to okno”** wypełnia formularz rezerwacji.
4. **Rezerwacje** — formularz (ładowarka, data, godzina startu co 30 min, 1–6 h); zajęte ładowarki w wybranym terminie wyszarzone; lista moich rezerwacji z anulowaniem (optimistic update); kalendarz FullCalendar z zajętymi terminami wszystkich ładowarek, moje wyróżnione.
5. **Komunikaty** — mapowanie `code` → tekst PL/EN; przy 409 pokaż podpowiedzi z `details.suggestions` jako klikalne przyciski.
6. **Strefa czasowa** — domyślnie `Europe/London`, przełącznik: lokalna przeglądarki, UTC. Zapamiętana w localStorage.
7. **Interfejs** — tryb jasny/ciemny, PL/EN, responsywny układ, skeletony przy ładowaniu, komunikat „Budzę serwer…” gdy pierwszy request trwa długo (darmowy plan Render usypia backend).
8. **Pamięć** — ostatnie parametry wyszukiwania okna w localStorage; TanStack Query ze `staleTime` do następnego slotu 30-min.

---

## 8. Testy

Najważniejsze do przetestowania (uzasadnij to w README): algorytmy i reguły rezerwacji, bo tam są błędy brzegowe.

Backend (Vitest):
- miks: średnie, `cleanShare`, podział dni wg daty UK, niepełny dzień, dzień zmiany czasu,
- `findBestWindow`: okno przez północ, luka w danych, remis, za mało danych, metryka dla wybranych źródeł,
- `shareOfClean`: suma 0 → `null`, źródła nieczyste,
- okno z dostępnością: idealne wolne, idealne zajęte, częściowo wolne (`idealShorter`),
- plan z przerwami (jeśli robiony): kary, limit części, `readyBy`,
- walidacja rezerwacji: przeszłość, start poza siatką 30 min, 0 h i 7 h,
- integracyjnie (Supertest): 201, 409 przy nakładaniu, 204 przy anulowaniu cudzej → 404, mapowanie błędów, `ETag`/`304`, klient Carbon API zamockowany.

Test kolizji na prawdziwej bazie (constraint) uruchamiany, gdy jest `TEST_DATABASE_URL`, w CI pomijany lub z Postgresem jako service.

Frontend (Vitest + RTL):
- formularz okna: walidacja 1–6 h, wyświetlenie wyniku,
- formularz rezerwacji: komunikat i podpowiedzi przy 409,
- lista rezerwacji: anulowanie,
- formatowanie czasu w różnych strefach.

---

## 9. Wdrożenie na Render

- Baza: Neon (zadanie wymaga bazy w chmurze; darmowy Postgres na Render wygasa, Neon nie).
- Backend: Web Service, `rootDir: apps/backend`. Migracje uruchamiane w `startCommand`, bo `preDeployCommand` nie jest dostępny w darmowym planie.
- Frontend: Static Site, `rootDir: apps/frontend`, rewrite SPA `/*` → `/index.html`. `VITE_API_URL` jest wbudowywany przy buildzie.
- CORS: backend przepuszcza tylko `CORS_ORIGIN` (adres frontendu).

`render.yaml` (punkt wyjścia, sprawdź z aktualną dokumentacją Blueprint):

```yaml
services:
  - type: web
    name: ev-charging-api
    runtime: node
    plan: free
    rootDir: apps/backend
    buildCommand: npm ci && npm run build
    startCommand: npx prisma migrate deploy && node dist/server.js   # od Etapu 3; wcześniej: node dist/server.js
    healthCheckPath: /health
    envVars:
      - key: NODE_VERSION
        value: "22"
      - key: DATABASE_URL
        sync: false
      - key: DIRECT_URL
        sync: false
      - key: CORS_ORIGIN
        sync: false

  - type: web
    name: ev-charging-web
    runtime: static
    rootDir: apps/frontend
    buildCommand: npm ci && npm run build
    staticPublishPath: ./dist
    routes:
      - type: rewrite
        source: /*
        destination: /index.html
    envVars:
      - key: VITE_API_URL
        sync: false
```

Seed uruchamiany ręcznie raz (`npm run db:seed`) albo idempotentnie (upsert po `code`) przy starcie.

`.env.example` w obu aplikacjach z listą zmiennych. Żadnych sekretów w repo.

---

## 10. Kolejność prac i commitów

Zasady:
- Conventional Commits, wiadomości po angielsku, jeden commit = jedna logiczna zmiana.
- **Każda funkcja to para commitów:** najpierw `feat` (sama funkcjonalność), zaraz po nim `test` z testami
  **i obsługą błędów** tej funkcji (walidacja wejścia, błędy domenowe, błędy zewnętrznego API, stany błędów w UI).
  Nie przechodzimy do następnej funkcji, dopóki para nie jest skończona. Żadnego zbiorczego testowania na końcu.
- Przed każdym commitem: projekt się buduje, lint i wszystkie dotychczasowe testy przechodzą.
- Nie zmieniaj dat commitów, nie przepisuj historii.
- Po każdym commicie zatrzymaj się, krótko podsumuj zmiany i poczekaj na „dalej”.
- Kroki oznaczone **RĘCZNIE** wykonuje użytkownik; rozpisz je dokładnie, klik po kliku.

### Etap 0 — szkielet
1. `chore: init repository structure (docs, apps/backend, apps/frontend)`
2. `chore(backend): setup Express, TypeScript, ESLint, Vitest, config validation, /health`
3. `chore(frontend): setup Vite, React, TypeScript, ESLint, Vitest`
4. `ci: add GitHub Actions for lint and tests`

### Etap 1 — pierwsza wersja online (bez bazy)
5. `feat(backend): fetch Carbon Intensity data and expose 3-day energy mix`
6. `test(backend): energy mix tests and error handling (API down, invalid response, incomplete day, DST)`
7. `feat(frontend): display 3-day energy mix`
8. `test(frontend): energy mix view tests and loading/error states`
9. `chore: add render.yaml (backend web service without database, static frontend), CORS and env examples`
10. **RĘCZNIE — wdrożenie na Render:** Blueprint z `render.yaml`, najpierw backend, potem `VITE_API_URL` frontendu
    = adres backendu, potem `CORS_ORIGIN` backendu = adres frontendu. Sprawdzenie `/health` i strony.
    Od tej chwili każdy push na `main` wdraża się automatycznie.
11. `fix: …` — poprawki po pierwszym wdrożeniu, jeśli będą potrzebne.

### Etap 2 — okno ładowania
12. `feat(backend): best charging window with selectable sources and ±6h context`
13. `test(backend): window tests (midnight, gaps, ties, not enough data) and error handling`
14. `feat(backend): energy intervals with share of clean energy`
15. `test(backend): intervals tests (zero clean sum, non-clean sources) and error handling`
16. `feat(backend): cache with data version, single-flight, precomputed windows, ETag/304, rate limit`
17. `test(backend): cache tests (invalidation, single-flight, 304, rate limit responses)`
18. `feat(frontend): charging window form, result and context chart`
19. `test(frontend): window form tests, validation and error messages`

### Etap 3 — baza i rezerwacje
20. **RĘCZNIE — Neon:** utworzenie projektu, skopiowanie adresów (pooled i direct), dodanie `DATABASE_URL`
    i `DIRECT_URL` na Render.
21. `feat(db): Prisma schema, migrations with exclusion constraint, charger seed; migrations in Render start command`
22. `test(db): constraint tests (overlap rejected, adjacent allowed, other charger allowed) and DB error mapping`
23. `feat(backend): chargers endpoint`
24. `test(backend): chargers endpoint tests and error handling`
25. `feat(backend): reservations create, list, cancel and calendar`
26. `test(backend): reservation tests (past, non-full hour, 0h/7h, 409 conflict, cancel foreign → 404)`
27. `feat(backend): suggest free slots on conflict`
28. `test(backend): suggestion tests and error handling`
29. `feat(frontend): reservation form and my reservations list`
30. `test(frontend): reservation form tests, 409 message with suggestions, cancel`
31. `feat(frontend): reservations calendar view`
32. `test(frontend): calendar tests and empty/error states`

### Etap 4 — dodatki
33. `feat(frontend): source statistics line chart with tooltip and summary`
34. `test(frontend): statistics tests (null gaps, non-clean sources)`
35. `feat(frontend): book this window shortcut`
36. `test(frontend): shortcut prefill tests`
37. `feat(backend): best window with charger availability (reach, O(T·C + T))`
38. `test(backend): availability tests (ideal free, ideal taken, idealShorter) + brute-force comparison`
39. `feat(frontend): availability trade-offs and ideal vs available window`
40. `test(frontend): trade-off view tests and error states`
41. `feat(frontend): time zone switcher (UK default)`
42. `test(frontend): time formatting tests across zones and DST`
43. `feat(frontend): dark mode, PL/EN, responsive layout, skeletons, server wake-up notice`
44. `test(frontend): i18n error code mapping and theme tests`

### Etap 5 — opcjonalnie
45. `feat(backend): charging plan with breaks and charger changes (O(T·C + T·H·P))`
46. `test(backend): plan tests + property-based comparison with brute force, error handling`
47. `feat(backend): multi-part reservation plans in one transaction`
48. `test(backend): plan reservation tests (all-or-nothing, cancel whole plan)`
49. `feat(frontend): compare charging plan variants`
50. `test(frontend): plan variants view tests`

### Etap 6 — finał
51. `docs: README with setup, decisions, tests rationale and extras`

---

## 11. README — co musi zawierać

- link do wdrożonej aplikacji (frontend i API),
- uruchomienie lokalne obu aplikacji (Node 22, zmienne z `.env.example`, migracje, seed),
- architektura w kilku zdaniach + struktura katalogów,
- najważniejsze decyzje i powody: constraint w bazie zamiast sprawdzania w kodzie, UTC wszędzie i dni wg daty UK, start rezerwacji co 30 min przy długości w pełnych godzinach (decyzja autora), interpretacja „dwóch kolejnych dni”, brak interpolacji luk, cache z wersją danych, anonimowy `userId` zamiast logowania, Render + Neon,
- co jest testowane i dlaczego,
- lista dodatków ponad wymagania,
- znane ograniczenia (usypianie backendu na darmowym Render, brak prawdziwego logowania).
