import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  computeDeficitBankLedger,
  getAutomatedDeficitGoal,
  getNearestFutureDeficitPoint,
  syncDeficitBankTransactions,
} from './deficitBank';
import { computeCurrentOnHandBalance } from './calculator';
import { EMPTY_LEDGER_STATE } from './storage';
import type { BalancePoint, DeficitBankTransaction, LedgerState } from '../types/ledger';

describe('getAutomatedDeficitGoal', () => {
  it('returns absolute value when lowest point is negative', () => {
    assert.equal(
      getAutomatedDeficitGoal({
        balance: -14520.5,
        date: '2026-06-15',
        label: 'Rent',
      }),
      14520.5
    );
  });

  it('returns 0 when lowest point is non-negative or missing', () => {
    assert.equal(getAutomatedDeficitGoal(null), 0);
    assert.equal(getAutomatedDeficitGoal(undefined), 0);
    assert.equal(
      getAutomatedDeficitGoal({
        balance: 0,
        date: '2026-06-15',
        label: 'Start',
      }),
      0
    );
    assert.equal(
      getAutomatedDeficitGoal({
        balance: 3500,
        date: '2026-06-15',
        label: 'Safe',
      }),
      0
    );
  });
});

describe('computeDeficitBankLedger', () => {
  it('sorts chronologically, computes running balance, and tracks goal progress', () => {
    const entries: DeficitBankTransaction[] = [
      {
        id: 'tx-2',
        date: '2026-05-10',
        type: 'outflow',
        amount: 500,
        description: 'Emergency pull',
        createdAt: 200,
      },
      {
        id: 'tx-1',
        date: '2026-05-02',
        type: 'inflow',
        amount: 3000,
        description: 'Payday stash',
        createdAt: 100,
      },
      {
        id: 'tx-3',
        date: '2026-05-15',
        type: 'inflow',
        amount: 2500,
        description: 'Side gig',
        createdAt: 300,
      },
    ];

    const summary = computeDeficitBankLedger(entries, 10000);
    assert.equal(summary.currentBalance, 5000);
    assert.equal(summary.totalDeposited, 5500);
    assert.equal(summary.totalWithdrawn, 500);
    assert.equal(summary.goalAmount, 10000);
    assert.equal(summary.remainingToGoal, 5000);
    assert.equal(summary.excessOverGoal, 0);
    assert.equal(summary.progressPct, 50);
    assert.equal(summary.isGoalMet, false);
    assert.deepEqual(
      summary.rows.map((r) => [r.id, r.runningBalance]),
      [
        ['tx-1', 3000],
        ['tx-2', 2500],
        ['tx-3', 5000],
      ]
    );
    assert.deepEqual(
      summary.rowsNewestFirst.map((r) => r.id),
      ['tx-3', 'tx-2', 'tx-1']
    );
  });

  it('caps progress at 100% and computes buffer when savings exceed deficit goal', () => {
    const entries: DeficitBankTransaction[] = [
      {
        id: 'tx-a',
        date: '2026-05-01',
        type: 'inflow',
        amount: 6500,
        description: 'Bonus',
        createdAt: 1,
      },
    ];

    const summary = computeDeficitBankLedger(entries, 5000);
    assert.equal(summary.isGoalMet, true);
    assert.equal(summary.progressPct, 100);
    assert.equal(summary.remainingToGoal, 0);
    assert.equal(summary.excessOverGoal, 1500);
    assert.equal(summary.leftTubePct, 100);
    assert.equal(summary.rightTubePct, 0);
    assert.equal(summary.streamsMeet, false);
  });

  it('combines Deficit Bank savings (left) and Business Profit (right) below 100% goal', () => {
    const entries: DeficitBankTransaction[] = [
      {
        id: 'tx-save',
        date: '2026-05-01',
        type: 'inflow',
        amount: 3000,
        description: 'Reserve',
        createdAt: 1,
      },
    ];

    const summary = computeDeficitBankLedger(entries, 10000, 2500);
    assert.equal(summary.currentBalance, 3000);
    assert.equal(summary.businessProfit, 2500);
    assert.equal(summary.combinedCoverage, 5500);
    assert.equal(summary.remainingToGoal, 4500);
    assert.equal(summary.excessOverGoal, 0);
    assert.equal(summary.progressPct, 55);
    assert.equal(summary.leftTubePct, 30);
    assert.equal(summary.rightTubePct, 25);
    assert.equal(summary.isGoalMet, false);
    assert.equal(summary.streamsMeet, false);
  });

  it('meets cleanly with proportional shares when savings + business profit exceed 100% of goal', () => {
    const entries: DeficitBankTransaction[] = [
      {
        id: 'tx-save',
        date: '2026-05-01',
        type: 'inflow',
        amount: 9000,
        description: 'Reserve',
        createdAt: 1,
      },
    ];

    // Combined 15,000 vs 10,000 goal -> 60% left, 40% right, +5,000 buffer
    const summary = computeDeficitBankLedger(entries, 10000, 6000);
    assert.equal(summary.combinedCoverage, 15000);
    assert.equal(summary.remainingToGoal, 0);
    assert.equal(summary.excessOverGoal, 5000);
    assert.equal(summary.progressPct, 100);
    assert.equal(summary.leftTubePct, 60);
    assert.equal(summary.rightTubePct, 40);
    assert.equal(summary.isGoalMet, true);
    assert.equal(summary.streamsMeet, true);
  });

  it('clamps negative business profit to 0% tube width while preserving actual profit value', () => {
    const entries: DeficitBankTransaction[] = [
      {
        id: 'tx-save',
        date: '2026-05-01',
        type: 'inflow',
        amount: 4000,
        description: 'Reserve',
        createdAt: 1,
      },
    ];

    const summary = computeDeficitBankLedger(entries, 10000, -1200);
    assert.equal(summary.businessProfit, -1200);
    assert.equal(summary.positiveBusinessProfitContribution, 0);
    assert.equal(summary.combinedCoverage, 4000);
    assert.equal(summary.leftTubePct, 40);
    assert.equal(summary.rightTubePct, 0);
    assert.equal(summary.progressPct, 40);
    assert.equal(summary.streamsMeet, false);
  });
});

