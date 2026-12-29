import {
  AppAccountKind,
  AutomationRule,
  BusinessLoanFundingKind,
  BusinessLoanRecord,
  CalendarEvent,
  DeficitBankTransaction,
  FinanceBankTransaction,
  FinanceBankTransactionType,
  LedgerState,
  SalaryConfig,
  SellBusinessBatch,
  SellBusinessCatalogItem,
  SellBusinessItem,
  SellBusinessRecord,
  SellBusinessSale,
  SellItemLogoId,
  TimeMachinePlan,
  TimeMachinePlanActionType,
  Transaction,
  TransactionSourceKind,
  TransactionStatus,
  TransactionType,
  UserApp,
  UserCard,
  UserCategory,
  UserFriend,
} from '../types/ledger';
import { getCardPreset, VALID_CARD_PRESET_IDS } from './cardManagement';
import { isValidDateKey, isValidMonthKey, minMonth } from './date';
import { createTransactionId } from './parser';
import {
  buildRecentUsageFromLedgerState,
  getRecentUsageMap,
  restoreRecentUsageMap,
} from './recentUsage';
import { MAX_SELL_CATALOG_ITEMS, sanitizeVolumeMl } from './sellBusinessSync';
import { VALID_SELL_ITEM_LOGO_IDS } from './sellItemLogos';

const STORAGE_KEY_PREFIX = 'pesoledger_state_v1';
export const OFFLINE_WORKSPACE_ID = 'offline_local';
const VALID_ID_REGEX = /^[a-zA-Z0-9_\-]{1,128}$/;
const VALID_DESC_TAG_REGEX = /^(app|category|friend):[a-zA-Z0-9_\-]{1,128}$/;
export const USERNAME_REGEX = /^[a-z0-9_]{3,24}$/;

export function normalizeUsernameInput(raw: string): string {
  return raw.trim().replace(/^@+/, '').toLowerCase();
}

export function validateUsername(
  raw: string
): { ok: true; username: string } | { ok: false; error: string } {
  const normalized = normalizeUsernameInput(raw);
  if (!normalized) {
    return { ok: false, error: 'Please enter a username.' };
  }
  if (normalized.length < 3) {
    return { ok: false, error: 'Username must be at least 3 characters.' };
  }
  if (normalized.length > 24) {
    return { ok: false, error: 'Username must be 24 characters or fewer.' };
  }
  if (!USERNAME_REGEX.test(normalized)) {
    return {
      ok: false,
      error: 'Use only lowercase letters, numbers, and underscores (_).',
    };
  }
  return { ok: true, username: normalized };
}

export function sanitizeDescriptionTags(raw: unknown): string[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const seen = new Set<string>();
  const cleaned: string[] = [];
  for (const entry of raw) {
    if (typeof entry !== 'string') continue;
    const trimmed = entry.trim();
    if (!VALID_DESC_TAG_REGEX.test(trimmed) || seen.has(trimmed)) continue;
    seen.add(trimmed);
    cleaned.push(trimmed);
    if (cleaned.length >= 50) break;
  }
  return cleaned.length > 0 ? cleaned : undefined;
}

function getStorageKey(userId?: string | null): string {
  const resolved = userId && userId.trim() ? userId.trim() : OFFLINE_WORKSPACE_ID;
  return `${STORAGE_KEY_PREFIX}_${resolved}`;
}

export function ensureValidId(raw: unknown): string {
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (VALID_ID_REGEX.test(trimmed)) return trimmed;
  }
  return createTransactionId();
}

export const EMPTY_LEDGER_STATE: LedgerState = {
  rootMonth: null,
  rootDate: undefined,
  rootBalance: 0,
  manualOverrides: {},
  startingDates: {},
  transactions: [],
  profile: { name: '' },
  salaries: [],
  suppressedSalaryMonths: [],
  apps: [],
  categories: [],
  friends: [],
  cards: [],
  automationsEnabled: true,
  automations: [],
  suppressedAutomationSlots: [],
  financeTransactions: [],
  cardsCashflowSyncEnabled: true,
  businessLoanEnabled: true,
  businessLoans: [],
  sellBusinesses: [],
  calendarEnabled: true,
  calendarEvents: [],
  deficitBankTransactions: [],
  timeMachinePlans: [],
};

function findLegacyCachedLedgerState(): LedgerState | null {
  try {
    let best: LedgerState | null = null;
    let bestScore = -1;

    for (let i = 0; i < localStorage.length; i += 1) {
      const key = localStorage.key(i);
      if (!key) continue;
      if (key !== STORAGE_KEY_PREFIX && !key.startsWith(`${STORAGE_KEY_PREFIX}_`)) continue;
      if (key === getStorageKey(OFFLINE_WORKSPACE_ID)) continue;

      const raw = localStorage.getItem(key);
      if (!raw) continue;
      try {
        const parsed = sanitizeLedgerState(JSON.parse(raw));
        const isInitialized =
          parsed.rootMonth !== null ||
          parsed.transactions.length > 0 ||
          Object.keys(parsed.manualOverrides).length > 0;
        if (!isInitialized) continue;
        const score =
          parsed.transactions.length * 10 +
          (parsed.apps?.length ?? 0) +
          (parsed.financeTransactions?.length ?? 0) +
          (parsed.rootMonth ? 1 : 0);
        if (score > bestScore) {
          bestScore = score;
          best = parsed;
        }
      } catch {
        // Ignore malformed legacy entry
      }
    }

    return best;
  } catch {
    return null;
  }
}

export function loadLedgerState(userId?: string | null): LedgerState {
  const targetKey = getStorageKey(userId);
  try {
    const raw = localStorage.getItem(targetKey);
    if (raw) {
      return sanitizeLedgerState(JSON.parse(raw));
    }

    // Automatically migrate previously cached browser data into the offline workspace
    if (!userId || userId === OFFLINE_WORKSPACE_ID) {
      const legacy = findLegacyCachedLedgerState();
      if (legacy) {
        saveLedgerState(legacy, OFFLINE_WORKSPACE_ID);
        return legacy;
      }
    }
    return EMPTY_LEDGER_STATE;
  } catch {
    return EMPTY_LEDGER_STATE;
  }
}

export function saveLedgerState(state: LedgerState, userId?: string | null): void {
  try {
    localStorage.setItem(getStorageKey(userId), JSON.stringify(state));
  } catch {
    // Ignore storage quota errors silently
  }
}

export function clearLedgerStorage(userId?: string | null): void {
  try {
    localStorage.removeItem(getStorageKey(userId));
  } catch {
    // Ignore
  }
}

function normalizeStatus(raw: unknown): TransactionStatus {
  if (raw === 'confirmed' || raw === '✅') return 'confirmed';
  if (raw === 'missed' || raw === '❌') return 'missed';
  return 'pending';
}

function normalizeType(raw: unknown): TransactionType {
  if (raw === 'inflow' || raw === 'receivable' || raw === 'income') return 'inflow';
  return 'outflow';
}

