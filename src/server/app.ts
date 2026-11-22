import "dotenv/config";
import express from "express";
import { GoogleGenAI, ThinkingLevel, Type } from "@google/genai";
import { type AuthRequest, requireAuth } from "../middleware/auth.ts";
import {
  creditMilesSql,
  getWalletStateForUser,
  saveTripForUserSql,
  unlockGastroPackSql,
  updateUserTierSql,
} from "../db/wallet.ts";
import { SECRET_GASTRO_PACKS } from "../data/presets.ts";
import { buildTransportOptions } from "../data/catalog.ts";
import { getServerFxRates } from "./fx.ts";
import { runScanAnalyze } from "./scan.ts";

const ALLOWED_STYLES = new Set([
  "streetfood",
  "balanced",
  "comfort",
  "backpacker",
  "vip_black",
]);

const ALLOWED_AUDIO_MIME_TYPES = new Set([
  "audio/webm",
  "audio/mp4",
  "audio/ogg",
  "audio/wav",
  "audio/mpeg",
  "audio/mp3",
  "audio/aac",
]);

const MAX_AUDIO_BYTES = 6 * 1024 * 1024; // 6 MB decoded audio cap

function sanitizeText(value: unknown, fallback: string, maxLen = 80): string {
  if (typeof value !== "string") return fallback;
  const cleaned = value.replace(/[\u0000-\u001F\u007F]/g, " ").trim();
  return cleaned ? cleaned.slice(0, maxLen) : fallback;
}

function getClientIp(req: express.Request): string {
  const forwarded = req.headers["x-forwarded-for"];
  if (typeof forwarded === "string" && forwarded.length > 0) {
    return forwarded.split(",")[0].trim();
  }
  return req.ip || req.socket.remoteAddress || "unknown";
}

function createRateLimiter(options: {
  windowMs: number;
  maxPerIp: number;
  maxGlobal: number;
  label: string;
}) {
  const ipBuckets = new Map<string, number[]>();
  let globalHits: number[] = [];

  const cleanupTimer = setInterval(() => {
    const cutoff = Date.now() - options.windowMs;
    globalHits = globalHits.filter((ts) => ts > cutoff);
    for (const [ip, hits] of ipBuckets.entries()) {
      const fresh = hits.filter((ts) => ts > cutoff);
      if (fresh.length === 0) {
        ipBuckets.delete(ip);
      } else {
        ipBuckets.set(ip, fresh);
      }
    }
  }, Math.min(options.windowMs, 60_000));
  cleanupTimer.unref();

  return (req: express.Request, res: express.Response, next: express.NextFunction) => {
    const now = Date.now();
    const cutoff = now - options.windowMs;
    const ip = getClientIp(req);

    globalHits = globalHits.filter((ts) => ts > cutoff);
    if (globalHits.length >= options.maxGlobal) {
      const retrySec = Math.ceil(options.windowMs / 1000);
      res.setHeader("Retry-After", String(retrySec));
      return res.status(429).json({
        error: `Service traffic limit reached for ${options.label}. Please retry shortly.`,
      });
    }

    const recent = (ipBuckets.get(ip) || []).filter((ts) => ts > cutoff);
    res.setHeader("X-RateLimit-Limit", String(options.maxPerIp));
    res.setHeader(
      "X-RateLimit-Remaining",
      String(Math.max(0, options.maxPerIp - recent.length - 1))
    );

    if (recent.length >= options.maxPerIp) {
      const oldest = recent[0] ?? now;
      const retrySec = Math.max(1, Math.ceil((oldest + options.windowMs - now) / 1000));
      res.setHeader("Retry-After", String(retrySec));
      return res.status(429).json({
        error: `Too many requests for ${options.label}. Try again in ${retrySec}s.`,
      });
    }

    recent.push(now);
    ipBuckets.set(ip, recent);
    globalHits.push(now);
    next();
  };
}

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY is not configured in server environment.");
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
}

async function generateWithRetry(
  ai: GoogleGenAI,
  params: Parameters<GoogleGenAI["models"]["generateContent"]>[0],
  maxAttempts = 3
) {
  let lastError: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await ai.models.generateContent(params);
    } catch (err: any) {
      lastError = err;
      const code = Number(err?.status) || Number(err?.code) || 0;
      const msg = String(err?.message || "");
      const isTransient =
        code === 503 || code === 429 || msg.includes('"code":503') || msg.includes('"code":429');
      if (!isTransient || attempt === maxAttempts) {
        throw err;
      }
      const delayMs = 600 * Math.pow(2, attempt - 1);
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
  throw lastError;
}

function formatApiError(err: any, fallback: string): { status: number; message: string } {
  const rawMessage = String(err?.message || "");
  const status =
    Number(err?.status) ||
    (rawMessage.includes('"code":503')
      ? 503
      : rawMessage.includes('"code":429')
      ? 429
      : 500);

  if (status === 503 || rawMessage.includes("high demand")) {
    return {
      status: 503,
      message: "Сервер AI сейчас временно перегружен. Повторите запрос через пару секунд.",
    };
  }
  if (status === 429) {
    return {
      status: 429,
      message: "Достигнут лимит запросов к AI. Подождите немного и попробуйте снова.",
    };
  }
  return {
    status,
    message: rawMessage && !rawMessage.startsWith("{") ? rawMessage : fallback,
  };
}

function parseGeminiJson<T = Record<string, any>>(rawText: string): T {
  const trimmed = rawText.trim();
  const stripped = trimmed
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();
  try {
    return JSON.parse(stripped) as T;
  } catch {
    const firstBrace = stripped.indexOf("{");
    const lastBrace = stripped.lastIndexOf("}");
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      return JSON.parse(stripped.slice(firstBrace, lastBrace + 1)) as T;
    }
    throw new Error("Vision AI returned invalid JSON format.");
  }
}

function normalizeEnvelopes(
  raw: {
    transport: number;
    stay: number;
    food: number;
    transitAndSights: number;
    reserve: number;
  },
  totalBudgetRub: number
) {
  const keys = ["transport", "stay", "food", "transitAndSights", "reserve"] as const;
  const safeValues = keys.map((k) => Math.max(0, Number(raw[k]) || 0));
  const sum = safeValues.reduce((acc, v) => acc + v, 0);

  if (sum <= 0) {
    const transport = Math.round(totalBudgetRub * 0.3);
    const stay = Math.round(totalBudgetRub * 0.26);
    const food = Math.round(totalBudgetRub * 0.2);
    const transitAndSights = Math.round(totalBudgetRub * 0.12);
    const reserve = totalBudgetRub - transport - stay - food - transitAndSights;
    return { transport, stay, food, transitAndSights, reserve };
  }

  const transport = Math.round((safeValues[0] / sum) * totalBudgetRub);
  const stay = Math.round((safeValues[1] / sum) * totalBudgetRub);
  const food = Math.round((safeValues[2] / sum) * totalBudgetRub);
  const transitAndSights = Math.round((safeValues[3] / sum) * totalBudgetRub);
  const reserve = Math.max(
    0,
    totalBudgetRub - transport - stay - food - transitAndSights
  );

  return { transport, stay, food, transitAndSights, reserve };
}

