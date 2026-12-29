import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Check, ChevronRight, Edit2, Minimize2, Trash2, X } from 'lucide-react';
import { FinanceLoanItem } from '../utils/financeLoans';
import { MiniCardArtwork } from '../utils/cardManagement';
import { formatPeso } from '../utils/currency';
import { FunnyHumanAvatar } from '../utils/funnyHumanLogos';
import { formatShortDueDate } from '../utils/paymentPriority';
import { UserAppLogo } from '../utils/phAppsCatalog';

interface FinanceLoansSheetProps {
  variant: 'cards' | 'friends';
  loans: FinanceLoanItem[];
  onEditLoan?: (loan: FinanceLoanItem) => void;
  onDeleteLoan?: (loan: FinanceLoanItem) => void;
  /** Optional custom sheet heading (e.g. "Card loans" or "Credit loans") */
  title?: string;
  /** Optional custom empty state title */
  emptyTitle?: string;
  /** Optional custom empty state subtitle */
  emptySubtitle?: string;
}

function formatLoanDate(dateKey: string): string {
  const short = formatShortDueDate(dateKey);
  const year = dateKey.slice(0, 4);
  return year ? `${short}, ${year}` : short;
}

function formatMonthsLabel(months: number): string {
  const safe = Math.max(1, Math.round(months));
  return `${safe} ${safe === 1 ? 'month' : 'months'}`;
}

interface FinanceLoanDetailModalProps {
  loan: FinanceLoanItem | null;
  onClose: () => void;
  onEditLoan?: (loan: FinanceLoanItem) => void;
  onDeleteLoan?: (loan: FinanceLoanItem) => void;
}

