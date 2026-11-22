import React, { useEffect, useRef, useState } from "react";
import {
  Check,
  Loader2,
  Mic,
  MicOff,
  Send,
  Sparkles,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import {
  ActiveTab,
  AppLang,
  CurrencyCode,
  TripPlan,
  VoiceCommandResult,
} from "../types/travel";
import { formatMoneyFromRub } from "../utils/currency";

interface VoiceControlBarProps {
  isOpen: boolean;
  lang: AppLang;
  currency: CurrencyCode;
  activeTab: ActiveTab;
  plan: TripPlan;
  onClose: () => void;
  onExecuteCommand: (cmd: VoiceCommandResult) => Promise<void> | void;
}

export const VoiceControlBar: React.FC<VoiceControlBarProps> = ({
  isOpen,
  lang,
  currency,
  activeTab,
  plan,
  onClose,
  onExecuteCommand,
}) => {
  const isRu = lang === "RU";
  const isAr = lang === "AR";

  const [transcript, setTranscript] = useState("");
  const [isListening, setIsListening] = useState(false);
  const [captureMode, setCaptureMode] = useState<"speech" | "audio" | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [voiceReplyEnabled, setVoiceReplyEnabled] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [pendingCommand, setPendingCommand] = useState<VoiceCommandResult | null>(null);
  const [statusBanner, setStatusBanner] = useState<string | null>(null);

  const recognitionRef = useRef<any>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioChunksRef = useRef<BlobPart[]>([]);

  const speakFeedback = (text: string) => {
    if (!voiceReplyEnabled || typeof window === "undefined" || !("speechSynthesis" in window)) {
      return;
    }
    try {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = isRu ? "ru-RU" : isAr ? "ar-SA" : "en-US";
      utterance.rate = 1.05;
      window.speechSynthesis.speak(utterance);
    } catch {
      // Ignore synthesis availability issues
    }
  };

  const stopAllCapture = () => {
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // ignore
      }
      recognitionRef.current = null;
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
      try {
        mediaRecorderRef.current.stop();
      } catch {
        // ignore
      }
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      mediaStreamRef.current = null;
    }
    setIsListening(false);
    setCaptureMode(null);
  };

  useEffect(() => {
    if (!isOpen) {
      stopAllCapture();
    }
    return () => {
      stopAllCapture();
    };
  }, [isOpen]);

  if (!isOpen) return null;

  const sendToVoiceRouter = async (payload: {
    transcript?: string;
    audioBase64?: string;
    mimeType?: string;
  }) => {
    setIsProcessing(true);
    setErrorMsg(null);
    setStatusBanner(null);
    setPendingCommand(null);

    try {
      const response = await fetch("/api/voice/command", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({
          ...payload,
          lang,
          currency,
          context: {
            activeTab,
            fromCity: plan.fromCity,
            toDestination: plan.toDestination,
            nights: plan.nights,
            travelers: plan.travelers,
            budgetRub: plan.budgetRub,
          },
        }),
      });

      const rawText = await response.text();
      let data: VoiceCommandResult & { error?: string };
      try {
        data = JSON.parse(rawText);
      } catch {
        throw new Error(
          isRu
            ? `Ошибка голосового роутера (HTTP ${response.status}).`
            : `Voice router error (HTTP ${response.status}).`
        );
      }

      if (!response.ok) {
        throw new Error(data.error || "Voice command failed");
      }

      if (data.transcript) {
        setTranscript(data.transcript);
      }

      if (data.action === "UNKNOWN") {
        setErrorMsg(data.spokenSummary);
        speakFeedback(data.spokenSummary);
        return;
      }

      if (data.requiresConfirmation) {
        setPendingCommand(data);
        speakFeedback(
          isRu ? `Подтвердите: ${data.spokenSummary}` : `Confirm: ${data.spokenSummary}`
        );
      } else {
        await onExecuteCommand(data);
        setStatusBanner(data.spokenSummary);
        speakFeedback(data.spokenSummary);
        setTranscript("");
      }
    } catch (err: any) {
      setErrorMsg(
        err?.message ||
          (isRu ? "Не удалось обработать команду." : "Failed to process voice command.")
      );
    } finally {
      setIsProcessing(false);
    }
  };

  const startAudioFallbackRecording = async () => {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      setErrorMsg(
        isRu
          ? "Микрофон недоступен в этой среде — введите команду текстом ниже."
          : "Microphone unavailable here — type your command below."
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;

      const preferredMime = MediaRecorder.isTypeSupported("audio/webm")
        ? "audio/webm"
        : MediaRecorder.isTypeSupported("audio/mp4")
        ? "audio/mp4"
        : "";
      const recorder = preferredMime
        ? new MediaRecorder(stream, { mimeType: preferredMime })
        : new MediaRecorder(stream);

      audioChunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          audioChunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = async () => {
        const mimeType = recorder.mimeType || preferredMime || "audio/webm";
        const blob = new Blob(audioChunksRef.current, { type: mimeType });
        if (mediaStreamRef.current) {
          mediaStreamRef.current.getTracks().forEach((t) => t.stop());
          mediaStreamRef.current = null;
        }
        setIsListening(false);
        setCaptureMode(null);

        if (blob.size < 400) return;

        const base64Audio = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => {
            const res = String(reader.result || "");
            resolve(res.split(",")[1] || "");
          };
          reader.onerror = () => reject(new Error("Audio read failed"));
          reader.readAsDataURL(blob);
        });

        if (base64Audio) {
          await sendToVoiceRouter({ audioBase64: base64Audio, mimeType });
        }
      };

      mediaRecorderRef.current = recorder;
      setCaptureMode("audio");
      setIsListening(true);
      recorder.start();

      // Auto-stop after 10 seconds to keep payload snappy
      setTimeout(() => {
        if (mediaRecorderRef.current && mediaRecorderRef.current.state === "recording") {
          mediaRecorderRef.current.stop();
        }
      }, 10_000);
    } catch {
      setIsListening(false);
      setCaptureMode(null);
      setErrorMsg(
        isRu
          ? "Доступ к микрофону отклонён. Введите голосовую команду текстом."
          : "Microphone permission denied. Type your command directly."
      );
    }
  };

  const handleToggleMic = async () => {
    setErrorMsg(null);

    if (isListening) {
      if (captureMode === "audio" && mediaRecorderRef.current?.state === "recording") {
        mediaRecorderRef.current.stop();
      } else {
        const currentText = transcript.trim();
        stopAllCapture();
        if (currentText.length >= 2) {
          await sendToVoiceRouter({ transcript: currentText });
        }
      }
      return;
    }

    const SpeechRec =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;

    if (!SpeechRec) {
      await startAudioFallbackRecording();
      return;
    }

    try {
      const recognition = new SpeechRec();
      recognition.lang = isRu ? "ru-RU" : isAr ? "ar-AE" : "en-US";
      recognition.interimResults = true;
      recognition.maxAlternatives = 1;

      let latestText = "";

      recognition.onresult = (event: any) => {
        let combined = "";
        for (let i = 0; i < event.results.length; i++) {
          combined += event.results[i][0].transcript;
        }
        latestText = combined;
        setTranscript(combined);
      };

      recognition.onerror = async (ev: any) => {
        recognitionRef.current = null;
        setIsListening(false);
        setCaptureMode(null);
        // On service-not-allowed / network errors inside iframes, fall back to MediaRecorder audio
        if (ev?.error === "service-not-allowed" || ev?.error === "network") {
          await startAudioFallbackRecording();
        } else {
          setErrorMsg(
            isRu
              ? "Микрофон недоступен — нажмите ещё раз или введите команду текстом."
              : "Voice dictation unavailable — tap again or type command."
          );
        }
      };

      recognition.onend = () => {
        setIsListening(false);
        setCaptureMode(null);
        if (latestText.trim().length >= 2) {
          void sendToVoiceRouter({ transcript: latestText.trim() });
        }
      };

      recognitionRef.current = recognition;
      setCaptureMode("speech");
      setIsListening(true);
      recognition.start();
    } catch {
      await startAudioFallbackRecording();
    }
  };

  const handleConfirmPending = async () => {
    if (!pendingCommand) return;
    const cmd = pendingCommand;
    setPendingCommand(null);
    await onExecuteCommand(cmd);
    setStatusBanner(cmd.spokenSummary);
    speakFeedback(cmd.spokenSummary);
    setTranscript("");
  };

  const sampleCommands = isRu
    ? [
        "Спиши кофе 180 лир",
        "Подбери яхту в Стамбуле на 4 часа",
        "Переключи валюту в AED",
        "Открой карту стран",
      ]
    : [
        "Log coffee 180 TRY",
        "Book 4h Istanbul yacht",
        "Switch currency to AED",
        "Open Countries Map",
      ];

  return (
    <div className="bg-[#111726]/95 border border-cyan-500/40 rounded-2xl p-4 shadow-2xl shadow-cyan-500/10 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-8 h-8 rounded-xl bg-gradient-to-tr from-cyan-500 to-violet-600 flex items-center justify-center shrink-0">
            <Sparkles className="w-4 h-4 text-white" />
          </div>
          <div className="min-w-0">
            <div className="text-xs font-bold text-white truncate">
              {isRu
                ? "Голосовое управление Nomad Wallet"
                : "Nomad Wallet Voice Control"}
            </div>
            <div className="text-[10px] text-slate-400 truncate">
              {isListening
                ? captureMode === "audio"
                  ? isRu
                    ? "Запись аудио для Gemini Transcribe..."
                    : "Recording audio clip for Gemini Transcribe..."
                  : isRu
                  ? "Слушаю команду... (нажмите «Стоп» по завершении)"
                  : "Listening... tap Stop when finished"
                : isRu
                ? "Расходы, маршруты, яхты, валюта и навигация голосом"
                : "Control expenses, routes, yachts, currency & tabs by voice"}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setVoiceReplyEnabled((v) => !v)}
            title={isRu ? "Озвучка ответов" : "Voice feedback"}
            className={`w-8 h-8 rounded-lg border flex items-center justify-center transition cursor-pointer ${
              voiceReplyEnabled
                ? "bg-cyan-500/15 border-cyan-500/40 text-cyan-300"
                : "bg-[#0F141F] border-slate-800 text-slate-500"
            }`}
          >
            {voiceReplyEnabled ? (
              <Volume2 className="w-3.5 h-3.5" />
            ) : (
              <VolumeX className="w-3.5 h-3.5" />
            )}
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close voice control"
            className="w-8 h-8 rounded-lg bg-[#0F141F] border border-slate-800 text-slate-400 hover:text-white flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Main Input & Dual Mic Controls */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (transcript.trim().length >= 2) {
            void sendToVoiceRouter({ transcript: transcript.trim() });
          }
        }}
        className="flex flex-wrap sm:flex-nowrap items-center gap-2"
      >
        <button
          type="button"
          onClick={() => void handleToggleMic()}
          disabled={isProcessing}
          className={`h-10 px-3.5 rounded-xl font-bold text-xs inline-flex items-center gap-1.5 transition shrink-0 cursor-pointer ${
            isListening
              ? "bg-rose-500 hover:bg-rose-400 text-white animate-pulse"
              : "bg-gradient-to-r from-cyan-500 to-violet-600 hover:from-cyan-400 hover:to-violet-500 text-slate-950"
          }`}
        >
          {isListening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
          <span>
            {isListening
              ? isRu
                ? "Стоп"
                : "Stop"
              : isRu
              ? "Говорить"
              : "Speak"}
          </span>
        </button>

        <input
          type="text"
          value={transcript}
          onChange={(e) => setTranscript(e.target.value)}
          placeholder={
            isRu
              ? "Например: «Спиши такси 400 лир» или «Открой карту стран»"
              : "Try: 'Log coffee 180 TRY' or 'Book 4h Istanbul yacht'"
          }
          className="flex-1 min-w-[180px] h-10 px-3 rounded-xl bg-[#0A0D14] border border-slate-800 text-xs text-white focus:outline-none focus:border-cyan-500"
        />

        <button
          type="submit"
          disabled={isProcessing || transcript.trim().length < 2}
          className="h-10 px-3.5 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-xs font-semibold text-cyan-300 inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
        >
          {isProcessing ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <Send className="w-3.5 h-3.5" />
          )}
          <span>{isRu ? "Выполнить" : "Run"}</span>
        </button>
      </form>

      {/* Quick Voice Examples */}
      <div className="flex flex-wrap items-center gap-1.5">
        {sampleCommands.map((sample) => (
          <button
            key={sample}
            type="button"
            disabled={isProcessing}
            onClick={() => {
              setTranscript(sample);
              void sendToVoiceRouter({ transcript: sample });
            }}
            className="px-2.5 py-1 rounded-lg bg-[#0F141F] hover:bg-slate-800 border border-slate-800 text-[11px] text-slate-300 hover:text-cyan-300 transition cursor-pointer"
          >
            «{sample}»
          </button>
        ))}
      </div>

      {/* Confirmation Gate Card for Budget-Mutating Commands */}
      {pendingCommand && (
        <div className="bg-cyan-500/10 border border-cyan-500/45 rounded-xl p-3 flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-0.5 min-w-0 flex-1">
            <div className="text-xs font-bold text-white">
              {pendingCommand.spokenSummary}
            </div>
            <div className="text-[11px] text-cyan-300/90 font-mono truncate">
              {pendingCommand.action}
              {typeof pendingCommand.amountRub === "number"
                ? ` · ${formatMoneyFromRub(pendingCommand.amountRub, currency, lang)}`
                : ""}
              {pendingCommand.budgetRub
                ? ` · ${formatMoneyFromRub(pendingCommand.budgetRub, currency, lang)}`
                : ""}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setPendingCommand(null)}
              className="px-3 py-1.5 rounded-lg bg-[#0F141F] border border-slate-700 text-xs font-semibold text-slate-300 hover:text-white cursor-pointer"
            >
              {isRu ? "Отмена" : "Cancel"}
            </button>
            <button
              type="button"
              onClick={() => void handleConfirmPending()}
              className="px-3.5 py-1.5 rounded-lg bg-gradient-to-r from-cyan-500 to-violet-600 text-slate-950 font-bold text-xs inline-flex items-center gap-1 cursor-pointer"
            >
              <Check className="w-3.5 h-3.5" />
              <span>{isRu ? "Подтвердить" : "Confirm"}</span>
            </button>
          </div>
        </div>
      )}

      {statusBanner && (
        <div className="bg-emerald-500/15 border border-emerald-500/40 rounded-xl px-3 py-2 text-xs text-emerald-200 flex items-center gap-2">
          <Check className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{statusBanner}</span>
        </div>
      )}

      {errorMsg && (
        <div className="bg-rose-500/10 border border-rose-500/35 rounded-xl px-3 py-2 text-xs text-rose-300">
          {errorMsg}
        </div>
      )}
    </div>
  );
};
