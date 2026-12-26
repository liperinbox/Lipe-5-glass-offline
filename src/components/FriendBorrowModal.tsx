import React, { useEffect, useMemo, useState } from 'react';
import { AlertCircle, Landmark, Plus, X } from 'lucide-react';
import { Transaction, UserApp, UserFriend } from '../types/ledger';
import { FunnyHumanAvatar } from '../utils/funnyHumanLogos';
import { formatPeso, parseNumericInput } from '../utils/currency';
import { cloneDateToOffsetMonth, getTodayDateKey, isValidDateKey } from '../utils/date';
import { createTransactionId } from '../utils/parser';
import { FundedBankOption } from './FinanceCreditCardView';
import { recordRecentUse, sortByRecentUse, useRecentUsageVersion } from '../utils/recentUsage';

interface FriendDueDateDraft {
  date: string;
  interestPct: string;
}

interface FriendBorrowModalProps {
  isOpen: boolean;
  friend: UserFriend | null;
  savingsBanks: FundedBankOption[];
  defaultSavingsBankId?: string;
  todayKey: string;
  onClose: () => void;
  onSaveLoan: (payload: {
    entries: Transaction[];
    hasExplicitSource: boolean;
  }) => void;
}

const roundCurrency = (val: number): number => Math.round(val * 100) / 100;

