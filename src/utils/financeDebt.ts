import {
  BusinessLoanRecord,
  FinanceBankTransaction,
  Transaction,
  UserApp,
  UserCard,
} from '../types/ledger';
import {
  computeBusinessLoanSchedule,
  resolveFundingSource,
} from './businessLoanSync';
import {
  computeCreditCardMetrics,
  computeIsolatedCreditCardMetrics,
} from './cardManagement';
import {
  buildMainCashflowIndex,
  findLinkedMainCashflowTransaction,
  isMainCashflowTransactionPaid,
} from './cardPaidStatus';

export interface FinancePersonalDebtBreakdown {
  totalDebt: number;
  cardsDebt: number;
  friendsDebt: number;
  loanAppsDebt: number;
}

export interface BusinessOnlyDebtBreakdown {
  totalDebt: number;
  cardsDebt: number;
  loanAppsDebt: number;
}

function roundPeso(val: number): number {
  return Math.round(val * 100) / 100;
}

/**
 * Computes personal Total Debt inside Finance from ONLY:
 * 1. Credit Cards (unpaid Finance charges + unpaid non-linked Cashflow card charges/loans)
 * 2. Friends (unpaid borrowed friend loan due outflows)
 * 3. Loan / Debt Apps (unpaid outflows tied to `kind === 'debt'` apps)
 *
 * Strictly excludes all Business transactions (`businessLoanId`) and already-paid
 * main Cashflow outflows, with zero double-counting across categories.
 */
export function computeFinancePersonalDebt(params: {
  cards: UserCard[];
  apps: UserApp[];
  transactions: Transaction[];
  financeTransactions: FinanceBankTransaction[];
  todayKey: string;
  hiddenIds?: Set<string>;
}): FinancePersonalDebtBreakdown {
  const { cards, apps, transactions, financeTransactions, todayKey, hiddenIds } = params;

  const nonBusinessFinTxs = financeTransactions.filter(
    (ft) => !ft.businessLoanId && !ft.sellBusinessId
  );
  const nonBusinessCashflowTxs = transactions.filter(
    (tx) => !tx.businessLoanId && !tx.sellBusinessId
  );

  const creditCards = cards.filter((c) => c.kind === 'credit');
  const creditCardIds = new Set(creditCards.map((c) => c.id));
  const debtAppIds = new Set(apps.filter((a) => a.kind === 'debt').map((a) => a.id));

  const mainCashflowIndex = buildMainCashflowIndex(nonBusinessCashflowTxs);
  const countedCashflowTxIds = new Set<string>();

  // 1. Credit Cards personal debt (excluding businessLoanId)
  let cardsDebt = 0;

  for (const card of creditCards) {
    const finMetrics = computeIsolatedCreditCardMetrics(
      card,
      nonBusinessFinTxs,
      todayKey,
      nonBusinessCashflowTxs,
      hiddenIds
    );
    const cfMetrics = computeCreditCardMetrics(
      card,
      nonBusinessCashflowTxs,
      todayKey,
      hiddenIds
    );
    cardsDebt = roundPeso(cardsDebt + finMetrics.unpaidCharges + cfMetrics.unpaidCharges);

    // Mark every Finance-linked Cashflow tx on this card so Friends/Loan Apps never double-count it
    for (const ft of nonBusinessFinTxs) {
      if (ft.bankAppId !== card.id) continue;
      const linkedTx = findLinkedMainCashflowTransaction(ft, mainCashflowIndex);
      if (linkedTx) {
        countedCashflowTxIds.add(linkedTx.id);
      }
    }
  }

  // Also include unpaid non-linked Cashflow loans/outflows tagged to a Credit Card
  // (computeCreditCardMetrics skips `tx.isLoan` and `tx.linkedFinanceTxId`, so handle `tx.isLoan` here
  // and mark all non-linked credit-card outflows as counted)
  for (const tx of nonBusinessCashflowTxs) {
    if (tx.hidden || hiddenIds?.has(tx.id)) continue;
    if (tx.linkedFinanceTxId) {
      // Already handled by Finance card metrics if belonging to a credit card
      const finOwner = nonBusinessFinTxs.find((ft) => ft.id === tx.linkedFinanceTxId);
      if (finOwner && creditCardIds.has(finOwner.bankAppId)) {
        countedCashflowTxIds.add(tx.id);
      }
      continue;
    }
    if (!tx.cardId || !creditCardIds.has(tx.cardId)) continue;
    if (tx.type !== 'outflow') continue;

    countedCashflowTxIds.add(tx.id);

    if (tx.isLoan && !tx.isCreditDisplayOnly && !tx.isCardCreditCharge) {
      if (!isMainCashflowTransactionPaid(tx, todayKey, hiddenIds)) {
        cardsDebt = roundPeso(cardsDebt + tx.amount);
      }
    }
  }

  // 2. Friends personal debt (unpaid Friend borrowing due outflows, excluding businessLoanId)
  let friendsDebt = 0;

  for (const tx of nonBusinessCashflowTxs) {
    if (countedCashflowTxIds.has(tx.id)) continue;
    if (tx.hidden || hiddenIds?.has(tx.id)) continue;
    if (tx.type !== 'outflow') continue;
    if (tx.isCreditDisplayOnly || tx.isCardCreditCharge) continue;
    if (!tx.isLoan && !tx.loanGroupId) continue;
    if (tx.sourceKind !== 'friend' || !tx.sourceId) continue;

    if (!isMainCashflowTransactionPaid(tx, todayKey, hiddenIds)) {
      friendsDebt = roundPeso(friendsDebt + tx.amount);
      countedCashflowTxIds.add(tx.id);
    }
  }

  // 3. Loan / Debt Apps personal debt (unpaid outflows tied to `kind === 'debt'` apps, excluding businessLoanId)
  let loanAppsDebt = 0;

  for (const tx of nonBusinessCashflowTxs) {
    if (countedCashflowTxIds.has(tx.id)) continue;
    if (tx.hidden || hiddenIds?.has(tx.id)) continue;
    if (tx.type !== 'outflow') continue;
    if (tx.isCreditDisplayOnly || tx.isCardCreditCharge) continue;

    const matchesDebtApp =
      (tx.paymentMethodAppId !== undefined && debtAppIds.has(tx.paymentMethodAppId)) ||
      (tx.sourceKind === 'app' && tx.sourceId !== undefined && debtAppIds.has(tx.sourceId));

    if (!matchesDebtApp) continue;

    if (!isMainCashflowTransactionPaid(tx, todayKey, hiddenIds)) {
      loanAppsDebt = roundPeso(loanAppsDebt + tx.amount);
      countedCashflowTxIds.add(tx.id);
    }
  }

  const totalDebt = roundPeso(cardsDebt + friendsDebt + loanAppsDebt);

  return {
    totalDebt,
    cardsDebt,
    friendsDebt,
    loanAppsDebt,
  };
}

