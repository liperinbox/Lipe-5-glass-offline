import assert from 'node:assert/strict';
import { LedgerState } from '../types/ledger';
import { EMPTY_LEDGER_STATE, exportLedgerJson, importLedgerJson } from './storage';

const fullState: LedgerState = {
  ...EMPTY_LEDGER_STATE,
  rootMonth: '2026-01',
  rootDate: '2026-01-01',
  rootBalance: 25000,
  manualOverrides: { '2026-02': 31000 },
  startingDates: { '2026-01': '2026-01-01', '2026-02': '2026-02-01' },
  profile: {
    name: 'Alex Rivera',
    username: 'alex_rivera',
    logoId: 'funny-03',
    logoColor: '#31b5ff',
  },
  salaries: [
    { id: 'sal_1', name: 'Main Job', dayOfMonth: 15, amount: 35000, enabled: true },
  ],
  suppressedSalaryMonths: ['sal_1:2026-03'],
  apps: [
    {
      id: 'app_sav_1',
      kind: 'savings',
      name: 'SeaBank',
      color: '#31b5ff',
      presetId: 'seabank',
      createdAt: 1700000001000,
    },
    {
      id: 'app_debt_1',
      kind: 'debt',
      name: 'SPayLater',
      color: '#ff6600',
      creditLimit: 20000,
      statementDay: 5,
      dueDay: 15,
      createdAt: 1700000002000,
    },
  ],
  categories: [
    {
      id: 'cat_1',
      name: 'Groceries',
      description: 'Weekly market',
      color: '#10b981',
      iconId: 'shopping',
      createdAt: 1700000003000,
    },
  ],
  friends: [
    {
      id: 'fr_1',
      name: 'Marco',
      logoId: 'funny-07',
      color: '#31b5ff',
      createdAt: 1700000004000,
    },
  ],
  cards: [
    {
      id: 'card_cc_1',
      presetId: 'credit-obsidian',
      kind: 'credit',
      name: 'BPI Platinum',
      variantColor: '#121212',
      creditLimit: 120000,
      billingCycleStartDay: 11,
      billingCycleEndDay: 10,
      statementDay: 10,
      dueDay: 30,
      gracePeriodDays: 20,
      defaultMonthlyInterestPct: 0.59,
      creditUsageMode: 'both',
      cashflowSyncEnabled: false,
      createdAt: 1700000005000,
    },
    {
      id: 'card_db_1',
      presetId: 'debit-emerald',
      kind: 'debit',
      name: 'SeaBank Debit',
      variantColor: '#059669',
      linkedAppId: 'app_sav_1',
      createdAt: 1700000006000,
    },
  ],
  automationsEnabled: true,
  automations: [
    {
      id: 'auto_loan_1',
      type: 'inflow',
      tagName: 'Monthly Cash Loan',
      iconId: 'wallet',
      sourceKind: 'category',
      sourceId: 'cat_1',
      isLoanAutomation: true,
      loanAutomationMode: 'cash',
      loanInterestPct: 0.89,
      loanTerms: 6,
      loanCardId: 'card_cc_1',
      loanDepositBankId: 'app_sav_1',
      amount: 10000,
      dayOfMonth: 5,
      year: 2026,
      months: [1, 2, 3],
      enabled: true,
      createdAt: 1700000007000,
    },
  ],
  suppressedAutomationSlots: ['auto_loan_1:2026-02'],
  defaultSavingsAppId: 'app_sav_1',
  cardsCashflowSyncEnabled: true,
  businessLoanEnabled: true,
  businessLoans: [
    {
      id: 'bl_1',
      borrowerFriendId: 'fr_1',
      name: 'Marco Phone Loan',
      principalAmount: 15000,
      happeningDate: '2026-04-02',
      fundingSourceKind: 'card',
      fundingSourceId: 'card_cc_1',
      cardInterestPct: 0.59,
      profitInterestPct: 2.5,
      terms: 3,
      createdAt: 1700000008000,
      updatedAt: 1700000008500,
    },
  ],
  sellBusinesses: [
    {
      id: 'sb_1',
      name: 'Perfume Resell',
      batches: [
        {
          id: 'batch_1',
          batchNumber: 1,
          purchaseDate: '2026-04-05',
          cardId: 'card_cc_1',
          shippingFee: 250,
          items: [
            {
              id: 'item_1',
              name: 'Eau de Parfum',
              logoId: 'perfume',
              quantity: 5,
              retailPrice: 1200,
              sellingPrice: 1800,
            },
          ],
          createdAt: 1700000009000,
        },
      ],
      sales: [
        {
          id: 'sale_1',
          buyerFriendId: 'fr_1',
          buyerName: 'Marco',
          batchId: 'batch_1',
          itemId: 'item_1',
          itemName: 'Eau de Parfum',
          itemLogoId: 'perfume',
          quantity: 2,
          unitRetailPrice: 1200,
          amount: 3600,
          date: '2026-04-10',
          createdAt: 1700000010000,
        },
      ],
      createdAt: 1700000009000,
      updatedAt: 1700000010000,
    },
  ],
  calendarEnabled: true,
  calendarEvents: [
    {
      id: 'ev_inactive',
      date: '2026-05-18',
      title: 'Mom Birthday Dinner',
      reflectInCashflow: false,
      txType: 'outflow',
      amount: 4500,
      savedAmount: 1500,
      createdAt: 1700000011000,
    },
    {
      id: 'ev_active',
      date: '2026-06-01',
      title: 'Japan Trip Budget',
      time: '09:30',
      notes: 'Flight + pocket money',
      reflectInCashflow: true,
      txType: 'outflow',
      amount: 30000,
      sourceKind: 'category',
      sourceId: 'cat_1',
      createdAt: 1700000012000,
      updatedAt: 1700000012500,
    },
  ],
  deficitBankTransactions: [
    {
      id: 'db_1',
      date: '2026-04-08',
      type: 'inflow',
      amount: 2000,
      description: 'Saved extra cash',
      createdAt: 1700000013000,
    },
  ],
  financeTransactions: [
    {
      id: 'ft_cash_loan_1',
      bankAppId: 'card_cc_1',
      date: '2026-04-01',
      type: 'outflow',
      category: 'Cash Loan',
      amount: 5295,
      delta: -5295,
      note: 'Credit-to-cash 2 terms',
      dueDate: '2026-04-30',
      installmentGroupId: 'inst_grp_1',
      installmentIndex: 1,
      installmentTerms: 2,
      interestPct: 0.59,
      principalAmount: 10000,
      isCashLoan: true,
      cashLoanDepositBankId: 'app_sav_1',
      cashLoanInflowTxId: 'tx_loan_in_1',
      createdAt: 1700000014000,
    },
  ],
  transactions: [
    {
      id: 'tx_loan_in_1',
      date: '2026-04-01',
      description: 'Cash Loan Deposit',
      type: 'inflow',
      amount: 10000,
      status: 'confirmed',
      createdAt: 1700000014000,
      isLoan: true,
      loanGroupId: 'inst_grp_1',
      loanInterestPct: 0.59,
      loanPrincipalAmount: 10000,
      loanTerms: 2,
      cardId: 'card_cc_1',
      loanDepositBankId: 'app_sav_1',
      paymentMethodAppId: 'app_sav_1',
      descriptionTags: ['app:app_sav_1', 'category:cat_1'],
      hearted: true,
    },
    {
      id: 'tx_cal_1',
      date: '2026-06-01',
      description: 'Japan Trip Budget',
      type: 'outflow',
      amount: 30000,
      status: 'pending',
      createdAt: 1700000015000,
      calendarEventId: 'ev_active',
      sourceKind: 'category',
      sourceId: 'cat_1',
    },
  ],
};

