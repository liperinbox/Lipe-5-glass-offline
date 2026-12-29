import {
  FinanceBankTransaction,
  LedgerState,
  SellBusinessBatch,
  SellBusinessCatalogItem,
  SellBusinessItem,
  SellBusinessRecord,
  Transaction,
} from '../types/ledger';
import { computeCreditCardChargeDueDate } from './cardManagement';
import { compareMonths, minMonth } from './date';
import { createTransactionId } from './parser';

function roundPeso(val: number): number {
  return Math.round(val * 100) / 100;
}

export const MAX_SELL_CATALOG_ITEMS = 500;

export function sanitizeVolumeMl(raw: unknown): number | undefined {
  if (raw === null || raw === undefined || raw === '') return undefined;
  const num = Number(raw);
  if (!Number.isFinite(num) || num <= 0) return undefined;
  const clamped = Math.min(100000, num);
  return Math.round(clamped * 100) / 100;
}

export function formatVolumeMl(volumeMl?: number): string {
  const clean = sanitizeVolumeMl(volumeMl);
  if (clean === undefined) return '';
  return `${clean} ml`;
}

export function formatSellItemSpec(brand?: string, volumeMl?: number): string {
  const parts: string[] = [];
  const trimmedBrand = typeof brand === 'string' ? brand.trim() : '';
  if (trimmedBrand) parts.push(trimmedBrand);
  const volText = formatVolumeMl(volumeMl);
  if (volText) parts.push(volText);
  return parts.join(' · ');
}

