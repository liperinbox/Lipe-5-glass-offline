import React, { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertCircle,
  Calendar,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CreditCard,
  Edit2,
  Maximize2,
  Minimize2,
  Package,
  Plus,
  Receipt,
  Store,
  Trash2,
  Truck,
  X,
} from 'lucide-react';
import {
  FinanceBankTransaction,
  SellBusinessBatch,
  SellBusinessItem,
  SellBusinessRecord,
  SellItemLogoId,
  Transaction,
  UserCard,
} from '../types/ledger';
import {
  MiniCardArtwork,
  computeRealTimeCreditCardAvailable,
  formatOrdinalDay,
} from '../utils/cardManagement';
import { formatPeso, parseNumericInput } from '../utils/currency';
import { isValidDateKey } from '../utils/date';
import { createTransactionId } from '../utils/parser';
import { formatShortDueDate } from '../utils/paymentPriority';
import {
  computeSellBatchMetrics,
  computeSellBusinessMetrics,
  computeSellItemMetrics,
} from '../utils/sellBusinessSync';
import {
  SELL_ITEM_LOGO_OPTIONS,
  SellItemLogoBadge,
  getSellItemLogoOption,
} from '../utils/sellItemLogos';
import { ConfirmDeleteModal } from './ConfirmDeleteModal';

interface SellBusinessSectionProps {
  business: SellBusinessRecord;
  creditCards: UserCard[];
  transactions: Transaction[];
  financeTransactions: FinanceBankTransaction[];
  todayKey: string;
  hiddenIds: Set<string>;
  isMinimized: boolean;
  onToggleMinimize: () => void;
  onSaveBusiness: (business: SellBusinessRecord) => void;
  onDeleteBusiness: (businessId: string) => void;
  onOpenCardsModal: (focusCardId?: string | null) => void;
}

interface DraftBuyItem {
  id: string;
  name: string;
  quantityStr: string;
  retailPriceStr: string;
  sellingPriceStr: string;
  logoId: SellItemLogoId;
}

function roundPeso(val: number): number {
  return Math.round(val * 100) / 100;
}

function createEmptyDraftItem(): DraftBuyItem {
  return {
    id: createTransactionId(),
    name: '',
    quantityStr: '1',
    retailPriceStr: '',
    sellingPriceStr: '',
    logoId: 'perfume',
  };
}

function formatSignedPeso(val: number): string {
  const rounded = roundPeso(val);
  if (rounded > 0) return `+${formatPeso(rounded)}`;
  if (rounded < 0) return `−${formatPeso(Math.abs(rounded))}`;
  return formatPeso(0);
}

