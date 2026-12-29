import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  CalendarDays,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Copy,
  Edit2,
  EyeOff,
  Filter,
  GripVertical,
  Heart,
  Layers,
  Minus,
  PiggyBank,
  Plus,
  Repeat,
  Search,
  Trash2,
  Wallet,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ComputedMonthSummary,
  ComputedTransactionRow,
  Transaction,
  TransactionSourceKind,
  TransactionType,
  UserApp,
  UserCard,
  UserCategory,
  UserFriend,
} from '../types/ledger';
import {
  CardPresetDefinition,
  getCardPreset,
  MiniCardArtwork,
} from '../utils/cardManagement';
import { getMonthName } from '../utils/date';
import { formatPeso } from '../utils/currency';
import {
  CategoryLogoGlyph,
  SKYBLUE_THEME_COLOR,
  getEssentialById,
  matchEssentialByName,
} from '../utils/categoryEssentials';
import { FunnyHumanAvatar } from '../utils/funnyHumanLogos';
import { UserAppLogo } from '../utils/phAppsCatalog';
import { isDefaultAutomationTag } from '../utils/automationSync';
import {
  buildGroupedTimelineEntries,
  CashflowMergedGroupEntry,
  CashflowTimelineItem,
  GroupedTimelineEntry,
  ResolvedRowTag,
} from '../utils/cashflowGrouping';
import { findConnectedLoanBundle } from '../utils/loanGroup';
import { DeficitRescueTarget } from '../utils/deficitRescue';
import { ConfirmDeleteModal } from './ConfirmDeleteModal';

interface LedgerTableProps {
  rows: ComputedTransactionRow[];
  allTransactions: Transaction[];
  isAllTime: boolean;
  onToggleAllTime: (val: boolean) => void;
  viewedMonth: string | null;
  todayKey: string;
  currentOnHandBalance: number;
  monthMap: Map<string, ComputedMonthSummary>;
  apps: UserApp[];
  categories: UserCategory[];
  friends: UserFriend[];
  cards?: UserCard[];
  highlightedTxId: string | null;
  selectedIds: Set<string>;
  hiddenIds: Set<string>;
  scrollResetTrigger?: number;
  onToggleSelect: (id: string) => void;
  onToggleHide: (id: string) => void;
  onSelectAllVisible: (ids: string[]) => void;
  onClearSelection: () => void;
  onEditTransaction: (tx: Transaction) => void;
  onDeleteTransaction: (id: string) => void;
  onToggleHeart: (id: string) => void;
  onCloneSingle: (tx: Transaction) => Array<{ sourceId: string; newId: string }>;
  onCloneSelected: () => Array<{ sourceId: string; newId: string }>;
  onMoveTransaction: (
    draggedId: string,
    targetRowId: string,
    placement: 'before' | 'after'
  ) => boolean;
  onDeleteSelected: () => void;
  onOpenAutomation?: (automationId: string) => void;
  onOpenDeficitRescue?: (target: DeficitRescueTarget) => void;
  onAddTransaction: () => void;
  startingBalance: number;
  startingDate: string;
  startingMonthKey: string;
  isRootStart?: boolean;
  onUpdateStartingBalance?: (monthKey: string, value: number, date?: string) => void;
}

interface CardDueRowTheme {
  rowBg: string;
  border: string;
  text: string;
  muted: string;
  amount: string;
  negativeText: string;
  chevron: string;
  chevronHover: string;
  expandedRing: string;
}

function getCardDueRowTheme(
  themeKey?: CardPresetDefinition['themeKey']
): CardDueRowTheme {
  switch (themeKey) {
    case 'obsidian':
      return {
        rowBg: 'bg-[#121212] hover:bg-[#1E1E22]',
        border: 'border-[#27272A]',
        text: 'text-[#F8FAFC]',
        muted: 'text-[#CBD5E1]',
        amount: 'text-[#FFFFFF]',
        negativeText: 'text-[#FEF08A]',
        chevron: 'text-[#CCFF00]',
        chevronHover: 'hover:bg-white/15',
        expandedRing: 'ring-1 ring-inset ring-white/25',
      };
    case 'rose':
      return {
        rowBg: 'bg-[#F8BBD0] hover:bg-[#F4A6C1]',
        border: 'border-[#F48FB1]',
        text: 'text-[#1E293B]',
        muted: 'text-[#831843]',
        amount: 'text-[#831843]',
        negativeText: 'text-[#DC2626]',
        chevron: 'text-[#831843]',
        chevronHover: 'hover:bg-[#831843]/10',
        expandedRing: 'ring-1 ring-inset ring-[#831843]/30',
      };
    case 'amber':
      return {
        rowBg: 'bg-[#EA580C] hover:bg-[#DC4F08]',
        border: 'border-[#C2410C]',
        text: 'text-white',
        muted: 'text-[#FFEDD5]',
        amount: 'text-white',
        negativeText: 'text-[#FEF08A]',
        chevron: 'text-white',
        chevronHover: 'hover:bg-white/15',
        expandedRing: 'ring-1 ring-inset ring-white/30',
      };
    case 'sky':
      return {
        rowBg: 'bg-[#BAE6FD] hover:bg-[#9FDDFB]',
        border: 'border-[#7DD3FC]',
        text: 'text-[#0C4A6E]',
        muted: 'text-[#0369A1]',
        amount: 'text-[#0C4A6E]',
        negativeText: 'text-[#DC2626]',
        chevron: 'text-[#0284C7]',
        chevronHover: 'hover:bg-[#0284C7]/12',
        expandedRing: 'ring-1 ring-inset ring-[#0284C7]/35',
      };
    case 'yellow':
      return {
        rowBg: 'bg-[#FEF08A] hover:bg-[#FDE668]',
        border: 'border-[#FDE047]',
        text: 'text-[#422006]',
        muted: 'text-[#854D0E]',
        amount: 'text-[#422006]',
        negativeText: 'text-[#DC2626]',
        chevron: 'text-[#A16207]',
        chevronHover: 'hover:bg-[#A16207]/12',
        expandedRing: 'ring-1 ring-inset ring-[#A16207]/35',
      };
    case 'blood':
      return {
        rowBg: 'bg-[#990F1B] hover:bg-[#820C16]',
        border: 'border-[#7F1D1D]',
        text: 'text-white',
        muted: 'text-[#FFE4E6]',
        amount: 'text-white',
        negativeText: 'text-[#FEF08A]',
        chevron: 'text-[#FECDD3]',
        chevronHover: 'hover:bg-white/15',
        expandedRing: 'ring-1 ring-inset ring-white/30',
      };
    case 'coral':
      return {
        rowBg: 'bg-[#FF6B00] hover:bg-[#EA580C]',
        border: 'border-[#EA580C]',
        text: 'text-white',
        muted: 'text-[#FFEDD5]',
        amount: 'text-white',
        negativeText: 'text-[#FEF08A]',
        chevron: 'text-white',
        chevronHover: 'hover:bg-white/15',
        expandedRing: 'ring-1 ring-inset ring-white/30',
      };
    case 'midnight':
      return {
        rowBg: 'bg-[#081B33] hover:bg-[#0D2747]',
        border: 'border-[#164E63]',
        text: 'text-[#ECFEFF]',
        muted: 'text-[#A5F3FC]',
        amount: 'text-[#ECFEFF]',
        negativeText: 'text-[#FEF08A]',
        chevron: 'text-[#00F0FF]',
        chevronHover: 'hover:bg-white/15',
        expandedRing: 'ring-1 ring-inset ring-[#00F0FF]/35',
      };
    case 'emerald':
      return {
        rowBg: 'bg-[#0F172A] hover:bg-[#1E293B]',
        border: 'border-[#1E293B]',
        text: 'text-[#F8FAFC]',
        muted: 'text-[#A7F3D0]',
        amount: 'text-[#F8FAFC]',
        negativeText: 'text-[#FEF08A]',
        chevron: 'text-[#00D66C]',
        chevronHover: 'hover:bg-white/15',
        expandedRing: 'ring-1 ring-inset ring-[#00D66C]/35',
      };
    default:
      return {
        rowBg: 'bg-[#121212] hover:bg-[#1E1E22]',
        border: 'border-[#27272A]',
        text: 'text-white',
        muted: 'text-slate-300',
        amount: 'text-white',
        negativeText: 'text-[#FEF08A]',
        chevron: 'text-white',
        chevronHover: 'hover:bg-white/15',
        expandedRing: 'ring-1 ring-inset ring-white/25',
      };
  }
}

type OptionsFilterValue = 'all' | TransactionSourceKind | 'favorite' | 'loan';

interface FilterOptionItem {
  key: string; // `${kind}:${id}`
  kind: TransactionSourceKind;
  id: string;
  name: string;
  app?: UserApp;
  category?: UserCategory;
  friend?: UserFriend;
}

type TimelineEntry = CashflowTimelineItem;

const SOURCE_KIND_LABEL: Record<TransactionSourceKind, string> = {
  app: 'App',
  category: 'Category',
  friend: 'Friend',
};

function formatDayOfMonth(dateKey: string): string {
  const dayNum = Number(dateKey.slice(8, 10));
  return Number.isFinite(dayNum) && dayNum > 0 ? String(dayNum) : dateKey;
}

function formatMonthWord(monthKey: string): string {
  const monthNum = Number(monthKey.slice(5, 7));
  if (!Number.isFinite(monthNum) || monthNum < 1 || monthNum > 12) return monthKey;
  return getMonthName(monthNum, false);
}

function formatMonthWithYear(monthKey: string): string {
  const year = monthKey.slice(0, 4);
  const monthNum = Number(monthKey.slice(5, 7));
  if (!Number.isFinite(monthNum) || monthNum < 1 || monthNum > 12) return monthKey;
  return `${getMonthName(monthNum, false)} ${year}`;
}

function formatHumanDate(dateKey: string): string {
  const year = dateKey.slice(0, 4);
  const monthNum = Number(dateKey.slice(5, 7));
  const day = formatDayOfMonth(dateKey);
  if (!Number.isFinite(monthNum) || monthNum < 1 || monthNum > 12) return dateKey;
  return `${getMonthName(monthNum, true)} ${day}, ${year}`;
}

function renderAppLogo(app: UserApp, sizeClass = 'w-6 h-6') {
  return (
    <UserAppLogo
      app={app}
      sizeClass={`${sizeClass} rounded-lg`}
      textClass="text-[10px] font-bold"
    />
  );
}

function renderCategoryLogo(
  cat: UserCategory,
  sizeClass = 'w-6 h-6',
  iconClass = 'w-3.5 h-3.5',
  accentColor = SKYBLUE_THEME_COLOR
) {
  const matched = getEssentialById(cat.iconId) ?? matchEssentialByName(cat.name);
  if (!matched) {
    return (
      <span
        className={`${sizeClass} rounded-lg border border-dashed border-slate-300 bg-slate-50 flex items-center justify-center shrink-0`}
        title="No logo yet"
      />
    );
  }
  return (
    <span
      className={`relative ${sizeClass} rounded-lg overflow-hidden flex items-center justify-center shrink-0`}
    >
      <svg viewBox="0 0 24 24" className="absolute inset-0 w-full h-full">
        <rect width="24" height="24" rx="6" fill={accentColor} />
      </svg>
      <CategoryLogoGlyph
        iconId={matched.id}
        categoryName={cat.name}
        className={`relative ${iconClass} text-white`}
      />
    </span>
  );
}

function renderDefaultAutomationFallbackLogo(
  description: string,
  sizeClass = 'w-6 h-6',
  iconClass = 'w-3.5 h-3.5'
) {
  const matched = matchEssentialByName(description);
  return (
    <span
      className={`relative ${sizeClass} rounded-lg overflow-hidden flex items-center justify-center shrink-0`}
    >
      <svg viewBox="0 0 24 24" className="absolute inset-0 w-full h-full">
        <rect width="24" height="24" rx="6" fill="#ff0000" />
      </svg>
      <CategoryLogoGlyph
        iconId={matched?.id ?? 'bills'}
        categoryName={description}
        className={`relative ${iconClass} text-white`}
      />
    </span>
  );
}