export const FriendBorrowModal: React.FC<FriendBorrowModalProps> = ({
  isOpen,
  friend,
  savingsBanks,
  defaultSavingsBankId,
  todayKey,
  onClose,
  onSaveLoan,
}) => {
  const recentUsageVersion = useRecentUsageVersion();
  const sortedSavingsBanks = useMemo(() => {
    void recentUsageVersion;
    const bankById = new Map(savingsBanks.map((entry) => [entry.bank.id, entry]));
    const orderedBanks = sortByRecentUse(
      savingsBanks.map((entry) => entry.bank),
      'app'
    );
    return orderedBanks
      .map((bank) => bankById.get(bank.id))
      .filter((entry): entry is FundedBankOption => Boolean(entry));
  }, [savingsBanks, recentUsageVersion]);

  const [amountStr, setAmountStr] = useState('');
  const [dateHappened, setDateHappened] = useState(todayKey);
  const [dueDates, setDueDates] = useState<FriendDueDateDraft[]>([
    { date: cloneDateToOffsetMonth(todayKey, 1), interestPct: '' },
  ]);
  const [depositBankId, setDepositBankId] = useState<string>('');
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen || !friend) return;
    const baseDate = isValidDateKey(todayKey) ? todayKey : getTodayDateKey();
    setAmountStr('');
    setDateHappened(baseDate);
    setDueDates([{ date: cloneDateToOffsetMonth(baseDate, 1), interestPct: '' }]);
    const preferredBankId =
      (defaultSavingsBankId && savingsBanks.some((b) => b.bank.id === defaultSavingsBankId)
        ? defaultSavingsBankId
        : savingsBanks[0]?.bank.id) ?? '';
    setDepositBankId(preferredBankId);
    setNote('');
    setError(null);
  }, [isOpen, friend?.id, todayKey, defaultSavingsBankId, savingsBanks]);

  const calculation = useMemo(() => {
    const parsed = parseNumericInput(amountStr);
    const validTotal = Number.isFinite(parsed) && parsed > 0 ? roundCurrency(parsed) : 0;
    const dueCount = dueDates.length;
    const splitPrincipal =
      validTotal > 0 && dueCount > 0 ? roundCurrency(validTotal / dueCount) : 0;

    const installments = dueDates.map((item, idx) => {
      const isLast = idx === dueCount - 1;
      const principal =
        validTotal > 0 && dueCount > 0
          ? isLast
            ? roundCurrency(validTotal - splitPrincipal * (dueCount - 1))
            : splitPrincipal
          : 0;
      const rawPct = item.interestPct.trim();
      const parsedPct = rawPct === '' ? 0 : Number(rawPct);
      const safePct = Number.isFinite(parsedPct) && parsedPct >= 0 ? parsedPct : 0;
      const interestAmount =
        validTotal > 0 && safePct > 0 ? roundCurrency(validTotal * (safePct / 100)) : 0;
      const totalDue = roundCurrency(principal + interestAmount);
      return {
        date: item.date,
        pct: safePct,
        principal,
        interestAmount,
        totalDue,
      };
    });

    const totalRepayment = roundCurrency(
      installments.reduce((sum, item) => sum + item.totalDue, 0)
    );

    return {
      validTotal,
      splitPrincipal,
      installments,
      totalRepayment,
    };
  }, [amountStr, dueDates]);

  if (!isOpen || !friend) return null;

  const selectedBank: UserApp | undefined = savingsBanks.find(
    (b) => b.bank.id === depositBankId
  )?.bank;

  const handleAddDueDate = () => {
    setDueDates((prev) => {
      const fallback = isValidDateKey(dateHappened.trim()) ? dateHappened.trim() : todayKey;
      const lastValid =
        [...prev].reverse().find((d) => isValidDateKey(d.date.trim()))?.date.trim() || fallback;
      const lastPct = prev[prev.length - 1]?.interestPct ?? '';
      return [...prev, { date: cloneDateToOffsetMonth(lastValid, 1), interestPct: lastPct }];
    });
    setError(null);
  };

  const handleChangeDueDateAt = (idx: number, nextDate: string) => {
    setDueDates((prev) => prev.map((item, i) => (i === idx ? { ...item, date: nextDate } : item)));
    setError(null);
  };

  const handleChangeInterestAt = (idx: number, nextPct: string) => {
    setDueDates((prev) =>
      prev.map((item, i) => (i === idx ? { ...item, interestPct: nextPct } : item))
    );
    setError(null);
  };

  const handleRemoveDueDateAt = (idx: number) => {
    setDueDates((prev) => (prev.length <= 1 ? prev : prev.filter((_, i) => i !== idx)));
    setError(null);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const amt = parseNumericInput(amountStr);
    if (!Number.isFinite(amt) || amt <= 0) {
      setError('Enter an amount greater than 0.');
      return;
    }

    const trimmedHappening = dateHappened.trim();
    if (!isValidDateKey(trimmedHappening)) {
      setError('Enter a valid Date Happened (YYYY-MM-DD between 1970 and 2999).');
      return;
    }

    if (dueDates.length === 0) {
      setError('Add at least one Due Date.');
      return;
    }

    for (let i = 0; i < dueDates.length; i += 1) {
      const dueTrimmed = dueDates[i].date.trim();
      if (!isValidDateKey(dueTrimmed)) {
        setError(`Enter a valid calendar date for Due Date ${i + 1}.`);
        return;
      }
      const rawPct = dueDates[i].interestPct.trim();
      if (rawPct !== '') {
        const parsedPct = Number(rawPct);
        if (!Number.isFinite(parsedPct) || parsedPct < 0) {
          setError(`Enter a valid non-negative Interest (%) for Due Date ${i + 1}.`);
          return;
        }
      }
    }

    if (savingsBanks.length > 0 && !selectedBank) {
      setError('Select which bank or savings account to store the borrowed money in.');
      return;
    }

    const currentTodayKey = getTodayDateKey();
    const baseTime = Date.now();
    const roundedTotal = roundCurrency(amt);
    const dueCount = dueDates.length;
    const basePrincipal = roundCurrency(roundedTotal / dueCount);
    const loanGroupId = createTransactionId();

    const trimmedNote = note.trim().slice(0, 200);
    const baseDesc = trimmedNote ? `${friend.name} · ${trimmedNote}` : `Borrow from ${friend.name}`;

    // 1. Happening-date Loan Inflow (stored in chosen Bank / Savings, attributed to Friend)
    const inflowEntry: Transaction = {
      id: createTransactionId(),
      date: trimmedHappening,
      description: baseDesc.slice(0, 300),
      type: 'inflow',
      amount: roundedTotal,
      status: trimmedHappening <= currentTodayKey ? 'confirmed' : 'pending',
      createdAt: baseTime,
      isLoan: true,
      loanGroupId,
      loanPrincipalAmount: roundedTotal,
      loanTerms: dueCount,
      sourceKind: 'friend',
      sourceId: friend.id,
      ...(selectedBank
        ? {
            paymentMethodAppId: selectedBank.id,
            loanDepositBankId: selectedBank.id,
          }
        : {}),
    };

    // 2. Due-date Outflows (reflected in Cashflow on each assigned due date)
    const outflowEntries: Transaction[] = dueDates.map((item, idx) => {
      const dueDate = item.date.trim();
      const isLast = idx === dueCount - 1;
      const principal = isLast
        ? roundCurrency(roundedTotal - basePrincipal * (dueCount - 1))
        : basePrincipal;
      const rawPct = item.interestPct.trim();
      const pct = rawPct === '' ? 0 : Number(rawPct);
      const interestAmt = pct > 0 ? roundCurrency(roundedTotal * (pct / 100)) : 0;
      const installmentAmt = roundCurrency(principal + interestAmt);

      const dueLabel = dueCount > 1 ? `Due ${idx + 1}/${dueCount}` : 'Due';
      const interestLabel = pct > 0 ? ` · +${pct}%` : '';

      return {
        id: createTransactionId(),
        date: dueDate,
        description: `${baseDesc} (${dueLabel}${interestLabel})`.slice(0, 300),
        type: 'outflow',
        amount: installmentAmt,
        status: dueDate <= currentTodayKey ? 'confirmed' : 'pending',
        createdAt: baseTime + idx + 1,
        isLoan: true,
        loanGroupId,
        loanPrincipalAmount: roundedTotal,
        loanTerms: dueCount,
        ...(pct > 0 ? { loanInterestPct: pct } : {}),
        sourceKind: 'friend',
        sourceId: friend.id,
      };
    });

    onSaveLoan({
      entries: [inflowEntry, ...outflowEntries],
      hasExplicitSource: true,
    });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/50 backdrop-blur-xs p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="friend-borrow-title"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-md max-h-[92vh] flex flex-col rounded-t-3xl sm:rounded-2xl bg-white border border-slate-200 shadow-2xl overflow-hidden"
      >
        <div className="sm:hidden w-10 h-1.5 bg-slate-300 rounded-full mx-auto mt-3 shrink-0" />

        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-100 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-9 h-9 rounded-xl overflow-hidden ring-1 ring-slate-200 shrink-0">
              <FunnyHumanAvatar logoId={friend.logoId} className="w-9 h-9" />
            </span>
            <div className="min-w-0">
              <h2
                id="friend-borrow-title"
                className="font-display text-base font-bold text-slate-900 leading-tight truncate"
              >
                Borrow Money
              </h2>
              <p className="text-[11px] font-medium text-slate-500 truncate">
                Cash Loan from {friend.name}
              </p>
            </div>
          </div>
          <button
            type="button"
            aria-label="Close borrow money modal"
            onClick={onClose}
            className="w-9 h-9 rounded-xl flex items-center justify-center text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 overflow-y-auto space-y-4">
          {/* Amount + Date Happened */}
          <div className="flex flex-row items-end gap-2.5">
            <div className="flex-1 min-w-0">
              <label
                htmlFor="friend-borrow-amount"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Amount (₱)
              </label>
              <div className="flex items-center h-11 rounded-xl bg-slate-50 border border-slate-200 focus-within:border-[#31b5ff] transition-colors">
                <span className="pl-3 pr-1.5 text-sm font-mono text-slate-500 select-none shrink-0">
                  ₱
                </span>
                <input
                  id="friend-borrow-amount"
                  type="text"
                  inputMode="decimal"
                  autoFocus
                  placeholder="0.00"
                  value={amountStr}
                  onChange={(e) => {
                    setAmountStr(e.target.value);
                    setError(null);
                  }}
                  className="flex-1 min-w-0 h-full pr-3 bg-transparent text-sm font-mono tabular-nums text-slate-800 placeholder:text-slate-400 focus:outline-none"
                />
              </div>
            </div>

            <div className="w-[148px] sm:w-[162px] shrink-0">
              <label
                htmlFor="friend-borrow-date"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Date Happened
              </label>
              <input
                id="friend-borrow-date"
                type="date"
                min="1970-01-01"
                max="2999-12-31"
                value={dateHappened}
                onChange={(e) => {
                  setDateHappened(e.target.value);
                  setError(null);
                }}
                className="w-full h-11 px-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs sm:text-sm font-mono tabular-nums text-slate-700 focus:outline-none focus:border-[#31b5ff]"
              />
            </div>
          </div>

          {/* Interest & Due Dates */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-700">
                {dueDates.length > 1
                  ? `Interest & Due Dates (${dueDates.length})`
                  : 'Interest & Due Date'}
              </span>
              {calculation.validTotal > 0 && (
                <span className="text-[11px] font-mono tabular-nums text-slate-500">
                  {formatPeso(calculation.splitPrincipal)} / due
                </span>
              )}
            </div>

            <div className="space-y-2">
              {dueDates.map((item, idx) => {
                const calc = calculation.installments[idx];
                return (
                  <div
                    key={idx}
                    className="rounded-xl border border-slate-200 bg-slate-50/70 p-2.5 space-y-1.5"
                  >
                    <div className="flex items-end gap-2">
                      <div className="flex-1 min-w-0">
                        <label
                          htmlFor={`friend-due-date-${idx}`}
                          className="block text-[11px] font-semibold text-slate-500 mb-1"
                        >
                          Due Date {idx + 1}
                        </label>
                        <input
                          id={`friend-due-date-${idx}`}
                          type="date"
                          min="1970-01-01"
                          max="2999-12-31"
                          value={item.date}
                          onChange={(e) => handleChangeDueDateAt(idx, e.target.value)}
                          className="w-full h-10 px-2.5 rounded-lg bg-white border border-slate-200 text-xs sm:text-sm font-mono tabular-nums text-slate-700 focus:outline-none focus:border-[#31b5ff]"
                        />
                      </div>

                      <div className="w-24 shrink-0">
                        <label
                          htmlFor={`friend-due-interest-${idx}`}
                          className="block text-[11px] font-semibold text-slate-500 mb-1"
                        >
                          Interest (%)
                        </label>
                        <div className="relative">
                          <input
                            id={`friend-due-interest-${idx}`}
                            type="text"
                            inputMode="decimal"
                            placeholder="0"
                            value={item.interestPct}
                            onChange={(e) => handleChangeInterestAt(idx, e.target.value)}
                            className="w-full h-10 pl-2.5 pr-6 rounded-lg bg-white border border-slate-200 text-xs sm:text-sm font-mono tabular-nums text-slate-700 placeholder:text-slate-400 focus:outline-none focus:border-[#31b5ff]"
                          />
                          <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs font-mono text-slate-400 pointer-events-none">
                            %
                          </span>
                        </div>
                      </div>

                      {dueDates.length > 1 && (
                        <button
                          type="button"
                          onClick={() => handleRemoveDueDateAt(idx)}
                          aria-label={`Remove Due Date ${idx + 1}`}
                          className="w-10 h-10 rounded-lg border border-rose-200 bg-rose-50/70 hover:bg-rose-100 text-[#ff0000] flex items-center justify-center shrink-0 transition-colors cursor-pointer"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      )}
                    </div>

                    {calculation.validTotal > 0 && calc && (
                      <div className="flex items-center justify-between gap-2 text-[11px] font-mono tabular-nums text-slate-500 pt-0.5 px-0.5">
                        <span>
                          Principal {formatPeso(calc.principal)}
                          {calc.pct > 0 && ` + ${calc.pct}% (${formatPeso(calc.interestAmount)})`}
                        </span>
                        <span className="font-semibold text-[#ff0000]">
                          -{formatPeso(calc.totalDue)}
                        </span>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            <button
              type="button"
              onClick={handleAddDueDate}
              className="w-full h-9 rounded-xl border border-dashed border-[#c084fc] bg-[#fae6ff]/60 hover:bg-[#fae6ff] text-xs font-semibold text-slate-800 inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Due Date
            </button>
          </div>

          {/* Savings Account to store it */}
          <div>
            <label
              htmlFor="friend-borrow-bank"
              className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 mb-1.5"
            >
              <Landmark className="w-3.5 h-3.5 text-[#0284C7] shrink-0" />
              <span>Store in Savings Account</span>
            </label>
            {savingsBanks.length === 1 ? (
              <div className="w-full h-11 px-3 rounded-xl bg-slate-50 border border-slate-200 text-xs sm:text-sm font-medium text-slate-700 flex items-center justify-between gap-2">
                <span className="truncate font-semibold text-slate-800">
                  {savingsBanks[0].bank.name}
                </span>
                <span className="font-mono tabular-nums text-slate-500 shrink-0">
                  {formatPeso(savingsBanks[0].currentBalance)}
                </span>
              </div>
            ) : sortedSavingsBanks.length > 1 ? (
              <select
                id="friend-borrow-bank"
                value={depositBankId}
                onChange={(e) => {
                  setDepositBankId(e.target.value);
                  recordRecentUse('app', e.target.value);
                  setError(null);
                }}
                className="w-full h-11 px-3 rounded-xl bg-slate-50 border border-slate-200 text-xs sm:text-sm font-medium text-slate-700 focus:outline-none focus:border-[#31b5ff] cursor-pointer"
              >
                {sortedSavingsBanks.map(({ bank, currentBalance }) => (
                  <option key={bank.id} value={bank.id}>
                    {bank.name} · {formatPeso(currentBalance)}
                  </option>
                ))}
              </select>
            ) : (
              <p className="rounded-xl bg-slate-50 border border-slate-200 px-3 py-2.5 text-xs text-slate-500">
                No savings account yet — inflow will be added directly to your main Cashflow balance.
              </p>
            )}
          </div>

          {/* Optional Note */}
          <div>
            <label
              htmlFor="friend-borrow-note"
              className="block text-xs font-semibold text-slate-700 mb-1.5"
            >
              Note <span className="font-normal text-slate-400">(optional)</span>
            </label>
            <input
              id="friend-borrow-note"
              type="text"
              placeholder={`e.g. Emergency cash from ${friend.name}`}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 text-xs sm:text-sm text-slate-700 placeholder:text-slate-400 focus:outline-none focus:border-[#31b5ff]"
            />
          </div>

          {/* Live Summary Banner */}
          {calculation.validTotal > 0 && (
            <div className="rounded-xl bg-[#fae6ff] border border-[#e6b8f5] px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs font-mono tabular-nums">
              <span className="text-slate-700 font-sans font-medium">
                Bank Inflow:{' '}
                <strong className="font-mono text-[#0284C7]">
                  +{formatPeso(calculation.validTotal)}
                </strong>
              </span>
              <span className="text-slate-700 font-sans font-medium">
                Total Due:{' '}
                <strong className="font-mono text-[#ff0000]">
                  -{formatPeso(calculation.totalRepayment)}
                </strong>
              </span>
            </div>
          )}

          {error && (
            <div className="flex items-start gap-2 rounded-xl bg-rose-50 border border-rose-200 px-3 py-2.5 text-xs font-medium text-[#ff0000]">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {/* Footer Actions */}
          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="h-10 px-4 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-600 transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="h-10 px-5 rounded-xl bg-[#31b5ff] hover:bg-[#18A4F5] text-white text-xs font-semibold shadow-sm shadow-[#31b5ff]/25 transition-colors cursor-pointer"
            >
              Save Loan
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
