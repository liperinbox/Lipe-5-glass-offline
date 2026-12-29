import assert from 'node:assert/strict';
import test from 'node:test';
import { FinanceBankTransaction, UserApp, UserCard, UserFriend } from '../types/ledger';
import {
  buildDeficitRescuePlan,
  buildFriendBorrowLoanEntries,
  formatDeficitRescueDescription,
} from './deficitRescue';

const makeCreditCard = (overrides: Partial<UserCard> & { id: string; name: string }): UserCard => ({
  kind: 'credit',
  presetId: 'credit-obsidian',
  variantColor: '#121212',
  creditLimit: 50000,
  statementDay: 10,
  dueDay: 25,
  billingCycleEndDay: 9,
  creditUsageMode: 'both',
  createdAt: 1,
  ...overrides,
});

const makeFriend = (id: string, name: string): UserFriend => ({
  id,
  name,
  color: '#31b5ff',
  logoId: 'human-01',
  createdAt: 1,
});

test('ranks Cash Loan cards by lowest interest and farthest due date, excluding credit-only cards', () => {
  const todayKey = '2026-05-12';
  const deficitDate = '2026-05-18';

  const creditOnlyCard = makeCreditCard({
    id: 'card-credit-only',
    name: 'Credit Only Card',
    creditUsageMode: 'credit',
    creditLimit: 100000,
    statementDay: 11,
    dueDay: 28,
  });

  const shorterRunwayCard = makeCreditCard({
    id: 'card-short',
    name: 'Short Runway Card',
    creditUsageMode: 'cash_loan',
    creditLimit: 30000,
    statementDay: 20,
    dueDay: 25,
    billingCycleEndDay: 19,
  });

  const longerRunwayCard = makeCreditCard({
    id: 'card-long',
    name: 'Long Runway Card',
    creditUsageMode: 'both',
    creditLimit: 30000,
    statementDay: 10,
    dueDay: 28,
    billingCycleEndDay: 9,
  });

  const friend = makeFriend('friend-1', 'Alex');

  const plan = buildDeficitRescuePlan({
    deficitAmount: 8500,
    deficitDate,
    todayKey,
    cards: [creditOnlyCard, shorterRunwayCard, longerRunwayCard],
    financeTransactions: [],
    transactions: [],
    friends: [friend],
  });

  // Credit-only card must NOT be suggested for Cash Loan
  assert.equal(
    plan.eligibleCards.some((c) => c.card.id === 'card-credit-only'),
    false
  );
  assert.equal(plan.actions.length, 3);

  // Action 1: Best card with longest runway
  assert.equal(plan.actions[0].rank, 1);
  assert.equal(plan.actions[0].legs[0].kind, 'card_cash_loan');
  if (plan.actions[0].legs[0].kind === 'card_cash_loan') {
    assert.equal(plan.actions[0].legs[0].card.id, 'card-long');
    assert.equal(plan.actions[0].legs[0].amount, 8500);
  }
  assert.equal(plan.actions[0].coversFullDeficit, true);

  // Action 2: Borrow from Friend (0% interest, due 1 month after deficit date)
  assert.equal(plan.actions[1].rank, 2);
  assert.equal(plan.actions[1].legs[0].kind, 'friend_borrow');
  if (plan.actions[1].legs[0].kind === 'friend_borrow') {
    assert.equal(plan.actions[1].legs[0].friend.id, 'friend-1');
    assert.equal(plan.actions[1].legs[0].firstDueDate, '2026-06-18');
  }

  // Action 3: Second covering card
  assert.equal(plan.actions[2].rank, 3);
  assert.equal(plan.actions[2].legs[0].kind, 'card_cash_loan');
  if (plan.actions[2].legs[0].kind === 'card_cash_loan') {
    assert.equal(plan.actions[2].legs[0].card.id, 'card-short');
  }
});

