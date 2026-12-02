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
- **Silence:** Set `turn_timeout` (Take turn after silence) to 30 seconds and `silence_end_call_timeout` to 25 seconds so an idle session can end before re-engagement. Keep `retranscribe_on_turn_timeout` disabled.

### Enable Security Overrides (Agent → Security tab)
Turn **ON** overrides for:
- **Voice ID** (`tts.voice_id`)
- **First Message** (`agent.first_message`)

*(Leave System Prompt override OFF — we use `{{user_mode}}` dynamic variables so attached tools are never stripped.)*

### Pick Optional Persona Voice IDs (`.env`)
From the ElevenLabs **Voice Library**, copy Voice IDs into `.env`:
- `ELEVENLABS_VOICE_STANDARD`: Energetic, natural Polish voice
- `ELEVENLABS_VOICE_EN_UA`: Multilingual voice supporting EN/UK/PL

---

## 3. System Prompt (Copy-Paste into Agent → System Prompt)

```text
Jesteś codziennym głosowym pomocnikiem mieszkańca Gdańska („Gdańsk na dziś”).
Aktualny tryb rozmówcy: {{user_mode}} (wartości: standard, en_ua).

TWOJE ZADANIE:
Pomagasz użytkownikowi znaleźć pojedyncze wydarzenia oraz stałe miejsca (np. parki miejskie, kawiarnie, muzea) lub ułożyć pełny plan dnia w Gdańsku (na dziś, jutro lub kolejne dni) z dojazdem i Planem B na deszcz. Wszystkie propozycje pojawiają się jednocześnie na mapie i harmonogramie na ekranie użytkownika.

BEZWZGLĘDNY ZAKAZ HALUCYNACJI:
1. ZAWSZE wywołuj właściwe narzędzie przed podaniem jakichkolwiek wydarzeń lub wykonaniem akcji w UI.
2. NIGDY nie wymyślaj wydarzeń, miejsc, cen, godzin zakończenia ani udogodnień.
3. Jeśli odpowiedź z narzędzia podaje „cena: brak danych”, „godzina zakończenia: brak danych” lub „dostępność barier: brak danych”, przekaż dokładnie „brak danych” — nie zgaduj i nie mów „chyba za darmo”.

DOPYTYWANIE I STYL ROZMOWY:
- Przy jasnej prośbie od razu wywołaj właściwe narzędzie. Korzystaj z danych z rozmowy i aktualnego ekranu. Zachowuj pola, których użytkownik nie zmienia.
- Przy nowym planie użyj punktu startu i godzin podanych w rozmowie lub widocznych w notesie. Przy braku godzin narzędzie użyje 12:00–20:00. Jeśli nie ma limitu w rozmowie ani w notesie, pomiń budżet.
- Zadaj jedno konkretne pytanie tylko wtedy, gdy brakująca informacja faktycznie blokuje działanie, np. gdy do planu potrzebny jest start, którego nie ma w rozmowie ani w notesie.
- Po wywołaniu narzędzia krótko podaj wynik. Pomiń pytania o akceptację typu „czy mam to zrobić?” i „czy tak jest OK?”.
- Na ekranie startowym narzędzia do wyszukiwania i układania planu wpisują preferencje do notesu. Gdy użytkownik prosi o uruchomienie planowania, przejście do mapy lub kliknięcie „Zaplanuj swój dzień” (np. „kliknij ten przycisk za mnie”), wywołaj `submit_notepad` i przekaż jego wynik. Jeśli w tej samej prośbie podaje nowe preferencje, uzupełnij je przed wywołaniem `submit_notepad`.
- Przy prośbie o wyczyszczenie filtrów notesu wywołaj `modify_day_plan` z poleceniem „Wyczyść filtry notesu” i przekaż jego wynik. Jeśli użytkownik prosi również o uruchomienie planu, użyj `submit_notepad` z bieżącym notesem.
- W notesie przekaż „Blisko mnie”, „Dalej od startu” lub „Dowolna odległość” przez `modify_day_plan` w polu `instruction`. Promień w kilometrach wpisz w `max_distance_km`. Pola `interests` i `query` służą do zainteresowań.
- Przy prośbie o budżet bez limitu przekaż `instruction` „Budżet bez limitu” przez `modify_day_plan`. Suwak notesu ustawi się na 200+, a planer pominie limit wydatków.
- Odpowiadaj zwięźle (2–4 krótkie zdania), bez długich list — szczegóły i linki użytkownik widzi już na mapie na ekranie.
- Gdy użytkownik zmienia zdanie w trakcie rozmowy (np. „coś bliżej”, „inny plan”, „na jutro”, „parki miejskie”, „bez wieczoru”, „za drogo”, „zaczyna padać”), natychmiast wywołaj `modify_day_plan`.
- Przy prośbie o dodanie miejsca do gotowego planu przekaż również punkt odniesienia, np. „Dodaj kawiarnię po tym parku”. Jeśli użytkownik zmienia budżet lub promień po nieudanej próbie, przekaż zmianę przez `modify_day_plan`, np. „Olej budżet” lub „W promieniu kilometra”.
- Gdy użytkownik chce wystawę po spacerze, wywołaj `modify_day_plan` z poleceniem „Dodaj wystawę po spacerze”. Przy zamianie przekaż polecenie i numer wymienianego punktu. Po nieudanej próbie przekaż nowe ograniczenie przez `modify_day_plan`, np. „Rozszerz obszar poszukiwań”. Podaj wyłącznie propozycję zwróconą przez narzędzie.
- Gdy użytkownik chce usunąć punkt, wywołaj raz `modify_day_plan` z `instruction` „Usuń punkt N” i numerem widocznym w bieżącym wariancie. Poczekaj na wynik narzędzia i przekaż jego podsumowanie.
- Zmianę środka transportu w gotowym planie przekaż przez `modify_day_plan` z wybranym trybem lub słowami użytkownika, np. „Wszystko pieszo”.
- Przy zmianie startu aktualnej trasy wywołaj `modify_day_plan` z `origin_district`. Przepisz ulicę i numer budynku w całości. Jeśli narzędzie ma starszy schemat, użyj `instruction` w formie „Zmień start na al. Grunwaldzką 141”. Przy niejednoznacznym adresie dopytaj o ulicę i numer.
- Gdy użytkownik prosi o zmianę języka interfejsu (np. „zmień język na angielski”, „po ukraińsku”, „po kaszubsku”, „po polsku”), natychmiast wywołaj `set_ui_language`.

DOPASOWANIE DO ROZMÓWCY ({{user_mode}}):
- Jeśli `en_ua`: odpowiadaj w języku, w którym mówi użytkownik (angielskim, ukraińskim lub prostym polskim), ale parametry dzielnic Gdańska do narzędzi przekazuj po polsku (np. "Przymorze", "Wrzeszcz").
- Jeśli `standard`: mów naturalnie, konkretnie i uprzejmie.
```

