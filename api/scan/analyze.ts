import crypto from "crypto";
import type { IncomingMessage, ServerResponse } from "http";
import { GoogleGenAI, ThinkingLevel, Type } from "@google/genai";

const ALLOWED_IMAGE_MIME_TYPES = new Set([
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
  "image/heic",
  "image/heif",
]);

const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const usedReceiptHashes = new Set<string>();

const FALLBACK_FX_RATES: Record<string, number> = {
  RUB: 1,
  USD: 1 / 90.5,
  EUR: 1 / 98.2,
  AED: 1 / 24.64,
  SAR: 1 / 24.13,
  TRY: 1 / 2.65,
  THB: 1 / 2.65,
  IDR: 175,
  GEL: 1 / 33.1,
};

const CITY_COORDS: Array<{ keys: string[]; lat: number; lng: number }> = [
  { keys: ["svo", "moscow", "москва"], lat: 55.7558, lng: 37.6173 },
  { keys: ["led", "petersburg", "петербург"], lat: 59.9311, lng: 30.3609 },
  { keys: ["aer", "sochi", "сочи"], lat: 43.5855, lng: 39.7231 },
  { keys: ["kzn", "kazan", "казань"], lat: 55.7961, lng: 49.1064 },
  { keys: ["yekaterinburg", "екатеринбург"], lat: 56.8389, lng: 60.6057 },
  { keys: ["ist", "istanbul", "стамбул"], lat: 41.0082, lng: 28.9784 },
  { keys: ["ayt", "antalya", "анталья"], lat: 36.8969, lng: 30.7133 },
  { keys: ["bjv", "bodrum", "бодрум"], lat: 37.0344, lng: 27.4305 },
  { keys: ["dxb", "dubai", "дубай"], lat: 25.2048, lng: 55.2708 },
  { keys: ["auh", "abu dhabi", "абу-даби"], lat: 24.4539, lng: 54.3773 },
  { keys: ["ruh", "riyadh", "эр-рияд"], lat: 24.7136, lng: 46.6753 },
  { keys: ["doh", "doha", "доха"], lat: 25.2854, lng: 51.531 },
  { keys: ["bkk", "bangkok", "бангкок"], lat: 13.7563, lng: 100.5018 },
  { keys: ["hkt", "phuket", "пхукет"], lat: 7.8804, lng: 98.3923 },
  { keys: ["dps", "bali", "бали"], lat: -8.65, lng: 115.2167 },
  { keys: ["tbs", "tbilisi", "тбилиси"], lat: 41.7151, lng: 44.8271 },
  { keys: ["evn", "yerevan", "ереван"], lat: 40.1792, lng: 44.4991 },
  { keys: ["gyd", "baku", "баку"], lat: 40.4093, lng: 49.8671 },
  { keys: ["cai", "cairo", "каир"], lat: 30.0444, lng: 31.2357 },
  { keys: ["fco", "rome", "рим"], lat: 41.9028, lng: 12.4964 },
  { keys: ["cdg", "paris", "париж"], lat: 48.8566, lng: 2.3522 },
  { keys: ["bcn", "barcelona", "барселона"], lat: 41.3874, lng: 2.1686 },
  { keys: ["tyo", "hnd", "tokyo", "токио"], lat: 35.6762, lng: 139.6503 },
];

function resolveCityCoords(label: string): { lat: number; lng: number } | null {
  const q = label.toLowerCase();
  const hit = CITY_COORDS.find((c) => c.keys.some((k) => q.includes(k)));
  return hit ? { lat: hit.lat, lng: hit.lng } : null;
}

function haversineDistanceKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return Math.round(2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
}

function sanitizeText(value: unknown, fallback: string, maxLen = 80): string {
  if (typeof value !== "string") return fallback;
  const cleaned = value.replace(/[\u0000-\u001F\u007F]/g, " ").trim();
  return cleaned ? cleaned.slice(0, maxLen) : fallback;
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

let fxCache: { rates: Record<string, number>; fetchedAtMs: number } | null = null;

async function getQuickFxRates(): Promise<Record<string, number>> {
  if (fxCache && Date.now() - fxCache.fetchedAtMs < 60 * 60 * 1000) {
    return fxCache.rates;
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 800);
  try {
    const r = await fetch("https://open.er-api.com/v6/latest/RUB", {
      signal: controller.signal,
    });
    if (r.ok) {
      const json: any = await r.json();
      const rates = json?.rates || {};
      if (typeof rates.USD === "number" && rates.USD > 0) {
        const merged = { ...FALLBACK_FX_RATES, ...rates, RUB: 1 };
        fxCache = { rates: merged, fetchedAtMs: Date.now() };
        return merged;
      }
    }
  } catch {
    // Use fallback rates
  } finally {
    clearTimeout(timer);
  }
  return FALLBACK_FX_RATES;
}

async function readJsonBody(
  req: IncomingMessage & { body?: unknown }
): Promise<Record<string, any>> {
  if (req.body && typeof req.body === "object") {
    return req.body as Record<string, any>;
  }
  if (typeof req.body === "string") {
    return JSON.parse(req.body || "{}");
  }
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(typeof chunk === "string" ? Buffer.from(chunk) : chunk);
  }
  const raw = Buffer.concat(chunks).toString("utf8").trim();
  return raw ? JSON.parse(raw) : {};
}

