import React, { useState } from "react";
import { Download, Smartphone, X } from "lucide-react";
import { usePWAInstall } from "../hooks/usePWAInstall";
import { AppLang } from "../types/travel";

interface PWAInstallButtonProps {
  lang: AppLang;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({ lang }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuideModal, setShowGuideModal] = useState(false);
  const isRu = lang === "RU";

  if (isInstalled) {
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      const ok = await install();
      if (!ok) return;
    } else {
      setShowGuideModal(true);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        className="px-3 py-1.5 rounded-xl bg-[#141A28] hover:bg-slate-800 border border-cyan-500/35 text-xs font-semibold text-cyan-300 inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
      >
        <Download className="w-3.5 h-3.5 text-cyan-400" />
        <span>
          {isInstallable
            ? isRu
              ? "Установить приложение"
              : "Install App"
            : isRu
            ? "На экран телефона"
            : "Add to Home"}
        </span>
      </button>

      {showGuideModal && (
        <div
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-sm bg-[#111726] border border-slate-800 rounded-3xl p-5 space-y-4 relative shadow-2xl">
            <button
              type="button"
              onClick={() => setShowGuideModal(false)}
              aria-label="Close install guide"
              className="absolute top-4 right-4 text-slate-400 hover:text-white cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-cyan-500 to-violet-600 flex items-center justify-center shrink-0">
                <Smartphone className="w-5 h-5 text-white" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-white">
                  {isRu ? "Добавить Nomad Wallet на экран" : "Install Nomad Wallet"}
                </h3>
                <p className="text-[11px] text-slate-400">
                  {isRu ? "Работает как отдельное приложение" : "Runs standalone with offline cache"}
                </p>
              </div>
            </div>

            {isIOS ? (
              <ol className="space-y-2 text-xs text-slate-300 list-decimal list-inside bg-[#141A28] border border-slate-800 rounded-2xl p-3.5">
                <li>
                  {isRu
                    ? "Нажмите кнопку «Поделиться» (квадрат со стрелкой вверх) внизу Safari."
                    : "Tap the Share button at the bottom of Safari."}
                </li>
                <li>
                  {isRu
                    ? "Пролистайте и выберите «На экран «Домой»»."
                    : "Scroll down and tap Add to Home Screen."}
                </li>
                <li>
                  {isRu ? "Нажмите «Добавить»." : "Tap Add."}
                </li>
              </ol>
            ) : (
              <ol className="space-y-2 text-xs text-slate-300 list-decimal list-inside bg-[#141A28] border border-slate-800 rounded-2xl p-3.5">
                <li>
                  {isRu
                    ? "Откройте эту страницу в Chrome на Android (через публичную ссылку или вне рамки)."
                    : "Open the standalone app link in Chrome on Android."}
                </li>
                <li>
                  {isRu
                    ? "Нажмите меню ⋮ в правом верхнем углу браузера."
                    : "Tap the ⋮ menu in the top-right corner."}
                </li>
                <li>
                  {isRu
                    ? "Выберите «Установить приложение» или «Добавить на гл. экран»."
                    : "Tap Install app or Add to Home screen."}
                </li>
              </ol>
            )}

            <button
              type="button"
              onClick={() => setShowGuideModal(false)}
              className="w-full py-2.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold text-xs cursor-pointer"
            >
              {isRu ? "Понятно" : "Got it"}
            </button>
          </div>
        </div>
      )}
    </>
  );
};
