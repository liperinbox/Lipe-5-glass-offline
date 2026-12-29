import React from 'react';
import {
  CardKind,
  CardPresetId,
  CreditCardUsageMode,
  FinanceBankTransaction,
  LedgerState,
  Transaction,
  UserApp,
  UserCard,
} from '../types/ledger';
import {
  buildMainCashflowIndex,
  findLinkedMainCashflowTransaction,
  isMainCashflowTransactionPaid,
} from './cardPaidStatus';
import { addDaysToDateKey, addMonths, getDaysInMonth, isValidDateKey, parseMonthKey } from './date';
import { createTransactionId } from './parser';

export interface CardPresetDefinition {
  id: CardPresetId;
  kind: CardKind;
  name: string;
  shortName: string;
  variantLabel: string;
  variantColor: string;
  textColor: string;
  mutedTextColor: string;
  accentColor: string;
  borderColor: string;
  themeKey: 'obsidian' | 'rose' | 'amber' | 'sky' | 'yellow' | 'blood' | 'coral' | 'midnight' | 'emerald';
  isLight?: boolean;
  linkedAppPresetId?: string;
  linkedAppDefaultName?: string;
  linkedAppDefaultColor?: string;
  linkedAppMatchTerms?: string[];
}

export const CARD_PRESETS: CardPresetDefinition[] = [
  {
    id: 'credit-obsidian',
    kind: 'credit',
    name: 'Obsidian Credit Card',
    shortName: 'Obsidian Credit',
    variantLabel: 'Obsidian',
    variantColor: '#121212',
    textColor: '#F8FAFC',
    mutedTextColor: '#94A3B8',
    accentColor: '#CCFF00',
    borderColor: '#27272A',
    themeKey: 'obsidian',
  },
  {
    id: 'credit-rose',
    kind: 'credit',
    name: 'Blush Credit Card',
    shortName: 'Blush Credit',
    variantLabel: 'Blush',
    variantColor: '#F8BBD0',
    textColor: '#1E293B',
    mutedTextColor: '#475569',
    accentColor: '#831843',
    borderColor: '#F48FB1',
    themeKey: 'rose',
    isLight: true,
  },
  {
    id: 'credit-amber',
    kind: 'credit',
    name: 'Sunset Credit Card',
    shortName: 'Sunset Credit',
    variantLabel: 'Sunset',
    variantColor: '#EA580C',
    textColor: '#FFFFFF',
    mutedTextColor: '#FFEDD5',
    accentColor: '#FFFFFF',
    borderColor: '#C2410C',
    themeKey: 'amber',
  },
  {
    id: 'credit-sky',
    kind: 'credit',
    name: 'Sky Credit Card',
    shortName: 'Sky Credit',
    variantLabel: 'Light Sky Blue',
    variantColor: '#BAE6FD',
    textColor: '#0C4A6E',
    mutedTextColor: '#0369A1',
    accentColor: '#0284C7',
    borderColor: '#7DD3FC',
    themeKey: 'sky',
    isLight: true,
  },
  {
    id: 'credit-yellow',
    kind: 'credit',
    name: 'Butter Credit Card',
    shortName: 'Yellow Credit',
    variantLabel: 'Light Yellow',
    variantColor: '#FEF08A',
    textColor: '#422006',
    mutedTextColor: '#854D0E',
    accentColor: '#A16207',
    borderColor: '#FDE047',
    themeKey: 'yellow',
    isLight: true,
  },
  {
    id: 'credit-blood',
    kind: 'credit',
    name: 'Blood Credit Card',
    shortName: 'Blood Credit',
    variantLabel: 'Blood Red',
    variantColor: '#990F1B',
    textColor: '#FFFFFF',
    mutedTextColor: '#FFE4E6',
    accentColor: '#FECDD3',
    borderColor: '#7F1D1D',
    themeKey: 'blood',
  },
  {
    id: 'debit-coral',
    kind: 'debit',
    name: 'Coral Debit Card',
    shortName: 'Coral Debit',
    variantLabel: 'Coral',
    variantColor: '#FF6B00',
    textColor: '#FFFFFF',
    mutedTextColor: '#FFEDD5',
    accentColor: '#FFFFFF',
    borderColor: '#EA580C',
    themeKey: 'coral',
    linkedAppPresetId: 'logo-sav-02-sunset',
    linkedAppDefaultName: 'Coral Savings',
    linkedAppDefaultColor: '#FF6B00',
  },
  {
    id: 'debit-midnight',
    kind: 'debit',
    name: 'Midnight Debit Card',
    shortName: 'Midnight Debit',
    variantLabel: 'Midnight',
    variantColor: '#081B33',
    textColor: '#ECFEFF',
    mutedTextColor: '#A5F3FC',
    accentColor: '#00F0FF',
    borderColor: '#164E63',
    themeKey: 'midnight',
    linkedAppPresetId: 'logo-sav-01-midnight',
    linkedAppDefaultName: 'Midnight Savings',
    linkedAppDefaultColor: '#081B33',
  },
  {
    id: 'debit-emerald',
    kind: 'debit',
    name: 'Emerald Debit Card',
    shortName: 'Emerald Debit',
    variantLabel: 'Emerald',
    variantColor: '#0F172A',
    textColor: '#F8FAFC',
    mutedTextColor: '#A7F3D0',
    accentColor: '#00D66C',
    borderColor: '#1E293B',
    themeKey: 'emerald',
    linkedAppPresetId: 'logo-sav-03-emerald',
    linkedAppDefaultName: 'Emerald Savings',
    linkedAppDefaultColor: '#0F172A',
  },
  {
    id: 'debit-sky',
    kind: 'debit',
    name: 'Sky Debit Card',
    shortName: 'Sky Debit',
    variantLabel: 'Light Sky Blue',
    variantColor: '#BAE6FD',
    textColor: '#0C4A6E',
    mutedTextColor: '#0369A1',
    accentColor: '#0284C7',
    borderColor: '#7DD3FC',
    themeKey: 'sky',
    isLight: true,
    linkedAppDefaultName: 'Sky Savings',
    linkedAppDefaultColor: '#38BDF8',
  },
  {
    id: 'debit-yellow',
    kind: 'debit',
    name: 'Lemon Debit Card',
    shortName: 'Yellow Debit',
    variantLabel: 'Light Yellow',
    variantColor: '#FEF08A',
    textColor: '#422006',
    mutedTextColor: '#854D0E',
    accentColor: '#A16207',
    borderColor: '#FDE047',
    themeKey: 'yellow',
    isLight: true,
    linkedAppDefaultName: 'Yellow Savings',
    linkedAppDefaultColor: '#EAB308',
  },
  {
    id: 'debit-blood',
    kind: 'debit',
    name: 'Blood Debit Card',
    shortName: 'Blood Debit',
    variantLabel: 'Blood Red',
    variantColor: '#990F1B',
    textColor: '#FFFFFF',
    mutedTextColor: '#FFE4E6',
    accentColor: '#FECDD3',
    borderColor: '#7F1D1D',
    themeKey: 'blood',
    linkedAppDefaultName: 'Blood Red Savings',
    linkedAppDefaultColor: '#990F1B',
  },
];

