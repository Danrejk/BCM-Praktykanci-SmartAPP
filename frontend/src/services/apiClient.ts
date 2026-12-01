import type {
  DayPlanResponse,
  Event,
  EventSearchRequest,
  EventSearchResponse,
  PlanGenerateRequest,
  PlanModifyRequest,
  WeatherSummary,
} from "../types/api";
import {
  getMockDayPlan,
  getMockEventsSearch,
  getMockModifiedPlan,
  getMockWeather,
  isUiMockEnabled,
} from "./uiMock";

export class ApiClientError extends Error {
  readonly status: number | null;
  readonly isNetworkError: boolean;

  constructor(
    message: string,
    options: { status?: number | null; isNetworkError?: boolean } = {}
  ) {
    super(message);
    this.name = "ApiClientError";
    this.status = options.status ?? null;
    this.isNetworkError = options.isNetworkError ?? false;
  }
}

async function requestJson<T>(
  path: string,
  init?: RequestInit
): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, {
      ...init,
      headers: {
        "Content-Type": "application/json",
        ...(init?.headers ?? {}),
      },
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") {
      throw err;
    }
    throw new ApiClientError(
      "Brak odpowiedzi z serwera API (/api). Sprawdź, czy backend działa.",
      { status: null, isNetworkError: true }
    );
  }

  if (!response.ok) {
    let detailMessage = `HTTP ${response.status}`;
    try {
      const errJson = (await response.json()) as { detail?: unknown };
      if (typeof errJson?.detail === "string" && errJson.detail.trim()) {
        detailMessage = errJson.detail;
      }
    } catch {
      // Non-JSON error body (e.g. Vite proxy 502/504 when backend is down)
    }
    throw new ApiClientError(detailMessage, {
      status: response.status,
      isNetworkError: response.status >= 500 || response.status === 404,
    });
  }

  return (await response.json()) as T;
}

export async function fetchGdanskWeather(
  params?: {
    date?: string | null;
    start_time?: string;
    end_time?: string;
  },
  signal?: AbortSignal
): Promise<WeatherSummary> {
  if (isUiMockEnabled()) {
    return getMockWeather();
  }
  const search = new URLSearchParams();
  if (params?.date) {
    search.set("date", params.date);
  }
  if (params?.start_time) {
    search.set("start_time", params.start_time);
  }
  if (params?.end_time) {
    search.set("end_time", params.end_time);
  }
  const qs = search.toString();
  const url = qs ? `/api/weather?${qs}` : "/api/weather";
  return requestJson<WeatherSummary>(url, { method: "GET", signal });
}

export async function generateDayPlan(
  payload: PlanGenerateRequest,
  signal?: AbortSignal
): Promise<DayPlanResponse> {
  if (isUiMockEnabled()) {
    return getMockDayPlan(payload);
  }
  return requestJson<DayPlanResponse>("/api/plan", {
    method: "POST",
    body: JSON.stringify(payload),
    signal,
  });
}

export function fetchDayPlan(planId: string, signal?: AbortSignal): Promise<DayPlanResponse> {
  return requestJson<DayPlanResponse>(`/api/plan/${encodeURIComponent(planId)}`, { method: "GET", signal });
}

export async function modifyDayPlan(
  payload: PlanModifyRequest,
  signal?: AbortSignal
): Promise<DayPlanResponse> {
  if (isUiMockEnabled()) {
    return getMockModifiedPlan(payload);
  }
  return requestJson<DayPlanResponse>("/api/plan/modify", {
    method: "POST",
    body: JSON.stringify(payload),
    signal,
  });
}

export async function searchGdanskEvents(
  payload: EventSearchRequest,
  signal?: AbortSignal
): Promise<EventSearchResponse> {
  if (isUiMockEnabled()) {
    return getMockEventsSearch(payload);
  }
  return requestJson<EventSearchResponse>("/api/events/search", {
    method: "POST",
    body: JSON.stringify(payload),
    signal,
  });
}

export async function fetchEventById(
  eventId: string,
  signal?: AbortSignal
): Promise<Event> {
  return requestJson<Event>(`/api/events/${encodeURIComponent(eventId)}`, {
    method: "GET",
    signal,
  });
}
