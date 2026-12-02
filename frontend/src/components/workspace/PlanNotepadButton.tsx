import { Pencil } from "lucide-react";
import { useUiPreferences } from "../../context/UiPreferencesContext";

export interface PlanNotepadButtonProps {
  onEditDetails: () => void;
}

/** Compact paper notebook trigger beside the voice command bubble that returns to the main screen. */
export function PlanNotepadButton({ onEditDetails }: PlanNotepadButtonProps) {
  const { t, highContrast } = useUiPreferences();
  const rings = Array.from({ length: 6 });

  return (
    <button
      type="button"
      onClick={onEditDetails}
      className={`workspace-notepad group relative isolate flex min-h-[5.5rem] w-[12rem] shrink-0 flex-col justify-center overflow-visible rounded-sm border px-3 pb-1.5 pt-[14px] text-center text-desk-ink transition-[transform,box-shadow] duration-150 hover:-translate-y-0.5 focus-visible:z-10 ${
        highContrast
          ? "border-2 border-black bg-white text-black shadow-[0_0_0_2px_black]"
          : "border-[#c9b991] bg-[#fcf8ee] shadow-[0_2px_3px_rgba(22,12,5,0.18)] hover:shadow-[0_4px_7px_rgba(22,12,5,0.24)]"
      }`}
    >
      <span className="workspace-notepad-pages" aria-hidden="true" />
      <span className="workspace-notepad-rings" aria-hidden="true">
        {rings.map((_, index) => (
          <span key={index} />
        ))}
      </span>
      <span className="workspace-notepad-face" aria-hidden="true" />
      <span className="workspace-notepad-content relative z-[2] flex flex-1 flex-col items-center justify-center gap-1 py-1">
        <Pencil
          className="h-5 w-5 shrink-0 text-desk-accent transition-transform duration-150 group-hover:scale-110"
          aria-hidden="true"
        />
        <span className="font-serif text-base font-bold leading-tight text-desk-ink">
          {t.stripNotepadEditDetails}
        </span>
      </span>
    </button>
  );
}
