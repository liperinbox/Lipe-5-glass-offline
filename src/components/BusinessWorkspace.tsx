import React, { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  Briefcase,
  Calendar,
  Check,
  ChevronDown,
  CreditCard,
  Edit2,
  LightbulbOff,
  Percent,
  Plus,
  Sparkles,
  Trash2,
  UserPlus,
  Wallet,
  X,
} from 'lucide-react';
import {
  BusinessLoanFundingKind,
  BusinessLoanRecord,
  LedgerState,
  UserApp,
  UserCard,
  UserFriend,
} from '../types/ledger';
import {
  MiniCardArtwork,
  computeRealTimeCreditCardAvailable,
  computeRealTimeDebtAppAvailable,
  formatOrdinalDay,
} from '../utils/cardManagement';
import {
  computeBusinessLoanSchedule,
  resolveFundingSource,
} from '../utils/businessLoanSync';
import { formatPeso, parseNumericInput } from '../utils/currency';
import { isValidDateKey } from '../utils/date';
import { FunnyHumanAvatar } from '../utils/funnyHumanLogos';
import { createTransactionId } from '../utils/parser';
import { formatShortDueDate } from '../utils/paymentPriority';
import { UserAppLogo } from '../utils/phAppsCatalog';
import { AppAccountModal } from './AppAccountModal';
import { ConfirmDeleteModal } from './ConfirmDeleteModal';
import { FriendModal } from './FriendModal';

interface BusinessWorkspaceProps {
  state: LedgerState;
  todayKey: string;
  hiddenIds: Set<string>;
  onToggleBusinessLoanEnabled: (enabled: boolean) => void;
  onSaveBusinessLoan: (loan: BusinessLoanRecord) => void;
  onDeleteBusinessLoan: (loanId: string) => void;
  onSaveFriend: (friend: UserFriend) => void;
  onSaveApp: (app: UserApp) => void;
  onOpenCardsModal: (focusCardId?: string | null) => void;
}

interface CreditSourceOption {
  kind: BusinessLoanFundingKind;
  id: string;
  name: string;
  creditLimit: number;
  availableCredit: number;
  unpaidCharges: number;
  dueLabel: string;
  card?: UserCard;
  app?: UserApp;
}

function roundPeso(val: number): number {
  return Math.round(val * 100) / 100;
}