test('prioritizes lower-interest partial cards first in mixed multi-card templates even when a pricier card could cover 100%', () => {
  const todayKey = '2026-05-12';
  const deficitDate = '2026-05-20';

  // Card 1: lowest interest (0%), only ₱5,000 available
  const cheapCard1 = makeCreditCard({
    id: 'card-0pct',
    name: 'Zero Card',
    creditUsageMode: 'cash_loan',
    creditLimit: 5000,
    defaultMonthlyInterestPct: 0,
  });

  // Card 2: 2nd lowest interest (1%), only ₱3,000 available
  const midCard2 = makeCreditCard({
    id: 'card-1pct',
    name: 'OnePct Card',
    creditUsageMode: 'both',
    creditLimit: 3000,
    defaultMonthlyInterestPct: 1,
  });

  // Card 3: higher interest (2%), ₱20,000 available (could cover ₱10,000 alone, but costs much more!)
  const expensiveCard3 = makeCreditCard({
    id: 'card-2pct',
    name: 'TwoPct Card',
    creditUsageMode: 'both',
    creditLimit: 20000,
    defaultMonthlyInterestPct: 2,
  });

  const plan = buildDeficitRescuePlan({
    deficitAmount: 10000,
    deficitDate,
    todayKey,
    cards: [expensiveCard3, midCard2, cheapCard1],
    financeTransactions: [],
    transactions: [],
    friends: [makeFriend('f1', 'Sam')],
  });

  assert.equal(plan.actions.length, 3);
  const best = plan.actions[0];
  assert.equal(best.strategy, 'split_cards');
  assert.equal(best.coversFullDeficit, true);
  assert.equal(best.totalCovered, 10000);
  // Uses ALL ₱5,000 of 0% card + ALL ₱3,000 of 1% card + ONLY remaining ₱2,000 on 2% card
  assert.equal(best.legs.length, 3);
  assert.equal(best.legs[0].kind, 'card_cash_loan');
  assert.equal(best.legs[1].kind, 'card_cash_loan');
  assert.equal(best.legs[2].kind, 'card_cash_loan');
  if (
    best.legs[0].kind === 'card_cash_loan' &&
    best.legs[1].kind === 'card_cash_loan' &&
    best.legs[2].kind === 'card_cash_loan'
  ) {
    assert.equal(best.legs[0].card.id, 'card-0pct');
    assert.equal(best.legs[0].amount, 5000);
    assert.equal(best.legs[1].card.id, 'card-1pct');
    assert.equal(best.legs[1].amount, 3000);
    assert.equal(best.legs[2].card.id, 'card-2pct');
    assert.equal(best.legs[2].amount, 2000);
  }
  // Total payable: 5000 + 3030 + 2040 = 10070 (saving ₱130 vs 10200 on Card 3 alone!)
  assert.equal(best.totalPayable, 10070);

  // Action 2: Borrow from Friend
  assert.equal(plan.actions[1].strategy, 'friend_borrow');
  // Action 3: 3-Month Mixed Cash Loan (also mixed 3 cards!)
  assert.equal(plan.actions[2].strategy, 'split_cards');
  assert.equal(plan.actions[2].legs.length, 3);
  assert.equal(plan.actions[2].legs[0].terms, 3);
});

test('proposes hybrid Mixed Cards + Friend action when total available card cash is smaller than deficit', () => {
  const todayKey = '2026-05-12';
  const deficitDate = '2026-05-20';

  const lowCreditCard = makeCreditCard({
    id: 'card-low',
    name: 'Low Limit Card',
    creditUsageMode: 'cash_loan',
    creditLimit: 5000,
    statementDay: 10,
    dueDay: 28,
    billingCycleEndDay: 9,
  });

  // Already has 2,000 unpaid charge -> only 3,000 available
  const finTxs: FinanceBankTransaction[] = [
    {
      id: 'ft-1',
      bankAppId: 'card-low',
      date: '2026-05-05',
      dueDate: '2026-05-28',
      type: 'outflow',
      category: 'Card Charge',
      amount: 2000,
      delta: -2000,
      note: 'Prior purchase',
      createdAt: 1,
    },
  ];

  const friend = makeFriend('friend-1', 'Jamie');

  const plan = buildDeficitRescuePlan({
    deficitAmount: 7000,
    deficitDate,
    todayKey,
    cards: [lowCreditCard],
    financeTransactions: finTxs,
    transactions: [],
    friends: [friend],
  });

  assert.equal(plan.actions.length, 3);
  // Best action should be Hybrid: 3,000 from card + 4,000 from friend -> 100% covered
  const best = plan.actions[0];
  assert.equal(best.strategy, 'hybrid_card_friend');
  assert.equal(best.coversFullDeficit, true);
  assert.equal(best.totalCovered, 7000);
  assert.equal(best.legs.length, 2);
  assert.equal(best.legs[0].kind, 'card_cash_loan');
  assert.equal(best.legs[0].amount, 3000);
  assert.equal(best.legs[1].kind, 'friend_borrow');
  assert.equal(best.legs[1].amount, 4000);

  // Action 2: Full friend borrow
  assert.equal(plan.actions[1].strategy, 'friend_borrow');
  assert.equal(plan.actions[1].totalCovered, 7000);

  // Action 3: Partial card cash loan (self-funded first)
  assert.equal(plan.actions[2].strategy, 'partial_card');
  assert.equal(plan.actions[2].totalCovered, 3000);
  assert.equal(plan.actions[2].remainingShortfall, 4000);
});

