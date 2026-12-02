import { useEffect, useRef } from "react";
import {
  AlertCircle,
  AudioLines,
  Captions,
  Cog,
  Loader2,
  Mic,
  MicOff,
  PhoneCall,
  PhoneOff,
  Stamp,
  Wrench,
} from "lucide-react";
import { useUiPreferences } from "../../context/UiPreferencesContext";
import type { TranscriptEntry } from "../../hooks/useVoiceAssistant";

export interface CordedPhoneProps {
  variant: "desk-large" | "strip-compact";
  status: string;
  isSpeaking: boolean;
  transcript: TranscriptEntry[];
  error: string | null;
  inputVolume?: number;
  activeTool?: string | null;
  micMuted?: boolean;
  pushToTalk?: boolean;
  onSetMicMuted?: (muted: boolean) => void;
  onTogglePushToTalk?: (enabled: boolean) => void;
  onOpenDevTools?: () => void;
  canSubmitPlan?: boolean;
  isPlanSubmitting?: boolean;
  onStart: () => void;
  onStop: () => void;
}

export function CordedPhone({
  variant,
  status,
  isSpeaking,
  transcript,
  error,
  inputVolume = 0,
  activeTool = null,
  micMuted = false,
  pushToTalk = true,
  onSetMicMuted,
  onTogglePushToTalk,
  onOpenDevTools,
  canSubmitPlan = true,
  isPlanSubmitting = false,
  onStart,
  onStop,
}: CordedPhoneProps) {
  const { t, highContrast } = useUiPreferences();
  const captionsEndRef = useRef<HTMLDivElement | null>(null);

  const isConnected = status === "connected";
  const isConnecting = status === "connecting" || status === "disconnecting";

  useEffect(() => {
    if (
      captionsEndRef.current &&
      typeof captionsEndRef.current.scrollIntoView === "function"
    ) {
      captionsEndRef.current.scrollIntoView({ behavior: "smooth" });
    }
  }, [transcript.length]);

  useEffect(() => {
    if (!isConnected || !pushToTalk || !onSetMicMuted) return;

    const isTextTarget = (target: EventTarget | null) => {
      if (!(target instanceof HTMLElement)) return false;
      const tag = target.tagName;
      return (
        tag === "INPUT" ||
        tag === "TEXTAREA" ||
        tag === "SELECT" ||
        target.isContentEditable
      );
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === "Space" && !e.repeat && !isTextTarget(e.target)) {
        e.preventDefault();
        onSetMicMuted(false);
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === "Space" && !isTextTarget(e.target)) {
        e.preventDefault();
        onSetMicMuted(true);
      }
    };

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    const mute = () => onSetMicMuted(true);
    window.addEventListener("blur", mute);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", mute);
    };
  }, [isConnected, pushToTalk, onSetMicMuted]);

  const micPercent = Math.min(100, Math.round(inputVolume * 100));

  const statusText = isConnecting
    ? t.phoneConnecting
    : isConnected
      ? activeTool
        ? `Wykonuję: ${activeTool}...`
        : isSpeaking
          ? t.phoneSpeaking
          : micMuted
            ? pushToTalk
              ? t.phoneHoldToTalkSpace
              : t.phoneMicMuted
            : t.phoneListening
      : variant === "desk-large"
        ? t.phoneIdleHintStart
        : t.phoneIdleHintWorkspace;

  if (variant === "strip-compact") {
    return (
      <section
        aria-label={t.phoneTitleWorkspace}
        className={`flex flex-col justify-between h-full min-h-0 p-2.5 rounded-lg border relative overflow-y-auto desk-scroll ${
          highContrast
            ? "bg-white text-black border-2 border-black"
            : "bg-desk-paper border-desk-border shadow-paper"
        }`}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-1.5 border-b border-desk-border pb-1.5 shrink-0">
          <div className="min-w-0">
            <h2 className="font-serif font-bold text-xs text-desk-ink truncate">
              {t.phoneTitleWorkspace}
            </h2>
            <p className="text-[11px] text-desk-inkMuted leading-tight line-clamp-2">
              {t.phoneSubtitleWorkspace}
            </p>
          </div>
          {onOpenDevTools && (
            <button
              type="button"
              onClick={onOpenDevTools}
              title="Otwórz Voice DevTools"
              aria-label="Otwórz Voice DevTools"
              className="p-1 rounded border border-desk-border text-desk-inkMuted hover:text-desk-ink hover:bg-desk-paperAged shrink-0"
            >
              <Wrench className="h-3 w-3" aria-hidden="true" />
            </button>
          )}
        </div>

        {/* SVG Handset + Coiled Cord Illustration */}
        <div className="flex flex-col items-center justify-center my-1 shrink-0">
          <svg
            viewBox="0 0 140 88"
            className="w-24 h-14 shrink-0"
            aria-hidden="true"
          >
            {/* Cradle Base */}
            <rect
              x="28"
              y="46"
              width="84"
              height="24"
              rx="6"
              fill={highContrast ? "#000000" : "#2b1d16"}
            />
            <rect
              x="38"
              y="38"
              width="14"
              height="10"
              rx="2"
              fill={highContrast ? "#000000" : "#8b6935"}
            />
            <rect
              x="88"
              y="38"
              width="14"
              height="10"
              rx="2"
              fill={highContrast ? "#000000" : "#8b6935"}
            />

            {/* Handset (lifted when connected) */}
            <g
              transform={
                isConnected
                  ? "translate(0, -12) rotate(-7 70 28)"
                  : "translate(0, 0)"
              }
            >
              <path
                d="M24 28 C24 14, 116 14, 116 28 L108 38 C100 34, 92 34, 88 28 L52 28 C48 34, 40 34, 32 38 Z"
                fill={
                  isConnected
                    ? highContrast
                      ? "#991b1b"
                      : "#9e2a1c"
                    : highContrast
                      ? "#1e293b"
                      : "#3d261c"
                }
              />
            </g>

            {/* Coiled Spring Cord reaching bottom edge */}
            <path
              d="M70 70 C56 72, 84 75, 68 78 C54 81, 86 84, 70 87"
              stroke={highContrast ? "#000000" : "#3a251a"}
              strokeWidth="3.2"
              fill="none"
              strokeLinecap="round"
            />
          </svg>

          {/* Voice Activity Indicator */}
          <div
            className="flex items-center gap-1.5 text-[11px] font-medium text-desk-ink mt-0.5 text-center"
            aria-live="polite"
          >
            {isConnecting ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin text-desk-accent shrink-0" />
            ) : isConnected ? (
              isSpeaking ? (
                <AudioLines className="h-3.5 w-3.5 text-desk-accent animate-pulse shrink-0" />
              ) : (
                <Mic className="h-3.5 w-3.5 text-emerald-700 animate-pulse shrink-0" />
              )
            ) : null}
            <span className="line-clamp-2">{statusText}</span>
          </div>
          {isConnected && (
            <div
              aria-label="Poziom mikrofonu"
              className="w-24 h-1.5 mt-1 rounded-full bg-desk-border/50 overflow-hidden"
            >
              <div
                className="h-full bg-emerald-600 transition-all duration-100"
                style={{ width: `${micPercent}%` }}
              />
            </div>
          )}
        </div>

        {/* Full Scrollable Live Captions & Action Log */}
        <div
          role="log"
          aria-live="polite"
          aria-atomic="false"
          aria-label={t.liveCaptionsLabel}
          className={`rounded border p-1.5 text-[11px] flex-1 min-h-[5.5rem] overflow-y-auto desk-scroll ${
            highContrast
              ? "bg-slate-50 border-black text-black"
              : "bg-desk-paperAged border-desk-border text-desk-ink"
          }`}
        >
          <div className="flex items-center gap-1 font-semibold text-[10px] uppercase tracking-wider text-desk-inkMuted mb-1">
            <Captions className="h-3 w-3 shrink-0" aria-hidden="true" />
            <span>{t.liveCaptionsLabel}</span>
          </div>
          {transcript.length === 0 ? (
            <p className="text-desk-inkMuted italic leading-snug">
              {t.liveCaptionsEmpty}
            </p>
          ) : (
            <div className="space-y-1">
              {transcript.map((entry, idx) =>
                entry.role === "action" ? (
                  <p
                    key={`${entry.timestamp}-${idx}`}
                    className="leading-snug px-1.5 py-0.5 rounded bg-amber-100/80 border border-amber-300 text-amber-950 text-[10px] flex items-center gap-1"
                  >
                    <Cog className="h-2.5 w-2.5 shrink-0" aria-hidden="true" />
                    <span>{entry.message}</span>
                  </p>
                ) : (
                  <p key={`${entry.timestamp}-${idx}`} className="leading-snug">
                    <span className="font-bold">
                      {entry.role === "user" ? t.speakerUser : t.speakerAgent}:{" "}
                    </span>
                    <span>{entry.message}</span>
                  </p>
                )
              )}
              <div ref={captionsEndRef} />
            </div>
          )}
        </div>

        {error && (
          <div
            role="alert"
            className="mt-1 shrink-0 rounded bg-red-50 border border-red-400 p-1.5 text-[10px] text-red-900 flex items-start gap-1"
          >
            <AlertCircle className="h-3.5 w-3.5 shrink-0 mt-0.5" aria-hidden="true" />
            <span className="line-clamp-3">{error}</span>
          </div>
        )}

        {isConnected && onSetMicMuted && (
          <div className="mt-1.5 space-y-1 shrink-0">
            {pushToTalk ? (
              <button
                type="button"
                onPointerDown={() => onSetMicMuted(false)}
                onPointerUp={() => onSetMicMuted(true)}
                onPointerLeave={() => {
                  if (!micMuted) onSetMicMuted(true);
                }}
                onPointerCancel={() => onSetMicMuted(true)}
                className={`w-full py-2 px-2 rounded-md font-semibold text-xs flex items-center justify-center gap-1.5 select-none transition-colors ${
                  micMuted
                    ? "bg-emerald-700 hover:bg-emerald-800 text-white"
                    : "bg-red-600 text-white ring-2 ring-red-300 animate-pulse"
                }`}
              >
                {micMuted ? (
                  <>
                    <Mic className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>{t.phoneHoldToTalkSpace}</span>
                  </>
                ) : (
                  <>
                    <AudioLines className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>{t.phoneReleaseToMute}</span>
                  </>
                )}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => onSetMicMuted(!micMuted)}
                className={`w-full py-1.5 px-2 rounded-md font-semibold text-[11px] flex items-center justify-center gap-1.5 border transition-colors ${
                  micMuted
                    ? "bg-amber-100 border-amber-400 text-amber-950"
                    : "bg-desk-paperAged border-desk-border text-desk-ink hover:bg-white"
                }`}
              >
                {micMuted ? (
                  <>
                    <MicOff className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>{t.phoneUnmuteMic}</span>
                  </>
                ) : (
                  <>
                    <Mic className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>{t.phoneMuteMic}</span>
                  </>
                )}
              </button>
            )}
            {onTogglePushToTalk && (
              <label className="flex items-center justify-between text-[10px] text-desk-inkMuted cursor-pointer px-0.5">
                <span>{t.phonePttLabel}</span>
                <input
                  type="checkbox"
                  checked={pushToTalk}
                  onChange={(e) => onTogglePushToTalk(e.target.checked)}
                  className="accent-desk-accent"
                />
              </label>
            )}
          </div>
        )}

        {/* Pick up / Hang up Action Button */}
        <button
          type="button"
          disabled={isConnecting}
          onClick={isConnected ? onStop : onStart}
          className={`mt-2 w-full shrink-0 py-2 px-2 rounded-md font-semibold text-xs flex items-center justify-center gap-1.5 transition-colors ${
            isConnected
              ? "bg-slate-800 hover:bg-slate-900 text-white"
              : "bg-desk-accent hover:bg-desk-accentHover text-white"
          } disabled:opacity-60`}
        >
          {isConnected ? (
            <>
              <PhoneOff className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{t.phoneHangUp}</span>
            </>
          ) : (
            <>
              <PhoneCall className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{t.phonePickUp}</span>
            </>
          )}
        </button>
      </section>
    );
  }

  // Screen 1: Desk Telephone directly on the wooden desk with a prominent speech bubble
  const showLiveCaptions = isConnected || isConnecting || transcript.length > 0;

  return (
    <aside
      aria-label={t.phoneTitleStart}
      className="start-phone-shell w-[22rem] max-w-full max-h-full shrink-0 flex flex-col items-center gap-3 relative"
    >
      {/* Speech Bubble ("Dymek") pointing down to the telephone */}
      <div
        className={`start-phone-bubble w-full relative rounded-sm border p-4 before:content-[''] before:absolute before:-bottom-2 before:left-10 before:h-4 before:w-4 before:rotate-45 before:border-b before:border-r before:border-inherit before:bg-inherit ${
          highContrast
            ? "bg-white text-black border-2 border-black"
            : "bg-desk-paper text-desk-ink border-desk-border shadow-paper"
        }`}
      >
        {(showLiveCaptions || onOpenDevTools) && <div className="flex items-center justify-between gap-2">
          {showLiveCaptions && <div
            className="flex items-center gap-2 text-xs font-semibold text-desk-ink min-w-0"
            aria-live="polite"
          >
            {isConnecting ? (
              <Loader2 className="h-4 w-4 animate-spin text-desk-accent shrink-0" />
            ) : isConnected ? (
              isSpeaking ? (
                <AudioLines className="h-4 w-4 text-desk-accent animate-pulse shrink-0" />
              ) : (
                <Mic className="h-4 w-4 text-emerald-700 animate-pulse shrink-0" />
              )
            ) : (
              <PhoneCall className="h-3.5 w-3.5 text-desk-accent shrink-0" aria-hidden="true" />
            )}
            <span className="truncate">
              {statusText}
            </span>
          </div>}

          {onOpenDevTools && (
            <button
              type="button"
              onClick={onOpenDevTools}
              title="Otwórz Voice DevTools"
              aria-label="Otwórz Voice DevTools"
              className="p-1 rounded border border-desk-border text-desk-inkMuted hover:text-desk-ink hover:bg-desk-paperAged shrink-0"
            >
              <Wrench className="h-3 w-3" aria-hidden="true" />
            </button>
          )}
        </div>}

        {isConnected && (
          <div
            aria-label="Poziom mikrofonu"
            className="w-full h-1.5 mt-2 rounded-full bg-desk-border/50 overflow-hidden"
          >
            <div
              className="h-full bg-emerald-600 transition-all duration-100"
              style={{ width: `${micPercent}%` }}
            />
          </div>
        )}

        {showLiveCaptions ? (
          <div
            role="log"
            aria-live="polite"
            aria-atomic="false"
            aria-label={t.liveCaptionsLabel}
            className={`mt-2.5 rounded-xl border p-3 text-[13px] leading-relaxed h-[clamp(6.5rem,18vh,11rem)] overflow-y-auto desk-scroll ${
              highContrast
                ? "bg-slate-50 border-2 border-black text-black"
                : "bg-desk-paperAged/75 border-desk-border/80 text-desk-ink"
            }`}
          >
            <div className="flex items-center gap-1.5 font-semibold text-[10px] uppercase tracking-wider text-desk-inkMuted mb-1.5">
              <Captions className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{t.liveCaptionsLabel}</span>
            </div>
            {transcript.length === 0 ? (
              <p className="text-desk-inkMuted italic text-xs">
                {t.liveCaptionsEmpty}
              </p>
            ) : (
              <div className="space-y-2">
                {transcript.map((entry, idx) =>
                  entry.role === "action" ? (
                    <p
                      key={`${entry.timestamp}-${idx}`}
                      className="leading-snug px-2 py-1 rounded bg-amber-100/80 border border-amber-300 text-amber-950 text-[11px] flex items-center gap-1.5"
                    >
                      <Cog className="h-3 w-3 shrink-0" aria-hidden="true" />
                      <span>{entry.message}</span>
                    </p>
                  ) : (
                    <p
                      key={`${entry.timestamp}-${idx}`}
                      className={
                        entry.role === "user"
                          ? "text-desk-inkMuted text-xs leading-snug"
                          : "text-desk-ink font-medium leading-snug"
                      }
                    >
                      <span className="font-bold">
                        {entry.role === "user" ? t.speakerUser : t.speakerAgent}:{" "}
                      </span>
                      <span>{entry.message}</span>
                    </p>
                  )
                )}
                <div ref={captionsEndRef} />
              </div>
            )}
          </div>
        ) : (
          <p className="mt-1.5 text-xs text-desk-inkMuted leading-snug">
            {t.workspaceConversationEmpty}
          </p>
        )}
      </div>

      {/* Classic Desk Telephone sitting directly on the dark wooden desk */}
      <button
        type="button"
        aria-label={isConnected ? t.phoneHangUp : t.phonePickUp}
        aria-pressed={isConnected}
        disabled={isConnecting}
        onClick={() => {
          if (isConnected) onStop();
          else onStart();
        }}
        className="start-phone-art-button py-1"
      >
        <svg
          viewBox="0 0 280 152"
          className="start-phone-illustration w-60 h-32"
          aria-hidden="true"
        >
          <g transform="scale(1 0.76)">
          {/* Solid-bodied 1930s rotary telephone with a ten-hole dial. */}
          <path d="M38 139 C20 143 8 153 15 163 C21 171 38 162 47 153 C57 143 70 149 65 159 C61 166 48 165 44 156 C41 149 54 142 44 137" fill="none" stroke={highContrast ? "#fff" : "#4a2d20"} strokeWidth="6" strokeLinecap="round" />
          <path d="M176 136 C203 137 216 146 222 165 C225 174 218 181 207 181 H162 C151 181 146 174 151 165 C158 148 164 138 176 136Z" fill={highContrast ? "#fff" : "#4a2d20"} />
          <path d="M224 136 C251 137 264 146 270 165 C273 174 266 181 255 181 H210 C199 181 194 174 199 165 C206 148 212 138 224 136Z" fill={highContrast ? "#fff" : "#4a2d20"} />
          <path d="M210 169 C238 174 252 184 248 188 C242 194 218 190 194 180 C172 171 162 163 167 159 C172 155 189 163 210 169Z" fill={highContrast ? "#fff" : "#633327"} />
          <path d="M34 104 Q38 83 63 77 L217 77 Q242 83 246 104 L254 142 Q255 156 238 160 Q140 180 42 160 Q25 156 26 142Z" fill={highContrast ? "#fff" : "#762d2d"} stroke={highContrast ? "#000" : "#4a2d20"} strokeWidth="4" />
          <path d="M53 119 Q58 111 71 109 H208 Q221 111 226 119 L231 139 Q232 145 223 147 Q140 163 57 147 Q48 145 49 139Z" fill={highContrast ? "#fff" : "#9e3e32"} />
          <circle cx="140" cy="131" r="29" fill={highContrast ? "#fff" : "#d2b579"} stroke={highContrast ? "#000" : "#4a2d20"} strokeWidth="4" />
          <circle cx="140" cy="131" r="12" fill={highContrast ? "#000" : "#762d2d"} />
          {Array.from({ length: 10 }, (_, index) => {
            const angle = (index / 10) * Math.PI * 2 - Math.PI / 2;
            const cx = 140 + Math.cos(angle) * 20;
            const cy = 131 + Math.sin(angle) * 20;
            return <circle key={index} cx={cx} cy={cy} r="3" fill={highContrast ? "#000" : "#4a2d20"} />;
          })}
          <rect x="82" y="65" width="13" height="18" rx="4" fill={highContrast ? "#fff" : "#b5842f"} />
          <rect x="185" y="65" width="13" height="18" rx="4" fill={highContrast ? "#fff" : "#b5842f"} />
          <g transform={isConnected ? "translate(0,-18)" : undefined}>
            <path d="M64 70 Q54 66 54 54 L54 46 Q54 36 66 33 Q140 18 214 33 Q226 36 226 46 L226 54 Q226 66 216 70 L199 74 Q188 76 183 64 L179 55 H101 L97 64 Q92 76 81 74Z" fill={highContrast ? "#fff" : "#54212b"} stroke={highContrast ? "#000" : "#40251b"} strokeWidth="4" />
            <path d="M55 45 Q60 28 78 28 H202 Q220 28 225 45 L221 57 Q217 67 204 64 L190 59 Q182 56 181 48 H99 Q98 56 90 59 L76 64 Q63 67 59 57Z" fill={highContrast ? "#fff" : "#71302f"} />
          </g>
          </g>
        </svg>
      </button>

      {/* Desk Controls */}
      <div className="w-full space-y-2">
        {error && (
          <div
            role="alert"
            className="rounded-md bg-red-50 border border-red-400 p-2.5 text-xs text-red-900 flex items-start gap-2"
          >
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}

        {isConnected && onSetMicMuted && (
          <div className="space-y-1.5">
            {pushToTalk ? (
              <button
                type="button"
                onPointerDown={() => onSetMicMuted(false)}
                onPointerUp={() => onSetMicMuted(true)}
                onPointerLeave={() => {
                  if (!micMuted) onSetMicMuted(true);
                }}
                onPointerCancel={() => onSetMicMuted(true)}
                className={`w-full py-2.5 px-4 rounded-lg font-semibold text-sm flex items-center justify-center gap-2 select-none transition-colors shadow-md ${
                  micMuted
                    ? "bg-emerald-700 hover:bg-emerald-800 text-white"
                    : "bg-red-600 text-white ring-2 ring-red-300 animate-pulse"
                }`}
              >
                {micMuted ? (
                  <>
                    <Mic className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>{t.phoneHoldToTalkSpace}</span>
                  </>
                ) : (
                  <>
                    <AudioLines className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>{t.phoneReleaseToMute}</span>
                  </>
                )}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => onSetMicMuted(!micMuted)}
                className={`w-full py-2 px-3 rounded-lg font-semibold text-xs flex items-center justify-center gap-2 border transition-colors ${
                  micMuted
                    ? "bg-amber-100 border-amber-400 text-amber-950"
                    : "bg-desk-paper border-desk-border text-desk-ink hover:bg-white"
                }`}
              >
                {micMuted ? (
                  <>
                    <MicOff className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>{t.phoneUnmuteMic}</span>
                  </>
                ) : (
                  <>
                    <Mic className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>{t.phoneMuteMic}</span>
                  </>
                )}
              </button>
            )}
            {onTogglePushToTalk && (
              <label
                className={`flex items-center justify-between text-[11px] cursor-pointer px-1 ${
                  highContrast ? "text-white" : "text-[#f3ead6]"
                }`}
              >
                <span>{t.phonePttLabel}</span>
                <input
                  type="checkbox"
                  checked={pushToTalk}
                  onChange={(e) => onTogglePushToTalk(e.target.checked)}
                  className="accent-desk-accent"
                />
              </label>
            )}
          </div>
        )}

        <button
          type="submit"
          form="start-notepad-form"
          disabled={!canSubmitPlan || isPlanSubmitting}
          className="start-phone-call w-full py-3 px-4 rounded-sm font-semibold text-sm flex items-center justify-center gap-2 transition-colors border bg-desk-accent hover:bg-desk-accentHover text-white disabled:opacity-60 disabled:cursor-not-allowed"
        >
          <Stamp className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{isPlanSubmitting ? t.submitPlanBusy : t.submitPlanButton}</span>
        </button>
      </div>
    </aside>
  );
}
export function WorkspaceHandset({ isConnected }: { isConnected: boolean }) {
  const { highContrast } = useUiPreferences();
  return (
    <svg
      viewBox="0 0 140 88"
      className="h-20 w-28 shrink-0 drop-shadow-md"
      stroke={highContrast ? "#ffffff" : "#c99b65"}
      strokeWidth="1.5"
      aria-hidden="true"
    >
      {/* Cradle Base */}
      <rect
        x="28"
        y="46"
        width="84"
        height="24"
        rx="6"
        fill={highContrast ? "#000000" : "#2b1d16"}
      />
      <rect
        x="38"
        y="38"
        width="14"
        height="10"
        rx="2"
        fill={highContrast ? "#000000" : "#8b6935"}
      />
      <rect
        x="88"
        y="38"
        width="14"
        height="10"
        rx="2"
        fill={highContrast ? "#000000" : "#8b6935"}
      />

      {/* Handset (lifted when connected) */}
      <g
        transform={
          isConnected
            ? "translate(0, -12) rotate(-7 70 28)"
            : "translate(0, 0)"
        }
      >
        <path
          d="M24 28 C24 14, 116 14, 116 28 L108 38 C100 34, 92 34, 88 28 L52 28 C48 34, 40 34, 32 38 Z"
          fill={
            isConnected
              ? highContrast
                ? "#991b1b"
                : "#9e2a1c"
              : highContrast
                ? "#1e293b"
                : "#3d261c"
          }
        />
      </g>

      {/* Coiled Spring Cord reaching bottom edge */}
      <path
        d="M70 70 C56 72, 84 75, 68 78 C54 81, 86 84, 70 87"
        stroke={highContrast ? "#ffffff" : "#c99b65"}
        strokeWidth="3.2"
        fill="none"
        strokeLinecap="round"
      />
    </svg>
  );
}
