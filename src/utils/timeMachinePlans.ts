import {
  AutomationRule,
  BusinessLoanRecord,
  CalendarEvent,
  DeficitBankTransaction,
  FinanceBankTransaction,
  LedgerState,
  SalaryConfig,
  SellBusinessRecord,
  TimeMachinePlan,
  TimeMachinePlanActionType,
  Transaction,
  TransactionType,
} from '../types/ledger';
import { formatPeso } from './currency';
import { compareMonths, getMonthName, isValidDateKey, minMonth } from './date';
import { createTransactionId } from './parser';

export interface CollectionDiff<T extends { id: string }> {
  added: T[];
  updated: Array<{ before: T; after: T }>;
  removed: T[];
}

export interface RootSettingsChange {
  before: {
    rootMonth: string | null;
    rootDate?: string;
    rootBalance: number;
    manualOverrides: Record<string, number>;
    startingDates?: Record<string, string>;
  };
  after: {
    rootMonth: string | null;
    rootDate?: string;
    rootBalance: number;
    manualOverrides: Record<string, number>;
    startingDates?: Record<string, string>;
  };
}

export interface TimeMachinePlanPatch {
  version: 1;
  transactions?: CollectionDiff<Transaction>;
  financeTransactions?: CollectionDiff<FinanceBankTransaction>;
  calendarEvents?: CollectionDiff<CalendarEvent>;
  deficitBankTransactions?: CollectionDiff<DeficitBankTransaction>;
  businessLoans?: CollectionDiff<BusinessLoanRecord>;
  sellBusinesses?: CollectionDiff<SellBusinessRecord>;
  automations?: CollectionDiff<AutomationRule>;
  salaries?: CollectionDiff<SalaryConfig>;
  rootSettings?: RootSettingsChange;
}

export interface PlanPreviewItem {
  kind: 'added' | 'updated' | 'removed';
  label: string;
  date: string;
  amount?: number;
  txType?: TransactionType;
  detail?: string;
}

const MAX_PATCH_JSON_CHARS = 95000;

function roundCurrency(value: number): number {
  return Math.round((Number.isFinite(value) ? value : 0) * 100) / 100;
}

function formatReadableDate(ymd: string): string {
  if (!isValidDateKey(ymd)) return ymd;
  const [y, m, d] = ymd.split('-').map(Number);
  return `${getMonthName(m, true)} ${d}, ${y}`;
}

function diffById<T extends { id: string }>(
  prevList: readonly T[] | undefined,
  nextList: readonly T[] | undefined
): CollectionDiff<T> | undefined {
  const prevItems = prevList ?? [];
  const nextItems = nextList ?? [];
  const prevMap = new Map(prevItems.map((item) => [item.id, item]));
  const nextMap = new Map(nextItems.map((item) => [item.id, item]));

  const added: T[] = [];
  const updated: Array<{ before: T; after: T }> = [];
  const removed: T[] = [];

  for (const item of nextItems) {
    const prev = prevMap.get(item.id);
    if (!prev) {
      added.push(item);
    } else if (JSON.stringify(prev) !== JSON.stringify(item)) {
      updated.push({ before: prev, after: item });
    }
  }
  for (const item of prevItems) {
    if (!nextMap.has(item.id)) {
      removed.push(item);
    }
  }

  if (added.length === 0 && updated.length === 0 && removed.length === 0) {
    return undefined;
  }
  return { added, updated, removed };
}

function hasCollectionChanges<T extends { id: string }>(diff?: CollectionDiff<T>): boolean {
  if (!diff) return false;
  return diff.added.length > 0 || diff.updated.length > 0 || diff.removed.length > 0;
}

function normalizeRealtimeTxStatus(tx: Transaction, realtimeTodayKey: string): Transaction {
  if (!isValidDateKey(tx.date) || !isValidDateKey(realtimeTodayKey)) return tx;
  const nextStatus =
    tx.date > realtimeTodayKey
      ? ('pending' as const)
      : tx.status === 'missed'
        ? ('missed' as const)
        : ('confirmed' as const);
  if (tx.status === nextStatus) return tx;
  return { ...tx, status: nextStatus };
}

