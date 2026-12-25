import {
  BusinessLoanRecord,
  FinanceBankTransaction,
  SellBusinessRecord,
  Transaction,
  UserApp,
  UserCard,
  UserFriend,
} from '../types/ledger';
import {
  computeBusinessLoanSchedule,
  resolveFundingSource,
} from './businessLoanSync';
import {
  computeCreditCardChargeDueDate,
  computeIsolatedCreditCardMetrics,
} from './cardManagement';
import { computeSellBatchMetrics } from './sellBusinessSync';
import {
  buildMainCashflowIndex,
  findLinkedMainCashflowTransaction,
  isMainCashflowTransactionPaid,
} from './cardPaidStatus';
import { isValidDateKey } from './date';
import { diffDaysBetween } from './paymentPriority';

export type FinanceLoanEditRef =
  | { kind: 'finance_card_entry'; cardId: string; entryId: string }
  | { kind: 'cashflow_tx'; transactionId: string }
  | { kind: 'business_loan'; businessLoanId: string };

export interface FinanceLoanInstallment {
  id: string;
  termIndex: number; // 1-based
  dueDate: string; // YYYY-MM-DD
  amount: number;
  interestPct?: number;
  isPaid: boolean;
  isDueToday: boolean;
  isOverdue: boolean;
}

export interface FinanceLoanItem {
  id: string;
  domain: 'card' | 'friend';
  /** Origination / happening date (YYYY-MM-DD) */
  date: string;
  /** Loan label / description */
  title: string;
  /** Card name or Friend name */
  sourceName: string;
  /** Card ID or Friend ID */
  sourceId: string;
  /** Optional borrower friend name when this card loan is a Business Loan */
  borrowerName?: string;
  /** Optional business name when this credit loan belongs to a Sell Business batch */
  businessName?: string;
  cardPresetId?: UserCard['presetId'];
  cardColor?: string;
  /** Optional loan/debt app when a business credit loan is funded by a Loan App */
  fundingApp?: UserApp;
  friendLogoId?: string;
  /** True when this loan originates from Business Loans or Business credit purchases */
  isBusinessLoan?: boolean;
  /** Principal amount originally borrowed */
  principalAmount: number;
  /** Total amount payable across all due installments (principal + interest) */
  totalPayable: number;
  /** Total paid across installments so far */
  paidAmount: number;
  /** Remaining unpaid balance */
  remainingAmount: number;
  /** Number of months / installment terms (>= 1) */
  months: number;
  /** Optional monthly interest % */
  interestPct?: number;
  /** Optional savings account where loan proceeds were stored */
  depositBankName?: string;
  loanKindLabel: 'Cash Loan' | 'Credit Loan' | 'Friend Loan' | 'Business Loan';
  installments: FinanceLoanInstallment[];
  paidInstallmentCount: number;
  /** True when all installments are settled */
  isFullyPaid: boolean;
  /** Repayment progress from 0 to 1 */
  progressRatio: number;
  /** Next unpaid due date, or null when fully paid */
  nextDueDate: string | null;
  /** Reference used by the Edit action in the loan detail window */
  editRef?: FinanceLoanEditRef;
  createdAt: number;
}

function roundPeso(value: number): number {
  return Math.round(value * 100) / 100;
}

function stripTrailingParen(text: string): string {
  return text.replace(/\s*\([^)]*\)\s*$/, '').trim();
}

function isInflowSettled(
  tx: Transaction | undefined,
  todayKey: string,
  hiddenIds?: Set<string>
): boolean {
  if (!tx) return false;
  if (tx.hidden === true || hiddenIds?.has(tx.id)) return false;
  if (tx.status === 'missed') return false;
  if (tx.status === 'confirmed') return true;
  if (!isValidDateKey(tx.date) || !isValidDateKey(todayKey)) return false;
  return tx.date <= todayKey;
}

function getLoanSortTier(loan: FinanceLoanItem): number {
  if (loan.isFullyPaid) return 2;
  return loan.isBusinessLoan ? 1 : 0;
}

function sortLoansForDisplay(loans: FinanceLoanItem[]): FinanceLoanItem[] {
  return [...loans].sort((a, b) => {
    // 0: Active personal loans, 1: Active business loans, 2: Fully paid loans (lowest rows)
    const tierA = getLoanSortTier(a);
    const tierB = getLoanSortTier(b);
    if (tierA !== tierB) {
      return tierA - tierB;
    }
    // Latest loan first within each group
    if (a.date !== b.date) return b.date.localeCompare(a.date);
    if (a.createdAt !== b.createdAt) return b.createdAt - a.createdAt;
    return a.id.localeCompare(b.id);
  });
}

