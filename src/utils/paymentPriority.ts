import {
  ComputedTransactionRow,
  Transaction,
  UserApp,
  UserCard,
  UserCategory,
  UserFriend,
} from '../types/ledger';
import { computeCreditCardMetrics } from './cardManagement';
import { getMonthName, isValidDateKey } from './date';

export const UPCOMING_ALERT_WINDOW_DAYS = 7;

export type PaymentCostTier =
  | 'bnpl_high_penalty'
  | 'credit_loan'
  | 'essential_bill'
  | 'general';

export interface RankedPaymentPriority {
  row: ComputedTransactionRow;
  rank: number;
  payeeName: string;
  subtitle: string | null;
  sourceKind?: 'app' | 'category' | 'friend';
  app?: UserApp;
  category?: UserCategory;
  friend?: UserFriend;
  card?: UserCard;
  isCardStatement?: boolean;
  dayDiff: number;
  isOverdue: boolean;
  countdownLabel: string;
  formattedDate: string;
  costTier: PaymentCostTier;
  costBonus: number;
  reason: string;
  statusMeta: {
    emoji: string;
    label: string;
    toneClass: string;
  };
  priorityScore: number;
}

export function isTransactionSettled(
  tx: Pick<Transaction, 'date' | 'status'>,
  todayKey: string
): boolean {
  if (tx.status === 'confirmed') return true;
  if (!isValidDateKey(tx.date) || !isValidDateKey(todayKey)) return true;
  return tx.date < todayKey;
}

export function isActiveUpcomingPayable(
  row: Pick<
    Transaction,
    | 'type'
    | 'date'
    | 'status'
    | 'amount'
    | 'description'
    | 'sourceId'
    | 'isCardCreditCharge'
    | 'isCreditDisplayOnly'
  > & {
    isHidden?: boolean;
  },
  todayKey: string
): boolean {
  if (row.isHidden) return false;
  if (row.isCardCreditCharge || row.isCreditDisplayOnly) return false;
  if (row.type !== 'outflow') return false;
  if (isTransactionSettled(row, todayKey)) return false;
  if (typeof row.amount !== 'number' || !Number.isFinite(row.amount) || row.amount <= 0) {
    return false;
  }
  if (!row.description?.trim() && !row.sourceId) {
    return false;
  }
  return true;
}

export function isStrictFuturePayable(
  row: Pick<
    Transaction,
    | 'type'
    | 'date'
    | 'status'
    | 'amount'
    | 'description'
    | 'sourceId'
    | 'isCardCreditCharge'
    | 'isCreditDisplayOnly'
  > & {
    isHidden?: boolean;
  },
  todayKey: string
): boolean {
  if (!isActiveUpcomingPayable(row, todayKey)) return false;
  if (!isValidDateKey(row.date) || !isValidDateKey(todayKey)) return false;
  return row.date > todayKey;
}

function parseUtcDay(ymd: string): number | null {
  if (!isValidDateKey(ymd)) return null;
  const [y, m, d] = ymd.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
}

export function diffDaysBetween(targetYmd: string, todayYmd: string): number {
  const targetMs = parseUtcDay(targetYmd);
  const todayMs = parseUtcDay(todayYmd);
  if (targetMs === null || todayMs === null) return Number.NaN;
  const msPerDay = 86_400_000;
  return Math.round((targetMs - todayMs) / msPerDay);
}

export function formatShortDueDate(ymd: string, includeYear = false): string {
  if (!isValidDateKey(ymd)) return '';
  const [yStr, mStr, dStr] = ymd.split('-');
  const year = Number(yStr);
  const month = Number(mStr);
  const day = Number(dStr);
  const monthShort = getMonthName(month, true);
  return includeYear ? `${monthShort} ${day}, ${year}` : `${monthShort} ${day}`;
}

export function formatCountdownLabel(dayDiff: number): string {
  if (!Number.isFinite(dayDiff) || dayDiff <= 0) {
    return 'Due Today';
  }
  if (dayDiff === 1) return 'Due Tomorrow';
  return `Due in ${dayDiff} days`;
}

interface CostClassification {
  tier: PaymentCostTier;
  bonus: number;
  penaltyHint: string;
}

