import {
  Cloud,
  CloudOff,
  CloudRain,
  Contrast,
  Globe,
  Loader2,
  RefreshCw,
  Sun,
  Type,
  UserRound,
} from "lucide-react";
import plFlag from "@tabler/flags/shiny/poland.svg";
import gbFlag from "@tabler/flags/shiny/united-kingdom.svg";
import uaFlag from "@tabler/flags/shiny/ukraine.svg";
import csbFlag from "../../assets/flags/kashubia.svg";
import { useUiPreferences } from "../../context/UiPreferencesContext";
import type { UiLanguage } from "../../i18n/translations";
import type { WeatherSummary } from "../../types/api";

export interface TopNavbarProps {
  weather: WeatherSummary | null;
  weatherLoading: boolean;
  weatherError: string | null;
  onRefreshWeather: () => void;
  onNavigateHome: () => void;
  isOnWorkspace: boolean;
  onOpenProfile?: () => void;
}

const LANGUAGES: readonly {
  code: UiLanguage;
  label: string;
  title: string;
  flag: string;
}[] = [
  { code: "pl", label: "PL", title: "Polski", flag: plFlag },
  { code: "en", label: "EN", title: "English", flag: gbFlag },
  { code: "ua", label: "UA", title: "Українська", flag: uaFlag },
  { code: "csb", label: "CSB", title: "Kaszëbsczi", flag: csbFlag },
];

export function TopNavbar({
  weather,
  weatherLoading,
  weatherError,
  onRefreshWeather,
  onNavigateHome,
  isOnWorkspace,
  onOpenProfile,
}: TopNavbarProps) {
  const {
    language,
    setLanguage,
    t,
    largeText,
    toggleLargeText,
    highContrast,
    toggleHighContrast,
  } = useUiPreferences();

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
      className={`w-full shrink-0 border-b z-40 ${
        highContrast
          ? "bg-black text-white border-white border-b-2"
          : "bg-[#2b1a10] text-[#f9f1df] border-[#6b482e] shadow-md"
      }`}
    >
      <div className="w-full max-w-[var(--desk-nav-max-width)] mx-auto px-[clamp(0.75rem,1.8vw,1.5rem)] py-2 flex items-center justify-between gap-[clamp(0.5rem,1vw,0.75rem)]">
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
          <img
            src="/logo.svg"
            alt=""
            className="h-10 w-10 shrink-0 object-contain"
            aria-hidden="true"
          />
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
            <span className="truncate max-w-[12rem]">{t.weatherUnavailable}</span>
          ) : (
            <div className="flex items-center gap-1.5 min-w-0">
              <span className="font-semibold whitespace-nowrap">
                {formatTemp(weather.temp_c)}
              </span>
              <span className="opacity-75">|</span>
              <span className="truncate max-w-[9rem]" title={weather.description}>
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

      {/* Right: C3 Accessibility Switches + PL/EN/UA/CSB Language + Profile */}
      <div className="flex items-center gap-3 shrink-0">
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
                aria-label={lang.label}
                aria-pressed={active}
                title={lang.title}
                onClick={() => setLanguage(lang.code)}
                className={`inline-flex items-center justify-center p-1 rounded transition-all ${
                  active
                    ? highContrast
                      ? "bg-amber-300 ring-2 ring-white"
                      : "bg-[#fcf8ee] ring-1 ring-[#fcf8ee]/80 shadow-sm"
                    : highContrast
                      ? "opacity-75 hover:opacity-100 hover:bg-slate-800"
                      : "opacity-75 hover:opacity-100 hover:bg-[#4a2f1e]"
                }`}
              >
                <img
                  src={lang.flag}
                  alt=""
                  aria-hidden="true"
                  className="h-[1.125rem] w-[1.40625rem] shrink-0 rounded-[2px] object-cover"
                />
              </button>
            );
          })}
        </div>

        {onOpenProfile && (
          <button
            type="button"
            onClick={onOpenProfile}
            className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-semibold border transition-colors ${
              highContrast
                ? "bg-slate-950 text-white border-white hover:bg-slate-800"
                : "bg-[#4a2f1e] text-[#fcf8ee] border-[#7a5438] hover:bg-[#5b3a25]"
            }`}
          >
            <UserRound className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>{t.profileButton}</span>
          </button>
        )}
      </div>
      </div>
    </header>
  );
}
