import { useEffect, useMemo, useRef, useState } from "react";
import {
  BookmarkCheck,
  ChevronDown,
  ChevronUp,
  Loader2,
  LocateFixed,
  MapPin,
  Search,
} from "lucide-react";
import { useUiPreferences } from "../../context/UiPreferencesContext";
import {
  GDANSK_DISTRICTS,
  nearestGdanskDistrict,
  stripAccents,
} from "../../utils/gdanskDistricts";

export type OriginCoords = { lat: number; lng: number };

export interface LocationSelectorProps {
  value: string;
  onChange: (nextOrigin: string, coords?: OriginCoords) => void;
  highlighted?: boolean;
  compact?: boolean;
}

export function LocationSelector({
  value,
  onChange,
  highlighted = false,
  compact = false,
}: LocationSelectorProps) {
  const { t, highContrast, setSavedOriginDistrict } = useUiPreferences();
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  const [searchFilter, setSearchFilter] = useState("");
  const [isLocating, setIsLocating] = useState(false);
  const [gpsFeedback, setGpsFeedback] = useState<string | null>(null);
  const gpsRequest = useRef(0);

  useEffect(() => {
    return () => {
      gpsRequest.current += 1;
    };
  }, []);

  const filteredDistricts = useMemo(() => {
    const q = stripAccents(searchFilter.trim());
    if (!q) {
      return GDANSK_DISTRICTS;
    }
    return GDANSK_DISTRICTS.filter((d) => stripAccents(d.name).includes(q));
  }, [searchFilter]);

  const handleOriginUpdate = (nextVal: string) => {
    gpsRequest.current += 1;
    setIsLocating(false);
    setGpsFeedback(null);
    onChange(nextVal);
    setSavedOriginDistrict(nextVal);
  };

  const handleUseGps = () => {
    setGpsFeedback(null);
    if (
      typeof navigator === "undefined" ||
      !navigator.geolocation ||
      typeof navigator.geolocation.getCurrentPosition !== "function"
    ) {
      setGpsFeedback(t.gpsUnsupported);
      return;
    }

    setIsLocating(true);
    const requestId = ++gpsRequest.current;
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        if (requestId !== gpsRequest.current) return;
        setIsLocating(false);
        const { latitude: lat, longitude: lng } = pos.coords;
        const match = nearestGdanskDistrict(lat, lng);
        if (!match.isWithinGdanskBounds) {
          setGpsFeedback(t.gpsOutsideGdanskNotice);
          return;
        }
        onChange(`${match.district} (GPS)`, { lat, lng });
        setIsDropdownOpen(false);
      },
      () => {
        if (requestId !== gpsRequest.current) return;
        setIsLocating(false);
        setGpsFeedback(t.gpsPermissionDenied);
      },
      { enableHighAccuracy: true, timeout: 8000, maximumAge: 0 }
    );
  };

  return (
    <div
      className={`rounded-lg p-2.5 transition-colors border ${
        highlighted
          ? highContrast
            ? "border-2 border-blue-700 bg-amber-50"
            : "border-amber-500 bg-amber-50/80 ring-2 ring-amber-400/50"
          : highContrast
            ? "border-black bg-white"
            : "border-desk-border bg-white/75"
      }`}
    >
      <div className="flex items-center justify-between gap-2 mb-1.5">
        <label
          htmlFor="origin-location-input"
          className="text-xs font-bold text-desk-ink flex items-center gap-1.5"
        >
          <MapPin className="h-3.5 w-3.5 text-desk-accent shrink-0" aria-hidden="true" />
          <span>{t.fieldOriginLabel}</span>
        </label>

        <span className="inline-flex items-center gap-1 text-[11px] text-desk-inkMuted shrink-0">
          <BookmarkCheck className="h-3 w-3 shrink-0" aria-hidden="true" />
          <span>{t.originSavedBadge}</span>
        </span>
      </div>

      <div
        className={
          compact
            ? "flex flex-col gap-1.5"
            : "flex flex-wrap items-center gap-2"
        }
      >
        <input
          id="origin-location-input"
          type="text"
          value={value}
          onChange={(e) => handleOriginUpdate(e.target.value)}
          placeholder={t.fieldOriginPlaceholder}
          className={`${
            compact ? "w-full" : "flex-1 min-w-[180px]"
          } rounded-md px-3 py-1.5 text-sm border ${
            highContrast
              ? "bg-white text-black border-2 border-black"
              : "bg-desk-paper text-desk-ink border-desk-border"
          }`}
        />

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={handleUseGps}
            disabled={isLocating}
            className={`shrink-0 px-2.5 py-1.5 rounded-md text-xs font-semibold border flex items-center gap-1.5 transition-colors ${
              highContrast
                ? "bg-slate-900 text-white border-black hover:bg-black"
                : "bg-desk-stamp text-white border-desk-stamp hover:opacity-90"
            } disabled:opacity-60`}
          >
            {isLocating ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" aria-hidden="true" />
            ) : (
              <LocateFixed className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            )}
            <span>{isLocating ? t.originLocatingGps : t.originUseGps}</span>
          </button>

          <button
            type="button"
            aria-expanded={isDropdownOpen}
            onClick={() => setIsDropdownOpen((prev) => !prev)}
            className={`shrink-0 px-2.5 py-1.5 rounded-md text-xs font-medium border flex items-center gap-1 transition-colors ${
              highContrast
                ? "bg-white text-black border-2 border-black hover:bg-slate-100"
                : "bg-desk-paperAged text-desk-ink border-desk-border hover:bg-[#e8dcc0]"
            }`}
          >
            <span>{t.originChooseDistrict}</span>
            {isDropdownOpen ? (
              <ChevronUp className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            )}
          </button>
        </div>
      </div>

      <p className="mt-1 text-[11px] text-desk-inkMuted">
        {t.originCustomAddressHint}
      </p>

      {gpsFeedback && (
        <p
          role="status"
          aria-live="polite"
          className="mt-1.5 text-xs font-medium text-amber-900 bg-amber-50 border border-amber-300 rounded px-2.5 py-1"
        >
          {gpsFeedback}
        </p>
      )}

      {isDropdownOpen && (
        <div
          className={`mt-2 rounded-md border p-2.5 ${
            highContrast
              ? "bg-white border-2 border-black"
              : "bg-desk-paper border-desk-border shadow-inner"
          }`}
        >
          <div className="relative mb-2">
            <Search
              className="h-3.5 w-3.5 text-desk-inkMuted absolute left-2.5 top-1/2 -translate-y-1/2"
              aria-hidden="true"
            />
            <input
              type="text"
              value={searchFilter}
              onChange={(e) => setSearchFilter(e.target.value)}
              placeholder={t.originSearchDistrictPlaceholder}
              aria-label={t.originSearchDistrictPlaceholder}
              className={`w-full rounded pl-8 pr-2.5 py-1 text-xs border ${
                highContrast
                  ? "bg-white text-black border-black"
                  : "bg-white text-desk-ink border-desk-border"
              }`}
            />
          </div>

          <div
            className={`grid ${
              compact ? "grid-cols-2" : "grid-cols-4"
            } gap-1.5 max-h-36 overflow-y-auto desk-scroll pr-1`}
          >
            {filteredDistricts.map((district) => {
              const selected =
                stripAccents(value.trim()) === stripAccents(district.name);
              return (
                <button
                  key={district.name}
                  type="button"
                  onClick={() => {
                    handleOriginUpdate(district.name);
                    setIsDropdownOpen(false);
                  }}
                  className={`text-left px-2 py-1 rounded text-xs truncate border transition-colors ${
                    selected
                      ? highContrast
                        ? "bg-amber-300 text-black border-black font-bold"
                        : "bg-desk-accent text-white border-desk-accent font-semibold"
                      : highContrast
                        ? "bg-slate-50 text-black border-black hover:bg-slate-200"
                        : "bg-desk-paperAged text-desk-ink border-desk-border hover:bg-[#e5d7b8]"
                  }`}
                >
                  {district.name}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