function applyCollectionDiff<T extends { id: string }>(
  currentList: readonly T[] | undefined,
  diff: CollectionDiff<T> | undefined,
  transformItem?: (item: T) => T
): T[] {
  const base = [...(currentList ?? [])];
  if (!diff) return base;

  const removedIds = new Set(diff.removed.map((item) => item.id));
  const updatedMap = new Map(diff.updated.map((pair) => [pair.after.id, pair.after]));
  const nextList: T[] = [];
  const existingIds = new Set<string>();

  for (const item of base) {
    if (removedIds.has(item.id)) continue;
    const replacement = updatedMap.get(item.id);
    const resolved = replacement ? (transformItem ? transformItem(replacement) : replacement) : item;
    nextList.push(resolved);
    existingIds.add(resolved.id);
  }

  // If an updated item wasn't in base yet, still apply it; add all added items cleanly
  for (const pair of diff.updated) {
    if (!existingIds.has(pair.after.id)) {
      const resolved = transformItem ? transformItem(pair.after) : pair.after;
      nextList.push(resolved);
      existingIds.add(resolved.id);
    }
  }

  for (const item of diff.added) {
    if (existingIds.has(item.id)) continue;
    const resolved = transformItem ? transformItem(item) : item;
    nextList.push(resolved);
    existingIds.add(resolved.id);
  }

  return nextList;
}

function revertCollectionDiff<T extends { id: string }>(
  currentList: readonly T[] | undefined,
  diff: CollectionDiff<T> | undefined,
  transformItem?: (item: T) => T
): T[] {
  const base = [...(currentList ?? [])];
  if (!diff) return base;

  const addedIds = new Set(diff.added.map((item) => item.id));
  const beforeMap = new Map(diff.updated.map((pair) => [pair.before.id, pair.before]));
  const nextList: T[] = [];
  const existingIds = new Set<string>();

  for (const item of base) {
    if (addedIds.has(item.id)) continue;
    const prior = beforeMap.get(item.id);
    const resolved = prior ? (transformItem ? transformItem(prior) : prior) : item;
    nextList.push(resolved);
    existingIds.add(resolved.id);
  }

  for (const item of diff.removed) {
    if (existingIds.has(item.id)) continue;
    const resolved = transformItem ? transformItem(item) : item;
    nextList.push(resolved);
    existingIds.add(resolved.id);
  }

  return nextList;
}

export function parseTimeMachinePlanPatch(patchJson: string): TimeMachinePlanPatch | null {
  if (!patchJson || typeof patchJson !== 'string') return null;
  try {
    const parsed = JSON.parse(patchJson) as TimeMachinePlanPatch;
    if (!parsed || typeof parsed !== 'object' || parsed.version !== 1) return null;
    return parsed;
  } catch {
    return null;
  }
}

/**
 * Inspects `(prev, next)` state inside Time Machine and creates a human-readable,
 * reversible `TimeMachinePlan` capturing what the user did, the assigned date,
 * amount, and full description. Returns `null` when no meaningful changes occurred.
 */
