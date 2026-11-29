import React, { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, Layers } from 'lucide-react';
import {
  addMonths,
  getCurrentMonthKey,
  getMonthName,
  MAX_YEAR,
  MIN_YEAR,
  parseMonthKey,
  toMonthKey,
} from '../utils/date';

interface MonthNavigatorProps {
  viewedMonth: string;
  isAllTime: boolean;
  onToggleAllTime: (val: boolean) => void;
  onSelectMonth: (ym: string) => void;
}

export const MonthNavigator: React.FC<MonthNavigatorProps> = ({
  viewedMonth,
  isAllTime,
  onToggleAllTime,
  onSelectMonth,
}) => {
  const { year, month } = parseMonthKey(viewedMonth);
  const [yearInput, setYearInput] = useState<string>(String(year));

  useEffect(() => {
    setYearInput(String(year));
  }, [year]);

  const handleYearBlurOrSubmit = () => {
    const num = Number(yearInput);
    if (!Number.isInteger(num) || num < MIN_YEAR || num > MAX_YEAR) {
      setYearInput(String(year));
      return;
    }
    onSelectMonth(toMonthKey(num, month));
  };

  const currentMonthKey = getCurrentMonthKey();

  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        {/* Left: Segmented Liquid Glass Timeline Toggle with Liquid Lens */}
        <div
          className="inline-flex p-1 rounded-[18px] lg-segment-track"
          role="group"
          aria-label="Timeline view mode"
        >
          <button
            type="button"
            onClick={() => onToggleAllTime(false)}
            className={`px-4 py-2 text-xs font-semibold rounded-[14px] transition-all min-h-[40px] whitespace-nowrap shrink-0 cursor-pointer ${
              !isAllTime
                ? 'lg-lens text-[#31b5ff]'
                : 'text-[#808796] hover:text-[#525866]'
            }`}
          >
            Month view
          </button>
          <button
            type="button"
            onClick={() => onToggleAllTime(true)}
            className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-[14px] transition-all min-h-[40px] whitespace-nowrap shrink-0 cursor-pointer ${
              isAllTime
                ? 'lg-lens text-[#31b5ff]'
                : 'text-[#808796] hover:text-[#525866]'
            }`}
          >
            <Layers className="w-3.5 h-3.5 text-[#31b5ff]" />
            All-time continuous
          </button>
        </div>

        {/* Right: Today Shortcut + Month / Year Liquid Glass Selector */}
        {!isAllTime && (
          <div className="flex flex-wrap items-center justify-end gap-2 ml-auto">
            {viewedMonth !== currentMonthKey && (
              <button
                type="button"
                onClick={() => onSelectMonth(currentMonthKey)}
                className="px-4 py-2 min-h-[44px] rounded-full lg-btn-tinted text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
              >
                Today
              </button>
            )}

            <div className="flex flex-wrap items-center gap-1.5 lg-card rounded-[18px] p-1">
              <button
                type="button"
                aria-label="Previous month"
                onClick={() => onSelectMonth(addMonths(viewedMonth, -1))}
                className="w-10 h-10 flex items-center justify-center rounded-[14px] text-[#31b5ff] hover:bg-[rgba(49,181,255,0.10)] active:scale-96 transition-all cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>

              <select
                aria-label="Select month"
                value={month}
                onChange={(e) => onSelectMonth(toMonthKey(year, Number(e.target.value)))}
                className="h-10 px-2.5 rounded-[14px] bg-white/75 border border-white/90 text-xs sm:text-sm font-semibold text-[#525866] focus:outline-none focus:border-[#31b5ff] cursor-pointer"
              >
                {Array.from({ length: 12 }, (_, idx) => {
                  const m = idx + 1;
                  return (
                    <option key={m} value={m}>
                      {getMonthName(m)}
                    </option>
                  );
                })}
              </select>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleYearBlurOrSubmit();
                }}
                className="inline-flex"
              >
                <input
                  type="number"
                  aria-label="Year (1970-2999)"
                  min={MIN_YEAR}
                  max={MAX_YEAR}
                  value={yearInput}
                  onChange={(e) => setYearInput(e.target.value)}
                  onBlur={handleYearBlurOrSubmit}
                  className="w-20 h-10 px-2.5 rounded-[14px] bg-white/75 border border-white/90 text-xs sm:text-sm font-semibold tabular-nums text-[#525866] focus:outline-none focus:border-[#31b5ff]"
                />
              </form>

              <button
                type="button"
                aria-label="Next month"
                onClick={() => onSelectMonth(addMonths(viewedMonth, 1))}
                className="w-10 h-10 flex items-center justify-center rounded-[14px] text-[#31b5ff] hover:bg-[rgba(49,181,255,0.10)] active:scale-96 transition-all cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}
      </div>
    </section>
  );
};