export const SellBusinessSection: React.FC<SellBusinessSectionProps> = ({
  business,
  creditCards,
  transactions,
  financeTransactions,
  todayKey,
  hiddenIds,
  isMinimized,
  onToggleMinimize,
  onSaveBusiness,
  onDeleteBusiness,
  onOpenCardsModal,
}) => {
  // Rename state
  const [isRenaming, setIsRenaming] = useState(false);
  const [renameDraft, setRenameDraft] = useState(business.name);

  // Buy Items modal state
  const [buyModalOpen, setBuyModalOpen] = useState(false);
  const [editingBatchId, setEditingBatchId] = useState<string | null>(null);
  const [purchaseDate, setPurchaseDate] = useState<string>(todayKey);
  const [shippingFeeStr, setShippingFeeStr] = useState<string>('');
  const [selectedCardId, setSelectedCardId] = useState<string>('');
  const [draftItems, setDraftItems] = useState<DraftBuyItem[]>([createEmptyDraftItem()]);
  const [openLogoPickerItemId, setOpenLogoPickerItemId] = useState<string | null>(null);
  const [buyFormError, setBuyFormError] = useState<string | null>(null);

  // Transaction Records modal state
  const [recordsModalOpen, setRecordsModalOpen] = useState(false);
  const [selectedRecordBatchId, setSelectedRecordBatchId] = useState<string | null>(null);

  // Delete confirmations
  const [confirmDeleteBusinessOpen, setConfirmDeleteBusinessOpen] = useState(false);
  const [pendingDeleteBatch, setPendingDeleteBatch] = useState<SellBusinessBatch | null>(null);

  const cardMap = useMemo(
    () => new Map(creditCards.map((c) => [c.id, c])),
    [creditCards]
  );

  const summary = useMemo(() => computeSellBusinessMetrics(business), [business]);

  const sortedBatchesDesc = useMemo(
    () =>
      [...business.batches].sort((a, b) =>
        b.batchNumber !== a.batchNumber
          ? b.batchNumber - a.batchNumber
          : b.createdAt - a.createdAt
      ),
    [business.batches]
  );

  const allItemsFlattened = useMemo(() => {
    const rows: Array<{
      item: SellBusinessItem;
      batch: SellBusinessBatch;
      cardName: string;
      metrics: ReturnType<typeof computeSellItemMetrics>;
    }> = [];

    for (const batch of sortedBatchesDesc) {
      const cardName = cardMap.get(batch.cardId)?.name ?? 'Credit Card';
      for (const item of batch.items) {
        rows.push({
          item,
          batch,
          cardName,
          metrics: computeSellItemMetrics(item),
        });
      }
    }
    return rows;
  }, [sortedBatchesDesc, cardMap]);

  // Real-time Available Credit per credit card (excluding current batch when editing)
  const cardOptions = useMemo(() => {
    const filteredTxs = editingBatchId
      ? transactions.filter((t) => t.sellBatchId !== editingBatchId)
      : transactions;
    const filteredFinTxs = editingBatchId
      ? financeTransactions.filter((ft) => ft.sellBatchId !== editingBatchId)
      : financeTransactions;

    return creditCards.map((card) => {
      const rt = computeRealTimeCreditCardAvailable(
        card,
        filteredTxs,
        filteredFinTxs,
        todayKey,
        hiddenIds
      );
      return {
        card,
        creditLimit: rt.creditLimit,
        availableCredit: rt.availableCredit,
        dueLabel: card.dueDay ? `Due ${formatOrdinalDay(card.dueDay)}` : 'Due 20th',
      };
    });
  }, [creditCards, transactions, financeTransactions, todayKey, hiddenIds, editingBatchId]);

  const nextBatchNumber = useMemo(() => {
    if (business.batches.length === 0) return 1;
    return Math.max(...business.batches.map((b) => b.batchNumber)) + 1;
  }, [business.batches]);

  const editingBatch = useMemo(
    () => (editingBatchId ? business.batches.find((b) => b.id === editingBatchId) ?? null : null),
    [business.batches, editingBatchId]
  );

  const activeBatchNumber = editingBatch ? editingBatch.batchNumber : nextBatchNumber;

  // Live totals inside Buy Items modal
  const liveBuyTotals = useMemo(() => {
    let itemsRetailSubtotal = 0;
    let totalSellingValue = 0;
    let totalUnits = 0;

    for (const item of draftItems) {
      const qty = Math.max(1, Math.floor(Number(item.quantityStr) || 0));
      const retail = parseNumericInput(item.retailPriceStr);
      const selling = parseNumericInput(item.sellingPriceStr);
      const validRetail = Number.isFinite(retail) && retail > 0 ? retail : 0;
      const validSelling = Number.isFinite(selling) && selling > 0 ? selling : 0;

      itemsRetailSubtotal = roundPeso(itemsRetailSubtotal + validRetail * qty);
      totalSellingValue = roundPeso(totalSellingValue + validSelling * qty);
      totalUnits += qty;
    }

    const parsedShipping = parseNumericInput(shippingFeeStr);
    const shippingFee =
      shippingFeeStr.trim() && Number.isFinite(parsedShipping) && parsedShipping > 0
        ? roundPeso(parsedShipping)
        : 0;
    const totalCardCharge = roundPeso(itemsRetailSubtotal + shippingFee);
    const batchFutureProfit = roundPeso(totalSellingValue - totalCardCharge);

    return {
      itemsRetailSubtotal,
      shippingFee,
      totalCardCharge,
      totalSellingValue,
      batchFutureProfit,
      totalUnits,
    };
  }, [draftItems, shippingFeeStr]);

  const openNewBuyItemsModal = () => {
    setEditingBatchId(null);
    setPurchaseDate(todayKey);
    setShippingFeeStr('');
    setSelectedCardId(creditCards[0]?.id ?? '');
    setDraftItems([createEmptyDraftItem()]);
    setOpenLogoPickerItemId(null);
    setBuyFormError(null);
    setBuyModalOpen(true);
  };

  const openEditBatchModal = (batch: SellBusinessBatch) => {
    setEditingBatchId(batch.id);
    setPurchaseDate(batch.purchaseDate);
    setShippingFeeStr(batch.shippingFee > 0 ? String(batch.shippingFee) : '');
    setSelectedCardId(batch.cardId);
    setDraftItems(
      batch.items.length > 0
        ? batch.items.map((item) => ({
            id: item.id,
            name: item.name,
            quantityStr: String(item.quantity),
            retailPriceStr: String(item.retailPrice),
            sellingPriceStr: String(item.sellingPrice),
            logoId: item.logoId,
          }))
        : [createEmptyDraftItem()]
    );
    setOpenLogoPickerItemId(null);
    setBuyFormError(null);
    setRecordsModalOpen(false);
    setBuyModalOpen(true);
  };

  const handleUpdateDraftItem = (itemId: string, patch: Partial<DraftBuyItem>) => {
    setDraftItems((prev) =>
      prev.map((item) => (item.id === itemId ? { ...item, ...patch } : item))
    );
    setBuyFormError(null);
  };

  const handleAddDraftItem = () => {
    const newItem = createEmptyDraftItem();
    setDraftItems((prev) => [...prev, newItem]);
  };

  const handleRemoveDraftItem = (itemId: string) => {
    setDraftItems((prev) => (prev.length > 1 ? prev.filter((i) => i.id !== itemId) : prev));
    if (openLogoPickerItemId === itemId) {
      setOpenLogoPickerItemId(null);
    }
  };

  const handleSaveBatch = (e: React.FormEvent) => {
    e.preventDefault();

    if (!isValidDateKey(purchaseDate)) {
      setBuyFormError('Select a valid purchase date.');
      return;
    }

    if (!selectedCardId || !cardMap.has(selectedCardId)) {
      setBuyFormError('Select a Credit Card to charge for this batch.');
      return;
    }

    const parsedShippingRaw = shippingFeeStr.trim() ? parseNumericInput(shippingFeeStr) : 0;
    if (!Number.isFinite(parsedShippingRaw) || parsedShippingRaw < 0) {
      setBuyFormError('Enter a valid shipping fee (₱0 or higher).');
      return;
    }
    const shippingFee = roundPeso(parsedShippingRaw);

    const validatedItems: SellBusinessItem[] = [];
    for (let idx = 0; idx < draftItems.length; idx += 1) {
      const draft = draftItems[idx];
      const name = draft.name.trim();
      if (!name) {
        setBuyFormError(`Enter an item name for Item #${idx + 1}.`);
        return;
      }
      const qty = Math.floor(Number(draft.quantityStr));
      if (!Number.isFinite(qty) || qty < 1) {
        setBuyFormError(`Enter a quantity of at least 1 for "${name}".`);
        return;
      }
      const retail = parseNumericInput(draft.retailPriceStr);
      if (!Number.isFinite(retail) || retail < 0) {
        setBuyFormError(`Enter a valid retail price for "${name}".`);
        return;
      }
      const selling = parseNumericInput(draft.sellingPriceStr);
      if (!Number.isFinite(selling) || selling < 0) {
        setBuyFormError(`Enter a valid selling price for "${name}".`);
        return;
      }
      if (retail <= 0 && selling <= 0) {
        setBuyFormError(`Enter retail and selling prices for "${name}".`);
        return;
      }

      validatedItems.push({
        id: draft.id || createTransactionId(),
        name: name.slice(0, 120),
        quantity: Math.min(100000, qty),
        retailPrice: roundPeso(retail),
        sellingPrice: roundPeso(selling),
        logoId: draft.logoId,
      });
    }

    if (validatedItems.length === 0) {
      setBuyFormError('Add at least one item to save this batch.');
      return;
    }

    const totalCostCheck = roundPeso(
      validatedItems.reduce((sum, item) => sum + item.retailPrice * item.quantity, 0) + shippingFee
    );
    if (totalCostCheck <= 0) {
      setBuyFormError('Total batch cost (retail + shipping) must be greater than ₱0.');
      return;
    }

    const now = Date.now();
    const nextBatch: SellBusinessBatch = {
      id: editingBatch?.id ?? createTransactionId(),
      batchNumber: editingBatch ? editingBatch.batchNumber : nextBatchNumber,
      purchaseDate,
      cardId: selectedCardId,
      shippingFee,
      items: validatedItems,
      createdAt: editingBatch?.createdAt ?? now,
      updatedAt: now,
    };

    const nextBatches = editingBatch
      ? business.batches.map((b) => (b.id === editingBatch.id ? nextBatch : b))
      : [...business.batches, nextBatch];

    onSaveBusiness({
      ...business,
      batches: nextBatches,
      updatedAt: now,
    });

    setBuyModalOpen(false);
    setEditingBatchId(null);
    setBuyFormError(null);
  };

  const handleConfirmDeleteBatch = () => {
    if (!pendingDeleteBatch) return;
    const remaining = business.batches.filter((b) => b.id !== pendingDeleteBatch.id);
    onSaveBusiness({
      ...business,
      batches: remaining,
      updatedAt: Date.now(),
    });
    if (selectedRecordBatchId === pendingDeleteBatch.id) {
      setSelectedRecordBatchId(null);
    }
    setPendingDeleteBatch(null);
  };

  const handleCommitRename = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = renameDraft.trim();
    if (!trimmed) return;
    onSaveBusiness({
      ...business,
      name: trimmed.slice(0, 120),
      updatedAt: Date.now(),
    });
    setIsRenaming(false);
  };

  const selectedRecordBatch = useMemo(
    () =>
      selectedRecordBatchId
        ? business.batches.find((b) => b.id === selectedRecordBatchId) ?? null
        : null,
    [business.batches, selectedRecordBatchId]
  );

  // Minimized 1-box simplified sheet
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
        aria-label={`Expand ${business.name} sell business`}
        className="w-full rounded-[24px] lg-sheet lg-refract-edge px-4 sm:px-5 py-3.5 sm:py-4 flex items-center justify-between gap-3 cursor-pointer hover:bg-white/80 transition-colors group"
      >
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-2xl bg-[#FFF6D1] border border-[#F2DC86] text-[#A16207] flex items-center justify-center shrink-0">
            <Store className="w-5 h-5" strokeWidth={2} />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="font-display text-base sm:text-lg font-bold text-slate-900 truncate">
                {business.name}
              </h2>
              <span className="text-[11px] font-semibold text-[#A16207]">· Sell</span>
            </div>
            <p className="text-xs text-slate-500 truncate">
              {summary.batchCount} {summary.batchCount === 1 ? 'batch' : 'batches'} ·{' '}
              {summary.itemCount} {summary.itemCount === 1 ? 'item' : 'items'}
              {summary.totalUnits > 0 ? ` (${summary.totalUnits} pcs)` : ''}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3 sm:gap-4 shrink-0">
          <div className="text-right">
            <p className="text-[10px] font-semibold uppercase tracking-[0.07em] text-slate-400">
              Future Profit
            </p>
            <p
              className={`font-mono tabular-nums text-sm sm:text-base font-bold ${
                summary.totalFutureProfit >= 0 ? 'text-[#16A34A]' : 'text-[#ff0000]'
              }`}
            >
              {formatSignedPeso(summary.totalFutureProfit)}
            </p>
          </div>

          <span
            title="Expand business sheet"
            className="w-9 h-9 rounded-xl bg-white/75 border border-slate-200/80 text-slate-500 group-hover:text-slate-900 flex items-center justify-center shrink-0 transition-colors"
          >
            <Maximize2 className="w-4 h-4" />
          </span>
        </div>
      </div>
    );
  }

  return (
    <>
      <div className="rounded-[28px] lg-sheet lg-refract-edge overflow-hidden">
        {/* Header */}
        <div className="px-5 sm:px-6 pt-5 pb-4 border-b border-white/65 flex flex-col sm:flex-row sm:items-start justify-between gap-4">
          <div className="flex items-start gap-3.5 min-w-0">
            <div className="w-11 h-11 rounded-2xl bg-[#FFF6D1] border border-[#F2DC86] text-[#A16207] flex items-center justify-center shrink-0">
              <Store className="w-5 h-5" strokeWidth={2} />
            </div>

            <div className="min-w-0 flex-1">
              {isRenaming ? (
                <form onSubmit={handleCommitRename} className="flex items-center gap-2 flex-wrap">
                  <input
                    type="text"
                    value={renameDraft}
                    onChange={(e) => setRenameDraft(e.target.value)}
                    autoFocus
                    maxLength={120}
                    className="px-3 py-1.5 rounded-xl bg-white border border-slate-300 text-sm font-bold text-slate-900 focus:outline-none focus:border-[#31b5ff]"
                  />
                  <button
                    type="submit"
                    className="w-8 h-8 rounded-xl bg-[#31b5ff] text-white flex items-center justify-center cursor-pointer"
                    aria-label="Save business name"
                  >
                    <Check className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setRenameDraft(business.name);
                      setIsRenaming(false);
                    }}
                    className="w-8 h-8 rounded-xl bg-slate-100 text-slate-500 flex items-center justify-center cursor-pointer"
                    aria-label="Cancel rename"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </form>
              ) : (
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 className="font-display text-lg sm:text-xl font-bold tracking-tight text-slate-900">
                    {business.name}
                  </h2>
                  <span className="text-[11px] font-semibold tracking-tight text-[#A16207]">
                    · Sell Business
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setRenameDraft(business.name);
                      setIsRenaming(true);
                    }}
                    aria-label={`Rename ${business.name}`}
                    title="Rename business"
                    className="w-7 h-7 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 inline-flex items-center justify-center cursor-pointer transition-colors"
                  >
                    <Edit2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              <p className="mt-0.5 text-xs sm:text-sm text-slate-500">
                Credit-funded inventory batches reflected as Credit charges on Finance &amp; Cashflow.
              </p>
            </div>
          </div>

          {/* Header Controls: Minimize & Delete */}
          <div className="flex items-center gap-2 shrink-0 self-end sm:self-start">
            <button
              type="button"
              onClick={() => {
                setSelectedRecordBatchId(null);
                setRecordsModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 min-h-[40px] rounded-xl bg-white/80 hover:bg-white border border-slate-200/90 text-slate-700 text-xs font-semibold cursor-pointer transition-colors"
            >
              <Receipt className="w-3.5 h-3.5 text-[#0284C7]" />
              <span>Transaction Records</span>
              {summary.batchCount > 0 && (
                <span className="font-mono tabular-nums text-[11px] text-slate-500">
                  ({summary.batchCount})
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={onToggleMinimize}
              title="Minimize business sheet"
              aria-label={`Minimize ${business.name}`}
              className="w-10 h-10 rounded-xl bg-white/80 hover:bg-white border border-slate-200/90 text-slate-500 hover:text-slate-900 flex items-center justify-center cursor-pointer transition-colors"
            >
              <Minimize2 className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => setConfirmDeleteBusinessOpen(true)}
              title="Delete business"
              aria-label={`Delete ${business.name}`}
              className="w-10 h-10 rounded-xl bg-white/80 hover:bg-rose-50 border border-slate-200/90 text-slate-400 hover:text-[#ff0000] flex items-center justify-center cursor-pointer transition-colors"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* KPI Strip with Combined Total Future Profit */}
        <div className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 divide-x divide-slate-200/80 border-b border-slate-200/80 bg-slate-50/50">
          <div className="px-5 py-3.5">
            <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-400">
              Total Future Profit
            </p>
            <p
              className={`mt-1 font-mono tabular-nums text-lg sm:text-xl font-bold ${
                summary.totalFutureProfit >= 0 ? 'text-[#16A34A]' : 'text-[#ff0000]'
              }`}
            >
              {formatSignedPeso(summary.totalFutureProfit)}
            </p>
            {summary.totalShippingFees > 0 && (
              <p className="text-[11px] text-slate-500 font-mono tabular-nums">
                After {formatPeso(summary.totalShippingFees)} shipping
              </p>
            )}
          </div>

          <div className="px-5 py-3.5">
            <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-400">
              Total Capital
            </p>
            <p className="mt-1 font-mono tabular-nums text-lg sm:text-xl font-bold text-slate-900">
              {formatPeso(summary.totalCapitalCost)}
            </p>
            <p className="text-[11px] text-slate-500">Retail + shipping</p>
          </div>

          <div className="px-5 py-3.5">
            <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-400">
              Est. Selling Value
            </p>
            <p className="mt-1 font-mono tabular-nums text-lg sm:text-xl font-bold text-[#0284C7]">
              {formatPeso(summary.totalFutureRevenue)}
            </p>
            <p className="text-[11px] text-slate-500">All items combined</p>
          </div>

          <div className="px-5 py-3.5">
            <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-400">
              Inventory
            </p>
            <p className="mt-1 font-mono tabular-nums text-lg sm:text-xl font-bold text-slate-900">
              {summary.totalUnits}{' '}
              <span className="text-xs font-sans font-medium text-slate-400">
                {summary.totalUnits === 1 ? 'pc' : 'pcs'} · {summary.batchCount}{' '}
                {summary.batchCount === 1 ? 'batch' : 'batches'}
              </span>
            </p>
          </div>
        </div>

        {/* Action Bar + Items Sheet */}
        <div className="p-5 sm:p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="font-display text-sm sm:text-base font-bold text-slate-900">
                Items to Sell
              </h3>
              <p className="text-xs text-slate-500">
                Each &ldquo;Add items to sell&rdquo; submission is saved as 1 credit transaction (batch).
              </p>
            </div>

            <button
              type="button"
              onClick={openNewBuyItemsModal}
              className="inline-flex items-center justify-center gap-1.5 px-5 py-2.5 min-h-[44px] rounded-full lg-btn-primary text-sm font-semibold whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-4 h-4" strokeWidth={2.5} />
              Add items to sell
            </button>
          </div>

          {/* All Saved Items List */}
          {allItemsFlattened.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-200 bg-white/55 px-5 py-8 text-center space-y-2">
              <div className="w-11 h-11 rounded-2xl bg-[#FFF6D1] border border-[#F2DC86] text-[#A16207] mx-auto flex items-center justify-center">
                <Package className="w-5 h-5" />
              </div>
              <p className="text-sm font-semibold text-slate-700">No items added yet</p>
              <p className="text-xs text-slate-500 max-w-sm mx-auto">
                Click <strong>Add items to sell</strong> to record your first Buy Items batch using your available credit.
              </p>
            </div>
          ) : (
            <div className="rounded-2xl border border-slate-200/85 bg-white/80 overflow-hidden">
              {/* Desktop Header */}
              <div className="hidden md:grid grid-cols-[minmax(0,2.2fr)_72px_112px_112px_124px] gap-3 px-4 py-2.5 bg-slate-50/90 border-b border-slate-200/80 text-[11px] font-semibold uppercase tracking-[0.06em] text-slate-400">
                <span>Item</span>
                <span className="text-right">Qty</span>
                <span className="text-right">Retail Price</span>
                <span className="text-right">Selling Price</span>
                <span className="text-right">Profit</span>
              </div>

              <div className="divide-y divide-slate-200/70">
                {allItemsFlattened.map(({ item, batch, cardName, metrics }) => (
                  <div
                    key={`${batch.id}_${item.id}`}
                    className="px-4 py-3 hover:bg-slate-50/70 transition-colors"
                  >
                    {/* Desktop Row */}
                    <div className="hidden md:grid grid-cols-[minmax(0,2.2fr)_72px_112px_112px_124px] gap-3 items-center">
                      <div className="flex items-center gap-3 min-w-0">
                        <SellItemLogoBadge logoId={item.logoId} />
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-slate-900 truncate">
                            {item.name}
                          </p>
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedRecordBatchId(batch.id);
                              setRecordsModalOpen(true);
                            }}
                            className="text-[11px] text-slate-500 hover:text-[#0284C7] transition-colors cursor-pointer truncate block text-left"
                          >
                            Batch #{batch.batchNumber} · {formatShortDueDate(batch.purchaseDate)} ·{' '}
                            {cardName}
                          </button>
                        </div>
                      </div>

                      <div className="text-right font-mono tabular-nums text-sm font-semibold text-slate-700">
                        ×{item.quantity}
                      </div>

                      <div className="text-right font-mono tabular-nums">
                        <p className="text-sm font-semibold text-slate-800">
                          {formatPeso(item.retailPrice)}
                        </p>
                        {item.quantity > 1 && (
                          <p className="text-[10.5px] text-slate-400">
                            {formatPeso(metrics.retailTotal)} total
                          </p>
                        )}
                      </div>

                      <div className="text-right font-mono tabular-nums">
                        <p className="text-sm font-semibold text-[#0284C7]">
                          {formatPeso(item.sellingPrice)}
                        </p>
                        {item.quantity > 1 && (
                          <p className="text-[10.5px] text-slate-400">
                            {formatPeso(metrics.sellingTotal)} total
                          </p>
                        )}
                      </div>

                      <div className="text-right font-mono tabular-nums">
                        <p
                          className={`text-sm font-bold ${
                            metrics.profitTotal >= 0 ? 'text-[#16A34A]' : 'text-[#ff0000]'
                          }`}
                        >
                          {formatSignedPeso(metrics.profitTotal)}
                        </p>
                        {item.quantity > 1 && (
                          <p className="text-[10.5px] text-slate-400">
                            {formatSignedPeso(metrics.unitProfit)}/pc
                          </p>
                        )}
                      </div>
                    </div>

                    {/* Mobile Card Row */}
                    <div className="md:hidden space-y-2.5">
                      <div className="flex items-start justify-between gap-2.5">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <SellItemLogoBadge logoId={item.logoId} sizeClass="w-9 h-9" />
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-slate-900 truncate">
                              {item.name}
                            </p>
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedRecordBatchId(batch.id);
                                setRecordsModalOpen(true);
                              }}
                              className="text-[11px] text-slate-500 hover:text-[#0284C7] cursor-pointer text-left"
                            >
                              Batch #{batch.batchNumber} · {cardName}
                            </button>
                          </div>
                        </div>

                        <div className="text-right shrink-0">
                          <p
                            className={`font-mono tabular-nums text-sm font-bold ${
                              metrics.profitTotal >= 0 ? 'text-[#16A34A]' : 'text-[#ff0000]'
                            }`}
                          >
                            {formatSignedPeso(metrics.profitTotal)}
                          </p>
                          <p className="text-[10.5px] text-slate-400">Profit</p>
                        </div>
                      </div>

                      <div className="grid grid-cols-3 gap-2 rounded-xl bg-slate-50/90 px-3 py-2 text-xs">
                        <div>
                          <p className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold">
                            Qty
                          </p>
                          <p className="font-mono tabular-nums font-semibold text-slate-800">
                            ×{item.quantity}
                          </p>
                        </div>
                        <div>
                          <p className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold">
                            Retail
                          </p>
                          <p className="font-mono tabular-nums font-semibold text-slate-800">
                            {formatPeso(item.retailPrice)}
                          </p>
                        </div>
                        <div className="text-right">
                          <p className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold">
                            Selling
                          </p>
                          <p className="font-mono tabular-nums font-semibold text-[#0284C7]">
                            {formatPeso(item.sellingPrice)}
                          </p>
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              {/* Combined Total Future Profit Footer */}
              <div className="px-4 py-3 bg-[#FFFDF2] border-t border-[#F2DC86]/80 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="text-xs text-slate-600 flex items-center gap-2 flex-wrap">
                  <span>
                    <strong>{summary.itemCount}</strong>{' '}
                    {summary.itemCount === 1 ? 'item' : 'items'} ({summary.totalUnits} pcs) across{' '}
                    <strong>{summary.batchCount}</strong>{' '}
                    {summary.batchCount === 1 ? 'batch' : 'batches'}
                  </span>
                  {summary.totalShippingFees > 0 && (
                    <span className="font-mono tabular-nums text-slate-500">
                      · Shipping fees: −{formatPeso(summary.totalShippingFees)}
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-2 sm:justify-end">
                  <span className="text-xs font-semibold uppercase tracking-[0.06em] text-slate-500">
                    Total Future Profit
                  </span>
                  <span
                    className={`font-mono tabular-nums text-base font-bold ${
                      summary.totalFutureProfit >= 0 ? 'text-[#16A34A]' : 'text-[#ff0000]'
                    }`}
                  >
                    {formatSignedPeso(summary.totalFutureProfit)}
                  </span>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* BUY ITEMS MODAL (1 Submission = 1 Batch / 1 Credit Transaction) */}
      <AnimatePresence>
        {buyModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setBuyModalOpen(false)}
              className="absolute inset-0 bg-slate-900/45 backdrop-blur-[3px]"
            />

            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 12 }}
              transition={{ duration: 0.18 }}
              role="dialog"
              aria-modal="true"
              aria-label="Buy Items"
              className="relative z-10 w-full max-w-2xl max-h-[90vh] flex flex-col rounded-[28px] bg-[#F8FAFC] border border-white/80 shadow-2xl overflow-hidden"
            >
              {/* Modal Header */}
              <div className="px-5 sm:px-6 py-4 bg-white border-b border-slate-200/80 flex items-center justify-between gap-3 shrink-0">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="font-display text-lg font-bold text-slate-900">
                      Buy Items
                    </h3>
                    <span className="text-xs font-mono font-bold text-[#A16207] bg-[#FFF6D1] border border-[#F2DC86] px-2 py-0.5 rounded-lg">
                      Batch #{activeBatchNumber}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 truncate mt-0.5">
                    {business.name} · All items in this window are saved as 1 credit transaction.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => setBuyModalOpen(false)}
                  aria-label="Close Buy Items window"
                  className="w-9 h-9 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 flex items-center justify-center cursor-pointer shrink-0"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Modal Body */}
              <form
                onSubmit={handleSaveBatch}
                className="flex flex-col flex-1 min-h-0"
              >
                <div className="flex-1 overflow-y-auto px-5 sm:px-6 py-5 space-y-5">
                  {/* Purchase Date + Shipping Fee */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                        <span className="inline-flex items-center gap-1.5">
                          <Calendar className="w-3.5 h-3.5 text-slate-400" />
                          Purchase Date
                        </span>
                      </label>
                      <input
                        type="date"
                        value={purchaseDate}
                        onChange={(e) => {
                          setPurchaseDate(e.target.value);
                          setBuyFormError(null);
                        }}
                        className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-slate-200 text-sm font-medium text-slate-900 focus:outline-none focus:border-[#31b5ff]"
                        required
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                        <span className="inline-flex items-center gap-1.5">
                          <Truck className="w-3.5 h-3.5 text-slate-400" />
                          Shipping Fee (₱)
                        </span>
                      </label>
                      <input
                        type="text"
                        inputMode="decimal"
                        placeholder="0.00"
                        value={shippingFeeStr}
                        onChange={(e) => {
                          setShippingFeeStr(e.target.value);
                          setBuyFormError(null);
                        }}
                        className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-slate-200 text-sm font-mono tabular-nums font-semibold text-slate-900 focus:outline-none focus:border-[#31b5ff]"
                      />
                    </div>
                  </div>

                  {/* Select Credit Card (Available Credit — Reflected as Credit, NOT Cash Loan) */}
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <label className="block text-xs font-semibold text-slate-700">
                          <span className="inline-flex items-center gap-1.5">
                            <CreditCard className="w-3.5 h-3.5 text-[#0284C7]" />
                            Credit Card to Use (Available Credit)
                          </span>
                        </label>
                        <p className="text-[11px] text-slate-500 mt-0.5">
                          Reflects as a <strong>Credit</strong> purchase (not a cash loan) on Finance &amp; main Cashflow.
                        </p>
                      </div>

                      <button
                        type="button"
                        onClick={() => onOpenCardsModal(null)}
                        className="text-xs font-semibold text-[#0284C7] hover:underline cursor-pointer shrink-0"
                      >
                        + Add card
                      </button>
                    </div>

                    {cardOptions.length === 0 ? (
                      <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-4 text-center space-y-2">
                        <p className="text-xs text-slate-600">
                          No credit cards found. Add a credit card first to fund this batch.
                        </p>
                        <button
                          type="button"
                          onClick={() => onOpenCardsModal(null)}
                          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#31b5ff] text-white text-xs font-semibold cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          Add Credit Card
                        </button>
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        {cardOptions.map(({ card, availableCredit, dueLabel }) => {
                          const isSelected = selectedCardId === card.id;
                          const afterBalance = roundPeso(
                            availableCredit - liveBuyTotals.totalCardCharge
                          );
                          const isOverLimit = liveBuyTotals.totalCardCharge > availableCredit;

                          return (
                            <button
                              key={card.id}
                              type="button"
                              onClick={() => {
                                setSelectedCardId(card.id);
                                setBuyFormError(null);
                              }}
                              className={`p-3 rounded-2xl border text-left transition-all cursor-pointer flex items-center gap-3 ${
                                isSelected
                                  ? 'bg-[#E0F4FF]/70 border-[#31b5ff] ring-2 ring-[#31b5ff]/25'
                                  : 'bg-white border-slate-200 hover:border-slate-300'
                              }`}
                            >
                              <MiniCardArtwork
                                presetId={card.presetId}
                                className="w-12 h-8 rounded-lg shrink-0"
                              />
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center justify-between gap-1">
                                  <p className="text-xs font-bold text-slate-900 truncate">
                                    {card.name}
                                  </p>
                                  <span className="text-[10px] font-medium text-slate-400 shrink-0">
                                    {dueLabel}
                                  </span>
                                </div>
                                <p className="text-[11px] font-mono tabular-nums text-slate-600 mt-0.5">
                                  Avail:{' '}
                                  <span className="font-semibold text-slate-900">
                                    {formatPeso(availableCredit)}
                                  </span>
                                </p>
                                {liveBuyTotals.totalCardCharge > 0 && (
                                  <p
                                    className={`text-[10.5px] font-mono tabular-nums font-semibold ${
                                      isOverLimit ? 'text-[#ff0000]' : 'text-[#0284C7]'
                                    }`}
                                  >
                                    After: {formatPeso(afterBalance)}
                                  </p>
                                )}
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* Items List */}
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <label className="text-xs font-semibold text-slate-700">
                        Items in Batch #{activeBatchNumber} ({draftItems.length})
                      </label>
                      <button
                        type="button"
                        onClick={handleAddDraftItem}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[#E0F4FF] text-[#0284C7] hover:bg-[#CBEBFF] text-xs font-semibold cursor-pointer transition-colors"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        Add another item
                      </button>
                    </div>

                    <div className="space-y-3">
                      {draftItems.map((item, idx) => {
                        const qty = Math.max(1, Math.floor(Number(item.quantityStr) || 1));
                        const retail = parseNumericInput(item.retailPriceStr);
                        const selling = parseNumericInput(item.sellingPriceStr);
                        const validRetail = Number.isFinite(retail) && retail > 0 ? retail : 0;
                        const validSelling = Number.isFinite(selling) && selling > 0 ? selling : 0;
                        const itemProfit = roundPeso((validSelling - validRetail) * qty);
                        const isLogoPickerOpen = openLogoPickerItemId === item.id;
                        const logoOpt = getSellItemLogoOption(item.logoId);

                        return (
                          <div
                            key={item.id}
                            className="rounded-2xl border border-slate-200 bg-white p-3.5 sm:p-4 space-y-3"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[11px] font-bold uppercase tracking-[0.06em] text-slate-400">
                                Item #{idx + 1}
                              </span>
                              <div className="flex items-center gap-3">
                                {(validRetail > 0 || validSelling > 0) && (
                                  <span
                                    className={`text-xs font-mono tabular-nums font-bold ${
                                      itemProfit >= 0 ? 'text-[#16A34A]' : 'text-[#ff0000]'
                                    }`}
                                  >
                                    Profit: {formatSignedPeso(itemProfit)}
                                  </span>
                                )}
                                {draftItems.length > 1 && (
                                  <button
                                    type="button"
                                    onClick={() => handleRemoveDraftItem(item.id)}
                                    aria-label={`Remove item ${idx + 1}`}
                                    className="w-7 h-7 rounded-lg text-slate-400 hover:text-[#ff0000] hover:bg-rose-50 flex items-center justify-center cursor-pointer transition-colors"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>
                            </div>

                            {/* Logo Button + Item Name */}
                            <div className="flex items-center gap-2.5">
                              <button
                                type="button"
                                onClick={() =>
                                  setOpenLogoPickerItemId(isLogoPickerOpen ? null : item.id)
                                }
                                title="Select item logo"
                                className="inline-flex items-center gap-1.5 pl-1.5 pr-2.5 py-1.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 cursor-pointer shrink-0 transition-colors"
                              >
                                <SellItemLogoBadge
                                  logoId={item.logoId}
                                  sizeClass="w-8 h-8"
                                  iconClass="w-4 h-4"
                                />
                                <span className="text-xs font-semibold text-slate-700 hidden sm:inline">
                                  {logoOpt.label}
                                </span>
                                <ChevronDown
                                  className={`w-3.5 h-3.5 text-slate-400 transition-transform ${
                                    isLogoPickerOpen ? 'rotate-180' : ''
                                  }`}
                                />
                              </button>

                              <input
                                type="text"
                                placeholder="Item name (e.g., Dior Sauvage, iPhone Case)"
                                value={item.name}
                                onChange={(e) =>
                                  handleUpdateDraftItem(item.id, { name: e.target.value })
                                }
                                maxLength={120}
                                className="flex-1 min-w-0 px-3.5 py-2.5 rounded-xl bg-slate-50/70 border border-slate-200 text-sm font-medium text-slate-900 focus:bg-white focus:outline-none focus:border-[#31b5ff]"
                                required
                              />
                            </div>

                            {/* Expandable Item Logo Picker */}
                            <AnimatePresence initial={false}>
                              {isLogoPickerOpen && (
                                <motion.div
                                  initial={{ opacity: 0, height: 0 }}
                                  animate={{ opacity: 1, height: 'auto' }}
                                  exit={{ opacity: 0, height: 0 }}
                                  transition={{ duration: 0.16 }}
                                  className="overflow-hidden"
                                >
                                  <div className="pt-1 pb-1.5 grid grid-cols-4 sm:grid-cols-7 gap-1.5">
                                    {SELL_ITEM_LOGO_OPTIONS.map((opt) => {
                                      const selected = item.logoId === opt.id;
                                      return (
                                        <button
                                          key={opt.id}
                                          type="button"
                                          onClick={() => {
                                            handleUpdateDraftItem(item.id, { logoId: opt.id });
                                            setOpenLogoPickerItemId(null);
                                          }}
                                          className={`flex flex-col items-center gap-1 p-1.5 rounded-xl border text-center cursor-pointer transition-all ${
                                            selected
                                              ? 'border-[#31b5ff] bg-[#E0F4FF]/60 ring-1 ring-[#31b5ff]/40'
                                              : 'border-slate-200 bg-white hover:bg-slate-50'
                                          }`}
                                        >
                                          <SellItemLogoBadge
                                            logoId={opt.id}
                                            sizeClass="w-7 h-7"
                                            iconClass="w-3.5 h-3.5"
                                          />
                                          <span className="text-[10px] font-semibold text-slate-600 truncate w-full">
                                            {opt.label}
                                          </span>
                                        </button>
                                      );
                                    })}
                                  </div>
                                </motion.div>
                              )}
                            </AnimatePresence>

                            {/* Qty, Retail Price, Selling Price */}
                            <div className="grid grid-cols-3 gap-2.5">
                              <div>
                                <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                                  Quantity
                                </label>
                                <input
                                  type="number"
                                  min={1}
                                  step={1}
                                  value={item.quantityStr}
                                  onChange={(e) =>
                                    handleUpdateDraftItem(item.id, {
                                      quantityStr: e.target.value,
                                    })
                                  }
                                  className="w-full px-3 py-2 rounded-xl bg-slate-50/70 border border-slate-200 text-sm font-mono tabular-nums font-semibold text-slate-900 focus:bg-white focus:outline-none focus:border-[#31b5ff]"
                                  required
                                />
                              </div>

                              <div>
                                <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                                  Retail Price (₱)
                                </label>
                                <input
                                  type="text"
                                  inputMode="decimal"
                                  placeholder="0.00"
                                  value={item.retailPriceStr}
                                  onChange={(e) =>
                                    handleUpdateDraftItem(item.id, {
                                      retailPriceStr: e.target.value,
                                    })
                                  }
                                  className="w-full px-3 py-2 rounded-xl bg-slate-50/70 border border-slate-200 text-sm font-mono tabular-nums font-semibold text-slate-900 focus:bg-white focus:outline-none focus:border-[#31b5ff]"
                                  required
                                />
                              </div>

                              <div>
                                <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                                  Selling Price (₱)
                                </label>
                                <input
                                  type="text"
                                  inputMode="decimal"
                                  placeholder="0.00"
                                  value={item.sellingPriceStr}
                                  onChange={(e) =>
                                    handleUpdateDraftItem(item.id, {
                                      sellingPriceStr: e.target.value,
                                    })
                                  }
                                  className="w-full px-3 py-2 rounded-xl bg-slate-50/70 border border-slate-200 text-sm font-mono tabular-nums font-semibold text-[#0284C7] focus:bg-white focus:outline-none focus:border-[#31b5ff]"
                                  required
                                />
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {buyFormError && (
                    <div className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 flex items-center gap-2 text-xs font-medium text-rose-700">
                      <AlertCircle className="w-4 h-4 shrink-0" />
                      <span>{buyFormError}</span>
                    </div>
                  )}
                </div>

                {/* Modal Footer: Live Totals + Save */}
                <div className="px-5 sm:px-6 py-4 bg-white border-t border-slate-200/80 space-y-3 shrink-0">
                  <div className="grid grid-cols-3 gap-2 text-xs">
                    <div>
                      <p className="text-[10.5px] font-semibold uppercase tracking-wider text-slate-400">
                        Card Charge
                      </p>
                      <p className="font-mono tabular-nums text-sm sm:text-base font-bold text-slate-900">
                        {formatPeso(liveBuyTotals.totalCardCharge)}
                      </p>
                      <p className="text-[10px] text-slate-400 font-mono tabular-nums">
                        Items {formatPeso(liveBuyTotals.itemsRetailSubtotal)}
                        {liveBuyTotals.shippingFee > 0
                          ? ` + Ship ${formatPeso(liveBuyTotals.shippingFee)}`
                          : ''}
                      </p>
                    </div>

                    <div>
                      <p className="text-[10.5px] font-semibold uppercase tracking-wider text-slate-400">
                        Est. Revenue
                      </p>
                      <p className="font-mono tabular-nums text-sm sm:text-base font-bold text-[#0284C7]">
                        {formatPeso(liveBuyTotals.totalSellingValue)}
                      </p>
                      <p className="text-[10px] text-slate-400">
                        {liveBuyTotals.totalUnits} {liveBuyTotals.totalUnits === 1 ? 'pc' : 'pcs'}
                      </p>
                    </div>

                    <div className="text-right">
                      <p className="text-[10.5px] font-semibold uppercase tracking-wider text-slate-400">
                        Batch Profit
                      </p>
                      <p
                        className={`font-mono tabular-nums text-sm sm:text-base font-bold ${
                          liveBuyTotals.batchFutureProfit >= 0
                            ? 'text-[#16A34A]'
                            : 'text-[#ff0000]'
                        }`}
                      >
                        {formatSignedPeso(liveBuyTotals.batchFutureProfit)}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center justify-end gap-2.5">
                    <button
                      type="button"
                      onClick={() => setBuyModalOpen(false)}
                      className="px-4 min-h-[42px] rounded-xl bg-slate-100 hover:bg-slate-200/80 text-slate-600 text-sm font-semibold cursor-pointer transition-colors"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={cardOptions.length === 0}
                      className="px-6 min-h-[42px] rounded-full lg-btn-primary text-sm font-semibold cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      {editingBatch
                        ? `Update Batch #${activeBatchNumber}`
                        : `Save Batch #${activeBatchNumber}`}
                    </button>
                  </div>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* TRANSACTION RECORDS MODAL (1 Row per Batch -> Click to view all items in that batch) */}
      <AnimatePresence>
        {recordsModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setRecordsModalOpen(false)}
              className="absolute inset-0 bg-slate-900/45 backdrop-blur-[3px]"
            />

            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 12 }}
              transition={{ duration: 0.18 }}
              role="dialog"
              aria-modal="true"
              aria-label="Transaction Records"
              className="relative z-10 w-full max-w-2xl max-h-[88vh] flex flex-col rounded-[28px] bg-[#F8FAFC] border border-white/80 shadow-2xl overflow-hidden"
            >
              {/* Modal Header */}
              <div className="px-5 sm:px-6 py-4 bg-white border-b border-slate-200/80 flex items-center justify-between gap-3 shrink-0">
                <div className="flex items-center gap-2.5 min-w-0">
                  {selectedRecordBatch && (
                    <button
                      type="button"
                      onClick={() => setSelectedRecordBatchId(null)}
                      aria-label="Back to all batches"
                      className="w-8 h-8 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600 flex items-center justify-center cursor-pointer shrink-0"
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </button>
                  )}
                  <div className="min-w-0">
                    <h3 className="font-display text-lg font-bold text-slate-900 truncate">
                      {selectedRecordBatch
                        ? `Batch #${selectedRecordBatch.batchNumber} Items`
                        : 'Transaction Records'}
                    </h3>
                    <p className="text-xs text-slate-500 truncate">
                      {selectedRecordBatch
                        ? `${business.name} · ${formatShortDueDate(selectedRecordBatch.purchaseDate)} · ${
                            cardMap.get(selectedRecordBatch.cardId)?.name ?? 'Credit Card'
                          }`
                        : `${business.name} · Click any batch row to view all items added in that transaction.`}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setRecordsModalOpen(false)}
                  aria-label="Close Transaction Records"
                  className="w-9 h-9 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 flex items-center justify-center cursor-pointer shrink-0"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Modal Content */}
              <div className="flex-1 overflow-y-auto px-5 sm:px-6 py-5">
                {selectedRecordBatch ? (
                  (() => {
                    const bm = computeSellBatchMetrics(selectedRecordBatch);
                    const batchCard = cardMap.get(selectedRecordBatch.cardId);

                    return (
                      <div className="space-y-4">
                        {/* Batch Meta & Actions */}
                        <div className="rounded-2xl bg-white border border-slate-200 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                          <div className="flex items-center gap-3 min-w-0">
                            {batchCard ? (
                              <MiniCardArtwork
                                presetId={batchCard.presetId}
                                className="w-12 h-8 rounded-lg shrink-0"
                              />
                            ) : (
                              <div className="w-10 h-10 rounded-xl bg-slate-100 flex items-center justify-center text-slate-400 shrink-0">
                                <CreditCard className="w-5 h-5" />
                              </div>
                            )}
                            <div className="min-w-0">
                              <p className="text-sm font-bold text-slate-900 truncate">
                                {batchCard?.name ?? 'Credit Card'} · Credit Charge
                              </p>
                              <p className="text-xs text-slate-500 font-mono tabular-nums">
                                Card Charge: <strong>{formatPeso(bm.totalCost)}</strong>
                                {bm.shippingFee > 0
                                  ? ` (incl. ${formatPeso(bm.shippingFee)} shipping)`
                                  : ''}
                              </p>
                            </div>
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              onClick={() => openEditBatchModal(selectedRecordBatch)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-[#E0F4FF] text-slate-700 hover:text-[#0284C7] text-xs font-semibold cursor-pointer transition-colors"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                              Edit Batch
                            </button>
                            <button
                              type="button"
                              onClick={() => setPendingDeleteBatch(selectedRecordBatch)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-[#ff0000] text-xs font-semibold cursor-pointer transition-colors"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              Delete
                            </button>
                          </div>
                        </div>

                        {/* Items in Selected Batch */}
                        <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden divide-y divide-slate-200/70">
                          {selectedRecordBatch.items.map((item) => {
                            const im = computeSellItemMetrics(item);
                            return (
                              <div
                                key={item.id}
                                className="px-4 py-3 flex items-center justify-between gap-3"
                              >
                                <div className="flex items-center gap-3 min-w-0">
                                  <SellItemLogoBadge logoId={item.logoId} />
                                  <div className="min-w-0">
                                    <p className="text-sm font-semibold text-slate-900 truncate">
                                      {item.name}
                                    </p>
                                    <p className="text-xs text-slate-500 font-mono tabular-nums">
                                      Qty ×{item.quantity} · Retail {formatPeso(item.retailPrice)} →
                                      Sell {formatPeso(item.sellingPrice)}
                                    </p>
                                  </div>
                                </div>

                                <div className="text-right font-mono tabular-nums shrink-0">
                                  <p
                                    className={`text-sm font-bold ${
                                      im.profitTotal >= 0 ? 'text-[#16A34A]' : 'text-[#ff0000]'
                                    }`}
                                  >
                                    {formatSignedPeso(im.profitTotal)}
                                  </p>
                                  <p className="text-[10.5px] text-slate-400">
                                    Cost {formatPeso(im.retailTotal)}
                                  </p>
                                </div>
                              </div>
                            );
                          })}

                          {/* Batch Financial Summary */}
                          <div className="px-4 py-3.5 bg-slate-50/90 space-y-1.5 text-xs">
                            <div className="flex items-center justify-between text-slate-600">
                              <span>Items Retail Subtotal</span>
                              <span className="font-mono tabular-nums font-semibold">
                                {formatPeso(bm.itemsRetailSubtotal)}
                              </span>
                            </div>
                            <div className="flex items-center justify-between text-slate-600">
                              <span>Shipping Fee</span>
                              <span className="font-mono tabular-nums font-semibold">
                                {formatPeso(bm.shippingFee)}
                              </span>
                            </div>
                            <div className="flex items-center justify-between text-slate-900 font-semibold pt-1 border-t border-slate-200/70">
                              <span>Total Charged to Credit Card</span>
                              <span className="font-mono tabular-nums">
                                {formatPeso(bm.totalCost)}
                              </span>
                            </div>
                            <div className="flex items-center justify-between text-slate-700">
                              <span>Total Selling Value</span>
                              <span className="font-mono tabular-nums font-semibold text-[#0284C7]">
                                {formatPeso(bm.totalSellingValue)}
                              </span>
                            </div>
                            <div className="flex items-center justify-between text-sm font-bold pt-1 border-t border-slate-200/70">
                              <span className="text-slate-900">Batch Future Profit</span>
                              <span
                                className={`font-mono tabular-nums ${
                                  bm.netProfit >= 0 ? 'text-[#16A34A]' : 'text-[#ff0000]'
                                }`}
                              >
                                {formatSignedPeso(bm.netProfit)}
                              </span>
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })()
                ) : sortedBatchesDesc.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-5 py-10 text-center space-y-2">
                    <Receipt className="w-8 h-8 text-slate-300 mx-auto" />
                    <p className="text-sm font-semibold text-slate-700">No batch records yet</p>
                    <p className="text-xs text-slate-500">
                      Add items to sell to create your first batch transaction.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {sortedBatchesDesc.map((batch) => {
                      const bm = computeSellBatchMetrics(batch);
                      const batchCard = cardMap.get(batch.cardId);

                      return (
                        <button
                          key={batch.id}
                          type="button"
                          onClick={() => setSelectedRecordBatchId(batch.id)}
                          className="w-full rounded-2xl bg-white border border-slate-200 hover:border-[#31b5ff] hover:bg-[#F4FBFF]/50 px-4 py-3.5 text-left transition-all cursor-pointer flex items-center justify-between gap-3 group"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <div className="w-10 h-10 rounded-xl bg-[#FFF6D1] border border-[#F2DC86] text-[#A16207] font-mono font-bold text-xs flex items-center justify-center shrink-0">
                              #{batch.batchNumber}
                            </div>

                            <div className="min-w-0">
                              <div className="flex items-center gap-2 flex-wrap">
                                <p className="text-sm font-bold text-slate-900">
                                  Batch #{batch.batchNumber}
                                </p>
                                <span className="text-xs text-slate-500">
                                  {formatShortDueDate(batch.purchaseDate)}
                                </span>
                                {batchCard && (
                                  <span className="text-[11px] font-medium text-[#0284C7] bg-[#E0F4FF] px-2 py-0.5 rounded-md truncate max-w-[140px]">
                                    {batchCard.name}
                                  </span>
                                )}
                              </div>

                              <p className="text-xs text-slate-500 mt-0.5 truncate">
                                {bm.itemCount} {bm.itemCount === 1 ? 'item' : 'items'} ({bm.totalUnits}{' '}
                                pcs) · Cost {formatPeso(bm.totalCost)}
                                {bm.shippingFee > 0 ? ` · Ship ${formatPeso(bm.shippingFee)}` : ''}
                              </p>
                            </div>
                          </div>

                          <div className="flex items-center gap-2.5 shrink-0">
                            <div className="text-right font-mono tabular-nums">
                              <p
                                className={`text-sm font-bold ${
                                  bm.netProfit >= 0 ? 'text-[#16A34A]' : 'text-[#ff0000]'
                                }`}
                              >
                                {formatSignedPeso(bm.netProfit)}
                              </p>
                              <p className="text-[10.5px] text-slate-400">Profit</p>
                            </div>
                            <ChevronRight className="w-4 h-4 text-slate-300 group-hover:text-[#0284C7] transition-colors" />
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Confirm Delete Batch Modal */}
      <ConfirmDeleteModal
        isOpen={pendingDeleteBatch !== null}
        title="Delete Batch Transaction"
        message={
          pendingDeleteBatch ? (
            <>
              Delete{' '}
              <span className="font-semibold text-slate-800">
                Batch #{pendingDeleteBatch.batchNumber}
              </span>{' '}
              ({pendingDeleteBatch.items.length}{' '}
              {pendingDeleteBatch.items.length === 1 ? 'item' : 'items'})? Its credit charge on
              Finance and main Cashflow will also be removed.
            </>
          ) : (
            ''
          )
        }
        onCancel={() => setPendingDeleteBatch(null)}
        onConfirm={handleConfirmDeleteBatch}
      />

      {/* Confirm Delete Business Modal */}
      <ConfirmDeleteModal
        isOpen={confirmDeleteBusinessOpen}
        title="Delete Sell Business"
        message={
          <>
            Delete <span className="font-semibold text-slate-800">{business.name}</span> and all{' '}
            {business.batches.length}{' '}
            {business.batches.length === 1 ? 'batch record' : 'batch records'}? All reflected credit
            charges in Finance and Cashflow for this business will also be removed.
          </>
        }
        onCancel={() => setConfirmDeleteBusinessOpen(false)}
        onConfirm={() => {
          setConfirmDeleteBusinessOpen(false);
          onDeleteBusiness(business.id);
        }}
      />
    </>
  );
};
