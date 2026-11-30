import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertCircle,
  ArrowDownLeft,
  ArrowLeft,
  ArrowUpRight,
  Check,
  ChevronRight,
  CreditCard,
  Edit2,
  Landmark,
  LightbulbOff,
  Minus,
  Plus,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react';
import {
  FinanceBankTransaction,
  LedgerState,
  Transaction,
  TransactionSourceKind,
  TransactionStatus,
  TransactionType,
  UserApp,
  UserCard,
  UserCategory,
  UserFriend,
} from '../types/ledger';
import {
  IsolatedCreditCardMetrics,
  MiniCardArtwork,
  computeIsolatedCreditCardMetrics,
  findMatchingAppForPreset,
  formatOrdinalDay,
  getCardPreset,
} from '../utils/cardManagement';
import { formatPeso, parseNumericInput } from '../utils/currency';
import { isValidDateKey } from '../utils/date';
import { formatShortDueDate } from '../utils/paymentPriority';
import { UserAppLogo } from '../utils/phAppsCatalog';
import { AllCreditCardsTimeline } from './AllCreditCardsTimeline';
import { AppAccountModal } from './AppAccountModal';
import { ConfirmDeleteModal } from './ConfirmDeleteModal';
import {
  CreditCardsMiniCashflow,
  DebitCardMiniCashflow,
} from './CreditCardsMiniCashflow';
import { FinanceCreditCardView, FundedBankOption } from './FinanceCreditCardView';
import { FinanceFriendsCarousel } from './FinanceFriendsCarousel';
import { FriendBorrowModal } from './FriendBorrowModal';
import { FriendsBorrowCashflow } from './FriendsBorrowCashflow';
import { FriendModal } from './FriendModal';
import { CardsDeck3D, DeckCardEntry, RealisticCard3D } from './RealisticCard3D';

interface SaveCashflowTxPayload {
  id?: string;
  date: string;
  dates?: string[];
  description: string;
  descriptionTags?: string[];
  type: TransactionType;
  amount: number;
  status: TransactionStatus;
  sourceKind?: TransactionSourceKind;
  sourceId?: string;
  isLoan?: boolean;
  cardId?: string;
  isCardCreditCharge?: boolean;
  cardPaymentForCardId?: string;
}

interface FinanceWorkspaceProps {
  state: LedgerState;
  todayKey: string;
  hiddenIds: Set<string>;
  currentOnHandBalance: number;
  futureSavingsBalance: number;
  onSaveTransaction: (data: SaveCashflowTxPayload) => void;
  onSaveLoan: (payload: {
    replaceId?: string;
    replaceIds?: string[];
    entries: Transaction[];
    hasExplicitSource: boolean;
  }) => void;
  onEditTransaction: (tx: Transaction) => void;
  onDeleteTransaction: (txId: string) => void;
  onSaveFinanceTransactions: (txs: FinanceBankTransaction[]) => void;
  onDeleteFinanceTransaction: (txId: string) => void;
  onSaveCreditCardCharge: (payload: {
    id?: string;
    replaceGroupId?: string;
    card: UserCard;
    amount: number;
    interestPct?: number;
    terms?: number;
    date: string;
    description?: string;
    categoryLabel: string;
    sourceKind?: TransactionSourceKind;
    sourceId?: string;
    isCashLoan?: boolean;
    cashLoanDepositBankId?: string;
  }) => void;
  onSaveCreditCardPayment: (payload: {
    id?: string;
    card: UserCard;
    paymentSourceBankId: string;
    amount: number;
    date: string;
    note?: string;
  }) => void;
  onTogglePaymentCashflowSync: (paymentId: string) => void;
  onSyncChargeToCashflow: (chargeId: string) => void;
  onToggleCardsCashflowSync: (enabled: boolean) => void;
  onToggleCardCashflowSync: (cardId: string, enabled: boolean) => void;
  onToggleFinanceTransactionHidden: (txId: string) => void;
  onSaveApp: (app: UserApp) => void;
  onDeleteApp: (appId: string) => void;
  onSetDefaultSavingsApp: (appId: string) => void;
  onSaveCategory: (cat: UserCategory) => void;
  onSaveFriend: (friend: UserFriend) => void;
  onOpenCardsModal: (focusCardId?: string | null) => void;
  onScrollToTop?: () => void;
  initialFocusCardId?: string | null;
  onConsumeInitialFocusCard?: () => void;
}

type FocusTarget =
  | { kind: 'bank'; id: string }
  | { kind: 'card'; id: string };

type QuickActionMode = 'inflow' | 'outflow' | null;

interface UnifiedHistoryRow {
  id: string;
  origin: 'cashflow' | 'legacy';
  date: string;
  description: string;
  subtitle: string;
  signedDelta: number;
  isCreditLike: boolean;
  isAdjustment: boolean;
  isFuture: boolean;
  isLockedAutomation: boolean;
  isLoanInflow?: boolean;
  businessName?: string;
  createdAt: number;
}

const BANK_INFLOW_CATEGORIES = ['Deposit', 'Transfer In', 'Interest', 'Cash In'] as const;
const BANK_OUTFLOW_CATEGORIES = ['Withdrawal', 'Transfer Out', 'Payment', 'Bank Fee'] as const;

function roundPeso(val: number): number {
  return Math.round(val * 100) / 100;
}