const PRESET_BY_ID = new Map<CardPresetId, CardPresetDefinition>(
  CARD_PRESETS.map((p) => [p.id, p])
);

export const VALID_CARD_PRESET_IDS: ReadonlySet<CardPresetId> = new Set(
  CARD_PRESETS.map((p) => p.id)
);

export function getCardPreset(presetId: string): CardPresetDefinition | undefined {
  return PRESET_BY_ID.get(presetId as CardPresetId);
}

export function formatOrdinalDay(day?: number): string {
  if (!day || !Number.isInteger(day) || day < 1 || day > 31) return '—';
  const mod100 = day % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${day}th`;
  switch (day % 10) {
    case 1:
      return `${day}st`;
    case 2:
      return `${day}nd`;
    case 3:
      return `${day}rd`;
    default:
      return `${day}th`;
  }
}

export function buildDateForMonthDay(monthKey: string, dayOfMonth: number): string {
  const { year, month } = parseMonthKey(monthKey);
  const maxDay = getDaysInMonth(year, month);
  const clampedDay = Math.max(1, Math.min(maxDay, Math.round(dayOfMonth)));
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(
    clampedDay
  ).padStart(2, '0')}`;
}

/**
 * Returns true when a credit card uses a statement-relative grace period (days after bill date)
 * rather than a fixed day-of-month due day.
 */
export function hasCardGracePeriod(
  card: Pick<UserCard, 'gracePeriodDays'>
): boolean {
  return (
    typeof card.gracePeriodDays === 'number' &&
    Number.isFinite(card.gracePeriodDays) &&
    card.gracePeriodDays >= 1
  );
}

/**
 * Computes the payment due date (YYYY-MM-DD) for a given statement month (YYYY-MM),
 * honoring either `gracePeriodDays` (counted from statementDate) or fixed `dueDay`.
 */
export function computeStatementDueDate(
  card: Pick<UserCard, 'statementDay' | 'dueDay' | 'gracePeriodDays'>,
  statementMonth: string
): string {
  const statementDay = card.statementDay ?? 11;
  const statementDateKey = buildDateForMonthDay(statementMonth, statementDay);
  if (hasCardGracePeriod(card)) {
    return addDaysToDateKey(statementDateKey, Math.round(card.gracePeriodDays!));
  }
  const dueDay = card.dueDay ?? 20;
  const dueMonth = dueDay > statementDay ? statementMonth : addMonths(statementMonth, 1);
  return buildDateForMonthDay(dueMonth, dueDay);
}

/**
 * Checks whether a YYYY-MM-DD date matches one of this credit card's scheduled payment due dates
 * (supports both fixed `dueDay` and statement-relative `gracePeriodDays`).
 */
export function isCardScheduledDueDate(
  card: Pick<UserCard, 'statementDay' | 'dueDay' | 'gracePeriodDays'>,
  dateKey: string
): boolean {
  if (!isValidDateKey(dateKey)) return false;
  const monthKey = dateKey.slice(0, 7);
  if (!hasCardGracePeriod(card)) {
    const dueDay = card.dueDay ?? 20;
    return dateKey === buildDateForMonthDay(monthKey, dueDay);
  }
  for (let offset = -3; offset <= 1; offset++) {
    if (computeStatementDueDate(card, addMonths(monthKey, offset)) === dateKey) {
      return true;
    }
  }
  return false;
}

/**
 * Formats a concise due-date schedule label for a Credit Card (e.g. "Due +20d" or "Due 20th").
 */
export function formatCardDueScheduleLabel(
  card: Pick<UserCard, 'dueDay' | 'gracePeriodDays'>,
  prefix = 'Due '
): string {
  if (hasCardGracePeriod(card)) {
    return `${prefix}+${Math.round(card.gracePeriodDays!)}d after bill`;
  }
  return `${prefix}${formatOrdinalDay(card.dueDay ?? 20)}`;
}

/**
 * Computes the billing statement month (YYYY-MM) that captures a Credit Card charge on `txDate`.
 */
function computeChargeStatementMonth(
  card: Pick<UserCard, 'statementDay' | 'billingCycleEndDay'>,
  txDate: string
): string {
  const safeDate = isValidDateKey(txDate) ? txDate : '2026-01-01';
  const statementDay = card.statementDay ?? 11;
  const cycleEndDay = card.billingCycleEndDay ?? Math.max(1, statementDay - 1 || 1);

  const txMonth = safeDate.slice(0, 7);
  const cutoffInTxMonth = buildDateForMonthDay(txMonth, cycleEndDay);
  const cutoffMonth = safeDate <= cutoffInTxMonth ? txMonth : addMonths(txMonth, 1);
  return statementDay >= cycleEndDay ? cutoffMonth : addMonths(cutoffMonth, 1);
}

/**
 * Computes the exact statement date (YYYY-MM-DD) that captures a Credit Card charge on `txDate`.
 */
export function computeCreditCardChargeStatementDate(
  card: Pick<UserCard, 'statementDay' | 'billingCycleEndDay'>,
  txDate: string
): string {
  const statementDay = card.statementDay ?? 11;
  const statementMonth = computeChargeStatementMonth(card, txDate);
  return buildDateForMonthDay(statementMonth, statementDay);
}

