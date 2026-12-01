import {
  Cloud,
  CloudOff,
  CloudRain,
  Compass,
  Contrast,
  Globe,
  HeartHandshake,
  Loader2,
  RefreshCw,
  Sun,
  Type,
  User,
  Users,
} from "lucide-react";
import {
  useUiPreferences,
  type DomesticProfile,
} from "../../context/UiPreferencesContext";
import type { UiLanguage } from "../../i18n/translations";
import type { WeatherSummary } from "../../types/api";

export interface TopNavbarProps {
  weather: WeatherSummary | null;
  weatherLoading: boolean;
  weatherError: string | null;
  onRefreshWeather: () => void;
  onNavigateHome: () => void;
  isOnWorkspace: boolean;
}

const LANGUAGES: readonly { code: UiLanguage; label: string; title: string }[] =
  [
    { code: "pl", label: "PL", title: "Polski" },
    { code: "en", label: "EN", title: "English" },
    { code: "ua", label: "UA", title: "Українська" },
    { code: "csb", label: "CSB", title: "Kaszëbsczi" },
  ];

export function TopNavbar({
  weather,
  weatherLoading,
  weatherError,
  onRefreshWeather,
  onNavigateHome,
  isOnWorkspace,
}: TopNavbarProps) {
  const {
    language,
    setLanguage,
    t,
    domesticProfile,
    setDomesticProfile,
    largeText,
    toggleLargeText,
    highContrast,
    toggleHighContrast,
  } = useUiPreferences();

  const profiles: {
    id: DomesticProfile;
    label: string;
    Icon: typeof User;
  }[] = [
    { id: "standard", label: t.modeStandard, Icon: User },
    { id: "senior", label: t.modeSenior, Icon: HeartHandshake },
    { id: "family", label: t.modeFamily, Icon: Users },
  ];

  const renderWeatherIcon = () => {
    if (weatherLoading) {
      return <Loader2 className="h-4 w-4 animate-spin shrink-0" aria-hidden="true" />;
    }
    if (weatherError || !weather) {
      return <CloudOff className="h-4 w-4 shrink-0 text-amber-300" aria-hidden="true" />;
    }
    if (weather.will_rain) {
      return <CloudRain className="h-4 w-4 shrink-0 text-sky-300" aria-hidden="true" />;
    }
    if ((weather.max_precip_prob_pct ?? 0) > 25) {
      return <Cloud className="h-4 w-4 shrink-0 text-slate-200" aria-hidden="true" />;
    }
    return <Sun className="h-4 w-4 shrink-0 text-amber-300" aria-hidden="true" />;
  };

  const formatTemp = (temp: number | null) => {
    if (temp === null || !Number.isFinite(temp)) {
      return t.noData;
    }
    return `${Math.round(temp)}°C`;
  };

  const formatPrecip = (pct: number | null) => {
    if (pct === null || !Number.isFinite(pct)) {
      return t.noData;
    }
    return `${pct}%`;
  };

  return (
    <header
      className={`w-full shrink-0 border-b z-40 px-4 py-2 flex items-center justify-between gap-3 ${
        highContrast
          ? "bg-black text-white border-white border-b-2"
          : "bg-[#2b1a10] text-[#f9f1df] border-[#6b482e] shadow-md"
      }`}
    >
      {/* Left: Brand Logo + Weather Widget */}
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={onNavigateHome}
          aria-label={t.backToStartAria}
          className={`shrink-0 flex items-center gap-2 rounded-md px-2 py-1 transition-colors text-left ${
            highContrast
              ? "hover:bg-slate-800 border border-white"
              : "hover:bg-[#3d2618]"
          }`}
        >
          <span
            className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full border ${
              highContrast
                ? "border-white bg-slate-900 text-amber-300"
                : "border-[#c99b49] bg-[#9e2a1c] text-[#fcf8ee]"
            }`}
            aria-hidden="true"
          >
            <Compass className="h-4 w-4" />
          </span>
          <span className="flex flex-col leading-tight whitespace-nowrap">
            <span className="font-serif font-bold tracking-wide text-sm">
              {t.appTitle}
            </span>
            <span
              className={`text-[11px] ${
                highContrast ? "text-slate-200" : "text-[#d9c5a0]"
              }`}
            >
              {isOnWorkspace ? t.backToNotepadButton : t.appSubtitle}
            </span>
          </span>
        </button>

        {/* Live Weather Pill (/api/weather) */}
        <div
          className={`min-w-0 flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs border ${
            highContrast
              ? "bg-slate-950 border-white text-white"
              : "bg-[#382316] border-[#5d3e28] text-[#f5ebd6]"
          }`}
          aria-live="polite"
        >
          {renderWeatherIcon()}
          {weatherLoading ? (
            <span className="truncate">{t.weatherLoading}</span>
          ) : weatherError || !weather ? (
            <span className="truncate max-w-[180px]">{t.weatherUnavailable}</span>
          ) : (
            <div className="flex items-center gap-1.5 min-w-0">
              <span className="font-semibold whitespace-nowrap">
                {formatTemp(weather.temp_c)}
              </span>
              <span className="opacity-75">|</span>
              <span className="truncate max-w-[130px]" title={weather.description}>
                {weather.description || t.noData}
              </span>
              <span className="opacity-75 shrink-0">|</span>
              <span className="whitespace-nowrap">
                {t.weatherRainChance}: {formatPrecip(weather.max_precip_prob_pct)}
              </span>
            </div>
          )}
          <button
            type="button"
            onClick={onRefreshWeather}
            aria-label={t.weatherRetryAria}
            title={t.weatherRetryAria}
            className={`ml-0.5 p-1 rounded shrink-0 transition-colors ${
              highContrast
                ? "hover:bg-slate-800 text-white"
                : "hover:bg-[#4e3322] text-[#e4d3b2]"
            }`}
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Right: Profile Mode + C3 Accessibility Switches + PL/EN/UA/CSB Language */}
      <div className="flex items-center gap-3 shrink-0">
        {/* Persona / Mode Switcher */}
        <div
          role="group"
          aria-label={t.modeGroupLabel}
          className={`flex items-center rounded-md p-0.5 border ${
            highContrast
              ? "bg-slate-950 border-white"
              : "bg-[#382316] border-[#5d3e28]"
          }`}
        >
          {profiles.map(({ id, label, Icon }) => {
            const active = domesticProfile === id;
            return (
              <button
                key={id}
                type="button"
                aria-pressed={active}
                onClick={() => setDomesticProfile(id)}
                className={`flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-medium transition-colors ${
                  active
                    ? highContrast
                      ? "bg-amber-300 text-black font-bold"
                      : "bg-[#c99b49] text-[#1d120b] font-semibold shadow-sm"
                    : highContrast
                      ? "text-white hover:bg-slate-800"
                      : "text-[#e5d5b7] hover:bg-[#4a2f1e]"
                }`}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{label}</span>
              </button>
            );
          })}
        </div>

        {/* C3 Accessibility Switches: Large Text & High Contrast */}
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            aria-pressed={largeText}
            onClick={toggleLargeText}
            className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium border transition-colors ${
              largeText
                ? highContrast
                  ? "bg-amber-300 text-black border-white font-bold"
                  : "bg-[#9e2a1c] text-white border-[#e09f87]"
                : highContrast
                  ? "bg-slate-950 text-white border-white hover:bg-slate-800"
                  : "bg-[#382316] text-[#e5d5b7] border-[#5d3e28] hover:bg-[#4a2f1e]"
            }`}
          >
            <Type className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>{t.a11yLargeText}</span>
          </button>

          <button
            type="button"
            aria-pressed={highContrast}
            onClick={toggleHighContrast}
            className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium border transition-colors ${
              highContrast
                ? "bg-amber-300 text-black border-white font-bold"
                : "bg-[#382316] text-[#e5d5b7] border-[#5d3e28] hover:bg-[#4a2f1e]"
            }`}
          >
            <Contrast className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>{t.a11yHighContrast}</span>
          </button>
        </div>

        {/* Language Switcher: PL | EN | UA | CSB */}
        <div
          role="group"
          aria-label={t.languageSelectLabel}
          className={`flex items-center gap-0.5 rounded-md p-0.5 border ${
            highContrast
              ? "bg-slate-950 border-white"
              : "bg-[#382316] border-[#5d3e28]"
          }`}
        >
          <Globe
            className={`h-3.5 w-3.5 ml-1.5 mr-1 shrink-0 ${
              highContrast ? "text-white" : "text-[#c99b49]"
            }`}
            aria-hidden="true"
          />
          {LANGUAGES.map((lang) => {
            const active = language === lang.code;
            return (
              <button
                key={lang.code}
                type="button"
                aria-pressed={active}
                title={lang.title}
                onClick={() => setLanguage(lang.code)}
                className={`px-2 py-1 rounded text-xs font-semibold tracking-wide transition-colors ${
                  active
                    ? highContrast
                      ? "bg-amber-300 text-black font-bold"
                      : "bg-[#fcf8ee] text-[#2b1a10]"
                    : highContrast
                      ? "text-white hover:bg-slate-800"
                      : "text-[#e5d5b7] hover:bg-[#4a2f1e]"
                }`}
              >
                {lang.label}
              </button>
            );
          })}
        </div>
      </div>
    </header>
  );
}
