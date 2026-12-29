import React, { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertCircle,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CreditCard,
  Edit2,
  Minimize2,
  Package,
  Plus,
  Receipt,
  ShoppingCart,
  Store,
  Trash2,
  TrendingUp,
  UserPlus,
  X,
} from 'lucide-react';
import {
  FinanceBankTransaction,
  SellBusinessBatch,
  SellBusinessCatalogItem,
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
} from '../utils/cardManagement';
import {
  evaluateCreditCardForTransaction,
  formatCardInterestLabel,
  rankBusinessFundingSources,
} from '../utils/businessCardRanking';
import { formatPeso, parseNumericInput } from '../utils/currency';
import { isValidDateKey } from '../utils/date';
import { FunnyHumanAvatar } from '../utils/funnyHumanLogos';
import { createTransactionId } from '../utils/parser';
import { formatShortDueDate } from '../utils/paymentPriority';
import { recordRecentUse, useSortedByRecentUse } from '../utils/recentUsage';
import {
  computeSellBatchMetrics,
  computeSellBusinessCombinedProfit,
  computeSellBusinessMetrics,
  computeSellItemMetrics,
  filterSellCatalogSuggestions,
  formatSellItemSpec,
  mergeSellBusinessCatalog,
  normalizeSellCatalogKey,
  sanitizeVolumeMl,
  upsertItemsIntoSellCatalog,
} from '../utils/sellBusinessSync';
import {
  SELL_ITEM_LOGO_OPTIONS,
  SellItemLogoBadge,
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
  brand: string;
  volumeMlStr: string;
  quantityStr: string;
  retailPriceStr: string;
  sellingPriceStr: string;
  logoId: SellItemLogoId;
}

function roundPeso(val: number): number {
  return Math.round(val * 100) / 100;
}

