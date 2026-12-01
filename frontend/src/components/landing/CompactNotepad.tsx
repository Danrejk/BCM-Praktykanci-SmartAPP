import { type FormEvent } from "react";
import {
  CalendarClock,
  CheckCircle2,
  Clock,
  Coins,
  Sparkles,
  Stamp,
  UserRound,
} from "lucide-react";
import { useUiPreferences } from "../../context/UiPreferencesContext";
import {
  addDaysIso,
  getWarsawTodayIso,
  nextWeekdayIso,
} from "../../utils/dateUtils";

export const BUDGET_UNLIMITED_STEP = 210;

export interface NotepadFormState {
  date: string;
  startTime: string;
  endTime: string;
  budgetSlider: number; // 0..210, where 210 means unlimited (max_budget = null)
  selectedCategories: string[];
  customInterest: string;
}

export const INTEREST_CATEGORIES = [
  { key: "muzyka", labelField: "interestMusic" },
  { key: "sport i ruch", labelField: "interestSport" },
  { key: "kultura", labelField: "interestCulture" },
  { key: "warsztaty", labelField: "interestWorkshops" },
  { key: "spotkania", labelField: "interestMeetings" },
  { key: "rodzina", labelField: "interestFamily" },
] as const;

export function parseTimeMinutes(hhmm: string): number | null {
  const match = /^(\d{2}):(\d{2})$/.exec(hhmm.trim());
  if (!match) {
    return null;
  }
  const h = Number(match[1]);
  const m = Number(match[2]);
  if (h < 0 || h > 23 || m < 0 || m > 59) {
    return null;
  }
  return h * 60 + m;
}

export function isTimeWindowValid(startTime: string, endTime: string): boolean {
  const startMin = parseTimeMinutes(startTime);
  const endMin = parseTimeMinutes(endTime);
  if (startMin === null || endMin === null) {
    return false;
  }
  return endMin > startMin;
}

export function buildInterestsQuery(state: NotepadFormState): string | null {
  const parts = [
    ...state.selectedCategories,
    state.customInterest.trim(),
  ].filter((item) => item.length > 0);
  return parts.length > 0 ? parts.join(", ") : null;
}

export function sliderToMaxBudget(sliderVal: number): number | null {
  if (sliderVal >= BUDGET_UNLIMITED_STEP) {
    return null;
  }
  return Math.max(0, sliderVal);
}

export function maxBudgetToSlider(
  maxBudget: number | null | undefined
): number {
  if (maxBudget === null || maxBudget === undefined) {
    return BUDGET_UNLIMITED_STEP;
  }
  if (maxBudget <= 0) {
    return 0;
  }
  if (maxBudget > 200) {
    return BUDGET_UNLIMITED_STEP;
  }
  return Math.round(maxBudget / 10) * 10;
}

export interface CompactNotepadProps {
  formState: NotepadFormState;
  onChange: (updater: (prev: NotepadFormState) => NotepadFormState) => void;
  onSubmit: () => void;
  onOpenProfile?: () => void;
  isSubmitting?: boolean;
  voiceFilledBanner?: boolean;
  highlightedFields?: ReadonlySet<string>;
  compactMode?: boolean;
  submitLabelOverride?: string;
}

