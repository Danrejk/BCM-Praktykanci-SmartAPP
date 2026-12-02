import { useEffect, useMemo, useRef, useState } from "react";
import * as maplibregl from "maplibre-gl";
import maplibreWorkerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?url";
import { AlertTriangle, Bike, Car, Footprints, TramFront } from "lucide-react";
import { useUiPreferences } from "../../context/UiPreferencesContext";
import type { DayPlanResponse, ReturnLeg, RouteSegment, TransportMode } from "../../types/api";
import { GDANSK_CENTER } from "../../utils/gdanskDistricts";
import type { PlanTabVariant, ResolvedPlanStop } from "./PostcardColumn";

// MapLibre GL v6 loads its tile/GeoJSON worker from a separate ES module file.
// Explicitly register the Vite-resolved asset URL so the worker loads in both
// pre-bundled dev mode and production builds.
if (typeof maplibregl.setWorkerUrl === "function" && maplibreWorkerUrl) {
  maplibregl.setWorkerUrl(maplibreWorkerUrl);
}

const ROUTE_SOURCE_ID = "desk-route-source";
const ROUTE_LAYER_IDS = [
  "desk-route-solid",
  "desk-route-dashed",
  "desk-route-dotted",
  "desk-route-return",
] as const;

type RouteGeoJson = {
  type: "FeatureCollection";
  features: {
    type: "Feature";
    geometry: {
      type: "LineString";
      coordinates: [number, number][];
    };
    properties: {
      color: string;
      weight: number;
      dashKind: DashKind;
      opacity: number;
      title: string;
      subtitle: string;
      meta: string;
    };
  }[];
};

const EMPTY_FEATURE_COLLECTION: RouteGeoJson = {
  type: "FeatureCollection",
  features: [],
};

function createOsmStyle(initialRoutes: RouteGeoJson): maplibregl.StyleSpecification {
  return {
    version: 8,
    sources: {
      osm: {
        type: "raster",
        tiles: ["https://tile.openstreetmap.org/{z}/{x}/{y}.png"],
        tileSize: 256,
        attribution:
          '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
        maxzoom: 19,
      },
      [ROUTE_SOURCE_ID]: {
        type: "geojson",
        data: initialRoutes,
      },
    },
    layers: [
      {
        id: "osm-tiles",
        type: "raster",
        source: "osm",
        minzoom: 0,
        maxzoom: 19,
      },
      {
        id: "desk-route-solid",
        type: "line",
        source: ROUTE_SOURCE_ID,
        filter: ["==", ["get", "dashKind"], "solid"],
        layout: {
          "line-join": "round",
          "line-cap": "round",
        },
        paint: {
          "line-color": ["get", "color"],
          "line-width": ["get", "weight"],
          "line-opacity": ["get", "opacity"],
        },
      },
      {
        id: "desk-route-dashed",
        type: "line",
        source: ROUTE_SOURCE_ID,
        filter: ["==", ["get", "dashKind"], "dashed"],
        layout: {
          "line-join": "round",
          "line-cap": "round",
        },
        paint: {
          "line-color": ["get", "color"],
          "line-width": ["get", "weight"],
          "line-opacity": ["get", "opacity"],
          "line-dasharray": [3, 2],
        },
      },
      {
        id: "desk-route-dotted",
        type: "line",
        source: ROUTE_SOURCE_ID,
        filter: ["==", ["get", "dashKind"], "dotted"],
        layout: {
          "line-join": "round",
          "line-cap": "round",
        },
        paint: {
          "line-color": ["get", "color"],
          "line-width": ["get", "weight"],
          "line-opacity": ["get", "opacity"],
          "line-dasharray": [1.5, 2],
        },
      },
      {
        id: "desk-route-return",
        type: "line",
        source: ROUTE_SOURCE_ID,
        filter: ["==", ["get", "dashKind"], "return"],
        layout: {
          "line-join": "round",
          "line-cap": "round",
        },
        paint: {
          "line-color": ["get", "color"],
          "line-width": ["get", "weight"],
          "line-opacity": ["get", "opacity"],
          "line-dasharray": [2, 1, 0.4, 1],
        },
      },
    ],
  };
}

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

function toLngLat([lat, lng]: [number, number]): [number, number] {
  return [lng, lat];
}

