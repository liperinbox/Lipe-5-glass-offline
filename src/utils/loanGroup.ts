import { Transaction } from '../types/ledger';
import { createTransactionId } from './parser';

export function stripLoanDueSuffix(description: string): string {
  return (
    description
      .replace(/\s*\(Due(?:\s+\d+\/\d+)?(?:\s*·\s*\+[\d.]+%)?\)$/i, '')
      .trim() || description.trim()
  );
}

export function parseLoanInterestFromDescription(description: string): number | undefined {
  const match = /·\s*\+([\d.]+)%\)$/.exec(description.trim());
  if (!match) return undefined;
  const num = Number(match[1]);
  return Number.isFinite(num) && num >= 0 ? num : undefined;
}

export interface ConnectedLoanBundle {
  loanGroupId: string;
  inflowTx: Transaction | null;
  dueOutflows: Transaction[];
  existingIds: string[];
}

function sortByDateAndOrder(a: Transaction, b: Transaction): number {
  if (a.date !== b.date) return a.date < b.date ? -1 : 1;
  if (a.createdAt !== b.createdAt) return a.createdAt - b.createdAt;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

export function findConnectedLoanBundle(
  targetTx: Transaction,
  allTransactions: Transaction[]
): ConnectedLoanBundle {
  let groupTxs: Transaction[];

  if (targetTx.loanGroupId) {
    groupTxs = allTransactions.filter((t) => t.loanGroupId === targetTx.loanGroupId);
  } else {
    const targetBase = stripLoanDueSuffix(targetTx.description).toLowerCase();
    const candidates = allTransactions.filter(
      (t) =>
        t.isLoan === true &&
        !t.loanGroupId &&
        stripLoanDueSuffix(t.description).toLowerCase() === targetBase
    );
    const nearby = candidates.filter(
      (t) => Math.abs(t.createdAt - targetTx.createdAt) <= 60_000
    );
    groupTxs = nearby.length > 0 ? nearby : candidates;
  }

  if (!groupTxs.some((t) => t.id === targetTx.id)) {
    groupTxs = [...groupTxs, targetTx];
  }

  const inflows = groupTxs.filter((t) => t.type === 'inflow').sort(sortByDateAndOrder);
  const inflowTx = inflows[0] ?? null;
  const dueOutflows = groupTxs.filter((t) => t.type === 'outflow').sort(sortByDateAndOrder);
  const existingIds = Array.from(
    new Set([
      ...(inflowTx ? [inflowTx.id] : []),
      ...dueOutflows.map((t) => t.id),
    ])
  );

  return {
    loanGroupId: targetTx.loanGroupId ?? createTransactionId(),
    inflowTx,
    dueOutflows,
    existingIds,
  };
}
