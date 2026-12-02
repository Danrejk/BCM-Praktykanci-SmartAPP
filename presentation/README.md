# Prezentacja (Reveal.js) — Gdańsk na dziś

Lekki, lokalny deck HTML/Reveal.js w stylistyce **Gdańskiego Biurka** (`#fcf8ee`, `#f3ead6`, `#9e2a1c`, `#4e3322`), przygotowany pod 4-minutowy pitch bez tekstu przed 3-minutowym Live Demo.

## Jak uruchomić

```bash
cd presentation
python3 -m http.server 8080
```

Otwórz w przeglądarce: `http://localhost:8080`
- `F` — pełny ekran
- `←` / `→` lub `Spacja` — następny / poprzedni slajd
- `O` — podgląd wszystkich slajdów

## Gdzie wrzucić nagrania (wideo / GIF / screeny)

Wrzuć pliki do katalogu `presentation/media/` pod dokładnie tymi nazwami — slajdy automatycznie je wyświetlą i zapętlą (a dopóki ich nie ma, pokazują czytelny placeholder):

1. `01-chaos.mp4` — Chaos 10 otwartych kart z wydarzeniami, ZTM i pogodą
2. `02-desk-hero.png` — Pełny screen startowy (`StartDeskView`)
3. `03-voice-notepad.mp4` — Podniesienie słuchawki + złote podświetlanie pól w notesie
4. `04-postcard-timeline.mp4` — Scroll osi czasu z pocztówkami i łącznikami ZTM
5. `05-postcard-flip.mp4` — Obrót 3D pocztówki (awers → rewers, matryca, link do źródła)
6. `06-map-transport.mp4` — Mapa ZTM + przełączanie Pieszo / Rower / Auto + baner doradczy
7. `07-plan-b-rain.mp4` — Spinacz „Plan B na deszcz” + zakładki Plan A / Plan B
8. `08-accessibility.mp4` — Duży tekst + Wysoki kontrast + filtry barier
9. `09-languages.mp4` — Przełącznik `PL | EN | UA | CSB` (Kaszëbsczi)
