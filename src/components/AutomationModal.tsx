import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AppWindow,
  ArrowDownLeft,
  ArrowLeft,
  ArrowUpRight,
  Check,
  ChevronLeft,
  ChevronRight,
  CreditCard,
  Edit2,
  Landmark,
  LightbulbOff,
  Lock,
  Pause,
  Play,
  Plus,
  Repeat,
  Search,
  Tag,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import {
  AutomationRule,
  LedgerState,
  TransactionSourceKind,
  TransactionType,
  UserApp,
  UserCard,
  UserCategory,
  UserFriend,
} from '../types/ledger';
import {
  DEFAULT_AUTOMATION_ICONS,
  SHORT_MONTH_ITEMS,
  computeLoanAutomationSchedule,
  computeScheduledAutomationDate,
  formatRuleMonthsSummary,
  isDefaultAutomationTag,
  isSalaryAutomationTag,
} from '../utils/automationSync';
import { MiniCardArtwork, formatCardDueScheduleLabel, formatOrdinalDay } from '../utils/cardManagement';
import {
  CategoryLogoGlyph,
  ESSENTIAL_CATEGORIES,
  SKYBLUE_THEME_COLOR,
  getEssentialById,
  matchEssentialByName,
} from '../utils/categoryEssentials';
import { formatPeso, parseNumericInput } from '../utils/currency';
import { getMonthName } from '../utils/date';
import { FunnyHumanAvatar } from '../utils/funnyHumanLogos';
import { createTransactionId } from '../utils/parser';
import { UserAppLogo } from '../utils/phAppsCatalog';
import { recordRecentUse, useSortedByRecentUse } from '../utils/recentUsage';
import { ConfirmDeleteModal } from './ConfirmDeleteModal';

interface AutomationModalProps {
  isOpen: boolean;
  state: LedgerState;
  todayKey: string;
  initialEditRuleId?: string | null;
  onClose: () => void;
  onSaveAutomation: (rule: AutomationRule, newCategoryToCreate?: UserCategory | null) => void;
  onToggleAllAutomations: (enabled: boolean) => void;
  onToggleAutomation: (ruleId: string) => void;
  onDeleteAutomation: (ruleId: string) => void;
  onSaveCategory: (category: UserCategory) => void;
}

interface CarouselTagOption {
  key: string;
  tagName: string;
  iconId: string;
  isDefault?: boolean;
  categoryId?: string;
  sourceKind?: TransactionSourceKind;
  sourceId?: string;
  app?: UserApp;
  friend?: UserFriend;
}

type ModalView = 'list' | 'form';
type FormMode = 'inflow' | 'outflow' | 'loan';
type AddTagTab = 'apps' | 'categories' | 'friends' | 'new';

function formatShortDate(ymd: string): string {
  const parts = ymd.split('-');
  if (parts.length !== 3) return ymd;
  const monthNum = Number(parts[1]);
  const dayNum = Number(parts[2]);
  if (!Number.isInteger(monthNum) || !Number.isInteger(dayNum)) return ymd;
  return `${getMonthName(monthNum, true)} ${dayNum}, ${parts[0]}`;
}

