import { useEffect, useRef, useState } from "react";
import {
  Building2,
  Clock,
  MapPin,
  Paperclip,
  Repeat,
  Trees,
} from "lucide-react";
import { useUiPreferences } from "../../context/UiPreferencesContext";
import type { Event, PlanItem } from "../../types/api";
import {
  formatDistance,
  formatNullableText,
  formatPrice,
  isSafeHttpUrl,
} from "../../utils/formatters";
import { PostcardStamp } from "./PostcardStamp";

export interface PostcardCardProps {
  item: PlanItem;
  displayedEvent: Event;
  isUsingRainBackup: boolean;
  isSelected: boolean;
  isModifying: boolean;
  isHiddenForModal?: boolean;
  onSelect: (originRect?: DOMRect | null) => void;
  onReplaceItem: () => void;
  onToggleRainBackup: () => void;
}

export function PostcardCard({
  item,
  displayedEvent,
  isUsingRainBackup,
  isSelected,
  isModifying,
  isHiddenForModal = false,
  onSelect,
  onReplaceItem,
  onToggleRainBackup,
}: PostcardCardProps) {
  const { t, highContrast } = useUiPreferences();
  const cardRef = useRef<HTMLElement>(null);

  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [displayedEvent.id, displayedEvent.image_url]);

  const realPhotoUrl =
    displayedEvent.image_url &&
    isSafeHttpUrl(displayedEvent.image_url) &&
    !imgFailed
      ? displayedEvent.image_url.trim()
      : null;

  const handleOpen = () => {
    onSelect(cardRef.current?.getBoundingClientRect() ?? null);
  };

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

  const distanceDisplay = formatDistance(displayedEvent.distance_km, t.noData);
  const districtDisplay = formatNullableText(displayedEvent.district, t.noData);

  const indoorLabel =
    displayedEvent.is_indoor === true
      ? t.cardIndoorTag
      : displayedEvent.is_indoor === false
        ? t.cardOutdoorTag
        : t.noData;

  const rainClipAriaLabel = item.backup_indoor_event
    ? isUsingRainBackup
      ? `${t.cardRainBackupActive} (${item.event.title})`
      : `${t.cardRainBackupClip}: ${item.backup_indoor_event.title}`
    : "";

  const rainClipTitle = item.backup_indoor_event
    ? isUsingRainBackup
      ? item.event.title
      : item.backup_indoor_event.title
    : "";

  return (
    <article
      ref={cardRef}
      onClick={handleOpen}
      className={`postcard-ratio rounded-lg border relative flex flex-col justify-between overflow-visible cursor-pointer ${tiltClass} ${
        isSelected ? "postcard-active ring-2 ring-desk-accent" : ""
      } ${
        isHiddenForModal ? "opacity-0 pointer-events-none" : ""
      } ${
        highContrast
          ? "bg-white text-black border-2 border-black"
          : "bg-desk-paper text-desk-ink border-desk-border shadow-postcard"
      }`}
    >
      {/* Paperclip Rain Backup Tab (C4 Plan B) — pinned on top edge without changing card height */}
      {item.backup_indoor_event && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onToggleRainBackup();
          }}
          aria-pressed={isUsingRainBackup}
          aria-label={rainClipAriaLabel}
          title={rainClipTitle}
          className={`absolute -top-3 right-3 z-10 rounded-md px-2 py-0.5 text-[11px] border inline-flex items-center gap-1 shadow-sm transition-colors ${
            isUsingRainBackup
              ? highContrast
                ? "bg-amber-300 text-black border-2 border-black font-bold"
                : "bg-sky-900 text-white border-sky-950 font-semibold"
              : highContrast
                ? "bg-slate-100 text-black border-black hover:bg-slate-200 font-semibold"
                : "bg-[#edf3f7] text-[#1d3b53] border-[#b7cad8] hover:bg-[#dfeaf2] font-semibold"
          }`}
        >
          <Paperclip className="h-3 w-3 shrink-0" aria-hidden="true" />
          <span className="truncate max-w-[130px]">
            {isUsingRainBackup
              ? t.cardRainBackupActiveShort
              : t.cardRainBackupShort}
          </span>
        </button>
      )}

      {/* Inner clipped postcard surface */}
      <div className="overflow-hidden h-full p-3 grid grid-cols-[1.15fr_0.85fr]">
        {/* Left Column: Main Clickable Postcard Content */}
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            handleOpen();
          }}
          aria-label={`${t.cardOpenDetailsAria}: ${displayedEvent.title}`}
          className={`flex flex-col min-w-0 h-full text-left group pr-3 border-r border-dashed focus-visible:rounded ${
            highContrast ? "border-black" : "border-desk-border"
          }`}
        >
          {/* Top: Order Circle + Scheduled Window */}
          <div className="flex items-center gap-1.5 min-w-0">
            <span
              className={`inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-bold ${
                highContrast
                  ? "bg-black text-white"
                  : "bg-desk-accent text-white"
              }`}
            >
              {item.order}
            </span>

            <span className="inline-flex items-center gap-1 font-mono text-[11px] font-bold text-desk-ink truncate">
              <Clock
                className="h-3 w-3 text-desk-accent shrink-0"
                aria-hidden="true"
              />
              <span>
                {item.scheduled_start} – {item.scheduled_end_est}
              </span>
            </span>
          </div>

          {/* Upper-Middle: Larger Event Title positioned higher */}
          <h3 className="font-serif font-bold text-base text-desk-ink group-hover:text-desk-accent transition-colors leading-snug line-clamp-3 mt-1.5 mb-1">
            {displayedEvent.title}
          </h3>

          {/* Bottom: Venue + District + Indoor/Outdoor */}
          <div className="mt-auto pt-1 space-y-0.5 min-w-0">
            <div className="flex items-center gap-1 text-xs text-desk-ink min-w-0">
              <MapPin
                className="h-3.5 w-3.5 text-desk-stamp shrink-0"
                aria-hidden="true"
              />
              <span className="line-clamp-1">
                <strong className="font-semibold">
                  {displayedEvent.venue_name}
                </strong>{" "}
                <span className="text-desk-inkMuted">({districtDisplay})</span>
              </span>
            </div>

            <div className="flex items-center gap-1 text-[11px] text-desk-inkMuted min-w-0">
              {displayedEvent.is_indoor === true ? (
                <Building2 className="h-3 w-3 shrink-0" aria-hidden="true" />
              ) : (
                <Trees className="h-3 w-3 shrink-0" aria-hidden="true" />
              )}
              <span className="truncate">{indoorLabel}</span>
            </div>
          </div>
        </button>

        {/* Right Column: Photo (or Stamp fallback) + 3 Address Lines + Swap Button */}
        <div className="pl-3 flex flex-col justify-between min-w-0 h-full">
          {/* Top: Event Photo only, falling back to PostcardStamp when no photo is available */}
          {realPhotoUrl ? (
            <div
              className={`h-14 w-full rounded overflow-hidden border shrink-0 ${
                highContrast
                  ? "border-black bg-white"
                  : "border-desk-border bg-desk-paperAged"
              }`}
            >
              <img
                src={realPhotoUrl}
                alt={displayedEvent.title}
                onError={() => setImgFailed(true)}
                className="h-full w-full object-cover"
              />
            </div>
          ) : (
            <div className="flex justify-end">
              <PostcardStamp
                category={displayedEvent.category}
                highContrast={highContrast}
                noDataLabel={t.noData}
                size="sm"
              />
            </div>
          )}

          {/* Middle: 3 Horizontal Address Lines */}
          <div className="space-y-1 text-[11px] min-w-0 my-1">
            <div
              className={`border-b pb-0.5 truncate whitespace-nowrap ${
                highContrast ? "border-black/60" : "border-desk-border/70"
              }`}
            >
              <span className="text-desk-inkMuted">{t.cardDistanceLabel}: </span>
              <strong className="text-desk-ink font-semibold">
                {distanceDisplay}
              </strong>
            </div>

            <div
              className={`border-b pb-0.5 truncate whitespace-nowrap ${
                highContrast ? "border-black/60" : "border-desk-border/70"
              }`}
            >
              <span className="text-desk-inkMuted">{t.cardPriceLabel}: </span>
              <strong className="text-desk-ink font-semibold">
                {priceDisplay}
              </strong>
            </div>

            <div
              className={`border-b pb-0.5 truncate whitespace-nowrap ${
                highContrast ? "border-black/60" : "border-desk-border/70"
              }`}
            >
              {isSafeHttpUrl(displayedEvent.source_url) ? (
                <a
                  href={displayedEvent.source_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={(e) => e.stopPropagation()}
                  className="font-semibold text-desk-stamp hover:underline truncate block"
                >
                  {t.cardSourceLabel}: {displayedEvent.source_name}
                </a>
              ) : (
                <span className="text-desk-inkMuted truncate block">
                  {t.cardSourceLabel}: {t.noData}
                </span>
              )}
            </div>
          </div>

          {/* Bottom: Compact Swap Point Button */}
          <div className="flex justify-end">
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
        </div>
      </div>
    </article>
  );
}
