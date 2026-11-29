import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  Check,
  Edit3,
  Lock,
  RefreshCw,
  X,
} from 'lucide-react';
import { isValidDateKey } from '../utils/date';
import { formatPeso, formatSignedPeso, parseNumericInput } from '../utils/currency';
import { LowestBalanceInfo } from '../types/ledger';

interface KpiStripProps {
  periodLabel: string;
  monthKey: string;
  startingDate: string;
  isAllTime: boolean;
  isRoot: boolean;
  isManualOverride: boolean;
  isPreviewBeforeRoot: boolean;
  startingBalance: number;
  totalInflows: number;
  inflowCount: number;
  totalOutflows: number;
  outflowCount: number;
  endingBalance: number;
  lowestPoint: LowestBalanceInfo;
  onUpdateStartingBalance: (monthKey: string, value: number, date?: string) => void;
  onToggleManualMode: (monthKey: string, nextManual: boolean, currentAutoValue: number) => void;
  autoCarryoverValue?: number;
}

export const KpiStrip: React.FC<KpiStripProps> = ({
  periodLabel,
  monthKey,
  startingDate,
  isAllTime,
  isRoot,
  isManualOverride,
  isPreviewBeforeRoot,
  startingBalance,
  totalInflows,
  inflowCount,
  totalOutflows,
  outflowCount,
  endingBalance,
  lowestPoint,
  onUpdateStartingBalance,
  onToggleManualMode,
  autoCarryoverValue = 0,
}) => {
  const [isEditingStart, setIsEditingStart] = useState(false);
  const [draftStart, setDraftStart] = useState('');
  const [draftDate, setDraftDate] = useState(startingDate);

  useEffect(() => {
    setIsEditingStart(false);
    setDraftDate(startingDate);
  }, [monthKey, isAllTime, startingDate]);

  const startEditing = () => {
    setDraftStart(String(startingBalance));
    setDraftDate(startingDate);
    setIsEditingStart(true);
  };

  const commitStart = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const parsed = draftStart.trim() === '' ? 0 : parseNumericInput(draftStart);
    const validDate = isValidDateKey(draftDate) ? draftDate : startingDate;
    onUpdateStartingBalance(monthKey, parsed, validDate);
    setIsEditingStart(false);
  };

  const netPeriodDelta = totalInflows - totalOutflows;
  const isNegativeEnd = endingBalance < 0;
  const isNegativeLowest = lowestPoint.balance < 0;
  const isLowLiquidity = !isNegativeLowest && lowestPoint.balance < 5000 && totalOutflows > 0;

  return (
    <section id="overview-section" className="space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2 px-0.5">
        <h2 className="font-display text-base sm:text-lg font-bold tracking-tight text-slate-900">
          {periodLabel} Summary
        </h2>
        <p className="text-xs text-slate-600">
          {isAllTime
            ? 'Uninterrupted cumulative cashflow across all active months'
            : isRoot || isPreviewBeforeRoot
              ? 'Initial starting period · cascades forward to all subsequent months'
              : isManualOverride
                ? 'Manual starting balance override active'
                : 'Auto carryover inherited from prior month'}
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
        {/* 1. Starting Balance */}
        <div className="rounded-2xl lg-card p-4 flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-600">Starting Balance</span>
            {!isAllTime && !isRoot && !isPreviewBeforeRoot && (
              <button
                type="button"
                onClick={() =>
                  onToggleManualMode(monthKey, !isManualOverride, autoCarryoverValue)
                }
                title={
                  isManualOverride
                    ? 'Switch back to Auto carryover from previous month'
                    : 'Override starting balance manually'
                }
                className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold rounded-full transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  isManualOverride
                    ? 'bg-amber-100/85 text-amber-900 hover:bg-amber-200/85'
                    : 'lg-lens text-[#0369A1]'
                }`}
              >
                {isManualOverride ? (
                  <>
                    <Lock className="w-3 h-3" />
                    Manual
                  </>
                ) : (
                  <>
                    <RefreshCw className="w-3 h-3" />
                    Auto
                  </>
                )}
              </button>
            )}
          </div>

          {isEditingStart ? (
            <form onSubmit={commitStart} className="space-y-2">
              <div>
                <label
                  htmlFor="start-bal-date"
                  className="block text-[11px] font-medium text-slate-600 mb-1"
                >
                  Date
                </label>
                <input
                  id="start-bal-date"
                  type="date"
                  min="1970-01-01"
                  max="2999-12-31"
                  value={draftDate}
                  onChange={(e) => setDraftDate(e.target.value)}
                  required
                  className="w-full h-9 px-2.5 rounded-xl bg-white/75 border border-[#31b5ff]/70 text-xs font-mono tabular-nums text-slate-900 focus:outline-none"
                />
              </div>
              <div>
                <label
                  htmlFor="start-bal-amount"
                  className="block text-[11px] font-medium text-slate-600 mb-1"
                >
                  Amount (₱)
                </label>
                <input
                  id="start-bal-amount"
                  type="text"
                  inputMode="decimal"
                  autoFocus
                  value={draftStart}
                  onChange={(e) => setDraftStart(e.target.value)}
                  className="w-full h-9 px-2.5 rounded-xl bg-white/75 border border-[#31b5ff]/70 text-sm font-mono tabular-nums text-slate-900 focus:outline-none"
                />
              </div>
              <div className="flex items-center gap-2 pt-0.5">
                <button
                  type="submit"
                  aria-label="Save starting balance"
                  className="flex-1 min-h-[40px] px-4 flex items-center justify-center gap-1 rounded-full lg-btn-primary text-xs font-semibold cursor-pointer"
                >
                  <Check className="w-3.5 h-3.5" />
                  Save
                </button>
                <button
                  type="button"
                  aria-label="Cancel edit"
                  onClick={() => setIsEditingStart(false)}
                  className="w-10 h-10 flex items-center justify-center rounded-[14px] lg-glass-control text-[#808796] hover:text-[#525866] shrink-0 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </form>
          ) : (
            <div className="flex items-baseline justify-between gap-2">
              <button
                type="button"
                onClick={startEditing}
                title="Click to edit starting balance and date"
                className={`text-left text-xl font-bold font-mono tabular-nums tracking-tight hover:underline cursor-pointer ${
                  startingBalance < 0 ? 'text-[#ff0000]' : 'text-slate-900'
                }`}
              >
                {formatPeso(startingBalance)}
              </button>
              <button
                type="button"
                onClick={startEditing}
                aria-label="Edit starting balance and date"
                className="p-1.5 rounded-full text-slate-500 hover:text-slate-900 hover:bg-white/75 transition-colors cursor-pointer shrink-0"
              >
                <Edit3 className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          <p className="text-xs text-slate-600 truncate">
            {isAllTime
              ? `Start date: ${startingDate}`
              : isRoot
                ? `Start date · ${startingDate}`
                : isPreviewBeforeRoot
                  ? 'Edit starting balance & date'
                  : isManualOverride
                    ? `Manual override · ${startingDate}`
                    : `Auto carryover · ${startingDate}`}
          </p>
        </div>

        {/* 2. Total Inflows */}
        <div className="rounded-2xl lg-card p-4 flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-600">Total Inflows</span>
            <ArrowUpRight className="w-4 h-4 text-emerald-600" />
          </div>
          <span className="text-xl font-bold font-mono tabular-nums tracking-tight text-emerald-700">
            +{formatPeso(totalInflows)}
          </span>
          <p className="text-xs text-slate-600 tabular-nums">
            {inflowCount} {inflowCount === 1 ? 'receivable row' : 'receivable rows'}
          </p>
        </div>

        {/* 3. Total Outflows */}
        <div className="rounded-2xl lg-card p-4 flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-600">Total Outflows</span>
            <ArrowDownRight className="w-4 h-4 text-[#ff0000]" />
          </div>
          <span className="text-xl font-bold font-mono tabular-nums tracking-tight text-[#ff0000]">
            -{formatPeso(totalOutflows)}
          </span>
          <p className="text-xs text-slate-600 tabular-nums">
            {outflowCount} {outflowCount === 1 ? 'payable row' : 'payable rows'}
          </p>
        </div>

        {/* 4. Projected Ending Balance */}
        <div className="rounded-2xl lg-card p-4 flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-600">Projected Ending Balance</span>
          </div>
          <span
            className={`text-xl font-bold font-mono tabular-nums tracking-tight ${
              isNegativeEnd ? 'text-[#ff0000]' : 'text-[#0284C7]'
            }`}
          >
            {formatPeso(endingBalance)}
          </span>
          <p className="text-xs text-slate-600 font-mono tabular-nums">
            Net flow:{' '}
            <span className={netPeriodDelta >= 0 ? 'text-emerald-700 font-semibold' : 'text-[#ff0000] font-semibold'}>
              {formatSignedPeso(netPeriodDelta)}
            </span>
          </p>
        </div>

        {/* 5. Lowest Balance Point */}
        <div
          className={`rounded-2xl p-4 flex flex-col justify-between gap-3 ${
            isNegativeLowest
              ? 'lg-card !bg-rose-50/75 !border-rose-200/80'
              : isLowLiquidity
                ? 'lg-card !bg-amber-50/75 !border-amber-200/80'
                : 'lg-card'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-600">Lowest Balance Point</span>
            {(isNegativeLowest || isLowLiquidity) && (
              <span
                className={`inline-flex items-center gap-1 text-[11px] font-semibold ${
                  isNegativeLowest ? 'text-[#ff0000]' : 'text-amber-700'
                }`}
              >
                <AlertTriangle className="w-3.5 h-3.5" />
                {isNegativeLowest ? 'Deficit' : 'Tight'}
              </span>
            )}
          </div>
          <span
            className={`text-xl font-bold font-mono tabular-nums tracking-tight ${
              isNegativeLowest
                ? 'text-[#ff0000]'
                : isLowLiquidity
                  ? 'text-amber-800'
                  : 'text-slate-900'
            }`}
          >
            {formatPeso(lowestPoint.balance)}
          </span>
          <p className="text-xs text-slate-600 truncate" title={`${lowestPoint.date} · ${lowestPoint.label}`}>
            <span className="font-mono tabular-nums">{lowestPoint.date}</span> · {lowestPoint.label}
          </p>
        </div>
      </div>
    </section>
  );
};
