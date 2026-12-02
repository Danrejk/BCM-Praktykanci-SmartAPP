import { useEffect } from "react";
import {
  Bike,
  Car,
  Check,
  Footprints,
  Minus,
  Plus,
  SlidersHorizontal,
  Ticket,
  TrainFront,
  UserCheck,
  X,
} from "lucide-react";
import { useUiPreferences } from "../../context/UiPreferencesContext";
import type { TransportMode } from "../../types/api";
import { LocationSelector } from "../landing/LocationSelector";

export interface ProfileModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export function ProfileModal({ isOpen, onClose }: ProfileModalProps) {
  const { t, highContrast, profile, updateProfile } = useUiPreferences();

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

  const handleAgeUpdate = (rawAge: number) => {
    const clamped = Math.max(1, Math.min(120, Math.round(rawAge)));
    updateProfile({ age: clamped });
  };

  const handleDiscountUpdate = (rawPct: number) => {
    const clamped = Math.max(0, Math.min(100, Math.round(rawPct)));
    updateProfile({ transitDiscountPct: clamped });
  };

  const transportOptions: {
    mode: TransportMode;
    label: string;
    Icon: typeof TrainFront;
  }[] = [
    { mode: "transit", label: t.transitPublic, Icon: TrainFront },
    { mode: "car", label: t.transitCar, Icon: Car },
    { mode: "bike", label: t.transitBike, Icon: Bike },
    { mode: "walk", label: t.transitWalk, Icon: Footprints },
  ];

  const hasDiscount = profile.transitDiscountPct > 0;

  return (
    <div
      className="fixed inset-0 z-[1300] flex items-center justify-center bg-black/55 p-6"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="profile-modal-title"
        onClick={(e) => e.stopPropagation()}
        className={`w-[40rem] max-w-full max-h-[88vh] flex flex-col rounded-xl overflow-hidden border ${
          highContrast
            ? "bg-white text-black border-2 border-black shadow-2xl"
            : "bg-desk-paper text-desk-ink border-desk-border shadow-lifted"
        }`}
      >
        {/* Header */}
        <div
          className={`px-5 py-3.5 border-b flex items-start justify-between gap-3 shrink-0 ${
            highContrast
              ? "bg-slate-100 border-b-2 border-black"
              : "bg-desk-paperAged border-desk-border"
          }`}
        >
          <div>
            <h2
              id="profile-modal-title"
              className="font-serif font-bold text-lg text-desk-ink"
            >
              {t.profileModalTitle}
            </h2>
            <p className="text-xs text-desk-inkMuted mt-0.5">
              {t.profileModalSubtitle}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.stripNotepadCloseButton}
            className={`p-1.5 rounded-md border transition-colors ${
              highContrast
                ? "bg-white text-black border-black hover:bg-slate-200"
                : "bg-desk-paper text-desk-ink border-desk-border hover:bg-white"
            }`}
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 min-h-0 overflow-y-auto desk-scroll p-5 space-y-4">
          {/* 1. Address / Location */}
          <LocationSelector
            value={profile.originDistrict}
            onChange={(nextOrigin, originCoords) =>
              updateProfile({ originDistrict: nextOrigin, originCoords })
            }
          />

          {/* 2. Age */}
          <div
            className={`rounded-lg p-3 border ${
              highContrast
                ? "border-black bg-white"
                : "border-desk-border bg-white/75"
            }`}
          >
            <label
              htmlFor="profile-age-input"
              className="text-xs font-bold text-desk-ink flex items-center gap-1.5 mb-2"
            >
              <UserCheck className="h-3.5 w-3.5 text-desk-accent shrink-0" aria-hidden="true" />
              <span>{t.fieldAgeLabel}</span>
            </label>

