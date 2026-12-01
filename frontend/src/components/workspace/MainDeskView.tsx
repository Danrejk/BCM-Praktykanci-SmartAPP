import { useEffect, useMemo, useState } from "react";
import { AlertCircle, X } from "lucide-react";
import { useUiPreferences } from "../../context/UiPreferencesContext";
import type { TranscriptEntry } from "../../hooks/useVoiceAssistant";
import type { DayPlanResponse, Event } from "../../types/api";
import type { NotepadFormState } from "../landing/CompactNotepad";
import { DeskMap } from "./DeskMap";
import { EditPlanDrawer, type QuickModifyPayload } from "./EditPlanDrawer";
import { EventDetailSheet } from "./EventDetailSheet";
import { PlanCommandBubble } from "./PlanCommandBubble";
import {
  PostcardColumn,
  type PlanTabVariant,
  type ResolvedPlanStop,
} from "./PostcardColumn";
import { PlanNotepadButton } from "./PlanNotepadButton";

export interface MainDeskViewProps {
  plan: DayPlanResponse;
  searchedEvents: Event[];
  focusedEventId: string | null;
  onClearFocusedEvent: () => void;
  modificationNotice: string | null;
  onDismissNotice: () => void;
  formState: NotepadFormState;
  onChangeForm: (updater: (prev: NotepadFormState) => NotepadFormState) => void;
  onRecalculateBasePlan: () => void;
  onOpenProfile?: () => void;
  onModifyPlan: (mods: QuickModifyPayload) => Promise<boolean>;
  onReplaceStop: (order: number, currentEventId: string) => void;
  onRequestAnotherPlan: () => void;
  isModifying: boolean;
  voiceStatus: string;
  voiceIsSpeaking: boolean;
  voiceTranscript: TranscriptEntry[];
  voiceError: string | null;
  voiceInputVolume?: number;
  voiceMicMuted?: boolean;
  voicePushToTalk?: boolean;
  onSetVoiceMicMuted?: (muted: boolean) => void;
  onToggleVoicePushToTalk?: (enabled: boolean) => void;
  onStartVoice: () => void;
  onStopVoice: () => void;
}

