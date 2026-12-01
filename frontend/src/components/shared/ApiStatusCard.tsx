import { AlertTriangle, ArrowLeft, RefreshCw, SearchX } from "lucide-react";
import { useUiPreferences } from "../../context/UiPreferencesContext";

export interface ApiStatusCardProps {
  kind: "error" | "empty";
  detailMessage?: string | null;
  onRetry: () => void;
  onBackToNotepad: () => void;
}

export function ApiStatusCard({
  kind,
  detailMessage,
  onRetry,
  onBackToNotepad,
}: ApiStatusCardProps) {
  const { t, highContrast } = useUiPreferences();

  const isError = kind === "error";
  const Icon = isError ? AlertTriangle : SearchX;
  const title = isError ? t.errorBackendTitle : t.emptyPlanTitle;
  const description = isError
    ? t.errorBackendDescription
    : t.emptyPlanDescription;

  return (
    <div
      role="alert"
      className="flex-1 flex items-center justify-center p-8 z-20"
    >
      <div
        className={`max-w-xl w-full rounded-xl p-8 border ${
          highContrast
            ? "bg-white text-black border-2 border-black"
            : "bg-desk-paper text-desk-ink border-desk-border shadow-lifted"
        }`}
      >
        <div className="flex items-start gap-4">
          <div
            className={`p-3 rounded-lg border shrink-0 ${
              isError
                ? "bg-red-50 border-red-300 text-red-800"
                : "bg-amber-50 border-amber-300 text-amber-800"
            }`}
          >
            <Icon className="h-6 w-6" aria-hidden="true" />
          </div>
          <div className="min-w-0 flex-1">
            <h2 className="font-serif font-bold text-xl text-desk-ink">
              {title}
            </h2>
            <p className="mt-2 text-sm text-desk-inkMuted leading-relaxed">
              {description}
            </p>
            {detailMessage && (
              <p className="mt-3 rounded border border-desk-border bg-desk-paperAged px-3 py-2 font-mono text-xs text-desk-ink break-words">
                {detailMessage}
              </p>
            )}
          </div>
        </div>

        <div className="mt-6 flex items-center justify-end gap-3 border-t border-desk-border pt-4">
          <button
            type="button"
            onClick={onBackToNotepad}
            className={`px-4 py-2 rounded-lg text-sm font-medium border flex items-center gap-2 transition-colors ${
              highContrast
                ? "bg-white text-black border-2 border-black hover:bg-slate-100"
                : "bg-desk-paperAged text-desk-ink border-desk-border hover:bg-[#ebe0c5]"
            }`}
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>{t.backToNotepadButton}</span>
          </button>

          <button
            type="button"
            onClick={onRetry}
            className="px-4 py-2 rounded-lg text-sm font-semibold bg-desk-accent hover:bg-desk-accentHover text-white flex items-center gap-2 transition-colors"
          >
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            <span>{t.retryButton}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
