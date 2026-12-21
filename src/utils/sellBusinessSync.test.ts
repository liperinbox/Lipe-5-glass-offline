import assert from 'node:assert/strict';
import test from 'node:test';
import { LedgerState, SellBusinessRecord, UserCard } from '../types/ledger';
import { computeIsolatedCreditCardMetrics } from './cardManagement';
import { computeBusinessOnlyDebt, computeFinancePersonalDebt } from './financeDebt';
import {
  computeSellBatchMetrics,
  computeSellBusinessMetrics,
  syncSellBusinesses,
} from './sellBusinessSync';

const creditCard: UserCard = {
  id: 'card_bpi',
  name: 'BPI Blue',
  kind: 'credit',
  presetId: 'credit-obsidian',
  variantColor: '#121212',
  creditLimit: 50000,
  statementDay: 15,
  dueDay: 25,
  createdAt: 1,
};

function createBaseState(sellBusinesses: SellBusinessRecord[]): LedgerState {
  return {
    rootMonth: '2026-04',
    rootBalance: 10000,
    manualOverrides: {},
    transactions: [],
    financeTransactions: [],
    cards: [creditCard],
    apps: [],
    friends: [],
    businessLoans: [],
    businessLoanEnabled: true,
    sellBusinesses,
  };
}

test('computeSellBatchMetrics and computeSellBusinessMetrics compute exact profit across multiple batches with shipping', () => {
  const biz: SellBusinessRecord = {
    id: 'sb_1',
    name: 'Scent & Tech Shop',
    createdAt: 10,
    updatedAt: 10,
    batches: [
      {
        id: 'batch_1',
        batchNumber: 1,
        purchaseDate: '2026-04-05',
        cardId: creditCard.id,
        shippingFee: 150,
        items: [
          {
            id: 'item_1',
            name: 'Perfume A',
            quantity: 2,
            retailPrice: 1200,
            sellingPrice: 1800,
            logoId: 'perfume',
          },
          {
            id: 'item_2',
            name: 'Phone Case',
            quantity: 3,
            retailPrice: 200,
            sellingPrice: 450,
            logoId: 'phone',
          },
        ],
        createdAt: 100,
        updatedAt: 100,
      },
      {
        id: 'batch_2',
        batchNumber: 2,
        purchaseDate: '2026-04-10',
        cardId: creditCard.id,
        shippingFee: 100,
        items: [
          {
            id: 'item_3',
            name: 'Watch Strap',
            quantity: 4,
            retailPrice: 300,
            sellingPrice: 500,
            logoId: 'watch',
          },
        ],
        createdAt: 200,
        updatedAt: 200,
      },
    ],
  };

  // Batch 1: retail = 2400 + 600 = 3000; shipping = 150 -> totalCost = 3150
  // selling = 3600 + 1350 = 4950; netProfit = 4950 - 3150 = 1800
  const b1 = computeSellBatchMetrics(biz.batches[0]);
  assert.equal(b1.itemsRetailSubtotal, 3000);
  assert.equal(b1.shippingFee, 150);
  assert.equal(b1.totalCost, 3150);
  assert.equal(b1.totalSellingValue, 4950);
  assert.equal(b1.netProfit, 1800);
  assert.equal(b1.totalUnits, 5);
  assert.equal(b1.itemCount, 2);

  // Batch 2: retail = 1200; shipping = 100 -> totalCost = 1300
  // selling = 2000; netProfit = 700
  const summary = computeSellBusinessMetrics(biz);
  assert.equal(summary.totalCapitalCost, 4450);
  assert.equal(summary.totalShippingFees, 250);
  assert.equal(summary.totalFutureRevenue, 6950);
  assert.equal(summary.totalFutureProfit, 2500);
  assert.equal(summary.batchCount, 2);
  assert.equal(summary.itemCount, 3);
  assert.equal(summary.totalUnits, 9);
});

