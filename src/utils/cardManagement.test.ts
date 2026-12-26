import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CARD_PRESETS,
  VALID_CARD_PRESET_IDS,
  computeAvailableCreditByUsageMode,
  getCardPreset,
} from './cardManagement';
import { getCard3DSurface } from '../components/RealisticCard3D';
import type { FinanceBankTransaction, UserCard } from '../types/ledger';

test('blood gradient red credit and debit presets are registered', () => {
  assert.equal(VALID_CARD_PRESET_IDS.has('credit-blood'), true);
  assert.equal(VALID_CARD_PRESET_IDS.has('debit-blood'), true);

  const creditBlood = getCardPreset('credit-blood');
  const debitBlood = getCardPreset('debit-blood');

  assert.ok(creditBlood);
  assert.ok(debitBlood);
  assert.equal(creditBlood.kind, 'credit');
  assert.equal(debitBlood.kind, 'debit');
  assert.equal(creditBlood.themeKey, 'blood');
  assert.equal(debitBlood.themeKey, 'blood');

  assert.equal(
    CARD_PRESETS.some((p) => p.id === 'credit-blood'),
    true
  );
  assert.equal(
    CARD_PRESETS.some((p) => p.id === 'debit-blood'),
    true
  );
});

test('blood gradient red 3D card surface uses blood red gradient', () => {
  const creditSurface = getCard3DSurface('credit-blood');
  const debitSurface = getCard3DSurface('debit-blood');

  assert.match(creditSurface.gradient, /^linear-gradient\(/);
  assert.match(creditSurface.gradient, /#dc1c2e/i);
  assert.match(creditSurface.gradient, /#3d0308/i);
  assert.equal(creditSurface.textColor, '#ffffff');
  assert.equal(debitSurface.gradient, creditSurface.gradient);
});

test('computeAvailableCreditByUsageMode splits credit, cash_loan, both, and total accurately', () => {
  const cards: UserCard[] = [
    {
      id: 'c-credit',
      presetId: 'credit-sky',
      kind: 'credit',
      name: 'BPI Credit Only',
      variantColor: '#0ea5e9',
      creditLimit: 50000,
      creditUsageMode: 'credit',
      createdAt: 1,
    },
    {
      id: 'c-cash',
      presetId: 'credit-amber',
      kind: 'credit',
      name: 'Metro Cash Loan',
      variantColor: '#f59e0b',
      creditLimit: 30000,
      creditUsageMode: 'cash_loan',
      createdAt: 2,
    },
    {
      id: 'c-both',
      presetId: 'credit-obsidian',
      kind: 'credit',
      name: 'UB Flexible',
      variantColor: '#121212',
      creditLimit: 40000,
      creditUsageMode: 'both',
      createdAt: 3,
    },
    {
      id: 'c-default',
      presetId: 'credit-rose',
      kind: 'credit',
      name: 'Legacy Default Card',
      variantColor: '#f8bbd0',
      creditLimit: 20000,
      createdAt: 4,
    },
    {
      id: 'd-ignore',
      presetId: 'debit-emerald',
      kind: 'debit',
      name: 'Debit Card',
      variantColor: '#10b981',
      createdAt: 5,
    },
  ];

  const financeTxs: FinanceBankTransaction[] = [
    {
      id: 'ft-1',
      bankAppId: 'c-credit',
      date: '2026-12-20',
      type: 'outflow',
      category: 'Card Charge',
      amount: 10000,
      delta: -10000,
      note: 'Groceries',
      createdAt: 10,
    },
    {
      id: 'ft-2',
      bankAppId: 'c-cash',
      date: '2026-12-20',
      type: 'outflow',
      category: 'Cash Loan',
      amount: 5000,
      delta: -5000,
      note: 'Cash loan',
      isCashLoan: true,
      createdAt: 11,
    },
  ];

  const breakdown = computeAvailableCreditByUsageMode(
    cards,
    financeTxs,
    '2026-12-25',
    [],
    new Set()
  );

  assert.equal(breakdown.credit.total, 40000);
  assert.equal(breakdown.credit.cards.length, 1);
  assert.equal(breakdown.cash.total, 25000);
  assert.equal(breakdown.cash.cards.length, 1);
  assert.equal(breakdown.both.total, 60000);
  assert.equal(breakdown.both.cards.length, 2);
  assert.equal(breakdown.totalAvailableCredit, 125000);
  assert.equal(breakdown.totalCreditLimit, 140000);
});

test('gracePeriodDays calculates exact due dates starting from statement date across month boundaries', async () => {
  const {
    computeCreditCardChargeDueDate,
    computeCreditCardInstallmentDueDates,
    formatCardDueScheduleLabel,
    isCardScheduledDueDate,
  } = await import('./cardManagement');

  const graceCard: UserCard = {
    id: 'c-grace',
    presetId: 'credit-sky',
    kind: 'credit',
    name: 'Grace Card',
    variantColor: '#0ea5e9',
    creditLimit: 50000,
    billingCycleStartDay: 12,
    billingCycleEndDay: 10,
    statementDay: 11,
    gracePeriodDays: 20,
    defaultMonthlyInterestPct: 1.5,
    createdAt: 1,
  };

  // Charge on Jan 5 -> cuts Jan 10 -> Statement Jan 11 + 20 days = Jan 31
  assert.equal(computeCreditCardChargeDueDate(graceCard, '2026-01-05'), '2026-01-31');

  // Charge on Jan 15 -> cuts Feb 10 -> Statement Feb 11 + 20 days = Mar 3 (non-leap year 2026)
  assert.equal(computeCreditCardChargeDueDate(graceCard, '2026-01-15'), '2026-03-03');

  // 3-term installment starting Jan 5 -> Jan 11+20d (Jan 31), Feb 11+20d (Mar 3), Mar 11+20d (Mar 31)
  assert.deepEqual(computeCreditCardInstallmentDueDates(graceCard, '2026-01-05', 3), [
    '2026-01-31',
    '2026-03-03',
    '2026-03-31',
  ]);

  assert.equal(isCardScheduledDueDate(graceCard, '2026-03-03'), true);
  assert.equal(isCardScheduledDueDate(graceCard, '2026-03-04'), false);
  assert.equal(formatCardDueScheduleLabel(graceCard), 'Due +20d after bill');
});