export function CompactNotepad({
  formState,
  onChange,
  onSubmit,
  onOpenProfile,
  isSubmitting = false,
  voiceFilledBanner = false,
  highlightedFields,
  compactMode = false,
  submitLabelOverride,
}: CompactNotepadProps) {
  const { t, highContrast, profile } = useUiPreferences();

  const validHours = isTimeWindowValid(formState.startTime, formState.endTime);
  const todayIso = getWarsawTodayIso();
  const datePresets = [
    { label: t.dateToday, value: todayIso },
    { label: t.dateTomorrow, value: addDaysIso(todayIso, 1) },
    { label: t.dateSaturday, value: nextWeekdayIso(todayIso, 6) },
    { label: t.dateSunday, value: nextWeekdayIso(todayIso, 0) },
  ];

  const toggleCategory = (catKey: string) => {
    onChange((prev) => {
      const exists = prev.selectedCategories.includes(catKey);
      const nextCats = exists
        ? prev.selectedCategories.filter((c) => c !== catKey)
        : [...prev.selectedCategories, catKey];
      return { ...prev, selectedCategories: nextCats };
    });
  };

  const formatBudgetLabel = (sliderVal: number): string => {
    if (sliderVal <= 0) {
      return t.budgetFreeOnly;
    }
    if (sliderVal >= BUDGET_UNLIMITED_STEP) {
      return t.budgetNoLimit;
    }
    return `${t.budgetUpTo} ${sliderVal} ${t.currencyPln}`;
  };

  const transportLabel = (() => {
    if (profile.transportMode === "car") return t.transitCar;
    if (profile.transportMode === "bike") return t.transitBike;
    if (profile.transportMode === "walk") return t.transitWalk;
    if (profile.hasTransitPass) {
      return `${t.transitPublic} (${t.profileSummaryPass})`;
    }
    if (profile.transitDiscountPct > 0) {
      return `${t.transitPublic} (${t.profileSummaryDiscount} ${profile.transitDiscountPct}%)`;
    }
    return t.transitPublic;
  })();

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!validHours || isSubmitting) {
      return;
    }
    onSubmit();
  };

  const isFieldHighlighted = (field: string) =>
    Boolean(highlightedFields?.has(field));

  const isProfileHighlighted =
    isFieldHighlighted("profile") ||
    isFieldHighlighted("origin_district") ||
    isFieldHighlighted("age") ||
    isFieldHighlighted("more_options");

  const fieldBoxClass = (highlighted: boolean) =>
    `rounded-lg p-2.5 border transition-colors ${
      highlighted
        ? highContrast
          ? "border-2 border-blue-700 bg-amber-50"
          : "border-amber-500 bg-amber-50/80 ring-2 ring-amber-400/50"
        : highContrast
          ? "border-black bg-white"
          : "border-desk-border bg-white/75"
    }`;

  return (
    <form
      onSubmit={handleSubmit}
      className={`${
        compactMode ? "w-full" : "w-[660px] max-h-full overflow-y-auto desk-scroll"
      } rounded-xl notepad-ruled border ${
        highContrast
          ? "border-2 border-black bg-white text-black p-4"
          : "border-desk-border shadow-paper p-5 relative"
      }`}
    >
      {/* Decorative Brass Notepad Clip Header (Screen 1 mode) */}
      {!compactMode && (
        <div className="border-b-2 border-desk-border pb-3 mb-3.5 flex items-start justify-between gap-3">
          <div>
            <h1 className="font-serif font-bold text-xl text-desk-ink tracking-tight">
              {t.notepadHeading}
            </h1>
            <p className="text-xs text-desk-inkMuted mt-0.5">
              {t.notepadSubheading}
            </p>
          </div>
          <div
            className={`px-2.5 py-1 rounded border text-xs font-mono font-semibold shrink-0 flex items-center gap-1.5 ${
              highContrast
                ? "bg-slate-100 text-black border-black"
                : "bg-desk-paperAged text-desk-stamp border-desk-border"
            }`}
          >
            <CalendarClock className="h-3.5 w-3.5" aria-hidden="true" />
            <span>GDAŃSK</span>
          </div>
        </div>
      )}

      {/* Live Voice-Filled Confirmation Notice */}
      {voiceFilledBanner && (
        <div
          role="status"
          aria-live="polite"
          className={`mb-3 rounded-lg px-3 py-2 text-xs font-semibold flex items-center gap-2 border ${
            highContrast
              ? "bg-amber-200 text-black border-2 border-black"
              : "bg-amber-50 text-amber-950 border-amber-400"
          }`}
        >
          <CheckCircle2 className="h-4 w-4 text-emerald-700 shrink-0" aria-hidden="true" />
          <span>{t.voiceFilledNotice}</span>
        </div>
      )}

      <div className="space-y-3">
        {/* Compact 1-Line Profile Summary Pill */}
        <div
          className={`rounded-lg px-3 py-2 border flex items-center justify-between gap-2 transition-colors ${
            isProfileHighlighted
              ? highContrast
                ? "border-2 border-blue-700 bg-amber-50"
                : "border-amber-500 bg-amber-50/80 ring-2 ring-amber-400/50"
              : highContrast
                ? "border-black bg-slate-50"
                : "border-desk-border bg-desk-paperAged/75"
          }`}
        >
          <div className="flex items-center gap-2 min-w-0 text-xs text-desk-ink">
            <UserRound
              className="h-3.5 w-3.5 text-desk-stamp shrink-0"
              aria-hidden="true"
            />
            <span className="truncate font-medium">
              {profile.originDistrict} · {profile.age} {t.profileSummaryYears} ·{" "}
              {transportLabel}
            </span>
          </div>

          {onOpenProfile && (
            <button
              type="button"
              onClick={onOpenProfile}
              className={`shrink-0 px-2.5 py-1 rounded text-xs font-semibold border transition-colors ${
                highContrast
                  ? "bg-white text-black border-black hover:bg-slate-200"
                  : "bg-desk-paper text-desk-stamp border-desk-border hover:bg-white"
              }`}
            >
              {t.profileEditButton}
            </button>
          )}
        </div>

        {/* Field 1: Time Window (From - To) */}
        <div className={fieldBoxClass(isFieldHighlighted("hours"))}>
          <span className="text-xs font-bold text-desk-ink flex items-center gap-1.5 mb-1.5">
            <Clock className="h-3.5 w-3.5 text-desk-accent shrink-0" aria-hidden="true" />
            <span>{t.fieldHoursLabel}</span>
          </span>

          <div className="flex items-center gap-2">
            <label className="flex items-center gap-1.5 text-xs text-desk-inkMuted flex-1">
              <span>{t.hoursFrom}</span>
              <input
                aria-label={t.hoursFrom}
                type="time"
                value={formState.startTime}
                onChange={(e) =>
                  onChange((prev) => ({
                    ...prev,
                    startTime: e.target.value,
                  }))
                }
                className={`w-full rounded px-2 py-1 text-sm font-mono border ${
                  highContrast
                    ? "bg-white text-black border-2 border-black"
                    : "bg-desk-paper text-desk-ink border-desk-border"
                }`}
              />
            </label>

            <span className="text-desk-inkMuted font-bold">–</span>

            <label className="flex items-center gap-1.5 text-xs text-desk-inkMuted flex-1">
              <span>{t.hoursTo}</span>
              <input
                aria-label={t.hoursTo}
                type="time"
                value={formState.endTime}
                onChange={(e) =>
                  onChange((prev) => ({
                    ...prev,
                    endTime: e.target.value,
                  }))
                }
                className={`w-full rounded px-2 py-1 text-sm font-mono border ${
                  highContrast
                    ? "bg-white text-black border-2 border-black"
                    : "bg-desk-paper text-desk-ink border-desk-border"
                }`}
              />
            </label>
          </div>

          {!validHours && (
            <p
              role="alert"
              className="mt-1.5 text-[11px] font-semibold text-red-700"
            >
              {t.hoursValidationError}
            </p>
          )}
        </div>

        {/* Field 2: Date Selector (Today / Tomorrow / Weekend / Calendar) */}
        <div className={fieldBoxClass(isFieldHighlighted("date"))}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label
              htmlFor="notepad-date-input"
              className="text-xs font-bold text-desk-ink flex items-center gap-1.5"
            >
              <CalendarClock
                className="h-3.5 w-3.5 text-desk-accent shrink-0"
                aria-hidden="true"
              />
              <span>{t.fieldDateLabel}</span>
            </label>

            <div className="flex flex-wrap items-center gap-1.5">
              {datePresets.map((preset) => {
                const active = formState.date === preset.value;
                return (
                  <button
                    key={preset.label}
                    type="button"
                    aria-pressed={active}
                    onClick={() =>
                      onChange((prev) => ({ ...prev, date: preset.value }))
                    }
                    className={`px-2 py-1 rounded text-xs font-medium border transition-colors ${
                      active
                        ? highContrast
                          ? "bg-amber-300 text-black border-2 border-black font-bold"
                          : "bg-desk-stamp text-white border-desk-stamp"
                        : highContrast
                          ? "bg-white text-black border-black hover:bg-slate-100"
                          : "bg-desk-paperAged text-desk-ink border-desk-border hover:bg-[#e5d7b8]"
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}

              <input
                id="notepad-date-input"
                aria-label={t.fieldDateLabel}
                type="date"
                min={todayIso}
                value={formState.date}
                onChange={(e) => {
                  const nextDate = e.target.value;
                  if (nextDate) {
                    onChange((prev) => ({ ...prev, date: nextDate }));
                  }
                }}
                className={`rounded px-2 py-1 text-xs font-mono border ${
                  highContrast
                    ? "bg-white text-black border-2 border-black"
                    : "bg-desk-paper text-desk-ink border-desk-border"
                }`}
              />
            </div>
          </div>
        </div>

        {/* Field 3: Budget Slider */}
        <div className={fieldBoxClass(isFieldHighlighted("max_budget"))}>
          <div className="flex items-center justify-between gap-2 mb-1">
            <label
              htmlFor="notepad-budget-slider"
              className="text-xs font-bold text-desk-ink flex items-center gap-1.5"
            >
              <Coins className="h-3.5 w-3.5 text-desk-accent shrink-0" aria-hidden="true" />
              <span>{t.fieldBudgetLabel}</span>
            </label>
            <span
              className={`px-2 py-0.5 rounded text-xs font-bold border ${
                highContrast
                  ? "bg-amber-200 text-black border-black"
                  : "bg-desk-paperAged text-desk-ink border-desk-border"
              }`}
            >
              {formatBudgetLabel(formState.budgetSlider)}
            </span>
          </div>

          <input
            id="notepad-budget-slider"
            type="range"
            min={0}
            max={BUDGET_UNLIMITED_STEP}
            step={10}
            value={formState.budgetSlider}
            aria-valuetext={formatBudgetLabel(formState.budgetSlider)}
            onChange={(e) =>
              onChange((prev) => ({
                ...prev,
                budgetSlider: Number(e.target.value),
              }))
            }
            className="w-full accent-[#9e2a1c] cursor-pointer"
          />

          <div className="flex justify-between text-[11px] text-desk-inkMuted mt-0.5">
            <span>0 {t.currencyPln}</span>
            <span>50 {t.currencyPln}</span>
            <span>100 {t.currencyPln}</span>
            <span>150 {t.currencyPln}</span>
            <span>200+ {t.currencyPln}</span>
          </div>
        </div>

        {/* Field 4: Interests (Category Chips + Custom Keyword Input) */}
        <div className={fieldBoxClass(isFieldHighlighted("interests"))}>
          <label
            htmlFor="notepad-custom-interest"
            className="text-xs font-bold text-desk-ink flex items-center gap-1.5 mb-2"
          >
            <Sparkles className="h-3.5 w-3.5 text-desk-accent shrink-0" aria-hidden="true" />
            <span>{t.fieldInterestsLabel}</span>
          </label>

          <div className="flex flex-wrap gap-1.5 mb-2">
            {INTEREST_CATEGORIES.map(({ key, labelField }) => {
              const selected = formState.selectedCategories.includes(key);
              return (
                <button
                  key={key}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => toggleCategory(key)}
                  className={`px-2.5 py-1 rounded-full text-xs font-medium border transition-colors ${
                    selected
                      ? highContrast
                        ? "bg-amber-300 text-black border-2 border-black font-bold"
                        : "bg-desk-stamp text-white border-desk-stamp"
                      : highContrast
                        ? "bg-white text-black border-black hover:bg-slate-100"
                        : "bg-desk-paperAged text-desk-ink border-desk-border hover:bg-[#e5d7b8]"
                  }`}
                >
                  {t[labelField]}
                </button>
              );
            })}
          </div>

          <input
            id="notepad-custom-interest"
            type="text"
            value={formState.customInterest}
            onChange={(e) =>
              onChange((prev) => ({
                ...prev,
                customInterest: e.target.value,
              }))
            }
            placeholder={t.interestsCustomPlaceholder}
            className={`w-full rounded-md px-3 py-1.5 text-xs border ${
              highContrast
                ? "bg-white text-black border-2 border-black"
                : "bg-desk-paper text-desk-ink border-desk-border"
            }`}
          />
        </div>

        {/* Stamp Action Button: "Zaplanuj swój dzień" */}
        <div className="pt-1">
          <button
            type="submit"
            disabled={!validHours || isSubmitting}
            className="w-full py-3 px-5 rounded-lg bg-desk-accent hover:bg-desk-accentHover text-white font-serif font-bold text-base tracking-wide flex items-center justify-center gap-2.5 shadow-md transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <Stamp className="h-5 w-5 shrink-0" aria-hidden="true" />
            <span>
              {isSubmitting
                ? t.submitPlanBusy
                : submitLabelOverride ?? t.submitPlanButton}
            </span>
          </button>
        </div>
      </div>
    </form>
  );
}
