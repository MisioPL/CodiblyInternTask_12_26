# EV Charging Planner

Aplikacja dla kierowcy auta elektrycznego (zadanie rekrutacyjne Codibly IT Academy 26/27). Pokazuje miks energetyczny Wielkiej Brytanii na trzy dni, wskazuje najczystsze okno ładowania (1–6 h) i pozwala rezerwować ładowarki (też plan z przerwami) bez ryzyka podwójnej rezerwacji, anonimowo albo z kontem. Przykładowe ładowarki stoją w trzech miastach UK (po 4 w Londynie, Manchesterze i Edynburgu), bo dane o energii dotyczą Wielkiej Brytanii.

## Wdrożenie

- Aplikacja: https://ev-charging-web.onrender.com
- API: https://ev-charging-api-9kbu.onrender.com (`/health`, `/api/energy/mix`)

Obie części działają na darmowych planach (Render, Neon), które usypiają się po bezczynności. Pierwsze wejście po przerwie może trwać około minuty (usypia backend, a potem baza). Strona pokazuje wtedy komunikat „Budzę serwer…”, a dane pojawiają się po wybudzeniu. To ograniczenie hostingu, nie błąd aplikacji.

## Użycie narzędzi AI

Aplikację zbudowałem z pomocą Claude Code (Anthropic). Specyfikację, kolejność prac i wszystkie decyzje produktowe (opisane niżej) ustalałem sam. Asystent pisał kod i testy według tej specyfikacji, krok po kroku, a każdy krok przeglądałem, uruchamiałem i commitowałem sam. Historia git pokazuje kolejne kroki, każdy z kodem i testami.

## Uruchomienie lokalne

Wymagania: Node.js 22, Docker (tylko do testów bazodanowych), konto Neon lub własny Postgres.

```bash
# backend
cd apps/backend
cp .env.example .env        # uzupełnij DATABASE_URL i DIRECT_URL (serwer sam wczytuje .env)
npm ci
npm run db:migrate          # prisma migrate deploy
npm run db:seed             # 12 ładowarek (po 4 w Londynie, Manchesterze i Edynburgu), można powtarzać
npm run dev                 # http://localhost:3001

# frontend (drugi terminal)
cd apps/frontend
cp .env.example .env        # VITE_API_URL=http://localhost:3001
npm ci
npm run dev                 # http://localhost:5173
```

Bez konta Neon można użyć lokalnego Postgresa z `docker-compose.yml` (z katalogu głównego: `docker compose up -d --wait`) i wpisać w `apps/backend/.env` `DATABASE_URL` oraz `DIRECT_URL` jako `postgresql://ev:ev@localhost:5433/ev_test` (bez `sslmode`). Ta baza trzyma dane w pamięci (znikają po restarcie kontenera) i jest ta sama, której używają testy, więc testy czyszczą w niej dane; do trwałej pracy lepszy jest własny Postgres albo Neon.

### Zmienne środowiskowe

| Zmienna | Gdzie | Opis |
| --- | --- | --- |
| `DATABASE_URL` | backend | połączenie przez pooler Neon (host z `-pooler`), używane przez aplikację |
| `DIRECT_URL` | backend | połączenie bezpośrednie, używane przez migracje Prisma |
| `CORS_ORIGIN` | backend | adres frontendu dopuszczony przez CORS (wymagany) |
| `CARBON_API_BASE_URL` | backend | domyślnie `https://api.carbonintensity.org.uk` |
| `TRUST_PROXY` | backend | liczba proxy przed aplikacją; na Render `1`, lokalnie `0` |
| `RATE_LIMIT_PER_MINUTE` | backend | limit zapytań na `/api` (domyślnie 120) |
| `RESERVATION_RATE_LIMIT_PER_MINUTE` | backend | ostrzejszy limit na tworzenie rezerwacji, wspólny dla `POST /api/reservations` i `POST /api/reservation-plans` (domyślnie 10) |
| `AUTH_RATE_LIMIT_PER_MINUTE` | backend | limit prób rejestracji i logowania na klienta (domyślnie 10) |
| `ANONYMOUS_RATE_LIMIT_PER_MINUTE` | backend | limit wydawania tokenów anonimowych na klienta, liczony osobno od logowania i luźniejszy, bo wiele przeglądarek może wychodzić z jednego adresu (domyślnie 60) |
| `SESSION_SECRET` | backend | co najmniej 32 losowe znaki, podpisują sesje kont. **Wymagany, gdy `NODE_ENV=production`** (`render.yaml` ustawia to jawnie, a sam sekret generuje); lokalnie jest wartość deweloperska |
| `VITE_API_URL` | frontend | adres API, wstawiany podczas budowania |
| `TEST_DATABASE_URL` | testy backendu | lokalny Postgres z `docker-compose.yml` |

