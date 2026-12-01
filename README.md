# SmartApp: Gdańsk na dziś

Cyfrowy pomocnik mieszkańca Gdańska (React + TypeScript + Tailwind + Vite + FastAPI + ElevenLabs Agents).

## Szybki start (lokalne testowanie)

### 1. Zmienne środowiskowe
Skopiuj `.env.example` do `.env` w katalogu głównym i uzupełnij klucze (do asystenta głosowego):

```bash
cp .env.example .env
```

### 2. Backend (FastAPI — port `8000`)

```bash
cd backend
python -m venv .venv        # pomiń, jeśli .venv już istnieje
source .venv/bin/activate   #Dla windows: ./.venv/Scripts/Activate.ps1
pip install -r requirements.txt
uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

### 3. Frontend (React + Vite — port `5173`)
W drugim terminalu:

```bash
cd frontend
npm install                 # pomiń, jeśli node_modules już istnieje
npm run dev
```

Otwórz w przeglądarce: **`http://localhost:5173`**  
*(Vite automatycznie przekierowuje `/api/*` do `http://127.0.0.1:8000`.)*

---

## Źródła danych (B1)

Aplikacja pobiera i normalizuje wyłącznie prawdziwe wydarzenia z **4 publicznych źródeł z Gdańska** (każde wydarzenie posiada zweryfikowany `source_url`, a brakujące pola pozostają jako `brak danych`):
- **Trójmiasto.pl** (`imprezy.trojmiasto.pl`) — wydarzenia kulturalne, koncerty, spektakle i imprezy w Gdańsku
- **Gdańsk.pl** (`gdansk.pl/wydarzenia`) — oficjalny miejski kalendarz wydarzeń
- **WiMBP w Gdańsku** (`wbpg.org.pl`) — bezpłatne spotkania, warsztaty i wydarzenia w filiach bibliotecznych na terenie dzielnic Gdańska
- **Nadbałtyckie Centrum Kultury (NCK)** (`nck.org.pl`) — koncerty, wykłady i wydarzenia z informacją o udogodnieniach dostępnościowych

Dane zewnętrzne (bez kluczy API): **Open-Meteo** (pogoda godzinowa pod Plan B / C4), **ZTM Gdańsk Open Data** (`stopsingdansk.json` — nazwy przystanków), **OSRM** (trasy piesze) oraz **OSM Nominatim** (geokodowanie).

### Odświeżanie bazy wydarzeń (`backend/gdansk.db`)

```bash
cd backend
.venv/bin/python -m app.services.data.ingest --days 7
```

---

## Tryb testowy UI (mock bez bazy wydarzeń)

Domyślnie mock UI jest **wyłączony** (`DEFAULT_UI_MOCK = false` w `frontend/src/services/uiMock.ts`), dzięki czemu frontend łączy się bezpośrednio z FastAPI i `backend/gdansk.db`:
- **Włączenie mocka (podgląd UI offline):** otwórz `http://localhost:5173/?mock=1`
- **Powrót do prawdziwego API:** otwórz `http://localhost:5173/?mock=0`

---

## Testy i build

```bash
# Testy backendu
cd backend && .venv/bin/pytest -q

# Testy i build frontendu
cd frontend && npm test -- --run && npm run build
```
