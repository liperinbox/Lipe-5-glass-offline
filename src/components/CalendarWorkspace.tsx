import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowUpRight,
  Calendar as CalendarIcon,
  CalendarPlus,
  ChevronLeft,
  ChevronRight,
  Clock,
  Edit2,
  FileText,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import {
  CalendarEvent,
  LedgerState,
  Transaction,
  TransactionSourceKind,
  TransactionType,
  UserApp,
  UserCategory,
  UserFriend,
} from '../types/ledger';
import {
  buildCalendarDayIndex,
  buildMonthCalendarGrid,
  formatEventTime12h,
  formatReadableCalendarDate,
} from '../utils/calendarSync';
import { CategoryLogoGlyph, getEssentialById, matchEssentialByName } from '../utils/categoryEssentials';
import { formatPeso, parseNumericInput } from '../utils/currency';
import { getMonthName, isValidDateKey, MAX_YEAR, MIN_YEAR, parseMonthKey } from '../utils/date';
import { FunnyHumanAvatar } from '../utils/funnyHumanLogos';
import { createTransactionId } from '../utils/parser';
import { UserAppLogo } from '../utils/phAppsCatalog';
import { recordRecentUse, useSortedByRecentUse } from '../utils/recentUsage';
import { ConfirmDeleteModal } from './ConfirmDeleteModal';

interface CalendarWorkspaceProps {
  state: LedgerState;
  todayKey: string;
  hiddenIds: Set<string>;
  onBack: () => void;
  onToggleCalendarEnabled: (enabled: boolean) => void;
  onSaveCalendarEvent: (event: CalendarEvent) => void;
  onDeleteCalendarEvent: (eventId: string) => void;
  onAddTransactionForDate: (dateKey: string) => void;
  onEditTransaction: (tx: Transaction) => void;
  onJumpToTransaction: (txId: string) => void;
}

const WEEKDAY_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTH_OPTIONS = Array.from({ length: 12 }, (_, idx) => ({
  value: idx + 1,
  label: getMonthName(idx + 1, false),
}));

function renderSourceAvatar(
  sourceKind: TransactionSourceKind | undefined,
  sourceId: string | undefined,
  apps: UserApp[],
  categories: UserCategory[],
  friends: UserFriend[]
): React.ReactNode {
  if (!sourceKind || !sourceId) return null;
  if (sourceKind === 'app') {
    const app = apps.find((a) => a.id === sourceId);
    if (!app) return null;
    return (
      <UserAppLogo
        app={app}
        sizeClass="w-7 h-7 shrink-0"
        textClass="text-[10px] font-bold"
      />
    );
  }
  if (sourceKind === 'category') {
    const cat = categories.find((c) => c.id === sourceId);
    if (!cat) return null;
    const essential =
      (cat.iconId ? getEssentialById(cat.iconId) : undefined) ?? matchEssentialByName(cat.name);
    return (
      <span
        className="w-7 h-7 rounded-lg flex items-center justify-center shrink-0 border border-slate-200/80"
        style={{ backgroundColor: `${cat.color || '#31b5ff'}18`, color: cat.color || '#0284C7' }}
      >
        <CategoryLogoGlyph iconId={essential?.id ?? cat.iconId} className="w-4 h-4" />
      </span>
    );
  }
  if (sourceKind === 'friend') {
    const friend = friends.find((f) => f.id === sourceId);
    if (!friend) return null;
    return <FunnyHumanAvatar logoId={friend.logoId} className="w-7 h-7 rounded-full shrink-0" />;
  }
  return null;
}