Pliki `.env` są w `.gitignore`; w repozytorium jest tylko `.env.example`.

### Testy

```bash
docker compose up -d --wait     # Postgres 17 na porcie 5433, tylko do testów
cd apps/backend  && npm test    # lint: npm run lint, typy: npm run typecheck, format: npm run format
cd apps/frontend && npm test
```

`npm test` w backendzie **wymaga działającej bazy** (patrz niżej, dlaczego). CI (GitHub Actions) uruchamia lint, sprawdzenie formatu (Prettier), typy, testy i build obu aplikacji, z usługą Postgres dla backendu. Render buduje i uruchamia usługi według `render.yaml`, a przy starcie backendu wykonuje `prisma migrate deploy` i seed ładowarek (idempotentny, dodaje brakujące wiersze i nie rusza rezerwacji).

## Architektura

Monorepo z dwiema niezależnymi aplikacjami:

```
apps/backend    Node 22, TypeScript, Express 5, Zod, Prisma (adapter pg), Neon
  src/modules/energy        dane z Carbon Intensity API, miks dzienny, sloty 30 min, cache
  src/modules/windows       najlepsze okno i okno z dostępnością ładowarek
  src/modules/plans         plan z przerwami: warianty ciągły / z przerwami / ze zmianą ładowarki
  src/modules/reservations  rezerwacje i plany rezerwacji, kalendarz zajętości, podpowiedzi przy kolizji
  src/modules/chargers      lista ładowarek (kod, nazwa, miasto, lokalizacja)
  src/modules/accounts      konta: login i hasło, podpisane sesje
  src/shared                cache z single-flight, czas, błędy
  prisma/                   schema i migracje (część constraintów w SQL)
apps/frontend   React 19, Vite, TanStack Query, Recharts, FullCalendar
shared/          wartości, w których backend i frontend muszą się zgadzać (domain.json)
```

Moduły backendu mają warstwy router → serwis → repozytorium. Logika wyszukiwania okien to czyste funkcje, bez dostępu do bazy i zegara, więc da się je sprawdzić testami własności.

### API

| Metoda i ścieżka | Opis |
| --- | --- |
| `GET /health` | health check |
| `GET /api/energy/mix` | 3 dni (dziś, jutro, pojutrze wg daty UK): miks, udział czystej energii, `complete` |
| `GET /api/energy/intervals` | sloty 30-minutowe z udziałem każdego źródła |
| `GET /api/charging-window?hours=3&sources=wind,solar` | najlepsze okno + kontekst ±6 h + porównanie + `ties` (pozostałe okna o takim samym udziale, do 5) |
| `GET /api/charging-window/available?hours=3&sources=…` | okno z dostępnością: idealne, najlepsze wolne, krótszy wolny fragment |
| `GET /api/charging-plan?hours=4&readyBy=…&from=…&city=…&maxParts=3&sources=…` | plan z przerwami (opcjonalnie od danej chwili `from`, do `readyBy`, tylko w jednym mieście `city`; nieznane miasto to 422 `UNKNOWN_CITY`): do 3 wariantów (ciągły, z przerwami na jednej ładowarce, z przerwami i zmianą ładowarki w obrębie miasta), każdy tylko jeśli czystszy od prostszych |
| `GET /api/chargers` | ładowarki |
| `POST /api/accounts` | `{ login, password }`: zakłada konto i przejmuje rezerwacje tej przeglądarki (jej anonimowy token w `Authorization`), zwraca sesję |
| `POST /api/accounts/anonymous` | wydaje przeglądarce bez konta podpisany token anonimowy z identyfikatorem wylosowanym przez serwer (ważny 365 dni) |
| `POST /api/accounts/login` | `{ login, password }`: zwraca sesję (`token`) |
| `GET /api/accounts/me` | konto, na które działa to żądanie, albo `null` |
| `GET /api/reservations` | moje rezerwacje, stronami (`?limit=1..100`, domyślnie 50, i `offset`); odpowiedź ma `total`, a każda część planu numer `plan: { part, total }` liczony po całym planie; strona, `total` i numery części są czytane z jednej migawki bazy (transakcja `repeatable read`), więc zgadzają się ze sobą także podczas zmian (zawsze `Authorization: Bearer …`: sesja konta albo token anonimowy; bez niego 401) |
| `GET /api/reservations/calendar?from&to` | zajęte terminy wszystkich ładowarek (cudze anonimowe, moje z `mine: true`) |
| `POST /api/reservations` | `{ chargerId, start, hours }` |
| `POST /api/reservation-plans` | `{ parts: [{ chargerId, start, hours }, …] }` (2–3 części): wszystkie części w jednej transakcji albo żadna |
| `DELETE /api/reservations/:id` | anulowanie własnej rezerwacji, która jeszcze się nie zaczęła (`422 ALREADY_STARTED` dla trwającej i minionej); część planu usuwa jego części, które jeszcze się nie zaczęły; sprawdzenie i usunięcie to jeden krok w transakcji |

