import React, { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Check, Minimize2, PiggyBank, Plus, Trash2, X } from 'lucide-react';
import { CalendarEvent } from '../types/ledger';
import { sortEventsByNearest } from '../utils/calendarSync';
import { formatPeso, parseNumericInput } from '../utils/currency';
import { isValidDateKey } from '../utils/date';
import { createTransactionId } from '../utils/parser';
import { formatShortDueDate } from '../utils/paymentPriority';
import { ConfirmDeleteModal } from './ConfirmDeleteModal';

interface MeEventsSheetProps {
  events: CalendarEvent[];
  todayKey: string;
  calendarEnabled?: boolean;
  onSaveEvent: (event: CalendarEvent) => void;
  onDeleteEvent: (eventId: string) => void;
}

const MINIMIZED_STORAGE_KEY = 'pesoledger_me_events_minimized_v1';

function roundPeso(val: number): number {
  return Math.round(val * 100) / 100;
}

function getEventBudget(ev: CalendarEvent): number {
  return typeof ev.amount === 'number' && Number.isFinite(ev.amount) && ev.amount > 0
    ? roundPeso(ev.amount)
    : 0;
}

function getEventSaved(ev: CalendarEvent): number {
  return typeof ev.savedAmount === 'number' && Number.isFinite(ev.savedAmount) && ev.savedAmount > 0
    ? roundPeso(ev.savedAmount)
    : 0;
}

function loadInitialMinimized(): boolean {
  try {
    const raw = window.localStorage.getItem(MINIMIZED_STORAGE_KEY);
    if (raw === 'false') return false;
    if (raw === 'true') return true;
  } catch {
    // Ignore storage read errors
  }
  return true;
}