export function sanitizeLedgerState(input: unknown): LedgerState {
  if (!input || typeof input !== 'object') {
    return EMPTY_LEDGER_STATE;
  }

  const obj = input as Record<string, unknown>;
  const rawTxs = Array.isArray(obj.transactions) ? obj.transactions : [];

  const transactions: Transaction[] = [];
  rawTxs.forEach((item, idx) => {
    if (!item || typeof item !== 'object') return;
    const rec = item as Record<string, unknown>;
    const date = typeof rec.date === 'string' ? rec.date.trim() : '';
    if (!isValidDateKey(date)) return;
    const amount = Number(rec.amount);
    if (!Number.isFinite(amount) || amount < 0) return;

    const description =
      typeof rec.description === 'string' && rec.description.trim()
        ? rec.description.trim().slice(0, 300)
        : 'Transaction';

    const rawSourceKind = rec.sourceKind;
    const sourceKind: TransactionSourceKind | undefined =
      rawSourceKind === 'app' || rawSourceKind === 'category' || rawSourceKind === 'friend'
        ? rawSourceKind
        : undefined;
    const sourceId =
      sourceKind && typeof rec.sourceId === 'string' && VALID_ID_REGEX.test(rec.sourceId.trim())
        ? rec.sourceId.trim()
        : undefined;
    const salaryId =
      typeof rec.salaryId === 'string' && VALID_ID_REGEX.test(rec.salaryId.trim())
        ? rec.salaryId.trim()
        : undefined;
    const loanGroupId =
      typeof rec.loanGroupId === 'string' && VALID_ID_REGEX.test(rec.loanGroupId.trim())
        ? rec.loanGroupId.trim()
        : undefined;
    const rawLoanInterest = rec.loanInterestPct;
    const loanInterestPct =
      typeof rawLoanInterest === 'number' &&
      Number.isFinite(rawLoanInterest) &&
      rawLoanInterest >= 0
        ? rawLoanInterest
        : undefined;
    const rawLoanPrincipal = Number(rec.loanPrincipalAmount);
    const loanPrincipalAmount =
      rec.loanPrincipalAmount !== undefined &&
      Number.isFinite(rawLoanPrincipal) &&
      rawLoanPrincipal > 0
        ? Math.round(rawLoanPrincipal * 100) / 100
        : undefined;
    const rawLoanTerms = Math.round(Number(rec.loanTerms));
    const loanTerms =
      rec.loanTerms !== undefined && Number.isInteger(rawLoanTerms) && rawLoanTerms >= 1 && rawLoanTerms <= 120
        ? rawLoanTerms
        : undefined;
    const cardId =
      typeof rec.cardId === 'string' && VALID_ID_REGEX.test(rec.cardId.trim())
        ? rec.cardId.trim()
        : undefined;
    const paymentMethodAppId =
      typeof rec.paymentMethodAppId === 'string' &&
      VALID_ID_REGEX.test(rec.paymentMethodAppId.trim())
        ? rec.paymentMethodAppId.trim()
        : undefined;
    const loanDepositBankId =
      typeof rec.loanDepositBankId === 'string' &&
      VALID_ID_REGEX.test(rec.loanDepositBankId.trim())
        ? rec.loanDepositBankId.trim()
        : undefined;
    const cardPaymentForCardId =
      typeof rec.cardPaymentForCardId === 'string' &&
      VALID_ID_REGEX.test(rec.cardPaymentForCardId.trim())
        ? rec.cardPaymentForCardId.trim()
        : undefined;
    const automationId =
      typeof rec.automationId === 'string' && VALID_ID_REGEX.test(rec.automationId.trim())
        ? rec.automationId.trim()
        : undefined;
    const automationMonthKey =
      typeof rec.automationMonthKey === 'string' && isValidMonthKey(rec.automationMonthKey.trim())
        ? rec.automationMonthKey.trim()
        : undefined;
    const linkedFinanceTxId =
      typeof rec.linkedFinanceTxId === 'string' && VALID_ID_REGEX.test(rec.linkedFinanceTxId.trim())
        ? rec.linkedFinanceTxId.trim()
        : undefined;
    const businessLoanId =
      typeof rec.businessLoanId === 'string' && VALID_ID_REGEX.test(rec.businessLoanId.trim())
        ? rec.businessLoanId.trim()
        : undefined;
    const businessLoanRole: Transaction['businessLoanRole'] =
      rec.businessLoanRole === 'borrower_inflow' || rec.businessLoanRole === 'card_outflow'
        ? rec.businessLoanRole
        : undefined;
    const sellBusinessId =
      typeof rec.sellBusinessId === 'string' && VALID_ID_REGEX.test(rec.sellBusinessId.trim())
        ? rec.sellBusinessId.trim()
        : undefined;
    const sellBatchId =
      typeof rec.sellBatchId === 'string' && VALID_ID_REGEX.test(rec.sellBatchId.trim())
        ? rec.sellBatchId.trim()
        : undefined;
    const calendarEventId =
      typeof rec.calendarEventId === 'string' && VALID_ID_REGEX.test(rec.calendarEventId.trim())
        ? rec.calendarEventId.trim()
        : undefined;
    const deficitBankTxId =
      typeof rec.deficitBankTxId === 'string' && VALID_ID_REGEX.test(rec.deficitBankTxId.trim())
        ? rec.deficitBankTxId.trim()
        : undefined;

    const descriptionTags = sanitizeDescriptionTags(rec.descriptionTags);

    transactions.push({
      id: ensureValidId(rec.id),
      date,
      description,
      type: normalizeType(rec.type),
      amount,
      status: normalizeStatus(rec.status),
      createdAt:
        typeof rec.createdAt === 'number' && Number.isFinite(rec.createdAt) && rec.createdAt >= 0
          ? rec.createdAt
          : Date.now() + idx,
      ...(salaryId ? { salaryId } : {}),
      ...(rec.salaryEdited === true ? { salaryEdited: true } : {}),
      ...(sourceKind && sourceId ? { sourceKind, sourceId } : {}),
      ...(descriptionTags ? { descriptionTags } : {}),
      ...(rec.hearted === true ? { hearted: true } : {}),
      ...(rec.hidden === true ? { hidden: true } : {}),
      ...(rec.isLoan === true ? { isLoan: true } : {}),
      ...(loanGroupId ? { loanGroupId } : {}),
      ...(loanInterestPct !== undefined ? { loanInterestPct } : {}),
      ...(loanPrincipalAmount !== undefined ? { loanPrincipalAmount } : {}),
      ...(loanTerms !== undefined ? { loanTerms } : {}),
      ...(cardId ? { cardId } : {}),
      ...(paymentMethodAppId ? { paymentMethodAppId } : {}),
      ...(rec.isCardCreditCharge === true ? { isCardCreditCharge: true } : {}),
      ...(rec.isCreditDisplayOnly === true ? { isCreditDisplayOnly: true } : {}),
      ...(loanDepositBankId ? { loanDepositBankId } : {}),
      ...(cardPaymentForCardId ? { cardPaymentForCardId } : {}),
      ...(automationId ? { automationId } : {}),
      ...(automationMonthKey ? { automationMonthKey } : {}),
      ...(rec.automationEdited === true ? { automationEdited: true } : {}),
      ...(linkedFinanceTxId ? { linkedFinanceTxId } : {}),
      ...(businessLoanId ? { businessLoanId } : {}),
      ...(businessLoanRole ? { businessLoanRole } : {}),
      ...(sellBusinessId ? { sellBusinessId } : {}),
      ...(sellBatchId ? { sellBatchId } : {}),
      ...(calendarEventId ? { calendarEventId } : {}),
      ...(deficitBankTxId ? { deficitBankTxId } : {}),
    });
  });

  const manualOverrides: Record<string, number> = {};
  if (obj.manualOverrides && typeof obj.manualOverrides === 'object') {
    for (const [k, v] of Object.entries(obj.manualOverrides as Record<string, unknown>)) {
      const num = Number(v);
      if (isValidMonthKey(k) && Number.isFinite(num)) {
        manualOverrides[k] = num;
      }
    }
  }

  const startingDates: Record<string, string> = {};
  if (obj.startingDates && typeof obj.startingDates === 'object') {
    for (const [k, v] of Object.entries(obj.startingDates as Record<string, unknown>)) {
      if (isValidMonthKey(k) && typeof v === 'string' && isValidDateKey(v.trim())) {
        startingDates[k] = v.trim();
      }
    }
  }

  const rootDate =
    typeof obj.rootDate === 'string' && isValidDateKey(obj.rootDate.trim())
      ? obj.rootDate.trim()
      : undefined;

  const rootBalance =
    typeof obj.rootBalance === 'number' && Number.isFinite(obj.rootBalance) ? obj.rootBalance : 0;

  const candidateMonths: string[] = [];
  if (typeof obj.rootMonth === 'string' && isValidMonthKey(obj.rootMonth)) {
    candidateMonths.push(obj.rootMonth);
  }
  if (rootDate) {
    candidateMonths.push(rootDate.slice(0, 7));
  }
  for (const tx of transactions) {
    candidateMonths.push(tx.date.slice(0, 7));
  }
  for (const mk of Object.keys(manualOverrides)) {
    candidateMonths.push(mk);
  }

  const rootMonth = candidateMonths.length > 0 ? minMonth(candidateMonths) : null;

  const rawProfile = obj.profile as Record<string, unknown> | undefined;
  const profileName =
    rawProfile && typeof rawProfile.name === 'string' ? rawProfile.name.slice(0, 100) : '';
  const rawUsername =
    rawProfile && typeof rawProfile.username === 'string'
      ? rawProfile.username.trim().replace(/^@+/, '').toLowerCase()
      : '';
  const profileUsername = /^[a-z0-9_]{3,24}$/.test(rawUsername) ? rawUsername : undefined;
  const profileLogoId =
    rawProfile &&
    typeof rawProfile.logoId === 'string' &&
    /^[a-zA-Z0-9_\-]{1,64}$/.test(rawProfile.logoId.trim())
      ? rawProfile.logoId.trim()
      : undefined;
  const rawLogoColor =
    rawProfile && typeof rawProfile.logoColor === 'string' ? rawProfile.logoColor.trim() : '';
  const profileLogoColor = /^#[0-9a-fA-F]{6}$/.test(rawLogoColor) ? rawLogoColor : undefined;

  const salaries: SalaryConfig[] = [];
  if (Array.isArray(obj.salaries)) {
    obj.salaries.forEach((s, idx) => {
      if (!s || typeof s !== 'object') return;
      const rec = s as Record<string, unknown>;
      const day = Math.min(31, Math.max(1, Math.round(Number(rec.dayOfMonth) || 1)));
      const amt = Math.max(0, Number(rec.amount) || 0);
      const name =
        typeof rec.name === 'string' && rec.name.trim()
          ? rec.name.trim().slice(0, 100)
          : `Salary ${idx + 1}`;
      salaries.push({
        id: ensureValidId(rec.id),
        name,
        dayOfMonth: day,
        amount: amt,
        enabled: rec.enabled !== false,
      });
    });
  }

  const suppressedSalaryMonths = Array.isArray(obj.suppressedSalaryMonths)
    ? obj.suppressedSalaryMonths
        .filter((x): x is string => typeof x === 'string' && x.length <= 160)
        .slice(0, 500)
    : [];

  const apps: UserApp[] = [];
  if (Array.isArray(obj.apps)) {
    obj.apps.forEach((a, idx) => {
      if (!a || typeof a !== 'object') return;
      const rec = a as Record<string, unknown>;
      const kind: AppAccountKind = rec.kind === 'debt' ? 'debt' : 'savings';
      const name =
        typeof rec.name === 'string' && rec.name.trim()
          ? rec.name.trim().slice(0, 100)
          : `App ${idx + 1}`;
      const rawColor = typeof rec.color === 'string' ? rec.color.trim() : '';
      const color = /^#[0-9a-fA-F]{6}$/.test(rawColor) ? rawColor : '#31b5ff';
      const creditLimitNum = Number(rec.creditLimit);
      const creditLimit =
        kind === 'debt' && Number.isFinite(creditLimitNum) && creditLimitNum >= 0
          ? creditLimitNum
          : undefined;
      const statementDayNum = Math.round(Number(rec.statementDay));
      const statementDay =
        kind === 'debt' &&
        Number.isInteger(statementDayNum) &&
        statementDayNum >= 1 &&
        statementDayNum <= 31
          ? statementDayNum
          : undefined;
      const dueDayNum = Math.round(Number(rec.dueDay));
      const dueDay =
        kind === 'debt' && Number.isInteger(dueDayNum) && dueDayNum >= 1 && dueDayNum <= 31
          ? dueDayNum
          : undefined;
      const presetId =
        typeof rec.presetId === 'string' && VALID_ID_REGEX.test(rec.presetId.trim())
          ? rec.presetId.trim()
          : undefined;
      apps.push({
        id: ensureValidId(rec.id),
        kind,
        name,
        color,
        ...(presetId ? { presetId } : {}),
        ...(creditLimit !== undefined ? { creditLimit } : {}),
        ...(statementDay !== undefined ? { statementDay } : {}),
        ...(dueDay !== undefined ? { dueDay } : {}),
        createdAt:
          typeof rec.createdAt === 'number' && Number.isFinite(rec.createdAt) && rec.createdAt >= 0
            ? rec.createdAt
            : Date.now() + idx,
      });
    });
  }

  const categories: UserCategory[] = [];
  if (Array.isArray(obj.categories)) {
    obj.categories.forEach((c, idx) => {
      if (!c || typeof c !== 'object') return;
      const rec = c as Record<string, unknown>;
      const name =
        typeof rec.name === 'string' && rec.name.trim()
          ? rec.name.trim().slice(0, 100)
          : `Category ${idx + 1}`;
      const rawColor = typeof rec.color === 'string' ? rec.color.trim() : '';
      const color = /^#[0-9a-fA-F]{6}$/.test(rawColor) ? rawColor : '#31b5ff';
      const iconId =
        typeof rec.iconId === 'string' && /^[a-zA-Z0-9_\-]{1,64}$/.test(rec.iconId.trim())
          ? rec.iconId.trim()
          : undefined;
      const description =
        typeof rec.description === 'string' && rec.description.trim()
          ? rec.description.trim().slice(0, 300)
          : undefined;
      categories.push({
        id: ensureValidId(rec.id),
        name,
        ...(description ? { description } : {}),
        color,
        ...(iconId ? { iconId } : {}),
        createdAt:
          typeof rec.createdAt === 'number' && Number.isFinite(rec.createdAt) && rec.createdAt >= 0
            ? rec.createdAt
            : Date.now() + idx,
      });
    });
  }

  const friends: UserFriend[] = [];
  if (Array.isArray(obj.friends)) {
    obj.friends.forEach((f, idx) => {
      if (!f || typeof f !== 'object') return;
      const rec = f as Record<string, unknown>;
      const name =
        typeof rec.name === 'string' && rec.name.trim()
          ? rec.name.trim().slice(0, 100)
          : `Friend ${idx + 1}`;
      const logoId =
        typeof rec.logoId === 'string' && /^[a-zA-Z0-9_\-]{1,64}$/.test(rec.logoId.trim())
          ? rec.logoId.trim()
          : 'funny-01';
      const rawColor = typeof rec.color === 'string' ? rec.color.trim() : '';
      const color = /^#[0-9a-fA-F]{6}$/.test(rawColor) ? rawColor : '#31b5ff';
      friends.push({
        id: ensureValidId(rec.id),
        name,
        logoId,
        color,
        createdAt:
          typeof rec.createdAt === 'number' && Number.isFinite(rec.createdAt) && rec.createdAt >= 0
            ? rec.createdAt
            : Date.now() + idx,
      });
    });
  }

  const cards: UserCard[] = [];
  if (Array.isArray(obj.cards)) {
    obj.cards.forEach((c, idx) => {
      if (!c || typeof c !== 'object') return;
      const rec = c as Record<string, unknown>;
      const rawPresetId = typeof rec.presetId === 'string' ? rec.presetId.trim() : '';
      const resolvedPresetId: UserCard['presetId'] = VALID_CARD_PRESET_IDS.has(
        rawPresetId as UserCard['presetId']
      )
        ? (rawPresetId as UserCard['presetId'])
        : rec.kind === 'debit'
          ? 'debit-coral'
          : 'credit-obsidian';
      const preset = getCardPreset(resolvedPresetId);
      if (!preset) return;

      const name =
        typeof rec.name === 'string' && rec.name.trim()
          ? rec.name.trim().slice(0, 100)
          : preset.name;
      const rawColor = typeof rec.variantColor === 'string' ? rec.variantColor.trim() : '';
      const variantColor = /^#[0-9a-fA-F]{6}$/.test(rawColor) ? rawColor : preset.variantColor;

      const clampDay = (val: unknown): number | undefined => {
        const n = Math.round(Number(val));
        return Number.isInteger(n) && n >= 1 && n <= 31 ? n : undefined;
      };

      const creditLimitNum = Number(rec.creditLimit);
      const creditLimit =
        preset.kind === 'credit' && Number.isFinite(creditLimitNum) && creditLimitNum >= 0
          ? creditLimitNum
          : undefined;
      const billingCycleStartDay =
        preset.kind === 'credit' ? clampDay(rec.billingCycleStartDay) : undefined;
      const billingCycleEndDay =
        preset.kind === 'credit' ? clampDay(rec.billingCycleEndDay) : undefined;
      const statementDay = preset.kind === 'credit' ? clampDay(rec.statementDay) : undefined;
      const dueDay = preset.kind === 'credit' ? clampDay(rec.dueDay) : undefined;
      const graceNum = Math.round(Number(rec.gracePeriodDays));
      const gracePeriodDays =
        preset.kind === 'credit' && Number.isInteger(graceNum) && graceNum >= 1 && graceNum <= 90
          ? graceNum
          : undefined;
      const defaultInterestNum = Number(rec.defaultMonthlyInterestPct);
      const defaultMonthlyInterestPct =
        preset.kind === 'credit' &&
        rec.defaultMonthlyInterestPct !== undefined &&
        Number.isFinite(defaultInterestNum) &&
        defaultInterestNum >= 0 &&
        defaultInterestNum <= 1000
          ? Math.round(defaultInterestNum * 10000) / 10000
          : undefined;
      const creditUsageMode =
        preset.kind === 'credit' &&
        (rec.creditUsageMode === 'credit' ||
          rec.creditUsageMode === 'cash_loan' ||
          rec.creditUsageMode === 'both')
          ? rec.creditUsageMode
          : undefined;
      const linkedAppId =
        preset.kind === 'debit' &&
        typeof rec.linkedAppId === 'string' &&
        VALID_ID_REGEX.test(rec.linkedAppId.trim())
          ? rec.linkedAppId.trim()
          : undefined;

      cards.push({
        id: ensureValidId(rec.id),
        presetId: preset.id,
        kind: preset.kind,
        name,
        variantColor,
        ...(creditLimit !== undefined ? { creditLimit } : {}),
        ...(billingCycleStartDay !== undefined ? { billingCycleStartDay } : {}),
        ...(billingCycleEndDay !== undefined ? { billingCycleEndDay } : {}),
        ...(statementDay !== undefined ? { statementDay } : {}),
        ...(dueDay !== undefined ? { dueDay } : {}),
        ...(gracePeriodDays !== undefined ? { gracePeriodDays } : {}),
        ...(defaultMonthlyInterestPct !== undefined ? { defaultMonthlyInterestPct } : {}),
        ...(creditUsageMode !== undefined ? { creditUsageMode } : {}),
        ...(linkedAppId ? { linkedAppId } : {}),
        ...(rec.cashflowSyncEnabled === false ? { cashflowSyncEnabled: false } : {}),
        createdAt:
          typeof rec.createdAt === 'number' && Number.isFinite(rec.createdAt) && rec.createdAt >= 0
            ? rec.createdAt
            : Date.now() + idx,
      });
    });
  }

  const automations: AutomationRule[] = [];
  if (Array.isArray(obj.automations)) {
    obj.automations.forEach((a, idx) => {
      if (!a || typeof a !== 'object') return;
      const rec = a as Record<string, unknown>;
      const tagName =
        typeof rec.tagName === 'string' && rec.tagName.trim()
          ? rec.tagName.trim().slice(0, 100)
          : `Automation ${idx + 1}`;
      const iconId =
        typeof rec.iconId === 'string' && /^[a-zA-Z0-9_\-]{1,64}$/.test(rec.iconId.trim())
          ? rec.iconId.trim()
          : 'bills';
      const categoryId =
        typeof rec.categoryId === 'string' && VALID_ID_REGEX.test(rec.categoryId.trim())
          ? rec.categoryId.trim()
          : undefined;
      const rawSourceKind = rec.sourceKind;
      const sourceKind: TransactionSourceKind | undefined =
        rawSourceKind === 'app' || rawSourceKind === 'category' || rawSourceKind === 'friend'
          ? rawSourceKind
          : undefined;
      const sourceId =
        sourceKind && typeof rec.sourceId === 'string' && VALID_ID_REGEX.test(rec.sourceId.trim())
          ? rec.sourceId.trim()
          : undefined;
      const amount = Math.max(0, Number(rec.amount) || 0);
      const dayOfMonth = Math.min(31, Math.max(1, Math.round(Number(rec.dayOfMonth) || 1)));
      const yearNum = Math.round(Number(rec.year));
      const year =
        Number.isInteger(yearNum) && yearNum >= 1970 && yearNum <= 2999
          ? yearNum
          : new Date().getFullYear();
      const rawMonths = Array.isArray(rec.months) ? rec.months : [];
      const months = Array.from(
        new Set(
          rawMonths
            .map((m) => Math.round(Number(m)))
            .filter((m) => Number.isInteger(m) && m >= 1 && m <= 12)
        )
      )
        .sort((x, y) => x - y)
        .slice(0, 12);
      if (months.length === 0) return;

      const isLoanAutomation = rec.isLoanAutomation === true ? true : undefined;
      const loanAutomationMode =
        isLoanAutomation && (rec.loanAutomationMode === 'cash' || rec.loanAutomationMode === 'credit')
          ? rec.loanAutomationMode
          : isLoanAutomation
            ? ('cash' as const)
            : undefined;
      const rawLoanInterest = Number(rec.loanInterestPct);
      const loanInterestPct =
        isLoanAutomation && Number.isFinite(rawLoanInterest) && rawLoanInterest >= 0
          ? Math.round(rawLoanInterest * 10000) / 10000
          : isLoanAutomation
            ? 0
            : undefined;
      const rawLoanTerms = Math.round(Number(rec.loanTerms));
      const loanTerms =
        isLoanAutomation && Number.isInteger(rawLoanTerms) && rawLoanTerms >= 1 && rawLoanTerms <= 60
          ? rawLoanTerms
          : isLoanAutomation
            ? 1
            : undefined;
      const loanCardId =
        isLoanAutomation && typeof rec.loanCardId === 'string' && VALID_ID_REGEX.test(rec.loanCardId.trim())
          ? rec.loanCardId.trim()
          : undefined;
      const loanDepositBankId =
        isLoanAutomation &&
        typeof rec.loanDepositBankId === 'string' &&
        VALID_ID_REGEX.test(rec.loanDepositBankId.trim())
          ? rec.loanDepositBankId.trim()
          : undefined;

      automations.push({
        id: ensureValidId(rec.id),
        type: normalizeType(rec.type),
        tagName,
        iconId,
        ...(categoryId ? { categoryId } : {}),
        ...(sourceKind && sourceId ? { sourceKind, sourceId } : {}),
        ...(isLoanAutomation ? { isLoanAutomation } : {}),
        ...(loanAutomationMode ? { loanAutomationMode } : {}),
        ...(loanInterestPct !== undefined ? { loanInterestPct } : {}),
        ...(loanTerms !== undefined ? { loanTerms } : {}),
        ...(loanCardId ? { loanCardId } : {}),
        ...(loanDepositBankId ? { loanDepositBankId } : {}),
        amount,
        dayOfMonth,
        year,
        months,
        enabled: rec.enabled !== false,
        createdAt:
          typeof rec.createdAt === 'number' && Number.isFinite(rec.createdAt) && rec.createdAt >= 0
            ? rec.createdAt
            : Date.now() + idx,
      });
    });
  }

  const suppressedAutomationSlots = Array.isArray(obj.suppressedAutomationSlots)
    ? obj.suppressedAutomationSlots
        .filter((x): x is string => typeof x === 'string' && x.length > 0 && x.length <= 160)
        .slice(0, 500)
    : [];

  const financeTransactions: FinanceBankTransaction[] = [];
  if (Array.isArray(obj.financeTransactions)) {
    obj.financeTransactions.forEach((ft, idx) => {
      if (!ft || typeof ft !== 'object') return;
      const rec = ft as Record<string, unknown>;
      const bankAppId =
        typeof rec.bankAppId === 'string' && VALID_ID_REGEX.test(rec.bankAppId.trim())
          ? rec.bankAppId.trim()
          : '';
      if (!bankAppId) return;
      const date = typeof rec.date === 'string' ? rec.date.trim() : '';
      if (!isValidDateKey(date)) return;

      const rawType = rec.type;
      const type: FinanceBankTransactionType =
        rawType === 'inflow' || rawType === 'outflow' || rawType === 'adjustment'
          ? rawType
          : 'inflow';
      const rawAmount = Number(rec.amount);
      const rawDelta = Number(rec.delta);
      const delta = Number.isFinite(rawDelta)
        ? Math.round(rawDelta * 100) / 100
        : Number.isFinite(rawAmount)
          ? Math.round((type === 'outflow' ? -Math.abs(rawAmount) : Math.abs(rawAmount)) * 100) /
            100
          : 0;
      const amount =
        Number.isFinite(rawAmount) && rawAmount >= 0
          ? Math.round(rawAmount * 100) / 100
          : Math.round(Math.abs(delta) * 100) / 100;
      const category =
        typeof rec.category === 'string' && rec.category.trim()
          ? rec.category.trim().slice(0, 60)
          : type === 'adjustment'
            ? 'Balance Adjustment'
            : type === 'inflow'
              ? 'Deposit'
              : 'Withdrawal';
      const note =
        typeof rec.note === 'string' && rec.note.trim()
          ? rec.note.trim().slice(0, 300)
          : undefined;
      const rawSourceKind = rec.sourceKind;
      const sourceKind: TransactionSourceKind | undefined =
        rawSourceKind === 'app' || rawSourceKind === 'category' || rawSourceKind === 'friend'
          ? rawSourceKind
          : undefined;
      const sourceId =
        sourceKind && typeof rec.sourceId === 'string' && VALID_ID_REGEX.test(rec.sourceId.trim())
          ? rec.sourceId.trim()
          : undefined;
      const paymentSourceAppId =
        typeof rec.paymentSourceAppId === 'string' &&
        VALID_ID_REGEX.test(rec.paymentSourceAppId.trim())
          ? rec.paymentSourceAppId.trim()
          : undefined;
      const pairedEntryId =
        typeof rec.pairedEntryId === 'string' && VALID_ID_REGEX.test(rec.pairedEntryId.trim())
          ? rec.pairedEntryId.trim()
          : undefined;
      const dueDate =
        typeof rec.dueDate === 'string' && isValidDateKey(rec.dueDate.trim())
          ? rec.dueDate.trim()
          : undefined;
      const linkedCashflowTxId =
        typeof rec.linkedCashflowTxId === 'string' &&
        VALID_ID_REGEX.test(rec.linkedCashflowTxId.trim())
          ? rec.linkedCashflowTxId.trim()
          : undefined;
      const installmentGroupId =
        typeof rec.installmentGroupId === 'string' &&
        VALID_ID_REGEX.test(rec.installmentGroupId.trim())
          ? rec.installmentGroupId.trim()
          : undefined;
      const rawInstIndex = Math.round(Number(rec.installmentIndex));
      const installmentIndex =
        rec.installmentIndex !== undefined &&
        Number.isInteger(rawInstIndex) &&
        rawInstIndex >= 1 &&
        rawInstIndex <= 120
          ? rawInstIndex
          : undefined;
      const rawInstTerms = Math.round(Number(rec.installmentTerms));
      const installmentTerms =
        rec.installmentTerms !== undefined &&
        Number.isInteger(rawInstTerms) &&
        rawInstTerms >= 1 &&
        rawInstTerms <= 120
          ? rawInstTerms
          : undefined;
      const rawInterestPct = Number(rec.interestPct);
      const interestPct =
        rec.interestPct !== undefined && Number.isFinite(rawInterestPct) && rawInterestPct >= 0
          ? rawInterestPct
          : undefined;
      const rawPrincipalAmt = Number(rec.principalAmount);
      const principalAmount =
        rec.principalAmount !== undefined && Number.isFinite(rawPrincipalAmt) && rawPrincipalAmt > 0
          ? Math.round(rawPrincipalAmt * 100) / 100
          : undefined;
      const businessLoanId =
        typeof rec.businessLoanId === 'string' && VALID_ID_REGEX.test(rec.businessLoanId.trim())
          ? rec.businessLoanId.trim()
          : undefined;
      const sellBusinessId =
        typeof rec.sellBusinessId === 'string' && VALID_ID_REGEX.test(rec.sellBusinessId.trim())
          ? rec.sellBusinessId.trim()
          : undefined;
      const sellBatchId =
        typeof rec.sellBatchId === 'string' && VALID_ID_REGEX.test(rec.sellBatchId.trim())
          ? rec.sellBatchId.trim()
          : undefined;
      const cashLoanDepositBankId =
        typeof rec.cashLoanDepositBankId === 'string' &&
        VALID_ID_REGEX.test(rec.cashLoanDepositBankId.trim())
          ? rec.cashLoanDepositBankId.trim()
          : undefined;
      const cashLoanInflowTxId =
        typeof rec.cashLoanInflowTxId === 'string' &&
        VALID_ID_REGEX.test(rec.cashLoanInflowTxId.trim())
          ? rec.cashLoanInflowTxId.trim()
          : undefined;

      financeTransactions.push({
        id: ensureValidId(rec.id),
        bankAppId,
        date,
        type,
        category,
        amount,
        delta,
        ...(note ? { note } : {}),
        ...(sourceKind && sourceId ? { sourceKind, sourceId } : {}),
        ...(paymentSourceAppId ? { paymentSourceAppId } : {}),
        ...(pairedEntryId ? { pairedEntryId } : {}),
        ...(dueDate ? { dueDate } : {}),
        ...(rec.hidden === true ? { hidden: true } : {}),
        ...(linkedCashflowTxId ? { linkedCashflowTxId } : {}),
        ...(installmentGroupId ? { installmentGroupId } : {}),
        ...(installmentIndex !== undefined ? { installmentIndex } : {}),
        ...(installmentTerms !== undefined ? { installmentTerms } : {}),
        ...(interestPct !== undefined ? { interestPct } : {}),
        ...(principalAmount !== undefined ? { principalAmount } : {}),
        ...(businessLoanId ? { businessLoanId } : {}),
        ...(sellBusinessId ? { sellBusinessId } : {}),
        ...(sellBatchId ? { sellBatchId } : {}),
        ...(rec.isCashLoan === true ? { isCashLoan: true } : {}),
        ...(cashLoanDepositBankId ? { cashLoanDepositBankId } : {}),
        ...(cashLoanInflowTxId ? { cashLoanInflowTxId } : {}),
        createdAt:
          typeof rec.createdAt === 'number' && Number.isFinite(rec.createdAt) && rec.createdAt >= 0
            ? rec.createdAt
            : Date.now() + idx,
      });
    });
  }

  const businessLoans: BusinessLoanRecord[] = [];
  if (Array.isArray(obj.businessLoans)) {
    obj.businessLoans.forEach((bl, idx) => {
      if (!bl || typeof bl !== 'object') return;
      const rec = bl as Record<string, unknown>;
      const borrowerFriendId =
        typeof rec.borrowerFriendId === 'string' &&
        VALID_ID_REGEX.test(rec.borrowerFriendId.trim())
          ? rec.borrowerFriendId.trim()
          : '';
      const fundingSourceId =
        typeof rec.fundingSourceId === 'string' && VALID_ID_REGEX.test(rec.fundingSourceId.trim())
          ? rec.fundingSourceId.trim()
          : '';
      const happeningDate =
        typeof rec.happeningDate === 'string' ? rec.happeningDate.trim() : '';
      const principalAmount = Number(rec.principalAmount);
      if (
        !borrowerFriendId ||
        !fundingSourceId ||
        !isValidDateKey(happeningDate) ||
        !Number.isFinite(principalAmount) ||
        principalAmount <= 0
      ) {
        return;
      }

      const fundingSourceKind: BusinessLoanFundingKind =
        rec.fundingSourceKind === 'app' ? 'app' : 'card';
      const name =
        typeof rec.name === 'string' && rec.name.trim()
          ? rec.name.trim().slice(0, 120)
          : `Loan ${idx + 1}`;
      const rawCardPct = Number(rec.cardInterestPct);
      const cardInterestPct =
        Number.isFinite(rawCardPct) && rawCardPct >= 0 ? Math.round(rawCardPct * 1000) / 1000 : 0;
      const rawProfitPct = Number(rec.profitInterestPct);
      const profitInterestPct =
        Number.isFinite(rawProfitPct) && rawProfitPct >= 0
          ? Math.round(rawProfitPct * 1000) / 1000
          : 0;
      const rawTerms = Math.round(Number(rec.terms));
      const terms = Number.isInteger(rawTerms) && rawTerms >= 1 && rawTerms <= 120 ? rawTerms : 1;

      businessLoans.push({
        id: ensureValidId(rec.id),
        borrowerFriendId,
        name,
        principalAmount: Math.round(principalAmount * 100) / 100,
        happeningDate,
        fundingSourceKind,
        fundingSourceId,
        cardInterestPct,
        profitInterestPct,
        terms,
        createdAt:
          typeof rec.createdAt === 'number' && Number.isFinite(rec.createdAt) && rec.createdAt >= 0
            ? rec.createdAt
            : Date.now() + idx,
        ...(typeof rec.updatedAt === 'number' &&
        Number.isFinite(rec.updatedAt) &&
        rec.updatedAt >= 0
          ? { updatedAt: rec.updatedAt }
          : {}),
      });
    });
  }

  const sellBusinesses: SellBusinessRecord[] = [];
  if (Array.isArray(obj.sellBusinesses)) {
    obj.sellBusinesses.forEach((sb, bizIdx) => {
      if (!sb || typeof sb !== 'object') return;
      const rec = sb as Record<string, unknown>;
      const name =
        typeof rec.name === 'string' && rec.name.trim()
          ? rec.name.trim().slice(0, 120)
          : `Sell Business ${bizIdx + 1}`;
      const batches: SellBusinessBatch[] = [];
      if (Array.isArray(rec.batches)) {
        rec.batches.forEach((b, bIdx) => {
          if (!b || typeof b !== 'object') return;
          const bRec = b as Record<string, unknown>;
          const purchaseDate =
            typeof bRec.purchaseDate === 'string' ? bRec.purchaseDate.trim() : '';
          const cardId =
            typeof bRec.cardId === 'string' && VALID_ID_REGEX.test(bRec.cardId.trim())
              ? bRec.cardId.trim()
              : '';
          if (!isValidDateKey(purchaseDate) || !cardId) return;

          const items: SellBusinessItem[] = [];
          if (Array.isArray(bRec.items)) {
            bRec.items.forEach((it, iIdx) => {
              if (!it || typeof it !== 'object') return;
              const iRec = it as Record<string, unknown>;
              const itemName =
                typeof iRec.name === 'string' && iRec.name.trim()
                  ? iRec.name.trim().slice(0, 120)
                  : `Item ${iIdx + 1}`;
              const brand =
                typeof iRec.brand === 'string' && iRec.brand.trim()
                  ? iRec.brand.trim().slice(0, 80)
                  : undefined;
              const volumeMl = sanitizeVolumeMl(iRec.volumeMl);
              const rawLogo = typeof iRec.logoId === 'string' ? iRec.logoId.trim() : '';
              const logoId: SellItemLogoId = VALID_SELL_ITEM_LOGO_IDS.has(rawLogo as SellItemLogoId)
                ? (rawLogo as SellItemLogoId)
                : 'box';
              const rawQty = Math.round(Number(iRec.quantity));
              const quantity = Number.isInteger(rawQty) && rawQty >= 1 ? Math.min(100000, rawQty) : 1;
              const rawRetail = Number(iRec.retailPrice);
              const retailPrice =
                Number.isFinite(rawRetail) && rawRetail >= 0
                  ? Math.round(rawRetail * 100) / 100
                  : 0;
              const rawSelling = Number(iRec.sellingPrice);
              const sellingPrice =
                Number.isFinite(rawSelling) && rawSelling >= 0
                  ? Math.round(rawSelling * 100) / 100
                  : 0;

              items.push({
                id: ensureValidId(iRec.id),
                name: itemName,
                ...(brand ? { brand } : {}),
                ...(volumeMl !== undefined ? { volumeMl } : {}),
                logoId,
                quantity,
                retailPrice,
                sellingPrice,
              });
            });
          }
          if (items.length === 0) return;

          const rawShipping = Number(bRec.shippingFee);
          const shippingFee =
            Number.isFinite(rawShipping) && rawShipping >= 0
              ? Math.round(rawShipping * 100) / 100
              : 0;
          const rawBatchNum = Math.round(Number(bRec.batchNumber));
          const batchNumber =
            Number.isInteger(rawBatchNum) && rawBatchNum >= 1 ? rawBatchNum : bIdx + 1;

          batches.push({
            id: ensureValidId(bRec.id),
            batchNumber,
            purchaseDate,
            cardId,
            shippingFee,
            items,
            createdAt:
              typeof bRec.createdAt === 'number' &&
              Number.isFinite(bRec.createdAt) &&
              bRec.createdAt >= 0
                ? bRec.createdAt
                : Date.now() + bIdx,
            ...(typeof bRec.updatedAt === 'number' &&
            Number.isFinite(bRec.updatedAt) &&
            bRec.updatedAt >= 0
              ? { updatedAt: bRec.updatedAt }
              : {}),
          });
        });
      }

      const sales: SellBusinessSale[] = [];
      if (Array.isArray(rec.sales)) {
        rec.sales.forEach((s, sIdx) => {
          if (!s || typeof s !== 'object') return;
          const sRec = s as Record<string, unknown>;
          const date = typeof sRec.date === 'string' ? sRec.date.trim() : '';
          const buyerFriendId =
            typeof sRec.buyerFriendId === 'string' && VALID_ID_REGEX.test(sRec.buyerFriendId.trim())
              ? sRec.buyerFriendId.trim()
              : '';
          const batchId =
            typeof sRec.batchId === 'string' && VALID_ID_REGEX.test(sRec.batchId.trim())
              ? sRec.batchId.trim()
              : '';
          const itemId =
            typeof sRec.itemId === 'string' && VALID_ID_REGEX.test(sRec.itemId.trim())
              ? sRec.itemId.trim()
              : '';
          const rawAmt = Number(sRec.amount);
          if (!isValidDateKey(date) || !batchId || !itemId || !Number.isFinite(rawAmt) || rawAmt < 0) {
            return;
          }
          const rawQty = Math.round(Number(sRec.quantity));
          const quantity = Number.isInteger(rawQty) && rawQty >= 1 ? Math.min(100000, rawQty) : 1;
          const rawUnitRetail = Number(sRec.unitRetailPrice);
          const unitRetailPrice =
            Number.isFinite(rawUnitRetail) && rawUnitRetail >= 0
              ? Math.round(rawUnitRetail * 100) / 100
              : 0;
          const rawLogo = typeof sRec.itemLogoId === 'string' ? sRec.itemLogoId.trim() : '';
          const itemLogoId: SellItemLogoId = VALID_SELL_ITEM_LOGO_IDS.has(rawLogo as SellItemLogoId)
            ? (rawLogo as SellItemLogoId)
            : 'box';
          const itemBrand =
            typeof sRec.itemBrand === 'string' && sRec.itemBrand.trim()
              ? sRec.itemBrand.trim().slice(0, 80)
              : undefined;
          const itemVolumeMl = sanitizeVolumeMl(sRec.itemVolumeMl);

          sales.push({
            id: ensureValidId(sRec.id),
            buyerFriendId,
            buyerName:
              typeof sRec.buyerName === 'string' && sRec.buyerName.trim()
                ? sRec.buyerName.trim().slice(0, 120)
                : 'Buyer',
            batchId,
            itemId,
            itemName:
              typeof sRec.itemName === 'string' && sRec.itemName.trim()
                ? sRec.itemName.trim().slice(0, 120)
                : 'Item',
            ...(itemBrand ? { itemBrand } : {}),
            ...(itemVolumeMl !== undefined ? { itemVolumeMl } : {}),
            itemLogoId,
            quantity,
            unitRetailPrice,
            amount: Math.round(rawAmt * 100) / 100,
            date,
            createdAt:
              typeof sRec.createdAt === 'number' &&
              Number.isFinite(sRec.createdAt) &&
              sRec.createdAt >= 0
                ? sRec.createdAt
                : Date.now() + sIdx,
          });
        });
      }

      const catalog: SellBusinessCatalogItem[] = [];
      if (Array.isArray(rec.catalog)) {
        rec.catalog.slice(0, MAX_SELL_CATALOG_ITEMS).forEach((c, cIdx) => {
          if (!c || typeof c !== 'object') return;
          const cRec = c as Record<string, unknown>;
          const catName = typeof cRec.name === 'string' ? cRec.name.trim().slice(0, 120) : '';
          if (!catName) return;
          const catBrand =
            typeof cRec.brand === 'string' && cRec.brand.trim()
              ? cRec.brand.trim().slice(0, 80)
              : undefined;
          const catVolumeMl = sanitizeVolumeMl(cRec.volumeMl);
          const rawLogo = typeof cRec.logoId === 'string' ? cRec.logoId.trim() : '';
          const logoId: SellItemLogoId = VALID_SELL_ITEM_LOGO_IDS.has(rawLogo as SellItemLogoId)
            ? (rawLogo as SellItemLogoId)
            : 'box';
          const rawRetail = Number(cRec.retailPrice);
          const retailPrice =
            Number.isFinite(rawRetail) && rawRetail >= 0 ? Math.round(rawRetail * 100) / 100 : 0;
          const rawSelling = Number(cRec.sellingPrice);
          const sellingPrice =
            Number.isFinite(rawSelling) && rawSelling >= 0 ? Math.round(rawSelling * 100) / 100 : 0;
          const updatedAt =
            typeof cRec.updatedAt === 'number' &&
            Number.isFinite(cRec.updatedAt) &&
            cRec.updatedAt >= 0
              ? cRec.updatedAt
              : Date.now() + cIdx;

          catalog.push({
            id: ensureValidId(cRec.id),
            name: catName,
            ...(catBrand ? { brand: catBrand } : {}),
            ...(catVolumeMl !== undefined ? { volumeMl: catVolumeMl } : {}),
            logoId,
            retailPrice,
            sellingPrice,
            updatedAt,
          });
        });
      }

      sellBusinesses.push({
        id: ensureValidId(rec.id),
        name,
        batches,
        ...(sales.length > 0 ? { sales } : {}),
        ...(catalog.length > 0 ? { catalog } : {}),
        createdAt:
          typeof rec.createdAt === 'number' && Number.isFinite(rec.createdAt) && rec.createdAt >= 0
            ? rec.createdAt
            : Date.now() + bizIdx,
        ...(typeof rec.updatedAt === 'number' &&
        Number.isFinite(rec.updatedAt) &&
        rec.updatedAt >= 0
          ? { updatedAt: rec.updatedAt }
          : {}),
      });
    });
  }

  const calendarEvents: CalendarEvent[] = [];
  if (Array.isArray(obj.calendarEvents)) {
    obj.calendarEvents.forEach((ev, idx) => {
      if (!ev || typeof ev !== 'object') return;
      const rec = ev as Record<string, unknown>;
      const date = typeof rec.date === 'string' ? rec.date.trim() : '';
      if (!isValidDateKey(date)) return;
      const title =
        typeof rec.title === 'string' && rec.title.trim()
          ? rec.title.trim().slice(0, 140)
          : '';
      if (!title) return;

      const rawTime = typeof rec.time === 'string' ? rec.time.trim() : '';
      const time = /^([01]\d|2[0-3]):[0-5]\d$/.test(rawTime) ? rawTime : undefined;
      const notes =
        typeof rec.notes === 'string' && rec.notes.trim()
          ? rec.notes.trim().slice(0, 400)
          : undefined;
      const reflectInCashflow = rec.reflectInCashflow === true;
      const rawAmount = Number(rec.amount);
      const amount =
        rec.amount !== undefined &&
        rec.amount !== null &&
        Number.isFinite(rawAmount) &&
        rawAmount > 0
          ? Math.round(rawAmount * 100) / 100
          : undefined;
      const rawSavedAmount = Number(rec.savedAmount);
      const savedAmount =
        rec.savedAmount !== undefined &&
        rec.savedAmount !== null &&
        Number.isFinite(rawSavedAmount) &&
        rawSavedAmount > 0
          ? Math.round(rawSavedAmount * 100) / 100
          : undefined;
      const txType: TransactionType | undefined =
        rec.txType === 'inflow' || rec.txType === 'outflow'
          ? rec.txType
          : amount !== undefined
            ? 'outflow'
            : undefined;
      const rawSourceKind = rec.sourceKind;
      const sourceKind: TransactionSourceKind | undefined =
        rawSourceKind === 'app' || rawSourceKind === 'category' || rawSourceKind === 'friend'
          ? rawSourceKind
          : undefined;
      const sourceId =
        sourceKind && typeof rec.sourceId === 'string' && VALID_ID_REGEX.test(rec.sourceId.trim())
          ? rec.sourceId.trim()
          : undefined;

      calendarEvents.push({
        id: ensureValidId(rec.id),
        date,
        title,
        ...(time ? { time } : {}),
        ...(notes ? { notes } : {}),
        ...(reflectInCashflow && amount !== undefined
          ? { reflectInCashflow: true }
          : rec.reflectInCashflow === false
            ? { reflectInCashflow: false }
            : {}),
        ...(txType ? { txType } : {}),
        ...(amount !== undefined ? { amount } : {}),
        ...(savedAmount !== undefined ? { savedAmount } : {}),
        ...(sourceKind && sourceId ? { sourceKind, sourceId } : {}),
        createdAt:
          typeof rec.createdAt === 'number' && Number.isFinite(rec.createdAt) && rec.createdAt >= 0
            ? rec.createdAt
            : Date.now() + idx,
        ...(typeof rec.updatedAt === 'number' &&
        Number.isFinite(rec.updatedAt) &&
        rec.updatedAt >= 0
          ? { updatedAt: rec.updatedAt }
          : {}),
      });
    });
  }

  const deficitBankTransactions: DeficitBankTransaction[] = [];
  if (Array.isArray(obj.deficitBankTransactions)) {
    obj.deficitBankTransactions.forEach((item, idx) => {
      if (!item || typeof item !== 'object') return;
      const rec = item as Record<string, unknown>;
      const date = typeof rec.date === 'string' ? rec.date.trim() : '';
      if (!isValidDateKey(date)) return;
      const rawAmount = Number(rec.amount);
      if (!Number.isFinite(rawAmount) || rawAmount <= 0) return;
      const amount = Math.round(rawAmount * 100) / 100;
      const type = normalizeType(rec.type);
      const description =
        typeof rec.description === 'string' && rec.description.trim()
          ? rec.description.trim().slice(0, 200)
          : type === 'inflow'
            ? 'Saved to Deficit Bank'
            : 'Withdrawn from Deficit Bank';
      deficitBankTransactions.push({
        id: ensureValidId(rec.id),
        date,
        type,
        amount,
        description,
        createdAt:
          typeof rec.createdAt === 'number' && Number.isFinite(rec.createdAt) && rec.createdAt >= 0
            ? rec.createdAt
            : Date.now() + idx,
      });
    });
  }

  const VALID_PLAN_ACTION_TYPES = new Set<TimeMachinePlanActionType>([
    'add_tx',
    'edit_tx',
    'delete_tx',
    'add_loan',
    'card_charge',
    'card_payment',
    'deficit_bank',
    'calendar_event',
    'business_loan',
    'sell_business',
    'update_balance',
    'other',
  ]);
  const timeMachinePlans: TimeMachinePlan[] = [];
  if (Array.isArray(obj.timeMachinePlans)) {
    obj.timeMachinePlans.forEach((item, idx) => {
      if (!item || typeof item !== 'object') return;
      const rec = item as Record<string, unknown>;
      const date = typeof rec.date === 'string' ? rec.date.trim() : '';
      const timeMachineDate =
        typeof rec.timeMachineDate === 'string' ? rec.timeMachineDate.trim() : date;
      if (!isValidDateKey(date) || !isValidDateKey(timeMachineDate)) return;
      const rawType = typeof rec.actionType === 'string' ? rec.actionType.trim() : 'other';
      const actionType: TimeMachinePlanActionType = VALID_PLAN_ACTION_TYPES.has(
        rawType as TimeMachinePlanActionType
      )
        ? (rawType as TimeMachinePlanActionType)
        : 'other';
      const actionLabel =
        typeof rec.actionLabel === 'string' && rec.actionLabel.trim()
          ? rec.actionLabel.trim().slice(0, 120)
          : 'Planned Change';
      const title =
        typeof rec.title === 'string' && rec.title.trim()
          ? rec.title.trim().slice(0, 200)
          : actionLabel;
      const description =
        typeof rec.description === 'string' ? rec.description.trim().slice(0, 2000) : '';
      const rawAmount = Number(rec.amount);
      const amount =
        Number.isFinite(rawAmount) && rawAmount >= 0 ? Math.round(rawAmount * 100) / 100 : 0;
      const txType =
        rec.txType === 'inflow' || rec.txType === 'outflow' ? rec.txType : undefined;
      const patchJson =
        typeof rec.patchJson === 'string' ? rec.patchJson.slice(0, 100000) : '';
      const activated = rec.activated === true;
      const activatedAt =
        activated &&
        typeof rec.activatedAt === 'number' &&
        Number.isFinite(rec.activatedAt) &&
        rec.activatedAt >= 0
          ? rec.activatedAt
          : undefined;
      timeMachinePlans.push({
        id: ensureValidId(rec.id),
        actionType,
        actionLabel,
        title,
        description,
        date,
        timeMachineDate,
        amount,
        ...(txType ? { txType } : {}),
        activated,
        ...(activatedAt !== undefined ? { activatedAt } : {}),
        patchJson,
        createdAt:
          typeof rec.createdAt === 'number' && Number.isFinite(rec.createdAt) && rec.createdAt >= 0
            ? rec.createdAt
            : Date.now() + idx,
      });
    });
  }

  const automationsEnabled = obj.automationsEnabled !== false;
  const cardsCashflowSyncEnabled = obj.cardsCashflowSyncEnabled !== false;
  const businessLoanEnabled = obj.businessLoanEnabled !== false;
  const calendarEnabled = obj.calendarEnabled !== false;

  const defaultSavingsAppId =
    typeof obj.defaultSavingsAppId === 'string' &&
    VALID_ID_REGEX.test(obj.defaultSavingsAppId.trim())
      ? obj.defaultSavingsAppId.trim()
      : undefined;

  return {
    rootMonth,
    ...(rootDate ? { rootDate } : {}),
    rootBalance,
    manualOverrides,
    startingDates,
    transactions,
    profile: {
      name: profileName,
      ...(profileUsername ? { username: profileUsername } : {}),
      ...(profileLogoId ? { logoId: profileLogoId } : {}),
      ...(profileLogoColor ? { logoColor: profileLogoColor } : {}),
    },
    salaries,
    suppressedSalaryMonths,
    apps,
    categories,
    friends,
    cards,
    automationsEnabled,
    automations,
    suppressedAutomationSlots,
    financeTransactions,
    ...(defaultSavingsAppId ? { defaultSavingsAppId } : {}),
    cardsCashflowSyncEnabled,
    businessLoanEnabled,
    businessLoans,
    sellBusinesses,
    calendarEnabled,
    calendarEvents,
    deficitBankTransactions,
    timeMachinePlans,
  };
}

