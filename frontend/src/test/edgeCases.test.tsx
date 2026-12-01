import type { ReactNode } from "react";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { DayPlanResponse } from "../types/api";

const startSessionMock = vi.fn().mockResolvedValue("conv-edge-1");
const endSessionMock = vi.fn().mockResolvedValue(undefined);

vi.mock("@elevenlabs/react", () => ({
  ConversationProvider: ({ children }: { children: ReactNode }) => <>{children}</>,
  useConversation: () => ({
    status: "disconnected",
    isSpeaking: false,
    startSession: startSessionMock,
    endSession: endSessionMock,
  }),
}));

import App from "../App";

function buildMinimalPlan(): DayPlanResponse {
  return {
    plan_id: "plan-edge",
    origin_district: "Oliwa",
    origin_lat: 54.4105,
    origin_lng: 18.5608,
    date: "2026-12-01",
    start_time: "12:00",
    end_time: "20:00",
    total_cost_pln: 0,
    known_cost_sum_pln: 0,
    has_unknown_prices: false,
    weather: {
      will_rain: false,
      temp_c: null,
      max_precip_prob_pct: null,
      rain_hours: [],
      description: "",
    },
    items: [
      {
        order: 1,
        scheduled_start: "12:30",
        scheduled_end_est: "14:00",
        event: {
          id: "ev-oliwa-1",
          title: "Spacer po Parku Oliwskim",
          description: "Spacer przyrodniczy.",
          category: "sport",
          start_time: "2026-12-01T12:30:00",
          end_time: "2026-12-01T14:00:00",
          estimated_duration_min: 90,
          price_pln: 0,
          is_free: true,
          venue_name: "Park Oliwski",
          address: "ul. Opata Jacka Rybińskiego",
          district: "Oliwa",
          lat: 54.411,
          lng: 18.562,
          is_indoor: false,
          accessibility: {
            step_free: true,
            elevator: false,
            accessible_toilet: true,
            induction_loop: false,
            notes: "Alejki utwardzone",
          },
          source_name: "Jestem z Gdańska",
          source_url: "https://jestemzgdanska.pl/park-oliwski",
          distance_km: 0.4,
        },
        transit_from_prev: null,
        break_before_min: 0,
        backup_indoor_event: {
          id: "ev-oliwa-backup",
          title: "Palmiarnia Oliwska pod dachem",
          description: "Zwiedzanie rotundy palmiarni.",
          category: "kultura",
          start_time: "2026-12-01T12:30:00",
          end_time: null,
          estimated_duration_min: 60,
          price_pln: 0,
          is_free: true,
          venue_name: "Palmiarnia Parku Oliwskiego",
          address: null,
          district: "Oliwa",
          lat: 54.4112,
          lng: 18.5625,
          is_indoor: true,
          accessibility: {
            step_free: true,
            elevator: null,
            accessible_toilet: null,
            induction_loop: null,
            notes: null,
          },
          source_name: "GZDiZ Gdańsk",
          source_url: "javascript:alert(1)", // Malicious URL must NOT render as clickable <a>
          distance_km: 0.5,
        },
      },
    ],
    voice_summary: "Jednopunktowy darmowy plan na Oliwie.",
  };
}