function computeProgressFields(
  installments: FinanceLoanInstallment[],
  fallbackTotal: number
): {
  totalPayable: number;
  paidAmount: number;
  remainingAmount: number;
  paidInstallmentCount: number;
  isFullyPaid: boolean;
  progressRatio: number;
  nextDueDate: string | null;
} {
  if (installments.length === 0) {
    const safeTotal = roundPeso(Math.max(0, fallbackTotal));
    return {
      totalPayable: safeTotal,
      paidAmount: 0,
      remainingAmount: safeTotal,
      paidInstallmentCount: 0,
      isFullyPaid: false,
      progressRatio: 0,
      nextDueDate: null,
    };
  }

  let totalPayable = 0;
  let paidAmount = 0;
  let paidInstallmentCount = 0;
  let nextDueDate: string | null = null;

  for (const inst of installments) {
    const amt = roundPeso(Math.max(0, inst.amount));
    totalPayable = roundPeso(totalPayable + amt);
    if (inst.isPaid) {
      paidAmount = roundPeso(paidAmount + amt);
      paidInstallmentCount += 1;
    } else if (nextDueDate === null) {
      nextDueDate = inst.dueDate;
    }
  }

  const remainingAmount = roundPeso(Math.max(0, totalPayable - paidAmount));
  const isFullyPaid =
    installments.length > 0 &&
    (paidInstallmentCount === installments.length || remainingAmount <= 0.005);
  const progressRatio =
    totalPayable > 0
      ? Math.min(1, Math.max(0, paidAmount / totalPayable))
      : isFullyPaid
        ? 1
        : 0;

  return {
    totalPayable,
    paidAmount,
    remainingAmount: isFullyPaid ? 0 : remainingAmount,
    paidInstallmentCount,
    isFullyPaid,
    progressRatio: isFullyPaid ? 1 : progressRatio,
    nextDueDate: isFullyPaid ? null : nextDueDate,
  };
}

/**
 * Extracts all Credit Card loans (active first, fully paid at the bottom), combining:
 * 1. Finance-originated Credit Card Cash Loans (`financeTransactions` with `isCashLoan === true`)
 * 2. Non-linked main Cashflow card loans (`transactions` with `isLoan` / `loanGroupId` tied to a credit card)
 * 3. Business Loans funded by a Credit Card (`businessLoans` with `fundingSourceKind === 'card'`)
 */