export function createApiApp(): express.Express {
  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", 1);

  // Security headers (compatible with AI Studio iframe preview)
  app.use((_req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-DNS-Prefetch-Control", "off");
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    res.setHeader(
      "Permissions-Policy",
      "camera=(self), geolocation=(self), microphone=(self)"
    );
    next();
  });

  app.use(express.json({ limit: "14mb" }));

  // Handle oversized or malformed JSON gracefully without leaking stack traces
  app.use(
    (
      err: any,
      _req: express.Request,
      res: express.Response,
      next: express.NextFunction
    ) => {
      if (err?.type === "entity.too.large") {
        return res.status(413).json({ error: "Uploaded image payload exceeds 14 MB limit." });
      }
      if (err instanceof SyntaxError && "body" in err) {
        return res.status(400).json({ error: "Invalid JSON request body." });
      }
      next(err);
    }
  );

  const generalApiLimiter = createRateLimiter({
    windowMs: 60_000,
    maxPerIp: 60,
    maxGlobal: 600,
    label: "API",
  });

  const tripPlanLimiter = createRateLimiter({
    windowMs: 15 * 60_000,
    maxPerIp: 12,
    maxGlobal: 120,
    label: "trip planning",
  });

  const scanLimiter = createRateLimiter({
    windowMs: 15 * 60_000,
    maxPerIp: 20,
    maxGlobal: 180,
    label: "receipt scanning",
  });

  app.use("/api", generalApiLimiter);

  app.get("/api/health", (_req, res) => {
    res.json({ ok: true, service: "nomad-wallet-api" });
  });

  app.get("/api/fx/rates", async (_req, res) => {
    const snapshot = await getServerFxRates();
    res.json({
      ratesPerRub: snapshot.ratesPerRub,
      updatedAt: snapshot.updatedAt,
      source: snapshot.source,
    });
  });

  // 1. AI Budget-First Trip Planner Endpoint
  app.post("/api/trips/plan", tripPlanLimiter, async (req, res) => {
    try {
      const body = req.body ?? {};
      const fromCity = sanitizeText(body.fromCity, "Москва", 80);
      const toDestination = sanitizeText(body.toDestination, "Стамбул", 80);
      const safeNights = Math.max(1, Math.min(14, Number(body.nights) || 5));
      const safeTravelers = Math.max(1, Math.min(10, Number(body.travelers) || 2));
      const childAges = Array.isArray(body.childAges)
        ? body.childAges
            .map((a: any) => Math.max(1, Math.min(17, Math.round(Number(a) || 1))))
            .slice(0, 6)
        : [];
      const stayType = sanitizeText(body.stayType, "boutique", 32);
      const stayStars = Math.max(1, Math.min(5, Math.round(Number(body.stayStars) || 4)));
      const transportMode =
        body.transportMode === "train" || body.transportMode === "car"
          ? body.transportMode
          : "flight";
      const safeBudget = Math.max(15000, Math.min(10_000_000, Number(body.budgetRub) || 180000));
      const style = ALLOWED_STYLES.has(body.style) ? String(body.style) : "streetfood";
      const priorityFocus = Math.max(0, Math.min(100, Number(body.priorityFocus) || 60));
      const lang = body.lang === "EN" ? "EN" : body.lang === "AR" ? "AR" : "RU";
      const dayCount = Math.min(safeNights, 7);

      const ai = getAiClient();

      const languageLabel =
        lang === "EN" ? "English" : lang === "AR" ? "Arabic" : "Russian";
      const isVipBlack = style === "vip_black" || safeBudget >= 1_000_000;
      const priorityDescription = isVipBlack
        ? "Nomad Black VIP contour: plan private villas or gated beachfront resorts, business/private transfers or helicopter hops, private chef dinners, and curated local luxury."
        : priorityFocus >= 65
        ? "Prioritize authentic street food, local markets, and sights while keeping transport/stay lean and budget-optimized."
        : priorityFocus <= 35
        ? "Prioritize comfortable direct transport and well-located boutique stays while keeping daily meals affordable."
        : "Balanced allocation across transport, comfortable stay, authentic local food, and sights.";

      const childrenNote =
        childAges.length > 0
          ? `Children ages (1-17 yrs): [${childAges.join(", ")}] — include family-friendly dining/sights and realistic child ticket/hotel tariffs.`
          : "Adults only.";

      const prompt = `Plan a realistic, budget-first trip in ${languageLabel}.
Origin: ${fromCity}
Destination: ${toDestination}
Duration: ${safeNights} nights
Adult Travelers: ${safeTravelers}
${childrenNote}
Tour-operator Stay Preference: ${stayType} (${stayStars}-star rating)
Preferred Primary Transport Mode: ${transportMode}
Total Fixed Budget: ${safeBudget} RUB (Russian Rubles)
Travel Style: ${style}
Priority Balance (0-100): ${priorityFocus} (${priorityDescription})

Rules:
1. Reverse-engineer the entire trip so the 5 budget envelopes (transport, stay, food, transitAndSights, reserve) sum to approximately ${safeBudget} RUB.
2. For transport, respect ${transportMode} and summarize the multi-leg itinerary (connections/layovers + airport/train-station transfer to city center) from ${fromCity} to ${toDestination}.
3. For stay, pick realistic ${stayType} (${stayStars}★) accommodation fitting the stay envelope.
4. Generate ${dayCount} days of itinerary items with real neighborhood names, real local restaurants/street-food spots/markets, real sights/museums, and realistic RUB cost estimates.
5. Also generate 2 curated walking gastro-tours in ${toDestination} with realistic distance, duration, and per-person RUB price.`;

      const response = await generateWithRetry(ai, {
        model: "gemini-4-hydrogen",
        contents: prompt,
        config: {
          systemInstruction:
            "You are Argo, the budget-first travel architect for Nomad Wallet. Return strictly structured JSON matching the requested schema. All prices must be realistic in RUB.",
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              transportDetail: { type: Type.STRING },
              stayDetail: { type: Type.STRING },
              foodDetail: { type: Type.STRING },
              transitDetail: { type: Type.STRING },
              envelopes: {
                type: Type.OBJECT,
                properties: {
                  transport: { type: Type.NUMBER },
                  stay: { type: Type.NUMBER },
                  food: { type: Type.NUMBER },
                  transitAndSights: { type: Type.NUMBER },
                  reserve: { type: Type.NUMBER },
                },
                required: ["transport", "stay", "food", "transitAndSights", "reserve"],
              },
              days: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    dayNumber: { type: Type.INTEGER },
                    title: { type: Type.STRING },
                    neighborhood: { type: Type.STRING },
                    items: {
                      type: Type.ARRAY,
                      items: {
                        type: Type.OBJECT,
                        properties: {
                          time: { type: Type.STRING },
                          category: { type: Type.STRING },
                          title: { type: Type.STRING },
                          subtitle: { type: Type.STRING },
                          estimatedCostRub: { type: Type.NUMBER },
                          isStreetFood: { type: Type.BOOLEAN },
                          walkOrTransitNote: { type: Type.STRING },
                        },
                        required: [
                          "time",
                          "category",
                          "title",
                          "subtitle",
                          "estimatedCostRub",
                        ],
                      },
                    },
                  },
                  required: ["dayNumber", "title", "neighborhood", "items"],
                },
              },
              gastroTours: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    title: { type: Type.STRING },
                    stopsSummary: { type: Type.STRING },
                    distanceKm: { type: Type.STRING },
                    durationMin: { type: Type.INTEGER },
                    costPerPersonRub: { type: Type.NUMBER },
                  },
                  required: [
                    "title",
                    "stopsSummary",
                    "distanceKm",
                    "durationMin",
                    "costPerPersonRub",
                  ],
                },
              },
            },
            required: [
              "transportDetail",
              "stayDetail",
              "foodDetail",
              "transitDetail",
              "envelopes",
              "days",
              "gastroTours",
            ],
          },
        },
      });

      const text = (response.text ?? "").trim();
      if (!text) {
        return res.status(502).json({ error: "Empty response from travel planning model." });
      }

      const parsed = JSON.parse(text);
      const normalizedEnvelopes = normalizeEnvelopes(parsed.envelopes, safeBudget);

      const allowedCategories = new Set(["food", "sight", "transit", "stay"]);
      const days = (parsed.days || []).map((d: any, dayIdx: number) => ({
        dayNumber: Number(d.dayNumber) || dayIdx + 1,
        title: String(d.title || `Day ${dayIdx + 1}`),
        neighborhood: String(d.neighborhood || toDestination),
        items: (d.items || []).map((it: any, idx: number) => ({
          id: `ai-d${dayIdx + 1}-${idx}`,
          time: String(it.time || "10:00"),
          category: allowedCategories.has(it.category) ? it.category : "sight",
          title: String(it.title || "Local Stop"),
          subtitle: String(it.subtitle || ""),
          estimatedCostRub: Math.max(0, Math.round(Number(it.estimatedCostRub) || 0)),
          isStreetFood: Boolean(it.isStreetFood),
          walkOrTransitNote: it.walkOrTransitNote ? String(it.walkOrTransitNote) : undefined,
        })),
      }));

      const gastroTours = (parsed.gastroTours || []).map((gt: any, idx: number) => ({
        id: `ai-gt-${idx}`,
        title: String(gt.title || "Local Gastro Walk"),
        stopsSummary: String(gt.stopsSummary || ""),
        distanceKm: String(gt.distanceKm || "2.0 km"),
        durationMin: Math.max(20, Math.round(Number(gt.durationMin) || 45)),
        costPerPersonRub: Math.max(0, Math.round(Number(gt.costPerPersonRub) || 1200)),
      }));

      const transportOptions = buildTransportOptions({
        fromCity,
        toDestination,
        adults: safeTravelers,
        childAges,
        baseTransportRub: normalizedEnvelopes.transport,
      });

      res.json({
        id: `plan-${Date.now()}`,
        fromCity,
        toDestination,
        nights: safeNights,
        travelers: safeTravelers + childAges.length,
        childAges,
        stayType,
        stayStars,
        transportMode,
        selectedTransportId:
          transportMode === "train"
            ? "tr-train-combo"
            : transportMode === "car"
            ? "tr-car-route"
            : "tr-flight-direct",
        transportOptions,
        budgetRub: safeBudget,
        style,
        priorityFocus,
        transportDetail: String(parsed.transportDetail || ""),
        stayDetail: String(parsed.stayDetail || ""),
        foodDetail: String(parsed.foodDetail || ""),
        transitDetail: String(parsed.transitDetail || ""),
        envelopes: normalizedEnvelopes,
        days,
        gastroTours,
      });
    } catch (err: any) {
      console.error("Trip plan error:", err);
      const formatted = formatApiError(err, "Failed to generate budget-first trip plan.");
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // 2. Vision AI Receipt OCR & Street Food Scout Endpoint (with Anti-Fraud SHA-256 + GPS Check)
  app.post("/api/scan/analyze", scanLimiter, async (req, res) => {
    const result = await runScanAnalyze(req.body ?? {});
    res.status(result.status).json(result.payload);
  });

  // 3. Voice-to-Expense Natural Language Parser Endpoint (Fast-path + Gemini Lite)
  app.post("/api/expenses/voice", scanLimiter, async (req, res) => {
    try {
      const body = req.body ?? {};
      const transcript = sanitizeText(body.transcript, "", 320);
      const destinationHint = sanitizeText(body.destinationHint, "Istanbul", 80);
      const lang = body.lang === "EN" ? "EN" : "RU";

      if (!transcript || transcript.length < 3) {
        return res.status(400).json({
          error:
            lang === "RU"
              ? "Продиктуйте или введите сумму и покупку (например: шаурма 150 лир)."
              : "Please dictate or enter an expense phrase (e.g., shawarma 150 TRY).",
        });
      }

      const fxSnapshot = await getServerFxRates();
      const rates = fxSnapshot.ratesPerRub;

      // Fast deterministic local parser when transcript clearly contains number + currency
      const numMatch = transcript.match(/(\d+(?:[.,]\d+)?)/);
      if (numMatch) {
        const rawNumber = Number(numMatch[1].replace(",", "."));
        const lower = transcript.toLowerCase();
        let code = "RUB";
        if (/(лир|try|₺)/i.test(lower)) code = "TRY";
        else if (/(бат|thb|฿)/i.test(lower)) code = "THB";
        else if (/(aed|дирхам)/i.test(lower)) code = "AED";
        else if (/(sar|риал)/i.test(lower)) code = "SAR";
        else if (/(eur|евро|€)/i.test(lower)) code = "EUR";
        else if (/(usd|долл|\$)/i.test(lower)) code = "USD";
        else if (/(gel|лари|₾)/i.test(lower)) code = "GEL";
        else if (/(idr|рупи)/i.test(lower)) code = "IDR";
        else if (/(руб|rub|₽)/i.test(lower)) code = "RUB";
        else {
          const dst = destinationHint.toLowerCase();
          if (dst.includes("дуба") || dst.includes("dubai") || dst.includes("dxb")) code = "AED";
          else if (dst.includes("банг") || dst.includes("пхук") || dst.includes("bkk")) code = "THB";
          else if (dst.includes("бали") || dst.includes("bali")) code = "IDR";
          else if (dst.includes("стамб") || dst.includes("istanbul") || dst.includes("антал")) code = "TRY";
          else if (dst.includes("рим") || dst.includes("пар") || dst.includes("барс")) code = "EUR";
        }

        if (rawNumber > 0) {
          const perRub = rates[code] || 1;
          const amountRub = Math.max(50, Math.min(2_000_000, Math.round(rawNumber / perRub)));
          let category: "food" | "transitAndSights" | "stay" | "transport" = "food";
          if (/(такси|метро|паром|автобус|билет|музей|вход|ferry|taxi|metro|ticket|museum)/i.test(lower)) {
            category = "transitAndSights";
          } else if (/(отель|хостел|апарт|вилла|ночь|hotel|villa)/i.test(lower)) {
            category = "stay";
          } else if (/(авиа|перел|поезд|рейс|flight|train)/i.test(lower)) {
            category = "transport";
          }

          const cleanTitle = transcript
            .replace(numMatch[0], " ")
            .replace(/(?:^|\s)(?:за|на|по|for|in|try|rub|usd|eur|aed|sar|thb|idr|gel|лир[а-яё]*|руб[а-яё]*|бат[а-яё]*|евро|доллар[а-яё]*|дирхам[а-яё]*)(?=\s|$)/gi, " ")
            .replace(/\s+/g, " ")
            .trim();
          const label = cleanTitle
            ? cleanTitle.charAt(0).toUpperCase() + cleanTitle.slice(1)
            : transcript.slice(0, 40);

          return res.json({
            venue: label,
            dishOrNote: transcript,
            localAmountLabel: `${rawNumber} ${code}`,
            amountRub,
            category,
          });
        }
      }

      const ai = getAiClient();
      const languageLabel = lang === "EN" ? "English" : "Russian";

      const prompt = `Parse a traveler's spoken expense note into structured accounting fields in ${languageLabel}.
Trip destination context: ${destinationHint}
Spoken note: "${transcript}"

Live FX rates (units per 1 RUB):
1 USD = ${(1 / (rates.USD || 0.011)).toFixed(2)} RUB
1 EUR = ${(1 / (rates.EUR || 0.0102)).toFixed(2)} RUB
1 TRY = ${(1 / (rates.TRY || 0.37)).toFixed(2)} RUB
1 AED = ${(1 / (rates.AED || 0.04)).toFixed(2)} RUB
1 THB = ${(1 / (rates.THB || 0.37)).toFixed(2)} RUB

Extract:
- venue: short merchant/place or dish-source name
- dishOrNote: clean 1-line summary in ${languageLabel}
- localAmountLabel: original amount with currency code/symbol
- amountRub: integer amount converted to RUB (minimum 50)
- category: one of "food", "transitAndSights", "stay", "transport"`;

      const response = await generateWithRetry(ai, {
        model: "gemini-3.1-flash-lite",
        contents: prompt,
        config: {
          systemInstruction:
            "You are Argo's expense parser for Nomad Wallet. Always return strict JSON matching the schema.",
          thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              venue: { type: Type.STRING },
              dishOrNote: { type: Type.STRING },
              localAmountLabel: { type: Type.STRING },
              amountRub: { type: Type.NUMBER },
              category: { type: Type.STRING },
            },
            required: ["venue", "dishOrNote", "localAmountLabel", "amountRub", "category"],
          },
        },
      });

      const text = (response.text ?? "").trim();
      if (!text) {
        return res.status(502).json({ error: "Voice expense parser returned empty output." });
      }

      const parsed = JSON.parse(text);
      const validCats = new Set(["food", "transitAndSights", "stay", "transport"]);
      const category = validCats.has(parsed.category) ? parsed.category : "food";
      const amountRub = Math.max(50, Math.min(2_000_000, Math.round(Number(parsed.amountRub) || 500)));

      res.json({
        venue: String(parsed.venue || transcript.slice(0, 48)),
        dishOrNote: String(parsed.dishOrNote || transcript),
        localAmountLabel: String(parsed.localAmountLabel || `${amountRub} ₽`),
        amountRub,
        category,
      });
    } catch (err: any) {
      console.error("Voice expense parse error:", err);
      const formatted = formatApiError(err, "Failed to parse voice expense.");
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // 3b. Global Voice Command Router (Audio Transcription + Structured Intent Routing)
  app.post("/api/voice/command", scanLimiter, async (req, res) => {
    try {
      const body = req.body ?? {};
      let transcript = sanitizeText(body.transcript, "", 400);
      const audioBase64 = typeof body.audioBase64 === "string" ? body.audioBase64 : "";
      const rawAudioMime =
        typeof body.mimeType === "string"
          ? body.mimeType.split(";")[0].toLowerCase().trim()
          : "audio/webm";
      const lang = body.lang === "EN" ? "EN" : body.lang === "AR" ? "AR" : "RU";
      const currency =
        body.currency === "USD" ||
        body.currency === "EUR" ||
        body.currency === "AED" ||
        body.currency === "SAR"
          ? body.currency
          : "RUB";
      const ctx = body.context && typeof body.context === "object" ? body.context : {};
      const destinationHint = sanitizeText(ctx.toDestination, "Стамбул (IST)", 80);
      const fromCityHint = sanitizeText(ctx.fromCity, "Москва (SVO)", 80);

      // Step 1: Server-side transcription via gemini-3.5-transcribe when MediaRecorder audio is uploaded
      if (!transcript && audioBase64) {
        if (!ALLOWED_AUDIO_MIME_TYPES.has(rawAudioMime)) {
          return res.status(400).json({ error: "Unsupported audio MIME type." });
        }
        const estimatedAudioBytes = Math.ceil((audioBase64.length * 3) / 4);
        if (estimatedAudioBytes > MAX_AUDIO_BYTES) {
          return res.status(413).json({ error: "Audio recording exceeds 6 MB cap." });
        }
        if (!/^[A-Za-z0-9+/=\s]+$/.test(audioBase64)) {
          return res.status(400).json({ error: "Invalid base64 audio payload." });
        }

        const ai = getAiClient();
        const transcribeResp = await generateWithRetry(ai, {
          model: "gemini-3.5-transcribe",
          contents: {
            parts: [
              {
                inlineData: {
                  mimeType: rawAudioMime === "audio/mp3" ? "audio/mpeg" : rawAudioMime,
                  data: audioBase64.replace(/\s+/g, ""),
                },
              },
              {
                text: "Transcribe the spoken travel wallet or expense voice command verbatim in its original language (Russian, English, or Arabic). Return only the transcribed text.",
              },
            ],
          },
        });
        transcript = sanitizeText(transcribeResp.text, "", 400);
      }

      if (!transcript || transcript.length < 2) {
        return res.status(422).json({
          error:
            lang === "RU"
              ? "Не удалось расслышать команду. Попробуйте сказать чётче или введите фразу текстом."
              : "Could not hear a voice command. Please try again or type your command.",
        });
      }

      const fxSnapshot = await getServerFxRates();
      const rates = fxSnapshot.ratesPerRub;
      const lower = transcript.toLowerCase();

      // Fast deterministic path for common instant navigation / UI switches (zero latency)
      if (/^(?:открой|покажи|перейди|open|show|go to)\s+.*(?:карт|стран|explore|map)/i.test(lower)) {
        return res.json({
          transcript,
          action: "SWITCH_TAB",
          tab: "explore",
          requiresConfirmation: false,
          spokenSummary: lang === "RU" ? "Открываю карту посещений стран." : "Opening Visited Countries Map.",
        });
      }
      if (/^(?:открой|покажи|перейди|open|show|go to)\s+.*(?:гастро|ед|ресторан|gastro|food)/i.test(lower) && !/\d/.test(lower)) {
        return res.json({
          transcript,
          action: "SWITCH_TAB",
          tab: "gastro",
          requiresConfirmation: false,
          spokenSummary: lang === "RU" ? "Открываю Гастро-паспорт и подборку рядом." : "Opening Gastro-Passport.",
        });
      }
      if (/^(?:открой|покажи|перейди|open|show|go to)\s+.*(?:маршрут|план|дн|route|timeline|itinerary)/i.test(lower)) {
        return res.json({
          transcript,
          action: "SWITCH_TAB",
          tab: "timeline",
          requiresConfirmation: false,
          spokenSummary: lang === "RU" ? "Открываю посуточный маршрут." : "Opening day-by-day itinerary.",
        });
      }
      if (/^(?:открой|покажи|перейди|open|show|go to)\s+.*(?:пасс|pass|карт[ау]\s*скид|мил)/i.test(lower)) {
        return res.json({
          transcript,
          action: "SWITCH_TAB",
          tab: "pass",
          requiresConfirmation: false,
          spokenSummary: lang === "RU" ? "Открываю Nomad Pass." : "Opening Nomad Pass.",
        });
      }
      if (/^(?:открой|покажи|перейди|open|show|go to)\s+.*(?:бюджет|budget|кошел|wallet)/i.test(lower) && !/\d/.test(lower)) {
        return res.json({
          transcript,
          action: "SWITCH_TAB",
          tab: "budget",
          requiresConfirmation: false,
          spokenSummary: lang === "RU" ? "Открываю бюджет поездки." : "Opening trip budget.",
        });
      }
      if (/(?:открой|запусти|скан|чек|open|scan).*(?:чек|сканер|камер|receipt)/i.test(lower) && !/\d/.test(lower)) {
        return res.json({
          transcript,
          action: "OPEN_SCANNER",
          scanMode: "receipt",
          requiresConfirmation: false,
          spokenSummary: lang === "RU" ? "Открываю сканер чеков." : "Opening receipt scanner.",
        });
      }

      const ai = getAiClient();
      const languageLabel =
        lang === "EN" ? "English" : lang === "AR" ? "Arabic" : "Russian";

      const intentPrompt = `You are Argo, the voice command router for Nomad Wallet (a budget-first travel planner & expense wallet).
Analyze the user's spoken command and return ONE structured action JSON object.

User spoken transcript: "${transcript}"
Response language for spokenSummary: ${languageLabel}
Current UI context:
- Active Tab: ${sanitizeText(ctx.activeTab, "budget", 20)}
- Current Currency: ${currency}
- Origin: ${fromCityHint}
- Destination: ${destinationHint}
- Nights: ${Number(ctx.nights) || 5}, Travelers: ${Number(ctx.travelers) || 2}, Budget: ${Number(ctx.budgetRub) || 180000} RUB

Live FX rates (units per 1 RUB):
- USD: ${rates.USD}, EUR: ${rates.EUR}, AED: ${rates.AED}, SAR: ${rates.SAR}, TRY: ${rates.TRY}, THB: ${rates.THB}, IDR: ${rates.IDR}, GEL: ${rates.GEL}

Supported actions:
1. "ADD_EXPENSE": user spent or wants to deduct/log money (e.g. "кофе 180 лир", "log taxi 400 TRY", "шаурма 150 лир"). Fill venue, dishOrNote, localAmountLabel, amountRub (integer RUB using FX rates above!), category ("food" | "transitAndSights" | "stay" | "transport").
2. "ADJUST_ENVELOPE": move funds between reserve and an envelope (e.g. "перенеси 10000 из резерва на еду"). Fill envelopeKey ("food" | "stay" | "transport" | "transitAndSights") and deltaRub (positive or negative RUB).
3. "SWITCH_TAB": navigate to tab ("budget" | "timeline" | "gastro" | "explore" | "pass"). Fill tab.
4. "SET_CURRENCY": switch display currency ("RUB" | "USD" | "EUR" | "AED" | "SAR"). Fill currencyCode.
5. "SET_LANGUAGE": switch app language ("RU" | "EN" | "AR"). Fill targetLang.
6. "OPEN_SCANNER": open camera OCR ("receipt" | "streetfood"). Fill scanMode.
7. "SELECT_STAY": change hotel/villa lodging ("hostel" | "apartment" | "boutique" | "resort" | "villa") and stayStars (1-5).
8. "BOOK_YACHT": book or pick a yacht charter (e.g. "яхта в Стамбуле на 4 часа", "book Dubai yacht 6h replacing hotel"). Fill regionHint ("Стамбул" | "Дубай" | "Пхукет" | "Бали" | ""), yachtHours (4, 6, 8, or 24), yachtBookingMode ("alongside_hotel" | "replace_hotel").
9. "TOGGLE_INSURANCE": enable/disable "travel" (health) or "flight_delay" insurance. Fill insuranceType.
10. "GENERATE_TRIP": plan a new trip (e.g. "Собери поездку в Дубай на 5 ночей, 2 взрослых и ребёнок 7 лет, бюджет 300 тысяч"). Fill toDestination, fromCity (if stated, else "${fromCityHint}"), nights, adults, childAges, budgetRub, tripStyle.
11. "GENERATE_ROUTES": generate or update walking/day routes (e.g. "сгенерируй гастро-маршрут", "обнови маршрут для дождя"). Fill routeFocus.
12. "FIND_NEARBY": search nearby food/places within budget.
13. "UNKNOWN": only if the command is unrelated or unintelligible.

Set requiresConfirmation=true for budget-changing actions (ADD_EXPENSE, ADJUST_ENVELOPE, BOOK_YACHT, TOGGLE_INSURANCE, GENERATE_TRIP) and false for instant navigation/currency/language/scanner actions.
Provide a concise, friendly 1-sentence spokenSummary in ${languageLabel}.`;

      const response = await generateWithRetry(ai, {
        model: "gemini-4-hydrogen",
        contents: intentPrompt,
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              action: { type: Type.STRING },
              requiresConfirmation: { type: Type.BOOLEAN },
              spokenSummary: { type: Type.STRING },
              venue: { type: Type.STRING },
              dishOrNote: { type: Type.STRING },
              localAmountLabel: { type: Type.STRING },
              amountRub: { type: Type.NUMBER },
              category: { type: Type.STRING },
              envelopeKey: { type: Type.STRING },
              deltaRub: { type: Type.NUMBER },
              tab: { type: Type.STRING },
              currencyCode: { type: Type.STRING },
              targetLang: { type: Type.STRING },
              scanMode: { type: Type.STRING },
              stayType: { type: Type.STRING },
              stayStars: { type: Type.INTEGER },
              regionHint: { type: Type.STRING },
              yachtHours: { type: Type.INTEGER },
              yachtBookingMode: { type: Type.STRING },
              insuranceType: { type: Type.STRING },
              toDestination: { type: Type.STRING },
              fromCity: { type: Type.STRING },
              nights: { type: Type.INTEGER },
              adults: { type: Type.INTEGER },
              childAges: {
                type: Type.ARRAY,
                items: { type: Type.INTEGER },
              },
              budgetRub: { type: Type.NUMBER },
              tripStyle: { type: Type.STRING },
              routeFocus: { type: Type.STRING },
            },
            required: ["action", "requiresConfirmation", "spokenSummary"],
          },
        },
      });

      const rawText = (response.text ?? "").trim();
      if (!rawText) {
        return res.status(502).json({ error: "Voice router returned empty output." });
      }

      const parsed = parseGeminiJson(rawText);
      const validActions = new Set([
        "ADD_EXPENSE",
        "ADJUST_ENVELOPE",
        "SWITCH_TAB",
        "SET_CURRENCY",
        "SET_LANGUAGE",
        "OPEN_SCANNER",
        "SELECT_STAY",
        "BOOK_YACHT",
        "TOGGLE_INSURANCE",
        "GENERATE_TRIP",
        "GENERATE_ROUTES",
        "FIND_NEARBY",
        "UNKNOWN",
      ]);

      const action = validActions.has(parsed.action) ? parsed.action : "UNKNOWN";
      const mutatingActions = new Set([
        "ADD_EXPENSE",
        "ADJUST_ENVELOPE",
        "BOOK_YACHT",
        "TOGGLE_INSURANCE",
        "GENERATE_TRIP",
      ]);

      const validCats = new Set(["food", "transitAndSights", "stay", "transport"]);
      const validTabs = new Set(["budget", "timeline", "gastro", "explore", "pass"]);
      const validCurrencies = new Set(["RUB", "USD", "EUR", "AED", "SAR"]);
      const validLangs = new Set(["RU", "EN", "AR"]);
      const validStays = new Set(["hostel", "apartment", "boutique", "resort", "villa"]);

      res.json({
        transcript,
        action,
        requiresConfirmation:
          mutatingActions.has(action) || Boolean(parsed.requiresConfirmation),
        spokenSummary: String(
          parsed.spokenSummary ||
            (lang === "RU" ? "Команда распознана." : "Voice command recognized.")
        ),
        venue: parsed.venue ? String(parsed.venue).slice(0, 64) : undefined,
        dishOrNote: parsed.dishOrNote ? String(parsed.dishOrNote).slice(0, 140) : transcript,
        localAmountLabel: parsed.localAmountLabel
          ? String(parsed.localAmountLabel).slice(0, 32)
          : undefined,
        amountRub:
          typeof parsed.amountRub === "number" && Number.isFinite(parsed.amountRub)
            ? Math.max(50, Math.min(2_000_000, Math.round(parsed.amountRub)))
            : undefined,
        category: validCats.has(parsed.category) ? parsed.category : "food",
        envelopeKey:
          parsed.envelopeKey === "transport" ||
          parsed.envelopeKey === "stay" ||
          parsed.envelopeKey === "food" ||
          parsed.envelopeKey === "transitAndSights"
            ? parsed.envelopeKey
            : undefined,
        deltaRub:
          typeof parsed.deltaRub === "number" && Number.isFinite(parsed.deltaRub)
            ? Math.round(parsed.deltaRub)
            : undefined,
        tab: validTabs.has(parsed.tab) ? parsed.tab : undefined,
        currencyCode: validCurrencies.has(parsed.currencyCode)
          ? parsed.currencyCode
          : undefined,
        targetLang: validLangs.has(parsed.targetLang) ? parsed.targetLang : undefined,
        scanMode: parsed.scanMode === "streetfood" ? "streetfood" : "receipt",
        stayType: validStays.has(parsed.stayType) ? parsed.stayType : undefined,
        stayStars:
          typeof parsed.stayStars === "number"
            ? Math.max(1, Math.min(5, Math.round(parsed.stayStars)))
            : undefined,
        regionHint: parsed.regionHint ? String(parsed.regionHint).slice(0, 40) : undefined,
        yachtHours:
          typeof parsed.yachtHours === "number"
            ? Math.max(4, Math.min(24, Math.round(parsed.yachtHours)))
            : undefined,
        yachtBookingMode:
          parsed.yachtBookingMode === "replace_hotel"
            ? "replace_hotel"
            : "alongside_hotel",
        insuranceType:
          parsed.insuranceType === "flight_delay" ? "flight_delay" : "travel",
        toDestination: parsed.toDestination
          ? String(parsed.toDestination).slice(0, 80)
          : undefined,
        fromCity: parsed.fromCity ? String(parsed.fromCity).slice(0, 80) : undefined,
        nights:
          typeof parsed.nights === "number"
            ? Math.max(1, Math.min(14, Math.round(parsed.nights)))
            : undefined,
        adults:
          typeof parsed.adults === "number"
            ? Math.max(1, Math.min(10, Math.round(parsed.adults)))
            : undefined,
        childAges: Array.isArray(parsed.childAges)
          ? parsed.childAges
              .map((a: unknown) => Number(a))
              .filter((a: number) => Number.isFinite(a) && a >= 1 && a <= 17)
              .slice(0, 6)
          : undefined,
        budgetRub:
          typeof parsed.budgetRub === "number" && Number.isFinite(parsed.budgetRub)
            ? Math.max(60_000, Math.min(5_000_000, Math.round(parsed.budgetRub)))
            : undefined,
        tripStyle: ALLOWED_STYLES.has(parsed.tripStyle) ? parsed.tripStyle : undefined,
        routeFocus: parsed.routeFocus ? String(parsed.routeFocus).slice(0, 140) : undefined,
      });
    } catch (err: any) {
      console.error("Voice command router error:", err);
      const formatted = formatApiError(err, "Failed to process voice command.");
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // 4. Eat Nearby Budget Radar Endpoint
  app.post("/api/places/nearby", tripPlanLimiter, async (req, res) => {
    try {
      const body = req.body ?? {};
      const destination = sanitizeText(body.destination, "Стамбул", 80);
      const neighborhood = sanitizeText(body.neighborhood, "", 80);
      const remainingFoodRub = Math.max(
        400,
        Math.min(100_000, Math.round(Number(body.remainingFoodRub) || 4500))
      );
      const lat = typeof body.lat === "number" && Number.isFinite(body.lat) ? body.lat : null;
      const lng = typeof body.lng === "number" && Number.isFinite(body.lng) ? body.lng : null;
      const lang = body.lang === "EN" ? "EN" : "RU";

      const ai = getAiClient();
      const languageLabel = lang === "EN" ? "English" : "Russian";
      const gpsNote =
        lat !== null && lng !== null
          ? `User GPS coordinates: ${lat.toFixed(4)}, ${lng.toFixed(4)}`
          : `User neighborhood focus: ${neighborhood || destination}`;

      const prompt = `Suggest 4 real, authentic, affordable places to eat right now within a 5–15 minute walk.
Respond in ${languageLabel}.
City/Destination: ${destination}
${gpsNote}
Strict Budget Ceiling per visit: ${remainingFoodRub} RUB (every recommended spot's estimatedCostRub MUST be <= ${remainingFoodRub} RUB).

Return 4 varied spots (street food stalls, neighborhood lokantas, bakeries, local cafes) with:
- name: real spot or authentic local stall name
- neighborhood: district/street name
- walkMinutes: integer 3..15
- distanceLabel: e.g. "350 м" or "0.4 km"
- dishPick: exact signature dish to order
- estimatedCostRub: realistic total price in RUB strictly <= ${remainingFoodRub}
- partnerDiscountPct: 3 or 5 for partner places, or 0 for street stalls
- isStreetFood: boolean
- reason: short 1-sentence reason why locals go there`;

      const response = await generateWithRetry(ai, {
        model: "gemini-4-hydrogen",
        contents: prompt,
        config: {
          systemInstruction:
            "You are Argo's Eat Nearby Radar for Nomad Wallet. Never suggest overpriced tourist traps; keep every estimatedCostRub within the remaining budget ceiling.",
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              places: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    name: { type: Type.STRING },
                    neighborhood: { type: Type.STRING },
                    walkMinutes: { type: Type.INTEGER },
                    distanceLabel: { type: Type.STRING },
                    dishPick: { type: Type.STRING },
                    estimatedCostRub: { type: Type.NUMBER },
                    partnerDiscountPct: { type: Type.INTEGER },
                    isStreetFood: { type: Type.BOOLEAN },
                    reason: { type: Type.STRING },
                  },
                  required: [
                    "name",
                    "neighborhood",
                    "walkMinutes",
                    "distanceLabel",
                    "dishPick",
                    "estimatedCostRub",
                    "partnerDiscountPct",
                    "isStreetFood",
                    "reason",
                  ],
                },
              },
            },
            required: ["places"],
          },
        },
      });

      const text = (response.text ?? "").trim();
      if (!text) {
        return res.status(502).json({ error: "Nearby radar returned empty response." });
      }

      const parsed = JSON.parse(text);
      const places = (Array.isArray(parsed.places) ? parsed.places : [])
        .slice(0, 4)
        .map((p: any, idx: number) => ({
          id: `radar-${Date.now()}-${idx}`,
          name: String(p.name || "Local Spot"),
          neighborhood: String(p.neighborhood || neighborhood || destination),
          walkMinutes: Math.max(2, Math.min(20, Math.round(Number(p.walkMinutes) || 6))),
          distanceLabel: String(p.distanceLabel || "450 м"),
          dishPick: String(p.dishPick || "Local dish"),
          estimatedCostRub: Math.max(
            150,
            Math.min(remainingFoodRub, Math.round(Number(p.estimatedCostRub) || 850))
          ),
          partnerDiscountPct: Number(p.partnerDiscountPct) >= 5 ? 5 : Number(p.partnerDiscountPct) >= 3 ? 3 : 0,
          isStreetFood: Boolean(p.isStreetFood),
          reason: String(p.reason || ""),
        }));

      res.json({ places });
    } catch (err: any) {
      console.error("Nearby radar error:", err);
      const formatted = formatApiError(err, "Failed to load nearby budget places.");
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // 4b. AI Concierge Dynamic Day Replanning Endpoint (V3.0 Nomad Black)
  app.post("/api/trips/replan-day", tripPlanLimiter, async (req, res) => {
    try {
      const body = req.body ?? {};
      const destination = sanitizeText(body.destination, "Стамбул", 80);
      const dayNumber = Math.max(1, Math.min(14, Number(body.dayNumber) || 1));
      const neighborhood = sanitizeText(body.neighborhood, destination, 80);
      const reason = sanitizeText(body.reason, "Пошёл дождь — нужны крытые места", 160);
      const remainingFoodRub = Math.max(
        500,
        Math.min(200_000, Math.round(Number(body.remainingFoodRub) || 4000))
      );
      const travelers = Math.max(1, Math.min(10, Number(body.travelers) || 2));
      const lang = body.lang === "EN" ? "EN" : body.lang === "AR" ? "AR" : "RU";

      const ai = getAiClient();
      const languageLabel =
        lang === "EN" ? "English" : lang === "AR" ? "Arabic" : "Russian";

      const prompt = `Re-plan a single day of travel on the fly as an AI Concierge in ${languageLabel}.
Destination: ${destination}
Day Number: ${dayNumber}
Neighborhood focus: ${neighborhood}
Travelers: ${travelers}
Remaining food budget for today: ${remainingFoodRub} RUB
Change trigger / reason: "${reason}"

Return 3–4 realistic timeline items adapting to "${reason}" (e.g. indoor covered bazaars, historic tea houses, indoor museums, boutique cafes, or nearby dinner spots within budget). Keep total food cost realistic against ${remainingFoodRub} RUB.`;

      const response = await generateWithRetry(ai, {
        model: "gemini-4-hydrogen",
        contents: prompt,
        config: {
          systemInstruction:
            "You are Argo AI Concierge for Nomad Wallet V3.0. Re-route the traveler's day instantly while protecting their budget.",
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              title: { type: Type.STRING },
              neighborhood: { type: Type.STRING },
              items: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    time: { type: Type.STRING },
                    category: { type: Type.STRING },
                    title: { type: Type.STRING },
                    subtitle: { type: Type.STRING },
                    estimatedCostRub: { type: Type.NUMBER },
                    isStreetFood: { type: Type.BOOLEAN },
                    walkOrTransitNote: { type: Type.STRING },
                  },
                  required: [
                    "time",
                    "category",
                    "title",
                    "subtitle",
                    "estimatedCostRub",
                  ],
                },
              },
            },
            required: ["title", "neighborhood", "items"],
          },
        },
      });

      const text = (response.text ?? "").trim();
      if (!text) {
        return res.status(502).json({ error: "AI Concierge returned empty output." });
      }

      const parsed = JSON.parse(text);
      const allowedCategories = new Set(["food", "sight", "transit", "stay"]);

      res.json({
        dayNumber,
        title: String(parsed.title || `Day ${dayNumber}`),
        neighborhood: String(parsed.neighborhood || neighborhood),
        items: (Array.isArray(parsed.items) ? parsed.items : []).map((it: any, idx: number) => ({
          id: `replan-d${dayNumber}-${Date.now()}-${idx}`,
          time: String(it.time || "12:00"),
          category: allowedCategories.has(it.category) ? it.category : "sight",
          title: String(it.title || "Indoor Stop"),
          subtitle: String(it.subtitle || ""),
          estimatedCostRub: Math.max(0, Math.round(Number(it.estimatedCostRub) || 0)),
          isStreetFood: Boolean(it.isStreetFood),
          walkOrTransitNote: it.walkOrTransitNote ? String(it.walkOrTransitNote) : undefined,
        })),
      });
    } catch (err: any) {
      console.error("Replan day error:", err);
      const formatted = formatApiError(err, "Failed to replan day with AI Concierge.");
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // 4c. Dedicated AI Route & Thematic Walking Itinerary Generator
  app.post("/api/trips/generate-routes", tripPlanLimiter, async (req, res) => {
    try {
      const body = req.body ?? {};
      const fromCity = sanitizeText(body.fromCity, "Москва", 80);
      const toDestination = sanitizeText(body.toDestination, "Стамбул", 80);
      const safeNights = Math.max(1, Math.min(14, Number(body.nights) || 5));
      const dayCount = Math.min(safeNights, 7);
      const safeTravelers = Math.max(1, Math.min(10, Number(body.travelers) || 2));
      const childAges = Array.isArray(body.childAges)
        ? body.childAges
            .map((a: any) => Math.max(1, Math.min(17, Math.round(Number(a) || 1))))
            .slice(0, 6)
        : [];
      const safeBudget = Math.max(
        15000,
        Math.min(10_000_000, Number(body.budgetRub) || 180000)
      );
      const foodBudgetRub = Math.max(
        3000,
        Math.round(Number(body.foodBudgetRub) || safeBudget * 0.22)
      );
      const sightsBudgetRub = Math.max(
        2000,
        Math.round(Number(body.sightsBudgetRub) || safeBudget * 0.14)
      );
      const routeTheme = sanitizeText(body.routeTheme, "classic", 32);
      const customFocus = sanitizeText(body.customFocus, "", 160);
      const lang = body.lang === "EN" ? "EN" : body.lang === "AR" ? "AR" : "RU";

      const themeDescriptions: Record<string, string> = {
        classic: "Iconic landmarks, scenic viewpoints, ferries, and balanced local dining.",
        gastro: "Culinary discovery: morning bakeries, street-food alleys, spice bazaars, and authentic lokantas.",
        family: "Family-friendly pacing with interactive museums, parks, gentle walks, and kid-approved dining.",
        hidden: "Nomad Black & hidden gems: secret courtyards, artisan workshops, private sunset spots, and chef tables.",
        night: "Evening promenades, sunset cruises, illuminated monuments, and night food markets.",
      };

      const themeDesc = themeDescriptions[routeTheme] || themeDescriptions.classic;
      const languageLabel =
        lang === "EN" ? "English" : lang === "AR" ? "Arabic" : "Russian";
      const childrenNote =
        childAges.length > 0
          ? `Children in group (ages: ${childAges.join(", ")}) — ensure safe walking routes and age-appropriate stops.`
          : "Adults group.";

      const ai = getAiClient();
      const prompt = `Generate a detailed multi-day route itinerary and 3 thematic walking routes in ${languageLabel}.
Origin: ${fromCity}
Destination: ${toDestination}
Days to generate: ${dayCount} (out of ${safeNights} nights)
Travelers: ${safeTravelers} (${childrenNote})
Route Theme: ${routeTheme} (${themeDesc})
${customFocus ? `User's special route request: "${customFocus}"` : ""}
Available Food Envelope: ${foodBudgetRub} RUB
Available Sights & Transit Envelope: ${sightsBudgetRub} RUB

Rules:
1. Build ${dayCount} structured days (Day 1 to Day ${dayCount}) with 3–4 realistic timed stops per day (food, sight, transit).
2. Include authentic neighborhoods, specific transit/walking notes (e.g. "12 мин пешком" or "Паром 20 мин"), and realistic RUB cost estimates aligned with the food and sights envelopes.
3. Also generate 3 distinct walking/thematic routes (gastroTours) in ${toDestination} with exact distanceKm (e.g. "3.2 км"), durationMin, stopsSummary, and costPerPersonRub.`;

      const response = await generateWithRetry(ai, {
        model: "gemini-4-hydrogen",
        contents: prompt,
        config: {
          systemInstruction:
            "You are Argo, the route architect for Nomad Wallet. Return strictly structured JSON matching the requested schema. All prices must be realistic in RUB.",
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              days: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    dayNumber: { type: Type.INTEGER },
                    title: { type: Type.STRING },
                    neighborhood: { type: Type.STRING },
                    items: {
                      type: Type.ARRAY,
                      items: {
                        type: Type.OBJECT,
                        properties: {
                          time: { type: Type.STRING },
                          category: { type: Type.STRING },
                          title: { type: Type.STRING },
                          subtitle: { type: Type.STRING },
                          estimatedCostRub: { type: Type.NUMBER },
                          isStreetFood: { type: Type.BOOLEAN },
                          walkOrTransitNote: { type: Type.STRING },
                        },
                        required: [
                          "time",
                          "category",
                          "title",
                          "subtitle",
                          "estimatedCostRub",
                        ],
                      },
                    },
                  },
                  required: ["dayNumber", "title", "neighborhood", "items"],
                },
              },
              gastroTours: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    title: { type: Type.STRING },
                    stopsSummary: { type: Type.STRING },
                    distanceKm: { type: Type.STRING },
                    durationMin: { type: Type.INTEGER },
                    costPerPersonRub: { type: Type.NUMBER },
                  },
                  required: [
                    "title",
                    "stopsSummary",
                    "distanceKm",
                    "durationMin",
                    "costPerPersonRub",
                  ],
                },
              },
            },
            required: ["days", "gastroTours"],
          },
        },
      });

      const text = (response.text ?? "").trim();
      if (!text) {
        return res.status(502).json({ error: "Route generator returned empty output." });
      }

      const parsed = parseGeminiJson(text);
      const allowedCategories = new Set(["food", "sight", "transit", "stay"]);

      const days = (Array.isArray(parsed.days) ? parsed.days : []).map(
        (d: any, dayIdx: number) => ({
          dayNumber: Number(d.dayNumber) || dayIdx + 1,
          title: String(d.title || `Day ${dayIdx + 1}`),
          neighborhood: String(d.neighborhood || toDestination),
          items: (Array.isArray(d.items) ? d.items : []).map((it: any, idx: number) => ({
            id: `route-d${dayIdx + 1}-${Date.now()}-${idx}`,
            time: String(it.time || "10:00"),
            category: allowedCategories.has(it.category) ? it.category : "sight",
            title: String(it.title || "Local Stop"),
            subtitle: String(it.subtitle || ""),
            estimatedCostRub: Math.max(0, Math.round(Number(it.estimatedCostRub) || 0)),
            isStreetFood: Boolean(it.isStreetFood),
            walkOrTransitNote: it.walkOrTransitNote
              ? String(it.walkOrTransitNote)
              : undefined,
          })),
        })
      );

      const gastroTours = (Array.isArray(parsed.gastroTours) ? parsed.gastroTours : []).map(
        (gt: any, idx: number) => ({
          id: `route-gt-${Date.now()}-${idx}`,
          title: String(gt.title || "Curated City Route"),
          stopsSummary: String(gt.stopsSummary || ""),
          distanceKm: String(gt.distanceKm || "2.5 km"),
          durationMin: Math.max(25, Math.round(Number(gt.durationMin) || 60)),
          costPerPersonRub: Math.max(0, Math.round(Number(gt.costPerPersonRub) || 1200)),
        })
      );

      res.json({ days, gastroTours });
    } catch (err: any) {
      console.error("Generate routes error:", err);
      const formatted = formatApiError(err, "Failed to generate trip routes.");
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // 5. Protected Cloud SQL (PostgreSQL) FinTech Core Routes
  app.get("/api/wallet/state", requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.user!.uid;
      const email = req.user!.email || `${uid}@nomadwallet.app`;
      const name = typeof req.user!.name === "string" ? req.user!.name : null;
      const state = await getWalletStateForUser(uid, email, name);
      res.json(state);
    } catch (err: any) {
      console.error("Wallet state fetch error:", err);
      res.status(500).json({ error: err?.message || "Failed to load wallet state." });
    }
  });

  app.put("/api/wallet/trip", requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.user!.uid;
      const email = req.user!.email || `${uid}@nomadwallet.app`;
      const plan = req.body?.plan;
      if (!plan || !plan.toDestination || !plan.envelopes) {
        return res.status(400).json({ error: "Invalid trip plan payload." });
      }
      await getWalletStateForUser(uid, email);
      await saveTripForUserSql(uid, plan);
      res.json({ ok: true });
    } catch (err: any) {
      console.error("Save trip error:", err);
      res.status(500).json({ error: err?.message || "Failed to save trip plan." });
    }
  });

  app.post("/api/wallet/tier", requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.user!.uid;
      const email = req.user!.email || `${uid}@nomadwallet.app`;
      const tier = req.body?.tier;
      if (tier !== "free" && tier !== "trip_pass" && tier !== "pro") {
        return res.status(400).json({ error: "Invalid subscription tier." });
      }
      await getWalletStateForUser(uid, email);
      const updated = await updateUserTierSql(uid, tier);
      res.json({ activeTier: updated?.activeTier || tier });
    } catch (err: any) {
      console.error("Update tier error:", err);
      res.status(500).json({ error: err?.message || "Failed to update tier." });
    }
  });

  app.post("/api/wallet/packs/unlock", requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.user!.uid;
      const email = req.user!.email || `${uid}@nomadwallet.app`;
      const packId = sanitizeText(req.body?.packId, "", 80);
      const pack = SECRET_GASTRO_PACKS.find((p) => p.id === packId);
      if (!pack) {
        return res.status(404).json({ error: "Gastro pack not found." });
      }
      await getWalletStateForUser(uid, email);
      const result = await unlockGastroPackSql(uid, pack.id, pack.unlockMilesCost);
      res.json(result);
    } catch (err: any) {
      console.error("Unlock pack error:", err);
      const msg = err?.message || "Failed to unlock gastro pack.";
      res.status(msg.includes("Insufficient") ? 400 : 500).json({ error: msg });
    }
  });

  app.post("/api/wallet/miles", requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.user!.uid;
      const email = req.user!.email || `${uid}@nomadwallet.app`;
      const delta = Math.max(0, Math.min(50000, Math.round(Number(req.body?.delta) || 0)));
      const reason = sanitizeText(req.body?.reason, "Verified scan", 140);
      const sourceType = sanitizeText(req.body?.sourceType, "receipt", 32);
      const amountRub = Math.max(0, Math.round(Number(req.body?.amountRub) || 0));

      await getWalletStateForUser(uid, email);
      const result = await creditMilesSql(uid, {
        delta,
        reason,
        sourceType,
        amountRub,
      });
      res.json(result);
    } catch (err: any) {
      console.error("Credit miles error:", err);
      res.status(500).json({ error: err?.message || "Failed to credit miles." });
    }
  });

  // Ensure unmatched /api/* routes and API errors always return strict JSON (never HTML)
  app.use("/api", (_req, res) => {
    res.status(404).json({ error: "API route not found." });
  });

  app.use(
    "/api",
    (
      err: any,
      _req: express.Request,
      res: express.Response,
      _next: express.NextFunction
    ) => {
      console.error("Unhandled API error:", err);
      const status = Number(err?.status) || 500;
      res.status(status).json({ error: err?.message || "Internal API error." });
    }
  );

  return app;
}
