import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import type { UserMode } from "../types/api";
import {
  TRANSLATIONS,
  type TranslationDictionary,
  type UiLanguage,
} from "../i18n/translations";
import { DEFAULT_ORIGIN_DISTRICT } from "../utils/gdanskDistricts";

export type DomesticProfile = "standard" | "senior" | "family";

const STORAGE_KEYS = {
  language: "gdansk_desk_ui_language",
  profile: "gdansk_desk_domestic_profile",
  userMode: "gdansk_desk_user_mode",
  largeText: "gdansk_desk_large_text",
  highContrast: "gdansk_desk_high_contrast",
  originDistrict: "gdansk_desk_origin_district",
} as const;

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
  domesticProfile: DomesticProfile;
  userMode: UserMode;
  setDomesticProfile: (profile: DomesticProfile) => void;
  largeText: boolean;
  setLargeText: (enabled: boolean) => void;
  toggleLargeText: () => void;
  highContrast: boolean;
  setHighContrast: (enabled: boolean) => void;
  toggleHighContrast: () => void;
  savedOriginDistrict: string;
  setSavedOriginDistrict: (origin: string) => void;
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

  const [domesticProfile, setDomesticProfileState] = useState<DomesticProfile>(
    () => {
      const raw = readStorage(STORAGE_KEYS.profile);
      if (raw === "standard" || raw === "senior" || raw === "family") {
        return raw;
      }
      return "standard";
    }
  );

  const [userMode, setUserModeState] = useState<UserMode>(() => {
    const raw = readStorage(STORAGE_KEYS.userMode);
    if (
      raw === "standard" ||
      raw === "senior" ||
      raw === "family" ||
      raw === "en_ua"
    ) {
      return raw;
    }
    const rawLang = readStorage(STORAGE_KEYS.language);
    if (rawLang === "en" || rawLang === "ua") {
      return "en_ua";
    }
    const rawProfile = readStorage(STORAGE_KEYS.profile);
    if (rawProfile === "senior" || rawProfile === "family") {
      return rawProfile;
    }
    return "standard";
  });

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

  const setLanguage = useCallback(
    (nextLang: UiLanguage) => {
      setLanguageState(nextLang);
      writeStorage(STORAGE_KEYS.language, nextLang);

      if (nextLang === "en" || nextLang === "ua") {
        setUserModeState("en_ua");
        writeStorage(STORAGE_KEYS.userMode, "en_ua");
      } else {
        // PL and CSB preserve the user's selected domestic persona (standard / senior / family)
        setUserModeState(domesticProfile);
        writeStorage(STORAGE_KEYS.userMode, domesticProfile);
      }
    },
    [domesticProfile]
  );

  const setDomesticProfile = useCallback(
    (profile: DomesticProfile) => {
      setDomesticProfileState(profile);
      writeStorage(STORAGE_KEYS.profile, profile);
      // If language is EN/UA and user explicitly chooses senior/family, respect senior/family or en_ua cleanly
      if (language === "en" || language === "ua") {
        const effective: UserMode =
          profile === "standard" ? "en_ua" : profile;
        setUserModeState(effective);
        writeStorage(STORAGE_KEYS.userMode, effective);
      } else {
        setUserModeState(profile);
        writeStorage(STORAGE_KEYS.userMode, profile);
      }
    },
    [language]
  );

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
      domesticProfile,
      userMode,
      setDomesticProfile,
      largeText,
      setLargeText,
      toggleLargeText,
      highContrast,
      setHighContrast,
      toggleHighContrast,
      savedOriginDistrict,
      setSavedOriginDistrict,
    }),
    [
      language,
      t,
      setLanguage,
      domesticProfile,
      userMode,
      setDomesticProfile,
      largeText,
      setLargeText,
      toggleLargeText,
      highContrast,
      setHighContrast,
      toggleHighContrast,
      savedOriginDistrict,
      setSavedOriginDistrict,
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
