import { useEffect, useRef } from "react";
import {
  AlertCircle,
  AudioLines,
  Loader2,
  Mic,
  PhoneCall,
  PhoneOff,
} from "lucide-react";
import { useUiPreferences } from "../../context/UiPreferencesContext";
import type { TranscriptEntry } from "../../hooks/useVoiceAssistant";

export interface CordedPhoneProps {
  status: string;
  isSpeaking: boolean;
  transcript: TranscriptEntry[];
  error: string | null;
  onStart: () => void;
  onStop: () => void;
}

export function CordedPhone({
  status,
  isSpeaking,
  transcript,
  error,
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

  const bubbleEntries = transcript.slice(-3);
  const statusText = isConnecting
    ? t.phoneConnecting
    : isSpeaking
      ? t.phoneSpeaking
      : t.phoneListening;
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
        <div className="border-b border-desk-border pb-3">
          <h2 className="font-serif font-bold text-lg text-desk-ink">
            {t.phoneTitleStart}
          </h2>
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
              )}
              <span>{statusText}</span>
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
