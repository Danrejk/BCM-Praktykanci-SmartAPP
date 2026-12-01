import { useEffect, useMemo } from "react";
import L from "leaflet";
import {
  MapContainer,
  Marker,
  Polyline,
  Popup,
  TileLayer,
  useMap,
} from "react-leaflet";
import { Compass, MapPin } from "lucide-react";
import { useUiPreferences } from "../../context/UiPreferencesContext";
import type { DayPlanResponse } from "../../types/api";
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

  useEffect(() => {
    try {
      map.invalidateSize();
    } catch {
      // Ignore in zero-size headless test containers
    }
  }, [map, planId]);

  useEffect(() => {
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
  activeTab: PlanTabVariant;
  selectedOrder: number | null;
  onSelectStop: (order: number) => void;
}

export function DeskMap({
  plan,
  resolvedStops,
  activeTab,
  selectedOrder,
  onSelectStop,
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

  const routePositions: [number, number][] = useMemo(
    () => [originPoint, ...validStopPoints.map((s) => s.coords)],
    [originPoint, validStopPoints]
  );

  const originIcon = useMemo(
    () => createOriginIcon(highContrast),
    [highContrast]
  );

  return (
    <div className="h-full w-full p-3 flex flex-col relative desk-map-container">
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

          <div className="flex items-center gap-4 text-xs">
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
          </div>
        </div>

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

            {routePositions.length > 1 && (
              <Polyline
                positions={routePositions}
                pathOptions={{
                  color: highContrast
                    ? "#000000"
                    : activeTab === "B"
                      ? "#0c4a6e"
                      : "#9e2a1c",
                  weight: highContrast ? 5 : 4,
                  dashArray: activeTab === "B" ? "8 6" : "6 6",
                  opacity: 0.88,
                }}
              />
            )}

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