/**
 * Computes the exact billing-cycle Due Date (YYYY-MM-DD) for a Credit Card charge
 * based on the card's cutoff day (billingCycleEndDay), statementDay, and either
 * gracePeriodDays (days after statementDay) or fixed dueDay.
 */
export function computeCreditCardChargeDueDate(card: UserCard, txDate: string): string {
  const statementMonth = computeChargeStatementMonth(card, txDate);
  return computeStatementDueDate(card, statementMonth);
}

/**
 * Computes consecutive monthly due dates (YYYY-MM-DD) for a Credit Card charge/installment
 * anchored on the card's assigned billing cycle and grace period or dueDay.
 */
export function computeCreditCardInstallmentDueDates(
  card: UserCard,
  txDate: string,
  terms: number
): string[] {
  const safeTerms = Math.max(1, Math.min(120, Math.floor(Number(terms) || 1)));
  if (hasCardGracePeriod(card)) {
    const firstStatementMonth = computeChargeStatementMonth(card, txDate);
    const dueDates: string[] = [];
    for (let i = 0; i < safeTerms; i++) {
      dueDates.push(computeStatementDueDate(card, addMonths(firstStatementMonth, i)));
    }
    return dueDates;
  }

  const firstDueDate = computeCreditCardChargeDueDate(card, txDate);
  if (safeTerms === 1) return [firstDueDate];

  const firstDueMonth = firstDueDate.slice(0, 7);
  const dueDay = card.dueDay ?? 20;
  const dueDates: string[] = [firstDueDate];
  for (let i = 1; i < safeTerms; i++) {
    dueDates.push(buildDateForMonthDay(addMonths(firstDueMonth, i), dueDay));
  }
  return dueDates;
}

export interface CreditCardInstallmentScheduleItem {
  termIndex: number;
  terms: number;
  dueDate: string;
  principal: number;
  interestAmount: number;
  dueAmount: number;
}

/**
 * Splits total borrowed amount across `terms` months and computes monthly add-on interest
 * based strictly on the TOTAL amount borrowed (not per split).
 */
export function computeCreditCardInstallmentSchedule(
  card: UserCard,
  txDate: string,
  totalAmount: number,
  interestPct: number,
  terms: number
): {
  terms: number;
  interestPct: number;
  totalPrincipal: number;
  monthlyInterest: number;
  totalInterest: number;
  totalPayable: number;
  items: CreditCardInstallmentScheduleItem[];
} {
  const safeTerms = Math.max(1, Math.min(120, Math.floor(Number(terms) || 1)));
  const safePrincipal = roundPeso(Math.max(0, Number(totalAmount) || 0));
  const safePct = Math.max(0, Number(interestPct) || 0);
  const dueDates = computeCreditCardInstallmentDueDates(card, txDate, safeTerms);

  const basePrincipal = roundPeso(safePrincipal / safeTerms);
  // Interest per month is strictly based on the total amount borrowed, not per split
  const monthlyInterest = safePct > 0 ? roundPeso(safePrincipal * (safePct / 100)) : 0;

  const items: CreditCardInstallmentScheduleItem[] = dueDates.map((dueDate, idx) => {
    const isLast = idx === safeTerms - 1;
    const principal = isLast
      ? roundPeso(safePrincipal - basePrincipal * (safeTerms - 1))
      : basePrincipal;
    const dueAmount = roundPeso(principal + monthlyInterest);
    return {
      termIndex: idx + 1,
      terms: safeTerms,
      dueDate,
      principal,
      interestAmount: monthlyInterest,
      dueAmount,
    };
  });

  const totalInterest = roundPeso(monthlyInterest * safeTerms);
  const totalPayable = roundPeso(items.reduce((sum, item) => sum + item.dueAmount, 0));

  return {
    terms: safeTerms,
    interestPct: safePct,
    totalPrincipal: safePrincipal,
    monthlyInterest,
    totalInterest,
    totalPayable,
    items,
  };
}

export function findMatchingAppForPreset(
  preset: CardPresetDefinition,
  apps: UserApp[],
  explicitLinkedAppId?: string
): UserApp | undefined {
  if (explicitLinkedAppId) {
    const byId = apps.find((a) => a.id === explicitLinkedAppId);
    if (byId) return byId;
  }
  if (preset.linkedAppPresetId) {
    const byPreset = apps.find(
      (a) => a.kind === 'savings' && a.presetId === preset.linkedAppPresetId
    );
    if (byPreset) return byPreset;
  }
  if (preset.linkedAppMatchTerms && preset.linkedAppMatchTerms.length > 0) {
    const terms = preset.linkedAppMatchTerms;
    const byName = apps.find((a) => {
      if (a.kind !== 'savings') return false;
      const lower = a.name.toLowerCase();
      return terms.some((t) => lower.includes(t));
    });
    if (byName) return byName;
  }
  return undefined;
}

export function buildMissingLinkedSavingsApp(
  preset: CardPresetDefinition,
  customName?: string
): UserApp | null {
  if (preset.kind !== 'debit') return null;
  const resolvedName = (customName ?? '').trim() || preset.linkedAppDefaultName || 'Savings Account';
  return {
    id: createTransactionId(),
    kind: 'savings',
    name: resolvedName.slice(0, 100),
    color: preset.linkedAppDefaultColor ?? preset.variantColor,
    ...(preset.linkedAppPresetId ? { presetId: preset.linkedAppPresetId } : {}),
    createdAt: Date.now(),
  };
}

export interface CreditCardMetrics {
  card: UserCard;
  creditLimit: number;
  unpaidCharges: number;
  availableCredit: number;
  currentStatementBalance: number;
  billedStatementBalance: number;
  unbilledCycleBalance: number;
  nextDueDateKey: string;
  statementDateKey: string;
  openCycleDueDateKey: string;
  hasBilledStatement: boolean;
  /** Date to use for Payment Priority scheduling */
  priorityDueDateKey: string;
  /** Amount to schedule into Payment Priority */
  priorityAmount: number;
  latestChargeTxId?: string;
}

