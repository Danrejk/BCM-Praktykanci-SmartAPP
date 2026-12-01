import { useEffect, useMemo, useRef } from "react";
import L from "leaflet";
import {
  MapContainer,
  Marker,
  Polyline,
  Popup,
  TileLayer,
  useMap,
} from "react-leaflet";
import { AlertTriangle, Bike, Car, Compass, Footprints, MapPin, TramFront } from "lucide-react";
import { useUiPreferences } from "../../context/UiPreferencesContext";
import type { DayPlanResponse, ReturnLeg, RouteSegment, TransportMode } from "../../types/api";
import { GDANSK_CENTER } from "../../utils/gdanskDistricts";
import type { PlanTabVariant, ResolvedPlanStop } from "./PostcardColumn";

function isValidCoord(lat: number, lng: number): boolean {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180
  );
}

function createOriginIcon(highContrast: boolean): L.DivIcon {
  const bg = highContrast ? "#000000" : "#1d4d73";
  const ring = highContrast ? "#ffffff" : "#fcf8ee";
  return L.divIcon({
    className: "desk-origin-pin",
    iconSize: [30, 30],
    iconAnchor: [15, 15],
    html: `<div style="width:30px;height:30px;border-radius:9999px;background:${bg};color:#ffffff;border:3px solid ${ring};box-shadow:0 2px 6px rgba(0,0,0,0.35);display:flex;align-items:center;justify-content:center;font-weight:800;font-size:12px;">S</div>`,
  });
}

function createStopIcon(
  order: number,
  isSelected: boolean,
  isRainVariant: boolean,
  highContrast: boolean
): L.DivIcon {
  const safeOrder = Number.isFinite(order) ? Math.trunc(order) : 0;
  const bg = isSelected
    ? highContrast
      ? "#f59e0b"
      : "#9e2a1c"
    : isRainVariant
      ? highContrast
        ? "#1e3a8a"
        : "#0c4a6e"
      : highContrast
        ? "#000000"
        : "#7c2d12";
  const fg = isSelected && highContrast ? "#000000" : "#ffffff";
  const size = isSelected ? 36 : 30;
  const border = highContrast ? "3px solid #ffffff" : "2.5px solid #fcf8ee";

  return L.divIcon({
    className: "desk-stop-pin",
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
    html: `<div style="width:${size}px;height:${size}px;border-radius:9999px;background:${bg};color:${fg};border:${border};box-shadow:0 3px 8px rgba(0,0,0,0.38);display:flex;align-items:center;justify-content:center;font-weight:800;font-size:13px;">${safeOrder}</div>`,
  });
}

interface MapViewportControllerProps {
  originPoint: [number, number];
  stopPoints: { order: number; coords: [number, number] }[];
  selectedOrder: number | null;
  planId: string;
}

function MapViewportController({
  originPoint,
  stopPoints,
  selectedOrder,
  planId,
}: MapViewportControllerProps) {
  const map = useMap();
  const lastViewport = useRef<{ map: L.Map; key: string } | null>(null);

  useEffect(() => {
    try {
      map.invalidateSize({ pan: false });
    } catch {
      // Ignore in zero-size headless test containers
    }
  }, [map, planId]);

  useEffect(() => {
    // Voice updates can rerender the map with new arrays for the same coordinates.
    // Keep the user's pan and zoom until the plan geometry or selection changes.
    const key = JSON.stringify([planId, originPoint, stopPoints, selectedOrder]);
    if (lastViewport.current?.map === map && lastViewport.current.key === key) {
      return;
    }
    lastViewport.current = { map, key };

    const container = map.getContainer();
    const canAnimate =
      Boolean(container) &&
      container.clientWidth > 0 &&
      container.clientHeight > 0;

    if (selectedOrder !== null) {
      const target = stopPoints.find((s) => s.order === selectedOrder);
      if (target) {
        try {
          map.setView(target.coords, Math.max(map.getZoom(), 14), {
            animate: canAnimate,
          });
        } catch {
          // Safe fallback in headless test environments
        }
        return;
      }
    }

    const allCoords: [number, number][] = [
      originPoint,
      ...stopPoints.map((s) => s.coords),
    ];
    if (allCoords.length > 1 && canAnimate) {
      try {
        const bounds = L.latLngBounds(allCoords);
        map.fitBounds(bounds, { padding: [42, 42], maxZoom: 14 });
      } catch {
        // Ignore bounds error if points are identical
      }
    } else {
      try {
        map.setView(originPoint, 13, { animate: false });
      } catch {
        // Ignore in headless test environment
      }
    }
  }, [map, originPoint, stopPoints, selectedOrder, planId]);

  return null;
}

