import { stripAccents } from "./gdanskDistricts";

const PLAN_B_PATTERNS = [
  /\bplan(?:u|em)?\s*b\b/,
  /\b(?:wariant|opcj[ae])\s*(?:na\s+)?deszcz\w*\b/,
  /\b(?:przelacz|pokaz|zmien|chce|daj|otworz).*\b(?:pod\s+dachem|w\s+razie\s+deszczu|na\s+deszcz)\b/,
  /^(?:pod\s+dachem|tylko\s+pod\s+dachem|pada\s+deszcz|w\s+razie\s+deszczu|na\s+deszcz|indoor|rain\s+plan|plan\s+b)[.!?]?$/,
];

const PLAN_A_PATTERNS = [
  /\bplan(?:u|em)?\s*a\b/,
  /\b(?:wroc|powrot|przelacz|pokaz)\b.*\b(?:plan(?:u|em)?\s*a|podstawow\w*|glown\w*)\b/,
];

/**
 * Detects pure Plan A / Plan B tab-switch commands so switching to the ready-made
 * rainy-day Plan B never overwrites Plan A.
 */
export function detectPlanTabSwitchCommand(text?: string | null): "A" | "B" | null {
  if (!text || !text.trim()) return null;
  const norm = stripAccents(text.trim()).replace(/\s+/g, " ");
  if (PLAN_A_PATTERNS.some((re) => re.test(norm))) {
    return "A";
  }
  if (PLAN_B_PATTERNS.some((re) => re.test(norm))) {
    return "B";
  }
  return null;
}
