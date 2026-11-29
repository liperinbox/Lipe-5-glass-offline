import {
  BusinessLoanFundingKind,
  BusinessLoanRecord,
  FinanceBankTransaction,
  LedgerState,
  Transaction,
  UserApp,
  UserCard,
} from '../types/ledger';
import {
  buildDateForMonthDay,
  computeCreditCardInstallmentDueDates,
} from './cardManagement';
import {
  addMonths,
  cloneDateToOffsetMonth,
  isValidDateKey,
  minMonth,
  subtractDaysFromDateKey,
} from './date';

function roundPeso(val: number): number {
  return Math.round(val * 100) / 100;
}

export interface BusinessLoanScheduleItem {
  termIndex: number;
  terms: number;
  /** Due date when payment to the Credit Card or Loan/Debt App is due */
  dueDate: string;
  /** Date when the borrower pays (always 1 calendar day before dueDate) */
  borrowerPayDate: string;
  principal: number;
  cardInterest: number;
  profitInterest: number;
  /** Outflow paid to the Credit Card or Debt App (principal split + card interest) */
  outflowAmount: number;
  /** Inflow paid by the borrower (principal split + card interest + profit interest) */
  inflowAmount: number;
}

export interface BusinessLoanSchedule {
  terms: number;
  totalPrincipal: number;
  cardInterestPct: number;
  profitInterestPct: number;
  monthlyCardInterest: number;
  monthlyProfitInterest: number;
  totalCardInterest: number;
  totalProfit: number;
  totalOutflow: number;
  totalInflow: number;
  items: BusinessLoanScheduleItem[];
}

export type ResolvedFundingSource =
  | { kind: 'card'; card: UserCard }
  | { kind: 'app'; app: UserApp };

/**
 * Computes consecutive monthly due dates (YYYY-MM-DD) for a Loan/Debt App
 * using its configured statementDay/dueDay (mirroring Credit Card billing cycles)
 * or falling back to exact monthly offsets after the happening date.
 */
export function computeDebtAppInstallmentDueDates(
  app: UserApp,
  happeningDate: string,
  terms: number
): string[] {
  const safeDate = isValidDateKey(happeningDate) ? happeningDate : '2026-01-01';
  const safeTerms = Math.max(1, Math.min(120, Math.floor(Number(terms) || 1)));

  if (app.dueDay && Number.isInteger(app.dueDay) && app.dueDay >= 1 && app.dueDay <= 31) {
    const dueDay = app.dueDay;
    const txMonth = safeDate.slice(0, 7);
    let firstDueDate: string;

    if (
      app.statementDay &&
      Number.isInteger(app.statementDay) &&
      app.statementDay >= 1 &&
      app.statementDay <= 31
    ) {
      const statementDay = app.statementDay;
      const cycleEndDay = Math.max(1, statementDay - 1 || 1);
      const cutoffInTxMonth = buildDateForMonthDay(txMonth, cycleEndDay);
      const cutoffMonth = safeDate <= cutoffInTxMonth ? txMonth : addMonths(txMonth, 1);
      const statementMonth =
        statementDay >= cycleEndDay ? cutoffMonth : addMonths(cutoffMonth, 1);
      const dueMonth = dueDay > statementDay ? statementMonth : addMonths(statementMonth, 1);
      firstDueDate = buildDateForMonthDay(dueMonth, dueDay);
    } else {
      const dueInTxMonth = buildDateForMonthDay(txMonth, dueDay);
      firstDueDate =
        dueInTxMonth > safeDate
          ? dueInTxMonth
          : buildDateForMonthDay(addMonths(txMonth, 1), dueDay);
    }

    const firstDueMonth = firstDueDate.slice(0, 7);
    const dueDates: string[] = [firstDueDate];
    for (let i = 1; i < safeTerms; i++) {
      dueDates.push(buildDateForMonthDay(addMonths(firstDueMonth, i), dueDay));
    }
    return dueDates;
  }

  const dueDates: string[] = [];
  for (let i = 1; i <= safeTerms; i++) {
    dueDates.push(cloneDateToOffsetMonth(safeDate, i));
  }
  return dueDates;
}

