import {
  CreditCardUsageMode,
  FinanceBankTransaction,
  Transaction,
  UserApp,
  UserCard,
  UserFriend,
} from '../types/ledger';
import {
  evaluateCreditCardForTransaction,
  formatCardInterestLabel,
} from './businessCardRanking';
import {
  computeCreditCardInstallmentSchedule,
  computeIsolatedCreditCardMetrics,
} from './cardManagement';
import {
  cloneDateToOffsetMonth,
  diffDaysBetweenDateKeys,
  getMonthName,
  isValidDateKey,
} from './date';
import { createTransactionId } from './parser';

export interface DeficitRescueTarget {
  /** YYYY-MM-DD date of the nearest future deficit row or group */
  date: string;
  /** Signed running balance at that deficit point (< 0) */
  balance: number;
  /** Positive peso amount required to bring balance back to ₱0 */
  deficitAmount: number;
  /** Short description / label of that deficit entry */
  label: string;
}

export interface EvaluatedCashLoanCard {
  card: UserCard;
  usageMode: CreditCardUsageMode;
  availableCredit: number;
  creditLimit: number;
  unpaidCharges: number;
  dueDate: string;
  statementDate: string | null;
  daysUntilDue: number;
  daysUntilStatement: number;
  interestPct: number;
  canCover: boolean;
}

export type DeficitRescueLeg =
  | {
      kind: 'card_cash_loan';
      card: UserCard;
      amount: number;
      terms: number;
      interestPct: number;
      actionDate: string;
      firstDueDate: string;
      dueDates: string[];
      daysUntilDue: number;
      monthlyPayment: number;
      totalPayable: number;
      availableCredit: number;
      creditLimit: number;
    }
  | {
      kind: 'friend_borrow';
      friend: UserFriend;
      amount: number;
      terms: number;
      interestPct: number;
      actionDate: string;
      firstDueDate: string;
      dueDates: string[];
      daysUntilDue: number;
      monthlyPayment: number;
      totalPayable: number;
    };

export type DeficitRescueStrategyKind =
  | 'card_cash_loan'
  | 'card_cash_loan_installment'
  | 'friend_borrow'
  | 'split_cards'
  | 'hybrid_card_friend'
  | 'partial_card';

export interface DeficitRescueAction {
  id: string;
  rank: 1 | 2 | 3;
  strategy: DeficitRescueStrategyKind;
  title: string;
  subtitle: string;
  reason: string;
  totalCovered: number;
  remainingShortfall: number;
  coversFullDeficit: boolean;
  totalPayable: number;
  monthlyPayment: number;
  nextDueDate: string;
  daysUntilNextDue: number;
  legs: DeficitRescueLeg[];
}

export interface DeficitRescuePlan {
  actionDate: string;
  deficitDate: string;
  deficitAmount: number;
  eligibleCards: EvaluatedCashLoanCard[];
  friends: UserFriend[];
  actions: DeficitRescueAction[];
}

export interface BuildDeficitRescueInput {
  deficitAmount: number;
  deficitDate: string;
  todayKey: string;
  cards: UserCard[];
  financeTransactions: FinanceBankTransaction[];
  transactions: Transaction[];
  friends: UserFriend[];
  hiddenIds?: Set<string>;
}

function roundCurrency(value: number): number {
  return Math.round((Number.isFinite(value) ? value : 0) * 100) / 100;
}

/**
 * Formats the automatic loan description required when activating a deficit rescue action:
 * e.g. "deficit of May 18, 2026".
 */
export function formatDeficitRescueDescription(deficitDate: string): string {
  if (!isValidDateKey(deficitDate)) {
    return `deficit of ${deficitDate}`;
  }
  const [y, m, d] = deficitDate.split('-').map(Number);
  return `deficit of ${getMonthName(m, true)} ${d}, ${y}`;
}

