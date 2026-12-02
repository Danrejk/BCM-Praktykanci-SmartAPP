# Przywitaj Gdańsk

Cyfrowy pomocnik mieszkańca Gdańska, który odpowiada na pytanie: **„Mam trochę wolnego czasu. Co ciekawego mogę dziś zrobić w Gdańsku?”** — w kilka sekund, pisemnie lub przez rozmowę głosową.

---

## Opis rozwiązania i dla kogo jest

Informacje o wydarzeniach w Gdańsku są rozproszone po dziesiątkach stron. Zamiast kolejnej długiej listy ogłoszeń, aplikacja działa jak **biurko z papierowym notesem, telefonem na kablu i mapą**: użytkownik podaje, skąd rusza, ile ma czasu, jaki ma budżet i co lubi, a w zamian dostaje **gotowy, niekolizyjny plan całego dnia** z dojazdem ZTM, przerwami oraz Planem B na deszcz.

Wszystkie propozycje pochodzą wyłącznie z prawdziwych, zweryfikowanych źródeł (zero wymyślania przez AI — brakujące informacje są uczciwie oznaczane jako **„brak danych”**).

**Dla kogo?**
- **Seniorzy 60+ i osoby mniej biegłe cyfrowo** — prosty interfejs (Notes + Telefon), tryby *Duży tekst* i *Wysoki kontrast*, brak przesiadek, wolniejsze tempo dojścia, lokalne darmowe wydarzenia blisko domu.
- **Studenci i osoby z małym budżetem** — filtr od `0 zł`, darmowe wydarzenia oraz parki i miejsca spacerowe.
- **Rodziny z dziećmi** — opcja *Z dziećmi*, informacje o wózkach/windach i szybki Plan B pod dachem na wypadek deszczu.
- **Obcokrajowcy i społeczność regionalna** — pełna obsługa w 4 językach (**polskim, angielskim, ukraińskim i kaszubskim**), w tym rozmowa głosowa i wyszukiwanie mimo polskich źródeł.
- **Osoby ze szczególnymi potrzebami** — informacje o barierach (brak schodów, winda, toaleta, pętla indukcyjna) oraz napisy na żywo podczas rozmowy głosowej.

---

## Jak uruchomić projekt

Wymagane: **Python 3.11+** oraz **Node.js 18+**.  
*(Bazy `backend/gdansk.db` i `backend/places.db` tworzą się i uzupełniają automatycznie w tle przy pierwszym starcie backendu — pierwsze uruchomienie wymaga dostępu do internetu, m.in. do pobrania wydarzeń, miejsc OSM i modelu `fastembed`. Klucze w `.env` są potrzebne wyłącznie do asystenta głosowego ElevenLabs.)*

### 1. Zmienne środowiskowe
```bash
cp .env.example .env
```
Dla działania asystenta głosowego uzupełnij w `.env` wartości `ELEVENLABS_API_KEY` oraz `ELEVENLABS_AGENT_ID` (instrukcja konfiguracji agenta w [`docs/ELEVENLABS_SETUP.md`](docs/ELEVENLABS_SETUP.md)).

### 2. Backend (port `8000`)
```bash
cd backend
python3 -m venv .venv                # Windows: python -m venv .venv
source .venv/bin/activate          # Windows: .\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

### 3. Frontend (port `5173`)
W drugim terminalu:
```bash
cd frontend
npm install
npm run dev
```

Otwórz w przeglądarce: **`http://localhost:5173`**.

*(Opcjonalnie: ręczne odświeżenie bazy wydarzeń — `cd backend && .venv/bin/python -m app.services.data.ingest --days 7`; testy — `cd backend && .venv/bin/pytest -q` oraz `cd frontend && npm test`.)*

---

## Nasze własne funkcjonalności

- **Biurko z Pocztówkami 3D i Telefonem na kablu**  
  *Problem:* przeładowane portale zniechęcają mniej zaawansowanych użytkowników.  
  *Rozwiązanie:* znajoma metafora biurka — plan wypełniasz w Notesie albo mówisz do Słuchawki, a wynik układa się w czytelne pocztówki (po kliknięciu obracają się na kartę szczegółów z barierami i linkiem do źródła). *Dla seniorów i każdego, kto ceni prostotę.*

- **Współpraca Głos ↔ Notes ↔ Mapa + Push-to-Talk**  
  *Problem:* zwykłe boty głosowe często przerywają w połowie zdania i nie pokazują, co zapisały.  
  *Rozwiązanie:* podczas rozmowy przez ElevenLabs asystent na żywo wypełnia rubryki w Notesie, rozpoznaje wiek podany słownie, przybliża punkty na mapie i daje kontrolę przez przycisk *Przytrzymaj i mów* (`Spacja`) oraz napisy na żywo (*Live Captions*). *Dla seniorów, osób niedosłyszących i mówiących w swoim tempie.*

- **4 języki w tym kaszubski (`PL` / `EN` / `UA` / `CSB`)**  
  *Problem:* gdańskie wydarzenia są publikowane niemal wyłącznie po polsku.  
  *Rozwiązanie:* pełne tłumaczenie interfejsu (także na język kaszubski), zmiana języka aplikacji głosem oraz wielojęzyczne wyszukiwanie semantyczne, które rozumie zapytania po angielsku, ukraińsku i kaszubsku. *Dla migrantów, obcokrajowców i społeczności kaszubskiej.*

