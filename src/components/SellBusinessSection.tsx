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
  ShoppingCart,
  Store,
  Trash2,
  TrendingUp,
  Truck,
  UserPlus,
  X,
} from 'lucide-react';
import {
  FinanceBankTransaction,
  SellBusinessBatch,
  SellBusinessItem,
  SellBusinessRecord,
  SellBusinessSale,
  SellItemLogoId,
  Transaction,
  UserCard,
  UserFriend,
} from '../types/ledger';
import {
  MiniCardArtwork,
  computeRealTimeCreditCardAvailable,
  formatOrdinalDay,
} from '../utils/cardManagement';
import { formatPeso, parseNumericInput } from '../utils/currency';
import { isValidDateKey } from '../utils/date';
import { FunnyHumanAvatar } from '../utils/funnyHumanLogos';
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
import { FriendModal } from './FriendModal';

interface SellBusinessSectionProps {
  business: SellBusinessRecord;
  creditCards: UserCard[];
  friends: UserFriend[];
  transactions: Transaction[];
  financeTransactions: FinanceBankTransaction[];
  todayKey: string;
  hiddenIds: Set<string>;
  isMinimized: boolean;
  onToggleMinimize: () => void;
  onSaveBusiness: (business: SellBusinessRecord) => void;
  onDeleteBusiness: (businessId: string) => void;
  onSaveFriend: (friend: UserFriend) => void;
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
  friends,
  transactions,
  financeTransactions,
  todayKey,
  hiddenIds,
  isMinimized,
  onToggleMinimize,
  onSaveBusiness,
  onDeleteBusiness,
  onSaveFriend,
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

  // Inventory & Sales modal state
  const [inventoryModalOpen, setInventoryModalOpen] = useState(false);
  const [salesModalOpen, setSalesModalOpen] = useState(false);

  // Sell Now (Digital POS) modal state
  const [sellModalOpen, setSellModalOpen] = useState(false);
  const [saleBuyerFriendId, setSaleBuyerFriendId] = useState<string>('');
  const [saleInventoryKey, setSaleInventoryKey] = useState<string>('');
  const [saleQuantityStr, setSaleQuantityStr] = useState<string>('1');
  const [saleAmountStr, setSaleAmountStr] = useState<string>('');
  const [saleDate, setSaleDate] = useState<string>(todayKey);
  const [saleFormError, setSaleFormError] = useState<string | null>(null);
  const [buyerFriendModalOpen, setBuyerFriendModalOpen] = useState(false);

  // Transaction Records modal state
  const [recordsModalOpen, setRecordsModalOpen] = useState(false);
  const [selectedRecordBatchId, setSelectedRecordBatchId] = useState<string | null>(null);

  // Delete confirmations
  const [confirmDeleteBusinessOpen, setConfirmDeleteBusinessOpen] = useState(false);
  const [pendingDeleteBatch, setPendingDeleteBatch] = useState<SellBusinessBatch | null>(null);
  const [pendingDeleteSale, setPendingDeleteSale] = useState<SellBusinessSale | null>(null);

  const cardMap = useMemo(
    () => new Map(creditCards.map((c) => [c.id, c])),
    [creditCards]
  );

  const friendMap = useMemo(
    () => new Map(friends.map((f) => [f.id, f])),
    [friends]
  );

  const summary = useMemo(() => computeSellBusinessMetrics(business), [business]);

  const sales = business.sales ?? [];

  const sortedSalesDesc = useMemo(
    () =>
      [...sales].sort((a, b) =>
        a.date !== b.date ? b.date.localeCompare(a.date) : b.createdAt - a.createdAt
      ),
    [sales]
  );

  const soldQtyByItemKey = useMemo(() => {
    const map = new Map<string, number>();
    for (const s of sales) {
      const key = `${s.batchId}::${s.itemId}`;
      map.set(key, (map.get(key) ?? 0) + Math.max(1, Math.round(Number(s.quantity) || 1)));
    }
    return map;
  }, [sales]);

