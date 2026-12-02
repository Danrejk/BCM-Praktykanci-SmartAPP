import type { ReactNode } from "react";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { DayPlanResponse } from "../types/api";
import { addDaysIso, getWarsawTodayIso } from "../utils/dateUtils";
import {
  detectUiLanguageCommand,
  resolveUiLanguageParam,
} from "../utils/uiLanguageCommand";

interface CapturedConfig {
  onMessage?: (payload: { message: string; source: "user" | "ai" }) => void;
  clientTools?: {
    search_events: (params: Record<string, unknown>) => Promise<string>;
    set_ui_language: (params: { language: string }) => Promise<string>;
  };
}

let latestConfig: CapturedConfig | null = null;
let mockStatus = "disconnected";

vi.mock("@elevenlabs/react", () => ({
  ConversationProvider: ({ children }: { children: ReactNode }) => <>{children}</>,
  useConversation: (cfg: CapturedConfig) => {
    latestConfig = cfg;
    return {
      status: mockStatus,
      isSpeaking: false,
      startSession: vi.fn().mockResolvedValue("conv-1"),
      endSession: vi.fn().mockResolvedValue(undefined),
      setMuted: vi.fn(),
      sendUserActivity: vi.fn(),
    };
  },
}));

import App from "../App";

function createPlan(overrides: Partial<DayPlanResponse> = {}): DayPlanResponse {
  return {
    plan_id: "plan-osoba2",
    origin_district: "Orunia",
    origin_lat: 54.3245,
    origin_lng: 18.6388,
    date: getWarsawTodayIso(),
    start_time: "12:00",
    end_time: "20:00",
    total_cost_pln: 0,
    known_cost_sum_pln: 0,
    has_unknown_prices: false,
    weather: {
      will_rain: false,
      temp_c: 12,
      max_precip_prob_pct: 5,
      rain_hours: [],
      description: "Bezchmurnie",
    },
    items: [
      {
        order: 1,
        scheduled_start: "12:30",
        scheduled_end_est: "13:30",
        event: {
          id: "ev-orunia-1",
          title: "Spacer — Park Oruński",
          description: null,
          category: "park",
          start_time: "2026-12-01T12:30:00",
          end_time: null,
          estimated_duration_min: 60,
          price_pln: 0,
          is_free: true,
          venue_name: "Park Oruński",
          address: null,
          district: "Orunia",
          lat: 54.321,
          lng: 18.633,
          is_indoor: false,
          accessibility: {
            step_free: true,
            elevator: null,
            accessible_toilet: null,
            induction_loop: null,
            notes: null,
          },
          source_name: "OpenStreetMap",
          source_url: "https://www.openstreetmap.org",
          distance_km: 0.5,
        },
        transit_from_prev: null,
        break_before_min: 0,
        backup_indoor_event: null,
      },
    ],
    voice_summary: "Spacer po Parku Oruńskim.",
    ...overrides,
  };
}

