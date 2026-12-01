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
source .venv/bin/activate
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

## Tryb testowy UI (mock bez bazy wydarzeń)

Dopóki baza `backend/gdansk.db` nie ma zaimportowanych wydarzeń, frontend ma włączony przełączany mock UI (`frontend/src/services/uiMock.ts`):
- **Wyłączenie mocka (praca z prawdziwym API):** otwórz `http://localhost:5173/?mock=0`
- **Ponowne włączenie mocka:** otwórz `http://localhost:5173/?mock=1`

---

## Testy i build

```bash
# Testy backendu
cd backend && .venv/bin/pytest -q

# Testy i build frontendu
cd frontend && npm test -- --run && npm run build
```
