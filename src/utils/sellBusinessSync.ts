import {
  FinanceBankTransaction,
  LedgerState,
  SellBusinessBatch,
  SellBusinessItem,
  SellBusinessRecord,
  Transaction,
} from '../types/ledger';
import { computeCreditCardChargeDueDate } from './cardManagement';
import { compareMonths, minMonth } from './date';

function roundPeso(val: number): number {
  return Math.round(val * 100) / 100;
}

export interface SellItemMetrics {
  retailTotal: number;
  sellingTotal: number;
  unitProfit: number;
  profitTotal: number;
}

export function computeSellItemMetrics(item: SellBusinessItem): SellItemMetrics {
  const qty = Math.max(1, Math.round(Number(item.quantity) || 1));
  const retail = Math.max(0, Number(item.retailPrice) || 0);
  const selling = Math.max(0, Number(item.sellingPrice) || 0);
  const retailTotal = roundPeso(retail * qty);
  const sellingTotal = roundPeso(selling * qty);
  const unitProfit = roundPeso(selling - retail);
  const profitTotal = roundPeso(sellingTotal - retailTotal);

  return {
    retailTotal,
    sellingTotal,
    unitProfit,
    profitTotal,
  };
}

export interface SellBatchMetrics {
  itemsRetailSubtotal: number;
  shippingFee: number;
  totalCost: number;
  totalSellingValue: number;
  grossItemProfit: number;
  netProfit: number;
  totalUnits: number;
  itemCount: number;
}

export function computeSellBatchMetrics(batch: SellBusinessBatch): SellBatchMetrics {
  let itemsRetailSubtotal = 0;
  let totalSellingValue = 0;
  let totalUnits = 0;

  for (const item of batch.items) {
    const m = computeSellItemMetrics(item);
    itemsRetailSubtotal = roundPeso(itemsRetailSubtotal + m.retailTotal);
    totalSellingValue = roundPeso(totalSellingValue + m.sellingTotal);
    totalUnits += Math.max(1, Math.round(Number(item.quantity) || 1));
  }

  const shippingFee = roundPeso(Math.max(0, Number(batch.shippingFee) || 0));
  const totalCost = roundPeso(itemsRetailSubtotal + shippingFee);
  const grossItemProfit = roundPeso(totalSellingValue - itemsRetailSubtotal);
  const netProfit = roundPeso(totalSellingValue - totalCost);

  return {
    itemsRetailSubtotal,
    shippingFee,
    totalCost,
    totalSellingValue,
    grossItemProfit,
    netProfit,
    totalUnits,
    itemCount: batch.items.length,
  };
}

export interface SellBusinessSummaryMetrics {
  totalCapitalCost: number;
  totalShippingFees: number;
  totalFutureRevenue: number;
  totalFutureProfit: number;
  totalUnits: number;
  batchCount: number;
  itemCount: number;
}

export function computeSellBusinessMetrics(
  business: SellBusinessRecord
): SellBusinessSummaryMetrics {
  let totalCapitalCost = 0;
  let totalShippingFees = 0;
  let totalFutureRevenue = 0;
  let totalFutureProfit = 0;
  let totalUnits = 0;
  let itemCount = 0;

  for (const batch of business.batches) {
    const bm = computeSellBatchMetrics(batch);
    totalCapitalCost = roundPeso(totalCapitalCost + bm.totalCost);
    totalShippingFees = roundPeso(totalShippingFees + bm.shippingFee);
    totalFutureRevenue = roundPeso(totalFutureRevenue + bm.totalSellingValue);
    totalFutureProfit = roundPeso(totalFutureProfit + bm.netProfit);
    totalUnits += bm.totalUnits;
    itemCount += bm.itemCount;
  }

  return {
    totalCapitalCost,
    totalShippingFees,
    totalFutureRevenue,
    totalFutureProfit,
    totalUnits,
    batchCount: business.batches.length,
    itemCount,
  };
}

/**
 * Computes combined net profit for a Sell Business:
 * realized profit on sold items + projected profit on remaining unsold items - shipping fees.
 * Never double-counts sold units, and automatically reflects custom Sell Now prices.
 */
export function computeSellBusinessCombinedProfit(business: SellBusinessRecord): number {
  const sales = business.sales ?? [];
  const soldQtyByKey = new Map<string, number>();
  let realizedSalesProfit = 0;

  for (const s of sales) {
    const qty = Math.max(1, Math.round(Number(s.quantity) || 1));
    const key = `${s.batchId}::${s.itemId}`;
    soldQtyByKey.set(key, (soldQtyByKey.get(key) ?? 0) + qty);
    const saleRevenue = Number(s.amount) || 0;
    const saleCapital = roundPeso((Number(s.unitRetailPrice) || 0) * qty);
    realizedSalesProfit = roundPeso(realizedSalesProfit + (saleRevenue - saleCapital));
  }

  let unsoldProjectedProfit = 0;
  let totalShippingFees = 0;

  for (const batch of business.batches) {
    totalShippingFees = roundPeso(totalShippingFees + Math.max(0, Number(batch.shippingFee) || 0));
    for (const item of batch.items) {
      const totalQty = Math.max(1, Math.round(Number(item.quantity) || 1));
      const soldQty = soldQtyByKey.get(`${batch.id}::${item.id}`) ?? 0;
      const unsoldQty = Math.max(0, totalQty - soldQty);
      if (unsoldQty > 0) {
        const unitMargin = roundPeso(
          Math.max(0, Number(item.sellingPrice) || 0) - Math.max(0, Number(item.retailPrice) || 0)
        );
        unsoldProjectedProfit = roundPeso(unsoldProjectedProfit + unitMargin * unsoldQty);
      }
    }
  }

  return roundPeso(realizedSalesProfit + unsoldProjectedProfit - totalShippingFees);
}

