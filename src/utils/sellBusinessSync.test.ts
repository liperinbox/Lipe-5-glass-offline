import assert from 'node:assert/strict';
import test from 'node:test';
import { LedgerState, SellBusinessRecord, UserCard } from '../types/ledger';
import { computeIsolatedCreditCardMetrics } from './cardManagement';
import { computeBusinessOnlyDebt, computeFinancePersonalDebt } from './financeDebt';
import {
  computeSellBatchMetrics,
  computeSellBusinessMetrics,
  filterSellCatalogSuggestions,
  formatSellItemSpec,
  mergeSellBusinessCatalog,
  sanitizeVolumeMl,
  syncSellBusinesses,
  upsertItemsIntoSellCatalog,
} from './sellBusinessSync';
import { exportLedgerJson, importLedgerJson } from './storage';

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

test('Sell Business catalog retains items even at 0 stock / after batch deletion and distinguishes brand + ml variants', () => {
  assert.equal(formatSellItemSpec('Dior', 100), 'Dior · 100 ml');
  assert.equal(formatSellItemSpec('Chanel', 7.5), 'Chanel · 7.5 ml');
  assert.equal(formatSellItemSpec('  ', 50), '50 ml');
  assert.equal(formatSellItemSpec('YSL', undefined), 'YSL');
  assert.equal(sanitizeVolumeMl(-10), undefined);
  assert.equal(sanitizeVolumeMl(0), undefined);
  assert.equal(sanitizeVolumeMl('100.256'), 100.26);

  const initialBatch = {
    id: 'batch_1',
    batchNumber: 1,
    purchaseDate: '2026-04-05',
    cardId: creditCard.id,
    shippingFee: 0,
    items: [
      {
        id: 'it_1',
        name: 'Sauvage EDP',
        brand: 'Dior',
        volumeMl: 100,
        quantity: 2,
        retailPrice: 4500,
        sellingPrice: 6000,
        logoId: 'perfume' as const,
      },
      {
        id: 'it_2',
        name: 'Sauvage EDP',
        brand: 'Dior',
        volumeMl: 60,
        quantity: 1,
        retailPrice: 3200,
        sellingPrice: 4500,
        logoId: 'perfume' as const,
      },
    ],
    createdAt: 100,
    updatedAt: 100,
  };

  // Upserting on save retains both 100ml and 60ml variants
  const catalogAfterSave = upsertItemsIntoSellCatalog(undefined, [], initialBatch.items, 200);
  assert.equal(catalogAfterSave.length, 2);

  // Deleting the batch preserves the items in mergedCatalog (0 stock on record)
  const mergedWithNoBatches = mergeSellBusinessCatalog(catalogAfterSave, []);
  assert.equal(mergedWithNoBatches.length, 2);

  // Restocking Sauvage 100ml with updated prices updates the existing catalog entry rather than duplicating
  const catalogAfterRestock = upsertItemsIntoSellCatalog(
    catalogAfterSave,
    [],
    [
      {
        id: 'it_3',
        name: '  sauvage   edp ',
        brand: 'dior',
        volumeMl: 100,
        quantity: 3,
        retailPrice: 4600,
        sellingPrice: 6200,
        logoId: 'perfume',
      },
    ],
    500
  );
  assert.equal(catalogAfterRestock.length, 2);
  const updated100 = catalogAfterRestock.find((c) => c.volumeMl === 100);
  assert.equal(updated100?.retailPrice, 4600);
  assert.equal(updated100?.sellingPrice, 6200);

  // Editing an existing batch item (same item.id 'it_1') to a new volume/variant must NOT create duplicate catalog IDs
  const catalogAfterVariantEdit = upsertItemsIntoSellCatalog(
    catalogAfterRestock,
    [],
    [
      {
        id: 'it_1',
        name: 'Sauvage EDP',
        brand: 'Dior',
        volumeMl: 200,
        quantity: 1,
        retailPrice: 7000,
        sellingPrice: 9200,
        logoId: 'perfume',
      },
    ],
    600
  );
  assert.equal(catalogAfterVariantEdit.length, 3);
  assert.equal(
    new Set(catalogAfterVariantEdit.map((c) => c.id)).size,
    catalogAfterVariantEdit.length
  );
});

