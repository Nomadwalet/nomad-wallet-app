import crypto from "crypto";
import { GoogleGenAI, ThinkingLevel, Type } from "@google/genai";
import { haversineDistanceKm, resolveCityCoords } from "../data/catalog.ts";
import { getServerFxRates } from "./fx.ts";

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

function formatScanApiError(err: any, fallback: string): { status: number; message: string } {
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

export async function runScanAnalyze(
  rawBody: Record<string, any>
): Promise<{ status: number; payload: Record<string, any> }> {
  try {
    const body = rawBody ?? {};
    const mode = body.mode === "streetfood" ? "streetfood" : "receipt";
    const rawImageBase64 =
      typeof body.imageBase64 === "string"
        ? body.imageBase64.replace(/^data:[^;]+;base64,/i, "").replace(/\s+/g, "")
        : "";
    const rawMimeRaw =
      typeof body.mimeType === "string"
        ? body.mimeType.toLowerCase().trim()
        : "image/jpeg";
    const rawMime =
      !rawMimeRaw || rawMimeRaw === "application/octet-stream"
        ? "image/jpeg"
        : rawMimeRaw;
    const destinationHint = sanitizeText(body.destinationHint, "Istanbul", 80);
    const manualPriceRub = Math.max(
      0,
      Math.min(1_000_000, Number(body.manualPriceRub) || 0)
    );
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
      return { status: 400, payload: { error: "Image payload is required for scanning." } };
    }

    if (!ALLOWED_IMAGE_MIME_TYPES.has(rawMime)) {
      return {
        status: 400,
        payload: { error: "Unsupported image format. Please upload JPEG, PNG, or WebP." },
      };
    }
    const mimeType = rawMime === "image/jpg" ? "image/jpeg" : rawMime;

    const estimatedBytes = Math.ceil((rawImageBase64.length * 3) / 4);
    if (estimatedBytes > MAX_IMAGE_BYTES) {
      return {
        status: 413,
        payload: { error: "Image exceeds maximum allowed size of 10 MB." },
      };
    }

    if (!/^[A-Za-z0-9+/=]+$/.test(rawImageBase64)) {
      return { status: 400, payload: { error: "Invalid base64 image encoding." } };
    }

    // 1) SHA-256 Anti-Fraud Duplicate Photo Check
    const imageHash = crypto
      .createHash("sha256")
      .update(Buffer.from(rawImageBase64, "base64"))
      .digest("hex");

    if (usedReceiptHashes.has(imageHash)) {
      return {
        status: 409,
        payload: {
          error:
            lang === "RU"
              ? "Anti-Fraud: повторное фото отклонено. Этот чек или блюдо уже сканировались — повторное начисление миль заблокировано."
              : "Anti-Fraud: Duplicate photo rejected. This receipt/dish has already been scanned for miles.",
          code: "DUPLICATE_PHOTO",
          imageHash,
        },
      };
    }

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return {
        status: 500,
        payload: { error: "GEMINI_API_KEY is not configured in server environment." },
      };
    }

    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          "User-Agent": "aistudio-build",
        },
      },
    });

    const fxSnapshot = await getServerFxRates();
    const rates = fxSnapshot.ratesPerRub;
    const languageLabel =
      lang === "EN" ? "English" : lang === "AR" ? "Arabic" : "Russian";

    const isStreetFood = mode === "streetfood";
    const prompt = isStreetFood
      ? `Analyze this street-food / restaurant dish / stall photo taken in ${destinationHint}.
Respond in ${languageLabel}.
Identify the dish or food item shown, give its authentic local name if recognizable, suggest a realistic local stall/venue label (use "${manualLocation || ""}" if provided), set legalEntity to "Уличная торговля (без юрлица)" or stall license if visible, list visible dishes/sides as items with estimated local prices, estimate the price in Russian Rubles (RUB) unless manualPriceRub=${manualPriceRub || 0} is > 0 (in which case respect ${manualPriceRub} RUB), and pick envelope category "food".`
      : `You are an OCR receipt scanner for travelers (destination context: ${destinationHint}).
Respond in ${languageLabel}.
Live FX rates (units per 1 RUB): USD=${rates.USD}, EUR=${rates.EUR}, AED=${rates.AED}, TRY=${rates.TRY}, THB=${rates.THB}, GEL=${rates.GEL}.
Carefully read the receipt or bill photo (including Russian thermal receipts with ИТОГ / БЕЗНАЛИЧНЫМИ / ИНН as well as international receipts). Extract:
- venue: business/restaurant/shop name (e.g. "Гипермаркет Магнит", "Karakoy Lokantasi")
- legalEntity: legal company name, АО/ООО/Ltd./LLC/Şti. and Tax ID / ИНН if visible on the receipt
- city: actual city/address printed on the receipt if visible, else "${destinationHint}"
- localAmountLabel: exact total with original currency symbol/code (e.g. "54.99 ₽", "850 TRY", "24.50 EUR")
- estimatedRub: exact numeric total in Russian Rubles (RUB) — if the receipt is already in RUB, use the printed ИТОГ amount directly (rounded to integer); if foreign currency, convert using the live FX rates above
- category: one of "food", "transitAndSights", "stay", "transport"
- dishOrNote: concise 1-line summary of the purchase
- items: array of line items with { name, price }.`;

    const response = await generateWithRetry(
      ai,
      {
        model: "gemini-4-hydrogen",
        contents: {
          parts: [
            {
              inlineData: {
                mimeType,
                data: rawImageBase64,
              },
            },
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
      },
      2
    );

    const text = (response.text ?? "").trim();
    if (!text) {
      return { status: 502, payload: { error: "Vision model returned empty output." } };
    }

    let parsed: Record<string, any>;
    try {
      parsed = parseGeminiJson(text);
    } catch {
      return {
        status: 502,
        payload: {
          error:
            lang === "RU"
              ? "Модель распознавания вернула некорректный JSON. Попробуйте ещё раз."
              : "Vision model returned malformed JSON. Please retry.",
        },
      };
    }

    const userPrice = Number(manualPriceRub) > 0 ? Math.round(Number(manualPriceRub)) : 0;
    const amountRub =
      userPrice > 0
        ? userPrice
        : Math.max(1, Math.round(Number(parsed.estimatedRub) || 950));

    // 2) GPS Geofence Verification against destination city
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

    const totalMiles = milesFromAmount + scoutBonus;
    usedReceiptHashes.add(imageHash);

    const validCats = new Set(["food", "transitAndSights", "stay", "transport"]);
    const category = isStreetFood
      ? "food"
      : validCats.has(parsed.category)
      ? parsed.category
      : "food";

    return {
      status: 200,
      payload: {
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
        totalMiles,
        imageHash,
        gpsDistanceKm,
        antiFraudStatus,
      },
    };
  } catch (err: any) {
    console.error("Scan analyze error:", err);
    const formatted = formatScanApiError(err, "Failed to analyze photo with Vision AI.");
    return { status: formatted.status, payload: { error: formatted.message } };
  }
}
