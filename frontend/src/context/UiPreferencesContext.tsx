import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import type { TransportMode, UserMode } from "../types/api";
import type { OriginCoords } from "../components/landing/LocationSelector";
import {
  TRANSLATIONS,
  type TranslationDictionary,
  type UiLanguage,
} from "../i18n/translations";
import { DEFAULT_ORIGIN_DISTRICT } from "../utils/gdanskDistricts";

const STORAGE_KEYS = {
  language: "gdansk_desk_ui_language",
  largeText: "gdansk_desk_large_text",
  highContrast: "gdansk_desk_high_contrast",
  originDistrict: "gdansk_desk_origin_district",
  userProfile: "gdansk_desk_user_profile",
} as const;

export interface UserProfile {
  originDistrict: string;
  originCoords?: OriginCoords;
  age: number;
  accessibilityNeeded: boolean;
  avoidTransfers: boolean;
  withChildren: boolean;
  indoorOnly: boolean;
  transportMode: TransportMode;
  hasTransitPass: boolean;
  transitDiscountPct: number;
}

function readStorage(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeStorage(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Ignore storage quota or private mode restrictions
  }
}

export interface UiPreferencesContextValue {
  language: UiLanguage;
  t: TranslationDictionary;
  setLanguage: (lang: UiLanguage) => void;
  userMode: UserMode;
  largeText: boolean;
  setLargeText: (enabled: boolean) => void;
  toggleLargeText: () => void;
  highContrast: boolean;
  setHighContrast: (enabled: boolean) => void;
  toggleHighContrast: () => void;
  savedOriginDistrict: string;
  setSavedOriginDistrict: (origin: string) => void;
  profile: UserProfile;
  updateProfile: (updater: Partial<UserProfile> | ((prev: UserProfile) => UserProfile)) => void;
}

const UiPreferencesContext = createContext<UiPreferencesContextValue | null>(
  null
);

