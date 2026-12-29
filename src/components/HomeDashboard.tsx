import React, { useMemo, useRef, useState, useEffect } from 'react';
import {
  AppWindow,
  ArrowLeft,
  ArrowUpDown,
  Banknote,
  CalendarClock,
  Check,
  ChevronDown,
  CreditCard,
  Layers,
  Plus,
  Tag,
  Users,
  X,
} from 'lucide-react';
import {
  ComputedTransactionRow,
  DeficitBankTransaction,
  LedgerState,
  LowestBalanceInfo,
  Transaction,
  TransactionSourceKind,
  TransactionType,
  UserApp,
  UserCard,
  UserCategory,
  UserFriend,
} from '../types/ledger';
import {
  MiniCardArtwork,
  computeAvailableCreditByUsageMode,
  computeDebitCardMetrics,
  computeIsolatedCreditCardMetrics,
} from '../utils/cardManagement';
import { CardsDeck3D, DeckCardEntry } from './RealisticCard3D';
import { formatPeso } from '../utils/currency';
import { getTodayDateKey } from '../utils/date';
import {
  formatShortDueDate,
  rankPaymentPriorities,
} from '../utils/paymentPriority';
import {
  CategoryLogoGlyph,
  SKYBLUE_THEME_COLOR,
  getEssentialById,
  matchEssentialByName,
} from '../utils/categoryEssentials';
import { FunnyHumanAvatar } from '../utils/funnyHumanLogos';
import { UserAppLogo } from '../utils/phAppsCatalog';
import { computeTotalBusinessProfit } from '../utils/businessProfit';
import {
  computeBusinessOnlyDebt,
  computeFinancePersonalDebt,
} from '../utils/financeDebt';
import { buildAllUpcomingRepaymentLoans } from '../utils/financeLoans';
import {
  DeficitBankCashflowView,
  DeficitBankGreenCard,
} from './DeficitBankPanel';
import { UpcomingRepaymentsSheet } from './UpcomingRepaymentsSheet';
import { UpcomingRestorationSheet } from './UpcomingRestorationSheet';

type PayableSortMode = 'default' | 'nearest' | 'lowest';
type DebtModalView = 'payables' | 'deficit-bank';

interface HomeDashboardProps {
  userName: string;
  currentOnHandBalance: number;
  totalUnpaidDebt: number;
  unpaidDebtCount: number;
  unpaidOutflows: Transaction[];
  lowestPoint?: LowestBalanceInfo | null;
  nearestDeficitPoint?: LowestBalanceInfo | null;
  apps: UserApp[];
  categories: UserCategory[];
  friends: UserFriend[];
  cards?: UserCard[];
  ledgerState?: LedgerState;
  hiddenIds?: Set<string>;
  deficitBankTransactions?: DeficitBankTransaction[];
  onAddDeficitBankTransaction?: (payload: {
    date: string;
    type: TransactionType;
    amount: number;
    description: string;
  }) => void;
  onUpdateDeficitBankTransaction?: (
    id: string,
    payload: {
      date: string;
      type: TransactionType;
      amount: number;
      description: string;
    }
  ) => void;
  onDeleteDeficitBankTransaction?: (id: string) => void;
  onOpenNewTransaction: () => void;
  onOpenAddCard?: () => void;
  onOpenCard?: (cardId: string) => void;
  todayKey?: string;
}

const SORT_LABELS: Record<PayableSortMode, string> = {
  default: 'Default (Priority)',
  nearest: 'Nearest Date',
  lowest: 'Lowest Amount',
};

const SOURCE_KIND_LABEL: Record<TransactionSourceKind, string> = {
  app: 'App',
  category: 'Category',
  friend: 'Friend',
};

function renderKindIcon(kind: TransactionSourceKind) {
  if (kind === 'app') return <AppWindow className="w-3 h-3 shrink-0 text-slate-400" />;
  if (kind === 'category') return <Tag className="w-3 h-3 shrink-0 text-slate-400" />;
  return <Users className="w-3 h-3 shrink-0 text-slate-400" />;
}

