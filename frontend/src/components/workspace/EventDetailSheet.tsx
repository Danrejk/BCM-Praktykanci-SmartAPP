import { useEffect } from "react";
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
import { TransitConnector } from "./TransitConnector";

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

  const a11yRows = [
    {
      label: t.a11yStepFreeLabel,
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
      label: t.a11yToiletLabel,
      value: formatTriStateBoolean(
        displayedEvent.accessibility?.accessible_toilet,
        triLabels
      ),
    },
    {
      label: t.a11yInductionLoopLabel,
      value: formatTriStateBoolean(
        displayedEvent.accessibility?.induction_loop,
        triLabels
      ),
    },
    {
      label: t.a11yNotesLabel,
      value: formatNullableText(
        displayedEvent.accessibility?.notes,
        t.noData
      ),
    },
  ];

  const indoorStatus =
    displayedEvent.is_indoor === true
      ? t.cardIndoorTag
      : displayedEvent.is_indoor === false
        ? t.cardOutdoorTag
        : t.noData;

  return (
    <aside
      role="dialog"
      aria-modal="false"
      aria-label={displayedEvent.title}
      className={`absolute left-6 top-14 bottom-6 w-[480px] max-w-[calc(100%-3rem)] z-[1100] rounded-xl flex flex-col overflow-hidden border ${
        highContrast
          ? "bg-white text-black border-4 border-black"
          : "bg-desk-paper text-desk-ink border-2 border-desk-border shadow-lifted"
      }`}
    >
      {/* Header Bar */}
      <div
        className={`px-5 py-3.5 border-b flex items-start justify-between gap-3 shrink-0 ${
          highContrast
            ? "bg-slate-100 border-b-2 border-black"
            : "bg-desk-paperAged border-desk-border"
        }`}
      >
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2 mb-1">
            <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-desk-accent text-white text-xs font-bold">
              {item.order}
            </span>
            <span className="px-2 py-0.5 rounded text-xs font-serif font-bold uppercase border border-dashed border-desk-stamp text-desk-stamp">
              {formatNullableText(displayedEvent.category, t.noData)}
            </span>
            <span className="inline-flex items-center gap-1 text-xs text-desk-inkMuted">
              {displayedEvent.is_indoor === true ? (
                <Building2 className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <Trees className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span>{indoorStatus}</span>
            </span>
          </div>

          <h2 className="font-serif font-bold text-lg text-desk-ink leading-snug">
            {displayedEvent.title}
          </h2>
        </div>

        <button
          type="button"
          onClick={onClose}
          aria-label={t.detailCloseButton}
          className={`p-1.5 rounded-md border shrink-0 transition-colors ${
            highContrast
              ? "bg-white text-black border-black hover:bg-slate-200"
              : "bg-desk-paper text-desk-ink border-desk-border hover:bg-white"
          }`}
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      {/* Scrollable Dossier Body */}
      <div className="flex-1 min-h-0 overflow-y-auto desk-scroll p-5 space-y-4 text-xs">
        {/* Schedule & Price Summary */}
        <section className="rounded-lg border border-desk-border bg-white/75 p-3 space-y-1.5">
          <h3 className="font-bold text-desk-ink uppercase tracking-wider text-[11px] flex items-center gap-1.5">
            <Clock className="h-3.5 w-3.5 text-desk-accent" aria-hidden="true" />
            <span>{t.detailScheduleHeading}</span>
          </h3>
          <div className="grid grid-cols-2 gap-2 pt-1">
            <div>
              <span className="text-desk-inkMuted">{t.cardScheduledWindow}: </span>
              <strong className="font-mono">
                {item.scheduled_start} – {item.scheduled_end_est}
              </strong>
            </div>
            {!item.place_kind && <div>
              <span className="text-desk-inkMuted">{t.cardOfficialEnd}: </span>
              <strong>{formatEventTime(displayedEvent.end_time, t.noData)}</strong>
            </div>}
            <div className="col-span-2 flex items-center gap-1.5">
              <Coins className="h-3.5 w-3.5 text-desk-brass" aria-hidden="true" />
              <span className="text-desk-inkMuted">{t.cardPriceLabel}: </span>
              <strong className="text-sm">
                {formatPrice(
                  displayedEvent.price_pln,
                  displayedEvent.is_free,
                  {
                    free: t.freePrice,
                    noData: t.noData,
                    currency: t.currencyPln,
                  }
                )}
              </strong>
            </div>
          </div>
        </section>

        {/* Full Event Description */}
        <section>
          <h3 className="font-bold text-desk-ink uppercase tracking-wider text-[11px] mb-1">
            {t.detailDescriptionHeading}
          </h3>
          <p className="text-sm text-desk-ink leading-relaxed whitespace-pre-line">
            {formatNullableText(displayedEvent.description, t.noData)}
          </p>
        </section>

        {/* Venue, Exact Address, District & Transit Leg */}
        <section className="rounded-lg border border-desk-border bg-white/75 p-3 space-y-2">
          <h3 className="font-bold text-desk-ink uppercase tracking-wider text-[11px] flex items-center gap-1.5">
            <MapPin className="h-3.5 w-3.5 text-desk-stamp" aria-hidden="true" />
            <span>{t.detailLocationHeading}</span>
          </h3>
          <div className="space-y-1">
            <div>
              <span className="text-desk-inkMuted">{t.cardVenueLabel}: </span>
              <strong>{displayedEvent.venue_name}</strong>
            </div>
            <div>
              <span className="text-desk-inkMuted">{t.detailAddressLabel}: </span>
              <strong>
                {formatNullableText(displayedEvent.address, t.noData)}
              </strong>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span>
                <span className="text-desk-inkMuted">
                  {t.detailDistrictLabel}:{" "}
                </span>
                <strong>
                  {formatNullableText(displayedEvent.district, t.noData)}
                </strong>
              </span>
              <span>
                <span className="text-desk-inkMuted">
                  {t.cardDistanceLabel}:{" "}
                </span>
                <strong>
                  {formatDistance(displayedEvent.distance_km, t.noData)}
                </strong>
              </span>
            </div>
          </div>

          <TransitConnector
            leg={item.transit_from_prev}
            breakBeforeMin={item.break_before_min}
            isFirstItem={item.order === 1}
          />
        </section>

        {/* Full C3 Architectural Accessibility Matrix */}
        <section className="rounded-lg border border-desk-border bg-white/75 p-3">
          <h3 className="font-bold text-desk-ink uppercase tracking-wider text-[11px] flex items-center gap-1.5 mb-2">
            <Accessibility
              className="h-4 w-4 text-desk-accent"
              aria-hidden="true"
            />
            <span>{t.detailAccessibilityHeading}</span>
          </h3>

          <dl className="divide-y divide-desk-border/70">
            {a11yRows.map((row) => (
              <div
                key={row.label}
                className="py-1.5 flex items-start justify-between gap-3"
              >
                <dt className="text-desk-inkMuted">{row.label}</dt>
                <dd className="font-semibold text-desk-ink text-right">
                  {row.value}
                </dd>
              </div>
            ))}
          </dl>
        </section>

        {/* Rain Backup Option (C4 Plan B) */}
        {item.backup_indoor_event && (
          <section
            className={`rounded-lg border p-3 space-y-2 ${
              highContrast
                ? "bg-slate-100 border-2 border-black"
                : "bg-[#edf3f7] border-[#b7cad8]"
            }`}
          >
            <h3 className="font-bold text-desk-ink uppercase tracking-wider text-[11px] flex items-center gap-1.5">
              <Paperclip className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{t.detailBackupHeading}</span>
            </h3>
            <p className="font-semibold text-desk-ink">
              {isUsingRainBackup
                ? item.event.title
                : item.backup_indoor_event.title}{" "}
              —{" "}
              <span className="font-normal text-desk-inkMuted">
                {isUsingRainBackup
                  ? item.event.venue_name
                  : item.backup_indoor_event.venue_name}
              </span>
            </p>
            <button
              type="button"
              onClick={onToggleRainBackup}
              className="px-3 py-1.5 rounded bg-sky-900 hover:bg-sky-950 text-white font-semibold text-xs transition-colors"
            >
              {isUsingRainBackup
                ? t.detailRestorePrimaryButton
                : t.detailUseBackupButton}
            </button>
          </section>
        )}
      </div>

      {/* Footer with Mandatory Source Link */}
      <div
        className={`px-5 py-3 border-t flex items-center justify-between gap-3 shrink-0 ${
          highContrast
            ? "bg-slate-100 border-t-2 border-black"
            : "bg-desk-paperAged border-desk-border"
        }`}
      >
        <span className="text-xs text-desk-inkMuted truncate">
          {t.cardSourceLabel}: <strong>{displayedEvent.source_name}</strong>
        </span>

        {isSafeHttpUrl(displayedEvent.source_url) && (
          <a
            href={displayedEvent.source_url}
            target="_blank"
            rel="noopener noreferrer"
            className="px-3.5 py-2 rounded-lg bg-desk-accent hover:bg-desk-accentHover text-white font-semibold text-xs inline-flex items-center gap-1.5 shrink-0 transition-colors"
          >
            <span>{t.detailVisitSourceButton}</span>
            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
          </a>
        )}
      </div>
    </aside>
  );
}