export function buildCardCashLoanLeg(
  cardInfo: EvaluatedCashLoanCard,
  amountInput: number,
  termsInput: number,
  actionDate: string,
  overrideInterestPct?: number
): Extract<DeficitRescueLeg, { kind: 'card_cash_loan' }> {
  const amount = roundCurrency(Math.max(0, amountInput));
  const terms = Math.max(1, Math.min(36, Math.floor(termsInput || 1)));
  const interestPct =
    overrideInterestPct !== undefined && Number.isFinite(overrideInterestPct) && overrideInterestPct >= 0
      ? overrideInterestPct
      : cardInfo.interestPct;

  const schedule = computeCreditCardInstallmentSchedule(
    cardInfo.card,
    actionDate,
    amount,
    interestPct,
    terms
  );
  const dueDates = schedule.items.map((item) => item.dueDate);
  const firstDueDate = dueDates[0] ?? cardInfo.dueDate;
  const daysUntilDue = Math.max(0, diffDaysBetweenDateKeys(actionDate, firstDueDate));
  const totalPayable = roundCurrency(schedule.totalPayable);
  const monthlyPayment = schedule.items[0]?.dueAmount ?? amount;

  return {
    kind: 'card_cash_loan',
    card: cardInfo.card,
    amount,
    terms,
    interestPct,
    actionDate,
    firstDueDate,
    dueDates,
    daysUntilDue,
    monthlyPayment,
    totalPayable,
    availableCredit: cardInfo.availableCredit,
    creditLimit: cardInfo.creditLimit,
  };
}

export function buildFriendBorrowLeg(
  friend: UserFriend,
  amountInput: number,
  termsInput: number,
  actionDate: string,
  firstDueDate: string,
  interestPctInput = 0
): Extract<DeficitRescueLeg, { kind: 'friend_borrow' }> {
  const amount = roundCurrency(Math.max(0, amountInput));
  const terms = Math.max(1, Math.min(24, Math.floor(termsInput || 1)));
  const interestPct =
    Number.isFinite(interestPctInput) && interestPctInput >= 0 ? interestPctInput : 0;

  const safeFirstDue = isValidDateKey(firstDueDate)
    ? firstDueDate
    : cloneDateToOffsetMonth(actionDate, 1);

  const dueDates: string[] = [];
  for (let i = 0; i < terms; i += 1) {
    dueDates.push(i === 0 ? safeFirstDue : cloneDateToOffsetMonth(safeFirstDue, i));
  }

  const basePrincipal = roundCurrency(amount / terms);
  const interestPerTerm = interestPct > 0 ? roundCurrency(amount * (interestPct / 100)) : 0;
  let totalPayable = 0;
  let firstPayment = 0;
  for (let i = 0; i < terms; i += 1) {
    const principal =
      i === terms - 1 ? roundCurrency(amount - basePrincipal * (terms - 1)) : basePrincipal;
    const installment = roundCurrency(principal + interestPerTerm);
    if (i === 0) firstPayment = installment;
    totalPayable = roundCurrency(totalPayable + installment);
  }

  const daysUntilDue = Math.max(0, diffDaysBetweenDateKeys(actionDate, safeFirstDue));

  return {
    kind: 'friend_borrow',
    friend,
    amount,
    terms,
    interestPct,
    actionDate,
    firstDueDate: safeFirstDue,
    dueDates,
    daysUntilDue,
    monthlyPayment: firstPayment,
    totalPayable,
  };
}

/**
 * Greedily allocates `targetAmount` across an ordered list of eligible Cash Loan cards,
 * maximizing each higher-priority (e.g. lower-interest) card's remaining available credit
 * before spilling the remaining gap onto the next card(s).
 */
function allocateCardsWaterfall(
  orderedCards: readonly EvaluatedCashLoanCard[],
  targetAmount: number,
  terms: number,
  actionDate: string
): {
  legs: Array<Extract<DeficitRescueLeg, { kind: 'card_cash_loan' }>>;
  totalAllocated: number;
  remaining: number;
} {
  const legs: Array<Extract<DeficitRescueLeg, { kind: 'card_cash_loan' }>> = [];
  let remaining = roundCurrency(Math.max(0, targetAmount));
  let totalAllocated = 0;

  for (const cardInfo of orderedCards) {
    if (remaining <= 0.005) break;
    const take = roundCurrency(Math.min(cardInfo.availableCredit, remaining));
    if (take <= 0) continue;
    legs.push(buildCardCashLoanLeg(cardInfo, take, terms, actionDate));
    totalAllocated = roundCurrency(totalAllocated + take);
    remaining = roundCurrency(Math.max(0, remaining - take));
  }

  return { legs, totalAllocated, remaining };
}

