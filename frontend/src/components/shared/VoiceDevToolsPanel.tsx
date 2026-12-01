import { useState, type FormEvent } from "react";
import { Check, Copy, Send, Trash2, Wrench, X } from "lucide-react";
import type { VoiceDebugEvent } from "../../hooks/useVoiceAssistant";

export interface VoiceDevToolsPanelProps {
  isOpen: boolean;
  onClose: () => void;
  status: string;
  mode: "listening" | "speaking";
  isSpeaking: boolean;
  conversationId: string | null;
  activeTool: string | null;
  pingMs: number | null;
  vadScore: number | null;
  inputVolume: number;
  outputVolume: number;
  contextSnapshot: string;
  debugEvents: VoiceDebugEvent[];
  onClearEvents: () => void;
  onSendTextMessage: (text: string) => void;
}

const KIND_BADGE: Record<VoiceDebugEvent["kind"], string> = {
  sdk: "bg-slate-700 text-slate-100",
  context: "bg-sky-800 text-sky-100",
  tool_call: "bg-amber-700 text-amber-50",
  tool_result: "bg-emerald-800 text-emerald-100",
  error: "bg-red-800 text-red-100",
};

export function VoiceDevToolsPanel({
  isOpen,
  onClose,
  status,
  mode,
  isSpeaking,
  conversationId,
  activeTool,
  pingMs,
  vadScore,
  inputVolume,
  outputVolume,
  contextSnapshot,
  debugEvents,
  onClearEvents,
  onSendTextMessage,
}: VoiceDevToolsPanelProps) {
  const [textInput, setTextInput] = useState("");
  const [copied, setCopied] = useState(false);

  if (!isOpen) return null;

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!textInput.trim() || status !== "connected") return;
    onSendTextMessage(textInput);
    setTextInput("");
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(
        JSON.stringify(
          {
            status,
            mode,
            conversationId,
            pingMs,
            vadScore,
            contextSnapshot,
            events: debugEvents,
          },
          null,
          2
        )
      );
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <aside
      aria-label="ElevenLabs Voice DevTools"
      className="fixed bottom-3 right-3 z-[2000] w-[460px] max-w-[calc(100vw-1.5rem)] max-h-[78vh] flex flex-col rounded-xl border border-slate-700 bg-slate-950/95 text-slate-100 shadow-2xl font-mono text-xs backdrop-blur"
    >
      {/* Header */}
      <div className="px-3 py-2 border-b border-slate-800 flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <Wrench className="h-3.5 w-3.5 text-amber-400 shrink-0" />
          <span className="font-bold text-slate-100 truncate">
            ElevenLabs Voice DevTools
          </span>
          <span
            className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${
              status === "connected"
                ? "bg-emerald-900 text-emerald-200"
                : status === "connecting"
                  ? "bg-amber-900 text-amber-200"
                  : "bg-slate-800 text-slate-300"
            }`}
          >
            {status}
          </span>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => void handleCopy()}
            title="Kopiuj log JSON"
            className="p-1 rounded hover:bg-slate-800 text-slate-300"
          >
            {copied ? (
              <Check className="h-3.5 w-3.5 text-emerald-400" />
            ) : (
              <Copy className="h-3.5 w-3.5" />
            )}
          </button>
          <button
            type="button"
            onClick={onClearEvents}
            title="Wyczyść log"
            className="p-1 rounded hover:bg-slate-800 text-slate-300"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Zamknij Voice DevTools"
            className="p-1 rounded hover:bg-slate-800 text-slate-300"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Telemetry Grid */}
      <div className="px-3 py-2 border-b border-slate-800 grid grid-cols-2 gap-x-3 gap-y-1.5 text-[11px] shrink-0 bg-slate-900/60">
        <div>
          <span className="text-slate-400">Mode:</span>{" "}
          <span className="text-amber-300 font-semibold">
            {isSpeaking ? "speaking" : mode}
          </span>
        </div>
        <div>
          <span className="text-slate-400">Ping:</span>{" "}
          <span>{pingMs !== null ? `${pingMs} ms` : "—"}</span>
        </div>
        <div>
          <span className="text-slate-400">VAD:</span>{" "}
          <span>{vadScore !== null ? vadScore.toFixed(2) : "—"}</span>
        </div>
        <div className="truncate">
          <span className="text-slate-400">Tool:</span>{" "}
          <span className={activeTool ? "text-amber-300 font-bold" : "text-slate-400"}>
            {activeTool ?? "idle"}
          </span>
        </div>
        <div className="col-span-2 flex items-center gap-2">
          <span className="text-slate-400 w-10">Mic:</span>
          <div className="flex-1 h-2 bg-slate-800 rounded overflow-hidden">
            <div
              className="h-full bg-emerald-400 transition-all duration-100"
              style={{ width: `${Math.min(100, Math.round(inputVolume * 100))}%` }}
            />
          </div>
          <span className="w-8 text-right text-slate-300">
            {Math.round(inputVolume * 100)}%
          </span>
        </div>
        <div className="col-span-2 flex items-center gap-2">
          <span className="text-slate-400 w-10">Out:</span>
          <div className="flex-1 h-2 bg-slate-800 rounded overflow-hidden">
            <div
              className="h-full bg-sky-400 transition-all duration-100"
              style={{ width: `${Math.min(100, Math.round(outputVolume * 100))}%` }}
            />
          </div>
          <span className="w-8 text-right text-slate-300">
            {Math.round(outputVolume * 100)}%
          </span>
        </div>
        {conversationId && (
          <div className="col-span-2 truncate text-[10px] text-slate-400">
            convId: {conversationId}
          </div>
        )}
      </div>

      {/* Live Context Snapshot */}
      <details className="border-b border-slate-800 px-3 py-1.5 text-[11px] shrink-0">
        <summary className="cursor-pointer text-sky-300 font-semibold select-none">
          Context Snapshot (sendContextualUpdate)
        </summary>
        <pre className="mt-1.5 whitespace-pre-wrap break-words text-[10px] text-slate-300 max-h-24 overflow-y-auto bg-slate-900 p-1.5 rounded">
          {contextSnapshot || "(brak)"}
        </pre>
      </details>

      {/* Event & Tool Log */}
      <div className="flex-1 min-h-[160px] overflow-y-auto p-2.5 space-y-1.5">
        {debugEvents.length === 0 ? (
          <p className="text-slate-500 italic text-[11px]">
            Podnieś słuchawkę, aby zobaczyć zdarzenia WebRTC, VAD i wywołania narzędzi...
          </p>
        ) : (
          debugEvents.map((ev) => (
            <div
              key={ev.id}
              className="rounded border border-slate-800 bg-slate-900/80 p-1.5 text-[11px]"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 min-w-0">
                  <span
                    className={`px-1.5 py-0.2 rounded text-[9px] font-bold uppercase ${KIND_BADGE[ev.kind]}`}
                  >
                    {ev.kind}
                  </span>
                  <span className="font-semibold text-slate-100 truncate">
                    {ev.label}
                  </span>
                </div>
                <span className="text-[10px] text-slate-500 shrink-0">
                  {new Date(ev.timestamp).toLocaleTimeString("pl-PL", {
                    hour: "2-digit",
                    minute: "2-digit",
                    second: "2-digit",
                  })}
                </span>
              </div>
              {ev.detail !== undefined && (
                <pre className="mt-1 whitespace-pre-wrap break-words text-[10px] text-slate-300 max-h-28 overflow-y-auto">
                  {typeof ev.detail === "string"
                    ? ev.detail
                    : JSON.stringify(ev.detail, null, 2)}
                </pre>
              )}
            </div>
          ))
        )}
      </div>

      {/* Text Prompt Tester (sendUserMessage) */}
      <form
        onSubmit={handleSubmit}
        className="p-2 border-t border-slate-800 flex gap-1.5 shrink-0 bg-slate-900"
      >
        <input
          type="text"
          value={textInput}
          onChange={(e) => setTextInput(e.target.value)}
          disabled={status !== "connected"}
          placeholder={
            status === "connected"
              ? "Wyślij testową wiadomość do agenta..."
              : "Najpierw połącz rozmowę (Podnieś słuchawkę)"
          }
          className="flex-1 rounded bg-slate-800 border border-slate-700 px-2 py-1 text-[11px] text-slate-100 placeholder:text-slate-500 disabled:opacity-50"
        />
        <button
          type="submit"
          disabled={status !== "connected" || !textInput.trim()}
          className="px-2.5 py-1 rounded bg-amber-600 hover:bg-amber-500 text-white font-semibold text-[11px] inline-flex items-center gap-1 disabled:opacity-40"
        >
          <Send className="h-3 w-3" />
          <span>Wyślij</span>
        </button>
      </form>
    </aside>
  );
}
