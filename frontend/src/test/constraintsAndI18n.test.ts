import { describe, expect, it } from "vitest";
import { TRANSLATIONS, type UiLanguage } from "../i18n/translations";
import {
  formatDistance,
  formatEventTime,
  formatNullableText,
  formatPrice,
  formatTriStateBoolean,
  isSafeHttpUrl,
} from "../utils/formatters";
import { nearestGdanskDistrict } from "../utils/gdanskDistricts";

const RAW_FRONTEND_FILES = import.meta.glob(
  ["../../index.html", "../**/*.{ts,tsx,css}"],
  {
    query: "?raw",
    import: "default",
    eager: true,
  }
) as Record<string, string>;

describe("Hard project design rules (Zero Emojis, Zero Mobile, Zero Mock Data)", () => {
  it("contains zero emoji characters across all frontend source files and index.html", () => {
    const entries = Object.entries(RAW_FRONTEND_FILES);
    expect(entries.length).toBeGreaterThanOrEqual(18);

    const emojiRegex =
      /(\p{Emoji_Presentation}|[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}])/u;

    const violations: string[] = [];
    for (const [relPath, content] of entries) {
      const match = emojiRegex.exec(content);
      if (match) {
        violations.push(`${relPath}: "${match[0]}"`);
      }
    }

    expect(violations).toEqual([]);
  });

  it("contains zero mobile responsive breakpoints or mobile viewport meta tags", () => {
    const entries = Object.entries(RAW_FRONTEND_FILES).filter(
      ([relPath]) => !relPath.includes("/test/")
    );
    expect(entries.length).toBeGreaterThanOrEqual(15);

    const mobilePattern =
      /(<meta[^>]+name=["']viewport["']|\b(sm|md|lg|xl|2xl):|@media\s*\([^)]*(max-width|min-width))/i;

    const violations: string[] = [];
    for (const [relPath, content] of entries) {
      const match = mobilePattern.exec(content);
      if (match) {
        violations.push(`${relPath}: "${match[0]}"`);
      }
    }

    expect(violations).toEqual([]);
  });
});

describe("PL / EN / UA / CSB (Kashubian) i18n dictionary completeness", () => {
  const languages: UiLanguage[] = ["pl", "en", "ua", "csb"];

  it("provides non-empty strings for every translation key in PL, EN, UA, and CSB", () => {
    const referenceKeys = Object.keys(TRANSLATIONS.pl) as Array<
      keyof typeof TRANSLATIONS.pl
    >;

    for (const lang of languages) {
      const dict = TRANSLATIONS[lang];
      for (const key of referenceKeys) {
        expect(
          typeof dict[key] === "string" && dict[key].trim().length > 0,
          `Missing or empty key "${String(key)}" in language "${lang}"`
        ).toBe(true);
      }
    }
  });

  it("uses exact anti-hallucination null labels including Kashubian 'felënk pòdôwków'", () => {
    expect(TRANSLATIONS.pl.noData).toBe("brak danych");
    expect(TRANSLATIONS.csb.noData).toBe("felënk pòdôwków");
    expect(TRANSLATIONS.csb.appTitle).toBe("Przywitaj Gdańsk!");
    expect(TRANSLATIONS.csb.langLabelFull).toBe("Kaszëbsczi");
  });
});

describe("Zero-hallucination formatters and Gdańsk GPS Haversine lookup", () => {
  const plLabels = {
    free: "Bezpłatne",
    noData: "brak danych",
    currency: "zł",
  };

  it("never defaults null price_pln to 0", () => {
    expect(formatPrice(null, null, plLabels)).toBe("brak danych");
    expect(formatPrice(null, false, plLabels)).toBe("brak danych");
    expect(formatPrice(0, null, plLabels)).toBe("Bezpłatne");
    expect(formatPrice(null, true, plLabels)).toBe("Bezpłatne");
    expect(formatPrice(25, false, plLabels)).toBe("25 zł");
    expect(formatPrice(19.5, false, plLabels)).toBe("19.50 zł");
  });

  it("formats nullable times, distances, text, and accessibility booleans strictly", () => {
    expect(formatEventTime(null, "brak danych")).toBe("brak danych");
    expect(formatEventTime("", "brak danych")).toBe("brak danych");
    expect(formatEventTime("2026-12-01T18:45:00", "brak danych")).toBe("18:45");
    expect(formatEventTime("14:30", "brak danych")).toBe("14:30");

    expect(formatDistance(null, "brak danych")).toBe("brak danych");
    expect(formatDistance(2.36, "brak danych")).toBe("2.4 km");

    expect(formatNullableText(null, "brak danych")).toBe("brak danych");
    expect(formatNullableText("   ", "brak danych")).toBe("brak danych");

    const tri = { yes: "Tak", no: "Nie", noData: "brak danych" };
    expect(formatTriStateBoolean(true, tri)).toBe("Tak");
    expect(formatTriStateBoolean(false, tri)).toBe("Nie");
    expect(formatTriStateBoolean(null, tri)).toBe("brak danych");
  });

  it("rejects unsafe URLs while allowing valid http/https source links", () => {
    expect(isSafeHttpUrl("https://gak.gda.pl/wydarzenia/1")).toBe(true);
    expect(isSafeHttpUrl("http://ikm.gda.pl/test")).toBe(true);
    expect(isSafeHttpUrl("javascript:alert(1)")).toBe(false);
    expect(isSafeHttpUrl("data:text/html,<h1>x</h1>")).toBe(false);
    expect(isSafeHttpUrl("")).toBe(false);
    expect(isSafeHttpUrl(null)).toBe(false);
  });

  it("maps Gdańsk GPS coordinates to nearest canonical district and flags out-of-bounds coordinates", () => {
    const wrzeszcz = nearestGdanskDistrict(54.3775, 18.6055);
    expect(wrzeszcz.district).toBe("Wrzeszcz");
    expect(wrzeszcz.isWithinGdanskBounds).toBe(true);

    const warsaw = nearestGdanskDistrict(52.2297, 21.0122);
    expect(warsaw.isWithinGdanskBounds).toBe(false);
    expect(warsaw.district.length).toBeGreaterThan(0);
  });
});
