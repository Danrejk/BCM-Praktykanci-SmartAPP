/**
 * Headless React hook integrating ElevenLabs Agents (`@elevenlabs/react`) with
 * FastAPI endpoints, live context sync, and diagnostic DevTools telemetry.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { useConversation } from "@elevenlabs/react";
import type {
  ConversationTokenResponse,
  DayPlanResponse,
  Event,
  EventSearchResponse,
  UserMode,
} from "../types/api";

import type { UiLanguage } from "../i18n/translations";
import { parseSpokenPlanDate } from "../utils/dateUtils";
import { stripAccents } from "../utils/gdanskDistricts";
import { detectPlanTabSwitchCommand } from "../utils/planTabCommand";
import { readSpokenAge } from "../utils/spokenAge";
import { extractUnlimitedBudget } from "../utils/spokenBudget";
import { distanceForRadius, extractNotepadDistance, type NotepadDistance } from "../utils/spokenDistance";
import {
  isSpokenExhibitionRequest, isSpokenPlaceAddition, isSpokenPlaceRequest, refersToAfterWalk,
} from "../utils/spokenPlaces";
import {
  detectUiLanguageCommand,
  resolveUiLanguageParam,
} from "../utils/uiLanguageCommand";

export interface TranscriptEntry {
  role: "user" | "agent" | "action";
  message: string;
  timestamp: number;
  toolName?: string;
}

export interface VoiceDebugEvent {
  id: string;
  timestamp: number;
  kind: "sdk" | "tool_call" | "tool_result" | "context" | "error";
  label: string;
  detail?: unknown;
}

export interface NotepadVoiceDraft {
  age?: number;
  date?: string;
  origin_district?: string;
  start_time?: string;
  end_time?: string;
  max_budget?: number | null;
  interests?: string;
  distance?: NotepadDistance;
  avoid_transfers?: boolean;
  accessibility_needed?: boolean;
  indoor_only?: boolean;
}

export interface UseVoiceAssistantOptions {
  /** Base URL for FastAPI if not using Vite `/api` proxy (defaults to `""`). */
  apiBaseUrl?: string;
  /** Currently displayed `plan_id` from React state (synced via ref to avoid stale closures). */
  activePlanId: string | null;
  activePlanVariant?: "A" | "B";
  /** Current voice interaction stage. */
  interactionStage?: "notepad" | "workspace";
  /** Active UI language (`pl` | `en` | `ua` | `csb`). */
  uiLanguage?: UiLanguage;
  /** Human/LLM-readable summary of current screen, notepad fields & visible plan items. */
  contextSnapshot?: string;
  /** Called on Screen 1 when the voice agent extracts parameters to fill the 5 notepad fields live. */
  onNotepadDraftUpdated?: (draft: NotepadVoiceDraft) => void;
  /** Runs the same plan generation as the notepad's submit button. */
  onSubmitNotepad?: () => Promise<string>;
  onResetNotepad?: () => string;
  /** Called immediately when `search_events` returns events so the UI/map updates live. */
  onEventsFound?: (events: Event[], originDistrict: string | null) => void;
  /** Called immediately when `build_day_plan` or `modify_day_plan` returns a new/updated plan. */
  onPlanUpdated?: (plan: DayPlanResponse) => void;
  /** Called when the voice agent highlights a specific event on the map. */
  onFocusEvent?: (eventId: string) => void;
  /** Called when the user or agent requests a UI language change (`pl` | `en` | `ua` | `csb`). */
  onLanguageChange?: (lang: UiLanguage) => void;
  /** Called when a pure Plan A / Plan B (rainy-day) tab switch is requested. */
  onSwitchPlanTab?: (variant: "A" | "B") => string | null;
}

function normalizeTimeParam(raw: unknown): string | undefined {
  if (typeof raw !== "string") return undefined;
  const cleaned = raw.trim().replace(".", ":");
  const hm = /^(\d{1,2}):(\d{2})$/.exec(cleaned);
  if (hm) {
    const h = Number(hm[1]);
    const m = Number(hm[2]);
    if (h >= 0 && h <= 23 && m >= 0 && m <= 59) {
      return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
    }
  }
  const hourOnly = /^(\d{1,2})$/.exec(cleaned);
  if (hourOnly) {
    const h = Number(hourOnly[1]);
    if (h >= 0 && h <= 23) {
      return `${String(h).padStart(2, "0")}:00`;
    }
  }
  return undefined;
}

function normalizeNumberParam(raw: unknown): number | undefined {
  if (typeof raw === "number" && Number.isFinite(raw)) return raw;
  if (typeof raw === "string") {
    const m = raw.replace(",", ".").match(/-?\d+(?:\.\d+)?/);
    if (m) {
      const n = Number(m[0]);
      if (Number.isFinite(n)) return n;
    }
  }
  return undefined;
}

function normalizeBoolParam(raw: unknown): boolean | undefined {
  if (typeof raw === "boolean") return raw;
  if (typeof raw === "string") {
    const low = raw.trim().toLowerCase();
    if (low === "true" || low === "1" || low === "tak") return true;
    if (low === "false" || low === "0" || low === "nie") return false;
  }
  return undefined;
}

function dateFromTool(utterance: string, value: unknown, instruction = ""): string | undefined {
  return parseSpokenPlanDate(utterance) ??
    (typeof value === "string" ? parseSpokenPlanDate(value, undefined, true) : undefined) ??
    parseSpokenPlanDate(instruction);
}

function distanceFromTool(params: Record<string, unknown>, utterance: string, interests = "") {
  const spoken = extractNotepadDistance(utterance);
  const draft = extractNotepadDistance(interests);
  const preference = params.distance_preference;
  const maxKm = normalizeNumberParam(params.max_distance_km);
  let structured: NotepadDistance | undefined;
  if (preference === "closer" || preference === "farther" || preference === "any") {
    structured = { preference };
  } else if (normalizeBoolParam(params.farther) === true) {
    structured = { preference: "farther" };
  } else if (normalizeBoolParam(params.closer) === true) {
    structured = { preference: "closer" };
  }
  if (maxKm !== undefined && maxKm >= 0) {
    structured = structured ? { ...structured, maxKm } : distanceForRadius(maxKm);
  }
  return {
    distance: spoken.distance ?? draft.distance ?? structured,
    interests: spoken.distance && !spoken.interests ? undefined : draft.interests.trim() || undefined,
  };
}