            <div className="flex items-center gap-2">
              <button
                type="button"
                aria-label={t.ageDecreaseAria}
                onClick={() => handleAgeUpdate(profile.age - 1)}
                className={`p-1.5 rounded border ${
                  highContrast
                    ? "bg-white text-black border-black hover:bg-slate-100"
                    : "bg-desk-paperAged text-desk-ink border-desk-border hover:bg-[#e5d7b8]"
                }`}
              >
                <Minus className="h-3.5 w-3.5" aria-hidden="true" />
              </button>

              <input
                id="profile-age-input"
                type="number"
                min={1}
                max={120}
                value={profile.age}
                onChange={(e) => {
                  const parsed = Number.parseInt(e.target.value, 10);
                  if (Number.isFinite(parsed)) {
                    handleAgeUpdate(parsed);
                  }
                }}
                className={`w-16 text-center rounded px-2 py-1 text-sm font-semibold border ${
                  highContrast
                    ? "bg-white text-black border-2 border-black"
                    : "bg-desk-paper text-desk-ink border-desk-border"
                }`}
              />

              <button
                type="button"
                aria-label={t.ageIncreaseAria}
                onClick={() => handleAgeUpdate(profile.age + 1)}
                className={`p-1.5 rounded border ${
                  highContrast
                    ? "bg-white text-black border-black hover:bg-slate-100"
                    : "bg-desk-paperAged text-desk-ink border-desk-border hover:bg-[#e5d7b8]"
                }`}
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              </button>

              <span className="text-xs text-desk-inkMuted ml-1">
                {t.fieldAgeUnit}
              </span>
            </div>
          </div>

          {/* 3. Transport & Tickets */}
          <div
            className={`rounded-lg p-3 border space-y-2.5 ${
              highContrast
                ? "border-black bg-white"
                : "border-desk-border bg-white/75"
            }`}
          >
            <div className="text-xs font-bold text-desk-ink flex items-center gap-1.5">
              <Ticket className="h-3.5 w-3.5 text-desk-accent shrink-0" aria-hidden="true" />
              <span>{t.profileTransportLabel}</span>
            </div>

