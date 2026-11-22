import { AppLang, CurrencyCode } from "../types/travel";

export type ExtendedFxCode =
  | CurrencyCode
  | "TRY"
  | "THB"
  | "IDR"
  | "GEL"
  | "VND";

// Baseline fallback rates (units of currency per 1 RUB)
const liveRatesPerRub: Record<ExtendedFxCode, number> = {
  RUB: 1,
  USD: 1 / 90.5,
  EUR: 1 / 98.2,
  AED: 1 / 24.64,
  SAR: 1 / 24.13,
  TRY: 1 / 2.65,
  THB: 1 / 2.65,
  IDR: 175,
  GEL: 1 / 33.1,
  VND: 278,
};

let fxMetadata = {
  isLive: false,
  updatedAt: "",
  source: "fallback",
};

export function updateLiveRates(
  ratesPerRub: Partial<Record<ExtendedFxCode, number>>,
  updatedAt?: string,
  source = "open.er-api"
) {
  (Object.keys(ratesPerRub) as ExtendedFxCode[]).forEach((code) => {
    const val = ratesPerRub[code];
    if (typeof val === "number" && Number.isFinite(val) && val > 0) {
      liveRatesPerRub[code] = val;
    }
  });
  liveRatesPerRub.RUB = 1;
  fxMetadata = {
    isLive: true,
    updatedAt: updatedAt || new Date().toISOString(),
    source,
  };
}

export function getLiveRatesMetadata() {
  return { ...fxMetadata };
}

export function getRatePerRub(code: ExtendedFxCode): number {
  return liveRatesPerRub[code] || 1;
}

/** Returns exact cost of 1 unit of foreign currency in RUB (e.g. 1 USD = 90.45 ₽) */
export function getRubPerUnit(code: ExtendedFxCode): number {
  const perRub = liveRatesPerRub[code];
  if (!perRub || perRub <= 0) return 1;
  return 1 / perRub;
}

export interface LocalDestinationCurrency {
  code: "TRY" | "THB" | "IDR" | "AED" | "SAR" | "GEL" | "EUR" | "USD";
  symbol: string;
  rateFromRub: number;
}

export function getDestinationLocalCurrency(destination: string): LocalDestinationCurrency {
  const lower = destination.toLowerCase();
  if (
    lower.includes("бангкок") ||
    lower.includes("пхукет") ||
    lower.includes("таиланд") ||
    lower.includes("bangkok") ||
    lower.includes("phuket") ||
    lower.includes("thailand")
  ) {
    return { code: "THB", symbol: "฿", rateFromRub: liveRatesPerRub.THB };
  }
  if (lower.includes("бали") || lower.includes("bali") || lower.includes("индонез") || lower.includes("dps")) {
    return { code: "IDR", symbol: "Rp", rateFromRub: liveRatesPerRub.IDR };
  }
  if (
    lower.includes("дубай") ||
    lower.includes("абу-даби") ||
    lower.includes("dubai") ||
    lower.includes("abu dhabi") ||
    lower.includes("оаэ") ||
    lower.includes("uae") ||
    lower.includes("dxb") ||
    lower.includes("auh")
  ) {
    return { code: "AED", symbol: "AED", rateFromRub: liveRatesPerRub.AED };
  }
  if (
    lower.includes("эр-рияд") ||
    lower.includes("джидда") ||
    lower.includes("сауд") ||
    lower.includes("riyadh") ||
    lower.includes("jeddah") ||
    lower.includes("saudi") ||
    lower.includes("ruh") ||
    lower.includes("jed")
  ) {
    return { code: "SAR", symbol: "SAR", rateFromRub: liveRatesPerRub.SAR };
  }
  if (lower.includes("тбилиси") || lower.includes("батуми") || lower.includes("tbilisi") || lower.includes("грузи")) {
    return { code: "GEL", symbol: "₾", rateFromRub: liveRatesPerRub.GEL };
  }
  if (
    lower.includes("рим") ||
    lower.includes("париж") ||
    lower.includes("барселон") ||
    lower.includes("лиссабон") ||
    lower.includes("афины") ||
    lower.includes("милан") ||
    lower.includes("мадрид") ||
    lower.includes("ницц") ||
    lower.includes("europe") ||
    lower.includes("italy") ||
    lower.includes("spain") ||
    lower.includes("france") ||
    lower.includes("rome") ||
    lower.includes("paris") ||
    lower.includes("nice")
  ) {
    return { code: "EUR", symbol: "€", rateFromRub: liveRatesPerRub.EUR };
  }
  if (
    lower.includes("мальдив") ||
    lower.includes("maldives") ||
    lower.includes("mle") ||
    lower.includes("usa") ||
    lower.includes("сша") ||
    lower.includes("сингапур") ||
    lower.includes("singapore")
  ) {
    return { code: "USD", symbol: "$", rateFromRub: liveRatesPerRub.USD };
  }
  return { code: "TRY", symbol: "₺", rateFromRub: liveRatesPerRub.TRY };
}