const UI_PREF_STORAGE_KEYS = {
  meTagsMinimized: 'pesoledger_me_tags_minimized_v1',
  meEventsMinimized: 'pesoledger_me_events_minimized_v1',
  businessMinimized: 'pesoledger_business_minimized_v1',
} as const;

function readUiPreferencesSnapshot(): Record<string, unknown> {
  if (typeof window === 'undefined') return {};
  const snapshot: Record<string, unknown> = {};
  for (const [prefKey, storageKey] of Object.entries(UI_PREF_STORAGE_KEYS)) {
    try {
      const raw = window.localStorage.getItem(storageKey);
      if (raw !== null) {
        try {
          snapshot[prefKey] = JSON.parse(raw);
        } catch {
          snapshot[prefKey] = raw;
        }
      }
    } catch {
      // Ignore storage access errors
    }
  }
  return snapshot;
}

function restoreUiPreferencesSnapshot(rawPrefs: unknown): void {
  if (typeof window === 'undefined' || !rawPrefs || typeof rawPrefs !== 'object') return;
  const prefs = rawPrefs as Record<string, unknown>;
  for (const [prefKey, storageKey] of Object.entries(UI_PREF_STORAGE_KEYS)) {
    if (!(prefKey in prefs)) continue;
    const val = prefs[prefKey];
    try {
      if (typeof val === 'string') {
        window.localStorage.setItem(storageKey, val);
      } else if (typeof val === 'boolean') {
        window.localStorage.setItem(storageKey, String(val));
      } else if (val && typeof val === 'object') {
        window.localStorage.setItem(storageKey, JSON.stringify(val));
      }
    } catch {
      // Ignore storage quota errors
    }
  }
}

