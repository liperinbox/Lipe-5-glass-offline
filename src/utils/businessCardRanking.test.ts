import assert from 'node:assert/strict';
import { UserCard } from '../types/ledger';
import {
  evaluateCreditCardForTransaction,
  formatCardInterestLabel,
  rankBusinessFundingSources,
} from './businessCardRanking';

function makeCard(overrides: Partial<UserCard> & { id: string; name: string }): UserCard {
  return {
    presetId: 'credit-obsidian',
    kind: 'credit',
    variantColor: '#121212',
    creditLimit: 50000,
    statementDay: 11,
    dueDay: 28,
    createdAt: 1,
    ...overrides,
  };
}

// 1. Best statement date + farthest due date wins when interest is tied (0%)
{
  const txDate = '2026-12-26';
  // Card A: statement 25th -> Dec 26 is right AFTER cutoff (24th) -> Jan 25 stmt -> Feb 15 due (51d)
  const cardA = makeCard({
    id: 'card-a',
    name: 'Card A (Just Cut)',
    statementDay: 25,
    gracePeriodDays: 21,
    defaultMonthlyInterestPct: 0,
  });
  // Card B: statement 28th -> Dec 26 is BEFORE cutoff (27th) -> Dec 28 stmt -> Jan 18 due (23d)
  const cardB = makeCard({
    id: 'card-b',
    name: 'Card B (Cutoff Soon)',
    statementDay: 28,
    gracePeriodDays: 21,
    defaultMonthlyInterestPct: 0,
  });

  const ranked = rankBusinessFundingSources([
    {
      id: cardB.id,
      name: cardB.name,
      availableCredit: 50000,
      creditLimit: 50000,
      ...evaluateCreditCardForTransaction(cardB, txDate, 50000, 50000, 5000),
    },
    {
      id: cardA.id,
      name: cardA.name,
      availableCredit: 50000,
      creditLimit: 50000,
      ...evaluateCreditCardForTransaction(cardA, txDate, 50000, 50000, 5000),
    },
  ]);

  assert.equal(ranked[0].id, 'card-a');
  assert.equal(ranked[0].dueDate, '2027-02-15');
  assert.equal(ranked[0].daysUntilDue, 51);
  assert.equal(ranked[0].isBest, true);
  assert.equal(ranked[1].id, 'card-b');
  assert.equal(ranked[1].dueDate, '2027-01-18');
  assert.equal(ranked[1].daysUntilDue, 23);
  assert.equal(ranked[1].isBest, false);
}

// 2. Lesser interest beats higher interest even if due date is slightly farther
{
  const txDate = '2026-12-26';
  const lowInterest = makeCard({
    id: 'low-int',
    name: 'Zero Card',
    statementDay: 28,
    gracePeriodDays: 21,
    defaultMonthlyInterestPct: 0,
  });
  const highInterest = makeCard({
    id: 'high-int',
    name: 'High Interest Card',
    statementDay: 25,
    gracePeriodDays: 25,
    defaultMonthlyInterestPct: 1.5,
  });

  const ranked = rankBusinessFundingSources([
    {
      id: highInterest.id,
      name: highInterest.name,
      availableCredit: 50000,
      creditLimit: 50000,
      ...evaluateCreditCardForTransaction(highInterest, txDate, 50000, 50000, 10000),
    },
    {
      id: lowInterest.id,
      name: lowInterest.name,
      availableCredit: 50000,
      creditLimit: 50000,
      ...evaluateCreditCardForTransaction(lowInterest, txDate, 50000, 50000, 10000),
    },
  ]);

  assert.equal(ranked[0].id, 'low-int');
  assert.equal(ranked[0].interestPct, 0);
  assert.equal(ranked[1].id, 'high-int');
  assert.equal(ranked[1].interestPct, 1.5);
}

// 3. Best statement date breaks tie when interest and due date are equal
{
  const txDate = '2026-12-26';
  // Card 1: stmt Jan 25 (30d), due Feb 15 (51d)
  const cardLaterStmt = makeCard({
    id: 'later-stmt',
    name: 'Later Statement',
    statementDay: 25,
    dueDay: 15,
    defaultMonthlyInterestPct: 0,
  });
  // Card 2: stmt Jan 15 (20d), due Feb 15 (51d) -> grace 31d
  const cardEarlierStmt = makeCard({
    id: 'earlier-stmt',
    name: 'Earlier Statement',
    statementDay: 15,
    gracePeriodDays: 31,
    defaultMonthlyInterestPct: 0,
  });

  const ranked = rankBusinessFundingSources([
    {
      id: cardEarlierStmt.id,
      name: cardEarlierStmt.name,
      availableCredit: 50000,
      creditLimit: 50000,
      ...evaluateCreditCardForTransaction(cardEarlierStmt, txDate, 50000, 50000, 5000),
    },
    {
      id: cardLaterStmt.id,
      name: cardLaterStmt.name,
      availableCredit: 50000,
      creditLimit: 50000,
      ...evaluateCreditCardForTransaction(cardLaterStmt, txDate, 50000, 50000, 5000),
    },
  ]);

  assert.equal(ranked[0].daysUntilDue, ranked[1].daysUntilDue);
  assert.equal(ranked[0].id, 'later-stmt');
}

// 4. Over-limit card drops below usable card but stays selectable in list
{
  const txDate = '2026-12-26';
  const maxedCard = makeCard({
    id: 'maxed',
    name: 'Maxed Zero Card',
    statementDay: 25,
    gracePeriodDays: 25,
    defaultMonthlyInterestPct: 0,
  });
  const usableCard = makeCard({
    id: 'usable',
    name: 'Usable Card',
    statementDay: 28,
    gracePeriodDays: 15,
    defaultMonthlyInterestPct: 1,
  });

  const ranked = rankBusinessFundingSources([
    {
      id: maxedCard.id,
      name: maxedCard.name,
      availableCredit: 2000,
      creditLimit: 50000,
      ...evaluateCreditCardForTransaction(maxedCard, txDate, 2000, 50000, 10000),
    },
    {
      id: usableCard.id,
      name: usableCard.name,
      availableCredit: 30000,
      creditLimit: 50000,
      ...evaluateCreditCardForTransaction(usableCard, txDate, 30000, 50000, 10000),
    },
  ]);

  assert.equal(ranked.length, 2);
  assert.equal(ranked[0].id, 'usable');
  assert.equal(ranked[0].isBest, true);
  assert.equal(ranked[1].id, 'maxed');
  assert.equal(ranked[1].canCover, false);
}

// 5. Interest label formatting
assert.equal(formatCardInterestLabel(0), '0%/mo');
assert.equal(formatCardInterestLabel(1.5), '1.5%/mo');
assert.equal(formatCardInterestLabel(2.25), '2.25%/mo');

console.log('businessCardRanking tests passed');
