import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, LayoutGroup, motion } from 'motion/react';
import {
  AlertCircle,
  AppWindow,
  CheckCircle2,
  CreditCard,
  Landmark,
  Plus,
  Tag,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import {
  FinanceBankTransaction,
  Transaction,
  TransactionSourceKind,
  UserApp,
  UserCard,
  UserCategory,
  UserFriend,
} from '../types/ledger';
import {
  MiniCardArtwork,
  computeRealTimeCreditCardAvailable,
  computeRealTimeDebtAppAvailable,
  type RealTimeCreditAvailability,
} from '../utils/cardManagement';
import { UserAppLogo } from '../utils/phAppsCatalog';
import { cloneDateToOffsetMonth, getTodayDateKey, isValidDateKey } from '../utils/date';
import { formatPeso, parseNumericInput } from '../utils/currency';
import { createTransactionId } from '../utils/parser';
import {
  parseLoanInterestFromDescription,
  stripLoanDueSuffix,
} from '../utils/loanGroup';
import { AppAccountModal } from './AppAccountModal';
import { CategoryModal } from './CategoryModal';
import { ConfirmDeleteModal } from './ConfirmDeleteModal';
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

interface LoanDueDraft {
  id?: string;
  date: string;
  interestPct: string;
  hearted?: boolean;
  createdAt?: number;
}

interface LoanEditModalProps {
  isOpen: boolean;
  inflowTx: Transaction | null;
  dueOutflows: Transaction[];
  loanGroupId: string;
  existingIds: string[];
  isAdmin?: boolean;
  apps: UserApp[];
  categories: UserCategory[];
  friends: UserFriend[];
  cards?: UserCard[];
  transactions?: Transaction[];
  financeTransactions?: FinanceBankTransaction[];
  hiddenIds?: Set<string>;
  defaultTodayKey?: string;
  defaultSavingsAppId?: string;
  onClose: () => void;
  onSaveLoanGroup: (payload: {
    replaceIds: string[];
    entries: Transaction[];
    hasExplicitSource: boolean;
  }) => void;
  onSaveApp: (app: UserApp) => void;
  onSaveCategory: (category: UserCategory) => void;
  onSaveFriend: (friend: UserFriend) => void;
}

const roundCurrency = (val: number): number => Math.round(val * 100) / 100;

export const LoanEditModal: React.FC<LoanEditModalProps> = ({
  isOpen,
  inflowTx,
  dueOutflows,
  loanGroupId,
  existingIds,
  isAdmin = false,
  apps,
  categories,
  friends,
  cards = [],
  transactions = [],
  financeTransactions = [],
  hiddenIds,
  defaultTodayKey,
  defaultSavingsAppId,
  onClose,
  onSaveLoanGroup,
  onSaveApp,
  onSaveCategory,
  onSaveFriend,
}) => {
  const [amountStr, setAmountStr] = useState('');
  const [description, setDescription] = useState('');
  const [descriptionTags, setDescriptionTags] = useState<string[]>([]);
  const [descriptionRailOpen, setDescriptionRailOpen] = useState(false);
  const [addTagTarget, setAddTagTarget] = useState<'primary' | 'description'>('primary');
  const [inflowDate, setInflowDate] = useState('');
  const [loanMode, setLoanMode] = useState<'cash' | 'credit'>('cash');
  const [loanDepositBankId, setLoanDepositBankId] = useState<string>('');
  const [dueDrafts, setDueDrafts] = useState<LoanDueDraft[]>([]);
  const [sourceKind, setSourceKind] = useState<TransactionSourceKind | undefined>(undefined);
  const [sourceId, setSourceId] = useState<string | undefined>(undefined);
  const [paymentMethodValue, setPaymentMethodValue] = useState<string>('');
  const [lastAutoDesc, setLastAutoDesc] = useState<string | null>(null);
  const [activePickerKind, setActivePickerKind] = useState<TransactionSourceKind | null>(null);
  const [addAppModalOpen, setAddAppModalOpen] = useState(false);
  const [addCategoryModalOpen, setAddCategoryModalOpen] = useState(false);
  const [addFriendModalOpen, setAddFriendModalOpen] = useState(false);
  const [pendingRemoveIdx, setPendingRemoveIdx] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saveNotification, setSaveNotification] = useState<string | null>(null);
  const notificationTimerRef = useRef<number | null>(null);
  const trackedReplaceIdsRef = useRef<string[]>(existingIds);
  const trackedInflowIdRef = useRef<string | undefined>(inflowTx?.id);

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
    const today = getTodayDateKey();
    const seed = inflowTx ?? dueOutflows[0] ?? null;
    const initialDescTags = seed?.descriptionTags ?? [];
    const resolvedInitialTags = resolveDescriptionTags(
      initialDescTags,
      apps,
      categories,
      friends
    );
    const autoFallbackDesc = formatAutoDescriptionFromTags(resolvedInitialTags);

    if (inflowTx) {
      setAmountStr(String(inflowTx.amount));
      setDescription(
        autoFallbackDesc && inflowTx.description.trim() === autoFallbackDesc
          ? ''
          : inflowTx.description
      );
      setInflowDate(inflowTx.date);
    } else {
      const storedPrincipal = dueOutflows.find(
        (item) => item.loanPrincipalAmount !== undefined && item.loanPrincipalAmount > 0
      )?.loanPrincipalAmount;
      let recoveredPrincipal = storedPrincipal ?? 0;
      if (!recoveredPrincipal && dueOutflows.length > 0) {
        // Recover principal from total outflows when editing legacy outflow-only loans
        const totalOutflows = dueOutflows.reduce((sum, item) => sum + item.amount, 0);
        const totalInterestRate = dueOutflows.reduce((sum, item) => {
          const pct =
            item.loanInterestPct ?? parseLoanInterestFromDescription(item.description) ?? 0;
          return sum + Math.max(0, pct) / 100;
        }, 0);
        recoveredPrincipal = roundCurrency(
          totalInterestRate > 0 ? totalOutflows / (1 + totalInterestRate) : totalOutflows
        );
      }
      setAmountStr(recoveredPrincipal > 0 ? String(recoveredPrincipal) : '');
      const stripped = seed ? stripLoanDueSuffix(seed.description) : '';
      setDescription(
        autoFallbackDesc && stripped.trim() === autoFallbackDesc ? '' : stripped
      );
      setInflowDate(seed?.date ?? today);
    }
    setDescriptionTags(initialDescTags);

    setDueDrafts(
      dueOutflows.map((item) => {
        const pct =
          item.loanInterestPct ?? parseLoanInterestFromDescription(item.description);
        return {
          id: item.id,
          date: item.date,
          interestPct: pct !== undefined && pct > 0 ? String(pct) : '',
          hearted: item.hearted,
          createdAt: item.createdAt,
        };
      })
    );

    setLoanMode(inflowTx?.isCreditDisplayOnly ? 'credit' : 'cash');
    const resolvedInitialDepositBank =
      inflowTx?.loanDepositBankId ??
      (defaultSavingsAppId && apps.some((a) => a.id === defaultSavingsAppId && a.kind === 'savings')
        ? defaultSavingsAppId
        : apps.find((a) => a.kind === 'savings')?.id) ??
      '';
    setLoanDepositBankId(resolvedInitialDepositBank);
    trackedReplaceIdsRef.current = existingIds;
    trackedInflowIdRef.current = inflowTx?.id;
    setSourceKind(seed?.sourceKind);
    setSourceId(seed?.sourceId);
    if (seed?.cardId) {
      setPaymentMethodValue(`card:${seed.cardId}`);
    } else if (
      seed?.paymentMethodAppId &&
      apps.some((a) => a.id === seed.paymentMethodAppId)
    ) {
      setPaymentMethodValue(`app:${seed.paymentMethodAppId}`);
    } else if (
      seed?.sourceKind === 'app' &&
      seed?.sourceId &&
      apps.some((a) => a.id === seed.sourceId)
    ) {
      setPaymentMethodValue(`app:${seed.sourceId}`);
    } else {
      setPaymentMethodValue('');
    }
    setLastAutoDesc(null);
    setActivePickerKind(null);
    setDescriptionRailOpen(false);
    setAddTagTarget('primary');
    setAddAppModalOpen(false);
    setAddCategoryModalOpen(false);
    setAddFriendModalOpen(false);
    setPendingRemoveIdx(null);
    setError(null);
    setSaveNotification(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, loanGroupId]);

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

  const loanCalculation = useMemo(() => {
    const parsedAmount = parseNumericInput(amountStr);
    const validTotal = Number.isFinite(parsedAmount) && parsedAmount > 0 ? roundCurrency(parsedAmount) : 0;
    const dueCount = dueDrafts.length;
    const basePrincipal =
      validTotal > 0 && dueCount > 0 ? roundCurrency(validTotal / dueCount) : 0;

    const installments = dueDrafts.map((item, idx) => {
      const isLast = idx === dueCount - 1;
      const principal =
        validTotal > 0 && dueCount > 0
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
  }, [amountStr, dueDrafts]);

  const effectiveTodayKey = defaultTodayKey || getTodayDateKey();
  const debtApps = useMemo(() => apps.filter((a) => a.kind === 'debt'), [apps]);
  const savingsApps = useMemo(() => apps.filter((a) => a.kind === 'savings'), [apps]);
  const creditCards = useMemo(() => cards.filter((c) => c.kind === 'credit'), [cards]);

  const creditCardAvailabilityMap = useMemo(() => {
    const map = new Map<string, RealTimeCreditAvailability>();
    for (const card of creditCards) {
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
  }, [creditCards, transactions, financeTransactions, effectiveTodayKey, hiddenIds]);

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

  const activeCreditAvailability = useMemo(() => {
    if (isAdmin && paymentMethodValue.startsWith('card:')) {
      const card = creditCards.find((c) => c.id === paymentMethodValue.slice(5));
      if (!card) return null;
      const metrics = creditCardAvailabilityMap.get(card.id);
      if (!metrics) return null;
      return { kind: 'card' as const, card, name: card.name, ...metrics };
    }
    if (paymentMethodValue.startsWith('app:')) {
      const app = debtApps.find((a) => a.id === paymentMethodValue.slice(4));
      if (!app || app.creditLimit === undefined) return null;
      const metrics = debtAppAvailabilityMap.get(app.id);
      if (!metrics) return null;
      return { kind: 'app' as const, app, name: app.name, ...metrics };
    }
    return null;
  }, [
    isAdmin,
    paymentMethodValue,
    creditCards,
    debtApps,
    creditCardAvailabilityMap,
    debtAppAvailabilityMap,
  ]);

  if (!isOpen) return null;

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

  const handleAddDueDate = () => {
    setDueDrafts((prev) => {
      const fallback = isValidDateKey(inflowDate.trim())
        ? inflowDate.trim()
        : getTodayDateKey();
      const lastValid =
        [...prev].reverse().find((d) => isValidDateKey(d.date.trim()))?.date.trim() ||
        fallback;
      const nextDate = cloneDateToOffsetMonth(lastValid, 1);
      return [...prev, { date: nextDate, interestPct: '' }];
    });
    setError(null);
  };

  const handleChangeDueDateAt = (idx: number, nextDate: string) => {
    setDueDrafts((prev) =>
      prev.map((item, i) => (i === idx ? { ...item, date: nextDate } : item))
    );
    setError(null);
  };

  const handleChangeInterestAt = (idx: number, nextInterest: string) => {
    setDueDrafts((prev) =>
      prev.map((item, i) => (i === idx ? { ...item, interestPct: nextInterest } : item))
    );
    setError(null);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const amt = parseNumericInput(amountStr);
    if (!Number.isFinite(amt) || amt <= 0) {
      setError('Enter a loan amount greater than 0.');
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
      stripLoanDueSuffix(description) || formatAutoDescriptionFromTags(resolvedDescTags);
    if (!desc) {
      setError('Enter a loan description or pick a description tag.');
      return;
    }

    if (dueDrafts.length === 0) {
      setError('Add at least one Due Date for the loan.');
      return;
    }

    for (let i = 0; i < dueDrafts.length; i++) {
      const dueDateTrimmed = dueDrafts[i].date.trim();
      if (!isValidDateKey(dueDateTrimmed)) {
        setError(
          `Enter a valid calendar date for Due Date ${i + 1} (YYYY-MM-DD between 1970 and 2999).`
        );
        return;
      }
      const rawPct = dueDrafts[i].interestPct.trim();
      if (rawPct !== '') {
        const parsedPct = Number(rawPct);
        if (!Number.isFinite(parsedPct) || parsedPct < 0) {
          setError(`Enter a valid non-negative Interest (%) for Due Date ${i + 1}.`);
          return;
        }
      }
    }

    const trimmedInflowDate = inflowDate.trim();
    if (!isValidDateKey(trimmedInflowDate)) {
      setError('Enter a valid Loan Date (YYYY-MM-DD between 1970 and 2999).');
      return;
    }

    const todayKey = getTodayDateKey();
    const baseTime = inflowTx?.createdAt ?? dueOutflows[0]?.createdAt ?? Date.now();
    const dueCount = dueDrafts.length;
    const roundedTotal = roundCurrency(amt);
    const basePrincipal = roundCurrency(roundedTotal / dueCount);

    const loanCardId =
      isAdmin && paymentMethodValue.startsWith('card:')
        ? creditCards.find((c) => c.id === paymentMethodValue.slice(5))?.id
        : undefined;
    const loanPaymentMethodAppId = paymentMethodValue.startsWith('app:')
      ? apps.find((a) => a.id === paymentMethodValue.slice(4))?.id
      : undefined;
    const isCreditMode = loanMode === 'credit';
    const resolvedDepositBankId =
      !isCreditMode && loanDepositBankId
        ? savingsApps.find((a) => a.id === loanDepositBankId)?.id
        : undefined;

    const inflowId = trackedInflowIdRef.current ?? createTransactionId();
    const updatedInflow: Transaction = {
      id: inflowId,
      date: trimmedInflowDate,
      description: desc.slice(0, 300),
      ...(activeDescTagKeys.length > 0 ? { descriptionTags: activeDescTagKeys } : {}),
      type: 'inflow',
      amount: roundedTotal,
      status: trimmedInflowDate <= todayKey ? 'confirmed' : 'pending',
      createdAt: inflowTx?.createdAt ?? baseTime,
      isLoan: true,
      loanGroupId,
      loanPrincipalAmount: roundedTotal,
      loanTerms: dueCount,
      ...(isCreditMode ? { isCreditDisplayOnly: true } : {}),
      ...(resolvedDepositBankId ? { loanDepositBankId: resolvedDepositBankId } : {}),
      ...(inflowTx?.hearted ? { hearted: true } : {}),
      ...(sourceKind && sourceId ? { sourceKind, sourceId } : {}),
      ...(loanCardId ? { cardId: loanCardId } : {}),
      ...(loanPaymentMethodAppId
        ? { paymentMethodAppId: loanPaymentMethodAppId }
        : resolvedDepositBankId
          ? { paymentMethodAppId: resolvedDepositBankId }
          : {}),
    };

    const nextDraftIds: string[] = [];
    const updatedOutflows: Transaction[] = dueDrafts.map((item, idx) => {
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
      const entryId = item.id ?? createTransactionId();
      nextDraftIds.push(entryId);

      return {
        id: entryId,
        date: dueDate,
        description: `${desc} (${dueLabel}${interestLabel})`.slice(0, 300),
        ...(activeDescTagKeys.length > 0 ? { descriptionTags: activeDescTagKeys } : {}),
        type: 'outflow',
        amount: installmentAmt,
        status: dueDate <= todayKey ? 'confirmed' : 'pending',
        createdAt: item.createdAt ?? baseTime + idx + 1,
        isLoan: true,
        loanGroupId,
        loanPrincipalAmount: roundedTotal,
        loanTerms: dueCount,
        ...(pct > 0 ? { loanInterestPct: pct } : {}),
        ...(item.hearted ? { hearted: true } : {}),
        ...(sourceKind && sourceId ? { sourceKind, sourceId } : {}),
        ...(loanCardId ? { cardId: loanCardId } : {}),
        ...(loanPaymentMethodAppId ? { paymentMethodAppId: loanPaymentMethodAppId } : {}),
      };
    });

    const allEntries = [updatedInflow, ...updatedOutflows];

    onSaveLoanGroup({
      replaceIds: trackedReplaceIdsRef.current,
      entries: allEntries,
      hasExplicitSource: Boolean(sourceKind && sourceId),
    });

    trackedInflowIdRef.current = inflowId;
    trackedReplaceIdsRef.current = allEntries.map((e) => e.id);
    setDueDrafts((prev) =>
      prev.map((d, idx) => ({
        ...d,
        id: nextDraftIds[idx] ?? d.id,
      }))
    );
    triggerSaveNotification(
      isCreditMode
        ? 'Credit record & due outflows saved!'
        : 'Cash Loan inflow & due outflows saved!'
    );
  };

  const pendingDraft = pendingRemoveIdx !== null ? dueDrafts[pendingRemoveIdx] : null;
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
    <LayoutGroup id="loan-edit-modal-tags">
      <div
        className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/50 backdrop-blur-xs p-0 sm:p-4"
        role="dialog"
        aria-modal="true"
        aria-labelledby="loan-edit-modal-title"
      >
        <div className="w-full sm:max-w-lg max-h-[92vh] flex flex-col rounded-t-3xl sm:rounded-2xl bg-white border border-slate-200 shadow-2xl overflow-hidden">
          <div className="sm:hidden w-10 h-1.5 bg-slate-300 rounded-full mx-auto mt-3 shrink-0" />
          <div className="flex items-center justify-between px-6 py-3.5 border-b border-slate-100 shrink-0">
            <div className="flex items-center gap-2">
              <h2 id="loan-edit-modal-title" className="font-display text-lg font-bold text-[#0284C7]">
                Edit Loan
              </h2>
              <span className="px-2 py-0.5 rounded-md bg-[#fae6ff] border border-[#d89ce8] text-[#7e22ce] text-xs font-bold">
                loan
              </span>
            </div>
            <button
              type="button"
              aria-label="Close loan edit modal"
              onClick={onClose}
              className="w-10 h-10 flex items-center justify-center rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer shrink-0"
            >
              <X className="w-5 h-5" />
            </button>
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

            <form onSubmit={handleSubmit} className="space-y-3.5">
              {/* Cash Loan vs Credit Toggle */}
              <div className="space-y-2">
                <div
                  role="group"
                  aria-label="Loan Mode"
                  className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-slate-100 border border-slate-200"
                >
                  <button
                    type="button"
                    aria-pressed={loanMode === 'cash'}
                    onClick={() => {
                      setLoanMode('cash');
                      setError(null);
                    }}
                    className={`h-9 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                      loanMode === 'cash'
                        ? 'bg-[#fae6ff] text-[#7e22ce] border border-[#d89ce8] shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Cash Loan
                  </button>
                  <button
                    type="button"
                    aria-pressed={loanMode === 'credit'}
                    onClick={() => {
                      setLoanMode('credit');
                      setError(null);
                    }}
                    className={`h-9 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                      loanMode === 'credit'
                        ? 'bg-slate-700 text-white shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Credit
                  </button>
                </div>
                <div
                  className={`rounded-xl border px-3.5 py-2 text-[11.5px] font-medium ${
                    loanMode === 'credit'
                      ? 'bg-slate-100/90 border-slate-200 text-slate-600'
                      : 'bg-[#fae6ff]/70 border-[#e6b8f5] text-slate-700'
                  }`}
                >
                  {loanMode === 'credit'
                    ? 'Happening date appears in Cashflow in gray (display-only, excluded from balance math); due outflows remain active.'
                    : 'Happening date adds an active loan inflow to Cashflow (+ bank) and schedules all connected due outflows.'}
                </div>
              </div>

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

              {/* Loan Amount + Loan Date */}
              <div className="flex flex-row items-end gap-2.5">
                <div className="flex-1 min-w-0">
                  <label
                    htmlFor="loan-edit-amount"
                    className="block text-xs font-semibold text-slate-700 mb-1.5"
                  >
                    Loan Amount (₱)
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
                      id="loan-edit-amount"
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

                <div className="w-[146px] sm:w-[168px] shrink-0">
                  <label
                    htmlFor="loan-edit-inflow-date"
                    className="block text-xs font-semibold text-slate-700 mb-1.5"
                  >
                    Loan Date
                  </label>
                  <input
                    id="loan-edit-inflow-date"
                    type="date"
                    min="1970-01-01"
                    max="2999-12-31"
                    value={inflowDate}
                    onChange={(e) => {
                      setInflowDate(e.target.value);
                      setError(null);
                    }}
                    className="w-full h-11 px-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs sm:text-sm font-mono tabular-nums text-gray-600 focus:outline-none focus:border-[#31b5ff]"
                  />
                </div>
              </div>

              {/* Credit Card / Loan App Selector */}
              <div>
                <label
                  htmlFor="loan-edit-payment-method"
                  className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 mb-1.5"
                >
                  <CreditCard className="w-3.5 h-3.5 text-[#a855f7] shrink-0" />
                  <span>Credit Card / Loan App</span>
                </label>
                <select
                  id="loan-edit-payment-method"
                  value={paymentMethodValue}
                  onChange={(e) => {
                    setPaymentMethodValue(e.target.value);
                    setError(null);
                  }}
                  className="w-full h-11 px-3 rounded-xl bg-slate-50 border border-slate-200 text-xs sm:text-sm font-medium text-gray-700 focus:outline-none focus:border-[#31b5ff] cursor-pointer"
                >
                  <option value="">Not set (Default blue bank icon)</option>
                  {isAdmin && creditCards.length > 0 && (
                    <optgroup label="Credit Cards">
                      {creditCards.map((card) => {
                        const avail = creditCardAvailabilityMap.get(card.id)?.availableCredit ?? 0;
                        return (
                          <option key={card.id} value={`card:${card.id}`}>
                            {card.name} — Avail {formatPeso(avail)}
                          </option>
                        );
                      })}
                    </optgroup>
                  )}
                  {debtApps.length > 0 && (
                    <optgroup label="Loan / Debt Apps">
                      {debtApps.map((app) => {
                        const avail = debtAppAvailabilityMap.get(app.id)?.availableCredit ?? 0;
                        return (
                          <option key={app.id} value={`app:${app.id}`}>
                            {app.creditLimit !== undefined
                              ? `${app.name} — Avail ${formatPeso(avail)}`
                              : app.name}
                          </option>
                        );
                      })}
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
                </select>
                {activeCreditAvailability && (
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
                    <div className="inline-flex items-center gap-1.5 text-xs font-mono tabular-nums">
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
                    </div>
                  </div>
                )}
                {loanMode === 'cash' && savingsApps.length > 0 && (
                  <div className="mt-3">
                    <label
                      htmlFor="loan-edit-deposit-bank"
                      className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 mb-1.5"
                    >
                      <Landmark className="w-3.5 h-3.5 text-[#0284C7] shrink-0" />
                      <span>Store Cash in Bank / Savings</span>
                    </label>
                    <select
                      id="loan-edit-deposit-bank"
                      value={loanDepositBankId}
                      onChange={(e) => {
                        setLoanDepositBankId(e.target.value);
                        setError(null);
                      }}
                      className="w-full h-11 px-3 rounded-xl bg-slate-50 border border-slate-200 text-xs sm:text-sm font-medium text-gray-700 focus:outline-none focus:border-[#31b5ff] cursor-pointer"
                    >
                      <option value="">Main Cashflow Only (No specific bank)</option>
                      {savingsApps.map((app) => (
                        <option key={app.id} value={app.id}>
                          {app.name}
                          {app.id === defaultSavingsAppId ? ' (Default)' : ''}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              {/* Description */}
              <div>
                <label
                  htmlFor="loan-edit-desc"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  Description
                </label>
                <DescriptionTagInputBox
                  inputId="loan-edit-desc"
                  value={description}
                  placeholder="e.g. Emergency Cash, Phone Installment"
                  selectedTagKeys={descriptionTags}
                  isRailOpen={descriptionRailOpen}
                  apps={apps}
                  categories={categories}
                  friends={friends}
                  leadingBadge={
                    <span className="px-2 py-0.5 rounded-md bg-[#fae6ff] border border-[#d89ce8] text-[#7e22ce] text-xs font-bold shrink-0 select-none">
                      loan
                    </span>
                  }
                  onChangeValue={(nextVal) => {
                    setDescription(nextVal);
                    setError(null);
                  }}
                  onToggleRail={() => setDescriptionRailOpen((prev) => !prev)}
                  onRemoveTag={handleRemoveDescriptionTag}
                />
              </div>

              {/* Connected Due Dates */}
              <div className="space-y-2.5 pt-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-700">
                    Connected Due Dates ({dueDrafts.length})
                  </span>
                  {loanCalculation.validTotal > 0 && dueDrafts.length > 0 && (
                    <span className="text-[11px] font-mono tabular-nums text-slate-500">
                      Split Principal: {formatPeso(loanCalculation.splitPrincipal)} / due
                    </span>
                  )}
                </div>

                {dueDrafts.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50/70 px-4 py-4 text-center text-xs text-slate-500">
                    No due dates remaining. Add at least one due date below to save this loan.
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {dueDrafts.map((item, idx) => {
                      const calc = loanCalculation.installments[idx];
                      return (
                        <div
                          key={item.id ?? `new-due-${idx}`}
                          className="rounded-xl border border-[#e6b8f5] bg-[#fae6ff]/45 p-2.5 space-y-1.5"
                        >
                          <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
                            <div className="flex-1 min-w-[140px]">
                              <label
                                htmlFor={`loan-edit-due-${idx}`}
                                className="block text-[11px] font-semibold text-slate-600 mb-1"
                              >
                                Due Date {idx + 1}
                              </label>
                              <input
                                id={`loan-edit-due-${idx}`}
                                type="date"
                                min="1970-01-01"
                                max="2999-12-31"
                                aria-label={`Due Date ${idx + 1}`}
                                value={item.date}
                                onChange={(e) => handleChangeDueDateAt(idx, e.target.value)}
                                className="w-full h-10 px-2.5 rounded-lg bg-white border border-slate-200 text-xs sm:text-sm font-mono tabular-nums text-gray-600 focus:outline-none focus:border-[#31b5ff]"
                              />
                            </div>

                            <div className="w-28 shrink-0">
                              <label
                                htmlFor={`loan-edit-interest-${idx}`}
                                className="block text-[11px] font-semibold text-slate-600 mb-1"
                              >
                                Interest (%)
                              </label>
                              <div className="relative">
                                <input
                                  id={`loan-edit-interest-${idx}`}
                                  type="text"
                                  inputMode="decimal"
                                  placeholder="0"
                                  aria-label={`Interest percentage for Due Date ${idx + 1}`}
                                  value={item.interestPct}
                                  onChange={(e) => handleChangeInterestAt(idx, e.target.value)}
                                  className="w-full h-10 pl-2.5 pr-6 rounded-lg bg-white border border-slate-200 text-xs sm:text-sm font-mono tabular-nums text-gray-600 placeholder:text-slate-400 focus:outline-none focus:border-[#31b5ff]"
                                />
                                <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs font-mono text-slate-400 pointer-events-none">
                                  %
                                </span>
                              </div>
                            </div>

                            <div className="self-end">
                              <button
                                type="button"
                                onClick={() => setPendingRemoveIdx(idx)}
                                aria-label={`Delete Due Date ${idx + 1}`}
                                title={`Delete Due Date ${idx + 1}`}
                                className="w-10 h-10 rounded-lg border border-rose-200 bg-white hover:bg-rose-50 text-[#ff0000] flex items-center justify-center shrink-0 transition-colors cursor-pointer"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          </div>

                          {loanCalculation.validTotal > 0 && calc && (
                            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono tabular-nums text-slate-600 pt-0.5 px-0.5">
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
                )}

                <button
                  type="button"
                  onClick={handleAddDueDate}
                  className="w-full h-11 rounded-xl border border-dashed border-[#c084fc] bg-[#fae6ff]/70 hover:border-[#a855f7] hover:bg-[#fae6ff] text-xs font-semibold text-slate-800 inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>Add Due Date</span>
                </button>

                {loanCalculation.validTotal > 0 && (
                  <div className="rounded-xl bg-[#fae6ff] border border-[#e6b8f5] px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 text-xs font-mono tabular-nums">
                    <span className="text-slate-700 font-sans font-medium">
                      Principal Borrowed:{' '}
                      <strong className="font-mono text-slate-900">
                        {formatPeso(loanCalculation.validTotal)}
                      </strong>
                    </span>
                    <span className="text-slate-700 font-sans font-medium">
                      Total Due Outflows:{' '}
                      <strong className="font-mono text-[#ff0000]">
                        -{formatPeso(loanCalculation.totalRepayment)}
                      </strong>
                    </span>
                  </div>
                )}
              </div>

              {error && (
                <div className="flex items-center gap-2 text-xs text-[#ff0000] bg-rose-50 border border-rose-200 rounded-xl px-3.5 py-2.5">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{error}</span>
                </div>
              )}

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2.5 min-h-[44px] rounded-xl bg-slate-100 hover:bg-slate-200 text-xs sm:text-sm font-semibold text-slate-700 transition-colors cursor-pointer"
                >
                  {saveNotification ? 'Close' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  className="px-5 py-2.5 min-h-[44px] rounded-xl bg-[#31b5ff] hover:bg-[#18A4F5] text-white font-semibold text-xs sm:text-sm transition-colors cursor-pointer"
                >
                  Save Loan Changes
                </button>
              </div>
            </form>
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
        isOpen={descriptionRailOpen}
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

      <ConfirmDeleteModal
        isOpen={pendingRemoveIdx !== null}
        title="Delete Due Date"
        message={
          pendingDraft ? (
            <>
              Are you sure you want to delete{' '}
              <span className="font-semibold text-gray-600">
                Due Date {pendingRemoveIdx! + 1} ({pendingDraft.date || 'unscheduled'})
              </span>
              ? Saving will remove this installment from the cashflow table.
            </>
          ) : null
        }
        onCancel={() => setPendingRemoveIdx(null)}
        onConfirm={() => {
          if (pendingRemoveIdx !== null) {
            setDueDrafts((prev) => prev.filter((_, i) => i !== pendingRemoveIdx));
            setPendingRemoveIdx(null);
            setError(null);
          }
        }}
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