function roundPeso(val: number): number {
  return Math.round(val * 100) / 100;
}

/**
 * Computes real-time Credit Card Available Credit, Current Statement Balance,
 * Unpaid Charges (FIFO after payments/refunds), and Due Date scheduling for Payment Priority.
 */
export function computeCreditCardMetrics(
  card: UserCard,
  transactions: Transaction[],
  todayKey: string,
  hiddenIds?: Set<string>
): CreditCardMetrics {
  const safeToday = isValidDateKey(todayKey) ? todayKey : '2026-01-01';
  const todayMonth = safeToday.slice(0, 7);
  const dueDay = card.dueDay ?? 20;
  const statementDay = card.statementDay ?? 11;
  const cycleEndDay = card.billingCycleEndDay ?? Math.max(1, statementDay - 1 || 1);
  const creditLimit = Math.max(0, Number(card.creditLimit) || 0);

  // Determine the current or upcoming due date >= todayKey and its corresponding statement month
  let nextDueDateKey: string;
  let statementMonth: string;
  if (hasCardGracePeriod(card)) {
    let foundStmtMonth = todayMonth;
    let foundDue = computeStatementDueDate(card, todayMonth);
    for (let offset = -3; offset <= 3; offset++) {
      const candidateStmtMonth = addMonths(todayMonth, offset);
      const candidateDue = computeStatementDueDate(card, candidateStmtMonth);
      if (candidateDue >= safeToday) {
        foundStmtMonth = candidateStmtMonth;
        foundDue = candidateDue;
        break;
      }
    }
    statementMonth = foundStmtMonth;
    nextDueDateKey = foundDue;
  } else {
    nextDueDateKey = buildDateForMonthDay(todayMonth, dueDay);
    if (nextDueDateKey < safeToday) {
      nextDueDateKey = buildDateForMonthDay(addMonths(todayMonth, 1), dueDay);
    }
    const dueMonth = nextDueDateKey.slice(0, 7);
    statementMonth = statementDay <= dueDay ? dueMonth : addMonths(dueMonth, -1);
  }
  const statementDateKey = buildDateForMonthDay(statementMonth, statementDay);

  // Cycle end cutoff date for that statement (on or before statementDateKey)
  const cutoffMonth = cycleEndDay <= statementDay ? statementMonth : addMonths(statementMonth, -1);
  const cycleCutoffDateKey = buildDateForMonthDay(cutoffMonth, cycleEndDay);

  // Open cycle's upcoming due date (for charges made after cycleCutoffDateKey)
  const nextStatementMonth =
    safeToday > statementDateKey ? addMonths(statementMonth, 1) : statementMonth;
  const nextOpenStatementKey = buildDateForMonthDay(nextStatementMonth, statementDay);
  const openCycleDueDateKey = hasCardGracePeriod(card)
    ? computeStatementDueDate(card, nextStatementMonth)
    : buildDateForMonthDay(
        dueDay >= statementDay ? nextStatementMonth : addMonths(nextStatementMonth, 1),
        dueDay
      );

  // Gather visible charges & repayments/refunds for this card
  const charges: Transaction[] = [];
  let totalCreditsAndPayments = 0;

  for (const tx of transactions) {
    if (tx.hidden || hiddenIds?.has(tx.id)) continue;
    if (tx.date > safeToday) continue;
    // Finance-mirrored card charges already exist as individual due-date outflows in Cashflow;
    // loan entries tagged with a Credit Card only display the card logo in Cashflow
    if (tx.linkedFinanceTxId || tx.isLoan) continue;

    if (tx.cardId === card.id) {
      if (tx.type === 'outflow') {
        if (!isMainCashflowTransactionPaid(tx, safeToday, hiddenIds)) {
          charges.push(tx);
        }
      } else {
        // Direct refund/inflow on credit card reduces unpaid charges
        totalCreditsAndPayments += tx.amount;
      }
    } else if (tx.cardPaymentForCardId === card.id && tx.type === 'outflow') {
      totalCreditsAndPayments += tx.amount;
    }
  }

  charges.sort((a, b) => {
    if (a.date !== b.date) return a.date < b.date ? -1 : 1;
    if (a.createdAt !== b.createdAt) return a.createdAt - b.createdAt;
    return a.id.localeCompare(b.id);
  });

  // FIFO allocate repayments/refunds against oldest charges first
  let remainingCreditPool = totalCreditsAndPayments;
  let billedStatementBalance = 0;
  let unbilledCycleBalance = 0;
  let latestChargeTxId: string | undefined;

  for (const ch of charges) {
    latestChargeTxId = ch.id;
    let remainingCharge = ch.amount;
    if (remainingCreditPool > 0) {
      const applied = Math.min(remainingCreditPool, remainingCharge);
      remainingCharge = roundPeso(remainingCharge - applied);
      remainingCreditPool = roundPeso(remainingCreditPool - applied);
    }
    if (remainingCharge <= 0) continue;

    if (ch.date <= cycleCutoffDateKey && safeToday >= statementDateKey) {
      billedStatementBalance = roundPeso(billedStatementBalance + remainingCharge);
    } else if (ch.date <= cycleCutoffDateKey && nextDueDateKey >= safeToday) {
      billedStatementBalance = roundPeso(billedStatementBalance + remainingCharge);
    } else {
      unbilledCycleBalance = roundPeso(unbilledCycleBalance + remainingCharge);
    }
  }

  const unpaidCharges = roundPeso(billedStatementBalance + unbilledCycleBalance);
  const availableCredit = roundPeso(Math.max(0, creditLimit - unpaidCharges));

  const hasBilledStatement = billedStatementBalance > 0;
  const currentStatementBalance = hasBilledStatement
    ? billedStatementBalance
    : unbilledCycleBalance;

  const priorityAmount = hasBilledStatement ? billedStatementBalance : unbilledCycleBalance;
  const priorityDueDateKey = hasBilledStatement
    ? nextDueDateKey
    : nextOpenStatementKey >= safeToday
      ? openCycleDueDateKey
      : nextDueDateKey;

  return {
    card,
    creditLimit,
    unpaidCharges,
    availableCredit,
    currentStatementBalance,
    billedStatementBalance,
    unbilledCycleBalance,
    nextDueDateKey,
    statementDateKey,
    openCycleDueDateKey,
    hasBilledStatement,
    priorityDueDateKey,
    priorityAmount,
    latestChargeTxId,
  };
}

