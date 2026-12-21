import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertCircle,
  ArrowDownLeft,
  ArrowUpRight,
  Banknote,
  Check,
  CreditCard,
  Edit2,
  Eye,
  EyeOff,
  Landmark,
  Plus,
  Tag,
  Trash2,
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
  IsolatedCreditCardMetrics,
  computeCreditCardChargeDueDate,
  computeCreditCardInstallmentSchedule,
  formatOrdinalDay,
} from '../utils/cardManagement';
import { formatPeso, parseNumericInput } from '../utils/currency';
import {
  buildMainCashflowIndex,
  findLinkedMainCashflowTransaction,
  isFinanceEntryPaidInMainCashflow,
} from '../utils/cardPaidStatus';
import { isValidDateKey } from '../utils/date';
import { formatShortDueDate } from '../utils/paymentPriority';
import { UserAppLogo } from '../utils/phAppsCatalog';
import { AppAccountModal } from './AppAccountModal';
import { CategoryModal } from './CategoryModal';
import { ConfirmDeleteModal } from './ConfirmDeleteModal';
import { CreditCardsMiniCashflow } from './CreditCardsMiniCashflow';
import {
  FloatingTagOverlay,
  TagIconVisual,
  resolveSelectedTag,
} from './FloatingTagPicker';
import { FriendModal } from './FriendModal';
import { CardLimitSummaryWidget, RealisticCard3D } from './RealisticCard3D';

export interface FundedBankOption {
  bank: UserApp;
  currentBalance: number;
}

interface FinanceCreditCardViewProps {
  card: UserCard;
  metrics: IsolatedCreditCardMetrics;
  todayKey: string;
  cashflowTransactions?: Transaction[];
  hiddenIds?: Set<string>;
  apps: UserApp[];
  categories: UserCategory[];
  friends: UserFriend[];
  fundedBanks: FundedBankOption[];
  allSavingsBanks: FundedBankOption[];
  defaultSavingsAppId?: string;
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
  onToggleFinanceTransactionHidden: (txId: string) => void;
  onDeleteFinanceTransaction: (txId: string) => void;
  onSaveApp: (app: UserApp) => void;
  onSaveCategory: (cat: UserCategory) => void;
  onSaveFriend: (friend: UserFriend) => void;
}

type CardComposerMode = 'charge' | 'payment' | null;
type ChargeKind = 'credit' | 'cash';

function roundPeso(val: number): number {
  return Math.round(val * 100) / 100;
}

function stripInstallmentNoteSuffix(text: string): string {
  return text
    .replace(/\s*\(\d+\/\d+(?:\s*·\s*\+[\d.]+%)?\)$/i, '')
    .replace(/\s*\(\+[\d.]+%\)$/i, '')
    .trim();
}

