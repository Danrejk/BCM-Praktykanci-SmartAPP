import {
  Bus,
  Coffee,
  ExternalLink,
  Footprints,
  TramFront,
} from "lucide-react";
import { useUiPreferences } from "../../context/UiPreferencesContext";
import type { TransitLeg } from "../../types/api";
import {
  formatDistance,
  formatNullableText,
  isSafeHttpUrl,
} from "../../utils/formatters";

export interface TransitConnectorProps {
  leg: TransitLeg | null;
  breakBeforeMin: number;
  isFirstItem: boolean;
}

export function TransitConnector({
  leg,
  breakBeforeMin,
  isFirstItem,
}: TransitConnectorProps) {
  const { t, highContrast } = useUiPreferences();

  if (!leg && breakBeforeMin <= 0) {
    return null;
  }

  const isWalk = leg?.mode === "walk";
  const isBus = leg?.stop_type?.toUpperCase().includes("BUS") &&
    !leg?.stop_type?.toUpperCase().includes("TRAM");

  const ModeIcon = isWalk ? Footprints : isBus ? Bus : TramFront;

  return (
    <div
      className={`mx-3 my-1.5 rounded-md px-3 py-1.5 text-xs border border-dashed flex flex-wrap items-center justify-between gap-2 ${
        highContrast
          ? "bg-slate-50 text-black border-black"
          : "bg-[#efe4ca] text-desk-ink border-[#bfa982]"
      }`}
    >
      <div className="flex flex-wrap items-center gap-2 min-w-0">
        {leg && (
          <>
            <span className="inline-flex items-center gap-1 font-semibold">
              <ModeIcon
                className="h-3.5 w-3.5 text-desk-stamp shrink-0"
                aria-hidden="true"
              />
              <span>{isWalk ? t.transitWalk : t.transitPublic}</span>
            </span>

            <span className="font-mono font-semibold">
              {leg.duration_min} {t.transitMinutesUnit}
            </span>

            <span className="text-desk-inkMuted">
              ({formatDistance(leg.distance_km, t.noData)})
            </span>

            {!isWalk && (leg.from_stop || leg.to_stop) && (
              <span className="truncate max-w-[240px] text-[11px] text-desk-inkMuted">
                {formatNullableText(leg.from_stop, t.noData)} →{" "}
                {formatNullableText(leg.to_stop, t.noData)}
              </span>
            )}

            {isFirstItem && isWalk && (
              <span className="text-[11px] text-desk-inkMuted">
                ({t.transitFromStart})
              </span>
            )}
          </>
        )}

        {breakBeforeMin > 0 && (
          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-900 bg-amber-100/80 px-1.5 py-0.5 rounded">
            <Coffee className="h-3 w-3 shrink-0" aria-hidden="true" />
            <span>
              {t.transitBreakBefore}: {breakBeforeMin} {t.transitMinutesUnit}
            </span>
          </span>
        )}
      </div>

      {leg && isSafeHttpUrl(leg.route_url) && (
        <a
          href={leg.route_url}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 font-semibold text-desk-stamp hover:underline shrink-0"
        >
          <span>{t.transitOpenRoute}</span>
          <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
        </a>
      )}
    </div>
  );
}