export function extractTimeMachinePlanFromDiff(
  prev: LedgerState,
  next: LedgerState,
  timeMachineDate: string
): TimeMachinePlan | null {
  const safeTmDate = isValidDateKey(timeMachineDate) ? timeMachineDate : '2026-01-01';

  const txDiff = diffById(prev.transactions, next.transactions);
  const finDiff = diffById(prev.financeTransactions, next.financeTransactions);
  const calDiff = diffById(prev.calendarEvents, next.calendarEvents);
  const defDiff = diffById(prev.deficitBankTransactions, next.deficitBankTransactions);
  const bizLoanDiff = diffById(prev.businessLoans, next.businessLoans);
  const sellBizDiff = diffById(prev.sellBusinesses, next.sellBusinesses);
  const autoDiff = diffById(prev.automations, next.automations);
  const salDiff = diffById(prev.salaries, next.salaries);

  const rootChanged =
    prev.rootBalance !== next.rootBalance ||
    prev.rootDate !== next.rootDate ||
    prev.rootMonth !== next.rootMonth ||
    JSON.stringify(prev.manualOverrides ?? {}) !== JSON.stringify(next.manualOverrides ?? {}) ||
    JSON.stringify(prev.startingDates ?? {}) !== JSON.stringify(next.startingDates ?? {});

  const rootSettings: RootSettingsChange | undefined = rootChanged
    ? {
        before: {
          rootMonth: prev.rootMonth,
          ...(prev.rootDate ? { rootDate: prev.rootDate } : {}),
          rootBalance: prev.rootBalance,
          manualOverrides: { ...(prev.manualOverrides ?? {}) },
          ...(prev.startingDates ? { startingDates: { ...prev.startingDates } } : {}),
        },
        after: {
          rootMonth: next.rootMonth,
          ...(next.rootDate ? { rootDate: next.rootDate } : {}),
          rootBalance: next.rootBalance,
          manualOverrides: { ...(next.manualOverrides ?? {}) },
          ...(next.startingDates ? { startingDates: { ...next.startingDates } } : {}),
        },
      }
    : undefined;

  if (
    !hasCollectionChanges(txDiff) &&
    !hasCollectionChanges(finDiff) &&
    !hasCollectionChanges(calDiff) &&
    !hasCollectionChanges(defDiff) &&
    !hasCollectionChanges(bizLoanDiff) &&
    !hasCollectionChanges(sellBizDiff) &&
    !hasCollectionChanges(autoDiff) &&
    !hasCollectionChanges(salDiff) &&
    !rootSettings
  ) {
    return null;
  }

  const patch: TimeMachinePlanPatch = {
    version: 1,
    ...(txDiff ? { transactions: txDiff } : {}),
    ...(finDiff ? { financeTransactions: finDiff } : {}),
    ...(calDiff ? { calendarEvents: calDiff } : {}),
    ...(defDiff ? { deficitBankTransactions: defDiff } : {}),
    ...(bizLoanDiff ? { businessLoans: bizLoanDiff } : {}),
    ...(sellBizDiff ? { sellBusinesses: sellBizDiff } : {}),
    ...(autoDiff ? { automations: autoDiff } : {}),
    ...(salDiff ? { salaries: salDiff } : {}),
    ...(rootSettings ? { rootSettings } : {}),
  };

  let patchJson = JSON.stringify(patch);
  if (patchJson.length > MAX_PATCH_JSON_CHARS) {
    // Safety guard so Firestore document size stays well under limits
    patchJson = patchJson.slice(0, MAX_PATCH_JSON_CHARS);
  }

  const cardById = new Map((next.cards ?? prev.cards ?? []).map((c) => [c.id, c]));
  const friendById = new Map((next.friends ?? prev.friends ?? []).map((f) => [f.id, f]));

  let actionType: TimeMachinePlanActionType = 'other';
  let actionLabel = 'Planned Change';
  let title = 'Ledger Update';
  let description = 'Planned change logged while browsing Time Machine.';
  let date = safeTmDate;
  let amount = 0;
  let txType: TransactionType | undefined;

  // 1. Deficit Bank changes
  if (hasCollectionChanges(defDiff)) {
    actionType = 'deficit_bank';
    const added = defDiff!.added[0];
    const updated = defDiff!.updated[0];
    const removed = defDiff!.removed[0];
    if (added) {
      date = isValidDateKey(added.date) ? added.date : safeTmDate;
      amount = roundCurrency(added.amount);
      txType = added.type;
      actionLabel =
        added.type === 'inflow' ? 'Deficit Bank Deposit' : 'Deficit Bank Withdrawal';
      title = added.description || actionLabel;
      description =
        added.type === 'inflow'
          ? `Deposit ${formatPeso(amount)} into Deficit Bank on ${formatReadableDate(date)} ("${title}").`
          : `Withdraw ${formatPeso(amount)} from Deficit Bank into main Cashflow on ${formatReadableDate(date)} ("${title}").`;
    } else if (updated) {
      date = isValidDateKey(updated.after.date) ? updated.after.date : safeTmDate;
      amount = roundCurrency(updated.after.amount);
      txType = updated.after.type;
      actionLabel = 'Edited Deficit Bank Entry';
      title = updated.after.description || 'Deficit Bank Entry';
      description = `Updated "${updated.before.description}" from ${formatPeso(updated.before.amount)} (${formatReadableDate(updated.before.date)}) to ${formatPeso(updated.after.amount)} (${formatReadableDate(date)}).`;
    } else if (removed) {
      date = isValidDateKey(removed.date) ? removed.date : safeTmDate;
      amount = roundCurrency(removed.amount);
      txType = removed.type;
      actionLabel = 'Deleted Deficit Bank Entry';
      title = removed.description || 'Deficit Bank Entry';
      description = `Removed Deficit Bank ${removed.type === 'inflow' ? 'deposit' : 'withdrawal'} of ${formatPeso(amount)} on ${formatReadableDate(date)}.`;
    }
  }
  // 2. Calendar Events
  else if (hasCollectionChanges(calDiff)) {
    actionType = 'calendar_event';
    const added = calDiff!.added[0];
    const updated = calDiff!.updated[0];
    const removed = calDiff!.removed[0];
    if (added) {
      date = isValidDateKey(added.date) ? added.date : safeTmDate;
      amount = roundCurrency(added.amount ?? added.savedAmount ?? 0);
      txType = added.txType;
      actionLabel = 'Added Calendar Event';
      title = added.title || 'Calendar Event';
      description = `Planned calendar event "${title}" on ${formatReadableDate(date)}${amount > 0 ? ` (${formatPeso(amount)})` : ''}.`;
    } else if (updated) {
      date = isValidDateKey(updated.after.date) ? updated.after.date : safeTmDate;
      const savedDiff = roundCurrency(
        (updated.after.savedAmount ?? 0) - (updated.before.savedAmount ?? 0)
      );
      amount = roundCurrency(
        savedDiff !== 0 ? Math.abs(savedDiff) : updated.after.amount ?? updated.after.savedAmount ?? 0
      );
      txType = updated.after.txType;
      actionLabel = savedDiff !== 0 ? 'Event Piggy Bank Update' : 'Edited Calendar Event';
      title = updated.after.title || 'Calendar Event';
      description =
        savedDiff !== 0
          ? `Updated saved funds for "${title}" (${formatReadableDate(date)}) from ${formatPeso(updated.before.savedAmount ?? 0)} to ${formatPeso(updated.after.savedAmount ?? 0)}.`
          : `Edited calendar event "${title}" scheduled on ${formatReadableDate(date)}.`;
    } else if (removed) {
      date = isValidDateKey(removed.date) ? removed.date : safeTmDate;
      amount = roundCurrency(removed.amount ?? 0);
      actionLabel = 'Deleted Calendar Event';
      title = removed.title || 'Calendar Event';
      description = `Removed calendar event "${title}" from ${formatReadableDate(date)}.`;
    }
  }
  // 3. Business Loans
  else if (hasCollectionChanges(bizLoanDiff)) {
    actionType = 'business_loan';
    const added = bizLoanDiff!.added[0];
    const updated = bizLoanDiff!.updated[0];
    const removed = bizLoanDiff!.removed[0];
    if (added) {
      const borrowerLabel =
        added.name || friendById.get(added.borrowerFriendId)?.name || 'borrower';
      date = isValidDateKey(added.happeningDate) ? added.happeningDate : safeTmDate;
      amount = roundCurrency(added.principalAmount);
      txType = 'outflow';
      actionLabel = 'Added Business Loan';
      title = added.name ? added.name : `Loan to ${borrowerLabel}`;
      description = `Added Business Loan of ${formatPeso(amount)} for ${borrowerLabel} on ${formatReadableDate(date)} (${added.terms} term${added.terms > 1 ? 's' : ''}).`;
    } else if (updated) {
      const borrowerLabel =
        updated.after.name || friendById.get(updated.after.borrowerFriendId)?.name || 'borrower';
      date = isValidDateKey(updated.after.happeningDate) ? updated.after.happeningDate : safeTmDate;
      amount = roundCurrency(updated.after.principalAmount);
      actionLabel = 'Edited Business Loan';
      title = updated.after.name ? updated.after.name : `Loan to ${borrowerLabel}`;
      description = `Updated Business Loan for ${borrowerLabel} (${formatPeso(amount)} on ${formatReadableDate(date)}).`;
    } else if (removed) {
      const borrowerLabel =
        removed.name || friendById.get(removed.borrowerFriendId)?.name || 'borrower';
      date = isValidDateKey(removed.happeningDate) ? removed.happeningDate : safeTmDate;
      amount = roundCurrency(removed.principalAmount);
      actionLabel = 'Deleted Business Loan';
      title = removed.name ? removed.name : `Loan to ${borrowerLabel}`;
      description = `Deleted Business Loan of ${formatPeso(amount)} (${formatReadableDate(date)}).`;
    }
  }
  // 4. Sell Business
  else if (hasCollectionChanges(sellBizDiff)) {
    actionType = 'sell_business';
    const target =
      sellBizDiff!.added[0] ?? sellBizDiff!.updated[0]?.after ?? sellBizDiff!.removed[0];
    actionLabel = sellBizDiff!.added.length > 0
      ? 'Added Sell Business'
      : sellBizDiff!.removed.length > 0
        ? 'Deleted Sell Business'
        : 'Updated Sell Business';
    title = target?.name || 'Sell Business';
    const addedTx = txDiff?.added[0];
    date = addedTx && isValidDateKey(addedTx.date) ? addedTx.date : safeTmDate;
    amount = roundCurrency(addedTx?.amount ?? 0);
    txType = addedTx?.type;
    description = `${actionLabel} "${title}" on ${formatReadableDate(date)}${amount > 0 ? ` (${formatPeso(amount)})` : ''}.`;
  }
  // 5. Credit Card Charges, Cash Loans & Card Payments (via Finance Transactions)
  else if (hasCollectionChanges(finDiff)) {
    const addedFin = finDiff!.added;
    const removedFin = finDiff!.removed;
    const updatedFin = finDiff!.updated;
    const cardCharges = addedFin.filter((ft) => {
      const card = cardById.get(ft.bankAppId);
      return card?.kind === 'credit' && ft.type === 'outflow';
    });
    const cardPayments = addedFin.filter((ft) => {
      const card = cardById.get(ft.bankAppId);
      return card?.kind === 'credit' && ft.type === 'inflow';
    });

    if (cardCharges.length > 0) {
      const first = cardCharges[0];
      const card = cardById.get(first.bankAppId);
      const isCashLoan = Boolean(first.isCashLoan);
      actionType = isCashLoan ? 'add_loan' : 'card_charge';
      date = isValidDateKey(first.date) ? first.date : safeTmDate;
      const principal = roundCurrency(
        first.principalAmount ?? cardCharges.reduce((s, c) => s + c.amount, 0)
      );
      amount = principal;
      txType = isCashLoan ? 'inflow' : 'outflow';
      const terms = first.installmentTerms ?? cardCharges.length;
      const dueDates = cardCharges
        .map((c) => c.dueDate || c.date)
        .filter((d): d is string => Boolean(d))
        .sort();
      const firstDue = dueDates[0];
      actionLabel = isCashLoan
        ? `Card Cash Loan · ${card?.name ?? 'Card'}`
        : `Card Charge · ${card?.name ?? 'Card'}`;
      title = first.note || (isCashLoan ? `${card?.name ?? 'Card'} Cash Loan` : first.category || 'Card Charge');
      description = `${isCashLoan ? 'Cash Loan' : 'Credit charge'} of ${formatPeso(principal)} on ${card?.name ?? 'Credit Card'} on ${formatReadableDate(date)} (${terms} term${terms > 1 ? 's' : ''}${firstDue ? `, first due ${formatReadableDate(firstDue)}` : ''})${first.note ? ` · "${first.note}"` : ''}.`;
    } else if (cardPayments.length > 0) {
      const first = cardPayments[0];
      const card = cardById.get(first.bankAppId);
      actionType = 'card_payment';
      date = isValidDateKey(first.date) ? first.date : safeTmDate;
      amount = roundCurrency(first.amount);
      txType = 'outflow';
      actionLabel = `Card Payment · ${card?.name ?? 'Card'}`;
      title = first.note || `Pay ${card?.name ?? 'Card'}`;
      description = `Paid ${formatPeso(amount)} toward ${card?.name ?? 'Credit Card'} on ${formatReadableDate(date)}.`;
    } else if (addedFin.length > 0) {
      const first = addedFin[0];
      actionType = 'add_tx';
      date = isValidDateKey(first.date) ? first.date : safeTmDate;
      amount = roundCurrency(first.amount);
      txType = first.type === 'inflow' || first.type === 'outflow' ? first.type : undefined;
      actionLabel = first.type === 'inflow' ? 'Finance Inflow' : 'Finance Outflow';
      title = first.note || first.category || 'Finance Entry';
      description = `Added Finance ${first.type} of ${formatPeso(amount)} ("${title}") on ${formatReadableDate(date)}.`;
    } else if (updatedFin.length > 0) {
      const first = updatedFin[0];
      actionType = 'edit_tx';
      date = isValidDateKey(first.after.date) ? first.after.date : safeTmDate;
      amount = roundCurrency(first.after.amount);
      txType =
        first.after.type === 'inflow' || first.after.type === 'outflow'
          ? first.after.type
          : undefined;
      actionLabel = 'Edited Finance Entry';
      title = first.after.note || first.after.category || 'Finance Entry';
      description = `Updated Finance entry "${title}" from ${formatPeso(first.before.amount)} to ${formatPeso(first.after.amount)} (${formatReadableDate(date)}).`;
    } else if (removedFin.length > 0) {
      const first = removedFin[0];
      actionType = 'delete_tx';
      date = isValidDateKey(first.date) ? first.date : safeTmDate;
      amount = roundCurrency(first.amount);
      txType = first.type === 'inflow' || first.type === 'outflow' ? first.type : undefined;
      actionLabel = 'Deleted Finance Entry';
      title = first.note || first.category || 'Finance Entry';
      description = `Removed Finance entry "${title}" (${formatPeso(amount)} on ${formatReadableDate(date)}).`;
    }
  }
  // 6. Main Cashflow Transactions (Add / Loan / Edit / Delete)
  else if (hasCollectionChanges(txDiff)) {
    const added = txDiff!.added;
    const updated = txDiff!.updated;
    const removed = txDiff!.removed;

    const addedLoanInflow = added.find((t) => t.isLoan && t.type === 'inflow');
    if (addedLoanInflow) {
      actionType = 'add_loan';
      date = isValidDateKey(addedLoanInflow.date) ? addedLoanInflow.date : safeTmDate;
      amount = roundCurrency(addedLoanInflow.amount);
      txType = 'inflow';
      const friend =
        addedLoanInflow.sourceKind === 'friend' && addedLoanInflow.sourceId
          ? friendById.get(addedLoanInflow.sourceId)
          : undefined;
      const outflows = added.filter((t) => t.type === 'outflow').sort((a, b) => a.date.localeCompare(b.date));
      const dueSummary =
        outflows.length === 1
          ? `due ${formatReadableDate(outflows[0].date)}`
          : outflows.length > 1
            ? `${outflows.length} repayments starting ${formatReadableDate(outflows[0].date)}`
            : 'scheduled repayment';
      actionLabel = friend ? `Borrow from ${friend.name}` : 'Added Loan';
      title = addedLoanInflow.description || actionLabel;
      description = `Planned loan of ${formatPeso(amount)} on ${formatReadableDate(date)}${friend ? ` from ${friend.name}` : ''} (${dueSummary}).`;
    } else if (added.length > 0 && removed.length === 0 && updated.length === 0) {
      actionType = 'add_tx';
      const first = added[0];
      date = isValidDateKey(first.date) ? first.date : safeTmDate;
      const total = roundCurrency(added.reduce((s, t) => s + t.amount, 0));
      amount = total;
      txType = added.every((t) => t.type === first.type) ? first.type : undefined;
      actionLabel =
        added.length > 1
          ? `Added ${added.length} Transactions`
          : first.type === 'inflow'
            ? 'Added Inflow'
            : 'Added Outflow';
      title =
        added.length === 1
          ? first.description || (first.type === 'inflow' ? 'Cash Inflow' : 'Cash Outflow')
          : `${first.description || 'Transaction'} +${added.length - 1} more`;
      description =
        added.length === 1
          ? `Added ${first.type === 'inflow' ? 'inflow' : 'outflow'} of ${formatPeso(first.amount)} ("${title}") assigned on ${formatReadableDate(date)}.`
          : `Added ${added.length} transactions totaling ${formatPeso(total)} starting on ${formatReadableDate(date)}.`;
    } else if (updated.length > 0) {
      actionType = 'edit_tx';
      const first = updated[0];
      date = isValidDateKey(first.after.date) ? first.after.date : safeTmDate;
      amount = roundCurrency(first.after.amount);
      txType = first.after.type;
      actionLabel =
        updated.length > 1 ? `Edited ${updated.length} Transactions` : 'Edited Transaction';
      title = first.after.description || 'Transaction';
      const changes: string[] = [];
      if (first.before.amount !== first.after.amount) {
        changes.push(`amount ${formatPeso(first.before.amount)} → ${formatPeso(first.after.amount)}`);
      }
      if (first.before.date !== first.after.date) {
        changes.push(
          `date ${formatReadableDate(first.before.date)} → ${formatReadableDate(first.after.date)}`
        );
      }
      if (first.before.description !== first.after.description) {
        changes.push(`label "${first.before.description}" → "${first.after.description}"`);
      }
      if (first.before.hidden !== first.after.hidden) {
        changes.push(first.after.hidden ? 'hidden from balance' : 'restored to balance');
      }
      if (first.before.status !== first.after.status) {
        changes.push(`status ${first.before.status} → ${first.after.status}`);
      }
      description =
        changes.length > 0
          ? `Edited "${title}": ${changes.join(', ')}.`
          : `Updated "${title}" (${formatPeso(amount)} on ${formatReadableDate(date)}).`;
    } else if (removed.length > 0) {
      actionType = 'delete_tx';
      const first = removed[0];
      date = isValidDateKey(first.date) ? first.date : safeTmDate;
      amount = roundCurrency(removed.reduce((s, t) => s + t.amount, 0));
      txType = removed.every((t) => t.type === first.type) ? first.type : undefined;
      actionLabel =
        removed.length > 1 ? `Deleted ${removed.length} Transactions` : 'Deleted Transaction';
      title =
        removed.length === 1
          ? first.description || 'Transaction'
          : `${first.description || 'Transaction'} +${removed.length - 1} more`;
      description =
        removed.length === 1
          ? `Deleted ${first.type} "${title}" (${formatPeso(first.amount)}) on ${formatReadableDate(date)}.`
          : `Deleted ${removed.length} transactions totaling ${formatPeso(amount)}.`;
    }
  }
  // 7. Starting Balance / Manual Overrides
  else if (rootSettings) {
    actionType = 'update_balance';
    actionLabel = 'Updated Starting Balance';
    title = 'Starting Balance';
    amount = roundCurrency(Math.abs(rootSettings.after.rootBalance));
    date = rootSettings.after.rootDate && isValidDateKey(rootSettings.after.rootDate)
      ? rootSettings.after.rootDate
      : safeTmDate;
    description = `Adjusted starting balance settings from ${formatPeso(rootSettings.before.rootBalance)} to ${formatPeso(rootSettings.after.rootBalance)}.`;
  }
  // 8. Automations or Salaries
  else if (hasCollectionChanges(autoDiff) || hasCollectionChanges(salDiff)) {
    actionType = 'other';
    actionLabel = hasCollectionChanges(salDiff) ? 'Updated Salary Rule' : 'Updated Automation';
    title = hasCollectionChanges(salDiff)
      ? salDiff!.added[0]?.name ?? salDiff!.updated[0]?.after.name ?? 'Salary'
      : autoDiff!.added[0]?.tagName ?? autoDiff!.updated[0]?.after.tagName ?? 'Automation';
    description = `${actionLabel} ("${title}") while in Time Machine (${formatReadableDate(safeTmDate)}).`;
  }

  return {
    id: createTransactionId(),
    actionType,
    actionLabel: actionLabel.slice(0, 120),
    title: title.slice(0, 200),
    description: description.slice(0, 2000),
    date,
    timeMachineDate: safeTmDate,
    amount: roundCurrency(Math.max(0, amount)),
    ...(txType ? { txType } : {}),
    activated: false,
    patchJson,
    createdAt: Date.now(),
  };
}

