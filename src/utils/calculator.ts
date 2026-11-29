import {
  AllTimeSummary,
  BalancePoint,
  ComputedMonthSummary,
  ComputedTransactionRow,
  LedgerState,
  LowestBalanceInfo,
  Transaction,
} from '../types/ledger';
import { addMonths, compareMonths, maxMonth, minMonth } from './date';

export function sortTransactionsChronologically(txs: Transaction[]): Transaction[] {
  return [...txs].sort((a, b) => {
    if (a.date !== b.date) return a.date < b.date ? -1 : 1;
    if (a.createdAt !== b.createdAt) return a.createdAt - b.createdAt;
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  });
}

/**
 * Resolves the effective root month dynamically:
 * the earliest among configured rootMonth, any transaction's month, and any manual override month.
 */
export function resolveEffectiveRootMonth(state: LedgerState): string | null {
  const candidates: string[] = [];
  if (state.rootMonth) candidates.push(state.rootMonth);
  for (const tx of state.transactions) {
    candidates.push(tx.date.slice(0, 7));
  }
  for (const ym of Object.keys(state.manualOverrides)) {
    candidates.push(ym);
  }
  if (candidates.length === 0) return null;
  return minMonth(candidates);
}

export interface ComputedLedgerResult {
  effectiveRootMonth: string | null;
  monthMap: Map<string, ComputedMonthSummary>;
  allTime: AllTimeSummary | null;
}

/**
 * Computes cascading carryover balances month-by-month from the earliest anchor month
 * up to the latest needed month (covering `viewedMonth`, all transactions, and all overrides).
 * Never sweeps or combines same-day transactions.
 */
