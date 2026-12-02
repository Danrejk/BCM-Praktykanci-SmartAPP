import { stripAccents } from "./gdanskDistricts";

const AFTER_WALK = /\bpo\s+(?:(?:tym|pierwszym|drugim|ostatnim)\s+)?(?:spacer\w*|parku)\b/;

export function refersToAfterWalk(message: string): boolean {
  return AFTER_WALK.test(stripAccents(message.toLowerCase()));
}

export function isSpokenExhibitionRequest(message: string): boolean {
  const text = stripAccents(message.toLowerCase());
  return Array.from(text.matchAll(/\b(?:wystaw(?:a|y|e|ie|ach|ami|om)?|exhibitions?)\b|вистав[\p{L}]*/gu))
    .some((match) => !/\b(?:bez|nie chce(?: isc)?(?: na)?)\s+$/.test(text.slice(0, match.index)));
}

export function isSpokenPlaceAddition(message: string): boolean {
  const text = stripAccents(message.toLowerCase());
  if (isSpokenExhibitionRequest(text)) return false;
  const command = /\b(?:dodaj|dodajmy|dodac|dorzuc|dorzucmy|dorzucic|dopisz|dopisac|dolacz|dolaczyc|add)\b/.exec(text);
  return Boolean(command && !/\b(?:nie|do not)\s+$/.test(text.slice(0, command.index))) &&
    /\b(?:park\w*|spacer\w*|kawiarni\w*|cukierni\w*|kaw[aey]|muze\w*)\b/.test(text.replace(AFTER_WALK, " "));
}

export function isSpokenPlaceRequest(message: string): boolean {
  const text = stripAccents(message.toLowerCase());
  if (/\b(?:tylko|wylacznie|wroc do|wrocmy do)\s+(?:organizowan\w+\s+)?(?:wydarzen|event)/.test(text)) return false;
  if (/\b(?:bez|zadn\w*|nie chce(?:\s+(?:uczestniczyc|brac udzialu|isc)\s+(?:w|na))?|nie mam ochoty(?:\s+na)?)\s+(?:organizowan\w*\s+)?(?:event\w*|wydarzen\w*)\b|\b(?:tylko|wylacznie)\s+stal\w+\s+miejsc\w*\b/.test(text)) return true;
  if (isSpokenExhibitionRequest(text) || /\b(?:koncert\w*|warsztat\w*|spektakl\w*|zorganizowan\w+ spacer\w*)\b/.test(text)) return false;
  const target = text.replace(AFTER_WALK, " ");
  const place = /\b(?:park\w*|spacer\w*|kawiarni\w*|cukierni\w*|kaw[aey]|muze\w*)\b/.exec(target);
  return Boolean(place && !/\b(?:bez|nie chce(?: isc)?(?: do| na)?|nie do)\s+$/.test(target.slice(0, place.index)));
}