function classifyPaymentCost(
  row: ComputedTransactionRow,
  app?: UserApp,
  category?: UserCategory
): CostClassification {
  const presetId = (app?.presetId ?? '').toLowerCase();
  const hay = [
    app?.name ?? '',
    presetId,
    category?.name ?? '',
    category?.iconId ?? '',
    row.description ?? '',
  ]
    .join(' ')
    .toLowerCase();

  // 1. Generic BNPL / PayLater schedules
  if (/\b(bnpl|paylater|pay later|buy now pay later)\b/.test(hay)) {
    return {
      tier: 'bnpl_high_penalty',
      bonus: 5.8,
      penaltyHint: 'avoid BNPL late fees and account freeze',
    };
  }

  // 2. Credit lines, debt apps, and credit card bills
  if (app?.kind === 'debt' || /\b(credit card|credit line|revolving credit|cash loan)\b/.test(hay)) {
    const pctNote =
      typeof row.loanInterestPct === 'number' && row.loanInterestPct > 0
        ? `avoid ${row.loanInterestPct}% interest & penalty charges`
        : 'avoid penalty charges and daily interest';
    return {
      tier: 'credit_loan',
      bonus: 4.8,
      penaltyHint: pctNote,
    };
  }

  if (row.isLoan) {
    const pctNote =
      typeof row.loanInterestPct === 'number' && row.loanInterestPct > 0
        ? `avoid ${row.loanInterestPct}% loan interest & late fees`
        : 'keep your loan installment schedule on track';
    return {
      tier: 'credit_loan',
      bonus: 4.0,
      penaltyHint: pctNote,
    };
  }

  // 5. Essential Fixed Living Expenses (Rent, Electricity, Water, Internet, Utilities)
  if (
    category?.iconId === 'rent' ||
    /\b(rent|apartment|condo|housing|mortgage|boarding)\b/.test(hay)
  ) {
    return {
      tier: 'essential_bill',
      bonus: 2.8,
      penaltyHint: 'cover essential housing rent on time',
    };
  }

  if (
    category?.iconId === 'electricity' ||
    category?.iconId === 'water' ||
    /\b(electric|meralco|kuryente|water|maynilad|manila water|tubig)\b/.test(hay)
  ) {
    return {
      tier: 'essential_bill',
      bonus: 2.5,
      penaltyHint: 'avoid utility disconnection or reconnection fees',
    };
  }

  if (
    category?.iconId === 'internet' ||
    category?.iconId === 'mobile' ||
    category?.iconId === 'bills' ||
    /\b(internet|wifi|fiber|pldt|converge|globe|smart|bill|utility|utilities)\b/.test(hay)
  ) {
    return {
      tier: 'essential_bill',
      bonus: 2.0,
      penaltyHint: 'keep essential recurring bills current',
    };
  }

  return {
    tier: 'general',
    bonus: 0,
    penaltyHint: 'avoid late payment charges',
  };
}

function buildPriorityReason(
  isTop: boolean,
  dayDiff: number,
  formattedShortDate: string,
  cost: CostClassification
): string {
  const prefix = isTop ? 'Highest priority' : 'Upcoming priority';

  if (dayDiff === 0) {
    return `${prefix}: Due today (${formattedShortDate}) — pay today to ${cost.penaltyHint}`;
  }

  if (dayDiff === 1) {
    return `${prefix}: Due soonest (${formattedShortDate}) — pay on time to ${cost.penaltyHint}`;
  }

  if (dayDiff <= 4) {
    return `${prefix}: Due in ${dayDiff} days (${formattedShortDate}) — pay on time to ${cost.penaltyHint}`;
  }

  return `${prefix}: Scheduled for ${formattedShortDate} — plan funds to ${cost.penaltyHint}`;
}

