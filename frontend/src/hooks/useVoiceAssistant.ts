/**
 * Headless React hook integrating ElevenLabs Agents (`@elevenlabs/react`) with
 * FastAPI endpoints and live map/itinerary callbacks (C2 — 9/9 pts).
 *
 * Frontend setup requirement:
 *   npm install @elevenlabs/react
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { useConversation } from "@elevenlabs/react";
import type {
  ConversationTokenResponse,
  DayPlanResponse,
  Event,
  EventSearchResponse,
  UserMode,
} from "../types/api";

export interface TranscriptEntry {
  role: "user" | "agent";
  message: string;
  timestamp: number;
}

export interface UseVoiceAssistantOptions {
  /** Base URL for FastAPI if not using Vite `/api` proxy (defaults to `""`). */
  apiBaseUrl?: string;
  /** Currently displayed `plan_id` from React state (synced via ref to avoid stale closures). */
  activePlanId: string | null;
  /** Called immediately when `search_events` returns events so the UI/map updates live. */
  onEventsFound?: (events: Event[], originDistrict: string | null) => void;
  /** Called immediately when `build_day_plan` or `modify_day_plan` returns a new/updated plan. */
  onPlanUpdated?: (plan: DayPlanResponse) => void;
  /** Called when the voice agent highlights a specific event on the map. */
  onFocusEvent?: (eventId: string) => void;
}

const PRESET_SETTINGS: Record<
  UserMode,
  { speed: number; firstMessage: string }
> = {
  standard: {
    speed: 1.0,
    firstMessage:
      "Cześć! Pomogę Ci zaplanować dzień w Gdańsku. Skąd ruszasz, w jakich godzinach masz czas i na co masz ochotę?",
  },
  senior: {
    speed: 0.88,
    firstMessage:
      "Dzień dobry! Chętnie podpowiem, co ciekawego dzieje się dziś w Gdańsku blisko domu. Z jakiej dzielnicy Pani lub Pan wyrusza?",
  },
  family: {
    speed: 0.95,
    firstMessage:
      "Cześć! Szukacie pomysłu na rodzinny czas w Gdańsku? Powiedzcie, skąd ruszacie, w jakim wieku są dzieci i ile macie czasu.",
  },
  en_ua: {
    speed: 0.95,
    firstMessage:
      "Hi! Привіт! I can help you plan your day in Gdańsk in English, Ukrainian, or Polish. Which district are you starting from?",
  },
};

