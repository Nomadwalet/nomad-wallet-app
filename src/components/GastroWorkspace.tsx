import React, { useState } from "react";
import {
  Building2,
  Calendar,
  Camera,
  Check,
  ChefHat,
  Crown,
  ExternalLink,
  Flame,
  Footprints,
  Lock,
  MapPin,
  Navigation,
  Plus,
  Radar,
  Receipt,
  ShieldCheck,
  Sparkles,
  Unlock,
  UtensilsCrossed,
} from "lucide-react";
import { VIP_CHEF_PACKAGES } from "../data/catalog";
import {
  INITIAL_NEARBY_PLACES_EN,
  INITIAL_NEARBY_PLACES_RU,
  SECRET_GASTRO_PACKS,
} from "../data/presets";
import {
  AppLang,
  CurrencyCode,
  EnvelopeCategory,
  GastroPack,
  NearbyPlace,
  ScannedEntry,
  SubscriptionTier,
  TripPlan,
} from "../types/travel";
import { formatMoneyFromRub } from "../utils/currency";
import { parseApiJson } from "../utils/api";

interface GastroWorkspaceProps {
  plan: TripPlan;
  lang: AppLang;
  currency: CurrencyCode;
  scans: ScannedEntry[];
  milesBalance: number;
  activeTier: SubscriptionTier;
  unlockedPackIds: string[];
  onUnlockPackWithMiles: (pack: GastroPack) => void;
  onUpgradePass: () => void;
  onOpenScanner: (mode: "receipt" | "streetfood") => void;
  onLogQuickPlace: (entry: {
    venue: string;
    note: string;
    amountRub: number;
    category: EnvelopeCategory;
  }) => void;
}