export function normalizeSellCatalogKey(
  name: string,
  brand?: string,
  volumeMl?: number
): string {
  const normName = name.trim().toLowerCase().replace(/\s+/g, ' ');
  const normBrand = (brand ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
  const cleanVol = sanitizeVolumeMl(volumeMl);
  return `${normName}|${normBrand}|${cleanVol !== undefined ? cleanVol : ''}`;
}

function resolveUniqueCatalogId(
  preferredId: string | undefined,
  usedIds: Set<string>
): string {
  const clean = typeof preferredId === 'string' ? preferredId.trim() : '';
  if (clean && !usedIds.has(clean)) {
    usedIds.add(clean);
    return clean;
  }
  let generated = `cat_${createTransactionId()}`;
  while (usedIds.has(generated)) {
    generated = `cat_${createTransactionId()}`;
  }
  usedIds.add(generated);
  return generated;
}

/**
 * Merges persisted `business.catalog` entries with all historical items in `business.batches`,
 * deduplicated by normalized (name, brand, volumeMl), keeping the newest entry for each item
 * and guaranteeing unique IDs across distinct catalog entries.
 */
export function mergeSellBusinessCatalog(
  existingCatalog: SellBusinessCatalogItem[] | undefined,
  batches: SellBusinessBatch[]
): SellBusinessCatalogItem[] {
  const byKey = new Map<string, SellBusinessCatalogItem>();
  const usedIds = new Set<string>();

  const consider = (entry: SellBusinessCatalogItem) => {
    const trimmedName = entry.name.trim();
    if (!trimmedName) return;
    const trimmedBrand = entry.brand?.trim() || undefined;
    const cleanVol = sanitizeVolumeMl(entry.volumeMl);
    const key = normalizeSellCatalogKey(trimmedName, trimmedBrand, cleanVol);
    const prev = byKey.get(key);
    if (!prev || entry.updatedAt >= prev.updatedAt) {
      const id = prev ? prev.id : resolveUniqueCatalogId(entry.id, usedIds);
      byKey.set(key, {
        id,
        name: trimmedName.slice(0, 120),
        ...(trimmedBrand ? { brand: trimmedBrand.slice(0, 80) } : {}),
        ...(cleanVol !== undefined ? { volumeMl: cleanVol } : {}),
        logoId: entry.logoId,
        retailPrice: roundPeso(Math.max(0, Number(entry.retailPrice) || 0)),
        sellingPrice: roundPeso(Math.max(0, Number(entry.sellingPrice) || 0)),
        updatedAt: Number.isFinite(entry.updatedAt) && entry.updatedAt >= 0 ? entry.updatedAt : 0,
      });
    }
  };

  for (const batch of batches) {
    const ts =
      typeof batch.updatedAt === 'number' && Number.isFinite(batch.updatedAt)
        ? batch.updatedAt
        : batch.createdAt;
    for (const item of batch.items) {
      consider({
        id: item.id,
        name: item.name,
        brand: item.brand,
        volumeMl: item.volumeMl,
        logoId: item.logoId,
        retailPrice: item.retailPrice,
        sellingPrice: item.sellingPrice,
        updatedAt: ts,
      });
    }
  }

  for (const catItem of existingCatalog ?? []) {
    consider(catItem);
  }

  return Array.from(byKey.values())
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .slice(0, MAX_SELL_CATALOG_ITEMS);
}

/**
 * Upserts newly saved (or deleted-batch preserved) items into the persistent catalog
 * so they remain on record even when stock reaches 0 or a batch is removed.
 */
export function upsertItemsIntoSellCatalog(
  existingCatalog: SellBusinessCatalogItem[] | undefined,
  batches: SellBusinessBatch[],
  itemsToUpsert: SellBusinessItem[],
  now: number
): SellBusinessCatalogItem[] {
  const merged = mergeSellBusinessCatalog(existingCatalog, batches);
  const byKey = new Map<string, SellBusinessCatalogItem>();
  const usedIds = new Set<string>();
  for (const entry of merged) {
    byKey.set(normalizeSellCatalogKey(entry.name, entry.brand, entry.volumeMl), entry);
    usedIds.add(entry.id);
  }

  itemsToUpsert.forEach((item, idx) => {
    const trimmedName = item.name.trim();
    if (!trimmedName) return;
    const trimmedBrand = item.brand?.trim() || undefined;
    const cleanVol = sanitizeVolumeMl(item.volumeMl);
    const key = normalizeSellCatalogKey(trimmedName, trimmedBrand, cleanVol);
    const existing = byKey.get(key);
    const id = existing ? existing.id : resolveUniqueCatalogId(item.id, usedIds);
    byKey.set(key, {
      id,
      name: trimmedName.slice(0, 120),
      ...(trimmedBrand ? { brand: trimmedBrand.slice(0, 80) } : {}),
      ...(cleanVol !== undefined ? { volumeMl: cleanVol } : {}),
      logoId: item.logoId,
      retailPrice: roundPeso(Math.max(0, Number(item.retailPrice) || 0)),
      sellingPrice: roundPeso(Math.max(0, Number(item.sellingPrice) || 0)),
      updatedAt: now + idx,
    });
  });

  return Array.from(byKey.values())
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .slice(0, MAX_SELL_CATALOG_ITEMS);
}

/**
 * Filters remembered catalog items by initial letters / query against item name, brand, and ml.
 * Prefix matches on item name rank first, then word-prefix on name, then brand prefix, then substring.
 */
export function filterSellCatalogSuggestions(
  catalog: SellBusinessCatalogItem[],
  query: string,
  limit = 8
): SellBusinessCatalogItem[] {
  const q = query.trim().toLowerCase().replace(/\s+/g, ' ');
  if (!q) return [];

  const scored: Array<{ item: SellBusinessCatalogItem; score: number }> = [];

  for (const item of catalog) {
    const nameLower = item.name.trim().toLowerCase();
    const brandLower = (item.brand ?? '').trim().toLowerCase();
    const volLower = item.volumeMl !== undefined ? `${item.volumeMl}ml` : '';
    const volSpaced = item.volumeMl !== undefined ? `${item.volumeMl} ml` : '';
    const combined = [nameLower, brandLower, volLower, volSpaced].filter(Boolean).join(' ');

    let score = 0;
    if (nameLower.startsWith(q)) {
      score = 400;
    } else if (nameLower.split(/\s+/).some((word) => word.startsWith(q))) {
      score = 320;
    } else if (brandLower && brandLower.startsWith(q)) {
      score = 260;
    } else if (brandLower && brandLower.split(/\s+/).some((word) => word.startsWith(q))) {
      score = 220;
    } else if (combined.includes(q)) {
      score = 120;
    }

    if (score > 0) {
      scored.push({ item, score });
    }
  }

  return scored
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      return b.item.updatedAt - a.item.updatedAt;
    })
    .slice(0, limit)
    .map((entry) => entry.item);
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
