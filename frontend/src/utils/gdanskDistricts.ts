export interface DistrictCoords {
  name: string;
  lat: number;
  lng: number;
}

export const GDANSK_CENTER = { lat: 54.352, lng: 18.6466 } as const;

export const GDANSK_DISTRICTS: readonly DistrictCoords[] = [
  { name: "Śródmieście", lat: 54.352, lng: 18.6466 },
  { name: "Główne Miasto", lat: 54.3485, lng: 18.6532 },
  { name: "Stare Miasto", lat: 54.3552, lng: 18.6475 },
  { name: "Wrzeszcz", lat: 54.3774, lng: 18.6056 },
  { name: "Wrzeszcz Górny", lat: 54.3755, lng: 18.5985 },
  { name: "Wrzeszcz Dolny", lat: 54.3842, lng: 18.6184 },
  { name: "Zaspa", lat: 54.3941, lng: 18.6042 },
  { name: "Zaspa-Młyniec", lat: 54.3916, lng: 18.6001 },
  { name: "Zaspa-Rozstaje", lat: 54.3988, lng: 18.6104 },
  { name: "Przymorze", lat: 54.4079, lng: 18.5955 },
  { name: "Przymorze Wielkie", lat: 54.4106, lng: 18.6031 },
  { name: "Przymorze Małe", lat: 54.4068, lng: 18.5829 },
  { name: "Oliwa", lat: 54.4105, lng: 18.5608 },
  { name: "Żabianka", lat: 54.4198, lng: 18.5754 },
  { name: "Jelitkowo", lat: 54.4264, lng: 18.5902 },
  { name: "Brzeźno", lat: 54.4076, lng: 18.6305 },
  { name: "Nowy Port", lat: 54.4036, lng: 18.6653 },
  { name: "Letnica", lat: 54.3912, lng: 18.643 },
  { name: "Młyniska", lat: 54.3736, lng: 18.641 },
  { name: "Aniołki", lat: 54.3652, lng: 18.6261 },
  { name: "Siedlce", lat: 54.3484, lng: 18.6148 },
  { name: "Suchanino", lat: 54.3578, lng: 18.6042 },
  { name: "Morena", lat: 54.3568, lng: 18.5794 },
  { name: "Piecki-Migowo", lat: 54.3568, lng: 18.5794 },
  { name: "Chełm", lat: 54.3312, lng: 18.6156 },
  { name: "Orunia", lat: 54.3245, lng: 18.6388 },
  { name: "Orunia Górna", lat: 54.3168, lng: 18.6164 },
  { name: "Ujeścisko-Łostowice", lat: 54.3165, lng: 18.5901 },
  { name: "Łostowice", lat: 54.3125, lng: 18.5988 },
  { name: "Jasień", lat: 54.3375, lng: 18.5458 },
  { name: "Kokoszki", lat: 54.3561, lng: 18.4872 },
  { name: "Matarnia", lat: 54.3765, lng: 18.4975 },
  { name: "Osowa", lat: 54.4262, lng: 18.4774 },
  { name: "VII Dwór", lat: 54.3897, lng: 18.5698 },
  { name: "Strzyża", lat: 54.3879, lng: 18.5835 },
  { name: "Stogi", lat: 54.3694, lng: 18.7145 },
  { name: "Przeróbka", lat: 54.3649, lng: 18.6881 },
  { name: "Olszynka", lat: 54.3358, lng: 18.6744 },
  { name: "Wyspa Sobieszewska", lat: 54.3342, lng: 18.8285 },
] as const;

export const DEFAULT_ORIGIN_DISTRICT = "Śródmieście";

export function haversineKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const r = 6371.0;
  const p1 = (lat1 * Math.PI) / 180;
  const p2 = (lat2 * Math.PI) / 180;
  const dp = ((lat2 - lat1) * Math.PI) / 180;
  const dl = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dp / 2) ** 2 +
    Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) ** 2;
  return 2 * r * Math.asin(Math.min(1, Math.sqrt(a)));
}

export interface NearestDistrictMatch {
  district: string;
  distanceKm: number;
  isWithinGdanskBounds: boolean;
}

export function nearestGdanskDistrict(
  lat: number,
  lng: number
): NearestDistrictMatch {
  let bestDistrict = DEFAULT_ORIGIN_DISTRICT;
  let bestDistance = Number.POSITIVE_INFINITY;

  for (const item of GDANSK_DISTRICTS) {
    const dist = haversineKm(lat, lng, item.lat, item.lng);
    if (dist < bestDistance) {
      bestDistance = dist;
      bestDistrict = item.name;
    }
  }

  const distFromCenter = haversineKm(
    lat,
    lng,
    GDANSK_CENTER.lat,
    GDANSK_CENTER.lng
  );

  return {
    district: bestDistrict,
    distanceKm: bestDistance,
    isWithinGdanskBounds: distFromCenter <= 25.0,
  };
}

export function stripAccents(value: string): string {
  return value
    .toLowerCase()
    .replace(/ł/g, "l")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

export function findDistrictCoords(
  query: string | null | undefined
): { lat: number; lng: number } {
  if (!query) {
    return GDANSK_CENTER;
  }
  const normalized = stripAccents(query.trim());
  const exact = GDANSK_DISTRICTS.find(
    (d) => stripAccents(d.name) === normalized
  );
  if (exact) {
    return { lat: exact.lat, lng: exact.lng };
  }
  const partial = GDANSK_DISTRICTS.find(
    (d) =>
      normalized.includes(stripAccents(d.name)) ||
      stripAccents(d.name).includes(normalized)
  );
  if (partial) {
    return { lat: partial.lat, lng: partial.lng };
  }
  return GDANSK_CENTER;
}
