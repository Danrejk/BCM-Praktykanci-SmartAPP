export function formatPrice(
  pricePln: number | null | undefined,
  isFree: boolean | null | undefined,
  labels: { free: string; noData: string; currency: string }
): string {
  if (isFree === true || pricePln === 0) {
    return labels.free;
  }
  if (pricePln !== null && pricePln !== undefined && Number.isFinite(pricePln)) {
    const formatted = Number.isInteger(pricePln)
      ? String(pricePln)
      : pricePln.toFixed(2);
    return `${formatted} ${labels.currency}`;
  }
  return labels.noData;
}

export function formatEventTime(
  isoOrTime: string | null | undefined,
  noDataLabel: string
): string {
  if (!isoOrTime) {
    return noDataLabel;
  }
  const trimmed = isoOrTime.trim();
  if (!trimmed) {
    return noDataLabel;
  }
  if (/^\d{2}:\d{2}(:\d{2})?$/.test(trimmed)) {
    return trimmed.slice(0, 5);
  }
  const tIndex = trimmed.indexOf("T");
  if (tIndex !== -1 && trimmed.length >= tIndex + 6) {
    const timeCandidate = trimmed.slice(tIndex + 1, tIndex + 6);
    if (/^\d{2}:\d{2}$/.test(timeCandidate)) {
      return timeCandidate;
    }
  }
  return trimmed;
}

export function formatDistance(
  distanceKm: number | null | undefined,
  noDataLabel: string
): string {
  if (
    distanceKm === null ||
    distanceKm === undefined ||
    !Number.isFinite(distanceKm)
  ) {
    return noDataLabel;
  }
  return `${distanceKm.toFixed(1)} km`;
}

export function formatNullableText(
  value: string | null | undefined,
  noDataLabel: string
): string {
  if (value === null || value === undefined) {
    return noDataLabel;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : noDataLabel;
}

export function formatTriStateBoolean(
  value: boolean | null | undefined,
  labels: { yes: string; no: string; noData: string }
): string {
  if (value === true) {
    return labels.yes;
  }
  if (value === false) {
    return labels.no;
  }
  return labels.noData;
}

export function isSafeHttpUrl(url: string | null | undefined): boolean {
  if (!url) {
    return false;
  }
  try {
    const parsed = new URL(url.trim());
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}