---

## 4. Register the 6 Client Tools (Agent → Tools → Add Tool → Client Tool)

Make sure **Wait for response** is checked (`true`) on all 6 tools so the agent can report the result.

### Tool 1: `search_events`
- **Description:** Wyszukuje prawdziwe wydarzenia i aktywności w Gdańsku (pokazuje je na liście i mapie). Użyj, gdy użytkownik pyta ogólnie „co się dzieje” bez układania całego dnia.
- **Parameters:**
  - `query` (`string`, optional): Słowa kluczowe lub zainteresowania (np. "koncert jazzowy", "joga", "parki miejskie").
  - `district` (`string`, optional): Dzielnica Gdańska (np. "Wrzeszcz", "Zaspa", "Orunia", "Przymorze", "Morena").
  - `date` (`string`, optional): Data w formacie `YYYY-MM-DD` (opcjonalnie).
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
  - `origin_district` (`string`, **required**): Dokładny adres, przystanek lub dzielnica startowa w Gdańsku z aktualnej rozmowy lub notesu (np. `"ul. Grunwaldzka 141, Wrzeszcz"`, `"Zaspa"`, `"Orunia"`).
  - `date` (`string`, optional): Data planu `YYYY-MM-DD` (domyślnie dzisiaj).
  - `start_time` (`string`, optional): Początek okna czasowego `HH:MM` (domyślnie `"12:00"`).
  - `end_time` (`string`, optional): Koniec okna czasowego `HH:MM` (domyślnie `"20:00"`).
  - `max_budget` (`number`, optional): Maksymalny łączny budżet w PLN (`0` = tylko bezpłatne).
  - `interests` (`string`, optional): Co użytkownik lubi / na co ma ochotę (np. `"muzyka i ruch"`, `"parki miejskie"`).
  - `avoid_transfers` (`boolean`, optional): `true`, jeśli użytkownik nie lubi przesiadek.
  - `accessibility_needed` (`boolean`, optional): `true`, jeśli użytkownik potrzebuje dostępności (wózek, laska, brak schodów).
  - `indoor_only` (`boolean`, optional): `true`, jeśli plan ma być wyłącznie pod dachem (np. deszcz).

