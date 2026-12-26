import React, { useMemo, useState } from 'react';
import {
  CalendarClock,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  CreditCard,
  Plus,
} from 'lucide-react';
import { FinanceBankTransaction, UserApp, UserCard } from '../types/ledger';
import {
  MiniCardArtwork,
  computeCreditCardChargeDueDate,
} from '../utils/cardManagement';
import { formatPeso } from '../utils/currency';
import { formatShortDueDate } from '../utils/paymentPriority';
import { recordRecentUse, useSortedByRecentUse } from '../utils/recentUsage';

type TimelineEventKind = 'transaction' | 'due' | 'payment';
type TimelineFilter = 'all' | TimelineEventKind;

interface CreditCardTimelineEvent {
  id: string;
  eventDate: string; // YYYY-MM-DD
  kind: TimelineEventKind;
  cardId: string;
  cardName: string;
  cardPresetId: UserCard['presetId'];
  title: string;
  meta: string[];
  amount: number;
  isCashLoan: boolean;
  businessName?: string;
  isHidden: boolean;
  createdAt: number;
}

interface AllCreditCardsTimelineProps {
  creditCards: UserCard[];
  financeTransactions: FinanceBankTransaction[];
  savingsApps: UserApp[];
  todayKey: string;
  cardsCashflowSyncEnabled: boolean;
  onSelectCard: (cardId: string) => void;
  onOpenAddCard: () => void;
}

const KIND_SORT_PRIORITY: Record<TimelineEventKind, number> = {
  transaction: 0,
  due: 1,
  payment: 2,
};

function stripTrailingParenthetical(raw: string): string {
  return raw.replace(/\s*\([^)]*\)\s*$/, '').trim();
}