export const HomeDashboard: React.FC<HomeDashboardProps> = ({
  userName,
  currentOnHandBalance,
  totalUnpaidDebt,
  unpaidDebtCount: _unpaidDebtCount,
  unpaidOutflows,
  lowestPoint = null,
  nearestDeficitPoint = null,
  apps,
  categories,
  friends,
  cards = [],
  ledgerState,
  hiddenIds,
  deficitBankTransactions = [],
  onAddDeficitBankTransaction,
  onUpdateDeficitBankTransaction,
  onDeleteDeficitBankTransaction,
  onOpenNewTransaction,
  onOpenAddCard,
  onOpenCard,
  todayKey: todayKeyProp,
}) => {
  const [debtModalOpen, setDebtModalOpen] = useState(false);
  const [debtModalView, setDebtModalView] = useState<DebtModalView>('payables');
  const [deficitBankInitialType, setDeficitBankInitialType] =
    useState<TransactionType>('inflow');
  const [sortMode, setSortMode] = useState<PayableSortMode>('default');
  const [sortMenuOpen, setSortMenuOpen] = useState(false);
  const [homeDeckIndex, setHomeDeckIndex] = useState(0);
  const sortMenuRef = useRef<HTMLDivElement | null>(null);

  const totalBusinessProfit = useMemo(
    () =>
      computeTotalBusinessProfit({
        businessLoans: ledgerState?.businessLoans,
        sellBusinesses: ledgerState?.sellBusinesses,
        cards: ledgerState?.cards ?? cards,
        apps: ledgerState?.apps ?? apps,
      }),
    [ledgerState?.businessLoans, ledgerState?.sellBusinesses, ledgerState?.cards, ledgerState?.apps, cards, apps]
  );

  const closeDebtModal = () => {
    setDebtModalOpen(false);
    setDebtModalView('payables');
    setSortMenuOpen(false);
  };

  useEffect(() => {
    if (!sortMenuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (sortMenuRef.current && !sortMenuRef.current.contains(e.target as Node)) {
        setSortMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [sortMenuOpen]);

  const appMap = useMemo(() => new Map(apps.map((a) => [a.id, a])), [apps]);
  const categoryMap = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);
  const friendMap = useMemo(() => new Map(friends.map((f) => [f.id, f])), [friends]);
  const cardMap = useMemo(() => new Map(cards.map((c) => [c.id, c])), [cards]);

  const todayKey = todayKeyProp || getTodayDateKey();

  const financeTransactions = ledgerState?.financeTransactions ?? [];
  const transactions = ledgerState?.transactions ?? [];
  const businessLoans = ledgerState?.businessLoans ?? [];
  const sellBusinesses = ledgerState?.sellBusinesses ?? [];
  const businessLoanEnabled = ledgerState?.businessLoanEnabled !== false;

  const creditCards = useMemo(
    () => cards.filter((c) => c.kind === 'credit'),
    [cards]
  );

  const availableCreditBreakdown = useMemo(
    () =>
      computeAvailableCreditByUsageMode(
        creditCards,
        financeTransactions,
        todayKey,
        transactions,
        hiddenIds
      ),
    [creditCards, financeTransactions, todayKey, transactions, hiddenIds]
  );

  const personalDebtSummary = useMemo(
    () =>
      computeFinancePersonalDebt({
        cards,
        apps,
        transactions,
        financeTransactions,
        todayKey,
        hiddenIds,
      }),
    [cards, apps, transactions, financeTransactions, todayKey, hiddenIds]
  );

  const businessDebtSummary = useMemo(
    () =>
      computeBusinessOnlyDebt({
        businessLoans,
        businessLoanEnabled,
        cards,
        apps,
        transactions,
        financeTransactions,
        todayKey,
        hiddenIds,
      }),
    [
      businessLoans,
      businessLoanEnabled,
      cards,
      apps,
      transactions,
      financeTransactions,
      todayKey,
      hiddenIds,
    ]
  );

  const allUpcomingRepaymentLoans = useMemo(
    () =>
      buildAllUpcomingRepaymentLoans({
        cards,
        apps,
        friends,
        transactions,
        financeTransactions,
        businessLoans,
        sellBusinesses,
        todayKey,
        hiddenIds,
      }),
    [
      cards,
      apps,
      friends,
      transactions,
      financeTransactions,
      businessLoans,
      sellBusinesses,
      todayKey,
      hiddenIds,
    ]
  );

  const homeDeckEntries = useMemo<DeckCardEntry[]>(() => {
    if (cards.length === 0) return [];
    const financeTxs = ledgerState?.financeTransactions ?? [];
    const effectiveHidden = hiddenIds ?? new Set<string>();

    return cards.map((card) => {
      if (card.kind === 'debit') {
        const debitMetrics = ledgerState
          ? computeDebitCardMetrics(card, ledgerState, todayKey, effectiveHidden)
          : null;
        return {
          card,
          debitBalance: debitMetrics?.currentBalance ?? 0,
          debitSubtitle: debitMetrics
            ? `Synced with ${debitMetrics.linkedAppName}`
            : 'Tap to open debit card',
        };
      }

      const metrics = computeIsolatedCreditCardMetrics(
        card,
        financeTxs,
        todayKey,
        ledgerState?.transactions,
        effectiveHidden
      );
      return {
        card,
        usedAmount: metrics.unpaidCharges,
        creditLimit: metrics.creditLimit,
        availableCredit: metrics.availableCredit,
        nextDueDateKey: metrics.nextDueDateKey ?? null,
      };
    });
  }, [cards, ledgerState, hiddenIds, todayKey]);

  // Strictly enforce future-only boundary (> todayKey) inside Future Payables
  const futureOutflows = useMemo(
    () => unpaidOutflows.filter((t) => Boolean(t.date) && t.date > todayKey),
    [unpaidOutflows, todayKey]
  );

  const futureLowestPoint = useMemo(() => {
    if (!lowestPoint || !lowestPoint.date || lowestPoint.date <= todayKey) return null;
    return lowestPoint;
  }, [lowestPoint, todayKey]);

  const futureNearestDeficitPoint = useMemo(() => {
    if (
      !nearestDeficitPoint ||
      !nearestDeficitPoint.date ||
      nearestDeficitPoint.date <= todayKey ||
      nearestDeficitPoint.balance >= 0
    ) {
      return null;
    }
    return nearestDeficitPoint;
  }, [nearestDeficitPoint, todayKey]);

  const priorityRanked = useMemo(() => {
    const asComputedRows: ComputedTransactionRow[] = futureOutflows.map((t) => ({
      ...t,
      monthKey: t.date.slice(0, 7),
      runningBalance: 0,
      isNegativeBalance: false,
      isHidden: false,
    }));
    return rankPaymentPriorities({
      rows: asComputedRows,
      todayKey,
      apps,
      categories,
      friends,
    });
  }, [futureOutflows, todayKey, apps, categories, friends]);

  const highestAmountItem = useMemo(() => {
    if (futureOutflows.length === 0) return null;
    const sortedByAmount = [...futureOutflows].sort((a, b) => {
      if (b.amount !== a.amount) return b.amount - a.amount;
      const d = a.date.localeCompare(b.date);
      if (d !== 0) return d;
      return a.createdAt - b.createdAt;
    });
    const tx = sortedByAmount[0];
    const match = priorityRanked.find((p) => p.row.id === tx.id);
    return {
      tx,
      name: match?.payeeName || tx.description || 'Scheduled Payment',
      formattedDate: formatShortDueDate(tx.date, true),
    };
  }, [futureOutflows, priorityRanked]);

  const lowestAmountItem = useMemo(() => {
    if (futureOutflows.length === 0) return null;
    const sortedByLowest = [...futureOutflows].sort((a, b) => {
      if (a.amount !== b.amount) return a.amount - b.amount;
      const d = a.date.localeCompare(b.date);
      if (d !== 0) return d;
      return a.createdAt - b.createdAt;
    });
    const tx = sortedByLowest[0];
    const match = priorityRanked.find((p) => p.row.id === tx.id);
    return {
      tx,
      name: match?.payeeName || tx.description || 'Scheduled Payment',
      formattedDate: formatShortDueDate(tx.date, true),
    };
  }, [futureOutflows, priorityRanked]);

  const sortedPayables = useMemo(() => {
    if (sortMode === 'default') {
      return priorityRanked.map((p) => p.row as Transaction);
    }

    const list = [...futureOutflows];
    if (list.length <= 1) return list;

    if (sortMode === 'nearest') {
      return list.sort((a, b) => {
        const d = a.date.localeCompare(b.date);
        if (d !== 0) return d;
        if (a.amount !== b.amount) return a.amount - b.amount;
        return a.createdAt - b.createdAt;
      });
    }

    return list.sort((a, b) => {
      if (a.amount !== b.amount) return a.amount - b.amount;
      const d = a.date.localeCompare(b.date);
      if (d !== 0) return d;
      return a.createdAt - b.createdAt;
    });
  }, [futureOutflows, priorityRanked, sortMode]);

  const resolvePayableTagAndLogo = (tx: Transaction) => {
    if (!tx.sourceKind || !tx.sourceId) {
      if (tx.cardId) {
        const card = cardMap.get(tx.cardId);
        if (card) {
          return {
            tag: card.name,
            logo: (
              <span className="w-8 h-8 flex items-center justify-center shrink-0">
                <MiniCardArtwork presetId={card.presetId} className="w-8 h-6" />
              </span>
            ),
          };
        }
      }
      return null;
    }

    if (tx.sourceKind === 'app') {
      const app = appMap.get(tx.sourceId);
      if (!app) return { tag: SOURCE_KIND_LABEL.app, logo: null };
      return {
        tag: app.name,
        logo: (
          <UserAppLogo
            app={app}
            sizeClass="w-8 h-8 rounded-lg"
            textClass="text-[10px] font-bold"
          />
        ),
      };
    }

    if (tx.sourceKind === 'friend') {
      const friend = friendMap.get(tx.sourceId);
      if (!friend) return { tag: SOURCE_KIND_LABEL.friend, logo: null };
      return {
        tag: friend.name,
        logo: <FunnyHumanAvatar logoId={friend.logoId} className="w-8 h-8 shrink-0" />,
      };
    }

    const cat = categoryMap.get(tx.sourceId);
    if (!cat) return { tag: SOURCE_KIND_LABEL.category, logo: null };
    const matched = getEssentialById(cat.iconId) ?? matchEssentialByName(cat.name);
    return {
      tag: cat.name,
      logo: matched ? (
        <span className="relative w-8 h-8 rounded-lg overflow-hidden flex items-center justify-center shrink-0">
          <svg viewBox="0 0 28 28" className="absolute inset-0 w-full h-full">
            <rect width="28" height="28" rx="8" fill={SKYBLUE_THEME_COLOR} />
          </svg>
          <CategoryLogoGlyph
            iconId={matched.id}
            categoryName={cat.name}
            className="relative w-4 h-4 text-white"
          />
        </span>
      ) : null,
    };
  };

  return (
    <div className="space-y-6">
      {/* Main "Home" White Sheet */}
      <section className="home-widget-box rounded-[28px] p-4 sm:p-5 space-y-3.5 sm:space-y-4">
        {/* Editorial Header Row */}
        <div className="flex items-baseline justify-between gap-3 px-0.5">
          <h1
            className="font-editorial text-[24px] sm:text-[28px] leading-tight shrink-0"
            style={{ color: '#18181B' }}
          >
            Home
          </h1>
          {userName.trim() && (
            <span className="text-[13px] sm:text-sm font-medium text-[#71717A] text-right truncate">
              {userName.trim()}
            </span>
          )}
        </div>

        {/* 2-Column Savings & Debt Cards */}
        <div className="grid grid-cols-2 gap-3 sm:gap-4 items-stretch">
          {/* Savings Card (Sky Mist Hero) */}
          <div className="home-sky-widget h-full rounded-[20px] px-3.5 sm:px-5 py-3 sm:py-4 min-h-[96px] sm:min-h-[112px] flex flex-col justify-between gap-1 text-white">
            <span className="text-xs font-medium text-white/90">
              Savings
            </span>
            <p className="tabular-nums text-[19px] sm:text-[26px] font-semibold tracking-[-0.02em] text-white text-center leading-tight truncate">
              {formatPeso(currentOnHandBalance)}
            </p>
            <span className="h-1" aria-hidden="true" />
          </div>

          {/* Debt Card (Signal Red — opens Future Payables) */}
          <button
            type="button"
            onClick={() => {
              setSortMenuOpen(false);
              setSortMode('default');
              setDebtModalOpen(true);
            }}
            className="h-full rounded-[20px] bg-[#FF0000] text-white px-3.5 sm:px-5 py-3 sm:py-4 min-h-[96px] sm:min-h-[112px] flex flex-col justify-between gap-1 shadow-[0_12px_28px_-10px_rgba(255,0,0,0.34)] transition-transform duration-150 hover:scale-[1.01] active:scale-[0.98] text-left cursor-pointer"
          >
            <div className="flex justify-end w-full">
              <span className="text-xs font-medium text-white/90">
                Debt
              </span>
            </div>
            <p className="tabular-nums text-[19px] sm:text-[26px] font-semibold tracking-[-0.02em] text-white text-center leading-tight truncate w-full">
              {formatPeso(totalUnpaidDebt)}
            </p>
            {futureLowestPoint && futureLowestPoint.balance < 0 ? (
              <span className="text-[11px] sm:text-xs text-white/85 text-center w-full truncate tabular-nums">
                {(() => {
                  const lowestDate = formatShortDueDate(futureLowestPoint.date, false);
                  return `${formatPeso(futureLowestPoint.balance)}${
                    lowestDate ? ` (${lowestDate})` : ''
                  }`;
                })()}
              </span>
            ) : (
              <span className="h-1" aria-hidden="true" />
            )}
          </button>
        </div>

        {/* Full-Width + New transaction Pill (Lipe Cyan) */}
        <button
          type="button"
          aria-label="New transaction"
          onClick={onOpenNewTransaction}
          className="w-full min-h-[46px] py-3 px-6 rounded-full bg-[#31b5ff] text-white font-medium text-[13.5px] sm:text-sm shadow-[0_6px_18px_-6px_rgba(49,181,255,0.45)] hover:bg-[#18A4F5] active:scale-[0.99] transition-all flex items-center justify-center gap-2 cursor-pointer"
        >
          <Plus className="w-4 h-4" strokeWidth={2.25} />
          <span>New transaction</span>
        </button>
      </section>

      {/* Standalone "Cards" Section (Directly on Dot-Grid Canvas) */}
      <section aria-label="Cards" className="px-0.5">
        {homeDeckEntries.length === 0 ? (
          <button
            type="button"
            aria-label="Add card"
            onClick={onOpenAddCard}
            className="w-full min-h-[168px] sm:min-h-[192px] rounded-2xl flex items-center justify-center cursor-pointer group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#31b5ff]/50"
          >
            <Plus
              className="w-10 h-10 text-[#31b5ff] transition-transform duration-200 group-hover:scale-110 group-active:scale-95"
              strokeWidth={2.25}
            />
          </button>
        ) : (
          <div className="space-y-3.5">
            <div className="flex items-center justify-between gap-3 px-1">
              <h2
                className="text-[18px] sm:text-[20px] font-semibold tracking-[-0.015em]"
                style={{ color: '#18181B' }}
              >
                Cards
              </h2>
              {onOpenAddCard && (
                <button
                  type="button"
                  aria-label="Add card"
                  onClick={onOpenAddCard}
                  className="home-widget-box w-10 h-10 rounded-full flex items-center justify-center text-[#18181B] transition-transform duration-150 hover:scale-105 active:scale-95 cursor-pointer"
                >
                  <Plus className="w-[18px] h-[18px]" strokeWidth={2.1} />
                </button>
              )}
            </div>

            <CardsDeck3D
              entries={homeDeckEntries}
              activeIndex={Math.min(homeDeckIndex, Math.max(0, homeDeckEntries.length - 1))}
              onChangeIndex={setHomeDeckIndex}
              onOpenCard={(cardId) => onOpenCard?.(cardId)}
              hideSummary
              hideArrows
              tilt3D
            />
          </div>
        )}
      </section>

      {/* Mirrored Financial Records Overview (Live Copies from Finance, Business & Payables) */}
      <section aria-label="Financial Records" className="space-y-4">
        <div className="home-widget-box rounded-[28px] p-4 sm:p-5 space-y-3">
          <div className="flex items-baseline justify-between gap-2 px-0.5">
            <h2
              className="text-[17px] sm:text-[19px] font-semibold tracking-[-0.015em]"
              style={{ color: '#18181B' }}
            >
              Financial Records
            </h2>
            <span className="text-[11px] font-medium text-[#71717A] tabular-nums">
              {availableCreditBreakdown.allCards.length}{' '}
              {availableCreditBreakdown.allCards.length === 1 ? 'credit card' : 'credit cards'}
            </span>
          </div>

          {/* Row 1: Available Credit (Finance Credits) & Business Profit */}
          <div className="grid grid-cols-2 gap-2.5 sm:gap-3.5 items-stretch">
            <div
              aria-label="Available Credit"
              className="home-sky-widget h-full rounded-[20px] px-3.5 sm:px-4 py-3 sm:py-3.5 min-h-[88px] flex flex-col justify-between gap-1.5 text-white text-left"
            >
              <span className="text-[11.5px] sm:text-xs font-medium text-white/90 truncate">
                Available Credit
              </span>
              <p className="tabular-nums text-[17px] sm:text-[22px] font-semibold tracking-[-0.02em] text-white leading-tight truncate">
                {formatPeso(availableCreditBreakdown.totalAvailableCredit)}
              </p>
              {availableCreditBreakdown.totalCreditLimit > 0 ? (
                <span className="text-[10.5px] font-medium text-white/80 tabular-nums truncate">
                  Limit {formatPeso(availableCreditBreakdown.totalCreditLimit)}
                </span>
              ) : (
                <span className="h-1" aria-hidden="true" />
              )}
            </div>

            <div
              aria-label="Business Profit"
              className="h-full rounded-[20px] bg-gradient-to-br from-[#DCFCE7] via-[#BBF7D0] to-[#86EFAC] border border-[#86EFAC] text-[#14532D] px-3.5 sm:px-4 py-3 sm:py-3.5 min-h-[88px] flex flex-col justify-between gap-1.5 shadow-[0_10px_24px_-12px_rgba(22,163,74,0.22)] text-left"
            >
              <span className="text-[11.5px] sm:text-xs font-semibold text-[#166534] truncate">
                Business Profit
              </span>
              <p
                className={`tabular-nums text-[17px] sm:text-[22px] font-semibold tracking-[-0.02em] leading-tight truncate ${
                  totalBusinessProfit < 0 ? 'text-[#DC2626]' : 'text-[#14532D]'
                }`}
              >
                {totalBusinessProfit > 0
                  ? `+${formatPeso(totalBusinessProfit)}`
                  : totalBusinessProfit < 0
                    ? `−${formatPeso(Math.abs(totalBusinessProfit))}`
                    : formatPeso(0)}
              </p>
              <span className="text-[10.5px] font-medium text-[#166534]/80 truncate">
                Loan &amp; Sell
              </span>
            </div>
          </div>

          {/* Row 2: Credit / Cash / Both Available Credit Breakdown */}
          <div className="grid grid-cols-3 gap-2 sm:gap-3">
            <div className="rounded-[18px] bg-slate-50/90 border border-slate-200/75 p-3 sm:p-3.5 text-left">
              <div className="flex items-center justify-between gap-1">
                <span className="text-[11px] sm:text-xs font-semibold text-[#0369A1]">
                  Credit
                </span>
                <CreditCard className="w-3.5 h-3.5 text-[#0284C7] shrink-0" />
              </div>
              <p className="mt-1.5 tabular-nums text-[13.5px] sm:text-[16px] font-bold tracking-[-0.02em] text-slate-900 truncate">
                {formatPeso(availableCreditBreakdown.credit.total)}
              </p>
              <p className="mt-0.5 text-[10px] font-medium text-slate-500 truncate">
                {availableCreditBreakdown.credit.cards.length}{' '}
                {availableCreditBreakdown.credit.cards.length === 1 ? 'card' : 'cards'}
              </p>
            </div>

            <div className="rounded-[18px] bg-slate-50/90 border border-slate-200/75 p-3 sm:p-3.5 text-left">
              <div className="flex items-center justify-between gap-1">
                <span className="text-[11px] sm:text-xs font-semibold text-emerald-700">
                  Cash
                </span>
                <Banknote className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
              </div>
              <p className="mt-1.5 tabular-nums text-[13.5px] sm:text-[16px] font-bold tracking-[-0.02em] text-slate-900 truncate">
                {formatPeso(availableCreditBreakdown.cash.total)}
              </p>
              <p className="mt-0.5 text-[10px] font-medium text-slate-500 truncate">
                {availableCreditBreakdown.cash.cards.length}{' '}
                {availableCreditBreakdown.cash.cards.length === 1 ? 'card' : 'cards'}
              </p>
            </div>

            <div className="rounded-[18px] bg-slate-50/90 border border-slate-200/75 p-3 sm:p-3.5 text-left">
              <div className="flex items-center justify-between gap-1">
                <span className="text-[11px] sm:text-xs font-semibold text-violet-700">
                  Both
                </span>
                <Layers className="w-3.5 h-3.5 text-violet-600 shrink-0" />
              </div>
              <p className="mt-1.5 tabular-nums text-[13.5px] sm:text-[16px] font-bold tracking-[-0.02em] text-slate-900 truncate">
                {formatPeso(availableCreditBreakdown.both.total)}
              </p>
              <p className="mt-0.5 text-[10px] font-medium text-slate-500 truncate">
                {availableCreditBreakdown.both.cards.length}{' '}
                {availableCreditBreakdown.both.cards.length === 1 ? 'card' : 'cards'}
              </p>
            </div>
          </div>

          {/* Row 3: Highest Deficit & Personal/Business Debt Split */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 sm:gap-3">
            <button
              type="button"
              onClick={() => {
                setSortMenuOpen(false);
                setSortMode('default');
                setDebtModalView('payables');
                setDebtModalOpen(true);
              }}
              className="rounded-[18px] bg-red-50/70 hover:bg-red-50 border border-red-100 px-3.5 py-3 text-left transition-colors cursor-pointer flex flex-col justify-between gap-1.5"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11.5px] font-semibold text-[#B91C1C]">
                  Highest Deficit
                </span>
                <span className="text-[11px] font-medium text-slate-500 tabular-nums shrink-0">
                  {futureLowestPoint && futureLowestPoint.balance < 0
                    ? formatShortDueDate(futureLowestPoint.date, true)
                    : 'Future'}
                </span>
              </div>
              <div className="flex items-baseline justify-between gap-2">
                <p
                  className={`tabular-nums text-[17px] sm:text-[20px] font-bold tracking-[-0.02em] leading-tight truncate ${
                    futureLowestPoint && futureLowestPoint.balance < 0
                      ? 'text-[#FF0000]'
                      : 'text-emerald-600'
                  }`}
                >
                  {futureLowestPoint && futureLowestPoint.balance < 0
                    ? formatPeso(futureLowestPoint.balance)
                    : 'No deficit'}
                </p>
                {futureLowestPoint && futureLowestPoint.balance < 0 && (
                  <span className="text-[11px] text-slate-500 truncate max-w-[48%] text-right">
                    {futureLowestPoint.label}
                  </span>
                )}
              </div>
            </button>

            <div className="rounded-[18px] bg-slate-50/90 border border-slate-200/75 px-3.5 py-3 flex flex-col justify-between gap-1.5">
              <div className="flex items-center justify-between gap-2 text-[11.5px]">
                <span className="font-semibold text-slate-700">Debt Breakdown</span>
                <span className="text-[10.5px] font-medium text-slate-400">Personal · Business</span>
              </div>
              <div className="grid grid-cols-2 gap-2.5 pt-0.5">
                <div className="min-w-0">
                  <span className="block text-[10px] font-medium text-slate-500 truncate">
                    Personal Debt
                  </span>
                  <span className="block tabular-nums text-[14.5px] sm:text-[16px] font-bold text-[#FF0000] truncate">
                    {formatPeso(personalDebtSummary.totalDebt)}
                  </span>
                </div>
                <div className="min-w-0 border-l border-slate-200/80 pl-2.5">
                  <span className="block text-[10px] font-medium text-slate-500 truncate">
                    Business Debt
                  </span>
                  <span className="block tabular-nums text-[14.5px] sm:text-[16px] font-bold text-[#FF0000] truncate">
                    {formatPeso(businessDebtSummary.totalDebt)}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Row 4: Deficit Bank Copy (Interactive — opens Deficit Bank cashflow modal) */}
          <DeficitBankGreenCard
            transactions={deficitBankTransactions}
            lowestPoint={futureLowestPoint}
            nearestDeficitPoint={futureNearestDeficitPoint}
            businessProfit={totalBusinessProfit}
            interactive
            onOpenCashflow={(actionType = 'inflow') => {
              setDeficitBankInitialType(actionType);
              setSortMenuOpen(false);
              setDebtModalView('deficit-bank');
              setDebtModalOpen(true);
            }}
          />
        </div>

        {/* Copy: All Upcoming Repayments (Top 1 pinned to nearest card due) */}
        <UpcomingRepaymentsSheet
          variant="all"
          loans={allUpcomingRepaymentLoans}
          todayKey={todayKey}
          showAll
          prioritizeNearestCardDue
        />

        {/* Copy: Upcoming Restoration (Credit Cards & Cash Loan 2-page sheet) */}
        <UpcomingRestorationSheet
          cards={cards}
          financeTransactions={financeTransactions}
          cashflowTransactions={transactions}
          todayKey={todayKey}
          hiddenIds={hiddenIds}
          onSelectCard={onOpenCard}
        />
      </section>

      {/* Future Payables Liquid Glass Modal */}
      {debtModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="future-payables-title"
          onClick={closeDebtModal}
        >
          <div
            className="w-full sm:max-w-xl max-h-[90vh] flex flex-col rounded-t-[30px] sm:rounded-[28px] lg-sheet overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="sm:hidden w-10 h-1 bg-[rgba(130,138,152,0.22)] rounded-full mx-auto mt-3 shrink-0" />

            {/* Modal Header */}
            <div className="flex items-center justify-between gap-3 px-5 sm:px-6 py-4 border-b border-[rgba(130,138,152,0.14)] shrink-0">
              {debtModalView === 'deficit-bank' ? (
                <div className="flex items-center gap-2.5 min-w-0">
                  <button
                    type="button"
                    aria-label="Back to Future Payables"
                    onClick={() => setDebtModalView('payables')}
                    className="w-9 h-9 rounded-full lg-glass-control flex items-center justify-center text-[#525866] hover:text-slate-900 cursor-pointer shrink-0"
                  >
                    <ArrowLeft className="w-4 h-4" />
                  </button>
                  <h2
                    id="future-payables-title"
                    className="text-base sm:text-lg font-semibold tracking-[-0.02em] text-[#0F8A5F] truncate"
                  >
                    Deficit Bank
                  </h2>
                </div>
              ) : (
                <h2
                  id="future-payables-title"
                  className="text-base sm:text-lg font-semibold tracking-[-0.02em] text-[#ff0000]"
                >
                  Future Payables
                </h2>
              )}

              <div className="flex items-center gap-2 shrink-0">
                {debtModalView === 'payables' && (
                  <div className="relative" ref={sortMenuRef}>
                    <button
                      type="button"
                      aria-haspopup="menu"
                      aria-expanded={sortMenuOpen}
                      onClick={() => setSortMenuOpen((prev) => !prev)}
                      className="h-10 px-3.5 rounded-[14px] lg-glass-control text-xs font-semibold text-[#525866] inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <ArrowUpDown className="w-3.5 h-3.5 text-[#31b5ff] shrink-0" />
                      <span className="hidden sm:inline">{SORT_LABELS[sortMode]}</span>
                      <span className="sm:hidden">Sort</span>
                      <ChevronDown className="w-3.5 h-3.5 text-[#808796] shrink-0" />
                    </button>

                    {sortMenuOpen && (
                      <div
                        role="menu"
                        className="absolute right-0 mt-1.5 w-48 rounded-2xl lg-popover z-30 py-1 overflow-hidden"
                      >
                        {(
                          [
                            { id: 'default', label: 'Default (Priority)' },
                            { id: 'nearest', label: 'Nearest Date' },
                            { id: 'lowest', label: 'Lowest Amount' },
                          ] as const
                        ).map((opt) => {
                          const active = sortMode === opt.id;
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              role="menuitemradio"
                              aria-checked={active}
                              onClick={() => {
                                setSortMode(opt.id);
                                setSortMenuOpen(false);
                              }}
                              className={`w-full px-3.5 py-2.5 text-left text-xs font-medium flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                                active
                                  ? 'bg-[rgba(49,181,255,0.10)] text-[#31b5ff] font-semibold'
                                  : 'text-[#808796] hover:bg-white/60 hover:text-[#525866]'
                              }`}
                            >
                              <span>{opt.label}</span>
                              {active && <Check className="w-3.5 h-3.5 text-[#31b5ff] shrink-0" />}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}

                <button
                  type="button"
                  aria-label="Close payables window"
                  onClick={closeDebtModal}
                  className="w-10 h-10 flex items-center justify-center rounded-full lg-glass-control text-[#808796] hover:text-[#525866] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {debtModalView === 'deficit-bank' ? (
              <DeficitBankCashflowView
                transactions={deficitBankTransactions}
                lowestPoint={futureLowestPoint}
                nearestDeficitPoint={futureNearestDeficitPoint}
                businessProfit={totalBusinessProfit}
                todayKey={todayKey}
                initialType={deficitBankInitialType}
                onAddTransaction={(payload) => onAddDeficitBankTransaction?.(payload)}
                onUpdateTransaction={(id, payload) =>
                  onUpdateDeficitBankTransaction?.(id, payload)
                }
                onDeleteTransaction={(id) => onDeleteDeficitBankTransaction?.(id)}
              />
            ) : (
              <div className="flex-1 overflow-y-auto">
                {/* Deficit Bank Green Card (Isolated inside Future Payables modal) */}
                <div className="px-5 sm:px-6 pt-4 pb-3 border-b border-[rgba(130,138,152,0.14)] space-y-3">
                  <DeficitBankGreenCard
                    transactions={deficitBankTransactions}
                    lowestPoint={futureLowestPoint}
                    nearestDeficitPoint={futureNearestDeficitPoint}
                    businessProfit={totalBusinessProfit}
                    interactive
                    onOpenCashflow={(actionType = 'inflow') => {
                      setDeficitBankInitialType(actionType);
                      setSortMenuOpen(false);
                      setDebtModalView('deficit-bank');
                    }}
                  />

                  {/* Highlight Cards */}
                  {(sortedPayables.length > 0 ||
                    (futureLowestPoint && futureLowestPoint.balance < 0)) && (
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      {/* Card 1: Highest Amount */}
                      {highestAmountItem && (
                        <div className="rounded-2xl lg-card p-3.5">
                          <div className="text-xs font-medium text-[#808796]">
                            Highest amount
                          </div>
                          <p className="text-sm font-semibold text-[#525866] truncate mt-1.5">
                            {highestAmountItem.name}
                          </p>
                          <div className="flex items-baseline justify-between gap-2 mt-1.5">
                            <span className="text-xs tabular-nums text-[#808796]">
                              {highestAmountItem.formattedDate}
                            </span>
                            <span className="text-sm tabular-nums font-bold text-[#ff0000] shrink-0">
                              {formatPeso(highestAmountItem.tx.amount)}
                            </span>
                          </div>
                        </div>
                      )}

                      {/* Card 2: Lowest Amount to Pay */}
                      {lowestAmountItem && (
                        <div className="rounded-2xl lg-card p-3.5">
                          <div className="text-xs font-medium text-[#808796]">
                            Lowest amount to pay
                          </div>
                          <p className="text-sm font-semibold text-[#525866] truncate mt-1.5">
                            {lowestAmountItem.name}
                          </p>
                          <div className="flex items-baseline justify-between gap-2 mt-1.5">
                            <span className="text-xs tabular-nums text-[#808796]">
                              {lowestAmountItem.formattedDate}
                            </span>
                            <span className="text-sm tabular-nums font-bold text-[#ff0000] shrink-0">
                              {formatPeso(lowestAmountItem.tx.amount)}
                            </span>
                          </div>
                        </div>
                      )}

                      {/* Card 3: Highest Deficit Day (Strictly Future Only) */}
                      <div className="rounded-2xl lg-card p-3.5">
                        <div className="text-xs font-medium text-[#808796]">
                          Highest deficit day
                        </div>
                        <p className="text-sm font-semibold text-[#525866] truncate mt-1.5">
                          {futureLowestPoint && futureLowestPoint.balance < 0
                            ? futureLowestPoint.label
                            : 'No deficit'}
                        </p>
                        <div className="flex items-baseline justify-between gap-2 mt-1.5">
                          <span className="text-xs tabular-nums text-[#808796]">
                            {futureLowestPoint
                              ? formatShortDueDate(futureLowestPoint.date, true)
                              : 'Future'}
                          </span>
                          <span
                            className={`text-sm tabular-nums font-bold shrink-0 ${
                              futureLowestPoint && futureLowestPoint.balance < 0
                                ? 'text-[#ff0000]'
                                : 'text-emerald-600'
                            }`}
                          >
                            {formatPeso(futureLowestPoint ? futureLowestPoint.balance : 0)}
                          </span>
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                {/* Future Payables List */}
                <div className="px-5 sm:px-6 py-2">
                  {sortedPayables.length === 0 ? (
                    <div className="py-12 text-center">
                      <p className="text-xs sm:text-sm font-medium text-slate-400">empty</p>
                    </div>
                  ) : (
                    <ul className="divide-y divide-slate-100">
                      {sortedPayables.map((tx) => {
                        const resolved = resolvePayableTagAndLogo(tx);
                        const displayName =
                          tx.description?.trim() || resolved?.tag || 'Scheduled Payment';
                        return (
                          <li
                            key={tx.id}
                            className="py-3.5 flex items-center justify-between gap-3.5"
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              {resolved?.logo ?? (
                                <span className="w-8 h-8 rounded-lg border border-slate-200/80 bg-white flex items-center justify-center text-slate-400 shrink-0">
                                  <CalendarClock className="w-4 h-4" />
                                </span>
                              )}
                              <div className="min-w-0">
                                <p className="text-sm font-semibold text-gray-800 truncate">
                                  {displayName}
                                </p>
                                <div className="flex flex-wrap items-center gap-2 mt-1">
                                  <span className="text-xs font-mono tabular-nums text-slate-400">
                                    {formatShortDueDate(tx.date, true)}
                                  </span>
                                  {resolved?.tag && tx.sourceKind && (
                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border border-slate-200/90 bg-white text-slate-600 text-[11px] font-medium">
                                      {renderKindIcon(tx.sourceKind)}
                                      <span>{resolved.tag}</span>
                                    </span>
                                  )}
                                </div>
                              </div>
                            </div>

                            <span className="text-sm font-mono tabular-nums font-bold text-[#ff0000] shrink-0">
                              {formatPeso(tx.amount)}
                            </span>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