function formatMixedCardNames(
  legs: ReadonlyArray<Extract<DeficitRescueLeg, { kind: 'card_cash_loan' }>>
): string {
  if (legs.length === 0) return '';
  if (legs.length === 1) return legs[0].card.name;
  if (legs.length === 2) return `${legs[0].card.name} + ${legs[1].card.name}`;
  return `${legs[0].card.name} + ${legs[1].card.name} +${legs.length - 2} more`;
}

function formatWeightedCardInterest(
  legs: ReadonlyArray<Extract<DeficitRescueLeg, { kind: 'card_cash_loan' }>>
): string {
  const totalAmt = legs.reduce((sum, l) => sum + l.amount, 0);
  if (totalAmt <= 0) return '0%/mo';
  const weighted =
    legs.reduce((sum, l) => sum + l.amount * l.interestPct, 0) / totalAmt;
  return formatCardInterestLabel(weighted);
}

function getActionSignature(legs: readonly DeficitRescueLeg[]): string {
  return [...legs]
    .map((leg) =>
      leg.kind === 'card_cash_loan'
        ? `card:${leg.card.id}:${leg.amount.toFixed(2)}:${leg.terms}`
        : `friend:${leg.friend.id}:${leg.amount.toFixed(2)}:${leg.terms}`
    )
    .sort()
    .join('|');
}

function finalizeAction(params: {
  id: string;
  rank: 1 | 2 | 3;
  strategy: DeficitRescueStrategyKind;
  title: string;
  subtitle: string;
  reason: string;
  deficitAmount: number;
  actionDate: string;
  legs: DeficitRescueLeg[];
}): DeficitRescueAction {
  const totalCovered = roundCurrency(params.legs.reduce((sum, leg) => sum + leg.amount, 0));
  const remainingShortfall = roundCurrency(Math.max(0, params.deficitAmount - totalCovered));
  const coversFullDeficit = remainingShortfall <= 0.01;
  const totalPayable = roundCurrency(params.legs.reduce((sum, leg) => sum + leg.totalPayable, 0));
  const monthlyPayment = roundCurrency(
    params.legs.reduce((sum, leg) => sum + leg.monthlyPayment, 0)
  );
  const nextDueDate =
    params.legs
      .map((l) => l.firstDueDate)
      .sort((a, b) => a.localeCompare(b))[0] ?? params.actionDate;
  const daysUntilNextDue = Math.max(0, diffDaysBetweenDateKeys(params.actionDate, nextDueDate));

  return {
    id: params.id,
    rank: params.rank,
    strategy: params.strategy,
    title: params.title,
    subtitle: params.subtitle,
    reason: params.reason,
    totalCovered,
    remainingShortfall,
    coversFullDeficit,
    totalPayable,
    monthlyPayment,
    nextDueDate,
    daysUntilNextDue,
    legs: params.legs,
  };
}

/**
 * Evaluates all Credit Cards eligible for Cash Loan (`cash_loan` or `both` with > 0 available credit)
 * and saved Friends, then returns up to 3 ranked best rescue actions to cover the nearest future deficit.
 *
 * Prioritizes lowest-interest cards first and automatically builds multi-card mixed templates
 * (maximizing cheaper remaining card limits before spilling the gap to the next card or friend).
 */
