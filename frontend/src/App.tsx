import { useCallback, useEffect, useMemo, useState } from "react";
import { ConversationProvider } from "@elevenlabs/react";
import {
  BUDGET_UNLIMITED_STEP,
  buildInterestsQuery,
  INTEREST_CATEGORIES,
  maxBudgetToSlider,
  sliderToMaxBudget,
  type NotepadFormState,
} from "./components/landing/CompactNotepad";
import { StartDeskView } from "./components/landing/StartDeskView";
import { DeskBackdrop } from "./components/layout/DeskBackdrop";
import { TopNavbar } from "./components/layout/TopNavbar";
import { ApiStatusCard } from "./components/shared/ApiStatusCard";
import { LoadingDeskOverlay } from "./components/shared/LoadingDeskOverlay";
import { VoiceDevToolsPanel } from "./components/shared/VoiceDevToolsPanel";
import type { QuickModifyPayload } from "./components/workspace/EditPlanDrawer";
import { MainDeskView } from "./components/workspace/MainDeskView";
import {
  UiPreferencesProvider,
  useUiPreferences,
} from "./context/UiPreferencesContext";
import {
  useVoiceAssistant,
  type NotepadVoiceDraft,
} from "./hooks/useVoiceAssistant";
import { useWeather } from "./hooks/useWeather";
import { fetchDayPlan, generateDayPlan, modifyDayPlan } from "./services/apiClient";
import { isUiMockEnabled } from "./services/uiMock";
import type { DayPlanResponse, Event, PlanGenerateRequest } from "./types/api";
import { DEFAULT_ORIGIN_DISTRICT, stripAccents } from "./utils/gdanskDistricts";

type DeskScreenState = "start" | "loading" | "workspace" | "api_status";

function parseVoiceInterests(rawInterests: string): {
  matchedCategories: string[];
  customRemainder: string;
} {
  const norm = stripAccents(rawInterests);
  const matched: string[] = [];

  for (const cat of INTEREST_CATEGORIES) {
    const stem = stripAccents(cat.key.split(" ")[0]);
    if (stem && norm.includes(stem)) {
      matched.push(cat.key);
    }
  }

  return {
    matchedCategories: matched,
    customRemainder: rawInterests.trim(),
  };
}

