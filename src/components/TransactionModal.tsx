import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, LayoutGroup, motion } from 'motion/react';
import {
  AlertCircle,
  AppWindow,
  CheckCircle2,
  CreditCard,
  Landmark,
  ListPlus,
  Plus,
  Tag,
  Users,
  X,
} from 'lucide-react';
import {
  FinanceBankTransaction,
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
  cloneDateToOffsetMonth,
  formatMonthLabel,
  getMonthName,
  getTodayDateKey,
  isValidDateKey,
  MAX_YEAR,
  MIN_YEAR,
  parseMonthKey,
  toMonthKey,
} from '../utils/date';
import { formatPeso, parseNumericInput } from '../utils/currency';
import {
  createTransactionId,
  parseMixedBlock,
  parseTypedBlock,
  parsedItemsToTransactions,
} from '../utils/parser';
import {
  MiniCardArtwork,
  computeCreditCardChargeDueDate,
  computeDebitCardMetrics,
  computeRealTimeCreditCardAvailable,
  computeRealTimeDebtAppAvailable,
  type RealTimeCreditAvailability,
} from '../utils/cardManagement';
import { formatShortDueDate } from '../utils/paymentPriority';
import { UserAppLogo } from '../utils/phAppsCatalog';
import { recordRecentUse, useSortedByRecentUse } from '../utils/recentUsage';
import { AppAccountModal } from './AppAccountModal';
import { CategoryModal } from './CategoryModal';
import {
  DescriptionTagInputBox,
  DescriptionTagRail,
  formatAutoDescriptionFromTags,
  resolveDescriptionTags,
} from './DescriptionTagRail';
import {
  DockedAmountTagButton,
  FloatingTagOverlay,
  resolveSelectedTag,
} from './FloatingTagPicker';
import { FriendModal } from './FriendModal';

interface LoanDueDateDraft {
  date: string;
  interestPct: string;
}

interface TransactionModalProps {
  isOpen: boolean;
  editingTx: Transaction | null;
  defaultMonthKey: string;
  initialDate?: string | null;
  isAdmin?: boolean;
  apps: UserApp[];
  categories: UserCategory[];
  friends: UserFriend[];
  cards?: UserCard[];
  transactions?: Transaction[];
  financeTransactions?: FinanceBankTransaction[];
  hiddenIds?: Set<string>;
  rootBalance?: number;
  defaultTodayKey?: string;
  defaultSavingsAppId?: string;
  onClose: () => void;
  onSave: (data: {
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
    paymentMethodAppId?: string;
    isCardCreditCharge?: boolean;
    cardPaymentForCardId?: string;
  }) => void;
  onSaveLoan: (payload: {
    replaceId?: string;
    replaceIds?: string[];
    entries: Transaction[];
    hasExplicitSource: boolean;
  }) => void;
  onSaveBulk: (txs: Transaction[]) => void;
  onSaveApp: (app: UserApp) => void;
  onSaveCategory: (category: UserCategory) => void;
  onSaveFriend: (friend: UserFriend) => void;
}

type EntryMode = 'single' | 'bulk';

const roundCurrency = (val: number): number => Math.round(val * 100) / 100;

