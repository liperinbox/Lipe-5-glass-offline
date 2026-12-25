import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  BusinessLoanRecord,
  FinanceBankTransaction,
  SellBusinessRecord,
  Transaction,
  UserApp,
  UserCard,
  UserFriend,
} from '../types/ledger';
import {
  buildBusinessCreditLoans,
  buildCardLoans,
  buildFriendLoans,
  buildUpcomingRepayments,
} from './financeLoans';

const CARD_A: UserCard = {
  id: 'card_1',
  presetId: 'credit-obsidian',
  kind: 'credit',
  name: 'Obsidian Card',
  variantColor: '#121212',
  creditLimit: 50000,
  statementDay: 11,
  billingCycleEndDay: 10,
  dueDay: 25,
  createdAt: 1,
};

const BANK_A: UserApp = {
  id: 'bank_1',
  kind: 'savings',
  name: 'BPI Savings',
  color: '#31b5ff',
  createdAt: 1,
};

const FRIEND_A: UserFriend = {
  id: 'friend_1',
  name: 'Alex',
  logoId: 'human-01',
  color: '#31b5ff',
  createdAt: 1,
};

describe('buildCardLoans', () => {
  it('groups multi-month Finance Cash Loans, ignores normal swipes, and attaches finance editRef', () => {
    const financeTransactions: FinanceBankTransaction[] = [
      // Normal non-loan card charge (should be excluded)
      {
        id: 'fin_swipe_1',
        bankAppId: CARD_A.id,
        date: '2026-10-05',
        dueDate: '2026-10-25',
        type: 'outflow',
        category: 'Groceries',
        amount: 1200,
        delta: -1200,
        createdAt: 10,
      },
      // 3-month Cash Loan (1 paid, 2 remaining)
      {
        id: 'fin_loan_1',
        bankAppId: CARD_A.id,
        date: '2026-11-01',
        dueDate: '2026-11-25',
        type: 'outflow',
        category: 'Cash Loan',
        note: 'Emergency Cash (1/3 · +1%)',
        amount: 3100,
        delta: -3100,
        principalAmount: 9000,
        installmentGroupId: 'grp_1',
        installmentIndex: 1,
        installmentTerms: 3,
        interestPct: 1,
        isCashLoan: true,
        cashLoanDepositBankId: BANK_A.id,
        linkedCashflowTxId: 'cf_due_1',
        cashLoanInflowTxId: 'cf_in_1',
        createdAt: 20,
      },
      {
        id: 'fin_loan_2',
        bankAppId: CARD_A.id,
        date: '2026-11-01',
        dueDate: '2026-12-25',
        type: 'outflow',
        category: 'Cash Loan',
        note: 'Emergency Cash (2/3 · +1%)',
        amount: 3100,
        delta: -3100,
        principalAmount: 9000,
        installmentGroupId: 'grp_1',
        installmentIndex: 2,
        installmentTerms: 3,
        interestPct: 1,
        isCashLoan: true,
        cashLoanDepositBankId: BANK_A.id,
        linkedCashflowTxId: 'cf_due_2',
        cashLoanInflowTxId: 'cf_in_1',
        createdAt: 21,
      },
      {
        id: 'fin_loan_3',
        bankAppId: CARD_A.id,
        date: '2026-11-01',
        dueDate: '2027-01-25',
        type: 'outflow',
        category: 'Cash Loan',
        note: 'Emergency Cash (3/3 · +1%)',
        amount: 3100,
        delta: -3100,
        principalAmount: 9000,
        installmentGroupId: 'grp_1',
        installmentIndex: 3,
        installmentTerms: 3,
        interestPct: 1,
        isCashLoan: true,
        cashLoanDepositBankId: BANK_A.id,
        linkedCashflowTxId: 'cf_due_3',
        cashLoanInflowTxId: 'cf_in_1',
        createdAt: 22,
      },
    ];

    const transactions: Transaction[] = [
      {
        id: 'cf_in_1',
        date: '2026-11-01',
        description: 'Emergency Cash',
        type: 'inflow',
        amount: 9000,
        status: 'confirmed',
        isLoan: true,
        loanGroupId: 'grp_1',
        linkedFinanceTxId: 'fin_loan_1',
        createdAt: 20,
      },
      {
        id: 'cf_due_1',
        date: '2026-11-25',
        description: 'Emergency Cash (Due 1/3)',
        type: 'outflow',
        amount: 3100,
        status: 'confirmed',
        cardId: CARD_A.id,
        isLoan: true,
        loanGroupId: 'grp_1',
        linkedFinanceTxId: 'fin_loan_1',
        createdAt: 20,
      },
      {
        id: 'cf_due_2',
        date: '2026-12-25',
        description: 'Emergency Cash (Due 2/3)',
        type: 'outflow',
        amount: 3100,
        status: 'pending',
        cardId: CARD_A.id,
        isLoan: true,
        loanGroupId: 'grp_1',
        linkedFinanceTxId: 'fin_loan_2',
        createdAt: 21,
      },
      {
        id: 'cf_due_3',
        date: '2027-01-25',
        description: 'Emergency Cash (Due 3/3)',
        type: 'outflow',
        amount: 3100,
        status: 'pending',
        cardId: CARD_A.id,
        isLoan: true,
        loanGroupId: 'grp_1',
        linkedFinanceTxId: 'fin_loan_3',
        createdAt: 22,
      },
    ];

    const loans = buildCardLoans({
      creditCards: [CARD_A],
      financeTransactions,
      transactions,
      savingsApps: [BANK_A],
      todayKey: '2026-12-24',
    });

    assert.equal(loans.length, 1);
    const loan = loans[0];
    assert.equal(loan.date, '2026-11-01');
    assert.equal(loan.principalAmount, 9000);
    assert.equal(loan.totalPayable, 9300);
    assert.equal(loan.months, 3);
    assert.equal(loan.paidInstallmentCount, 1);
    assert.equal(loan.paidAmount, 3100);
    assert.equal(loan.remainingAmount, 6200);
    assert.equal(loan.isFullyPaid, false);
    assert.equal(loan.isBusinessLoan, undefined);
    assert.equal(loan.cardPresetId, 'credit-obsidian');
    assert.deepEqual(loan.editRef, {
      kind: 'finance_card_entry',
      cardId: CARD_A.id,
      entryId: 'fin_loan_1',
    });
  });

  it('orders active personal loans (latest first), then active business loans (latest first), then fully paid at the bottom', () => {
    const bizLoanOld: BusinessLoanRecord = {
      id: 'biz_old',
      borrowerFriendId: FRIEND_A.id,
      name: 'Alex Phone',
      principalAmount: 10000,
      happeningDate: '2026-11-20',
      fundingSourceKind: 'card',
      fundingSourceId: CARD_A.id,
      cardInterestPct: 1,
      profitInterestPct: 2,
      terms: 2,
      createdAt: 30,
    };
    const bizLoanNew: BusinessLoanRecord = {
      id: 'biz_new',
      borrowerFriendId: FRIEND_A.id,
      name: 'Alex Tablet',
      principalAmount: 12000,
      happeningDate: '2026-12-10',
      fundingSourceKind: 'card',
      fundingSourceId: CARD_A.id,
      cardInterestPct: 1,
      profitInterestPct: 2,
      terms: 2,
      createdAt: 35,
    };

    const transactions: Transaction[] = [
      // Fully paid personal card loan (older date, must sort at bottom)
      {
        id: 'cf_old_in',
        date: '2026-08-01',
        description: 'Laptop Loan',
        type: 'inflow',
        amount: 6000,
        status: 'confirmed',
        isLoan: true,
        loanGroupId: 'cf_grp_old',
        cardId: CARD_A.id,
        loanPrincipalAmount: 6000,
        loanTerms: 2,
        createdAt: 5,
      },
      {
        id: 'cf_old_due_1',
        date: '2026-09-25',
        description: 'Laptop Loan (Due 1/2)',
        type: 'outflow',
        amount: 3000,
        status: 'confirmed',
        isLoan: true,
        loanGroupId: 'cf_grp_old',
        cardId: CARD_A.id,
        loanPrincipalAmount: 6000,
        loanTerms: 2,
        createdAt: 6,
      },
      {
        id: 'cf_old_due_2',
        date: '2026-10-25',
        description: 'Laptop Loan (Due 2/2)',
        type: 'outflow',
        amount: 3000,
        status: 'confirmed',
        isLoan: true,
        loanGroupId: 'cf_grp_old',
        cardId: CARD_A.id,
        loanPrincipalAmount: 6000,
        loanTerms: 2,
        createdAt: 7,
      },
      // Active personal card loan #1 (older: Nov 10)
      {
        id: 'cf_act_old_in',
        date: '2026-11-10',
        description: 'Personal Loan Older',
        type: 'inflow',
        amount: 4000,
        status: 'confirmed',
        isLoan: true,
        loanGroupId: 'cf_grp_act_old',
        cardId: CARD_A.id,
        loanPrincipalAmount: 4000,
        loanTerms: 1,
        createdAt: 15,
      },
      {
        id: 'cf_act_old_due',
        date: '2026-12-25',
        description: 'Personal Loan Older (Due)',
        type: 'outflow',
        amount: 4000,
        status: 'pending',
        isLoan: true,
        loanGroupId: 'cf_grp_act_old',
        cardId: CARD_A.id,
        loanPrincipalAmount: 4000,
        loanTerms: 1,
        createdAt: 16,
      },
      // Active personal card loan #2 (latest: Dec 18)
      {
        id: 'cf_act_new_in',
        date: '2026-12-18',
        description: 'Personal Loan Latest',
        type: 'inflow',
        amount: 5000,
        status: 'confirmed',
        isLoan: true,
        loanGroupId: 'cf_grp_act_new',
        cardId: CARD_A.id,
        loanPrincipalAmount: 5000,
        loanTerms: 1,
        createdAt: 25,
      },
      {
        id: 'cf_act_new_due',
        date: '2027-01-25',
        description: 'Personal Loan Latest (Due)',
        type: 'outflow',
        amount: 5000,
        status: 'pending',
        isLoan: true,
        loanGroupId: 'cf_grp_act_new',
        cardId: CARD_A.id,
        loanPrincipalAmount: 5000,
        loanTerms: 1,
        createdAt: 26,
      },
      // Synced business loan outflows (active)
      {
        id: 'bl_cf_out_biz_old_1',
        date: '2026-12-25',
        description: 'Alex Phone · Obsidian Card (1/2)',
        type: 'outflow',
        amount: 5100,
        status: 'pending',
        isLoan: true,
        cardId: CARD_A.id,
        businessLoanId: 'biz_old',
        businessLoanRole: 'card_outflow',
        createdAt: 31,
      },
      {
        id: 'bl_cf_out_biz_old_2',
        date: '2027-01-25',
        description: 'Alex Phone · Obsidian Card (2/2)',
        type: 'outflow',
        amount: 5100,
        status: 'pending',
        isLoan: true,
        cardId: CARD_A.id,
        businessLoanId: 'biz_old',
        businessLoanRole: 'card_outflow',
        createdAt: 32,
      },
      {
        id: 'bl_cf_out_biz_new_1',
        date: '2026-12-25',
        description: 'Alex Tablet · Obsidian Card (1/2)',
        type: 'outflow',
        amount: 6120,
        status: 'pending',
        isLoan: true,
        cardId: CARD_A.id,
        businessLoanId: 'biz_new',
        businessLoanRole: 'card_outflow',
        createdAt: 36,
      },
      {
        id: 'bl_cf_out_biz_new_2',
        date: '2027-01-25',
        description: 'Alex Tablet · Obsidian Card (2/2)',
        type: 'outflow',
        amount: 6120,
        status: 'pending',
        isLoan: true,
        cardId: CARD_A.id,
        businessLoanId: 'biz_new',
        businessLoanRole: 'card_outflow',
        createdAt: 37,
      },
    ];

    const loans = buildCardLoans({
      creditCards: [CARD_A],
      financeTransactions: [],
      transactions,
      savingsApps: [BANK_A],
      friends: [FRIEND_A],
      businessLoans: [bizLoanOld, bizLoanNew],
      todayKey: '2026-12-24',
    });

    assert.equal(loans.length, 5);
    // 1–2: Active personal loans, latest first (Dec 18, then Nov 10)
    assert.equal(loans[0].date, '2026-12-18');
    assert.equal(loans[0].isBusinessLoan, undefined);
    assert.equal(loans[0].isFullyPaid, false);

    assert.equal(loans[1].date, '2026-11-10');
    assert.equal(loans[1].isBusinessLoan, undefined);
    assert.equal(loans[1].isFullyPaid, false);

    // 3–4: Active business loans, latest first (Dec 10, then Nov 20)
    assert.equal(loans[2].date, '2026-12-10');
    assert.equal(loans[2].isBusinessLoan, true);
    assert.equal(loans[2].isFullyPaid, false);
    assert.equal(loans[2].cardPresetId, 'credit-obsidian');
    assert.equal(loans[2].borrowerName, 'Alex');
    assert.deepEqual(loans[2].editRef, { kind: 'business_loan', businessLoanId: 'biz_new' });

    assert.equal(loans[3].date, '2026-11-20');
    assert.equal(loans[3].isBusinessLoan, true);
    assert.equal(loans[3].isFullyPaid, false);
    assert.deepEqual(loans[3].editRef, { kind: 'business_loan', businessLoanId: 'biz_old' });

    // 5: Fully paid loan at the very bottom
    assert.equal(loans[4].date, '2026-08-01');
    assert.equal(loans[4].isFullyPaid, true);
    assert.equal(loans[4].isBusinessLoan, undefined);
    assert.deepEqual(loans[4].editRef, { kind: 'cashflow_tx', transactionId: 'cf_old_in' });
  });
});