export function exportLedgerJson(state: LedgerState): string {
  const transactions = state.transactions ?? [];
  const salaries = state.salaries ?? [];
  const suppressedSalaryMonths = state.suppressedSalaryMonths ?? [];
  const apps = state.apps ?? [];
  const categories = state.categories ?? [];
  const friends = state.friends ?? [];
  const cards = state.cards ?? [];
  const automations = state.automations ?? [];
  const suppressedAutomationSlots = state.suppressedAutomationSlots ?? [];
  const financeTransactions = state.financeTransactions ?? [];
  const businessLoans = state.businessLoans ?? [];
  const sellBusinesses = state.sellBusinesses ?? [];
  const calendarEvents = state.calendarEvents ?? [];
  const deficitBankTransactions = state.deficitBankTransactions ?? [];
  const timeMachinePlans = state.timeMachinePlans ?? [];

  const cashflowLoanEntries = transactions.filter(
    (t) => Boolean(t.isLoan || t.loanGroupId || t.businessLoanId)
  );
  const creditCardCashLoans = financeTransactions.filter((ft) => ft.isCashLoan === true);
  const loanApps = apps.filter((a) => a.kind === 'debt');
  const loanAutomations = automations.filter((a) => a.isLoanAutomation === true);

  const totalSellBatches = sellBusinesses.reduce((sum, b) => sum + (b.batches?.length ?? 0), 0);
  const totalSellSales = sellBusinesses.reduce((sum, b) => sum + (b.sales?.length ?? 0), 0);

  const derivedRecent = buildRecentUsageFromLedgerState(state);
  const storedRecent = getRecentUsageMap();
  const recentUsage: Record<string, number> = { ...derivedRecent };
  for (const [k, v] of Object.entries(storedRecent)) {
    if (typeof v === 'number' && Number.isFinite(v) && v > (recentUsage[k] ?? 0)) {
      recentUsage[k] = v;
    }
  }
  const uiPreferences = readUiPreferencesSnapshot();

  const payload = {
    app: 'lipe',
    schemaVersion: 3,
    exportedAt: new Date().toISOString(),
    summary: {
      transactions: transactions.length,
      savedLoans: {
        cashflowLoanEntries: cashflowLoanEntries.length,
        creditCardCashLoans: creditCardCashLoans.length,
        businessLoans: businessLoans.length,
        loanApps: loanApps.length,
        loanAutomations: loanAutomations.length,
      },
      cards: cards.length,
      events: calendarEvents.length,
      business: {
        businessLoans: businessLoans.length,
        sellBusinesses: sellBusinesses.length,
        sellBatches: totalSellBatches,
        sellSales: totalSellSales,
      },
      financeTransactions: financeTransactions.length,
      deficitBankTransactions: deficitBankTransactions.length,
      timeMachinePlans: timeMachinePlans.length,
      salaries: salaries.length,
      automations: automations.length,
      apps: apps.length,
      categories: categories.length,
      friends: friends.length,
    },
    rootMonth: state.rootMonth,
    ...(state.rootDate ? { rootDate: state.rootDate } : {}),
    rootBalance: state.rootBalance,
    manualOverrides: state.manualOverrides ?? {},
    startingDates: state.startingDates ?? {},
    profile: state.profile ?? { name: '' },
    salaries,
    suppressedSalaryMonths,
    apps,
    categories,
    friends,
    cards,
    automationsEnabled: state.automationsEnabled !== false,
    automations,
    suppressedAutomationSlots,
    financeTransactions,
    ...(state.defaultSavingsAppId ? { defaultSavingsAppId: state.defaultSavingsAppId } : {}),
    cardsCashflowSyncEnabled: state.cardsCashflowSyncEnabled !== false,
    businessLoanEnabled: state.businessLoanEnabled !== false,
    businessLoans,
    sellBusinesses,
    calendarEnabled: state.calendarEnabled !== false,
    calendarEvents,
    deficitBankTransactions,
    timeMachinePlans,
    transactions,
    savedLoans: {
      cashflowLoanEntries,
      creditCardCashLoans,
      businessLoans,
      loanApps,
      loanAutomations,
    },
    recentUsage,
    ...(Object.keys(uiPreferences).length > 0 ? { uiPreferences } : {}),
  };
  return JSON.stringify(payload, null, 2);
}