export interface DeskMapProps {
  plan: DayPlanResponse;
  resolvedStops: ResolvedPlanStop[];
  returnLeg?: ReturnLeg | null;
  activeTab: PlanTabVariant;
  selectedOrder: number | null;
  onSelectStop: (order: number) => void;
  onModifyPlan?: (mods: { transport_mode: TransportMode }) => void;
  isModifying?: boolean;
}

const TRANSPORT_MODES: { mode: TransportMode; label: string; Icon: typeof TramFront }[] = [
  { mode: "transit", label: "ZTM", Icon: TramFront },
  { mode: "walk", label: "Pieszo", Icon: Footprints },
  { mode: "bike", label: "Rower", Icon: Bike },
  { mode: "car", label: "Auto", Icon: Car },
];

function segmentStyle(mode: RouteSegment["mode"], highContrast: boolean) {
  if (highContrast) {
    return {
      color: mode === "tram" ? "#991b1b" : mode === "bike" ? "#065f46" : "#000000",
      weight: mode === "walk" ? 4 : 5,
      dashArray: mode === "walk" ? "4 6" : mode === "bike" ? "10 5" : undefined,
      opacity: 0.95,
    };
  }
  switch (mode) {
    case "tram":
      return { color: "#9e2a1c", weight: 5, opacity: 0.92 };
    case "bus":
      return { color: "#1d4d73", weight: 4.5, opacity: 0.9 };
    case "bike":
      return { color: "#15803d", weight: 4.5, dashArray: "10 5", opacity: 0.9 };
    case "car":
      return { color: "#475569", weight: 4.5, opacity: 0.88 };
    case "walk":
    default:
      return { color: "#5c4938", weight: 3.5, dashArray: "4 6", opacity: 0.85 };
  }
}