// 1. Export JSON and verify structured completeness
const json = exportLedgerJson(fullState);
const parsed = JSON.parse(json) as Record<string, unknown>;

assert.equal(parsed.schemaVersion, 3);
assert.equal(parsed.app, 'lipe');
assert.ok(parsed.exportedAt);

const summary = parsed.summary as Record<string, unknown>;
assert.equal(summary.transactions, 2);
assert.equal(summary.cards, 2);
assert.equal(summary.events, 2);
assert.equal(summary.financeTransactions, 1);
assert.equal(summary.deficitBankTransactions, 1);
assert.deepEqual(summary.savedLoans, {
  cashflowLoanEntries: 1,
  creditCardCashLoans: 1,
  businessLoans: 1,
  loanApps: 1,
  loanAutomations: 1,
});
assert.deepEqual(summary.business, {
  businessLoans: 1,
  sellBusinesses: 1,
  sellBatches: 1,
  sellSales: 1,
});

const savedLoans = parsed.savedLoans as Record<string, unknown[]>;
assert.equal(savedLoans.cashflowLoanEntries.length, 1);
assert.equal(savedLoans.creditCardCashLoans.length, 1);
assert.equal(savedLoans.businessLoans.length, 1);
assert.equal(savedLoans.loanApps.length, 1);
assert.equal(savedLoans.loanAutomations.length, 1);
assert.ok(parsed.recentUsage && typeof parsed.recentUsage === 'object');

