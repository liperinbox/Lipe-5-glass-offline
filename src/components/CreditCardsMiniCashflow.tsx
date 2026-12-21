import React, { useMemo, useState } from 'react';
import { Check, ChevronDown, ChevronUp, CreditCard, TableProperties } from 'lucide-react';
import {
  FinanceBankTransaction,
  Transaction,
  UserCard,
} from '../types/ledger';
import {
  MiniCardArtwork,
  computeCreditCardChargeDueDate,
} from '../utils/cardManagement';
import {
  buildMainCashflowIndex,
  findLinkedMainCashflowTransaction,
  isFinanceEntryPaidInMainCashflow,
  isMainCashflowTransactionPaid,
} from '../utils/cardPaidStatus';
import { formatPeso } from '../utils/currency';
import { formatMonthLabel } from '../utils/date';
import { formatShortDueDate } from '../utils/paymentPriority';

type MiniCashflowScope = 'all' | 'upcoming';
type MiniCashflowEventKind = 'borrow' | 'due' | 'payment';

interface CreditFlowEvent {
  id: string;
  cardId: string;
  cardName: string;
  cardPresetId: UserCard['presetId'];
  date: string; // YYYY-MM-DD
  monthKey: string; // YYYY-MM
  kind: MiniCashflowEventKind;
  title: string;
  subtitle: string;
  /** Negative = Borrowing/Charge (reduces Available Credit); Positive = Due Date / Payment (restores Available Credit) */
  delta: number;
  amount: number;
  isCashLoan: boolean;
  businessName?: string;
  isPaidInMainCashflow?: boolean;
  isHidden: boolean;
  createdAt: number;
}

interface CreditFlowRow extends CreditFlowEvent {
  runningAvailable: number;
  runningDebt: number;
  isDebtFreePoint: boolean;
}

interface CreditCardsMiniCashflowProps {
  mode: 'all' | 'single';
  creditCards: UserCard[];
  financeTransactions: FinanceBankTransaction[];
  cashflowTransactions?: Transaction[];
  hiddenIds?: Set<string>;
  todayKey: string;
  onSelectCard?: (cardId: string) => void;
}

function roundPeso(value: number): number {
  return Math.round(value * 100) / 100;
}

function stripTrailingParen(text: string): string {
  return text.replace(/\s*\([^)]*\)\s*$/, '').trim();
}

const KIND_ORDER: Record<MiniCashflowEventKind, number> = {
  borrow: 0,
  due: 1,
  payment: 2,
};

