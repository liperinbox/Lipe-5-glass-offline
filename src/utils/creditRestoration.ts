import {
  CardPresetId,
  FinanceBankTransaction,
  Transaction,
  UserCard,
} from '../types/ledger';
import {
  computeCreditCardChargeDueDate,
  resolveFinanceEntryPrincipal,
} from './cardManagement';
import {
  buildMainCashflowIndex,
  findLinkedMainCashflowTransaction,
  isMainCashflowTransactionPaid,
} from './cardPaidStatus';
import { isValidDateKey } from './date';

export interface CardRestorationItem {
  id: string;
  cardId: string;
  cardName: string;
  cardPresetId: CardPresetId;
  dueDate: string; // YYYY-MM-DD
  restoredAmount: number;
  dueAmount: number;
  /** Number of unpaid charges/loans merged for this card on this due date */
  chargeCount: number;
  availableAfter: number;
  creditLimit: number;
  isCardFullyRestored: boolean;
  totalAvailableAfter: number;
  totalCreditLimit: number;
}

export interface CreditRestorationSchedule {
  items: CardRestorationItem[];
  totalRestorable: number;
  initialTotalAvailable: number;
  totalCreditLimit: number;
  fullRestorationDate: string | null;
}

function roundPeso(val: number): number {
  return Math.round(val * 100) / 100;
}

/**
 * Splits credit cards into two restoration pages:
 * - creditCards: regular credit cards ('credit' and 'both' / default)
 * - cashLoanCards: cards configured for Cash Loan only ('cash_loan')
 */
export function splitCreditCardsForRestoration(cards: UserCard[]): {
  creditCards: UserCard[];
  cashLoanCards: UserCard[];
} {
  const creditCards: UserCard[] = [];
  const cashLoanCards: UserCard[] = [];

  for (const card of cards) {
    if (card.kind !== 'credit') continue;
    if (card.creditUsageMode === 'cash_loan') {
      cashLoanCards.push(card);
    } else {
      creditCards.push(card);
    }
  }

  return { creditCards, cashLoanCards };
}

/**
 * Computes the complete chronological list of future credit limit restorations across
 * the given credit cards, assuming the user pays each due date in order.
 * Matches `computeIsolatedCreditCardMetrics` FIFO payment & paid-status rules exactly.
 */
