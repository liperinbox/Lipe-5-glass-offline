import test from 'node:test';
import assert from 'node:assert/strict';
import { ComputedTransactionRow } from '../types/ledger';
import {
  buildGroupedTimelineEntries,
  CashflowTimelineItem,
  ResolvedRowTag,
} from './cashflowGrouping';

function makeRow(
  overrides: Partial<ComputedTransactionRow> & {
    id: string;
    date: string;
    type: 'inflow' | 'outflow';
    amount: number;
    runningBalance: number;
  }
): ComputedTransactionRow {
  return {
    description: 'Entry',
    status: 'confirmed',
    createdAt: 1,
    monthKey: overrides.date.slice(0, 7),
    isNegativeBalance: overrides.runningBalance < 0,
    ...overrides,
  };
}

function toTxItem(row: ComputedTransactionRow): CashflowTimelineItem {
  return {
    kind: 'tx',
    key: `tx-${row.id}`,
    date: row.date,
    monthKey: row.monthKey,
    row,
  };
}

const resolveTestTag = (row: ComputedTransactionRow): ResolvedRowTag | null => {
  if (row.sourceKind && row.sourceId) {
    return {
      tagKey: `item:${row.sourceKind}:${row.sourceId}`,
      tagName: row.sourceId,
    };
  }
  if (row.automationId && row.description.trim().toLowerCase() === 'electricity') {
    return {
      tagKey: 'auto:electricity',
      tagName: 'Electricity',
    };
  }
  return null;
};

test('merges 2+ entries with same date, same tag, and same type into a collapsed group with sum and ending balance', () => {
  const rows: ComputedTransactionRow[] = [
    makeRow({
      id: 't1',
      date: '2026-04-10',
      type: 'outflow',
      amount: 120.5,
      runningBalance: 9879.5,
      sourceKind: 'category',
      sourceId: 'food',
      description: 'Morning coffee',
      createdAt: 10,
    }),
    makeRow({
      id: 't2',
      date: '2026-04-10',
      type: 'outflow',
      amount: 250.25,
      runningBalance: 9629.25,
      sourceKind: 'category',
      sourceId: 'food',
      description: 'Lunch bowl',
      createdAt: 20,
    }),
    makeRow({
      id: 't3',
      date: '2026-04-10',
      type: 'outflow',
      amount: 95,
      runningBalance: 9534.25,
      sourceKind: 'category',
      sourceId: 'food',
      description: 'Afternoon snack',
      createdAt: 30,
    }),
  ];

  const grouped = buildGroupedTimelineEntries(rows.map(toTxItem), resolveTestTag);
  assert.equal(grouped.length, 1);
  assert.equal(grouped[0].kind, 'group');
  if (grouped[0].kind === 'group') {
    assert.equal(grouped[0].children.length, 3);
    assert.equal(grouped[0].sumAmount, 465.75);
    assert.equal(grouped[0].endingBalance, 9534.25);
    assert.equal(grouped[0].type, 'outflow');
    assert.equal(grouped[0].descriptionPreview, 'Morning coffee, Lunch bowl +1 more');
    assert.deepEqual(grouped[0].selectableIds, ['t1', 't2', 't3']);
  }
});

test('keeps inflow and outflow separate even when date and tag match', () => {
  const rows: ComputedTransactionRow[] = [
    makeRow({
      id: 'in1',
      date: '2026-04-12',
      type: 'inflow',
      amount: 500,
      runningBalance: 10500,
      sourceKind: 'friend',
      sourceId: 'alex',
      description: 'Paid share',
    }),
    makeRow({
      id: 'in2',
      date: '2026-04-12',
      type: 'inflow',
      amount: 300,
      runningBalance: 10800,
      sourceKind: 'friend',
      sourceId: 'alex',
      description: 'Cab split',
    }),
    makeRow({
      id: 'out1',
      date: '2026-04-12',
      type: 'outflow',
      amount: 200,
      runningBalance: 10600,
      sourceKind: 'friend',
      sourceId: 'alex',
      description: 'Lent cash',
    }),
  ];

  const grouped = buildGroupedTimelineEntries(rows.map(toTxItem), resolveTestTag);
  assert.equal(grouped.length, 2);
  assert.equal(grouped[0].kind, 'group');
  assert.equal(grouped[1].kind, 'tx');
  if (grouped[0].kind === 'group') {
    assert.equal(grouped[0].type, 'inflow');
    assert.equal(grouped[0].sumAmount, 800);
    assert.equal(grouped[0].endingBalance, 10800);
  }
  if (grouped[1].kind === 'tx') {
    assert.equal(grouped[1].row.id, 'out1');
  }
});

