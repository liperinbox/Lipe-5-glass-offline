import {
  AutomationRule,
  LedgerState,
  Transaction,
  TransactionType,
  UserCard,
} from '../types/ledger';
import { addMonths, compareMonths, getDaysInMonth, isValidDateKey, minMonth } from './date';
import {
  buildDateForMonthDay,
  computeCreditCardInstallmentSchedule,
  CreditCardInstallmentScheduleItem,
} from './cardManagement';
import { createTransactionId } from './parser';

function roundPeso(value: number): number {
  return Math.round(value * 100) / 100;
}

/**
 * Computes the installment schedule for a Cash Loan Automation occurrence.
 * Uses the assigned Credit Card's exact billing cycle + dueDay when available,
 * or falls back cleanly to consecutive monthly dates if the card was removed.
 */
export function computeLoanAutomationSchedule(
  card: UserCard | undefined,
  happeningDate: string,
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
  if (card) {
    return computeCreditCardInstallmentSchedule(
      card,
      happeningDate,
      totalAmount,
      interestPct,
      terms
    );
  }

  const safeTerms = Math.max(1, Math.min(60, Math.floor(Number(terms) || 1)));
  const safePrincipal = roundPeso(Math.max(0, Number(totalAmount) || 0));
  const safePct = Math.max(0, Number(interestPct) || 0);
  const safeDate = isValidDateKey(happeningDate) ? happeningDate : '2026-01-01';
  const baseMonth = safeDate.slice(0, 7);
  const anchorDay = Number(safeDate.slice(8, 10)) || 1;

  const basePrincipal = roundPeso(safePrincipal / safeTerms);
  const monthlyInterest = safePct > 0 ? roundPeso(safePrincipal * (safePct / 100)) : 0;

  const items: CreditCardInstallmentScheduleItem[] = [];
  for (let idx = 0; idx < safeTerms; idx++) {
    const dueDate = buildDateForMonthDay(addMonths(baseMonth, idx + 1), anchorDay);
    const isLast = idx === safeTerms - 1;
    const principal = isLast
      ? roundPeso(safePrincipal - basePrincipal * (safeTerms - 1))
      : basePrincipal;
    const dueAmount = roundPeso(principal + monthlyInterest);
    items.push({
      termIndex: idx + 1,
      terms: safeTerms,
      dueDate,
      principal,
      interestAmount: monthlyInterest,
      dueAmount,
    });
  }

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

export interface DefaultAutomationIconOption {
  key: string;
  tagName: string;
  iconId: string;
  preferredType: TransactionType;
}

/**
 * Default pre-populated icons for the Admin Automation glassmorphic carousel.
 * Includes Rent, Electricity, Water, Food, Family Support, plus Salary for payroll inflows.
 */
export const DEFAULT_AUTOMATION_ICONS: DefaultAutomationIconOption[] = [
  { key: 'default-rent', tagName: 'Rent', iconId: 'rent', preferredType: 'outflow' },
  {
    key: 'default-electricity',
    tagName: 'Electricity',
    iconId: 'electricity',
    preferredType: 'outflow',
  },
  { key: 'default-water', tagName: 'Water', iconId: 'water', preferredType: 'outflow' },
  { key: 'default-food', tagName: 'Food', iconId: 'food', preferredType: 'outflow' },
  {
    key: 'default-family-support',
    tagName: 'Family Support',
    iconId: 'family',
    preferredType: 'outflow',
  },
  { key: 'default-salary', tagName: 'Salary', iconId: 'salary', preferredType: 'inflow' },
];

const DEFAULT_AUTOMATION_TAG_NAMES = new Set(
  DEFAULT_AUTOMATION_ICONS.map((d) => d.tagName.toLowerCase())
);
const DEFAULT_AUTOMATION_ICON_IDS = new Set(
  DEFAULT_AUTOMATION_ICONS.map((d) => d.iconId.toLowerCase())
);

/**
 * Returns true when an automation tag represents one of the 6 default automation icons
 * (Rent, Electricity, Water, Food, Family Support, Salary) and is not linked to an App or Friend.
 */
export function isDefaultAutomationTag(
  tagName: string,
  iconId?: string,
  sourceKind?: 'app' | 'category' | 'friend'
): boolean {
  if (sourceKind === 'app' || sourceKind === 'friend') return false;
  const lowerName = tagName.trim().toLowerCase();
  if (DEFAULT_AUTOMATION_TAG_NAMES.has(lowerName)) return true;
  if (iconId && DEFAULT_AUTOMATION_ICON_IDS.has(iconId.trim().toLowerCase())) return true;
  return false;
}

export const SHORT_MONTH_ITEMS: ReadonlyArray<{ month: number; label: string }> = [
  { month: 1, label: 'Jan' },
  { month: 2, label: 'Feb' },
  { month: 3, label: 'Mar' },
  { month: 4, label: 'Apr' },
  { month: 5, label: 'May' },
  { month: 6, label: 'Jun' },
  { month: 7, label: 'Jul' },
  { month: 8, label: 'Aug' },
  { month: 9, label: 'Sep' },
  { month: 10, label: 'Oct' },
  { month: 11, label: 'Nov' },
  { month: 12, label: 'Dec' },
];

const SALARY_PAYROLL_REGEX = /\b(salary|payroll|paycheck|sahod|sweldo|payday)\b/i;

/**
 * Hidden background rule detector:
 * True whenever the selected icon/tag represents Salary or a payroll inflow.
 */
export function isSalaryAutomationTag(
  tagName: string,
  iconId?: string,
  type?: TransactionType
): boolean {
  if (iconId === 'salary') return true;
  const trimmed = tagName.trim();
  if (!trimmed) return false;
  if (SALARY_PAYROLL_REGEX.test(trimmed)) return true;
  if (type === 'inflow' && trimmed.toLowerCase().includes('salary')) return true;
  return false;
}

/**
 * Computes the scheduled YYYY-MM-DD date for (year, month, dayOfMonth).
 * - Clamps dayOfMonth to the month's valid day count (28/29/30/31).
 * - When `applySalaryFridayRule` is true and the target date falls on Saturday or Sunday,
 *   automatically shifts backward to the preceding Friday (a valid weekday).
 */
export function computeScheduledAutomationDate(
  year: number,
  month: number,
  dayOfMonth: number,
  applySalaryFridayRule: boolean
): string {
  const safeYear = Math.min(2999, Math.max(1970, Math.round(year)));
  const safeMonth = Math.min(12, Math.max(1, Math.round(month)));
  const maxDay = getDaysInMonth(safeYear, safeMonth);
  const clampedDay = Math.min(maxDay, Math.max(1, Math.round(dayOfMonth)));

  const dt = new Date(Date.UTC(safeYear, safeMonth - 1, clampedDay));

  if (applySalaryFridayRule) {
    const dow = dt.getUTCDay(); // 0 = Sun, 6 = Sat
    if (dow === 6) {
      dt.setUTCDate(dt.getUTCDate() - 1); // Saturday -> Friday
    } else if (dow === 0) {
      dt.setUTCDate(dt.getUTCDate() - 2); // Sunday -> Friday
    }
  }

  const y = String(dt.getUTCFullYear()).padStart(4, '0');
  const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const d = String(dt.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function buildAutomationSlotMonthKey(year: number, month: number): string {
  const safeYear = Math.min(2999, Math.max(1970, Math.round(year)));
  const safeMonth = Math.min(12, Math.max(1, Math.round(month)));
  return `${String(safeYear).padStart(4, '0')}-${String(safeMonth).padStart(2, '0')}`;
}

export function formatRuleMonthsSummary(months: number[]): string {
  const sorted = Array.from(new Set(months.filter((m) => m >= 1 && m <= 12))).sort((a, b) => a - b);
  if (sorted.length === 0) return 'No months';
  if (sorted.length === 12) return 'Jan–Dec (All)';
  if (sorted.length <= 4) {
    return sorted
      .map((m) => SHORT_MONTH_ITEMS[m - 1]?.label ?? '')
      .filter(Boolean)
      .join(', ');
  }
  const first = SHORT_MONTH_ITEMS[sorted[0] - 1]?.label ?? '';
  const last = SHORT_MONTH_ITEMS[sorted[sorted.length - 1] - 1]?.label ?? '';
  return `${sorted.length} mos (${first}–${last})`;
}

/**
 * Synchronizes admin AutomationRule schedules into `state.transactions` deterministically.
 *
 * Guarantees for regular Inflow/Outflow rules:
 * 1. Past dates strictly before `todayKey` are NEVER generated, modified, or removed.
 * 2. Confirmed rows (`status === 'confirmed'`) and manually edited rows (`automationEdited === true`)
 *    are NEVER overwritten or deleted by rule sync.
 * 3. Suppressed single-month occurrences (`suppressedAutomationSlots`) stay suppressed across reloads.
 * 4. Strictly prevents duplicates by keying on `${automationId}:${automationMonthKey}`.
 *
 * Guarantees for Loan Automation rules (`isLoanAutomation === true`, Cash Loan mode):
 * - When ACTIVE (master ON + rule enabled), generates both the Cash Loan inflow on the happening date
 *   and all billing-cycle Due Date outflows for every assigned month.
 * - When PAUSED / DEACTIVATED (rule disabled, master OFF, or deleted), removes all unedited Cash Loan
 *   inflows and due-date outflows cleanly from Cashflow so pausing immediately deactivates them.
 */
export function syncAutomationTransactions(
  state: LedgerState,
  todayKey: string
): LedgerState {
  const rules = state.automations ?? [];
  const hasExistingAutomationTxs = state.transactions.some((tx) => Boolean(tx.automationId));
  if (rules.length === 0 && !hasExistingAutomationTxs) {
    return state;
  }

  const isMasterEnabled = state.automationsEnabled !== false;
  const safeToday = isValidDateKey(todayKey) ? todayKey : '2026-01-01';
  const suppressed = new Set(state.suppressedAutomationSlots ?? []);
  const ruleMap = new Map<string, AutomationRule>();
  for (const r of rules) {
    ruleMap.set(r.id, r);
  }

  const creditCardMap = new Map<string, UserCard>();
  for (const card of state.cards ?? []) {
    if (card.kind === 'credit') {
      creditCardMap.set(card.id, card);
    }
  }
  const savingsAppIds = new Set(
    (state.apps ?? []).filter((a) => a.kind === 'savings').map((a) => a.id)
  );

  // Group existing automation transactions by canonical slot to guard against any duplicates
  const nextTransactions: Transaction[] = [];
  const presentSlots = new Set<string>(); // `${automationId}:${YYYY-MM}` for regular automations

  // Preserve stable IDs/createdAt for active Loan Automation rows, and track manually edited loan rows
  const existingLoanInflowMeta = new Map<string, { id: string; createdAt: number }>();
  const existingLoanOutflowMeta = new Map<string, Array<{ id: string; createdAt: number }>>();
  const editedLoanInflowGroups = new Set<string>();
  const editedLoanOutflowKeys = new Set<string>();

  for (const tx of state.transactions) {
    if (!tx.automationId) {
      nextTransactions.push(tx);
      continue;
    }

    const slotMonthKey = tx.automationMonthKey || tx.date.slice(0, 7);
    const slotKey = `${tx.automationId}:${slotMonthKey}`;
    const rule = ruleMap.get(tx.automationId);
    const isLoanAutoTx = Boolean(
      rule?.isLoanAutomation || tx.loanGroupId?.startsWith('autoloan_')
    );

    if (isLoanAutoTx) {
      if (tx.automationEdited) {
        nextTransactions.push(tx);
        if (tx.loanGroupId) {
          if (tx.type === 'inflow') {
            editedLoanInflowGroups.add(tx.loanGroupId);
          } else {
            editedLoanOutflowKeys.add(`${tx.loanGroupId}:${tx.date}`);
          }
        }
        continue;
      }

      // Cache existing unedited row IDs so active Loan Automations reuse them deterministically;
      // if paused / master OFF / deleted / month unselected, omitting here cleanly deactivates them.
      if (tx.type === 'inflow') {
        if (!existingLoanInflowMeta.has(slotKey)) {
          existingLoanInflowMeta.set(slotKey, { id: tx.id, createdAt: tx.createdAt });
        }
      } else {
        const list = existingLoanOutflowMeta.get(slotKey) ?? [];
        list.push({ id: tx.id, createdAt: tx.createdAt });
        existingLoanOutflowMeta.set(slotKey, list);
      }
      continue;
    }

    // Regular Inflow / Outflow automation protection:
    // Protect past-day entries (< todayKey), manually edited rows, or already confirmed rows
    if (tx.date < safeToday || tx.automationEdited || tx.status === 'confirmed') {
      if (!presentSlots.has(slotKey)) {
        nextTransactions.push(tx);
        presentSlots.add(slotKey);
      }
      continue;
    }

    // Drop duplicate unconfirmed future occurrence if slot already occupied
    if (presentSlots.has(slotKey)) {
      continue;
    }

    if (!isMasterEnabled || !rule || !rule.enabled || rule.amount <= 0 || suppressed.has(slotKey)) {
      continue;
    }

    // Verify slot still belongs to rule's (year, months)
    const [slotYearStr, slotMonthStr] = slotMonthKey.split('-');
    const slotYear = Number(slotYearStr);
    const slotMonth = Number(slotMonthStr);
    const slotActive =
      slotYear === rule.year && rule.months.includes(slotMonth);

    if (!slotActive) {
      continue;
    }

    const applyFridayRule = isSalaryAutomationTag(rule.tagName, rule.iconId, rule.type);
    const updatedDate = computeScheduledAutomationDate(
      rule.year,
      slotMonth,
      rule.dayOfMonth,
      applyFridayRule
    );

    // Skip past dates strictly before Today
    if (updatedDate < safeToday) {
      continue;
    }

    const {
      sourceKind: _prevKind,
      sourceId: _prevSourceId,
      ...restTx
    } = tx;

    const resolvedSource =
      rule.sourceKind && rule.sourceId
        ? { sourceKind: rule.sourceKind, sourceId: rule.sourceId }
        : rule.categoryId
          ? { sourceKind: 'category' as const, sourceId: rule.categoryId }
          : {};

    nextTransactions.push({
      ...restTx,
      date: updatedDate,
      description: rule.tagName,
      type: rule.type,
      amount: rule.amount,
      status: updatedDate === safeToday ? 'confirmed' : tx.status === 'missed' ? 'missed' : 'pending',
      automationId: rule.id,
      automationMonthKey: slotMonthKey,
      ...resolvedSource,
    });
    presentSlots.add(slotKey);
  }

  // Materialize active slots for enabled rules
  const baseTime = Date.now();
  let offsetCounter = 0;
  const addedMonths: string[] = [];

  for (const rule of rules) {
    if (!isMasterEnabled || !rule.enabled || rule.amount <= 0) continue;
    const sortedMonths = Array.from(
      new Set(rule.months.filter((m) => Number.isInteger(m) && m >= 1 && m <= 12))
    ).sort((a, b) => a - b);

    // LOAN AUTOMATION (Cash Loan only for now)
    if (rule.isLoanAutomation) {
      if (rule.loanAutomationMode === 'credit') continue;

      const card = rule.loanCardId ? creditCardMap.get(rule.loanCardId) : undefined;
      const depositBankId =
        rule.loanDepositBankId && savingsAppIds.has(rule.loanDepositBankId)
          ? rule.loanDepositBankId
          : undefined;
      const terms = Math.max(1, Math.min(60, Math.round(rule.loanTerms ?? 1)));
      const interestPct = Math.max(0, Number(rule.loanInterestPct) || 0);
      const baseLabel = rule.tagName.trim() || (card ? card.name : 'Cash Loan');

      for (const month of sortedMonths) {
        const slotMonthKey = buildAutomationSlotMonthKey(rule.year, month);
        const slotKey = `${rule.id}:${slotMonthKey}`;
        if (suppressed.has(slotKey)) continue;

        const happeningDate = computeScheduledAutomationDate(
          rule.year,
          month,
          rule.dayOfMonth,
          false
        );
        const loanGroupId = `autoloan_${rule.id}_${slotMonthKey}`;
        const schedule = computeLoanAutomationSchedule(
          card,
          happeningDate,
          rule.amount,
          interestPct,
          terms
        );

        // 1. Emit Cash Loan Inflow on happening date
        if (!editedLoanInflowGroups.has(loanGroupId)) {
          const inMeta = existingLoanInflowMeta.get(slotKey);
          offsetCounter += 1;
          nextTransactions.push({
            id: inMeta?.id ?? createTransactionId(),
            date: happeningDate,
            description: `${baseLabel} (Cash Loan)`,
            type: 'inflow',
            amount: schedule.totalPrincipal,
            status: happeningDate <= safeToday ? 'confirmed' : 'pending',
            createdAt: inMeta?.createdAt ?? baseTime + offsetCounter,
            isLoan: true,
            loanGroupId,
            loanPrincipalAmount: schedule.totalPrincipal,
            loanTerms: schedule.terms,
            loanInterestPct: schedule.interestPct,
            ...(card ? { cardId: card.id } : {}),
            ...(depositBankId
              ? { loanDepositBankId: depositBankId, paymentMethodAppId: depositBankId }
              : {}),
            automationId: rule.id,
            automationMonthKey: slotMonthKey,
          });
          addedMonths.push(happeningDate.slice(0, 7));
        }

        // 2. Emit scheduled Due Date Outflows
        const outMetaList = existingLoanOutflowMeta.get(slotKey) ?? [];
        schedule.items.forEach((item, itemIdx) => {
          if (editedLoanOutflowKeys.has(`${loanGroupId}:${item.dueDate}`)) return;
          const outMeta = outMetaList[itemIdx];
          offsetCounter += 1;
          const termTag = schedule.terms > 1 ? ` ${item.termIndex}/${schedule.terms}` : '';
          const pctTag = schedule.interestPct > 0 ? ` · +${schedule.interestPct}%` : '';
          nextTransactions.push({
            id: outMeta?.id ?? createTransactionId(),
            date: item.dueDate,
            description: `${baseLabel} (Due${termTag}${pctTag})`,
            type: 'outflow',
            amount: item.dueAmount,
            status: item.dueDate <= safeToday ? 'confirmed' : 'pending',
            createdAt: outMeta?.createdAt ?? baseTime + offsetCounter,
            isLoan: true,
            loanGroupId,
            loanPrincipalAmount: schedule.totalPrincipal,
            loanTerms: schedule.terms,
            loanInterestPct: schedule.interestPct,
            ...(card ? { cardId: card.id } : {}),
            automationId: rule.id,
            automationMonthKey: slotMonthKey,
          });
          addedMonths.push(item.dueDate.slice(0, 7));
        });
      }
      continue;
    }

    // REGULAR INFLOW / OUTFLOW AUTOMATION (Today or future only)
    const applyFridayRule = isSalaryAutomationTag(rule.tagName, rule.iconId, rule.type);

    for (const month of sortedMonths) {
      const slotMonthKey = buildAutomationSlotMonthKey(rule.year, month);
      const slotKey = `${rule.id}:${slotMonthKey}`;
      if (presentSlots.has(slotKey) || suppressed.has(slotKey)) continue;

      const targetDate = computeScheduledAutomationDate(
        rule.year,
        month,
        rule.dayOfMonth,
        applyFridayRule
      );

      // Confirmed behavior: skip past dates strictly before Today
      if (targetDate < safeToday) continue;

      offsetCounter += 1;
      const resolvedSource =
        rule.sourceKind && rule.sourceId
          ? { sourceKind: rule.sourceKind, sourceId: rule.sourceId }
          : rule.categoryId
            ? { sourceKind: 'category' as const, sourceId: rule.categoryId }
            : {};

      nextTransactions.push({
        id: createTransactionId(),
        date: targetDate,
        description: rule.tagName,
        type: rule.type,
        amount: rule.amount,
        status: targetDate === safeToday ? 'confirmed' : 'pending',
        createdAt: baseTime + offsetCounter,
        automationId: rule.id,
        automationMonthKey: slotMonthKey,
        ...resolvedSource,
      });
      presentSlots.add(slotKey);
      addedMonths.push(targetDate.slice(0, 7));
    }
  }

  let nextRootMonth = state.rootMonth;
  let nextRootBalance = state.rootBalance;
  let nextRootDate = state.rootDate;
  const nextManualOverrides = { ...state.manualOverrides };
  const nextStartingDates = { ...(state.startingDates ?? {}) };

  if (addedMonths.length > 0) {
    const earliestAdded = minMonth(addedMonths);
    if (!nextRootMonth) {
      nextRootMonth = earliestAdded;
    } else if (compareMonths(earliestAdded, nextRootMonth) < 0) {
      if (nextManualOverrides[nextRootMonth] === undefined && nextRootBalance !== 0) {
        nextManualOverrides[nextRootMonth] = nextRootBalance;
      }
      if (nextRootDate && !nextStartingDates[nextRootMonth]) {
        nextStartingDates[nextRootMonth] = nextRootDate;
      }
      nextRootMonth = earliestAdded;
      nextRootBalance = 0;
      nextRootDate = undefined;
    }
  }

  return {
    ...state,
    rootMonth: nextRootMonth,
    rootDate: nextRootDate,
    rootBalance: nextRootBalance,
    manualOverrides: nextManualOverrides,
    startingDates: nextStartingDates,
    transactions: nextTransactions,
  };
}

/**
 * Deletes an AutomationRule and removes its generated transactions.
 * - For regular Inflow/Outflow rules: clears future unconfirmed & unedited rows while preserving past/confirmed.
 * - For Loan Automation rules: clears all unedited generated Cash Loan inflows & due-date outflows.
 */
export function deleteAutomationRule(
  state: LedgerState,
  ruleId: string,
  todayKey: string
): LedgerState {
  const safeToday = isValidDateKey(todayKey) ? todayKey : '2026-01-01';
  const targetRule = (state.automations ?? []).find((r) => r.id === ruleId);
  const nextAutomations = (state.automations ?? []).filter((r) => r.id !== ruleId);
  const nextTransactions = state.transactions.filter((tx) => {
    if (tx.automationId !== ruleId) return true;
    const isLoanAutoTx = Boolean(
      targetRule?.isLoanAutomation || tx.loanGroupId?.startsWith('autoloan_')
    );
    if (isLoanAutoTx) {
      return Boolean(tx.automationEdited);
    }
    if (tx.date < safeToday || tx.status === 'confirmed' || tx.automationEdited) return true;
    return false;
  });
  const nextSuppressed = (state.suppressedAutomationSlots ?? []).filter(
    (slot) => !slot.startsWith(`${ruleId}:`)
  );

  return {
    ...state,
    automations: nextAutomations,
    suppressedAutomationSlots: nextSuppressed,
    transactions: nextTransactions,
  };
}
