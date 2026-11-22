import React, { useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  Camera,
  Check,
  Clock,
  CloudRain,
  Compass,
  Loader2,
  MapPin,
  Mic,
  MicOff,
  Plus,
  Route,
  Send,
  Sparkles,
  TrendingDown,
} from "lucide-react";
import {
  AppLang,
  CurrencyCode,
  DayPlan,
  EnvelopeCategory,
  ScannedEntry,
  TripPlan,
} from "../types/travel";
import {
  convertToRub,
  formatLocalEquivalent,
  formatMoneyFromRub,
} from "../utils/currency";
import { parseApiJson } from "../utils/api";

interface TimelineWorkspaceProps {
  plan: TripPlan;
  lang: AppLang;
  currency: CurrencyCode;
  scans: ScannedEntry[];
  isGeneratingRoutes: boolean;
  routesError: string | null;
  onGenerateRoutes: (params: { routeTheme: string; customFocus: string }) => Promise<void>;
  onBackToBudget: () => void;
  onOpenScanner: (mode: "receipt" | "streetfood") => void;
  onReplanDay: (dayNumber: number, nextDay: DayPlan) => void;
  onAddManualExpense: (entry: {
    venue: string;
    note: string;
    amountRub: number;
    category: EnvelopeCategory;
  }) => void;
  onAddVoiceExpense: (entry: {
    venue: string;
    dishOrNote: string;
    localAmountLabel: string;
    amountRub: number;
    category: EnvelopeCategory;
  }) => void;
}

