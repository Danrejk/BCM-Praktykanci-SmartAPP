import { useEffect, useRef, useState, type FormEvent } from "react";
import { Loader2, Mic, MicOff, Send } from "lucide-react";
import { useUiPreferences } from "../../context/UiPreferencesContext";
import type { TranscriptEntry } from "../../hooks/useVoiceAssistant";
import { WorkspaceHandset } from "../shared/CordedPhone";

interface PlanCommandBubbleProps {
  status: string;
  isSpeaking: boolean;
  transcript: TranscriptEntry[];
  error: string | null;
  isModifying: boolean;
  onStart: () => void;
  onStop: () => void;
  onSubmitInstruction: (instruction: string) => Promise<boolean>;
}

export function PlanCommandBubble({
  status,
  isSpeaking,
  transcript,
  error,
  isModifying,
  onStart,
  onStop,
  onSubmitInstruction,
}: PlanCommandBubbleProps) {
  const { t, highContrast } = useUiPreferences();
  const [instruction, setInstruction] = useState("");
  const spaceStartedConversation = useRef(false);
  const spaceReleasedBeforeConnect = useRef(false);
  const isConnected = status === "connected";
  const isTransitioning = status === "connecting" || status === "disconnecting";
  const microphoneLabel = isConnected ? t.stopMicrophone : t.startMicrophone;
  const latestMessage = transcript[transcript.length - 1];
  const MicrophoneIcon = isTransitioning ? Loader2 : isConnected ? MicOff : Mic;
  const statusText = isSpeaking ? t.phoneSpeaking : t.phoneListening;

  useEffect(() => {
    const isTextEntry = (target: EventTarget | null) =>
      target instanceof HTMLElement &&
      (["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName) ||
        target.isContentEditable);
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.code !== "Space" || event.repeat || isTextEntry(event.target)) return;
      event.preventDefault();
      if (isConnected || isTransitioning || spaceStartedConversation.current) return;
      spaceStartedConversation.current = true;
      spaceReleasedBeforeConnect.current = false;
      void Promise.resolve(onStart()).then(() => {
        if (spaceReleasedBeforeConnect.current) onStop();
      });
    };
    const onKeyUp = (event: KeyboardEvent) => {
      if (event.code !== "Space" || isTextEntry(event.target)) return;
      if (!spaceStartedConversation.current) return;
      event.preventDefault();
      spaceStartedConversation.current = false;
      if (isConnected) onStop();
      else spaceReleasedBeforeConnect.current = true;
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
    };
  }, [isConnected, isTransitioning, onStart, onStop]);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const command = instruction.trim();
    if (!command || isModifying) {
      return;
    }
    if (await onSubmitInstruction(command)) {
      setInstruction((current) => current === instruction ? "" : current);
    }
  };

  return (
    <section
      aria-label={t.phoneTitleWorkspace}
      className="flex shrink-0 items-center gap-3 px-3 pt-3"
    >
      <WorkspaceHandset isConnected={isConnected} />
      <form
        onSubmit={handleSubmit}
        className={`relative min-w-0 flex-1 rounded-xl border p-2.5 before:absolute before:-left-1.5 before:top-1/2 before:h-3 before:w-3 before:-translate-y-1/2 before:rotate-45 before:border-b before:border-l before:border-inherit before:bg-inherit ${
          highContrast
            ? "border-black bg-white text-black"
            : "border-desk-border bg-desk-paper text-desk-ink shadow-paper"
        }`}
      >
        <label htmlFor="plan-command-bubble" className="sr-only">
          {t.planChangePrompt}
        </label>
        <textarea
          id="plan-command-bubble"
          rows={2}
          value={instruction}
          onChange={(event) => setInstruction(event.target.value)}
          placeholder={t.planChangePrompt}
          className="relative block w-full resize-none rounded-md border border-desk-border bg-white px-2 py-1 text-sm text-desk-ink"
        />
        {latestMessage && (
          <div role="log" aria-label={t.liveCaptionsLabel} className="mt-1 max-h-14 overflow-auto break-words text-xs">
            <strong>{latestMessage.role === "user" ? t.speakerUser : t.speakerAgent}</strong>{" "}
            {latestMessage.message}
          </div>
        )}
        {error && <p role="alert" className="mt-1 text-xs text-red-900">{error}</p>}
        <div className="mt-1 flex items-center justify-end gap-2">
          <span role="status" className="mr-auto min-w-0 text-xs">
            {isTransitioning ? t.phoneConnecting : isConnected ? statusText : ""}
          </span>
          <button
            type="submit"
            aria-label={t.sendPlanChange}
            title={t.sendPlanChange}
            disabled={isModifying || !instruction.trim()}
            className="rounded-md bg-desk-stamp p-2 text-white disabled:opacity-50"
          >
            <Send className="h-4 w-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            aria-label={microphoneLabel}
            title={microphoneLabel}
            disabled={isTransitioning}
            onClick={isConnected ? onStop : onStart}
            className={`rounded-md p-2 text-white disabled:opacity-60 ${
              isConnected ? "bg-slate-800" : "bg-desk-accent hover:bg-desk-accentHover"
            }`}
          >
            <MicrophoneIcon className={`h-4 w-4 ${isTransitioning ? "animate-spin" : ""}`} aria-hidden="true" />
          </button>
        </div>
      </form>
    </section>
  );
}
