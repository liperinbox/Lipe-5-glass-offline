import {
  FinanceBankTransaction,
  LedgerState,
  Transaction,
  UserApp,
  UserCard,
} from '../types/ledger';
import { computeCreditCardChargeDueDate } from './cardManagement';
import { compareMonths, minMonth } from './date';

function buildCashflowChargeDescription(
  entry: FinanceBankTransaction,
  card: UserCard
): string {
  const note = (entry.note ?? '').trim();
  const category = (entry.category ?? '').trim();
  const isCashLoan = entry.isCashLoan === true;

  if (isCashLoan) {
    const cleanedBase = note.replace(/\s*\([^)]*\)\s*$/, '').trim();
    const baseDesc =
      cleanedBase && cleanedBase !== 'Cash Loan'
        ? cleanedBase
        : `${card.name} Cash Loan`;
    const terms = entry.installmentTerms ?? 1;
    const dueLabel =
      terms > 1 && entry.installmentIndex
        ? `Due ${entry.installmentIndex}/${terms}`
        : 'Due';
    const interestLabel =
      entry.interestPct && entry.interestPct > 0 ? ` · +${entry.interestPct}%` : '';
    return `${baseDesc} (${dueLabel}${interestLabel})`.slice(0, 300);
  }

  if (note) {
    return note.slice(0, 300);
  }
  if (category && category !== 'Card Charge') {
    return `${card.name} · ${category}`.slice(0, 300);
  }
  return `${card.name} Charge`.slice(0, 300);
}

function buildCashLoanInflowDescription(
  entry: FinanceBankTransaction,
  card: UserCard
): string {
  const rawNote = (entry.note ?? '').trim();
  // Strip trailing installment/interest suffixes like " (1/3 · +2%)" for the lump-sum inflow title
  const cleanedNote = rawNote.replace(/\s*\([^)]*\)\s*$/, '').trim();
  if (cleanedNote && cleanedNote !== 'Cash Loan') {
    return `${cleanedNote} (${card.name} Cash Loan)`.slice(0, 300);
  }
  return `${card.name} Cash Loan`.slice(0, 300);
}

/**
 * Pure, deterministic synchronization engine for direct Credit Card -> Cashflow reflections.
 *
 * Guarantees:
 * - Leaves Business Loan reflections (`businessLoanId`) untouched (governed by `businessLoanEnabled`).
 * - Leaves Finance credit card balances, charges, due dates, payments, and limits untouched.
 * - When `cardsCashflowSyncEnabled === false`: strips direct Credit Card Cashflow rows
 *   (due-date outflows, cash-loan inflows, and Cashflow-linked card payments) while preserving
 *   `linkedCashflowTxId` / `cashLoanInflowTxId` on Finance entries so toggling ON restores them cleanly.
 * - When `cardsCashflowSyncEnabled !== false`: ensures every linked Credit Card charge outflow,
 *   cash-loan inflow, and linked payment exists in Cashflow with zero duplicates while preserving
 *   existing Cashflow statuses (`confirmed` / `pending` / `missed`).
 */
export function isCardCashflowSyncActive(
  state: Pick<LedgerState, 'cardsCashflowSyncEnabled'>,
  card?: Pick<UserCard, 'cashflowSyncEnabled'> | null
): boolean {
  if (state.cardsCashflowSyncEnabled === false) return false;
  if (card && card.cashflowSyncEnabled === false) return false;
  return true;
}