export const TimelineWorkspace: React.FC<TimelineWorkspaceProps> = ({
  plan,
  lang,
  currency,
  scans,
  isGeneratingRoutes,
  routesError,
  onGenerateRoutes,
  onBackToBudget,
  onOpenScanner,
  onReplanDay,
  onAddManualExpense,
  onAddVoiceExpense,
}) => {
  const [selectedDay, setSelectedDay] = useState<number>(
    plan.days.length > 1 ? plan.days[1].dayNumber : plan.days[0]?.dayNumber ?? 1
  );
  const [loggerMode, setLoggerMode] = useState<"voice" | "manual">("voice");

  // AI Route Generator state
  const [routeTheme, setRouteTheme] = useState<string>("classic");
  const [customRouteFocus, setCustomRouteFocus] = useState<string>("");
  const [routesGeneratedToast, setRoutesGeneratedToast] = useState<string | null>(null);

  // AI Concierge dynamic day replanning state
  const [isReplanning, setIsReplanning] = useState(false);
  const [replanError, setReplanError] = useState<string | null>(null);

  // Voice-to-Expense state
  const [voiceTranscript, setVoiceTranscript] = useState("");
  const [isListening, setIsListening] = useState(false);
  const [isParsingVoice, setIsParsingVoice] = useState(false);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [voiceSuccess, setVoiceSuccess] = useState<string | null>(null);
  const recognitionRef = useRef<any>(null);

  // Manual cash form state
  const [expenseTitle, setExpenseTitle] = useState("");
  const [expenseAmount, setExpenseAmount] = useState("");
  const [expenseCategory, setExpenseCategory] = useState<EnvelopeCategory>("food");

  useEffect(() => {
    if (!plan.days.some((d) => d.dayNumber === selectedDay) && plan.days[0]) {
      setSelectedDay(plan.days[0].dayNumber);
    }
  }, [plan.days, selectedDay]);

  const isRu = lang === "RU";
  const activeDay =
    plan.days.find((d) => d.dayNumber === selectedDay) || plan.days[0];

  const dailyFoodLimitRub = Math.round(
    plan.envelopes.food / Math.max(1, plan.nights)
  );
  const todayFoodScansRub = scans
    .filter((s) => s.category === "food")
    .reduce((acc, s) => acc + s.amountRub, 0);

  const dailyDeltaRub = dailyFoodLimitRub - todayFoodScansRub;

  const handleConciergeReplan = async (reason: string) => {
    if (!activeDay) return;
    setIsReplanning(true);
    setReplanError(null);
    try {
      const res = await fetch("/api/trips/replan-day", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({
          destination: plan.toDestination,
          dayNumber: activeDay.dayNumber,
          neighborhood: activeDay.neighborhood,
          remainingFoodRub: Math.max(800, dailyDeltaRub),
          travelers: plan.travelers,
          reason,
          lang,
        }),
      });
      const data = await parseApiJson<DayPlan>(res, "Failed to replan day");
      onReplanDay(activeDay.dayNumber, data);
    } catch (err: any) {
      setReplanError(
        err?.message ||
          (isRu ? "Не удалось перестроить день." : "Could not replan day.")
      );
    } finally {
      setIsReplanning(false);
    }
  };

  const showExpenseSuccess = (label: string, amountRub: number, miles = 0) => {
    setVoiceSuccess(
      isRu
        ? `Списано в бюджет: ${label} · ${formatMoneyFromRub(amountRub, currency, lang)}${
            miles > 0 ? ` (+${miles} миль)` : ""
          }`
        : `Logged to budget: ${label} · ${formatMoneyFromRub(amountRub, currency, lang)}${
            miles > 0 ? ` (+${miles} Miles)` : ""
          }`
    );
    setTimeout(() => setVoiceSuccess(null), 5000);
  };

  const parseAndSaveVoice = async (textToParse: string) => {
    const cleaned = textToParse.trim();
    if (cleaned.length < 2) {
      setVoiceError(
        isRu
          ? "Введите или выберите пример ниже (например: «Взял шаурму за 150 лир»)."
          : "Speak or type an expense, e.g. 'Shawarma 150 TRY'."
      );
      return;
    }

    setIsParsingVoice(true);
    setVoiceError(null);
    setVoiceSuccess(null);
    try {
      const res = await fetch("/api/expenses/voice", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({
          transcript: cleaned,
          destinationHint: plan.toDestination,
          lang,
        }),
      });
      const data = await parseApiJson<{
        venue: string;
        dishOrNote: string;
        localAmountLabel: string;
        amountRub: number;
        category: EnvelopeCategory;
      }>(res, "Voice parsing failed");

      onAddVoiceExpense({
        venue: data.venue,
        dishOrNote: data.dishOrNote,
        localAmountLabel: data.localAmountLabel,
        amountRub: data.amountRub,
        category: data.category,
      });
      setVoiceTranscript("");
      showExpenseSuccess(data.venue, data.amountRub, 25);
    } catch (err: any) {
      // Deterministic client fallback if server/offline fails and a number is present
      const m = cleaned.match(/(\d+(?:[.,]\d+)?)/);
      if (m) {
        const val = Number(m[1].replace(",", "."));
        const amountRub = Math.max(50, Math.round(convertToRub(val, currency)));
        const title = cleaned.replace(m[0], "").trim() || cleaned;
        onAddVoiceExpense({
          venue: title.slice(0, 40),
          dishOrNote: cleaned,
          localAmountLabel: `${val} ${currency}`,
          amountRub,
          category: "food",
        });
        setVoiceTranscript("");
        showExpenseSuccess(title.slice(0, 40), amountRub, 25);
      } else {
        setVoiceError(
          err?.message ||
            (isRu
              ? "Не удалось распознать расход. Укажите сумму (например: 150 лир)."
              : "Could not parse expense. Please include an amount.")
        );
      }
    } finally {
      setIsParsingVoice(false);
    }
  };

  const handleToggleMic = () => {
    setVoiceError(null);

    if (isListening && recognitionRef.current) {
      recognitionRef.current.stop();
      setIsListening(false);
      return;
    }

    const SpeechRec =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;

    if (!SpeechRec) {
      setVoiceError(
        isRu
          ? "Голосовой микрофон недоступен в этом браузере — просто впишите фразу ниже и нажмите «Разобрать»."
          : "Browser voice capture is unavailable here — type your phrase below and submit."
      );
      return;
    }

    try {
      const recognition = new SpeechRec();
      recognition.lang = isRu ? "ru-RU" : lang === "AR" ? "ar-AE" : "en-US";
      recognition.interimResults = true;
      recognition.maxAlternatives = 1;

      recognition.onresult = (event: any) => {
        let combined = "";
        for (let i = 0; i < event.results.length; i++) {
          combined += event.results[i][0].transcript;
        }
        setVoiceTranscript(combined);
      };

      recognition.onerror = () => {
        setIsListening(false);
        setVoiceError(
          isRu
            ? "Доступ к микрофону ограничен — можно ввести фразу текстом."
            : "Microphone blocked — type your phrase directly below."
        );
      };

      recognition.onend = () => {
        setIsListening(false);
      };

      recognitionRef.current = recognition;
      setIsListening(true);
      recognition.start();
    } catch {
      setIsListening(false);
      setVoiceError(
        isRu
          ? "Не удалось запустить диктовку. Используйте текстовую строку."
          : "Could not start voice dictation. Use text input below."
      );
    }
  };

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const numeric = Number(expenseAmount.replace(",", "."));
    if (!expenseTitle.trim() || !numeric || numeric <= 0) {
      setVoiceError(
        isRu
          ? "Заполните название и сумму больше 0."
          : "Enter title and amount greater than 0."
      );
      return;
    }

    const amountRub = Math.round(convertToRub(numeric, currency));
    onAddManualExpense({
      venue: expenseTitle.trim(),
      note: isRu ? "Ручная запись" : "Manual entry",
      amountRub,
      category: expenseCategory,
    });
    showExpenseSuccess(expenseTitle.trim(), amountRub, 0);
    setExpenseTitle("");
    setExpenseAmount("");
  };

  const getDotColor = (cat: string) => {
    switch (cat) {
      case "food":
        return "bg-amber-400";
      case "transit":
        return "bg-violet-400";
      default:
        return "bg-cyan-400";
    }
  };

  const getTimeLabelColor = (cat: string) => {
    switch (cat) {
      case "food":
        return "text-amber-400";
      case "transit":
        return "text-violet-400";
      default:
        return "text-cyan-400";
    }
  };

  const voiceExamples = isRu
    ? [
        "Взял шаурму и айран за 150 лир",
        "Паром в Кадыкёй и кофе за 180 лир",
      ]
    : ["Shawarma and ayran for 150 TRY", "Bosphorus ferry and coffee 180 TRY"];

  const conciergeReasons = isRu
    ? [
        { label: "Пошёл дождь (под крышу)", query: "Пошёл сильный дождь, нужны крытые рынки, музеи и тёплые кафе" },
        { label: "Устали · ближе к центру", query: "Устали от ходьбы, сократить перемещения и оставить локальные места рядом" },
        { label: "Хотим вечерний рынок", query: "Добавить вечерний гастрорынок и аутентичный ужин в рамках остатка бюджета" },
      ]
    : [
        { label: "Rainy weather (indoor)", query: "Heavy rain started, switch to covered bazaars, museums and cozy indoor food" },
        { label: "Low energy (shorter walks)", query: "Prefer shorter walking distances near the center while protecting budget" },
        { label: "Night food market", query: "Focus evening on local night market stalls within remaining food budget" },
      ];

  const routeThemes = [
    { id: "classic", labelRu: "Классика и виды", labelEn: "Classic & Views" },
    { id: "gastro", labelRu: "Гастро и рынки", labelEn: "Gastro & Markets" },
    { id: "family", labelRu: "Семейный", labelEn: "Family" },
    { id: "hidden", labelRu: "Секретные места", labelEn: "Hidden Gems" },
    { id: "night", labelRu: "Вечерний", labelEn: "Evening & Waterfront" },
  ];

  const handleGenerateRouteSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setRoutesGeneratedToast(null);
    await onGenerateRoutes({
      routeTheme,
      customFocus: customRouteFocus.trim(),
    });
    if (plan.days[0]) {
      setSelectedDay(plan.days[0].dayNumber);
    }
    setRoutesGeneratedToast(
      isRu
        ? `Маршруты для «${plan.toDestination}» обновлены с учётом бюджета!`
        : `Routes for ${plan.toDestination} updated within budget!`
    );
    setTimeout(() => setRoutesGeneratedToast(null), 4500);
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
      {/* LEFT: AI Route Generator + Vertical Rail Timeline */}
      <div className="lg:col-span-8 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={onBackToBudget}
            className="text-xs text-slate-400 hover:text-white flex items-center gap-1.5 transition py-1 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>{isRu ? "Назад к бюджету" : "Back to Budget"}</span>
          </button>

          <div className="flex items-center gap-1.5 overflow-x-auto">
            {plan.days.map((day) => (
              <button
                key={day.dayNumber}
                type="button"
                onClick={() => setSelectedDay(day.dayNumber)}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  activeDay?.dayNumber === day.dayNumber
                    ? "bg-gradient-to-r from-cyan-500 to-violet-600 text-slate-950"
                    : "bg-[#141A28] border border-slate-800 text-slate-400 hover:text-white"
                }`}
              >
                {isRu ? `День ${day.dayNumber}` : `Day ${day.dayNumber}`}
              </button>
            ))}
          </div>
        </div>

        {/* AI Multi-Day & Thematic Route Generator */}
        <form
          onSubmit={handleGenerateRouteSubmit}
          className="bg-[#141A28] border border-slate-800 rounded-2xl p-4 space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs font-bold text-white flex items-center gap-1.5">
              <Route className="w-4 h-4 text-cyan-400" />
              <span>
                {isRu
                  ? `Генератор маршрутов AI · ${plan.toDestination}`
                  : `AI Route Generator · ${plan.toDestination}`}
              </span>
            </div>
            <span className="text-[11px] text-slate-400 font-mono">
              {plan.nights} {isRu ? "н." : "n."} ·{" "}
              {formatMoneyFromRub(
                plan.envelopes.food + plan.envelopes.transitAndSights,
                currency,
                lang
              )}
            </span>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {routeThemes.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setRouteTheme(t.id)}
                className={`px-2.5 py-1.5 rounded-xl text-[11px] font-semibold border transition cursor-pointer ${
                  routeTheme === t.id
                    ? "bg-cyan-500/15 border-cyan-500/60 text-cyan-300"
                    : "bg-[#0F141F] border-slate-800 text-slate-400 hover:text-white"
                }`}
              >
                {isRu ? t.labelRu : t.labelEn}
              </button>
            ))}
          </div>

          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              value={customRouteFocus}
              onChange={(e) => setCustomRouteFocus(e.target.value)}
              placeholder={
                isRu
                  ? "Пожелания к маршруту: паромы, музеи, кофейни..."
                  : "Optional focus: ferries, museums, sunset spots..."
              }
              className="flex-1 h-10 px-3 rounded-xl bg-[#0F141F] border border-slate-800 text-xs text-white placeholder:text-slate-600 focus:outline-none focus:border-cyan-500"
            />
            <button
              type="submit"
              disabled={isGeneratingRoutes}
              className="h-10 px-4 rounded-xl bg-gradient-to-r from-cyan-500 to-violet-600 hover:from-cyan-400 hover:to-violet-500 disabled:opacity-60 text-slate-950 font-bold text-xs inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 transition cursor-pointer"
            >
              {isGeneratingRoutes ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>{isRu ? "Генерируем..." : "Generating..."}</span>
                </>
              ) : (
                <>
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>{isRu ? "Сгенерировать маршруты" : "Generate Routes"}</span>
                </>
              )}
            </button>
          </div>

          {routesError && (
            <div className="text-[11px] text-rose-400 bg-rose-500/10 border border-rose-500/30 rounded-lg px-2.5 py-1.5">
              {routesError}
            </div>
          )}

          {routesGeneratedToast && !routesError && (
            <div className="text-[11px] text-emerald-300 bg-emerald-500/15 border border-emerald-500/40 rounded-lg px-2.5 py-1.5 flex items-center gap-1.5">
              <Check className="w-3.5 h-3.5 shrink-0" />
              <span>{routesGeneratedToast}</span>
            </div>
          )}
        </form>

        {/* Day Summary + AI Concierge Live Re-Plan */}
        {activeDay && (
          <>
            <div className="bg-[#141A28] border border-slate-800 rounded-2xl p-4 space-y-3">
              <div>
                <div className="text-xs text-cyan-400 font-semibold mb-1.5">
                  {isRu ? `День ${activeDay.dayNumber}` : `Day ${activeDay.dayNumber}`}:{" "}
                  {activeDay.title}
                </div>
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-400">
                    {isRu ? "Дневной лимит на еду:" : "Daily food target:"}
                  </span>
                  <span className="font-bold text-white font-mono tabular-nums">
                    {formatMoneyFromRub(dailyFoodLimitRub, currency, lang)}{" "}
                    <span className="text-slate-500 font-normal">
                      ({formatLocalEquivalent(dailyFoodLimitRub, plan.toDestination, lang)})
                    </span>
                  </span>
                </div>
                <div className="flex items-center justify-between text-xs mt-1">
                  <span className="text-slate-400">
                    {isRu ? "Потрачено по чекам:" : "Logged spend:"}
                  </span>
                  <span className="font-bold text-amber-300 font-mono tabular-nums">
                    {formatMoneyFromRub(todayFoodScansRub, currency, lang)}
                  </span>
                </div>
                <div className="mt-2.5 pt-2.5 border-t border-slate-800/80 flex items-center justify-between text-[11px]">
                  <span
                    className={`flex items-center gap-1 font-medium font-mono tabular-nums ${
                      dailyDeltaRub >= 0 ? "text-emerald-400" : "text-rose-400"
                    }`}
                  >
                    <TrendingDown className="w-3.5 h-3.5" />
                    {dailyDeltaRub >= 0
                      ? `${isRu ? "Экономия сегодня:" : "Saved today:"} +${formatMoneyFromRub(
                          dailyDeltaRub,
                          currency,
                          lang
                        )}`
                      : `${isRu ? "Превышение:" : "Over limit:"} ${formatMoneyFromRub(
                          dailyDeltaRub,
                          currency,
                          lang
                        )}`}
                  </span>
                  <span className="text-slate-500">
                    {plan.travelers} {isRu ? "персоны" : "travelers"}
                  </span>
                </div>
              </div>

              {/* AI-Консьерж пересчёта дня на лету */}
              <div className="pt-2.5 border-t border-slate-800/80 space-y-2">
                <div className="flex items-center justify-between gap-2 text-[11px] text-slate-400">
                  <span className="inline-flex items-center gap-1.5 font-semibold text-violet-300">
                    <Sparkles className="w-3.5 h-3.5 text-violet-400" />
                    <span>
                      {isRu
                        ? "AI-консьерж: пересчитать день на лету"
                        : "AI Concierge: re-plan day on the fly"}
                    </span>
                  </span>
                  {isReplanning && (
                    <span className="inline-flex items-center gap-1 text-cyan-300">
                      <Loader2 className="w-3 h-3 animate-spin" />
                      <span>{isRu ? "Перестраиваем..." : "Updating..."}</span>
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {conciergeReasons.map((item, idx) => (
                    <button
                      key={idx}
                      type="button"
                      disabled={isReplanning}
                      onClick={() => handleConciergeReplan(item.query)}
                      className="px-2.5 py-1.5 rounded-lg bg-[#0F141F] border border-slate-800 hover:border-violet-500/50 text-[11px] text-slate-300 hover:text-white inline-flex items-center gap-1 whitespace-nowrap shrink-0 transition cursor-pointer disabled:opacity-50"
                    >
                      {idx === 0 && <CloudRain className="w-3 h-3 text-cyan-400" />}
                      <span>{item.label}</span>
                    </button>
                  ))}
                </div>
                {replanError && (
                  <div className="text-[11px] text-rose-400">{replanError}</div>
                )}
              </div>
            </div>

            {/* Vertical Rail with Colored Nodes */}
            <div className="space-y-3 relative before:absolute before:inset-0 before:left-3.5 before:w-0.5 before:bg-slate-800/70">
              {activeDay.items.map((item) => (
                <div key={item.id} className="relative pl-8">
                  <div
                    className={`absolute left-2 top-3 w-3 h-3 rounded-full ${getDotColor(
                      item.category
                    )} border-2 border-[#0F141F]`}
                  />
                  <div className="bg-[#141A28]/95 border border-slate-800 rounded-xl p-3.5 flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <span
                        className={`text-[11px] font-semibold ${getTimeLabelColor(
                          item.category
                        )}`}
                      >
                        {item.time} ·{" "}
                        {item.isStreetFood
                          ? isRu
                            ? "Стритфуд-находка"
                            : "Street Food Gem"
                          : item.walkOrTransitNote || activeDay.neighborhood}
                      </span>
                      <h4 className="text-sm font-bold text-white mt-0.5">
                        {item.title}
                      </h4>
                      <p className="text-xs text-slate-400 mt-0.5">{item.subtitle}</p>
                    </div>

                    <div className="text-end shrink-0 space-y-1.5">
                      <div className="text-xs font-bold text-slate-100 font-mono tabular-nums">
                        {item.estimatedCostRub === 0
                          ? isRu
                            ? "0 ₽"
                            : "Free"
                          : formatMoneyFromRub(item.estimatedCostRub, currency, lang)}
                      </div>
                      {item.category === "food" && (
                        <button
                          type="button"
                          onClick={() =>
                            onOpenScanner(item.isStreetFood ? "streetfood" : "receipt")
                          }
                          className="text-[11px] font-semibold text-cyan-400 hover:text-cyan-300 inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          <Camera className="w-3 h-3" />
                          <span>{isRu ? "Чек" : "Scan"}</span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>

            <button
              type="button"
              onClick={() => onOpenScanner("receipt")}
              className="w-full bg-[#141A28] border border-cyan-500/40 hover:border-cyan-400 text-white font-semibold py-3 px-4 rounded-xl flex items-center justify-center gap-2 transition active:scale-[0.98] text-xs shadow-lg shadow-cyan-500/10 cursor-pointer"
            >
              <Camera className="w-4 h-4 text-cyan-400" />
              <span>
                {isRu
                  ? "Сфотографировать чек или блюдо"
                  : "Snap Receipt or Street Food"}
              </span>
            </button>

            {/* Generated Thematic Walking & Discovery Routes */}
            {plan.gastroTours && plan.gastroTours.length > 0 && (
              <div className="bg-[#141A28] border border-slate-800 rounded-2xl p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-xs font-bold text-white flex items-center gap-1.5">
                    <Compass className="w-4 h-4 text-cyan-400" />
                    <span>
                      {isRu
                        ? "Сгенерированные пешие маршруты"
                        : "Generated Walking Routes"}
                    </span>
                  </h3>
                  <span className="text-[11px] text-slate-500 font-mono">
                    {plan.gastroTours.length}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {plan.gastroTours.map((tour) => (
                    <div
                      key={tour.id}
                      className="bg-[#0F141F] border border-slate-800/80 rounded-xl p-3 space-y-2 flex flex-col justify-between"
                    >
                      <div className="space-y-1">
                        <div className="text-xs font-bold text-white">{tour.title}</div>
                        <p className="text-[11px] text-slate-400 leading-relaxed">
                          {tour.stopsSummary}
                        </p>
                      </div>
                      <div className="pt-2 border-t border-slate-800/60 flex items-center justify-between gap-2 text-[11px]">
                        <span className="text-slate-400 inline-flex items-center gap-2 font-mono">
                          <span className="inline-flex items-center gap-1">
                            <MapPin className="w-3 h-3 text-cyan-400" />
                            {tour.distanceKm}
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <Clock className="w-3 h-3 text-violet-400" />
                            {tour.durationMin} {isRu ? "мин" : "min"}
                          </span>
                        </span>
                        <span className="font-mono font-bold text-cyan-300">
                          {formatMoneyFromRub(tour.costPerPersonRub, currency, lang)}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {/* RIGHT: Voice-to-Expense + Quick Manual Logger & Expense Log */}
      <div className="lg:col-span-4 space-y-4">
        <div className="bg-[#141A28] border border-slate-800 rounded-2xl p-4 space-y-3.5">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-white">
              {isRu ? "Быстрый учёт трат" : "Fast Expense Log"}
            </h3>
            <div className="inline-flex items-center p-0.5 rounded-lg bg-[#0F141F] border border-slate-800">
              <button
                type="button"
                onClick={() => setLoggerMode("voice")}
                className={`px-2.5 py-1 rounded-md text-[11px] font-semibold whitespace-nowrap shrink-0 transition cursor-pointer ${
                  loggerMode === "voice"
                    ? "bg-cyan-500/20 text-cyan-300"
                    : "text-slate-400 hover:text-white"
                }`}
              >
                {isRu ? "Голос AI" : "Voice AI"}
              </button>
              <button
                type="button"
                onClick={() => setLoggerMode("manual")}
                className={`px-2.5 py-1 rounded-md text-[11px] font-semibold whitespace-nowrap shrink-0 transition cursor-pointer ${
                  loggerMode === "manual"
                    ? "bg-slate-800 text-white"
                    : "text-slate-400 hover:text-white"
                }`}
              >
                {isRu ? "Вручную" : "Manual"}
              </button>
            </div>
          </div>

          {loggerMode === "voice" ? (
            <div className="space-y-3">
              <p className="text-[11px] text-slate-400 leading-relaxed">
                {isRu
                  ? "Продиктуйте или напишите покупку на бегу — AI переведёт локальную валюту и выберет конверт (+25 миль)."
                  : "Dictate or type any purchase on the run — AI converts currency and assigns the envelope (+25 Miles)."}
              </p>

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={handleToggleMic}
                  className={`h-10 px-3 rounded-xl border text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition cursor-pointer ${
                    isListening
                      ? "bg-rose-500/20 border-rose-500/60 text-rose-300"
                      : "bg-[#0F141F] border-slate-800 hover:border-cyan-500/50 text-cyan-300"
                  }`}
                >
                  {isListening ? (
                    <>
                      <MicOff className="w-4 h-4" />
                      <span>{isRu ? "Стоп" : "Stop"}</span>
                    </>
                  ) : (
                    <>
                      <Mic className="w-4 h-4" />
                      <span>{isRu ? "Голос" : "Mic"}</span>
                    </>
                  )}
                </button>

                <input
                  type="text"
                  value={voiceTranscript}
                  onChange={(e) => setVoiceTranscript(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      parseAndSaveVoice(voiceTranscript);
                    }
                  }}
                  placeholder={
                    isRu ? "Взял шаурму и айран за 150 лир" : "Shawarma and ayran 150 TRY"
                  }
                  className="flex-1 min-w-0 h-10 px-3 rounded-xl bg-[#0F141F] border border-slate-800 text-xs text-white placeholder:text-slate-600 focus:outline-none focus:border-cyan-500"
                />
              </div>

              <div className="flex flex-wrap gap-1.5">
                {voiceExamples.map((sample, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => setVoiceTranscript(sample)}
                    className="text-[11px] text-slate-400 hover:text-cyan-300 bg-[#0F141F] border border-slate-800/80 px-2.5 py-1 rounded-lg transition cursor-pointer text-left"
                  >
                    {sample}
                  </button>
                ))}
              </div>

              {voiceError && (
                <div className="text-[11px] text-rose-400 bg-rose-500/10 border border-rose-500/30 rounded-lg px-2.5 py-1.5">
                  {voiceError}
                </div>
              )}

              {voiceSuccess && (
                <div className="text-[11px] text-emerald-300 bg-emerald-500/15 border border-emerald-500/40 rounded-lg px-2.5 py-1.5 flex items-center gap-1.5">
                  <Check className="w-3.5 h-3.5 shrink-0" />
                  <span>{voiceSuccess}</span>
                </div>
              )}

              <button
                type="button"
                disabled={isParsingVoice}
                onClick={() => parseAndSaveVoice(voiceTranscript)}
                className="w-full min-h-[40px] px-4 py-2 rounded-xl bg-gradient-to-r from-cyan-500 to-violet-600 hover:from-cyan-400 hover:to-violet-500 disabled:opacity-60 text-slate-950 text-xs font-bold flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 transition cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
                <span>
                  {isParsingVoice
                    ? isRu
                      ? "Распознаём..."
                      : "Parsing..."
                    : isRu
                    ? "Распознать и списать"
                    : "Parse & Add Expense"}
                </span>
              </button>
            </div>
          ) : (
            <form onSubmit={handleManualSubmit} className="space-y-3">
              <p className="text-[11px] text-slate-400">
                {isRu
                  ? "Наличные на пароме, кофе или сувениры без чека"
                  : "Log ferries, street tea, or tickets"}
              </p>

              <input
                type="text"
                value={expenseTitle}
                onChange={(e) => setExpenseTitle(e.target.value)}
                placeholder={isRu ? "Например: Паром на Кадыкёй" : "e.g. Ferry ticket"}
                className="w-full h-10 px-3 rounded-xl bg-[#0F141F] border border-slate-800 text-xs text-white placeholder:text-slate-600 focus:outline-none focus:border-cyan-500"
              />

              <div className="grid grid-cols-2 gap-2">
                <input
                  type="number"
                  min="1"
                  step="any"
                  value={expenseAmount}
                  onChange={(e) => setExpenseAmount(e.target.value)}
                  placeholder={`${isRu ? "Сумма" : "Amount"} (${currency})`}
                  className="h-10 px-3 rounded-xl bg-[#0F141F] border border-slate-800 text-xs text-white font-mono placeholder:text-slate-600 focus:outline-none focus:border-cyan-500"
                />
                <select
                  value={expenseCategory}
                  onChange={(e) => setExpenseCategory(e.target.value as EnvelopeCategory)}
                  className="h-10 px-2.5 rounded-xl bg-[#0F141F] border border-slate-800 text-xs text-white focus:outline-none focus:border-cyan-500"
                >
                  <option value="food">{isRu ? "Еда" : "Food"}</option>
                  <option value="transitAndSights">
                    {isRu ? "Транспорт / Музеи" : "Transit / Sights"}
                  </option>
                  <option value="stay">{isRu ? "Жильё" : "Stay"}</option>
                  <option value="transport">{isRu ? "Билеты" : "Flights"}</option>
                </select>
              </div>

              <button
                type="submit"
                className="w-full min-h-[40px] px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xs font-semibold flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{isRu ? "Записать в бюджет" : "Add to Budget"}</span>
              </button>
            </form>
          )}
        </div>

        <div className="bg-[#141A28] border border-slate-800 rounded-2xl p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold text-slate-400 uppercase tracking-wider">
              {isRu ? "Журнал трат" : "Expense Log"}
            </h3>
            <span className="text-xs font-mono tabular-nums text-slate-500">
              {scans.length}
            </span>
          </div>

          <div className="space-y-2.5 max-h-64 overflow-y-auto">
            {scans.map((entry) => (
              <div
                key={entry.id}
                className="bg-[#0F141F] border border-slate-800/80 rounded-xl p-2.5 flex items-center justify-between gap-2.5"
              >
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-white truncate flex items-center gap-1.5">
                    <Check className="w-3 h-3 text-emerald-400 shrink-0" />
                    <span className="truncate">{entry.venue}</span>
                  </div>
                  <div className="text-[11px] text-slate-500 truncate">
                    {entry.dishOrNote}
                  </div>
                </div>
                <div className="text-end shrink-0">
                  <div className="text-xs font-bold font-mono tabular-nums text-white">
                    {formatMoneyFromRub(entry.amountRub, currency, lang)}
                  </div>
                  {entry.totalMiles > 0 && (
                    <div className="text-[10px] font-mono tabular-nums text-cyan-400">
                      +{entry.totalMiles} m
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