export function MainDeskView({
  plan,
  searchedEvents,
  focusedEventId,
  onClearFocusedEvent,
  modificationNotice,
  onDismissNotice,
  formState,
  onChangeForm,
  onRecalculateBasePlan,
  onOpenProfile,
  onModifyPlan,
  onReplaceStop,
  onRequestAnotherPlan,
  isModifying,
  voiceStatus,
  voiceIsSpeaking,
  voiceTranscript,
  voiceError,
  voiceInputVolume,
  voiceMicMuted,
  voicePushToTalk,
  onSetVoiceMicMuted,
  onToggleVoicePushToTalk,
  onStartVoice,
  onStopVoice,
}: MainDeskViewProps) {
  const { highContrast } = useUiPreferences();
  const [activeTab, setActiveTab] = useState<PlanTabVariant>("A");
  const [manualBackupOrders, setManualBackupOrders] = useState<
    ReadonlySet<number>
  >(new Set());
  const [selectedOrder, setSelectedOrder] = useState<number | null>(null);
  const [modalOriginRect, setModalOriginRect] = useState<DOMRect | null>(null);
  const [standaloneFocusedEvent, setStandaloneFocusedEvent] =
    useState<Event | null>(null);
  const [isDrawerOpen, setIsDrawerOpen] = useState<boolean>(false);

  // Reset per-card overrides when a brand-new plan arrives
  useEffect(() => {
    setManualBackupOrders(new Set());
    setSelectedOrder(null);
    setModalOriginRect(null);
    setStandaloneFocusedEvent(null);
  }, [plan.plan_id]);

  const resolvedStops: ResolvedPlanStop[] = useMemo(
    () =>
      plan.items.map((item) => {
        const hasBackup = item.backup_indoor_event !== null;
        const defaultUseBackup =
          activeTab === "B" && hasBackup && item.event.is_indoor !== true;
        const toggled = manualBackupOrders.has(item.order);
        const isUsingRainBackup = hasBackup
          ? toggled
            ? !defaultUseBackup
            : defaultUseBackup
          : false;

        const displayedEvent =
          isUsingRainBackup && item.backup_indoor_event
            ? item.backup_indoor_event
            : item.event;

        return {
          item: isUsingRainBackup && item.backup_return_leg ? {
            ...item,
            scheduled_start: displayedEvent.start_time.slice(11, 16),
            scheduled_end_est: item.backup_return_leg.departure_time,
          } : item,
          displayedEvent,
          isUsingRainBackup,
        };
      }),
    [plan.items, activeTab, manualBackupOrders]
  );
  const lastStop = resolvedStops.at(-1);
  const returnLeg = lastStop?.isUsingRainBackup
    ? lastStop.item.backup_return_leg
    : plan.return_leg;

  // Handle voice agent `focus_on_event(event_id)` -> select stop & open detail card on map
  useEffect(() => {
    if (!focusedEventId) {
      return;
    }

    const currentResolved = resolvedStops.find(
      (s) => s.displayedEvent.id === focusedEventId
    );
    if (currentResolved) {
      setStandaloneFocusedEvent(null);
      setSelectedOrder(currentResolved.item.order);
      onClearFocusedEvent();
      return;
    }

    const primaryMatch = plan.items.find(
      (item) => item.event.id === focusedEventId
    );
    if (primaryMatch) {
      setStandaloneFocusedEvent(null);
      setSelectedOrder(primaryMatch.order);
      onClearFocusedEvent();
      return;
    }

    const backupMatch = plan.items.find(
      (item) => item.backup_indoor_event?.id === focusedEventId
    );
    if (backupMatch) {
      setStandaloneFocusedEvent(null);
      setManualBackupOrders((prev) => {
        const next = new Set(prev);
        const defaultUseBackup =
          activeTab === "B" && backupMatch.event.is_indoor !== true;
        if (!defaultUseBackup) {
          next.add(backupMatch.order);
        } else {
          next.delete(backupMatch.order);
        }
        return next;
      });
      setSelectedOrder(backupMatch.order);
      onClearFocusedEvent();
      return;
    }

    const searchedMatch = searchedEvents.find((ev) => ev.id === focusedEventId);
    if (searchedMatch) {
      setSelectedOrder(null);
      setStandaloneFocusedEvent(searchedMatch);
      onClearFocusedEvent();
    }
  }, [
    focusedEventId,
    resolvedStops,
    plan.items,
    searchedEvents,
    activeTab,
    onClearFocusedEvent,
  ]);

  const selectedStop: ResolvedPlanStop | null = useMemo(() => {
    if (standaloneFocusedEvent) {
      return {
        item: {
          order: 0,
          scheduled_start: standaloneFocusedEvent.start_time.slice(11, 16) || "--:--",
          scheduled_end_est:
            standaloneFocusedEvent.end_time?.slice(11, 16) || "--:--",
          event: standaloneFocusedEvent,
          transit_from_prev: null,
          break_before_min: 0,
          backup_indoor_event: null,
        },
        displayedEvent: standaloneFocusedEvent,
        isUsingRainBackup: false,
      };
    }
    if (selectedOrder !== null) {
      return resolvedStops.find((s) => s.item.order === selectedOrder) ?? null;
    }
    return null;
  }, [standaloneFocusedEvent, selectedOrder, resolvedStops]);

  const handleToggleStopBackup = (order: number) => {
    setManualBackupOrders((prev) => {
      const next = new Set(prev);
      if (next.has(order)) {
        next.delete(order);
      } else {
        next.add(order);
      }
      return next;
    });
  };

  return (
    <main className="z-10 mx-auto grid min-h-0 w-[88%] max-w-[1180px] flex-1 grid-cols-[1fr_2fr] gap-3 overflow-hidden px-3">
      <PostcardColumn
        plan={plan}
        resolvedStops={resolvedStops}
        returnLeg={returnLeg}
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        selectedOrder={selectedOrder}
        onSelectStop={(order, originRect) => {
          setStandaloneFocusedEvent(null);
          setModalOriginRect(originRect ?? null);
          setSelectedOrder(order);
        }}
        onReplaceStop={onReplaceStop}
        onToggleStopBackup={handleToggleStopBackup}
        onRequestAnotherPlan={onRequestAnotherPlan}
        onRequestFullIndoorPlan={() => onModifyPlan({ indoor_only: true })}
        isModifying={isModifying}
      />

      <div className="flex h-full min-h-0 min-w-0 flex-col">
        <div className="flex shrink-0 items-center gap-2 pt-3">
          <PlanNotepadButton
            isDrawerOpen={isDrawerOpen}
            onToggleDrawer={() => setIsDrawerOpen((prev) => !prev)}
            formState={formState}
          />
          <PlanCommandBubble
            status={voiceStatus}
            isSpeaking={voiceIsSpeaking}
            transcript={voiceTranscript}
            error={voiceError}
            inputVolume={voiceInputVolume}
            micMuted={voiceMicMuted}
            pushToTalk={voicePushToTalk}
            onSetMicMuted={onSetVoiceMicMuted}
            onTogglePushToTalk={onToggleVoicePushToTalk}
            onStart={onStartVoice}
            onStop={onStopVoice}
          />
        </div>
        <div className="relative min-h-0 flex-1 overflow-hidden">
          {modificationNotice && (
            <div
              role="alert"
              className={`absolute top-16 left-1/2 -translate-x-1/2 z-[1200] max-w-lg rounded-lg px-4 py-2.5 text-xs font-semibold flex items-center gap-2.5 border shadow-lg ${
                highContrast
                  ? "bg-amber-200 text-black border-2 border-black"
                  : "bg-amber-50 text-amber-950 border-amber-400"
              }`}
            >
              <AlertCircle className="h-4 w-4 shrink-0 text-amber-800" aria-hidden="true" />
              <span>{modificationNotice}</span>
              <button
                type="button"
                onClick={onDismissNotice}
                aria-label="Zamknij komunikat"
                className="p-0.5 rounded hover:bg-amber-200/60"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          )}

          <DeskMap
            plan={plan}
            resolvedStops={resolvedStops}
            returnLeg={returnLeg}
            activeTab={activeTab}
            selectedOrder={selectedOrder}
            onSelectStop={(order) => {
              setStandaloneFocusedEvent(null);
              setModalOriginRect(null);
              setSelectedOrder(order);
            }}
            onModifyPlan={onModifyPlan}
            isModifying={isModifying}
          />

          {selectedStop && (
            <EventDetailSheet
              stop={selectedStop}
              originRect={modalOriginRect}
              onClose={() => {
                setSelectedOrder(null);
                setModalOriginRect(null);
                setStandaloneFocusedEvent(null);
              }}
              onToggleRainBackup={() => {
                if (selectedStop.item.order > 0) {
                  handleToggleStopBackup(selectedStop.item.order);
                }
              }}
            />
          )}

          <EditPlanDrawer
            isOpen={isDrawerOpen}
            onClose={() => setIsDrawerOpen(false)}
            onQuickModify={(mods) => {
              onModifyPlan(mods);
              setIsDrawerOpen(false);
            }}
            formState={formState}
            onChangeForm={onChangeForm}
            onRecalculateBasePlan={() => {
              onRecalculateBasePlan();
              setIsDrawerOpen(false);
            }}
            onOpenProfile={onOpenProfile}
            isModifying={isModifying}
          />
        </div>
      </div>
    </main>
  );
}