describe('buildFriendLoans', () => {
  it('returns active personal and business friend loans first, with fully paid rows at the bottom', () => {
    const bizLoan: BusinessLoanRecord = {
      id: 'biz_1',
      borrowerFriendId: FRIEND_A.id,
      name: 'Alex Business',
      principalAmount: 10000,
      happeningDate: '2026-11-15',
      fundingSourceKind: 'card',
      fundingSourceId: CARD_A.id,
      cardInterestPct: 1,
      profitInterestPct: 2,
      terms: 2,
      createdAt: 30,
    };

    const transactions: Transaction[] = [
      // Fully paid 1-month friend loan
      {
        id: 'fl_1_in',
        date: '2026-09-10',
        description: 'Borrow from Alex',
        type: 'inflow',
        amount: 2000,
        status: 'confirmed',
        isLoan: true,
        loanGroupId: 'flg_1',
        loanPrincipalAmount: 2000,
        loanTerms: 1,
        sourceKind: 'friend',
        sourceId: FRIEND_A.id,
        loanDepositBankId: BANK_A.id,
        createdAt: 10,
      },
      {
        id: 'fl_1_due',
        date: '2026-10-10',
        description: 'Borrow from Alex (Due)',
        type: 'outflow',
        amount: 2000,
        status: 'confirmed',
        isLoan: true,
        loanGroupId: 'flg_1',
        loanPrincipalAmount: 2000,
        loanTerms: 1,
        sourceKind: 'friend',
        sourceId: FRIEND_A.id,
        createdAt: 11,
      },
      // Active 2-month personal friend loan
      {
        id: 'fl_2_in',
        date: '2026-12-01',
        description: 'Alex · Rent help',
        type: 'inflow',
        amount: 5000,
        status: 'confirmed',
        isLoan: true,
        loanGroupId: 'flg_2',
        loanPrincipalAmount: 5000,
        loanTerms: 2,
        sourceKind: 'friend',
        sourceId: FRIEND_A.id,
        createdAt: 20,
      },
      {
        id: 'fl_2_due_1',
        date: '2027-01-01',
        description: 'Alex · Rent help (Due 1/2)',
        type: 'outflow',
        amount: 2500,
        status: 'pending',
        isLoan: true,
        loanGroupId: 'flg_2',
        loanPrincipalAmount: 5000,
        loanTerms: 2,
        sourceKind: 'friend',
        sourceId: FRIEND_A.id,
        createdAt: 21,
      },
      {
        id: 'fl_2_due_2',
        date: '2027-02-01',
        description: 'Alex · Rent help (Due 2/2)',
        type: 'outflow',
        amount: 2500,
        status: 'pending',
        isLoan: true,
        loanGroupId: 'flg_2',
        loanPrincipalAmount: 5000,
        loanTerms: 2,
        sourceKind: 'friend',
        sourceId: FRIEND_A.id,
        createdAt: 22,
      },
      // Synced business loan borrower inflows (1st confirmed, 2nd pending)
      {
        id: 'bl_cf_in_biz_1_1',
        date: '2026-12-24',
        description: 'Alex Business Payment (1/2)',
        type: 'inflow',
        amount: 5300,
        status: 'confirmed',
        isLoan: true,
        sourceKind: 'friend',
        sourceId: FRIEND_A.id,
        businessLoanId: 'biz_1',
        businessLoanRole: 'borrower_inflow',
        createdAt: 31,
      },
      {
        id: 'bl_cf_in_biz_1_2',
        date: '2027-01-24',
        description: 'Alex Business Payment (2/2)',
        type: 'inflow',
        amount: 5300,
        status: 'pending',
        isLoan: true,
        sourceKind: 'friend',
        sourceId: FRIEND_A.id,
        businessLoanId: 'biz_1',
        businessLoanRole: 'borrower_inflow',
        createdAt: 32,
      },
    ];

    const loans = buildFriendLoans({
      friends: [FRIEND_A],
      transactions,
      savingsApps: [BANK_A],
      creditCards: [CARD_A],
      businessLoans: [bizLoan],
      todayKey: '2026-12-24',
    });

    assert.equal(loans.length, 3);
    // Active personal friend loan first (Dec 1), then active business friend loan (Nov 15)
    assert.equal(loans[0].date, '2026-12-01');
    assert.equal(loans[0].isBusinessLoan, undefined);
    assert.equal(loans[0].isFullyPaid, false);

    assert.equal(loans[1].date, '2026-11-15');
    assert.equal(loans[1].isBusinessLoan, true);
    assert.equal(loans[1].isFullyPaid, false);
    assert.equal(loans[1].paidInstallmentCount, 1);
    assert.equal(loans[1].cardPresetId, 'credit-obsidian');
    assert.deepEqual(loans[1].editRef, { kind: 'business_loan', businessLoanId: 'biz_1' });

    // Fully paid loan at the bottom
    assert.equal(loans[2].date, '2026-09-10');
    assert.equal(loans[2].isFullyPaid, true);
  });
});