Wszystkie czasy w API i bazie są w UTC (ISO 8601); frontend tylko formatuje. Błędy mają jeden format `{ code, message, details? }`, a frontend tłumaczy je po `code`. Frontend sprawdza też kształt każdej odpowiedzi schematem Zod (typy aplikacji wynikają z tych schematów), a odpowiedź o nieoczekiwanym kształcie (albo niebędąca JSON-em) to błąd `INVALID_RESPONSE`; daty w odpowiedziach sprawdzam tylko jako teksty w kształcie ISO, a nie jako istniejące daty kalendarzowe. Odczyty ponawiają się do dwóch razy tylko przy zerwanym połączeniu i błędach serwera (5xx); odmowy (4xx), zła odpowiedź i `TIMEOUT` nie są powtarzane, bo tylko by się powtórzyły. Procenty mają przecinek po polsku i kropkę po angielsku. Zapytanie bez odpowiedzi serwera przez 2 minuty kończy się błędem `TIMEOUT` (limit jest dłuższy niż minuta, którą potrzebuje uśpiony darmowy hosting, więc pierwsze wolne zapytanie jeszcze działa). Kody: 400 `VALIDATION_ERROR`, 404 `NOT_FOUND`, 401 `MISSING_SESSION` / `INVALID_CREDENTIALS` / `INVALID_SESSION`, 409 `SLOT_TAKEN` (z podpowiedziami; przy planie `details.parts` wskazuje zajęte części) / `LOGIN_TAKEN` / `BROWSER_ALREADY_LINKED`, 422 `UNKNOWN_CHARGER` (ładowarka z ciała zapytania nie istnieje) / `UNKNOWN_CITY` (plan w mieście bez ładowarek) / `IN_PAST` / `TOO_FAR` / `TOO_MANY_RESERVATIONS` / `NOT_ENOUGH_DATA` / `INVALID_PLAN`, 413 `PAYLOAD_TOO_LARGE`, 415 `UNSUPPORTED_MEDIA_TYPE`, 429 `RATE_LIMITED` / `LOGIN_LOCKED`, 502 `UPSTREAM_ERROR`.

## Decyzje projektowe

Nie miałem możliwości dopytać klienta, więc część decyzji podjąłem sam. Zebrane tutaj, żeby były widoczne i łatwe do zmiany.

**Decyzje o zachowaniu aplikacji (moje, bez kontaktu z klientem):**

