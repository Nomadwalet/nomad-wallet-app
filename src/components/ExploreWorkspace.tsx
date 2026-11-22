import React, { useState } from "react";
import { Check, Compass, Globe } from "lucide-react";
import { WORLD_COUNTRIES } from "../data/catalog";
import { AppLang, TripPlan } from "../types/travel";

interface ExploreWorkspaceProps {
  plan: TripPlan;
  lang: AppLang;
  visitedCountryCodes: string[];
  tripCountryCodes: string[];
  onToggleCountry: (code: string) => void;
}

export const ExploreWorkspace: React.FC<ExploreWorkspaceProps> = ({
  plan,
  lang,
  visitedCountryCodes,
  tripCountryCodes,
  onToggleCountry,
}) => {
  const isRu = lang === "RU";
  const [mapRegion, setMapRegion] = useState<string>("ALL");

  const filteredCountries =
    mapRegion === "ALL"
      ? WORLD_COUNTRIES
      : WORLD_COUNTRIES.filter((c) => c.region === mapRegion);

  const visitedPct = Math.round(
    (visitedCountryCodes.length / Math.max(1, WORLD_COUNTRIES.length)) * 100
  );

  return (
    <div className="space-y-6">
      {/* INTERACTIVE VISITED COUNTRIES MAP */}
      <section className="bg-[#141A28] border border-slate-800 rounded-2xl p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="text-base font-bold text-white flex items-center gap-2">
              <Globe className="w-5 h-5 text-cyan-400" />
              <span>
                {isRu ? "Карта посещений стран" : "Visited Countries World Map"}
              </span>
            </div>
            <p className="text-xs text-slate-400">
              {isRu
                ? `Отмечено ${visitedCountryCodes.length} из ${WORLD_COUNTRIES.length} ключевых направлений (${visitedPct}%). Нажимайте на точки на карте или в списке.`
                : `Marked ${visitedCountryCodes.length} of ${WORLD_COUNTRIES.length} countries (${visitedPct}%). Tap pins on the map or cards below.`}
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <div className="text-xs font-mono font-bold text-cyan-300 bg-[#0F141F] border border-slate-800 px-3 py-1.5 rounded-xl inline-flex items-center gap-1.5">
              <Compass className="w-3.5 h-3.5 text-cyan-400" />
              <span>
                {visitedCountryCodes.length} / {WORLD_COUNTRIES.length}
              </span>
            </div>
          </div>
        </div>

        {/* World SVG Stylized Map Canvas */}
        <div className="relative bg-[#0A0D14] border border-slate-800/90 rounded-2xl p-3 overflow-hidden">
          <svg
            viewBox="0 0 1000 470"
            className="w-full h-auto max-h-[380px] select-none"
            role="img"
            aria-label={isRu ? "Интерактивная карта посещённых стран" : "Interactive world travel map"}
          >
            {/* Subtle Latitude/Longitude Grid */}
            <g stroke="#1E293B" strokeWidth="0.6" strokeDasharray="3 4">
              <line x1="0" y1="120" x2="1000" y2="120" />
              <line x1="0" y1="235" x2="1000" y2="235" />
              <line x1="0" y1="350" x2="1000" y2="350" />
              <line x1="250" y1="0" x2="250" y2="470" />
              <line x1="500" y1="0" x2="500" y2="470" />
              <line x1="750" y1="0" x2="750" y2="470" />
            </g>

            {/* Stylized Continental Silhouettes */}
            <g fill="#162033" stroke="#25344E" strokeWidth="1.2">
              {/* North America */}
              <path d="M90,75 L270,65 L325,130 L280,220 L235,275 L195,260 L150,190 L95,130 Z" />
              {/* South America */}
              <path d="M265,285 L350,305 L385,365 L335,445 L295,435 L275,365 Z" />
              {/* Europe */}
              <path d="M445,95 L555,85 L575,155 L540,205 L455,205 L440,150 Z" />
              {/* Africa */}
              <path d="M455,222 L585,220 L620,285 L580,415 L520,418 L480,330 L450,275 Z" />
              {/* Middle East + Asia */}
              <path d="M565,175 L645,170 L895,95 L915,215 L845,295 L750,305 L695,280 L615,290 L575,235 Z" />
              {/* Maritime SEA / Indonesia */}
              <path d="M760,320 L855,325 L870,360 L775,355 Z" />
              {/* Australia */}
              <path d="M790,375 L905,372 L920,435 L805,440 Z" />
            </g>

            {/* Active TripPlan Route Arc between Origin & Destination */}
            {tripCountryCodes.length >= 2 && (() => {
              const originNode = WORLD_COUNTRIES.find((c) => c.code === tripCountryCodes[0]);
              const destNode = WORLD_COUNTRIES.find((c) => c.code === tripCountryCodes[1]);
              if (!originNode || !destNode) return null;
              const midX = (originNode.x + destNode.x) / 2;
              const midY = Math.min(originNode.y, destNode.y) - 38;
              return (
                <path
                  d={`M ${originNode.x} ${originNode.y} Q ${midX} ${midY} ${destNode.x} ${destNode.y}`}
                  fill="none"
                  stroke="#F59E0B"
                  strokeWidth="2.2"
                  strokeDasharray="6 4"
                  opacity={0.85}
                />
              );
            })()}

            {/* Country Interactive Nodes */}
            {WORLD_COUNTRIES.map((country) => {
              const isVisited = visitedCountryCodes.includes(country.code);
              const isInTripPlan = tripCountryCodes.includes(country.code);
              return (
                <g
                  key={country.code}
                  onClick={() => onToggleCountry(country.code)}
                  className="cursor-pointer group"
                >
                  {isInTripPlan && (
                    <circle
                      cx={country.x}
                      cy={country.y}
                      r={16}
                      fill="#F59E0B"
                      opacity={0.25}
                    />
                  )}
                  {isVisited && !isInTripPlan && (
                    <circle
                      cx={country.x}
                      cy={country.y}
                      r={13}
                      fill="#22D3EE"
                      opacity={0.18}
                    />
                  )}
                  <circle
                    cx={country.x}
                    cy={country.y}
                    r={isInTripPlan ? 7 : isVisited ? 6 : 4}
                    fill={isInTripPlan ? "#F59E0B" : isVisited ? "#22D3EE" : "#475569"}
                    stroke={isInTripPlan ? "#FEF3C7" : isVisited ? "#ECFEFF" : "#0F141F"}
                    strokeWidth={isInTripPlan ? 2 : 1.5}
                  />
                  {(isInTripPlan || isVisited) && (
                    <text
                      x={country.x}
                      y={country.y - 11}
                      textAnchor="middle"
                      fill={isInTripPlan ? "#FCD34D" : "#67E8F9"}
                      fontSize="10"
                      fontWeight="700"
                      className="pointer-events-none select-none"
                    >
                      {country.code}
                    </text>
                  )}
                  <title>{`${isRu ? country.ru : country.en}${
                    isInTripPlan
                      ? isRu
                        ? " — в текущем TripPlan"
                        : " — in TripPlan"
                      : isVisited
                      ? isRu
                        ? " (Посещена)"
                        : " (Visited)"
                      : isRu
                      ? " (Не отмечена)"
                      : " (Unvisited)"
                  }`}</title>
                </g>
              );
            })}
          </svg>

          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
            <div className="flex flex-wrap items-center gap-4">
              <span className="inline-flex items-center gap-1.5 text-amber-300 font-medium">
                <span className="w-2.5 h-2.5 rounded-full bg-amber-400 inline-block" />
                <span>
                  {isRu
                    ? `В маршруте (${plan.fromCity.split(" ")[0]} → ${plan.toDestination.split(" ")[0]})`
                    : `In TripPlan (${tripCountryCodes.join(" → ")})`}
                </span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-cyan-400 inline-block" />
                <span>{isRu ? "Посещено" : "Visited"}</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-slate-600 inline-block" />
                <span>{isRu ? "В планах" : "To explore"}</span>
              </span>
            </div>
            <div className="w-44 h-1.5 bg-slate-800 rounded-full overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-cyan-400 to-violet-500 transition-all"
                style={{ width: `${visitedPct}%` }}
              />
            </div>
          </div>
        </div>

        {/* Region Filters + Country Checklist */}
        <div className="flex flex-wrap gap-1.5">
          {[
            { id: "ALL", labelRu: "Все регионы", labelEn: "All" },
            { id: "MENA", labelRu: "Ближний Восток / Турция", labelEn: "MENA / Turkey" },
            { id: "CIS", labelRu: "Россия и СНГ", labelEn: "CIS" },
            { id: "Asia", labelRu: "Азия", labelEn: "Asia" },
            { id: "Europe", labelRu: "Европа", labelEn: "Europe" },
            { id: "Americas", labelRu: "Америка", labelEn: "Americas" },
            { id: "Africa", labelRu: "Африка", labelEn: "Africa" },
          ].map((reg) => (
            <button
              key={reg.id}
              type="button"
              onClick={() => setMapRegion(reg.id)}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border cursor-pointer ${
                mapRegion === reg.id
                  ? "bg-cyan-500/15 border-cyan-500/60 text-cyan-300"
                  : "bg-[#0F141F] border-slate-800 text-slate-400 hover:text-white"
              }`}
            >
              {isRu ? reg.labelRu : reg.labelEn}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-2">
          {filteredCountries.map((country) => {
            const isVisited = visitedCountryCodes.includes(country.code);
            const isInTripPlan = tripCountryCodes.includes(country.code);
            return (
              <button
                key={country.code}
                type="button"
                onClick={() => onToggleCountry(country.code)}
                className={`px-2.5 py-2 rounded-xl border text-left text-xs flex items-center justify-between gap-1.5 transition cursor-pointer ${
                  isInTripPlan
                    ? "bg-amber-500/15 border-amber-500/60 text-amber-200"
                    : isVisited
                    ? "bg-cyan-500/15 border-cyan-500/50 text-white"
                    : "bg-[#0F141F] border-slate-800 text-slate-400 hover:border-slate-700 hover:text-slate-200"
                }`}
              >
                <span className="truncate font-medium">
                  {isRu ? country.ru : country.en}
                </span>
                {isInTripPlan ? (
                  <span className="text-[9px] font-mono font-bold text-amber-300 shrink-0">
                    PLAN
                  </span>
                ) : isVisited ? (
                  <Check className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                ) : (
                  <span className="text-[10px] font-mono text-slate-600 shrink-0">
                    {country.code}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
};
