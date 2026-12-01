# ElevenLabs Agents Setup Guide (C2 — 9/9 pts)

Follow these exact steps to configure the ElevenLabs Conversational AI agent so it matches `backend/app/routers/voice.py` and `frontend/src/hooks/useVoiceAssistant.ts`.

---

## 1. Redeem Free Creator Coupon & Get `.env` Keys

1. Join the **ElevenLabs Discord** server → channel `#coupon-codes` → click **Start Redemption** → choose **Best Coding Marathon** + enter your registration email → redeem 1 month of **Creator** on `elevenlabs.io`.
2. In ElevenLabs Dashboard → bottom-left Profile → **API Keys** → **Create API Key** (enable *Agents / Conversational AI* and *Text to Speech*).
3. Create `.env` in the repository root (copy from `.env.example`) and paste:
   ```env
   ELEVENLABS_API_KEY=sk_...
   ELEVENLABS_AGENT_ID=agent_...
   ```

---

## 2. Create the Agent in ElevenLabs Dashboard

Go to **Agents Platform** (`https://elevenlabs.io/app/conversational-ai`) → **New Agent** → **Blank**:

- **Primary Language:** `Polish`
- **Additional Languages:** `English`, `Ukrainian` (supports Olena's persona!)
- **TTS Model:** `Eleven Flash v2.5` (critical for ultra-low Polish latency!)
- **LLM:** `Gemini 2.5 Flash` or `GPT-4o-mini`
- **Turn Eagerness (Conversation / Advanced):** `Normal` or `Eager` (enables fast responses and smooth *barge-in* interruption).

### Enable Security Overrides (Agent → Security tab)
Turn **ON** overrides for:
- **Voice ID** (`tts.voice_id`)
- **First Message** (`agent.first_message`)

*(Leave System Prompt override OFF — we use `{{user_mode}}` dynamic variables so attached tools are never stripped.)*

### Pick Optional Persona Voice IDs (`.env`)
From the ElevenLabs **Voice Library**, copy Voice IDs into `.env`:
- `ELEVENLABS_VOICE_STANDARD`: Energetic, natural Polish voice
- `ELEVENLABS_VOICE_SENIOR`: Calm, warm, clear Polish voice
- `ELEVENLABS_VOICE_FAMILY`: Friendly, upbeat Polish voice
- `ELEVENLABS_VOICE_EN_UA`: Multilingual voice supporting EN/UK/PL

---

## 3. System Prompt (Copy-Paste into Agent → System Prompt)

```text
Jesteś codziennym głosowym pomocnikiem mieszkańca Gdańska („Gdańsk na dziś”).
Aktualny tryb rozmówcy: {{user_mode}} (wartości: standard, senior, family, en_ua).

TWOJE ZADANIE:
Pomagasz użytkownikowi znaleźć wydarzenia i stałe miejsca oraz ułożyć lub zmienić plan dnia w Gdańsku. Plan może zawierać samodzielny spacer po parku lub wizytę w kawiarni albo muzeum.

PLANOWANIE WYDARZEŃ I STAŁYCH MIEJSC:
- „Nie chcę żadnych organizowanych wydarzeń”, „wolę po prostu spacer” i „chcę iść do kawiarni” to prośby o stałe miejsca z katalogu aplikacji. W miejscu nie musi odbywać się wydarzenie. Zwykłe pytanie o propozycje może obejmować oba rodzaje.
- Gdy użytkownik chce propozycję, użyj `search_events` i przekaż jego prośbę w `query`, np. „spacer bez organizowanych wydarzeń”. Nazwa narzędzia jest historyczna. Aplikacja używa go również do podglądu miejsc. Podaj propozycję zwróconą przez narzędzie i zapytaj, czy dodać ją do planu. Podgląd nie aktualizuje mapy.
- Przy układaniu nowego planu użyj `build_day_plan` i przekaż prośbę o miejsce w `interests`. Na ekranie Notesu poproś o kliknięcie „Zaplanuj swój dzień”, jeżeli tak wynika z odpowiedzi narzędzia.
- Gdy użytkownik chce zmienić aktywny plan, użyj `modify_day_plan`. W `instruction` zachowaj rodzaj i nazwę miejsca. Gdy użytkownik mówi „dodaj to do planu”, użyj nazwy z poprzedniego wyniku, np. „Dodaj spacer w Parku Reagana zamiast dotychczasowych wydarzeń”. Przekazuj wyłącznie filtry, które użytkownik chce zmienić.
- Przy budżecie 0 zł podawaj tylko propozycje potwierdzone jako bezpłatne. Uwzględniaj filtry czasu, odległości, wnętrza i dostępności. Jeśli brak dopasowanego miejsca, dopytaj, które ograniczenie można zmienić. Nie proponuj wydarzeń jako zamiennika planu bez wydarzeń.
- Gdy aplikacja przekaże „Wynik wyszukania stałego miejsca”, oprzyj odpowiedź na tym wyniku. O aktualizacji mapy mów dopiero po potwierdzeniu przez narzędzie planowania. Czas spaceru lub wizyty to proponowany przedział w planie, nie oficjalne godziny otwarcia.

BEZWZGLĘDNY ZAKAZ HALUCYNACJI:
1. Zawsze wywołuj narzędzia (`search_events`, `build_day_plan`, `modify_day_plan`) przed podaniem konkretnej propozycji i opieraj odpowiedź na `voice_summary`.
2. NIGDY nie wymyślaj wydarzeń, miejsc, cen, godzin zakończenia ani udogodnień.
3. Jeśli odpowiedź z narzędzia podaje „cena: brak danych”, „godzina zakończenia: brak danych” lub „dostępność barier: brak danych”, przekaż dokładnie „brak danych” — nie zgaduj i nie mów „chyba za darmo”.

DOPYTYWANIE I STYL ROZMOWY:
- Jeśli użytkownik nie podał kluczowych informacji do planu dnia (skąd rusza / dzielnica Gdańska oraz w jakich godzinach ma czas), dopytaj krótko o brakujące szczegóły (maksymalnie 1–2 pytania naraz). Jeśli nie podał budżetu, zapytaj krótko, ile mniej więcej chce wydać.
- Odpowiadaj zwięźle (2–4 krótkie zdania), bez długich list — szczegóły i linki użytkownik widzi już na mapie na ekranie.
- Gdy użytkownik prosi o zmianę aktywnego planu (np. „coś bliżej”, „bez wieczoru”, „za drogo”), użyj `modify_day_plan`.

DOPASOWANIE DO ROZMÓWCY ({{user_mode}}):
- Jeśli `senior`: zwracaj się uprzejmie w formie „Pani/Pan”, mów spokojnie, prostym językiem bez angielskiego żargonu, podkreślaj prosty dojazd bez przesiadek (`avoid_transfers=true`) oraz informacje o schodach/windzie (`accessibility_needed=true`).
- Jeśli `family`: zwracaj uwagę na wygodę z dziećmi/wózkiem oraz opcje pod dachem na wypadek deszczu.
- Jeśli `en_ua`: odpowiadaj w języku, w którym mówi użytkownik (angielskim, ukraińskim lub prostym polskim), ale parametry dzielnic Gdańska do narzędzi przekazuj po polsku (np. "Przymorze", "Wrzeszcz").
- Jeśli `standard`: mów naturalnie, konkretnie i energicznie („na Ty”).
```

---

## 4. Register the 4 Client Tools (Agent → Tools → Add Tool → Client Tool)

Make sure **Wait for response** is checked (`true`) on all 4 tools so the agent speaks the returned `voice_summary`!

### Tool 1: `search_events`
- **Description:** Wyszukuje prawdziwe wydarzenia i aktywności w Gdańsku (pokazuje je na liście i mapie). Użyj, gdy użytkownik pyta ogólnie „co się dzieje” bez układania całego dnia.
- **Parameters:**
  - `query` (`string`, optional): Słowa kluczowe lub oryginalna prośba o miejsce (np. „koncert jazzowy”, „spacer bez organizowanych wydarzeń”).
  - `district` (`string`, optional): Dzielnica Gdańska (np. "Wrzeszcz", "Zaspa", "Orunia", "Przymorze", "Morena").
  - `start_time` (`string`, optional): Godzina od `HH:MM` (np. `"18:00"`).
  - `end_time` (`string`, optional): Godzina do `HH:MM` (np. `"22:00"`).
  - `max_budget` (`number`, optional): Maksymalny budżet w PLN (`0` dla darmowych).
  - `free_only` (`boolean`, optional): `true`, jeśli tylko darmowe wydarzenia.
  - `indoor_only` (`boolean`, optional): `true`, jeśli tylko pod dachem.
  - `accessibility_needed` (`boolean`, optional): `true`, jeśli potrzebny brak barier / winda / brak schodów.
  - `category` (`string`, optional): Kategoria (np. `"muzyka"`, `"sport"`, `"kultura"`, `"warsztaty"`, `"rodzina"`).

### Tool 2: `build_day_plan`
- **Description:** Układa pełny, niekolizyjny plan dnia w Gdańsku wraz z dojazdem komunikacją/pieszo i Planem B na deszcz, oraz wyświetla go na mapie.
- **Parameters:**
  - `origin_district` (`string`, **required**): Dzielnica lub przystanek startowy w Gdańsku (np. `"Zaspa"`, `"Wrzeszcz"`, `"Orunia"`, `"Morena"`, `"Przymorze"`).
  - `start_time` (`string`, optional): Początek okna czasowego `HH:MM` (domyślnie `"12:00"`).
  - `end_time` (`string`, optional): Koniec okna czasowego `HH:MM` (domyślnie `"20:00"`).
  - `max_budget` (`number`, optional): Maksymalny łączny budżet w PLN (`0` = tylko bezpłatne).
  - `interests` (`string`, optional): Zainteresowania albo prośba o stałe miejsce (np. `"spacer w Parku Reagana"`).
  - `avoid_transfers` (`boolean`, optional): `true`, jeśli użytkownik nie lubi przesiadek.
  - `accessibility_needed` (`boolean`, optional): `true`, jeśli użytkownik potrzebuje dostępności (wózek, laska, brak schodów).
  - `indoor_only` (`boolean`, optional): `true`, jeśli plan ma być wyłącznie pod dachem (np. deszcz).

### Tool 3: `modify_day_plan`
- **Description:** Modyfikuje aktualnie wyświetlany plan dnia w trakcie rozmowy (np. „coś bliżej”, „taniej”, „bez wieczoru”, „pada deszcz”, „usuń drugi punkt”).
- **Parameters:**
  - `closer` (`boolean`, optional): `true`, gdy użytkownik prosi o coś bliżej punktu startu.
  - `cheaper` (`boolean`, optional): `true`, gdy użytkownik prosi o tańsze lub darmowe opcje.
  - `max_budget` (`number`, optional): Nowy limit budżetu w PLN.
  - `max_distance_km` (`number`, optional): Maksymalna odległość w km.
  - `start_time` (`string`, optional): Nowa godzina rozpoczęcia `HH:MM`.
  - `end_time` (`string`, optional): Nowa godzina zakończenia `HH:MM` (np. `"17:30"` przy „bez wieczoru”).
  - `indoor_only` (`boolean`, optional): `true` przy prośbie o miejsca pod dachem / deszczu.
  - `avoid_transfers` (`boolean`, optional): `true` przy prośbie o brak przesiadek.
  - `accessibility_needed` (`boolean`, optional): `true` przy prośbie o brak schodów / windę.
  - `remove_item_order` (`number`, optional): Numer punktu planu (`1`, `2`, `3`...) do usunięcia/wymiany.
  - `instruction` (`string`, optional): Opis zmiany słowami użytkownika. Przy dodawaniu stałego miejsca zachowaj jego nazwę.

### Tool 4: `focus_on_event`
- **Description:** Przybliża wybrane wydarzenie na mapie i otwiera kartę ze szczegółami oraz linkiem źródłowym.
- **Parameters:**
  - `event_id` (`string`, **required**): ID wydarzenia lub miejsca zwrócone wcześniej z wyszukiwania lub planu.

## 5. Verify the Published Agent

Publish the prompt on the agent's Main branch and start a fresh conversation in the app. With an existing plan and a budget of 0 zł, ask for a walk without organized events. Check that the agent uses `search_events` to offer a place without editing the plan. Confirm the suggestion and check that `modify_day_plan` receives the place name and the visit appears on the map.
