import {
  Bike,
  BusFront,
  CarFront,
  Coffee,
  ExternalLink,
  Footprints,
  Ticket,
} from "lucide-react";
import { useUiPreferences } from "../../context/UiPreferencesContext";
import type { RouteSegment, TransitLeg } from "../../types/api";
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

type PublicRide = RouteSegment & { mode: "bus" | "tram" };
type TimelineMode = TransitLeg["mode"] | PublicRide["mode"];

const modeIcons = {
  walk: Footprints,
  bus: BusFront,
  bike: Bike,
  car: CarFront,
  transit: Ticket,
};

function getLegModes(leg: TransitLeg, rides: PublicRide[]): TimelineMode[] {
  if (leg.mode !== "transit") {
    return [leg.mode];
  }
  if (rides.length > 0) {
    return [...new Set(rides.map(({ mode }) => mode))];
  }

  const stopType = leg.stop_type?.trim().toUpperCase();
  if (stopType === "TRAM") return ["tram"];
  if (stopType === "BUS") return ["bus"];
  return ["transit"];
}

function TramWagon() {
  return (
    <svg
      viewBox="0 0 32 32"
      className="h-[1.625rem] w-[1.625rem]"
      fill="none"
      stroke="var(--timeline-tram-outline)"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M12 3h8m-6 3 2-3 2 3" stroke="currentColor" />
      <path d="M7 12a6 6 0 0 1 6-6h6a6 6 0 0 1 6 6v11H7Z" fill="var(--timeline-tram-roof)" />
      <path d="M7 21h18v4a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2Z" fill="var(--timeline-tram-body)" />
      <rect x="9.5" y="11" width="13" height="8" rx="1.25" fill="var(--timeline-tram-glass)" />
      <path d="M16 11v8" />
      <circle cx="10.5" cy="24" r="1.25" fill="var(--timeline-tram-glass)" />
      <circle cx="21.5" cy="24" r="1.25" fill="var(--timeline-tram-glass)" />
      <path d="M10 28v1.5m12-1.5v1.5" stroke="currentColor" />
    </svg>
  );
}

function TransportMarker({ mode }: { mode: TimelineMode }) {
  if (mode === "tram") {
    return (
      <span className="plan-timeline-vehicle">
        <TramWagon />
      </span>
    );
  }

  const Icon = modeIcons[mode];
  return (
    <span className="plan-timeline-vehicle">
      <Icon className="h-5 w-5" strokeWidth={1.8} aria-hidden="true" />
    </span>
  );
}

export function TransitConnector({
  leg,
  breakBeforeMin,
  isFirstItem,
}: TransitConnectorProps) {
  const { t } = useUiPreferences();

  if (!leg && breakBeforeMin <= 0) {
    return null;
  }

  const rides = leg?.mode === "transit"
    ? (leg.segments ?? []).filter(
        (segment): segment is PublicRide =>
          segment.mode === "tram" || segment.mode === "bus"
      )
    : [];
  // Estimated trips at shared stops can contain a placeholder vehicle segment.
  const hasRoutedVehicles = rides.length > 1 || rides.some(({ line_number }) => line_number?.trim());
  const modes = leg ? getLegModes(leg, hasRoutedVehicles ? rides : []) : [];
  const modeLabels: Record<TimelineMode, string> = {
    walk: t.transitWalk,
    transit: t.transitPublic,
    tram: t.transitTram,
    bus: t.transitBus,
    bike: t.transitBike,
    car: t.transitCar,
  };
  const lineLabel = hasRoutedVehicles
    ? rides
        .map(({ mode, line_number }) => {
          const number = line_number?.trim();
          return number ? `${modeLabels[mode]} ${number}` : modeLabels[mode];
        })
        .join(" → ")
    : leg?.line_label?.trim() || modeLabels[modes[0]];
  const transfers = rides.slice(1).map((nextRide, index) => {
    const from = rides[index].to_label?.trim();
    const to = nextRide.from_label?.trim();
    return from && to && from !== to ? `${from} → ${to}` : from || to || t.noData;
  });
  const routeUrl = leg && isSafeHttpUrl(leg.route_url) ? leg.route_url : null;

  return (
    <div className="plan-timeline-row">
      <div aria-hidden="true" className="flex flex-col items-center gap-1">
        {leg ? (
          modes.map((mode) => <TransportMarker key={mode} mode={mode} />)
        ) : (
          <span className="plan-timeline-vehicle">
            <Coffee className="h-5 w-5" strokeWidth={1.8} aria-hidden="true" />
          </span>
        )}
      </div>

      <div className="min-w-0 space-y-0.5 text-xs leading-snug [overflow-wrap:anywhere]">
        {leg && (
          <>
            <p>
              <strong>{lineLabel}</strong>{" · "}
              <span className="inline-block">
                {leg.duration_min} {t.transitMinutesUnit}
              </span>{" "}
              <span className="plan-timeline-muted">
                ({formatDistance(leg.distance_km, t.noData)})
              </span>
            </p>
            {leg.mode !== "walk" && (leg.from_stop || leg.to_stop) && (
              <p className="plan-timeline-muted">
                {formatNullableText(leg.from_stop, t.noData)} →{" "}
                {formatNullableText(leg.to_stop, t.noData)}
              </p>
            )}
            {transfers.length > 0 && (
              <p className="plan-timeline-muted">
                {t.transitTransfers}: {transfers.join(" · ")}
              </p>
            )}
            {isFirstItem && leg.mode === "walk" && (
              <p className="plan-timeline-muted">{t.transitFromStart}</p>
            )}
          </>
        )}

        {(breakBeforeMin > 0 || routeUrl) && (
          <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
            {breakBeforeMin > 0 && (
              <span className="plan-timeline-muted">
                {t.transitBreakBefore}: {breakBeforeMin} {t.transitMinutesUnit}
              </span>
            )}
            {routeUrl && (
              <a
                href={routeUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="plan-timeline-link inline-flex max-w-full items-center gap-1 font-semibold underline underline-offset-2"
              >
                <span>{t.transitOpenRoute}</span>
                <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
              </a>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