/**
 * Applies a TimeMachinePlan onto the real-time LedgerState on its assigned dates,
 * normalizing transaction statuses relative to `realtimeTodayKey`, and marks `plan.activated = true`.
 */
export function applyTimeMachinePlan(
  state: LedgerState,
  plan: TimeMachinePlan,
  realtimeTodayKey: string
): LedgerState {
  const patch = parseTimeMachinePlanPatch(plan.patchJson);
  if (!patch) {
    return {
      ...state,
      timeMachinePlans: (state.timeMachinePlans ?? []).map((p) =>
        p.id === plan.id ? { ...p, activated: true, activatedAt: Date.now() } : p
      ),
    };
  }

  const nextTransactions = applyCollectionDiff(state.transactions, patch.transactions, (tx) =>
    normalizeRealtimeTxStatus(tx, realtimeTodayKey)
  );
  const nextFinanceTransactions = applyCollectionDiff(
    state.financeTransactions,
    patch.financeTransactions
  );
  const nextCalendarEvents = applyCollectionDiff(state.calendarEvents, patch.calendarEvents);
  const nextDeficitBank = applyCollectionDiff(
    state.deficitBankTransactions,
    patch.deficitBankTransactions
  );
  const nextBusinessLoans = applyCollectionDiff(state.businessLoans, patch.businessLoans);
  const nextSellBusinesses = applyCollectionDiff(state.sellBusinesses, patch.sellBusinesses);
  const nextAutomations = applyCollectionDiff(state.automations, patch.automations);
  const nextSalaries = applyCollectionDiff(state.salaries, patch.salaries);

  // Ensure rootMonth covers any newly activated earlier transactions
  let nextRootMonth = patch.rootSettings ? patch.rootSettings.after.rootMonth : state.rootMonth;
  const addedMonths = (patch.transactions?.added ?? [])
    .map((t) => t.date.slice(0, 7))
    .filter((ym) => ym.length === 7);
  if (addedMonths.length > 0) {
    const earliest = minMonth(addedMonths);
    if (earliest) {
      if (!nextRootMonth || compareMonths(earliest, nextRootMonth) < 0) {
        nextRootMonth = earliest;
      }
    }
  }

  const nextPlans = (state.timeMachinePlans ?? []).map((p) =>
    p.id === plan.id ? { ...p, activated: true, activatedAt: Date.now() } : p
  );

  return {
    ...state,
    rootMonth: nextRootMonth,
    ...(patch.rootSettings
      ? {
          rootDate: patch.rootSettings.after.rootDate,
          rootBalance: patch.rootSettings.after.rootBalance,
          manualOverrides: { ...patch.rootSettings.after.manualOverrides },
          startingDates: patch.rootSettings.after.startingDates
            ? { ...patch.rootSettings.after.startingDates }
            : state.startingDates,
        }
      : {}),
    transactions: nextTransactions,
    financeTransactions: nextFinanceTransactions,
    calendarEvents: nextCalendarEvents,
    deficitBankTransactions: nextDeficitBank,
    businessLoans: nextBusinessLoans,
    sellBusinesses: nextSellBusinesses,
    automations: nextAutomations,
    salaries: nextSalaries,
    timeMachinePlans: nextPlans,
  };
}