export function computeBusinessLoanSchedule(params: {
  principalAmount: number;
  happeningDate: string;
  cardInterestPct: number;
  profitInterestPct: number;
  terms: number;
  source?: ResolvedFundingSource | null;
}): BusinessLoanSchedule {
  const safeTerms = Math.max(1, Math.min(120, Math.floor(Number(params.terms) || 1)));
  const safePrincipal = roundPeso(Math.max(0, Number(params.principalAmount) || 0));
  const safeCardPct = Math.max(0, Number(params.cardInterestPct) || 0);
  const safeProfitPct = Math.max(0, Number(params.profitInterestPct) || 0);
  const safeDate = isValidDateKey(params.happeningDate) ? params.happeningDate : '2026-01-01';

  let dueDates: string[];
  if (params.source?.kind === 'card') {
    dueDates = computeCreditCardInstallmentDueDates(params.source.card, safeDate, safeTerms);
  } else if (params.source?.kind === 'app') {
    dueDates = computeDebtAppInstallmentDueDates(params.source.app, safeDate, safeTerms);
  } else {
    dueDates = [];
    for (let i = 1; i <= safeTerms; i++) {
      dueDates.push(cloneDateToOffsetMonth(safeDate, i));
    }
  }

  const basePrincipal = roundPeso(safePrincipal / safeTerms);
  // Both card interest and profit interest are computed strictly on total principal borrowed
  const monthlyCardInterest =
    safeCardPct > 0 ? roundPeso(safePrincipal * (safeCardPct / 100)) : 0;
  const monthlyProfitInterest =
    safeProfitPct > 0 ? roundPeso(safePrincipal * (safeProfitPct / 100)) : 0;

  const items: BusinessLoanScheduleItem[] = dueDates.map((dueDate, idx) => {
    const isLast = idx === safeTerms - 1;
    const principal = isLast
      ? roundPeso(safePrincipal - basePrincipal * (safeTerms - 1))
      : basePrincipal;
    const outflowAmount = roundPeso(principal + monthlyCardInterest);
    const inflowAmount = roundPeso(outflowAmount + monthlyProfitInterest);
    const borrowerPayDate = subtractDaysFromDateKey(dueDate, 1);

    return {
      termIndex: idx + 1,
      terms: safeTerms,
      dueDate,
      borrowerPayDate,
      principal,
      cardInterest: monthlyCardInterest,
      profitInterest: monthlyProfitInterest,
      outflowAmount,
      inflowAmount,
    };
  });

  const totalCardInterest = roundPeso(monthlyCardInterest * safeTerms);
  const totalProfit = roundPeso(monthlyProfitInterest * safeTerms);
  const totalOutflow = roundPeso(items.reduce((sum, item) => sum + item.outflowAmount, 0));
  const totalInflow = roundPeso(items.reduce((sum, item) => sum + item.inflowAmount, 0));

  return {
    terms: safeTerms,
    totalPrincipal: safePrincipal,
    cardInterestPct: safeCardPct,
    profitInterestPct: safeProfitPct,
    monthlyCardInterest,
    monthlyProfitInterest,
    totalCardInterest,
    totalProfit,
    totalOutflow,
    totalInflow,
    items,
  };
}

export function resolveFundingSource(
  kind: BusinessLoanFundingKind,
  id: string,
  cards: UserCard[],
  apps: UserApp[]
): ResolvedFundingSource | null {
  if (kind === 'card') {
    const card = cards.find((c) => c.id === id && c.kind === 'credit');
    return card ? { kind: 'card', card } : null;
  }
  const app = apps.find((a) => a.id === id && a.kind === 'debt');
  return app ? { kind: 'app', app } : null;
}

/**
 * Pure, deterministic synchronization engine for Loan Business reflections.
 * - When `businessLoanEnabled === false`: strips all reflected entries from Finance & Cashflow
 *   while preserving all saved `businessLoans` records intact.
 * - When `businessLoanEnabled !== false`: regenerates all Credit Card Finance entries and
 *   future Cashflow inflow/outflow pairs using deterministic IDs (preserving user status/heart/hide flags).
 */
