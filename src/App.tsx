import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Camera,
  Check,
  ChevronDown,
  Compass,
  Download,
  Flame,
  Globe,
  LogIn,
  LogOut,
  Mail,
  MapPin,
  Mic,
  QrCode,
  RotateCcw,
  Smartphone,
  Sparkles,
  X,
} from "lucide-react";
import {
  User,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
} from "firebase/auth";
import { BudgetWorkspace } from "./components/BudgetWorkspace";
import { ExploreWorkspace } from "./components/ExploreWorkspace";
import { GastroWorkspace } from "./components/GastroWorkspace";
import { OfflineIndicator } from "./components/OfflineIndicator";
import { PassWorkspace } from "./components/PassWorkspace";
import { ReportExportModal } from "./components/ReportExportModal";
import { ScannerModal } from "./components/ScannerModal";
import { TimelineWorkspace } from "./components/TimelineWorkspace";
import { VoiceControlBar } from "./components/VoiceControlBar";
import {
  STANDARD_LODGING_OPTIONS,
  YACHT_FLEET,
  calculateYachtCharterCostRub,
  getTripCountryCodes,
} from "./data/catalog";
import {
  INITIAL_SCANNED_ENTRIES,
  ISTANBUL_PRESET_EN,
  ISTANBUL_PRESET_RU,
} from "./data/presets";
import { usePWAInstall } from "./hooks/usePWAInstall";
import { auth, googleAuthProvider } from "./lib/firebase";
import {
  saveScanToFirestore,
  subscribeUserScans,
} from "./lib/firestore-sync";
import {
  ActiveTab,
  AppLang,
  BudgetEnvelopes,
  CurrencyCode,
  DayPlan,
  EnvelopeCategory,
  GastroPack,
  ScannedEntry,
  StandardStayType,
  StayType,
  SubscriptionTier,
  TransportMode,
  TransportOption,
  TripPlan,
  TripStyle,
  VoiceCommandResult,
  YachtReservation,
} from "./types/travel";
import { formatExactRateLabel, updateLiveRates } from "./utils/currency";

const STORAGE_KEY = "nomad_wallet_workspace_v3";

interface PersistedState {
  lang: AppLang;
  currency: CurrencyCode;
  milesBalance: number;
  activeTier: SubscriptionTier;
  unlockedPackIds: string[];
  conciergeUnlocked: boolean;
  customPlan: TripPlan | null;
  scans: ScannedEntry[];
  visitedCountryCodes: string[];
  linkedEmail: string | null;
}

const LANG_OPTIONS: Array<{ code: AppLang; label: string }> = [
  { code: "RU", label: "Русский (RU)" },
  { code: "EN", label: "English (EN)" },
  { code: "AR", label: "العربية (AR)" },
];