export const FinanceLoanDetailModal: React.FC<FinanceLoanDetailModalProps> = ({
  loan,
  onClose,
  onEditLoan,
  onDeleteLoan,
}) => {
  const [confirmingDelete, setConfirmingDelete] = useState(false);

  // Reset inline delete confirmation whenever selected loan changes
  useEffect(() => {
    setConfirmingDelete(false);
  }, [loan?.id]);

  // Close detail modal on Escape key
  useEffect(() => {
    if (!loan) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [loan, onClose]);

  const firstUnpaidInstallmentId = useMemo(() => {
    if (!loan) return null;
    return loan.installments.find((inst) => !inst.isPaid)?.id ?? null;
  }, [loan]);

  const handleTriggerEdit = (target: FinanceLoanItem) => {
    if (!onEditLoan || !target.editRef) return;
    onClose();
    onEditLoan(target);
  };

  const handleConfirmDelete = (target: FinanceLoanItem) => {
    if (!onDeleteLoan || !target.editRef) return;
    setConfirmingDelete(false);
    onClose();
    onDeleteLoan(target);
  };

  return (
    <AnimatePresence>
      {loan && (
        <motion.div
          key="loan-detail-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/45 backdrop-blur-xs p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="loan-progress-modal-title"
          onClick={onClose}
        >
          <motion.div
            key="loan-detail-sheet"
            initial={{ opacity: 0, y: 18, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 14, scale: 0.98 }}
            transition={{ duration: 0.18, ease: 'easeOut' }}
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-md max-h-[88vh] flex flex-col rounded-t-3xl sm:rounded-2xl bg-white border border-slate-200/80 shadow-2xl overflow-hidden"
          >
            {/* Mobile drag handle */}
            <div className="sm:hidden w-10 h-1.5 bg-slate-200 rounded-full mx-auto mt-3 shrink-0" />

            {/* Header: Amount First + Edit & Close Actions */}
            <div className="flex items-start justify-between gap-3 px-5 pt-4 pb-3.5 border-b border-slate-100 shrink-0">
              <div className="min-w-0">
                <div className="flex items-center gap-2 min-w-0">
                  {loan.cardPresetId ? (
                    <MiniCardArtwork
                      presetId={loan.cardPresetId}
                      className="w-7 h-4.5 shrink-0"
                    />
                  ) : loan.fundingApp ? (
                    <UserAppLogo
                      app={loan.fundingApp}
                      sizeClass="w-6 h-6"
                      textClass="text-[9px]"
                    />
                  ) : null}
                  <h2
                    id="loan-progress-modal-title"
                    className={`font-mono tabular-nums text-2xl sm:text-[28px] font-bold tracking-[-0.03em] leading-tight truncate ${
                      loan.isBusinessLoan ? 'text-[#CA8A04]' : 'text-[#18181B]'
                    }`}
                  >
                    {formatPeso(loan.principalAmount)}
                  </h2>
                </div>
                <p className="mt-1 text-xs font-medium text-[#525866] flex items-center gap-1.5 flex-wrap">
                  <span className="truncate">{loan.sourceName}</span>
                  <span aria-hidden="true" className="text-slate-300">
                    ·
                  </span>
                  <span
                    className={`whitespace-nowrap ${
                      loan.isBusinessLoan ? 'font-semibold text-[#CA8A04]' : ''
                    }`}
                  >
                    {loan.loanKindLabel}
                  </span>
                  <span aria-hidden="true" className="text-slate-300">
                    ·
                  </span>
                  <span
                    className={`font-semibold whitespace-nowrap ${
                      loan.isFullyPaid ? 'text-emerald-700' : 'text-[#0284C7]'
                    }`}
                  >
                    {loan.isFullyPaid ? 'Fully paid' : 'Active'}
                  </span>
                </p>
              </div>

              <div className="flex items-center gap-0.5 -mr-2 -mt-1 shrink-0">
                {onEditLoan && loan.editRef && (
                  <button
                    type="button"
                    aria-label="Edit loan transaction"
                    title="Edit loan"
                    onClick={() => handleTriggerEdit(loan)}
                    className="w-11 h-11 rounded-xl flex items-center justify-center text-slate-500 hover:text-[#0284C7] hover:bg-[#E0F4FF]/70 transition-colors cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#31b5ff]/50"
                  >
                    <Edit2 className="w-4 h-4" />
                  </button>
                )}

                {onDeleteLoan && loan.editRef && (
                  <button
                    type="button"
                    aria-label="Delete loan transaction"
                    title="Delete loan"
                    onClick={() => setConfirmingDelete((prev) => !prev)}
                    className={`w-11 h-11 rounded-xl flex items-center justify-center transition-colors cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400/50 ${
                      confirmingDelete
                        ? 'text-rose-600 bg-rose-50'
                        : 'text-slate-400 hover:text-rose-600 hover:bg-rose-50'
                    }`}
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}

                <button
                  type="button"
                  aria-label="Close loan details"
                  onClick={onClose}
                  className="w-11 h-11 rounded-xl flex items-center justify-center text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#31b5ff]/50"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Inline Delete Confirmation Strip */}
            <AnimatePresence initial={false}>
              {confirmingDelete && onDeleteLoan && loan.editRef && (
                <motion.div
                  key="loan-delete-confirm"
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  exit={{ opacity: 0, height: 0 }}
                  transition={{ duration: 0.16, ease: 'easeOut' }}
                  className="overflow-hidden border-b border-rose-100 bg-rose-50/90 shrink-0"
                >
                  <div className="px-5 py-3 flex items-center justify-between gap-3">
                    <p className="text-xs font-medium text-rose-900 leading-snug">
                      Delete this loan and all its scheduled payments?
                    </p>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => setConfirmingDelete(false)}
                        className="min-h-[38px] px-3 rounded-lg text-xs font-semibold text-slate-600 hover:bg-white/80 transition-colors cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={() => handleConfirmDelete(loan)}
                        className="min-h-[38px] px-3.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-xs font-semibold text-white transition-colors cursor-pointer"
                      >
                        Delete
                      </button>
                    </div>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            {/* Scrollable Body: Progress Visual + Simplified Details + Monthly Installments */}
            <div className="px-5 py-4 overflow-y-auto space-y-5">
              {/* Repayment Progress Visual */}
              <div className="space-y-2.5">
                <div className="flex items-baseline justify-between gap-2 text-xs">
                  <span className="font-semibold text-[#18181B]">
                    {loan.paidInstallmentCount} of{' '}
                    {loan.installments.length || loan.months}{' '}
                    {(loan.installments.length || loan.months) === 1
                      ? 'month'
                      : 'months'}{' '}
                    paid
                  </span>
                  <span
                    className={`font-mono tabular-nums font-bold ${
                      loan.isFullyPaid ? 'text-emerald-700' : 'text-[#0284C7]'
                    }`}
                  >
                    {Math.round(loan.progressRatio * 100)}%
                  </span>
                </div>

                {/* Horizontal Progress Track */}
                <div
                  role="progressbar"
                  aria-valuenow={Math.round(loan.progressRatio * 100)}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-label="Loan repayment progress"
                  className="h-2.5 w-full rounded-full bg-slate-100 overflow-hidden"
                >
                  <motion.div
                    initial={{ scaleX: 0 }}
                    animate={{ scaleX: Math.max(0, Math.min(1, loan.progressRatio)) }}
                    transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
                    style={{ transformOrigin: 'left center' }}
                    className={`h-full w-full rounded-full ${
                      loan.isFullyPaid ? 'bg-emerald-500' : 'bg-[#31b5ff]'
                    }`}
                  />
                </div>

                <div className="flex items-center justify-between gap-3 text-xs tabular-nums">
                  <span className="text-slate-500">
                    Paid{' '}
                    <strong className="font-mono font-semibold text-emerald-700">
                      {formatPeso(loan.paidAmount)}
                    </strong>
                  </span>
                  <span className="text-slate-500">
                    Remaining{' '}
                    <strong
                      className={`font-mono font-semibold ${
                        loan.isFullyPaid ? 'text-emerald-700' : 'text-[#18181B]'
                      }`}
                    >
                      {formatPeso(loan.remainingAmount)}
                    </strong>
                  </span>
                </div>
              </div>

              {/* Simplified Loan Details */}
              <div className="border-t border-slate-100 pt-3.5 space-y-2.5 text-xs">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-slate-500">Date</span>
                  <span className="font-mono tabular-nums font-semibold text-[#18181B]">
                    {formatLoanDate(loan.date)}
                  </span>
                </div>

                <div className="flex items-center justify-between gap-3">
                  <span className="text-slate-500">
                    {loan.fundingApp
                      ? 'Loan app'
                      : loan.domain === 'card'
                        ? 'Card'
                        : loan.domain === 'friend'
                          ? 'Friend'
                          : 'Source'}
                  </span>
                  <span className="inline-flex items-center gap-2 font-semibold text-[#18181B] min-w-0">
                    {loan.domain === 'card' && loan.cardPresetId ? (
                      <MiniCardArtwork
                        presetId={loan.cardPresetId}
                        className="w-6 h-4 shrink-0"
                      />
                    ) : loan.fundingApp ? (
                      <UserAppLogo
                        app={loan.fundingApp}
                        sizeClass="w-5 h-5"
                        textClass="text-[8px]"
                      />
                    ) : loan.domain === 'friend' ? (
                      <span className="w-5 h-5 rounded-md overflow-hidden ring-1 ring-slate-200/80 shrink-0">
                        <FunnyHumanAvatar
                          logoId={loan.friendLogoId}
                          className="w-5 h-5"
                        />
                      </span>
                    ) : null}
                    <span className="truncate">{loan.sourceName}</span>
                  </span>
                </div>

                {loan.borrowerName && (
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-slate-500">Borrower</span>
                    <span className="font-semibold text-[#18181B] truncate">
                      {loan.borrowerName}
                    </span>
                  </div>
                )}

                {loan.businessName && (
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-slate-500">Business</span>
                    <span className="font-semibold text-[#18181B] truncate">
                      {loan.businessName}
                    </span>
                  </div>
                )}

                <div className="flex items-center justify-between gap-3">
                  <span className="text-slate-500">Term</span>
                  <span className="font-semibold text-[#18181B] tabular-nums">
                    {formatMonthsLabel(loan.months)}
                  </span>
                </div>

                <div className="flex items-center justify-between gap-3">
                  <span className="text-slate-500">Total payable</span>
                  <span className="font-mono tabular-nums font-semibold text-[#18181B]">
                    {formatPeso(loan.totalPayable)}
                    {loan.interestPct && loan.interestPct > 0 ? (
                      <span className="font-sans font-medium text-slate-400">
                        {' '}
                        · {loan.interestPct}%/mo
                      </span>
                    ) : null}
                  </span>
                </div>

                {loan.depositBankName && (
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-slate-500">Deposited to</span>
                    <span className="font-semibold text-[#18181B] truncate">
                      {loan.depositBankName}
                    </span>
                  </div>
                )}

                {loan.title &&
                  loan.title.toLowerCase() !==
                    `${loan.sourceName} cash loan`.toLowerCase() &&
                  loan.title.toLowerCase() !==
                    `borrow from ${loan.sourceName}`.toLowerCase() && (
                    <div className="flex items-start justify-between gap-4">
                      <span className="text-slate-500 shrink-0">Note</span>
                      <span className="font-medium text-[#18181B] text-right break-words">
                        {loan.title}
                      </span>
                    </div>
                  )}
              </div>

              {/* Monthly Installment Details (Step Progress Visual) */}
              {loan.installments.length > 0 && (
                <div className="border-t border-slate-100 pt-4 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-xs font-semibold text-[#18181B]">
                      {loan.installments.length > 1
                        ? 'Monthly installments'
                        : 'Payment schedule'}
                    </h3>
                    <span className="text-[11px] font-medium text-slate-400 tabular-nums">
                      {loan.paidInstallmentCount}/{loan.installments.length} paid
                    </span>
                  </div>

                  <ol className="space-y-0">
                    {loan.installments.map((inst, idx) => {
                      const isLast = idx === loan.installments.length - 1;
                      const isNextUp = inst.id === firstUnpaidInstallmentId;
                      const nextInst = loan.installments[idx + 1];
                      const connectorPaid = inst.isPaid && Boolean(nextInst?.isPaid);

                      const statusText = inst.isPaid
                        ? 'Paid'
                        : inst.isDueToday
                          ? 'Due today'
                          : inst.isOverdue
                            ? 'Overdue'
                            : isNextUp
                              ? 'Next due'
                              : 'Upcoming';

                      const statusColor = inst.isPaid
                        ? 'text-emerald-700'
                        : inst.isDueToday
                          ? 'text-[#ff0000]'
                          : inst.isOverdue
                            ? 'text-rose-600'
                            : isNextUp
                              ? 'text-[#0284C7]'
                              : 'text-slate-400';

                      return (
                        <li
                          key={inst.id}
                          className={`relative flex items-stretch gap-3 rounded-xl px-2.5 py-2 transition-colors ${
                            inst.isPaid ? 'bg-[#ECFDF3]/75' : ''
                          }`}
                        >
                          {/* Left Vertical Progress Node & Connector */}
                          <div className="relative flex flex-col items-center pt-0.5 shrink-0 w-5">
                            {inst.isPaid ? (
                              <span className="w-5 h-5 rounded-full bg-emerald-500 text-white flex items-center justify-center shrink-0 z-10">
                                <Check className="w-3 h-3" strokeWidth={2.75} />
                              </span>
                            ) : inst.isDueToday || inst.isOverdue ? (
                              <span className="w-5 h-5 rounded-full border-2 border-[#ff0000] bg-white flex items-center justify-center shrink-0 z-10">
                                <span className="w-1.5 h-1.5 rounded-full bg-[#ff0000]" />
                              </span>
                            ) : isNextUp ? (
                              <span className="w-5 h-5 rounded-full border-2 border-[#31b5ff] bg-white flex items-center justify-center shrink-0 z-10">
                                <span className="w-1.5 h-1.5 rounded-full bg-[#31b5ff]" />
                              </span>
                            ) : (
                              <span className="w-5 h-5 rounded-full border-2 border-slate-200 bg-white shrink-0 z-10" />
                            )}

                            {!isLast && (
                              <span
                                aria-hidden="true"
                                className={`w-[2px] flex-1 min-h-[18px] mt-1 -mb-3 ${
                                  connectorPaid ? 'bg-emerald-300' : 'bg-slate-200'
                                }`}
                              />
                            )}
                          </div>

                          {/* Middle: Month Label & Due Date */}
                          <div className="min-w-0 flex-1 py-0.5">
                            <p className="text-xs font-semibold text-[#18181B] leading-snug">
                              {loan.installments.length > 1
                                ? `Month ${inst.termIndex}`
                                : 'Full payment'}
                            </p>
                            <p className="font-mono tabular-nums text-[11px] text-slate-500 leading-snug">
                              {formatLoanDate(inst.dueDate)}
                              {inst.interestPct && inst.interestPct > 0 ? (
                                <span className="font-sans text-slate-400">
                                  {' '}
                                  · +{inst.interestPct}%
                                </span>
                              ) : null}
                            </p>
                          </div>

                          {/* Right: Installment Amount & Status */}
                          <div className="text-right shrink-0 py-0.5">
                            <p className="font-mono tabular-nums text-xs font-bold text-[#18181B] leading-snug whitespace-nowrap">
                              {formatPeso(inst.amount)}
                            </p>
                            <p
                              className={`text-[11px] font-medium leading-snug whitespace-nowrap ${statusColor}`}
                            >
                              {statusText}
                            </p>
                          </div>
                        </li>
                      );
                    })}
                  </ol>
                </div>
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

export const FinanceLoansSheet: React.FC<FinanceLoansSheetProps> = ({
  variant,
  loans,
  onEditLoan,
  onDeleteLoan,
  title,
  emptyTitle,
  emptySubtitle,
}) => {
  const [isExpanded, setIsExpanded] = useState(false);
  const [selectedLoanId, setSelectedLoanId] = useState<string | null>(null);

  const sheetTitle = title ?? (variant === 'cards' ? 'Cards loan' : 'Friends loan');

  const activeCount = useMemo(
    () => loans.filter((loan) => !loan.isFullyPaid).length,
    [loans]
  );

  const selectedLoan = useMemo(
    () => (selectedLoanId ? loans.find((loan) => loan.id === selectedLoanId) ?? null : null),
    [loans, selectedLoanId]
  );

  return (
    <>
      <section
        aria-label={sheetTitle}
        className="rounded-[22px] lg-card overflow-hidden"
      >
        {/* Minimizable Header Bar (Collapsed by default) */}
        <button
          type="button"
          aria-expanded={isExpanded}
          onClick={() => setIsExpanded((prev) => !prev)}
          className="w-full min-h-[54px] px-4 sm:px-5 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-slate-50/60 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#31b5ff]/50"
        >
          <span className="text-sm sm:text-[15px] font-semibold tracking-[-0.02em] text-[#18181B] whitespace-nowrap">
            {sheetTitle}
          </span>

          <span className="inline-flex items-center gap-2 shrink-0">
            <span className="text-xs sm:text-[13px] font-medium text-[#525866] tabular-nums whitespace-nowrap">
              {activeCount} {activeCount === 1 ? 'active loan' : 'active loans'}
            </span>
            {isExpanded && (
              <Minimize2 className="w-4 h-4 text-[#808796]" aria-hidden="true" />
            )}
          </span>
        </button>

        {/* Expandable List of Active & Completed Loans */}
        <AnimatePresence initial={false}>
          {isExpanded && (
            <motion.div
              key={`${variant}-loans-list`}
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              transition={{ duration: 0.18, ease: 'easeOut' }}
              className="overflow-hidden border-t border-slate-100/90"
            >
              {loans.length === 0 ? (
                <div className="px-4 sm:px-5 py-6 text-center">
                  <p className="text-xs font-semibold text-[#525866]">
                    {emptyTitle ??
                      (variant === 'cards' ? 'No card loans yet' : 'No friend loans yet')}
                  </p>
                  <p className="mt-1 text-[11px] text-[#808796]">
                    {emptySubtitle ??
                      (variant === 'cards'
                        ? 'Loans taken from your credit cards will appear here in order.'
                        : 'Tap a friend above to record a loan and track it here.')}
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-slate-100/90">
                  {loans.map((loan) => {
                    const rowBgClass = loan.isFullyPaid
                      ? 'bg-[#ECFDF3] hover:bg-[#E1FBE9]'
                      : 'bg-transparent hover:bg-slate-50/70';

                    const secondaryParty = loan.borrowerName ?? loan.businessName;
                    const subtitleText =
                      loan.isBusinessLoan && loan.domain === 'card' && secondaryParty
                        ? `${loan.sourceName} · ${secondaryParty}`
                        : loan.sourceName;

                    return (
                      <button
                        key={loan.id}
                        type="button"
                        onClick={() => setSelectedLoanId(loan.id)}
                        className={`w-full min-h-[56px] px-4 sm:px-5 py-3 flex items-center justify-between gap-2.5 sm:gap-3 text-left transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#31b5ff]/50 ${rowBgClass}`}
                      >
                        {/* Left: Origination Date + Source Name */}
                        <div className="min-w-0 flex-1">
                          <p className="font-mono tabular-nums text-xs font-semibold text-slate-700 whitespace-nowrap leading-snug">
                            {formatLoanDate(loan.date)}
                          </p>
                          <p className="text-[11px] text-slate-400 truncate leading-snug">
                            {subtitleText}
                          </p>
                        </div>

                        {/* Middle: Card / Loan App Icon + Loan Amount */}
                        <div className="flex items-center justify-end gap-1.5 shrink-0">
                          {loan.cardPresetId ? (
                            <MiniCardArtwork
                              presetId={loan.cardPresetId}
                              className="w-6 h-4 shrink-0"
                            />
                          ) : loan.fundingApp ? (
                            <UserAppLogo
                              app={loan.fundingApp}
                              sizeClass="w-5 h-5"
                              textClass="text-[8px]"
                            />
                          ) : null}
                          <p
                            className={`font-mono tabular-nums text-[13.5px] sm:text-sm font-bold whitespace-nowrap ${
                              loan.isBusinessLoan ? 'text-[#CA8A04]' : 'text-[#18181B]'
                            }`}
                          >
                            {formatPeso(loan.principalAmount)}
                          </p>
                        </div>

                        {/* Right: Months + Paid Check Indicator + Disclosure */}
                        <div className="flex items-center justify-end gap-1.5 min-w-[78px] sm:min-w-[92px] shrink-0">
                          {loan.isFullyPaid && (
                            <Check
                              aria-label="Fully paid"
                              className="w-3.5 h-3.5 text-emerald-600 shrink-0"
                              strokeWidth={2.5}
                            />
                          )}
                          <span
                            className={`text-xs font-medium whitespace-nowrap tabular-nums ${
                              loan.isFullyPaid ? 'text-emerald-700' : 'text-slate-500'
                            }`}
                          >
                            {formatMonthsLabel(loan.months)}
                          </span>
                          <ChevronRight className="w-3.5 h-3.5 text-slate-300 shrink-0" />
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </section>

      {/* Simple Loan Progress Detail Window */}
      <FinanceLoanDetailModal
        loan={selectedLoan}
        onClose={() => setSelectedLoanId(null)}
        onEditLoan={onEditLoan}
        onDeleteLoan={onDeleteLoan}
      />
    </>
  );
};
