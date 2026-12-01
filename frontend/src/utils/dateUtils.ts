/**
 * Date helpers anchored to Europe/Warsaw (Gdańsk local time) in YYYY-MM-DD format.
 */

export function getWarsawTodayIso(now: Date = new Date()): string {
  try {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: "Europe/Warsaw",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(now);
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