export function buildCardLoans(params: {
  creditCards: UserCard[];
  financeTransactions: FinanceBankTransaction[];
  transactions: Transaction[];
  savingsApps: UserApp[];
  allApps?: UserApp[];
  friends?: UserFriend[];
  businessLoans?: BusinessLoanRecord[];
  todayKey: string;
  hiddenIds?: Set<string>;
}): FinanceLoanItem[] {
  const {
    creditCards,
    financeTransactions,
    transactions,
    savingsApps,
    allApps = savingsApps,
    friends = [],
    businessLoans = [],
    todayKey,
    hiddenIds,
  } = params;

  const creditCardMap = new Map(
    creditCards.filter((c) => c.kind === 'credit').map((c) => [c.id, c])
  );
  if (creditCardMap.size === 0) return [];

  const savingsAppMap = new Map(savingsApps.map((a) => [a.id, a]));
  const friendMap = new Map(friends.map((f) => [f.id, f]));
  const txById = new Map(transactions.map((t) => [t.id, t]));
  const finById = new Map(financeTransactions.map((ft) => [ft.id, ft]));

  const nonBusinessFinTxs = financeTransactions.filter(
    (ft) => !ft.businessLoanId && !ft.sellBusinessId
  );
  const nonBusinessCashflowTxs = transactions.filter(
    (tx) => !tx.businessLoanId && !tx.sellBusinessId
  );
  const mainCashflowIndex = buildMainCashflowIndex(nonBusinessCashflowTxs);

  const loans: FinanceLoanItem[] = [];
  const linkedCashflowIdsFromFin = new Set<string>();
  const cardEntryStatusByCardId = new Map<string, Map<string, string>>();

  // -------------------------------------------------------------------------
  // 1. Finance-originated Credit Card Cash Loans
  // -------------------------------------------------------------------------
  for (const card of creditCardMap.values()) {
    const fullMetrics = computeIsolatedCreditCardMetrics(
      card,
      financeTransactions,
      todayKey,
      transactions,
      hiddenIds
    );
    cardEntryStatusByCardId.set(card.id, fullMetrics.entryStatusMap);

    const cardCashLoanEntries = nonBusinessFinTxs.filter(
      (ft) =>
        ft.bankAppId === card.id &&
        ft.delta < 0 &&
        !ft.hidden &&
        ft.isCashLoan === true
    );

    if (cardCashLoanEntries.length === 0) continue;

    const grouped = new Map<string, FinanceBankTransaction[]>();
    const standalone: FinanceBankTransaction[] = [];

    for (const entry of cardCashLoanEntries) {
      if (entry.linkedCashflowTxId) linkedCashflowIdsFromFin.add(entry.linkedCashflowTxId);
      if (entry.cashLoanInflowTxId) linkedCashflowIdsFromFin.add(entry.cashLoanInflowTxId);
      const linkedTx = findLinkedMainCashflowTransaction(entry, mainCashflowIndex);
      if (linkedTx) linkedCashflowIdsFromFin.add(linkedTx.id);

      if (entry.installmentGroupId) {
        const list = grouped.get(entry.installmentGroupId) ?? [];
        list.push(entry);
        grouped.set(entry.installmentGroupId, list);
      } else {
        standalone.push(entry);
      }
    }

    const pushFinGroup = (groupId: string, entries: FinanceBankTransaction[]) => {
      const sorted = [...entries].sort((a, b) => {
        const idxA = a.installmentIndex ?? 1;
        const idxB = b.installmentIndex ?? 1;
        if (idxA !== idxB) return idxA - idxB;
        const dueA = a.dueDate ?? computeCreditCardChargeDueDate(card, a.date);
        const dueB = b.dueDate ?? computeCreditCardChargeDueDate(card, b.date);
        if (dueA !== dueB) return dueA.localeCompare(dueB);
        return a.createdAt - b.createdAt;
      });

      const first = sorted[0];
      const installments: FinanceLoanInstallment[] = sorted.map((item, idx) => {
        const linkedTx = findLinkedMainCashflowTransaction(item, mainCashflowIndex);
        const resolvedDueDate =
          linkedTx?.date ?? item.dueDate ?? computeCreditCardChargeDueDate(card, item.date);
        const isPaid = fullMetrics.entryStatusMap.get(item.id) === 'paid';
        const isDueToday = !isPaid && resolvedDueDate === todayKey;
        const isOverdue = !isPaid && resolvedDueDate < todayKey;

        return {
          id: item.id,
          termIndex: item.installmentIndex ?? idx + 1,
          dueDate: resolvedDueDate,
          amount: roundPeso(Math.abs(item.delta)),
          ...(item.interestPct && item.interestPct > 0
            ? { interestPct: item.interestPct }
            : {}),
          isPaid,
          isDueToday,
          isOverdue,
        };
      });

      installments.sort((a, b) =>
        a.dueDate !== b.dueDate
          ? a.dueDate.localeCompare(b.dueDate)
          : a.termIndex - b.termIndex
      );

      const sumDue = roundPeso(installments.reduce((s, i) => s + i.amount, 0));
      const principalAmount = roundPeso(
        first.principalAmount !== undefined && first.principalAmount > 0
          ? first.principalAmount
          : sumDue
      );
      const months = Math.max(installments.length, first.installmentTerms ?? 1);
      const depositBank = first.cashLoanDepositBankId
        ? savingsAppMap.get(first.cashLoanDepositBankId)
        : undefined;
      const baseTitle =
        (first.note ? stripTrailingParen(first.note) : '') ||
        first.category ||
        `${card.name} Cash Loan`;

      const progress = computeProgressFields(installments, principalAmount);

      loans.push({
        id: `fin_card_loan_${card.id}_${groupId}`,
        domain: 'card',
        date: first.date,
        title: baseTitle,
        sourceName: card.name,
        sourceId: card.id,
        cardPresetId: card.presetId,
        cardColor: card.variantColor,
        principalAmount,
        months,
        ...(first.interestPct && first.interestPct > 0
          ? { interestPct: first.interestPct }
          : {}),
        ...(depositBank ? { depositBankName: depositBank.name } : {}),
        loanKindLabel: 'Cash Loan',
        installments,
        editRef: {
          kind: 'finance_card_entry',
          cardId: card.id,
          entryId: first.id,
        },
        createdAt: first.createdAt,
        ...progress,
      });
    };

    for (const [groupId, items] of grouped.entries()) {
      pushFinGroup(groupId, items);
    }
    for (const item of standalone) {
      pushFinGroup(item.id, [item]);
    }
  }

  // -------------------------------------------------------------------------
  // 2. Non-linked Main Cashflow Credit Card Loans (e.g., Loan Modal / Automations)
  // -------------------------------------------------------------------------
  const nonLinkedTxs = nonBusinessCashflowTxs.filter((tx) => {
    if (tx.linkedFinanceTxId) return false;
    if (linkedCashflowIdsFromFin.has(tx.id)) return false;
    if (tx.hidden || hiddenIds?.has(tx.id)) return false;
    return true;
  });

  const cardLoanGroupToCardId = new Map<string, string>();
  for (const tx of nonLinkedTxs) {
    if (!tx.isLoan && !tx.loanGroupId) continue;
    if (tx.cardId && creditCardMap.has(tx.cardId) && tx.loanGroupId) {
      cardLoanGroupToCardId.set(tx.loanGroupId, tx.cardId);
    }
  }

  const cfGrouped = new Map<string, Transaction[]>();
  const cfStandalone: Transaction[] = [];

  for (const tx of nonLinkedTxs) {
    if (!tx.isLoan && !tx.loanGroupId) continue;
    if (tx.loanGroupId && cardLoanGroupToCardId.has(tx.loanGroupId)) {
      const list = cfGrouped.get(tx.loanGroupId) ?? [];
      list.push(tx);
      cfGrouped.set(tx.loanGroupId, list);
    } else if (!tx.loanGroupId && tx.cardId && creditCardMap.has(tx.cardId) && tx.type === 'outflow') {
      cfStandalone.push(tx);
    }
  }

  for (const [groupId, txs] of cfGrouped.entries()) {
    const cardId = cardLoanGroupToCardId.get(groupId);
    const card = cardId ? creditCardMap.get(cardId) : undefined;
    if (!card) continue;

    const happeningTx = txs.find((t) => t.type === 'inflow');
    const dueTxs = txs
      .filter((t) => t.type === 'outflow' && !t.isCreditDisplayOnly)
      .sort((a, b) =>
        a.date !== b.date ? a.date.localeCompare(b.date) : a.createdAt - b.createdAt
      );

    if (dueTxs.length === 0 && !happeningTx) continue;

    const installments: FinanceLoanInstallment[] = dueTxs.map((due, idx) => {
      const isPaid = isMainCashflowTransactionPaid(due, todayKey, hiddenIds);
      return {
        id: due.id,
        termIndex: idx + 1,
        dueDate: due.date,
        amount: roundPeso(Math.abs(due.amount)),
        ...(due.loanInterestPct && due.loanInterestPct > 0
          ? { interestPct: due.loanInterestPct }
          : {}),
        isPaid,
        isDueToday: !isPaid && due.date === todayKey,
        isOverdue: !isPaid && due.date < todayKey,
      };
    });

    const sumDue = roundPeso(installments.reduce((s, i) => s + i.amount, 0));
    const principalAmount = roundPeso(
      happeningTx?.loanPrincipalAmount ??
        happeningTx?.amount ??
        dueTxs[0]?.loanPrincipalAmount ??
        sumDue
    );
    const months = Math.max(
      installments.length,
      happeningTx?.loanTerms ?? dueTxs[0]?.loanTerms ?? 1
    );
    const firstInterest = dueTxs.find((d) => (d.loanInterestPct ?? 0) > 0)?.loanInterestPct;
    const depositBankId = happeningTx?.loanDepositBankId ?? happeningTx?.paymentMethodAppId;
    const depositBank = depositBankId ? savingsAppMap.get(depositBankId) : undefined;
    const baseTitle =
      (happeningTx?.description ? stripTrailingParen(happeningTx.description) : '') ||
      (dueTxs[0]?.description ? stripTrailingParen(dueTxs[0].description) : '') ||
      `${card.name} Loan`;
    const isCreditMode = Boolean(happeningTx?.isCreditDisplayOnly);
    const progress = computeProgressFields(installments, principalAmount);
    const editAnchorTx = happeningTx ?? dueTxs[0];

    loans.push({
      id: `cf_card_loan_${card.id}_${groupId}`,
      domain: 'card',
      date: happeningTx?.date ?? dueTxs[0].date,
      title: baseTitle,
      sourceName: card.name,
      sourceId: card.id,
      cardPresetId: card.presetId,
      cardColor: card.variantColor,
      principalAmount,
      months,
      ...(firstInterest && firstInterest > 0 ? { interestPct: firstInterest } : {}),
      ...(depositBank ? { depositBankName: depositBank.name } : {}),
      loanKindLabel: isCreditMode ? 'Credit Loan' : 'Cash Loan',
      installments,
      ...(editAnchorTx
        ? { editRef: { kind: 'cashflow_tx' as const, transactionId: editAnchorTx.id } }
        : {}),
      createdAt: happeningTx?.createdAt ?? dueTxs[0].createdAt,
      ...progress,
    });
  }

  for (const tx of cfStandalone) {
    if (!tx.cardId) continue;
    const card = creditCardMap.get(tx.cardId);
    if (!card) continue;

    const isPaid = isMainCashflowTransactionPaid(tx, todayKey, hiddenIds);
    const amount = roundPeso(Math.abs(tx.amount));
    const installment: FinanceLoanInstallment = {
      id: tx.id,
      termIndex: 1,
      dueDate: tx.date,
      amount,
      ...(tx.loanInterestPct && tx.loanInterestPct > 0
        ? { interestPct: tx.loanInterestPct }
        : {}),
      isPaid,
      isDueToday: !isPaid && tx.date === todayKey,
      isOverdue: !isPaid && tx.date < todayKey,
    };
    const principalAmount = roundPeso(tx.loanPrincipalAmount ?? amount);
    const progress = computeProgressFields([installment], principalAmount);

    loans.push({
      id: `cf_card_loan_single_${tx.id}`,
      domain: 'card',
      date: tx.date,
      title: stripTrailingParen(tx.description) || `${card.name} Loan`,
      sourceName: card.name,
      sourceId: card.id,
      cardPresetId: card.presetId,
      cardColor: card.variantColor,
      principalAmount,
      months: Math.max(1, tx.loanTerms ?? 1),
      ...(tx.loanInterestPct && tx.loanInterestPct > 0
        ? { interestPct: tx.loanInterestPct }
        : {}),
      loanKindLabel: 'Cash Loan',
      installments: [installment],
      editRef: { kind: 'cashflow_tx', transactionId: tx.id },
      createdAt: tx.createdAt,
      ...progress,
    });
  }

  // -------------------------------------------------------------------------
  // 3. Business Loans funded by a Credit Card
  // -------------------------------------------------------------------------
  for (const bizLoan of businessLoans) {
    if (bizLoan.fundingSourceKind !== 'card') continue;
    const card = creditCardMap.get(bizLoan.fundingSourceId);
    if (!card) continue;

    const source = resolveFundingSource('card', card.id, creditCards, allApps);
    const schedule = computeBusinessLoanSchedule({
      principalAmount: bizLoan.principalAmount,
      happeningDate: bizLoan.happeningDate,
      cardInterestPct: bizLoan.cardInterestPct,
      profitInterestPct: bizLoan.profitInterestPct,
      terms: bizLoan.terms,
      source,
    });

    const entryStatusMap = cardEntryStatusByCardId.get(card.id);
    const syncedOutflows = schedule.items
      .map((item) => txById.get(`bl_cf_out_${bizLoan.id}_${item.termIndex}`))
      .filter((t): t is Transaction => Boolean(t));

    // If all synced outflows exist and every single one is hidden, skip it
    if (
      syncedOutflows.length > 0 &&
      syncedOutflows.every((t) => Boolean(t.hidden || hiddenIds?.has(t.id)))
    ) {
      continue;
    }

    const installments: FinanceLoanInstallment[] = schedule.items.map((item) => {
      const outflowTxId = `bl_cf_out_${bizLoan.id}_${item.termIndex}`;
      const finId = `bl_fin_${bizLoan.id}_${item.termIndex}`;
      const outflowTx = txById.get(outflowTxId);
      const finEntry = finById.get(finId);

      const isPaid = outflowTx
        ? isMainCashflowTransactionPaid(outflowTx, todayKey, hiddenIds)
        : finEntry
          ? entryStatusMap?.get(finId) === 'paid'
          : item.dueDate <= todayKey;

      return {
        id: outflowTx?.id ?? finId,
        termIndex: item.termIndex,
        dueDate: outflowTx?.date ?? item.dueDate,
        amount: roundPeso(outflowTx?.amount ?? item.outflowAmount),
        ...(bizLoan.cardInterestPct > 0 ? { interestPct: bizLoan.cardInterestPct } : {}),
        isPaid,
        isDueToday: !isPaid && (outflowTx?.date ?? item.dueDate) === todayKey,
        isOverdue: !isPaid && (outflowTx?.date ?? item.dueDate) < todayKey,
      };
    });

    const friend = friendMap.get(bizLoan.borrowerFriendId);
    const borrowerName = friend?.name;
    const baseTitle =
      bizLoan.name.trim() ||
      (borrowerName ? `${borrowerName} · Business Loan` : 'Business Loan');
    const progress = computeProgressFields(installments, bizLoan.principalAmount);

    loans.push({
      id: `biz_card_loan_${bizLoan.id}`,
      domain: 'card',
      date: bizLoan.happeningDate,
      title: baseTitle,
      sourceName: card.name,
      sourceId: card.id,
      ...(borrowerName ? { borrowerName } : {}),
      cardPresetId: card.presetId,
      cardColor: card.variantColor,
      isBusinessLoan: true,
      principalAmount: roundPeso(bizLoan.principalAmount),
      months: schedule.terms,
      ...(bizLoan.cardInterestPct > 0 ? { interestPct: bizLoan.cardInterestPct } : {}),
      loanKindLabel: 'Business Loan',
      installments,
      editRef: { kind: 'business_loan', businessLoanId: bizLoan.id },
      createdAt: bizLoan.createdAt,
      ...progress,
    });
  }

  return sortLoansForDisplay(loans);
}

