import { stripAccents } from "./gdanskDistricts";

const UNLIMITED_BUDGET = /\b(?:budzet\w*\s*[:=]?\s*(?:bez\s+(?:limitu|ograniczen)|nieograniczon\w*|200\s*\+(?:\s*(?:zl|pln))?)|bez\s+(?:limitu|ograniczen)\s+budzet\w*|(?:olej|pomin|zignoruj|odpusc|zdejmij|usun|znies)\s+(?:limit\s+)?budzet\w*|(?:no|without\s+a)\s+budget\s+limit|unlimited\s+budget)(?=$|[\s,.!?;])/g;
const STANDALONE_UNLIMITED = /^(?:bez limitu|bez ograniczen|nieograniczon\w*|200\s*\+(?:\s*(?:zl|pln))?|unlimited)[.!?]*$/;
const FILLER = /^(?:(?:ustaw|zmien|daj|prosze|mi|dobra|ok|okej|i|a|ale)(?:\s+|$))*$/;

export function extractUnlimitedBudget(message: string): { unlimited: boolean; interests: string } {
  const original = message.normalize("NFC");
  const normalized = stripAccents(original);
  if (STANDALONE_UNLIMITED.test(normalized.trim())) return { unlimited: true, interests: "" };

  let rest = "";
  let end = 0;
  for (const match of normalized.matchAll(UNLIMITED_BUDGET)) {
    if (/\b(?:nie|do not|don't)\s+$/.test(normalized.slice(0, match.index))) continue;
    rest += original.slice(end, match.index);
    end = match.index + match[0].length;
  }
  if (!end) return { unlimited: false, interests: message };

  rest += original.slice(end);
  const interests = rest.split(/[,;]+/).map((part) => part.trim()
    .replace(/[\s.!?]+$/, "").replace(/(?:\s+|^)(?:ale|i)\s*$/i, "").trim())
    .filter((part) => part && !FILLER.test(stripAccents(part))).join(", ");
  return { unlimited: true, interests };
}
