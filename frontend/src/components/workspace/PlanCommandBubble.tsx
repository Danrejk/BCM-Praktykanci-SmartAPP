import { useEffect, useRef } from "react";
import { AudioLines, Mic, MicOff } from "lucide-react";
import { useUiPreferences } from "../../context/UiPreferencesContext";
import type { TranscriptEntry } from "../../hooks/useVoiceAssistant";
import { WorkspaceHandset } from "../shared/CordedPhone";

interface PlanCommandBubbleProps {
  status: string;
  isSpeaking: boolean;
  transcript: TranscriptEntry[];
  error: string | null;
  inputVolume?: number;
  micMuted?: boolean;
  pushToTalk?: boolean;
  onSetMicMuted?: (muted: boolean) => void;
  onTogglePushToTalk?: (enabled: boolean) => void;
  onStart: () => void;
  onStop: () => void;
}

export function PlanCommandBubble({
  status,
  isSpeaking,
  transcript,
  error,
  inputVolume = 0,
  micMuted = true,
  pushToTalk = true,
  onSetMicMuted,
  onTogglePushToTalk,
  onStart,
  onStop,
}: PlanCommandBubbleProps) {
  const { t, highContrast } = useUiPreferences();
  const handsetRef = useRef<HTMLButtonElement>(null);
  const transcriptRef = useRef<HTMLDivElement>(null);
  const isConnected = status === "connected";
  const isTransitioning = status === "connecting" || status === "disconnecting";
  const handsetLabel = isConnected ? t.stopMicrophone : t.startWorkspaceConversation;
  const messages = transcript.filter((entry) => entry.role !== "action");
  const latestMessage = messages[messages.length - 1];
  const statusText = isSpeaking ? t.phoneSpeaking : t.phoneListening;
  const handleTalkStart = () => onSetMicMuted?.(false);
  const handleTalkEnd = () => onSetMicMuted?.(true);

  useEffect(() => {
    const log = transcriptRef.current;
    if (log) log.scrollTop = log.scrollHeight;
  }, [latestMessage]);

  useEffect(() => {
    if (!isConnected || !pushToTalk || !onSetMicMuted) return;
    const shouldKeepSpace = (target: EventTarget | null) =>
      target instanceof HTMLElement &&
      (target === handsetRef.current ||
        ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName) ||
        target.isContentEditable);
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.code !== "Space" || event.repeat || shouldKeepSpace(event.target)) return;
      event.preventDefault();
      onSetMicMuted(false);
    };
    const onKeyUp = (event: KeyboardEvent) => {
      if (event.code !== "Space" || shouldKeepSpace(event.target)) return;
      event.preventDefault();
      onSetMicMuted(true);
    };
    const muteOnBlur = () => onSetMicMuted(true);
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", muteOnBlur);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", muteOnBlur);
    };
  }, [isConnected, pushToTalk, onSetMicMuted]);

  return (
    <section
      aria-label={t.phoneTitleWorkspace}
      className="flex min-w-0 flex-1 items-center gap-3"
    >
      <button
        ref={handsetRef}
        type="button"
        aria-label={handsetLabel}
        title={handsetLabel}
        disabled={isTransitioning}
        onClick={isConnected ? onStop : onStart}
        className="shrink-0 rounded-lg transition-[filter] enabled:hover:brightness-125 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white disabled:opacity-60"
      >
        <WorkspaceHandset isConnected={isConnected} />
      </button>
      <div className="min-w-0 flex-1">
        <div
          className={`relative rounded-xl border p-2.5 before:absolute before:-left-1.5 before:top-1/2 before:h-3 before:w-3 before:-translate-y-1/2 before:rotate-45 before:border-b before:border-l before:border-inherit before:bg-inherit ${
            highContrast
              ? "border-black bg-white text-black"
              : "border-desk-border bg-desk-paper text-desk-ink shadow-paper"
          }`}
        >
          <div
            ref={transcriptRef}
            role="log"
            aria-label={t.liveCaptionsLabel}
            tabIndex={0}
            className="relative h-16 space-y-1.5 overflow-y-auto whitespace-pre-wrap break-words pr-1 text-xs leading-snug desk-scroll"
          >
            {messages.length === 0 ? (
              <p className="text-desk-inkMuted">
                {isConnected || isTransitioning ? t.liveCaptionsEmpty : t.workspaceConversationEmpty}
              </p>
            ) : (
              messages.map((entry, index) => (
                <p key={`${entry.timestamp}-${index}`}>
                  <strong>{entry.role === "user" ? t.speakerUser : t.speakerAgent}:</strong>{" "}
                  {entry.message}
                </p>
              ))
            )}
          </div>
        </div>
        {error && <p role="alert" className="mt-1 rounded bg-red-50 px-2 py-1 text-xs text-red-900">{error}</p>}
        <div className="mt-1 flex flex-wrap items-center justify-end gap-2 text-white">
          <span role="status" className="mr-auto min-w-0 text-xs">
            {isTransitioning ? t.phoneConnecting : isConnected ? statusText : ""}
          </span>
          {isConnected && onSetMicMuted && (
            <>
              {pushToTalk ? (
                <button
                  type="button"
                  aria-label={micMuted ? "Przytrzymaj, aby mówić" : "Mówisz, puść aby wysłać"}
                  onPointerDown={(event) => {
                    event.currentTarget.setPointerCapture(event.pointerId);
                    handleTalkStart();
                  }}
                  onPointerUp={handleTalkEnd}
                  onPointerCancel={handleTalkEnd}
                  onLostPointerCapture={handleTalkEnd}
                  className={`flex items-center gap-1 rounded-md p-2 text-xs text-white ${
                    micMuted ? "bg-emerald-700" : "bg-red-600 animate-pulse"
                  }`}
                >
                  {micMuted ? <Mic className="h-4 w-4" /> : <AudioLines className="h-4 w-4" />}
                  {micMuted ? "Przytrzymaj i mów" : "Puść, aby wysłać"}
                </button>
              ) : (
                <button
                  type="button"
                  aria-label={micMuted ? "Włącz mikrofon" : "Wycisz mikrofon"}
                  onClick={() => onSetMicMuted(!micMuted)}
                  className="rounded-md bg-desk-stamp p-2 text-white"
                >
                  {micMuted ? <Mic className="h-4 w-4" /> : <MicOff className="h-4 w-4" />}
                </button>
              )}
              {onTogglePushToTalk && (
                <label className="flex items-center gap-1 text-[10px]">
                  <input type="checkbox" checked={pushToTalk} onChange={(event) => onTogglePushToTalk(event.target.checked)} />
                  PTT
                </label>
              )}
              <meter min={0} max={1} value={inputVolume} aria-label="Poziom mikrofonu" className="w-12" />
            </>
          )}
        </div>
      </div>
    </section>
  );
}