function makeFinanceEntryId(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

export const FinanceWorkspace: React.FC<FinanceWorkspaceProps> = ({
  state,
  todayKey,
  hiddenIds,
  currentOnHandBalance,
  futureSavingsBalance,
  onSaveTransaction,
  onSaveLoan,
  onEditTransaction,
  onDeleteTransaction,
  onSaveFinanceTransactions,
  onDeleteFinanceTransaction,
  onSaveCreditCardCharge,
  onSaveCreditCardPayment,
  onTogglePaymentCashflowSync,
  onSyncChargeToCashflow,
  onToggleCardsCashflowSync,
  onToggleCardCashflowSync,
  onToggleFinanceTransactionHidden,
  onSaveApp,
  onDeleteApp,
  onSetDefaultSavingsApp,
  onSaveCategory,
  onSaveFriend,
  onOpenCardsModal,
  onScrollToTop,
  initialFocusCardId = null,
  onConsumeInitialFocusCard,
}) => {
  const apps = state.apps ?? [];
  const categories = state.categories ?? [];
  const friends = state.friends ?? [];
  const cards = state.cards ?? [];
  const transactions = state.transactions ?? [];
  const financeTransactions = state.financeTransactions ?? [];
  const cardsCashflowSyncEnabled = state.cardsCashflowSyncEnabled !== false;

  const savingsBanks = useMemo(() => apps.filter((a) => a.kind === 'savings'), [apps]);
  const creditCards = useMemo(() => cards.filter((c) => c.kind === 'credit'), [cards]);

  // Resolve active Default savings bank: explicit selection -> first savings bank
  const defaultSavingsBank = useMemo(() => {
    if (savingsBanks.length === 0) return null;
    if (state.defaultSavingsAppId) {
      const explicit = savingsBanks.find((b) => b.id === state.defaultSavingsAppId);
      if (explicit) return explicit;
    }
    return savingsBanks[0] ?? null;
  }, [savingsBanks, state.defaultSavingsAppId]);

  // Pin active Default bank first in the Banks / Savings overview grid
  const orderedSavingsBanks = useMemo(() => {
    if (!defaultSavingsBank) return savingsBanks;
    return [
      defaultSavingsBank,
      ...savingsBanks.filter((b) => b.id !== defaultSavingsBank.id),
    ];
  }, [savingsBanks, defaultSavingsBank]);

  // Add / Edit Bank modal
  const [bankModalOpen, setBankModalOpen] = useState(false);
  const [editingBankApp, setEditingBankApp] = useState<UserApp | null>(null);

  // Friends Borrow Money & Quick Add Friend modals
  const [borrowFriend, setBorrowFriend] = useState<UserFriend | null>(null);
  const [addFriendModalOpen, setAddFriendModalOpen] = useState(false);

  // Top-of-screen Focus View state
  const [focusTarget, setFocusTarget] = useState<FocusTarget | null>(null);
  const [flashKey, setFlashKey] = useState<number>(0);
  const [activeDeckIndex, setActiveDeckIndex] = useState<number>(0);

  useEffect(() => {
    if (!initialFocusCardId) return;
    if (cards.some((c) => c.id === initialFocusCardId)) {
      setFocusTarget({ kind: 'card', id: initialFocusCardId });
      setFlashKey((prev) => prev + 1);
      onScrollToTop?.();
    }
    onConsumeInitialFocusCard?.();
  }, [initialFocusCardId, cards, onConsumeInitialFocusCard, onScrollToTop]);

  // Quick Inflow / Outflow composer state (Banks & Debit Cards)
  const [quickMode, setQuickMode] = useState<QuickActionMode>(null);
  const [entryCategory, setEntryCategory] = useState<string>(BANK_INFLOW_CATEGORIES[0]);
  const [entryAmountStr, setEntryAmountStr] = useState('');
  const [entryDate, setEntryDate] = useState(todayKey);
  const [entryNote, setEntryNote] = useState('');
  const [entryError, setEntryError] = useState<string | null>(null);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);
  const amountInputRef = useRef<HTMLInputElement | null>(null);

  // Inline Direct Balance Edit state
  const [editingBalance, setEditingBalance] = useState(false);
  const [targetBalanceStr, setTargetBalanceStr] = useState('');
  const [balanceNoteStr, setBalanceNoteStr] = useState('');
  const [balanceError, setBalanceError] = useState<string | null>(null);

  // Default bank history scope toggle (bank-tagged rows vs All Cashflow rows driving savings)
  const [defaultHistoryScope, setDefaultHistoryScope] = useState<'tagged' | 'all'>('tagged');

  // Confirm delete history item
  const [pendingDeleteItem, setPendingDeleteItem] = useState<{
    row: UnifiedHistoryRow;
    accountName: string;
  } | null>(null);

  // Clear notice after brief confirmation
  useEffect(() => {
    if (!syncNotice) return;
    const timer = window.setTimeout(() => setSyncNotice(null), 2800);
    return () => window.clearTimeout(timer);
  }, [syncNotice]);

  // Auto-focus amount input whenever Quick Action composer opens
  useEffect(() => {
    if (!quickMode) return;
    const timer = window.setTimeout(() => {
      amountInputRef.current?.focus();
    }, 80);
    return () => window.clearTimeout(timer);
  }, [quickMode]);

  // Resolve Debit Card <-> Bank linkages
  const debitLinkMap = useMemo(() => {
    const cardToBank = new Map<string, UserApp | undefined>();
    const bankToDebitCards = new Map<string, UserCard[]>();

    for (const card of cards) {
      if (card.kind !== 'debit') continue;
      const preset = getCardPreset(card.presetId);
      const linked = preset
        ? findMatchingAppForPreset(preset, apps, card.linkedAppId)
        : card.linkedAppId
          ? apps.find((a) => a.id === card.linkedAppId && a.kind === 'savings')
          : undefined;
      cardToBank.set(card.id, linked);
      if (linked) {
        const list = bankToDebitCards.get(linked.id) ?? [];
        list.push(card);
        bankToDebitCards.set(linked.id, list);
      }
    }

    return { cardToBank, bankToDebitCards };
  }, [cards, apps]);

  // Visible non-hidden Cashflow transactions
  const visibleCashflowTxs = useMemo(
    () => transactions.filter((tx) => !tx.hidden && !hiddenIds.has(tx.id)),
    [transactions, hiddenIds]
  );

  // Compute bank metrics:
  // - Default savings bank: synced directly to main Cashflow Current & Future Savings (+ Finance paired CC payments)
  // - Non-default savings banks: live balance auto-netting all Cashflow inflows & outflows tagged to that bank
  //   plus any non-duplicated manual Finance adjustments/entries (zero double-counting)
  const bankMetricsMap = useMemo(() => {
    const map = new Map<
      string,
      {
        isDefault: boolean;
        currentBalance: number;
        futureBalance: number;
        hasFutureEntries: boolean;
        taggedTxCount: number;
        history: UnifiedHistoryRow[];
      }
    >();

    const financeTxById = new Map(financeTransactions.map((ft) => [ft.id, ft]));
    const visibleCashflowIdSet = new Set(visibleCashflowTxs.map((tx) => tx.id));

    for (const bank of savingsBanks) {
      const isDefault = Boolean(defaultSavingsBank && bank.id === defaultSavingsBank.id);
      const linkedDebitIds = new Set(
        (debitLinkMap.bankToDebitCards.get(bank.id) ?? []).map((c) => c.id)
      );

      let currentManualSum = 0;
      let futureManualDelta = 0;
      let defaultPairedCreditDelta = 0;
      let hasFutureEntries = false;
      const history: UnifiedHistoryRow[] = [];

      if (isDefault) {
        for (const tx of visibleCashflowTxs) {
          if (tx.isCardCreditCharge || tx.isCreditDisplayOnly) continue;
          const matchesBank =
            (tx.sourceKind === 'app' && tx.sourceId === bank.id) ||
            tx.paymentMethodAppId === bank.id ||
            (tx.type === 'inflow' && tx.loanDepositBankId === bank.id);
          const matchesDebitCard = Boolean(tx.cardId && linkedDebitIds.has(tx.cardId));
          if (!matchesBank && !matchesDebitCard) continue;

          const signedDelta = tx.type === 'inflow' ? tx.amount : -tx.amount;
          const isFuture = tx.date > todayKey;

          history.push({
            id: tx.id,
            origin: 'cashflow',
            date: tx.date,
            description: tx.description,
            subtitle: isFuture
              ? 'Cashflow · Scheduled'
              : tx.cardPaymentForCardId
                ? 'Cashflow · Card Payment'
                : 'Cashflow',
            signedDelta,
            isCreditLike: tx.type === 'inflow',
            isAdjustment: false,
            isFuture,
            isLockedAutomation: Boolean(tx.automationId),
            isLoanInflow: Boolean(tx.isLoan && tx.type === 'inflow'),
            ...(tx.businessLoanId ? { businessName: 'Loan Business' } : {}),
            createdAt: tx.createdAt,
          });
        }

        for (const ft of financeTransactions) {
          if (ft.bankAppId !== bank.id || !ft.pairedEntryId) continue;
          if (ft.hidden) continue;
          const partner = financeTxById.get(ft.pairedEntryId);
          // Skip paired entries already mirrored into main Cashflow
          if (partner?.linkedCashflowTxId || partner?.cashLoanInflowTxId || ft.linkedCashflowTxId) {
            continue;
          }
          defaultPairedCreditDelta = roundPeso(defaultPairedCreditDelta + ft.delta);
          history.push({
            id: ft.id,
            origin: 'legacy',
            date: ft.date,
            description: ft.note ? `${ft.category} · ${ft.note}` : ft.category,
            subtitle: 'Finance · Card Payment',
            signedDelta: ft.delta,
            isCreditLike: ft.delta >= 0,
            isAdjustment: ft.type === 'adjustment',
            isFuture: ft.date > todayKey,
            isLockedAutomation: false,
            ...(ft.businessLoanId ? { businessName: 'Loan Business' } : {}),
            createdAt: ft.createdAt,
          });
        }
      } else {
        // 1. Auto-net all visible Cashflow inflows & outflows tagged/routed to this bank
        const syncedCashflowIdsForBank = new Set<string>();
        for (const tx of visibleCashflowTxs) {
          if (tx.isCardCreditCharge || tx.isCreditDisplayOnly) continue;
          const matchesBank =
            (tx.sourceKind === 'app' && tx.sourceId === bank.id) ||
            tx.paymentMethodAppId === bank.id ||
            (tx.type === 'inflow' && tx.loanDepositBankId === bank.id);
          const matchesDebitCard = Boolean(tx.cardId && linkedDebitIds.has(tx.cardId));
          if (!matchesBank && !matchesDebitCard) continue;

          syncedCashflowIdsForBank.add(tx.id);
          const signedDelta = tx.type === 'inflow' ? tx.amount : -tx.amount;
          const isFuture = tx.date > todayKey;
          if (isFuture) {
            futureManualDelta = roundPeso(futureManualDelta + signedDelta);
            hasFutureEntries = true;
          } else {
            currentManualSum = roundPeso(currentManualSum + signedDelta);
          }

          history.push({
            id: tx.id,
            origin: 'cashflow',
            date: tx.date,
            description: tx.description,
            subtitle: isFuture
              ? 'Cashflow · Scheduled'
              : tx.isLoan && tx.type === 'inflow'
                ? 'Cashflow · Cash Loan'
                : tx.cardPaymentForCardId
                  ? 'Cashflow · Card Payment'
                  : 'Cashflow',
            signedDelta,
            isCreditLike: tx.type === 'inflow',
            isAdjustment: false,
            isFuture,
            isLockedAutomation: Boolean(tx.automationId),
            isLoanInflow: Boolean(tx.isLoan && tx.type === 'inflow'),
            ...(tx.businessLoanId ? { businessName: 'Loan Business' } : {}),
            createdAt: tx.createdAt,
          });
        }

        // 2. Include manual Finance entries / balance adjustments, deduplicating any paired Cashflow rows
        for (const ft of financeTransactions) {
          if (ft.bankAppId !== bank.id) continue;
          if (ft.hidden) continue;
          if (ft.linkedCashflowTxId && syncedCashflowIdsForBank.has(ft.linkedCashflowTxId)) {
            continue;
          }
          if (ft.pairedEntryId) {
            const partner = financeTxById.get(ft.pairedEntryId);
            if (
              (partner?.cashLoanInflowTxId &&
                syncedCashflowIdsForBank.has(partner.cashLoanInflowTxId)) ||
              (partner?.linkedCashflowTxId &&
                syncedCashflowIdsForBank.has(partner.linkedCashflowTxId)) ||
              (partner?.linkedCashflowTxId && visibleCashflowIdSet.has(partner.linkedCashflowTxId))
            ) {
              continue;
            }
          }
          const isFuture = ft.date > todayKey;
          if (isFuture) {
            futureManualDelta = roundPeso(futureManualDelta + ft.delta);
            hasFutureEntries = true;
          } else {
            currentManualSum = roundPeso(currentManualSum + ft.delta);
          }
          history.push({
            id: ft.id,
            origin: 'legacy',
            date: ft.date,
            description: ft.note ? `${ft.category} · ${ft.note}` : ft.category,
            subtitle: ft.isCashLoan || ft.category === 'Cash Loan'
              ? 'Finance · Cash Loan'
              : ft.pairedEntryId
                ? 'Finance · Card Payment'
                : ft.type === 'adjustment'
                  ? 'Manual Balance Edit'
                  : isFuture
                    ? 'Finance · Scheduled'
                    : 'Finance Entry',
            signedDelta: ft.delta,
            isCreditLike: ft.delta >= 0,
            isAdjustment: ft.type === 'adjustment',
            isFuture,
            isLockedAutomation: false,
            isLoanInflow: Boolean(ft.isCashLoan && ft.delta >= 0),
            ...(ft.businessLoanId ? { businessName: 'Loan Business' } : {}),
            createdAt: ft.createdAt,
          });
        }
      }

      history.sort((a, b) => {
        if (a.date !== b.date) return b.date.localeCompare(a.date);
        return b.createdAt - a.createdAt;
      });

      const currentBalance = isDefault
        ? roundPeso(currentOnHandBalance + defaultPairedCreditDelta)
        : roundPeso(currentManualSum);
      const futureBalance = isDefault
        ? roundPeso(futureSavingsBalance + defaultPairedCreditDelta)
        : roundPeso(currentManualSum + futureManualDelta);

      map.set(bank.id, {
        isDefault,
        currentBalance,
        futureBalance,
        hasFutureEntries: isDefault
          ? Math.abs(futureBalance - currentBalance) >= 0.005
          : hasFutureEntries,
        taggedTxCount: history.length,
        history,
      });
    }

    return map;
  }, [
    savingsBanks,
    defaultSavingsBank,
    debitLinkMap,
    visibleCashflowTxs,
    financeTransactions,
    todayKey,
    currentOnHandBalance,
    futureSavingsBalance,
  ]);

  // All savings banks (including ₱0 balance) available as Cash Loan deposit destinations
  const allSavingsBanks = useMemo<FundedBankOption[]>(() => {
    return orderedSavingsBanks.map((bank) => ({
      bank,
      currentBalance: bankMetricsMap.get(bank.id)?.currentBalance ?? 0,
    }));
  }, [orderedSavingsBanks, bankMetricsMap]);

  // Funded savings banks (currentBalance > 0) available as Mode of Payment for Credit Card payments
  const fundedBanks = useMemo<FundedBankOption[]>(() => {
    return allSavingsBanks.filter((item) => item.currentBalance > 0);
  }, [allSavingsBanks]);

  // All Cashflow rows + any paired Finance CC payments on the default bank (for Default bank's "All Cashflow" tab)
  const allCashflowHistory = useMemo<UnifiedHistoryRow[]>(() => {
    const rows: UnifiedHistoryRow[] = visibleCashflowTxs
      .filter((tx) => !tx.isCardCreditCharge && !tx.isCreditDisplayOnly)
      .map((tx) => {
        const signedDelta = tx.type === 'inflow' ? tx.amount : -tx.amount;
        const isFuture = tx.date > todayKey;
        return {
          id: tx.id,
          origin: 'cashflow' as const,
          date: tx.date,
          description: tx.description,
          subtitle: isFuture
            ? 'Cashflow · Scheduled'
            : tx.cardPaymentForCardId
              ? 'Cashflow · Card Payment'
              : 'Cashflow',
          signedDelta,
          isCreditLike: tx.type === 'inflow',
          isAdjustment: false,
          isFuture,
          isLockedAutomation: Boolean(tx.automationId),
          isLoanInflow: Boolean(tx.isLoan && tx.type === 'inflow'),
          ...(tx.businessLoanId ? { businessName: 'Loan Business' } : {}),
          createdAt: tx.createdAt,
        };
      });

    if (defaultSavingsBank) {
      const financeTxById = new Map(financeTransactions.map((ft) => [ft.id, ft]));
      for (const ft of financeTransactions) {
        if (ft.bankAppId !== defaultSavingsBank.id || !ft.pairedEntryId) continue;
        if (ft.hidden) continue;
        const partner = financeTxById.get(ft.pairedEntryId);
        if (partner?.linkedCashflowTxId) continue;
        rows.push({
          id: ft.id,
          origin: 'legacy',
          date: ft.date,
          description: ft.note ? `${ft.category} · ${ft.note}` : ft.category,
          subtitle: 'Finance · Card Payment',
          signedDelta: ft.delta,
          isCreditLike: ft.delta >= 0,
          isAdjustment: ft.type === 'adjustment',
          isFuture: ft.date > todayKey,
          isLockedAutomation: false,
          ...(ft.businessLoanId ? { businessName: 'Loan Business' } : {}),
          createdAt: ft.createdAt,
        });
      }
    }

    rows.sort((a, b) => {
      if (a.date !== b.date) return b.date.localeCompare(a.date);
      return b.createdAt - a.createdAt;
    });

    return rows;
  }, [visibleCashflowTxs, financeTransactions, defaultSavingsBank, todayKey]);

  // Credit Card metrics strictly isolated inside Finance (zero main Cashflow reads or writes)
  const isolatedCreditMetricsMap = useMemo(() => {
    const map = new Map<string, IsolatedCreditCardMetrics>();
    for (const card of cards) {
      if (card.kind !== 'credit') continue;
      map.set(card.id, computeIsolatedCreditCardMetrics(card, financeTransactions, todayKey));
    }
    return map;
  }, [cards, financeTransactions, todayKey]);

  // Top Liquidity Summary totals
  const liquiditySummary = useMemo(() => {
    let totalAvailableCredit = 0;
    let totalBillsDue = 0;
    let totalUnbilled = 0;
    let creditCardCount = 0;

    for (const metrics of isolatedCreditMetricsMap.values()) {
      creditCardCount += 1;
      totalAvailableCredit += metrics.availableCredit;
      totalBillsDue += metrics.billedStatementBalance;
      totalUnbilled += metrics.unbilledCycleBalance;
    }

    let otherManualBanksTotal = 0;
    for (const bank of savingsBanks) {
      if (!defaultSavingsBank || bank.id !== defaultSavingsBank.id) {
        otherManualBanksTotal = roundPeso(
          otherManualBanksTotal + (bankMetricsMap.get(bank.id)?.currentBalance ?? 0)
        );
      }
    }

    const defaultMetrics = defaultSavingsBank
      ? bankMetricsMap.get(defaultSavingsBank.id)
      : undefined;
    const primaryCurrentSavings = defaultSavingsBank
      ? roundPeso(defaultMetrics?.currentBalance ?? currentOnHandBalance)
      : roundPeso(currentOnHandBalance);
    const futureSavings = defaultSavingsBank
      ? roundPeso(defaultMetrics?.futureBalance ?? futureSavingsBalance)
      : roundPeso(futureSavingsBalance);

    return {
      primaryCurrentSavings,
      futureSavings,
      otherManualBanksTotal,
      totalAvailableCredit: roundPeso(totalAvailableCredit),
      totalBillsDue: roundPeso(totalBillsDue),
      totalUnbilled: roundPeso(totalUnbilled),
      creditCardCount,
    };
  }, [
    isolatedCreditMetricsMap,
    savingsBanks,
    bankMetricsMap,
    defaultSavingsBank,
    currentOnHandBalance,
    futureSavingsBalance,
  ]);

  // Resolve currently focused Bank or Card
  const focusedBank =
    focusTarget?.kind === 'bank'
      ? savingsBanks.find((b) => b.id === focusTarget.id) ?? null
      : null;

  const focusedCard =
    focusTarget?.kind === 'card'
      ? cards.find((c) => c.id === focusTarget.id) ?? null
      : null;

  // Clear focus cleanly if the underlying bank/card was deleted
  useEffect(() => {
    if (focusTarget?.kind === 'bank' && !focusedBank) {
      setFocusTarget(null);
    } else if (focusTarget?.kind === 'card' && !focusedCard) {
      setFocusTarget(null);
    }
  }, [focusTarget, focusedBank, focusedCard]);

  const handleSelectFocus = (target: FocusTarget) => {
    setFocusTarget(target);
    setFlashKey((n) => n + 1);
    setQuickMode(null);
    setEditingBalance(false);
    setEntryAmountStr('');
    setEntryNote('');
    setEntryDate(todayKey);
    setEntryError(null);
    setBalanceError(null);
    setDefaultHistoryScope('tagged');
    onScrollToTop?.();
  };

  const handleToggleDefaultBank = (bank: UserApp, currentlyDefault: boolean) => {
    if (currentlyDefault) {
      setSyncNotice('Turn on Set as Default in another savings account to switch.');
      return;
    }
    onSetDefaultSavingsApp(bank.id);
    setDefaultHistoryScope('tagged');
    setQuickMode(null);
    setEditingBalance(false);
    setSyncNotice(`${bank.name} is now your Default savings account.`);
  };

  const handleOpenQuickMode = (mode: 'inflow' | 'outflow') => {
    if (quickMode === mode) {
      setQuickMode(null);
      setEntryError(null);
      return;
    }
    setEditingBalance(false);
    setQuickMode(mode);
    setEntryAmountStr('');
    setEntryNote('');
    setEntryDate(todayKey);
    setEntryError(null);
    setEntryCategory(
      mode === 'inflow' ? BANK_INFLOW_CATEGORIES[0] : BANK_OUTFLOW_CATEGORIES[0]
    );
  };

  // Resolve bank context for either a focused Bank or a focused Debit Card
  const resolvedFocusBank: UserApp | null = useMemo(() => {
    if (focusedBank) return focusedBank;
    if (focusedCard?.kind === 'debit') {
      return debitLinkMap.cardToBank.get(focusedCard.id) ?? null;
    }
    return null;
  }, [focusedBank, focusedCard, debitLinkMap]);

  const resolvedFocusBankMetrics = resolvedFocusBank
    ? bankMetricsMap.get(resolvedFocusBank.id) ?? null
    : null;

  const resolvedFocusCreditMetrics =
    focusedCard?.kind === 'credit' ? isolatedCreditMetricsMap.get(focusedCard.id) ?? null : null;

  const isFocusedAccountCashflowSynced = Boolean(resolvedFocusBankMetrics?.isDefault);

  const handleStartEditBalance = () => {
    if (!resolvedFocusBankMetrics) return;
    setQuickMode(null);
    setTargetBalanceStr(String(resolvedFocusBankMetrics.currentBalance));
    setBalanceNoteStr('');
    setBalanceError(null);
    setEditingBalance(true);
  };

  const handleSaveDirectBalance = (e: React.FormEvent) => {
    e.preventDefault();
    if (!resolvedFocusBank || !resolvedFocusBankMetrics) return;

    const parsed = parseNumericInput(targetBalanceStr);
    if (parsed === null || !Number.isFinite(parsed)) {
      setBalanceError('Enter a valid balance amount.');
      return;
    }

    const delta = roundPeso(parsed - resolvedFocusBankMetrics.currentBalance);
    if (Math.abs(delta) < 0.005) {
      setBalanceError('Balance already matches this amount.');
      return;
    }

    const note = balanceNoteStr.trim();

    if (resolvedFocusBankMetrics.isDefault) {
      const description = note
        ? `${resolvedFocusBank.name} Adjustment · ${note}`
        : `${resolvedFocusBank.name} Balance Adjustment`;

      onSaveTransaction({
        date: todayKey,
        description: description.slice(0, 300),
        type: delta >= 0 ? 'inflow' : 'outflow',
        amount: Math.abs(delta),
        status: 'confirmed',
        sourceKind: 'app',
        sourceId: resolvedFocusBank.id,
        ...(focusedCard?.kind === 'debit' ? { cardId: focusedCard.id } : {}),
      });
      setSyncNotice(`Updated ${resolvedFocusBank.name} balance & mirrored to Cashflow.`);
    } else {
      const entry: FinanceBankTransaction = {
        id: makeFinanceEntryId('fin_adj'),
        bankAppId: resolvedFocusBank.id,
        date: todayKey,
        type: 'adjustment',
        category: 'Balance Adjustment',
        amount: Math.abs(delta),
        delta,
        ...(note ? { note: note.slice(0, 300) } : {}),
        createdAt: Date.now(),
      };
      onSaveFinanceTransactions([entry]);
      setSyncNotice(`Updated ${resolvedFocusBank.name} manual balance (Finance only).`);
    }

    setEditingBalance(false);
    setBalanceNoteStr('');
    setBalanceError(null);
  };

  const handleSubmitQuickEntry = (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickMode || focusedCard?.kind === 'credit') return;

    const parsedAmount = parseNumericInput(entryAmountStr);
    if (parsedAmount === null || parsedAmount <= 0) {
      setEntryError('Enter an amount greater than 0.');
      return;
    }
    if (!isValidDateKey(entryDate)) {
      setEntryError('Choose a valid date.');
      return;
    }

    const amount = roundPeso(parsedAmount);
    const trimmedNote = entryNote.trim();
    const status: TransactionStatus = entryDate <= todayKey ? 'confirmed' : 'pending';

    // Case A: Savings Bank or Linked Debit Card focused
    if (resolvedFocusBank && resolvedFocusBankMetrics) {
      if (resolvedFocusBankMetrics.isDefault) {
        const desc = trimmedNote || `${resolvedFocusBank.name} · ${entryCategory}`;
        onSaveTransaction({
          date: entryDate,
          description: desc.slice(0, 300),
          type: quickMode,
          amount,
          status,
          sourceKind: 'app',
          sourceId: resolvedFocusBank.id,
          ...(focusedCard?.kind === 'debit' ? { cardId: focusedCard.id } : {}),
        });
        setSyncNotice(
          `Tagged ${quickMode === 'inflow' ? 'inflow' : 'outflow'} to ${resolvedFocusBank.name} & synced to Cashflow.`
        );
      } else {
        const signedDelta = quickMode === 'inflow' ? amount : -amount;
        const entry: FinanceBankTransaction = {
          id: makeFinanceEntryId('fin_tx'),
          bankAppId: resolvedFocusBank.id,
          date: entryDate,
          type: quickMode,
          category: entryCategory.slice(0, 60),
          amount,
          delta: signedDelta,
          ...(trimmedNote ? { note: trimmedNote.slice(0, 300) } : {}),
          createdAt: Date.now(),
        };
        onSaveFinanceTransactions([entry]);
        setSyncNotice(
          `Saved ${quickMode === 'inflow' ? 'inflow' : 'outflow'} to ${resolvedFocusBank.name} (Finance only).`
        );
      }

      setEntryAmountStr('');
      setEntryNote('');
      setEntryError(null);
      setQuickMode(null);
      return;
    }

    // Case B: Unlinked Debit Card fallback
    if (focusedCard?.kind === 'debit') {
      const desc = trimmedNote || `${focusedCard.name} · ${entryCategory}`;
      onSaveTransaction({
        date: entryDate,
        description: desc.slice(0, 300),
        type: quickMode,
        amount,
        status,
        cardId: focusedCard.id,
      });
      setSyncNotice(`Tagged ${focusedCard.name} entry & synced to Cashflow.`);
      setEntryAmountStr('');
      setEntryNote('');
      setEntryError(null);
      setQuickMode(null);
    }
  };

  // Determine active focused account metadata & isolated history (Banks & Debit Cards)
  const focusedAccountName =
    focusedCard?.name ?? focusedBank?.name ?? 'Account';

  const focusedHistoryRows: UnifiedHistoryRow[] = useMemo(() => {
    if (focusedCard?.kind === 'credit') {
      return [];
    }
    if (resolvedFocusBank && resolvedFocusBankMetrics) {
      if (resolvedFocusBankMetrics.isDefault && defaultHistoryScope === 'all') {
        return allCashflowHistory;
      }
      return resolvedFocusBankMetrics.history;
    }
    if (focusedCard?.kind === 'debit') {
      return visibleCashflowTxs
        .filter((tx) => tx.cardId === focusedCard.id && !tx.isCardCreditCharge && !tx.isCreditDisplayOnly)
        .map((tx) => ({
          id: tx.id,
          origin: 'cashflow' as const,
          date: tx.date,
          description: tx.description,
          subtitle: tx.date > todayKey ? 'Cashflow · Scheduled' : 'Cashflow',
          signedDelta: tx.type === 'inflow' ? tx.amount : -tx.amount,
          isCreditLike: tx.type === 'inflow',
          isAdjustment: false,
          isFuture: tx.date > todayKey,
          isLockedAutomation: Boolean(tx.automationId),
          isLoanInflow: Boolean(tx.isLoan && tx.type === 'inflow'),
          ...(tx.businessLoanId ? { businessName: 'Loan Business' } : {}),
          createdAt: tx.createdAt,
        }))
        .sort((a, b) => (a.date !== b.date ? b.date.localeCompare(a.date) : b.createdAt - a.createdAt));
    }
    return [];
  }, [
    focusedCard,
    resolvedFocusBank,
    resolvedFocusBankMetrics,
    defaultHistoryScope,
    allCashflowHistory,
    visibleCashflowTxs,
    todayKey,
  ]);

  const isFocusedMode = Boolean(focusedBank || focusedCard);

  return (
    <div className="space-y-5 pb-4">
      <AnimatePresence mode="wait">
        {isFocusedMode ? (
          /* ================= TOP-OF-SCREEN INTERACTIVE CARD FOCUS VIEW ================= */
          <motion.section
            key={`focus-${focusTarget?.kind}-${focusTarget?.id}-${flashKey}`}
            initial={{ opacity: 0, y: 16, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -10, scale: 0.98 }}
            transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
            aria-label={`${focusedAccountName} focus view`}
            className="space-y-4"
          >
            {/* Top Back & Manage Bar */}
            <div className="flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => {
                  setFocusTarget(null);
                  setQuickMode(null);
                  setEditingBalance(false);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[40px] rounded-xl bg-white/85 hover:bg-white border border-slate-200/80 text-xs font-semibold text-slate-700 hover:text-[#0284C7] shadow-2xs transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" />
                All Accounts
              </button>

              {focusedBank ? (
                <button
                  type="button"
                  onClick={() => {
                    setEditingBankApp(focusedBank);
                    setBankModalOpen(true);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[40px] rounded-xl bg-white/85 hover:bg-white border border-slate-200/80 text-xs font-semibold text-slate-600 hover:text-[#0284C7] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Edit2 className="w-3.5 h-3.5" />
                  Edit Bank
                </button>
              ) : focusedCard ? (
                <div className="flex items-center gap-2.5 shrink-0">
                  {(() => {
                    const cardSyncOn =
                      cardsCashflowSyncEnabled && focusedCard.cashflowSyncEnabled !== false;
                    return (
                      <button
                        type="button"
                        role="switch"
                        aria-checked={cardSyncOn}
                        aria-label={
                          cardSyncOn
                            ? `Pause ${focusedCard.name} Cashflow sync`
                            : `Activate ${focusedCard.name} Cashflow sync`
                        }
                        title={
                          cardSyncOn
                            ? `${focusedCard.name} Cashflow sync active — click to pause`
                            : `${focusedCard.name} Cashflow sync paused — click to re-sync`
                        }
                        onClick={() => onToggleCardCashflowSync(focusedCard.id, !cardSyncOn)}
                        className="group min-h-[40px] inline-flex items-center justify-center shrink-0 cursor-pointer focus-visible:outline-none"
                      >
                        <span
                          aria-hidden="true"
                          className={`relative inline-flex h-7 w-12 items-center rounded-full transition-colors duration-200 group-focus-visible:ring-2 group-focus-visible:ring-[#31b5ff]/50 group-focus-visible:ring-offset-2 ${
                            cardSyncOn ? 'bg-[#31b5ff]' : 'bg-slate-200'
                          }`}
                        >
                          <span
                            className={`inline-block h-5 w-5 rounded-full bg-white shadow-sm transition-transform duration-200 ${
                              cardSyncOn ? 'translate-x-6' : 'translate-x-1'
                            }`}
                          />
                        </span>
                      </button>
                    );
                  })()}
                  <button
                    type="button"
                    onClick={() => onOpenCardsModal(focusedCard.id)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[40px] rounded-xl bg-white/85 hover:bg-white border border-slate-200/80 text-xs font-semibold text-slate-600 hover:text-[#0284C7] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Edit2 className="w-3.5 h-3.5" />
                    Manage Card
                  </button>
                </div>
              ) : null}
            </div>

            {/* Prominent Top-of-Screen Glassmorphic Focused Card */}
            {focusedBank && resolvedFocusBankMetrics && (
              <motion.div
                initial={{ boxShadow: '0 0 0 4px rgba(49,181,255,0.34), 0 18px 44px rgba(49,181,255,0.22)' }}
                animate={{ boxShadow: '0 0 0 1px rgba(49,181,255,0.28), 0 14px 38px rgba(15,23,42,0.08)' }}
                transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
                className="rounded-3xl bg-white/90 backdrop-blur-md border border-[#31b5ff]/35 p-5 sm:p-6 space-y-4"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3.5 min-w-0">
                    <UserAppLogo app={focusedBank} sizeClass="w-12 h-12" textClass="text-sm" />
                    <div className="min-w-0">
                      <h1 className="font-display text-lg sm:text-xl font-bold text-slate-900 truncate">
                        {focusedBank.name}
                      </h1>
                      <p className="text-xs text-slate-500 truncate">
                        {resolvedFocusBankMetrics.isDefault
                          ? 'Default · Synced with Current & Future Savings'
                          : 'Manual Finance balance · Isolated from Cashflow'}
                        {(debitLinkMap.bankToDebitCards.get(focusedBank.id)?.length ?? 0) > 0 && (
                          <>
                            {' · '}
                            <span className="text-[#0284C7] font-medium">
                              {debitLinkMap.bankToDebitCards.get(focusedBank.id)![0].name}
                            </span>
                          </>
                        )}
                      </p>
                    </div>
                  </div>

                  {!editingBalance && (
                    <button
                      type="button"
                      onClick={handleStartEditBalance}
                      className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[38px] rounded-xl bg-[#F7FBFF] hover:bg-[#E0F4FF]/70 border border-slate-200/80 text-xs font-semibold text-slate-700 hover:text-[#0284C7] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <SlidersHorizontal className="w-3.5 h-3.5" />
                      Edit Balance
                    </button>
                  )}
                </div>

                {/* Set as Default Toggle Switch Row */}
                <div className="pt-3.5 border-t border-slate-200/75 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs sm:text-sm font-semibold text-slate-800">
                      Set as Default
                    </p>
                    <p
                      className={`text-[11px] truncate ${
                        resolvedFocusBankMetrics.isDefault
                          ? 'text-[#0284C7] font-medium'
                          : 'text-slate-500'
                      }`}
                    >
                      {resolvedFocusBankMetrics.isDefault
                        ? 'Active default · Synced with Cashflow Current & Future Savings'
                        : 'Sync Cashflow Current & Future Savings to this bank'}
                    </p>
                  </div>

                  <button
                    type="button"
                    role="switch"
                    aria-checked={resolvedFocusBankMetrics.isDefault}
                    aria-label={`Set ${focusedBank.name} as default savings account`}
                    onClick={() =>
                      handleToggleDefaultBank(focusedBank, resolvedFocusBankMetrics.isDefault)
                    }
                    className="group min-h-[44px] min-w-[52px] inline-flex items-center justify-end shrink-0 cursor-pointer focus-visible:outline-none"
                  >
                    <span
                      className={`relative inline-flex h-7 w-12 items-center rounded-full transition-colors duration-200 group-focus-visible:ring-2 group-focus-visible:ring-[#31b5ff]/50 group-focus-visible:ring-offset-2 ${
                        resolvedFocusBankMetrics.isDefault ? 'bg-[#31b5ff]' : 'bg-slate-200'
                      }`}
                    >
                      <span
                        className={`inline-block h-5 w-5 rounded-full bg-white shadow-sm transition-transform duration-200 ${
                          resolvedFocusBankMetrics.isDefault ? 'translate-x-6' : 'translate-x-1'
                        }`}
                      />
                    </span>
                  </button>
                </div>

                {/* Live Balance Hero (Default shows Current Savings + Future Savings side-by-side) */}
                {resolvedFocusBankMetrics.isDefault ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 divide-y sm:divide-y-0 sm:divide-x divide-slate-200/75 rounded-2xl bg-[#F7FBFF] border border-slate-200/70">
                    <div className="p-4">
                      <p className="text-xs font-medium text-slate-500">Current Savings</p>
                      <p
                        className={`mt-1 font-mono tabular-nums text-3xl font-bold tracking-tight ${
                          resolvedFocusBankMetrics.currentBalance < 0
                            ? 'text-[#ff0000]'
                            : 'text-[#0284C7]'
                        }`}
                      >
                        {formatPeso(resolvedFocusBankMetrics.currentBalance)}
                      </p>
                      <p className="mt-1 text-[11px] text-slate-400">Cashflow balance as of today</p>
                    </div>
                    <div className="p-4">
                      <p className="text-xs font-medium text-slate-500">Future Savings</p>
                      <p
                        className={`mt-1 font-mono tabular-nums text-3xl font-bold tracking-tight ${
                          resolvedFocusBankMetrics.futureBalance < 0
                            ? 'text-[#ff0000]'
                            : 'text-slate-900'
                        }`}
                      >
                        {formatPeso(resolvedFocusBankMetrics.futureBalance)}
                      </p>
                      <p className="mt-1 text-[11px] text-slate-400">
                        Projected after scheduled entries
                      </p>
                    </div>
                  </div>
                ) : (
                  <div className="rounded-2xl bg-[#F7FBFF] border border-slate-200/70 p-4 flex flex-wrap items-end justify-between gap-3">
                    <div>
                      <p className="text-xs font-medium text-slate-500">Manual Balance</p>
                      <p
                        className={`mt-1 font-mono tabular-nums text-3xl sm:text-4xl font-bold tracking-tight ${
                          resolvedFocusBankMetrics.currentBalance < 0
                            ? 'text-[#ff0000]'
                            : 'text-slate-900'
                        }`}
                      >
                        {formatPeso(resolvedFocusBankMetrics.currentBalance)}
                      </p>
                      <p className="mt-1 text-[11px] text-slate-400">
                        Tracked in Finance only · Cashflow tags ignored
                      </p>
                    </div>
                    {resolvedFocusBankMetrics.hasFutureEntries && (
                      <div className="text-right">
                        <p className="text-[11px] font-medium text-slate-500">Future Balance</p>
                        <p
                          className={`font-mono tabular-nums text-lg font-bold ${
                            resolvedFocusBankMetrics.futureBalance < 0
                              ? 'text-[#ff0000]'
                              : 'text-[#0284C7]'
                          }`}
                        >
                          {formatPeso(resolvedFocusBankMetrics.futureBalance)}
                        </p>
                      </div>
                    )}
                  </div>
                )}

                {/* Inline Direct Balance Edit Form */}
                {editingBalance && (
                  <form
                    onSubmit={handleSaveDirectBalance}
                    className="pt-3 border-t border-slate-200/80 space-y-3"
                  >
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                          New Current Balance (₱)
                        </label>
                        <input
                          type="text"
                          inputMode="decimal"
                          value={targetBalanceStr}
                          onChange={(e) => {
                            setTargetBalanceStr(e.target.value);
                            setBalanceError(null);
                          }}
                          placeholder="0.00"
                          className="w-full px-3 py-2.5 rounded-xl bg-white border border-slate-200 text-sm font-mono tabular-nums text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#31b5ff]/35 focus:border-[#31b5ff]"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                          Note (optional)
                        </label>
                        <input
                          type="text"
                          value={balanceNoteStr}
                          onChange={(e) => setBalanceNoteStr(e.target.value)}
                          placeholder="e.g., Bank balance sync"
                          maxLength={120}
                          className="w-full px-3 py-2.5 rounded-xl bg-white border border-slate-200 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#31b5ff]/35 focus:border-[#31b5ff]"
                        />
                      </div>
                    </div>

                    {balanceError && (
                      <p className="text-xs text-[#ff0000] flex items-center gap-1.5">
                        <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                        {balanceError}
                      </p>
                    )}

                    <div className="flex items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingBalance(false);
                          setBalanceError(null);
                        }}
                        className="px-3.5 py-2 min-h-[38px] rounded-xl text-xs font-semibold text-slate-500 hover:bg-slate-100 cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        className="px-4 py-2 min-h-[38px] rounded-xl bg-[#31b5ff] hover:bg-[#18A4F5] text-white text-xs font-semibold whitespace-nowrap cursor-pointer"
                      >
                        {resolvedFocusBankMetrics.isDefault
                          ? 'Save & Sync Balance'
                          : 'Save Manual Balance'}
                      </button>
                    </div>
                  </form>
                )}
              </motion.div>
            )}

            {/* Focused Debit Card */}
            {focusedCard?.kind === 'debit' && (() => {
              const isDefaultBank = resolvedFocusBankMetrics?.isDefault ?? false;
              const liveBalance = resolvedFocusBankMetrics?.currentBalance ?? 0;

              return (
                <div className="space-y-4">
                  {/* 3D Physical Debit Card */}
                  <div className="max-w-[400px] mx-auto w-full">
                    <RealisticCard3D
                      presetId={focusedCard.presetId}
                      name={focusedCard.name}
                      kind="debit"
                    />
                  </div>

                  {/* Clean Liquid Glass Debit Balance Card */}
                  <motion.div
                    initial={{ opacity: 0.9, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
                    className="rounded-[26px] lg-card p-5 sm:p-6 space-y-4"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#31b5ff]">
                          {isDefaultBank ? 'Current Savings' : 'Bank Balance'}
                        </p>
                        <p className="mt-1 font-mono tabular-nums text-3xl sm:text-4xl font-bold tracking-tight text-[#525866]">
                          {formatPeso(liveBalance)}
                        </p>
                        <p className="mt-1 text-xs text-[#808796] truncate">
                          {resolvedFocusBank
                            ? isDefaultBank
                              ? `Synced with ${resolvedFocusBank.name} · Default Cashflow`
                              : `Synced with ${resolvedFocusBank.name} · Manual Finance`
                            : 'Debit Card · Cashflow'}
                        </p>
                      </div>

                      <div className="flex flex-col items-end gap-2 shrink-0">
                        {resolvedFocusBank && !editingBalance && (
                          <button
                            type="button"
                            onClick={handleStartEditBalance}
                            className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[36px] rounded-xl lg-btn-secondary text-xs font-semibold whitespace-nowrap cursor-pointer"
                          >
                            <SlidersHorizontal className="w-3.5 h-3.5" />
                            Edit Balance
                          </button>
                        )}
                        {isDefaultBank && resolvedFocusBankMetrics && (
                          <div className="text-right">
                            <p className="text-[11px] text-[#808796]">Future Savings</p>
                            <p className="font-mono tabular-nums text-base sm:text-lg font-bold text-[#31b5ff]">
                              {formatPeso(resolvedFocusBankMetrics.futureBalance)}
                            </p>
                          </div>
                        )}
                      </div>
                    </div>

                  {editingBalance && (
                    <form
                      onSubmit={handleSaveDirectBalance}
                      className="rounded-2xl bg-white text-slate-900 p-4 space-y-3"
                    >
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                            New Balance (₱)
                          </label>
                          <input
                            type="text"
                            inputMode="decimal"
                            value={targetBalanceStr}
                            onChange={(e) => {
                              setTargetBalanceStr(e.target.value);
                              setBalanceError(null);
                            }}
                            className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-sm font-mono tabular-nums text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#31b5ff]/35"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                            Note (optional)
                          </label>
                          <input
                            type="text"
                            value={balanceNoteStr}
                            onChange={(e) => setBalanceNoteStr(e.target.value)}
                            placeholder="e.g., Balance reconciliation"
                            maxLength={120}
                            className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#31b5ff]/35"
                          />
                        </div>
                      </div>

                      {balanceError && (
                        <p className="text-xs text-[#ff0000] flex items-center gap-1.5">
                          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                          {balanceError}
                        </p>
                      )}

                      <div className="flex items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setEditingBalance(false)}
                          className="px-3 py-2 rounded-xl text-xs font-semibold text-slate-500 hover:bg-slate-100 cursor-pointer"
                        >
                          Cancel
                        </button>
                        <button
                          type="submit"
                          className="px-4 py-2 rounded-xl bg-[#31b5ff] hover:bg-[#18A4F5] text-white text-xs font-semibold cursor-pointer"
                        >
                          {isDefaultBank ? 'Save & Sync' : 'Save Balance'}
                        </button>
                      </div>
                    </form>
                  )}
                  </motion.div>
                </div>
              );
            })()}

            {/* Focused Credit Card — Due-Date Cashflow Mirroring & Card Cashflow */}
            {focusedCard?.kind === 'credit' && resolvedFocusCreditMetrics ? (
              <FinanceCreditCardView
                card={focusedCard}
                metrics={resolvedFocusCreditMetrics}
                todayKey={todayKey}
                cashflowTransactions={transactions}
                hiddenIds={hiddenIds}
                apps={apps}
                categories={categories}
                friends={friends}
                fundedBanks={fundedBanks}
                allSavingsBanks={allSavingsBanks}
                defaultSavingsAppId={defaultSavingsBank?.id}
                onSaveCreditCardCharge={onSaveCreditCardCharge}
                onSaveCreditCardPayment={onSaveCreditCardPayment}
                onTogglePaymentCashflowSync={onTogglePaymentCashflowSync}
                onSyncChargeToCashflow={onSyncChargeToCashflow}
                onToggleFinanceTransactionHidden={onToggleFinanceTransactionHidden}
                onDeleteFinanceTransaction={onDeleteFinanceTransaction}
                onSaveApp={onSaveApp}
                onSaveCategory={onSaveCategory}
                onSaveFriend={onSaveFriend}
              />
            ) : (
              <>
                {/* Quick Action Buttons Directly Below Focused Bank / Debit Card (+ Inflow / - Outflow) */}
                <div className="grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => handleOpenQuickMode('inflow')}
                    className={`min-h-[48px] px-4 py-3 rounded-2xl font-semibold text-sm flex items-center justify-center gap-2 transition-all whitespace-nowrap cursor-pointer ${
                      quickMode === 'inflow'
                        ? 'bg-[#0284C7] text-white ring-4 ring-[#31b5ff]/30 shadow-md shadow-[#31b5ff]/25'
                        : 'bg-[#31b5ff] hover:bg-[#18A4F5] text-white shadow-sm shadow-[#31b5ff]/20 active:scale-[0.99]'
                    }`}
                  >
                    <Plus className="w-4 h-4" strokeWidth={2.6} />
                    <span>Inflow</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleOpenQuickMode('outflow')}
                    className={`min-h-[48px] px-4 py-3 rounded-2xl font-semibold text-sm flex items-center justify-center gap-2 transition-all whitespace-nowrap cursor-pointer ${
                      quickMode === 'outflow'
                        ? 'bg-red-700 text-white ring-4 ring-[#ff0000]/25 shadow-md shadow-[#ff0000]/20'
                        : 'bg-[#ff0000] hover:bg-red-600 text-white shadow-sm shadow-[#ff0000]/20 active:scale-[0.99]'
                    }`}
                  >
                    <Minus className="w-4 h-4" strokeWidth={2.6} />
                    <span>Outflow</span>
                  </button>
                </div>

                {/* Brief Sync Confirmation Banner */}
                <AnimatePresence>
                  {syncNotice && (
                    <motion.div
                      initial={{ opacity: 0, y: -6 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -6 }}
                      transition={{ duration: 0.18 }}
                      className="rounded-2xl bg-[#E0F4FF]/90 border border-[#31b5ff]/30 px-4 py-2.5 text-xs font-semibold text-[#0369A1] flex items-center gap-2"
                    >
                      <Check className="w-4 h-4 text-[#0284C7] shrink-0" />
                      <span>{syncNotice}</span>
                    </motion.div>
                  )}
                </AnimatePresence>

                {/* Quick Inflow / Outflow Form (Auto-Tags & Mirrors Directly to Cashflow) */}
                <AnimatePresence>
                  {quickMode && (
                    <motion.form
                      initial={{ opacity: 0, y: -8 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -8 }}
                      transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                      onSubmit={handleSubmitQuickEntry}
                      className="rounded-3xl bg-white/95 backdrop-blur-md border border-slate-200/90 shadow-[0_10px_28px_rgba(15,23,42,0.06)] p-4 sm:p-5 space-y-3.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <p className="text-sm font-bold text-slate-900">
                            {quickMode === 'inflow'
                              ? `New ${focusedAccountName} Inflow`
                              : `New ${focusedAccountName} Outflow`}
                          </p>
                          <p className="text-[11px] text-slate-500">
                            {isFocusedAccountCashflowSynced
                              ? `Auto-tagged to ${focusedAccountName} · Mirrors directly to Cashflow`
                              : `Recorded strictly inside ${focusedAccountName} (Finance only)`}
                          </p>
                        </div>
                        <button
                          type="button"
                          aria-label="Close entry form"
                          onClick={() => setQuickMode(null)}
                          className="w-8 h-8 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 flex items-center justify-center cursor-pointer"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>

                      {/* Quick Category Buttons */}
                      <div className="grid grid-cols-4 gap-1.5">
                        {(quickMode === 'inflow'
                          ? BANK_INFLOW_CATEGORIES
                          : BANK_OUTFLOW_CATEGORIES
                        ).map((cat) => {
                          const active = entryCategory === cat;
                          return (
                            <button
                              key={cat}
                              type="button"
                              onClick={() => setEntryCategory(cat)}
                              className={`px-2 py-2 rounded-xl text-[11px] font-semibold border transition-colors whitespace-nowrap truncate cursor-pointer ${
                                active
                                  ? quickMode === 'inflow'
                                    ? 'bg-[#E0F4FF] border-[#31b5ff]/50 text-[#0284C7]'
                                    : 'bg-red-50 border-[#ff0000]/40 text-[#ff0000]'
                                  : 'bg-slate-50 border-slate-200/80 text-slate-600 hover:bg-slate-100'
                              }`}
                            >
                              {cat}
                            </button>
                          );
                        })}
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                            Amount (₱)
                          </label>
                          <input
                            ref={amountInputRef}
                            type="text"
                            inputMode="decimal"
                            value={entryAmountStr}
                            onChange={(e) => {
                              setEntryAmountStr(e.target.value);
                              setEntryError(null);
                            }}
                            placeholder="0.00"
                            className="w-full px-3 py-2.5 rounded-xl bg-slate-50/70 border border-slate-200 text-sm font-mono tabular-nums text-slate-900 focus:outline-none focus:bg-white focus:ring-2 focus:ring-[#31b5ff]/35 focus:border-[#31b5ff]"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                            Date
                          </label>
                          <input
                            type="date"
                            value={entryDate}
                            onChange={(e) => {
                              setEntryDate(e.target.value);
                              setEntryError(null);
                            }}
                            className="w-full px-3 py-2.5 rounded-xl bg-slate-50/70 border border-slate-200 text-sm text-slate-800 focus:outline-none focus:bg-white focus:ring-2 focus:ring-[#31b5ff]/35 focus:border-[#31b5ff]"
                          />
                        </div>
                      </div>

                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                          Description / Note (optional)
                        </label>
                        <input
                          type="text"
                          value={entryNote}
                          onChange={(e) => setEntryNote(e.target.value)}
                          placeholder={
                            quickMode === 'inflow'
                              ? 'e.g., Salary transfer, Interest, Refund'
                              : 'e.g., Groceries, Bill payment, Transfer'
                          }
                          maxLength={160}
                          className="w-full px-3 py-2.5 rounded-xl bg-slate-50/70 border border-slate-200 text-sm text-slate-800 focus:outline-none focus:bg-white focus:ring-2 focus:ring-[#31b5ff]/35 focus:border-[#31b5ff]"
                        />
                      </div>

                      {entryError && (
                        <p className="text-xs text-[#ff0000] flex items-center gap-1.5">
                          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                          {entryError}
                        </p>
                      )}

                      <div className="flex items-center justify-end gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => setQuickMode(null)}
                          className="px-4 py-2.5 min-h-[42px] rounded-xl text-xs font-semibold text-slate-500 hover:bg-slate-100 cursor-pointer"
                        >
                          Cancel
                        </button>
                        <button
                          type="submit"
                          className={`px-5 py-2.5 min-h-[42px] rounded-xl text-white text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                            quickMode === 'inflow'
                              ? 'bg-[#31b5ff] hover:bg-[#18A4F5]'
                              : 'bg-[#ff0000] hover:bg-red-600'
                          }`}
                        >
                          {isFocusedAccountCashflowSynced
                            ? `Save ${quickMode === 'inflow' ? 'Inflow' : 'Outflow'} to Cashflow`
                            : `Save ${quickMode === 'inflow' ? 'Inflow' : 'Outflow'}`}
                        </button>
                      </div>
                    </motion.form>
                  )}
                </AnimatePresence>

                {/* Dedicated Mini Cashflow Inside Focused Debit Card Window */}
                {focusedCard?.kind === 'debit' && (
                  <DebitCardMiniCashflow
                    cardName={focusedCard.name}
                    rows={focusedHistoryRows}
                    currentBalance={resolvedFocusBankMetrics?.currentBalance ?? 0}
                    todayKey={todayKey}
                  />
                )}

                {/* Isolated Account Transaction History Below Quick Actions */}
                <div className="space-y-3 pt-1">
                  <div className="flex flex-wrap items-center justify-between gap-2 px-1">
                    <div>
                      <h2 className="font-display text-sm font-bold text-slate-900">
                        {focusedAccountName} Transactions ({focusedHistoryRows.length})
                      </h2>
                      <p className="text-[11px] text-slate-500">
                        {isFocusedAccountCashflowSynced
                          ? 'Default bank · Synced with your main Cashflow ledger'
                          : 'Manual Finance log · Isolated from Cashflow tags'}
                      </p>
                    </div>

                    {resolvedFocusBankMetrics?.isDefault && resolvedFocusBank && (
                      <div className="inline-flex items-center p-0.5 rounded-xl bg-slate-200/70">
                        <button
                          type="button"
                          onClick={() => setDefaultHistoryScope('tagged')}
                          className={`px-3 py-1.5 rounded-lg text-[11px] font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                            defaultHistoryScope === 'tagged'
                              ? 'bg-white text-[#0284C7] shadow-2xs'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          {resolvedFocusBank.name} Tagged
                        </button>
                        <button
                          type="button"
                          onClick={() => setDefaultHistoryScope('all')}
                          className={`px-3 py-1.5 rounded-lg text-[11px] font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                            defaultHistoryScope === 'all'
                              ? 'bg-white text-[#0284C7] shadow-2xs'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          All Cashflow
                        </button>
                      </div>
                    )}
                  </div>

                  {focusedHistoryRows.length === 0 ? (
                    <div className="rounded-3xl bg-white/80 backdrop-blur-md border border-slate-200/80 px-5 py-8 text-center">
                      <p className="text-sm font-semibold text-slate-700">
                        No transactions for {focusedAccountName} yet
                      </p>
                      <p className="mt-1 text-xs text-slate-500 max-w-xs mx-auto">
                        {isFocusedAccountCashflowSynced ? (
                          <>
                            Tap <span className="font-semibold text-[#0284C7]">+ Inflow</span> or{' '}
                            <span className="font-semibold text-[#ff0000]">− Outflow</span> above to
                            log an entry and mirror it to Cashflow automatically.
                          </>
                        ) : (
                          <>
                            Tap <span className="font-semibold text-[#0284C7]">+ Inflow</span>,{' '}
                            <span className="font-semibold text-[#ff0000]">− Outflow</span>, or{' '}
                            <span className="font-semibold text-slate-700">Edit Balance</span> above
                            to track this bank manually without affecting Cashflow.
                          </>
                        )}
                      </p>
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-100 rounded-3xl border border-slate-200/80 bg-white/90 backdrop-blur-md shadow-[0_6px_22px_rgba(15,23,42,0.04)] overflow-hidden">
                      {focusedHistoryRows.map((row) => (
                        <div
                          key={`${row.origin}-${row.id}`}
                          className="px-4 py-3.5 flex items-center justify-between gap-3 hover:bg-slate-50/70 transition-colors"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <span
                              className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                                row.isAdjustment
                                  ? 'bg-slate-100 text-slate-600'
                                  : row.isCreditLike
                                    ? 'bg-[#E0F4FF] text-[#0284C7]'
                                    : 'bg-red-50 text-[#ff0000]'
                              }`}
                            >
                              {row.isAdjustment ? (
                                <SlidersHorizontal className="w-4 h-4" />
                              ) : row.isCreditLike ? (
                                <ArrowDownLeft className="w-4 h-4" />
                              ) : (
                                <ArrowUpRight className="w-4 h-4" />
                              )}
                            </span>

                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5 min-w-0">
                                <p className="text-xs sm:text-sm font-semibold text-slate-800 truncate">
                                  {row.description}
                                </p>
                                {row.isLoanInflow && (
                                  <span
                                    className="px-1.5 py-0.5 rounded-md border bg-[#fae6ff] border-[#d89ce8] text-[#7e22ce] text-[9.5px] font-bold leading-none shrink-0 select-none"
                                    title="Loan inflow"
                                  >
                                    loan
                                  </span>
                                )}
                                {row.businessName && (
                                  <span
                                    className="px-1.5 py-0.5 rounded-md border bg-[#FFF3B0] border-[#EED268] text-[#6B4E00] text-[9.5px] font-bold leading-none shrink-0 select-none whitespace-nowrap"
                                    title={row.businessName}
                                  >
                                    {row.businessName}
                                  </span>
                                )}
                              </div>
                              <p className="text-[11px] text-slate-500 truncate">
                                {formatShortDueDate(row.date)} · {row.subtitle}
                              </p>
                            </div>
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            <span
                              className={`font-mono tabular-nums text-xs sm:text-sm font-bold ${
                                row.isCreditLike ? 'text-[#0284C7]' : 'text-[#ff0000]'
                              }`}
                            >
                              {row.isCreditLike ? '+' : '−'}
                              {formatPeso(Math.abs(row.signedDelta))}
                            </span>

                            {!row.isLockedAutomation && (
                              <button
                                type="button"
                                aria-label={`Delete ${row.description}`}
                                onClick={() =>
                                  setPendingDeleteItem({ row, accountName: focusedAccountName })
                                }
                                className="w-8 h-8 rounded-lg text-slate-300 hover:text-[#ff0000] hover:bg-red-50 flex items-center justify-center transition-colors cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </>
            )}
          </motion.section>
        ) : (
          /* ================= COMPACT FINANCE HUB OVERVIEW ================= */
          <motion.div
            key="finance-overview"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
            className="space-y-4"
          >
            {/* Slim Liquid Glass Liquidity Summary Strip */}
            <section
              aria-label="Total liquidity summary"
              className="rounded-[26px] lg-sheet lg-refract-edge p-4 sm:p-5"
            >
              <div className="grid grid-cols-2 divide-x divide-slate-200/75">
                <div className="pr-3 sm:pr-4 min-w-0">
                  <p className="text-[11px] font-medium text-slate-500 truncate">
                    {defaultSavingsBank
                      ? `Current Savings · ${defaultSavingsBank.name}`
                      : 'Current Savings'}
                  </p>
                  <p
                    className={`mt-0.5 font-mono tabular-nums text-lg sm:text-2xl font-bold tracking-tight truncate ${
                      liquiditySummary.primaryCurrentSavings < 0
                        ? 'text-[#ff0000]'
                        : 'text-slate-900'
                    }`}
                  >
                    {formatPeso(liquiditySummary.primaryCurrentSavings)}
                  </p>
                </div>

                <div className="pl-3 sm:pl-4 min-w-0">
                  <p className="text-[11px] font-medium text-slate-500 truncate">
                    Available Credit
                  </p>
                  <p className="mt-0.5 font-mono tabular-nums text-lg sm:text-2xl font-bold tracking-tight text-[#0284C7] truncate">
                    {formatPeso(liquiditySummary.totalAvailableCredit)}
                  </p>
                </div>
              </div>

              <p className="mt-2.5 pt-2 border-t border-slate-100 text-[11px] text-slate-500 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                <span>
                  Future{' '}
                  <span
                    className={`font-mono tabular-nums font-semibold ${
                      liquiditySummary.futureSavings < 0 ? 'text-[#ff0000]' : 'text-slate-700'
                    }`}
                  >
                    {formatPeso(liquiditySummary.futureSavings)}
                  </span>
                </span>
                {Math.abs(liquiditySummary.otherManualBanksTotal) >= 0.005 && (
                  <>
                    <span aria-hidden="true" className="text-slate-300">
                      ·
                    </span>
                    <span>
                      Other Banks{' '}
                      <span className="font-mono tabular-nums font-semibold text-slate-700">
                        {formatPeso(liquiditySummary.otherManualBanksTotal)}
                      </span>
                    </span>
                  </>
                )}
                <span aria-hidden="true" className="text-slate-300">
                  ·
                </span>
                <span>
                  {savingsBanks.length} {savingsBanks.length === 1 ? 'bank' : 'banks'}
                </span>
                <span aria-hidden="true" className="text-slate-300">
                  ·
                </span>
                <span>
                  {cards.length} {cards.length === 1 ? 'card' : 'cards'}
                </span>
                {liquiditySummary.creditCardCount > 0 && (
                  <>
                    <span aria-hidden="true" className="text-slate-300">
                      ·
                    </span>
                    <span>
                      Bills{' '}
                      <span
                        className={`font-mono tabular-nums font-semibold ${
                          liquiditySummary.totalBillsDue > 0
                            ? 'text-[#ff0000]'
                            : 'text-slate-700'
                        }`}
                      >
                        {formatPeso(liquiditySummary.totalBillsDue)}
                      </span>
                    </span>
                    <span aria-hidden="true" className="text-slate-300">
                      ·
                    </span>
                    <span>
                      Unbilled{' '}
                      <span className="font-mono tabular-nums font-semibold text-slate-700">
                        {formatPeso(liquiditySummary.totalUnbilled)}
                      </span>
                    </span>
                  </>
                )}
              </p>
            </section>

            {/* Section 1: Banks & Savings (Compact 2-to-3 Column Grid) */}
            <section aria-label="Banks and savings" className="space-y-2">
              <div className="flex items-center justify-between gap-2 px-1">
                <div className="flex items-center gap-2 min-w-0">
                  <Landmark className="w-4 h-4 text-[#31b5ff] shrink-0" />
                  <h2 className="text-base font-semibold tracking-[-0.02em] text-[#525866] truncate">
                    Banks &amp; Savings
                  </h2>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setEditingBankApp(null);
                    setBankModalOpen(true);
                  }}
                  className="inline-flex items-center gap-1.5 px-5 min-h-[44px] rounded-full lg-btn-primary text-sm font-semibold whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Plus className="w-4 h-4" strokeWidth={2.5} />
                  Add bank
                </button>
              </div>

              {orderedSavingsBanks.length === 0 ? (
                <div className="rounded-2xl lg-card border-dashed py-5 px-4 text-center">
                  <p className="text-sm font-semibold text-[#525866]">No savings banks yet</p>
                  <p className="mt-1 text-xs text-[#808796] max-w-xs mx-auto">
                    Add your savings banks, e-wallets, or cash accounts to track balances.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingBankApp(null);
                      setBankModalOpen(true);
                    }}
                    className="mt-3.5 inline-flex items-center gap-1.5 px-6 py-3 min-h-[44px] rounded-full lg-btn-primary text-sm font-semibold whitespace-nowrap cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    Add first bank
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                  {orderedSavingsBanks.map((bank) => {
                    const metrics = bankMetricsMap.get(bank.id);
                    const currentBal = metrics?.currentBalance ?? 0;
                    const futureBal = metrics?.futureBalance ?? currentBal;
                    const isDefault = metrics?.isDefault ?? false;
                    const linkedDebits = debitLinkMap.bankToDebitCards.get(bank.id) ?? [];

                    return (
                      <button
                        key={bank.id}
                        type="button"
                        onClick={() => handleSelectFocus({ kind: 'bank', id: bank.id })}
                        className={`group w-full text-left rounded-2xl lg-card hover:scale-[1.01] px-3.5 py-2.5 transition-all cursor-pointer flex items-center justify-between gap-2.5 ${
                          isDefault ? '!border-[#31b5ff]/55' : ''
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <UserAppLogo app={bank} sizeClass="w-9 h-9" textClass="text-xs" />
                          <div className="min-w-0">
                            <p className="font-display text-xs sm:text-sm font-bold text-slate-900 truncate group-hover:text-[#0284C7] transition-colors leading-tight">
                              {bank.name}
                            </p>
                            <p className="mt-0.5 text-[10px] text-slate-500 truncate">
                              {isDefault ? (
                                <span className="text-[#0284C7] font-medium">Default · Live</span>
                              ) : (
                                <>
                                  Live · {metrics?.taggedTxCount ?? 0}{' '}
                                  {(metrics?.taggedTxCount ?? 0) === 1 ? 'entry' : 'entries'}
                                </>
                              )}
                              {linkedDebits.length > 0 && (
                                <>
                                  {' · '}
                                  <span>{linkedDebits[0].name}</span>
                                </>
                              )}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <div className="text-right">
                            <p
                              className={`font-mono tabular-nums text-sm font-bold leading-tight ${
                                currentBal < 0 ? 'text-[#ff0000]' : 'text-slate-900'
                              }`}
                            >
                              {formatPeso(currentBal)}
                            </p>
                            {isDefault || metrics?.hasFutureEntries ? (
                              <p className="text-[10px] font-mono tabular-nums text-slate-400 leading-tight">
                                Fut {formatPeso(futureBal)}
                              </p>
                            ) : (
                              <p className="text-[10px] text-slate-400 leading-tight">Live balance</p>
                            )}
                          </div>
                          <ChevronRight className="w-3.5 h-3.5 text-slate-300 group-hover:text-[#31b5ff] group-hover:translate-x-0.5 transition-all" />
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </section>

            {/* Section 2: Cards (Compact 2-to-3 Column Grid + Top-Right Light Switch) */}
            <section aria-label="Cards" className="space-y-2">
              <div className="flex items-center justify-between gap-2 px-1">
                <div className="flex items-center gap-2 min-w-0">
                  <CreditCard
                    className={`w-4 h-4 shrink-0 transition-colors ${
                      cardsCashflowSyncEnabled ? 'text-[#31b5ff]' : 'text-[#808796]'
                    }`}
                  />
                  <div className="min-w-0 flex items-baseline gap-1.5 flex-wrap">
                    <h2 className="text-base font-semibold tracking-[-0.02em] text-[#525866] truncate">
                      Cards
                    </h2>
                    {!cardsCashflowSyncEnabled && (
                      <span className="text-xs font-medium text-[#808796] whitespace-nowrap">
                        · Cashflow sync paused
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2.5 shrink-0">
                  {/* Standalone Cards Cashflow Sync Switch */}
                  <button
                    type="button"
                    role="switch"
                    aria-checked={cardsCashflowSyncEnabled}
                    aria-label={
                      cardsCashflowSyncEnabled
                        ? 'Pause credit card reflections in Cashflow'
                        : 'Re-sync credit card reflections to Cashflow'
                    }
                    title={
                      cardsCashflowSyncEnabled
                        ? 'Cards Cashflow sync active — click to pause reflections'
                        : 'Cards Cashflow sync paused — click to re-sync to Cashflow'
                    }
                    onClick={() => {
                      const nextEnabled = !cardsCashflowSyncEnabled;
                      onToggleCardsCashflowSync(nextEnabled);
                      setSyncNotice(
                        nextEnabled
                          ? 'Credit card reflections re-synced to Cashflow.'
                          : 'Credit card reflections paused in Cashflow.'
                      );
                    }}
                    className="group min-h-[44px] inline-flex items-center justify-center shrink-0 cursor-pointer focus-visible:outline-none"
                  >
                    <span
                      aria-hidden="true"
                      className={`relative inline-flex h-7 w-12 items-center rounded-full transition-colors duration-200 group-focus-visible:ring-2 group-focus-visible:ring-[#31b5ff]/50 group-focus-visible:ring-offset-2 ${
                        cardsCashflowSyncEnabled ? 'bg-[#31b5ff]' : 'bg-slate-200'
                      }`}
                    >
                      <span
                        className={`inline-block h-5 w-5 rounded-full bg-white shadow-sm transition-transform duration-200 ${
                          cardsCashflowSyncEnabled ? 'translate-x-6' : 'translate-x-1'
                        }`}
                      />
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onOpenCardsModal(null)}
                    className="inline-flex items-center gap-1.5 px-4 min-h-[44px] rounded-[14px] lg-btn-secondary text-sm font-semibold whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Plus className="w-4 h-4" strokeWidth={2.5} />
                    Add card
                  </button>
                </div>
              </div>

              {!cardsCashflowSyncEnabled && creditCards.length > 0 && (
                <div
                  role="status"
                  className="flex items-center gap-2 text-xs text-[#808796] lg-inset rounded-xl px-3.5 py-2"
                >
                  <LightbulbOff className="w-3.5 h-3.5 shrink-0 text-[#808796]" />
                  <span>
                    Credit card reflections are paused in Cashflow. Flip the switch{' '}
                    <strong className="font-semibold text-[#525866]">On</strong> to re-sync all card due dates and cash loans.
                  </span>
                </div>
              )}

              {syncNotice && (
                <div
                  role="status"
                  className="flex items-center gap-2 text-xs font-medium text-[#31b5ff] bg-[rgba(49,181,255,0.12)] rounded-xl px-3.5 py-2"
                >
                  <Check className="w-3.5 h-3.5 shrink-0 text-[#31b5ff]" />
                  <span className="truncate">{syncNotice}</span>
                </div>
              )}

              {cards.length === 0 ? (
                <div className="rounded-2xl lg-card border-dashed py-6 px-4 text-center">
                  <p className="text-sm font-semibold text-[#525866]">No cards added yet</p>
                  <p className="mt-1 text-xs text-[#808796] max-w-xs mx-auto">
                    Add custom credit or debit cards to track live limits, billing cycles, and balances.
                  </p>
                  <button
                    type="button"
                    onClick={() => onOpenCardsModal(null)}
                    className="mt-3.5 inline-flex items-center gap-1.5 px-6 py-3 min-h-[44px] rounded-full lg-btn-primary text-sm font-semibold whitespace-nowrap cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    Add first card
                  </button>
                </div>
              ) : (() => {
                const deckEntries: DeckCardEntry[] = cards.map((card) => {
                  if (card.kind === 'debit') {
                    const linkedBank = debitLinkMap.cardToBank.get(card.id);
                    const linkedMetrics = linkedBank
                      ? bankMetricsMap.get(linkedBank.id)
                      : undefined;
                    return {
                      card,
                      debitBalance: linkedMetrics?.currentBalance ?? 0,
                      debitFutureBalance: linkedMetrics?.isDefault
                        ? linkedMetrics.futureBalance
                        : undefined,
                      debitSubtitle: linkedBank
                        ? linkedMetrics?.isDefault
                          ? `Synced with ${linkedBank.name} · Default`
                          : `Synced with ${linkedBank.name}`
                        : 'Tap to open debit card',
                    };
                  }

                  const metrics = isolatedCreditMetricsMap.get(card.id);
                  const creditLimit = metrics?.creditLimit ?? card.creditLimit ?? 0;
                  const usedAmount = metrics?.unpaidCharges ?? 0;
                  const availableCredit = metrics?.availableCredit ?? creditLimit;
                  return {
                    card,
                    usedAmount,
                    creditLimit,
                    availableCredit,
                    nextDueDateKey: metrics?.nextDueDateKey ?? null,
                  };
                });

                return (
                  <CardsDeck3D
                    entries={deckEntries}
                    activeIndex={activeDeckIndex}
                    onChangeIndex={setActiveDeckIndex}
                    onOpenCard={(cardId) => handleSelectFocus({ kind: 'card', id: cardId })}
                  />
                );
              })()}
            </section>

            {/* Section 2B: Combined Mini Cashflow Across All Credit Cards (Above All Cards Timeline) */}
            <CreditCardsMiniCashflow
              mode="all"
              creditCards={creditCards}
              financeTransactions={financeTransactions}
              cashflowTransactions={transactions}
              hiddenIds={hiddenIds}
              todayKey={todayKey}
              onSelectCard={(cardId) => handleSelectFocus({ kind: 'card', id: cardId })}
            />

            {/* Section 3: All Credit Cards — Transactions & Due Dates (Replaces Loan & Debt Apps) */}
            <AllCreditCardsTimeline
              creditCards={creditCards}
              financeTransactions={financeTransactions}
              savingsApps={savingsBanks}
              todayKey={todayKey}
              cardsCashflowSyncEnabled={cardsCashflowSyncEnabled}
              onSelectCard={(cardId) => handleSelectFocus({ kind: 'card', id: cardId })}
              onOpenAddCard={() => onOpenCardsModal(null)}
            />

            {/* Section 4: Compact Horizontal 1-Lane Friends Carousel (Borrow Money) */}
            <FinanceFriendsCarousel
              friends={friends}
              onSelectFriend={(friend) => setBorrowFriend(friend)}
              onAddFriend={() => setAddFriendModalOpen(true)}
            />

            {/* Section 5: Friends-Only Cashflow (All Friend Borrowing Inflows & Due Dates) */}
            <FriendsBorrowCashflow
              friends={friends}
              transactions={transactions}
              savingsApps={savingsBanks}
              hiddenIds={hiddenIds}
              todayKey={todayKey}
              onSelectFriendToBorrow={(friend) => setBorrowFriend(friend)}
              onEditTransaction={onEditTransaction}
              onDeleteTransaction={(tx) => {
                const friendName =
                  friends.find((f) => f.id === tx.sourceId)?.name ?? 'Friend';
                setPendingDeleteItem({
                  accountName: `${friendName} (Friends Cashflow)`,
                  row: {
                    id: tx.id,
                    origin: 'cashflow',
                    date: tx.date,
                    description: tx.description,
                    subtitle: tx.type === 'inflow' ? 'Borrowed' : 'Due Date',
                    signedDelta: tx.type === 'inflow' ? tx.amount : -tx.amount,
                    isCreditLike: tx.type === 'inflow',
                    isAdjustment: false,
                    isFuture: tx.date > todayKey,
                    isLockedAutomation: Boolean(tx.automationId),
                    isLoanInflow: Boolean(tx.isLoan && tx.type === 'inflow'),
                    createdAt: tx.createdAt,
                  },
                });
              }}
            />
          </motion.div>
        )}
      </AnimatePresence>

      {/* Friend Borrow Money Modal */}
      <FriendBorrowModal
        isOpen={borrowFriend !== null}
        friend={borrowFriend}
        savingsBanks={allSavingsBanks}
        defaultSavingsBankId={defaultSavingsBank?.id}
        todayKey={todayKey}
        onClose={() => setBorrowFriend(null)}
        onSaveLoan={(payload) => {
          onSaveLoan(payload);
          if (borrowFriend) {
            setSyncNotice(
              `Saved loan from ${borrowFriend.name} to your bank & Cashflow.`
            );
          }
        }}
      />

      {/* Quick Add Friend Modal */}
      <FriendModal
        isOpen={addFriendModalOpen}
        editingFriend={null}
        onClose={() => setAddFriendModalOpen(false)}
        onSave={(friend) => {
          onSaveFriend(friend);
          setAddFriendModalOpen(false);
        }}
      />

      {/* Add / Edit Bank Account Modal */}
      <AppAccountModal
        isOpen={bankModalOpen}
        editingApp={editingBankApp}
        defaultKind="savings"
        onClose={() => {
          setBankModalOpen(false);
          setEditingBankApp(null);
        }}
        onSave={(app) => {
          onSaveApp(app);
          setBankModalOpen(false);
          setEditingBankApp(null);
        }}
        onDelete={(appId) => {
          onDeleteApp(appId);
          if (focusTarget?.kind === 'bank' && focusTarget.id === appId) {
            setFocusTarget(null);
          }
          setBankModalOpen(false);
          setEditingBankApp(null);
        }}
      />

      {/* Confirm Delete Synced Transaction */}
      <ConfirmDeleteModal
        isOpen={pendingDeleteItem !== null}
        title="Delete Transaction"
        message={
          pendingDeleteItem ? (
            <>
              Remove{' '}
              <span className="font-semibold text-slate-800">
                {pendingDeleteItem.row.description}
              </span>{' '}
              (
              <span className="font-mono tabular-nums font-semibold">
                {pendingDeleteItem.row.isCreditLike ? '+' : '−'}
                {formatPeso(Math.abs(pendingDeleteItem.row.signedDelta))}
              </span>
              ) from{' '}
              <span className="font-semibold text-slate-800">{pendingDeleteItem.accountName}</span>
              {pendingDeleteItem.row.origin === 'cashflow'
                ? ' and your Cashflow ledger? Both balances will recalculate immediately.'
                : '? This will recalculate its balance immediately.'}
            </>
          ) : (
            ''
          )
        }
        onCancel={() => setPendingDeleteItem(null)}
        onConfirm={() => {
          if (pendingDeleteItem) {
            if (pendingDeleteItem.row.origin === 'cashflow') {
              onDeleteTransaction(pendingDeleteItem.row.id);
            } else {
              onDeleteFinanceTransaction(pendingDeleteItem.row.id);
            }
          }
          setPendingDeleteItem(null);
        }}
      />
    </div>
  );
};