- **Start rezerwacji co 30 minut, długość w pełnych godzinach.** Zadanie mówi o pełnych godzinach, ale dane są w slotach 30-minutowych, więc pozwoliłem zaczynać o :00 i :30. Długość nadal wynosi 1–6 pełnych godzin. **Ryzyko:** ładowarka może zostać z 30-minutową luką, której nikt nie zarezerwuje. W normalnej sytuacji uzgodniłbym to z klientem; tu świadomie przyjąłem to ryzyko, bo dzięki temu najlepsze okno (które często zaczyna się o :30) da się zarezerwować dokładnie.
- **Limit 31 dni do przodu** (`TOO_FAR`, 422). Chroni bazę przed bezsensownymi rezerwacjami na odległe daty. Dotyczy też terminu „gotowe do” w planie z przerwami (poza zakresem serwer odpowiada `TOO_FAR`, a pole daty go nie przyjmuje). Formularz rezerwacji wyłącza godziny, które już minęły lub są za daleko, więc przeszłości nie da się wybrać; serwer i tak odrzuca ją jako `IN_PAST`. „Zarezerwuj to okno” wypełnia formularz i przenosi wykres Gantta oraz kalendarz na dzień tego okna.
- **Limit 10 rezerwacji, które się jeszcze nie skończyły** na jedną tożsamość (`TOO_MANY_RESERVATIONS`, 422; części planu liczą się osobno, a plan, który by go przekroczył, nie zapisuje żadnej części). Chroni przed tym, żeby jedna przeglądarka (albo pomyłka) zajęła wiele ładowarek na 31 dni; nie jest ochroną przed nadużyciem. Zliczanie i zapis to jeden krok w transakcji z blokadą per użytkownik, więc równoległe żądania nie przekroczą limitu. **Ograniczenie:** tożsamość anonimowa jest darmowa, więc limit nie powstrzyma kogoś, kto świadomie zakłada wiele tożsamości; to ogranicza dopiero limit żądań na IP.
- **Rezerwacja poza zakresem prognozy jest możliwa, ale wymaga potwierdzenia.** Prognoza obejmuje ok. 3 dni. Dalszy termin da się zarezerwować po zaznaczeniu pola „Rozumiem i chcę zarezerwować mimo to” i przeczytaniu ostrzeżenia, że nie wiemy, jak czysta będzie wtedy energia. To wymaganie interfejsu; API przyjmuje taką rezerwację (do limitu 31 dni).
- **Początek wyszukiwania jest jeden dla wszystkich.** Okno, porównanie „start od teraz”, okno z dostępnością ładowarek i plan zaczynają od najbliższego pełnego slotu 30-minutowego (`ceilToSlot(teraz)`: 14:10 → 14:30, 14:30 → 14:30, 14:31 → 15:00, 23:40 → północ następnego dnia) i szukają do końca prognozy, razem z dzisiejszym dniem; nic nie jest odcinane po dacie. Wcześniej szukałem tylko w „dwóch kolejnych dniach” (jutro i pojutrze wg daty UK); zmieniłem to na ten zakres. Wynik zależy więc od chwili, więc cache okien jest ważny dla jednej wersji danych **i** jednego początku (nowy początek, czyli co pół godziny, go opróżnia). „Start od teraz” zostaje w odpowiedzi jako punkt odniesienia („tyle bym miał, gdybym wystartował od razu”) i bywa równy najlepszemu oknu. `searchRange.complete` znaczy: prognoza ma każdy slot od początku wyszukiwania do końca swojego ostatniego dnia, bez dziur. Plan kończy tam, gdzie prognoza (tak samo jak okno, a wcześniej, jeśli kierowca poda „gotowe do”, zaokrąglone w dół do 30 minut). Test pilnuje, że wszystkie wyszukiwania zaczynają w tym samym slocie.
- **Najlepsze okno maksymalizuje łączny udział wybranych źródeł.** Domyślnie zaznaczone są wszystkie czyste źródła; formularz mówi to wprost i ma przyciski „Zaznacz wszystkie” i „Wyczyść”. Gdy kilka okien daje dokładnie taki sam udział (równa suma co do 0,1 pkt proc.), pokazuję je wszystkie (do 5, od najwcześniejszego), każde z własnym przyciskiem rezerwacji. Okna przesunięte o pół godziny w płaskim fragmencie prognozy też liczą się jako remis.
- **Rezerwacja z podglądem i bez nakładania.** W formularzu pod każdą ładowarką jest jej wykres wybranego dnia, a wybrany termin rysuje się na nim jako podgląd, na czerwono tam, gdzie nachodzi na inną rezerwację. Zajętą ładowarkę da się wybrać, żeby to zobaczyć, ale przycisk „Zarezerwuj” jest wtedy zablokowany, a ostrzeżenie pojawia się pod nim. Po udanej rezerwacji żadna ładowarka nie jest zaznaczona ani podświetlona. To samo dotyczy części planu: planu z nakładającą się częścią nie da się zarezerwować.
- **Potwierdzenie każdej zmiany rezerwacji.** Rezerwacja (pojedyncza i plan) oraz anulowanie (z listy i z kalendarza, także całego planu) pytają o zgodę w oknie modalnym dostępnym z klawiatury i dla czytników ekranu: fokus na bezpiecznej odpowiedzi, `Escape` znaczy „nie”, a `Tab` krąży po wszystkim, co może przyjąć fokus w oknie (przyciski, pola, linki).
- **Nagłówki bezpieczeństwa.** API wysyła je przez `helmet` (CSP `default-src 'none'` i `frame-ancestors 'none'`, `nosniff`, HSTS, `Referrer-Policy: no-referrer`), a polityka zasobów pozwala frontendowi z innego adresu czytać odpowiedzi. Strona statyczna dostaje własne nagłówki z `render.yaml` (`X-Frame-Options`, `nosniff`, `Referrer-Policy`) oraz **`Content-Security-Policy`**: domyślnie nic (`default-src 'none'`), skrypty tylko własne (bez inline i `eval`), połączenia tylko do siebie i do adresu API, brak ramek, wtyczek i cudzych formularzy. Style inline i czcionka ikon kalendarza osadzona jako `data:` są dozwolone, bo kalendarz i wykresy ustawiają je ze skryptu. Politykę sprawdziłem w przeglądarce na zbudowanej aplikacji (wykresy, kalendarz, szukanie okna, rezerwacja i anulowanie bez naruszeń), a test pilnuje jej kształtu w `render.yaml`. **Uwaga przy zmianie adresu API:** ma on w polityce wpisany adres usługi (`connect-src`), a `VITE_API_URL` strony statycznej jest ustawiony w tym samym `render.yaml` (to nie sekret); test sprawdza, że oba adresy są identyczne, więc rozjazd (który zablokowałby w przeglądarce wszystkie zapytania) nie przejdzie CI.
- **Wykresy mają tekstowy odpowiednik.** Wszystkie trzy wykresy (miks, wykres wokół okna i statystyki źródeł) są dla czytnika ekranu obrazkami, więc obok każdego jest ukryta wizualnie tabela z tymi samymi liczbami (dzień × paliwo; przedział × udział czystej energii z zaznaczeniem, które wchodzą w wybrane okno; przedział × udział wybranych źródeł). Po „Zarezerwuj to okno” strona przewija się do formularza, a fokus trafia do jego pierwszego pola, żeby użytkownik klawiatury i czytnika ekranu wiedział, że formularz się wypełnił.
- **Układ i dostępność.** Sekcja „Plan z przerwami” jest widoczna od razu (można wybrać miasto, termin i liczbę części), a same plany pojawiają się dopiero po znalezieniu okna, bo biorą z niego godziny i źródła; na wykresie każdej części planu jest tylko używana ładowarka. Sekcje „Plan z przerwami”, „Rezerwacja ładowarki”, „Moje rezerwacje”, „Zajętość ładowarek”, „Kalendarz” i „Statystyki” składają się jak grupy na liście czatów (przycisk w nagłówku z `aria-expanded`); formularz i plan zachowują wpisane dane, a kalendarz jest rysowany tylko, gdy jest otwarty; zarezerwowanie znalezionego okna otwiera złożony formularz. Godziny w planie wybiera się co 30 minut, jak przy zwykłej rezerwacji. Przycisk kalendarza ma ikonę SVG ukrytą przed czytnikiem i nazwę „Wybierz z kalendarza”. Po rezerwacji, rezerwacji planu i anulowaniu pojawia się komunikat (też dla czytnika ekranu) i to on dostaje fokus, bo przycisk, którego użyto, mógł zniknąć z widoku. Motyw ustawia mały skrypt `public/theme-init.js` jeszcze przed pierwszym rysowaniem (CSP nie dopuszcza skryptów w stronie, więc to osobny plik), a CSS zna też `prefers-color-scheme`, dzięki czemu nie ma błysku jasnego motywu.
- **Zakres widoku: od 30.11.26 do dziś + 31 dni** (wykres Gantta i kalendarz). Dni minione są dozwolone, ale z komunikatem, że to zapis przeszłości; minione godziny w kalendarzu mają szare tło, a minione rezerwacje (moje i cudze) mają osobne, przygaszone kolory. Trwająca rezerwacja ma animowany pasek ładowania (sam CSS, wyłączany przy `prefers-reduced-motion`). Daty wszędzie w formacie `dd.mm.rr`, w polu wpisywanym z klawiatury z przyciskiem kalendarza.

