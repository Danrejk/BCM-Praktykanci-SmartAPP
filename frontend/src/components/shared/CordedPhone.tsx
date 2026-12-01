import { useEffect, useRef } from "react";
import {
  AlertCircle,
  AudioLines,
<<<<<<< HEAD
=======
  Captions,
  Cog,
>>>>>>> 1e092b9 (feat(voice): fix mic leak, sync screen context, expose full action transcript & Voice DevTools)
  Loader2,
  Mic,
  MicOff,
  PhoneCall,
  PhoneOff,
  Wrench,
} from "lucide-react";
import { useUiPreferences } from "../../context/UiPreferencesContext";
import type { TranscriptEntry } from "../../hooks/useVoiceAssistant";

export interface CordedPhoneProps {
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
  onStart: () => void;
  onStop: () => void;
}

export function CordedPhone({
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
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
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
              ? "Trzymaj Spację lub przycisk, aby mówić"
              : "Mikrofon wyciszony"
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
                    <span>Trzymaj i mów (Spacja)</span>
                  </>
                ) : (
                  <>
                    <AudioLines className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>Mówisz... (puść, aby wysłać)</span>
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
                    <span>Odcisz mikrofon</span>
                  </>
                ) : (
                  <>
                    <Mic className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>Skończyłem mówić (Wycisz)</span>
                  </>
                )}
              </button>
            )}
            {onTogglePushToTalk && (
              <label className="flex items-center justify-between text-[10px] text-desk-inkMuted cursor-pointer px-0.5">
                <span>Push-to-Talk (Spacja)</span>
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

>>>>>>> 1e092b9 (feat(voice): fix mic leak, sync screen context, expose full action transcript & Voice DevTools)
  // Screen 1: Large Desk Telephone beside the Notepad
  return (
    <aside
      aria-label={t.phoneTitleStart}
      className={`w-[360px] shrink-0 rounded-xl p-5 flex flex-col justify-between border relative ${
        highContrast
          ? "bg-white text-black border-2 border-black"
          : "bg-desk-paper border-desk-border shadow-paper"
      }`}
    >
      <div>
<<<<<<< HEAD
        <div className="border-b border-desk-border pb-3">
          <h2 className="font-serif font-bold text-lg text-desk-ink">
            {t.phoneTitleStart}
          </h2>
=======
        <div className="border-b border-desk-border pb-3 flex items-start justify-between gap-2">
          <div>
            <h2 className="font-serif font-bold text-lg text-desk-ink">
              {t.phoneTitleStart}
            </h2>
            <p className="text-xs text-desk-inkMuted mt-0.5">
              {t.phoneSubtitleStart}
            </p>
          </div>
          {onOpenDevTools && (
            <button
              type="button"
              onClick={onOpenDevTools}
              title="Otwórz Voice DevTools"
              aria-label="Otwórz Voice DevTools"
              className="px-2 py-1 rounded border border-desk-border text-[11px] font-semibold text-desk-inkMuted hover:text-desk-ink hover:bg-desk-paperAged inline-flex items-center gap-1 shrink-0"
            >
              <Wrench className="h-3 w-3" aria-hidden="true" />
              <span>DevTools</span>
            </button>
          )}
>>>>>>> 1e092b9 (feat(voice): fix mic leak, sync screen context, expose full action transcript & Voice DevTools)
        </div>

        {/* Classic Desk Telephone & Coiled Spring Cable SVG */}
        <div className="relative my-4 flex flex-col items-center">
          {bubbleEntries.length > 0 && (
            <div
              role="log"
              aria-live="polite"
              aria-atomic="false"
              aria-label={t.liveCaptionsLabel}
              className={`absolute z-10 -right-1 top-1 w-44 rounded-xl rounded-bl-sm border px-3 py-2 text-xs leading-snug shadow-md ${
                highContrast
                  ? "bg-white text-black border-2 border-black"
                  : "bg-desk-paperAged text-desk-ink border-desk-border"
              }`}
            >
              {bubbleEntries.map((entry, idx) => (
                <p key={`${entry.timestamp}-${idx}`} className={idx > 0 ? "mt-1.5" : undefined}>
                  <span className="font-bold">
                    {entry.role === "user" ? t.speakerUser : t.speakerAgent}:{" "}
                  </span>
                  <span>{entry.message}</span>
                </p>
              ))}
              <div ref={captionsEndRef} />
            </div>
          )}
          <svg
            viewBox="0 0 260 150"
            className="w-56 h-32"
            aria-hidden="true"
          >
            {/* Shadow on paper pad */}
            {!highContrast && (
              <ellipse
                cx="130"
                cy="118"
                rx="82"
                ry="12"
                fill="rgba(30, 16, 8, 0.16)"
              />
            )}

            {/* Coiled Spring Cable looping off left side toward Notepad */}
            <path
              d="M52 104 C36 104, 30 124, 20 116 C10 108, 28 92, 16 88 C4 84, 18 68, 6 68"
              stroke={highContrast ? "#000000" : "#321f16"}
              strokeWidth="4.5"
              fill="none"
              strokeLinecap="round"
            />

            {/* Brass Cradle Prongs */}
            <rect
              x="78"
              y="56"
              width="16"
              height="18"
              rx="3"
              fill={highContrast ? "#000000" : "#b5842f"}
            />
            <rect
              x="166"
              y="56"
              width="16"
              height="18"
              rx="3"
              fill={highContrast ? "#000000" : "#b5842f"}
            />

            {/* Classic Trapezoid Telephone Body */}
            <path
              d="M66 72 L194 72 L208 116 C209 120, 206 124, 200 124 L60 124 C54 124, 51 120, 52 116 Z"
              fill={highContrast ? "#0f172a" : "#2c1b13"}
            />

            {/* Rotary Dial Face */}
            <circle
              cx="130"
              cy="98"
              r="20"
              fill={highContrast ? "#ffffff" : "#f6ecda"}
              stroke={highContrast ? "#000000" : "#b5842f"}
              strokeWidth="2.5"
            />
            <circle
              cx="130"
              cy="98"
              r="7"
              fill={highContrast ? "#000000" : "#9e2a1c"}
            />

            {/* Handset (lifts dynamically when connected) */}
            <g
              transform={
                isConnected
                  ? "translate(0, -18) rotate(-6 130 42)"
                  : "translate(0, 0)"
              }
            >
              <path
                d="M46 46 C46 22, 214 22, 214 46 L198 62 C184 58, 174 54, 168 44 L92 44 C86 54, 76 58, 62 62 Z"
                fill={
                  isConnected
                    ? highContrast
                      ? "#991b1b"
                      : "#9e2a1c"
                    : highContrast
                      ? "#1e293b"
                      : "#43291d"
                }
              />
            </g>
          </svg>

          {/* Live Voice Status Pill */}
          {(isConnecting || isConnected) && (
            <div
              className={`mt-1 px-3 py-1.5 rounded-full text-xs font-medium flex items-center gap-2 border ${
                isConnected
                  ? highContrast
                    ? "bg-amber-200 text-black border-black"
                    : "bg-amber-50 text-desk-ink border-amber-300"
                  : highContrast
                    ? "bg-slate-100 text-black border-black"
                    : "bg-desk-paperAged text-desk-inkMuted border-desk-border"
              }`}
              aria-live="polite"
            >
              {isConnecting ? (
                <Loader2 className="h-4 w-4 animate-spin text-desk-accent shrink-0" />
              ) : isSpeaking ? (
                <AudioLines className="h-4 w-4 text-desk-accent animate-pulse shrink-0" />
              ) : (
                <Mic className="h-4 w-4 text-emerald-700 animate-pulse shrink-0" />
<<<<<<< HEAD
              )}
              <span>{statusText}</span>
=======
              )
            ) : null}
            <span>{statusText}</span>
          </div>
          {isConnected && (
            <div
              aria-label="Poziom mikrofonu"
              className="w-36 h-1.5 mt-1.5 rounded-full bg-desk-border/50 overflow-hidden"
            >
              <div
                className="h-full bg-emerald-600 transition-all duration-100"
                style={{ width: `${micPercent}%` }}
              />
            </div>
          )}
        </div>
      </div>

      {/* Live Captions & Action Log (Accessible for Deaf/HoH & Screen Readers) */}
      <div className="space-y-3">
        <div
          role="log"
          aria-live="polite"
          aria-atomic="false"
          aria-label={t.liveCaptionsLabel}
          className={`rounded-lg border p-3 text-xs h-36 overflow-y-auto desk-scroll ${
            highContrast
              ? "bg-slate-50 border-2 border-black text-black"
              : "bg-desk-paperAged border-desk-border text-desk-ink"
          }`}
        >
          <div className="flex items-center gap-1.5 font-semibold text-[11px] uppercase tracking-wider text-desk-inkMuted mb-1.5">
            <Captions className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>{t.liveCaptionsLabel}</span>
          </div>
          {transcript.length === 0 ? (
            <p className="text-desk-inkMuted italic">{t.liveCaptionsEmpty}</p>
          ) : (
            <div className="space-y-1.5">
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
                  <p key={`${entry.timestamp}-${idx}`} className="leading-snug">
                    <span className="font-bold">
                      {entry.role === "user" ? t.speakerUser : t.speakerAgent}:{" "}
                    </span>
                    <span>{entry.message}</span>
                  </p>
                )
              )}
              <div ref={captionsEndRef} />
>>>>>>> 1e092b9 (feat(voice): fix mic leak, sync screen context, expose full action transcript & Voice DevTools)
            </div>
          )}
        </div>
      </div>

      <div className="space-y-3">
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
                className={`w-full py-2.5 px-4 rounded-lg font-semibold text-sm flex items-center justify-center gap-2 select-none transition-colors shadow-sm ${
                  micMuted
                    ? "bg-emerald-700 hover:bg-emerald-800 text-white"
                    : "bg-red-600 text-white ring-2 ring-red-300 animate-pulse"
                }`}
              >
                {micMuted ? (
                  <>
                    <Mic className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>Przytrzymaj i mów (Spacja)</span>
                  </>
                ) : (
                  <>
                    <AudioLines className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>Mówisz... (puść, aby wysłać)</span>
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
                    : "bg-desk-paperAged border-desk-border text-desk-ink hover:bg-white"
                }`}
              >
                {micMuted ? (
                  <>
                    <MicOff className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>Odcisz mikrofon</span>
                  </>
                ) : (
                  <>
                    <Mic className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>Skończyłem mówić (Wycisz szmer)</span>
                  </>
                )}
              </button>
            )}
            {onTogglePushToTalk && (
              <label className="flex items-center justify-between text-[11px] text-desk-inkMuted cursor-pointer px-1">
                <span>Tryb sali: Push-to-Talk (Spacja)</span>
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
          type="button"
          disabled={isConnecting}
          onClick={isConnected ? onStop : onStart}
          className={`w-full py-3 px-4 rounded-lg font-semibold text-sm flex items-center justify-center gap-2 transition-colors shadow-sm ${
            isConnected
              ? "bg-slate-800 hover:bg-slate-900 text-white"
              : "bg-desk-accent hover:bg-desk-accentHover text-white"
          } disabled:opacity-60`}
        >
          {isConnected ? (
            <>
              <PhoneOff className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{t.phoneHangUp}</span>
            </>
          ) : (
            <>
              <PhoneCall className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{t.phonePickUp}</span>
            </>
          )}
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
