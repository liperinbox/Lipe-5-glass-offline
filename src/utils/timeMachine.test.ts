import assert from 'node:assert/strict';
import { LedgerState } from '../types/ledger';
import { EMPTY_LEDGER_STATE } from './storage';
import { computeCurrentOnHandBalance } from './calculator';
import { computeIsolatedCreditCardMetrics } from './cardManagement';
import { computeFinancePersonalDebt } from './financeDebt';
import { projectStateForTimeMachine } from './timeMachine';

const baseState: LedgerState = {
  ...EMPTY_LEDGER_STATE,
  rootMonth: '2026-12',
  rootDate: '2026-12-01',
  rootBalance: 10000,
  cards: [
    {
      id: 'cc-1',
      presetId: 'credit-obsidian',
      kind: 'credit',
      name: 'Obsidian',
      variantColor: '#121212',
      creditLimit: 50000,
      statementDay: 11,
      dueDay: 28,
      createdAt: 1,
    },
  ],
  transactions: [
    {
      id: 'tx-past-salary',
      date: '2026-12-15',
      description: 'Salary',
      type: 'inflow',
      amount: 20000,
      status: 'confirmed',
      createdAt: 10,
    },
    {
      id: 'tx-past-rent',
      date: '2026-12-20',
      description: 'Rent',
      type: 'outflow',
      amount: 8000,
      status: 'confirmed',
      createdAt: 20,
    },
    {
      id: 'tx-future-cc-due',
      date: '2027-01-28',
      description: 'Obsidian Cash Loan',
      type: 'outflow',
      amount: 5000,
      status: 'pending',
      isLoan: true,
      cardId: 'cc-1',
      linkedFinanceTxId: 'fin-cc-1',
      createdAt: 30,
    },
  ],
  financeTransactions: [
    {
      id: 'fin-cc-1',
      bankAppId: 'cc-1',
      date: '2026-12-22',
      dueDate: '2027-01-28',
      type: 'outflow',
      category: 'Cash Loan',
      amount: 5000,
      delta: -5000,
      isCashLoan: true,
      linkedCashflowTxId: 'tx-future-cc-due',
      createdAt: 30,
    },
  ],
  deficitBankTransactions: [
    {
      id: 'db-1',
      date: '2026-12-10',
      type: 'inflow',
      amount: 1000,
      description: 'Saved 1',
      createdAt: 1,
    },
    {
      id: 'db-2',
      date: '2026-12-24',
      type: 'inflow',
      amount: 2500,
      description: 'Saved 2',
      createdAt: 2,
    },
  ],
};

const REALTIME_TODAY = '2026-12-26';

// 1. Realtime returns state unchanged
assert.equal(projectStateForTimeMachine(baseState, null, REALTIME_TODAY), baseState);
assert.equal(projectStateForTimeMachine(baseState, REALTIME_TODAY, REALTIME_TODAY), baseState);

// 2. Traveling to the PAST (2026-12-16):
// - Dec 15 salary (+20k) is included, Dec 20 rent (-8k) is pending (excluded from balance)
// - Dec 22 credit card loan hasn't happened yet -> full 50k credit limit & 0 personal debt!
// - Dec 24 deficit bank deposit hasn't happened yet -> only Dec 10 entry remains
{
  const pastDate = '2026-12-16';
  const projected = projectStateForTimeMachine(baseState, pastDate, REALTIME_TODAY);

  assert.equal(computeCurrentOnHandBalance(projected, pastDate), 30000);
  const rent = projected.transactions.find((t) => t.id === 'tx-past-rent')!;
  assert.equal(rent.status, 'pending');

  const ccMetrics = computeIsolatedCreditCardMetrics(
    projected.cards![0],
    projected.financeTransactions!,
    pastDate,
    projected.transactions
  );
  assert.equal(ccMetrics.availableCredit, 50000);

  const debt = computeFinancePersonalDebt({
    cards: projected.cards!,
    apps: [],
    transactions: projected.transactions,
    financeTransactions: projected.financeTransactions!,
    todayKey: pastDate,
  });
  assert.equal(debt.totalDebt, 0);

  assert.equal(projected.deficitBankTransactions?.length, 1);
  assert.equal(projected.deficitBankTransactions?.[0].amount, 1000);
}

// 3. Traveling to the FUTURE (2027-02-05):
// - Jan 28 credit card due outflow (-5k) is now confirmed/paid!
// - Balance reflects 10k + 20k - 8k - 5k = 17k
// - Credit card available credit is restored to 50k and personal debt drops to 0!
{
  const futureDate = '2027-02-05';
  const projected = projectStateForTimeMachine(baseState, futureDate, REALTIME_TODAY);

  assert.equal(computeCurrentOnHandBalance(projected, futureDate), 17000);
  const ccDue = projected.transactions.find((t) => t.id === 'tx-future-cc-due')!;
  assert.equal(ccDue.status, 'confirmed');

  const ccMetrics = computeIsolatedCreditCardMetrics(
    projected.cards![0],
    projected.financeTransactions!,
    futureDate,
    projected.transactions
  );
  assert.equal(ccMetrics.availableCredit, 50000);

  const debt = computeFinancePersonalDebt({
    cards: projected.cards!,
    apps: [],
    transactions: projected.transactions,
    financeTransactions: projected.financeTransactions!,
    todayKey: futureDate,
  });
  assert.equal(debt.totalDebt, 0);
}

// 4. Real state is never mutated
assert.equal(baseState.transactions.find((t) => t.id === 'tx-past-rent')?.status, 'confirmed');
assert.equal(baseState.transactions.find((t) => t.id === 'tx-future-cc-due')?.status, 'pending');

console.log('timeMachine tests passed');