export const CreditCardsMiniCashflow: React.FC<CreditCardsMiniCashflowProps> = ({
  mode,
  creditCards,
  financeTransactions,
  cashflowTransactions = [],
  hiddenIds,
  todayKey,
  onSelectCard,
}) => {
  const [scope, setScope] = useState<MiniCashflowScope>('all');
  const [selectedMonth, setSelectedMonth] = useState<string>('all');
  const [expanded, setExpanded] = useState(false);

  const creditCardMap = useMemo(
    () => new Map(creditCards.map((c) => [c.id, c])),
    [creditCards]
  );

  const totalCreditLimit = useMemo(
    () =>
      roundPeso(
        creditCards.reduce((sum, c) => sum + Math.max(0, Number(c.creditLimit) || 0), 0)
      ),
    [creditCards]
  );

  // Build available-credit forecast cashflow:
  // - Outflow (-) = Borrowing / Charging on the happening date (consumes credit limit)
  // - Inflow (+)  = Actual recorded Payments on payment date + remaining unpaid Due Dates on scheduled due dates
  //                 (restores available credit until debt reaches ₱0 and full credit limit returns)
  const allEvents = useMemo<CreditFlowEvent[]>(() => {
    const events: CreditFlowEvent[] = [];
    const mainCashflowIndex = buildMainCashflowIndex(cashflowTransactions);

    // -------------------------------------------------------------------------
    // 1. FINANCE-ORIGINATED CREDIT CARD ENTRIES (per-card FIFO payment matching)
    // -------------------------------------------------------------------------
    const finEntriesByCard = new Map<string, FinanceBankTransaction[]>();
    for (const ft of financeTransactions) {
      if (!creditCardMap.has(ft.bankAppId)) continue;
      if (ft.delta === 0) continue;
      const list = finEntriesByCard.get(ft.bankAppId) ?? [];
      list.push(ft);
      finEntriesByCard.set(ft.bankAppId, list);
    }

    for (const [cardId, cardEntries] of finEntriesByCard.entries()) {
      const card = creditCardMap.get(cardId);
      if (!card) continue;

      const visibleCharges: FinanceBankTransaction[] = [];
      let totalPaidPool = 0;

      for (const ft of cardEntries) {
        if (ft.hidden) continue;
        if (ft.delta > 0) {
          const amt = roundPeso(Math.abs(ft.delta));
          totalPaidPool = roundPeso(totalPaidPool + amt);
          const subParts: string[] = [];
          if (mode === 'all') subParts.push(card.name);
          subParts.push('Paid');

          events.push({
            id: `fin_pay_${ft.id}`,
            cardId: card.id,
            cardName: card.name,
            cardPresetId: card.presetId,
            date: ft.date,
            monthKey: ft.date.slice(0, 7),
            kind: 'payment',
            title: ft.note?.trim() || 'Card Payment',
            subtitle: subParts.join(' · '),
            delta: amt,
            amount: amt,
            isCashLoan: false,
            isPaidInMainCashflow: isFinanceEntryPaidInMainCashflow(
              ft,
              mainCashflowIndex,
              todayKey,
              hiddenIds
            ),
            isHidden: false,
            createdAt: ft.createdAt,
          });
        } else if (ft.delta < 0) {
          visibleCharges.push(ft);
        }
      }

      // Sort charges by earliest due date first for exact FIFO payment allocation
      visibleCharges.sort((a, b) => {
        const aDue = a.dueDate ?? computeCreditCardChargeDueDate(card, a.date);
        const bDue = b.dueDate ?? computeCreditCardChargeDueDate(card, b.date);
        if (aDue !== bDue) return aDue.localeCompare(bDue);
        if (a.date !== b.date) return a.date.localeCompare(b.date);
        return a.createdAt - b.createdAt;
      });

      // Group charges for consolidated Borrowing Outflow on charge date,
      // while emitting remaining unpaid Due Dates as projected Inflows.
      const groupedCharges = new Map<string, FinanceBankTransaction[]>();
      const standaloneCharges: FinanceBankTransaction[] = [];

      let remainingPaid = totalPaidPool;

      for (const ch of visibleCharges) {
        const linkedCashflowTx = findLinkedMainCashflowTransaction(ch, mainCashflowIndex);
        const isPaidInMainCashflow = isMainCashflowTransactionPaid(
          linkedCashflowTx,
          todayKey,
          hiddenIds
        );
        const chargeAmt = roundPeso(Math.abs(ch.delta));
        let unpaidRemaining = chargeAmt;
        if (!isPaidInMainCashflow && remainingPaid > 0) {
          const applied = Math.min(remainingPaid, unpaidRemaining);
          unpaidRemaining = roundPeso(unpaidRemaining - applied);
          remainingPaid = roundPeso(remainingPaid - applied);
        }

        const resolvedDueDate =
          linkedCashflowTx?.date ?? ch.dueDate ?? computeCreditCardChargeDueDate(card, ch.date);

        // Emit projected Due Date Inflow for any unpaid balance (so available credit restores on due date)
        if (unpaidRemaining > 0) {
          const subParts: string[] = [];
          if (mode === 'all') subParts.push(card.name);
          subParts.push(unpaidRemaining < chargeAmt ? 'Remaining due' : 'Due date');
          if (ch.installmentTerms && ch.installmentTerms > 1 && ch.installmentIndex) {
            subParts.push(`${ch.installmentIndex}/${ch.installmentTerms}`);
          }

          events.push({
            id: `fin_due_${ch.id}`,
            cardId: card.id,
            cardName: card.name,
            cardPresetId: card.presetId,
            date: resolvedDueDate,
            monthKey: resolvedDueDate.slice(0, 7),
            kind: 'due',
            title: ch.note?.trim() || ch.category || 'Card Due',
            subtitle: subParts.join(' · '),
            delta: unpaidRemaining,
            amount: unpaidRemaining,
            isCashLoan: ch.isCashLoan === true,
            ...(ch.businessLoanId
              ? { businessName: 'Loan Business' }
              : ch.sellBusinessId
                ? { businessName: 'Sell Business' }
                : {}),
            isPaidInMainCashflow,
            isHidden: false,
            createdAt: ch.createdAt,
          });
        }

        if (ch.installmentGroupId) {
          const list = groupedCharges.get(ch.installmentGroupId) ?? [];
          list.push(ch);
          groupedCharges.set(ch.installmentGroupId, list);
        } else {
          standaloneCharges.push(ch);
        }
      }

      // Emit 1 Borrowing Outflow per installment group on happening date
      for (const [groupId, items] of groupedCharges.entries()) {
        const sorted = [...items].sort(
          (a, b) => (a.installmentIndex ?? 1) - (b.installmentIndex ?? 1)
        );
        const first = sorted[0];
        const totalOut = roundPeso(sorted.reduce((sum, item) => sum + Math.abs(item.delta), 0));
        const terms = first.installmentTerms ?? sorted.length;
        const baseTitle =
          (first.note ? stripTrailingParen(first.note) : '') ||
          first.category ||
          (first.isCashLoan ? 'Cash Loan' : 'Card Charge');

        const subParts: string[] = [];
        if (mode === 'all') subParts.push(card.name);
        subParts.push(first.isCashLoan ? 'Borrowed' : 'Charged');
        if (terms > 1) subParts.push(`${terms} terms`);
        if (first.interestPct && first.interestPct > 0) subParts.push(`+${first.interestPct}%/mo`);

        events.push({
          id: `fin_bor_grp_${card.id}_${groupId}`,
          cardId: card.id,
          cardName: card.name,
          cardPresetId: card.presetId,
          date: first.date,
          monthKey: first.date.slice(0, 7),
          kind: 'borrow',
          title: baseTitle,
          subtitle: subParts.join(' · '),
          delta: -totalOut,
          amount: totalOut,
          isCashLoan: first.isCashLoan === true,
          ...(first.businessLoanId
            ? { businessName: 'Loan Business' }
            : first.sellBusinessId
              ? { businessName: 'Sell Business' }
              : {}),
          isPaidInMainCashflow:
            sorted.length > 0 &&
            sorted.every((item) =>
              isFinanceEntryPaidInMainCashflow(item, mainCashflowIndex, todayKey, hiddenIds)
            ),
          isHidden: false,
          createdAt: first.createdAt,
        });
      }

      // Emit 1 Borrowing Outflow per standalone charge on happening date
      for (const ch of standaloneCharges) {
        const amt = roundPeso(Math.abs(ch.delta));
        const baseTitle =
          (ch.note ? stripTrailingParen(ch.note) : '') ||
          ch.category ||
          (ch.isCashLoan ? 'Cash Loan' : 'Card Charge');

        const subParts: string[] = [];
        if (mode === 'all') subParts.push(card.name);
        subParts.push(ch.isCashLoan ? 'Borrowed' : 'Charged');
        if (ch.interestPct && ch.interestPct > 0) subParts.push(`+${ch.interestPct}%/mo`);

        events.push({
          id: `fin_bor_${ch.id}`,
          cardId: card.id,
          cardName: card.name,
          cardPresetId: card.presetId,
          date: ch.date,
          monthKey: ch.date.slice(0, 7),
          kind: 'borrow',
          title: baseTitle,
          subtitle: subParts.join(' · '),
          delta: -amt,
          amount: amt,
          isCashLoan: ch.isCashLoan === true,
          ...(ch.businessLoanId
            ? { businessName: 'Loan Business' }
            : ch.sellBusinessId
              ? { businessName: 'Sell Business' }
              : {}),
          isPaidInMainCashflow: isFinanceEntryPaidInMainCashflow(
            ch,
            mainCashflowIndex,
            todayKey,
            hiddenIds
          ),
          isHidden: false,
          createdAt: ch.createdAt,
        });
      }
    }

    // -------------------------------------------------------------------------
    // 2. NON-LINKED CASHFLOW CARD LOANS & AUTOMATIONS (e.g., Loan Automation)
    // -------------------------------------------------------------------------
    const cfLoanGroups = new Map<string, Transaction[]>();
    const cfStandaloneOutflows: Transaction[] = [];
    const cfPaymentsByCard = new Map<string, Transaction[]>();

    for (const tx of cashflowTransactions) {
      if (tx.linkedFinanceTxId) continue;
      if (tx.hidden || hiddenIds?.has(tx.id)) continue;

      if (tx.cardPaymentForCardId && tx.type === 'outflow' && creditCardMap.has(tx.cardPaymentForCardId)) {
        const list = cfPaymentsByCard.get(tx.cardPaymentForCardId) ?? [];
        list.push(tx);
        cfPaymentsByCard.set(tx.cardPaymentForCardId, list);
        continue;
      }

      if (!tx.cardId || !creditCardMap.has(tx.cardId)) continue;

      if (tx.loanGroupId) {
        const key = `${tx.cardId}:${tx.loanGroupId}`;
        const list = cfLoanGroups.get(key) ?? [];
        list.push(tx);
        cfLoanGroups.set(key, list);
      } else if (tx.type === 'outflow' && !tx.isCreditDisplayOnly) {
        cfStandaloneOutflows.push(tx);
      }
    }

    // Track Cashflow payment pools per card for FIFO allocation against non-linked Cashflow card dues
    const cfPaidPoolByCard = new Map<string, number>();
    for (const [cardId, payTxs] of cfPaymentsByCard.entries()) {
      const card = creditCardMap.get(cardId);
      if (!card) continue;
      let pool = 0;
      for (const tx of payTxs) {
        const amt = roundPeso(Math.abs(tx.amount));
        pool = roundPeso(pool + amt);
        const subParts: string[] = [];
        if (mode === 'all') subParts.push(card.name);
        subParts.push('Paid');
        if (tx.automationId) subParts.push('Auto');

        events.push({
          id: `cf_pay_${tx.id}`,
          cardId: card.id,
          cardName: card.name,
          cardPresetId: card.presetId,
          date: tx.date,
          monthKey: tx.date.slice(0, 7),
          kind: 'payment',
          title: tx.description || 'Card Payment',
          subtitle: subParts.join(' · '),
          delta: amt,
          amount: amt,
          isCashLoan: false,
          isPaidInMainCashflow: isMainCashflowTransactionPaid(tx, todayKey, hiddenIds),
          isHidden: false,
          createdAt: tx.createdAt,
        });
      }
      cfPaidPoolByCard.set(cardId, pool);
    }

    // Collect all non-linked Cashflow card due dates per card so FIFO payment allocation works chronologically
    const cfDueCandidatesByCard = new Map<
      string,
      Array<{
        id: string;
        dueDate: string;
        title: string;
        amount: number;
        isAuto: boolean;
        isLoan: boolean;
        businessName?: string;
        isPaidInMainCashflow: boolean;
        createdAt: number;
      }>
    >();

    for (const [groupKey, txs] of cfLoanGroups.entries()) {
      const cardId = groupKey.split(':')[0];
      const card = creditCardMap.get(cardId);
      if (!card) continue;

      const dueTxs = txs
        .filter((t) => t.type === 'outflow')
        .sort((a, b) => (a.date !== b.date ? a.date.localeCompare(b.date) : a.createdAt - b.createdAt));
      if (dueTxs.length === 0) continue;

      const happeningTx = txs.find((t) => t.type === 'inflow');
      const totalDue = roundPeso(dueTxs.reduce((sum, t) => sum + Math.abs(t.amount), 0));
      const borrowDate = happeningTx?.date ?? dueTxs[0].date;
      const isAuto = Boolean(happeningTx?.automationId || dueTxs.some((t) => Boolean(t.automationId)));
      const baseTitle =
        (happeningTx?.description ? stripTrailingParen(happeningTx.description) : '') ||
        (dueTxs[0].description ? stripTrailingParen(dueTxs[0].description) : '') ||
        `${card.name} Loan`;

      const subParts: string[] = [];
      if (mode === 'all') subParts.push(card.name);
      subParts.push('Borrowed');
      if (isAuto) subParts.push('Auto');
      if (dueTxs.length > 1) subParts.push(`${dueTxs.length} terms`);

      events.push({
        id: `cf_bor_grp_${groupKey}`,
        cardId: card.id,
        cardName: card.name,
        cardPresetId: card.presetId,
        date: borrowDate,
        monthKey: borrowDate.slice(0, 7),
        kind: 'borrow',
        title: baseTitle,
        subtitle: subParts.join(' · '),
        delta: -totalDue,
        amount: totalDue,
        isCashLoan: true,
        ...(dueTxs[0].businessLoanId
          ? { businessName: 'Loan Business' }
          : dueTxs[0].sellBusinessId
            ? { businessName: 'Sell Business' }
            : {}),
        isPaidInMainCashflow:
          dueTxs.length > 0 &&
          dueTxs.every((due) => isMainCashflowTransactionPaid(due, todayKey, hiddenIds)),
        isHidden: false,
        createdAt: happeningTx?.createdAt ?? dueTxs[0].createdAt,
      });

      const list = cfDueCandidatesByCard.get(card.id) ?? [];
      for (const due of dueTxs) {
        list.push({
          id: due.id,
          dueDate: due.date,
          title: due.description || `${baseTitle} (Due)`,
          amount: roundPeso(Math.abs(due.amount)),
          isAuto: Boolean(due.automationId),
          isLoan: Boolean(due.isLoan),
          ...(due.businessLoanId
            ? { businessName: 'Loan Business' }
            : due.sellBusinessId
              ? { businessName: 'Sell Business' }
              : {}),
          isPaidInMainCashflow: isMainCashflowTransactionPaid(due, todayKey, hiddenIds),
          createdAt: due.createdAt,
        });
      }
      cfDueCandidatesByCard.set(card.id, list);
    }

    for (const tx of cfStandaloneOutflows) {
      if (!tx.cardId) continue;
      const card = creditCardMap.get(tx.cardId);
      if (!card) continue;

      const amt = roundPeso(Math.abs(tx.amount));
      const dueDate = computeCreditCardChargeDueDate(card, tx.date);
      const subParts: string[] = [];
      if (mode === 'all') subParts.push(card.name);
      subParts.push('Charged');
      if (tx.automationId) subParts.push('Auto');

      events.push({
        id: `cf_bor_${tx.id}`,
        cardId: card.id,
        cardName: card.name,
        cardPresetId: card.presetId,
        date: tx.date,
        monthKey: tx.date.slice(0, 7),
        kind: 'borrow',
        title: tx.description || 'Card Charge',
        subtitle: subParts.join(' · '),
        delta: -amt,
        amount: amt,
        isCashLoan: Boolean(tx.isLoan),
        ...(tx.businessLoanId
          ? { businessName: 'Loan Business' }
          : tx.sellBusinessId
            ? { businessName: 'Sell Business' }
            : {}),
        isPaidInMainCashflow: isMainCashflowTransactionPaid(tx, todayKey, hiddenIds),
        isHidden: false,
        createdAt: tx.createdAt,
      });

      const list = cfDueCandidatesByCard.get(card.id) ?? [];
      list.push({
        id: `due_${tx.id}`,
        dueDate,
        title: tx.description || 'Card Due',
        amount: amt,
        isAuto: Boolean(tx.automationId),
        isLoan: Boolean(tx.isLoan),
        ...(tx.businessLoanId
          ? { businessName: 'Loan Business' }
          : tx.sellBusinessId
            ? { businessName: 'Sell Business' }
            : {}),
        isPaidInMainCashflow: isMainCashflowTransactionPaid(tx, todayKey, hiddenIds),
        createdAt: tx.createdAt,
      });
      cfDueCandidatesByCard.set(card.id, list);
    }

    for (const [cardId, dueList] of cfDueCandidatesByCard.entries()) {
      const card = creditCardMap.get(cardId);
      if (!card) continue;
      dueList.sort((a, b) =>
        a.dueDate !== b.dueDate ? a.dueDate.localeCompare(b.dueDate) : a.createdAt - b.createdAt
      );
      let remainingPaid = cfPaidPoolByCard.get(cardId) ?? 0;

      for (const item of dueList) {
        let unpaid = item.amount;
        if (remainingPaid > 0) {
          const applied = Math.min(remainingPaid, unpaid);
          unpaid = roundPeso(unpaid - applied);
          remainingPaid = roundPeso(remainingPaid - applied);
        }
        if (unpaid <= 0) continue;

        const subParts: string[] = [];
        if (mode === 'all') subParts.push(card.name);
        subParts.push(unpaid < item.amount ? 'Remaining due' : 'Due date');
        if (item.isAuto) subParts.push('Auto');

        events.push({
          id: `cf_due_${item.id}`,
          cardId: card.id,
          cardName: card.name,
          cardPresetId: card.presetId,
          date: item.dueDate,
          monthKey: item.dueDate.slice(0, 7),
          kind: 'due',
          title: item.title,
          subtitle: subParts.join(' · '),
          delta: unpaid,
          amount: unpaid,
          isCashLoan: item.isLoan,
          ...(item.businessName ? { businessName: item.businessName } : {}),
          isPaidInMainCashflow: item.isPaidInMainCashflow,
          isHidden: false,
          createdAt: item.createdAt,
        });
      }
    }

    // Strict chronological order (earliest date first; on same day show Borrowing Outflow before Due/Payment Inflow)
    return events.sort((a, b) => {
      if (a.date !== b.date) return a.date.localeCompare(b.date);
      const kindDiff = KIND_ORDER[a.kind] - KIND_ORDER[b.kind];
      if (kindDiff !== 0) return kindDiff;
      return a.createdAt - b.createdAt;
    });
  }, [financeTransactions, cashflowTransactions, creditCardMap, hiddenIds, mode, todayKey]);

  const availableMonths = useMemo(() => {
    const set = new Set<string>();
    for (const ev of allEvents) {
      if (ev.monthKey) set.add(ev.monthKey);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [allEvents]);

  const effectiveMonth =
    selectedMonth !== 'all' && availableMonths.includes(selectedMonth)
      ? selectedMonth
      : 'all';

  // Compute running Available Credit from Total Credit Limit across all dates until debt-free
  const {
    visibleRows,
    openingAvailable,
    availToday,
    lowestAvailable,
    debtFreeDate,
    scopedOutflow,
    scopedInflow,
    endingAvailable,
  } = useMemo(() => {
    let runningDebt = 0;
    let currentAvailToday = totalCreditLimit;
    let carryOpening = totalCreditLimit;
    let minAvail = totalCreditLimit;
    let lastDebtFreeDate: string | null = null;
    let everHadDebt = false;
    let outSum = 0;
    let inSum = 0;

    const rows: CreditFlowRow[] = [];

    for (const ev of allEvents) {
      const prevDebt = runningDebt;
      if (ev.delta < 0) {
        runningDebt = roundPeso(runningDebt + ev.amount);
        everHadDebt = true;
      } else {
        runningDebt = roundPeso(Math.max(0, runningDebt - ev.amount));
      }

      // Allow negative available credit if borrowings exceed limit so over-limit warnings show clearly
      const runningAvailable = roundPeso(totalCreditLimit - runningDebt);
      const isDebtFreePoint = prevDebt > 0 && runningDebt <= 0;

      if (isDebtFreePoint) {
        lastDebtFreeDate = ev.date;
      }
      if (ev.date <= todayKey) {
        currentAvailToday = runningAvailable;
      }
      if (runningAvailable < minAvail) {
        minAvail = runningAvailable;
      }

      const matchesMonth = effectiveMonth === 'all' || ev.monthKey === effectiveMonth;
      const matchesScope = scope === 'all' || ev.date >= todayKey;
      const inView = matchesMonth && matchesScope;

      const beforeView =
        (effectiveMonth !== 'all' && ev.monthKey < effectiveMonth) ||
        (effectiveMonth === 'all' && scope === 'upcoming' && ev.date < todayKey);

      if (beforeView) {
        carryOpening = runningAvailable;
      }

      if (inView) {
        if (ev.delta < 0) outSum = roundPeso(outSum + ev.amount);
        else inSum = roundPeso(inSum + ev.amount);

        rows.push({
          ...ev,
          runningAvailable,
          runningDebt,
          isDebtFreePoint,
        });
      }
    }

    const finalDebtFree = everHadDebt && runningDebt <= 0 ? lastDebtFreeDate : null;
    const endAvail = rows.length > 0 ? rows[rows.length - 1].runningAvailable : carryOpening;

    return {
      visibleRows: rows,
      openingAvailable: carryOpening,
      availToday: currentAvailToday,
      lowestAvailable: minAvail,
      debtFreeDate: finalDebtFree,
      scopedOutflow: outSum,
      scopedInflow: inSum,
      endingAvailable: endAvail,
    };
  }, [allEvents, totalCreditLimit, todayKey, effectiveMonth, scope]);

  const todayDividerIndex = useMemo(() => {
    if (visibleRows.length < 2) return -1;
    const idx = visibleRows.findIndex((r) => r.date >= todayKey);
    return idx > 0 ? idx : -1;
  }, [visibleRows, todayKey]);

  const headerTitle = mode === 'all' ? 'All Credit Cards Cashflow' : 'Card Mini Cashflow';
  const isFilteredView = effectiveMonth !== 'all' || scope === 'upcoming';

  return (
    <section aria-label={headerTitle} className="space-y-2">
      {/* Compact Header & Controls */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-1">
        <div className="flex items-center gap-2 min-w-0">
          <TableProperties className="w-4 h-4 text-[#0284C7] shrink-0" />
          <div className="min-w-0 flex items-baseline gap-1.5 flex-wrap">
            <h2 className="font-display text-sm sm:text-base font-bold text-slate-900 truncate">
              {headerTitle}
            </h2>
            <span className="text-[11px] text-slate-500 whitespace-nowrap tabular-nums">
              {mode === 'all'
                ? `${creditCards.length} ${creditCards.length === 1 ? 'card' : 'cards'} · `
                : ''}
              Available credit forecast
            </span>
          </div>
        </div>

        {creditCards.length > 0 && (
          <div className="flex items-center gap-1.5 flex-wrap">
            {/* All vs Upcoming Scope Toggle */}
            <div
              role="tablist"
              aria-label="Credit cashflow timeframe"
              className="inline-flex items-center gap-0.5 p-0.5 rounded-xl lg-segment-track"
            >
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'upcoming', label: 'Future' },
                ] as const
              ).map((tab) => {
                const active = scope === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setScope(tab.id)}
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

            {availableMonths.length > 1 && (
              <select
                aria-label="Filter credit cashflow by month"
                value={effectiveMonth}
                onChange={(e) => setSelectedMonth(e.target.value)}
                className="h-7 px-2 rounded-xl lg-glass-control text-[11px] font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#31b5ff]/40 cursor-pointer max-w-[126px]"
              >
                <option value="all">All Months</option>
                {availableMonths.map((ym) => (
                  <option key={ym} value={ym}>
                    {formatMonthLabel(ym, true)}
                  </option>
                ))}
              </select>
            )}
          </div>
        )}
      </div>

      {/* Mini Cashflow Card Body */}
      <div className="rounded-[24px] lg-card overflow-hidden">
        {/* Compact 4-Metric Available Credit Insight Strip */}
        {isFilteredView ? (
          <div className="grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-white/60 border-b border-white/65 bg-white/35">
            <div className="px-3 py-2 min-w-0">
              <p className="text-[10px] font-medium text-slate-500 truncate">Opening Avail.</p>
              <p
                className={`font-mono tabular-nums text-xs sm:text-sm font-bold truncate ${
                  openingAvailable < 0 ? 'text-[#ff0000]' : 'text-slate-800'
                }`}
              >
                {formatPeso(openingAvailable)}
              </p>
            </div>
            <div className="px-3 py-2 min-w-0">
              <p className="text-[10px] font-medium text-slate-500 truncate">Outflow (Borrow)</p>
              <p className="font-mono tabular-nums text-xs sm:text-sm font-bold text-[#ff0000] truncate">
                {scopedOutflow > 0 ? `−${formatPeso(scopedOutflow)}` : formatPeso(0)}
              </p>
            </div>
            <div className="px-3 py-2 min-w-0">
              <p className="text-[10px] font-medium text-slate-500 truncate">Inflow (Due/Pay)</p>
              <p className="font-mono tabular-nums text-xs sm:text-sm font-bold text-emerald-600 truncate">
                {scopedInflow > 0 ? `+${formatPeso(scopedInflow)}` : formatPeso(0)}
              </p>
            </div>
            <div className="px-3 py-2 min-w-0">
              <p className="text-[10px] font-medium text-slate-500 truncate">Ending Avail.</p>
              <p
                className={`font-mono tabular-nums text-xs sm:text-sm font-bold truncate ${
                  endingAvailable < 0 ? 'text-[#ff0000]' : 'text-[#0284C7]'
                }`}
              >
                {formatPeso(endingAvailable)}
              </p>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-100 border-b border-slate-100 bg-slate-50/75">
            <div className="px-3 py-2 min-w-0">
              <p className="text-[10px] font-medium text-slate-500 truncate">Total Limit</p>
              <p className="font-mono tabular-nums text-xs sm:text-sm font-bold text-slate-800 truncate">
                {formatPeso(totalCreditLimit)}
              </p>
            </div>
            <div className="px-3 py-2 min-w-0">
              <p className="text-[10px] font-medium text-slate-500 truncate">Avail. Today</p>
              <p
                className={`font-mono tabular-nums text-xs sm:text-sm font-bold truncate ${
                  availToday < 0 ? 'text-[#ff0000]' : 'text-[#0284C7]'
                }`}
              >
                {formatPeso(availToday)}
              </p>
            </div>
            <div className="px-3 py-2 min-w-0">
              <p className="text-[10px] font-medium text-slate-500 truncate">Lowest Avail.</p>
              <p
                className={`font-mono tabular-nums text-xs sm:text-sm font-bold truncate ${
                  lowestAvailable < 0
                    ? 'text-[#ff0000]'
                    : lowestAvailable < totalCreditLimit * 0.2 && totalCreditLimit > 0
                      ? 'text-amber-600'
                      : 'text-slate-800'
                }`}
              >
                {formatPeso(lowestAvailable)}
              </p>
            </div>
            <div className="px-3 py-2 min-w-0">
              <p className="text-[10px] font-medium text-slate-500 truncate">Debt-Free Date</p>
              <p
                className={`font-mono tabular-nums text-xs sm:text-sm font-bold truncate ${
                  debtFreeDate ? 'text-emerald-600' : 'text-slate-600'
                }`}
              >
                {debtFreeDate
                  ? `${formatShortDueDate(debtFreeDate)}, ${debtFreeDate.slice(0, 4)}`
                  : 'Clear'}
              </p>
            </div>
          </div>
        )}

        {creditCards.length === 0 ? (
          <div className="py-5 px-4 text-center">
            <div className="mx-auto w-8 h-8 rounded-xl bg-[#E0F4FF]/80 text-[#0284C7] flex items-center justify-center mb-1.5">
              <CreditCard className="w-4 h-4" />
            </div>
            <p className="text-xs font-semibold text-slate-700">No credit cards yet</p>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Add a credit card above to forecast your available credit limit over future dates.
            </p>
          </div>
        ) : visibleRows.length === 0 ? (
          <div className="py-5 px-4 text-center">
            <p className="text-xs font-semibold text-slate-700">
              {allEvents.length === 0
                ? 'Full credit limit available'
                : 'No entries in this view'}
            </p>
            <p className="text-[11px] text-slate-500 mt-0.5">
              {allEvents.length === 0
                ? 'Borrowings appear as outflows (−) and scheduled due dates or payments appear as inflows (+) until debt-free.'
                : 'Switch back to All or pick another month to inspect earlier dates.'}
            </p>
          </div>
        ) : (
          <>
            {/* Compact Sticky Table Header */}
            <div className="grid grid-cols-[62px_minmax(0,1fr)_82px_88px] sm:grid-cols-[72px_minmax(0,1fr)_96px_106px] gap-2 px-3 py-1.5 bg-slate-50/90 border-b border-slate-100 text-[10px] font-semibold text-slate-400">
              <span>Date</span>
              <span>Borrow / Due</span>
              <span className="text-right">Out / In</span>
              <span className="text-right">Avail. Credit</span>
            </div>

            {/* Compact Scrollable Ledger Rows */}
            <div
              className={`divide-y divide-slate-100/90 ${
                expanded ? '' : 'max-h-[224px] overflow-y-auto overscroll-contain'
              }`}
            >
              {visibleRows.map((row, idx) => {
                const isToday = row.date === todayKey;
                const isFuture = row.date > todayKey;
                const isInflow = row.delta > 0;
                const isOverLimit = row.runningAvailable < 0;
                const canClickCard = mode === 'all' && Boolean(onSelectCard);
                const showGreenPaid = mode === 'single' && row.isPaidInMainCashflow === true;

                const rowContent = (
                  <>
                    {/* Date */}
                    <div className="min-w-0">
                      <p
                        className={`font-mono tabular-nums text-[11px] font-semibold leading-tight whitespace-nowrap ${
                          isToday
                            ? 'text-[#0284C7]'
                            : isFuture
                              ? 'text-slate-600'
                              : 'text-slate-700'
                        }`}
                      >
                        {formatShortDueDate(row.date)}
                      </p>
                      <p className="font-mono tabular-nums text-[9.5px] text-slate-400 leading-tight">
                        {row.date.slice(0, 4)}
                      </p>
                    </div>

                    {/* Description + Card Artwork */}
                    <div className="flex items-center gap-2 min-w-0">
                      {mode === 'all' && (
                        <MiniCardArtwork
                          presetId={row.cardPresetId}
                          className="w-6 h-4 shrink-0 hidden sm:inline-flex"
                        />
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1 min-w-0">
                          <p className="text-[11.5px] font-semibold text-slate-800 group-hover:text-[#0284C7] transition-colors truncate leading-tight">
                            {row.title}
                          </p>
                          {showGreenPaid && (
                            <span
                              className="inline-flex items-center gap-0.5 px-1 py-0.5 rounded border bg-emerald-100 border-emerald-300/90 text-emerald-700 text-[8.5px] font-bold leading-none shrink-0 select-none whitespace-nowrap"
                              title="Already paid in main Cashflow"
                            >
                              <Check className="w-2 h-2 shrink-0" strokeWidth={3} />
                              <span>Paid</span>
                            </span>
                          )}
                          {row.isCashLoan && (
                            <span className="px-1 py-0.5 rounded border bg-[#fae6ff] border-[#d89ce8] text-[#7e22ce] text-[8.5px] font-bold leading-none shrink-0 select-none">
                              loan
                            </span>
                          )}
                          {row.businessName && (
                            <span className="px-1 py-0.5 rounded border bg-[#FFF3B0] border-[#EED268] text-[#6B4E00] text-[8.5px] font-bold leading-none shrink-0 select-none whitespace-nowrap">
                              {row.businessName}
                            </span>
                          )}
                        </div>
                        <p className="text-[10px] text-slate-400 truncate leading-tight mt-0.5">
                          <span
                            className={`font-semibold ${
                              row.kind === 'borrow'
                                ? 'text-rose-500'
                                : row.kind === 'payment'
                                  ? 'text-[#0284C7]'
                                  : 'text-emerald-600'
                            }`}
                          >
                            {row.kind === 'borrow'
                              ? 'Outflow'
                              : row.kind === 'payment'
                                ? 'Inflow'
                                : 'Due Inflow'}
                          </span>
                          {row.subtitle ? ` · ${row.subtitle}` : ''}
                          {row.isDebtFreePoint ? ' · Debt-free' : ''}
                        </p>
                      </div>
                    </div>

                    {/* Outflow (Borrow) / Inflow (Due or Pay) */}
                    <div className="text-right self-center">
                      <p
                        className={`font-mono tabular-nums text-[11.5px] font-bold whitespace-nowrap ${
                          showGreenPaid
                            ? 'text-emerald-700'
                            : isInflow
                              ? 'text-emerald-600'
                              : 'text-[#ff0000]'
                        }`}
                      >
                        {isInflow ? '+' : '−'}
                        {formatPeso(row.amount)}
                      </p>
                    </div>

                    {/* Running Available Credit */}
                    <div className="text-right self-center">
                      <p
                        className={`font-mono tabular-nums text-[11.5px] font-semibold whitespace-nowrap ${
                          isOverLimit
                            ? 'text-[#ff0000]'
                            : row.isDebtFreePoint
                              ? 'text-emerald-600'
                              : 'text-slate-800'
                        }`}
                      >
                        {formatPeso(row.runningAvailable)}
                      </p>
                    </div>
                  </>
                );

                return (
                  <React.Fragment key={row.id}>
                    {idx === todayDividerIndex && (
                      <div
                        role="separator"
                        className="px-3 py-1 bg-[#F4FAFF] flex items-center gap-2 text-[10px] font-semibold text-[#0284C7]"
                      >
                        <span className="h-px flex-1 bg-[#31b5ff]/25" />
                        <span className="whitespace-nowrap">
                          Today · {formatShortDueDate(todayKey)} · Avail. {formatPeso(availToday)}
                        </span>
                        <span className="h-px flex-1 bg-[#31b5ff]/25" />
                      </div>
                    )}

                    {canClickCard ? (
                      <button
                        type="button"
                        onClick={() => onSelectCard?.(row.cardId)}
                        className={`group w-full text-left grid grid-cols-[62px_minmax(0,1fr)_82px_88px] sm:grid-cols-[72px_minmax(0,1fr)_96px_106px] gap-2 items-center px-3 py-2 transition-colors cursor-pointer ${
                          isOverLimit
                            ? 'bg-rose-50/60 hover:bg-rose-50'
                            : row.isDebtFreePoint
                              ? 'bg-emerald-50/40 hover:bg-emerald-50/70'
                              : 'hover:bg-[#F7FBFF]'
                        }`}
                      >
                        {rowContent}
                      </button>
                    ) : (
                      <div
                        className={`group grid grid-cols-[62px_minmax(0,1fr)_82px_88px] sm:grid-cols-[72px_minmax(0,1fr)_96px_106px] gap-2 items-center px-3 py-2 transition-colors ${
                          showGreenPaid
                            ? 'bg-emerald-50/90 hover:bg-emerald-100/60'
                            : isOverLimit
                              ? 'bg-rose-50/60'
                              : row.isDebtFreePoint
                                ? 'bg-emerald-50/40'
                                : 'hover:bg-slate-50/70'
                        }`}
                      >
                        {rowContent}
                      </div>
                    )}
                  </React.Fragment>
                );
              })}
            </div>

            {visibleRows.length > 5 && (
              <div className="border-t border-slate-100 bg-slate-50/60 px-3 py-1.5 flex items-center justify-between text-[11px]">
                <span className="text-slate-500 tabular-nums">
                  {visibleRows.length} {visibleRows.length === 1 ? 'date' : 'dates'} until debt-free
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

export interface DebitMiniCashflowInputRow {
  id: string;
  date: string;
  description: string;
  signedDelta: number;
  isFuture: boolean;
  isLoanInflow?: boolean;
  businessName?: string;
  isPaidInMainCashflow?: boolean;
  createdAt: number;
}

interface DebitCardMiniCashflowProps {
  cardName: string;
  rows: DebitMiniCashflowInputRow[];
  currentBalance: number;
  todayKey: string;
}

export const DebitCardMiniCashflow: React.FC<DebitCardMiniCashflowProps> = ({
  cardName,
  rows,
  currentBalance,
  todayKey,
}) => {
  const [selectedMonth, setSelectedMonth] = useState<string>('all');
  const [expanded, setExpanded] = useState(false);

  const chronological = useMemo(() => {
    return [...rows].sort((a, b) => {
      if (a.date !== b.date) return a.date.localeCompare(b.date);
      return a.createdAt - b.createdAt;
    });
  }, [rows]);

  const availableMonths = useMemo(() => {
    const set = new Set<string>();
    for (const row of chronological) {
      if (row.date.length >= 7) set.add(row.date.slice(0, 7));
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [chronological]);

  const effectiveMonth =
    selectedMonth !== 'all' && availableMonths.includes(selectedMonth)
      ? selectedMonth
      : 'all';

  const { visibleRows, openingBalance, totalInflow, totalOutflow, endingBalance } = useMemo(() => {
    const pastAndTodayNet = roundPeso(
      chronological
        .filter((r) => r.date <= todayKey)
        .reduce((sum, r) => sum + r.signedDelta, 0)
    );
    const rootOpening = roundPeso(currentBalance - pastAndTodayNet);

    let running = rootOpening;
    let carryOpening = rootOpening;
    let scopedInflow = 0;
    let scopedOutflow = 0;
    const computed: Array<DebitMiniCashflowInputRow & { runningBalance: number }> = [];

    for (const row of chronological) {
      const ym = row.date.slice(0, 7);
      const inScope = effectiveMonth === 'all' || ym === effectiveMonth;
      const beforeScope = effectiveMonth !== 'all' && ym < effectiveMonth;

      running = roundPeso(running + row.signedDelta);

      if (beforeScope) {
        carryOpening = running;
      }

      if (inScope) {
        if (row.signedDelta >= 0) {
          scopedInflow = roundPeso(scopedInflow + row.signedDelta);
        } else {
          scopedOutflow = roundPeso(scopedOutflow + Math.abs(row.signedDelta));
        }
        computed.push({
          ...row,
          runningBalance: running,
        });
      }
    }

    const endBal =
      computed.length > 0 ? computed[computed.length - 1].runningBalance : carryOpening;

    return {
      visibleRows: computed,
      openingBalance: carryOpening,
      totalInflow: scopedInflow,
      totalOutflow: scopedOutflow,
      endingBalance: endBal,
    };
  }, [chronological, currentBalance, todayKey, effectiveMonth]);

  const todayDividerIndex = useMemo(() => {
    if (visibleRows.length < 2) return -1;
    const idx = visibleRows.findIndex((r) => r.date >= todayKey);
    return idx > 0 ? idx : -1;
  }, [visibleRows, todayKey]);

  return (
    <section aria-label={`${cardName} mini cashflow`} className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2 px-1">
        <div className="flex items-center gap-2 min-w-0">
          <TableProperties className="w-4 h-4 text-[#0284C7] shrink-0" />
          <div className="min-w-0 flex items-baseline gap-1.5 flex-wrap">
            <h2 className="font-display text-sm sm:text-base font-bold text-slate-900 truncate">
              Card Mini Cashflow
            </h2>
            <span className="text-[11px] text-slate-500 whitespace-nowrap tabular-nums">
              {visibleRows.length} {visibleRows.length === 1 ? 'entry' : 'entries'}
            </span>
          </div>
        </div>

        {availableMonths.length > 1 && (
          <select
            aria-label="Filter debit mini cashflow by month"
            value={effectiveMonth}
            onChange={(e) => setSelectedMonth(e.target.value)}
            className="h-7 px-2 rounded-lg bg-white border border-slate-200/90 text-[11px] font-semibold text-slate-700 focus:outline-none focus:ring-2 focus:ring-[#31b5ff]/40 cursor-pointer max-w-[126px]"
          >
            <option value="all">All Months</option>
            {availableMonths.map((ym) => (
              <option key={ym} value={ym}>
                {formatMonthLabel(ym, true)}
              </option>
            ))}
          </select>
        )}
      </div>

      <div className="rounded-[24px] lg-card overflow-hidden">
        <div className="grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-white/60 border-b border-white/65 bg-white/35">
          <div className="px-3 py-2 min-w-0">
            <p className="text-[10px] font-medium text-slate-500 truncate">Opening</p>
            <p className="font-mono tabular-nums text-xs sm:text-sm font-bold text-slate-800 truncate">
              {formatPeso(openingBalance)}
            </p>
          </div>
          <div className="px-3 py-2 min-w-0">
            <p className="text-[10px] font-medium text-slate-500 truncate">Inflow</p>
            <p className="font-mono tabular-nums text-xs sm:text-sm font-bold text-emerald-600 truncate">
              {totalInflow > 0 ? `+${formatPeso(totalInflow)}` : formatPeso(0)}
            </p>
          </div>
          <div className="px-3 py-2 min-w-0">
            <p className="text-[10px] font-medium text-slate-500 truncate">Outflow</p>
            <p className="font-mono tabular-nums text-xs sm:text-sm font-bold text-[#ff0000] truncate">
              {totalOutflow > 0 ? `−${formatPeso(totalOutflow)}` : formatPeso(0)}
            </p>
          </div>
          <div className="px-3 py-2 min-w-0">
            <p className="text-[10px] font-medium text-slate-500 truncate">Ending Balance</p>
            <p
              className={`font-mono tabular-nums text-xs sm:text-sm font-bold truncate ${
                endingBalance < 0 ? 'text-[#ff0000]' : 'text-[#0284C7]'
              }`}
            >
              {formatPeso(endingBalance)}
            </p>
          </div>
        </div>

        {visibleRows.length === 0 ? (
          <div className="py-5 px-4 text-center">
            <p className="text-xs font-semibold text-slate-700">No cashflow entries yet</p>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Inflows and outflows on {cardName} will track running balance here.
            </p>
          </div>
        ) : (
          <>
            <div className="grid grid-cols-[62px_minmax(0,1fr)_82px_86px] sm:grid-cols-[72px_minmax(0,1fr)_96px_104px] gap-2 px-3 py-1.5 bg-slate-50/90 border-b border-slate-100 text-[10px] font-semibold text-slate-400">
              <span>Date</span>
              <span>Description</span>
              <span className="text-right">In / Out</span>
              <span className="text-right">Balance</span>
            </div>

            <div
              className={`divide-y divide-slate-100/90 ${
                expanded ? '' : 'max-h-[210px] overflow-y-auto overscroll-contain'
              }`}
            >
              {(effectiveMonth === 'all' || effectiveMonth === availableMonths[0]) && (
                <div className="grid grid-cols-[62px_minmax(0,1fr)_82px_86px] sm:grid-cols-[72px_minmax(0,1fr)_96px_104px] gap-2 items-center px-3 py-2 bg-slate-50/75">
                  <div className="min-w-0">
                    <p className="font-mono tabular-nums text-[11px] font-semibold leading-tight text-slate-500 whitespace-nowrap">
                      Start
                    </p>
                  </div>
                  <div className="min-w-0">
                    <p className="text-[11.5px] font-semibold text-slate-700 truncate leading-tight">
                      Initial Balance
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="font-mono tabular-nums text-[11.5px] text-slate-400">—</p>
                  </div>
                  <div className="text-right">
                    <p
                      className={`font-mono tabular-nums text-[11.5px] font-bold whitespace-nowrap ${
                        openingBalance < 0 ? 'text-[#ff0000]' : 'text-slate-800'
                      }`}
                    >
                      {formatPeso(openingBalance)}
                    </p>
                  </div>
                </div>
              )}
              {visibleRows.map((row, idx) => {
                const isToday = row.date === todayKey;
                const isPositive = row.signedDelta >= 0;
                const showGreenPaid = row.isPaidInMainCashflow === true;
                return (
                  <React.Fragment key={row.id}>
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
                      className={`grid grid-cols-[62px_minmax(0,1fr)_82px_86px] sm:grid-cols-[72px_minmax(0,1fr)_96px_104px] gap-2 items-center px-3 py-2 transition-colors ${
                        showGreenPaid
                          ? 'bg-emerald-50/90 hover:bg-emerald-100/60'
                          : 'hover:bg-slate-50/70'
                      }`}
                    >
                      <div className="min-w-0">
                        <p
                          className={`font-mono tabular-nums text-[11px] font-semibold leading-tight whitespace-nowrap ${
                            isToday
                              ? 'text-[#0284C7]'
                              : row.isFuture
                                ? 'text-slate-500'
                                : 'text-slate-700'
                          }`}
                        >
                          {formatShortDueDate(row.date)}
                        </p>
                        <p className="font-mono tabular-nums text-[9.5px] text-slate-400 leading-tight">
                          {row.date.slice(0, 4)}
                        </p>
                      </div>

                      <div className="flex items-center gap-1 min-w-0">
                        <p className="text-[11.5px] font-semibold text-slate-800 truncate leading-tight">
                          {row.description}
                        </p>
                        {showGreenPaid && (
                          <span
                            className="inline-flex items-center gap-0.5 px-1 py-0.5 rounded border bg-emerald-100 border-emerald-300/90 text-emerald-700 text-[8.5px] font-bold leading-none shrink-0 select-none whitespace-nowrap"
                            title="Already paid in main Cashflow"
                          >
                            <Check className="w-2 h-2 shrink-0" strokeWidth={3} />
                            <span>Paid</span>
                          </span>
                        )}
                        {row.isLoanInflow && (
                          <span className="px-1 py-0.5 rounded border bg-[#fae6ff] border-[#d89ce8] text-[#7e22ce] text-[8.5px] font-bold leading-none shrink-0 select-none">
                            loan
                          </span>
                        )}
                        {row.businessName && (
                          <span className="px-1 py-0.5 rounded border bg-[#FFF3B0] border-[#EED268] text-[#6B4E00] text-[8.5px] font-bold leading-none shrink-0 select-none whitespace-nowrap">
                            {row.businessName}
                          </span>
                        )}
                      </div>

                      <div className="text-right">
                        <p
                          className={`font-mono tabular-nums text-[11.5px] font-bold whitespace-nowrap ${
                            showGreenPaid
                              ? 'text-emerald-700'
                              : isPositive
                                ? 'text-emerald-600'
                                : 'text-[#ff0000]'
                          }`}
                        >
                          {isPositive ? '+' : '−'}
                          {formatPeso(Math.abs(row.signedDelta))}
                        </p>
                      </div>

                      <div className="text-right">
                        <p
                          className={`font-mono tabular-nums text-[11.5px] font-semibold whitespace-nowrap ${
                            row.runningBalance < 0 ? 'text-[#ff0000]' : 'text-slate-800'
                          }`}
                        >
                          {formatPeso(row.runningBalance)}
                        </p>
                      </div>
                    </div>
                  </React.Fragment>
                );
              })}
            </div>

            {visibleRows.length > 5 && (
              <div className="border-t border-slate-100 bg-slate-50/60 px-3 py-1.5 flex items-center justify-between text-[11px]">
                <span className="text-slate-500 tabular-nums">
                  {visibleRows.length} {visibleRows.length === 1 ? 'row' : 'rows'}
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