/**
 * Reverts a previously activated TimeMachinePlan from the real-time LedgerState
 * and marks `plan.activated = false`.
 */
export function revertTimeMachinePlan(
  state: LedgerState,
  plan: TimeMachinePlan,
  realtimeTodayKey: string
): LedgerState {
  const patch = parseTimeMachinePlanPatch(plan.patchJson);
  if (!patch) {
    return {
      ...state,
      timeMachinePlans: (state.timeMachinePlans ?? []).map((p) =>
        p.id === plan.id ? { ...p, activated: false, activatedAt: undefined } : p
      ),
    };
  }

  const nextTransactions = revertCollectionDiff(state.transactions, patch.transactions, (tx) =>
    normalizeRealtimeTxStatus(tx, realtimeTodayKey)
  );
  const nextFinanceTransactions = revertCollectionDiff(
    state.financeTransactions,
    patch.financeTransactions
  );
  const nextCalendarEvents = revertCollectionDiff(state.calendarEvents, patch.calendarEvents);
  const nextDeficitBank = revertCollectionDiff(
    state.deficitBankTransactions,
    patch.deficitBankTransactions
  );
  const nextBusinessLoans = revertCollectionDiff(state.businessLoans, patch.businessLoans);
  const nextSellBusinesses = revertCollectionDiff(state.sellBusinesses, patch.sellBusinesses);
  const nextAutomations = revertCollectionDiff(state.automations, patch.automations);
  const nextSalaries = revertCollectionDiff(state.salaries, patch.salaries);

  const nextPlans = (state.timeMachinePlans ?? []).map((p) =>
    p.id === plan.id ? { ...p, activated: false, activatedAt: undefined } : p
  );

  return {
    ...state,
    ...(patch.rootSettings
      ? {
          rootMonth: patch.rootSettings.before.rootMonth,
          rootDate: patch.rootSettings.before.rootDate,
          rootBalance: patch.rootSettings.before.rootBalance,
          manualOverrides: { ...patch.rootSettings.before.manualOverrides },
          startingDates: patch.rootSettings.before.startingDates
            ? { ...patch.rootSettings.before.startingDates }
            : state.startingDates,
        }
      : {}),
    transactions: nextTransactions,
    financeTransactions: nextFinanceTransactions,
    calendarEvents: nextCalendarEvents,
    deficitBankTransactions: nextDeficitBank,
    businessLoans: nextBusinessLoans,
    sellBusinesses: nextSellBusinesses,
    automations: nextAutomations,
    salaries: nextSalaries,
    timeMachinePlans: nextPlans,
  };
}

