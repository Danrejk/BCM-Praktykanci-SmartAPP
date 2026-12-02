import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  Calendar,
  CalendarClock,
  CheckCircle2,
  Coins,
  Compass,
  Sparkles,
  Stamp,
  UserRound,
} from "lucide-react";
import { useUiPreferences } from "../../context/UiPreferencesContext";
import type { DistancePreference } from "../../types/api";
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
  distancePreference: DistancePreference;
}

export const INTEREST_CATEGORIES = [
  { key: "muzyka", labelField: "interestMusic" },
  { key: "sport i ruch", labelField: "interestSport" },
  { key: "kultura", labelField: "interestCulture" },
  { key: "warsztaty", labelField: "interestWorkshops" },
  { key: "spotkania", labelField: "interestMeetings" },
  { key: "rodzina", labelField: "interestFamily" },
] as const;

export const TIME_OF_DAY_PRESETS = [
  { key: "morning", labelField: "timePresetMorning", start: "09:00", end: "13:00" },
  { key: "afternoon", labelField: "timePresetAfternoon", start: "12:00", end: "18:00" },
  { key: "evening", labelField: "timePresetEvening", start: "17:00", end: "22:00" },
  { key: "allDay", labelField: "timePresetAllDay", start: "10:00", end: "20:00" },
] as const;

export function formatIsoToPlDate(isoDate: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate.trim());
  if (!match) return isoDate;
  return `${match[3]}.${match[2]}.${match[1]}`;
}

