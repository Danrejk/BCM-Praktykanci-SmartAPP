import { useRef } from "react";
import {
  Accessibility,
  Building2,
  Clock,
  MapPin,
  Paperclip,
  Trees,
} from "lucide-react";
import { useUiPreferences } from "../../context/UiPreferencesContext";
import type { Event, PlanItem } from "../../types/api";
import {
  formatDistance,
  formatNullableText,
  formatPrice,
  formatTriStateBoolean,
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

  const handleOpen = () => {
    onSelect(cardRef.current?.getBoundingClientRect() ?? null);
  };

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
  const stepFreeDisplay = formatTriStateBoolean(
    displayedEvent.accessibility?.step_free,
    { yes: t.yes, no: t.no, noData: t.noData }
  );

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
      className={`postcard-card relative cursor-pointer rounded-sm p-2.5 ${
        isSelected ? "ring-2 ring-desk-accent" : ""
      } ${
        isHiddenForModal ? "opacity-0 pointer-events-none" : ""
      } ${highContrast ? "" : "shadow-postcard"}`}
    >
      <div className="postcard-message min-w-0 pr-2.5">
        <div className="flex items-center gap-1.5">
          <span
            className={`inline-flex min-h-5 min-w-5 shrink-0 items-center justify-center rounded-full px-1 text-xs font-bold text-white ${
              highContrast ? "bg-black" : "bg-desk-accent"
            }`}
          >
            {item.order}
          </span>
          <span className="inline-flex min-w-0 items-center gap-1 font-mono text-xs font-semibold leading-snug">
            <Clock className="h-3 w-3 shrink-0 text-desk-accent" aria-hidden="true" />
            <span>{item.scheduled_start} – {item.scheduled_end_est}</span>
          </span>
        </div>

        <h3 className="mt-1.5 font-serif text-base font-bold leading-tight">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              handleOpen();
            }}
            aria-label={`${t.cardOpenDetailsAria}: ${displayedEvent.title}`}
            className="w-full text-left hover:text-desk-accent"
          >
            {displayedEvent.title}
          </button>
        </h3>

        <div className="mt-1.5 space-y-1 text-xs leading-snug">
          <div className="flex items-start gap-1.5">
            <MapPin className="mt-px h-3.5 w-3.5 shrink-0 text-desk-accent" aria-hidden="true" />
            <span>
              <strong className="font-semibold">{displayedEvent.venue_name}</strong>{" "}
              <span className="text-desk-inkMuted">({districtDisplay})</span>
            </span>
          </div>
          <div className="flex items-start gap-1.5 text-desk-inkMuted">
            {displayedEvent.is_indoor === true ? (
              <Building2 className="mt-px h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            ) : (
              <Trees className="mt-px h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            )}
            <span>{indoorLabel}</span>
          </div>
          <div className="flex items-start gap-1.5 text-desk-inkMuted">
            <Accessibility className="mt-px h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>{t.a11yStepFreeShort}: {stepFreeDisplay}</span>
          </div>
        </div>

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
            className={`mt-2 inline-flex min-h-6 max-w-full items-center gap-1 rounded-sm border px-1.5 py-0.5 text-left text-xs font-semibold leading-snug transition-colors ${
              isUsingRainBackup
                ? highContrast
                  ? "bg-amber-300 text-black border-black"
                  : "bg-sky-900 text-white border-sky-950"
                : highContrast
                  ? "bg-slate-100 text-black border-black hover:bg-slate-200"
                  : "bg-[#edf3f7] text-[#1d3b53] border-[#b7cad8] hover:bg-[#dfeaf2]"
            }`}
          >
            <Paperclip className="h-3 w-3 shrink-0" aria-hidden="true" />
            <span>
              {isUsingRainBackup
                ? t.cardRainBackupActiveShort
                : t.cardRainBackupShort}
            </span>
          </button>
        )}
      </div>

      <div className="flex min-w-0 flex-col gap-1.5 pl-2.5">
        <PostcardStamp
          category={displayedEvent.category}
          imageUrl={displayedEvent.image_url}
          highContrast={highContrast}
          noDataLabel={t.noData}
          size="md"
        />

        <div className="text-xs leading-snug">
          <div className="postcard-address-line">
            <span className="text-desk-inkMuted">{t.cardDistanceLabel}: </span>
            <strong className="inline-block max-w-full font-semibold">
              {distanceDisplay}
            </strong>
          </div>
          <div className="postcard-address-line">
            <span className="text-desk-inkMuted">{t.cardPriceLabel}: </span>
            <strong className="inline-block max-w-full font-semibold">
              {priceDisplay}
            </strong>
          </div>
          <div className="postcard-address-line">
            {isSafeHttpUrl(displayedEvent.source_url) ? (
              <a
                href={displayedEvent.source_url}
                target="_blank"
                rel="noopener noreferrer"
                onClick={(e) => e.stopPropagation()}
                className={`font-semibold underline underline-offset-2 ${
                  highContrast ? "text-black" : "text-desk-accent hover:text-desk-accentHover"
                }`}
              >
                {t.cardSourceLabel}: {displayedEvent.source_name}
              </a>
            ) : (
              <span className="text-desk-inkMuted">
                {t.cardSourceLabel}: {t.noData}
              </span>
            )}
          </div>
        </div>

        <button
          type="button"
          disabled={isModifying}
          onClick={(e) => {
            e.stopPropagation();
            onReplaceItem();
          }}
          className={`mt-auto min-h-6 max-w-full self-end rounded-[2px] border px-1.5 py-0.5 text-xs font-semibold leading-snug transition-colors disabled:opacity-50 ${
            highContrast
              ? "border-black bg-white text-black hover:bg-slate-100"
              : "border-desk-accent text-desk-accent hover:bg-[#f3e8e3]"
          }`}
        >
          {t.cardReplaceItem}
        </button>
      </div>
    </article>
  );
}
