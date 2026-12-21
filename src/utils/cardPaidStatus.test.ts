import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildMainCashflowIndex,
  isFinanceEntryPaidInMainCashflow,
  isMainCashflowTransactionPaid,
} from './cardPaidStatus';
import { computeIsolatedCreditCardMetrics } from './cardManagement';
import type { FinanceBankTransaction, Transaction, UserCard } from '../types/ledger';

describe('isMainCashflowTransactionPaid', () => {
  const today = '2026-12-21';

  it('returns true for past or today visible outflow transactions even when status is pending', () => {
    const pastTx: Transaction = {
      id: 'tx-past',
      date: '2026-12-15',
      description: 'BPI Due',
      type: 'outflow',
      amount: 2500,
      status: 'pending',
      createdAt: 1,
    };
    const todayTx: Transaction = {
      ...pastTx,
      id: 'tx-today',
      date: '2026-12-21',
    };
    assert.equal(isMainCashflowTransactionPaid(pastTx, today), true);
    assert.equal(isMainCashflowTransactionPaid(todayTx, today), true);
  });

  it('returns false for future pending outflows, missed outflows, inflows, and hidden rows', () => {
    const futurePending: Transaction = {
      id: 'tx-future',
      date: '2027-01-15',
      description: 'Future Bill',
      type: 'outflow',
      amount: 1200,
      status: 'pending',
      createdAt: 1,
    };
    const missedPast: Transaction = {
      ...futurePending,
      id: 'tx-missed',
      date: '2026-12-10',
      status: 'missed',
    };
    const pastInflow: Transaction = {
      ...futurePending,
      id: 'tx-inflow',
      date: '2026-12-10',
      type: 'inflow',
      status: 'confirmed',
    };
    const hiddenPast: Transaction = {
      ...futurePending,
      id: 'tx-hidden',
      date: '2026-12-10',
      status: 'confirmed',
      hidden: true,
    };

    assert.equal(isMainCashflowTransactionPaid(futurePending, today), false);
    assert.equal(isMainCashflowTransactionPaid(missedPast, today), false);
    assert.equal(isMainCashflowTransactionPaid(pastInflow, today), false);
    assert.equal(isMainCashflowTransactionPaid(hiddenPast, today), false);
    assert.equal(
      isMainCashflowTransactionPaid(
        { ...futurePending, date: '2026-12-10', status: 'confirmed' },
        today,
        new Set(['tx-future'])
      ),
      false
    );
  });

  it('returns true when a future outflow is explicitly confirmed in main cashflow', () => {
    const confirmedEarly: Transaction = {
      id: 'tx-early',
      date: '2027-01-15',
      description: 'Paid Early',
      type: 'outflow',
      amount: 3000,
      status: 'confirmed',
      createdAt: 1,
    };
    assert.equal(isMainCashflowTransactionPaid(confirmedEarly, today), true);
  });
});

describe('isFinanceEntryPaidInMainCashflow', () => {
  const today = '2026-12-21';

  it('matches linked main cashflow transactions via linkedCashflowTxId or reverse linkedFinanceTxId', () => {
    const cfPaid: Transaction = {
      id: 'cf-1',
      date: '2026-12-18',
      description: 'Coffee (Due)',
      type: 'outflow',
      amount: 350,
      status: 'pending',
      linkedFinanceTxId: 'fin-1',
      createdAt: 1,
    };
    const cfFuture: Transaction = {
      id: 'cf-2',
      date: '2027-01-18',
      description: 'Shoes (Due)',
      type: 'outflow',
      amount: 4500,
      status: 'pending',
      linkedFinanceTxId: 'fin-2',
      createdAt: 2,
    };
    const index = buildMainCashflowIndex([cfPaid, cfFuture]);

    const finPaidForward: FinanceBankTransaction = {
      id: 'fin-1',
      bankAppId: 'card-1',
      date: '2026-12-01',
      dueDate: '2026-12-18',
      type: 'outflow',
      category: 'Food',
      amount: 350,
      delta: -350,
      linkedCashflowTxId: 'cf-1',
      createdAt: 1,
    };
    const finPaidReverse: FinanceBankTransaction = {
      ...finPaidForward,
      linkedCashflowTxId: undefined,
    };
    const finUnpaid: FinanceBankTransaction = {
      ...finPaidForward,
      id: 'fin-2',
      dueDate: '2027-01-18',
      linkedCashflowTxId: 'cf-2',
    };
    const finIsolated: FinanceBankTransaction = {
      ...finPaidForward,
      id: 'fin-3',
      linkedCashflowTxId: undefined,
    };

    assert.equal(isFinanceEntryPaidInMainCashflow(finPaidForward, index, today), true);
    assert.equal(isFinanceEntryPaidInMainCashflow(finPaidReverse, index, today), true);
    assert.equal(isFinanceEntryPaidInMainCashflow(finUnpaid, index, today), false);
    assert.equal(isFinanceEntryPaidInMainCashflow(finIsolated, index, today), false);
  });
});