export const AllCreditCardsTimeline: React.FC<AllCreditCardsTimelineProps> = ({
  creditCards,
  financeTransactions,
  savingsApps,
  todayKey,
  cardsCashflowSyncEnabled,
  onSelectCard,
  onOpenAddCard,
}) => {
  const [filter, setFilter] = useState<TimelineFilter>('all');
  const [selectedCardId, setSelectedCardId] = useState<string>('all');
  const [expanded, setExpanded] = useState(false);

  const sortedCreditCards = useSortedByRecentUse(creditCards, 'card');

  const creditCardMap = useMemo(
    () => new Map(creditCards.map((c) => [c.id, c])),
    [creditCards]
  );

  const savingsAppMap = useMemo(
    () => new Map(savingsApps.map((a) => [a.id, a])),
    [savingsApps]
  );

  // Build unified chronological timeline (Earliest Date First) across ALL Credit Cards:
  // - Happening Transactions (grouped once per installment group so multi-term purchases don't duplicate)
  // - Individual Due Dates (each charge/installment due date sorted on its exact due calendar date)
  // - Recorded Card Payments (sorted on payment date)
  const allEvents = useMemo<CreditCardTimelineEvent[]>(() => {
    const events: CreditCardTimelineEvent[] = [];
    const groupedCharges = new Map<string, FinanceBankTransaction[]>();
    const standaloneCharges: FinanceBankTransaction[] = [];

    for (const ft of financeTransactions) {
      const card = creditCardMap.get(ft.bankAppId);
      if (!card) continue;

      if (ft.delta > 0) {
        const sourceApp = ft.paymentSourceAppId
          ? savingsAppMap.get(ft.paymentSourceAppId)
          : undefined;
        const meta: string[] = ['Payment', card.name];
        if (sourceApp) meta.push(`via ${sourceApp.name}`);
        if (ft.hidden) meta.push('Hidden');

        events.push({
          id: `pay_${ft.id}`,
          eventDate: ft.date,
          kind: 'payment',
          cardId: card.id,
          cardName: card.name,
          cardPresetId: card.presetId,
          title: ft.note?.trim() || 'Card Payment',
          meta,
          amount: ft.amount,
          isCashLoan: false,
          isHidden: ft.hidden === true,
          createdAt: ft.createdAt,
        });
        continue;
      }

      if (ft.delta < 0) {
        // 1. Emit Due Date event for every charge / installment term
        const resolvedDueDate = ft.dueDate ?? computeCreditCardChargeDueDate(card, ft.date);
        const dueMeta: string[] = ['Due Date', card.name];
        if (ft.installmentTerms && ft.installmentTerms > 1 && ft.installmentIndex) {
          dueMeta.push(`${ft.installmentIndex}/${ft.installmentTerms}`);
        }
        if (ft.isCashLoan) {
          dueMeta.push('Cash Loan');
        }
        if (resolvedDueDate === todayKey) {
          dueMeta.push('Due Today');
        } else if (resolvedDueDate > todayKey) {
          dueMeta.push('Upcoming');
        }
        if (ft.hidden) dueMeta.push('Hidden');

        events.push({
          id: `due_${ft.id}`,
          eventDate: resolvedDueDate,
          kind: 'due',
          cardId: card.id,
          cardName: card.name,
          cardPresetId: card.presetId,
          title: ft.note?.trim() || ft.category || 'Card Bill Due',
          meta: dueMeta,
          amount: ft.amount,
          isCashLoan: ft.isCashLoan === true,
          ...(ft.sellBusinessId
            ? { businessName: 'Sell Business' }
            : ft.businessLoanId
              ? { businessName: 'Loan Business' }
              : {}),
          isHidden: ft.hidden === true,
          createdAt: ft.createdAt,
        });

        // 2. Collect charges for Happening Transaction events
        if (ft.installmentGroupId) {
          const groupKey = `${ft.bankAppId}:${ft.installmentGroupId}`;
          const list = groupedCharges.get(groupKey) ?? [];
          list.push(ft);
          groupedCharges.set(groupKey, list);
        } else {
          standaloneCharges.push(ft);
        }
      }
    }

    // Emit one Happening Transaction event per installment group
    for (const [groupKey, groupEntries] of groupedCharges.entries()) {
      const sortedGroup = [...groupEntries].sort(
        (a, b) => (a.installmentIndex ?? 1) - (b.installmentIndex ?? 1)
      );
      const first = sortedGroup[0];
      const card = creditCardMap.get(first.bankAppId);
      if (!card) continue;

      const totalPrincipal =
        first.principalAmount ??
        Math.round(sortedGroup.reduce((sum, item) => sum + item.amount, 0) * 100) / 100;
      const terms = first.installmentTerms ?? sortedGroup.length;
      const baseTitle =
        (first.note ? stripTrailingParenthetical(first.note) : '') ||
        first.category ||
        (first.isCashLoan ? 'Cash Loan' : 'Card Charge');
      const allHidden = sortedGroup.every((item) => item.hidden === true);

      const meta: string[] = [
        first.isCashLoan ? 'Cash Loan' : 'Transaction',
        card.name,
      ];
      if (terms > 1) meta.push(`${terms} terms`);
      if (first.interestPct && first.interestPct > 0) meta.push(`${first.interestPct}%/mo`);
      if (allHidden) meta.push('Hidden');

      events.push({
        id: `tx_grp_${groupKey}`,
        eventDate: first.date,
        kind: 'transaction',
        cardId: card.id,
        cardName: card.name,
        cardPresetId: card.presetId,
        title: baseTitle,
        meta,
        amount: totalPrincipal,
        isCashLoan: first.isCashLoan === true,
        ...(first.sellBusinessId
          ? { businessName: 'Sell Business' }
          : first.businessLoanId
            ? { businessName: 'Loan Business' }
            : {}),
        isHidden: allHidden,
        createdAt: first.createdAt,
      });
    }

    // Emit one Happening Transaction event per standalone charge
    for (const ft of standaloneCharges) {
      const card = creditCardMap.get(ft.bankAppId);
      if (!card) continue;

      const meta: string[] = [
        ft.isCashLoan ? 'Cash Loan' : 'Transaction',
        card.name,
      ];
      if (ft.interestPct && ft.interestPct > 0) meta.push(`${ft.interestPct}%/mo`);
      if (ft.hidden) meta.push('Hidden');

      events.push({
        id: `tx_${ft.id}`,
        eventDate: ft.date,
        kind: 'transaction',
        cardId: card.id,
        cardName: card.name,
        cardPresetId: card.presetId,
        title:
          (ft.note ? stripTrailingParenthetical(ft.note) : '') ||
          ft.category ||
          (ft.isCashLoan ? 'Cash Loan' : 'Card Charge'),
        meta,
        amount: ft.principalAmount ?? ft.amount,
        isCashLoan: ft.isCashLoan === true,
        ...(ft.sellBusinessId
          ? { businessName: 'Sell Business' }
          : ft.businessLoanId
            ? { businessName: 'Loan Business' }
            : {}),
        isHidden: ft.hidden === true,
        createdAt: ft.createdAt,
      });
    }

    // Strict chronological sort: earliest date first regardless of happening vs due vs payment
    return events.sort((a, b) => {
      if (a.eventDate !== b.eventDate) {
        return a.eventDate.localeCompare(b.eventDate);
      }
      const kindDiff = KIND_SORT_PRIORITY[a.kind] - KIND_SORT_PRIORITY[b.kind];
      if (kindDiff !== 0) return kindDiff;
      return a.createdAt - b.createdAt;
    });
  }, [financeTransactions, creditCardMap, savingsAppMap, todayKey]);

  const effectiveCardId =
    selectedCardId !== 'all' && creditCardMap.has(selectedCardId) ? selectedCardId : 'all';

  const filteredEvents = useMemo(() => {
    return allEvents.filter((ev) => {
      if (effectiveCardId !== 'all' && ev.cardId !== effectiveCardId) return false;
      if (filter !== 'all' && ev.kind !== filter) return false;
      return true;
    });
  }, [allEvents, effectiveCardId, filter]);

  const counts = useMemo(() => {
    let tx = 0;
    let due = 0;
    let pay = 0;
    for (const ev of allEvents) {
      if (effectiveCardId !== 'all' && ev.cardId !== effectiveCardId) continue;
      if (ev.kind === 'transaction') tx += 1;
      else if (ev.kind === 'due') due += 1;
      else pay += 1;
    }
    return { all: tx + due + pay, transaction: tx, due, payment: pay };
  }, [allEvents, effectiveCardId]);

  // Compute index where the Today hairline marker should appear (between < todayKey and >= todayKey)
  const todayDividerIndex = useMemo(() => {
    if (filteredEvents.length < 2) return -1;
    const firstOnOrAfter = filteredEvents.findIndex((ev) => ev.eventDate >= todayKey);
    if (firstOnOrAfter <= 0) return -1;
    return firstOnOrAfter;
  }, [filteredEvents, todayKey]);

  return (
    <section aria-label="All credit card transactions and due dates" className="space-y-2.5">
      {/* Compact Header & Controls */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-1">
        <div className="flex items-center gap-2 min-w-0">
          <CalendarClock className="w-4 h-4 text-[#0284C7] shrink-0" />
          <div className="min-w-0 flex items-baseline gap-1.5 flex-wrap">
            <h2 className="font-display text-sm sm:text-base font-bold text-slate-900 truncate">
              All Cards Timeline
            </h2>
            <span className="text-[11px] text-slate-500 whitespace-nowrap">
              {counts.all} {counts.all === 1 ? 'event' : 'events'} · Earliest first
              {!cardsCashflowSyncEnabled && creditCards.length > 0 && ' · Cashflow sync off'}
            </span>
          </div>
        </div>

        {creditCards.length > 0 && (
          <div className="flex items-center gap-1.5 flex-wrap">
            {/* Segmented Liquid Glass Filter Control */}
            <div
              role="tablist"
              aria-label="Filter credit card events"
              className="inline-flex items-center gap-0.5 p-0.5 rounded-xl lg-segment-track"
            >
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'transaction', label: 'Tx' },
                  { id: 'due', label: 'Due' },
                  { id: 'payment', label: 'Pay' },
                ] as const
              ).map((tab) => {
                const active = filter === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setFilter(tab.id)}
                    className={`px-2.5 py-1 text-[11px] font-semibold rounded-lg transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                      active
                        ? 'lg-lens text-slate-900'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            {creditCards.length > 1 && (
              <select
                aria-label="Filter by credit card"
                value={effectiveCardId}
                onChange={(e) => {
                  const nextId = e.target.value;
                  setSelectedCardId(nextId);
                  if (nextId !== 'all') {
                    recordRecentUse('card', nextId);
                  }
                }}
                className="h-7 px-2 rounded-xl lg-glass-control text-[11px] font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#31b5ff]/40 cursor-pointer max-w-[136px]"
              >
                <option value="all">All Credit Cards</option>
                {sortedCreditCards.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            )}
          </div>
        )}
      </div>

      {/* Timeline Card Body */}
      <div className="rounded-[24px] lg-card overflow-hidden">
        {creditCards.length === 0 ? (
          <div className="py-6 px-4 text-center space-y-2">
            <div className="mx-auto w-9 h-9 rounded-xl bg-[#E0F4FF]/80 text-[#0284C7] flex items-center justify-center">
              <CreditCard className="w-4 h-4" />
            </div>
            <p className="text-xs font-semibold text-slate-800">No credit cards yet</p>
            <p className="text-[11px] text-slate-500 max-w-xs mx-auto">
              Add a credit card to see all card charges, due dates, and payments sorted chronologically.
            </p>
            <button
              type="button"
              onClick={onOpenAddCard}
              className="mt-1 inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#31b5ff] hover:bg-[#18A4F5] text-white text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Credit Card
            </button>
          </div>
        ) : filteredEvents.length === 0 ? (
          <div className="py-6 px-4 text-center space-y-1.5">
            <p className="text-xs font-semibold text-slate-700">
              {allEvents.length === 0
                ? 'No credit card activity yet'
                : 'No matching credit card events'}
            </p>
            <p className="text-[11px] text-slate-500 max-w-xs mx-auto">
              {allEvents.length === 0
                ? 'Tap any credit card above to log a charge, cash loan, or payment and see its dates here.'
                : 'Try switching the filter tab or selecting All Credit Cards.'}
            </p>
            {allEvents.length === 0 && creditCards[0] && (
              <button
                type="button"
                onClick={() => onSelectCard(creditCards[0].id)}
                className="mt-1.5 inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#E0F4FF] hover:bg-[#CBEBFF] text-[#0284C7] text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
              >
                Open {creditCards[0].name}
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        ) : (
          <>
            <div
              className={`divide-y divide-slate-100/90 ${
                expanded ? '' : 'max-h-[300px] overflow-y-auto overscroll-contain'
              }`}
            >
              {filteredEvents.map((ev, idx) => {
                const isDue = ev.kind === 'due';
                const isPayment = ev.kind === 'payment';
                const isDueToday = isDue && ev.eventDate === todayKey;
                const isUpcomingDue = isDue && ev.eventDate > todayKey;
                const isToday = ev.eventDate === todayKey;

                const kindColor = isPayment
                  ? 'text-emerald-600'
                  : isDue
                    ? isDueToday
                      ? 'text-[#ff0000]'
                      : isUpcomingDue
                        ? 'text-amber-600'
                        : 'text-rose-600'
                    : 'text-[#0284C7]';

                const amountColor = isPayment
                  ? 'text-emerald-600'
                  : isDue
                    ? isDueToday
                      ? 'text-[#ff0000]'
                      : 'text-rose-600'
                    : 'text-slate-800';

                const amountPrefix = isPayment ? '+' : isDue ? '' : '−';

                return (
                  <React.Fragment key={ev.id}>
                    {idx === todayDividerIndex && (
                      <div
                        role="separator"
                        className="px-3 py-1 bg-[#F4FAFF] flex items-center gap-2 text-[10px] font-semibold text-[#0284C7]"
                      >
                        <span className="h-px flex-1 bg-[#31b5ff]/25" />
                        <span className="whitespace-nowrap">
                          Today · {formatShortDueDate(todayKey)}
                        </span>
                        <span className="h-px flex-1 bg-[#31b5ff]/25" />
                      </div>
                    )}

                    <button
                      type="button"
                      onClick={() => onSelectCard(ev.cardId)}
                      className={`group w-full text-left px-3 py-2 hover:bg-[#F7FBFF] transition-colors flex items-center justify-between gap-2.5 cursor-pointer ${
                        ev.isHidden ? 'opacity-50' : ''
                      }`}
                    >
                      {/* Left: Compact Date + Card Artwork + Title & Metadata */}
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-[62px] shrink-0">
                          <p
                            className={`font-mono tabular-nums text-[11px] font-semibold leading-tight whitespace-nowrap ${
                              isToday ? 'text-[#0284C7]' : 'text-slate-600'
                            }`}
                          >
                            {formatShortDueDate(ev.eventDate)}
                          </p>
                          <p className="font-mono tabular-nums text-[10px] text-slate-400 leading-tight">
                            {ev.eventDate.slice(0, 4)}
                          </p>
                        </div>

                        <MiniCardArtwork
                          presetId={ev.cardPresetId}
                          className="w-7 h-4.5 shrink-0"
                        />

                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <p className="text-xs font-semibold text-slate-800 group-hover:text-[#0284C7] transition-colors truncate leading-snug">
                              {ev.title}
                            </p>
                            {ev.isCashLoan && (
                              <span
                                className={`px-1.5 py-0.5 rounded-md border ${
                                  ev.isHidden
                                    ? 'bg-slate-200/80 border-slate-300 text-slate-500'
                                    : 'bg-[#fae6ff] border-[#d89ce8] text-[#7e22ce]'
                                } text-[9px] font-bold leading-none shrink-0 select-none`}
                                title="Cash Loan"
                              >
                                loan
                              </span>
                            )}
                            {ev.businessName && (
                              <span
                                className={`px-1.5 py-0.5 rounded-md border ${
                                  ev.isHidden
                                    ? 'bg-slate-200/80 border-slate-300 text-slate-500'
                                    : 'bg-[#FFF3B0] border-[#EED268] text-[#6B4E00]'
                                } text-[9px] font-bold leading-none shrink-0 select-none whitespace-nowrap`}
                                title={ev.businessName}
                              >
                                {ev.businessName}
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-slate-500 truncate leading-snug flex items-center gap-1">
                            <span className={`font-semibold ${kindColor}`}>{ev.meta[0]}</span>
                            {ev.meta.slice(1).map((segment, segIdx) => (
                              <React.Fragment key={`${ev.id}_m_${segIdx}`}>
                                <span aria-hidden="true" className="text-slate-300">
                                  ·
                                </span>
                                <span className="truncate">{segment}</span>
                              </React.Fragment>
                            ))}
                          </p>
                        </div>
                      </div>

                      {/* Right: Tabular Amount + Action Chevron */}
                      <div className="flex items-center gap-1.5 shrink-0">
                        <div className="text-right">
                          <p
                            className={`font-mono tabular-nums text-xs font-bold whitespace-nowrap ${amountColor}`}
                          >
                            {amountPrefix}
                            {formatPeso(ev.amount)}
                          </p>
                          {isDue && (
                            <p className="text-[10px] text-slate-400 leading-tight whitespace-nowrap">
                              due
                            </p>
                          )}
                        </div>
                        <ChevronRight className="w-3.5 h-3.5 text-slate-300 group-hover:text-[#31b5ff] group-hover:translate-x-0.5 transition-all shrink-0" />
                      </div>
                    </button>
                  </React.Fragment>
                );
              })}
            </div>

            {filteredEvents.length > 6 && (
              <div className="border-t border-slate-100 bg-slate-50/60 px-3 py-1.5 flex items-center justify-between text-[11px]">
                <span className="text-slate-500 tabular-nums">
                  {filteredEvents.length} chronological{' '}
                  {filteredEvents.length === 1 ? 'item' : 'items'}
                </span>
                <button
                  type="button"
                  onClick={() => setExpanded((prev) => !prev)}
                  className="inline-flex items-center gap-1 font-semibold text-[#0284C7] hover:text-[#0369A1] transition-colors cursor-pointer whitespace-nowrap"
                >
                  {expanded ? (
                    <>
                      <span>Compact height</span>
                      <ChevronUp className="w-3.5 h-3.5" />
                    </>
                  ) : (
                    <>
                      <span>Expand all</span>
                      <ChevronDown className="w-3.5 h-3.5" />
                    </>
                  )}
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </section>
  );
};
