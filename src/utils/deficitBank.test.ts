import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { computeDeficitBankLedger, getAutomatedDeficitGoal } from './deficitBank';
import type { DeficitBankTransaction } from '../types/ledger';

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
  });
});