export function buildDeficitRescuePlan(input: BuildDeficitRescueInput): DeficitRescuePlan {
  const deficitAmount = roundCurrency(Math.max(0, input.deficitAmount));
  const safeToday = isValidDateKey(input.todayKey) ? input.todayKey : '2026-01-01';
  const safeDeficitDate = isValidDateKey(input.deficitDate) ? input.deficitDate : safeToday;
  const actionDate = safeToday <= safeDeficitDate ? safeToday : safeDeficitDate;

  // 1. Evaluate credit cards that support Cash Loan ('cash_loan' or 'both') with available cash > 0
  const eligibleCards: EvaluatedCashLoanCard[] = [];
  for (const card of input.cards) {
    if (card.kind !== 'credit') continue;
    const usageMode: CreditCardUsageMode = card.creditUsageMode ?? 'both';
    if (usageMode === 'credit') continue;

    const metrics = computeIsolatedCreditCardMetrics(
      card,
      input.financeTransactions,
      safeToday,
      input.transactions,
      input.hiddenIds
    );
    const availableCredit = roundCurrency(Math.max(0, metrics.availableCredit));
    if (availableCredit <= 0) continue;

    const creditLimit = roundCurrency(Math.max(0, metrics.creditLimit));
    const evalInfo = evaluateCreditCardForTransaction(
      card,
      actionDate,
      availableCredit,
      creditLimit,
      deficitAmount
    );

    eligibleCards.push({
      card,
      usageMode,
      availableCredit,
      creditLimit,
      unpaidCharges: roundCurrency(metrics.unpaidCharges),
      dueDate: evalInfo.dueDate,
      statementDate: evalInfo.statementDate,
      daysUntilDue: evalInfo.daysUntilDue,
      daysUntilStatement: evalInfo.daysUntilStatement,
      interestPct: evalInfo.interestPct,
      canCover: availableCredit >= deficitAmount && deficitAmount > 0,
    });
  }

  // Primary priority: lowest monthly interest first, then farthest due date, then highest headroom
  const cardsByLowestInterest = [...eligibleCards].sort((a, b) => {
    if (a.interestPct !== b.interestPct) return a.interestPct - b.interestPct;
    if (a.daysUntilDue !== b.daysUntilDue) return b.daysUntilDue - a.daysUntilDue;
    if (a.daysUntilStatement !== b.daysUntilStatement) {
      return b.daysUntilStatement - a.daysUntilStatement;
    }
    if (a.availableCredit !== b.availableCredit) return b.availableCredit - a.availableCredit;
    return a.card.name.localeCompare(b.card.name);
  });

  // Alternate priority: farthest due date (longest payment runway) first, then lowest interest
  const cardsByLongestRunway = [...eligibleCards].sort((a, b) => {
    if (a.daysUntilDue !== b.daysUntilDue) return b.daysUntilDue - a.daysUntilDue;
    if (a.interestPct !== b.interestPct) return a.interestPct - b.interestPct;
    if (a.daysUntilStatement !== b.daysUntilStatement) {
      return b.daysUntilStatement - a.daysUntilStatement;
    }
    if (a.availableCredit !== b.availableCredit) return b.availableCredit - a.availableCredit;
    return a.card.name.localeCompare(b.card.name);
  });

  const friends = [...input.friends];
  const defaultFriendDueDate = cloneDateToOffsetMonth(safeDeficitDate, 1);

  if (deficitAmount <= 0) {
    return {
      actionDate,
      deficitDate: safeDeficitDate,
      deficitAmount,
      eligibleCards: cardsByLowestInterest,
      friends,
      actions: [],
    };
  }

  const draftActions: Array<Omit<DeficitRescueAction, 'rank'>> = [];
  const seenSignatures = new Set<string>();

  const tryPushAction = (action: Omit<DeficitRescueAction, 'rank'>): boolean => {
    if (draftActions.length >= 3) return false;
    const sig = getActionSignature(action.legs);
    if (seenSignatures.has(sig)) return false;
    seenSignatures.add(sig);
    draftActions.push(action);
    return true;
  };

  const makeWaterfallAction = (opts: {
    idPrefix: string;
    orderedCards: readonly EvaluatedCashLoanCard[];
    terms: number;
    priorityKind: 'lowest_interest' | 'longest_runway' | 'lighter_monthly';
    allowFriendBridge: boolean;
  }): Omit<DeficitRescueAction, 'rank'> | null => {
    const alloc = allocateCardsWaterfall(opts.orderedCards, deficitAmount, opts.terms, actionDate);
    if (alloc.legs.length === 0) return null;

    const cardCount = alloc.legs.length;
    const namesLabel = formatMixedCardNames(alloc.legs);
    const avgInterest = formatWeightedCardInterest(alloc.legs);
    const legs: DeficitRescueLeg[] = [...alloc.legs];

    // If all cards combined still fall short and friends are available, bridge the remaining gap
    if (alloc.remaining > 0.01 && opts.allowFriendBridge && friends.length >= 1) {
      const topFriend = friends[0];
      const friendLeg = buildFriendBorrowLeg(
        topFriend,
        alloc.remaining,
        1,
        actionDate,
        defaultFriendDueDate,
        0
      );
      legs.push(friendLeg);

      const title =
        cardCount === 1
          ? `${alloc.legs[0].card.name} + Borrow from ${topFriend.name}`
          : `Mixed ${cardCount} Cards + ${topFriend.name}`;
      const subtitle =
        cardCount === 1
          ? `Full cover · Card cash + friend bridge`
          : `Full cover · ${cardCount} cards (${avgInterest}) + friend bridge`;
      const reason =
        cardCount === 1
          ? `Uses your ${alloc.legs[0].card.name} available cash first and borrows only the remaining gap from ${topFriend.name}.`
          : `Maximizes your lowest-interest available card limits across ${cardCount} cards first, borrowing only the small remaining gap from ${topFriend.name}.`;

      return finalizeAction({
        id: `${opts.idPrefix}-hybrid-${alloc.legs.map((l) => l.card.id).join('-')}-${topFriend.id}`,
        rank: 1,
        strategy: 'hybrid_card_friend',
        title,
        subtitle,
        reason,
        deficitAmount,
        actionDate,
        legs,
      });
    }

    // Partial card-only cover (when total available card cash < deficit and no friend bridge)
    if (alloc.remaining > 0.01) {
      const title =
        cardCount === 1
          ? opts.terms > 1
            ? `${opts.terms}-Month Partial Loan · ${namesLabel}`
            : `Partial Cash Loan · ${namesLabel}`
          : opts.terms > 1
            ? `${opts.terms}-Month Mixed Partial · ${namesLabel}`
            : `Partial Mixed Loan · ${namesLabel}`;
      const subtitle =
        cardCount === 1
          ? `Self-funded · ${opts.terms} term${opts.terms > 1 ? 's' : ''} · ${avgInterest}`
          : `Self-funded · ${cardCount} cards · ${opts.terms} term${opts.terms > 1 ? 's' : ''} · ${avgInterest}`;
      const reason =
        cardCount === 1
          ? `Uses all available Cash Loan credit on ${namesLabel} without borrowing from friends yet.`
          : `Combines all remaining available cash across ${cardCount} lowest-interest cards to shrink the deficit first.`;

      return finalizeAction({
        id: `${opts.idPrefix}-partial-${opts.terms}m-${alloc.legs.map((l) => l.card.id).join('-')}`,
        rank: 1,
        strategy: 'partial_card',
        title,
        subtitle,
        reason,
        deficitAmount,
        actionDate,
        legs,
      });
    }

    // Full cover using 1 card OR mixed multiple cards
    if (cardCount === 1) {
      const onlyLeg = alloc.legs[0];
      const strategy: DeficitRescueStrategyKind =
        opts.terms > 1 ? 'card_cash_loan_installment' : 'card_cash_loan';
      const title =
        opts.terms > 1
          ? `${opts.terms}-Month Cash Loan · ${onlyLeg.card.name}`
          : `Cash Loan · ${onlyLeg.card.name}`;
      const subtitle =
        opts.terms > 1
          ? `Lighter monthly due · ${opts.terms} terms · ${formatCardInterestLabel(onlyLeg.interestPct)}`
          : `Full cover · 1 term · ${formatCardInterestLabel(onlyLeg.interestPct)}`;
      const reason =
        opts.priorityKind === 'lighter_monthly'
          ? `Spreads repayment across ${opts.terms} months to avoid a heavy lump sum next billing cycle.`
          : opts.priorityKind === 'longest_runway'
            ? `Maximizes payment runway with ${onlyLeg.daysUntilDue}d until due date.`
            : `Covers 100% from lowest-interest available card cash with ${onlyLeg.daysUntilDue}d runway until due.`;

      return finalizeAction({
        id: `${opts.idPrefix}-card-${opts.terms}m-${onlyLeg.card.id}`,
        rank: 1,
        strategy,
        title,
        subtitle,
        reason,
        deficitAmount,
        actionDate,
        legs,
      });
    }

    // Mixed multi-card full cover (2+ cards)
    const minRunway = Math.min(...alloc.legs.map((l) => l.daysUntilDue));
    const maxRunway = Math.max(...alloc.legs.map((l) => l.daysUntilDue));
    const title =
      opts.terms > 1
        ? `${opts.terms}-Month Mixed Loan · ${namesLabel}`
        : `Mixed Cash Loan · ${namesLabel}`;
    const subtitle =
      opts.terms > 1
        ? `${cardCount} cards · ${opts.terms} terms · avg ${avgInterest}`
        : `${cardCount} cards · 1 term each · avg ${avgInterest}`;
    const reason =
      opts.priorityKind === 'lighter_monthly'
        ? `Maximizes your cheapest ${cardCount} cards first and spreads repayment over ${opts.terms} months for lighter monthly dues.`
        : opts.priorityKind === 'longest_runway'
          ? `Prioritizes cards with the farthest due dates (${minRunway}d–${maxRunway}d runway) across ${cardCount} cards.`
          : `Maximizes remaining available credit on lower-interest cards first, spilling only the remainder to the next card to minimize interest.`;

    return finalizeAction({
      id: `${opts.idPrefix}-mixed-${opts.terms}m-${alloc.legs.map((l) => l.card.id).join('-')}`,
      rank: 1,
      strategy: 'split_cards',
      title,
      subtitle,
      reason,
      deficitAmount,
      actionDate,
      legs,
    });
  };

  const makeFriendAction = (
    friend: UserFriend,
    terms: number,
    id: string,
    title: string,
    subtitle: string,
    reason: string
  ): Omit<DeficitRescueAction, 'rank'> => {
    const leg = buildFriendBorrowLeg(
      friend,
      deficitAmount,
      terms,
      actionDate,
      defaultFriendDueDate,
      0
    );
    return finalizeAction({
      id,
      rank: 1,
      strategy: 'friend_borrow',
      title,
      subtitle,
      reason,
      deficitAmount,
      actionDate,
      legs: [leg],
    });
  };

  if (cardsByLowestInterest.length >= 1) {
    // 1. Best #1: Lowest-Interest Waterfall (automatically single card OR mixed 2+ cards OR mixed cards + friend bridge)
    const bestLowestCost = makeWaterfallAction({
      idPrefix: 'best',
      orderedCards: cardsByLowestInterest,
      terms: 1,
      priorityKind: 'lowest_interest',
      allowFriendBridge: true,
    });
    if (bestLowestCost) {
      tryPushAction(bestLowestCost);
    }

    const bestWasSingleCard =
      bestLowestCost !== null &&
      bestLowestCost.legs.length === 1 &&
      bestLowestCost.legs[0].kind === 'card_cash_loan';

    // 2. Borrow from Friend (0% interest, preserves all card limits) when friends exist
    if (friends.length >= 1) {
      const topFriend = friends[0];
      tryPushAction(
        makeFriendAction(
          topFriend,
          1,
          `friend-1m-${topFriend.id}`,
          `Borrow from ${topFriend.name}`,
          `Full cover · 0% interest · Repay in 1 payment`,
          `Zero interest and keeps your card limits untouched until after the deficit clears.`
        )
      );
    }

    // 3. Longest-Runway Waterfall (can also be mixed cards when farthest-due card has partial credit)
    if (cardsByLongestRunway.length >= 2) {
      const longestRunwayAction = makeWaterfallAction({
        idPrefix: 'runway',
        orderedCards: cardsByLongestRunway,
        terms: 1,
        priorityKind: 'longest_runway',
        allowFriendBridge: true,
      });
      if (longestRunwayAction) {
        tryPushAction(longestRunwayAction);
      }
    }

    // 4. If Best #1 was a single covering card, offer alternative covering card(s) next
    const coveringCards = cardsByLowestInterest.filter((c) => c.canCover);
    if (bestWasSingleCard) {
      for (const altCard of coveringCards) {
        if (draftActions.length >= 3) break;
        const leg = buildCardCashLoanLeg(altCard, deficitAmount, 1, actionDate);
        tryPushAction(
          finalizeAction({
            id: `alt-card-1m-${altCard.card.id}`,
            rank: 1,
            strategy: 'card_cash_loan',
            title: `Cash Loan · ${altCard.card.name}`,
            subtitle: `Alternative card · 1 term · ${formatCardInterestLabel(altCard.interestPct)}`,
            reason: `Alternative full-cover card with ${altCard.daysUntilDue}d until its due date.`,
            deficitAmount,
            actionDate,
            legs: [leg],
          })
        );
      }
    }

    // 5. If Best #1 needed a friend bridge, offer self-funded partial card waterfall (no friend borrow yet)
    if (bestLowestCost?.strategy === 'hybrid_card_friend') {
      const partialSelfFunded = makeWaterfallAction({
        idPrefix: 'self',
        orderedCards: cardsByLowestInterest,
        terms: 1,
        priorityKind: 'lowest_interest',
        allowFriendBridge: false,
      });
      if (partialSelfFunded) {
        tryPushAction(partialSelfFunded);
      }
    }

    // 6. Lighter 3-Month Installment Waterfall (works for BOTH single card and mixed multi-card!)
    const threeMonthAction = makeWaterfallAction({
      idPrefix: 'light3m',
      orderedCards: cardsByLowestInterest,
      terms: 3,
      priorityKind: 'lighter_monthly',
      allowFriendBridge: false,
    });
    if (threeMonthAction) {
      tryPushAction(threeMonthAction);
    }

    // 7. Single-card full cover alternative (if Best #1 was mixed cards and a single higher-limit card exists)
    if (!bestWasSingleCard && coveringCards.length >= 1) {
      const singleCard = coveringCards[0];
      const leg = buildCardCashLoanLeg(singleCard, deficitAmount, 1, actionDate);
      tryPushAction(
        finalizeAction({
          id: `single-card-1m-${singleCard.card.id}`,
          rank: 1,
          strategy: 'card_cash_loan',
          title: `Single Card · ${singleCard.card.name}`,
          subtitle: `1 card only · 1 term · ${formatCardInterestLabel(singleCard.interestPct)}`,
          reason: `Covers 100% on a single card if you prefer one transaction instead of splitting across cards.`,
          deficitAmount,
          actionDate,
          legs: [leg],
        })
      );
    }

    // 8. Final fallback: 6-month installment waterfall (e.g., 1 card & no friends)
    const sixMonthAction = makeWaterfallAction({
      idPrefix: 'light6m',
      orderedCards: cardsByLowestInterest,
      terms: 6,
      priorityKind: 'lighter_monthly',
      allowFriendBridge: false,
    });
    if (sixMonthAction) {
      tryPushAction(sixMonthAction);
    }
  } else if (friends.length >= 1) {
    // No Cash Loan cards with available credit — build 3 smart friend borrow actions
    const topFriend = friends[0];
    tryPushAction(
      makeFriendAction(
        topFriend,
        1,
        `friend-1m-${topFriend.id}`,
        `Borrow from ${topFriend.name}`,
        `Full cover · 0% interest · 1 repayment`,
        `Covers 100% of the deficit with 0% interest and a single clean repayment date.`
      )
    );

    tryPushAction(
      makeFriendAction(
        topFriend,
        2,
        `friend-2m-${topFriend.id}`,
        `2-Month Split · ${topFriend.name}`,
        `Full cover · 0% interest · 2 monthly repayments`,
        `Cuts each repayment in half across 2 months so future cashflow stays positive.`
      )
    );

    if (friends.length >= 2) {
      const secondFriend = friends[1];
      tryPushAction(
        makeFriendAction(
          secondFriend,
          1,
          `friend-1m-${secondFriend.id}`,
          `Borrow from ${secondFriend.name}`,
          `Alternative friend · 0% interest · 1 repayment`,
          `Alternative 0% friend option covering 100% of the deficit.`
        )
      );
    } else {
      tryPushAction(
        makeFriendAction(
          topFriend,
          3,
          `friend-3m-${topFriend.id}`,
          `3-Month Split · ${topFriend.name}`,
          `Full cover · 0% interest · 3 monthly repayments`,
          `Lightest monthly repayment spread across 3 future dates.`
        )
      );
    }
  }

  const rankedActions: DeficitRescueAction[] = draftActions.slice(0, 3).map((action, idx) => ({
    ...action,
    rank: (idx + 1) as 1 | 2 | 3,
  }));

  return {
    actionDate,
    deficitDate: safeDeficitDate,
    deficitAmount,
    eligibleCards: cardsByLowestInterest,
    friends,
    actions: rankedActions,
  };
}

