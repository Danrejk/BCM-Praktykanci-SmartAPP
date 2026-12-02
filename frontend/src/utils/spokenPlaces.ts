import { stripAccents } from "./gdanskDistricts";

export function isSpokenPlaceAddition(message: string): boolean {
  const text = stripAccents(message.toLowerCase());
  const command = /\b(?:dodaj|dodajmy|dodac|dorzuc|dorzucmy|dorzucic|dopisz|dopisac|dolacz|dolaczyc|add)\b/.exec(text);
  return Boolean(command && !/\b(?:nie|do not)\s+$/.test(text.slice(0, command.index))) &&
    /\b(?:park\w*|spacer\w*|kawiarni\w*|cukierni\w*|kaw[aey]|muze\w*)\b/.test(text);
}

export function isSpokenPlaceRequest(message: string): boolean {
  const text = stripAccents(message.toLowerCase());
  if (/\b(?:tylko|wylacznie|wroc do|wrocmy do)\s+(?:organizowan\w+\s+)?(?:wydarzen|event)/.test(text)) return false;
  if (/\b(?:bez|zadn\w*|nie chce(?:\s+(?:uczestniczyc|brac udzialu|isc)\s+(?:w|na))?|nie mam ochoty(?:\s+na)?)\s+(?:organizowan\w*\s+)?(?:event\w*|wydarzen\w*)\b|\b(?:tylko|wylacznie)\s+stal\w+\s+miejsc\w*\b/.test(text)) return true;
  if (/\b(?:koncert\w*|warsztat\w*|spektakl\w*|zorganizowan\w+ spacer\w*)\b/.test(text)) return false;
  const place = /\b(?:park\w*|spacer\w*|kawiarni\w*|cukierni\w*|kaw[aey]|muze\w*)\b/.exec(text);
  return Boolean(place && !/\b(?:bez|nie chce(?: isc)?(?: do| na)?|nie do)\s+$/.test(text.slice(0, place.index)));
}
