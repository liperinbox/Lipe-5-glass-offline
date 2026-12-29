import React, { useEffect, useMemo, useState } from 'react';
import {
  CalendarDays,
  CheckCircle2,
  ChevronRight,
  ClipboardList,
  History,
  Trash2,
  X,
} from 'lucide-react';
import { TimeMachinePlan } from '../types/ledger';
import { formatPeso } from '../utils/currency';
import { getMonthName, isValidDateKey } from '../utils/date';
import { buildPlanPreviewItems } from '../utils/timeMachinePlans';

interface TimeMachinePlansModalProps {
  isOpen: boolean;
  plans: TimeMachinePlan[];
  isTimeMachineActive: boolean;
  activeDateKey: string;
  onToggleActivate: (plan: TimeMachinePlan, nextActivated: boolean) => void;
  onDeletePlan: (planId: string) => void;
  onClose: () => void;
}

function formatReadableDate(ymd: string): string {
  if (!isValidDateKey(ymd)) return ymd;
  const [y, m, d] = ymd.split('-').map(Number);
  return `${getMonthName(m, true)} ${d}, ${y}`;
}

export const TimeMachinePlansModal: React.FC<TimeMachinePlansModalProps> = ({
  isOpen,
  plans,
  isTimeMachineActive,
  activeDateKey,
  onToggleActivate,
  onDeletePlan,
  onClose,
}) => {
  const [selectedPlanId, setSelectedPlanId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const sortedPlans = useMemo(
    () => [...plans].sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0)),
    [plans]
  );

  const selectedPlan = useMemo(
    () => (selectedPlanId ? sortedPlans.find((p) => p.id === selectedPlanId) ?? null : null),
    [sortedPlans, selectedPlanId]
  );

  const pendingCount = useMemo(
    () => sortedPlans.filter((p) => !p.activated).length,
    [sortedPlans]
  );
  const activeCount = sortedPlans.length - pendingCount;

  useEffect(() => {
    if (!isOpen) {
      setSelectedPlanId(null);
      setConfirmDeleteId(null);
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (selectedPlanId) {
          setSelectedPlanId(null);
          setConfirmDeleteId(null);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, selectedPlanId, onClose]);

  if (!isOpen) return null;

  const previewItems = selectedPlan ? buildPlanPreviewItems(selectedPlan) : [];

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/50 backdrop-blur-xs p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="tm-plans-title"
      onClick={onClose}
    >
      {/* Main Plans List Window */}
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-lg max-h-[90vh] flex flex-col rounded-t-3xl sm:rounded-2xl bg-white border border-slate-200 shadow-2xl overflow-hidden"
      >
        <div className="sm:hidden w-10 h-1.5 bg-slate-300 rounded-full mx-auto mt-3 shrink-0" />

        {/* Header */}
        <div className="px-5 pt-4 pb-3.5 border-b border-slate-100 flex items-start justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-9 h-9 rounded-xl bg-[#E0F4FF] text-[#0284C7] inline-flex items-center justify-center shrink-0">
              <ClipboardList className="w-5 h-5" />
            </span>
            <div className="min-w-0">
              <h2
                id="tm-plans-title"
                className="text-base sm:text-lg font-bold text-slate-900 tracking-tight"
              >
                Plans
              </h2>
              <p className="text-xs text-slate-500">
                {sortedPlans.length === 0
                  ? 'Logged actions from Time Machine'
                  : `${pendingCount} planned · ${activeCount} activated`}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer shrink-0"
            aria-label="Close Plans"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Active Time Machine Info Strip */}
        {isTimeMachineActive && (
          <div className="mx-5 mt-3.5 rounded-xl bg-[#F0F9FF] border border-[#BAE6FD] px-3.5 py-2.5 flex items-start gap-2.5 shrink-0">
            <History className="w-4 h-4 text-[#0284C7] shrink-0 mt-0.5" />
            <p className="text-[11.5px] text-[#0369A1] leading-snug">
              Time Machine active (<span className="font-semibold">{formatReadableDate(activeDateKey)}</span>).
              Changes made here are staged as plans and won&apos;t save to Today until you activate them.
            </p>
          </div>
        )}

        {/* Plan Rows */}
        <div className="px-5 py-4 overflow-y-auto flex-1">
          {sortedPlans.length === 0 ? (
            <div className="py-10 px-4 text-center space-y-2.5">
              <div className="w-12 h-12 rounded-2xl bg-slate-100 text-slate-400 flex items-center justify-center mx-auto">
                <ClipboardList className="w-6 h-6" />
              </div>
              <p className="text-sm font-semibold text-slate-800">No plans logged yet</p>
              <p className="text-xs text-slate-500 max-w-xs mx-auto leading-relaxed">
                Open the Time Machine calendar and try adding, editing, or testing changes. Every
                action will be saved here as a plan you can toggle on in real time.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100 border border-slate-200/80 rounded-xl overflow-hidden bg-white">
              {sortedPlans.map((plan) => {
                const amountColor =
                  plan.txType === 'inflow'
                    ? 'text-[#0284C7]'
                    : plan.txType === 'outflow'
                      ? 'text-[#ff0000]'
                      : 'text-slate-800';
                const amountPrefix =
                  plan.amount > 0
                    ? plan.txType === 'inflow'
                      ? '+'
                      : plan.txType === 'outflow'
                        ? '-'
                        : ''
                    : '';

                return (
                  <button
                    key={plan.id}
                    type="button"
                    onClick={() => {
                      setSelectedPlanId(plan.id);
                      setConfirmDeleteId(null);
                    }}
                    className="w-full text-left px-3.5 py-3 hover:bg-slate-50/90 transition-colors flex items-center justify-between gap-3 cursor-pointer"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="text-[11px] font-semibold text-[#0284C7] truncate">
                          {plan.actionLabel}
                        </span>
                        {plan.activated && (
                          <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-emerald-700 shrink-0">
                            <CheckCircle2 className="w-3 h-3" />
                            Active
                          </span>
                        )}
                      </div>
                      <p className="text-sm font-semibold text-slate-900 truncate mt-0.5">
                        {plan.title}
                      </p>
                      <div className="flex items-center gap-1.5 text-[11px] text-slate-500 mt-0.5">
                        <CalendarDays className="w-3 h-3 text-slate-400 shrink-0" />
                        <span className="tabular-nums">{formatReadableDate(plan.date)}</span>
                        {plan.timeMachineDate !== plan.date && (
                          <>
                            <span className="text-slate-300" aria-hidden="true">
                              ·
                            </span>
                            <span className="text-slate-400 truncate">
                              from {formatReadableDate(plan.timeMachineDate)}
                            </span>
                          </>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <div className="text-right">
                        <p className={`text-sm font-mono tabular-nums font-bold ${amountColor}`}>
                          {plan.amount > 0 ? `${amountPrefix}${formatPeso(plan.amount)}` : '—'}
                        </p>
                        <p
                          className={`text-[10px] font-semibold mt-0.5 ${
                            plan.activated ? 'text-emerald-600' : 'text-slate-400'
                          }`}
                        >
                          {plan.activated ? 'Activated' : 'Inactive'}
                        </p>
                      </div>
                      <ChevronRight className="w-4 h-4 text-slate-300 shrink-0" />
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Plan Detail & Activation Toggle Popup */}
      {selectedPlan && (
        <div
          className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center bg-slate-900/45 backdrop-blur-[2px] p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="tm-plan-detail-title"
          onClick={(e) => {
            e.stopPropagation();
            setSelectedPlanId(null);
            setConfirmDeleteId(null);
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-md max-h-[88vh] flex flex-col rounded-t-3xl sm:rounded-2xl bg-white border border-slate-200 shadow-2xl overflow-hidden"
          >
            <div className="sm:hidden w-10 h-1.5 bg-slate-300 rounded-full mx-auto mt-3 shrink-0" />

            {/* Detail Header */}
            <div className="px-5 pt-4 pb-3 border-b border-slate-100 flex items-start justify-between gap-3 shrink-0">
              <div className="min-w-0">
                <span className="text-[11px] font-semibold text-[#0284C7]">
                  {selectedPlan.actionLabel}
                </span>
                <h3
                  id="tm-plan-detail-title"
                  className="text-base font-bold text-slate-900 mt-0.5 break-words"
                >
                  {selectedPlan.title}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => {
                  setSelectedPlanId(null);
                  setConfirmDeleteId(null);
                }}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer shrink-0"
                aria-label="Close Plan Details"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Detail Body */}
            <div className="px-5 py-4 overflow-y-auto space-y-4">
              {/* Key Metrics Row */}
              <div className="grid grid-cols-2 gap-2.5">
                <div className="rounded-xl bg-slate-50 border border-slate-200/80 px-3 py-2.5">
                  <p className="text-[10.5px] font-medium text-slate-500">Assigned Date</p>
                  <p className="text-xs font-bold text-slate-900 mt-0.5 tabular-nums">
                    {formatReadableDate(selectedPlan.date)}
                  </p>
                </div>
                <div className="rounded-xl bg-slate-50 border border-slate-200/80 px-3 py-2.5">
                  <p className="text-[10.5px] font-medium text-slate-500">Amount</p>
                  <p
                    className={`text-xs font-mono font-bold mt-0.5 tabular-nums ${
                      selectedPlan.txType === 'inflow'
                        ? 'text-[#0284C7]'
                        : selectedPlan.txType === 'outflow'
                          ? 'text-[#ff0000]'
                          : 'text-slate-900'
                    }`}
                  >
                    {selectedPlan.amount > 0
                      ? `${
                          selectedPlan.txType === 'inflow'
                            ? '+'
                            : selectedPlan.txType === 'outflow'
                              ? '-'
                              : ''
                        }${formatPeso(selectedPlan.amount)}`
                      : '—'}
                  </p>
                </div>
              </div>

              {/* Description */}
              <div className="space-y-1.5">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                  Description
                </p>
                <div className="rounded-xl border border-slate-200/80 bg-white px-3.5 py-3 text-xs text-slate-700 leading-relaxed">
                  {selectedPlan.description}
                </div>
                <p className="text-[11px] text-slate-400">
                  Logged while in Time Machine on {formatReadableDate(selectedPlan.timeMachineDate)}
                </p>
              </div>

              {/* Affected Entries Breakdown */}
              {previewItems.length > 0 && (
                <div className="space-y-1.5">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                    Scheduled Entries ({previewItems.length})
                  </p>
                  <div className="rounded-xl border border-slate-200/80 divide-y divide-slate-100 bg-slate-50/50">
                    {previewItems.map((item, idx) => (
                      <div
                        key={`preview-${idx}`}
                        className="px-3 py-2 flex items-center justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0">
                          <p className="font-semibold text-slate-800 truncate">{item.label}</p>
                          <p className="text-[10.5px] text-slate-500 tabular-nums">
                            {item.kind === 'added'
                              ? 'Add'
                              : item.kind === 'updated'
                                ? 'Update'
                                : 'Remove'}{' '}
                            · {formatReadableDate(item.date)}
                            {item.detail ? ` · ${item.detail}` : ''}
                          </p>
                        </div>
                        {item.amount !== undefined && item.amount > 0 && (
                          <span
                            className={`font-mono tabular-nums font-bold shrink-0 ${
                              item.txType === 'inflow'
                                ? 'text-[#0284C7]'
                                : item.txType === 'outflow'
                                  ? 'text-[#ff0000]'
                                  : 'text-slate-700'
                            }`}
                          >
                            {item.txType === 'inflow'
                              ? '+'
                              : item.txType === 'outflow'
                                ? '-'
                                : ''}
                            {formatPeso(item.amount)}
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Real-Time Activation Toggle */}
              <div
                className={`rounded-xl border px-3.5 py-3 flex items-center justify-between gap-3 transition-colors ${
                  selectedPlan.activated
                    ? 'bg-emerald-50/75 border-emerald-200'
                    : 'bg-slate-50 border-slate-200'
                }`}
              >
                <div className="min-w-0">
                  <p className="text-xs font-bold text-slate-900">Activate in Real Time</p>
                  <p className="text-[11px] text-slate-600 mt-0.5 leading-snug">
                    {selectedPlan.activated
                      ? 'Active on your live ledger based on its assigned dates. Toggle off to revert.'
                      : 'Toggle on to activate this plan in real time on its assigned dates.'}
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={selectedPlan.activated}
                  aria-label="Activate plan in real time"
                  onClick={() => onToggleActivate(selectedPlan, !selectedPlan.activated)}
                  className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#31b5ff] ${
                    selectedPlan.activated ? 'bg-emerald-500' : 'bg-slate-300'
                  }`}
                >
                  <span
                    className={`inline-block h-4.5 w-4.5 transform rounded-full bg-white shadow-sm transition-transform ${
                      selectedPlan.activated ? 'translate-x-[22px]' : 'translate-x-[3px]'
                    }`}
                  />
                </button>
              </div>
            </div>

            {/* Detail Footer */}
            <div className="px-5 py-3 border-t border-slate-100 bg-slate-50/70 flex items-center justify-between gap-2 shrink-0">
              {confirmDeleteId === selectedPlan.id ? (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      onDeletePlan(selectedPlan.id);
                      setSelectedPlanId(null);
                      setConfirmDeleteId(null);
                    }}
                    className="px-3 py-1.5 rounded-lg text-xs font-bold bg-rose-600 text-white hover:bg-rose-700 transition-colors cursor-pointer"
                  >
                    Confirm Delete
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteId(null)}
                    className="px-2.5 py-1.5 rounded-lg text-xs font-semibold text-slate-600 hover:bg-slate-200/70 cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmDeleteId(selectedPlan.id)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Delete Plan</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  setSelectedPlanId(null);
                  setConfirmDeleteId(null);
                }}
                className="px-4 py-1.5 rounded-xl text-xs font-bold bg-slate-900 text-white hover:bg-slate-800 transition-colors cursor-pointer"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