describe('buildUpcomingRepayments', () => {
  it('excludes paid installments, sorts soonest due date first, and tie-breaks same date by higher amount', () => {
    const bizLoan: BusinessLoanRecord = {
      id: 'biz_up_1',
      borrowerFriendId: FRIEND_A.id,
      name: 'Alex Gear',
      principalAmount: 10000,
      happeningDate: '2026-12-01',
      fundingSourceKind: 'card',
      fundingSourceId: CARD_A.id,
      cardInterestPct: 1,
      profitInterestPct: 2,
      terms: 2,
      createdAt: 30,
    };

    const transactions: Transaction[] = [
      // Personal friend loan with 1 paid and 2 upcoming (Dec 25 smaller, Jan 15)
      {
        id: 'fl_in',
        date: '2026-11-15',
        description: 'Rent bridge',
        type: 'inflow',
        amount: 6000,
        status: 'confirmed',
        isLoan: true,
        loanGroupId: 'flg_up',
        loanPrincipalAmount: 6000,
        loanTerms: 3,
        sourceKind: 'friend',
        sourceId: FRIEND_A.id,
        createdAt: 10,
      },
      {
        id: 'fl_due_1',
        date: '2026-11-25',
        description: 'Rent bridge (1/3)',
        type: 'outflow',
        amount: 2000,
        status: 'confirmed',
        isLoan: true,
        loanGroupId: 'flg_up',
        loanPrincipalAmount: 6000,
        loanTerms: 3,
        sourceKind: 'friend',
        sourceId: FRIEND_A.id,
        createdAt: 11,
      },
      {
        id: 'fl_due_2',
        date: '2026-12-25',
        description: 'Rent bridge (2/3)',
        type: 'outflow',
        amount: 2000,
        status: 'pending',
        isLoan: true,
        loanGroupId: 'flg_up',
        loanPrincipalAmount: 6000,
        loanTerms: 3,
        sourceKind: 'friend',
        sourceId: FRIEND_A.id,
        createdAt: 12,
      },
      {
        id: 'fl_due_3',
        date: '2027-01-15',
        description: 'Rent bridge (3/3)',
        type: 'outflow',
        amount: 2000,
        status: 'pending',
        isLoan: true,
        loanGroupId: 'flg_up',
        loanPrincipalAmount: 6000,
        loanTerms: 3,
        sourceKind: 'friend',
        sourceId: FRIEND_A.id,
        createdAt: 13,
      },
      // Business loan borrower inflows (Dec 25 larger, Jan 24)
      {
        id: 'bl_cf_in_biz_up_1_1',
        date: '2026-12-25',
        description: 'Alex Gear Payment (1/2)',
        type: 'inflow',
        amount: 5300,
        status: 'pending',
        isLoan: true,
        sourceKind: 'friend',
        sourceId: FRIEND_A.id,
        businessLoanId: 'biz_up_1',
        businessLoanRole: 'borrower_inflow',
        createdAt: 31,
      },
      {
        id: 'bl_cf_in_biz_up_1_2',
        date: '2027-01-24',
        description: 'Alex Gear Payment (2/2)',
        type: 'inflow',
        amount: 5300,
        status: 'pending',
        isLoan: true,
        sourceKind: 'friend',
        sourceId: FRIEND_A.id,
        businessLoanId: 'biz_up_1',
        businessLoanRole: 'borrower_inflow',
        createdAt: 32,
      },
    ];

    const loans = buildFriendLoans({
      friends: [FRIEND_A],
      transactions,
      savingsApps: [BANK_A],
      creditCards: [CARD_A],
      businessLoans: [bizLoan],
      todayKey: '2026-12-24',
    });

    const upcoming = buildUpcomingRepayments(loans, '2026-12-24');
    assert.equal(upcoming.length, 4);

    // Top 1: Dec 25 larger amount (5300, business loan)
    assert.equal(upcoming[0].dueDate, '2026-12-25');
    assert.equal(upcoming[0].amount, 5300);
    assert.equal(upcoming[0].countdownLabel, 'Due tomorrow');
    assert.equal(upcoming[0].loan.isBusinessLoan, true);

    // Top 2: Dec 25 smaller amount (2000, personal friend loan)
    assert.equal(upcoming[1].dueDate, '2026-12-25');
    assert.equal(upcoming[1].amount, 2000);
    assert.equal(upcoming[1].termIndex, 2);

    // Top 3: Jan 15 (2000)
    assert.equal(upcoming[2].dueDate, '2027-01-15');
    assert.equal(upcoming[2].amount, 2000);
    assert.equal(upcoming[2].termIndex, 3);

    // 4th: Jan 24 (5300)
    assert.equal(upcoming[3].dueDate, '2027-01-24');
  });
});

