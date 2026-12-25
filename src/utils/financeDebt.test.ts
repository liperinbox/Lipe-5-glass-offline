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

  it('sums only unpaid personal loans (with interest) and friend borrowings while excluding regular card swipes, business debt, and paid outflows', () => {
    const financeTransactions: FinanceBankTransaction[] = [
      // Unpaid personal Credit Card Cash Loan (₱3,000 principal + ₱200 interest = ₱3,200) — MUST COUNT
      {
        id: 'fin-personal-loan-unpaid',
        bankAppId: creditCard.id,
        date: '2026-12-12',
        dueDate: '2027-01-20',
        type: 'outflow',
        category: 'Cash Loan',
        amount: 3200,
        delta: -3200,
        principalAmount: 3000,
        interestPct: 6.67,
        isCashLoan: true,
        linkedCashflowTxId: 'cf-personal-loan-unpaid',
        createdAt: 1,
      },
      // Regular non-loan credit card shopping charge — MUST BE EXCLUDED
      {
        id: 'fin-regular-swipe',
        bankAppId: creditCard.id,
        date: '2026-12-14',
        dueDate: '2027-01-20',
        type: 'outflow',
        category: 'Shopping',
        amount: 4500,
        delta: -4500,
        linkedCashflowTxId: 'cf-regular-swipe',
        createdAt: 2,
      },
      // Already paid personal Cash Loan (past date in main Cashflow) — MUST BE EXCLUDED
      {
        id: 'fin-personal-loan-paid',
        bankAppId: creditCard.id,
        date: '2026-11-12',
        dueDate: '2026-12-18',
        type: 'outflow',
        category: 'Cash Loan',
        amount: 1500,
        delta: -1500,
        isCashLoan: true,
        linkedCashflowTxId: 'cf-personal-loan-paid',
        createdAt: 3,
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
        createdAt: 4,
      },
    ];

    const transactions: Transaction[] = [
      // Linked to personal unpaid Cash Loan (with interest)
      {
        id: 'cf-personal-loan-unpaid',
        date: '2027-01-20',
        description: 'Cash Loan (Due +interest)',
        type: 'outflow',
        amount: 3200,
        status: 'pending',
        isLoan: true,
        cardId: creditCard.id,
        linkedFinanceTxId: 'fin-personal-loan-unpaid',
        createdAt: 1,
      },
      // Linked to regular shopping swipe — MUST BE EXCLUDED
      {
        id: 'cf-regular-swipe',
        date: '2027-01-20',
        description: 'Shopping Due',
        type: 'outflow',
        amount: 4500,
        status: 'pending',
        cardId: creditCard.id,
        linkedFinanceTxId: 'fin-regular-swipe',
        createdAt: 2,
      },
      // Linked to already paid personal Cash Loan
      {
        id: 'cf-personal-loan-paid',
        date: '2026-12-18',
        description: 'Cash Loan Paid',
        type: 'outflow',
        amount: 1500,
        status: 'confirmed',
        isLoan: true,
        cardId: creditCard.id,
        linkedFinanceTxId: 'fin-personal-loan-paid',
        createdAt: 3,
      },
      // Linked to business card charge — MUST BE EXCLUDED
      {
        id: 'cf-biz-card',
        date: '2027-01-20',
        description: 'Business Loan Card Due',
        type: 'outflow',
        amount: 10000,
        status: 'pending',
        isLoan: true,
        cardId: creditCard.id,
        businessLoanId: 'biz-1',
        linkedFinanceTxId: 'fin-biz-card',
        createdAt: 4,
      },
      // Friend personal borrowing — unpaid future due (with interest) — MUST COUNT
      {
        id: 'cf-friend-unpaid',
        date: '2027-01-05',
        description: 'Borrowed from Alex (Due 1/1 · +5%)',
        type: 'outflow',
        amount: 2625,
        status: 'pending',
        isLoan: true,
        loanGroupId: 'lg-friend-1',
        loanPrincipalAmount: 2500,
        loanInterestPct: 5,
        sourceKind: 'friend',
        sourceId: 'friend-alex',
        createdAt: 5,
      },
      // Friend personal borrowing — already paid past due (should NOT count)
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
        createdAt: 6,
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
        createdAt: 7,
      },
      // Personal Loan App loan — unpaid future due (with interest) — MUST COUNT
      {
        id: 'cf-gloan-unpaid',
        date: '2027-01-25',
        description: 'GLoan Installment (+2%)',
        type: 'outflow',
        amount: 4300,
        status: 'pending',
        isLoan: true,
        loanInterestPct: 2,
        sourceKind: 'app',
        sourceId: debtApp.id,
        createdAt: 8,
      },
      // Non-loan debt app outflow — MUST BE EXCLUDED
      {
        id: 'cf-gloan-nonloan',
        date: '2027-01-25',
        description: 'GLoan Fee',
        type: 'outflow',
        amount: 500,
        status: 'pending',
        sourceKind: 'app',
        sourceId: debtApp.id,
        createdAt: 9,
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
        createdAt: 10,
      },
      // Regular savings app expense — MUST NOT COUNT
      {
        id: 'cf-regular-bill',
        date: '2027-01-15',
        description: 'Internet Bill',
        type: 'outflow',
        amount: 1699,
        status: 'pending',
        sourceKind: 'app',
        sourceId: savingsApp.id,
        createdAt: 11,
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
    assert.equal(result.loanAppsDebt, 4300);
    assert.equal(result.personalLoansDebt, 7500);
    assert.equal(result.friendsDebt, 2625);
    assert.equal(result.totalDebt, 10125);
  });

  it('never double-counts a personal Cash Loan tagged with a friend or debt app', () => {
    const financeTransactions: FinanceBankTransaction[] = [
      {
        id: 'fin-tagged-friend',
        bankAppId: creditCard.id,
        date: '2026-12-15',
        dueDate: '2027-01-20',
        type: 'outflow',
        category: 'Cash Loan',
        amount: 1850,
        delta: -1850,
        isCashLoan: true,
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
        description: 'Cash Loan for Alex',
        type: 'outflow',
        amount: 1850,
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

    assert.equal(result.cardsDebt, 1850);
    assert.equal(result.personalLoansDebt, 1850);
    assert.equal(result.friendsDebt, 0);
    assert.equal(result.loanAppsDebt, 0);
    assert.equal(result.totalDebt, 1850);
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

