import type {
  DayPlanResponse,
  Event,
  EventSearchRequest,
  EventSearchResponse,
  PlanGenerateRequest,
  PlanItem,
  PlanModifyRequest,
  WeatherSummary,
} from "../types/api";

/** Flip to `false` (or open `/?mock=0`) to disable the UI test mock. */
export const DEFAULT_UI_MOCK = true;

export function isUiMockEnabled(): boolean {
  if (import.meta.env.MODE === "test") {
    return false;
  }
  try {
    const params = new URLSearchParams(window.location.search);
    const param = params.get("mock");
    if (param === "0" || param === "false") {
      window.localStorage.setItem("gdansk_ui_mock", "0");
      return false;
    }
    if (param === "1" || param === "true") {
      window.localStorage.setItem("gdansk_ui_mock", "1");
      return true;
    }
    const stored = window.localStorage.getItem("gdansk_ui_mock");
    if (stored === "0") return false;
    if (stored === "1") return true;
  } catch {
    // ignore storage errors
  }
  return DEFAULT_UI_MOCK;
}

const MOCK_BACKUP_INDOOR: Event = {
  id: "mock-ev-backup-ikm",
  title: "Wystawa i kawa w Instytucie Kultury Miejskiej",
  description: "Kameralna wystawa o architekturze Gdańska pod dachem (zamiennik na deszcz).",
  category: "kultura",
  start_time: "2026-12-01T13:00:00",
  end_time: "2026-12-01T14:30:00",
  estimated_duration_min: 90,
  price_pln: 0,
  is_free: true,
  venue_name: "Instytut Kultury Miejskiej (Kunszt Wodny)",
  address: "Targ Rakowy 11",
  district: "Śródmieście",
  lat: 54.3512,
  lng: 18.6458,
  is_indoor: true,
  accessibility: {
    step_free: true,
    elevator: true,
    accessible_toilet: true,
    induction_loop: true,
    notes: "Wejście z poziomu chodnika, winda na wszystkie piętra.",
  },
  source_name: "Otwarty IKM",
  source_url: "https://ikm.gda.pl/",
  distance_km: 1.1,
};

const MOCK_EVENTS: Event[] = [
  {
    id: "mock-ev-1",
    title: "Spacer architektoniczny po Stoczni i Młodym Mieście",
    description: "Plenerowy spacer z przewodnikiem szlakiem dźwigów i starych hal.",
    category: "kultura",
    start_time: "2026-12-01T12:30:00",
    end_time: null,
    estimated_duration_min: 90,
    price_pln: 0,
    is_free: true,
    venue_name: "Brama nr 2 Stoczni Gdańskiej",
    address: "ul. Doki 1",
    district: "Śródmieście",
    lat: 54.3611,
    lng: 18.6493,
    is_indoor: false,
    accessibility: {
      step_free: true,
      elevator: null,
      accessible_toilet: true,
      induction_loop: false,
      notes: "Nawierzchnia brukowana.",
    },
    source_name: "Gdański Archipelag Kultury",
    source_url: "https://gak.gda.pl/",
    distance_km: 1.4,
  },
  {
    id: "mock-ev-2",
    title: "Warsztaty rękodzieła i ceramiki w GAK Plama",
    description: "Otwarte popołudniowe zajęcia manualne dla początkujących.",
    category: "warsztaty",
    start_time: "2026-12-01T15:00:00",
    end_time: "2026-12-01T16:45:00",
    estimated_duration_min: 105,
    price_pln: 25,
    is_free: false,
    venue_name: "GAK Plama",
    address: "ul. Pilotów 11",
    district: "Zaspa",
    lat: 54.3941,
    lng: 18.6042,
    is_indoor: true,
    accessibility: {
      step_free: true,
      elevator: true,
      accessible_toilet: true,
      induction_loop: null,
      notes: null,
    },
    source_name: "Gdański Archipelag Kultury",
    source_url: "https://gak.gda.pl/",
    distance_km: 4.8,
  },
  {
    id: "mock-ev-3",
    title: "Kameralny koncert jazzowy w Bibliotece Manhattan",
    description: null,
    category: "muzyka",
    start_time: "2026-12-01T18:00:00",
    end_time: null,
    estimated_duration_min: 90,
    price_pln: null,
    is_free: null,
    venue_name: "Wojewódzka Biblioteka Publiczna — Manhattan",
    address: "al. Grunwaldzka 82",
    district: "Wrzeszcz",
    lat: 54.3789,
    lng: 18.6067,
    is_indoor: true,
    accessibility: {
      step_free: true,
      elevator: true,
      accessible_toilet: true,
      induction_loop: true,
      notes: "Winda z pasażu handlowego.",
    },
    source_name: "WBP Gdańsk",
    source_url: "https://wbpg.org.pl/",
    distance_km: 3.6,
  },
];