describe('buildBusinessCreditLoans', () => {
  it('combines card-funded loans, app-funded loans, and sell-business card batches with paid rows at bottom', () => {
    const LOAN_APP: UserApp = {
      id: 'app_loan_1',
      kind: 'debt',
      name: 'GCredit',
      color: '#007DFE',
      creditLimit: 20000,
      dueDay: 15,
      createdAt: 2,
    };

    const cardBizLoan: BusinessLoanRecord = {
      id: 'biz_card_active',
      borrowerFriendId: FRIEND_A.id,
      name: 'Alex Laptop',
      principalAmount: 10000,
      happeningDate: '2026-12-01',
      fundingSourceKind: 'card',
      fundingSourceId: CARD_A.id,
      cardInterestPct: 1,
      profitInterestPct: 2,
      terms: 2,
      createdAt: 30,
    };

    const appBizLoan: BusinessLoanRecord = {
      id: 'biz_app_paid',
      borrowerFriendId: FRIEND_A.id,
      name: 'Alex Small Loan',
      principalAmount: 3000,
      happeningDate: '2026-10-01',
      fundingSourceKind: 'app',
      fundingSourceId: LOAN_APP.id,
      cardInterestPct: 0,
      profitInterestPct: 3,
      terms: 1,
      createdAt: 10,
    };

    const sellBiz: SellBusinessRecord = {
      id: 'sell_1',
      name: 'Scent Shop',
      batches: [
        {
          id: 'batch_1',
          batchNumber: 1,
          cardId: CARD_A.id,
          purchaseDate: '2026-12-12',
          shippingFee: 200,
          items: [
            {
              id: 'item_1',
              name: 'Perfume A',
              logoId: 'perfume',
              retailPrice: 1000,
              sellingPrice: 1500,
              quantity: 4,
            },
          ],
          createdAt: 40,
        },
      ],
      createdAt: 40,
      updatedAt: 40,
    };

    const transactions: Transaction[] = [
      // Fully paid app-funded business loan outflow
      {
        id: 'bl_cf_out_biz_app_paid_1',
        date: '2026-11-15',
        description: 'Alex Small Loan · GCredit',
        type: 'outflow',
        amount: 3000,
        status: 'confirmed',
        isLoan: true,
        businessLoanId: 'biz_app_paid',
        businessLoanRole: 'card_outflow',
        createdAt: 11,
      },
      // Active card-funded business loan outflows
      {
        id: 'bl_cf_out_biz_card_active_1',
        date: '2026-12-25',
        description: 'Alex Laptop · Obsidian Card (1/2)',
        type: 'outflow',
        amount: 5100,
        status: 'pending',
        isLoan: true,
        cardId: CARD_A.id,
        businessLoanId: 'biz_card_active',
        businessLoanRole: 'card_outflow',
        createdAt: 31,
      },
      {
        id: 'bl_cf_out_biz_card_active_2',
        date: '2027-01-25',
        description: 'Alex Laptop · Obsidian Card (2/2)',
        type: 'outflow',
        amount: 5100,
        status: 'pending',
        isLoan: true,
        cardId: CARD_A.id,
        businessLoanId: 'biz_card_active',
        businessLoanRole: 'card_outflow',
        createdAt: 32,
      },
      // Active sell business card charge outflow
      {
        id: 'sb_cf_batch_1',
        date: '2027-01-25',
        description: 'Scent Shop · Batch #1',
        type: 'outflow',
        amount: 4200,
        status: 'pending',
        cardId: CARD_A.id,
        sellBusinessId: 'sell_1',
        sellBatchId: 'batch_1',
        createdAt: 41,
      },
    ];

    const loans = buildBusinessCreditLoans({
      businessLoans: [cardBizLoan, appBizLoan],
      sellBusinesses: [sellBiz],
      cards: [CARD_A],
      apps: [BANK_A, LOAN_APP],
      friends: [FRIEND_A],
      transactions,
      financeTransactions: [],
      todayKey: '2026-12-24',
    });

    assert.equal(loans.length, 3);

    // 1. Latest active sell-business credit card batch first (Dec 12)
    assert.equal(loans[0].date, '2026-12-12');
    assert.equal(loans[0].isFullyPaid, false);
    assert.equal(loans[0].isBusinessLoan, true);
    assert.equal(loans[0].cardPresetId, 'credit-obsidian');
    assert.equal(loans[0].businessName, 'Scent Shop');
    assert.equal(loans[0].principalAmount, 4200);
    assert.equal(loans[0].months, 1);

    // 2. Older active card-funded business loan second (Dec 1)
    assert.equal(loans[1].date, '2026-12-01');
    assert.equal(loans[1].isFullyPaid, false);
    assert.equal(loans[1].isBusinessLoan, true);
    assert.equal(loans[1].cardPresetId, 'credit-obsidian');
    assert.equal(loans[1].borrowerName, 'Alex');
    assert.equal(loans[1].months, 2);
    assert.deepEqual(loans[1].editRef, {
      kind: 'business_loan',
      businessLoanId: 'biz_card_active',
    });

    // 3. Fully paid loan-app business loan sorted at bottom (Oct 1)
    assert.equal(loans[2].date, '2026-10-01');
    assert.equal(loans[2].isFullyPaid, true);
    assert.equal(loans[2].isBusinessLoan, true);
    assert.equal(loans[2].fundingApp?.id, LOAN_APP.id);
    assert.equal(loans[2].sourceName, 'GCredit');
  });
});