export const AutomationModal: React.FC<AutomationModalProps> = ({
  isOpen,
  state,
  todayKey,
  initialEditRuleId = null,
  onClose,
  onSaveAutomation,
  onToggleAllAutomations,
  onToggleAutomation,
  onDeleteAutomation,
  onSaveCategory,
}) => {
  const automations = state.automations ?? [];
  const activeRuleCount = automations.filter((r) => r.enabled).length;
  const isMasterEnabled =
    automations.length > 0
      ? state.automationsEnabled !== false && activeRuleCount > 0
      : state.automationsEnabled !== false;
  const apps = state.apps ?? [];
  const categories = state.categories ?? [];
  const friends = state.friends ?? [];
  const rawCreditCards = useMemo<UserCard[]>(
    () => (state.cards ?? []).filter((c) => c.kind === 'credit'),
    [state.cards]
  );
  const creditCards = useSortedByRecentUse(rawCreditCards, 'card');
  const rawSavingsApps = useMemo<UserApp[]>(
    () => apps.filter((a) => a.kind === 'savings'),
    [apps]
  );
  const savingsApps = useSortedByRecentUse(rawSavingsApps, 'app');
  const currentYear = Number(todayKey.slice(0, 4)) || new Date().getFullYear();

  const appMap = useMemo(() => new Map(apps.map((a) => [a.id, a])), [apps]);
  const friendMap = useMemo(() => new Map(friends.map((f) => [f.id, f])), [friends]);
  const creditCardMap = useMemo(
    () => new Map(creditCards.map((c) => [c.id, c])),
    [creditCards]
  );

  const [view, setView] = useState<ModalView>('list');
  const [editingRule, setEditingRule] = useState<AutomationRule | null>(null);

  // Form state
  const [formMode, setFormMode] = useState<FormMode>('outflow');
  const type: TransactionType = formMode === 'outflow' ? 'outflow' : 'inflow';
  const [selectedTagKey, setSelectedTagKey] = useState<string>('default-rent');
  const [pinnedExtraKeys, setPinnedExtraKeys] = useState<string[]>([]);
  const [amountStr, setAmountStr] = useState('');
  const [dayStr, setDayStr] = useState('');
  const [year, setYear] = useState<number>(currentYear);
  const [selectedMonths, setSelectedMonths] = useState<number[]>(() => {
    const currentMonth = Number(todayKey.slice(5, 7)) || 1;
    return Array.from({ length: 12 - currentMonth + 1 }, (_, i) => currentMonth + i);
  });
  // Loan Automation state (Cash Loan only for now; Credit unavailable)
  const [loanInterestStr, setLoanInterestStr] = useState('');
  const [loanTermsStr, setLoanTermsStr] = useState('1');
  const [loanCardId, setLoanCardId] = useState<string>('');
  const [loanDepositBankId, setLoanDepositBankId] = useState<string>('');
  const [formError, setFormError] = useState<string | null>(null);

  // Inline "+ Add Tag" unified picker (Apps, Categories, Friends, or New Tag)
  const [addingTag, setAddingTag] = useState(false);
  const [addTagTab, setAddTagTab] = useState<AddTagTab>('apps');
  const [tagSearch, setTagSearch] = useState('');
  const [newTagName, setNewTagName] = useState('');
  const [newTagIconId, setNewTagIconId] = useState<string>('bills');
  const [newTagError, setNewTagError] = useState<string | null>(null);

  // Feedback & delete confirmation
  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);
  const [pendingDeleteRule, setPendingDeleteRule] = useState<AutomationRule | null>(null);

  const carouselRef = useRef<HTMLDivElement | null>(null);

  // Build unified carousel options: 6 red defaults + existing user categories + any pinned Apps/Friends
  const carouselOptions = useMemo<CarouselTagOption[]>(() => {
    const orderedDefaults =
      type === 'inflow'
        ? [
            ...DEFAULT_AUTOMATION_ICONS.filter((d) => d.preferredType === 'inflow'),
            ...DEFAULT_AUTOMATION_ICONS.filter((d) => d.preferredType !== 'inflow'),
          ]
        : [
            ...DEFAULT_AUTOMATION_ICONS.filter((d) => d.preferredType === 'outflow'),
            ...DEFAULT_AUTOMATION_ICONS.filter((d) => d.preferredType !== 'outflow'),
          ];

    const categoryByLowerName = new Map<string, UserCategory>();
    for (const cat of categories) {
      categoryByLowerName.set(cat.name.trim().toLowerCase(), cat);
    }

    const usedLowerNames = new Set<string>();
    const list: CarouselTagOption[] = [];

    for (const def of orderedDefaults) {
      const lower = def.tagName.toLowerCase();
      usedLowerNames.add(lower);
      const existingCat = categoryByLowerName.get(lower);
      list.push({
        key: existingCat ? `cat-${existingCat.id}` : def.key,
        tagName: existingCat ? existingCat.name : def.tagName,
        iconId: existingCat?.iconId ?? def.iconId,
        isDefault: true,
        categoryId: existingCat?.id,
        sourceKind: existingCat ? 'category' : undefined,
        sourceId: existingCat?.id,
      });
    }

    for (const cat of categories) {
      const lower = cat.name.trim().toLowerCase();
      if (!lower || usedLowerNames.has(lower)) continue;
      usedLowerNames.add(lower);
      const matched = getEssentialById(cat.iconId) ?? matchEssentialByName(cat.name);
      list.push({
        key: `cat-${cat.id}`,
        tagName: cat.name,
        iconId: matched?.id ?? cat.iconId ?? 'bills',
        isDefault: isDefaultAutomationTag(cat.name, cat.iconId, 'category'),
        categoryId: cat.id,
        sourceKind: 'category',
        sourceId: cat.id,
      });
    }

    const addedKeys = new Set(list.map((item) => item.key));

    // Include any App or Friend tags pinned via "+ Add Tag" or referenced by existing rules
    const extraKeysToInclude = new Set<string>(pinnedExtraKeys);
    for (const rule of automations) {
      if (rule.sourceKind === 'app' && rule.sourceId) {
        extraKeysToInclude.add(`app-${rule.sourceId}`);
      } else if (rule.sourceKind === 'friend' && rule.sourceId) {
        extraKeysToInclude.add(`friend-${rule.sourceId}`);
      }
    }

    for (const extraKey of extraKeysToInclude) {
      if (addedKeys.has(extraKey)) continue;
      if (extraKey.startsWith('app-')) {
        const appId = extraKey.slice(4);
        const app = appMap.get(appId);
        if (!app) continue;
        addedKeys.add(extraKey);
        list.push({
          key: extraKey,
          tagName: app.name,
          iconId: app.presetId ?? 'bills',
          isDefault: false,
          sourceKind: 'app',
          sourceId: app.id,
          app,
        });
      } else if (extraKey.startsWith('friend-')) {
        const friendId = extraKey.slice(7);
        const friend = friendMap.get(friendId);
        if (!friend) continue;
        addedKeys.add(extraKey);
        list.push({
          key: extraKey,
          tagName: friend.name,
          iconId: friend.logoId || 'family',
          isDefault: false,
          sourceKind: 'friend',
          sourceId: friend.id,
          friend,
        });
      }
    }

    return list;
  }, [categories, type, pinnedExtraKeys, automations, appMap, friendMap]);

  const selectedOption = useMemo<CarouselTagOption | undefined>(() => {
    return (
      carouselOptions.find((opt) => opt.key === selectedTagKey) ??
      carouselOptions[0]
    );
  }, [carouselOptions, selectedTagKey]);

  const normalizedTagSearch = tagSearch.trim().toLowerCase();

  const filteredApps = useMemo(
    () =>
      normalizedTagSearch
        ? apps.filter((a) => a.name.toLowerCase().includes(normalizedTagSearch))
        : apps,
    [apps, normalizedTagSearch]
  );

  const filteredCategories = useMemo(
    () =>
      normalizedTagSearch
        ? categories.filter((c) => c.name.toLowerCase().includes(normalizedTagSearch))
        : categories,
    [categories, normalizedTagSearch]
  );

  const filteredFriends = useMemo(
    () =>
      normalizedTagSearch
        ? friends.filter((f) => f.name.toLowerCase().includes(normalizedTagSearch))
        : friends,
    [friends, normalizedTagSearch]
  );

  // Reset modal view on open (or jump straight to a specific automation rule when requested from Cashflow)
  useEffect(() => {
    if (!isOpen) return;
    setFeedbackMsg(null);
    setPendingDeleteRule(null);
    if (initialEditRuleId) {
      const targetRule = automations.find((r) => r.id === initialEditRuleId);
      if (targetRule) {
        openEditForm(targetRule);
        return;
      }
    }
    setView('list');
    setEditingRule(null);
    setAddingTag(false);
    setTagSearch('');
    setFormError(null);
    setNewTagError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, initialEditRuleId]);

  useEffect(() => {
    if (!feedbackMsg) return;
    const timer = window.setTimeout(() => setFeedbackMsg(null), 3200);
    return () => window.clearTimeout(timer);
  }, [feedbackMsg]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !pendingDeleteRule) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose, pendingDeleteRule]);

  const openAddForm = () => {
    const nowYear = Number(todayKey.slice(0, 4)) || new Date().getFullYear();
    const nowMonth = Number(todayKey.slice(5, 7)) || 1;
    setEditingRule(null);
    setFormMode('outflow');
    const rentCat = categories.find((c) => c.name.trim().toLowerCase() === 'rent');
    setSelectedTagKey(rentCat ? `cat-${rentCat.id}` : 'default-rent');
    setAmountStr('');
    setDayStr('');
    setLoanInterestStr('');
    setLoanTermsStr('1');
    setLoanCardId(creditCards[0]?.id ?? '');
    setLoanDepositBankId(
      state.defaultSavingsAppId && savingsApps.some((a) => a.id === state.defaultSavingsAppId)
        ? state.defaultSavingsAppId
        : ''
    );
    setYear(nowYear);
    setSelectedMonths(Array.from({ length: 12 - nowMonth + 1 }, (_, i) => nowMonth + i));
    setFormError(null);
    setAddingTag(false);
    setTagSearch('');
    setNewTagName('');
    setNewTagError(null);
    setView('form');
  };

  const openEditForm = (rule: AutomationRule) => {
    setEditingRule(rule);
    if (rule.isLoanAutomation) {
      setFormMode('loan');
      setLoanInterestStr(
        rule.loanInterestPct !== undefined && rule.loanInterestPct > 0
          ? String(rule.loanInterestPct)
          : ''
      );
      setLoanTermsStr(String(Math.max(1, Math.min(60, Math.round(rule.loanTerms ?? 1)))));
      setLoanCardId(rule.loanCardId ?? creditCards[0]?.id ?? '');
      setLoanDepositBankId(rule.loanDepositBankId ?? '');
    } else {
      setFormMode(rule.type);
      setLoanInterestStr('');
      setLoanTermsStr('1');
      setLoanCardId(creditCards[0]?.id ?? '');
      setLoanDepositBankId(
        state.defaultSavingsAppId && savingsApps.some((a) => a.id === state.defaultSavingsAppId)
          ? state.defaultSavingsAppId
          : ''
      );
    }

    if (!rule.isLoanAutomation) {
      if (rule.sourceKind === 'app' && rule.sourceId && appMap.has(rule.sourceId)) {
        const appKey = `app-${rule.sourceId}`;
        setPinnedExtraKeys((prev) => (prev.includes(appKey) ? prev : [...prev, appKey]));
        setSelectedTagKey(appKey);
      } else if (rule.sourceKind === 'friend' && rule.sourceId && friendMap.has(rule.sourceId)) {
        const friendKey = `friend-${rule.sourceId}`;
        setPinnedExtraKeys((prev) => (prev.includes(friendKey) ? prev : [...prev, friendKey]));
        setSelectedTagKey(friendKey);
      } else {
        const matchedCat =
          (rule.categoryId ? categories.find((c) => c.id === rule.categoryId) : undefined) ??
          (rule.sourceKind === 'category' && rule.sourceId
            ? categories.find((c) => c.id === rule.sourceId)
            : undefined) ??
          categories.find((c) => c.name.trim().toLowerCase() === rule.tagName.trim().toLowerCase());
        if (matchedCat) {
          setSelectedTagKey(`cat-${matchedCat.id}`);
        } else {
          const def = DEFAULT_AUTOMATION_ICONS.find(
            (d) =>
              d.tagName.toLowerCase() === rule.tagName.trim().toLowerCase() ||
              d.iconId === rule.iconId
          );
          setSelectedTagKey(def ? def.key : 'default-rent');
        }
      }
    }

    setAmountStr(String(rule.amount));
    setDayStr(String(rule.dayOfMonth));
    setYear(rule.year);
    setSelectedMonths([...rule.months].sort((a, b) => a - b));
    setFormError(null);
    setAddingTag(false);
    setTagSearch('');
    setNewTagName('');
    setNewTagError(null);
    setView('form');
  };

  const handleSelectExistingTag = (kind: TransactionSourceKind, id: string) => {
    const key = kind === 'category' ? `cat-${id}` : `${kind}-${id}`;
    if (kind === 'app' || kind === 'friend') {
      setPinnedExtraKeys((prev) => (prev.includes(key) ? prev : [...prev, key]));
    }
    setSelectedTagKey(key);
    setAddingTag(false);
    setTagSearch('');
    setFormError(null);
    window.setTimeout(() => {
      if (carouselRef.current) {
        carouselRef.current.scrollTo({
          left: carouselRef.current.scrollWidth,
          behavior: 'smooth',
        });
      }
    }, 40);
  };

  const handleSwitchMode = (nextMode: FormMode) => {
    setFormMode(nextMode);
    setFormError(null);
    setAddingTag(false);
    if (nextMode === 'loan') {
      if (!loanCardId && creditCards.length > 0) {
        setLoanCardId(creditCards[0].id);
      }
      if (!editingRule) {
        const nowMonth = Number(todayKey.slice(5, 7)) || 1;
        setSelectedMonths((prev) => (prev.length > 0 ? prev : [nowMonth]));
      }
      return;
    }
    if (!editingRule) {
      if (nextMode === 'inflow') {
        const salaryCat = categories.find((c) => c.name.trim().toLowerCase() === 'salary');
        setSelectedTagKey(salaryCat ? `cat-${salaryCat.id}` : 'default-salary');
      } else {
        const currentIsSalary =
          selectedOption &&
          isSalaryAutomationTag(selectedOption.tagName, selectedOption.iconId, 'inflow');
        if (currentIsSalary) {
          const rentCat = categories.find((c) => c.name.trim().toLowerCase() === 'rent');
          setSelectedTagKey(rentCat ? `cat-${rentCat.id}` : 'default-rent');
        }
      }
      if (carouselRef.current) {
        carouselRef.current.scrollTo({ left: 0, behavior: 'smooth' });
      }
    }
  };

  const toggleMonth = (monthNum: number) => {
    setFormError(null);
    setSelectedMonths((prev) =>
      prev.includes(monthNum)
        ? prev.filter((m) => m !== monthNum)
        : [...prev, monthNum].sort((a, b) => a - b)
    );
  };

  const allMonthsSelected = selectedMonths.length === 12;

  const handleToggleAllMonths = () => {
    setFormError(null);
    if (allMonthsSelected) {
      setSelectedMonths([]);
    } else {
      setSelectedMonths([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
    }
  };

  const handleCreateInlineTag = () => {
    const trimmed = newTagName.trim().slice(0, 100);
    if (!trimmed) {
      setNewTagError('Enter a tag name.');
      return;
    }

    const existing = categories.find(
      (c) => c.name.trim().toLowerCase() === trimmed.toLowerCase()
    );
    if (existing) {
      setSelectedTagKey(`cat-${existing.id}`);
      setAddingTag(false);
      setNewTagName('');
      setNewTagError(null);
      return;
    }

    const created: UserCategory = {
      id: createTransactionId(),
      name: trimmed,
      color: SKYBLUE_THEME_COLOR,
      iconId: newTagIconId,
      createdAt: Date.now(),
    };
    onSaveCategory(created);
    setSelectedTagKey(`cat-${created.id}`);
    setAddingTag(false);
    setNewTagName('');
    setNewTagError(null);
  };

  // Compute live preview of how many selected months are >= todayKey
  const parsedDay = useMemo(() => {
    const cleaned = dayStr.replace(/[^\d]/g, '');
    if (!cleaned) return null;
    const n = parseInt(cleaned, 10);
    return Number.isInteger(n) && n >= 1 && n <= 31 ? n : null;
  }, [dayStr]);

  const monthScheduleStates = useMemo(() => {
    const applySalaryFriday = selectedOption
      ? isSalaryAutomationTag(selectedOption.tagName, selectedOption.iconId, type)
      : false;
    const previewDay = parsedDay ?? 1;
    const map = new Map<number, { date: string; isPast: boolean }>();
    for (const item of SHORT_MONTH_ITEMS) {
      const scheduled = computeScheduledAutomationDate(
        year,
        item.month,
        previewDay,
        applySalaryFriday
      );
      map.set(item.month, {
        date: scheduled,
        isPast: scheduled < todayKey,
      });
    }
    return map;
  }, [parsedDay, selectedOption, todayKey, type, year]);

  const upcomingSelectedCount = useMemo(() => {
    if (!parsedDay) return 0;
    let count = 0;
    for (const m of selectedMonths) {
      const info = monthScheduleStates.get(m);
      if (info && !info.isPast) count += 1;
    }
    return count;
  }, [monthScheduleStates, parsedDay, selectedMonths]);

  // Live Loan Math preview for Cash Loan automation
  const parsedLoanAmount = useMemo(() => {
    const val = parseNumericInput(amountStr);
    return Number.isFinite(val) && val > 0 ? val : 0;
  }, [amountStr]);

  const parsedLoanInterestPct = useMemo(() => {
    if (!loanInterestStr.trim()) return 0;
    const val = parseNumericInput(loanInterestStr);
    return Number.isFinite(val) && val >= 0 ? val : 0;
  }, [loanInterestStr]);

  const parsedLoanTerms = useMemo(() => {
    const cleaned = loanTermsStr.replace(/[^\d]/g, '');
    if (!cleaned) return 1;
    const n = parseInt(cleaned, 10);
    return Number.isInteger(n) ? Math.max(1, Math.min(60, n)) : 1;
  }, [loanTermsStr]);

  const selectedLoanCard = useMemo(
    () => (loanCardId ? creditCardMap.get(loanCardId) : undefined),
    [creditCardMap, loanCardId]
  );

  const loanSamplePreview = useMemo(() => {
    if (formMode !== 'loan' || parsedLoanAmount <= 0) return null;
    const sampleMonth =
      selectedMonths.length > 0
        ? [...selectedMonths].sort((a, b) => a - b)[0]
        : Number(todayKey.slice(5, 7)) || 1;
    const sampleDay = parsedDay ?? 15;
    const happeningDate = computeScheduledAutomationDate(year, sampleMonth, sampleDay, false);
    const schedule = computeLoanAutomationSchedule(
      selectedLoanCard,
      happeningDate,
      parsedLoanAmount,
      parsedLoanInterestPct,
      parsedLoanTerms
    );
    return {
      happeningDate,
      schedule,
    };
  }, [
    formMode,
    parsedDay,
    parsedLoanAmount,
    parsedLoanInterestPct,
    parsedLoanTerms,
    selectedLoanCard,
    selectedMonths,
    todayKey,
    year,
  ]);

  const handleSubmitForm = (e: React.FormEvent) => {
    e.preventDefault();

    const amount = parseNumericInput(amountStr);
    if (!Number.isFinite(amount) || amount <= 0) {
      setFormError('Enter an amount greater than ₱0.');
      return;
    }

    if (parsedDay === null) {
      setFormError('Enter a valid day of the month between 1 and 31.');
      return;
    }

    if (selectedMonths.length === 0) {
      setFormError('Select at least one month from Jan to Dec.');
      return;
    }

    // LOAN AUTOMATION (Cash Loan)
    if (formMode === 'loan') {
      const interestPct = loanInterestStr.trim() ? parseNumericInput(loanInterestStr) : 0;
      if (!Number.isFinite(interestPct) || interestPct < 0) {
        setFormError('Enter a valid interest percentage (0 or higher).');
        return;
      }

      const rawTerms = parseInt(loanTermsStr.replace(/[^\d]/g, ''), 10);
      if (!Number.isInteger(rawTerms) || rawTerms < 1 || rawTerms > 60) {
        setFormError('Enter valid terms between 1 and 60 months.');
        return;
      }

      const card = creditCardMap.get(loanCardId);
      if (!card) {
        setFormError(
          creditCards.length === 0
            ? 'Add a Credit Card in Finance first to schedule Cash Loan due dates.'
            : 'Select which Credit Card to use.'
        );
        return;
      }

      const depositBankId =
        loanDepositBankId && savingsApps.some((a) => a.id === loanDepositBankId)
          ? loanDepositBankId
          : undefined;

      const sortedMonths = [...selectedMonths].sort((a, b) => a - b);
      const rule: AutomationRule = {
        id: editingRule ? editingRule.id : createTransactionId(),
        type: 'inflow',
        tagName: card.name,
        iconId: 'loan',
        isLoanAutomation: true,
        loanAutomationMode: 'cash',
        loanInterestPct: Math.round(interestPct * 10000) / 10000,
        loanTerms: rawTerms,
        loanCardId: card.id,
        ...(depositBankId ? { loanDepositBankId: depositBankId } : {}),
        amount,
        dayOfMonth: parsedDay,
        year,
        months: sortedMonths,
        enabled: editingRule ? editingRule.enabled : true,
        createdAt: editingRule ? editingRule.createdAt : Date.now(),
      };

      onSaveAutomation(rule, null);
      const totalDueEntries = sortedMonths.length * rawTerms;
      setFeedbackMsg(
        editingRule
          ? `Updated ${card.name} Cash Loan automation.`
          : `Activated ${card.name} Cash Loan (${sortedMonths.length} ${
              sortedMonths.length === 1 ? 'inflow' : 'inflows'
            } + ${totalDueEntries} due ${totalDueEntries === 1 ? 'date' : 'dates'}).`
      );
      setEditingRule(null);
      setView('list');
      return;
    }

    // REGULAR INFLOW / OUTFLOW AUTOMATION
    if (!selectedOption) {
      setFormError('Select an icon tag from the carousel.');
      return;
    }

    // Resolve source linking: Apps & Friends link directly; default/category tags ensure a UserCategory
    let categoryId = selectedOption.categoryId;
    let sourceKind: TransactionSourceKind | undefined = selectedOption.sourceKind;
    let sourceId: string | undefined = selectedOption.sourceId;
    let newCategoryToCreate: UserCategory | null = null;

    if (sourceKind === 'app' || sourceKind === 'friend') {
      categoryId = undefined;
    } else {
      if (!categoryId) {
        const matchExisting = categories.find(
          (c) => c.name.trim().toLowerCase() === selectedOption.tagName.trim().toLowerCase()
        );
        if (matchExisting) {
          categoryId = matchExisting.id;
        } else {
          const createdCategory: UserCategory = {
            id: createTransactionId(),
            name: selectedOption.tagName,
            color: SKYBLUE_THEME_COLOR,
            iconId: selectedOption.iconId,
            createdAt: Date.now(),
          };
          categoryId = createdCategory.id;
          newCategoryToCreate = createdCategory;
        }
      }
      sourceKind = 'category';
      sourceId = categoryId;
    }

    const safeIconId = /^[a-zA-Z0-9_\-]{1,64}$/.test(selectedOption.iconId)
      ? selectedOption.iconId
      : 'bills';

    const rule: AutomationRule = {
      id: editingRule ? editingRule.id : createTransactionId(),
      type,
      tagName: selectedOption.tagName,
      iconId: safeIconId,
      ...(categoryId ? { categoryId } : {}),
      ...(sourceKind && sourceId ? { sourceKind, sourceId } : {}),
      amount,
      dayOfMonth: parsedDay,
      year,
      months: [...selectedMonths].sort((a, b) => a - b),
      enabled: editingRule ? editingRule.enabled : true,
      createdAt: editingRule ? editingRule.createdAt : Date.now(),
    };

    onSaveAutomation(rule, newCategoryToCreate);
    setFeedbackMsg(
      editingRule
        ? `Updated ${rule.tagName} automation.`
        : `Saved ${rule.tagName} automation (${upcomingSelectedCount} upcoming ${
            upcomingSelectedCount === 1 ? 'entry' : 'entries'
          }).`
    );
    setEditingRule(null);
    setView('list');
  };

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-900/45 backdrop-blur-[3px]"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="automation-modal-title"
        className="w-full max-w-md rounded-2xl bg-white/95 backdrop-blur-xl border border-slate-200/90 shadow-[0_24px_60px_rgba(15,23,42,0.22)] overflow-hidden flex flex-col max-h-[90dvh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="px-4 py-3.5 border-b border-slate-100 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            {view === 'form' && (
              <button
                type="button"
                onClick={() => {
                  setView('list');
                  setEditingRule(null);
                  setFormError(null);
                }}
                aria-label="Back to saved automations"
                className="w-8 h-8 rounded-lg text-slate-500 hover:text-slate-700 hover:bg-slate-100 flex items-center justify-center transition-colors cursor-pointer shrink-0"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
            )}
            <div
              className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 transition-colors ${
                isMasterEnabled
                  ? 'bg-[#E0F4FF] text-[#0284C7]'
                  : 'bg-slate-100 text-slate-400'
              }`}
            >
              <Repeat className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2
                id="automation-modal-title"
                className="text-sm font-bold text-slate-800 truncate leading-tight"
              >
                {view === 'list'
                  ? 'Automation'
                  : editingRule
                    ? 'Edit Automation'
                    : 'New Automation'}
              </h2>
              <p className="text-[11px] text-slate-500 truncate">
                {view === 'list'
                  ? automations.length === 0
                    ? isMasterEnabled
                      ? 'Recurring Cashflow schedules'
                      : 'Automations switched off'
                    : isMasterEnabled
                      ? activeRuleCount === automations.length
                        ? 'Recurring Cashflow schedules'
                        : `${activeRuleCount} of ${automations.length} active`
                      : 'All automations turned off'
                  : formMode === 'loan'
                    ? 'Schedule recurring Cash Loan & due dates'
                    : 'Schedule recurring Inflow, Outflow, or Loan'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {view === 'list' && (
              <>
                <button
                  type="button"
                  role="switch"
                  aria-checked={isMasterEnabled}
                  aria-label={
                    isMasterEnabled
                      ? 'Turn off all automations'
                      : 'Turn on all automations'
                  }
                  title={isMasterEnabled ? 'Turn off all automations' : 'Activate all automations'}
                  onClick={() => {
                    const nextEnabled = !isMasterEnabled;
                    onToggleAllAutomations(nextEnabled);
                    setFeedbackMsg(
                      nextEnabled
                        ? 'All automations activated.'
                        : 'All automations turned off.'
                    );
                  }}
                  className="group min-h-[36px] inline-flex items-center justify-center shrink-0 cursor-pointer focus-visible:outline-none mr-1"
                >
                  <span
                    aria-hidden="true"
                    className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors duration-200 group-focus-visible:ring-2 group-focus-visible:ring-[#31b5ff]/50 group-focus-visible:ring-offset-2 ${
                      isMasterEnabled ? 'bg-[#31b5ff]' : 'bg-slate-200'
                    }`}
                  >
                    <span
                      className={`inline-block h-4.5 w-4.5 rounded-full bg-white shadow-sm transition-transform duration-200 ${
                        isMasterEnabled ? 'translate-x-[22px]' : 'translate-x-[3px]'
                      }`}
                    />
                  </span>
                </button>

                <button
                  type="button"
                  onClick={openAddForm}
                  className="h-8 px-2.5 rounded-lg bg-[#31b5ff] hover:bg-[#18A4F5] text-white text-xs font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add</span>
                </button>
              </>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Automation window"
              className="w-8 h-8 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 flex items-center justify-center transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="overflow-y-auto overscroll-contain p-4">
          {/* SAVED RULES LIST VIEW */}
          {view === 'list' && (
            <div className="space-y-3">
              {!isMasterEnabled && automations.length > 0 && (
                <div
                  role="status"
                  className="flex items-start gap-2 text-xs text-slate-600 bg-slate-50 border border-slate-200/80 rounded-xl px-3 py-2"
                >
                  <LightbulbOff className="w-3.5 h-3.5 shrink-0 text-slate-400 mt-0.5" />
                  <span className="leading-snug">
                    All automations are turned off. Flip the light switch{' '}
                    <strong className="font-semibold text-slate-700">ON</strong> to activate all, or press{' '}
                    <strong className="font-semibold text-slate-700">Play</strong> on an individual rule.
                  </span>
                </div>
              )}

              {feedbackMsg && (
                <div
                  role="status"
                  className="flex items-center gap-2 text-xs font-medium text-[#0369A1] bg-[#E0F4FF]/70 border border-[#31b5ff]/30 rounded-xl px-3 py-2"
                >
                  <Check className="w-3.5 h-3.5 shrink-0 text-[#0284C7]" />
                  <span className="truncate">{feedbackMsg}</span>
                </div>
              )}

              {automations.length === 0 ? (
                <div className="py-8 px-4 text-center space-y-3">
                  <div className="w-12 h-12 mx-auto rounded-2xl bg-[#E0F4FF]/80 text-[#0284C7] flex items-center justify-center">
                    <Repeat className="w-6 h-6" />
                  </div>
                  <div className="space-y-1">
                    <p className="text-sm font-semibold text-slate-700">
                      No recurring automations yet
                    </p>
                    <p className="text-xs text-slate-500 max-w-xs mx-auto leading-relaxed">
                      Automate recurring bills, allowances, or payroll inflows across chosen months
                      and keep Payment Priority updated automatically.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={openAddForm}
                    className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 min-h-[40px] rounded-xl bg-[#31b5ff] hover:bg-[#18A4F5] text-white text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <Plus className="w-4 h-4" />
                    <span>New Automation</span>
                  </button>
                </div>
              ) : (
                <div className="divide-y divide-slate-100">
                  {automations.map((rule) => {
                    const isLoanRule = Boolean(rule.isLoanAutomation);
                    const isInflow = rule.type === 'inflow';
                    const loanCard =
                      isLoanRule && rule.loanCardId ? creditCardMap.get(rule.loanCardId) : undefined;
                    const linkedApp =
                      !isLoanRule && rule.sourceKind === 'app' && rule.sourceId
                        ? appMap.get(rule.sourceId)
                        : undefined;
                    const linkedFriend =
                      !isLoanRule && rule.sourceKind === 'friend' && rule.sourceId
                        ? friendMap.get(rule.sourceId)
                        : undefined;
                    const isDefaultRuleIcon =
                      !isLoanRule &&
                      isDefaultAutomationTag(rule.tagName, rule.iconId, rule.sourceKind);
                    const matchedIcon =
                      !isLoanRule
                        ? getEssentialById(rule.iconId) ?? matchEssentialByName(rule.tagName)
                        : undefined;
                    const loanTermsCount = Math.max(1, Math.round(rule.loanTerms ?? 1));
                    const loanPct = Math.max(0, Number(rule.loanInterestPct) || 0);
                    return (
                      <div
                        key={rule.id}
                        className={`py-2.5 first:pt-0 last:pb-0 flex items-center justify-between gap-2.5 transition-opacity ${
                          rule.enabled ? 'opacity-100' : 'opacity-55'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          {isLoanRule ? (
                            loanCard ? (
                              <span className="w-9 h-9 rounded-xl bg-violet-50 border border-violet-200/80 flex items-center justify-center shrink-0">
                                <MiniCardArtwork presetId={loanCard.presetId} className="w-7 h-5" />
                              </span>
                            ) : (
                              <span className="w-9 h-9 rounded-full bg-violet-600 text-white flex items-center justify-center shrink-0 shadow-xs">
                                <Landmark className="w-4 h-4" />
                              </span>
                            )
                          ) : linkedApp ? (
                            <UserAppLogo
                              app={linkedApp}
                              sizeClass="w-9 h-9 rounded-full"
                              textClass="text-[10px] font-bold"
                            />
                          ) : linkedFriend ? (
                            <FunnyHumanAvatar
                              logoId={linkedFriend.logoId}
                              className="w-9 h-9 shrink-0"
                            />
                          ) : (
                            <span
                              className={`w-9 h-9 rounded-full text-white flex items-center justify-center shrink-0 shadow-xs ${
                                isDefaultRuleIcon ? 'bg-[#ff0000]' : 'bg-[#31b5ff]'
                              }`}
                            >
                              {matchedIcon ? (
                                <CategoryLogoGlyph
                                  iconId={matchedIcon.id}
                                  categoryName={rule.tagName}
                                  className="w-4 h-4 text-white"
                                />
                              ) : (
                                <span className="text-[11px] font-bold">
                                  {rule.tagName.slice(0, 2).toUpperCase()}
                                </span>
                              )}
                            </span>
                          )}

                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <span className="text-xs font-semibold text-slate-800 truncate">
                                {isLoanRule ? loanCard?.name ?? rule.tagName : rule.tagName}
                              </span>
                              {!rule.enabled && (
                                <span className="text-[10px] font-medium text-slate-400 shrink-0">
                                  · Paused
                                </span>
                              )}
                            </div>
                            <div className="flex items-center gap-1.5 text-[11px] text-slate-500 mt-0.5 flex-wrap">
                              {isLoanRule ? (
                                <>
                                  <span className="font-semibold text-violet-700">Cash Loan</span>
                                  <span aria-hidden="true">·</span>
                                  <span className="tabular-nums">
                                    {loanTermsCount} {loanTermsCount === 1 ? 'term' : 'terms'}
                                  </span>
                                  {loanPct > 0 && (
                                    <>
                                      <span aria-hidden="true">·</span>
                                      <span className="tabular-nums">+{loanPct}%</span>
                                    </>
                                  )}
                                </>
                              ) : (
                                <span
                                  className={`font-semibold ${
                                    isInflow ? 'text-emerald-600' : 'text-rose-600'
                                  }`}
                                >
                                  {isInflow ? 'Inflow' : 'Outflow'}
                                </span>
                              )}
                              <span aria-hidden="true">·</span>
                              <span className="tabular-nums">
                                Every {formatOrdinalDay(rule.dayOfMonth)}
                              </span>
                              <span aria-hidden="true">·</span>
                              <span className="tabular-nums">{rule.year}</span>
                              <span aria-hidden="true">·</span>
                              <span className="truncate">{formatRuleMonthsSummary(rule.months)}</span>
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          <span
                            className={`text-xs font-bold tabular-nums mr-1 whitespace-nowrap ${
                              isLoanRule
                                ? 'text-violet-700'
                                : isInflow
                                  ? 'text-emerald-600'
                                  : 'text-slate-700'
                            }`}
                          >
                            {isLoanRule || isInflow ? '+' : '-'}
                            {formatPeso(rule.amount)}
                          </span>

                          <button
                            type="button"
                            onClick={() => {
                              const willEnable = !rule.enabled;
                              onToggleAutomation(rule.id);
                              if (isLoanRule) {
                                setFeedbackMsg(
                                  willEnable
                                    ? `Activated ${loanCard?.name ?? rule.tagName} Cash Loan in Cashflow.`
                                    : `Paused ${loanCard?.name ?? rule.tagName} Cash Loan — deactivated in Cashflow.`
                                );
                              }
                            }}
                            aria-label={rule.enabled ? `Pause ${rule.tagName}` : `Activate ${rule.tagName}`}
                            title={
                              rule.enabled
                                ? isLoanRule
                                  ? 'Pause & deactivate in Cashflow'
                                  : 'Pause rule'
                                : isLoanRule
                                  ? 'Play & activate in Cashflow'
                                  : 'Resume rule'
                            }
                            className={`w-7 h-7 rounded-lg flex items-center justify-center transition-colors cursor-pointer ${
                              rule.enabled
                                ? 'text-slate-400 hover:text-amber-600 hover:bg-amber-50'
                                : 'text-emerald-600 hover:text-emerald-700 hover:bg-emerald-50'
                            }`}
                          >
                            {rule.enabled ? (
                              <Pause className="w-3.5 h-3.5" />
                            ) : (
                              <Play className="w-3.5 h-3.5" />
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditForm(rule)}
                            aria-label={`Edit ${rule.tagName}`}
                            title="Edit rule"
                            className="w-7 h-7 rounded-lg text-slate-400 hover:text-[#0284C7] hover:bg-[#E0F4FF]/70 flex items-center justify-center transition-colors cursor-pointer"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setPendingDeleteRule(rule)}
                            aria-label={`Delete ${rule.tagName}`}
                            title="Delete rule"
                            className="w-7 h-7 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 flex items-center justify-center transition-colors cursor-pointer"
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
          )}

          {/* ADD / EDIT RULE FORM VIEW */}
          {view === 'form' && (
            <form onSubmit={handleSubmitForm} className="space-y-3.5">
              {/* 1. Compact Segmented Type Toggle (Inflow vs Outflow vs Loan) */}
              <div
                role="radiogroup"
                aria-label="Automation type"
                className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-slate-100 border border-slate-200/70"
              >
                <button
                  type="button"
                  role="radio"
                  aria-checked={formMode === 'inflow'}
                  onClick={() => handleSwitchMode('inflow')}
                  className={`h-9 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-all cursor-pointer whitespace-nowrap ${
                    formMode === 'inflow'
                      ? 'bg-white text-emerald-700 shadow-xs ring-1 ring-emerald-200'
                      : 'text-slate-500 hover:text-slate-700'
                  }`}
                >
                  <ArrowDownLeft className="w-3.5 h-3.5 shrink-0" />
                  <span>Inflow</span>
                </button>
                <button
                  type="button"
                  role="radio"
                  aria-checked={formMode === 'outflow'}
                  onClick={() => handleSwitchMode('outflow')}
                  className={`h-9 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-all cursor-pointer whitespace-nowrap ${
                    formMode === 'outflow'
                      ? 'bg-white text-rose-600 shadow-xs ring-1 ring-rose-200'
                      : 'text-slate-500 hover:text-slate-700'
                  }`}
                >
                  <ArrowUpRight className="w-3.5 h-3.5 shrink-0" />
                  <span>Outflow</span>
                </button>
                <button
                  type="button"
                  role="radio"
                  aria-checked={formMode === 'loan'}
                  onClick={() => handleSwitchMode('loan')}
                  className={`h-9 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-all cursor-pointer whitespace-nowrap ${
                    formMode === 'loan'
                      ? 'bg-white text-violet-700 shadow-xs ring-1 ring-violet-200'
                      : 'text-slate-500 hover:text-slate-700'
                  }`}
                >
                  <Landmark className="w-3.5 h-3.5 shrink-0" />
                  <span>Loan</span>
                </button>
              </div>

              {/* 2A. LOAN AUTOMATION FIELDS (Cash Loan only; Credit unavailable for now) */}
              {formMode === 'loan' ? (
                <div className="space-y-3">
                  {/* Loan Mode Selector: Cash Loan (Available) vs Credit (Disabled) */}
                  <div className="space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-slate-600">Loan Type</span>
                      <span className="text-[11px] text-slate-400">Cash Loan only for now</span>
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        aria-pressed={true}
                        className="h-9 px-3 rounded-xl bg-violet-50 border border-violet-300 text-violet-800 text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-default whitespace-nowrap"
                      >
                        <Check className="w-3.5 h-3.5 text-violet-600 shrink-0" />
                        <span>Cash Loan</span>
                      </button>
                      <button
                        type="button"
                        disabled
                        aria-disabled="true"
                        title="Credit automation is not available yet — use Cash Loan"
                        className="h-9 px-3 rounded-xl bg-slate-100/80 border border-slate-200/80 text-slate-400 text-xs font-medium inline-flex items-center justify-center gap-1.5 cursor-not-allowed opacity-70 whitespace-nowrap"
                      >
                        <Lock className="w-3 h-3 shrink-0" />
                        <span>Credit</span>
                        <span className="text-[10px] text-slate-400 font-normal">· Unavailable</span>
                      </button>
                    </div>
                  </div>

                  {/* Amount, Interest %, and Terms */}
                  <div className="grid grid-cols-[1.35fr_0.9fr_0.75fr] gap-2">
                    <div>
                      <label
                        htmlFor="loan-auto-amount"
                        className="block text-xs font-semibold text-slate-600 mb-1"
                      >
                        Amount
                      </label>
                      <div className="relative">
                        <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-400">
                          ₱
                        </span>
                        <input
                          id="loan-auto-amount"
                          type="text"
                          inputMode="decimal"
                          value={amountStr}
                          onChange={(e) => {
                            setAmountStr(e.target.value);
                            setFormError(null);
                          }}
                          placeholder="0.00"
                          className="w-full h-10 pl-6 pr-2.5 rounded-xl bg-slate-50 border border-slate-200 text-sm font-semibold text-slate-800 tabular-nums placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-violet-400"
                        />
                      </div>
                    </div>

                    <div>
                      <label
                        htmlFor="loan-auto-interest"
                        className="block text-xs font-semibold text-slate-600 mb-1"
                      >
                        Interest %
                      </label>
                      <div className="relative">
                        <input
                          id="loan-auto-interest"
                          type="text"
                          inputMode="decimal"
                          value={loanInterestStr}
                          onChange={(e) => {
                            setLoanInterestStr(e.target.value);
                            setFormError(null);
                          }}
                          placeholder="0"
                          className="w-full h-10 pl-2.5 pr-6 rounded-xl bg-slate-50 border border-slate-200 text-sm font-semibold text-slate-800 tabular-nums placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-violet-400"
                        />
                        <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-xs font-semibold text-slate-400">
                          %
                        </span>
                      </div>
                    </div>

                    <div>
                      <label
                        htmlFor="loan-auto-terms"
                        className="block text-xs font-semibold text-slate-600 mb-1"
                      >
                        Terms
                      </label>
                      <input
                        id="loan-auto-terms"
                        type="text"
                        inputMode="numeric"
                        maxLength={2}
                        value={loanTermsStr}
                        onChange={(e) => {
                          const digits = e.target.value.replace(/[^\d]/g, '').slice(0, 2);
                          setLoanTermsStr(digits);
                          setFormError(null);
                        }}
                        placeholder="1"
                        className="w-full h-10 px-2.5 rounded-xl bg-slate-50 border border-slate-200 text-sm font-semibold text-slate-800 text-center tabular-nums placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-violet-400"
                      />
                    </div>
                  </div>

                  {/* Live Loan Math Summary */}
                  {loanSamplePreview && (
                    <div className="rounded-xl bg-violet-50/60 border border-violet-200/70 px-3 py-2 space-y-1">
                      <div className="flex items-center justify-between gap-2 text-[11px] flex-wrap">
                        <span className="text-slate-600">
                          Inflow{' '}
                          <strong className="font-mono font-semibold text-emerald-700 tabular-nums">
                            +{formatPeso(loanSamplePreview.schedule.totalPrincipal)}
                          </strong>
                        </span>
                        <span className="text-slate-600">
                          Due/mo{' '}
                          <strong className="font-mono font-semibold text-violet-800 tabular-nums">
                            -{formatPeso(loanSamplePreview.schedule.items[0]?.dueAmount ?? 0)}
                          </strong>
                          {loanSamplePreview.schedule.terms > 1 && (
                            <span className="text-slate-500 tabular-nums">
                              {' '}
                              ×{loanSamplePreview.schedule.terms}
                            </span>
                          )}
                        </span>
                        <span className="text-slate-600">
                          Total{' '}
                          <strong className="font-mono font-semibold text-slate-800 tabular-nums">
                            {formatPeso(loanSamplePreview.schedule.totalPayable)}
                          </strong>
                        </span>
                      </div>
                      {parsedDay !== null && loanSamplePreview.schedule.items.length > 0 && (
                        <p className="text-[11px] text-violet-700/90 tabular-nums">
                          Sample cycle: {formatShortDate(loanSamplePreview.happeningDate)} inflow →{' '}
                          Due {formatShortDate(loanSamplePreview.schedule.items[0].dueDate)}
                          {loanSamplePreview.schedule.items.length > 1
                            ? ` to ${formatShortDate(
                                loanSamplePreview.schedule.items[
                                  loanSamplePreview.schedule.items.length - 1
                                ].dueDate
                              )}`
                            : ''}
                        </p>
                      )}
                    </div>
                  )}

                  {/* Card to Use Selector */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-slate-600">Card to Use</span>
                      {selectedLoanCard && (
                        <span className="text-[11px] text-slate-500 tabular-nums">
                          {formatCardDueScheduleLabel(selectedLoanCard)}
                        </span>
                      )}
                    </div>
                    {creditCards.length === 0 ? (
                      <div className="rounded-xl bg-slate-50 border border-slate-200/80 px-3 py-2.5 flex items-center gap-2 text-xs text-slate-500">
                        <CreditCard className="w-4 h-4 text-slate-400 shrink-0" />
                        <span>
                          No credit cards yet. Add a Credit Card in Finance to assign due dates.
                        </span>
                      </div>
                    ) : (
                      <div className="grid grid-cols-2 gap-1.5 max-h-32 overflow-y-auto pr-0.5">
                        {creditCards.map((card) => {
                          const active = loanCardId === card.id;
                          return (
                            <button
                              key={card.id}
                              type="button"
                              onClick={() => {
                                recordRecentUse('card', card.id);
                                setLoanCardId(card.id);
                                if (!editingRule) {
                                  setLoanInterestStr(
                                    card.defaultMonthlyInterestPct &&
                                      card.defaultMonthlyInterestPct > 0
                                      ? String(card.defaultMonthlyInterestPct)
                                      : ''
                                  );
                                }
                                setFormError(null);
                              }}
                              className={`flex items-center gap-2 p-2 rounded-xl border text-left transition-all cursor-pointer min-w-0 ${
                                active
                                  ? 'bg-violet-50/80 border-violet-400 text-slate-900'
                                  : 'bg-white border-slate-200/80 hover:border-violet-300 text-slate-700'
                              }`}
                            >
                              <MiniCardArtwork presetId={card.presetId} className="w-8 h-5" />
                              <div className="min-w-0 flex-1">
                                <p className="text-xs font-semibold truncate leading-tight">
                                  {card.name}
                                </p>
                                <p className="text-[10px] text-slate-500 tabular-nums leading-tight mt-0.5">
                                  {formatCardDueScheduleLabel(card)}
                                </p>
                              </div>
                              {active && (
                                <Check className="w-3.5 h-3.5 text-violet-600 shrink-0" />
                              )}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* Happening Day of the Month (1–31) & Optional Deposit Bank */}
                  <div className="grid grid-cols-[126px_1fr] gap-2.5">
                    <div>
                      <label
                        htmlFor="loan-auto-day"
                        className="block text-xs font-semibold text-slate-600 mb-1"
                      >
                        Happening Day
                      </label>
                      <input
                        id="loan-auto-day"
                        type="text"
                        inputMode="numeric"
                        maxLength={2}
                        value={dayStr}
                        onChange={(e) => {
                          const digits = e.target.value.replace(/[^\d]/g, '').slice(0, 2);
                          setDayStr(digits);
                          setFormError(null);
                        }}
                        placeholder="1–31"
                        className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 text-sm font-semibold text-slate-800 text-center tabular-nums placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-violet-400"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="loan-auto-bank"
                        className="block text-xs font-semibold text-slate-600 mb-1"
                      >
                        Store Cash In
                      </label>
                      <select
                        id="loan-auto-bank"
                        value={loanDepositBankId}
                        onChange={(e) => {
                          setLoanDepositBankId(e.target.value);
                          if (e.target.value) recordRecentUse('app', e.target.value);
                        }}
                        className="w-full h-10 px-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs font-semibold text-slate-700 focus:outline-none focus:bg-white focus:border-violet-400"
                      >
                        <option value="">Cashflow (Main)</option>
                        {savingsApps.map((bank) => (
                          <option key={bank.id} value={bank.id}>
                            {bank.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                </div>
              ) : (
                <>
              {/* 2B. Compact Floating Glassmorphic Icon & Tag Carousel (Strictly Inside Modal) */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-600">Tag Icon</span>
                  {selectedOption && (
                    <span
                      className={`text-[11px] font-medium truncate max-w-[180px] ${
                        selectedOption.isDefault ? 'text-[#ff0000]' : 'text-[#0284C7]'
                      }`}
                    >
                      {selectedOption.tagName}
                    </span>
                  )}
                </div>

                <div className="relative rounded-2xl bg-gradient-to-b from-slate-50/70 via-white/80 to-slate-50/80 backdrop-blur-md border border-slate-200/80 shadow-[inset_0_1px_0_rgba(255,255,255,0.9)] overflow-hidden">
                  {/* Soft Left & Right Edge-Fade Masks */}
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-y-0 left-0 w-6 bg-gradient-to-r from-white/95 via-white/55 to-transparent z-10"
                  />
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-y-0 right-0 w-6 bg-gradient-to-l from-white/95 via-white/55 to-transparent z-10"
                  />

                  <div
                    ref={carouselRef}
                    className="flex items-start gap-2.5 overflow-x-auto px-4 py-2.5 scroll-smooth [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
                  >
                    {carouselOptions.map((opt) => {
                      const isSelected = selectedOption?.key === opt.key;
                      const isDefaultOpt = Boolean(opt.isDefault);
                      const matched =
                        getEssentialById(opt.iconId) ?? matchEssentialByName(opt.tagName);

                      return (
                        <button
                          key={opt.key}
                          type="button"
                          onClick={() => {
                            setSelectedTagKey(opt.key);
                            setFormError(null);
                          }}
                          className="group flex flex-col items-center gap-1 w-14 shrink-0 cursor-pointer focus:outline-none"
                        >
                          {opt.app ? (
                            <span
                              className={`w-10 h-10 rounded-full flex items-center justify-center transition-all duration-150 ${
                                isSelected
                                  ? 'scale-105 ring-2 ring-[#31b5ff] ring-offset-2 shadow-[0_6px_14px_rgba(49,181,255,0.28)]'
                                  : 'opacity-90 group-hover:scale-105 group-hover:opacity-100'
                              }`}
                            >
                              <UserAppLogo
                                app={opt.app}
                                sizeClass="w-10 h-10 rounded-full"
                                textClass="text-[11px] font-bold"
                              />
                            </span>
                          ) : opt.friend ? (
                            <span
                              className={`w-10 h-10 rounded-full flex items-center justify-center transition-all duration-150 ${
                                isSelected
                                  ? 'scale-105 ring-2 ring-[#31b5ff] ring-offset-2 shadow-[0_6px_14px_rgba(49,181,255,0.28)]'
                                  : 'opacity-90 group-hover:scale-105 group-hover:opacity-100'
                              }`}
                            >
                              <FunnyHumanAvatar
                                logoId={opt.friend.logoId}
                                className="w-10 h-10 shrink-0"
                              />
                            </span>
                          ) : (
                            <span
                              className={`w-10 h-10 rounded-full flex items-center justify-center transition-all duration-150 ${
                                isDefaultOpt
                                  ? isSelected
                                    ? 'bg-[#ff0000] text-white scale-105 ring-2 ring-[#ff0000] ring-offset-2 shadow-[0_6px_14px_rgba(255,0,0,0.34)]'
                                    : 'bg-white/95 text-[#ff0000] border border-red-200/80 shadow-2xs group-hover:scale-105 group-hover:border-[#ff0000]/60'
                                  : isSelected
                                    ? 'bg-[#31b5ff] text-white scale-105 ring-2 ring-[#31b5ff] ring-offset-2 shadow-[0_6px_14px_rgba(49,181,255,0.34)]'
                                    : 'bg-white/90 text-[#0284C7] border border-slate-200/80 shadow-2xs group-hover:scale-105 group-hover:border-[#31b5ff]/50'
                              }`}
                            >
                              {matched ? (
                                <CategoryLogoGlyph
                                  iconId={matched.id}
                                  categoryName={opt.tagName}
                                  className="w-4 h-4"
                                />
                              ) : (
                                <span className="text-[11px] font-bold">
                                  {opt.tagName.slice(0, 2).toUpperCase()}
                                </span>
                              )}
                            </span>
                          )}
                          <span
                            className={`text-[10px] leading-tight text-center truncate w-full transition-colors ${
                              isSelected
                                ? isDefaultOpt
                                  ? 'font-bold text-[#ff0000]'
                                  : 'font-bold text-[#0369A1]'
                                : 'font-medium text-slate-500 group-hover:text-slate-700'
                            }`}
                          >
                            {opt.tagName}
                          </span>
                        </button>
                      );
                    })}

                    {/* Compact "+" Floating Action to Pick from Apps/Categories/Friends or Create Tag */}
                    <button
                      type="button"
                      onClick={() => {
                        setAddingTag((prev) => !prev);
                        setTagSearch('');
                        setNewTagError(null);
                      }}
                      className="group flex flex-col items-center gap-1 w-14 shrink-0 cursor-pointer focus:outline-none"
                    >
                      <span
                        className={`w-10 h-10 rounded-full flex items-center justify-center border border-dashed transition-all duration-150 ${
                          addingTag
                            ? 'bg-red-50 border-[#ff0000] text-[#ff0000] scale-105'
                            : 'bg-white/80 border-slate-300 text-slate-500 group-hover:border-[#ff0000] group-hover:text-[#ff0000] group-hover:scale-105'
                        }`}
                      >
                        <Plus className="w-4 h-4" />
                      </span>
                      <span className="text-[10px] leading-tight font-medium text-slate-500 group-hover:text-[#ff0000] truncate w-full text-center">
                        Add Tag
                      </span>
                    </button>
                  </div>
                </div>

                {/* Inline Unified Tag Picker (Apps, Categories, Friends, or New Tag) */}
                {addingTag && (
                  <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-2.5 space-y-2.5">
                    <div className="flex items-center justify-between gap-1.5">
                      <div className="grid grid-cols-4 gap-1 p-0.5 rounded-lg bg-slate-200/60 flex-1">
                        {(
                          [
                            { id: 'apps', label: 'Apps', Icon: AppWindow },
                            { id: 'categories', label: 'Category', Icon: Tag },
                            { id: 'friends', label: 'Friends', Icon: Users },
                            { id: 'new', label: 'New', Icon: Plus },
                          ] as const
                        ).map(({ id, label, Icon }) => {
                          const active = addTagTab === id;
                          return (
                            <button
                              key={id}
                              type="button"
                              onClick={() => {
                                setAddTagTab(id);
                                setTagSearch('');
                                setNewTagError(null);
                              }}
                              className={`h-7 px-1.5 rounded-md text-[11px] font-semibold inline-flex items-center justify-center gap-1 transition-all cursor-pointer whitespace-nowrap ${
                                active
                                  ? 'bg-white text-slate-800 shadow-2xs'
                                  : 'text-slate-500 hover:text-slate-700'
                              }`}
                            >
                              <Icon className="w-3 h-3 shrink-0" />
                              <span className="truncate">{label}</span>
                            </button>
                          );
                        })}
                      </div>

                      <button
                        type="button"
                        onClick={() => {
                          setAddingTag(false);
                          setTagSearch('');
                          setNewTagError(null);
                        }}
                        aria-label="Close tag picker"
                        className="w-7 h-7 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-200/70 flex items-center justify-center cursor-pointer shrink-0"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    {/* Search filter for existing tag tabs */}
                    {addTagTab !== 'new' &&
                      ((addTagTab === 'apps' && apps.length > 4) ||
                        (addTagTab === 'categories' && categories.length > 4) ||
                        (addTagTab === 'friends' && friends.length > 4)) && (
                        <div className="relative">
                          <Search className="pointer-events-none w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                          <input
                            type="text"
                            value={tagSearch}
                            onChange={(e) => setTagSearch(e.target.value)}
                            placeholder={`Search ${addTagTab}...`}
                            className="w-full h-8 pl-8 pr-2.5 rounded-lg bg-white border border-slate-200 text-xs text-slate-700 placeholder:text-slate-400 focus:outline-none focus:border-[#31b5ff]"
                          />
                        </div>
                      )}

                    {/* Apps Tab */}
                    {addTagTab === 'apps' && (
                      <div className="max-h-40 overflow-y-auto pr-0.5">
                        {filteredApps.length === 0 ? (
                          <div className="py-4 text-center space-y-1.5">
                            <p className="text-[11px] text-slate-500">
                              {apps.length === 0
                                ? 'No saved apps yet.'
                                : 'No matching apps found.'}
                            </p>
                            <button
                              type="button"
                              onClick={() => setAddTagTab('new')}
                              className="text-[11px] font-semibold text-[#0284C7] hover:underline cursor-pointer"
                            >
                              Create a custom tag instead
                            </button>
                          </div>
                        ) : (
                          <div className="grid grid-cols-2 gap-1.5">
                            {filteredApps.map((app) => {
                              const isPicked = selectedOption?.key === `app-${app.id}`;
                              return (
                                <button
                                  key={app.id}
                                  type="button"
                                  onClick={() => handleSelectExistingTag('app', app.id)}
                                  className={`flex items-center gap-2 p-1.5 rounded-lg border text-left transition-all cursor-pointer min-w-0 ${
                                    isPicked
                                      ? 'bg-[#E0F4FF]/70 border-[#31b5ff] text-slate-900'
                                      : 'bg-white border-slate-200/80 hover:border-[#31b5ff]/60 text-slate-700'
                                  }`}
                                >
                                  <UserAppLogo
                                    app={app}
                                    sizeClass="w-7 h-7 rounded-lg"
                                    textClass="text-[10px] font-bold"
                                  />
                                  <div className="min-w-0 flex-1">
                                    <p className="text-xs font-semibold truncate leading-tight">
                                      {app.name}
                                    </p>
                                    <p className="text-[10px] text-slate-400 capitalize leading-tight">
                                      {app.kind}
                                    </p>
                                  </div>
                                  {isPicked && (
                                    <Check className="w-3.5 h-3.5 text-[#0284C7] shrink-0" />
                                  )}
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    )}

                    {/* Categories Tab */}
                    {addTagTab === 'categories' && (
                      <div className="max-h-40 overflow-y-auto pr-0.5">
                        {filteredCategories.length === 0 ? (
                          <div className="py-4 text-center space-y-1.5">
                            <p className="text-[11px] text-slate-500">
                              {categories.length === 0
                                ? 'No saved categories yet.'
                                : 'No matching categories found.'}
                            </p>
                            <button
                              type="button"
                              onClick={() => setAddTagTab('new')}
                              className="text-[11px] font-semibold text-[#0284C7] hover:underline cursor-pointer"
                            >
                              Create a new category tag
                            </button>
                          </div>
                        ) : (
                          <div className="grid grid-cols-2 gap-1.5">
                            {filteredCategories.map((cat) => {
                              const isPicked = selectedOption?.key === `cat-${cat.id}`;
                              const isDefaultCat = isDefaultAutomationTag(
                                cat.name,
                                cat.iconId,
                                'category'
                              );
                              const matched =
                                getEssentialById(cat.iconId) ?? matchEssentialByName(cat.name);
                              return (
                                <button
                                  key={cat.id}
                                  type="button"
                                  onClick={() => handleSelectExistingTag('category', cat.id)}
                                  className={`flex items-center gap-2 p-1.5 rounded-lg border text-left transition-all cursor-pointer min-w-0 ${
                                    isPicked
                                      ? isDefaultCat
                                        ? 'bg-red-50/80 border-[#ff0000] text-slate-900'
                                        : 'bg-[#E0F4FF]/70 border-[#31b5ff] text-slate-900'
                                      : 'bg-white border-slate-200/80 hover:border-slate-300 text-slate-700'
                                  }`}
                                >
                                  <span
                                    className={`w-7 h-7 rounded-lg text-white flex items-center justify-center shrink-0 ${
                                      isDefaultCat ? 'bg-[#ff0000]' : 'bg-[#31b5ff]'
                                    }`}
                                  >
                                    {matched ? (
                                      <CategoryLogoGlyph
                                        iconId={matched.id}
                                        categoryName={cat.name}
                                        className="w-3.5 h-3.5 text-white"
                                      />
                                    ) : (
                                      <span className="text-[10px] font-bold">
                                        {cat.name.slice(0, 2).toUpperCase()}
                                      </span>
                                    )}
                                  </span>
                                  <span className="text-xs font-semibold truncate flex-1">
                                    {cat.name}
                                  </span>
                                  {isPicked && (
                                    <Check
                                      className={`w-3.5 h-3.5 shrink-0 ${
                                        isDefaultCat ? 'text-[#ff0000]' : 'text-[#0284C7]'
                                      }`}
                                    />
                                  )}
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    )}

                    {/* Friends Tab */}
                    {addTagTab === 'friends' && (
                      <div className="max-h-40 overflow-y-auto pr-0.5">
                        {filteredFriends.length === 0 ? (
                          <div className="py-4 text-center space-y-1.5">
                            <p className="text-[11px] text-slate-500">
                              {friends.length === 0
                                ? 'No saved friends yet.'
                                : 'No matching friends found.'}
                            </p>
                            <button
                              type="button"
                              onClick={() => setAddTagTab('new')}
                              className="text-[11px] font-semibold text-[#0284C7] hover:underline cursor-pointer"
                            >
                              Create a custom tag instead
                            </button>
                          </div>
                        ) : (
                          <div className="grid grid-cols-2 gap-1.5">
                            {filteredFriends.map((friend) => {
                              const isPicked = selectedOption?.key === `friend-${friend.id}`;
                              return (
                                <button
                                  key={friend.id}
                                  type="button"
                                  onClick={() => handleSelectExistingTag('friend', friend.id)}
                                  className={`flex items-center gap-2 p-1.5 rounded-lg border text-left transition-all cursor-pointer min-w-0 ${
                                    isPicked
                                      ? 'bg-[#E0F4FF]/70 border-[#31b5ff] text-slate-900'
                                      : 'bg-white border-slate-200/80 hover:border-[#31b5ff]/60 text-slate-700'
                                  }`}
                                >
                                  <FunnyHumanAvatar
                                    logoId={friend.logoId}
                                    className="w-7 h-7 shrink-0"
                                  />
                                  <span className="text-xs font-semibold truncate flex-1">
                                    {friend.name}
                                  </span>
                                  {isPicked && (
                                    <Check className="w-3.5 h-3.5 text-[#0284C7] shrink-0" />
                                  )}
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    )}

                    {/* New Tag Creator Tab */}
                    {addTagTab === 'new' && (
                      <div className="space-y-2">
                        <div className="flex items-center gap-2">
                          <input
                            type="text"
                            value={newTagName}
                            onChange={(e) => {
                              setNewTagName(e.target.value);
                              setNewTagError(null);
                            }}
                            placeholder="New tag name (e.g. Internet)"
                            maxLength={100}
                            className="flex-1 h-8 px-2.5 rounded-lg bg-white border border-slate-200 text-xs text-slate-700 placeholder:text-slate-400 focus:outline-none focus:border-[#31b5ff]"
                          />
                          <button
                            type="button"
                            onClick={handleCreateInlineTag}
                            className="h-8 px-3 rounded-lg bg-[#31b5ff] hover:bg-[#18A4F5] text-white text-xs font-semibold transition-colors cursor-pointer shrink-0 whitespace-nowrap"
                          >
                            Add
                          </button>
                        </div>
                        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                          {ESSENTIAL_CATEGORIES.slice(0, 14).map((ess) => {
                            const Icon = ess.icon;
                            const active = newTagIconId === ess.id;
                            return (
                              <button
                                key={ess.id}
                                type="button"
                                title={ess.label}
                                onClick={() => setNewTagIconId(ess.id)}
                                className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
                                  active
                                    ? 'bg-[#31b5ff] text-white'
                                    : 'bg-white border border-slate-200 text-slate-500 hover:text-[#0284C7]'
                                }`}
                              >
                                <Icon className="w-3.5 h-3.5" />
                              </button>
                            );
                          })}
                        </div>
                        {newTagError && (
                          <p className="text-[11px] text-rose-600 font-medium">{newTagError}</p>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* 3. Amount (₱) & Manual Day-of-Month (1–31) */}
              <div className="grid grid-cols-[1fr_112px] gap-2.5">
                <div>
                  <label
                    htmlFor="automation-amount"
                    className="block text-xs font-semibold text-slate-600 mb-1"
                  >
                    Amount
                  </label>
                  <div className="relative">
                    <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-400">
                      ₱
                    </span>
                    <input
                      id="automation-amount"
                      type="text"
                      inputMode="decimal"
                      value={amountStr}
                      onChange={(e) => {
                        setAmountStr(e.target.value);
                        setFormError(null);
                      }}
                      placeholder="0.00"
                      className="w-full h-10 pl-7 pr-3 rounded-xl bg-slate-50 border border-slate-200 text-sm font-semibold text-slate-800 tabular-nums placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-[#31b5ff]"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="automation-day"
                    className="block text-xs font-semibold text-slate-600 mb-1"
                  >
                    Day (1–31)
                  </label>
                  <input
                    id="automation-day"
                    type="text"
                    inputMode="numeric"
                    maxLength={2}
                    value={dayStr}
                    onChange={(e) => {
                      const digits = e.target.value.replace(/[^\d]/g, '').slice(0, 2);
                      setDayStr(digits);
                      setFormError(null);
                    }}
                    placeholder="15"
                    className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 text-sm font-semibold text-slate-800 text-center tabular-nums placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-[#31b5ff]"
                  />
                </div>
              </div>
                </>
              )}

              {/* 4. Super-Compact 12-Month Clickable Mini-Box Grid (Jan–Dec) + Year Switcher */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs font-semibold text-slate-600">Months</span>
                    <div className="inline-flex items-center gap-0.5 rounded-lg bg-slate-100 border border-slate-200/70 px-1 py-0.5">
                      <button
                        type="button"
                        onClick={() => setYear((y) => Math.max(1970, y - 1))}
                        aria-label="Previous year"
                        className="w-5 h-5 rounded text-slate-500 hover:text-slate-800 hover:bg-white flex items-center justify-center transition-colors cursor-pointer"
                      >
                        <ChevronLeft className="w-3.5 h-3.5" />
                      </button>
                      <span className="px-1.5 text-[11px] font-bold text-slate-700 tabular-nums select-none">
                        {year}
                      </span>
                      <button
                        type="button"
                        onClick={() => setYear((y) => Math.min(2999, y + 1))}
                        aria-label="Next year"
                        className="w-5 h-5 rounded text-slate-500 hover:text-slate-800 hover:bg-white flex items-center justify-center transition-colors cursor-pointer"
                      >
                        <ChevronRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={handleToggleAllMonths}
                    className={`text-[11px] font-semibold px-2 py-1 rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                      formMode === 'loan'
                        ? 'text-violet-700 hover:text-violet-800 hover:bg-violet-50'
                        : 'text-[#0284C7] hover:text-[#0369A1] hover:bg-[#E0F4FF]/70'
                    }`}
                  >
                    {allMonthsSelected ? 'Clear' : 'All'}
                  </button>
                </div>

                <div className="grid grid-cols-6 gap-1.5">
                  {SHORT_MONTH_ITEMS.map(({ month, label }) => {
                    const active = selectedMonths.includes(month);
                    const info = monthScheduleStates.get(month);
                    const isPast = formMode !== 'loan' && Boolean(parsedDay && info?.isPast);

                    return (
                      <button
                        key={month}
                        type="button"
                        aria-pressed={active}
                        onClick={() => toggleMonth(month)}
                        title={
                          isPast
                            ? `${label} ${year} — past date (skipped)`
                            : `${label} ${year}`
                        }
                        className={`h-9 rounded-lg text-xs font-semibold border transition-all duration-150 cursor-pointer select-none ${
                          formMode === 'loan'
                            ? active
                              ? 'bg-violet-600 text-white border-violet-600 shadow-[0_2px_8px_rgba(124,58,237,0.28)]'
                              : 'bg-slate-50 text-slate-600 border-slate-200/80 hover:border-violet-300 hover:bg-violet-50/50 hover:text-violet-700'
                            : active
                              ? isPast
                                ? 'bg-[#31b5ff]/45 text-white border-[#31b5ff]/45'
                                : 'bg-[#31b5ff] text-white border-[#31b5ff] shadow-[0_2px_8px_rgba(49,181,255,0.28)]'
                              : isPast
                                ? 'bg-slate-50/70 text-slate-300 border-slate-200/60 hover:border-slate-300 hover:text-slate-500'
                                : 'bg-slate-50 text-slate-600 border-slate-200/80 hover:border-[#31b5ff]/60 hover:bg-[#E0F4FF]/40 hover:text-[#0369A1]'
                        }`}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>

                {/* Quiet schedule count preview */}
                <p className="text-[11px] text-slate-500 pt-0.5 tabular-nums">
                  {formMode === 'loan' ? (
                    selectedMonths.length === 0 ? (
                      'Select months to activate Cash Loan inflows and due dates.'
                    ) : (
                      `Shows ${selectedMonths.length} Cash Loan ${
                        selectedMonths.length === 1 ? 'inflow' : 'inflows'
                      } + ${selectedMonths.length * parsedLoanTerms} due ${
                        selectedMonths.length * parsedLoanTerms === 1 ? 'date' : 'dates'
                      } in Cashflow when active.`
                    )
                  ) : selectedMonths.length === 0 ? (
                    'Tap months above to choose when this schedule runs.'
                  ) : parsedDay === null ? (
                    `${selectedMonths.length} ${
                      selectedMonths.length === 1 ? 'month' : 'months'
                    } selected in ${year}.`
                  ) : upcomingSelectedCount > 0 ? (
                    `Schedules ${upcomingSelectedCount} upcoming ${
                      upcomingSelectedCount === 1 ? 'entry' : 'entries'
                    } in ${year} (past dates skipped).`
                  ) : (
                    `Selected dates in ${year} have passed — switch to ${year + 1} to schedule ahead.`
                  )}
                </p>
              </div>

              {formError && (
                <div
                  role="alert"
                  className="flex items-start gap-2 text-xs text-rose-600 bg-rose-50 border border-rose-200 rounded-xl px-3 py-2"
                >
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{formError}</span>
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setView('list');
                    setEditingRule(null);
                    setFormError(null);
                  }}
                  className="px-3.5 h-10 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className={`px-4 h-10 rounded-xl text-white text-xs font-semibold shadow-xs transition-colors cursor-pointer whitespace-nowrap ${
                    formMode === 'loan'
                      ? 'bg-violet-600 hover:bg-violet-700'
                      : 'bg-[#31b5ff] hover:bg-[#18A4F5]'
                  }`}
                >
                  {editingRule
                    ? 'Update Automation'
                    : formMode === 'loan'
                      ? 'Save & Activate Loan'
                      : 'Save Automation'}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>

      <ConfirmDeleteModal
        isOpen={pendingDeleteRule !== null}
        title="Delete Automation?"
        message={
          pendingDeleteRule ? (
            pendingDeleteRule.isLoanAutomation ? (
              <>
                Remove{' '}
                <span className="font-semibold text-slate-700">{pendingDeleteRule.tagName}</span>{' '}
                Cash Loan automation? All generated Cash Loan inflows and due-date outflows will be
                removed from Cashflow.
              </>
            ) : (
              <>
                Remove{' '}
                <span className="font-semibold text-slate-700">{pendingDeleteRule.tagName}</span>{' '}
                automation? Future unconfirmed entries will be cleared while past and confirmed
                entries stay untouched.
              </>
            )
          ) : (
            ''
          )
        }
        onCancel={() => setPendingDeleteRule(null)}
        onConfirm={() => {
          if (pendingDeleteRule) {
            onDeleteAutomation(pendingDeleteRule.id);
            setFeedbackMsg(`Deleted ${pendingDeleteRule.tagName} automation.`);
          }
          setPendingDeleteRule(null);
        }}
      />
    </div>
  );
};