export const LedgerTable: React.FC<LedgerTableProps> = ({
  rows,
  allTransactions,
  isAllTime,
  onToggleAllTime,
  viewedMonth,
  todayKey,
  currentOnHandBalance,
  monthMap: _monthMap,
  apps,
  categories,
  friends,
  cards = [],
  highlightedTxId,
  selectedIds,
  hiddenIds,
  scrollResetTrigger = 0,
  onToggleSelect,
  onToggleHide,
  onSelectAllVisible,
  onClearSelection,
  onEditTransaction,
  onDeleteTransaction,
  onToggleHeart,
  onCloneSingle,
  onCloneSelected,
  onMoveTransaction,
  onDeleteSelected,
  onOpenAutomation,
  onOpenDeficitRescue,
  onAddTransaction,
  startingBalance,
  startingDate,
  startingMonthKey,
  isRootStart = false,
  onUpdateStartingBalance,
}) => {
  const [editingStartRow, setEditingStartRow] = useState(false);
  const [draftStartBalance, setDraftStartBalance] = useState(String(startingBalance));
  const [draftStartDate, setDraftStartDate] = useState(startingDate);

  useEffect(() => {
    setDraftStartBalance(String(startingBalance));
    setDraftStartDate(startingDate);
    setEditingStartRow(false);
  }, [startingBalance, startingDate, startingMonthKey]);

  const handleSaveStartRow = () => {
    if (!onUpdateStartingBalance) {
      setEditingStartRow(false);
      return;
    }
    const cleaned = draftStartBalance.replace(/,/g, '').trim();
    const numeric = cleaned === '' ? 0 : Number(cleaned);
    if (!Number.isFinite(numeric)) {
      setDraftStartBalance(String(startingBalance));
      setEditingStartRow(false);
      return;
    }
    onUpdateStartingBalance(startingMonthKey, numeric, draftStartDate || startingDate);
    setEditingStartRow(false);
  };
  const [searchOpen, setSearchOpen] = useState(false);
  const [filterOpen, setFilterOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | TransactionType>('all');
  const [sourceKindFilter, setSourceKindFilter] = useState<OptionsFilterValue>('all');
  const [sourceItemFilter, setSourceItemFilter] = useState<string>('all');
  const [logoModalOpen, setLogoModalOpen] = useState(false);
  const [isSelectionMode, setIsSelectionMode] = useState(false);
  const [activeRowId, setActiveRowId] = useState<string | null>(null);
  const [expandedGroupKeys, setExpandedGroupKeys] = useState<Set<string>>(() => new Set());
  const [pendingDelete, setPendingDelete] = useState<
    | { kind: 'single'; tx: Transaction }
    | { kind: 'bulk'; count: number }
    | null
  >(null);

  const tableScrollRef = useRef<HTMLDivElement | null>(null);
  const theadRef = useRef<HTMLTableSectionElement | null>(null);
  const desktopTodayRowRef = useRef<HTMLTableRowElement | null>(null);
  const mobileTodayRowRef = useRef<HTMLDivElement | null>(null);
  const [stickyHeights, setStickyHeights] = useState<{
    theadHeight: number;
    monthHeaderHeight: number;
  }>({ theadHeight: 45, monthHeaderHeight: 38 });
  const [isTodaySticky, setIsTodaySticky] = useState(false);
  const lastHandledScrollTriggerRef = useRef<number>(-1);
  const [bubbleNewIds, setBubbleNewIds] = useState<Set<string>>(() => new Set());
  const [partingAboveIds, setPartingAboveIds] = useState<Set<string>>(() => new Set());
  const [partingBelowKeys, setPartingBelowKeys] = useState<Set<string>>(() => new Set());
  const [dragSettledIds, setDragSettledIds] = useState<Set<string>>(() => new Set());
  const copyAnimTimersRef = useRef<number[]>([]);

  // Universal Pointer Events drag state (mouse, trackpad, stylus & touchscreen browsers)
  const [dragVisual, setDragVisual] = useState<{
    row: ComputedTransactionRow;
    mode: 'desktop' | 'mobile';
    left: number;
    width: number;
    height: number;
    initialTop: number;
  } | null>(null);
  const [dropTarget, setDropTarget] = useState<{
    rowId: string;
    placement: 'before' | 'after';
    targetDate: string;
  } | null>(null);
  const [bookmarkAnchor, setBookmarkAnchor] = useState<{
    row: ComputedTransactionRow;
    mode: 'desktop' | 'mobile';
    top: number;
    left: number;
    height: number;
  } | null>(null);

  const floatingPreviewRef = useRef<HTMLDivElement | null>(null);
  const lastDragEndedAtRef = useRef<number>(0);
  const dragMetaRef = useRef<{
    row: ComputedTransactionRow;
    mode: 'desktop' | 'mobile';
    pointerId: number;
    startY: number;
    latestY: number;
    grabOffsetY: number;
    rowLeft: number;
    rowWidth: number;
    rowHeight: number;
    hasMoved: boolean;
    dropTarget: { rowId: string; placement: 'before' | 'after'; targetDate: string } | null;
    rafId: number | null;
    cleanupListeners: (() => void) | null;
  } | null>(null);
  const stickyHeightsRef = useRef(stickyHeights);
  stickyHeightsRef.current = stickyHeights;
  const onMoveTransactionRef = useRef(onMoveTransaction);
  onMoveTransactionRef.current = onMoveTransaction;

  useEffect(() => {
    return () => {
      for (const timerId of copyAnimTimersRef.current) {
        window.clearTimeout(timerId);
      }
      copyAnimTimersRef.current = [];
      if (dragMetaRef.current) {
        if (dragMetaRef.current.rafId !== null) {
          window.cancelAnimationFrame(dragMetaRef.current.rafId);
        }
        dragMetaRef.current.cleanupListeners?.();
        dragMetaRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (!activeRowId) return;
    const handlePointerDown = (e: PointerEvent) => {
      const target = e.target;
      if (
        target instanceof Element &&
        (target.closest('[data-tx-row-id]') || target.closest('[data-bookmark-drag-handle]'))
      ) {
        return;
      }
      setActiveRowId(null);
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setActiveRowId(null);
      }
    };
    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [activeRowId]);

  const todayMonth = todayKey.slice(0, 7);
  const todayDay = formatDayOfMonth(todayKey);
  const todayHumanDate = formatHumanDate(todayKey);
  const todayMonthName = formatMonthWord(todayMonth);

  const itemLookup = useMemo(() => {
    const map = new Map<string, FilterOptionItem>();
    for (const app of apps) {
      map.set(`app:${app.id}`, {
        key: `app:${app.id}`,
        kind: 'app',
        id: app.id,
        name: app.name,
        app,
      });
    }
    for (const cat of categories) {
      map.set(`category:${cat.id}`, {
        key: `category:${cat.id}`,
        kind: 'category',
        id: cat.id,
        name: cat.name,
        category: cat,
      });
    }
    for (const friend of friends) {
      map.set(`friend:${friend.id}`, {
        key: `friend:${friend.id}`,
        kind: 'friend',
        id: friend.id,
        name: friend.name,
        friend,
      });
    }
    return map;
  }, [apps, categories, friends]);

  const cardMap = useMemo(() => new Map(cards.map((c) => [c.id, c])), [cards]);
  const appMap = useMemo(() => new Map(apps.map((a) => [a.id, a])), [apps]);

  const availableLogoOptions = useMemo(() => {
    const all = Array.from(itemLookup.values());
    if (
      sourceKindFilter === 'all' ||
      sourceKindFilter === 'favorite' ||
      sourceKindFilter === 'loan'
    ) {
      return all;
    }
    return all.filter((item) => item.kind === sourceKindFilter);
  }, [itemLookup, sourceKindFilter]);

  const activeLogoOption =
    sourceItemFilter !== 'all' ? itemLookup.get(sourceItemFilter) ?? null : null;

  const handleSourceKindFilterChange = (nextKind: OptionsFilterValue) => {
    setSourceKindFilter(nextKind);
    if (
      (nextKind === 'app' || nextKind === 'category' || nextKind === 'friend') &&
      sourceItemFilter !== 'all' &&
      !sourceItemFilter.startsWith(`${nextKind}:`)
    ) {
      setSourceItemFilter('all');
    }
  };

  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return rows.filter((row) => {
      if (typeFilter !== 'all' && row.type !== typeFilter) return false;
      if (sourceKindFilter === 'favorite') {
        if (!row.hearted) return false;
      } else if (sourceKindFilter === 'loan') {
        if (!row.isLoan) return false;
      } else if (sourceKindFilter !== 'all' && row.sourceKind !== sourceKindFilter) {
        return false;
      }
      if (sourceItemFilter !== 'all') {
        const rowKey = row.sourceKind && row.sourceId ? `${row.sourceKind}:${row.sourceId}` : '';
        if (rowKey !== sourceItemFilter) return false;
      }
      if (q) {
        const assignedItem =
          row.sourceKind && row.sourceId
            ? itemLookup.get(`${row.sourceKind}:${row.sourceId}`)
            : undefined;
        const descTagNames = (row.descriptionTags ?? [])
          .map((key) => itemLookup.get(key)?.name ?? '')
          .filter(Boolean)
          .join(' ');
        const linkedCard = row.cardId
          ? cardMap.get(row.cardId)
          : row.cardPaymentForCardId
            ? cardMap.get(row.cardPaymentForCardId)
            : undefined;
        const paymentApp = row.paymentMethodAppId
          ? appMap.get(row.paymentMethodAppId)
          : undefined;
        const monthWord = formatMonthWord(row.monthKey);
        const monthWithYear = formatMonthWithYear(row.monthKey);
        const dayOnly = formatDayOfMonth(row.date);
        const hay =
          `${row.date} ${dayOnly} ${monthWord} ${monthWithYear} ${row.description} ${descTagNames} ${row.amount} ${row.sourceKind ?? ''} ${row.isLoan ? 'loan' : ''} ${row.businessLoanId ? 'loan business' : ''} ${assignedItem?.name ?? ''} ${linkedCard?.name ?? ''} ${paymentApp?.name ?? ''} ${row.isCardCreditCharge || row.isCreditDisplayOnly ? 'credit' : ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [rows, searchQuery, typeFilter, sourceKindFilter, sourceItemFilter, itemLookup, cardMap, appMap]);

  const monthlyEntryCountMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const row of filteredRows) {
      map.set(row.monthKey, (map.get(row.monthKey) ?? 0) + 1);
    }
    return map;
  }, [filteredRows]);

  const selectableFilteredRows = useMemo(
    () => filteredRows.filter((row) => !row.automationId && !row.deficitBankTxId),
    [filteredRows]
  );

  const monthRowIdsMap = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const row of filteredRows) {
      if (row.automationId || row.deficitBankTxId) continue;
      const list = map.get(row.monthKey);
      if (list) list.push(row.id);
      else map.set(row.monthKey, [row.id]);
    }
    return map;
  }, [filteredRows]);

  const handleToggleMonthSelection = (monthKey: string) => {
    const monthIds = monthRowIdsMap.get(monthKey) ?? [];
    if (monthIds.length === 0) return;
    const allMonthSelected = monthIds.every((id) => selectedIds.has(id));
    const next = new Set(selectedIds);
    if (allMonthSelected) {
      for (const id of monthIds) next.delete(id);
    } else {
      for (const id of monthIds) next.add(id);
    }
    onSelectAllVisible(Array.from(next));
  };

  const shouldIncludeToday = useMemo(() => {
    const inVisiblePeriod = isAllTime || viewedMonth === todayMonth;
    if (!inVisiblePeriod) return false;
    if (typeFilter !== 'all' || sourceKindFilter !== 'all' || sourceItemFilter !== 'all') {
      return false;
    }
    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    const todayHay =
      `today ${todayKey} ${todayDay} ${todayMonthName} ${todayHumanDate} live balance`.toLowerCase();
    return todayHay.includes(q);
  }, [
    isAllTime,
    viewedMonth,
    todayMonth,
    typeFilter,
    sourceKindFilter,
    sourceItemFilter,
    searchQuery,
    todayKey,
    todayDay,
    todayMonthName,
    todayHumanDate,
  ]);

  const hasActiveDropdownFilter =
    typeFilter !== 'all' ||
    sourceKindFilter !== 'all' ||
    sourceItemFilter !== 'all';

  const hasActiveFilter =
    searchQuery.trim().length > 0 || hasActiveDropdownFilter;

  const timelineEntries = useMemo<TimelineEntry[]>(() => {
    if (hasActiveFilter && filteredRows.length === 0) {
      return [];
    }

    const shouldIncludeStart = isAllTime || isRootStart;
    const startEntry: TimelineEntry | null = shouldIncludeStart
      ? {
          kind: 'start',
          key: `start-${startingMonthKey}`,
          date: startingDate,
          monthKey: startingMonthKey,
          balance: startingBalance,
          label: 'Initial Balance',
        }
      : null;

    const txEntries: TimelineEntry[] = filteredRows.map((row) => ({
      kind: 'tx',
      key: `tx-${row.id}`,
      date: row.date,
      monthKey: row.monthKey,
      row,
    }));

    if (!shouldIncludeToday) {
      return startEntry ? [startEntry, ...txEntries] : txEntries;
    }

    const todayEntry: TimelineEntry = {
      kind: 'today',
      key: `today-${todayKey}`,
      date: todayKey,
      monthKey: todayMonth,
      runningBalance: currentOnHandBalance,
    };

    const insertIdx = txEntries.findIndex((entry) => entry.date > todayKey);
    const mergedWithToday =
      insertIdx === -1
        ? [...txEntries, todayEntry]
        : [
            ...txEntries.slice(0, insertIdx),
            todayEntry,
            ...txEntries.slice(insertIdx),
          ];

    return startEntry ? [startEntry, ...mergedWithToday] : mergedWithToday;
  }, [
    hasActiveFilter,
    filteredRows,
    startingMonthKey,
    startingDate,
    startingBalance,
    isAllTime,
    isRootStart,
    shouldIncludeToday,
    todayKey,
    todayMonth,
    currentOnHandBalance,
  ]);

  const todayEntry = useMemo(
    () =>
      timelineEntries.find(
        (entry): entry is Extract<TimelineEntry, { kind: 'today' }> => entry.kind === 'today'
      ) ?? null,
    [timelineEntries]
  );

  const resolveRowTag = useCallback(
    (row: ComputedTransactionRow): ResolvedRowTag | null => {
      const assignedItem =
        row.sourceKind && row.sourceId
          ? itemLookup.get(`${row.sourceKind}:${row.sourceId}`)
          : undefined;
      if (assignedItem) {
        return {
          tagKey: `item:${assignedItem.kind}:${assignedItem.id}`,
          tagName: assignedItem.name,
        };
      }
      const isAutomationRow = Boolean(row.automationId);
      if (
        isAutomationRow &&
        isDefaultAutomationTag(row.description, undefined, row.sourceKind)
      ) {
        const cleanDesc = row.description.trim();
        if (cleanDesc) {
          return {
            tagKey: `auto:${cleanDesc.toLowerCase()}`,
            tagName: cleanDesc,
          };
        }
      }
      return null;
    },
    [itemLookup]
  );

  const groupedTimelineEntries = useMemo<GroupedTimelineEntry[]>(
    () => buildGroupedTimelineEntries(timelineEntries, resolveRowTag, hiddenIds, todayKey, cards),
    [timelineEntries, resolveRowTag, hiddenIds, todayKey, cards]
  );

  // Earliest chronological future entry after Today / Live Balance whose running balance drops below 0
  const nearestFutureDeficit = useMemo<{
    entryKey: string;
    rowId: string | null;
    target: DeficitRescueTarget;
  } | null>(() => {
    for (const entry of groupedTimelineEntries) {
      if (entry.kind === 'today' || entry.kind === 'start') continue;
      if (entry.kind === 'tx') {
        const row = entry.row;
        if (row.date <= todayKey) continue;
        if (row.isHidden || hiddenIds.has(row.id)) continue;
        if (row.runningBalance < 0) {
          return {
            entryKey: entry.key,
            rowId: row.id,
            target: {
              date: row.date,
              balance: row.runningBalance,
              deficitAmount: Math.round(Math.abs(row.runningBalance) * 100) / 100,
              label: row.description || 'Upcoming Expense',
            },
          };
        }
      } else if (entry.kind === 'group') {
        if (entry.date <= todayKey) continue;
        if (entry.endingBalance < 0) {
          const firstNegChild = entry.children.find(
            (c) => !c.isHidden && !hiddenIds.has(c.id) && c.runningBalance < 0
          );
          const label =
            entry.groupKind === 'card-due'
              ? `${entry.cardName || 'Card'} Due`
              : entry.highlightedDescription || entry.compactDescription || 'Grouped Expense';
          return {
            entryKey: entry.key,
            rowId: firstNegChild?.id ?? null,
            target: {
              date: entry.date,
              balance: entry.endingBalance,
              deficitAmount: Math.round(Math.abs(entry.endingBalance) * 100) / 100,
              label,
            },
          };
        }
      }
    }
    return null;
  }, [groupedTimelineEntries, todayKey, hiddenIds]);

  useLayoutEffect(() => {
    if (!highlightedTxId) return;
    const parentGroup = groupedTimelineEntries.find(
      (entry): entry is CashflowMergedGroupEntry =>
        entry.kind === 'group' && entry.children.some((c) => c.id === highlightedTxId)
    );
    if (!parentGroup) return;
    setExpandedGroupKeys((prev) => {
      if (prev.has(parentGroup.key)) return prev;
      const next = new Set(prev);
      next.add(parentGroup.key);
      return next;
    });
  }, [highlightedTxId, groupedTimelineEntries]);

  const toggleGroupExpanded = useCallback((group: CashflowMergedGroupEntry) => {
    setExpandedGroupKeys((prev) => {
      const next = new Set(prev);
      if (next.has(group.key)) {
        next.delete(group.key);
        setActiveRowId((cur) =>
          cur && group.children.some((c) => c.id === cur) ? null : cur
        );
      } else {
        next.add(group.key);
      }
      return next;
    });
  }, []);

  const handleGroupRowClick = useCallback(
    (group: CashflowMergedGroupEntry) => {
      if (isSelectionMode) {
        if (group.selectableIds.length === 0) return;
        const allGroupSelected = group.selectableIds.every((id) => selectedIds.has(id));
        const next = new Set(selectedIds);
        if (allGroupSelected) {
          for (const id of group.selectableIds) next.delete(id);
        } else {
          for (const id of group.selectableIds) next.add(id);
        }
        onSelectAllVisible(Array.from(next));
        return;
      }
      setActiveRowId(null);
      toggleGroupExpanded(group);
    },
    [isSelectionMode, selectedIds, onSelectAllVisible, toggleGroupExpanded]
  );

  const getDistinctGroupTagItems = (group: CashflowMergedGroupEntry): FilterOptionItem[] => {
    const seen = new Set<string>();
    const items: FilterOptionItem[] = [];
    const pushKey = (key: string) => {
      if (seen.has(key) || items.length >= 4) return;
      const item = itemLookup.get(key);
      if (!item) return;
      seen.add(key);
      items.push(item);
    };

    for (const child of group.children) {
      if (child.sourceKind && child.sourceId) {
        pushKey(`${child.sourceKind}:${child.sourceId}`);
      } else if (child.descriptionTags && child.descriptionTags.length > 0) {
        for (const tagKey of child.descriptionTags) {
          pushKey(tagKey);
        }
      }
      if (items.length >= 4) break;
    }
    return items;
  };

  const monthGroups = useMemo(() => {
    const groups: { monthKey: string; entries: GroupedTimelineEntry[] }[] = [];
    for (const entry of groupedTimelineEntries) {
      const last = groups[groups.length - 1];
      if (!last || last.monthKey !== entry.monthKey) {
        groups.push({ monthKey: entry.monthKey, entries: [entry] });
      } else {
        last.entries.push(entry);
      }
    }
    return groups;
  }, [groupedTimelineEntries]);

  const measureStickyOffsets = useCallback(() => {
    const scrollEl = tableScrollRef.current;
    if (!scrollEl) return { theadHeight: 0, monthHeaderHeight: 0 };

    const thRect = theadRef.current?.getBoundingClientRect();
    const theadHeight = thRect && thRect.height > 0 ? Math.round(thRect.height) : 0;

    const monthSelector =
      theadHeight > 0 ? '[data-month-header-desktop]' : '[data-month-header-mobile]';
    const monthEl = scrollEl.querySelector(monthSelector);
    const monthRect = monthEl?.getBoundingClientRect();
    const monthHeaderHeight =
      monthRect && monthRect.height > 0 ? Math.round(monthRect.height) : 38;

    setStickyHeights((prev) =>
      prev.theadHeight === theadHeight && prev.monthHeaderHeight === monthHeaderHeight
        ? prev
        : { theadHeight, monthHeaderHeight }
    );

    return { theadHeight, monthHeaderHeight };
  }, []);

  const updateStickyTodayState = useCallback(
    (overrideOffset?: number) => {
      const scrollEl = tableScrollRef.current;
      if (!scrollEl || !todayEntry) {
        setIsTodaySticky(false);
        return;
      }

      const dEl = desktopTodayRowRef.current;
      const mEl = mobileTodayRowRef.current;
      const dRect = dEl?.getBoundingClientRect();
      const mRect = mEl?.getBoundingClientRect();
      const todayEl =
        dRect && dRect.height > 0 ? dEl : mRect && mRect.height > 0 ? mEl : null;

      if (!todayEl) {
        setIsTodaySticky(false);
        return;
      }

      const containerRect = scrollEl.getBoundingClientRect();
      const todayRect = todayEl.getBoundingClientRect();
      const stickyOffset =
        overrideOffset ?? stickyHeights.theadHeight + stickyHeights.monthHeaderHeight;
      const anchorTop = containerRect.top + stickyOffset;

      // Only stick directly below the month header bar AFTER scrolling down past Today's natural row
      setIsTodaySticky(todayRect.top < anchorTop - 2);
    },
    [todayEntry, stickyHeights.theadHeight, stickyHeights.monthHeaderHeight]
  );

  useLayoutEffect(() => {
    const scrollEl = tableScrollRef.current;
    if (!scrollEl) return;

    const syncMeasurements = () => {
      const { theadHeight, monthHeaderHeight } = measureStickyOffsets();
      updateStickyTodayState(theadHeight + monthHeaderHeight);
    };

    syncMeasurements();

    const ro = new ResizeObserver(() => {
      syncMeasurements();
    });
    ro.observe(scrollEl);
    if (theadRef.current) ro.observe(theadRef.current);

    return () => {
      ro.disconnect();
    };
  }, [timelineEntries, isSelectionMode, measureStickyOffsets, updateStickyTodayState]);

  useEffect(() => {
    if (lastHandledScrollTriggerRef.current === scrollResetTrigger) return;
    lastHandledScrollTriggerRef.current = scrollResetTrigger;

    if (highlightedTxId) return;

    const scrollToTodayOrTop = () => {
      const scrollEl = tableScrollRef.current;
      if (!scrollEl) return;

      const { theadHeight, monthHeaderHeight } = measureStickyOffsets();
      const stickyOffset = theadHeight + monthHeaderHeight;

      const dEl = desktopTodayRowRef.current;
      const mEl = mobileTodayRowRef.current;
      const dRect = dEl?.getBoundingClientRect();
      const mRect = mEl?.getBoundingClientRect();
      const todayEl =
        dRect && dRect.height > 0 ? dEl : mRect && mRect.height > 0 ? mEl : null;

      if (todayEl) {
        const containerRect = scrollEl.getBoundingClientRect();
        const todayRect = todayEl.getBoundingClientRect();
        const targetScrollTop = Math.max(
          0,
          scrollEl.scrollTop + (todayRect.top - containerRect.top) - stickyOffset - 6
        );
        scrollEl.scrollTop = targetScrollTop;
      } else {
        scrollEl.scrollTop = 0;
      }

      updateStickyTodayState(stickyOffset);
    };

    const raf = window.requestAnimationFrame(() => {
      scrollToTodayOrTop();
    });

    return () => {
      window.cancelAnimationFrame(raf);
    };
  }, [scrollResetTrigger, highlightedTxId, measureStickyOffsets, updateStickyTodayState]);

  const allVisibleSelected =
    selectableFilteredRows.length > 0 &&
    selectableFilteredRows.every((r) => selectedIds.has(r.id));

  const singleSelectedTx = useMemo(() => {
    if (selectedIds.size !== 1) return null;
    const targetId = Array.from(selectedIds)[0];
    const found = rows.find((r) => r.id === targetId) ?? null;
    return found && !found.automationId && !found.deficitBankTxId ? found : null;
  }, [selectedIds, rows]);

  const renderAssignedLogoBadge = (
    item: FilterOptionItem,
    compact = false,
    mini = false,
    extraCompact = false,
    accentColor?: string
  ) => {
    const size = extraCompact
      ? 'w-4 h-4'
      : mini
        ? 'w-[18px] h-[18px]'
        : compact
          ? 'w-5 h-5'
          : 'w-6 h-6';
    const iconSize = extraCompact
      ? 'w-2.5 h-2.5'
      : mini
        ? 'w-2.5 h-2.5'
        : compact
          ? 'w-3 h-3'
          : 'w-3.5 h-3.5';
    if (item.kind === 'app' && item.app) {
      return renderAppLogo(item.app, size);
    }
    if (item.kind === 'category' && item.category) {
      return renderCategoryLogo(
        item.category,
        size,
        iconSize,
        accentColor ?? SKYBLUE_THEME_COLOR
      );
    }
    if (item.kind === 'friend' && item.friend) {
      return <FunnyHumanAvatar logoId={item.friend.logoId} className={`${size} shrink-0`} />;
    }
    return null;
  };

  const renderLittleDescTagIcon = (
    item: FilterOptionItem,
    isPastDate: boolean,
    isHidden: boolean
  ) => {
    const size = isPastDate ? 'w-3.5 h-3.5' : 'w-4 h-4';
    const glyphSize = isPastDate ? 'w-2 h-2' : 'w-2.5 h-2.5';
    let visual: React.ReactNode = null;
    if (item.kind === 'app' && item.app) {
      visual = (
        <UserAppLogo
          app={item.app}
          sizeClass="w-full h-full rounded-full"
          textClass="text-[7px] font-bold"
        />
      );
    } else if (item.kind === 'category' && item.category) {
      const matched =
        getEssentialById(item.category.iconId) ?? matchEssentialByName(item.category.name);
      if (matched) {
        visual = (
          <span className="relative w-full h-full rounded-full overflow-hidden flex items-center justify-center">
            <svg viewBox="0 0 24 24" className="absolute inset-0 w-full h-full">
              <rect width="24" height="24" rx="12" fill={SKYBLUE_THEME_COLOR} />
            </svg>
            <CategoryLogoGlyph
              iconId={matched.id}
              categoryName={item.category.name}
              className={`relative ${glyphSize} text-white`}
            />
          </span>
        );
      } else {
        visual = (
          <span className="w-full h-full rounded-full bg-[#31b5ff] text-white flex items-center justify-center font-bold text-[7px]">
            {item.name.trim().slice(0, 2).toUpperCase() || '?'}
          </span>
        );
      }
    } else if (item.kind === 'friend' && item.friend) {
      visual = (
        <FunnyHumanAvatar logoId={item.friend.logoId} className="w-full h-full rounded-full" />
      );
    }

    if (!visual) return null;

    return (
      <span
        key={item.key}
        title={item.name}
        aria-label={item.name}
        className={`inline-flex items-center justify-center ${size} rounded-full overflow-hidden ring-1 ring-slate-200/85 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.08)] shrink-0 ${
          isHidden ? 'grayscale opacity-65' : ''
        }`}
      >
        {visual}
      </span>
    );
  };

  // Track exact viewport geometry for the portaled Bookmark Drag Tab outside the popped row's left edge
  useLayoutEffect(() => {
    if (!activeRowId || isSelectionMode || dragVisual !== null) {
      setBookmarkAnchor(null);
      return;
    }

    const activeRow = filteredRows.find((r) => r.id === activeRowId);
    if (!activeRow || activeRow.automationId || activeRow.deficitBankTxId) {
      setBookmarkAnchor(null);
      return;
    }

    let rafId: number | null = null;

    const measure = () => {
      const desktopEl = document.getElementById(`tx-row-${activeRowId}`);
      const mobileEl = document.getElementById(`tx-row-m-${activeRowId}`);
      const dRect = desktopEl?.getBoundingClientRect();
      const mRect = mobileEl?.getBoundingClientRect();

      let mode: 'desktop' | 'mobile' | null = null;
      let rowRect: DOMRect | null = null;

      if (dRect && dRect.width > 0 && dRect.height > 0) {
        mode = 'desktop';
        rowRect = dRect;
      } else if (mRect && mRect.width > 0 && mRect.height > 0) {
        mode = 'mobile';
        rowRect = mRect;
      }

      if (!mode || !rowRect) {
        setBookmarkAnchor(null);
        return;
      }

      const scrollEl = tableScrollRef.current;
      if (scrollEl) {
        const containerRect = scrollEl.getBoundingClientRect();
        const headerOffset =
          mode === 'desktop'
            ? stickyHeightsRef.current.theadHeight + stickyHeightsRef.current.monthHeaderHeight
            : stickyHeightsRef.current.monthHeaderHeight;
        const visibleTop = containerRect.top + headerOffset - 4;
        const visibleBottom = containerRect.bottom + 4;
        const rowCenterY = rowRect.top + rowRect.height / 2;

        if (rowCenterY < visibleTop || rowCenterY > visibleBottom) {
          setBookmarkAnchor(null);
          return;
        }
      }

      const tabWidth = mode === 'desktop' ? 26 : 28;
      const tabHeight = Math.min(Math.max(30, Math.round(rowRect.height - 6)), 40);
      const top = Math.round(rowRect.top + (rowRect.height - tabHeight) / 2);
      const left = Math.max(2, Math.round(rowRect.left - tabWidth + 2));

      setBookmarkAnchor((prev) =>
        prev &&
        prev.row.id === activeRow.id &&
        prev.mode === mode &&
        prev.top === top &&
        prev.left === left &&
        prev.height === tabHeight
          ? prev
          : {
              row: activeRow,
              mode,
              top,
              left,
              height: tabHeight,
            }
      );
    };

    const scheduleMeasure = () => {
      if (rafId !== null) return;
      rafId = window.requestAnimationFrame(() => {
        rafId = null;
        measure();
      });
    };

    measure();
    const initRaf = window.requestAnimationFrame(measure);
    const scrollEl = tableScrollRef.current;
    scrollEl?.addEventListener('scroll', scheduleMeasure, { passive: true });
    window.addEventListener('scroll', scheduleMeasure, { passive: true });
    window.addEventListener('resize', scheduleMeasure, { passive: true });

    return () => {
      window.cancelAnimationFrame(initRaf);
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      scrollEl?.removeEventListener('scroll', scheduleMeasure);
      window.removeEventListener('scroll', scheduleMeasure);
      window.removeEventListener('resize', scheduleMeasure);
    };
  }, [activeRowId, isSelectionMode, dragVisual, filteredRows]);

  const triggerCopyAnimation = useCallback(
    (createdPairs: Array<{ sourceId: string; newId: string }>) => {
      if (createdPairs.length === 0) return;

      const flatEntries = monthGroups.flatMap((g) => g.entries);
      const newIds: string[] = [];
      const aboveIds: string[] = [];
      const belowKeys: string[] = [];

      for (const { sourceId, newId } of createdPairs) {
        newIds.push(newId);
        aboveIds.push(sourceId);
        const idx = flatEntries.findIndex(
          (e) =>
            (e.kind === 'tx' && e.row.id === sourceId) ||
            (e.kind === 'group' && e.children.some((c) => c.id === sourceId))
        );
        if (idx >= 0 && idx + 1 < flatEntries.length) {
          belowKeys.push(flatEntries[idx + 1].key);
        }
      }

      setBubbleNewIds((prev) => {
        const next = new Set(prev);
        for (const id of newIds) next.add(id);
        return next;
      });
      setPartingAboveIds((prev) => {
        const next = new Set(prev);
        for (const id of aboveIds) next.add(id);
        return next;
      });
      setPartingBelowKeys((prev) => {
        const next = new Set(prev);
        for (const key of belowKeys) next.add(key);
        return next;
      });

      const partTimer = window.setTimeout(() => {
        setPartingAboveIds((prev) => {
          const next = new Set(prev);
          for (const id of aboveIds) next.delete(id);
          return next;
        });
        setPartingBelowKeys((prev) => {
          const next = new Set(prev);
          for (const key of belowKeys) next.delete(key);
          return next;
        });
      }, 520);

      const bubbleTimer = window.setTimeout(() => {
        setBubbleNewIds((prev) => {
          const next = new Set(prev);
          for (const id of newIds) next.delete(id);
          return next;
        });
      }, 1600);

      copyAnimTimersRef.current.push(partTimer, bubbleTimer);
    },
    [monthGroups]
  );

  const handleInlineCopyRow = useCallback(
    (row: Transaction) => {
      setActiveRowId(null);
      const createdPairs = onCloneSingle(row);
      triggerCopyAnimation(createdPairs);
    },
    [onCloneSingle, triggerCopyAnimation]
  );

  const handleInlineCopySelection = useCallback(() => {
    setActiveRowId(null);
    const createdPairs = onCloneSelected();
    if (createdPairs.length > 0) {
      setIsSelectionMode(false);
      triggerCopyAnimation(createdPairs);
    }
  }, [onCloneSelected, triggerCopyAnimation]);

  const computeDropTargetAtY = useCallback(
    (
      clientY: number,
      draggedId: string,
      mode: 'desktop' | 'mobile'
    ): { rowId: string; placement: 'before' | 'after'; targetDate: string } | null => {
      const scrollEl = tableScrollRef.current;
      if (!scrollEl) return null;

      const selector = mode === 'desktop' ? 'tr[data-tx-row-id]' : 'div[data-tx-row-id]';
      const nodes = Array.from(scrollEl.querySelectorAll<HTMLElement>(selector));
      const candidates: Array<{ id: string; date: string; rect: DOMRect }> = [];

      for (const el of nodes) {
        const id = el.dataset.txRowId;
        const date = el.dataset.txDate;
        if (!id || !date || id === draggedId) continue;
        const rect = el.getBoundingClientRect();
        if (rect.height <= 0) continue;
        candidates.push({ id, date, rect });
      }

      if (candidates.length === 0) return null;

      const first = candidates[0];
      if (clientY <= first.rect.top + first.rect.height / 2) {
        return { rowId: first.id, placement: 'before', targetDate: first.date };
      }

      for (let i = 0; i < candidates.length; i++) {
        const item = candidates[i];
        const mid = item.rect.top + item.rect.height / 2;
        if (clientY <= mid) {
          return { rowId: item.id, placement: 'before', targetDate: item.date };
        }
      }

      const last = candidates[candidates.length - 1];
      return { rowId: last.id, placement: 'after', targetDate: last.date };
    },
    []
  );

  const handleDragPointerDown = useCallback(
    (
      e: React.PointerEvent<HTMLButtonElement>,
      row: ComputedTransactionRow,
      mode: 'desktop' | 'mobile'
    ) => {
      if (row.automationId || row.deficitBankTxId) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      e.stopPropagation();
      e.preventDefault();

      // Tear down any lingering drag session defensively
      if (dragMetaRef.current) {
        if (dragMetaRef.current.rafId !== null) {
          window.cancelAnimationFrame(dragMetaRef.current.rafId);
        }
        dragMetaRef.current.cleanupListeners?.();
        dragMetaRef.current = null;
      }

      const rowEl = document.getElementById(
        mode === 'desktop' ? `tx-row-${row.id}` : `tx-row-m-${row.id}`
      );
      const scrollEl = tableScrollRef.current;
      const fallbackRect = scrollEl?.getBoundingClientRect();
      const rowRect = rowEl?.getBoundingClientRect();
      const rowLeft = rowRect ? rowRect.left : fallbackRect ? fallbackRect.left + 8 : 16;
      const rowWidth = rowRect
        ? rowRect.width
        : fallbackRect
          ? Math.max(240, fallbackRect.width - 16)
          : 320;
      const rowHeight = rowRect ? rowRect.height : 48;
      const grabOffsetY = rowRect ? e.clientY - rowRect.top : rowHeight / 2;

      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Ignore capture failure on synthetic or unsupported browsers
      }

      const prevUserSelect = document.body.style.userSelect;
      const prevCursor = document.body.style.cursor;
      document.body.style.userSelect = 'none';
      document.body.style.cursor = 'grabbing';

      const syncDropTarget = (clientY: number) => {
        const meta = dragMetaRef.current;
        if (!meta) return;
        const nextTarget = computeDropTargetAtY(clientY, meta.row.id, meta.mode);
        const prev = meta.dropTarget;
        if (
          prev?.rowId !== nextTarget?.rowId ||
          prev?.placement !== nextTarget?.placement ||
          prev?.targetDate !== nextTarget?.targetDate
        ) {
          meta.dropTarget = nextTarget;
          setDropTarget(nextTarget);
        }
      };

      const positionFloatingPreview = (clientY: number) => {
        const meta = dragMetaRef.current;
        const previewEl = floatingPreviewRef.current;
        if (!meta || !previewEl) return;
        const minTop = 8;
        const maxTop = Math.max(minTop, window.innerHeight - meta.rowHeight - 8);
        const targetTop = Math.min(maxTop, Math.max(minTop, clientY - meta.grabOffsetY));
        previewEl.style.transform = `translate3d(${meta.rowLeft}px, ${targetTop}px, 0)`;
      };

      const startAutoScrollLoop = () => {
        const step = () => {
          const meta = dragMetaRef.current;
          if (!meta || !meta.hasMoved) return;

          const container = tableScrollRef.current;
          if (container) {
            const rect = container.getBoundingClientRect();
            const topZone =
              rect.top +
              (meta.mode === 'desktop'
                ? stickyHeightsRef.current.theadHeight + stickyHeightsRef.current.monthHeaderHeight
                : stickyHeightsRef.current.monthHeaderHeight) +
              32;
            const bottomZone = rect.bottom - 56;
            let delta = 0;

            if (meta.latestY < topZone) {
              const intensity = Math.min(1, Math.max(0.18, (topZone - meta.latestY) / 56));
              delta = -Math.round(intensity * 14);
            } else if (meta.latestY > bottomZone) {
              const intensity = Math.min(1, Math.max(0.18, (meta.latestY - bottomZone) / 56));
              delta = Math.round(intensity * 14);
            }

            if (delta !== 0) {
              const prevTop = container.scrollTop;
              container.scrollTop += delta;
              if (container.scrollTop !== prevTop) {
                syncDropTarget(meta.latestY);
              }
            }
          }

          meta.rafId = window.requestAnimationFrame(step);
        };

        if (dragMetaRef.current && dragMetaRef.current.rafId === null) {
          dragMetaRef.current.rafId = window.requestAnimationFrame(step);
        }
      };

      const finishDrag = (commit: boolean) => {
        const meta = dragMetaRef.current;
        if (!meta) return;
        if (meta.rafId !== null) {
          window.cancelAnimationFrame(meta.rafId);
        }
        meta.cleanupListeners?.();
        dragMetaRef.current = null;

        document.body.style.userSelect = prevUserSelect;
        document.body.style.cursor = prevCursor;

        setDragVisual(null);
        setDropTarget(null);

        if (meta.hasMoved) {
          lastDragEndedAtRef.current = performance.now();
        }

        if (commit && meta.hasMoved && meta.dropTarget) {
          const moved = onMoveTransactionRef.current(
            meta.row.id,
            meta.dropTarget.rowId,
            meta.dropTarget.placement
          );
          setActiveRowId(null);
          if (moved) {
            const movedId = meta.row.id;
            setDragSettledIds((prev) => {
              const next = new Set(prev);
              next.add(movedId);
              return next;
            });
            const settleTimer = window.setTimeout(() => {
              setDragSettledIds((prev) => {
                const next = new Set(prev);
                next.delete(movedId);
                return next;
              });
            }, 1100);
            copyAnimTimersRef.current.push(settleTimer);
          }
        }
      };

      const handlePointerMove = (moveEvent: PointerEvent) => {
        const meta = dragMetaRef.current;
        if (!meta || moveEvent.pointerId !== meta.pointerId) return;
        meta.latestY = moveEvent.clientY;

        if (!meta.hasMoved) {
          if (Math.abs(moveEvent.clientY - meta.startY) < 4) return;
          meta.hasMoved = true;
          const initialTop = Math.min(
            Math.max(8, window.innerHeight - meta.rowHeight - 8),
            Math.max(8, moveEvent.clientY - meta.grabOffsetY)
          );
          setDragVisual({
            row: meta.row,
            mode: meta.mode,
            left: meta.rowLeft,
            width: meta.rowWidth,
            height: meta.rowHeight,
            initialTop,
          });
          syncDropTarget(moveEvent.clientY);
          startAutoScrollLoop();
          return;
        }

        positionFloatingPreview(moveEvent.clientY);
        syncDropTarget(moveEvent.clientY);
      };

      const handleTouchMove = (touchEvent: TouchEvent) => {
        if (dragMetaRef.current) {
          touchEvent.preventDefault();
        }
      };

      const handlePointerUp = (upEvent: PointerEvent) => {
        const meta = dragMetaRef.current;
        if (!meta || upEvent.pointerId !== meta.pointerId) return;
        finishDrag(true);
      };

      const handlePointerCancel = (cancelEvent: PointerEvent) => {
        const meta = dragMetaRef.current;
        if (!meta || cancelEvent.pointerId !== meta.pointerId) return;
        finishDrag(false);
      };

      const handleKeyDown = (keyEvent: KeyboardEvent) => {
        if (keyEvent.key === 'Escape') {
          finishDrag(false);
        }
      };

      window.addEventListener('pointermove', handlePointerMove, { passive: true });
      window.addEventListener('pointerup', handlePointerUp);
      window.addEventListener('pointercancel', handlePointerCancel);
      window.addEventListener('touchmove', handleTouchMove, { passive: false });
      window.addEventListener('keydown', handleKeyDown);

      dragMetaRef.current = {
        row,
        mode,
        pointerId: e.pointerId,
        startY: e.clientY,
        latestY: e.clientY,
        grabOffsetY,
        rowLeft,
        rowWidth,
        rowHeight,
        hasMoved: false,
        dropTarget: null,
        rafId: null,
        cleanupListeners: () => {
          window.removeEventListener('pointermove', handlePointerMove);
          window.removeEventListener('pointerup', handlePointerUp);
          window.removeEventListener('pointercancel', handlePointerCancel);
          window.removeEventListener('touchmove', handleTouchMove);
          window.removeEventListener('keydown', handleKeyDown);
        },
      };
    },
    [computeDropTargetAtY]
  );

  const handleRowClick = (row: ComputedTransactionRow) => {
    if (dragMetaRef.current?.hasMoved) return;
    if (performance.now() - lastDragEndedAtRef.current < 180) return;
    if (row.deficitBankTxId) return;
    if (isSelectionMode) {
      if (row.automationId) return;
      onToggleSelect(row.id);
      return;
    }
    setActiveRowId((prev) => (prev === row.id ? null : row.id));
  };

  const renderFloatingCircleIcons = (
    row: ComputedTransactionRow,
    positionClass: string,
    compact = false
  ) => {
    const btnSize = compact ? 'w-8 h-8' : 'w-9 h-9';
    const iconSize = compact ? 'w-3.5 h-3.5' : 'w-4 h-4';

    if (row.deficitBankTxId) {
      return null;
    }

    if (row.automationId) {
      return (
        <motion.div
          key={`floating-actions-${row.id}`}
          initial={{ opacity: 0, scale: 0.85, x: 8 }}
          animate={{ opacity: 1, scale: 1, x: 0 }}
          exit={{ opacity: 0, scale: 0.85, x: 8 }}
          transition={{ type: 'spring', stiffness: 460, damping: 28 }}
          onClick={(e) => e.stopPropagation()}
          className={`${positionClass} flex items-center gap-1.5`}
          role="group"
          aria-label={`Automation action for ${row.description}`}
        >
          <button
            type="button"
            title={
              onOpenAutomation
                ? `Open ${row.description} automation`
                : 'Generated by automation'
            }
            aria-label={`Open ${row.description} automation`}
            disabled={!onOpenAutomation}
            onClick={(e) => {
              e.stopPropagation();
              if (!onOpenAutomation || !row.automationId) return;
              setActiveRowId(null);
              onOpenAutomation(row.automationId);
            }}
            className={`${btnSize} rounded-full bg-white hover:bg-[#ff0000] text-[#ff0000] hover:text-white border border-rose-200 hover:border-[#ff0000] shadow-[0_4px_14px_rgba(15,23,42,0.15)] flex items-center justify-center transition-all hover:scale-110 active:scale-95 cursor-pointer disabled:opacity-60 disabled:cursor-default disabled:hover:scale-100 disabled:hover:bg-white disabled:hover:text-[#ff0000]`}
          >
            <Repeat className={iconSize} />
          </button>
        </motion.div>
      );
    }

    return (
      <motion.div
        key={`floating-actions-${row.id}`}
        initial={{ opacity: 0, scale: 0.85, x: 8 }}
        animate={{ opacity: 1, scale: 1, x: 0 }}
        exit={{ opacity: 0, scale: 0.85, x: 8 }}
        transition={{ type: 'spring', stiffness: 460, damping: 28 }}
        onClick={(e) => e.stopPropagation()}
        className={`${positionClass} flex items-center gap-1.5`}
        role="group"
        aria-label={`Quick actions for ${row.description}`}
      >
        <button
          type="button"
          title="Delete entry"
          aria-label={`Delete ${row.description}`}
          onClick={(e) => {
            e.stopPropagation();
            setPendingDelete({ kind: 'single', tx: row });
          }}
          className={`${btnSize} rounded-full bg-white hover:bg-[#ff0000] text-[#ff0000] hover:text-white border border-rose-200 hover:border-[#ff0000] shadow-[0_4px_14px_rgba(15,23,42,0.15)] flex items-center justify-center transition-all hover:scale-110 active:scale-95 cursor-pointer`}
        >
          <Trash2 className={iconSize} />
        </button>

        <button
          type="button"
          title={row.hearted ? 'Remove highlight' : 'Highlight row'}
          aria-label={
            row.hearted
              ? `Remove highlight from ${row.description}`
              : `Highlight ${row.description}`
          }
          aria-pressed={Boolean(row.hearted)}
          onClick={(e) => {
            e.stopPropagation();
            onToggleHeart(row.id);
          }}
          className={`${btnSize} rounded-full border shadow-[0_4px_14px_rgba(15,23,42,0.15)] flex items-center justify-center transition-all hover:scale-110 active:scale-95 cursor-pointer ${
            row.hearted
              ? 'bg-rose-500 border-rose-500 text-white hover:bg-rose-600'
              : 'bg-white border-rose-200 text-rose-500 hover:bg-rose-50'
          }`}
        >
          <Heart className={`${iconSize} ${row.hearted ? 'fill-white' : ''}`} />
        </button>

        <button
          type="button"
          title="Copy entry below"
          aria-label={`Copy ${row.description}`}
          onClick={(e) => {
            e.stopPropagation();
            handleInlineCopyRow(row);
          }}
          className={`${btnSize} rounded-full bg-white hover:bg-[#31b5ff] text-[#0284C7] hover:text-white border border-sky-200 hover:border-[#31b5ff] shadow-[0_4px_14px_rgba(15,23,42,0.15)] flex items-center justify-center transition-all hover:scale-110 active:scale-95 cursor-pointer`}
        >
          <Copy className={iconSize} />
        </button>

        <button
          type="button"
          title="Edit entry"
          aria-label={`Edit ${row.description}`}
          onClick={(e) => {
            e.stopPropagation();
            setActiveRowId(null);
            onEditTransaction(row);
          }}
          className={`${btnSize} rounded-full bg-white hover:bg-slate-700 text-slate-700 hover:text-white border border-slate-200 hover:border-slate-700 shadow-[0_4px_14px_rgba(15,23,42,0.15)] flex items-center justify-center transition-all hover:scale-110 active:scale-95 cursor-pointer`}
        >
          <Edit2 className={iconSize} />
        </button>
      </motion.div>
    );
  };

  return (
    <section
      id="ledger-section"
      className="rounded-[28px] lg-sheet lg-refract-edge overflow-hidden flex flex-col max-h-[calc(100dvh-11.5rem)] min-h-[340px]"
    >
      {/* Ledger Header (Fixed at Top of Liquid Glass Sheet) */}
      <div className="p-4 sm:p-5 border-b border-[rgba(130,138,152,0.14)] space-y-3 shrink-0 bg-white/50 backdrop-blur-xl z-30">
        {/* Aligned Header Row: Cashflow | View Mode | Search | Filter | Select | New entry */}
        <div className="flex items-center justify-between gap-2 sm:gap-3">
          <div className="min-w-0">
            <h1 className="text-lg sm:text-xl font-semibold tracking-[-0.02em] text-[#525866] leading-tight whitespace-nowrap">
              Cashflow
            </h1>
            <p className="text-[11px] sm:text-xs font-medium text-[#0284C7] leading-tight mt-0.5 truncate">
              {isAllTime
                ? `All-Time · ${todayMonthName} ${todayDay}, ${todayKey.slice(0, 4)}`
                : viewedMonth === todayMonth
                  ? `${todayMonthName} ${todayDay}, ${todayKey.slice(0, 4)}`
                  : viewedMonth
                    ? formatMonthWithYear(viewedMonth)
                    : `${todayMonthName} ${todayDay}, ${todayKey.slice(0, 4)}`}
            </p>
          </div>

          <div className="flex flex-1 min-w-0 items-center justify-end gap-1 sm:gap-2">
            {/* Single-Icon Month View / All-Time View Toggle */}
            <button
              type="button"
              aria-label={isAllTime ? 'Switch to Month view' : 'Switch to All-time view'}
              aria-pressed={isAllTime}
              title={
                isAllTime
                  ? 'All-time view — click for Month view'
                  : 'Month view — click for All-time view'
              }
              onClick={() => onToggleAllTime(!isAllTime)}
              className={`inline-flex items-center justify-center w-10 h-10 sm:w-11 sm:h-11 rounded-[14px] transition-all shrink-0 cursor-pointer ${
                isAllTime
                  ? 'lg-btn-tinted'
                  : 'lg-glass-control text-[#525866]'
              }`}
            >
              {isAllTime ? (
                <Layers className="w-4 h-4" />
              ) : (
                <CalendarDays className="w-4 h-4" />
              )}
            </button>

            {/* Unified Search Icon Button */}
            <button
              type="button"
              aria-label={searchOpen ? 'Close search' : 'Search cashflow'}
              aria-expanded={searchOpen || searchQuery.trim().length > 0}
              title={searchOpen ? 'Close search' : 'Search'}
              onClick={() => {
                setSearchOpen((prev) => {
                  const next = !prev;
                  if (!next) setSearchQuery('');
                  return next;
                });
              }}
              className={`inline-flex items-center justify-center w-10 h-10 sm:w-11 sm:h-11 rounded-[14px] transition-all shrink-0 cursor-pointer ${
                searchOpen || searchQuery.trim().length > 0
                  ? 'lg-btn-tinted'
                  : 'lg-glass-control text-[#525866]'
              }`}
            >
              <Search className="w-4 h-4" />
            </button>

            {/* Unified Filter Icon Button */}
            <button
              type="button"
              aria-label={filterOpen ? 'Hide filters' : 'Filter cashflow'}
              aria-expanded={filterOpen}
              title={filterOpen ? 'Hide filters' : 'Filters'}
              onClick={() => setFilterOpen((prev) => !prev)}
              className={`relative inline-flex items-center justify-center w-10 h-10 sm:w-11 sm:h-11 rounded-[14px] transition-all shrink-0 cursor-pointer ${
                filterOpen || hasActiveDropdownFilter
                  ? 'lg-btn-tinted'
                  : 'lg-glass-control text-[#525866]'
              }`}
            >
              <Filter className="w-4 h-4" />
              {hasActiveDropdownFilter && (
                <span
                  aria-hidden="true"
                  className="absolute top-2 right-2 w-2 h-2 rounded-full bg-[#31b5ff]"
                />
              )}
            </button>

            {/* Unified Select Icon Button */}
            <button
              type="button"
              disabled={rows.length === 0}
              aria-label={isSelectionMode ? 'Done selecting' : 'Select entries'}
              aria-pressed={isSelectionMode}
              title={isSelectionMode ? 'Done selecting' : 'Select entries'}
              onClick={() => {
                if (isSelectionMode) {
                  onClearSelection();
                  setIsSelectionMode(false);
                } else {
                  setActiveRowId(null);
                  setIsSelectionMode(true);
                }
              }}
              className={`inline-flex items-center justify-center w-10 h-10 sm:w-11 sm:h-11 rounded-[14px] transition-all shrink-0 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                isSelectionMode
                  ? 'lg-btn-tinted'
                  : 'lg-glass-control text-[#525866]'
              }`}
            >
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            </button>

            <button
              type="button"
              aria-label="New entry"
              title="New entry"
              onClick={onAddTransaction}
              className="inline-flex items-center justify-center sm:gap-1.5 w-10 h-10 sm:w-auto sm:min-h-[44px] sm:px-5 rounded-full lg-btn-primary font-semibold text-sm whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-4 h-4 shrink-0" />
              <span className="hidden sm:inline">New entry</span>
            </button>
          </div>
        </div>

        {/* Expandable Inline Search Input (All Screen Sizes) */}
        {(searchOpen || searchQuery.trim().length > 0) && (
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              autoFocus
              aria-label="Search cashflow"
              placeholder="Search description, date, month, amount, or tag..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full h-10 pl-9 pr-9 rounded-xl bg-slate-50 border border-slate-200 text-xs sm:text-sm text-gray-600 placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-[#31b5ff]"
            />
            {searchQuery && (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => setSearchQuery('')}
                className="w-7 h-7 flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 absolute right-1.5 top-1/2 -translate-y-1/2 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        )}

        {/* Desktop Selection Mode & Batch Action Strip */}
        {(isSelectionMode || selectedIds.size > 0) && (
          <div className="hidden md:flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[#E0F4FF]/60 border border-[#31b5ff]/30 px-3.5 py-2 text-xs">
            <span className="text-[#0369A1] font-semibold">
              {selectedIds.size === 0
                ? 'Tap or click entries below to select'
                : `${selectedIds.size} ${selectedIds.size === 1 ? 'entry' : 'entries'} selected`}
            </span>
            <div className="flex flex-wrap items-center gap-2">
              {selectableFilteredRows.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    if (allVisibleSelected) {
                      onClearSelection();
                    } else {
                      onSelectAllVisible(selectableFilteredRows.map((r) => r.id));
                    }
                  }}
                  className="px-2.5 py-1.5 rounded-lg bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  {allVisibleSelected ? 'Unselect All' : 'Select All'}
                </button>
              )}
              {selectedIds.size > 0 && (
                <>
                  <button
                    type="button"
                    onClick={handleInlineCopySelection}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#31b5ff] hover:bg-[#18A4F5] text-white font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    Copy Selected
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPendingDelete({ kind: 'bulk', count: selectedIds.size });
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#ff0000] hover:bg-red-700 text-white font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Delete Selected
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={() => {
                  onClearSelection();
                  setIsSelectionMode(false);
                }}
                className="px-2.5 py-1.5 rounded-lg text-slate-600 hover:text-gray-700 hover:bg-white/60 transition-colors cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>
        )}

        {/* Expandable Inline Filter Panel (All Screen Sizes) */}
        {filterOpen && (
          <div className="rounded-xl bg-slate-50/90 border border-slate-200/90 p-2.5 flex flex-wrap items-center gap-2">
            <select
              aria-label="Filter by cashflow amount type"
              value={typeFilter}
              onChange={(e) =>
                setTypeFilter(e.target.value as 'all' | TransactionType)
              }
              className={`flex-1 min-w-[115px] h-10 px-2.5 rounded-lg border text-xs font-semibold focus:outline-none focus:border-[#31b5ff] cursor-pointer ${
                typeFilter !== 'all'
                  ? 'bg-[#E0F4FF] border-[#31b5ff] text-[#0369A1]'
                  : 'bg-white border-slate-200 text-slate-600'
              }`}
            >
              <option value="all">Cashflow: All</option>
              <option value="inflow">Inflow (+₱)</option>
              <option value="outflow">Outflow (-₱)</option>
            </select>

            <select
              aria-label="Filter by option or category tag"
              value={sourceKindFilter}
              onChange={(e) =>
                handleSourceKindFilterChange(e.target.value as OptionsFilterValue)
              }
              className={`flex-1 min-w-[115px] h-10 px-2.5 rounded-lg border text-xs font-semibold focus:outline-none focus:border-[#31b5ff] cursor-pointer ${
                sourceKindFilter !== 'all'
                  ? 'bg-[#E0F4FF] border-[#31b5ff] text-[#0369A1]'
                  : 'bg-white border-slate-200 text-slate-600'
              }`}
            >
              <option value="all">Options: All</option>
              <option value="app">App</option>
              <option value="category">Category</option>
              <option value="friend">Friends</option>
              <option value="favorite">Favorite</option>
              <option value="loan">Loan</option>
            </select>

            <button
              type="button"
              aria-label="Filter by tags"
              onClick={() => setLogoModalOpen(true)}
              className={`flex-1 min-w-[130px] h-10 px-2.5 rounded-lg border text-xs font-semibold inline-flex items-center justify-between gap-1.5 focus:outline-none focus:border-[#31b5ff] cursor-pointer transition-colors ${
                activeLogoOption
                  ? 'bg-[#E0F4FF] border-[#31b5ff] text-[#0369A1]'
                  : 'bg-white border-slate-200 text-slate-600 hover:border-[#31b5ff]'
              }`}
            >
              <span className="inline-flex items-center gap-1.5 min-w-0">
                <span className="shrink-0">Tags:</span>
                {activeLogoOption ? (
                  <>
                    {renderAssignedLogoBadge(activeLogoOption, true)}
                    <span className="truncate">{activeLogoOption.name}</span>
                  </>
                ) : (
                  <span>All</span>
                )}
              </span>
              <ChevronDown className="w-3.5 h-3.5 shrink-0 opacity-70" />
            </button>

            {hasActiveDropdownFilter && (
              <button
                type="button"
                onClick={() => {
                  setTypeFilter('all');
                  setSourceKindFilter('all');
                  setSourceItemFilter('all');
                }}
                className="h-10 px-3 rounded-lg bg-white border border-slate-200 text-xs font-semibold text-[#0284C7] hover:bg-[#E0F4FF]/50 transition-colors cursor-pointer shrink-0"
              >
                Reset
              </button>
            )}
          </div>
        )}
      </div>

      {/* Empty / Filtered Empty State */}
      {timelineEntries.length === 0 ? (
        hasActiveFilter ? (
          <div className="p-10 text-center space-y-2">
            <p className="text-sm text-slate-600">No entries match your active search or filters.</p>
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setTypeFilter('all');
                setSourceKindFilter('all');
                setSourceItemFilter('all');
              }}
              className="text-xs font-semibold text-[#0284C7] hover:underline cursor-pointer"
            >
              Reset Filters
            </button>
          </div>
        ) : (
          <div className="p-8 text-center">
            <p className="text-xs sm:text-sm font-medium text-slate-400">empty</p>
          </div>
        )
      ) : (
        <div
          ref={tableScrollRef}
          onScroll={() => updateStickyTodayState()}
          className="relative flex-1 min-h-0 overflow-y-auto overflow-x-auto overscroll-contain"
        >
          {/* Sticky Today (Live Balance) Row Overlay — visible ONLY after scrolling down past Today */}
          {todayEntry && (
            <div
              className="sticky left-0 right-0 z-[25] h-0 overflow-visible pointer-events-none"
              style={{
                top: `${stickyHeights.theadHeight + stickyHeights.monthHeaderHeight}px`,
              }}
              aria-hidden={!isTodaySticky}
            >
              <div
                className={`w-full transition-opacity duration-150 ${
                  isTodaySticky
                    ? 'opacity-100 pointer-events-auto'
                    : 'opacity-0 pointer-events-none'
                }`}
              >
                {/* Desktop Sticky Today Bar — scaled up across md / lg / xl to match inline Live Balance */}
                <div className="hidden md:flex items-center justify-between gap-4 px-4 md:py-4 lg:py-4.5 xl:py-5 bg-[#F0F9FF] border-b-2 border-[#BAE6FD] shadow-[0_6px_18px_rgba(2,132,199,0.14)]">
                  <div className="flex items-center gap-3.5 min-w-0">
                    <span className="font-mono tabular-nums text-sm lg:text-base font-bold text-[#0284C7] min-w-[22px]">
                      {formatDayOfMonth(todayEntry.date)}
                    </span>
                    <span className="w-7 h-7 lg:w-8 lg:h-8 rounded-lg lg:rounded-xl bg-[#31b5ff] text-white inline-flex items-center justify-center shrink-0 shadow-xs">
                      <CalendarDays className="w-4 h-4 lg:w-[18px] lg:h-[18px]" />
                    </span>
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="text-sm lg:text-base font-bold text-[#0369A1]">Today</span>
                      <span className="text-slate-300" aria-hidden="true">
                        ·
                      </span>
                      <span className="text-xs lg:text-sm font-medium text-slate-600 truncate">
                        {todayHumanDate}
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <span className="text-xs lg:text-[13px] font-semibold text-[#0284C7]">
                      Live Balance
                    </span>
                    <span
                      className={`font-mono tabular-nums text-lg lg:text-xl xl:text-[22px] font-extrabold tracking-tight ${
                        todayEntry.runningBalance < 0 ? 'text-[#ff0000]' : 'text-[#0369A1]'
                      }`}
                    >
                      {formatPeso(todayEntry.runningBalance)}
                    </span>
                  </div>
                </div>

                {/* Mobile Sticky Today Bar */}
                <div className="md:hidden px-4 py-3 bg-[#F0F9FF] border-b border-[#BAE6FD] shadow-[0_4px_14px_rgba(2,132,199,0.12)] flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="font-mono tabular-nums text-sm font-bold text-[#0284C7] w-5 text-center shrink-0">
                      {formatDayOfMonth(todayEntry.date)}
                    </span>
                    <span className="w-7 h-7 rounded-lg bg-[#31b5ff] text-white inline-flex items-center justify-center shrink-0 shadow-xs">
                      <CalendarDays className="w-3.5 h-3.5" />
                    </span>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs font-bold text-[#0369A1]">Today</span>
                        <span className="text-slate-300" aria-hidden="true">
                          ·
                        </span>
                        <span className="text-[11px] font-medium text-slate-500 truncate">
                          {todayHumanDate}
                        </span>
                      </div>
                      <p className="text-[10px] font-semibold text-[#0284C7] leading-tight">
                        Live Balance
                      </p>
                    </div>
                  </div>
                  <span
                    className={`text-sm font-mono tabular-nums font-extrabold shrink-0 ${
                      todayEntry.runningBalance < 0 ? 'text-[#ff0000]' : 'text-[#0369A1]'
                    }`}
                  >
                    {formatPeso(todayEntry.runningBalance)}
                  </span>
                </div>
              </div>
            </div>
          )}

          {/* Desktop Table: Date | Tag | Amount | Net Balance | Description | Actions */}
          <div className="hidden md:block">
            <table className="w-full text-left border-separate border-spacing-0">
              <thead ref={theadRef}>
                <tr className="text-[11px] font-semibold text-slate-500">
                  <th className="sticky top-0 z-30 bg-slate-50 border-b border-slate-200 py-3 pl-4 pr-1 whitespace-nowrap w-px">
                    Date
                  </th>
                  <th className="sticky top-0 z-30 bg-slate-50 border-b border-slate-200 py-2 pl-1 pr-1.5 whitespace-nowrap w-px">
                    <button
                      type="button"
                      aria-label="Filter by tags"
                      onClick={() => setLogoModalOpen(true)}
                      className={`h-8 px-2 rounded-lg border text-[11px] font-semibold inline-flex items-center gap-1 max-w-[140px] focus:outline-none focus:border-[#31b5ff] cursor-pointer transition-colors ${
                        activeLogoOption
                          ? 'bg-[#E0F4FF] border-[#31b5ff] text-[#0369A1]'
                          : 'bg-white border-slate-200 text-slate-600 hover:border-[#31b5ff]'
                      }`}
                    >
                      <span className="shrink-0">Tags:</span>
                      {activeLogoOption ? (
                        <>
                          {renderAssignedLogoBadge(activeLogoOption, true)}
                          <span className="truncate">{activeLogoOption.name}</span>
                        </>
                      ) : (
                        <span>All</span>
                      )}
                      <ChevronDown className="w-3.5 h-3.5 shrink-0 opacity-70" />
                    </button>
                  </th>
                  <th className="sticky top-0 z-30 bg-slate-50 border-b border-slate-200 py-2 pl-1.5 pr-2 text-left whitespace-nowrap w-px">
                    <select
                      aria-label="Filter by cashflow amount type"
                      value={typeFilter}
                      onChange={(e) =>
                        setTypeFilter(e.target.value as 'all' | TransactionType)
                      }
                      className={`h-8 px-2 rounded-lg border text-[11px] font-semibold focus:outline-none focus:border-[#31b5ff] cursor-pointer ${
                        typeFilter !== 'all'
                          ? 'bg-[#E0F4FF] border-[#31b5ff] text-[#0369A1]'
                          : 'bg-white border-slate-200 text-slate-600'
                      }`}
                    >
                      <option value="all">Amount</option>
                      <option value="inflow">Inflow (+₱)</option>
                      <option value="outflow">Outflow (-₱)</option>
                    </select>
                  </th>
                  <th className="sticky top-0 z-30 bg-slate-50 border-b border-slate-200 py-3 pl-2 pr-3 text-right whitespace-nowrap w-px">
                    Net Balance
                  </th>
                  <th className="sticky top-0 z-30 bg-slate-50 border-b border-slate-200 py-3 pl-3 pr-2 whitespace-nowrap">
                    Description
                  </th>
                  <th className="sticky top-0 z-30 bg-slate-50 border-b border-slate-200 py-3 pl-1.5 pr-4 text-right whitespace-nowrap w-px">
                    Actions
                  </th>
                </tr>
              </thead>
              {monthGroups.map((group) => {
                const monthWithYear = formatMonthWithYear(group.monthKey);
                const monthEntryCount = monthlyEntryCountMap.get(group.monthKey) ?? 0;
                const monthIds = monthRowIdsMap.get(group.monthKey) ?? [];
                const isMonthAllSelected =
                  monthIds.length > 0 && monthIds.every((id) => selectedIds.has(id));
                const isMonthSomeSelected =
                  !isMonthAllSelected && monthIds.some((id) => selectedIds.has(id));

                return (
                  <tbody key={group.monthKey} className="text-sm">
                    <tr>
                      <td
                        colSpan={6}
                        data-month-header-desktop={group.monthKey}
                        style={{ top: `${stickyHeights.theadHeight}px` }}
                        className="sticky z-20 bg-[#31b5ff]/90 backdrop-blur-md border-y border-white/40 py-2.5 px-4 text-white"
                      >
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <div className="flex items-center gap-2 min-w-0">
                            {isSelectionMode && (
                              <button
                                type="button"
                                role="checkbox"
                                aria-checked={
                                  isMonthAllSelected
                                    ? true
                                    : isMonthSomeSelected
                                      ? 'mixed'
                                      : false
                                }
                                aria-label={`Select all entries in ${monthWithYear}`}
                                disabled={monthIds.length === 0}
                                onClick={() => handleToggleMonthSelection(group.monthKey)}
                                className="p-1.5 -m-1.5 inline-flex items-center justify-center cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                              >
                                <span
                                  className={`w-4 h-4 rounded-[4px] border flex items-center justify-center transition-colors ${
                                    isMonthAllSelected
                                      ? 'bg-white border-white text-[#31b5ff]'
                                      : isMonthSomeSelected
                                        ? 'bg-white/90 border-white text-[#31b5ff]'
                                        : 'bg-white/15 border-white/80 hover:border-white'
                                  }`}
                                >
                                  {isMonthAllSelected ? (
                                    <Check className="w-3 h-3" strokeWidth={3} />
                                  ) : isMonthSomeSelected ? (
                                    <Minus className="w-3 h-3" strokeWidth={3} />
                                  ) : null}
                                </span>
                              </button>
                            )}
                            <span className="font-semibold tracking-[-0.01em] text-white whitespace-nowrap">
                              {monthWithYear}
                            </span>
                          </div>
                          <span className="font-medium text-white/95 tabular-nums whitespace-nowrap shrink-0">
                            {monthEntryCount} {monthEntryCount === 1 ? 'entry' : 'entries'}
                          </span>
                        </div>
                      </td>
                    </tr>

                    {group.entries.map((entry) => {
                      if (entry.kind === 'start') {
                        const isStartNegative = entry.balance < 0;
                        return (
                          <tr
                            key={entry.key}
                            id="tx-row-start"
                            className="bg-slate-50/75 hover:bg-slate-100/70 transition-colors"
                          >
                            {/* 1. Date */}
                            <td
                              className="py-2.5 pl-4 pr-1 border-b border-slate-100 font-mono tabular-nums text-[11px] font-semibold text-slate-600 whitespace-nowrap w-px"
                              title={entry.date}
                            >
                              {formatDayOfMonth(entry.date)}
                            </td>

                            {/* 2. Tag / Icon */}
                            <td className="py-2.5 pl-1 pr-2 border-b border-slate-100 whitespace-nowrap w-px">
                              <div className="inline-flex items-center gap-1.5">
                                <span className="w-[18px] h-[18px] rounded-[5px] bg-[#E0F4FF] text-[#0284C7] inline-flex items-center justify-center shrink-0">
                                  <Wallet className="w-3 h-3" />
                                </span>
                                <span className="text-[11px] font-semibold text-slate-700">
                                  {entry.label}
                                </span>
                              </div>
                            </td>

                            {/* 3. Amount */}
                            <td className="py-2.5 pl-1.5 pr-2 border-b border-slate-100 text-left font-mono tabular-nums text-[12px] text-slate-400 whitespace-nowrap w-px">
                              —
                            </td>

                            {/* 4. Running / Net Balance */}
                            <td
                              className={`py-2.5 pl-2 pr-3 border-b border-slate-100 text-right font-mono tabular-nums text-[12.5px] font-bold whitespace-nowrap w-px ${
                                isStartNegative ? 'text-[#ff0000]' : 'text-slate-700'
                              }`}
                            >
                              {editingStartRow ? (
                                <input
                                  type="text"
                                  inputMode="decimal"
                                  aria-label="Starting balance amount"
                                  value={draftStartBalance}
                                  onChange={(e) => setDraftStartBalance(e.target.value)}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter') handleSaveStartRow();
                                    if (e.key === 'Escape') setEditingStartRow(false);
                                  }}
                                  autoFocus
                                  className="w-28 h-7 px-2 rounded-lg bg-white border border-[#31b5ff] text-right font-mono text-xs text-slate-800 focus:outline-none"
                                />
                              ) : (
                                formatPeso(entry.balance)
                              )}
                            </td>

                            {/* 5. Description */}
                            <td className="py-2.5 pl-3 pr-2 border-b border-slate-100 text-[12.5px] text-slate-600">
                              {editingStartRow ? (
                                <div className="flex items-center gap-2">
                                  <input
                                    type="date"
                                    min="1970-01-01"
                                    max="2999-12-31"
                                    aria-label="Starting balance date"
                                    value={draftStartDate}
                                    onChange={(e) => setDraftStartDate(e.target.value)}
                                    className="h-7 px-2 rounded-lg bg-white border border-slate-200 text-xs font-mono text-slate-700 focus:outline-none focus:border-[#31b5ff]"
                                  />
                                </div>
                              ) : (
                                <div className="flex items-center gap-1.5">
                                  <span className="font-semibold text-slate-700">
                                    {entry.label}
                                  </span>
                                  <span className="text-slate-300" aria-hidden="true">
                                    ·
                                  </span>
                                  <span className="text-xs font-medium text-slate-500">
                                    {formatHumanDate(entry.date)}
                                  </span>
                                </div>
                              )}
                            </td>

                            {/* 6. Actions */}
                            <td className="py-2.5 pl-1.5 pr-4 border-b border-slate-100 text-right w-px">
                              {onUpdateStartingBalance ? (
                                editingStartRow ? (
                                  <div className="inline-flex items-center justify-end gap-1">
                                    <button
                                      type="button"
                                      onClick={handleSaveStartRow}
                                      aria-label="Save starting balance"
                                      title="Save"
                                      className="w-7 h-7 rounded-lg bg-[#31b5ff] text-white inline-flex items-center justify-center hover:bg-[#18A4F5] cursor-pointer"
                                    >
                                      <Check className="w-3.5 h-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setDraftStartBalance(String(startingBalance));
                                        setDraftStartDate(startingDate);
                                        setEditingStartRow(false);
                                      }}
                                      aria-label="Cancel editing starting balance"
                                      title="Cancel"
                                      className="w-7 h-7 rounded-lg border border-slate-200 bg-white text-slate-500 inline-flex items-center justify-center hover:bg-slate-100 cursor-pointer"
                                    >
                                      <X className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => setEditingStartRow(true)}
                                    aria-label={`Edit ${entry.label}`}
                                    title={`Edit ${entry.label}`}
                                    className="w-7 h-7 rounded-lg text-slate-400 hover:text-[#0284C7] hover:bg-[#E0F4FF]/70 inline-flex items-center justify-center transition-colors cursor-pointer"
                                  >
                                    <Edit2 className="w-3.5 h-3.5" />
                                  </button>
                                )
                              ) : (
                                <span className="text-xs text-slate-300">—</span>
                              )}
                            </td>
                          </tr>
                        );
                      }

                      if (entry.kind === 'today') {
                        const isTodayNegative = entry.runningBalance < 0;
                        const isTodayPartingBelow = partingBelowKeys.has(entry.key);
                        return (
                          <tr
                            key={entry.key}
                            id="tx-row-today"
                            ref={desktopTodayRowRef}
                            className={`bg-[rgba(49,181,255,0.07)] hover:bg-[rgba(49,181,255,0.11)] transition-colors ${
                              isTodayPartingBelow ? 'cashflow-copy-part-below' : ''
                            }`}
                          >
                            {/* 1. Date (day of month) */}
                            <td
                              className="py-4 lg:py-5 pl-4 pr-1 border-y border-[rgba(49,181,255,0.16)] tabular-nums text-sm lg:text-base font-semibold text-[#31b5ff] whitespace-nowrap w-px"
                              title={entry.date}
                            >
                              {formatDayOfMonth(entry.date)}
                            </td>

                            {/* 2. Tag (enlarged Today focal icon + label directly after Date) */}
                            <td className="py-4 lg:py-5 pl-1 pr-2 border-y border-[rgba(49,181,255,0.16)] whitespace-nowrap w-px">
                              <div
                                className="inline-flex items-center gap-2"
                                title={`Today (${todayHumanDate})`}
                              >
                                <span className="w-7 h-7 lg:w-8 lg:h-8 rounded-lg lg:rounded-xl bg-[#31b5ff] text-white inline-flex items-center justify-center shrink-0 shadow-[0_3px_10px_rgba(49,181,255,0.28)]">
                                  <CalendarDays className="w-4 h-4 lg:w-[18px] lg:h-[18px]" />
                                </span>
                                <span className="text-sm lg:text-base font-semibold text-[#31b5ff]">
                                  Today
                                </span>
                              </div>
                            </td>

                            {/* 3. Cashflow Amount */}
                            <td className="py-4 lg:py-5 pl-1.5 pr-2 border-y border-[rgba(49,181,255,0.16)] text-left tabular-nums text-xs lg:text-sm text-[#808796] whitespace-nowrap w-px">
                              —
                            </td>

                            {/* 4. Running Net Balance (prominent Live Balance figure on desktop/large screens) */}
                            <td
                              className={`py-4 lg:py-5 pl-2 pr-3 border-y border-[rgba(49,181,255,0.16)] text-right tabular-nums text-lg lg:text-xl xl:text-[22px] font-bold tracking-[-0.02em] whitespace-nowrap w-px ${
                                isTodayNegative ? 'text-[#ff0000]' : 'text-[#31b5ff]'
                              }`}
                            >
                              {formatPeso(entry.runningBalance)}
                            </td>

                            {/* 5. Description */}
                            <td className="py-4 lg:py-5 pl-3 pr-2 border-y border-[rgba(49,181,255,0.16)] text-[#525866]">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="text-sm lg:text-base font-semibold text-[#31b5ff]">
                                  Live Balance
                                </span>
                                <span className="text-slate-300" aria-hidden="true">
                                  ·
                                </span>
                                <span className="text-xs lg:text-sm font-medium text-slate-600">
                                  {todayHumanDate}
                                </span>
                              </div>
                            </td>

                            {/* 6. Actions */}
                            <td className="py-4 lg:py-5 pl-1.5 pr-4 border-y border-[#BAE6FD] text-right text-xs lg:text-sm text-slate-300 w-px">
                              —
                            </td>
                          </tr>
                        );
                      }

                      const renderDesktopTxRow = (
                        row: ComputedTransactionRow,
                        rowEntryKey: string,
                        isNestedChild = false
                      ) => {
                        const isPastDate = row.date < todayKey;
                        const isHighlighted = highlightedTxId === row.id;
                        const isAutomationRow = Boolean(row.automationId);
                        const isDeficitBankRow = Boolean(row.deficitBankTxId);
                        const isSelected = !isAutomationRow && !isDeficitBankRow && selectedIds.has(row.id);
                        const isHidden = Boolean(row.isHidden || hiddenIds.has(row.id));
                        const isCreditDisplay = Boolean(row.isCreditDisplayOnly);
                        const isLoanInflow = Boolean(
                          row.isLoan && row.type === 'inflow' && !isCreditDisplay
                        );
                        const isLoanOutflow = Boolean(row.isLoan && row.type === 'outflow');
                        const isBeingDragged = dragVisual?.row.id === row.id;
                        const isPopped = !isSelectionMode && !isDeficitBankRow && activeRowId === row.id;
                        const hideDayButton = isPopped && !isAutomationRow && !isDeficitBankRow;
                        const isBubbleNew = bubbleNewIds.has(row.id);
                        const isDragSettled = dragSettledIds.has(row.id);
                        const isPartingAbove = partingAboveIds.has(row.id);
                        const isPartingBelow = partingBelowKeys.has(rowEntryKey);
                        const isDropBefore =
                          dragVisual !== null &&
                          dropTarget?.rowId === row.id &&
                          dropTarget.placement === 'before';
                        const isDropAfter =
                          dragVisual !== null &&
                          dropTarget?.rowId === row.id &&
                          dropTarget.placement === 'after';
                        const assignedItem =
                          row.sourceKind && row.sourceId
                            ? itemLookup.get(`${row.sourceKind}:${row.sourceId}`)
                            : undefined;
                        const isRedDefaultAutoIcon =
                          isAutomationRow &&
                          (assignedItem?.kind === 'category'
                            ? isDefaultAutomationTag(
                                assignedItem.category?.name ?? assignedItem.name,
                                assignedItem.category?.iconId,
                                'category'
                              )
                            : !assignedItem &&
                              isDefaultAutomationTag(row.description, undefined, row.sourceKind));
                        const cellPy = isPastDate ? 'py-1.5' : 'py-2';

                        return (
                          <tr
                            key={rowEntryKey}
                            id={`tx-row-${row.id}`}
                            data-tx-row-id={row.id}
                            data-tx-date={row.date}
                            onClick={() => handleRowClick(row)}
                            className={`${
                              isPastDate ? 'text-[11.5px] leading-tight' : 'text-[13px] leading-snug'
                            } transition-all duration-200 ease-out ${
                              isDeficitBankRow ? 'cursor-default' : 'cursor-pointer'
                            } ${
                              isSelectionMode ? 'select-none' : ''
                            } ${
                              isBeingDragged
                                ? 'opacity-30'
                                : !isHidden &&
                                    isPastDate &&
                                    !isSelected &&
                                    !isPopped &&
                                    !isHighlighted &&
                                    !isBubbleNew &&
                                    !isDragSettled
                                  ? 'opacity-[0.82] hover:opacity-100'
                                  : ''
                            } ${
                              isSelected
                                ? 'bg-[#E0F4FF]/75 ring-1 ring-inset ring-[#31b5ff]/60'
                                : isPopped && !isBeingDragged
                                    ? `${
                                        isHidden || isCreditDisplay
                                          ? 'bg-slate-100'
                                          : row.hearted
                                            ? 'bg-[#FAF7C2]'
                                            : isLoanOutflow
                                              ? 'bg-[#fae6ff]'
                                              : 'bg-white'
                                      } relative z-10 -translate-y-[2px] shadow-[0_10px_28px_rgba(15,23,42,0.14)] ring-1 ring-[#31b5ff]/45`
                                    : isHidden
                                      ? 'bg-slate-100/95 hover:bg-slate-200/70'
                                      : isCreditDisplay
                                        ? 'bg-slate-100/75 hover:bg-slate-100'
                                        : row.hearted
                                          ? 'bg-[#FAF7C2] hover:bg-[#F5F1B0]'
                                          : isLoanOutflow
                                            ? 'bg-[#fae6ff] hover:bg-[#f4d4ff]'
                                            : isHighlighted
                                              ? 'bg-[#E0F4FF]/50'
                                              : isNestedChild
                                                ? 'bg-[#F4FAFF]/70 hover:bg-[#E0F4FF]/45'
                                                : 'hover:bg-slate-50/90'
                            } ${isBubbleNew ? 'cashflow-row-bubble-born' : ''} ${
                              isDragSettled ? 'cashflow-drag-settle' : ''
                            } ${isPartingAbove ? 'cashflow-copy-part-above' : ''} ${
                              isPartingBelow ? 'cashflow-copy-part-below' : ''
                            } ${isDropBefore ? 'cashflow-drag-gap-before' : ''} ${
                              isDropAfter ? 'cashflow-drag-gap-after' : ''
                            }`}
                          >
                            {/* 1. Date (day of month — hides cleanly in place when popped on draggable rows; stays clickable on automation rows) */}
                            <td
                              className={`${cellPy} ${isNestedChild ? 'pl-7' : 'pl-4'} pr-1 border-b border-slate-100 font-mono tabular-nums ${
                                isHidden
                                  ? isPastDate
                                    ? 'text-[10px] font-medium text-slate-400'
                                    : 'text-[11px] font-semibold text-slate-400'
                                  : isPastDate
                                    ? 'text-[10px] font-medium text-slate-500'
                                    : 'text-[11px] font-semibold text-slate-600'
                              } whitespace-nowrap w-px`}
                              title={row.date}
                            >
                              <span className="inline-flex items-center gap-1.5">
                                {isSelectionMode &&
                                  (isDeficitBankRow ? (
                                    <PiggyBank
                                      className={`${isPastDate ? 'w-3 h-3' : 'w-3.5 h-3.5'} shrink-0 text-[#0F8A5F]`}
                                    />
                                  ) : isAutomationRow ? (
                                    <Repeat
                                      className={`${isPastDate ? 'w-3 h-3' : 'w-3.5 h-3.5'} shrink-0 text-rose-400`}
                                    />
                                  ) : (
                                    <CheckCircle2
                                      className={`${isPastDate ? 'w-3 h-3' : 'w-3.5 h-3.5'} shrink-0 transition-colors ${
                                        isSelected ? 'text-[#0284C7]' : 'text-slate-300'
                                      }`}
                                    />
                                  ))}
                                {isNestedChild && (
                                  <span
                                    aria-hidden="true"
                                    className="w-1.5 h-1.5 rounded-full bg-[#31b5ff]/45 shrink-0"
                                  />
                                )}
                                {isDeficitBankRow ? (
                                  <span
                                    className={`inline-flex items-center justify-center ${
                                      isPastDate
                                        ? 'min-w-[22px] min-h-[22px]'
                                        : 'min-w-[24px] min-h-[24px]'
                                    } px-1 -mx-1`}
                                  >
                                    {formatDayOfMonth(row.date)}
                                  </span>
                                ) : (
                                  <button
                                    type="button"
                                    aria-label={
                                      isHidden
                                        ? `Show ${row.description} (day ${formatDayOfMonth(row.date)})`
                                        : `Hide ${row.description} (day ${formatDayOfMonth(row.date)})`
                                    }
                                    aria-pressed={isHidden}
                                    aria-hidden={hideDayButton}
                                    tabIndex={hideDayButton ? -1 : 0}
                                    title={
                                      isHidden
                                        ? 'Restore entry to running balance'
                                        : 'Temporarily hide entry from running balance'
                                    }
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      onToggleHide(row.id);
                                    }}
                                    className={`inline-flex items-center justify-center ${
                                      isPastDate
                                        ? 'min-w-[22px] min-h-[22px]'
                                        : 'min-w-[24px] min-h-[24px]'
                                    } px-1 -mx-1 rounded-md hover:bg-slate-900/10 transition-opacity duration-150 cursor-pointer ${
                                      hideDayButton ? 'opacity-0 pointer-events-none' : 'opacity-100'
                                    }`}
                                  >
                                    {isHidden ? (
                                      <EyeOff className="w-3 h-3 text-slate-400" />
                                    ) : (
                                      <span>{formatDayOfMonth(row.date)}</span>
                                    )}
                                  </button>
                                )}
                              </span>
                            </td>

                            {/* 2. Tag (compact icon + tag name directly after Date) */}
                            <td className={`${cellPy} pl-1 pr-1.5 border-b border-slate-100 whitespace-nowrap w-px`}>
                              {assignedItem ? (
                                <div
                                  className="inline-flex items-center gap-1.5 max-w-[120px]"
                                  title={assignedItem.name}
                                >
                                  <span
                                    className={`shrink-0 ${isHidden ? 'grayscale opacity-65' : ''}`}
                                  >
                                    {renderAssignedLogoBadge(
                                      assignedItem,
                                      true,
                                      !isPastDate,
                                      isPastDate,
                                      isRedDefaultAutoIcon ? '#ff0000' : undefined
                                    )}
                                  </span>
                                  <span
                                    className={`${
                                      isHidden
                                        ? isPastDate
                                          ? 'text-[10px] font-medium text-slate-400'
                                          : 'text-[11px] font-medium text-slate-400'
                                        : isPastDate
                                          ? 'text-[10px] font-medium text-slate-500'
                                          : 'text-[11px] font-medium text-gray-600'
                                    } truncate`}
                                  >
                                    {assignedItem.name}
                                  </span>
                                </div>
                              ) : isRedDefaultAutoIcon ? (
                                <div
                                  className="inline-flex items-center gap-1.5 max-w-[120px]"
                                  title={row.description}
                                >
                                  <span
                                    className={`shrink-0 ${isHidden ? 'grayscale opacity-65' : ''}`}
                                  >
                                    {renderDefaultAutomationFallbackLogo(
                                      row.description,
                                      isPastDate ? 'w-4 h-4' : 'w-[18px] h-[18px]',
                                      'w-2.5 h-2.5'
                                    )}
                                  </span>
                                  <span
                                    className={`${
                                      isHidden
                                        ? isPastDate
                                          ? 'text-[10px] font-medium text-slate-400'
                                          : 'text-[11px] font-medium text-slate-400'
                                        : isPastDate
                                          ? 'text-[10px] font-medium text-slate-500'
                                          : 'text-[11px] font-medium text-gray-600'
                                    } truncate`}
                                  >
                                    {row.description}
                                  </span>
                                </div>
                              ) : isDeficitBankRow ? (
                                <div
                                  className="inline-flex items-center gap-1.5 max-w-[120px]"
                                  title="Deficit Bank withdrawal"
                                >
                                  <span
                                    className={`${
                                      isPastDate ? 'w-4 h-4' : 'w-[18px] h-[18px]'
                                    } rounded-md bg-emerald-50 border border-emerald-200/80 text-[#0F8A5F] flex items-center justify-center shrink-0`}
                                  >
                                    <PiggyBank className="w-2.5 h-2.5" />
                                  </span>
                                  <span
                                    className={`${
                                      isPastDate
                                        ? 'text-[10px] font-semibold text-[#0F8A5F]/80'
                                        : 'text-[11px] font-semibold text-[#0F8A5F]'
                                    } truncate`}
                                  >
                                    Deficit Bank
                                  </span>
                                </div>
                              ) : (
                                <span
                                  className={`text-slate-300 ${
                                    isPastDate ? 'text-[10px]' : 'text-[11px]'
                                  }`}
                                >
                                  —
                                </span>
                              )}
                            </td>

                            {/* 3. Cashflow Amount */}
                            <td
                              className={`${cellPy} pl-1.5 pr-2 border-b border-slate-100 text-left font-mono tabular-nums ${
                                isPastDate ? 'text-[11.25px]' : 'text-[12.5px]'
                              } whitespace-nowrap w-px`}
                            >
                              <div className="inline-flex items-center">
                                {row.type === 'inflow' ? (
                                  <span
                                    className={`font-semibold ${
                                      isHidden
                                        ? 'text-slate-400'
                                        : row.isCardCreditCharge || isCreditDisplay
                                          ? 'text-slate-400'
                                          : 'text-[#31b5ff]'
                                    }`}
                                    title={
                                      isCreditDisplay
                                        ? 'Credit loan record (display-only — does not affect Cashflow balance)'
                                        : undefined
                                    }
                                  >
                                    +{formatPeso(row.amount)}
                                  </span>
                                ) : (
                                  <span
                                    className={`font-semibold ${
                                      isHidden
                                        ? 'text-slate-400'
                                        : row.isCardCreditCharge || isCreditDisplay
                                          ? 'text-slate-500'
                                          : 'text-[#ff0000]'
                                    }`}
                                    title={
                                      row.isCardCreditCharge
                                        ? 'Credit card charge (deferred from immediate cash deduction)'
                                        : undefined
                                    }
                                  >
                                    -{formatPeso(row.amount)}
                                  </span>
                                )}
                              </div>
                            </td>

                            {/* 4. Running Net Balance */}
                            <td
                              className={`${cellPy} pl-2 pr-3 border-b border-slate-100 text-right font-mono tabular-nums ${
                                isPastDate ? 'text-[11.25px]' : 'text-[12.5px]'
                              } font-bold whitespace-nowrap w-px ${
                                isHidden
                                  ? 'text-slate-400'
                                  : row.isNegativeBalance
                                    ? 'text-[#ff0000]'
                                    : isPastDate
                                      ? 'text-slate-500'
                                      : 'text-gray-600'
                              }`}
                            >
                              {onOpenDeficitRescue &&
                              !isHidden &&
                              row.isNegativeBalance &&
                              nearestFutureDeficit?.rowId === row.id ? (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onOpenDeficitRescue({
                                      date: row.date,
                                      balance: row.runningBalance,
                                      deficitAmount:
                                        Math.round(Math.abs(row.runningBalance) * 100) / 100,
                                      label: row.description || 'Upcoming Expense',
                                    });
                                  }}
                                  onPointerDown={(e) => e.stopPropagation()}
                                  className="inline p-0 m-0 bg-transparent border-0 font-mono tabular-nums font-bold text-inherit leading-inherit cursor-pointer underline decoration-dotted underline-offset-[3px] decoration-current/60 hover:decoration-solid hover:opacity-80 focus-visible:outline-none focus-visible:underline"
                                  title="Click for 3 best ways to cover this nearest future deficit"
                                >
                                  {formatPeso(row.runningBalance)}
                                </button>
                              ) : (
                                formatPeso(row.runningBalance)
                              )}
                            </td>

                            {/* 5. Description */}
                            <td
                              className={`${cellPy} pl-3 pr-2 border-b border-slate-100 ${
                                isHidden || isCreditDisplay
                                  ? isPastDate
                                    ? 'text-[11.5px] text-slate-400'
                                    : 'text-[13px] text-slate-400'
                                  : isPastDate
                                    ? 'text-[11.5px] text-slate-500'
                                    : 'text-[13px] text-gray-600'
                              }`}
                            >
                              <div className="flex flex-wrap items-center gap-1.5">
                                {(() => {
                                  const descTagItems = (row.descriptionTags ?? [])
                                    .map((key) => itemLookup.get(key))
                                    .filter((item): item is FilterOptionItem => Boolean(item));
                                  const autoTagText =
                                    descTagItems.length > 0
                                      ? descTagItems.map((t) => t.name).join(', ')
                                      : '';
                                  const showDescText =
                                    !autoTagText || row.description.trim() !== autoTagText;
                                  return (
                                    <>
                                      {descTagItems.length > 0 && (
                                        <span className="inline-flex items-center gap-1 shrink-0">
                                          {descTagItems.map((item) =>
                                            renderLittleDescTagIcon(
                                              item,
                                              isPastDate,
                                              isHidden || isCreditDisplay
                                            )
                                          )}
                                        </span>
                                      )}
                                      {showDescText && (
                                        <span className="font-medium">{row.description}</span>
                                      )}
                                    </>
                                  );
                                })()}
                                {isCreditDisplay && (
                                  <span
                                    className={`px-1.5 py-0.5 rounded-md border bg-slate-200/80 border-slate-300 text-slate-500 ${
                                      isPastDate ? 'text-[8.5px]' : 'text-[9.5px]'
                                    } font-bold leading-none shrink-0 select-none`}
                                    title="Credit loan record (display-only — does not affect Cashflow balance)"
                                  >
                                    credit
                                  </span>
                                )}
                                {isLoanInflow && (
                                  <span
                                    className={`px-1.5 py-0.5 rounded-md border ${
                                      isHidden
                                        ? 'bg-slate-200/80 border-slate-300 text-slate-500'
                                        : 'bg-[#fae6ff] border-[#d89ce8] text-[#7e22ce]'
                                    } ${
                                      isPastDate ? 'text-[8.5px]' : 'text-[9.5px]'
                                    } font-bold leading-none shrink-0 select-none`}
                                    title="Loan inflow"
                                  >
                                    loan
                                  </span>
                                )}
                                {(row.businessLoanId || row.sellBusinessId) && (
                                  <span
                                    className={`px-1.5 py-0.5 rounded-md border ${
                                      isHidden
                                        ? 'bg-slate-200/80 border-slate-300 text-slate-500'
                                        : 'bg-[#FFF3B0] border-[#EED268] text-[#6B4E00]'
                                    } ${
                                      isPastDate ? 'text-[8.5px]' : 'text-[9.5px]'
                                    } font-bold leading-none shrink-0 select-none whitespace-nowrap`}
                                    title={row.sellBusinessId ? 'Sell Business' : 'Loan Business'}
                                  >
                                    {row.sellBusinessId ? 'Sell Business' : 'Loan Business'}
                                  </span>
                                )}
                                {row.isNegativeBalance && !isHidden && (
                                  <span
                                    className={`inline-flex items-center gap-1 ${
                                      isPastDate ? 'text-[9.5px]' : 'text-[10.5px]'
                                    } font-semibold text-[#ff0000] shrink-0`}
                                    title="Negative running balance warning"
                                  >
                                    <AlertTriangle className={isPastDate ? 'w-2.5 h-2.5' : 'w-3 h-3'} />
                                    Negative
                                  </span>
                                )}
                              </div>
                            </td>

                            {/* 6. Actions */}
                            <td className={`${cellPy} pl-1.5 pr-4 border-b border-slate-100 text-right w-px`}>
                              <div
                                className={`relative inline-flex items-center justify-end ${
                                  isPastDate ? 'min-h-[26px]' : 'min-h-[30px]'
                                }`}
                              >
                                <div
                                  className={`inline-flex items-center justify-end gap-0.5 transition-opacity duration-150 ${
                                    isPopped ? 'opacity-0 pointer-events-none' : 'opacity-100'
                                  }`}
                                >
                                  {isDeficitBankRow ? (
                                    <span
                                      title="Withdrawn from Deficit Bank — delete in Deficit Bank only"
                                      aria-label="Withdrawn from Deficit Bank — managed in Deficit Bank"
                                      className={`${
                                        isPastDate ? 'p-1' : 'p-1.5'
                                      } rounded-lg text-[#0F8A5F]/75 inline-flex items-center justify-center`}
                                    >
                                      <PiggyBank className={isPastDate ? 'w-3 h-3' : 'w-3.5 h-3.5'} />
                                    </span>
                                  ) : isAutomationRow ? (
                                    <button
                                      type="button"
                                      title={
                                        onOpenAutomation
                                          ? `Open ${row.description} automation`
                                          : 'Generated by automation'
                                      }
                                      aria-label={`Open ${row.description} automation`}
                                      disabled={!onOpenAutomation}
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        if (!onOpenAutomation || !row.automationId) return;
                                        setActiveRowId(null);
                                        onOpenAutomation(row.automationId);
                                      }}
                                      className={`${
                                        isPastDate ? 'p-1' : 'p-1.5'
                                      } rounded-lg ${
                                        isHidden ? 'text-slate-400' : 'text-[#ff0000]'
                                      } hover:text-white hover:bg-[#ff0000] transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-default disabled:hover:bg-transparent disabled:hover:text-[#ff0000]`}
                                    >
                                      <Repeat className={isPastDate ? 'w-3 h-3' : 'w-3.5 h-3.5'} />
                                    </button>
                                  ) : (
                                    <>
                                      {row.hearted && (
                                        <span
                                          className={`p-1 inline-flex items-center justify-center ${
                                            isHidden ? 'text-slate-400' : 'text-rose-500'
                                          }`}
                                          title="Highlighted row"
                                        >
                                          <Heart
                                            className={`${
                                              isPastDate ? 'w-2.5 h-2.5' : 'w-3 h-3'
                                            } ${isHidden ? 'fill-slate-400' : 'fill-rose-500'}`}
                                          />
                                        </span>
                                      )}
                                      <button
                                        type="button"
                                        title="Copy entry below"
                                        aria-label={`Copy ${row.description}`}
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          handleInlineCopyRow(row);
                                        }}
                                        className={`${
                                          isPastDate ? 'p-1' : 'p-1.5'
                                        } rounded-lg ${
                                          isHidden ? 'text-slate-400' : 'text-slate-500'
                                        } hover:text-[#0284C7] hover:bg-[#E0F4FF]/60 transition-colors cursor-pointer`}
                                      >
                                        <Copy className={isPastDate ? 'w-3 h-3' : 'w-3.5 h-3.5'} />
                                      </button>
                                      <button
                                        type="button"
                                        title="Edit entry"
                                        aria-label={`Edit ${row.description}`}
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          onEditTransaction(row);
                                        }}
                                        className={`${
                                          isPastDate ? 'p-1' : 'p-1.5'
                                        } rounded-lg ${
                                          isHidden ? 'text-slate-400' : 'text-slate-500'
                                        } hover:text-gray-700 hover:bg-slate-100 transition-colors cursor-pointer`}
                                      >
                                        <Edit2 className={isPastDate ? 'w-3 h-3' : 'w-3.5 h-3.5'} />
                                      </button>
                                      <button
                                        type="button"
                                        title="Delete entry"
                                        aria-label={`Delete ${row.description}`}
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          setPendingDelete({ kind: 'single', tx: row });
                                        }}
                                        className={`${
                                          isPastDate ? 'p-1' : 'p-1.5'
                                        } rounded-lg ${
                                          isHidden ? 'text-slate-400' : 'text-slate-500'
                                        } hover:text-[#ff0000] hover:bg-rose-50 transition-colors cursor-pointer`}
                                      >
                                        <Trash2 className={isPastDate ? 'w-3 h-3' : 'w-3.5 h-3.5'} />
                                      </button>
                                    </>
                                  )}
                                </div>

                                <AnimatePresence>
                                  {isPopped &&
                                    !isBeingDragged &&
                                    renderFloatingCircleIcons(
                                      row,
                                      'absolute right-0 top-1/2 -translate-y-1/2 z-30',
                                      true
                                    )}
                                </AnimatePresence>
                              </div>
                            </td>
                          </tr>
                        );
                      };

                      if (entry.kind === 'group') {
                        const isExpanded = expandedGroupKeys.has(entry.key);
                        const isPastDate = entry.date < todayKey;
                        const allGroupSelected =
                          entry.selectableIds.length > 0 &&
                          entry.selectableIds.every((id) => selectedIds.has(id));
                        const someGroupSelected =
                          !allGroupSelected &&
                          entry.selectableIds.some((id) => selectedIds.has(id));
                        const isPartingBelow = partingBelowKeys.has(entry.key);

                        if (entry.groupKind === 'card-due') {
                          const dueCard = entry.cardId ? cardMap.get(entry.cardId) : undefined;
                          const duePreset = dueCard ? getCardPreset(dueCard.presetId) : undefined;
                          const theme = getCardDueRowTheme(duePreset?.themeKey);
                          const displayCardName = dueCard?.name ?? entry.cardName ?? 'Card';
                          const itemCountLabel =
                            entry.children.length === 1
                              ? '1 item'
                              : `${entry.children.length} items`;

                          return (
                            <React.Fragment key={entry.key}>
                              <tr
                                data-tx-group-key={entry.key}
                                data-tx-date={entry.date}
                                onClick={() => handleGroupRowClick(entry)}
                                className={`text-[11px] leading-none transition-all duration-200 ease-out cursor-pointer ${
                                  isSelectionMode ? 'select-none' : ''
                                } ${
                                  isPastDate && !allGroupSelected && !isExpanded
                                    ? 'opacity-[0.88] hover:opacity-100'
                                    : ''
                                } ${theme.rowBg} ${theme.text} ${
                                  allGroupSelected
                                    ? 'ring-2 ring-inset ring-[#31b5ff]'
                                    : isExpanded
                                      ? theme.expandedRing
                                      : ''
                                } ${isPartingBelow ? 'cashflow-copy-part-below' : ''}`}
                              >
                                {/* 1. Date */}
                                <td
                                  className={`py-1 pl-4 pr-1 border-b ${theme.border} font-mono tabular-nums text-[10px] font-bold whitespace-nowrap w-px`}
                                  title={`${displayCardName} Due Date · ${entry.date}`}
                                >
                                  <span className="inline-flex items-center gap-1.5">
                                    {isSelectionMode &&
                                      (entry.selectableIds.length === 0 ? (
                                        <Repeat className={`w-3 h-3 shrink-0 ${theme.muted}`} />
                                      ) : (
                                        <CheckCircle2
                                          className={`w-3 h-3 shrink-0 transition-colors ${
                                            allGroupSelected
                                              ? theme.chevron
                                              : someGroupSelected
                                                ? theme.text
                                                : theme.muted
                                          }`}
                                        />
                                      ))}
                                    <span>{formatDayOfMonth(entry.date)}</span>
                                  </span>
                                </td>

                                {/* 2. Card Mini Artwork */}
                                <td
                                  className={`py-1 pl-1 pr-1.5 border-b ${theme.border} whitespace-nowrap w-px`}
                                >
                                  {dueCard ? (
                                    <span
                                      className="inline-flex items-center shrink-0"
                                      title={displayCardName}
                                    >
                                      <MiniCardArtwork
                                        presetId={dueCard.presetId}
                                        className="w-[22px] h-[14px] rounded-[3px] ring-1 ring-white/40"
                                      />
                                    </span>
                                  ) : (
                                    <Layers className={`w-3 h-3 shrink-0 ${theme.muted}`} />
                                  )}
                                </td>

                                {/* 3. Combined To-Pay Amount */}
                                <td
                                  className={`py-1 pl-1.5 pr-2 border-b ${theme.border} text-left font-mono tabular-nums text-[11px] font-bold whitespace-nowrap w-px ${theme.amount}`}
                                >
                                  -{formatPeso(entry.sumAmount)}
                                </td>

                                {/* 4. Ending Running Balance */}
                                <td
                                  className={`py-1 pl-2 pr-3 border-b ${theme.border} text-right font-mono tabular-nums text-[10.5px] font-bold whitespace-nowrap w-px ${
                                    entry.isNegativeBalance ? theme.negativeText : theme.muted
                                  }`}
                                >
                                  {onOpenDeficitRescue &&
                                  entry.isNegativeBalance &&
                                  nearestFutureDeficit?.entryKey === entry.key ? (
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        onOpenDeficitRescue(nearestFutureDeficit.target);
                                      }}
                                      onPointerDown={(e) => e.stopPropagation()}
                                      className="inline p-0 m-0 bg-transparent border-0 font-mono tabular-nums font-bold text-inherit leading-inherit cursor-pointer underline decoration-dotted underline-offset-[3px] decoration-current/60 hover:decoration-solid hover:opacity-80 focus-visible:outline-none focus-visible:underline"
                                      title="Click for 3 best ways to cover this nearest future deficit"
                                    >
                                      {formatPeso(entry.endingBalance)}
                                    </button>
                                  ) : (
                                    formatPeso(entry.endingBalance)
                                  )}
                                </td>

                                {/* 5. Card Name & Due Summary */}
                                <td className={`py-1 pl-3 pr-2 border-b ${theme.border}`}>
                                  <div className="flex items-center gap-1.5 min-w-0">
                                    <span className="font-semibold truncate max-w-[200px] lg:max-w-[280px]">
                                      {displayCardName}
                                    </span>
                                    <span aria-hidden="true" className={`opacity-65 ${theme.muted}`}>
                                      ·
                                    </span>
                                    <span className={`font-medium whitespace-nowrap ${theme.muted}`}>
                                      Due
                                    </span>
                                    <span aria-hidden="true" className={`opacity-65 ${theme.muted}`}>
                                      ·
                                    </span>
                                    <span className={`font-medium whitespace-nowrap ${theme.muted}`}>
                                      {itemCountLabel}
                                    </span>
                                    {entry.isNegativeBalance && (
                                      <span
                                        className={`inline-flex items-center gap-0.5 text-[9.5px] font-semibold shrink-0 ml-1 ${theme.negativeText}`}
                                        title="Negative running balance warning"
                                      >
                                        <AlertTriangle className="w-2.5 h-2.5" />
                                        Negative
                                      </span>
                                    )}
                                  </div>
                                </td>

                                {/* 6. Expand / Minimize Control */}
                                <td
                                  className={`py-1 pl-1.5 pr-4 border-b ${theme.border} text-right w-px`}
                                >
                                  <div className="inline-flex items-center justify-end min-h-[20px]">
                                    <button
                                      type="button"
                                      aria-expanded={isExpanded}
                                      aria-label={
                                        isExpanded
                                          ? `Minimize ${displayCardName} due transactions on ${formatHumanDate(entry.date)}`
                                          : `Show ${displayCardName} due transactions on ${formatHumanDate(entry.date)}`
                                      }
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        toggleGroupExpanded(entry);
                                      }}
                                      className={`inline-flex items-center justify-center w-5 h-5 rounded-md transition-colors cursor-pointer ${theme.chevron} ${theme.chevronHover}`}
                                    >
                                      {isExpanded ? (
                                        <ChevronDown className="w-3.5 h-3.5 shrink-0" />
                                      ) : (
                                        <ChevronRight className="w-3.5 h-3.5 shrink-0" />
                                      )}
                                    </button>
                                  </div>
                                </td>
                              </tr>
                              {isExpanded &&
                                entry.children.map((childRow) =>
                                  renderDesktopTxRow(childRow, `tx-${childRow.id}`, true)
                                )}
                            </React.Fragment>
                          );
                        }

                        const firstRow = entry.children[0];
                        const assignedItem =
                          firstRow.sourceKind && firstRow.sourceId
                            ? itemLookup.get(`${firstRow.sourceKind}:${firstRow.sourceId}`)
                            : undefined;
                        const isRedDefaultAutoIcon =
                          entry.isAllAutomation &&
                          (assignedItem?.kind === 'category'
                            ? isDefaultAutomationTag(
                                assignedItem.category?.name ?? assignedItem.name,
                                assignedItem.category?.iconId,
                                'category'
                              )
                            : !assignedItem &&
                              isDefaultAutomationTag(
                                firstRow.description,
                                undefined,
                                firstRow.sourceKind
                              ));
                        const cellPy = isPastDate ? 'py-1.5' : 'py-2';

                        return (
                          <React.Fragment key={entry.key}>
                            <tr
                              data-tx-group-key={entry.key}
                              data-tx-date={entry.date}
                              onClick={() => handleGroupRowClick(entry)}
                              className={`${
                                isPastDate ? 'text-[11.5px] leading-tight' : 'text-[13px] leading-snug'
                              } transition-all duration-200 ease-out cursor-pointer ${
                                isSelectionMode ? 'select-none' : ''
                              } ${
                                isPastDate && !allGroupSelected && !isExpanded
                                  ? 'opacity-[0.86] hover:opacity-100'
                                  : ''
                              } ${
                                allGroupSelected
                                  ? 'bg-[#E0F4FF]/75 ring-1 ring-inset ring-[#31b5ff]/60'
                                  : someGroupSelected
                                    ? 'bg-[#E0F4FF]/45'
                                    : isExpanded
                                      ? 'bg-[#EAF7FF]/85 hover:bg-[#E0F4FF]/80'
                                      : entry.allHearted
                                        ? 'bg-[#FAF7C2] hover:bg-[#F5F1B0]'
                                        : entry.hasLoanOutflow
                                          ? 'bg-[#fae6ff] hover:bg-[#f4d4ff]'
                                          : 'hover:bg-[#E0F4FF]/35'
                              } ${isPartingBelow ? 'cashflow-copy-part-below' : ''}`}
                            >
                              {/* 1. Date */}
                              <td
                                className={`${cellPy} pl-4 pr-1 border-b border-slate-100 font-mono tabular-nums ${
                                  isPastDate
                                    ? 'text-[10px] font-medium text-slate-500'
                                    : 'text-[11px] font-semibold text-slate-600'
                                } whitespace-nowrap w-px`}
                                title={entry.date}
                              >
                                <span className="inline-flex items-center gap-1.5">
                                  {isSelectionMode &&
                                    (entry.selectableIds.length === 0 ? (
                                      <Repeat
                                        className={`${isPastDate ? 'w-3 h-3' : 'w-3.5 h-3.5'} shrink-0 text-rose-400`}
                                      />
                                    ) : (
                                      <CheckCircle2
                                        className={`${isPastDate ? 'w-3 h-3' : 'w-3.5 h-3.5'} shrink-0 transition-colors ${
                                          allGroupSelected
                                            ? 'text-[#0284C7]'
                                            : someGroupSelected
                                              ? 'text-[#38BDF8]'
                                              : 'text-slate-300'
                                        }`}
                                      />
                                    ))}
                                  <span>{formatDayOfMonth(entry.date)}</span>
                                </span>
                              </td>

                              {/* 2. Icons only (no Day summary / tag count / tag name text) */}
                              <td
                                className={`${cellPy} pl-1 pr-1.5 border-b border-slate-100 whitespace-nowrap w-px`}
                              >
                                {(() => {
                                  const distinctItems = getDistinctGroupTagItems(entry);
                                  if (distinctItems.length > 0) {
                                    return (
                                      <span
                                        className="inline-flex items-center -space-x-1 shrink-0"
                                        title={distinctItems.map((i) => i.name).join(', ')}
                                      >
                                        {distinctItems.map((item) => (
                                          <span
                                            key={item.key}
                                            className="inline-flex ring-1 ring-white rounded-[5px]"
                                          >
                                            {renderAssignedLogoBadge(
                                              item,
                                              true,
                                              false,
                                              isPastDate,
                                              distinctItems.length === 1 && isRedDefaultAutoIcon
                                                ? '#ff0000'
                                                : undefined
                                            )}
                                          </span>
                                        ))}
                                      </span>
                                    );
                                  }
                                  if (isRedDefaultAutoIcon) {
                                    return (
                                      <span className="inline-flex shrink-0" title={entry.tagName}>
                                        {renderDefaultAutomationFallbackLogo(
                                          entry.tagName,
                                          isPastDate ? 'w-4 h-4' : 'w-[18px] h-[18px]',
                                          'w-2.5 h-2.5'
                                        )}
                                      </span>
                                    );
                                  }
                                  return (
                                    <Layers className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                                  );
                                })()}
                              </td>

                              {/* 3. Summed / Net Cashflow Amount */}
                              <td
                                className={`${cellPy} pl-1.5 pr-2 border-b border-slate-100 text-left font-mono tabular-nums ${
                                  isPastDate ? 'text-[11.25px]' : 'text-[12.5px]'
                                } whitespace-nowrap w-px`}
                              >
                                <div className="inline-flex items-center">
                                  {entry.hasMixedTypes && entry.sumAmount === 0 ? (
                                    <span className="font-semibold text-slate-500">
                                      {formatPeso(0)}
                                    </span>
                                  ) : entry.type === 'inflow' ? (
                                    <span
                                      className={`font-semibold ${
                                        entry.allCardCreditCharge
                                          ? 'text-slate-400'
                                          : 'text-[#31b5ff]'
                                      }`}
                                    >
                                      +{formatPeso(entry.sumAmount)}
                                    </span>
                                  ) : (
                                    <span
                                      className={`font-semibold ${
                                        entry.allCardCreditCharge
                                          ? 'text-slate-500'
                                          : 'text-[#ff0000]'
                                      }`}
                                    >
                                      -{formatPeso(entry.sumAmount)}
                                    </span>
                                  )}
                                </div>
                              </td>

                              {/* 4. Ending Running Balance */}
                              <td
                                className={`${cellPy} pl-2 pr-3 border-b border-slate-100 text-right font-mono tabular-nums ${
                                  isPastDate ? 'text-[11.25px]' : 'text-[12.5px]'
                                } font-bold whitespace-nowrap w-px ${
                                  entry.isNegativeBalance
                                    ? 'text-[#ff0000]'
                                    : isPastDate
                                      ? 'text-slate-500'
                                      : 'text-gray-600'
                                }`}
                              >
                                {onOpenDeficitRescue &&
                                entry.isNegativeBalance &&
                                nearestFutureDeficit?.entryKey === entry.key ? (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      onOpenDeficitRescue(nearestFutureDeficit.target);
                                    }}
                                    onPointerDown={(e) => e.stopPropagation()}
                                    className="inline p-0 m-0 bg-transparent border-0 font-mono tabular-nums font-bold text-inherit leading-inherit cursor-pointer underline decoration-dotted underline-offset-[3px] decoration-current/60 hover:decoration-solid hover:opacity-80 focus-visible:outline-none focus-visible:underline"
                                    title="Click for 3 best ways to cover this nearest future deficit"
                                  >
                                    {formatPeso(entry.endingBalance)}
                                  </button>
                                ) : (
                                  formatPeso(entry.endingBalance)
                                )}
                              </td>

                              {/* 5. Highlighted Description & Compact Description */}
                              <td
                                className={`${cellPy} pl-3 pr-2 border-b border-slate-100 ${
                                  isPastDate
                                    ? 'text-[11.5px] text-slate-500'
                                    : 'text-[13px] text-gray-600'
                                }`}
                              >
                                <div className="flex flex-wrap items-center gap-1.5">
                                  {entry.highlightedDescription && (
                                    <span className="inline-flex items-center px-1.5 py-0.5 rounded-md bg-[#FAF7C2] text-slate-800 font-semibold truncate max-w-[220px] lg:max-w-[300px]">
                                      {entry.highlightedDescription}
                                    </span>
                                  )}
                                  {entry.highlightedDescription && entry.compactDescription && (
                                    <span className="text-slate-300" aria-hidden="true">
                                      ·
                                    </span>
                                  )}
                                  {entry.compactDescription && (
                                    <span className="font-medium text-slate-600 truncate max-w-[260px] lg:max-w-[380px]">
                                      {entry.compactDescription}
                                    </span>
                                  )}
                                  {entry.isNegativeBalance && (
                                    <span
                                      className={`inline-flex items-center gap-1 ${
                                        isPastDate ? 'text-[9.5px]' : 'text-[10.5px]'
                                      } font-semibold text-[#ff0000] shrink-0`}
                                      title="Negative running balance warning"
                                    >
                                      <AlertTriangle
                                        className={isPastDate ? 'w-2.5 h-2.5' : 'w-3 h-3'}
                                      />
                                      Negative
                                    </span>
                                  )}
                                </div>
                              </td>

                              {/* 6. Actions (Expand / Minimize Disclosure Control) */}
                              <td
                                className={`${cellPy} pl-1.5 pr-4 border-b border-slate-100 text-right w-px`}
                              >
                                <div
                                  className={`inline-flex items-center justify-end gap-1 ${
                                    isPastDate ? 'min-h-[26px]' : 'min-h-[30px]'
                                  }`}
                                >
                                  <button
                                    type="button"
                                    aria-expanded={isExpanded}
                                    aria-label={
                                      isExpanded
                                        ? `Minimize merged entries on ${formatHumanDate(entry.date)}`
                                        : `Expand merged entries on ${formatHumanDate(entry.date)}`
                                    }
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      toggleGroupExpanded(entry);
                                    }}
                                    className="inline-flex items-center justify-center w-7 h-7 rounded-lg text-[#0284C7] hover:bg-[#E0F4FF]/80 transition-colors cursor-pointer"
                                  >
                                    {isExpanded ? (
                                      <ChevronDown className="w-4 h-4 shrink-0" />
                                    ) : (
                                      <ChevronRight className="w-4 h-4 shrink-0" />
                                    )}
                                  </button>
                                </div>
                              </td>
                            </tr>
                            {isExpanded &&
                              entry.children.map((childRow) =>
                                renderDesktopTxRow(childRow, `tx-${childRow.id}`, true)
                              )}
                          </React.Fragment>
                        );
                      }

                      return renderDesktopTxRow(entry.row, entry.key, false);
                    })}
                  </tbody>
                );
              })}
            </table>
          </div>

          {/* Mobile Touch Row Cards */}
          <div className="md:hidden">
            {monthGroups.map((group) => {
              const monthWithYear = formatMonthWithYear(group.monthKey);
              const monthEntryCount = monthlyEntryCountMap.get(group.monthKey) ?? 0;
              const monthIds = monthRowIdsMap.get(group.monthKey) ?? [];
              const isMonthAllSelected =
                monthIds.length > 0 && monthIds.every((id) => selectedIds.has(id));
              const isMonthSomeSelected =
                !isMonthAllSelected && monthIds.some((id) => selectedIds.has(id));

              return (
                <div key={group.monthKey} className="divide-y divide-slate-100">
                  <div
                    data-month-header-mobile={group.monthKey}
                    className="sticky top-0 z-20 bg-gradient-to-r from-[#26a9f5]/85 via-[#1898e8]/80 to-[#38bdf8]/85 backdrop-blur-md px-4 py-2.5 border-y border-white/45 text-white flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      {isSelectionMode && (
                        <button
                          type="button"
                          role="checkbox"
                          aria-checked={
                            isMonthAllSelected
                              ? true
                              : isMonthSomeSelected
                                ? 'mixed'
                                : false
                          }
                          aria-label={`Select all entries in ${monthWithYear}`}
                          disabled={monthIds.length === 0}
                          onClick={() => handleToggleMonthSelection(group.monthKey)}
                          className="p-2 -m-2 inline-flex items-center justify-center shrink-0 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                        >
                          <span
                            className={`w-4 h-4 rounded-[4px] border flex items-center justify-center transition-colors ${
                              isMonthAllSelected
                                ? 'bg-white border-white text-[#0284C7]'
                                : isMonthSomeSelected
                                  ? 'bg-white/90 border-white text-[#0284C7]'
                                  : 'bg-white/15 border-white/80'
                            }`}
                          >
                            {isMonthAllSelected ? (
                              <Check className="w-3 h-3" strokeWidth={3} />
                            ) : isMonthSomeSelected ? (
                              <Minus className="w-3 h-3" strokeWidth={3} />
                            ) : null}
                          </span>
                        </button>
                      )}
                      <span className="font-display font-bold text-white whitespace-nowrap">
                        {monthWithYear}
                      </span>
                    </div>
                    <span className="font-medium text-white tabular-nums whitespace-nowrap shrink-0">
                      {monthEntryCount} {monthEntryCount === 1 ? 'entry' : 'entries'}
                    </span>
                  </div>

                  {group.entries.map((entry) => {
                    if (entry.kind === 'start') {
                      const isStartNegative = entry.balance < 0;
                      return (
                        <div
                          key={entry.key}
                          id="tx-row-m-start"
                          className="px-3.5 py-2.5 bg-slate-50/75 border-b border-slate-100"
                        >
                          {editingStartRow ? (
                            <div className="space-y-2">
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-xs font-semibold text-slate-700">
                                  Edit {entry.label}
                                </span>
                                <div className="inline-flex items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={handleSaveStartRow}
                                    aria-label="Save starting balance"
                                    className="w-7 h-7 rounded-lg bg-[#31b5ff] text-white inline-flex items-center justify-center cursor-pointer"
                                  >
                                    <Check className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setDraftStartBalance(String(startingBalance));
                                      setDraftStartDate(startingDate);
                                      setEditingStartRow(false);
                                    }}
                                    aria-label="Cancel editing starting balance"
                                    className="w-7 h-7 rounded-lg border border-slate-200 bg-white text-slate-500 inline-flex items-center justify-center cursor-pointer"
                                  >
                                    <X className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </div>
                              <div className="grid grid-cols-2 gap-2">
                                <input
                                  type="text"
                                  inputMode="decimal"
                                  aria-label="Starting balance amount"
                                  value={draftStartBalance}
                                  onChange={(e) => setDraftStartBalance(e.target.value)}
                                  className="h-9 px-2.5 rounded-lg bg-white border border-[#31b5ff] text-xs font-mono tabular-nums text-slate-800 focus:outline-none"
                                />
                                <input
                                  type="date"
                                  min="1970-01-01"
                                  max="2999-12-31"
                                  aria-label="Starting balance date"
                                  value={draftStartDate}
                                  onChange={(e) => setDraftStartDate(e.target.value)}
                                  className="h-9 px-2 rounded-lg bg-white border border-slate-200 text-xs font-mono text-slate-700 focus:outline-none focus:border-[#31b5ff]"
                                />
                              </div>
                            </div>
                          ) : (
                            <div className="flex items-center justify-between gap-2.5">
                              <div className="flex items-center gap-2 min-w-0 flex-1">
                                <span className="inline-flex items-center justify-center min-w-[28px] min-h-[28px] -ml-1 font-mono tabular-nums text-[11px] font-semibold text-slate-600 shrink-0">
                                  {formatDayOfMonth(entry.date)}
                                </span>
                                <span className="w-5 h-5 rounded-md bg-[#E0F4FF] text-[#0284C7] inline-flex items-center justify-center shrink-0">
                                  <Wallet className="w-3 h-3" />
                                </span>
                                <div className="min-w-0 flex-1">
                                  <p className="text-xs font-semibold text-slate-700 truncate leading-tight">
                                    {entry.label}
                                  </p>
                                  <p className="text-[10.5px] font-medium text-slate-500 truncate mt-0.5 leading-tight">
                                    {formatHumanDate(entry.date)}
                                  </p>
                                </div>
                              </div>
                              <div className="flex items-center gap-1.5 shrink-0">
                                <span
                                  className={`text-xs font-mono tabular-nums font-bold ${
                                    isStartNegative ? 'text-[#ff0000]' : 'text-slate-700'
                                  }`}
                                >
                                  {formatPeso(entry.balance)}
                                </span>
                                {onUpdateStartingBalance && (
                                  <button
                                    type="button"
                                    onClick={() => setEditingStartRow(true)}
                                    aria-label={`Edit ${entry.label}`}
                                    title={`Edit ${entry.label}`}
                                    className="w-7 h-7 rounded-lg text-slate-400 hover:text-[#0284C7] hover:bg-[#E0F4FF]/70 inline-flex items-center justify-center cursor-pointer"
                                  >
                                    <Edit2 className="w-3 h-3" />
                                  </button>
                                )}
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    }

                    if (entry.kind === 'today') {
                      const isTodayNegative = entry.runningBalance < 0;
                      const isTodayPartingBelow = partingBelowKeys.has(entry.key);
                      return (
                        <div
                          key={entry.key}
                          id="tx-row-m-today"
                          ref={mobileTodayRowRef}
                          className={`px-4 py-4 bg-[rgba(49,181,255,0.07)] border-y border-[rgba(49,181,255,0.16)] flex items-center justify-between gap-3 ${
                            isTodayPartingBelow ? 'cashflow-copy-part-below' : ''
                          }`}
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <span className="tabular-nums text-sm font-semibold text-[#31b5ff] w-5 text-center shrink-0">
                              {formatDayOfMonth(entry.date)}
                            </span>
                            <span className="w-8 h-8 rounded-xl bg-[#31b5ff] text-white inline-flex items-center justify-center shrink-0 shadow-[0_3px_10px_rgba(49,181,255,0.28)]">
                              <CalendarDays className="w-4 h-4" />
                            </span>
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <span className="text-[15px] font-semibold text-[#31b5ff]">Today</span>
                                <span className="text-[#808796]/40" aria-hidden="true">
                                  ·
                                </span>
                                <span className="text-xs font-medium text-[#808796] truncate">
                                  {todayHumanDate}
                                </span>
                              </div>
                              <p className="text-xs font-semibold text-[#31b5ff] mt-0.5">
                                Live Balance
                              </p>
                            </div>
                          </div>

                          <div className="text-right shrink-0">
                            <div
                              className={`text-base tabular-nums font-bold ${
                                isTodayNegative ? 'text-[#ff0000]' : 'text-[#31b5ff]'
                              }`}
                            >
                              {formatPeso(entry.runningBalance)}
                            </div>
                          </div>
                        </div>
                      );
                    }

                    const renderMobileTxRow = (
                      row: ComputedTransactionRow,
                      rowEntryKey: string,
                      isNestedChild = false
                    ) => {
                      const isPastDate = row.date < todayKey;
                      const isAutomationRow = Boolean(row.automationId);
                      const isDeficitBankRow = Boolean(row.deficitBankTxId);
                      const isSelected = !isAutomationRow && !isDeficitBankRow && selectedIds.has(row.id);
                      const isHidden = Boolean(row.isHidden || hiddenIds.has(row.id));
                      const isCreditDisplay = Boolean(row.isCreditDisplayOnly);
                      const isLoanInflow = Boolean(
                        row.isLoan && row.type === 'inflow' && !isCreditDisplay
                      );
                      const isLoanOutflow = Boolean(row.isLoan && row.type === 'outflow');
                      const isBeingDragged = dragVisual?.row.id === row.id;
                      const isPopped = !isSelectionMode && !isDeficitBankRow && activeRowId === row.id;
                      const hideDayButton = isPopped && !isAutomationRow && !isDeficitBankRow;
                      const isBubbleNew = bubbleNewIds.has(row.id);
                      const isDragSettled = dragSettledIds.has(row.id);
                      const isPartingAbove = partingAboveIds.has(row.id);
                      const isPartingBelow = partingBelowKeys.has(rowEntryKey);
                      const isDropBefore =
                        dragVisual !== null &&
                        dropTarget?.rowId === row.id &&
                        dropTarget.placement === 'before';
                      const isDropAfter =
                        dragVisual !== null &&
                        dropTarget?.rowId === row.id &&
                        dropTarget.placement === 'after';
                      const assignedItem =
                        row.sourceKind && row.sourceId
                          ? itemLookup.get(`${row.sourceKind}:${row.sourceId}`)
                          : undefined;
                      const isRedDefaultAutoIcon =
                        isAutomationRow &&
                        (assignedItem?.kind === 'category'
                          ? isDefaultAutomationTag(
                              assignedItem.category?.name ?? assignedItem.name,
                              assignedItem.category?.iconId,
                              'category'
                            )
                          : !assignedItem &&
                            isDefaultAutomationTag(row.description, undefined, row.sourceKind));
                      const displayTagName = assignedItem?.name ?? row.description;

                      return (
                        <div
                          key={rowEntryKey}
                          id={`tx-row-m-${row.id}`}
                          data-tx-row-id={row.id}
                          data-tx-date={row.date}
                          onClick={() => handleRowClick(row)}
                          className={`relative ${isNestedChild ? 'pl-7 pr-3.5' : 'px-3.5'} ${
                            isPastDate ? 'py-1.5' : 'py-2'
                          } min-h-[46px] transition-all duration-200 ease-out ${
                            isDeficitBankRow ? 'cursor-default' : 'cursor-pointer'
                          } ${
                            isSelectionMode ? 'select-none' : ''
                          } ${
                            isBeingDragged
                              ? 'opacity-30'
                              : !isHidden &&
                                  isPastDate &&
                                  !isSelected &&
                                  !isPopped &&
                                  !isBubbleNew &&
                                  !isDragSettled
                                ? 'opacity-[0.82] active:opacity-100'
                                : ''
                          } ${
                            isSelected
                              ? 'bg-[#E0F4FF]/75 ring-1 ring-inset ring-[#31b5ff]/60'
                              : isPopped && !isBeingDragged
                                ? `${
                                    isHidden || isCreditDisplay
                                      ? 'bg-slate-100'
                                      : row.hearted
                                        ? 'bg-[#FAF7C2]'
                                        : isLoanOutflow
                                          ? 'bg-[#fae6ff]'
                                          : 'bg-white'
                                  } z-10 -translate-y-0.5 rounded-xl shadow-[0_10px_28px_rgba(15,23,42,0.16)] ring-1 ring-[#31b5ff]/50`
                                : isHidden
                                  ? 'bg-slate-100/95'
                                  : isCreditDisplay
                                    ? 'bg-slate-100/75'
                                    : row.hearted
                                      ? 'bg-[#FAF7C2]'
                                      : isLoanOutflow
                                        ? 'bg-[#fae6ff]'
                                        : isNestedChild
                                          ? 'bg-[#F4FAFF]/70'
                                          : ''
                          } ${isBubbleNew ? 'cashflow-mobile-bubble-born' : ''} ${
                            isDragSettled ? 'cashflow-drag-settle' : ''
                          } ${isPartingAbove ? 'cashflow-copy-part-above' : ''} ${
                            isPartingBelow ? 'cashflow-copy-part-below' : ''
                          } ${isDropBefore ? 'cashflow-drag-gap-before' : ''} ${
                            isDropAfter ? 'cashflow-drag-gap-after' : ''
                          }`}
                        >
                          <div className="cashflow-mobile-bubble-inner flex items-center justify-between gap-2.5">
                            <div className="flex items-center gap-2 min-w-0 flex-1">
                              {isSelectionMode &&
                                (isDeficitBankRow ? (
                                  <PiggyBank
                                    className={`${isPastDate ? 'w-3 h-3' : 'w-3.5 h-3.5'} shrink-0 text-[#0F8A5F]`}
                                  />
                                ) : isAutomationRow ? (
                                  <Repeat
                                    className={`${isPastDate ? 'w-3 h-3' : 'w-3.5 h-3.5'} shrink-0 text-rose-400`}
                                  />
                                ) : (
                                  <CheckCircle2
                                    className={`${isPastDate ? 'w-3 h-3' : 'w-3.5 h-3.5'} shrink-0 transition-colors ${
                                      isSelected ? 'text-[#0284C7]' : 'text-slate-300'
                                    }`}
                                  />
                                ))}
                              {isNestedChild && (
                                <span
                                  aria-hidden="true"
                                  className="w-1.5 h-1.5 rounded-full bg-[#31b5ff]/45 shrink-0"
                                />
                              )}
                              {isDeficitBankRow ? (
                                <span
                                  className={`inline-flex items-center justify-center ${
                                    isPastDate
                                      ? 'min-w-[24px] min-h-[24px] text-[10px] font-medium text-slate-500'
                                      : 'min-w-[28px] min-h-[28px] text-[11px] font-semibold text-slate-600'
                                  } -ml-1 rounded-lg font-mono tabular-nums shrink-0`}
                                >
                                  {formatDayOfMonth(row.date)}
                                </span>
                              ) : (
                                <button
                                  type="button"
                                  aria-label={
                                    isHidden
                                      ? `Show ${row.description} (day ${formatDayOfMonth(row.date)})`
                                      : `Hide ${row.description} (day ${formatDayOfMonth(row.date)})`
                                  }
                                  aria-pressed={isHidden}
                                  aria-hidden={hideDayButton}
                                  tabIndex={hideDayButton ? -1 : 0}
                                  title={
                                    isHidden
                                      ? 'Restore entry to running balance'
                                      : 'Temporarily hide entry from running balance'
                                  }
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onToggleHide(row.id);
                                  }}
                                  className={`inline-flex items-center justify-center ${
                                    isHidden
                                      ? isPastDate
                                        ? 'min-w-[24px] min-h-[24px] text-[10px] font-medium text-slate-400'
                                        : 'min-w-[28px] min-h-[28px] text-[11px] font-semibold text-slate-400'
                                      : isPastDate
                                        ? 'min-w-[24px] min-h-[24px] text-[10px] font-medium text-slate-500'
                                        : 'min-w-[28px] min-h-[28px] text-[11px] font-semibold text-slate-600'
                                  } -ml-1 rounded-lg font-mono tabular-nums hover:bg-slate-900/10 transition-opacity duration-150 shrink-0 cursor-pointer ${
                                    hideDayButton ? 'opacity-0 pointer-events-none' : 'opacity-100'
                                  }`}
                                >
                                  {isHidden ? (
                                    <EyeOff
                                      className={`${
                                        isPastDate ? 'w-3 h-3' : 'w-3.5 h-3.5'
                                      } text-slate-400`}
                                    />
                                  ) : (
                                    <span>{formatDayOfMonth(row.date)}</span>
                                  )}
                                </button>
                              )}
                              {assignedItem ? (
                                <span
                                  className={`shrink-0 ${isHidden ? 'grayscale opacity-65' : ''}`}
                                >
                                  {renderAssignedLogoBadge(
                                    assignedItem,
                                    true,
                                    isPastDate,
                                    false,
                                    isRedDefaultAutoIcon ? '#ff0000' : undefined
                                  )}
                                </span>
                              ) : isDeficitBankRow ? (
                                <span
                                  className={`${
                                    isPastDate ? 'w-[18px] h-[18px]' : 'w-5 h-5'
                                  } rounded-md bg-emerald-50 border border-emerald-200/80 text-[#0F8A5F] flex items-center justify-center shrink-0`}
                                  title="Withdrawn from Deficit Bank — delete in Deficit Bank only"
                                >
                                  <PiggyBank className={isPastDate ? 'w-2.5 h-2.5' : 'w-3 h-3'} />
                                </span>
                              ) : isRedDefaultAutoIcon ? (
                                <span
                                  className={`shrink-0 ${isHidden ? 'grayscale opacity-65' : ''}`}
                                >
                                  {renderDefaultAutomationFallbackLogo(
                                    row.description,
                                    isPastDate ? 'w-[18px] h-[18px]' : 'w-5 h-5',
                                    isPastDate ? 'w-2.5 h-2.5' : 'w-3 h-3'
                                  )}
                                </span>
                              ) : null}
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-1.5 min-w-0">
                                  {(() => {
                                    const descTagItems = (row.descriptionTags ?? [])
                                      .map((key) => itemLookup.get(key))
                                      .filter((item): item is FilterOptionItem => Boolean(item));
                                    const autoTagText =
                                      descTagItems.length > 0
                                        ? descTagItems.map((t) => t.name).join(', ')
                                        : '';
                                    const showMobileText =
                                      Boolean(assignedItem) ||
                                      !autoTagText ||
                                      row.description.trim() !== autoTagText;
                                    return (
                                      <>
                                        {descTagItems.length > 0 && (
                                          <span className="inline-flex items-center gap-0.5 shrink-0">
                                            {descTagItems.map((item) =>
                                              renderLittleDescTagIcon(item, true, isHidden)
                                            )}
                                          </span>
                                        )}
                                        {showMobileText && (
                                          <span
                                            className={`block ${
                                              isHidden || isCreditDisplay
                                                ? isPastDate
                                                  ? 'text-[11px] font-medium text-slate-400'
                                                  : 'text-xs font-semibold text-slate-400'
                                                : isPastDate
                                                  ? 'text-[11px] font-medium text-slate-500'
                                                  : 'text-xs font-semibold text-gray-600'
                                            } truncate leading-tight`}
                                          >
                                            {isNestedChild && row.description.trim()
                                              ? row.description
                                              : displayTagName}
                                          </span>
                                        )}
                                      </>
                                    );
                                  })()}
                                  {isCreditDisplay && (
                                    <span
                                      className={`px-1.5 py-0.5 rounded-md border bg-slate-200/80 border-slate-300 text-slate-500 ${
                                        isPastDate ? 'text-[8px]' : 'text-[9px]'
                                      } font-bold leading-none shrink-0 select-none`}
                                      title="Credit loan record (display-only — does not affect Cashflow balance)"
                                    >
                                      credit
                                    </span>
                                  )}
                                  {isLoanInflow && (
                                    <span
                                      className={`px-1.5 py-0.5 rounded-md border ${
                                        isHidden
                                          ? 'bg-slate-200/80 border-slate-300 text-slate-500'
                                          : 'bg-[#fae6ff] border-[#d89ce8] text-[#7e22ce]'
                                      } ${
                                        isPastDate ? 'text-[8px]' : 'text-[9px]'
                                      } font-bold leading-none shrink-0 select-none`}
                                      title="Loan inflow"
                                    >
                                      loan
                                    </span>
                                  )}
                                  {(row.businessLoanId || row.sellBusinessId) && (
                                    <span
                                      className={`px-1.5 py-0.5 rounded-md border ${
                                        isHidden
                                          ? 'bg-slate-200/80 border-slate-300 text-slate-500'
                                          : 'bg-[#FFF3B0] border-[#EED268] text-[#6B4E00]'
                                      } ${
                                        isPastDate ? 'text-[8px]' : 'text-[9px]'
                                      } font-bold leading-none shrink-0 select-none whitespace-nowrap`}
                                      title={row.sellBusinessId ? 'Sell Business' : 'Loan Business'}
                                    >
                                      {row.sellBusinessId ? 'Sell Business' : 'Loan Business'}
                                    </span>
                                  )}
                                  {isDeficitBankRow && (
                                    <span
                                      className={`px-1.5 py-0.5 rounded-md border bg-emerald-50 border-emerald-200/90 text-[#0F8A5F] ${
                                        isPastDate ? 'text-[8px]' : 'text-[9px]'
                                      } font-bold leading-none shrink-0 select-none whitespace-nowrap`}
                                      title="Withdrawn from Deficit Bank — delete in Deficit Bank only"
                                    >
                                      Deficit Bank
                                    </span>
                                  )}
                                  {row.hearted && !isPopped && (
                                    <Heart
                                      className={`${
                                        isPastDate ? 'w-2.5 h-2.5' : 'w-3 h-3'
                                      } shrink-0 ${
                                        isHidden
                                          ? 'fill-slate-400 text-slate-400'
                                          : 'fill-rose-500 text-rose-500'
                                      }`}
                                    />
                                  )}
                                </div>
                                <div className="inline-flex items-center mt-0.5">
                                  <span
                                    className={`${
                                      isPastDate ? 'text-[10px]' : 'text-[11px]'
                                    } font-mono tabular-nums font-bold leading-tight ${
                                      isHidden
                                        ? 'text-slate-400'
                                        : row.isCardCreditCharge || isCreditDisplay
                                          ? 'text-slate-400'
                                          : row.type === 'inflow'
                                            ? 'text-[#31b5ff]'
                                            : 'text-[#ff0000]'
                                    }`}
                                  >
                                    {row.type === 'inflow' ? '+' : '-'}
                                    {formatPeso(row.amount)}
                                  </span>
                                </div>
                              </div>
                            </div>

                            <div
                              className={`text-right shrink-0 transition-opacity duration-150 ${
                                isPopped && !isBeingDragged ? 'opacity-15' : 'opacity-100'
                              }`}
                            >
                              <div
                                className={`${
                                  isPastDate ? 'text-[11px]' : 'text-xs'
                                } font-mono tabular-nums font-bold ${
                                  isHidden
                                    ? 'text-slate-400'
                                    : row.isNegativeBalance
                                      ? 'text-[#ff0000]'
                                      : isPastDate
                                        ? 'text-slate-500'
                                        : 'text-gray-600'
                                }`}
                              >
                                {onOpenDeficitRescue &&
                                !isHidden &&
                                row.isNegativeBalance &&
                                nearestFutureDeficit?.rowId === row.id ? (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      onOpenDeficitRescue({
                                        date: row.date,
                                        balance: row.runningBalance,
                                        deficitAmount:
                                          Math.round(Math.abs(row.runningBalance) * 100) / 100,
                                        label: row.description || 'Upcoming Expense',
                                      });
                                    }}
                                    onPointerDown={(e) => e.stopPropagation()}
                                    className="inline p-0 m-0 bg-transparent border-0 font-mono tabular-nums font-bold text-inherit leading-inherit cursor-pointer underline decoration-dotted underline-offset-[3px] decoration-current/60 hover:decoration-solid active:opacity-75 focus-visible:outline-none focus-visible:underline"
                                    title="Tap for 3 best ways to cover this nearest future deficit"
                                  >
                                    {formatPeso(row.runningBalance)}
                                  </button>
                                ) : (
                                  formatPeso(row.runningBalance)
                                )}
                              </div>
                            </div>
                          </div>

                          <AnimatePresence>
                            {isPopped &&
                              !isBeingDragged &&
                              renderFloatingCircleIcons(
                                row,
                                'absolute right-2.5 top-1/2 -translate-y-1/2 z-30'
                              )}
                          </AnimatePresence>
                        </div>
                      );
                    };

                    if (entry.kind === 'group') {
                      const isExpanded = expandedGroupKeys.has(entry.key);
                      const isPastDate = entry.date < todayKey;
                      const allGroupSelected =
                        entry.selectableIds.length > 0 &&
                        entry.selectableIds.every((id) => selectedIds.has(id));
                      const someGroupSelected =
                        !allGroupSelected &&
                        entry.selectableIds.some((id) => selectedIds.has(id));
                      const isPartingBelow = partingBelowKeys.has(entry.key);

                      if (entry.groupKind === 'card-due') {
                        const dueCard = entry.cardId ? cardMap.get(entry.cardId) : undefined;
                        const duePreset = dueCard ? getCardPreset(dueCard.presetId) : undefined;
                        const theme = getCardDueRowTheme(duePreset?.themeKey);
                        const displayCardName = dueCard?.name ?? entry.cardName ?? 'Card';
                        const itemCountLabel =
                          entry.children.length === 1
                            ? '1 item'
                            : `${entry.children.length} items`;

                        return (
                          <React.Fragment key={entry.key}>
                            <button
                              type="button"
                              data-tx-group-key={entry.key}
                              data-tx-date={entry.date}
                              aria-expanded={isExpanded}
                              aria-label={
                                isExpanded
                                  ? `Minimize ${displayCardName} due transactions on ${formatHumanDate(entry.date)}`
                                  : `Show ${displayCardName} due transactions on ${formatHumanDate(entry.date)}`
                              }
                              onClick={() => handleGroupRowClick(entry)}
                              className={`w-full text-left px-3.5 py-1.5 min-h-[34px] border-b ${theme.border} transition-all duration-200 ease-out cursor-pointer ${
                                isSelectionMode ? 'select-none' : ''
                              } ${
                                isPastDate && !allGroupSelected && !isExpanded
                                  ? 'opacity-[0.88] active:opacity-100'
                                  : ''
                              } ${theme.rowBg} ${theme.text} ${
                                allGroupSelected
                                  ? 'ring-2 ring-inset ring-[#31b5ff]'
                                  : isExpanded
                                    ? theme.expandedRing
                                    : ''
                              } ${isPartingBelow ? 'cashflow-copy-part-below' : ''}`}
                            >
                              <div className="flex items-center justify-between gap-2">
                                <div className="flex items-center gap-1.5 min-w-0 flex-1">
                                  {isSelectionMode &&
                                    (entry.selectableIds.length === 0 ? (
                                      <Repeat className={`w-3 h-3 shrink-0 ${theme.muted}`} />
                                    ) : (
                                      <CheckCircle2
                                        className={`w-3 h-3 shrink-0 transition-colors ${
                                          allGroupSelected
                                            ? theme.chevron
                                            : someGroupSelected
                                              ? theme.text
                                              : theme.muted
                                        }`}
                                      />
                                    ))}
                                  <span className="inline-flex items-center justify-center min-w-[22px] text-[10px] font-bold font-mono tabular-nums -ml-0.5 shrink-0">
                                    {formatDayOfMonth(entry.date)}
                                  </span>
                                  {dueCard ? (
                                    <MiniCardArtwork
                                      presetId={dueCard.presetId}
                                      className="w-[20px] h-[13px] rounded-[3px] ring-1 ring-white/40 shrink-0"
                                    />
                                  ) : (
                                    <Layers className={`w-3.5 h-3.5 shrink-0 ${theme.muted}`} />
                                  )}
                                  <span className="text-[11px] font-semibold truncate leading-none">
                                    {displayCardName}
                                  </span>
                                  <span
                                    aria-hidden="true"
                                    className={`text-[10px] opacity-65 shrink-0 ${theme.muted}`}
                                  >
                                    ·
                                  </span>
                                  <span
                                    className={`text-[10px] font-medium whitespace-nowrap shrink-0 ${theme.muted}`}
                                  >
                                    Due · {itemCountLabel}
                                  </span>
                                </div>

                                <div className="flex items-center gap-1.5 shrink-0">
                                  <span
                                    className={`text-[11px] font-mono tabular-nums font-bold ${theme.amount}`}
                                  >
                                    -{formatPeso(entry.sumAmount)}
                                  </span>
                                  {onOpenDeficitRescue &&
                                  entry.isNegativeBalance &&
                                  nearestFutureDeficit?.entryKey === entry.key ? (
                                    <span
                                      role="button"
                                      tabIndex={0}
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        onOpenDeficitRescue(nearestFutureDeficit.target);
                                      }}
                                      onPointerDown={(e) => e.stopPropagation()}
                                      onKeyDown={(e) => {
                                        if (e.key === 'Enter' || e.key === ' ') {
                                          e.preventDefault();
                                          e.stopPropagation();
                                          onOpenDeficitRescue(nearestFutureDeficit.target);
                                        }
                                      }}
                                      className={`text-[10px] font-mono tabular-nums font-semibold cursor-pointer underline decoration-dotted underline-offset-[3px] decoration-current/60 hover:decoration-solid active:opacity-75 focus-visible:outline-none focus-visible:underline ${theme.negativeText}`}
                                      title="Tap for 3 best ways to cover this nearest future deficit"
                                    >
                                      {formatPeso(entry.endingBalance)}
                                    </span>
                                  ) : (
                                    <span
                                      className={`text-[10px] font-mono tabular-nums font-semibold ${
                                        entry.isNegativeBalance ? theme.negativeText : theme.muted
                                      }`}
                                    >
                                      {formatPeso(entry.endingBalance)}
                                    </span>
                                  )}
                                  {isExpanded ? (
                                    <ChevronDown className={`w-3.5 h-3.5 shrink-0 ${theme.chevron}`} />
                                  ) : (
                                    <ChevronRight className={`w-3.5 h-3.5 shrink-0 ${theme.chevron}`} />
                                  )}
                                </div>
                              </div>
                            </button>
                            {isExpanded &&
                              entry.children.map((childRow) =>
                                renderMobileTxRow(childRow, `tx-${childRow.id}`, true)
                              )}
                          </React.Fragment>
                        );
                      }

                      const firstRow = entry.children[0];
                      const assignedItem =
                        firstRow.sourceKind && firstRow.sourceId
                          ? itemLookup.get(`${firstRow.sourceKind}:${firstRow.sourceId}`)
                          : undefined;
                      const isRedDefaultAutoIcon =
                        entry.isAllAutomation &&
                        (assignedItem?.kind === 'category'
                          ? isDefaultAutomationTag(
                              assignedItem.category?.name ?? assignedItem.name,
                              assignedItem.category?.iconId,
                              'category'
                            )
                          : !assignedItem &&
                            isDefaultAutomationTag(
                              firstRow.description,
                              undefined,
                              firstRow.sourceKind
                            ));
                      const displayTagName = assignedItem?.name ?? entry.tagName;

                      return (
                        <React.Fragment key={entry.key}>
                          <button
                            type="button"
                            data-tx-group-key={entry.key}
                            data-tx-date={entry.date}
                            aria-expanded={isExpanded}
                            aria-label={
                              isExpanded
                                ? `Minimize ${entry.children.length} ${displayTagName} entries on ${formatHumanDate(entry.date)}`
                                : `View ${entry.children.length} ${displayTagName} entries on ${formatHumanDate(entry.date)}`
                            }
                            onClick={() => handleGroupRowClick(entry)}
                            className={`w-full text-left px-3.5 ${
                              isPastDate ? 'py-2' : 'py-2.5'
                            } min-h-[52px] transition-all duration-200 ease-out cursor-pointer ${
                              isSelectionMode ? 'select-none' : ''
                            } ${
                              isPastDate && !allGroupSelected && !isExpanded
                                ? 'opacity-[0.86] active:opacity-100'
                                : ''
                            } ${
                              allGroupSelected
                                ? 'bg-[#E0F4FF]/75 ring-1 ring-inset ring-[#31b5ff]/60'
                                : someGroupSelected
                                  ? 'bg-[#E0F4FF]/45'
                                  : isExpanded
                                    ? 'bg-[#EAF7FF]/85'
                                    : entry.allHearted
                                      ? 'bg-[#FAF7C2]'
                                      : entry.hasLoanOutflow
                                        ? 'bg-[#fae6ff]'
                                        : 'hover:bg-[#E0F4FF]/35'
                            } ${isPartingBelow ? 'cashflow-copy-part-below' : ''}`}
                          >
                            <div className="flex items-center justify-between gap-2.5">
                              <div className="flex items-center gap-2 min-w-0 flex-1">
                                {isSelectionMode &&
                                  (entry.selectableIds.length === 0 ? (
                                    <Repeat
                                      className={`${isPastDate ? 'w-3 h-3' : 'w-3.5 h-3.5'} shrink-0 text-rose-400`}
                                    />
                                  ) : (
                                    <CheckCircle2
                                      className={`${isPastDate ? 'w-3 h-3' : 'w-3.5 h-3.5'} shrink-0 transition-colors ${
                                        allGroupSelected
                                          ? 'text-[#0284C7]'
                                          : someGroupSelected
                                            ? 'text-[#38BDF8]'
                                            : 'text-slate-300'
                                      }`}
                                    />
                                  ))}
                                <span
                                  className={`inline-flex items-center justify-center ${
                                    isPastDate
                                      ? 'min-w-[24px] min-h-[24px] text-[10px] font-medium text-slate-500'
                                      : 'min-w-[28px] min-h-[28px] text-[11px] font-semibold text-slate-600'
                                  } -ml-1 font-mono tabular-nums shrink-0`}
                                >
                                  {formatDayOfMonth(entry.date)}
                                </span>
                                {(() => {
                                  const distinctItems = getDistinctGroupTagItems(entry);
                                  if (distinctItems.length > 0) {
                                    return (
                                      <span className="inline-flex items-center -space-x-1 shrink-0">
                                        {distinctItems.map((item) => (
                                          <span
                                            key={item.key}
                                            className="inline-flex ring-1 ring-white rounded-[5px]"
                                          >
                                            {renderAssignedLogoBadge(
                                              item,
                                              true,
                                              isPastDate,
                                              false,
                                              distinctItems.length === 1 && isRedDefaultAutoIcon
                                                ? '#ff0000'
                                                : undefined
                                            )}
                                          </span>
                                        ))}
                                      </span>
                                    );
                                  }
                                  if (isRedDefaultAutoIcon) {
                                    return (
                                      <span className="shrink-0">
                                        {renderDefaultAutomationFallbackLogo(
                                          entry.tagName,
                                          isPastDate ? 'w-[18px] h-[18px]' : 'w-5 h-5',
                                          isPastDate ? 'w-2.5 h-2.5' : 'w-3 h-3'
                                        )}
                                      </span>
                                    );
                                  }
                                  return <Layers className="w-4 h-4 text-slate-400 shrink-0" />;
                                })()}
                                <div className="min-w-0 flex-1">
                                  {(entry.highlightedDescription || entry.compactDescription) && (
                                    <div className="flex items-center gap-1.5 min-w-0">
                                      {entry.highlightedDescription ? (
                                        <span className="inline-block px-1.5 py-0.5 rounded-md bg-[#FAF7C2] text-slate-800 text-[11px] font-semibold truncate leading-tight">
                                          {entry.highlightedDescription}
                                        </span>
                                      ) : (
                                        <span
                                          className={`${
                                            isPastDate
                                              ? 'text-[11px] font-medium text-slate-600'
                                              : 'text-xs font-semibold text-gray-700'
                                          } truncate leading-tight`}
                                        >
                                          {entry.compactDescription}
                                        </span>
                                      )}
                                    </div>
                                  )}
                                  <div className="flex items-center gap-1.5 mt-0.5 min-w-0">
                                    <span
                                      className={`${
                                        isPastDate ? 'text-[10px]' : 'text-[11px]'
                                      } font-mono tabular-nums font-bold leading-tight shrink-0 ${
                                        entry.hasMixedTypes && entry.sumAmount === 0
                                          ? 'text-slate-500'
                                          : entry.allCardCreditCharge
                                            ? 'text-slate-400'
                                            : entry.type === 'inflow'
                                              ? 'text-[#31b5ff]'
                                              : 'text-[#ff0000]'
                                      }`}
                                    >
                                      {entry.hasMixedTypes && entry.sumAmount === 0
                                        ? formatPeso(0)
                                        : `${entry.type === 'inflow' ? '+' : '-'}${formatPeso(entry.sumAmount)}`}
                                    </span>
                                    {entry.highlightedDescription && entry.compactDescription && (
                                      <span className="text-[10.5px] font-medium text-slate-500 truncate">
                                        · {entry.compactDescription}
                                      </span>
                                    )}
                                  </div>
                                </div>
                              </div>

                              <div className="flex items-center gap-1.5 shrink-0">
                                {onOpenDeficitRescue &&
                                entry.isNegativeBalance &&
                                nearestFutureDeficit?.entryKey === entry.key ? (
                                  <span
                                    role="button"
                                    tabIndex={0}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      onOpenDeficitRescue(nearestFutureDeficit.target);
                                    }}
                                    onPointerDown={(e) => e.stopPropagation()}
                                    onKeyDown={(e) => {
                                      if (e.key === 'Enter' || e.key === ' ') {
                                        e.preventDefault();
                                        e.stopPropagation();
                                        onOpenDeficitRescue(nearestFutureDeficit.target);
                                      }
                                    }}
                                    className={`${
                                      isPastDate ? 'text-[11px]' : 'text-xs'
                                    } font-mono tabular-nums font-bold text-[#ff0000] cursor-pointer underline decoration-dotted underline-offset-[3px] decoration-current/60 hover:decoration-solid active:opacity-75 focus-visible:outline-none focus-visible:underline`}
                                    title="Tap for 3 best ways to cover this nearest future deficit"
                                  >
                                    {formatPeso(entry.endingBalance)}
                                  </span>
                                ) : (
                                  <span
                                    className={`${
                                      isPastDate ? 'text-[11px]' : 'text-xs'
                                    } font-mono tabular-nums font-bold ${
                                      entry.isNegativeBalance
                                        ? 'text-[#ff0000]'
                                        : isPastDate
                                          ? 'text-slate-500'
                                          : 'text-gray-600'
                                    }`}
                                  >
                                    {formatPeso(entry.endingBalance)}
                                  </span>
                                )}
                                {isExpanded ? (
                                  <ChevronDown className="w-4 h-4 text-[#0284C7] shrink-0" />
                                ) : (
                                  <ChevronRight className="w-4 h-4 text-[#0284C7] shrink-0" />
                                )}
                              </div>
                            </div>
                          </button>
                          {isExpanded &&
                            entry.children.map((childRow) =>
                              renderMobileTxRow(childRow, `tx-${childRow.id}`, true)
                            )}
                        </React.Fragment>
                      );
                    }

                    return renderMobileTxRow(entry.row, entry.key, false);
                  })}
                </div>
              );
            })}
          </div>

          {/* Mobile Floating Action Buttons (Visible in Select Mode) */}
          {isSelectionMode && (
            <div
              className="md:hidden fixed bottom-[calc(6.25rem+env(safe-area-inset-bottom))] left-1/2 -translate-x-1/2 z-40 max-w-[calc(100vw-1.5rem)]"
              role="toolbar"
              aria-label="Selected entry actions"
            >
              <div className="flex items-center gap-1 px-2 py-1.5 rounded-full lg-dock">
                <span className="px-1.5 text-[11px] font-semibold text-[#0369A1] tabular-nums whitespace-nowrap shrink-0">
                  {selectedIds.size}
                </span>

                <button
                  type="button"
                  disabled={selectedIds.size === 0}
                  aria-label="Copy selected entry"
                  onClick={() => {
                    if (selectedIds.size === 1 && singleSelectedTx) {
                      const createdPairs = onCloneSingle(singleSelectedTx);
                      if (createdPairs.length > 0) {
                        onClearSelection();
                        setIsSelectionMode(false);
                        triggerCopyAnimation(createdPairs);
                      }
                    } else if (selectedIds.size > 1) {
                      handleInlineCopySelection();
                    }
                  }}
                  className="inline-flex items-center justify-center gap-1 min-h-[44px] px-2.5 rounded-xl bg-[#E0F4FF] hover:bg-[#BAE6FD] text-[#0369A1] font-semibold text-xs transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  <Copy className="w-4 h-4 shrink-0" />
                  <span>Copy</span>
                </button>

                <button
                  type="button"
                  disabled={selectedIds.size !== 1 || !singleSelectedTx}
                  aria-label="Edit selected entry"
                  onClick={() => {
                    if (!singleSelectedTx) return;
                    onEditTransaction(singleSelectedTx);
                    onClearSelection();
                    setIsSelectionMode(false);
                  }}
                  className="inline-flex items-center justify-center gap-1 min-h-[44px] px-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-gray-700 font-semibold text-xs transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  <Edit2 className="w-4 h-4 shrink-0" />
                  <span>Edit</span>
                </button>

                <button
                  type="button"
                  disabled={selectedIds.size === 0}
                  aria-label="Delete selected entry"
                  onClick={() => {
                    if (selectedIds.size === 1 && singleSelectedTx) {
                      setPendingDelete({ kind: 'single', tx: singleSelectedTx });
                    } else if (selectedIds.size > 1) {
                      setPendingDelete({ kind: 'bulk', count: selectedIds.size });
                    }
                  }}
                  className="inline-flex items-center justify-center gap-1 min-h-[44px] px-2.5 rounded-xl bg-[#ff0000] hover:bg-red-700 text-white font-semibold text-xs transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  <Trash2 className="w-4 h-4 shrink-0" />
                  <span>Delete</span>
                </button>

                <button
                  type="button"
                  aria-label="Cancel selection"
                  onClick={() => {
                    onClearSelection();
                    setIsSelectionMode(false);
                  }}
                  className="inline-flex items-center justify-center w-10 h-11 rounded-xl text-slate-500 hover:text-gray-700 hover:bg-slate-100 transition-colors shrink-0 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Tag Filter Picker Modal */}
      {logoModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/40 backdrop-blur-[1px] p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Filter by tag"
          onClick={() => setLogoModalOpen(false)}
        >
          <div
            className="w-full sm:max-w-md max-h-[80vh] flex flex-col rounded-t-3xl sm:rounded-2xl bg-white border border-slate-200 shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-100">
              <h2 className="font-display text-sm font-bold text-[#0284C7] uppercase tracking-wide">
                Filter by Tag
              </h2>
              <button
                type="button"
                aria-label="Close tag filter"
                onClick={() => setLogoModalOpen(false)}
                className="w-9 h-9 flex items-center justify-center rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 overflow-y-auto space-y-3">
              <button
                type="button"
                onClick={() => {
                  setSourceItemFilter('all');
                  setLogoModalOpen(false);
                }}
                className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl border text-xs font-semibold transition-colors cursor-pointer ${
                  sourceItemFilter === 'all'
                    ? 'bg-[#E0F4FF] border-[#31b5ff] text-[#0369A1]'
                    : 'bg-slate-50 border-slate-200 text-slate-700 hover:border-[#31b5ff]'
                }`}
              >
                <span>All Tags</span>
                {sourceItemFilter === 'all' && <CheckCircle2 className="w-4 h-4" />}
              </button>

              {availableLogoOptions.length === 0 ? (
                <p className="text-xs text-slate-500 text-center py-6">
                  {sourceKindFilter === 'app' ||
                  sourceKindFilter === 'category' ||
                  sourceKindFilter === 'friend'
                    ? `No ${SOURCE_KIND_LABEL[sourceKindFilter].toLowerCase()} tags added yet.`
                    : 'No apps, categories, or friends added yet. Add them in the Me tab.'}
                </p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {availableLogoOptions.map((item) => {
                    const isActive = sourceItemFilter === item.key;
                    return (
                      <button
                        key={item.key}
                        type="button"
                        onClick={() => {
                          setSourceItemFilter(item.key);
                          setLogoModalOpen(false);
                        }}
                        className={`flex items-center gap-2.5 px-3 py-2 rounded-xl border text-left transition-colors cursor-pointer ${
                          isActive
                            ? 'bg-[#E0F4FF] border-[#31b5ff] text-[#0369A1] ring-1 ring-[#31b5ff]/40'
                            : 'bg-white border-slate-200 text-slate-700 hover:border-[#31b5ff]'
                        }`}
                      >
                        {renderAssignedLogoBadge(item)}
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-semibold truncate">{item.name}</div>
                          <div className="text-[10px] text-slate-400 font-medium">
                            {SOURCE_KIND_LABEL[item.kind]}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
      <ConfirmDeleteModal
        isOpen={pendingDelete !== null}
        title="Confirm Delete"
        message={(() => {
          if (!pendingDelete) return null;
          if (pendingDelete.kind === 'single') {
            const tx = pendingDelete.tx;
            const linkedDueCount =
              tx.isLoan && tx.type === 'inflow'
                ? findConnectedLoanBundle(tx, allTransactions).dueOutflows.filter(
                    (d) => d.id !== tx.id
                  ).length
                : 0;
            return (
              <>
                Are you sure you want to delete{' '}
                <span className="font-semibold text-gray-600">
                  &ldquo;{tx.description}&rdquo;
                </span>
                ?
                {linkedDueCount > 0 && (
                  <>
                    {' '}
                    All{' '}
                    <span className="font-semibold text-gray-600">
                      {linkedDueCount} connected loan{' '}
                      {linkedDueCount === 1 ? 'installment' : 'installments'}
                    </span>{' '}
                    will also be removed.
                  </>
                )}
              </>
            );
          }

          const extraLinkedDueIds = new Set<string>();
          for (const tx of allTransactions) {
            if (selectedIds.has(tx.id) && tx.isLoan && tx.type === 'inflow') {
              const bundle = findConnectedLoanBundle(tx, allTransactions);
              for (const due of bundle.dueOutflows) {
                if (!selectedIds.has(due.id)) {
                  extraLinkedDueIds.add(due.id);
                }
              }
            }
          }
          const extraLinkedCount = extraLinkedDueIds.size;

          return (
            <>
              Are you sure you want to delete{' '}
              <span className="font-semibold text-gray-600">
                {pendingDelete.count} selected{' '}
                {pendingDelete.count === 1 ? 'entry' : 'entries'}
              </span>
              ?
              {extraLinkedCount > 0 && (
                <>
                  {' '}
                  {extraLinkedCount} connected loan{' '}
                  {extraLinkedCount === 1 ? 'installment' : 'installments'} will also be removed.
                </>
              )}
            </>
          );
        })()}
        onCancel={() => setPendingDelete(null)}
        onConfirm={() => {
          if (!pendingDelete) return;
          if (pendingDelete.kind === 'single') {
            onDeleteTransaction(pendingDelete.tx.id);
            if (activeRowId === pendingDelete.tx.id) {
              setActiveRowId(null);
            }
            if (isSelectionMode && selectedIds.size <= 1) {
              setIsSelectionMode(false);
            }
          } else {
            onDeleteSelected();
            setIsSelectionMode(false);
          }
          setPendingDelete(null);
        }}
      />

      {/* Portaled Bookmark Ribbon Drag Tab outside the popped row's left edge (zero layout/text shift) */}
      {typeof document !== 'undefined' &&
        createPortal(
          <AnimatePresence>
            {bookmarkAnchor && !dragVisual && (
              <motion.button
                key={`bookmark-drag-${bookmarkAnchor.row.id}`}
                type="button"
                data-bookmark-drag-handle="true"
                title="Drag to move row"
                aria-label={`Drag ${bookmarkAnchor.row.description} to move`}
                initial={{ opacity: 0, x: 10 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: 10 }}
                transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                style={{
                  position: 'fixed',
                  top: `${bookmarkAnchor.top}px`,
                  left: `${bookmarkAnchor.left}px`,
                  height: `${bookmarkAnchor.height}px`,
                  width: bookmarkAnchor.mode === 'desktop' ? '26px' : '28px',
                }}
                onClick={(e) => e.stopPropagation()}
                onPointerDown={(e) =>
                  handleDragPointerDown(e, bookmarkAnchor.row, bookmarkAnchor.mode)
                }
                className="z-[45] inline-flex items-center justify-center rounded-l-lg rounded-r-[3px] bg-gradient-to-b from-[#31b5ff] to-[#0284C7] hover:from-[#18A4F5] hover:to-[#0369A1] active:scale-95 text-white border border-r-0 border-[#7DD3FC]/80 shadow-[-4px_4px_14px_rgba(2,132,199,0.34)] cursor-grab active:cursor-grabbing touch-none select-none focus:outline-none focus:ring-2 focus:ring-[#31b5ff]"
              >
                <GripVertical className="w-3.5 h-3.5 shrink-0" />
              </motion.button>
            )}
          </AnimatePresence>,
          document.body
        )}

      {/* Floating Dragged Row Preview (Portaled to body for zero clipping across all screen sizes) */}
      {dragVisual &&
        typeof document !== 'undefined' &&
        createPortal(
          (() => {
            const draggedRow = dragVisual.row;
            const isDraggedHidden = Boolean(
              draggedRow.isHidden || hiddenIds.has(draggedRow.id)
            );
            const liveDate = dropTarget?.targetDate ?? draggedRow.date;
            const dateWillChange = liveDate !== draggedRow.date;
            const previewItem =
              draggedRow.sourceKind && draggedRow.sourceId
                ? itemLookup.get(`${draggedRow.sourceKind}:${draggedRow.sourceId}`)
                : undefined;
            const previewCard = draggedRow.cardId ? cardMap.get(draggedRow.cardId) : undefined;
            const previewDescTags = (draggedRow.descriptionTags ?? [])
              .map((key) => itemLookup.get(key))
              .filter((item): item is FilterOptionItem => Boolean(item));
            const previewAutoTagText =
              previewDescTags.length > 0
                ? previewDescTags.map((t) => t.name).join(', ')
                : '';
            const showPreviewDescText =
              !previewAutoTagText || draggedRow.description.trim() !== previewAutoTagText;

            return (
              <div
                ref={floatingPreviewRef}
                aria-hidden="true"
                style={{
                  width: `${dragVisual.width}px`,
                  minHeight: `${dragVisual.height}px`,
                  transform: `translate3d(${dragVisual.left}px, ${dragVisual.initialTop}px, 0)`,
                }}
                className={`fixed top-0 left-0 z-[70] pointer-events-none rounded-xl border border-[#31b5ff]/70 ring-2 ring-[#31b5ff]/25 shadow-[0_18px_40px_rgba(2,132,199,0.22)] flex items-center justify-between gap-3 pr-3.5 overflow-hidden will-change-transform ${
                  isDraggedHidden ? 'bg-slate-100/95' : 'bg-white/95 backdrop-blur-xs'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0 flex-1">
                  <span className="w-8 self-stretch min-h-[44px] bg-[#31b5ff] text-white inline-flex items-center justify-center shrink-0">
                    <GripVertical className="w-4 h-4" />
                  </span>
                  <span
                    className={`font-mono tabular-nums text-xs font-bold whitespace-nowrap shrink-0 ${
                      dateWillChange
                        ? 'text-[#0284C7]'
                        : isDraggedHidden
                          ? 'text-slate-400'
                          : 'text-slate-600'
                    }`}
                  >
                    {dateWillChange
                      ? `${getMonthName(Number(liveDate.slice(5, 7)), true)} ${formatDayOfMonth(liveDate)}`
                      : formatDayOfMonth(liveDate)}
                  </span>
                  {previewItem ? (
                    <span className={`shrink-0 ${isDraggedHidden ? 'grayscale opacity-65' : ''}`}>
                      {renderAssignedLogoBadge(previewItem, true)}
                    </span>
                  ) : previewCard ? (
                    <span className={`shrink-0 ${isDraggedHidden ? 'grayscale opacity-65' : ''}`}>
                      <MiniCardArtwork presetId={previewCard.presetId} className="w-6 h-4" />
                    </span>
                  ) : null}
                  {previewDescTags.length > 0 && (
                    <span className="inline-flex items-center gap-1 shrink-0">
                      {previewDescTags.map((item) =>
                        renderLittleDescTagIcon(item, false, isDraggedHidden)
                      )}
                    </span>
                  )}
                  {showPreviewDescText && (
                    <span
                      className={`text-xs sm:text-[13px] font-semibold truncate ${
                        isDraggedHidden ? 'text-slate-400' : 'text-gray-700'
                      }`}
                    >
                      {draggedRow.description}
                    </span>
                  )}
                </div>

                <div className="inline-flex items-center whitespace-nowrap shrink-0">
                  <span
                    className={`font-mono tabular-nums text-xs sm:text-[13px] font-bold ${
                      isDraggedHidden
                        ? 'text-slate-400'
                        : draggedRow.isCardCreditCharge || draggedRow.isCreditDisplayOnly
                          ? 'text-slate-400'
                          : draggedRow.type === 'inflow'
                            ? 'text-[#31b5ff]'
                            : 'text-[#ff0000]'
                    }`}
                  >
                    {draggedRow.type === 'inflow' ? '+' : '-'}
                    {formatPeso(draggedRow.amount)}
                  </span>
                </div>
              </div>
            );
          })(),
          document.body
        )}
    </section>
  );
};
