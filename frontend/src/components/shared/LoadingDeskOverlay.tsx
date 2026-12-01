import { Compass, Loader2, Map as MapIcon } from "lucide-react";
import { useUiPreferences } from "../../context/UiPreferencesContext";

export function LoadingDeskOverlay() {
  const { t, highContrast } = useUiPreferences();

  return (
    <div
      role="status"
      aria-live="polite"
      aria-busy="true"
      className="flex-1 flex items-center justify-center p-8 z-20"
    >
      <div
        className={`max-w-lg w-full rounded-xl p-8 text-center border ${
          highContrast
            ? "bg-white text-black border-2 border-black"
            : "bg-desk-paper text-desk-ink border-desk-border shadow-lifted"
        }`}
      >
        <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-desk-paperAged border border-desk-border relative">
          <MapIcon className="h-8 w-8 text-desk-stamp" aria-hidden="true" />
          <Compass
            className="h-5 w-5 text-desk-accent animate-spin absolute -bottom-1 -right-1 bg-desk-paper rounded-full"
            aria-hidden="true"
          />
        </div>
        <h2 className="font-serif font-bold text-xl text-desk-ink">
          {t.loadingTitle}
        </h2>
        <p className="mt-2 text-sm text-desk-inkMuted">{t.loadingSubtitle}</p>
        <div className="mt-5 inline-flex items-center gap-2 text-xs font-semibold text-desk-accent">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          <span>{t.submitPlanBusy}</span>
        </div>
      </div>
    </div>
  );
}