export const FinanceCreditCardView: React.FC<FinanceCreditCardViewProps> = ({
  card,
  metrics,
  todayKey,
  cashflowTransactions = [],
  hiddenIds,
  apps,
  categories,
  friends,
  fundedBanks,
  allSavingsBanks,
  defaultSavingsAppId,
  onSaveCreditCardCharge,
  onSaveCreditCardPayment,
  onTogglePaymentCashflowSync,
  onSyncChargeToCashflow,
  onToggleFinanceTransactionHidden,
  onDeleteFinanceTransaction,
  onSaveApp,
  onSaveCategory,
  onSaveFriend,
}) => {
  const [composerMode, setComposerMode] = useState<CardComposerMode>(null);
  const [editingEntryId, setEditingEntryId] = useState<string | null>(null);
  const [editingGroupId, setEditingGroupId] = useState<string | null>(null);

  // Add Transaction state (Credit vs Cash Loan switch, Bank savings store, Tags, Amount + Interest % + Terms, Date, Description)
  const [chargeKind, setChargeKind] = useState<ChargeKind>('credit');
  const [cashDepositBankId, setCashDepositBankId] = useState<string>('');
  const [addCashBankModalOpen, setAddCashBankModalOpen] = useState(false);
  const [tagKind, setTagKind] = useState<TransactionSourceKind | undefined>(undefined);
  const [tagId, setTagId] = useState<string | undefined>(undefined);
  const [activeTagPickerKind, setActiveTagPickerKind] = useState<TransactionSourceKind | null>(
    null
  );
  const [chargeAmountStr, setChargeAmountStr] = useState('');
  const [chargeInterestStr, setChargeInterestStr] = useState('');
  const [chargeTermsStr, setChargeTermsStr] = useState('');
  const [chargeDate, setChargeDate] = useState(todayKey);
  const [chargeDescription, setChargeDescription] = useState('');

  // Bank-Funded Payment state (Mode of Payment, Amount, Date, Note)
  const [paymentSourceBankId, setPaymentSourceBankId] = useState<string>('');
  const [paymentAmountStr, setPaymentAmountStr] = useState('');
  const [paymentDate, setPaymentDate] = useState(todayKey);
  const [paymentNote, setPaymentNote] = useState('');

  // Quick-add tag entity modals triggered from FloatingTagOverlay
  const [quickAddModalKind, setQuickAddModalKind] = useState<TransactionSourceKind | null>(null);

  // Feedback & delete confirmation
  const [formError, setFormError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [pendingDeleteEntry, setPendingDeleteEntry] = useState<FinanceBankTransaction | null>(null);

  const chargeAmountRef = useRef<HTMLInputElement | null>(null);
  const paymentAmountRef = useRef<HTMLInputElement | null>(null);

  // Reset composer when switching between credit cards
  useEffect(() => {
    setComposerMode(null);
    setEditingEntryId(null);
    setEditingGroupId(null);
    setChargeKind('credit');
    setCashDepositBankId('');
    setTagKind(undefined);
    setTagId(undefined);
    setActiveTagPickerKind(null);
    setChargeAmountStr('');
    setChargeInterestStr('');
    setChargeTermsStr('');
    setChargeDate(todayKey);
    setChargeDescription('');
    setPaymentSourceBankId('');
    setPaymentAmountStr('');
    setPaymentDate(todayKey);
    setPaymentNote('');
    setFormError(null);
  }, [card.id, todayKey]);

  // Auto-dismiss brief confirmation banner
  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(null), 3000);
    return () => window.clearTimeout(timer);
  }, [notice]);

  // Auto-focus amount input when composer opens
  useEffect(() => {
    if (composerMode === 'charge') {
      const timer = window.setTimeout(() => chargeAmountRef.current?.focus(), 80);
      return () => window.clearTimeout(timer);
    }
    if (composerMode === 'payment') {
      const timer = window.setTimeout(() => paymentAmountRef.current?.focus(), 80);
      return () => window.clearTimeout(timer);
    }
    return undefined;
  }, [composerMode, editingEntryId]);

  const bankById = useMemo(() => new Map(apps.map((a) => [a.id, a])), [apps]);
  const mainCashflowIndex = useMemo(
    () => buildMainCashflowIndex(cashflowTransactions),
    [cashflowTransactions]
  );

  // When editing an existing payment, keep its original bank selectable even if its current balance is 0
  const selectablePaymentBanks = useMemo<FundedBankOption[]>(() => {
    if (!editingEntryId || !paymentSourceBankId) return fundedBanks;
    if (fundedBanks.some((item) => item.bank.id === paymentSourceBankId)) {
      return fundedBanks;
    }
    const existingBank = bankById.get(paymentSourceBankId);
    if (!existingBank) return fundedBanks;
    return [{ bank: existingBank, currentBalance: 0 }, ...fundedBanks];
  }, [editingEntryId, paymentSourceBankId, fundedBanks, bankById]);

  // Keep selected payment bank valid if selectablePaymentBanks changes
  useEffect(() => {
    if (composerMode !== 'payment') return;
    if (selectablePaymentBanks.length === 0) {
      setPaymentSourceBankId('');
      return;
    }
    if (!selectablePaymentBanks.some((item) => item.bank.id === paymentSourceBankId)) {
      setPaymentSourceBankId(selectablePaymentBanks[0].bank.id);
    }
  }, [composerMode, selectablePaymentBanks, paymentSourceBankId]);

  const resolvedSelectedTag = useMemo(
    () => resolveSelectedTag(tagKind, tagId, apps, categories, friends),
    [tagKind, tagId, apps, categories, friends]
  );

  const statementDay = card.statementDay ?? 11;
  const cycleEndDay = card.billingCycleEndDay ?? Math.max(1, statementDay - 1 || 1);

  const previewDueDate = useMemo(
    () => (isValidDateKey(chargeDate) ? computeCreditCardChargeDueDate(card, chargeDate) : null),
    [card, chargeDate]
  );

  const chargeSchedulePreview = useMemo(() => {
    if (!isValidDateKey(chargeDate)) return null;
    const parsedAmt = parseNumericInput(chargeAmountStr);
    const validAmount = parsedAmt !== null && parsedAmt > 0 ? roundPeso(parsedAmt) : 0;

    const rawInterest = chargeInterestStr.trim();
    const parsedInterest = rawInterest === '' ? 0 : Number(rawInterest);
    const safeInterest = Number.isFinite(parsedInterest) && parsedInterest >= 0 ? parsedInterest : 0;

    const rawTerms = chargeTermsStr.trim();
    const parsedTerms = rawTerms === '' ? 1 : Math.floor(Number(rawTerms));
    const safeTerms =
      Number.isFinite(parsedTerms) && parsedTerms >= 1 ? Math.min(120, parsedTerms) : 1;

    return computeCreditCardInstallmentSchedule(
      card,
      chargeDate,
      validAmount,
      safeInterest,
      safeTerms
    );
  }, [card, chargeDate, chargeAmountStr, chargeInterestStr, chargeTermsStr]);

  const selectedFundedBank = useMemo(
    () => selectablePaymentBanks.find((item) => item.bank.id === paymentSourceBankId) ?? null,
    [selectablePaymentBanks, paymentSourceBankId]
  );

  const parsedPaymentAmount = parseNumericInput(paymentAmountStr);
  const paymentExceedsBankBalance =
    !editingEntryId &&
    selectedFundedBank !== null &&
    parsedPaymentAmount !== null &&
    parsedPaymentAmount > selectedFundedBank.currentBalance;

  const closeComposer = () => {
    setComposerMode(null);
    setEditingEntryId(null);
    setEditingGroupId(null);
    setFormError(null);
  };

  const handleToggleComposer = (mode: 'charge' | 'payment') => {
    if (composerMode === mode && !editingEntryId && !editingGroupId) {
      closeComposer();
      return;
    }
    setEditingEntryId(null);
    setEditingGroupId(null);
    setComposerMode(mode);
    setFormError(null);
    if (mode === 'charge') {
      setChargeKind('credit');
      setCashDepositBankId(defaultSavingsAppId ?? allSavingsBanks[0]?.bank.id ?? '');
      setTagKind(undefined);
      setTagId(undefined);
      setChargeAmountStr('');
      setChargeInterestStr('');
      setChargeTermsStr('');
      setChargeDate(todayKey);
      setChargeDescription('');
    } else {
      setPaymentDate(todayKey);
      setPaymentNote('');
      setPaymentAmountStr(
        metrics.billedStatementBalance > 0 ? String(metrics.billedStatementBalance) : ''
      );
      setPaymentSourceBankId(fundedBanks[0]?.bank.id ?? '');
    }
  };

  const handleStartEditEntry = (entry: FinanceBankTransaction) => {
    setFormError(null);
    setEditingEntryId(entry.id);
    if (entry.delta < 0) {
      setComposerMode('charge');
      setChargeKind(entry.isCashLoan ? 'cash' : 'credit');
      setCashDepositBankId(
        entry.cashLoanDepositBankId ??
          defaultSavingsAppId ??
          allSavingsBanks[0]?.bank.id ??
          ''
      );
      setTagKind(entry.sourceKind);
      setTagId(entry.sourceId);
      const groupEntries = entry.installmentGroupId
        ? metrics.entries.filter((e) => e.installmentGroupId === entry.installmentGroupId)
        : [];
      const isGrouped = Boolean(entry.installmentGroupId && groupEntries.length > 0);
      setEditingGroupId(isGrouped ? entry.installmentGroupId! : null);

      const resolvedPrincipal =
        entry.principalAmount && entry.principalAmount > 0
          ? entry.principalAmount
          : isGrouped && groupEntries.length > 1
            ? roundPeso(groupEntries.reduce((sum, item) => sum + Math.abs(item.delta), 0))
            : Math.abs(entry.delta);
      const resolvedTerms =
        entry.installmentTerms && entry.installmentTerms > 1
          ? entry.installmentTerms
          : isGrouped && groupEntries.length > 1
            ? groupEntries.length
            : 1;

      setChargeAmountStr(String(resolvedPrincipal));
      setChargeInterestStr(entry.interestPct && entry.interestPct > 0 ? String(entry.interestPct) : '');
      setChargeTermsStr(resolvedTerms > 1 ? String(resolvedTerms) : '');
      setChargeDate(entry.date);
      setChargeDescription(stripInstallmentNoteSuffix(entry.note ?? ''));
    } else {
      setEditingGroupId(null);
      setComposerMode('payment');
      setPaymentSourceBankId(entry.paymentSourceAppId ?? fundedBanks[0]?.bank.id ?? '');
      setPaymentAmountStr(String(Math.abs(entry.delta)));
      setPaymentDate(entry.date);
      setPaymentNote(entry.note ?? '');
    }
  };

  const handleSubmitCharge = (e: React.FormEvent) => {
    e.preventDefault();
    const parsedAmount = parseNumericInput(chargeAmountStr);
    if (parsedAmount === null || parsedAmount <= 0) {
      setFormError('Enter an amount greater than 0.');
      return;
    }

    const rawInterest = chargeInterestStr.trim();
    const interestPct = rawInterest === '' ? 0 : Number(rawInterest);
    if (rawInterest !== '' && (!Number.isFinite(interestPct) || interestPct < 0 || interestPct > 1000)) {
      setFormError('Enter a valid interest percentage (0 or higher).');
      return;
    }

    const rawTerms = chargeTermsStr.trim();
    const parsedTerms = rawTerms === '' ? 1 : Number(rawTerms);
    if (
      rawTerms !== '' &&
      (!Number.isFinite(parsedTerms) || !Number.isInteger(parsedTerms) || parsedTerms < 1 || parsedTerms > 120)
    ) {
      setFormError('Enter a whole number of terms between 1 and 120 months.');
      return;
    }
    const terms = Math.floor(parsedTerms);

    if (!isValidDateKey(chargeDate)) {
      setFormError('Choose a valid transaction date.');
      return;
    }

    const isCashLoan = chargeKind === 'cash';
    const depositBank =
      isCashLoan && cashDepositBankId ? bankById.get(cashDepositBankId) : undefined;
    if (isCashLoan && !depositBank) {
      setFormError(
        allSavingsBanks.length === 0
          ? 'Add a savings account first to store your cash loan.'
          : 'Choose a savings account to store this cash loan.'
      );
      return;
    }
    const amount = roundPeso(parsedAmount);
    const trimmedDesc = chargeDescription.trim().slice(0, 300);
    const categoryLabel = (
      resolvedSelectedTag?.label || (isCashLoan ? 'Cash Loan' : 'Card Charge')
    ).slice(0, 60);
    const schedule = computeCreditCardInstallmentSchedule(
      card,
      chargeDate,
      amount,
      interestPct,
      terms
    );
    const firstDue = schedule.items[0]?.dueDate ?? computeCreditCardChargeDueDate(card, chargeDate);
    const lastDue = schedule.items[schedule.items.length - 1]?.dueDate ?? firstDue;
    const wasEditing = Boolean(editingEntryId || editingGroupId);

    onSaveCreditCardCharge({
      ...(editingEntryId && !editingGroupId ? { id: editingEntryId } : {}),
      ...(editingGroupId ? { replaceGroupId: editingGroupId } : {}),
      card,
      amount,
      interestPct,
      terms,
      date: chargeDate,
      ...(trimmedDesc ? { description: trimmedDesc } : {}),
      categoryLabel,
      ...(tagKind && tagId ? { sourceKind: tagKind, sourceId: tagId } : {}),
      isCashLoan,
      ...(depositBank ? { cashLoanDepositBankId: depositBank.id } : {}),
    });

    setChargeKind('credit');
    setCashDepositBankId('');
    setChargeAmountStr('');
    setChargeInterestStr('');
    setChargeTermsStr('');
    setChargeDescription('');
    setTagKind(undefined);
    setTagId(undefined);
    setEditingEntryId(null);
    setEditingGroupId(null);
    setFormError(null);
    setComposerMode(null);
    if (isCashLoan) {
      const bankNote = depositBank ? ` → ${depositBank.name}` : '';
      setNotice(
        terms > 1
          ? `${wasEditing ? 'Updated' : 'Saved'} Cash Loan +${formatPeso(amount)}${bankNote} · ${terms} monthly due outflows (${formatShortDueDate(firstDue)} to ${formatShortDueDate(lastDue)}).`
          : `${wasEditing ? 'Updated' : 'Saved'} Cash Loan +${formatPeso(amount)}${bankNote} · Due outflow ${formatPeso(schedule.totalPayable)} on ${formatShortDueDate(firstDue)}.`
      );
    } else {
      setNotice(
        terms > 1
          ? `${wasEditing ? 'Updated' : 'Saved'} ${terms} monthly due outflows (${formatPeso(schedule.items[0]?.dueAmount ?? 0)}/mo) · ${formatShortDueDate(firstDue)} to ${formatShortDueDate(lastDue)}.`
          : wasEditing
            ? `Updated ${formatPeso(schedule.totalPayable)} due · Cashflow due ${formatShortDueDate(firstDue)}.`
            : `Saved ${formatPeso(schedule.totalPayable)} due · Mirrored to Cashflow on ${formatShortDueDate(firstDue)}.`
      );
    }
  };

  const handleSubmitPayment = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFundedBank) {
      setFormError('Select a bank with a positive balance as Mode of Payment.');
      return;
    }
    const parsedAmount = parseNumericInput(paymentAmountStr);
    if (parsedAmount === null || parsedAmount <= 0) {
      setFormError('Enter a payment amount greater than 0.');
      return;
    }
    if (!isValidDateKey(paymentDate)) {
      setFormError('Choose a valid payment date.');
      return;
    }

    const amount = roundPeso(parsedAmount);
    const trimmedNote = paymentNote.trim().slice(0, 300);
    const wasEditing = Boolean(editingEntryId);

    onSaveCreditCardPayment({
      ...(editingEntryId ? { id: editingEntryId } : {}),
      card,
      paymentSourceBankId: selectedFundedBank.bank.id,
      amount,
      date: paymentDate,
      ...(trimmedNote ? { note: trimmedNote } : {}),
    });

    setPaymentAmountStr('');
    setPaymentNote('');
    setEditingEntryId(null);
    setFormError(null);
    setComposerMode(null);
    setNotice(
      wasEditing
        ? `Updated ${formatPeso(amount)} payment via ${selectedFundedBank.bank.name}.`
        : `Recorded ${formatPeso(amount)} payment (isolated) · Tap Log to Cashflow anytime.`
    );
  };

  return (
    <div className="space-y-4">
      {/* 1. Prominent Clean 3D Physical Credit Card + Floating Credit Limit Gauge */}
      <div className="space-y-4">
        <motion.div
          initial={{ opacity: 0.9, y: 8, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 0.38, ease: [0.16, 1, 0.3, 1] }}
          className="max-w-[400px] mx-auto w-full"
        >
          <RealisticCard3D
            presetId={card.presetId}
            name={card.name}
            kind="credit"
          />
          <p className="mt-2.5 text-center text-xs text-[#808796]">
            Cuts {formatOrdinalDay(cycleEndDay)} · Statement {formatOrdinalDay(statementDay)} · Due{' '}
            {formatOrdinalDay(card.dueDay)}
          </p>
        </motion.div>

        <CardLimitSummaryWidget
          kind="credit"
          usedAmount={metrics.unpaidCharges}
          creditLimit={metrics.creditLimit}
          availableCredit={metrics.availableCredit}
          nextDueDateKey={metrics.nextDueDateKey}
        />
      </div>

      {/* 2. Quick Action Buttons Directly Below Focused Credit Card */}
      <div className="grid grid-cols-2 gap-3">
        <button
          type="button"
          onClick={() => handleToggleComposer('charge')}
          className={`min-h-[48px] px-6 py-3 rounded-full font-semibold text-sm flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer ${
            composerMode === 'charge'
              ? 'lg-btn-primary ring-4 ring-[#31b5ff]/20'
              : 'lg-btn-primary'
          }`}
        >
          <Plus className="w-4 h-4 shrink-0" strokeWidth={2.5} />
          <span>Add transaction</span>
        </button>

        <button
          type="button"
          onClick={() => handleToggleComposer('payment')}
          className={`min-h-[48px] px-6 py-3 rounded-[14px] font-semibold text-sm flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer ${
            composerMode === 'payment'
              ? 'lg-btn-tinted ring-2 ring-[#31b5ff]/30'
              : 'lg-btn-secondary'
          }`}
        >
          <Banknote className="w-4 h-4 shrink-0" strokeWidth={2.2} />
          <span>Payment</span>
        </button>
      </div>

      {/* 3. Bills & Unbilled Breakdown Section Directly Below Action Buttons */}
      <section
        aria-label="Bills and unbilled breakdown"
        className="rounded-3xl bg-white/88 backdrop-blur-md border border-slate-200/80 shadow-[0_8px_24px_rgba(15,23,42,0.05)] overflow-hidden"
      >
        <div className="grid grid-cols-2 divide-x divide-slate-200/80">
          <div className="p-4 sm:p-5">
            <p className="text-xs font-semibold text-slate-500">Bills</p>
            <p
              className={`mt-1.5 font-mono tabular-nums text-xl sm:text-2xl font-bold tracking-tight ${
                metrics.billedStatementBalance > 0 ? 'text-[#ff0000]' : 'text-slate-900'
              }`}
            >
              {formatPeso(metrics.billedStatementBalance)}
            </p>
            <p className="mt-1 text-[11px] text-slate-400 truncate">
              {metrics.billedStatementBalance > 0
                ? `Due ${formatShortDueDate(metrics.nextDueDateKey)}`
                : 'Statement settled'}
            </p>
          </div>

          <div className="p-4 sm:p-5">
            <p className="text-xs font-semibold text-slate-500">Unbilled</p>
            <p className="mt-1.5 font-mono tabular-nums text-xl sm:text-2xl font-bold tracking-tight text-slate-900">
              {formatPeso(metrics.unbilledCycleBalance)}
            </p>
            <p className="mt-1 text-[11px] text-slate-400 truncate">
              Open cycle · Cuts {formatOrdinalDay(cycleEndDay)}
            </p>
          </div>
        </div>
      </section>

      {/* 3B. Dedicated Mini Cashflow Inside This Credit Card Window */}
      <CreditCardsMiniCashflow
        mode="single"
        creditCards={[card]}
        financeTransactions={metrics.entries}
        cashflowTransactions={cashflowTransactions}
        hiddenIds={hiddenIds}
        todayKey={todayKey}
      />

      {/* Brief Isolated Save Confirmation */}
      <AnimatePresence>
        {notice && (
          <motion.div
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.18 }}
            className="rounded-2xl bg-[#E0F4FF]/90 border border-[#31b5ff]/30 px-4 py-2.5 text-xs font-semibold text-[#0369A1] flex items-center gap-2"
          >
            <Check className="w-4 h-4 text-[#0284C7] shrink-0" />
            <span>{notice}</span>
          </motion.div>
        )}
      </AnimatePresence>

      {/* 4A. Simplified 4-Field "Add Transaction" Form (Tags, Amount, Date, Description) */}
      <AnimatePresence>
        {composerMode === 'charge' && (
          <motion.form
            key="cc-charge-form"
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
            onSubmit={handleSubmitCharge}
            className="rounded-3xl bg-white/95 backdrop-blur-md border border-slate-200/90 shadow-[0_10px_28px_rgba(15,23,42,0.06)] p-4 sm:p-5 space-y-3.5"
          >
            <div className="flex items-center justify-between gap-2">
              <p className="font-display text-sm font-bold text-slate-900">
                {editingEntryId ? 'Edit Transaction' : 'Add Transaction'}
              </p>
              <button
                type="button"
                aria-label="Close transaction form"
                onClick={closeComposer}
                className="w-8 h-8 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Credit vs Cash (Cash Loan) Switch */}
            <div className="space-y-2.5">
              <div
                role="radiogroup"
                aria-label="Transaction type: Credit or Cash Loan"
                className="grid grid-cols-2 gap-1.5 p-1 rounded-2xl bg-slate-100 border border-slate-200/80"
              >
                <button
                  type="button"
                  role="radio"
                  aria-checked={chargeKind === 'credit'}
                  onClick={() => {
                    setChargeKind('credit');
                    setFormError(null);
                  }}
                  className={`min-h-[40px] px-3 py-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                    chargeKind === 'credit'
                      ? 'bg-white text-slate-900 shadow-xs border border-slate-200/80'
                      : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  <CreditCard className="w-3.5 h-3.5 shrink-0" />
                  <span>Credit</span>
                </button>

                <button
                  type="button"
                  role="radio"
                  aria-checked={chargeKind === 'cash'}
                  onClick={() => {
                    setChargeKind('cash');
                    if (!cashDepositBankId && (defaultSavingsAppId || allSavingsBanks[0]?.bank.id)) {
                      setCashDepositBankId(defaultSavingsAppId ?? allSavingsBanks[0]?.bank.id ?? '');
                    }
                    setFormError(null);
                  }}
                  className={`min-h-[40px] px-3 py-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                    chargeKind === 'cash'
                      ? 'bg-emerald-600 text-white shadow-xs'
                      : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  <Banknote className="w-3.5 h-3.5 shrink-0" />
                  <span>Cash (Cash Loan)</span>
                </button>
              </div>

              {/* Savings Bank Store Selector (shown when Cash / Cash Loan is selected) */}
              <AnimatePresence initial={false}>
                {chargeKind === 'cash' && (
                  <motion.div
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: 'auto' }}
                    exit={{ opacity: 0, height: 0 }}
                    transition={{ duration: 0.18 }}
                    className="overflow-hidden"
                  >
                    <div className="rounded-2xl bg-emerald-50/60 border border-emerald-200/80 p-3 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <label className="text-[11px] font-bold text-emerald-900 flex items-center gap-1.5">
                          <Landmark className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                          <span>Store Cash In (Savings Account)</span>
                        </label>
                        {allSavingsBanks.length === 0 && (
                          <button
                            type="button"
                            onClick={() => setAddCashBankModalOpen(true)}
                            className="text-[11px] font-semibold text-[#0284C7] hover:underline cursor-pointer"
                          >
                            + Add Savings
                          </button>
                        )}
                      </div>

                      {allSavingsBanks.length === 0 ? (
                        <div className="rounded-xl bg-white/90 border border-dashed border-emerald-300 p-3 flex items-center justify-between gap-2.5">
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-slate-800">
                              No savings account yet
                            </p>
                            <p className="text-[10.5px] text-slate-500">
                              Add a savings bank or e-wallet to store this cash loan inflow.
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => setAddCashBankModalOpen(true)}
                            className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            + Add Savings
                          </button>
                        </div>
                      ) : (
                        <div
                          className={`grid gap-1.5 ${
                            allSavingsBanks.length > 1 ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-1'
                          }`}
                        >
                          {allSavingsBanks.map(({ bank, currentBalance }) => {
                            const isSelected = cashDepositBankId === bank.id;
                            return (
                              <button
                                key={bank.id}
                                type="button"
                                onClick={() => {
                                  setCashDepositBankId(bank.id);
                                  setFormError(null);
                                }}
                                className={`w-full text-left px-2.5 py-2 min-h-[44px] rounded-xl border flex items-center justify-between gap-2 transition-all cursor-pointer ${
                                  isSelected
                                    ? 'bg-white border-emerald-500 ring-2 ring-emerald-500/20'
                                    : 'bg-white/75 border-slate-200/80 hover:bg-white'
                                }`}
                              >
                                <div className="flex items-center gap-2 min-w-0">
                                  <UserAppLogo
                                    app={bank}
                                    sizeClass="w-7 h-7"
                                    textClass="text-[9px] font-bold"
                                  />
                                  <div className="min-w-0">
                                    <p className="text-xs font-bold text-slate-900 truncate">
                                      {bank.name}
                                    </p>
                                    <p className="text-[10px] font-mono tabular-nums text-slate-500 truncate">
                                      {formatPeso(currentBalance)}
                                    </p>
                                  </div>
                                </div>
                                {isSelected && (
                                  <span className="w-5 h-5 rounded-full bg-emerald-600 text-white flex items-center justify-center shrink-0">
                                    <Check className="w-3 h-3" strokeWidth={2.8} />
                                  </span>
                                )}
                              </button>
                            );
                          })}
                        </div>
                      )}
                      <p className="text-[10.5px] text-emerald-800/85">
                        Reflected in Cashflow as a Loan inflow (+amount) stored in the selected savings account with assigned card due dates.
                      </p>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            {/* Field 1: Tags (Floating Glassmorphic Tag Selector — Single Primary Tag) */}
            <div>
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <label className="text-[11px] font-semibold text-slate-600">Tags</label>
                {resolvedSelectedTag && (
                  <div className="inline-flex items-center gap-1.5 min-w-0">
                    <span className="w-5 h-5 rounded-full overflow-hidden ring-1 ring-[#31b5ff]/50 flex items-center justify-center shrink-0">
                      <TagIconVisual
                        kind={resolvedSelectedTag.kind}
                        app={resolvedSelectedTag.kind === 'app' ? resolvedSelectedTag.item : undefined}
                        category={
                          resolvedSelectedTag.kind === 'category'
                            ? resolvedSelectedTag.item
                            : undefined
                        }
                        friend={
                          resolvedSelectedTag.kind === 'friend'
                            ? resolvedSelectedTag.item
                            : undefined
                        }
                        size="docked"
                      />
                    </span>
                    <span className="text-[11px] font-semibold text-[#0284C7] truncate max-w-[140px]">
                      {resolvedSelectedTag.label}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setTagKind(undefined);
                        setTagId(undefined);
                      }}
                      aria-label="Clear selected tag"
                      className="w-5 h-5 rounded-full text-slate-400 hover:text-rose-600 hover:bg-rose-50 flex items-center justify-center cursor-pointer"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    { kind: 'app', label: 'App' },
                    { kind: 'category', label: 'Category' },
                    { kind: 'friend', label: 'Friend' },
                  ] as const
                ).map((item) => {
                  const isActiveKind = resolvedSelectedTag?.kind === item.kind;
                  return (
                    <button
                      key={item.kind}
                      type="button"
                      onClick={() => setActiveTagPickerKind(item.kind)}
                      className={`min-h-[42px] px-3 py-2 rounded-xl border text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer ${
                        isActiveKind
                          ? 'bg-[#E0F4FF] border-[#31b5ff]/60 text-[#0284C7]'
                          : 'bg-slate-50/80 border-slate-200/80 text-slate-600 hover:bg-slate-100'
                      }`}
                    >
                      {isActiveKind && resolvedSelectedTag ? (
                        <span className="w-4 h-4 rounded-full overflow-hidden flex items-center justify-center shrink-0">
                          <TagIconVisual
                            kind={resolvedSelectedTag.kind}
                            app={
                              resolvedSelectedTag.kind === 'app'
                                ? resolvedSelectedTag.item
                                : undefined
                            }
                            category={
                              resolvedSelectedTag.kind === 'category'
                                ? resolvedSelectedTag.item
                                : undefined
                            }
                            friend={
                              resolvedSelectedTag.kind === 'friend'
                                ? resolvedSelectedTag.item
                                : undefined
                            }
                            size="docked"
                          />
                        </span>
                      ) : (
                        <Tag className="w-3.5 h-3.5 opacity-70 shrink-0" />
                      )}
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Field 2: Single-Lane Row — Amount (₱) | Interest (%) | Terms (mos) */}
            <div className="grid grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)_minmax(0,0.95fr)] gap-2">
              <div className="min-w-0">
                <label
                  htmlFor="cc-charge-amount"
                  className="block text-[11px] font-semibold text-slate-600 mb-1 truncate"
                >
                  Amount (₱)
                </label>
                <input
                  id="cc-charge-amount"
                  ref={chargeAmountRef}
                  type="text"
                  inputMode="decimal"
                  value={chargeAmountStr}
                  onChange={(e) => {
                    setChargeAmountStr(e.target.value);
                    setFormError(null);
                  }}
                  placeholder="0.00"
                  className="w-full px-2.5 sm:px-3 py-2.5 rounded-xl bg-slate-50/70 border border-slate-200 text-sm font-mono tabular-nums text-slate-900 focus:outline-none focus:bg-white focus:ring-2 focus:ring-[#31b5ff]/35 focus:border-[#31b5ff]"
                />
              </div>

              <div className="min-w-0">
                <label
                  htmlFor="cc-charge-interest"
                  className="block text-[11px] font-semibold text-slate-600 mb-1 truncate"
                >
                  Interest (%)
                </label>
                <div className="relative">
                  <input
                    id="cc-charge-interest"
                    type="text"
                    inputMode="decimal"
                    value={chargeInterestStr}
                    onChange={(e) => {
                      setChargeInterestStr(e.target.value);
                      setFormError(null);
                    }}
                    placeholder="0"
                    className="w-full pl-2.5 pr-6 py-2.5 rounded-xl bg-slate-50/70 border border-slate-200 text-sm font-mono tabular-nums text-slate-900 placeholder:text-slate-400 focus:outline-none focus:bg-white focus:ring-2 focus:ring-[#31b5ff]/35 focus:border-[#31b5ff]"
                  />
                  <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs font-mono text-slate-400 pointer-events-none">
                    %
                  </span>
                </div>
              </div>

              <div className="min-w-0">
                <label
                  htmlFor="cc-charge-terms"
                  className="block text-[11px] font-semibold text-slate-600 mb-1 truncate"
                >
                  Terms
                </label>
                <div className="relative">
                  <input
                    id="cc-charge-terms"
                    type="number"
                    inputMode="numeric"
                    min={1}
                    max={120}
                    step={1}
                    value={chargeTermsStr}
                    onChange={(e) => {
                      setChargeTermsStr(e.target.value);
                      setFormError(null);
                    }}
                    placeholder="1"
                    className="w-full pl-2.5 pr-7 py-2.5 rounded-xl bg-slate-50/70 border border-slate-200 text-sm font-mono tabular-nums text-slate-900 placeholder:text-slate-400 focus:outline-none focus:bg-white focus:ring-2 focus:ring-[#31b5ff]/35 focus:border-[#31b5ff]"
                  />
                  <span className="absolute right-2 top-1/2 -translate-y-1/2 text-[11px] font-medium text-slate-400 pointer-events-none">
                    mo
                  </span>
                </div>
              </div>
            </div>

            {/* Field 3: Transaction Date + Live Installment & Due-Date Preview */}
            <div className="space-y-2">
              <div>
                <label
                  htmlFor="cc-charge-date"
                  className="block text-[11px] font-semibold text-slate-600 mb-1"
                >
                  Transaction Date
                </label>
                <input
                  id="cc-charge-date"
                  type="date"
                  value={chargeDate}
                  onChange={(e) => {
                    setChargeDate(e.target.value);
                    setFormError(null);
                  }}
                  className="w-full px-3 py-2.5 rounded-xl bg-slate-50/70 border border-slate-200 text-sm text-slate-800 focus:outline-none focus:bg-white focus:ring-2 focus:ring-[#31b5ff]/35 focus:border-[#31b5ff]"
                />
              </div>

              {chargeSchedulePreview && chargeSchedulePreview.totalPrincipal > 0 ? (
                <div
                  className={`rounded-2xl border px-3.5 py-2.5 space-y-1 text-[11px] ${
                    chargeKind === 'cash'
                      ? 'bg-emerald-50/70 border-emerald-200/90'
                      : 'bg-[#F0F9FF]/90 border-[#31b5ff]/30'
                  }`}
                >
                  {chargeKind === 'cash' && (
                    <div className="flex flex-wrap items-center justify-between gap-2 pb-1 mb-1 border-b border-emerald-200/70">
                      <span className="font-semibold text-emerald-800">
                        Loan Inflow ({formatShortDueDate(chargeDate)})
                        {cashDepositBankId && bankById.get(cashDepositBankId)
                          ? ` → ${bankById.get(cashDepositBankId)?.name}`
                          : ''}
                      </span>
                      <span className="font-mono tabular-nums font-bold text-emerald-700">
                        +{formatPeso(chargeSchedulePreview.totalPrincipal)}
                      </span>
                    </div>
                  )}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-[#0369A1]">
                      {chargeSchedulePreview.terms > 1
                        ? `${chargeSchedulePreview.terms} Monthly Due Outflows`
                        : 'Single Payment Due Outflow'}
                    </span>
                    <span className="font-mono tabular-nums font-bold text-[#ff0000]">
                      −{formatPeso(chargeSchedulePreview.items[0]?.dueAmount ?? 0)}
                      {chargeSchedulePreview.terms > 1 ? '/mo' : ''}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5 text-slate-600 font-mono tabular-nums">
                    <span>
                      Split {formatPeso(chargeSchedulePreview.items[0]?.principal ?? 0)}
                      {chargeSchedulePreview.interestPct > 0
                        ? ` + ${chargeSchedulePreview.interestPct}% of ${formatPeso(chargeSchedulePreview.totalPrincipal)} (${formatPeso(chargeSchedulePreview.monthlyInterest)}/mo)`
                        : ' · 0% interest'}
                    </span>
                    {chargeSchedulePreview.terms > 1 && (
                      <span className="text-slate-500">
                        Total {formatPeso(chargeSchedulePreview.totalPayable)}
                      </span>
                    )}
                  </div>
                  <p className="text-[10.5px] text-[#0284C7] font-medium">
                    {chargeKind === 'cash'
                      ? chargeSchedulePreview.terms > 1
                        ? `Due outflows: ${formatShortDueDate(chargeSchedulePreview.items[0].dueDate)} → ${formatShortDueDate(chargeSchedulePreview.items[chargeSchedulePreview.items.length - 1].dueDate)} (every ${formatOrdinalDay(card.dueDay)}) in Finance & Cashflow`
                        : `Due outflow: ${formatShortDueDate(chargeSchedulePreview.items[0].dueDate)} in Finance & Cashflow`
                      : chargeSchedulePreview.terms > 1
                        ? `Due dates: ${formatShortDueDate(chargeSchedulePreview.items[0].dueDate)} → ${formatShortDueDate(chargeSchedulePreview.items[chargeSchedulePreview.items.length - 1].dueDate)} (every ${formatOrdinalDay(card.dueDay)}) · Only due outflows go to Cashflow`
                        : `Cashflow due date: ${formatShortDueDate(chargeSchedulePreview.items[0].dueDate)} · Happening date excluded from Cashflow`}
                  </p>
                </div>
              ) : previewDueDate ? (
                <p className="text-[11px] text-[#0284C7] font-medium">
                  {chargeKind === 'cash'
                    ? `Cash Loan inflow on ${formatShortDueDate(chargeDate)} · Card due outflow on ${formatShortDueDate(previewDueDate)}`
                    : `Card due date · ${formatShortDueDate(previewDueDate)} (only due outflow goes to Cashflow)`}
                </p>
              ) : null}
            </div>

            {/* Field 4: Description */}
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Description
              </label>
              <input
                type="text"
                value={chargeDescription}
                onChange={(e) => setChargeDescription(e.target.value)}
                placeholder="e.g., GrabFood, Coffee, Groceries"
                maxLength={160}
                className="w-full px-3 py-2.5 rounded-xl bg-slate-50/70 border border-slate-200 text-sm text-slate-800 focus:outline-none focus:bg-white focus:ring-2 focus:ring-[#31b5ff]/35 focus:border-[#31b5ff]"
              />
            </div>

            {formError && (
              <p className="text-xs text-[#ff0000] flex items-center gap-1.5">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                {formError}
              </p>
            )}

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={closeComposer}
                className="px-4 py-2.5 min-h-[42px] rounded-xl text-xs font-semibold text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-5 py-2.5 min-h-[42px] rounded-xl bg-[#31b5ff] hover:bg-[#18A4F5] text-white text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
              >
                {editingEntryId ? 'Update Transaction' : 'Save Transaction'}
              </button>
            </div>
          </motion.form>
        )}
      </AnimatePresence>

      {/* 4B. Bank-Funded "Payment" Form (Mode of Payment, Amount, Date, Note) */}
      <AnimatePresence>
        {composerMode === 'payment' && (
          <motion.form
            key="cc-payment-form"
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
            onSubmit={handleSubmitPayment}
            className="rounded-3xl bg-white/95 backdrop-blur-md border border-slate-200/90 shadow-[0_10px_28px_rgba(15,23,42,0.06)] p-4 sm:p-5 space-y-3.5"
          >
            <div className="flex items-center justify-between gap-2">
              <p className="font-display text-sm font-bold text-slate-900">
                {editingEntryId ? 'Edit Card Payment' : 'Record Card Payment'}
              </p>
              <button
                type="button"
                aria-label="Close payment form"
                onClick={closeComposer}
                className="w-8 h-8 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Field 1: Mode of Payment (Positive-Balance Banks Only) */}
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1.5">
                Mode of Payment
              </label>

              {selectablePaymentBanks.length === 0 ? (
                <div className="rounded-2xl bg-amber-50/80 border border-amber-200/80 px-3.5 py-3 text-xs text-amber-800">
                  No bank currently has a positive balance. Fund a bank under{' '}
                  <span className="font-semibold">Banks / Savings</span> first to record a card
                  payment.
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {selectablePaymentBanks.map(({ bank, currentBalance }) => {
                    const selected = bank.id === paymentSourceBankId;
                    return (
                      <button
                        key={bank.id}
                        type="button"
                        onClick={() => {
                          setPaymentSourceBankId(bank.id);
                          setFormError(null);
                        }}
                        className={`w-full text-left px-3 py-2.5 min-h-[48px] rounded-2xl border flex items-center justify-between gap-2.5 transition-all cursor-pointer ${
                          selected
                            ? 'bg-[#E0F4FF]/70 border-[#31b5ff] ring-2 ring-[#31b5ff]/25'
                            : 'bg-slate-50/70 border-slate-200/80 hover:bg-white'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <UserAppLogo app={bank} sizeClass="w-8 h-8" textClass="text-[11px]" />
                          <span className="text-xs font-semibold text-slate-800 truncate">
                            {bank.name}
                          </span>
                        </div>
                        <span className="font-mono tabular-nums text-xs font-bold text-[#0284C7] shrink-0">
                          {formatPeso(currentBalance)}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Field 2 & 3: Amount (₱) & Date */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <div className="flex items-center justify-between gap-2 mb-1">
                  <label className="text-[11px] font-semibold text-slate-600">
                    Amount (₱)
                  </label>
                  <div className="flex items-center gap-2">
                    {metrics.billedStatementBalance > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          setPaymentAmountStr(String(metrics.billedStatementBalance));
                          setFormError(null);
                        }}
                        className="text-[11px] font-semibold text-[#0284C7] hover:underline whitespace-nowrap cursor-pointer"
                      >
                        Bills
                      </button>
                    )}
                    {metrics.unpaidCharges > 0 &&
                      metrics.unpaidCharges !== metrics.billedStatementBalance && (
                        <button
                          type="button"
                          onClick={() => {
                            setPaymentAmountStr(String(metrics.unpaidCharges));
                            setFormError(null);
                          }}
                          className="text-[11px] font-semibold text-slate-500 hover:text-[#0284C7] hover:underline whitespace-nowrap cursor-pointer"
                        >
                          Full
                        </button>
                      )}
                  </div>
                </div>
                <input
                  ref={paymentAmountRef}
                  type="text"
                  inputMode="decimal"
                  value={paymentAmountStr}
                  onChange={(e) => {
                    setPaymentAmountStr(e.target.value);
                    setFormError(null);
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
                  value={paymentDate}
                  onChange={(e) => {
                    setPaymentDate(e.target.value);
                    setFormError(null);
                  }}
                  className="w-full px-3 py-2.5 rounded-xl bg-slate-50/70 border border-slate-200 text-sm text-slate-800 focus:outline-none focus:bg-white focus:ring-2 focus:ring-[#31b5ff]/35 focus:border-[#31b5ff]"
                />
              </div>
            </div>

            {paymentExceedsBankBalance && selectedFundedBank && (
              <p className="text-[11px] text-amber-700 flex items-center gap-1.5">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                Exceeds {selectedFundedBank.bank.name}&apos;s current Finance balance (
                <span className="font-mono tabular-nums">
                  {formatPeso(selectedFundedBank.currentBalance)}
                </span>
                ).
              </p>
            )}

            {/* Field 4: Note */}
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Note (optional)
              </label>
              <input
                type="text"
                value={paymentNote}
                onChange={(e) => setPaymentNote(e.target.value)}
                placeholder="e.g., Statement payment, Partial pay"
                maxLength={160}
                className="w-full px-3 py-2.5 rounded-xl bg-slate-50/70 border border-slate-200 text-sm text-slate-800 focus:outline-none focus:bg-white focus:ring-2 focus:ring-[#31b5ff]/35 focus:border-[#31b5ff]"
              />
            </div>

            {formError && (
              <p className="text-xs text-[#ff0000] flex items-center gap-1.5">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                {formError}
              </p>
            )}

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={closeComposer}
                className="px-5 py-2.5 min-h-[44px] rounded-[14px] lg-glass-control text-sm font-semibold text-[#525866] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={selectablePaymentBanks.length === 0}
                className="px-6 py-2.5 min-h-[44px] rounded-full lg-btn-primary disabled:opacity-45 disabled:cursor-not-allowed text-sm font-semibold whitespace-nowrap cursor-pointer"
              >
                {editingEntryId ? 'Update payment' : 'Confirm payment'}
              </button>
            </div>
          </motion.form>
        )}
      </AnimatePresence>

      {/* 5. Dedicated Card Cashflow List Positioned Below the Credit Card Window */}
      <div className="space-y-3 pt-1">
        <div className="flex items-center justify-between gap-2 px-1">
          <div>
            <h2 className="font-display text-sm font-bold text-slate-900">
              Card Cashflow ({metrics.entries.length})
            </h2>
            <p className="text-[11px] text-slate-500">
              Charges mirror to Cashflow on due date · Payments isolated until logged
            </p>
          </div>
        </div>

        {metrics.entries.length === 0 ? (
          <div className="rounded-3xl bg-white/80 backdrop-blur-md border border-slate-200/80 px-5 py-8 text-center">
            <p className="text-sm font-semibold text-slate-700">
              No Card Cashflow entries yet
            </p>
            <p className="mt-1 text-xs text-slate-500 max-w-xs mx-auto">
              Tap <span className="font-semibold text-[#0284C7]">Add Transaction</span> to log a
              purchase on its due date or <span className="font-semibold text-slate-800">Payment</span>{' '}
              to pay down this card.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100 rounded-3xl border border-slate-200/80 bg-white/90 backdrop-blur-md shadow-[0_6px_22px_rgba(15,23,42,0.04)] overflow-hidden">
            {metrics.entries.map((entry) => {
              const isPayment = entry.delta > 0;
              const isHidden = entry.hidden === true;
              const isSyncedToCashflow = Boolean(entry.linkedCashflowTxId);
              const isPaidInMainCashflow = isFinanceEntryPaidInMainCashflow(
                entry,
                mainCashflowIndex,
                todayKey,
                hiddenIds
              );
              const status = metrics.entryStatusMap.get(entry.id);
              const entryTag = !isPayment
                ? resolveSelectedTag(entry.sourceKind, entry.sourceId, apps, categories, friends)
                : null;
              const sourceBank = entry.paymentSourceAppId
                ? bankById.get(entry.paymentSourceAppId)
                : undefined;
              const linkedCashflowTx = findLinkedMainCashflowTransaction(entry, mainCashflowIndex);
              const entryDueDate = !isPayment
                ? linkedCashflowTx?.date ?? entry.dueDate ?? computeCreditCardChargeDueDate(card, entry.date)
                : null;

              const title = isPayment
                ? entry.note || (sourceBank ? `Payment via ${sourceBank.name}` : 'Card Payment')
                : entry.note || entryTag?.label || entry.category || 'Card Charge';

              const statusLabel =
                status === 'hidden'
                  ? 'Hidden'
                  : isPaidInMainCashflow && !isPayment
                    ? 'Paid'
                    : status === 'payment'
                      ? 'Payment'
                      : status === 'billed'
                        ? 'Bills'
                        : status === 'paid'
                          ? 'Paid'
                          : 'Unbilled';

              const statusColorClass =
                status === 'hidden'
                  ? 'text-slate-400'
                  : isPaidInMainCashflow
                    ? 'text-emerald-700'
                    : status === 'payment'
                      ? 'text-[#0284C7]'
                      : status === 'billed'
                        ? 'text-[#ff0000]'
                        : status === 'paid'
                          ? 'text-emerald-600'
                          : 'text-slate-500';

              return (
                <div
                  key={entry.id}
                  className={`px-4 py-3.5 space-y-2 transition-colors ${
                    isHidden
                      ? 'opacity-50 hover:bg-slate-50/70'
                      : isPaidInMainCashflow
                        ? 'bg-emerald-50/90 hover:bg-emerald-100/60'
                        : 'hover:bg-slate-50/70'
                  }`}
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      {isPayment && sourceBank ? (
                        <UserAppLogo app={sourceBank} sizeClass="w-9 h-9" textClass="text-xs" />
                      ) : entryTag ? (
                        <span className="w-9 h-9 rounded-full overflow-hidden ring-1 ring-slate-200/90 flex items-center justify-center shrink-0">
                          <TagIconVisual
                            kind={entryTag.kind}
                            app={entryTag.kind === 'app' ? entryTag.item : undefined}
                            category={entryTag.kind === 'category' ? entryTag.item : undefined}
                            friend={entryTag.kind === 'friend' ? entryTag.item : undefined}
                            size="floating"
                          />
                        </span>
                      ) : (
                        <span
                          className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                            isPaidInMainCashflow
                              ? 'bg-emerald-100 text-emerald-700'
                              : isPayment
                                ? 'bg-[#E0F4FF] text-[#0284C7]'
                                : 'bg-red-50 text-[#ff0000]'
                          }`}
                        >
                          {isPayment ? (
                            <ArrowDownLeft className="w-4 h-4" />
                          ) : (
                            <ArrowUpRight className="w-4 h-4" />
                          )}
                        </span>
                      )}

                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <p
                            className={`text-xs sm:text-sm font-semibold text-slate-800 truncate ${
                              isHidden ? 'line-through' : ''
                            }`}
                          >
                            {title}
                          </p>
                          {isPaidInMainCashflow && (
                            <span
                              className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md border bg-emerald-100 border-emerald-300/90 text-emerald-700 text-[9.5px] font-bold leading-none shrink-0 select-none whitespace-nowrap"
                              title="Already paid in main Cashflow"
                            >
                              <Check className="w-2.5 h-2.5 shrink-0" strokeWidth={3} />
                              <span>Paid</span>
                            </span>
                          )}
                          {!isPayment && entry.isCashLoan && (
                            <span
                              className={`px-1.5 py-0.5 rounded-md border ${
                                isHidden
                                  ? 'bg-slate-200/80 border-slate-300 text-slate-500'
                                  : 'bg-[#fae6ff] border-[#d89ce8] text-[#7e22ce]'
                              } text-[9.5px] font-bold leading-none shrink-0 select-none`}
                              title="Cash Loan"
                            >
                              loan
                            </span>
                          )}
                          {!isPayment && (entry.businessLoanId || entry.sellBusinessId) && (
                            <span
                              className={`px-1.5 py-0.5 rounded-md border ${
                                isHidden
                                  ? 'bg-slate-200/80 border-slate-300 text-slate-500'
                                  : 'bg-[#FFF3B0] border-[#EED268] text-[#6B4E00]'
                              } text-[9.5px] font-bold leading-none shrink-0 select-none whitespace-nowrap`}
                              title={entry.sellBusinessId ? 'Sell Business' : 'Loan Business'}
                            >
                              {entry.sellBusinessId ? 'Sell Business' : 'Loan Business'}
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-slate-500 truncate">
                          {formatShortDueDate(entry.date)}
                          {entryDueDate ? (
                            <>
                              {' · '}
                              <span className="text-slate-600 font-medium">
                                Due {formatShortDueDate(entryDueDate)}
                              </span>
                            </>
                          ) : null}
                          {!isPayment &&
                          entry.installmentTerms &&
                          entry.installmentTerms > 1 &&
                          entry.installmentIndex ? (
                            <>
                              {' · '}
                              <span className="font-mono text-slate-600">
                                {entry.installmentIndex}/{entry.installmentTerms}
                              </span>
                            </>
                          ) : null}
                          {!isPayment && entry.interestPct && entry.interestPct > 0 ? (
                            <>
                              {' · '}
                              <span className="font-mono text-amber-700">
                                +{entry.interestPct}%
                              </span>
                            </>
                          ) : null}
                          {!isPayment && entryTag && entry.note ? (
                            <>
                              {' · '}
                              <span>{entryTag.label}</span>
                            </>
                          ) : null}
                          {isPayment && sourceBank ? (
                            <>
                              {' · '}
                              <span>Via {sourceBank.name}</span>
                            </>
                          ) : null}
                          {' · '}
                          <span className={`font-semibold ${statusColorClass}`}>{statusLabel}</span>
                          {!isPayment && isSyncedToCashflow ? (
                            <>
                              {' · '}
                              <span className="text-[#0284C7] font-medium">In Cashflow</span>
                            </>
                          ) : null}
                          {!isPayment && entry.isCashLoan ? (
                            <>
                              {' · '}
                              <span className="text-emerald-700 font-semibold">
                                Cash Loan
                                {entry.cashLoanDepositBankId && bankById.get(entry.cashLoanDepositBankId)
                                  ? ` → ${bankById.get(entry.cashLoanDepositBankId)?.name}`
                                  : ''}
                              </span>
                            </>
                          ) : null}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <span
                        className={`mr-1 font-mono tabular-nums text-xs sm:text-sm font-bold ${
                          isHidden
                            ? 'text-slate-400 line-through'
                            : isPaidInMainCashflow
                              ? 'text-emerald-700'
                              : isPayment
                                ? 'text-[#0284C7]'
                                : 'text-[#ff0000]'
                        }`}
                      >
                        {isPayment ? '+' : '−'}
                        {formatPeso(Math.abs(entry.delta))}
                      </span>

                      <button
                        type="button"
                        aria-label={`Edit ${title}`}
                        title="Edit"
                        onClick={() => handleStartEditEntry(entry)}
                        className="w-8 h-8 rounded-lg text-slate-400 hover:text-[#0284C7] hover:bg-[#E0F4FF]/70 flex items-center justify-center transition-colors cursor-pointer"
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                      </button>

                      <button
                        type="button"
                        aria-label={isHidden ? `Unhide ${title}` : `Hide ${title}`}
                        title={isHidden ? 'Unhide in Finance & Cashflow' : 'Hide in Finance & Cashflow'}
                        onClick={() => {
                          onToggleFinanceTransactionHidden(entry.id);
                          setNotice(
                            isHidden
                              ? 'Restored entry in Finance & Cashflow.'
                              : 'Hidden entry in Finance & Cashflow.'
                          );
                        }}
                        className={`w-8 h-8 rounded-lg flex items-center justify-center transition-colors cursor-pointer ${
                          isHidden
                            ? 'text-[#0284C7] bg-[#E0F4FF]/60 hover:bg-[#E0F4FF]'
                            : 'text-slate-400 hover:text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        {isHidden ? (
                          <Eye className="w-3.5 h-3.5" />
                        ) : (
                          <EyeOff className="w-3.5 h-3.5" />
                        )}
                      </button>

                      <button
                        type="button"
                        aria-label={`Delete ${title}`}
                        title="Delete"
                        onClick={() => setPendingDeleteEntry(entry)}
                        className="w-8 h-8 rounded-lg text-slate-300 hover:text-[#ff0000] hover:bg-red-50 flex items-center justify-center transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Per-row Cashflow Logging Action (Payments: toggle isolated vs logged; legacy unlinked charges: sync to due date) */}
                  {(isPayment || !isSyncedToCashflow) && (
                    <div className="pl-12 flex items-center justify-between gap-2">
                      <span className="text-[11px] text-slate-400 truncate">
                        {isPayment
                          ? isSyncedToCashflow
                            ? 'Logged in main Cashflow · Controls stay mirrored'
                            : 'Isolated in Finance · Not in main Cashflow yet'
                          : 'Not in main Cashflow yet'}
                      </span>

                      {isPayment ? (
                        <button
                          type="button"
                          onClick={() => {
                            onTogglePaymentCashflowSync(entry.id);
                            setNotice(
                              isSyncedToCashflow
                                ? 'Removed payment from Cashflow (kept isolated in Finance).'
                                : 'Logged payment to main Cashflow.'
                            );
                          }}
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 min-h-[30px] rounded-lg text-[11px] font-semibold border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                            isSyncedToCashflow
                              ? 'bg-[#E0F4FF]/80 border-[#31b5ff]/45 text-[#0284C7] hover:bg-rose-50 hover:border-rose-200 hover:text-rose-600'
                              : 'bg-white border-slate-200/90 text-slate-700 hover:border-[#31b5ff]/60 hover:text-[#0284C7] hover:bg-[#F0F9FF]'
                          }`}
                        >
                          {isSyncedToCashflow ? (
                            <>
                              <Check className="w-3 h-3 shrink-0" />
                              <span>In Cashflow</span>
                            </>
                          ) : (
                            <>
                              <Plus className="w-3 h-3 shrink-0" />
                              <span>Log to Cashflow</span>
                            </>
                          )}
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            onSyncChargeToCashflow(entry.id);
                            setNotice(
                              entryDueDate
                                ? `Mirrored charge to Cashflow on ${formatShortDueDate(entryDueDate)}.`
                                : 'Mirrored charge to Cashflow on due date.'
                            );
                          }}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 min-h-[30px] rounded-lg text-[11px] font-semibold border bg-white border-slate-200/90 text-slate-700 hover:border-[#31b5ff]/60 hover:text-[#0284C7] hover:bg-[#F0F9FF] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          <Plus className="w-3 h-3 shrink-0" />
                          <span>Log to Cashflow</span>
                        </button>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Floating Glassmorphic Tag Selector Overlay */}
      <FloatingTagOverlay
        activeKind={activeTagPickerKind}
        selectedKind={tagKind}
        selectedId={tagId}
        apps={apps}
        categories={categories}
        friends={friends}
        onSelect={(kind, id) => {
          setTagKind(kind);
          setTagId(id);
          setActiveTagPickerKind(null);
        }}
        onClearSelection={() => {
          setTagKind(undefined);
          setTagId(undefined);
        }}
        onRequestAdd={(kind) => {
          setQuickAddModalKind(kind);
        }}
        onClose={() => setActiveTagPickerKind(null)}
      />

      {/* Quick-Create Modals from FloatingTagOverlay */}
      <AppAccountModal
        isOpen={quickAddModalKind === 'app'}
        editingApp={null}
        onClose={() => setQuickAddModalKind(null)}
        onSave={(newApp) => {
          onSaveApp(newApp);
          setTagKind('app');
          setTagId(newApp.id);
          setQuickAddModalKind(null);
        }}
      />

      {/* Quick-Create Savings Bank Modal for Cash Loan Store Selector */}
      <AppAccountModal
        isOpen={addCashBankModalOpen}
        editingApp={null}
        defaultKind="savings"
        onClose={() => setAddCashBankModalOpen(false)}
        onSave={(newBank) => {
          onSaveApp(newBank);
          if (newBank.kind === 'savings') {
            setCashDepositBankId(newBank.id);
          }
          setAddCashBankModalOpen(false);
        }}
      />

      <CategoryModal
        isOpen={quickAddModalKind === 'category'}
        editingCategory={null}
        onClose={() => setQuickAddModalKind(null)}
        onSave={(newCat) => {
          onSaveCategory(newCat);
          setTagKind('category');
          setTagId(newCat.id);
          setQuickAddModalKind(null);
        }}
      />

      <FriendModal
        isOpen={quickAddModalKind === 'friend'}
        editingFriend={null}
        onClose={() => setQuickAddModalKind(null)}
        onSave={(newFriend) => {
          onSaveFriend(newFriend);
          setTagKind('friend');
          setTagId(newFriend.id);
          setQuickAddModalKind(null);
        }}
      />

      {/* Confirm Delete Card Cashflow Entry */}
      <ConfirmDeleteModal
        isOpen={pendingDeleteEntry !== null}
        title="Delete Card Entry"
        message={
          pendingDeleteEntry ? (
            <>
              Remove{' '}
              <span className="font-semibold text-slate-800">
                {pendingDeleteEntry.note || pendingDeleteEntry.category}
              </span>{' '}
              (
              <span className="font-mono tabular-nums font-semibold">
                {pendingDeleteEntry.delta > 0 ? '+' : '−'}
                {formatPeso(Math.abs(pendingDeleteEntry.delta))}
              </span>
              ) from <span className="font-semibold text-slate-800">{card.name}</span>
              {pendingDeleteEntry.pairedEntryId && pendingDeleteEntry.linkedCashflowTxId
                ? ', remove the mirrored Cashflow entry, and restore the linked bank balance? Available Credit, Bills, and Unbilled will recalculate immediately.'
                : pendingDeleteEntry.pairedEntryId
                  ? ' and restore the linked bank payment balance? Available Credit, Bills, and Unbilled will recalculate immediately.'
                  : pendingDeleteEntry.linkedCashflowTxId
                    ? ' and remove its mirrored Cashflow entry? Available Credit, Bills, and Unbilled will recalculate immediately.'
                    : '? Available Credit, Bills, and Unbilled will recalculate immediately.'}
            </>
          ) : (
            ''
          )
        }
        onCancel={() => setPendingDeleteEntry(null)}
        onConfirm={() => {
          if (pendingDeleteEntry) {
            onDeleteFinanceTransaction(pendingDeleteEntry.id);
          }
          setPendingDeleteEntry(null);
        }}
      />
    </div>
  );
};
