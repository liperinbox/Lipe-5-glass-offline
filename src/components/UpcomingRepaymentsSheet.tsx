import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ChevronRight, X } from 'lucide-react';
import {
  FinanceLoanItem,
  UpcomingRepaymentItem,
  buildUpcomingRepayments,
} from '../utils/financeLoans';
import { MiniCardArtwork } from '../utils/cardManagement';
import { formatPeso } from '../utils/currency';
import { FunnyHumanAvatar } from '../utils/funnyHumanLogos';
import { formatShortDueDate } from '../utils/paymentPriority';
import { UserAppLogo } from '../utils/phAppsCatalog';
import { FinanceLoanDetailModal } from './FinanceLoansSheet';

interface UpcomingRepaymentsSheetProps {
  variant: 'cards' | 'friends' | 'all';
  loans: FinanceLoanItem[];
  todayKey: string;
  onEditLoan?: (loan: FinanceLoanItem) => void;
  onDeleteLoan?: (loan: FinanceLoanItem) => void;
  /** Show all upcoming repayments instead of limiting to top 3 */
  showAll?: boolean;
  /** Pin the nearest credit card due as Top 1 while keeping all remaining repayments chronological */
  prioritizeNearestCardDue?: boolean;
  /** Merge all unpaid dues for the same credit card on the same due date into 1 row */
  mergeCardDuesByDate?: boolean;
  /** Simplified, compact layout (used inside a focused card view) */
  compact?: boolean;
  /** Omit redundant card name when already scoped to a single card */
  hideCardSourceName?: boolean;
}

function formatDueDateFull(dateKey: string): string {
  const short = formatShortDueDate(dateKey);
  const year = dateKey.slice(0, 4);
  return year ? `${short}, ${year}` : short;
}

function isGenericLoanTitle(title: string, sourceName: string): boolean {
  const clean = title.trim().toLowerCase();
  const src = sourceName.trim().toLowerCase();
  return (
    !clean ||
    clean === src ||
    clean === `${src} cash loan` ||
    clean === `${src} loan` ||
    clean === `borrow from ${src}` ||
    clean === `${src} · business loan` ||
    clean === 'business loan'
  );
}

function buildSourceSubtitle(
  item: UpcomingRepaymentItem,
  hideCardSourceName = false
): string {
  const { loan } = item;
  if (item.mergedItems && item.mergedItems.length > 1) {
    return hideCardSourceName ? 'Combined' : loan.sourceName;
  }

  if (hideCardSourceName && loan.domain === 'card') {
    if (loan.isBusinessLoan && loan.borrowerName) {
      const cleanTitle = loan.title.trim();
      if (
        cleanTitle &&
        !isGenericLoanTitle(cleanTitle, loan.sourceName) &&
        cleanTitle.toLowerCase() !== loan.borrowerName.toLowerCase() &&
        cleanTitle.toLowerCase() !== `${loan.borrowerName} · business loan`.toLowerCase()
      ) {
        return `${loan.borrowerName} · ${cleanTitle}`;
      }
      return loan.borrowerName;
    }
    const cleanTitle = loan.title.trim();
    if (!isGenericLoanTitle(cleanTitle, loan.sourceName)) {
      return cleanTitle;
    }
    return loan.loanKindLabel;
  }

  if (loan.isBusinessLoan && loan.domain === 'card' && loan.borrowerName) {
    return `${loan.sourceName} · ${loan.borrowerName}`;
  }
  const cleanTitle = loan.title.trim();
  return isGenericLoanTitle(cleanTitle, loan.sourceName)
    ? loan.sourceName
    : `${loan.sourceName} · ${cleanTitle}`;
}

function formatTermProgress(item: UpcomingRepaymentItem, compact = false): string {
  if (item.mergedItems && item.mergedItems.length > 1) {
    return `${item.mergedItems.length} dues`;
  }
  if (item.totalTerms > 1) {
    return compact
      ? `${item.termIndex}/${item.totalTerms}`
      : `Month ${item.termIndex} of ${item.totalTerms}`;
  }
  return compact ? '1/1' : 'Full payment';
}

