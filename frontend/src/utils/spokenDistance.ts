import type { DistancePreference } from "../types/api";
import { stripAccents } from "./gdanskDistricts";

export interface NotepadDistance {
  preference: DistancePreference;
  maxKm?: number;
}

const REFERENCE = String.raw`(?:\s+(?:(?:ode?\s+)?mnie|(?:od\s+)?(?:punktu|miejsca)\s+start\w*|(?:od\s+)?startu|(?:to|from)\s+me))?`;
const DISTANCE_PHRASES = new RegExp(
  String.raw`\b(?:(?:(?:maks(?:ymalnie)?|do|w\s+promieniu|promien)\s+)?(?<amount>(?<![-\d])\d+(?:[.,]\d+)?)\s*(?:km|kilometr\w*)` +
  String.raw`|w\s+promieniu\s+(?:(?<spoken>jednego|jeden|dwoch|dwa|trzech|trzy)\s+)?kilometr\w*` +
  String.raw`|(?<any>nie\s+(?:musi\w*|trzeba)\s+(?:byc\s+)?(?:blisko|blizej|daleko|dalej)|bez\s+(?:limitu|ograniczen\w*|preferencji)\s+(?:odleglosci|promienia)|dowoln(?:ie|a\s+odleglosc)|odleglosc(?:\s+od\s+startu)?\s+dowolna|gdziekolwiek|anywhere)` +
  String.raw`|(?<closer>(?:bardzo\s+)?(?:blisko|blizej|najblizej|niedaleko|w\s+poblizu|w\s+okolicy)|(?:nie\s+)?za\s+daleko|(?:w\s+malej\s+odleglosci|mala\s+odleglosc)|close(?:r)?|near(?:by)?)` +
  String.raw`|(?<farther>(?:troche\s+|bardziej\s+)?(?:daleko|dalej)|nie\s+(?:za\s+)?blisko|z\s+dala|(?:w\s+duzej\s+odleglosci|duza\s+odleglosc)|far(?:ther)?))` +
  REFERENCE + String.raw`\b`,
  "g",
);
const SPOKEN_KM: Record<string, number> = { jednego: 1, jeden: 1, dwoch: 2, dwa: 2, trzech: 3, trzy: 3 };
const DISTANCE_WORDS = /^(?:(?:a|ale|i|od|w|na|cos|czegos|co|to|mi|mam|ochote|chce|chcialbym|chcialabym|wole|prosze|poprosze|wez|bardzo|troche|moze|byc|ustaw|zmien|odleglosc|szukaj|zaplanuj|zaproponuj|znajdz|daj|wybierz|pokaz|cokolwiek|wszystko|dowolne|dobra|ok|okej|dnia|dzis|dzisiaj|jutro|pojutrze)(?:\s+|$))*$/;

export function distanceForRadius(maxKm: number): NotepadDistance {
  return { preference: maxKm <= 2 ? "closer" : "any", maxKm };
}

export function extractNotepadDistance(message: string): { distance?: NotepadDistance; interests: string } {
  const original = message.normalize("NFC");
  const normalized = stripAccents(original);
  let distance: NotepadDistance | undefined;
  let rest = "";
  let end = 0;
  for (const match of normalized.matchAll(DISTANCE_PHRASES)) {
    rest += original.slice(end, match.index);
    end = match.index + match[0].length;
    const groups = match.groups!;
    if (groups.amount) {
      const maxKm = Number(groups.amount.replace(",", "."));
      if (Number.isFinite(maxKm)) distance = distanceForRadius(maxKm);
    } else if (groups.any || groups.closer || groups.farther) {
      distance = { preference: groups.any ? "any" : groups.closer ? "closer" : "farther" };
    } else {
      distance = distanceForRadius(SPOKEN_KM[groups.spoken] ?? 1);
    }
  }
  if (!distance) return { interests: message };

  rest += original.slice(end);
  const interests = rest.split(/[,;]+/).map((part) => part.trim()
    .replace(/[\s.!?]+$/, "").replace(/(?:\s+|^)(?:ale|i)\s*$/i, "").trim())
    .filter((part) => part && !DISTANCE_WORDS.test(stripAccents(part))).join(", ");
  return { distance, interests };
}
