import type { TranscriptEntry } from "../../hooks/useVoiceAssistant";
import { CordedPhone } from "../shared/CordedPhone";
import { CompactNotepad, type NotepadFormState } from "./CompactNotepad";

export interface StartDeskViewProps {
  formState: NotepadFormState;
  onChangeForm: (updater: (prev: NotepadFormState) => NotepadFormState) => void;
  onSubmitPlan: () => void;
  isSubmitting: boolean;
  voiceFilledBanner: boolean;
  highlightedFields: ReadonlySet<string>;
  voiceStatus: string;
  voiceIsSpeaking: boolean;
  voiceTranscript: TranscriptEntry[];
  voiceError: string | null;
  voiceInputVolume?: number;
  voiceActiveTool?: string | null;
  onOpenVoiceDevTools?: () => void;
  onStartVoice: () => void;
  onStopVoice: () => void;
}

export function StartDeskView({
  formState,
  onChangeForm,
  onSubmitPlan,
  isSubmitting,
  voiceFilledBanner,
  highlightedFields,
  voiceStatus,
  voiceIsSpeaking,
  voiceTranscript,
  voiceError,
  voiceInputVolume,
  voiceActiveTool,
  onOpenVoiceDevTools,
  onStartVoice,
  onStopVoice,
}: StartDeskViewProps) {
  return (
    <main className="flex-1 min-h-0 flex items-center justify-center gap-8 px-8 py-5 overflow-hidden z-10">
      <CompactNotepad
        formState={formState}
        onChange={onChangeForm}
        onSubmit={onSubmitPlan}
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
        onOpenDevTools={onOpenVoiceDevTools}
        onStart={onStartVoice}
        onStop={onStopVoice}
      />
    </main>
  );
}
