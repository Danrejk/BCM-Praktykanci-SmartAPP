export type UiLanguage = "pl" | "en" | "ua" | "csb";

export interface TranslationDictionary {
  langCode: UiLanguage;
  htmlLang: string;
  langLabelShort: string;
  langLabelFull: string;

  // Anti-hallucination core strings
  noData: string;
  freePrice: string;
  currencyPln: string;
  yes: string;
  no: string;

  // Navbar
  appTitle: string;
  appSubtitle: string;
  backToStartAria: string;
  weatherLoading: string;
  weatherUnavailable: string;
  weatherRetryAria: string;
  weatherRainChance: string;
  weatherRainAlertShort: string;
  modeGroupLabel: string;
  modeStandard: string;
  modeSenior: string;
  modeFamily: string;
  a11yLargeText: string;
  a11yHighContrast: string;
  languageSelectLabel: string;

  // Screen 1 — Start Desk & Notepad
  notepadHeading: string;
  notepadSubheading: string;
  voiceFilledNotice: string;
  fieldOriginLabel: string;
  fieldOriginPlaceholder: string;
  originUseGps: string;
  originLocatingGps: string;
  originChooseDistrict: string;
  originSearchDistrictPlaceholder: string;
  originCustomAddressHint: string;
  originSavedBadge: string;
  gpsOutsideGdanskNotice: string;
  gpsPermissionDenied: string;
  gpsUnsupported: string;

  fieldAgeLabel: string;
  fieldAgeUnit: string;
  ageSeniorHint: string;
  ageDecreaseAria: string;
  ageIncreaseAria: string;

  fieldWhenLabel: string;
  fieldTimeOfDayLabel: string;
  timePresetMorning: string;
  timePresetAfternoon: string;
  timePresetEvening: string;
  timePresetAllDay: string;
  fieldHoursLabel: string;
  hoursFrom: string;
  hoursTo: string;
  hoursValidationError: string;
  fieldDateLabel: string;
  dateToday: string;
  dateTomorrow: string;
  dateSaturday: string;
  dateSunday: string;

  fieldBudgetLabel: string;
  budgetFreeOnly: string;
  budgetNoLimit: string;
  budgetUpTo: string;

  fieldDistanceLabel: string;
  distanceCloser: string;
  distanceAny: string;
  distanceFarther: string;

  fieldInterestsLabel: string;
  interestsCustomPlaceholder: string;
  interestMusic: string;
  interestSport: string;
  interestCulture: string;
  interestWorkshops: string;
  interestMeetings: string;
  interestFamily: string;

  moreOptionsToggle: string;
  lessOptionsToggle: string;
  optStepFree: string;
  optAvoidTransfers: string;
  optWithChildren: string;
  optIndoorOnly: string;

  submitPlanButton: string;
  submitPlanBusy: string;

  // Corded Phone & Voice Assistant
  phoneTitleStart: string;
  phoneSubtitleStart: string;
  phoneTitleWorkspace: string;
  phoneSubtitleWorkspace: string;
  phonePickUp: string;
  phoneHangUp: string;
  startWorkspaceConversation: string;
  workspaceConversationEmpty: string;
  stopMicrophone: string;
  phoneConnecting: string;
  phoneSpeaking: string;
  phoneListening: string;
  phoneIdleHintStart: string;
  phoneIdleHintWorkspace: string;
  phoneHoldToTalk: string;
  phoneHoldToTalkSpace: string;
  phoneReleaseToMute: string;
  phoneMicMuted: string;
  phoneUnmuteMic: string;
  phoneMuteMic: string;
  phonePttLabel: string;
  languageSwitchedNotice: string;
  liveCaptionsLabel: string;
  liveCaptionsEmpty: string;
  speakerUser: string;
  speakerAgent: string;

  // Loading & API Error / Empty states
  loadingTitle: string;
  loadingSubtitle: string;
  errorBackendTitle: string;
  errorBackendDescription: string;
  emptyPlanTitle: string;
  emptyPlanDescription: string;
  retryButton: string;
  backToNotepadButton: string;

  // Screen 2 — Postcard Column
  tabPlanA: string;
  tabPlanB: string;
  rainBannerText: string;
  rainBackupUnavailable: string;
  rainPlanAlreadyIndoorToast: string;
  rainPlanNoAlternativesToast: string;
  switchedToPlanBNotice: string;
  switchedToPlanANotice: string;
  switchToPlanBCta: string;
  requestFullIndoorPlan: string;
  anotherPlanButton: string;
  costSummaryLabel: string;
  costKnownPrefix: string;
  costHasUnknownNote: string;
  postcardsCountLabel: string;

  // Postcard Card (B3)
  cardScheduledWindow: string;
  cardOfficialEnd: string;
  cardVenueLabel: string;
  cardDistanceLabel: string;
  cardPriceLabel: string;
  cardSourceLabel: string;
  cardIndoorTag: string;
  cardOutdoorTag: string;
  cardReplaceItem: string;
  cardRainBackupClip: string;
  cardRainBackupActive: string;
  cardRainBackupShort: string;
  cardRainBackupActiveShort: string;
  cardOpenDetailsAria: string;

  // Transit Connector (C1)
  transitWalk: string;
  transitPublic: string;
  transitTram: string;
  transitBus: string;
  transitBike: string;
  transitCar: string;
  transitTransfers: string;
  transitFromStart: string;
  returnToOrigin: string;
  returnDeparture: string;
  returnEstimatedArrival: string;
  transitBreakBefore: string;
  transitOpenRoute: string;
  transitMinutesUnit: string;

  // Map & Detail Sheet (C2, C3)
  mapSheetTitle: string;
  mapOriginMarker: string;
  mapLegendPlanA: string;
  mapLegendPlanB: string;
  detailCloseButton: string;
  detailBackdropCloseAria: string;
  detailDescriptionHeading: string;
  detailLocationHeading: string;
  detailAddressLabel: string;
  detailDistrictLabel: string;
  detailScheduleHeading: string;
  detailAccessibilityHeading: string;
  detailAccessibilityNoData: string;
  a11yStepFreeLabel: string;
  a11yStepFreeShort: string;
  a11yElevatorLabel: string;
  a11yToiletLabel: string;
  a11yToiletShort: string;
  a11yInductionLoopLabel: string;
  a11yInductionLoopShort: string;
  a11yNotesLabel: string;
  detailBackupHeading: string;
  detailUseBackupButton: string;
  detailRestorePrimaryButton: string;
  detailVisitSourceButton: string;

  // Right 1/8 Strip & Edit Drawer
  stripNotepadTitle: string;
  stripNotepadSubtitle: string;
  stripNotepadOpenButton: string;
  stripNotepadCloseButton: string;
  stripNotepadEditPrompt: string;
  stripNotepadEditDetails: string;
  drawerHeading: string;
  drawerQuickCommandsHeading: string;
  cmdCloser: string;
  cmdCheaper: string;
  cmdNoEvening: string;
  cmdIndoorOnly: string;
  drawerCustomCommandLabel: string;
  drawerCustomCommandPlaceholder: string;
  drawerApplyCommandButton: string;
  drawerBasePrefsHeading: string;
  drawerRecalculateButton: string;

  // Additional localized ARIA & status labels
  dismissNoticeAria: string;
  planVariantsAria: string;
  transitRainSwapNote: string;
  micPermissionDenied: string;
  mapFocusedSearchPin: string;

  // Profile modal & transport cost
  profileButton: string;
  profileModalTitle: string;
  profileModalSubtitle: string;
  profileEditButton: string;
  profileCloseButton: string;
  profileTransportLabel: string;
  profileHasPassLabel: string;
  profileHasDiscountLabel: string;
  profileDiscountPctLabel: string;
  profileSeniorFreeHint: string;
  profileCarFuelHint: string;
  profileFreeModeHint: string;
  profileBarriersHeading: string;
  profileSummaryYears: string;
  profileSummaryPass: string;
  profileSummaryDiscount: string;
  costEventsLabel: string;
  costTransitLabel: string;
  costTotalLabel: string;
}