export const BusinessWorkspace: React.FC<BusinessWorkspaceProps> = ({
  state,
  todayKey,
  hiddenIds,
  onToggleBusinessLoanEnabled,
  onSaveBusinessLoan,
  onDeleteBusinessLoan,
  onSaveFriend,
  onSaveApp,
  onOpenCardsModal,
}) => {
  const isEnabled = state.businessLoanEnabled !== false;
  const businessLoans = state.businessLoans ?? [];
  const friends = state.friends ?? [];
  const cards = state.cards ?? [];
  const apps = state.apps ?? [];
  const transactions = state.transactions ?? [];
  const financeTransactions = state.financeTransactions ?? [];

  const creditCards = useMemo(() => cards.filter((c) => c.kind === 'credit'), [cards]);
  const debtApps = useMemo(() => apps.filter((a) => a.kind === 'debt'), [apps]);

  // Composer state (Add / Edit Loan)
  const [composerOpen, setComposerOpen] = useState(false);
  const [editingLoanId, setEditingLoanId] = useState<string | null>(null);
  const [borrowerFriendId, setBorrowerFriendId] = useState<string>('');
  const [loanName, setLoanName] = useState<string>('');
  const [amountStr, setAmountStr] = useState<string>('');
  const [happeningDate, setHappeningDate] = useState<string>(todayKey);
  const [fundingSourceKind, setFundingSourceKind] = useState<BusinessLoanFundingKind | null>(null);
  const [fundingSourceId, setFundingSourceId] = useState<string>('');
  const [cardInterestStr, setCardInterestStr] = useState<string>('');
  const [profitInterestStr, setProfitInterestStr] = useState<string>('');
  const [termsStr, setTermsStr] = useState<string>('');
  const [formError, setFormError] = useState<string | null>(null);

  // Expanded schedule accordion per loan
  const [expandedLoanId, setExpandedLoanId] = useState<string | null>(null);
  // Inline quick modals
  const [friendModalOpen, setFriendModalOpen] = useState(false);
  const [debtAppModalOpen, setDebtAppModalOpen] = useState(false);
  // Delete confirmation
  const [pendingDeleteLoan, setPendingDeleteLoan] = useState<BusinessLoanRecord | null>(null);

  // Compute live available credit across both Credit Cards and Loan/Debt Apps
  // When editing an existing loan, exclude that loan's own synced entries so available credit reflects true headroom
  const creditSourceOptions = useMemo<CreditSourceOption[]>(() => {
    const filteredTxs = editingLoanId
      ? transactions.filter((t) => t.businessLoanId !== editingLoanId)
      : transactions;
    const filteredFinTxs = editingLoanId
      ? financeTransactions.filter((ft) => ft.businessLoanId !== editingLoanId)
      : financeTransactions;

    const options: CreditSourceOption[] = [];

    for (const card of creditCards) {
      const rt = computeRealTimeCreditCardAvailable(
        card,
        filteredTxs,
        filteredFinTxs,
        todayKey,
        hiddenIds
      );
      options.push({
        kind: 'card',
        id: card.id,
        name: card.name,
        creditLimit: rt.creditLimit,
        availableCredit: rt.availableCredit,
        unpaidCharges: rt.unpaidCharges,
        dueLabel: card.dueDay ? `Due ${formatOrdinalDay(card.dueDay)}` : 'Due 20th',
        card,
      });
    }

    for (const app of debtApps) {
      const rt = computeRealTimeDebtAppAvailable(app, filteredTxs, todayKey, hiddenIds);
      options.push({
        kind: 'app',
        id: app.id,
        name: app.name,
        creditLimit: rt.creditLimit,
        availableCredit: rt.availableCredit,
        unpaidCharges: rt.unpaidCharges,
        dueLabel: app.dueDay ? `Due ${formatOrdinalDay(app.dueDay)}` : 'Monthly',
        app,
      });
    }

    return options;
  }, [creditCards, debtApps, transactions, financeTransactions, todayKey, hiddenIds, editingLoanId]);

  const parsedAmount = useMemo(() => {
    const val = parseNumericInput(amountStr);
    return Number.isFinite(val) && val > 0 ? roundPeso(val) : 0;
  }, [amountStr]);

  const parsedCardInterest = useMemo(() => {
    if (!cardInterestStr.trim()) return 0;
    const val = parseNumericInput(cardInterestStr);
    return Number.isFinite(val) && val > 0 ? val : 0;
  }, [cardInterestStr]);

  const parsedProfitInterest = useMemo(() => {
    if (!profitInterestStr.trim()) return 0;
    const val = parseNumericInput(profitInterestStr);
    return Number.isFinite(val) && val > 0 ? val : 0;
  }, [profitInterestStr]);

  const parsedTerms = useMemo(() => {
    if (!termsStr.trim()) return 1;
    const val = Math.floor(Number(termsStr));
    return Number.isFinite(val) && val >= 1 ? Math.min(120, val) : 1;
  }, [termsStr]);

  const selectedSource = useMemo(() => {
    if (!fundingSourceKind || !fundingSourceId) return null;
    return resolveFundingSource(fundingSourceKind, fundingSourceId, cards, apps);
  }, [fundingSourceKind, fundingSourceId, cards, apps]);

  const liveSchedule = useMemo(() => {
    if (parsedAmount <= 0 || !isValidDateKey(happeningDate) || !selectedSource) return null;
    return computeBusinessLoanSchedule({
      principalAmount: parsedAmount,
      happeningDate,
      cardInterestPct: parsedCardInterest,
      profitInterestPct: parsedProfitInterest,
      terms: parsedTerms,
      source: selectedSource,
    });
  }, [
    parsedAmount,
    happeningDate,
    parsedCardInterest,
    parsedProfitInterest,
    parsedTerms,
    selectedSource,
  ]);

  // Portfolio-level KPI summary across all saved loans
  const portfolioSummary = useMemo(() => {
    let totalPrincipal = 0;
    let totalExpectedProfit = 0;
    let nextCollection: { date: string; amount: number; name: string } | null = null;

    for (const loan of businessLoans) {
      totalPrincipal = roundPeso(totalPrincipal + loan.principalAmount);
      const source = resolveFundingSource(loan.fundingSourceKind, loan.fundingSourceId, cards, apps);
      const sched = computeBusinessLoanSchedule({
        principalAmount: loan.principalAmount,
        happeningDate: loan.happeningDate,
        cardInterestPct: loan.cardInterestPct,
        profitInterestPct: loan.profitInterestPct,
        terms: loan.terms,
        source,
      });
      totalExpectedProfit = roundPeso(totalExpectedProfit + sched.totalProfit);

      for (const item of sched.items) {
        if (item.borrowerPayDate >= todayKey) {
          if (
            !nextCollection ||
            item.borrowerPayDate < nextCollection.date
          ) {
            nextCollection = {
              date: item.borrowerPayDate,
              amount: item.inflowAmount,
              name: loan.name,
            };
          }
        }
      }
    }

    return {
      totalPrincipal,
      totalExpectedProfit,
      nextCollection,
      loanCount: businessLoans.length,
    };
  }, [businessLoans, cards, apps, todayKey]);

  const txStatusById = useMemo(() => {
    const map = new Map<string, 'confirmed' | 'pending' | 'missed'>();
    for (const tx of transactions) {
      if (tx.businessLoanId) {
        map.set(tx.id, tx.status);
      }
    }
    return map;
  }, [transactions]);

  const resetComposer = () => {
    setEditingLoanId(null);
    setBorrowerFriendId('');
    setLoanName('');
    setAmountStr('');
    setHappeningDate(todayKey);
    setFundingSourceKind(null);
    setFundingSourceId('');
    setCardInterestStr('');
    setProfitInterestStr('');
    setTermsStr('');
    setFormError(null);
  };

  const handleOpenNewLoan = () => {
    resetComposer();
    setComposerOpen(true);
  };

  const handleEditLoan = (loan: BusinessLoanRecord) => {
    setEditingLoanId(loan.id);
    setBorrowerFriendId(loan.borrowerFriendId);
    setLoanName(loan.name);
    setAmountStr(String(loan.principalAmount));
    setHappeningDate(loan.happeningDate);
    setFundingSourceKind(loan.fundingSourceKind);
    setFundingSourceId(loan.fundingSourceId);
    setCardInterestStr(loan.cardInterestPct > 0 ? String(loan.cardInterestPct) : '');
    setProfitInterestStr(loan.profitInterestPct > 0 ? String(loan.profitInterestPct) : '');
    setTermsStr(loan.terms > 1 ? String(loan.terms) : '');
    setFormError(null);
    setComposerOpen(true);
  };

  const handleSelectFriend = (friend: UserFriend) => {
    const prevFriend = friends.find((f) => f.id === borrowerFriendId);
    setBorrowerFriendId(friend.id);
    if (!loanName.trim() || (prevFriend && loanName.trim() === prevFriend.name)) {
      setLoanName(friend.name);
    }
    setFormError(null);
  };

  const handleSubmitLoan = (e: React.FormEvent) => {
    e.preventDefault();
    if (!borrowerFriendId) {
      setFormError('Select a borrower from your Friends list first.');
      return;
    }
    const trimmedName = loanName.trim();
    if (!trimmedName) {
      setFormError('Enter a name or label for this loan.');
      return;
    }
    if (parsedAmount <= 0) {
      setFormError('Enter a valid loan amount greater than ₱0.');
      return;
    }
    if (!isValidDateKey(happeningDate)) {
      setFormError('Select a valid happening date.');
      return;
    }
    if (!fundingSourceKind || !fundingSourceId || !selectedSource) {
      setFormError('Select a Credit Card or Loan/Debt App to fund this loan.');
      return;
    }

    const existing = editingLoanId
      ? businessLoans.find((l) => l.id === editingLoanId)
      : undefined;

    const record: BusinessLoanRecord = {
      id: existing?.id ?? createTransactionId(),
      borrowerFriendId,
      name: trimmedName.slice(0, 120),
      principalAmount: parsedAmount,
      happeningDate,
      fundingSourceKind,
      fundingSourceId,
      cardInterestPct: parsedCardInterest,
      profitInterestPct: parsedProfitInterest,
      terms: parsedTerms,
      createdAt: existing?.createdAt ?? Date.now(),
      updatedAt: Date.now(),
    };

    onSaveBusinessLoan(record);
    setComposerOpen(false);
    setExpandedLoanId(record.id);
    resetComposer();
  };

  const showCreditSources = parsedAmount > 0;
  const showInterestAndTerms =
    parsedAmount > 0 && isValidDateKey(happeningDate) && Boolean(selectedSource);

  return (
    <section
      aria-label="Business workspace"
      className="w-full max-w-5xl mx-auto pb-8 space-y-5"
    >
      {/* Main Liquid Glass Loan Business Sheet */}
      <div className="rounded-[28px] lg-sheet lg-refract-edge overflow-hidden">
        {/* Card Header with Top-Right Master Light Switch */}
        <div className="px-5 sm:px-6 pt-5 pb-4 border-b border-white/65 flex items-start justify-between gap-4">
          <div className="flex items-start gap-3.5 min-w-0">
            <div
              className={`w-11 h-11 rounded-2xl border flex items-center justify-center shrink-0 transition-colors ${
                isEnabled
                  ? 'bg-[#E0F4FF] border-[#31b5ff]/35 text-[#0284C7]'
                  : 'bg-slate-100 border-slate-200 text-slate-400'
              }`}
            >
              <Briefcase className="w-5 h-5" strokeWidth={2} />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="font-display text-lg sm:text-xl font-bold tracking-tight text-slate-900">
                  Loan Business
                </h1>
                <span
                  className={`text-[11px] font-semibold tracking-tight ${
                    isEnabled ? 'text-[#0284C7]' : 'text-slate-400'
                  }`}
                >
                  {isEnabled ? '· Synced to Finance & Cashflow' : '· Reflections Paused'}
                </span>
              </div>
              <p className="mt-0.5 text-xs sm:text-sm text-slate-500">
                Credit-funded lending with automatic card limits, borrower inflows, and due-date outflows.
              </p>
            </div>
          </div>

          {/* Standalone Master Toggle Switch */}
          <div className="shrink-0 flex items-center">
            <button
              type="button"
              role="switch"
              aria-checked={isEnabled}
              aria-label={
                isEnabled
                  ? 'Deactivate Loan Business reflections in Finance and Cashflow'
                  : 'Activate Loan Business reflections in Finance and Cashflow'
              }
              title={
                isEnabled
                  ? 'Loan Business sync active — click to pause'
                  : 'Loan Business sync paused — click to activate'
              }
              onClick={() => onToggleBusinessLoanEnabled(!isEnabled)}
              className="group min-h-[44px] inline-flex items-center justify-center shrink-0 cursor-pointer focus-visible:outline-none"
            >
              <span
                aria-hidden="true"
                className={`relative inline-flex h-7 w-12 items-center rounded-full transition-colors duration-200 group-focus-visible:ring-2 group-focus-visible:ring-[#31b5ff]/50 group-focus-visible:ring-offset-2 ${
                  isEnabled ? 'bg-[#31b5ff]' : 'bg-slate-200'
                }`}
              >
                <span
                  className={`inline-block h-5 w-5 rounded-full bg-white shadow-sm transition-transform duration-200 ${
                    isEnabled ? 'translate-x-6' : 'translate-x-1'
                  }`}
                />
              </span>
            </button>
          </div>
        </div>

        {/* Paused Notice when Light Switch is OFF */}
        <AnimatePresence initial={false}>
          {!isEnabled && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              transition={{ duration: 0.2 }}
              className="overflow-hidden border-b border-slate-200/80 bg-slate-50"
            >
              <div className="px-5 sm:px-6 py-3 flex items-center justify-between gap-3 text-xs text-slate-600">
                <div className="flex items-center gap-2 min-w-0">
                  <LightbulbOff className="w-4 h-4 text-slate-400 shrink-0" />
                  <span>
                    Light switch is <strong>OFF</strong> — all Loan Business entries have been
                    removed from <strong>Finance</strong> and <strong>Cashflow</strong>. Turn it
                    back ON anytime to re-sync your saved loans.
                  </span>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Single-Elevation Portfolio KPI Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 divide-x divide-slate-200/80 border-b border-slate-200/80 bg-slate-50/50">
          <div className="px-5 py-3.5">
            <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-400">
              Principal Lent
            </p>
            <p className="mt-1 font-mono tabular-nums text-lg sm:text-xl font-bold text-slate-900">
              {formatPeso(portfolioSummary.totalPrincipal)}
            </p>
          </div>

          <div className="px-5 py-3.5">
            <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-400">
              Est. Net Profit
            </p>
            <p className="mt-1 font-mono tabular-nums text-lg sm:text-xl font-bold text-[#16A34A]">
              +{formatPeso(portfolioSummary.totalExpectedProfit)}
            </p>
          </div>

          <div className="px-5 py-3.5">
            <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-400">
              Next Collection
            </p>
            {portfolioSummary.nextCollection ? (
              <div className="mt-1">
                <p className="font-mono tabular-nums text-base sm:text-lg font-bold text-[#0284C7]">
                  {formatPeso(portfolioSummary.nextCollection.amount)}
                </p>
                <p className="text-[11px] text-slate-500 truncate">
                  {formatShortDueDate(portfolioSummary.nextCollection.date)} ·{' '}
                  {portfolioSummary.nextCollection.name}
                </p>
              </div>
            ) : (
              <p className="mt-1 font-mono text-lg font-bold text-slate-300">—</p>
            )}
          </div>

          <div className="px-5 py-3.5">
            <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-400">
              Saved Loans
            </p>
            <p className="mt-1 font-mono tabular-nums text-lg sm:text-xl font-bold text-slate-900">
              {portfolioSummary.loanCount}{' '}
              <span className="text-xs font-sans font-medium text-slate-400">
                {portfolioSummary.loanCount === 1 ? 'record' : 'records'}
              </span>
            </p>
          </div>
        </div>

        {/* Action Bar + Progressive Add/Edit Loan Composer */}
        <div className="p-5 sm:p-6 space-y-5">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-sm sm:text-base font-bold text-slate-900">
                {composerOpen
                  ? editingLoanId
                    ? 'Edit Loan Transaction'
                    : 'New Loan Transaction'
                  : 'Loan Ledger'}
              </h2>
              <p className="text-xs text-slate-500">
                {composerOpen
                  ? 'Borrower pays 1 day before the card/app due date. Happening date stays out of Cashflow.'
                  : 'Manage borrowers, credit sources, and installment schedules.'}
              </p>
            </div>

            {composerOpen ? (
              <button
                type="button"
                onClick={() => {
                  setComposerOpen(false);
                  resetComposer();
                }}
                className="inline-flex items-center gap-1.5 px-5 min-h-[44px] rounded-[14px] lg-glass-control text-[#525866] text-sm font-semibold whitespace-nowrap shrink-0 cursor-pointer"
              >
                <X className="w-4 h-4" />
                Cancel
              </button>
            ) : (
              <button
                type="button"
                onClick={handleOpenNewLoan}
                className="inline-flex items-center gap-1.5 px-6 py-3 min-h-[44px] rounded-full lg-btn-primary text-sm font-semibold whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="w-4 h-4" strokeWidth={2.5} />
                Add loan
              </button>
            )}
          </div>

          {/* Guided Progressive Composer */}
          <AnimatePresence initial={false}>
            {composerOpen && (
              <motion.form
                initial={{ opacity: 0, y: -6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.2 }}
                onSubmit={handleSubmitLoan}
                className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 sm:p-5 space-y-5"
              >
                {/* STEP 1: Select Borrower (Friends Logo) + Loan Name */}
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-xs font-bold uppercase tracking-[0.08em] text-slate-600">
                      1. Select Borrower (Friends)
                    </label>
                    <button
                      type="button"
                      onClick={() => setFriendModalOpen(true)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[36px] rounded-xl bg-white hover:bg-[#F0F9FF] border border-slate-200 hover:border-[#31b5ff]/50 text-[#0284C7] text-xs font-semibold transition-colors cursor-pointer"
                    >
                      <UserPlus className="w-3.5 h-3.5" />
                      New Friend
                    </button>
                  </div>

                  {friends.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-slate-300 bg-white px-4 py-5 text-center space-y-2.5">
                      <p className="text-xs font-medium text-slate-600">
                        No friends added yet. Add a friend to pick their avatar as the borrower.
                      </p>
                      <button
                        type="button"
                        onClick={() => setFriendModalOpen(true)}
                        className="inline-flex items-center gap-1.5 px-4 min-h-[42px] rounded-xl bg-[#31b5ff] hover:bg-[#18A4F5] text-white text-xs font-semibold transition-colors cursor-pointer"
                      >
                        <UserPlus className="w-4 h-4" />
                        Add First Friend
                      </button>
                    </div>
                  ) : (
                    <div className="flex items-stretch gap-2.5 overflow-x-auto pb-1 no-scrollbar">
                      {friends.map((friend) => {
                        const active = borrowerFriendId === friend.id;
                        return (
                          <button
                            key={friend.id}
                            type="button"
                            onClick={() => handleSelectFriend(friend)}
                            className={`shrink-0 min-w-[84px] max-w-[108px] px-2.5 py-2.5 rounded-xl border flex flex-col items-center gap-1.5 transition-all cursor-pointer ${
                              active
                                ? 'bg-[#E0F4FF] border-[#31b5ff] ring-2 ring-[#31b5ff]/30 text-slate-900'
                                : 'bg-white border-slate-200 hover:border-slate-300 text-slate-600'
                            }`}
                          >
                            <FunnyHumanAvatar logoId={friend.logoId} className="w-10 h-10" />
                            <span className="text-[11px] font-semibold truncate w-full text-center">
                              {friend.name}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {/* Loan / Borrower Name */}
                  <div>
                    <label
                      htmlFor="business-loan-name"
                      className="block text-xs font-semibold text-slate-700 mb-1.5"
                    >
                      Loan Name / Label
                    </label>
                    <input
                      id="business-loan-name"
                      type="text"
                      placeholder="e.g., Juan — Cash Loan or Gadget Installment"
                      value={loanName}
                      onChange={(e) => {
                        setLoanName(e.target.value);
                        setFormError(null);
                      }}
                      className="w-full h-11 px-3.5 rounded-xl bg-white border border-slate-200 text-sm text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-[#31b5ff]"
                    />
                  </div>
                </div>

                {/* STEP 2: Amount & Happening Date Side-by-Side */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="business-loan-amount"
                      className="block text-xs font-bold uppercase tracking-[0.08em] text-slate-600 mb-1.5"
                    >
                      2. Amount (₱)
                    </label>
                    <div className="relative">
                      <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 font-mono text-sm font-bold text-slate-400">
                        ₱
                      </span>
                      <input
                        id="business-loan-amount"
                        type="text"
                        inputMode="decimal"
                        placeholder="0.00"
                        value={amountStr}
                        onChange={(e) => {
                          setAmountStr(e.target.value);
                          setFormError(null);
                        }}
                        className="w-full h-11 pl-8 pr-3.5 rounded-xl bg-white border border-slate-200 font-mono tabular-nums text-sm font-semibold text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#31b5ff]"
                      />
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="business-loan-date"
                      className="block text-xs font-bold uppercase tracking-[0.08em] text-slate-600 mb-1.5"
                    >
                      Happening Date
                    </label>
                    <div className="relative">
                      <input
                        id="business-loan-date"
                        type="date"
                        value={happeningDate}
                        onChange={(e) => {
                          setHappeningDate(e.target.value);
                          setFormError(null);
                        }}
                        className="w-full h-11 px-3.5 rounded-xl bg-white border border-slate-200 font-mono tabular-nums text-sm text-slate-800 focus:outline-none focus:border-[#31b5ff]"
                      />
                    </div>
                  </div>
                </div>

                {/* STEP 3: Real-Time Available Credit Cards & Loan/Debt Apps (Revealed once Amount > 0) */}
                <AnimatePresence initial={false}>
                  {showCreditSources && (
                    <motion.div
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: 'auto' }}
                      exit={{ opacity: 0, height: 0 }}
                      transition={{ duration: 0.22 }}
                      className="overflow-hidden"
                    >
                      <div className="space-y-2.5 pt-1">
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <span className="text-xs font-bold uppercase tracking-[0.08em] text-slate-600">
                            3. Select Credit Card or Loan App (Real-Time Available Limit)
                          </span>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => onOpenCardsModal(null)}
                              className="text-[11px] font-semibold text-[#0284C7] hover:underline cursor-pointer"
                            >
                              + Credit Card
                            </button>
                            <span className="text-slate-300">·</span>
                            <button
                              type="button"
                              onClick={() => setDebtAppModalOpen(true)}
                              className="text-[11px] font-semibold text-[#0284C7] hover:underline cursor-pointer"
                            >
                              + Loan App
                            </button>
                          </div>
                        </div>

                        {creditSourceOptions.length === 0 ? (
                          <div className="rounded-xl border border-dashed border-slate-300 bg-white p-4 text-center space-y-2.5">
                            <p className="text-xs text-slate-600">
                              No Credit Cards or Loan/Debt Apps configured yet. Add one to fund this loan.
                            </p>
                            <div className="flex items-center justify-center gap-2 flex-wrap">
                              <button
                                type="button"
                                onClick={() => onOpenCardsModal(null)}
                                className="inline-flex items-center gap-1.5 px-3.5 min-h-[40px] rounded-xl bg-[#31b5ff] hover:bg-[#18A4F5] text-white text-xs font-semibold cursor-pointer"
                              >
                                <CreditCard className="w-3.5 h-3.5" />
                                Add Credit Card
                              </button>
                              <button
                                type="button"
                                onClick={() => setDebtAppModalOpen(true)}
                                className="inline-flex items-center gap-1.5 px-3.5 min-h-[40px] rounded-xl bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-semibold cursor-pointer"
                              >
                                <Wallet className="w-3.5 h-3.5" />
                                Add Loan App
                              </button>
                            </div>
                          </div>
                        ) : (
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                            {creditSourceOptions.map((opt) => {
                              const isSelected =
                                fundingSourceKind === opt.kind && fundingSourceId === opt.id;
                              const afterAvailable = roundPeso(opt.availableCredit - parsedAmount);
                              const exceedsLimit =
                                opt.creditLimit > 0 && parsedAmount > opt.availableCredit;

                              return (
                                <button
                                  key={`${opt.kind}:${opt.id}`}
                                  type="button"
                                  onClick={() => {
                                    setFundingSourceKind(opt.kind);
                                    setFundingSourceId(opt.id);
                                    setFormError(null);
                                  }}
                                  className={`w-full text-left rounded-xl border p-3.5 transition-all cursor-pointer ${
                                    isSelected
                                      ? 'bg-[#F0F9FF] border-[#31b5ff] ring-2 ring-[#31b5ff]/25'
                                      : 'bg-white border-slate-200 hover:border-slate-300'
                                  }`}
                                >
                                  <div className="flex items-center justify-between gap-2">
                                    <div className="flex items-center gap-2.5 min-w-0">
                                      {opt.card ? (
                                        <MiniCardArtwork
                                          presetId={opt.card.presetId}
                                          className="w-9 h-6"
                                        />
                                      ) : opt.app ? (
                                        <UserAppLogo app={opt.app} sizeClass="w-8 h-8" textClass="text-[10px] font-bold" />
                                      ) : null}
                                      <div className="min-w-0">
                                        <p className="text-xs sm:text-sm font-bold text-slate-900 truncate">
                                          {opt.name}
                                        </p>
                                        <p className="text-[11px] text-slate-500">
                                          {opt.kind === 'card' ? 'Credit Card' : 'Loan / Debt App'} ·{' '}
                                          {opt.dueLabel}
                                        </p>
                                      </div>
                                    </div>
                                    {isSelected && (
                                      <span className="w-6 h-6 rounded-full bg-[#31b5ff] text-white flex items-center justify-center shrink-0">
                                        <Check className="w-3.5 h-3.5" strokeWidth={2.8} />
                                      </span>
                                    )}
                                  </div>

                                  <div className="mt-2.5 pt-2 border-t border-slate-100 flex items-center justify-between gap-2 text-[11px]">
                                    <div>
                                      <span className="text-slate-400">Available: </span>
                                      <span className="font-mono tabular-nums font-bold text-slate-800">
                                        {formatPeso(opt.availableCredit)}
                                      </span>
                                      {opt.creditLimit > 0 && (
                                        <span className="font-mono tabular-nums text-slate-400">
                                          {' '}
                                          / {formatPeso(opt.creditLimit)}
                                        </span>
                                      )}
                                    </div>
                                    <div
                                      className={`font-mono tabular-nums font-semibold ${
                                        exceedsLimit ? 'text-amber-600' : 'text-[#0284C7]'
                                      }`}
                                    >
                                      {exceedsLimit ? (
                                        <span className="inline-flex items-center gap-1">
                                          <AlertTriangle className="w-3 h-3" />
                                          Over limit
                                        </span>
                                      ) : (
                                        <>After {formatPeso(Math.max(0, afterAvailable))}</>
                                      )}
                                    </div>
                                  </div>
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>

                {/* STEP 4: Card Interest (%), My Profit Interest (%), Terms & Live Preview */}
                <AnimatePresence initial={false}>
                  {showInterestAndTerms && (
                    <motion.div
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: 'auto' }}
                      exit={{ opacity: 0, height: 0 }}
                      transition={{ duration: 0.22 }}
                      className="overflow-hidden"
                    >
                      <div className="space-y-4 pt-1">
                        <span className="block text-xs font-bold uppercase tracking-[0.08em] text-slate-600">
                          4. Card Interest, Your Profit Interest &amp; Terms
                        </span>

                        {/* Single-lane 3-column inputs */}
                        <div className="grid grid-cols-3 gap-2.5 sm:gap-3">
                          <div>
                            <label
                              htmlFor="business-card-interest"
                              className="block text-[11px] font-semibold text-slate-600 mb-1 truncate"
                            >
                              Card Interest (%)
                            </label>
                            <div className="relative">
                              <input
                                id="business-card-interest"
                                type="text"
                                inputMode="decimal"
                                placeholder="0"
                                value={cardInterestStr}
                                onChange={(e) => setCardInterestStr(e.target.value)}
                                className="w-full h-11 pl-3 pr-7 rounded-xl bg-white border border-slate-200 font-mono tabular-nums text-sm font-semibold text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#31b5ff]"
                              />
                              <Percent className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400" />
                            </div>
                          </div>

                          <div>
                            <label
                              htmlFor="business-profit-interest"
                              className="block text-[11px] font-semibold text-[#15803D] mb-1 truncate"
                            >
                              My Profit Interest (%)
                            </label>
                            <div className="relative">
                              <input
                                id="business-profit-interest"
                                type="text"
                                inputMode="decimal"
                                placeholder="0"
                                value={profitInterestStr}
                                onChange={(e) => setProfitInterestStr(e.target.value)}
                                className="w-full h-11 pl-3 pr-7 rounded-xl bg-emerald-50/50 border border-emerald-300/80 font-mono tabular-nums text-sm font-semibold text-emerald-900 placeholder:text-emerald-400 focus:outline-none focus:border-emerald-500"
                              />
                              <Percent className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-emerald-500" />
                            </div>
                          </div>

                          <div>
                            <label
                              htmlFor="business-loan-terms"
                              className="block text-[11px] font-semibold text-slate-600 mb-1 truncate"
                            >
                              Terms (Months)
                            </label>
                            <input
                              id="business-loan-terms"
                              type="number"
                              min={1}
                              max={120}
                              inputMode="numeric"
                              placeholder="1"
                              value={termsStr}
                              onChange={(e) => setTermsStr(e.target.value)}
                              className="w-full h-11 px-3 rounded-xl bg-white border border-slate-200 font-mono tabular-nums text-sm font-semibold text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#31b5ff]"
                            />
                          </div>
                        </div>

                        {/* Live Reflection & Profit Preview */}
                        {liveSchedule && (
                          <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
                            <div className="grid grid-cols-3 divide-x divide-slate-200/80 border-b border-slate-200/80">
                              <div className="p-3">
                                <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                                  Borrower Pays / Mo
                                </p>
                                <p className="mt-0.5 font-mono tabular-nums text-xs sm:text-sm font-bold text-[#0284C7]">
                                  +{formatPeso(liveSchedule.items[0]?.inflowAmount ?? 0)}
                                </p>
                                <p className="text-[10px] text-slate-400">1 day before due</p>
                              </div>

                              <div className="p-3">
                                <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                                  Card Outflow / Mo
                                </p>
                                <p className="mt-0.5 font-mono tabular-nums text-xs sm:text-sm font-bold text-[#ff0000]">
                                  −{formatPeso(liveSchedule.items[0]?.outflowAmount ?? 0)}
                                </p>
                                <p className="text-[10px] text-slate-400">On card due date</p>
                              </div>

                              <div className="p-3 bg-emerald-50/40">
                                <p className="text-[10px] font-semibold uppercase tracking-wider text-emerald-700">
                                  Total Net Profit
                                </p>
                                <p className="mt-0.5 font-mono tabular-nums text-xs sm:text-sm font-bold text-[#16A34A]">
                                  +{formatPeso(liveSchedule.totalProfit)}
                                </p>
                                <p className="text-[10px] text-emerald-700/80">
                                  +{formatPeso(liveSchedule.monthlyProfitInterest)}/mo
                                </p>
                              </div>
                            </div>

                            <div className="max-h-44 overflow-y-auto divide-y divide-slate-100">
                              {liveSchedule.items.map((item) => (
                                <div
                                  key={item.termIndex}
                                  className="px-3.5 py-2 flex items-center justify-between gap-2 text-[11px]"
                                >
                                  <span className="font-mono text-slate-400 shrink-0">
                                    #{item.termIndex}/{liveSchedule.terms}
                                  </span>
                                  <div className="flex items-center gap-3 flex-wrap justify-end font-mono tabular-nums">
                                    <span className="text-[#0284C7] inline-flex items-center gap-1">
                                      <ArrowDownLeft className="w-3 h-3 shrink-0" />
                                      {formatShortDueDate(item.borrowerPayDate)} +
                                      {formatPeso(item.inflowAmount)}
                                    </span>
                                    <span className="text-[#ff0000] inline-flex items-center gap-1">
                                      <ArrowUpRight className="w-3 h-3 shrink-0" />
                                      {formatShortDueDate(item.dueDate)} −
                                      {formatPeso(item.outflowAmount)}
                                    </span>
                                  </div>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>

                {formError && (
                  <div className="flex items-center gap-2 text-xs text-[#ff0000] bg-rose-50 border border-rose-200 rounded-xl px-3.5 py-2.5">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>{formError}</span>
                  </div>
                )}

                <div className="flex items-center justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setComposerOpen(false);
                      resetComposer();
                    }}
                    className="px-5 min-h-[44px] rounded-[14px] lg-glass-control text-sm font-semibold text-[#525866] cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="px-6 py-3 min-h-[44px] rounded-full lg-btn-primary text-sm font-semibold cursor-pointer"
                  >
                    {editingLoanId ? 'Update loan & sync' : 'Save loan & sync'}
                  </button>
                </div>
              </motion.form>
            )}
          </AnimatePresence>

          {/* Saved Loans Ledger List */}
          {businessLoans.length === 0 ? (
            !composerOpen && (
              <div className="rounded-2xl lg-card border-dashed px-6 py-10 text-center">
                <div className="mx-auto w-12 h-12 rounded-2xl bg-[rgba(49,181,255,0.12)] text-[#31b5ff] flex items-center justify-center">
                  <Sparkles className="w-5 h-5" />
                </div>
                <h3 className="mt-3 text-base font-semibold tracking-[-0.02em] text-[#525866]">
                  Start your loan business ledger
                </h3>
                <p className="mt-1 text-sm text-[#808796] max-w-md mx-auto">
                  Select a friend as borrower, enter the amount and happening date, choose any
                  credit card or loan app with live credit limit, and set card &amp; profit interest.
                </p>
                <button
                  type="button"
                  onClick={handleOpenNewLoan}
                  className="mt-4 inline-flex items-center gap-1.5 px-6 py-3 min-h-[44px] rounded-full lg-btn-primary text-sm font-semibold cursor-pointer"
                >
                  <Plus className="w-4 h-4" strokeWidth={2.5} />
                  Add first loan transaction
                </button>
              </div>
            )
          ) : (
            <div className="space-y-3">
              {businessLoans.map((loan) => {
                const friend = friends.find((f) => f.id === loan.borrowerFriendId);
                const source = resolveFundingSource(
                  loan.fundingSourceKind,
                  loan.fundingSourceId,
                  cards,
                  apps
                );
                const schedule = computeBusinessLoanSchedule({
                  principalAmount: loan.principalAmount,
                  happeningDate: loan.happeningDate,
                  cardInterestPct: loan.cardInterestPct,
                  profitInterestPct: loan.profitInterestPct,
                  terms: loan.terms,
                  source,
                });
                const isExpanded = expandedLoanId === loan.id;
                const firstItem = schedule.items[0];

                return (
                  <div
                    key={loan.id}
                    className={`rounded-2xl border transition-colors ${
                      isEnabled
                        ? 'bg-white border-slate-200/90'
                        : 'bg-slate-50/70 border-slate-200/70 opacity-85'
                    }`}
                  >
                    <div className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="flex items-start gap-3 min-w-0">
                        <FunnyHumanAvatar
                          logoId={friend?.logoId}
                          className="w-11 h-11 shrink-0"
                        />
                        <div className="min-w-0 space-y-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <p className="font-display text-sm sm:text-base font-bold text-slate-900 truncate">
                              {loan.name}
                            </p>
                            {source?.kind === 'card' && (
                              <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-600">
                                <MiniCardArtwork
                                  presetId={source.card.presetId}
                                  className="w-7 h-4.5"
                                />
                                <span>{source.card.name}</span>
                              </span>
                            )}
                            {source?.kind === 'app' && (
                              <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-600">
                                <UserAppLogo app={source.app} sizeClass="w-5 h-5" textClass="text-[8px] font-bold" />
                                <span>{source.app.name}</span>
                              </span>
                            )}
                          </div>

                          <p className="text-xs text-slate-500 flex items-center gap-1.5 flex-wrap">
                            <span className="font-mono tabular-nums font-semibold text-slate-700">
                              {formatPeso(loan.principalAmount)}
                            </span>
                            <span>·</span>
                            <span>
                              {loan.terms} {loan.terms === 1 ? 'term' : 'terms'}
                            </span>
                            <span>·</span>
                            <span className="font-mono tabular-nums">
                              Card {loan.cardInterestPct}%
                            </span>
                            <span>+</span>
                            <span className="font-mono tabular-nums font-semibold text-[#16A34A]">
                              Profit {loan.profitInterestPct}%
                            </span>
                            <span>·</span>
                            <span className="inline-flex items-center gap-1 font-mono text-[11px]">
                              <Calendar className="w-3 h-3 text-slate-400" />
                              {formatShortDueDate(loan.happeningDate)}
                            </span>
                          </p>

                          {firstItem && (
                            <div className="flex items-center gap-3 flex-wrap text-[11px] font-mono tabular-nums">
                              <span className="text-[#0284C7] font-semibold">
                                Inflow +{formatPeso(firstItem.inflowAmount)}/mo (
                                {formatShortDueDate(firstItem.borrowerPayDate)})
                              </span>
                              <span className="text-[#ff0000] font-semibold">
                                Outflow −{formatPeso(firstItem.outflowAmount)}/mo (
                                {formatShortDueDate(firstItem.dueDate)})
                              </span>
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center justify-between sm:justify-end gap-2 shrink-0 pt-2 sm:pt-0 border-t sm:border-t-0 border-slate-100">
                        <div className="text-left sm:text-right mr-1">
                          <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                            Net Profit
                          </p>
                          <p className="font-mono tabular-nums text-sm sm:text-base font-bold text-[#16A34A]">
                            +{formatPeso(schedule.totalProfit)}
                          </p>
                        </div>

                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedLoanId(isExpanded ? null : loan.id)
                            }
                            aria-expanded={isExpanded}
                            className="inline-flex items-center gap-1 px-2.5 min-h-[38px] rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-600 transition-colors cursor-pointer"
                          >
                            <span>Schedule</span>
                            <ChevronDown
                              className={`w-3.5 h-3.5 transition-transform ${
                                isExpanded ? 'rotate-180' : ''
                              }`}
                            />
                          </button>

                          <button
                            type="button"
                            aria-label={`Edit ${loan.name}`}
                            onClick={() => handleEditLoan(loan)}
                            className="w-9 h-9 rounded-xl text-slate-400 hover:text-[#0284C7] hover:bg-[#E0F4FF]/70 flex items-center justify-center transition-colors cursor-pointer"
                          >
                            <Edit2 className="w-4 h-4" />
                          </button>

                          <button
                            type="button"
                            aria-label={`Delete ${loan.name}`}
                            onClick={() => setPendingDeleteLoan(loan)}
                            className="w-9 h-9 rounded-xl text-slate-400 hover:text-[#ff0000] hover:bg-rose-50 flex items-center justify-center transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    </div>

                    {/* Expandable Full Installment Schedule */}
                    <AnimatePresence initial={false}>
                      {isExpanded && (
                        <motion.div
                          initial={{ opacity: 0, height: 0 }}
                          animate={{ opacity: 1, height: 'auto' }}
                          exit={{ opacity: 0, height: 0 }}
                          transition={{ duration: 0.2 }}
                          className="overflow-hidden border-t border-slate-200/80 bg-slate-50/70"
                        >
                          <div className="divide-y divide-slate-200/60">
                            {schedule.items.map((item) => {
                              const inStatus = txStatusById.get(
                                `bl_cf_in_${loan.id}_${item.termIndex}`
                              );
                              const outStatus = txStatusById.get(
                                `bl_cf_out_${loan.id}_${item.termIndex}`
                              );

                              return (
                                <div
                                  key={item.termIndex}
                                  className="px-4 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                                >
                                  <div className="flex items-center gap-2 text-slate-500">
                                    <span className="font-mono font-bold text-slate-700">
                                      Term {item.termIndex}/{schedule.terms}
                                    </span>
                                    <span className="font-mono tabular-nums text-[11px]">
                                      Principal {formatPeso(item.principal)}
                                      {item.cardInterest > 0
                                        ? ` + Card ${formatPeso(item.cardInterest)}`
                                        : ''}
                                      {item.profitInterest > 0
                                        ? ` + Profit ${formatPeso(item.profitInterest)}`
                                        : ''}
                                    </span>
                                  </div>

                                  <div className="flex items-center gap-4 flex-wrap font-mono tabular-nums">
                                    <span className="inline-flex items-center gap-1 text-[#0284C7] font-semibold">
                                      <ArrowDownLeft className="w-3.5 h-3.5" />
                                      {formatShortDueDate(item.borrowerPayDate)} +
                                      {formatPeso(item.inflowAmount)}
                                      {isEnabled && inStatus === 'confirmed' && (
                                        <span className="text-[10px]" title="Confirmed in Cashflow">
                                          ✅
                                        </span>
                                      )}
                                    </span>
                                    <span className="inline-flex items-center gap-1 text-[#ff0000] font-semibold">
                                      <ArrowUpRight className="w-3.5 h-3.5" />
                                      {formatShortDueDate(item.dueDate)} −
                                      {formatPeso(item.outflowAmount)}
                                      {isEnabled && outStatus === 'confirmed' && (
                                        <span className="text-[10px]" title="Paid in Cashflow">
                                          ✅
                                        </span>
                                      )}
                                    </span>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Inline Quick Add Friend Modal */}
      <FriendModal
        isOpen={friendModalOpen}
        editingFriend={null}
        onClose={() => setFriendModalOpen(false)}
        onSave={(friend) => {
          onSaveFriend(friend);
          setBorrowerFriendId(friend.id);
          if (!loanName.trim()) {
            setLoanName(friend.name);
          }
        }}
      />

      {/* Inline Quick Add Loan / Debt App Modal */}
      <AppAccountModal
        isOpen={debtAppModalOpen}
        editingApp={null}
        defaultKind="debt"
        onClose={() => setDebtAppModalOpen(false)}
        onSave={(app) => {
          onSaveApp(app);
          if (app.kind === 'debt') {
            setFundingSourceKind('app');
            setFundingSourceId(app.id);
          }
          setDebtAppModalOpen(false);
        }}
      />

      {/* Confirm Delete Loan Modal */}
      <ConfirmDeleteModal
        isOpen={pendingDeleteLoan !== null}
        title="Delete Loan Record"
        message={
          pendingDeleteLoan ? (
            <>
              Delete{' '}
              <span className="font-semibold text-slate-800">{pendingDeleteLoan.name}</span> (
              <span className="font-mono tabular-nums font-semibold">
                {formatPeso(pendingDeleteLoan.principalAmount)}
              </span>
              )? All reflected entries in Finance and Cashflow for this loan will also be removed.
            </>
          ) : (
            ''
          )
        }
        onCancel={() => setPendingDeleteLoan(null)}
        onConfirm={() => {
          if (pendingDeleteLoan) {
            onDeleteBusinessLoan(pendingDeleteLoan.id);
            if (editingLoanId === pendingDeleteLoan.id) {
              setComposerOpen(false);
              resetComposer();
            }
          }
          setPendingDeleteLoan(null);
        }}
      />
    </section>
  );
};
