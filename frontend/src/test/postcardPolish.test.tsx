import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";

const mapMockFns = vi.hoisted(() => ({
  flyTo: vi.fn(),
  jumpTo: vi.fn(),
  fitBounds: vi.fn(),
  resize: vi.fn(),
  getZoom: vi.fn(() => 13),
  setWorkerUrl: vi.fn(),
  setData: vi.fn(),
  lastStyle: null as null | Record<string, unknown>,
}));

vi.mock("maplibre-gl", () => {
  class MockMap {
    constructor(opts?: { style?: Record<string, unknown> }) {
      mapMockFns.lastStyle = opts?.style ?? null;
    }
    flyTo = mapMockFns.flyTo;
    jumpTo = mapMockFns.jumpTo;
    fitBounds = mapMockFns.fitBounds;
    resize = mapMockFns.resize;
    getZoom = mapMockFns.getZoom;
    addControl = vi.fn();
    on = vi.fn();
    once = vi.fn();
    off = vi.fn();
    getSource = vi.fn(() => ({ setData: mapMockFns.setData }));
    remove = vi.fn();
    isStyleLoaded = vi.fn(() => false);
    getContainer = vi.fn(() => ({ clientWidth: 600, clientHeight: 400 }));
  }
  class MockMarker {
    setLngLat = vi.fn(() => this);
    setPopup = vi.fn(() => this);
    addTo = vi.fn(() => this);
    remove = vi.fn();
  }
  class MockPopup {
    setLngLat = vi.fn(() => this);
    setDOMContent = vi.fn(() => this);
    addTo = vi.fn(() => this);
  }
  class MockLngLatBounds {
    extend = vi.fn(() => this);
  }
  return {
    Map: MockMap,
    Marker: MockMarker,
    Popup: MockPopup,
    LngLatBounds: MockLngLatBounds,
    NavigationControl: vi.fn(),
    AttributionControl: vi.fn(),
    setWorkerUrl: mapMockFns.setWorkerUrl,
  };
});

import { UiPreferencesProvider } from "../context/UiPreferencesContext";
import { DeskMap } from "../components/workspace/DeskMap";
import { EventDetailSheet } from "../components/workspace/EventDetailSheet";
import { PostcardCard } from "../components/workspace/PostcardCard";
import type { ResolvedPlanStop } from "../components/workspace/PostcardColumn";
import type { DayPlanResponse, Event, ReturnLeg } from "../types/api";
import { getEventImageUrl, getFallbackEventImage } from "../utils/eventImages";

function makeEvent(overrides: Partial<Event> = {}): Event {
  return {
    id: "ev-test-1",
    title: "Koncert jazzowy w Stoczni Gdańskiej",
    description: "Wieczorny koncert plenerowy.",
    category: "muzyka",
    start_time: "2026-12-01T18:00:00",
    end_time: "2026-12-01T20:00:00",
    estimated_duration_min: 120,
    price_pln: 0,
    is_free: true,
    venue_name: "Ulica Elektryków",
    address: "ul. Elektryków 1",
    district: "Młode Miasto",
    lat: 54.361,
    lng: 18.649,
    is_indoor: false,
    accessibility: {
      step_free: true,
      elevator: null,
      accessible_toilet: true,
      induction_loop: false,
      notes: null,
    },
    source_name: "Trójmiasto.pl",
    source_url: "https://example.com/event/1",
    image_url: null,
    distance_km: 1.5,
    ...overrides,
  };
}

function makeStop(event: Event): ResolvedPlanStop {
  return {
    item: {
      order: 1,
      scheduled_start: "18:00",
      scheduled_end_est: "20:00",
      event,
      transit_from_prev: null,
      break_before_min: 0,
      backup_indoor_event: null,
    },
    displayedEvent: event,
    isUsingRainBackup: false,
  };
}