export type IsolatedCardEntryStatus = 'billed' | 'unbilled' | 'payment' | 'paid' | 'hidden';

export interface IsolatedCreditCardMetrics {
  card: UserCard;
  creditLimit: number;
  unpaidCharges: number;
  availableCredit: number;
  billedStatementBalance: number;
  unbilledCycleBalance: number;
  nextDueDateKey: string;
  statementDateKey: string;
  cycleCutoffDateKey: string;
  openCycleDueDateKey: string;
  hasBilledStatement: boolean;
  entries: FinanceBankTransaction[];
  entryStatusMap: Map<string, IsolatedCardEntryStatus>;
}

/**
 * Resolves the principal (borrowed/charged) portion of a Credit Card Finance entry,
 * excluding monthly add-on interest so credit limit usage and restorations reflect
 * only the borrowed amount and never the interest.
 */
export function resolveFinanceEntryPrincipal(ch: FinanceBankTransaction): number {
  const chargeAmt = roundPeso(Math.abs(ch.delta));
  if (chargeAmt <= 0) return 0;

  const hasInterest =
    typeof ch.interestPct === 'number' &&
    Number.isFinite(ch.interestPct) &&
    ch.interestPct > 0;
  if (!hasInterest) {
    return chargeAmt;
  }

  const terms =
    typeof ch.installmentTerms === 'number' &&
    Number.isInteger(ch.installmentTerms) &&
    ch.installmentTerms >= 1
      ? ch.installmentTerms
      : 1;

  if (
    typeof ch.principalAmount === 'number' &&
    Number.isFinite(ch.principalAmount) &&
    ch.principalAmount > 0
  ) {
    const safePrincipal = roundPeso(ch.principalAmount);
    const basePrincipal = roundPeso(safePrincipal / terms);
    const isLast = ch.installmentIndex === terms;
    const entryPrincipal = isLast
      ? roundPeso(safePrincipal - basePrincipal * (terms - 1))
      : basePrincipal;
    return Math.min(chargeAmt, Math.max(0, entryPrincipal));
  }

  const divisor = 1 + (terms * ch.interestPct!) / 100;
  return divisor > 0 ? roundPeso(chargeAmt / divisor) : chargeAmt;
}

/**
 * Computes isolated Credit Card Available Credit, Bills (generated statement balance),
 * Unbilled (open cycle charges), and per-entry status strictly from Admin Finance entries.
 * Never reads from or writes to the main Cashflow ledger.
 */