            <div className="grid grid-cols-4 gap-1.5">
              {transportOptions.map(({ mode, label, Icon }) => {
                const active = profile.transportMode === mode;
                return (
                  <button
                    key={mode}
                    type="button"
                    aria-pressed={active}
                    onClick={() => updateProfile({ transportMode: mode })}
                    className={`px-2 py-2 rounded-md text-xs font-semibold border flex flex-col items-center gap-1 transition-colors ${
                      active
                        ? highContrast
                          ? "bg-amber-300 text-black border-2 border-black"
                          : "bg-desk-stamp text-white border-desk-stamp"
                        : highContrast
                          ? "bg-white text-black border-black hover:bg-slate-100"
                          : "bg-desk-paperAged text-desk-ink border-desk-border hover:bg-[#e5d7b8]"
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span className="truncate max-w-full">{label}</span>
                  </button>
                );
              })}
            </div>

            {profile.transportMode === "transit" && (
              <div className="pt-1 space-y-2 border-t border-desk-border/60">
                <label className="flex items-center gap-2 text-xs text-desk-ink cursor-pointer">
                  <input
                    type="checkbox"
                    checked={profile.hasTransitPass}
                    onChange={(e) =>
                      updateProfile({ hasTransitPass: e.target.checked })
                    }
                    className="h-4 w-4 accent-[#9e2a1c]"
                  />
                  <span>{t.profileHasPassLabel}</span>
                </label>

                {!profile.hasTransitPass && (
                  <div className="flex flex-wrap items-center gap-3 pl-0.5">
                    <label className="flex items-center gap-2 text-xs text-desk-ink cursor-pointer">
                      <input
                        type="checkbox"
                        checked={hasDiscount}
                        onChange={(e) =>
                          updateProfile({
                            transitDiscountPct: e.target.checked ? 50 : 0,
                          })
                        }
                        className="h-4 w-4 accent-[#9e2a1c]"
                      />
                      <span>{t.profileHasDiscountLabel}</span>
                    </label>

                    {hasDiscount && (
                      <div className="flex items-center gap-1.5">
                        <label
                          htmlFor="profile-discount-pct"
                          className="text-xs text-desk-inkMuted"
                        >
                          {t.profileDiscountPctLabel}:
                        </label>
                        <input
                          id="profile-discount-pct"
                          type="number"
                          min={0}
                          max={100}
                          value={profile.transitDiscountPct}
                          onChange={(e) => {
                            const parsed = Number.parseInt(e.target.value, 10);
                            if (Number.isFinite(parsed)) {
                              handleDiscountUpdate(parsed);
                            }
                          }}
                          className={`w-16 text-center rounded px-2 py-1 text-xs font-semibold border ${
                            highContrast
                              ? "bg-white text-black border-2 border-black"
                              : "bg-desk-paper text-desk-ink border-desk-border"
                          }`}
                        />
                        <span className="text-xs font-semibold">%</span>
                      </div>
                    )}
                  </div>
                )}

                {profile.age >= 70 && (
                  <p className="text-[11px] font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded px-2.5 py-1">
                    {t.profileSeniorFreeHint}
                  </p>
                )}
              </div>
            )}

            {profile.transportMode === "car" && (
              <p className="text-[11px] text-desk-inkMuted pt-1 border-t border-desk-border/60">
                {t.profileCarFuelHint}
              </p>
            )}

            {(profile.transportMode === "bike" ||
              profile.transportMode === "walk") && (
              <p className="text-[11px] text-desk-inkMuted pt-1 border-t border-desk-border/60">
                {t.profileFreeModeHint}
              </p>
            )}
          </div>

          {/* 4. Barriers & Standing Preferences */}
          <div
            className={`rounded-lg p-3 border ${
              highContrast
                ? "border-black bg-white"
                : "border-desk-border bg-white/75"
            }`}
          >
            <div className="text-xs font-bold text-desk-ink flex items-center gap-1.5 mb-2.5">
              <SlidersHorizontal className="h-3.5 w-3.5 text-desk-accent shrink-0" aria-hidden="true" />
              <span>{t.profileBarriersHeading}</span>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <label className="flex items-center gap-2 text-xs text-desk-ink cursor-pointer">
                <input
                  type="checkbox"
                  checked={profile.accessibilityNeeded}
                  onChange={(e) =>
                    updateProfile({ accessibilityNeeded: e.target.checked })
                  }
                  className="h-4 w-4 accent-[#9e2a1c]"
                />
                <span>{t.optStepFree}</span>
              </label>

              <label className="flex items-center gap-2 text-xs text-desk-ink cursor-pointer">
                <input
                  type="checkbox"
                  checked={profile.avoidTransfers}
                  onChange={(e) =>
                    updateProfile({ avoidTransfers: e.target.checked })
                  }
                  className="h-4 w-4 accent-[#9e2a1c]"
                />
                <span>{t.optAvoidTransfers}</span>
              </label>

              <label className="flex items-center gap-2 text-xs text-desk-ink cursor-pointer">
                <input
                  type="checkbox"
                  checked={profile.withChildren}
                  onChange={(e) =>
                    updateProfile({ withChildren: e.target.checked })
                  }
                  className="h-4 w-4 accent-[#9e2a1c]"
                />
                <span>{t.optWithChildren}</span>
              </label>

              <label className="flex items-center gap-2 text-xs text-desk-ink cursor-pointer">
                <input
                  type="checkbox"
                  checked={profile.indoorOnly}
                  onChange={(e) =>
                    updateProfile({ indoorOnly: e.target.checked })
                  }
                  className="h-4 w-4 accent-[#9e2a1c]"
                />
                <span>{t.optIndoorOnly}</span>
              </label>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div
          className={`px-5 py-3 border-t flex justify-end shrink-0 ${
            highContrast
              ? "bg-slate-100 border-t-2 border-black"
              : "bg-desk-paperAged border-desk-border"
          }`}
        >
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg bg-desk-accent hover:bg-desk-accentHover text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-sm transition-colors"
          >
            <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{t.profileCloseButton}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