async function generateWithRetry(
  ai: GoogleGenAI,
  params: Parameters<GoogleGenAI["models"]["generateContent"]>[0],
  maxAttempts = 2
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
      await new Promise((resolve) => setTimeout(resolve, 450 * attempt));
    }
  }
  throw lastError;
}

export default async function handler(
  req: IncomingMessage & { body?: unknown },
  res: ServerResponse
): Promise<void> {
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");

  if (req.method === "OPTIONS") {
    res.statusCode = 204;
    res.end();
    return;
  }

  if (req.method !== "POST") {
    res.statusCode = 405;
    res.end(JSON.stringify({ error: "Method not allowed. Use POST." }));
    return;
  }

  try {
    const body = await readJsonBody(req);
    const mode = body.mode === "streetfood" ? "streetfood" : "receipt";
    const rawImageBase64 =
      typeof body.imageBase64 === "string"
        ? body.imageBase64.replace(/^data:[^;]+;base64,/i, "").replace(/\s+/g, "")
        : "";
    const rawMimeRaw =
      typeof body.mimeType === "string" ? body.mimeType.toLowerCase().trim() : "image/jpeg";
    const rawMime =
      !rawMimeRaw || rawMimeRaw === "application/octet-stream" ? "image/jpeg" : rawMimeRaw;
    const destinationHint = sanitizeText(body.destinationHint, "Istanbul", 80);
    const manualPriceRub = Math.max(0, Math.min(1_000_000, Number(body.manualPriceRub) || 0));
    const manualLocation = sanitizeText(body.manualLocation, "", 120);
    const gpsLat =
      typeof body.gpsLat === "number" &&
      Number.isFinite(body.gpsLat) &&
      body.gpsLat >= -90 &&
      body.gpsLat <= 90
        ? body.gpsLat
        : null;
    const gpsLng =
      typeof body.gpsLng === "number" &&
      Number.isFinite(body.gpsLng) &&
      body.gpsLng >= -180 &&
      body.gpsLng <= 180
        ? body.gpsLng
        : null;
    const lang = body.lang === "EN" ? "EN" : body.lang === "AR" ? "AR" : "RU";

    if (!rawImageBase64) {
      res.statusCode = 400;
      res.end(JSON.stringify({ error: "Image payload is required for scanning." }));
      return;
    }

    if (!ALLOWED_IMAGE_MIME_TYPES.has(rawMime)) {
      res.statusCode = 400;
      res.end(
        JSON.stringify({
          error: "Unsupported image format. Please upload JPEG, PNG, or WebP.",
        })
      );
      return;
    }

    const mimeType = rawMime === "image/jpg" ? "image/jpeg" : rawMime;
    const estimatedBytes = Math.ceil((rawImageBase64.length * 3) / 4);
    if (estimatedBytes > MAX_IMAGE_BYTES) {
      res.statusCode = 413;
      res.end(JSON.stringify({ error: "Image exceeds maximum allowed size of 10 MB." }));
      return;
    }

    if (!/^[A-Za-z0-9+/=]+$/.test(rawImageBase64)) {
      res.statusCode = 400;
      res.end(JSON.stringify({ error: "Invalid base64 image encoding." }));
      return;
    }

    const imageHash = crypto
      .createHash("sha256")
      .update(Buffer.from(rawImageBase64, "base64"))
      .digest("hex");

    if (usedReceiptHashes.has(imageHash)) {
      res.statusCode = 409;
      res.end(
        JSON.stringify({
          error:
            lang === "RU"
              ? "Anti-Fraud: повторное фото отклонено. Этот чек или блюдо уже сканировались."
              : "Anti-Fraud: Duplicate photo rejected.",
          code: "DUPLICATE_PHOTO",
          imageHash,
        })
      );
      return;
    }

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      res.statusCode = 500;
      res.end(JSON.stringify({ error: "GEMINI_API_KEY is not configured in server environment." }));
      return;
    }

    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { "User-Agent": "aistudio-build" } },
    });

    const rates = await getQuickFxRates();
    const languageLabel = lang === "EN" ? "English" : lang === "AR" ? "Arabic" : "Russian";
    const isStreetFood = mode === "streetfood";

    const prompt = isStreetFood
      ? `Analyze this street-food / restaurant dish / stall photo taken in ${destinationHint}.
Respond in ${languageLabel}.
Identify the dish or food item shown, give its authentic local name, suggest a stall/venue label (use "${manualLocation || ""}" if provided), set legalEntity to "Уличная торговля (без юрлица)", list visible dishes as items with prices, estimate price in RUB unless manualPriceRub=${manualPriceRub || 0} > 0, and pick category "food".`
      : `You are an OCR receipt scanner (destination context: ${destinationHint}).
Respond in ${languageLabel}.
Live FX rates (units per 1 RUB): USD=${rates.USD}, EUR=${rates.EUR}, AED=${rates.AED}, TRY=${rates.TRY}, THB=${rates.THB}, GEL=${rates.GEL}.
Carefully read the receipt (including Russian thermal receipts with ИТОГ / ИНН and international receipts). Extract:
- venue: business/shop name
- legalEntity: legal company name / АО / ООО / ИНН / Tax ID if printed
- city: city printed on the receipt if visible, else "${destinationHint}"
- localAmountLabel: total with original currency symbol/code
- estimatedRub: numeric total in RUB (if already in RUB use ИТОГ directly, else convert with FX rates)
- category: one of "food", "transitAndSights", "stay", "transport"
- dishOrNote: concise 1-line summary
- items: array of { name, price }.`;

    const response = await generateWithRetry(ai, {
      model: "gemini-4-hydrogen",
      contents: {
        parts: [
          { inlineData: { mimeType, data: rawImageBase64 } },
          { text: prompt },
        ],
      },
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            venue: { type: Type.STRING },
            legalEntity: { type: Type.STRING },
            dishOrNote: { type: Type.STRING },
            city: { type: Type.STRING },
            localAmountLabel: { type: Type.STRING },
            estimatedRub: { type: Type.NUMBER },
            category: { type: Type.STRING },
            items: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  name: { type: Type.STRING },
                  price: { type: Type.STRING },
                },
                required: ["name", "price"],
              },
            },
          },
          required: [
            "venue",
            "legalEntity",
            "dishOrNote",
            "city",
            "localAmountLabel",
            "estimatedRub",
            "category",
            "items",
          ],
        },
      },
    });

    const text = (response.text ?? "").trim();
    if (!text) {
      res.statusCode = 502;
      res.end(JSON.stringify({ error: "Vision model returned empty output." }));
      return;
    }

    const parsed = parseGeminiJson<Record<string, any>>(text);
    const userPrice = Number(manualPriceRub) > 0 ? Math.round(Number(manualPriceRub)) : 0;
    const amountRub =
      userPrice > 0 ? userPrice : Math.max(1, Math.round(Number(parsed.estimatedRub) || 950));

    const targetCoords =
      resolveCityCoords(String(parsed.city || "")) || resolveCityCoords(destinationHint);
    let gpsDistanceKm: number | undefined;
    let antiFraudStatus: "verified" | "gps_mismatch" | "no_gps" = "no_gps";

    if (gpsLat !== null && gpsLng !== null) {
      if (targetCoords) {
        gpsDistanceKm = haversineDistanceKm(gpsLat, gpsLng, targetCoords.lat, targetCoords.lng);
        antiFraudStatus = gpsDistanceKm <= 160 ? "verified" : "gps_mismatch";
      } else {
        gpsDistanceKm = 0;
        antiFraudStatus = "verified";
      }
    }

    let milesFromAmount = Math.max(15, Math.round(amountRub * 0.05));
    let scoutBonus = isStreetFood ? 100 : 50;
    if (antiFraudStatus === "gps_mismatch") {
      milesFromAmount = Math.max(5, Math.round(amountRub * 0.01));
      scoutBonus = 0;
    } else if (antiFraudStatus === "no_gps") {
      scoutBonus = isStreetFood ? 20 : 15;
    }

    usedReceiptHashes.add(imageHash);
    const validCats = new Set(["food", "transitAndSights", "stay", "transport"]);
    const category = isStreetFood
      ? "food"
      : validCats.has(parsed.category)
      ? parsed.category
      : "food";

    res.statusCode = 200;
    res.end(
      JSON.stringify({
        mode: isStreetFood ? "streetfood" : "receipt",
        venue:
          manualLocation?.trim() ||
          String(parsed.venue || (isStreetFood ? "Стритфуд-точка" : "Локальное заведение")),
        legalEntity: String(
          parsed.legalEntity || (isStreetFood ? "Уличная точка (GPS)" : "Локальный мерчант")
        ),
        dishOrNote: String(parsed.dishOrNote || "Верифицированная покупка"),
        city: String(parsed.city || destinationHint),
        localAmountLabel:
          userPrice > 0
            ? `${userPrice.toString().replace(/\B(?=(\d{3})+(?!\d))/g, " ")} ₽`
            : String(parsed.localAmountLabel || `${amountRub} ₽`),
        amountRub,
        category,
        items:
          Array.isArray(parsed.items) && parsed.items.length > 0
            ? parsed.items.slice(0, 8)
            : [
                {
                  name: String(parsed.dishOrNote || "Заказ"),
                  price: String(parsed.localAmountLabel || `${amountRub} ₽`),
                },
              ],
        milesFromAmount,
        scoutBonus,
        totalMiles: milesFromAmount + scoutBonus,
        imageHash,
        gpsDistanceKm,
        antiFraudStatus,
      })
    );
  } catch (err: any) {
    console.error("Serverless /api/scan/analyze failure:", err);
    const status = Number(err?.status) || 500;
    res.statusCode = status >= 400 && status < 600 ? status : 500;
    res.end(
      JSON.stringify({
        error: err?.message || "Failed to analyze photo with Vision AI.",
      })
    );
  }
}