export const TRANSLATIONS: Record<UiLanguage, TranslationDictionary> = {
  pl: {
    langCode: "pl",
    htmlLang: "pl",
    langLabelShort: "PL",
    langLabelFull: "Polski",

    noData: "brak danych",
    freePrice: "Bezpłatne",
    currencyPln: "zł",
    yes: "Tak",
    no: "Nie",

    appTitle: "Przywitaj Gdańsk!",
    appSubtitle: "Cyfrowe biurko mieszkańca",
    backToStartAria: "Wróć do biurka startowego i notesu",
    weatherLoading: "Pobieranie pogody...",
    weatherUnavailable: "Pogoda: brak połączenia z API",
    weatherRetryAria: "Odśwież prognozę pogody Gdańska",
    weatherRainChance: "opady",
    weatherRainAlertShort: "Możliwy deszcz",
    modeGroupLabel: "Profil rozmówcy i planu",
    modeStandard: "Standard",
    modeSenior: "Senior 60+",
    modeFamily: "Rodzina",
    a11yLargeText: "Duży tekst",
    a11yHighContrast: "Wysoki kontrast",
    languageSelectLabel: "Wybór języka interfejsu",

    notepadHeading: "Zaplanuj swój dzień w Gdańsku",
    notepadSubheading: "Wypełnij krótką kartkę lub podnieś słuchawkę obok",
    voiceFilledNotice:
      "Asystent głosowy wpisał parametry do notesu. Sprawdź kartkę i kliknij przycisk poniżej.",
    fieldOriginLabel: "1. Skąd ruszasz?",
    fieldOriginPlaceholder: "np. ul. Gościnna 5, Orunia",
    originUseGps: "Użyj mojej lokalizacji (GPS)",
    originLocatingGps: "Ustalanie dzielnicy...",
    originChooseDistrict: "Wybierz dzielnicę z listy",
    originSearchDistrictPlaceholder: "Szukaj spośród dzielnic Gdańska...",
    originCustomAddressHint: "Możesz też wpisać dokładny adres lub przystanek.",
    originSavedBadge: "Zapamiętano lokalnie",
    gpsOutsideGdanskNotice:
      "Lokalizacja poza obszarem Gdańska. Wpisz adres startowy lub wybierz dzielnicę.",
    gpsPermissionDenied:
      "Brak zgody na odczyt GPS w przeglądarce. Wybierz dzielnicę ręcznie.",
    gpsUnsupported: "Przeglądarka nie obsługuje geolokalizacji GPS.",

    fieldAgeLabel: "2. Wiek",
    fieldAgeUnit: "lat",
    ageSeniorHint: "Włączono udogodnienia profilu Senior 60+",
    ageDecreaseAria: "Zmniejsz wiek",
    ageIncreaseAria: "Zwiększ wiek",

    fieldWhenLabel: "1. Kiedy masz czas?",
    fieldTimeOfDayLabel: "Pora",
    timePresetMorning: "Rano",
    timePresetAfternoon: "Popołudnie",
    timePresetEvening: "Wieczór",
    timePresetAllDay: "Cały dzień",
    fieldHoursLabel: "3. Dostępne godziny",
    hoursFrom: "Od",
    hoursTo: "Do",
    hoursValidationError:
      "Godzina zakończenia musi być późniejsza niż godzina rozpoczęcia.",
    fieldDateLabel: "Dzień planu",
    dateToday: "Dziś",
    dateTomorrow: "Jutro",
    dateSaturday: "Sobota",
    dateSunday: "Niedziela",

    fieldBudgetLabel: "3. Maksymalny budżet",
    budgetFreeOnly: "0 zł (Tylko bezpłatne)",
    budgetNoLimit: "200+ zł (Bez limitu)",
    budgetUpTo: "do",

    fieldDistanceLabel: "4. Odległość od startu",
    distanceCloser: "Bliżej",
    distanceAny: "Dowolnie",
    distanceFarther: "Dalej",

    fieldInterestsLabel: "2. Co lubisz i na co masz ochotę?",
    interestsCustomPlaceholder: "Dopisz własne hasło, np. jazz, joga, ceramika...",
    interestMusic: "Muzyka",
    interestSport: "Sport i ruch",
    interestCulture: "Kultura",
    interestWorkshops: "Warsztaty",
    interestMeetings: "Spotkania",
    interestFamily: "Rodzina",

    moreOptionsToggle: "Więcej opcji (bariery, przesiadki, deszcz)",
    lessOptionsToggle: "Ukryj dodatkowe opcje",
    optStepFree: "Brak schodów / winda / wózek",
    optAvoidTransfers: "Unikaj przesiadek komunikacyjnych",
    optWithChildren: "Podróż z dziećmi",
    optIndoorOnly: "Tylko aktywności pod dachem",

    submitPlanButton: "Zaplanuj swój dzień",
    submitPlanBusy: "Układanie planu dnia...",

    phoneTitleStart: "Rozmowa z agentem",
    phoneSubtitleStart: "Rozmowa z agentem",
    phoneTitleWorkspace: "Rozmowa z agentem",
    phoneSubtitleWorkspace: "Rozmowa z agentem",
    phonePickUp: "Rozpocznij",
    phoneHangUp: "Zakończ",
    startWorkspaceConversation: "Rozpocznij rozmowę",
    workspaceConversationEmpty: "Naciśnij na telefon, aby rozpocząć rozmowę",
    stopMicrophone: "Zakończ rozmowę",
    phoneConnecting: "Łączenie z agentem...",
    phoneSpeaking: "Asystent mówi",
    phoneListening: "Słucham Cię...",
    phoneIdleHintStart:
      "Kliknij słuchawkę, powiedz skąd ruszasz i ile masz czasu, a następnie zatwierdź kartkę.",
    phoneIdleHintWorkspace: "Rozmowa z agentem",
    phoneHoldToTalk: "Trzymaj i mów",
    phoneHoldToTalkSpace: "Przytrzymaj i mów (Spacja)",
    phoneReleaseToMute: "Puść, aby wyciszyć",
    phoneMicMuted: "Mikrofon wyciszony",
    phoneUnmuteMic: "Odcisz mikrofon",
    phoneMuteMic: "Wycisz mikrofon",
    phonePttLabel: "Push-to-Talk (Spacja)",
    languageSwitchedNotice: "Zmieniono język interfejsu.",
    liveCaptionsLabel: "Napisy na żywo",
    liveCaptionsEmpty: "Napisy rozmowy pojawią się tutaj natychmiast po połączeniu.",
    speakerUser: "Ty",
    speakerAgent: "Pomocnik",

    loadingTitle: "Rozkładamy mapę Gdańska na biurku...",
    loadingSubtitle:
      "Sprawdzamy wydarzenia ze źródeł miejskich, dojazdy ZTM i prognozę pogody.",
    errorBackendTitle: "Brak połączenia z serwerem planu dnia",
    errorBackendDescription:
      "Nie udało się pobrać danych z backendu API (/api). Upewnij się, że serwer FastAPI działa na porcie 8000.",
    emptyPlanTitle: "Brak pasujących wydarzeń w wybranym oknie",
    emptyPlanDescription:
      "Żadne prawdziwe wydarzenie ze źródeł nie spełniło wszystkich filtrów. Poszerz godziny, budżet lub zmień dzielnicę.",
    retryButton: "Spróbuj ponownie",
    backToNotepadButton: "Wróć do notesu",

    tabPlanA: "Plan A",
    tabPlanB: "Plan B (Deszcz)",
    rainBannerText:
      "Prognoza zapowiada opady w Gdańsku — przygotowaliśmy wariant pod dachem.",
    rainBackupUnavailable: "Dla części punktów brakuje pasującego zamiennika pod dachem.",
    rainPlanAlreadyIndoorToast: "Twój Plan A jest już w pełni pod dachem — nie wymaga osobnego Planu B na deszcz.",
    rainPlanNoAlternativesToast: "Nie znaleziono alternatywnych wydarzeń pod dachem dla wybranych godzin i filtrów.",
    switchedToPlanBNotice: "Przełączono na gotowy Plan B (w razie deszczu). Możesz w każdej chwili wrócić do Planu A.",
    switchedToPlanANotice: "Przełączono z powrotem na Plan A.",
    switchToPlanBCta: "Pokaż Plan B",
    requestFullIndoorPlan: "Przelicz cały dzień pod dachem",
    anotherPlanButton: "Inny plan",
    costSummaryLabel: "Szacowany koszt dnia",
    costKnownPrefix: "Znane ceny",
    costHasUnknownNote: "część atrakcji: brak danych",
    postcardsCountLabel: "Punkty planu",

    cardScheduledWindow: "Harmonogram",
    cardOfficialEnd: "Koniec wg źródła",
    cardVenueLabel: "Miejsce",
    cardDistanceLabel: "Odległość",
    cardPriceLabel: "Cena",
    cardSourceLabel: "Źródło",
    cardIndoorTag: "Pod dachem",
    cardOutdoorTag: "Plener",
    cardReplaceItem: "Wymień punkt",
    cardRainBackupClip: "Spinacz Planu B: zamiennik na deszcz",
    cardRainBackupActive: "Aktywny zamiennik deszczowy (Plan B)",
    cardRainBackupShort: "Plan B: deszcz",
    cardRainBackupActiveShort: "Aktywny Plan B",
    cardOpenDetailsAria: "Otwórz kartę szczegółów wydarzenia na mapie",

    transitWalk: "Spacer",
    transitPublic: "Komunikacja ZTM",
    transitTram: "Tramwaj",
    transitBus: "Autobus",
    transitBike: "Rower",
    transitCar: "Samochód",
    transitTransfers: "Przesiadki",
    transitFromStart: "Wyruszenie z punktu startu",
    returnToOrigin: "Powrót do punktu startu",
    returnDeparture: "Wyjście o",
    returnEstimatedArrival: "Powrót około",
    transitBreakBefore: "Przerwa przed wejściem",
    transitOpenRoute: "Trasa na mapie",
    transitMinutesUnit: "min",

    mapSheetTitle: "Mapa planu dnia — Gdańsk",
    mapOriginMarker: "Punkt startu",
    mapLegendPlanA: "Trasa Planu A",
    mapLegendPlanB: "Trasa Planu B (Deszcz)",
    detailCloseButton: "Zamknij kartę",
    detailBackdropCloseAria: "Zamknij podgląd pocztówki",
    detailDescriptionHeading: "Opis wydarzenia",
    detailLocationHeading: "Lokalizacja i dojazd",
    detailAddressLabel: "Adres",
    detailDistrictLabel: "Dzielnica",
    detailScheduleHeading: "Czas i koszt",
    detailAccessibilityHeading: "Dostępność architektoniczna",
    detailAccessibilityNoData: "Brak danych o dostępności",
    a11yStepFreeLabel: "Brak schodów / podjazd",
    a11yStepFreeShort: "Bez schodów",
    a11yElevatorLabel: "Winda",
    a11yToiletLabel: "Toaleta dostępna dla OzN",
    a11yToiletShort: "Toaleta OzN",
    a11yInductionLoopLabel: "Pętla indukcyjna",
    a11yInductionLoopShort: "Pętla ind.",
    a11yNotesLabel: "Uwagi o barierach",
    detailBackupHeading: "Przygotowany zamiennik na deszcz (Plan B)",
    detailUseBackupButton: "Podmień na tę opcję pod dachem",
    detailRestorePrimaryButton: "Wróć do propozycji z Planu A",
    detailVisitSourceButton: "Otwórz stronę źródłową",

    stripNotepadTitle: "Notatnik",
    stripNotepadSubtitle: "Szybka korekta i filtry",
    stripNotepadOpenButton: "Otwórz korektę",
    stripNotepadCloseButton: "Schowaj kartkę",
    stripNotepadEditPrompt: "Zrób korektę",
    stripNotepadEditDetails: "Edytuj szczegóły",
    drawerHeading: "Korekta planu dnia na żywo",
    drawerQuickCommandsHeading: "Szybkie komendy (1 kliknięcie)",
    cmdCloser: "Coś bliżej",
    cmdCheaper: "Taniej",
    cmdNoEvening: "Bez wieczoru",
    cmdIndoorOnly: "Tylko pod dachem",
    drawerCustomCommandLabel: "Wpisz polecenie własnymi słowami",
    drawerCustomCommandPlaceholder: "np. coś spokojniejszego bez przesiadek...",
    drawerApplyCommandButton: "Zastosuj korektę",
    drawerBasePrefsHeading: "Zmień parametry bazowe i przelicz od nowa",
    drawerRecalculateButton: "Ułóż plan od nowa",

    dismissNoticeAria: "Zamknij komunikat",
    planVariantsAria: "Warianty planu dnia",
    transitRainSwapNote:
      "Zmieniono atrakcję na Plan B — przelicz dzień pod dachem, aby odświeżyć przystanki ZTM",
    micPermissionDenied:
      "Brak dostępu do mikrofonu w przeglądarce. Zezwól na mikrofon lub skorzystaj z notesu.",
    mapFocusedSearchPin: "Wybrane wydarzenie",

    profileButton: "Profil",
    profileModalTitle: "Twój profil",
    profileModalSubtitle:
      "Zapisywane automatycznie — nie musisz uzupełniać tego przy każdym planie.",
    profileEditButton: "Zmień profil",
    profileCloseButton: "Gotowe",
    profileTransportLabel: "Domyślny środek transportu",
    profileHasPassLabel: "Mam wykupiony bilet (nie wliczaj kosztu przejazdu)",
    profileHasDiscountLabel: "Mam zniżkę na bilety (%)",
    profileDiscountPctLabel: "Wysokość zniżki (%)",
    profileSeniorFreeHint: "Od 70. roku życia przejazdy ZTM Gdańsk są bezpłatne (0 zł).",
    profileCarFuelHint:
      "Szacowany koszt paliwa (ok. 0,55 zł/km w obie strony) wliczy się do budżetu.",
    profileFreeModeHint: "Przejazd rowerem lub pieszo jest bezpłatny (0 zł).",
    profileBarriersHeading: "Bariery i stałe preferencje",
    profileSummaryYears: "lat",
    profileSummaryPass: "bilet",
    profileSummaryDiscount: "zniżka",
    costEventsLabel: "Wydarzenia",
    costTransitLabel: "Dojazd",
    costTotalLabel: "Łącznie",
  },

  en: {
    langCode: "en",
    htmlLang: "en",
    langLabelShort: "EN",
    langLabelFull: "English",

    noData: "no data",
    freePrice: "Free",
    currencyPln: "PLN",
    yes: "Yes",
    no: "No",

    appTitle: "Przywitaj Gdańsk!",
    appSubtitle: "Resident's Activity Desk",
    backToStartAria: "Return to starting desk and notepad",
    weatherLoading: "Loading weather...",
    weatherUnavailable: "Weather: API offline",
    weatherRetryAria: "Refresh Gdańsk weather forecast",
    weatherRainChance: "precip.",
    weatherRainAlertShort: "Rain expected",
    modeGroupLabel: "Companion & plan profile",
    modeStandard: "Standard",
    modeSenior: "Senior 60+",
    modeFamily: "Family",
    a11yLargeText: "Large text",
    a11yHighContrast: "High contrast",
    languageSelectLabel: "Interface language selector",

    notepadHeading: "Plan your day in Gdańsk",
    notepadSubheading: "Fill out the notepad or pick up the corded phone beside it",
    voiceFilledNotice:
      "Voice assistant filled in your notepad. Review the fields and click the button below.",
    fieldOriginLabel: "1. Where are you starting from?",
    fieldOriginPlaceholder: "District, stop, or street in Gdańsk",
    originUseGps: "Use my current location (GPS)",
    originLocatingGps: "Finding district...",
    originChooseDistrict: "Pick a district from list",
    originSearchDistrictPlaceholder: "Filter Gdańsk districts...",
    originCustomAddressHint: "You can also type any street address or transit stop.",
    originSavedBadge: "Saved locally",
    gpsOutsideGdanskNotice:
      "Your location is outside the Gdańsk area. Enter a starting address or choose a district.",
    gpsPermissionDenied:
      "Browser GPS permission denied. Please choose a district manually.",
    gpsUnsupported: "Geolocation is not supported by this browser.",

    fieldAgeLabel: "2. Age",
    fieldAgeUnit: "yrs",
    ageSeniorHint: "Senior 60+ comfort mode activated",
    ageDecreaseAria: "Decrease age",
    ageIncreaseAria: "Increase age",

    fieldWhenLabel: "1. When are you free?",
    fieldTimeOfDayLabel: "Time",
    timePresetMorning: "Morning",
    timePresetAfternoon: "Afternoon",
    timePresetEvening: "Evening",
    timePresetAllDay: "All day",
    fieldHoursLabel: "3. Available hours",
    hoursFrom: "From",
    hoursTo: "Until",
    hoursValidationError: "End time must be later than start time.",
    fieldDateLabel: "Plan date",
    dateToday: "Today",
    dateTomorrow: "Tomorrow",
    dateSaturday: "Saturday",
    dateSunday: "Sunday",

    fieldBudgetLabel: "3. Maximum budget",
    budgetFreeOnly: "0 PLN (Free events only)",
    budgetNoLimit: "200+ PLN (No limit)",
    budgetUpTo: "up to",

    fieldDistanceLabel: "4. Distance from start",
    distanceCloser: "Closer",
    distanceAny: "Anywhere",
    distanceFarther: "Farther",

    fieldInterestsLabel: "2. Interests & mood",
    interestsCustomPlaceholder: "Add keywords, e.g. jazz, yoga, pottery...",
    interestMusic: "Music",
    interestSport: "Sports & active",
    interestCulture: "Culture",
    interestWorkshops: "Workshops",
    interestMeetings: "Meetups",
    interestFamily: "Family",

    moreOptionsToggle: "More options (accessibility, transfers, rain)",
    lessOptionsToggle: "Hide extra options",
    optStepFree: "Step-free / elevator / stroller",
    optAvoidTransfers: "Avoid transit transfers",
    optWithChildren: "Traveling with children",
    optIndoorOnly: "Indoor activities only",

    submitPlanButton: "Plan your day",
    submitPlanBusy: "Building itinerary...",

    phoneTitleStart: "Talk to agent",
    phoneSubtitleStart: "Talk to agent",
    phoneTitleWorkspace: "Talk to agent",
    phoneSubtitleWorkspace: "Talk to agent",
    phonePickUp: "Start",
    phoneHangUp: "End",
    startWorkspaceConversation: "Start conversation",
    workspaceConversationEmpty: "Press the phone to start a conversation",
    stopMicrophone: "End conversation",
    phoneConnecting: "Connecting...",
    phoneSpeaking: "Assistant speaking",
    phoneListening: "Listening...",
    phoneIdleHintStart:
      "Pick up the handset, tell us your starting district and free hours, then click Plan your day.",
    phoneIdleHintWorkspace: "Talk to agent",
    phoneHoldToTalk: "Hold to talk",
    phoneHoldToTalkSpace: "Hold to talk (Space)",
    phoneReleaseToMute: "Release to mute",
    phoneMicMuted: "Microphone muted",
    phoneUnmuteMic: "Unmute microphone",
    phoneMuteMic: "Mute microphone",
    phonePttLabel: "Push-to-Talk (Space)",
    languageSwitchedNotice: "Interface language updated.",
    liveCaptionsLabel: "Live captions",
    liveCaptionsEmpty: "Live conversation captions appear here once connected.",
    speakerUser: "You",
    speakerAgent: "Assistant",

    loadingTitle: "Unfolding the Gdańsk map on your desk...",
    loadingSubtitle:
      "Checking verified local event sources, ZTM transit stops, and hourly weather.",
    errorBackendTitle: "Cannot reach itinerary backend",
    errorBackendDescription:
      "Failed to fetch live data from /api. Make sure the FastAPI backend is running on port 8000.",
    emptyPlanTitle: "No matching events in this window",
    emptyPlanDescription:
      "No verified local events matched all filters. Try widening your hours, budget, or district.",
    retryButton: "Try again",
    backToNotepadButton: "Back to notepad",

    tabPlanA: "Plan A",
    tabPlanB: "Plan B (Rain)",
    rainBannerText:
      "Rain forecasted in Gdańsk — indoor backup options are ready.",
    rainBackupUnavailable: "Some stops have no matching indoor alternative.",
    rainPlanAlreadyIndoorToast: "Your Plan A is already completely indoors — no separate rainy-day Plan B is needed.",
    rainPlanNoAlternativesToast: "No alternative indoor events were found for the selected hours and filters.",
    switchedToPlanBNotice: "Switched to the ready-made Plan B (rainy day). You can switch back to Plan A anytime.",
    switchedToPlanANotice: "Switched back to Plan A.",
    switchToPlanBCta: "Show Plan B",
    requestFullIndoorPlan: "Rebuild full indoor plan",
    anotherPlanButton: "Another plan",
    costSummaryLabel: "Estimated day cost",
    costKnownPrefix: "Known prices",
    costHasUnknownNote: "some items: no data",
    postcardsCountLabel: "Itinerary stops",

    cardScheduledWindow: "Scheduled",
    cardOfficialEnd: "Official end",
    cardVenueLabel: "Venue",
    cardDistanceLabel: "Distance",
    cardPriceLabel: "Price",
    cardSourceLabel: "Source",
    cardIndoorTag: "Indoor",
    cardOutdoorTag: "Outdoor",
    cardReplaceItem: "Swap stop",
    cardRainBackupClip: "Plan B paperclip: indoor rain backup",
    cardRainBackupActive: "Active indoor rain backup (Plan B)",
    cardRainBackupShort: "Plan B: rain",
    cardRainBackupActiveShort: "Plan B active",
    cardOpenDetailsAria: "Open detailed event card on the map",

    transitWalk: "Walk",
    transitPublic: "ZTM Transit",
    transitTram: "Tram",
    transitBus: "Bus",
    transitBike: "Bicycle",
    transitCar: "Car",
    transitTransfers: "Transfers",
    transitFromStart: "Departing from origin",
    returnToOrigin: "Return to starting point",
    returnDeparture: "Leave at",
    returnEstimatedArrival: "Arrive around",
    transitBreakBefore: "Break before start",
    transitOpenRoute: "Route map",
    transitMinutesUnit: "min",

    mapSheetTitle: "Gdańsk Day Itinerary Map",
    mapOriginMarker: "Starting point",
    mapLegendPlanA: "Plan A route",
    mapLegendPlanB: "Plan B (Rain) route",
    detailCloseButton: "Close card",
    detailBackdropCloseAria: "Close postcard view",
    detailDescriptionHeading: "Event description",
    detailLocationHeading: "Venue & transit",
    detailAddressLabel: "Address",
    detailDistrictLabel: "District",
    detailScheduleHeading: "Schedule & price",
    detailAccessibilityHeading: "Architectural accessibility",
    detailAccessibilityNoData: "No accessibility information available",
    a11yStepFreeLabel: "Step-free access / ramp",
    a11yStepFreeShort: "Step-free",
    a11yElevatorLabel: "Elevator",
    a11yToiletLabel: "Accessible restroom",
    a11yToiletShort: "Accessible WC",
    a11yInductionLoopLabel: "Induction loop",
    a11yInductionLoopShort: "Hearing loop",
    a11yNotesLabel: "Barrier notes",
    detailBackupHeading: "Prepared rainy-day indoor backup (Plan B)",
    detailUseBackupButton: "Switch to this indoor backup",
    detailRestorePrimaryButton: "Restore Plan A event",
    detailVisitSourceButton: "Open official source",

    stripNotepadTitle: "Notepad",
    stripNotepadSubtitle: "Quick edits & filters",
    stripNotepadOpenButton: "Open edits",
    stripNotepadCloseButton: "Hide sheet",
    stripNotepadEditPrompt: "Make changes",
    stripNotepadEditDetails: "Edit details",
    drawerHeading: "Adjust your day plan live",
    drawerQuickCommandsHeading: "Quick commands (1-click)",
    cmdCloser: "Closer to me",
    cmdCheaper: "Cheaper",
    cmdNoEvening: "No evening",
    cmdIndoorOnly: "Indoor only",
    drawerCustomCommandLabel: "Type a modification command",
    drawerCustomCommandPlaceholder: "e.g. something calmer without transfers...",
    drawerApplyCommandButton: "Apply change",
    drawerBasePrefsHeading: "Edit base parameters & rebuild",
    drawerRecalculateButton: "Rebuild plan",

    dismissNoticeAria: "Dismiss notice",
    planVariantsAria: "Day plan variants",
    transitRainSwapNote:
      "Switched to Plan B venue — rebuild indoor plan to refresh ZTM stops",
    micPermissionDenied:
      "Microphone access denied or unavailable. Enable microphone permissions or use the notepad.",
    mapFocusedSearchPin: "Selected event",

    profileButton: "Profile",
    profileModalTitle: "Your profile",
    profileModalSubtitle:
      "Saved automatically — no need to re-enter this every time you plan.",
    profileEditButton: "Edit profile",
    profileCloseButton: "Done",
    profileTransportLabel: "Default transport mode",
    profileHasPassLabel: "I have a transit pass (exclude fare from cost)",
    profileHasDiscountLabel: "I have a ticket discount (%)",
    profileDiscountPctLabel: "Discount (%)",
    profileSeniorFreeHint: "From age 70+, ZTM Gdansk public transit is free (0 PLN).",
    profileCarFuelHint:
      "Estimated fuel cost (~0.55 PLN/km round-trip) is included in the budget.",
    profileFreeModeHint: "Cycling or walking is free (0 PLN).",
    profileBarriersHeading: "Barriers and standing preferences",
    profileSummaryYears: "yrs",
    profileSummaryPass: "pass",
    profileSummaryDiscount: "discount",
    costEventsLabel: "Events",
    costTransitLabel: "Transit",
    costTotalLabel: "Total",
  },

  ua: {
    langCode: "ua",
    htmlLang: "uk",
    langLabelShort: "UA",
    langLabelFull: "Українська",

    noData: "немає даних",
    freePrice: "Безкоштовно",
    currencyPln: "зл",
    yes: "Так",
    no: "Ні",

    appTitle: "Przywitaj Gdańsk!",
    appSubtitle: "Цифровий стіл мешканця",
    backToStartAria: "Повернутися до початкового столу та записника",
    weatherLoading: "Завантаження погоди...",
    weatherUnavailable: "Погода: немає зв'язку з API",
    weatherRetryAria: "Оновити прогноз погоди у Гданську",
    weatherRainChance: "опади",
    weatherRainAlertShort: "Можливий дощ",
    modeGroupLabel: "Профіль розмови та плану",
    modeStandard: "Стандарт",
    modeSenior: "Сеньйор 60+",
    modeFamily: "Родина",
    a11yLargeText: "Великий шрифт",
    a11yHighContrast: "Високий контраст",
    languageSelectLabel: "Вибір мови інтерфейсу",

    notepadHeading: "Сплануйте свій день у Гданську",
    notepadSubheading: "Заповніть коротку картку або підніміть слухавку поруч",
    voiceFilledNotice:
      "Голосовий помічник заповнив поля записника. Перевірте дані та натисніть кнопку нижче.",
    fieldOriginLabel: "1. Звідки вирушаєте?",
    fieldOriginPlaceholder: "Район, зупинка або вулиця у Гданську",
    originUseGps: "Використати мою локацію (GPS)",
    originLocatingGps: "Визначення району...",
    originChooseDistrict: "Обрати район зі списку",
    originSearchDistrictPlaceholder: "Пошук району Гданська...",
    originCustomAddressHint: "Можна також ввести точну адресу або зупинку.",
    originSavedBadge: "Збережено локально",
    gpsOutsideGdanskNotice:
      "Ваше місцезнаходження поза межами Гданська. Введіть початкову адресу або виберіть район.",
    gpsPermissionDenied:
      "Немає доступу до GPS у браузері. Оберіть район вручну.",
    gpsUnsupported: "Браузер не підтримує геолокацію GPS.",

    fieldAgeLabel: "2. Вік",
    fieldAgeUnit: "років",
    ageSeniorHint: "Увімкнено зручний режим Сеньйор 60+",
    ageDecreaseAria: "Зменшити вік",
    ageIncreaseAria: "Збільшити вік",

    fieldWhenLabel: "1. Коли ви вільні?",
    fieldTimeOfDayLabel: "Пора",
    timePresetMorning: "Ранок",
    timePresetAfternoon: "День",
    timePresetEvening: "Вечір",
    timePresetAllDay: "Увесь день",
    fieldHoursLabel: "3. Вільні години",
    hoursFrom: "Від",
    hoursTo: "До",
    hoursValidationError: "Час завершення має бути пізнішим за час початку.",
    fieldDateLabel: "День плану",
    dateToday: "Сьогодні",
    dateTomorrow: "Завтра",
    dateSaturday: "Субота",
    dateSunday: "Неділя",

    fieldBudgetLabel: "3. Максимальний бюджет",
    budgetFreeOnly: "0 зл (Лише безкоштовні)",
    budgetNoLimit: "200+ зл (Без ліміту)",
    budgetUpTo: "до",

    fieldDistanceLabel: "4. Відстань від старту",
    distanceCloser: "Ближче",
    distanceAny: "Будь-де",
    distanceFarther: "Далі",

    fieldInterestsLabel: "2. Що вам подобається?",
    interestsCustomPlaceholder: "Додайте власні слова, напр. джаз, йога, кераміка...",
    interestMusic: "Музика",
    interestSport: "Спорт і рух",
    interestCulture: "Культура",
    interestWorkshops: "Майстер-класи",
    interestMeetings: "Зустрічі",
    interestFamily: "Родина",

    moreOptionsToggle: "Більше опцій (бар'єри, пересадки, дощ)",
    lessOptionsToggle: "Сховати додаткові опції",
    optStepFree: "Без сходів / ліфт / візок",
    optAvoidTransfers: "Уникати пересадок у транспорті",
    optWithChildren: "Подорож із дітьми",
    optIndoorOnly: "Лише під дахом",

    submitPlanButton: "Спланувати свій день",
    submitPlanBusy: "Складаємо план дня...",

    phoneTitleStart: "Розмова з агентом",
    phoneSubtitleStart: "Розмова з агентом",
    phoneTitleWorkspace: "Розмова з агентом",
    phoneSubtitleWorkspace: "Розмова з агентом",
    phonePickUp: "Почати",
    phoneHangUp: "Завершити",
    startWorkspaceConversation: "Розпочати розмову",
    workspaceConversationEmpty: "Натисніть на телефон, щоб розпочати розмову",
    stopMicrophone: "Завершити розмову",
    phoneConnecting: "З'єднання...",
    phoneSpeaking: "Помічник говорить",
    phoneListening: "Слухаю вас...",
    phoneIdleHintStart:
      "Натисніть слухавку, скажіть звідки вирушаєте та скільки маєте часу, а потім підтвердьте картку.",
    phoneIdleHintWorkspace: "Розмова з агентом",
    phoneHoldToTalk: "Тримайте і говоріть",
    phoneHoldToTalkSpace: "Тримайте і говоріть (Пробіл)",
    phoneReleaseToMute: "Відпустіть, щоб вимкнути",
    phoneMicMuted: "Мікрофон вимкнено",
    phoneUnmuteMic: "Увімкнути мікрофон",
    phoneMuteMic: "Вимкнути мікрофон",
    phonePttLabel: "Push-to-Talk (Пробіл)",
    languageSwitchedNotice: "Мову інтерфейсу змінено.",
    liveCaptionsLabel: "Субтитри наживо",
    liveCaptionsEmpty: "Текст розмови з'явиться тут одразу після з'єднання.",
    speakerUser: "Ви",
    speakerAgent: "Помічник",

    loadingTitle: "Розкладаємо мапу Гданська на столі...",
    loadingSubtitle:
      "Перевіряємо події з міських джерел, маршрути ZTM та прогноз погоди.",
    errorBackendTitle: "Немає з'єднання із сервером планування",
    errorBackendDescription:
      "Не вдалося отримати дані з API (/api). Переконайтеся, що сервер FastAPI працює на порту 8000.",
    emptyPlanTitle: "Немає подій для обраних фільтрів",
    emptyPlanDescription:
      "Жодна реальна подія не відповідає всім умовам. Розширте години, бюджет або змініть район.",
    retryButton: "Спробувати знову",
    backToNotepadButton: "Повернутися до записника",

    tabPlanA: "План А",
    tabPlanB: "План Б (Дощ)",
    rainBannerText:
      "Прогноз обіцяє опади у Гданську — підготовлено варіант під дахом.",
    rainBackupUnavailable: "Для частини пунктів немає відповідної альтернативи під дахом.",
    rainPlanAlreadyIndoorToast: "Ваш План A вже повністю у приміщенні — окремий План B на дощ не потрібен.",
    rainPlanNoAlternativesToast: "Не знайдено альтернативних подій у приміщенні для вибраних годин і фільтрів.",
    switchedToPlanBNotice: "Перемкнуто на готовий План B (на випадок дощу). Ви можете будь-коли повернутися до Плану A.",
    switchedToPlanANotice: "Повернуто до Плану A.",
    switchToPlanBCta: "Показати План Б",
    requestFullIndoorPlan: "Перерахувати весь день під дахом",
    anotherPlanButton: "Інший план",
    costSummaryLabel: "Орієнтовна вартість дня",
    costKnownPrefix: "Відомі ціни",
    costHasUnknownNote: "частина подій: немає даних",
    postcardsCountLabel: "Пункти плану",

    cardScheduledWindow: "Розклад",
    cardOfficialEnd: "Кінець за джерелом",
    cardVenueLabel: "Місце",
    cardDistanceLabel: "Відстань",
    cardPriceLabel: "Ціна",
    cardSourceLabel: "Джерело",
    cardIndoorTag: "Під дахом",
    cardOutdoorTag: "Просто неба",
    cardReplaceItem: "Замінити пункт",
    cardRainBackupClip: "Скріпка Плану Б: заміна на дощ",
    cardRainBackupActive: "Активна заміна на дощ (План Б)",
    cardRainBackupShort: "План Б: дощ",
    cardRainBackupActiveShort: "Активний План Б",
    cardOpenDetailsAria: "Відкрити детальну картку події на мапі",

    transitWalk: "Пішки",
    transitPublic: "Транспорт ZTM",
    transitTram: "Трамвай",
    transitBus: "Автобус",
    transitBike: "Велосипед",
    transitCar: "Автомобіль",
    transitTransfers: "Пересадки",
    transitFromStart: "Виїзд із точки старту",
    returnToOrigin: "Повернення до місця старту",
    returnDeparture: "Вирушити о",
    returnEstimatedArrival: "Повернення близько",
    transitBreakBefore: "Перерва перед початком",
    transitOpenRoute: "Маршрут на мапі",
    transitMinutesUnit: "хв",

    mapSheetTitle: "Мапа плану дня — Гданськ",
    mapOriginMarker: "Точка старту",
    mapLegendPlanA: "Маршрут Плану А",
    mapLegendPlanB: "Маршрут Плану Б (Дощ)",
    detailCloseButton: "Закрити картку",
    detailBackdropCloseAria: "Закрити перегляд листівки",
    detailDescriptionHeading: "Опис події",
    detailLocationHeading: "Локація та доїзд",
    detailAddressLabel: "Адреса",
    detailDistrictLabel: "Район",
    detailScheduleHeading: "Час і вартість",
    detailAccessibilityHeading: "Архітектурна доступність",
    detailAccessibilityNoData: "Немає даних про доступність",
    a11yStepFreeLabel: "Без сходів / пандус",
    a11yStepFreeShort: "Без сходів",
    a11yElevatorLabel: "Ліфт",
    a11yToiletLabel: "Доступний туалет",
    a11yToiletShort: "Туалет OzN",
    a11yInductionLoopLabel: "Індукційна петля",
    a11yInductionLoopShort: "Петля інд.",
    a11yNotesLabel: "Примітки про бар'єри",
    detailBackupHeading: "Підготовлена заміна на випадок дощу (План Б)",
    detailUseBackupButton: "Замінити на цей варіант під дахом",
    detailRestorePrimaryButton: "Повернути подію з Плану А",
    detailVisitSourceButton: "Відкрити сторінку джерела",

    stripNotepadTitle: "Записник",
    stripNotepadSubtitle: "Швидкі зміни та фільтри",
    stripNotepadOpenButton: "Відкрити зміни",
    stripNotepadCloseButton: "Сховати картку",
    stripNotepadEditPrompt: "Зробити зміни",
    stripNotepadEditDetails: "Редагувати деталі",
    drawerHeading: "Коригування плану наживо",
    drawerQuickCommandsHeading: "Швидкі команди (1 клік)",
    cmdCloser: "Щось ближче",
    cmdCheaper: "Дешевше",
    cmdNoEvening: "Без вечора",
    cmdIndoorOnly: "Лише під дахом",
    drawerCustomCommandLabel: "Напишіть побажання власними словами",
    drawerCustomCommandPlaceholder: "напр. щось спокійніше без пересадок...",
    drawerApplyCommandButton: "Застосувати зміну",
    drawerBasePrefsHeading: "Змінити базові параметри та перерахувати",
    drawerRecalculateButton: "Скласти план наново",

    dismissNoticeAria: "Закрити повідомлення",
    planVariantsAria: "Варіанти плану дня",
    transitRainSwapNote:
      "Змінено місце на План Б — перерахуйте день під дахом для зупинок ZTM",
    micPermissionDenied:
      "Немає доступу до мікрофона у браузері. Дозвольте мікрофон або скористайтеся записником.",
    mapFocusedSearchPin: "Обрана подія",

    profileButton: "Профіль",
    profileModalTitle: "Ваш профіль",
    profileModalSubtitle:
      "Зберігається автоматично — не потрібно заповнювати щоразу.",
    profileEditButton: "Змінити профіль",
    profileCloseButton: "Готово",
    profileTransportLabel: "Основний транспорт",
    profileHasPassLabel: "У мене є проїзний квиток (не враховувати вартість проїзду)",
    profileHasDiscountLabel: "У мене є знижка на квитки (%)",
    profileDiscountPctLabel: "Розмір знижки (%)",
    profileSeniorFreeHint: "З 70 років проїзд у ZTM Гданськ безкоштовний (0 zł).",
    profileCarFuelHint:
      "Орієнтовна вартість пального (~0,55 zł/км в обидва боки) входить у бюджет.",
    profileFreeModeHint: "Велосипед і піші прогулянки безкоштовні (0 zł).",
    profileBarriersHeading: "Бар'єри та постійні вподобання",
    profileSummaryYears: "р.",
    profileSummaryPass: "проїзний",
    profileSummaryDiscount: "знижка",
    costEventsLabel: "Події",
    costTransitLabel: "Доїзд",
    costTotalLabel: "Разом",
  },

  csb: {
    langCode: "csb",
    htmlLang: "csb",
    langLabelShort: "CSB",
    langLabelFull: "Kaszëbsczi",

    noData: "felënk pòdôwków",
    freePrice: "Za darmo",
    currencyPln: "zł",
    yes: "Jo",
    no: "Nié",

    appTitle: "Przywitaj Gdańsk!",
    appSubtitle: "Cyfrowé biórkò mieszkóńca",
    backToStartAria: "Wrócë do startowégò biórka i notésu",
    weatherLoading: "Ładowanié pògòdë...",
    weatherUnavailable: "Pògòda: felënk pòłączenia z API",
    weatherRetryAria: "Òdswiéżë prognozã pògòdë w Gduńskù",
    weatherRainChance: "òpadë",
    weatherRainAlertShort: "Mòżlëwi deszcz",
    modeGroupLabel: "Profil rozmòwcë i planu",
    modeStandard: "Standard",
    modeSenior: "Senior 60+",
    modeFamily: "Rodzëzna",
    a11yLargeText: "Wiôldżi tekst",
    a11yHighContrast: "Wësoczi kòntrast",
    languageSelectLabel: "Wëbiérk jãzëka interfejsu",

    notepadHeading: "Zaplanëjë swój dzéń w Gduńskù",
    notepadSubheading: "Wëpełni krótką kôrtkã abò pòdniész słëchôwkã kòl ni",
    voiceFilledNotice:
      "Głosowi pòmòcnik wpisôł parametrë do notésu. Sprôwdzë kôrtkã i klëkni knąpã niżi.",
    fieldOriginLabel: "1. Skądka rëszôsz?",
    fieldOriginPlaceholder: "Dzélëca, przëstónk abò ùlëca w Gduńskù",
    originUseGps: "Ùżëjë mòji lokalizacji (GPS)",
    originLocatingGps: "Szëkanié dzélëcë...",
    originChooseDistrict: "Wëbierzë dzélëcã z lëstë",
    originSearchDistrictPlaceholder: "Szëkôj westrzód dzélëców Gduńska...",
    originCustomAddressHint: "Mòżesz téż wpisac dokładną adresã abò przëstónk.",
    originSavedBadge: "Spamiãtóné lokalno",
    gpsOutsideGdanskNotice:
      "Lokalizacjô bùten Gduńska. Wpisz adres abò wëbierz dzélëcã.",
    gpsPermissionDenied:
      "Felënk zgòdë na GPS w przezérnikù. Wëbierzë dzélëcã rãczno.",
    gpsUnsupported: "Przezérnik nié òbsługùje geolokalizacji GPS.",

    fieldAgeLabel: "2. Lata (wiek)",
    fieldAgeUnit: "lat",
    ageSeniorHint: "Włączono ùdogòdnienia profilu Senior 60+",
    ageDecreaseAria: "Zmiészë wiek",
    ageIncreaseAria: "Zwiãkszë wiek",

    fieldWhenLabel: "1. Czedë môsz czas?",
    fieldTimeOfDayLabel: "Pòra",
    timePresetMorning: "Rano",
    timePresetAfternoon: "Pòpôłnié",
    timePresetEvening: "Wieczór",
    timePresetAllDay: "Całi dzéń",
    fieldHoursLabel: "3. Czas do dyspozycji",
    hoursFrom: "Òd",
    hoursTo: "Do",
    hoursValidationError:
      "Gòdzëna zakùńczenia mùszi bëc pózniészô jak gòdzëna zaczãcô.",
    fieldDateLabel: "Dzéń planu",
    dateToday: "Dzys",
    dateTomorrow: "Witro",
    dateSaturday: "Sobòta",
    dateSunday: "Niedzela",

    fieldBudgetLabel: "3. Maksymalny bùdżet",
    budgetFreeOnly: "0 zł (Blós za darmo)",
    budgetNoLimit: "200+ zł (Bez limitu)",
    budgetUpTo: "do",

    fieldDistanceLabel: "4. Dalekòsc òd startu",
    distanceCloser: "Blëżi",
    distanceAny: "Dowòlno",
    distanceFarther: "Dali",

    fieldInterestsLabel: "2. Co lubisz i na co môsz chãc?",
    interestsCustomPlaceholder: "Dopiszë swòje słowò, np. jazz, joga, ceramika...",
    interestMusic: "Mùzyka",
    interestSport: "Spòrt i rëch",
    interestCulture: "Kùltura",
    interestWorkshops: "Warsztatë",
    interestMeetings: "Spòtkania",
    interestFamily: "Rodzëzna",

    moreOptionsToggle: "Wicy òpcji (barierë, przesôdczi, deszcz)",
    lessOptionsToggle: "Schòwôj dodôwkòwé òpcje",
    optStepFree: "Bez schòdów / winda / wózk",
    optAvoidTransfers: "Ùnikôj przesôdków w kòmùnikacji",
    optWithChildren: "Wanożba z dzecama",
    optIndoorOnly: "Blós aktiwnoscë pòd dachã",

    submitPlanButton: "Zaplanëjë swój dzéń",
    submitPlanBusy: "Ùkładanié planu dnia...",

    phoneTitleStart: "Rozmòwa z agentã",
    phoneSubtitleStart: "Rozmòwa z agentã",
    phoneTitleWorkspace: "Rozmòwa z agentã",
    phoneSubtitleWorkspace: "Rozmòwa z agentã",
    phonePickUp: "Zacznij",
    phoneHangUp: "Skùńczë",
    startWorkspaceConversation: "Zacznij rozmòwã",
    workspaceConversationEmpty: "Nacësni na telefón, żebë zacząc rozmòwã",
    stopMicrophone: "Skùńczë rozmòwã",
    phoneConnecting: "Łączenié z pòmòcnikã...",
    phoneSpeaking: "Pòmòcnik gôdô",
    phoneListening: "Słëchóm Ce...",
    phoneIdleHintStart:
      "Klëkni słëchôwkã, pòwiédz skądka rëszôsz i wiele môsz czasu, a pòtemù zatwierdzë kôrtkã.",
    phoneIdleHintWorkspace: "Rozmòwa z agentã",
    phoneHoldToTalk: "Trzëmôj i gôdôj",
    phoneHoldToTalkSpace: "Trzëmôj i gôdôj (Spacjô)",
    phoneReleaseToMute: "Pùscë, żebë wëcëszëc",
    phoneMicMuted: "Mikrofón wëcëszony",
    phoneUnmuteMic: "Òdcëszë mikrofón",
    phoneMuteMic: "Wëcëszë mikrofón",
    phonePttLabel: "Push-to-Talk (Spacjô)",
    languageSwitchedNotice: "Zmieniono jãzëk interfejsu.",
    liveCaptionsLabel: "Napisë na żëwò",
    liveCaptionsEmpty: "Napisë rozmòwë pòkôżą sã tuwò zarô pò pòłączenim.",
    speakerUser: "Të",
    speakerAgent: "Pòmòcnik",

    loadingTitle: "Rozkładómë kôrtã Gduńska na biórkù...",
    loadingSubtitle:
      "Sprôwdzómë wëdarzenia z miejsczich zdrzódłów, dojazdë ZTM i prognozã pògòdë.",
    errorBackendTitle: "Felënk pòłączenia z serwerã planu dnia",
    errorBackendDescription:
      "Nié darzëło sã pòbrac pòdôwków z backendu API (/api). Ùgwësni sã, że serwer FastAPI robi na pòrce 8000.",
    emptyPlanTitle: "Felënk pasownëch wëdarzeniów w tim czasu",
    emptyPlanDescription:
      "Żódné prôwdzëwé wëdarzenié nié spełniło wszëtczich filtrów. Rozszérzë gòdzënë, bùdżet abò zmiéń dzélëcã.",
    retryButton: "Spróbùjë znowa",
    backToNotepadButton: "Wrócë do notésu",

    tabPlanA: "Plan A",
    tabPlanB: "Plan B (Deszcz)",
    rainBannerText:
      "Prognoza zapòwiôdô deszcz w Gduńskù — mómë rëchtowóny wariant pòd dachã.",
    rainBackupUnavailable: "Dlô niejednëch pùnktów felëje pasowny wariant pòd dachã.",
    rainPlanAlreadyIndoorToast: "Twój Plón A je ju całowno pòd dachã — nie brëkùjesz òsobnégò Plónu B na deszcz.",
    rainPlanNoAlternativesToast: "Nie nalazłë sã żódné alternatiwné wëdarzenia pòd dachã dlô wëbrónëch gòdzën i filtrów.",
    switchedToPlanBNotice: "Przełączono na gòtowi Plón B (w razu deszczu). Mòżesz w kôżdi chùtce wrócëc do Plónu A.",
    switchedToPlanANotice: "Przełączono nazôd na Plón A.",
    switchToPlanBCta: "Pòkôżë Plan B",
    requestFullIndoorPlan: "Przelëczë całi dzéń pòd dachã",
    anotherPlanButton: "Jinny plan",
    costSummaryLabel: "Szacowóny kòszt dnia",
    costKnownPrefix: "Znóné cenë",
    costHasUnknownNote: "dzél atrakcji: felënk pòdôwków",
    postcardsCountLabel: "Pùnktë planu",

    cardScheduledWindow: "Harmònogram",
    cardOfficialEnd: "Kùńc wg zdrzódła",
    cardVenueLabel: "Miejscé",
    cardDistanceLabel: "Dalekòsc",
    cardPriceLabel: "Cena",
    cardSourceLabel: "Zdrzódło",
    cardIndoorTag: "Pòd dachã",
    cardOutdoorTag: "Bùten",
    cardReplaceItem: "Wëmieni pùnkt",
    cardRainBackupClip: "Spinôcz Planu B: zamiennik na deszcz",
    cardRainBackupActive: "Aktiwny zamiennik na deszcz (Plan B)",
    cardRainBackupShort: "Plan B: deszcz",
    cardRainBackupActiveShort: "Aktiwny Plan B",
    cardOpenDetailsAria: "Òtemkni kôrtã detalów wëdarzenia na kôrce",

    transitWalk: "Pieszò",
    transitPublic: "Kòmùnikacjô ZTM",
    transitTram: "Tramwaj",
    transitBus: "Aùtobùs",
    transitBike: "Rower",
    transitCar: "Aùto",
    transitTransfers: "Przesôdczi",
    transitFromStart: "Wërëszenié z pùnktu startu",
    returnToOrigin: "Nôwrót do pùnktu startu",
    returnDeparture: "Wëjscé ò",
    returnEstimatedArrival: "Nôwrót kòl",
    transitBreakBefore: "Przestónk przed wejscym",
    transitOpenRoute: "Trasa na kôrce",
    transitMinutesUnit: "min",

    mapSheetTitle: "Kôrta planu dnia — Gduńsk",
    mapOriginMarker: "Pùnkt startu",
    mapLegendPlanA: "Trasa Planu A",
    mapLegendPlanB: "Trasa Planu B (Deszcz)",
    detailCloseButton: "Zamkni kôrtã",
    detailBackdropCloseAria: "Zamkni pòdzérk pòcztówczi",
    detailDescriptionHeading: "Òpisënk wëdarzenia",
    detailLocationHeading: "Lokalizacjô i dojôzd",
    detailAddressLabel: "Adresa",
    detailDistrictLabel: "Dzélëca",
    detailScheduleHeading: "Czas i kòszt",
    detailAccessibilityHeading: "Architektonicznô przëstãpnosc",
    detailAccessibilityNoData: "Felënk pòdôwków ò przëstãpnoscë",
    a11yStepFreeLabel: "Bez schòdów / pòdjôzd",
    a11yStepFreeShort: "Bez schòdów",
    a11yElevatorLabel: "Winda",
    a11yToiletLabel: "Przëstãpnô toaleta",
    a11yToiletShort: "Toaleta OzN",
    a11yInductionLoopLabel: "Indukcëjnô pãtla",
    a11yInductionLoopShort: "Pãtla ind.",
    a11yNotesLabel: "Ùwôdżi ò barierach",
    detailBackupHeading: "Rëchtowóny zamiennik na deszcz (Plan B)",
    detailUseBackupButton: "Pòdmieni na tã òpcjã pòd dachã",
    detailRestorePrimaryButton: "Wrócë do propozycji z Planu A",
    detailVisitSourceButton: "Òtemkni stronã zdrzódła",

    stripNotepadTitle: "Notatnik",
    stripNotepadSubtitle: "Chùtkô kòrekta i filtrë",
    stripNotepadOpenButton: "Òtemkni kòrektã",
    stripNotepadCloseButton: "Schòwôj kôrtkã",
    stripNotepadEditPrompt: "Zrób korektã",
    stripNotepadEditDetails: "Editëjë detale",
    drawerHeading: "Kòrekta planu dnia na żëwò",
    drawerQuickCommandsHeading: "Chùtczé kòmendy (1 klëkniãcé)",
    cmdCloser: "Cos blëżi",
    cmdCheaper: "Tani",
    cmdNoEvening: "Bez wieczora",
    cmdIndoorOnly: "Blós pòd dachã",
    drawerCustomCommandLabel: "Wpiszë pòlecenié swòjima słowama",
    drawerCustomCommandPlaceholder: "np. cos spòkòjniészégò bez przesôdków...",
    drawerApplyCommandButton: "Zastosëjë kòrektã",
    drawerBasePrefsHeading: "Zmiéń bazowé parametrë i przelëczë òd nowa",
    drawerRecalculateButton: "Ùłożë plan òd nowa",

    dismissNoticeAria: "Zamkni kòmùnikat",
    planVariantsAria: "Wariantë planu dnia",
    transitRainSwapNote:
      "Zmieniono atrakcjã na Plan B — przelëczë dzéń pòd dachã dlô przëstónków ZTM",
    micPermissionDenied:
      "Felënk przëstãpù do mikrofónu w przezérnikù. Zezwòlë na mikrofón abò ùżëjë notésu.",
    mapFocusedSearchPin: "Wëbróné wëdarzenié",

    profileButton: "Profil",
    profileModalTitle: "Twój profil",
    profileModalSubtitle:
      "Zapisëwóné aùtomatno — nie mùszisz tegò wpisëwac za kòżdim razã.",
    profileEditButton: "Zmieni profil",
    profileCloseButton: "Parat",
    profileTransportLabel: "Domëszlny strzódk jôzdë",
    profileHasPassLabel: "Móm wëkùpiony bilet (nie wrëchùwôj kòsztu)",
    profileHasDiscountLabel: "Móm znizkã na biletë (%)",
    profileDiscountPctLabel: "Wiôlgòsc znizczi (%)",
    profileSeniorFreeHint: "Òd 70. rokù żëcégò jôzda ZTM Gduńsk je za darmò (0 zł).",
    profileCarFuelHint:
      "Szacowóny kòszt paliwa (~0,55 zł/km w òbie starnë) wrëchùje sã do budżetu.",
    profileFreeModeHint: "Jôzda kòłã abò pieszo je za darmò (0 zł).",
    profileBarriersHeading: "Barierë i stałé preferencje",
    profileSummaryYears: "lat",
    profileSummaryPass: "bilet",
    profileSummaryDiscount: "znizka",
    costEventsLabel: "Wëdarzenia",
    costTransitLabel: "Dojazd",
    costTotalLabel: "Razã",
  },
};