// 2. Round-trip import and assert zero field loss
const restoredResult = importLedgerJson(json);
assert.equal(restoredResult.ok, true);
if (!restoredResult.ok) throw new Error('Expected ok import');

const restored = restoredResult.state;
assert.equal(restored.rootMonth, fullState.rootMonth);
assert.equal(restored.rootDate, fullState.rootDate);
assert.equal(restored.rootBalance, fullState.rootBalance);
assert.deepEqual(restored.manualOverrides, fullState.manualOverrides);
assert.deepEqual(restored.startingDates, fullState.startingDates);
assert.deepEqual(restored.profile, fullState.profile);
assert.deepEqual(restored.salaries, fullState.salaries);
assert.deepEqual(restored.suppressedSalaryMonths, fullState.suppressedSalaryMonths);
assert.deepEqual(restored.apps, fullState.apps);
assert.deepEqual(restored.categories, fullState.categories);
assert.deepEqual(restored.friends, fullState.friends);
assert.deepEqual(restored.cards, fullState.cards);
assert.deepEqual(restored.automations, fullState.automations);
assert.deepEqual(restored.suppressedAutomationSlots, fullState.suppressedAutomationSlots);
assert.equal(restored.defaultSavingsAppId, fullState.defaultSavingsAppId);
assert.equal(restored.cardsCashflowSyncEnabled, fullState.cardsCashflowSyncEnabled);
assert.equal(restored.businessLoanEnabled, fullState.businessLoanEnabled);
assert.deepEqual(restored.businessLoans, fullState.businessLoans);
assert.deepEqual(restored.sellBusinesses, fullState.sellBusinesses);
assert.equal(restored.calendarEnabled, fullState.calendarEnabled);
assert.deepEqual(restored.calendarEvents, fullState.calendarEvents);
assert.deepEqual(restored.deficitBankTransactions, fullState.deficitBankTransactions);
assert.deepEqual(restored.financeTransactions, fullState.financeTransactions);
assert.deepEqual(restored.transactions, fullState.transactions);

// Verify inactive event kept its budget (amount) and txType
const inactiveEvent = restored.calendarEvents?.find((e) => e.id === 'ev_inactive');
assert.ok(inactiveEvent);
assert.equal(inactiveEvent.reflectInCashflow, false);
assert.equal(inactiveEvent.amount, 4500);
assert.equal(inactiveEvent.txType, 'outflow');

// 3. Import backup containing only events/cards (no rootMonth or transactions)
const minimalJson = exportLedgerJson({
  ...EMPTY_LEDGER_STATE,
  cards: [fullState.cards![0]],
  calendarEvents: [fullState.calendarEvents![0]],
});
const minimalImport = importLedgerJson(minimalJson);
assert.equal(minimalImport.ok, true);
if (minimalImport.ok) {
  assert.equal(minimalImport.state.cards?.length, 1);
  assert.equal(minimalImport.state.calendarEvents?.length, 1);
  assert.equal(minimalImport.state.calendarEvents?.[0].amount, 4500);
}

console.log('storage backup round-trip tests passed!');
