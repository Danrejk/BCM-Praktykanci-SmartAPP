import { useState } from "react";
import { formatNullableText, isSafeHttpUrl } from "../../utils/formatters";

export interface PostcardStampProps {
  category: string | null | undefined;
  imageUrl?: string | null;
  highContrast: boolean;
  noDataLabel: string;
  size?: "sm" | "md";
}

type CanonicalCategory =
  | "kultura"
  | "muzyka"
  | "warsztaty"
  | "sport"
  | "rodzina"
  | "spotkania"
  | "other";

function resolveCategoryKey(raw: string | null | undefined): CanonicalCategory {
  const normalized = (raw ?? "").trim().toLowerCase();
  if (
    normalized === "kultura" ||
    normalized === "muzyka" ||
    normalized === "warsztaty" ||
    normalized === "sport" ||
    normalized === "rodzina" ||
    normalized === "spotkania"
  ) {
    return normalized;
  }
  return "other";
}

function CategoryEngraving({ kind }: { kind: CanonicalCategory }) {
  switch (kind) {
    case "kultura":
      // Gdańsk shipyard cranes silhouette
      return (
        <svg
          viewBox="0 0 80 52"
          className="w-full h-full"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M6 46 H74" />
          <path d="M18 46 L23 18 L28 46" />
          <path d="M14 21 L44 10" />
          <path d="M23 18 L44 10" />
          <path d="M40 12 V26" />
          <path d="M48 46 L53 24 L58 46" />
          <path d="M44 26 L68 17" />
          <path d="M64 19 V30" />
        </svg>
      );
    case "muzyka":
      // Musical notes & philharmonic arch
      return (
        <svg
          viewBox="0 0 80 52"
          className="w-full h-full"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M10 44 H70" />
          <path d="M14 44 V26 C14 14 66 14 66 26 V44" opacity="0.45" />
          <circle cx="30" cy="34" r="4" fill="currentColor" />
          <circle cx="48" cy="30" r="4" fill="currentColor" />
          <path d="M34 34 V15 L52 11 V30" />
        </svg>
      );
    case "warsztaty":
      // Ceramic vase & craft tool
      return (
        <svg
          viewBox="0 0 80 52"
          className="w-full h-full"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M14 45 H66" />
          <path d="M32 16 H48 L45 23 C51 28 50 39 45 45 H35 C30 39 29 28 35 23 Z" />
          <path d="M20 38 L29 22" />
          <path d="M54 20 L60 40" />
        </svg>
      );
    case "sport":
      // Baltic wave & bicycle wheel motif
      return (
        <svg
          viewBox="0 0 80 52"
          className="w-full h-full"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <circle cx="24" cy="33" r="8" />
          <circle cx="52" cy="33" r="8" />
          <path d="M24 33 L36 20 H47 L52 33 M36 20 L40 33 H24" />
          <path d="M8 45 Q18 41 28 45 T48 45 T68 45" />
        </svg>
      );
    case "rodzina":
      // Gdańsk townhouse gable & family figures
      return (
        <svg
          viewBox="0 0 80 52"
          className="w-full h-full"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M12 45 H68" />
          <path d="M24 45 V23 L40 11 L56 23 V45" opacity="0.5" />
          <circle cx="33" cy="28" r="3" />
          <path d="M29 45 V35 C29 33 37 33 37 35 V45" />
          <circle cx="47" cy="31" r="2.5" />
          <path d="M44 45 V37 C44 35.5 50 35.5 50 37 V45" />
        </svg>
      );
    case "spotkania":
      // Open book & teacup
      return (
        <svg
          viewBox="0 0 80 52"
          className="w-full h-full"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M12 43 H68" />
          <path d="M16 38 C22 35 28 35 34 38 V21 C28 18 22 18 16 21 Z" />
          <path d="M34 38 C40 35 46 35 52 38 V21 C46 18 40 18 34 21 Z" />
          <path d="M56 28 H66 V35 C66 38 56 38 56 35 Z" />
          <path d="M66 30 C69 30 69 34 66 34" />
        </svg>
      );
    default:
      // Neutral Gdańsk compass/star emblem
      return (
        <svg
          viewBox="0 0 80 52"
          className="w-full h-full"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <circle cx="40" cy="26" r="14" />
          <path d="M40 10 V42 M24 26 H56" />
          <path d="M33 19 L47 33 M47 19 L33 33" opacity="0.55" />
        </svg>
      );
  }
}

export function PostcardStamp({
  category,
  imageUrl,
  highContrast,
  noDataLabel,
  size = "sm",
}: PostcardStampProps) {
  const [failedPhotoUrl, setFailedPhotoUrl] = useState<string | null>(null);
  const photoUrl = imageUrl && isSafeHttpUrl(imageUrl) ? imageUrl.trim() : null;
  const categoryKind = resolveCategoryKey(category);
  const categoryLabel = formatNullableText(category, noDataLabel);

  const containerSize = size === "md" ? "w-28" : "w-16";

  return (
    <div className="flex items-center justify-end gap-1">
      <svg
        viewBox="0 0 28 34"
        className={`pointer-events-none h-auto w-5 shrink-0 origin-right scale-125 opacity-[0.55] ${
          highContrast ? "text-black" : "text-desk-accent"
        }`}
        fill="none"
        stroke="currentColor"
        strokeWidth="1.2"
        strokeLinecap="round"
        aria-hidden="true"
      >
        <circle cx="14" cy="12" r="10.5" />
        <circle cx="14" cy="12" r="8" />
        <path d="M9 10 H19 M10 14 H18" />
        <path d="M3 26 q3 -3 6 0 t6 0 t6 0 t4 0" />
        <path d="M3 31 q3 -3 6 0 t6 0 t6 0 t4 0" />
      </svg>

      <div
        role="img"
        aria-label={categoryLabel}
        className={`postcard-stamp-frame ${containerSize} min-w-0 overflow-hidden p-0.5 ${
          highContrast ? "text-black" : "text-desk-woodDark"
        }`}
      >
        <div className={`w-full ${size === "md" ? "h-16" : "h-10"}`}>
          {photoUrl && photoUrl !== failedPhotoUrl ? (
            <img
              key={photoUrl}
              src={photoUrl}
              alt=""
              loading="lazy"
              decoding="async"
              onError={() => setFailedPhotoUrl(photoUrl)}
              className="h-full w-full object-cover"
            />
          ) : (
            <CategoryEngraving kind={categoryKind} />
          )}
        </div>
      </div>
    </div>
  );
}
