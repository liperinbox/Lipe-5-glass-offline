import React, { useMemo, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  ChevronRight,
  Pencil,
  PiggyBank,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import {
  DeficitBankTransaction,
  LowestBalanceInfo,
  TransactionType,
} from '../types/ledger';
import { formatPeso } from '../utils/currency';
import { formatShortDueDate } from '../utils/paymentPriority';
import {
  computeDeficitBankLedger,
  DeficitBankLedgerRow,
  getAutomatedDeficitGoal,
} from '../utils/deficitBank';

interface DeficitBankGreenCardProps {
  transactions: DeficitBankTransaction[];
  lowestPoint: LowestBalanceInfo | null;
  businessProfit?: number;
  interactive?: boolean;
  onOpenCashflow?: (initialAction?: TransactionType) => void;
}

export const DeficitBankGreenCard: React.FC<DeficitBankGreenCardProps> = ({
  transactions,
  lowestPoint,
  businessProfit = 0,
  interactive = true,
  onOpenCashflow,
}) => {
  const goalAmount = useMemo(() => getAutomatedDeficitGoal(lowestPoint), [lowestPoint]);
  const summary = useMemo(
    () => computeDeficitBankLedger(transactions, goalAmount, businessProfit),
    [transactions, goalAmount, businessProfit]
  );

  const deficitDateText =
    lowestPoint && lowestPoint.balance < 0
      ? formatShortDueDate(lowestPoint.date, true)
      : null;

  const progressCaption =
    summary.goalAmount <= 0
      ? 'No future deficit recorded'
      : summary.isGoalMet
        ? summary.excessOverGoal > 0
          ? `Goal covered · +${formatPeso(summary.excessOverGoal)} buffer`
          : 'Goal covered'
        : `${formatPeso(summary.remainingToGoal)} left to cover peak deficit`;

  return (
    <div
      role={interactive ? 'button' : undefined}
      tabIndex={interactive ? 0 : undefined}
      onClick={interactive ? () => onOpenCashflow?.('inflow') : undefined}
      onKeyDown={
        interactive
          ? (e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onOpenCashflow?.('inflow');
              }
            }
          : undefined
      }
      className={`relative overflow-hidden rounded-[22px] p-4 sm:p-5 text-white bg-gradient-to-br from-[#0F8A5F] via-[#139B6A] to-[#0B6B4A] border border-white/25 shadow-[0_14px_32px_-12px_rgba(11,107,74,0.48)] ${
        interactive
          ? 'cursor-pointer transition-transform duration-150 hover:-translate-y-0.5 active:scale-[0.99]'
          : ''
      }`}
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_top_right,rgba(255,255,255,0.22),transparent_58%)]"
      />

      <div className="relative z-10">
        {/* Top Row: Identity + Quick Action */}
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-9 h-9 rounded-xl bg-white/15 border border-white/25 flex items-center justify-center shrink-0">
              <PiggyBank className="w-4.5 h-4.5 text-white" />
            </span>
            <div className="min-w-0">
              <div className="text-sm font-semibold tracking-[-0.01em] text-white leading-tight">
                Deficit Bank
              </div>
              <div className="text-[11px] text-emerald-100/85 truncate mt-0.5">
                {deficitDateText
                  ? `Auto goal · Peak deficit on ${deficitDateText}`
                  : 'Auto goal · Highest deficit record'}
              </div>
            </div>
          </div>

          {interactive && (
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onOpenCashflow?.('inflow');
                }}
                className="h-9 px-3 rounded-xl bg-white/18 hover:bg-white/26 border border-white/25 text-xs font-semibold text-white inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5 shrink-0" />
                <span>Add</span>
              </button>
              <span
                aria-hidden="true"
                className="w-8 h-9 rounded-xl bg-white/10 border border-white/15 flex items-center justify-center text-white/90"
              >
                <ChevronRight className="w-4 h-4" />
              </span>
            </div>
          )}
        </div>

        {/* Balance + Automated Goal */}
        <div className="mt-4 flex items-end justify-between gap-4">
          <div className="min-w-0">
            <div className="text-[11px] font-medium text-emerald-100/80">Saved balance</div>
            <div className="text-2xl sm:text-[28px] font-bold font-mono tabular-nums tracking-[-0.03em] leading-tight mt-0.5">
              {formatPeso(summary.currentBalance)}
            </div>
          </div>

          <div className="text-right shrink-0">
            <div className="text-[11px] font-medium text-emerald-100/80">Auto goal</div>
            <div className="text-sm sm:text-base font-bold font-mono tabular-nums text-white mt-0.5">
              {formatPeso(summary.goalAmount)}
            </div>
          </div>
        </div>

        {/* Straight Horizontal Dual-Stream Liquid Tube */}
        <div className="mt-3.5">
          <div
            className="deficit-liquid-tube"
            role="progressbar"
            aria-label="Combined Deficit Bank savings and business profit coverage toward peak deficit goal"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={summary.progressPct}
          >
            {summary.leftTubePct > 0 && (
              <div
                className={`deficit-liquid-stream-left ${
                  summary.streamsMeet ? 'rounded-l-full' : 'rounded-full'
                }`}
                style={{ width: `${summary.leftTubePct}%` }}
              />
            )}
            {summary.rightTubePct > 0 && (
              <div
                className={`deficit-liquid-stream-right ${
                  summary.streamsMeet ? 'rounded-r-full' : 'rounded-full'
                }`}
                style={{ width: `${summary.rightTubePct}%` }}
              />
            )}
            {summary.streamsMeet && (
              <div
                aria-hidden="true"
                className="deficit-liquid-seam"
                style={{ left: `${summary.leftTubePct}%` }}
              />
            )}
          </div>

          <div className="mt-2 flex items-center justify-between gap-2 text-[11px] text-emerald-50/95">
            <span className="truncate">{progressCaption}</span>
            <span className="font-mono tabular-nums font-semibold shrink-0">
              {summary.goalAmount > 0
                ? `${summary.progressPct}%`
                : `${summary.rows.length} ${summary.rows.length === 1 ? 'entry' : 'entries'}`}
            </span>
          </div>

          <div className="mt-1.5 pt-1.5 border-t border-white/15 flex items-center justify-between gap-3 text-[11px]">
            <div className="min-w-0 truncate text-emerald-100/95">
              <span>Saved</span>
              <span aria-hidden="true" className="mx-1 opacity-70">·</span>
              <span className="font-mono tabular-nums font-semibold text-white">
                {formatPeso(summary.currentBalance)}
              </span>
            </div>
            <div className="min-w-0 truncate text-right text-[#FEF08A]">
              <span>Business profit</span>
              <span aria-hidden="true" className="mx-1 opacity-75">·</span>
              <span className="font-mono tabular-nums font-semibold text-[#FEF9C3]">
                {summary.businessProfit > 0
                  ? `+${formatPeso(summary.businessProfit)}`
                  : summary.businessProfit < 0
                    ? `−${formatPeso(Math.abs(summary.businessProfit))}`
                    : formatPeso(0)}
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