export function syncCardCashflowReflections(
  state: LedgerState,
  todayKey: string
): LedgerState {
  const masterEnabled = state.cardsCashflowSyncEnabled !== false;
  const cards = state.cards ?? [];
  const apps = state.apps ?? [];
  const finTxs = state.financeTransactions ?? [];
  const prevTxs = state.transactions ?? [];

  const creditCardMap = new Map<string, UserCard>();
  for (const c of cards) {
    if (c.kind === 'credit') {
      creditCardMap.set(c.id, c);
    }
  }

  const savingsAppMap = new Map<string, UserApp>();
  for (const a of apps) {
    if (a.kind === 'savings') {
      savingsAppMap.set(a.id, a);
    }
  }

  // Partition direct Credit Card Finance entries into enabled vs paused cards
  const enabledCardFinEntries: FinanceBankTransaction[] = [];
  const disabledCardFinIds = new Set<string>();
  const disabledCardCashflowIds = new Set<string>();

  for (const ft of finTxs) {
    if (ft.businessLoanId || ft.sellBusinessId) continue;
    const card = creditCardMap.get(ft.bankAppId);
    if (!card) continue;

    const cardEnabled = masterEnabled && card.cashflowSyncEnabled !== false;
    if (cardEnabled) {
      enabledCardFinEntries.push(ft);
    } else {
      disabledCardFinIds.add(ft.id);
      if (ft.linkedCashflowTxId) disabledCardCashflowIds.add(ft.linkedCashflowTxId);
      if (ft.cashLoanInflowTxId) disabledCardCashflowIds.add(ft.cashLoanInflowTxId);
    }
  }

  if (enabledCardFinEntries.length === 0 && disabledCardFinIds.size === 0) {
    return state;
  }

  // Existing Cashflow map for preserving status/createdAt on re-sync
  const existingTxById = new Map<string, Transaction>();
  for (const tx of prevTxs) {
    existingTxById.set(tx.id, tx);
  }

  // 1. Strip direct Credit Card reflections from Cashflow for any paused/disabled card
  const baseTxs =
    disabledCardFinIds.size > 0
      ? prevTxs.filter((tx) => {
          if (tx.businessLoanId || tx.sellBusinessId) return true;
          if (disabledCardCashflowIds.has(tx.id)) return false;
          if (tx.linkedFinanceTxId && disabledCardFinIds.has(tx.linkedFinanceTxId)) return false;
          return true;
        })
      : prevTxs;

  const didStrip = baseTxs.length !== prevTxs.length;

  // 2. Restore linked Cashflow reflections for all enabled Credit Cards
  const presentIds = new Set<string>(baseTxs.map((t) => t.id));
  const toAppend: Transaction[] = [];
  const addedMonths: string[] = [];
  const handledCashLoanInflowIds = new Set<string>();
  const now = Date.now();
  let offset = 0;

  for (const ft of enabledCardFinEntries) {
    const card = creditCardMap.get(ft.bankAppId);
    if (!card) continue;

    // 1. Credit Card Charge (outflow on Due Date)
    if (ft.delta < 0 && ft.linkedCashflowTxId) {
      const cashflowId = ft.linkedCashflowTxId;
      if (!presentIds.has(cashflowId)) {
        const dueDate = ft.dueDate ?? computeCreditCardChargeDueDate(card, ft.date);
        const existing = existingTxById.get(cashflowId);
        const isCashLoan = ft.isCashLoan === true;
        const principal = ft.principalAmount ?? ft.amount;
        const terms = ft.installmentTerms ?? 1;

        const restoredOutflow: Transaction = {
          id: cashflowId,
          date: dueDate,
          description: buildCashflowChargeDescription(ft, card),
          type: 'outflow',
          amount: ft.amount,
          status:
            existing && existing.date === dueDate
              ? existing.status
              : dueDate <= todayKey
                ? 'confirmed'
                : 'pending',
          cardId: card.id,
          linkedFinanceTxId: ft.id,
          ...(ft.sourceKind && ft.sourceId
            ? { sourceKind: ft.sourceKind, sourceId: ft.sourceId }
            : {}),
          ...(isCashLoan
            ? {
                isLoan: true,
                ...(ft.installmentGroupId ? { loanGroupId: ft.installmentGroupId } : {}),
                loanPrincipalAmount: principal,
                loanTerms: terms,
                ...(ft.interestPct && ft.interestPct > 0
                  ? { loanInterestPct: ft.interestPct }
                  : {}),
              }
            : {}),
          ...(ft.hidden ? { hidden: true } : {}),
          createdAt: ft.createdAt ?? now + offset,
        };

        offset += 1;
        presentIds.add(cashflowId);
        toAppend.push(restoredOutflow);
        addedMonths.push(dueDate.slice(0, 7));
      }

      // 2. Credit Card Cash Loan Inflow (happening date, deduplicated per cashLoanInflowTxId)
      if (
        ft.isCashLoan === true &&
        ft.cashLoanInflowTxId &&
        !handledCashLoanInflowIds.has(ft.cashLoanInflowTxId)
      ) {
        handledCashLoanInflowIds.add(ft.cashLoanInflowTxId);
        const inflowId = ft.cashLoanInflowTxId;

        if (!presentIds.has(inflowId)) {
          const existing = existingTxById.get(inflowId);
          const principal = ft.principalAmount ?? ft.amount;
          const terms = ft.installmentTerms ?? 1;
          const depositBank = ft.cashLoanDepositBankId
            ? savingsAppMap.get(ft.cashLoanDepositBankId)
            : undefined;

          const restoredInflow: Transaction = {
            id: inflowId,
            date: ft.date,
            description: buildCashLoanInflowDescription(ft, card),
            type: 'inflow',
            amount: principal,
            status:
              existing && existing.date === ft.date
                ? existing.status
                : ft.date <= todayKey
                  ? 'confirmed'
                  : 'pending',
            isLoan: true,
            ...(ft.installmentGroupId ? { loanGroupId: ft.installmentGroupId } : {}),
            loanPrincipalAmount: principal,
            loanTerms: terms,
            ...(ft.interestPct && ft.interestPct > 0
              ? { loanInterestPct: ft.interestPct }
              : {}),
            linkedFinanceTxId: ft.id,
            ...(depositBank
              ? { sourceKind: 'app' as const, sourceId: depositBank.id }
              : ft.sourceKind && ft.sourceId
                ? { sourceKind: ft.sourceKind, sourceId: ft.sourceId }
                : {}),
            ...(ft.hidden ? { hidden: true } : {}),
            createdAt: ft.createdAt ?? now + offset,
          };

          offset += 1;
          presentIds.add(inflowId);
          toAppend.push(restoredInflow);
          addedMonths.push(ft.date.slice(0, 7));
        }
      }
      continue;
    }

    // 3. Cashflow-Linked Credit Card Payment (outflow on Payment Date)
    if (ft.delta > 0 && ft.linkedCashflowTxId) {
      const cashflowId = ft.linkedCashflowTxId;
      if (!presentIds.has(cashflowId)) {
        const existing = existingTxById.get(cashflowId);
        const cashflowDesc = ft.note
          ? `${card.name} Payment · ${ft.note}`.slice(0, 300)
          : `${card.name} Payment`.slice(0, 300);

        const restoredPayment: Transaction = {
          id: cashflowId,
          date: ft.date,
          description: cashflowDesc,
          type: 'outflow',
          amount: ft.amount,
          status:
            existing && existing.date === ft.date
              ? existing.status
              : ft.date <= todayKey
                ? 'confirmed'
                : 'pending',
          ...(ft.paymentSourceAppId
            ? { sourceKind: 'app' as const, sourceId: ft.paymentSourceAppId }
            : {}),
          cardPaymentForCardId: card.id,
          linkedFinanceTxId: ft.id,
          ...(ft.hidden ? { hidden: true } : {}),
          createdAt: ft.createdAt ?? now + offset,
        };

        offset += 1;
        presentIds.add(cashflowId);
        toAppend.push(restoredPayment);
        addedMonths.push(ft.date.slice(0, 7));
      }
    }
  }

  if (toAppend.length === 0) {
    if (!didStrip) {
      return state;
    }
    return {
      ...state,
      transactions: baseTxs,
    };
  }

  let nextRootMonth = state.rootMonth;
  let nextRootDate = state.rootDate;
  let nextRootBalance = state.rootBalance;
  const nextManualOverrides = { ...state.manualOverrides };
  const nextStartingDates = { ...(state.startingDates ?? {}) };

  if (addedMonths.length > 0) {
    const earliestAdded = minMonth(addedMonths);
    if (!nextRootMonth) {
      nextRootMonth = earliestAdded;
    } else if (compareMonths(earliestAdded, nextRootMonth) < 0) {
      if (nextManualOverrides[nextRootMonth] === undefined && nextRootBalance !== 0) {
        nextManualOverrides[nextRootMonth] = nextRootBalance;
      }
      if (nextRootDate && !nextStartingDates[nextRootMonth]) {
        nextStartingDates[nextRootMonth] = nextRootDate;
      }
      nextRootMonth = earliestAdded;
      nextRootBalance = 0;
      nextRootDate = undefined;
    }
  }

  return {
    ...state,
    rootMonth: nextRootMonth,
    rootDate: nextRootDate,
    rootBalance: nextRootBalance,
    manualOverrides: nextManualOverrides,
    startingDates: nextStartingDates,
    transactions: [...baseTxs, ...toAppend],
  };
}