export function getCrossRate(fromCode: ExtendedFxCode, toCode: ExtendedFxCode): number {
  const fromPerRub = getRatePerRub(fromCode);
  const toPerRub = getRatePerRub(toCode);
  if (!fromPerRub || fromPerRub <= 0) return 1;
  return toPerRub / fromPerRub;
}

export function convertBetweenCurrencies(
  amount: number,
  fromCode: ExtendedFxCode,
  toCode: ExtendedFxCode
): number {
  if (!Number.isFinite(amount) || amount <= 0) return 0;
  return amount * getCrossRate(fromCode, toCode);
}

export function convertFromRub(amountRub: number, currency: CurrencyCode): number {
  return amountRub * liveRatesPerRub[currency];
}

export function convertToRub(amountInCurrency: number, currency: CurrencyCode): number {
  return amountInCurrency / liveRatesPerRub[currency];
}

export function formatNumberSpaced(value: number, lang: AppLang = "RU"): string {
  const rounded = Math.round(value);
  if (lang === "EN") {
    return rounded.toLocaleString("en-US");
  }
  return rounded.toString().replace(/\B(?=(\d{3})+(?!\d))/g, "\u00A0");
}

export function formatMoneyFromRub(
  amountRub: number,
  currency: CurrencyCode,
  lang: AppLang = "RU"
): string {
  const raw = convertFromRub(amountRub, currency);
  const converted = currency === "RUB" ? Math.round(raw) : Math.round(raw * 10) / 10;
  const formatted =
    currency === "RUB" || Number.isInteger(converted)
      ? formatNumberSpaced(converted, lang)
      : converted.toFixed(1).replace(".", lang === "RU" ? "," : ".");

  switch (currency) {
    case "RUB":
      return `${formatted} ₽`;
    case "AED":
      return `${formatted} AED`;
    case "SAR":
      return `${formatted} SAR`;
    case "USD":
      return `$${formatted}`;
    case "EUR":
      return `€${formatted}`;
  }
}

export function formatExactRateLabel(currency: CurrencyCode, lang: AppLang = "RU"): string {
  if (currency === "RUB") {
    const usdRub = getRubPerUnit("USD");
    const eurRub = getRubPerUnit("EUR");
    return lang === "RU"
      ? `1 $ = ${usdRub.toFixed(2)} ₽ · 1 € = ${eurRub.toFixed(2)} ₽`
      : `1 USD = ${usdRub.toFixed(2)} RUB · 1 EUR = ${eurRub.toFixed(2)} RUB`;
  }
  const rubPer = getRubPerUnit(currency);
  return `1 ${currency} = ${rubPer.toFixed(2)} ₽`;
}

export function formatLocalEquivalent(
  amountRub: number,
  destination: string,
  lang: AppLang = "RU"
): string {
  const local = getDestinationLocalCurrency(destination);
  const amountLocal = Math.round(amountRub * local.rateFromRub);
  const formatted = formatNumberSpaced(amountLocal, lang);
  return `~${formatted} ${local.code}`;
}

export function getCurrencySymbol(currency: CurrencyCode): string {
  switch (currency) {
    case "RUB":
      return "₽";
    case "USD":
      return "$";
    case "EUR":
      return "€";
    case "AED":
      return "AED";
    case "SAR":
      return "SAR";
  }
}