describe('computeIsolatedCreditCardMetrics with main Cashflow sync', () => {
  const today = '2026-12-21';
  const card: UserCard = {
    id: 'card-1',
    name: 'My Credit Card',
    kind: 'credit',
    presetId: 'credit-obsidian',
    variantColor: '#121212',
    creditLimit: 20000,
    statementDay: 11,
    dueDay: 20,
    billingCycleEndDay: 10,
    createdAt: 1,
  };

  it('clears Bills and restores Available Credit when linked loan due date in main Cashflow is past or moved upward', () => {
    const financeTxs: FinanceBankTransaction[] = [
      {
        id: 'fin-loan-1',
        bankAppId: card.id,
        date: '2026-12-01',
        dueDate: '2026-12-18',
        type: 'outflow',
        category: 'Cash Loan',
        amount: 5000,
        delta: -5000,
        isCashLoan: true,
        linkedCashflowTxId: 'cf-loan-1',
        createdAt: 1,
      },
      {
        id: 'fin-loan-2',
        bankAppId: card.id,
        date: '2026-12-01',
        dueDate: '2027-01-20',
        type: 'outflow',
        category: 'Cash Loan',
        amount: 5000,
        delta: -5000,
        isCashLoan: true,
        linkedCashflowTxId: 'cf-loan-2',
        createdAt: 2,
      },
    ];
    const cashflowTxs: Transaction[] = [
      {
        id: 'cf-loan-1',
        date: '2026-12-18',
        description: 'Cash Loan (Due 1/2)',
        type: 'outflow',
        amount: 5000,
        status: 'confirmed',
        isLoan: true,
        cardId: card.id,
        linkedFinanceTxId: 'fin-loan-1',
        createdAt: 1,
      },
      {
        id: 'cf-loan-2',
        date: '2027-01-20',
        description: 'Cash Loan (Due 2/2)',
        type: 'outflow',
        amount: 5000,
        status: 'pending',
        isLoan: true,
        cardId: card.id,
        linkedFinanceTxId: 'fin-loan-2',
        createdAt: 2,
      },
    ];

    const metrics = computeIsolatedCreditCardMetrics(card, financeTxs, today, cashflowTxs);
    assert.equal(metrics.billedStatementBalance, 0);
    assert.equal(metrics.unbilledCycleBalance, 5000);
    assert.equal(metrics.unpaidCharges, 5000);
    assert.equal(metrics.availableCredit, 15000);
    assert.equal(metrics.entryStatusMap.get('fin-loan-1'), 'paid');
    assert.equal(metrics.entryStatusMap.get('fin-loan-2'), 'unbilled');
  });

  it('keeps Bills active when linked main Cashflow outflow is marked missed or has no linked cashflow payment', () => {
    const financeTxs: FinanceBankTransaction[] = [
      {
        id: 'fin-missed',
        bankAppId: card.id,
        date: '2026-11-25',
        dueDate: '2026-12-20',
        type: 'outflow',
        category: 'Card Charge',
        amount: 2000,
        delta: -2000,
        linkedCashflowTxId: 'cf-missed',
        createdAt: 1,
      },
      {
        id: 'fin-unlinked',
        bankAppId: card.id,
        date: '2026-11-28',
        dueDate: '2026-12-20',
        type: 'outflow',
        category: 'Card Charge',
        amount: 1000,
        delta: -1000,
        createdAt: 2,
      },
    ];
    const cashflowTxs: Transaction[] = [
      {
        id: 'cf-missed',
        date: '2026-12-20',
        description: 'Missed Card Charge',
        type: 'outflow',
        amount: 2000,
        status: 'missed',
        cardId: card.id,
        linkedFinanceTxId: 'fin-missed',
        createdAt: 1,
      },
    ];

    const metrics = computeIsolatedCreditCardMetrics(card, financeTxs, today, cashflowTxs);
    assert.equal(metrics.billedStatementBalance, 3000);
    assert.equal(metrics.availableCredit, 17000);
    assert.equal(metrics.entryStatusMap.get('fin-missed'), 'billed');
    assert.equal(metrics.entryStatusMap.get('fin-unlinked'), 'billed');
  });
});