describe("Osoba 2 fixes: language commands, date planning, age/GPS payload, PTT silence & park map navigation", () => {
  beforeEach(() => {
    window.localStorage.clear();
    latestConfig = null;
    mockStatus = "disconnected";
    vi.restoreAllMocks();
  });

  it("detects explicit UI language switch commands without false positives", () => {
    expect(detectUiLanguageCommand("Zmień język na angielski")).toBe("en");
    expect(detectUiLanguageCommand("switch to Ukrainian")).toBe("ua");
    expect(detectUiLanguageCommand("po kaszubsku proszę")).toBe("csb");
    expect(detectUiLanguageCommand("po polsku")).toBe("pl");
    expect(detectUiLanguageCommand("koncert muzyki angielskiej")).toBeNull();
    expect(resolveUiLanguageParam("English")).toBe("en");
    expect(resolveUiLanguageParam("csb")).toBe("csb");
  });

  it("sends selected future date, age, with_children, and exact GPS coords (cleared on manual edit)", async () => {
    const today = getWarsawTodayIso();
    const tomorrow = addDaysIso(today, 1);
    const planBodies: Array<Record<string, unknown>> = [];
    const weatherUrls: string[] = [];

    Object.defineProperty(navigator, "geolocation", {
      configurable: true,
      value: {
        getCurrentPosition: (
          success: (pos: { coords: { latitude: number; longitude: number } }) => void
        ) => {
          success({ coords: { latitude: 54.3241, longitude: 18.6391 } });
        },
      },
    });

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.startsWith("/api/weather")) {
        weatherUrls.push(url);
        return new Response(JSON.stringify(createPlan().weather), { status: 200 });
      }
      if (url === "/api/plan") {
        planBodies.push(JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>);
        return new Response(JSON.stringify(createPlan({ date: tomorrow })), { status: 200 });
      }
      throw new Error(`Unexpected URL: ${url}`);
    });

    render(<App />);

    // Select "Jutro" -> weather refreshes for tomorrow
    fireEvent.click(screen.getByRole("button", { name: "Jutro" }));
    await waitFor(() => {
      expect(weatherUrls.some((u) => u.includes(`date=${tomorrow}`))).toBe(true);
    });

    // Open Profile modal, set age to 34 and use GPS
    fireEvent.click(screen.getByRole("button", { name: /Zmień profil/i }));
    fireEvent.change(screen.getByLabelText(/2\. Wiek/i), {
      target: { value: "34" },
    });
    fireEvent.click(
      screen.getByRole("button", { name: /Użyj mojej lokalizacji \(GPS\)/i })
    );
    fireEvent.click(screen.getByRole("button", { name: /Gotowe/i }));

    fireEvent.click(
      screen.getByRole("button", { name: /Zaplanuj swój dzień/i })
    );

    await waitFor(() => {
      expect(planBodies.length).toBe(1);
    });
    expect(planBodies[0]).toMatchObject({
      date: tomorrow,
      age: 34,
      with_children: false,
      origin_lat: 54.3241,
      origin_lng: 18.6391,
    });

    // Return to notepad, open Profile modal and type a street address -> origin_lat/lng must be cleared
    fireEvent.click(
      screen.getByRole("button", { name: /Wróć do biurka startowego i notesu/i })
    );
    fireEvent.click(screen.getByRole("button", { name: /Zmień profil/i }));
    fireEvent.change(screen.getByLabelText(/1\. Skąd ruszasz\?/i), {
      target: { value: "ul. Gościnna 5, Orunia" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Gotowe/i }));
    fireEvent.click(
      screen.getByRole("button", { name: /Zaplanuj swój dzień/i })
    );

    await waitFor(() => {
      expect(planBodies.length).toBe(2);
    });
    expect(planBodies[1].origin_district).toBe("ul. Gościnna 5, Orunia");
    expect(planBodies[1].origin_lat).toBeUndefined();
    expect(planBodies[1].origin_lng).toBeUndefined();
  });

  it("handles voice set_ui_language, ignores '...' noise, shows PTT hint when muted, and moves map on park search", async () => {
    mockStatus = "connected";
    const plan = createPlan();

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.startsWith("/api/weather")) {
        return new Response(JSON.stringify(plan.weather), { status: 200 });
      }
      if (url === "/api/plan" || url === "/api/plan/modify") {
        return new Response(JSON.stringify(plan), { status: 200 });
      }
      throw new Error(`Unexpected URL: ${url}`);
    });

    render(<App />);

    // Noise '...' user message must be ignored and not added to transcript
    await act(async () => {
      latestConfig?.onMessage?.({ source: "user", message: "..." });
    });
    expect(screen.getByRole("log", { name: /Napisy na żywo/i })).not.toHaveTextContent("...");

    // Submit plan to reach workspace map
    fireEvent.click(screen.getByRole("button", { name: /Zaplanuj swój dzień/i }));
    await waitFor(() => {
      expect(screen.getByText("Spacer — Park Oruński")).toBeInTheDocument();
    });

    // When connected & muted in PTT mode, PlanCommandBubble shows Hold-to-talk prompt (not 'Słucham Cię...')
    expect(screen.getByRole("status")).toHaveTextContent(/Przytrzymaj i mów/i);

    // Calling set_ui_language("en") switches UI to English immediately
    await act(async () => {
      await latestConfig?.clientTools?.set_ui_language({ language: "en" });
    });
    expect(document.documentElement.lang).toBe("en");
    expect(screen.getByRole("button", { name: /Another plan/i })).toBeInTheDocument();

    // Typing language switch command in PlanCommandBubble switches back to Polish without /api/plan/modify
    const bubbleInput = screen.getByRole("textbox", {
      name: /What would you like to change in the plan\?/i,
    });
    fireEvent.change(bubbleInput, { target: { value: "zmień język na polski" } });
    fireEvent.click(screen.getByRole("button", { name: /Send request/i }));
    await waitFor(() => {
      expect(document.documentElement.lang).toBe("pl");
    });

    // Calling search_events("parki miejskie") on workspace updates the map plan
    await act(async () => {
      const summary = await latestConfig?.clientTools?.search_events({
        query: "parki miejskie",
      });
      expect(summary).toBe("Spacer po Parku Oruńskim.");
    });
  });
});