const CURRENCY_OPTIONS: Array<{ code: CurrencyCode; symbol: string; nameRu: string; nameEn: string }> = [
  { code: "RUB", symbol: "₽", nameRu: "Российский рубль", nameEn: "Russian Ruble" },
  { code: "USD", symbol: "$", nameRu: "Доллар США", nameEn: "US Dollar" },
  { code: "EUR", symbol: "€", nameRu: "Евро", nameEn: "Euro" },
  { code: "AED", symbol: "AED", nameRu: "Дирхам ОАЭ", nameEn: "UAE Dirham" },
  { code: "SAR", symbol: "SAR", nameRu: "Саудовский риал", nameEn: "Saudi Riyal" },
];

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>("budget");
  const [lang, setLang] = useState<AppLang>("RU");
  const [currency, setCurrency] = useState<CurrencyCode>("RUB");
  const [fxVersion, setFxVersion] = useState(0);

  const [milesBalance, setMilesBalance] = useState<number>(520);
  const [activeTier, setActiveTier] = useState<SubscriptionTier>("free");
  const [unlockedPackIds, setUnlockedPackIds] = useState<string[]>([]);
  const [conciergeUnlocked, setConciergeUnlocked] = useState<boolean>(false);
  const [customPlan, setCustomPlan] = useState<TripPlan | null>(null);
  const [scans, setScans] = useState<ScannedEntry[]>(INITIAL_SCANNED_ENTRIES);
  const [visitedCountryCodes, setVisitedCountryCodes] = useState<string[]>(["RU", "TR"]);
  const [linkedEmail, setLinkedEmail] = useState<string | null>(null);
  const [emailDraft, setEmailDraft] = useState<string>("");

  const [authUser, setAuthUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [isAuthBusy, setIsAuthBusy] = useState(false);
  const idTokenRef = useRef<string | null>(null);

  const [isGeneratingPlan, setIsGeneratingPlan] = useState(false);
  const [planError, setPlanError] = useState<string | null>(null);
  const [isGeneratingRoutes, setIsGeneratingRoutes] = useState(false);
  const [routesError, setRoutesError] = useState<string | null>(null);

  const [isScannerOpen, setIsScannerOpen] = useState(false);
  const [scannerMode, setScannerMode] = useState<"receipt" | "streetfood">("receipt");
  const [isReportModalOpen, setIsReportModalOpen] = useState(false);
  const [isVoiceBarOpen, setIsVoiceBarOpen] = useState(false);

  // Header Brand & Dropdown Sliders (#10 & #12)
  const [isBrandMenuOpen, setIsBrandMenuOpen] = useState(false);
  const [isLangDropdownOpen, setIsLangDropdownOpen] = useState(false);
  const [isCurrencyDropdownOpen, setIsCurrencyDropdownOpen] = useState(false);
  const [showInstallGuideModal, setShowInstallGuideModal] = useState(false);

  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();

  const brandMenuRef = useRef<HTMLDivElement>(null);
  const langDropdownRef = useRef<HTMLDivElement>(null);
  const currencyDropdownRef = useRef<HTMLDivElement>(null);

  // Close top dropdowns on outside click
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (brandMenuRef.current && !brandMenuRef.current.contains(target)) {
        setIsBrandMenuOpen(false);
      }
      if (langDropdownRef.current && !langDropdownRef.current.contains(target)) {
        setIsLangDropdownOpen(false);
      }
      if (currencyDropdownRef.current && !currencyDropdownRef.current.contains(target)) {
        setIsCurrencyDropdownOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  // Fetch Live FX Rates on app mount (#A Exact currency binding)
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await fetch("/api/fx/rates");
        if (!res.ok) return;
        const data = await res.json();
        if (active && data?.ratesPerRub) {
          updateLiveRates(data.ratesPerRub, data.updatedAt, data.source);
          setFxVersion((v) => v + 1);
        }
      } catch {
        // Retain deterministic baseline fallback rates when offline
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  // Load initial local cache
  useEffect(() => {
    try {
      const raw =
        localStorage.getItem(STORAGE_KEY) ||
        localStorage.getItem("nomad_wallet_workspace_v2");
      if (!raw) return;
      const parsed: Partial<PersistedState> = JSON.parse(raw);
      if (parsed.lang === "RU" || parsed.lang === "EN" || parsed.lang === "AR") {
        setLang(parsed.lang);
      }
      if (
        parsed.currency === "RUB" ||
        parsed.currency === "USD" ||
        parsed.currency === "EUR" ||
        parsed.currency === "AED" ||
        parsed.currency === "SAR"
      ) {
        setCurrency(parsed.currency);
      }
      if (typeof parsed.milesBalance === "number") {
        setMilesBalance(parsed.milesBalance);
      }
      if (
        parsed.activeTier === "free" ||
        parsed.activeTier === "trip_pass" ||
        parsed.activeTier === "pro"
      ) {
        setActiveTier(parsed.activeTier);
      }
      if (Array.isArray(parsed.unlockedPackIds)) {
        setUnlockedPackIds(parsed.unlockedPackIds);
      }
      if (typeof parsed.conciergeUnlocked === "boolean") {
        setConciergeUnlocked(parsed.conciergeUnlocked);
      }
      if (parsed.customPlan) {
        setCustomPlan(parsed.customPlan);
      }
      if (Array.isArray(parsed.scans) && parsed.scans.length > 0) {
        setScans(parsed.scans);
      }
      if (Array.isArray(parsed.visitedCountryCodes)) {
        setVisitedCountryCodes(parsed.visitedCountryCodes);
      }
      if (typeof parsed.linkedEmail === "string" && parsed.linkedEmail) {
        setLinkedEmail(parsed.linkedEmail);
        setEmailDraft(parsed.linkedEmail);
      }
    } catch {
      // Ignore invalid stored state
    }
  }, []);

  // Persist local cache for offline PWA mode
  useEffect(() => {
    try {
      const payload: PersistedState = {
        lang,
        currency,
        milesBalance,
        activeTier,
        unlockedPackIds,
        conciergeUnlocked,
        customPlan,
        scans,
        visitedCountryCodes,
        linkedEmail,
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore quota errors
    }
  }, [
    lang,
    currency,
    milesBalance,
    activeTier,
    unlockedPackIds,
    conciergeUnlocked,
    customPlan,
    scans,
    visitedCountryCodes,
    linkedEmail,
  ]);

  const getFreshToken = useCallback(async (): Promise<string | null> => {
    if (!auth.currentUser) return null;
    try {
      const token = await auth.currentUser.getIdToken();
      idTokenRef.current = token;
      return token;
    } catch {
      return idTokenRef.current;
    }
  }, []);

  // Firebase Auth listener -> hydrate Cloud SQL FinTech state + Firestore live scans
  useEffect(() => {
    let unsubscribeScans: (() => void) | null = null;

    const unsubscribeAuth = onAuthStateChanged(auth, async (user) => {
      setAuthUser(user);
      setAuthReady(true);
      if (user?.email) {
        setLinkedEmail(user.email);
        setEmailDraft(user.email);
      }

      if (unsubscribeScans) {
        unsubscribeScans();
        unsubscribeScans = null;
      }

      if (!user) {
        idTokenRef.current = null;
        return;
      }

      try {
        const token = await user.getIdToken();
        idTokenRef.current = token;

        const res = await fetch("/api/wallet/state", {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (res.ok) {
          const sqlState = await res.json();
          if (typeof sqlState.milesBalance === "number") {
            setMilesBalance(sqlState.milesBalance);
          }
          if (
            sqlState.activeTier === "free" ||
            sqlState.activeTier === "trip_pass" ||
            sqlState.activeTier === "pro"
          ) {
            setActiveTier(sqlState.activeTier);
          }
          if (Array.isArray(sqlState.unlockedPackIds)) {
            setUnlockedPackIds(sqlState.unlockedPackIds);
          }
          if (sqlState.activeTrip) {
            setCustomPlan(sqlState.activeTrip);
          }
        }
      } catch {
        // Keep local cache usable if offline
      }

      unsubscribeScans = subscribeUserScans(
        user.uid,
        (cloudScans) => {
          if (cloudScans.length > 0) {
            setScans(cloudScans);
          }
        },
        (err) => {
          console.error("Firestore subscription error:", err);
        }
      );
    });

    return () => {
      unsubscribeAuth();
      if (unsubscribeScans) unsubscribeScans();
    };
  }, []);

  const handleSignIn = async () => {
    setIsAuthBusy(true);
    try {
      await signInWithPopup(auth, googleAuthProvider);
      setIsBrandMenuOpen(false);
    } catch (err) {
      console.error("Sign-in cancelled or failed:", err);
    } finally {
      setIsAuthBusy(false);
    }
  };

  const handleSignOut = async () => {
    setIsAuthBusy(true);
    try {
      await signOut(auth);
      setIsBrandMenuOpen(false);
    } finally {
      setIsAuthBusy(false);
    }
  };

  const handleBindManualEmail = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = emailDraft.trim();
    if (cleaned && cleaned.includes("@")) {
      setLinkedEmail(cleaned);
    }
  };

  const handleInstallAppClick = async () => {
    setIsBrandMenuOpen(false);
    if (isInstallable) {
      await install();
    } else {
      setShowInstallGuideModal(true);
    }
  };

  const persistTripToSql = async (planToSave: TripPlan) => {
    const token = await getFreshToken();
    if (!token) return;
    try {
      await fetch("/api/wallet/trip", {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ plan: planToSave }),
      });
    } catch {
      // Local state still saved for offline retry
    }
  };

  const activePlan: TripPlan = useMemo(() => {
    void fxVersion; // Trigger price re-formatting on live FX update
    if (customPlan) return customPlan;
    return lang === "RU" ? ISTANBUL_PRESET_RU : ISTANBUL_PRESET_EN;
  }, [customPlan, lang, fxVersion]);

  const tripCountryCodes = useMemo(
    () => getTripCountryCodes(activePlan.fromCity, activePlan.toDestination),
    [activePlan.fromCity, activePlan.toDestination]
  );

  const spentByCategory = useMemo(() => {
    const totals: Record<EnvelopeCategory, number> = {
      transport: 0,
      stay: 0,
      food: 0,
      transitAndSights: 0,
      reserve: 0,
    };
    for (const s of scans) {
      if (totals[s.category] !== undefined) {
        totals[s.category] += s.amountRub;
      }
    }
    return totals;
  }, [scans]);

  const tierMultiplier =
    activeTier === "pro" ? 2 : activeTier === "trip_pass" ? 1.5 : 1;

  const handleUpdateBudgetLocal = (nextBudgetRub: number) => {
    const base = customPlan || (lang === "RU" ? ISTANBUL_PRESET_RU : ISTANBUL_PRESET_EN);
    const oldTotal = Math.max(1, base.budgetRub);
    const scale = nextBudgetRub / oldTotal;

    const transport = Math.round(base.envelopes.transport * scale);
    const stay = Math.round(base.envelopes.stay * scale);
    const food = Math.round(base.envelopes.food * scale);
    const transitAndSights = Math.round(base.envelopes.transitAndSights * scale);
    const reserve = Math.max(0, nextBudgetRub - transport - stay - food - transitAndSights);

    const updatedPlan: TripPlan = {
      ...base,
      budgetRub: nextBudgetRub,
      envelopes: { transport, stay, food, transitAndSights, reserve },
    };
    setCustomPlan(updatedPlan);
    persistTripToSql(updatedPlan);
  };

  const handleAdjustEnvelope = (key: keyof BudgetEnvelopes, deltaRub: number) => {
    const base = customPlan || (lang === "RU" ? ISTANBUL_PRESET_RU : ISTANBUL_PRESET_EN);
    const current = base.envelopes[key];
    const currentReserve = base.envelopes.reserve;

    if (deltaRub > 0 && currentReserve < deltaRub) return;
    if (deltaRub < 0 && current + deltaRub < 5000) return;

    const updatedPlan: TripPlan = {
      ...base,
      envelopes: {
        ...base.envelopes,
        [key]: current + deltaRub,
        reserve: currentReserve - deltaRub,
      },
    };
    setCustomPlan(updatedPlan);
    persistTripToSql(updatedPlan);
  };

  const handleGeneratePlan = async (params: {
    fromCity: string;
    toDestination: string;
    nights: number;
    travelers: number;
    childAges: number[];
    stayType: StayType;
    stayStars: number;
    transportMode: TransportMode;
    budgetRub: number;
    style: TripStyle;
    priorityFocus: number;
  }) => {
    setIsGeneratingPlan(true);
    setPlanError(null);
    try {
      const response = await fetch("/api/trips/plan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...params, lang }),
      });
      const rawText = await response.text();
      let data: any = null;
      try {
        data = rawText ? JSON.parse(rawText) : null;
      } catch {
        throw new Error(
          lang === "RU"
            ? `Сервер вернул некорректный ответ (HTTP ${response.status}).`
            : `Invalid server response (HTTP ${response.status}).`
        );
      }
      if (!response.ok || !data) {
        throw new Error(data?.error || "Failed to generate trip plan");
      }
      const prevBase = customPlan || (lang === "RU" ? ISTANBUL_PRESET_RU : ISTANBUL_PRESET_EN);
      const mergedPlan: TripPlan = {
        ...data,
        lodgingType:
          params.stayType !== "yacht"
            ? params.stayType
            : prevBase.lodgingType || "boutique",
        travelInsuranceEnabled: prevBase.travelInsuranceEnabled,
        travelInsuranceCostRub: prevBase.travelInsuranceCostRub,
        flightDelayInsuranceEnabled: prevBase.flightDelayInsuranceEnabled,
        flightDelayInsuranceCostRub: prevBase.flightDelayInsuranceCostRub,
        insuranceDocName: prevBase.insuranceDocName,
        yachtReservation: prevBase.yachtReservation,
      };
      setCustomPlan(mergedPlan);
      await persistTripToSql(mergedPlan);
    } catch (err: any) {
      setPlanError(
        err?.message ||
          (lang === "RU"
            ? "Ошибка при расчёте маршрута. Повторите попытку."
            : "Could not calculate trip plan. Please retry.")
      );
    } finally {
      setIsGeneratingPlan(false);
    }
  };

  const handleSelectTransportOption = (option: TransportOption) => {
    const base = customPlan || (lang === "RU" ? ISTANBUL_PRESET_RU : ISTANBUL_PRESET_EN);
    const delta = option.priceRub - base.envelopes.transport;
    const nextReserve = Math.max(0, base.envelopes.reserve - delta);
    const updatedPlan: TripPlan = {
      ...base,
      transportMode: option.mode,
      selectedTransportId: option.id,
      transportDetail: lang === "RU" ? option.summaryRu : option.summaryEn,
      envelopes: {
        ...base.envelopes,
        transport: option.priceRub,
        reserve: nextReserve,
      },
    };
    setCustomPlan(updatedPlan);
    persistTripToSql(updatedPlan);
  };

  const handleToggleTravelInsurance = () => {
    const base = customPlan || (lang === "RU" ? ISTANBUL_PRESET_RU : ISTANBUL_PRESET_EN);
    const adults = Math.max(1, base.travelers - (base.childAges?.length || 0));
    const kids = base.childAges?.length || 0;
    const cost = Math.round(base.nights * (adults * 450 + kids * 320));
    const enabling = !base.travelInsuranceEnabled;
    const updatedPlan: TripPlan = {
      ...base,
      travelInsuranceEnabled: enabling,
      travelInsuranceCostRub: enabling ? cost : 0,
      envelopes: {
        ...base.envelopes,
        reserve: enabling
          ? Math.max(0, base.envelopes.reserve - cost)
          : base.envelopes.reserve + (base.travelInsuranceCostRub || cost),
      },
    };
    setCustomPlan(updatedPlan);
    persistTripToSql(updatedPlan);
  };

  const handleToggleFlightDelayInsurance = () => {
    const base = customPlan || (lang === "RU" ? ISTANBUL_PRESET_RU : ISTANBUL_PRESET_EN);
    const cost = Math.max(1500, Math.round(base.envelopes.transport * 0.045));
    const enabling = !base.flightDelayInsuranceEnabled;
    const updatedPlan: TripPlan = {
      ...base,
      flightDelayInsuranceEnabled: enabling,
      flightDelayInsuranceCostRub: enabling ? cost : 0,
      envelopes: {
        ...base.envelopes,
        reserve: enabling
          ? Math.max(0, base.envelopes.reserve - cost)
          : base.envelopes.reserve + (base.flightDelayInsuranceCostRub || cost),
      },
    };
    setCustomPlan(updatedPlan);
    persistTripToSql(updatedPlan);
  };

  const handleAttachInsuranceDoc = (fileName: string) => {
    const base = customPlan || (lang === "RU" ? ISTANBUL_PRESET_RU : ISTANBUL_PRESET_EN);
    const updatedPlan: TripPlan = {
      ...base,
      insuranceDocName: fileName,
    };
    setCustomPlan(updatedPlan);
    persistTripToSql(updatedPlan);
  };

  const handleSelectStayOption = (nextStayType: StayType, nextStayStars: number) => {
    const base = customPlan || (lang === "RU" ? ISTANBUL_PRESET_RU : ISTANBUL_PRESET_EN);
    const prevLodging: StandardStayType =
      base.lodgingType ||
      (base.stayType && base.stayType !== "yacht" ? base.stayType : "boutique");

    if (nextStayType === "yacht") {
      const updatedPlan: TripPlan = {
        ...base,
        stayType: "yacht",
        lodgingType: prevLodging,
        stayStars: nextStayStars,
        yachtReservation: base.yachtReservation
          ? { ...base.yachtReservation, bookingMode: "replace_hotel" }
          : base.yachtReservation,
      };
      setCustomPlan(updatedPlan);
      persistTripToSql(updatedPlan);
      return;
    }

    const opt = STANDARD_LODGING_OPTIONS.find((s) => s.id === nextStayType);
    const nextStayDetail =
      base.stayType === "yacht" && opt
        ? `${lang === "RU" ? opt.labelRu : opt.labelEn} · ${nextStayStars}★`
        : base.stayDetail;

    const updatedPlan: TripPlan = {
      ...base,
      stayType: nextStayType,
      lodgingType: nextStayType,
      stayStars: nextStayStars,
      stayDetail: nextStayDetail,
      yachtReservation: base.yachtReservation
        ? { ...base.yachtReservation, bookingMode: "alongside_hotel" }
        : base.yachtReservation,
    };
    setCustomPlan(updatedPlan);
    persistTripToSql(updatedPlan);
  };

  const handleBookYacht = (reservation: YachtReservation) => {
    const base = customPlan || (lang === "RU" ? ISTANBUL_PRESET_RU : ISTANBUL_PRESET_EN);
    const resolvedLodging: StandardStayType =
      base.lodgingType ||
      (base.stayType && base.stayType !== "yacht" ? base.stayType : "boutique");
    const bookingMode = reservation.bookingMode || "alongside_hotel";
    const normalizedReservation: YachtReservation = {
      ...reservation,
      bookingMode,
    };

    const opt = STANDARD_LODGING_OPTIONS.find((s) => s.id === resolvedLodging);
    const defaultHotelDetail = opt
      ? `${lang === "RU" ? opt.labelRu : opt.labelEn} · ${base.stayStars || opt.defaultStars}★`
      : base.stayDetail;

    const updatedPlan: TripPlan = {
      ...base,
      lodgingType: resolvedLodging,
      stayType: bookingMode === "replace_hotel" ? "yacht" : resolvedLodging,
      stayStars: bookingMode === "replace_hotel" ? 5 : base.stayStars || opt?.defaultStars || 4,
      stayDetail:
        bookingMode === "replace_hotel"
          ? `${reservation.yachtName} · ${reservation.marina}`
          : base.stayType === "yacht"
          ? defaultHotelDetail
          : base.stayDetail,
      yachtReservation: normalizedReservation,
    };
    setCustomPlan(updatedPlan);
    persistTripToSql(updatedPlan);
  };

  const handleCancelYacht = () => {
    const base = customPlan || (lang === "RU" ? ISTANBUL_PRESET_RU : ISTANBUL_PRESET_EN);
    const resolvedLodging: StandardStayType =
      base.lodgingType ||
      (base.stayType && base.stayType !== "yacht" ? base.stayType : "boutique");
    const opt = STANDARD_LODGING_OPTIONS.find((s) => s.id === resolvedLodging);
    const fallbackDetail = opt
      ? `${lang === "RU" ? opt.labelRu : opt.labelEn} · ${base.stayStars || opt.defaultStars}★`
      : base.stayDetail;

    const updatedPlan: TripPlan = {
      ...base,
      stayType: resolvedLodging,
      lodgingType: resolvedLodging,
      stayDetail: base.stayType === "yacht" ? fallbackDetail : base.stayDetail,
      yachtReservation: null,
    };
    setCustomPlan(updatedPlan);
    persistTripToSql(updatedPlan);
  };

  const handleToggleCountry = (code: string) => {
    setVisitedCountryCodes((prev) =>
      prev.includes(code) ? prev.filter((c) => c !== code) : [...prev, code]
    );
  };

  const handleReplanDay = (dayNumber: number, nextDay: DayPlan) => {
    const base = customPlan || (lang === "RU" ? ISTANBUL_PRESET_RU : ISTANBUL_PRESET_EN);
    const updatedDays = base.days.map((d) =>
      d.dayNumber === dayNumber ? nextDay : d
    );
    const updatedPlan: TripPlan = {
      ...base,
      days: updatedDays,
    };
    setCustomPlan(updatedPlan);
    persistTripToSql(updatedPlan);
  };

  const handleGenerateRoutes = async (params: {
    routeTheme: string;
    customFocus: string;
  }) => {
    const base = customPlan || (lang === "RU" ? ISTANBUL_PRESET_RU : ISTANBUL_PRESET_EN);
    setIsGeneratingRoutes(true);
    setRoutesError(null);
    try {
      const response = await fetch("/api/trips/generate-routes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fromCity: base.fromCity,
          toDestination: base.toDestination,
          nights: base.nights,
          travelers: base.travelers,
          childAges: base.childAges || [],
          budgetRub: base.budgetRub,
          foodBudgetRub: base.envelopes.food,
          sightsBudgetRub: base.envelopes.transitAndSights,
          routeTheme: params.routeTheme,
          customFocus: params.customFocus,
          lang,
        }),
      });
      const rawText = await response.text();
      let data: any = null;
      try {
        data = rawText ? JSON.parse(rawText) : null;
      } catch {
        throw new Error(
          lang === "RU"
            ? `Сервер вернул некорректный ответ (HTTP ${response.status}).`
            : `Invalid server response (HTTP ${response.status}).`
        );
      }
      if (!response.ok || !data) {
        throw new Error(data?.error || "Failed to generate routes");
      }
      const updatedPlan: TripPlan = {
        ...base,
        days: Array.isArray(data.days) && data.days.length > 0 ? data.days : base.days,
        gastroTours:
          Array.isArray(data.gastroTours) && data.gastroTours.length > 0
            ? data.gastroTours
            : base.gastroTours,
      };
      setCustomPlan(updatedPlan);
      await persistTripToSql(updatedPlan);
    } catch (err: any) {
      setRoutesError(
        err?.message ||
          (lang === "RU"
            ? "Не удалось сгенерировать маршруты. Повторите попытку."
            : "Could not generate routes. Please retry.")
      );
    } finally {
      setIsGeneratingRoutes(false);
    }
  };

  const handleOpenScanner = (mode: "receipt" | "streetfood") => {
    setScannerMode(mode);
    setIsScannerOpen(true);
  };

  const syncScanAndMiles = async (entry: ScannedEntry) => {
    if (authUser) {
      try {
        await saveScanToFirestore(authUser.uid, entry);
      } catch (err) {
        console.error("Failed to save scan to Firestore:", err);
      }
      if (entry.totalMiles > 0) {
        const token = await getFreshToken();
        if (token) {
          try {
            const res = await fetch("/api/wallet/miles", {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${token}`,
              },
              body: JSON.stringify({
                delta: entry.totalMiles,
                reason: `${entry.venue} (${entry.dishOrNote})`,
                sourceType: entry.mode,
                amountRub: entry.amountRub,
              }),
            });
            if (res.ok) {
              const data = await res.json();
              if (typeof data.milesBalance === "number") {
                setMilesBalance(data.milesBalance);
              }
            }
          } catch {
            // Keep optimistic miles locally
          }
        }
      }
    }
  };

  const handleSaveScannedEntry = (entry: ScannedEntry) => {
    const boostedTotalMiles = Math.round(entry.totalMiles * tierMultiplier);
    const boostedEntry: ScannedEntry = {
      ...entry,
      totalMiles: boostedTotalMiles,
    };
    setScans((prev) => [boostedEntry, ...prev]);
    setMilesBalance((prev) => prev + boostedTotalMiles);
    syncScanAndMiles(boostedEntry);
  };

  const handleAddManualExpense = (entry: {
    venue: string;
    note: string;
    amountRub: number;
    category: EnvelopeCategory;
  }) => {
    const newEntry: ScannedEntry = {
      id: `manual-${Date.now()}`,
      mode: "receipt",
      venue: entry.venue,
      dishOrNote: entry.note,
      city: activePlan.toDestination,
      localAmountLabel: `${entry.amountRub.toString().replace(/\B(?=(\d{3})+(?!\d))/g, " ")} ₽`,
      amountRub: entry.amountRub,
      category: entry.category,
      items: [],
      milesFromAmount: 0,
      scoutBonus: 0,
      totalMiles: 0,
      locationLabel: activePlan.toDestination,
      createdAt: lang === "RU" ? "Только что" : "Just now",
    };
    setScans((prev) => [newEntry, ...prev]);
    syncScanAndMiles(newEntry);
  };

  const handleAddVoiceExpense = (entry: {
    venue: string;
    dishOrNote: string;
    localAmountLabel: string;
    amountRub: number;
    category: EnvelopeCategory;
  }) => {
    const scoutBonus = Math.round(25 * tierMultiplier);
    const newEntry: ScannedEntry = {
      id: `voice-${Date.now()}`,
      mode: "voice",
      venue: entry.venue,
      dishOrNote: entry.dishOrNote,
      city: activePlan.toDestination,
      localAmountLabel: entry.localAmountLabel,
      amountRub: entry.amountRub,
      category: entry.category,
      items: [],
      milesFromAmount: 0,
      scoutBonus,
      totalMiles: scoutBonus,
      locationLabel: activePlan.toDestination,
      createdAt: lang === "RU" ? "Голос · сейчас" : "Voice · just now",
    };
    setScans((prev) => [newEntry, ...prev]);
    setMilesBalance((prev) => prev + scoutBonus);
    syncScanAndMiles(newEntry);
  };

  const handleExecuteVoiceCommand = async (cmd: VoiceCommandResult) => {
    switch (cmd.action) {
      case "ADD_EXPENSE": {
        const amountRub =
          typeof cmd.amountRub === "number" && cmd.amountRub > 0 ? cmd.amountRub : 500;
        handleAddVoiceExpense({
          venue:
            cmd.venue ||
            (lang === "RU" ? "Голосовой расход" : "Voice expense"),
          dishOrNote: cmd.dishOrNote || cmd.transcript,
          localAmountLabel:
            cmd.localAmountLabel ||
            `${amountRub.toString().replace(/\B(?=(\d{3})+(?!\d))/g, " ")} ₽`,
          amountRub,
          category: cmd.category || "food",
        });
        break;
      }
      case "ADJUST_ENVELOPE": {
        if (cmd.envelopeKey && typeof cmd.deltaRub === "number" && cmd.deltaRub !== 0) {
          handleAdjustEnvelope(cmd.envelopeKey, cmd.deltaRub);
          setActiveTab("budget");
        }
        break;
      }
      case "SWITCH_TAB": {
        if (cmd.tab) setActiveTab(cmd.tab);
        break;
      }
      case "SET_CURRENCY": {
        if (cmd.currencyCode) setCurrency(cmd.currencyCode);
        break;
      }
      case "SET_LANGUAGE": {
        if (cmd.targetLang) setLang(cmd.targetLang);
        break;
      }
      case "OPEN_SCANNER": {
        handleOpenScanner(cmd.scanMode || "receipt");
        break;
      }
      case "SELECT_STAY": {
        if (cmd.stayType) {
          const opt = STANDARD_LODGING_OPTIONS.find((s) => s.id === cmd.stayType);
          handleSelectStayOption(
            cmd.stayType,
            cmd.stayStars || opt?.defaultStars || 4
          );
          setActiveTab("budget");
        }
        break;
      }
      case "BOOK_YACHT": {
        const hint = (cmd.regionHint || activePlan.toDestination || "").toLowerCase();
        const matchedYacht =
          YACHT_FLEET.find(
            (y) =>
              hint.includes(y.regionTag.toLowerCase()) ||
              y.marinaEn.toLowerCase().includes(hint) ||
              y.marinaRu.toLowerCase().includes(hint)
          ) || YACHT_FLEET[0];
        const hours = Math.max(
          matchedYacht.minHours,
          cmd.yachtHours || matchedYacht.minHours
        );
        const totalCostRub = calculateYachtCharterCostRub(matchedYacht, hours);
        handleBookYacht({
          offerId: matchedYacht.id,
          yachtName: matchedYacht.name,
          marina: lang === "RU" ? matchedYacht.marinaRu : matchedYacht.marinaEn,
          date: new Date(Date.now() + 86_400_000).toISOString().slice(0, 10),
          hours,
          guests: activePlan.travelers,
          captainIncluded: true,
          totalCostRub,
          bookingMode: cmd.yachtBookingMode || "alongside_hotel",
        });
        setActiveTab("budget");
        break;
      }
      case "TOGGLE_INSURANCE": {
        if (cmd.insuranceType === "flight_delay") {
          handleToggleFlightDelayInsurance();
        } else {
          handleToggleTravelInsurance();
        }
        setActiveTab("budget");
        break;
      }
      case "GENERATE_TRIP": {
        const childAges = cmd.childAges ?? activePlan.childAges ?? [];
        const adults =
          cmd.adults ??
          Math.max(1, activePlan.travelers - (activePlan.childAges?.length || 0));
        await handleGeneratePlan({
          fromCity: cmd.fromCity || activePlan.fromCity,
          toDestination: cmd.toDestination || activePlan.toDestination,
          nights: cmd.nights || activePlan.nights,
          travelers: adults + childAges.length,
          childAges,
          stayType: activePlan.stayType || "boutique",
          stayStars: activePlan.stayStars || 4,
          transportMode: activePlan.transportMode || "flight",
          budgetRub: cmd.budgetRub || activePlan.budgetRub,
          style: cmd.tripStyle || activePlan.style,
          priorityFocus: activePlan.priorityFocus,
        });
        setActiveTab("budget");
        break;
      }
      case "GENERATE_ROUTES": {
        await handleGenerateRoutes({
          routeTheme: "custom",
          customFocus: cmd.routeFocus || "",
        });
        setActiveTab("timeline");
        break;
      }
      case "FIND_NEARBY": {
        setActiveTab("gastro");
        break;
      }
      default:
        break;
    }
  };

  const handleSelectTier = async (tier: SubscriptionTier) => {
    setActiveTier(tier);
    const token = await getFreshToken();
    if (!token) return;
    try {
      await fetch("/api/wallet/tier", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ tier }),
      });
    } catch {
      // Ignore transient network errors
    }
  };

  const handleUnlockPackWithMiles = async (pack: GastroPack) => {
    if (unlockedPackIds.includes(pack.id)) return;
    if (milesBalance < pack.unlockMilesCost) return;

    setMilesBalance((prev) => prev - pack.unlockMilesCost);
    setUnlockedPackIds((prev) => [...prev, pack.id]);

    const token = await getFreshToken();
    if (!token) return;
    try {
      const res = await fetch("/api/wallet/packs/unlock", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ packId: pack.id }),
      });
      if (res.ok) {
        const data = await res.json();
        if (typeof data.milesBalance === "number") {
          setMilesBalance(data.milesBalance);
        }
        if (Array.isArray(data.unlockedPackIds)) {
          setUnlockedPackIds(data.unlockedPackIds);
        }
      }
    } catch {
      // Optimistic local state remains active
    }
  };

  const handleResetDemo = () => {
    setCustomPlan(null);
    setScans(INITIAL_SCANNED_ENTRIES);
    setMilesBalance(520);
    setActiveTier("free");
    setUnlockedPackIds([]);
    setConciergeUnlocked(false);
    setPlanError(null);
  };

  const isRu = lang === "RU";
  const isAr = lang === "AR";
  const existingHashes = useMemo(
    () => scans.map((s) => s.imageHash).filter((h): h is string => Boolean(h)),
    [scans]
  );

  const navItems: Array<{
    id: ActiveTab;
    labelRu: string;
    labelEn: string;
    labelAr: string;
  }> = [
    { id: "budget", labelRu: "Бюджет", labelEn: "Budget", labelAr: "الميزانية" },
    { id: "timeline", labelRu: "Маршрут", labelEn: "Route", labelAr: "المسار" },
    { id: "gastro", labelRu: "Гастро", labelEn: "Gastro", labelAr: "المذاق" },
    { id: "explore", labelRu: "Карта стран", labelEn: "Countries Map", labelAr: "خريطة الدول" },
    { id: "pass", labelRu: "Пасс", labelEn: "Pass", labelAr: "البطاقة" },
  ];

  const activeCurrencyMeta =
    CURRENCY_OPTIONS.find((c) => c.code === currency) || CURRENCY_OPTIONS[0];

  return (
    <div
      dir={isAr ? "rtl" : "ltr"}
      className="min-h-screen bg-[#0A0D14] text-slate-100 flex flex-col pb-24 lg:pb-10 selection:bg-cyan-500/30"
    >
      {/* v2.0 TOP BAR (Interactive Brand Hub + 5-item Nav + Primary Scanner CTA) */}
      <header className="sticky top-0 z-30 h-14 border-b border-slate-800/60 bg-[#0F141F]/90 backdrop-blur-md">
        <div className="max-w-7xl mx-auto h-full px-4 sm:px-6 flex items-center justify-between gap-4 sm:gap-8">
          {/* Zone 1: Active Nomad Wallet Hub Button (#12) */}
          <div ref={brandMenuRef} className="relative">
            <button
              type="button"
              onClick={() => setIsBrandMenuOpen((v) => !v)}
              aria-expanded={isBrandMenuOpen}
              className="flex items-center gap-2.5 text-base font-bold tracking-tight text-white whitespace-nowrap shrink-0 cursor-pointer hover:text-cyan-300 transition-colors"
            >
              <span className="w-8 h-8 rounded-xl bg-gradient-to-tr from-cyan-500 to-violet-600 flex items-center justify-center shadow-lg shadow-cyan-500/20">
                <Compass className="w-4 h-4 text-white" />
              </span>
              <span>Nomad Wallet</span>
              <ChevronDown
                className={`w-4 h-4 text-slate-400 transition-transform ${
                  isBrandMenuOpen ? "rotate-180 text-cyan-400" : ""
                }`}
              />
            </button>

            {isBrandMenuOpen && (
              <div className="absolute top-12 left-0 w-80 bg-[#111726] border border-slate-700/80 rounded-2xl shadow-2xl p-4 space-y-3 z-50">
                <div className="flex items-center justify-between border-b border-slate-800 pb-2.5">
                  <div>
                    <div className="text-xs font-bold text-white">
                      {isRu ? "Личный кабинет и PWA" : "Account Hub & Phone App"}
                    </div>
                    <div className="text-[11px] text-slate-400 truncate max-w-[230px]">
                      {authUser?.email ||
                        linkedEmail ||
                        (isRu ? "Почта не привязана" : "No email linked")}
                    </div>
                  </div>
                  {(authUser || linkedEmail) && (
                    <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 shrink-0" />
                  )}
                </div>

                {/* Connect Account via Google OR Direct Email */}
                {authReady && authUser ? (
                  <button
                    type="button"
                    disabled={isAuthBusy}
                    onClick={handleSignOut}
                    className="w-full py-2 px-3 rounded-xl bg-slate-800/80 hover:bg-slate-800 text-xs font-semibold text-slate-200 flex items-center justify-between cursor-pointer"
                  >
                    <span className="truncate">
                      {authUser.displayName || authUser.email}
                    </span>
                    <LogOut className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                  </button>
                ) : (
                  <div className="space-y-2">
                    <button
                      type="button"
                      disabled={isAuthBusy}
                      onClick={handleSignIn}
                      className="w-full py-2 px-3 rounded-xl bg-gradient-to-r from-cyan-500/20 to-violet-500/20 hover:from-cyan-500/30 hover:to-violet-500/30 border border-cyan-500/40 text-xs font-semibold text-white flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <LogIn className="w-3.5 h-3.5 text-cyan-400" />
                      <span>
                        {isRu ? "Подключить кабинет через Google" : "Sign In with Google"}
                      </span>
                    </button>

                    <form onSubmit={handleBindManualEmail} className="flex gap-1.5">
                      <input
                        type="email"
                        value={emailDraft}
                        onChange={(e) => setEmailDraft(e.target.value)}
                        placeholder={isRu ? "Привязать e-mail..." : "Link email..."}
                        className="flex-1 h-8 px-2.5 rounded-lg bg-[#0A0D14] border border-slate-800 text-xs text-white focus:outline-none focus:border-cyan-500"
                      />
                      <button
                        type="submit"
                        className="px-2.5 h-8 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-cyan-300 cursor-pointer"
                      >
                        OK
                      </button>
                    </form>
                  </div>
                )}

                <div className="space-y-1.5 pt-1 border-t border-slate-800">
                  {!isInstalled && (
                    <button
                      type="button"
                      onClick={handleInstallAppClick}
                      className="w-full py-2 px-3 rounded-xl bg-[#0F141F] hover:bg-slate-800 border border-slate-800 text-xs font-semibold text-cyan-300 flex items-center justify-between cursor-pointer"
                    >
                      <span className="inline-flex items-center gap-2">
                        <Download className="w-3.5 h-3.5" />
                        <span>
                          {isRu ? "Установить приложение на телефон" : "Install App on Phone"}
                        </span>
                      </span>
                      <Smartphone className="w-3.5 h-3.5 text-slate-400" />
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      setIsBrandMenuOpen(false);
                      setIsReportModalOpen(true);
                    }}
                    className="w-full py-2 px-3 rounded-xl bg-[#0F141F] hover:bg-slate-800 border border-slate-800 text-xs font-semibold text-white flex items-center justify-between cursor-pointer"
                  >
                    <span className="inline-flex items-center gap-2">
                      <Mail className="w-3.5 h-3.5 text-emerald-400" />
                      <span>
                        {isRu ? "Выгрузить отчёт на почту" : "Export Report to Email"}
                      </span>
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setIsBrandMenuOpen(false);
                      setActiveTab("explore");
                    }}
                    className="w-full py-2 px-3 rounded-xl bg-[#0F141F] hover:bg-slate-800 border border-slate-800 text-xs font-semibold text-slate-200 flex items-center justify-between cursor-pointer"
                  >
                    <span className="inline-flex items-center gap-2">
                      <Globe className="w-3.5 h-3.5 text-cyan-400" />
                      <span>
                        {isRu ? "Карта посещений стран" : "Visited Countries Map"}
                      </span>
                    </span>
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Zone 2: Desktop Nav (5 core tabs <= 5 Top Bar items) */}
          <nav className="hidden lg:flex items-center gap-5">
            {navItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`text-sm font-medium whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors cursor-pointer ${
                  activeTab === item.id
                    ? "text-cyan-400 border-cyan-400"
                    : "text-slate-400 border-transparent hover:text-white"
                }`}
              >
                {isRu ? item.labelRu : isAr ? item.labelAr : item.labelEn}
              </button>
            ))}
          </nav>

          {/* Zone 3: Voice Control + Primary Scan CTA */}
          <div className="shrink-0 flex items-center gap-2">
            <button
              type="button"
              onClick={() => setIsVoiceBarOpen((v) => !v)}
              aria-pressed={isVoiceBarOpen}
              className={`min-h-[36px] px-3 py-1.5 rounded-xl border font-bold text-xs inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition cursor-pointer ${
                isVoiceBarOpen
                  ? "bg-cyan-500/20 border-cyan-400 text-cyan-200"
                  : "bg-[#141A28] hover:bg-slate-800 border-slate-700/80 text-cyan-300"
              }`}
            >
              <Mic className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">
                {isRu ? "Голос" : isAr ? "صوت" : "Voice"}
              </span>
            </button>

            <button
              type="button"
              onClick={() => handleOpenScanner("receipt")}
              className="min-h-[36px] px-3.5 py-1.5 rounded-xl bg-gradient-to-r from-cyan-500 to-violet-600 hover:from-cyan-400 hover:to-violet-500 text-slate-950 font-bold text-xs inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition cursor-pointer"
            >
              <Camera className="w-3.5 h-3.5" />
              <span>{isRu ? "Скан чека" : isAr ? "مسح الفاتورة" : "Scan"}</span>
            </button>
          </div>
        </div>
      </header>

      {/* WORKSPACE SHELL */}
      <main className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 pt-5 space-y-5">
        <VoiceControlBar
          isOpen={isVoiceBarOpen}
          lang={lang}
          currency={currency}
          activeTab={activeTab}
          plan={activePlan}
          onClose={() => setIsVoiceBarOpen(false)}
          onExecuteCommand={handleExecuteVoiceCommand}
        />

        {/* #10 & #11 Clean Utility Row: Expanding Top-to-Bottom Language & Currency Sliders, Export Report + Miles */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            {/* #10 Collapsible Top-to-Bottom Language Dropdown Slider */}
            <div ref={langDropdownRef} className="relative">
              <button
                type="button"
                onClick={() => {
                  setIsLangDropdownOpen((v) => !v);
                  setIsCurrencyDropdownOpen(false);
                }}
                className="h-9 px-3 rounded-xl bg-[#141A28] hover:bg-slate-800 border border-slate-800 text-xs font-bold text-white inline-flex items-center gap-2 cursor-pointer"
              >
                <span>{lang}</span>
                <ChevronDown
                  className={`w-3.5 h-3.5 text-cyan-400 transition-transform ${
                    isLangDropdownOpen ? "rotate-180" : ""
                  }`}
                />
              </button>

              {isLangDropdownOpen && (
                <div className="absolute top-10 left-0 w-44 bg-[#141A28] border border-slate-700/80 rounded-xl shadow-2xl p-1 z-40 space-y-0.5">
                  {LANG_OPTIONS.map((opt) => (
                    <button
                      key={opt.code}
                      type="button"
                      onClick={() => {
                        setLang(opt.code);
                        setIsLangDropdownOpen(false);
                      }}
                      className={`w-full px-3 py-2 rounded-lg text-xs font-semibold flex items-center justify-between cursor-pointer ${
                        lang === opt.code
                          ? "bg-cyan-500/20 text-cyan-300"
                          : "text-slate-300 hover:bg-slate-800 hover:text-white"
                      }`}
                    >
                      <span>{opt.label}</span>
                      {lang === opt.code && <Check className="w-3.5 h-3.5" />}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* #10 Collapsible Top-to-Bottom Currency Dropdown Slider with Exact Live FX */}
            <div ref={currencyDropdownRef} className="relative">
              <button
                type="button"
                onClick={() => {
                  setIsCurrencyDropdownOpen((v) => !v);
                  setIsLangDropdownOpen(false);
                }}
                className="h-9 px-3 rounded-xl bg-[#141A28] hover:bg-slate-800 border border-slate-800 text-xs font-mono font-bold text-cyan-300 inline-flex items-center gap-2 cursor-pointer"
              >
                <span>
                  {activeCurrencyMeta.symbol} {activeCurrencyMeta.code}
                </span>
                <ChevronDown
                  className={`w-3.5 h-3.5 text-slate-400 transition-transform ${
                    isCurrencyDropdownOpen ? "rotate-180 text-cyan-400" : ""
                  }`}
                />
              </button>

              {isCurrencyDropdownOpen && (
                <div className="absolute top-10 left-0 w-64 bg-[#141A28] border border-slate-700/80 rounded-xl shadow-2xl p-1.5 z-40 space-y-1">
                  {CURRENCY_OPTIONS.map((opt) => (
                    <button
                      key={opt.code}
                      type="button"
                      onClick={() => {
                        setCurrency(opt.code);
                        setIsCurrencyDropdownOpen(false);
                      }}
                      className={`w-full px-3 py-2 rounded-lg text-left flex items-center justify-between gap-2 cursor-pointer ${
                        currency === opt.code
                          ? "bg-cyan-500/20 text-cyan-300"
                          : "text-slate-300 hover:bg-slate-800 hover:text-white"
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-mono font-bold">
                          {opt.symbol} · {opt.code}
                        </div>
                        <div className="text-[10px] text-slate-400 font-mono truncate">
                          {opt.code === "RUB"
                            ? isRu
                              ? opt.nameRu
                              : opt.nameEn
                            : formatExactRateLabel(opt.code, lang)}
                        </div>
                      </div>
                      {currency === opt.code && (
                        <Check className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                      )}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            {customPlan && !authUser && (
              <button
                type="button"
                onClick={handleResetDemo}
                className="text-xs text-slate-400 hover:text-white inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>{isRu ? "Сброс" : "Reset"}</span>
              </button>
            )}

            {/* #16 Export Report to Email */}
            <button
              type="button"
              onClick={() => setIsReportModalOpen(true)}
              className="h-9 px-3 rounded-xl bg-[#141A28] hover:bg-slate-800 border border-slate-700/70 text-xs font-semibold text-emerald-300 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Mail className="w-3.5 h-3.5" />
              <span>{isRu ? "Выгрузить отчёт" : "Export Report"}</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab("pass")}
              className="h-9 bg-slate-800/80 hover:bg-slate-800 border border-slate-700/60 px-3 rounded-xl flex items-center gap-1.5 text-xs font-semibold text-cyan-300 font-mono tabular-nums whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5 text-cyan-400" />
              <span>{milesBalance} Miles</span>
            </button>
          </div>
        </div>

        {/* VIEWS */}
        {activeTab === "budget" && (
          <BudgetWorkspace
            plan={activePlan}
            lang={lang}
            currency={currency}
            spentByCategory={spentByCategory}
            isGenerating={isGeneratingPlan}
            planError={planError}
            visitedCountriesCount={visitedCountryCodes.length}
            onGeneratePlan={handleGeneratePlan}
            onUpdateBudgetLocal={handleUpdateBudgetLocal}
            onAdjustEnvelope={handleAdjustEnvelope}
            onSelectTransportOption={handleSelectTransportOption}
            onSelectStayOption={handleSelectStayOption}
            onBookYacht={handleBookYacht}
            onCancelYacht={handleCancelYacht}
            onToggleTravelInsurance={handleToggleTravelInsurance}
            onToggleFlightDelayInsurance={handleToggleFlightDelayInsurance}
            onAttachInsuranceDoc={handleAttachInsuranceDoc}
            onAddManualExpense={handleAddManualExpense}
            onOpenTimeline={() => setActiveTab("timeline")}
            onOpenExplore={() => setActiveTab("explore")}
            recentScans={scans}
          />
        )}

        {activeTab === "timeline" && (
          <TimelineWorkspace
            plan={activePlan}
            lang={lang}
            currency={currency}
            scans={scans}
            isGeneratingRoutes={isGeneratingRoutes}
            routesError={routesError}
            onGenerateRoutes={handleGenerateRoutes}
            onBackToBudget={() => setActiveTab("budget")}
            onOpenScanner={handleOpenScanner}
            onReplanDay={handleReplanDay}
            onAddManualExpense={handleAddManualExpense}
            onAddVoiceExpense={handleAddVoiceExpense}
          />
        )}

        {activeTab === "gastro" && (
          <GastroWorkspace
            plan={activePlan}
            lang={lang}
            currency={currency}
            scans={scans}
            milesBalance={milesBalance}
            activeTier={activeTier}
            unlockedPackIds={unlockedPackIds}
            onUnlockPackWithMiles={handleUnlockPackWithMiles}
            onUpgradePass={() => setActiveTab("pass")}
            onOpenScanner={handleOpenScanner}
            onLogQuickPlace={handleAddManualExpense}
          />
        )}

        {activeTab === "explore" && (
          <ExploreWorkspace
            plan={activePlan}
            lang={lang}
            visitedCountryCodes={visitedCountryCodes}
            tripCountryCodes={tripCountryCodes}
            onToggleCountry={handleToggleCountry}
          />
        )}

        {activeTab === "pass" && (
          <PassWorkspace
            lang={lang}
            currency={currency}
            milesBalance={milesBalance}
            activeTier={activeTier}
            onSelectTier={handleSelectTier}
            conciergeUnlocked={conciergeUnlocked}
            onToggleConcierge={() => setConciergeUnlocked((prev) => !prev)}
            scans={scans}
          />
        )}
      </main>

      {/* MOBILE BOTTOM BAR WITH RAISED CENTER CAMERA FAB */}
      <nav
        aria-label="Mobile navigation"
        className="lg:hidden fixed bottom-0 left-0 right-0 bg-[#0F141F]/95 backdrop-blur-lg border-t border-slate-800/80 px-2 py-2 flex justify-between items-center z-40"
      >
        <button
          type="button"
          onClick={() => setActiveTab("budget")}
          className={`flex-1 min-h-[44px] flex flex-col items-center justify-center gap-1 text-[10px] font-medium transition cursor-pointer ${
            activeTab === "budget" ? "text-cyan-400" : "text-slate-500"
          }`}
        >
          <Compass className="w-5 h-5" />
          <span>{isRu ? "Бюджет" : isAr ? "الميزانية" : "Budget"}</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("timeline")}
          className={`flex-1 min-h-[44px] flex flex-col items-center justify-center gap-1 text-[10px] font-medium transition cursor-pointer ${
            activeTab === "timeline" ? "text-cyan-400" : "text-slate-500"
          }`}
        >
          <MapPin className="w-5 h-5" />
          <span>{isRu ? "Маршрут" : isAr ? "المسار" : "Route"}</span>
        </button>

        {/* RAISED CENTER CAMERA FAB */}
        <div className="relative -top-5 px-1.5">
          <button
            type="button"
            onClick={() => handleOpenScanner("receipt")}
            aria-label="Scan receipt"
            className="w-14 h-14 rounded-full bg-gradient-to-tr from-cyan-500 to-violet-600 flex items-center justify-center text-white shadow-xl shadow-cyan-500/30 border-4 border-[#0F141F] transition active:scale-95 cursor-pointer"
          >
            <Camera className="w-6 h-6" />
          </button>
        </div>

        <button
          type="button"
          onClick={() => setActiveTab("gastro")}
          className={`flex-1 min-h-[44px] flex flex-col items-center justify-center gap-1 text-[10px] font-medium transition cursor-pointer ${
            activeTab === "gastro" ? "text-cyan-400" : "text-slate-500"
          }`}
        >
          <Flame className="w-5 h-5" />
          <span>{isRu ? "Гастро" : isAr ? "المذاق" : "Gastro"}</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("explore")}
          className={`flex-1 min-h-[44px] flex flex-col items-center justify-center gap-1 text-[10px] font-medium transition cursor-pointer ${
            activeTab === "explore" ? "text-cyan-400" : "text-slate-500"
          }`}
        >
          <Globe className="w-5 h-5" />
          <span>{isRu ? "Карта" : isAr ? "الخريطة" : "Map"}</span>
        </button>
      </nav>

      {/* VISION AI + ANTI-FRAUD SCANNER MODAL */}
      <ScannerModal
        isOpen={isScannerOpen}
        initialMode={scannerMode}
        destinationHint={activePlan.toDestination}
        lang={lang}
        currency={currency}
        existingHashes={existingHashes}
        onClose={() => setIsScannerOpen(false)}
        onSaveScannedEntry={handleSaveScannedEntry}
      />

      {/* EMAIL TRIP REPORT EXPORT MODAL */}
      <ReportExportModal
        isOpen={isReportModalOpen}
        onClose={() => setIsReportModalOpen(false)}
        plan={activePlan}
        scans={scans}
        visitedCountryCodes={visitedCountryCodes}
        linkedEmail={authUser?.email || linkedEmail}
        onLinkEmail={(em) => setLinkedEmail(em)}
        lang={lang}
        currency={currency}
      />

      {/* PWA INSTALL GUIDE MODAL (invoked from Nomad Wallet header hub) */}
      {showInstallGuideModal && (
        <div
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-sm bg-[#111726] border border-slate-800 rounded-3xl p-5 space-y-4 relative shadow-2xl">
            <button
              type="button"
              onClick={() => setShowInstallGuideModal(false)}
              aria-label="Close install guide"
              className="absolute top-4 right-4 text-slate-400 hover:text-white cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-cyan-500 to-violet-600 flex items-center justify-center shrink-0">
                <Smartphone className="w-5 h-5 text-white" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-white">
                  {isRu ? "Добавить Nomad Wallet на экран" : "Install Nomad Wallet"}
                </h3>
                <p className="text-[11px] text-slate-400">
                  {isRu
                    ? "Работает как отдельное приложение с оффлайн-кешем"
                    : "Runs standalone with offline cache"}
                </p>
              </div>
            </div>

            {isIOS ? (
              <ol className="space-y-2 text-xs text-slate-300 list-decimal list-inside bg-[#141A28] border border-slate-800 rounded-2xl p-3.5">
                <li>
                  {isRu
                    ? "Нажмите «Поделиться» внизу Safari."
                    : "Tap Share at the bottom of Safari."}
                </li>
                <li>
                  {isRu
                    ? "Выберите «На экран «Домой»»."
                    : "Scroll down and tap Add to Home Screen."}
                </li>
                <li>{isRu ? "Нажмите «Добавить»." : "Tap Add."}</li>
              </ol>
            ) : (
              <ol className="space-y-2 text-xs text-slate-300 list-decimal list-inside bg-[#141A28] border border-slate-800 rounded-2xl p-3.5">
                <li>
                  {isRu
                    ? "Откройте приложение в Chrome на Android."
                    : "Open in Chrome on Android."}
                </li>
                <li>
                  {isRu ? "Нажмите меню ⋮ в правом верхнем углу." : "Tap ⋮ in the top right."}
                </li>
                <li>
                  {isRu
                    ? "Выберите «Установить приложение»."
                    : "Tap Install app."}
                </li>
              </ol>
            )}

            <button
              type="button"
              onClick={() => setShowInstallGuideModal(false)}
              className="w-full py-2.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold text-xs cursor-pointer"
            >
              {isRu ? "Понятно" : "Got it"}
            </button>
          </div>
        </div>
      )}

      <OfflineIndicator lang={lang} />
    </div>
  );
}
