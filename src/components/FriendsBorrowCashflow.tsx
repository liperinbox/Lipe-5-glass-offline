import React, { useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Edit2,
  HandCoins,
  Trash2,
} from 'lucide-react';
import { Transaction, UserApp, UserFriend } from '../types/ledger';
import { formatPeso } from '../utils/currency';
import { formatShortDueDate } from '../utils/paymentPriority';
import { FunnyHumanAvatar } from '../utils/funnyHumanLogos';
import { recordRecentUse, useSortedByRecentUse } from '../utils/recentUsage';

type FriendCashflowFilter = 'all' | 'borrowed' | 'due';

interface FriendsBorrowCashflowProps {
  friends: UserFriend[];
  transactions: Transaction[];
  savingsApps: UserApp[];
  hiddenIds: Set<string>;
  todayKey: string;
  onSelectFriendToBorrow: (friend: UserFriend) => void;
  onEditTransaction: (tx: Transaction) => void;
  onDeleteTransaction: (tx: Transaction) => void;
}

export const FriendsBorrowCashflow: React.FC<FriendsBorrowCashflowProps> = ({
  friends,
  transactions,
  savingsApps,
  hiddenIds,
  todayKey,
  onSelectFriendToBorrow,
  onEditTransaction,
  onDeleteTransaction,
}) => {
  const [filter, setFilter] = useState<FriendCashflowFilter>('all');
  const [selectedFriendId, setSelectedFriendId] = useState<string>('all');
  const [expanded, setExpanded] = useState(false);

  const sortedFriends = useSortedByRecentUse(friends, 'friend');

  const friendMap = useMemo(
    () => new Map(friends.map((f) => [f.id, f])),
    [friends]
  );

  const savingsAppMap = useMemo(
    () => new Map(savingsApps.map((a) => [a.id, a])),
    [savingsApps]
  );

  // Collect all Friend borrowing transactions (inflows + due outflows) from Cashflow,
  // excluding Loan Business borrower records (`businessLoanId`).
  const allFriendBorrowTxs = useMemo(() => {
    return transactions
      .filter((tx) => {
        if (tx.businessLoanId) return false;
        if (!tx.isLoan && !tx.loanGroupId) return false;
        if (tx.sourceKind === 'friend' && tx.sourceId) {
          return true;
        }
        return false;
      })
      .sort((a, b) => {
        if (a.date !== b.date) return a.date.localeCompare(b.date);
        // On same day, show happening inflow before due outflow
        if (a.type !== b.type) return a.type === 'inflow' ? -1 : 1;
        return a.createdAt - b.createdAt;
      });
  }, [transactions]);

  const effectiveFriendId =
    selectedFriendId !== 'all' && friendMap.has(selectedFriendId)
      ? selectedFriendId
      : 'all';

  const friendScopedTxs = useMemo(() => {
    if (effectiveFriendId === 'all') return allFriendBorrowTxs;
    return allFriendBorrowTxs.filter((tx) => tx.sourceId === effectiveFriendId);
  }, [allFriendBorrowTxs, effectiveFriendId]);

  const filteredTxs = useMemo(() => {
    if (filter === 'all') return friendScopedTxs;
    if (filter === 'borrowed') {
      return friendScopedTxs.filter((tx) => tx.type === 'inflow');
    }
    return friendScopedTxs.filter((tx) => tx.type === 'outflow');
  }, [friendScopedTxs, filter]);

  const summary = useMemo(() => {
    let totalBorrowed = 0;
    let totalDue = 0;
    let upcomingDue = 0;
    let visibleCount = 0;

    for (const tx of friendScopedTxs) {
      const isHidden = Boolean(tx.hidden || hiddenIds.has(tx.id));
      if (isHidden) continue;
      visibleCount += 1;
      if (tx.type === 'inflow') {
        if (!tx.isCreditDisplayOnly) {
          totalBorrowed += tx.amount;
        }
      } else {
        totalDue += tx.amount;
        if (tx.date >= todayKey) {
          upcomingDue += tx.amount;
        }
      }
    }

    return {
      totalBorrowed: Math.round(totalBorrowed * 100) / 100,
      totalDue: Math.round(totalDue * 100) / 100,
      upcomingDue: Math.round(upcomingDue * 100) / 100,
      visibleCount,
    };
  }, [friendScopedTxs, hiddenIds, todayKey]);

  // Index where the Today hairline divider appears (between < todayKey and >= todayKey)
  const todayDividerIndex = useMemo(() => {
    if (filteredTxs.length < 2) return -1;
    const firstOnOrAfter = filteredTxs.findIndex((tx) => tx.date >= todayKey);
    if (firstOnOrAfter <= 0) return -1;
    return firstOnOrAfter;
  }, [filteredTxs, todayKey]);

  return (
    <section aria-label="Friends borrowing cashflow" className="space-y-2.5">
      {/* Compact Header & Controls */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-1">
        <div className="flex items-center gap-2 min-w-0">
          <HandCoins className="w-4 h-4 text-[#0284C7] shrink-0" />
          <div className="min-w-0 flex items-baseline gap-1.5 flex-wrap">
            <h2 className="font-display text-sm sm:text-base font-bold text-slate-900 truncate">
              Friends Cashflow
            </h2>
            <span className="text-[11px] text-slate-500 whitespace-nowrap">
              {friendScopedTxs.length} {friendScopedTxs.length === 1 ? 'entry' : 'entries'} · Earliest first
            </span>
          </div>
        </div>

        {(friends.length > 0 || allFriendBorrowTxs.length > 0) && (
          <div className="flex items-center gap-1.5 flex-wrap">
            {/* Segmented Filter */}
            <div
              role="tablist"
              aria-label="Filter friends cashflow"
              className="inline-flex items-center gap-0.5 p-0.5 rounded-lg bg-slate-100 border border-slate-200/75"
            >
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'borrowed', label: 'Borrowed' },
                  { id: 'due', label: 'Due' },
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
                    className={`px-2 py-1 text-[11px] font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      active
                        ? 'bg-white text-slate-900 shadow-2xs'
                        : 'text-slate-500 hover:text-slate-800'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            {sortedFriends.length > 1 && (
              <select
                aria-label="Filter by friend"
                value={effectiveFriendId}
                onChange={(e) => {
                  const nextId = e.target.value;
                  setSelectedFriendId(nextId);
                  if (nextId !== 'all') {
                    recordRecentUse('friend', nextId);
                  }
                }}
                className="h-7 px-2 rounded-lg bg-white border border-slate-200/90 text-[11px] font-semibold text-slate-700 focus:outline-none focus:ring-2 focus:ring-[#31b5ff]/40 cursor-pointer max-w-[136px]"
              >
                <option value="all">All Friends</option>
                {sortedFriends.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name}
                  </option>
                ))}
              </select>
            )}
          </div>
        )}
      </div>

      {/* Friends Cashflow Card Body */}
      <div className="rounded-[24px] lg-card overflow-hidden">
        {/* Compact Totals Strip (only when there are entries) */}
        {friendScopedTxs.length > 0 && (
          <div className="px-3.5 py-2 border-b border-white/65 bg-white/35 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-[11px]">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5">
              <span className="text-slate-500">
                Borrowed{' '}
                <strong className="font-mono tabular-nums text-[#0284C7]">
                  +{formatPeso(summary.totalBorrowed)}
                </strong>
              </span>
              <span aria-hidden="true" className="text-slate-300">
                ·
              </span>
              <span className="text-slate-500">
                Total Due{' '}
                <strong className="font-mono tabular-nums text-[#ff0000]">
                  −{formatPeso(summary.totalDue)}
                </strong>
              </span>
            </div>
            {summary.upcomingDue > 0 && (
              <span className="text-slate-500">
                Upcoming Due{' '}
                <strong className="font-mono tabular-nums text-amber-600">
                  {formatPeso(summary.upcomingDue)}
                </strong>
              </span>
            )}
          </div>
        )}

        {filteredTxs.length === 0 ? (
          <div className="py-6 px-4 text-center space-y-1.5">
            <p className="text-xs font-semibold text-slate-700">
              {allFriendBorrowTxs.length === 0
                ? 'No friend borrowing transactions yet'
                : 'No matching friend transactions'}
            </p>
            <p className="text-[11px] text-slate-500 max-w-xs mx-auto">
              {allFriendBorrowTxs.length === 0
                ? friends.length > 0
                  ? 'Tap any friend icon above to borrow money and track inflows, interest, and due dates here.'
                  : 'Add a friend above to start tracking money borrowed from friends.'
                : 'Try switching the filter tab or selecting All Friends.'}
            </p>
            {allFriendBorrowTxs.length === 0 && friends[0] && (
              <button
                type="button"
                onClick={() => onSelectFriendToBorrow(friends[0])}
                className="mt-1.5 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#E0F4FF] hover:bg-[#CBEBFF] text-[#0284C7] text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
              >
                Borrow from {friends[0].name}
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
              {filteredTxs.map((tx, idx) => {
                const friend = tx.sourceId ? friendMap.get(tx.sourceId) : undefined;
                const isHidden = Boolean(tx.hidden || hiddenIds.has(tx.id));
                const isCreditDisplay = Boolean(tx.isCreditDisplayOnly);
                const isInflow = tx.type === 'inflow';
                const isDue = !isInflow;
                const isToday = tx.date === todayKey;
                const isDueToday = isDue && isToday;
                const isUpcomingDue = isDue && tx.date > todayKey;

                const depositBankId = tx.loanDepositBankId ?? tx.paymentMethodAppId;
                const depositBank =
                  isInflow && depositBankId ? savingsAppMap.get(depositBankId) : undefined;

                const kindLabel = isCreditDisplay
                  ? 'Credit'
                  : isInflow
                    ? 'Borrowed'
                    : 'Due Date';

                const kindColor = isCreditDisplay
                  ? 'text-slate-400'
                  : isInflow
                    ? 'text-[#0284C7]'
                    : isDueToday
                      ? 'text-[#ff0000]'
                      : isUpcomingDue
                        ? 'text-amber-600'
                        : 'text-rose-600';

                const amountColor =
                  isHidden || isCreditDisplay
                    ? 'text-slate-400'
                    : isInflow
                      ? 'text-[#0284C7]'
                      : isDueToday
                        ? 'text-[#ff0000]'
                        : 'text-rose-600';

                const metaSegments: string[] = [];
                if (friend) metaSegments.push(friend.name);
                if (depositBank) metaSegments.push(`to ${depositBank.name}`);
                if (isDue && tx.loanInterestPct && tx.loanInterestPct > 0) {
                  metaSegments.push(`+${tx.loanInterestPct}%`);
                }
                if (isDueToday) metaSegments.push('Due Today');
                else if (isUpcomingDue) metaSegments.push('Upcoming');
                if (isCreditDisplay) metaSegments.push('Display only');
                if (isHidden) metaSegments.push('Hidden');

                return (
                  <React.Fragment key={tx.id}>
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

                    <div
                      className={`group px-3 py-2 flex items-center justify-between gap-2.5 transition-colors ${
                        isHidden
                          ? 'opacity-50 bg-slate-50/70'
                          : isCreditDisplay
                            ? 'bg-slate-100/70 hover:bg-slate-100'
                            : isDue
                              ? 'bg-[#fae6ff]/35 hover:bg-[#fae6ff]/65'
                              : 'hover:bg-[#F7FBFF]'
                      }`}
                    >
                      {/* Left: Date + Friend Avatar + Title & Meta */}
                      <button
                        type="button"
                        onClick={() => onEditTransaction(tx)}
                        className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer"
                      >
                        <div className="w-[62px] shrink-0">
                          <p
                            className={`font-mono tabular-nums text-[11px] font-semibold leading-tight whitespace-nowrap ${
                              isToday ? 'text-[#0284C7]' : 'text-slate-600'
                            }`}
                          >
                            {formatShortDueDate(tx.date)}
                          </p>
                          <p className="font-mono tabular-nums text-[10px] text-slate-400 leading-tight">
                            {tx.date.slice(0, 4)}
                          </p>
                        </div>

                        <span className="w-7 h-7 rounded-lg overflow-hidden ring-1 ring-slate-200/80 shrink-0">
                          <FunnyHumanAvatar logoId={friend?.logoId} className="w-7 h-7" />
                        </span>

                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <p
                              className={`text-xs font-semibold truncate leading-snug transition-colors ${
                                isCreditDisplay
                                  ? 'text-slate-400'
                                  : 'text-slate-800 group-hover:text-[#0284C7]'
                              }`}
                            >
                              {tx.description}
                            </p>
                            {isCreditDisplay ? (
                              <span className="px-1.5 py-0.5 rounded-md border bg-slate-200/80 border-slate-300 text-slate-500 text-[9px] font-bold leading-none shrink-0 select-none">
                                credit
                              </span>
                            ) : isInflow ? (
                              <span
                                className={`px-1.5 py-0.5 rounded-md border ${
                                  isHidden
                                    ? 'bg-slate-200/80 border-slate-300 text-slate-500'
                                    : 'bg-[#fae6ff] border-[#d89ce8] text-[#7e22ce]'
                                } text-[9px] font-bold leading-none shrink-0 select-none`}
                              >
                                loan
                              </span>
                            ) : null}
                          </div>
                          <p className="text-[11px] text-slate-500 truncate leading-snug flex items-center gap-1">
                            <span className={`font-semibold ${kindColor}`}>{kindLabel}</span>
                            {metaSegments.map((seg, segIdx) => (
                              <React.Fragment key={`${tx.id}_seg_${segIdx}`}>
                                <span aria-hidden="true" className="text-slate-300">
                                  ·
                                </span>
                                <span className="truncate">{seg}</span>
                              </React.Fragment>
                            ))}
                          </p>
                        </div>
                      </button>

                      {/* Right: Amount + Quick Edit/Delete */}
                      <div className="flex items-center gap-1 shrink-0">
                        <div className="text-right pr-1">
                          <p
                            className={`font-mono tabular-nums text-xs font-bold whitespace-nowrap ${amountColor}`}
                          >
                            {isInflow ? '+' : '−'}
                            {formatPeso(tx.amount)}
                          </p>
                          {isDue && (
                            <p className="text-[10px] text-slate-400 leading-tight whitespace-nowrap">
                              due
                            </p>
                          )}
                        </div>

                        <button
                          type="button"
                          onClick={() => onEditTransaction(tx)}
                          aria-label={`Edit ${tx.description}`}
                          title="Edit loan"
                          className="w-7 h-7 rounded-lg text-slate-400 hover:text-[#0284C7] hover:bg-[#E0F4FF]/70 flex items-center justify-center transition-colors cursor-pointer"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>

                        <button
                          type="button"
                          onClick={() => onDeleteTransaction(tx)}
                          aria-label={`Delete ${tx.description}`}
                          title="Delete entry"
                          className="w-7 h-7 rounded-lg text-slate-300 hover:text-[#ff0000] hover:bg-red-50 flex items-center justify-center transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </React.Fragment>
                );
              })}
            </div>

            {filteredTxs.length > 6 && (
              <div className="border-t border-slate-100 bg-slate-50/60 px-3 py-1.5 flex items-center justify-between text-[11px]">
                <span className="text-slate-500 tabular-nums">
                  {filteredTxs.length} chronological{' '}
                  {filteredTxs.length === 1 ? 'entry' : 'entries'}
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