interface DeficitBankCashflowViewProps {
  transactions: DeficitBankTransaction[];
  lowestPoint: LowestBalanceInfo | null;
  businessProfit?: number;
  todayKey: string;
  initialType?: TransactionType;
  onAddTransaction: (payload: {
    date: string;
    type: TransactionType;
    amount: number;
    description: string;
  }) => void;
  onUpdateTransaction: (
    id: string,
    payload: {
      date: string;
      type: TransactionType;
      amount: number;
      description: string;
    }
  ) => void;
  onDeleteTransaction: (id: string) => void;
}

export const DeficitBankCashflowView: React.FC<DeficitBankCashflowViewProps> = ({
  transactions,
  lowestPoint,
  businessProfit = 0,
  todayKey,
  initialType = 'inflow',
  onAddTransaction,
  onUpdateTransaction,
  onDeleteTransaction,
}) => {
  const [entryType, setEntryType] = useState<TransactionType>(initialType);
  const [amountInput, setAmountInput] = useState('');
  const [dateInput, setDateInput] = useState(todayKey);
  const [descriptionInput, setDescriptionInput] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const goalAmount = useMemo(() => getAutomatedDeficitGoal(lowestPoint), [lowestPoint]);
  const summary = useMemo(
    () => computeDeficitBankLedger(transactions, goalAmount, businessProfit),
    [transactions, goalAmount, businessProfit]
  );

  const resetForm = (nextType: TransactionType = 'inflow') => {
    setEditingId(null);
    setEntryType(nextType);
    setAmountInput('');
    setDateInput(todayKey);
    setDescriptionInput('');
    setFormError(null);
  };

  const handleStartEdit = (row: DeficitBankLedgerRow) => {
    setEditingId(row.id);
    setEntryType(row.type);
    setAmountInput(String(row.amount));
    setDateInput(row.date);
    setDescriptionInput(row.description);
    setFormError(null);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = amountInput.replace(/,/g, '').trim();
    const parsedAmount = Number(cleaned);
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setFormError('Enter an amount greater than 0.');
      return;
    }

    const payload = {
      date: dateInput || todayKey,
      type: entryType,
      amount: parsedAmount,
      description: descriptionInput.trim(),
    };

    if (editingId) {
      onUpdateTransaction(editingId, payload);
      resetForm(entryType);
    } else {
      onAddTransaction(payload);
      setAmountInput('');
      setDescriptionInput('');
      setFormError(null);
    }
  };

  return (
    <div className="flex-1 overflow-y-auto px-5 sm:px-6 py-4 space-y-4">
      {/* Green Deficit Bank Summary Card */}
      <DeficitBankGreenCard
        transactions={transactions}
        lowestPoint={lowestPoint}
        businessProfit={businessProfit}
        interactive={false}
      />

      {/* Saved / Withdrawn Compact Totals */}
      <div className="grid grid-cols-2 gap-2.5">
        <div className="rounded-2xl lg-card px-3.5 py-2.5">
          <div className="text-[11px] font-medium text-[#808796]">Total saved</div>
          <div className="text-sm font-bold font-mono tabular-nums text-[#0F8A5F] mt-0.5">
            +{formatPeso(summary.totalDeposited)}
          </div>
        </div>
        <div className="rounded-2xl lg-card px-3.5 py-2.5">
          <div className="text-[11px] font-medium text-[#808796]">Total withdrawn</div>
          <div className="text-sm font-bold font-mono tabular-nums text-[#dc2626] mt-0.5">
            -{formatPeso(summary.totalWithdrawn)}
          </div>
        </div>
      </div>

      {/* Add / Edit Deficit Bank Entry Form */}
      <form
        onSubmit={handleSubmit}
        className="rounded-2xl lg-card p-3.5 sm:p-4 space-y-3"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="grid grid-cols-2 gap-1.5 flex-1 p-1 rounded-xl bg-slate-100/80 border border-slate-200/70">
            <button
              type="button"
              onClick={() => setEntryType('inflow')}
              className={`h-9 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                entryType === 'inflow'
                  ? 'bg-[#0F8A5F] text-white shadow-sm'
                  : 'text-[#647084] hover:text-[#334155]'
              }`}
            >
              + Save Money
            </button>
            <button
              type="button"
              onClick={() => setEntryType('outflow')}
              className={`h-9 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                entryType === 'outflow'
                  ? 'bg-[#dc2626] text-white shadow-sm'
                  : 'text-[#647084] hover:text-[#334155]'
              }`}
            >
              - Withdraw
            </button>
          </div>

          {editingId && (
            <button
              type="button"
              onClick={() => resetForm('inflow')}
              aria-label="Cancel editing entry"
              className="h-9 px-2.5 rounded-xl border border-slate-200 bg-white text-xs font-medium text-slate-600 hover:bg-slate-50 inline-flex items-center gap-1 cursor-pointer shrink-0"
            >
              <X className="w-3.5 h-3.5" />
              <span>Cancel</span>
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div>
            <label
              htmlFor="deficit-bank-amount"
              className="block text-[11px] font-medium text-[#647084] mb-1"
            >
              Amount (₱)
            </label>
            <input
              id="deficit-bank-amount"
              type="text"
              inputMode="decimal"
              value={amountInput}
              onChange={(e) => {
                setAmountInput(e.target.value);
                if (formError) setFormError(null);
              }}
              placeholder="0.00"
              className="w-full h-10 px-3 rounded-xl bg-white/90 border border-slate-200/90 text-sm font-mono tabular-nums text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0F8A5F]/25 focus:border-[#0F8A5F]"
            />
          </div>

          <div>
            <label
              htmlFor="deficit-bank-date"
              className="block text-[11px] font-medium text-[#647084] mb-1"
            >
              Date
            </label>
            <input
              id="deficit-bank-date"
              type="date"
              value={dateInput}
              onChange={(e) => setDateInput(e.target.value)}
              className="w-full h-10 px-3 rounded-xl bg-white/90 border border-slate-200/90 text-sm font-mono tabular-nums text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#0F8A5F]/25 focus:border-[#0F8A5F]"
            />
          </div>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-end gap-2.5">
          <div className="flex-1 min-w-0">
            <label
              htmlFor="deficit-bank-note"
              className="block text-[11px] font-medium text-[#647084] mb-1"
            >
              Note
            </label>
            <input
              id="deficit-bank-note"
              type="text"
              value={descriptionInput}
              onChange={(e) => setDescriptionInput(e.target.value)}
              placeholder={
                entryType === 'inflow'
                  ? 'e.g. Weekly stash, extra income...'
                  : 'e.g. Used for urgent bill...'
              }
              maxLength={200}
              className="w-full h-10 px-3 rounded-xl bg-white/90 border border-slate-200/90 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0F8A5F]/25 focus:border-[#0F8A5F]"
            />
          </div>

          <button
            type="submit"
            className={`h-10 px-4 rounded-xl text-xs font-semibold text-white inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer shrink-0 whitespace-nowrap ${
              entryType === 'inflow'
                ? 'bg-[#0F8A5F] hover:bg-[#0c744f]'
                : 'bg-[#dc2626] hover:bg-[#b91c1c]'
            }`}
          >
            {editingId
              ? 'Update Entry'
              : entryType === 'inflow'
                ? 'Put in Bank'
                : 'Withdraw'}
          </button>
        </div>

        {formError && (
          <p className="text-xs font-medium text-[#dc2626]">{formError}</p>
        )}
      </form>

      {/* Isolated Deficit Bank Cashflow Ledger */}
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2 px-0.5">
          <h3 className="text-xs font-semibold uppercase tracking-[0.06em] text-[#808796]">
            Deficit Bank Cashflow
          </h3>
          <span className="text-[11px] font-mono tabular-nums text-[#808796]">
            {summary.rows.length} {summary.rows.length === 1 ? 'entry' : 'entries'}
          </span>
        </div>

        {summary.rowsNewestFirst.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-200/90 bg-white/50 py-8 px-4 text-center">
            <p className="text-sm font-medium text-[#525866]">No money saved yet</p>
            <p className="text-xs text-[#808796] mt-1">
              Add money above to start building toward your highest deficit goal.
            </p>
          </div>
        ) : (
          <ul className="rounded-2xl lg-card divide-y divide-slate-100/90 overflow-hidden">
            {summary.rowsNewestFirst.map((row) => {
              const isDeposit = row.type === 'inflow';
              const isEditing = editingId === row.id;
              return (
                <li
                  key={row.id}
                  className={`px-3.5 py-3 flex items-center justify-between gap-3 transition-colors ${
                    isEditing ? 'bg-emerald-50/70' : ''
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span
                      className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
                        isDeposit
                          ? 'bg-emerald-50 text-[#0F8A5F] border border-emerald-200/70'
                          : 'bg-red-50 text-[#dc2626] border border-red-200/70'
                      }`}
                    >
                      {isDeposit ? (
                        <ArrowDownLeft className="w-4 h-4" />
                      ) : (
                        <ArrowUpRight className="w-4 h-4" />
                      )}
                    </span>

                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-800 truncate">
                        {row.description}
                      </p>
                      <div className="flex items-center gap-2 mt-0.5 text-[11px] font-mono tabular-nums text-[#808796]">
                        <span>{formatShortDueDate(row.date, true)}</span>
                        <span aria-hidden="true">·</span>
                        <span>Bal {formatPeso(row.runningBalance)}</span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <span
                      className={`text-sm font-mono tabular-nums font-bold mr-1 ${
                        isDeposit ? 'text-[#0F8A5F]' : 'text-[#dc2626]'
                      }`}
                    >
                      {isDeposit ? '+' : '-'}
                      {formatPeso(row.amount)}
                    </span>

                    <button
                      type="button"
                      aria-label={`Edit ${row.description}`}
                      onClick={() => handleStartEdit(row)}
                      className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>

                    <button
                      type="button"
                      aria-label={`Delete ${row.description}`}
                      onClick={() => {
                        if (editingId === row.id) resetForm('inflow');
                        onDeleteTransaction(row.id);
                      }}
                      className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-[#dc2626] hover:bg-red-50 transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}

        <p className="text-[11px] text-[#808796] text-center pt-1">
          Deficit Bank is isolated here and does not affect your main Cashflow.
        </p>
      </div>
    </div>
  );
};
