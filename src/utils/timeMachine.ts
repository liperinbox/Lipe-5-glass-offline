import { LedgerState } from '../types/ledger';
import { isValidDateKey } from './date';

/**
 * Projects a LedgerState as if the current date were `viewDateKey` (Time Machine mode).
 *
 * - Purely derived view state: never mutates or persists over real `state`.
 * - When `viewDateKey` is null or equals `realtimeTodayKey`, returns `state` untouched.
 * - Normalizes transaction statuses relative to `viewDateKey`:
 *   - `tx.date > viewDateKey` => `'pending'` (future relative to viewed date)
 *   - `tx.date <= viewDateKey` => `'missed'` if missed, otherwise `'confirmed'`
 * - Filters credit card `financeTransactions`, `deficitBankTransactions`,
 *   `businessLoans`, and Sell Business `batches`/`sales` that had not happened yet
 *   after `viewDateKey` so all balances, debts, available credit, and profit
 *   accurately reflect the selected past or future date.
 */
export function projectStateForTimeMachine(
  state: LedgerState,
  viewDateKey: string | null,
  realtimeTodayKey: string
): LedgerState {
  if (!viewDateKey || !isValidDateKey(viewDateKey) || viewDateKey === realtimeTodayKey) {
    return state;
  }

  const creditCardIds = new Set(
    (state.cards ?? []).filter((c) => c.kind === 'credit').map((c) => c.id)
  );

  const projectedTransactions = state.transactions.map((tx) => {
    const projectedStatus =
      tx.date > viewDateKey
        ? ('pending' as const)
        : tx.status === 'missed'
          ? ('missed' as const)
          : ('confirmed' as const);
    if (tx.status === projectedStatus) return tx;
    return {
      ...tx,
      status: projectedStatus,
    };
  });

  const projectedFinanceTransactions = (state.financeTransactions ?? []).filter((ft) => {
    if (!creditCardIds.has(ft.bankAppId)) return true;
    return !isValidDateKey(ft.date) || ft.date <= viewDateKey;
  });

  const projectedDeficitBankTransactions = (state.deficitBankTransactions ?? []).filter(
    (entry) => !isValidDateKey(entry.date) || entry.date <= viewDateKey
  );

  const projectedBusinessLoans = (state.businessLoans ?? []).filter(
    (loan) => !isValidDateKey(loan.happeningDate) || loan.happeningDate <= viewDateKey
  );

  const projectedSellBusinesses = (state.sellBusinesses ?? []).map((biz) => ({
    ...biz,
    batches: biz.batches.filter(
      (b) => !isValidDateKey(b.purchaseDate) || b.purchaseDate <= viewDateKey
    ),
    sales: (biz.sales ?? []).filter(
      (s) => !isValidDateKey(s.date) || s.date <= viewDateKey
    ),
  }));

  return {
    ...state,
    transactions: projectedTransactions,
    financeTransactions: projectedFinanceTransactions,
    deficitBankTransactions: projectedDeficitBankTransactions,
    businessLoans: projectedBusinessLoans,
    sellBusinesses: projectedSellBusinesses,
  };
}