describe("Edge cases: GPS boundaries, empty plans, non-destructive modify errors, CSB voice start, XSS URL guard", () => {
  beforeEach(() => {
    window.localStorage.clear();
    startSessionMock.mockClear();
    endSessionMock.mockClear();
    vi.restoreAllMocks();
  });

  it("handles GPS inside Gdańsk, GPS outside Gdańsk, GPS permission denial, and district filtering", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(
        JSON.stringify({
          will_rain: false,
          temp_c: 15,
          max_precip_prob_pct: 5,
          rain_hours: [],
          description: "Pogodnie",
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      )
    );

    // 1. GPS inside Gdańsk (Oliwa)
    Object.defineProperty(navigator, "geolocation", {
      configurable: true,
      value: {
        getCurrentPosition: (
          success: (pos: { coords: { latitude: number; longitude: number } }) => void
        ) => {
          success({ coords: { latitude: 54.4105, longitude: 18.5608 } });
        },
      },
    });

    render(<App />);

    // Open Profile modal to configure GPS & district
    fireEvent.click(screen.getByRole("button", { name: /Zmień profil/i }));

    fireEvent.click(
      screen.getByRole("button", { name: /Użyj mojej lokalizacji \(GPS\)/i })
    );
    expect(screen.getByLabelText(/1\. Skąd ruszasz\?/i)).toHaveValue("Oliwa (GPS)");

    // 2. GPS outside Gdańsk (Warsaw) -> shows out-of-bounds status
    Object.defineProperty(navigator, "geolocation", {
      configurable: true,
      value: {
        getCurrentPosition: (
          success: (pos: { coords: { latitude: number; longitude: number } }) => void
        ) => {
          success({ coords: { latitude: 52.2297, longitude: 21.0122 } });
        },
      },
    });

    fireEvent.click(
      screen.getByRole("button", { name: /Użyj mojej lokalizacji \(GPS\)/i })
    );
    expect(
      screen.getByText(/Lokalizacja poza obszarem Gdańska/i)
    ).toBeInTheDocument();

    // 3. GPS permission denied
    Object.defineProperty(navigator, "geolocation", {
      configurable: true,
      value: {
        getCurrentPosition: (
          _success: unknown,
          error: (err: { code: number }) => void
        ) => {
          error({ code: 1 });
        },
      },
    });

    fireEvent.click(
      screen.getByRole("button", { name: /Użyj mojej lokalizacji \(GPS\)/i })
    );
    expect(
      screen.getByText(/Brak zgody na odczyt GPS w przeglądarce/i)
    ).toBeInTheDocument();

    // 4. District picker search & click
    fireEvent.click(
      screen.getByRole("button", { name: /Wybierz dzielnicę z listy/i })
    );
    const filterInput = screen.getByLabelText(/Szukaj spośród dzielnic Gdańska/i);
    fireEvent.change(filterInput, { target: { value: "Przymorze" } });
    fireEvent.click(screen.getByRole("button", { name: "Przymorze Wielkie" }));
    expect(screen.getByLabelText(/1\. Skąd ruszasz\?/i)).toHaveValue(
      "Przymorze Wielkie"
    );
  });

  it("renders empty-results card when POST /api/plan returns zero items", async () => {
    const emptyPlan: DayPlanResponse = {
      ...buildMinimalPlan(),
      items: [],
    };

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      if (String(input).startsWith("/api/weather")) {
        return new Response(JSON.stringify(emptyPlan.weather), { status: 200 });
      }
      return new Response(JSON.stringify(emptyPlan), { status: 200 });
    });

    render(<App />);
    fireEvent.click(
      screen.getByRole("button", { name: /Zaplanuj swój dzień/i })
    );

    await waitFor(() => {
      expect(
        screen.getByText(/Brak pasujących wydarzeń w wybranym oknie/i)
      ).toBeInTheDocument();
    });
  });

  it("preserves existing Screen 2 plan on modify error, blocks javascript: source_url, and closes detail card via Escape", async () => {
    const validPlan = buildMinimalPlan();

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.startsWith("/api/weather")) {
        return new Response(JSON.stringify(validPlan.weather), { status: 200 });
      }
      if (url === "/api/plan") {
        return new Response(JSON.stringify(validPlan), { status: 200 });
      }
      if (url === "/api/plan/modify") {
        return new Response(
          JSON.stringify({ detail: "Brak alternatywnych wydarzeń w bazie." }),
          { status: 422, headers: { "Content-Type": "application/json" } }
        );
      }
      throw new Error(`Unexpected URL: ${url}`);
    });

    render(<App />);
    fireEvent.click(
      screen.getByRole("button", { name: /Zaplanuj swój dzień/i })
    );

    await waitFor(() => {
      expect(
        screen.getByText("Spacer po Parku Oliwskim")
      ).toBeInTheDocument();
    });

    // Free total cost displays "Bezpłatne"
    expect(screen.getAllByText("Bezpłatne").length).toBeGreaterThanOrEqual(1);

    // Toggle paperclip rain backup on Postcard 1 -> switches to Palmiarnia Oliwska
    // whose source_url is "javascript:alert(1)" — must NOT render an <a> link!
    fireEvent.click(
      screen.getByRole("button", {
        name: /Spinacz Planu B: zamiennik na deszcz: Palmiarnia Oliwska pod dachem/i,
      })
    );
    expect(
      screen.getByText("Palmiarnia Oliwska pod dachem")
    ).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /GZDiZ Gdańsk/i })).not.toBeInTheDocument();
    expect(screen.getByText(/Źródło: brak danych/i)).toBeInTheDocument();

    // Open detail sheet and close it via Escape key
    fireEvent.click(
      screen.getByRole("button", {
        name: /Otwórz kartę szczegółów wydarzenia na mapie: Palmiarnia Oliwska pod dachem/i,
      })
    );
    expect(
      screen.getByRole("dialog", { name: "Palmiarnia Oliwska pod dachem" })
    ).toBeInTheDocument();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    // Trigger custom modification instruction that fails with 422 -> plan remains intact + alert shown!
    fireEvent.click(screen.getByRole("button", { name: /Otwórz korektę/i }));
    fireEvent.change(
      screen.getByLabelText(/Wpisz polecenie własnymi słowami/i),
      { target: { value: "  coś o północy  " } }
    );
    fireEvent.click(screen.getByRole("button", { name: /Zastosuj korektę/i }));

    await waitFor(() => {
      expect(
        screen.getByRole("alert")
      ).toHaveTextContent(/Brak alternatywnych wydarzeń w bazie/i);
    });
    expect(fetch).toHaveBeenCalledWith("/api/plan/modify", expect.objectContaining({
      body: JSON.stringify({ plan_id: validPlan.plan_id, instruction: "coś o północy" }),
    }));

    // Existing plan is NOT lost!
    expect(
      screen.getByText("Palmiarnia Oliwska pod dachem")
    ).toBeInTheDocument();
  });

  it("starts ElevenLabs session with Kashubian (CSB) greeting while keeping standard UserMode", async () => {
    Object.defineProperty(navigator, "mediaDevices", {
      configurable: true,
      value: {
        getUserMedia: vi.fn().mockResolvedValue({ getTracks: () => [] }),
      },
    });

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.startsWith("/api/weather")) {
        return new Response(
          JSON.stringify({
            will_rain: false,
            temp_c: 16,
            max_precip_prob_pct: 0,
            rain_hours: [],
            description: "Bezchmurnie",
          }),
          { status: 200 }
        );
      }
      if (url === "/api/elevenlabs/token") {
        return new Response(
          JSON.stringify({
            token: "webrtc-token-xyz",
            agent_id: "agent-gdansk",
            voices: { standard: "voice-standard-id" },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      throw new Error(`Unexpected URL: ${url}`);
    });

    render(<App />);

    // Switch language to CSB (Kashubian)
    fireEvent.click(screen.getByRole("button", { name: "CSB" }));

    await act(async () => {
      fireEvent.click(
        screen.getByRole("button", { name: "Zacznij" })
      );
    });

    await waitFor(() => {
      expect(startSessionMock).toHaveBeenCalledTimes(1);
    });

    expect(startSessionMock).toHaveBeenCalledWith(
      expect.objectContaining({
        conversationToken: "webrtc-token-xyz",
        connectionType: "webrtc",
        dynamicVariables: { user_mode: "standard" },
        overrides: expect.objectContaining({
          agent: {
            firstMessage: expect.stringContaining("Gduńskù"),
          },
          tts: {
            voiceId: "voice-standard-id",
          },
        }),
      })
    );
  });

  it("separates profile settings into ProfileModal, sends transport & discount fields, and shows cost breakdown", async () => {
    const planBodies: Record<string, unknown>[] = [];
    const planWithTransport: DayPlanResponse = {
      ...buildMinimalPlan(),
      transport_mode: "transit",
      transport_cost_pln: 4.8,
      known_cost_sum_pln: 19.8,
      total_cost_pln: 19.8,
      has_unknown_prices: false,
      items: [
        {
          order: 1,
          scheduled_start: "14:00",
          scheduled_end_est: "15:30",
          transit_from_prev: null,
          break_before_min: 0,
          backup_indoor_event: null,
          event: {
            id: "ev-paid",
            title: "Koncert",
            description: null,
            category: "muzyka",
            start_time: "2026-12-01T14:00:00",
            end_time: "2026-12-01T15:30:00",
            estimated_duration_min: 90,
            price_pln: 15,
            is_free: false,
            venue_name: "IKM",
            address: "Targ Rakowy 11",
            district: "Śródmieście",
            lat: 54.351,
            lng: 18.645,
            is_indoor: true,
            accessibility: {
              step_free: true,
              elevator: null,
              accessible_toilet: null,
              induction_loop: null,
              notes: null,
            },
            source_name: "Test",
            source_url: "https://example.test/ev-paid",
            distance_km: 1.5,
          },
        },
      ],
    };

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.startsWith("/api/weather")) {
        return new Response(JSON.stringify(planWithTransport.weather), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      if (url === "/api/plan") {
        planBodies.push(
          JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>
        );
        return new Response(JSON.stringify(planWithTransport), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      throw new Error(`Unexpected URL: ${url}`);
    });

    render(<App />);

    // Screen 1 does not clutter with age/location/barrier inputs or empty captions log
    expect(screen.queryByLabelText(/2\. Wiek/i)).not.toBeInTheDocument();
    expect(
      screen.queryByLabelText(/1\. Skąd ruszasz\?/i)
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("log", { name: /Napisy na żywo/i })
    ).not.toBeInTheDocument();

    // Time-of-day preset ("Wieczór") updates "Od" and "Do" underneath "Pora" in 24h format
    fireEvent.click(screen.getByRole("button", { name: "Wieczór" }));
    expect(screen.getByLabelText("Od")).toHaveValue("17:00");
    expect(screen.getByLabelText("Do")).toHaveValue("22:00");

    // Date input displays DD.MM.YYYY and accepts Polish DD.MM.YYYY format
    const dateInput = screen.getByLabelText("Dzień planu", {
      selector: "input",
    }) as HTMLInputElement;
    expect(dateInput.value).toMatch(/^\d{2}\.\d{2}\.\d{4}$/);
    fireEvent.change(dateInput, { target: { value: "15.12.2026" } });
    expect(dateInput).toHaveValue("15.12.2026");

    // Open Profile modal via navbar button
    fireEvent.click(screen.getByRole("button", { name: /^Profil$/i }));
    expect(
      screen.getByRole("dialog", { name: /Twój profil/i })
    ).toBeInTheDocument();

    // Enable 50% ticket discount
    fireEvent.click(
      screen.getByLabelText(/Mam zniżkę na bilety \(%\)/i)
    );
    const discountInput = screen.getByLabelText(/Wysokość zniżki \(%\)/i);
    expect(discountInput).toHaveValue(50);
    fireEvent.change(discountInput, { target: { value: "37" } });

    // Close Profile modal
    fireEvent.click(screen.getByRole("button", { name: /Gotowe/i }));
    expect(
      screen.queryByRole("dialog", { name: /Twój profil/i })
    ).not.toBeInTheDocument();

    // Profile summary pill reflects discount
    expect(screen.getByText(/zniżka 37%/i)).toBeInTheDocument();

    // Submit plan
    fireEvent.click(
      screen.getByRole("button", { name: /Zaplanuj swój dzień/i })
    );

    await waitFor(() => {
      expect(planBodies.length).toBe(1);
    });
    expect(planBodies[0]).toMatchObject({
      transport_mode: "transit",
      has_transit_pass: false,
      transit_discount_pct: 37,
    });

    // Screen 2 shows cost breakdown (events + transit = total)
    await waitFor(() => {
      expect(
        screen.getByText(/Wydarzenia: 15 \+ Dojazd: 4\.80 = 19\.80 zł/i)
      ).toBeInTheDocument();
    });
  });
});