function createOriginMarkerElement(highContrast: boolean): HTMLDivElement {
  const bg = highContrast ? "#000000" : "#1d4d73";
  const ring = highContrast ? "#ffffff" : "#fcf8ee";
  const el = document.createElement("div");
  el.className = "desk-origin-pin";
  el.style.cssText = `width:30px;height:30px;border-radius:9999px;background:${bg};color:#ffffff;border:3px solid ${ring};box-shadow:0 2px 6px rgba(0,0,0,0.35);display:flex;align-items:center;justify-content:center;font-weight:800;font-size:12px;cursor:pointer;`;
  el.textContent = "S";
  return el;
}

function createStopMarkerElement(
  order: number,
  isSelected: boolean,
  isRainVariant: boolean,
  highContrast: boolean
): HTMLDivElement {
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

  const el = document.createElement("div");
  el.className = "desk-stop-pin";
  el.style.cssText = `width:${size}px;height:${size}px;border-radius:9999px;background:${bg};color:${fg};border:${border};box-shadow:0 3px 8px rgba(0,0,0,0.38);display:flex;align-items:center;justify-content:center;font-weight:800;font-size:13px;cursor:pointer;`;
  el.textContent = String(safeOrder);
  return el;
}

function createPopupContent(lines: { text: string; bold?: boolean }[]): HTMLDivElement {
  const root = document.createElement("div");
  root.className = "text-xs font-sans space-y-0.5";
  for (const line of lines) {
    const row = document.createElement("div");
    if (line.bold) {
      row.className = "font-bold";
    }
    row.textContent = line.text;
    root.appendChild(row);
  }
  return root;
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

type DashKind = "solid" | "dashed" | "dotted" | "return";

function segmentStyle(
  mode: RouteSegment["mode"],
  highContrast: boolean
): { color: string; weight: number; dashKind: DashKind; opacity: number } {
  if (highContrast) {
    return {
      color: mode === "tram" ? "#991b1b" : mode === "bike" ? "#065f46" : "#000000",
      weight: mode === "walk" ? 4 : 5,
      dashKind: mode === "walk" ? "dotted" : mode === "bike" ? "dashed" : "solid",
      opacity: 0.95,
    };
  }
  switch (mode) {
    case "tram":
      return { color: "#9e2a1c", weight: 5, dashKind: "solid", opacity: 0.92 };
    case "bus":
      return { color: "#1d4d73", weight: 4.5, dashKind: "solid", opacity: 0.9 };
    case "bike":
      return { color: "#15803d", weight: 4.5, dashKind: "dashed", opacity: 0.9 };
    case "car":
      return { color: "#475569", weight: 4.5, dashKind: "solid", opacity: 0.88 };
    case "walk":
    default:
      return { color: "#5c4938", weight: 3.5, dashKind: "dotted", opacity: 0.85 };
  }
}

function formatSegmentTitle(seg: RouteSegment): string {
  switch (seg.mode) {
    case "tram":
      return `Tramwaj ${seg.line_number ?? ""}`.trim();
    case "bus":
      return `Autobus ${seg.line_number ?? ""}`.trim();
    case "bike":
      return "Rowerem";
    case "car":
      return "Autem";
    case "walk":
    default:
      return "Pieszo";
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
  const mapCanvasRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const markersRef = useRef<maplibregl.Marker[]>([]);
  const lastViewportRef = useRef<{
    map: maplibregl.Map;
    geometryKey: string;
    selectedOrder: number | null;
  } | null>(null);
  const routeGeoJsonRef = useRef<RouteGeoJson>(EMPTY_FEATURE_COLLECTION);
  const [mapReadyVersion, setMapReadyVersion] = useState(0);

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

  const returnColor = highContrast ? "#000000" : "#6b21a8";

  const routeGeoJson = useMemo<RouteGeoJson>(() => {
    const features: RouteGeoJson["features"] = validStopPoints.flatMap((stop, index) => {
      const previous = validStopPoints[index - 1];
      const primaryRoute = !stop.isUsingRainBackup && !previous?.isUsingRainBackup;
      const segments = primaryRoute ? stop.item.transit_from_prev?.segments ?? [] : [];
      const detailed: RouteGeoJson["features"] = segments.flatMap((seg) => {
        const coordinates = seg.coordinates.filter(([lat, lng]) => isValidCoord(lat, lng));
        if (coordinates.length < 2) return [];
        return [{
          type: "Feature",
          geometry: { type: "LineString", coordinates: coordinates.map(toLngLat) },
          properties: {
            ...segmentStyle(seg.mode, highContrast),
            title: formatSegmentTitle(seg),
            subtitle: seg.from_label || seg.to_label
              ? `${seg.from_label ?? "Start"} -> ${seg.to_label ?? "Cel"}`
              : "",
            meta: `${seg.duration_min} min • ${seg.distance_km} km`,
          },
        }];
      });
      if (detailed.length) return detailed;
      return [{
        type: "Feature",
        geometry: {
          type: "LineString",
          coordinates: [previous?.coords ?? originPoint, stop.coords].map(toLngLat),
        },
        properties: {
          color: highContrast ? "#000000" : activeTab === "B" ? "#0c4a6e" : "#9e2a1c",
          weight: highContrast ? 5 : 4,
          dashKind: "dashed",
          opacity: 0.88,
          title: "",
          subtitle: "",
          meta: "",
        },
      }];
    });

    if (returnLeg) {
      const returnPaths = (returnLeg.segments ?? [])
        .map((segment) => segment.coordinates.filter(([lat, lng]) => isValidCoord(lat, lng)))
        .filter((coordinates) => coordinates.length >= 2);
      const last = resolvedStops.at(-1)?.displayedEvent;
      if (!returnPaths.length && last && isValidCoord(last.lat, last.lng) &&
          isValidCoord(plan.origin_lat, plan.origin_lng)) {
        returnPaths.push([[last.lat, last.lng], originPoint]);
      }
      for (const coordinates of returnPaths) {
        features.push({
          type: "Feature",
          geometry: { type: "LineString", coordinates: coordinates.map(toLngLat) },
          properties: {
            color: returnColor,
            weight: highContrast ? 6 : 5,
            dashKind: "return",
            opacity: 0.95,
            title: t.returnToOrigin,
            subtitle: plan.origin_district,
            meta: `${t.returnEstimatedArrival} ${returnLeg.arrival_time}`,
          },
        });
      }
    }

    return { type: "FeatureCollection", features };
  }, [validStopPoints, resolvedStops, originPoint, plan.origin_lat, plan.origin_lng,
      plan.origin_district, highContrast, activeTab, returnLeg, returnColor, t]);

  routeGeoJsonRef.current = routeGeoJson;

  // Initialize MapLibre GL instance with classic OpenStreetMap raster tiles + route layers
  useEffect(() => {
    const container = mapCanvasRef.current;
    if (!container) return;

    let cancelled = false;
    let mapInstance: maplibregl.Map | null = null;

    try {
      mapInstance = new maplibregl.Map({
        // MapLibre observes the canvas container, including grid and font-size changes.
        trackResize: true,
        container,
        style: createOsmStyle(routeGeoJsonRef.current),
        center: toLngLat(originPoint),
        zoom: 13,
        attributionControl: false,
      });

      mapInstance.addControl(
        new maplibregl.NavigationControl({ showCompass: false }),
        "top-left"
      );
      mapInstance.addControl(
        new maplibregl.AttributionControl({ compact: true }),
        "bottom-right"
      );

      const attachRouteInteractions = () => {
        if (!mapInstance || cancelled) return;
        const src = mapInstance.getSource(ROUTE_SOURCE_ID) as
          | maplibregl.GeoJSONSource
          | undefined;
        if (src) {
          src.setData(routeGeoJsonRef.current);
        }
        setMapReadyVersion((v) => v + 1);
      };

      mapInstance.on("style.load", attachRouteInteractions);
      mapInstance.on("load", () => {
        if (!mapInstance || cancelled) return;
        attachRouteInteractions();

        for (const layerId of ROUTE_LAYER_IDS) {
          mapInstance.on("click", layerId, (ev: maplibregl.MapLayerMouseEvent) => {
            const props = ev.features?.[0]?.properties;
            if (!props?.title || !mapInstance) return;
            const lines: { text: string; bold?: boolean }[] = [
              { text: String(props.title), bold: true },
            ];
            if (props.subtitle) lines.push({ text: String(props.subtitle) });
            if (props.meta) lines.push({ text: String(props.meta) });
            new maplibregl.Popup({ offset: 8 })
              .setLngLat(ev.lngLat)
              .setDOMContent(createPopupContent(lines))
              .addTo(mapInstance);
          });

          mapInstance.on("mouseenter", layerId, () => {
            if (mapInstance) mapInstance.getCanvas().style.cursor = "pointer";
          });
          mapInstance.on("mouseleave", layerId, () => {
            if (mapInstance) mapInstance.getCanvas().style.cursor = "";
          });
        }
      });

      mapRef.current = mapInstance;
    } catch {
      // Safe fallback in headless test environments without WebGL
      mapRef.current = null;
    }

    return () => {
      cancelled = true;
      markersRef.current.forEach((m) => m.remove());
      markersRef.current = [];
      lastViewportRef.current = null;
      if (mapInstance) {
        try {
          mapInstance.remove();
        } catch {
          // Ignore cleanup errors in jsdom
        }
      }
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Sync route GeoJSON data whenever routes or map readiness change
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const applyData = () => {
      try {
        const existingSource = map.getSource(ROUTE_SOURCE_ID) as
          | maplibregl.GeoJSONSource
          | undefined;
        if (existingSource) {
          existingSource.setData(routeGeoJsonRef.current);
          return true;
        }
      } catch {
        // Ignore if style is still initializing
      }
      return false;
    };

    if (!applyData()) {
      map.once("styledata", applyData);
      return () => {
        map.off("styledata", applyData);
      };
    }
  }, [routeGeoJson, mapReadyVersion]);

  // Sync Origin & Stop markers
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    markersRef.current.forEach((m) => m.remove());
    markersRef.current = [];

    try {
      const originEl = createOriginMarkerElement(highContrast);
      const originPopup = new maplibregl.Popup({ offset: 14 }).setDOMContent(
        createPopupContent([
          { text: `${t.mapOriginMarker}: ${plan.origin_district}`, bold: true },
        ])
      );
      const originMarker = new maplibregl.Marker({ element: originEl })
        .setLngLat(toLngLat(originPoint))
        .setPopup(originPopup)
        .addTo(map);
      markersRef.current.push(originMarker);

      for (const {
        item,
        displayedEvent,
        isUsingRainBackup,
        coords,
      } of validStopPoints) {
        const stopEl = createStopMarkerElement(
          item.order,
          selectedOrder === item.order,
          isUsingRainBackup || activeTab === "B",
          highContrast
        );
        stopEl.addEventListener("click", () => onSelectStop(item.order));

        const stopPopup = new maplibregl.Popup({ offset: 16 }).setDOMContent(
          createPopupContent([
            { text: `${item.order}. ${displayedEvent.title}`, bold: true },
            { text: `${item.scheduled_start} - ${item.scheduled_end_est}` },
            { text: displayedEvent.venue_name },
          ])
        );

        const marker = new maplibregl.Marker({ element: stopEl })
          .setLngLat(toLngLat(coords))
          .setPopup(stopPopup)
          .addTo(map);
        markersRef.current.push(marker);
      }
    } catch {
      // Safe fallback in headless test environments
    }
  }, [
    originPoint,
    validStopPoints,
    selectedOrder,
    activeTab,
    highContrast,
    plan.origin_district,
    t.mapOriginMarker,
    onSelectStop,
  ]);

  // Resize map when plan changes
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    try {
      map.resize();
    } catch {
      // Ignore in zero-size headless test containers
    }
  }, [plan.plan_id]);

  // Preserve user pan/zoom until plan geometry or selection changes
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const stopPoints = validStopPoints.map((s) => ({
      order: s.item.order,
      coords: s.coords,
    }));
    const geometryKey = JSON.stringify([plan.plan_id, originPoint, stopPoints]);
    const lastViewport = lastViewportRef.current;
    const sameMap = lastViewport?.map === map;
    const geometryChanged = !sameMap || lastViewport.geometryKey !== geometryKey;
    const selectionChanged =
      !sameMap || lastViewport.selectedOrder !== selectedOrder;
    if (!geometryChanged && !selectionChanged) {
      return;
    }
    lastViewportRef.current = { map, geometryKey, selectedOrder };

    const container = map.getContainer();
    const canAnimate =
      Boolean(container) &&
      container.clientWidth > 0 &&
      container.clientHeight > 0;

    if (selectedOrder !== null) {
      const target = stopPoints.find((s) => s.order === selectedOrder);
      if (target) {
        try {
          map.flyTo({
            center: toLngLat(target.coords),
            zoom: Math.max(map.getZoom(), 14),
            duration: canAnimate ? 450 : 0,
          });
        } catch {
          // Safe fallback in headless test environments
        }
        return;
      }
    }

    // Deselecting a stop without changing the plan geometry keeps the map zoomed
    // on that location instead of snapping back to the full-route overview.
    if (!geometryChanged) {
      return;
    }

    const allCoords: [number, number][] = [
      originPoint,
      ...stopPoints.map((s) => s.coords),
    ];
    if (allCoords.length > 1 && canAnimate) {
      try {
        const bounds = new maplibregl.LngLatBounds(
          toLngLat(allCoords[0]),
          toLngLat(allCoords[0])
        );
        for (const coord of allCoords.slice(1)) {
          bounds.extend(toLngLat(coord));
        }
        map.fitBounds(bounds, {
          padding: 42,
          maxZoom: 14,
          duration: canAnimate ? 450 : 0,
        });
      } catch {
        // Ignore bounds error if points are identical
      }
    } else {
      try {
        map.jumpTo({ center: toLngLat(originPoint), zoom: 13 });
      } catch {
        // Ignore in headless test environment
      }
    }
  }, [plan.plan_id, originPoint, validStopPoints, selectedOrder]);

  return (
    <div className="h-full w-full min-w-0 min-h-0 flex flex-col relative desk-map-container">
      {/* Outer wrapper holds soft left & right desk shadows beneath the paper sheet */}
      <div className="desk-map-sheet-wrap flex-1 min-h-0 flex flex-col">
        {/* Physical Paper Map Sheet on the Desk (no navbar) */}
        <div
          className={`desk-map-sheet flex-1 min-h-0 rounded-[2px] flex flex-col relative z-10 ${
            highContrast
              ? "border-2 border-black p-1"
              : "p-2.5 border border-[#c8b698]"
          }`}
        >
          {/* Inner Cartographic Map Frame */}
          <div
            className={`flex-1 min-h-0 relative z-0 overflow-hidden ${
              highContrast
                ? "border border-black"
                : "border border-[#b9a482]/80"
            }`}
          >
            {/* MapLibre GL Canvas */}
            <div
              ref={mapCanvasRef}
              data-testid="desk-map-canvas"
              className="h-full w-full relative"
            />

            {/* Semi-transparent paper texture overlaid ON TOP of the map */}
            <div className="desk-map-paper-overlay" aria-hidden="true" />

            {/* Floating transport mode selector centered at top of map */}
            {onModifyPlan && (
              <div
                role="group"
                aria-label="Tryb transportu na mapie"
                className={`absolute top-3 left-1/2 -translate-x-1/2 z-30 inline-flex items-center bg-white rounded-none p-1 gap-1 ${
                  highContrast
                    ? "border-2 border-black"
                    : "border border-[#5c4938] shadow-md"
                }`}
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
                      className={`px-3 py-1.5 rounded-none text-xs font-bold inline-flex items-center gap-1.5 transition-colors ${
                        active
                          ? highContrast
                            ? "bg-black text-white"
                            : "bg-desk-accent text-white"
                          : "bg-white text-slate-900 hover:bg-stone-100"
                      } disabled:opacity-50`}
                    >
                      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>{label}</span>
                    </button>
                  );
                })}
              </div>
            )}

            {routeGeoJson.features.some((feature) => feature.properties.dashKind === "return") && (
              <span className="absolute top-16 right-3 z-30 inline-flex items-center gap-1.5 border border-desk-border bg-white px-2 py-1 text-xs text-desk-ink shadow-sm">
                <span aria-hidden="true" className="w-5 border-t-2 border-dashed" style={{ borderColor: returnColor }} />
                {t.returnToOrigin}
              </span>
            )}

            {/* Floating Soft Intelligence Transport Advisory Note */}
            {plan.transport_advisory && (
              <div className="absolute bottom-3 left-3 right-12 z-30 px-3 py-1.5 rounded-[3px] bg-amber-50/95 border border-amber-400 text-amber-950 text-xs flex items-center justify-between gap-2 shadow-sm">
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
          </div>
        </div>
      </div>
    </div>
  );
}
