import type { ReactNode } from "react";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { DayPlanResponse, ReturnLeg } from "../types/api";
import { addDaysIso, getWarsawTodayIso, nextWeekdayIso } from "../utils/dateUtils";

interface CapturedConversationConfig {
  onConnect?: () => void;
  onMessage?: (payload: { message: string; source: "user" | "ai" }) => void;
  onError?: (err: unknown) => void;
  clientTools?: {
    submit_notepad: () => Promise<string>;
    search_events: (params: Record<string, unknown>) => Promise<string>;
    build_day_plan: (params: Record<string, unknown>) => Promise<string>;
    modify_day_plan: (params: Record<string, unknown>) => Promise<string>;
    focus_on_event: (params: { event_id: string }) => Promise<string>;
  };
}

let latestConversationConfig: CapturedConversationConfig | null = null;
const startSessionMock = vi.fn().mockResolvedValue("conv-123");
const endSessionMock = vi.fn().mockResolvedValue(undefined);

vi.mock("@elevenlabs/react", () => ({
  ConversationProvider: ({ children }: { children: ReactNode }) => <>{children}</>,
  useConversation: (cfg: CapturedConversationConfig) => {
    latestConversationConfig = cfg;
    return {
      status: "disconnected",
      isSpeaking: false,
      startSession: startSessionMock,
      endSession: endSessionMock,
    };
  },
}));

import App from "../App";

function createSamplePlanResponse(planId = "plan-gdansk-1"): DayPlanResponse {
  return {
    plan_id: planId,
    origin_district: "Zaspa",
    origin_lat: 54.3941,
    origin_lng: 18.6042,
    date: "2026-12-01",
    start_time: "12:00",
    end_time: "20:00",
    total_cost_pln: null,
    known_cost_sum_pln: 25,
    has_unknown_prices: true,
    weather: {
      will_rain: true,
      temp_c: 14,
      max_precip_prob_pct: 75,
      rain_hours: ["15:00", "16:00"],
      description: "Przelotne opady deszczu",
    },
    items: [
      {
        order: 1,
        scheduled_start: "13:00",
        scheduled_end_est: "14:30",
        event: {
          id: "ev-outdoor-1",
          title: "Spacer architektoniczny po Stoczni",
          description: null,
          category: "kultura",
          start_time: "2026-12-01T13:00:00",
          end_time: null,
          estimated_duration_min: 90,
          price_pln: null,
          is_free: null,
          venue_name: "Brama Stoczni Gdańskiej",
          address: null,
          district: "Młyniska",
          lat: 54.361,
          lng: 18.649,
          is_indoor: false,
          accessibility: {
            step_free: true,
            elevator: null,
            accessible_toilet: false,
            induction_loop: null,
            notes: null,
          },
          source_name: "Instytut Kultury Miejskiej",
          source_url: "https://ikm.gda.pl/wydarzenia/spacer-stocznia",
          distance_km: null,
        },
        transit_from_prev: {
          mode: "transit",
          duration_min: 18,
          distance_km: 4.2,
          from_stop: "Zaspa SKM",
          to_stop: "Plac Solidarności",
          stop_type: "TRAM",
          route_url: "https://www.google.com/maps/dir/?api=1",
        },
        break_before_min: 10,
        backup_indoor_event: {
          id: "ev-indoor-backup-1",
          title: "Wystawa stała ECS pod dachem",
          description: "Zwiedzanie wystawy w budynku ECS.",
          category: "kultura",
          start_time: "2026-12-01T13:00:00",
          end_time: "2026-12-01T15:00:00",
          estimated_duration_min: 120,
          price_pln: 25,
          is_free: false,
          venue_name: "Europejskie Centrum Solidarności",
          address: "płk. Jana Kilińskiego 1",
          district: "Młyniska",
          lat: 54.3615,
          lng: 18.6498,
          is_indoor: true,
          accessibility: {
            step_free: true,
            elevator: true,
            accessible_toilet: true,
            induction_loop: true,
            notes: "Pełna dostępność architektoniczna",
          },
          source_name: "ECS Gdańsk",
          source_url: "https://ecs.gda.pl/wystawa",
          distance_km: 4.3,
        },
      },
      {
        order: 2,
        scheduled_start: "16:00",
        scheduled_end_est: "17:30",
        event: {
          id: "ev-indoor-2",
          title: "Kameralny koncert jazzowy we Wrzeszczu",
          description: "Popołudniowy koncert kwartetu jazzowego.",
          category: "muzyka",
          start_time: "2026-12-01T16:00:00",
          end_time: "2026-12-01T17:30:00",
          estimated_duration_min: 90,
          price_pln: 25,
          is_free: false,
          venue_name: "Stacja Orunia / GAK Wrzeszcz",
          address: "ul. Pniewskiego 1",
          district: "Wrzeszcz",
          lat: 54.3774,
          lng: 18.6056,
          is_indoor: true,
          accessibility: {
            step_free: true,
            elevator: true,
            accessible_toilet: true,
            induction_loop: false,
            notes: "Wejście z poziomu chodnika",
          },
          source_name: "Gdański Archipelag Kultury",
          source_url: "https://gak.gda.pl/koncert-jazzowy",
          distance_km: 3.1,
        },
        transit_from_prev: {
          mode: "walk",
          duration_min: 12,
          distance_km: 0.9,
          from_stop: null,
          to_stop: null,
          stop_type: null,
          route_url: "https://www.google.com/maps/dir/?api=1",
        },
        break_before_min: 0,
        backup_indoor_event: null,
      },
    ],
    voice_summary: "Mam dla Ciebie dwupunktowy plan dnia w Gdańsku.",
  };
}