/**
 * Pure, deterministic sync engine for Sell Business batches:
 * - Each batch (1 "Buy Items" transaction, even with multiple items + shipping fee)
 *   creates exactly 1 Credit Card charge (NOT a Cash Loan!) in Finance (`financeTransactions`)
 *   and 1 due-date outflow in main Cashflow (`transactions`).
 * - Leaves Loan Business (`businessLoanId`) and personal transactions completely untouched.
 * - Preserves user-edited status, dragged date, hearted, and hidden flags on existing synced rows.
 */
export function syncSellBusinesses(state: LedgerState, todayKey: string): LedgerState {
  const sellBusinesses = state.sellBusinesses ?? [];
  const cards = state.cards ?? [];
  const creditCardMap = new Map(cards.filter((c) => c.kind === 'credit').map((c) => [c.id, c]));

  const prevTransactions = state.transactions ?? [];
  const prevFinanceTransactions = state.financeTransactions ?? [];

  const prevTxById = new Map<string, Transaction>();
  for (const tx of prevTransactions) {
    if (tx.sellBusinessId || tx.sellBatchId) {
      prevTxById.set(tx.id, tx);
    }
  }
  const prevFinById = new Map<string, FinanceBankTransaction>();
  for (const ft of prevFinanceTransactions) {
    if (ft.sellBusinessId || ft.sellBatchId) {
      prevFinById.set(ft.id, ft);
    }
  }

  const nonSellTxs = prevTransactions.filter((tx) => !tx.sellBusinessId && !tx.sellBatchId);
  const nonSellFinTxs = prevFinanceTransactions.filter(
    (ft) => !ft.sellBusinessId && !ft.sellBatchId
  );

  if (sellBusinesses.length === 0) {
    return {
      ...state,
      transactions: nonSellTxs,
      financeTransactions: nonSellFinTxs,
    };
  }

  const generatedCashflowTxs: Transaction[] = [];
  const generatedFinanceTxs: FinanceBankTransaction[] = [];

  for (const biz of sellBusinesses) {
    for (const batch of biz.batches) {
      const card = creditCardMap.get(batch.cardId);
      if (!card) continue;

      const metrics = computeSellBatchMetrics(batch);
      if (metrics.totalCost <= 0) continue;

      const finId = `sb_fin_${batch.id}`;
      const cashflowTxId = `sb_cf_${batch.id}`;

      const prevOut = prevTxById.get(cashflowTxId);
      const prevFin = prevFinById.get(finId);

      const computedDueDate = computeCreditCardChargeDueDate(card, batch.purchaseDate);
      const effectiveDueDate =
        prevFin?.date === batch.purchaseDate && prevOut?.date
          ? prevOut.date
          : computedDueDate;

      const itemNamesPreview = batch.items
        .slice(0, 2)
        .map((i) => (i.quantity > 1 ? `${i.name} ×${i.quantity}` : i.name))
        .join(', ');
      const extraCount = batch.items.length > 2 ? ` +${batch.items.length - 2} more` : '';
      const batchSummary = itemNamesPreview
        ? `${biz.name} · Batch #${batch.batchNumber} (${itemNamesPreview}${extraCount})`
        : `${biz.name} · Batch #${batch.batchNumber}`;

      // 1. Finance Credit Card Charge (Credit purchase, NOT a cash loan)
      const finEntry: FinanceBankTransaction = {
        id: finId,
        bankAppId: card.id,
        date: batch.purchaseDate,
        dueDate: effectiveDueDate,
        type: 'outflow',
        category: 'Card Charge',
        amount: metrics.totalCost,
        delta: -metrics.totalCost,
        note: batchSummary.slice(0, 300),
        principalAmount: metrics.totalCost,
        installmentTerms: 1,
        installmentIndex: 1,
        linkedCashflowTxId: cashflowTxId,
        sellBusinessId: biz.id,
        sellBatchId: batch.id,
        ...(prevFin?.hidden ? { hidden: true } : {}),
        createdAt: batch.createdAt,
      };
      generatedFinanceTxs.push(finEntry);

      // 2. Main Cashflow Due-Date Outflow (Credit charge, NOT a cash loan)
      const cashflowEntry: Transaction = {
        id: cashflowTxId,
        date: effectiveDueDate,
        description: `${biz.name} · Batch #${batch.batchNumber} · ${card.name}`.slice(0, 300),
        type: 'outflow',
        amount: metrics.totalCost,
        status: prevOut?.status ?? (effectiveDueDate <= todayKey ? 'confirmed' : 'pending'),
        createdAt: prevOut?.createdAt ?? batch.createdAt,
        cardId: card.id,
        linkedFinanceTxId: finId,
        sellBusinessId: biz.id,
        sellBatchId: batch.id,
        ...(prevOut?.hearted ? { hearted: true } : {}),
        ...(prevOut?.hidden || prevFin?.hidden ? { hidden: true } : {}),
      };
      generatedCashflowTxs.push(cashflowEntry);
    }
  }

  const nextTransactions = [...nonSellTxs, ...generatedCashflowTxs];
  const nextFinanceTransactions = [...generatedFinanceTxs, ...nonSellFinTxs];

  let nextRootMonth = state.rootMonth;
  if (generatedCashflowTxs.length > 0) {
    const months = generatedCashflowTxs.map((t) => t.date.slice(0, 7));
    if (nextRootMonth) {
      const earliest = minMonth(months);
      if (compareMonths(earliest, nextRootMonth) < 0) {
        nextRootMonth = earliest;
      }
    } else {
      nextRootMonth = minMonth(months);
    }
  }

  return {
    ...state,
    rootMonth: nextRootMonth,
    transactions: nextTransactions,
    financeTransactions: nextFinanceTransactions,
  };
}
