export const FALLBACK_FX_RATES: Record<string, number> = {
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

let fxCache: {
  ratesPerRub: Record<string, number>;
  updatedAt: string;
  source: string;
  fetchedAtMs: number;
} | null = null;

export async function getServerFxRates() {
  if (fxCache && Date.now() - fxCache.fetchedAtMs < 60 * 60 * 1000) {
    return fxCache;
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 900);
  try {
    const r = await fetch("https://open.er-api.com/v6/latest/RUB", {
      signal: controller.signal,
    });
    if (r.ok) {
      const json: any = await r.json();
      const rates = json?.rates || {};
      if (typeof rates.USD === "number" && rates.USD > 0) {
        fxCache = {
          ratesPerRub: {
            RUB: 1,
            USD: rates.USD,
            EUR: rates.EUR || FALLBACK_FX_RATES.EUR,
            AED: rates.AED || FALLBACK_FX_RATES.AED,
            SAR: rates.SAR || FALLBACK_FX_RATES.SAR,
            TRY: rates.TRY || FALLBACK_FX_RATES.TRY,
            THB: rates.THB || FALLBACK_FX_RATES.THB,
            IDR: rates.IDR || FALLBACK_FX_RATES.IDR,
            GEL: rates.GEL || FALLBACK_FX_RATES.GEL,
            VND: rates.VND || FALLBACK_FX_RATES.VND,
          },
          updatedAt: String(json.time_last_update_utc || new Date().toISOString()),
          source: "open.er-api",
          fetchedAtMs: Date.now(),
        };
        return fxCache;
      }
    }
  } catch {
    // Fallback below
  } finally {
    clearTimeout(timer);
  }
  return {
    ratesPerRub: FALLBACK_FX_RATES,
    updatedAt: new Date().toISOString(),
    source: "reference",
    fetchedAtMs: Date.now(),
  };
}
