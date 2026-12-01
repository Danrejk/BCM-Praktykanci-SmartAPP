import {
  CloudRain,
  Coins,
  RefreshCw,
  Sun,
  Umbrella,
} from "lucide-react";
import { useUiPreferences } from "../../context/UiPreferencesContext";
import type { DayPlanResponse, Event, PlanItem, ReturnLeg } from "../../types/api";
import { formatNullableText, formatPrice } from "../../utils/formatters";
import { PostcardCard } from "./PostcardCard";
import { TransitConnector } from "./TransitConnector";

export type PlanTabVariant = "A" | "B";

export interface ResolvedPlanStop {
  item: PlanItem;
  displayedEvent: Event;
  isUsingRainBackup: boolean;
}

export interface PostcardColumnProps {
  plan: DayPlanResponse;
  resolvedStops: ResolvedPlanStop[];
  returnLeg?: ReturnLeg | null;
  activeTab: PlanTabVariant;
  onSelectTab: (tab: PlanTabVariant) => void;
  selectedOrder: number | null;
  onSelectStop: (order: number, originRect?: DOMRect | null) => void;
  onReplaceStop: (order: number, currentEventId: string) => void;
  onToggleStopBackup: (order: number) => void;
  onRequestAnotherPlan: () => void;
  onRequestFullIndoorPlan: () => void;
  isModifying: boolean;
}