function formatCompactCountdown(item: UpcomingRepaymentItem): string {
  if (item.dayDiff < 0) return `${Math.abs(item.dayDiff)}d late`;
  if (item.dayDiff === 0) return 'Today';
  if (item.dayDiff === 1) return 'Tomorrow';
  if (Number.isFinite(item.dayDiff) && item.dayDiff < Number.MAX_SAFE_INTEGER) {
    return `in ${item.dayDiff}d`;
  }
  return 'Upcoming';
}

export const UpcomingRepaymentsSheet: React.FC<UpcomingRepaymentsSheetProps> = ({
  variant,
  loans,
  todayKey,
  onEditLoan,
  onDeleteLoan,
  showAll = false,
  prioritizeNearestCardDue = false,
  mergeCardDuesByDate,
  compact = false,
  hideCardSourceName = false,
}) => {
  const [selectedLoanId, setSelectedLoanId] = useState<string | null>(null);
  const [selectedMergedGroupId, setSelectedMergedGroupId] = useState<string | null>(null);

  const effectiveMergeCards = mergeCardDuesByDate ?? variant !== 'friends';

  const allUpcoming = useMemo(
    () =>
      buildUpcomingRepayments(loans, todayKey, {
        prioritizeNearestCardDue,
        mergeCardDuesByDate: effectiveMergeCards,
      }),
    [loans, todayKey, prioritizeNearestCardDue, effectiveMergeCards]
  );

  const visibleItems = useMemo(
    () => (showAll ? allUpcoming : allUpcoming.slice(0, 3)),
    [allUpcoming, showAll]
  );
  const topOne = visibleItems[0] ?? null;
  const secondaryItems = visibleItems.slice(1);

  const selectedLoan = useMemo(
    () => (selectedLoanId ? loans.find((loan) => loan.id === selectedLoanId) ?? null : null),
    [loans, selectedLoanId]
  );

  const selectedMergedGroup = useMemo(
    () =>
      selectedMergedGroupId
        ? allUpcoming.find(
            (item) =>
              item.id === selectedMergedGroupId &&
              Boolean(item.mergedItems && item.mergedItems.length > 1)
          ) ?? null
        : null,
    [allUpcoming, selectedMergedGroupId]
  );

  useEffect(() => {
    if (!selectedMergedGroup) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSelectedMergedGroupId(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [selectedMergedGroup]);

  const handleSelectItem = (item: UpcomingRepaymentItem) => {
    if (item.mergedItems && item.mergedItems.length > 1) {
      setSelectedMergedGroupId(item.id);
      return;
    }
    setSelectedLoanId(item.loanId);
  };

  const headerMeta =
    allUpcoming.length === 0
      ? 'All caught up'
      : !showAll && allUpcoming.length > 3
        ? `Top 3 of ${allUpcoming.length}`
        : `${allUpcoming.length} upcoming`;

  const topOneUrgent = Boolean(topOne && (topOne.isOverdue || topOne.isDueToday));

  return (
    <>
      <section
        aria-label="Upcoming repayments"
        className="rounded-[22px] lg-card overflow-hidden"
      >
        {/* Sheet Header */}
        <div
          className={`${
            compact ? 'px-4 pt-3.5 pb-2.5' : 'px-4 sm:px-5 pt-4 pb-3'
          } flex items-baseline justify-between gap-3`}
        >
          <h2 className="text-sm sm:text-[15px] font-semibold tracking-[-0.02em] text-[#18181B] whitespace-nowrap">
            Upcoming repayments
          </h2>
          <span className="text-xs font-medium text-[#808796] tabular-nums whitespace-nowrap">
            {headerMeta}
          </span>
        </div>

        {!topOne ? (
          <div className={`${compact ? 'px-4 pb-4 pt-0.5' : 'px-4 sm:px-5 pb-5 pt-1'} text-center`}>
            <p className="text-xs font-semibold text-[#525866]">
              No upcoming repayments
            </p>
            <p className="mt-1 text-[11px] text-[#808796]">
              {variant === 'all'
                ? 'Active card dues, loan apps, and friend repayments will appear here automatically.'
                : variant === 'cards'
                  ? 'Active card dues and loan due dates will appear here automatically.'
                  : 'Active friend loan due dates will appear here automatically.'}
            </p>
          </div>
        ) : compact ? (
          /* ================= SIMPLIFIED COMPACT MODE (ALL UPCOMING, TOP 1 HIGHLIGHTED) ================= */
          <div>
            {/* Top 1: Compact Highlighted Next Repayment */}
            <div className="px-3.5 pb-2.5">
              <button
                type="button"
                onClick={() => handleSelectItem(topOne)}
                className={`group w-full text-left rounded-[16px] px-3.5 py-3 border transition-all duration-200 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#31b5ff]/60 ${
                  topOneUrgent
                    ? 'bg-gradient-to-br from-[#FFF1F2] via-[#FFF8F8] to-white border-[#ff0000]/25 hover:border-[#ff0000]/45 shadow-[0_8px_20px_-14px_rgba(255,0,0,0.3)]'
                    : 'bg-gradient-to-br from-[#ECF8FF] via-[#F6FBFF] to-white border-[#31b5ff]/35 hover:border-[#31b5ff]/60 shadow-[0_8px_20px_-14px_rgba(49,181,255,0.45)]'
                }`}
              >
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <span
                    className={`font-semibold truncate ${
                      topOneUrgent ? 'text-[#ff0000]' : 'text-[#0284C7]'
                    }`}
                  >
                    Next up · {topOne.countdownLabel}
                  </span>
                  <span className="font-mono tabular-nums font-semibold text-[#525866] whitespace-nowrap shrink-0">
                    {formatDueDateFull(topOne.dueDate)}
                  </span>
                </div>

                <div className="mt-2 flex items-center justify-between gap-2.5">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 min-w-0">
                      {!hideCardSourceName && topOne.loan.cardPresetId && (
                        <MiniCardArtwork
                          presetId={topOne.loan.cardPresetId}
                          className="w-6 h-4 shrink-0"
                        />
                      )}
                      <p
                        className={`font-mono tabular-nums text-xl sm:text-[22px] font-bold tracking-[-0.025em] leading-tight truncate ${
                          topOne.loan.isBusinessLoan ? 'text-[#CA8A04]' : 'text-[#18181B]'
                        }`}
                      >
                        {formatPeso(topOne.amount)}
                      </p>
                    </div>
                    <p className="mt-0.5 text-[11px] text-[#525866] flex items-center gap-1.5 min-w-0">
                      <span className="font-medium text-[#18181B] truncate">
                        {buildSourceSubtitle(topOne, hideCardSourceName)}
                      </span>
                      <span aria-hidden="true" className="text-slate-300 shrink-0">
                        ·
                      </span>
                      <span className="text-[#808796] font-mono tabular-nums whitespace-nowrap shrink-0">
                        {formatTermProgress(topOne, true)}
                      </span>
                    </p>
                  </div>

                  <ChevronRight
                    className={`w-4 h-4 shrink-0 transition-transform duration-150 group-hover:translate-x-0.5 ${
                      topOneUrgent ? 'text-[#ff0000]/75' : 'text-[#0284C7]'
                    }`}
                  />
                </div>
              </button>
            </div>

            {/* Remaining Upcoming Repayments (All remaining rows, compact) */}
            {secondaryItems.length > 0 && (
              <div className="border-t border-slate-100/90 divide-y divide-slate-100/90">
                {secondaryItems.map((item) => {
                  const isUrgent = item.isOverdue || item.isDueToday;

                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleSelectItem(item)}
                      className="w-full min-h-[44px] px-4 py-2 flex items-center justify-between gap-2.5 text-left hover:bg-slate-50/75 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#31b5ff]/50"
                    >
                      <div className="min-w-0 flex-1 flex items-center gap-2">
                        <span className="font-mono tabular-nums text-xs font-semibold text-slate-700 whitespace-nowrap shrink-0">
                          {formatDueDateFull(item.dueDate)}
                        </span>
                        <span aria-hidden="true" className="text-slate-300 text-xs shrink-0">
                          ·
                        </span>
                        <span className="text-[11px] text-slate-500 truncate">
                          {buildSourceSubtitle(item, hideCardSourceName)}
                        </span>
                        <span className="font-mono tabular-nums text-[10.5px] text-slate-400 whitespace-nowrap shrink-0">
                          {formatTermProgress(item, true)}
                        </span>
                      </div>

                      <div className="flex items-center justify-end gap-2 shrink-0">
                        <span
                          className={`hidden sm:inline text-[11px] font-medium whitespace-nowrap tabular-nums ${
                            isUrgent ? 'text-[#ff0000]' : 'text-[#808796]'
                          }`}
                        >
                          {formatCompactCountdown(item)}
                        </span>
                        <p
                          className={`font-mono tabular-nums text-[13px] font-bold whitespace-nowrap ${
                            item.loan.isBusinessLoan ? 'text-[#CA8A04]' : 'text-[#18181B]'
                          }`}
                        >
                          {formatPeso(item.amount)}
                        </p>
                        <ChevronRight className="w-3.5 h-3.5 text-slate-300 shrink-0" />
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        ) : (
          /* ================= STANDARD OVERVIEW MODE (TOP 3, TOP 1 FEATURED) ================= */
          <div>
            {/* Top 1: Bigger & Highlighted Next Repayment */}
            <div className="px-4 sm:px-5 pb-3.5">
              <button
                type="button"
                onClick={() => handleSelectItem(topOne)}
                className={`group w-full text-left rounded-[18px] p-4 sm:p-5 border transition-all duration-200 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#31b5ff]/60 ${
                  topOneUrgent
                    ? 'bg-gradient-to-br from-[#FFF1F2] via-[#FFF8F8] to-white border-[#ff0000]/25 hover:border-[#ff0000]/45 shadow-[0_12px_28px_-16px_rgba(255,0,0,0.3)]'
                    : 'bg-gradient-to-br from-[#ECF8FF] via-[#F6FBFF] to-white border-[#31b5ff]/35 hover:border-[#31b5ff]/60 shadow-[0_12px_28px_-16px_rgba(49,181,255,0.45)]'
                }`}
              >
                {/* Top Metadata Row (Clean Unboxed Text) */}
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span
                    className={`font-semibold tracking-[-0.01em] truncate ${
                      topOneUrgent ? 'text-[#ff0000]' : 'text-[#0284C7]'
                    }`}
                  >
                    {prioritizeNearestCardDue && topOne.loan.domain === 'card'
                      ? `Nearest card due · ${topOne.countdownLabel}`
                      : `Next up · ${topOne.countdownLabel}`}
                  </span>
                  <span className="font-mono tabular-nums font-semibold text-[#525866] whitespace-nowrap shrink-0">
                    {formatDueDateFull(topOne.dueDate)}
                  </span>
                </div>

                {/* Prominent Hero Amount & Source Row */}
                <div className="mt-3 flex items-end justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2.5 min-w-0">
                      {topOne.loan.cardPresetId ? (
                        <MiniCardArtwork
                          presetId={topOne.loan.cardPresetId}
                          className="w-8 h-5 sm:w-9 sm:h-5.5 shrink-0"
                        />
                      ) : topOne.loan.fundingApp ? (
                        <UserAppLogo
                          app={topOne.loan.fundingApp}
                          sizeClass="w-7 h-7 rounded-lg"
                          textClass="text-[9px] font-bold"
                        />
                      ) : topOne.loan.domain === 'friend' ? (
                        <span className="w-7 h-7 rounded-full overflow-hidden ring-1 ring-[#31b5ff]/30 shrink-0">
                          <FunnyHumanAvatar
                            logoId={topOne.loan.friendLogoId}
                            className="w-7 h-7"
                          />
                        </span>
                      ) : null}

                      <p
                        className={`font-mono tabular-nums text-[26px] sm:text-[32px] font-bold tracking-[-0.03em] leading-none truncate ${
                          topOne.loan.isBusinessLoan ? 'text-[#CA8A04]' : 'text-[#18181B]'
                        }`}
                      >
                        {formatPeso(topOne.amount)}
                      </p>
                    </div>

                    <p className="mt-2.5 text-xs sm:text-[13px] text-[#525866] flex items-center gap-1.5 min-w-0">
                      <span className="font-semibold text-[#18181B] truncate">
                        {buildSourceSubtitle(topOne)}
                      </span>
                      <span aria-hidden="true" className="text-slate-300 shrink-0">
                        ·
                      </span>
                      <span className="text-[#808796] tabular-nums whitespace-nowrap shrink-0">
                        {formatTermProgress(topOne)}
                      </span>
                    </p>
                  </div>

                  <ChevronRight
                    className={`w-4 h-4 shrink-0 mb-0.5 transition-transform duration-150 group-hover:translate-x-0.5 ${
                      topOneUrgent ? 'text-[#ff0000]/75' : 'text-[#0284C7]'
                    }`}
                  />
                </div>
              </button>
            </div>

            {/* Remaining Upcoming Repayments (All remaining rows chronologically) */}
            {secondaryItems.length > 0 && (
              <div
                className={`border-t border-slate-100/90 divide-y divide-slate-100/90 ${
                  secondaryItems.length > 7 ? 'max-h-[440px] overflow-y-auto' : ''
                }`}
              >
                {secondaryItems.map((item, idx) => {
                  const rank = idx + 2;
                  const isUrgent = item.isOverdue || item.isDueToday;

                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleSelectItem(item)}
                      className="w-full min-h-[52px] px-4 sm:px-5 py-2.5 flex items-center justify-between gap-3 text-left hover:bg-slate-50/75 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#31b5ff]/50"
                    >
                      {/* Left: Quiet Rank + Due Date / Countdown + Source */}
                      <div className="min-w-0 flex-1 flex items-center gap-3">
                        <span className="font-mono tabular-nums text-[11px] font-semibold text-slate-400 min-w-[16px] text-center shrink-0">
                          {rank}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5 text-xs leading-snug min-w-0">
                            <span className="font-mono tabular-nums font-semibold text-slate-700 whitespace-nowrap shrink-0">
                              {formatDueDateFull(item.dueDate)}
                            </span>
                            <span aria-hidden="true" className="text-slate-300 shrink-0">
                              ·
                            </span>
                            <span
                              className={`font-medium truncate ${
                                isUrgent ? 'text-[#ff0000]' : 'text-[#808796]'
                              }`}
                            >
                              {item.countdownLabel}
                            </span>
                          </div>
                          <p className="mt-0.5 text-[11px] text-slate-400 truncate leading-snug">
                            {buildSourceSubtitle(item)} · {formatTermProgress(item)}
                          </p>
                        </div>
                      </div>

                      {/* Right: Card/App/Friend Icon + Amount + Disclosure */}
                      <div className="flex items-center justify-end gap-1.5 shrink-0">
                        {item.loan.cardPresetId ? (
                          <MiniCardArtwork
                            presetId={item.loan.cardPresetId}
                            className="w-6 h-4 shrink-0"
                          />
                        ) : item.loan.fundingApp ? (
                          <UserAppLogo
                            app={item.loan.fundingApp}
                            sizeClass="w-5 h-5 rounded-md"
                            textClass="text-[8px] font-bold"
                          />
                        ) : item.loan.domain === 'friend' ? (
                          <span className="w-5 h-5 rounded-full overflow-hidden ring-1 ring-slate-200/80 shrink-0">
                            <FunnyHumanAvatar
                              logoId={item.loan.friendLogoId}
                              className="w-5 h-5"
                            />
                          </span>
                        ) : null}

                        <p
                          className={`font-mono tabular-nums text-[13.5px] sm:text-sm font-bold whitespace-nowrap ${
                            item.loan.isBusinessLoan ? 'text-[#CA8A04]' : 'text-[#18181B]'
                          }`}
                        >
                          {formatPeso(item.amount)}
                        </p>
                        <ChevronRight className="w-3.5 h-3.5 text-slate-300 shrink-0" />
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </section>

      {/* Merged Card Due Breakdown Modal */}
      <AnimatePresence>
        {selectedMergedGroup && selectedMergedGroup.mergedItems && (
          <motion.div
            key="merged-card-due-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/45 backdrop-blur-xs p-0 sm:p-4"
            role="dialog"
            aria-modal="true"
            aria-labelledby="merged-card-due-title"
            onClick={() => setSelectedMergedGroupId(null)}
          >
            <motion.div
              key="merged-card-due-sheet"
              initial={{ opacity: 0, y: 18, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 14, scale: 0.98 }}
              transition={{ duration: 0.18, ease: 'easeOut' }}
              onClick={(e) => e.stopPropagation()}
              className="w-full sm:max-w-md max-h-[85vh] flex flex-col rounded-t-3xl sm:rounded-2xl bg-white border border-slate-200/80 shadow-2xl overflow-hidden"
            >
              <div className="sm:hidden w-10 h-1.5 bg-slate-200 rounded-full mx-auto mt-3 shrink-0" />

              <div className="flex items-start justify-between gap-3 px-5 pt-4 pb-3.5 border-b border-slate-100 shrink-0">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 min-w-0">
                    {selectedMergedGroup.loan.cardPresetId && (
                      <MiniCardArtwork
                        presetId={selectedMergedGroup.loan.cardPresetId}
                        className="w-7 h-4.5 shrink-0"
                      />
                    )}
                    <h2
                      id="merged-card-due-title"
                      className={`font-mono tabular-nums text-2xl sm:text-[26px] font-bold tracking-[-0.03em] leading-tight truncate ${
                        selectedMergedGroup.loan.isBusinessLoan
                          ? 'text-[#CA8A04]'
                          : 'text-[#18181B]'
                      }`}
                    >
                      {formatPeso(selectedMergedGroup.amount)}
                    </h2>
                  </div>
                  <p className="mt-1 text-xs font-medium text-[#525866] flex items-center gap-1.5 flex-wrap">
                    <span className="font-semibold text-[#18181B]">
                      {selectedMergedGroup.loan.sourceName}
                    </span>
                    <span aria-hidden="true" className="text-slate-300">
                      ·
                    </span>
                    <span className="font-mono tabular-nums">
                      {formatDueDateFull(selectedMergedGroup.dueDate)}
                    </span>
                    <span aria-hidden="true" className="text-slate-300">
                      ·
                    </span>
                    <span
                      className={
                        selectedMergedGroup.isOverdue || selectedMergedGroup.isDueToday
                          ? 'font-semibold text-[#ff0000]'
                          : 'text-[#0284C7] font-semibold'
                      }
                    >
                      {selectedMergedGroup.countdownLabel}
                    </span>
                  </p>
                </div>

                <button
                  type="button"
                  aria-label="Close breakdown"
                  onClick={() => setSelectedMergedGroupId(null)}
                  className="w-8 h-8 rounded-full flex items-center justify-center text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors shrink-0 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="overflow-y-auto divide-y divide-slate-100">
                {selectedMergedGroup.mergedItems.map((sub) => (
                  <button
                    key={sub.id}
                    type="button"
                    onClick={() => {
                      setSelectedMergedGroupId(null);
                      setSelectedLoanId(sub.loanId);
                    }}
                    className="w-full min-h-[54px] px-5 py-3 flex items-center justify-between gap-3 text-left hover:bg-slate-50/80 transition-colors cursor-pointer"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-semibold text-[#18181B] truncate">
                        {buildSourceSubtitle(sub, true)}
                      </p>
                      <p className="mt-0.5 text-[11px] text-slate-400 truncate">
                        {sub.loan.loanKindLabel} · {formatTermProgress(sub)}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span
                        className={`font-mono tabular-nums text-[13.5px] font-bold whitespace-nowrap ${
                          sub.loan.isBusinessLoan ? 'text-[#CA8A04]' : 'text-[#18181B]'
                        }`}
                      >
                        {formatPeso(sub.amount)}
                      </span>
                      <ChevronRight className="w-3.5 h-3.5 text-slate-300 shrink-0" />
                    </div>
                  </button>
                ))}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <FinanceLoanDetailModal
        loan={selectedLoan}
        onClose={() => setSelectedLoanId(null)}
        onEditLoan={onEditLoan}
        onDeleteLoan={onDeleteLoan}
      />
    </>
  );
};
