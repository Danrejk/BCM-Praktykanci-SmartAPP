import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
} from "react";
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
  getEventImageUrl,
  getFallbackEventImage,
} from "../../utils/eventImages";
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
  originRect?: DOMRect | null;
  onClose: () => void;
  onToggleRainBackup: () => void;
}

const CLOSE_ANIMATION_MS = 340;

function computeFlipTransform(origin: DOMRect, target: DOMRect): string {
  const dx = origin.left + origin.width / 2 - (target.left + target.width / 2);
  const dy = origin.top + origin.height / 2 - (target.top + target.height / 2);
  const scaleX = target.width > 0 ? origin.width / target.width : 0.4;
  const scaleY = target.height > 0 ? origin.height / target.height : 0.4;
  return `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0) scale(${scaleX.toFixed(4)}, ${scaleY.toFixed(4)}) rotateY(-180deg)`;
}

export function EventDetailSheet({
  stop,
  originRect = null,
  onClose,
  onToggleRainBackup,
}: EventDetailSheetProps) {
  const { t, highContrast } = useUiPreferences();
  const { item, displayedEvent, isUsingRainBackup } = stop;

  const asideRef = useRef<HTMLElement>(null);
  const closeTimerRef = useRef<number | null>(null);
  const [isClosing, setIsClosing] = useState(false);
  const [flipStyle, setFlipStyle] = useState<CSSProperties | undefined>(
    undefined
  );

  const fallbackImg = getFallbackEventImage(displayedEvent.category);
  const [imgSrc, setImgSrc] = useState<string>(() =>
    getEventImageUrl(displayedEvent.image_url, displayedEvent.category)
  );

  useEffect(() => {
    setImgSrc(
      getEventImageUrl(displayedEvent.image_url, displayedEvent.category)
    );
  }, [displayedEvent.id, displayedEvent.image_url, displayedEvent.category]);

  const prefersReducedMotion =
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const canUseFlipAnimation = Boolean(
    originRect &&
      originRect.width > 0 &&
      originRect.height > 0 &&
      !highContrast &&
      !prefersReducedMotion
  );

  useLayoutEffect(() => {
    if (!canUseFlipAnimation || !originRect || !asideRef.current) {
      setFlipStyle(undefined);
      return;
    }

    const targetRect = asideRef.current.getBoundingClientRect();
    if (targetRect.width <= 0 || targetRect.height <= 0) {
      setFlipStyle(undefined);
      return;
    }

    const startTransform = computeFlipTransform(originRect, targetRect);
    setFlipStyle({
      transform: startTransform,
      transition: "none",
      opacity: 0.92,
      willChange: "transform, opacity",
    });

    let raf2 = 0;
    const raf1 = requestAnimationFrame(() => {
      raf2 = requestAnimationFrame(() => {
        setFlipStyle({
          transform: "translate3d(0px, 0px, 0) scale(1, 1) rotateY(0deg)",
          transition:
            "transform 480ms cubic-bezier(0.22, 1, 0.36, 1), opacity 260ms ease-out",
          opacity: 1,
          willChange: "transform, opacity",
        });
      });
    });

    return () => {
      cancelAnimationFrame(raf1);
      cancelAnimationFrame(raf2);
    };
  }, [canUseFlipAnimation, originRect]);

  useEffect(() => {
    return () => {
      if (closeTimerRef.current !== null) {
        window.clearTimeout(closeTimerRef.current);
      }
    };
  }, []);

  const handleClose = useCallback(() => {
    if (isClosing) {
      return;
    }
    if (canUseFlipAnimation && originRect && asideRef.current) {
      const targetRect = asideRef.current.getBoundingClientRect();
      if (targetRect.width > 0 && targetRect.height > 0) {
        setIsClosing(true);
        setFlipStyle({
          transform: computeFlipTransform(originRect, targetRect),
          transition: `transform ${CLOSE_ANIMATION_MS}ms cubic-bezier(0.4, 0, 0.2, 1)`,
          opacity: 1,
          willChange: "transform",
        });
        closeTimerRef.current = window.setTimeout(() => {
          onClose();
        }, CLOSE_ANIMATION_MS);
        return;
      }
    }
    onClose();
  }, [isClosing, canUseFlipAnimation, originRect, onClose]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        handleClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [handleClose]);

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
      onClick={handleClose}
      aria-label={t.detailBackdropCloseAria}
      style={{ perspective: "1400px" }}
      className={`fixed inset-0 z-[2000] flex items-center justify-center p-4 transition-colors duration-300 ${
        isClosing
          ? "bg-black/0 backdrop-blur-none"
          : highContrast
            ? "bg-black/80 postcard-backdrop-enter"
            : "bg-black/60 backdrop-blur-[2px] postcard-backdrop-enter"
      }`}
    >
      <aside
        ref={asideRef}
        role="dialog"
        aria-modal="true"
        aria-label={displayedEvent.title}
        onClick={(e) => e.stopPropagation()}
        style={{
          ...flipStyle,
          ...(canUseFlipAnimation ? { transformStyle: "preserve-3d" as const } : {}),
        }}
        className={`relative w-[48rem] max-w-[94vw] postcard-modal-ratio max-h-[92vh] overflow-y-auto rounded-xl border ${
          canUseFlipAnimation ? "" : "postcard-modal-enter overflow-hidden"
        } ${
          highContrast
            ? "bg-white text-black border-4 border-black"
            : "bg-desk-paper text-desk-ink border-2 border-desk-border shadow-lifted"
        }`}
      >
        {/* Front Face (Small Postcard Awers) — visible at >90deg during 3D flip */}
        {canUseFlipAnimation && (
          <div
            aria-hidden="true"
            style={{
              backfaceVisibility: "hidden",
              WebkitBackfaceVisibility: "hidden",
              transform: "rotateY(180deg)",
            }}
            className="absolute inset-0 rounded-xl p-6 grid grid-cols-[1.15fr_0.85fr] bg-desk-paper text-desk-ink overflow-hidden pointer-events-none"
          >
            <div className="flex flex-col pr-6 border-r border-dashed border-desk-border min-w-0">
              <div className="flex items-center gap-2">
                <span className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-desk-accent text-white text-sm font-bold">
                  {item.order}
                </span>
                <span className="font-mono text-sm font-bold text-desk-ink">
                  {item.scheduled_start} – {item.scheduled_end_est}
                </span>
              </div>
              <div className="font-serif font-bold text-2xl text-desk-ink leading-snug line-clamp-3 mt-4">
                {displayedEvent.title}
              </div>
              <div className="mt-auto text-sm text-desk-ink truncate">
                <strong>{displayedEvent.venue_name}</strong>
              </div>
            </div>

            <div className="pl-6 flex flex-col justify-between min-w-0">
              <div className="h-28 w-full rounded-lg overflow-hidden border border-desk-border bg-desk-paperAged">
                <img
                  src={imgSrc}
                  alt=""
                  className="h-full w-full object-cover"
                />
              </div>
              <div className="space-y-2 text-sm text-desk-inkMuted">
                <div className="border-b border-desk-border/70 pb-1 truncate">
                  {t.cardDistanceLabel}: <strong className="text-desk-ink">{formatDistance(displayedEvent.distance_km, t.noData)}</strong>
                </div>
                <div className="border-b border-desk-border/70 pb-1 truncate">
                  {t.cardPriceLabel}: <strong className="text-desk-ink">{priceDisplay}</strong>
                </div>
                <div className="border-b border-desk-border/70 pb-1 truncate">
                  {t.cardSourceLabel}: <strong className="text-desk-stamp">{displayedEvent.source_name}</strong>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Back Face (Large Postcard Details) — visible at <90deg */}
        <div
          style={
            canUseFlipAnimation
              ? {
                  backfaceVisibility: "hidden",
                  WebkitBackfaceVisibility: "hidden",
                  transform: "rotateY(0deg)",
                }
              : undefined
          }
          className="grid grid-cols-[1.1fr_0.9fr] h-full p-5 gap-5 bg-inherit rounded-xl"
        >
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

          {/* Right Column: Event Image + A11y Matrix 2x2 + Optional Plan B + Footer */}
          <div className="flex flex-col justify-between h-full min-h-0">
            {/* 1. Top-Right Event Photo + Overlaid Close Button */}
            <div
              className={`relative h-28 w-full rounded-lg overflow-hidden border shrink-0 ${
                highContrast
                  ? "border-2 border-black bg-white"
                  : "border-desk-border bg-desk-paperAged"
              }`}
            >
              <img
                src={imgSrc}
                alt={displayedEvent.title}
                onError={() => {
                  if (imgSrc !== fallbackImg) {
                    setImgSrc(fallbackImg);
                  }
                }}
                className="h-full w-full object-cover"
              />
              {!highContrast && (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/25 via-transparent to-black/15"
                />
              )}
              <button
                type="button"
                onClick={handleClose}
                aria-label={t.detailCloseButton}
                className={`absolute top-2 right-2 p-1.5 rounded-md border shrink-0 transition-colors shadow-sm ${
                  highContrast
                    ? "bg-white text-black border-2 border-black hover:bg-slate-200"
                    : "bg-desk-paper/95 text-desk-ink border-desk-border hover:bg-white"
                }`}
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            {/* 2. C3 Matrix 2x2 + Notes */}
            <section className="my-1.5 space-y-1.5 min-w-0">
              <h3 className="font-bold text-desk-ink uppercase tracking-wider text-[10px] flex items-center gap-1.5">
                <Accessibility
                  className="h-3.5 w-3.5 text-desk-accent shrink-0"
                  aria-hidden="true"
                />
                <span>{t.detailAccessibilityHeading}</span>
              </h3>

              <div className="grid grid-cols-2 gap-1.5 text-xs">
                {a11yTiles.map((tile) => (
                  <div
                    key={tile.label}
                    className={`rounded border px-2 py-1 min-w-0 ${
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
                className={`rounded border px-2 py-1 text-xs ${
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
                className={`rounded-lg border p-2 space-y-1 text-xs ${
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

            {/* 4. Footer: Source label ABOVE the button */}
            <div
              className={`mt-auto pt-2 border-t flex flex-col gap-1.5 ${
                highContrast ? "border-black" : "border-desk-border"
              }`}
            >
              <span className="text-xs text-desk-inkMuted truncate">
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
                  className={`w-full px-3 py-1.5 rounded-lg font-semibold text-xs inline-flex items-center justify-center gap-1.5 transition-colors ${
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
