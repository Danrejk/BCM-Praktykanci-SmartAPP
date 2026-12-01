import { Clock, MapPin, NotebookPen, SlidersHorizontal } from "lucide-react";
import { useUiPreferences } from "../../context/UiPreferencesContext";
import type { NotepadFormState } from "../landing/CompactNotepad";

export interface RightToolStripProps {
  isDrawerOpen: boolean;
  onToggleDrawer: () => void;
  formState: NotepadFormState;
<<<<<<< HEAD
=======
  voiceStatus: string;
  voiceIsSpeaking: boolean;
  voiceTranscript: TranscriptEntry[];
  voiceError: string | null;
  voiceInputVolume?: number;
  voiceActiveTool?: string | null;
  voiceMicMuted?: boolean;
  voicePushToTalk?: boolean;
  onSetVoiceMicMuted?: (muted: boolean) => void;
  onToggleVoicePushToTalk?: (enabled: boolean) => void;
  onOpenVoiceDevTools?: () => void;
  onStartVoice: () => void;
  onStopVoice: () => void;
>>>>>>> 1e092b9 (feat(voice): fix mic leak, sync screen context, expose full action transcript & Voice DevTools)
}

export function RightToolStrip({
  isDrawerOpen,
  onToggleDrawer,
  formState,
<<<<<<< HEAD
=======
  voiceStatus,
  voiceIsSpeaking,
  voiceTranscript,
  voiceError,
  voiceInputVolume,
  voiceActiveTool,
  voiceMicMuted,
  voicePushToTalk,
  onSetVoiceMicMuted,
  onToggleVoicePushToTalk,
  onOpenVoiceDevTools,
  onStartVoice,
  onStopVoice,
>>>>>>> 1e092b9 (feat(voice): fix mic leak, sync screen context, expose full action transcript & Voice DevTools)
}: RightToolStripProps) {
  const { t, highContrast } = useUiPreferences();

  return (
    <aside
      aria-label={t.stripNotepadTitle}
      className={`h-full min-h-0 flex flex-col justify-between gap-3 p-2.5 border-l ${
        highContrast
          ? "bg-slate-950 border-l-2 border-white"
          : "bg-[#2f1d12]/90 border-[#6b482e]"
      }`}
    >
      {/* Top Half: Tactile Notepad Trigger -> Slides EditPlanDrawer over right map edge */}
      <section
        className={`rounded-lg p-3 flex flex-col justify-between border shrink-0 notepad-ruled ${
          highContrast
            ? "bg-white text-black border-2 border-black"
            : "bg-desk-paper text-desk-ink border-desk-border shadow-paper"
        }`}
      >
        <div>
          <div className="flex items-center gap-1.5 border-b border-desk-border pb-1.5">
            <NotebookPen
              className="h-4 w-4 text-desk-accent shrink-0"
              aria-hidden="true"
            />
            <h2 className="font-serif font-bold text-sm text-desk-ink truncate">
              {t.stripNotepadTitle}
            </h2>
          </div>
          <p className="text-[11px] text-desk-inkMuted mt-1 leading-snug">
            {t.stripNotepadSubtitle}
          </p>

          {/* Current Preferences Snapshot */}
          <div className="mt-2.5 space-y-1 text-[11px] text-desk-ink">
            <div className="flex items-center gap-1 truncate">
              <MapPin
                className="h-3 w-3 text-desk-stamp shrink-0"
                aria-hidden="true"
              />
              <span className="truncate font-semibold">
                {formState.originDistrict}
              </span>
            </div>
            <div className="flex items-center gap-1 font-mono">
              <Clock
                className="h-3 w-3 text-desk-accent shrink-0"
                aria-hidden="true"
              />
              <span>
                {formState.startTime}–{formState.endTime}
              </span>
            </div>
          </div>
        </div>

        <button
          type="button"
          aria-expanded={isDrawerOpen}
          onClick={onToggleDrawer}
          className={`mt-3 w-full py-2 px-2 rounded-md text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors ${
            isDrawerOpen
              ? "bg-slate-800 hover:bg-slate-900 text-white"
              : "bg-desk-stamp hover:opacity-90 text-white"
          }`}
        >
          <SlidersHorizontal className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>
            {isDrawerOpen
              ? t.stripNotepadCloseButton
              : t.stripNotepadOpenButton}
          </span>
        </button>
      </section>

<<<<<<< HEAD
=======
      {/* Bottom Half: Corded Handset with Live Captions */}
      <div className="flex-1 min-h-0">
        <CordedPhone
          variant="strip-compact"
          status={voiceStatus}
          isSpeaking={voiceIsSpeaking}
          transcript={voiceTranscript}
          error={voiceError}
          inputVolume={voiceInputVolume}
          activeTool={voiceActiveTool}
          micMuted={voiceMicMuted}
          pushToTalk={voicePushToTalk}
          onSetMicMuted={onSetVoiceMicMuted}
          onTogglePushToTalk={onToggleVoicePushToTalk}
          onOpenDevTools={onOpenVoiceDevTools}
          onStart={onStartVoice}
          onStop={onStopVoice}
        />
      </div>
>>>>>>> 1e092b9 (feat(voice): fix mic leak, sync screen context, expose full action transcript & Voice DevTools)
    </aside>
  );
}