export function parsePlOrIsoDate(raw: string): string | null {
  const trimmed = raw.trim();
  const plMatch = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(trimmed);
  if (plMatch) {
    const [, dd, mm, yyyy] = plMatch;
    const d = Number(dd);
    const m = Number(mm);
    if (m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      return `${yyyy}-${mm}-${dd}`;
    }
    return null;
  }
  const isoMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (isoMatch) {
    return trimmed;
  }
  return null;
}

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
  const [dateInputText, setDateInputText] = useState<string>(() =>
    formatIsoToPlDate(formState.date)
  );
  const nativeDatePickerRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setDateInputText(formatIsoToPlDate(formState.date));
  }, [formState.date]);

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

  const sectionHighlightClass = (highlighted: boolean) =>
    highlighted
      ? highContrast
        ? `rounded-md bg-amber-50 border-2 ${compactMode ? "border-blue-700" : "border-black"} px-2.5 py-2 -mx-2.5`
        : "rounded-md bg-amber-50/85 ring-2 ring-amber-400/55 px-2.5 py-2 -mx-2.5"
      : "";

  const profileStrip = (
    <div
      className={`flex items-center justify-between gap-2 rounded-md px-2.5 py-1.5 text-xs transition-colors ${
        isProfileHighlighted
          ? highContrast
            ? `bg-amber-50 border-2 ${compactMode ? "border-blue-700" : "border-black"}`
            : "bg-amber-50/90 ring-2 ring-amber-400/60"
          : highContrast
            ? "bg-slate-100 border border-black"
            : "bg-desk-paperAged/70 border border-desk-border/70"
      }`}
    >
      <div className="flex items-center gap-1.5 min-w-0 text-desk-ink">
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
          className={`shrink-0 px-2 py-0.5 rounded text-xs font-semibold border transition-colors ${
            highContrast
              ? "bg-white text-black border-black hover:bg-slate-200"
              : compactMode
                ? "bg-desk-paper text-desk-stamp border-desk-border hover:bg-white"
                : "bg-desk-paper text-desk-accent border-desk-border hover:bg-white"
          }`}
        >
          {t.profileEditButton}
        </button>
      )}
    </div>
  );

  return (
    <div className={compactMode ? "contents" : "start-notepad-frame"}>
      {!compactMode && (
        <div className="start-notepad-spiral" aria-hidden="true">
          {Array.from({ length: 9 }, (_, index) => <span key={index} />)}
        </div>
      )}
      <form
        id={!compactMode ? "start-notepad-form" : undefined}
        onSubmit={handleSubmit}
        className={`${compactMode ? "w-full p-3.5" : "start-notepad-body min-w-0 min-h-0 flex-1 overflow-y-auto desk-scroll p-5"} ${
          compactMode ? "rounded-xl notepad-ruled border" : ""
        } ${
          highContrast
            ? "border-2 border-black bg-white text-black"
            : "border-desk-border shadow-paper relative"
        }`}
      >
      {/* Header + Integrated Profile Strip */}
      {!compactMode ? (
        <div className="border-b-2 border-desk-border pb-3 mb-3 space-y-2.5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h1 className="font-serif font-bold text-lg text-desk-ink tracking-tight leading-snug">
                {t.notepadHeading}
              </h1>
              <p className="text-xs text-desk-inkMuted mt-0.5">
                {t.notepadSubheading}
              </p>
            </div>
            <div
              className={`px-2 py-0.5 rounded border text-[11px] font-mono font-semibold shrink-0 flex items-center gap-1 ${
                highContrast
                  ? "bg-slate-100 text-black border-black"
                  : "bg-desk-paperAged text-desk-stamp border-desk-border"
              }`}
            >
              <CalendarClock className="h-3 w-3" aria-hidden="true" />
              <span>GDAŃSK</span>
            </div>
          </div>
          {profileStrip}
        </div>
      ) : (
        <div className="mb-3">{profileStrip}</div>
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

      <div className={compactMode ? "divide-y divide-desk-border/70" : "start-notepad-grid"}>
        {/* Section 1: When? (Date + Time of Day Presets + Exact Hours From-To underneath) */}
        <section
          className={`${compactMode ? "pb-3.5 space-y-2 transition-colors" : "start-notepad-section"} ${sectionHighlightClass(
            isFieldHighlighted("date") || isFieldHighlighted("hours")
          )}`}
        >
          <h2 className="text-xs font-bold text-desk-ink flex items-center gap-1.5">
            <CalendarClock
              className="h-3.5 w-3.5 text-desk-accent shrink-0"
              aria-hidden="true"
            />
            <span>{t.fieldWhenLabel}</span>
          </h2>

          <div className={!compactMode ? "start-time-date-grid" : "contents"}>
          {/* Row 1: Day Presets + Date Picker */}
          <div className={compactMode ? "flex flex-wrap items-center gap-1.5" : "start-date-choices"}>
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
                        : compactMode
                          ? "bg-desk-stamp text-white border-desk-stamp"
                          : "bg-desk-accent text-white border-desk-accent"
                      : highContrast
                        ? "bg-white text-black border-black hover:bg-slate-100"
                        : "bg-desk-paperAged text-desk-ink border-desk-border hover:bg-[#e5d7b8]"
                  }`}
                >
                  {preset.label}
                </button>
              );
            })}

            <div className="relative inline-flex items-center">
              <input
                id="notepad-date-input"
                aria-label={t.fieldDateLabel}
                type="text"
                inputMode="numeric"
                maxLength={10}
                placeholder="DD.MM.RRRR"
                value={dateInputText}
                onChange={(e) => {
                  const raw = e.target.value;
                  setDateInputText(raw);
                  const parsed = parsePlOrIsoDate(raw);
                  if (parsed) {
                    onChange((prev) => ({ ...prev, date: parsed }));
                  }
                }}
                onBlur={() => setDateInputText(formatIsoToPlDate(formState.date))}
                className={`w-[8.5rem] rounded pl-2 pr-7 py-1 text-xs font-mono border ${
                  highContrast
                    ? "bg-white text-black border-2 border-black"
                    : "bg-white/85 text-desk-ink border-desk-border"
                }`}
              />
              <button
                type="button"
                aria-label={t.fieldDateLabel}
                onClick={() => {
                  const picker = nativeDatePickerRef.current;
                  if (picker && typeof picker.showPicker === "function") {
                    picker.showPicker();
                  } else {
                    picker?.click();
                  }
                }}
                className="absolute right-1.5 text-desk-inkMuted hover:text-desk-ink p-0.5"
              >
                <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
              <input
                ref={nativeDatePickerRef}
                type="date"
                tabIndex={-1}
                aria-hidden="true"
                min={todayIso}
                value={formState.date}
                onChange={(e) => {
                  if (e.target.value) {
                    onChange((prev) => ({ ...prev, date: e.target.value }));
                  }
                }}
                className="sr-only"
              />
            </div>
          </div>
          <div className={!compactMode ? "start-time-options" : undefined}>

          {/* Row 2: Time of Day Presets ("Pora") */}
          <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
            <span className="text-xs font-medium text-desk-inkMuted shrink-0 mr-0.5">
              {t.fieldTimeOfDayLabel}:
            </span>
            {TIME_OF_DAY_PRESETS.map((preset) => {
              const active =
                formState.startTime === preset.start &&
                formState.endTime === preset.end;
              return (
                <button
                  key={preset.key}
                  type="button"
                  aria-pressed={active}
                  onClick={() =>
                    onChange((prev) => ({
                      ...prev,
                      startTime: preset.start,
                      endTime: preset.end,
                    }))
                  }
                  className={`px-2 py-1 rounded text-xs font-medium border transition-colors ${
                    active
                      ? highContrast
                        ? "bg-amber-300 text-black border-2 border-black font-bold"
                        : compactMode
                          ? "bg-desk-stamp text-white border-desk-stamp"
                          : "bg-desk-accent text-white border-desk-accent"
                      : highContrast
                        ? "bg-white text-black border-black hover:bg-slate-100"
                        : "bg-desk-paperAged text-desk-ink border-desk-border hover:bg-[#e5d7b8]"
                  }`}
                >
                  {t[preset.labelField]}
                </button>
              );
            })}
          </div>

          {/* Row 3: Exact Hours ("Od – Do", strictly 24h HH:MM) directly under "Pora" */}
          <div className={compactMode ? "flex flex-wrap items-center gap-2 pt-0.5" : "start-hours-row"}>
            <label className={compactMode ? "inline-flex items-center gap-1.5 text-xs font-medium text-desk-inkMuted" : "min-w-0"}>
              {compactMode && <span>{t.hoursFrom}</span>}
              <input
                aria-label={t.hoursFrom}
                type="text"
                inputMode="numeric"
                maxLength={5}
                placeholder="12:00"
                value={formState.startTime}
                onChange={(e) =>
                  onChange((prev) => ({
                    ...prev,
                    startTime: e.target.value,
                  }))
                }
                className={`${compactMode ? "w-[5.25rem]" : "w-full min-w-0"} text-center rounded px-2 py-1 text-sm font-mono border ${
                  highContrast
                    ? "bg-white text-black border-2 border-black"
                    : "bg-white/85 text-desk-ink border-desk-border"
                }`}
              />
            </label>

            <span className="text-desk-inkMuted font-bold">–</span>

            <label className={compactMode ? "inline-flex items-center gap-1.5 text-xs font-medium text-desk-inkMuted" : "min-w-0"}>
              {compactMode && <span>{t.hoursTo}</span>}
              <input
                aria-label={t.hoursTo}
                type="text"
                inputMode="numeric"
                maxLength={5}
                placeholder="20:00"
                value={formState.endTime}
                onChange={(e) =>
                  onChange((prev) => ({
                    ...prev,
                    endTime: e.target.value,
                  }))
                }
                className={`${compactMode ? "w-[5.25rem]" : "w-full min-w-0"} text-center rounded px-2 py-1 text-sm font-mono border ${
                  highContrast
                    ? "bg-white text-black border-2 border-black"
                    : "bg-white/85 text-desk-ink border-desk-border"
                }`}
              />
            </label>
          </div>

          {!validHours && (
            <p
              role="alert"
              className="text-[11px] font-semibold text-red-700"
            >
              {t.hoursValidationError}
            </p>
          )}
          </div>
          </div>
        </section>

        {/* Section 2: Interests (Category Chips + Custom Keyword Input) */}
        <section
          className={`${compactMode ? "py-3.5 transition-colors" : "start-notepad-section"} ${sectionHighlightClass(
            isFieldHighlighted("interests")
          )}`}
        >
          <label
            htmlFor="notepad-custom-interest"
            className="text-xs font-bold text-desk-ink flex items-center gap-1.5 mb-2"
          >
            <Sparkles
              className="h-3.5 w-3.5 text-desk-accent shrink-0"
              aria-hidden="true"
            />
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
                        : compactMode
                          ? "bg-desk-stamp text-white border-desk-stamp"
                          : "bg-desk-accent text-white border-desk-accent"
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
                : "bg-white/85 text-desk-ink border-desk-border"
            }`}
          />
        </section>

        {/* Section 3: Budget Slider */}
        <section
          className={`${compactMode ? "py-3.5 transition-colors" : "start-notepad-section"} ${sectionHighlightClass(
            isFieldHighlighted("max_budget")
          )}`}
        >
          <div className="flex items-center justify-between gap-2 mb-1">
            <label
              htmlFor="notepad-budget-slider"
              className="text-xs font-bold text-desk-ink flex items-center gap-1.5"
            >
              <Coins
                className="h-3.5 w-3.5 text-desk-accent shrink-0"
                aria-hidden="true"
              />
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
        </section>

        {/* Section 4: Distance Preference (Closer / Anywhere / Farther) */}
        <section className={compactMode ? "py-3" : "start-notepad-section"}>
          <div className="text-xs font-bold text-desk-ink flex items-center gap-1.5 mb-2">
            <Compass
              className="h-3.5 w-3.5 text-desk-accent shrink-0"
              aria-hidden="true"
            />
            <span>{t.fieldDistanceLabel}</span>
          </div>

          <div
            role="group"
            aria-label={t.fieldDistanceLabel}
            className="grid grid-cols-3 gap-1.5"
          >
            {(
              [
                { value: "closer", label: t.distanceCloser },
                { value: "any", label: t.distanceAny },
                { value: "farther", label: t.distanceFarther },
              ] as const
            ).map((option) => {
              const active = formState.distancePreference === option.value;
              return (
                <button
                  key={option.value}
                  type="button"
                  aria-pressed={active}
                  onClick={() =>
                    onChange((prev) => ({
                      ...prev,
                      distancePreference: option.value,
                    }))
                  }
                  className={`px-2 py-1.5 rounded-md text-xs font-semibold border transition-colors ${
                    active
                      ? highContrast
                        ? "bg-amber-300 text-black border-2 border-black font-bold"
                        : compactMode
                          ? "bg-desk-stamp text-white border-desk-stamp"
                          : "bg-desk-accent text-white border-desk-accent"
                      : highContrast
                        ? "bg-white text-black border-black hover:bg-slate-100"
                        : "bg-desk-paperAged text-desk-ink border-desk-border hover:bg-[#e5d7b8]"
                  }`}
                >
                  {option.label}
                </button>
              );
            })}
          </div>
        </section>
      </div>

      {/* Stamp Action Button: "Zaplanuj swój dzień" */}
      {compactMode && <div className="pt-2 border-t border-desk-border/70">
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
      </div>}
      </form>
    </div>
  );
}