/**
 * Extracts a concise list of affected items from a plan's patch for display inside
 * the Plan Detail popup window.
 */
export function buildPlanPreviewItems(plan: TimeMachinePlan): PlanPreviewItem[] {
  const patch = parseTimeMachinePlanPatch(plan.patchJson);
  if (!patch) return [];

  const items: PlanPreviewItem[] = [];

  if (patch.transactions) {
    for (const tx of patch.transactions.added) {
      items.push({
        kind: 'added',
        label: tx.description || (tx.type === 'inflow' ? 'Cash Inflow' : 'Cash Outflow'),
        date: tx.date,
        amount: tx.amount,
        txType: tx.type,
      });
    }
    for (const pair of patch.transactions.updated) {
      items.push({
        kind: 'updated',
        label: pair.after.description || 'Transaction',
        date: pair.after.date,
        amount: pair.after.amount,
        txType: pair.after.type,
        detail:
          pair.before.amount !== pair.after.amount || pair.before.date !== pair.after.date
            ? `Was ${formatPeso(pair.before.amount)} on ${formatReadableDate(pair.before.date)}`
            : undefined,
      });
    }
    for (const tx of patch.transactions.removed) {
      items.push({
        kind: 'removed',
        label: tx.description || 'Transaction',
        date: tx.date,
        amount: tx.amount,
        txType: tx.type,
      });
    }
  }

  if (items.length === 0 && patch.financeTransactions) {
    for (const ft of patch.financeTransactions.added) {
      items.push({
        kind: 'added',
        label: ft.note || ft.category || 'Finance Entry',
        date: ft.dueDate || ft.date,
        amount: ft.amount,
        txType: ft.type === 'inflow' || ft.type === 'outflow' ? ft.type : undefined,
      });
    }
    for (const pair of patch.financeTransactions.updated) {
      items.push({
        kind: 'updated',
        label: pair.after.note || pair.after.category || 'Finance Entry',
        date: pair.after.dueDate || pair.after.date,
        amount: pair.after.amount,
        txType:
          pair.after.type === 'inflow' || pair.after.type === 'outflow'
            ? pair.after.type
            : undefined,
      });
    }
    for (const ft of patch.financeTransactions.removed) {
      items.push({
        kind: 'removed',
        label: ft.note || ft.category || 'Finance Entry',
        date: ft.dueDate || ft.date,
        amount: ft.amount,
        txType: ft.type === 'inflow' || ft.type === 'outflow' ? ft.type : undefined,
      });
    }
  }

  if (items.length === 0 && patch.deficitBankTransactions) {
    for (const d of patch.deficitBankTransactions.added) {
      items.push({
        kind: 'added',
        label: d.description || 'Deficit Bank',
        date: d.date,
        amount: d.amount,
        txType: d.type,
      });
    }
  }

  if (items.length === 0 && patch.calendarEvents) {
    for (const ev of patch.calendarEvents.added) {
      items.push({
        kind: 'added',
        label: ev.title,
        date: ev.date,
        amount: ev.amount,
        txType: ev.txType,
      });
    }
  }

  return items.slice(0, 12);
}
