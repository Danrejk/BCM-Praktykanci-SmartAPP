import type { KeyboardEvent } from "react";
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
  const computeCostSummary = (): { amount: string; hasUnknown: boolean } => {
  const formatPln = (val: number): string =>
    Number.isInteger(val) ? String(val) : val.toFixed(2);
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
        return { amount: `${t.costEventsLabel}: ${formatPln(knownSum)} + ${t.costTransitLabel}: ${formatPln(transportCost)} = ${formatPln(totalKnown)} ${t.currencyPln}`, hasUnknown };
      }
      return { amount: `${t.costKnownPrefix}: ${formatPln(knownSum)} + ${t.costTransitLabel}: ${formatPln(transportCost)} ${t.currencyPln} (${t.costHasUnknownNote})`, hasUnknown };
    }

    if (!hasUnknown && activeTab === "A" && plan.total_cost_pln !== null && !plan.has_unknown_prices) {
      return {
        amount: formatPrice(plan.total_cost_pln, plan.total_cost_pln === 0, {
          free: t.freePrice,
          noData: t.noData,
          currency: t.currencyPln,
        }),
        hasUnknown,
      };
    }

    if (!hasUnknown) {
      return {
        amount: formatPrice(knownSum, knownSum === 0, {
          free: t.freePrice,
          noData: t.noData,
          currency: t.currencyPln,
        }),
        hasUnknown,
      };
    }

    const formattedSum = Number.isInteger(knownSum)
      ? String(knownSum)
      : knownSum.toFixed(2);
    return { amount: `${formattedSum} ${t.currencyPln}`, hasUnknown };
  };

  const cost = computeCostSummary();

  const keepSpaceInMenu = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.code === "Space" && event.target instanceof HTMLButtonElement) {
      // The workspace also listens for Space as a push-to-talk shortcut.
      event.stopPropagation();
    }
  };

  const handleTabKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    let nextTab: PlanTabVariant;
    switch (event.key) {
      case "ArrowLeft":
      case "ArrowRight":
        nextTab = activeTab === "A" ? "B" : "A";
        break;
      case "Home":
        nextTab = "A";
        break;
      case "End":
        nextTab = "B";
        break;
      default:
        return;
    }

    event.preventDefault();
    onSelectTab(nextTab);
    event.currentTarget.querySelector<HTMLButtonElement>(`[data-variant="${nextTab}"]`)?.focus();
  };

  return (
    <section
      aria-label={t.postcardsCountLabel}
      className={`min-w-0 min-h-0 flex flex-col border-r ${
        highContrast
          ? "bg-slate-900 border-r-2 border-white"
          : "bg-[#3c2618]/85 border-[#6b482e]"
      }`}
    >
      <div
        className="plan-binder min-w-0 shrink-0 px-2.5 pt-2"
        data-variant={activeTab}
        onKeyDown={keepSpaceInMenu}
        onKeyUp={keepSpaceInMenu}
      >
        <div className="plan-binder-controls">
          <div
            role="tablist"
            aria-label={t.planVariantsAria}
            className="plan-binder-tabs"
            onKeyDown={handleTabKeyDown}
          >
            <button
              type="button"
              role="tab"
              data-variant="A"
              aria-selected={activeTab === "A"}
              tabIndex={activeTab === "A" ? 0 : -1}
              onClick={() => onSelectTab("A")}
              className="plan-binder-tab font-serif text-sm font-bold leading-tight"
            >
              <Sun className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span className="min-w-0">{t.tabPlanA}</span>
            </button>

            <button
              type="button"
              role="tab"
              data-variant="B"
              aria-selected={activeTab === "B"}
              tabIndex={activeTab === "B" ? 0 : -1}
              onClick={() => onSelectTab("B")}
              className="plan-binder-tab font-serif text-sm font-bold leading-tight"
            >
              <CloudRain className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span className="min-w-0">{t.tabPlanB}</span>
            </button>
          </div>

          <button
            type="button"
            disabled={isModifying}
            onClick={onRequestAnotherPlan}
            className="plan-binder-tag font-serif text-xs font-bold leading-tight disabled:opacity-50"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 shrink-0 ${
                isModifying ? "motion-safe:animate-spin" : ""
              }`}
              aria-hidden="true"
            />
            <span>{t.anotherPlanButton}</span>
          </button>
        </div>

        <div className="plan-binder-paper">
          <dl className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
            <dt className="plan-binder-caption flex min-w-0 items-center gap-1.5 text-xs leading-snug">
              <Coins className="plan-binder-cost-icon h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span className="min-w-0">{t.costSummaryLabel}</span>
            </dt>
            <dd className="min-w-0 leading-snug">
              {cost.hasUnknown && (
                <span className="plan-binder-caption text-xs">{t.costKnownPrefix}: </span>
              )}
              <strong className="font-serif text-base font-bold">{cost.amount}</strong>
            </dd>
          </dl>
          {cost.hasUnknown && (
            <p className="plan-binder-caption mt-0.5 text-xs leading-snug">
              {t.costHasUnknownNote}
            </p>
          )}

          {plan.weather.will_rain && activeTab === "A" && (
            <div className="plan-binder-note mt-1.5 flex items-start gap-1.5 px-1.5 py-1 text-xs leading-snug">
              <CloudRain className="plan-binder-rain-icon mt-px h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <div className="min-w-0">
                <span role="status">{hasRainBackup ? t.rainBannerText : t.rainBackupUnavailable}</span>{" "}
                <button
                  type="button"
                  onClick={() => onSelectTab("B")}
                  className="plan-binder-note-action text-left font-semibold underline underline-offset-2"
                >
                  {t.switchToPlanBCta}
                </button>
              </div>
            </div>
          )}

          {activeTab === "B" && (
            <div className="space-y-1">
              {missingRainBackup && (
                <p role="status" className="text-xs">{t.rainBackupUnavailable}</p>
              )}
            <button
              type="button"
              disabled={isModifying}
              onClick={onRequestFullIndoorPlan}
              className="plan-binder-note-action mt-1 inline-flex min-h-6 max-w-full items-center gap-1.5 text-left text-xs font-semibold leading-snug underline underline-offset-2 disabled:opacity-50"
            >
              <Umbrella className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span className="min-w-0">{t.requestFullIndoorPlan}</span>
            </button>
            </div>
          )}
        </div>
      </div>

      <div className="desk-scroll min-h-0 min-w-0 flex-1 overflow-auto px-2.5 pb-4 pt-3">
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
