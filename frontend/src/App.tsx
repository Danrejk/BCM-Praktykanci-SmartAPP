import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { ConversationProvider } from "@elevenlabs/react";
import {
  buildInterestsQuery,
  BUDGET_UNLIMITED_STEP,
  INTEREST_CATEGORIES,
  isTimeWindowValid,
  maxBudgetToSlider,
  sliderToMaxBudget,
  type NotepadFormState,
} from "./components/landing/CompactNotepad";
import { StartDeskView } from "./components/landing/StartDeskView";
import { DeskBackdrop } from "./components/layout/DeskBackdrop";
import { TopNavbar } from "./components/layout/TopNavbar";
import { ApiStatusCard } from "./components/shared/ApiStatusCard";
import { LoadingDeskOverlay } from "./components/shared/LoadingDeskOverlay";
import { ProfileModal } from "./components/shared/ProfileModal";
import { VoiceDevToolsPanel } from "./components/shared/VoiceDevToolsPanel";
import type { QuickModifyPayload } from "./components/workspace/EditPlanDrawer";
import { MainDeskView } from "./components/workspace/MainDeskView";
import type { PlanTabVariant } from "./components/workspace/PostcardColumn";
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
import { getWarsawTodayIso, parsePlOrIsoDate } from "./utils/dateUtils";
import { DEFAULT_ORIGIN_DISTRICT, stripAccents } from "./utils/gdanskDistricts";
import { detectPlanTabSwitchCommand } from "./utils/planTabCommand";
import { detectUiLanguageCommand } from "./utils/uiLanguageCommand";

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
    setLanguage,
    t,
    userMode,
    profile,
    updateProfile,
  } = useUiPreferences();

  const [screen, setScreen] = useState<DeskScreenState>("start");
  const [isProfileOpen, setIsProfileOpen] = useState<boolean>(false);
  const [formState, setFormState] = useState<NotepadFormState>(() => ({
    date: getWarsawTodayIso(),
    startTime: "12:00",
    endTime: "20:00",
    budgetSlider: 100,
    selectedCategories: [],
    customInterest: "",
    distancePreference: "any",
  }));

  const [activePlan, setActivePlan] = useState<DayPlanResponse | null>(null);
  const [activeTab, setActiveTab] = useState<PlanTabVariant>("A");
  const planGeneration = useRef<{ controller: AbortController; result: Promise<string> } | null>(null);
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
        for (const item of [...latest.items, ...(latest.rain_plan?.items ?? [])]) {
          for (const event of [item.event, item.backup_indoor_event]) {
            if (event?.image_url) images.set(event.id, event.image_url);
          }
        }
        if (controller.signal.aborted || !images.size) return;
        const withImage = (event: Event): Event => {
          const image = images.get(event.id);
          return image && image !== event.image_url ? { ...event, image_url: image } : event;
        };
        const refreshItems = (items: DayPlanResponse["items"]) => {
          let anyChanged = false;
          const nextItems = items.map((item) => {
            const event = withImage(item.event);
            const backup = item.backup_indoor_event && withImage(item.backup_indoor_event);
            if (event === item.event && backup === item.backup_indoor_event) return item;
            anyChanged = true;
            return { ...item, event, backup_indoor_event: backup };
          });
          return { nextItems, anyChanged };
        };
        setActivePlan((current) => {
          if (!current || current.plan_id !== activePlanId) return current;
          const primary = refreshItems(current.items);
          const rain = current.rain_plan ? refreshItems(current.rain_plan.items) : null;
          if (!primary.anyChanged && !rain?.anyChanged) return current;
          return {
            ...current,
            items: primary.nextItems,
            rain_plan: current.rain_plan && rain
              ? { ...current.rain_plan, items: rain.nextItems }
              : current.rain_plan,
          };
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
  const [excludedRainEventIds, setExcludedRainEventIds] = useState<string[]>([]);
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
  } = useWeather(formState.startTime, formState.endTime, formState.date);

  const handleNotepadVoiceDraft = useCallback(
    (draft: NotepadVoiceDraft) => {
      const updatedKeys = new Set<string>();
      const profileUpdates: Partial<typeof profile> = {};

      if (draft.age !== undefined) {
        profileUpdates.age = Math.max(1, Math.min(120, Math.round(draft.age)));
        updatedKeys.add("age");
        updatedKeys.add("profile");
      }

      if (draft.origin_district && draft.origin_district.trim()) {
        profileUpdates.originDistrict = draft.origin_district.trim();
        profileUpdates.originCoords = undefined;
        updatedKeys.add("origin_district");
        updatedKeys.add("profile");
      }

      if (typeof draft.avoid_transfers === "boolean") {
        profileUpdates.avoidTransfers = draft.avoid_transfers;
        updatedKeys.add("profile");
      }

      if (typeof draft.accessibility_needed === "boolean") {
        profileUpdates.accessibilityNeeded = draft.accessibility_needed;
        updatedKeys.add("profile");
      }

      if (typeof draft.indoor_only === "boolean") {
        profileUpdates.indoorOnly = draft.indoor_only;
        updatedKeys.add("profile");
      }

      if (Object.keys(profileUpdates).length > 0) {
        updateProfile(profileUpdates);
      }

      setFormState((prev) => {
        const next = { ...prev };

        const date = draft.date ? parsePlOrIsoDate(draft.date) : null;
        if (date) {
          next.date = date;
          updatedKeys.add("date");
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

        if (draft.distance) {
          next.distancePreference = draft.distance.preference;
          next.maxDistanceKm = draft.distance.maxKm;
          updatedKeys.add("distance");
        }

        if (draft.interests && draft.interests.trim()) {
          const parsed = parseVoiceInterests(draft.interests);
          next.selectedCategories = Array.from(
            new Set([...prev.selectedCategories, ...parsed.matchedCategories])
          );
          next.customInterest = parsed.customRemainder;
          updatedKeys.add("interests");
        }

        return next;
      });

      setHighlightedFields(updatedKeys);
      setVoiceFilledBanner(true);
    },
    [updateProfile]
  );

  const resetNotepadByVoice = useCallback(() => {
    planGeneration.current?.controller.abort();
    planGeneration.current = null;
    // The agent can submit the notepad immediately after resetting it.
    flushSync(() => {
      setFormState({
        date: getWarsawTodayIso(),
        startTime: "00:00",
        endTime: "23:59",
        budgetSlider: BUDGET_UNLIMITED_STEP,
        selectedCategories: [],
        customInterest: "",
        distancePreference: "any",
      });
      if (profile.indoorOnly) updateProfile({ indoorOnly: false });
      setVoiceFilledBanner(false);
      setHighlightedFields(new Set());
      setApiStatus(null);
      setScreen("start");
    });
    return "Wyczyściłem filtry notesu. Ustawiłem dzisiejszy dzień od 00:00 do 23:59, bez limitu budżetu i odległości.";
  }, [profile.indoorOnly, updateProfile]);

  const getDefaultTabForPlan = useCallback((plan: DayPlanResponse): PlanTabVariant => {
    const hasRain = Boolean(plan.rain_plan && plan.rain_plan.items.length > 0);
    return plan.weather.will_rain && hasRain ? "B" : "A";
  }, []);

  const getUnavailablePlanBMessage = useCallback(
    (plan: DayPlanResponse): string => {
      if (
        plan.rain_plan_unavailable_reason === "already_indoor" ||
        (plan.items.length > 0 && plan.items.every((it) => it.event.is_indoor === true))
      ) {
        return t.rainPlanAlreadyIndoorToast;
      }
      return t.rainPlanNoAlternativesToast;
    },
    [t.rainPlanAlreadyIndoorToast, t.rainPlanNoAlternativesToast]
  );

  const handleUnavailablePlanBClick = useCallback(() => {
    if (!activePlan) return;
    setModificationNotice(getUnavailablePlanBMessage(activePlan));
  }, [activePlan, getUnavailablePlanBMessage]);

  const handleSwitchPlanTab = useCallback(
    (variant: PlanTabVariant): string | null => {
      if (!activePlan) return null;
      if (variant === "A") {
        setActiveTab("A");
        setModificationNotice(t.switchedToPlanANotice);
        return t.switchedToPlanANotice;
      }
      if (activePlan.rain_plan && activePlan.rain_plan.items.length > 0) {
        setActiveTab("B");
        setModificationNotice(t.switchedToPlanBNotice);
        return activePlan.rain_plan.voice_summary || t.switchedToPlanBNotice;
      }
      const msg = getUnavailablePlanBMessage(activePlan);
      setModificationNotice(msg);
      return msg;
    },
    [
      activePlan,
      getUnavailablePlanBMessage,
      t.switchedToPlanANotice,
      t.switchedToPlanBNotice,
    ]
  );

  const handleVoicePlanUpdated = useCallback((plan: DayPlanResponse) => {
    if (plan.items.length === 0 && (plan.plan_id !== activePlan?.plan_id || plan.modification_applied === false)) {
      setModificationNotice(t.emptyPlanDescription);
      return;
    }
    const isNewPlan = plan.plan_id !== activePlan?.plan_id;
    setActivePlan(plan);
    const dateChanged = plan.modification_applied !== false && plan.date !== activePlan?.date;
    const budgetChanged = plan.max_budget !== undefined && plan.max_budget !== activePlan?.max_budget;
    if (dateChanged || budgetChanged) {
      setFormState((prev) => ({
        ...prev,
        date: dateChanged ? plan.date : prev.date,
        budgetSlider: budgetChanged ? maxBudgetToSlider(plan.max_budget) : prev.budgetSlider,
      }));
    }
    if (isNewPlan) {
      setActiveTab(getDefaultTabForPlan(plan));
    } else if (activeTab === "B" && (!plan.rain_plan || plan.rain_plan.items.length === 0)) {
      setActiveTab("A");
    }
    setModificationNotice(plan.modification_applied === false || !plan.items.length ? plan.voice_summary : null);
    setScreen("workspace");
  }, [activePlan?.date, activePlan?.max_budget, activePlan?.plan_id, activeTab, getDefaultTabForPlan, t.emptyPlanDescription]);

  const handleVoiceEventsFound = useCallback((events: Event[]) => {
    setSearchedEvents(events);
  }, []);

  const handleVoiceFocusEvent = useCallback((eventId: string) => {
    setFocusedEventId(eventId);
  }, []);

  const contextSnapshot = useMemo(() => {
    const budgetVal = screen === "workspace" && activePlan?.max_budget !== undefined
      ? activePlan.max_budget
      : sliderToMaxBudget(formState.budgetSlider);
    const budgetStr = budgetVal === null ? "bez limitu" : `${budgetVal} zł`;
    const interestsStr = buildInterestsQuery(formState) ?? "brak";
    const guidance =
      "Przy jasnej prośbie od razu użyj właściwego narzędzia. Korzystaj z danych podanych w rozmowie i widocznych na ekranie. Zachowaj bieżące wartości pól, których użytkownik nie zmienia. Jeśli brakuje wartości opcjonalnej, użyj domyślnej lub pomiń parametr. Zadaj jedno konkretne pytanie tylko wtedy, gdy bez odpowiedzi nie da się wykonać prośby. Po działaniu krótko podaj wynik bez pytania o akceptację. Język UI zmieniasz narzędziem set_ui_language(language). Zmianę startu aktualnej trasy przekaż przez modify_day_plan z instruction w formie „Zmień start na <pełna ulica i numer>”. Zachowaj dokładny numer budynku podany przez użytkownika.";
    if (screen === "workspace" && activePlan) {
      const visiblePlan =
        activeTab === "B" && activePlan.rain_plan && activePlan.rain_plan.items.length > 0
          ? activePlan.rain_plan
          : activePlan;
      const stops = visiblePlan.items
        .map(
          (it) =>
            `${it.order}) [${it.event.id}] ${it.scheduled_start} ${it.event.title} (${it.event.district ?? it.event.venue_name})`
        )
        .join("; ");
      return `Ekran: Mapa planu dnia (plan_id=${activePlan.plan_id}, wariant=Plan ${activeTab}, język=${language}, data=${visiblePlan.date}). Start: ${visiblePlan.origin_district}, ${visiblePlan.start_time}-${visiblePlan.end_time}, budżet: ${budgetStr}. Punkty na mapie: ${stops || "brak"}. Jeśli użytkownik chce jedynie znaleźć stałe miejsce, użyj search_events. Przy dodawaniu miejsca użyj modify_day_plan i opisz, po którym punkcie je wstawić (np. „Dodaj kawiarnię po parku”). Aby usunąć punkt, wywołaj raz modify_day_plan z instruction „Usuń punkt N” i remove_item_order równym numerowi widocznego punktu. Poczekaj na wynik narzędzia, a następnie przekaż jego podsumowanie. Polecenia „olej budżet”, „w promieniu kilometra” i „najbliższa” również przekazuj przez modify_day_plan, by ponowić próbę dodania miejsca z nowymi warunkami. ${guidance}`;
    }
    return `Ekran: Notes startowy (język=${language}). Aktualne pola notesu: data="${formState.date}", dzielnica="${profile.originDistrict}", wiek=${profile.age}, z_dziecmi=${profile.withChildren}, godziny="${formState.startTime}-${formState.endTime}", budżet="${budgetStr}", zainteresowania="${interestsStr}", distance_preference=${formState.distancePreference}, max_distance_km=${formState.maxDistanceKm ?? "bez limitu"}, transport=${profile.transportMode}, ma_bilet=${profile.hasTransitPass}, znizka_pct=${profile.transitDiscountPct}, bez_przesiadek=${profile.avoidTransfers}, bez_barier=${profile.accessibilityNeeded}, pod_dachem=${profile.indoorOnly}. Gdy użytkownik prosi o kliknięcie „Zaplanuj swój dzień”, uruchomienie planowania lub przejście do mapy, wywołaj submit_notepad. Przy resecie użyj modify_day_plan z instruction „Wyczyść filtry notesu” i przekaż wynik. Jeżeli użytkownik dyktuje preferencje, uzupełnij notes. Odległość przekaż przez modify_day_plan w instruction (np. „Blisko mnie”, „Dalej od startu”, „Dowolna odległość”) lub max_distance_km. W polu interests wpisuj tylko zainteresowania. ${guidance}`;
  }, [activePlan, activeTab, formState, language, profile, screen]);

  const buildGeneratePayload = useCallback((): PlanGenerateRequest => {
    const origin = profile.originDistrict.trim() || DEFAULT_ORIGIN_DISTRICT;

    return {
      origin_district: origin,
      origin_lat: profile.originCoords?.lat,
      origin_lng: profile.originCoords?.lng,
      date: formState.date,
      start_time: formState.startTime,
      end_time: formState.endTime,
      max_budget: sliderToMaxBudget(formState.budgetSlider),
      interests: buildInterestsQuery(formState),
      age: profile.age,
      with_children: profile.withChildren,
      user_mode: userMode,
      transport_mode: profile.transportMode,
      has_transit_pass: profile.hasTransitPass,
      transit_discount_pct: profile.transitDiscountPct,
      avoid_transfers: profile.avoidTransfers,
      accessibility_needed: profile.accessibilityNeeded,
      indoor_only: profile.indoorOnly,
      distance_preference: formState.distancePreference,
      max_distance_km: formState.maxDistanceKm,
    };
  }, [formState, profile, userMode]);

  const generatePlanFromNotepad = useCallback(async (signal: AbortSignal) => {
    setScreen("loading");
    setApiStatus(null);
    setModificationNotice(null);
    setVoiceFilledBanner(false);
    setHighlightedFields(new Set());
    setExcludedEventIds([]);
    setExcludedRainEventIds([]);

    try {
      const payload = buildGeneratePayload();
      const plan = await generateDayPlan(payload, signal);
      if (signal.aborted) return "Przerwałem planowanie i wyczyściłem filtry notesu.";

      if (!plan.items || plan.items.length === 0) {
        setActivePlan(null);
        setApiStatus({ kind: "empty", detail: plan.voice_summary });
        setScreen("api_status");
        return "Nie znalazłem punktów do planu w podanych warunkach.";
      }

      setActivePlan(plan);
      setActiveTab(getDefaultTabForPlan(plan));
      setScreen("workspace");
      return "Otworzyłem mapę z gotowym planem dnia.";
    } catch (err: unknown) {
      if (signal.aborted) return "Przerwałem planowanie i wyczyściłem filtry notesu.";
      const msg = err instanceof Error ? err.message : null;
      setActivePlan(null);
      setApiStatus({ kind: "error", detail: msg });
      setScreen("api_status");
      return "Nie udało się ułożyć planu dnia. Możesz ponowić próbę.";
    }
  }, [buildGeneratePayload, getDefaultTabForPlan]);

  const submitGeneratePlan = useCallback(() => {
    if (planGeneration.current) return planGeneration.current.result;
    const controller = new AbortController();
    const result = generatePlanFromNotepad(controller.signal).finally(() => {
      if (planGeneration.current?.controller === controller) planGeneration.current = null;
    });
    planGeneration.current = { controller, result };
    return result;
  }, [generatePlanFromNotepad]);

  const submitNotepadByVoice = useCallback(async () => {
    if (planGeneration.current) return planGeneration.current.result;
    if (screen === "workspace") return "Mapa z planem jest już otwarta.";
    if (screen !== "start") return "Wróć do notesu, żeby uruchomić planowanie.";
    if (!isTimeWindowValid(formState.startTime, formState.endTime)) {
      return "Godzina zakończenia musi być późniejsza niż godzina rozpoczęcia. Podaj poprawny przedział godzin.";
    }
    return submitGeneratePlan();
  }, [formState.startTime, formState.endTime, screen, submitGeneratePlan]);

  const voice = useVoiceAssistant({
    activePlanId: activePlanId ?? null,
    activePlanVariant: activeTab,
    interactionStage: screen === "workspace" ? "workspace" : "notepad",
    uiLanguage: language,
    contextSnapshot,
    onNotepadDraftUpdated: handleNotepadVoiceDraft,
    onResetNotepad: resetNotepadByVoice,
    onSubmitNotepad: submitNotepadByVoice,
    onPlanUpdated: handleVoicePlanUpdated,
    onEventsFound: handleVoiceEventsFound,
    onFocusEvent: handleVoiceFocusEvent,
    onLanguageChange: setLanguage,
    onSwitchPlanTab: handleSwitchPlanTab,
  });

  const handleModifyPlan = useCallback(
    async (mods: QuickModifyPayload) => {
      if (mods.instruction) {
        const requestedLang = detectUiLanguageCommand(mods.instruction);
        if (requestedLang) {
          setLanguage(requestedLang);
          setModificationNotice(t.languageSwitchedNotice);
          return true;
        }
      }
      if (!activePlan) {
        return false;
      }

      const modKeys = Object.keys(mods).filter(
        (key) => mods[key as keyof QuickModifyPayload] !== undefined
      );
      const isPureIndoorSwitch =
        modKeys.length === 1 && mods.indoor_only === true;
      const instructionTabSwitch =
        modKeys.length === 1 && mods.instruction
          ? detectPlanTabSwitchCommand(mods.instruction)
          : null;
      const tabSwitchTarget = isPureIndoorSwitch ? "B" : instructionTabSwitch;
      if (tabSwitchTarget) {
        handleSwitchPlanTab(tabSwitchTarget);
        return true;
      }

      setIsModifying(true);
      setModificationNotice(null);

      try {
        const updated = await modifyDayPlan({
          plan_id: activePlan.plan_id,
          ...mods,
        });
        if (updated.modification_applied === false) {
          if (updated.max_budget !== undefined && updated.max_budget !== activePlan.max_budget) {
            setActivePlan(updated);
          }
          setModificationNotice(updated.voice_summary);
          return false;
        }

        const dateChanged = updated.date !== activePlan.date;
        if (updated.items.length === 0 && !dateChanged) {
          setModificationNotice(t.emptyPlanDescription);
          return false;
        }

        setActivePlan(updated);
        if (dateChanged) setFormState((prev) => ({ ...prev, date: updated.date }));
        if (updated.items.length === 0) setModificationNotice(updated.voice_summary);
        if (activeTab === "B" && (!updated.rain_plan || updated.rain_plan.items.length === 0)) {
          setActiveTab("A");
        }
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
    [
      activePlan,
      activeTab,
      handleSwitchPlanTab,
      setLanguage,
      t.emptyPlanDescription,
      t.errorBackendDescription,
      t.languageSwitchedNotice,
    ]
  );

  const handleReplaceSingleStop = useCallback(
    (order: number, currentEventId: string) => {
      if (activeTab === "B") {
        const nextRainExcluded = Array.from(
          new Set([...excludedRainEventIds, currentEventId])
        );
        setExcludedRainEventIds(nextRainExcluded);
        void handleModifyPlan({
          remove_item_order: order,
          target_variant: "B",
          exclude_event_ids: nextRainExcluded,
        });
        return;
      }
      const nextExcluded = Array.from(
        new Set([...excludedEventIds, currentEventId])
      );
      setExcludedEventIds(nextExcluded);
      void handleModifyPlan({
        remove_item_order: order,
        target_variant: "A",
        exclude_event_ids: nextExcluded,
      });
    },
    [activeTab, excludedEventIds, excludedRainEventIds, handleModifyPlan]
  );

  const handleRejectWholePlan = useCallback(() => {
    if (!activePlan) {
      return;
    }
    void handleModifyPlan({
      different_plan: true,
    });
  }, [activePlan, handleModifyPlan]);

  const displayWeather = activePlan?.weather ?? navWeather;

  return (
    <div className="app-shell">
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
        onOpenProfile={() => setIsProfileOpen(true)}
      />

      <DeskBackdrop>
        {screen === "start" && (
        <StartDeskView
          formState={formState}
          onChangeForm={setFormState}
          onSubmitPlan={() => void submitGeneratePlan()}
          onOpenProfile={() => setIsProfileOpen(true)}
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
          activeTab={activeTab}
          onSelectTab={setActiveTab}
          onUnavailablePlanBClick={handleUnavailablePlanBClick}
          searchedEvents={searchedEvents}
          focusedEventId={focusedEventId}
          onClearFocusedEvent={() => setFocusedEventId(null)}
          modificationNotice={modificationNotice}
          onDismissNotice={() => setModificationNotice(null)}
          onEditDetails={() => {
            setModificationNotice(null);
            setScreen("start");
          }}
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

      <ProfileModal
        isOpen={isProfileOpen}
        onClose={() => setIsProfileOpen(false)}
      />
      </DeskBackdrop>
    </div>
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
