import { CalendarEvent, LedgerState, Transaction } from '../types/ledger';
import {
  getDaysInMonth,
  getMonthName,
  isValidDateKey,
  MAX_YEAR,
  MIN_YEAR,
  minMonth,
} from './date';

export interface CalendarDayCell {
  /** YYYY-MM-DD or null when out of supported 1970..2999 bounds */
  dateKey: string | null;
  day: number | null;
  year: number | null;
  month: number | null;
  inCurrentMonth: boolean;
}

export interface CalendarDaySummary {
  events: CalendarEvent[];
  transactions: Transaction[];
  totalInflow: number;
  totalOutflow: number;
  eventCount: number;
  txCount: number;
}

const WEEKDAY_NAMES = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
];

const SHORT_WEEKDAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function buildSafeDateKey(year: number, month: number, day: number): string | null {
  if (year < MIN_YEAR || year > MAX_YEAR || month < 1 || month > 12) return null;
  const maxDay = getDaysInMonth(year, month);
  if (day < 1 || day > maxDay) return null;
  return `${String(year).padStart(4, '0')}-${pad2(month)}-${pad2(day)}`;
}

/**
 * Builds a deterministic 42-cell (6 weeks × 7 days, Sunday–Saturday) calendar grid
 * for any month between 1970 and 2999, accurate across all leap years.
 */
export function buildMonthCalendarGrid(year: number, month: number): CalendarDayCell[] {
  const safeYear = Math.min(MAX_YEAR, Math.max(MIN_YEAR, Math.round(year)));
  const safeMonth = Math.min(12, Math.max(1, Math.round(month)));

  const firstWeekday = new Date(Date.UTC(safeYear, safeMonth - 1, 1)).getUTCDay();
  const daysInMonth = getDaysInMonth(safeYear, safeMonth);

  const prevMonthYear = safeMonth === 1 ? safeYear - 1 : safeYear;
  const prevMonth = safeMonth === 1 ? 12 : safeMonth - 1;
  const prevMonthDays = prevMonthYear >= MIN_YEAR ? getDaysInMonth(prevMonthYear, prevMonth) : 31;

  const nextMonthYear = safeMonth === 12 ? safeYear + 1 : safeYear;
  const nextMonth = safeMonth === 12 ? 1 : safeMonth + 1;

  const cells: CalendarDayCell[] = [];

  // Leading days from previous month
  for (let i = firstWeekday - 1; i >= 0; i -= 1) {
    const day = prevMonthDays - i;
    const dateKey = buildSafeDateKey(prevMonthYear, prevMonth, day);
    cells.push({
      dateKey,
      day: dateKey ? day : null,
      year: dateKey ? prevMonthYear : null,
      month: dateKey ? prevMonth : null,
      inCurrentMonth: false,
    });
  }

  // Current month days
  for (let day = 1; day <= daysInMonth; day += 1) {
    cells.push({
      dateKey: `${String(safeYear).padStart(4, '0')}-${pad2(safeMonth)}-${pad2(day)}`,
      day,
      year: safeYear,
      month: safeMonth,
      inCurrentMonth: true,
    });
  }

  // Trailing days from next month to fill 42 cells (6 rows)
  let trailingDay = 1;
  while (cells.length < 42) {
    const dateKey = buildSafeDateKey(nextMonthYear, nextMonth, trailingDay);
    cells.push({
      dateKey,
      day: dateKey ? trailingDay : null,
      year: dateKey ? nextMonthYear : null,
      month: dateKey ? nextMonth : null,
      inCurrentMonth: false,
    });
    trailingDay += 1;
  }

  return cells;
}

