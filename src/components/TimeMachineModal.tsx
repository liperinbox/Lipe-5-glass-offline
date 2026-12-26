import React, { useEffect, useMemo, useState } from 'react';
import { Calendar, ChevronLeft, ChevronRight, RotateCcw, X } from 'lucide-react';
import {
  addMonths,
  getDaysInMonth,
  getMonthName,
  isValidDateKey,
  MAX_YEAR,
  MIN_YEAR,
  parseMonthKey,
  toMonthKey,
} from '../utils/date';
import { formatShortDueDate } from '../utils/paymentPriority';

interface TimeMachineModalProps {
  isOpen: boolean;
  activeDateKey: string;
  realtimeTodayKey: string;
  isTimeMachineActive: boolean;
  onViewDate: (dateKey: string) => void;
  onReturnToday: () => void;
  onClose: () => void;
}

const WEEKDAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];

export const TimeMachineModal: React.FC<TimeMachineModalProps> = ({
  isOpen,
  activeDateKey,
  realtimeTodayKey,
  isTimeMachineActive,
  onViewDate,
  onReturnToday,
  onClose,
}) => {
  const safeActive = isValidDateKey(activeDateKey) ? activeDateKey : realtimeTodayKey;
  const [draftDate, setDraftDate] = useState<string>(safeActive);
  const [displayMonthKey, setDisplayMonthKey] = useState<string>(safeActive.slice(0, 7));

  useEffect(() => {
    if (!isOpen) return;
    const base = isValidDateKey(activeDateKey) ? activeDateKey : realtimeTodayKey;
    setDraftDate(base);
    setDisplayMonthKey(base.slice(0, 7));
  }, [isOpen, activeDateKey, realtimeTodayKey]);

  const { year, month } = parseMonthKey(displayMonthKey);

  const calendarCells = useMemo(() => {
    const firstWeekday = new Date(Date.UTC(year, month - 1, 1)).getUTCDay();
    const totalDays = getDaysInMonth(year, month);
    const cells: Array<{ key: string; day: number | null; dateKey: string | null }> = [];

    for (let i = 0; i < firstWeekday; i++) {
      cells.push({ key: `pad-start-${i}`, day: null, dateKey: null });
    }
    for (let d = 1; d <= totalDays; d++) {
      const dk = `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(
        d
      ).padStart(2, '0')}`;
      cells.push({ key: dk, day: d, dateKey: dk });
    }
    while (cells.length % 7 !== 0) {
      cells.push({ key: `pad-end-${cells.length}`, day: null, dateKey: null });
    }
    return cells;
  }, [year, month]);

  const yearOptions = useMemo(() => {
    const realYear = parseMonthKey(realtimeTodayKey.slice(0, 7)).year;
    const minY = Math.max(MIN_YEAR, Math.min(realYear, year) - 10);
    const maxY = Math.min(MAX_YEAR, Math.max(realYear, year) + 15);
    const list: number[] = [];
    for (let y = minY; y <= maxY; y++) list.push(y);
    return list;
  }, [realtimeTodayKey, year]);

  if (!isOpen) return null;

  const relationLabel =
    draftDate === realtimeTodayKey
      ? 'Realtime'
      : draftDate < realtimeTodayKey
        ? 'Past'
        : 'Future';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div
        onClick={onClose}
        className="absolute inset-0 bg-slate-900/40 backdrop-blur-[3px]"
        aria-hidden="true"
      />

      <div
        role="dialog"
        aria-modal="true"
        aria-label="Select Date to View"
        className="relative z-10 w-full max-w-[340px] rounded-3xl bg-white border border-slate-200/80 shadow-2xl overflow-hidden"
      >
        {/* Header */}
        <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-[#E0F4FF] text-[#0284C7] flex items-center justify-center shrink-0">
              <Calendar className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-slate-900 truncate">
                {formatShortDueDate(draftDate, true)}
              </h3>
              <span
                className={`text-[10px] font-semibold ${
                  relationLabel === 'Realtime'
                    ? 'text-emerald-600'
                    : relationLabel === 'Past'
                      ? 'text-amber-600'
                      : 'text-[#0284C7]'
                }`}
              >
                {relationLabel}
                {isTimeMachineActive && draftDate === activeDateKey ? ' · Viewing' : ''}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close calendar"
            className="w-8 h-8 rounded-full text-slate-400 hover:text-slate-700 hover:bg-slate-100 flex items-center justify-center cursor-pointer transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Month / Year Navigator */}
        <div className="px-3.5 pt-3 pb-2 flex items-center justify-between gap-1.5">
          <button
            type="button"
            aria-label="Previous month"
            onClick={() => setDisplayMonthKey(addMonths(displayMonthKey, -1))}
            className="w-8 h-8 rounded-xl text-slate-600 hover:bg-slate-100 flex items-center justify-center cursor-pointer transition-colors"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>

          <div className="flex items-center gap-1.5">
            <select
              aria-label="Month"
              value={month}
              onChange={(e) => setDisplayMonthKey(toMonthKey(year, Number(e.target.value)))}
              className="h-8 px-2 rounded-lg bg-slate-50 border border-slate-200 text-xs font-semibold text-slate-800 focus:outline-none focus:border-[#31b5ff] cursor-pointer"
            >
              {Array.from({ length: 12 }, (_, idx) => {
                const m = idx + 1;
                return (
                  <option key={m} value={m}>
                    {getMonthName(m, true)}
                  </option>
                );
              })}
            </select>

            <select
              aria-label="Year"
              value={year}
              onChange={(e) => setDisplayMonthKey(toMonthKey(Number(e.target.value), month))}
              className="h-8 px-2 rounded-lg bg-slate-50 border border-slate-200 text-xs font-semibold tabular-nums text-slate-800 focus:outline-none focus:border-[#31b5ff] cursor-pointer"
            >
              {yearOptions.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            aria-label="Next month"
            onClick={() => setDisplayMonthKey(addMonths(displayMonthKey, 1))}
            className="w-8 h-8 rounded-xl text-slate-600 hover:bg-slate-100 flex items-center justify-center cursor-pointer transition-colors"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>

        {/* Weekday Labels + Calendar Grid */}
        <div className="px-3.5 pb-3">
          <div className="grid grid-cols-7 mb-1">
            {WEEKDAYS.map((wd) => (
              <div
                key={wd}
                className="text-center text-[10px] font-semibold text-slate-400 py-1"
              >
                {wd}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-1">
            {calendarCells.map((cell) => {
              if (!cell.dateKey || cell.day === null) {
                return <div key={cell.key} className="h-9" />;
              }
              const isSelected = cell.dateKey === draftDate;
              const isRealToday = cell.dateKey === realtimeTodayKey;

              return (
                <button
                  key={cell.key}
                  type="button"
                  onClick={() => setDraftDate(cell.dateKey!)}
                  className={`relative h-9 rounded-xl text-xs font-semibold tabular-nums flex items-center justify-center transition-all cursor-pointer ${
                    isSelected
                      ? 'bg-[#31b5ff] text-white shadow-sm'
                      : isRealToday
                        ? 'bg-[#E0F4FF]/70 text-[#0284C7] ring-1 ring-[#31b5ff]/50 hover:bg-[#E0F4FF]'
                        : 'text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  {cell.day}
                  {isRealToday && !isSelected && (
                    <span className="absolute bottom-1 w-1 h-1 rounded-full bg-[#31b5ff]" />
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Bottom Actions: Today & View */}
        <div className="px-4 py-3 bg-slate-50/80 border-t border-slate-100 flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              onReturnToday();
              onClose();
            }}
            className="flex-1 min-h-[40px] px-3 rounded-xl bg-white border border-slate-200 hover:bg-slate-100 text-slate-700 text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Today
          </button>

          <button
            type="button"
            onClick={() => {
              onViewDate(draftDate);
              onClose();
            }}
            className="flex-1 min-h-[40px] px-3 rounded-xl lg-btn-primary text-xs font-semibold inline-flex items-center justify-center cursor-pointer"
          >
            View
          </button>
        </div>
      </div>
    </div>
  );
};
