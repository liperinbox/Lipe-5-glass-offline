import { DeficitBankTransaction, LowestBalanceInfo } from '../types/ledger';

export interface DeficitBankLedgerRow extends DeficitBankTransaction {
  signedDelta: number;
  runningBalance: number;
}

export interface DeficitBankSummary {
  currentBalance: number;
  totalDeposited: number;
  totalWithdrawn: number;
  goalAmount: number;
  remainingToGoal: number;
  excessOverGoal: number;
  progressPct: number;
  isGoalMet: boolean;
  rows: DeficitBankLedgerRow[];
  rowsNewestFirst: DeficitBankLedgerRow[];
}

function roundMoney(value: number): number {
  return Math.round((Number.isFinite(value) ? value : 0) * 100) / 100;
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
 * Computes the isolated Deficit Bank cashflow running balance and goal progress.
 * Completely independent from the main Cashflow ledger.
 */
export function computeDeficitBankLedger(
  entries: DeficitBankTransaction[],
  goalAmountInput: number
): DeficitBankSummary {
  const goalAmount = Math.max(0, roundMoney(goalAmountInput));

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
  const remainingToGoal =
    goalAmount > 0 ? Math.max(0, roundMoney(goalAmount - Math.max(0, currentBalance))) : 0;
  const excessOverGoal =
    goalAmount > 0 && currentBalance > goalAmount
      ? roundMoney(currentBalance - goalAmount)
      : 0;
  const progressPct =
    goalAmount > 0
      ? Math.min(100, Math.max(0, Math.round((currentBalance / goalAmount) * 100)))
      : 0;
  const isGoalMet = goalAmount > 0 && currentBalance >= goalAmount;

  return {
    currentBalance,
    totalDeposited,
    totalWithdrawn,
    goalAmount,
    remainingToGoal,
    excessOverGoal,
    progressPct,
    isGoalMet,
    rows,
    rowsNewestFirst: [...rows].reverse(),
  };
}