describe("SmartApp Gdańsk na dziś — Full Desk UI Integration", () => {
  beforeEach(() => {
    window.localStorage.clear();
    latestConversationConfig = null;
    startSessionMock.mockClear();
    endSessionMock.mockClear();
    vi.restoreAllMocks();
  });

  it("shows honest offline states without any mock data when backend /api is unreachable", async () => {
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockRejectedValue(new TypeError("Failed to fetch"));

    render(<App />);

    await waitFor(() => {
      expect(
        screen.getByText(/Pogoda: brak połączenia z API/i)
      ).toBeInTheDocument();
    });

    fireEvent.click(
      screen.getByRole("button", { name: /Zaplanuj swój dzień/i })
    );

    await waitFor(() => {
      expect(
        screen.getByText(/Brak połączenia z serwerem planu dnia/i)
      ).toBeInTheDocument();
    });

    expect(fetchMock).toHaveBeenCalledWith(
      "/api/plan",
      expect.objectContaining({ method: "POST" })
    );

    // Return to notepad cleanly
    fireEvent.click(screen.getByRole("button", { name: /Wróć do notesu/i }));
    expect(
      screen.getByRole("heading", { name: /Zaplanuj swój dzień w Gdańsku/i })
    ).toBeInTheDocument();
  });

  it("supports CSB (Kashubian), PL, EN, UA switching, C3 Large Text & High Contrast, Senior 60+ auto-mode, and hours validation", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(
        JSON.stringify({
          will_rain: false,
          temp_c: 18,
          max_precip_prob_pct: 10,
          rain_hours: [],
          description: "Słonecznie",
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      )
    );

    render(<App />);

    // Switch to Kashubian (CSB)
    fireEvent.click(screen.getByRole("button", { name: "CSB" }));
    expect(document.documentElement.lang).toBe("csb");
    expect(screen.getByText("Przywitaj Gdańsk!")).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: /Zaplanëjë swój dzéń w Gduńskù/i })
    ).toBeInTheDocument();

    // Switch C3 Large Text & High Contrast
    fireEvent.click(screen.getByRole("button", { name: /Wiôldżi tekst/i }));
    expect(document.documentElement.getAttribute("data-large-text")).toBe(
      "true"
    );

    fireEvent.click(screen.getByRole("button", { name: /Wësoczi kòntrast/i }));
    expect(document.documentElement.getAttribute("data-high-contrast")).toBe(
      "true"
    );

    // Switch back to PL
    fireEvent.click(screen.getByRole("button", { name: "PL" }));
    expect(document.documentElement.lang).toBe("pl");

    // Senior 60+ and Rodzina persona buttons are removed from TopNavbar
    const navbar = screen.getByRole("banner");
    expect(
      within(navbar).queryByRole("button", { name: /Senior 60\+/i })
    ).not.toBeInTheDocument();
    expect(
      within(navbar).queryByRole("button", { name: /Rodzina/i })
    ).not.toBeInTheDocument();

    // Entering age >= 60 in Profile modal updates age without activating any Senior 60+ mode
    fireEvent.click(screen.getByRole("button", { name: /Zmień profil/i }));
    const ageInput = screen.getByLabelText(/2\. Wiek/i);
    fireEvent.change(ageInput, { target: { value: "68" } });
    expect(ageInput).toHaveValue(68);
    fireEvent.click(screen.getByRole("button", { name: /Gotowe/i }));

    // Invalid hours (end <= start) shows alert and disables submit
    const fromInput = screen.getByLabelText("Od");
    const toInput = screen.getByLabelText("Do");
    fireEvent.change(fromInput, { target: { value: "19:00" } });
    fireEvent.change(toInput, { target: { value: "15:00" } });

    expect(
      screen.getByRole("alert")
    ).toHaveTextContent(/Godzina zakończenia musi być późniejsza/i);
    expect(
      screen.getByRole("button", { name: /Zaplanuj swój dzień/i })
    ).toBeDisabled();
  });

  it("intercepts Screen 1 voice assistant tool calls to fill Notepad live and waits for manual 'Zaplanuj swój dzień' click", async () => {
    const samplePlan = createSamplePlanResponse();
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockImplementation(async (input) => {
        const url = String(input);
        if (url.startsWith("/api/weather")) {
          return new Response(
            JSON.stringify(samplePlan.weather),
            { status: 200, headers: { "Content-Type": "application/json" } }
          );
        }
        if (url === "/api/plan") {
          return new Response(JSON.stringify(samplePlan), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        }
        throw new Error(`Unexpected URL: ${url}`);
      });

    render(<App />);
    expect(latestConversationConfig?.clientTools).toBeDefined();

    // Simulate live transcript messages for Deaf/HoH accessibility
    await act(async () => {
      latestConversationConfig?.onMessage?.({
        source: "user",
        message: "Mieszkam na Zaspie, mam wolne od 14 do 19 i 50 złotych.",
      });
      latestConversationConfig?.onMessage?.({
        source: "ai",
        message: "Już wpisuję te dane do Twojego notesu na biurku.",
      });
    });

    const captionsLog = screen.getByRole("log", { name: /Napisy na żywo/i });
    expect(captionsLog).toHaveTextContent(/Mieszkam na Zaspie/i);
    expect(captionsLog).toHaveTextContent(/Już wpisuję te dane/i);

    // Agent calls build_day_plan while user is on Screen 1
    let agentToolReply = "";
    await act(async () => {
      agentToolReply =
        (await latestConversationConfig?.clientTools?.build_day_plan({
          origin_district: "Zaspa",
          start_time: "14:00",
          end_time: "19:00",
          max_budget: 50,
          interests: "muzyka, joga",
          accessibility_needed: true,
        })) ?? "";
    });

    expect(agentToolReply).toMatch(/Zaplanuj swój dzień/i);

    // Verify POST /api/plan was NOT called yet — user is still on Screen 1!
    expect(
      fetchMock.mock.calls.some(([url]) => String(url) === "/api/plan")
    ).toBe(false);

    // Verify Profile summary & Notepad fields were populated live in front of the user
    expect(screen.getByText(/Zaspa · 30 lat/i)).toBeInTheDocument();
    expect(window.localStorage.getItem("gdansk_desk_origin_district")).toBe(
      "Zaspa"
    );
    expect(screen.getByLabelText("Od")).toHaveValue("14:00");
    expect(screen.getByLabelText("Do")).toHaveValue("19:00");
    expect(screen.getByText(/do 50 zł/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Muzyka" })).toHaveAttribute(
      "aria-pressed",
      "true"
    );
    expect(
      screen.getByText(/Asystent głosowy wpisał parametry do notesu/i)
    ).toBeInTheDocument();

    // Now user manually clicks "Zaplanuj swój dzień" -> transitions to Screen 2!
    fireEvent.click(
      screen.getByRole("button", { name: /Zaplanuj swój dzień/i })
    );

    await waitFor(() => {
      expect(
        screen.getByText("Spacer architektoniczny po Stoczni")
      ).toBeInTheDocument();
    });

    const workspaceCaptions = screen.getByRole("log", { name: /Napisy na żywo/i });
    expect(workspaceCaptions).toHaveTextContent(/Ty: Mieszkam na Zaspie/i);
    expect(workspaceCaptions).toHaveTextContent(/Pomocnik: Już wpisuję te dane/i);
    expect(workspaceCaptions).not.toHaveTextContent(/Wypełniono notes/i);
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
  });

  it("submits the current notepad once when the user asks the voice assistant to click the button", async () => {
    const samplePlan = createSamplePlanResponse();
    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.startsWith("/api/weather")) return Response.json(samplePlan.weather);
      if (url === "/api/plan") return Response.json(samplePlan);
      throw new Error(`Unexpected URL: ${url}`);
    });

    render(<App />);
    await act(async () => {
      latestConversationConfig?.onMessage?.({
        source: "user",
        message: "Zaskocz czymś. Zrób mi niespodziankę.",
      });
      await latestConversationConfig?.clientTools?.build_day_plan({
        origin_district: "Przymorze Małe",
        start_time: "14:00",
        end_time: "19:00",
        max_budget: 50,
        interests: "niespodzianka",
      });
      latestConversationConfig?.onMessage?.({
        source: "user",
        message: "Nie klikaj tego przycisku.",
      });
    });
    expect(fetchMock.mock.calls.filter(([url]) => url === "/api/plan")).toHaveLength(0);

    let reply: string | undefined;
    await act(async () => {
      latestConversationConfig?.onMessage?.({
        source: "user",
        message: "Dobra, weź, weź kliknij ten przycisk za mnie.",
      });
      expect(fetchMock.mock.calls.filter(([url]) => url === "/api/plan")).toHaveLength(1);
      reply = await latestConversationConfig?.clientTools?.submit_notepad();
    });

    expect(reply).toMatch(/Otworzyłem mapę/i);
    expect(await screen.findByText("Spacer architektoniczny po Stoczni")).toBeInTheDocument();
    const requests = fetchMock.mock.calls.filter(([url]) => url === "/api/plan");
    expect(requests).toHaveLength(1);
    expect(JSON.parse(String(requests[0][1]?.body))).toMatchObject({
      origin_district: "Przymorze Małe",
      start_time: "14:00",
      end_time: "19:00",
      max_budget: 50,
      interests: "niespodzianka",
    });
  });

  it.each([true, false])("sets the budget slider to 200+ and submits no cap (spoken: %s)", async (spoken) => {
    const plan = createSamplePlanResponse();
    const requests: Record<string, unknown>[] = [];
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.startsWith("/api/weather")) return Response.json(plan.weather);
      if (url === "/api/plan") {
        requests.push(JSON.parse(String(init?.body)));
        return Response.json(plan);
      }
      throw new Error(`Unexpected URL: ${url}`);
    });

    render(<App />);
    const slider = screen.getByRole("slider");
    const interests = screen.getByPlaceholderText(/np\./i);
    fireEvent.change(slider, { target: { value: "50" } });
    fireEvent.change(interests, { target: { value: "wystawa" } });
    expect(slider).toHaveValue("50");

    await act(async () => {
      if (spoken) {
        latestConversationConfig?.onMessage?.({ source: "user", message: "Budżet bez limitu, proszę." });
        expect(slider).toHaveValue("210");
      }
      const reply = await latestConversationConfig?.clientTools?.modify_day_plan(
        spoken ? { instruction: "Budżet bez limitu", cheaper: true, max_budget: 50 } :
          { max_budget: null },
      );
      expect(reply).toContain("budżet bez limitu (200+)");
    });
    expect(slider).toHaveValue("210");
    expect(slider).toHaveAttribute("aria-valuetext", expect.stringMatching(/bez limitu/i));
    expect(interests).toHaveValue("wystawa");

    fireEvent.click(screen.getByRole("button", { name: /Zaplanuj swój dzień/i }));
    await screen.findByText(plan.items[0].event.title);
    expect(requests).toEqual([expect.objectContaining({ max_budget: null, interests: "wystawa" })]);
  });

  it("updates the distance buttons and sends the radius separately from interests", async () => {
    const plan = createSamplePlanResponse();
    const requests: Record<string, unknown>[] = [];
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.startsWith("/api/weather")) return Response.json(plan.weather);
      if (url === "/api/plan") {
        requests.push(JSON.parse(String(init?.body)));
        return Response.json(plan);
      }
      throw new Error(`Unexpected URL: ${url}`);
    });
    const speak = (message: string) => latestConversationConfig?.onMessage?.({ source: "user", message });
    const interests = () => screen.getByPlaceholderText(/np\./i);

    render(<App />);
    await act(async () => {
      speak("Chcę coś bardzo blisko mnie.");
      await latestConversationConfig?.clientTools?.search_events({
        query: "bardzo blisko miejsca startu, mała odległość, cokolwiek",
        distance_preference: "any",
      });
    });
    expect(screen.getByRole("button", { name: "Bliżej" })).toHaveAttribute("aria-pressed", "true");
    expect(interests()).toHaveValue("");

    await act(async () => {
      speak("Chcę wystawę daleko ode mnie.");
      await latestConversationConfig?.clientTools?.build_day_plan({ interests: "wystawa, daleko ode mnie" });
    });
    expect(screen.getByRole("button", { name: "Dalej" })).toHaveAttribute("aria-pressed", "true");
    expect(interests()).toHaveValue("wystawa");

    await act(async () => {
      speak("Nie musi być blisko mnie.");
      await latestConversationConfig?.clientTools?.modify_day_plan({ closer: true, instruction: "Blisko mnie" });
    });
    expect(screen.getByRole("button", { name: "Dowolnie" })).toHaveAttribute("aria-pressed", "true");
    expect(interests()).toHaveValue("wystawa");

    await act(async () => {
      speak("W promieniu 1,5 kilometra.");
      await latestConversationConfig?.clientTools?.submit_notepad();
    });
    expect(requests).toEqual([expect.objectContaining({
      interests: "wystawa", distance_preference: "closer", max_distance_km: 1.5,
    })]);
  });

  it("uses the spoken day for the date field, quick choice, and submitted plan", async () => {
    const plan = createSamplePlanResponse();
    const requests: Record<string, unknown>[] = [];
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.startsWith("/api/weather")) return Response.json(plan.weather);
      if (url === "/api/plan") {
        requests.push(JSON.parse(String(init?.body)));
        return Response.json(plan);
      }
      throw new Error(`Unexpected URL: ${url}`);
    });
    const today = getWarsawTodayIso();
    const saturday = nextWeekdayIso(today, 6);
    render(<App />);

    await act(async () => {
      latestConversationConfig?.onMessage?.({ source: "user", message: "Zmień mi datę na sobotę." });
      expect(await latestConversationConfig?.clientTools?.modify_day_plan({
        date: today, instruction: "Zmień datę na dziś", max_budget: 40, start_time: "19:00",
      })).toBe(`Ustawiłem w notesie datę ${saturday}.`);
    });
    expect(screen.getByRole("button", { name: "Sobota" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("textbox", { name: "Dzień planu" })).toHaveValue(saturday.split("-").reverse().join("."));
    fireEvent.click(screen.getByRole("button", { name: /Zaplanuj swój dzień/i }));
    await screen.findByText(plan.items[0].event.title);
    expect(requests).toEqual([expect.objectContaining({ date: saturday, start_time: "12:00", max_budget: 100 })]);
  });

  it.each([false, true])("moves an active plan once to the spoken date (empty: %s)", async (empty) => {
    const today = getWarsawTodayIso();
    const tomorrow = addDaysIso(today, 1);
    const plan = { ...createSamplePlanResponse(), date: today };
    const updated = {
      ...plan, date: tomorrow, modification_applied: true,
      voice_summary: empty ? "Ustawiłem jutro. Brak propozycji." : "Przeniosłem plan na jutro.",
      items: empty ? [] : [{ ...plan.items[0], event: { ...plan.items[0].event, title: "Jutrzejsza propozycja" } }],
    };
    const requests: Record<string, unknown>[] = [];
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.startsWith("/api/weather")) return Response.json(plan.weather);
      if (url === "/api/plan") return Response.json(plan);
      if (url === "/api/plan/modify") {
        requests.push(JSON.parse(String(init?.body)));
        return Response.json(updated);
      }
      throw new Error(`Unexpected URL: ${url}`);
    });
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: /Zaplanuj swój dzień/i }));
    await screen.findByText(plan.items[0].event.title);
    const message = "Przenieś plan na jutro.";
    await act(async () => {
      latestConversationConfig?.onMessage?.({ source: "user", message });
      const tools = latestConversationConfig!.clientTools!;
      expect(await tools.search_events({ date: today })).toBe(updated.voice_summary);
      expect(await tools.modify_day_plan({ date: today, different_plan: true })).toBe(updated.voice_summary);
    });
    expect(requests).toEqual([{ plan_id: plan.plan_id, date: tomorrow, user_utterance: message }]);
    expect(screen.queryByText(plan.items[0].event.title)).not.toBeInTheDocument();
    if (empty) {
      expect(screen.getByRole("alert")).toHaveTextContent(updated.voice_summary);
    } else {
      expect(await screen.findByText("Jutrzejsza propozycja")).toBeInTheDocument();
    }
    fireEvent.click(screen.getByRole("button", { name: /Wróć do biurka startowego i notesu/i }));
    expect(screen.getByRole("button", { name: "Jutro" })).toHaveAttribute("aria-pressed", "true");
  });

  it.each([false, true])("submits a clean notepad after a spoken reset (same turn: %s)", async (sameTurn) => {
    const plan = createSamplePlanResponse();
    const requests: Record<string, unknown>[] = [];
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.startsWith("/api/weather")) return Response.json(plan.weather);
      if (url === "/api/plan") {
        requests.push(JSON.parse(String(init?.body)));
        return Response.json(requests.length === 1 ? { ...plan, items: [] } : plan);
      }
      throw new Error(`Unexpected URL: ${url}`);
    });

    render(<App />);
    const previous = {
      origin_district: "Kołobrzeska", date: "2027-01-09", start_time: "18:00", end_time: "20:00",
      max_budget: 50, interests: "sport, mecz", indoor_only: true,
    };
    await act(async () => {
      latestConversationConfig?.onMessage?.({
        source: "user", message: "9 stycznia 2027 wieczorem mam ochotę na mecz.",
      });
      await latestConversationConfig?.clientTools?.build_day_plan(previous);
    });
    expect(screen.getByLabelText("Od")).toHaveValue("18:00");
    fireEvent.click(screen.getByRole("button", { name: /Zaplanuj swój dzień/i }));
    await waitFor(() => expect(requests).toHaveLength(1));
    expect(requests[0]).toMatchObject({ date: previous.date, interests: expect.stringContaining("mecz") });

    const launchCommand = "Uruchom plan i weź mi pokaż, ee, wszystkie dostępne eventy.";
    await act(async () => {
      const reset = "Dobra, wyczyść, wyczyść-- z-zresetuj moje wybory";
      latestConversationConfig?.onMessage?.({
        source: "user",
        message: sameTurn ? `${reset} i uruchom plan.` :
          `${reset} i po prostu pokaż mi wszystkie dostępne rzeczy.`,
      });
      const reply = await latestConversationConfig?.clientTools?.search_events({
        query: "mecz", category: "sport", date: previous.date, start_time: previous.start_time,
      });
      expect(reply).toMatch(sameTurn ? /Otworzyłem mapę/i : /Wyczyściłem filtry/i);
    });
    if (!sameTurn) {
      expect(requests).toHaveLength(1);
      expect(screen.getByLabelText("Od")).toHaveValue("00:00");
      expect(screen.getByLabelText("Do")).toHaveValue("23:59");
      await act(async () => {
        latestConversationConfig?.onMessage?.({ source: "user", message: launchCommand });
        const reply = await latestConversationConfig?.clientTools?.build_day_plan(previous);
        expect(reply).toMatch(/Otworzyłem mapę/i);
      });
    }

    expect(await screen.findByText(plan.items[0].event.title)).toBeInTheDocument();
    expect(requests).toHaveLength(2);
    expect(requests[1]).toMatchObject({
      origin_district: previous.origin_district, date: getWarsawTodayIso(),
      start_time: "00:00", end_time: "23:59", interests: null, max_budget: null,
      distance_preference: "any", indoor_only: false,
    });
  });

  it("keeps the notepad open when the voice tool tries to submit invalid hours", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch")
      .mockResolvedValue(Response.json(createSamplePlanResponse().weather));
    render(<App />);
    fireEvent.change(screen.getByLabelText("Od"), { target: { value: "19:00" } });
    fireEvent.change(screen.getByLabelText("Do"), { target: { value: "15:00" } });

    let reply: string | undefined;
    await act(async () => {
      reply = await latestConversationConfig?.clientTools?.submit_notepad();
    });
    expect(reply).toMatch(/Godzina zakończenia musi być późniejsza/i);
    expect(screen.getByRole("button", { name: /Zaplanuj swój dzień/i })).toBeDisabled();
    expect(fetchMock.mock.calls.some(([url]) => url === "/api/plan")).toBe(false);
  });

  it("shows the return from the last stop and switches its time in Plan B", async () => {
    const plan = createSamplePlanResponse();
    plan.weather = { ...plan.weather, will_rain: false };
    const last = plan.items[0];
    const origin: [number, number] = [plan.origin_lat, plan.origin_lng];
    const primaryPath: [number, number][] = [[last.event.lat, last.event.lng], origin];
    const backup = last.backup_indoor_event!;
    const backupPath: [number, number][] = [[backup.lat, backup.lng], origin];
    const primaryReturn: ReturnLeg = {
      mode: "walk",
      duration_min: 25,
      distance_km: 1.5,
      from_stop: null,
      to_stop: null,
      stop_type: null,
      departure_time: "14:30",
      arrival_time: "14:55",
      route_url: "https://example.test/primary",
      segments: [{ mode: "walk", duration_min: 25, distance_km: 1.5, coordinates: primaryPath }],
    };
    const rainReturn: ReturnLeg = {
      ...primaryReturn,
      departure_time: "14:43",
      arrival_time: "15:08",
      route_url: "https://example.test/backup",
      segments: [{ mode: "walk", duration_min: 25, distance_km: 1.5, coordinates: backupPath }],
    };
    plan.return_leg = primaryReturn;
    plan.items = [last];
    plan.rain_plan = {
      ...plan,
      plan_id: `${plan.plan_id}:rain`,
      items: [{ ...last, event: backup, backup_indoor_event: null }],
      return_leg: rainReturn,
      rain_plan: null,
    };
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.startsWith("/api/weather")) return Response.json(plan.weather);
      if (url === "/api/plan") return Response.json(plan);
      throw new Error(`Unexpected URL: ${url}`);
    });

    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: /Zaplanuj swój dzień/i }));
    expect(await screen.findByText(/Powrót około 14:55/)).toBeInTheDocument();
    expect(screen.getByText("Powrót do punktu startu", { selector: "strong" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("tab", { name: /Plan B \(Deszcz\)/i }));
    expect(screen.getByText(/Powrót około 15:08/)).toBeInTheDocument();
    expect(screen.queryByText(/Powrót około 14:55/)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("tab", { name: "Plan A" }));
    expect(screen.getByText(/Powrót około 14:55/)).toBeInTheDocument();
  });

  it("sends an explicit voice request to add a place and forwards the next budget instruction", async () => {
    const plan = createSamplePlanResponse();
    const emitted: Record<string, unknown>[] = [];
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.startsWith("/api/weather")) return Response.json(plan.weather);
      if (url === "/api/plan") return Response.json(plan);
      if (url === "/api/plan/modify") {
        emitted.push(JSON.parse(String(init?.body)));
        return Response.json({
          ...plan, modification_applied: false, voice_summary: "Katalog nie potwierdza bezpłatnej wizyty.",
        });
      }
      throw new Error(`Unexpected URL: ${url}`);
    });

    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: /Zaplanuj swój dzień/i }));
    await screen.findByText("Spacer architektoniczny po Stoczni");
    const addition = "Czy możesz dorzucić kawiarnię po tym parku?";
    await act(async () => {
      latestConversationConfig?.onMessage?.({ source: "user", message: addition });
      await latestConversationConfig?.clientTools?.search_events({ query: "kawiarnia" });
    });
    expect(emitted[0]).toMatchObject({ preview: false, instruction: addition, user_utterance: addition });
    expect(screen.getByRole("alert")).toHaveTextContent("Katalog nie potwierdza bezpłatnej wizyty.");

    await act(async () => {
      latestConversationConfig?.onMessage?.({ source: "user", message: "Olej budżet." });
      await latestConversationConfig?.clientTools?.modify_day_plan({ instruction: "Poszukaj ponownie" });
    });
    expect(emitted[1]).toMatchObject({ instruction: "Poszukaj ponownie", user_utterance: "Olej budżet." });
  });

  it("uses the requested exhibition even when the voice agent supplies a park", async () => {
    const plan = createSamplePlanResponse();
    const requests: Record<string, unknown>[] = [];
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.startsWith("/api/weather")) return Response.json(plan.weather);
      if (url === "/api/plan") return Response.json(plan);
      if (url === "/api/plan/modify") {
        requests.push(JSON.parse(String(init?.body)));
        return Response.json({ ...plan, voice_summary: "Do planu pasuje wystawa malarstwa." });
      }
      throw new Error(`Unexpected URL: ${url}`);
    });

    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: /Zaplanuj swój dzień/i }));
    await screen.findByText(plan.items[0].event.title);

    await act(async () => {
      latestConversationConfig?.onMessage?.({
        source: "user", message: "Mam ochotę na coś po spacerze. Zaproponuj mi coś.",
      });
      await latestConversationConfig?.clientTools?.search_events({ query: "wystawa" });
    });
    expect(requests[0]).toMatchObject({ preview: true, instruction: "wystawa po spacerze" });

    const acceptance = "Odpalę guzik. Może być wystawa.";
    await act(async () => {
      latestConversationConfig?.onMessage?.({ source: "user", message: acceptance });
      await latestConversationConfig?.clientTools?.search_events({ query: "park" });
    });
    expect(requests[1]).toMatchObject({ preview: false, instruction: acceptance, user_utterance: acceptance });

    const replacement = "Z-zam-zamień ten drugi spacer na wystawę.";
    await act(async () => {
      latestConversationConfig?.onMessage?.({ source: "user", message: replacement });
      await latestConversationConfig?.clientTools?.modify_day_plan({ instruction: "Wymień drugi spacer" });
    });
    expect(requests[2]).toMatchObject({ instruction: replacement, user_utterance: replacement });
  });

  it("confirms a voice removal from the saved plan and applies a retried tool call only once", async () => {
    const plan = createSamplePlanResponse();
    const [first, second] = plan.items;
    const removed = { ...plan, items: [first], modification_applied: true, voice_summary: "Usunąłem punkt 2." };
    const empty = { ...removed, items: [], return_leg: null, voice_summary: "Usunąłem ostatni punkt." };
    const requests: Record<string, unknown>[] = [];
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.startsWith("/api/weather")) return Response.json(plan.weather);
      if (url === "/api/plan") return Response.json(plan);
      if (url === "/api/plan/modify") {
        requests.push(JSON.parse(String(init?.body)));
        return Response.json(requests.length === 1 ? removed : empty);
      }
      throw new Error(`Unexpected URL: ${url}`);
    });

    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: /Zaplanuj swój dzień/i }));
    await screen.findByText(second.event.title);
    const command = "Usuń drugi punkt";
    await act(async () => {
      latestConversationConfig?.onMessage?.({ source: "user", message: command });
      const modify = latestConversationConfig!.clientTools!.modify_day_plan;
      const results = await Promise.all([
        modify({ instruction: "Wymień punkt", remove_item_order: 2, different_plan: true }),
        modify({ instruction: "Usuń punkt 2", remove_item_order: 2 }),
      ]);
      expect(results).toEqual([removed.voice_summary, removed.voice_summary]);
    });
    expect(requests).toEqual([{
      plan_id: plan.plan_id, target_variant: "A", instruction: command, user_utterance: command,
      remove_item_order: 2,
    }]);
    expect(screen.getByText(first.event.title)).toBeInTheDocument();
    expect(screen.queryByText(second.event.title)).not.toBeInTheDocument();

    await act(async () => {
      latestConversationConfig?.onMessage?.({ source: "user", message: "Usuń ostatni punkt" });
      expect(await latestConversationConfig?.clientTools?.modify_day_plan({})).toBe(empty.voice_summary);
    });
    expect(requests).toHaveLength(2);
    expect(screen.queryByText(first.event.title)).not.toBeInTheDocument();
  });

  it("keeps the added cafe on screen after switching the whole itinerary to walking", async () => {
    const sample = createSamplePlanResponse();
    const park = sample.items[0];
    const cafe = {
      ...sample.items[1],
      event: { ...sample.items[1].event, title: "Wizyta — Antidotum" },
      place_kind: "cafe" as const,
    };
    const plan = { ...sample, items: [park] };
    const emitted: Record<string, unknown>[] = [];
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.startsWith("/api/weather")) return Response.json(plan.weather);
      if (url === "/api/plan") return Response.json(plan);
      if (url === "/api/plan/modify") {
        const request = JSON.parse(String(init?.body));
        emitted.push(request);
        return Response.json({
          ...plan, items: [park, cafe], transport_mode: request.transport_mode ?? "transit",
        });
      }
      throw new Error(`Unexpected URL: ${url}`);
    });

    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: /Zaplanuj swój dzień/i }));
    await screen.findByText(park.event.title);
    await act(async () => {
      latestConversationConfig?.onMessage?.({ source: "user", message: "Dodaj mi kawę do parku." });
      await latestConversationConfig?.clientTools?.modify_day_plan({ instruction: "Dodaj kawiarnię" });
    });
    expect(await screen.findByText(cafe.event.title)).toBeInTheDocument();

    const walking = "Wszystko chcę przejść pieszo. Nie wrzucaj mi autobusu.";
    await act(async () => {
      latestConversationConfig?.onMessage?.({ source: "user", message: walking });
      await latestConversationConfig?.clientTools?.modify_day_plan({ transport_mode: "walk" });
    });
    expect(emitted[0]).toMatchObject({ user_utterance: "Dodaj mi kawę do parku." });
    expect(emitted[1]).toMatchObject({ transport_mode: "walk", user_utterance: walking });
    expect(screen.getByRole("button", { name: "Pieszo" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText(park.event.title)).toBeInTheDocument();
    expect(screen.getByText(cafe.event.title)).toBeInTheDocument();
  });

  it("shows toast when clicking unavailable Plan B and auto-opens Plan B on rainy weather", async () => {
    const unavailablePlan = createSamplePlanResponse();
    unavailablePlan.rain_plan = null;
    unavailablePlan.rain_plan_unavailable_reason = "no_indoor_alternatives";

    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.startsWith("/api/weather")) return Response.json(unavailablePlan.weather);
      if (url === "/api/plan") return Response.json(unavailablePlan);
      throw new Error(`Unexpected URL: ${url}`);
    });

    const { unmount } = render(<App />);
    fireEvent.click(screen.getByRole("button", { name: /Zaplanuj swój dzień/i }));
    expect(await screen.findByText("Spacer architektoniczny po Stoczni")).toBeInTheDocument();

    const planBTab = screen.getByRole("tab", { name: /Plan B \(Deszcz\)/i });
    expect(planBTab).toHaveAttribute("aria-disabled", "true");
    fireEvent.click(planBTab);
    expect(screen.getByRole("alert")).toHaveTextContent(
      /Nie znaleziono alternatywnych wydarzeń pod dachem/i
    );
    expect(screen.getByText("Spacer architektoniczny po Stoczni")).toBeInTheDocument();
    unmount();

    // Now test rainy weather with ready-made Plan B: auto-opens Plan B and allows lossless switch back to Plan A
    const rainyPlan = createSamplePlanResponse("plan-rain");
    const indoorEvent = rainyPlan.items[0].backup_indoor_event!;
    rainyPlan.rain_plan = {
      ...rainyPlan,
      plan_id: "plan-rain:rain",
      items: [{ ...rainyPlan.items[0], event: indoorEvent, backup_indoor_event: null }],
      rain_plan: null,
    };
    fetchMock.mockImplementation(async (input) => {
      const url = String(input);
      if (url.startsWith("/api/weather")) return Response.json(rainyPlan.weather);
      if (url === "/api/plan") return Response.json(rainyPlan);
      throw new Error(`Unexpected URL: ${url}`);
    });

    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: /Zaplanuj swój dzień/i }));
    expect(await screen.findByText(indoorEvent.title)).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /Plan B \(Deszcz\)/i })).toHaveAttribute("aria-selected", "true");

    fireEvent.click(screen.getByRole("tab", { name: "Plan A" }));
    expect(screen.getByText("Spacer architektoniczny po Stoczni")).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Plan A" })).toHaveAttribute("aria-selected", "true");

    // Voice tool asking for indoor_only switches to Plan B without calling /api/plan/modify
    await act(async () => {
      await latestConversationConfig?.clientTools?.modify_day_plan({ indoor_only: true });
    });
    expect(screen.getByText(indoorEvent.title)).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /Plan B \(Deszcz\)/i })).toHaveAttribute("aria-selected", "true");
  });

  it("renders Screen 2 postcards with strict 'brak danych', C3 detail sheet, Plan B rain swap, item swap, drawer quick commands, and voice focus_on_event", async () => {
    const initialPlan = createSamplePlanResponse("plan-1");
    const modifiedPlan: DayPlanResponse = {
      ...initialPlan,
      plan_id: "plan-2",
    };

    const planModifyBodies: Array<Record<string, unknown>> = [];

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.startsWith("/api/weather")) {
        return new Response(JSON.stringify(initialPlan.weather), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      if (url === "/api/plan") {
        return new Response(JSON.stringify(initialPlan), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      if (url === "/api/plan/modify") {
        const parsed = JSON.parse(String(init?.body ?? "{}")) as Record<
          string,
          unknown
        >;
        planModifyBodies.push(parsed);
        return new Response(JSON.stringify(modifiedPlan), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      throw new Error(`Unhandled fetch URL: ${url}`);
    });

    render(<App />);

    fireEvent.click(
      screen.getByRole("button", { name: /Zaplanuj swój dzień/i })
    );

    await waitFor(() => {
      expect(
        screen.getByText("Spacer architektoniczny po Stoczni")
      ).toBeInTheDocument();
    });

    // Verify unknown total cost summary explicitly reports known sum + "brak danych"
    expect(
      screen.getByText(/Znane ceny: 25 zł \(część atrakcji: brak danych\)/i)
    ).toBeInTheDocument();

    // Verify null distance_km & price_pln show "brak danych" on Awers card 1
    expect(screen.getAllByText("brak danych").length).toBeGreaterThanOrEqual(2);

    // Click Postcard 1 to open enlarged EventDetailSheet (Rewers) over the map
    fireEvent.click(
      screen.getByRole("button", {
        name: /Otwórz kartę szczegółów wydarzenia na mapie: Spacer architektoniczny po Stoczni/i,
      })
    );

    const dialog = screen.getByRole("dialog", {
      name: "Spacer architektoniczny po Stoczni",
    });
    expect(dialog).toBeInTheDocument();
    expect(
      within(dialog).getByText(/\(Koniec wg źródła: brak danych\)/i)
    ).toBeInTheDocument();
    expect(within(dialog).getByText("Dostępność architektoniczna (C3)")).toBeInTheDocument();
    // Description, address, elevator, induction_loop, notes are null -> must render "brak danych"
    const brakDanychMatches = within(dialog).getAllByText("brak danych");
    expect(brakDanychMatches.length).toBeGreaterThanOrEqual(5);

    // Switch language to CSB on Screen 2 -> null fields become Kashubian "felënk pòdôwków"!
    fireEvent.click(screen.getByRole("button", { name: "CSB" }));
    expect(
      within(dialog).getAllByText("felënk pòdôwków").length
    ).toBeGreaterThanOrEqual(5);

    // Switch back to PL and close detail sheet
    fireEvent.click(screen.getByRole("button", { name: "PL" }));
    fireEvent.click(
      within(dialog).getByRole("button", { name: /Zamknij kartę/i })
    );
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    // Switch to Plan B (Deszcz) tab -> outdoor stop 1 automatically switches to indoor ECS backup!
    fireEvent.click(screen.getByRole("tab", { name: /Plan B \(Deszcz\)/i }));
    expect(
      screen.getByText("Wystawa stała ECS pod dachem")
    ).toBeInTheDocument();

    // Switch back to Plan A
    fireEvent.click(screen.getByRole("tab", { name: "Plan A" }));

    // Voice agent triggers focus_on_event("ev-indoor-2") -> opens Detail Sheet for event 2!
    await act(async () => {
      await latestConversationConfig?.clientTools?.focus_on_event({
        event_id: "ev-indoor-2",
      });
    });

    expect(
      screen.getByRole("dialog", {
        name: "Kameralny koncert jazzowy we Wrzeszczu",
      })
    ).toBeInTheDocument();

    // Click "Wymień punkt" on first postcard -> sends remove_item_order: 1 & exclude_event_ids
    const swapButtons = screen.getAllByRole("button", {
      name: /Wymień punkt/i,
    });
    fireEvent.click(swapButtons[0]);

    await waitFor(() => {
      expect(planModifyBodies.length).toBe(1);
    });
    expect(planModifyBodies[0]).toMatchObject({
      plan_id: "plan-1",
      remove_item_order: 1,
      exclude_event_ids: ["ev-outdoor-1"],
    });

    // Click "Inny plan" -> sends different_plan: true
    fireEvent.click(screen.getByRole("button", { name: /Inny plan/i }));
    await waitFor(() => {
      expect(planModifyBodies.length).toBe(2);
    });
    expect(planModifyBodies[1]).toMatchObject({
      plan_id: "plan-2",
      different_plan: true,
    });

    // Click "Edytuj szczegóły" notepad button -> navigates back to StartDeskView
    fireEvent.click(screen.getByRole("button", { name: /Edytuj szczegóły/i }));
    expect(
      screen.getByRole("heading", { name: /Zaplanuj swój dzień w Gdańsku/i })
    ).toBeInTheDocument();

    // Select "Dalej" distance preference and re-submit -> sends distance_preference: "farther"
    fireEvent.click(screen.getByRole("button", { name: "Dalej" }));
    fireEvent.click(
      screen.getByRole("button", { name: /Zaplanuj swój dzień/i })
    );
    await waitFor(() => {
      expect(
        screen.getByText("Spacer architektoniczny po Stoczni")
      ).toBeInTheDocument();
    });
  });
});