function isNotepadResetCommand(message: string): boolean {
  const phrase = stripAccents(message.toLowerCase());
  const command = /\b(?:z?resetuj|wyczysc|wyzeruj|skasuj|usun)\s+(?:(?:mi|moje|obecne|te|wszystkie)\s+)*(?:filtr\w*|kryteri\w*|wybor\w*|notes\w*)\b|\b(?:clear|reset)\s+(?:(?:my|all|the)\s+)*(?:filters|notepad|choices)\b/g;
  return Array.from(phrase.matchAll(command)).some(
    (match) => !/\b(?:nie|do not|don't)\s+$/.test(phrase.slice(0, match.index)),
  );
}

function isNotepadSubmitCommand(message: string): boolean {
  const phrase = message.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, " ").replace(/\s+/g, " ").trim();
  const polish = stripAccents(phrase).replace(/^(?:(?:dobra|dobrze|ok|okej|wez|prosze) )+/, "");
  return (
    /^(?:kliknij|planujemy dzien|uruchom plan)$/.test(polish) ||
    /^uruchom plan(?:owanie)? i (?:wez )?(?:mi )?pokaz (?:mi |e+ )*(?:wszystko|wszystkie(?: dostepne)? (?:eventy|wydarzenia|rzeczy|atrakcje))$/.test(polish) ||
    (isNotepadResetCommand(message) && /\bi\s+(?:od razu\s+)?(?:uruchom plan(?:owanie)?|zaplanuj dzien)$/.test(polish)) ||
    /^(?:(?:kliknij|nacisnij|wcisnij) (?:za mnie|(?:ten )?przycisk(?: zaplanuj swoj dzien)?(?: za mnie)?|zaplanuj swoj dzien(?: za mnie)?)|(?:pokaz|otworz) mape|przejdz do mapy|(?:uruchom|zacznij) planowanie)$/.test(polish) ||
    /^(?:ok |please )?(?:(?:click|press) (?:(?:the |that )?button(?: for me)?|(?:the )?plan my day(?: button)?(?: for me)?)|(?:open|show me) the map|start planning)$/.test(phrase) ||
    /^(?:будь ласка )?(?:(?:натисни|натисніть) (?:цю )?кнопку(?: за мене)?|(?:відкрий|покажи) карту)$/.test(phrase)
  );
}

const STANDARD_PRESET = {
  speed: 1.0,
  firstMessage:
    "Cześć! Powiedz, co chcesz dziś robić w Gdańsku. Wpiszę to do notesu.",
  workspaceFirstMessage:
    "Słucham. Powiedz, co sprawdzić lub zmienić w planie.",
};

const PRESET_SETTINGS: Record<
  UserMode,
  { speed: number; firstMessage: string; workspaceFirstMessage: string }
> = {
  standard: STANDARD_PRESET,
  senior: STANDARD_PRESET,
  family: STANDARD_PRESET,
  en_ua: {
    speed: 0.95,
    firstMessage:
      "Hi! Привіт! Tell me what you’d like to do in Gdańsk. I’ll add it to your notepad.",
    workspaceFirstMessage:
      "Hi! Привіт! Tell me how you would like to adjust the itinerary on your map.",
  },
};

const CSB_FIRST_MESSAGES = {
  notepad:
    "Witôj! Pòmògã Ce zaplanowac dzéń w Gduńskù i wpisac to do notésu.",
  workspace:
    "Witôj znowa! Chcesz cos zmienic w planie dnia na kôrce — na przëmiôr cos blëżi abò pòd dachã?",
} as const;

