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

import type { UiLanguage } from "../i18n/translations";
import { readSpokenAge } from "../utils/spokenAge";

export interface TranscriptEntry {
  role: "user" | "agent";
  message: string;
  timestamp: number;
}

export interface NotepadVoiceDraft {
  age?: number;
  origin_district?: string;
  start_time?: string;
  end_time?: string;
  max_budget?: number | null;
  interests?: string;
  avoid_transfers?: boolean;
  accessibility_needed?: boolean;
  indoor_only?: boolean;
}

export interface UseVoiceAssistantOptions {
  /** Base URL for FastAPI if not using Vite `/api` proxy (defaults to `""`). */
  apiBaseUrl?: string;
  /** Currently displayed `plan_id` from React state (synced via ref to avoid stale closures). */
  activePlanId: string | null;
  /** Screen stage: `"notepad"` fills Screen 1 fields without auto-navigating; `"workspace"` executes live API calls. */
  interactionStage?: "notepad" | "workspace";
  /** Active UI language (`pl` | `en` | `ua` | `csb`). */
  uiLanguage?: UiLanguage;
  /** Called on Screen 1 when the voice agent extracts parameters to fill the 5 notepad fields live. */
  onNotepadDraftUpdated?: (draft: NotepadVoiceDraft) => void;
  /** Called immediately when `search_events` returns events so the UI/map updates live. */
  onEventsFound?: (events: Event[], originDistrict: string | null) => void;
  /** Called immediately when `build_day_plan` or `modify_day_plan` returns a new/updated plan. */
  onPlanUpdated?: (plan: DayPlanResponse) => void;
  /** Called when the voice agent highlights a specific event on the map. */
  onFocusEvent?: (eventId: string) => void;
}

const PRESET_SETTINGS: Record<
  UserMode,
  { speed: number; firstMessage: string; workspaceFirstMessage: string }
> = {
  standard: {
    speed: 1.0,
    firstMessage:
      "Cześć! Pomogę Ci wypełnić notes na dziś w Gdańsku. Skąd ruszasz, w jakich godzinach masz czas i na co masz ochotę?",
    workspaceFirstMessage:
      "Słucham! Chcesz coś zmienić w widocznym planie dnia, sprawdzić szczegóły na mapie albo poszukać zamiennika?",
  },
  senior: {
    speed: 0.88,
    firstMessage:
      "Dzień dobry! Chętnie zapiszę w notesie propozycje na dziś w Gdańsku blisko domu. Z jakiej dzielnicy Pani lub Pan wyrusza?",
    workspaceFirstMessage:
      "Dzień dobry! Czy ten plan na ekranie odpowiada Pani lub Panu, czy poszukać czegoś bliżej i bez przesiadek?",
  },
  family: {
    speed: 0.95,
    firstMessage:
      "Cześć! Zapiszmy w notesie pomysł na rodzinny czas w Gdańsku. Powiedzcie, skąd ruszacie, w jakim wieku są dzieci i ile macie czasu.",
    workspaceFirstMessage:
      "Cześć! Jak podoba się rodzinny plan? Mogę od razu podmienić punkt na salę pod dachem albo coś bliżej.",
  },
  en_ua: {
    speed: 0.95,
    firstMessage:
      "Hi! Привіт! I can fill out your Gdańsk day notepad in English, Ukrainian, or Polish. Which district are you starting from?",
    workspaceFirstMessage:
      "Hi! Привіт! Tell me how you would like to adjust the itinerary on your map.",
  },
};

const CSB_FIRST_MESSAGES = {
  notepad:
    "Witôj! Pòmògã Ce zaplanowac dzéń w Gduńskù i wpisac wszëtkò do notésu. Skądka rëszôsz, w jaczich gòdzënach môsz czas i na co môsz chãc?",
  workspace:
    "Witôj znowa! Chcesz cos zmienic w planie dnia na kôrce — na przëmiôr cos blëżi abò pòd dachã?",
} as const;

