import {
  BalancePoint,
  DeficitBankTransaction,
  LedgerState,
  LowestBalanceInfo,
  Transaction,
} from '../types/ledger';
import { isValidDateKey, minMonth } from './date';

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
 * Finds the nearest upcoming (earliest future) balance point where balance drops below 0.
 */
export function getNearestFutureDeficitPoint(
  points: ReadonlyArray<Pick<BalancePoint, 'date' | 'balance' | 'label' | 'transactionId'>> | null | undefined,
  todayKey: string
): LowestBalanceInfo | null {
  if (!points || points.length === 0) return null;
  let nearest: LowestBalanceInfo | null = null;
  for (const pt of points) {
    if (!isValidDateKey(pt.date) || pt.date <= todayKey) continue;
    if (!Number.isFinite(pt.balance) || pt.balance >= 0) continue;
    if (!nearest || pt.date < nearest.date) {
      nearest = {
        balance: pt.balance,
        date: pt.date,
        label: pt.label,
        ...(pt.transactionId ? { transactionId: pt.transactionId } : {}),
      };
    }
  }
  return nearest;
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

/**
 * Deterministically synchronizes Deficit Bank withdrawals (`type === 'outflow'`)
 * into the main Cashflow ledger (`state.transactions`) as locked `inflow` entries
 * on their exact withdrawal date, automatically adding the withdrawn funds to
 * main Savings & Cashflow. Deposits (`type === 'inflow'`) remain isolated inside
 * Deficit Bank, and deleting a withdrawal in Deficit Bank automatically removes
 * its mirrored Cashflow row.
 */
export function syncDeficitBankTransactions(
  state: LedgerState,
  todayKey: string
): LedgerState {
  const entries = state.deficitBankTransactions ?? [];
  const existingTxs = state.transactions ?? [];

  const nonDeficitTxs: Transaction[] = [];
  const existingByDeficitId = new Map<string, Transaction>();

  for (const tx of existingTxs) {
    if (tx.deficitBankTxId) {
      existingByDeficitId.set(tx.deficitBankTxId, tx);
    } else {
      nonDeficitTxs.push(tx);
    }
  }

  const desiredDeficitTxs: Transaction[] = [];
  for (const entry of entries) {
    if (entry.type !== 'outflow') continue;
    if (!isValidDateKey(entry.date)) continue;
    const roundedAmount = roundMoney(entry.amount);
    if (!Number.isFinite(roundedAmount) || roundedAmount <= 0) continue;

    const existing = existingByDeficitId.get(entry.id);
    const status = entry.date <= todayKey ? 'confirmed' : 'pending';
    const description =
      entry.description.trim().slice(0, 300) || 'Withdrawn from Deficit Bank';

    desiredDeficitTxs.push({
      id: existing?.id ?? `db_cf_${entry.id}`,
      date: entry.date,
      description,
      type: 'inflow',
      amount: roundedAmount,
      status,
      createdAt: existing?.createdAt ?? entry.createdAt,
      deficitBankTxId: entry.id,
    });
  }

  const nextTransactions = [...nonDeficitTxs, ...desiredDeficitTxs];

  let nextRootMonth = state.rootMonth;
  if (desiredDeficitTxs.length > 0) {
    const months = desiredDeficitTxs.map((t) => t.date.slice(0, 7));
    if (nextRootMonth) months.push(nextRootMonth);
    nextRootMonth = minMonth(months);
  }

  const unchanged =
    nextRootMonth === state.rootMonth &&
    nextTransactions.length === existingTxs.length &&
    nextTransactions.every((tx, idx) => {
      const prev = existingTxs[idx];
      return (
        prev &&
        prev.id === tx.id &&
        prev.date === tx.date &&
        prev.description === tx.description &&
        prev.type === tx.type &&
        prev.amount === tx.amount &&
        prev.status === tx.status &&
        prev.deficitBankTxId === tx.deficitBankTxId
      );
    });

  if (unchanged) return state;

  return {
    ...state,
    rootMonth: nextRootMonth,
    transactions: nextTransactions,
  };
}

