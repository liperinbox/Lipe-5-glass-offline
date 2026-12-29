import React, { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Minimize2 } from 'lucide-react';
import {
  FinanceBankTransaction,
  Transaction,
  UserCard,
} from '../types/ledger';
import { MiniCardArtwork } from '../utils/cardManagement';
import {
  buildUpcomingRestorations,
  splitCreditCardsForRestoration,
} from '../utils/creditRestoration';
import { formatPeso } from '../utils/currency';
import { formatShortDueDate } from '../utils/paymentPriority';

type RestorationPage = 'credit' | 'cash_loan';

interface UpcomingRestorationSheetProps {
  cards: UserCard[];
  financeTransactions: FinanceBankTransaction[];
  cashflowTransactions?: Transaction[];
  todayKey: string;
  hiddenIds?: Set<string>;
  /** Hide card icon/name & 2-page switcher when scoped to a single focused credit card */
  hideCardSourceName?: boolean;
  /** Optional callback when user taps a card restoration row */
  onSelectCard?: (cardId: string) => void;
}

function formatDueDateFull(dateKey: string): string {
  const short = formatShortDueDate(dateKey);
  const year = dateKey.slice(0, 4);
  return year ? `${short}, ${year}` : short;
}

export const UpcomingRestorationSheet: React.FC<UpcomingRestorationSheetProps> = ({
  cards,
  financeTransactions,
  cashflowTransactions,
  todayKey,
  hiddenIds,
  hideCardSourceName = false,
  onSelectCard,
}) => {
  const [isExpanded, setIsExpanded] = useState(true);
  const [activePage, setActivePage] = useState<RestorationPage>('credit');

  const { creditCards, cashLoanCards } = useMemo(
    () => splitCreditCardsForRestoration(cards),
    [cards]
  );

  const creditSchedule = useMemo(
    () =>
      buildUpcomingRestorations({
        cards: hideCardSourceName ? cards : creditCards,
        financeTransactions,
        cashflowTransactions,
        todayKey,
        hiddenIds,
      }),
    [hideCardSourceName, cards, creditCards, financeTransactions, cashflowTransactions, todayKey, hiddenIds]
  );

  const cashLoanSchedule = useMemo(
    () =>
      hideCardSourceName
        ? null
        : buildUpcomingRestorations({
            cards: cashLoanCards,
            financeTransactions,
            cashflowTransactions,
            todayKey,
            hiddenIds,
          }),
    [hideCardSourceName, cashLoanCards, financeTransactions, cashflowTransactions, todayKey, hiddenIds]
  );

  const activeSchedule =
    !hideCardSourceName && activePage === 'cash_loan' && cashLoanSchedule
      ? cashLoanSchedule
      : creditSchedule;

  const { items, totalRestorable } = activeSchedule;

  return (
    <section
      aria-label="Upcoming Restoration"
      className="rounded-[22px] lg-card overflow-hidden"
    >
      {/* Minimizable Header — no maximize icon when collapsed; tap anywhere on header to toggle */}
      <button
        type="button"
        aria-expanded={isExpanded}
        onClick={() => setIsExpanded((prev) => !prev)}
        className="w-full min-h-[50px] px-4 sm:px-5 py-3 flex items-center justify-between gap-3 text-left hover:bg-slate-50/60 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#31b5ff]/50"
      >
        <h2 className="text-sm sm:text-[15px] font-semibold tracking-[-0.02em] text-[#18181B] whitespace-nowrap">
          Upcoming Restoration
        </h2>

        <span className="inline-flex items-center gap-2 shrink-0">
          <span
            className={`text-xs font-mono tabular-nums font-semibold whitespace-nowrap ${
              totalRestorable > 0 ? 'text-[#0F8A5F]' : 'text-[#808796]'
            }`}
          >
            {totalRestorable > 0 ? `+${formatPeso(totalRestorable)}` : 'Full'}
          </span>
          {isExpanded && (
            <Minimize2 className="w-4 h-4 text-[#808796]" aria-hidden="true" />
          )}
        </span>
      </button>

      <AnimatePresence initial={false}>
        {isExpanded && (
          <motion.div
            key="upcoming-restoration-list"
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.18, ease: 'easeOut' }}
            className="overflow-hidden border-t border-slate-100/90"
          >
            {/* Two-Page Switcher: Credit Cards vs Cash Loan Only Cards */}
            {!hideCardSourceName && (
              <div className="px-3.5 sm:px-4 pt-2.5 pb-2 border-b border-slate-100/90">
                <div
                  role="tablist"
                  aria-label="Restoration card type"
                  className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-slate-100/80"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={activePage === 'credit'}
                    onClick={() => setActivePage('credit')}
                    className={`h-8 px-2.5 rounded-lg text-xs font-semibold transition-all cursor-pointer flex items-center justify-center gap-1.5 whitespace-nowrap ${
                      activePage === 'credit'
                        ? 'bg-white text-[#18181B] shadow-xs'
                        : 'text-[#647084] hover:text-[#18181B]'
                    }`}
                  >
                    <span>Credit Cards</span>
                    {creditSchedule.items.length > 0 && (
                      <span className="font-mono tabular-nums text-[10.5px] text-[#0F8A5F]">
                        {creditSchedule.items.length}
                      </span>
                    )}
                  </button>

                  <button
                    type="button"
                    role="tab"
                    aria-selected={activePage === 'cash_loan'}
                    onClick={() => setActivePage('cash_loan')}
                    className={`h-8 px-2.5 rounded-lg text-xs font-semibold transition-all cursor-pointer flex items-center justify-center gap-1.5 whitespace-nowrap ${
                      activePage === 'cash_loan'
                        ? 'bg-white text-[#18181B] shadow-xs'
                        : 'text-[#647084] hover:text-[#18181B]'
                    }`}
                  >
                    <span>Cash Loan</span>
                    {cashLoanSchedule && cashLoanSchedule.items.length > 0 && (
                      <span className="font-mono tabular-nums text-[10.5px] text-[#0F8A5F]">
                        {cashLoanSchedule.items.length}
                      </span>
                    )}
                  </button>
                </div>
              </div>
            )}

            {items.length === 0 ? (
              <div className="px-4 py-4 text-center">
                <p className="text-xs font-medium text-[#808796]">
                  {!hideCardSourceName && activePage === 'cash_loan' && cashLoanCards.length === 0
                    ? 'No cash loan cards'
                    : 'All credit limits restored'}
                </p>
              </div>
            ) : (
              <div className="divide-y divide-slate-100/90">
                {items.map((item) => {
                  const rowContent = (
                    <>
                      <div className="min-w-0 flex-1 flex items-center gap-2">
                        <span className="font-mono tabular-nums text-xs font-semibold text-slate-700 whitespace-nowrap shrink-0">
                          {formatDueDateFull(item.dueDate)}
                        </span>

                        {!hideCardSourceName && (
                          <>
                            <MiniCardArtwork
                              presetId={item.cardPresetId}
                              className="w-5 h-3.5 shrink-0"
                            />
                            <span className="text-xs text-slate-500 truncate">
                              {item.cardName}
                            </span>
                          </>
                        )}

                        {item.chargeCount > 1 && (
                          <span className="text-[10.5px] font-medium text-slate-400 tabular-nums whitespace-nowrap shrink-0">
                            · {item.chargeCount} dues
                          </span>
                        )}

                        {item.isCardFullyRestored && (
                          <span className="text-[10.5px] font-semibold text-[#0F8A5F] whitespace-nowrap shrink-0">
                            · Full
                          </span>
                        )}
                      </div>

                      <span className="font-mono tabular-nums text-[13px] font-bold text-[#0F8A5F] whitespace-nowrap shrink-0">
                        +{formatPeso(item.restoredAmount)}
                      </span>
                    </>
                  );

                  if (onSelectCard) {
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => onSelectCard(item.cardId)}
                        className="w-full min-h-[42px] px-4 sm:px-5 py-2 flex items-center justify-between gap-2.5 text-left hover:bg-slate-50/75 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#31b5ff]/50"
                      >
                        {rowContent}
                      </button>
                    );
                  }

                  return (
                    <div
                      key={item.id}
                      className="w-full min-h-[42px] px-4 sm:px-5 py-2 flex items-center justify-between gap-2.5"
                    >
                      {rowContent}
                    </div>
                  );
                })}
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
};
