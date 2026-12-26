import assert from 'node:assert/strict';
import test from 'node:test';
import { LedgerState } from '../types/ledger';
import {
  buildRecentUsageFromLedgerState,
  sortByRecentUse,
  sortMixedByRecentUse,
} from './recentUsage';

function createBaseState(): LedgerState {
  return {
    rootMonth: '2026-04',
    rootBalance: 10000,
    manualOverrides: {},
    transactions: [],
    cards: [
      {
        id: 'card-1',
        presetId: 'credit-obsidian',
        kind: 'credit',
        name: 'BPI',
        variantColor: '#121212',
        creditLimit: 50000,
        createdAt: 100,
      },
      {
        id: 'card-2',
        presetId: 'credit-sky',
        kind: 'credit',
        name: 'RCBC',
        variantColor: '#31b5ff',
        creditLimit: 80000,
        createdAt: 200,
      },
      {
        id: 'card-3',
        presetId: 'credit-rose',
        kind: 'credit',
        name: 'UnionBank',
        variantColor: '#F8BBD0',
        creditLimit: 60000,
        createdAt: 300,
      },
    ],
    friends: [
      { id: 'f-1', name: 'Ana', logoId: 'human-1', color: '#31b5ff', createdAt: 100 },
      { id: 'f-2', name: 'Ben', logoId: 'human-2', color: '#31b5ff', createdAt: 200 },
      { id: 'f-3', name: 'Cara', logoId: 'human-3', color: '#31b5ff', createdAt: 300 },
    ],
    apps: [
      { id: 'app-1', kind: 'savings', name: 'GCash', color: '#31b5ff', createdAt: 100 },
      { id: 'app-2', kind: 'savings', name: 'Maya', color: '#22c55e', createdAt: 200 },
    ],
    categories: [
      { id: 'cat-1', name: 'Food', color: '#31b5ff', createdAt: 100 },
      { id: 'cat-2', name: 'Bills', color: '#31b5ff', createdAt: 200 },
    ],
    financeTransactions: [],
    businessLoans: [],
    sellBusinesses: [],
  };
}

test('buildRecentUsageFromLedgerState and sortByRecentUse put most recently used items first and preserve unused order', () => {
  const state = createBaseState();
  state.transactions = [
    {
      id: 'tx-1',
      date: '2026-04-01',
      description: 'Lunch',
      type: 'outflow',
      amount: 300,
      status: 'confirmed',
      createdAt: 1000,
      sourceKind: 'category',
      sourceId: 'cat-2',
      paymentMethodAppId: 'app-2',
      descriptionTags: ['friend:f-2'],
    },
    {
      id: 'tx-2',
      date: '2026-04-05',
      description: 'Charge',
      type: 'outflow',
      amount: 1200,
      status: 'confirmed',
      createdAt: 2000,
      cardId: 'card-3',
    },
  ];
  state.businessLoans = [
    {
      id: 'bl-1',
      borrowerFriendId: 'f-3',
      name: 'Cara Loan',
      principalAmount: 5000,
      happeningDate: '2026-04-10',
      fundingSourceKind: 'card',
      fundingSourceId: 'card-1',
      cardInterestPct: 0,
      profitInterestPct: 5,
      terms: 1,
      createdAt: 3000,
    },
  ];
  state.financeTransactions = [
    {
      id: 'ft-1',
      bankAppId: 'card-2',
      date: '2026-04-12',
      type: 'outflow',
      category: 'Card Charge',
      amount: 2500,
      delta: -2500,
      createdAt: 5000,
    },
  ];

  const usageMap = buildRecentUsageFromLedgerState(state);

  const sortedCards = sortByRecentUse(state.cards ?? [], 'card', usageMap);
  assert.deepEqual(
    sortedCards.map((c) => c.id),
    ['card-2', 'card-1', 'card-3']
  );

  const sortedFriends = sortByRecentUse(state.friends ?? [], 'friend', usageMap);
  assert.deepEqual(
    sortedFriends.map((f) => f.id),
    ['f-3', 'f-2', 'f-1']
  );

  const sortedApps = sortByRecentUse(state.apps ?? [], 'app', usageMap);
  assert.deepEqual(
    sortedApps.map((a) => a.id),
    ['app-2', 'app-1']
  );

  const sortedCategories = sortByRecentUse(state.categories ?? [], 'category', usageMap);
  assert.deepEqual(
    sortedCategories.map((c) => c.id),
    ['cat-2', 'cat-1']
  );
});

test('sortMixedByRecentUse orders mixed-kind options by latest timestamp descending', () => {
  const usageMap: Record<string, number> = {
    'app:app-1': 2000,
    'card:card-2': 5000,
    'friend:f-1': 3500,
  };

  const mixed = [
    { kind: 'app' as const, id: 'app-1' },
    { kind: 'card' as const, id: 'card-1' },
    { kind: 'card' as const, id: 'card-2' },
    { kind: 'friend' as const, id: 'f-1' },
  ];

  const sorted = sortMixedByRecentUse(mixed, usageMap);
  assert.deepEqual(
    sorted.map((m) => `${m.kind}:${m.id}`),
    ['card:card-2', 'friend:f-1', 'app:app-1', 'card:card-1']
  );
});