- **Prawdziwa komunikacja ZTM Gdańsk + 4 tryby transportu i Doradca Trasy**  
  *Problem:* odległość w linii prostej nie mówi, jak realnie dojechać po Gdańsku.  
  *Rozwiązanie:* plan pokazuje konkretne linie tramwajowe i autobusowe ZTM, nazwy przystanków, przesiadki oraz czas wyjścia. Na mapie jednym kliknięciem przełączysz trasę między **ZTM, Pieszo, Rowerem i Autem** (z doliczonym czasem na parkowanie), a Doradca Trasy ostrzeże np. przed jazdą rowerem w deszczu lub zbyt długim spacerem. *Dla osób bez auta, seniorów unikających przesiadek i rowerzystów.*

- **339 stałych miejsc z Gdańska (parki, kawiarnie, muzea)**  
  *Problem:* gdy w danej godzinie nie ma biletowanych imprez, zwykłe wyszukiwarki pokazują „brak wyników”.  
  *Rozwiązanie:* zintegrowaliśmy bazę parków, kawiarni i muzeów z OpenStreetMap — można poprosić o spokojny spacer (np. *„bez wydarzeń, chcę iść do parku”*) albo traktować je jako bezpieczną opcję rezerwową. *Dla szukających spokoju, seniorów i osób z budżetem 0 zł.*

- **Inteligentny planer dnia (Kotwice + Wypełniacze) i elastyczne wejścia**  
  *Problem:* między porannym a wieczornym wydarzeniem często powstają puste, kilkugodzinne dziury.  
  *Rozwiązanie:* algorytm najpierw układa główne punkty dnia (*Kotwice*), a w dłuższe luki czasowe automatycznie wstawia mniejsze atrakcje „po drodze”. Rozumie też wystawy i targi, na które można wejść o dowolnej porze. *Dla planujących cały dzień lub weekend.*

- **Spinacz „Planu B” na każdej pocztówce i zmiana startu bez burzenia planu**  
  *Problem:* nagły deszcz albo zmiana miejsca wyjścia zmusza do układania wszystkiego od nowa.  
  *Rozwiązanie:* przy punktach na świeżym powietrzu przypięty jest spinaczem zamiennik pod dachem w pobliżu (podmieniany jednym kliknięciem), a zmiana adresu startowego przelicza sam dojazd bez usuwania wybranych atrakcji. *Dla rodzin z dziećmi i osób zmieniających plany w biegu.*

- **Zero halucynacji AI**  
  *Problem:* modele językowe potrafią zmyślać ceny, godziny lub nieistniejące koncerty.  
  *Rozwiązanie:* cały silnik wyszukiwania, planowania i liczenia kosztów działa deterministycznie bez generatywnego LLM na backendzie — jeśli źródło nie podaje ceny lub godziny końca, aplikacja pokazuje `brak danych`. *Dla wszystkich, którzy oczekują wiarygodnych informacji.*

---

## Źródła danych

- **Wydarzenia w Gdańsku:** `Trójmiasto.pl` (`imprezy.trojmiasto.pl`), `Gdańsk.pl` (`gdansk.pl/wydarzenia`), `WiMBP w Gdańsku` (`wbpg.org.pl`), `Nadbałtyckie Centrum Kultury` (`nck.org.pl`) oraz opcjonalnie `AllEvents`.
- **Dostępność architektoniczna:** oficjalne deklaracje dostępności gdańskich instytucji (m.in. ECS, Teatr Szekspirowski, IKM, Filharmonia Bałtycka, Muzeum II WŚ, Hevelianum, Opera Bałtycka, Teatr Miniatura, Teatr Wybrzeże, NCK, filie WiMBP).
- **Miejsca, mapy i trasy:** `OpenStreetMap` (Overpass API — stałe miejsca, Nominatim — geokodowanie, OSRM — trasy piesze/rowerowe/samochodowe) oraz `OpenRouteService`.
- **Komunikacja miejska i pogoda:** `ZTM Gdańsk Open Data` (CKAN: przystanki, linie i trasy tramwajów/autobusów) oraz `Open-Meteo` (prognoza godzinowa).

---

## Wykorzystane biblioteki

- **Backend (Python):** `FastAPI`, `Uvicorn`, `Pydantic` / `pydantic-settings`, `httpx`, `BeautifulSoup4` + `lxml` (scrapery), `FastEmbed` (lokalne wielojęzyczne embeddingi `intfloat/multilingual-e5-small`), `SQLite` (baza danych), `pytest`.
- **Frontend (TypeScript):** `React 18`, `Vite`, `Tailwind CSS`, `Leaflet` + `react-leaflet` (mapa), `@elevenlabs/react` (asystent głosowy WebRTC), `lucide-react` (ikony), `Vitest` + `@testing-library/react`.


---

## Prezentacja (Pitch Deck)

```bash
cd presentation && python3 -m http.server 8080
```

Otwórz w przeglądarce: **`http://localhost:8080`** (`F` = pełny ekran, strzałki/spacja = zmiana slajdów).