  const salesSummary = useMemo(() => {
    let totalSalesRevenue = 0;
    let totalSoldCapital = 0;
    let totalItemsSold = 0;

    for (const s of sales) {
      const qty = Math.max(1, Math.round(Number(s.quantity) || 1));
      const amt = Number(s.amount) || 0;
      const capital = roundPeso((Number(s.unitRetailPrice) || 0) * qty);
      totalSalesRevenue = roundPeso(totalSalesRevenue + amt);
      totalSoldCapital = roundPeso(totalSoldCapital + capital);
      totalItemsSold += qty;
    }

    const totalSoldProfit = roundPeso(totalSalesRevenue - totalSoldCapital);

    return {
      totalSalesRevenue,
      totalSoldCapital,
      totalSoldProfit,
      totalItemsSold,
      salesCount: sales.length,
    };
  }, [sales]);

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
      inventoryKey: string;
      item: SellBusinessItem;
      batch: SellBusinessBatch;
      cardName: string;
      soldQty: number;
      availableQty: number;
      metrics: ReturnType<typeof computeSellItemMetrics>;
    }> = [];

    for (const batch of sortedBatchesDesc) {
      const cardName = cardMap.get(batch.cardId)?.name ?? 'Credit Card';
      for (const item of batch.items) {
        const inventoryKey = `${batch.id}::${item.id}`;
        const soldQty = soldQtyByItemKey.get(inventoryKey) ?? 0;
        const availableQty = Math.max(0, item.quantity - soldQty);
        rows.push({
          inventoryKey,
          item,
          batch,
          cardName,
          soldQty,
          availableQty,
          metrics: computeSellItemMetrics(item),
        });
      }
    }
    return rows;
  }, [sortedBatchesDesc, cardMap, soldQtyByItemKey]);

  const availableInventoryItems = useMemo(
    () => allItemsFlattened.filter((row) => row.availableQty > 0),
    [allItemsFlattened]
  );

  const totalAvailableUnits = useMemo(
    () => allItemsFlattened.reduce((sum, row) => sum + row.availableQty, 0),
    [allItemsFlattened]
  );

  const selectedSaleInventoryRow = useMemo(
    () => availableInventoryItems.find((row) => row.inventoryKey === saleInventoryKey) ?? null,
    [availableInventoryItems, saleInventoryKey]
  );

  const openSellNowModal = () => {
    const firstAvail = availableInventoryItems[0] ?? null;
    setSaleBuyerFriendId(friends[0]?.id ?? '');
    setSaleInventoryKey(firstAvail ? firstAvail.inventoryKey : '');
    setSaleQuantityStr('1');
    setSaleAmountStr(firstAvail ? String(firstAvail.item.sellingPrice) : '');
    setSaleDate(todayKey);
    setSaleFormError(null);
    setSellModalOpen(true);
  };

  const handleSelectSaleItem = (inventoryKey: string) => {
    const row = availableInventoryItems.find((r) => r.inventoryKey === inventoryKey);
    setSaleInventoryKey(inventoryKey);
    setSaleQuantityStr('1');
    if (row) {
      setSaleAmountStr(String(roundPeso(row.item.sellingPrice)));
    }
    setSaleFormError(null);
  };

  const handleChangeSaleQty = (nextQtyStr: string) => {
    setSaleQuantityStr(nextQtyStr);
    const parsedQty = Math.floor(Number(nextQtyStr));
    if (selectedSaleInventoryRow && Number.isFinite(parsedQty) && parsedQty >= 1) {
      const clamped = Math.min(selectedSaleInventoryRow.availableQty, parsedQty);
      setSaleAmountStr(String(roundPeso(selectedSaleInventoryRow.item.sellingPrice * clamped)));
    }
    setSaleFormError(null);
  };

  const handleAddSale = (e: React.FormEvent) => {
    e.preventDefault();

    if (!saleBuyerFriendId) {
      setSaleFormError('Select a buyer from your list or add a new buyer first.');
      return;
    }
    const buyer = friendMap.get(saleBuyerFriendId);
    if (!buyer) {
      setSaleFormError('Selected buyer could not be found. Please choose another buyer.');
      return;
    }
    if (!selectedSaleInventoryRow || selectedSaleInventoryRow.availableQty <= 0) {
      setSaleFormError('Select an available item from Inventory.');
      return;
    }

    const qty = Math.floor(Number(saleQuantityStr));
    if (!Number.isFinite(qty) || qty < 1) {
      setSaleFormError('Enter a valid quantity of at least 1.');
      return;
    }
    if (qty > selectedSaleInventoryRow.availableQty) {
      setSaleFormError(
        `Only ${selectedSaleInventoryRow.availableQty} available for "${selectedSaleInventoryRow.item.name}".`
      );
      return;
    }

    const parsedAmount = parseNumericInput(saleAmountStr);
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setSaleFormError('Enter a valid sale amount greater than ₱0.');
      return;
    }

    if (!isValidDateKey(saleDate)) {
      setSaleFormError('Select a valid transaction date.');
      return;
    }

    const now = Date.now();
    const newSale: SellBusinessSale = {
      id: createTransactionId(),
      buyerFriendId: buyer.id,
      buyerName: buyer.name,
      batchId: selectedSaleInventoryRow.batch.id,
      itemId: selectedSaleInventoryRow.item.id,
      itemName: selectedSaleInventoryRow.item.name,
      itemLogoId: selectedSaleInventoryRow.item.logoId,
      quantity: qty,
      unitRetailPrice: selectedSaleInventoryRow.item.retailPrice,
      amount: roundPeso(parsedAmount),
      date: saleDate,
      createdAt: now,
    };

    onSaveBusiness({
      ...business,
      sales: [...sales, newSale],
      updatedAt: now,
    });

    setSellModalOpen(false);
    setSaleFormError(null);
  };

  const handleConfirmDeleteSale = () => {
    if (!pendingDeleteSale) return;
    const remaining = sales.filter((s) => s.id !== pendingDeleteSale.id);
    onSaveBusiness({
      ...business,
      sales: remaining,
      updatedAt: Date.now(),
    });
    if (remaining.length === 0) {
      setSalesModalOpen(false);
    }
    setPendingDeleteSale(null);
  };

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
              {totalAvailableUnits}{' '}
              <span className="text-xs font-sans font-medium text-slate-400">
                {sales.length > 0 ? `/ ${summary.totalUnits} avail` : summary.totalUnits === 1 ? 'pc' : 'pcs'} ·{' '}
                {summary.batchCount} {summary.batchCount === 1 ? 'batch' : 'batches'}
              </span>
            </p>
          </div>
        </div>

        {/* Icon-Only Quick Apps Area (Inventory, Sell Now, & Sales when a sale exists) */}
        <div className="px-5 sm:px-6 py-4 sm:py-5">
          <div className="flex items-start gap-5 flex-wrap">
            <button
              type="button"
              onClick={() => setInventoryModalOpen(true)}
              aria-label={`Open ${business.name} Inventory`}
              className="group flex flex-col items-center gap-1.5 cursor-pointer focus-visible:outline-none"
            >
              <span className="w-14 h-14 rounded-2xl bg-[#FFF6D1] border border-[#F2DC86] text-[#A16207] shadow-[0_6px_16px_-6px_rgba(161,122,12,0.22)] group-hover:scale-[1.04] group-active:scale-[0.98] group-focus-visible:ring-2 group-focus-visible:ring-[#31b5ff]/60 flex items-center justify-center transition-transform">
                <Package className="w-6 h-6" strokeWidth={2} />
              </span>
              <span className="text-xs font-semibold text-slate-700 group-hover:text-slate-900">
                Inventory
              </span>
            </button>

            <button
              type="button"
              onClick={openSellNowModal}
              aria-label={`Open ${business.name} Sell Now POS`}
              className="group flex flex-col items-center gap-1.5 cursor-pointer focus-visible:outline-none"
            >
              <span className="w-14 h-14 rounded-2xl bg-[#E6FAEE] border border-[#86EFAC] text-[#15803D] shadow-[0_6px_16px_-6px_rgba(22,163,74,0.22)] group-hover:scale-[1.04] group-active:scale-[0.98] group-focus-visible:ring-2 group-focus-visible:ring-[#31b5ff]/60 flex items-center justify-center transition-transform">
                <ShoppingCart className="w-6 h-6" strokeWidth={2} />
              </span>
              <span className="text-xs font-semibold text-slate-700 group-hover:text-slate-900">
                Sell Now
              </span>
            </button>

            {sortedSalesDesc.length > 0 && (
              <button
                type="button"
                onClick={() => setSalesModalOpen(true)}
                aria-label={`Open ${business.name} Sales`}
                className="group flex flex-col items-center gap-1.5 cursor-pointer focus-visible:outline-none"
              >
                <span className="w-14 h-14 rounded-2xl bg-[#E0F4FF] border border-[#7DD3FC] text-[#0284C7] shadow-[0_6px_16px_-6px_rgba(2,132,199,0.22)] group-hover:scale-[1.04] group-active:scale-[0.98] group-focus-visible:ring-2 group-focus-visible:ring-[#31b5ff]/60 flex items-center justify-center transition-transform">
                  <TrendingUp className="w-6 h-6" strokeWidth={2} />
                </span>
                <span className="text-xs font-semibold text-slate-700 group-hover:text-slate-900">
                  Sales
                </span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* SALES MODAL (Header KPIs: Total Profit, Total Capital, Total Sales, Items Sold + Sold Items List) */}
      <AnimatePresence>
        {salesModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setSalesModalOpen(false)}
              className="absolute inset-0 bg-slate-900/45 backdrop-blur-[3px]"
            />

            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 12 }}
              transition={{ duration: 0.18 }}
              role="dialog"
              aria-modal="true"
              aria-label={`${business.name} Sales`}
              className="relative z-10 w-full max-w-3xl max-h-[88vh] flex flex-col rounded-[28px] bg-[#F8FAFC] border border-white/80 shadow-2xl overflow-hidden"
            >
              {/* Sales Modal Header */}
              <div className="px-5 sm:px-6 py-4 bg-white border-b border-slate-200/80 flex items-center justify-between gap-3 shrink-0">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-2xl bg-[#E0F4FF] border border-[#7DD3FC] text-[#0284C7] flex items-center justify-center shrink-0">
                    <TrendingUp className="w-5 h-5" strokeWidth={2} />
                  </div>
                  <div className="min-w-0">
                    <h3 className="font-display text-lg font-bold text-slate-900 truncate">
                      Sales
                    </h3>
                    <p className="text-xs text-slate-500 truncate">
                      {business.name} · Sold Items &amp; Profit Summary
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setSalesModalOpen(false)}
                  aria-label="Close Sales window"
                  className="w-9 h-9 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 flex items-center justify-center cursor-pointer shrink-0"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Sales Summary Header Strip */}
              <div className="grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 divide-x divide-slate-200/80 bg-white/95 border-b border-slate-200/80 shrink-0">
                <div className="px-4 sm:px-5 py-3.5">
                  <p className="text-[10.5px] font-semibold uppercase tracking-[0.07em] text-slate-400">
                    Total Profit
                  </p>
                  <p
                    className={`mt-1 font-mono tabular-nums text-base sm:text-lg font-bold ${
                      salesSummary.totalSoldProfit >= 0 ? 'text-[#16A34A]' : 'text-[#ff0000]'
                    }`}
                  >
                    {formatSignedPeso(salesSummary.totalSoldProfit)}
                  </p>
                </div>

                <div className="px-4 sm:px-5 py-3.5">
                  <p className="text-[10.5px] font-semibold uppercase tracking-[0.07em] text-slate-400">
                    Total Capital
                  </p>
                  <p className="mt-1 font-mono tabular-nums text-base sm:text-lg font-bold text-slate-900">
                    {formatPeso(salesSummary.totalSoldCapital)}
                  </p>
                </div>

                <div className="px-4 sm:px-5 py-3.5">
                  <p className="text-[10.5px] font-semibold uppercase tracking-[0.07em] text-slate-400">
                    Total Sales
                  </p>
                  <p className="mt-1 font-mono tabular-nums text-base sm:text-lg font-bold text-[#0284C7]">
                    {formatPeso(salesSummary.totalSalesRevenue)}
                  </p>
                </div>

                <div className="px-4 sm:px-5 py-3.5">
                  <p className="text-[10.5px] font-semibold uppercase tracking-[0.07em] text-slate-400">
                    Items Sold
                  </p>
                  <p className="mt-1 font-mono tabular-nums text-base sm:text-lg font-bold text-slate-900">
                    {salesSummary.totalItemsSold}{' '}
                    <span className="text-xs font-sans font-medium text-slate-400">
                      {salesSummary.totalItemsSold === 1 ? 'pc' : 'pcs'} · {salesSummary.salesCount}{' '}
                      {salesSummary.salesCount === 1 ? 'sale' : 'sales'}
                    </span>
                  </p>
                </div>
              </div>

              {/* Sold Items Transaction List */}
              <div className="flex-1 overflow-y-auto px-5 sm:px-6 py-5">
                {sortedSalesDesc.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-slate-200 bg-white px-5 py-10 text-center space-y-2">
                    <TrendingUp className="w-8 h-8 text-slate-300 mx-auto" />
                    <p className="text-sm font-semibold text-slate-700">No sales recorded yet</p>
                  </div>
                ) : (
                  <div className="rounded-2xl border border-slate-200/85 bg-white overflow-hidden divide-y divide-slate-200/70">
                    {sortedSalesDesc.map((sale) => {
                      const buyer = friendMap.get(sale.buyerFriendId);
                      const qty = Math.max(1, Math.round(Number(sale.quantity) || 1));
                      const saleCapital = roundPeso((Number(sale.unitRetailPrice) || 0) * qty);
                      const realizedProfit = roundPeso(sale.amount - saleCapital);

                      return (
                        <div
                          key={sale.id}
                          className="px-4 py-3.5 flex items-center justify-between gap-3 hover:bg-slate-50/70 transition-colors"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            {buyer ? (
                              <FunnyHumanAvatar
                                logoId={buyer.logoId}
                                className="w-10 h-10 shrink-0"
                              />
                            ) : (
                              <SellItemLogoBadge logoId={sale.itemLogoId} sizeClass="w-10 h-10" />
                            )}

                            <div className="min-w-0">
                              <div className="flex items-center gap-2 flex-wrap">
                                <p className="text-sm font-bold text-slate-900 truncate">
                                  {buyer?.name ?? sale.buyerName}
                                </p>
                                <span className="text-[11px] font-medium text-slate-400">·</span>
                                <span className="inline-flex items-center gap-1 text-xs font-semibold text-slate-700 truncate">
                                  <SellItemLogoBadge
                                    logoId={sale.itemLogoId}
                                    sizeClass="w-5 h-5 rounded-md"
                                    iconClass="w-3 h-3"
                                  />
                                  <span className="truncate">
                                    {sale.itemName}
                                    {qty > 1 ? ` ×${qty}` : ''}
                                  </span>
                                </span>
                              </div>

                              <p className="text-[11px] text-slate-500 mt-0.5 flex items-center gap-1.5 flex-wrap font-mono tabular-nums">
                                <Calendar className="w-3 h-3 text-slate-400 shrink-0" />
                                <span>{formatShortDueDate(sale.date)}</span>
                                <span>·</span>
                                <span>Capital {formatPeso(saleCapital)}</span>
                                <span>·</span>
                                <span
                                  className={
                                    realizedProfit >= 0
                                      ? 'text-[#16A34A] font-semibold'
                                      : 'text-[#ff0000] font-semibold'
                                  }
                                >
                                  Profit {formatSignedPeso(realizedProfit)}
                                </span>
                              </p>
                            </div>
                          </div>

                          <div className="flex items-center gap-2.5 shrink-0">
                            <div className="text-right font-mono tabular-nums">
                              <p className="text-sm sm:text-base font-bold text-slate-900">
                                {formatPeso(sale.amount)}
                              </p>
                              <p className="text-[10px] text-slate-400">Sold</p>
                            </div>
                            <button
                              type="button"
                              onClick={() => setPendingDeleteSale(sale)}
                              aria-label={`Delete sale of ${sale.itemName} to ${
                                buyer?.name ?? sale.buyerName
                              }`}
                              title="Delete sale"
                              className="w-8 h-8 rounded-lg text-slate-400 hover:text-[#ff0000] hover:bg-rose-50 flex items-center justify-center cursor-pointer transition-colors"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* INVENTORY MODAL (Items to Sell List + Add Items to Sell Button) */}
      <AnimatePresence>
        {inventoryModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setInventoryModalOpen(false)}
              className="absolute inset-0 bg-slate-900/45 backdrop-blur-[3px]"
            />

            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 12 }}
              transition={{ duration: 0.18 }}
              role="dialog"
              aria-modal="true"
              aria-label={`${business.name} Inventory`}
              className="relative z-10 w-full max-w-3xl max-h-[88vh] flex flex-col rounded-[28px] bg-[#F8FAFC] border border-white/80 shadow-2xl overflow-hidden"
            >
              {/* Inventory Modal Header */}
              <div className="px-5 sm:px-6 py-4 bg-white border-b border-slate-200/80 flex flex-wrap items-center justify-between gap-3 shrink-0">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-2xl bg-[#FFF6D1] border border-[#F2DC86] text-[#A16207] flex items-center justify-center shrink-0">
                    <Package className="w-5 h-5" strokeWidth={2} />
                  </div>
                  <div className="min-w-0">
                    <h3 className="font-display text-lg font-bold text-slate-900 truncate">
                      Inventory
                    </h3>
                    <p className="text-xs text-slate-500 truncate">
                      {business.name} · Items to Sell
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={openNewBuyItemsModal}
                    className="inline-flex items-center justify-center gap-1.5 px-4 sm:px-5 py-2 min-h-[40px] rounded-full lg-btn-primary text-xs sm:text-sm font-semibold whitespace-nowrap cursor-pointer"
                  >
                    <Plus className="w-4 h-4" strokeWidth={2.5} />
                    Add items to sell
                  </button>

                  <button
                    type="button"
                    onClick={() => setInventoryModalOpen(false)}
                    aria-label="Close Inventory window"
                    className="w-9 h-9 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 flex items-center justify-center cursor-pointer shrink-0"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>
              </div>

              {/* Inventory Modal Body: All Saved Items List */}
              <div className="flex-1 overflow-y-auto px-5 sm:px-6 py-5 space-y-4">
                {allItemsFlattened.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-slate-200 bg-white px-5 py-10 text-center space-y-2.5">
                    <div className="w-12 h-12 rounded-2xl bg-[#FFF6D1] border border-[#F2DC86] text-[#A16207] mx-auto flex items-center justify-center">
                      <Package className="w-5 h-5" />
                    </div>
                    <p className="text-sm font-semibold text-slate-700">No items added yet</p>
                    <p className="text-xs text-slate-500 max-w-sm mx-auto">
                      Click <strong>Add items to sell</strong> to record your first Buy Items batch
                      using your available credit.
                    </p>
                  </div>
                ) : (
                  <div className="rounded-2xl border border-slate-200/85 bg-white overflow-hidden">
                    {/* Desktop Header */}
                    <div className="hidden md:grid grid-cols-[minmax(0,2.2fr)_72px_112px_112px_124px] gap-3 px-4 py-2.5 bg-slate-50/90 border-b border-slate-200/80 text-[11px] font-semibold uppercase tracking-[0.06em] text-slate-400">
                      <span>Item</span>
                      <span className="text-right">Qty</span>
                      <span className="text-right">Retail Price</span>
                      <span className="text-right">Selling Price</span>
                      <span className="text-right">Profit</span>
                    </div>

                    <div className="divide-y divide-slate-200/70">
                      {allItemsFlattened.map(({ item, batch, cardName, soldQty, availableQty, metrics }) => (
                        <div
                          key={`${batch.id}_${item.id}`}
                          className={`px-4 py-3 hover:bg-slate-50/70 transition-colors ${
                            availableQty === 0 ? 'opacity-65' : ''
                          }`}
                        >
                          {/* Desktop Row */}
                          <div className="hidden md:grid grid-cols-[minmax(0,2.2fr)_72px_112px_112px_124px] gap-3 items-center">
                            <div className="flex items-center gap-3 min-w-0">
                              <SellItemLogoBadge logoId={item.logoId} />
                              <div className="min-w-0">
                                <div className="flex items-center gap-2">
                                  <p className="text-sm font-semibold text-slate-900 truncate">
                                    {item.name}
                                  </p>
                                  {availableQty === 0 && (
                                    <span className="text-[10px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded bg-slate-200 text-slate-600 shrink-0">
                                      Sold out
                                    </span>
                                  )}
                                </div>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSelectedRecordBatchId(batch.id);
                                    setRecordsModalOpen(true);
                                  }}
                                  className="text-[11px] text-slate-500 hover:text-[#0284C7] transition-colors cursor-pointer truncate block text-left"
                                >
                                  Batch #{batch.batchNumber} ·{' '}
                                  {formatShortDueDate(batch.purchaseDate)} · {cardName}
                                </button>
                              </div>
                            </div>

                            <div className="text-right font-mono tabular-nums">
                              <p className="text-sm font-semibold text-slate-700">
                                {soldQty > 0 ? `${availableQty}/${item.quantity}` : `×${item.quantity}`}
                              </p>
                              {soldQty > 0 && (
                                <p className="text-[10px] text-slate-400">
                                  {availableQty > 0 ? 'avail' : 'sold'}
                                </p>
                              )}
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
                                  <div className="flex items-center gap-1.5">
                                    <p className="text-sm font-semibold text-slate-900 truncate">
                                      {item.name}
                                    </p>
                                    {availableQty === 0 && (
                                      <span className="text-[9.5px] font-bold uppercase px-1.5 py-0.5 rounded bg-slate-200 text-slate-600 shrink-0">
                                        Sold out
                                      </span>
                                    )}
                                  </div>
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
                                  {soldQty > 0 ? 'Avail' : 'Qty'}
                                </p>
                                <p className="font-mono tabular-nums font-semibold text-slate-800">
                                  {soldQty > 0 ? `${availableQty}/${item.quantity}` : `×${item.quantity}`}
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
                          {summary.itemCount === 1 ? 'item' : 'items'} ({summary.totalUnits} pcs)
                          across <strong>{summary.batchCount}</strong>{' '}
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
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* BUY ITEMS MODAL (1 Submission = 1 Batch / 1 Credit Transaction) */}
      <AnimatePresence>
        {buyModalOpen && (
          <div className="fixed inset-0 z-[60] flex items-center justify-center p-3 sm:p-4">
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
          <div className="fixed inset-0 z-[60] flex items-center justify-center p-3 sm:p-4">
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

      {/* SELL NOW MODAL (Digital POS) */}
      <AnimatePresence>
        {sellModalOpen && (
          <div className="fixed inset-0 z-[60] flex items-center justify-center p-3 sm:p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setSellModalOpen(false)}
              className="absolute inset-0 bg-slate-900/45 backdrop-blur-[3px]"
            />

            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 12 }}
              transition={{ duration: 0.18 }}
              role="dialog"
              aria-modal="true"
              aria-label="Sell Now POS"
              className="relative z-10 w-full max-w-xl max-h-[90vh] flex flex-col rounded-[28px] bg-[#F8FAFC] border border-white/80 shadow-2xl overflow-hidden"
            >
              {/* POS Header */}
              <div className="px-5 sm:px-6 py-4 bg-white border-b border-slate-200/80 flex items-center justify-between gap-3 shrink-0">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-2xl bg-[#E6FAEE] border border-[#86EFAC] text-[#15803D] flex items-center justify-center shrink-0">
                    <ShoppingCart className="w-5 h-5" strokeWidth={2} />
                  </div>
                  <div className="min-w-0">
                    <h3 className="font-display text-lg font-bold text-slate-900 truncate">
                      Sell Now
                    </h3>
                    <p className="text-xs text-slate-500 truncate">
                      {business.name} · Digital POS
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setSellModalOpen(false)}
                  aria-label="Close Sell Now window"
                  className="w-9 h-9 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 flex items-center justify-center cursor-pointer shrink-0"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* POS Form */}
              <form onSubmit={handleAddSale} className="flex flex-col flex-1 min-h-0">
                <div className="flex-1 overflow-y-auto px-5 sm:px-6 py-5 space-y-5">
                  {/* 1. Select Buyer (Friend) + Add Buyer */}
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <label className="text-xs font-semibold text-slate-700">
                        Select Buyer
                      </label>
                      <button
                        type="button"
                        onClick={() => setBuyerFriendModalOpen(true)}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-[#0284C7] hover:underline cursor-pointer"
                      >
                        <UserPlus className="w-3.5 h-3.5" />
                        Add Buyer
                      </button>
                    </div>

                    {friends.length === 0 ? (
                      <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-4 text-center space-y-2">
                        <p className="text-xs text-slate-600">
                          No buyers/friends yet. Add a buyer with an icon to continue.
                        </p>
                        <button
                          type="button"
                          onClick={() => setBuyerFriendModalOpen(true)}
                          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#31b5ff] text-white text-xs font-semibold cursor-pointer"
                        >
                          <UserPlus className="w-3.5 h-3.5" />
                          Add Buyer
                        </button>
                      </div>
                    ) : (
                      <div className="flex items-center gap-2 flex-wrap">
                        {friends.map((friend) => {
                          const isSelected = saleBuyerFriendId === friend.id;
                          return (
                            <button
                              key={friend.id}
                              type="button"
                              onClick={() => {
                                setSaleBuyerFriendId(friend.id);
                                setSaleFormError(null);
                              }}
                              className={`inline-flex items-center gap-2 pl-1.5 pr-3 py-1.5 rounded-2xl border text-left transition-all cursor-pointer ${
                                isSelected
                                  ? 'bg-[#E0F4FF]/80 border-[#31b5ff] ring-2 ring-[#31b5ff]/25 text-slate-900'
                                  : 'bg-white border-slate-200 hover:border-slate-300 text-slate-700'
                              }`}
                            >
                              <FunnyHumanAvatar logoId={friend.logoId} className="w-7 h-7 shrink-0" />
                              <span className="text-xs font-semibold truncate max-w-[130px]">
                                {friend.name}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* 2. Select Available Item from Inventory */}
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <label className="text-xs font-semibold text-slate-700">
                        Select Item from Inventory (Available Only)
                      </label>
                      <span className="text-[11px] font-mono tabular-nums text-slate-400">
                        {availableInventoryItems.length} available
                      </span>
                    </div>

                    {availableInventoryItems.length === 0 ? (
                      <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-5 text-center space-y-2.5">
                        <Package className="w-7 h-7 text-slate-300 mx-auto" />
                        <p className="text-xs font-medium text-slate-600">
                          No available items in Inventory.
                        </p>
                        <button
                          type="button"
                          onClick={() => {
                            setSellModalOpen(false);
                            openNewBuyItemsModal();
                          }}
                          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full lg-btn-primary text-xs font-semibold cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          Add items to sell
                        </button>
                      </div>
                    ) : (
                      <div className="max-h-52 overflow-y-auto space-y-2 pr-0.5">
                        {availableInventoryItems.map((row) => {
                          const isSelected = saleInventoryKey === row.inventoryKey;
                          return (
                            <button
                              key={row.inventoryKey}
                              type="button"
                              onClick={() => handleSelectSaleItem(row.inventoryKey)}
                              className={`w-full p-3 rounded-2xl border text-left transition-all cursor-pointer flex items-center justify-between gap-3 ${
                                isSelected
                                  ? 'bg-[#E6FAEE]/75 border-[#16A34A] ring-2 ring-[#16A34A]/20'
                                  : 'bg-white border-slate-200 hover:border-slate-300'
                              }`}
                            >
                              <div className="flex items-center gap-3 min-w-0">
                                <SellItemLogoBadge logoId={row.item.logoId} sizeClass="w-9 h-9" />
                                <div className="min-w-0">
                                  <p className="text-sm font-bold text-slate-900 truncate">
                                    {row.item.name}
                                  </p>
                                  <p className="text-[11px] text-slate-500 font-mono tabular-nums">
                                    Batch #{row.batch.batchNumber} · {row.availableQty} left
                                  </p>
                                </div>
                              </div>

                              <div className="text-right font-mono tabular-nums shrink-0">
                                <p className="text-sm font-bold text-[#0284C7]">
                                  {formatPeso(row.item.sellingPrice)}
                                </p>
                                <p className="text-[10px] text-slate-400">per pc</p>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* 3. Quantity (if >1 available), Amount, and Transaction Date */}
                  <div
                    className={`grid gap-3.5 ${
                      selectedSaleInventoryRow && selectedSaleInventoryRow.availableQty > 1
                        ? 'grid-cols-1 sm:grid-cols-3'
                        : 'grid-cols-1 sm:grid-cols-2'
                    }`}
                  >
                    {selectedSaleInventoryRow && selectedSaleInventoryRow.availableQty > 1 && (
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                          Quantity (max {selectedSaleInventoryRow.availableQty})
                        </label>
                        <input
                          type="number"
                          min={1}
                          max={selectedSaleInventoryRow.availableQty}
                          step={1}
                          value={saleQuantityStr}
                          onChange={(e) => handleChangeSaleQty(e.target.value)}
                          className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-slate-200 text-sm font-mono tabular-nums font-semibold text-slate-900 focus:outline-none focus:border-[#31b5ff]"
                          required
                        />
                      </div>
                    )}

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                        Amount (₱)
                      </label>
                      <input
                        type="text"
                        inputMode="decimal"
                        placeholder="0.00"
                        value={saleAmountStr}
                        onChange={(e) => {
                          setSaleAmountStr(e.target.value);
                          setSaleFormError(null);
                        }}
                        className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-slate-200 text-sm font-mono tabular-nums font-bold text-slate-900 focus:outline-none focus:border-[#31b5ff]"
                        required
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                        <span className="inline-flex items-center gap-1.5">
                          <Calendar className="w-3.5 h-3.5 text-slate-400" />
                          Transaction Date
                        </span>
                      </label>
                      <input
                        type="date"
                        value={saleDate}
                        onChange={(e) => {
                          setSaleDate(e.target.value);
                          setSaleFormError(null);
                        }}
                        className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-slate-200 text-sm font-medium text-slate-900 focus:outline-none focus:border-[#31b5ff]"
                        required
                      />
                    </div>
                  </div>

                  {saleFormError && (
                    <div className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 flex items-center gap-2 text-xs font-medium text-rose-700">
                      <AlertCircle className="w-4 h-4 shrink-0" />
                      <span>{saleFormError}</span>
                    </div>
                  )}
                </div>

                {/* POS Footer */}
                <div className="px-5 sm:px-6 py-4 bg-white border-t border-slate-200/80 flex items-center justify-between gap-3 shrink-0">
                  <div className="min-w-0">
                    <p className="text-[10.5px] font-semibold uppercase tracking-wider text-slate-400">
                      Sale Total
                    </p>
                    <p className="font-mono tabular-nums text-base sm:text-lg font-bold text-[#16A34A] truncate">
                      {formatPeso(
                        Number.isFinite(parseNumericInput(saleAmountStr)) &&
                          parseNumericInput(saleAmountStr) > 0
                          ? roundPeso(parseNumericInput(saleAmountStr))
                          : 0
                      )}
                    </p>
                  </div>

                  <div className="flex items-center gap-2.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => setSellModalOpen(false)}
                      className="px-4 min-h-[42px] rounded-xl bg-slate-100 hover:bg-slate-200/80 text-slate-600 text-sm font-semibold cursor-pointer transition-colors"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={availableInventoryItems.length === 0 || friends.length === 0}
                      className="px-6 min-h-[42px] rounded-full bg-[#16A34A] hover:bg-[#15803D] text-white text-sm font-semibold shadow-sm cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                    >
                      Add Sale
                    </button>
                  </div>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Inline Quick Add Buyer (Friend) Modal */}
      <FriendModal
        isOpen={buyerFriendModalOpen}
        editingFriend={null}
        onClose={() => setBuyerFriendModalOpen(false)}
        onSave={(friend) => {
          onSaveFriend(friend);
          setSaleBuyerFriendId(friend.id);
          setSaleFormError(null);
        }}
      />

      {/* Confirm Delete Sale Modal */}
      <ConfirmDeleteModal
        isOpen={pendingDeleteSale !== null}
        title="Delete Sale"
        message={
          pendingDeleteSale ? (
            <>
              Delete the sale of{' '}
              <span className="font-semibold text-slate-800">{pendingDeleteSale.itemName}</span> to{' '}
              <span className="font-semibold text-slate-800">
                {friendMap.get(pendingDeleteSale.buyerFriendId)?.name ??
                  pendingDeleteSale.buyerName}
              </span>{' '}
              (<span className="font-mono tabular-nums font-semibold">
                {formatPeso(pendingDeleteSale.amount)}
              </span>
              )? The sold quantity will be returned to available inventory.
            </>
          ) : (
            ''
          )
        }
        onCancel={() => setPendingDeleteSale(null)}
        onConfirm={handleConfirmDeleteSale}
      />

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