export function computeIsolatedCreditCardMetrics(
  card: UserCard,
  financeTransactions: FinanceBankTransaction[],
  todayKey: string,
  cashflowTransactions?: Transaction[],
  hiddenIds?: Set<string>
): IsolatedCreditCardMetrics {
  const safeToday = isValidDateKey(todayKey) ? todayKey : '2026-01-01';
  const todayMonth = safeToday.slice(0, 7);
  const dueDay = card.dueDay ?? 20;
  const statementDay = card.statementDay ?? 11;
  const cycleEndDay = card.billingCycleEndDay ?? Math.max(1, statementDay - 1 || 1);
  const creditLimit = Math.max(0, Number(card.creditLimit) || 0);

  // Most recent statement date that has already generated on or before todayKey
  let latestStatementDateKey = buildDateForMonthDay(todayMonth, statementDay);
  if (latestStatementDateKey > safeToday) {
    latestStatementDateKey = buildDateForMonthDay(addMonths(todayMonth, -1), statementDay);
  }
  const latestStmtMonth = latestStatementDateKey.slice(0, 7);

  // Billing cutoff date corresponding to latestStatementDateKey
  const cutoffMonth =
    cycleEndDay <= statementDay ? latestStmtMonth : addMonths(latestStmtMonth, -1);
  const cycleCutoffDateKey = buildDateForMonthDay(cutoffMonth, cycleEndDay);

  // Due date for the latest generated statement
  const latestStmtDueDateKey = hasCardGracePeriod(card)
    ? computeStatementDueDate(card, latestStmtMonth)
    : buildDateForMonthDay(
        dueDay >= statementDay ? latestStmtMonth : addMonths(latestStmtMonth, 1),
        dueDay
      );

  // Next statement & due date for the current open cycle
  const nextOpenStmtMonth = addMonths(latestStmtMonth, 1);
  const openCycleDueDateKey = hasCardGracePeriod(card)
    ? computeStatementDueDate(card, nextOpenStmtMonth)
    : buildDateForMonthDay(
        dueDay >= statementDay ? nextOpenStmtMonth : addMonths(nextOpenStmtMonth, 1),
        dueDay
      );

  // Upcoming due date >= todayKey
  let upcomingDueDateKey: string;
  if (hasCardGracePeriod(card)) {
    upcomingDueDateKey =
      latestStmtDueDateKey >= safeToday ? latestStmtDueDateKey : openCycleDueDateKey;
  } else {
    upcomingDueDateKey = buildDateForMonthDay(todayMonth, dueDay);
    if (upcomingDueDateKey < safeToday) {
      upcomingDueDateKey = buildDateForMonthDay(addMonths(todayMonth, 1), dueDay);
    }
  }

  const cardEntries = financeTransactions.filter((ft) => ft.bankAppId === card.id);
  const charges: FinanceBankTransaction[] = [];
  const entryStatusMap = new Map<string, IsolatedCardEntryStatus>();
  let totalPayments = 0;

  for (const ft of cardEntries) {
    if (ft.hidden) {
      entryStatusMap.set(ft.id, 'hidden');
      continue;
    }
    if (ft.delta < 0) {
      charges.push(ft);
    } else if (ft.delta > 0) {
      totalPayments = roundPeso(totalPayments + ft.delta);
      entryStatusMap.set(ft.id, 'payment');
    }
  }

  const mainCashflowIndex = cashflowTransactions
    ? buildMainCashflowIndex(cashflowTransactions)
    : null;

  const resolveChargeDueDate = (ch: FinanceBankTransaction): string => {
    const linkedTx = mainCashflowIndex
      ? findLinkedMainCashflowTransaction(ch, mainCashflowIndex)
      : undefined;
    return linkedTx?.date ?? ch.dueDate ?? computeCreditCardChargeDueDate(card, ch.date);
  };

  charges.sort((a, b) => {
    const aDue = resolveChargeDueDate(a);
    const bDue = resolveChargeDueDate(b);
    if (aDue !== bDue) return aDue < bDue ? -1 : 1;
    if (a.date !== b.date) return a.date < b.date ? -1 : 1;
    if (a.createdAt !== b.createdAt) return a.createdAt - b.createdAt;
    return a.id.localeCompare(b.id);
  });

  // FIFO allocate payments against earliest-due charges first
  let remainingPaymentPool = totalPayments;
  let billedStatementBalance = 0;
  let unbilledCycleBalance = 0;
  let unpaidPrincipalTotal = 0;

  for (const ch of charges) {
    const linkedTx = mainCashflowIndex
      ? findLinkedMainCashflowTransaction(ch, mainCashflowIndex)
      : undefined;
    if (isMainCashflowTransactionPaid(linkedTx, safeToday, hiddenIds)) {
      entryStatusMap.set(ch.id, 'paid');
      continue;
    }

    const chargeAmt = Math.abs(ch.delta);
    let remainingCharge = chargeAmt;
    if (remainingPaymentPool > 0) {
      const applied = Math.min(remainingPaymentPool, remainingCharge);
      remainingCharge = roundPeso(remainingCharge - applied);
      remainingPaymentPool = roundPeso(remainingPaymentPool - applied);
    }

    if (remainingCharge <= 0) {
      entryStatusMap.set(ch.id, 'paid');
      continue;
    }

    const fullPrincipal = resolveFinanceEntryPrincipal(ch);
    const remainingPrincipal =
      chargeAmt > 0 && remainingCharge < chargeAmt
        ? roundPeso(fullPrincipal * (remainingCharge / chargeAmt))
        : fullPrincipal;
    unpaidPrincipalTotal = roundPeso(unpaidPrincipalTotal + remainingPrincipal);

    const effectiveDueDate = linkedTx?.date ?? ch.dueDate ?? computeCreditCardChargeDueDate(card, ch.date);
    const hasExplicitDueDate = Boolean(linkedTx?.date ?? ch.dueDate);
    const isBilled = hasExplicitDueDate
      ? effectiveDueDate <= latestStmtDueDateKey
      : ch.date <= cycleCutoffDateKey;

    if (isBilled) {
      billedStatementBalance = roundPeso(billedStatementBalance + remainingCharge);
      entryStatusMap.set(ch.id, 'billed');
    } else {
      unbilledCycleBalance = roundPeso(unbilledCycleBalance + remainingCharge);
      entryStatusMap.set(ch.id, 'unbilled');
    }
  }

  const unpaidCharges = roundPeso(unpaidPrincipalTotal);
  const availableCredit = roundPeso(Math.max(0, creditLimit - unpaidCharges));
  const hasBilledStatement = billedStatementBalance > 0;
  const nextDueDateKey = hasBilledStatement ? latestStmtDueDateKey : upcomingDueDateKey;

  const entries = [...cardEntries].sort((a, b) => {
    if (a.date !== b.date) return b.date.localeCompare(a.date);
    if (
      a.installmentGroupId &&
      a.installmentGroupId === b.installmentGroupId &&
      a.installmentIndex !== undefined &&
      b.installmentIndex !== undefined &&
      a.installmentIndex !== b.installmentIndex
    ) {
      return a.installmentIndex - b.installmentIndex;
    }
    return b.createdAt - a.createdAt;
  });

  return {
    card,
    creditLimit,
    unpaidCharges,
    availableCredit,
    billedStatementBalance,
    unbilledCycleBalance,
    nextDueDateKey,
    statementDateKey: latestStatementDateKey,
    cycleCutoffDateKey,
    openCycleDueDateKey,
    hasBilledStatement,
    entries,
    entryStatusMap,
  };
}

export interface RealTimeCreditAvailability {
  creditLimit: number;
  unpaidCharges: number;
  availableCredit: number;
}

/**
 * Computes a Credit Card's real-time Available Credit combining Finance card charges/payments
 * with any non-Finance Cashflow credit card charges (zero double-counting).
 */
export function computeRealTimeCreditCardAvailable(
  card: UserCard,
  transactions: Transaction[],
  financeTransactions: FinanceBankTransaction[],
  todayKey: string,
  hiddenIds?: Set<string>
): RealTimeCreditAvailability {
  const financeMetrics = computeIsolatedCreditCardMetrics(
    card,
    financeTransactions,
    todayKey,
    transactions,
    hiddenIds
  );
  const cashflowMetrics = computeCreditCardMetrics(card, transactions, todayKey, hiddenIds);
  const creditLimit = financeMetrics.creditLimit;
  const unpaidCharges = roundPeso(financeMetrics.unpaidCharges + cashflowMetrics.unpaidCharges);
  const availableCredit = roundPeso(Math.max(0, creditLimit - unpaidCharges));

  return {
    creditLimit,
    unpaidCharges,
    availableCredit,
  };
}

/**
 * Computes a Loan / Debt App's real-time Available Credit from its configured creditLimit
 * minus unpaid future outflows (principal portion for interest-bearing loan installments).
 */