export function rankPaymentPriorities(params: {
  rows: ComputedTransactionRow[];
  todayKey: string;
  apps?: UserApp[];
  categories?: UserCategory[];
  friends?: UserFriend[];
  cards?: UserCard[];
}): RankedPaymentPriority[] {
  const { rows, todayKey, apps = [], categories = [], friends = [], cards = [] } = params;
  if (!isValidDateKey(todayKey)) return [];

  const appMap = new Map(apps.map((a) => [a.id, a]));
  const categoryMap = new Map(categories.map((c) => [c.id, c]));
  const friendMap = new Map(friends.map((f) => [f.id, f]));

  const upcomingUnpaidOutflows = rows.filter((r) => isActiveUpcomingPayable(r, todayKey));

  const txItems = upcomingUnpaidOutflows
    .map((row) => {
      const dayDiff = diffDaysBetween(row.date, todayKey);
      if (!Number.isFinite(dayDiff) || dayDiff < 0) return null;

      const app = row.sourceKind === 'app' && row.sourceId ? appMap.get(row.sourceId) : undefined;
      const category =
        row.sourceKind === 'category' && row.sourceId
          ? categoryMap.get(row.sourceId)
          : undefined;
      const friend =
        row.sourceKind === 'friend' && row.sourceId ? friendMap.get(row.sourceId) : undefined;

      const cleanDesc = (row.description ?? '')
        .replace(/\[loan\]/gi, '')
        .replace(/loan/gi, '')
        .trim();

      const taggedName = app?.name || category?.name || friend?.name || '';
      const payeeName =
        taggedName || row.description?.trim() || (row.isLoan ? 'Loan Installment' : 'Scheduled Payment');

      const subtitle =
        taggedName && cleanDesc && cleanDesc.toLowerCase() !== taggedName.toLowerCase()
          ? row.description.trim()
          : null;

      const cost = classifyPaymentCost(row, app, category);

      // Lower score = higher priority; weigh upcoming urgency (dayDiff * 2.5) vs penalty avoidance (-cost.bonus).
      const priorityScore = dayDiff * 2.5 - cost.bonus;

      const statusMeta = {
        emoji: '❓',
        label: 'Pending',
        toneClass: 'bg-amber-50 text-amber-700 border-amber-200',
      };

      const shortDate = formatShortDueDate(row.date, false);

      return {
        row,
        payeeName,
        subtitle,
        sourceKind: row.sourceKind,
        app,
        category,
        friend,
        card: undefined as UserCard | undefined,
        isCardStatement: false,
        dayDiff,
        isOverdue: false,
        countdownLabel: formatCountdownLabel(dayDiff),
        formattedDate: formatShortDueDate(row.date, true),
        shortDate,
        costTier: cost.tier,
        costBonus: cost.bonus,
        cost,
        statusMeta,
        priorityScore,
      };
    })
    .filter((item): item is NonNullable<typeof item> => item !== null);

  // Scheduled Credit Card statement due items
  const visibleTransactions = rows.filter((r) => !r.isHidden);
  const cardItems = cards
    .filter((card) => card.kind === 'credit')
    .map((card) => {
      const metrics = computeCreditCardMetrics(card, visibleTransactions, todayKey);
      if (metrics.priorityAmount <= 0) return null;

      const dueDateKey = metrics.priorityDueDateKey;
      const dayDiff = diffDaysBetween(dueDateKey, todayKey);
      if (!Number.isFinite(dayDiff) || dayDiff < 0) return null;

      const syntheticRow: ComputedTransactionRow = {
        id: `card-due-${card.id}`,
        date: dueDateKey,
        description: `${card.name} Statement`,
        type: 'outflow',
        amount: metrics.priorityAmount,
        status: 'pending',
        createdAt: card.createdAt,
        cardId: card.id,
        monthKey: dueDateKey.slice(0, 7),
        runningBalance: 0,
        isNegativeBalance: false,
      };

      const cost: CostClassification = {
        tier: 'credit_loan',
        bonus: 5.8,
        penaltyHint: `avoid ${card.name} interest & late payment fees`,
      };

      const priorityScore = dayDiff * 2.5 - cost.bonus;
      const shortDate = formatShortDueDate(dueDateKey, false);

      return {
        row: syntheticRow,
        payeeName: card.name,
        subtitle: metrics.hasBilledStatement
          ? 'Current Statement Balance'
          : 'Current Billing Cycle',
        sourceKind: undefined,
        app: undefined,
        category: undefined,
        friend: undefined,
        card,
        isCardStatement: true,
        dayDiff,
        isOverdue: false,
        countdownLabel: formatCountdownLabel(dayDiff),
        formattedDate: formatShortDueDate(dueDateKey, true),
        shortDate,
        costTier: cost.tier,
        costBonus: cost.bonus,
        cost,
        statusMeta: {
          emoji: '❓',
          label: 'Pending',
          toneClass: 'bg-amber-50 text-amber-700 border-amber-200',
        },
        priorityScore,
      };
    })
    .filter((item): item is NonNullable<typeof item> => item !== null);

  const rawItems = [...txItems, ...cardItems];

  rawItems.sort((a, b) => {
    if (a.priorityScore !== b.priorityScore) {
      return a.priorityScore - b.priorityScore;
    }
    if (a.row.date !== b.row.date) {
      return a.row.date.localeCompare(b.row.date);
    }
    if (b.row.amount !== a.row.amount) {
      return b.row.amount - a.row.amount;
    }
    return a.row.createdAt - b.row.createdAt;
  });

  return rawItems.map((item, index) => ({
    row: item.row,
    rank: index + 1,
    payeeName: item.payeeName,
    subtitle: item.subtitle,
    sourceKind: item.sourceKind,
    app: item.app,
    category: item.category,
    friend: item.friend,
    card: item.card,
    isCardStatement: item.isCardStatement,
    dayDiff: item.dayDiff,
    isOverdue: false,
    countdownLabel: item.countdownLabel,
    formattedDate: item.formattedDate,
    costTier: item.costTier,
    costBonus: item.costBonus,
    reason: buildPriorityReason(
      index === 0,
      item.dayDiff,
      item.shortDate,
      item.cost
    ),
    statusMeta: item.statusMeta,
    priorityScore: item.priorityScore,
  }));
}