test('proposes 2-card split when combined card available credit covers deficit', () => {
  const cardA = makeCreditCard({
    id: 'card-a',
    name: 'Card A',
    creditUsageMode: 'cash_loan',
    creditLimit: 6000,
    defaultMonthlyInterestPct: 0.5,
  });
  const cardB = makeCreditCard({
    id: 'card-b',
    name: 'Card B',
    creditUsageMode: 'both',
    creditLimit: 5000,
    defaultMonthlyInterestPct: 1.5,
  });

  const plan = buildDeficitRescuePlan({
    deficitAmount: 9000,
    deficitDate: '2026-05-25',
    todayKey: '2026-05-12',
    cards: [cardB, cardA],
    financeTransactions: [],
    transactions: [],
    friends: [makeFriend('f1', 'Sam')],
  });

  assert.equal(plan.actions.length, 3);
  assert.equal(plan.actions[0].strategy, 'split_cards');
  assert.equal(plan.actions[0].coversFullDeficit, true);
  if (
    plan.actions[0].legs[0].kind === 'card_cash_loan' &&
    plan.actions[0].legs[1].kind === 'card_cash_loan'
  ) {
    assert.equal(plan.actions[0].legs[0].card.id, 'card-a');
    assert.equal(plan.actions[0].legs[0].amount, 6000);
    assert.equal(plan.actions[0].legs[1].card.id, 'card-b');
    assert.equal(plan.actions[0].legs[1].amount, 3000);
  }
});

test('falls back cleanly to 3 friend options when no Cash Loan cards are available', () => {
  const plan = buildDeficitRescuePlan({
    deficitAmount: 4000,
    deficitDate: '2026-05-20',
    todayKey: '2026-05-12',
    cards: [],
    financeTransactions: [],
    transactions: [],
    friends: [makeFriend('f1', 'Alex'), makeFriend('f2', 'Pat')],
  });

  assert.equal(plan.actions.length, 3);
  assert.equal(plan.actions[0].legs[0].kind, 'friend_borrow');
  assert.equal(plan.actions[1].legs[0].kind, 'friend_borrow');
  assert.equal(plan.actions[1].legs[0].terms, 2);
  assert.equal(plan.actions[2].legs[0].kind, 'friend_borrow');
  if (plan.actions[2].legs[0].kind === 'friend_borrow') {
    assert.equal(plan.actions[2].legs[0].friend.id, 'f2');
  }
});

test('formatDeficitRescueDescription and buildFriendBorrowLoanEntries apply exact "deficit of (date)" description', () => {
  const autoDesc = formatDeficitRescueDescription('2026-05-20');
  assert.equal(autoDesc, 'deficit of May 20, 2026');

  const friend = makeFriend('friend-9', 'Mika');
  const bank: UserApp = {
    id: 'bank-1',
    name: 'Main Bank',
    kind: 'savings',
    color: '#0284c7',
    createdAt: 1,
  };

  const entries = buildFriendBorrowLoanEntries({
    friend,
    amount: 5000,
    actionDate: '2026-05-12',
    dueDates: ['2026-06-20', '2026-07-20'],
    depositBank: bank,
    exactDescription: autoDesc,
    todayKey: '2026-05-12',
  });

  assert.equal(entries.length, 3);
  const [inflow, out1, out2] = entries;
  assert.equal(inflow.type, 'inflow');
  assert.equal(inflow.description, 'deficit of May 20, 2026');
  assert.equal(inflow.amount, 5000);
  assert.equal(inflow.status, 'confirmed');
  assert.equal(inflow.sourceKind, 'friend');
  assert.equal(inflow.sourceId, 'friend-9');
  assert.equal(inflow.loanDepositBankId, 'bank-1');
  assert.equal(inflow.isLoan, true);

  assert.equal(out1.type, 'outflow');
  assert.equal(out1.description, 'deficit of May 20, 2026 (Due 1/2)');
  assert.equal(out1.amount, 2500);
  assert.equal(out1.date, '2026-06-20');
  assert.equal(out1.status, 'pending');
  assert.equal(out1.sourceKind, 'friend');
  assert.equal(out1.sourceId, 'friend-9');
  assert.equal(out1.loanGroupId, inflow.loanGroupId);

  assert.equal(out2.type, 'outflow');
  assert.equal(out2.description, 'deficit of May 20, 2026 (Due 2/2)');
  assert.equal(out2.amount, 2500);
  assert.equal(out2.date, '2026-07-20');
  assert.equal(out2.loanGroupId, inflow.loanGroupId);
});
