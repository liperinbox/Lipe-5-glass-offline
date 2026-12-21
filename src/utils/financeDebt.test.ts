import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { computeBusinessOnlyDebt, computeFinancePersonalDebt } from './financeDebt';
import type {
  BusinessLoanRecord,
  FinanceBankTransaction,
  Transaction,
  UserApp,
  UserCard,
} from '../types/ledger';

describe('computeFinancePersonalDebt', () => {
  const today = '2026-12-21';

  const creditCard: UserCard = {
    id: 'card-1',
    name: 'BPI Blue',
    kind: 'credit',
    presetId: 'credit-obsidian',
    variantColor: '#121212',
    creditLimit: 50000,
    statementDay: 11,
    dueDay: 20,
    billingCycleEndDay: 10,
    createdAt: 1,
  };

  const debtApp: UserApp = {
    id: 'app-gloan',
    kind: 'debt',
    name: 'GLoan',
    color: '#007DFE',
    creditLimit: 30000,
    dueDay: 25,
    createdAt: 1,
  };

  const savingsApp: UserApp = {
    id: 'app-bpi',
    kind: 'savings',
    name: 'BPI Savings',
    color: '#B91C1C',
    createdAt: 2,
  };

  it('sums unpaid debt from credit cards, friends, and loan apps while excluding business and paid transactions', () => {
    const financeTransactions: FinanceBankTransaction[] = [
      // Unpaid personal credit card charge
      {
        id: 'fin-personal-unpaid',
        bankAppId: creditCard.id,
        date: '2026-12-12',
        dueDate: '2027-01-20',
        type: 'outflow',
        category: 'Shopping',
        amount: 3200,
        delta: -3200,
        linkedCashflowTxId: 'cf-personal-unpaid',
        createdAt: 1,
      },
      // Already paid personal credit card charge (past date in main Cashflow)
      {
        id: 'fin-personal-paid',
        bankAppId: creditCard.id,
        date: '2026-11-12',
        dueDate: '2026-12-18',
        type: 'outflow',
        category: 'Groceries',
        amount: 1500,
        delta: -1500,
        linkedCashflowTxId: 'cf-personal-paid',
        createdAt: 2,
      },
      // Business loan credit card charge — MUST BE EXCLUDED
      {
        id: 'fin-biz-card',
        bankAppId: creditCard.id,
        date: '2026-12-15',
        dueDate: '2027-01-20',
        type: 'outflow',
        category: 'Loan Business',
        amount: 10000,
        delta: -10000,
        businessLoanId: 'biz-1',
        linkedCashflowTxId: 'cf-biz-card',
        createdAt: 3,
      },
    ];

    const transactions: Transaction[] = [
      // Linked to personal unpaid card charge
      {
        id: 'cf-personal-unpaid',
        date: '2027-01-20',
        description: 'Shopping Due',
        type: 'outflow',
        amount: 3200,
        status: 'pending',
        cardId: creditCard.id,
        linkedFinanceTxId: 'fin-personal-unpaid',
        createdAt: 1,
      },
      // Linked to personal paid card charge
      {
        id: 'cf-personal-paid',
        date: '2026-12-18',
        description: 'Groceries Due',
        type: 'outflow',
        amount: 1500,
        status: 'confirmed',
        cardId: creditCard.id,
        linkedFinanceTxId: 'fin-personal-paid',
        createdAt: 2,
      },
      // Linked to business card charge — MUST BE EXCLUDED
      {
        id: 'cf-biz-card',
        date: '2027-01-20',
        description: 'Business Loan Card Due',
        type: 'outflow',
        amount: 10000,
        status: 'pending',
        cardId: creditCard.id,
        businessLoanId: 'biz-1',
        linkedFinanceTxId: 'fin-biz-card',
        createdAt: 3,
      },
      // Friend personal loan — unpaid future due
      {
        id: 'cf-friend-unpaid',
        date: '2027-01-05',
        description: 'Borrowed from Alex (Due 1/1)',
        type: 'outflow',
        amount: 2500,
        status: 'pending',
        isLoan: true,
        loanGroupId: 'lg-friend-1',
        sourceKind: 'friend',
        sourceId: 'friend-alex',
        createdAt: 4,
      },
      // Friend personal loan — already paid past due (should NOT count)
      {
        id: 'cf-friend-paid',
        date: '2026-12-10',
        description: 'Borrowed from Alex (Past)',
        type: 'outflow',
        amount: 1000,
        status: 'confirmed',
        isLoan: true,
        loanGroupId: 'lg-friend-old',
        sourceKind: 'friend',
        sourceId: 'friend-alex',
        createdAt: 5,
      },
      // Friend business loan — MUST BE EXCLUDED
      {
        id: 'cf-friend-biz',
        date: '2027-01-10',
        description: 'Business Friend Loan',
        type: 'outflow',
        amount: 7000,
        status: 'pending',
        isLoan: true,
        loanGroupId: 'lg-biz-friend',
        sourceKind: 'friend',
        sourceId: 'friend-alex',
        businessLoanId: 'biz-2',
        createdAt: 6,
      },
      // Loan App personal debt — unpaid future due
      {
        id: 'cf-gloan-unpaid',
        date: '2027-01-25',
        description: 'GLoan Installment',
        type: 'outflow',
        amount: 4300,
        status: 'pending',
        isLoan: true,
        sourceKind: 'app',
        sourceId: debtApp.id,
        createdAt: 7,
      },
      // Loan App business debt — MUST BE EXCLUDED
      {
        id: 'cf-gloan-biz',
        date: '2027-01-25',
        description: 'GLoan Business',
        type: 'outflow',
        amount: 9000,
        status: 'pending',
        isLoan: true,
        paymentMethodAppId: debtApp.id,
        businessLoanId: 'biz-3',
        createdAt: 8,
      },
      // Regular savings app expense (not a card, friend loan, or loan app) — MUST NOT COUNT
      {
        id: 'cf-regular-bill',
        date: '2027-01-15',
        description: 'Internet Bill',
        type: 'outflow',
        amount: 1699,
        status: 'pending',
        sourceKind: 'app',
        sourceId: savingsApp.id,
        createdAt: 9,
      },
    ];

    const result = computeFinancePersonalDebt({
      cards: [creditCard],
      apps: [debtApp, savingsApp],
      transactions,
      financeTransactions,
      todayKey: today,
    });

    assert.equal(result.cardsDebt, 3200);
    assert.equal(result.friendsDebt, 2500);
    assert.equal(result.loanAppsDebt, 4300);
    assert.equal(result.totalDebt, 10000);
  });

  it('never double-counts a credit card charge tagged with a friend or debt app', () => {
    const financeTransactions: FinanceBankTransaction[] = [
      {
        id: 'fin-tagged-friend',
        bankAppId: creditCard.id,
        date: '2026-12-15',
        dueDate: '2027-01-20',
        type: 'outflow',
        category: 'Card Charge',
        amount: 1800,
        delta: -1800,
        sourceKind: 'friend',
        sourceId: 'friend-alex',
        linkedCashflowTxId: 'cf-tagged-friend',
        createdAt: 1,
      },
    ];

    const transactions: Transaction[] = [
      {
        id: 'cf-tagged-friend',
        date: '2027-01-20',
        description: 'Card Charge for Alex',
        type: 'outflow',
        amount: 1800,
        status: 'pending',
        isLoan: true,
        sourceKind: 'friend',
        sourceId: 'friend-alex',
        cardId: creditCard.id,
        linkedFinanceTxId: 'fin-tagged-friend',
        createdAt: 1,
      },
    ];

    const result = computeFinancePersonalDebt({
      cards: [creditCard],
      apps: [debtApp],
      transactions,
      financeTransactions,
      todayKey: today,
    });

    assert.equal(result.cardsDebt, 1800);
    assert.equal(result.friendsDebt, 0);
    assert.equal(result.loanAppsDebt, 0);
    assert.equal(result.totalDebt, 1800);
  });
});

