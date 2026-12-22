import React, { useMemo } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Briefcase,
  CalendarClock,
  CheckCircle2,
  Clock3,
  Maximize2,
  Minimize2,
  ReceiptText,
  ShoppingBag,
  ShoppingCart,
  Store,
} from 'lucide-react';
import {
  BusinessLoanRecord,
  SellBusinessRecord,
  Transaction,
  UserApp,
  UserCard,
  UserFriend,
} from '../types/ledger';
import { computeBusinessLoanSchedule, resolveFundingSource } from '../utils/businessLoanSync';
import { computeCreditCardChargeDueDate } from '../utils/cardManagement';
import { isMainCashflowTransactionPaid } from '../utils/cardPaidStatus';
import { formatPeso } from '../utils/currency';
import { formatShortDueDate } from '../utils/paymentPriority';
import { computeSellBatchMetrics } from '../utils/sellBusinessSync';

interface BusinessTransactionsSheetProps {
  businessLoans: BusinessLoanRecord[];
  sellBusinesses: SellBusinessRecord[];
  cards: UserCard[];
  apps: UserApp[];
  friends: UserFriend[];
  transactions: Transaction[];
  todayKey: string;
  hiddenIds: Set<string>;
  isMinimized: boolean;
  onToggleMinimize: () => void;
}

interface HappeningTxRow {
  id: string;
  date: string;
  businessType: 'loan' | 'sell';
  kind: 'loan_disbursement' | 'sell_buy_batch' | 'sell_sale';
  title: string;
  businessLabel: string;
  subtitle: string;
  amount: number;
  direction: 'inflow' | 'outflow' | 'neutral';
  createdAt: number;
}

interface DueDateTxRow {
  id: string;
  date: string;
  businessType: 'loan' | 'sell';
  kind: 'loan_collection' | 'loan_due' | 'sell_card_due';
  title: string;
  businessLabel: string;
  subtitle: string;
  amount: number;
  direction: 'inflow' | 'outflow';
  isPaid: boolean;
  createdAt: number;
}