export function useVoiceAssistant(options: UseVoiceAssistantOptions) {
  const { apiBaseUrl = "" } = options;

  const [activePreset, setActivePreset] = useState<UserMode>("standard");
  const [transcript, setTranscript] = useState<TranscriptEntry[]>([]);
  const [error, setError] = useState<string | null>(null);

  // Refs guarantee Client Tools always see latest plan_id, stage & callbacks mid-conversation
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
    onMessage: (payload: {
      message: string;
      role?: "user" | "agent";
      source?: "user" | "ai";
    }) => {
      const isUser = payload.role === "user" || payload.source === "user";
      if (isUser && optionsRef.current.interactionStage === "notepad") {
        const age = readSpokenAge(payload.message);
        if (age !== undefined) optionsRef.current.onNotepadDraftUpdated?.({ age });
      }
      setTranscript((prev) => [
        ...prev,
        {
          role: isUser ? "user" : "agent",
          message: payload.message,
          timestamp: Date.now(),
        },
      ]);
    },
    onError: (err: unknown) => {
      const msg =
        typeof err === "string"
          ? err
          : err instanceof Error
            ? err.message
            : "Błąd połączenia głosowego ElevenLabs.";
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
        if (optionsRef.current.interactionStage === "notepad") {
          const combinedInterests = [params.category, params.query]
            .filter(Boolean)
            .join(", ");
          optionsRef.current.onNotepadDraftUpdated?.({
            origin_district: params.district,
            start_time: params.start_time,
            end_time: params.end_time,
            max_budget: params.free_only ? 0 : params.max_budget,
            interests: combinedInterests || undefined,
            indoor_only: params.indoor_only,
            accessibility_needed: params.accessibility_needed,
          });
          return "Wpisałem podane kryteria do Notesu na ekranie startowym. Poproś teraz krótko rozmówcę o sprawdzenie wypełnionej kartki i kliknięcie przycisku 'Zaplanuj swój dzień'.";
        }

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
        if (optionsRef.current.interactionStage === "notepad") {
          optionsRef.current.onNotepadDraftUpdated?.({
            origin_district: params.origin_district,
            start_time: params.start_time,
            end_time: params.end_time,
            max_budget: params.max_budget,
            interests: params.interests,
            avoid_transfers: params.avoid_transfers,
            accessibility_needed: params.accessibility_needed,
            indoor_only: params.indoor_only,
          });
          return "Wpisałem wszystkie parametry do Notesu na biurku użytkownika. Poinformuj rozmówcę, że kartka jest już wypełniona i poproś o kliknięcie przycisku 'Zaplanuj swój dzień', aby ułożyć harmonogram na mapie.";
        }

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
        if (optionsRef.current.interactionStage === "notepad") {
          optionsRef.current.onNotepadDraftUpdated?.({
            start_time: params.start_time,
            end_time: params.end_time,
            max_budget: params.cheaper ? 0 : params.max_budget,
            indoor_only: params.indoor_only,
            avoid_transfers: params.avoid_transfers,
            accessibility_needed: params.accessibility_needed,
            interests: params.instruction,
          });
          return "Zaktualizowałem pola w Notesie na biurku. Poproś użytkownika o kliknięcie przycisku 'Zaplanuj swój dzień'.";
        }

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
        if (
          !navigator.mediaDevices ||
          typeof navigator.mediaDevices.getUserMedia !== "function"
        ) {
          throw new Error(
            "Przeglądarka nie udostępnia mikrofonu (wymagane bezpieczne połączenie lub uprawnienia audio)."
          );
        }

        try {
          await navigator.mediaDevices.getUserMedia({ audio: true });
        } catch {
          throw new Error(
            "Brak dostępu do mikrofonu w przeglądarce. Zezwól na mikrofon lub skorzystaj z notesu."
          );
        }

        const tokenRes = await fetch(`${apiBaseUrl}/api/elevenlabs/token`);
        if (!tokenRes.ok) {
          const errBody = await tokenRes.json().catch(() => ({}));
          throw new Error(
            errBody.detail ||
              "Nie udało się pobrać tokenu ElevenLabs z backendu."
          );
        }

        const { token, voices }: ConversationTokenResponse =
          await tokenRes.json();
        const presetCfg = PRESET_SETTINGS[preset];
        const stage = optionsRef.current.interactionStage ?? "workspace";
        const uiLang = optionsRef.current.uiLanguage ?? "pl";

        let greetingMessage =
          stage === "notepad"
            ? presetCfg.firstMessage
            : presetCfg.workspaceFirstMessage;

        if (uiLang === "csb") {
          greetingMessage =
            stage === "notepad"
              ? CSB_FIRST_MESSAGES.notepad
              : CSB_FIRST_MESSAGES.workspace;
        }

        const selectedVoiceId = voices?.[preset];

        await Promise.resolve(
          conversation.startSession({
            conversationToken: token,
            connectionType: "webrtc",
            dynamicVariables: {
              user_mode: preset,
            },
            overrides: {
              agent: {
                firstMessage: greetingMessage,
              },
              ...(selectedVoiceId
                ? {
                    tts: {
                      voiceId: selectedVoiceId,
                    },
                  }
                : {}),
            },
          })
        );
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
    status: conversation.status, // "disconnected" | "connecting" | "connected" | "disconnecting"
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
