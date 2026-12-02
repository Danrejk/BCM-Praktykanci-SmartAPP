import { stripAccents } from "./gdanskDistricts";

/**
 * Date helpers anchored to Europe/Warsaw (Gdańsk local time) in YYYY-MM-DD format.
 */

export function getWarsawTodayIso(now: Date = new Date()): string {
  try {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Europe/Warsaw",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(now);
    return ["year", "month", "day"].map((type) => parts.find((part) => part.type === type)?.value).join("-");
  } catch {
    return now.toISOString().slice(0, 10);
  }
}

export function addDaysIso(baseIso: string, days: number): string {
  const [y, m, d] = baseIso.split("-").map(Number);
  const utc = new Date(Date.UTC(y, m - 1, d + days));
  return utc.toISOString().slice(0, 10);
}

/**
 * Returns the next upcoming YYYY-MM-DD matching `targetWeekday` (0 = Sunday .. 6 = Saturday).
 * If `baseIso` is already that weekday, returns +7 days so quick chips remain distinct from "Today".
 */
export function nextWeekdayIso(baseIso: string, targetWeekday: number): string {
  const [y, m, d] = baseIso.split("-").map(Number);
  const current = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  const delta = (targetWeekday - current + 7) % 7 || 7;
  return addDaysIso(baseIso, delta);
}

export function parsePlOrIsoDate(value: string): string | null {
  const raw = value.trim();
  const local = /^(\d{1,2})\.(\d{1,2})\.(\d{4})$/.exec(raw);
  const iso = local ? `${local[3]}-${local[2].padStart(2, "0")}-${local[1].padStart(2, "0")}` : raw;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
  const date = new Date(`${iso}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === iso ? iso : null;
}

const WEEKDAYS = [
  "niedziel[aei]|sunday", "poniedzialek|poniedzialku|monday", "wtorek|wtorku|tuesday",
  "srod[aeoy]|wednesday", "czwartek|czwartku|thursday", "piatek|piatku|friday",
  "sobot[aeoy]|saturday",
];
const MONTHS = [
  "stycznia", "lutego", "marca", "kwietnia", "maja", "czerwca",
  "lipca", "sierpnia", "wrzesnia", "pazdziernika", "listopada", "grudnia",
];
const DATE_COMMAND_PREFIX = /^(?:(?:dobra|ok|okej|prosze|y+|e+)[\s,]+)*(?:(?:zmien|przenies|przeloz|ustaw|wybierz|daj|poprosze)(?:\s+(?:mi|to|moj|date|dzien|termin|plan))*\s+)?(?:(?:na|w|we|dnia)\s+)?(?:(?:te|ten|najblizsz\w*|nastepn\w*|przyszl\w*)\s+)?$/;
const DATE_COMMAND_SUFFIX = /^[\s,.!?]*(?:(?:prosze|dziekuje)[\s.!?]*)?$/;

export function parseSpokenPlanDate(
  message: string, today: string = getWarsawTodayIso(), dateOnly = false,
): string | undefined {
  const phrase = stripAccents(message).trim();
  const find = (pattern: RegExp, shortDate = false) => Array.from(phrase.matchAll(pattern)).find((match) => {
    const before = phrase.slice(0, match.index);
    const after = phrase.slice(match.index + match[0].length);
    if (/\b(?:nie|not)(?:\s+(?:chce|wole|planuje|moge))?(?:\s+(?:na|w|we))?\s+$/.test(before)) return false;
    if (shortDate && before && !/\b(?:na|dnia)\s+$/.test(before)) return false;
    return !dateOnly || (DATE_COMMAND_PREFIX.test(before) && DATE_COMMAND_SUFFIX.test(after));
  });

  const full = find(/\b(?:\d{4}-\d{2}-\d{2}|\d{1,2}\.\d{1,2}\.\d{4})\b/g);
  if (full) return parsePlOrIsoDate(full[0]) ?? undefined;

  const named = find(new RegExp(`\\b(\\d{1,2})\\s+(${MONTHS.join("|")})(?:\\s+(\\d{4}))?\\b`, "g"));
  const short = named ? undefined : find(/(?<![\d.])\b(\d{1,2})\.(0?[1-9]|1[0-2])(?![.\d]|\s*(?:zl|pln|km)\b)/g, true);
  const numeric = named ?? short;
  if (numeric) {
    const month = named ? MONTHS.indexOf(numeric[2]) + 1 : Number(numeric[2]);
    const year = Number(today.slice(0, 4));
    for (const candidate of numeric[3] ? [numeric[3]] : [year, year + 1]) {
      const date = parsePlOrIsoDate(`${numeric[1]}.${month}.${candidate}`);
      if (date && (numeric[3] || date >= today)) return date;
    }
    return undefined;
  }
  if (find(/\b(?:pojutrze|day after tomorrow)\b/g)) return addDaysIso(today, 2);
  if (find(/\b(?:jutro|tomorrow)\b/g)) return addDaysIso(today, 1);
  if (find(/\b(?:dzis|dzisiaj|today)\b/g)) return today;
  const weekday = WEEKDAYS.findIndex((names) => find(new RegExp(`\\b(?:${names})\\b`, "g")));
  return weekday === -1 ? undefined : nextWeekdayIso(today, weekday);
}
