import {
  Building2,
  Clock,
  Coins,
  ExternalLink,
  MapPin,
  Paperclip,
  Repeat,
  Trees,
} from "lucide-react";
import { useUiPreferences } from "../../context/UiPreferencesContext";
import type { Event, PlanItem } from "../../types/api";
import {
  formatDistance,
  formatEventTime,
  formatNullableText,
  formatPrice,
  isSafeHttpUrl,
} from "../../utils/formatters";

export interface PostcardCardProps {
  item: PlanItem;
  displayedEvent: Event;
  isUsingRainBackup: boolean;
  isSelected: boolean;
  isModifying: boolean;
  onSelect: () => void;
  onReplaceItem: () => void;
  onToggleRainBackup: () => void;
}

export function PostcardCard({
  item,
  displayedEvent,
  isUsingRainBackup,
  isSelected,
  isModifying,
  onSelect,
  onReplaceItem,
  onToggleRainBackup,
}: PostcardCardProps) {
  const { t, highContrast } = useUiPreferences();

  const tiltClass =
    item.order % 2 === 1 ? "postcard-tilt-odd" : "postcard-tilt-even";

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
  const distanceDisplay = formatDistance(displayedEvent.distance_km, t.noData);
  const districtDisplay = formatNullableText(displayedEvent.district, t.noData);

  const indoorLabel =
    displayedEvent.is_indoor === true
      ? t.cardIndoorTag
      : displayedEvent.is_indoor === false
        ? t.cardOutdoorTag
        : t.noData;

  return (
    <article
      className={`rounded-lg border p-3 relative ${tiltClass} ${
        isSelected ? "postcard-active ring-2 ring-desk-accent" : ""
      } ${
        highContrast
          ? "bg-white text-black border-2 border-black"
          : "bg-desk-paper text-desk-ink border-desk-border shadow-postcard"
      }`}
    >
      {/* Top Row: Order Number + Scheduled Time + Postage Category Stamp */}
      <div className="flex items-start justify-between gap-2 mb-1.5">
        <div className="flex flex-wrap items-center gap-1.5">
          <span
            className={`inline-flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold ${
              highContrast
                ? "bg-black text-white"
                : "bg-desk-accent text-white"
            }`}
          >
            {item.order}
          </span>

          <span className="inline-flex items-center gap-1 font-mono text-xs font-bold text-desk-ink">
            <Clock className="h-3.5 w-3.5 text-desk-accent shrink-0" aria-hidden="true" />
            <span>
              {item.scheduled_start} – {item.scheduled_end_est}
            </span>
          </span>

          {!item.place_kind && <span className="text-[11px] text-desk-inkMuted">
            ({t.cardOfficialEnd}: {officialEndDisplay})
          </span>}
        </div>

        {/* Postage Stamp Category Badge */}
        <span
          className={`px-2 py-0.5 text-[11px] font-serif font-bold uppercase tracking-wider border border-dashed shrink-0 ${
            highContrast
              ? "bg-slate-100 text-black border-black"
              : "bg-desk-paperAged text-desk-stamp border-desk-stamp/60"
          }`}
        >
          {formatNullableText(displayedEvent.category, t.noData)}
        </span>
      </div>

      {/* Main Clickable Postcard Body -> Opens Detail Sheet on Map */}
      <button
        type="button"
        onClick={onSelect}
        aria-label={`${t.cardOpenDetailsAria}: ${displayedEvent.title}`}
        className="w-full text-left group focus-visible:rounded"
      >
        <h3 className="font-serif font-bold text-sm text-desk-ink group-hover:text-desk-accent transition-colors leading-snug">
          {displayedEvent.title}
        </h3>

        {/* B3 Metadata Grid: Where, Distance, Price, Indoor/Outdoor */}
        <div className="mt-2 grid grid-cols-2 gap-x-2 gap-y-1 text-xs">
          <div className="col-span-2 flex items-start gap-1.5 text-desk-ink">
            <MapPin
              className="h-3.5 w-3.5 text-desk-stamp shrink-0 mt-0.5"
              aria-hidden="true"
            />
            <span className="line-clamp-1">
              <strong className="font-semibold">
                {displayedEvent.venue_name}
              </strong>{" "}
              <span className="text-desk-inkMuted">({districtDisplay})</span>
            </span>
          </div>

          <div className="flex items-center gap-1 text-desk-inkMuted">
            <span>{t.cardDistanceLabel}:</span>
            <strong className="text-desk-ink font-semibold">
              {distanceDisplay}
            </strong>
          </div>

          <div className="flex items-center gap-1 text-desk-inkMuted">
            <Coins className="h-3.5 w-3.5 text-desk-brass shrink-0" aria-hidden="true" />
            <span>{t.cardPriceLabel}:</span>
            <strong className="text-desk-ink font-semibold">
              {priceDisplay}
            </strong>
          </div>

          <div className="col-span-2 flex items-center gap-1.5 text-[11px] text-desk-inkMuted mt-0.5">
            {displayedEvent.is_indoor === true ? (
              <Building2 className="h-3 w-3 shrink-0" aria-hidden="true" />
            ) : (
              <Trees className="h-3 w-3 shrink-0" aria-hidden="true" />
            )}
            <span>{indoorLabel}</span>
          </div>
        </div>
      </button>

      {/* Footer Row: Source Link (Mandatory Rule A & B3) + Swap Point Button (C4) */}
      <div className="mt-2.5 pt-2 border-t border-desk-border flex items-center justify-between gap-2 text-xs">
        {isSafeHttpUrl(displayedEvent.source_url) ? (
          <a
            href={displayedEvent.source_url}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => e.stopPropagation()}
            className="inline-flex items-center gap-1 font-semibold text-desk-stamp hover:underline truncate max-w-[60%]"
          >
            <span className="truncate">
              {t.cardSourceLabel}: {displayedEvent.source_name}
            </span>
            <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
          </a>
        ) : (
          <span className="text-desk-inkMuted truncate">
            {t.cardSourceLabel}: {t.noData}
          </span>
        )}

        <button
          type="button"
          disabled={isModifying}
          onClick={(e) => {
            e.stopPropagation();
            onReplaceItem();
          }}
          className={`inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-semibold border transition-colors shrink-0 ${
            highContrast
              ? "bg-white text-black border-black hover:bg-slate-100"
              : "bg-desk-paperAged text-desk-ink border-desk-border hover:bg-[#e5d6b5]"
          } disabled:opacity-50`}
        >
          <Repeat className="h-3 w-3 shrink-0" aria-hidden="true" />
          <span>{t.cardReplaceItem}</span>
        </button>
      </div>

      {/* Paperclip Rain Backup Attachment (C4 Plan B) */}
      {item.backup_indoor_event && (
        <div className="mt-2">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggleRainBackup();
            }}
            aria-pressed={isUsingRainBackup}
            className={`w-full rounded px-2.5 py-1.5 text-left text-[11px] border flex items-center justify-between gap-2 transition-colors ${
              isUsingRainBackup
                ? highContrast
                  ? "bg-amber-300 text-black border-2 border-black font-bold"
                  : "bg-sky-900 text-white border-sky-950 font-semibold"
                : highContrast
                  ? "bg-slate-100 text-black border-black hover:bg-slate-200"
                  : "bg-[#edf3f7] text-[#1d3b53] border-[#b7cad8] hover:bg-[#dfeaf2]"
            }`}
          >
            <span className="flex items-center gap-1.5 min-w-0">
              <Paperclip className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span className="truncate">
                {isUsingRainBackup
                  ? `${t.cardRainBackupActive} (${item.event.title})`
                  : `${t.cardRainBackupClip}: ${item.backup_indoor_event.title}`}
              </span>
            </span>
          </button>
        </div>
      )}
    </article>
  );
}