**Decyzje techniczne:**

- **Kolizje pilnuje baza, nie kod.** Constraint `EXCLUDE USING gist (charger_id WITH =, tstzrange(starts_at, ends_at, '[)') WITH &&)` (rozszerzenie `btree_gist`) uniemożliwia nakładanie się terminów tej samej ładowarki także przy równoczesnych żądaniach, czego sprawdzenie w kodzie nie zagwarantuje. Zakres `[)` pozwala na rezerwacje 10–12 i 12–14. Błąd naruszenia constraintu jest mapowany na 409. Do tego `CHECK`-i: start na :00 lub :30, długość w pełnych godzinach, 1–6 h, koniec po początku. Warunek „nie w przeszłości” sprawdza serwis, bo `CHECK` z `now()` nie jest możliwy.
- **UTC wszędzie, dni wg daty UK.** „Dziś” to data w `Europe/London`, a nie w UTC. W dniu zmiany czasu doba ma 46 lub 50 slotów, co uwzględnia logika i testy.
- **Brak interpolacji luk.** Gdy API zwróci mniej slotów, miks liczony jest z tych, które są, z flagą `complete: false` i ostrzeżeniem w UI. Okno przechodzące przez lukę w danych jest pomijane. Uszkodzony slot w odpowiedzi API (zły czas, czas poza siatką pełnych i półgodzin, brak lub powtórzone paliwo, udział poza 0–100) jest pomijany, tak samo drugi slot dla tego samego czasu (zostaje pierwszy), a reszta prognozy działa; udziały są zaokrąglane do 0,1 p.p. raz, przy odczycie odpowiedzi, więc miks dnia i okna liczą na tych samych liczbach; nieznane paliwa są ignorowane. Odpowiedź bez ani jednego poprawnego slotu to błąd.
- **Cache z wersją danych.** Odpowiedź Carbon API jest w pamięci do najbliższej pełnej lub połówkowej godziny (+1 min), z pojedynczym wywołaniem przy wygaśnięciu (single-flight). `dataVersion` to skrót znormalizowanych slotów; służy za `ETag` (odpowiedź `304`) i za klucz, przy którym wyniki najlepszych okien liczone są raz. Cache jest za interfejsem, więc przy kilku instancjach można go podmienić na Redis.
- **Plan z przerwami (etap opcjonalny).** Cały zakres dzielę na sloty po 30 minut i szukam do 3 bloków pełnogodzinnej długości (łącznie tyle godzin, ile chce kierowca) o największym średnim udziale czystej energii, programowaniem dynamicznym w O(T·H²·P), czyli liniowo względem długości prognozy (H ≤ 6 godzin, P ≤ 3 części są stałymi). Wariant jest pokazywany tylko wtedy, gdy jest ściśle czystszy od prostszych, więc użytkownik nie dostaje trzech prawie identycznych propozycji. Zmiana ładowarki w trakcie planu jest możliwa tylko w obrębie jednego miasta, a przy równych wynikach algorytm woli zostać na tej samej ładowarce i mieć mniej części. Części planu mogą zaczynać się o :00 i :30, tak jak zwykła rezerwacja, a ich długość to pełne godziny. Plan może mieć najwyżej 6 godzin łącznie, a jego części nie mogą się nakładać (jedno auto nie ładuje się w dwóch miejscach naraz).
- **Plan rezerwuje się atomowo.** `POST /api/reservation-plans` zapisuje wszystkie części w jednej transakcji: jeśli choć jedna koliduje, nie powstaje żadna, a odpowiedź 409 mówi, które części są zajęte. Części mają wspólny `plan_id`, a anulowanie jednej usuwa cały plan. Jednoczesne rezerwacje tej samej ładowarki mogły się zakleszczyć: ograniczenie wykluczające sprawdza kolizję dopiero po wstawieniu wiersza, więc dwie nachodzące na siebie transakcje czekają na siebie, a Postgres po sekundzie przerywa jedną z nich (użytkownik dostałby 500 zamiast 409). Przed zapisem transakcja zakłada więc blokadę na każdą z ładowarek (`pg_advisory_xact_lock`, zawsze w tej samej kolejności), a druga czeka i dostaje zwykłą odpowiedź „zajęte”. Ten błąd wykrył test równoległych planów na prawdziwej bazie, a rozumowanie, że do niego nie dojdzie, było błędne.
- **Ładowarki w UK, po trzy miasta.** Dane o energii dotyczą Wielkiej Brytanii, więc przykładowe ładowarki to LON-01…04, MAN-01…04 i EDI-01…04. Dawne ładowarki z Polski zostały przemianowane migracją w miejscu (rezerwacje zachowane), a seed (upsert po kodzie) dodaje brakujące ładowarki i przy każdym uruchomieniu przywraca nazwę, miasto i lokalizację istniejących do wartości z kodu. Ta migracja zostaje w historii celowo: Prisma porównuje sumy kontrolne zastosowanych migracji, więc usunięcie jej rozbiłoby bazę, która ją już ma; na świeżej bazie nic nie zmienia. Podpowiedzi „inne wolne ładowarki” zaczynają od tego samego miasta.
- **Dostępność liczona bez cache.** Zależy od rezerwacji, więc wynik byłby nieaktualny po każdej zmianie; odpowiedź ma `Cache-Control: no-store`. Algorytm działa w O(T·C + T): siatka slotów 30-minutowych, długości wolnych odcinków na każdej ładowarce, sumy prefiksowe dla średniej okna w O(1).
- **Rezerwuje się anonimowo albo z kontem.** Bez konta przeglądarka dostaje od serwera **podpisany token anonimowy** (`POST /api/accounts/anonymous`, HMAC jak sesje, ważny 365 dni, trzymany w `localStorage`) i wysyła go w `Authorization: Bearer`. Identyfikator w tokenie losuje serwer, więc klient nie może go sam wybrać ani podstawić cudzego, a założenie konta nie pozwala przejąć cudzych rezerwacji. Token trzymany w `localStorage` jest w zasięgu skryptu na stronie; ogranicza to polityka CSP (tylko własne skrypty) i brak wstrzykiwanego HTML. Wyczyszczenie danych przeglądarki nadal odcina od własnych anonimowych rezerwacji, dlatego jest też konto z loginem i hasłem. Zakładane w przeglądarce **przejmuje jej identyfikator z tokenu**, więc rezerwacje zrobione wcześniej od razu należą do konta i nic nie trzeba przenosić. Hasła są hashowane algorytmem scrypt z losową solą, a nieistniejący login i złe hasło dają tę samą odpowiedź i podobny czas. Logowanie zwraca podpisany (HMAC, `SESSION_SECRET`) token ważny 30 dni; serwer niczego o sesjach nie przechowuje, a wylogowanie to zapomnienie tokenu przez przeglądarkę, która dostaje wtedy nowy token anonimowy, żeby kolejne rezerwacje nie trafiały na konto. Rejestracja i logowanie mają ostry limit prób na klienta, a do tego login, dla którego padło 8 błędnych haseł, jest zamknięty na godzinę (liczoną od pierwszego z nich; poprawne hasło zeruje licznik). Licznik jest per login, więc nie da się zgadywać hasła z wielu adresów, ale ktoś obcy może też zablokować komuś logowanie na godzinę; przy zgadywaniu haseł to świadomy kompromis. Liczniki są w pamięci procesu (restart je zeruje). Hasło ma co najmniej 8 znaków (dowolnych), a formularz prosi, żeby nie używać danych osobowych. **Ograniczenia:** bez e-maila nie ma resetu hasła ani weryfikacji właściciela konta, a tokenu (konta ani anonimowego) nie da się unieważnić na serwerze przed końcem ważności; token leży w `localStorage`, więc skrypt wstrzyknięty na stronę (XSS) mógłby go odczytać. Naturalnym krokiem produkcyjnym byłoby potwierdzanie e-mailem jednorazowym kodem (OTP, jak przy BLIK-u) wraz z resetem hasła; świadomie go tu nie dodałem, bo wymaga serwera pocztowego. Logowanie na innym urządzeniu pokazuje rezerwacje konta, ale rezerwacje zrobione tam wcześniej anonimowo się z nim nie łączą.
- **Własny, lekki mechanizm i18n (PL/EN) zamiast `react-i18next`.** Aplikacja ma ponad 200 krótkich tekstów z prostymi podstawieniami (`{nazwa}`), więc słownik z typowanymi kluczami wystarcza: brak klucza w angielskim to błąd kompilacji, a test sprawdza zgodność placeholderów.
- **Przełącznik strefy czasowej.** Domyślnie `Europe/London`, bo to czas danych; można przełączyć na strefę przeglądarki lub UTC. Zmiana strefy dotyczy tylko wyświetlania i wprowadzania godzin; daty dni miksu zawsze są datami UK. W kalendarzu FullCalendar pracuje w UTC i dostaje „zegarową” godzinę wybranej strefy.