export const TransactionModal: React.FC<TransactionModalProps> = ({
  isOpen,
  editingTx,
  defaultMonthKey,
  initialDate = null,
  isAdmin = false,
  apps,
  categories,
  friends,
  cards = [],
  transactions = [],
  financeTransactions = [],
  hiddenIds,
  rootBalance = 0,
  defaultTodayKey,
  defaultSavingsAppId,
  onClose,
  onSave,
  onSaveLoan,
  onSaveBulk,
  onSaveApp,
  onSaveCategory,
  onSaveFriend,
}) => {
  const [entryMode, setEntryMode] = useState<EntryMode>('single');

  // Single Entry State
  const [date, setDate] = useState('');
  const [dates, setDates] = useState<string[]>(['']);
  const [type, setType] = useState<TransactionType>('outflow');
  const [amountStr, setAmountStr] = useState('');
  const [description, setDescription] = useState('');
  const [descriptionTags, setDescriptionTags] = useState<string[]>([]);
  const [descriptionRailOpen, setDescriptionRailOpen] = useState(false);
  const [addTagTarget, setAddTagTarget] = useState<'primary' | 'description'>('primary');
  const [isLoan, setIsLoan] = useState(false);
  const [loanMode, setLoanMode] = useState<'cash' | 'credit'>('cash');
  const [loanDepositBankId, setLoanDepositBankId] = useState<string>('');
  const [loanInflowDate, setLoanInflowDate] = useState('');
  const [loanDueDates, setLoanDueDates] = useState<LoanDueDateDraft[]>([
    { date: '', interestPct: '' },
  ]);
  const [sourceKind, setSourceKind] = useState<TransactionSourceKind | undefined>(undefined);
  const [sourceId, setSourceId] = useState<string | undefined>(undefined);
  const [paymentMethodValue, setPaymentMethodValue] = useState<string>('');
  const [lastAutoDesc, setLastAutoDesc] = useState<string | null>(null);
  const [activePickerKind, setActivePickerKind] = useState<TransactionSourceKind | null>(null);
  const [addAppModalOpen, setAddAppModalOpen] = useState(false);
  const [addCategoryModalOpen, setAddCategoryModalOpen] = useState(false);
  const [addFriendModalOpen, setAddFriendModalOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saveNotification, setSaveNotification] = useState<string | null>(null);
  const notificationTimerRef = useRef<number | null>(null);
  const savedLoanIdsRef = useRef<string[] | null>(null);

  // Bulk Entry State
  const [bulkFormat, setBulkFormat] = useState<'split' | 'combined'>('split');
  const [bulkMonth, setBulkMonth] = useState<number>(() => parseMonthKey(defaultMonthKey).month);
  const [bulkYear, setBulkYear] = useState<number>(() => parseMonthKey(defaultMonthKey).year);
  const [inflowsText, setInflowsText] = useState('');
  const [outflowsText, setOutflowsText] = useState('');
  const [combinedText, setCombinedText] = useState('');
  const [bulkError, setBulkError] = useState<string | null>(null);

  const editingTxId = editingTx?.id ?? null;

  useEffect(() => {
    if (!isOpen) {
      if (notificationTimerRef.current !== null) {
        window.clearTimeout(notificationTimerRef.current);
        notificationTimerRef.current = null;
      }
      setSaveNotification(null);
      setActivePickerKind(null);
      setDescriptionRailOpen(false);
      return;
    }
    const activeToday =
      defaultTodayKey && isValidDateKey(defaultTodayKey)
        ? defaultTodayKey
        : getTodayDateKey();
    if (editingTx) {
      setEntryMode('single');
      setDate(editingTx.date);
      setDates([editingTx.date]);
      setType(editingTx.type);
      setAmountStr(String(editingTx.amount));
      const initialDescTags = editingTx.descriptionTags ?? [];
      const resolvedInitialTags = resolveDescriptionTags(
        initialDescTags,
        apps,
        categories,
        friends
      );
      const autoFallbackDesc = formatAutoDescriptionFromTags(resolvedInitialTags);
      setDescription(
        autoFallbackDesc && editingTx.description.trim() === autoFallbackDesc
          ? ''
          : editingTx.description
      );
      setDescriptionTags(initialDescTags);
      setIsLoan(Boolean(editingTx.isLoan));
      setLoanMode(editingTx.isCreditDisplayOnly ? 'credit' : 'cash');
      const fallbackBankId =
        editingTx.loanDepositBankId ??
        (defaultSavingsAppId && apps.some((a) => a.id === defaultSavingsAppId && a.kind === 'savings')
          ? defaultSavingsAppId
          : apps.find((a) => a.kind === 'savings')?.id) ??
        '';
      setLoanDepositBankId(fallbackBankId);
      setLoanInflowDate(editingTx.date);
      setLoanDueDates([
        {
          date: cloneDateToOffsetMonth(editingTx.date, 1),
          interestPct: '',
        },
      ]);
      setSourceKind(editingTx.sourceKind);
      setSourceId(editingTx.sourceId);
      if (editingTx.cardId) {
        setPaymentMethodValue(`card:${editingTx.cardId}`);
      } else if (
        editingTx.paymentMethodAppId &&
        apps.some((a) => a.id === editingTx.paymentMethodAppId)
      ) {
        setPaymentMethodValue(`app:${editingTx.paymentMethodAppId}`);
      } else if (
        editingTx.sourceKind === 'app' &&
        editingTx.sourceId &&
        apps.some((a) => a.id === editingTx.sourceId)
      ) {
        setPaymentMethodValue(`app:${editingTx.sourceId}`);
      } else {
        setPaymentMethodValue('');
      }
      setLastAutoDesc(null);
    } else {
      const resolvedInitialDate =
        initialDate && isValidDateKey(initialDate) ? initialDate : activeToday;
      const { year: defYear, month: defMonth } = parseMonthKey(resolvedInitialDate.slice(0, 7));
      setEntryMode('single');
      setDate(resolvedInitialDate);
      setDates([resolvedInitialDate]);
      setType('outflow');
      setAmountStr('');
      setDescription('');
      setDescriptionTags([]);
      setIsLoan(false);
      setLoanMode('cash');
      const preferredBankId =
        (defaultSavingsAppId && apps.some((a) => a.id === defaultSavingsAppId && a.kind === 'savings')
          ? defaultSavingsAppId
          : apps.find((a) => a.kind === 'savings')?.id) ?? '';
      setLoanDepositBankId(preferredBankId);
      setLoanInflowDate(resolvedInitialDate);
      setLoanDueDates([
        {
          date: cloneDateToOffsetMonth(resolvedInitialDate, 1),
          interestPct: '',
        },
      ]);
      setSourceKind(undefined);
      setSourceId(undefined);
      setPaymentMethodValue('');
      setLastAutoDesc(null);
      setBulkMonth(defMonth);
      setBulkYear(defYear);
      setInflowsText('');
      setOutflowsText('');
      setCombinedText('');
      setBulkError(null);
    }
    savedLoanIdsRef.current = null;
    setActivePickerKind(null);
    setDescriptionRailOpen(false);
    setAddTagTarget('primary');
    setAddAppModalOpen(false);
    setAddCategoryModalOpen(false);
    setAddFriendModalOpen(false);
    setError(null);
    setSaveNotification(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, editingTxId, initialDate]);

  useEffect(() => {
    return () => {
      if (notificationTimerRef.current !== null) {
        window.clearTimeout(notificationTimerRef.current);
      }
    };
  }, []);

  const triggerSaveNotification = (message: string) => {
    if (notificationTimerRef.current !== null) {
      window.clearTimeout(notificationTimerRef.current);
    }
    setSaveNotification(message);
    notificationTimerRef.current = window.setTimeout(() => {
      setSaveNotification(null);
      notificationTimerRef.current = null;
    }, 4500);
  };

  const selectedBulkMonthKey = useMemo(() => {
    const safeYear = Math.min(MAX_YEAR, Math.max(MIN_YEAR, Number(bulkYear) || 2026));
    return toMonthKey(safeYear, bulkMonth);
  }, [bulkMonth, bulkYear]);

  const parsedBulk = useMemo(() => {
    if (bulkFormat === 'split') {
      const inf = parseTypedBlock(inflowsText, 'inflow', selectedBulkMonthKey);
      const out = parseTypedBlock(
        outflowsText,
        'outflow',
        inf.detectedHeaderMonth ?? selectedBulkMonthKey
      );
      const all = [...inf.items, ...out.items];
      return {
        all,
        valid: all.filter((i) => i.valid),
        invalid: all.filter((i) => !i.valid),
      };
    } else {
      const mixed = parseMixedBlock(combinedText, selectedBulkMonthKey);
      return {
        all: mixed.items,
        valid: mixed.items.filter((i) => i.valid),
        invalid: mixed.items.filter((i) => !i.valid),
      };
    }
  }, [bulkFormat, inflowsText, outflowsText, combinedText, selectedBulkMonthKey]);

  const loanCalculation = useMemo(() => {
    const parsedAmount = parseNumericInput(amountStr);
    const validTotal = Number.isFinite(parsedAmount) && parsedAmount > 0 ? roundCurrency(parsedAmount) : 0;
    const dueCount = Math.max(1, loanDueDates.length);
    const basePrincipal = validTotal > 0 ? roundCurrency(validTotal / dueCount) : 0;

    const installments = loanDueDates.map((item, idx) => {
      const isLast = idx === dueCount - 1;
      const principal =
        validTotal > 0
          ? isLast
            ? roundCurrency(validTotal - basePrincipal * (dueCount - 1))
            : basePrincipal
          : 0;
      const rawPct = item.interestPct.trim();
      const parsedPct = rawPct === '' ? 0 : Number(rawPct);
      const isValidPct = rawPct === '' || (Number.isFinite(parsedPct) && parsedPct >= 0);
      const safePct = isValidPct ? parsedPct : 0;
      // Monthly interest is computed on the total amount borrowed, not per split
      const interestAmount =
        validTotal > 0 && safePct > 0
          ? roundCurrency(validTotal * (safePct / 100))
          : 0;
      const totalDue = roundCurrency(principal + interestAmount);
      return {
        date: item.date,
        rawInterestPct: item.interestPct,
        pct: safePct,
        isValidPct,
        principal,
        interestAmount,
        totalDue,
      };
    });

    const totalRepayment = roundCurrency(
      installments.reduce((sum, item) => sum + item.totalDue, 0)
    );

    return {
      validTotal,
      dueCount,
      splitPrincipal: basePrincipal,
      installments,
      totalRepayment,
    };
  }, [amountStr, loanDueDates]);

  const effectiveTodayKey = defaultTodayKey || getTodayDateKey();

  const rawSavingsApps = useMemo(
    () => apps.filter((a) => a.kind === 'savings'),
    [apps]
  );
  const savingsApps = useSortedByRecentUse(rawSavingsApps, 'app');

  const rawDebtApps = useMemo(
    () => apps.filter((a) => a.kind === 'debt'),
    [apps]
  );
  const debtApps = useSortedByRecentUse(rawDebtApps, 'app');

  const sortedCards = useSortedByRecentUse(cards, 'card');

  const creditCards = useMemo(
    () => sortedCards.filter((c) => c.kind === 'credit'),
    [sortedCards]
  );

  const selectedCard = useMemo(() => {
    if (!isAdmin || !paymentMethodValue.startsWith('card:')) return null;
    const targetId = paymentMethodValue.slice(5);
    return cards.find((c) => c.id === targetId) ?? null;
  }, [isAdmin, paymentMethodValue, cards]);

  const selectedDebtApp = useMemo(() => {
    if (!paymentMethodValue.startsWith('app:')) return null;
    const targetId = paymentMethodValue.slice(4);
    return debtApps.find((a) => a.id === targetId) ?? null;
  }, [paymentMethodValue, debtApps]);

  const creditCardAvailabilityMap = useMemo(() => {
    const map = new Map<string, RealTimeCreditAvailability>();
    for (const card of cards) {
      if (card.kind !== 'credit') continue;
      map.set(
        card.id,
        computeRealTimeCreditCardAvailable(
          card,
          transactions,
          financeTransactions,
          effectiveTodayKey,
          hiddenIds
        )
      );
    }
    return map;
  }, [cards, transactions, financeTransactions, effectiveTodayKey, hiddenIds]);

  const debtAppAvailabilityMap = useMemo(() => {
    const map = new Map<string, RealTimeCreditAvailability>();
    for (const app of debtApps) {
      map.set(
        app.id,
        computeRealTimeDebtAppAvailable(app, transactions, effectiveTodayKey, hiddenIds)
      );
    }
    return map;
  }, [debtApps, transactions, effectiveTodayKey, hiddenIds]);

  const cardDisplayMap = useMemo(() => {
    const map = new Map<string, string>();
    const ledgerSnapshot = {
      rootMonth: defaultMonthKey,
      rootBalance,
      manualOverrides: {},
      transactions,
      apps,
      cards,
    };
    for (const card of cards) {
      if (card.kind === 'credit') {
        const avail = creditCardAvailabilityMap.get(card.id)?.availableCredit ?? 0;
        map.set(card.id, `${card.name} — Avail ${formatPeso(avail)}`);
      } else {
        const m = computeDebitCardMetrics(card, ledgerSnapshot, effectiveTodayKey);
        map.set(card.id, `${card.name} — Bal ${formatPeso(m.currentBalance)}`);
      }
    }
    return map;
  }, [
    cards,
    transactions,
    apps,
    rootBalance,
    defaultMonthKey,
    effectiveTodayKey,
    creditCardAvailabilityMap,
  ]);

  const debtAppDisplayMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const app of debtApps) {
      if (app.creditLimit !== undefined) {
        const avail = debtAppAvailabilityMap.get(app.id)?.availableCredit ?? 0;
        map.set(app.id, `${app.name} — Avail ${formatPeso(avail)}`);
      } else {
        map.set(app.id, app.name);
      }
    }
    return map;
  }, [debtApps, debtAppAvailabilityMap]);

  const activeCreditAvailability = useMemo(() => {
    if (selectedCard && selectedCard.kind === 'credit') {
      const metrics = creditCardAvailabilityMap.get(selectedCard.id);
      if (!metrics) return null;
      return {
        kind: 'card' as const,
        card: selectedCard,
        name: selectedCard.name,
        ...metrics,
      };
    }
    if (selectedDebtApp && selectedDebtApp.creditLimit !== undefined) {
      const metrics = debtAppAvailabilityMap.get(selectedDebtApp.id);
      if (!metrics) return null;
      return {
        kind: 'app' as const,
        app: selectedDebtApp,
        name: selectedDebtApp.name,
        ...metrics,
      };
    }
    return null;
  }, [selectedCard, selectedDebtApp, creditCardAvailabilityMap, debtAppAvailabilityMap]);

  const parsedDraftAmount = useMemo(() => {
    const num = parseNumericInput(amountStr);
    return Number.isFinite(num) && num > 0 ? roundCurrency(num) : 0;
  }, [amountStr]);

  if (!isOpen) return null;

  const handleAddDate = () => {
    setDates((prev) => {
      const fallback = effectiveTodayKey;
      const lastValid = [...prev].reverse().find((d) => isValidDateKey(d.trim()))?.trim();
      return [...prev, lastValid || fallback];
    });
    setError(null);
  };

  const handleChangeDateAt = (idx: number, nextVal: string) => {
    setDates((prev) => prev.map((d, i) => (i === idx ? nextVal : d)));
    setError(null);
  };

  const handleRemoveDateAt = (idx: number) => {
    setDates((prev) => (prev.length <= 1 ? prev : prev.filter((_, i) => i !== idx)));
    setError(null);
  };

  const handleAddLoanDueDate = () => {
    setLoanDueDates((prev) => {
      const fallback = isValidDateKey(loanInflowDate.trim())
        ? loanInflowDate.trim()
        : getTodayDateKey();
      const lastValid =
        [...prev].reverse().find((d) => isValidDateKey(d.date.trim()))?.date.trim() ||
        fallback;
      const nextDate = cloneDateToOffsetMonth(lastValid, 1);
      return [...prev, { date: nextDate, interestPct: '' }];
    });
    setError(null);
  };

  const handleChangeLoanDueDateAt = (idx: number, nextDate: string) => {
    setLoanDueDates((prev) =>
      prev.map((item, i) => (i === idx ? { ...item, date: nextDate } : item))
    );
    setError(null);
  };

  const handleChangeLoanInterestAt = (idx: number, nextInterest: string) => {
    setLoanDueDates((prev) =>
      prev.map((item, i) => (i === idx ? { ...item, interestPct: nextInterest } : item))
    );
    setError(null);
  };

  const handleRemoveLoanDueDateAt = (idx: number) => {
    setLoanDueDates((prev) => (prev.length <= 1 ? prev : prev.filter((_, i) => i !== idx)));
    setError(null);
  };

  const handleSingleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const amt = parseNumericInput(amountStr);
    if (!Number.isFinite(amt) || amt <= 0) {
      setError('Enter an amount greater than 0.');
      return;
    }
    const resolvedDescTags = resolveDescriptionTags(
      descriptionTags,
      apps,
      categories,
      friends
    );
    const activeDescTagKeys = resolvedDescTags.map((t) => t.key);
    const desc =
      description.trim() || formatAutoDescriptionFromTags(resolvedDescTags);
    if (!desc) {
      setError('Enter a transaction description or pick a description tag.');
      return;
    }

    if (isLoan) {
      const trimmedInflowDate = loanInflowDate.trim();
      if (!isValidDateKey(trimmedInflowDate)) {
        setError('Enter a valid Inflow Date (YYYY-MM-DD between 1970 and 2999).');
        return;
      }

      if (loanDueDates.length === 0) {
        setError('Add at least one Due Date for the loan.');
        return;
      }

      for (let i = 0; i < loanDueDates.length; i++) {
        const dueDateTrimmed = loanDueDates[i].date.trim();
        if (!isValidDateKey(dueDateTrimmed)) {
          setError(
            `Enter a valid calendar date for Due Date ${i + 1} (YYYY-MM-DD between 1970 and 2999).`
          );
          return;
        }
        const rawPct = loanDueDates[i].interestPct.trim();
        if (rawPct !== '') {
          const parsedPct = Number(rawPct);
          if (!Number.isFinite(parsedPct) || parsedPct < 0) {
            setError(`Enter a valid non-negative Interest (%) for Due Date ${i + 1}.`);
            return;
          }
        }
      }

      const todayKey = getTodayDateKey();
      const baseTime = Date.now();
      const cleanBaseDesc = desc.replace(/\s*\(Due(?:\s+\d+\/\d+)?(?:\s*·\s*\+[\d.]+%)?\)$/i, '').trim() || desc;
      const dueCount = loanDueDates.length;
      const roundedTotal = roundCurrency(amt);
      const basePrincipal = roundCurrency(roundedTotal / dueCount);
      const loanGroupId = editingTx?.loanGroupId ?? createTransactionId();

      const loanCardId =
        isAdmin && paymentMethodValue.startsWith('card:')
          ? creditCards.find((c) => c.id === paymentMethodValue.slice(5))?.id
          : undefined;
      const loanPaymentMethodAppId = paymentMethodValue.startsWith('app:')
        ? apps.find((a) => a.id === paymentMethodValue.slice(4))?.id
        : undefined;
      const resolvedDepositBankId =
        loanMode === 'cash' && loanDepositBankId
          ? savingsApps.find((a) => a.id === loanDepositBankId)?.id
          : undefined;
      const isCreditMode = loanMode === 'credit';

      // 1. Happening-date inflow row:
      // - Cash Loan: active Cashflow inflow (+ synced to chosen Savings Bank if selected)
      // - Credit: gray display-only inflow in Cashflow (excluded from balance math)
      const happeningInflowEntry: Transaction = {
        id: createTransactionId(),
        date: trimmedInflowDate,
        description: cleanBaseDesc.slice(0, 300),
        ...(activeDescTagKeys.length > 0 ? { descriptionTags: activeDescTagKeys } : {}),
        type: 'inflow',
        amount: roundedTotal,
        status: trimmedInflowDate <= todayKey ? 'confirmed' : 'pending',
        createdAt: baseTime,
        isLoan: true,
        loanGroupId,
        loanPrincipalAmount: roundedTotal,
        loanTerms: dueCount,
        ...(isCreditMode ? { isCreditDisplayOnly: true } : {}),
        ...(resolvedDepositBankId ? { loanDepositBankId: resolvedDepositBankId } : {}),
        ...(sourceKind && sourceId ? { sourceKind, sourceId } : {}),
        ...(loanCardId ? { cardId: loanCardId } : {}),
        ...(loanPaymentMethodAppId
          ? { paymentMethodAppId: loanPaymentMethodAppId }
          : resolvedDepositBankId
            ? { paymentMethodAppId: resolvedDepositBankId }
            : {}),
      };

      // 2. Due-date outflow rows (always active in Cashflow math)
      const outflowEntries: Transaction[] = loanDueDates.map((item, idx) => {
        const dueDate = item.date.trim();
        const isLast = idx === dueCount - 1;
        const principal = isLast
          ? roundCurrency(roundedTotal - basePrincipal * (dueCount - 1))
          : basePrincipal;
        const rawPct = item.interestPct.trim();
        const pct = rawPct === '' ? 0 : Number(rawPct);
        const interestAmt =
          pct > 0 ? roundCurrency(roundedTotal * (pct / 100)) : 0;
        const installmentAmt = roundCurrency(principal + interestAmt);

        const dueLabel = dueCount > 1 ? `Due ${idx + 1}/${dueCount}` : 'Due';
        const interestLabel = pct > 0 ? ` · +${pct}%` : '';

        return {
          id: createTransactionId(),
          date: dueDate,
          description: `${cleanBaseDesc} (${dueLabel}${interestLabel})`.slice(0, 300),
          ...(activeDescTagKeys.length > 0 ? { descriptionTags: activeDescTagKeys } : {}),
          type: 'outflow',
          amount: installmentAmt,
          status: dueDate <= todayKey ? 'confirmed' : 'pending',
          createdAt: baseTime + idx + 1,
          isLoan: true,
          loanGroupId,
          loanPrincipalAmount: roundedTotal,
          loanTerms: dueCount,
          ...(pct > 0 ? { loanInterestPct: pct } : {}),
          ...(sourceKind && sourceId ? { sourceKind, sourceId } : {}),
          ...(loanCardId ? { cardId: loanCardId } : {}),
          ...(loanPaymentMethodAppId ? { paymentMethodAppId: loanPaymentMethodAppId } : {}),
        };
      });

      const allEntries = [happeningInflowEntry, ...outflowEntries];

      onSaveLoan({
        replaceId: editingTx?.id,
        replaceIds: savedLoanIdsRef.current ?? undefined,
        entries: allEntries,
        hasExplicitSource: Boolean(sourceKind && sourceId),
      });

      if (editingTx) {
        savedLoanIdsRef.current = allEntries.map((entry) => entry.id);
        triggerSaveNotification(
          isCreditMode
            ? `Credit record + ${outflowEntries.length} due outflow${outflowEntries.length === 1 ? '' : 's'} saved!`
            : `Cash Loan inflow + ${outflowEntries.length} due outflow${outflowEntries.length === 1 ? '' : 's'} saved!`
        );
      } else {
        setAmountStr('');
        setDescription('');
        setDescriptionTags([]);
        setDescriptionRailOpen(false);
        setLastAutoDesc(null);
        setSourceKind(undefined);
        setSourceId(undefined);
        setPaymentMethodValue('');
        setLoanDueDates([
          {
            date: cloneDateToOffsetMonth(trimmedInflowDate, 1),
            interestPct: '',
          },
        ]);
        triggerSaveNotification(
          isCreditMode
            ? `Credit record + ${outflowEntries.length} due outflow${outflowEntries.length === 1 ? '' : 's'} added!`
            : `Cash Loan inflow + ${outflowEntries.length} due outflow${outflowEntries.length === 1 ? '' : 's'} added!`
        );
      }
      return;
    }

    // Resolve Payment Method / Card linkage independently of primary Tag
    let resolvedCardId: string | undefined;
    let resolvedPaymentMethodAppId: string | undefined;
    let resolvedIsCardCreditCharge = false;
    const resolvedSourceKind = sourceKind;
    const resolvedSourceId = sourceKind ? sourceId : undefined;

    if (isAdmin && paymentMethodValue.startsWith('card:')) {
      const targetCard = cards.find((c) => c.id === paymentMethodValue.slice(5));
      if (targetCard) {
        resolvedCardId = targetCard.id;
        resolvedIsCardCreditCharge = targetCard.kind === 'credit';
      }
    } else if (paymentMethodValue.startsWith('app:')) {
      const appId = paymentMethodValue.slice(4);
      if (apps.some((a) => a.id === appId)) {
        resolvedPaymentMethodAppId = appId;
      }
    }

    if (editingTx) {
      const trimmedDate = date.trim();
      if (!isValidDateKey(trimmedDate)) {
        setError('Enter a valid calendar date (YYYY-MM-DD between 1970 and 2999).');
        return;
      }

      onSave({
        id: editingTx.id,
        date: trimmedDate,
        description: desc,
        descriptionTags: activeDescTagKeys.length > 0 ? activeDescTagKeys : undefined,
        type,
        amount: amt,
        status: editingTx.status,
        sourceKind: resolvedSourceKind,
        sourceId: resolvedSourceId,
        isLoan: false,
        cardId: resolvedCardId,
        paymentMethodAppId: resolvedPaymentMethodAppId,
        isCardCreditCharge: resolvedIsCardCreditCharge || undefined,
        cardPaymentForCardId: editingTx.cardPaymentForCardId,
      });
      triggerSaveNotification('Transaction updated successfully!');
      return;
    }

    const trimmedDates = dates.map((d) => d.trim());
    if (trimmedDates.length === 0) {
      setError('Add at least one valid calendar date (YYYY-MM-DD between 1970 and 2999).');
      return;
    }
    for (let i = 0; i < trimmedDates.length; i++) {
      if (!isValidDateKey(trimmedDates[i])) {
        setError(
          trimmedDates.length > 1
            ? `Enter a valid calendar date for Date ${i + 1} (YYYY-MM-DD between 1970 and 2999).`
            : 'Enter a valid calendar date (YYYY-MM-DD between 1970 and 2999).'
        );
        return;
      }
    }

    const todayKey = getTodayDateKey();
    onSave({
      date: trimmedDates[0],
      dates: trimmedDates,
      description: desc,
      descriptionTags: activeDescTagKeys.length > 0 ? activeDescTagKeys : undefined,
      type,
      amount: amt,
      status: trimmedDates[0] <= todayKey ? 'confirmed' : 'pending',
      sourceKind: resolvedSourceKind,
      sourceId: resolvedSourceId,
      isLoan: false,
      cardId: resolvedCardId,
      paymentMethodAppId: resolvedPaymentMethodAppId,
      isCardCreditCharge: resolvedIsCardCreditCharge || undefined,
    });

    setAmountStr('');
    setDescription('');
    setDescriptionTags([]);
    setDescriptionRailOpen(false);
    setLastAutoDesc(null);
    setSourceKind(undefined);
    setSourceId(undefined);
    setPaymentMethodValue('');
    setDates([trimmedDates[0]]);
    triggerSaveNotification(
      trimmedDates.length > 1
        ? `${trimmedDates.length} transactions added successfully!`
        : 'Transaction added successfully!'
    );
  };

  const handleOpenTagPicker = (kind: TransactionSourceKind) => {
    setActivePickerKind(kind);
    setError(null);
  };

  const handleSelectTagFromOverlay = (
    kind: TransactionSourceKind,
    id: string,
    itemLabel: string
  ) => {
    setSourceKind(kind);
    setSourceId(id);
    if (!description.trim() || (lastAutoDesc && description === lastAutoDesc)) {
      setDescription(itemLabel);
      setLastAutoDesc(itemLabel);
    }
    setError(null);
    setActivePickerKind(null);
  };

  const handleClearTagSelection = () => {
    setSourceKind(undefined);
    setSourceId(undefined);
    if (lastAutoDesc && description === lastAutoDesc) {
      setDescription('');
      setLastAutoDesc(null);
    }
  };

  const handleBulkSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (parsedBulk.valid.length === 0) {
      setBulkError(
        'Paste at least one valid line (e.g. "15: 5000 Rent", "11-15 5000 Rent", or "2026-11-15: 5000 Rent").'
      );
      return;
    }
    const newTxs = parsedItemsToTransactions(parsedBulk.valid, 'auto', getTodayDateKey());
    onSaveBulk(newTxs);
    setInflowsText('');
    setOutflowsText('');
    setCombinedText('');
    setBulkError(null);
    triggerSaveNotification(
      `${newTxs.length} ${newTxs.length === 1 ? 'transaction' : 'transactions'} added successfully!`
    );
  };

  const handleToggleDescriptionTag = (tagKey: string) => {
    setDescriptionTags((prev) =>
      prev.includes(tagKey) ? prev.filter((k) => k !== tagKey) : [...prev, tagKey]
    );
    setError(null);
  };

  const handleRemoveDescriptionTag = (tagKey: string) => {
    setDescriptionTags((prev) => prev.filter((k) => k !== tagKey));
  };

  const applyNewSourceSelection = (
    kind: TransactionSourceKind,
    id: string,
    itemLabel: string
  ) => {
    if (addTagTarget === 'description') {
      const tagKey = `${kind}:${id}`;
      setDescriptionTags((prev) => (prev.includes(tagKey) ? prev : [...prev, tagKey]));
      setError(null);
      return;
    }
    setSourceKind(kind);
    setSourceId(id);
    if (!description.trim() || (lastAutoDesc && description === lastAutoDesc)) {
      setDescription(itemLabel);
      setLastAutoDesc(itemLabel);
    }
    setActivePickerKind(null);
    setError(null);
  };

  const resolvedSelectedTag = resolveSelectedTag(
    sourceKind,
    sourceId,
    apps,
    categories,
    friends
  );
  const showDockedTag = Boolean(
    resolvedSelectedTag && activePickerKind !== resolvedSelectedTag.kind
  );

  return (
    <LayoutGroup id="tx-modal-tags">
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/50 backdrop-blur-xs p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="tx-modal-title"
    >
      <div
        className={`w-full max-h-[92vh] flex flex-col rounded-t-3xl sm:rounded-2xl bg-white border border-slate-200 shadow-2xl overflow-hidden transition-all ${
          entryMode === 'bulk' ? 'sm:max-w-2xl' : 'sm:max-w-lg'
        }`}
      >
        <div className="sm:hidden w-10 h-1.5 bg-slate-300 rounded-full mx-auto mt-3 shrink-0" />
        <div className="flex items-center justify-between gap-2 px-5 sm:px-6 py-3.5 border-b border-slate-100 shrink-0">
          <h2 id="tx-modal-title" className="font-display text-lg font-bold text-[#0284C7] truncate">
            {editingTx
              ? 'Edit Transaction'
              : entryMode === 'bulk'
                ? 'Bulk Entry'
                : 'New Transaction'}
          </h2>
          <div className="flex items-center gap-1.5 shrink-0">
            {/* Standalone Lavender Loan Switch (hidden when adding a new transaction) */}
            {Boolean(editingTx?.isLoan) && (
              <button
                type="button"
                role="switch"
                aria-checked={isLoan}
                aria-label="Toggle Loan mode"
                title={isLoan ? 'Loan mode active — click to switch off' : 'Switch to Loan mode'}
                onClick={() => {
                  setIsLoan((prev) => {
                    const next = !prev;
                    if (next) {
                      setEntryMode('single');
                      const pickedCard =
                        isAdmin && paymentMethodValue.startsWith('card:')
                          ? creditCards.find((c) => c.id === paymentMethodValue.slice(5))
                          : undefined;
                      const isValidLoanSelection =
                        Boolean(pickedCard) ||
                        (paymentMethodValue.startsWith('app:') &&
                          debtApps.some((a) => a.id === paymentMethodValue.slice(4)));
                      if (!isValidLoanSelection) {
                        setPaymentMethodValue('');
                      } else if (pickedCard?.creditUsageMode === 'credit') {
                        setLoanMode('credit');
                      } else if (pickedCard?.creditUsageMode === 'cash_loan') {
                        setLoanMode('cash');
                      }
                    }
                    return next;
                  });
                  setError(null);
                }}
                className="group min-h-[36px] inline-flex items-center justify-center shrink-0 cursor-pointer focus-visible:outline-none mr-1"
              >
                <span
                  aria-hidden="true"
                  className={`relative inline-flex h-6 w-11 items-center rounded-full border transition-all duration-200 group-focus-visible:ring-2 group-focus-visible:ring-[#c084fc]/60 group-focus-visible:ring-offset-2 ${
                    isLoan
                      ? 'bg-[#c084fc] border-[#c084fc] shadow-[0_0_12px_rgba(192,132,252,0.45)]'
                      : 'bg-[#f3e8ff] border-[#e9d5ff]'
                  }`}
                >
                  <span
                    className={`inline-block h-4.5 w-4.5 rounded-full bg-white shadow-sm transition-transform duration-200 ${
                      isLoan ? 'translate-x-[21px]' : 'translate-x-[2px]'
                    }`}
                  />
                </span>
              </button>
            )}
            {!editingTx && (
              <button
                type="button"
                aria-label={entryMode === 'bulk' ? 'Switch to single entry' : 'Bulk entry'}
                aria-pressed={entryMode === 'bulk'}
                title={entryMode === 'bulk' ? 'Switch to single entry' : 'Bulk entry'}
                onClick={() =>
                  setEntryMode((prev) => {
                    const next = prev === 'bulk' ? 'single' : 'bulk';
                    if (next === 'bulk') setIsLoan(false);
                    return next;
                  })
                }
                className={`w-9 h-9 flex items-center justify-center rounded-xl transition-colors cursor-pointer shrink-0 ${
                  entryMode === 'bulk'
                    ? 'bg-[#E0F4FF] text-[#0369A1] border border-[#31b5ff]'
                    : 'text-slate-500 hover:text-[#0284C7] hover:bg-[#E0F4FF]/60'
                }`}
              >
                <ListPlus className="w-5 h-5" />
              </button>
            )}
            <button
              type="button"
              aria-label="Close modal"
              onClick={onClose}
              className="w-9 h-9 flex items-center justify-center rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer shrink-0"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="p-5 sm:p-6 overflow-y-auto space-y-3.5">
          <AnimatePresence>
            {saveNotification && (
              <motion.div
                initial={{ opacity: 0, y: -8, scale: 0.97 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -6, scale: 0.97 }}
                transition={{ duration: 0.18, ease: 'easeOut' }}
                role="status"
                aria-live="polite"
                className="flex items-center justify-between gap-2.5 rounded-xl bg-emerald-50 border border-emerald-200 px-3.5 py-2.5 text-xs font-semibold text-emerald-700 shadow-xs"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
                  <span className="truncate">{saveNotification}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setSaveNotification(null)}
                  aria-label="Dismiss save notification"
                  className="w-6 h-6 rounded-lg flex items-center justify-center text-emerald-600 hover:bg-emerald-100 transition-colors cursor-pointer shrink-0"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </motion.div>
            )}
          </AnimatePresence>

          {entryMode === 'single' ? (
            <form onSubmit={handleSingleSubmit} className="space-y-3.5">
              {!isLoan ? (
                <div role="group" aria-label="Entry Type">
                  <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-slate-100 border border-slate-200">
                    <button
                      type="button"
                      onClick={() => setType('inflow')}
                      className={`h-10 rounded-lg text-xs sm:text-sm font-semibold transition-colors cursor-pointer ${
                        type === 'inflow'
                          ? 'bg-[#E0F4FF] text-[#0369A1] shadow-xs'
                          : 'text-slate-600 hover:text-gray-700'
                      }`}
                    >
                      IN
                    </button>
                    <button
                      type="button"
                      onClick={() => setType('outflow')}
                      className={`h-10 rounded-lg text-xs sm:text-sm font-semibold transition-colors cursor-pointer ${
                        type === 'outflow'
                          ? 'bg-[#ff0000] text-white shadow-xs'
                          : 'text-slate-600 hover:text-gray-700'
                      }`}
                    >
                      OUT
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-1.5">
                  {/* Cash Loan vs Credit Toggle (auto-locked when selected card specifies Credit or Cash Loan only) */}
                  {(() => {
                    const cardForcedMode =
                      selectedCard?.kind === 'credit' &&
                      selectedCard.creditUsageMode &&
                      selectedCard.creditUsageMode !== 'both'
                        ? selectedCard.creditUsageMode
                        : null;
                    const cashDisabled = cardForcedMode === 'credit';
                    const creditDisabled = cardForcedMode === 'cash_loan';

                    return (
                      <>
                        <div
                          role="group"
                          aria-label="Loan Mode"
                          className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-slate-100 border border-slate-200"
                        >
                          <button
                            type="button"
                            role="radio"
                            aria-checked={loanMode === 'cash'}
                            disabled={cashDisabled}
                            onClick={() => {
                              if (cashDisabled) return;
                              setLoanMode('cash');
                              setError(null);
                            }}
                            className={`h-9 rounded-lg text-xs font-semibold transition-colors ${
                              cashDisabled
                                ? 'opacity-40 cursor-not-allowed text-slate-400'
                                : loanMode === 'cash'
                                  ? 'bg-[#fae6ff] text-[#7e22ce] border border-[#d89ce8] shadow-xs cursor-pointer'
                                  : 'text-slate-600 hover:text-slate-900 cursor-pointer'
                            }`}
                          >
                            Cash Loan
                          </button>
                          <button
                            type="button"
                            role="radio"
                            aria-checked={loanMode === 'credit'}
                            disabled={creditDisabled}
                            onClick={() => {
                              if (creditDisabled) return;
                              setLoanMode('credit');
                              setError(null);
                            }}
                            className={`h-9 rounded-lg text-xs font-semibold transition-colors ${
                              creditDisabled
                                ? 'opacity-40 cursor-not-allowed text-slate-400'
                                : loanMode === 'credit'
                                  ? 'bg-slate-700 text-white shadow-xs cursor-pointer'
                                  : 'text-slate-600 hover:text-slate-900 cursor-pointer'
                            }`}
                          >
                            Credit
                          </button>
                        </div>
                        {cardForcedMode && selectedCard && (
                          <p className="text-[11px] text-slate-500 px-0.5">
                            Auto-set to{' '}
                            <strong className="font-semibold text-slate-700">
                              {cardForcedMode === 'cash_loan' ? 'Cash Loan' : 'Credit'}
                            </strong>{' '}
                            by {selectedCard.name}.
                          </p>
                        )}
                      </>
                    );
                  })()}
                </div>
              )}

              {/* Tags Selector (opens centered floating tag overlay) */}
              <div role="group" aria-label="Option: App, Category, or Friend">
                <div className="grid grid-cols-3 gap-2 p-1 rounded-xl bg-slate-100 border border-slate-200">
                  <button
                    type="button"
                    aria-pressed={activePickerKind === 'app' || sourceKind === 'app'}
                    onClick={() => handleOpenTagPicker('app')}
                    className={`h-10 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                      (activePickerKind ?? sourceKind) === 'app'
                        ? 'bg-[#E0F4FF] text-[#0369A1] shadow-xs'
                        : 'text-slate-600 hover:text-gray-700'
                    }`}
                  >
                    <AppWindow className="w-3.5 h-3.5 shrink-0" />
                    <span>App</span>
                  </button>
                  <button
                    type="button"
                    aria-pressed={activePickerKind === 'category' || sourceKind === 'category'}
                    onClick={() => handleOpenTagPicker('category')}
                    className={`h-10 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                      (activePickerKind ?? sourceKind) === 'category'
                        ? 'bg-[#E0F4FF] text-[#0369A1] shadow-xs'
                        : 'text-slate-600 hover:text-gray-700'
                    }`}
                  >
                    <Tag className="w-3.5 h-3.5 shrink-0" />
                    <span>Category</span>
                  </button>
                  <button
                    type="button"
                    aria-pressed={activePickerKind === 'friend' || sourceKind === 'friend'}
                    onClick={() => handleOpenTagPicker('friend')}
                    className={`h-10 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                      (activePickerKind ?? sourceKind) === 'friend'
                        ? 'bg-[#E0F4FF] text-[#0369A1] shadow-xs'
                        : 'text-slate-600 hover:text-gray-700'
                    }`}
                  >
                    <Users className="w-3.5 h-3.5 shrink-0" />
                    <span>Friend</span>
                  </button>
                </div>
              </div>

              {/* Compact Same-Row Pair: Amount (with docked tag before ₱) + Date */}
              <div className="flex flex-row items-end gap-2.5">
                <div className="flex-1 min-w-0">
                  <label
                    htmlFor="tx-amount"
                    className="block text-xs font-semibold text-slate-700 mb-1.5"
                  >
                    {isLoan ? 'Loan Amount (₱)' : 'Amount (₱)'}
                  </label>
                  <div className="flex items-center h-11 rounded-xl bg-slate-50 border border-slate-200 focus-within:border-[#31b5ff] transition-colors">
                    {showDockedTag && resolvedSelectedTag && (
                      <div className="pl-2.5 pr-1 flex items-center shrink-0">
                        <DockedAmountTagButton
                          resolvedTag={resolvedSelectedTag}
                          onClick={() => setActivePickerKind(resolvedSelectedTag.kind)}
                        />
                      </div>
                    )}
                    <span
                      className={`text-sm font-mono text-slate-500 select-none shrink-0 ${
                        showDockedTag && resolvedSelectedTag
                          ? 'pl-0.5 pr-1.5'
                          : 'pl-3 pr-1.5'
                      }`}
                    >
                      ₱
                    </span>
                    <input
                      id="tx-amount"
                      type="text"
                      inputMode="decimal"
                      placeholder="0.00"
                      value={amountStr}
                      onChange={(e) => {
                        setAmountStr(e.target.value);
                        setError(null);
                      }}
                      className="flex-1 min-w-0 h-full pr-2.5 bg-transparent text-sm font-mono tabular-nums text-gray-600 placeholder:text-slate-400 focus:outline-none"
                    />
                  </div>
                </div>

                <div className="flex items-end gap-1.5 shrink-0">
                  <div className="w-[136px] sm:w-[164px]">
                    <label
                      htmlFor={isLoan ? 'tx-loan-inflow-date' : editingTx ? 'tx-date' : 'tx-date-0'}
                      className="block text-xs font-semibold text-slate-700 mb-1.5 truncate"
                    >
                      {isLoan ? 'Loan Date' : 'Date'}
                    </label>
                    <input
                      id={isLoan ? 'tx-loan-inflow-date' : editingTx ? 'tx-date' : 'tx-date-0'}
                      type="date"
                      min="1970-01-01"
                      max="2999-12-31"
                      aria-label={isLoan ? 'Loan Date' : 'Date 1'}
                      value={isLoan ? loanInflowDate : editingTx ? date : dates[0] ?? ''}
                      onChange={(e) => {
                        if (isLoan) {
                          setLoanInflowDate(e.target.value);
                        } else if (editingTx) {
                          setDate(e.target.value);
                        } else {
                          handleChangeDateAt(0, e.target.value);
                        }
                        setError(null);
                      }}
                      className="w-full h-11 px-2 sm:px-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs sm:text-sm font-mono tabular-nums text-gray-600 focus:outline-none focus:border-[#31b5ff]"
                    />
                  </div>

                  {!isLoan && !editingTx && (
                    <button
                      type="button"
                      onClick={handleAddDate}
                      aria-label="Add another date"
                      title="Add another date"
                      className="w-11 h-11 rounded-xl border border-dashed border-slate-300 bg-slate-50/70 hover:border-[#31b5ff] hover:bg-[#E0F4FF]/50 text-[#0284C7] flex items-center justify-center shrink-0 transition-colors cursor-pointer"
                    >
                      <Plus className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>

              {/* Extra dates (when added via + beside Date) OR Loan Due Dates */}
              {isLoan ? (
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-700">
                      {loanDueDates.length > 1
                        ? `Due Dates (${loanDueDates.length})`
                        : 'Due Date'}
                    </span>
                    {loanCalculation.validTotal > 0 && (
                      <span className="text-[11px] font-mono tabular-nums text-slate-500">
                        Split Principal: {formatPeso(loanCalculation.splitPrincipal)} / due
                      </span>
                    )}
                  </div>

                  <div className="space-y-2">
                    {loanDueDates.map((item, idx) => {
                      const calc = loanCalculation.installments[idx];
                      return (
                        <div
                          key={idx}
                          className="rounded-xl border border-slate-200 bg-slate-50/70 p-2.5 space-y-1.5"
                        >
                          <div className="flex items-end gap-1.5 sm:gap-2">
                            <div className="flex-1 min-w-[120px]">
                              <label
                                htmlFor={`tx-loan-due-${idx}`}
                                className="block text-[11px] font-semibold text-slate-500 mb-1"
                              >
                                Due Date {idx + 1}
                              </label>
                              <input
                                id={`tx-loan-due-${idx}`}
                                type="date"
                                min="1970-01-01"
                                max="2999-12-31"
                                aria-label={`Due Date ${idx + 1}`}
                                value={item.date}
                                onChange={(e) =>
                                  handleChangeLoanDueDateAt(idx, e.target.value)
                                }
                                className="w-full h-10 px-2 sm:px-2.5 rounded-lg bg-white border border-slate-200 text-xs sm:text-sm font-mono tabular-nums text-gray-600 focus:outline-none focus:border-[#31b5ff]"
                              />
                            </div>

                            <div className="w-[76px] sm:w-24 shrink-0">
                              <label
                                htmlFor={`tx-loan-interest-${idx}`}
                                className="block text-[11px] font-semibold text-slate-500 mb-1"
                              >
                                Interest (%)
                              </label>
                              <div className="relative">
                                <input
                                  id={`tx-loan-interest-${idx}`}
                                  type="text"
                                  inputMode="decimal"
                                  placeholder="0"
                                  aria-label={`Interest percentage for Due Date ${idx + 1}`}
                                  value={item.interestPct}
                                  onChange={(e) =>
                                    handleChangeLoanInterestAt(idx, e.target.value)
                                  }
                                  className="w-full h-10 pl-2 pr-5 sm:pl-2.5 sm:pr-6 rounded-lg bg-white border border-slate-200 text-xs sm:text-sm font-mono tabular-nums text-gray-600 placeholder:text-slate-400 focus:outline-none focus:border-[#31b5ff]"
                                />
                                <span className="absolute right-2 top-1/2 -translate-y-1/2 text-xs font-mono text-slate-400 pointer-events-none">
                                  %
                                </span>
                              </div>
                            </div>

                            {idx === loanDueDates.length - 1 && (
                              <button
                                type="button"
                                onClick={handleAddLoanDueDate}
                                aria-label="Add due date"
                                title="Add due date"
                                className="w-10 h-10 rounded-lg border border-dashed border-[#c084fc] bg-[#fae6ff]/70 hover:border-[#a855f7] hover:bg-[#fae6ff] text-[#7e22ce] flex items-center justify-center shrink-0 transition-colors cursor-pointer"
                              >
                                <Plus className="w-4 h-4" />
                              </button>
                            )}

                            {loanDueDates.length > 1 && (
                              <button
                                type="button"
                                onClick={() => handleRemoveLoanDueDateAt(idx)}
                                aria-label={`Remove Due Date ${idx + 1}`}
                                title={`Remove Due Date ${idx + 1}`}
                                className="w-10 h-10 rounded-lg border border-rose-200 bg-rose-50/70 hover:bg-rose-100 text-[#ff0000] flex items-center justify-center shrink-0 transition-colors cursor-pointer"
                              >
                                <X className="w-4 h-4" />
                              </button>
                            )}
                          </div>

                          {loanCalculation.validTotal > 0 && calc && (
                            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono tabular-nums text-slate-500 pt-0.5 px-0.5">
                              <span>
                                Principal: {formatPeso(calc.principal)}
                                {calc.pct > 0 &&
                                  ` + ${calc.pct}% (${formatPeso(calc.interestAmount)})`}
                              </span>
                              <span className="font-semibold text-[#ff0000]">
                                Outflow: -{formatPeso(calc.totalDue)}
                              </span>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  {loanCalculation.validTotal > 0 && (
                    <div className="rounded-xl bg-[#fae6ff] border border-[#e6b8f5] px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 text-xs font-mono tabular-nums">
                      <span className="text-slate-700 font-sans font-medium">
                        Principal Borrowed:{' '}
                        <strong className="font-mono text-slate-900">
                          {formatPeso(loanCalculation.validTotal)}
                        </strong>
                      </span>
                      <span className="text-slate-700 font-sans font-medium">
                        Cashflow Due Outflows:{' '}
                        <strong className="font-mono text-[#ff0000]">
                          -{formatPeso(loanCalculation.totalRepayment)}
                        </strong>
                      </span>
                    </div>
                  )}
                </div>
              ) : !editingTx && dates.length > 1 ? (
                <div className="space-y-2">
                  {dates.slice(1).map((d, extraIdx) => {
                    const idx = extraIdx + 1;
                    return (
                      <div key={idx} className="flex items-center gap-2">
                        <label
                          htmlFor={`tx-date-${idx}`}
                          className="text-xs font-semibold text-slate-500 w-14 shrink-0"
                        >
                          Date {idx + 1}
                        </label>
                        <input
                          id={`tx-date-${idx}`}
                          type="date"
                          min="1970-01-01"
                          max="2999-12-31"
                          aria-label={`Date ${idx + 1}`}
                          value={d}
                          onChange={(e) => handleChangeDateAt(idx, e.target.value)}
                          className="flex-1 min-w-0 h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 text-xs sm:text-sm font-mono tabular-nums text-gray-600 focus:outline-none focus:border-[#31b5ff]"
                        />
                        <button
                          type="button"
                          onClick={() => handleRemoveDateAt(idx)}
                          aria-label={`Remove Date ${idx + 1}`}
                          title={`Remove Date ${idx + 1}`}
                          className="w-10 h-10 rounded-xl border border-rose-200 bg-rose-50/70 hover:bg-rose-100 text-[#ff0000] flex items-center justify-center shrink-0 transition-colors cursor-pointer"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              ) : null}

              {/* Payment Method / Card or Loan Source Selector (hidden when adding a new non-loan entry) */}
              {(Boolean(editingTx) || isLoan) && (
                <div>
                  <label
                    htmlFor="tx-payment-method"
                    className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 mb-1.5"
                  >
                    {isLoan ? (
                      <CreditCard className="w-3.5 h-3.5 text-[#a855f7] shrink-0" />
                    ) : (
                      <Landmark className="w-3.5 h-3.5 text-[#31b5ff] shrink-0" />
                    )}
                    <span>
                      {isLoan ? 'Credit Card / Loan App' : 'Payment Method (Bank / Card)'}
                    </span>
                  </label>
                  <select
                    id="tx-payment-method"
                    value={paymentMethodValue}
                    onChange={(e) => {
                      const nextVal = e.target.value;
                      setPaymentMethodValue(nextVal);
                      if (nextVal.startsWith('card:')) {
                        recordRecentUse('card', nextVal.slice(5));
                      } else if (nextVal.startsWith('app:')) {
                        recordRecentUse('app', nextVal.slice(4));
                      }
                      if (isLoan && nextVal.startsWith('card:')) {
                        const pickedCard = creditCards.find(
                          (c) => c.id === nextVal.slice(5)
                        );
                        if (pickedCard?.creditUsageMode === 'credit') {
                          setLoanMode('credit');
                        } else if (pickedCard?.creditUsageMode === 'cash_loan') {
                          setLoanMode('cash');
                        }
                      }
                      setError(null);
                    }}
                    className="w-full h-11 px-3 rounded-xl bg-slate-50 border border-slate-200 text-xs sm:text-sm font-medium text-gray-700 focus:outline-none focus:border-[#31b5ff] cursor-pointer"
                  >
                    <option value="">Not set (Default blue bank icon)</option>
                    {isLoan ? (
                      <>
                        {isAdmin && creditCards.length > 0 && (
                          <optgroup label="Credit Cards">
                            {creditCards.map((card) => (
                              <option key={card.id} value={`card:${card.id}`}>
                                {cardDisplayMap.get(card.id) ?? card.name}
                              </option>
                            ))}
                          </optgroup>
                        )}
                        {debtApps.length > 0 && (
                          <optgroup label="Loan / Debt Apps">
                            {debtApps.map((app) => (
                              <option key={app.id} value={`app:${app.id}`}>
                                {debtAppDisplayMap.get(app.id) ?? app.name}
                              </option>
                            ))}
                          </optgroup>
                        )}
                        {savingsApps.length > 0 && (
                          <optgroup label="Bank / Wallet Accounts">
                            {savingsApps.map((app) => (
                              <option key={app.id} value={`app:${app.id}`}>
                                {app.name}
                              </option>
                            ))}
                          </optgroup>
                        )}
                      </>
                    ) : (
                      <>
                        {isAdmin && sortedCards.length > 0 && (
                          <optgroup label="Credit & Debit Cards">
                            {sortedCards.map((card) => (
                              <option key={card.id} value={`card:${card.id}`}>
                                {cardDisplayMap.get(card.id) ?? card.name}
                              </option>
                            ))}
                          </optgroup>
                        )}
                        {savingsApps.length > 0 && (
                          <optgroup label="Bank / Wallet Accounts">
                            {savingsApps.map((app) => (
                              <option key={app.id} value={`app:${app.id}`}>
                                {app.name}
                              </option>
                            ))}
                          </optgroup>
                        )}
                        {debtApps.length > 0 && (
                          <optgroup label="Loan / Debt Apps">
                            {debtApps.map((app) => (
                              <option key={app.id} value={`app:${app.id}`}>
                                {debtAppDisplayMap.get(app.id) ?? app.name}
                              </option>
                            ))}
                          </optgroup>
                        )}
                      </>
                    )}
                  </select>
                  {activeCreditAvailability && (() => {
                    const deductsCredit = isLoan || type === 'outflow';
                    const projectedAfter =
                      deductsCredit && parsedDraftAmount > 0
                        ? roundCurrency(activeCreditAvailability.availableCredit - parsedDraftAmount)
                        : null;
                    const isOverLimit = projectedAfter !== null && projectedAfter < 0;
                    return (
                      <div className="mt-2 rounded-xl border border-sky-100 bg-[#F0F9FF]/80 px-3 py-2 flex flex-wrap items-center justify-between gap-2">
                        <div className="inline-flex items-center gap-2 min-w-0">
                          {activeCreditAvailability.kind === 'card' ? (
                            <MiniCardArtwork
                              presetId={activeCreditAvailability.card.presetId}
                              className="w-6 h-4 shrink-0"
                            />
                          ) : (
                            <UserAppLogo
                              app={activeCreditAvailability.app}
                              sizeClass="w-5 h-5 rounded-md shrink-0"
                              textClass="text-[8px] font-bold"
                            />
                          )}
                          <span className="text-xs font-semibold text-slate-700 truncate">
                            {activeCreditAvailability.name}
                          </span>
                        </div>
                        <div className="inline-flex flex-wrap items-center gap-1.5 text-xs font-mono tabular-nums">
                          <span className="text-[11px] font-sans font-medium text-slate-500">
                            Available Credit:
                          </span>
                          <span className="font-bold text-[#0284C7]">
                            {formatPeso(activeCreditAvailability.availableCredit)}
                          </span>
                          {activeCreditAvailability.creditLimit > 0 && (
                            <span className="text-[11px] text-slate-400">
                              / {formatPeso(activeCreditAvailability.creditLimit)}
                            </span>
                          )}
                          {projectedAfter !== null && (
                            <span
                              className={`text-[11px] font-semibold ${
                                isOverLimit ? 'text-[#ff0000]' : 'text-emerald-600'
                              }`}
                            >
                              ({isOverLimit
                                ? `Over by ${formatPeso(Math.abs(projectedAfter))}`
                                : `After ${formatPeso(projectedAfter)}`})
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })()}
                  {!isLoan && selectedCard && (
                    <p className="mt-1.5 text-[11px] text-slate-500">
                      {selectedCard.kind === 'credit'
                        ? (() => {
                            const refDate = editingTx ? date : dates[0] ?? '';
                            const computedDue = isValidDateKey(refDate)
                              ? computeCreditCardChargeDueDate(selectedCard, refDate)
                              : null;
                            return type === 'outflow' && !editingTx && computedDue
                              ? `Credit card charge — only the due-date outflow (${formatShortDueDate(computedDue)}) will appear in Cashflow; happening date is excluded.`
                              : 'Credit card charge — reduces Available Credit and schedules due-date outflow on the card’s assigned due date.';
                          })()
                        : 'Debit card charge — deducts Cash/Bank and linked account balance in real time.'}
                    </p>
                  )}
                </div>
              )}

              {/* Description */}
              <div>
                <label
                  htmlFor="tx-desc"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  Description
                </label>
                <DescriptionTagInputBox
                  inputId="tx-desc"
                  value={description}
                  placeholder={
                    isLoan
                      ? 'e.g. Emergency Cash, Phone Installment'
                      : 'e.g. Client Retainer, Electric Bill, Car Loan 8/12'
                  }
                  selectedTagKeys={descriptionTags}
                  isRailOpen={descriptionRailOpen}
                  apps={apps}
                  categories={categories}
                  friends={friends}
                  leadingBadge={
                    isLoan ? (
                      <span className="px-2 py-0.5 rounded-md bg-[#fae6ff] border border-[#e2adf5] text-slate-900 text-xs font-bold shrink-0 select-none">
                        loan
                      </span>
                    ) : undefined
                  }
                  onChangeValue={(nextVal) => {
                    setDescription(nextVal);
                    setError(null);
                  }}
                  onToggleRail={() => setDescriptionRailOpen((prev) => !prev)}
                  onRemoveTag={handleRemoveDescriptionTag}
                />
              </div>

              {error && (
                <div className="flex items-center gap-2 text-xs text-[#ff0000] bg-rose-50 border border-rose-200 rounded-xl px-3.5 py-2.5">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{error}</span>
                </div>
              )}

              <div className="flex items-center justify-end gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-5 py-3 min-h-[44px] rounded-[14px] lg-glass-control text-sm font-semibold text-[#525866] cursor-pointer"
                >
                  {saveNotification ? 'Close' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  className="px-6 py-3 min-h-[44px] rounded-full lg-btn-primary font-semibold text-sm cursor-pointer"
                >
                  {isLoan
                    ? editingTx
                      ? `Save ${1 + loanDueDates.length} loan entries`
                      : `Add ${1 + loanDueDates.length} loan entries`
                    : editingTx
                      ? 'Save changes'
                      : dates.length > 1
                        ? `Add ${dates.length} entries`
                        : 'Add entry'}
                </button>
              </div>
            </form>
          ) : (
            <form onSubmit={handleBulkSubmit} className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="inline-flex p-1 rounded-lg bg-slate-100 border border-slate-200">
                  <button
                    type="button"
                    onClick={() => setBulkFormat('split')}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                      bulkFormat === 'split'
                        ? 'bg-white text-[#0284C7] shadow-xs'
                        : 'text-slate-600 hover:text-gray-700'
                    }`}
                  >
                    Split Blocks
                  </button>
                  <button
                    type="button"
                    onClick={() => setBulkFormat('combined')}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                      bulkFormat === 'combined'
                        ? 'bg-white text-[#0284C7] shadow-xs'
                        : 'text-slate-600 hover:text-gray-700'
                    }`}
                  >
                    Combined Block
                  </button>
                </div>

                {/* Month Selector replacing Status */}
                <div className="flex items-center gap-1.5">
                  <label htmlFor="modal-bulk-month" className="text-xs font-semibold text-slate-600">
                    Month:
                  </label>
                  <select
                    id="modal-bulk-month"
                    value={bulkMonth}
                    onChange={(e) => setBulkMonth(Number(e.target.value))}
                    className="h-9 px-2.5 rounded-lg bg-slate-50 border border-slate-200 text-xs font-medium text-gray-600 focus:outline-none focus:border-[#31b5ff] cursor-pointer"
                  >
                    {Array.from({ length: 12 }, (_, idx) => {
                      const m = idx + 1;
                      return (
                        <option key={m} value={m}>
                          {getMonthName(m)}
                        </option>
                      );
                    })}
                  </select>
                  <input
                    type="number"
                    aria-label="Bulk entry year"
                    min={MIN_YEAR}
                    max={MAX_YEAR}
                    value={bulkYear}
                    onChange={(e) => setBulkYear(Number(e.target.value) || 2026)}
                    className="w-20 h-9 px-2 rounded-lg bg-slate-50 border border-slate-200 text-xs font-mono tabular-nums text-gray-600 focus:outline-none focus:border-[#31b5ff]"
                  />
                </div>
              </div>

              <p className="text-xs text-slate-500">
                Applies to{' '}
                <strong className="text-gray-600">{formatMonthLabel(selectedBulkMonthKey)}</strong>{' '}
                for day-only dates (<code className="font-mono text-gray-600">15 5000 Rent</code>),
                or automatically reads dates with months/dashes (
                <code className="font-mono text-gray-600">11-15</code>,{' '}
                <code className="font-mono text-gray-600">Nov 15</code>,{' '}
                <code className="font-mono text-gray-600">2026-11-15</code>).
              </p>

              {bulkFormat === 'split' ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-emerald-700 mb-1.5">
                      Receivables / Inflows (+)
                    </label>
                    <textarea
                      rows={6}
                      value={inflowsText}
                      onChange={(e) => {
                        setInflowsText(e.target.value);
                        setBulkError(null);
                      }}
                      placeholder={'5: 25000 Client Payment\n11-15 12500 Side Project\nNov 20 5000 Bonus'}
                      className="w-full p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs font-mono text-gray-600 placeholder:text-slate-400 focus:outline-none focus:border-[#31b5ff]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#ff0000] mb-1.5">
                      Payables / Outflows (-)
                    </label>
                    <textarea
                      rows={6}
                      value={outflowsText}
                      onChange={(e) => {
                        setOutflowsText(e.target.value);
                        setBulkError(null);
                      }}
                      placeholder={'1 15000 Rent\n10: 2500 Internet\n12-05: 8400 Car Loan 8/12'}
                      className="w-full p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs font-mono text-gray-600 placeholder:text-slate-400 focus:outline-none focus:border-[#31b5ff]"
                    />
                  </div>
                </div>
              ) : (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Combined Text (use Receivables: / Payables: headers)
                  </label>
                  <textarea
                    rows={7}
                    value={combinedText}
                    onChange={(e) => {
                      setCombinedText(e.target.value);
                      setBulkError(null);
                    }}
                    placeholder={
                      'Receivables:\n5: 25000 Client Payment\n\nPayables:\n1 15000 Rent\n12-05 8400 Car Loan 9/12'
                    }
                    className="w-full p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs font-mono text-gray-600 placeholder:text-slate-400 focus:outline-none focus:border-[#31b5ff]"
                  />
                </div>
              )}

              {parsedBulk.all.length > 0 && (
                <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="inline-flex items-center gap-1.5 text-emerald-700 font-semibold">
                      <CheckCircle2 className="w-4 h-4" />
                      {parsedBulk.valid.length} valid{' '}
                      {parsedBulk.valid.length === 1 ? 'entry' : 'entries'}
                    </span>
                    {parsedBulk.invalid.length > 0 && (
                      <span className="text-[#ff0000] font-medium">
                        {parsedBulk.invalid.length} invalid lines
                      </span>
                    )}
                  </div>

                  <div className="max-h-36 overflow-y-auto divide-y divide-slate-200 text-xs font-mono">
                    {parsedBulk.all.map((item, idx) => (
                      <div key={idx} className="py-1.5 flex items-center justify-between gap-3">
                        {item.valid ? (
                          <>
                            <div className="flex items-center gap-2 min-w-0">
                              <span className="text-slate-500 shrink-0">{item.date}</span>
                              <span className="text-gray-600 font-sans truncate">
                                {item.description}
                              </span>
                            </div>
                            <span
                              className={`shrink-0 font-semibold ${
                                item.type === 'inflow' ? 'text-emerald-700' : 'text-[#ff0000]'
                              }`}
                            >
                              {item.type === 'inflow' ? '+' : '-'}
                              {formatPeso(item.amount!)}
                            </span>
                          </>
                        ) : (
                          <span className="text-[#ff0000]">
                            Line {item.lineNumber}: {item.error}
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {bulkError && (
                <div className="flex items-center gap-2 text-xs text-[#ff0000] bg-rose-50 border border-rose-200 rounded-xl px-3.5 py-2.5">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{bulkError}</span>
                </div>
              )}

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-5 py-3 min-h-[44px] rounded-[14px] lg-glass-control text-sm font-semibold text-[#525866] cursor-pointer"
                >
                  {saveNotification ? 'Close' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  disabled={parsedBulk.valid.length === 0}
                  className="px-6 py-3 min-h-[44px] rounded-full lg-btn-primary disabled:opacity-40 disabled:cursor-not-allowed font-semibold text-sm cursor-pointer"
                >
                  Add {parsedBulk.valid.length > 0 ? `${parsedBulk.valid.length} entries` : 'entries'}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>

    <FloatingTagOverlay
      activeKind={activePickerKind}
      selectedKind={sourceKind}
      selectedId={sourceId}
      apps={apps}
      categories={categories}
      friends={friends}
      onSelect={handleSelectTagFromOverlay}
      onClearSelection={handleClearTagSelection}
      onRequestAdd={(kind) => {
        setAddTagTarget('primary');
        if (kind === 'app') setAddAppModalOpen(true);
        else if (kind === 'category') setAddCategoryModalOpen(true);
        else setAddFriendModalOpen(true);
      }}
      onClose={() => setActivePickerKind(null)}
    />

    <DescriptionTagRail
      isOpen={descriptionRailOpen && entryMode === 'single'}
      isSubModalOpen={addAppModalOpen || addCategoryModalOpen || addFriendModalOpen}
      selectedTagKeys={descriptionTags}
      apps={apps}
      categories={categories}
      friends={friends}
      onToggleTag={handleToggleDescriptionTag}
      onRequestAddTag={(kind) => {
        setAddTagTarget('description');
        if (kind === 'app') setAddAppModalOpen(true);
        else if (kind === 'category') setAddCategoryModalOpen(true);
        else setAddFriendModalOpen(true);
      }}
      onClose={() => setDescriptionRailOpen(false)}
    />

    <AppAccountModal
      isOpen={addAppModalOpen}
      editingApp={null}
      defaultKind="savings"
      onClose={() => setAddAppModalOpen(false)}
      onSave={(newApp) => {
        onSaveApp(newApp);
        applyNewSourceSelection('app', newApp.id, newApp.name);
      }}
    />

    <CategoryModal
      isOpen={addCategoryModalOpen}
      editingCategory={null}
      onClose={() => setAddCategoryModalOpen(false)}
      onSave={(newCat) => {
        onSaveCategory(newCat);
        applyNewSourceSelection('category', newCat.id, newCat.name);
      }}
    />

    <FriendModal
      isOpen={addFriendModalOpen}
      editingFriend={null}
      onClose={() => setAddFriendModalOpen(false)}
      onSave={(newFriend) => {
        onSaveFriend(newFriend);
        applyNewSourceSelection('friend', newFriend.id, newFriend.name);
      }}
    />
    </LayoutGroup>
  );
};
