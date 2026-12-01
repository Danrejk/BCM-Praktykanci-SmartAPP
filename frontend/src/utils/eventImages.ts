import { isSafeHttpUrl } from "./formatters";

const BASE_PATH = "/images/postcards";

const CATEGORY_IMAGE_MAP: Record<string, string> = {
  muzyka: `${BASE_PATH}/muzyka.svg`,
  warsztaty: `${BASE_PATH}/warsztaty.svg`,
  rodzina: `${BASE_PATH}/rodzina.svg`,
  sport: `${BASE_PATH}/sport.svg`,
  spotkania: `${BASE_PATH}/spotkania.svg`,
  kultura: `${BASE_PATH}/kultura.svg`,
  teatr: `${BASE_PATH}/kultura.svg`,
  wystawa: `${BASE_PATH}/kultura.svg`,
  spacer: `${BASE_PATH}/sport.svg`,
};

const DEFAULT_POSTCARD_IMAGE = `${BASE_PATH}/default.svg`;

/**
 * Returns a deterministic local vintage-postcard illustration for a given event category.
 */
export function getFallbackEventImage(category?: string | null): string {
  if (!category) {
    return DEFAULT_POSTCARD_IMAGE;
  }
  const normalized = category.trim().toLowerCase();
  if (CATEGORY_IMAGE_MAP[normalized]) {
    return CATEGORY_IMAGE_MAP[normalized];
  }
  for (const [key, path] of Object.entries(CATEGORY_IMAGE_MAP)) {
    if (normalized.includes(key)) {
      return path;
    }
  }
  return DEFAULT_POSTCARD_IMAGE;
}

/**
 * Resolves the best safe image URL for an event, falling back to a local category postcard.
 */
export function getEventImageUrl(
  imageUrl?: string | null,
  category?: string | null
): string {
  if (imageUrl && isSafeHttpUrl(imageUrl)) {
    return imageUrl.trim();
  }
  return getFallbackEventImage(category);
}