export function computeRealTimeDebtAppAvailable(
  app: UserApp,
  transactions: Transaction[],
  todayKey: string,
  hiddenIds?: Set<string>
): RealTimeCreditAvailability {
  const safeToday = isValidDateKey(todayKey) ? todayKey : '2026-01-01';
  const creditLimit = Math.max(0, Number(app.creditLimit) || 0);
  let unpaidCharges = 0;

  for (const tx of transactions) {
    if (tx.hidden || hiddenIds?.has(tx.id)) continue;
    if (tx.type !== 'outflow') continue;
    const matchesApp =
      tx.paymentMethodAppId === app.id ||
      (!tx.paymentMethodAppId && tx.sourceKind === 'app' && tx.sourceId === app.id);
    if (!matchesApp) continue;

    if (tx.date > safeToday) {
      let principalPortion = tx.amount;
      if (tx.loanPrincipalAmount !== undefined && tx.loanPrincipalAmount > 0 && tx.loanTerms && tx.loanTerms > 0) {
        principalPortion = roundPeso(tx.loanPrincipalAmount / tx.loanTerms);
      } else if (tx.loanInterestPct && tx.loanInterestPct > 0) {
        principalPortion = roundPeso(tx.amount / (1 + tx.loanInterestPct / 100));
      }
      unpaidCharges = roundPeso(unpaidCharges + principalPortion);
    }
  }

  const availableCredit = roundPeso(Math.max(0, creditLimit - unpaidCharges));
  return {
    creditLimit,
    unpaidCharges,
    availableCredit,
  };
}

export interface DebitCardMetrics {
  card: UserCard;
  linkedApp?: UserApp;
  linkedAppName: string;
  currentBalance: number;
  transactionCount: number;
}

/**
 * Resolves the earliest savings app created during onboarding (if any)
 * so its starting rootBalance flows into the linked Debit Card balance.
 */
export function resolvePrimaryOnboardingSavingsAppId(apps: UserApp[]): string | null {
  const savings = apps.filter((a) => a.kind === 'savings');
  if (savings.length === 0) return null;
  let earliest = savings[0];
  for (let i = 1; i < savings.length; i++) {
    if (savings[i].createdAt < earliest.createdAt) {
      earliest = savings[i];
    }
  }
  return earliest.id;
}

export function computeDebitCardMetrics(
  card: UserCard,
  state: LedgerState,
  todayKey: string,
  hiddenIds?: Set<string>
): DebitCardMetrics {
  const apps = state.apps ?? [];
  const preset = getCardPreset(card.presetId);
  const linkedApp = preset
    ? findMatchingAppForPreset(preset, apps, card.linkedAppId)
    : card.linkedAppId
      ? apps.find((a) => a.id === card.linkedAppId)
      : undefined;

  const primarySavingsId = resolvePrimaryOnboardingSavingsAppId(apps);
  const hasRootAnchor =
    Boolean(linkedApp && primarySavingsId && linkedApp.id === primarySavingsId);

  let balance = hasRootAnchor ? Number(state.rootBalance) || 0 : 0;
  let count = 0;

  for (const tx of state.transactions) {
    if (tx.hidden || hiddenIds?.has(tx.id)) continue;
    if (tx.isCardCreditCharge || tx.isCreditDisplayOnly) continue;

    const matchesCard = tx.cardId === card.id;
    const matchesLinkedApp =
      Boolean(linkedApp) &&
      ((tx.sourceKind === 'app' && tx.sourceId === linkedApp?.id) ||
        tx.paymentMethodAppId === linkedApp?.id ||
        (tx.type === 'inflow' && tx.loanDepositBankId === linkedApp?.id));

    if (!matchesCard && !matchesLinkedApp) continue;
    count += 1;

    if (tx.date <= todayKey) {
      balance += tx.type === 'inflow' ? tx.amount : -tx.amount;
    }
  }

  return {
    card,
    linkedApp,
    linkedAppName: linkedApp?.name ?? preset?.linkedAppDefaultName ?? card.name,
    currentBalance: roundPeso(balance),
    transactionCount: count,
  };
}

const MINI_CARD_GRADIENTS: Record<string, { bg: string; chip: string; border: string }> = {
  'credit-obsidian': {
    bg: 'linear-gradient(135deg, #273248 0%, #1c2538 50%, #151d2e 100%)',
    chip: 'linear-gradient(135deg, #eef2f7 0%, #c5ccd6 100%)',
    border: 'rgba(255,255,255,0.22)',
  },
  'credit-sky': {
    bg: 'linear-gradient(135deg, #5cc6ff 0%, #31b5ff 52%, #1d9bf0 100%)',
    chip: 'linear-gradient(135deg, #eef2f7 0%, #c5ccd6 100%)',
    border: 'rgba(255,255,255,0.45)',
  },
  'debit-sky': {
    bg: 'linear-gradient(135deg, #5cc6ff 0%, #31b5ff 52%, #1d9bf0 100%)',
    chip: 'linear-gradient(135deg, #eef2f7 0%, #c5ccd6 100%)',
    border: 'rgba(255,255,255,0.45)',
  },
  'credit-rose': {
    bg: 'linear-gradient(135deg, #ffd6e5 0%, #f5b4cc 52%, #e89ab8 100%)',
    chip: 'linear-gradient(135deg, #f9ece4 0%, #dfbfb0 100%)',
    border: 'rgba(255,255,255,0.65)',
  },
  'credit-amber': {
    bg: 'linear-gradient(135deg, #ff7e47 0%, #f05a28 54%, #d9461a 100%)',
    chip: 'linear-gradient(135deg, #f7e6a8 0%, #d9b85c 100%)',
    border: 'rgba(255,255,255,0.34)',
  },
  'debit-coral': {
    bg: 'linear-gradient(135deg, #ff7e47 0%, #f05a28 54%, #d9461a 100%)',
    chip: 'linear-gradient(135deg, #f7e6a8 0%, #d9b85c 100%)',
    border: 'rgba(255,255,255,0.34)',
  },
  'credit-yellow': {
    bg: 'linear-gradient(135deg, #ebd68d 0%, #cfb45b 52%, #b89a3e 100%)',
    chip: 'linear-gradient(135deg, #f7e6a8 0%, #d9b85c 100%)',
    border: 'rgba(255,255,255,0.45)',
  },
  'debit-yellow': {
    bg: 'linear-gradient(135deg, #ebd68d 0%, #cfb45b 52%, #b89a3e 100%)',
    chip: 'linear-gradient(135deg, #f7e6a8 0%, #d9b85c 100%)',
    border: 'rgba(255,255,255,0.45)',
  },
  'debit-midnight': {
    bg: 'linear-gradient(135deg, #4b74b8 0%, #345c9e 52%, #24457d 100%)',
    chip: 'linear-gradient(135deg, #eef2f7 0%, #c5ccd6 100%)',
    border: 'rgba(255,255,255,0.28)',
  },
  'debit-emerald': {
    bg: 'linear-gradient(135deg, #2d6a62 0%, #1e524b 52%, #143d38 100%)',
    chip: 'linear-gradient(135deg, #eef2f7 0%, #c5ccd6 100%)',
    border: 'rgba(255,255,255,0.25)',
  },
  'credit-blood': {
    bg: 'linear-gradient(135deg, #dc1c2e 0%, #8f0b17 52%, #3d0308 100%)',
    chip: 'linear-gradient(135deg, #f7e6a8 0%, #d9b85c 100%)',
    border: 'rgba(255,210,215,0.32)',
  },
  'debit-blood': {
    bg: 'linear-gradient(135deg, #dc1c2e 0%, #8f0b17 52%, #3d0308 100%)',
    chip: 'linear-gradient(135deg, #f7e6a8 0%, #d9b85c 100%)',
    border: 'rgba(255,210,215,0.32)',
  },
};

