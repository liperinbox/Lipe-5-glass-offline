import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { CalendarEvent, LedgerState, Transaction } from '../types/ledger';
import { EMPTY_LEDGER_STATE } from './storage';
import {
  buildCalendarDayIndex,
  buildMonthCalendarGrid,
  formatEventTime12h,
  formatReadableCalendarDate,
  sortEventsByNearest,
  syncCalendarTransactions,
} from './calendarSync';

describe('calendarSync utilities', () => {
  it('builds accurate 42-cell calendar grids across leap years and boundary years', () => {
    // Leap year February 2024: Feb 1 is Thursday (col 4), 29 days
    const feb2024 = buildMonthCalendarGrid(2024, 2);
    assert.equal(feb2024.length, 42);
    const feb2024InMonth = feb2024.filter((c) => c.inCurrentMonth);
    assert.equal(feb2024InMonth.length, 29);
    assert.equal(feb2024[4].dateKey, '2024-02-01');
    assert.equal(feb2024[4 + 28].dateKey, '2024-02-29');

    // Non-leap February 2026: Feb 1 is Sunday (col 0), 28 days
    const feb2026 = buildMonthCalendarGrid(2026, 2);
    assert.equal(feb2026.length, 42);
    assert.equal(feb2026[0].dateKey, '2026-02-01');
    assert.equal(feb2026.filter((c) => c.inCurrentMonth).length, 28);

    // Boundary year Jan 1970: leading slots before 1970-01-01 are safely null
    const jan1970 = buildMonthCalendarGrid(1970, 1);
    assert.equal(jan1970.length, 42);
    assert.equal(jan1970[0].dateKey, null);
    assert.equal(jan1970[4].dateKey, '1970-01-01');

    // Boundary year Dec 2999: trailing slots after 2999-12-31 are safely null
    const dec2999 = buildMonthCalendarGrid(2999, 12);
    assert.equal(dec2999.length, 42);
    const dec2999InMonth = dec2999.filter((c) => c.inCurrentMonth);
    assert.equal(dec2999InMonth.length, 31);
    assert.equal(dec2999[dec2999.length - 1].dateKey, null);
  });

  it('formats readable UTC dates and 12-hour event times accurately', () => {
    assert.equal(formatReadableCalendarDate('2026-12-13'), 'Sunday, Dec 13, 2026');
    assert.equal(formatEventTime12h('00:05'), '12:05 AM');
    assert.equal(formatEventTime12h('14:30'), '2:30 PM');
  });

  it('syncs financial calendar events to Cashflow, ignores pure events, and honors calendarEnabled switch', () => {
    const pureEvent: CalendarEvent = {
      id: 'ev_birthday',
      date: '2026-12-18',
      title: 'Team Dinner',
      time: '19:00',
      notes: 'Bring gift',
      createdAt: 1000,
    };
    const financialEvent: CalendarEvent = {
      id: 'ev_concert',
      date: '2026-12-20',
      title: 'Concert Tickets',
      reflectInCashflow: true,
      txType: 'outflow',
      amount: 3500,
      createdAt: 2000,
    };
    const existingManualTx: Transaction = {
      id: 'tx_manual_1',
      date: '2026-12-13',
      description: 'Coffee',
      type: 'outflow',
      amount: 180,
      status: 'confirmed',
      createdAt: 500,
    };

    const baseState: LedgerState = {
      ...EMPTY_LEDGER_STATE,
      rootMonth: '2026-12',
      transactions: [existingManualTx],
      calendarEnabled: true,
      calendarEvents: [pureEvent, financialEvent],
    };

    // 1. Active calendar creates 1 synced Cashflow row for the financial event only
    const syncedOn = syncCalendarTransactions(baseState, '2026-12-13');
    assert.equal(syncedOn.transactions.length, 2);
    const syncedTx = syncedOn.transactions.find((t) => t.calendarEventId === 'ev_concert');
    assert.ok(syncedTx);
    assert.equal(syncedTx.amount, 3500);
    assert.equal(syncedTx.type, 'outflow');
    assert.equal(syncedTx.status, 'pending');
    assert.equal(syncedTx.description, 'Concert Tickets');

    // 2. Editing the event updates the synced Cashflow row without duplicating
    const editedState: LedgerState = {
      ...syncedOn,
      calendarEvents: [
        pureEvent,
        { ...financialEvent, title: 'VIP Concert Tickets', amount: 5200, date: '2026-12-12' },
      ],
    };
    const syncedEdited = syncCalendarTransactions(editedState, '2026-12-13');
    assert.equal(syncedEdited.transactions.length, 2);
    const updatedTx = syncedEdited.transactions.find((t) => t.calendarEventId === 'ev_concert');
    assert.ok(updatedTx);
    assert.equal(updatedTx.description, 'VIP Concert Tickets');
    assert.equal(updatedTx.amount, 5200);
    assert.equal(updatedTx.status, 'confirmed');

    // 3. Toggling calendarEnabled OFF strips synced Cashflow rows while preserving calendarEvents & manual rows
    const syncedOff = syncCalendarTransactions(
      { ...syncedEdited, calendarEnabled: false },
      '2026-12-13'
    );
    assert.equal(syncedOff.transactions.length, 1);
    assert.equal(syncedOff.transactions[0].id, 'tx_manual_1');
    assert.equal(syncedOff.calendarEvents?.length, 2);

    // 4. Toggling calendarEnabled back ON restores the synced Cashflow row cleanly
    const syncedRestored = syncCalendarTransactions(
      { ...syncedOff, calendarEnabled: true },
      '2026-12-13'
    );
    assert.equal(syncedRestored.transactions.length, 2);
    assert.equal(
      syncedRestored.transactions.filter((t) => t.calendarEventId === 'ev_concert').length,
      1
    );
  });

  it('aggregates daily events and Cashflow totals accurately excluding hidden rows', () => {
    const events: CalendarEvent[] = [
      { id: 'e2', date: '2026-12-15', title: 'Late meeting', time: '16:00', createdAt: 10 },
      { id: 'e1', date: '2026-12-15', title: 'Morning standup', time: '09:00', createdAt: 20 },
    ];
    const txs: Transaction[] = [
      {
        id: 't1',
        date: '2026-12-15',
        description: 'Client payment',
        type: 'inflow',
        amount: 10000,
        status: 'pending',
        createdAt: 1,
      },
      {
        id: 't2',
        date: '2026-12-15',
        description: 'Lunch',
        type: 'outflow',
        amount: 450,
        status: 'pending',
        createdAt: 2,
      },
      {
        id: 't3',
        date: '2026-12-15',
        description: 'Hidden expense',
        type: 'outflow',
        amount: 999,
        status: 'pending',
        hidden: true,
        createdAt: 3,
      },
    ];

    const index = buildCalendarDayIndex(events, txs);
    const day = index.get('2026-12-15');
    assert.ok(day);
    assert.equal(day.eventCount, 2);
    assert.equal(day.events[0].id, 'e1'); // sorted by time ascending
    assert.equal(day.totalInflow, 10000);
    assert.equal(day.totalOutflow, 450); // hidden row excluded
  });

  it('orders events nearest upcoming first, then most recent past events below', () => {
    const events: CalendarEvent[] = [
      { id: 'far', date: '2027-02-10', title: 'Trip', amount: 12000, createdAt: 1 },
      { id: 'old-past', date: '2026-11-05', title: 'Old Dinner', amount: 1000, createdAt: 2 },
      { id: 'near', date: '2026-12-28', title: 'Birthday', amount: 3000, createdAt: 3 },
      { id: 'recent-past', date: '2026-12-20', title: 'Party', amount: 2500, createdAt: 4 },
      { id: 'today', date: '2026-12-26', title: 'Meetup', amount: 500, createdAt: 5 },
    ];

    const sorted = sortEventsByNearest(events, '2026-12-26');
    assert.deepEqual(
      sorted.map((e) => e.id),
      ['today', 'near', 'far', 'recent-past', 'old-past']
    );
  });
});
