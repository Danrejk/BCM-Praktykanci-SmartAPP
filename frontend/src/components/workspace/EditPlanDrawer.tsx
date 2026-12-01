import { useEffect, useState, type FormEvent } from "react";
import {
  Building2,
  Coins,
  Compass,
  Send,
  Sunset,
  X,
} from "lucide-react";
import { useUiPreferences } from "../../context/UiPreferencesContext";
import type { PlanModifyRequest } from "../../types/api";
import {
  CompactNotepad,
  type NotepadFormState,
} from "../landing/CompactNotepad";

export type QuickModifyPayload = Omit<PlanModifyRequest, "plan_id">;

export interface EditPlanDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  onQuickModify: (mods: QuickModifyPayload) => void;
  formState: NotepadFormState;
  onChangeForm: (updater: (prev: NotepadFormState) => NotepadFormState) => void;
  onRecalculateBasePlan: () => void;
  onOpenProfile?: () => void;
  isModifying: boolean;
}

export function EditPlanDrawer({
  isOpen,
  onClose,
  onQuickModify,
  formState,
  onChangeForm,
  onRecalculateBasePlan,
  onOpenProfile,
  isModifying,
}: EditPlanDrawerProps) {
  const { t, highContrast } = useUiPreferences();
  const [instructionText, setInstructionText] = useState("");

  useEffect(() => {
    if (!isOpen) {
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) {
    return null;
  }

  const handleInstructionSubmit = (e: FormEvent) => {
    e.preventDefault();
    const cleaned = instructionText.trim();
    if (!cleaned || isModifying) {
      return;
    }
    onQuickModify({ instruction: cleaned });
    setInstructionText("");
  };

  return (
    <aside
      role="dialog"
      aria-modal="false"
      aria-label={t.drawerHeading}
      className={`absolute right-0 top-0 bottom-0 w-[440px] max-w-full z-[1150] flex flex-col border-l overflow-hidden ${
        highContrast
          ? "bg-white text-black border-l-4 border-black"
          : "bg-desk-paper text-desk-ink border-l-2 border-desk-border shadow-lifted"
      }`}
    >
      {/* Header */}
      <div
        className={`px-4 py-3 border-b flex items-center justify-between gap-2 shrink-0 ${
          highContrast
            ? "bg-slate-100 border-b-2 border-black"
            : "bg-desk-paperAged border-desk-border"
        }`}
      >
        <h2 className="font-serif font-bold text-base text-desk-ink">
          {t.drawerHeading}
        </h2>
        <button
          type="button"
          onClick={onClose}
          aria-label={t.stripNotepadCloseButton}
          className={`px-2.5 py-1 rounded text-xs font-semibold border inline-flex items-center gap-1 ${
            highContrast
              ? "bg-white text-black border-black hover:bg-slate-200"
              : "bg-desk-paper text-desk-ink border-desk-border hover:bg-white"
          }`}
        >
          <X className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{t.stripNotepadCloseButton}</span>
        </button>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto desk-scroll p-4 space-y-5">
        {/* 4 Quick 1-Click C1 Commands */}
        <section>
          <h3 className="text-xs font-bold uppercase tracking-wider text-desk-inkMuted mb-2">
            {t.drawerQuickCommandsHeading}
          </h3>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={isModifying}
              onClick={() => onQuickModify({ closer: true })}
              className={`p-2.5 rounded-lg border text-xs font-semibold flex items-center gap-2 transition-colors ${
                highContrast
                  ? "bg-white text-black border-2 border-black hover:bg-amber-200"
                  : "bg-desk-paperAged text-desk-ink border-desk-border hover:bg-[#e5d6b5]"
              } disabled:opacity-50`}
            >
              <Compass
                className="h-4 w-4 text-desk-accent shrink-0"
                aria-hidden="true"
              />
              <span>{t.cmdCloser}</span>
            </button>

            <button
              type="button"
              disabled={isModifying}
              onClick={() => onQuickModify({ cheaper: true })}
              className={`p-2.5 rounded-lg border text-xs font-semibold flex items-center gap-2 transition-colors ${
                highContrast
                  ? "bg-white text-black border-2 border-black hover:bg-amber-200"
                  : "bg-desk-paperAged text-desk-ink border-desk-border hover:bg-[#e5d6b5]"
              } disabled:opacity-50`}
            >
              <Coins
                className="h-4 w-4 text-desk-brass shrink-0"
                aria-hidden="true"
              />
              <span>{t.cmdCheaper}</span>
            </button>

            <button
              type="button"
              disabled={isModifying}
              onClick={() => onQuickModify({ end_time: "17:30" })}
              className={`p-2.5 rounded-lg border text-xs font-semibold flex items-center gap-2 transition-colors ${
                highContrast
                  ? "bg-white text-black border-2 border-black hover:bg-amber-200"
                  : "bg-desk-paperAged text-desk-ink border-desk-border hover:bg-[#e5d6b5]"
              } disabled:opacity-50`}
            >
              <Sunset
                className="h-4 w-4 text-desk-accent shrink-0"
                aria-hidden="true"
              />
              <span>{t.cmdNoEvening}</span>
            </button>

            <button
              type="button"
              disabled={isModifying}
              onClick={() => onQuickModify({ indoor_only: true })}
              className={`p-2.5 rounded-lg border text-xs font-semibold flex items-center gap-2 transition-colors ${
                highContrast
                  ? "bg-white text-black border-2 border-black hover:bg-amber-200"
                  : "bg-desk-paperAged text-desk-ink border-desk-border hover:bg-[#e5d6b5]"
              } disabled:opacity-50`}
            >
              <Building2
                className="h-4 w-4 text-desk-stamp shrink-0"
                aria-hidden="true"
              />
              <span>{t.cmdIndoorOnly}</span>
            </button>
          </div>
        </section>

        {/* Free-text C1 Instruction Input */}
        <section>
          <form onSubmit={handleInstructionSubmit} className="space-y-2">
            <label
              htmlFor="custom-plan-instruction"
              className="block text-xs font-bold uppercase tracking-wider text-desk-inkMuted"
            >
              {t.drawerCustomCommandLabel}
            </label>
            <div className="flex items-center gap-2">
              <input
                id="custom-plan-instruction"
                type="text"
                value={instructionText}
                onChange={(e) => setInstructionText(e.target.value)}
                placeholder={t.drawerCustomCommandPlaceholder}
                className={`flex-1 min-w-0 rounded-md px-3 py-2 text-xs border ${
                  highContrast
                    ? "bg-white text-black border-2 border-black"
                    : "bg-white text-desk-ink border-desk-border"
                }`}
              />
              <button
                type="submit"
                disabled={isModifying || !instructionText.trim()}
                className="px-3 py-2 rounded-md bg-desk-stamp hover:opacity-90 text-white text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 disabled:opacity-50"
              >
                <Send className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{t.drawerApplyCommandButton}</span>
              </button>
            </div>
          </form>
        </section>

        {/* Base 5 Parameters Notepad Editor */}
        <section className="pt-3 border-t border-desk-border">
          <h3 className="text-xs font-bold uppercase tracking-wider text-desk-inkMuted mb-2">
            {t.drawerBasePrefsHeading}
          </h3>
          <CompactNotepad
            formState={formState}
            onChange={onChangeForm}
            onSubmit={onRecalculateBasePlan}
            onOpenProfile={onOpenProfile}
            isSubmitting={isModifying}
            compactMode={true}
            submitLabelOverride={t.drawerRecalculateButton}
          />
        </section>
      </div>
    </aside>
  );
}
