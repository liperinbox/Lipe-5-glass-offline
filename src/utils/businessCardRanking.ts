import { UserApp, UserCard } from '../types/ledger';
import { computeDebtAppInstallmentDueDates } from './businessLoanSync';
import {
  buildDateForMonthDay,
  computeCreditCardChargeDueDate,
  computeCreditCardChargeStatementDate,
} from './cardManagement';
import { addMonths, diffDaysBetweenDateKeys, isValidDateKey } from './date';

export interface BusinessFundingEvaluation {
  /** Exact payment due date (YYYY-MM-DD) if used on txDate */
  dueDate: string;
  /** Exact statement date (YYYY-MM-DD) capturing a charge on txDate, if configured */
  statementDate: string | null;
  /** Calendar days from txDate until payment due date (higher = longer runway) */
  daysUntilDue: number;
  /** Calendar days from txDate until statement date (higher = farther/better statement timing) */
  daysUntilStatement: number;
  /** Monthly interest rate percentage (lower is better; 0 when omitted) */
  interestPct: number;
  /** True when the card/app has enough available credit for the requested amount */
  canCover: boolean;
}

export interface RankableFundingOption extends BusinessFundingEvaluation {
  id: string;
  name: string;
  availableCredit: number;
  creditLimit: number;
}

function normalizeInterestPct(raw?: number): number {
  if (typeof raw !== 'number' || !Number.isFinite(raw) || raw <= 0) return 0;
  return Math.round(raw * 10000) / 10000;
}

function canCoverAmount(
  availableCredit: number,
  creditLimit: number,
  requiredAmount: number
): boolean {
  if (creditLimit <= 0) return true;
  if (requiredAmount > 0) return availableCredit >= requiredAmount;
  return availableCredit > 0;
}

/**
 * Evaluates a Credit Card for a Business transaction on `txDate`, returning its exact
 * next statement date, due date, days runway, interest rate, and credit headroom status.
 */
export function evaluateCreditCardForTransaction(
  card: UserCard,
  txDate: string,
  availableCredit: number,
  creditLimit: number,
  requiredAmount = 0
): BusinessFundingEvaluation {
  const safeTxDate = isValidDateKey(txDate) ? txDate : '2026-01-01';
  const statementDate = computeCreditCardChargeStatementDate(card, safeTxDate);
  const dueDate = computeCreditCardChargeDueDate(card, safeTxDate);
  const daysUntilStatement = diffDaysBetweenDateKeys(safeTxDate, statementDate);
  const daysUntilDue = diffDaysBetweenDateKeys(safeTxDate, dueDate);
  const interestPct = normalizeInterestPct(card.defaultMonthlyInterestPct);

  return {
    dueDate,
    statementDate,
    daysUntilDue,
    daysUntilStatement,
    interestPct,
    canCover: canCoverAmount(availableCredit, creditLimit, requiredAmount),
  };
}

/**
 * Evaluates a Loan/Debt App for a Business transaction on `txDate`.
 */
export function evaluateDebtAppForTransaction(
  app: UserApp,
  txDate: string,
  availableCredit: number,
  creditLimit: number,
  requiredAmount = 0
): BusinessFundingEvaluation {
  const safeTxDate = isValidDateKey(txDate) ? txDate : '2026-01-01';
  const dueDate = computeDebtAppInstallmentDueDates(app, safeTxDate, 1)[0] ?? safeTxDate;

  let statementDate: string | null = null;
  if (
    app.statementDay &&
    Number.isInteger(app.statementDay) &&
    app.statementDay >= 1 &&
    app.statementDay <= 31
  ) {
    const statementDay = app.statementDay;
    const cycleEndDay = Math.max(1, statementDay - 1 || 1);
    const txMonth = safeTxDate.slice(0, 7);
    const cutoffInTxMonth = buildDateForMonthDay(txMonth, cycleEndDay);
    const cutoffMonth = safeTxDate <= cutoffInTxMonth ? txMonth : addMonths(txMonth, 1);
    const statementMonth =
      statementDay >= cycleEndDay ? cutoffMonth : addMonths(cutoffMonth, 1);
    statementDate = buildDateForMonthDay(statementMonth, statementDay);
  }

  const daysUntilDue = diffDaysBetweenDateKeys(safeTxDate, dueDate);
  const daysUntilStatement = statementDate
    ? diffDaysBetweenDateKeys(safeTxDate, statementDate)
    : -1;

  return {
    dueDate,
    statementDate,
    daysUntilDue,
    daysUntilStatement,
    interestPct: 0,
    canCover: canCoverAmount(availableCredit, creditLimit, requiredAmount),
  };
}

/**
 * Orders Business funding options with the best card to use first:
 * 1. Sufficient available credit (over-limit / maxed-out cards stay selectable at bottom)
 * 2. Lowest monthly interest rate (0% beats higher %)
 * 3. Farthest due date (longest payment runway in days)
 * 4. Best / farthest statement date (just after billing cutoff beats right before cutoff)
 * 5. Higher available credit, then alphabetical name
 */
export function rankBusinessFundingSources<T extends RankableFundingOption>(
  options: readonly T[]
): Array<T & { isBest: boolean }> {
  const sorted = [...options].sort((a, b) => {
    if (a.canCover !== b.canCover) return a.canCover ? -1 : 1;
    if (a.interestPct !== b.interestPct) return a.interestPct - b.interestPct;
    if (a.daysUntilDue !== b.daysUntilDue) return b.daysUntilDue - a.daysUntilDue;
    if (a.daysUntilStatement !== b.daysUntilStatement) {
      return b.daysUntilStatement - a.daysUntilStatement;
    }
    if (a.availableCredit !== b.availableCredit) {
      return b.availableCredit - a.availableCredit;
    }
    return a.name.localeCompare(b.name);
  });

  return sorted.map((item, idx) => ({
    ...item,
    isBest: idx === 0 && item.canCover,
  }));
}

export function formatCardInterestLabel(interestPct: number): string {
  const safe = normalizeInterestPct(interestPct);
  if (safe <= 0) return '0%/mo';
  const rounded = Number(safe.toFixed(2));
  return `${rounded}%/mo`;
}