export const BusinessTransactionsSheet: React.FC<BusinessTransactionsSheetProps> = ({
  businessLoans,
  sellBusinesses,
  cards,
  apps,
  friends,
  transactions,
  todayKey,
  hiddenIds,
  isMinimized,
  onToggleMinimize,
}) => {
  const cardMap = useMemo(() => new Map(cards.map((c) => [c.id, c])), [cards]);
  const friendMap = useMemo(() => new Map(friends.map((f) => [f.id, f])), [friends]);
  const txById = useMemo(() => new Map(transactions.map((t) => [t.id, t])), [transactions]);

  const { happeningRows, dueDateRows } = useMemo(() => {
    const happenings: HappeningTxRow[] = [];
    const dueDates: DueDateTxRow[] = [];

    // 1. Loan Business: Happening disbursements + Borrower collection & Card/App due dates
    for (const loan of businessLoans) {
      const source = resolveFundingSource(loan.fundingSourceKind, loan.fundingSourceId, cards, apps);
      const sourceName =
        source?.kind === 'card'
          ? source.card.name
          : source?.kind === 'app'
            ? source.app.name
            : loan.fundingSourceKind === 'card'
              ? 'Credit Card'
              : 'Loan App';
      const borrowerName = friendMap.get(loan.borrowerFriendId)?.name ?? 'Borrower';

      happenings.push({
        id: `hap_loan_${loan.id}`,
        date: loan.happeningDate,
        businessType: 'loan',
        kind: 'loan_disbursement',
        title: loan.name,
        businessLabel: 'Loan Business',
        subtitle: `Borrower: ${borrowerName} · ${sourceName} · ${loan.terms} ${
          loan.terms === 1 ? 'term' : 'terms'
        }`,
        amount: loan.principalAmount,
        direction: 'outflow',
        createdAt: loan.createdAt,
      });

      const schedule = computeBusinessLoanSchedule({
        principalAmount: loan.principalAmount,
        happeningDate: loan.happeningDate,
        cardInterestPct: loan.cardInterestPct,
        profitInterestPct: loan.profitInterestPct,
        terms: loan.terms,
        source,
      });

      for (const item of schedule.items) {
        const termSuffix = schedule.terms > 1 ? ` (${item.termIndex}/${schedule.terms})` : '';

        // Borrower Collection Due Date (Inflow)
        const cfIn = txById.get(`bl_cf_in_${loan.id}_${item.termIndex}`);
        const inDate = cfIn?.date ?? item.borrowerPayDate;
        const inPaid = cfIn
          ? !cfIn.hidden &&
            !hiddenIds.has(cfIn.id) &&
            cfIn.status !== 'missed' &&
            (cfIn.status === 'confirmed' || cfIn.date <= todayKey)
          : inDate <= todayKey;

        dueDates.push({
          id: `due_loan_in_${loan.id}_${item.termIndex}`,
          date: inDate,
          businessType: 'loan',
          kind: 'loan_collection',
          title: `${loan.name}${termSuffix}`,
          businessLabel: 'Loan Business',
          subtitle: `Borrower collection · ${borrowerName}`,
          amount: item.inflowAmount,
          direction: 'inflow',
          isPaid: inPaid,
          createdAt: loan.createdAt + item.termIndex,
        });

        // Card / Loan App Due Date (Outflow)
        const cfOut = txById.get(`bl_cf_out_${loan.id}_${item.termIndex}`);
        const outDate = cfOut?.date ?? item.dueDate;
        const outPaid = cfOut
          ? isMainCashflowTransactionPaid(cfOut, todayKey, hiddenIds)
          : outDate <= todayKey;

        dueDates.push({
          id: `due_loan_out_${loan.id}_${item.termIndex}`,
          date: outDate,
          businessType: 'loan',
          kind: 'loan_due',
          title: `${loan.name}${termSuffix}`,
          businessLabel: 'Loan Business',
          subtitle: `${sourceName} due date`,
          amount: item.outflowAmount,
          direction: 'outflow',
          isPaid: outPaid,
          createdAt: loan.createdAt + item.termIndex + 0.5,
        });
      }
    }

    // 2. Sell Business: Happening Buy Items batches + Happening Sales + Credit Card due dates
    for (const biz of sellBusinesses) {
      for (const batch of biz.batches) {
        const card = cardMap.get(batch.cardId);
        const cardName = card?.name ?? 'Credit Card';
        const metrics = computeSellBatchMetrics(batch);

        happenings.push({
          id: `hap_sell_batch_${batch.id}`,
          date: batch.purchaseDate,
          businessType: 'sell',
          kind: 'sell_buy_batch',
          title: `Batch #${batch.batchNumber} · Buy Items`,
          businessLabel: biz.name,
          subtitle: `${metrics.itemCount} ${metrics.itemCount === 1 ? 'item' : 'items'} (${
            metrics.totalUnits
          } pcs) · ${cardName}${metrics.shippingFee > 0 ? ` · Ship ${formatPeso(metrics.shippingFee)}` : ''}`,
          amount: metrics.totalCost,
          direction: 'outflow',
          createdAt: batch.createdAt,
        });

        const cfOut = txById.get(`sb_cf_${batch.id}`);
        const dueDate =
          cfOut?.date ??
          (card ? computeCreditCardChargeDueDate(card, batch.purchaseDate) : batch.purchaseDate);
        const isPaid = cfOut
          ? isMainCashflowTransactionPaid(cfOut, todayKey, hiddenIds)
          : dueDate <= todayKey;

        dueDates.push({
          id: `due_sell_batch_${batch.id}`,
          date: dueDate,
          businessType: 'sell',
          kind: 'sell_card_due',
          title: `Batch #${batch.batchNumber} · ${cardName}`,
          businessLabel: biz.name,
          subtitle: `Credit card due date · ${metrics.itemCount} ${
            metrics.itemCount === 1 ? 'item' : 'items'
          }`,
          amount: metrics.totalCost,
          direction: 'outflow',
          isPaid,
          createdAt: batch.createdAt,
        });
      }

      for (const sale of biz.sales ?? []) {
        const buyerName = friendMap.get(sale.buyerFriendId)?.name ?? sale.buyerName;
        happenings.push({
          id: `hap_sell_sale_${sale.id}`,
          date: sale.date,
          businessType: 'sell',
          kind: 'sell_sale',
          title: `${sale.itemName}${sale.quantity > 1 ? ` ×${sale.quantity}` : ''}`,
          businessLabel: biz.name,
          subtitle: `Sold to ${buyerName}`,
          amount: sale.amount,
          direction: 'inflow',
          createdAt: sale.createdAt,
        });
      }
    }

    // Sort Happening Transactions newest date first
    happenings.sort((a, b) =>
      a.date !== b.date ? b.date.localeCompare(a.date) : b.createdAt - a.createdAt
    );

    // Sort Due Date Transactions chronologically (nearest / earliest due date first)
    dueDates.sort((a, b) =>
      a.date !== b.date ? a.date.localeCompare(b.date) : a.createdAt - b.createdAt
    );

    return { happeningRows: happenings, dueDateRows: dueDates };
  }, [businessLoans, sellBusinesses, cards, apps, cardMap, friendMap, txById, todayKey, hiddenIds]);

  const totalCount = happeningRows.length + dueDateRows.length;

  // Minimized 1-box simplified butter-yellow sheet
  if (isMinimized) {
    return (
      <div
        role="button"
        tabIndex={0}
        onClick={onToggleMinimize}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onToggleMinimize();
          }
        }}
        aria-label="Expand Business Transactions sheet"
        className="w-full rounded-[24px] bg-gradient-to-br from-[#FFFDF2] via-[#FFF8D8] to-[#FEF2BC] border border-[#F2DC86] shadow-[0_10px_24px_-10px_rgba(161,122,12,0.14)] px-4 sm:px-5 py-3.5 sm:py-4 flex items-center justify-between gap-3 cursor-pointer hover:brightness-[0.99] transition-all group"
      >
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-2xl bg-white/85 border border-[#F2DC86] text-[#A16207] flex items-center justify-center shrink-0">
            <ReceiptText className="w-5 h-5" strokeWidth={2} />
          </div>
          <div className="min-w-0">
            <h2 className="font-editorial text-[19px] sm:text-[21px] leading-tight text-[#18181B] truncate">
              Business Transactions
            </h2>
            <p className="text-xs text-[#715B1C] truncate">
              {happeningRows.length} happening · {dueDateRows.length} due dates
            </p>
          </div>
        </div>

        <span
          title="Expand Business Transactions"
          className="w-9 h-9 rounded-xl bg-white/80 border border-[#F2DC86] text-[#85671B] group-hover:text-[#18181B] flex items-center justify-center shrink-0 transition-colors"
        >
          <Maximize2 className="w-4 h-4" />
        </span>
      </div>
    );
  }

  return (
    <section
      aria-label="Business transactions ledger"
      className="rounded-[28px] bg-gradient-to-br from-[#FFFDF2] via-[#FFF8D8] to-[#FEF2BC] border border-[#F2DC86] shadow-[0_12px_30px_-10px_rgba(161,122,12,0.14),0_2px_6px_-1px_rgba(161,122,12,0.06)] p-4 sm:p-5 space-y-4"
    >
      {/* Sheet Header */}
      <div className="flex items-start justify-between gap-3 px-0.5">
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-10 h-10 rounded-2xl bg-white/85 border border-[#F2DC86] text-[#A16207] flex items-center justify-center shrink-0 mt-0.5">
            <ReceiptText className="w-5 h-5" strokeWidth={2} />
          </div>
          <div className="min-w-0">
            <div className="flex items-baseline gap-2 flex-wrap">
              <h2 className="font-editorial text-[21px] sm:text-[24px] leading-tight text-[#18181B]">
                Business Transactions
              </h2>
              <span className="text-xs font-mono tabular-nums font-semibold text-[#85671B]">
                {totalCount} {totalCount === 1 ? 'entry' : 'entries'}
              </span>
            </div>
            <p className="text-xs text-[#715B1C] mt-0.5">
              All business records separated into happening transactions and scheduled due dates.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onToggleMinimize}
          title="Minimize Business Transactions"
          aria-label="Minimize Business Transactions"
          className="w-9 h-9 rounded-xl bg-white/80 hover:bg-white border border-[#F2DC86] text-[#85671B] hover:text-[#18181B] flex items-center justify-center shrink-0 cursor-pointer transition-colors"
        >
          <Minimize2 className="w-4 h-4" />
        </button>
      </div>

      {/* Separated Two-Panel List: Happening Transactions & Due Date Transactions */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
        {/* PANEL 1: HAPPENING TRANSACTIONS */}
        <div className="rounded-2xl bg-white/85 border border-[#F2DC86]/90 overflow-hidden flex flex-col">
          <div className="px-4 py-3 bg-[#FFFBEB]/90 border-b border-[#F2DC86]/75 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <Clock3 className="w-4 h-4 text-[#A16207] shrink-0" />
              <h3 className="font-display text-sm font-bold text-[#18181B] truncate">
                Happening Transactions
              </h3>
            </div>
            <span className="font-mono tabular-nums text-[11px] font-bold text-[#85671B] bg-[#FEF3BE] border border-[#F2DC86] px-2 py-0.5 rounded-lg shrink-0">
              {happeningRows.length}
            </span>
          </div>

          {happeningRows.length === 0 ? (
            <div className="px-4 py-8 text-center text-xs text-slate-500">
              No happening business transactions yet.
            </div>
          ) : (
            <div className="divide-y divide-amber-100/90 max-h-[420px] overflow-y-auto">
              {happeningRows.map((row) => (
                <div
                  key={row.id}
                  className="px-4 py-3 flex items-start justify-between gap-3 hover:bg-[#FFFDF4] transition-colors"
                >
                  <div className="flex items-start gap-2.5 min-w-0">
                    <span
                      className={`w-8 h-8 rounded-xl border flex items-center justify-center shrink-0 mt-0.5 ${
                        row.kind === 'loan_disbursement'
                          ? 'bg-[#E0F4FF] border-[#31b5ff]/35 text-[#0284C7]'
                          : row.kind === 'sell_sale'
                            ? 'bg-[#E6FAEE] border-[#86EFAC] text-[#15803D]'
                            : 'bg-[#FFF6D1] border-[#F2DC86] text-[#A16207]'
                      }`}
                    >
                      {row.kind === 'loan_disbursement' ? (
                        <Briefcase className="w-4 h-4" />
                      ) : row.kind === 'sell_sale' ? (
                        <ShoppingCart className="w-4 h-4" />
                      ) : (
                        <ShoppingBag className="w-4 h-4" />
                      )}
                    </span>

                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <p className="text-xs sm:text-[13px] font-bold text-slate-900 truncate">
                          {row.title}
                        </p>
                        <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-[#FEF3BE] text-[#85671B] shrink-0">
                          {row.businessLabel}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-500 truncate mt-0.5">{row.subtitle}</p>
                      <p className="text-[10.5px] font-mono tabular-nums text-slate-400 mt-0.5">
                        {formatShortDueDate(row.date)}
                      </p>
                    </div>
                  </div>

                  <div className="text-right font-mono tabular-nums shrink-0">
                    <p
                      className={`text-xs sm:text-sm font-bold ${
                        row.direction === 'inflow' ? 'text-[#16A34A]' : 'text-slate-900'
                      }`}
                    >
                      {row.direction === 'inflow' ? '+' : '−'}
                      {formatPeso(row.amount)}
                    </p>
                    <p className="text-[10px] text-slate-400">
                      {row.kind === 'loan_disbursement'
                        ? 'Lent'
                        : row.kind === 'sell_sale'
                          ? 'Sale'
                          : 'Bought'}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* PANEL 2: DUE DATE TRANSACTIONS */}
        <div className="rounded-2xl bg-white/85 border border-[#F2DC86]/90 overflow-hidden flex flex-col">
          <div className="px-4 py-3 bg-[#FFFBEB]/90 border-b border-[#F2DC86]/75 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <CalendarClock className="w-4 h-4 text-[#A16207] shrink-0" />
              <h3 className="font-display text-sm font-bold text-[#18181B] truncate">
                Due Date Transactions
              </h3>
            </div>
            <span className="font-mono tabular-nums text-[11px] font-bold text-[#85671B] bg-[#FEF3BE] border border-[#F2DC86] px-2 py-0.5 rounded-lg shrink-0">
              {dueDateRows.length}
            </span>
          </div>

          {dueDateRows.length === 0 ? (
            <div className="px-4 py-8 text-center text-xs text-slate-500">
              No scheduled business due dates yet.
            </div>
          ) : (
            <div className="divide-y divide-amber-100/90 max-h-[420px] overflow-y-auto">
              {dueDateRows.map((row) => (
                <div
                  key={row.id}
                  className={`px-4 py-3 flex items-start justify-between gap-3 transition-colors ${
                    row.isPaid ? 'bg-[#F0FDF4]/60 hover:bg-[#ECFDF5]/80' : 'hover:bg-[#FFFDF4]'
                  }`}
                >
                  <div className="flex items-start gap-2.5 min-w-0">
                    <span
                      className={`w-8 h-8 rounded-xl border flex items-center justify-center shrink-0 mt-0.5 ${
                        row.direction === 'inflow'
                          ? 'bg-[#E0F4FF] border-[#31b5ff]/35 text-[#0284C7]'
                          : row.businessType === 'sell'
                            ? 'bg-[#FFF6D1] border-[#F2DC86] text-[#A16207]'
                            : 'bg-rose-50 border-rose-200 text-[#ff0000]'
                      }`}
                    >
                      {row.direction === 'inflow' ? (
                        <ArrowDownLeft className="w-4 h-4" />
                      ) : row.businessType === 'sell' ? (
                        <Store className="w-4 h-4" />
                      ) : (
                        <ArrowUpRight className="w-4 h-4" />
                      )}
                    </span>

                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <p className="text-xs sm:text-[13px] font-bold text-slate-900 truncate">
                          {row.title}
                        </p>
                        <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-[#FEF3BE] text-[#85671B] shrink-0">
                          {row.businessLabel}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-500 truncate mt-0.5">{row.subtitle}</p>
                      <div className="flex items-center gap-2 mt-0.5">
                        <span className="text-[10.5px] font-mono tabular-nums text-slate-500 font-semibold">
                          Due {formatShortDueDate(row.date)}
                        </span>
                        {row.isPaid && (
                          <span className="inline-flex items-center gap-0.5 text-[10px] font-bold text-[#15803D]">
                            <CheckCircle2 className="w-3 h-3" />
                            Paid
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="text-right font-mono tabular-nums shrink-0">
                    <p
                      className={`text-xs sm:text-sm font-bold ${
                        row.direction === 'inflow' ? 'text-[#0284C7]' : 'text-[#ff0000]'
                      }`}
                    >
                      {row.direction === 'inflow' ? '+' : '−'}
                      {formatPeso(row.amount)}
                    </p>
                    <p className="text-[10px] text-slate-400">
                      {row.direction === 'inflow' ? 'Collection' : 'Due'}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  );
};
