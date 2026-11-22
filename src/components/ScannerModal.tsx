import React, { useRef, useState } from "react";
import {
  AlertTriangle,
  Building2,
  Camera,
  CheckCircle2,
  Fingerprint,
  MapPin,
  Receipt,
  ShieldCheck,
  Upload,
  UtensilsCrossed,
  X,
} from "lucide-react";
import { AppLang, CurrencyCode, ScannedEntry } from "../types/travel";
import {
  convertToRub,
  formatLocalEquivalent,
  formatMoneyFromRub,
} from "../utils/currency";

interface ScannerModalProps {
  isOpen: boolean;
  initialMode: "receipt" | "streetfood";
  destinationHint: string;
  lang: AppLang;
  currency: CurrencyCode;
  existingHashes?: string[];
  onClose: () => void;
  onSaveScannedEntry: (entry: ScannedEntry) => void;
}

async function computeBase64Sha256(base64Data: string): Promise<string> {
  const binaryString = atob(base64Data.replace(/\s+/g, ""));
  const bytes = new Uint8Array(binaryString.length);
  for (let i = 0; i < binaryString.length; i++) {
    bytes[i] = binaryString.charCodeAt(i);
  }
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("File read failed"));
    reader.readAsDataURL(file);
  });
}

async function compressViaCanvas(
  file: File,
  maxSide: number,
  quality: number
): Promise<{ dataUrl: string; base64Data: string; mimeType: string } | null> {
  let objectUrl: string | null = null;
  let bitmap: ImageBitmap | null = null;
  try {
    let source: CanvasImageSource;
    let srcW = 0;
    let srcH = 0;

    if (typeof createImageBitmap === "function") {
      try {
        bitmap = await createImageBitmap(file);
        source = bitmap;
        srcW = bitmap.width;
        srcH = bitmap.height;
      } catch {
        bitmap = null;
      }
    }

    if (!bitmap) {
      objectUrl = URL.createObjectURL(file);
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error("Image decode failed"));
        el.src = objectUrl!;
      });
      source = img;
      srcW = img.naturalWidth || img.width;
      srcH = img.naturalHeight || img.height;
    }

    const scale = Math.min(1, maxSide / Math.max(srcW || 1, srcH || 1));
    const targetW = Math.max(1, Math.round((srcW || maxSide) * scale));
    const targetH = Math.max(1, Math.round((srcH || maxSide) * scale));

    const canvas = document.createElement("canvas");
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;

    ctx.drawImage(source!, 0, 0, targetW, targetH);
    const jpegDataUrl = canvas.toDataURL("image/jpeg", quality);
    const [, base64Data = ""] = jpegDataUrl.split(",");
    if (!base64Data) return null;

    return {
      dataUrl: jpegDataUrl,
      base64Data,
      mimeType: "image/jpeg",
    };
  } catch {
    return null;
  } finally {
    if (bitmap && typeof bitmap.close === "function") {
      bitmap.close();
    }
    if (objectUrl) {
      URL.revokeObjectURL(objectUrl);
    }
  }
}

async function prepareScanImage(
  file: File,
  isRu: boolean
): Promise<{ dataUrl: string; base64Data: string; mimeType: string }> {
  const rawMime = (file.type || "").toLowerCase().trim();
  const isAlreadySupported =
    rawMime === "image/jpeg" ||
    rawMime === "image/jpg" ||
    rawMime === "image/png" ||
    rawMime === "image/webp";

  // Small already-supported files can go straight through without re-encoding
  if (file.size <= 240_000 && isAlreadySupported) {
    const rawDataUrl = await readFileAsDataUrl(file);
    const [, base64Data = ""] = rawDataUrl.split(",");
    return {
      dataUrl: rawDataUrl,
      base64Data,
      mimeType: rawMime === "image/jpg" ? "image/jpeg" : rawMime,
    };
  }

  // First pass: crisp 1152px JPEG 0.78 (typically 80–200 KB)
  const compressed =
    (await compressViaCanvas(file, 1152, 0.78)) ||
    (await compressViaCanvas(file, 960, 0.72));

  if (compressed && compressed.base64Data.length <= 3_500_000) {
    return compressed;
  }

  // Fallback to raw file only if safely below Vercel's 4.5 MB serverless request cap
  if (file.size <= 2_400_000) {
    const rawDataUrl = await readFileAsDataUrl(file);
    const [, base64Data = ""] = rawDataUrl.split(",");
    return {
      dataUrl: rawDataUrl,
      base64Data,
      mimeType: isAlreadySupported
        ? rawMime === "image/jpg"
          ? "image/jpeg"
          : rawMime
        : "image/jpeg",
    };
  }

  throw new Error(
    isRu
      ? "Фото слишком большое и не удалось сжать в браузере. Попробуйте снимок поменьше или скриншот чека."
      : "Photo is too large to upload. Try a smaller photo or screenshot of the receipt."
  );
}