export const MeEventsSheet: React.FC<MeEventsSheetProps> = ({
  events,
  todayKey,
  calendarEnabled = true,
  onSaveEvent,
  onDeleteEvent,
}) => {
  const [isMinimized, setIsMinimized] = useState<boolean>(loadInitialMinimized);
  const [selectedEventId, setSelectedEventId] = useState<string | null>(null);
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [pendingDeleteEvent, setPendingDeleteEvent] = useState<CalendarEvent | null>(null);

  // Add Event modal form state
  const [nameInput, setNameInput] = useState('');
  const [dateInput, setDateInput] = useState(todayKey);
  const [budgetInput, setBudgetInput] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  // Piggy Bank modal state
  const [piggyEventId, setPiggyEventId] = useState<string | null>(null);
  const [piggyMode, setPiggyMode] = useState<'add' | 'take'>('add');
  const [piggyAmountInput, setPiggyAmountInput] = useState('');
  const [piggyError, setPiggyError] = useState<string | null>(null);

  const toggleMinimized = () => {
    setIsMinimized((prev) => {
      const next = !prev;
      if (next) setSelectedEventId(null);
      try {
        window.localStorage.setItem(MINIMIZED_STORAGE_KEY, String(next));
      } catch {
        // Ignore storage write errors
      }
      return next;
    });
  };

  const sortedEvents = useMemo(
    () => sortEventsByNearest(events, todayKey),
    [events, todayKey]
  );

  const piggyEvent = useMemo(
    () => (piggyEventId ? events.find((e) => e.id === piggyEventId) ?? null : null),
    [events, piggyEventId]
  );

  const todayYear = todayKey.slice(0, 4);

  const openAddModal = () => {
    setNameInput('');
    setDateInput(todayKey);
    setBudgetInput('');
    setFormError(null);
    setAddModalOpen(true);
  };

  const openPiggyModal = (ev: CalendarEvent) => {
    const budget = getEventBudget(ev);
    const saved = getEventSaved(ev);
    const full = budget > 0 && saved >= budget;
    setPiggyEventId(ev.id);
    setPiggyMode(full && saved > 0 ? 'take' : 'add');
    setPiggyAmountInput('');
    setPiggyError(null);
  };

  const closePiggyModal = () => {
    setPiggyEventId(null);
    setPiggyAmountInput('');
    setPiggyError(null);
  };

  const applyPiggyDelta = (ev: CalendarEvent, mode: 'add' | 'take', deltaAmount: number) => {
    const budget = getEventBudget(ev);
    const currentSaved = getEventSaved(ev);
    let nextSaved = currentSaved;

    if (mode === 'add') {
      if (budget > 0 && currentSaved >= budget) {
        setPiggyError('Piggy bank is full');
        return false;
      }
      nextSaved = roundPeso(currentSaved + deltaAmount);
      if (budget > 0) {
        nextSaved = Math.min(budget, nextSaved);
      }
    } else {
      nextSaved = Math.max(0, roundPeso(currentSaved - deltaAmount));
    }

    const updated: CalendarEvent = {
      ...ev,
      updatedAt: Date.now(),
    };
    if (nextSaved > 0) {
      updated.savedAmount = nextSaved;
    } else {
      delete updated.savedAmount;
    }

    onSaveEvent(updated);
    return true;
  };

  const handlePiggySubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!piggyEvent) return;

    const budget = getEventBudget(piggyEvent);
    const saved = getEventSaved(piggyEvent);

    if (piggyMode === 'add' && budget > 0 && saved >= budget) {
      setPiggyError('Piggy bank is full');
      return;
    }

    const parsed = parseNumericInput(piggyAmountInput);
    if (!Number.isFinite(parsed) || parsed <= 0) {
      setPiggyError('Enter an amount');
      return;
    }

    const cleanVal = roundPeso(parsed);
    const ok = applyPiggyDelta(piggyEvent, piggyMode, cleanVal);
    if (ok) {
      closePiggyModal();
    }
  };

  const handleSaveNewEvent = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = nameInput.trim().slice(0, 140);
    if (!cleanName) {
      setFormError('Enter event name');
      return;
    }
    if (!isValidDateKey(dateInput)) {
      setFormError('Select a valid date');
      return;
    }
    const parsedBudget = budgetInput.trim() ? parseNumericInput(budgetInput) : 0;
    const cleanBudget =
      Number.isFinite(parsedBudget) && parsedBudget > 0 ? roundPeso(parsedBudget) : 0;

    const now = Date.now();
    const nextEvent: CalendarEvent = {
      id: createTransactionId(),
      date: dateInput,
      title: cleanName,
      txType: 'outflow',
      ...(cleanBudget > 0 ? { amount: cleanBudget } : {}),
      reflectInCashflow: false,
      createdAt: now,
      updatedAt: now,
    };

    onSaveEvent(nextEvent);
    setAddModalOpen(false);
  };

  const handleToggleCashflow = (ev: CalendarEvent) => {
    const currentlyActive = Boolean(ev.reflectInCashflow && calendarEnabled);
    onSaveEvent({
      ...ev,
      txType: ev.txType ?? 'outflow',
      reflectInCashflow: !currentlyActive,
      updatedAt: Date.now(),
    });
  };

  // Piggy modal derived metrics
  const piggyBudget = piggyEvent ? getEventBudget(piggyEvent) : 0;
  const piggySaved = piggyEvent ? getEventSaved(piggyEvent) : 0;
  const piggyIsFull = piggyBudget > 0 && piggySaved >= piggyBudget;
  const piggyRemaining = piggyBudget > 0 ? Math.max(0, roundPeso(piggyBudget - piggySaved)) : 0;
  const piggyPct =
    piggyBudget > 0
      ? Math.min(100, Math.round((piggySaved / piggyBudget) * 100))
      : piggySaved > 0
        ? 100
        : 0;

  return (
    <>
      {isMinimized ? (
        <div
          role="button"
          tabIndex={0}
          aria-expanded={false}
          aria-label="Expand events sheet"
          onClick={toggleMinimized}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              toggleMinimized();
            }
          }}
          className="rounded-[24px] lg-sheet lg-refract-edge px-4 sm:px-6 py-4 flex items-center justify-between gap-3 cursor-pointer hover:bg-white/60 transition-colors"
        >
          <h2 className="font-display text-sm sm:text-base font-bold tracking-wide text-[#31b5ff] uppercase">
            events
          </h2>
          <span className="text-xs font-medium text-slate-500 tabular-nums whitespace-nowrap">
            {sortedEvents.length} {sortedEvents.length === 1 ? 'event' : 'events'}
          </span>
        </div>
      ) : (
        <section className="rounded-[28px] lg-sheet lg-refract-edge p-4 sm:p-5 space-y-3">
          <div className="flex items-center justify-between gap-3">
            <h2 className="font-display text-sm sm:text-base font-bold tracking-wide text-[#31b5ff] uppercase">
              events
            </h2>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                aria-label="Add event"
                title="Add event"
                onClick={openAddModal}
                className="p-1.5 text-[#31b5ff] hover:text-[#0284C7] active:scale-90 transition-all cursor-pointer flex items-center justify-center"
              >
                <Plus className="w-5 h-5" strokeWidth={2.4} />
              </button>

              <button
                type="button"
                aria-label="Minimize events sheet"
                title="Minimize events sheet"
                onClick={toggleMinimized}
                className="w-8 h-8 rounded-xl bg-white/80 hover:bg-white border border-slate-200/90 text-slate-500 hover:text-slate-900 flex items-center justify-center transition-colors cursor-pointer shrink-0"
              >
                <Minimize2 className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {sortedEvents.length === 0 ? (
            <p className="py-3 text-center text-xs text-slate-400">No events yet</p>
          ) : (
            <div className="space-y-1.5">
              {sortedEvents.map((ev) => {
                const isSelected = selectedEventId === ev.id;
                const isActiveInCashflow = Boolean(ev.reflectInCashflow && calendarEnabled);
                const isPast = ev.date < todayKey;
                const includeYear = ev.date.slice(0, 4) !== todayYear;
                const budgetVal = getEventBudget(ev);
                const savedVal = getEventSaved(ev);
                const isFull = budgetVal > 0 && savedVal >= budgetVal;
                const pct =
                  budgetVal > 0
                    ? Math.min(100, Math.round((savedVal / budgetVal) * 100))
                    : savedVal > 0
                      ? 100
                      : 0;

                return (
                  <motion.div
                    key={ev.id}
                    layout
                    animate={{
                      scale: isSelected ? 1.015 : 1,
                      y: isSelected ? -2 : 0,
                    }}
                    transition={{ type: 'spring', stiffness: 460, damping: 32 }}
                    role="button"
                    tabIndex={0}
                    aria-expanded={isSelected}
                    onClick={() => setSelectedEventId((prev) => (prev === ev.id ? null : ev.id))}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setSelectedEventId((prev) => (prev === ev.id ? null : ev.id));
                      }
                    }}
                    className={`relative overflow-hidden rounded-2xl px-3 py-2.5 flex items-center justify-between gap-2.5 border transition-colors cursor-pointer select-none ${
                      isSelected
                        ? isFull
                          ? 'bg-white border-emerald-400/80 shadow-[0_8px_22px_-6px_rgba(16,185,129,0.28)] relative z-10'
                          : 'bg-white border-[#31b5ff]/60 shadow-[0_8px_22px_-6px_rgba(49,181,255,0.28)] relative z-10'
                        : isFull
                          ? 'bg-white/85 border-emerald-200/80 hover:bg-white'
                          : 'bg-white/75 border-slate-200/70 hover:bg-white'
                    } ${isPast && !isSelected ? 'opacity-65' : ''}`}
                  >
                    {/* Piggy Bank Liquid Fill Backdrop */}
                    {pct > 0 && (
                      <div
                        aria-hidden="true"
                        style={{ width: `${pct}%` }}
                        className={`pointer-events-none absolute inset-y-0 left-0 transition-[width] duration-300 ease-out ${
                          isFull ? 'bg-emerald-500/12' : 'bg-[#31b5ff]/10'
                        }`}
                      />
                    )}

                    {/* Piggy Bank Bottom Progress Edge */}
                    {budgetVal > 0 && (
                      <div
                        aria-hidden="true"
                        className="pointer-events-none absolute bottom-0 inset-x-0 h-[3px] bg-slate-200/50"
                      >
                        <div
                          style={{ width: `${pct}%` }}
                          className={`h-full transition-[width] duration-300 ease-out ${
                            isFull ? 'bg-emerald-500' : 'bg-[#31b5ff]'
                          }`}
                        />
                      </div>
                    )}

                    <div className="relative z-10 min-w-0 flex-1">
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className={`text-[11px] font-mono tabular-nums font-semibold shrink-0 ${
                            isPast ? 'text-slate-400' : isFull ? 'text-emerald-600' : 'text-[#0284C7]'
                          }`}
                        >
                          {formatShortDueDate(ev.date, includeYear)}
                        </span>
                        <p className="text-xs sm:text-sm font-semibold text-slate-800 truncate">
                          {ev.title}
                        </p>
                      </div>

                      {(budgetVal > 0 || savedVal > 0) && (
                        <div className="mt-0.5 flex items-center gap-1.5 text-[10.5px] font-mono tabular-nums">
                          {isFull ? (
                            <span className="inline-flex items-center gap-1 font-semibold text-emerald-600">
                              <Check className="w-3 h-3 shrink-0" strokeWidth={2.8} />
                              <span>Full · {formatPeso(savedVal)}</span>
                            </span>
                          ) : budgetVal > 0 ? (
                            <span className="text-slate-500 truncate">
                              <span className={savedVal > 0 ? 'font-semibold text-[#0284C7]' : ''}>
                                {formatPeso(savedVal)}
                              </span>
                              {' / '}
                              {formatPeso(budgetVal)}
                              {' · '}
                              {pct}%
                            </span>
                          ) : (
                            <span className="font-semibold text-[#0284C7]">
                              Saved {formatPeso(savedVal)}
                            </span>
                          )}
                        </div>
                      )}
                    </div>

                    <div className="relative z-10 flex items-center gap-1.5 shrink-0 overflow-hidden">
                      <motion.span
                        layout
                        transition={{ type: 'spring', stiffness: 460, damping: 34 }}
                        className={`text-xs sm:text-sm font-mono tabular-nums font-bold ${
                          isFull
                            ? 'text-emerald-600'
                            : budgetVal > 0
                              ? isActiveInCashflow
                                ? 'text-[#0284C7]'
                                : 'text-slate-800'
                              : savedVal > 0
                                ? 'text-[#0284C7]'
                                : 'text-slate-400'
                        }`}
                      >
                        {budgetVal > 0
                          ? formatPeso(budgetVal)
                          : savedVal > 0
                            ? formatPeso(savedVal)
                            : '—'}
                      </motion.span>

                      <button
                        type="button"
                        aria-label={
                          isFull
                            ? `${ev.title} piggy bank full — adjust savings`
                            : `Add money to ${ev.title} piggy bank`
                        }
                        title={isFull ? 'Piggy bank full' : 'Add to piggy bank'}
                        onClick={(e) => {
                          e.stopPropagation();
                          openPiggyModal(ev);
                        }}
                        className={`w-7 h-7 rounded-lg flex items-center justify-center transition-colors cursor-pointer shrink-0 ${
                          isFull
                            ? 'bg-emerald-50 text-emerald-600 hover:bg-emerald-100'
                            : 'bg-[#E0F4FF]/80 text-[#0284C7] hover:bg-[#31b5ff] hover:text-white'
                        }`}
                      >
                        <PiggyBank className="w-3.5 h-3.5" />
                      </button>

                      <AnimatePresence initial={false}>
                        {isSelected && (
                          <motion.div
                            key="event-actions"
                            initial={{ opacity: 0, width: 0, x: 10 }}
                            animate={{ opacity: 1, width: 'auto', x: 0 }}
                            exit={{ opacity: 0, width: 0, x: 10 }}
                            transition={{ duration: 0.18, ease: 'easeOut' }}
                            className="flex items-center gap-1.5 pl-1 border-l border-slate-200/80 overflow-hidden"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <button
                              type="button"
                              role="switch"
                              aria-checked={isActiveInCashflow}
                              aria-label={
                                isActiveInCashflow
                                  ? `Deactivate ${ev.title} on main cashflow`
                                  : `Activate ${ev.title} on main cashflow`
                              }
                              title={
                                isActiveInCashflow ? 'Active on Cashflow' : 'Activate on Cashflow'
                              }
                              onClick={(e) => {
                                e.stopPropagation();
                                handleToggleCashflow(ev);
                              }}
                              className={`relative w-9 h-5 rounded-full transition-colors cursor-pointer shrink-0 flex items-center px-0.5 ${
                                isActiveInCashflow ? 'bg-[#31b5ff]' : 'bg-slate-200'
                              }`}
                            >
                              <span
                                className={`w-4 h-4 rounded-full bg-white shadow-xs transition-transform ${
                                  isActiveInCashflow ? 'translate-x-4' : 'translate-x-0'
                                }`}
                              />
                            </button>

                            <button
                              type="button"
                              aria-label={`Delete ${ev.title}`}
                              title="Delete"
                              onClick={(e) => {
                                e.stopPropagation();
                                setPendingDeleteEvent(ev);
                              }}
                              className="w-7 h-7 rounded-lg text-[#ff0000] hover:bg-rose-50 flex items-center justify-center transition-colors cursor-pointer shrink-0"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </motion.div>
                        )}
                      </AnimatePresence>
                    </div>
                  </motion.div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* Floating Event Piggy Bank Window */}
      <AnimatePresence>
        {piggyEvent && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={closePiggyModal}
              className="absolute inset-0 bg-slate-900/40 backdrop-blur-[3px]"
            />

            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 8 }}
              transition={{ duration: 0.15 }}
              role="dialog"
              aria-modal="true"
              aria-label={`${piggyEvent.title} piggy bank`}
              className="relative z-10 w-full max-w-xs rounded-2xl bg-white border border-slate-200/80 shadow-2xl overflow-hidden"
            >
              <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <PiggyBank
                    className={`w-4 h-4 shrink-0 ${
                      piggyIsFull ? 'text-emerald-600' : 'text-[#0284C7]'
                    }`}
                  />
                  <h3 className="font-display text-sm font-bold text-slate-900 truncate">
                    {piggyEvent.title}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={closePiggyModal}
                  aria-label="Close"
                  className="w-7 h-7 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 flex items-center justify-center cursor-pointer shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <form onSubmit={handlePiggySubmit} className="p-4 space-y-3">
                {/* Compact Piggy Bank Fill Meter */}
                <div className="space-y-1.5">
                  <div className="flex items-baseline justify-between gap-2 font-mono tabular-nums">
                    <span
                      className={`text-lg font-bold ${
                        piggyIsFull ? 'text-emerald-600' : 'text-slate-900'
                      }`}
                    >
                      {formatPeso(piggySaved)}
                    </span>
                    <span className="text-xs font-semibold text-slate-400">
                      {piggyBudget > 0 ? `/ ${formatPeso(piggyBudget)}` : 'No budget'}
                    </span>
                  </div>

                  {piggyBudget > 0 && (
                    <>
                      <div
                        className="h-2 w-full rounded-full bg-slate-100 overflow-hidden"
                        role="progressbar"
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-valuenow={piggyPct}
                      >
                        <div
                          style={{ width: `${piggyPct}%` }}
                          className={`h-full rounded-full transition-[width] duration-300 ease-out ${
                            piggyIsFull ? 'bg-emerald-500' : 'bg-[#31b5ff]'
                          }`}
                        />
                      </div>
                      <div className="flex items-center justify-between text-[11px] font-mono tabular-nums">
                        <span
                          className={
                            piggyIsFull ? 'font-semibold text-emerald-600' : 'text-slate-500'
                          }
                        >
                          {piggyIsFull ? 'Full' : `${formatPeso(piggyRemaining)} left`}
                        </span>
                        <span className="text-slate-400">{piggyPct}%</span>
                      </div>
                    </>
                  )}
                </div>

                {/* Add / Take Mode Switch */}
                <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-slate-100">
                  <button
                    type="button"
                    onClick={() => {
                      setPiggyMode('add');
                      setPiggyError(null);
                    }}
                    className={`py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                      piggyMode === 'add'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-500 hover:text-slate-800'
                    }`}
                  >
                    Add
                  </button>
                  <button
                    type="button"
                    disabled={piggySaved <= 0}
                    onClick={() => {
                      setPiggyMode('take');
                      setPiggyError(null);
                    }}
                    className={`py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                      piggyMode === 'take'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-500 hover:text-slate-800'
                    }`}
                  >
                    Take
                  </button>
                </div>

                {piggyMode === 'add' && piggyIsFull ? (
                  <div className="rounded-xl bg-emerald-50 border border-emerald-200/80 px-3 py-2.5 text-center text-xs font-semibold text-emerald-700 flex items-center justify-center gap-1.5">
                    <Check className="w-3.5 h-3.5 shrink-0" strokeWidth={2.6} />
                    <span>Goal reached</span>
                  </div>
                ) : (
                  <>
                    <div>
                      <div className="relative">
                        <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 font-mono text-xs font-bold text-slate-400">
                          ₱
                        </span>
                        <input
                          type="text"
                          inputMode="decimal"
                          autoFocus
                          placeholder="0.00"
                          value={piggyAmountInput}
                          onChange={(e) => {
                            setPiggyAmountInput(e.target.value);
                            setPiggyError(null);
                          }}
                          className="w-full h-10 pl-7 pr-3 rounded-xl bg-slate-50 border border-slate-200 font-mono tabular-nums text-sm font-semibold text-slate-900 focus:bg-white focus:outline-none focus:border-[#31b5ff]"
                        />
                      </div>

                      {/* Quick Presets */}
                      <div className="mt-2 flex items-center gap-1.5 flex-wrap">
                        {piggyMode === 'add' ? (
                          <>
                            {[100, 500, 1000].map((preset) => (
                              <button
                                key={preset}
                                type="button"
                                onClick={() => {
                                  const next =
                                    piggyBudget > 0 ? Math.min(preset, piggyRemaining) : preset;
                                  setPiggyAmountInput(String(next));
                                  setPiggyError(null);
                                }}
                                className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200/80 text-[11px] font-mono tabular-nums font-semibold text-slate-700 cursor-pointer transition-colors"
                              >
                                +{preset >= 1000 ? `${preset / 1000}k` : preset}
                              </button>
                            ))}
                            {piggyBudget > 0 && piggyRemaining > 0 && (
                              <button
                                type="button"
                                onClick={() => {
                                  setPiggyAmountInput(String(piggyRemaining));
                                  setPiggyError(null);
                                }}
                                className="px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-[11px] font-semibold text-emerald-700 cursor-pointer transition-colors"
                              >
                                Fill
                              </button>
                            )}
                          </>
                        ) : (
                          <>
                            {[100, 500].map((preset) => (
                              <button
                                key={preset}
                                type="button"
                                onClick={() => {
                                  setPiggyAmountInput(String(Math.min(preset, piggySaved)));
                                  setPiggyError(null);
                                }}
                                className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200/80 text-[11px] font-mono tabular-nums font-semibold text-slate-700 cursor-pointer transition-colors"
                              >
                                −{preset}
                              </button>
                            ))}
                            <button
                              type="button"
                              onClick={() => {
                                setPiggyAmountInput(String(piggySaved));
                                setPiggyError(null);
                              }}
                              className="px-2.5 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-[11px] font-semibold text-rose-600 cursor-pointer transition-colors"
                            >
                              Empty
                            </button>
                          </>
                        )}
                      </div>
                    </div>

                    {piggyError && (
                      <p className="text-[11px] font-medium text-rose-600">{piggyError}</p>
                    )}

                    <div className="flex items-center justify-end gap-2 pt-0.5">
                      <button
                        type="button"
                        onClick={closePiggyModal}
                        className="px-3.5 min-h-[36px] rounded-xl bg-slate-100 hover:bg-slate-200/80 text-slate-600 text-xs font-semibold cursor-pointer transition-colors"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        className="px-4 min-h-[36px] rounded-full lg-btn-primary text-xs font-semibold cursor-pointer"
                      >
                        {piggyMode === 'add' ? 'Store' : 'Take'}
                      </button>
                    </div>
                  </>
                )}
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Floating Add Event Window */}
      <AnimatePresence>
        {addModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setAddModalOpen(false)}
              className="absolute inset-0 bg-slate-900/40 backdrop-blur-[3px]"
            />

            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 8 }}
              transition={{ duration: 0.15 }}
              role="dialog"
              aria-modal="true"
              aria-label="Add Event"
              className="relative z-10 w-full max-w-xs rounded-2xl bg-white border border-slate-200/80 shadow-2xl overflow-hidden"
            >
              <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between gap-2">
                <h3 className="font-display text-sm font-bold text-slate-900">New Event</h3>
                <button
                  type="button"
                  onClick={() => setAddModalOpen(false)}
                  aria-label="Close"
                  className="w-7 h-7 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 flex items-center justify-center cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <form onSubmit={handleSaveNewEvent} className="p-4 space-y-3">
                <div>
                  <label
                    htmlFor="me-event-name"
                    className="block text-[11px] font-semibold text-slate-600 mb-1"
                  >
                    Event name
                  </label>
                  <input
                    id="me-event-name"
                    type="text"
                    autoFocus
                    maxLength={140}
                    placeholder="Event name"
                    value={nameInput}
                    onChange={(e) => {
                      setNameInput(e.target.value);
                      setFormError(null);
                    }}
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-sm font-medium text-slate-900 focus:bg-white focus:outline-none focus:border-[#31b5ff]"
                    required
                  />
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label
                      htmlFor="me-event-date"
                      className="block text-[11px] font-semibold text-slate-600 mb-1"
                    >
                      Date
                    </label>
                    <input
                      id="me-event-date"
                      type="date"
                      value={dateInput}
                      onChange={(e) => {
                        setDateInput(e.target.value);
                        setFormError(null);
                      }}
                      className="w-full px-2.5 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs font-semibold tabular-nums text-slate-900 focus:bg-white focus:outline-none focus:border-[#31b5ff]"
                      required
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="me-event-budget"
                      className="block text-[11px] font-semibold text-slate-600 mb-1"
                    >
                      Budget (₱)
                    </label>
                    <input
                      id="me-event-budget"
                      type="text"
                      inputMode="decimal"
                      placeholder="0.00"
                      value={budgetInput}
                      onChange={(e) => {
                        setBudgetInput(e.target.value);
                        setFormError(null);
                      }}
                      className="w-full px-2.5 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs font-mono tabular-nums font-semibold text-slate-900 focus:bg-white focus:outline-none focus:border-[#31b5ff]"
                    />
                  </div>
                </div>

                {formError && (
                  <p className="text-[11px] font-medium text-rose-600">{formError}</p>
                )}

                <div className="flex items-center justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setAddModalOpen(false)}
                    className="px-3.5 min-h-[36px] rounded-xl bg-slate-100 hover:bg-slate-200/80 text-slate-600 text-xs font-semibold cursor-pointer transition-colors"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="px-4 min-h-[36px] rounded-full lg-btn-primary text-xs font-semibold cursor-pointer"
                  >
                    Save
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      <ConfirmDeleteModal
        isOpen={pendingDeleteEvent !== null}
        title="Delete Event"
        message={
          pendingDeleteEvent ? (
            <>
              Delete{' '}
              <span className="font-semibold text-gray-600">
                &ldquo;{pendingDeleteEvent.title}&rdquo;
              </span>
              ?
            </>
          ) : null
        }
        onCancel={() => setPendingDeleteEvent(null)}
        onConfirm={() => {
          if (pendingDeleteEvent) {
            onDeleteEvent(pendingDeleteEvent.id);
            if (selectedEventId === pendingDeleteEvent.id) {
              setSelectedEventId(null);
            }
            if (piggyEventId === pendingDeleteEvent.id) {
              closePiggyModal();
            }
          }
          setPendingDeleteEvent(null);
        }}
      />
    </>
  );
};
