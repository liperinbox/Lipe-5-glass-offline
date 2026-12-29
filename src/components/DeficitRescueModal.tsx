import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CalendarDays,
  Check,
  CreditCard,
  Landmark,
  Users,
  X,
} from 'lucide-react';
import {
  FinanceBankTransaction,
  Transaction,
  UserApp,
  UserCard,
  UserFriend,
} from '../types/ledger';
import { formatCardInterestLabel } from '../utils/businessCardRanking';
import { MiniCardArtwork } from '../utils/cardManagement';
import { formatPeso } from '../utils/currency';
import { getMonthName, isValidDateKey } from '../utils/date';
import {
  buildCardCashLoanLeg,
  buildDeficitRescuePlan,
  buildFriendBorrowLeg,
  buildFriendBorrowLoanEntries,
  DeficitRescueAction,
  DeficitRescueLeg,
  DeficitRescueTarget,
  formatDeficitRescueDescription,
} from '../utils/deficitRescue';
import { FunnyHumanAvatar } from '../utils/funnyHumanLogos';
import { useSortedByRecentUse } from '../utils/recentUsage';

interface DeficitRescueModalProps {
  isOpen: boolean;
  target: DeficitRescueTarget | null;
  todayKey: string;
  cards: UserCard[];
  financeTransactions: FinanceBankTransaction[];
  transactions: Transaction[];
  friends: UserFriend[];
  apps: UserApp[];
  defaultSavingsAppId?: string;
  hiddenIds?: Set<string>;
  onClose: () => void;
  onSaveCreditCardCharge: (payload: {
    card: UserCard;
    amount: number;
    interestPct?: number;
    terms?: number;
    date: string;
    description?: string;
    categoryLabel: string;
    isCashLoan?: boolean;
    cashLoanDepositBankId?: string;
  }) => void;
  onSaveLoan: (payload: {
    entries: Transaction[];
    hasExplicitSource: boolean;
  }) => void;
}

function formatReadableDate(ymd: string): string {
  if (!isValidDateKey(ymd)) return ymd;
  const [y, m, d] = ymd.split('-').map(Number);
  return `${getMonthName(m, true)} ${d}, ${y}`;
}