export function syncBusinessLoans(state: LedgerState, todayKey: string): LedgerState {
  const isEnabled = state.businessLoanEnabled !== false;
  const businessLoans = state.businessLoans ?? [];
  const cards = state.cards ?? [];
  const apps = state.apps ?? [];
  const friends = state.friends ?? [];

  const prevTransactions = state.transactions ?? [];
  const prevFinanceTransactions = state.financeTransactions ?? [];

  // Preserve user-toggled flags (status, hearted, hidden) on existing synced rows
  const prevTxById = new Map<string, Transaction>();
  for (const tx of prevTransactions) {
    if (tx.businessLoanId) {
      prevTxById.set(tx.id, tx);
    }
  }
  const prevFinById = new Map<string, FinanceBankTransaction>();
  for (const ft of prevFinanceTransactions) {
    if (ft.businessLoanId) {
      prevFinById.set(ft.id, ft);
    }
  }

  // Strip all previously synced business-loan reflections
  const nonBusinessTxs = prevTransactions.filter((tx) => !tx.businessLoanId);
  const nonBusinessFinTxs = prevFinanceTransactions.filter((ft) => !ft.businessLoanId);

  if (!isEnabled || businessLoans.length === 0) {
    return {
      ...state,
      transactions: nonBusinessTxs,
      financeTransactions: nonBusinessFinTxs,
    };
  }

  const generatedCashflowTxs: Transaction[] = [];
  const generatedFinanceTxs: FinanceBankTransaction[] = [];

  for (const loan of businessLoans) {
    const source = resolveFundingSource(loan.fundingSourceKind, loan.fundingSourceId, cards, apps);
    if (!source) continue;

    const friend = friends.find((f) => f.id === loan.borrowerFriendId);
    const schedule = computeBusinessLoanSchedule({
      principalAmount: loan.principalAmount,
      happeningDate: loan.happeningDate,
      cardInterestPct: loan.cardInterestPct,
      profitInterestPct: loan.profitInterestPct,
      terms: loan.terms,
      source,
    });

    const sourceName = source.kind === 'card' ? source.card.name : source.app.name;
    const baseLabel = loan.name.trim() || (friend ? friend.name : 'Loan Business');
    const groupId = `bl_grp_${loan.id}`;

    schedule.items.forEach((item, idx) => {
      const termSuffix = schedule.terms > 1 ? ` (${item.termIndex}/${schedule.terms})` : '';
      const finId = `bl_fin_${loan.id}_${item.termIndex}`;
      const outflowTxId = `bl_cf_out_${loan.id}_${item.termIndex}`;
      const inflowTxId = `bl_cf_in_${loan.id}_${item.termIndex}`;

      const prevOut = prevTxById.get(outflowTxId);
      const prevIn = prevTxById.get(inflowTxId);
      const prevFin = prevFinById.get(finId);

      // 1. Outflow (Payment to Credit Card / Debt App on exact due date)
      if (source.kind === 'card') {
        const finEntry: FinanceBankTransaction = {
          id: finId,
          bankAppId: source.card.id,
          date: loan.happeningDate,
          dueDate: item.dueDate,
          type: 'outflow',
          category: 'Card Charge',
          amount: item.outflowAmount,
          delta: -item.outflowAmount,
          note: `${baseLabel}${termSuffix}`,
          ...(friend ? { sourceKind: 'friend' as const, sourceId: friend.id } : {}),
          installmentGroupId: groupId,
          installmentIndex: item.termIndex,
          installmentTerms: schedule.terms,
          ...(loan.cardInterestPct > 0 ? { interestPct: loan.cardInterestPct } : {}),
          principalAmount: loan.principalAmount,
          linkedCashflowTxId: outflowTxId,
          businessLoanId: loan.id,
          ...(prevFin?.hidden ? { hidden: true } : {}),
          createdAt: loan.createdAt + idx,
        };
        generatedFinanceTxs.push(finEntry);

        const cardOutflowTx: Transaction = {
          id: outflowTxId,
          date: item.dueDate,
          description: `${baseLabel} · ${sourceName}${termSuffix}`,
          type: 'outflow',
          amount: item.outflowAmount,
          status: prevOut?.status ?? (item.dueDate <= todayKey ? 'confirmed' : 'pending'),
          createdAt: loan.createdAt + idx * 2 + 1,
          ...(friend ? { sourceKind: 'friend' as const, sourceId: friend.id } : {}),
          cardId: source.card.id,
          linkedFinanceTxId: finId,
          isLoan: true,
          loanGroupId: groupId,
          ...(loan.cardInterestPct > 0 ? { loanInterestPct: loan.cardInterestPct } : {}),
          loanPrincipalAmount: loan.principalAmount,
          loanTerms: schedule.terms,
          businessLoanId: loan.id,
          businessLoanRole: 'card_outflow',
          ...(prevOut?.hearted ? { hearted: true } : {}),
          ...(prevOut?.hidden || prevFin?.hidden ? { hidden: true } : {}),
        };
        generatedCashflowTxs.push(cardOutflowTx);
      } else {
        // Loan / Debt App funding source
        const appOutflowTx: Transaction = {
          id: outflowTxId,
          date: item.dueDate,
          description: `${baseLabel} · ${sourceName}${termSuffix}`,
          type: 'outflow',
          amount: item.outflowAmount,
          status: prevOut?.status ?? (item.dueDate <= todayKey ? 'confirmed' : 'pending'),
          createdAt: loan.createdAt + idx * 2 + 1,
          sourceKind: 'app',
          sourceId: source.app.id,
          paymentMethodAppId: source.app.id,
          ...(friend ? { descriptionTags: [`friend:${friend.id}`] } : {}),
          isLoan: true,
          loanGroupId: groupId,
          ...(loan.cardInterestPct > 0 ? { loanInterestPct: loan.cardInterestPct } : {}),
          loanPrincipalAmount: loan.principalAmount,
          loanTerms: schedule.terms,
          businessLoanId: loan.id,
          businessLoanRole: 'card_outflow',
          ...(prevOut?.hearted ? { hearted: true } : {}),
          ...(prevOut?.hidden ? { hidden: true } : {}),
        };
        generatedCashflowTxs.push(appOutflowTx);
      }

      // 2. Inflow (Borrower pays 1 calendar day BEFORE the assigned due date)
      const borrowerInflowTx: Transaction = {
        id: inflowTxId,
        date: item.borrowerPayDate,
        description: `${baseLabel} Payment${termSuffix}`,
        type: 'inflow',
        amount: item.inflowAmount,
        status: prevIn?.status ?? (item.borrowerPayDate <= todayKey ? 'confirmed' : 'pending'),
        createdAt: loan.createdAt + idx * 2,
        ...(friend ? { sourceKind: 'friend' as const, sourceId: friend.id } : {}),
        isLoan: true,
        loanGroupId: groupId,
        businessLoanId: loan.id,
        businessLoanRole: 'borrower_inflow',
        ...(prevIn?.hearted ? { hearted: true } : {}),
        ...(prevIn?.hidden ? { hidden: true } : {}),
      };
      generatedCashflowTxs.push(borrowerInflowTx);
    });
  }

  const nextTransactions = [...nonBusinessTxs, ...generatedCashflowTxs];
  const nextFinanceTransactions = [...generatedFinanceTxs, ...nonBusinessFinTxs];

  // Expand rootMonth only if needed so generated dates are reachable
  let nextRootMonth = state.rootMonth;
  if (generatedCashflowTxs.length > 0) {
    const months = generatedCashflowTxs.map((t) => t.date.slice(0, 7));
    if (nextRootMonth) {
      months.push(nextRootMonth);
    }
    nextRootMonth = minMonth(months);
  }

  return {
    ...state,
    rootMonth: nextRootMonth,
    transactions: nextTransactions,
    financeTransactions: nextFinanceTransactions,
  };
}