function createEmptyDraftItem(prefill?: Partial<DraftBuyItem>): DraftBuyItem {
  return {
    id: createTransactionId(),
    name: prefill?.name ?? '',
    brand: prefill?.brand ?? '',
    volumeMlStr: prefill?.volumeMlStr ?? '',
    quantityStr: prefill?.quantityStr ?? '1',
    retailPriceStr: prefill?.retailPriceStr ?? '',
    sellingPriceStr: prefill?.sellingPriceStr ?? '',
    logoId: prefill?.logoId ?? 'perfume',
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
  const [activeSuggestionItemId, setActiveSuggestionItemId] = useState<string | null>(null);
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
  const combinedProfit = useMemo(
    () => computeSellBusinessCombinedProfit(business),
    [business]
  );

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

  const mergedCatalog = useMemo(
    () => mergeSellBusinessCatalog(business.catalog, business.batches),
    [business.catalog, business.batches]
  );

  const batchItemSpecMap = useMemo(() => {
    const map = new Map<string, { brand?: string; volumeMl?: number }>();
    for (const batch of business.batches) {
      for (const item of batch.items) {
        if (item.brand || item.volumeMl !== undefined) {
          map.set(`${batch.id}::${item.id}`, {
            brand: item.brand,
            volumeMl: item.volumeMl,
          });
        }
      }
    }
    return map;
  }, [business.batches]);

  const catalogByKey = useMemo(() => {
    const map = new Map<string, SellBusinessCatalogItem>();
    for (const c of mergedCatalog) {
      map.set(normalizeSellCatalogKey(c.name, c.brand, c.volumeMl), c);
    }
    return map;
  }, [mergedCatalog]);

  const totalAvailableByCatalogKey = useMemo(() => {
    const map = new Map<string, number>();
    for (const row of allItemsFlattened) {
      const key = normalizeSellCatalogKey(row.item.name, row.item.brand, row.item.volumeMl);
      map.set(key, (map.get(key) ?? 0) + row.availableQty);
    }
    return map;
  }, [allItemsFlattened]);

  const latestZeroStockRowKeyByCatalogKey = useMemo(() => {
    const map = new Map<string, string>();
    for (const row of allItemsFlattened) {
      const catKey = normalizeSellCatalogKey(row.item.name, row.item.brand, row.item.volumeMl);
      if ((totalAvailableByCatalogKey.get(catKey) ?? 0) === 0 && !map.has(catKey)) {
        map.set(catKey, row.inventoryKey);
      }
    }
    return map;
  }, [allItemsFlattened, totalAvailableByCatalogKey]);

  const zeroStockCatalogItems = useMemo(() => {
    const presentKeys = new Set(
      allItemsFlattened.map((row) =>
        normalizeSellCatalogKey(row.item.name, row.item.brand, row.item.volumeMl)
      )
    );
    return mergedCatalog.filter(
      (catItem) =>
        !presentKeys.has(normalizeSellCatalogKey(catItem.name, catItem.brand, catItem.volumeMl))
    );
  }, [allItemsFlattened, mergedCatalog]);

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
      ...(selectedSaleInventoryRow.item.brand
        ? { itemBrand: selectedSaleInventoryRow.item.brand }
        : {}),
      ...(selectedSaleInventoryRow.item.volumeMl !== undefined
        ? { itemVolumeMl: selectedSaleInventoryRow.item.volumeMl }
        : {}),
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

  const sortedFriends = useSortedByRecentUse(friends, 'friend');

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

  // Real-time Available Credit per credit card, ordered best-card-first
  // based on statement date, farthest due date, and lowest interest
  const cardOptions = useMemo(() => {
    const filteredTxs = editingBatchId
      ? transactions.filter((t) => t.sellBatchId !== editingBatchId)
      : transactions;
    const filteredFinTxs = editingBatchId
      ? financeTransactions.filter((ft) => ft.sellBatchId !== editingBatchId)
      : financeTransactions;
    const txDate = isValidDateKey(purchaseDate) ? purchaseDate : todayKey;

    const evaluated = creditCards.map((card) => {
      const rt = computeRealTimeCreditCardAvailable(
        card,
        filteredTxs,
        filteredFinTxs,
        todayKey,
        hiddenIds
      );
      const evalInfo = evaluateCreditCardForTransaction(
        card,
        txDate,
        rt.availableCredit,
        rt.creditLimit,
        liveBuyTotals.totalCardCharge
      );
      return {
        id: card.id,
        name: card.name,
        card,
        creditLimit: rt.creditLimit,
        availableCredit: rt.availableCredit,
        ...evalInfo,
      };
    });

    return rankBusinessFundingSources(evaluated);
  }, [
    creditCards,
    transactions,
    financeTransactions,
    todayKey,
    purchaseDate,
    liveBuyTotals.totalCardCharge,
    hiddenIds,
    editingBatchId,
  ]);

  const openNewBuyItemsModal = (prefillItem?: {
    name: string;
    brand?: string;
    volumeMl?: number;
    logoId: SellItemLogoId;
    retailPrice: number;
    sellingPrice: number;
  }) => {
    setEditingBatchId(null);
    setPurchaseDate(todayKey);
    setShippingFeeStr('');
    const bestForToday = rankBusinessFundingSources(
      creditCards.map((card) => {
        const rt = computeRealTimeCreditCardAvailable(
          card,
          transactions,
          financeTransactions,
          todayKey,
          hiddenIds
        );
        return {
          id: card.id,
          name: card.name,
          card,
          creditLimit: rt.creditLimit,
          availableCredit: rt.availableCredit,
          ...evaluateCreditCardForTransaction(
            card,
            todayKey,
            rt.availableCredit,
            rt.creditLimit,
            0
          ),
        };
      })
    );
    setSelectedCardId(bestForToday[0]?.card.id ?? '');
    setDraftItems([
      prefillItem
        ? createEmptyDraftItem({
            name: prefillItem.name,
            brand: prefillItem.brand ?? '',
            volumeMlStr: prefillItem.volumeMl !== undefined ? String(prefillItem.volumeMl) : '',
            logoId: prefillItem.logoId,
            retailPriceStr: prefillItem.retailPrice > 0 ? String(prefillItem.retailPrice) : '',
            sellingPriceStr: prefillItem.sellingPrice > 0 ? String(prefillItem.sellingPrice) : '',
          })
        : createEmptyDraftItem(),
    ]);
    setOpenLogoPickerItemId(null);
    setActiveSuggestionItemId(null);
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
            brand: item.brand ?? '',
            volumeMlStr: item.volumeMl !== undefined ? String(item.volumeMl) : '',
            quantityStr: String(item.quantity),
            retailPriceStr: String(item.retailPrice),
            sellingPriceStr: String(item.sellingPrice),
            logoId: item.logoId,
          }))
        : [createEmptyDraftItem()]
    );
    setOpenLogoPickerItemId(null);
    setActiveSuggestionItemId(null);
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

  const handleApplyCatalogSuggestion = (itemId: string, suggestion: SellBusinessCatalogItem) => {
    handleUpdateDraftItem(itemId, {
      name: suggestion.name,
      brand: suggestion.brand ?? '',
      volumeMlStr: suggestion.volumeMl !== undefined ? String(suggestion.volumeMl) : '',
      logoId: suggestion.logoId,
      retailPriceStr: suggestion.retailPrice > 0 ? String(suggestion.retailPrice) : '',
      sellingPriceStr: suggestion.sellingPrice > 0 ? String(suggestion.sellingPrice) : '',
    });
    setActiveSuggestionItemId(null);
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
    if (activeSuggestionItemId === itemId) {
      setActiveSuggestionItemId(null);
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
      const brand = draft.brand.trim().slice(0, 80);
      let volumeMl: number | undefined;
      if (draft.volumeMlStr.trim()) {
        const parsedMl = parseNumericInput(draft.volumeMlStr);
        const cleanMl = sanitizeVolumeMl(parsedMl);
        if (cleanMl === undefined) {
          setBuyFormError(`Enter a valid ml volume greater than 0 for "${name}".`);
          return;
        }
        volumeMl = cleanMl;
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
        ...(brand ? { brand } : {}),
        ...(volumeMl !== undefined ? { volumeMl } : {}),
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

    const nextCatalog = upsertItemsIntoSellCatalog(
      business.catalog,
      business.batches,
      validatedItems,
      now
    );

    onSaveBusiness({
      ...business,
      batches: nextBatches,
      catalog: nextCatalog,
      updatedAt: now,
    });

    setBuyModalOpen(false);
    setEditingBatchId(null);
    setActiveSuggestionItemId(null);
    setBuyFormError(null);
  };

  const handleConfirmDeleteBatch = () => {
    if (!pendingDeleteBatch) return;
    const now = Date.now();
    const remaining = business.batches.filter((b) => b.id !== pendingDeleteBatch.id);
    const preservedCatalog = upsertItemsIntoSellCatalog(
      business.catalog,
      business.batches,
      pendingDeleteBatch.items,
      now
    );
    onSaveBusiness({
      ...business,
      batches: remaining,
      catalog: preservedCatalog,
      updatedAt: now,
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
        className="w-full rounded-[22px] lg-sheet lg-refract-edge px-3.5 sm:px-4 py-3 flex items-center justify-between gap-3 cursor-pointer hover:bg-white/80 transition-colors"
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-[#FFF6D1] border border-[#F2DC86] text-[#A16207] flex items-center justify-center shrink-0">
            <Store className="w-4 h-4" strokeWidth={2} />
          </div>
          <div className="min-w-0">
            <h2 className="font-display text-sm sm:text-base font-bold text-slate-900 truncate">
              {business.name}
            </h2>
            <p className="text-[11px] text-slate-500 truncate tabular-nums">
              {totalAvailableUnits} avail · {summary.batchCount}{' '}
              {summary.batchCount === 1 ? 'batch' : 'batches'}
            </p>
          </div>
        </div>

        <div className="text-right shrink-0">
          <p className="text-[10px] font-semibold uppercase tracking-[0.06em] text-slate-400">
            Profit
          </p>
          <p
            className={`font-mono tabular-nums text-sm font-bold ${
              combinedProfit >= 0 ? 'text-[#16A34A]' : 'text-[#ff0000]'
            }`}
          >
            {formatSignedPeso(combinedProfit)}
          </p>
        </div>
      </div>
    );
  }

  return (
    <>
      <div className="rounded-[24px] lg-sheet lg-refract-edge overflow-hidden">
        {/* Compact Header */}
        <div className="px-4 py-3 border-b border-white/65 flex items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5 min-w-0 flex-1">
            <div className="w-9 h-9 rounded-xl bg-[#FFF6D1] border border-[#F2DC86] text-[#A16207] flex items-center justify-center shrink-0">
              <Store className="w-4 h-4" strokeWidth={2} />
            </div>

            <div className="min-w-0 flex-1">
              {isRenaming ? (
                <form onSubmit={handleCommitRename} className="flex items-center gap-1.5 flex-wrap">
                  <input
                    type="text"
                    value={renameDraft}
                    onChange={(e) => setRenameDraft(e.target.value)}
                    autoFocus
                    maxLength={120}
                    className="px-2.5 py-1 rounded-lg bg-white border border-slate-300 text-sm font-bold text-slate-900 focus:outline-none focus:border-[#31b5ff]"
                  />
                  <button
                    type="submit"
                    className="w-7 h-7 rounded-lg bg-[#31b5ff] text-white flex items-center justify-center cursor-pointer"
                    aria-label="Save business name"
                  >
                    <Check className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setRenameDraft(business.name);
                      setIsRenaming(false);
                    }}
                    className="w-7 h-7 rounded-lg bg-slate-100 text-slate-500 flex items-center justify-center cursor-pointer"
                    aria-label="Cancel rename"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </form>
              ) : (
                <div className="flex items-center gap-1.5 min-w-0">
                  <h2 className="font-display text-base sm:text-lg font-bold tracking-tight text-slate-900 truncate">
                    {business.name}
                  </h2>
                  <button
                    type="button"
                    onClick={() => {
                      setRenameDraft(business.name);
                      setIsRenaming(true);
                    }}
                    aria-label={`Rename ${business.name}`}
                    title="Rename business"
                    className="w-6 h-6 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 inline-flex items-center justify-center shrink-0 cursor-pointer transition-colors"
                  >
                    <Edit2 className="w-3 h-3" />
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Compact Header Controls */}
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                setSelectedRecordBatchId(null);
                setRecordsModalOpen(true);
              }}
              aria-label="Transaction Records"
              title={
                summary.batchCount > 0
                  ? `Transaction Records (${summary.batchCount})`
                  : 'Transaction Records'
              }
              className="w-8 h-8 rounded-lg bg-white/80 hover:bg-white border border-slate-200/90 text-[#0284C7] hover:text-[#0369A1] flex items-center justify-center cursor-pointer transition-colors"
            >
              <Receipt className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              onClick={onToggleMinimize}
              title="Minimize business sheet"
              aria-label={`Minimize ${business.name}`}
              className="w-8 h-8 rounded-lg bg-white/80 hover:bg-white border border-slate-200/90 text-slate-500 hover:text-slate-900 flex items-center justify-center cursor-pointer transition-colors"
            >
              <Minimize2 className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              onClick={() => setConfirmDeleteBusinessOpen(true)}
              title="Delete business"
              aria-label={`Delete ${business.name}`}
              className="w-8 h-8 rounded-lg bg-white/80 hover:bg-rose-50 border border-slate-200/90 text-slate-400 hover:text-[#ff0000] flex items-center justify-center cursor-pointer transition-colors"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Compact 4-Metric KPI Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 divide-x divide-slate-200/80 border-b border-slate-200/80 bg-slate-50/50">
          <div className="px-3.5 py-2.5">
            <p className="text-[10px] font-semibold uppercase tracking-[0.07em] text-slate-400">
              Profit
            </p>
            <p
              className={`mt-0.5 font-mono tabular-nums text-sm sm:text-base font-bold ${
                combinedProfit >= 0 ? 'text-[#16A34A]' : 'text-[#ff0000]'
              }`}
            >
              {formatSignedPeso(combinedProfit)}
            </p>
          </div>

          <div className="px-3.5 py-2.5">
            <p className="text-[10px] font-semibold uppercase tracking-[0.07em] text-slate-400">
              Capital
            </p>
            <p className="mt-0.5 font-mono tabular-nums text-sm sm:text-base font-bold text-slate-900">
              {formatPeso(summary.totalCapitalCost)}
            </p>
          </div>

          <div className="px-3.5 py-2.5">
            <p className="text-[10px] font-semibold uppercase tracking-[0.07em] text-slate-400">
              Est. Value
            </p>
            <p className="mt-0.5 font-mono tabular-nums text-sm sm:text-base font-bold text-[#0284C7]">
              {formatPeso(summary.totalFutureRevenue)}
            </p>
          </div>

          <div className="px-3.5 py-2.5">
            <p className="text-[10px] font-semibold uppercase tracking-[0.07em] text-slate-400">
              Stock
            </p>
            <p className="mt-0.5 font-mono tabular-nums text-sm sm:text-base font-bold text-slate-900">
              {totalAvailableUnits}
              <span className="text-[11px] font-sans font-medium text-slate-400 ml-1">
                {sales.length > 0 ? `/ ${summary.totalUnits}` : 'pcs'}
              </span>
            </p>
          </div>
        </div>

        {/* Compact Quick Apps Row */}
        <div className="px-4 py-3">
          <div className="flex items-start gap-4 flex-wrap">
            <button
              type="button"
              onClick={() => setInventoryModalOpen(true)}
              aria-label={`Open ${business.name} Inventory`}
              className="group flex flex-col items-center gap-1 cursor-pointer focus-visible:outline-none"
            >
              <span className="w-11 h-11 rounded-xl bg-[#FFF6D1] border border-[#F2DC86] text-[#A16207] group-hover:scale-[1.04] group-active:scale-[0.98] group-focus-visible:ring-2 group-focus-visible:ring-[#31b5ff]/60 flex items-center justify-center transition-transform">
                <Package className="w-5 h-5" strokeWidth={2} />
              </span>
              <span className="text-[11px] font-semibold text-slate-700 group-hover:text-slate-900">
                Inventory
              </span>
            </button>

            <button
              type="button"
              onClick={openSellNowModal}
              aria-label={`Open ${business.name} Sell Now`}
              className="group flex flex-col items-center gap-1 cursor-pointer focus-visible:outline-none"
            >
              <span className="w-11 h-11 rounded-xl bg-[#E6FAEE] border border-[#86EFAC] text-[#15803D] group-hover:scale-[1.04] group-active:scale-[0.98] group-focus-visible:ring-2 group-focus-visible:ring-[#31b5ff]/60 flex items-center justify-center transition-transform">
                <ShoppingCart className="w-5 h-5" strokeWidth={2} />
              </span>
              <span className="text-[11px] font-semibold text-slate-700 group-hover:text-slate-900">
                Sell Now
              </span>
            </button>

            {sortedSalesDesc.length > 0 && (
              <button
                type="button"
                onClick={() => setSalesModalOpen(true)}
                aria-label={`Open ${business.name} Sales`}
                className="group flex flex-col items-center gap-1 cursor-pointer focus-visible:outline-none"
              >
                <span className="w-11 h-11 rounded-xl bg-[#E0F4FF] border border-[#7DD3FC] text-[#0284C7] group-hover:scale-[1.04] group-active:scale-[0.98] group-focus-visible:ring-2 group-focus-visible:ring-[#31b5ff]/60 flex items-center justify-center transition-transform">
                  <TrendingUp className="w-5 h-5" strokeWidth={2} />
                </span>
                <span className="text-[11px] font-semibold text-slate-700 group-hover:text-slate-900">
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
              <div className="px-4 py-3 bg-white border-b border-slate-200/80 flex items-center justify-between gap-2.5 shrink-0">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-8 h-8 rounded-xl bg-[#E0F4FF] border border-[#7DD3FC] text-[#0284C7] flex items-center justify-center shrink-0">
                    <TrendingUp className="w-4 h-4" strokeWidth={2} />
                  </div>
                  <div className="min-w-0">
                    <h3 className="font-display text-base font-bold text-slate-900 truncate">
                      Sales
                    </h3>
                    <p className="text-[11px] text-slate-500 truncate">{business.name}</p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setSalesModalOpen(false)}
                  aria-label="Close Sales window"
                  className="w-8 h-8 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 flex items-center justify-center cursor-pointer shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Sales Summary Header Strip */}
              <div className="grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 divide-x divide-slate-200/80 bg-white/95 border-b border-slate-200/80 shrink-0">
                <div className="px-3.5 py-2.5">
                  <p className="text-[10px] font-semibold uppercase tracking-[0.06em] text-slate-400">
                    Profit
                  </p>
                  <p
                    className={`mt-0.5 font-mono tabular-nums text-sm sm:text-base font-bold ${
                      salesSummary.totalSoldProfit >= 0 ? 'text-[#16A34A]' : 'text-[#ff0000]'
                    }`}
                  >
                    {formatSignedPeso(salesSummary.totalSoldProfit)}
                  </p>
                </div>

                <div className="px-3.5 py-2.5">
                  <p className="text-[10px] font-semibold uppercase tracking-[0.06em] text-slate-400">
                    Capital
                  </p>
                  <p className="mt-0.5 font-mono tabular-nums text-sm sm:text-base font-bold text-slate-900">
                    {formatPeso(salesSummary.totalSoldCapital)}
                  </p>
                </div>

                <div className="px-3.5 py-2.5">
                  <p className="text-[10px] font-semibold uppercase tracking-[0.06em] text-slate-400">
                    Sales
                  </p>
                  <p className="mt-0.5 font-mono tabular-nums text-sm sm:text-base font-bold text-[#0284C7]">
                    {formatPeso(salesSummary.totalSalesRevenue)}
                  </p>
                </div>

                <div className="px-3.5 py-2.5">
                  <p className="text-[10px] font-semibold uppercase tracking-[0.06em] text-slate-400">
                    Sold
                  </p>
                  <p className="mt-0.5 font-mono tabular-nums text-sm sm:text-base font-bold text-slate-900">
                    {salesSummary.totalItemsSold}
                    <span className="text-[11px] font-sans font-medium text-slate-400 ml-1">
                      pcs
                    </span>
                  </p>
                </div>
              </div>

              {/* Sold Items Transaction List */}
              <div className="flex-1 overflow-y-auto px-4 py-3.5">
                {sortedSalesDesc.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-slate-200 bg-white px-4 py-7 text-center">
                    <p className="text-xs font-semibold text-slate-600">No sales yet</p>
                  </div>
                ) : (
                  <div className="rounded-xl border border-slate-200/85 bg-white overflow-hidden divide-y divide-slate-200/70">
                    {sortedSalesDesc.map((sale) => {
                      const buyer = friendMap.get(sale.buyerFriendId);
                      const qty = Math.max(1, Math.round(Number(sale.quantity) || 1));
                      const saleCapital = roundPeso((Number(sale.unitRetailPrice) || 0) * qty);
                      const realizedProfit = roundPeso(sale.amount - saleCapital);
                      const fallbackSpec = batchItemSpecMap.get(`${sale.batchId}::${sale.itemId}`);
                      const specText = formatSellItemSpec(
                        sale.itemBrand ?? fallbackSpec?.brand,
                        sale.itemVolumeMl ?? fallbackSpec?.volumeMl
                      );

                      return (
                        <div
                          key={sale.id}
                          className="px-3.5 py-2.5 flex items-center justify-between gap-2.5 hover:bg-slate-50/70 transition-colors"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            {buyer ? (
                              <FunnyHumanAvatar
                                logoId={buyer.logoId}
                                className="w-8 h-8 shrink-0"
                              />
                            ) : (
                              <SellItemLogoBadge logoId={sale.itemLogoId} sizeClass="w-8 h-8" />
                            )}

                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <p className="text-xs sm:text-sm font-bold text-slate-900 truncate">
                                  {buyer?.name ?? sale.buyerName}
                                </p>
                                <span className="text-[11px] text-slate-400">·</span>
                                <span className="text-xs font-medium text-slate-700 truncate">
                                  {sale.itemName}
                                  {qty > 1 ? ` ×${qty}` : ''}
                                </span>
                                {specText && (
                                  <span className="text-[11px] text-slate-400 truncate">
                                    ({specText})
                                  </span>
                                )}
                              </div>

                              <p className="text-[11px] text-slate-500 mt-0.5 flex items-center gap-1.5 flex-wrap font-mono tabular-nums">
                                <span>{formatShortDueDate(sale.date)}</span>
                                <span>·</span>
                                <span
                                  className={
                                    realizedProfit >= 0
                                      ? 'text-[#16A34A] font-semibold'
                                      : 'text-[#ff0000] font-semibold'
                                  }
                                >
                                  {formatSignedPeso(realizedProfit)}
                                </span>
                              </p>
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            <span className="font-mono tabular-nums text-xs sm:text-sm font-bold text-slate-900">
                              {formatPeso(sale.amount)}
                            </span>
                            <button
                              type="button"
                              onClick={() => setPendingDeleteSale(sale)}
                              aria-label={`Delete sale of ${sale.itemName} to ${
                                buyer?.name ?? sale.buyerName
                              }`}
                              title="Delete sale"
                              className="w-7 h-7 rounded-lg text-slate-400 hover:text-[#ff0000] hover:bg-rose-50 flex items-center justify-center cursor-pointer transition-colors"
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
              <div className="px-4 py-3 bg-white border-b border-slate-200/80 flex items-center justify-between gap-2.5 shrink-0">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-8 h-8 rounded-xl bg-[#FFF6D1] border border-[#F2DC86] text-[#A16207] flex items-center justify-center shrink-0">
                    <Package className="w-4 h-4" strokeWidth={2} />
                  </div>
                  <div className="min-w-0">
                    <h3 className="font-display text-base font-bold text-slate-900 truncate">
                      Inventory
                    </h3>
                    <p className="text-[11px] text-slate-500 truncate">{business.name}</p>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => openNewBuyItemsModal()}
                    className="inline-flex items-center justify-center gap-1 px-3.5 py-1.5 min-h-[34px] rounded-full lg-btn-primary text-xs font-semibold whitespace-nowrap cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" strokeWidth={2.5} />
                    Add items
                  </button>

                  <button
                    type="button"
                    onClick={() => setInventoryModalOpen(false)}
                    aria-label="Close Inventory window"
                    className="w-8 h-8 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 flex items-center justify-center cursor-pointer shrink-0"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Inventory Modal Body: All Saved Items List (including 0-stock & remembered catalog items) */}
              <div className="flex-1 overflow-y-auto px-4 py-3.5">
                {allItemsFlattened.length === 0 && zeroStockCatalogItems.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-slate-200 bg-white px-4 py-8 text-center">
                    <p className="text-xs font-semibold text-slate-600">No items yet</p>
                  </div>
                ) : (
                  <div className="rounded-xl border border-slate-200/85 bg-white overflow-hidden">
                    {/* Desktop Header */}
                    <div className="hidden md:grid grid-cols-[minmax(0,2.2fr)_64px_96px_96px_108px] gap-2.5 px-3.5 py-2 bg-slate-50/90 border-b border-slate-200/80 text-[10px] font-semibold uppercase tracking-[0.06em] text-slate-400">
                      <span>Item</span>
                      <span className="text-right">Qty</span>
                      <span className="text-right">Retail</span>
                      <span className="text-right">Sell</span>
                      <span className="text-right">Profit</span>
                    </div>

                    <div className="divide-y divide-slate-200/70">
                      {allItemsFlattened.map(({ inventoryKey, item, batch, cardName, soldQty, availableQty, metrics }) => {
                        const specText = formatSellItemSpec(item.brand, item.volumeMl);
                        const catKey = normalizeSellCatalogKey(item.name, item.brand, item.volumeMl);
                        const showRestock =
                          availableQty === 0 &&
                          latestZeroStockRowKeyByCatalogKey.get(catKey) === inventoryKey;
                        const restockSource = catalogByKey.get(catKey) ?? item;
                        return (
                          <div
                            key={`${batch.id}_${item.id}`}
                            className={`px-3.5 py-2.5 hover:bg-slate-50/70 transition-colors ${
                              availableQty === 0 ? 'bg-slate-50/40' : ''
                            }`}
                          >
                            {/* Desktop Row */}
                            <div className="hidden md:grid grid-cols-[minmax(0,2.2fr)_64px_96px_96px_108px] gap-2.5 items-center">
                              <div className="flex items-center gap-2.5 min-w-0">
                                <SellItemLogoBadge logoId={item.logoId} sizeClass="w-8 h-8" iconClass="w-4 h-4" />
                                <div className="min-w-0">
                                  <div className="flex items-center gap-1.5">
                                    <p
                                      className={`text-xs sm:text-sm font-semibold truncate ${
                                        availableQty === 0 ? 'text-slate-500' : 'text-slate-900'
                                      }`}
                                    >
                                      {item.name}
                                    </p>
                                    {availableQty === 0 && (
                                      <span className="text-[9.5px] font-bold uppercase px-1.5 py-0.5 rounded bg-slate-200 text-slate-600 shrink-0">
                                        0 stock
                                      </span>
                                    )}
                                  </div>
                                  <div className="flex items-center gap-1.5 min-w-0 text-[11px] text-slate-400">
                                    {specText && (
                                      <>
                                        <span className="font-medium text-slate-500 truncate">
                                          {specText}
                                        </span>
                                        <span className="shrink-0">·</span>
                                      </>
                                    )}
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setSelectedRecordBatchId(batch.id);
                                        setRecordsModalOpen(true);
                                      }}
                                      className="hover:text-[#0284C7] transition-colors cursor-pointer truncate text-left"
                                    >
                                      #{batch.batchNumber} · {formatShortDueDate(batch.purchaseDate)} · {cardName}
                                    </button>
                                  </div>
                                </div>
                              </div>

                              <div className="text-right font-mono tabular-nums text-xs font-semibold text-slate-700">
                                {soldQty > 0 ? `${availableQty}/${item.quantity}` : `×${item.quantity}`}
                              </div>

                              <div className="text-right font-mono tabular-nums text-xs font-semibold text-slate-800">
                                {formatPeso(item.retailPrice)}
                              </div>

                              <div className="text-right font-mono tabular-nums text-xs font-semibold text-[#0284C7]">
                                {formatPeso(item.sellingPrice)}
                              </div>

                              <div className="text-right font-mono tabular-nums flex items-center justify-end gap-1.5">
                                {showRestock ? (
                                  <button
                                    type="button"
                                    onClick={() => openNewBuyItemsModal(restockSource)}
                                    className="px-2 py-1 rounded-lg bg-[#E0F4FF] hover:bg-[#CBEBFF] text-[#0284C7] font-sans text-[11px] font-semibold cursor-pointer transition-colors"
                                  >
                                    Restock
                                  </button>
                                ) : (
                                  <p
                                    className={`text-xs sm:text-sm font-bold ${
                                      metrics.profitTotal >= 0 ? 'text-[#16A34A]' : 'text-[#ff0000]'
                                    }`}
                                  >
                                    {formatSignedPeso(metrics.profitTotal)}
                                  </p>
                                )}
                              </div>
                            </div>

                            {/* Mobile Compact Row */}
                            <div className="md:hidden space-y-1.5">
                              <div className="flex items-center justify-between gap-2">
                                <div className="flex items-center gap-2 min-w-0">
                                  <SellItemLogoBadge logoId={item.logoId} sizeClass="w-8 h-8" iconClass="w-4 h-4" />
                                  <div className="min-w-0">
                                    <div className="flex items-center gap-1.5">
                                      <p
                                        className={`text-xs font-semibold truncate ${
                                          availableQty === 0 ? 'text-slate-500' : 'text-slate-900'
                                        }`}
                                      >
                                        {item.name}
                                      </p>
                                      {availableQty === 0 && (
                                        <span className="text-[9px] font-bold uppercase px-1 py-0.5 rounded bg-slate-200 text-slate-600 shrink-0">
                                          0 stock
                                        </span>
                                      )}
                                    </div>
                                    <div className="flex items-center gap-1 text-[10.5px] text-slate-400 truncate">
                                      {specText && (
                                        <>
                                          <span className="font-medium text-slate-500 truncate">
                                            {specText}
                                          </span>
                                          <span>·</span>
                                        </>
                                      )}
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setSelectedRecordBatchId(batch.id);
                                          setRecordsModalOpen(true);
                                        }}
                                        className="hover:text-[#0284C7] cursor-pointer text-left truncate"
                                      >
                                        #{batch.batchNumber} · {cardName}
                                      </button>
                                    </div>
                                  </div>
                                </div>

                                {showRestock ? (
                                  <button
                                    type="button"
                                    onClick={() => openNewBuyItemsModal(restockSource)}
                                    className="px-2 py-1 rounded-lg bg-[#E0F4FF] hover:bg-[#CBEBFF] text-[#0284C7] text-[11px] font-semibold shrink-0 cursor-pointer transition-colors"
                                  >
                                    Restock
                                  </button>
                                ) : (
                                  <p
                                    className={`font-mono tabular-nums text-xs font-bold shrink-0 ${
                                      metrics.profitTotal >= 0 ? 'text-[#16A34A]' : 'text-[#ff0000]'
                                    }`}
                                  >
                                    {formatSignedPeso(metrics.profitTotal)}
                                  </p>
                                )}
                              </div>

                              <div className="flex items-center justify-between gap-2 rounded-lg bg-slate-50/90 px-2.5 py-1.5 text-[11px] font-mono tabular-nums">
                                <span className="text-slate-600">
                                  {soldQty > 0 ? `${availableQty}/${item.quantity}` : `×${item.quantity}`}
                                </span>
                                <span className="text-slate-600">
                                  {formatPeso(item.retailPrice)} →{' '}
                                  <strong className="text-[#0284C7]">{formatPeso(item.sellingPrice)}</strong>
                                </span>
                              </div>
                            </div>
                          </div>
                        );
                      })}

                      {/* Remembered Catalog Items with 0 Stock (e.g., after batch deletion) */}
                      {zeroStockCatalogItems.map((catItem) => {
                        const specText = formatSellItemSpec(catItem.brand, catItem.volumeMl);
                        return (
                          <div
                            key={`catalog_${catItem.id}`}
                            className="px-3.5 py-2.5 bg-slate-50/40 hover:bg-slate-50/80 transition-colors"
                          >
                            {/* Desktop Row */}
                            <div className="hidden md:grid grid-cols-[minmax(0,2.2fr)_64px_96px_96px_108px] gap-2.5 items-center">
                              <div className="flex items-center gap-2.5 min-w-0">
                                <SellItemLogoBadge logoId={catItem.logoId} sizeClass="w-8 h-8" iconClass="w-4 h-4" />
                                <div className="min-w-0">
                                  <div className="flex items-center gap-1.5">
                                    <p className="text-xs sm:text-sm font-semibold text-slate-500 truncate">
                                      {catItem.name}
                                    </p>
                                    <span className="text-[9.5px] font-bold uppercase px-1.5 py-0.5 rounded bg-slate-200 text-slate-600 shrink-0">
                                      0 stock
                                    </span>
                                  </div>
                                  {specText && (
                                    <p className="text-[11px] font-medium text-slate-400 truncate">
                                      {specText}
                                    </p>
                                  )}
                                </div>
                              </div>

                              <div className="text-right font-mono tabular-nums text-xs font-semibold text-slate-400">
                                0
                              </div>

                              <div className="text-right font-mono tabular-nums text-xs font-semibold text-slate-500">
                                {formatPeso(catItem.retailPrice)}
                              </div>

                              <div className="text-right font-mono tabular-nums text-xs font-semibold text-slate-500">
                                {formatPeso(catItem.sellingPrice)}
                              </div>

                              <div className="text-right">
                                <button
                                  type="button"
                                  onClick={() => openNewBuyItemsModal(catItem)}
                                  className="px-2 py-1 rounded-lg bg-[#E0F4FF] hover:bg-[#CBEBFF] text-[#0284C7] text-[11px] font-semibold cursor-pointer transition-colors"
                                >
                                  Restock
                                </button>
                              </div>
                            </div>

                            {/* Mobile Row */}
                            <div className="md:hidden space-y-1.5">
                              <div className="flex items-center justify-between gap-2">
                                <div className="flex items-center gap-2 min-w-0">
                                  <SellItemLogoBadge logoId={catItem.logoId} sizeClass="w-8 h-8" iconClass="w-4 h-4" />
                                  <div className="min-w-0">
                                    <div className="flex items-center gap-1.5">
                                      <p className="text-xs font-semibold text-slate-500 truncate">
                                        {catItem.name}
                                      </p>
                                      <span className="text-[9px] font-bold uppercase px-1 py-0.5 rounded bg-slate-200 text-slate-600 shrink-0">
                                        0 stock
                                      </span>
                                    </div>
                                    {specText && (
                                      <p className="text-[10.5px] font-medium text-slate-400 truncate">
                                        {specText}
                                      </p>
                                    )}
                                  </div>
                                </div>

                                <button
                                  type="button"
                                  onClick={() => openNewBuyItemsModal(catItem)}
                                  className="px-2 py-1 rounded-lg bg-[#E0F4FF] hover:bg-[#CBEBFF] text-[#0284C7] text-[11px] font-semibold shrink-0 cursor-pointer transition-colors"
                                >
                                  Restock
                                </button>
                              </div>

                              <div className="flex items-center justify-between gap-2 rounded-lg bg-slate-50/90 px-2.5 py-1.5 text-[11px] font-mono tabular-nums">
                                <span className="text-slate-400">0 stock</span>
                                <span className="text-slate-500">
                                  {formatPeso(catItem.retailPrice)} →{' '}
                                  <strong className="text-slate-600">{formatPeso(catItem.sellingPrice)}</strong>
                                </span>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    {/* Compact Footer */}
                    <div className="px-3.5 py-2.5 bg-[#FFFDF2] border-t border-[#F2DC86]/80 flex items-center justify-between gap-2 text-xs">
                      <span className="text-slate-500 tabular-nums">
                        {totalAvailableUnits} avail · {mergedCatalog.length}{' '}
                        {mergedCatalog.length === 1 ? 'item' : 'items'} on record
                      </span>
                      <div className="flex items-center gap-1.5">
                        <span className="text-[10px] font-semibold uppercase tracking-[0.06em] text-slate-500">
                          Profit
                        </span>
                        <span
                          className={`font-mono tabular-nums text-sm font-bold ${
                            combinedProfit >= 0 ? 'text-[#16A34A]' : 'text-[#ff0000]'
                          }`}
                        >
                          {formatSignedPeso(combinedProfit)}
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
              <div className="px-4 py-3 bg-white border-b border-slate-200/80 flex items-center justify-between gap-2.5 shrink-0">
                <div className="flex items-center gap-2 min-w-0">
                  <h3 className="font-display text-base font-bold text-slate-900 truncate">
                    Buy Items
                  </h3>
                  <span className="text-[11px] font-mono font-bold text-[#A16207] bg-[#FFF6D1] border border-[#F2DC86] px-2 py-0.5 rounded-md shrink-0">
                    #{activeBatchNumber}
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => setBuyModalOpen(false)}
                  aria-label="Close Buy Items window"
                  className="w-8 h-8 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 flex items-center justify-center cursor-pointer shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Modal Body */}
              <form
                onSubmit={handleSaveBatch}
                className="flex flex-col flex-1 min-h-0"
              >
                <div className="flex-1 overflow-y-auto px-4 py-3.5 space-y-3.5">
                  {/* Purchase Date + Shipping Fee */}
                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                        Date
                      </label>
                      <input
                        type="date"
                        value={purchaseDate}
                        onChange={(e) => {
                          setPurchaseDate(e.target.value);
                          setBuyFormError(null);
                        }}
                        className="w-full px-3 py-2 rounded-xl bg-white border border-slate-200 text-xs sm:text-sm font-medium text-slate-900 focus:outline-none focus:border-[#31b5ff]"
                        required
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                        Shipping (₱)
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
                        className="w-full px-3 py-2 rounded-xl bg-white border border-slate-200 text-xs sm:text-sm font-mono tabular-nums font-semibold text-slate-900 focus:outline-none focus:border-[#31b5ff]"
                      />
                    </div>
                  </div>

                  {/* Select Credit Card */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <label className="text-[11px] font-semibold text-slate-600">
                        Credit Card
                      </label>

                      <button
                        type="button"
                        onClick={() => onOpenCardsModal(null)}
                        className="text-[11px] font-semibold text-[#0284C7] hover:underline cursor-pointer shrink-0"
                      >
                        + Add card
                      </button>
                    </div>

                    {cardOptions.length === 0 ? (
                      <div className="rounded-xl border border-dashed border-slate-300 bg-white p-3 text-center space-y-2">
                        <p className="text-xs text-slate-500">No credit cards yet</p>
                        <button
                          type="button"
                          onClick={() => onOpenCardsModal(null)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#31b5ff] text-white text-xs font-semibold cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          Add Card
                        </button>
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {cardOptions.map(
                          ({
                            card,
                            availableCredit,
                            dueDate,
                            daysUntilDue,
                            interestPct,
                            isBest,
                          }) => {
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
                                  recordRecentUse('card', card.id);
                                  setSelectedCardId(card.id);
                                  setBuyFormError(null);
                                }}
                                className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                                  isSelected
                                    ? 'bg-[#E0F4FF]/70 border-[#31b5ff] ring-2 ring-[#31b5ff]/25'
                                    : 'bg-white border-slate-200 hover:border-slate-300'
                                }`}
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <div className="flex items-center gap-2 min-w-0">
                                    <MiniCardArtwork
                                      presetId={card.presetId}
                                      className="w-8 h-5 rounded-md shrink-0"
                                    />
                                    <p className="text-xs font-bold text-slate-900 truncate">
                                      {card.name}
                                    </p>
                                    {isBest && (
                                      <span className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 text-[9px] font-bold uppercase tracking-wide shrink-0">
                                        Best
                                      </span>
                                    )}
                                  </div>
                                  {isSelected && (
                                    <span className="w-4 h-4 rounded-full bg-[#31b5ff] text-white flex items-center justify-center shrink-0">
                                      <Check className="w-2.5 h-2.5" strokeWidth={3} />
                                    </span>
                                  )}
                                </div>

                                <div className="mt-1.5 flex items-center justify-between gap-2 text-[10px] tabular-nums">
                                  <span
                                    className={`font-semibold ${
                                      interestPct > 0 ? 'text-amber-700' : 'text-emerald-700'
                                    }`}
                                  >
                                    {formatCardInterestLabel(interestPct)}
                                  </span>
                                  <span className="text-slate-600 font-medium truncate">
                                    Due {formatShortDueDate(dueDate)}
                                    {daysUntilDue > 0 ? ` (${daysUntilDue}d)` : ''}
                                  </span>
                                </div>

                                <div className="mt-1 pt-1 border-t border-slate-100 flex items-center justify-between gap-2 text-[11px] font-mono tabular-nums">
                                  <span className="font-bold text-slate-800">
                                    {formatPeso(availableCredit)}
                                  </span>
                                  {liveBuyTotals.totalCardCharge > 0 && (
                                    <span
                                      className={`font-semibold ${
                                        isOverLimit ? 'text-[#ff0000]' : 'text-[#0284C7]'
                                      }`}
                                    >
                                      → {formatPeso(afterBalance)}
                                    </span>
                                  )}
                                </div>
                              </button>
                            );
                          }
                        )}
                      </div>
                    )}
                  </div>

                  {/* Items List */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <label className="text-[11px] font-semibold text-slate-600">
                        Items ({draftItems.length})
                      </label>
                      <button
                        type="button"
                        onClick={handleAddDraftItem}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#E0F4FF] text-[#0284C7] hover:bg-[#CBEBFF] text-[11px] font-semibold cursor-pointer transition-colors"
                      >
                        <Plus className="w-3 h-3" />
                        Add item
                      </button>
                    </div>

                    <div className="space-y-2">
                      {draftItems.map((item, idx) => {
                        const qty = Math.max(1, Math.floor(Number(item.quantityStr) || 1));
                        const retail = parseNumericInput(item.retailPriceStr);
                        const selling = parseNumericInput(item.sellingPriceStr);
                        const validRetail = Number.isFinite(retail) && retail > 0 ? retail : 0;
                        const validSelling = Number.isFinite(selling) && selling > 0 ? selling : 0;
                        const itemProfit = roundPeso((validSelling - validRetail) * qty);
                        const isLogoPickerOpen = openLogoPickerItemId === item.id;

                        return (
                          <div
                            key={item.id}
                            className="rounded-xl border border-slate-200 bg-white p-3 space-y-2"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[10px] font-bold uppercase tracking-[0.06em] text-slate-400">
                                #{idx + 1}
                              </span>
                              <div className="flex items-center gap-2">
                                {(validRetail > 0 || validSelling > 0) && (
                                  <span
                                    className={`text-[11px] font-mono tabular-nums font-bold ${
                                      itemProfit >= 0 ? 'text-[#16A34A]' : 'text-[#ff0000]'
                                    }`}
                                  >
                                    {formatSignedPeso(itemProfit)}
                                  </span>
                                )}
                                {draftItems.length > 1 && (
                                  <button
                                    type="button"
                                    onClick={() => handleRemoveDraftItem(item.id)}
                                    aria-label={`Remove item ${idx + 1}`}
                                    className="w-6 h-6 rounded-md text-slate-400 hover:text-[#ff0000] hover:bg-rose-50 flex items-center justify-center cursor-pointer transition-colors"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>
                            </div>

                            {/* Logo Button + Item Name with Initial-Letter Suggestions */}
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() =>
                                  setOpenLogoPickerItemId(isLogoPickerOpen ? null : item.id)
                                }
                                title="Select item icon"
                                className="inline-flex items-center gap-1 p-1 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 cursor-pointer shrink-0 transition-colors"
                              >
                                <SellItemLogoBadge
                                  logoId={item.logoId}
                                  sizeClass="w-7 h-7"
                                  iconClass="w-3.5 h-3.5"
                                />
                                <ChevronDown
                                  className={`w-3 h-3 text-slate-400 transition-transform ${
                                    isLogoPickerOpen ? 'rotate-180' : ''
                                  }`}
                                />
                              </button>

                              <div className="relative flex-1 min-w-0">
                                <input
                                  type="text"
                                  placeholder="Item name"
                                  value={item.name}
                                  autoComplete="off"
                                  onFocus={() => setActiveSuggestionItemId(item.id)}
                                  onBlur={() =>
                                    setActiveSuggestionItemId((curr) =>
                                      curr === item.id ? null : curr
                                    )
                                  }
                                  onKeyDown={(e) => {
                                    if (e.key === 'Escape') {
                                      setActiveSuggestionItemId(null);
                                    }
                                  }}
                                  onChange={(e) => {
                                    handleUpdateDraftItem(item.id, { name: e.target.value });
                                    setActiveSuggestionItemId(item.id);
                                  }}
                                  maxLength={120}
                                  className="w-full px-3 py-1.5 rounded-lg bg-slate-50/70 border border-slate-200 text-xs sm:text-sm font-medium text-slate-900 focus:bg-white focus:outline-none focus:border-[#31b5ff]"
                                  required
                                />

                                {activeSuggestionItemId === item.id &&
                                  item.name.trim().length > 0 &&
                                  (() => {
                                    const suggestions = filterSellCatalogSuggestions(
                                      mergedCatalog,
                                      item.name
                                    );
                                    if (suggestions.length === 0) return null;
                                    return (
                                      <div
                                        role="listbox"
                                        aria-label="Previous items"
                                        className="absolute left-0 right-0 top-full mt-1 z-30 rounded-xl bg-white border border-slate-200 shadow-lg max-h-52 overflow-y-auto divide-y divide-slate-100"
                                      >
                                        {suggestions.map((sug) => {
                                          const sugSpec = formatSellItemSpec(
                                            sug.brand,
                                            sug.volumeMl
                                          );
                                          return (
                                            <button
                                              key={sug.id}
                                              type="button"
                                              onMouseDown={(e) => e.preventDefault()}
                                              onClick={() =>
                                                handleApplyCatalogSuggestion(item.id, sug)
                                              }
                                              className="w-full px-2.5 py-2 text-left hover:bg-[#F0F9FF] transition-colors flex items-center justify-between gap-2 cursor-pointer"
                                            >
                                              <div className="flex items-center gap-2 min-w-0">
                                                <SellItemLogoBadge
                                                  logoId={sug.logoId}
                                                  sizeClass="w-7 h-7"
                                                  iconClass="w-3.5 h-3.5"
                                                />
                                                <div className="min-w-0">
                                                  <p className="text-xs font-semibold text-slate-900 truncate">
                                                    {sug.name}
                                                  </p>
                                                  {sugSpec && (
                                                    <p className="text-[10.5px] text-slate-500 truncate">
                                                      {sugSpec}
                                                    </p>
                                                  )}
                                                </div>
                                              </div>
                                              <span className="text-[10.5px] font-mono tabular-nums text-slate-500 shrink-0">
                                                {formatPeso(sug.retailPrice)} →{' '}
                                                <strong className="text-[#0284C7]">
                                                  {formatPeso(sug.sellingPrice)}
                                                </strong>
                                              </span>
                                            </button>
                                          );
                                        })}
                                      </div>
                                    );
                                  })()}
                              </div>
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
                                  <div className="pt-1 pb-1 grid grid-cols-5 sm:grid-cols-7 gap-1">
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
                                          className={`flex flex-col items-center gap-0.5 p-1 rounded-lg border text-center cursor-pointer transition-all ${
                                            selected
                                              ? 'border-[#31b5ff] bg-[#E0F4FF]/60 ring-1 ring-[#31b5ff]/40'
                                              : 'border-slate-200 bg-white hover:bg-slate-50'
                                          }`}
                                        >
                                          <SellItemLogoBadge
                                            logoId={opt.id}
                                            sizeClass="w-6 h-6"
                                            iconClass="w-3 h-3"
                                          />
                                          <span className="text-[9.5px] font-semibold text-slate-600 truncate w-full">
                                            {opt.label}
                                          </span>
                                        </button>
                                      );
                                    })}
                                  </div>
                                </motion.div>
                              )}
                            </AnimatePresence>

                            {/* Brand + Volume (ml) */}
                            <div className="grid grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] gap-2">
                              <div>
                                <label className="block text-[10px] font-semibold text-slate-500 mb-0.5">
                                  Brand
                                </label>
                                <input
                                  type="text"
                                  placeholder="Brand (optional)"
                                  value={item.brand}
                                  onChange={(e) =>
                                    handleUpdateDraftItem(item.id, { brand: e.target.value })
                                  }
                                  maxLength={80}
                                  className="w-full px-2.5 py-1.5 rounded-lg bg-slate-50/70 border border-slate-200 text-xs sm:text-sm font-medium text-slate-900 focus:bg-white focus:outline-none focus:border-[#31b5ff]"
                                />
                              </div>

                              <div>
                                <label className="block text-[10px] font-semibold text-slate-500 mb-0.5">
                                  Volume (ml)
                                </label>
                                <div className="relative">
                                  <input
                                    type="text"
                                    inputMode="decimal"
                                    placeholder="e.g. 100"
                                    value={item.volumeMlStr}
                                    onChange={(e) =>
                                      handleUpdateDraftItem(item.id, {
                                        volumeMlStr: e.target.value,
                                      })
                                    }
                                    className="w-full pl-2.5 pr-8 py-1.5 rounded-lg bg-slate-50/70 border border-slate-200 text-xs sm:text-sm font-mono tabular-nums font-semibold text-slate-900 focus:bg-white focus:outline-none focus:border-[#31b5ff]"
                                  />
                                  <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-[11px] font-semibold text-slate-400">
                                    ml
                                  </span>
                                </div>
                              </div>
                            </div>

                            {/* Qty, Retail Price, Selling Price */}
                            <div className="grid grid-cols-3 gap-2">
                              <div>
                                <label className="block text-[10px] font-semibold text-slate-500 mb-0.5">
                                  Qty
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
                                  className="w-full px-2.5 py-1.5 rounded-lg bg-slate-50/70 border border-slate-200 text-xs sm:text-sm font-mono tabular-nums font-semibold text-slate-900 focus:bg-white focus:outline-none focus:border-[#31b5ff]"
                                  required
                                />
                              </div>

                              <div>
                                <label className="block text-[10px] font-semibold text-slate-500 mb-0.5">
                                  Retail (₱)
                                </label>
                                <input
                                  type="text"
                                  inputMode="decimal"
                                  placeholder="0"
                                  value={item.retailPriceStr}
                                  onChange={(e) =>
                                    handleUpdateDraftItem(item.id, {
                                      retailPriceStr: e.target.value,
                                    })
                                  }
                                  className="w-full px-2.5 py-1.5 rounded-lg bg-slate-50/70 border border-slate-200 text-xs sm:text-sm font-mono tabular-nums font-semibold text-slate-900 focus:bg-white focus:outline-none focus:border-[#31b5ff]"
                                  required
                                />
                              </div>

                              <div>
                                <label className="block text-[10px] font-semibold text-slate-500 mb-0.5">
                                  Sell (₱)
                                </label>
                                <input
                                  type="text"
                                  inputMode="decimal"
                                  placeholder="0"
                                  value={item.sellingPriceStr}
                                  onChange={(e) =>
                                    handleUpdateDraftItem(item.id, {
                                      sellingPriceStr: e.target.value,
                                    })
                                  }
                                  className="w-full px-2.5 py-1.5 rounded-lg bg-slate-50/70 border border-slate-200 text-xs sm:text-sm font-mono tabular-nums font-semibold text-[#0284C7] focus:bg-white focus:outline-none focus:border-[#31b5ff]"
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
                    <div className="rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 flex items-center gap-2 text-xs font-medium text-rose-700">
                      <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                      <span>{buyFormError}</span>
                    </div>
                  )}
                </div>

                {/* Compact Modal Footer */}
                <div className="px-4 py-3 bg-white border-t border-slate-200/80 space-y-2.5 shrink-0">
                  <div className="grid grid-cols-3 gap-2 text-xs">
                    <div>
                      <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                        Charge
                      </p>
                      <p className="font-mono tabular-nums text-sm font-bold text-slate-900">
                        {formatPeso(liveBuyTotals.totalCardCharge)}
                      </p>
                    </div>

                    <div>
                      <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                        Revenue
                      </p>
                      <p className="font-mono tabular-nums text-sm font-bold text-[#0284C7]">
                        {formatPeso(liveBuyTotals.totalSellingValue)}
                      </p>
                    </div>

                    <div className="text-right">
                      <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                        Profit
                      </p>
                      <p
                        className={`font-mono tabular-nums text-sm font-bold ${
                          liveBuyTotals.batchFutureProfit >= 0
                            ? 'text-[#16A34A]'
                            : 'text-[#ff0000]'
                        }`}
                      >
                        {formatSignedPeso(liveBuyTotals.batchFutureProfit)}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setBuyModalOpen(false)}
                      className="px-3.5 min-h-[36px] rounded-xl bg-slate-100 hover:bg-slate-200/80 text-slate-600 text-xs font-semibold cursor-pointer transition-colors"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={cardOptions.length === 0}
                      className="px-5 min-h-[36px] rounded-full lg-btn-primary text-xs font-semibold cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      {editingBatch ? 'Update' : 'Save'}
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
              <div className="px-4 py-3 bg-white border-b border-slate-200/80 flex items-center justify-between gap-2.5 shrink-0">
                <div className="flex items-center gap-2 min-w-0">
                  {selectedRecordBatch && (
                    <button
                      type="button"
                      onClick={() => setSelectedRecordBatchId(null)}
                      aria-label="Back to all batches"
                      className="w-7 h-7 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-600 flex items-center justify-center cursor-pointer shrink-0"
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </button>
                  )}
                  <div className="min-w-0">
                    <h3 className="font-display text-base font-bold text-slate-900 truncate">
                      {selectedRecordBatch
                        ? `Batch #${selectedRecordBatch.batchNumber}`
                        : 'Records'}
                    </h3>
                    <p className="text-[11px] text-slate-500 truncate">
                      {selectedRecordBatch
                        ? `${formatShortDueDate(selectedRecordBatch.purchaseDate)} · ${
                            cardMap.get(selectedRecordBatch.cardId)?.name ?? 'Credit Card'
                          }`
                        : business.name}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setRecordsModalOpen(false)}
                  aria-label="Close Transaction Records"
                  className="w-8 h-8 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 flex items-center justify-center cursor-pointer shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Modal Content */}
              <div className="flex-1 overflow-y-auto px-4 py-3.5">
                {selectedRecordBatch ? (
                  (() => {
                    const bm = computeSellBatchMetrics(selectedRecordBatch);
                    const batchCard = cardMap.get(selectedRecordBatch.cardId);

                    return (
                      <div className="space-y-3">
                        {/* Batch Meta & Actions */}
                        <div className="rounded-xl bg-white border border-slate-200 p-3 flex items-center justify-between gap-2.5">
                          <div className="flex items-center gap-2.5 min-w-0">
                            {batchCard ? (
                              <MiniCardArtwork
                                presetId={batchCard.presetId}
                                className="w-10 h-6 rounded-md shrink-0"
                              />
                            ) : (
                              <div className="w-8 h-8 rounded-lg bg-slate-100 flex items-center justify-center text-slate-400 shrink-0">
                                <CreditCard className="w-4 h-4" />
                              </div>
                            )}
                            <div className="min-w-0">
                              <p className="text-xs sm:text-sm font-bold text-slate-900 truncate">
                                {batchCard?.name ?? 'Credit Card'}
                              </p>
                              <p className="text-[11px] text-slate-500 font-mono tabular-nums">
                                {formatPeso(bm.totalCost)}
                              </p>
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => openEditBatchModal(selectedRecordBatch)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-[#E0F4FF] text-slate-700 hover:text-[#0284C7] text-xs font-semibold cursor-pointer transition-colors"
                            >
                              <Edit2 className="w-3 h-3" />
                              Edit
                            </button>
                            <button
                              type="button"
                              onClick={() => setPendingDeleteBatch(selectedRecordBatch)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-[#ff0000] text-xs font-semibold cursor-pointer transition-colors"
                            >
                              <Trash2 className="w-3 h-3" />
                              Delete
                            </button>
                          </div>
                        </div>

                        {/* Items in Selected Batch */}
                        <div className="rounded-xl border border-slate-200 bg-white overflow-hidden divide-y divide-slate-200/70">
                          {selectedRecordBatch.items.map((item) => {
                            const im = computeSellItemMetrics(item);
                            const specText = formatSellItemSpec(item.brand, item.volumeMl);
                            return (
                              <div
                                key={item.id}
                                className="px-3.5 py-2.5 flex items-center justify-between gap-2.5"
                              >
                                <div className="flex items-center gap-2.5 min-w-0">
                                  <SellItemLogoBadge logoId={item.logoId} sizeClass="w-8 h-8" iconClass="w-4 h-4" />
                                  <div className="min-w-0">
                                    <p className="text-xs sm:text-sm font-semibold text-slate-900 truncate">
                                      {item.name}
                                    </p>
                                    {specText && (
                                      <p className="text-[11px] font-medium text-slate-500 truncate">
                                        {specText}
                                      </p>
                                    )}
                                    <p className="text-[11px] text-slate-500 font-mono tabular-nums">
                                      ×{item.quantity} · {formatPeso(item.retailPrice)} →{' '}
                                      {formatPeso(item.sellingPrice)}
                                    </p>
                                  </div>
                                </div>

                                <p
                                  className={`text-xs sm:text-sm font-mono tabular-nums font-bold shrink-0 ${
                                    im.profitTotal >= 0 ? 'text-[#16A34A]' : 'text-[#ff0000]'
                                  }`}
                                >
                                  {formatSignedPeso(im.profitTotal)}
                                </p>
                              </div>
                            );
                          })}

                          {/* Compact Summary */}
                          <div className="px-3.5 py-2.5 bg-slate-50/90 space-y-1 text-xs">
                            <div className="flex items-center justify-between text-slate-600">
                              <span>Items</span>
                              <span className="font-mono tabular-nums font-semibold">
                                {formatPeso(bm.itemsRetailSubtotal)}
                              </span>
                            </div>
                            {bm.shippingFee > 0 && (
                              <div className="flex items-center justify-between text-slate-600">
                                <span>Shipping</span>
                                <span className="font-mono tabular-nums font-semibold">
                                  {formatPeso(bm.shippingFee)}
                                </span>
                              </div>
                            )}
                            <div className="flex items-center justify-between text-slate-900 font-semibold pt-1 border-t border-slate-200/70">
                              <span>Total Cost</span>
                              <span className="font-mono tabular-nums">
                                {formatPeso(bm.totalCost)}
                              </span>
                            </div>
                            <div className="flex items-center justify-between text-slate-700">
                              <span>Selling</span>
                              <span className="font-mono tabular-nums font-semibold text-[#0284C7]">
                                {formatPeso(bm.totalSellingValue)}
                              </span>
                            </div>
                            <div className="flex items-center justify-between font-bold pt-1 border-t border-slate-200/70">
                              <span className="text-slate-900">Profit</span>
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
                  <div className="rounded-xl border border-dashed border-slate-300 bg-white px-4 py-8 text-center">
                    <p className="text-xs font-semibold text-slate-600">No records yet</p>
                  </div>
                ) : (
                  <div className="space-y-2">
                    {sortedBatchesDesc.map((batch) => {
                      const bm = computeSellBatchMetrics(batch);
                      const batchCard = cardMap.get(batch.cardId);

                      return (
                        <button
                          key={batch.id}
                          type="button"
                          onClick={() => setSelectedRecordBatchId(batch.id)}
                          className="w-full rounded-xl bg-white border border-slate-200 hover:border-[#31b5ff] hover:bg-[#F4FBFF]/50 px-3.5 py-2.5 text-left transition-all cursor-pointer flex items-center justify-between gap-2.5 group"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <div className="w-8 h-8 rounded-lg bg-[#FFF6D1] border border-[#F2DC86] text-[#A16207] font-mono font-bold text-xs flex items-center justify-center shrink-0">
                              #{batch.batchNumber}
                            </div>

                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span className="text-xs sm:text-sm font-bold text-slate-900">
                                  {formatShortDueDate(batch.purchaseDate)}
                                </span>
                                {batchCard && (
                                  <span className="text-[10.5px] font-medium text-[#0284C7] bg-[#E0F4FF] px-1.5 py-0.5 rounded truncate max-w-[130px]">
                                    {batchCard.name}
                                  </span>
                                )}
                              </div>

                              <p className="text-[11px] text-slate-500 mt-0.5 truncate tabular-nums">
                                {bm.totalUnits} pcs · {formatPeso(bm.totalCost)}
                              </p>
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            <span
                              className={`font-mono tabular-nums text-xs sm:text-sm font-bold ${
                                bm.netProfit >= 0 ? 'text-[#16A34A]' : 'text-[#ff0000]'
                              }`}
                            >
                              {formatSignedPeso(bm.netProfit)}
                            </span>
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
              {/* Compact POS Header */}
              <div className="px-4 py-3 bg-white border-b border-slate-200/80 flex items-center justify-between gap-2.5 shrink-0">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-8 h-8 rounded-xl bg-[#E6FAEE] border border-[#86EFAC] text-[#15803D] flex items-center justify-center shrink-0">
                    <ShoppingCart className="w-4 h-4" strokeWidth={2} />
                  </div>
                  <div className="min-w-0">
                    <h3 className="font-display text-base font-bold text-slate-900 truncate">
                      Sell Now
                    </h3>
                    <p className="text-[11px] text-slate-500 truncate">{business.name}</p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setSellModalOpen(false)}
                  aria-label="Close Sell Now window"
                  className="w-8 h-8 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 flex items-center justify-center cursor-pointer shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Compact POS Form */}
              <form onSubmit={handleAddSale} className="flex flex-col flex-1 min-h-0">
                <div className="flex-1 overflow-y-auto px-4 py-3.5 space-y-3.5">
                  {/* 1. Buyer */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <label className="text-[11px] font-semibold text-slate-600">
                        Buyer
                      </label>
                      <button
                        type="button"
                        onClick={() => setBuyerFriendModalOpen(true)}
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#0284C7] hover:underline cursor-pointer"
                      >
                        <UserPlus className="w-3 h-3" />
                        Add Buyer
                      </button>
                    </div>

                    {friends.length === 0 ? (
                      <div className="rounded-xl border border-dashed border-slate-300 bg-white p-3 text-center space-y-2">
                        <p className="text-xs text-slate-500">No buyers yet</p>
                        <button
                          type="button"
                          onClick={() => setBuyerFriendModalOpen(true)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#31b5ff] text-white text-xs font-semibold cursor-pointer"
                        >
                          <UserPlus className="w-3.5 h-3.5" />
                          Add Buyer
                        </button>
                      </div>
                    ) : (
                      <div className="flex items-center gap-1.5 flex-wrap">
                        {sortedFriends.map((friend) => {
                          const isSelected = saleBuyerFriendId === friend.id;
                          return (
                            <button
                              key={friend.id}
                              type="button"
                              onClick={() => {
                                recordRecentUse('friend', friend.id);
                                setSaleBuyerFriendId(friend.id);
                                setSaleFormError(null);
                              }}
                              className={`inline-flex items-center gap-1.5 pl-1 pr-2.5 py-1 rounded-xl border text-left transition-all cursor-pointer ${
                                isSelected
                                  ? 'bg-[#E0F4FF]/80 border-[#31b5ff] ring-2 ring-[#31b5ff]/25 text-slate-900'
                                  : 'bg-white border-slate-200 hover:border-slate-300 text-slate-700'
                              }`}
                            >
                              <FunnyHumanAvatar logoId={friend.logoId} className="w-6 h-6 shrink-0" />
                              <span className="text-xs font-semibold truncate max-w-[120px]">
                                {friend.name}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* 2. Available Item */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <label className="text-[11px] font-semibold text-slate-600">
                        Item
                      </label>
                      <span className="text-[11px] font-mono tabular-nums text-slate-400">
                        {availableInventoryItems.length} avail
                      </span>
                    </div>

                    {availableInventoryItems.length === 0 ? (
                      <div className="rounded-xl border border-dashed border-slate-300 bg-white p-4 text-center space-y-2">
                        <p className="text-xs font-medium text-slate-500">No available items</p>
                        <button
                          type="button"
                          onClick={() => {
                            setSellModalOpen(false);
                            openNewBuyItemsModal();
                          }}
                          className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-full lg-btn-primary text-xs font-semibold cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          Add items
                        </button>
                      </div>
                    ) : (
                      <div className="max-h-48 overflow-y-auto space-y-1.5 pr-0.5">
                        {availableInventoryItems.map((row) => {
                          const isSelected = saleInventoryKey === row.inventoryKey;
                          const specText = formatSellItemSpec(row.item.brand, row.item.volumeMl);
                          return (
                            <button
                              key={row.inventoryKey}
                              type="button"
                              onClick={() => handleSelectSaleItem(row.inventoryKey)}
                              className={`w-full px-3 py-2 rounded-xl border text-left transition-all cursor-pointer flex items-center justify-between gap-2.5 ${
                                isSelected
                                  ? 'bg-[#E6FAEE]/75 border-[#16A34A] ring-2 ring-[#16A34A]/20'
                                  : 'bg-white border-slate-200 hover:border-slate-300'
                              }`}
                            >
                              <div className="flex items-center gap-2.5 min-w-0">
                                <SellItemLogoBadge logoId={row.item.logoId} sizeClass="w-8 h-8" iconClass="w-4 h-4" />
                                <div className="min-w-0">
                                  <p className="text-xs sm:text-sm font-bold text-slate-900 truncate">
                                    {row.item.name}
                                  </p>
                                  <p className="text-[10.5px] text-slate-500 truncate">
                                    {specText ? `${specText} · ` : ''}
                                    <span className="font-mono tabular-nums">
                                      #{row.batch.batchNumber} · {row.availableQty} left
                                    </span>
                                  </p>
                                </div>
                              </div>

                              <span className="font-mono tabular-nums text-xs sm:text-sm font-bold text-[#0284C7] shrink-0">
                                {formatPeso(row.item.sellingPrice)}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* 3. Qty, Amount, Date */}
                  <div
                    className={`grid gap-2.5 ${
                      selectedSaleInventoryRow && selectedSaleInventoryRow.availableQty > 1
                        ? 'grid-cols-3'
                        : 'grid-cols-2'
                    }`}
                  >
                    {selectedSaleInventoryRow && selectedSaleInventoryRow.availableQty > 1 && (
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                          Qty (max {selectedSaleInventoryRow.availableQty})
                        </label>
                        <input
                          type="number"
                          min={1}
                          max={selectedSaleInventoryRow.availableQty}
                          step={1}
                          value={saleQuantityStr}
                          onChange={(e) => handleChangeSaleQty(e.target.value)}
                          className="w-full px-2.5 py-2 rounded-xl bg-white border border-slate-200 text-xs sm:text-sm font-mono tabular-nums font-semibold text-slate-900 focus:outline-none focus:border-[#31b5ff]"
                          required
                        />
                      </div>
                    )}

                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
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
                        className="w-full px-2.5 py-2 rounded-xl bg-white border border-slate-200 text-xs sm:text-sm font-mono tabular-nums font-bold text-slate-900 focus:outline-none focus:border-[#31b5ff]"
                        required
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                        Date
                      </label>
                      <input
                        type="date"
                        value={saleDate}
                        onChange={(e) => {
                          setSaleDate(e.target.value);
                          setSaleFormError(null);
                        }}
                        className="w-full px-2.5 py-2 rounded-xl bg-white border border-slate-200 text-xs sm:text-sm font-medium text-slate-900 focus:outline-none focus:border-[#31b5ff]"
                        required
                      />
                    </div>
                  </div>

                  {saleFormError && (
                    <div className="rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 flex items-center gap-2 text-xs font-medium text-rose-700">
                      <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                      <span>{saleFormError}</span>
                    </div>
                  )}
                </div>

                {/* Compact POS Footer */}
                <div className="px-4 py-3 bg-white border-t border-slate-200/80 flex items-center justify-between gap-2.5 shrink-0">
                  <div className="min-w-0">
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                      Total
                    </p>
                    <p className="font-mono tabular-nums text-base font-bold text-[#16A34A] truncate">
                      {formatPeso(
                        Number.isFinite(parseNumericInput(saleAmountStr)) &&
                          parseNumericInput(saleAmountStr) > 0
                          ? roundPeso(parseNumericInput(saleAmountStr))
                          : 0
                      )}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => setSellModalOpen(false)}
                      className="px-3.5 min-h-[36px] rounded-xl bg-slate-100 hover:bg-slate-200/80 text-slate-600 text-xs font-semibold cursor-pointer transition-colors"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={availableInventoryItems.length === 0 || friends.length === 0}
                      className="px-5 min-h-[36px] rounded-full bg-[#16A34A] hover:bg-[#15803D] text-white text-xs font-semibold shadow-sm cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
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
