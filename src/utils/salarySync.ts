import { LedgerState, SalaryConfig, Transaction } from '../types/ledger';
import { addMonths, buildDateInMonth, compareMonths } from './date';
import { createTransactionId } from './parser';

/**
 * Synchronizes recurring SalaryConfig entries into `state.transactions` in real time.
 *
 * Rules:
 * 1. Previous days already passed (`tx.date < todayKey`) are NEVER modified or removed.
 * 2. Rows manually edited (`tx.salaryEdited`) or already confirmed (`tx.status === 'confirmed'`)
 *    are NEVER overwritten.
 * 3. Deleted single-month salary occurrences (`suppressedSalaryMonths`) stay suppressed.
 * 4. Automatically populates from `todayMonth` through 11 months ahead, plus any active
 *    months >= `todayMonth` and `ensureMonth` (when navigating into future months).
 */
export function syncSalaryTransactions(
  state: LedgerState,
  todayKey: string,
  ensureMonth?: string | null
): LedgerState {
  const salaries = state.salaries ?? [];
  if (salaries.length === 0) return state;

  const todayMonth = todayKey.slice(0, 7);
  const suppressed = new Set(state.suppressedSalaryMonths ?? []);
  const salaryMap = new Map<string, SalaryConfig>();
  for (const s of salaries) {
    salaryMap.set(s.id, s);
  }

  // Collect target months >= todayMonth to keep materialized
  const targetMonths = new Set<string>();
  const startMonth =
    state.rootMonth && compareMonths(state.rootMonth, todayMonth) > 0
      ? state.rootMonth
      : todayMonth;

  for (let i = 0; i < 12; i++) {
    targetMonths.add(addMonths(startMonth, i));
  }
  for (const tx of state.transactions) {
    const m = tx.date.slice(0, 7);
    if (compareMonths(m, todayMonth) >= 0) {
      targetMonths.add(m);
    }
  }
  if (ensureMonth && compareMonths(ensureMonth, todayMonth) >= 0) {
    targetMonths.add(ensureMonth);
  }

  const nextTransactions: Transaction[] = [];
  const presentSalaryMonths = new Set<string>(); // `${salaryId}:${YYYY-MM}`

  for (const tx of state.transactions) {
    if (!tx.salaryId) {
      nextTransactions.push(tx);
      continue;
    }

    const txMonth = tx.date.slice(0, 7);
    const key = `${tx.salaryId}:${txMonth}`;
    const rule = salaryMap.get(tx.salaryId);

    // Protect any past-day entry (< todayKey), manually edited row, or confirmed row
    if (tx.date < todayKey || tx.salaryEdited || tx.status === 'confirmed') {
      nextTransactions.push(tx);
      presentSalaryMonths.add(key);
      continue;
    }

    // Future unconfirmed & unedited salary row:
    if (!rule || !rule.enabled || rule.amount <= 0 || suppressed.has(key)) {
      // Remove future auto-generated row because rule was deleted/paused/zeroed/suppressed
      continue;
    }

    const updatedDate = buildDateInMonth(txMonth, rule.dayOfMonth);
    if (updatedDate < todayKey) {
      // New day of month would fall in a day that already passed; keep original untouched
      nextTransactions.push(tx);
      presentSalaryMonths.add(key);
      continue;
    }

    nextTransactions.push({
      ...tx,
      date: updatedDate,
      description: rule.name,
      amount: rule.amount,
      type: 'inflow',
    });
    presentSalaryMonths.add(key);
  }

  // Materialize missing future months for enabled salaries
  const baseTime = Date.now();
  let offsetCounter = 0;

  const sortedTargetMonths = Array.from(targetMonths).sort();
  for (const salary of salaries) {
    if (!salary.enabled || salary.amount <= 0) continue;

    for (const monthKey of sortedTargetMonths) {
      const key = `${salary.id}:${monthKey}`;
      if (presentSalaryMonths.has(key) || suppressed.has(key)) continue;

      const targetDate = buildDateInMonth(monthKey, salary.dayOfMonth);
      // Only create for today or future dates (>= todayKey) so past days aren't affected
      if (targetDate < todayKey) continue;

      offsetCounter += 1;
      nextTransactions.push({
        id: createTransactionId(),
        date: targetDate,
        description: salary.name,
        type: 'inflow',
        amount: salary.amount,
        status: targetDate === todayKey ? 'confirmed' : 'pending',
        createdAt: baseTime + offsetCounter,
        salaryId: salary.id,
      });
      presentSalaryMonths.add(key);
    }
  }

  return {
    ...state,
    transactions: nextTransactions,
  };
}

export function deleteSalaryRule(
  state: LedgerState,
  salaryId: string,
  todayKey: string
): LedgerState {
  const nextSalaries = (state.salaries ?? []).filter((s) => s.id !== salaryId);
  // Keep past days (< todayKey), confirmed rows, and manually edited rows; drop future auto-generated rows
  const nextTransactions = state.transactions.filter((tx) => {
    if (tx.salaryId !== salaryId) return true;
    if (tx.date < todayKey || tx.status === 'confirmed' || tx.salaryEdited) return true;
    return false;
  });

  return {
    ...state,
    salaries: nextSalaries,
    transactions: nextTransactions,
  };
}