/**
 * Computes Business-only Total Debt (unpaid card/app outflows tied to Loan Business records).
 * Strictly excludes all personal Finance transactions (Cards, Friends, personal Loan Apps)
 * and already-paid main Cashflow outflows.
 */
export function computeBusinessOnlyDebt(params: {
  businessLoans: BusinessLoanRecord[];
  businessLoanEnabled: boolean;
  cards: UserCard[];
  apps: UserApp[];
  transactions: Transaction[];
  financeTransactions: FinanceBankTransaction[];
  todayKey: string;
  hiddenIds?: Set<string>;
}): BusinessOnlyDebtBreakdown {
  const {
    businessLoans,
    businessLoanEnabled,
    cards,
    apps,
    transactions,
    financeTransactions,
    todayKey,
    hiddenIds,
  } = params;

  let cardsDebt = 0;
  let loanAppsDebt = 0;

  const creditCardIds = new Set(cards.filter((c) => c.kind === 'credit').map((c) => c.id));

  // Track Finance IDs already accounted for via synced main Cashflow outflows
  const countedFinIds = new Set<string>();
  const allBusinessCashflowTxs = transactions.filter(
    (tx) => Boolean(tx.businessLoanId) || Boolean(tx.sellBusinessId)
  );
  const allBusinessFinTxs = financeTransactions.filter(
    (ft) => Boolean(ft.businessLoanId) || Boolean(ft.sellBusinessId)
  );
  const mainCashflowIndex = buildMainCashflowIndex(allBusinessCashflowTxs);

  // 1. Live synced Business Cashflow outflows (Loan Business when enabled + all Sell Business batches)
  for (const tx of allBusinessCashflowTxs) {
    if (tx.businessLoanId && !businessLoanEnabled) continue;
    if (tx.hidden || hiddenIds?.has(tx.id)) continue;
    if (tx.type !== 'outflow') continue;
    if (tx.isCreditDisplayOnly || tx.isCardCreditCharge) continue;

    if (tx.linkedFinanceTxId) {
      countedFinIds.add(tx.linkedFinanceTxId);
    }

    if (isMainCashflowTransactionPaid(tx, todayKey, hiddenIds)) continue;

    if (tx.cardId && creditCardIds.has(tx.cardId)) {
      cardsDebt = roundPeso(cardsDebt + tx.amount);
    } else {
      loanAppsDebt = roundPeso(loanAppsDebt + tx.amount);
    }
  }

  // Fallback for any unlinked business Finance card charges (Loan Business when enabled + Sell Business)
  for (const ft of allBusinessFinTxs) {
    if (ft.businessLoanId && !businessLoanEnabled) continue;
    if (ft.hidden || ft.delta >= 0) continue;
    if (countedFinIds.has(ft.id)) continue;
    if (!creditCardIds.has(ft.bankAppId)) continue;

    const linkedTx = findLinkedMainCashflowTransaction(ft, mainCashflowIndex);
    if (linkedTx) continue;

    const dueDate = ft.dueDate ?? ft.date;
    if (dueDate > todayKey) {
      cardsDebt = roundPeso(cardsDebt + Math.abs(ft.delta));
    }
  }

  // 2. When Loan Business sync is paused, include remaining future Loan Business schedules
  if (!businessLoanEnabled) {
    for (const loan of businessLoans) {
      const source = resolveFundingSource(
        loan.fundingSourceKind,
        loan.fundingSourceId,
        cards,
        apps
      );
      const sched = computeBusinessLoanSchedule({
        principalAmount: loan.principalAmount,
        happeningDate: loan.happeningDate,
        cardInterestPct: loan.cardInterestPct,
        profitInterestPct: loan.profitInterestPct,
        terms: loan.terms,
        source,
      });

      for (const item of sched.items) {
        if (item.dueDate > todayKey) {
          if (loan.fundingSourceKind === 'card') {
            cardsDebt = roundPeso(cardsDebt + item.outflowAmount);
          } else {
            loanAppsDebt = roundPeso(loanAppsDebt + item.outflowAmount);
          }
        }
      }
    }
  }

  return {
    totalDebt: roundPeso(cardsDebt + loanAppsDebt),
    cardsDebt,
    loanAppsDebt,
  };
}

