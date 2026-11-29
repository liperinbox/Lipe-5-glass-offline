import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  CalendarClock,
  CreditCard,
  Edit2,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { LedgerState, UserApp, UserCard } from '../types/ledger';
import {
  CARD_PRESETS,
  CardPresetDefinition,
  buildMissingLinkedSavingsApp,
  computeCreditCardMetrics,
  computeDebitCardMetrics,
  findMatchingAppForPreset,
  formatOrdinalDay,
  getCardPreset,
} from '../utils/cardManagement';
import { formatPeso, parseNumericInput } from '../utils/currency';
import { getTodayDateKey, isValidDateKey } from '../utils/date';
import { createTransactionId } from '../utils/parser';
import { formatShortDueDate } from '../utils/paymentPriority';
import { ConfirmDeleteModal } from './ConfirmDeleteModal';
import { RealisticCard3D } from './RealisticCard3D';

interface CardsModalProps {
  isOpen: boolean;
  state: LedgerState;
  todayKey: string;
  initialFocusCardId?: string | null;
  financeIsolated?: boolean;
  onClose: () => void;
  onSaveCard: (card: UserCard, linkedAppToCreate?: UserApp | null) => void;
  onDeleteCard: (cardId: string) => void;
  onPayCreditCard: (payload: {
    card: UserCard;
    amount: number;
    date: string;
    paymentSourceAppId?: string;
  }) => void;
}

type ModalScreen = 'list' | 'presets' | 'setup';