export function buildUpcomingRestorations(params: {
  cards: UserCard[];
  financeTransactions: FinanceBankTransaction[];
  cashflowTransactions?: Transaction[];
  todayKey: string;
  hiddenIds?: Set<string>;
}): CreditRestorationSchedule {
  const { cards, financeTransactions, cashflowTransactions, todayKey, hiddenIds } = params;
  const safeToday = isValidDateKey(todayKey) ? todayKey : '2026-01-01';
  const seenCardIds = new Set<string>();
  const creditCards: UserCard[] = [];
  for (const card of cards) {
    if (card.kind !== 'credit') continue;
    if (seenCardIds.has(card.id)) continue;
    seenCardIds.add(card.id);
    creditCards.push(card);
  }

  const normalizeDateKey = (value?: string): string | null => {
    if (typeof value !== 'string') return null;
    const trimmed = value.trim().slice(0, 10);
    return isValidDateKey(trimmed) ? trimmed : null;
  };

  const mainCashflowIndex = cashflowTransactions
    ? buildMainCashflowIndex(cashflowTransactions)
    : null;

  const rawItems: Omit<CardRestorationItem, 'totalAvailableAfter' | 'totalCreditLimit'>[] = [];
  let initialTotalAvailable = 0;
  let totalCreditLimit = 0;

  for (const card of creditCards) {
    const creditLimit = Math.max(0, Number(card.creditLimit) || 0);
    totalCreditLimit = roundPeso(totalCreditLimit + creditLimit);

    const cardEntries = financeTransactions.filter((ft) => ft.bankAppId === card.id);
    const charges: FinanceBankTransaction[] = [];
    let totalPayments = 0;

    for (const ft of cardEntries) {
      if (ft.hidden) continue;
      if (ft.delta < 0) {
        charges.push(ft);
      } else if (ft.delta > 0) {
        totalPayments = roundPeso(totalPayments + ft.delta);
      }
    }

    const resolveDueDate = (ch: FinanceBankTransaction): string => {
      const linkedTx = mainCashflowIndex
        ? findLinkedMainCashflowTransaction(ch, mainCashflowIndex)
        : undefined;
      const linkedOutflowDate =
        linkedTx && linkedTx.type === 'outflow' ? normalizeDateKey(linkedTx.date) : null;
      return (
        linkedOutflowDate ??
        normalizeDateKey(ch.dueDate) ??
        computeCreditCardChargeDueDate(card, ch.date)
      );
    };

    charges.sort((a, b) => {
      const aDue = resolveDueDate(a);
      const bDue = resolveDueDate(b);
      if (aDue !== bDue) return aDue < bDue ? -1 : 1;
      if (a.date !== b.date) return a.date < b.date ? -1 : 1;
      if (a.createdAt !== b.createdAt) return a.createdAt - b.createdAt;
      return a.id.localeCompare(b.id);
    });

    // FIFO allocate existing payments against earliest-due charges first
    let remainingPaymentPool = totalPayments;
    const unpaidPrincipalByDueDate = new Map<string, number>();
    const unpaidPayableByDueDate = new Map<string, number>();
    const unpaidChargeCountByDueDate = new Map<string, number>();
    let cardTotalUnpaidPrincipal = 0;

    for (const ch of charges) {
      const linkedTx = mainCashflowIndex
        ? findLinkedMainCashflowTransaction(ch, mainCashflowIndex)
        : undefined;
      if (isMainCashflowTransactionPaid(linkedTx, safeToday, hiddenIds)) {
        continue;
      }

      const chargeAmt = Math.abs(ch.delta);
      let remainingCharge = chargeAmt;
      if (remainingPaymentPool > 0) {
        const applied = Math.min(remainingPaymentPool, remainingCharge);
        remainingCharge = roundPeso(remainingCharge - applied);
        remainingPaymentPool = roundPeso(remainingPaymentPool - applied);
      }

      if (remainingCharge <= 0) continue;

      const fullPrincipal = resolveFinanceEntryPrincipal(ch);
      const remainingPrincipal =
        chargeAmt > 0 && remainingCharge < chargeAmt
          ? roundPeso(fullPrincipal * (remainingCharge / chargeAmt))
          : fullPrincipal;

      if (remainingPrincipal <= 0) continue;

      const effectiveDueDate = resolveDueDate(ch);
      unpaidPrincipalByDueDate.set(
        effectiveDueDate,
        roundPeso((unpaidPrincipalByDueDate.get(effectiveDueDate) ?? 0) + remainingPrincipal)
      );
      unpaidPayableByDueDate.set(
        effectiveDueDate,
        roundPeso((unpaidPayableByDueDate.get(effectiveDueDate) ?? 0) + remainingCharge)
      );
      unpaidChargeCountByDueDate.set(
        effectiveDueDate,
        (unpaidChargeCountByDueDate.get(effectiveDueDate) ?? 0) + 1
      );
      cardTotalUnpaidPrincipal = roundPeso(cardTotalUnpaidPrincipal + remainingPrincipal);
    }

    let runningAvailable =
      creditLimit > 0 ? roundPeso(Math.max(0, creditLimit - cardTotalUnpaidPrincipal)) : 0;
    initialTotalAvailable = roundPeso(initialTotalAvailable + runningAvailable);

    if (unpaidPrincipalByDueDate.size === 0) continue;

    const sortedDates = Array.from(unpaidPrincipalByDueDate.keys()).sort((a, b) =>
      a.localeCompare(b)
    );
    let remainingUnpaidPrincipal = cardTotalUnpaidPrincipal;

    for (const dueDate of sortedDates) {
      const principalDue = unpaidPrincipalByDueDate.get(dueDate) ?? 0;
      const dueAmount = unpaidPayableByDueDate.get(dueDate) ?? principalDue;
      const chargeCount = unpaidChargeCountByDueDate.get(dueDate) ?? 1;
      if (principalDue <= 0) continue;

      const nextRemainingUnpaid = Math.max(0, roundPeso(remainingUnpaidPrincipal - principalDue));
      const nextAvailable =
        creditLimit > 0
          ? Math.min(creditLimit, Math.max(0, roundPeso(creditLimit - nextRemainingUnpaid)))
          : 0;
      const restoredAmount =
        creditLimit > 0
          ? roundPeso(Math.max(0, nextAvailable - runningAvailable))
          : roundPeso(principalDue);

      remainingUnpaidPrincipal = nextRemainingUnpaid;
      runningAvailable = nextAvailable;

      if (restoredAmount <= 0) continue;

      rawItems.push({
        id: `${card.id}:${dueDate}`,
        cardId: card.id,
        cardName: card.name,
        cardPresetId: card.presetId,
        dueDate,
        restoredAmount,
        dueAmount,
        chargeCount,
        availableAfter: nextAvailable,
        creditLimit,
        isCardFullyRestored:
          remainingUnpaidPrincipal <= 0 && (creditLimit <= 0 || nextAvailable >= creditLimit),
      });
    }
  }

  rawItems.sort((a, b) => {
    if (a.dueDate !== b.dueDate) return a.dueDate.localeCompare(b.dueDate);
    if (b.restoredAmount !== a.restoredAmount) return b.restoredAmount - a.restoredAmount;
    return a.cardName.localeCompare(b.cardName);
  });

  let cumulativeTotalAvailable = initialTotalAvailable;
  let totalRestorable = 0;

  const items: CardRestorationItem[] = rawItems.map((item) => {
    totalRestorable = roundPeso(totalRestorable + item.restoredAmount);
    cumulativeTotalAvailable =
      totalCreditLimit > 0
        ? Math.min(totalCreditLimit, roundPeso(cumulativeTotalAvailable + item.restoredAmount))
        : roundPeso(cumulativeTotalAvailable + item.restoredAmount);

    return {
      ...item,
      totalAvailableAfter: cumulativeTotalAvailable,
      totalCreditLimit,
    };
  });

  const fullRestorationDate = items.length > 0 ? items[items.length - 1].dueDate : null;

  return {
    items,
    totalRestorable,
    initialTotalAvailable,
    totalCreditLimit,
    fullRestorationDate,
  };
}