export function formatReadableCalendarDate(dateKey: string): string {
  if (!isValidDateKey(dateKey)) return dateKey;
  const [y, m, d] = dateKey.split('-').map(Number);
  const weekday = WEEKDAY_NAMES[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
  return `${weekday}, ${getMonthName(m, true)} ${d}, ${y}`;
}

export function formatShortWeekdayDate(dateKey: string): string {
  if (!isValidDateKey(dateKey)) return dateKey;
  const [y, m, d] = dateKey.split('-').map(Number);
  const weekday = SHORT_WEEKDAY_NAMES[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
  return `${weekday}, ${getMonthName(m, true)} ${d}`;
}

export function formatEventTime12h(time?: string): string {
  if (!time) return '';
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(time.trim());
  if (!match) return time;
  const h24 = Number(match[1]);
  const mins = match[2];
  const suffix = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${h12}:${mins} ${suffix}`;
}

function roundPeso(val: number): number {
  return Math.round(val * 100) / 100;
}

/**
 * Indexes all user Calendar events and Cashflow transactions by YYYY-MM-DD date
 * for O(1) lookup per day cell in the calendar grid.
 */
export function buildCalendarDayIndex(
  events: CalendarEvent[],
  transactions: Transaction[],
  hiddenIds?: Set<string>
): Map<string, CalendarDaySummary> {
  const map = new Map<string, CalendarDaySummary>();

  const getOrCreate = (dateKey: string): CalendarDaySummary => {
    let bucket = map.get(dateKey);
    if (!bucket) {
      bucket = {
        events: [],
        transactions: [],
        totalInflow: 0,
        totalOutflow: 0,
        eventCount: 0,
        txCount: 0,
      };
      map.set(dateKey, bucket);
    }
    return bucket;
  };

  for (const ev of events) {
    if (!isValidDateKey(ev.date)) continue;
    const bucket = getOrCreate(ev.date);
    bucket.events.push(ev);
    bucket.eventCount += 1;
  }

  for (const tx of transactions) {
    if (!isValidDateKey(tx.date)) continue;
    const bucket = getOrCreate(tx.date);
    bucket.transactions.push(tx);
    bucket.txCount += 1;
    const isHidden = tx.hidden === true || Boolean(hiddenIds?.has(tx.id));
    if (!isHidden && !tx.isCreditDisplayOnly) {
      if (tx.type === 'inflow') {
        bucket.totalInflow = roundPeso(bucket.totalInflow + tx.amount);
      } else {
        bucket.totalOutflow = roundPeso(bucket.totalOutflow + tx.amount);
      }
    }
  }

  for (const bucket of map.values()) {
    bucket.events.sort((a, b) => {
      const timeA = a.time ?? '99:99';
      const timeB = b.time ?? '99:99';
      if (timeA !== timeB) return timeA < timeB ? -1 : 1;
      return a.createdAt - b.createdAt;
    });
    bucket.transactions.sort((a, b) => a.createdAt - b.createdAt);
  }

  return map;
}

/**
 * Deterministically synchronizes Calendar events that have `reflectInCashflow: true`
 * into the main Cashflow ledger (`state.transactions`):
 * - When `calendarEnabled === false`: strips all `calendarEventId`-linked Cashflow rows
 *   while preserving `state.calendarEvents` intact so toggling back ON restores them cleanly.
 * - When `calendarEnabled !== false`: ensures every active financial CalendarEvent has an
 *   up-to-date Cashflow transaction (idempotent ID `cal_<eventId>`), preserving `hearted`/`hidden`.
 */
export function syncCalendarTransactions(state: LedgerState, todayKey: string): LedgerState {
  const isEnabled = state.calendarEnabled !== false;
  const events = state.calendarEvents ?? [];
  const existingTxs = state.transactions ?? [];

  const nonCalendarTxs: Transaction[] = [];
  const existingByEventId = new Map<string, Transaction>();
  let hadCalendarTxs = false;

  for (const tx of existingTxs) {
    if (tx.calendarEventId) {
      hadCalendarTxs = true;
      existingByEventId.set(tx.calendarEventId, tx);
    } else {
      nonCalendarTxs.push(tx);
    }
  }

  if (!isEnabled) {
    if (!hadCalendarTxs) return state;
    return {
      ...state,
      transactions: nonCalendarTxs,
    };
  }

  const desiredCalendarTxs: Transaction[] = [];
  for (const ev of events) {
    if (!ev.reflectInCashflow) continue;
    if (!isValidDateKey(ev.date)) continue;
    if (typeof ev.amount !== 'number' || !Number.isFinite(ev.amount) || ev.amount <= 0) continue;

    const existing = existingByEventId.get(ev.id);
    const roundedAmount = roundPeso(ev.amount);
    const txType = ev.txType === 'inflow' ? 'inflow' : 'outflow';
    const status = ev.date <= todayKey ? 'confirmed' : 'pending';

    desiredCalendarTxs.push({
      id: existing?.id ?? `cal_${ev.id}`,
      date: ev.date,
      description: ev.title.trim().slice(0, 300) || 'Calendar Event',
      type: txType,
      amount: roundedAmount,
      status,
      createdAt: existing?.createdAt ?? ev.createdAt,
      ...(ev.sourceKind && ev.sourceId
        ? { sourceKind: ev.sourceKind, sourceId: ev.sourceId }
        : {}),
      ...(existing?.hearted ? { hearted: true } : {}),
      ...(existing?.hidden ? { hidden: true } : {}),
      calendarEventId: ev.id,
    });
  }

  const nextTransactions = [...nonCalendarTxs, ...desiredCalendarTxs];

  let nextRootMonth = state.rootMonth;
  if (desiredCalendarTxs.length > 0) {
    const months = desiredCalendarTxs.map((t) => t.date.slice(0, 7));
    if (nextRootMonth) months.push(nextRootMonth);
    nextRootMonth = minMonth(months);
  }

  const unchanged =
    nextRootMonth === state.rootMonth &&
    nextTransactions.length === existingTxs.length &&
    nextTransactions.every((tx, idx) => {
      const prev = existingTxs[idx];
      return (
        prev &&
        prev.id === tx.id &&
        prev.date === tx.date &&
        prev.description === tx.description &&
        prev.type === tx.type &&
        prev.amount === tx.amount &&
        prev.status === tx.status &&
        prev.sourceKind === tx.sourceKind &&
        prev.sourceId === tx.sourceId &&
        prev.calendarEventId === tx.calendarEventId
      );
    });

  if (unchanged) return state;

  return {
    ...state,
    rootMonth: nextRootMonth,
    transactions: nextTransactions,
  };
}

/**
 * Orders events so the top row is always the nearest upcoming/today event
 * (`date >= todayKey` ascending), followed by past events (`date < todayKey` descending).
 */
export function sortEventsByNearest(
  events: readonly CalendarEvent[],
  todayKey: string
): CalendarEvent[] {
  const safeToday = isValidDateKey(todayKey) ? todayKey : '2026-01-01';
  return [...events].sort((a, b) => {
    const aUpcoming = a.date >= safeToday;
    const bUpcoming = b.date >= safeToday;
    if (aUpcoming !== bUpcoming) return aUpcoming ? -1 : 1;
    if (aUpcoming) {
      if (a.date !== b.date) return a.date < b.date ? -1 : 1;
    } else {
      if (a.date !== b.date) return a.date > b.date ? -1 : 1;
    }
    return a.createdAt - b.createdAt;
  });
}