describe('computeBusinessOnlyDebt', () => {
  const today = '2026-12-21';
  const creditCard: UserCard = {
    id: 'card-1',
    name: 'BPI Blue',
    kind: 'credit',
    presetId: 'credit-obsidian',
    variantColor: '#121212',
    creditLimit: 50000,
    statementDay: 11,
    dueDay: 20,
    billingCycleEndDay: 10,
    createdAt: 1,
  };
  const debtApp: UserApp = {
    id: 'app-gloan',
    kind: 'debt',
    name: 'GLoan',
    color: '#007DFE',
    creditLimit: 30000,
    dueDay: 25,
    createdAt: 1,
  };

  it('counts only unpaid business loan outflows and excludes personal debts and paid business outflows', () => {
    const transactions: Transaction[] = [
      // Unpaid business card outflow
      {
        id: 'bl_cf_out_1_2',
        date: '2027-01-20',
        description: 'Client Loan · BPI Blue (2/2)',
        type: 'outflow',
        amount: 5200,
        status: 'pending',
        cardId: creditCard.id,
        linkedFinanceTxId: 'bl_fin_1_2',
        businessLoanId: 'biz-1',
        businessLoanRole: 'card_outflow',
        createdAt: 1,
      },
      // Paid business card outflow (past date) — excluded
      {
        id: 'bl_cf_out_1_1',
        date: '2026-12-18',
        description: 'Client Loan · BPI Blue (1/2)',
        type: 'outflow',
        amount: 5200,
        status: 'confirmed',
        cardId: creditCard.id,
        linkedFinanceTxId: 'bl_fin_1_1',
        businessLoanId: 'biz-1',
        businessLoanRole: 'card_outflow',
        createdAt: 2,
      },
      // Borrower inflow (not debt) — excluded
      {
        id: 'bl_cf_in_1_2',
        date: '2027-01-19',
        description: 'Client Loan Payment (2/2)',
        type: 'inflow',
        amount: 5500,
        status: 'pending',
        businessLoanId: 'biz-1',
        businessLoanRole: 'borrower_inflow',
        createdAt: 3,
      },
      // Unpaid business debt-app outflow
      {
        id: 'bl_cf_out_2_1',
        date: '2027-01-25',
        description: 'Client Loan 2 · GLoan',
        type: 'outflow',
        amount: 3100,
        status: 'pending',
        paymentMethodAppId: debtApp.id,
        businessLoanId: 'biz-2',
        businessLoanRole: 'card_outflow',
        createdAt: 4,
      },
      // Personal credit card outflow — MUST BE EXCLUDED
      {
        id: 'cf-personal',
        date: '2027-01-20',
        description: 'Personal Purchase',
        type: 'outflow',
        amount: 4000,
        status: 'pending',
        cardId: creditCard.id,
        createdAt: 5,
      },
    ];

    const result = computeBusinessOnlyDebt({
      businessLoans: [],
      businessLoanEnabled: true,
      cards: [creditCard],
      apps: [debtApp],
      transactions,
      financeTransactions: [],
      todayKey: today,
    });

    assert.equal(result.cardsDebt, 5200);
    assert.equal(result.loanAppsDebt, 3100);
    assert.equal(result.totalDebt, 8300);
  });

  it('falls back to saved business loan schedules when business sync is paused', () => {
    const savedLoan: BusinessLoanRecord = {
      id: 'biz-paused-1',
      borrowerFriendId: 'friend-1',
      name: 'Client Paused',
      principalAmount: 6000,
      happeningDate: '2026-12-15',
      fundingSourceKind: 'card',
      fundingSourceId: creditCard.id,
      cardInterestPct: 0,
      profitInterestPct: 5,
      terms: 2,
      createdAt: 1,
      updatedAt: 1,
    };

    const result = computeBusinessOnlyDebt({
      businessLoans: [savedLoan],
      businessLoanEnabled: false,
      cards: [creditCard],
      apps: [debtApp],
      transactions: [],
      financeTransactions: [],
      todayKey: today,
    });

    assert.equal(result.cardsDebt, 6000);
    assert.equal(result.loanAppsDebt, 0);
    assert.equal(result.totalDebt, 6000);
  });
});

