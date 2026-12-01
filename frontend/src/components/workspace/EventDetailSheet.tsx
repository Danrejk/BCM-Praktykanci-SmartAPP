import { useEffect } from "react";
import { createPortal } from "react-dom";
import {
  Accessibility,
  Building2,
  Clock,
  Coins,
  ExternalLink,
  MapPin,
  Paperclip,
  Trees,
  X,
} from "lucide-react";
import { useUiPreferences } from "../../context/UiPreferencesContext";
import {
  formatDistance,
  formatEventTime,
  formatNullableText,
  formatPrice,
  formatTriStateBoolean,
  isSafeHttpUrl,
} from "../../utils/formatters";
import type { ResolvedPlanStop } from "./PostcardColumn";

export interface EventDetailSheetProps {
  stop: ResolvedPlanStop;
  onClose: () => void;
  onToggleRainBackup: () => void;
}

export function EventDetailSheet({
  stop,
  onClose,
  onToggleRainBackup,
}: EventDetailSheetProps) {
  const { t, highContrast } = useUiPreferences();
  const { item, displayedEvent, isUsingRainBackup } = stop;

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  const triLabels = {
    yes: t.yes,
    no: t.no,
    noData: t.noData,
  };

  const a11yTiles = [
    {
      label: t.a11yStepFreeShort,
      value: formatTriStateBoolean(
        displayedEvent.accessibility?.step_free,
        triLabels
      ),
    },
    {
      label: t.a11yElevatorLabel,
      value: formatTriStateBoolean(
        displayedEvent.accessibility?.elevator,
        triLabels
      ),
    },
    {
      label: t.a11yToiletShort,
      value: formatTriStateBoolean(
        displayedEvent.accessibility?.accessible_toilet,
        triLabels
      ),
    },
    {
      label: t.a11yInductionLoopShort,
      value: formatTriStateBoolean(
        displayedEvent.accessibility?.induction_loop,
        triLabels
      ),
    },
  ];

  const indoorStatus =
    displayedEvent.is_indoor === true
      ? t.cardIndoorTag
      : displayedEvent.is_indoor === false
        ? t.cardOutdoorTag
        : t.noData;

  const priceDisplay = formatPrice(
    displayedEvent.price_pln,
    displayedEvent.is_free,
    {
      free: t.freePrice,
      noData: t.noData,
      currency: t.currencyPln,
    }
  );

  const officialEndDisplay = formatEventTime(displayedEvent.end_time, t.noData);
  const notesDisplay = formatNullableText(
    displayedEvent.accessibility?.notes,
    t.noData
  );

  const modalContent = (
    <div
      onClick={onClose}
      aria-label={t.detailBackdropCloseAria}
      className={`fixed inset-0 z-[2000] flex items-center justify-center p-4 postcard-backdrop-enter ${
        highContrast ? "bg-black/80" : "bg-black/60 backdrop-blur-[2px]"
      }`}
    >
      <aside
        role="dialog"
        aria-modal="true"
        aria-label={displayedEvent.title}
        onClick={(e) => e.stopPropagation()}
        className={`w-[760px] max-w-[94vw] postcard-modal-ratio max-h-[92vh] overflow-hidden rounded-xl postcard-modal-enter border ${
          highContrast
            ? "bg-white text-black border-4 border-black"
            : "bg-desk-paper text-desk-ink border-2 border-desk-border shadow-lifted"
        }`}
      >
        <div className="grid grid-cols-[1.1fr_0.9fr] h-full p-5 gap-5">
          {/* Left Column: Header + Time/Price + Clamped Description + Location */}
          <div
            className={`flex flex-col min-h-0 pr-5 border-r border-dashed ${
              highContrast ? "border-black" : "border-desk-border"
            }`}
          >
            {/* 1. Header */}
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2 mb-1.5">
                <span
                  className={`inline-flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold shrink-0 ${
                    highContrast
                      ? "bg-black text-white"
                      : "bg-desk-accent text-white"
                  }`}
                >
                  {item.order}
                </span>
                <span
                  className={`px-2 py-0.5 rounded text-xs font-serif font-bold uppercase border border-dashed ${
                    highContrast
                      ? "bg-white text-black border-black"
                      : "border-desk-stamp text-desk-stamp"
                  }`}
                >
                  {formatNullableText(displayedEvent.category, t.noData)}
                </span>
              </div>

              <h2 className="font-serif font-bold text-lg text-desk-ink leading-tight line-clamp-2">
                {displayedEvent.title}
              </h2>
            </div>

            {/* 2. Compact Time & Price Bar */}
            <div
              className={`mt-3 rounded-lg border p-2.5 text-xs flex flex-wrap items-center justify-between gap-2 ${
                highContrast
                  ? "bg-white border-2 border-black"
                  : "bg-desk-paperAged/70 border-desk-border"
              }`}
            >
              <div className="min-w-0 space-y-0.5">
                <div className="flex items-center gap-1.5 font-mono font-bold text-desk-ink">
                  <Clock
                    className="h-3.5 w-3.5 text-desk-accent shrink-0"
                    aria-hidden="true"
                  />
                  <span>
                    {item.scheduled_start} – {item.scheduled_end_est}
                  </span>
                </div>
                {item.place_kind ? (
                  item.place_opening_hours && (
                    <div className="text-[11px] text-desk-inkMuted">OSM: {item.place_opening_hours}</div>
                  )
                ) : (
                  <div className="text-[11px] text-desk-inkMuted">
                    ({t.cardOfficialEnd}: {officialEndDisplay})
                  </div>
                )}
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <Coins
                  className="h-3.5 w-3.5 text-desk-brass shrink-0"
                  aria-hidden="true"
                />
                <strong className="text-sm text-desk-ink">
                  {priceDisplay}
                </strong>
              </div>
            </div>

            {/* 3. Description (clamped, zero scrollbar) */}
            <section className="mt-3 min-h-0">
              <h3 className="font-bold text-desk-ink uppercase tracking-wider text-[11px] mb-1">
                {t.detailDescriptionHeading}
              </h3>
              <p className="text-sm text-desk-ink leading-snug line-clamp-5">
                {formatNullableText(displayedEvent.description, t.noData)}
              </p>
            </section>

            {/* 4. Location at Bottom */}
            <section
              className={`mt-auto pt-2.5 border-t text-xs space-y-1 ${
                highContrast ? "border-black" : "border-desk-border"
              }`}
            >
              <div className="flex items-start gap-1.5 min-w-0">
                <MapPin
                  className="h-3.5 w-3.5 text-desk-stamp shrink-0 mt-0.5"
                  aria-hidden="true"
                />
                <span className="line-clamp-1">
                  <strong>{displayedEvent.venue_name}</strong>
                </span>
              </div>

              <div className="text-desk-inkMuted line-clamp-1">
                {t.detailAddressLabel}:{" "}
                <strong className="text-desk-ink">
                  {formatNullableText(displayedEvent.address, t.noData)}
                </strong>
              </div>

              <div className="flex items-center justify-between gap-2 text-[11px]">
                <span className="truncate text-desk-inkMuted">
                  {t.detailDistrictLabel}:{" "}
                  <strong className="text-desk-ink">
                    {formatNullableText(displayedEvent.district, t.noData)}
                  </strong>
                </span>
                <span className="shrink-0 text-desk-inkMuted">
                  <strong className="text-desk-ink">
                    {formatDistance(displayedEvent.distance_km, t.noData)}
                  </strong>
                </span>
                <span className="inline-flex items-center gap-1 shrink-0 text-desk-inkMuted">
                  {displayedEvent.is_indoor === true ? (
                    <Building2 className="h-3 w-3 shrink-0" aria-hidden="true" />
                  ) : (
                    <Trees className="h-3 w-3 shrink-0" aria-hidden="true" />
                  )}
                  <span>{indoorStatus}</span>
                </span>
              </div>
            </section>
          </div>

          {/* Right Column: A11y Matrix 2x2 + Notes + Optional Plan B + Footer */}
          <div className="flex flex-col justify-between h-full min-h-0">
            {/* 1. Top Bar */}
            <div className="flex items-start justify-between gap-2">
              <h3 className="font-bold text-desk-ink uppercase tracking-wider text-[11px] flex items-center gap-1.5 pt-1">
                <Accessibility
                  className="h-4 w-4 text-desk-accent shrink-0"
                  aria-hidden="true"
                />
                <span>{t.detailAccessibilityHeading}</span>
              </h3>

              <button
                type="button"
                onClick={onClose}
                aria-label={t.detailCloseButton}
                className={`p-1.5 rounded-md border shrink-0 transition-colors ${
                  highContrast
                    ? "bg-white text-black border-2 border-black hover:bg-slate-200"
                    : "bg-desk-paperAged text-desk-ink border-desk-border hover:bg-white"
                }`}
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            {/* 2. C3 Matrix 2x2 + Notes */}
            <section className="my-2 space-y-2 min-w-0">
              <div className="grid grid-cols-2 gap-1.5 text-xs">
                {a11yTiles.map((tile) => (
                  <div
                    key={tile.label}
                    className={`rounded border px-2 py-1.5 min-w-0 ${
                      highContrast
                        ? "bg-white border-2 border-black"
                        : "bg-desk-paperAged/60 border-desk-border"
                    }`}
                  >
                    <div className="text-[10px] text-desk-inkMuted truncate">
                      {tile.label}
                    </div>
                    <div className="font-semibold text-desk-ink truncate">
                      {tile.value}
                    </div>
                  </div>
                ))}
              </div>

              <div
                className={`rounded border px-2.5 py-1.5 text-xs ${
                  highContrast
                    ? "bg-white border-2 border-black"
                    : "bg-desk-paperAged/60 border-desk-border"
                }`}
              >
                <span className="text-[10px] uppercase tracking-wider text-desk-inkMuted font-semibold block">
                  {t.a11yNotesLabel}
                </span>
                <p className="text-desk-ink line-clamp-2 leading-snug">
                  {notesDisplay}
                </p>
              </div>
            </section>

            {/* 3. Optional Plan B Box */}
            {item.backup_indoor_event && (
              <section
                className={`rounded-lg border p-2.5 space-y-1.5 text-xs ${
                  highContrast
                    ? "bg-white border-2 border-black"
                    : "bg-[#edf3f7] border-[#b7cad8]"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-desk-ink uppercase tracking-wider text-[10px] inline-flex items-center gap-1">
                    <Paperclip className="h-3 w-3 shrink-0" aria-hidden="true" />
                    <span>{t.detailBackupHeading}</span>
                  </span>
                </div>
                <p className="font-semibold text-desk-ink line-clamp-1">
                  {isUsingRainBackup
                    ? item.event.title
                    : item.backup_indoor_event.title}
                </p>
                <button
                  type="button"
                  onClick={onToggleRainBackup}
                  className={`w-full px-2.5 py-1 rounded font-semibold text-[11px] transition-colors ${
                    highContrast
                      ? "bg-black text-white hover:bg-slate-800"
                      : "bg-sky-900 hover:bg-sky-950 text-white"
                  }`}
                >
                  {isUsingRainBackup
                    ? t.detailRestorePrimaryButton
                    : t.detailUseBackupButton}
                </button>
              </section>
            )}

            {/* 4. Footer */}
            <div
              className={`mt-auto pt-2.5 border-t flex items-center justify-between gap-2 ${
                highContrast ? "border-black" : "border-desk-border"
              }`}
            >
              <span className="text-xs text-desk-inkMuted truncate min-w-0">
                {t.cardSourceLabel}:{" "}
                <strong className="text-desk-ink">
                  {displayedEvent.source_name}
                </strong>
              </span>

              {isSafeHttpUrl(displayedEvent.source_url) && (
                <a
                  href={displayedEvent.source_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={`px-3 py-1.5 rounded-lg font-semibold text-xs inline-flex items-center gap-1.5 shrink-0 transition-colors ${
                    highContrast
                      ? "bg-black text-white hover:bg-slate-800"
                      : "bg-desk-accent hover:bg-desk-accentHover text-white"
                  }`}
                >
                  <span>{t.detailVisitSourceButton}</span>
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                </a>
              )}
            </div>
          </div>
        </div>
      </aside>
    </div>
  );

  return createPortal(modalContent, document.body);
}
