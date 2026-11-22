import React, { useMemo, useRef, useState } from "react";
import { motion } from "motion/react";
import {
  Anchor,
  ArrowLeftRight,
  Calculator,
  Calendar,
  Car,
  Check,
  ChevronDown,
  ChevronRight,
  Crown,
  FileText,
  Globe,
  Hotel,
  Loader2,
  MapPin,
  Minus,
  Pencil,
  Plane,
  Plus,
  ShieldAlert,
  ShieldCheck,
  Ship,
  Sparkles,
  Star,
  Train,
  Upload,
  Users,
  UtensilsCrossed,
  X,
} from "lucide-react";
import { CORRIDOR_PRESETS } from "../data/presets";
import {
  STANDARD_LODGING_OPTIONS,
  YACHT_FLEET,
  buildTransportOptions,
  calculateYachtCharterCostRub,
  estimateStandardLodgingRub,
} from "../data/catalog";
import {
  AppLang,
  BudgetEnvelopes,
  CurrencyCode,
  EnvelopeCategory,
  ScannedEntry,
  StandardStayType,
  StayType,
  TransportMode,
  TransportOption,
  TripPlan,
  TripStyle,
  YachtOffer,
  YachtReservation,
} from "../types/travel";
import {
  convertBetweenCurrencies,
  convertToRub,
  formatLocalEquivalent,
  formatMoneyFromRub,
  formatNumberSpaced,
  getCrossRate,
  getCurrencySymbol,
  getDestinationLocalCurrency,
  getLiveRatesMetadata,
} from "../utils/currency";
import { CityAutocompleteInput } from "./CityAutocompleteInput";

interface BudgetWorkspaceProps {
  plan: TripPlan;
  lang: AppLang;
  currency: CurrencyCode;
  spentByCategory: Record<EnvelopeCategory, number>;
  isGenerating: boolean;
  planError: string | null;
  visitedCountriesCount: number;
  onGeneratePlan: (params: {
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
  }) => Promise<void>;
  onUpdateBudgetLocal: (newBudgetRub: number) => void;
  onAdjustEnvelope: (key: keyof BudgetEnvelopes, deltaRub: number) => void;
  onSelectTransportOption: (option: TransportOption) => void;
  onSelectStayOption: (stayType: StayType, stayStars: number) => void;
  onBookYacht: (reservation: YachtReservation) => void;
  onCancelYacht: () => void;
  onToggleTravelInsurance: () => void;
  onToggleFlightDelayInsurance: () => void;
  onAttachInsuranceDoc: (fileName: string) => void;
  onAddManualExpense: (entry: {
    venue: string;
    note: string;
    amountRub: number;
    category: EnvelopeCategory;
  }) => void;
  onOpenTimeline: () => void;
  onOpenExplore: () => void;
  recentScans: ScannedEntry[];
}

