import { Clock, MapPin, Pencil } from "lucide-react";
import { useUiPreferences } from "../../context/UiPreferencesContext";
import type { NotepadFormState } from "../landing/CompactNotepad";

export interface PlanNotepadButtonProps {
  isDrawerOpen: boolean;
  onToggleDrawer: () => void;
  formState: NotepadFormState;
}

/** Compact paper notebook trigger beside the voice command bubble. */
export function PlanNotepadButton({
  isDrawerOpen,
  onToggleDrawer,
  formState,
}: PlanNotepadButtonProps) {
  const { t, highContrast } = useUiPreferences();
  const rings = Array.from({ length: 6 });
  const accessibleName = `${t.stripNotepadOpenButton}: ${formState.originDistrict}, ${formState.startTime}–${formState.endTime}`;

  return (
    <button
      type="button"
      aria-label={accessibleName}
      aria-expanded={isDrawerOpen}
      onClick={onToggleDrawer}
      className={`workspace-notepad group relative isolate flex min-h-[88px] w-48 shrink-0 flex-col overflow-visible rounded-sm border px-3 pb-1 pt-[14px] text-left text-desk-ink transition-[transform,box-shadow] duration-150 hover:-translate-y-0.5 focus-visible:z-10 max-lg:w-40 ${
        highContrast
          ? "border-2 border-black bg-white text-black shadow-[0_0_0_2px_black]"
          : "border-[#c9b991] bg-[#fcf8ee] shadow-[0_2px_3px_rgba(22,12,5,0.18)] hover:shadow-[0_4px_7px_rgba(22,12,5,0.24)]"
      }`}
    >
      <span className="workspace-notepad-pages" aria-hidden="true" />
      <span className="workspace-notepad-rings" aria-hidden="true">
        {rings.map((_, index) => <span key={index} />)}
      </span>
      <span className="workspace-notepad-face" aria-hidden="true" />
      <span className="workspace-notepad-content relative z-[2]">
        <span className="workspace-notepad-row gap-1.5 text-xs font-semibold">
          <MapPin className="h-3.5 w-3.5 shrink-0 text-desk-stamp" aria-hidden="true" />
          <span className="truncate">{formState.originDistrict}</span>
        </span>
        <span className="workspace-notepad-row gap-1.5 font-mono text-xs">
          <Clock className="h-3.5 w-3.5 shrink-0 text-desk-accent" aria-hidden="true" />
          <span>{formState.startTime}–{formState.endTime}</span>
        </span>
        <span className="workspace-notepad-row justify-end gap-1 text-[0.625rem] font-semibold text-desk-accent">
          <span>{t.stripNotepadEditPrompt}</span>
          <Pencil className="h-3.5 w-3.5 shrink-0 opacity-80 transition-opacity group-hover:opacity-100" aria-hidden="true" />
        </span>
      </span>
    </button>
  );
}

/** Retains the empty wood margin to the right of the map. */
export function RightToolStrip() {
  return <aside aria-hidden="true" className="h-full min-h-0" />;
}