/**
 * Builds the exact Main Cashflow Loan bundle (`inflow` on actionDate + `outflow`s on each dueDate)
 * matching FriendBorrowModal so friend borrowing activated from Deficit Rescue stays 100% synced
 * with Main Cashflow, Friends Loans, Upcoming Repayments, and Bank Savings.
 */
export function buildFriendBorrowLoanEntries(params: {
  friend: UserFriend;
  amount: number;
  actionDate: string;
  dueDates: string[];
  interestPct?: number;
  depositBank?: UserApp | null;
  note?: string;
  /** Optional exact description override (e.g. "deficit of May 18, 2026") */
  exactDescription?: string;
  todayKey: string;
}): Transaction[] {
  const roundedTotal = roundCurrency(params.amount);
  const dueDates = params.dueDates.filter((d) => isValidDateKey(d));
  if (roundedTotal <= 0 || dueDates.length === 0 || !isValidDateKey(params.actionDate)) {
    return [];
  }

  const baseTime = Date.now();
  const dueCount = dueDates.length;
  const basePrincipal = roundCurrency(roundedTotal / dueCount);
  const loanGroupId = createTransactionId();
  const pct =
    params.interestPct !== undefined &&
    Number.isFinite(params.interestPct) &&
    params.interestPct > 0
      ? params.interestPct
      : 0;

  const exactDesc = (params.exactDescription ?? '').trim().slice(0, 200);
  const trimmedNote = (params.note ?? '').trim().slice(0, 200);
  const baseDesc = exactDesc
    ? exactDesc
    : trimmedNote
      ? `${params.friend.name} · ${trimmedNote}`
      : `Borrow from ${params.friend.name}`;

  const inflowEntry: Transaction = {
    id: createTransactionId(),
    date: params.actionDate,
    description: baseDesc.slice(0, 300),
    type: 'inflow',
    amount: roundedTotal,
    status: params.actionDate <= params.todayKey ? 'confirmed' : 'pending',
    createdAt: baseTime,
    isLoan: true,
    loanGroupId,
    loanPrincipalAmount: roundedTotal,
    loanTerms: dueCount,
    sourceKind: 'friend',
    sourceId: params.friend.id,
    ...(params.depositBank
      ? {
          paymentMethodAppId: params.depositBank.id,
          loanDepositBankId: params.depositBank.id,
        }
      : {}),
  };

  const outflowEntries: Transaction[] = dueDates.map((dueDate, idx) => {
    const isLast = idx === dueCount - 1;
    const principal = isLast
      ? roundCurrency(roundedTotal - basePrincipal * (dueCount - 1))
      : basePrincipal;
    const interestAmt = pct > 0 ? roundCurrency(roundedTotal * (pct / 100)) : 0;
    const installmentAmt = roundCurrency(principal + interestAmt);
    const dueLabel = dueCount > 1 ? `Due ${idx + 1}/${dueCount}` : 'Due';
    const interestLabel = pct > 0 ? ` · +${pct}%` : '';

    return {
      id: createTransactionId(),
      date: dueDate,
      description: `${baseDesc} (${dueLabel}${interestLabel})`.slice(0, 300),
      type: 'outflow',
      amount: installmentAmt,
      status: dueDate <= params.todayKey ? 'confirmed' : 'pending',
      createdAt: baseTime + idx + 1,
      isLoan: true,
      loanGroupId,
      loanPrincipalAmount: roundedTotal,
      loanTerms: dueCount,
      ...(pct > 0 ? { loanInterestPct: pct } : {}),
      sourceKind: 'friend',
      sourceId: params.friend.id,
    };
  });

  return [inflowEntry, ...outflowEntries];
}