it("preserves the map viewport across rerenders and focuses a newly selected stop", () => {
  const stop = makeStop(makeEvent());
  const plan: DayPlanResponse = {
    plan_id: "viewport-test",
    origin_district: "Wrzeszcz",
    origin_lat: 54.3774,
    origin_lng: 18.6056,
    date: "2026-12-01",
    start_time: "17:00",
    end_time: "20:00",
    total_cost_pln: 0,
    known_cost_sum_pln: 0,
    has_unknown_prices: false,
    weather: {
      will_rain: false,
      temp_c: null,
      max_precip_prob_pct: null,
      rain_hours: [],
      description: "Pogodnie",
    },
    items: [stop.item],
    voice_summary: "",
  };
  const onSelectStop = vi.fn();
  const view = (selectedOrder: number | null) => (
    <UiPreferencesProvider>
      <DeskMap
        plan={plan}
        resolvedStops={[stop]}
        activeTab="A"
        selectedOrder={selectedOrder}
        onSelectStop={onSelectStop}
      />
    </UiPreferencesProvider>
  );
  const { rerender } = render(view(null));
  mapMockFns.flyTo.mockClear();
  mapMockFns.fitBounds.mockClear();
  mapMockFns.jumpTo.mockClear();

  rerender(view(null));
  expect(mapMockFns.flyTo).not.toHaveBeenCalled();
  expect(mapMockFns.fitBounds).not.toHaveBeenCalled();

  rerender(view(1));
  expect(mapMockFns.flyTo).toHaveBeenCalledWith(
    expect.objectContaining({
      center: [stop.displayedEvent.lng, stop.displayedEvent.lat],
      zoom: 14,
    })
  );

  mapMockFns.flyTo.mockClear();
  rerender(view(1));
  expect(mapMockFns.flyTo).not.toHaveBeenCalled();

  // Clicking off the selected postcard keeps the map zoomed on that stop
  mapMockFns.flyTo.mockClear();
  mapMockFns.fitBounds.mockClear();
  mapMockFns.jumpTo.mockClear();
  rerender(view(null));
  expect(mapMockFns.flyTo).not.toHaveBeenCalled();
  expect(mapMockFns.fitBounds).not.toHaveBeenCalled();
  expect(mapMockFns.jumpTo).not.toHaveBeenCalled();
});