export function computeLedger(
  state: LedgerState,
  viewedMonth: string | null,
  hiddenIds?: Set<string>
): ComputedLedgerResult {
  const effectiveRootMonth = resolveEffectiveRootMonth(state);
  if (!effectiveRootMonth) {
    return {
      effectiveRootMonth: null,
      monthMap: new Map(),
      allTime: null,
    };
  }

  // Group sorted transactions by YYYY-MM
  const sortedTxs = sortTransactionsChronologically(state.transactions);
  const txByMonth = new Map<string, Transaction[]>();
  const endCandidates: string[] = [effectiveRootMonth];
  if (viewedMonth && compareMonths(viewedMonth, effectiveRootMonth) >= 0) {
    endCandidates.push(viewedMonth);
  }
  for (const tx of sortedTxs) {
    const mk = tx.date.slice(0, 7);
    endCandidates.push(mk);
    const list = txByMonth.get(mk);
    if (list) {
      list.push(tx);
    } else {
      txByMonth.set(mk, [tx]);
    }
  }
  for (const mk of Object.keys(state.manualOverrides)) {
    endCandidates.push(mk);
  }

  const endMonth = maxMonth(endCandidates);
  const monthMap = new Map<string, ComputedMonthSummary>();

  // Also build All-Time Continuous Ledger structures
  const allTimeRows: ComputedTransactionRow[] = [];
  const allTimePoints: BalancePoint[] = [];
  const activeMonths: ComputedMonthSummary[] = [];
  let allTimeTotalInflows = 0;
  let allTimeTotalOutflows = 0;
  let allTimeInflowCount = 0;
  let allTimeOutflowCount = 0;
  let allTimeLowest: LowestBalanceInfo | null = null;
  let allTimeStartingBalance = 0;
  let allTimeEndingBalance = 0;

  let prevEndingBalance = 0;
  let cursor = effectiveRootMonth;
  let safetyCounter = 0;
  const MAX_MONTH_SPAN = 12500; // Covers >1000 years (1970..2999)

  while (compareMonths(cursor, endMonth) <= 0 && safetyCounter < MAX_MONTH_SPAN) {
    safetyCounter += 1;
    const isRoot = cursor === effectiveRootMonth;
    const hasOverride = state.manualOverrides[cursor] !== undefined;

    const startingBalance = isRoot
      ? hasOverride
        ? state.manualOverrides[cursor]
        : state.rootBalance
      : hasOverride
        ? state.manualOverrides[cursor]
        : prevEndingBalance;

    const startingDate =
      state.startingDates?.[cursor] && state.startingDates[cursor].slice(0, 7) === cursor
        ? state.startingDates[cursor]
        : isRoot && state.rootDate && state.rootDate.slice(0, 7) === cursor
          ? state.rootDate
          : `${cursor}-01`;

    const monthTxs = txByMonth.get(cursor) ?? [];
    let running = startingBalance;
    let totalInflows = 0;
    let totalOutflows = 0;
    let inflowCount = 0;
    let outflowCount = 0;

    const rows: ComputedTransactionRow[] = [];
    const points: BalancePoint[] = [
      {
        id: `start-${cursor}`,
        label: 'Starting Balance',
        date: startingDate,
        monthKey: cursor,
        delta: 0,
        type: 'start',
        balance: startingBalance,
      },
    ];

    let monthLowest: LowestBalanceInfo = {
      balance: startingBalance,
      date: startingDate,
      label: 'Starting Balance',
    };

    if (isRoot) {
      allTimeStartingBalance = startingBalance;
      allTimePoints.push({
        id: `alltime-start-${cursor}`,
        label: 'Initial Starting Balance',
        date: startingDate,
        monthKey: cursor,
        delta: 0,
        type: 'start',
        balance: startingBalance,
      });
      allTimeLowest = {
        balance: startingBalance,
        date: startingDate,
        label: 'Initial Starting Balance',
      };
    }

    for (const tx of monthTxs) {
      const isHidden = hiddenIds?.has(tx.id) ?? false;
      const isCardDeferred = Boolean(tx.isCardCreditCharge || tx.isCreditDisplayOnly);
      const delta = tx.type === 'inflow' ? tx.amount : -tx.amount;

      if (!isHidden && !isCardDeferred) {
        running += delta;

        if (tx.type === 'inflow') {
          totalInflows += tx.amount;
          inflowCount += 1;
          allTimeTotalInflows += tx.amount;
          allTimeInflowCount += 1;
        } else {
          totalOutflows += tx.amount;
          outflowCount += 1;
          allTimeTotalOutflows += tx.amount;
          allTimeOutflowCount += 1;
        }
      }

      const computedRow: ComputedTransactionRow = {
        ...tx,
        monthKey: cursor,
        runningBalance: running,
        isNegativeBalance: !isHidden && !isCardDeferred && running < 0,
        ...(isHidden ? { isHidden: true } : {}),
      };
      rows.push(computedRow);
      allTimeRows.push(computedRow);

      if (!isHidden && !isCardDeferred) {
        const pt: BalancePoint = {
          id: tx.id,
          label: tx.description,
          date: tx.date,
          monthKey: cursor,
          delta,
          type: tx.type,
          balance: running,
          status: tx.status,
          transactionId: tx.id,
        };
        points.push(pt);
        allTimePoints.push(pt);

        if (running < monthLowest.balance) {
          monthLowest = {
            balance: running,
            date: tx.date,
            label: tx.description,
            transactionId: tx.id,
          };
        }
        if (!allTimeLowest || running < allTimeLowest.balance) {
          allTimeLowest = {
            balance: running,
            date: tx.date,
            label: tx.description,
            transactionId: tx.id,
          };
        }
      }
    }

    const summary: ComputedMonthSummary = {
      monthKey: cursor,
      startingDate,
      startingBalance,
      endingBalance: running,
      totalInflows,
      totalOutflows,
      inflowCount,
      outflowCount,
      isRoot,
      isManualOverride: hasOverride,
      rows,
      points,
      lowestPoint: monthLowest,
    };

    monthMap.set(cursor, summary);
    if (isRoot || monthTxs.length > 0 || hasOverride) {
      activeMonths.push(summary);
    }

    prevEndingBalance = running;
    allTimeEndingBalance = running;

    const next = addMonths(cursor, 1);
    if (next === cursor) break;
    cursor = next;
  }

  const latestActiveMonth =
    activeMonths.length > 0 ? activeMonths[activeMonths.length - 1].monthKey : effectiveRootMonth;
  const rootStartingDate =
    monthMap.get(effectiveRootMonth)?.startingDate ?? `${effectiveRootMonth}-01`;

  const allTime: AllTimeSummary = {
    rootMonth: effectiveRootMonth,
    startingDate: rootStartingDate,
    endMonth: latestActiveMonth,
    startingBalance: allTimeStartingBalance,
    endingBalance: allTimeEndingBalance,
    totalInflows: allTimeTotalInflows,
    totalOutflows: allTimeTotalOutflows,
    inflowCount: allTimeInflowCount,
    outflowCount: allTimeOutflowCount,
    rows: allTimeRows,
    points: allTimePoints,
    lowestPoint: allTimeLowest ?? {
      balance: allTimeStartingBalance,
      date: rootStartingDate,
      label: 'Initial Starting Balance',
    },
    activeMonths,
  };

  return {
    effectiveRootMonth,
    monthMap,
    allTime,
  };
}