export const BudgetWorkspace: React.FC<BudgetWorkspaceProps> = ({
  plan,
  lang,
  currency,
  spentByCategory,
  isGenerating,
  planError,
  visitedCountriesCount,
  onGeneratePlan,
  onUpdateBudgetLocal,
  onAdjustEnvelope,
  onSelectTransportOption,
  onSelectStayOption,
  onBookYacht,
  onCancelYacht,
  onToggleTravelInsurance,
  onToggleFlightDelayInsurance,
  onAttachInsuranceDoc,
  onAddManualExpense,
  onOpenTimeline,
  onOpenExplore,
  recentScans,
}) => {
  const isRu = lang === "RU";
  const isAr = lang === "AR";

  const [isEditingRoute, setIsEditingRoute] = useState(false);
  const [fromCity, setFromCity] = useState(plan.fromCity);
  const [toDestination, setToDestination] = useState(plan.toDestination);
  const [nights, setNights] = useState(plan.nights);
  const [childAges, setChildAges] = useState<number[]>(plan.childAges || []);
  const [adults, setAdults] = useState(
    Math.max(1, plan.travelers - (plan.childAges?.length || 0))
  );
  const [stayType, setStayType] = useState<StayType>(plan.stayType || "boutique");
  const [stayStars, setStayStars] = useState<number>(plan.stayStars || 4);
  const [transportModePref, setTransportModePref] = useState<TransportMode>(
    plan.transportMode || "flight"
  );
  const [budgetRub, setBudgetRub] = useState(plan.budgetRub);
  const [style, setStyle] = useState<TripStyle>(plan.style);
  const [priorityFocus, setPriorityFocus] = useState(plan.priorityFocus);
  const [segment, setSegment] = useState<"standard" | "vip_black">(
    plan.budgetRub >= 1_000_000 || plan.style === "vip_black" ? "vip_black" : "standard"
  );

  // Slide-down Transport Drawer state (#3 + #14)
  const [isTransportExpanded, setIsTransportExpanded] = useState(false);
  const [transportModeFilter, setTransportModeFilter] = useState<"all" | TransportMode>("all");

  // Slide-down Stay & Yacht Booking Drawer state
  const [isStayExpanded, setIsStayExpanded] = useState(false);
  const [stayFlowTab, setStayFlowTab] = useState<"lodging" | "yacht">("lodging");
  const [isEditYachtOpen, setIsEditYachtOpen] = useState(Boolean(plan.yachtReservation));
  const [yachtBookingMode, setYachtBookingMode] = useState<"alongside_hotel" | "replace_hotel">(
    plan.yachtReservation?.bookingMode ||
      (plan.stayType === "yacht" ? "replace_hotel" : "alongside_hotel")
  );
  const [yachtRegionFilter, setYachtRegionFilter] = useState<string>("ALL");
  const [selectedYachtHours, setSelectedYachtHours] = useState<Record<string, number>>({});
  const [yachtCharterDate, setYachtCharterDate] = useState<string>(
    new Date(Date.now() + 86400_000 * 2).toISOString().slice(0, 10)
  );
  const [yachtBookingToast, setYachtBookingToast] = useState<string | null>(null);

  // Right column sub-tab: Envelopes vs Built-in Expense Calculator (#4)
  const [rightPanelTab, setRightPanelTab] = useState<"envelopes" | "calculator">("envelopes");

  // Calculator state (#4)
  const [calcTitle, setCalcTitle] = useState("");
  const [calcAmount, setCalcAmount] = useState("2500");
  const [calcCurrency, setCalcCurrency] = useState<CurrencyCode>(currency);
  const [calcSplitCount, setCalcSplitCount] = useState<number>(Math.max(1, plan.travelers));
  const [calcTipPct, setCalcTipPct] = useState<number>(0);
  const [calcApplyPass3Pct, setCalcApplyPass3Pct] = useState<boolean>(false);
  const [calcCategory, setCalcCategory] = useState<EnvelopeCategory>("food");
  const [calcToast, setCalcToast] = useState<string | null>(null);

  // Inline quick-expense bar on Envelopes tab to test/log expenses directly next to progress bars
  const [isQuickExpenseOpen, setIsQuickExpenseOpen] = useState(false);
  const [quickExpCategory, setQuickExpCategory] = useState<EnvelopeCategory>("food");
  const [quickExpTitle, setQuickExpTitle] = useState("");
  const [quickExpAmount, setQuickExpAmount] = useState("1500");

  // Currency Converter Widget state (current currency <-> destination target currency)
  const [converterAmount, setConverterAmount] = useState<string>(
    currency === "RUB" ? "10000" : "100"
  );
  const [isConverterReversed, setIsConverterReversed] = useState<boolean>(false);

  const docInputRef = useRef<HTMLInputElement>(null);

  React.useEffect(() => {
    const nextChildAges = plan.childAges || [];
    setFromCity(plan.fromCity);
    setToDestination(plan.toDestination);
    setNights(plan.nights);
    setChildAges(nextChildAges);
    setAdults(Math.max(1, plan.travelers - nextChildAges.length));
    setStayType(plan.lodgingType || (plan.stayType && plan.stayType !== "yacht" ? plan.stayType : "boutique"));
    setStayStars(plan.stayStars || 4);
    setTransportModePref(plan.transportMode || "flight");
    setBudgetRub(plan.budgetRub);
    setStyle(plan.style);
    setPriorityFocus(plan.priorityFocus);
    setSegment(
      plan.budgetRub >= 1_000_000 || plan.style === "vip_black" ? "vip_black" : "standard"
    );
    setYachtBookingMode(
      plan.yachtReservation?.bookingMode ||
        (plan.stayType === "yacht" ? "replace_hotel" : "alongside_hotel")
    );
  }, [plan]);

  const minBudget = segment === "vip_black" ? 1_000_000 : 60_000;
  const maxBudget = segment === "vip_black" ? 5_000_000 : 500_000;
  const stepBudget = segment === "vip_black" ? 100_000 : 5_000;

  const transportOptions = useMemo(() => {
    if (plan.transportOptions && plan.transportOptions.length > 0) {
      return plan.transportOptions;
    }
    return buildTransportOptions({
      fromCity: plan.fromCity,
      toDestination: plan.toDestination,
      adults: Math.max(1, plan.travelers - (plan.childAges?.length || 0)),
      childAges: plan.childAges || [],
      baseTransportRub: plan.envelopes.transport,
    });
  }, [plan]);

  const filteredTransportOptions =
    transportModeFilter === "all"
      ? transportOptions
      : transportOptions.filter((o) => o.mode === transportModeFilter);

  // Insurances & Yacht costs automatically factored into budget accounting
  const travelInsuranceCostRub = plan.travelInsuranceEnabled
    ? plan.travelInsuranceCostRub ||
      Math.round(plan.nights * (adults * 450 + childAges.length * 320))
    : 0;
  const flightDelayCostRub = plan.flightDelayInsuranceEnabled
    ? plan.flightDelayInsuranceCostRub ||
      Math.max(1500, Math.round(plan.envelopes.transport * 0.045))
    : 0;
  const yachtCostRub = plan.yachtReservation?.totalCostRub || 0;
  const stayScansSpentRub = spentByCategory.stay || 0;
  const stayEnvelopeRub = Math.max(0, plan.envelopes.stay);
  const stayCommittedRub = stayScansSpentRub + yachtCostRub;
  const stayRemainingAfterYachtRub = Math.max(0, stayEnvelopeRub - stayCommittedRub);
  const stayOverrunRub = Math.max(0, stayCommittedRub - stayEnvelopeRub);

  const totalScansSpentRub = recentScans.reduce((acc, s) => acc + s.amountRub, 0);
  const totalCommittedExtraRub = travelInsuranceCostRub + flightDelayCostRub + yachtCostRub;
  const totalSpentAndCommittedRub = totalScansSpentRub + totalCommittedExtraRub;
  const remainingTotalBudgetRub = plan.budgetRub - totalSpentAndCommittedRub;
  const remainingDailyPerPersonRub = Math.round(
    remainingTotalBudgetRub / Math.max(1, plan.nights * Math.max(1, plan.travelers))
  );

  // Built-in calculator math
  const parsedCalcAmount = Math.max(0, Number(calcAmount.replace(",", ".")) || 0);
  const calcGrossRub = convertToRub(parsedCalcAmount, calcCurrency);
  const calcAfterPassRub = calcApplyPass3Pct ? calcGrossRub * 0.97 : calcGrossRub;
  const calcWithTipRub = calcAfterPassRub * (1 + calcTipPct / 100);
  const calcPerPersonRub = Math.round(calcWithTipRub / Math.max(1, calcSplitCount));

  // Currency Converter math (uses live FX rates)
  const targetDestCurrency = getDestinationLocalCurrency(plan.toDestination);
  const fxMeta = getLiveRatesMetadata();
  const converterFromCode = isConverterReversed ? targetDestCurrency.code : currency;
  const converterFromSymbol = isConverterReversed
    ? targetDestCurrency.symbol
    : getCurrencySymbol(currency);
  const converterToCode = isConverterReversed ? currency : targetDestCurrency.code;
  const converterToSymbol = isConverterReversed
    ? getCurrencySymbol(currency)
    : targetDestCurrency.symbol;
  const parsedConverterAmount = Math.max(
    0,
    Number(converterAmount.replace(",", ".").replace(/\s+/g, "")) || 0
  );
  const converterRate = getCrossRate(converterFromCode, converterToCode);
  const converterResult = convertBetweenCurrencies(
    parsedConverterAmount,
    converterFromCode,
    converterToCode
  );
  const formatConvertedOutput = (val: number, code: string) => {
    if (val <= 0) return "0";
    if (code === "IDR" || code === "VND" || val >= 1000) {
      return formatNumberSpaced(Math.round(val), lang);
    }
    return val.toFixed(2).replace(".", isRu ? "," : ".");
  };
  const converterPresets =
    converterFromCode === "RUB"
      ? [1000, 5000, 10000, 50000]
      : converterFromCode === "IDR"
      ? [100000, 500000, 1000000, 2500000]
      : [50, 100, 500, 1000];

  const handleSegmentSwitch = (nextSegment: "standard" | "vip_black") => {
    setSegment(nextSegment);
    if (nextSegment === "vip_black") {
      const targetBudget = budgetRub >= 1_000_000 ? budgetRub : 1_800_000;
      setBudgetRub(targetBudget);
      setStyle("vip_black");
      setStayType("villa");
      setStayStars(5);
      onUpdateBudgetLocal(targetBudget);
    } else {
      const targetBudget = budgetRub <= 500_000 ? budgetRub : 180_000;
      setBudgetRub(targetBudget);
      if (style === "vip_black") setStyle("streetfood");
      onUpdateBudgetLocal(targetBudget);
    }
  };

  const handleSliderChange = (nextBudget: number) => {
    setBudgetRub(nextBudget);
    onUpdateBudgetLocal(nextBudget);
  };

  const handleChildCountChange = (delta: number) => {
    const nextCount = Math.max(0, Math.min(6, childAges.length + delta));
    if (nextCount > childAges.length) {
      setChildAges([...childAges, 7]);
    } else if (nextCount < childAges.length) {
      setChildAges(childAges.slice(0, nextCount));
    }
  };

  const handleChildAgeChange = (idx: number, age: number) => {
    const safeAge = Math.max(1, Math.min(17, age));
    setChildAges((prev) => prev.map((a, i) => (i === idx ? safeAge : a)));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await onGeneratePlan({
      fromCity: fromCity.trim() || (isRu ? "Москва (SVO)" : "Moscow (SVO)"),
      toDestination: toDestination.trim() || (isRu ? "Стамбул (IST)" : "Istanbul (IST)"),
      nights,
      travelers: adults,
      childAges,
      stayType,
      stayStars,
      transportMode: transportModePref,
      budgetRub,
      style,
      priorityFocus,
    });
    setIsEditingRoute(false);
  };

  const handleCorridorQuickPick = async (preset: (typeof CORRIDOR_PRESETS)[number]) => {
    setSegment(preset.isVipBlack ? "vip_black" : "standard");
    setFromCity(preset.fromCity);
    setToDestination(preset.toDestination);
    setNights(preset.nights);
    setAdults(preset.travelers);
    setChildAges([]);
    setBudgetRub(preset.budgetRub);
    setStyle(preset.style);
    setPriorityFocus(preset.priorityFocus);
    await onGeneratePlan({
      fromCity: preset.fromCity,
      toDestination: preset.toDestination,
      nights: preset.nights,
      travelers: preset.travelers,
      childAges: [],
      stayType: preset.isVipBlack ? "villa" : "boutique",
      stayStars: preset.isVipBlack ? 5 : 4,
      transportMode: "flight",
      budgetRub: preset.budgetRub,
      style: preset.style,
      priorityFocus: preset.priorityFocus,
    });
  };

  const handleDocUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    onAttachInsuranceDoc(file.name);
    e.target.value = "";
  };

  const handleLogCalculatedShare = () => {
    if (calcPerPersonRub <= 0) return;
    const title = calcTitle.trim() || (isRu ? "Расчёт из калькулятора" : "Calculator expense");
    onAddManualExpense({
      venue: title,
      note:
        calcSplitCount > 1
          ? isRu
            ? `Доля 1/${calcSplitCount} (калькулятор)`
            : `Split 1/${calcSplitCount} share`
          : isRu
          ? "Из встроенного калькулятора"
          : "Calculator entry",
      amountRub: calcPerPersonRub,
      category: calcCategory,
    });
    setCalcToast(
      isRu
        ? `Списано в бюджет: ${title} · ${formatMoneyFromRub(calcPerPersonRub, currency, lang)}`
        : `Added to budget: ${title} · ${formatMoneyFromRub(calcPerPersonRub, currency, lang)}`
    );
    setCalcTitle("");
    setTimeout(() => setCalcToast(null), 4000);
  };

  const dailyFoodTarget = Math.round(plan.envelopes.food / Math.max(1, plan.nights));

  const activeTransportIcon =
    plan.transportMode === "train" ? (
      <Train className="w-4 h-4" />
    ) : plan.transportMode === "car" ? (
      <Car className="w-4 h-4" />
    ) : (
      <Plane className="w-4 h-4" />
    );

  const resolvedLodgingType: StandardStayType =
    plan.lodgingType ||
    (plan.stayType && plan.stayType !== "yacht" ? plan.stayType : null) ||
    (stayType !== "yacht" ? stayType : "boutique");

  const activeLodgingOption =
    STANDARD_LODGING_OPTIONS.find((s) => s.id === resolvedLodgingType) ||
    STANDARD_LODGING_OPTIONS[2];

  const isYachtOnlyStay = Boolean(
    plan.yachtReservation &&
      (plan.yachtReservation.bookingMode === "replace_hotel" || plan.stayType === "yacht")
  );

  const standardLodgingEstimate = useMemo(
    () =>
      estimateStandardLodgingRub({
        lodgingType: resolvedLodgingType,
        stayStars: plan.stayStars || stayStars,
        nights: plan.nights,
        adults,
        childAges,
      }),
    [resolvedLodgingType, plan.stayStars, stayStars, plan.nights, adults, childAges]
  );

  const filteredYachts =
    yachtRegionFilter === "ALL"
      ? YACHT_FLEET
      : YACHT_FLEET.filter((y) => y.regionTag === yachtRegionFilter);

  const handleConfirmYachtBooking = (
    yacht: YachtOffer,
    modeOverride?: "alongside_hotel" | "replace_hotel"
  ) => {
    const hours = selectedYachtHours[yacht.id] || yacht.minHours;
    const totalCostRub = calculateYachtCharterCostRub(yacht, hours);
    const activeMode = modeOverride || yachtBookingMode;

    const reservation: YachtReservation = {
      offerId: yacht.id,
      yachtName: yacht.name,
      marina: isRu ? yacht.marinaRu : yacht.marinaEn,
      date: yachtCharterDate,
      hours,
      guests: Math.min(yacht.capacityGuests, plan.travelers),
      captainIncluded: true,
      totalCostRub,
      bookingMode: activeMode,
    };

    onBookYacht(reservation);
    setYachtBookingToast(
      activeMode === "replace_hotel"
        ? isRu
          ? `Яхта «${yacht.name}» забронирована на ${yachtCharterDate} (${hours} ч) вместо отеля и учтена в конверте жилья!`
          : `Yacht "${yacht.name}" booked for ${yachtCharterDate} (${hours}h) replacing hotel stay!`
        : isRu
        ? `Яхта «${yacht.name}» добавлена в конверт жилья (${hours} ч) отдельно от отеля!`
        : `Yacht "${yacht.name}" added to stay budget (${hours}h) alongside your hotel!`
    );
    setTimeout(() => setYachtBookingToast(null), 5000);
  };

  const handleSwitchYachtMode = (nextMode: "alongside_hotel" | "replace_hotel") => {
    setYachtBookingMode(nextMode);
    if (plan.yachtReservation) {
      onBookYacht({
        ...plan.yachtReservation,
        bookingMode: nextMode,
      });
    }
  };

  const handleQuickExpenseSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const numeric = Number(quickExpAmount.replace(",", "."));
    if (!numeric || numeric <= 0) return;
    const amountRub = Math.round(convertToRub(numeric, currency));
    const title =
      quickExpTitle.trim() ||
      (isRu ? "Быстрый расход по категории" : "Quick category expense");
    onAddManualExpense({
      venue: title,
      note: isRu ? "Быстрое списание" : "Quick expense",
      amountRub,
      category: quickExpCategory,
    });
    setQuickExpTitle("");
    setQuickExpAmount("");
    setIsQuickExpenseOpen(false);
  };

  const envelopeCards: Array<{
    key: keyof BudgetEnvelopes;
    title: string;
    detail: string;
    icon: React.ReactNode;
    iconBoxClass: string;
    valueClass: string;
    barClass: string;
  }> = [
    {
      key: "transport",
      title:
        plan.transportMode === "train"
          ? isRu
            ? "Поезд / Ж/Д-маршрут"
            : "Rail & Station Transfer"
          : plan.transportMode === "car"
          ? isRu
            ? "Автотранспорт / Маршрут"
            : "Road Trip & Car"
          : segment === "vip_black"
          ? isRu
            ? "Бизнес-перелёт и трансфер"
            : "Business Flight & Transfer"
          : isRu
          ? "Транспортировка (перелёт, поезд, авто)"
          : isAr
          ? "النقل والرحلات"
          : "Transport (Flight, Train, Car)",
      detail: plan.transportDetail,
      icon: activeTransportIcon,
      iconBoxClass: "bg-blue-500/10 text-blue-400",
      valueClass: "text-white",
      barClass: "bg-gradient-to-r from-blue-500 to-cyan-400",
    },
    {
      key: "stay",
      title: isYachtOnlyStay
        ? isRu
          ? "Проживание на яхте (чартер)"
          : "Yacht Stay (No Hotel)"
        : plan.yachtReservation
        ? `${isRu ? activeLodgingOption.labelRu : activeLodgingOption.labelEn} · ${
            plan.stayStars || stayStars
          }★ + ${isRu ? "Яхта" : "Yacht"}`
        : `${isRu ? activeLodgingOption.labelRu : activeLodgingOption.labelEn} · ${
            plan.stayStars || stayStars
          }★`,
      detail: isYachtOnlyStay && plan.yachtReservation
        ? `${plan.yachtReservation.yachtName} · ${plan.yachtReservation.hours} ${isRu ? "ч" : "h"}`
        : plan.yachtReservation
        ? `${plan.stayDetail} · + ${plan.yachtReservation.yachtName}`
        : plan.stayDetail,
      icon: isYachtOnlyStay ? <Anchor className="w-4 h-4" /> : <Hotel className="w-4 h-4" />,
      iconBoxClass: "bg-purple-500/10 text-purple-400",
      valueClass: "text-white",
      barClass: "bg-gradient-to-r from-purple-500 to-violet-400",
    },
    {
      key: "food",
      title:
        segment === "vip_black"
          ? isRu
            ? "Закрытые ужины и гастрономия"
            : "Private Chef & Fine Dining"
          : isRu
          ? "Питание и базары"
          : isAr
          ? "الطعام والأسواق المحلية"
          : "Food & Street Markets",
      detail: `${formatMoneyFromRub(dailyFoodTarget, currency, lang)} (${formatLocalEquivalent(
        dailyFoodTarget,
        plan.toDestination,
        lang
      )}) / ${isRu ? "день" : isAr ? "يومياً" : "day"}`,
      icon: <UtensilsCrossed className="w-4 h-4" />,
      iconBoxClass: "bg-amber-500/10 text-amber-400",
      valueClass: "text-amber-300",
      barClass: "bg-gradient-to-r from-amber-400 to-yellow-300",
    },
    {
      key: "transitAndSights",
      title: isRu
        ? "Транспорт и впечатления"
        : isAr
        ? "المواصلات والمعالم"
        : "Local Transit & Sights",
      detail: plan.transitDetail,
      icon: <MapPin className="w-4 h-4" />,
      iconBoxClass: "bg-cyan-500/10 text-cyan-400",
      valueClass: "text-white",
      barClass: "bg-gradient-to-r from-cyan-500 to-teal-400",
    },
    {
      key: "reserve",
      title: isRu
        ? "Подушка безопасности"
        : isAr
        ? "الاحتياطي المالي"
        : "Safety Reserve",
      detail: isRu
        ? "Неприкосновенный валютный резерв"
        : isAr
        ? "رصيد طوارئ محمي"
        : "Protected currency buffer",
      icon: <ShieldCheck className="w-4 h-4" />,
      iconBoxClass: "bg-emerald-500/10 text-emerald-400",
      valueClass: "text-emerald-400",
      barClass: "bg-gradient-to-r from-emerald-500 to-teal-400",
    },
  ];

  const sliderProgress = Math.max(
    0,
    Math.min(100, ((budgetRub - minBudget) / (maxBudget - minBudget)) * 100)
  );

  const styleOptions: Array<{ id: TripStyle; labelRu: string; labelEn: string }> = [
    { id: "streetfood", labelRu: "Еда и рынки", labelEn: "Food & Markets" },
    { id: "balanced", labelRu: "Баланс", labelEn: "Balanced" },
    { id: "comfort", labelRu: "Комфорт", labelEn: "Comfort" },
    { id: "vip_black", labelRu: "Nomad Black", labelEn: "Nomad Black" },
  ];

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
      {/* LEFT COLUMN: Route Card + Children + Stay Stars + Budget Slider + 1-Click Insurance */}
      <div className="lg:col-span-5 space-y-4">
        {/* MENA -> Istanbul -> SEA Corridor Strip */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
          {CORRIDOR_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              disabled={isGenerating}
              onClick={() => handleCorridorQuickPick(preset)}
              className={`px-3 py-1.5 rounded-xl text-[11px] font-semibold border whitespace-nowrap shrink-0 transition cursor-pointer ${
                plan.toDestination === preset.toDestination
                  ? "bg-cyan-500/15 border-cyan-500/60 text-cyan-300"
                  : "bg-[#141A28] border-slate-800 text-slate-400 hover:text-white"
              }`}
            >
              {isRu ? preset.labelRu : preset.labelEn}
            </button>
          ))}
        </div>

        {/* Boarding-Pass Style Route Card */}
        <div className="bg-[#141A28] border border-slate-800 rounded-2xl p-4 space-y-3">
          <div className="flex items-center justify-between text-xs text-slate-400 font-medium gap-2">
            <span>{isRu ? "Маршрут" : isAr ? "المسار" : "Journey"}</span>
            <div className="flex items-center gap-3">
              <span className="text-cyan-400 font-semibold text-right">
                {plan.nights} {isRu ? "н." : "n."} ·{" "}
                {Math.max(1, plan.travelers - (plan.childAges?.length || 0))}{" "}
                {isRu ? "взр." : "ad."}
                {plan.childAges && plan.childAges.length > 0
                  ? ` + ${plan.childAges.length} ${isRu ? "дет." : "ch."} (${plan.childAges.join(
                      ", "
                    )} ${isRu ? "л." : "y."})`
                  : ""}
              </span>
              <button
                type="button"
                onClick={() => setIsEditingRoute((v) => !v)}
                className="text-slate-300 hover:text-cyan-300 inline-flex items-center gap-1 text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer"
              >
                <Pencil className="w-3 h-3" />
                <span>
                  {isEditingRoute
                    ? isRu
                      ? "Скрыть"
                      : "Close"
                    : isRu
                    ? "Настроить"
                    : "Edit"}
                </span>
              </button>
            </div>
          </div>

          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-sm font-bold text-white truncate">{plan.fromCity}</div>
              <div className="text-[11px] text-slate-500">
                {isRu ? "Точка отправления" : isAr ? "نقطة المغادرة" : "Origin hub"}
              </div>
            </div>
            <div className="w-9 h-9 rounded-full bg-slate-800/80 border border-slate-700/50 flex items-center justify-center shrink-0">
              <Plane className="w-4 h-4 text-cyan-400" />
            </div>
            <div className="text-end min-w-0">
              <div className="text-sm font-bold text-white truncate">
                {plan.toDestination}
              </div>
              <div className="text-[11px] text-slate-500">
                {isYachtOnlyStay
                  ? isRu
                    ? "Яхта (вместо отеля)"
                    : "Yacht Stay"
                  : `${isRu ? activeLodgingOption.labelRu : activeLodgingOption.labelEn} · ${
                      plan.stayStars || stayStars
                    }★`}
                {!isYachtOnlyStay && plan.yachtReservation
                  ? ` + ${isRu ? "Яхта" : "Yacht"}`
                  : ""}
              </div>
            </div>
          </div>

          {!isEditingRoute && (
            <div className="pt-2 border-t border-slate-800/70 flex items-center gap-2">
              <button
                type="button"
                disabled={isGenerating}
                onClick={() =>
                  onGeneratePlan({
                    fromCity: fromCity.trim() || plan.fromCity,
                    toDestination: toDestination.trim() || plan.toDestination,
                    nights,
                    travelers: adults,
                    childAges,
                    stayType,
                    stayStars,
                    transportMode: transportModePref,
                    budgetRub,
                    style,
                    priorityFocus,
                  })
                }
                className="flex-1 min-h-[36px] px-3 py-1.5 rounded-xl bg-gradient-to-r from-cyan-500/20 to-violet-500/20 hover:from-cyan-500/30 hover:to-violet-500/30 border border-cyan-500/40 text-xs font-bold text-cyan-200 inline-flex items-center justify-center gap-1.5 transition cursor-pointer disabled:opacity-60"
              >
                {isGenerating ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-cyan-400" />
                    <span>{isRu ? "Генерация..." : "Generating..."}</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="w-3.5 h-3.5 text-cyan-400" />
                    <span>{isRu ? "Сгенерировать маршрут" : "Generate Route"}</span>
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={onOpenTimeline}
                className="min-h-[36px] px-3 py-1.5 rounded-xl bg-[#0F141F] hover:bg-slate-800 border border-slate-800 text-xs font-semibold text-slate-300 hover:text-white inline-flex items-center gap-1 transition cursor-pointer whitespace-nowrap"
              >
                <span>{isRu ? "Маршруты" : "Routes"}</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Expandable AI Trip Builder Form with City Autocomplete, Children 1-17, Tour-Op Stay + Stars */}
          {isEditingRoute && (
            <form
              onSubmit={handleSubmit}
              className="pt-3 mt-3 border-t border-slate-800/80 space-y-3.5"
            >
              {/* #1 City Autocomplete */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <CityAutocompleteInput
                  value={fromCity}
                  onChange={setFromCity}
                  placeholder={isRu ? "Откуда (введите город)" : "From city"}
                  lang={lang}
                  ariaLabel="Origin city"
                />
                <CityAutocompleteInput
                  value={toDestination}
                  onChange={setToDestination}
                  placeholder={isRu ? "Куда (введите город/страну)" : "Destination city"}
                  lang={lang}
                  ariaLabel="Destination city"
                />
              </div>

              {/* Nights + Adults + Children (#2) */}
              <div className="grid grid-cols-3 gap-2">
                <div className="bg-[#0F141F] border border-slate-800 rounded-xl px-2.5 py-2 flex items-center justify-between gap-1">
                  <span className="text-[11px] text-slate-400">
                    {isRu ? "Ночей:" : "Nights:"}{" "}
                    <strong className="text-white">{nights}</strong>
                  </span>
                  <div className="flex gap-1">
                    <button
                      type="button"
                      onClick={() => setNights((n) => Math.max(1, n - 1))}
                      className="w-5 h-5 rounded bg-slate-800 text-slate-200 flex items-center justify-center cursor-pointer"
                    >
                      <Minus className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setNights((n) => Math.min(14, n + 1))}
                      className="w-5 h-5 rounded bg-slate-800 text-slate-200 flex items-center justify-center cursor-pointer"
                    >
                      <Plus className="w-3 h-3" />
                    </button>
                  </div>
                </div>

                <div className="bg-[#0F141F] border border-slate-800 rounded-xl px-2.5 py-2 flex items-center justify-between gap-1">
                  <span className="text-[11px] text-slate-400">
                    {isRu ? "Взр:" : "Ad:"}{" "}
                    <strong className="text-white">{adults}</strong>
                  </span>
                  <div className="flex gap-1">
                    <button
                      type="button"
                      onClick={() => setAdults((a) => Math.max(1, a - 1))}
                      className="w-5 h-5 rounded bg-slate-800 text-slate-200 flex items-center justify-center cursor-pointer"
                    >
                      <Minus className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setAdults((a) => Math.min(10, a + 1))}
                      className="w-5 h-5 rounded bg-slate-800 text-slate-200 flex items-center justify-center cursor-pointer"
                    >
                      <Plus className="w-3 h-3" />
                    </button>
                  </div>
                </div>

                <div className="bg-[#0F141F] border border-slate-800 rounded-xl px-2.5 py-2 flex items-center justify-between gap-1">
                  <span className="text-[11px] text-slate-400">
                    {isRu ? "Дети:" : "Kids:"}{" "}
                    <strong className="text-cyan-300">{childAges.length}</strong>
                  </span>
                  <div className="flex gap-1">
                    <button
                      type="button"
                      onClick={() => handleChildCountChange(-1)}
                      className="w-5 h-5 rounded bg-slate-800 text-slate-200 flex items-center justify-center cursor-pointer"
                    >
                      <Minus className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleChildCountChange(1)}
                      className="w-5 h-5 rounded bg-slate-800 text-slate-200 flex items-center justify-center cursor-pointer"
                    >
                      <Plus className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              </div>

              {/* #2 Child age selectors 1 to 17 years */}
              {childAges.length > 0 && (
                <div className="bg-[#0F141F] border border-slate-800 rounded-xl p-2.5 space-y-2">
                  <div className="text-[11px] font-semibold text-cyan-300 flex items-center gap-1.5">
                    <Users className="w-3.5 h-3.5" />
                    <span>
                      {isRu
                        ? "Возраст детей (1–17 лет для расчёта тарифов):"
                        : "Children Ages (1–17 yrs for fares & stay):"}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {childAges.map((age, idx) => (
                      <div key={idx} className="flex items-center justify-between gap-1.5 bg-[#141A28] border border-slate-800 rounded-lg px-2 py-1">
                        <span className="text-[11px] text-slate-400">
                          {isRu ? `Реб. ${idx + 1}` : `Child ${idx + 1}`}
                        </span>
                        <select
                          value={age}
                          onChange={(e) =>
                            handleChildAgeChange(idx, Number(e.target.value))
                          }
                          aria-label={`Child ${idx + 1} age`}
                          className="bg-transparent text-xs font-mono font-bold text-white focus:outline-none cursor-pointer"
                        >
                          {Array.from({ length: 17 }, (_, i) => i + 1).map((yr) => (
                            <option key={yr} value={yr} className="bg-[#141A28]">
                              {yr} {isRu ? (yr === 1 ? "год" : yr < 5 ? "года" : "лет") : "y.o."}
                            </option>
                          ))}
                        </select>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* #13 Standard Hotel/Villa Lodging + Stars (Separated from Yacht Reservation) */}
              <div className="bg-[#0F141F] border border-slate-800 rounded-xl p-3 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold text-slate-300 inline-flex items-center gap-1.5">
                    <Hotel className="w-3.5 h-3.5 text-purple-400" />
                    <span>
                      {isRu ? "Стандартное жильё (отели / виллы):" : "Standard Hotel / Villa Lodging:"}
                    </span>
                  </span>
                  <div className="flex items-center gap-1">
                    {[1, 2, 3, 4, 5].map((star) => (
                      <button
                        key={star}
                        type="button"
                        onClick={() => setStayStars(star)}
                        aria-label={`${star} stars`}
                        className="p-0.5 cursor-pointer"
                      >
                        <Star
                          className={`w-3.5 h-3.5 transition ${
                            star <= stayStars
                              ? "fill-amber-400 text-amber-400"
                              : "text-slate-600"
                          }`}
                        />
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {STANDARD_LODGING_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        setStayType(opt.id);
                        setStayStars(opt.defaultStars);
                        onSelectStayOption(opt.id, opt.defaultStars);
                      }}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-medium border transition inline-flex items-center gap-1 cursor-pointer ${
                        resolvedLodgingType === opt.id && !isYachtOnlyStay
                          ? "bg-purple-500/20 border-purple-500/60 text-purple-200"
                          : "bg-[#141A28] border-slate-800 text-slate-400 hover:text-white"
                      }`}
                    >
                      <span>{isRu ? opt.labelRu : opt.labelEn}</span>
                    </button>
                  ))}
                </div>

                <div className="flex items-center justify-between text-[10px] text-slate-400 pt-1 border-t border-slate-800/60">
                  <span>
                    {isYachtOnlyStay
                      ? isRu
                        ? "Отель отключён (выбрано проживание на яхте)"
                        : "Hotel disabled (replaced by yacht stay)"
                      : isRu
                      ? `Ориентир отеля/виллы (${nights} н.):`
                      : `Est. hotel/villa (${nights}n):`}
                  </span>
                  <span className="font-mono font-semibold text-purple-300">
                    {isYachtOnlyStay
                      ? formatMoneyFromRub(0, currency, lang)
                      : formatMoneyFromRub(standardLodgingEstimate.totalRub, currency, lang)}
                  </span>
                </div>
              </div>

              {/* Separate Yacht Reservation Section inside Stay Configurator */}
              <div className="bg-[#0F141F] border border-cyan-500/30 rounded-xl p-3 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => setIsEditYachtOpen((v) => !v)}
                    className="text-[11px] font-semibold text-cyan-300 inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Anchor className="w-3.5 h-3.5" />
                    <span>
                      {isRu
                        ? "Бронирование яхты (отдельно от отеля/виллы)"
                        : "Yacht Reservation (Separate Marine Option)"}
                    </span>
                    <ChevronDown
                      className={`w-3.5 h-3.5 transition-transform ${
                        isEditYachtOpen ? "rotate-180" : ""
                      }`}
                    />
                  </button>
                  {plan.yachtReservation ? (
                    <button
                      type="button"
                      onClick={onCancelYacht}
                      className="text-[10px] text-rose-300 hover:text-rose-200 cursor-pointer"
                    >
                      {isRu ? "Сбросить яхту" : "Clear yacht"}
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setIsEditYachtOpen((v) => !v)}
                      className="text-[10px] text-cyan-400 hover:text-cyan-300 font-semibold cursor-pointer"
                    >
                      {isEditYachtOpen
                        ? isRu
                          ? "Скрыть"
                          : "Hide"
                        : isRu
                        ? "+ Добавить яхту"
                        : "+ Add Yacht"}
                    </button>
                  )}
                </div>

                {plan.yachtReservation && (
                  <div className="text-[11px] bg-emerald-500/10 border border-emerald-500/35 rounded-lg px-2.5 py-1.5 flex items-center justify-between gap-2 text-emerald-200">
                    <span className="truncate">
                      {plan.yachtReservation.yachtName} ({plan.yachtReservation.hours}{" "}
                      {isRu ? "ч" : "h"})
                    </span>
                    <span className="font-mono font-bold shrink-0">
                      {formatMoneyFromRub(plan.yachtReservation.totalCostRub, currency, lang)}
                    </span>
                  </div>
                )}

                {isEditYachtOpen && (
                  <div className="space-y-2 pt-1 border-t border-slate-800/80">
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleSwitchYachtMode("alongside_hotel")}
                        className={`py-1.5 px-2 rounded-lg text-[10px] font-semibold border cursor-pointer ${
                          yachtBookingMode === "alongside_hotel"
                            ? "bg-cyan-500/15 border-cyan-500/60 text-cyan-200"
                            : "bg-[#141A28] border-slate-800 text-slate-400"
                        }`}
                      >
                        {isRu ? "+ Вместе с отелем" : "+ Alongside Hotel"}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleSwitchYachtMode("replace_hotel")}
                        className={`py-1.5 px-2 rounded-lg text-[10px] font-semibold border cursor-pointer ${
                          yachtBookingMode === "replace_hotel"
                            ? "bg-cyan-500/15 border-cyan-500/60 text-cyan-200"
                            : "bg-[#141A28] border-slate-800 text-slate-400"
                        }`}
                      >
                        {isRu ? "Вместо отеля (на яхте)" : "Replace Hotel (Yacht Stay)"}
                      </button>
                    </div>

                    <div className="grid grid-cols-1 gap-1.5 max-h-44 overflow-y-auto pr-0.5">
                      {YACHT_FLEET.map((yacht) => {
                        const isBooked = plan.yachtReservation?.offerId === yacht.id;
                        const hours = selectedYachtHours[yacht.id] || yacht.minHours;
                        const yachtPrice = calculateYachtCharterCostRub(yacht, hours);
                        return (
                          <button
                            key={yacht.id}
                            type="button"
                            onClick={() => handleConfirmYachtBooking(yacht)}
                            className={`w-full text-left p-2 rounded-lg border flex items-center justify-between gap-2 transition cursor-pointer ${
                              isBooked
                                ? "bg-emerald-500/15 border-emerald-500/50 text-emerald-200"
                                : "bg-[#141A28] border-slate-800 hover:border-cyan-500/50 text-slate-200"
                            }`}
                          >
                            <div className="min-w-0">
                              <div className="text-[11px] font-bold truncate">
                                {yacht.name}
                              </div>
                              <div className="text-[10px] text-slate-400 truncate">
                                {isRu ? yacht.marinaRu : yacht.marinaEn} · {hours}{" "}
                                {isRu ? "ч" : "h"} · {yacht.capacityGuests}{" "}
                                {isRu ? "гост." : "pax"}
                              </div>
                            </div>
                            <div className="text-[11px] font-mono font-bold text-cyan-300 shrink-0">
                              {formatMoneyFromRub(yachtPrice, currency, lang)}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>

              {/* Transport Mode Quick Preference */}
              <div className="grid grid-cols-3 gap-1.5">
                {(
                  [
                    { id: "flight", labelRu: "Перелёт", labelEn: "Flight", icon: Plane },
                    { id: "train", labelRu: "Поезд", labelEn: "Train", icon: Train },
                    { id: "car", labelRu: "Авто", labelEn: "Car", icon: Car },
                  ] as const
                ).map((m) => {
                  const Icon = m.icon;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setTransportModePref(m.id)}
                      className={`py-1.5 px-2 rounded-lg text-[11px] font-semibold border inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                        transportModePref === m.id
                          ? "bg-cyan-500/15 border-cyan-500/60 text-cyan-300"
                          : "bg-[#0F141F] border-slate-800 text-slate-400"
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                      <span>{isRu ? m.labelRu : m.labelEn}</span>
                    </button>
                  );
                })}
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                {styleOptions.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setStyle(opt.id)}
                    className={`py-1.5 px-2 rounded-lg text-[11px] font-medium border whitespace-nowrap transition-colors cursor-pointer ${
                      style === opt.id
                        ? "bg-cyan-500/15 border-cyan-500/60 text-cyan-300"
                        : "bg-[#0F141F] border-slate-800 text-slate-400"
                    }`}
                  >
                    {isRu ? opt.labelRu : opt.labelEn}
                  </button>
                ))}
              </div>

              <button
                type="submit"
                disabled={isGenerating}
                className="w-full min-h-[42px] bg-gradient-to-r from-cyan-500 to-violet-600 hover:from-cyan-400 hover:to-violet-500 text-slate-950 font-bold rounded-xl text-xs flex items-center justify-center gap-2 transition active:scale-[0.98] shadow-lg shadow-violet-500/20 cursor-pointer"
              >
                {isGenerating ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>{isRu ? "Пересчитываем маршрут..." : "Building itinerary..."}</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="w-4 h-4" />
                    <span>{isRu ? "Собрать новый маршрут с ИИ" : "Generate AI Trip Plan"}</span>
                  </>
                )}
              </button>
            </form>
          )}
        </div>

        {/* Budget Slider Card (Standard 60k-500k + Nomad Black 1M-5M) */}
        <div className="bg-[#141A28] border border-slate-800 rounded-2xl p-5 space-y-4">
          <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-[#0F141F] border border-slate-800">
            <button
              type="button"
              onClick={() => handleSegmentSwitch("standard")}
              className={`py-1.5 px-2.5 rounded-lg text-xs font-semibold whitespace-nowrap transition cursor-pointer ${
                segment === "standard"
                  ? "bg-slate-800 text-white"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              {isRu ? "Базовый (60k – 500k)" : "Standard ($700 – $6k)"}
            </button>
            <button
              type="button"
              onClick={() => handleSegmentSwitch("vip_black")}
              className={`py-1.5 px-2.5 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition cursor-pointer ${
                segment === "vip_black"
                  ? "bg-gradient-to-r from-cyan-500/20 to-violet-500/20 border border-cyan-500/50 text-cyan-300"
                  : "text-slate-400 hover:text-cyan-300"
              }`}
            >
              <Crown className="w-3.5 h-3.5 text-cyan-400" />
              <span>Nomad Black (1M – 5M)</span>
            </button>
          </div>

          <div className="flex justify-between items-center gap-2">
            <span className="text-xs font-medium text-slate-400">
              {isRu
                ? "Ваш бюджет на поездку:"
                : isAr
                ? "ميزانية الرحلة:"
                : "Total Trip Budget:"}
            </span>
            <span className="text-xs text-emerald-400 font-semibold">
              {isRu ? "Гарантия 0% переплат" : isAr ? "بدون تجاوز الميزانية" : "Zero overspending"}
            </span>
          </div>

          <div className="space-y-0.5">
            <div className="text-3xl font-extrabold tracking-tight text-white font-mono tabular-nums">
              {formatMoneyFromRub(budgetRub, currency, lang)}
            </div>
            <div className="text-xs text-cyan-300/90 font-mono tabular-nums">
              {isRu ? "Локальный эквивалент:" : "Local equivalent:"}{" "}
              {formatLocalEquivalent(budgetRub, plan.toDestination, lang)}
            </div>
          </div>

          <div className="space-y-2">
            <div className="relative w-full flex items-center py-2">
              <div className="absolute w-full h-2.5 bg-slate-800 rounded-full" />
              <div
                className="absolute h-2.5 rounded-full pointer-events-none bg-gradient-to-r from-cyan-500 to-violet-600"
                style={{ width: `${sliderProgress}%` }}
              />
              <input
                type="range"
                min={minBudget}
                max={maxBudget}
                step={stepBudget}
                value={Math.min(maxBudget, Math.max(minBudget, budgetRub))}
                onChange={(e) => handleSliderChange(Number(e.target.value))}
                aria-label="Trip budget slider"
                className="relative w-full h-2.5 opacity-0 cursor-pointer z-10"
              />
              <div
                className="absolute w-6 h-6 bg-white border-2 border-cyan-400 rounded-full shadow-lg shadow-cyan-500/50 pointer-events-none transition-all"
                style={{ left: `calc(${sliderProgress}% - 12px)` }}
              />
            </div>
            <div className="flex justify-between text-[10px] text-slate-500 font-medium font-mono tabular-nums">
              <span>{formatMoneyFromRub(minBudget, currency, lang)}</span>
              <span>{formatMoneyFromRub(maxBudget, currency, lang)}</span>
            </div>
          </div>

          {!isEditingRoute && (
            <button
              type="button"
              onClick={() => setIsEditingRoute(true)}
              className="w-full py-2 rounded-xl bg-[#0F141F] hover:bg-slate-800/80 border border-slate-800 text-xs font-medium text-slate-300 transition-colors cursor-pointer"
            >
              {isRu
                ? "Настроить города, детей (1–17 лет), звёзды отеля"
                : "Configure cities, children (1–17), hotel stars"}
            </button>
          )}
        </div>

        {/* #5 1-CLICK TRAVEL & HEALTH INSURANCE + DOCUMENT UPLOAD */}
        <div className="bg-[#141A28] border border-slate-800 rounded-2xl p-4 space-y-3">
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-1 min-w-0">
              <div className="text-xs font-bold text-white flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>
                  {isRu
                    ? "Страхование путешествия в 1 клик"
                    : "1-Click Travel & Health Insurance"}
                </span>
              </div>
              <p className="text-[11px] text-slate-400 leading-relaxed">
                {isRu
                  ? "Временный партнёр (здоровье до $50k + багаж). Расход сразу учитывается в бюджете поездки."
                  : "Partner medical & baggage coverage ($50k). Immediately accounted in trip budget."}
              </p>
            </div>
            <div className="text-right shrink-0">
              <div className="text-xs font-bold font-mono text-emerald-400">
                {formatMoneyFromRub(
                  Math.round(plan.nights * (adults * 450 + childAges.length * 320)),
                  currency,
                  lang
                )}
              </div>
              <div className="text-[10px] text-slate-500">
                {isRu ? "на всю группу" : "full group"}
              </div>
            </div>
          </div>

          <input
            ref={docInputRef}
            type="file"
            accept=".pdf,.jpg,.jpeg,.png"
            onChange={handleDocUpload}
            className="hidden"
          />

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onToggleTravelInsurance}
              className={`flex-1 min-h-[38px] px-3 py-2 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 transition cursor-pointer ${
                plan.travelInsuranceEnabled
                  ? "bg-emerald-500/20 border border-emerald-500/50 text-emerald-300"
                  : "bg-gradient-to-r from-cyan-500 to-violet-600 hover:from-cyan-400 hover:to-violet-500 text-slate-950"
              }`}
            >
              {plan.travelInsuranceEnabled ? (
                <>
                  <Check className="w-3.5 h-3.5" />
                  <span>{isRu ? "Полис здоровья активен" : "Health Policy Active"}</span>
                </>
              ) : (
                <>
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>{isRu ? "Оформить в 1 клик" : "Activate 1-Click Policy"}</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => docInputRef.current?.click()}
              className="min-h-[38px] px-3 py-2 rounded-xl bg-[#0F141F] border border-slate-700 hover:border-cyan-500/50 text-xs font-semibold text-slate-200 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5 text-cyan-400" />
              <span>
                {plan.insuranceDocName
                  ? isRu
                    ? "Документ приложен"
                    : "Doc attached"
                  : isRu
                  ? "Подгрузить документы"
                  : "Attach Docs"}
              </span>
            </button>
          </div>

          {plan.insuranceDocName && (
            <div className="text-[11px] text-cyan-300 bg-[#0F141F] border border-slate-800 rounded-lg px-2.5 py-1.5 flex items-center gap-1.5">
              <FileText className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{plan.insuranceDocName}</span>
            </div>
          )}
        </div>

        {planError && (
          <div className="rounded-xl bg-rose-500/10 border border-rose-500/30 px-3.5 py-2.5 text-xs text-rose-300">
            {planError}
          </div>
        )}

        {/* Visited Countries Map Shortcut */}
        <button
          type="button"
          onClick={onOpenExplore}
          className="w-full bg-[#141A28] hover:border-cyan-500/50 border border-slate-800 rounded-2xl p-3.5 flex items-center justify-between gap-3 text-left transition cursor-pointer"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-cyan-500/10 text-cyan-400 flex items-center justify-center shrink-0">
              <Globe className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="text-xs font-bold text-white truncate">
                {isRu ? "Карта посещений стран" : "Visited Countries Map"}
              </div>
              <div className="text-[11px] text-slate-400 truncate">
                {isRu
                  ? `Отмечено стран: ${visitedCountriesCount} · подсветка маршрута`
                  : `Visited countries: ${visitedCountriesCount} · live route map`}
              </div>
            </div>
          </div>
          <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
        </button>
      </div>

      {/* RIGHT COLUMN: Envelopes + Slide-Down Transport + Embedded Expense Calculator */}
      <div className="lg:col-span-7 space-y-4">
        <div className="bg-[#141A28] border border-slate-800 rounded-2xl p-4 sm:p-5 space-y-3.5">
          {/* Header + Embedded Calculator Switcher (#4) */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex items-center p-1 rounded-xl bg-[#0F141F] border border-slate-800">
              <button
                type="button"
                onClick={() => setRightPanelTab("envelopes")}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
                  rightPanelTab === "envelopes"
                    ? "bg-slate-800 text-white"
                    : "text-slate-400 hover:text-white"
                }`}
              >
                {isRu ? "Конверты капитала" : "Budget Envelopes"}
              </button>
              <button
                type="button"
                onClick={() => setRightPanelTab("calculator")}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition cursor-pointer ${
                  rightPanelTab === "calculator"
                    ? "bg-cyan-500/20 text-cyan-300"
                    : "text-slate-400 hover:text-white"
                }`}
              >
                <Calculator className="w-3.5 h-3.5" />
                <span>{isRu ? "Калькулятор расходов" : "Expense Calculator"}</span>
              </button>
            </div>

            <div className="text-xs text-slate-500 font-mono tabular-nums">
              {isRu ? "Остаток:" : "Balance:"}{" "}
              <strong
                className={
                  remainingTotalBudgetRub >= 0 ? "text-emerald-400" : "text-rose-400"
                }
              >
                {formatMoneyFromRub(remainingTotalBudgetRub, currency, lang)}
              </strong>
            </div>
          </div>

          {rightPanelTab === "envelopes" ? (
            <>
              <div className="space-y-2.5">
                {envelopeCards.map((env) => {
                  const allocated = Math.max(0, plan.envelopes[env.key]);
                  const committedForCategory =
                    env.key === "transport"
                      ? flightDelayCostRub
                      : env.key === "stay"
                      ? yachtCostRub
                      : env.key === "reserve"
                      ? travelInsuranceCostRub
                      : 0;
                  const spent = (spentByCategory[env.key] || 0) + committedForCategory;
                  const rawPct =
                    allocated > 0 ? (spent / allocated) * 100 : spent > 0 ? 100 : 0;
                  const clampedPct = Math.max(0, Math.min(100, rawPct));
                  const displayPct = Math.round(rawPct);
                  const budgetSharePct =
                    plan.budgetRub > 0
                      ? Math.max(0, Math.min(100, Math.round((allocated / plan.budgetRub) * 100)))
                      : 0;
                  const activeBarClass =
                    rawPct > 100
                      ? "bg-gradient-to-r from-rose-500 to-amber-500"
                      : rawPct >= 80
                      ? "bg-gradient-to-r from-amber-400 to-orange-500"
                      : env.barClass;
                  const isTransportCard = env.key === "transport";
                  const isStayCard = env.key === "stay";
                  const isExpandable = isTransportCard || isStayCard;

                  return (
                    <div key={env.key} className="space-y-2">
                      <div
                        onClick={
                          isTransportCard
                            ? () => setIsTransportExpanded((prev) => !prev)
                            : isStayCard
                            ? () => setIsStayExpanded((prev) => !prev)
                            : undefined
                        }
                        className={`bg-[#0F141F]/90 border rounded-xl p-3.5 space-y-2.5 transition ${
                          isExpandable
                            ? "cursor-pointer hover:border-cyan-500/50 border-slate-700/80"
                            : "border-slate-800/80"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-3">
                          <div className="flex items-center gap-3 min-w-0">
                            <div
                              className={`w-9 h-9 rounded-lg ${env.iconBoxClass} flex items-center justify-center shrink-0`}
                            >
                              {env.icon}
                            </div>
                            <div className="min-w-0">
                              <div className="text-xs font-semibold text-white truncate flex items-center gap-1.5">
                                <span className="truncate">{env.title}</span>
                                {isTransportCard && (
                                  <ChevronDown
                                    className={`w-3.5 h-3.5 text-cyan-400 shrink-0 transition-transform ${
                                      isTransportExpanded ? "rotate-180" : ""
                                    }`}
                                  />
                                )}
                                {isStayCard && (
                                  <ChevronDown
                                    className={`w-3.5 h-3.5 text-purple-400 shrink-0 transition-transform ${
                                      isStayExpanded ? "rotate-180" : ""
                                    }`}
                                  />
                                )}
                              </div>
                              <div className="text-[11px] text-slate-400 truncate">
                                {env.detail}
                              </div>
                            </div>
                          </div>

                          <div
                            className="flex items-center gap-2 shrink-0"
                            onClick={(e) => e.stopPropagation()}
                          >
                            {env.key !== "reserve" && (
                              <div className="hidden sm:flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => onAdjustEnvelope(env.key, -5000)}
                                  aria-label={`Decrease ${env.title}`}
                                  className="w-7 h-7 rounded-lg bg-slate-800/80 hover:bg-slate-700 text-slate-300 flex items-center justify-center transition-colors cursor-pointer"
                                >
                                  <Minus className="w-3 h-3" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => onAdjustEnvelope(env.key, 5000)}
                                  aria-label={`Increase ${env.title}`}
                                  className="w-7 h-7 rounded-lg bg-slate-800/80 hover:bg-slate-700 text-slate-300 flex items-center justify-center transition-colors cursor-pointer"
                                >
                                  <Plus className="w-3 h-3" />
                                </button>
                              </div>
                            )}
                            <div className="text-end">
                              <div
                                className={`text-xs sm:text-sm font-bold font-mono tabular-nums ${env.valueClass}`}
                              >
                                {formatMoneyFromRub(allocated, currency, lang)}
                              </div>
                              <div className="text-[10px] text-slate-500 font-mono tabular-nums">
                                {formatLocalEquivalent(allocated, plan.toDestination, lang)}
                              </div>
                            </div>
                          </div>
                        </div>

                        {/* Smooth Animated Category Expense Progress Bar */}
                        <div className="space-y-1">
                          <div className="flex items-center justify-between text-[10px] font-mono tabular-nums">
                            <span
                              className={
                                rawPct > 100
                                  ? "text-rose-400 font-semibold"
                                  : rawPct >= 80
                                  ? "text-amber-300 font-semibold"
                                  : "text-slate-400"
                              }
                            >
                              {isRu ? "Расход" : "Spent"}:{" "}
                              {formatMoneyFromRub(spent, currency, lang)} · {displayPct}%
                            </span>
                            <span className="text-slate-500">
                              {isRu ? "Доля" : "Share"}: {budgetSharePct}%
                            </span>
                          </div>
                          <div
                            className="relative h-2 w-full rounded-full bg-slate-800/90 overflow-hidden"
                            role="progressbar"
                            aria-valuenow={displayPct}
                            aria-valuemin={0}
                            aria-valuemax={100}
                            aria-label={env.title}
                          >
                            <motion.div
                              initial={{ width: 0 }}
                              animate={{ width: `${budgetSharePct}%` }}
                              transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
                              className="absolute inset-y-0 left-0 rounded-full bg-slate-700/35"
                            />
                            <motion.div
                              initial={{ width: 0 }}
                              animate={{ width: `${clampedPct}%` }}
                              transition={{ duration: 0.65, ease: [0.22, 1, 0.36, 1] }}
                              className={`relative h-full rounded-full ${activeBarClass}`}
                            />
                          </div>

                          {/* Clear Lodging vs Yacht Separation Strip inside Stay Card */}
                          {isStayCard && (plan.yachtReservation || isStayExpanded) && (
                            <div className="pt-1.5 flex flex-wrap items-center justify-between gap-2 text-[10px] font-mono tabular-nums border-t border-slate-800/70">
                              <span className="text-purple-300">
                                {isRu ? "Отель/Вилла:" : "Hotel/Villa:"}{" "}
                                {isYachtOnlyStay
                                  ? isRu
                                    ? "0 ₽ (заменено яхтой)"
                                    : "0 (replaced by yacht)"
                                  : formatMoneyFromRub(stayRemainingAfterYachtRub, currency, lang)}
                              </span>
                              <span className="text-cyan-300">
                                {isRu ? "Яхта:" : "Yacht:"}{" "}
                                {formatMoneyFromRub(yachtCostRub, currency, lang)}
                              </span>
                            </div>
                          )}
                        </div>
                      </div>

                      {/* #3 & #14 & #6 SLIDE-DOWN MULTI-LEG TRANSPORT + FLIGHT DELAY INSURANCE */}
                      {isTransportCard && isTransportExpanded && (
                        <div className="bg-[#0B0F19] border border-cyan-500/35 rounded-xl p-3.5 space-y-3">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-xs font-bold text-cyan-300">
                              {isRu
                                ? "Доступные маршруты и стыковки (переключите режим):"
                                : "Available Transport Modes & Multi-Leg Routes:"}
                            </span>

                            <div className="flex items-center gap-1">
                              {(
                                [
                                  { id: "all", labelRu: "Все", labelEn: "All" },
                                  { id: "flight", labelRu: "Перелёт", labelEn: "Flight" },
                                  { id: "train", labelRu: "Поезд", labelEn: "Train" },
                                  { id: "car", labelRu: "Авто", labelEn: "Car" },
                                ] as const
                              ).map((m) => (
                                <button
                                  key={m.id}
                                  type="button"
                                  onClick={() => setTransportModeFilter(m.id)}
                                  className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border cursor-pointer ${
                                    transportModeFilter === m.id
                                      ? "bg-cyan-500/20 border-cyan-500/50 text-cyan-300"
                                      : "bg-[#141A28] border-slate-800 text-slate-400 hover:text-white"
                                  }`}
                                >
                                  {isRu ? m.labelRu : m.labelEn}
                                </button>
                              ))}
                            </div>
                          </div>

                          <div className="space-y-2.5">
                            {filteredTransportOptions.map((opt) => {
                              const isSelected =
                                plan.selectedTransportId === opt.id ||
                                (!plan.selectedTransportId && opt.id === "tr-flight-direct");

                              return (
                                <div
                                  key={opt.id}
                                  onClick={() => onSelectTransportOption(opt)}
                                  className={`rounded-xl p-3 border transition cursor-pointer space-y-2 ${
                                    isSelected
                                      ? "bg-cyan-500/10 border-cyan-500/60"
                                      : "bg-[#141A28] border-slate-800 hover:border-slate-700"
                                  }`}
                                >
                                  <div className="flex items-start justify-between gap-2">
                                    <div className="min-w-0">
                                      <div className="text-xs font-bold text-white flex items-center gap-1.5">
                                        {opt.mode === "train" ? (
                                          <Train className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                                        ) : opt.mode === "car" ? (
                                          <Car className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                                        ) : (
                                          <Plane className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                                        )}
                                        <span>{isRu ? opt.titleRu : opt.titleEn}</span>
                                      </div>
                                      <div className="text-[11px] text-slate-400 mt-0.5">
                                        {isRu ? opt.summaryRu : opt.summaryEn} ·{" "}
                                        {isRu ? opt.totalDurationRu : opt.totalDurationEn}
                                      </div>
                                    </div>
                                    <div className="text-right shrink-0">
                                      <div className="text-xs font-extrabold text-cyan-300 font-mono tabular-nums">
                                        {formatMoneyFromRub(opt.priceRub, currency, lang)}
                                      </div>
                                      {isSelected && (
                                        <span className="text-[10px] text-emerald-400 font-semibold">
                                          {isRu ? "Выбран" : "Selected"}
                                        </span>
                                      )}
                                    </div>
                                  </div>

                                  {/* #14 Multi-leg itinerary connections */}
                                  <div className="pl-2 border-l-2 border-slate-700 space-y-1.5">
                                    {opt.legs.map((leg, lIdx) => (
                                      <div
                                        key={lIdx}
                                        className="text-[11px] flex flex-wrap items-center justify-between gap-1 text-slate-300"
                                      >
                                        <span>
                                          <strong className="text-white font-mono">
                                            {leg.fromCode} → {leg.toCode}
                                          </strong>{" "}
                                          ({leg.fromLabel} → {leg.toLabel}) · {leg.carrier}
                                        </span>
                                        <span className="text-slate-400 font-mono">
                                          {leg.durationLabel}
                                          {leg.layoverNote ? ` · ${leg.layoverNote}` : ""}
                                        </span>
                                      </div>
                                    ))}
                                  </div>
                                </div>
                              );
                            })}
                          </div>

                          {/* #6 Automatic Flight Cancellation / Delay Insurance Offer */}
                          <div className="bg-[#141A28] border border-amber-500/30 rounded-xl p-3 flex flex-wrap items-center justify-between gap-3">
                            <div className="flex items-start gap-2.5 min-w-0 flex-1">
                              <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                              <div className="min-w-0">
                                <div className="text-xs font-bold text-white">
                                  {isRu
                                    ? "Страховка от невылета и задержки рейса (>2 ч)"
                                    : "Flight Cancellation & Delay Protection"}
                                </div>
                                <div className="text-[11px] text-slate-400">
                                  {isRu
                                    ? "Авто-возврат 100% билета или компенсация отеля при задержке. Учитывается в бюджете."
                                    : "Covers 100% ticket refund or delay compensation in trip budget."}
                                </div>
                              </div>
                            </div>

                            <button
                              type="button"
                              onClick={onToggleFlightDelayInsurance}
                              className={`px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap shrink-0 transition cursor-pointer ${
                                plan.flightDelayInsuranceEnabled
                                  ? "bg-emerald-500/20 border border-emerald-500/50 text-emerald-300"
                                  : "bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/50 text-amber-200"
                              }`}
                            >
                              {plan.flightDelayInsuranceEnabled
                                ? `${isRu ? "Подключено" : "Added"} · ${formatMoneyFromRub(
                                    flightDelayCostRub,
                                    currency,
                                    lang
                                  )}`
                                : `+ ${formatMoneyFromRub(
                                    Math.max(1500, Math.round(plan.envelopes.transport * 0.045)),
                                    currency,
                                    lang
                                  )}`}
                            </button>
                          </div>
                        </div>
                      )}

                      {/* SLIDE-DOWN STAY SELECTION FLOW: STANDARD LODGING VS YACHT RESERVATION */}
                      {isStayCard && isStayExpanded && (
                        <div className="bg-[#0B0F19] border border-purple-500/35 rounded-xl p-3.5 space-y-3.5">
                          {/* Live Stay Envelope Breakdown Header */}
                          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                            <div className="bg-[#141A28] border border-slate-800 rounded-lg p-2">
                              <div className="text-[10px] text-slate-400">
                                {isRu ? "Конверт жилья" : "Stay Envelope"}
                              </div>
                              <div className="text-xs font-extrabold font-mono text-white tabular-nums mt-0.5">
                                {formatMoneyFromRub(stayEnvelopeRub, currency, lang)}
                              </div>
                            </div>
                            <div className="bg-[#141A28] border border-purple-500/30 rounded-lg p-2">
                              <div className="text-[10px] text-purple-300">
                                {isRu ? "Отель / Вилла" : "Hotel / Villa"}
                              </div>
                              <div className="text-xs font-extrabold font-mono text-purple-200 tabular-nums mt-0.5">
                                {isYachtOnlyStay
                                  ? isRu
                                    ? "0 ₽ (яхта)"
                                    : "0 (yacht)"
                                  : formatMoneyFromRub(stayRemainingAfterYachtRub, currency, lang)}
                              </div>
                            </div>
                            <div className="bg-[#141A28] border border-cyan-500/30 rounded-lg p-2">
                              <div className="text-[10px] text-cyan-300">
                                {isRu ? "Бронь яхты" : "Yacht Charter"}
                              </div>
                              <div className="text-xs font-extrabold font-mono text-cyan-300 tabular-nums mt-0.5">
                                {formatMoneyFromRub(yachtCostRub, currency, lang)}
                              </div>
                            </div>
                            <div
                              className={`bg-[#141A28] border rounded-lg p-2 ${
                                stayOverrunRub > 0
                                  ? "border-rose-500/40"
                                  : "border-emerald-500/30"
                              }`}
                            >
                              <div className="text-[10px] text-slate-400">
                                {stayOverrunRub > 0
                                  ? isRu
                                    ? "Превышение"
                                    : "Over Envelope"
                                  : isRu
                                  ? "Остаток жилья"
                                  : "Stay Balance"}
                              </div>
                              <div
                                className={`text-xs font-extrabold font-mono tabular-nums mt-0.5 ${
                                  stayOverrunRub > 0 ? "text-rose-400" : "text-emerald-400"
                                }`}
                              >
                                {stayOverrunRub > 0
                                  ? `-${formatMoneyFromRub(stayOverrunRub, currency, lang)}`
                                  : formatMoneyFromRub(stayRemainingAfterYachtRub, currency, lang)}
                              </div>
                            </div>
                          </div>

                          {stayOverrunRub > 0 && plan.envelopes.reserve >= 5000 && (
                            <div className="bg-amber-500/10 border border-amber-500/40 rounded-lg px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-amber-200">
                              <span>
                                {isRu
                                  ? `Стоимость яхты превышает текущий конверт жилья на ${formatMoneyFromRub(
                                      stayOverrunRub,
                                      currency,
                                      lang
                                    )}.`
                                  : `Yacht booking exceeds Stay envelope by ${formatMoneyFromRub(
                                      stayOverrunRub,
                                      currency,
                                      lang
                                    )}.`}
                              </span>
                              <button
                                type="button"
                                onClick={() => {
                                  const transfer = Math.min(
                                    plan.envelopes.reserve,
                                    Math.ceil(stayOverrunRub / 5000) * 5000
                                  );
                                  if (transfer > 0) onAdjustEnvelope("stay", transfer);
                                }}
                                className="px-2.5 py-1 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/50 text-amber-100 font-semibold cursor-pointer"
                              >
                                {isRu ? "Покрыть из резерва" : "Fund from Reserve"}
                              </button>
                            </div>
                          )}

                          {/* Separated Tabs: Standard Hotel/Villa Lodging vs Yacht Reservation */}
                          <div className="grid grid-cols-2 gap-1.5 p-1 bg-[#141A28] border border-slate-800 rounded-xl">
                            <button
                              type="button"
                              onClick={() => setStayFlowTab("lodging")}
                              className={`py-2 px-2.5 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition cursor-pointer ${
                                stayFlowTab === "lodging"
                                  ? "bg-purple-500/20 border border-purple-500/50 text-purple-200"
                                  : "text-slate-400 hover:text-white"
                              }`}
                            >
                              <Hotel className="w-3.5 h-3.5" />
                              <span>
                                {isRu ? "Отели и виллы" : "Hotels & Villas"}
                              </span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setStayFlowTab("yacht")}
                              className={`py-2 px-2.5 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition cursor-pointer ${
                                stayFlowTab === "yacht"
                                  ? "bg-cyan-500/20 border border-cyan-500/50 text-cyan-200"
                                  : "text-slate-400 hover:text-white"
                              }`}
                            >
                              <Anchor className="w-3.5 h-3.5" />
                              <span>
                                {isRu ? "Бронирование яхты" : "Yacht Reservation"}
                              </span>
                              {yachtCostRub > 0 && (
                                <span className="w-2 h-2 rounded-full bg-emerald-400 shrink-0" />
                              )}
                            </button>
                          </div>

                          {stayFlowTab === "lodging" ? (
                            /* SECTION A: STANDARD HOTEL / APARTMENT / VILLA LODGING */
                            <div className="space-y-3">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="text-xs font-bold text-purple-300">
                                  {isRu
                                    ? "Стандартное размещение (отели, апартаменты, виллы):"
                                    : "Standard Lodging Category (Hotels, Resorts & Villas):"}
                                </span>

                                <div className="flex items-center gap-1">
                                  {[1, 2, 3, 4, 5].map((star) => (
                                    <button
                                      key={star}
                                      type="button"
                                      onClick={() => {
                                        setStayStars(star);
                                        onSelectStayOption(resolvedLodgingType, star);
                                      }}
                                      aria-label={`Set ${star} stars`}
                                      className="p-0.5 cursor-pointer"
                                    >
                                      <Star
                                        className={`w-3.5 h-3.5 ${
                                          star <= (plan.stayStars || stayStars)
                                            ? "fill-amber-400 text-amber-400"
                                            : "text-slate-600"
                                        }`}
                                      />
                                    </button>
                                  ))}
                                </div>
                              </div>

                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                {STANDARD_LODGING_OPTIONS.map((opt) => {
                                  const isCurrent =
                                    resolvedLodgingType === opt.id && !isYachtOnlyStay;
                                  const optEst = estimateStandardLodgingRub({
                                    lodgingType: opt.id,
                                    stayStars: opt.defaultStars,
                                    nights: plan.nights,
                                    adults,
                                    childAges,
                                  });
                                  return (
                                    <button
                                      key={opt.id}
                                      type="button"
                                      onClick={() => {
                                        setStayType(opt.id);
                                        setStayStars(opt.defaultStars);
                                        setYachtBookingMode("alongside_hotel");
                                        onSelectStayOption(opt.id, opt.defaultStars);
                                      }}
                                      className={`p-2.5 rounded-xl border text-left transition cursor-pointer space-y-1 ${
                                        isCurrent
                                          ? "bg-purple-500/15 border-purple-500/60 text-purple-100"
                                          : "bg-[#141A28] border-slate-800 hover:border-purple-500/40 text-slate-300"
                                      }`}
                                    >
                                      <div className="flex items-center justify-between gap-2">
                                        <span className="text-xs font-bold">
                                          {isRu ? opt.labelRu : opt.labelEn} · {opt.defaultStars}★
                                        </span>
                                        <span className="text-[11px] font-mono font-bold text-purple-300">
                                          ~{formatMoneyFromRub(optEst.totalRub, currency, lang)}
                                        </span>
                                      </div>
                                      <div className="text-[10px] text-slate-400">
                                        {isRu ? opt.descRu : opt.descEn} (
                                        {formatMoneyFromRub(optEst.perNightRub, currency, lang)}/
                                        {isRu ? "ночь" : "night"})
                                      </div>
                                    </button>
                                  );
                                })}
                              </div>

                              {isYachtOnlyStay && plan.yachtReservation && (
                                <div className="bg-cyan-500/10 border border-cyan-500/35 rounded-xl p-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-cyan-200">
                                  <span>
                                    {isRu
                                      ? "Сейчас яхта заменяет отель. Нажмите на категорию жилья выше или кнопку справа, чтобы совместить отель и яхту."
                                      : "Yacht currently replaces hotel lodging. Choose a category above or restore hotel alongside yacht."}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => handleSwitchYachtMode("alongside_hotel")}
                                    className="px-2.5 py-1 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/50 text-cyan-100 font-semibold cursor-pointer"
                                  >
                                    {isRu ? "Совместить с отелем" : "Keep Hotel + Yacht"}
                                  </button>
                                </div>
                              )}
                            </div>
                          ) : (
                            /* SECTION B: YACHT RESERVATION (CLEARLY SEPARATED MARINE BOOKING) */
                            <div className="space-y-2.5">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="text-xs font-bold text-white flex items-center gap-1.5">
                                  <Ship className="w-3.5 h-3.5 text-cyan-400" />
                                  <span>
                                    {isRu
                                      ? "Выбор яхты в конверте жилья:"
                                      : "Yacht Charter within Stay Budget:"}
                                  </span>
                                </div>

                                <div className="flex flex-wrap items-center gap-1.5">
                                  <div className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#141A28] border border-slate-800 text-[11px] text-slate-300">
                                    <Calendar className="w-3 h-3 text-cyan-400" />
                                    <input
                                      type="date"
                                      value={yachtCharterDate}
                                      onChange={(e) => setYachtCharterDate(e.target.value)}
                                      aria-label="Yacht booking date"
                                      className="bg-transparent text-[11px] text-white focus:outline-none font-mono"
                                    />
                                  </div>
                                  {["ALL", "Стамбул", "Дубай", "Пхукет", "Бали"].map((region) => (
                                    <button
                                      key={region}
                                      type="button"
                                      onClick={() => setYachtRegionFilter(region)}
                                      className={`px-2 py-1 rounded-lg text-[10px] font-semibold border cursor-pointer ${
                                        yachtRegionFilter === region
                                          ? "bg-cyan-500/20 border-cyan-500/50 text-cyan-300"
                                          : "bg-[#141A28] border-slate-800 text-slate-400 hover:text-white"
                                      }`}
                                    >
                                      {region === "ALL" ? (isRu ? "Все" : "All") : region}
                                    </button>
                                  ))}
                                </div>
                              </div>

                              {/* Mode toggle: Alongside Hotel/Villa vs Replace Hotel */}
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => handleSwitchYachtMode("alongside_hotel")}
                                  className={`p-2 rounded-lg text-left border transition cursor-pointer ${
                                    yachtBookingMode === "alongside_hotel"
                                      ? "bg-cyan-500/15 border-cyan-500/60 text-cyan-200"
                                      : "bg-[#141A28] border-slate-800 text-slate-400 hover:text-white"
                                  }`}
                                >
                                  <div className="text-[11px] font-bold">
                                    {isRu
                                      ? "Чартер + Отель / Вилла"
                                      : "Charter Alongside Hotel/Villa"}
                                  </div>
                                  <div className="text-[10px] opacity-80">
                                    {isRu
                                      ? "Остаток конверта жилья сохраняется за отелем"
                                      : "Remaining stay envelope stays available for hotel"}
                                  </div>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleSwitchYachtMode("replace_hotel")}
                                  className={`p-2 rounded-lg text-left border transition cursor-pointer ${
                                    yachtBookingMode === "replace_hotel"
                                      ? "bg-cyan-500/15 border-cyan-500/60 text-cyan-200"
                                      : "bg-[#141A28] border-slate-800 text-slate-400 hover:text-white"
                                  }`}
                                >
                                  <div className="text-[11px] font-bold">
                                    {isRu
                                      ? "Вместо отеля (ночёвка на борту)"
                                      : "Stay Aboard (Replaces Hotel)"}
                                  </div>
                                  <div className="text-[10px] opacity-80">
                                    {isRu
                                      ? "Стандартное жильё обнуляется, бюджет уходит на яхту"
                                      : "Standard lodging set to 0, envelope dedicated to yacht"}
                                  </div>
                                </button>
                              </div>

                              {plan.yachtReservation && (
                                <div className="bg-emerald-500/10 border border-emerald-500/40 rounded-xl p-2.5 flex flex-wrap items-center justify-between gap-2">
                                  <div className="text-[11px] text-emerald-200 min-w-0">
                                    <strong className="text-white">
                                      {plan.yachtReservation.yachtName}
                                    </strong>{" "}
                                    · {plan.yachtReservation.marina} · {plan.yachtReservation.date} ·{" "}
                                    {plan.yachtReservation.hours} {isRu ? "ч" : "h"} (
                                    <span className="font-mono font-bold">
                                      {formatMoneyFromRub(
                                        plan.yachtReservation.totalCostRub,
                                        currency,
                                        lang
                                      )}
                                    </span>
                                    )
                                  </div>
                                  <button
                                    type="button"
                                    onClick={onCancelYacht}
                                    className="px-2.5 py-1 rounded-lg bg-[#0F141F] border border-slate-700 hover:border-rose-500/50 text-[11px] text-slate-300 hover:text-rose-300 inline-flex items-center gap-1 cursor-pointer"
                                  >
                                    <X className="w-3 h-3" />
                                    <span>{isRu ? "Отменить бронь" : "Cancel"}</span>
                                  </button>
                                </div>
                              )}

                              {yachtBookingToast && (
                                <div className="text-[11px] text-emerald-300 bg-emerald-500/15 border border-emerald-500/40 rounded-lg px-2.5 py-1.5 flex items-center gap-1.5">
                                  <Check className="w-3.5 h-3.5 shrink-0" />
                                  <span>{yachtBookingToast}</span>
                                </div>
                              )}

                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                                {filteredYachts.map((yacht) => {
                                  const hours = selectedYachtHours[yacht.id] || yacht.minHours;
                                  const totalRub = calculateYachtCharterCostRub(yacht, hours);
                                  const isBooked = plan.yachtReservation?.offerId === yacht.id;
                                  const fitsStayEnvelope =
                                    totalRub + stayScansSpentRub <= stayEnvelopeRub;
                                  const afterYachtLeft = Math.max(
                                    0,
                                    stayEnvelopeRub - stayScansSpentRub - totalRub
                                  );

                                  return (
                                    <div
                                      key={yacht.id}
                                      className={`bg-[#141A28] border rounded-xl overflow-hidden flex flex-col justify-between transition ${
                                        isBooked ? "border-emerald-500/60" : "border-slate-800"
                                      }`}
                                    >
                                      <div className="h-28 relative bg-slate-900">
                                        <img
                                          src={yacht.imageUrl}
                                          alt={yacht.name}
                                          className="w-full h-full object-cover"
                                        />
                                        <div className="absolute inset-0 bg-gradient-to-t from-[#141A28] via-transparent to-transparent" />
                                        <div className="absolute bottom-1.5 left-2 right-2 flex items-center justify-between text-[10px]">
                                          <span className="font-semibold text-cyan-300 bg-[#0A0D14]/80 px-2 py-0.5 rounded-md truncate">
                                            {isRu ? yacht.marinaRu : yacht.marinaEn}
                                          </span>
                                          <span className="font-mono font-bold text-white bg-[#0A0D14]/80 px-2 py-0.5 rounded-md shrink-0">
                                            {yacht.capacityGuests} · {yacht.lengthMeters}m
                                          </span>
                                        </div>
                                      </div>

                                      <div className="p-2.5 space-y-2 flex-1 flex flex-col justify-between">
                                        <div>
                                          <div className="text-xs font-bold text-white truncate">
                                            {yacht.name}
                                          </div>
                                          <div className="text-[10px] text-slate-400 line-clamp-2 mt-0.5">
                                            {isRu ? yacht.includesRu : yacht.includesEn}
                                          </div>
                                        </div>

                                        <div className="space-y-2 pt-1.5 border-t border-slate-800/80">
                                          <div className="flex items-center justify-between gap-1.5">
                                            <div className="flex flex-wrap items-center gap-1">
                                              {[yacht.minHours, 6, 8, 24]
                                                .filter((v, i, a) => a.indexOf(v) === i)
                                                .map((h) => (
                                                  <button
                                                    key={h}
                                                    type="button"
                                                    onClick={() =>
                                                      setSelectedYachtHours((prev) => ({
                                                        ...prev,
                                                        [yacht.id]: h,
                                                      }))
                                                    }
                                                    className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-semibold border cursor-pointer ${
                                                      hours === h
                                                        ? "bg-cyan-500/20 border-cyan-500/60 text-cyan-300"
                                                        : "bg-[#0F141F] border-slate-800 text-slate-400"
                                                    }`}
                                                  >
                                                    {h === 24
                                                      ? isRu
                                                        ? "24ч"
                                                        : "24h"
                                                      : `${h}${isRu ? "ч" : "h"}`}
                                                  </button>
                                                ))}
                                            </div>
                                            <div className="text-right">
                                              <div className="text-xs font-extrabold text-cyan-300 font-mono tabular-nums">
                                                {formatMoneyFromRub(totalRub, currency, lang)}
                                              </div>
                                            </div>
                                          </div>

                                          <div
                                            className={`text-[10px] font-mono ${
                                              fitsStayEnvelope
                                                ? "text-emerald-400"
                                                : "text-amber-300"
                                            }`}
                                          >
                                            {fitsStayEnvelope
                                              ? isRu
                                                ? `В конверте · на отель: ${formatMoneyFromRub(
                                                    afterYachtLeft,
                                                    currency,
                                                    lang
                                                  )}`
                                                : `Fits budget · hotel left: ${formatMoneyFromRub(
                                                    afterYachtLeft,
                                                    currency,
                                                    lang
                                                  )}`
                                              : isRu
                                              ? `Выше конверта жилья на ${formatMoneyFromRub(
                                                  totalRub + stayScansSpentRub - stayEnvelopeRub,
                                                  currency,
                                                  lang
                                                )}`
                                              : `Over stay envelope by ${formatMoneyFromRub(
                                                  totalRub + stayScansSpentRub - stayEnvelopeRub,
                                                  currency,
                                                  lang
                                                )}`}
                                          </div>

                                          <button
                                            type="button"
                                            onClick={() => handleConfirmYachtBooking(yacht)}
                                            className={`w-full py-1.5 px-2.5 rounded-lg text-[11px] font-bold flex items-center justify-center gap-1 transition cursor-pointer ${
                                              isBooked
                                                ? "bg-emerald-500/20 border border-emerald-500/40 text-emerald-300"
                                                : "bg-gradient-to-r from-cyan-500 to-violet-600 hover:from-cyan-400 hover:to-violet-500 text-slate-950"
                                            }`}
                                          >
                                            <Anchor className="w-3 h-3" />
                                            <span>
                                              {isBooked
                                                ? isRu
                                                  ? "Забронировано · Обновить"
                                                  : "Booked · Update"
                                                : isRu
                                                ? "Забронировать яхту"
                                                : "Book Yacht"}
                                            </span>
                                          </button>
                                        </div>
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Inline Quick-Expense Logger right under category bars */}
              <div className="pt-1">
                {!isQuickExpenseOpen ? (
                  <button
                    type="button"
                    onClick={() => setIsQuickExpenseOpen(true)}
                    className="w-full py-2 px-3 rounded-xl bg-[#0F141F] hover:bg-slate-800/80 border border-dashed border-slate-700/80 text-xs font-semibold text-cyan-300 inline-flex items-center justify-center gap-1.5 transition cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>
                      {isRu
                        ? "Добавить расход по категории (обновит шкалу)"
                        : "Add category expense (animates progress bar)"}
                    </span>
                  </button>
                ) : (
                  <form
                    onSubmit={handleQuickExpenseSubmit}
                    className="bg-[#0F141F] border border-cyan-500/40 rounded-xl p-3 space-y-2.5"
                  >
                    <div className="flex items-center justify-between text-xs font-semibold text-white">
                      <span>{isRu ? "Быстрый расход" : "Quick Expense"}</span>
                      <button
                        type="button"
                        onClick={() => setIsQuickExpenseOpen(false)}
                        className="text-[11px] text-slate-400 hover:text-white cursor-pointer"
                      >
                        {isRu ? "Закрыть" : "Close"}
                      </button>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      <select
                        value={quickExpCategory}
                        onChange={(e) =>
                          setQuickExpCategory(e.target.value as EnvelopeCategory)
                        }
                        aria-label="Expense category"
                        className="h-9 px-2.5 rounded-lg bg-[#141A28] border border-slate-800 text-xs text-white focus:outline-none focus:border-cyan-500"
                      >
                        <option value="food">{isRu ? "Питание" : "Food"}</option>
                        <option value="transport">{isRu ? "Транспорт" : "Transport"}</option>
                        <option value="stay">{isRu ? "Жильё" : "Stay"}</option>
                        <option value="transitAndSights">
                          {isRu ? "Впечатления" : "Transit & Sights"}
                        </option>
                        <option value="reserve">{isRu ? "Резерв" : "Reserve"}</option>
                      </select>
                      <input
                        type="text"
                        value={quickExpTitle}
                        onChange={(e) => setQuickExpTitle(e.target.value)}
                        placeholder={isRu ? "Комментарий (необязат.)" : "Note (optional)"}
                        className="h-9 px-2.5 rounded-lg bg-[#141A28] border border-slate-800 text-xs text-white focus:outline-none focus:border-cyan-500"
                      />
                      <div className="flex gap-1.5">
                        <input
                          type="number"
                          min="1"
                          step="any"
                          value={quickExpAmount}
                          onChange={(e) => setQuickExpAmount(e.target.value)}
                          placeholder={currency}
                          className="flex-1 min-w-0 h-9 px-2.5 rounded-lg bg-[#141A28] border border-slate-800 text-xs font-mono text-white focus:outline-none focus:border-cyan-500"
                        />
                        <button
                          type="submit"
                          className="px-3 h-9 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold text-xs whitespace-nowrap cursor-pointer"
                        >
                          {isRu ? "Списать" : "Add"}
                        </button>
                      </div>
                    </div>
                  </form>
                )}
              </div>

              {/* Active Commitments Summary Strip (Insurance + Yacht) */}
              {totalCommittedExtraRub > 0 && (
                <div className="bg-[#0F141F] border border-slate-800 rounded-xl px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                  <span className="text-slate-400">
                    {isRu ? "Подключено к бюджету:" : "Active add-ons in budget:"}
                    {travelInsuranceCostRub > 0 &&
                      ` ${isRu ? "Медполис" : "Medical"} (${formatMoneyFromRub(
                        travelInsuranceCostRub,
                        currency,
                        lang
                      )})`}
                    {flightDelayCostRub > 0 &&
                      ` · ${isRu ? "Невылет" : "Delay"} (${formatMoneyFromRub(
                        flightDelayCostRub,
                        currency,
                        lang
                      )})`}
                    {yachtCostRub > 0 &&
                      ` · ${isRu ? "Яхта" : "Yacht"} (${formatMoneyFromRub(
                        yachtCostRub,
                        currency,
                        lang
                      )})`}
                  </span>
                  <span className="font-mono font-bold text-cyan-300">
                    {formatMoneyFromRub(totalCommittedExtraRub, currency, lang)}
                  </span>
                </div>
              )}
            </>
          ) : (
            /* #4 EMBEDDED EXPENSE ACCOUNTING CALCULATOR */
            <div className="space-y-4">
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                <div className="bg-[#0F141F] border border-slate-800 rounded-xl p-3">
                  <div className="text-[10px] text-slate-400">
                    {isRu ? "Общий лимит" : "Total Cap"}
                  </div>
                  <div className="text-sm font-extrabold text-white font-mono tabular-nums mt-0.5">
                    {formatMoneyFromRub(plan.budgetRub, currency, lang)}
                  </div>
                </div>
                <div className="bg-[#0F141F] border border-slate-800 rounded-xl p-3">
                  <div className="text-[10px] text-slate-400">
                    {isRu ? "Факт (чеки + опции)" : "Actual + Add-ons"}
                  </div>
                  <div className="text-sm font-extrabold text-amber-300 font-mono tabular-nums mt-0.5">
                    {formatMoneyFromRub(totalSpentAndCommittedRub, currency, lang)}
                  </div>
                </div>
                <div className="col-span-2 sm:col-span-1 bg-[#0F141F] border border-slate-800 rounded-xl p-3">
                  <div className="text-[10px] text-slate-400">
                    {isRu ? "Остаток / чел·день" : "Left / pax·day"}
                  </div>
                  <div className="text-sm font-extrabold text-emerald-400 font-mono tabular-nums mt-0.5">
                    {formatMoneyFromRub(Math.max(0, remainingDailyPerPersonRub), currency, lang)}
                  </div>
                </div>
              </div>

              <div className="bg-[#0F141F] border border-slate-800 rounded-xl p-4 space-y-3">
                <div className="text-xs font-bold text-white">
                  {isRu
                    ? "Сплит-калькулятор чека и списание в бюджет"
                    : "Receipt Split & Currency Calculator"}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <input
                    type="text"
                    value={calcTitle}
                    onChange={(e) => setCalcTitle(e.target.value)}
                    placeholder={isRu ? "Заведение / билет / такси" : "Merchant or item"}
                    className="sm:col-span-2 h-10 px-3 rounded-xl bg-[#141A28] border border-slate-800 text-xs text-white focus:outline-none focus:border-cyan-500"
                  />
                  <select
                    value={calcCategory}
                    onChange={(e) => setCalcCategory(e.target.value as EnvelopeCategory)}
                    className="h-10 px-2.5 rounded-xl bg-[#141A28] border border-slate-800 text-xs text-white focus:outline-none focus:border-cyan-500"
                  >
                    <option value="food">{isRu ? "Еда" : "Food"}</option>
                    <option value="transitAndSights">
                      {isRu ? "Транспорт / Музеи" : "Transit / Sights"}
                    </option>
                    <option value="stay">{isRu ? "Жильё" : "Stay"}</option>
                    <option value="transport">{isRu ? "Билеты" : "Tickets"}</option>
                  </select>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={calcAmount}
                    onChange={(e) => setCalcAmount(e.target.value)}
                    className="col-span-2 h-10 px-3 rounded-xl bg-[#141A28] border border-slate-800 text-xs font-mono text-white focus:outline-none focus:border-cyan-500"
                  />
                  <select
                    value={calcCurrency}
                    onChange={(e) => setCalcCurrency(e.target.value as CurrencyCode)}
                    className="h-10 px-2.5 rounded-xl bg-[#141A28] border border-slate-800 text-xs font-mono font-bold text-white focus:outline-none focus:border-cyan-500"
                  >
                    <option value="RUB">RUB ₽</option>
                    <option value="USD">USD $</option>
                    <option value="EUR">EUR €</option>
                    <option value="AED">AED</option>
                    <option value="SAR">SAR</option>
                  </select>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2">
                    <span className="text-slate-400">
                      {isRu ? "Разделить на:" : "Split by:"}
                    </span>
                    <div className="flex items-center gap-1">
                      {[1, 2, 3, 4, 6].map((cnt) => (
                        <button
                          key={cnt}
                          type="button"
                          onClick={() => setCalcSplitCount(cnt)}
                          className={`w-7 h-7 rounded-lg font-mono font-bold border cursor-pointer ${
                            calcSplitCount === cnt
                              ? "bg-cyan-500/20 border-cyan-500/60 text-cyan-300"
                              : "bg-[#141A28] border-slate-800 text-slate-400"
                          }`}
                        >
                          {cnt}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <span className="text-slate-400">{isRu ? "Чаевые:" : "Tip:"}</span>
                    {[0, 5, 10].map((tip) => (
                      <button
                        key={tip}
                        type="button"
                        onClick={() => setCalcTipPct(tip)}
                        className={`px-2 py-1 rounded-lg text-[11px] font-mono border cursor-pointer ${
                          calcTipPct === tip
                            ? "bg-cyan-500/20 border-cyan-500/60 text-cyan-300"
                            : "bg-[#141A28] border-slate-800 text-slate-400"
                        }`}
                      >
                        {tip}%
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={() => setCalcApplyPass3Pct((v) => !v)}
                      className={`px-2 py-1 rounded-lg text-[11px] font-mono border cursor-pointer ${
                        calcApplyPass3Pct
                          ? "bg-emerald-500/20 border-emerald-500/50 text-emerald-300"
                          : "bg-[#141A28] border-slate-800 text-slate-400"
                      }`}
                    >
                      -3% Pass
                    </button>
                  </div>
                </div>

                <div className="pt-2 border-t border-slate-800 flex items-center justify-between gap-3">
                  <div>
                    <div className="text-[11px] text-slate-400">
                      {isRu ? "Итого ваша доля к списанию:" : "Your share:"}
                    </div>
                    <div className="text-lg font-extrabold text-cyan-300 font-mono tabular-nums">
                      {formatMoneyFromRub(calcPerPersonRub, currency, lang)}{" "}
                      <span className="text-xs font-normal text-slate-400">
                        ({formatLocalEquivalent(calcPerPersonRub, plan.toDestination, lang)})
                      </span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={handleLogCalculatedShare}
                    className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-cyan-500 to-violet-600 hover:from-cyan-400 hover:to-violet-500 text-slate-950 font-bold text-xs whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {isRu ? "Списать в бюджет" : "Deduct from Budget"}
                  </button>
                </div>

                {calcToast && (
                  <div className="text-[11px] text-emerald-300 bg-emerald-500/15 border border-emerald-500/40 rounded-lg px-2.5 py-1.5 flex items-center gap-1.5">
                    <Check className="w-3.5 h-3.5 shrink-0" />
                    <span>{calcToast}</span>
                  </div>
                )}
              </div>
            </div>
          )}

          <button
            type="button"
            onClick={onOpenTimeline}
            className="w-full mt-2 bg-gradient-to-r from-cyan-500 to-violet-600 hover:from-cyan-400 hover:to-violet-500 text-slate-950 font-bold py-3.5 px-4 rounded-xl flex items-center justify-center gap-2 transition active:scale-[0.98] shadow-lg shadow-violet-500/20 text-sm cursor-pointer"
          >
            <span>
              {isRu
                ? "Посмотреть посуточный маршрут"
                : isAr
                ? "عرض المسار اليومي"
                : "Explore Day-by-Day Route"}
            </span>
            <ChevronRight className="w-4 h-4 text-slate-950" />
          </button>
        </div>

        {/* CURRENCY CONVERTER WIDGET (Current Currency <-> Trip Target Currency) */}
        <div className="bg-[#141A28] border border-slate-800 rounded-2xl p-4 sm:p-5 space-y-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-lg bg-cyan-500/10 text-cyan-400 flex items-center justify-center shrink-0">
                <ArrowLeftRight className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-xs font-bold text-white">
                  {isRu
                    ? "Конвертер валют"
                    : isAr
                    ? "محول العملات"
                    : "Currency Converter"}
                </h3>
                <p className="text-[11px] text-slate-400">
                  {isRu
                    ? `Пересчёт в валюту направления (${plan.toDestination})`
                    : `Live conversion for ${plan.toDestination}`}
                </p>
              </div>
            </div>

            <div className="text-right">
              <div className="text-[11px] font-mono font-semibold text-cyan-300 bg-[#0F141F] border border-slate-800 px-2.5 py-1 rounded-lg">
                1 {converterFromCode} ={" "}
                {converterRate >= 10 ? converterRate.toFixed(2) : converterRate.toFixed(4)}{" "}
                {converterToCode}
              </div>
              <div className="text-[10px] text-slate-500 mt-0.5">
                {fxMeta.isLive
                  ? isRu
                    ? "Актуальный курс"
                    : "Live FX rate"
                  : isRu
                  ? "Базовый курс"
                  : "Reference rate"}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto_1fr] items-stretch gap-2.5">
            {/* Source Amount Input */}
            <div className="bg-[#0F141F] border border-slate-800 focus-within:border-cyan-500 rounded-xl p-3 space-y-1 transition">
              <div className="flex items-center justify-between text-[10px] text-slate-400">
                <span>
                  {isConverterReversed
                    ? isRu
                      ? "Валюта поездки"
                      : "Trip currency"
                    : isRu
                    ? "Текущая валюта"
                    : "Current currency"}
                </span>
                <span className="font-mono font-bold text-slate-300">
                  {converterFromCode}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={converterAmount}
                  onChange={(e) => setConverterAmount(e.target.value)}
                  aria-label="Amount to convert"
                  placeholder="0"
                  className="w-full min-w-0 bg-transparent text-lg font-extrabold font-mono tabular-nums text-white focus:outline-none"
                />
                <span className="text-xs font-mono font-bold text-cyan-400 shrink-0">
                  {converterFromSymbol}
                </span>
              </div>
            </div>

            {/* Swap Direction Button */}
            <button
              type="button"
              onClick={() => setIsConverterReversed((prev) => !prev)}
              aria-label={isRu ? "Поменять валюты местами" : "Swap currencies"}
              className="h-10 sm:h-auto sm:w-10 self-center rounded-xl bg-[#0F141F] hover:bg-slate-800 border border-slate-800 hover:border-cyan-500/50 text-cyan-400 flex items-center justify-center transition cursor-pointer"
            >
              <ArrowLeftRight className="w-4 h-4" />
            </button>

            {/* Target Trip Currency Result */}
            <div className="bg-[#0F141F] border border-cyan-500/30 rounded-xl p-3 space-y-1">
              <div className="flex items-center justify-between text-[10px] text-slate-400">
                <span>
                  {isConverterReversed
                    ? isRu
                      ? "Текущая валюта"
                      : "Current currency"
                    : isRu
                    ? "Целевая валюта"
                    : "Target currency"}
                </span>
                <span className="font-mono font-bold text-cyan-300">
                  {converterToCode}
                </span>
              </div>
              <div className="flex items-baseline justify-between gap-2">
                <div className="text-lg font-extrabold font-mono tabular-nums text-cyan-300 truncate">
                  {formatConvertedOutput(converterResult, converterToCode)}
                </div>
                <span className="text-xs font-mono font-bold text-cyan-400 shrink-0">
                  {converterToSymbol}
                </span>
              </div>
            </div>
          </div>

          {/* Quick Amount Presets */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {converterPresets.map((presetVal) => (
                <button
                  key={presetVal}
                  type="button"
                  onClick={() => setConverterAmount(String(presetVal))}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-mono font-semibold border transition cursor-pointer ${
                    Number(converterAmount) === presetVal
                      ? "bg-cyan-500/15 border-cyan-500/50 text-cyan-300"
                      : "bg-[#0F141F] border-slate-800 text-slate-400 hover:text-white"
                  }`}
                >
                  {formatNumberSpaced(presetVal, lang)} {converterFromSymbol}
                </button>
              ))}
            </div>
            <span className="text-[10px] text-slate-500 font-mono">
              {isRu ? "Направление:" : "Destination:"} {targetDestCurrency.code} (
              {targetDestCurrency.symbol})
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};
