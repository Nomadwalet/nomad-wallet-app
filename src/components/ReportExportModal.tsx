import React, { useState } from "react";
import { Check, Copy, Download, Mail, Send, X } from "lucide-react";
import { AppLang, CurrencyCode, ScannedEntry, TripPlan } from "../types/travel";
import { formatMoneyFromRub } from "../utils/currency";
import { WORLD_COUNTRIES } from "../data/catalog";

interface ReportExportModalProps {
  isOpen: boolean;
  onClose: () => void;
  plan: TripPlan;
  scans: ScannedEntry[];
  visitedCountryCodes: string[];
  linkedEmail: string | null;
  onLinkEmail: (email: string) => void;
  lang: AppLang;
  currency: CurrencyCode;
}

export const ReportExportModal: React.FC<ReportExportModalProps> = ({
  isOpen,
  onClose,
  plan,
  scans,
  visitedCountryCodes,
  linkedEmail,
  onLinkEmail,
  lang,
  currency,
}) => {
  const isRu = lang === "RU";
  const [emailInput, setEmailInput] = useState(linkedEmail || "");
  const [copied, setCopied] = useState(false);
  const [sentConfirm, setSentConfirm] = useState(false);

  if (!isOpen) return null;

  const targetEmail = (emailInput || linkedEmail || "").trim();
  const totalSpentRub = scans.reduce((acc, s) => acc + s.amountRub, 0);
  const insuranceRub =
    (plan.travelInsuranceEnabled ? plan.travelInsuranceCostRub || 0 : 0) +
    (plan.flightDelayInsuranceEnabled ? plan.flightDelayInsuranceCostRub || 0 : 0);
  const yachtRub = plan.yachtReservation?.totalCostRub || 0;

  const visitedNames = WORLD_COUNTRIES.filter((c) =>
    visitedCountryCodes.includes(c.code)
  )
    .map((c) => (isRu ? c.ru : c.en))
    .join(", ");

  const dayPlacesText = plan.days
    .map(
      (d) =>
        `${isRu ? "День" : "Day"} ${d.dayNumber} (${d.neighborhood}):\n` +
        d.items
          .map(
            (it) =>
              `  • ${it.time} — ${it.title} (${formatMoneyFromRub(
                it.estimatedCostRub,
                currency,
                lang
              )})`
          )
          .join("\n")
    )
    .join("\n\n");

  const receiptsText = scans
    .map(
      (s) =>
        `  • ${s.venue} — ${s.dishOrNote} | ${formatMoneyFromRub(
          s.amountRub,
          currency,
          lang
        )} (${s.localAmountLabel}) [${s.locationLabel}]`
    )
    .join("\n");

  const reportSubject = isRu
    ? `Nomad Wallet · Отчёт по поездке ${plan.fromCity} → ${plan.toDestination}`
    : `Nomad Wallet · Trip Report ${plan.fromCity} → ${plan.toDestination}`;

  const reportBody = [
    `NOMAD WALLET — ${isRu ? "ОТЧЁТ ПУТЕШЕСТВЕННИКА" : "TRAVELER REPORT"}`,
    `========================================`,
    `${isRu ? "Маршрут" : "Route"}: ${plan.fromCity} → ${plan.toDestination}`,
    `${isRu ? "Длительность" : "Duration"}: ${plan.nights} ${isRu ? "ночей" : "nights"} · ${plan.travelers} ${isRu ? "гостей" : "guests"}${plan.childAges?.length ? ` (${isRu ? "дети" : "children"}: ${plan.childAges.join(", ")} ${isRu ? "лет" : "y.o."})` : ""}`,
    `${isRu ? "Размещение" : "Stay"}: ${plan.stayDetail} (${plan.stayStars || 4}★)`,
    `${isRu ? "Общий бюджет" : "Total Budget"}: ${formatMoneyFromRub(plan.budgetRub, currency, lang)}`,
    `${isRu ? "Потрачено по чекам" : "Logged Receipts"}: ${formatMoneyFromRub(totalSpentRub, currency, lang)}`,
    insuranceRub > 0
      ? `${isRu ? "Страхование" : "Insurance"}: ${formatMoneyFromRub(insuranceRub, currency, lang)}`
      : null,
    yachtRub > 0 && plan.yachtReservation
      ? `${isRu ? "Бронь яхты" : "Yacht Charter"}: ${plan.yachtReservation.yachtName} (${formatMoneyFromRub(yachtRub, currency, lang)})`
      : null,
    ``,
    `--- ${isRu ? "ПОСЕЩЁННЫЕ МЕСТА ПО ДНЯМ" : "VISITED PLACES & ITINERARY"} ---`,
    dayPlacesText,
    ``,
    `--- ${isRu ? "ЧЕКИ И РАСХОДЫ (ГАСТРО-ПАСПОРТ)" : "RECEIPTS & EXPENSES"} ---`,
    receiptsText || (isRu ? "  (Пока нет чеков)" : "  (No receipts yet)"),
    ``,
    `--- ${isRu ? "КАРТА ПОСЕЩЁННЫХ СТРАН" : "VISITED COUNTRIES MAP"} ---`,
    visitedNames || (isRu ? "Не отмечены" : "None marked"),
  ]
    .filter(Boolean)
    .join("\n");

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(reportBody);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard fallback ignored
    }
  };

  const handleDownloadTxt = () => {
    const blob = new Blob([reportBody], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `nomad-report-${Date.now()}.txt`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleSendToEmail = () => {
    if (targetEmail && targetEmail.includes("@")) {
      onLinkEmail(targetEmail);
    }
    const mailtoUrl = `mailto:${encodeURIComponent(targetEmail)}?subject=${encodeURIComponent(
      reportSubject
    )}&body=${encodeURIComponent(reportBody)}`;
    const link = document.createElement("a");
    link.href = mailtoUrl;
    link.click();
    setSentConfirm(true);
    setTimeout(() => setSentConfirm(false), 4000);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-lg bg-[#111726] border border-slate-800 rounded-3xl p-5 space-y-4 relative shadow-2xl max-h-[90vh] overflow-y-auto">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close report export"
          className="absolute top-4 right-4 text-slate-400 hover:text-white cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-cyan-500 to-violet-600 flex items-center justify-center shrink-0">
            <Mail className="w-5 h-5 text-white" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-white">
              {isRu ? "Выгрузка отчёта на почту" : "Export Trip Report to Email"}
            </h3>
            <p className="text-[11px] text-slate-400">
              {isRu
                ? "Полная сводка: посещённые места, чеки, бюджет, страховки и страны"
                : "Full summary: visited places, receipts, budget, insurance & countries"}
            </p>
          </div>
        </div>

        <div className="space-y-1.5">
          <label className="text-[11px] font-semibold text-slate-400 block">
            {isRu ? "Почта для отправки отчёта" : "Destination Email"}
          </label>
          <input
            type="email"
            value={emailInput}
            onChange={(e) => setEmailInput(e.target.value)}
            placeholder="name@example.com"
            className="w-full h-10 px-3 rounded-xl bg-[#0F141F] border border-slate-700 text-xs text-white focus:outline-none focus:border-cyan-500"
          />
        </div>

        <pre className="bg-[#0A0D14] border border-slate-800 rounded-2xl p-3.5 text-[11px] font-mono text-slate-300 max-h-56 overflow-y-auto whitespace-pre-wrap leading-relaxed">
          {reportBody}
        </pre>

        {sentConfirm && (
          <div className="text-xs text-emerald-300 bg-emerald-500/15 border border-emerald-500/40 rounded-xl px-3 py-2 flex items-center gap-2">
            <Check className="w-4 h-4 shrink-0" />
            <span>
              {isRu
                ? `Отчёт подготовлен для отправки на ${targetEmail || "вашу почту"}`
                : `Report prepared for ${targetEmail || "your email"}`}
            </span>
          </div>
        )}

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={handleSendToEmail}
            className="flex-1 min-h-[40px] px-4 py-2 rounded-xl bg-gradient-to-r from-cyan-500 to-violet-600 hover:from-cyan-400 hover:to-violet-500 text-slate-950 font-bold text-xs inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <Send className="w-3.5 h-3.5" />
            <span>{isRu ? "Выгрузить отчёт на почту" : "Send Report to Email"}</span>
          </button>

          <button
            type="button"
            onClick={handleDownloadTxt}
            className="min-h-[40px] px-3 py-2 rounded-xl bg-[#0F141F] border border-slate-700 hover:border-cyan-500/50 text-xs font-semibold text-white inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5 text-cyan-400" />
            <span>{isRu ? "Файл .TXT" : "Save .TXT"}</span>
          </button>

          <button
            type="button"
            onClick={handleCopy}
            className="min-h-[40px] px-3 py-2 rounded-xl bg-[#0F141F] border border-slate-700 hover:border-slate-600 text-xs font-semibold text-slate-200 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            {copied ? (
              <Check className="w-3.5 h-3.5 text-emerald-400" />
            ) : (
              <Copy className="w-3.5 h-3.5 text-slate-400" />
            )}
            <span>{copied ? (isRu ? "Скопировано" : "Copied") : isRu ? "Копия" : "Copy"}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
