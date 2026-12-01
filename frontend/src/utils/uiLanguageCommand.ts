import type { UiLanguage } from "../i18n/translations";
import { stripAccents } from "./gdanskDistricts";

const LANGUAGE_ALIASES: Array<{ lang: UiLanguage; tokens: string[] }> = [
  {
    lang: "en",
    tokens: [
      "en",
      "eng",
      "english",
      "angielski",
      "angielsku",
      "angielskiego",
      "angielskiej",
      "англійська",
      "англійською",
      "anielsku",
      "anielsczi",
    ],
  },
  {
    lang: "ua",
    tokens: [
      "ua",
      "uk",
      "ukr",
      "ukrainian",
      "ukrainski",
      "ukrainsku",
      "ukrainskiego",
      "українська",
      "українською",
      "українську",
    ],
  },
  {
    lang: "csb",
    tokens: [
      "csb",
      "kashubian",
      "kaszubski",
      "kaszubsku",
      "kaszubskiego",
      "kaszebsczi",
      "kaszebsku",
      "кашубська",
      "кашубською",
    ],
  },
  {
    lang: "pl",
    tokens: [
      "pl",
      "pol",
      "polish",
      "polski",
      "polsku",
      "polskiego",
      "польська",
      "польською",
      "polsczi",
    ],
  },
];

function matchLanguageToken(text: string): UiLanguage | null {
  const norm = stripAccents(text.toLowerCase());
  const rawLower = text.toLowerCase();
  for (const { lang, tokens } of LANGUAGE_ALIASES) {
    for (const token of tokens) {
      const tokenNorm = stripAccents(token);
      if (
        norm === tokenNorm ||
        rawLower === token ||
        new RegExp(`(^|\\s)${tokenNorm}(\\s|$)`, "i").test(norm) ||
        rawLower.includes(token)
      ) {
        return lang;
      }
    }
  }
  return null;
}

/**
 * Resolves a language parameter passed by the ElevenLabs `set_ui_language` tool.
 */
export function resolveUiLanguageParam(raw: unknown): UiLanguage | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  return matchLanguageToken(trimmed);
}

/**
 * Detects explicit user requests to switch the UI language (voice or text).
 */
export function detectUiLanguageCommand(text: string): UiLanguage | null {
  const trimmed = text.trim();
  if (!trimmed) return null;
  const norm = stripAccents(trimmed.toLowerCase());
  const rawLower = trimmed.toLowerCase();

  // Direct preposition phrases like "po angielsku", "in english", "po ukraińsku"
  const directMatch =
    /\b(?:po\s+(?:polsku|angielsku|ukrainsku|kaszubsku)|in\s+(?:english|polish|ukrainian|kashubian)|po\s+(?:polsku|anielsku|kaszebsku))\b/i.exec(
      norm
    );
  if (directMatch) {
    return matchLanguageToken(directMatch[0]);
  }

  if (
    /(?:українською|англійською|польською|кашубською)/i.test(rawLower)
  ) {
    return matchLanguageToken(rawLower);
  }

  // Intent verbs/nouns indicating a language switch request
  const hasSwitchIntent =
    /\b(?:zmien|przelacz|ustaw|jezyk|mow|pisz|switch|change|set|language|lang|jazyk|jazek)\b/i.test(
      norm
    ) || /(?:зміни|перемкни|мова|мову)/i.test(rawLower);

  if (!hasSwitchIntent) {
    return null;
  }

  return matchLanguageToken(trimmed);
}
