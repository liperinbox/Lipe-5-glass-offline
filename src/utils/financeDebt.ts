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
import { computeIsolatedCreditCardMetrics } from './cardManagement';
import {
  buildMainCashflowIndex,
  findLinkedMainCashflowTransaction,
  isMainCashflowTransactionPaid,
} from './cardPaidStatus';

export interface FinancePersonalDebtBreakdown {
  totalDebt: number;
  personalLoansDebt: number;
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

function isBusinessFinanceTx(ft: FinanceBankTransaction): boolean {
  return (
    Boolean(ft.businessLoanId) ||
    Boolean(ft.sellBusinessId) ||
    ft.id.startsWith('bl_fin_') ||
    ft.id.startsWith('sb_fin_')
  );
}

function isBusinessCashflowTx(tx: Transaction): boolean {
  return (
    Boolean(tx.businessLoanId) ||
    Boolean(tx.sellBusinessId) ||
    tx.id.startsWith('bl_cf_') ||
    tx.id.startsWith('sb_cf_')
  );
}

/**
 * Computes personal Total Debt inside Finance from ONLY:
 * 1. Personal Loans (with interest added):
 *    - Unpaid Finance Credit Card Cash Loans (`isCashLoan === true`, using installment amounts incl. interest)
 *    - Unpaid non-linked Cashflow personal loan due outflows (`isLoan` / `loanGroupId`, incl. interest)
 *      across credit cards, loan/debt apps, or standalone personal loans
 * 2. Money borrowed from Friends:
 *    - Unpaid personal friend borrowing due outflows (`sourceKind === 'friend'`, incl. any interest)
 *
 * Strictly excludes all Business-related debt/loans (`businessLoanId`, `sellBusinessId`,
 * `bl_*`, `sb_*`), regular non-loan card swipes/expenses, and already-paid outflows.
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

  const businessFinTxIds = new Set(
    financeTransactions.filter(isBusinessFinanceTx).map((ft) => ft.id)
  );
  const businessLoanGroupIds = new Set<string>();
  for (const tx of transactions) {
    if (isBusinessCashflowTx(tx) && tx.loanGroupId) {
      businessLoanGroupIds.add(tx.loanGroupId);
    }
  }

  const nonBusinessFinTxs = financeTransactions.filter((ft) => !isBusinessFinanceTx(ft));
  const nonBusinessCashflowTxs = transactions.filter((tx) => {
    if (isBusinessCashflowTx(tx)) return false;
    if (tx.linkedFinanceTxId && businessFinTxIds.has(tx.linkedFinanceTxId)) return false;
    if (tx.loanGroupId && businessLoanGroupIds.has(tx.loanGroupId)) return false;
    return true;
  });

  const creditCards = cards.filter((c) => c.kind === 'credit');
  const creditCardIds = new Set(creditCards.map((c) => c.id));
  const debtAppIds = new Set(apps.filter((a) => a.kind === 'debt').map((a) => a.id));

  const mainCashflowIndex = buildMainCashflowIndex(nonBusinessCashflowTxs);
  const countedCashflowTxIds = new Set<string>();

  let cardsDebt = 0;
  let loanAppsDebt = 0;
  let otherPersonalLoansDebt = 0;
  let friendsDebt = 0;

  // 1. Personal Credit Card Cash Loans from Finance (excluding regular card swipes & Business loans)
  for (const card of creditCards) {
    const finMetrics = computeIsolatedCreditCardMetrics(
      card,
      nonBusinessFinTxs,
      todayKey,
      nonBusinessCashflowTxs,
      hiddenIds
    );

    for (const ft of nonBusinessFinTxs) {
      if (ft.bankAppId !== card.id) continue;

      const linkedTx = findLinkedMainCashflowTransaction(ft, mainCashflowIndex);
      if (linkedTx) {
        countedCashflowTxIds.add(linkedTx.id);
      }
      if (ft.linkedCashflowTxId) {
        countedCashflowTxIds.add(ft.linkedCashflowTxId);
      }

      if (ft.hidden || ft.delta >= 0) continue;
      if (ft.isCashLoan !== true) continue;

      const isPaid =
        finMetrics.entryStatusMap.get(ft.id) === 'paid' ||
        (linkedTx ? isMainCashflowTransactionPaid(linkedTx, todayKey, hiddenIds) : false);

      if (isPaid) continue;

      // Linked Cashflow outflow or Finance installment delta already includes principal + interest
      const installmentAmount = roundPeso(
        linkedTx ? Math.abs(linkedTx.amount) : Math.abs(ft.delta)
      );
      if (installmentAmount > 0) {
        cardsDebt = roundPeso(cardsDebt + installmentAmount);
      }
    }
  }

  // Identify personal loan groups whose borrowing inflow has not occurred yet as of todayKey
  const futurePersonalLoanGroupIds = new Set<string>();
  for (const tx of nonBusinessCashflowTxs) {
    if (
      tx.loanGroupId &&
      tx.type === 'inflow' &&
      !tx.hidden &&
      !hiddenIds?.has(tx.id) &&
      tx.date > todayKey
    ) {
      futurePersonalLoanGroupIds.add(tx.loanGroupId);
    }
  }

  // 2. Non-linked Cashflow Personal Loans (with interest) & Money Borrowed from Friends
  for (const tx of nonBusinessCashflowTxs) {
    if (countedCashflowTxIds.has(tx.id)) continue;
    if (tx.hidden || hiddenIds?.has(tx.id)) continue;
    if (tx.type !== 'outflow') continue;
    if (tx.isCreditDisplayOnly || tx.isCardCreditCharge) continue;
    if (tx.linkedFinanceTxId) continue;
    if (tx.loanGroupId && futurePersonalLoanGroupIds.has(tx.loanGroupId)) continue;

    // Only personal loan / friend-borrowing repayment outflows count toward Total Debt
    if (!tx.isLoan && !tx.loanGroupId) continue;

    if (isMainCashflowTransactionPaid(tx, todayKey, hiddenIds)) continue;

    const amount = roundPeso(Math.abs(tx.amount));
    if (amount <= 0) continue;

    countedCashflowTxIds.add(tx.id);

    if (tx.sourceKind === 'friend' && Boolean(tx.sourceId)) {
      friendsDebt = roundPeso(friendsDebt + amount);
    } else if (tx.cardId && creditCardIds.has(tx.cardId)) {
      cardsDebt = roundPeso(cardsDebt + amount);
    } else if (
      (tx.paymentMethodAppId !== undefined && debtAppIds.has(tx.paymentMethodAppId)) ||
      (tx.sourceKind === 'app' && tx.sourceId !== undefined && debtAppIds.has(tx.sourceId))
    ) {
      loanAppsDebt = roundPeso(loanAppsDebt + amount);
    } else {
      otherPersonalLoansDebt = roundPeso(otherPersonalLoansDebt + amount);
    }
  }

  const personalLoansDebt = roundPeso(cardsDebt + loanAppsDebt + otherPersonalLoansDebt);
  const totalDebt = roundPeso(personalLoansDebt + friendsDebt);

  return {
    totalDebt,
    personalLoansDebt,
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