test('merges non-consecutive same-date matching entries and anchors at last occurrence balance', () => {
  const rows: ComputedTransactionRow[] = [
    makeRow({
      id: 'f1',
      date: '2026-04-14',
      type: 'outflow',
      amount: 100,
      runningBalance: 9900,
      sourceKind: 'category',
      sourceId: 'food',
      description: 'Breakfast',
    }),
    makeRow({
      id: 'tr1',
      date: '2026-04-14',
      type: 'outflow',
      amount: 50,
      runningBalance: 9850,
      sourceKind: 'category',
      sourceId: 'transport',
      description: 'Grab',
    }),
    makeRow({
      id: 'f2',
      date: '2026-04-14',
      type: 'outflow',
      amount: 200,
      runningBalance: 9650,
      sourceKind: 'category',
      sourceId: 'food',
      description: 'Dinner',
    }),
  ];

  const grouped = buildGroupedTimelineEntries(rows.map(toTxItem), resolveTestTag);
  assert.equal(grouped.length, 2);
  assert.equal(grouped[0].kind, 'tx');
  assert.equal(grouped[1].kind, 'group');
  if (grouped[1].kind === 'group') {
    assert.equal(grouped[1].sumAmount, 300);
    assert.equal(grouped[1].endingBalance, 9650);
    assert.deepEqual(
      grouped[1].children.map((c) => c.id),
      ['f1', 'f2']
    );
  }
});

test('does not merge across different dates, untagged rows, hidden rows, credit-display-only rows, or today marker', () => {
  const items: CashflowTimelineItem[] = [
    toTxItem(
      makeRow({
        id: 'd1',
        date: '2026-04-10',
        type: 'outflow',
        amount: 100,
        runningBalance: 9900,
        sourceKind: 'category',
        sourceId: 'food',
      })
    ),
    {
      kind: 'today',
      key: 'today-2026-04-10',
      date: '2026-04-10',
      monthKey: '2026-04',
      runningBalance: 9900,
    },
    toTxItem(
      makeRow({
        id: 'd2',
        date: '2026-04-11',
        type: 'outflow',
        amount: 100,
        runningBalance: 9800,
        sourceKind: 'category',
        sourceId: 'food',
      })
    ),
    toTxItem(
      makeRow({
        id: 'u1',
        date: '2026-04-11',
        type: 'outflow',
        amount: 50,
        runningBalance: 9750,
        description: 'Untagged 1',
      })
    ),
    toTxItem(
      makeRow({
        id: 'u2',
        date: '2026-04-11',
        type: 'outflow',
        amount: 60,
        runningBalance: 9690,
        description: 'Untagged 2',
      })
    ),
    toTxItem(
      makeRow({
        id: 'h1',
        date: '2026-04-11',
        type: 'outflow',
        amount: 100,
        runningBalance: 9690,
        sourceKind: 'category',
        sourceId: 'food',
        isHidden: true,
      })
    ),
    toTxItem(
      makeRow({
        id: 'c1',
        date: '2026-04-11',
        type: 'inflow',
        amount: 400,
        runningBalance: 9690,
        sourceKind: 'app',
        sourceId: 'gcash',
        isCreditDisplayOnly: true,
      })
    ),
    toTxItem(
      makeRow({
        id: 'c2',
        date: '2026-04-11',
        type: 'inflow',
        amount: 400,
        runningBalance: 9690,
        sourceKind: 'app',
        sourceId: 'gcash',
        isCreditDisplayOnly: true,
      })
    ),
  ];

  const grouped = buildGroupedTimelineEntries(items, resolveTestTag);
  assert.equal(grouped.length, 8);
  assert.equal(grouped[1].kind, 'today');
  assert.equal(grouped.every((g) => g.kind !== 'group'), true);
});

test('merges default automation entries on the same date and marks automation rows non-selectable', () => {
  const rows: ComputedTransactionRow[] = [
    makeRow({
      id: 'a1',
      date: '2026-04-15',
      type: 'outflow',
      amount: 1500,
      runningBalance: 8500,
      automationId: 'rule-1',
      description: 'Electricity',
    }),
    makeRow({
      id: 'a2',
      date: '2026-04-15',
      type: 'outflow',
      amount: 500,
      runningBalance: 8000,
      automationId: 'rule-2',
      description: 'Electricity',
    }),
  ];

  const grouped = buildGroupedTimelineEntries(rows.map(toTxItem), resolveTestTag);
  assert.equal(grouped.length, 1);
  assert.equal(grouped[0].kind, 'group');
  if (grouped[0].kind === 'group') {
    assert.equal(grouped[0].sumAmount, 2000);
    assert.equal(grouped[0].isAllAutomation, true);
    assert.deepEqual(grouped[0].selectableIds, []);
  }
});