async function safeParseScanResponse(
  response: Response,
  isRu: boolean
): Promise<Record<string, any>> {
  const rawText = await response.text();
  if (!rawText) {
    throw new Error(
      isRu
        ? `Сервер вернул пустой ответ (HTTP ${response.status}).`
        : `Server returned an empty response (HTTP ${response.status}).`
    );
  }

  const trimmed = rawText.trim();
  const looksLikeHtmlOrNotFound =
    trimmed.startsWith("<") || /page could not be found|cannot post|not found/i.test(trimmed);

  if (!trimmed.startsWith("{") && !trimmed.startsWith("[")) {
    if (looksLikeHtmlOrNotFound || response.status === 404) {
      throw new Error(
        isRu
          ? `Эндпоинт /api/scan/analyze не найден (HTTP ${response.status}). Проверьте деплой серверных API-функций и переменную GEMINI_API_KEY.`
          : `Endpoint /api/scan/analyze returned HTTP ${response.status} non-JSON response. Check server API routing and GEMINI_API_KEY.`
      );
    }
    throw new Error(
      isRu
        ? `Ошибка сервера распознавания (HTTP ${response.status}): ${trimmed.slice(0, 120)}`
        : `Vision API error (HTTP ${response.status}): ${trimmed.slice(0, 120)}`
    );
  }

  try {
    const parsed = JSON.parse(trimmed);
    if (!response.ok) {
      throw new Error(parsed?.error || `Vision AI scan failed (HTTP ${response.status})`);
    }
    return parsed;
  } catch (err: any) {
    if (err?.message && !/JSON|Unexpected token/i.test(err.message)) {
      throw err;
    }
    throw new Error(
      isRu
        ? `Ошибка ответа сервера (HTTP ${response.status}): получены некорректные данные.`
        : `Invalid server response (HTTP ${response.status}).`
    );
  }
}

async function fetchScanWithRetry(payload: Record<string, unknown>, isRu: boolean): Promise<Response> {
  const serialized = JSON.stringify(payload);
  let lastError: unknown;

  for (let attempt = 1; attempt <= 2; attempt++) {
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 45_000);
    try {
      const res = await fetch("/api/scan/analyze", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: serialized,
        signal: controller.signal,
      });
      window.clearTimeout(timeoutId);
      return res;
    } catch (err: any) {
      window.clearTimeout(timeoutId);
      lastError = err;
      const isNetworkOrTimeout =
        err?.name === "AbortError" ||
        err?.name === "TypeError" ||
        /failed to fetch|networkerror|load failed/i.test(String(err?.message || ""));
      if (!isNetworkOrTimeout || attempt === 2) {
        if (typeof navigator !== "undefined" && navigator.onLine === false) {
          throw new Error(
            isRu
              ? "Нет подключения к интернету. Проверьте сеть и повторите скан."
              : "You appear to be offline. Reconnect and retry scanning."
          );
        }
        if (err?.name === "AbortError") {
          throw new Error(
            isRu
              ? "Превышено время ожидания ответа от сервера распознавания (45с). Попробуйте ещё раз."
              : "Receipt recognition request timed out after 45s. Please retry."
          );
        }
        throw new Error(
          isRu
            ? "Не удалось связаться с сервером распознавания /api/scan/analyze (сетевой сбой или обрыв соединения). Проверьте интернет/VPN и попробуйте ещё раз."
            : "Could not reach /api/scan/analyze (network connection dropped). Check your connection and retry."
        );
      }
      await new Promise((r) => setTimeout(r, 650));
    }
  }
  throw lastError;
}