test('syncSellBusinesses creates 1 credit charge (NOT cash loan) per batch and routes debt strictly to Business only', () => {
  const biz: SellBusinessRecord = {
    id: 'sb_1',
    name: 'Scent Shop',
    createdAt: 10,
    updatedAt: 10,
    batches: [
      {
        id: 'batch_1',
        batchNumber: 1,
        purchaseDate: '2026-04-05',
        cardId: creditCard.id,
        shippingFee: 150,
        items: [
          {
            id: 'item_1',
            name: 'Perfume A',
            quantity: 2,
            retailPrice: 1200,
            sellingPrice: 1800,
            logoId: 'perfume',
          },
          {
            id: 'item_2',
            name: 'Gift Bag',
            quantity: 2,
            retailPrice: 100,
            sellingPrice: 250,
            logoId: 'bag',
          },
        ],
        createdAt: 100,
        updatedAt: 100,
      },
    ],
  };

  // Total batch cost = (2400 + 200) + 150 = 2750
  const todayKey = '2026-04-10';
  const synced = syncSellBusinesses(createBaseState([biz]), todayKey);

  // Exactly 1 finance credit charge and 1 main cashflow due-date outflow for the entire batch
  assert.equal(synced.financeTransactions?.length, 1);
  assert.equal(synced.transactions.length, 1);

  const finTx = synced.financeTransactions![0];
  const cfTx = synced.transactions[0];

  assert.equal(finTx.id, 'sb_fin_batch_1');
  assert.equal(finTx.category, 'Card Charge');
  assert.equal(finTx.amount, 2750);
  assert.equal(finTx.delta, -2750);
  assert.equal(Boolean(finTx.isCashLoan), false);
  assert.equal(finTx.sellBusinessId, 'sb_1');
  assert.equal(finTx.sellBatchId, 'batch_1');

  assert.equal(cfTx.id, 'sb_cf_batch_1');
  assert.equal(cfTx.type, 'outflow');
  assert.equal(cfTx.amount, 2750);
  assert.equal(Boolean(cfTx.isLoan), false);
  assert.equal(cfTx.cardId, creditCard.id);
  assert.equal(cfTx.linkedFinanceTxId, finTx.id);
  assert.equal(cfTx.sellBusinessId, 'sb_1');
  assert.equal(cfTx.sellBatchId, 'batch_1');

  // Available credit is reduced by 2750 on the credit card
  const cardMetrics = computeIsolatedCreditCardMetrics(
    creditCard,
    synced.financeTransactions!,
    todayKey,
    synced.transactions
  );
  assert.equal(cardMetrics.availableCredit, 50000 - 2750);

  // Personal Finance Total Debt MUST exclude Sell Business charges
  const personalDebt = computeFinancePersonalDebt({
    cards: [creditCard],
    apps: [],
    transactions: synced.transactions,
    financeTransactions: synced.financeTransactions!,
    todayKey,
  });
  assert.equal(personalDebt.totalDebt, 0);

  // Business-only Total Debt MUST include the unpaid Sell Business charge
  const businessDebt = computeBusinessOnlyDebt({
    businessLoans: [],
    businessLoanEnabled: true,
    cards: [creditCard],
    apps: [],
    transactions: synced.transactions,
    financeTransactions: synced.financeTransactions!,
    todayKey,
  });
  assert.equal(businessDebt.totalDebt, 2750);

  // Once the due-date outflow is paid in main cashflow (past date / confirmed), Business Debt clears and Available Credit restores
  const afterPaidDate = '2026-05-01';
  const businessDebtAfterPaid = computeBusinessOnlyDebt({
    businessLoans: [],
    businessLoanEnabled: true,
    cards: [creditCard],
    apps: [],
    transactions: synced.transactions,
    financeTransactions: synced.financeTransactions!,
    todayKey: afterPaidDate,
  });
  assert.equal(businessDebtAfterPaid.totalDebt, 0);

  const cardMetricsAfterPaid = computeIsolatedCreditCardMetrics(
    creditCard,
    synced.financeTransactions!,
    afterPaidDate,
    synced.transactions
  );
  assert.equal(cardMetricsAfterPaid.availableCredit, 50000);

  // Deleting the business cleanly strips all reflected transactions
  const cleared = syncSellBusinesses({ ...synced, sellBusinesses: [] }, todayKey);
  assert.equal(cleared.transactions.length, 0);
  assert.equal(cleared.financeTransactions?.length, 0);
});