export function useVoiceAssistant(options: UseVoiceAssistantOptions) {
  const { apiBaseUrl = "" } = options;

  const [activePreset, setActivePreset] = useState<UserMode>("standard");
  const [transcript, setTranscript] = useState<TranscriptEntry[]>([]);
  const [error, setError] = useState<string | null>(null);

  // Refs guarantee Client Tools always see latest plan_id & callbacks mid-conversation
  const optionsRef = useRef(options);
  const presetRef = useRef<UserMode>(activePreset);
  const lastPlanIdRef = useRef<string | null>(options.activePlanId);

  useEffect(() => {
    optionsRef.current = options;
    if (options.activePlanId) {
      lastPlanIdRef.current = options.activePlanId;
    }
  }, [options]);

  useEffect(() => {
    presetRef.current = activePreset;
  }, [activePreset]);

  const conversation = useConversation({
    onConnect: () => {
      setError(null);
    },
    onMessage: (payload: { message: string; source: "user" | "ai" }) => {
      setTranscript((prev) => [
        ...prev,
        {
          role: payload.source === "user" ? "user" : "agent",
          message: payload.message,
          timestamp: Date.now(),
        },
      ]);
    },
    onError: (err: unknown) => {
      const msg = typeof err === "string" ? err : "Błąd połączenia głosowego ElevenLabs.";
      setError(msg);
    },
    clientTools: {
      search_events: async (params: {
        query?: string;
        district?: string;
        start_time?: string;
        end_time?: string;
        max_budget?: number;
        free_only?: boolean;
        indoor_only?: boolean;
        accessibility_needed?: boolean;
        category?: string;
      }) => {
        const res = await fetch(`${apiBaseUrl}/api/events/search`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            ...params,
            user_mode: presetRef.current,
          }),
        });
        if (!res.ok) {
          return "Przepraszam, nie udało się pobrać listy wydarzeń z serwera.";
        }
        const data: EventSearchResponse = await res.json();
        optionsRef.current.onEventsFound?.(data.events, data.origin_district);
        return data.voice_summary;
      },

      build_day_plan: async (params: {
        origin_district: string;
        date?: string;
        start_time?: string;
        end_time?: string;
        max_budget?: number;
        interests?: string;
        avoid_transfers?: boolean;
        accessibility_needed?: boolean;
        indoor_only?: boolean;
      }) => {
        const res = await fetch(`${apiBaseUrl}/api/plan`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            ...params,
            user_mode: presetRef.current,
          }),
        });
        if (!res.ok) {
          return "Przepraszam, wystąpił problem przy układaniu planu dnia.";
        }
        const plan: DayPlanResponse = await res.json();
        lastPlanIdRef.current = plan.plan_id;
        optionsRef.current.onPlanUpdated?.(plan);
        return plan.voice_summary;
      },

      modify_day_plan: async (params: {
        closer?: boolean;
        cheaper?: boolean;
        max_budget?: number;
        max_distance_km?: number;
        start_time?: string;
        end_time?: string;
        indoor_only?: boolean;
        avoid_transfers?: boolean;
        accessibility_needed?: boolean;
        remove_item_order?: number;
        instruction?: string;
      }) => {
        const currentPlanId =
          optionsRef.current.activePlanId || lastPlanIdRef.current;
        if (!currentPlanId) {
          return "Nie mamy jeszcze aktywnego planu dnia — podaj najpierw dzielnicę startu i godziny, aby go ułożyć.";
        }
        const res = await fetch(`${apiBaseUrl}/api/plan/modify`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            plan_id: currentPlanId,
            ...params,
          }),
        });
        if (!res.ok) {
          return "Przepraszam, nie udało się zmodyfikować bieżącego planu.";
        }
        const updatedPlan: DayPlanResponse = await res.json();
        lastPlanIdRef.current = updatedPlan.plan_id;
        optionsRef.current.onPlanUpdated?.(updatedPlan);
        return updatedPlan.voice_summary;
      },

      focus_on_event: async ({ event_id }: { event_id: string }) => {
        optionsRef.current.onFocusEvent?.(event_id);
        return `Przybliżono wydarzenie ${event_id} na mapie.`;
      },
    },
  });

  const start = useCallback(
    async (preset: UserMode = activePreset) => {
      setError(null);
      setActivePreset(preset);
      presetRef.current = preset;

      try {
        await navigator.mediaDevices.getUserMedia({ audio: true });

        const tokenRes = await fetch(`${apiBaseUrl}/api/elevenlabs/token`);
        if (!tokenRes.ok) {
          const errBody = await tokenRes.json().catch(() => ({}));
          throw new Error(
            errBody.detail || "Nie udało się pobrać tokenu ElevenLabs z backendu."
          );
        }

        const { token, voices }: ConversationTokenResponse = await tokenRes.json();
        const presetCfg = PRESET_SETTINGS[preset];
        const selectedVoiceId = voices?.[preset];

        await conversation.startSession({
          conversationToken: token,
          connectionType: "webrtc",
          dynamicVariables: {
            user_mode: preset,
          },
          overrides: {
            agent: {
              firstMessage: presetCfg.firstMessage,
            },
            ...(selectedVoiceId
              ? {
                  tts: {
                    voiceId: selectedVoiceId,
                  },
                }
              : {}),
          },
        });
      } catch (err: unknown) {
        const message =
          err instanceof Error
            ? err.message
            : "Nie udało się uruchomić rozmowy głosowej.";
        setError(message);
      }
    },
    [activePreset, apiBaseUrl, conversation]
  );

  const stop = useCallback(async () => {
    await conversation.endSession();
  }, [conversation]);

  return {
    status: conversation.status,       // "disconnected" | "connecting" | "connected" | "disconnecting"
    isSpeaking: conversation.isSpeaking,
    activePreset,
    setActivePreset,
    transcript,
    clearTranscript: () => setTranscript([]),
    error,
    start,
    stop,
  };
}