export const MiniCardArtwork: React.FC<{
  presetId: CardPresetId;
  className?: string;
}> = ({ presetId, className = 'w-9 h-6' }) => {
  const preset = getCardPreset(presetId);
  if (!preset) return null;
  const style3d = MINI_CARD_GRADIENTS[presetId] ?? {
    bg: preset.variantColor,
    chip: 'linear-gradient(135deg, #eef2f7 0%, #c5ccd6 100%)',
    border: preset.borderColor,
  };

  return (
    <span
      className={`relative inline-flex items-center justify-between px-1.5 rounded-[7px] overflow-hidden shrink-0 select-none ${className}`}
      style={{
        background: style3d.bg,
        border: `1px solid ${style3d.border}`,
        boxShadow:
          '0 4px 10px -2px rgba(28, 37, 56, 0.22), inset 0 1px 0.5px rgba(255,255,255,0.42)',
      }}
      aria-hidden="true"
    >
      {/* Diagonal studio sheen */}
      <span
        className="absolute inset-0 pointer-events-none"
        style={{
          background:
            'linear-gradient(124deg, transparent 18%, rgba(255,255,255,0.28) 42%, transparent 64%)',
        }}
      />
      {/* Metallic micro-chip */}
      <span
        className="relative z-10 w-2 h-1.5 rounded-[2px] shrink-0"
        style={{
          background: style3d.chip,
          boxShadow: 'inset 0 0.5px 0.5px rgba(255,255,255,0.75)',
        }}
      />
      {/* Subtle masked dots */}
      <span className="relative z-10 inline-flex items-center gap-[1.5px]">
        <span
          className="w-[2.5px] h-[2.5px] rounded-full opacity-80"
          style={{ backgroundColor: preset.textColor }}
        />
        <span
          className="w-[2.5px] h-[2.5px] rounded-full opacity-80"
          style={{ backgroundColor: preset.textColor }}
        />
        <span
          className="w-[2.5px] h-[2.5px] rounded-full opacity-80"
          style={{ backgroundColor: preset.textColor }}
        />
      </span>
    </span>
  );
};

export interface AvailableCreditCardItem {
  card: UserCard;
  usageMode: CreditCardUsageMode;
  availableCredit: number;
  creditLimit: number;
  unpaidCharges: number;
}

export interface AvailableCreditBucket {
  total: number;
  creditLimit: number;
  cards: AvailableCreditCardItem[];
}

export interface AvailableCreditUsageBreakdown {
  totalAvailableCredit: number;
  totalCreditLimit: number;
  credit: AvailableCreditBucket;
  cash: AvailableCreditBucket;
  both: AvailableCreditBucket;
  allCards: AvailableCreditCardItem[];
}

function roundCurrency(value: number): number {
  return Math.round(value * 100) / 100;
}

/**
 * Splits total available credit across Credit-only, Cash-Loan-only, and Both cards
 * based on each credit card's configured `creditUsageMode` (defaults to 'both').
 */
export function computeAvailableCreditByUsageMode(
  cards: UserCard[],
  financeTransactions: FinanceBankTransaction[],
  todayKey: string,
  cashflowTransactions?: Transaction[],
  hiddenIds?: Set<string>
): AvailableCreditUsageBreakdown {
  const creditBucket: AvailableCreditBucket = { total: 0, creditLimit: 0, cards: [] };
  const cashBucket: AvailableCreditBucket = { total: 0, creditLimit: 0, cards: [] };
  const bothBucket: AvailableCreditBucket = { total: 0, creditLimit: 0, cards: [] };
  const allCards: AvailableCreditCardItem[] = [];

  for (const card of cards) {
    if (card.kind !== 'credit') continue;
    const metrics = computeIsolatedCreditCardMetrics(
      card,
      financeTransactions,
      todayKey,
      cashflowTransactions,
      hiddenIds
    );
    const usageMode: CreditCardUsageMode = card.creditUsageMode ?? 'both';
    const item: AvailableCreditCardItem = {
      card,
      usageMode,
      availableCredit: roundCurrency(metrics.availableCredit),
      creditLimit: roundCurrency(metrics.creditLimit),
      unpaidCharges: roundCurrency(metrics.unpaidCharges),
    };
    allCards.push(item);

    const target =
      usageMode === 'credit'
        ? creditBucket
        : usageMode === 'cash_loan'
          ? cashBucket
          : bothBucket;
    target.total = roundCurrency(target.total + item.availableCredit);
    target.creditLimit = roundCurrency(target.creditLimit + item.creditLimit);
    target.cards.push(item);
  }

  return {
    totalAvailableCredit: roundCurrency(
      creditBucket.total + cashBucket.total + bothBucket.total
    ),
    totalCreditLimit: roundCurrency(
      creditBucket.creditLimit + cashBucket.creditLimit + bothBucket.creditLimit
    ),
    credit: creditBucket,
    cash: cashBucket,
    both: bothBucket,
    allCards,
  };
}