export const GastroWorkspace: React.FC<GastroWorkspaceProps> = ({
  plan,
  lang,
  currency,
  scans,
  milesBalance,
  activeTier,
  unlockedPackIds,
  onUnlockPackWithMiles,
  onUpgradePass,
  onOpenScanner,
  onLogQuickPlace,
}) => {
  const isRu = lang === "RU";

  const [nearbyPlaces, setNearbyPlaces] = useState<NearbyPlace[]>(
    isRu ? INITIAL_NEARBY_PLACES_RU : INITIAL_NEARBY_PLACES_EN
  );
  const [isRadarLoading, setIsRadarLoading] = useState(false);
  const [radarError, setRadarError] = useState<string | null>(null);
  const [gpsStatusLabel, setGpsStatusLabel] = useState<string | null>(null);
  const [loggedSpotIds, setLoggedSpotIds] = useState<string[]>([]);
  const [gastroToast, setGastroToast] = useState<string | null>(null);
  const isVipTrip = plan.style === "vip_black" || plan.budgetRub >= 1_000_000;
  const [showVipChefPanel, setShowVipChefPanel] = useState<boolean>(isVipTrip);

  const dailyFoodLimitRub = Math.round(
    plan.envelopes.food / Math.max(1, plan.nights)
  );
  const spentFoodRub = scans
    .filter((s) => s.category === "food")
    .reduce((acc, s) => acc + s.amountRub, 0);
  const remainingFoodTodayRub = Math.max(600, dailyFoodLimitRub - spentFoodRub);

  const handleScanNearby = (useGps: boolean) => {
    setRadarError(null);
    setIsRadarLoading(true);

    const fetchRadar = async (lat?: number, lng?: number) => {
      try {
        const res = await fetch("/api/places/nearby", {
          method: "POST",
          headers: { "Content-Type": "application/json", Accept: "application/json" },
          body: JSON.stringify({
            destination: plan.toDestination,
            neighborhood: plan.days[0]?.neighborhood || plan.toDestination,
            remainingFoodRub: remainingFoodTodayRub,
            lat,
            lng,
            lang,
          }),
        });
        const data = await parseApiJson<{ places?: NearbyPlace[] }>(
          res,
          "Failed to load nearby spots"
        );
        if (Array.isArray(data.places) && data.places.length > 0) {
          setNearbyPlaces(data.places);
        }
      } catch (err: any) {
        setRadarError(
          err?.message ||
            (isRu
              ? "Не удалось обновить радар. Попробуйте ещё раз."
              : "Could not refresh nearby spots.")
        );
      } finally {
        setIsRadarLoading(false);
      }
    };

    if (useGps && typeof navigator !== "undefined" && "geolocation" in navigator) {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          setGpsStatusLabel(
            `${pos.coords.latitude.toFixed(3)}°, ${pos.coords.longitude.toFixed(3)}°`
          );
          fetchRadar(pos.coords.latitude, pos.coords.longitude);
        },
        () => {
          setGpsStatusLabel(plan.toDestination);
          fetchRadar();
        },
        { timeout: 4500 }
      );
    } else {
      setGpsStatusLabel(plan.toDestination);
      fetchRadar();
    }
  };

  const isPackUnlocked = (pack: GastroPack, idx: number) => {
    if (activeTier === "pro") return true;
    if (activeTier === "trip_pass" && idx === 0) return true;
    return unlockedPackIds.includes(pack.id);
  };

  const handleLogSpot = (id: string, venue: string, dish: string, costRub: number) => {
    onLogQuickPlace({
      venue,
      note: dish,
      amountRub: costRub,
      category: "food",
    });
    setLoggedSpotIds((prev) => (prev.includes(id) ? prev : [...prev, id]));
    setGastroToast(
      isRu
        ? `Списано в бюджет: ${venue} · ${formatMoneyFromRub(costRub, currency, lang)}`
        : `Logged to budget: ${venue} · ${formatMoneyFromRub(costRub, currency, lang)}`
    );
    setTimeout(() => setGastroToast(null), 4500);
  };

  return (
    <div className="space-y-8">
      {/* SECTION 1: Eat Nearby Budget Radar */}
      <section className="bg-[#141A28] border border-slate-800 rounded-2xl p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="text-base font-bold text-white flex items-center gap-2">
              <Radar className="w-5 h-5 text-cyan-400" />
              <span>
                {isRu
                  ? "Радар «Где поесть рядом прямо сейчас»"
                  : "Eat Nearby Budget Radar"}
              </span>
            </div>
            <p className="text-xs text-slate-400">
              {isRu ? "Фильтр по остатку на еду сегодня:" : "Filtered to today's remaining food budget:"}{" "}
              <span className="font-bold text-emerald-400 font-mono tabular-nums">
                {formatMoneyFromRub(remainingFoodTodayRub, currency, lang)}
              </span>
              {gpsStatusLabel && (
                <span className="text-slate-500"> · {gpsStatusLabel}</span>
              )}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={isRadarLoading}
              onClick={() => handleScanNearby(true)}
              className="min-h-[40px] px-4 py-2 rounded-xl bg-gradient-to-r from-cyan-500 to-violet-600 hover:from-cyan-400 hover:to-violet-500 disabled:opacity-60 text-slate-950 font-bold text-xs inline-flex items-center gap-2 whitespace-nowrap shrink-0 transition cursor-pointer"
            >
              <Navigation className="w-3.5 h-3.5" />
              <span>
                {isRadarLoading
                  ? isRu
                    ? "Сканируем район..."
                    : "Scanning nearby..."
                  : isRu
                  ? "Найти по GPS и бюджету"
                  : "Scan GPS + Budget"}
              </span>
            </button>

            <button
              type="button"
              disabled={isRadarLoading}
              onClick={() => handleScanNearby(false)}
              className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[#0F141F] border border-slate-800 hover:border-slate-700 text-xs font-semibold text-slate-200 whitespace-nowrap shrink-0 transition cursor-pointer"
            >
              {isRu ? `По району ${plan.toDestination}` : `Refresh ${plan.toDestination}`}
            </button>
          </div>
        </div>

        {radarError && (
          <div className="text-xs text-rose-400 bg-rose-500/10 border border-rose-500/30 rounded-xl px-3 py-2">
            {radarError}
          </div>
        )}

        {gastroToast && (
          <div className="text-xs text-emerald-300 bg-emerald-500/15 border border-emerald-500/40 rounded-xl px-3.5 py-2.5 flex items-center gap-2">
            <Check className="w-4 h-4 shrink-0" />
            <span>{gastroToast}</span>
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {nearbyPlaces.map((place) => {
            const isLogged = loggedSpotIds.includes(place.id);
            const discountToShow = place.partnerDiscountPct > 0 ? 3 : 0;

            return (
              <div
                key={place.id}
                className="bg-[#0F141F] border border-slate-800/80 rounded-xl p-4 flex flex-col justify-between gap-3"
              >
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2 text-[11px] text-slate-400">
                    <span className="truncate">
                      {place.walkMinutes} {isRu ? "мин пешком" : "min walk"} · {place.distanceLabel} ·{" "}
                      {place.neighborhood}
                    </span>
                    {discountToShow > 0 && (
                      <span className="text-emerald-400 font-bold shrink-0 font-mono tabular-nums">
                        -{discountToShow}% Pass
                      </span>
                    )}
                  </div>

                  <div className="flex items-start justify-between gap-3">
                    <h4 className="text-sm font-bold text-white">{place.name}</h4>
                    <span className="text-xs font-extrabold text-cyan-300 font-mono tabular-nums shrink-0">
                      ~{formatMoneyFromRub(place.estimatedCostRub, currency, lang)}
                    </span>
                  </div>

                  <div className="text-xs font-medium text-amber-300">{place.dishPick}</div>
                  <p className="text-[11px] text-slate-400 leading-relaxed">
                    {place.reason}
                  </p>
                </div>

                <div className="pt-2.5 border-t border-slate-800/70 flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      onOpenScanner(place.isStreetFood ? "streetfood" : "receipt")
                    }
                    className="text-xs font-semibold text-cyan-400 hover:text-cyan-300 inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Camera className="w-3.5 h-3.5" />
                    <span>{isRu ? "Скан (+мили)" : "Scan (+Miles)"}</span>
                  </button>

                  <button
                    type="button"
                    disabled={isLogged}
                    onClick={() =>
                      handleLogSpot(
                        place.id,
                        place.name,
                        place.dishPick,
                        place.estimatedCostRub
                      )
                    }
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0 transition cursor-pointer ${
                      isLogged
                        ? "bg-emerald-500/20 text-emerald-300"
                        : "bg-slate-800 hover:bg-slate-700 text-white"
                    }`}
                  >
                    {isLogged ? (
                      <>
                        <Check className="w-3.5 h-3.5" />
                        <span>{isRu ? "В бюджете" : "Logged"}</span>
                      </>
                    ) : (
                      <>
                        <Plus className="w-3.5 h-3.5" />
                        <span>{isRu ? "Списать обед" : "Log meal"}</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* SECTION 2: Curated Walking Gastro-Tours */}
      <section className="space-y-3.5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="text-base font-bold text-white flex items-center gap-2">
              <Flame className="w-5 h-5 text-amber-400" />
              <span>
                {isRu
                  ? `Гастротуры · ${plan.toDestination}`
                  : `Gastro Walks · ${plan.toDestination}`}
              </span>
            </div>
            <p className="text-xs text-slate-400 mt-0.5">
              {isRu
                ? "Пешеходные цепочки с подтверждёнными ценами"
                : "Walking food routes calibrated with verified receipts"}
            </p>
          </div>

          <button
            type="button"
            onClick={() => onOpenScanner("streetfood")}
            className="min-h-[40px] px-4 py-2 rounded-xl bg-gradient-to-r from-cyan-500 to-violet-600 hover:from-cyan-400 hover:to-violet-500 text-slate-950 font-bold text-xs inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 transition cursor-pointer"
          >
            <Camera className="w-4 h-4" />
            <span>
              {isRu ? "Чекин стритфуда (+100 миль)" : "Street Food Check-In (+100 Miles)"}
            </span>
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {plan.gastroTours.map((tour, idx) => {
            const fallbackImg =
              idx % 2 === 0
                ? "/src/assets/images/balik_durum_street_1794919913800.jpg"
                : "/src/assets/images/turkish_breakfast_kaymak_1794919914150.jpg";

            return (
              <div
                key={tour.id}
                className="bg-[#141A28] border border-slate-800 rounded-2xl overflow-hidden flex flex-col sm:flex-row"
              >
                <div className="sm:w-40 h-40 sm:h-auto shrink-0 bg-slate-900">
                  <img
                    src={tour.imageUrl || fallbackImg}
                    alt={tour.title}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="p-4 flex-1 flex flex-col justify-between gap-2.5">
                  <div className="space-y-1">
                    <div className="flex justify-between items-center text-[11px] text-cyan-300 font-medium">
                      <span>
                        {tour.distanceKm} · {tour.durationMin} {isRu ? "мин" : "min"}
                      </span>
                      <span className="text-xs font-bold text-emerald-400 font-mono tabular-nums">
                        ~{formatMoneyFromRub(tour.costPerPersonRub, currency, lang)} /{" "}
                        {isRu ? "чел" : "pax"}
                      </span>
                    </div>
                    <h4 className="text-sm font-bold text-white">{tour.title}</h4>
                    <p className="text-[11px] text-slate-400 leading-relaxed">
                      {tour.stopsSummary}
                    </p>
                  </div>

                  <div className="pt-2 border-t border-slate-800/70 flex items-center justify-between text-xs text-slate-500">
                    <span className="flex items-center gap-1">
                      <Footprints className="w-3.5 h-3.5" /> {tour.durationMin}{" "}
                      {isRu ? "мин пешком" : "min walk"}
                    </span>
                    <button
                      type="button"
                      onClick={() => onOpenScanner("streetfood")}
                      className="text-cyan-400 hover:text-cyan-300 font-semibold whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      {isRu ? "Добавить точку →" : "Log Stop →"}
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* SECTION 3: Secret City Gastro-Packs (Unlock via Miles or PRO) */}
      <section className="space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-bold text-white flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-violet-400" />
              <span>
                {isRu ? "Секретные гастро-паки городов" : "Secret City Gastro-Packs"}
              </span>
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              {isRu
                ? "Авторские плейлисты секретных мест ($4.99–$9.99): открывайте за мили или в Nomad Black Pass."
                : "Secret place playlists ($4.99–$9.99): unlock with Nomad Miles or Nomad Black Pass."}
            </p>
          </div>
          <span className="text-xs font-mono tabular-nums text-cyan-300">
            {isRu ? "Баланс:" : "Balance:"} {milesBalance} Miles
          </span>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          {SECRET_GASTRO_PACKS.map((pack, idx) => {
            const unlocked = isPackUnlocked(pack, idx);
            const canAfford = milesBalance >= pack.unlockMilesCost;

            return (
              <div
                key={pack.id}
                className={`bg-[#141A28] border rounded-2xl p-5 flex flex-col justify-between gap-4 ${
                  unlocked ? "border-cyan-500/40" : "border-slate-800"
                }`}
              >
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between text-[11px] text-slate-400">
                    <span>
                      {isRu ? pack.cityRu : pack.cityEn} · {pack.spots.length}{" "}
                      {isRu ? "точек" : "spots"}
                    </span>
                    <span className="inline-flex items-center gap-1 font-semibold text-cyan-300">
                      {unlocked ? (
                        <>
                          <Unlock className="w-3 h-3 text-emerald-400" />
                          <span className="text-emerald-400">
                            {isRu ? "Открыто" : "Unlocked"}
                          </span>
                        </>
                      ) : (
                        <>
                          <Lock className="w-3 h-3 text-slate-400" />
                          <span>
                            {pack.unlockMilesCost} Miles / {pack.priceUsd}
                          </span>
                        </>
                      )}
                    </span>
                  </div>

                  <h4 className="text-sm font-bold text-white">
                    {isRu ? pack.titleRu : pack.titleEn}
                  </h4>
                  <p className="text-xs text-slate-400 leading-relaxed">
                    {isRu ? pack.descriptionRu : pack.descriptionEn}
                  </p>

                  {unlocked ? (
                    <div className="pt-2 border-t border-slate-800/80 space-y-2">
                      {pack.spots.map((spot, sIdx) => (
                        <div
                          key={sIdx}
                          className="flex items-start justify-between gap-2 text-xs"
                        >
                          <div className="min-w-0">
                            <div className="font-semibold text-white truncate">
                              {spot.name}
                            </div>
                            <div className="text-[11px] text-slate-400 truncate">
                              {spot.dish} · {spot.neighborhood}
                            </div>
                          </div>
                          <span className="font-mono tabular-nums text-emerald-400 shrink-0">
                            ~{formatMoneyFromRub(spot.priceHintRub, currency, lang)}
                          </span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="pt-2 border-t border-slate-800/80 text-[11px] text-slate-500">
                      {isRu
                        ? `Средний чек в подборке: ~${formatMoneyFromRub(
                            pack.avgCheckRub,
                            currency,
                            lang
                          )}`
                        : `Avg bill inside pack: ~${formatMoneyFromRub(
                            pack.avgCheckRub,
                            currency,
                            lang
                          )}`}
                    </div>
                  )}
                </div>

                {!unlocked && (
                  <div className="flex items-center gap-2 pt-1">
                    <button
                      type="button"
                      disabled={!canAfford}
                      onClick={() => onUnlockPackWithMiles(pack)}
                      className={`flex-1 min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap shrink-0 transition cursor-pointer ${
                        canAfford
                          ? "bg-cyan-500 hover:bg-cyan-400 text-slate-950"
                          : "bg-slate-800 text-slate-500 cursor-not-allowed"
                      }`}
                    >
                      {canAfford
                        ? isRu
                          ? `Открыть (${pack.unlockMilesCost} m)`
                          : `Unlock (${pack.unlockMilesCost} m)`
                        : isRu
                        ? `Нужно ${pack.unlockMilesCost} миль`
                        : `Need ${pack.unlockMilesCost} Miles`}
                    </button>
                    <button
                      type="button"
                      onClick={onUpgradePass}
                      className="min-h-[38px] px-3 py-1.5 rounded-xl bg-[#0F141F] border border-slate-700 hover:border-cyan-500/40 text-xs font-semibold text-slate-200 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      Black Pass
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* SECTION 3.5: VIP PRIVATE CHEF AT HOME + LUXURY PARTNER RESTAURANTS */}
      <section className="bg-[#141A28] border border-slate-800 rounded-2xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-white flex items-center gap-2">
              <ChefHat className="w-5 h-5 text-cyan-400" />
              <span>
                {isRu
                  ? "VIP-гастрономия: Шеф-повар на дом и закрытые рестораны"
                  : "VIP Gastronomy: Private Villa Chef & Partner Fine Dining"}
              </span>
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              {isRu
                ? "Персональный выезд шефа на виллу/яхту + приоритетные столики в премиальных ресторанах направления."
                : "In-villa / yacht private chef service paired with Michelin & VIP partner restaurant reservations."}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowVipChefPanel((v) => !v)}
            className="px-3 py-1.5 rounded-xl bg-[#0F141F] border border-slate-700 hover:border-cyan-500/50 text-xs font-semibold text-cyan-300 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Crown className="w-3.5 h-3.5 text-amber-400" />
            <span>
              {showVipChefPanel
                ? isRu
                  ? "Свернуть VIP-блок"
                  : "Hide VIP Chef"
                : isRu
                ? "Открыть шеф-поваров и рестораны"
                : "Show Private Chefs & Restaurants"}
            </span>
          </button>
        </div>

        {showVipChefPanel && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            {VIP_CHEF_PACKAGES.map((pkg) => {
              const chefLogged = loggedSpotIds.includes(pkg.id);
              return (
                <div
                  key={pkg.id}
                  className="bg-[#0F141F] border border-slate-800 rounded-2xl p-4 flex flex-col justify-between gap-3.5"
                >
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-semibold text-cyan-300">{pkg.cityTag}</span>
                      <span className="font-mono font-bold text-emerald-400">
                        {formatMoneyFromRub(pkg.priceRub, currency, lang)}
                      </span>
                    </div>
                    <div>
                      <h4 className="text-sm font-bold text-white">
                        {isRu ? pkg.titleRu : pkg.titleEn}
                      </h4>
                      <div className="text-[11px] text-amber-300 font-medium mt-0.5">
                        {pkg.chefName} · {isRu ? pkg.cuisineRu : pkg.cuisineEn}
                      </div>
                    </div>

                    <ul className="space-y-1 pt-2 border-t border-slate-800/80">
                      {(isRu ? pkg.menuHighlightsRu : pkg.menuHighlightsEn).map(
                        (dish, i) => (
                          <li
                            key={i}
                            className="text-[11px] text-slate-300 flex items-start gap-1.5"
                          >
                            <span className="text-cyan-400">•</span>
                            <span>{dish}</span>
                          </li>
                        )
                      )}
                    </ul>

                    <div className="pt-2 border-t border-slate-800/80 space-y-2">
                      <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                        {isRu ? "Рекомендованные рестораны:" : "Recommended VIP Restaurants:"}
                      </div>
                      {pkg.pairedRestaurants.map((rest) => {
                        const restId = `${pkg.id}-${rest.name}`;
                        const restLogged = loggedSpotIds.includes(restId);
                        return (
                          <div
                            key={rest.name}
                            className="bg-[#141A28] border border-slate-800/80 rounded-xl p-2.5 flex items-center justify-between gap-2"
                          >
                            <div className="min-w-0">
                              <div className="text-xs font-semibold text-white truncate">
                                {rest.name}
                              </div>
                              <div className="text-[10px] text-slate-400 truncate">
                                {rest.neighborhood} ·{" "}
                                {isRu ? rest.tierNoteRu : rest.tierNoteEn}
                              </div>
                            </div>
                            <button
                              type="button"
                              disabled={restLogged}
                              onClick={() =>
                                handleLogSpot(
                                  restId,
                                  rest.name,
                                  isRu ? "VIP-ужин в ресторане" : "VIP Restaurant Table",
                                  rest.avgCheckRub
                                )
                              }
                              className={`px-2 py-1 rounded-lg text-[10px] font-bold whitespace-nowrap shrink-0 cursor-pointer ${
                                restLogged
                                  ? "bg-emerald-500/20 text-emerald-300"
                                  : "bg-slate-800 hover:bg-slate-700 text-cyan-300"
                              }`}
                            >
                              {restLogged
                                ? isRu
                                  ? "В бюджете"
                                  : "Booked"
                                : formatMoneyFromRub(rest.avgCheckRub, currency, lang)}
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={chefLogged}
                    onClick={() =>
                      handleLogSpot(
                        pkg.id,
                        pkg.chefName,
                        isRu ? pkg.titleRu : pkg.titleEn,
                        pkg.priceRub
                      )
                    }
                    className={`w-full min-h-[38px] px-3 py-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition cursor-pointer ${
                      chefLogged
                        ? "bg-emerald-500/20 border border-emerald-500/40 text-emerald-300"
                        : "bg-gradient-to-r from-cyan-500 to-violet-600 hover:from-cyan-400 hover:to-violet-500 text-slate-950"
                    }`}
                  >
                    <ChefHat className="w-3.5 h-3.5" />
                    <span>
                      {chefLogged
                        ? isRu
                          ? "Шеф добавлен в бюджет"
                          : "Chef Added to Budget"
                        : isRu
                        ? "Заказать шеф-повара на дом"
                        : "Book Private Chef at Villa"}
                    </span>
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* SECTION 4: Гастро-паспорт (Вечный архив оригиналов счетов с привязкой к карте) */}
      <section className="space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-bold text-white flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-emerald-400" />
              <span>
                {isRu
                  ? "Гастро-паспорт · Архив оригиналов счетов"
                  : lang === "AR"
                  ? "جواز السفر الغذائي · أرشيف الفواتير الموثق"
                  : "Gastro-Passport · Verified Receipt Vault"}
              </span>
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              {isRu
                ? "Вечный архив фото блюд, палаток, юрлиц и GPS-координат с привязкой к карте"
                : "Permanent archive of original bills, legal entities, stall photos & GPS coordinates"}
            </p>
          </div>
          <button
            type="button"
            onClick={() => onOpenScanner("receipt")}
            className="px-3 py-1.5 rounded-xl bg-[#141A28] border border-slate-800 hover:border-cyan-500/40 text-xs font-semibold text-cyan-300 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Receipt className="w-3.5 h-3.5" />
            <span>{isRu ? "Скан чека" : "Scan Receipt"}</span>
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {scans.map((entry) => {
            const mapHref = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
              `${entry.venue} ${entry.locationLabel || entry.city}`
            )}`;

            return (
              <div
                key={entry.id}
                className="bg-[#141A28] border border-slate-800 rounded-2xl overflow-hidden flex flex-col justify-between"
              >
                {entry.imageUrl && (
                  <div className="h-36 bg-slate-900 relative">
                    <img
                      src={entry.imageUrl}
                      alt={entry.venue}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-[#141A28] via-transparent to-transparent" />
                    {entry.stallImageUrl && (
                      <img
                        src={entry.stallImageUrl}
                        alt={`${entry.venue} stall`}
                        referrerPolicy="no-referrer"
                        className="w-12 h-12 rounded-lg object-cover border-2 border-cyan-400/80 absolute bottom-2 right-2 shadow-lg"
                      />
                    )}
                  </div>
                )}
                <div className="p-4 space-y-2.5 flex-1 flex flex-col justify-between">
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-[11px] text-slate-400">
                      <span className="inline-flex items-center gap-1 text-cyan-300 font-medium">
                        {entry.mode === "streetfood" ? (
                          <UtensilsCrossed className="w-3.5 h-3.5" />
                        ) : (
                          <Receipt className="w-3.5 h-3.5" />
                        )}
                        {entry.mode === "streetfood"
                          ? isRu
                            ? "Стритфуд Scout"
                            : "Street Food Scout"
                          : entry.mode === "voice"
                          ? isRu
                            ? "Голос AI"
                            : "Voice AI"
                          : isRu
                          ? "Чек OCR"
                          : "Receipt OCR"}
                      </span>
                      <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                        <Calendar className="w-3 h-3 text-slate-500" />
                        <span>{entry.capturedAtDate || entry.createdAt}</span>
                      </span>
                    </div>

                    <h4 className="text-sm font-bold text-white">{entry.venue}</h4>
                    {entry.legalEntity && (
                      <div className="text-[11px] text-slate-400 flex items-center gap-1 font-mono">
                        <Building2 className="w-3 h-3 text-emerald-400 shrink-0" />
                        <span className="truncate">{entry.legalEntity}</span>
                      </div>
                    )}
                    <p className="text-xs text-slate-400">{entry.dishOrNote}</p>

                    {entry.locationLabel && (
                      <a
                        href={mapHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-[11px] text-cyan-400 hover:text-cyan-300 flex items-center gap-1 pt-0.5"
                      >
                        <MapPin className="w-3 h-3 shrink-0" />
                        <span className="truncate">{entry.locationLabel}</span>
                        <ExternalLink className="w-2.5 h-2.5 shrink-0 opacity-75" />
                      </a>
                    )}

                    {entry.items.length > 0 && (
                      <div className="pt-2 mt-2 border-t border-slate-800/80 space-y-1">
                        {entry.items.slice(0, 3).map((item, idx) => (
                          <div
                            key={idx}
                            className="flex justify-between text-[11px] text-slate-300 gap-2"
                          >
                            <span className="truncate">{item.name}</span>
                            <span className="font-mono tabular-nums text-slate-400 shrink-0">
                              {item.price}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="pt-2.5 border-t border-slate-800/80 flex items-center justify-between">
                    <div className="text-sm font-bold font-mono tabular-nums text-white">
                      {formatMoneyFromRub(entry.amountRub, currency, lang)}
                    </div>
                    {entry.totalMiles > 0 && (
                      <div className="text-xs font-bold font-mono tabular-nums text-cyan-300">
                        +{entry.totalMiles} {isRu ? "миль" : "Miles"}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
};