export const ScannerModal: React.FC<ScannerModalProps> = ({
  isOpen,
  initialMode,
  destinationHint,
  lang,
  currency,
  existingHashes = [],
  onClose,
  onSaveScannedEntry,
}) => {
  const [mode, setMode] = useState<"receipt" | "streetfood">(initialMode);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [stallPreviewUrl, setStallPreviewUrl] = useState<string | null>(null);
  const [manualPrice, setManualPrice] = useState("");
  const [manualLocation, setManualLocation] = useState("");
  const [gpsCoords, setGpsCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [gpsStatus, setGpsStatus] = useState<string | null>(null);
  const [activeHashPreview, setActiveHashPreview] = useState<string | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [result, setResult] = useState<ScannedEntry | null>(null);

  const cameraInputRef = useRef<HTMLInputElement>(null);
  const galleryInputRef = useRef<HTMLInputElement>(null);
  const stallInputRef = useRef<HTMLInputElement>(null);

  React.useEffect(() => {
    if (isOpen) {
      setMode(initialMode);
      // Silent automatic GPS pre-fetch for Anti-Fraud distance check
      if (navigator.geolocation && !gpsCoords) {
        navigator.geolocation.getCurrentPosition(
          (pos) => {
            const coordsObj = {
              lat: pos.coords.latitude,
              lng: pos.coords.longitude,
            };
            setGpsCoords(coordsObj);
            setGpsStatus(
              `${coordsObj.lat.toFixed(4)}° N, ${coordsObj.lng.toFixed(4)}° E`
            );
          },
          () => {
            // Optional permission: user can still tap Auto-GPS manually
          },
          { timeout: 3500 }
        );
      }
    }
  }, [isOpen, initialMode]);

  if (!isOpen) return null;

  const isRu = lang === "RU";

  const resetState = () => {
    setPreviewUrl(null);
    setStallPreviewUrl(null);
    setResult(null);
    setErrorMsg(null);
    setIsAnalyzing(false);
    setManualPrice("");
    setManualLocation("");
    setActiveHashPreview(null);
  };

  const handleClose = () => {
    resetState();
    onClose();
  };

  const handleLocateGps = (): Promise<{ lat: number; lng: number } | null> => {
    return new Promise((resolve) => {
      if (!navigator.geolocation) {
        setGpsStatus(isRu ? "GPS недоступен" : "GPS unavailable");
        resolve(null);
        return;
      }
      setGpsStatus(isRu ? "Определяем GPS..." : "Locating GPS...");
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          const coordsObj = {
            lat: pos.coords.latitude,
            lng: pos.coords.longitude,
          };
          const label = `${coordsObj.lat.toFixed(4)}° N, ${coordsObj.lng.toFixed(4)}° E`;
          setGpsCoords(coordsObj);
          setGpsStatus(label);
          if (!manualLocation.trim()) {
            setManualLocation(label);
          }
          resolve(coordsObj);
        },
        () => {
          setGpsStatus(
            isRu
              ? "Разрешите геолокацию для Anti-Fraud сверки"
              : "Allow GPS for Anti-Fraud check"
          );
          resolve(null);
        },
        { timeout: 5000 }
      );
    });
  };

  const handleStallPhotoSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(new Error("File read failed"));
        reader.readAsDataURL(file);
      });
      setStallPreviewUrl(dataUrl);
    } catch {
      // Ignore stall photo read error
    } finally {
      e.target.value = "";
    }
  };

  const handleFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const inputEl = e.currentTarget;
    const file = inputEl.files?.[0];
    if (!file) return;

    setErrorMsg(null);
    setResult(null);

    try {
      const { dataUrl, base64Data, mimeType } = await prepareScanImage(file, isRu);
      if (!base64Data) {
        throw new Error(
          isRu ? "Не удалось прочитать изображение." : "Could not read image data."
        );
      }

      setPreviewUrl(dataUrl);

      // 1) Client-side SHA-256 Fingerprint & Duplicate Photo Block
      const localHash = await computeBase64Sha256(base64Data);
      setActiveHashPreview(localHash);

      if (existingHashes.includes(localHash)) {
        setErrorMsg(
          isRu
            ? "Anti-Fraud: Это фото чека/блюда уже сохранено в вашем Гастро-паспорте (совпадение SHA-256). Повторное начисление миль заблокировано."
            : "Anti-Fraud: Duplicate photo detected via SHA-256 fingerprint. Re-scanning identical bills for miles is blocked."
        );
        inputEl.value = "";
        return;
      }

      setIsAnalyzing(true);
      const coordsNow =
        gpsCoords ||
        (await Promise.race([
          handleLocateGps(),
          new Promise<null>((resolve) => setTimeout(() => resolve(null), 1200)),
        ]));
      const numericManual = Number(manualPrice.replace(",", "."));
      const manualPriceRub =
        numericManual > 0 ? Math.round(convertToRub(numericManual, currency)) : 0;

      const response = await fetchScanWithRetry(
        {
          mode,
          imageBase64: base64Data,
          mimeType,
          destinationHint,
          manualPriceRub,
          manualLocation: manualLocation.trim() || gpsStatus || "",
          gpsLat: coordsNow?.lat,
          gpsLng: coordsNow?.lng,
          lang,
        },
        isRu
      );

      const data = await safeParseScanResponse(response, isRu);

      const todayDate = new Date().toLocaleDateString("ru-RU");
      const scanned: ScannedEntry = {
        id: `scan-${Date.now()}`,
        mode: data.mode,
        venue: data.venue,
        legalEntity: data.legalEntity,
        dishOrNote: data.dishOrNote,
        city: data.city || destinationHint,
        localAmountLabel: data.localAmountLabel,
        amountRub: data.amountRub,
        category: data.category,
        items: data.items || [],
        milesFromAmount: data.milesFromAmount,
        scoutBonus: data.scoutBonus,
        totalMiles: data.totalMiles,
        locationLabel: manualLocation.trim() || gpsStatus || data.city || destinationHint,
        imageUrl: dataUrl,
        stallImageUrl: stallPreviewUrl || undefined,
        capturedAtDate: todayDate,
        createdAt: isRu ? `Сегодня · ${todayDate}` : `Today · ${todayDate}`,
        imageHash: data.imageHash || localHash,
        gpsLat: coordsNow?.lat,
        gpsLng: coordsNow?.lng,
        gpsDistanceKm:
          typeof data.gpsDistanceKm === "number" ? data.gpsDistanceKm : undefined,
        antiFraudStatus: data.antiFraudStatus || "no_gps",
      };

      setResult(scanned);
    } catch (err: any) {
      setErrorMsg(
        err?.message ||
          (isRu ? "Не удалось распознать фото. Попробуйте ещё раз." : "Failed to analyze photo.")
      );
    } finally {
      setIsAnalyzing(false);
      inputEl.value = "";
    }
  };

  const handleConfirmSave = () => {
    if (!result) return;
    onSaveScannedEntry(result);
    handleClose();
  };

  return (
    <div
      className="fixed inset-0 bg-black/85 backdrop-blur-md z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="bg-[#111726] border border-slate-800 rounded-3xl w-full max-w-sm p-5 space-y-4 shadow-2xl relative max-h-[92vh] overflow-y-auto">
        <button
          type="button"
          onClick={handleClose}
          aria-label="Close modal"
          className="absolute top-4 right-4 text-slate-400 hover:text-white cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="text-center space-y-1">
          <h3 className="text-sm font-bold text-white">
            {isRu ? "Vision AI · Гастро-паспорт" : "Vision AI · Gastro-Passport"}
          </h3>
          <p className="text-[11px] text-slate-400">
            {isRu
              ? "Оцифровка чека, SHA-256 хеш и сверка GPS против накрутки"
              : "Receipt digitization, SHA-256 digest & GPS anti-fraud verification"}
          </p>
        </div>

        {/* Anti-Fraud Protection Status Strip */}
        <div className="bg-[#0F141F] border border-emerald-500/25 rounded-xl px-3 py-2 flex items-center justify-between gap-2 text-[11px]">
          <div className="flex items-center gap-1.5 text-emerald-300 font-semibold min-w-0">
            <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">
              {isRu ? "Anti-Fraud: SHA-256 + GPS" : "Anti-Fraud Guard Active"}
            </span>
          </div>
          <button
            type="button"
            onClick={() => handleLocateGps()}
            className="text-cyan-400 hover:text-cyan-300 font-mono text-[10px] inline-flex items-center gap-1 shrink-0 cursor-pointer"
          >
            <MapPin className="w-3 h-3" />
            <span>{gpsCoords ? "GPS OK" : isRu ? "Сверить GPS" : "Verify GPS"}</span>
          </button>
        </div>

        {/* Mode Switcher */}
        <div className="grid grid-cols-2 gap-1.5 p-1 bg-[#0A0D14] border border-slate-800 rounded-xl">
          <button
            type="button"
            onClick={() => {
              setMode("receipt");
              setResult(null);
              setErrorMsg(null);
            }}
            className={`py-2 px-2.5 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition cursor-pointer ${
              mode === "receipt"
                ? "bg-gradient-to-r from-cyan-500 to-violet-600 text-slate-950"
                : "text-slate-400 hover:text-white"
            }`}
          >
            <Receipt className="w-3.5 h-3.5" />
            <span>{isRu ? "Чек + Юрлицо" : "Receipt OCR"}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setMode("streetfood");
              setResult(null);
              setErrorMsg(null);
            }}
            className={`py-2 px-2.5 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition cursor-pointer ${
              mode === "streetfood"
                ? "bg-gradient-to-r from-cyan-500 to-violet-600 text-slate-950"
                : "text-slate-400 hover:text-white"
            }`}
          >
            <UtensilsCrossed className="w-3.5 h-3.5" />
            <span>{isRu ? "Стритфуд + GPS" : "Street Food"}</span>
          </button>
        </div>

        {mode === "streetfood" && !result && (
          <div className="bg-[#141A28] border border-slate-800 rounded-xl p-3 space-y-2">
            <div className="grid grid-cols-2 gap-2">
              <input
                type="number"
                min="1"
                step="any"
                value={manualPrice}
                onChange={(e) => setManualPrice(e.target.value)}
                placeholder={`${isRu ? "Цена" : "Price"} (${currency})`}
                className="h-9 px-2.5 rounded-lg bg-[#0A0D14] border border-slate-800 text-xs text-white font-mono focus:outline-none focus:border-cyan-500"
              />
              <button
                type="button"
                onClick={() => handleLocateGps()}
                className="h-9 px-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-cyan-300 font-medium flex items-center justify-center gap-1 cursor-pointer"
              >
                <MapPin className="w-3.5 h-3.5" />
                <span>{isRu ? "Авто-GPS" : "Auto-GPS"}</span>
              </button>
            </div>
            <input
              type="text"
              value={manualLocation}
              onChange={(e) => setManualLocation(e.target.value)}
              placeholder={
                isRu ? "Лоток у парома, рынок..." : "Stall near pier, market..."
              }
              className="w-full h-9 px-2.5 rounded-lg bg-[#0A0D14] border border-slate-800 text-xs text-white focus:outline-none focus:border-cyan-500"
            />
            <div className="flex items-center justify-between gap-2 pt-0.5">
              <button
                type="button"
                onClick={() => stallInputRef.current?.click()}
                className="text-[11px] font-semibold text-cyan-400 hover:text-cyan-300 inline-flex items-center gap-1 cursor-pointer"
              >
                <Camera className="w-3.5 h-3.5" />
                <span>
                  {stallPreviewUrl
                    ? isRu
                      ? "Фото палатки/ценника добавлено"
                      : "Stall/price photo attached"
                    : isRu
                    ? "+ Фото ценника или палатки"
                    : "+ Add stall/price tag photo"}
                </span>
              </button>
              {gpsStatus && (
                <span className="text-[10px] text-emerald-400 font-mono truncate max-w-[130px]">
                  {gpsStatus}
                </span>
              )}
            </div>
          </div>
        )}

        <input
          ref={cameraInputRef}
          type="file"
          accept="image/*"
          capture="environment"
          onChange={handleFileSelected}
          className="hidden"
        />
        <input
          ref={galleryInputRef}
          type="file"
          accept="image/*"
          onChange={handleFileSelected}
          className="hidden"
        />
        <input
          ref={stallInputRef}
          type="file"
          accept="image/*"
          onChange={handleStallPhotoSelected}
          className="hidden"
        />

        {/* Photo Preview */}
        <div className="relative rounded-2xl overflow-hidden border border-slate-700/60 bg-black h-48 flex items-center justify-center">
          {previewUrl ? (
            <img
              src={previewUrl}
              alt="Receipt preview"
              className={`w-full h-full object-cover ${isAnalyzing ? "opacity-75" : ""}`}
            />
          ) : (
            <div className="text-center px-5 space-y-2">
              {mode === "receipt" ? (
                <Receipt className="w-12 h-12 text-slate-700 mx-auto" />
              ) : (
                <UtensilsCrossed className="w-12 h-12 text-slate-700 mx-auto" />
              )}
              <p className="text-[11px] text-slate-500">
                {mode === "receipt"
                  ? isRu
                    ? "Снимите чек для архива Гастро-паспорта"
                    : "Snap receipt for your Gastro-Passport vault"
                  : isRu
                  ? "Сфотографируйте блюдо (и ценник палатки)"
                  : "Snap your street-food dish (and price tag)"}
              </p>
            </div>
          )}

          {isAnalyzing && (
            <div className="absolute inset-x-0 top-1/2 h-1 bg-gradient-to-r from-transparent via-cyan-400 to-transparent shadow-[0_0_15px_#22d3ee] animate-bounce" />
          )}
        </div>

        {isAnalyzing && (
          <div className="text-center py-1">
            <span className="text-xs font-semibold text-cyan-400">
              {isRu
                ? "Проверка SHA-256, сверка GPS и распознавание..."
                : "Checking SHA-256 hash, GPS & Vision OCR..."}
            </span>
          </div>
        )}

        {!isAnalyzing && !result && (
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => cameraInputRef.current?.click()}
              className="bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold py-2.5 px-3 rounded-xl text-xs flex items-center justify-center gap-1.5 transition active:scale-95 shadow-lg shadow-cyan-500/20 cursor-pointer"
            >
              <Camera className="w-4 h-4" />
              <span>{isRu ? "Камера" : "Camera"}</span>
            </button>
            <button
              type="button"
              onClick={() => galleryInputRef.current?.click()}
              className="bg-slate-800 hover:bg-slate-700 text-white font-semibold py-2.5 px-3 rounded-xl text-xs flex items-center justify-center gap-1.5 transition cursor-pointer"
            >
              <Upload className="w-4 h-4" />
              <span>{isRu ? "Галерея" : "Gallery"}</span>
            </button>
          </div>
        )}

        {errorMsg && (
          <div className="rounded-xl bg-rose-500/10 border border-rose-500/40 p-3 text-xs text-rose-300 space-y-1">
            <div className="font-bold flex items-center gap-1.5">
              <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
              <span>{errorMsg}</span>
            </div>
            {activeHashPreview && (
              <div className="text-[10px] font-mono text-rose-300/70 truncate">
                SHA-256: {activeHashPreview.slice(0, 16)}...
              </div>
            )}
          </div>
        )}

        {!isAnalyzing && result && (
          <div className="space-y-3">
            <div className="bg-emerald-500/10 border border-emerald-500/20 rounded-xl p-2.5 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span className="text-xs font-bold text-white truncate">
                    {result.venue}
                  </span>
                </div>
                <div className="text-right shrink-0">
                  <div className="text-xs font-bold text-emerald-400 font-mono tabular-nums">
                    {formatMoneyFromRub(result.amountRub, currency, lang)}
                  </div>
                  <div className="text-[10px] text-slate-400 font-mono tabular-nums">
                    {formatLocalEquivalent(result.amountRub, destinationHint, lang)}
                  </div>
                </div>
              </div>
              {result.legalEntity && (
                <div className="text-[10px] text-slate-400 flex items-center gap-1 pt-1 border-t border-emerald-500/15">
                  <Building2 className="w-3 h-3 text-slate-500 shrink-0" />
                  <span className="truncate">{result.legalEntity}</span>
                </div>
              )}
            </div>

            {/* Anti-Fraud Verdict Card */}
            <div
              className={`rounded-xl px-3 py-2 border text-[11px] space-y-1 ${
                result.antiFraudStatus === "verified"
                  ? "bg-emerald-500/10 border-emerald-500/35 text-emerald-300"
                  : result.antiFraudStatus === "gps_mismatch"
                  ? "bg-amber-500/10 border-amber-500/40 text-amber-200"
                  : "bg-[#141A28] border-slate-700 text-slate-300"
              }`}
            >
              <div className="flex items-center justify-between gap-2 font-semibold">
                <span className="inline-flex items-center gap-1.5">
                  {result.antiFraudStatus === "gps_mismatch" ? (
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                  ) : (
                    <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  )}
                  <span>
                    {result.antiFraudStatus === "verified"
                      ? isRu
                        ? `GPS подтверждён (${result.gpsDistanceKm ?? 0} км от центра)`
                        : `GPS Verified (${result.gpsDistanceKm ?? 0} km)`
                      : result.antiFraudStatus === "gps_mismatch"
                      ? isRu
                        ? `GPS расхождение (${result.gpsDistanceKm} км) · Скаут-бонус заморожен`
                        : `GPS Mismatch (${result.gpsDistanceKm} km) · Scout bonus held`
                      : isRu
                      ? "SHA-256 уникален (без GPS — сниженный бонус)"
                      : "SHA-256 unique (No GPS — reduced bonus)"}
                  </span>
                </span>
              </div>
              {result.imageHash && (
                <div className="text-[10px] font-mono opacity-80 flex items-center gap-1 truncate">
                  <Fingerprint className="w-3 h-3 shrink-0" />
                  <span className="truncate">
                    SHA-256: {result.imageHash.slice(0, 12)}...{result.imageHash.slice(-8)}
                  </span>
                </div>
              )}
            </div>

            {result.items.length > 0 && (
              <div className="bg-[#141A28] border border-slate-800 rounded-xl p-3 space-y-1.5 max-h-32 overflow-y-auto">
                <div className="text-[10px] font-bold text-slate-400 uppercase">
                  {isRu ? "Оцифрованные позиции:" : "Extracted items:"}
                </div>
                {result.items.map((it, idx) => (
                  <div
                    key={idx}
                    className="flex justify-between text-xs py-0.5 border-b border-slate-800/60 last:border-0 gap-2"
                  >
                    <span className="text-slate-300 truncate">{it.name}</span>
                    <span className="text-slate-400 font-medium font-mono shrink-0">
                      {it.price}
                    </span>
                  </div>
                ))}
              </div>
            )}

            <div className="bg-gradient-to-r from-cyan-500/20 via-violet-500/20 to-emerald-500/20 border border-cyan-500/40 rounded-2xl p-3 space-y-1 shadow-lg shadow-cyan-500/10">
              <div className="flex justify-between items-center">
                <span className="text-xs text-slate-300 font-medium">
                  {isRu ? "Ваша награда:" : "Your reward:"}
                </span>
                <span className="text-xs font-black text-cyan-300 font-mono tabular-nums">
                  +{result.totalMiles} Nomad Miles
                </span>
              </div>
              <div className="text-[10px] text-slate-400 flex justify-between pt-0.5 border-t border-slate-700/50">
                <span>
                  {result.milesFromAmount}{" "}
                  {isRu ? "миль за чек" : "receipt miles"}
                </span>
                <span className="text-emerald-400 font-semibold">
                  +{result.scoutBonus}{" "}
                  {mode === "streetfood"
                    ? isRu
                      ? "бонус стритфуда"
                      : "street-food bonus"
                    : isRu
                    ? "бонус скаута"
                    : "scout bonus"}
                </span>
              </div>
            </div>

            <div className="flex gap-2">
              <button
                type="button"
                onClick={resetState}
                className="px-3.5 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-200 cursor-pointer"
              >
                {isRu ? "Заново" : "Retake"}
              </button>
              <button
                type="button"
                onClick={handleConfirmSave}
                className="flex-1 bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold py-2.5 rounded-xl text-xs transition active:scale-95 shadow-lg shadow-cyan-500/20 cursor-pointer"
              >
                {isRu ? "В Гастро-паспорт" : "Save to Gastro-Passport"}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