export function PostcardColumn({
  plan,
  resolvedStops,
  returnLeg,
  activeTab,
  onSelectTab,
  selectedOrder,
  onSelectStop,
  onReplaceStop,
  onToggleStopBackup,
  onRequestAnotherPlan,
  onRequestFullIndoorPlan,
  isModifying,
}: PostcardColumnProps) {
  const { t, highContrast } = useUiPreferences();
  const hasRainBackup = plan.items.some((item) => item.backup_indoor_event);
  const missingRainBackup = plan.items.some(
    (item) => item.event.is_indoor !== true && !item.backup_indoor_event
  );

  // Compute displayed cost accurately without guessing unknown prices
  const formatPln = (val: number): string =>
    Number.isInteger(val) ? String(val) : val.toFixed(2);

  const computeCostSummary = (): string => {
    let knownSum = 0;
    let hasUnknown = false;

    for (const { displayedEvent } of resolvedStops) {
      if (displayedEvent.is_free === true || displayedEvent.price_pln === 0) {
        knownSum += 0;
      } else if (
        displayedEvent.price_pln !== null &&
        displayedEvent.price_pln !== undefined &&
        Number.isFinite(displayedEvent.price_pln)
      ) {
        knownSum += displayedEvent.price_pln;
      } else {
        hasUnknown = true;
      }
    }

    const transportCost =
      typeof plan.transport_cost_pln === "number" &&
      Number.isFinite(plan.transport_cost_pln)
        ? Math.max(0, plan.transport_cost_pln)
        : 0;

    if (transportCost > 0) {
      const totalKnown = Math.round((knownSum + transportCost) * 100) / 100;
      if (!hasUnknown) {
        return `${t.costEventsLabel}: ${formatPln(knownSum)} + ${t.costTransitLabel}: ${formatPln(transportCost)} = ${formatPln(totalKnown)} ${t.currencyPln}`;
      }
      return `${t.costKnownPrefix}: ${formatPln(knownSum)} + ${t.costTransitLabel}: ${formatPln(transportCost)} ${t.currencyPln} (${t.costHasUnknownNote})`;
    }

    if (!hasUnknown && activeTab === "A" && plan.total_cost_pln !== null && !plan.has_unknown_prices) {
      return formatPrice(plan.total_cost_pln, plan.total_cost_pln === 0, {
        free: t.freePrice,
        noData: t.noData,
        currency: t.currencyPln,
      });
    }

    if (!hasUnknown) {
      return formatPrice(knownSum, knownSum === 0, {
        free: t.freePrice,
        noData: t.noData,
        currency: t.currencyPln,
      });
    }

    return `${t.costKnownPrefix}: ${formatPln(knownSum)} ${t.currencyPln} (${t.costHasUnknownNote})`;
  };

  return (
    <section
      aria-label={t.postcardsCountLabel}
      className={`h-full min-h-0 flex flex-col border-r ${
        highContrast
          ? "bg-slate-900 border-r-2 border-white"
          : "bg-[#3c2618]/85 border-[#6b482e]"
      }`}
    >
      {/* Top Binder Controls: Rain Banner + Plan A / Plan B Tabs + Another Plan + Cost Summary */}
      <div
        className={`p-3 border-b shrink-0 space-y-2 ${
          highContrast
            ? "bg-white text-black border-b-2 border-black"
            : "bg-desk-paperAged text-desk-ink border-desk-border shadow-sm"
        }`}
      >
        {plan.weather.will_rain && activeTab === "A" && (
          <div
            role="status"
            className={`rounded-md p-2 text-xs flex items-center justify-between gap-2 border ${
              highContrast
                ? "bg-amber-200 text-black border-black font-semibold"
                : "bg-sky-950 text-sky-50 border-sky-800"
            }`}
          >
            <span className="flex items-center gap-1.5">
              <CloudRain className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{hasRainBackup ? t.rainBannerText : t.rainBackupUnavailable}</span>
            </span>
            <button
              type="button"
              onClick={() => onSelectTab("B")}
              className="px-2 py-1 rounded text-[11px] font-bold bg-amber-400 text-black shrink-0 hover:bg-amber-300"
            >
              {t.switchToPlanBCta}
            </button>
          </div>
        )}

        {/* Binder Tabs + "Inny plan" Reject Button */}
        <div className="flex items-center justify-between gap-2">
          <div
            role="tablist"
            aria-label="Warianty planu dnia"
            className={`inline-flex rounded-lg p-0.5 border ${
              highContrast
                ? "bg-slate-100 border-black"
                : "bg-[#e5d8bc] border-desk-border"
            }`}
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "A"}
              onClick={() => onSelectTab("A")}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-bold transition-colors ${
                activeTab === "A"
                  ? highContrast
                    ? "bg-amber-300 text-black"
                    : "bg-desk-paper text-desk-ink shadow-sm"
                  : "text-desk-inkMuted hover:text-desk-ink"
              }`}
            >
              <Sun className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{t.tabPlanA}</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "B"}
              onClick={() => onSelectTab("B")}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-bold transition-colors ${
                activeTab === "B"
                  ? highContrast
                    ? "bg-amber-300 text-black"
                    : "bg-sky-900 text-white shadow-sm"
                  : "text-desk-inkMuted hover:text-desk-ink"
              }`}
            >
              <CloudRain className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{t.tabPlanB}</span>
            </button>
          </div>

          <button
            type="button"
            disabled={isModifying}
            onClick={onRequestAnotherPlan}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-semibold border transition-colors shrink-0 ${
              highContrast
                ? "bg-white text-black border-2 border-black hover:bg-slate-100"
                : "bg-desk-paper text-desk-ink border-desk-border hover:bg-white"
            } disabled:opacity-50`}
          >
            <RefreshCw
              className={`h-3.5 w-3.5 shrink-0 ${
                isModifying ? "animate-spin" : ""
              }`}
              aria-hidden="true"
            />
            <span>{t.anotherPlanButton}</span>
          </button>
        </div>

        {activeTab === "B" && (
          <div className="space-y-2">
            {missingRainBackup && (
              <p role="status" className="text-xs">{t.rainBackupUnavailable}</p>
            )}
            <button
              type="button"
              disabled={isModifying}
              onClick={onRequestFullIndoorPlan}
              className={`w-full py-1.5 px-2.5 rounded text-xs font-semibold flex items-center justify-center gap-1.5 border transition-colors ${
                highContrast
                  ? "bg-slate-900 text-white border-black hover:bg-black"
                  : "bg-sky-900 hover:bg-sky-950 text-white border-sky-950"
              } disabled:opacity-50`}
            >
              <Umbrella className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{t.requestFullIndoorPlan}</span>
            </button>
          </div>
        )}

        {/* Day Total Cost Summary */}
        <div className="flex items-center justify-between gap-2 pt-1 border-t border-desk-border text-xs">
          <span className="inline-flex items-center gap-1.5 text-desk-inkMuted font-medium">
            <Coins className="h-3.5 w-3.5 text-desk-brass shrink-0" aria-hidden="true" />
            <span>{t.costSummaryLabel}:</span>
          </span>
          <strong className="font-bold text-desk-ink text-right">
            {computeCostSummary()}
          </strong>
        </div>
      </div>

      <div className="desk-scroll min-h-0 flex-1 overflow-y-auto px-2.5 pb-4 pt-3">
        {resolvedStops.length > 0 && (
          <div className="plan-timeline">
            <svg className="plan-timeline-line" aria-hidden="true">
              <line
                x1="2"
                x2="2"
                y1="0"
                y2="100%"
                stroke="currentColor"
                strokeWidth="2"
                strokeDasharray="5 6"
                strokeLinecap="round"
              />
            </svg>

            <div className="plan-timeline-row">
              <span className="plan-timeline-number plan-timeline-origin" aria-hidden="true">
                S
              </span>
              <p className="min-w-0 py-1 text-xs leading-snug [overflow-wrap:anywhere]">
                <strong>{t.mapOriginMarker}:</strong>{" "}
                {formatNullableText(plan.origin_district, t.noData)}
              </p>
            </div>

            <ol role="list" className="space-y-2.5">
              {resolvedStops.map(
                ({ item, displayedEvent, isUsingRainBackup }, index) => {
                  const followsPrimaryRoute = !isUsingRainBackup && !resolvedStops[index - 1]?.isUsingRainBackup;
                  return (
                  <li key={`${item.order}-${displayedEvent.id}`} className="space-y-2">
                    <TransitConnector
                      leg={followsPrimaryRoute ? item.transit_from_prev : null}
                      breakBeforeMin={followsPrimaryRoute ? item.break_before_min : 0}
                      isFirstItem={index === 0}
                    />
                    <div className="plan-timeline-row">
                      <div className="plan-timeline-stop" aria-hidden="true">
                        <span className="plan-timeline-number">{item.order}</span>
                      </div>
                      <PostcardCard
                        item={item}
                        displayedEvent={displayedEvent}
                        isUsingRainBackup={isUsingRainBackup}
                        isSelected={selectedOrder === item.order}
                        isHiddenForModal={selectedOrder === item.order}
                        isModifying={isModifying}
                        onSelect={(originRect) => onSelectStop(item.order, originRect)}
                        onReplaceItem={() =>
                          onReplaceStop(item.order, displayedEvent.id)
                        }
                        onToggleRainBackup={() => onToggleStopBackup(item.order)}
                      />
                    </div>
                  </li>
                  );
                }
              )}
              {returnLeg && (
                <li className="space-y-2">
                  <div className="plan-timeline-row">
                    <span className="plan-timeline-number plan-timeline-origin" aria-hidden="true">
                      S
                    </span>
                    <div className="min-w-0 py-1 text-xs leading-snug [overflow-wrap:anywhere]">
                      <p><strong>{t.returnToOrigin}</strong> · {plan.origin_district}</p>
                      <p>{t.returnDeparture} {returnLeg.departure_time} · {t.returnEstimatedArrival} {returnLeg.arrival_time}</p>
                    </div>
                  </div>
                  <TransitConnector leg={returnLeg} breakBeforeMin={0} isFirstItem={false} />
                </li>
              )}
            </ol>
          </div>
        )}
      </div>
    </section>
  );
}
