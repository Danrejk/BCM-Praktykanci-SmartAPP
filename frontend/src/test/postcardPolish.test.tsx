import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import L from "leaflet";
import { UiPreferencesProvider } from "../context/UiPreferencesContext";
import { DeskMap } from "../components/workspace/DeskMap";
import { EventDetailSheet } from "../components/workspace/EventDetailSheet";
import { PostcardCard } from "../components/workspace/PostcardCard";
import type { ResolvedPlanStop } from "../components/workspace/PostcardColumn";
import type { DayPlanResponse, Event } from "../types/api";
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
  const setView = vi.spyOn(L.Map.prototype, "setView");
  try {
    rerender(view(null));
    expect(setView).not.toHaveBeenCalled();

    rerender(view(1));
    expect(setView).toHaveBeenCalledWith(
      [stop.displayedEvent.lat, stop.displayedEvent.lng], 14, expect.objectContaining({ animate: false })
    );

    setView.mockClear();
    rerender(view(1));
    expect(setView).not.toHaveBeenCalled();
  } finally {
    setView.mockRestore();
  }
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