/**
 * Extracts all Friend loans (active first, fully paid at the bottom), combining:
 * 1. Personal Friend borrowing loans from Cashflow (`transactions` with `sourceKind === 'friend'`)
 * 2. Business Loans lent to friends (`businessLoans`)
 */
export function buildFriendLoans(params: {
  friends: UserFriend[];
  transactions: Transaction[];
  savingsApps: UserApp[];
  allApps?: UserApp[];
  creditCards?: UserCard[];
  businessLoans?: BusinessLoanRecord[];
  todayKey: string;
  hiddenIds?: Set<string>;
}): FinanceLoanItem[] {
  const {
    friends,
    transactions,
    savingsApps,
    allApps = savingsApps,
    creditCards = [],
    businessLoans = [],
    todayKey,
    hiddenIds,
  } = params;

  const friendMap = new Map(friends.map((f) => [f.id, f]));
  const savingsAppMap = new Map(savingsApps.map((a) => [a.id, a]));
  const creditCardMap = new Map(
    creditCards.filter((c) => c.kind === 'credit').map((c) => [c.id, c])
  );
  const txById = new Map(transactions.map((t) => [t.id, t]));

  const friendLoanTxs = transactions.filter((tx) => {
    if (tx.businessLoanId || tx.sellBusinessId) return false;
    if (tx.hidden || hiddenIds?.has(tx.id)) return false;
    if (!tx.isLoan && !tx.loanGroupId) return false;
    return tx.sourceKind === 'friend' && Boolean(tx.sourceId);
  });

  const grouped = new Map<string, Transaction[]>();
  const standalone: Transaction[] = [];

  for (const tx of friendLoanTxs) {
    if (tx.loanGroupId) {
      const list = grouped.get(tx.loanGroupId) ?? [];
      list.push(tx);
      grouped.set(tx.loanGroupId, list);
    } else {
      standalone.push(tx);
    }
  }

  const loans: FinanceLoanItem[] = [];

  const pushFriendGroup = (groupKey: string, txs: Transaction[]) => {
    const happeningTx = txs.find((t) => t.type === 'inflow');
    const dueTxs = txs
      .filter((t) => t.type === 'outflow' && !t.isCreditDisplayOnly)
      .sort((a, b) =>
        a.date !== b.date ? a.date.localeCompare(b.date) : a.createdAt - b.createdAt
      );

    const anchor = happeningTx ?? dueTxs[0];
    if (!anchor) return;

    const friendId = anchor.sourceId ?? '';
    const friend = friendMap.get(friendId);
    const friendName = friend?.name ?? 'Friend';

    const linkedCardId =
      anchor.cardId ?? dueTxs.find((d) => Boolean(d.cardId))?.cardId;
    const linkedCard = linkedCardId ? creditCardMap.get(linkedCardId) : undefined;

    const installments: FinanceLoanInstallment[] = dueTxs.map((due, idx) => {
      const isPaid = isMainCashflowTransactionPaid(due, todayKey, hiddenIds);
      return {
        id: due.id,
        termIndex: idx + 1,
        dueDate: due.date,
        amount: roundPeso(Math.abs(due.amount)),
        ...(due.loanInterestPct && due.loanInterestPct > 0
          ? { interestPct: due.loanInterestPct }
          : {}),
        isPaid,
        isDueToday: !isPaid && due.date === todayKey,
        isOverdue: !isPaid && due.date < todayKey,
      };
    });

    const sumDue = roundPeso(installments.reduce((s, i) => s + i.amount, 0));
    const principalAmount = roundPeso(
      happeningTx?.loanPrincipalAmount ??
        happeningTx?.amount ??
        dueTxs[0]?.loanPrincipalAmount ??
        sumDue
    );
    const months = Math.max(
      installments.length,
      happeningTx?.loanTerms ?? dueTxs[0]?.loanTerms ?? 1
    );
    const firstInterest = dueTxs.find((d) => (d.loanInterestPct ?? 0) > 0)?.loanInterestPct;
    const depositBankId = happeningTx?.loanDepositBankId ?? happeningTx?.paymentMethodAppId;
    const depositBank = depositBankId ? savingsAppMap.get(depositBankId) : undefined;
    const baseTitle =
      (happeningTx?.description ? stripTrailingParen(happeningTx.description) : '') ||
      (dueTxs[0]?.description ? stripTrailingParen(dueTxs[0].description) : '') ||
      `Borrow from ${friendName}`;
    const progress = computeProgressFields(installments, principalAmount);

    loans.push({
      id: `friend_loan_${groupKey}`,
      domain: 'friend',
      date: happeningTx?.date ?? dueTxs[0].date,
      title: baseTitle,
      sourceName: friendName,
      sourceId: friendId,
      friendLogoId: friend?.logoId,
      ...(linkedCard
        ? { cardPresetId: linkedCard.presetId, cardColor: linkedCard.variantColor }
        : {}),
      principalAmount,
      months,
      ...(firstInterest && firstInterest > 0 ? { interestPct: firstInterest } : {}),
      ...(depositBank ? { depositBankName: depositBank.name } : {}),
      loanKindLabel: 'Friend Loan',
      installments,
      editRef: { kind: 'cashflow_tx', transactionId: anchor.id },
      createdAt: anchor.createdAt,
      ...progress,
    });
  };

  for (const [groupId, items] of grouped.entries()) {
    pushFriendGroup(groupId, items);
  }
  for (const tx of standalone) {
    pushFriendGroup(tx.id, [tx]);
  }

  // -------------------------------------------------------------------------
  // 2. Business Loans (Borrower is a Friend)
  // -------------------------------------------------------------------------
  for (const bizLoan of businessLoans) {
    const friend = friendMap.get(bizLoan.borrowerFriendId);
    const friendName = friend?.name ?? 'Friend';
    const source = resolveFundingSource(
      bizLoan.fundingSourceKind,
      bizLoan.fundingSourceId,
      creditCards,
      allApps
    );
    const fundingCard =
      source?.kind === 'card'
        ? source.card
        : bizLoan.fundingSourceKind === 'card'
          ? creditCardMap.get(bizLoan.fundingSourceId)
          : undefined;

    const schedule = computeBusinessLoanSchedule({
      principalAmount: bizLoan.principalAmount,
      happeningDate: bizLoan.happeningDate,
      cardInterestPct: bizLoan.cardInterestPct,
      profitInterestPct: bizLoan.profitInterestPct,
      terms: bizLoan.terms,
      source,
    });

    const syncedInflows = schedule.items
      .map((item) => txById.get(`bl_cf_in_${bizLoan.id}_${item.termIndex}`))
      .filter((t): t is Transaction => Boolean(t));

    if (
      syncedInflows.length > 0 &&
      syncedInflows.every((t) => Boolean(t.hidden || hiddenIds?.has(t.id)))
    ) {
      continue;
    }

    const combinedInterestPct = roundPeso(
      Math.max(0, bizLoan.cardInterestPct) + Math.max(0, bizLoan.profitInterestPct)
    );

    const installments: FinanceLoanInstallment[] = schedule.items.map((item) => {
      const inflowTxId = `bl_cf_in_${bizLoan.id}_${item.termIndex}`;
      const inflowTx = txById.get(inflowTxId);
      const effectiveDate = inflowTx?.date ?? item.borrowerPayDate;

      const isPaid = inflowTx
        ? isInflowSettled(inflowTx, todayKey, hiddenIds)
        : effectiveDate <= todayKey;

      return {
        id: inflowTx?.id ?? inflowTxId,
        termIndex: item.termIndex,
        dueDate: effectiveDate,
        amount: roundPeso(inflowTx?.amount ?? item.inflowAmount),
        ...(combinedInterestPct > 0 ? { interestPct: combinedInterestPct } : {}),
        isPaid,
        isDueToday: !isPaid && effectiveDate === todayKey,
        isOverdue: !isPaid && effectiveDate < todayKey,
      };
    });

    const baseTitle = bizLoan.name.trim() || `${friendName} · Business Loan`;
    const progress = computeProgressFields(installments, bizLoan.principalAmount);

    loans.push({
      id: `biz_friend_loan_${bizLoan.id}`,
      domain: 'friend',
      date: bizLoan.happeningDate,
      title: baseTitle,
      sourceName: friendName,
      sourceId: bizLoan.borrowerFriendId,
      friendLogoId: friend?.logoId,
      ...(fundingCard
        ? { cardPresetId: fundingCard.presetId, cardColor: fundingCard.variantColor }
        : {}),
      isBusinessLoan: true,
      principalAmount: roundPeso(bizLoan.principalAmount),
      months: schedule.terms,
      ...(combinedInterestPct > 0 ? { interestPct: combinedInterestPct } : {}),
      loanKindLabel: 'Business Loan',
      installments,
      editRef: { kind: 'business_loan', businessLoanId: bizLoan.id },
      createdAt: bizLoan.createdAt,
      ...progress,
    });
  }

  return sortLoansForDisplay(loans);
}