export function importLedgerJson(jsonText: string): {
  ok: true;
  state: LedgerState;
} | {
  ok: false;
  error: string;
} {
  try {
    const parsed = JSON.parse(jsonText);
    if (!parsed || typeof parsed !== 'object') {
      return { ok: false, error: 'JSON root must be an object or array.' };
    }

    const normalizedInput = Array.isArray(parsed) ? { transactions: parsed } : parsed;
    const state = sanitizeLedgerState(normalizedInput);

    const hasAnyData =
      Boolean(state.rootMonth) ||
      state.transactions.length > 0 ||
      (state.cards?.length ?? 0) > 0 ||
      (state.calendarEvents?.length ?? 0) > 0 ||
      (state.businessLoans?.length ?? 0) > 0 ||
      (state.sellBusinesses?.length ?? 0) > 0 ||
      (state.financeTransactions?.length ?? 0) > 0 ||
      (state.deficitBankTransactions?.length ?? 0) > 0 ||
      (state.timeMachinePlans?.length ?? 0) > 0 ||
      (state.apps?.length ?? 0) > 0 ||
      (state.categories?.length ?? 0) > 0 ||
      (state.friends?.length ?? 0) > 0 ||
      (state.salaries?.length ?? 0) > 0 ||
      (state.automations?.length ?? 0) > 0;

    if (!hasAnyData) {
      return {
        ok: false,
        error: 'No valid ledger data found in JSON.',
      };
    }

    if (!Array.isArray(parsed)) {
      const obj = parsed as Record<string, unknown>;
      if (obj.recentUsage && typeof obj.recentUsage === 'object') {
        restoreRecentUsageMap(obj.recentUsage as Record<string, number>);
      }
      if (obj.uiPreferences && typeof obj.uiPreferences === 'object') {
        restoreUiPreferencesSnapshot(obj.uiPreferences);
      }
    }

    return { ok: true, state };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Invalid JSON syntax.',
    };
  }
}
