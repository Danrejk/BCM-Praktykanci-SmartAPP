import { stripAccents } from "./gdanskDistricts";

const units = [
  "", "jeden", "dwa", "trzy", "cztery", "piec", "szesc", "siedem", "osiem", "dziewiec",
];
const teens = [
  "dziesiec", "jedenascie", "dwanascie", "trzynascie", "czternascie",
  "pietnascie", "szesnascie", "siedemnascie", "osiemnascie", "dziewietnascie",
];
const tens = [
  "", "", "dwadziescia", "trzydziesci", "czterdziesci", "piecdziesiat",
  "szescdziesiat", "siedemdziesiat", "osiemdziesiat", "dziewiecdziesiat",
];

export function readSpokenAge(message: string): number | undefined {
  const text = stripAccents(message.toLowerCase());
  const stated = /\b(?:mam|skonczyl(?:em|am)|ukonczyl(?:em|am)|moj wiek to)\s*[:,]?\s+(?:(?:dopiero|juz)\s+)?(\d{1,3}|[a-z]+(?:\s+[a-z]+)??)\s*(?:lat|lata|rok)\b/g;
  for (const match of [...text.matchAll(stated)].reverse()) {
    if (/\bnie\s+$/.test(text.slice(0, match.index))) continue;
    if (/^\s+(?:doswiadczenia|stazu|praktyki|roznicy)\b/.test(text.slice(match.index + match[0].length))) continue;
    const value = match[1];
    if (/^\d+$/.test(value)) {
      const age = Number(value);
      if (age >= 1 && age <= 120) return age;
      continue;
    }
    const unit = units.indexOf(value === "jedna" ? "jeden" : value);
    if (unit > 0) return unit;
    const teen = teens.indexOf(value);
    if (teen >= 0) return teen + 10;
    const [tensWord, unitWord] = value.split(/\s+/);
    const ten = tens.indexOf(tensWord);
    const remainder = unitWord ? units.indexOf(unitWord) : 0;
    if (ten >= 2 && remainder >= 0) return ten * 10 + remainder;
  }
  return undefined;
}