export interface UpcomingRepaymentItem {
  id: string;
  loanId: string;
  loan: FinanceLoanItem;
  installment: FinanceLoanInstallment;
  dueDate: string;
  amount: number;
  termIndex: number;
  totalTerms: number;
  dayDiff: number;
  isOverdue: boolean;
  isDueToday: boolean;
  countdownLabel: string;
}

function formatRepaymentCountdown(dayDiff: number): string {
  if (!Number.isFinite(dayDiff)) return 'Upcoming';
  if (dayDiff < -1) return `${Math.abs(dayDiff)} days overdue`;
  if (dayDiff === -1) return '1 day overdue';
  if (dayDiff === 0) return 'Due today';
  if (dayDiff === 1) return 'Due tomorrow';
  return `Due in ${dayDiff} days`;
}

/**
 * Flattens all unpaid installments from the given loans into a chronologically
 * ordered list of upcoming repayments (earliest due date first, then highest amount).
 */
export function buildUpcomingRepayments(
  loans: FinanceLoanItem[],
  todayKey: string
): UpcomingRepaymentItem[] {
  const items: UpcomingRepaymentItem[] = [];

  for (const loan of loans) {
    if (loan.isFullyPaid) continue;
    const totalTerms = Math.max(loan.installments.length, loan.months, 1);

    for (const inst of loan.installments) {
      if (inst.isPaid) continue;
      if (!isValidDateKey(inst.dueDate)) continue;
      if (!Number.isFinite(inst.amount) || inst.amount <= 0) continue;

      const dayDiff = diffDaysBetween(inst.dueDate, todayKey);
      const isOverdue = inst.isOverdue || (Number.isFinite(dayDiff) && dayDiff < 0);
      const isDueToday = inst.isDueToday || dayDiff === 0;

      items.push({
        id: `${loan.id}__${inst.id}`,
        loanId: loan.id,
        loan,
        installment: inst,
        dueDate: inst.dueDate,
        amount: roundPeso(inst.amount),
        termIndex: inst.termIndex,
        totalTerms,
        dayDiff: Number.isFinite(dayDiff) ? dayDiff : Number.MAX_SAFE_INTEGER,
        isOverdue,
        isDueToday,
        countdownLabel: formatRepaymentCountdown(dayDiff),
      });
    }
  }

  items.sort((a, b) => {
    if (a.dueDate !== b.dueDate) return a.dueDate.localeCompare(b.dueDate);
    if (b.amount !== a.amount) return b.amount - a.amount;
    if (a.termIndex !== b.termIndex) return a.termIndex - b.termIndex;
    if (a.loan.createdAt !== b.loan.createdAt) return a.loan.createdAt - b.loan.createdAt;
    return a.id.localeCompare(b.id);
  });

  return items;
}