export function DeskMap({
  plan,
  resolvedStops,
  returnLeg,
  activeTab,
  selectedOrder,
  onSelectStop,
  onModifyPlan,
  isModifying = false,
}: DeskMapProps) {
  const { t, highContrast } = useUiPreferences();

  const originPoint: [number, number] = useMemo(() => {
    if (isValidCoord(plan.origin_lat, plan.origin_lng)) {
      return [plan.origin_lat, plan.origin_lng];
    }
    return [GDANSK_CENTER.lat, GDANSK_CENTER.lng];
  }, [plan.origin_lat, plan.origin_lng]);

  const validStopPoints = useMemo(
    () =>
      resolvedStops
        .filter(({ displayedEvent }) =>
          isValidCoord(displayedEvent.lat, displayedEvent.lng)
        )
        .map((entry) => ({
          ...entry,
          coords: [entry.displayedEvent.lat, entry.displayedEvent.lng] as [
            number,
            number,
          ],
        })),
    [resolvedStops]
  );

  const returnGeometry = returnLeg?.segments?.filter((segment) => segment.coordinates.length >= 2) ?? [];
  const lastStop = resolvedStops.at(-1)?.displayedEvent;
  const returnPaths: [number, number][][] = returnGeometry.length > 0
    ? returnGeometry.map((segment) => segment.coordinates)
    : lastStop && isValidCoord(lastStop.lat, lastStop.lng) && isValidCoord(plan.origin_lat, plan.origin_lng)
      ? [[[lastStop.lat, lastStop.lng], originPoint]]
      : [];
  const returnColor = highContrast ? "#000000" : "#6b21a8";

  const originIcon = useMemo(
    () => createOriginIcon(highContrast),
    [highContrast]
  );

  return (
    <div className="h-full w-full py-3 flex flex-col relative desk-map-container">
      {/* Physical Paper Map Sheet Frame on the Desk */}
      <div
        className={`flex-1 min-h-0 rounded-xl overflow-hidden flex flex-col border relative ${
          highContrast
            ? "bg-white border-2 border-black"
            : "bg-desk-paper border-4 border-[#f5ebd6] shadow-paper"
        }`}
      >
        {/* Top Paper Map Legend Strip */}
        <div
          className={`px-3.5 py-2 border-b flex items-center justify-between gap-3 text-xs shrink-0 z-10 ${
            highContrast
              ? "bg-white text-black border-b-2 border-black"
              : "bg-desk-paper text-desk-ink border-desk-border"
          }`}
        >
          <div className="flex items-center gap-2 font-serif font-bold text-sm">
            <Compass className="h-4 w-4 text-desk-accent shrink-0" aria-hidden="true" />
            <span>{t.mapSheetTitle}</span>
          </div>

          <div className="flex flex-wrap items-center gap-3 text-xs">
            {onModifyPlan && (
              <div
                role="group"
                aria-label="Tryb transportu na mapie"
                className="inline-flex items-center rounded-md border border-desk-border bg-desk-paperAged p-0.5 gap-0.5"
              >
                {TRANSPORT_MODES.map(({ mode, label, Icon }) => {
                  const active = (plan.transport_mode ?? "transit") === mode;
                  return (
                    <button
                      key={mode}
                      type="button"
                      disabled={isModifying}
                      aria-pressed={active}
                      onClick={() => onModifyPlan({ transport_mode: mode })}
                      className={`px-2 py-1 rounded text-[11px] font-semibold inline-flex items-center gap-1 transition-colors ${
                        active
                          ? highContrast
                            ? "bg-black text-white"
                            : "bg-desk-accent text-white shadow-sm"
                          : "text-desk-ink hover:bg-white/70"
                      } disabled:opacity-50`}
                    >
                      <Icon className="h-3 w-3 shrink-0" aria-hidden="true" />
                      <span>{label}</span>
                    </button>
                  );
                })}
              </div>
            )}

            <span className="inline-flex items-center gap-1.5">
              <span className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-desk-stamp text-white text-[10px] font-bold">
                S
              </span>
              <span>
                {t.mapOriginMarker}: <strong>{plan.origin_district}</strong>
              </span>
            </span>

            <span className="inline-flex items-center gap-1.5 font-semibold">
              <MapPin className="h-3.5 w-3.5 text-desk-accent shrink-0" aria-hidden="true" />
              <span>
                {activeTab === "B" ? t.mapLegendPlanB : t.mapLegendPlanA}
              </span>
            </span>
            {returnLeg && returnPaths.length > 0 && (
              <span className="inline-flex items-center gap-1.5">
                <span aria-hidden="true" className="w-5 border-t-2 border-dashed" style={{ borderColor: returnColor }} />
                {t.returnToOrigin}
              </span>
            )}
          </div>
        </div>

        {/* Soft Intelligence Transport Advisory Banner */}
        {plan.transport_advisory && (
          <div className="px-3.5 py-1.5 bg-amber-50 border-b border-amber-300 text-amber-950 text-xs flex items-center justify-between gap-2 shrink-0">
            <span className="inline-flex items-center gap-1.5">
              <AlertTriangle className="h-3.5 w-3.5 text-amber-700 shrink-0" aria-hidden="true" />
              <span>{plan.transport_advisory}</span>
            </span>
            {onModifyPlan && plan.suggested_mode && (
              <button
                type="button"
                disabled={isModifying}
                onClick={() => onModifyPlan({ transport_mode: plan.suggested_mode! })}
                className="px-2 py-0.5 rounded bg-amber-700 hover:bg-amber-800 text-white font-semibold text-[11px] shrink-0 disabled:opacity-50"
              >
                Przełącz na{" "}
                {TRANSPORT_MODES.find((m) => m.mode === plan.suggested_mode)?.label ??
                  plan.suggested_mode}
              </button>
            )}
          </div>
        )}

        {/* Leaflet Map Canvas */}
        <div className="flex-1 min-h-0 relative z-0">
          <MapContainer
            center={originPoint}
            zoom={13}
            scrollWheelZoom={true}
            className="h-full w-full"
          >
            <TileLayer
              attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
              url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
            />

            <MapViewportController
              originPoint={originPoint}
              stopPoints={validStopPoints.map((s) => ({
                order: s.item.order,
                coords: s.coords,
              }))}
              selectedOrder={selectedOrder}
              planId={plan.plan_id}
            />

            {/* Multi-segment real route geometries (ZTM tram/bus + OSRM walk/bike/car) */}
            {validStopPoints.map(({ item, coords, isUsingRainBackup }, index) => {
              const previous = validStopPoints[index - 1];
              const segments = isUsingRainBackup || previous?.isUsingRainBackup
                ? []
                : item.transit_from_prev?.segments?.filter((seg) => seg.coordinates.length >= 2) ?? [];
              if (!segments.length) {
                return (
                  <Polyline
                    key={`estimated-${item.order}`}
                    positions={[previous?.coords ?? originPoint, coords]}
                    pathOptions={{
                      color: highContrast ? "#000000" : activeTab === "B" ? "#0c4a6e" : "#9e2a1c",
                      weight: highContrast ? 5 : 4,
                      dashArray: activeTab === "B" ? "8 6" : "6 6",
                      opacity: 0.88,
                    }}
                  />
                );
              }
              return segments.map((seg, segIdx) => (
                    <Polyline
                      key={`seg-${item.order}-${segIdx}-${seg.mode}`}
                      positions={seg.coordinates}
                      pathOptions={segmentStyle(seg.mode, highContrast)}
                    >
                      <Popup>
                        <div className="text-xs font-sans space-y-0.5">
                          <div className="font-bold">
                            {seg.mode === "tram"
                              ? `Tramwaj ${seg.line_number ?? ""}`
                              : seg.mode === "bus"
                                ? `Autobus ${seg.line_number ?? ""}`
                                : seg.mode === "bike"
                                  ? "Rowerem"
                                  : seg.mode === "car"
                                    ? "Autem"
                                    : "Pieszo"}
                          </div>
                          {(seg.from_label || seg.to_label) && (
                            <div>
                              {seg.from_label ?? "Start"} → {seg.to_label ?? "Cel"}
                            </div>
                          )}
                          <div>
                            {seg.duration_min} min • {seg.distance_km} km
                          </div>
                        </div>
                      </Popup>
                    </Polyline>
              ));
            })}

            {returnLeg && returnPaths.map((positions, index) => (
              <Polyline
                key={`return-${index}`}
                positions={positions}
                className="desk-map-return-route"
                pathOptions={{
                  color: returnColor,
                  weight: highContrast ? 6 : 5,
                  dashArray: "10 5 2 5",
                }}
              >
                <Popup>
                  <div className="text-xs font-sans">
                    <strong>{t.returnToOrigin}</strong> · {plan.origin_district}
                    <div>{t.returnEstimatedArrival} {returnLeg.arrival_time}</div>
                  </div>
                </Popup>
              </Polyline>
            ))}

            {/* Origin Marker */}
            <Marker position={originPoint} icon={originIcon}>
              <Popup>
                <div className="text-xs font-sans">
                  <strong>{t.mapOriginMarker}:</strong> {plan.origin_district}
                </div>
              </Popup>
            </Marker>

            {/* Numbered Stop Markers (1..N) */}
            {validStopPoints.map(
              ({ item, displayedEvent, isUsingRainBackup, coords }) => (
                <Marker
                  key={`${item.order}-${displayedEvent.id}`}
                  position={coords}
                  icon={createStopIcon(
                    item.order,
                    selectedOrder === item.order,
                    isUsingRainBackup || activeTab === "B",
                    highContrast
                  )}
                  eventHandlers={{
                    click: () => onSelectStop(item.order),
                  }}
                >
                  <Popup>
                    <div className="text-xs font-sans space-y-1">
                      <div className="font-bold">
                        {item.order}. {displayedEvent.title}
                      </div>
                      <div>
                        {item.scheduled_start} – {item.scheduled_end_est}
                      </div>
                      <div>{displayedEvent.venue_name}</div>
                    </div>
                  </Popup>
                </Marker>
              )
            )}
          </MapContainer>
        </div>
      </div>
    </div>
  );
}
