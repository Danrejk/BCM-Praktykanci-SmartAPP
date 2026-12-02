import type { TranscriptEntry } from "../../hooks/useVoiceAssistant";
import { CordedPhone } from "../shared/CordedPhone";
import { CompactNotepad, isTimeWindowValid, type NotepadFormState } from "./CompactNotepad";
import "./StartDeskView.css";

export interface StartDeskViewProps {
  formState: NotepadFormState;
  onChangeForm: (updater: (prev: NotepadFormState) => NotepadFormState) => void;
  onSubmitPlan: () => void;
  onOpenProfile?: () => void;
  isSubmitting: boolean;
  voiceFilledBanner: boolean;
  highlightedFields: ReadonlySet<string>;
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
}

export function StartDeskView({
  formState,
  onChangeForm,
  onSubmitPlan,
  onOpenProfile,
  isSubmitting,
  voiceFilledBanner,
  highlightedFields,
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
}: StartDeskViewProps) {
  return (
    <main className="flex-1 min-h-0 min-w-0 flex items-center justify-center gap-8 z-10">
      <CompactNotepad
        formState={formState}
        onChange={onChangeForm}
        onSubmit={onSubmitPlan}
        onOpenProfile={onOpenProfile}
        isSubmitting={isSubmitting}
        voiceFilledBanner={voiceFilledBanner}
        highlightedFields={highlightedFields}
      />

      <CordedPhone
        variant="desk-large"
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
        canSubmitPlan={isTimeWindowValid(formState.startTime, formState.endTime)}
        isPlanSubmitting={isSubmitting}
        onOpenDevTools={onOpenVoiceDevTools}
        onStart={onStartVoice}
        onStop={onStopVoice}
      />
    </main>
  );
}