it("registers the MapLibre worker URL and feeds detailed route segments to the GeoJSON route source", () => {
  expect(mapMockFns.setWorkerUrl).toHaveBeenCalledWith(
    expect.stringContaining("maplibre-gl-worker")
  );

  const event = makeEvent();
  const stopWithSegments: ResolvedPlanStop = {
    item: {
      order: 1,
      scheduled_start: "18:00",
      scheduled_end_est: "20:00",
      event,
      transit_from_prev: {
        mode: "transit",
        duration_min: 18,
        distance_km: 3.2,
        from_stop: "Wrzeszcz PKP",
        to_stop: "Brama Wyżynna",
        stop_type: "TRAM",
        line_label: "6",
        route_url: "https://maps.google.com",
        segments: [
          {
            mode: "walk",
            from_label: "Start",
            to_label: "Wrzeszcz PKP",
            duration_min: 4,
            distance_km: 0.3,
            coordinates: [
              [54.3774, 18.6056],
              [54.3781, 18.6082],
            ],
          },
          {
            mode: "tram",
            line_number: "6",
            from_label: "Wrzeszcz PKP",
            to_label: "Brama Wyżynna",
            duration_min: 14,
            distance_km: 2.9,
            coordinates: [
              [54.3781, 18.6082],
              [54.369, 18.628],
              [54.361, 18.649],
            ],
          },
        ],
      },
      break_before_min: 0,
      backup_indoor_event: null,
    },
    displayedEvent: event,
    isUsingRainBackup: false,
  };

  const plan: DayPlanResponse = {
    plan_id: "route-segments-test",
    origin_district: "Wrzeszcz",
    origin_lat: 54.3774,
    origin_lng: 18.6056,
    date: "2026-12-01",
    start_time: "17:00",
    end_time: "20:00",
    total_cost_pln: 0,
    known_cost_sum_pln: 0,
    has_unknown_prices: false,
    weather: {
      will_rain: false,
      temp_c: null,
      max_precip_prob_pct: null,
      rain_hours: [],
      description: "Pogodnie",
    },
    items: [stopWithSegments.item],
    voice_summary: "",
  };

  const returnLeg: ReturnLeg = {
    mode: "walk",
    duration_min: 25,
    distance_km: 1.5,
    from_stop: null,
    to_stop: null,
    stop_type: null,
    route_url: "https://maps.google.com",
    departure_time: "19:00",
    arrival_time: "19:25",
    segments: [{
      mode: "walk",
      duration_min: 25,
      distance_km: 1.5,
      coordinates: [[event.lat, event.lng], [plan.origin_lat, plan.origin_lng]],
    }],
  };
  const view = (stop: ResolvedPlanStop, route: ReturnLeg, activeTab: "A" | "B") => (
    <UiPreferencesProvider>
      <DeskMap
        plan={plan}
        resolvedStops={[stop]}
        returnLeg={route}
        activeTab={activeTab}
        selectedOrder={null}
        onSelectStop={vi.fn()}
      />
    </UiPreferencesProvider>
  );
  mapMockFns.setData.mockClear();
  const { rerender } = render(view(stopWithSegments, returnLeg, "A"));
  expect(mapMockFns.lastStyle?.layers).toEqual(expect.arrayContaining([
    expect.objectContaining({ id: "desk-route-return", filter: ["==", ["get", "dashKind"], "return"] }),
  ]));

  expect(mapMockFns.setData).toHaveBeenCalledWith(
    expect.objectContaining({
      type: "FeatureCollection",
      features: [
        expect.objectContaining({
          geometry: {
            type: "LineString",
            coordinates: [
              [18.6056, 54.3774],
              [18.6082, 54.3781],
            ],
          },
          properties: expect.objectContaining({ dashKind: "dotted" }),
        }),
        expect.objectContaining({
          geometry: {
            type: "LineString",
            coordinates: [
              [18.6082, 54.3781],
              [18.628, 54.369],
              [18.649, 54.361],
            ],
          },
          properties: expect.objectContaining({
            dashKind: "solid",
            title: "Tramwaj 6",
          }),
        }),
        expect.objectContaining({
          geometry: {
            type: "LineString",
            coordinates: [[event.lng, event.lat], [plan.origin_lng, plan.origin_lat]],
          },
          properties: expect.objectContaining({ dashKind: "return", meta: "Powrót około 19:25" }),
        }),
      ],
    })
  );

  const backup = makeEvent({ id: "rain-stop", lat: 54.36, lng: 18.65, is_indoor: true });
  mapMockFns.setData.mockClear();
  rerender(view(
    { ...stopWithSegments, displayedEvent: backup, isUsingRainBackup: true },
    { ...returnLeg, segments: [], departure_time: "19:10", arrival_time: "19:35" },
    "B"
  ));
  expect(mapMockFns.setData).toHaveBeenLastCalledWith({
    type: "FeatureCollection",
    features: [
      expect.objectContaining({
        geometry: {
          type: "LineString",
          coordinates: [[plan.origin_lng, plan.origin_lat], [backup.lng, backup.lat]],
        },
        properties: expect.objectContaining({ dashKind: "dashed" }),
      }),
      expect.objectContaining({
        geometry: {
          type: "LineString",
          coordinates: [[backup.lng, backup.lat], [plan.origin_lng, plan.origin_lat]],
        },
        properties: expect.objectContaining({ dashKind: "return", meta: "Powrót około 19:35" }),
      }),
    ],
  });
});