export function useVoiceAssistant(options: UseVoiceAssistantOptions) {
  const { apiBaseUrl = "" } = options;

  const [activePreset, setActivePreset] = useState<UserMode>("standard");
  const [transcript, setTranscript] = useState<TranscriptEntry[]>([]);
  const [error, setError] = useState<string | null>(null);

  // DevTools & live telemetry state
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [mode, setMode] = useState<"listening" | "speaking">("listening");
  const [activeTool, setActiveTool] = useState<string | null>(null);
  const [pingMs, setPingMs] = useState<number | null>(null);
  const [vadScore, setVadScore] = useState<number | null>(null);
  const [inputVolume, setInputVolume] = useState<number>(0);
  const [outputVolume, setOutputVolume] = useState<number>(0);
  const [debugEvents, setDebugEvents] = useState<VoiceDebugEvent[]>([]);
  const [pushToTalk, setPushToTalk] = useState<boolean>(true);
  const [micMuted, setMicMutedState] = useState<boolean>(true);

  // Refs guarantee Client Tools always see latest plan_id, stage & callbacks mid-conversation
  const optionsRef = useRef(options);
  const presetRef = useRef<UserMode>(activePreset);
  const lastPlanIdRef = useRef<string | null>(options.activePlanId);
  const lastUserMessageRef = useRef("");
  const stopRemovalRef = useRef<{ planId: string; result: Promise<string> } | null>(null);
  const notepadSubmissionRef = useRef<Promise<string> | null>(null);
  const notepadResetResultRef = useRef<string | null>(null);
  const dateChangeRef = useRef<{ date: string; result: Promise<string> } | null>(null);
  const lastContextSentRef = useRef<string>("");
  const pushToTalkRef = useRef<boolean>(pushToTalk);

  const pushDebug = useCallback(
    (kind: VoiceDebugEvent["kind"], label: string, detail?: unknown) => {
      setDebugEvents((prev) => [
        ...prev.slice(-99),
        {
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          timestamp: Date.now(),
          kind,
          label,
          detail,
        },
      ]);
    },
    []
  );

  const pushAction = useCallback((toolName: string, message: string) => {
    setTranscript((prev) => [
      ...prev,
      {
        role: "action",
        toolName,
        message,
        timestamp: Date.now(),
      },
    ]);
  }, []);

  useEffect(() => {
    optionsRef.current = options;
    if (options.activePlanId) {
      lastPlanIdRef.current = options.activePlanId;
    }
  }, [options]);

  useEffect(() => {
    presetRef.current = activePreset;
  }, [activePreset]);

  useEffect(() => {
    pushToTalkRef.current = pushToTalk;
  }, [pushToTalk]);

  const submitNotepad = useCallback(() => {
    if (!notepadSubmissionRef.current) {
      setActiveTool("submit_notepad");
      pushDebug("tool_call", "submit_notepad");
      const request = optionsRef.current.onSubmitNotepad?.() ??
        Promise.resolve("Planowanie z notesu jest teraz niedostępne.");
      notepadSubmissionRef.current = request.then((result) => {
        pushAction("submit_notepad", result);
        pushDebug("tool_result", "submit_notepad", result);
        return result;
      }).finally(() => setActiveTool(null));
    }
    return notepadSubmissionRef.current;
  }, [pushAction, pushDebug]);

  const resetNotepadFromMessage = useCallback((instruction?: string) => {
    if (
      optionsRef.current.interactionStage !== "notepad" ||
      !isNotepadResetCommand(lastUserMessageRef.current || instruction || "")
    ) return null;
    if (notepadResetResultRef.current === null) {
      notepadSubmissionRef.current = null;
      const result = optionsRef.current.onResetNotepad?.() ?? "Nie udało się wyczyścić filtrów notesu.";
      notepadResetResultRef.current = result;
      pushAction("reset_notepad", result);
      pushDebug("tool_result", "reset_notepad", result);
    }
    return notepadResetResultRef.current;
  }, [pushAction, pushDebug]);

  const submitPlanModification = useCallback(async (
    planId: string, changes: Record<string, unknown>, failureMessage = "Nie udało się potwierdzić zmiany planu.",
  ): Promise<string> => {
    try {
      const res = await fetch(`${apiBaseUrl}/api/plan/modify`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ plan_id: planId, ...changes }),
      });
      if (!res.ok) {
        const error = await res.json().catch(() => null);
        const result = typeof error?.detail === "string" ? error.detail : "Nie udało się zmodyfikować bieżącego planu.";
        pushDebug("error", `modify_day_plan HTTP ${res.status}`, result);
        return result;
      }
      const plan: DayPlanResponse = await res.json();
      lastPlanIdRef.current = plan.plan_id;
      optionsRef.current.onPlanUpdated?.(plan);
      pushAction("modify_day_plan", plan.modification_applied === false ? "Zachowano obecny plan" : `Zmieniono plan (${plan.items.length} pkt)`);
      pushDebug("tool_result", "modify_day_plan", { plan_id: plan.plan_id, items: plan.items.length, voice_summary: plan.voice_summary });
      return plan.voice_summary;
    } catch (error) {
      pushDebug("error", "modify_day_plan", error);
      return failureMessage;
    }
  }, [apiBaseUrl, pushAction, pushDebug]);

  const changeDateFromMessage = useCallback((message: string) => {
    const date = parseSpokenPlanDate(message, undefined, true);
    if (!date) return null;
    if (dateChangeRef.current?.date === date) return dateChangeRef.current.result;

    let result: Promise<string>;
    if (optionsRef.current.interactionStage === "notepad") {
      const update = optionsRef.current.onNotepadDraftUpdated;
      if (!update) return null;
      flushSync(() => update({ date }));
      const summary = `Ustawiłem w notesie datę ${date}.`;
      pushAction("modify_day_plan", summary);
      result = Promise.resolve(summary);
    } else {
      const planId = optionsRef.current.activePlanId;
      if (!planId) return null;
      setActiveTool("modify_day_plan");
      result = submitPlanModification(planId, { date, user_utterance: message }, "Nie udało się potwierdzić zmiany daty planu.")
        .finally(() => setActiveTool(null));
    }
    dateChangeRef.current = { date, result };
    return result;
  }, [pushAction, submitPlanModification]);

  const applyNotepadDetailsFromMessage = useCallback((message: string) => {
    const update = optionsRef.current.onNotepadDraftUpdated;
    if (!update) return;
    const date = parseSpokenPlanDate(message);
    const age = readSpokenAge(message);
    const budget = extractUnlimitedBudget(message);
    const parsed = extractNotepadDistance(budget.interests);
    const interests = isSpokenPlaceRequest(parsed.interests) ? parsed.interests : undefined;
    if (date || parsed.distance || budget.unlimited) {
      flushSync(() => update({
        date, age, interests, distance: parsed.distance, max_budget: budget.unlimited ? null : undefined,
      }));
    } else if (age !== undefined || interests !== undefined) {
      update({ age, interests });
    }
  }, []);

  const updateNotepadFromTool = useCallback((params: Record<string, unknown>, draft: NotepadVoiceDraft) => {
    const spokenBudget = extractUnlimitedBudget(lastUserMessageRef.current);
    const draftBudget = extractUnlimitedBudget(draft.interests ?? "");
    const toolBudget = params.max_budget;
    const unlimited = spokenBudget.unlimited || draftBudget.unlimited || toolBudget === null ||
      (typeof toolBudget === "string" && extractUnlimitedBudget(toolBudget).unlimited);
    const parsed = distanceFromTool(params, spokenBudget.interests, draftBudget.interests);
    const applied = {
      ...draft, ...parsed,
      interests: spokenBudget.unlimited && !spokenBudget.interests ? undefined : parsed.interests,
      max_budget: unlimited ? null : draft.max_budget,
    };
    const update = optionsRef.current.onNotepadDraftUpdated;
    if (applied.distance || unlimited) {
      flushSync(() => update?.(applied));
    } else {
      update?.(applied);
    }
    return applied;
  }, []);

  const conversation = useConversation({
    micMuted,
    onConnect: (props?: { conversationId?: string }) => {
      setError(null);
      const cid = props?.conversationId ?? null;
      lastUserMessageRef.current = "";
      stopRemovalRef.current = null;
      notepadSubmissionRef.current = null;
      notepadResetResultRef.current = null;
      dateChangeRef.current = null;
      setConversationId(cid);
      lastContextSentRef.current = "";
      const initialMuted = pushToTalkRef.current;
      setMicMutedState(initialMuted);
      try {
        conversation.setMuted?.(initialMuted);
      } catch {
        // ignore if mocked
      }
      pushDebug("sdk", "onConnect", { conversationId: cid, initialMuted });
    },
    onDisconnect: (details?: {
      reason?: string;
      message?: string;
      closeCode?: number;
      closeReason?: string;
    }) => {
      setActiveTool(null);
      setInputVolume(0);
      setOutputVolume(0);
      pushDebug("sdk", `onDisconnect (${details?.reason ?? "unknown"})`, details);
      if (details?.reason === "error") {
        setError(
          details.message ||
            details.closeReason ||
            "Połączenie głosowe zostało przerwane przez serwer."
        );
      }
    },
    onStatusChange: (prop?: { status?: string }) => {
      pushDebug("sdk", `status -> ${prop?.status ?? "?"}`);
    },
    onModeChange: (prop?: { mode?: "speaking" | "listening" }) => {
      if (prop?.mode) {
        setMode(prop.mode);
        pushDebug("sdk", `mode -> ${prop.mode}`);
      }
    },
    onVadScore: (prop?: { vadScore?: number }) => {
      if (typeof prop?.vadScore === "number") {
        setVadScore(prop.vadScore);
      }
    },
    onPing: (prop?: { ping_ms?: number | null }) => {
      if (typeof prop?.ping_ms === "number") {
        setPingMs(prop.ping_ms);
      }
    },
    onInterruption: (prop?: unknown) => {
      pushDebug("sdk", "onInterruption (barge-in)", prop);
    },
    onAgentResponseCorrection: (prop?: unknown) => {
      pushDebug("sdk", "onAgentResponseCorrection", prop);
    },
    onUnhandledClientToolCall: (call?: {
      tool_name?: string;
      tool_call_id?: string;
      parameters?: unknown;
    }) => {
      const name = call?.tool_name ?? "unknown";
      pushDebug("error", `Unhandled tool: ${name}`, call);
      pushAction(name, `Nieznane narzędzie agenta: ${name}`);
    },
    onMessage: (payload: {
      message: string;
      role?: "user" | "agent";
      source?: "user" | "ai";
    }) => {
      const isUser = payload.role === "user" || payload.source === "user";
      if (isUser && !/[\p{L}\p{N}]/u.test(payload.message)) return;
      if (isUser) lastUserMessageRef.current = payload.message;
      const speaker = isUser ? "user" : "agent";
      if (isUser) {
        stopRemovalRef.current = null;
        notepadSubmissionRef.current = null;
        notepadResetResultRef.current = null;
        dateChangeRef.current = null;
        const requestedLang = detectUiLanguageCommand(payload.message);
        if (requestedLang) {
          optionsRef.current.onLanguageChange?.(requestedLang);
          pushAction(
            "set_ui_language",
            `Zmieniono język interfejsu na ${requestedLang.toUpperCase()}`
          );
        }
        if (optionsRef.current.interactionStage === "notepad") {
          if (!resetNotepadFromMessage() && !changeDateFromMessage(payload.message)) {
            applyNotepadDetailsFromMessage(payload.message);
          }
          submitNotepadFromMessage(payload.message);
        } else {
          reportSpokenPlanDate(payload.message);
        }
      }
      setTranscript((prev) => [
        ...prev,
        {
          role: speaker,
          message: payload.message,
          timestamp: Date.now(),
        },
      ]);
      pushDebug("sdk", `message (${speaker})`, payload.message);
    },
    onError: (err: unknown) => {
      const msg =
        typeof err === "string"
          ? err
          : err instanceof Error
            ? err.message
            : "Błąd połączenia głosowego ElevenLabs.";
      setError(msg);
      pushDebug("error", "onError", err);
    },
    clientTools: {
      submit_notepad: submitNotepad,

      search_events: async (params: Record<string, unknown>) => {
        if (notepadSubmissionRef.current && isNotepadSubmitCommand(lastUserMessageRef.current)) {
          return notepadSubmissionRef.current;
        }
        const resetResult = resetNotepadFromMessage();
        if (resetResult) return resetResult;
        const dateChange = changeDateFromMessage(lastUserMessageRef.current);
        if (dateChange) return dateChange;
        setActiveTool("search_events");
        pushDebug("tool_call", "search_events", params);
        try {
          const district =
            typeof params.district === "string"
              ? params.district.trim() || undefined
              : undefined;
          const date = dateFromTool(lastUserMessageRef.current, params.date);
          const startTime = normalizeTimeParam(params.start_time);
          const endTime = normalizeTimeParam(params.end_time);
          const maxBudget = normalizeNumberParam(params.max_budget);
          const freeOnly = normalizeBoolParam(params.free_only);
          const indoorOnly = normalizeBoolParam(params.indoor_only);
          const accessibilityNeeded = normalizeBoolParam(
            params.accessibility_needed
          );
          const query =
            typeof params.query === "string"
              ? params.query.trim() || undefined
              : undefined;
          const category =
            typeof params.category === "string"
              ? params.category.trim() || undefined
              : undefined;
          const userUtterance = lastUserMessageRef.current;
          const exhibitionRequest = isSpokenExhibitionRequest(userUtterance);
          const searchingAfterWalk = refersToAfterWalk(userUtterance);
          const userPlaceRequest = isSpokenPlaceRequest(userUtterance);
          const exhibitionQuery = exhibitionRequest ? userUtterance :
            searchingAfterWalk && !userPlaceRequest
              ? [query, category].find((text) => text && isSpokenExhibitionRequest(text))
              : undefined;
          const editingExhibition = exhibitionRequest &&
            /\b(?:dodaj\w*|dorzuc\w*|zamien\w*|wymien\w*|zastap\w*|moze byc|add|replace|swap)\b/.test(
              stripAccents(userUtterance.toLowerCase()),
            );
          const addingPlace = isSpokenPlaceAddition(userUtterance);
          const placeQuery = exhibitionQuery ? undefined : addingPlace ? userUtterance :
            searchingAfterWalk && !userPlaceRequest ? undefined :
            [userUtterance, query, category].find((text) => text && isSpokenPlaceRequest(text));
          if ((placeQuery || exhibitionQuery) && optionsRef.current.interactionStage !== "notepad") {
            const planId = optionsRef.current.activePlanId || lastPlanIdRef.current;
            if (planId) {
              const appliesEdit = addingPlace || editingExhibition;
              const response = await fetch(`${apiBaseUrl}/api/plan/modify`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  plan_id: planId, preview: !appliesEdit,
                  instruction: exhibitionQuery && !exhibitionRequest && searchingAfterWalk
                    ? `${exhibitionQuery} po spacerze` : exhibitionQuery || placeQuery,
                  user_utterance: userUtterance || undefined,
                  start_time: startTime, end_time: endTime,
                  max_budget: freeOnly ? 0 : maxBudget, indoor_only: indoorOnly,
                  accessibility_needed: accessibilityNeeded,
                }),
              });
              if (!response.ok) return "Nie udało się sprawdzić propozycji w bieżącym planie.";
              const proposal: DayPlanResponse = await response.json();
              if (appliesEdit) optionsRef.current.onPlanUpdated?.(proposal);
              return proposal.voice_summary;
            }
            if (placeQuery) return "Utwórz plan, żebym mógł wyszukać miejsca od Twojego punktu startu.";
          }

          if (optionsRef.current.interactionStage === "notepad") {
            const combinedInterests = exhibitionQuery || placeQuery || [category, query]
              .filter(Boolean)
              .join(", ");
            const draft: NotepadVoiceDraft = {
              origin_district: district,
              date,
              start_time: startTime,
              end_time: endTime,
              max_budget: freeOnly ? 0 : maxBudget,
              interests: combinedInterests || undefined,
              indoor_only: indoorOnly,
              accessibility_needed: accessibilityNeeded,
            };
            const applied = updateNotepadFromTool(params, draft);
            pushAction(
              "search_events",
              `Wpisano do notesu: ${[district, date, startTime && endTime ? `${startTime}–${endTime}` : startTime, applied.interests].filter(Boolean).join(", ") || (applied.distance ? "odległość od startu" : "kryteria")}`
            );
            const result = applied.max_budget === null
              ? "Ustawiłem w notesie budżet bez limitu (200+)."
              : "Wpisałem podane kryteria do notesu. Użyj submit_notepad, jeśli użytkownik poprosi o uruchomienie planowania.";
            pushDebug("tool_result", "search_events (notepad)", result);
            return result;
          }

          const res = await fetch(`${apiBaseUrl}/api/events/search`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              query: exhibitionRequest ? "wystawa" :
                searchingAfterWalk && query && isSpokenPlaceRequest(query) ? undefined : query,
              district,
              date,
              start_time: startTime,
              end_time: endTime,
              max_budget: maxBudget,
              free_only: freeOnly ?? false,
              indoor_only: indoorOnly ?? false,
              accessibility_needed: accessibilityNeeded ?? false,
              category: exhibitionRequest || (searchingAfterWalk && category && isSpokenPlaceRequest(category))
                ? undefined : category,
              user_mode: presetRef.current,
            }),
          });
          if (!res.ok) {
            const errTxt = "Przepraszam, nie udało się pobrać listy wydarzeń z serwera.";
            pushDebug("error", `search_events HTTP ${res.status}`, errTxt);
            return errTxt;
          }
          const data: EventSearchResponse = await res.json();
          optionsRef.current.onEventsFound?.(data.events, data.origin_district);
          pushAction(
            "search_events",
            `Znaleziono ${data.events.length} wydarzeń${data.origin_district ? ` (${data.origin_district})` : ""}`
          );
          pushDebug("tool_result", "search_events", {
            count: data.events.length,
            voice_summary: data.voice_summary,
          });
          return data.voice_summary;
        } finally {
          setActiveTool(null);
        }
      },

      build_day_plan: async (params: Record<string, unknown>) => {
        if (notepadSubmissionRef.current) return notepadSubmissionRef.current;
        const resetResult = resetNotepadFromMessage();
        if (resetResult) return resetResult;
        const dateChange = changeDateFromMessage(lastUserMessageRef.current);
        if (dateChange) return dateChange;
        setActiveTool("build_day_plan");
        pushDebug("tool_call", "build_day_plan", params);
        try {
          const originDistrict =
            typeof params.origin_district === "string"
              ? params.origin_district.trim()
              : "";
          const date = dateFromTool(lastUserMessageRef.current, params.date);
          const startTime = normalizeTimeParam(params.start_time);
          const endTime = normalizeTimeParam(params.end_time);
          const maxBudget = normalizeNumberParam(params.max_budget);
          const interests =
            typeof params.interests === "string"
              ? params.interests.trim() || undefined
              : undefined;
          const avoidTransfers = normalizeBoolParam(params.avoid_transfers);
          const accessibilityNeeded = normalizeBoolParam(
            params.accessibility_needed
          );
          const indoorOnly = normalizeBoolParam(params.indoor_only);

          if (optionsRef.current.interactionStage === "notepad") {
            const draft: NotepadVoiceDraft = {
              origin_district: originDistrict || undefined,
              date,
              start_time: startTime,
              end_time: endTime,
              max_budget: maxBudget,
              interests,
              avoid_transfers: avoidTransfers,
              accessibility_needed: accessibilityNeeded,
              indoor_only: indoorOnly,
            };
            const applied = updateNotepadFromTool(params, draft);
            pushAction(
              "build_day_plan",
              `Wypełniono notes: ${[originDistrict, startTime && endTime ? `${startTime}–${endTime}` : startTime, applied.max_budget === null ? "budżet bez limitu" : applied.max_budget !== undefined ? `${applied.max_budget} zł` : undefined, applied.interests].filter(Boolean).join(", ") || (applied.distance ? "odległość od startu" : "parametry")}`
            );
            const result = applied.max_budget === null
              ? "Ustawiłem w notesie budżet bez limitu (200+)."
              : "Wpisałem ustawienia do notesu. Przycisk „Zaplanuj swój dzień” lub narzędzie submit_notepad uruchamia planowanie.";
            pushDebug("tool_result", "build_day_plan (notepad)", result);
            return result;
          }

          if (!originDistrict) {
            return "Podaj proszę dzielnicę lub miejsce startu w Gdańsku, abym mógł ułożyć plan.";
          }

          const res = await fetch(`${apiBaseUrl}/api/plan`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              origin_district: originDistrict,
              date,
              start_time: startTime ?? "12:00",
              end_time: endTime ?? "20:00",
              max_budget: maxBudget,
              interests,
              avoid_transfers: avoidTransfers ?? false,
              accessibility_needed: accessibilityNeeded ?? false,
              indoor_only: indoorOnly ?? false,
              user_mode: presetRef.current,
            }),
          });
          if (!res.ok) {
            const errTxt = "Przepraszam, wystąpił problem przy układaniu planu dnia.";
            pushDebug("error", `build_day_plan HTTP ${res.status}`, errTxt);
            return errTxt;
          }
          const plan: DayPlanResponse = await res.json();
          lastPlanIdRef.current = plan.plan_id;
          optionsRef.current.onPlanUpdated?.(plan);
          pushAction(
            "build_day_plan",
            `Ułożono plan (${plan.items.length} pkt, start: ${plan.origin_district})`
          );
          pushDebug("tool_result", "build_day_plan", {
            plan_id: plan.plan_id,
            items: plan.items.length,
            voice_summary: plan.voice_summary,
          });
          return plan.voice_summary;
        } finally {
          setActiveTool(null);
        }
      },

      modify_day_plan: async (params: Record<string, unknown>) => {
        if (notepadSubmissionRef.current && isNotepadSubmitCommand(lastUserMessageRef.current)) {
          return notepadSubmissionRef.current;
        }
        const toolInstruction = typeof params.instruction === "string" ? params.instruction.trim() : "";
        const resetResult = resetNotepadFromMessage(toolInstruction);
        if (resetResult) return resetResult;
        const dateChange = changeDateFromMessage(lastUserMessageRef.current || toolInstruction);
        if (dateChange) return dateChange;
        setActiveTool("modify_day_plan");
        pushDebug("tool_call", "modify_day_plan", params);
        try {
          const closer = normalizeBoolParam(params.closer);
          const cheaper = normalizeBoolParam(params.cheaper);
          const differentPlan = normalizeBoolParam(params.different_plan);
          const transportMode = (["transit", "walk", "bike", "car"] as const)
            .find((mode) => mode === params.transport_mode);
          const date = dateFromTool(lastUserMessageRef.current, params.date, toolInstruction);
          const maxBudget = normalizeNumberParam(params.max_budget);
          const maxDistanceKm = normalizeNumberParam(params.max_distance_km);
          const startTime = normalizeTimeParam(params.start_time);
          const endTime = normalizeTimeParam(params.end_time);
          const indoorOnly = normalizeBoolParam(params.indoor_only);
          const avoidTransfers = normalizeBoolParam(params.avoid_transfers);
          const accessibilityNeeded = normalizeBoolParam(
            params.accessibility_needed
          );
          const removeItemOrder = normalizeNumberParam(params.remove_item_order);
          const originDistrict =
            typeof params.origin_district === "string" ? params.origin_district.trim() || undefined : undefined;
          const instruction = isSpokenPlaceRequest(lastUserMessageRef.current) || isSpokenExhibitionRequest(lastUserMessageRef.current)
            ? lastUserMessageRef.current
            : typeof params.instruction === "string"
              ? params.instruction.trim() || undefined
              : undefined;

          if (optionsRef.current.interactionStage === "notepad") {
            const onlyDate = date && (
              parseSpokenPlanDate(toolInstruction, undefined, true) ||
              parseSpokenPlanDate(`${toolInstruction} ${date}`, undefined, true)
            );
            const applied = updateNotepadFromTool(params, {
              origin_district: originDistrict,
              date,
              start_time: startTime,
              end_time: endTime,
              max_budget: cheaper ? 0 : maxBudget,
              indoor_only: indoorOnly,
              avoid_transfers: avoidTransfers,
              accessibility_needed: accessibilityNeeded,
              interests: onlyDate ? undefined : instruction,
            });
            pushAction("modify_day_plan", "Zaktualizowano pola w notesie");
            const result = applied.max_budget === null
              ? "Ustawiłem w notesie budżet bez limitu (200+)."
              : "Zaktualizowałem notes. Użyj submit_notepad, jeśli użytkownik poprosi o uruchomienie planowania.";
            pushDebug("tool_result", "modify_day_plan (notepad)", result);
            return result;
          }

          const currentPlanId =
            optionsRef.current.activePlanId || lastPlanIdRef.current;
          if (!currentPlanId) {
            const msg =
              "Brak aktywnego planu. Jeśli użytkownik chce go ułożyć, użyj build_day_plan i skorzystaj z punktu startu podanego w rozmowie lub widocznego w notesie.";
            pushDebug("error", "modify_day_plan (no activePlanId)", msg);
            return msg;
          }
          const userUtterance = lastUserMessageRef.current;
          const stopCommand = stripAccents((userUtterance || instruction || "").toLowerCase());
          const removesStop = /\b(?:usun(?:my|ac)?|wykresl(?:my|ic)?|pomin(?:my|ac)?|remove|delete)\s+(?:\d+\.|[^.!?,])*?\b(?:punkt\w*|przystank\w*|atrakcj\w*|stop|item)\b/.test(stopCommand)
            && !/\b(?:zamien\w*|wymien\w*|zastap\w*|podmien\w*|replace|swap|punkt\w* startow\w*)\b/.test(stopCommand);

          if (removesStop) {
            const variant = optionsRef.current.activePlanVariant ?? "A";
            const pending = stopRemovalRef.current;
            if (pending?.planId === currentPlanId) {
              return await pending.result;
            }
            const result = submitPlanModification(currentPlanId, {
              target_variant: variant,
              remove_item_order: Number.isInteger(removeItemOrder) ? removeItemOrder : undefined,
              instruction: userUtterance || instruction,
              user_utterance: userUtterance || undefined,
            }, "Nie udało się potwierdzić usunięcia. Sprawdź aktualny plan na mapie.");
            stopRemovalRef.current = { planId: currentPlanId, result };
            return await result;
          }
          const hasOtherModifiers = Boolean(
            originDistrict ||
            date ||
            differentPlan ||
            transportMode ||
            closer !== undefined ||
            cheaper !== undefined ||
            maxBudget !== undefined ||
            maxDistanceKm !== undefined ||
            startTime ||
            endTime ||
            avoidTransfers !== undefined ||
            accessibilityNeeded !== undefined ||
            removeItemOrder !== undefined
          );
          const tabSwitchTarget =
            !hasOtherModifiers
              ? (indoorOnly === true
                  ? "B"
                  : detectPlanTabSwitchCommand(instruction) ??
                    detectPlanTabSwitchCommand(lastUserMessageRef.current))
              : null;
          if (tabSwitchTarget && optionsRef.current.onSwitchPlanTab) {
            const switchedSummary = optionsRef.current.onSwitchPlanTab(tabSwitchTarget);
            if (switchedSummary) {
              pushAction("modify_day_plan", `Przełączono na Plan ${tabSwitchTarget}`);
              pushDebug("tool_result", "modify_day_plan (tab_switch)", {
                variant: tabSwitchTarget,
                summary: switchedSummary,
              });
              return switchedSummary;
            }
          }

          return await submitPlanModification(currentPlanId, {
            origin_district: originDistrict,
            date,
            different_plan: differentPlan,
            transport_mode: transportMode,
            closer,
            cheaper,
            max_budget: maxBudget,
            max_distance_km: maxDistanceKm,
            start_time: startTime,
            end_time: endTime,
            indoor_only: indoorOnly,
            avoid_transfers: avoidTransfers,
            accessibility_needed: accessibilityNeeded,
            remove_item_order: removeItemOrder,
            instruction,
            user_utterance: userUtterance || undefined,
          });
        } finally {
          setActiveTool(null);
        }
      },

      focus_on_event: async ({ event_id }: { event_id: string }) => {
        setActiveTool("focus_on_event");
        pushDebug("tool_call", "focus_on_event", { event_id });
        try {
          optionsRef.current.onFocusEvent?.(event_id);
          pushAction("focus_on_event", `Przybliżono punkt na mapie (${event_id})`);
          const result = `Przybliżono wydarzenie ${event_id} na mapie.`;
          pushDebug("tool_result", "focus_on_event", result);
          return result;
        } finally {
          setActiveTool(null);
        }
      },

      set_ui_language: async ({ language }: { language: string }) => {
        setActiveTool("set_ui_language");
        pushDebug("tool_call", "set_ui_language", { language });
        try {
          const resolved = resolveUiLanguageParam(language);
          if (!resolved) {
            return "Obsługiwane języki interfejsu to: polski (pl), angielski (en), ukraiński (ua) oraz kaszubski (csb).";
          }
          optionsRef.current.onLanguageChange?.(resolved);
          pushAction("set_ui_language", `Zmieniono język UI na ${resolved.toUpperCase()}`);
          const result = `Zmieniono język interfejsu na ${resolved.toUpperCase()}.`;
          pushDebug("tool_result", "set_ui_language", result);
          return result;
        } finally {
          setActiveTool(null);
        }
      },
    },
  });

  const submitNotepadFromMessage = useCallback((message: string) => {
    if (!isNotepadSubmitCommand(message)) return;
    const request = submitNotepad();
    try {
      conversation.sendContextualUpdate?.("Aplikacja już uruchamia plan z notesu na prośbę użytkownika. Do czasu otrzymania wyniku powiedz tylko, że planowanie trwa.");
    } catch (error) {
      pushDebug("error", "submit_notepad (context)", error);
    }
    void request.then((result) => {
      conversation.sendContextualUpdate?.(`Wynik uruchomienia planu głosem: ${result}`);
    }).catch((error: unknown) => pushDebug("error", "submit_notepad (transcript)", error));
  }, [conversation, pushDebug, submitNotepad]);

  const reportSpokenPlanDate = useCallback((message: string) => {
    const request = changeDateFromMessage(message);
    if (!request) return;
    void request.then((result) => {
      conversation.sendContextualUpdate?.(`Wynik zmiany daty planu: ${result}`);
    }).catch((error: unknown) => pushDebug("error", "modify_day_plan (date context)", error));
  }, [changeDateFromMessage, conversation, pushDebug]);

  // Keep ElevenLabs agent aware of what is currently on screen
  useEffect(() => {
    const snapshot = options.contextSnapshot?.trim();
    if (
      conversation.status !== "connected" ||
      !snapshot ||
      snapshot === lastContextSentRef.current
    ) {
      return;
    }
    lastContextSentRef.current = snapshot;
    try {
      conversation.sendContextualUpdate?.(snapshot);
      pushDebug("context", "sendContextualUpdate", snapshot);
    } catch {
      // ignore if mocked
    }
  }, [conversation, conversation.status, options.contextSnapshot, pushDebug]);

  // Poll live input/output audio levels while connected so user & DevTools see mic activity
  useEffect(() => {
    if (conversation.status !== "connected") {
      setInputVolume(0);
      setOutputVolume(0);
      return;
    }
    const timer = window.setInterval(() => {
      try {
        const inVol = conversation.getInputVolume?.() ?? 0;
        const outVol = conversation.getOutputVolume?.() ?? 0;
        setInputVolume(Number.isFinite(inVol) ? inVol : 0);
        setOutputVolume(Number.isFinite(outVol) ? outVol : 0);
      } catch {
        // ignore if mocked
      }
    }, 120);
    return () => window.clearInterval(timer);
  }, [conversation, conversation.status]);

  // Keep session alive without ElevenLabs re-engagement prompts while user is muted in PTT mode
  useEffect(() => {
    if (conversation.status !== "connected" || !micMuted || !pushToTalk) {
      return;
    }
    const timer = window.setInterval(() => {
      try {
        conversation.sendUserActivity?.();
      } catch {
        // ignore if mocked
      }
    }, 15_000);
    return () => window.clearInterval(timer);
  }, [conversation, conversation.status, micMuted, pushToTalk]);

  // Prevent speaker-to-mic echo loop when open-mic (non-PTT) mode is enabled
  useEffect(() => {
    if (conversation.status !== "connected" || pushToTalk) {
      return;
    }
    try {
      conversation.setMuted?.(conversation.isSpeaking);
    } catch {
      // ignore if mocked
    }
  }, [conversation, conversation.status, conversation.isSpeaking, pushToTalk]);

  const start = useCallback(
    async (preset: UserMode = activePreset) => {
      setError(null);
      setActivePreset(preset);
      presetRef.current = preset;
      pushDebug("sdk", `startSession requested (preset=${preset})`);

      try {
        if (
          !navigator.mediaDevices ||
          typeof navigator.mediaDevices.getUserMedia !== "function"
        ) {
          throw new Error(
            "Przeglądarka nie udostępnia mikrofonu (wymagane bezpieczne połączenie lub uprawnienia audio)."
          );
        }

        let probeStream: MediaStream;
        try {
          probeStream = await navigator.mediaDevices.getUserMedia({ audio: true });
        } catch {
          throw new Error(
            "Brak dostępu do mikrofonu w przeglądarce. Zezwól na mikrofon lub skorzystaj z notesu."
          );
        }
        // Release the probe stream immediately so WebRTC acquires the mic cleanly without lockup!
        probeStream?.getTracks?.().forEach((track) => track.stop());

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
        pushDebug("sdk", "token fetched", {
          stage,
          uiLang,
          voiceOverride: selectedVoiceId ?? "default",
        });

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
        pushDebug("error", "start() failed", message);
      }
    },
    [activePreset, apiBaseUrl, conversation, pushDebug]
  );

  const stop = useCallback(async () => {
    pushDebug("sdk", "endSession requested");
    await conversation.endSession();
  }, [conversation, pushDebug]);

  const sendTextMessage = useCallback(
    (text: string) => {
      const cleaned = text.trim();
      if (!/[\p{L}\p{N}]/u.test(cleaned) || conversation.status !== "connected") return;
      lastUserMessageRef.current = cleaned;
      stopRemovalRef.current = null;
      notepadSubmissionRef.current = null;
      notepadResetResultRef.current = null;
      dateChangeRef.current = null;
      const requestedLang = detectUiLanguageCommand(cleaned);
      if (requestedLang) {
        optionsRef.current.onLanguageChange?.(requestedLang);
        pushAction(
          "set_ui_language",
          `Zmieniono język interfejsu na ${requestedLang.toUpperCase()}`
        );
      }
      if (optionsRef.current.interactionStage === "notepad") {
        if (!resetNotepadFromMessage() && !changeDateFromMessage(cleaned)) {
          applyNotepadDetailsFromMessage(cleaned);
        }
        submitNotepadFromMessage(cleaned);
      } else {
        reportSpokenPlanDate(cleaned);
      }
      setTranscript((prev) => [
        ...prev,
        { role: "user", message: cleaned, timestamp: Date.now() },
      ]);
      pushDebug("sdk", "sendUserMessage (text)", cleaned);
      conversation.sendUserMessage?.(cleaned);
    },
    [applyNotepadDetailsFromMessage, changeDateFromMessage, conversation, pushDebug, reportSpokenPlanDate, resetNotepadFromMessage, submitNotepadFromMessage]
  );

  const setMicMuted = useCallback(
    (muted: boolean) => {
      setMicMutedState(muted);
      try {
        conversation.setMuted?.(muted);
        if (!muted) {
          conversation.sendUserActivity?.();
        }
      } catch {
        // ignore if mocked
      }
      pushDebug("sdk", muted ? "mic muted (silence sent)" : "mic unmuted (talking)");
    },
    [conversation, pushDebug]
  );

  const togglePushToTalk = useCallback(
    (enabled: boolean) => {
      setPushToTalk(enabled);
      pushToTalkRef.current = enabled;
      if (conversation.status === "connected") {
        setMicMuted(enabled);
      }
    },
    [conversation.status, setMicMuted]
  );

  return {
    status: conversation.status, // "disconnected" | "connecting" | "connected" | "disconnecting"
    isSpeaking: conversation.isSpeaking,
    mode,
    activePreset,
    setActivePreset,
    transcript,
    clearTranscript: () => setTranscript([]),
    error,
    conversationId,
    activeTool,
    pingMs,
    vadScore,
    inputVolume,
    outputVolume,
    micMuted,
    setMicMuted,
    pushToTalk,
    setPushToTalk: togglePushToTalk,
    debugEvents,
    clearDebugEvents: () => setDebugEvents([]),
    sendTextMessage,
    start,
    stop,
  };
}
