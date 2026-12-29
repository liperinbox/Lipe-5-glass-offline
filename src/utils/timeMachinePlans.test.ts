import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DeficitBankTransaction,
  FinanceBankTransaction,
  LedgerState,
  Transaction,
  UserCard,
  UserFriend,
} from '../types/ledger';
import { EMPTY_LEDGER_STATE, sanitizeLedgerState } from './storage';
import {
  applyTimeMachinePlan,
  buildPlanPreviewItems,
  extractTimeMachinePlanFromDiff,
  revertTimeMachinePlan,
} from './timeMachinePlans';

function makeBaseState(overrides: Partial<LedgerState> = {}): LedgerState {
  const card: UserCard = {
    id: 'card-bdo',
    presetId: 'credit-sky',
    name: 'BDO Visa',
    kind: 'credit',
    variantColor: '#31b5ff',
    creditLimit: 50000,
    statementDay: 15,
    dueDay: 5,
    defaultMonthlyInterestPct: 2.5,
    createdAt: 1000,
  };
  const friend: UserFriend = {
    id: 'friend-alex',
    name: 'Alex',
    logoId: 'human-1',
    color: '#31b5ff',
    createdAt: 1000,
  };
  const existingTx: Transaction = {
    id: 'tx-rent',
    date: '2026-05-15',
    type: 'outflow',
    amount: 8000,
    description: 'Apartment Rent',
    status: 'pending',
    createdAt: 1000,
  };

  return {
    ...EMPTY_LEDGER_STATE,
    rootMonth: '2026-05',
    rootDate: '2026-05-01',
    rootBalance: 15000,
    cards: [card],
    friends: [friend],
    transactions: [existingTx],
    ...overrides,
  };
}

test('extractTimeMachinePlanFromDiff logs adding a transaction and apply/revert normalizes status by real-time date', () => {
  const realtimeToday = '2026-05-01';
  const timeMachineDate = '2026-08-01';
  const base = makeBaseState();

  // In Time Machine (Aug 1), adding a July 10 transaction might be marked confirmed in simulation
  const simulatedTx: Transaction = {
    id: 'tx-bonus',
    date: '2026-07-10',
    type: 'inflow',
    amount: 12000,
    description: 'Mid-Year Bonus',
    status: 'confirmed',
    createdAt: 2000,
  };
  const sandboxNext: LedgerState = {
    ...base,
    transactions: [...base.transactions, simulatedTx],
  };

  const plan = extractTimeMachinePlanFromDiff(base, sandboxNext, timeMachineDate);
  assert.ok(plan, 'Plan should be extracted for added transaction');
  assert.equal(plan.actionType, 'add_tx');
  assert.equal(plan.date, '2026-07-10');
  assert.equal(plan.timeMachineDate, timeMachineDate);
  assert.equal(plan.amount, 12000);
  assert.equal(plan.activated, false);
  assert.match(plan.description, /Mid-Year Bonus/);

  const stateWithLoggedPlan: LedgerState = {
    ...base,
    timeMachinePlans: [plan],
  };

  // Real-time ledger does not contain tx-bonus before activation
  assert.equal(stateWithLoggedPlan.transactions.some((t) => t.id === 'tx-bonus'), false);

  // Activate plan in real time (May 1) -> July 10 transaction must normalize to 'pending'
  const activated = applyTimeMachinePlan(stateWithLoggedPlan, plan, realtimeToday);
  const liveBonus = activated.transactions.find((t) => t.id === 'tx-bonus');
  assert.ok(liveBonus, 'Activated plan should insert transaction into real-time ledger');
  assert.equal(liveBonus.date, '2026-07-10');
  assert.equal(liveBonus.status, 'pending');
  assert.equal(activated.timeMachinePlans?.[0]?.activated, true);

  // Revert plan -> tx-bonus removed cleanly
  const reverted = revertTimeMachinePlan(activated, activated.timeMachinePlans![0], realtimeToday);
  assert.equal(reverted.transactions.some((t) => t.id === 'tx-bonus'), false);
  assert.equal(reverted.timeMachinePlans?.[0]?.activated, false);
});