export const CardsModal: React.FC<CardsModalProps> = ({
  isOpen,
  state,
  todayKey,
  initialFocusCardId = null,
  financeIsolated = false,
  onClose,
  onSaveCard,
  onDeleteCard,
  onPayCreditCard,
}) => {
  const cards = state.cards ?? [];
  const apps = state.apps ?? [];
  const transactions = state.transactions ?? [];

  const [screen, setScreen] = useState<ModalScreen>('list');
  const [selectedPreset, setSelectedPreset] = useState<CardPresetDefinition | null>(null);
  const [editingCard, setEditingCard] = useState<UserCard | null>(null);

  // Manual setup state for Credit & Debit Cards
  const [cardNameStr, setCardNameStr] = useState('');
  const [selectedLinkedAppId, setSelectedLinkedAppId] = useState('');
  const [creditLimitStr, setCreditLimitStr] = useState('');
  const [cycleStartStr, setCycleStartStr] = useState('10');
  const [cycleEndStr, setCycleEndStr] = useState('10');
  const [statementDayStr, setStatementDayStr] = useState('11');
  const [dueDayStr, setDueDayStr] = useState('20');
  const [setupError, setSetupError] = useState<string | null>(null);

  // Pay Credit Card inline form state
  const [payingCardId, setPayingCardId] = useState<string | null>(null);
  const [payAmountStr, setPayAmountStr] = useState('');
  const [payDate, setPayDate] = useState(todayKey);
  const [paySourceAppId, setPaySourceAppId] = useState<string>('');
  const [payError, setPayError] = useState<string | null>(null);

  // Delete confirmation state
  const [pendingDeleteCard, setPendingDeleteCard] = useState<UserCard | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setScreen(financeIsolated && !initialFocusCardId ? 'presets' : 'list');
    setSelectedPreset(null);
    setEditingCard(null);
    setSetupError(null);
    setPayError(null);
    setPendingDeleteCard(null);
    setPayingCardId(null);

    if (initialFocusCardId) {
      const target = cards.find((c) => c.id === initialFocusCardId);
      if (financeIsolated && target) {
        const preset = getCardPreset(target.presetId);
        if (preset) {
          setSelectedPreset(preset);
          setEditingCard(target);
          setCardNameStr(target.name);
          if (preset.kind === 'credit') {
            setCreditLimitStr(
              target.creditLimit !== undefined ? String(target.creditLimit) : ''
            );
            setCycleStartStr(
              target.billingCycleStartDay !== undefined
                ? String(target.billingCycleStartDay)
                : '10'
            );
            setCycleEndStr(
              target.billingCycleEndDay !== undefined
                ? String(target.billingCycleEndDay)
                : '10'
            );
            setStatementDayStr(
              target.statementDay !== undefined ? String(target.statementDay) : '11'
            );
            setDueDayStr(target.dueDay !== undefined ? String(target.dueDay) : '20');
          } else {
            const matched = findMatchingAppForPreset(preset, apps, target.linkedAppId);
            setSelectedLinkedAppId(matched?.id ?? '');
          }
          setScreen('setup');
          return;
        }
      }
      if (!financeIsolated && target && target.kind === 'credit') {
        const m = computeCreditCardMetrics(target, transactions, todayKey);
        if (m.priorityAmount > 0) {
          setPayingCardId(target.id);
          setPayAmountStr(String(m.priorityAmount));
          setPayDate(getTodayDateKey());
          setPaySourceAppId('');
          return;
        }
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, initialFocusCardId, financeIsolated]);

  const hiddenIds = useMemo(
    () => new Set(transactions.filter((t) => t.hidden === true).map((t) => t.id)),
    [transactions]
  );

  const savingsApps = useMemo(() => apps.filter((a) => a.kind === 'savings'), [apps]);

  const creditPresets = useMemo(
    () => CARD_PRESETS.filter((p) => p.kind === 'credit'),
    []
  );
  const debitPresets = useMemo(
    () => CARD_PRESETS.filter((p) => p.kind === 'debit'),
    []
  );

  if (!isOpen) return null;

  const parseDayInput = (raw: string): number | null => {
    const trimmed = raw.trim();
    if (!trimmed) return null;
    const num = Number(trimmed);
    if (!Number.isInteger(num) || num < 1 || num > 31) return null;
    return num;
  };

  const openSetupForPreset = (preset: CardPresetDefinition, existing?: UserCard | null) => {
    setSelectedPreset(preset);
    setEditingCard(existing ?? null);
    setCardNameStr(existing?.name ?? '');
    setSetupError(null);

    if (preset.kind === 'credit') {
      setCreditLimitStr(
        existing?.creditLimit !== undefined ? String(existing.creditLimit) : ''
      );
      setCycleStartStr(
        existing?.billingCycleStartDay !== undefined
          ? String(existing.billingCycleStartDay)
          : '10'
      );
      setCycleEndStr(
        existing?.billingCycleEndDay !== undefined
          ? String(existing.billingCycleEndDay)
          : '10'
      );
      setStatementDayStr(
        existing?.statementDay !== undefined ? String(existing.statementDay) : '11'
      );
      setDueDayStr(existing?.dueDay !== undefined ? String(existing.dueDay) : '20');
    } else {
      const matched = findMatchingAppForPreset(preset, apps, existing?.linkedAppId);
      setSelectedLinkedAppId(matched?.id ?? '');
    }
    setScreen('setup');
  };

  const handleSaveSetup = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPreset) return;

    const resolvedCardName = (cardNameStr.trim() || selectedPreset.name).slice(0, 100);

    if (selectedPreset.kind === 'credit') {
      const limit = parseNumericInput(creditLimitStr);
      if (!Number.isFinite(limit) || limit <= 0) {
        setSetupError('Enter a valid Credit Limit greater than 0.');
        return;
      }
      const cycleStart = parseDayInput(cycleStartStr);
      const cycleEnd = parseDayInput(cycleEndStr);
      const statementDay = parseDayInput(statementDayStr);
      const dueDay = parseDayInput(dueDayStr);

      if (cycleStart === null || cycleEnd === null) {
        setSetupError('Enter valid Billing Cycle Start and End days (1–31).');
        return;
      }
      if (statementDay === null) {
        setSetupError('Enter a valid Statement/Bill Date day (1–31).');
        return;
      }
      if (dueDay === null) {
        setSetupError('Enter a valid Payment Due Date day (1–31).');
        return;
      }

      const nextCard: UserCard = {
        id: editingCard?.id ?? createTransactionId(),
        presetId: selectedPreset.id,
        kind: 'credit',
        name: resolvedCardName,
        variantColor: selectedPreset.variantColor,
        creditLimit: Math.round(limit * 100) / 100,
        billingCycleStartDay: cycleStart,
        billingCycleEndDay: cycleEnd,
        statementDay,
        dueDay,
        ...(editingCard?.cashflowSyncEnabled === false ? { cashflowSyncEnabled: false } : {}),
        createdAt: editingCard?.createdAt ?? Date.now(),
      };

      onSaveCard(nextCard);
      setScreen('list');
      setSelectedPreset(null);
      setEditingCard(null);
      return;
    }

    // Debit Card linked to selected Savings account or auto-created account
    const explicitApp = selectedLinkedAppId
      ? savingsApps.find((a) => a.id === selectedLinkedAppId)
      : undefined;
    const createdApp = explicitApp
      ? null
      : buildMissingLinkedSavingsApp(selectedPreset, resolvedCardName);
    const targetApp = explicitApp ?? createdApp;

    const nextCard: UserCard = {
      id: editingCard?.id ?? createTransactionId(),
      presetId: selectedPreset.id,
      kind: 'debit',
      name: resolvedCardName,
      variantColor: selectedPreset.variantColor,
      ...(targetApp ? { linkedAppId: targetApp.id } : {}),
      ...(editingCard?.cashflowSyncEnabled === false ? { cashflowSyncEnabled: false } : {}),
      createdAt: editingCard?.createdAt ?? Date.now(),
    };

    onSaveCard(nextCard, createdApp);
    setScreen('list');
    setSelectedPreset(null);
    setEditingCard(null);
  };

  const handleOpenPayForm = (card: UserCard, defaultAmount: number) => {
    setPayingCardId(card.id);
    setPayAmountStr(defaultAmount > 0 ? String(defaultAmount) : '');
    setPayDate(getTodayDateKey());
    setPaySourceAppId('');
    setPayError(null);
  };

  const handleConfirmPay = (card: UserCard) => {
    const amt = parseNumericInput(payAmountStr);
    if (!Number.isFinite(amt) || amt <= 0) {
      setPayError('Enter a payment amount greater than 0.');
      return;
    }
    const trimmedDate = payDate.trim();
    if (!isValidDateKey(trimmedDate)) {
      setPayError('Enter a valid payment date (YYYY-MM-DD).');
      return;
    }

    onPayCreditCard({
      card,
      amount: Math.round(amt * 100) / 100,
      date: trimmedDate,
      paymentSourceAppId: paySourceAppId || undefined,
    });
    setPayingCardId(null);
    setPayError(null);
  };

  const renderDebitPreviewBalance = (preset: CardPresetDefinition) => {
    const matchedApp = findMatchingAppForPreset(preset, apps);
    if (!matchedApp) {
      return {
        linkedLabel: `Creates & links ${preset.linkedAppDefaultName ?? 'account'}`,
        balance: 0,
        hasAccount: false,
      };
    }
    const previewCard: UserCard = {
      id: '__preview__',
      presetId: preset.id,
      kind: 'debit',
      name: preset.name,
      variantColor: preset.variantColor,
      linkedAppId: matchedApp.id,
      createdAt: 0,
    };
    const metrics = computeDebitCardMetrics(previewCard, state, todayKey, hiddenIds);
    return {
      linkedLabel: `Linked to ${matchedApp.name}`,
      balance: metrics.currentBalance,
      hasAccount: true,
    };
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/45 backdrop-blur-sm p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="cards-modal-title"
      onClick={onClose}
    >
      <div
        className={`w-full sm:max-w-xl max-h-[90vh] flex flex-col rounded-t-3xl sm:rounded-2xl overflow-hidden transition-all ${
          screen === 'presets'
            ? 'bg-white/80 backdrop-blur-xl border border-white/70 shadow-[0_24px_64px_rgba(15,23,42,0.22)]'
            : 'bg-white border border-slate-200/90 shadow-2xl'
        }`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sm:hidden w-10 h-1.5 bg-slate-300/80 rounded-full mx-auto mt-3 shrink-0" />

        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-5 sm:px-6 py-4 border-b border-slate-200/70 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            {screen !== 'list' && (
              <button
                type="button"
                aria-label="Back"
                onClick={() => {
                  if (screen === 'setup' && !editingCard) {
                    setScreen('presets');
                  } else {
                    setScreen('list');
                    setEditingCard(null);
                    setSelectedPreset(null);
                  }
                  setSetupError(null);
                }}
                className="w-9 h-9 rounded-xl bg-slate-100/80 hover:bg-slate-200/80 text-slate-600 flex items-center justify-center transition-colors shrink-0 cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
            )}
            <div className="min-w-0">
              <h2
                id="cards-modal-title"
                className="font-display text-sm sm:text-base font-bold text-[#0284C7] uppercase tracking-wide truncate"
              >
                {screen === 'list'
                  ? 'Cards'
                  : screen === 'presets'
                    ? 'Add Card'
                    : editingCard
                      ? `Edit ${selectedPreset?.shortName ?? 'Card'}`
                      : `Setup ${selectedPreset?.shortName ?? 'Card'}`}
              </h2>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {screen === 'list' && (
              <button
                type="button"
                onClick={() => {
                  setEditingCard(null);
                  setSelectedPreset(null);
                  setSetupError(null);
                  setScreen('presets');
                }}
                className="h-9 px-3 rounded-xl bg-[#31b5ff] hover:bg-[#18A4F5] text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Card</span>
              </button>
            )}
            <button
              type="button"
              aria-label="Close Cards window"
              onClick={onClose}
              className="w-9 h-9 flex items-center justify-center rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100/80 transition-colors shrink-0 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="p-5 sm:p-6 overflow-y-auto flex-1 space-y-4">
          {screen === 'list' && (
            <>
              {cards.length === 0 ? (
                <div className="py-10 px-4 text-center space-y-4">
                  <div className="w-12 h-12 rounded-2xl bg-[#E0F4FF] text-[#0284C7] flex items-center justify-center mx-auto">
                    <CreditCard className="w-6 h-6" />
                  </div>
                  <div className="space-y-1 max-w-xs mx-auto">
                    <p className="text-sm font-semibold text-slate-700">No cards added yet</p>
                    <p className="text-xs text-slate-500">
                      Add a Credit Card to track limits &amp; billing cycles, or link a Debit Card to any Savings account.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setScreen('presets')}
                    className="inline-flex items-center gap-1.5 h-10 px-4 rounded-xl bg-[#31b5ff] hover:bg-[#18A4F5] text-white text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Add Card</span>
                  </button>
                </div>
              ) : (
                <div className="space-y-4">
                  {cards.map((card) => {
                    const preset = getCardPreset(card.presetId);
                    if (!preset) return null;

                    if (card.kind === 'credit') {
                      const metrics = computeCreditCardMetrics(
                        card,
                        transactions,
                        todayKey,
                        hiddenIds
                      );
                      const isPayingThis = payingCardId === card.id;
                      const isFocused = initialFocusCardId === card.id;

                      const usedAmt = Math.max(0, metrics.creditLimit - metrics.availableCredit);
                      const usedPct =
                        metrics.creditLimit > 0
                          ? Math.min(100, Math.round((usedAmt / metrics.creditLimit) * 100))
                          : 0;

                      return (
                        <div
                          key={card.id}
                          className={`rounded-[24px] lg-card p-4 sm:p-5 space-y-4 transition-all ${
                            isFocused ? 'ring-2 ring-[#31b5ff]' : ''
                          }`}
                        >
                          {/* Top Row: Clean 3D Card Visual + Actions */}
                          <div className="flex flex-col sm:flex-row sm:items-center gap-4">
                            <div className="w-full sm:w-[210px] shrink-0">
                              <RealisticCard3D
                                presetId={card.presetId}
                                name={card.name}
                                kind="credit"
                                compact
                              />
                            </div>

                            <div className="min-w-0 flex-1 space-y-2.5">
                              <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0">
                                  <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#31b5ff]">
                                    Credit Limit
                                  </p>
                                  <div className="flex items-baseline gap-1.5 flex-wrap mt-0.5">
                                    <span className="font-mono tabular-nums text-lg font-bold text-[#525866]">
                                      {formatPeso(usedAmt)}
                                    </span>
                                    <span className="font-mono tabular-nums text-xs text-[#808796]">
                                      / {formatPeso(metrics.creditLimit)}
                                    </span>
                                  </div>
                                </div>

                                <div className="flex items-center gap-1 shrink-0">
                                  <button
                                    type="button"
                                    aria-label={`Edit ${card.name}`}
                                    title="Edit card settings"
                                    onClick={() => openSetupForPreset(preset, card)}
                                    className="w-8 h-8 rounded-lg flex items-center justify-center text-[#788090] hover:text-[#31b5ff] hover:bg-[#31b5ff]/10 transition-colors cursor-pointer"
                                  >
                                    <Edit2 className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    aria-label={`Delete ${card.name}`}
                                    title="Delete card"
                                    onClick={() => setPendingDeleteCard(card)}
                                    className="w-8 h-8 rounded-lg flex items-center justify-center text-[#788090] hover:text-[#ff0000] hover:bg-[#ff0000]/10 transition-colors cursor-pointer"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </div>

                              {/* Usage Bar */}
                              <div className="w-full h-1.5 rounded-full bg-[#ECEFF4] overflow-hidden">
                                <div
                                  className="h-full rounded-full transition-all duration-300"
                                  style={{
                                    width: `${usedPct}%`,
                                    backgroundColor: usedPct >= 90 ? '#ff0000' : '#31b5ff',
                                  }}
                                />
                              </div>

                              <div className="flex items-center justify-between gap-2 text-xs">
                                <span className="text-[#808796]">
                                  <span className="font-mono tabular-nums font-semibold text-[#525866]">
                                    {formatPeso(metrics.availableCredit)}
                                  </span>{' '}
                                  available
                                </span>
                                <span className="font-mono tabular-nums font-semibold text-[#525866]">
                                  {usedPct}% used
                                </span>
                              </div>

                              <p className="text-[11px] font-mono tabular-nums text-[#808796] truncate">
                                Cycle {formatOrdinalDay(card.billingCycleStartDay)}–
                                {formatOrdinalDay(card.billingCycleEndDay)} · Bill{' '}
                                {formatOrdinalDay(card.statementDay)} · Due{' '}
                                {formatOrdinalDay(card.dueDay)}
                              </p>
                            </div>
                          </div>

                          {/* Priority & Pay Action Row */}
                          <div className="pt-3 border-t border-slate-200/70 flex flex-wrap items-center justify-between gap-2.5">
                            <div className="inline-flex items-center gap-1.5 text-xs text-[#788090]">
                              <CalendarClock className="w-3.5 h-3.5 text-[#31b5ff] shrink-0" />
                              {metrics.priorityAmount > 0 ? (
                                <span className="font-mono tabular-nums">
                                  Due {formatShortDueDate(metrics.priorityDueDateKey, true)}
                                </span>
                              ) : (
                                <span>No unpaid charges</span>
                              )}
                            </div>

                            {!financeIsolated && metrics.unpaidCharges > 0 && (
                              <button
                                type="button"
                                onClick={() =>
                                  isPayingThis
                                    ? setPayingCardId(null)
                                    : handleOpenPayForm(
                                        card,
                                        metrics.currentStatementBalance || metrics.unpaidCharges
                                      )
                                }
                                className="h-8 px-3.5 rounded-full bg-[#31b5ff] hover:bg-[#1AA5F5] text-white text-xs font-semibold transition-transform active:scale-95 whitespace-nowrap shrink-0 cursor-pointer"
                              >
                                {isPayingThis ? 'Cancel Pay' : 'Pay Statement'}
                              </button>
                            )}
                          </div>

                          {/* Inline Pay Statement Form */}
                          {!financeIsolated && isPayingThis && (
                            <div className="rounded-xl bg-white text-slate-700 p-3.5 space-y-3 border border-slate-200 shadow-sm">
                              <div className="text-xs font-bold text-slate-800">
                                Record Card Payment (Deducts from Cash / Bank)
                              </div>
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                                <div>
                                  <label
                                    htmlFor={`pay-amt-${card.id}`}
                                    className="block text-[11px] font-semibold text-slate-500 mb-1"
                                  >
                                    Amount (₱)
                                  </label>
                                  <input
                                    id={`pay-amt-${card.id}`}
                                    type="text"
                                    inputMode="decimal"
                                    value={payAmountStr}
                                    onChange={(e) => {
                                      setPayAmountStr(e.target.value);
                                      setPayError(null);
                                    }}
                                    className="w-full h-9 px-2.5 rounded-lg bg-slate-50 border border-slate-200 text-xs font-mono tabular-nums text-slate-800 focus:outline-none focus:border-[#31b5ff]"
                                  />
                                </div>
                                <div>
                                  <label
                                    htmlFor={`pay-date-${card.id}`}
                                    className="block text-[11px] font-semibold text-slate-500 mb-1"
                                  >
                                    Payment Date
                                  </label>
                                  <input
                                    id={`pay-date-${card.id}`}
                                    type="date"
                                    min="1970-01-01"
                                    max="2999-12-31"
                                    value={payDate}
                                    onChange={(e) => {
                                      setPayDate(e.target.value);
                                      setPayError(null);
                                    }}
                                    className="w-full h-9 px-2.5 rounded-lg bg-slate-50 border border-slate-200 text-xs font-mono tabular-nums text-slate-800 focus:outline-none focus:border-[#31b5ff]"
                                  />
                                </div>
                              </div>

                              <div>
                                <label
                                  htmlFor={`pay-src-${card.id}`}
                                  className="block text-[11px] font-semibold text-slate-500 mb-1"
                                >
                                  Pay From Account
                                </label>
                                <select
                                  id={`pay-src-${card.id}`}
                                  value={paySourceAppId}
                                  onChange={(e) => setPaySourceAppId(e.target.value)}
                                  className="w-full h-9 px-2.5 rounded-lg bg-slate-50 border border-slate-200 text-xs font-medium text-slate-700 focus:outline-none focus:border-[#31b5ff] cursor-pointer"
                                >
                                  <option value="">Cash / General Ledger Balance</option>
                                  {savingsApps.map((app) => (
                                    <option key={app.id} value={app.id}>
                                      {app.name}
                                    </option>
                                  ))}
                                </select>
                              </div>

                              {payError && (
                                <div className="flex items-center gap-1.5 text-xs text-[#ff0000]">
                                  <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                                  <span>{payError}</span>
                                </div>
                              )}

                              <div className="flex items-center justify-end gap-2">
                                <button
                                  type="button"
                                  onClick={() => setPayingCardId(null)}
                                  className="h-8 px-3 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-600 cursor-pointer"
                                >
                                  Cancel
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleConfirmPay(card)}
                                  className="h-8 px-3.5 rounded-lg bg-[#31b5ff] hover:bg-[#18A4F5] text-white text-xs font-semibold cursor-pointer"
                                >
                                  Confirm Payment
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    }

                    // Debit Card Clean 3D View
                    const debitMetrics = computeDebitCardMetrics(
                      card,
                      state,
                      todayKey,
                      hiddenIds
                    );

                    return (
                      <div
                        key={card.id}
                        className="rounded-[24px] lg-card p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center gap-4"
                      >
                        <div className="w-full sm:w-[210px] shrink-0">
                          <RealisticCard3D
                            presetId={card.presetId}
                            name={card.name}
                            kind="debit"
                            compact
                          />
                        </div>

                        <div className="min-w-0 flex-1 space-y-2">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#31b5ff]">
                                Linked Balance
                              </p>
                              <p className="font-mono tabular-nums text-xl font-bold text-[#525866] mt-0.5">
                                {formatPeso(debitMetrics.currentBalance)}
                              </p>
                            </div>

                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                aria-label={`Edit ${card.name}`}
                                title="Edit card settings"
                                onClick={() => openSetupForPreset(preset, card)}
                                className="w-8 h-8 rounded-lg flex items-center justify-center text-[#788090] hover:text-[#31b5ff] hover:bg-[#31b5ff]/10 transition-colors cursor-pointer"
                              >
                                <Edit2 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                aria-label={`Delete ${card.name}`}
                                title="Remove card"
                                onClick={() => setPendingDeleteCard(card)}
                                className="w-8 h-8 rounded-lg flex items-center justify-center text-[#788090] hover:text-[#ff0000] hover:bg-[#ff0000]/10 transition-colors cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>

                          <div className="flex items-center justify-between gap-2 text-xs text-[#808796]">
                            <span className="truncate">Linked to {debitMetrics.linkedAppName}</span>
                            <span className="font-mono tabular-nums shrink-0">
                              {debitMetrics.transactionCount}{' '}
                              {debitMetrics.transactionCount === 1 ? 'entry' : 'entries'}
                            </span>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          )}

          {screen === 'presets' && (
            <div className="space-y-5">
              {/* Group 1: Credit Cards */}
              <div className="space-y-2.5">
                <h3 className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  Credit Cards
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  {creditPresets.map((preset) => (
                    <RealisticCard3D
                      key={preset.id}
                      presetId={preset.id}
                      name={preset.name}
                      kind="credit"
                      tierLabel={preset.variantLabel}
                      compact
                      onClick={() => openSetupForPreset(preset, null)}
                      className="hover:-translate-y-0.5 active:scale-[0.98]"
                    />
                  ))}
                </div>
              </div>

              {/* Group 2: Debit Cards */}
              <div className="space-y-2.5">
                <h3 className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  Debit Cards
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  {debitPresets.map((preset) => {
                    const preview = renderDebitPreviewBalance(preset);

                    return (
                      <div key={preset.id} className="space-y-1.5">
                        <RealisticCard3D
                          presetId={preset.id}
                          name={preset.name}
                          kind="debit"
                          tierLabel={preset.variantLabel}
                          compact
                          onClick={() => openSetupForPreset(preset, null)}
                          className="hover:-translate-y-0.5 active:scale-[0.98]"
                        />
                        <div className="flex items-center justify-between px-1 text-[11px]">
                          <span className="text-[#808796] truncate">
                            {preview.hasAccount ? preview.linkedLabel : 'Link any savings'}
                          </span>
                          <span className="font-mono tabular-nums font-semibold text-[#31b5ff] shrink-0">
                            {preview.hasAccount ? formatPeso(preview.balance) : 'Customize'}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {screen === 'setup' && selectedPreset && (
            <form onSubmit={handleSaveSetup} className="space-y-4">
              {/* Live 3D Physical Card Preview */}
              <div className="max-w-[300px] mx-auto w-full">
                <RealisticCard3D
                  presetId={selectedPreset.id}
                  name={cardNameStr.trim() || selectedPreset.name}
                  kind={selectedPreset.kind}
                  tierLabel={selectedPreset.variantLabel}
                  compact
                />
              </div>

              {/* Card Color Picker (Credit or Debit Presets) */}
              <div>
                <span className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Card Color
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  {(selectedPreset.kind === 'credit' ? creditPresets : debitPresets).map((p) => {
                    const isSelected = p.id === selectedPreset.id;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => setSelectedPreset(p)}
                        className={`inline-flex items-center gap-2 px-3 py-1.5 min-h-[36px] rounded-xl border text-xs font-semibold transition-all cursor-pointer ${
                          isSelected
                            ? 'border-[#31b5ff] ring-2 ring-[#31b5ff]/30 bg-[#F0F9FF] text-slate-900'
                            : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300'
                        }`}
                      >
                        <span
                          className="w-4 h-4 rounded-md border shrink-0"
                          style={{
                            backgroundColor: p.variantColor,
                            borderColor: p.borderColor,
                          }}
                        />
                        <span>{p.variantLabel}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Custom Card Name Input (Credit & Debit) */}
              <div>
                <label
                  htmlFor="card-custom-name"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  Card Name
                </label>
                <input
                  id="card-custom-name"
                  type="text"
                  maxLength={100}
                  placeholder={
                    selectedPreset.kind === 'credit'
                      ? 'e.g. Everyday Rewards Card, Travel Credit Card'
                      : 'e.g. Main Debit Card, Daily Spending Card'
                  }
                  value={cardNameStr}
                  onChange={(e) => {
                    setCardNameStr(e.target.value);
                    setSetupError(null);
                  }}
                  className="w-full h-11 px-3.5 rounded-xl bg-slate-50 border border-slate-200 text-sm text-slate-700 placeholder:text-slate-400 focus:outline-none focus:border-[#31b5ff]"
                />
              </div>

              {selectedPreset.kind === 'credit' ? (
                <div className="space-y-3.5">
                  <div>
                    <label
                      htmlFor="card-credit-limit"
                      className="block text-xs font-semibold text-slate-700 mb-1.5"
                    >
                      Credit Limit (₱)
                    </label>
                    <input
                      id="card-credit-limit"
                      type="text"
                      inputMode="decimal"
                      placeholder="e.g. 25000"
                      value={creditLimitStr}
                      onChange={(e) => {
                        setCreditLimitStr(e.target.value);
                        setSetupError(null);
                      }}
                      className="w-full h-11 px-3.5 rounded-xl bg-slate-50 border border-slate-200 text-sm font-mono tabular-nums text-slate-700 focus:outline-none focus:border-[#31b5ff]"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label
                        htmlFor="card-cycle-start"
                        className="block text-xs font-semibold text-slate-700 mb-1.5"
                      >
                        Billing Cycle Start Day
                      </label>
                      <input
                        id="card-cycle-start"
                        type="number"
                        min={1}
                        max={31}
                        value={cycleStartStr}
                        onChange={(e) => {
                          setCycleStartStr(e.target.value);
                          setSetupError(null);
                        }}
                        className="w-full h-11 px-3.5 rounded-xl bg-slate-50 border border-slate-200 text-sm font-mono tabular-nums text-slate-700 focus:outline-none focus:border-[#31b5ff]"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="card-cycle-end"
                        className="block text-xs font-semibold text-slate-700 mb-1.5"
                      >
                        Billing Cycle End Day
                      </label>
                      <input
                        id="card-cycle-end"
                        type="number"
                        min={1}
                        max={31}
                        value={cycleEndStr}
                        onChange={(e) => {
                          setCycleEndStr(e.target.value);
                          setSetupError(null);
                        }}
                        className="w-full h-11 px-3.5 rounded-xl bg-slate-50 border border-slate-200 text-sm font-mono tabular-nums text-slate-700 focus:outline-none focus:border-[#31b5ff]"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label
                        htmlFor="card-statement-day"
                        className="block text-xs font-semibold text-slate-700 mb-1.5"
                      >
                        Statement / Bill Date
                      </label>
                      <input
                        id="card-statement-day"
                        type="number"
                        min={1}
                        max={31}
                        value={statementDayStr}
                        onChange={(e) => {
                          setStatementDayStr(e.target.value);
                          setSetupError(null);
                        }}
                        className="w-full h-11 px-3.5 rounded-xl bg-slate-50 border border-slate-200 text-sm font-mono tabular-nums text-slate-700 focus:outline-none focus:border-[#31b5ff]"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="card-due-day"
                        className="block text-xs font-semibold text-slate-700 mb-1.5"
                      >
                        Payment Due Date
                      </label>
                      <input
                        id="card-due-day"
                        type="number"
                        min={1}
                        max={31}
                        value={dueDayStr}
                        onChange={(e) => {
                          setDueDayStr(e.target.value);
                          setSetupError(null);
                        }}
                        className="w-full h-11 px-3.5 rounded-xl bg-slate-50 border border-slate-200 text-sm font-mono tabular-nums text-slate-700 focus:outline-none focus:border-[#31b5ff]"
                      />
                    </div>
                  </div>

                  <div className="rounded-xl bg-slate-50 border border-slate-200 px-3.5 py-2.5 text-xs text-slate-600 font-mono tabular-nums">
                    Schedule Preview: {formatOrdinalDay(parseDayInput(cycleStartStr) ?? undefined)} to{' '}
                    {formatOrdinalDay(parseDayInput(cycleEndStr) ?? undefined)} · Bill{' '}
                    {formatOrdinalDay(parseDayInput(statementDayStr) ?? undefined)} · Due{' '}
                    {formatOrdinalDay(parseDayInput(dueDayStr) ?? undefined)}
                  </div>
                </div>
              ) : (
                <div className="space-y-3">
                  <div>
                    <label
                      htmlFor="card-linked-savings"
                      className="block text-xs font-semibold text-slate-700 mb-1.5"
                    >
                      Linked Savings Account
                    </label>
                    <select
                      id="card-linked-savings"
                      value={selectedLinkedAppId}
                      onChange={(e) => setSelectedLinkedAppId(e.target.value)}
                      className="w-full h-11 px-3 rounded-xl bg-slate-50 border border-slate-200 text-sm font-medium text-slate-700 focus:outline-none focus:border-[#31b5ff] cursor-pointer"
                    >
                      <option value="">Create new Savings account automatically</option>
                      {savingsApps.map((app) => (
                        <option key={app.id} value={app.id}>
                          {app.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5">
                    <p className="text-xs text-slate-600">
                      {selectedLinkedAppId
                        ? `Debit purchases will deduct directly from ${
                            savingsApps.find((a) => a.id === selectedLinkedAppId)?.name ??
                            'your selected account'
                          } in real time.`
                        : `A linked Savings account named "${
                            cardNameStr.trim() || selectedPreset.name
                          }" will be created automatically so debit purchases deduct in real time.`}
                    </p>
                  </div>
                </div>
              )}

              {setupError && (
                <div className="flex items-center gap-2 text-xs text-[#ff0000] bg-rose-50 border border-rose-200 rounded-xl px-3.5 py-2.5">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{setupError}</span>
                </div>
              )}

              <div className="flex items-center justify-end gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    if (editingCard) {
                      setScreen('list');
                      setEditingCard(null);
                      setSelectedPreset(null);
                    } else {
                      setScreen('presets');
                    }
                  }}
                  className="px-4 py-2.5 min-h-[42px] rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-700 transition-colors cursor-pointer"
                >
                  Back
                </button>
                <button
                  type="submit"
                  className="px-5 py-2.5 min-h-[42px] rounded-xl bg-[#31b5ff] hover:bg-[#18A4F5] text-white text-xs font-semibold transition-colors cursor-pointer"
                >
                  {editingCard ? 'Save Card' : 'Add Card'}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>

      <ConfirmDeleteModal
        isOpen={pendingDeleteCard !== null}
        title="Delete Card"
        message={
          pendingDeleteCard ? (
            <>
              Are you sure you want to remove{' '}
              <span className="font-semibold text-gray-600">
                &ldquo;{pendingDeleteCard.name}&rdquo;
              </span>
              ? Existing transactions will remain in your cashflow history.
            </>
          ) : null
        }
        onCancel={() => setPendingDeleteCard(null)}
        onConfirm={() => {
          if (!pendingDeleteCard) return;
          onDeleteCard(pendingDeleteCard.id);
          if (payingCardId === pendingDeleteCard.id) {
            setPayingCardId(null);
          }
          setPendingDeleteCard(null);
        }}
      />
    </div>
  );
};