/**
 * Computes the user's real-time current-date remaining balance left based on their cashflow
 * as of `todayKey` (YYYY-MM-DD):
 * - Excludes all future dates (`tx.date > todayKey`) and future months (`month > todayMonth`).
 * - Applies `rootBalance` and any `manualOverrides` up to `todayKey`.
 * - Includes all cashflow entries dated on or before `todayKey` so SAVINGS matches the
 *   exact Chronological Cashflow running balance as of today.
 */
export function computeCurrentOnHandBalance(
  state: LedgerState,
  todayKey: string,
  hiddenIds?: Set<string>
): number {
  const effectiveRootMonth = resolveEffectiveRootMonth(state);
  if (!effectiveRootMonth) return 0;

  const todayMonth = todayKey.slice(0, 7);
  if (compareMonths(effectiveRootMonth, todayMonth) > 0) {
    // Starts in a future month; no current balance yet as of today
    return 0;
  }
  const effectiveRootDate =
    state.startingDates?.[effectiveRootMonth] ??
    (state.rootDate && state.rootDate.slice(0, 7) === effectiveRootMonth
      ? state.rootDate
      : `${effectiveRootMonth}-01`);
  if (effectiveRootDate > todayKey) {
    // Root starting date is in the future within the current month
    return 0;
  }

  const cashflowTxsUpToToday = sortTransactionsChronologically(
    state.transactions.filter(
      (tx) =>
        tx.date <= todayKey &&
        !hiddenIds?.has(tx.id) &&
        !tx.isCardCreditCharge &&
        !tx.isCreditDisplayOnly
    )
  );

  const txByMonth = new Map<string, Transaction[]>();
  for (const tx of cashflowTxsUpToToday) {
    const mk = tx.date.slice(0, 7);
    const list = txByMonth.get(mk);
    if (list) {
      list.push(tx);
    } else {
      txByMonth.set(mk, [tx]);
    }
  }

  let running = 0;
  let cursor = effectiveRootMonth;
  let safetyCounter = 0;
  const MAX_MONTH_SPAN = 12500;

  while (compareMonths(cursor, todayMonth) <= 0 && safetyCounter < MAX_MONTH_SPAN) {
    safetyCounter += 1;
    const isRoot = cursor === effectiveRootMonth;
    const hasOverride = state.manualOverrides[cursor] !== undefined;
    const monthStartingDate =
      state.startingDates?.[cursor] && state.startingDates[cursor].slice(0, 7) === cursor
        ? state.startingDates[cursor]
        : isRoot && state.rootDate && state.rootDate.slice(0, 7) === cursor
          ? state.rootDate
          : `${cursor}-01`;

    if (isRoot) {
      running = hasOverride ? state.manualOverrides[cursor] : state.rootBalance;
    } else if (hasOverride && monthStartingDate <= todayKey) {
      running = state.manualOverrides[cursor];
    }

    const monthTxs = txByMonth.get(cursor) ?? [];
    for (const tx of monthTxs) {
      running += tx.type === 'inflow' ? tx.amount : -tx.amount;
    }

    const next = addMonths(cursor, 1);
    if (next === cursor) break;
    cursor = next;
  }

  return running;
}