## Testy: co i dlaczego

Testy są warstwowe i najwięcej uwagi dostały tam, gdzie błąd kosztuje najwięcej: w regule „nie można zarezerwować zajętej ładowarki” i w algorytmach wyszukiwania okien. Każdy znaleziony błąd dostawał test regresji.

- **Czyste funkcje** (algorytmy okien i planów, daty, strefy, formatowanie, statystyki, walidacja) mają testy jednostkowe z przypadkami brzegowymi: zmiana czasu, luki w danych, remisy, granice zakresów.
- **Reguły bazy sprawdzam na prawdziwym Postgresie** (Docker lokalnie, usługa w CI), a nie na mocku: ograniczenie ma faktycznie odrzucać nakładające się terminy i złe godziny, a migracje i seed są uruchamiane naprawdę. Dlatego `npm test` w backendzie wymaga bazy.
- **Współbieżność też na prawdziwej bazie:** równoległe plany i rezerwacje tej samej ładowarki muszą skończyć się jednym zapisem i resztą odpowiedzi 409, bez błędu serwera. Te testy wykryły zakleszczenie opisane wyżej.
- **Testy różnicowe:** szybki algorytm porównuję z prostym wyszukiwaniem siłowym. Algorytm okna z ładowarkami ma 1500 losowych przypadków z ustalonym ziarnem (wynik jest powtarzalny, a błąd da się odtworzyć po numerze przypadku), a algorytm planów z przerwami analogiczne porównanie, obok ręcznych testów przypadków brzegowych.
- **Testy API (Supertest)** sprawdzają kody błędów i kształt odpowiedzi dla każdej ścieżki: walidację, limity zapytań, nagłówki cache (`304`), 409 z podpowiedziami i konta (rejestracja, logowanie, wygasłe i sfałszowane sesje).
- **Czas jest wstrzykiwany**, więc testy nie zależą od zegara i strefy maszyny.
- **Frontend (Vitest + React Testing Library)** sprawdza zachowanie widziane oczami użytkownika (elementy wyszukiwane po roli i nazwie dostępnej dla czytników ekranu): formularze i błędy, miasto i wykresy ładowarek, podgląd rezerwacji z nakładaniem, okna potwierdzeń, rezerwację z „zarezerwuj to okno”, ostrzeżenie poza prognozą i limity dat, formatowanie godzin w różnych strefach, przełączniki języka, motywu i strefy, mapowanie kodów błędów, zgodność słowników PL/EN i granicę błędów renderowania (zepsuta sekcja pokazuje komunikat z ponowieniem, a reszta strony działa; błędy poza Reactem, czyli `error` i `unhandledrejection` okna, trafiają do konsoli w jednym formacie, bez zewnętrznego raportowania).
- **Wspólne wartości obu aplikacji** (limity długości ładowania, liczby części planu, wyprzedzenia rezerwacji, krok startu, lista paliw) leżą w `shared/domain.json`. Każda aplikacja trzyma je w swoim kodzie (osobne buildy na Renderze), a test w każdej z nich przypomina o rozjeździe: zmiana wartości w jednym miejscu wymusza zmianę w pozostałych dwóch.
- **CI (GitHub Actions)** uruchamia lint, sprawdzenie formatu (Prettier), typy, testy i build obu aplikacji.