export const DeficitRescueModal: React.FC<DeficitRescueModalProps> = ({
  isOpen,
  target,
  todayKey,
  cards,
  financeTransactions,
  transactions,
  friends,
  apps,
  defaultSavingsAppId,
  hiddenIds,
  onClose,
  onSaveCreditCardCharge,
  onSaveLoan,
}) => {
  const sortedFriends = useSortedByRecentUse(friends, 'friend');
  const savingsBanks = useMemo(() => apps.filter((a) => a.kind === 'savings'), [apps]);

  const plan = useMemo(() => {
    if (!target) return null;
    return buildDeficitRescuePlan({
      deficitAmount: target.deficitAmount,
      deficitDate: target.date,
      todayKey,
      cards,
      financeTransactions,
      transactions,
      friends: sortedFriends,
      hiddenIds,
    });
  }, [target, todayKey, cards, financeTransactions, transactions, sortedFriends, hiddenIds]);

  const [selectedActionId, setSelectedActionId] = useState<string>('');
  const [depositBankId, setDepositBankId] = useState<string>('');
  const [overrideTerms, setOverrideTerms] = useState<number | null>(null);
  const [overrideFriendId, setOverrideFriendId] = useState<string>('');
  const [overrideFriendDueDate, setOverrideFriendDueDate] = useState<string>('');
  const [error, setError] = useState<string | null>(null);

  // Reset modal selections whenever opened for a new target
  useEffect(() => {
    if (!isOpen || !plan) return;
    const firstAction = plan.actions[0];
    setSelectedActionId(firstAction?.id ?? '');
    const preferredBank =
      (defaultSavingsAppId && savingsBanks.some((b) => b.id === defaultSavingsAppId)
        ? defaultSavingsAppId
        : savingsBanks[0]?.id) ?? '';
    setDepositBankId(preferredBank);
    setOverrideTerms(null);
    setOverrideFriendId('');
    setOverrideFriendDueDate('');
    setError(null);
  }, [isOpen, target?.date, target?.balance, plan?.actions[0]?.id, defaultSavingsAppId, savingsBanks]);

  // Close on Escape
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  const selectedAction: DeficitRescueAction | null = useMemo(() => {
    if (!plan || plan.actions.length === 0) return null;
    return plan.actions.find((a) => a.id === selectedActionId) ?? plan.actions[0];
  }, [plan, selectedActionId]);

  // Apply any optional user customizations (terms / friend / due date) to the selected action's legs
  const resolvedLegs: DeficitRescueLeg[] = useMemo(() => {
    if (!selectedAction || !plan) return [];
    const cardMap = new Map(plan.eligibleCards.map((c) => [c.card.id, c]));
    return selectedAction.legs.map((leg) => {
      if (leg.kind === 'card_cash_loan') {
        const nextTerms = overrideTerms !== null ? overrideTerms : leg.terms;
        if (nextTerms === leg.terms) return leg;
        const cardInfo = cardMap.get(leg.card.id);
        if (!cardInfo) return leg;
        return buildCardCashLoanLeg(cardInfo, leg.amount, nextTerms, leg.actionDate, leg.interestPct);
      }

      const nextFriend =
        overrideFriendId
          ? sortedFriends.find((f) => f.id === overrideFriendId) ?? leg.friend
          : leg.friend;
      const nextDueDate =
        overrideFriendDueDate && isValidDateKey(overrideFriendDueDate)
          ? overrideFriendDueDate
          : leg.firstDueDate;
      if (nextFriend.id === leg.friend.id && nextDueDate === leg.firstDueDate) {
        return leg;
      }
      return buildFriendBorrowLeg(
        nextFriend,
        leg.amount,
        leg.terms,
        leg.actionDate,
        nextDueDate,
        leg.interestPct
      );
    });
  }, [selectedAction, plan, overrideTerms, overrideFriendId, overrideFriendDueDate, sortedFriends]);

  const selectedDepositBank = useMemo(
    () => savingsBanks.find((b) => b.id === depositBankId) ?? savingsBanks[0] ?? null,
    [savingsBanks, depositBankId]
  );

  if (!isOpen || !target || !plan) return null;

  const handleSelectAction = (action: DeficitRescueAction) => {
    setSelectedActionId(action.id);
    setOverrideTerms(null);
    setOverrideFriendId('');
    setOverrideFriendDueDate('');
    setError(null);
  };

  const activeCardLegs = resolvedLegs.filter(
    (leg): leg is Extract<DeficitRescueLeg, { kind: 'card_cash_loan' }> =>
      leg.kind === 'card_cash_loan'
  );

  const activeFriendLeg = resolvedLegs.find(
    (leg): leg is Extract<DeficitRescueLeg, { kind: 'friend_borrow' }> =>
      leg.kind === 'friend_borrow'
  );

  const resolvedTotalCovered = Math.round(
    resolvedLegs.reduce((sum, l) => sum + l.amount, 0) * 100
  ) / 100;
  const resolvedTotalPayable = Math.round(
    resolvedLegs.reduce((sum, l) => sum + l.totalPayable, 0) * 100
  ) / 100;
  const projectedBalance = Math.round((target.balance + resolvedTotalCovered) * 100) / 100;
  const autoLoanDescription = formatDeficitRescueDescription(target.date);

  const handleActivate = () => {
    if (!selectedAction || resolvedLegs.length === 0) return;

    for (const leg of resolvedLegs) {
      if (leg.amount <= 0) {
        setError('Rescue amount must be greater than 0.');
        return;
      }
      if (leg.kind === 'friend_borrow' && !isValidDateKey(leg.firstDueDate)) {
        setError('Choose a valid repayment due date for the friend loan.');
        return;
      }
    }

    for (const leg of resolvedLegs) {
      if (leg.kind === 'card_cash_loan') {
        onSaveCreditCardCharge({
          card: leg.card,
          amount: leg.amount,
          interestPct: leg.interestPct,
          terms: leg.terms,
          date: leg.actionDate,
          description: autoLoanDescription,
          categoryLabel: 'Cash Loan',
          isCashLoan: true,
          cashLoanDepositBankId: selectedDepositBank?.id,
        });
      } else {
        const entries = buildFriendBorrowLoanEntries({
          friend: leg.friend,
          amount: leg.amount,
          actionDate: leg.actionDate,
          dueDates: leg.dueDates,
          interestPct: leg.interestPct,
          depositBank: selectedDepositBank,
          exactDescription: autoLoanDescription,
          todayKey,
        });
        if (entries.length > 0) {
          onSaveLoan({
            entries,
            hasExplicitSource: true,
          });
        }
      }
    }

    onClose();
  };

  const renderActionIcon = (action: DeficitRescueAction) => {
    if (action.legs.length === 1) {
      const leg = action.legs[0];
      if (leg.kind === 'card_cash_loan') {
        return (
          <MiniCardArtwork
            presetId={leg.card.presetId}
            className="w-10 h-6 rounded-md shrink-0 shadow-xs"
          />
        );
      }
      return (
        <FunnyHumanAvatar
          logoId={leg.friend.logoId}
          className="w-9 h-9 shrink-0 ring-1 ring-slate-200 rounded-full"
        />
      );
    }

    // Multi-leg split or hybrid icon stack (supports 2, 3, or more cards/friends)
    const visibleLegs = action.legs.slice(0, 2);
    const extraCount = action.legs.length - visibleLegs.length;
    return (
      <div className="flex items-center -space-x-2 shrink-0">
        {visibleLegs.map((leg, idx) =>
          leg.kind === 'card_cash_loan' ? (
            <MiniCardArtwork
              key={`${action.id}-ico-${idx}`}
              presetId={leg.card.presetId}
              className="w-8 h-5 rounded-sm ring-2 ring-white shadow-xs"
            />
          ) : (
            <FunnyHumanAvatar
              key={`${action.id}-ico-${idx}`}
              logoId={leg.friend.logoId}
              className="w-7 h-7 ring-2 ring-white rounded-full"
            />
          )
        )}
        {extraCount > 0 && (
          <span className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-slate-800 text-white text-[9px] font-bold ring-2 ring-white">
            +{extraCount}
          </span>
        )}
      </div>
    );
  };

  const activateButtonLabel = (() => {
    if (!selectedAction || resolvedLegs.length === 0) return 'Activate';
    if (resolvedLegs.length > 1) {
      const allCards = resolvedLegs.every((l) => l.kind === 'card_cash_loan');
      if (allCards) {
        return `Activate ${resolvedLegs.length} Cards · ${formatPeso(resolvedTotalCovered)}`;
      }
      return `Activate Split · ${formatPeso(resolvedTotalCovered)}`;
    }
    const leg = resolvedLegs[0];
    if (leg.kind === 'card_cash_loan') {
      return `Activate Cash Loan · ${formatPeso(leg.amount)}`;
    }
    return `Activate Borrow · ${formatPeso(leg.amount)}`;
  })();

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/50 backdrop-blur-xs p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="deficit-rescue-title"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-lg max-h-[92vh] flex flex-col rounded-t-3xl sm:rounded-2xl bg-white border border-slate-200 shadow-2xl overflow-hidden"
      >
        <div className="sm:hidden w-10 h-1.5 bg-slate-300 rounded-full mx-auto mt-3 shrink-0" />

        {/* Header */}
        <div className="px-5 pt-4 pb-3.5 border-b border-slate-100 flex items-start justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <h2
              id="deficit-rescue-title"
              className="text-base sm:text-lg font-bold text-slate-900 tracking-tight"
            >
              Cover Nearest Future Deficit
            </h2>
            <p className="text-xs text-slate-500 mt-0.5 truncate">
              {formatReadableDate(target.date)} · {target.label}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer shrink-0"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="px-5 py-4 overflow-y-auto space-y-4">
          {/* Compact Deficit Summary Bar */}
          <div className="rounded-xl bg-rose-50/80 border border-rose-200/80 px-3.5 py-3 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[11px] font-semibold text-rose-700 flex items-center gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                Projected Deficit on {formatReadableDate(target.date)}
              </p>
              <p className="text-lg font-extrabold font-mono tabular-nums text-[#ff0000] mt-0.5">
                {formatPeso(target.balance)}
              </p>
            </div>
            {selectedAction && (
              <div className="text-right shrink-0">
                <p className="text-[10.5px] font-medium text-slate-500">After Activation</p>
                <p
                  className={`text-sm font-bold font-mono tabular-nums mt-0.5 ${
                    projectedBalance >= -0.01 ? 'text-emerald-600' : 'text-amber-600'
                  }`}
                >
                  {formatPeso(Math.abs(projectedBalance) < 0.01 ? 0 : projectedBalance)}
                </p>
              </div>
            )}
          </div>

          {/* 3 Best Suggested Actions */}
          {plan.actions.length === 0 ? (
            <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-6 text-center space-y-2">
              <p className="text-sm font-semibold text-slate-800">
                No Cash Loan cards or Friends available yet
              </p>
              <p className="text-xs text-slate-500 max-w-sm mx-auto">
                Add a Credit Card with Cash Loan enabled and available credit, or add a Friend in
                your Friends list to activate instant deficit coverage here.
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-700">
                  Top {plan.actions.length} Suggested Action{plan.actions.length === 1 ? '' : 's'}
                </span>
                <span className="text-[11px] text-slate-400">
                  Cash lands {plan.actionDate === todayKey ? 'Today' : formatReadableDate(plan.actionDate)}
                </span>
              </div>

              <div className="space-y-2" role="radiogroup" aria-label="Suggested rescue actions">
                {plan.actions.map((action) => {
                  const isSelected = selectedAction?.id === action.id;
                  const displayLegs = isSelected ? resolvedLegs : action.legs;
                  const displayCovered = isSelected ? resolvedTotalCovered : action.totalCovered;
                  const displayFirstDue =
                    displayLegs
                      .map((l) => l.firstDueDate)
                      .sort((a, b) => a.localeCompare(b))[0] ?? action.nextDueDate;
                  const displayMonthly = Math.round(
                    displayLegs.reduce((sum, l) => sum + l.monthlyPayment, 0) * 100
                  ) / 100;
                  const maxTerms = Math.max(...displayLegs.map((l) => l.terms));

                  return (
                    <button
                      key={action.id}
                      type="button"
                      role="radio"
                      aria-checked={isSelected}
                      onClick={() => handleSelectAction(action)}
                      className={`w-full text-left rounded-xl border p-3.5 transition-all cursor-pointer ${
                        isSelected
                          ? 'border-[#31b5ff] bg-[#F0F9FF]/75 ring-2 ring-[#31b5ff]/25 shadow-xs'
                          : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50/70'
                      }`}
                    >
                      <div className="flex items-start gap-3">
                        <div className="mt-0.5">{renderActionIcon(action)}</div>

                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <span
                                className={`text-[10px] font-bold uppercase tracking-wide px-1.5 py-0.5 rounded shrink-0 ${
                                  action.rank === 1
                                    ? 'bg-[#31b5ff] text-white'
                                    : 'bg-slate-100 text-slate-600'
                                }`}
                              >
                                {action.rank === 1 ? 'Best' : `#${action.rank}`}
                              </span>
                              <span className="text-sm font-bold text-slate-900 truncate">
                                {action.title}
                              </span>
                            </div>

                            <span
                              className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 ${
                                isSelected
                                  ? 'border-[#31b5ff] bg-[#31b5ff] text-white'
                                  : 'border-slate-300 bg-white'
                              }`}
                            >
                              {isSelected && <Check className="w-2.5 h-2.5 stroke-[3]" />}
                            </span>
                          </div>

                          <p className="text-[11.5px] font-medium text-slate-600 mt-0.5">
                            {action.subtitle}
                          </p>
                          <p className="text-[11px] text-slate-500 mt-1 leading-snug">
                            {action.reason}
                          </p>

                          {/* Split / Mixed Cards / Hybrid breakdown lines */}
                          {displayLegs.length > 1 && (
                            <div className="mt-2 pt-2 border-t border-slate-200/70 space-y-1.5">
                              {displayLegs.map((leg, idx) => (
                                <div
                                  key={`${action.id}-leg-${idx}`}
                                  className="flex items-center justify-between gap-2 text-[11px] text-slate-700"
                                >
                                  <span className="inline-flex items-center gap-1.5 min-w-0">
                                    {leg.kind === 'card_cash_loan' ? (
                                      <CreditCard className="w-3 h-3 text-slate-400 shrink-0" />
                                    ) : (
                                      <Users className="w-3 h-3 text-slate-400 shrink-0" />
                                    )}
                                    <span className="truncate font-medium">
                                      {leg.kind === 'card_cash_loan'
                                        ? leg.card.name
                                        : `Borrow from ${leg.friend.name}`}
                                    </span>
                                    <span className="text-[10px] text-slate-400 shrink-0">
                                      {leg.kind === 'card_cash_loan'
                                        ? `${formatCardInterestLabel(leg.interestPct)} · Due ${formatReadableDate(leg.firstDueDate)}`
                                        : `0% · Due ${formatReadableDate(leg.firstDueDate)}`}
                                    </span>
                                  </span>
                                  <span className="font-mono tabular-nums font-semibold shrink-0">
                                    +{formatPeso(leg.amount)}
                                  </span>
                                </div>
                              ))}
                            </div>
                          )}

                          {/* Key financial metrics strip */}
                          <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px]">
                            <span className="font-mono tabular-nums font-bold text-[#0284C7]">
                              +{formatPeso(displayCovered)}
                            </span>
                            <span className="text-slate-300" aria-hidden="true">
                              ·
                            </span>
                            <span className="text-slate-600 inline-flex items-center gap-1">
                              <CalendarDays className="w-3 h-3 text-slate-400" />
                              Due {formatReadableDate(displayFirstDue)}
                            </span>
                            {maxTerms > 1 && (
                              <>
                                <span className="text-slate-300" aria-hidden="true">
                                  ·
                                </span>
                                <span className="font-mono tabular-nums text-slate-600">
                                  {formatPeso(displayMonthly)}/mo × {maxTerms}
                                </span>
                              </>
                            )}
                            {!action.coversFullDeficit && (
                              <span className="text-amber-700 font-semibold">
                                ({formatPeso(action.remainingShortfall)} gap left)
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Optional Quick Customize Panel for the Selected Action */}
              {selectedAction && (
                <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-3.5 space-y-3">
                  {/* Card Cash Loan terms selector (works for both single-card and mixed multi-card templates) */}
                  {activeCardLegs.length > 0 && (
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <p className="text-xs font-semibold text-slate-700">
                          {activeCardLegs.length > 1
                            ? `Card Repayment Terms (${activeCardLegs.length} cards)`
                            : 'Repayment Terms'}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          Total payable{' '}
                          <span className="font-mono tabular-nums font-semibold text-slate-700">
                            {formatPeso(resolvedTotalPayable)}
                          </span>
                        </p>
                      </div>
                      <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5">
                        {[1, 3, 6].map((termOption) => {
                          const active = activeCardLegs[0].terms === termOption;
                          return (
                            <button
                              key={termOption}
                              type="button"
                              onClick={() => setOverrideTerms(termOption)}
                              className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                                active
                                  ? 'bg-[#31b5ff] text-white'
                                  : 'text-slate-600 hover:bg-slate-100'
                              }`}
                            >
                              {termOption}m
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Friend Borrow leg: switch friend + adjust repayment due date */}
                  {activeFriendLeg && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {sortedFriends.length > 1 && (
                        <div>
                          <label
                            htmlFor="rescue-friend-select"
                            className="block text-[11px] font-semibold text-slate-600 mb-1"
                          >
                            Borrow from Friend
                          </label>
                          <select
                            id="rescue-friend-select"
                            value={activeFriendLeg.friend.id}
                            onChange={(e) => setOverrideFriendId(e.target.value)}
                            className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#31b5ff]/40"
                          >
                            {sortedFriends.map((f) => (
                              <option key={f.id} value={f.id}>
                                {f.name}
                              </option>
                            ))}
                          </select>
                        </div>
                      )}
                      <div className={sortedFriends.length <= 1 ? 'sm:col-span-2' : ''}>
                        <label
                          htmlFor="rescue-friend-due"
                          className="block text-[11px] font-semibold text-slate-600 mb-1"
                        >
                          {activeFriendLeg.terms > 1 ? 'First Repayment Date' : 'Repayment Due Date'}
                        </label>
                        <input
                          id="rescue-friend-due"
                          type="date"
                          value={activeFriendLeg.firstDueDate}
                          onChange={(e) => setOverrideFriendDueDate(e.target.value)}
                          className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#31b5ff]/40"
                        />
                      </div>
                    </div>
                  )}

                  {/* Deposit Bank Selector */}
                  {savingsBanks.length > 0 && (
                    <div className="flex items-center justify-between gap-3 pt-0.5">
                      <span className="text-[11px] font-semibold text-slate-600 inline-flex items-center gap-1.5 shrink-0">
                        <Landmark className="w-3.5 h-3.5 text-slate-400" />
                        Deposit Cash To
                      </span>
                      {savingsBanks.length > 1 ? (
                        <select
                          aria-label="Deposit cash to savings bank"
                          value={selectedDepositBank?.id ?? ''}
                          onChange={(e) => setDepositBankId(e.target.value)}
                          className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-800 max-w-[180px] focus:outline-none focus:ring-2 focus:ring-[#31b5ff]/40"
                        >
                          {savingsBanks.map((bank) => (
                            <option key={bank.id} value={bank.id}>
                              {bank.name}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <span className="text-xs font-semibold text-slate-700 truncate">
                          {selectedDepositBank?.name}
                        </span>
                      )}
                    </div>
                  )}

                  {/* Automatic loan description preview */}
                  <div className="flex items-center justify-between gap-3 pt-1.5 border-t border-slate-200/70 text-[11px]">
                    <span className="font-medium text-slate-500">Auto Loan Description</span>
                    <span className="font-semibold text-slate-700 truncate">
                      {autoLoanDescription}
                    </span>
                  </div>
                </div>
              )}

              {error && (
                <p className="text-xs font-medium text-rose-600 px-1" role="alert">
                  {error}
                </p>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-slate-100 bg-slate-50/70 flex items-center justify-end gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-200/70 transition-colors cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={!selectedAction || resolvedLegs.length === 0}
            onClick={handleActivate}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold bg-[#31b5ff] hover:bg-[#0ea5e9] disabled:opacity-40 disabled:cursor-not-allowed text-white shadow-xs transition-colors cursor-pointer"
          >
            <span>{activateButtonLabel}</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
};