describe('getNearestFutureDeficitPoint', () => {
  it('picks the earliest upcoming negative balance date strictly after todayKey', () => {
    const points: Array<Pick<BalancePoint, 'date' | 'balance' | 'label' | 'transactionId'>> = [
      { date: '2026-03-15', balance: -500, label: 'Past deficit' },
      { date: '2026-04-01', balance: -200, label: 'Today deficit' },
      { date: '2026-05-20', balance: -14000, label: 'Peak deficit' },
      { date: '2026-04-10', balance: -1200, label: 'First future deficit' },
      { date: '2026-04-15', balance: 4000, label: 'Salary' },
    ];
    const nearest = getNearestFutureDeficitPoint(points, '2026-04-01');
    assert.ok(nearest);
    assert.equal(nearest.date, '2026-04-10');
    assert.equal(nearest.balance, -1200);
  });

  it('returns null when there are no future negative balance points', () => {
    const points: Array<Pick<BalancePoint, 'date' | 'balance' | 'label' | 'transactionId'>> = [
      { date: '2026-03-15', balance: -500, label: 'Past' },
      { date: '2026-04-10', balance: 0, label: 'Zero' },
      { date: '2026-05-01', balance: 2500, label: 'Safe' },
    ];
    assert.equal(getNearestFutureDeficitPoint(points, '2026-04-01'), null);
  });
});

describe('syncDeficitBankTransactions', () => {
  const baseState: LedgerState = {
    ...EMPTY_LEDGER_STATE,
    rootMonth: '2026-12',
    rootDate: '2026-12-01',
    rootBalance: 1000,
    startingDates: { '2026-12': '2026-12-01' },
    transactions: [
      {
        id: 'tx_salary',
        date: '2026-12-05',
        description: 'Salary',
        type: 'inflow',
        amount: 5000,
        status: 'confirmed',
        createdAt: 100,
      },
    ],
    deficitBankTransactions: [
      {
        id: 'db_dep_1',
        date: '2026-12-06',
        type: 'inflow',
        amount: 2000,
        description: 'Saved stash',
        createdAt: 200,
      },
      {
        id: 'db_wd_1',
        date: '2026-12-10',
        type: 'outflow',
        amount: 750,
        description: 'Pulled for bills',
        createdAt: 300,
      },
    ],
  };

  it('adds Deficit Bank withdrawals as Cashflow inflows on their exact date and increases main savings while keeping deposits isolated', () => {
    const synced = syncDeficitBankTransactions(baseState, '2026-12-15');
    const syncedWithdrawals = synced.transactions.filter((t) => Boolean(t.deficitBankTxId));
    assert.equal(syncedWithdrawals.length, 1);

    const row = syncedWithdrawals[0];
    assert.equal(row.id, 'db_cf_db_wd_1');
    assert.equal(row.date, '2026-12-10');
    assert.equal(row.type, 'inflow');
    assert.equal(row.amount, 750);
    assert.equal(row.description, 'Pulled for bills');
    assert.equal(row.status, 'confirmed');
    assert.equal(row.deficitBankTxId, 'db_wd_1');

    // Main savings = 1000 (root) + 5000 (salary) + 750 (deficit bank withdrawal) = 6750
    // Deposit of 2000 stays isolated in Deficit Bank
    assert.equal(computeCurrentOnHandBalance(synced, '2026-12-15'), 6750);
  });

  it('updates and deletes the synced Cashflow row when the withdrawal changes or is deleted in Deficit Bank', () => {
    const synced = syncDeficitBankTransactions(baseState, '2026-12-15');

    // Edit withdrawal date & amount (future date -> pending)
    const edited = syncDeficitBankTransactions(
      {
        ...synced,
        deficitBankTransactions: (synced.deficitBankTransactions ?? []).map((item) =>
          item.id === 'db_wd_1'
            ? { ...item, date: '2026-12-20', amount: 1200, description: 'Scheduled pull' }
            : item
        ),
      },
      '2026-12-15'
    );
    const updatedRow = edited.transactions.find((t) => t.deficitBankTxId === 'db_wd_1');
    assert.ok(updatedRow);
    assert.equal(updatedRow.date, '2026-12-20');
    assert.equal(updatedRow.amount, 1200);
    assert.equal(updatedRow.status, 'pending');
    assert.equal(updatedRow.description, 'Scheduled pull');
    // Future withdrawal does not inflate current on-hand balance until its date arrives
    assert.equal(computeCurrentOnHandBalance(edited, '2026-12-15'), 6000);
    assert.equal(computeCurrentOnHandBalance(edited, '2026-12-20'), 7200);

    // Delete withdrawal from Deficit Bank -> removes row from main Cashflow and restores savings
    const afterDelete = syncDeficitBankTransactions(
      {
        ...edited,
        deficitBankTransactions: (edited.deficitBankTransactions ?? []).filter(
          (item) => item.id !== 'db_wd_1'
        ),
      },
      '2026-12-20'
    );
    assert.equal(
      afterDelete.transactions.filter((t) => Boolean(t.deficitBankTxId)).length,
      0
    );
    assert.equal(computeCurrentOnHandBalance(afterDelete, '2026-12-20'), 6000);
  });
});