function DeskApplicationContent() {
  const {
    language,
    t,
    userMode,
    domesticProfile,
    setDomesticProfile,
    savedOriginDistrict,
    setSavedOriginDistrict,
  } = useUiPreferences();

  const [screen, setScreen] = useState<DeskScreenState>("start");
  const [formState, setFormState] = useState<NotepadFormState>(() => ({
    originDistrict: savedOriginDistrict || DEFAULT_ORIGIN_DISTRICT,
    age: domesticProfile === "senior" ? 68 : 30,
    startTime: "12:00",
    endTime: "20:00",
    budgetSlider: BUDGET_UNLIMITED_STEP,
    selectedCategories: [],
    customInterest: "",
    accessibilityNeeded: domesticProfile === "senior",
    avoidTransfers: domesticProfile === "senior",
    withChildren: domesticProfile === "family",
    indoorOnly: false,
  }));

  const [activePlan, setActivePlan] = useState<DayPlanResponse | null>(null);
  const activePlanId = activePlan?.plan_id;
  useEffect(() => {
    if (screen !== "workspace" || !activePlanId || isUiMockEnabled()) return;

    const controller = new AbortController();
    let inFlight = false;
    const interval = window.setInterval(async () => {
      if (inFlight || document.hidden) return;
      inFlight = true;
      try {
        const latest = await fetchDayPlan(activePlanId, controller.signal);
        const images = new Map<string, string>();
        for (const item of latest.items) {
          for (const event of [item.event, item.backup_indoor_event]) {
            if (event?.image_url) images.set(event.id, event.image_url);
          }
        }
        if (controller.signal.aborted || !images.size) return;
        const withImage = (event: Event): Event => {
          const image = images.get(event.id);
          return image && image !== event.image_url ? { ...event, image_url: image } : event;
        };
        setActivePlan((current) => {
          if (!current || current.plan_id !== activePlanId) return current;
          let changed = false;
          const items = current.items.map((item) => {
            const event = withImage(item.event);
            const backup = item.backup_indoor_event && withImage(item.backup_indoor_event);
            if (event === item.event && backup === item.backup_indoor_event) return item;
            changed = true;
            return { ...item, event, backup_indoor_event: backup };
          });
          return changed ? { ...current, items } : current;
        });
      } catch {
        // A temporary API outage should not interrupt an open plan.
      } finally {
        inFlight = false;
      }
    }, 15_000);
    return () => {
      window.clearInterval(interval);
      controller.abort();
    };
  }, [screen, activePlanId]);
  const [excludedEventIds, setExcludedEventIds] = useState<string[]>([]);
  const [searchedEvents, setSearchedEvents] = useState<Event[]>([]);
  const [focusedEventId, setFocusedEventId] = useState<string | null>(null);
  const [apiStatus, setApiStatus] = useState<{
    kind: "error" | "empty";
    detail?: string | null;
  } | null>(null);
  const [isModifying, setIsModifying] = useState<boolean>(false);
  const [modificationNotice, setModificationNotice] = useState<string | null>(
    null
  );

  // Voice-to-notepad visual highlight state on Screen 1
  const [voiceFilledBanner, setVoiceFilledBanner] = useState<boolean>(false);
  const [highlightedFields, setHighlightedFields] = useState<
    ReadonlySet<string>
  >(new Set());
  const [isVoiceDevToolsOpen, setIsVoiceDevToolsOpen] = useState<boolean>(() => {
    try {
      const p = new URLSearchParams(window.location.search).get("debug");
      return p === "1" || p === "true";
    } catch {
      return false;
    }
  });

  const {
    weather: navWeather,
    isLoading: weatherLoading,
    error: weatherError,
    refresh: refreshWeather,
  } = useWeather(formState.startTime, formState.endTime);

  const handleNotepadVoiceDraft = useCallback(
    (draft: NotepadVoiceDraft) => {
      const updatedKeys = new Set<string>();
      const age = draft.age;
      if (age !== undefined && age >= 60) setDomesticProfile("senior");

      setFormState((prev) => {
        const next = { ...prev };
        if (age !== undefined) {
          next.age = age;
          updatedKeys.add("age");
        }

        if (draft.origin_district && draft.origin_district.trim()) {
          next.originDistrict = draft.origin_district.trim();
          setSavedOriginDistrict(next.originDistrict);
          updatedKeys.add("origin_district");
        }

        if (draft.start_time && /^\d{2}:\d{2}$/.test(draft.start_time.trim())) {
          next.startTime = draft.start_time.trim();
          updatedKeys.add("hours");
        }

        if (draft.end_time && /^\d{2}:\d{2}$/.test(draft.end_time.trim())) {
          next.endTime = draft.end_time.trim();
          updatedKeys.add("hours");
        }

        if (draft.max_budget !== undefined) {
          next.budgetSlider = maxBudgetToSlider(draft.max_budget);
          updatedKeys.add("max_budget");
        }

        if (draft.interests && draft.interests.trim()) {
          const parsed = parseVoiceInterests(draft.interests);
          next.selectedCategories = Array.from(
            new Set([...prev.selectedCategories, ...parsed.matchedCategories])
          );
          next.customInterest = parsed.customRemainder;
          updatedKeys.add("interests");
        }

        if (typeof draft.avoid_transfers === "boolean") {
          next.avoidTransfers = draft.avoid_transfers;
        }

        if (typeof draft.accessibility_needed === "boolean") {
          next.accessibilityNeeded = draft.accessibility_needed;
        }

        if (typeof draft.indoor_only === "boolean") {
          next.indoorOnly = draft.indoor_only;
        }

        if (age !== undefined && age >= 60) {
          next.avoidTransfers = true;
          next.accessibilityNeeded = true;
        }
        return next;
      });

      setHighlightedFields(updatedKeys);
      setVoiceFilledBanner(true);
    },
    [setDomesticProfile, setSavedOriginDistrict]
  );

  const handleVoicePlanUpdated = useCallback((plan: DayPlanResponse) => {
    if (!plan.items || plan.items.length === 0) {
      setModificationNotice(t.emptyPlanDescription);
      return;
    }
    setActivePlan(plan);
    setModificationNotice(null);
    setScreen("workspace");
  }, [t.emptyPlanDescription]);

  const handleVoiceEventsFound = useCallback((events: Event[]) => {
    setSearchedEvents(events);
  }, []);

  const handleVoiceFocusEvent = useCallback((eventId: string) => {
    setFocusedEventId(eventId);
  }, []);

  const contextSnapshot = useMemo(() => {
    const placeGuidance = "Plan może zawierać stałe miejsca z katalogu: parki, kawiarnie i muzea. Prośbę o spacer lub wizytę w miejscu przekaż do narzędzia planu z nazwą miejsca. Przy zmianie aktywnego planu użyj modify_day_plan i przekaż prośbę w instruction. O punkcie na mapie mów po otrzymaniu wyniku narzędzia.";
    const budgetVal = sliderToMaxBudget(formState.budgetSlider);
    const budgetStr = budgetVal === null ? "bez limitu" : `${budgetVal} zł`;
    const interestsStr = buildInterestsQuery(formState) ?? "brak";
    if (screen === "workspace" && activePlan) {
      const stops = activePlan.items
        .map(
          (it) =>
            `${it.order}) [${it.event.id}] ${it.scheduled_start} ${it.event.title} (${it.event.district ?? it.event.venue_name})`
        )
        .join("; ");
      return `Ekran: Mapa planu dnia (plan_id=${activePlan.plan_id}). Start: ${activePlan.origin_district}, ${activePlan.start_time}-${activePlan.end_time}, budżet: ${budgetStr}. Punkty na mapie: ${stops || "brak"}. ${placeGuidance}`;
    }
    return `Ekran: Notes startowy (użytkownik jeszcze nie kliknął Zaplanuj). Aktualne pola notesu: dzielnica="${formState.originDistrict}", godziny="${formState.startTime}-${formState.endTime}", budżet="${budgetStr}", zainteresowania="${interestsStr}", bez_przesiadek=${formState.avoidTransfers}, bez_barier=${formState.accessibilityNeeded}, pod_dachem=${formState.indoorOnly}. ${placeGuidance}`;
  }, [activePlan, formState, screen]);

  const voice = useVoiceAssistant({
    activePlanId: activePlan?.plan_id ?? null,
    interactionStage: screen === "workspace" ? "workspace" : "notepad",
    uiLanguage: language,
    contextSnapshot,
    onNotepadDraftUpdated: handleNotepadVoiceDraft,
    onPlanUpdated: handleVoicePlanUpdated,
    onEventsFound: handleVoiceEventsFound,
    onFocusEvent: handleVoiceFocusEvent,
  });

  const buildGeneratePayload = useCallback((): PlanGenerateRequest => {
    const origin = formState.originDistrict.trim() || DEFAULT_ORIGIN_DISTRICT;
    setSavedOriginDistrict(origin);

    return {
      origin_district: origin,
      start_time: formState.startTime,
      end_time: formState.endTime,
      max_budget: sliderToMaxBudget(formState.budgetSlider),
      interests: buildInterestsQuery(formState),
      user_mode: userMode,
      avoid_transfers: formState.avoidTransfers,
      accessibility_needed: formState.accessibilityNeeded,
      indoor_only: formState.indoorOnly,
    };
  }, [formState, setSavedOriginDistrict, userMode]);

  const submitGeneratePlan = useCallback(async () => {
    setScreen("loading");
    setApiStatus(null);
    setModificationNotice(null);
    setVoiceFilledBanner(false);
    setHighlightedFields(new Set());
    setExcludedEventIds([]);

    try {
      const payload = buildGeneratePayload();
      const plan = await generateDayPlan(payload);

      if (!plan.items || plan.items.length === 0) {
        setActivePlan(null);
        setApiStatus({ kind: "empty", detail: null });
        setScreen("api_status");
        return;
      }

      setActivePlan(plan);
      setScreen("workspace");
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : null;
      setActivePlan(null);
      setApiStatus({ kind: "error", detail: msg });
      setScreen("api_status");
    }
  }, [buildGeneratePayload]);

  const handleModifyPlan = useCallback(
    async (mods: QuickModifyPayload) => {
      if (!activePlan) {
        return false;
      }
      setIsModifying(true);
      setModificationNotice(null);

      try {
        const updated = await modifyDayPlan({
          plan_id: activePlan.plan_id,
          ...mods,
        });

        if (!updated.items || updated.items.length === 0) {
          setModificationNotice(t.emptyPlanDescription);
          return false;
        }

        setActivePlan(updated);
        return true;
      } catch (err: unknown) {
        const msg =
          err instanceof Error ? err.message : t.errorBackendDescription;
        setModificationNotice(msg);
        return false;
      } finally {
        setIsModifying(false);
      }
    },
    [activePlan, t.emptyPlanDescription, t.errorBackendDescription]
  );

  const handleReplaceSingleStop = useCallback(
    (order: number, currentEventId: string) => {
      const nextExcluded = Array.from(
        new Set([...excludedEventIds, currentEventId])
      );
      setExcludedEventIds(nextExcluded);
      void handleModifyPlan({
        remove_item_order: order,
        exclude_event_ids: nextExcluded,
      });
    },
    [excludedEventIds, handleModifyPlan]
  );

  const handleRejectWholePlan = useCallback(() => {
    if (!activePlan) {
      return;
    }
    const currentIds = activePlan.items.map((i) => i.event.id);
    const nextExcluded = Array.from(
      new Set([...excludedEventIds, ...currentIds])
    );
    setExcludedEventIds(nextExcluded);
    void handleModifyPlan({
      exclude_event_ids: nextExcluded,
    });
  }, [activePlan, excludedEventIds, handleModifyPlan]);

  const displayWeather = activePlan?.weather ?? navWeather;

  return (
    <DeskBackdrop>
      <TopNavbar
        weather={displayWeather}
        weatherLoading={weatherLoading && !activePlan}
        weatherError={activePlan ? null : weatherError}
        onRefreshWeather={refreshWeather}
        onNavigateHome={() => {
          setModificationNotice(null);
          setScreen("start");
        }}
        isOnWorkspace={screen === "workspace"}
      />

      {screen === "start" && (
        <StartDeskView
          formState={formState}
          onChangeForm={setFormState}
          onSubmitPlan={() => void submitGeneratePlan()}
          isSubmitting={false}
          voiceFilledBanner={voiceFilledBanner}
          highlightedFields={highlightedFields}
          voiceStatus={voice.status}
          voiceIsSpeaking={voice.isSpeaking}
          voiceTranscript={voice.transcript}
          voiceError={voice.error}
          voiceInputVolume={voice.inputVolume}
          voiceActiveTool={voice.activeTool}
          voiceMicMuted={voice.micMuted}
          voicePushToTalk={voice.pushToTalk}
          onSetVoiceMicMuted={voice.setMicMuted}
          onToggleVoicePushToTalk={voice.setPushToTalk}
          onOpenVoiceDevTools={() => setIsVoiceDevToolsOpen((prev) => !prev)}
          onStartVoice={() => voice.start(userMode)}
          onStopVoice={() => void voice.stop()}
        />
      )}

      {screen === "loading" && <LoadingDeskOverlay />}

      {screen === "api_status" && apiStatus && (
        <ApiStatusCard
          kind={apiStatus.kind}
          detailMessage={apiStatus.detail}
          onRetry={() => void submitGeneratePlan()}
          onBackToNotepad={() => setScreen("start")}
        />
      )}

      {screen === "workspace" && activePlan && (
        <MainDeskView
          plan={activePlan}
          searchedEvents={searchedEvents}
          focusedEventId={focusedEventId}
          onClearFocusedEvent={() => setFocusedEventId(null)}
          modificationNotice={modificationNotice}
          onDismissNotice={() => setModificationNotice(null)}
          formState={formState}
          onChangeForm={setFormState}
          onRecalculateBasePlan={() => void submitGeneratePlan()}
          onModifyPlan={handleModifyPlan}
          onReplaceStop={handleReplaceSingleStop}
          onRequestAnotherPlan={handleRejectWholePlan}
          isModifying={isModifying}
          voiceStatus={voice.status}
          voiceIsSpeaking={voice.isSpeaking}
          voiceTranscript={voice.transcript}
          voiceError={voice.error}
          voiceInputVolume={voice.inputVolume}
          voiceMicMuted={voice.micMuted}
          voicePushToTalk={voice.pushToTalk}
          onSetVoiceMicMuted={voice.setMicMuted}
          onToggleVoicePushToTalk={voice.setPushToTalk}
          onStartVoice={() => void voice.start(userMode)}
          onStopVoice={() => void voice.stop()}
        />
      )}

      <VoiceDevToolsPanel
        isOpen={isVoiceDevToolsOpen}
        onClose={() => setIsVoiceDevToolsOpen(false)}
        status={voice.status}
        mode={voice.mode}
        isSpeaking={voice.isSpeaking}
        conversationId={voice.conversationId}
        activeTool={voice.activeTool}
        pingMs={voice.pingMs}
        vadScore={voice.vadScore}
        inputVolume={voice.inputVolume}
        outputVolume={voice.outputVolume}
        contextSnapshot={contextSnapshot}
        debugEvents={voice.debugEvents}
        onClearEvents={voice.clearDebugEvents}
        onSendTextMessage={voice.sendTextMessage}
      />
    </DeskBackdrop>
  );
}

export default function App() {
  return (
    <UiPreferencesProvider>
      <ConversationProvider>
        <DeskApplicationContent />
      </ConversationProvider>
    </UiPreferencesProvider>
  );
}