export const CalendarWorkspace: React.FC<CalendarWorkspaceProps> = ({
  state,
  todayKey,
  hiddenIds,
  onBack,
  onToggleCalendarEnabled,
  onSaveCalendarEvent,
  onDeleteCalendarEvent,
  onAddTransactionForDate,
  onEditTransaction,
  onJumpToTransaction,
}) => {
  const calendarEnabled = state.calendarEnabled !== false;
  const events = state.calendarEvents ?? [];
  const transactions = state.transactions ?? [];
  const apps = state.apps ?? [];
  const categories = state.categories ?? [];
  const friends = state.friends ?? [];
  const sortedApps = useSortedByRecentUse(apps, 'app');
  const sortedCategories = useSortedByRecentUse(categories, 'category');
  const sortedFriends = useSortedByRecentUse(friends, 'friend');

  const initialParts = parseMonthKey(todayKey.slice(0, 7));
  const [viewYear, setViewYear] = useState<number>(initialParts.year);
  const [viewMonth, setViewMonth] = useState<number>(initialParts.month);
  const [yearInputStr, setYearInputStr] = useState<string>(String(initialParts.year));
  const [selectedDate, setSelectedDate] = useState<string>(todayKey);

  // Add / Edit Event modal state
  const [eventModalOpen, setEventModalOpen] = useState(false);
  const [editingEvent, setEditingEvent] = useState<CalendarEvent | null>(null);
  const [evTitle, setEvTitle] = useState('');
  const [evDate, setEvDate] = useState(todayKey);
  const [evTime, setEvTime] = useState('');
  const [evNotes, setEvNotes] = useState('');
  const [evReflectCashflow, setEvReflectCashflow] = useState(false);
  const [evTxType, setEvTxType] = useState<TransactionType>('outflow');
  const [evAmountStr, setEvAmountStr] = useState('');
  const [evTagValue, setEvTagValue] = useState('');
  const [evError, setEvError] = useState<string | null>(null);
  const titleInputRef = useRef<HTMLInputElement | null>(null);

  // Confirm delete state
  const [pendingDeleteEvent, setPendingDeleteEvent] = useState<CalendarEvent | null>(null);

  useEffect(() => {
    setYearInputStr(String(viewYear));
  }, [viewYear]);

  useEffect(() => {
    const parts = parseMonthKey(todayKey.slice(0, 7));
    setViewYear(parts.year);
    setViewMonth(parts.month);
    setSelectedDate(todayKey);
  }, [todayKey]);

  useEffect(() => {
    if (!eventModalOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setEventModalOpen(false);
        setEditingEvent(null);
      }
    };
    window.addEventListener('keydown', handleKey);
    const timer = window.setTimeout(() => titleInputRef.current?.focus(), 40);
    return () => {
      window.removeEventListener('keydown', handleKey);
      window.clearTimeout(timer);
    };
  }, [eventModalOpen]);

  const calendarCells = useMemo(
    () => buildMonthCalendarGrid(viewYear, viewMonth),
    [viewYear, viewMonth]
  );

  const dayIndex = useMemo(
    () => buildCalendarDayIndex(events, transactions, hiddenIds),
    [events, transactions, hiddenIds]
  );

  const monthKeyPrefix = `${String(viewYear).padStart(4, '0')}-${String(viewMonth).padStart(2, '0')}`;
  const monthEventCount = useMemo(
    () => events.filter((e) => e.date.startsWith(monthKeyPrefix)).length,
    [events, monthKeyPrefix]
  );

  const selectedDayData = dayIndex.get(selectedDate) ?? {
    events: [],
    transactions: [],
    totalInflow: 0,
    totalOutflow: 0,
    eventCount: 0,
    txCount: 0,
  };

  const selectedDayNet =
    Math.round((selectedDayData.totalInflow - selectedDayData.totalOutflow) * 100) / 100;

  const handlePrevMonth = () => {
    if (viewMonth === 1) {
      if (viewYear > MIN_YEAR) {
        setViewYear(viewYear - 1);
        setViewMonth(12);
      }
    } else {
      setViewMonth(viewMonth - 1);
    }
  };

  const handleNextMonth = () => {
    if (viewMonth === 12) {
      if (viewYear < MAX_YEAR) {
        setViewYear(viewYear + 1);
        setViewMonth(1);
      }
    } else {
      setViewMonth(viewMonth + 1);
    }
  };

  const handleJumpToToday = () => {
    const parts = parseMonthKey(todayKey.slice(0, 7));
    setViewYear(parts.year);
    setViewMonth(parts.month);
    setSelectedDate(todayKey);
  };

  const commitYearInput = () => {
    const parsed = Math.round(Number(yearInputStr));
    if (Number.isInteger(parsed) && parsed >= MIN_YEAR && parsed <= MAX_YEAR) {
      setViewYear(parsed);
    } else {
      setYearInputStr(String(viewYear));
    }
  };

  const handleSelectCell = (dateKey: string, cellYear: number | null, cellMonth: number | null) => {
    setSelectedDate(dateKey);
    if (cellYear !== null && cellMonth !== null && (cellYear !== viewYear || cellMonth !== viewMonth)) {
      setViewYear(cellYear);
      setViewMonth(cellMonth);
    }
  };

  const openAddEventModal = (forDate: string) => {
    setEditingEvent(null);
    setEvTitle('');
    setEvDate(forDate);
    setEvTime('');
    setEvNotes('');
    setEvReflectCashflow(false);
    setEvTxType('outflow');
    setEvAmountStr('');
    setEvTagValue('');
    setEvError(null);
    setEventModalOpen(true);
  };

  const openEditEventModal = (ev: CalendarEvent) => {
    setEditingEvent(ev);
    setEvTitle(ev.title);
    setEvDate(ev.date);
    setEvTime(ev.time ?? '');
    setEvNotes(ev.notes ?? '');
    setEvReflectCashflow(Boolean(ev.reflectInCashflow && ev.amount && ev.amount > 0));
    setEvTxType(ev.txType ?? 'outflow');
    setEvAmountStr(ev.amount ? String(ev.amount) : '');
    setEvTagValue(ev.sourceKind && ev.sourceId ? `${ev.sourceKind}:${ev.sourceId}` : '');
    setEvError(null);
    setEventModalOpen(true);
  };

  const handleSubmitEvent = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedTitle = evTitle.trim();
    if (!trimmedTitle) {
      setEvError('Enter an event title.');
      return;
    }
    const trimmedDate = evDate.trim();
    if (!isValidDateKey(trimmedDate)) {
      setEvError('Choose a valid calendar date between 1970 and 2999.');
      return;
    }

    let parsedAmount: number | undefined;
    if (evReflectCashflow) {
      const val = parseNumericInput(evAmountStr);
      if (!Number.isFinite(val) || val <= 0) {
        setEvError('Enter a Cashflow amount greater than 0.');
        return;
      }
      parsedAmount = Math.round(val * 100) / 100;
    }

    let sourceKind: TransactionSourceKind | undefined;
    let sourceId: string | undefined;
    if (evTagValue.includes(':')) {
      const [k, id] = evTagValue.split(':');
      if ((k === 'app' || k === 'category' || k === 'friend') && id) {
        sourceKind = k;
        sourceId = id;
      }
    }

    const nextEvent: CalendarEvent = {
      id: editingEvent?.id ?? createTransactionId(),
      date: trimmedDate,
      title: trimmedTitle.slice(0, 140),
      ...(evTime.trim() ? { time: evTime.trim() } : {}),
      ...(evNotes.trim() ? { notes: evNotes.trim().slice(0, 400) } : {}),
      ...(evReflectCashflow && parsedAmount !== undefined
        ? {
            reflectInCashflow: true,
            txType: evTxType,
            amount: parsedAmount,
          }
        : {}),
      ...(typeof editingEvent?.savedAmount === 'number' && editingEvent.savedAmount > 0
        ? { savedAmount: editingEvent.savedAmount }
        : {}),
      ...(sourceKind && sourceId ? { sourceKind, sourceId } : {}),
      createdAt: editingEvent?.createdAt ?? Date.now(),
      updatedAt: Date.now(),
    };

    onSaveCalendarEvent(nextEvent);

    // Move calendar selection to saved event date so the user immediately sees it
    const savedParts = parseMonthKey(trimmedDate.slice(0, 7));
    setViewYear(savedParts.year);
    setViewMonth(savedParts.month);
    setSelectedDate(trimmedDate);

    setEventModalOpen(false);
    setEditingEvent(null);
  };

  const eventsById = useMemo(() => {
    const map = new Map<string, CalendarEvent>();
    for (const ev of events) {
      map.set(ev.id, ev);
    }
    return map;
  }, [events]);

  return (
    <section aria-label="Calendar workspace" className="w-full max-w-6xl mx-auto pb-8 space-y-5">
      {/* Top Header Sheet with Back to Me & Master Activation Toggle */}
      <div className="rounded-[28px] lg-sheet lg-refract-edge overflow-hidden">
        <div className="px-4 sm:px-6 py-4 sm:py-5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={onBack}
              aria-label="Back to Me"
              className="min-h-[44px] px-3 rounded-xl bg-white/80 hover:bg-[#E0F4FF]/80 border border-slate-200/80 text-slate-700 hover:text-[#0369A1] text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 transition-colors cursor-pointer whitespace-nowrap"
            >
              <ArrowLeft className="w-4 h-4 shrink-0" />
              <span>Me</span>
            </button>

            <div
              className={`hidden sm:flex w-10 h-10 rounded-2xl border items-center justify-center shrink-0 transition-colors ${
                calendarEnabled
                  ? 'bg-[#E0F4FF] border-[#31b5ff]/35 text-[#0284C7]'
                  : 'bg-slate-100 border-slate-200 text-slate-400'
              }`}
            >
              <CalendarIcon className="w-5 h-5" strokeWidth={2} />
            </div>

            <div className="min-w-0">
              <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap">
                <h1 className="font-display text-base sm:text-xl font-bold tracking-tight text-slate-900">
                  Calendar
                </h1>
                <span
                  className={`text-[11px] sm:text-xs font-semibold tracking-tight ${
                    calendarEnabled ? 'text-[#0284C7]' : 'text-slate-400'
                  }`}
                >
                  <span className="sm:hidden">{calendarEnabled ? '· Active' : '· Off'}</span>
                  <span className="hidden sm:inline">
                    {calendarEnabled ? '· Active · Synced to Cashflow' : '· Inactive'}
                  </span>
                </span>
              </div>
              <p className="text-[11px] sm:text-xs text-slate-500 truncate">
                {events.length} saved {events.length === 1 ? 'event' : 'events'}
                <span className="hidden sm:inline"> · All dates (1970–2999)</span>
              </p>
            </div>
          </div>

          {/* Master Switch Toggle to Activate / Deactivate Calendar */}
          <div className="shrink-0 flex items-center gap-2.5">
            <span
              className={`hidden sm:inline text-xs font-semibold whitespace-nowrap ${
                calendarEnabled ? 'text-[#0284C7]' : 'text-slate-400'
              }`}
            >
              {calendarEnabled ? 'Active' : 'Off'}
            </span>
            <button
              type="button"
              role="switch"
              aria-checked={calendarEnabled}
              aria-label={calendarEnabled ? 'Deactivate Calendar' : 'Activate Calendar'}
              title={
                calendarEnabled
                  ? 'Calendar active — click to turn off'
                  : 'Calendar inactive — click to activate'
              }
              onClick={() => onToggleCalendarEnabled(!calendarEnabled)}
              className="group min-h-[44px] inline-flex items-center justify-center shrink-0 cursor-pointer focus-visible:outline-none"
            >
              <span
                aria-hidden="true"
                className={`relative inline-flex h-7 w-12 items-center rounded-full transition-colors duration-200 group-focus-visible:ring-2 group-focus-visible:ring-[#31b5ff]/50 group-focus-visible:ring-offset-2 ${
                  calendarEnabled ? 'bg-[#31b5ff]' : 'bg-slate-200'
                }`}
              >
                <span
                  className={`inline-block h-5 w-5 transform rounded-full bg-white shadow-sm transition-transform duration-200 ${
                    calendarEnabled ? 'translate-x-6' : 'translate-x-1'
                  }`}
                />
              </span>
            </button>
          </div>
        </div>

        {!calendarEnabled && (
          <div className="px-4 sm:px-6 py-3 bg-slate-50/90 border-t border-slate-200/70 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
            <span>
              Calendar is deactivated. Your saved events are preserved, and Calendar event reflections in main Cashflow are paused until turned back on.
            </span>
            <button
              type="button"
              onClick={() => onToggleCalendarEnabled(true)}
              className="text-xs font-semibold text-[#0284C7] hover:text-[#0369A1] underline underline-offset-2 cursor-pointer whitespace-nowrap shrink-0"
            >
              Turn on Calendar
            </button>
          </div>
        )}
      </div>

      {/* Main Responsive Split: Left All-Dates Calendar Grid + Right Selected Date Panel */}
      <div
        className={`grid grid-cols-1 lg:grid-cols-[minmax(0,1.4fr)_minmax(340px,1fr)] gap-5 items-start transition-opacity duration-200 ${
          calendarEnabled ? 'opacity-100' : 'opacity-65'
        }`}
      >
        {/* Left: All-Dates Calendar Sheet */}
        <div className="rounded-[28px] lg-sheet lg-refract-edge p-4 sm:p-6 space-y-4">
          {/* Month / Year Navigation Controls */}
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-1 sm:gap-1.5 min-w-0">
              <button
                type="button"
                aria-label="Previous month"
                onClick={handlePrevMonth}
                disabled={viewYear === MIN_YEAR && viewMonth === 1}
                className="w-10 h-10 sm:w-11 sm:h-11 rounded-xl bg-white/85 hover:bg-[#E0F4FF]/80 border border-slate-200/80 text-slate-700 hover:text-[#0369A1] disabled:opacity-40 flex items-center justify-center shrink-0 transition-colors cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>

              <select
                aria-label="Select month"
                value={viewMonth}
                onChange={(e) => setViewMonth(Number(e.target.value))}
                className="h-10 sm:h-11 px-2 sm:px-3 rounded-xl bg-white/90 border border-slate-200/90 text-xs sm:text-sm font-semibold text-slate-800 focus:outline-none focus:border-[#31b5ff] cursor-pointer"
              >
                {MONTH_OPTIONS.map((m) => (
                  <option key={m.value} value={m.value}>
                    {m.label}
                  </option>
                ))}
              </select>

              <input
                type="number"
                aria-label="Select year"
                min={MIN_YEAR}
                max={MAX_YEAR}
                value={yearInputStr}
                onChange={(e) => {
                  const val = e.target.value;
                  setYearInputStr(val);
                  const num = Number(val);
                  if (val.length === 4 && Number.isInteger(num) && num >= MIN_YEAR && num <= MAX_YEAR) {
                    setViewYear(num);
                  }
                }}
                onBlur={commitYearInput}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    commitYearInput();
                  }
                }}
                className="w-[72px] sm:w-24 h-10 sm:h-11 px-1.5 sm:px-2.5 rounded-xl bg-white/90 border border-slate-200/90 font-mono tabular-nums text-xs sm:text-sm font-semibold text-slate-800 text-center focus:outline-none focus:border-[#31b5ff]"
              />

              <button
                type="button"
                aria-label="Next month"
                onClick={handleNextMonth}
                disabled={viewYear === MAX_YEAR && viewMonth === 12}
                className="w-10 h-10 sm:w-11 sm:h-11 rounded-xl bg-white/85 hover:bg-[#E0F4FF]/80 border border-slate-200/80 text-slate-700 hover:text-[#0369A1] disabled:opacity-40 flex items-center justify-center shrink-0 transition-colors cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            <div className="flex items-center gap-2.5 shrink-0">
              <span className="hidden md:inline text-xs text-slate-500 font-medium whitespace-nowrap">
                {monthEventCount} {monthEventCount === 1 ? 'event' : 'events'} this month
              </span>
              <button
                type="button"
                onClick={handleJumpToToday}
                className="h-10 sm:min-h-[44px] px-3 sm:px-3.5 rounded-xl bg-[#E0F4FF]/85 hover:bg-[#C9ECFF] text-[#0369A1] text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                Today
              </button>
            </div>
          </div>

          {/* Weekday Headers */}
          <div className="grid grid-cols-7 gap-1 sm:gap-1.5 text-center">
            {WEEKDAY_LABELS.map((label) => (
              <div
                key={label}
                className="py-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400"
              >
                {label}
              </div>
            ))}
          </div>

          {/* 42-Cell Calendar Grid */}
          <div role="grid" aria-label="Calendar dates" className="grid grid-cols-7 gap-1 sm:gap-1.5">
            {calendarCells.map((cell, idx) => {
              if (!cell.dateKey || cell.day === null) {
                return (
                  <div
                    key={`empty-${idx}`}
                    aria-hidden="true"
                    className="min-h-[52px] sm:min-h-[76px] rounded-2xl bg-slate-50/30"
                  />
                );
              }

              const dateKey = cell.dateKey;
              const isSelected = dateKey === selectedDate;
              const isToday = dateKey === todayKey;
              const summary = dayIndex.get(dateKey);
              const hasEvents = (summary?.eventCount ?? 0) > 0;
              const hasInflow = (summary?.totalInflow ?? 0) > 0;
              const hasOutflow = (summary?.totalOutflow ?? 0) > 0;
              const firstEventTitle = summary?.events[0]?.title;

              return (
                <button
                  key={dateKey}
                  type="button"
                  data-date={dateKey}
                  aria-label={`${formatReadableCalendarDate(dateKey)}${
                    hasEvents ? `, ${summary!.eventCount} event${summary!.eventCount > 1 ? 's' : ''}` : ''
                  }${
                    summary?.txCount ? `, ${summary.txCount} transaction${summary.txCount > 1 ? 's' : ''}` : ''
                  }`}
                  aria-pressed={isSelected}
                  onClick={() => handleSelectCell(dateKey, cell.year, cell.month)}
                  className={`group relative min-h-[52px] sm:min-h-[78px] p-1.5 sm:p-2 rounded-2xl flex flex-col items-start justify-between text-left transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#31b5ff]/60 ${
                    isSelected
                      ? 'bg-[#31b5ff] text-white shadow-sm'
                      : isToday
                        ? 'bg-[#E0F4FF]/70 ring-1.5 ring-[#31b5ff] text-[#0369A1]'
                        : cell.inCurrentMonth
                          ? 'bg-white/80 hover:bg-[#E0F4FF]/45 border border-slate-200/70 text-slate-800'
                          : 'bg-slate-50/45 hover:bg-slate-100/70 border border-transparent text-slate-400'
                  }`}
                >
                  <div className="w-full flex items-center justify-between gap-1">
                    <span
                      className={`font-mono tabular-nums text-xs sm:text-sm leading-none ${
                        isSelected || isToday ? 'font-bold' : 'font-semibold'
                      }`}
                    >
                      {cell.day}
                    </span>
                    {isToday && !isSelected && (
                      <span className="hidden sm:inline text-[9px] font-bold uppercase tracking-wider text-[#0284C7]">
                        Today
                      </span>
                    )}
                  </div>

                  {/* Subtle desktop single-line preview for events */}
                  {firstEventTitle && (
                    <span
                      className={`hidden sm:block w-full truncate text-[10px] font-medium leading-tight mt-1 ${
                        isSelected ? 'text-white/95' : 'text-[#0369A1]'
                      }`}
                    >
                      {firstEventTitle}
                    </span>
                  )}

                  {/* Activity indicator dots (Event / Inflow / Outflow) */}
                  <div className="flex items-center gap-1 mt-auto pt-1">
                    {hasEvents && (
                      <span
                        title={`${summary!.eventCount} event${summary!.eventCount > 1 ? 's' : ''}`}
                        className={`w-1.5 h-1.5 rounded-full ${
                          isSelected ? 'bg-white' : 'bg-[#31b5ff]'
                        }`}
                      />
                    )}
                    {hasInflow && (
                      <span
                        title={`Inflow ${formatPeso(summary!.totalInflow)}`}
                        className={`w-1.5 h-1.5 rounded-full ${
                          isSelected ? 'bg-emerald-100' : 'bg-emerald-500'
                        }`}
                      />
                    )}
                    {hasOutflow && (
                      <span
                        title={`Outflow ${formatPeso(summary!.totalOutflow)}`}
                        className={`w-1.5 h-1.5 rounded-full ${
                          isSelected ? 'bg-rose-100' : 'bg-[#ff0000]'
                        }`}
                      />
                    )}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Compact Legend */}
          <div className="pt-2 border-t border-slate-200/60 flex flex-wrap items-center gap-x-5 gap-y-1.5 text-[11px] font-medium text-slate-500">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-[#31b5ff]" />
              Event
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-emerald-500" />
              Inflow
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-[#ff0000]" />
              Outflow
            </span>
          </div>
        </div>

        {/* Right: Selected Date Details, Events & Cashflow Transactions */}
        <div className="rounded-[28px] lg-sheet lg-refract-edge p-4 sm:p-6 space-y-5 lg:sticky lg:top-4">
          {/* Selected Date Header */}
          <div className="space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Selected Date{selectedDate === todayKey ? ' · Today' : ''}
                </p>
                <h2 className="font-display text-base sm:text-lg font-bold text-slate-900 mt-0.5 leading-snug">
                  {formatReadableCalendarDate(selectedDate)}
                </h2>
                <p className="text-xs text-slate-500 mt-0.5 font-mono tabular-nums">
                  {selectedDayData.eventCount} {selectedDayData.eventCount === 1 ? 'event' : 'events'} ·{' '}
                  {selectedDayData.txCount}{' '}
                  {selectedDayData.txCount === 1 ? 'cashflow entry' : 'cashflow entries'}
                </p>
              </div>
            </div>

            {/* Daily Cashflow Summary Strip (only when there is cashflow activity on this date) */}
            {(selectedDayData.totalInflow > 0 || selectedDayData.totalOutflow > 0) && (
              <div className="grid grid-cols-3 gap-2 pt-2.5 pb-1 border-t border-slate-200/70">
                <div>
                  <p className="text-[10.5px] font-medium text-slate-400">Inflow</p>
                  <p className="font-mono tabular-nums text-xs sm:text-sm font-bold text-[#0284C7]">
                    +{formatPeso(selectedDayData.totalInflow)}
                  </p>
                </div>
                <div>
                  <p className="text-[10.5px] font-medium text-slate-400">Outflow</p>
                  <p className="font-mono tabular-nums text-xs sm:text-sm font-bold text-[#ff0000]">
                    -{formatPeso(selectedDayData.totalOutflow)}
                  </p>
                </div>
                <div>
                  <p className="text-[10.5px] font-medium text-slate-400">Day Net</p>
                  <p
                    className={`font-mono tabular-nums text-xs sm:text-sm font-bold ${
                      selectedDayNet < 0 ? 'text-[#ff0000]' : 'text-slate-800'
                    }`}
                  >
                    {selectedDayNet >= 0 ? '+' : '-'}
                    {formatPeso(Math.abs(selectedDayNet))}
                  </p>
                </div>
              </div>
            )}

            {/* Primary Add Actions for Clicked Date */}
            <div className="grid grid-cols-2 gap-2.5 pt-1">
              <button
                type="button"
                disabled={!calendarEnabled}
                onClick={() => openAddEventModal(selectedDate)}
                className="min-h-[44px] px-3 rounded-xl bg-[#31b5ff] hover:bg-[#19a8fa] disabled:bg-slate-200 disabled:text-slate-400 text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 shadow-xs transition-colors cursor-pointer disabled:cursor-not-allowed whitespace-nowrap"
              >
                <CalendarPlus className="w-4 h-4 shrink-0" />
                <span>Add Event</span>
              </button>

              <button
                type="button"
                disabled={!calendarEnabled}
                onClick={() => onAddTransactionForDate(selectedDate)}
                className="min-h-[44px] px-3 rounded-xl bg-[#E0F4FF] hover:bg-[#C9ECFF] disabled:bg-slate-100 disabled:text-slate-400 text-[#0369A1] text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:cursor-not-allowed whitespace-nowrap"
              >
                <Plus className="w-4 h-4 shrink-0" />
                <span>Add Transaction</span>
              </button>
            </div>
          </div>

          {/* Events List for Clicked Date */}
          <div className="space-y-2.5 pt-3 border-t border-slate-200/70">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                User Events
              </h3>
              <span className="font-mono tabular-nums text-[11px] font-semibold text-slate-400">
                {selectedDayData.eventCount}
              </span>
            </div>

            {selectedDayData.events.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-200 bg-white/50 px-4 py-5 text-center">
                <p className="text-xs font-medium text-slate-500">
                  No events scheduled for this date.
                </p>
                {calendarEnabled && (
                  <button
                    type="button"
                    onClick={() => openAddEventModal(selectedDate)}
                    className="mt-2 text-xs font-semibold text-[#0284C7] hover:text-[#0369A1] cursor-pointer"
                  >
                    + Add an event for {selectedDate}
                  </button>
                )}
              </div>
            ) : (
              <ul className="space-y-2">
                {selectedDayData.events.map((ev) => {
                  const hasCashflow = Boolean(ev.reflectInCashflow && ev.amount && ev.amount > 0);
                  const avatar = renderSourceAvatar(
                    ev.sourceKind,
                    ev.sourceId,
                    apps,
                    categories,
                    friends
                  );

                  return (
                    <li
                      key={ev.id}
                      className="rounded-2xl bg-white/85 border border-slate-200/80 p-3 flex items-start justify-between gap-2.5"
                    >
                      <div className="flex items-start gap-2.5 min-w-0 flex-1">
                        {avatar ?? (
                          <span className="w-7 h-7 rounded-lg bg-[#E0F4FF] text-[#0284C7] flex items-center justify-center shrink-0 mt-0.5">
                            <CalendarIcon className="w-3.5 h-3.5" />
                          </span>
                        )}
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-semibold text-slate-900 break-words leading-snug">
                            {ev.title}
                          </p>
                          <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11.5px] text-slate-500">
                            {ev.time && (
                              <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                                <Clock className="w-3 h-3 shrink-0" />
                                {formatEventTime12h(ev.time)}
                              </span>
                            )}
                            {hasCashflow && (
                              <span
                                className={`font-mono tabular-nums font-bold ${
                                  ev.txType === 'inflow' ? 'text-[#0284C7]' : 'text-[#ff0000]'
                                }`}
                              >
                                {ev.txType === 'inflow' ? '+' : '-'}
                                {formatPeso(ev.amount!)}
                              </span>
                            )}
                            {hasCashflow && (
                              <span className="text-[11px] text-slate-400">
                                {calendarEnabled ? '· In Cashflow' : '· Cashflow paused'}
                              </span>
                            )}
                          </div>
                          {ev.notes && (
                            <p className="mt-1 text-xs text-slate-500 flex items-start gap-1 break-words">
                              <FileText className="w-3 h-3 shrink-0 mt-0.5 text-slate-400" />
                              <span>{ev.notes}</span>
                            </p>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          aria-label={`Edit event ${ev.title}`}
                          disabled={!calendarEnabled}
                          onClick={() => openEditEventModal(ev)}
                          className="w-9 h-9 rounded-xl text-slate-400 hover:text-[#0284C7] hover:bg-[#E0F4FF]/70 disabled:opacity-40 flex items-center justify-center transition-colors cursor-pointer disabled:cursor-not-allowed"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          aria-label={`Delete event ${ev.title}`}
                          disabled={!calendarEnabled}
                          onClick={() => setPendingDeleteEvent(ev)}
                          className="w-9 h-9 rounded-xl text-slate-400 hover:text-[#ff0000] hover:bg-rose-50 disabled:opacity-40 flex items-center justify-center transition-colors cursor-pointer disabled:cursor-not-allowed"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          {/* Cashflow Transactions on Clicked Date */}
          <div className="space-y-2.5 pt-3 border-t border-slate-200/70">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Cashflow Entries
              </h3>
              <span className="font-mono tabular-nums text-[11px] font-semibold text-slate-400">
                {selectedDayData.txCount}
              </span>
            </div>

            {selectedDayData.transactions.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-200 bg-white/50 px-4 py-4 text-center">
                <p className="text-xs text-slate-500">
                  No Cashflow transactions on this date yet.
                </p>
              </div>
            ) : (
              <ul className="space-y-2">
                {selectedDayData.transactions.map((tx) => {
                  const isHidden = tx.hidden === true || hiddenIds.has(tx.id);
                  const linkedEvent = tx.calendarEventId
                    ? eventsById.get(tx.calendarEventId)
                    : undefined;
                  const avatar = renderSourceAvatar(
                    tx.sourceKind,
                    tx.sourceId,
                    apps,
                    categories,
                    friends
                  );

                  return (
                    <li
                      key={tx.id}
                      className={`rounded-2xl bg-white/85 border border-slate-200/80 p-3 flex items-center justify-between gap-2.5 ${
                        isHidden ? 'opacity-50' : ''
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0 flex-1">
                        {avatar ?? (
                          <span
                            className={`w-7 h-7 rounded-lg flex items-center justify-center text-[11px] font-bold shrink-0 ${
                              tx.type === 'inflow'
                                ? 'bg-[#E0F4FF] text-[#0284C7]'
                                : 'bg-rose-50 text-[#ff0000]'
                            }`}
                          >
                            {tx.type === 'inflow' ? 'IN' : 'OUT'}
                          </span>
                        )}
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-semibold text-slate-900 truncate">
                            {tx.description}
                          </p>
                          <p className="text-[11px] text-slate-500 truncate">
                            {tx.type === 'inflow' ? 'Inflow' : 'Outflow'}
                            {linkedEvent ? ' · From Calendar Event' : ''}
                            {isHidden ? ' · Hidden' : ''}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <span
                          className={`font-mono tabular-nums text-xs sm:text-sm font-bold whitespace-nowrap mr-1 ${
                            tx.type === 'inflow' ? 'text-[#0284C7]' : 'text-[#ff0000]'
                          }`}
                        >
                          {tx.type === 'inflow' ? '+' : '-'}
                          {formatPeso(tx.amount)}
                        </span>

                        <button
                          type="button"
                          aria-label={`Edit transaction ${tx.description}`}
                          title={linkedEvent ? 'Edit linked Calendar event' : 'Edit transaction'}
                          onClick={() => {
                            if (linkedEvent) {
                              openEditEventModal(linkedEvent);
                            } else {
                              onEditTransaction(tx);
                            }
                          }}
                          className="w-8 h-8 rounded-lg text-slate-400 hover:text-[#0284C7] hover:bg-[#E0F4FF]/70 flex items-center justify-center transition-colors cursor-pointer"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>

                        <button
                          type="button"
                          aria-label={`View ${tx.description} in Cashflow`}
                          title="View in Cashflow"
                          onClick={() => onJumpToTransaction(tx.id)}
                          className="w-8 h-8 rounded-lg text-slate-400 hover:text-[#0369A1] hover:bg-[#E0F4FF]/70 flex items-center justify-center transition-colors cursor-pointer"
                        >
                          <ArrowUpRight className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>
      </div>

      {/* Add / Edit Calendar Event Modal */}
      {eventModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/50 backdrop-blur-xs p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="calendar-event-modal-title"
        >
          <div className="w-full sm:max-w-lg max-h-[92vh] flex flex-col rounded-t-3xl sm:rounded-2xl bg-white border border-slate-200 shadow-2xl overflow-hidden">
            <div className="sm:hidden w-10 h-1.5 bg-slate-300 rounded-full mx-auto mt-3 shrink-0" />
            <div className="flex items-center justify-between gap-2 px-5 sm:px-6 py-3.5 border-b border-slate-100 shrink-0">
              <h2
                id="calendar-event-modal-title"
                className="font-display text-lg font-bold text-[#0284C7]"
              >
                {editingEvent ? 'Edit Event' : 'Add Event'}
              </h2>
              <button
                type="button"
                aria-label="Close event modal"
                onClick={() => {
                  setEventModalOpen(false);
                  setEditingEvent(null);
                }}
                className="w-9 h-9 flex items-center justify-center rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmitEvent} className="p-5 sm:p-6 overflow-y-auto space-y-4">
              <div>
                <label
                  htmlFor="cal-event-title"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  Event Title
                </label>
                <input
                  ref={titleInputRef}
                  id="cal-event-title"
                  type="text"
                  maxLength={140}
                  placeholder="e.g., Pay rent, Dentist appointment, Client payout"
                  value={evTitle}
                  onChange={(e) => {
                    setEvTitle(e.target.value);
                    setEvError(null);
                  }}
                  className="w-full h-11 px-3.5 rounded-xl bg-slate-50 border border-slate-200 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#31b5ff]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="cal-event-date"
                    className="block text-xs font-semibold text-slate-700 mb-1.5"
                  >
                    Date
                  </label>
                  <input
                    id="cal-event-date"
                    type="date"
                    min="1970-01-01"
                    max="2999-12-31"
                    value={evDate}
                    onChange={(e) => {
                      setEvDate(e.target.value);
                      setEvError(null);
                    }}
                    className="w-full h-11 px-3 rounded-xl bg-slate-50 border border-slate-200 font-mono tabular-nums text-sm text-slate-900 focus:outline-none focus:border-[#31b5ff]"
                  />
                </div>
                <div>
                  <label
                    htmlFor="cal-event-time"
                    className="block text-xs font-semibold text-slate-700 mb-1.5"
                  >
                    Time (optional)
                  </label>
                  <input
                    id="cal-event-time"
                    type="time"
                    value={evTime}
                    onChange={(e) => setEvTime(e.target.value)}
                    className="w-full h-11 px-3 rounded-xl bg-slate-50 border border-slate-200 font-mono tabular-nums text-sm text-slate-900 focus:outline-none focus:border-[#31b5ff]"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="cal-event-notes"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  Notes (optional)
                </label>
                <textarea
                  id="cal-event-notes"
                  rows={2}
                  maxLength={400}
                  placeholder="Optional details or reminder notes"
                  value={evNotes}
                  onChange={(e) => setEvNotes(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#31b5ff] resize-none"
                />
              </div>

              {/* Reflect in Main Cashflow Toggle */}
              <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <p className="text-xs font-semibold text-slate-800">
                      Reflect in main Cashflow
                    </p>
                    <p className="text-[11px] text-slate-500">
                      Automatically creates a synced inflow or outflow row in Cashflow.
                    </p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={evReflectCashflow}
                    aria-label="Reflect event in main Cashflow"
                    onClick={() => {
                      setEvReflectCashflow((prev) => !prev);
                      setEvError(null);
                    }}
                    className="min-h-[36px] inline-flex items-center justify-center shrink-0 cursor-pointer focus-visible:outline-none"
                  >
                    <span
                      aria-hidden="true"
                      className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors duration-200 ${
                        evReflectCashflow ? 'bg-[#31b5ff]' : 'bg-slate-200'
                      }`}
                    >
                      <span
                        className={`inline-block h-4.5 w-4.5 transform rounded-full bg-white shadow-sm transition-transform duration-200 ${
                          evReflectCashflow ? 'translate-x-[21px]' : 'translate-x-[2px]'
                        }`}
                      />
                    </span>
                  </button>
                </div>

                {evReflectCashflow && (
                  <div className="space-y-3 pt-2 border-t border-slate-200/80">
                    <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-white border border-slate-200">
                      <button
                        type="button"
                        onClick={() => setEvTxType('inflow')}
                        className={`h-9 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                          evTxType === 'inflow'
                            ? 'bg-[#E0F4FF] text-[#0369A1]'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        IN (Inflow)
                      </button>
                      <button
                        type="button"
                        onClick={() => setEvTxType('outflow')}
                        className={`h-9 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                          evTxType === 'outflow'
                            ? 'bg-[#ff0000] text-white'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        OUT (Outflow)
                      </button>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label
                          htmlFor="cal-event-amount"
                          className="block text-xs font-semibold text-slate-700 mb-1"
                        >
                          Amount (₱)
                        </label>
                        <div className="flex items-center h-11 rounded-xl bg-white border border-slate-200 focus-within:border-[#31b5ff]">
                          <span className="pl-3 pr-1.5 text-sm font-mono text-slate-500 select-none">
                            ₱
                          </span>
                          <input
                            id="cal-event-amount"
                            type="text"
                            inputMode="decimal"
                            placeholder="0.00"
                            value={evAmountStr}
                            onChange={(e) => {
                              setEvAmountStr(e.target.value);
                              setEvError(null);
                            }}
                            className="flex-1 min-w-0 h-full pr-3 bg-transparent font-mono tabular-nums text-sm text-slate-900 focus:outline-none"
                          />
                        </div>
                      </div>

                      <div>
                        <label
                          htmlFor="cal-event-tag"
                          className="block text-xs font-semibold text-slate-700 mb-1"
                        >
                          Tag (optional)
                        </label>
                        <select
                          id="cal-event-tag"
                          value={evTagValue}
                          onChange={(e) => {
                            const val = e.target.value;
                            setEvTagValue(val);
                            const sep = val.indexOf(':');
                            if (sep > 0) {
                              const k = val.slice(0, sep);
                              const id = val.slice(sep + 1);
                              if (k === 'app' || k === 'category' || k === 'friend') {
                                recordRecentUse(k, id);
                              }
                            }
                          }}
                          className="w-full h-11 px-3 rounded-xl bg-white border border-slate-200 text-xs sm:text-sm text-slate-800 focus:outline-none focus:border-[#31b5ff]"
                        >
                          <option value="">No tag</option>
                          {sortedApps.length > 0 && (
                            <optgroup label="Apps">
                              {sortedApps.map((a) => (
                                <option key={a.id} value={`app:${a.id}`}>
                                  {a.name}
                                </option>
                              ))}
                            </optgroup>
                          )}
                          {sortedCategories.length > 0 && (
                            <optgroup label="Categories">
                              {sortedCategories.map((c) => (
                                <option key={c.id} value={`category:${c.id}`}>
                                  {c.name}
                                </option>
                              ))}
                            </optgroup>
                          )}
                          {sortedFriends.length > 0 && (
                            <optgroup label="Friends">
                              {sortedFriends.map((f) => (
                                <option key={f.id} value={`friend:${f.id}`}>
                                  {f.name}
                                </option>
                              ))}
                            </optgroup>
                          )}
                        </select>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {evError && (
                <div
                  role="alert"
                  className="flex items-center gap-2 rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs font-semibold text-rose-700"
                >
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{evError}</span>
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setEventModalOpen(false);
                    setEditingEvent(null);
                  }}
                  className="min-h-[44px] px-4 rounded-xl text-xs sm:text-sm font-semibold text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="min-h-[44px] px-5 rounded-xl bg-[#31b5ff] hover:bg-[#19a8fa] text-white text-xs sm:text-sm font-semibold shadow-xs transition-colors cursor-pointer whitespace-nowrap"
                >
                  {editingEvent ? 'Save Changes' : 'Save Event'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Confirm Delete Event Modal */}
      <ConfirmDeleteModal
        isOpen={Boolean(pendingDeleteEvent)}
        title="Delete Event"
        message={
          pendingDeleteEvent?.reflectInCashflow
            ? `Delete "${pendingDeleteEvent.title}"? Its synced Cashflow transaction will also be removed.`
            : `Delete "${pendingDeleteEvent?.title ?? 'this event'}" from your calendar?`
        }
        confirmLabel="Delete Event"
        onCancel={() => setPendingDeleteEvent(null)}
        onConfirm={() => {
          if (pendingDeleteEvent) {
            onDeleteCalendarEvent(pendingDeleteEvent.id);
          }
          setPendingDeleteEvent(null);
        }}
      />
    </section>
  );
};
