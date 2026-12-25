import { DeficitBankTransaction, LowestBalanceInfo } from '../types/ledger';

export interface DeficitBankLedgerRow extends DeficitBankTransaction {
  signedDelta: number;
  runningBalance: number;
}

export interface DeficitBankSummary {
  currentBalance: number;
  businessProfit: number;
  positiveSavedContribution: number;
  positiveBusinessProfitContribution: number;
  combinedCoverage: number;
  totalDeposited: number;
  totalWithdrawn: number;
  goalAmount: number;
  remainingToGoal: number;
  excessOverGoal: number;
  progressPct: number;
  leftTubePct: number;
  rightTubePct: number;
  streamsMeet: boolean;
  isGoalMet: boolean;
  rows: DeficitBankLedgerRow[];
  rowsNewestFirst: DeficitBankLedgerRow[];
}

function roundMoney(value: number): number {
  return Math.round((Number.isFinite(value) ? value : 0) * 100) / 100;
}

function roundPct(value: number): number {
  return Math.round(Math.min(100, Math.max(0, value)) * 100) / 100;
}

/**
 * Automated piggy-bank goal derived strictly from the highest future deficit record.
 * When there is no negative future lowest balance, the goal is 0.
 */
export function getAutomatedDeficitGoal(lowestPoint?: LowestBalanceInfo | null): number {
  if (!lowestPoint || !Number.isFinite(lowestPoint.balance) || lowestPoint.balance >= 0) {
    return 0;
  }
  return roundMoney(Math.abs(lowestPoint.balance));
}

/**
 * Computes the isolated Deficit Bank cashflow running balance and dual-stream goal progress
 * combining Deficit Bank saved balance (left stream) and Total Business Profit (right stream).
 * Completely independent from the main Cashflow ledger.
 */
export function computeDeficitBankLedger(
  entries: DeficitBankTransaction[],
  goalAmountInput: number,
  businessProfitInput = 0
): DeficitBankSummary {
  const goalAmount = Math.max(0, roundMoney(goalAmountInput));
  const businessProfit = roundMoney(businessProfitInput);

  const sorted = [...entries].sort((a, b) => {
    const dateDiff = a.date.localeCompare(b.date);
    if (dateDiff !== 0) return dateDiff;
    const createdDiff = (a.createdAt ?? 0) - (b.createdAt ?? 0);
    if (createdDiff !== 0) return createdDiff;
    return a.id.localeCompare(b.id);
  });

  let running = 0;
  let totalDeposited = 0;
  let totalWithdrawn = 0;

  const rows: DeficitBankLedgerRow[] = sorted.map((entry) => {
    const amt = Math.max(0, roundMoney(entry.amount));
    const signedDelta = entry.type === 'inflow' ? amt : -amt;
    if (entry.type === 'inflow') {
      totalDeposited = roundMoney(totalDeposited + amt);
    } else {
      totalWithdrawn = roundMoney(totalWithdrawn + amt);
    }
    running = roundMoney(running + signedDelta);
    return {
      ...entry,
      amount: amt,
      signedDelta,
      runningBalance: running,
    };
  });

  const currentBalance = running;
  const positiveSavedContribution = Math.max(0, currentBalance);
  const positiveBusinessProfitContribution = Math.max(0, businessProfit);
  const combinedCoverage = roundMoney(
    positiveSavedContribution + positiveBusinessProfitContribution
  );

  const remainingToGoal =
    goalAmount > 0 ? Math.max(0, roundMoney(goalAmount - combinedCoverage)) : 0;
  const excessOverGoal =
    goalAmount > 0 && combinedCoverage > goalAmount
      ? roundMoney(combinedCoverage - goalAmount)
      : 0;
  const progressPct =
    goalAmount > 0
      ? Math.min(100, Math.max(0, Math.round((combinedCoverage / goalAmount) * 100)))
      : 0;
  const isGoalMet = goalAmount > 0 && combinedCoverage >= goalAmount;

  let leftTubePct = 0;
  let rightTubePct = 0;
  if (goalAmount > 0 && combinedCoverage > 0) {
    if (combinedCoverage < goalAmount) {
      leftTubePct = roundPct((positiveSavedContribution / goalAmount) * 100);
      rightTubePct = roundPct((positiveBusinessProfitContribution / goalAmount) * 100);
    } else {
      // Combined funds meet or exceed 100% of goal: streams meet cleanly in proportional share
      leftTubePct = roundPct((positiveSavedContribution / combinedCoverage) * 100);
      rightTubePct = roundPct(100 - leftTubePct);
    }
  }

  const streamsMeet =
    isGoalMet && positiveSavedContribution > 0 && positiveBusinessProfitContribution > 0;

  return {
    currentBalance,
    businessProfit,
    positiveSavedContribution,
    positiveBusinessProfitContribution,
    combinedCoverage,
    totalDeposited,
    totalWithdrawn,
    goalAmount,
    remainingToGoal,
    excessOverGoal,
    progressPct,
    leftTubePct,
    rightTubePct,
    streamsMeet,
    isGoalMet,
    rows,
    rowsNewestFirst: [...rows].reverse(),
  };
}
