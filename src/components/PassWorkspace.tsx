import React, { useState } from "react";
import {
  ArrowLeftRight,
  Building2,
  Check,
  Crown,
  QrCode,
  ShieldCheck,
  Sparkles,
  WifiOff,
  Zap,
} from "lucide-react";
import {
  AppLang,
  CurrencyCode,
  ScannedEntry,
  SubscriptionTier,
} from "../types/travel";
import {
  convertFromRub,
  convertToRub,
  formatMoneyFromRub,
  formatNumberSpaced,
  getRatePerRub,
} from "../utils/currency";

interface PassWorkspaceProps {
  lang: AppLang;
  currency: CurrencyCode;
  milesBalance: number;
  activeTier: SubscriptionTier;
  onSelectTier: (tier: SubscriptionTier) => void;
  conciergeUnlocked: boolean;
  onToggleConcierge: () => void;
  scans: ScannedEntry[];
}

type TargetFxCode = "TRY" | "THB" | "IDR" | "AED" | "EUR";

const FX_TO_RUB_RATE: Record<TargetFxCode, number> = {
  TRY: 2.85,
  THB: 2.65,
  IDR: 1 / 175,
  AED: 24.5,
  EUR: 98,
};

export const PassWorkspace: React.FC<PassWorkspaceProps> = ({
  lang,
  currency,
  milesBalance,
  activeTier,
  onSelectTier,
  conciergeUnlocked,
  onToggleConcierge,
  scans,
}) => {
  const isRu = lang === "RU";
  const isAr = lang === "AR";

  const [fxAmountInput, setFxAmountInput] = useState<string>("50000");
  const [fxFrom, setFxFrom] = useState<CurrencyCode>(currency);
  const [fxTo, setFxTo] = useState<TargetFxCode>("TRY");

  const flightDiscountRub = milesBalance * 2;
  const instantDiscountPct = 3;
  const milesMultiplier =
    activeTier === "pro" ? "2x" : activeTier === "trip_pass" ? "1.5x" : "1x";

  const tierTitle =
    activeTier === "pro"
      ? "Nomad Black Pass"
      : activeTier === "trip_pass"
      ? "Trip Pass"
      : isRu
      ? "Базовый Explorer"
      : isAr
      ? "المستكشف الأساسي"
      : "Explorer Free";

  const parsedFxAmount = Math.max(0, Number(fxAmountInput) || 0);
  const amountInRub = convertToRub(parsedFxAmount, fxFrom);
  const nomadSpreadPct = 0.0075; // 0.75% (within 0.5–1% corridor)
  const netRubAfterSpread = amountInRub * (1 - nomadSpreadPct);
  const fxConverted = netRubAfterSpread * getRatePerRub(fxTo);
  const bankMarkupSavedRub = amountInRub * 0.0325; // vs ~4% bank FX markup

  const plans: Array<{
    id: SubscriptionTier;
    name: string;
    price: string;
    period: string;
    perks: string[];
  }> = [
    {
      id: "free",
      name: "Explorer Free",
      price: "$0",
      period: isRu ? "навсегда" : isAr ? "مجاناً للأبد" : "forever",
      perks: isRu
        ? [
            "Мгновенная скидка 3% у партнёров по QR Nomad Pass",
            "Vision OCR чеков и стритфуда (1x мили)",
            "Базовый AI-маршрут и коридор 60–500k ₽",
          ]
        : isAr
        ? [
            "خصم فوري 3% لدى الشركاء عبر Nomad Pass",
            "ماسح الفواتير وأكل الشارع بالذكاء الاصطناعي (1x أميال)",
            "مخطط ميزانية الرحلة الأساسي",
          ]
        : [
            "3% instant guest discount at partners via QR",
            "Vision OCR receipt & street-food scanner (1x Miles)",
            "AI budget-first itinerary & 60k–500k corridor",
          ],
    },
    {
      id: "trip_pass",
      name: "Trip Pass",
      price: "$5.99",
      period: isRu ? "за поездку" : isAr ? "لكل رحلة" : "per trip",
      perks: isRu
        ? [
            "Скидка 3% у партнёров + 1.5x Nomad Miles",
            "Открывает авторский гастро-пак города ($4.99–$7.99)",
            "Офлайн-кэш маршрута и точек без роуминга",
          ]
        : isAr
        ? [
            "خصم 3% + مضاعفة أميال 1.5x",
            "فتح باقة الطعام السرية للمدينة المختارة",
            "خريطة أوفلاين بدون تجوال",
          ]
        : [
            "3% instant discount + 1.5x Nomad Miles",
            "Unlocks active city's Author Gastro-Pack",
            "Offline itinerary & spot vault without roaming",
          ],
    },
    {
      id: "pro",
      name: "Nomad Black Pass",
      price: "$9.99",
      period: isRu ? "в месяц" : isAr ? "شهرياً" : "per month",
      perks: isRu
        ? [
            "Полный оффлайн-режим без роуминга + 2x бустер миль",
            "AI-консьерж: динамический пересчёт дня на лету",
            "Все гастротуры мира + VIP-контур 1–5 млн ₽",
          ]
        : isAr
        ? [
            "وضع أوفلاين كامل بدون تجوال + مضاعف أميال 2x",
            "كونسيرج الذكاء الاصطناعي لإعادة تخطيط اليوم فوراً",
            "جميع الجولات السرية + وضع VIP Black",
          ]
        : [
            "Full offline mode without roaming + 2x Miles booster",
            "AI Concierge live day replanning (weather/energy)",
            "All Author Gastro-Packs + VIP 1M–5M corridor",
          ],
    },
  ];

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* LEFT: Nomad Club Pass Card (Dynamic QR + 7%/3% Unit Economics) */}
      <div className="lg:col-span-5 bg-gradient-to-b from-[#161D2D] to-[#101522] border border-cyan-500/30 rounded-3xl p-6 space-y-4 shadow-2xl text-center">
        <div className="flex justify-between items-center text-xs">
          <span className="font-bold text-white tracking-wider uppercase">
            Nomad Club Pass
          </span>
          <span
            className={`font-bold inline-flex items-center gap-1 ${
              activeTier === "pro" ? "text-amber-300" : "text-cyan-300"
            }`}
          >
            {activeTier === "pro" && <Crown className="w-3.5 h-3.5 text-amber-400" />}
            <span>{tierTitle}</span>
          </span>
        </div>

        <div className="w-44 h-44 bg-white rounded-2xl mx-auto p-3 flex items-center justify-center shadow-lg">
          <div className="w-full h-full border-4 border-slate-950 rounded-xl flex flex-col items-center justify-center gap-1">
            <QrCode className="w-24 h-24 text-slate-950" />
            <span className="text-[9px] font-black text-slate-900 tracking-widest">
              {activeTier === "pro"
                ? "NOMAD-BLACK-7742"
                : activeTier === "trip_pass"
                ? "NOMAD-TRIP-7742"
                : "NOMAD-7742"}
            </span>
          </div>
        </div>

        <div className="space-y-1">
          <div className="text-sm font-bold text-white">
            {isRu
              ? `Мгновенная скидка ${instantDiscountPct}% в чеке по Nomad Pass`
              : isAr
              ? `خصم فوري ${instantDiscountPct}% عند الشركاء`
              : `${instantDiscountPct}% Instant Bill Discount via Nomad Pass`}
          </div>
          <p className="text-[11px] text-slate-400">
            {isRu
              ? "Покажите QR-код официанту перед закрытием счёта"
              : isAr
              ? "اعرض رمز QR قبل دفع الفاتورة"
              : "Show this QR code before closing your bill"}
          </p>
        </div>

        {/* Guest-facing privilege summary only (internal partner economics hidden) */}
        <div className="bg-[#0A0D14] border border-slate-800 rounded-xl p-3.5 space-y-2 text-left">
          <div className="flex justify-between items-center text-xs">
            <span className="text-slate-400">
              {isRu ? "Привилегия гостя:" : isAr ? "ميزة الضيف:" : "Guest privilege:"}
            </span>
            <span className="text-emerald-400 font-bold font-mono tabular-nums">
              -{instantDiscountPct}% {isRu ? "сразу" : "instant"} · {milesMultiplier}{" "}
              {isRu ? "мили" : "Miles"}
            </span>
          </div>
          <div className="flex items-center gap-1.5 text-[11px] text-slate-400 pt-1.5 border-t border-slate-800/70">
            <ShieldCheck className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
            <span>
              {isRu
                ? "Действует во всех кафе, бутик-отелях и маринах-партнёрах"
                : isAr
                ? "صالح لدى جميع الشركاء والمطاعم والفنادق"
                : "Valid across partner restaurants, boutiques & marinas"}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2.5 text-left">
          <div className="bg-[#0A0D14] border border-slate-800 rounded-xl p-3">
            <div className="text-[10px] text-slate-400">
              {isRu ? "Баланс миль" : isAr ? "رصيد الأميال" : "Miles Balance"}
            </div>
            <div className="text-base font-extrabold text-cyan-300 font-mono tabular-nums">
              {milesBalance}
            </div>
          </div>
          <div className="bg-[#0A0D14] border border-slate-800 rounded-xl p-3">
            <div className="text-[10px] text-slate-400">
              {isRu ? "Скидка на билет" : isAr ? "رصيد الطيران" : "Flight Credit"}
            </div>
            <div className="text-base font-extrabold text-emerald-400 font-mono tabular-nums">
              {formatMoneyFromRub(flightDiscountRub, currency, lang)}
            </div>
          </div>
        </div>
      </div>

      {/* RIGHT: B2C Monetization Storefront + Concierge Fee + FX + Miles Ledger */}
      <div className="lg:col-span-7 space-y-5">
        {/* 1. Subscriptions: Free / Trip Pass / Nomad Black Pass */}
        <section className="bg-[#141A28] border border-slate-800 rounded-2xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <Zap className="w-4 h-4 text-cyan-400" />
                <span>
                  {isRu
                    ? "Подписки и Nomad Black Pass"
                    : isAr
                    ? "الاشتراكات و Nomad Black Pass"
                    : "Membership & Nomad Black Pass"}
                </span>
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                {isRu
                  ? "Оффлайн без роуминга, AI-пересчёт дня на лету и 2x бустер Nomad Miles."
                  : isAr
                  ? "وضع أوفلاين، إعادة تخطيط اليوم بالذكاء الاصطناعي، ومضاعفة الأميال 2x."
                  : "Offline roaming vault, AI Concierge live replanning, and 2x Nomad Miles booster."}
              </p>
            </div>
            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-400">
              <WifiOff className="w-3.5 h-3.5" />
              <span>{isRu ? "Offline PWA готов" : "Offline PWA ready"}</span>
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {plans.map((plan) => {
              const isSelected = activeTier === plan.id;
              const isBlack = plan.id === "pro";

              return (
                <div
                  key={plan.id}
                  className={`rounded-xl p-4 flex flex-col justify-between gap-3 border transition-colors ${
                    isSelected
                      ? isBlack
                        ? "bg-[#0F141F] border-amber-400/70"
                        : "bg-[#0F141F] border-cyan-500/70"
                      : isBlack
                      ? "bg-[#0F141F]/80 border-amber-500/30 hover:border-amber-400/60"
                      : "bg-[#0F141F]/60 border-slate-800 hover:border-slate-700"
                  }`}
                >
                  <div className="space-y-2.5">
                    <div>
                      <div
                        className={`text-xs font-semibold flex items-center gap-1.5 ${
                          isBlack ? "text-amber-300" : "text-slate-400"
                        }`}
                      >
                        {isBlack && <Crown className="w-3.5 h-3.5 text-amber-400" />}
                        <span>{plan.name}</span>
                      </div>
                      <div className="mt-1 flex items-baseline gap-1.5">
                        <span className="text-xl font-extrabold text-white font-mono tabular-nums">
                          {plan.price}
                        </span>
                        <span className="text-[11px] text-slate-500">{plan.period}</span>
                      </div>
                    </div>

                    <ul className="space-y-1.5 pt-2 border-t border-slate-800/80">
                      {plan.perks.map((perk, idx) => (
                        <li
                          key={idx}
                          className="text-[11px] text-slate-300 leading-snug flex items-start gap-1.5"
                        >
                          <Check
                            className={`w-3.5 h-3.5 shrink-0 mt-0.5 ${
                              isBlack ? "text-amber-400" : "text-cyan-400"
                            }`}
                          />
                          <span>{perk}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <button
                    type="button"
                    onClick={() => onSelectTier(plan.id)}
                    className={`w-full min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap shrink-0 transition cursor-pointer ${
                      isSelected
                        ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/40"
                        : isBlack
                        ? "bg-gradient-to-r from-amber-400 to-amber-500 hover:from-amber-300 hover:to-amber-400 text-slate-950"
                        : "bg-slate-800 hover:bg-slate-700 text-white"
                    }`}
                  >
                    {isSelected
                      ? isRu
                        ? "Активен"
                        : isAr
                        ? "نشط"
                        : "Active"
                      : plan.id === "free"
                      ? isRu
                        ? "Выбрать Free"
                        : "Switch to Free"
                      : isRu
                      ? "Активировать"
                      : isAr
                      ? "تفعيل"
                      : "Activate"}
                  </button>
                </div>
              );
            })}
          </div>
        </section>

        {/* 2. Concierge Booking Fee ($15–$25) + Internal FX Conversion (0.5–1% spread) */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Concierge Booking Fee Card */}
          <section className="bg-[#141A28] border border-slate-800 rounded-2xl p-5 flex flex-col justify-between gap-4">
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-white flex items-center gap-2">
                  <Building2 className="w-4 h-4 text-amber-400" />
                  <span>Concierge Booking Fee</span>
                </h3>
                <span className="text-xs font-mono font-bold text-amber-300 tabular-nums">
                  $15 – $25
                </span>
              </div>
              <p className="text-xs text-slate-400 leading-relaxed">
                {isRu
                  ? "Прямой доступ к закрытым бутик-отелям, виллам и бунгало вне Booking.com без наценки 20%."
                  : isAr
                  ? "وصول مباشر إلى الفيلات والفنادق البوتيكية الخاصة خارج Booking.com بدون عمولة 20%."
                  : "Direct concierge unlock for off-Booking boutique villas, resorts & bungalows without 20% OTA markup."}
              </p>
              <div className="text-[11px] text-slate-400 space-y-1 pt-1">
                <div>
                  •{" "}
                  {isRu
                    ? "Прямые контакты владельцев и инспекция перед заездом"
                    : "Direct owner rates & pre-arrival concierge check"}
                </div>
                <div>
                  •{" "}
                  {isRu
                    ? "Вертолётные трансферы и закрытые ужины в VIP Black"
                    : "Heli-transfers & private chef tables in VIP Black"}
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={onToggleConcierge}
              className={`w-full min-h-[38px] px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap shrink-0 transition cursor-pointer ${
                conciergeUnlocked
                  ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/40"
                  : "bg-slate-800 hover:bg-slate-700 text-white"
              }`}
            >
              {conciergeUnlocked
                ? isRu
                  ? "Доступ Concierge открыт ($19)"
                  : isAr
                  ? "خدمة الكونسيرج مفعلة ($19)"
                  : "Concierge Access Unlocked ($19)"
                : isRu
                ? "Открыть закрытые отели ($19)"
                : isAr
                ? "فتح الفنادق الخاصة ($19)"
                : "Unlock Off-Booking Stays ($19)"}
            </button>
          </section>

          {/* Internal FX Converter (0.5–1% spread) */}
          <section className="bg-[#141A28] border border-slate-800 rounded-2xl p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <ArrowLeftRight className="w-4 h-4 text-cyan-400" />
                <span>
                  {isRu
                    ? "Внутренний FX-обмен"
                    : isAr
                    ? "تحويل العملات الداخلي"
                    : "Internal FX Desk"}
                </span>
              </h3>
              <span className="text-[11px] font-mono tabular-nums text-emerald-400 font-semibold">
                {isRu ? "Спред 0.75%" : "0.75% spread"}
              </span>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <input
                type="number"
                min={0}
                value={fxAmountInput}
                onChange={(e) => setFxAmountInput(e.target.value)}
                aria-label="FX amount"
                className="col-span-2 px-3 py-2 rounded-xl bg-[#0F141F] border border-slate-700 text-xs font-mono tabular-nums text-white focus:outline-none focus:border-cyan-500"
              />
              <select
                value={fxFrom}
                onChange={(e) => setFxFrom(e.target.value as CurrencyCode)}
                aria-label="Source currency"
                className="px-2 py-2 rounded-xl bg-[#0F141F] border border-slate-700 text-xs font-mono font-bold text-white focus:outline-none focus:border-cyan-500"
              >
                <option value="RUB">RUB</option>
                <option value="AED">AED</option>
                <option value="SAR">SAR</option>
                <option value="USD">USD</option>
                <option value="EUR">EUR</option>
              </select>
            </div>

            <div className="flex items-center justify-between gap-2 bg-[#0F141F] border border-slate-800 rounded-xl px-3 py-2.5">
              <div>
                <div className="text-[10px] text-slate-400">
                  {isRu ? "К выдаче по курсу Nomad" : "Net payout at Nomad FX"}
                </div>
                <div className="text-base font-extrabold text-cyan-300 font-mono tabular-nums">
                  {formatNumberSpaced(fxConverted, lang)} {fxTo}
                </div>
              </div>
              <select
                value={fxTo}
                onChange={(e) => setFxTo(e.target.value as TargetFxCode)}
                aria-label="Destination currency"
                className="px-2.5 py-1.5 rounded-lg bg-[#141A28] border border-slate-700 text-xs font-mono font-bold text-white focus:outline-none focus:border-cyan-500"
              >
                <option value="TRY">TRY</option>
                <option value="THB">THB</option>
                <option value="IDR">IDR</option>
                <option value="AED">AED</option>
                <option value="EUR">EUR</option>
              </select>
            </div>

            <div className="flex justify-between text-[11px] text-slate-400 font-mono tabular-nums">
              <span>{isRu ? "Экономия vs банк (4%):" : "Saved vs bank card:"}</span>
              <span className="text-emerald-400 font-semibold">
                +
                {formatNumberSpaced(
                  convertFromRub(bankMarkupSavedRub, fxFrom),
                  lang
                )}{" "}
                {fxFrom}
              </span>
            </div>
          </section>
        </div>

        {/* 3. Miles History Ledger */}
        <section className="bg-[#141A28] border border-slate-800 rounded-2xl p-5 space-y-4">
          <div>
            <h3 className="text-sm font-bold text-white flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-cyan-400" />
              <span>
                {isRu
                  ? "Начисление Nomad Miles"
                  : isAr
                  ? "سجل أميال نوماد"
                  : "Nomad Miles Ledger"}
              </span>
            </h3>
            <p className="text-xs text-slate-400 mt-1">
              {isRu
                ? `Текущий бустер ${milesMultiplier}: 5% от каждого чека + 50 миль за скан (+100 за стритфуд с GPS).`
                : `Active ${milesMultiplier} booster: 5% of every receipt + 50 scout miles (+100 street-food GPS).`}
            </p>
          </div>

          <div className="space-y-2.5 max-h-72 overflow-y-auto">
            {scans
              .filter((s) => s.totalMiles > 0)
              .map((entry) => (
                <div
                  key={entry.id}
                  className="bg-[#0F141F] border border-slate-800/80 rounded-xl p-3 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-white truncate">{entry.venue}</div>
                    <div className="text-[11px] text-slate-400 truncate">
                      {entry.dishOrNote} · {entry.createdAt}
                    </div>
                    <div className="text-[10px] text-slate-500 font-mono tabular-nums mt-0.5">
                      {entry.milesFromAmount} (5%) + {entry.scoutBonus}{" "}
                      {isRu ? "бонус скаута" : "scout bonus"}
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="text-xs font-extrabold text-cyan-300 font-mono tabular-nums">
                      +{entry.totalMiles} Miles
                    </div>
                    <div className="text-[11px] text-slate-400 font-mono tabular-nums">
                      {formatMoneyFromRub(entry.amountRub, currency, lang)}
                    </div>
                  </div>
                </div>
              ))}
          </div>
        </section>
      </div>
    </div>
  );
};