test('merges all multiple entries on the same past date into 1 group even across different tags, untagged rows, and mixed types', () => {
  const rows: ComputedTransactionRow[] = [
    makeRow({
      id: 'p1',
      date: '2026-12-05',
      type: 'inflow',
      amount: 1000,
      runningBalance: 11000,
      sourceKind: 'friend',
      sourceId: 'alex',
      description: 'Reimbursement',
      createdAt: 1,
    }),
    makeRow({
      id: 'p2',
      date: '2026-12-05',
      type: 'outflow',
      amount: 350,
      runningBalance: 10650,
      sourceKind: 'category',
      sourceId: 'food',
      description: 'Lunch',
      createdAt: 2,
    }),
    makeRow({
      id: 'p3',
      date: '2026-12-05',
      type: 'outflow',
      amount: 900,
      runningBalance: 9750,
      description: 'Untagged groceries',
      createdAt: 3,
    }),
    // Single entry on another past date stays unmerged
    makeRow({
      id: 'p4',
      date: '2026-12-06',
      type: 'outflow',
      amount: 120,
      runningBalance: 9630,
      sourceKind: 'category',
      sourceId: 'food',
      description: 'Coffee',
      createdAt: 4,
    }),
  ];

  const grouped = buildGroupedTimelineEntries(
    rows.map(toTxItem),
    resolveTestTag,
    undefined,
    '2026-12-13'
  );
  assert.equal(grouped.length, 2);
  assert.equal(grouped[0].kind, 'group');
  assert.equal(grouped[1].kind, 'tx');
  if (grouped[0].kind === 'group') {
    assert.equal(grouped[0].groupKind, 'date');
    assert.equal(grouped[0].children.length, 3);
    assert.equal(grouped[0].hasMixedTypes, true);
    assert.equal(grouped[0].hasMultipleTags, true);
    assert.equal(grouped[0].netDelta, -250);
    assert.equal(grouped[0].type, 'outflow');
    assert.equal(grouped[0].sumAmount, 250);
    assert.equal(grouped[0].endingBalance, 9750);
  }
});

test('keeps different tags separate on today and future dates while merging all entries on past dates', () => {
  const rows: ComputedTransactionRow[] = [
    makeRow({
      id: 'f1',
      date: '2026-12-13',
      type: 'outflow',
      amount: 200,
      runningBalance: 9800,
      sourceKind: 'category',
      sourceId: 'food',
      description: 'Lunch',
    }),
    makeRow({
      id: 'f2',
      date: '2026-12-13',
      type: 'outflow',
      amount: 150,
      runningBalance: 9650,
      sourceKind: 'category',
      sourceId: 'transport',
      description: 'Grab',
    }),
  ];

  const grouped = buildGroupedTimelineEntries(
    rows.map(toTxItem),
    resolveTestTag,
    undefined,
    '2026-12-13'
  );
  assert.equal(grouped.length, 2);
  assert.equal(grouped.every((g) => g.kind === 'tx'), true);
});

test('separates highlighted descriptions from compact descriptions on merged dates', () => {
  const rows: ComputedTransactionRow[] = [
    makeRow({
      id: 'h1',
      date: '2026-12-01',
      type: 'outflow',
      amount: 5000,
      runningBalance: 5000,
      sourceKind: 'category',
      sourceId: 'bills',
      description: 'Rent Payment',
      hearted: true,
    }),
    makeRow({
      id: 'n1',
      date: '2026-12-01',
      type: 'outflow',
      amount: 150,
      runningBalance: 4850,
      sourceKind: 'category',
      sourceId: 'food',
      description: 'Lunch',
    }),
    makeRow({
      id: 'n2',
      date: '2026-12-01',
      type: 'outflow',
      amount: 80,
      runningBalance: 4770,
      sourceKind: 'category',
      sourceId: 'transport',
      description: 'Jeepney',
    }),
  ];

  const grouped = buildGroupedTimelineEntries(
    rows.map(toTxItem),
    resolveTestTag,
    undefined,
    '2026-12-13'
  );
  assert.equal(grouped.length, 1);
  assert.equal(grouped[0].kind, 'group');
  if (grouped[0].kind === 'group') {
    assert.equal(grouped[0].highlightedDescription, 'Rent Payment');
    assert.equal(grouped[0].compactDescription, 'Lunch, Jeepney');
  }
});

test('keeps starting balance row first and unmerged ahead of transactions', () => {
  const items: CashflowTimelineItem[] = [
    {
      kind: 'start',
      key: 'start-2026-12',
      date: '2026-12-01',
      monthKey: '2026-12',
      balance: 15000,
      label: 'Initial Balance',
    },
    toTxItem(
      makeRow({
        id: 's1',
        date: '2026-12-01',
        type: 'outflow',
        amount: 200,
        runningBalance: 14800,
        sourceKind: 'category',
        sourceId: 'food',
        description: 'Coffee',
      })
    ),
    toTxItem(
      makeRow({
        id: 's2',
        date: '2026-12-01',
        type: 'outflow',
        amount: 300,
        runningBalance: 14500,
        sourceKind: 'category',
        sourceId: 'food',
        description: 'Lunch',
      })
    ),
  ];

  const grouped = buildGroupedTimelineEntries(items, resolveTestTag, undefined, '2026-12-13');
  assert.equal(grouped.length, 2);
  assert.equal(grouped[0].kind, 'start');
  assert.equal(grouped[1].kind, 'group');
});

