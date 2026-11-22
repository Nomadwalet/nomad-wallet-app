import React, { useEffect, useMemo, useRef, useState } from "react";
import { MapPin } from "lucide-react";
import { CITY_DIRECTORY, CityDirectoryItem } from "../data/catalog";
import { AppLang } from "../types/travel";

interface CityAutocompleteInputProps {
  value: string;
  onChange: (val: string) => void;
  placeholder: string;
  lang: AppLang;
  ariaLabel?: string;
}

export const CityAutocompleteInput: React.FC<CityAutocompleteInputProps> = ({
  value,
  onChange,
  placeholder,
  lang,
  ariaLabel,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const isRu = lang === "RU";

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, []);

  const suggestions: CityDirectoryItem[] = useMemo(() => {
    const q = value.trim().toLowerCase();
    if (!q) return CITY_DIRECTORY.slice(0, 8);
    return CITY_DIRECTORY.filter(
      (c) =>
        c.ru.toLowerCase().includes(q) ||
        c.en.toLowerCase().includes(q) ||
        c.code.toLowerCase().includes(q) ||
        c.countryRu.toLowerCase().includes(q) ||
        c.countryEn.toLowerCase().includes(q)
    ).slice(0, 8);
  }, [value]);

  const handleSelect = (item: CityDirectoryItem) => {
    onChange(isRu ? item.ru : item.en);
    setIsOpen(false);
  };

  return (
    <div ref={containerRef} className="relative">
      <div className="relative">
        <MapPin className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          type="text"
          value={value}
          aria-label={ariaLabel || placeholder}
          onFocus={() => setIsOpen(true)}
          onChange={(e) => {
            onChange(e.target.value);
            setIsOpen(true);
          }}
          placeholder={placeholder}
          autoComplete="off"
          className="w-full h-10 pl-8 pr-3 rounded-xl bg-[#0F141F] border border-slate-800 text-xs text-white placeholder:text-slate-600 focus:outline-none focus:border-cyan-500"
        />
      </div>

      {isOpen && suggestions.length > 0 && (
        <div
          role="listbox"
          className="absolute left-0 right-0 top-full mt-1.5 z-40 max-h-56 overflow-y-auto rounded-xl bg-[#111726] border border-slate-700/80 shadow-2xl divide-y divide-slate-800/60"
        >
          {suggestions.map((city) => (
            <button
              key={`${city.code}-${city.en}`}
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                handleSelect(city);
              }}
              className="w-full px-3 py-2 text-left hover:bg-slate-800/70 transition flex items-center justify-between gap-2 cursor-pointer"
            >
              <div className="min-w-0">
                <div className="text-xs font-semibold text-white truncate">
                  {isRu ? city.ru : city.en}
                </div>
                <div className="text-[10px] text-slate-400 truncate">
                  {isRu ? city.countryRu : city.countryEn} ·{" "}
                  {isRu ? city.hubRu : city.hubEn}
                </div>
              </div>
              <span className="text-[10px] font-mono font-bold text-cyan-400 shrink-0">
                {city.code}
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
};