export function UiPreferencesProvider({ children }: { children: ReactNode }) {
  const [language, setLanguageState] = useState<UiLanguage>(() => {
    const raw = readStorage(STORAGE_KEYS.language);
    if (raw === "pl" || raw === "en" || raw === "ua" || raw === "csb") {
      return raw;
    }
    return "pl";
  });

  const userMode: UserMode =
    language === "en" || language === "ua" ? "en_ua" : "standard";

  const [largeText, setLargeTextState] = useState<boolean>(
    () => readStorage(STORAGE_KEYS.largeText) === "true"
  );

  const [highContrast, setHighContrastState] = useState<boolean>(
    () => readStorage(STORAGE_KEYS.highContrast) === "true"
  );

  const [savedOriginDistrict, setSavedOriginDistrictState] = useState<string>(
    () => {
      const raw = readStorage(STORAGE_KEYS.originDistrict);
      return raw && raw.trim().length > 0
        ? raw.trim()
        : DEFAULT_ORIGIN_DISTRICT;
    }
  );

  const [profile, setProfileState] = useState<UserProfile>(() => {
    const fallbackOrigin = (() => {
      const raw = readStorage(STORAGE_KEYS.originDistrict);
      return raw && raw.trim().length > 0 ? raw.trim() : DEFAULT_ORIGIN_DISTRICT;
    })();
    const defaults: UserProfile = {
      originDistrict: fallbackOrigin,
      age: 30,
      accessibilityNeeded: false,
      avoidTransfers: false,
      withChildren: false,
      indoorOnly: false,
      transportMode: "transit",
      hasTransitPass: false,
      transitDiscountPct: 0,
    };
    const rawProfile = readStorage(STORAGE_KEYS.userProfile);
    if (!rawProfile) {
      return defaults;
    }
    try {
      const parsed = JSON.parse(rawProfile) as Partial<UserProfile>;
      return {
        ...defaults,
        ...parsed,
        originDistrict:
          typeof parsed.originDistrict === "string" && parsed.originDistrict.trim()
            ? parsed.originDistrict.trim()
            : fallbackOrigin,
        age:
          typeof parsed.age === "number" && Number.isFinite(parsed.age)
            ? Math.max(1, Math.min(120, Math.round(parsed.age)))
            : defaults.age,
        transitDiscountPct:
          typeof parsed.transitDiscountPct === "number" &&
          Number.isFinite(parsed.transitDiscountPct)
            ? Math.max(0, Math.min(100, Math.round(parsed.transitDiscountPct)))
            : defaults.transitDiscountPct,
      };
    } catch {
      return defaults;
    }
  });

  const setLanguage = useCallback((nextLang: UiLanguage) => {
    setLanguageState(nextLang);
    writeStorage(STORAGE_KEYS.language, nextLang);
  }, []);

  const setLargeText = useCallback((enabled: boolean) => {
    setLargeTextState(enabled);
    writeStorage(STORAGE_KEYS.largeText, String(enabled));
  }, []);

  const toggleLargeText = useCallback(() => {
    setLargeTextState((prev) => {
      const next = !prev;
      writeStorage(STORAGE_KEYS.largeText, String(next));
      return next;
    });
  }, []);

  const setHighContrast = useCallback((enabled: boolean) => {
    setHighContrastState(enabled);
    writeStorage(STORAGE_KEYS.highContrast, String(enabled));
  }, []);

  const toggleHighContrast = useCallback(() => {
    setHighContrastState((prev) => {
      const next = !prev;
      writeStorage(STORAGE_KEYS.highContrast, String(next));
      return next;
    });
  }, []);

  const setSavedOriginDistrict = useCallback((origin: string) => {
    const cleaned = origin.trim();
    setSavedOriginDistrictState(origin);
    if (cleaned.length > 0) {
      writeStorage(STORAGE_KEYS.originDistrict, cleaned);
    }
  }, []);

  const updateProfile = useCallback(
    (updater: Partial<UserProfile> | ((prev: UserProfile) => UserProfile)) => {
      setProfileState((prev) => {
        const next =
          typeof updater === "function" ? updater(prev) : { ...prev, ...updater };
        writeStorage(STORAGE_KEYS.userProfile, JSON.stringify(next));
        if (next.originDistrict.trim() && !next.originCoords) {
          setSavedOriginDistrictState(next.originDistrict);
          writeStorage(STORAGE_KEYS.originDistrict, next.originDistrict.trim());
        }
        return next;
      });
    },
    []
  );

  const t = TRANSLATIONS[language];

  useEffect(() => {
    document.documentElement.lang = t.htmlLang;
  }, [t.htmlLang]);

  useEffect(() => {
    document.documentElement.setAttribute(
      "data-large-text",
      largeText ? "true" : "false"
    );
  }, [largeText]);

  useEffect(() => {
    document.documentElement.setAttribute(
      "data-high-contrast",
      highContrast ? "true" : "false"
    );
  }, [highContrast]);

  const value = useMemo<UiPreferencesContextValue>(
    () => ({
      language,
      t,
      setLanguage,
      userMode,
      largeText,
      setLargeText,
      toggleLargeText,
      highContrast,
      setHighContrast,
      toggleHighContrast,
      savedOriginDistrict,
      setSavedOriginDistrict,
      profile,
      updateProfile,
    }),
    [
      language,
      t,
      setLanguage,
      userMode,
      largeText,
      setLargeText,
      toggleLargeText,
      highContrast,
      setHighContrast,
      toggleHighContrast,
      savedOriginDistrict,
      setSavedOriginDistrict,
      profile,
      updateProfile,
    ]
  );

  return (
    <UiPreferencesContext.Provider value={value}>
      {children}
    </UiPreferencesContext.Provider>
  );
}

export function useUiPreferences(): UiPreferencesContextValue {
  const ctx = useContext(UiPreferencesContext);
  if (!ctx) {
    throw new Error(
      "useUiPreferences must be used within a UiPreferencesProvider"
    );
  }
  return ctx;
}