Stan: backend 2396 testów w 52 plikach (w tym 1500 przypadków generowanych z ustalonym ziarnem), frontend 836 testów w 51 plikach.

## Dodatki ponad wymagania

- Wykres statystyk źródła (przełącznik „udział w miksie” / „udział w czystej energii”, jedno na raz; linia dla każdego wybranego źródła i krzywa „Razem”, luki jako przerwy, min/max/średnia dla wyboru, suwak pod wykresem do przesuwania się po wszystkich dniach z okienkiem dat widocznym tylko podczas ruszania suwakiem, opisy punktów zasłaniają legendę).
- Okno ładowania z dostępnością ładowarek: idealne, najlepsze wolne i najdłuższy wolny fragment idealnego okna, z rezerwacją jednym kliknięciem.
- Lista moich rezerwacji pokazuje trzy najbliższe (te, które trwają albo dopiero będą, od najwcześniejszej), a obok jest suwak do przewijania do dalszych i minionych.
- Kalendarz moich rezerwacji (FullCalendar): tylko moje, do trzech jednocześnie obok siebie, reszta pod „+N” w rozwijanym oknie; szczegóły i anulowanie z kalendarza. Zajętość innych jest na wykresie Gantta.
- Plan z przerwami: porównanie wariantów z różnicą w punktach procentowych i rezerwacja całego planu jednym przyciskiem; część planu na liście rezerwacji („część 1 z 2”), „Anuluj plan” usuwa części, które jeszcze się nie zaczęły (zaczętych i minionych nie rusza).
- Wykres Gantta (jeden dzień albo 24 godziny wokół rezerwowanego okna, które jest na środku osi, wiersz na ładowarkę, grupy po mieście, moje rezerwacje wyróżnione, godziny w wybranej strefie, także w dni zmiany czasu). Zrobiony w CSS, bez biblioteki.
- Podpowiedzi przy kolizji (najbliższy wolny termin i inne wolne ładowarki, najpierw z tego samego miasta), klikalne.
- Konta z loginem i hasłem (opcjonalne), przejmujące dotychczasowe rezerwacje przeglądarki.
- Wybór wielu źródeł energii w statystykach (z wykresem każdego i krzywą „Razem”) i w oknie ładowania.
- Wybór strefy czasowej (z przesunięciem UTC), tryb jasny/ciemny, PL/EN, układ responsywny, szkielety ładowania.
- Ograniczanie zapytań, `ETag`/`304`, single-flight cache.

## Znane ograniczenia

- Darmowy Render i Neon usypiają się; pierwsze zapytanie po przerwie jest wolne (opisane wyżej).
- Konta nie mają e-maila, więc nie ma resetu hasła ani weryfikacji właściciela, a sesji nie da się unieważnić przed końcem ważności (patrz „Rezerwuje się anonimowo albo z kontem”).
- Cache jest w pamięci jednej instancji.
- Start co 30 minut może zostawić nierezerwowalną lukę 30 minut.
- Plan z przerwami działa tylko w obrębie jednego miasta.
- Gantt pokazuje jeden dzień naraz; dłuższy zakres jest w kalendarzu FullCalendar.
- Dane prognozy pochodzą z zewnętrznego API; gdy zapytanie się nie powiedzie, serwer ponawia je raz po 0,5 s (tylko przy błędzie sieci, przekroczeniu czasu albo błędzie 5xx dostawcy; odmowy 4xx nie). Jeśli API nadal nie odpowiada, serwer podaje wcześniej pobraną prognozę (dopóki obejmuje dzisiejszy dzień) i próbuje ponownie po minucie; bez takiej prognozy aplikacja pokazuje błąd 502 z przyciskiem ponowienia.
