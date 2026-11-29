import React, { useEffect, useMemo, useState } from 'react';
import { AlertCircle, Copy, X } from 'lucide-react';
import { STATUS_META, Transaction, TransactionStatus } from '../types/ledger';
import { cloneDateToOffsetMonth } from '../utils/date';
import { formatPeso } from '../utils/currency';
import { createTransactionId, incrementInstallmentDescription } from '../utils/parser';

interface CloneModalProps {
  isOpen: boolean;
  sourceTransactions: Transaction[];
  modeLabel: string;
  onClose: () => void;
  onConfirmClone: (newTransactions: Transaction[]) => void;
}

export const CloneModal: React.FC<CloneModalProps> = ({
  isOpen,
  sourceTransactions,
  modeLabel,
  onClose,
  onConfirmClone,
}) => {
  const [monthsCount, setMonthsCount] = useState<number>(3);
  const [incrementInstallments, setIncrementInstallments] = useState<boolean>(true);
  const [stopAtTotalInstallment, setStopAtTotalInstallment] = useState<boolean>(true);
  const [clonedStatus, setClonedStatus] = useState<TransactionStatus>('pending');

  useEffect(() => {
    if (isOpen) {
      setMonthsCount(3);
      setIncrementInstallments(true);
      setStopAtTotalInstallment(true);
      setClonedStatus('pending');
    }
  }, [isOpen]);

  const generatedPreview = useMemo(() => {
    const safeMonths = Math.min(60, Math.max(1, Number.isFinite(monthsCount) ? monthsCount : 1));
    const results: Transaction[] = [];
    const baseTime = Date.now();

    for (let offset = 1; offset <= safeMonths; offset++) {
      sourceTransactions.forEach((src, srcIdx) => {
        let nextDesc = src.description;
        if (incrementInstallments) {
          const inc = incrementInstallmentDescription(src.description, offset);
          if (inc.hasInstallment && inc.reachedLimit && stopAtTotalInstallment) {
            return;
          }
          nextDesc = inc.text;
        }
        const nextDate = cloneDateToOffsetMonth(src.date, offset);
        results.push({
          id: createTransactionId(),
          date: nextDate,
          description: nextDesc,
          type: src.type,
          amount: src.amount,
          status: clonedStatus,
          createdAt: baseTime + offset * 1000 + srcIdx,
        });
      });
    }
    return results;
  }, [
    sourceTransactions,
    monthsCount,
    incrementInstallments,
    stopAtTotalInstallment,
    clonedStatus,
  ]);

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (generatedPreview.length === 0) return;
    onConfirmClone(generatedPreview);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/50 backdrop-blur-xs p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="clone-modal-title"
    >
      <div className="w-full sm:max-w-2xl max-h-[92vh] flex flex-col rounded-t-3xl sm:rounded-2xl bg-white border border-slate-200 shadow-2xl overflow-hidden">
        <div className="sm:hidden w-10 h-1.5 bg-slate-300 rounded-full mx-auto mt-3 shrink-0" />
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 shrink-0">
          <div>
            <h2 id="clone-modal-title" className="font-display text-lg font-bold text-[#0284C7]">
              Multi-Month Clone & Repeat
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Source: <strong className="text-gray-600">{modeLabel}</strong> (
              {sourceTransactions.length}{' '}
              {sourceTransactions.length === 1 ? 'transaction' : 'transactions'})
            </p>
          </div>
          <button
            type="button"
            aria-label="Close modal"
            onClick={onClose}
            className="w-10 h-10 flex items-center justify-center rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 overflow-y-auto space-y-5">
          {sourceTransactions.length === 0 ? (
            <div className="flex items-center gap-2 text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-xl p-4">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>Select at least one transaction or switch to a month with entries to clone.</span>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor="clone-months"
                    className="block text-xs font-semibold text-slate-700 mb-1.5"
                  >
                    Repeat Across Future Months (1–60)
                  </label>
                  <div className="flex items-center gap-3">
                    <input
                      id="clone-months"
                      type="number"
                      min={1}
                      max={60}
                      value={monthsCount}
                      onChange={(e) =>
                        setMonthsCount(Math.min(60, Math.max(1, Number(e.target.value) || 1)))
                      }
                      className="w-24 h-11 px-3 rounded-xl bg-slate-50 border border-slate-200 text-sm font-mono tabular-nums text-gray-600 focus:outline-none focus:border-[#31b5ff]"
                    />
                    <input
                      type="range"
                      min={1}
                      max={60}
                      value={monthsCount}
                      onChange={(e) => setMonthsCount(Number(e.target.value))}
                      aria-label="Repeat months slider"
                      className="flex-1 accent-[#31b5ff] cursor-pointer"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="clone-status"
                    className="block text-xs font-semibold text-slate-700 mb-1.5"
                  >
                    Cloned Entry Status
                  </label>
                  <select
                    id="clone-status"
                    value={clonedStatus}
                    onChange={(e) => setClonedStatus(e.target.value as TransactionStatus)}
                    className="w-full h-11 px-3 rounded-xl bg-slate-50 border border-slate-200 text-sm text-gray-600 focus:outline-none focus:border-[#31b5ff]"
                  >
                    {(['pending', 'confirmed', 'missed'] as const).map((st) => (
                      <option key={st} value={st}>
                        {STATUS_META[st].emoji} {STATUS_META[st].label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="space-y-2.5 rounded-xl bg-[#F4F8FC] border border-slate-200 p-4">
                <label className="flex items-start gap-3 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={incrementInstallments}
                    onChange={(e) => setIncrementInstallments(e.target.checked)}
                    className="mt-0.5 w-4 h-4 rounded border-slate-300 accent-[#31b5ff]"
                  />
                  <span className="text-xs text-slate-700">
                    <strong className="text-gray-600">Auto-increment installment counters</strong>{' '}
                    (e.g., <span className="font-mono text-[#0284C7]">8/12 → 9/12</span> each
                    month)
                  </span>
                </label>

                {incrementInstallments && (
                  <label className="flex items-start gap-3 cursor-pointer pl-7">
                    <input
                      type="checkbox"
                      checked={stopAtTotalInstallment}
                      onChange={(e) => setStopAtTotalInstallment(e.target.checked)}
                      className="mt-0.5 w-4 h-4 rounded border-slate-300 accent-[#31b5ff]"
                    />
                    <span className="text-xs text-slate-600">
                      Automatically stop cloning an installment once it reaches its final term (e.g.
                      12/12)
                    </span>
                  </label>
                )}

                <p className="text-[11px] text-slate-500 pt-1">
                  Month-end dates (28/29/30/31) are automatically clamped to each target month's
                  valid calendar length.
                </p>
              </div>

              <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-700 font-semibold">
                    Preview ({generatedPreview.length} new rows will be created)
                  </span>
                  {generatedPreview.length > 25 && (
                    <span className="text-slate-500">Showing first 25</span>
                  )}
                </div>
                <div className="max-h-48 overflow-y-auto divide-y divide-slate-200 text-xs font-mono">
                  {generatedPreview.slice(0, 25).map((item) => (
                    <div key={item.id} className="py-1.5 flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="text-slate-500 shrink-0">{item.date}</span>
                        <span className="text-gray-600 font-sans truncate">
                          {item.description}
                        </span>
                      </div>
                      <span
                        className={`shrink-0 font-semibold ${
                          item.type === 'inflow' ? 'text-emerald-700' : 'text-[#ff0000]'
                        }`}
                      >
                        {item.type === 'inflow' ? '+' : '-'}
                        {formatPeso(item.amount)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}

          <div className="flex items-center justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-5 py-3 min-h-[44px] rounded-[14px] lg-glass-control text-sm font-semibold text-[#525866] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={generatedPreview.length === 0}
              className="inline-flex items-center gap-1.5 px-6 py-3 min-h-[44px] rounded-full lg-btn-primary disabled:opacity-40 disabled:cursor-not-allowed font-semibold text-sm cursor-pointer"
            >
              <Copy className="w-4 h-4" />
              Clone {generatedPreview.length} entries
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