test('editing and deleting transactions in Time Machine can be activated and cleanly reverted', () => {
  const realtimeToday = '2026-05-01';
  const base = makeBaseState();

  // Edit rent from 8000 on May 15 to 9500 on May 20
  const editedSandbox: LedgerState = {
    ...base,
    transactions: base.transactions.map((t) =>
      t.id === 'tx-rent' ? { ...t, amount: 9500, date: '2026-05-20' } : t
    ),
  };

  const editPlan = extractTimeMachinePlanFromDiff(base, editedSandbox, '2026-06-01');
  assert.ok(editPlan);
  assert.equal(editPlan.actionType, 'edit_tx');
  assert.equal(editPlan.date, '2026-05-20');
  assert.equal(editPlan.amount, 9500);

  const appliedEdit = applyTimeMachinePlan(
    { ...base, timeMachinePlans: [editPlan] },
    editPlan,
    realtimeToday
  );
  const updatedRent = appliedEdit.transactions.find((t) => t.id === 'tx-rent');
  assert.equal(updatedRent?.amount, 9500);
  assert.equal(updatedRent?.date, '2026-05-20');

  const revertedEdit = revertTimeMachinePlan(
    appliedEdit,
    appliedEdit.timeMachinePlans![0],
    realtimeToday
  );
  const restoredRent = revertedEdit.transactions.find((t) => t.id === 'tx-rent');
  assert.equal(restoredRent?.amount, 8000);
  assert.equal(restoredRent?.date, '2026-05-15');

  // Delete rent
  const deletedSandbox: LedgerState = {
    ...base,
    transactions: [],
  };
  const deletePlan = extractTimeMachinePlanFromDiff(base, deletedSandbox, '2026-06-01');
  assert.ok(deletePlan);
  assert.equal(deletePlan.actionType, 'delete_tx');

  const appliedDelete = applyTimeMachinePlan(
    { ...base, timeMachinePlans: [deletePlan] },
    deletePlan,
    realtimeToday
  );
  assert.equal(appliedDelete.transactions.length, 0);

  const revertedDelete = revertTimeMachinePlan(
    appliedDelete,
    appliedDelete.timeMachinePlans![0],
    realtimeToday
  );
  assert.equal(revertedDelete.transactions.length, 1);
  assert.equal(revertedDelete.transactions[0].id, 'tx-rent');
});

