import { FinanceBankTransaction, Transaction } from '../types/ledger';
import { isValidDateKey } from './date';

export interface MainCashflowIndex {
  byId: Map<string, Transaction>;
  byLinkedFinanceId: Map<string, Transaction>;
}

export function buildMainCashflowIndex(
  cashflowTransactions: Transaction[]
): MainCashflowIndex {
  const byId = new Map<string, Transaction>();
  const byLinkedFinanceId = new Map<string, Transaction>();

  for (const tx of cashflowTransactions) {
    byId.set(tx.id, tx);
    if (tx.linkedFinanceTxId) {
      const existing = byLinkedFinanceId.get(tx.linkedFinanceTxId);
      if (!existing || (existing.type !== 'outflow' && tx.type === 'outflow')) {
        byLinkedFinanceId.set(tx.linkedFinanceTxId, tx);
      }
    }
  }

  return { byId, byLinkedFinanceId };
}

/**
 * Returns true when a main Cashflow transaction has already been paid/deducted:
 * - Visible (not hidden)
 * - Actual cashflow outflow (not display-only or deferred credit charge)
 * - Not marked 'missed'
 * - Either explicitly confirmed OR dated on or before todayKey
 */
export function isMainCashflowTransactionPaid(
  tx:
    | Pick<
        Transaction,
        | 'id'
        | 'date'
        | 'type'
        | 'status'
        | 'hidden'
        | 'isCardCreditCharge'
        | 'isCreditDisplayOnly'
      >
    | null
    | undefined,
  todayKey: string,
  hiddenIds?: Set<string>
): boolean {
  if (!tx) return false;
  if (tx.hidden === true || hiddenIds?.has(tx.id)) return false;
  if (tx.isCardCreditCharge || tx.isCreditDisplayOnly) return false;
  if (tx.type !== 'outflow') return false;
  if (tx.status === 'missed') return false;
  if (tx.status === 'confirmed') return true;
  if (!isValidDateKey(tx.date) || !isValidDateKey(todayKey)) return false;
  return tx.date <= todayKey;
}

export function findLinkedMainCashflowTransaction(
  entry: Pick<FinanceBankTransaction, 'id' | 'linkedCashflowTxId'>,
  index: MainCashflowIndex
): Transaction | undefined {
  if (entry.linkedCashflowTxId) {
    const direct = index.byId.get(entry.linkedCashflowTxId);
    if (direct) return direct;
  }
  return index.byLinkedFinanceId.get(entry.id);
}

/**
 * Checks whether a Finance card entry (charge or payment) has a linked transaction
 * in the main Cashflow that has already been paid as of todayKey.
 */
export function isFinanceEntryPaidInMainCashflow(
  entry: Pick<FinanceBankTransaction, 'id' | 'linkedCashflowTxId' | 'hidden'>,
  index: MainCashflowIndex,
  todayKey: string,
  hiddenIds?: Set<string>
): boolean {
  if (entry.hidden === true) return false;
  const linkedTx = findLinkedMainCashflowTransaction(entry, index);
  return isMainCashflowTransactionPaid(linkedTx, todayKey, hiddenIds);
}