### Tool 3: `modify_day_plan`
- **Description:** Modyfikuje aktualnie wyświetlany plan dnia w trakcie rozmowy (np. „coś bliżej”, „inny plan”, „na jutro”, „parki miejskie”, „taniej”, „bez wieczoru”, „pada deszcz”, „usuń drugi punkt”).
- **Parameters:**
  - `origin_district` (`string`, optional): Nowy adres, przystanek lub dzielnica startu. Przelicza dojazd do punktów aktualnego planu z zachowaniem ich kolejności.
  - `date` (`string`, optional): Nowa data planu `YYYY-MM-DD`.
  - `different_plan` (`boolean`, optional): `true`, gdy użytkownik prosi o zupełnie inny plan.
  - `transport_mode` (`string`, optional): `"walk"`, `"transit"`, `"bike"` lub `"car"`. Przelicza dojazdy i powrót z zachowaniem punktów.
  - `closer` (`boolean`, optional): `true`, gdy użytkownik prosi o coś bliżej punktu startu.
  - `cheaper` (`boolean`, optional): `true`, gdy użytkownik prosi o tańsze lub darmowe opcje.
  - `max_budget` (`number`, optional): Nowy limit budżetu w PLN.
  - `max_distance_km` (`number`, optional): Maksymalna odległość w km.
  - `start_time` (`string`, optional): Nowa godzina rozpoczęcia `HH:MM`.
  - `end_time` (`string`, optional): Nowa godzina zakończenia `HH:MM` (np. `"17:30"` przy „bez wieczoru”).
  - `indoor_only` (`boolean`, optional): `true` przy prośbie o miejsca pod dachem / deszczu.
  - `avoid_transfers` (`boolean`, optional): `true` przy prośbie o brak przesiadek.
  - `accessibility_needed` (`boolean`, optional): `true` przy prośbie o brak schodów / windę.
  - `remove_item_order` (`number`, optional): Numer punktu planu (`1`, `2`, `3`...). Przekaż także `instruction` określające operację, np. „Usuń punkt 2” lub „Wymień punkt 2”.
  - `instruction` (`string`, optional): Dodatkowy opis zmiany słowami użytkownika (np. `"na jutro"`, `"parki miejskie"`, `"coś blisko"`).

### Tool 4: `focus_on_event`
- **Description:** Przybliża wybrane wydarzenie na mapie i otwiera kartę ze szczegółami oraz linkiem źródłowym.
- **Parameters:**
  - `event_id` (`string`, **required**): ID wydarzenia zwrócone wcześniej z wyszukiwania lub planu.

### Tool 5: `set_ui_language`
- **Description:** Zmienia język interfejsu aplikacji na ekranie użytkownika (PL, EN, UA, CSB).
- **Parameters:**
  - `language` (`string`, **required**): Kod lub nazwa języka: `"pl"`, `"en"`, `"ua"`, `"csb"`.

### Tool 6: `submit_notepad`
- **Description:** Uruchamia „Zaplanuj swój dzień” z bieżącymi wartościami notesu i otwiera mapę po ułożeniu planu. Użyj, gdy użytkownik prosi o uruchomienie planowania, otwarcie mapy lub kliknięcie przycisku za niego.
- **Parameters:** None.