describe("Postcard polish & event images", () => {
  it("resolves safe http image_url or falls back to category illustration", () => {
    expect(getEventImageUrl("https://cdn.example.com/photo.jpg", "muzyka")).toBe(
      "https://cdn.example.com/photo.jpg"
    );
    expect(getEventImageUrl("javascript:alert(1)", "muzyka")).toBe(
      "/images/postcards/muzyka.svg"
    );
    expect(getEventImageUrl(null, "warsztaty")).toBe(
      "/images/postcards/warsztaty.svg"
    );
    expect(getFallbackEventImage("nieznana-kategoria")).toBe(
      "/images/postcards/default.svg"
    );
  });

  it("shows the source photo next to the postmark without a visible category caption", () => {
    const eventWithPhoto = makeEvent({
      image_url: "https://cdn.example.com/jazz.jpg",
    });
    const onSelect = vi.fn();

    const { rerender } = render(
      <UiPreferencesProvider>
        <PostcardCard
          item={makeStop(eventWithPhoto).item}
          displayedEvent={eventWithPhoto}
          isUsingRainBackup={false}
          isSelected={false}
          isModifying={false}
          onSelect={onSelect}
          onReplaceItem={vi.fn()}
          onToggleRainBackup={vi.fn()}
        />
      </UiPreferencesProvider>
    );

    const heading = screen.getByRole("heading", { level: 3 });
    expect(heading).toHaveTextContent(eventWithPhoto.title);
    const stamp = screen.getByRole("img", { name: eventWithPhoto.category });
    const stampPhoto = stamp.querySelector("img");
    expect(stampPhoto).toHaveAttribute("src", eventWithPhoto.image_url);
    expect(stamp.previousElementSibling?.localName).toBe("svg");
    expect(stamp.previousElementSibling).toHaveAttribute("aria-hidden", "true");
    expect(stamp).not.toHaveTextContent(eventWithPhoto.category);

    fireEvent.error(stampPhoto!);
    expect(stamp.querySelector("img")).not.toBeInTheDocument();

    fireEvent.click(heading);
    expect(onSelect).toHaveBeenCalledTimes(1);

    const eventNoPhoto = makeEvent({ category: "kultura", image_url: null });
    rerender(
      <UiPreferencesProvider>
        <PostcardCard
          item={makeStop(eventNoPhoto).item}
          displayedEvent={eventNoPhoto}
          isUsingRainBackup={false}
          isSelected={false}
          isModifying={false}
          onSelect={onSelect}
          onReplaceItem={vi.fn()}
          onToggleRainBackup={vi.fn()}
        />
      </UiPreferencesProvider>
    );
    const fallbackStamp = screen.getByRole("img", { name: eventNoPhoto.category });
    expect(fallbackStamp.querySelector("img")).not.toBeInTheDocument();
    expect(fallbackStamp).not.toHaveTextContent(eventNoPhoto.category);
  });

  it("renders event photo with fallback and places source label above visit button in EventDetailSheet", () => {
    const event = makeEvent({
      image_url: "https://cdn.example.com/broken.jpg",
    });

    render(
      <UiPreferencesProvider>
        <EventDetailSheet
          stop={makeStop(event)}
          onClose={vi.fn()}
          onToggleRainBackup={vi.fn()}
        />
      </UiPreferencesProvider>
    );

    const img = screen.getByRole("img", { name: event.title }) as HTMLImageElement;
    expect(img).toHaveAttribute("src", "https://cdn.example.com/broken.jpg");

    // Simulate broken remote image -> falls back to local category image
    fireEvent.error(img);
    expect(img).toHaveAttribute("src", "/images/postcards/muzyka.svg");

    // Source label appears above the Visit Source link inside the stacked footer
    const sourceText = screen.getByText(/Trójmiasto\.pl/i);
    const visitLink = screen.getByRole("link", { name: /Otwórz stronę źródłową/i });
    expect(
      sourceText.compareDocumentPosition(visitLink) &
        Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();
  });
});