test('logs credit card cash loan and friend loan plans with itemized preview entries', () => {
  const base = makeBaseState();

  // Credit card cash loan
  const cardFinTx: FinanceBankTransaction = {
    id: 'fin-1',
    bankAppId: 'card-bdo',
    date: '2026-05-18',
    type: 'outflow',
    amount: 5125,
    delta: -5125,
    principalAmount: 5000,
    interestPct: 2.5,
    installmentTerms: 1,
    isCashLoan: true,
    dueDate: '2026-06-05',
    category: 'Cash Loan',
    note: 'deficit of May 20, 2026',
    createdAt: 3000,
  };
  const cardInflowTx: Transaction = {
    id: 'tx-card-inflow',
    date: '2026-05-18',
    type: 'inflow',
    amount: 5000,
    description: 'deficit of May 20, 2026',
    status: 'pending',
    cardId: 'card-bdo',
    isLoan: true,
    createdAt: 3000,
  };
  const cardDueTx: Transaction = {
    id: 'tx-card-due',
    date: '2026-06-05',
    type: 'outflow',
    amount: 5125,
    description: 'BDO Visa — deficit of May 20, 2026',
    status: 'pending',
    cardId: 'card-bdo',
    isLoan: true,
    createdAt: 3001,
  };

  const cardSandbox: LedgerState = {
    ...base,
    financeTransactions: [cardFinTx],
    transactions: [...base.transactions, cardInflowTx, cardDueTx],
  };

  const cardPlan = extractTimeMachinePlanFromDiff(base, cardSandbox, '2026-06-10');
  assert.ok(cardPlan);
  assert.equal(cardPlan.actionType, 'add_loan');
  assert.equal(cardPlan.date, '2026-05-18');
  assert.equal(cardPlan.amount, 5000);
  assert.match(cardPlan.actionLabel, /BDO Visa/);

  const previewItems = buildPlanPreviewItems(cardPlan);
  assert.ok(previewItems.length >= 2, 'Preview should include card and cashflow entries');

  // Activate on May 18 -> May 18 inflow becomes confirmed, June 5 due stays pending
  const liveAfterCard = applyTimeMachinePlan(
    { ...base, timeMachinePlans: [cardPlan] },
    cardPlan,
    '2026-05-18'
  );
  assert.equal(liveAfterCard.financeTransactions?.length, 1);
  assert.equal(
    liveAfterCard.transactions.find((t) => t.id === 'tx-card-inflow')?.status,
    'confirmed'
  );
  assert.equal(
    liveAfterCard.transactions.find((t) => t.id === 'tx-card-due')?.status,
    'pending'
  );

  // Friend loan
  const friendInflow: Transaction = {
    id: 'tx-friend-in',
    date: '2026-05-19',
    type: 'inflow',
    amount: 3000,
    description: 'deficit of May 20, 2026',
    status: 'pending',
    isLoan: true,
    loanGroupId: 'lg-1',
    sourceKind: 'friend',
    sourceId: 'friend-alex',
    createdAt: 4000,
  };
  const friendOutflow: Transaction = {
    id: 'tx-friend-out',
    date: '2026-06-19',
    type: 'outflow',
    amount: 3000,
    description: 'Repay Alex',
    status: 'pending',
    isLoan: true,
    loanGroupId: 'lg-1',
    sourceKind: 'friend',
    sourceId: 'friend-alex',
    createdAt: 4001,
  };
  const friendPlan = extractTimeMachinePlanFromDiff(
    base,
    { ...base, transactions: [...base.transactions, friendInflow, friendOutflow] },
    '2026-06-10'
  );
  assert.ok(friendPlan);
  assert.equal(friendPlan.actionType, 'add_loan');
  assert.match(friendPlan.actionLabel, /Alex/);
  assert.equal(friendPlan.amount, 3000);
});

test('logs Deficit Bank withdrawal and preserves timeMachinePlans through sanitizeLedgerState', () => {
  const base = makeBaseState();
  const dbEntry: DeficitBankTransaction = {
    id: 'db-w1',
    date: '2026-05-22',
    type: 'outflow',
    amount: 4000,
    description: 'Cover bill',
    createdAt: 5000,
  };
  const syncedRow: Transaction = {
    id: 'tx-db-w1',
    date: '2026-05-22',
    type: 'inflow',
    amount: 4000,
    description: 'Deficit Bank Withdrawal — Cover bill',
    status: 'pending',
    deficitBankTxId: 'db-w1',
    createdAt: 5000,
  };

  const plan = extractTimeMachinePlanFromDiff(
    base,
    {
      ...base,
      deficitBankTransactions: [dbEntry],
      transactions: [...base.transactions, syncedRow],
    },
    '2026-06-01'
  );
  assert.ok(plan);
  assert.equal(plan.actionType, 'deficit_bank');
  assert.equal(plan.amount, 4000);
  assert.equal(plan.date, '2026-05-22');

  const sanitized = sanitizeLedgerState({
    ...base,
    timeMachinePlans: [plan],
  });
  assert.equal(sanitized.timeMachinePlans?.length, 1);
  assert.equal(sanitized.timeMachinePlans?.[0]?.id, plan.id);
  assert.equal(sanitized.timeMachinePlans?.[0]?.activated, false);
});
