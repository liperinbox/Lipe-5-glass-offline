import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { FinanceBankTransaction, Transaction, UserCard } from '../types/ledger';
import { buildUpcomingRestorations } from './creditRestoration';

const cardA: UserCard = {
  id: 'card-a',
  presetId: 'credit-obsidian',
  kind: 'credit',
  name: 'BPI Platinum',
  variantColor: '#121212',
  creditLimit: 50000,
  statementDay: 10,
  dueDay: 30,
  createdAt: 1,
};

const cardB: UserCard = {
  id: 'card-b',
  presetId: 'credit-sky',
  kind: 'credit',
  name: 'UnionBank Gold',
  variantColor: '#31b5ff',
  creditLimit: 30000,
  statementDay: 5,
  dueDay: 20,
  createdAt: 2,
};

const debitCard: UserCard = {
  id: 'card-debit',
  presetId: 'debit-emerald',
  kind: 'debit',
  name: 'SeaBank Debit',
  variantColor: '#059669',
  createdAt: 3,
};

describe('buildUpcomingRestorations', () => {
  it('groups charges per card and due date, orders nearest first, and restores 100% of all credit limits', () => {
    const financeTransactions: FinanceBankTransaction[] = [
      // Card A: two charges on 2026-05-30 (5000 + 3000 = 8000) and one on 2026-06-30 (12000)
      {
        id: 'ft-1',
        bankAppId: 'card-a',
        date: '2026-05-02',
        type: 'outflow',
        category: 'Card Charge',
        amount: 5000,
        delta: -5000,
        dueDate: '2026-05-30',
        createdAt: 10,
      },
      {
        id: 'ft-2',
        bankAppId: 'card-a',
        date: '2026-05-05',
        type: 'outflow',
        category: 'Card Charge',
        amount: 3000,
        delta: -3000,
        dueDate: '2026-05-30',
        createdAt: 20,
      },
      {
        id: 'ft-3',
        bankAppId: 'card-a',
        date: '2026-05-05',
        type: 'outflow',
        category: 'Cash Loan',
        amount: 12000,
        delta: -12000,
        dueDate: '2026-06-30',
        createdAt: 30,
      },
      // Card B: single charge due 2026-05-20 (6000)
      {
        id: 'ft-4',
        bankAppId: 'card-b',
        date: '2026-05-01',
        type: 'outflow',
        category: 'Card Charge',
        amount: 6000,
        delta: -6000,
        dueDate: '2026-05-20',
        createdAt: 40,
      },
    ];

    const schedule = buildUpcomingRestorations({
      cards: [cardA, cardB, debitCard],
      financeTransactions,
      todayKey: '2026-05-10',
    });

    assert.equal(schedule.totalCreditLimit, 80000);
    assert.equal(schedule.initialTotalAvailable, 54000); // 80k - (20k + 6k)
    assert.equal(schedule.totalRestorable, 26000);
    assert.equal(schedule.fullRestorationDate, '2026-06-30');
    assert.equal(schedule.items.length, 3);

    // 1. May 20 — Card B restores 6,000 (Full)
    assert.equal(schedule.items[0].dueDate, '2026-05-20');
    assert.equal(schedule.items[0].cardId, 'card-b');
    assert.equal(schedule.items[0].restoredAmount, 6000);
    assert.equal(schedule.items[0].isCardFullyRestored, true);
    assert.equal(schedule.items[0].totalAvailableAfter, 60000);

    // 2. May 30 — Card A restores 8,000 (not full yet, 12,000 left)
    assert.equal(schedule.items[1].dueDate, '2026-05-30');
    assert.equal(schedule.items[1].cardId, 'card-a');
    assert.equal(schedule.items[1].restoredAmount, 8000);
    assert.equal(schedule.items[1].isCardFullyRestored, false);
    assert.equal(schedule.items[1].availableAfter, 38000);
    assert.equal(schedule.items[1].totalAvailableAfter, 68000);

    // 3. Jun 30 — Card A restores 12,000 (Full -> total 80,000)
    assert.equal(schedule.items[2].dueDate, '2026-06-30');
    assert.equal(schedule.items[2].cardId, 'card-a');
    assert.equal(schedule.items[2].restoredAmount, 12000);
    assert.equal(schedule.items[2].isCardFullyRestored, true);
    assert.equal(schedule.items[2].availableAfter, 50000);
    assert.equal(schedule.items[2].totalAvailableAfter, 80000);
  });

  it('excludes already paid charges via FIFO payments and confirmed past cashflow rows', () => {
    const financeTransactions: FinanceBankTransaction[] = [
      {
        id: 'ft-paid-cf',
        bankAppId: 'card-a',
        date: '2026-04-01',
        type: 'outflow',
        category: 'Card Charge',
        amount: 4000,
        delta: -4000,
        dueDate: '2026-04-30',
        linkedCashflowTxId: 'tx-cf-paid',
        createdAt: 1,
      },
      {
        id: 'ft-partial',
        bankAppId: 'card-a',
        date: '2026-05-01',
        type: 'outflow',
        category: 'Card Charge',
        amount: 10000,
        delta: -10000,
        dueDate: '2026-05-30',
        createdAt: 2,
      },
      {
        id: 'ft-payment',
        bankAppId: 'card-a',
        date: '2026-05-08',
        type: 'inflow',
        category: 'Card Payment',
        amount: 2500,
        delta: 2500,
        createdAt: 3,
      },
    ];

    const cashflowTransactions: Transaction[] = [
      {
        id: 'tx-cf-paid',
        date: '2026-04-30',
        description: 'BPI Bill',
        type: 'outflow',
        amount: 4000,
        status: 'confirmed',
        linkedFinanceTxId: 'ft-paid-cf',
        createdAt: 1,
      },
    ];

    const schedule = buildUpcomingRestorations({
      cards: [cardA],
      financeTransactions,
      cashflowTransactions,
      todayKey: '2026-05-10',
    });

    assert.equal(schedule.items.length, 1);
    assert.equal(schedule.items[0].dueDate, '2026-05-30');
    assert.equal(schedule.items[0].restoredAmount, 7500);
    assert.equal(schedule.items[0].isCardFullyRestored, true);
  });

  it('restores only the borrowed principal and excludes monthly add-on interest', async () => {
    const { computeIsolatedCreditCardMetrics } = await import('./cardManagement');
    // Borrow 10,000 over 3 terms at 1% monthly interest (100/mo):
    // Payable per month: 3,433.33, 3,433.33, 3,433.34 (total 10,300)
    // Principal per month: 3,333.33, 3,333.33, 3,333.34 (total 10,000)
    const financeTransactions: FinanceBankTransaction[] = [
      {
        id: 'ft-loan-1',
        bankAppId: 'card-a',
        date: '2026-05-01',
        dueDate: '2026-05-30',
        type: 'outflow',
        category: 'Cash Loan',
        amount: 3433.33,
        delta: -3433.33,
        principalAmount: 10000,
        interestPct: 1,
        installmentTerms: 3,
        installmentIndex: 1,
        installmentGroupId: 'grp-1',
        isCashLoan: true,
        createdAt: 1,
      },
      {
        id: 'ft-loan-2',
        bankAppId: 'card-a',
        date: '2026-05-01',
        dueDate: '2026-06-30',
        type: 'outflow',
        category: 'Cash Loan',
        amount: 3433.33,
        delta: -3433.33,
        principalAmount: 10000,
        interestPct: 1,
        installmentTerms: 3,
        installmentIndex: 2,
        installmentGroupId: 'grp-1',
        isCashLoan: true,
        createdAt: 2,
      },
      {
        id: 'ft-loan-3',
        bankAppId: 'card-a',
        date: '2026-05-01',
        dueDate: '2026-07-30',
        type: 'outflow',
        category: 'Cash Loan',
        amount: 3433.34,
        delta: -3433.34,
        principalAmount: 10000,
        interestPct: 1,
        installmentTerms: 3,
        installmentIndex: 3,
        installmentGroupId: 'grp-1',
        isCashLoan: true,
        createdAt: 3,
      },
    ];

    const metrics = computeIsolatedCreditCardMetrics(cardA, financeTransactions, '2026-05-15');
    assert.equal(metrics.unpaidCharges, 10000);
    assert.equal(metrics.availableCredit, 40000);
    // Statement bill still reflects full payable amount (principal + interest)
    assert.equal(metrics.billedStatementBalance, 3433.33);

    const schedule = buildUpcomingRestorations({
      cards: [cardA],
      financeTransactions,
      todayKey: '2026-05-15',
    });

    assert.equal(schedule.initialTotalAvailable, 40000);
    assert.equal(schedule.totalRestorable, 10000);
    assert.deepEqual(
      schedule.items.map((i) => ({ date: i.dueDate, restored: i.restoredAmount, full: i.isCardFullyRestored })),
      [
        { date: '2026-05-30', restored: 3333.33, full: false },
        { date: '2026-06-30', restored: 3333.33, full: false },
        { date: '2026-07-30', restored: 3333.34, full: true },
      ]
    );
    assert.equal(schedule.items[2].availableAfter, 50000);
  });

  it('splits credit/both cards and cash_loan-only cards into two separate restoration pages', async () => {
    const { splitCreditCardsForRestoration } = await import('./creditRestoration');
    const creditOnlyCard: UserCard = { ...cardA, id: 'c-credit', creditUsageMode: 'credit' };
    const bothCard: UserCard = { ...cardA, id: 'c-both', creditUsageMode: 'both' };
    const cashOnlyCard: UserCard = { ...cardB, id: 'c-cash', creditUsageMode: 'cash_loan' };

    const { creditCards, cashLoanCards } = splitCreditCardsForRestoration([
      creditOnlyCard,
      bothCard,
      cashOnlyCard,
      debitCard,
    ]);

    assert.deepEqual(
      creditCards.map((c) => c.id),
      ['c-credit', 'c-both']
    );
    assert.deepEqual(
      cashLoanCards.map((c) => c.id),
      ['c-cash']
    );
  });

  it('merges same-card dues per due day even when a Cash Loan inflow shares linkedFinanceTxId and keeps different cards separate', () => {
    const financeTransactions: FinanceBankTransaction[] = [
      // Card A regular charge due 2026-06-20 (3000)
      {
        id: 'ft-merge-1',
        bankAppId: 'card-a',
        date: '2026-05-12',
        dueDate: '2026-06-20 ',
        type: 'outflow',
        category: 'Card Charge',
        amount: 3000,
        delta: -3000,
        createdAt: 1,
      },
      // Card A cash loan due 2026-06-20 (5000 principal, 5100 payable) with NO linkedCashflowTxId
      // so reverse lookup hits cashflowTransactions where an inflow appears AFTER the outflow
      {
        id: 'ft-merge-loan-1',
        bankAppId: 'card-a',
        date: '2026-05-15',
        dueDate: '2026-06-20',
        type: 'outflow',
        category: 'Cash Loan',
        amount: 5100,
        delta: -5100,
        principalAmount: 5000,
        interestPct: 2,
        installmentTerms: 1,
        installmentIndex: 1,
        isCashLoan: true,
        createdAt: 2,
      },
      // Card B charge also due 2026-06-20 (4000) — must stay a separate row for Card B
      {
        id: 'ft-merge-b1',
        bankAppId: 'card-b',
        date: '2026-05-14',
        dueDate: '2026-06-20',
        type: 'outflow',
        category: 'Card Charge',
        amount: 4000,
        delta: -4000,
        createdAt: 3,
      },
    ];

    const cashflowTransactions: Transaction[] = [
      {
        id: 'cf-loan-out',
        date: '2026-06-20',
        description: 'Cash Loan Due',
        type: 'outflow',
        amount: 5100,
        status: 'pending',
        cardId: 'card-a',
        linkedFinanceTxId: 'ft-merge-loan-1',
        createdAt: 2,
      },
      // Inflow appended AFTER outflow sharing the same linkedFinanceTxId (happening date 2026-05-15)
      {
        id: 'cf-loan-in',
        date: '2026-05-15',
        description: 'Cash Loan Inflow',
        type: 'inflow',
        amount: 5000,
        status: 'confirmed',
        linkedFinanceTxId: 'ft-merge-loan-1',
        createdAt: 3,
      },
    ];

    const schedule = buildUpcomingRestorations({
      cards: [cardA, cardB],
      financeTransactions,
      cashflowTransactions,
      todayKey: '2026-05-20',
    });

    // Exactly 2 rows on 2026-06-20: 1 merged row for Card A (3000 + 5000 = 8000, 2 dues) + 1 row for Card B (4000)
    assert.equal(schedule.items.length, 2);
    assert.equal(schedule.items[0].cardId, 'card-a');
    assert.equal(schedule.items[0].dueDate, '2026-06-20');
    assert.equal(schedule.items[0].restoredAmount, 8000);
    assert.equal(schedule.items[0].chargeCount, 2);
    assert.equal(schedule.items[0].isCardFullyRestored, true);

    assert.equal(schedule.items[1].cardId, 'card-b');
    assert.equal(schedule.items[1].dueDate, '2026-06-20');
    assert.equal(schedule.items[1].restoredAmount, 4000);
    assert.equal(schedule.items[1].chargeCount, 1);
  });
});