test('filterSellCatalogSuggestions ranks initial-letter matches on name and brand cleanly', () => {
  const catalog = [
    {
      id: 'c1',
      name: 'Bleu de Chanel',
      brand: 'Chanel',
      volumeMl: 100,
      logoId: 'perfume' as const,
      retailPrice: 5000,
      sellingPrice: 6800,
      updatedAt: 300,
    },
    {
      id: 'c2',
      name: 'Sauvage Elixir',
      brand: 'Dior',
      volumeMl: 60,
      logoId: 'perfume' as const,
      retailPrice: 6200,
      sellingPrice: 8000,
      updatedAt: 400,
    },
    {
      id: 'c3',
      name: 'Aqua di Gio',
      brand: 'Armani',
      volumeMl: 100,
      logoId: 'perfume' as const,
      retailPrice: 3800,
      sellingPrice: 5200,
      updatedAt: 200,
    },
  ];

  // Empty query returns no suggestions
  assert.equal(filterSellCatalogSuggestions(catalog, '   ').length, 0);

  // Initial letters "sa" match Sauvage Elixir
  const saMatches = filterSellCatalogSuggestions(catalog, 'sa');
  assert.equal(saMatches.length, 1);
  assert.equal(saMatches[0].name, 'Sauvage Elixir');

  // Initial letters of brand "di" match Dior item
  const diMatches = filterSellCatalogSuggestions(catalog, 'di');
  assert.equal(diMatches.length, 2);
  // Word-prefix "di" in "Aqua di Gio" ranks ahead of brand prefix "Dior"
  assert.equal(diMatches[0].name, 'Aqua di Gio');
  assert.equal(diMatches[1].name, 'Sauvage Elixir');
});

test('normalizeLedgerState preserves Sell Business brand, volumeMl, and persistent catalog', () => {
  const state = createBaseState([
    {
      id: 'sb_perfume',
      name: 'Fragrance Co',
      createdAt: 10,
      batches: [
        {
          id: 'b_1',
          batchNumber: 1,
          purchaseDate: '2026-04-05',
          cardId: creditCard.id,
          shippingFee: 0,
          items: [
            {
              id: 'i_1',
              name: 'Eros EDP',
              brand: 'Versace',
              volumeMl: 100,
              logoId: 'perfume',
              quantity: 2,
              retailPrice: 3500,
              sellingPrice: 4800,
            },
          ],
          createdAt: 100,
        },
      ],
      sales: [
        {
          id: 's_1',
          buyerFriendId: 'f_1',
          buyerName: 'Alex',
          batchId: 'b_1',
          itemId: 'i_1',
          itemName: 'Eros EDP',
          itemBrand: 'Versace',
          itemVolumeMl: 100,
          itemLogoId: 'perfume',
          quantity: 1,
          unitRetailPrice: 3500,
          amount: 4800,
          date: '2026-04-06',
          createdAt: 200,
        },
      ],
      catalog: [
        {
          id: 'cat_1',
          name: 'Eros EDP',
          brand: 'Versace',
          volumeMl: 100,
          logoId: 'perfume',
          retailPrice: 3500,
          sellingPrice: 4800,
          updatedAt: 300,
        },
      ],
    },
  ]);

  const rawJson = exportLedgerJson(state);
  const imported = importLedgerJson(rawJson);
  assert.equal(imported.ok, true);
  if (!imported.ok) return;
  const biz = imported.state.sellBusinesses?.[0];
  assert.ok(biz);
  assert.equal(biz.batches[0].items[0].brand, 'Versace');
  assert.equal(biz.batches[0].items[0].volumeMl, 100);
  assert.equal(biz.sales?.[0].itemBrand, 'Versace');
  assert.equal(biz.sales?.[0].itemVolumeMl, 100);
  assert.equal(biz.catalog?.length, 1);
  assert.equal(biz.catalog?.[0].brand, 'Versace');
  assert.equal(biz.catalog?.[0].volumeMl, 100);
});