/**
 * Extracts all credit loans / obligations regarding the user's businesses
 * (active first in chronological order, fully paid at the bottom), combining:
 * 1. Loan Business loans funded by a Credit Card or Loan/Debt App (`businessLoans`)
 * 2. Sell Business batches funded by a Credit Card (`sellBusinesses`)
 */
export function buildBusinessCreditLoans(params: {
  businessLoans: BusinessLoanRecord[];
  sellBusinesses?: SellBusinessRecord[];
  cards: UserCard[];
  apps: UserApp[];
  friends: UserFriend[];
  transactions: Transaction[];
  financeTransactions: FinanceBankTransaction[];
  todayKey: string;
  hiddenIds?: Set<string>;
}): FinanceLoanItem[] {
  const {
    businessLoans,
    sellBusinesses = [],
    cards,
    apps,
    friends,
    transactions,
    financeTransactions,
    todayKey,
    hiddenIds,
  } = params;

  const creditCards = cards.filter((c) => c.kind === 'credit');
  const creditCardMap = new Map(creditCards.map((c) => [c.id, c]));
  const appMap = new Map(apps.map((a) => [a.id, a]));
  const friendMap = new Map(friends.map((f) => [f.id, f]));
  const txById = new Map(transactions.map((t) => [t.id, t]));
  const finById = new Map(financeTransactions.map((ft) => [ft.id, ft]));

  const cardEntryStatusByCardId = new Map<string, Map<string, string>>();
  for (const card of creditCards) {
    const metrics = computeIsolatedCreditCardMetrics(
      card,
      financeTransactions,
      todayKey,
      transactions,
      hiddenIds
    );
    cardEntryStatusByCardId.set(card.id, metrics.entryStatusMap);
  }

  const loans: FinanceLoanItem[] = [];

  // -------------------------------------------------------------------------
  // 1. Loan Business loans (Credit Card or Loan/Debt App funded)
  // -------------------------------------------------------------------------
  for (const bizLoan of businessLoans) {
    const card =
      bizLoan.fundingSourceKind === 'card'
        ? creditCardMap.get(bizLoan.fundingSourceId)
        : undefined;
    const app =
      bizLoan.fundingSourceKind === 'app'
        ? appMap.get(bizLoan.fundingSourceId)
        : undefined;

    const source = resolveFundingSource(
      bizLoan.fundingSourceKind,
      bizLoan.fundingSourceId,
      creditCards,
      apps
    );
    const schedule = computeBusinessLoanSchedule({
      principalAmount: bizLoan.principalAmount,
      happeningDate: bizLoan.happeningDate,
      cardInterestPct: bizLoan.cardInterestPct,
      profitInterestPct: bizLoan.profitInterestPct,
      terms: bizLoan.terms,
      source,
    });

    const syncedOutflows = schedule.items
      .map((item) => txById.get(`bl_cf_out_${bizLoan.id}_${item.termIndex}`))
      .filter((t): t is Transaction => Boolean(t));

    if (
      syncedOutflows.length > 0 &&
      syncedOutflows.every((t) => Boolean(t.hidden || hiddenIds?.has(t.id)))
    ) {
      continue;
    }

    const entryStatusMap = card ? cardEntryStatusByCardId.get(card.id) : undefined;

    const installments: FinanceLoanInstallment[] = schedule.items.map((item) => {
      const outflowTxId = `bl_cf_out_${bizLoan.id}_${item.termIndex}`;
      const finId = `bl_fin_${bizLoan.id}_${item.termIndex}`;
      const outflowTx = txById.get(outflowTxId);
      const finEntry = finById.get(finId);
      const effectiveDueDate = outflowTx?.date ?? item.dueDate;

      const isPaid = outflowTx
        ? isMainCashflowTransactionPaid(outflowTx, todayKey, hiddenIds)
        : finEntry
          ? entryStatusMap?.get(finId) === 'paid'
          : effectiveDueDate <= todayKey;

      return {
        id: outflowTx?.id ?? finId,
        termIndex: item.termIndex,
        dueDate: effectiveDueDate,
        amount: roundPeso(outflowTx?.amount ?? item.outflowAmount),
        ...(bizLoan.cardInterestPct > 0 ? { interestPct: bizLoan.cardInterestPct } : {}),
        isPaid,
        isDueToday: !isPaid && effectiveDueDate === todayKey,
        isOverdue: !isPaid && effectiveDueDate < todayKey,
      };
    });

    const friend = friendMap.get(bizLoan.borrowerFriendId);
    const borrowerName = friend?.name;
    const sourceName =
      card?.name ??
      app?.name ??
      (bizLoan.fundingSourceKind === 'card' ? 'Credit Card' : 'Loan App');
    const baseTitle =
      bizLoan.name.trim() ||
      (borrowerName ? `${borrowerName} · Business Loan` : 'Business Loan');
    const progress = computeProgressFields(installments, bizLoan.principalAmount);

    loans.push({
      id: `biz_credit_loan_${bizLoan.id}`,
      domain: 'card',
      date: bizLoan.happeningDate,
      title: baseTitle,
      sourceName,
      sourceId: bizLoan.fundingSourceId,
      ...(borrowerName ? { borrowerName } : {}),
      ...(card ? { cardPresetId: card.presetId, cardColor: card.variantColor } : {}),
      ...(app ? { fundingApp: app } : {}),
      isBusinessLoan: true,
      principalAmount: roundPeso(bizLoan.principalAmount),
      months: schedule.terms,
      ...(bizLoan.cardInterestPct > 0 ? { interestPct: bizLoan.cardInterestPct } : {}),
      loanKindLabel: 'Business Loan',
      installments,
      editRef: { kind: 'business_loan', businessLoanId: bizLoan.id },
      createdAt: bizLoan.createdAt,
      ...progress,
    });
  }

  // -------------------------------------------------------------------------
  // 2. Sell Business Credit-Card-Funded Batches
  // -------------------------------------------------------------------------
  for (const biz of sellBusinesses) {
    for (const batch of biz.batches) {
      const card = creditCardMap.get(batch.cardId);
      if (!card) continue;

      const metrics = computeSellBatchMetrics(batch);
      if (metrics.totalCost <= 0) continue;

      const cfId = `sb_cf_${batch.id}`;
      const finId = `sb_fin_${batch.id}`;
      const cfOut = txById.get(cfId);
      const finEntry = finById.get(finId);

      if (cfOut && (cfOut.hidden || hiddenIds?.has(cfOut.id))) {
        continue;
      }

      const dueDate =
        cfOut?.date ??
        finEntry?.dueDate ??
        computeCreditCardChargeDueDate(card, batch.purchaseDate);
      const amount = roundPeso(
        cfOut?.amount ??
          (finEntry ? Math.abs(finEntry.delta) : metrics.totalCost)
      );
      if (amount <= 0) continue;

      const entryStatusMap = cardEntryStatusByCardId.get(card.id);
      const isPaid = cfOut
        ? isMainCashflowTransactionPaid(cfOut, todayKey, hiddenIds)
        : finEntry
          ? entryStatusMap?.get(finId) === 'paid'
          : dueDate <= todayKey;

      const installment: FinanceLoanInstallment = {
        id: cfOut?.id ?? finId,
        termIndex: 1,
        dueDate,
        amount,
        isPaid,
        isDueToday: !isPaid && dueDate === todayKey,
        isOverdue: !isPaid && dueDate < todayKey,
      };

      const progress = computeProgressFields([installment], amount);

      loans.push({
        id: `sell_credit_batch_${biz.id}_${batch.id}`,
        domain: 'card',
        date: batch.purchaseDate,
        title: `${biz.name} · Batch #${batch.batchNumber}`,
        sourceName: card.name,
        sourceId: card.id,
        businessName: biz.name,
        cardPresetId: card.presetId,
        cardColor: card.variantColor,
        isBusinessLoan: true,
        principalAmount: amount,
        months: 1,
        loanKindLabel: 'Credit Loan',
        installments: [installment],
        createdAt: batch.createdAt,
        ...progress,
      });
    }
  }

  return sortLoansForDisplay(loans);
}