const MOCK_WEATHER: WeatherSummary = {
  will_rain: true,
  temp_c: 8,
  max_precip_prob_pct: 70,
  rain_hours: ["13:00", "14:00"],
  description: "Przelotne opady (tryb podglądu UI)",
};

let lastMockPlan: DayPlanResponse | null = null;

function buildItems(events: Event[]): PlanItem[] {
  return events.map((event, idx) => ({
    order: idx + 1,
    scheduled_start: event.start_time.slice(11, 16) || "12:30",
    scheduled_end_est: event.end_time ? event.end_time.slice(11, 16) : "14:00",
    event,
    transit_from_prev:
      idx === 0
        ? {
            mode: "walk",
            duration_min: 12,
            distance_km: 0.9,
            from_stop: null,
            to_stop: null,
            stop_type: null,
            route_url: "https://www.google.com/maps/dir/?api=1&travelmode=walking",
          }
        : {
            mode: "transit",
            duration_min: 18,
            distance_km: 4.1,
            from_stop: "Dworzec Główny 02",
            to_stop: idx === 1 ? "Zaspa SKM 01" : "Galeria Bałtycka 03",
            stop_type: "TRAM",
            route_url: "https://www.google.com/maps/dir/?api=1&travelmode=transit",
          },
    break_before_min: idx === 0 ? 0 : 15,
    backup_indoor_event: event.is_indoor === false ? MOCK_BACKUP_INDOOR : null,
  }));
}

export function getMockWeather(): WeatherSummary {
  return MOCK_WEATHER;
}

export function getMockEventsSearch(payload: EventSearchRequest): EventSearchResponse {
  return {
    events: MOCK_EVENTS.slice(0, payload.limit ?? 10),
    origin_district: payload.district ?? "Śródmieście",
    voice_summary: "Znalazłem 3 propozycje w Gdańsku (tryb testowy UI).",
  };
}

export function getMockDayPlan(payload: PlanGenerateRequest): DayPlanResponse {
  const events = payload.indoor_only
    ? [MOCK_BACKUP_INDOOR, MOCK_EVENTS[1], MOCK_EVENTS[2]]
    : MOCK_EVENTS;

  const plan: DayPlanResponse = {
    plan_id: `mock-plan-${Date.now()}`,
    origin_district: payload.origin_district || "Śródmieście",
    origin_lat: 54.352,
    origin_lng: 18.6466,
    date: payload.date ?? "2026-12-01",
    start_time: payload.start_time ?? "12:00",
    end_time: payload.end_time ?? "20:00",
    total_cost_pln: null,
    known_cost_sum_pln: 25,
    has_unknown_prices: true,
    weather: MOCK_WEATHER,
    items: buildItems(events),
    voice_summary: "Ułożyłem przykładowy plan dnia w Gdańsku (tryb testowy UI).",
  };
  lastMockPlan = plan;
  return plan;
}

export function getMockModifiedPlan(payload: PlanModifyRequest): DayPlanResponse {
  const base = lastMockPlan ?? getMockDayPlan({ origin_district: "Śródmieście" });
  const excluded = new Set(payload.exclude_event_ids ?? []);

  let events = base.items
    .filter((item) => item.order !== payload.remove_item_order)
    .map((item) => item.event)
    .filter((ev) => !excluded.has(ev.id));

  if (payload.indoor_only) {
    events = events.map((ev) => (ev.is_indoor === false ? MOCK_BACKUP_INDOOR : ev));
  }
  if (payload.cheaper) {
    events = events.map((ev) =>
      ev.price_pln && ev.price_pln > 0 ? MOCK_BACKUP_INDOOR : ev
    );
  }
  if (payload.end_time && payload.end_time <= "17:30") {
    events = events.filter((ev) => ev.start_time.slice(11, 16) < "17:30");
  }
  if (events.length === 0) {
    events = [MOCK_BACKUP_INDOOR];
  }

  const updated: DayPlanResponse = {
    ...base,
    items: buildItems(events),
    voice_summary: "Zaktualizowałem plan dnia (tryb testowy UI).",
  };
  lastMockPlan = updated;
  return updated;
}
