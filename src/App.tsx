import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Plus } from 'lucide-react';
import {
  AutomationRule,
  BusinessLoanRecord,
  CalendarEvent,
  ComputedTransactionRow,
  DeficitBankTransaction,
  FinanceBankTransaction,
  LedgerState,
  LowestBalanceInfo,
  SalaryConfig,
  SellBusinessRecord,
  TimeMachinePlan,
  Transaction,
  TransactionSourceKind,
  TransactionStatus,
  TransactionType,
  UserApp,
  UserCard,
  UserCategory,
  UserFriend,
  UserProfile,
} from './types/ledger';
import {
  computeCurrentOnHandBalance,
  computeLedger,
  sortTransactionsChronologically,
} from './utils/calculator';
import {
  computeCreditCardChargeDueDate,
  computeCreditCardInstallmentSchedule,
  computeCreditCardMetrics,
} from './utils/cardManagement';
import {
  addMonths,
  compareMonths,
  formatMonthLabel,
  getTodayDateKey,
  isValidDateKey,
  minMonth,
} from './utils/date';
import { createTransactionId } from './utils/parser';
import { findConnectedLoanBundle } from './utils/loanGroup';
import {
  isActiveUpcomingPayable,
  isStrictFuturePayable,
  rankPaymentPriorities,
} from './utils/paymentPriority';
import { deleteSalaryRule, syncSalaryTransactions } from './utils/salarySync';
import { deleteAutomationRule, syncAutomationTransactions } from './utils/automationSync';
import { syncBusinessLoans } from './utils/businessLoanSync';
import { syncSellBusinesses } from './utils/sellBusinessSync';
import { syncCalendarTransactions } from './utils/calendarSync';
import { autoAssignLedgerTransactions } from './utils/autoAssign';
import {
  isCardCashflowSyncActive,
  syncCardCashflowReflections,
} from './utils/cardCashflowSync';
import { projectStateForTimeMachine } from './utils/timeMachine';
import {
  applyTimeMachinePlan,
  extractTimeMachinePlanFromDiff,
  revertTimeMachinePlan,
} from './utils/timeMachinePlans';
import {
  getNearestFutureDeficitPoint,
  syncDeficitBankTransactions,
} from './utils/deficitBank';
import {
  clearLedgerStorage,
  EMPTY_LEDGER_STATE,
  loadLedgerState,
  OFFLINE_WORKSPACE_ID,
  saveLedgerState,
} from './utils/storage';
import { OnboardingEmptyState } from './components/OnboardingEmptyState';
import { OfflineIndicator } from './components/OfflineIndicator';
import { LiquidGlassBackdrop } from './components/LiquidGlassBackdrop';
import { TopNav } from './components/TopNav';
import { AppTab, BottomTabBar } from './components/BottomTabBar';
import { HomeDashboard } from './components/HomeDashboard';
import { FinanceWorkspace } from './components/FinanceWorkspace';
import { BusinessWorkspace } from './components/BusinessWorkspace';
import { MeWorkspace, type CloudSyncControls } from './components/MeWorkspace';
import { CalendarWorkspace } from './components/CalendarWorkspace';
import { TrajectoryChart } from './components/TrajectoryChart';
import { LedgerTable } from './components/LedgerTable';
import { TransactionModal } from './components/TransactionModal';
import { LoanEditModal } from './components/LoanEditModal';
import { AutomationModal } from './components/AutomationModal';
import { CardsModal } from './components/CardsModal';
import { DeficitRescueModal } from './components/DeficitRescueModal';
import { TimeMachinePlansModal } from './components/TimeMachinePlansModal';
import { DeficitRescueTarget } from './utils/deficitRescue';
import { FirestoreErrorBoundary } from './components/FirestoreErrorBoundary';
import { FirebaseProvider, useFirebaseAuth } from './contexts/FirebaseContext';
import {
  ensureUserAccountDoc,
  formatFriendlyFirestoreError,
  loadUserLedgerOnce,
  pushFullLedgerToFirestore,
  syncLedgerChangesToFirestore,
} from './utils/firestoreLedger';
import { syncRecentUsageFromLedgerState } from './utils/recentUsage';

function hydrateLedgerState(initial: LedgerState): LedgerState {
  const currentToday = getTodayDateKey();
  const salarySynced =
    (initial.salaries?.length ?? 0) > 0
      ? syncSalaryTransactions(initial, currentToday)
      : initial;
  const synced =
    (salarySynced.automations?.length ?? 0) > 0
      ? syncAutomationTransactions(salarySynced, currentToday)
      : salarySynced;
  const businessSynced =
    (synced.businessLoans?.length ?? 0) > 0 ||
    synced.transactions.some((t) => Boolean(t.businessLoanId)) ||
    (synced.financeTransactions ?? []).some((ft) => Boolean(ft.businessLoanId))
      ? syncBusinessLoans(synced, currentToday)
      : synced;
  const sellSynced =
    (businessSynced.sellBusinesses?.length ?? 0) > 0 ||
    businessSynced.transactions.some((t) => Boolean(t.sellBusinessId)) ||
    (businessSynced.financeTransactions ?? []).some((ft) => Boolean(ft.sellBusinessId))
      ? syncSellBusinesses(businessSynced, currentToday)
      : businessSynced;
  const cardSynced = syncCardCashflowReflections(sellSynced, currentToday);
  const calendarSynced =
    (cardSynced.calendarEvents?.length ?? 0) > 0 ||
    cardSynced.transactions.some((t) => Boolean(t.calendarEventId))
      ? syncCalendarTransactions(cardSynced, currentToday)
      : cardSynced;
  const deficitBankSynced =
    (calendarSynced.deficitBankTransactions?.length ?? 0) > 0 ||
    calendarSynced.transactions.some((t) => Boolean(t.deficitBankTxId))
      ? syncDeficitBankTransactions(calendarSynced, currentToday)
      : calendarSynced;
  return autoAssignLedgerTransactions(deficitBankSynced);
}

function hasMeaningfulLedgerData(ledger: LedgerState): boolean {
  return (
    ledger.rootMonth !== null ||
    ledger.transactions.length > 0 ||
    Object.keys(ledger.manualOverrides).length > 0 ||
    (ledger.cards?.length ?? 0) > 0 ||
    (ledger.financeTransactions?.length ?? 0) > 0 ||
    (ledger.businessLoans?.length ?? 0) > 0 ||
    (ledger.sellBusinesses?.length ?? 0) > 0 ||
    (ledger.calendarEvents?.length ?? 0) > 0 ||
    (ledger.deficitBankTransactions?.length ?? 0) > 0 ||
    (ledger.timeMachinePlans?.length ?? 0) > 0 ||
    (ledger.apps?.length ?? 0) > 0
  );
}

function loadAndHydrateOfflineLedger(): LedgerState {
  const initial = loadLedgerState(OFFLINE_WORKSPACE_ID);
  const assigned = hydrateLedgerState(initial);
  if (JSON.stringify(initial) !== JSON.stringify(assigned)) {
    saveLedgerState(assigned, OFFLINE_WORKSPACE_ID);
  }
  return assigned;
}

export default function App() {
  return (
    <FirestoreErrorBoundary>
      <FirebaseProvider>
        <UserLedgerWorkspace />
      </FirebaseProvider>
    </FirestoreErrorBoundary>
  );
}

function UserLedgerWorkspace() {
  const {
    user,
    currentEmail,
    emailVerified,
    authReady,
    authBusy,
    authError,
    signInWithGoogle,
    signOutUser,
  } = useFirebaseAuth();
  const isAdmin = true;
  const [state, setState] = useState<LedgerState>(() => loadAndHydrateOfflineLedger());
  const [viewedMonth, setViewedMonth] = useState<string | null>(() => getTodayDateKey().slice(0, 7));
  const [isAllTime, setIsAllTime] = useState<boolean>(false);
  const [activeTab, setActiveTab] = useState<AppTab>('home');
  const [calendarPageOpen, setCalendarPageOpen] = useState(false);

  // Modals & selection state
  const [txModalOpen, setTxModalOpen] = useState(false);
  const [txModalInitialDate, setTxModalInitialDate] = useState<string | null>(null);
  const [editingTx, setEditingTx] = useState<Transaction | null>(null);
  const [loanEditState, setLoanEditState] = useState<{
    isOpen: boolean;
    loanGroupId: string;
    inflowTx: Transaction | null;
    dueOutflows: Transaction[];
    existingIds: string[];
  }>({
    isOpen: false,
    loanGroupId: '',
    inflowTx: null,
    dueOutflows: [],
    existingIds: [],
  });
  const [cardsModalOpen, setCardsModalOpen] = useState(false);
  const [focusedCardId, setFocusedCardId] = useState<string | null>(null);
  const [pendingFinanceCardId, setPendingFinanceCardId] = useState<string | null>(null);
  const [pendingEditBusinessLoanId, setPendingEditBusinessLoanId] = useState<string | null>(null);
  const [automationModalOpen, setAutomationModalOpen] = useState(false);
  const [focusedAutomationId, setFocusedAutomationId] = useState<string | null>(null);
  const [deficitRescueTarget, setDeficitRescueTarget] = useState<DeficitRescueTarget | null>(null);
  const [plansModalOpen, setPlansModalOpen] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [highlightedTxId, setHighlightedTxId] = useState<string | null>(null);
  const [cashflowNavTick, setCashflowNavTick] = useState<number>(0);
  const [realtimeTodayKey, setRealtimeTodayKey] = useState<string>(() => getTodayDateKey());
  const [timeMachineDate, setTimeMachineDate] = useState<string | null>(null);
  const [timeMachineSandboxState, setTimeMachineSandboxState] = useState<LedgerState | null>(null);
  const todayKey = timeMachineDate ?? realtimeTodayKey;
  const isTimeMachineActive =
    timeMachineDate !== null && timeMachineDate !== realtimeTodayKey;
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);

  const latestStateRef = useRef<LedgerState>(state);
  const latestSandboxStateRef = useRef<LedgerState | null>(null);
  const timeMachineDateRef = useRef<string | null>(null);
  const isTimeMachineActiveRef = useRef<boolean>(false);
  const lastSyncedStateRef = useRef<LedgerState | null>(null);
  const autoSyncEnabledRef = useRef<boolean>(false);
  const syncTimerRef = useRef<number | null>(null);
  const syncInFlightRef = useRef<boolean>(false);

  const [cloudSyncBusy, setCloudSyncBusy] = useState(false);
  const [cloudSyncStatus, setCloudSyncStatus] = useState<
    'idle' | 'syncing' | 'synced' | 'conflict' | 'error'
  >('idle');
  const [cloudSyncError, setCloudSyncError] = useState<string | null>(null);
  const [cloudSyncNotice, setCloudSyncNotice] = useState<string | null>(null);

  const getActiveWorkingState = useCallback((): LedgerState => {
    return isTimeMachineActiveRef.current && latestSandboxStateRef.current
      ? latestSandboxStateRef.current
      : latestStateRef.current;
  }, []);

  const commitRealtimeStateChange = useCallback(
    (updater: LedgerState | ((prev: LedgerState) => LedgerState)) => {
      const prev = latestStateRef.current;
      const next = typeof updater === 'function' ? updater(prev) : updater;
      if (prev === next) return;

      latestStateRef.current = next;
      setState(next);
      saveLedgerState(next, OFFLINE_WORKSPACE_ID);
    },
    []
  );

  const commitStateChange = useCallback(
    (updater: LedgerState | ((prev: LedgerState) => LedgerState)) => {
      if (!isTimeMachineActiveRef.current) {
        commitRealtimeStateChange(updater);
        return;
      }

      const prevSandbox = latestSandboxStateRef.current ?? latestStateRef.current;
      const nextSandbox = typeof updater === 'function' ? updater(prevSandbox) : updater;
      if (prevSandbox === nextSandbox) return;

      latestSandboxStateRef.current = nextSandbox;
      setTimeMachineSandboxState(nextSandbox);

      const activeTmDate = timeMachineDateRef.current ?? getTodayDateKey();
      const loggedPlan = extractTimeMachinePlanFromDiff(prevSandbox, nextSandbox, activeTmDate);
      if (loggedPlan) {
        commitRealtimeStateChange((prevReal) => ({
          ...prevReal,
          timeMachinePlans: [loggedPlan, ...(prevReal.timeMachinePlans ?? [])],
        }));
      }
    },
    [commitRealtimeStateChange]
  );

  // Keep most-recently-used option ordering synced with ledger activity
  useEffect(() => {
    syncRecentUsageFromLedgerState(state);
  }, [state]);

  // Reconcile local & Firestore records when a verified user signs in
  useEffect(() => {
    if (syncTimerRef.current !== null) {
      window.clearTimeout(syncTimerRef.current);
      syncTimerRef.current = null;
    }

    if (!authReady || !user || !emailVerified) {
      lastSyncedStateRef.current = null;
      autoSyncEnabledRef.current = false;
      setCloudSyncBusy(false);
      setCloudSyncStatus('idle');
      setCloudSyncError(null);
      setCloudSyncNotice(null);
      return;
    }

    let cancelled = false;
    setCloudSyncBusy(true);
    setCloudSyncStatus('syncing');
    setCloudSyncError(null);
    setCloudSyncNotice(null);

    void (async () => {
      try {
        await ensureUserAccountDoc(user);
        const remote = await loadUserLedgerOnce(user.uid);
        if (cancelled) return;

        const localState = latestStateRef.current;
        const localHasData = hasMeaningfulLedgerData(localState);
        const remoteHasData = hasMeaningfulLedgerData(remote.state);

        if (remoteHasData && !localHasData) {
          const hydrated = hydrateLedgerState(remote.state);
          latestStateRef.current = hydrated;
          setState(hydrated);
          saveLedgerState(hydrated, OFFLINE_WORKSPACE_ID);
          lastSyncedStateRef.current = hydrated;
          autoSyncEnabledRef.current = true;
          setCloudSyncStatus('synced');
          setCloudSyncNotice('Loaded your saved records from Firestore.');
        } else if (localHasData && !remoteHasData) {
          await syncLedgerChangesToFirestore(
            user.uid,
            user.email ?? '',
            EMPTY_LEDGER_STATE,
            localState
          );
          if (cancelled) return;
          lastSyncedStateRef.current = localState;
          autoSyncEnabledRef.current = true;
          setCloudSyncStatus('synced');
          setCloudSyncNotice('Backed up your device records to Firestore.');
        } else if (!localHasData && !remoteHasData) {
          lastSyncedStateRef.current = localState;
          autoSyncEnabledRef.current = true;
          setCloudSyncStatus('synced');
        } else if (JSON.stringify(remote.state) === JSON.stringify(localState)) {
          lastSyncedStateRef.current = localState;
          autoSyncEnabledRef.current = true;
          setCloudSyncStatus('synced');
        } else {
          autoSyncEnabledRef.current = false;
          setCloudSyncStatus('conflict');
          setCloudSyncNotice(
            'Both this device and Firestore have saved records. Choose Push to Cloud or Pull from Cloud below.'
          );
        }
      } catch (error) {
        if (cancelled) return;
        autoSyncEnabledRef.current = false;
        setCloudSyncStatus('error');
        setCloudSyncError(formatFriendlyFirestoreError(error));
      } finally {
        if (!cancelled) {
          setCloudSyncBusy(false);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [authReady, user, emailVerified]);

  // Debounced auto-sync for incremental edits after initial reconciliation
  useEffect(() => {
    if (!user || !emailVerified || !autoSyncEnabledRef.current) return;
    const prevSynced = lastSyncedStateRef.current;
    if (!prevSynced || prevSynced === state) return;

    if (syncTimerRef.current !== null) {
      window.clearTimeout(syncTimerRef.current);
    }

    syncTimerRef.current = window.setTimeout(() => {
      syncTimerRef.current = null;
      if (!autoSyncEnabledRef.current || syncInFlightRef.current) return;
      const baseline = lastSyncedStateRef.current;
      const target = latestStateRef.current;
      if (!baseline || baseline === target) return;

      syncInFlightRef.current = true;
      setCloudSyncStatus('syncing');
      setCloudSyncError(null);

      void syncLedgerChangesToFirestore(user.uid, user.email ?? '', baseline, target)
        .then(() => {
          lastSyncedStateRef.current = target;
          setCloudSyncStatus('synced');
        })
        .catch((error) => {
          setCloudSyncStatus('error');
          setCloudSyncError(formatFriendlyFirestoreError(error));
        })
        .finally(() => {
          syncInFlightRef.current = false;
        });
    }, 1500);

    return () => {
      if (syncTimerRef.current !== null) {
        window.clearTimeout(syncTimerRef.current);
        syncTimerRef.current = null;
      }
    };
  }, [state, user, emailVerified]);

  const handlePushLocalToCloud = useCallback(async () => {
    if (!user || !emailVerified) return;
    if (syncTimerRef.current !== null) {
      window.clearTimeout(syncTimerRef.current);
      syncTimerRef.current = null;
    }
    setCloudSyncBusy(true);
    setCloudSyncStatus('syncing');
    setCloudSyncError(null);
    setCloudSyncNotice(null);
    try {
      await ensureUserAccountDoc(user);
      const snapshot = latestStateRef.current;
      await pushFullLedgerToFirestore(user.uid, user.email ?? '', snapshot);
      lastSyncedStateRef.current = snapshot;
      autoSyncEnabledRef.current = true;
      setCloudSyncStatus('synced');
      setCloudSyncNotice('Saved all device records to Firestore.');
    } catch (error) {
      setCloudSyncStatus('error');
      setCloudSyncError(formatFriendlyFirestoreError(error));
    } finally {
      setCloudSyncBusy(false);
    }
  }, [user, emailVerified]);

  const handlePullCloudToLocal = useCallback(async () => {
    if (!user || !emailVerified) return;
    if (syncTimerRef.current !== null) {
      window.clearTimeout(syncTimerRef.current);
      syncTimerRef.current = null;
    }
    setCloudSyncBusy(true);
    setCloudSyncStatus('syncing');
    setCloudSyncError(null);
    setCloudSyncNotice(null);
    try {
      await ensureUserAccountDoc(user);
      const remote = await loadUserLedgerOnce(user.uid);
      const hydrated = hydrateLedgerState(remote.state);
      latestStateRef.current = hydrated;
      setState(hydrated);
      saveLedgerState(hydrated, OFFLINE_WORKSPACE_ID);
      lastSyncedStateRef.current = hydrated;
      autoSyncEnabledRef.current = true;
      setCloudSyncStatus('synced');
      setCloudSyncNotice('Loaded all saved records from Firestore.');
    } catch (error) {
      setCloudSyncStatus('error');
      setCloudSyncError(formatFriendlyFirestoreError(error));
    } finally {
      setCloudSyncBusy(false);
    }
  }, [user, emailVerified]);

  const cloudSyncControls: CloudSyncControls = useMemo(
    () => ({
      authReady,
      authBusy,
      authError,
      userEmail: currentEmail,
      isSignedIn: Boolean(user),
      emailVerified,
      syncBusy: cloudSyncBusy,
      syncStatus: cloudSyncStatus,
      syncError: cloudSyncError,
      syncNotice: cloudSyncNotice,
      onSignInWithGoogle: signInWithGoogle,
      onSignOut: signOutUser,
      onPushLocalToCloud: handlePushLocalToCloud,
      onPullCloudToLocal: handlePullCloudToLocal,
    }),
    [
      authReady,
      authBusy,
      authError,
      currentEmail,
      user,
      emailVerified,
      cloudSyncBusy,
      cloudSyncStatus,
      cloudSyncError,
      cloudSyncNotice,
      signInWithGoogle,
      signOutUser,
      handlePushLocalToCloud,
      handlePullCloudToLocal,
    ]
  );

  // Keep realtimeTodayKey live in real time across midnight or tab focus
  useEffect(() => {
    const refreshToday = () => {
      const next = getTodayDateKey();
      setRealtimeTodayKey((prev) => (prev === next ? prev : next));
    };
    const timer = window.setInterval(refreshToday, 30_000);
    window.addEventListener('focus', refreshToday);
    document.addEventListener('visibilitychange', refreshToday);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', refreshToday);
      document.removeEventListener('visibilitychange', refreshToday);
    };
  }, []);

  // Keep viewedMonth synced to the current active month if unset
  useEffect(() => {
    if (state.rootMonth && !viewedMonth) {
      setViewedMonth(todayKey.slice(0, 7));
    }
  }, [state.rootMonth, viewedMonth, todayKey]);

  const activeBaseState =
    isTimeMachineActive && timeMachineSandboxState ? timeMachineSandboxState : state;

  const viewState = useMemo(
    () => projectStateForTimeMachine(activeBaseState, timeMachineDate, realtimeTodayKey),
    [activeBaseState, timeMachineDate, realtimeTodayKey]
  );

  const hiddenIds = useMemo(
    () => new Set(viewState.transactions.filter((t) => t.hidden === true).map((t) => t.id)),
    [viewState.transactions]
  );

  const computed = useMemo(
    () => computeLedger(viewState, viewedMonth, hiddenIds),
    [viewState, viewedMonth, hiddenIds]
  );

  const handleViewTimeMachineDate = useCallback((dateKey: string) => {
    if (!isValidDateKey(dateKey)) return;
    const liveToday = getTodayDateKey();
    setRealtimeTodayKey(liveToday);
    if (dateKey === liveToday) {
      isTimeMachineActiveRef.current = false;
      timeMachineDateRef.current = null;
      latestSandboxStateRef.current = null;
      setTimeMachineSandboxState(null);
      setTimeMachineDate(null);
    } else {
      if (!isTimeMachineActiveRef.current || !latestSandboxStateRef.current) {
        const snapshot = latestStateRef.current;
        latestSandboxStateRef.current = snapshot;
        setTimeMachineSandboxState(snapshot);
      }
      isTimeMachineActiveRef.current = true;
      timeMachineDateRef.current = dateKey;
      setTimeMachineDate(dateKey);
    }
    setViewedMonth(dateKey.slice(0, 7));
  }, []);

  const handleReturnToRealtimeToday = useCallback(() => {
    const liveToday = getTodayDateKey();
    setRealtimeTodayKey(liveToday);
    isTimeMachineActiveRef.current = false;
    timeMachineDateRef.current = null;
    latestSandboxStateRef.current = null;
    setTimeMachineSandboxState(null);
    setTimeMachineDate(null);
    setViewedMonth(liveToday.slice(0, 7));
  }, []);

  const handleToggleTimeMachinePlan = useCallback(
    (plan: TimeMachinePlan, nextActivated: boolean) => {
      const liveToday = getTodayDateKey();
      setRealtimeTodayKey(liveToday);

      commitRealtimeStateChange((prev) => {
        const updated = nextActivated
          ? applyTimeMachinePlan(prev, plan, liveToday)
          : revertTimeMachinePlan(prev, plan, liveToday);
        return hydrateLedgerState(updated);
      });

      if (isTimeMachineActiveRef.current && latestSandboxStateRef.current) {
        const prevSandbox = latestSandboxStateRef.current;
        const nextSandbox = nextActivated
          ? applyTimeMachinePlan(prevSandbox, plan, liveToday)
          : revertTimeMachinePlan(prevSandbox, plan, liveToday);
        latestSandboxStateRef.current = nextSandbox;
        setTimeMachineSandboxState(nextSandbox);
      }
    },
    [commitRealtimeStateChange]
  );

  const handleDeleteTimeMachinePlan = useCallback(
    (planId: string) => {
      commitRealtimeStateChange((prev) => ({
        ...prev,
        timeMachinePlans: (prev.timeMachinePlans ?? []).filter((p) => p.id !== planId),
      }));
    },
    [commitRealtimeStateChange]
  );

  const navigateToCashflow = useCallback(() => {
    const liveToday = getTodayDateKey();
    setRealtimeTodayKey(liveToday);
    const activeDay = timeMachineDate ?? liveToday;
    setViewedMonth(activeDay.slice(0, 7));
    setIsAllTime(false);
    setCalendarPageOpen(false);
    setActiveTab('ledger');
    setCashflowNavTick((n) => n + 1);
    scrollContainerRef.current?.scrollTo({ top: 0 });
  }, [timeMachineDate]);

  const isUninitialized =
    state.rootMonth === null &&
    state.transactions.length === 0 &&
    Object.keys(state.manualOverrides).length === 0;

  // Onboarding Handlers
  const handleCompleteOnboardingSetup = (payload: {
    startMonth: string;
    startDate: string;
    startingBalance: number;
    app: UserApp;
  }) => {
    commitRealtimeStateChange((prev) => {
      const existingApps = prev.apps ?? [];
      const alreadyHasApp = existingApps.some(
        (a) =>
          a.kind === 'savings' &&
          ((payload.app.presetId && a.presetId === payload.app.presetId) ||
            a.name.trim().toLowerCase() === payload.app.name.trim().toLowerCase())
      );
      const nextApps = alreadyHasApp ? existingApps : [payload.app, ...existingApps];

      return {
        ...EMPTY_LEDGER_STATE,
        profile: prev.profile,
        apps: nextApps,
        categories: prev.categories,
        friends: prev.friends,
        cards: prev.cards,
        automations: prev.automations,
        suppressedAutomationSlots: prev.suppressedAutomationSlots,
        salaries: prev.salaries,
        suppressedSalaryMonths: prev.suppressedSalaryMonths,
        financeTransactions: prev.financeTransactions,
        deficitBankTransactions: prev.deficitBankTransactions ?? [],
        ...(prev.defaultSavingsAppId ? { defaultSavingsAppId: prev.defaultSavingsAppId } : {}),
        rootMonth: payload.startMonth,
        rootDate: payload.startDate,
        rootBalance: payload.startingBalance,
        startingDates: { [payload.startMonth]: payload.startDate },
      };
    });
    setViewedMonth(payload.startMonth);
    setIsAllTime(false);
    setActiveTab('home');
  };

  const handleRestoreJsonState = (newState: LedgerState) => {
    const currentToday = getTodayDateKey();
    const salarySynced =
      (newState.salaries?.length ?? 0) > 0
        ? syncSalaryTransactions(newState, currentToday)
        : newState;
    const synced =
      isAdmin && (salarySynced.automations?.length ?? 0) > 0
        ? syncAutomationTransactions(salarySynced, currentToday)
        : salarySynced;
    const businessSynced =
      (synced.businessLoans?.length ?? 0) > 0 ||
      synced.transactions.some((t) => Boolean(t.businessLoanId)) ||
      (synced.financeTransactions ?? []).some((ft) => Boolean(ft.businessLoanId))
        ? syncBusinessLoans(synced, currentToday)
        : synced;
    const sellSynced =
      (businessSynced.sellBusinesses?.length ?? 0) > 0 ||
      businessSynced.transactions.some((t) => Boolean(t.sellBusinessId)) ||
      (businessSynced.financeTransactions ?? []).some((ft) => Boolean(ft.sellBusinessId))
        ? syncSellBusinesses(businessSynced, currentToday)
        : businessSynced;
    const cardSynced = syncCardCashflowReflections(sellSynced, currentToday);
    const calendarSynced =
      (cardSynced.calendarEvents?.length ?? 0) > 0 ||
      cardSynced.transactions.some((t) => Boolean(t.calendarEventId))
        ? syncCalendarTransactions(cardSynced, currentToday)
        : cardSynced;
    const deficitBankSynced =
      (calendarSynced.deficitBankTransactions?.length ?? 0) > 0 ||
      calendarSynced.transactions.some((t) => Boolean(t.deficitBankTxId))
        ? syncDeficitBankTransactions(calendarSynced, currentToday)
        : calendarSynced;
    const assigned = autoAssignLedgerTransactions(deficitBankSynced);
    isTimeMachineActiveRef.current = false;
    timeMachineDateRef.current = null;
    latestSandboxStateRef.current = null;
    setTimeMachineSandboxState(null);
    setTimeMachineDate(null);
    commitRealtimeStateChange(assigned);
    setViewedMonth(currentToday.slice(0, 7));
    setSelectedIds(new Set());
  };

  const handleResetAll = () => {
    clearLedgerStorage(OFFLINE_WORKSPACE_ID);
    isTimeMachineActiveRef.current = false;
    timeMachineDateRef.current = null;
    latestSandboxStateRef.current = null;
    setTimeMachineSandboxState(null);
    setTimeMachineDate(null);
    commitRealtimeStateChange((prev) => ({
      ...EMPTY_LEDGER_STATE,
      profile: prev.profile ?? { name: '' },
    }));
    setViewedMonth(null);
    setIsAllTime(false);
    setSelectedIds(new Set());
    setCalendarPageOpen(false);
    setActiveTab('home');
  };

  if (isUninitialized || !computed.effectiveRootMonth) {
    return (
      <>
        <OnboardingEmptyState
          existingUsername={state.profile?.username}
          onUsernameClaimed={(username) => {
            commitRealtimeStateChange((prev) => ({
              ...prev,
              profile: {
                ...(prev.profile ?? { name: '' }),
                username,
              },
            }));
          }}
          onRestoreBackup={handleRestoreJsonState}
          onCompleteSetup={handleCompleteOnboardingSetup}
        />
        <OfflineIndicator />
      </>
    );
  }

  const effectiveRootMonth = computed.effectiveRootMonth;
  const activeViewedMonth = viewedMonth ?? effectiveRootMonth;
  const isPreviewBeforeRoot =
    !isAllTime && compareMonths(activeViewedMonth, effectiveRootMonth) < 0;

  const currentMonthSummary = !isAllTime
    ? computed.monthMap.get(activeViewedMonth)
    : undefined;

  const prevMonthKey = addMonths(activeViewedMonth, -1);
  const prevMonthSummary = computed.monthMap.get(prevMonthKey);
  const autoCarryoverValue = prevMonthSummary ? prevMonthSummary.endingBalance : 0;

  const kpiProps =
    isAllTime && computed.allTime
      ? {
          periodLabel: `All-Time Continuous (${formatMonthLabel(computed.allTime.rootMonth, true)} – ${formatMonthLabel(computed.allTime.endMonth, true)})`,
          monthKey: computed.allTime.rootMonth,
          startingDate: computed.allTime.startingDate,
          isAllTime: true,
          isRoot: true,
          isManualOverride: false,
          isPreviewBeforeRoot: false,
          startingBalance: computed.allTime.startingBalance,
          totalInflows: computed.allTime.totalInflows,
          inflowCount: computed.allTime.inflowCount,
          totalOutflows: computed.allTime.totalOutflows,
          outflowCount: computed.allTime.outflowCount,
          endingBalance: computed.allTime.endingBalance,
          lowestPoint: computed.allTime.lowestPoint,
        }
      : currentMonthSummary
        ? {
            periodLabel: formatMonthLabel(activeViewedMonth),
            monthKey: activeViewedMonth,
            startingDate: currentMonthSummary.startingDate,
            isAllTime: false,
            isRoot: currentMonthSummary.isRoot,
            isManualOverride: currentMonthSummary.isManualOverride,
            isPreviewBeforeRoot: false,
            startingBalance: currentMonthSummary.startingBalance,
            totalInflows: currentMonthSummary.totalInflows,
            inflowCount: currentMonthSummary.inflowCount,
            totalOutflows: currentMonthSummary.totalOutflows,
            outflowCount: currentMonthSummary.outflowCount,
            endingBalance: currentMonthSummary.endingBalance,
            lowestPoint: currentMonthSummary.lowestPoint,
          }
        : {
            periodLabel: formatMonthLabel(activeViewedMonth),
            monthKey: activeViewedMonth,
            startingDate: `${activeViewedMonth}-01`,
            isAllTime: false,
            isRoot: false,
            isManualOverride: false,
            isPreviewBeforeRoot: true,
            startingBalance: 0,
            totalInflows: 0,
            inflowCount: 0,
            totalOutflows: 0,
            outflowCount: 0,
            endingBalance: 0,
            lowestPoint: {
              balance: 0,
              date: `${activeViewedMonth}-01`,
              label: 'Starting Balance',
            },
          };

  const activeRows = isAllTime
    ? computed.allTime?.rows ?? []
    : currentMonthSummary?.rows ?? [];

  const activePoints = isAllTime
    ? computed.allTime?.points ?? []
    : currentMonthSummary?.points ?? [
        {
          id: `start-${activeViewedMonth}`,
          label: 'Starting Balance',
          date: `${activeViewedMonth}-01`,
          monthKey: activeViewedMonth,
          delta: 0,
          type: 'start' as const,
          balance: 0,
        },
      ];

  const currentOnHandBalance = computeCurrentOnHandBalance(viewState, todayKey, hiddenIds);
  const futureSavingsBalance = computed.allTime?.endingBalance ?? currentOnHandBalance;

  const activeCards = isAdmin ? viewState.cards ?? [] : [];

  // Realtime Future Payables strictly after Today (past dates & today excluded)
  const unpaidTxRows = viewState.transactions.filter((t) =>
    isStrictFuturePayable({ ...t, isHidden: hiddenIds.has(t.id) }, todayKey)
  );
  const creditCardStatementRows: Transaction[] = activeCards
    .filter((card) => card.kind === 'credit')
    .map((card): Transaction | null => {
      const metrics = computeCreditCardMetrics(card, viewState.transactions, todayKey, hiddenIds);
      if (metrics.priorityAmount <= 0) return null;
      if (!isValidDateKey(metrics.priorityDueDateKey) || metrics.priorityDueDateKey <= todayKey) {
        return null;
      }
      return {
        id: `card-due-${card.id}`,
        date: metrics.priorityDueDateKey,
        description: `${card.name} Statement`,
        type: 'outflow',
        amount: metrics.priorityAmount,
        status: 'pending',
        createdAt: card.createdAt,
        cardId: card.id,
      };
    })
    .filter((item): item is Transaction => item !== null);

  const unpaidOutflowRows = [...unpaidTxRows, ...creditCardStatementRows];
  const totalUnpaidDebt = unpaidOutflowRows.reduce((sum, t) => sum + t.amount, 0);
  const unpaidDebtCount = unpaidOutflowRows.length;

  // Strictly future Highest Deficit Day (only running balance points dated strictly after Today)
  const futureLowestPoint: LowestBalanceInfo | null = (() => {
    const points = computed.allTime?.points ?? [];
    let lowest: LowestBalanceInfo | null = null;
    for (const pt of points) {
      if (!isValidDateKey(pt.date) || pt.date <= todayKey) continue;
      if (!lowest || pt.balance < lowest.balance) {
        lowest = {
          balance: pt.balance,
          date: pt.date,
          label: pt.label,
          ...(pt.transactionId ? { transactionId: pt.transactionId } : {}),
        };
      }
    }
    return lowest;
  })();

  // Nearest upcoming first deficit date (strictly after todayKey)
  const nearestFutureDeficitPoint: LowestBalanceInfo | null = getNearestFutureDeficitPoint(
    computed.allTime?.points,
    todayKey
  );

  // Live Alerts for TopNav bell
  const allTimeRows = computed.allTime?.rows ?? [];
  const alerts = {
    negativeRows: allTimeRows.filter((r) => !r.isHidden && r.isNegativeBalance),
    missedRows: allTimeRows.filter(
      (r) => isActiveUpcomingPayable(r, todayKey) && r.status === 'missed'
    ),
    pendingRows: allTimeRows.filter(
      (r) => isActiveUpcomingPayable(r, todayKey) && r.status === 'pending'
    ),
  };
  const paymentPriorities = rankPaymentPriorities({
    rows: allTimeRows,
    todayKey,
    apps: viewState.apps ?? [],
    categories: viewState.categories ?? [],
    friends: viewState.friends ?? [],
    cards: activeCards,
  });

  const handleUpdateStartingBalance = (monthKey: string, value: number, date?: string) => {
    const resolvedDate = date && isValidDateKey(date) ? date : `${monthKey}-01`;
    const targetMonth = resolvedDate.slice(0, 7);

    commitStateChange((prev) => {
      const currentRoot = computed.effectiveRootMonth ?? prev.rootMonth;
      const hasEarlierTx = prev.transactions.some(
        (t) => compareMonths(t.date.slice(0, 7), targetMonth) < 0
      );
      const isEditingRoot =
        !currentRoot ||
        compareMonths(targetMonth, currentRoot) < 0 ||
        (monthKey === currentRoot && !hasEarlierTx);

      if (isEditingRoot) {
        return {
          ...prev,
          rootMonth: targetMonth,
          rootDate: resolvedDate,
          rootBalance: value,
          manualOverrides: {},
          startingDates: {
            ...(prev.startingDates ?? {}),
            [targetMonth]: resolvedDate,
          },
        };
      }

      return {
        ...prev,
        manualOverrides: {
          ...prev.manualOverrides,
          [targetMonth]: value,
        },
        startingDates: {
          ...(prev.startingDates ?? {}),
          [targetMonth]: resolvedDate,
        },
      };
    });

    if (!isAllTime && targetMonth !== activeViewedMonth) {
      setViewedMonth(targetMonth);
    }
  };

  const handleToggleManualMode = (
    monthKey: string,
    nextManual: boolean,
    currentAutoVal: number
  ) => {
    commitStateChange((prev) => {
      const nextOverrides = { ...prev.manualOverrides };
      if (nextManual) {
        nextOverrides[monthKey] = currentAutoVal;
      } else {
        delete nextOverrides[monthKey];
      }
      return {
        ...prev,
        manualOverrides: nextOverrides,
      };
    });
  };

  const handleSaveTransaction = (data: {
    id?: string;
    date: string;
    dates?: string[];
    description: string;
    descriptionTags?: string[];
    type: TransactionType;
    amount: number;
    status: TransactionStatus;
    sourceKind?: TransactionSourceKind;
    sourceId?: string;
    isLoan?: boolean;
    cardId?: string;
    paymentMethodAppId?: string;
    isCardCreditCharge?: boolean;
    cardPaymentForCardId?: string;
  }) => {
    const currentTodayKey = getTodayDateKey();
    const cleanedDescTags =
      data.descriptionTags && data.descriptionTags.length > 0
        ? data.descriptionTags
        : undefined;

    if (data.id) {
      const txMonth = data.date.slice(0, 7);
      const targetId = data.id;
      commitStateChange((prev) => {
        const prevTarget = prev.transactions.find((t) => t.id === targetId);
        const nextTransactions = prev.transactions.map((t) => {
          if (t.id !== targetId) return t;
          const {
            isLoan: _prevLoan,
            cardId: _prevCardId,
            paymentMethodAppId: _prevPaymentMethodAppId,
            isCardCreditCharge: _prevCredit,
            cardPaymentForCardId: _prevCardPay,
            descriptionTags: _prevDescTags,
            ...rest
          } = t;
          return {
            ...rest,
            date: data.date,
            description: data.description,
            ...(cleanedDescTags ? { descriptionTags: cleanedDescTags } : {}),
            type: data.type,
            amount: data.amount,
            status: data.status,
            sourceKind: data.sourceKind,
            sourceId: data.sourceId,
            ...(t.salaryId ? { salaryEdited: true } : {}),
            ...(t.automationId ? { automationEdited: true } : {}),
            ...(data.isLoan ? { isLoan: true } : {}),
            ...(data.cardId ? { cardId: data.cardId } : {}),
            ...(data.paymentMethodAppId
              ? { paymentMethodAppId: data.paymentMethodAppId }
              : {}),
            ...(data.isCardCreditCharge ? { isCardCreditCharge: true } : {}),
            ...(data.cardPaymentForCardId
              ? { cardPaymentForCardId: data.cardPaymentForCardId }
              : {}),
          };
        });

        // Mirror edits on Finance-linked Cashflow rows back into Finance (and paired bank deduction)
        let nextFinanceTransactions = prev.financeTransactions ?? [];
        if (prevTarget?.linkedFinanceTxId) {
          const linkedFin = nextFinanceTransactions.find(
            (ft) => ft.id === prevTarget.linkedFinanceTxId
          );
          if (linkedFin) {
            const isCardCharge = linkedFin.delta < 0;
            const trimmedDesc = data.description.trim().slice(0, 300);
            const roundedAmount = Math.round(data.amount * 100) / 100;
            const pairedBankId = linkedFin.pairedEntryId;

            nextFinanceTransactions = nextFinanceTransactions.map((ft) => {
              if (ft.id === linkedFin.id) {
                const {
                  sourceKind: _oldSk,
                  sourceId: _oldSi,
                  note: _oldNote,
                  ...ftRest
                } = ft;
                if (isCardCharge) {
                  return {
                    ...ftRest,
                    dueDate: data.date,
                    amount: roundedAmount,
                    delta: -roundedAmount,
                    ...(trimmedDesc ? { note: trimmedDesc } : {}),
                    ...(data.sourceKind && data.sourceId
                      ? { sourceKind: data.sourceKind, sourceId: data.sourceId }
                      : {}),
                  };
                }
                // Linked Credit Card Payment edited from Cashflow
                const resolvedPayBankId =
                  data.paymentMethodAppId ??
                  (data.sourceKind === 'app' && data.sourceId ? data.sourceId : undefined);
                return {
                  ...ftRest,
                  date: data.date,
                  amount: roundedAmount,
                  delta: roundedAmount,
                  ...(trimmedDesc ? { note: trimmedDesc } : {}),
                  ...(resolvedPayBankId
                    ? { paymentSourceAppId: resolvedPayBankId }
                    : {}),
                };
              }

              if (!isCardCharge && pairedBankId && ft.id === pairedBankId) {
                const resolvedPayBankId =
                  data.paymentMethodAppId ??
                  (data.sourceKind === 'app' && data.sourceId ? data.sourceId : undefined);
                return {
                  ...ft,
                  date: data.date,
                  amount: roundedAmount,
                  delta: -roundedAmount,
                  ...(trimmedDesc ? { note: trimmedDesc } : {}),
                  ...(resolvedPayBankId ? { bankAppId: resolvedPayBankId } : {}),
                };
              }

              return ft;
            });
          }
        }

        const prevRoot = prev.rootMonth;
        const isEarlierThanRoot = prevRoot ? compareMonths(txMonth, prevRoot) < 0 : false;
        const nextRootMonth = prevRoot ? minMonth([prevRoot, txMonth]) : txMonth;
        const nextManualOverrides = { ...prev.manualOverrides };
        const nextStartingDates = { ...(prev.startingDates ?? {}) };
        let nextRootBalance = prev.rootBalance;
        let nextRootDate = prev.rootDate;

        if (isEarlierThanRoot && prevRoot) {
          if (nextManualOverrides[prevRoot] === undefined && prev.rootBalance !== 0) {
            nextManualOverrides[prevRoot] = prev.rootBalance;
          }
          if (prev.rootDate && !nextStartingDates[prevRoot]) {
            nextStartingDates[prevRoot] = prev.rootDate;
          }
          nextRootBalance = 0;
          nextRootDate = undefined;
        }

        const nextState: LedgerState = {
          ...prev,
          rootMonth: nextRootMonth,
          rootDate: nextRootDate,
          rootBalance: nextRootBalance,
          manualOverrides: nextManualOverrides,
          startingDates: nextStartingDates,
          transactions: nextTransactions,
          financeTransactions: nextFinanceTransactions,
        };

        return (data.sourceKind && data.sourceId) || data.cardId || data.cardPaymentForCardId
          ? nextState
          : autoAssignLedgerTransactions(nextState, new Set([targetId]));
      });

      if (!isAllTime) {
        setViewedMonth(txMonth);
      }
      return;
    }

    const targetDates = data.dates && data.dates.length > 0 ? data.dates : [data.date];
    const baseTime = Date.now();

    // Credit card outflows added from the transaction modal must ONLY reflect their due-date outflow
    // in the Cashflow table (never the happening purchase-date transaction).
    const matchedCreditCard =
      data.type === 'outflow' && data.isCardCreditCharge && data.cardId
        ? (getActiveWorkingState().cards ?? []).find(
            (c) => c.id === data.cardId && c.kind === 'credit'
          )
        : undefined;

    if (matchedCreditCard) {
      const roundedAmount = Math.round(data.amount * 100) / 100;
      const newFinEntries: FinanceBankTransaction[] = [];
      const newCashflowEntries: Transaction[] = [];

      targetDates.forEach((d, idx) => {
        const dueDate = computeCreditCardChargeDueDate(matchedCreditCard, d);
        const financeId = createTransactionId();
        const cashflowId = createTransactionId();
        newFinEntries.push({
          id: financeId,
          bankAppId: matchedCreditCard.id,
          date: d,
          dueDate,
          type: 'outflow',
          category: 'Card Charge',
          amount: roundedAmount,
          delta: -roundedAmount,
          note: data.description,
          principalAmount: roundedAmount,
          installmentTerms: 1,
          installmentIndex: 1,
          linkedCashflowTxId: cashflowId,
          ...(data.sourceKind && data.sourceId
            ? { sourceKind: data.sourceKind, sourceId: data.sourceId }
            : {}),
          createdAt: baseTime + idx,
        });
        newCashflowEntries.push({
          id: cashflowId,
          date: dueDate,
          description: data.description,
          ...(cleanedDescTags ? { descriptionTags: cleanedDescTags } : {}),
          type: 'outflow',
          amount: roundedAmount,
          status: dueDate <= currentTodayKey ? 'confirmed' : 'pending',
          ...(data.sourceKind && data.sourceId
            ? { sourceKind: data.sourceKind, sourceId: data.sourceId }
            : {}),
          cardId: matchedCreditCard.id,
          linkedFinanceTxId: financeId,
          createdAt: baseTime + idx,
        });
      });

      const dueMonths = newCashflowEntries.map((t) => t.date.slice(0, 7));
      const earliestDueMonth = minMonth(dueMonths);

      commitStateChange((prev) => {
        const prevRoot = prev.rootMonth;
        const isEarlierThanRoot = prevRoot ? compareMonths(earliestDueMonth, prevRoot) < 0 : false;
        const nextRootMonth = prevRoot ? minMonth([prevRoot, earliestDueMonth]) : earliestDueMonth;
        const nextManualOverrides = { ...prev.manualOverrides };
        const nextStartingDates = { ...(prev.startingDates ?? {}) };
        let nextRootBalance = prev.rootBalance;
        let nextRootDate = prev.rootDate;

        if (isEarlierThanRoot && prevRoot) {
          if (nextManualOverrides[prevRoot] === undefined && prev.rootBalance !== 0) {
            nextManualOverrides[prevRoot] = prev.rootBalance;
          }
          if (prev.rootDate && !nextStartingDates[prevRoot]) {
            nextStartingDates[prevRoot] = prev.rootDate;
          }
          nextRootBalance = 0;
          nextRootDate = undefined;
        }

        return {
          ...prev,
          rootMonth: nextRootMonth,
          rootDate: nextRootDate,
          rootBalance: nextRootBalance,
          manualOverrides: nextManualOverrides,
          startingDates: nextStartingDates,
          transactions: [...prev.transactions, ...newCashflowEntries],
          financeTransactions: [...newFinEntries, ...(prev.financeTransactions ?? [])],
        };
      });

      if (!isAllTime) {
        if (!activeViewedMonth || !dueMonths.includes(activeViewedMonth)) {
          setViewedMonth(earliestDueMonth);
        }
      }
      return;
    }

    const newEntries: Transaction[] = targetDates.map((d, idx) => ({
      id: createTransactionId(),
      date: d,
      description: data.description,
      ...(cleanedDescTags ? { descriptionTags: cleanedDescTags } : {}),
      type: data.type,
      amount: data.amount,
      status: d <= currentTodayKey ? 'confirmed' : 'pending',
      ...(data.sourceKind ? { sourceKind: data.sourceKind } : {}),
      ...(data.sourceKind && data.sourceId ? { sourceId: data.sourceId } : {}),
      ...(data.cardId ? { cardId: data.cardId } : {}),
      ...(data.paymentMethodAppId ? { paymentMethodAppId: data.paymentMethodAppId } : {}),
      ...(data.isCardCreditCharge ? { isCardCreditCharge: true } : {}),
      ...(data.cardPaymentForCardId
        ? { cardPaymentForCardId: data.cardPaymentForCardId }
        : {}),
      createdAt: baseTime + idx,
    }));

    const months = newEntries.map((t) => t.date.slice(0, 7));
    const earliestIncoming = minMonth(months);
    const incomingIds = new Set(newEntries.map((t) => t.id));

    commitStateChange((prev) => {
      const prevRoot = prev.rootMonth;
      const isEarlierThanRoot = prevRoot ? compareMonths(earliestIncoming, prevRoot) < 0 : false;
      const nextRootMonth = prevRoot ? minMonth([prevRoot, earliestIncoming]) : earliestIncoming;
      const nextManualOverrides = { ...prev.manualOverrides };
      const nextStartingDates = { ...(prev.startingDates ?? {}) };
      let nextRootBalance = prev.rootBalance;
      let nextRootDate = prev.rootDate;

      if (isEarlierThanRoot && prevRoot) {
        if (nextManualOverrides[prevRoot] === undefined && prev.rootBalance !== 0) {
          nextManualOverrides[prevRoot] = prev.rootBalance;
        }
        if (prev.rootDate && !nextStartingDates[prevRoot]) {
          nextStartingDates[prevRoot] = prev.rootDate;
        }
        nextRootBalance = 0;
        nextRootDate = undefined;
      }

      const nextState: LedgerState = {
        ...prev,
        rootMonth: nextRootMonth,
        rootDate: nextRootDate,
        rootBalance: nextRootBalance,
        manualOverrides: nextManualOverrides,
        startingDates: nextStartingDates,
        transactions: [...prev.transactions, ...newEntries],
      };

      return (data.sourceKind && data.sourceId) || data.cardId || data.cardPaymentForCardId
        ? nextState
        : autoAssignLedgerTransactions(nextState, incomingIds);
    });

    if (!isAllTime) {
      if (!activeViewedMonth || !months.includes(activeViewedMonth)) {
        setViewedMonth(earliestIncoming);
      }
    }
  };

  const handleAppendTransactions = (newTxs: Transaction[]) => {
    if (newTxs.length === 0) return;
    const months = newTxs.map((t) => t.date.slice(0, 7));
    const earliestIncoming = minMonth(months);
    const incomingIds = new Set(newTxs.map((t) => t.id));

    commitStateChange((prev) => {
      const prevRoot = prev.rootMonth;
      const isEarlierThanRoot = prevRoot ? compareMonths(earliestIncoming, prevRoot) < 0 : false;
      const nextRootMonth = prevRoot ? minMonth([prevRoot, earliestIncoming]) : earliestIncoming;
      const nextManualOverrides = { ...prev.manualOverrides };
      const nextStartingDates = { ...(prev.startingDates ?? {}) };
      let nextRootBalance = prev.rootBalance;
      let nextRootDate = prev.rootDate;

      if (isEarlierThanRoot && prevRoot) {
        if (nextManualOverrides[prevRoot] === undefined && prev.rootBalance !== 0) {
          nextManualOverrides[prevRoot] = prev.rootBalance;
        }
        if (prev.rootDate && !nextStartingDates[prevRoot]) {
          nextStartingDates[prevRoot] = prev.rootDate;
        }
        nextRootBalance = 0;
        nextRootDate = undefined;
      }

      return autoAssignLedgerTransactions(
        {
          ...prev,
          rootMonth: nextRootMonth,
          rootDate: nextRootDate,
          rootBalance: nextRootBalance,
          manualOverrides: nextManualOverrides,
          startingDates: nextStartingDates,
          transactions: [...prev.transactions, ...newTxs],
        },
        incomingIds
      );
    });
  };

  const handleSaveLoan = (payload: {
    replaceId?: string;
    replaceIds?: string[];
    entries: Transaction[];
    hasExplicitSource: boolean;
  }) => {
    const idsToRemove = new Set<string>(payload.replaceIds ?? []);
    if (payload.replaceId) idsToRemove.add(payload.replaceId);

    const remainingIds = new Set(payload.entries.map((t) => t.id));
    const deletedIds = Array.from(idsToRemove).filter((id) => !remainingIds.has(id));

    if (payload.entries.length === 0 && idsToRemove.size === 0) return;

    const months = payload.entries.map((t) => t.date.slice(0, 7));
    const earliestIncoming = months.length > 0 ? minMonth(months) : null;
    const incomingIds = new Set(payload.entries.map((t) => t.id));

    const anchorEntry =
      payload.entries.find((t) => t.type === 'inflow') ?? payload.entries[0];
    const wasAnchorHidden =
      (anchorEntry ? hiddenIds.has(anchorEntry.id) : false) ||
      (payload.replaceId ? hiddenIds.has(payload.replaceId) : false);

    commitStateChange((prev) => {
      const baseTransactions =
        idsToRemove.size > 0
          ? prev.transactions.filter((t) => !idsToRemove.has(t.id))
          : prev.transactions;

      const prevRoot = prev.rootMonth;
      const isEarlierThanRoot =
        earliestIncoming && prevRoot ? compareMonths(earliestIncoming, prevRoot) < 0 : false;
      const nextRootMonth = earliestIncoming
        ? prevRoot
          ? minMonth([prevRoot, earliestIncoming])
          : earliestIncoming
        : prevRoot;
      const nextManualOverrides = { ...prev.manualOverrides };
      const nextStartingDates = { ...(prev.startingDates ?? {}) };
      let nextRootBalance = prev.rootBalance;
      let nextRootDate = prev.rootDate;

      if (isEarlierThanRoot && prevRoot) {
        if (nextManualOverrides[prevRoot] === undefined && prev.rootBalance !== 0) {
          nextManualOverrides[prevRoot] = prev.rootBalance;
        }
        if (prev.rootDate && !nextStartingDates[prevRoot]) {
          nextStartingDates[prevRoot] = prev.rootDate;
        }
        nextRootBalance = 0;
        nextRootDate = undefined;
      }

      const prevHiddenIds = new Set(
        prev.transactions.filter((t) => t.hidden === true).map((t) => t.id)
      );
      const syncedEntries = payload.entries.map((entry) =>
        wasAnchorHidden || prevHiddenIds.has(entry.id)
          ? { ...entry, hidden: true }
          : entry
      );

      const nextState: LedgerState = {
        ...prev,
        rootMonth: nextRootMonth,
        rootDate: nextRootDate,
        rootBalance: nextRootBalance,
        manualOverrides: nextManualOverrides,
        startingDates: nextStartingDates,
        transactions: [...baseTransactions, ...syncedEntries],
      };

      if (payload.hasExplicitSource) {
        return nextState;
      }

      // Auto-assign the anchor loan entry cleanly, then mirror its resolved tag to all connected due dates
      const targetAssignIds = anchorEntry ? new Set([anchorEntry.id]) : incomingIds;
      const assignedState = autoAssignLedgerTransactions(nextState, targetAssignIds);
      if (!anchorEntry) return assignedState;

      const resolvedAnchor = assignedState.transactions.find((t) => t.id === anchorEntry.id);
      if (!resolvedAnchor?.sourceKind || !resolvedAnchor?.sourceId) return assignedState;

      return {
        ...assignedState,
        transactions: assignedState.transactions.map((t) =>
          incomingIds.has(t.id) && t.id !== anchorEntry.id
            ? {
                ...t,
                sourceKind: resolvedAnchor.sourceKind,
                sourceId: resolvedAnchor.sourceId,
              }
            : t
        ),
      };
    });

    if (deletedIds.length > 0) {
      setSelectedIds((prev) => {
        const next = new Set(prev);
        let changed = false;
        for (const id of deletedIds) {
          if (next.delete(id)) changed = true;
        }
        return changed ? next : prev;
      });
    }

    if (!isAllTime && earliestIncoming) {
      if (!activeViewedMonth || !months.includes(activeViewedMonth)) {
        setViewedMonth(earliestIncoming);
      }
    }
  };

  const handleOpenAutomationForRule = (automationId: string | null) => {
    if (!isAdmin) return;
    setFocusedAutomationId(automationId);
    setAutomationModalOpen(true);
  };

  const handleRequestEditTransaction = (tx: Transaction) => {
    if (tx.deficitBankTxId) {
      return;
    }
    if (tx.automationId) {
      handleOpenAutomationForRule(tx.automationId);
      return;
    }
    if (tx.isLoan) {
      const bundle = findConnectedLoanBundle(tx, viewState.transactions);
      setLoanEditState({
        isOpen: true,
        loanGroupId: bundle.loanGroupId,
        inflowTx: bundle.inflowTx,
        dueOutflows: bundle.dueOutflows,
        existingIds: bundle.existingIds,
      });
      return;
    }
    setEditingTx(tx);
    setTxModalOpen(true);
  };

  const handleDeleteTransaction = (id: string) => {
    const activeTransactions = getActiveWorkingState().transactions;
    const currentTarget = activeTransactions.find((t) => t.id === id);
    if (!currentTarget || currentTarget.automationId || currentTarget.deficitBankTxId) return;
    const idsToDelete = new Set<string>([id]);
    if (currentTarget.isLoan && currentTarget.type === 'inflow') {
      const bundle = findConnectedLoanBundle(currentTarget, activeTransactions);
      if (bundle.inflowTx && !bundle.inflowTx.automationId && !bundle.inflowTx.deficitBankTxId) {
        idsToDelete.add(bundle.inflowTx.id);
      }
      for (const due of bundle.dueOutflows) {
        if (!due.automationId && !due.deficitBankTxId) idsToDelete.add(due.id);
      }
    }

    commitStateChange((prev) => {
      const target = prev.transactions.find((t) => t.id === id);
      if (!target || target.automationId || target.deficitBankTxId) return prev;
      const prevIdsToDelete = new Set<string>(idsToDelete);
      if (target.isLoan && target.type === 'inflow') {
        const bundle = findConnectedLoanBundle(target, prev.transactions);
        if (bundle.inflowTx && !bundle.inflowTx.automationId && !bundle.inflowTx.deficitBankTxId) {
          prevIdsToDelete.add(bundle.inflowTx.id);
        }
        for (const due of bundle.dueOutflows) {
          if (!due.automationId && !due.deficitBankTxId) prevIdsToDelete.add(due.id);
        }
      }

      let nextSuppressed = prev.suppressedSalaryMonths ?? [];
      const linkedFinIdsToDelete = new Set<string>();
      for (const tx of prev.transactions) {
        if (tx.automationId || tx.deficitBankTxId) {
          prevIdsToDelete.delete(tx.id);
          continue;
        }
        if (prevIdsToDelete.has(tx.id)) {
          if (tx.salaryId) {
            const key = `${tx.salaryId}:${tx.date.slice(0, 7)}`;
            if (!nextSuppressed.includes(key)) {
              nextSuppressed = [...nextSuppressed, key];
            }
          }
          if (tx.linkedFinanceTxId) {
            linkedFinIdsToDelete.add(tx.linkedFinanceTxId);
          }
        }
      }
      if (prevIdsToDelete.size === 0) return prev;

      const prevFinList = prev.financeTransactions ?? [];
      for (const ft of prevFinList) {
        if (
          (ft.linkedCashflowTxId && prevIdsToDelete.has(ft.linkedCashflowTxId)) ||
          (ft.cashLoanInflowTxId && prevIdsToDelete.has(ft.cashLoanInflowTxId))
        ) {
          linkedFinIdsToDelete.add(ft.id);
        }
      }
      if (linkedFinIdsToDelete.size > 0) {
        for (const ft of prevFinList) {
          if (linkedFinIdsToDelete.has(ft.id) && ft.pairedEntryId) {
            linkedFinIdsToDelete.add(ft.pairedEntryId);
          } else if (ft.pairedEntryId && linkedFinIdsToDelete.has(ft.pairedEntryId)) {
            linkedFinIdsToDelete.add(ft.id);
          }
        }
      }

      return {
        ...prev,
        suppressedSalaryMonths: nextSuppressed,
        transactions: prev.transactions.filter((t) => !prevIdsToDelete.has(t.id)),
        financeTransactions:
          linkedFinIdsToDelete.size > 0
            ? prevFinList.filter((ft) => !linkedFinIdsToDelete.has(ft.id))
            : prevFinList,
      };
    });
    setSelectedIds((prev) => {
      let changed = false;
      const next = new Set(prev);
      for (const delId of idsToDelete) {
        if (next.delete(delId)) changed = true;
      }
      return changed ? next : prev;
    });
  };

  const handleDeleteSelected = () => {
    if (selectedIds.size === 0) return;
    const activeTransactions = getActiveWorkingState().transactions;
    const idsToDelete = new Set<string>();
    for (const t of activeTransactions) {
      if (!selectedIds.has(t.id) || t.automationId || t.deficitBankTxId) continue;
      idsToDelete.add(t.id);
      if (t.isLoan && t.type === 'inflow') {
        const bundle = findConnectedLoanBundle(t, activeTransactions);
        if (bundle.inflowTx && !bundle.inflowTx.automationId && !bundle.inflowTx.deficitBankTxId) {
          idsToDelete.add(bundle.inflowTx.id);
        }
        for (const due of bundle.dueOutflows) {
          if (!due.automationId && !due.deficitBankTxId) idsToDelete.add(due.id);
        }
      }
    }
    if (idsToDelete.size === 0) {
      setSelectedIds(new Set());
      return;
    }

    commitStateChange((prev) => {
      const prevIdsToDelete = new Set<string>(idsToDelete);
      let nextSuppressed = prev.suppressedSalaryMonths ?? [];
      const toSuppress = new Set(nextSuppressed);
      for (const t of prev.transactions) {
        if (t.automationId || t.deficitBankTxId) {
          prevIdsToDelete.delete(t.id);
          continue;
        }
        if (selectedIds.has(t.id) && t.isLoan && t.type === 'inflow') {
          const bundle = findConnectedLoanBundle(t, prev.transactions);
          if (bundle.inflowTx && !bundle.inflowTx.automationId && !bundle.inflowTx.deficitBankTxId) {
            prevIdsToDelete.add(bundle.inflowTx.id);
          }
          for (const due of bundle.dueOutflows) {
            if (!due.automationId && !due.deficitBankTxId) prevIdsToDelete.add(due.id);
          }
        }
      }
      const linkedFinIdsToDelete = new Set<string>();
      for (const t of prev.transactions) {
        if (prevIdsToDelete.has(t.id)) {
          if (t.salaryId) {
            toSuppress.add(`${t.salaryId}:${t.date.slice(0, 7)}`);
          }
          if (t.linkedFinanceTxId) {
            linkedFinIdsToDelete.add(t.linkedFinanceTxId);
          }
        }
      }
      if (prevIdsToDelete.size === 0) return prev;
      nextSuppressed = Array.from(toSuppress);

      const prevFinList = prev.financeTransactions ?? [];
      for (const ft of prevFinList) {
        if (ft.linkedCashflowTxId && prevIdsToDelete.has(ft.linkedCashflowTxId)) {
          linkedFinIdsToDelete.add(ft.id);
        }
      }
      if (linkedFinIdsToDelete.size > 0) {
        for (const ft of prevFinList) {
          if (linkedFinIdsToDelete.has(ft.id) && ft.pairedEntryId) {
            linkedFinIdsToDelete.add(ft.pairedEntryId);
          } else if (ft.pairedEntryId && linkedFinIdsToDelete.has(ft.pairedEntryId)) {
            linkedFinIdsToDelete.add(ft.id);
          }
        }
      }

      return {
        ...prev,
        suppressedSalaryMonths: nextSuppressed,
        transactions: prev.transactions.filter((t) => !prevIdsToDelete.has(t.id)),
        financeTransactions:
          linkedFinIdsToDelete.size > 0
            ? prevFinList.filter((ft) => !linkedFinIdsToDelete.has(ft.id))
            : prevFinList,
      };
    });
    setSelectedIds(new Set());
  };

  const handleToggleHide = (id: string) => {
    commitStateChange((prev) => {
      const target = prev.transactions.find((t) => t.id === id);
      if (!target || target.deficitBankTxId) return prev;

      let targetIds = [id];
      if (target.isLoan && target.type === 'inflow') {
        const bundle = findConnectedLoanBundle(target, prev.transactions);
        targetIds = Array.from(
          new Set([
            id,
            ...(bundle.inflowTx ? [bundle.inflowTx.id] : []),
            ...bundle.dueOutflows.map((d) => d.id),
          ])
        );
      }

      const targetIdSet = new Set(targetIds);
      const shouldHide = target.hidden !== true;

      // Collect any Finance entries linked to these Cashflow transactions (plus paired bank deductions)
      const linkedFinIds = new Set<string>();
      for (const t of prev.transactions) {
        if (targetIdSet.has(t.id) && t.linkedFinanceTxId) {
          linkedFinIds.add(t.linkedFinanceTxId);
        }
      }
      const prevFinList = prev.financeTransactions ?? [];
      for (const ft of prevFinList) {
        if (ft.linkedCashflowTxId && targetIdSet.has(ft.linkedCashflowTxId)) {
          linkedFinIds.add(ft.id);
        }
      }
      if (linkedFinIds.size > 0) {
        for (const ft of prevFinList) {
          if (linkedFinIds.has(ft.id) && ft.pairedEntryId) {
            linkedFinIds.add(ft.pairedEntryId);
          } else if (ft.pairedEntryId && linkedFinIds.has(ft.pairedEntryId)) {
            linkedFinIds.add(ft.id);
          }
        }
      }

      return {
        ...prev,
        transactions: prev.transactions.map((t) => {
          if (!targetIdSet.has(t.id)) return t;
          if (shouldHide) {
            return { ...t, hidden: true };
          }
          if (t.hidden !== undefined) {
            const { hidden: _removed, ...rest } = t;
            return rest;
          }
          return t;
        }),
        financeTransactions:
          linkedFinIds.size > 0
            ? prevFinList.map((ft) => {
                if (!linkedFinIds.has(ft.id)) return ft;
                if (shouldHide) {
                  return { ...ft, hidden: true };
                }
                if (ft.hidden !== undefined) {
                  const { hidden: _removed, ...rest } = ft;
                  return rest;
                }
                return ft;
              })
            : prevFinList,
      };
    });
  };

  const handleToggleHeart = (id: string) => {
    commitStateChange((prev) => {
      const target = prev.transactions.find((t) => t.id === id);
      if (!target || target.deficitBankTxId) return prev;
      return {
        ...prev,
        transactions: prev.transactions.map((t) => {
          if (t.id !== id) return t;
          if (t.hearted) {
            const { hearted: _removed, ...rest } = t;
            return rest;
          }
          return { ...t, hearted: true };
        }),
      };
    });
  };

  // Profile & Salary Handlers (Me Tab)
  const handleUpdateProfile = (profile: UserProfile) => {
    commitStateChange((prev) => ({
      ...prev,
      profile,
    }));
  };

  const handleSaveSalary = (salary: SalaryConfig) => {
    const currentTodayKey = getTodayDateKey();
    commitStateChange((prev) => {
      const currentSalaries = prev.salaries ?? [];
      const exists = currentSalaries.some((s) => s.id === salary.id);
      const nextSalaries = exists
        ? currentSalaries.map((s) => (s.id === salary.id ? salary : s))
        : [...currentSalaries, salary];

      const updatedState: LedgerState = {
        ...prev,
        salaries: nextSalaries,
      };
      return autoAssignLedgerTransactions(
        syncSalaryTransactions(updatedState, currentTodayKey, activeViewedMonth)
      );
    });
  };

  const handleDeleteSalary = (salaryId: string) => {
    const currentTodayKey = getTodayDateKey();
    commitStateChange((prev) => deleteSalaryRule(prev, salaryId, currentTodayKey));
  };

  const handleSaveApp = (app: UserApp) => {
    const currentTodayKey = getTodayDateKey();
    commitStateChange((prev) => {
      const currentApps = prev.apps ?? [];
      const exists = currentApps.some((a) => a.id === app.id);
      const nextApps = exists
        ? currentApps.map((a) => (a.id === app.id ? app : a))
        : [app, ...currentApps];
      const nextState: LedgerState = {
        ...prev,
        apps: nextApps,
      };
      return (nextState.businessLoans?.length ?? 0) > 0
        ? syncBusinessLoans(nextState, currentTodayKey)
        : nextState;
    });
  };

  const handleDeleteApp = (appId: string) => {
    const currentTodayKey = getTodayDateKey();
    commitStateChange((prev) => {
      const nextState: LedgerState = {
        ...prev,
        apps: (prev.apps ?? []).filter((a) => a.id !== appId),
        financeTransactions: (prev.financeTransactions ?? []).filter(
          (ft) => ft.bankAppId !== appId
        ),
        ...(prev.defaultSavingsAppId === appId ? { defaultSavingsAppId: undefined } : {}),
      };
      return (nextState.businessLoans?.length ?? 0) > 0
        ? syncBusinessLoans(nextState, currentTodayKey)
        : nextState;
    });
  };

  const handleSetDefaultSavingsApp = (appId: string) => {
    if (!isAdmin) return;
    commitStateChange((prev) => {
      const target = (prev.apps ?? []).find((a) => a.id === appId && a.kind === 'savings');
      if (!target) return prev;
      if (prev.defaultSavingsAppId === appId) return prev;
      return {
        ...prev,
        defaultSavingsAppId: appId,
      };
    });
  };

  const handleSaveCategory = (category: UserCategory) => {
    commitStateChange((prev) => {
      const current = prev.categories ?? [];
      const exists = current.some((c) => c.id === category.id);
      const nextCategories = exists
        ? current.map((c) => (c.id === category.id ? category : c))
        : [category, ...current];
      return {
        ...prev,
        categories: nextCategories,
      };
    });
  };

  const handleDeleteCategory = (categoryId: string) => {
    commitStateChange((prev) => ({
      ...prev,
      categories: (prev.categories ?? []).filter((c) => c.id !== categoryId),
    }));
  };

  const handleSaveFriend = (friend: UserFriend) => {
    const currentTodayKey = getTodayDateKey();
    commitStateChange((prev) => {
      const current = prev.friends ?? [];
      const exists = current.some((f) => f.id === friend.id);
      const nextFriends = exists
        ? current.map((f) => (f.id === friend.id ? friend : f))
        : [friend, ...current];
      const nextState: LedgerState = {
        ...prev,
        friends: nextFriends,
      };
      return (nextState.businessLoans?.length ?? 0) > 0
        ? syncBusinessLoans(nextState, currentTodayKey)
        : nextState;
    });
  };

  const handleDeleteFriend = (friendId: string) => {
    const currentTodayKey = getTodayDateKey();
    commitStateChange((prev) => {
      const nextState: LedgerState = {
        ...prev,
        friends: (prev.friends ?? []).filter((f) => f.id !== friendId),
      };
      return (nextState.businessLoans?.length ?? 0) > 0
        ? syncBusinessLoans(nextState, currentTodayKey)
        : nextState;
    });
  };

  const handleSaveCard = (card: UserCard, linkedAppToCreate?: UserApp | null) => {
    if (!isAdmin) return;
    const currentTodayKey = getTodayDateKey();
    commitStateChange((prev) => {
      const currentApps = prev.apps ?? [];
      const nextApps =
        linkedAppToCreate && !currentApps.some((a) => a.id === linkedAppToCreate.id)
          ? [linkedAppToCreate, ...currentApps]
          : currentApps;

      const currentCards = prev.cards ?? [];
      const exists = currentCards.some((c) => c.id === card.id);
      const nextCards = exists
        ? currentCards.map((c) => (c.id === card.id ? card : c))
        : [card, ...currentCards];

      const nextState: LedgerState = {
        ...prev,
        apps: nextApps,
        cards: nextCards,
      };
      const afterLoans =
        (nextState.businessLoans?.length ?? 0) > 0
          ? syncBusinessLoans(nextState, currentTodayKey)
          : nextState;
      return (afterLoans.sellBusinesses?.length ?? 0) > 0
        ? syncSellBusinesses(afterLoans, currentTodayKey)
        : afterLoans;
    });
  };

  const handleDeleteCard = (cardId: string) => {
    if (!isAdmin) return;
    const currentTodayKey = getTodayDateKey();
    commitStateChange((prev) => {
      const list = prev.financeTransactions ?? [];
      const cardEntryIds = new Set<string>();
      const pairedIds = new Set<string>();
      const linkedCashflowIds = new Set<string>();
      for (const ft of list) {
        if (ft.bankAppId === cardId) {
          cardEntryIds.add(ft.id);
          if (ft.pairedEntryId) pairedIds.add(ft.pairedEntryId);
          if (ft.linkedCashflowTxId) linkedCashflowIds.add(ft.linkedCashflowTxId);
        }
      }
      const nextState: LedgerState = {
        ...prev,
        cards: (prev.cards ?? []).filter((c) => c.id !== cardId),
        transactions: prev.transactions.filter(
          (t) =>
            !linkedCashflowIds.has(t.id) &&
            (!t.linkedFinanceTxId || !cardEntryIds.has(t.linkedFinanceTxId))
        ),
        financeTransactions: list.filter(
          (ft) =>
            !cardEntryIds.has(ft.id) &&
            !pairedIds.has(ft.id) &&
            (!ft.pairedEntryId || !cardEntryIds.has(ft.pairedEntryId))
        ),
      };
      const afterLoans =
        (nextState.businessLoans?.length ?? 0) > 0
          ? syncBusinessLoans(nextState, currentTodayKey)
          : nextState;
      return (afterLoans.sellBusinesses?.length ?? 0) > 0
        ? syncSellBusinesses(afterLoans, currentTodayKey)
        : afterLoans;
    });
  };

  const handleToggleBusinessLoanEnabled = (enabled: boolean) => {
    const currentTodayKey = getTodayDateKey();
    commitStateChange((prev) =>
      syncBusinessLoans(
        {
          ...prev,
          businessLoanEnabled: enabled,
        },
        currentTodayKey
      )
    );
  };

  const handleSaveBusinessLoan = (loan: BusinessLoanRecord) => {
    const currentTodayKey = getTodayDateKey();
    commitStateChange((prev) => {
      const currentLoans = prev.businessLoans ?? [];
      const exists = currentLoans.some((item) => item.id === loan.id);
      const nextLoans = exists
        ? currentLoans.map((item) => (item.id === loan.id ? loan : item))
        : [loan, ...currentLoans];
      return syncBusinessLoans(
        {
          ...prev,
          businessLoans: nextLoans,
        },
        currentTodayKey
      );
    });
  };

  const handleDeleteBusinessLoan = (loanId: string) => {
    const currentTodayKey = getTodayDateKey();
    commitStateChange((prev) =>
      syncBusinessLoans(
        {
          ...prev,
          businessLoans: (prev.businessLoans ?? []).filter((item) => item.id !== loanId),
        },
        currentTodayKey
      )
    );
  };

  const handleSaveSellBusiness = (business: SellBusinessRecord) => {
    const currentTodayKey = getTodayDateKey();
    commitStateChange((prev) => {
      const currentList = prev.sellBusinesses ?? [];
      const exists = currentList.some((item) => item.id === business.id);
      const nextList = exists
        ? currentList.map((item) => (item.id === business.id ? business : item))
        : [...currentList, business];
      return syncSellBusinesses(
        {
          ...prev,
          sellBusinesses: nextList,
        },
        currentTodayKey
      );
    });
  };

  const handleDeleteSellBusiness = (businessId: string) => {
    const currentTodayKey = getTodayDateKey();
    commitStateChange((prev) =>
      syncSellBusinesses(
        {
          ...prev,
          sellBusinesses: (prev.sellBusinesses ?? []).filter((item) => item.id !== businessId),
        },
        currentTodayKey
      )
    );
  };

  const handleToggleCalendarEnabled = (enabled: boolean) => {
    const currentTodayKey = getTodayDateKey();
    commitStateChange((prev) =>
      syncCalendarTransactions(
        {
          ...prev,
          calendarEnabled: enabled,
        },
        currentTodayKey
      )
    );
  };

  const handleSaveCalendarEvent = (event: CalendarEvent) => {
    const currentTodayKey = getTodayDateKey();
    commitStateChange((prev) => {
      const currentEvents = prev.calendarEvents ?? [];
      const exists = currentEvents.some((item) => item.id === event.id);
      const nextEvents = exists
        ? currentEvents.map((item) => (item.id === event.id ? event : item))
        : [event, ...currentEvents];
      return syncCalendarTransactions(
        {
          ...prev,
          ...(event.reflectInCashflow ? { calendarEnabled: true } : {}),
          calendarEvents: nextEvents,
        },
        currentTodayKey
      );
    });
  };

  const handleDeleteCalendarEvent = (eventId: string) => {
    const currentTodayKey = getTodayDateKey();
    commitStateChange((prev) =>
      syncCalendarTransactions(
        {
          ...prev,
          calendarEvents: (prev.calendarEvents ?? []).filter((item) => item.id !== eventId),
        },
        currentTodayKey
      )
    );
  };

  const handleAddTransactionForDate = (dateKey: string) => {
    setEditingTx(null);
    setTxModalInitialDate(dateKey);
    setTxModalOpen(true);
  };

  const handlePayCreditCard = (payload: {
    card: UserCard;
    amount: number;
    date: string;
    paymentSourceAppId?: string;
    description?: string;
  }) => {
    if (!isAdmin) return;
    const currentTodayKey = getTodayDateKey();
    const resolvedDesc = payload.description?.trim() || `${payload.card.name} Payment`;
    handleSaveTransaction({
      date: payload.date,
      description: resolvedDesc,
      type: 'outflow',
      amount: payload.amount,
      status: payload.date <= currentTodayKey ? 'confirmed' : 'pending',
      ...(payload.paymentSourceAppId
        ? { sourceKind: 'app', sourceId: payload.paymentSourceAppId }
        : {}),
      cardPaymentForCardId: payload.card.id,
    });
  };

  const handleSaveFinanceTransactions = (txs: FinanceBankTransaction[]) => {
    if (!isAdmin || txs.length === 0) return;
    commitStateChange((prev) => {
      const current = prev.financeTransactions ?? [];
      const incomingById = new Map(txs.map((item) => [item.id, item]));
      const updated = current.map((item) => incomingById.get(item.id) ?? item);
      const existingIds = new Set(current.map((item) => item.id));
      const newItems = txs.filter((item) => !existingIds.has(item.id));
      return {
        ...prev,
        financeTransactions: [...newItems, ...updated],
      };
    });
  };

  // Create or edit a Credit Card Charge (Credit purchase OR Cash Loan, single or multi-term with optional add-on interest)
  // - Credit mode: mirrors ONLY the due-date outflow(s) to Cashflow (never the happening transaction).
  // - Cash Loan mode: adds a Cashflow inflow on the happening date (+ optional Savings Bank deposit in Finance)
  //   AND mirrors all due-date outflow(s) to both Finance and Cashflow.
  const handleSaveCreditCardCharge = (payload: {
    id?: string;
    replaceGroupId?: string;
    card: UserCard;
    amount: number;
    interestPct?: number;
    terms?: number;
    date: string;
    description?: string;
    categoryLabel: string;
    sourceKind?: TransactionSourceKind;
    sourceId?: string;
    isCashLoan?: boolean;
    cashLoanDepositBankId?: string;
  }) => {
    if (!isAdmin) return;
    const currentTodayKey = getTodayDateKey();
    const isCashLoan = payload.isCashLoan === true;
    const depositBankId =
      isCashLoan && payload.cashLoanDepositBankId?.trim()
        ? payload.cashLoanDepositBankId.trim()
        : undefined;
    const interestPct =
      payload.interestPct !== undefined && Number.isFinite(payload.interestPct) && payload.interestPct >= 0
        ? payload.interestPct
        : 0;
    const terms =
      payload.terms !== undefined && Number.isFinite(payload.terms) && payload.terms >= 1
        ? Math.min(120, Math.floor(payload.terms))
        : 1;
    const principalAmount = Math.round(payload.amount * 100) / 100;
    const schedule = computeCreditCardInstallmentSchedule(
      payload.card,
      payload.date,
      principalAmount,
      interestPct,
      terms
    );
    const trimmedDesc = (payload.description ?? '').trim().slice(0, 300);
    const categoryLabel = isCashLoan
      ? (payload.categoryLabel && payload.categoryLabel !== 'Card Charge'
          ? payload.categoryLabel
          : 'Cash Loan'
        ).slice(0, 60)
      : (payload.categoryLabel || 'Card Charge').trim().slice(0, 60) || 'Card Charge';
    const baseCashflowDesc =
      trimmedDesc ||
      (isCashLoan
        ? `${payload.card.name} Cash Loan`
        : categoryLabel !== 'Card Charge'
          ? `${payload.card.name} · ${categoryLabel}`
          : `${payload.card.name} Charge`);

    commitStateChange((prev) => {
      const currentFinTxs = prev.financeTransactions ?? [];
      let replacedFinEntries: FinanceBankTransaction[] = [];
      if (payload.replaceGroupId) {
        replacedFinEntries = currentFinTxs
          .filter(
            (ft) =>
              ft.installmentGroupId === payload.replaceGroupId && ft.bankAppId === payload.card.id
          )
          .sort((a, b) => (a.installmentIndex ?? 0) - (b.installmentIndex ?? 0));
      } else if (payload.id) {
        const single = currentFinTxs.find((ft) => ft.id === payload.id);
        if (single) replacedFinEntries = [single];
      }

      const replacedFinIds = new Set(replacedFinEntries.map((ft) => ft.id));
      // Also collect any paired Savings Bank Cash Loan deposit entry belonging to the replaced charge(s)
      let prevBankDepositFin: FinanceBankTransaction | undefined;
      for (const ft of replacedFinEntries) {
        if (ft.pairedEntryId) {
          replacedFinIds.add(ft.pairedEntryId);
          if (!prevBankDepositFin) {
            prevBankDepositFin = currentFinTxs.find((item) => item.id === ft.pairedEntryId);
          }
        }
      }
      for (const ft of currentFinTxs) {
        if (ft.pairedEntryId && replacedFinIds.has(ft.pairedEntryId)) {
          replacedFinIds.add(ft.id);
          if (!prevBankDepositFin) prevBankDepositFin = ft;
        }
      }

      let prevCashLoanInflowId: string | undefined;
      const replacedCashflowIds = new Set<string>();
      for (const ft of replacedFinEntries) {
        if (ft.linkedCashflowTxId) replacedCashflowIds.add(ft.linkedCashflowTxId);
        if (ft.cashLoanInflowTxId) {
          replacedCashflowIds.add(ft.cashLoanInflowTxId);
          if (!prevCashLoanInflowId) prevCashLoanInflowId = ft.cashLoanInflowTxId;
        }
      }
      if (prevBankDepositFin?.linkedCashflowTxId) {
        replacedCashflowIds.add(prevBankDepositFin.linkedCashflowTxId);
        if (!prevCashLoanInflowId) prevCashLoanInflowId = prevBankDepositFin.linkedCashflowTxId;
      }
      for (const t of prev.transactions) {
        if (t.linkedFinanceTxId && replacedFinIds.has(t.linkedFinanceTxId)) {
          replacedCashflowIds.add(t.id);
        }
      }

      const existingCashflowById = new Map(prev.transactions.map((t) => [t.id, t]));
      const now = Date.now();
      const installmentGroupId =
        schedule.terms > 1 || isCashLoan
          ? payload.replaceGroupId ?? createTransactionId()
          : undefined;
      const isHidden =
        replacedFinEntries.length > 0 && replacedFinEntries.every((ft) => ft.hidden === true);

      const resolvedDepositBank = depositBankId
        ? (prev.apps ?? []).find((a) => a.id === depositBankId && a.kind === 'savings')
        : undefined;
      const cashLoanInflowTxId = isCashLoan
        ? prevCashLoanInflowId ?? createTransactionId()
        : undefined;
      const bankDepositFinId =
        isCashLoan && resolvedDepositBank
          ? prevBankDepositFin?.id ?? createTransactionId()
          : undefined;

      const newFinEntries: FinanceBankTransaction[] = [];
      const newCashflowEntries: Transaction[] = [];

      schedule.items.forEach((item, idx) => {
        const prevFin = replacedFinEntries[idx];
        const financeId = prevFin?.id ?? createTransactionId();
        const cashflowId = prevFin?.linkedCashflowTxId ?? createTransactionId();
        const existingCashflow = existingCashflowById.get(cashflowId);

        const suffixParts: string[] = [];
        if (schedule.terms > 1) {
          suffixParts.push(`${item.termIndex}/${schedule.terms}`);
        }
        if (schedule.interestPct > 0) {
          suffixParts.push(`+${schedule.interestPct}%`);
        }
        const suffix = suffixParts.length > 0 ? ` (${suffixParts.join(' · ')})` : '';

        const cashLoanDueLabel =
          schedule.terms > 1 ? `Due ${item.termIndex}/${schedule.terms}` : 'Due';
        const cashLoanInterestLabel =
          schedule.interestPct > 0 ? ` · +${schedule.interestPct}%` : '';

        const entryNote = trimmedDesc
          ? `${trimmedDesc}${suffix}`.slice(0, 300)
          : suffix
            ? `${categoryLabel}${suffix}`.slice(0, 300)
            : undefined;
        const cashflowDescription = isCashLoan
          ? `${baseCashflowDesc} (${cashLoanDueLabel}${cashLoanInterestLabel})`.slice(0, 300)
          : `${baseCashflowDesc}${suffix}`.slice(0, 300);

        newFinEntries.push({
          id: financeId,
          bankAppId: payload.card.id,
          date: payload.date,
          dueDate: item.dueDate,
          type: 'outflow',
          category: categoryLabel,
          amount: item.dueAmount,
          delta: -item.dueAmount,
          linkedCashflowTxId: cashflowId,
          principalAmount: schedule.totalPrincipal,
          installmentTerms: schedule.terms,
          installmentIndex: item.termIndex,
          ...(installmentGroupId ? { installmentGroupId } : {}),
          ...(schedule.interestPct > 0 ? { interestPct: schedule.interestPct } : {}),
          ...(entryNote ? { note: entryNote } : {}),
          ...(payload.sourceKind && payload.sourceId
            ? { sourceKind: payload.sourceKind, sourceId: payload.sourceId }
            : {}),
          ...(isCashLoan ? { isCashLoan: true } : {}),
          ...(resolvedDepositBank ? { cashLoanDepositBankId: resolvedDepositBank.id } : {}),
          ...(cashLoanInflowTxId ? { cashLoanInflowTxId } : {}),
          ...(idx === 0 && bankDepositFinId ? { pairedEntryId: bankDepositFinId } : {}),
          ...(isHidden ? { hidden: true } : {}),
          createdAt: prevFin?.createdAt ?? now + idx,
        });

        const nextCashflowEntry: Transaction = {
          ...(existingCashflow ? existingCashflow : {}),
          id: cashflowId,
          date: item.dueDate,
          description: cashflowDescription,
          type: 'outflow',
          amount: item.dueAmount,
          status:
            existingCashflow && existingCashflow.date === item.dueDate
              ? existingCashflow.status
              : item.dueDate <= currentTodayKey
                ? 'confirmed'
                : 'pending',
          cardId: payload.card.id,
          linkedFinanceTxId: financeId,
          ...(isCashLoan
            ? {
                isLoan: true,
                ...(installmentGroupId ? { loanGroupId: installmentGroupId } : {}),
                loanPrincipalAmount: schedule.totalPrincipal,
                loanTerms: schedule.terms,
                ...(schedule.interestPct > 0 ? { loanInterestPct: schedule.interestPct } : {}),
              }
            : {}),
          createdAt: existingCashflow?.createdAt ?? now + idx,
        };
        if (payload.sourceKind && payload.sourceId) {
          nextCashflowEntry.sourceKind = payload.sourceKind;
          nextCashflowEntry.sourceId = payload.sourceId;
        } else {
          delete nextCashflowEntry.sourceKind;
          delete nextCashflowEntry.sourceId;
        }
        if (!isCashLoan) {
          delete nextCashflowEntry.isLoan;
          delete nextCashflowEntry.loanGroupId;
          delete nextCashflowEntry.loanPrincipalAmount;
          delete nextCashflowEntry.loanTerms;
          delete nextCashflowEntry.loanInterestPct;
        }
        delete nextCashflowEntry.isCardCreditCharge;
        if (isHidden) {
          nextCashflowEntry.hidden = true;
        } else {
          delete nextCashflowEntry.hidden;
        }
        newCashflowEntries.push(nextCashflowEntry);
      });

      // Cash Loan: add happening-date Cashflow inflow (+ paired Finance deposit on chosen Savings Bank)
      const firstCardChargeId = newFinEntries[0]?.id;
      if (isCashLoan && cashLoanInflowTxId && firstCardChargeId) {
        const existingInflow = existingCashflowById.get(cashLoanInflowTxId);
        const inflowDesc = trimmedDesc
          ? `${trimmedDesc} (${payload.card.name} Cash Loan)`.slice(0, 300)
          : `${payload.card.name} Cash Loan`;

        const cashInflowEntry: Transaction = {
          ...(existingInflow ? existingInflow : {}),
          id: cashLoanInflowTxId,
          date: payload.date,
          description: inflowDesc,
          type: 'inflow',
          amount: schedule.totalPrincipal,
          status:
            existingInflow && existingInflow.date === payload.date
              ? existingInflow.status
              : payload.date <= currentTodayKey
                ? 'confirmed'
                : 'pending',
          isLoan: true,
          ...(installmentGroupId ? { loanGroupId: installmentGroupId } : {}),
          loanPrincipalAmount: schedule.totalPrincipal,
          loanTerms: schedule.terms,
          ...(schedule.interestPct > 0 ? { loanInterestPct: schedule.interestPct } : {}),
          linkedFinanceTxId: firstCardChargeId,
          createdAt: existingInflow?.createdAt ?? now,
        };

        if (resolvedDepositBank) {
          cashInflowEntry.sourceKind = 'app';
          cashInflowEntry.sourceId = resolvedDepositBank.id;
        } else if (payload.sourceKind && payload.sourceId) {
          cashInflowEntry.sourceKind = payload.sourceKind;
          cashInflowEntry.sourceId = payload.sourceId;
        } else {
          delete cashInflowEntry.sourceKind;
          delete cashInflowEntry.sourceId;
        }
        delete cashInflowEntry.cardId;
        delete cashInflowEntry.isCardCreditCharge;
        if (isHidden) {
          cashInflowEntry.hidden = true;
        } else {
          delete cashInflowEntry.hidden;
        }
        newCashflowEntries.push(cashInflowEntry);

        if (resolvedDepositBank && bankDepositFinId) {
          const bankDepositNote = trimmedDesc
            ? `${payload.card.name} · ${trimmedDesc}`.slice(0, 300)
            : `From ${payload.card.name}`;
          newFinEntries.push({
            id: bankDepositFinId,
            bankAppId: resolvedDepositBank.id,
            date: payload.date,
            type: 'inflow',
            category: 'Cash Loan',
            amount: schedule.totalPrincipal,
            delta: schedule.totalPrincipal,
            note: bankDepositNote,
            pairedEntryId: firstCardChargeId,
            linkedCashflowTxId: cashLoanInflowTxId,
            isCashLoan: true,
            cashLoanDepositBankId: resolvedDepositBank.id,
            cashLoanInflowTxId,
            ...(isHidden ? { hidden: true } : {}),
            createdAt: prevBankDepositFin?.createdAt ?? now,
          });
        }
      }

      const keptFinList =
        replacedFinIds.size > 0
          ? currentFinTxs.filter((ft) => !replacedFinIds.has(ft.id))
          : currentFinTxs;
      const keptTransactions =
        replacedCashflowIds.size > 0
          ? prev.transactions.filter((t) => !replacedCashflowIds.has(t.id))
          : prev.transactions;

      const latestCard =
        (prev.cards ?? []).find((c) => c.id === payload.card.id) ?? payload.card;
      const shouldSyncCashflow = isCardCashflowSyncActive(prev, latestCard);
      const nextFinList = [...newFinEntries, ...keptFinList];
      const nextTransactions = shouldSyncCashflow
        ? [...keptTransactions, ...newCashflowEntries]
        : keptTransactions;

      let nextRootMonth = prev.rootMonth;
      let nextRootDate = prev.rootDate;
      let nextRootBalance = prev.rootBalance;
      const nextManualOverrides = { ...prev.manualOverrides };
      const nextStartingDates = { ...(prev.startingDates ?? {}) };

      if (shouldSyncCashflow) {
        const candidateMonths = schedule.items.map((item) => item.dueDate.slice(0, 7));
        if (isCashLoan) {
          candidateMonths.push(payload.date.slice(0, 7));
        }
        const earliestMonth = minMonth(candidateMonths);
        const prevRoot = prev.rootMonth;
        const isEarlierThanRoot = prevRoot ? compareMonths(earliestMonth, prevRoot) < 0 : false;
        nextRootMonth = prevRoot ? minMonth([prevRoot, earliestMonth]) : earliestMonth;

        if (isEarlierThanRoot && prevRoot) {
          if (nextManualOverrides[prevRoot] === undefined && prev.rootBalance !== 0) {
            nextManualOverrides[prevRoot] = prev.rootBalance;
          }
          if (prev.rootDate && !nextStartingDates[prevRoot]) {
            nextStartingDates[prevRoot] = prev.rootDate;
          }
          nextRootBalance = 0;
          nextRootDate = undefined;
        }
      }

      return {
        ...prev,
        rootMonth: nextRootMonth,
        rootDate: nextRootDate,
        rootBalance: nextRootBalance,
        manualOverrides: nextManualOverrides,
        startingDates: nextStartingDates,
        transactions: nextTransactions,
        financeTransactions: nextFinList,
      };
    });
  };

  // Create (isolated-first) or edit a Credit Card Payment; mirrors edits if already logged to Cashflow
  const handleSaveCreditCardPayment = (payload: {
    id?: string;
    card: UserCard;
    paymentSourceBankId: string;
    amount: number;
    date: string;
    note?: string;
  }) => {
    if (!isAdmin) return;
    const currentTodayKey = getTodayDateKey();
    const amount = Math.round(payload.amount * 100) / 100;
    const trimmedNote = (payload.note ?? '').trim().slice(0, 300);
    const bankDeductionNote = trimmedNote
      ? `${payload.card.name} · ${trimmedNote}`.slice(0, 300)
      : `${payload.card.name} Payment`.slice(0, 300);
    const cashflowDesc = trimmedNote
      ? `${payload.card.name} Payment · ${trimmedNote}`.slice(0, 300)
      : `${payload.card.name} Payment`.slice(0, 300);

    commitStateChange((prev) => {
      const currentFinTxs = prev.financeTransactions ?? [];
      const existingPayment = payload.id
        ? currentFinTxs.find((ft) => ft.id === payload.id)
        : undefined;
      const now = Date.now();
      const cardPaymentId = existingPayment?.id ?? createTransactionId();
      const bankDeductionId = existingPayment?.pairedEntryId ?? createTransactionId();
      const existingBankDeduction = currentFinTxs.find((ft) => ft.id === bankDeductionId);
      const isHidden = existingPayment?.hidden === true;
      const linkedCashflowId = existingPayment?.linkedCashflowTxId;

      const nextCardPayment: FinanceBankTransaction = {
        id: cardPaymentId,
        bankAppId: payload.card.id,
        date: payload.date,
        type: 'inflow',
        category: 'Card Payment',
        amount,
        delta: amount,
        paymentSourceAppId: payload.paymentSourceBankId,
        pairedEntryId: bankDeductionId,
        ...(trimmedNote ? { note: trimmedNote } : {}),
        ...(linkedCashflowId ? { linkedCashflowTxId: linkedCashflowId } : {}),
        ...(isHidden ? { hidden: true } : {}),
        createdAt: existingPayment?.createdAt ?? now,
      };

      const nextBankDeduction: FinanceBankTransaction = {
        id: bankDeductionId,
        bankAppId: payload.paymentSourceBankId,
        date: payload.date,
        type: 'outflow',
        category: 'Card Payment',
        amount,
        delta: -amount,
        pairedEntryId: cardPaymentId,
        note: bankDeductionNote,
        ...(isHidden ? { hidden: true } : {}),
        createdAt: existingBankDeduction?.createdAt ?? now + 1,
      };

      const nextFinMap = new Map<string, FinanceBankTransaction>([
        [cardPaymentId, nextCardPayment],
        [bankDeductionId, nextBankDeduction],
      ]);
      const existingIds = new Set(currentFinTxs.map((ft) => ft.id));
      const updatedFinList = currentFinTxs.map((ft) => nextFinMap.get(ft.id) ?? ft);
      const newFinItems = [nextCardPayment, nextBankDeduction].filter(
        (ft) => !existingIds.has(ft.id)
      );
      const nextFinList = [...newFinItems, ...updatedFinList];

      let nextTransactions = prev.transactions;
      let nextRootMonth = prev.rootMonth;
      let nextRootDate = prev.rootDate;
      let nextRootBalance = prev.rootBalance;
      const nextManualOverrides = { ...prev.manualOverrides };
      const nextStartingDates = { ...(prev.startingDates ?? {}) };

      const latestCard =
        (prev.cards ?? []).find((c) => c.id === payload.card.id) ?? payload.card;
      const shouldSyncCashflow = isCardCashflowSyncActive(prev, latestCard);
      if (linkedCashflowId && shouldSyncCashflow) {
        const payMonth = payload.date.slice(0, 7);
        const prevRoot = prev.rootMonth;
        const isEarlierThanRoot = prevRoot ? compareMonths(payMonth, prevRoot) < 0 : false;
        nextRootMonth = prevRoot ? minMonth([prevRoot, payMonth]) : payMonth;
        if (isEarlierThanRoot && prevRoot) {
          if (nextManualOverrides[prevRoot] === undefined && prev.rootBalance !== 0) {
            nextManualOverrides[prevRoot] = prev.rootBalance;
          }
          if (prev.rootDate && !nextStartingDates[prevRoot]) {
            nextStartingDates[prevRoot] = prev.rootDate;
          }
          nextRootBalance = 0;
          nextRootDate = undefined;
        }

        nextTransactions = prev.transactions.map((t) => {
          if (t.id !== linkedCashflowId) return t;
          const nextTx: Transaction = {
            ...t,
            date: payload.date,
            description: cashflowDesc,
            type: 'outflow',
            amount,
            status:
              t.date === payload.date
                ? t.status
                : payload.date <= currentTodayKey
                  ? 'confirmed'
                  : 'pending',
            sourceKind: 'app',
            sourceId: payload.paymentSourceBankId,
            cardPaymentForCardId: payload.card.id,
            linkedFinanceTxId: cardPaymentId,
          };
          if (isHidden) {
            nextTx.hidden = true;
          } else {
            delete nextTx.hidden;
          }
          return nextTx;
        });
      }

      return {
        ...prev,
        rootMonth: nextRootMonth,
        rootDate: nextRootDate,
        rootBalance: nextRootBalance,
        manualOverrides: nextManualOverrides,
        startingDates: nextStartingDates,
        transactions: nextTransactions,
        financeTransactions: nextFinList,
      };
    });
  };

  // Toggle whether an isolated Credit Card Payment is logged in main Cashflow
  const handleTogglePaymentCashflowSync = (paymentId: string) => {
    if (!isAdmin) return;
    const currentTodayKey = getTodayDateKey();
    commitStateChange((prev) => {
      const currentFinTxs = prev.financeTransactions ?? [];
      const entry = currentFinTxs.find((ft) => ft.id === paymentId);
      if (!entry || entry.delta <= 0) return prev;

      if (entry.linkedCashflowTxId) {
        const cashflowIdToRemove = entry.linkedCashflowTxId;
        return {
          ...prev,
          transactions: prev.transactions.filter(
            (t) => t.id !== cashflowIdToRemove && t.linkedFinanceTxId !== entry.id
          ),
          financeTransactions: currentFinTxs.map((ft) => {
            if (ft.id !== entry.id) return ft;
            const { linkedCashflowTxId: _removed, ...rest } = ft;
            return rest;
          }),
        };
      }

      const card = (prev.cards ?? []).find((c) => c.id === entry.bankAppId);
      const cardName = card?.name ?? 'Credit Card';
      const cashflowDesc = entry.note
        ? `${cardName} Payment · ${entry.note}`.slice(0, 300)
        : `${cardName} Payment`.slice(0, 300);
      const cashflowId = createTransactionId();
      const payMonth = entry.date.slice(0, 7);

      const newCashflowTx: Transaction = {
        id: cashflowId,
        date: entry.date,
        description: cashflowDesc,
        type: 'outflow',
        amount: entry.amount,
        status: entry.date <= currentTodayKey ? 'confirmed' : 'pending',
        ...(entry.paymentSourceAppId
          ? { sourceKind: 'app' as const, sourceId: entry.paymentSourceAppId }
          : {}),
        cardPaymentForCardId: entry.bankAppId,
        linkedFinanceTxId: entry.id,
        ...(entry.hidden ? { hidden: true } : {}),
        createdAt: Date.now(),
      };

      const prevRoot = prev.rootMonth;
      const isEarlierThanRoot = prevRoot ? compareMonths(payMonth, prevRoot) < 0 : false;
      const nextRootMonth = prevRoot ? minMonth([prevRoot, payMonth]) : payMonth;
      const nextManualOverrides = { ...prev.manualOverrides };
      const nextStartingDates = { ...(prev.startingDates ?? {}) };
      let nextRootBalance = prev.rootBalance;
      let nextRootDate = prev.rootDate;

      if (isEarlierThanRoot && prevRoot) {
        if (nextManualOverrides[prevRoot] === undefined && prev.rootBalance !== 0) {
          nextManualOverrides[prevRoot] = prev.rootBalance;
        }
        if (prev.rootDate && !nextStartingDates[prevRoot]) {
          nextStartingDates[prevRoot] = prev.rootDate;
        }
        nextRootBalance = 0;
        nextRootDate = undefined;
      }

      const shouldSyncCashflow = isCardCashflowSyncActive(prev, card);
      if (!shouldSyncCashflow) {
        return {
          ...prev,
          financeTransactions: currentFinTxs.map((ft) =>
            ft.id === entry.id ? { ...ft, linkedCashflowTxId: cashflowId } : ft
          ),
        };
      }

      return {
        ...prev,
        rootMonth: nextRootMonth,
        rootDate: nextRootDate,
        rootBalance: nextRootBalance,
        manualOverrides: nextManualOverrides,
        startingDates: nextStartingDates,
        transactions: [...prev.transactions, newCashflowTx],
        financeTransactions: currentFinTxs.map((ft) =>
          ft.id === entry.id ? { ...ft, linkedCashflowTxId: cashflowId } : ft
        ),
      };
    });
  };

  // Sync a legacy isolated Credit Card Charge into Cashflow on its computed Due Date
  const handleSyncChargeToCashflow = (chargeId: string) => {
    if (!isAdmin) return;
    const currentTodayKey = getTodayDateKey();
    commitStateChange((prev) => {
      const currentFinTxs = prev.financeTransactions ?? [];
      const entry = currentFinTxs.find((ft) => ft.id === chargeId);
      if (!entry || entry.delta >= 0 || entry.linkedCashflowTxId) return prev;
      const card = (prev.cards ?? []).find((c) => c.id === entry.bankAppId);
      if (!card) return prev;

      const dueDate = entry.dueDate ?? computeCreditCardChargeDueDate(card, entry.date);
      const dueMonth = dueDate.slice(0, 7);
      const cashflowId = createTransactionId();
      const cashflowDescription = (
        entry.note ||
        (entry.category && entry.category !== 'Card Charge'
          ? `${card.name} · ${entry.category}`
          : `${card.name} Charge`)
      ).slice(0, 300);

      const newCashflowTx: Transaction = {
        id: cashflowId,
        date: dueDate,
        description: cashflowDescription,
        type: 'outflow',
        amount: entry.amount,
        status: dueDate <= currentTodayKey ? 'confirmed' : 'pending',
        ...(entry.sourceKind && entry.sourceId
          ? { sourceKind: entry.sourceKind, sourceId: entry.sourceId }
          : {}),
        cardId: card.id,
        linkedFinanceTxId: entry.id,
        ...(entry.hidden ? { hidden: true } : {}),
        createdAt: Date.now(),
      };

      const prevRoot = prev.rootMonth;
      const isEarlierThanRoot = prevRoot ? compareMonths(dueMonth, prevRoot) < 0 : false;
      const nextRootMonth = prevRoot ? minMonth([prevRoot, dueMonth]) : dueMonth;
      const nextManualOverrides = { ...prev.manualOverrides };
      const nextStartingDates = { ...(prev.startingDates ?? {}) };
      let nextRootBalance = prev.rootBalance;
      let nextRootDate = prev.rootDate;

      if (isEarlierThanRoot && prevRoot) {
        if (nextManualOverrides[prevRoot] === undefined && prev.rootBalance !== 0) {
          nextManualOverrides[prevRoot] = prev.rootBalance;
        }
        if (prev.rootDate && !nextStartingDates[prevRoot]) {
          nextStartingDates[prevRoot] = prev.rootDate;
        }
        nextRootBalance = 0;
        nextRootDate = undefined;
      }

      const shouldSyncCashflow = isCardCashflowSyncActive(prev, card);
      if (!shouldSyncCashflow) {
        return {
          ...prev,
          financeTransactions: currentFinTxs.map((ft) =>
            ft.id === entry.id
              ? { ...ft, dueDate, linkedCashflowTxId: cashflowId }
              : ft
          ),
        };
      }

      return {
        ...prev,
        rootMonth: nextRootMonth,
        rootDate: nextRootDate,
        rootBalance: nextRootBalance,
        manualOverrides: nextManualOverrides,
        startingDates: nextStartingDates,
        transactions: [...prev.transactions, newCashflowTx],
        financeTransactions: currentFinTxs.map((ft) =>
          ft.id === entry.id
            ? { ...ft, dueDate, linkedCashflowTxId: cashflowId }
            : ft
        ),
      };
    });
  };

  // Master switch toggle for pausing or re-syncing all direct Credit Card reflections in Cashflow
  const handleToggleCardsCashflowSync = (enabled: boolean) => {
    if (!isAdmin) return;
    const currentTodayKey = getTodayDateKey();
    commitStateChange((prev) =>
      syncCardCashflowReflections(
        {
          ...prev,
          cardsCashflowSyncEnabled: enabled,
          cards: (prev.cards ?? []).map((c) => ({
            ...c,
            cashflowSyncEnabled: enabled,
          })),
        },
        currentTodayKey
      )
    );
  };

  // Per-card switch toggle inside each individual card window
  const handleToggleCardCashflowSync = (cardId: string, enabled: boolean) => {
    if (!isAdmin) return;
    const currentTodayKey = getTodayDateKey();
    commitStateChange((prev) => {
      const nextCards = (prev.cards ?? []).map((c) =>
        c.id === cardId ? { ...c, cashflowSyncEnabled: enabled } : c
      );
      const creditCards = nextCards.filter((c) => c.kind === 'credit');
      const anyCreditEnabled =
        creditCards.length === 0
          ? prev.cardsCashflowSyncEnabled !== false
          : creditCards.some((c) => c.cashflowSyncEnabled !== false);
      return syncCardCashflowReflections(
        {
          ...prev,
          cardsCashflowSyncEnabled: enabled ? true : anyCreditEnabled,
          cards: nextCards,
        },
        currentTodayKey
      );
    });
  };

  // Toggle hidden state on a Finance entry and mirror to paired bank entry + linked Cashflow row
  const handleToggleFinanceTransactionHidden = (txId: string) => {
    if (!isAdmin) return;
    commitStateChange((prev) => {
      const list = prev.financeTransactions ?? [];
      const target = list.find((ft) => ft.id === txId);
      if (!target) return prev;

      const shouldHide = target.hidden !== true;
      const targetFinIds = new Set<string>([txId]);
      if (target.pairedEntryId) targetFinIds.add(target.pairedEntryId);
      for (const ft of list) {
        if (ft.pairedEntryId === txId) targetFinIds.add(ft.id);
      }

      const linkedCashflowIds = new Set<string>();
      for (const ft of list) {
        if (targetFinIds.has(ft.id) && ft.linkedCashflowTxId) {
          linkedCashflowIds.add(ft.linkedCashflowTxId);
        }
        if (targetFinIds.has(ft.id) && ft.cashLoanInflowTxId) {
          const siblingCount = ft.installmentGroupId
            ? list.filter(
                (other) =>
                  other.installmentGroupId === ft.installmentGroupId &&
                  other.bankAppId === ft.bankAppId &&
                  !targetFinIds.has(other.id)
              ).length
            : 0;
          if (siblingCount === 0 || Boolean(ft.pairedEntryId)) {
            linkedCashflowIds.add(ft.cashLoanInflowTxId);
          }
        }
      }
      for (const t of prev.transactions) {
        if (t.linkedFinanceTxId && targetFinIds.has(t.linkedFinanceTxId)) {
          linkedCashflowIds.add(t.id);
        }
      }

      return {
        ...prev,
        financeTransactions: list.map((ft) => {
          if (!targetFinIds.has(ft.id)) return ft;
          if (shouldHide) {
            return { ...ft, hidden: true };
          }
          if (ft.hidden !== undefined) {
            const { hidden: _removed, ...rest } = ft;
            return rest;
          }
          return ft;
        }),
        transactions:
          linkedCashflowIds.size > 0
            ? prev.transactions.map((t) => {
                if (!linkedCashflowIds.has(t.id)) return t;
                if (shouldHide) {
                  return { ...t, hidden: true };
                }
                if (t.hidden !== undefined) {
                  const { hidden: _removed, ...rest } = t;
                  return rest;
                }
                return t;
              })
            : prev.transactions,
      };
    });
  };

  const handleDeleteFinanceTransaction = (
    txId: string,
    deleteInstallmentGroup = false
  ) => {
    if (!isAdmin) return;
    const removedCashflowIds = new Set<string>();
    commitStateChange((prev) => {
      const list = prev.financeTransactions ?? [];
      const target = list.find((item) => item.id === txId);
      const idsToDelete = new Set<string>([txId]);
      if (deleteInstallmentGroup && target?.installmentGroupId) {
        for (const item of list) {
          if (
            item.installmentGroupId === target.installmentGroupId &&
            item.bankAppId === target.bankAppId
          ) {
            idsToDelete.add(item.id);
          }
        }
      }
      if (target?.pairedEntryId) {
        idsToDelete.add(target.pairedEntryId);
      }
      for (const item of list) {
        if (item.pairedEntryId && idsToDelete.has(item.pairedEntryId)) {
          idsToDelete.add(item.id);
        }
        if (idsToDelete.has(item.id) && item.pairedEntryId) {
          idsToDelete.add(item.pairedEntryId);
        }
      }

      const linkedCashflowIds = new Set<string>();
      for (const item of list) {
        if (idsToDelete.has(item.id) && item.linkedCashflowTxId) {
          linkedCashflowIds.add(item.linkedCashflowTxId);
        }
        if (idsToDelete.has(item.id) && item.cashLoanInflowTxId) {
          const remainingSiblings = item.installmentGroupId
            ? list.filter(
                (other) =>
                  other.installmentGroupId === item.installmentGroupId &&
                  other.bankAppId === item.bankAppId &&
                  !idsToDelete.has(other.id)
              ).length
            : 0;
          if (remainingSiblings === 0 || Boolean(item.pairedEntryId)) {
            linkedCashflowIds.add(item.cashLoanInflowTxId);
          }
        }
      }
      for (const t of prev.transactions) {
        if (t.linkedFinanceTxId && idsToDelete.has(t.linkedFinanceTxId)) {
          linkedCashflowIds.add(t.id);
        }
      }
      for (const cid of linkedCashflowIds) removedCashflowIds.add(cid);

      return {
        ...prev,
        transactions:
          linkedCashflowIds.size > 0
            ? prev.transactions.filter((t) => !linkedCashflowIds.has(t.id))
            : prev.transactions,
        financeTransactions: list.filter((item) => !idsToDelete.has(item.id)),
      };
    });
    if (removedCashflowIds.size > 0) {
      setSelectedIds((prev) => {
        let changed = false;
        const next = new Set(prev);
        for (const cid of removedCashflowIds) {
          if (next.delete(cid)) changed = true;
        }
        return changed ? next : prev;
      });
    }
  };

  const handleSaveAutomation = (
    rule: AutomationRule,
    newCategoryToCreate?: UserCategory | null
  ) => {
    if (!isAdmin) return;
    const currentTodayKey = getTodayDateKey();
    commitStateChange((prev) => {
      const currentCategories = prev.categories ?? [];
      const nextCategories =
        newCategoryToCreate && !currentCategories.some((c) => c.id === newCategoryToCreate.id)
          ? [newCategoryToCreate, ...currentCategories]
          : currentCategories;

      const currentAutomations = prev.automations ?? [];
      const exists = currentAutomations.some((r) => r.id === rule.id);
      const nextAutomations = exists
        ? currentAutomations.map((r) => (r.id === rule.id ? rule : r))
        : [rule, ...currentAutomations];

      // Clear prior suppressions for this rule when explicitly re-saved so newly picked months generate cleanly
      const nextSuppressed = (prev.suppressedAutomationSlots ?? []).filter(
        (slot) => !slot.startsWith(`${rule.id}:`)
      );

      const updated: LedgerState = {
        ...prev,
        categories: nextCategories,
        automationsEnabled: rule.enabled ? true : prev.automationsEnabled !== false,
        automations: nextAutomations,
        suppressedAutomationSlots: nextSuppressed,
      };
      return syncAutomationTransactions(updated, currentTodayKey);
    });
  };

  const handleToggleAllAutomations = (enabled: boolean) => {
    if (!isAdmin) return;
    const currentTodayKey = getTodayDateKey();
    commitStateChange((prev) => {
      const nextAutomations = (prev.automations ?? []).map((r) => ({
        ...r,
        enabled,
      }));
      return syncAutomationTransactions(
        {
          ...prev,
          automationsEnabled: enabled,
          automations: nextAutomations,
        },
        currentTodayKey
      );
    });
  };

  const handleToggleAutomation = (ruleId: string) => {
    if (!isAdmin) return;
    const currentTodayKey = getTodayDateKey();
    commitStateChange((prev) => {
      const nextAutomations = (prev.automations ?? []).map((r) =>
        r.id === ruleId ? { ...r, enabled: !r.enabled } : r
      );
      const anyEnabled = nextAutomations.some((r) => r.enabled);
      return syncAutomationTransactions(
        {
          ...prev,
          automationsEnabled: anyEnabled,
          automations: nextAutomations,
        },
        currentTodayKey
      );
    });
  };

  const handleDeleteAutomation = (ruleId: string) => {
    if (!isAdmin) return;
    const currentTodayKey = getTodayDateKey();
    commitStateChange((prev) => deleteAutomationRule(prev, ruleId, currentTodayKey));
  };

  const handleToggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const handleSelectAllVisible = (ids: string[]) => {
    setSelectedIds(new Set(ids));
  };

  const buildInlineTransactionCopy = (source: Transaction, createdAt: number): Transaction => {
    const {
      id: _oldId,
      createdAt: _oldCreatedAt,
      automationId: _automationId,
      automationMonthKey: _automationMonthKey,
      automationEdited: _automationEdited,
      salaryId: _salaryId,
      salaryEdited: _salaryEdited,
      loanGroupId: _loanGroupId,
      linkedFinanceTxId: _linkedFinanceTxId,
      ...preserved
    } = source;
    return {
      ...preserved,
      id: createTransactionId(),
      createdAt,
    };
  };

  const duplicateTransactionsInline = (
    transactions: Transaction[],
    sourceIds: Set<string>
  ): {
    nextTransactions: Transaction[];
    createdPairs: Array<{ sourceId: string; newId: string }>;
  } => {
    if (sourceIds.size === 0) {
      return { nextTransactions: transactions, createdPairs: [] };
    }

    const affectedDates = new Set<string>();
    for (const tx of transactions) {
      if (sourceIds.has(tx.id)) {
        affectedDates.add(tx.date);
      }
    }
    if (affectedDates.size === 0) {
      return { nextTransactions: transactions, createdPairs: [] };
    }

    const createdPairs: Array<{ sourceId: string; newId: string }> = [];
    const updatedById = new Map<string, Transaction>();
    const appendedCopies: Transaction[] = [];

    for (const dateKey of affectedDates) {
      const daySorted = sortTransactionsChronologically(
        transactions.filter((tx) => tx.date === dateKey)
      );

      const desiredSequence: Array<{ tx: Transaction; isNew: boolean; sourceId?: string }> = [];
      for (const tx of daySorted) {
        desiredSequence.push({ tx, isNew: false });
        if (sourceIds.has(tx.id)) {
          const copy = buildInlineTransactionCopy(tx, tx.createdAt);
          desiredSequence.push({ tx: copy, isNew: true, sourceId: tx.id });
        }
      }

      let needsRespace = false;
      const tentativeCopies: Array<{ copy: Transaction; sourceId: string }> = [];

      for (let i = 0; i < desiredSequence.length; i++) {
        const item = desiredSequence[i];
        if (!item.isNew) continue;
        const prevTx = desiredSequence[i - 1].tx;
        const nextItem = desiredSequence[i + 1];

        if (!nextItem) {
          const assignedCreatedAt = Math.max(prevTx.createdAt + 1, 1);
          tentativeCopies.push({
            copy: { ...item.tx, createdAt: assignedCreatedAt },
            sourceId: item.sourceId!,
          });
        } else {
          const gap = nextItem.tx.createdAt - prevTx.createdAt;
          if (gap > 1e-4) {
            const mid = prevTx.createdAt + gap / 2;
            if (mid > prevTx.createdAt && mid < nextItem.tx.createdAt) {
              tentativeCopies.push({
                copy: { ...item.tx, createdAt: mid },
                sourceId: item.sourceId!,
              });
            } else {
              needsRespace = true;
              break;
            }
          } else {
            needsRespace = true;
            break;
          }
        }
      }

      if (!needsRespace) {
        for (const { copy, sourceId } of tentativeCopies) {
          appendedCopies.push(copy);
          createdPairs.push({ sourceId, newId: copy.id });
        }
      } else {
        const baseTs = Math.max(0, Math.floor(daySorted[0]?.createdAt ?? Date.now()));
        desiredSequence.forEach((entry, idx) => {
          const spacedTs = baseTs + idx * 1000;
          if (entry.isNew) {
            const finalCopy: Transaction = { ...entry.tx, createdAt: spacedTs };
            appendedCopies.push(finalCopy);
            createdPairs.push({ sourceId: entry.sourceId!, newId: finalCopy.id });
          } else if (entry.tx.createdAt !== spacedTs) {
            updatedById.set(entry.tx.id, { ...entry.tx, createdAt: spacedTs });
          }
        });
      }
    }

    const nextTransactions = [
      ...transactions.map((tx) => updatedById.get(tx.id) ?? tx),
      ...appendedCopies,
    ];

    return { nextTransactions, createdPairs };
  };

  const handleInlineCopyTransactions = (
    sourceIdList: string[]
  ): Array<{ sourceId: string; newId: string }> => {
    const currentTxs = getActiveWorkingState().transactions;
    const rawSet = new Set(sourceIdList);
    const sourceSet = new Set(
      currentTxs
        .filter((tx) => rawSet.has(tx.id) && !tx.automationId && !tx.deficitBankTxId)
        .map((tx) => tx.id)
    );
    if (sourceSet.size === 0) return [];
    const { nextTransactions, createdPairs } = duplicateTransactionsInline(currentTxs, sourceSet);
    if (createdPairs.length === 0) return [];

    commitStateChange((prev) => {
      if (prev.transactions === currentTxs) {
        return {
          ...prev,
          transactions: nextTransactions,
        };
      }
      const recomputed = duplicateTransactionsInline(prev.transactions, sourceSet);
      return {
        ...prev,
        transactions: recomputed.nextTransactions,
      };
    });

    return createdPairs;
  };

  const handleInlineCopySingle = (tx: Transaction) => {
    return handleInlineCopyTransactions([tx.id]);
  };

  const handleInlineCopySelected = () => {
    const ids = Array.from(selectedIds);
    const createdPairs = handleInlineCopyTransactions(ids);
    if (createdPairs.length > 0) {
      setSelectedIds(new Set());
    }
    return createdPairs;
  };

  const handleMoveTransaction = (
    draggedId: string,
    targetRowId: string,
    placement: 'before' | 'after'
  ): boolean => {
    if (!draggedId || !targetRowId || draggedId === targetRowId) return false;

    const currentTxs = getActiveWorkingState().transactions;
    const draggedTx = currentTxs.find((t) => t.id === draggedId);
    const targetTx = currentTxs.find((t) => t.id === targetRowId);
    if (!draggedTx || !targetTx || draggedTx.automationId || draggedTx.deficitBankTxId) {
      return false;
    }

    const targetDate = targetTx.date;
    const currentTodayKey = getTodayDateKey();

    // Check whether the requested drop slot is already the dragged row's exact position
    if (draggedTx.date === targetDate) {
      const sameDayAll = sortTransactionsChronologically(
        currentTxs.filter((t) => t.date === targetDate)
      );
      const draggedIdx = sameDayAll.findIndex((t) => t.id === draggedId);
      const targetIdxAll = sameDayAll.findIndex((t) => t.id === targetRowId);
      if (
        (placement === 'before' && draggedIdx === targetIdxAll - 1) ||
        (placement === 'after' && draggedIdx === targetIdxAll + 1)
      ) {
        return false;
      }
    }

    commitStateChange((prev) => {
      const prevDragged = prev.transactions.find((t) => t.id === draggedId);
      const prevTarget = prev.transactions.find((t) => t.id === targetRowId);
      if (!prevDragged || !prevTarget || prevDragged.automationId || prevDragged.deficitBankTxId) {
        return prev;
      }

      const destDate = prevTarget.date;
      const destMonth = destDate.slice(0, 7);
      const dateChanged = prevDragged.date !== destDate;

      const sameDayOthers = sortTransactionsChronologically(
        prev.transactions.filter((t) => t.date === destDate && t.id !== draggedId)
      );
      const targetIdx = sameDayOthers.findIndex((t) => t.id === targetRowId);
      if (targetIdx < 0) return prev;

      const insertIdx = placement === 'before' ? targetIdx : targetIdx + 1;
      const prevNeighbor = insertIdx > 0 ? sameDayOthers[insertIdx - 1] : null;
      const nextNeighbor = insertIdx < sameDayOthers.length ? sameDayOthers[insertIdx] : null;

      let assignedCreatedAt: number | null = null;
      if (!prevNeighbor && !nextNeighbor) {
        assignedCreatedAt = prevDragged.createdAt;
      } else if (!prevNeighbor && nextNeighbor) {
        if (nextNeighbor.createdAt > 1) {
          const candidate = Math.max(0, nextNeighbor.createdAt - 1);
          if (candidate < nextNeighbor.createdAt) {
            assignedCreatedAt = candidate;
          }
        }
      } else if (prevNeighbor && !nextNeighbor) {
        assignedCreatedAt = Math.max(prevNeighbor.createdAt + 1, 1);
      } else if (prevNeighbor && nextNeighbor) {
        const gap = nextNeighbor.createdAt - prevNeighbor.createdAt;
        if (gap > 1e-4) {
          const mid = prevNeighbor.createdAt + gap / 2;
          if (mid > prevNeighbor.createdAt && mid < nextNeighbor.createdAt) {
            assignedCreatedAt = mid;
          }
        }
      }

      const nextStatus: TransactionStatus = dateChanged
        ? destDate <= currentTodayKey
          ? 'confirmed'
          : 'pending'
        : prevDragged.status;

      const buildUpdatedDragged = (createdAt: number): Transaction => ({
        ...prevDragged,
        date: destDate,
        createdAt,
        status: nextStatus,
        ...(prevDragged.salaryId ? { salaryEdited: true } : {}),
        ...(prevDragged.automationId ? { automationEdited: true } : {}),
      });

      const updatedById = new Map<string, Transaction>();
      if (assignedCreatedAt !== null) {
        updatedById.set(draggedId, buildUpdatedDragged(assignedCreatedAt));
      } else {
        // Safely re-space only this single target day in exact desired chronological order
        const baseTs = Math.max(0, Math.floor(sameDayOthers[0]?.createdAt ?? Date.now()));
        const orderedDay: Array<Transaction | 'DRAGGED'> = [
          ...sameDayOthers.slice(0, insertIdx),
          'DRAGGED',
          ...sameDayOthers.slice(insertIdx),
        ];
        orderedDay.forEach((item, idx) => {
          const spacedTs = baseTs + idx * 1000;
          if (item === 'DRAGGED') {
            updatedById.set(draggedId, buildUpdatedDragged(spacedTs));
          } else if (item.createdAt !== spacedTs) {
            updatedById.set(item.id, { ...item, createdAt: spacedTs });
          }
        });
      }

      const prevRoot = prev.rootMonth;
      const isEarlierThanRoot = prevRoot ? compareMonths(destMonth, prevRoot) < 0 : false;
      const nextRootMonth = prevRoot ? minMonth([prevRoot, destMonth]) : destMonth;
      const nextManualOverrides = { ...prev.manualOverrides };
      const nextStartingDates = { ...(prev.startingDates ?? {}) };
      let nextRootBalance = prev.rootBalance;
      let nextRootDate = prev.rootDate;

      if (isEarlierThanRoot && prevRoot) {
        if (nextManualOverrides[prevRoot] === undefined && prev.rootBalance !== 0) {
          nextManualOverrides[prevRoot] = prev.rootBalance;
        }
        if (prev.rootDate && !nextStartingDates[prevRoot]) {
          nextStartingDates[prevRoot] = prev.rootDate;
        }
        nextRootBalance = 0;
        nextRootDate = undefined;
      }

      let nextFinanceTransactions = prev.financeTransactions ?? [];
      if (dateChanged && prevDragged.linkedFinanceTxId) {
        const linkedFin = nextFinanceTransactions.find(
          (ft) => ft.id === prevDragged.linkedFinanceTxId
        );
        if (linkedFin) {
          const isCardCharge = linkedFin.delta < 0;
          const pairedId = linkedFin.pairedEntryId;
          nextFinanceTransactions = nextFinanceTransactions.map((ft) => {
            if (ft.id === linkedFin.id) {
              return isCardCharge
                ? { ...ft, dueDate: destDate }
                : { ...ft, date: destDate };
            }
            if (!isCardCharge && pairedId && ft.id === pairedId) {
              return { ...ft, date: destDate };
            }
            return ft;
          });
        }
      }

      return {
        ...prev,
        rootMonth: nextRootMonth,
        rootDate: nextRootDate,
        rootBalance: nextRootBalance,
        manualOverrides: nextManualOverrides,
        startingDates: nextStartingDates,
        transactions: prev.transactions.map((t) => updatedById.get(t.id) ?? t),
        financeTransactions: nextFinanceTransactions,
      };
    });

    return true;
  };

  const handleJumpToRow = (row: ComputedTransactionRow) => {
    if (!isAllTime) {
      setViewedMonth(row.monthKey);
    }
    setCalendarPageOpen(false);
    setActiveTab('ledger');
    setHighlightedTxId(row.id);
    scrollContainerRef.current?.scrollTo({ top: 0 });
    setTimeout(() => {
      const desktopEl = document.getElementById(`tx-row-${row.id}`);
      const mobileEl = document.getElementById(`tx-row-m-${row.id}`);
      const el =
        desktopEl && desktopEl.getBoundingClientRect().height > 0
          ? desktopEl
          : mobileEl && mobileEl.getBoundingClientRect().height > 0
            ? mobileEl
            : desktopEl || mobileEl;
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }, 80);
    setTimeout(() => {
      setHighlightedTxId((cur) => (cur === row.id ? null : cur));
    }, 2600);
  };

  const handleJumpToTransactionById = (txId: string) => {
    const found = (computed.allTime?.rows ?? []).find((r) => r.id === txId);
    if (found) {
      handleJumpToRow(found);
      return;
    }
    const rawTx = viewState.transactions.find((t) => t.id === txId);
    if (rawTx) {
      setViewedMonth(rawTx.date.slice(0, 7));
      setIsAllTime(false);
      setCalendarPageOpen(false);
      setActiveTab('ledger');
      setHighlightedTxId(rawTx.id);
      scrollContainerRef.current?.scrollTo({ top: 0 });
    }
  };

  const handleAddDeficitBankTransaction = (payload: {
    date: string;
    type: TransactionType;
    amount: number;
    description: string;
  }) => {
    const cleanAmount = Math.round(Math.max(0, payload.amount) * 100) / 100;
    if (!Number.isFinite(cleanAmount) || cleanAmount <= 0) return;
    const currentToday = getTodayDateKey();
    const cleanDate = isValidDateKey(payload.date) ? payload.date : currentToday;
    const cleanDesc =
      payload.description.trim().slice(0, 200) ||
      (payload.type === 'inflow' ? 'Saved to Deficit Bank' : 'Withdrawn from Deficit Bank');

    const entry: DeficitBankTransaction = {
      id: createTransactionId(),
      date: cleanDate,
      type: payload.type,
      amount: cleanAmount,
      description: cleanDesc,
      createdAt: Date.now(),
    };

    commitStateChange((prev) =>
      syncDeficitBankTransactions(
        {
          ...prev,
          deficitBankTransactions: [...(prev.deficitBankTransactions ?? []), entry],
        },
        currentToday
      )
    );
  };

  const handleUpdateDeficitBankTransaction = (
    id: string,
    payload: {
      date: string;
      type: TransactionType;
      amount: number;
      description: string;
    }
  ) => {
    const cleanAmount = Math.round(Math.max(0, payload.amount) * 100) / 100;
    if (!Number.isFinite(cleanAmount) || cleanAmount <= 0) return;
    const currentToday = getTodayDateKey();
    const cleanDate = isValidDateKey(payload.date) ? payload.date : currentToday;
    const cleanDesc =
      payload.description.trim().slice(0, 200) ||
      (payload.type === 'inflow' ? 'Saved to Deficit Bank' : 'Withdrawn from Deficit Bank');

    commitStateChange((prev) =>
      syncDeficitBankTransactions(
        {
          ...prev,
          deficitBankTransactions: (prev.deficitBankTransactions ?? []).map((item) =>
            item.id === id
              ? {
                  ...item,
                  date: cleanDate,
                  type: payload.type,
                  amount: cleanAmount,
                  description: cleanDesc,
                }
              : item
          ),
        },
        currentToday
      )
    );
  };

  const handleDeleteDeficitBankTransaction = (id: string) => {
    const currentToday = getTodayDateKey();
    commitStateChange((prev) =>
      syncDeficitBankTransactions(
        {
          ...prev,
          deficitBankTransactions: (prev.deficitBankTransactions ?? []).filter(
            (item) => item.id !== id
          ),
        },
        currentToday
      )
    );
  };

  return (
    <div id="top" className="h-dvh overflow-hidden text-slate-900 flex flex-col relative">
      <LiquidGlassBackdrop variant="dot-grid" />

      <TopNav
        alerts={alerts}
        paymentPriorities={paymentPriorities}
        isHomeDotGrid
        activeDateKey={todayKey}
        realtimeTodayKey={realtimeTodayKey}
        isTimeMachineActive={isTimeMachineActive}
        showDateButton={activeTab === 'home' || isTimeMachineActive}
        pendingPlansCount={(state.timeMachinePlans ?? []).filter((p) => !p.activated).length}
        onOpenPlans={() => setPlansModalOpen(true)}
        onViewDate={handleViewTimeMachineDate}
        onReturnToday={handleReturnToRealtimeToday}
        onJumpToRow={handleJumpToRow}
        onOpenCardPriority={(card) => {
          setFocusedCardId(card.id);
          setCardsModalOpen(true);
        }}
      />

      <div
        ref={scrollContainerRef}
        className="flex-1 overflow-y-auto overscroll-y-contain pt-2 relative z-10 pb-32"
      >
        <main className="max-w-6xl w-full mx-auto px-4 sm:px-6">
          {activeTab === 'home' && (
            <HomeDashboard
              userName={viewState.profile?.name ?? ''}
              currentOnHandBalance={currentOnHandBalance}
              totalUnpaidDebt={totalUnpaidDebt}
              unpaidDebtCount={unpaidDebtCount}
              unpaidOutflows={unpaidOutflowRows}
              lowestPoint={futureLowestPoint}
              nearestDeficitPoint={nearestFutureDeficitPoint}
              apps={viewState.apps ?? []}
              categories={viewState.categories ?? []}
              friends={viewState.friends ?? []}
              cards={activeCards}
              ledgerState={viewState}
              hiddenIds={hiddenIds}
              todayKey={todayKey}
              deficitBankTransactions={viewState.deficitBankTransactions ?? []}
              onAddDeficitBankTransaction={handleAddDeficitBankTransaction}
              onUpdateDeficitBankTransaction={handleUpdateDeficitBankTransaction}
              onDeleteDeficitBankTransaction={handleDeleteDeficitBankTransaction}
              onOpenNewTransaction={() => {
                setEditingTx(null);
                setTxModalOpen(true);
              }}
              onOpenAddCard={
                isAdmin
                  ? () => {
                      setFocusedCardId(null);
                      setCardsModalOpen(true);
                    }
                  : undefined
              }
              onOpenCard={
                isAdmin
                  ? (cardId) => {
                      setPendingFinanceCardId(cardId);
                      setActiveTab('finance');
                    }
                  : undefined
              }
            />
          )}

          {activeTab === 'ledger' && (
            <div className="space-y-6">
              <LedgerTable
                rows={activeRows}
                allTransactions={viewState.transactions}
                isAllTime={isAllTime}
                onToggleAllTime={setIsAllTime}
                viewedMonth={activeViewedMonth}
                todayKey={todayKey}
                currentOnHandBalance={currentOnHandBalance}
                monthMap={computed.monthMap}
                apps={state.apps ?? []}
                categories={state.categories ?? []}
                friends={state.friends ?? []}
                cards={activeCards}
                highlightedTxId={highlightedTxId}
                selectedIds={selectedIds}
                hiddenIds={hiddenIds}
                scrollResetTrigger={cashflowNavTick}
                onToggleSelect={handleToggleSelect}
                onToggleHide={handleToggleHide}
                onSelectAllVisible={handleSelectAllVisible}
                onClearSelection={() => setSelectedIds(new Set())}
                onEditTransaction={handleRequestEditTransaction}
                onDeleteTransaction={handleDeleteTransaction}
                onToggleHeart={handleToggleHeart}
                onCloneSingle={handleInlineCopySingle}
                onCloneSelected={handleInlineCopySelected}
                onMoveTransaction={handleMoveTransaction}
                onDeleteSelected={handleDeleteSelected}
                onOpenAutomation={isAdmin ? handleOpenAutomationForRule : undefined}
                onOpenDeficitRescue={
                  isAdmin ? (target) => setDeficitRescueTarget(target) : undefined
                }
                onAddTransaction={() => {
                  setEditingTx(null);
                  setTxModalOpen(true);
                }}
                startingBalance={kpiProps.startingBalance}
                startingDate={kpiProps.startingDate}
                startingMonthKey={kpiProps.monthKey}
                isRootStart={kpiProps.isRoot}
                onUpdateStartingBalance={handleUpdateStartingBalance}
              />

              <TrajectoryChart
                points={activePoints}
                lowestPoint={kpiProps.lowestPoint}
                onSelectTransaction={(txId) => {
                  const found = activeRows.find((r) => r.id === txId);
                  if (found) handleJumpToRow(found);
                }}
              />
            </div>
          )}

          {isAdmin && activeTab === 'finance' && (
            <FinanceWorkspace
              state={viewState}
              todayKey={todayKey}
              hiddenIds={hiddenIds}
              currentOnHandBalance={currentOnHandBalance}
              futureSavingsBalance={futureSavingsBalance}
              onSaveTransaction={handleSaveTransaction}
              onSaveLoan={handleSaveLoan}
              onEditTransaction={handleRequestEditTransaction}
              onDeleteTransaction={handleDeleteTransaction}
              onSaveFinanceTransactions={handleSaveFinanceTransactions}
              onDeleteFinanceTransaction={handleDeleteFinanceTransaction}
              onSaveCreditCardCharge={handleSaveCreditCardCharge}
              onSaveCreditCardPayment={handleSaveCreditCardPayment}
              onTogglePaymentCashflowSync={handleTogglePaymentCashflowSync}
              onSyncChargeToCashflow={handleSyncChargeToCashflow}
              onToggleCardsCashflowSync={handleToggleCardsCashflowSync}
              onToggleCardCashflowSync={handleToggleCardCashflowSync}
              onToggleFinanceTransactionHidden={handleToggleFinanceTransactionHidden}
              onSaveApp={handleSaveApp}
              onDeleteApp={handleDeleteApp}
              onSetDefaultSavingsApp={handleSetDefaultSavingsApp}
              onSaveCategory={handleSaveCategory}
              onSaveFriend={handleSaveFriend}
              onOpenCardsModal={(focusId = null) => {
                setFocusedCardId(focusId);
                setCardsModalOpen(true);
              }}
              onScrollToTop={() => {
                scrollContainerRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              initialFocusCardId={pendingFinanceCardId}
              onConsumeInitialFocusCard={() => setPendingFinanceCardId(null)}
              onEditBusinessLoan={(loanId) => {
                setPendingEditBusinessLoanId(loanId);
                setActiveTab('business');
                scrollContainerRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              onDeleteBusinessLoan={handleDeleteBusinessLoan}
            />
          )}

          {isAdmin && activeTab === 'business' && (
            <BusinessWorkspace
              state={viewState}
              todayKey={todayKey}
              hiddenIds={hiddenIds}
              onToggleBusinessLoanEnabled={handleToggleBusinessLoanEnabled}
              onSaveBusinessLoan={handleSaveBusinessLoan}
              onDeleteBusinessLoan={handleDeleteBusinessLoan}
              onSaveSellBusiness={handleSaveSellBusiness}
              onDeleteSellBusiness={handleDeleteSellBusiness}
              onSaveFriend={handleSaveFriend}
              onSaveApp={handleSaveApp}
              onOpenCardsModal={(focusId = null) => {
                setFocusedCardId(focusId);
                setCardsModalOpen(true);
              }}
              initialEditLoanId={pendingEditBusinessLoanId}
              onConsumeInitialEditLoan={() => setPendingEditBusinessLoanId(null)}
            />
          )}

          {activeTab === 'me' && !calendarPageOpen && (
            <MeWorkspace
              state={state}
              todayKey={todayKey}
              isAdmin={isAdmin}
              onOpenCardsModal={() => {
                setFocusedCardId(null);
                setCardsModalOpen(true);
              }}
              onOpenAutomationModal={() => handleOpenAutomationForRule(null)}
              onOpenCalendar={() => {
                setCalendarPageOpen(true);
                scrollContainerRef.current?.scrollTo({ top: 0 });
              }}
              onSaveCalendarEvent={handleSaveCalendarEvent}
              onDeleteCalendarEvent={handleDeleteCalendarEvent}
              onUpdateProfile={handleUpdateProfile}
              onSaveSalary={handleSaveSalary}
              onDeleteSalary={handleDeleteSalary}
              onSaveApp={handleSaveApp}
              onDeleteApp={handleDeleteApp}
              onSaveCategory={handleSaveCategory}
              onDeleteCategory={handleDeleteCategory}
              onSaveFriend={handleSaveFriend}
              onDeleteFriend={handleDeleteFriend}
              onRestoreState={handleRestoreJsonState}
              onResetAll={handleResetAll}
              onNavigateToLedger={navigateToCashflow}
              cloudSync={cloudSyncControls}
            />
          )}

          {activeTab === 'me' && calendarPageOpen && (
            <CalendarWorkspace
              state={viewState}
              todayKey={todayKey}
              hiddenIds={hiddenIds}
              onBack={() => {
                setCalendarPageOpen(false);
                scrollContainerRef.current?.scrollTo({ top: 0 });
              }}
              onToggleCalendarEnabled={handleToggleCalendarEnabled}
              onSaveCalendarEvent={handleSaveCalendarEvent}
              onDeleteCalendarEvent={handleDeleteCalendarEvent}
              onAddTransactionForDate={handleAddTransactionForDate}
              onEditTransaction={handleRequestEditTransaction}
              onJumpToTransaction={handleJumpToTransactionById}
            />
          )}
        </main>
      </div>

      {activeTab === 'ledger' && (
        <button
          type="button"
          aria-label="New Transaction"
          title="New Entry"
          onClick={() => {
            setEditingTx(null);
            setTxModalInitialDate(null);
            setTxModalOpen(true);
          }}
          className="fixed right-4 sm:right-6 bottom-[calc(5.75rem+env(safe-area-inset-bottom))] z-40 w-14 h-14 rounded-full lg-btn-primary ring-2 ring-white/90 flex items-center justify-center cursor-pointer"
        >
          <Plus className="w-6 h-6" strokeWidth={2.4} />
        </button>
      )}

      <BottomTabBar
        activeTab={activeTab}
        isAdmin={isAdmin}
        onSelectTab={(tab) => {
          if (!isAdmin && (tab === 'finance' || tab === 'business')) {
            return;
          }
          setCalendarPageOpen(false);
          if (tab === 'ledger') {
            navigateToCashflow();
            return;
          }
          setActiveTab(tab);
          scrollContainerRef.current?.scrollTo({ top: 0 });
        }}
      />

      {/* Modals */}
      <TransactionModal
        isOpen={txModalOpen}
        editingTx={editingTx}
        defaultMonthKey={activeViewedMonth}
        initialDate={txModalInitialDate}
        isAdmin={isAdmin}
        apps={viewState.apps ?? []}
        categories={viewState.categories ?? []}
        friends={viewState.friends ?? []}
        cards={activeCards}
        transactions={viewState.transactions}
        financeTransactions={viewState.financeTransactions ?? []}
        hiddenIds={hiddenIds}
        rootBalance={viewState.rootBalance}
        defaultTodayKey={todayKey}
        defaultSavingsAppId={viewState.defaultSavingsAppId}
        onClose={() => {
          setTxModalOpen(false);
          setTxModalInitialDate(null);
          setEditingTx(null);
        }}
        onSave={handleSaveTransaction}
        onSaveLoan={handleSaveLoan}
        onSaveBulk={handleAppendTransactions}
        onSaveApp={handleSaveApp}
        onSaveCategory={handleSaveCategory}
        onSaveFriend={handleSaveFriend}
      />

      <LoanEditModal
        isOpen={loanEditState.isOpen}
        inflowTx={loanEditState.inflowTx}
        dueOutflows={loanEditState.dueOutflows}
        loanGroupId={loanEditState.loanGroupId}
        existingIds={loanEditState.existingIds}
        isAdmin={isAdmin}
        apps={viewState.apps ?? []}
        categories={viewState.categories ?? []}
        friends={viewState.friends ?? []}
        cards={activeCards}
        transactions={viewState.transactions}
        financeTransactions={viewState.financeTransactions ?? []}
        hiddenIds={hiddenIds}
        defaultTodayKey={todayKey}
        defaultSavingsAppId={viewState.defaultSavingsAppId}
        onClose={() =>
          setLoanEditState({
            isOpen: false,
            loanGroupId: '',
            inflowTx: null,
            dueOutflows: [],
            existingIds: [],
          })
        }
        onSaveLoanGroup={handleSaveLoan}
        onSaveApp={handleSaveApp}
        onSaveCategory={handleSaveCategory}
        onSaveFriend={handleSaveFriend}
      />

      {isAdmin && (
        <>
          <CardsModal
            isOpen={cardsModalOpen}
            state={viewState}
            todayKey={todayKey}
            initialFocusCardId={focusedCardId}
            financeIsolated={activeTab === 'finance' || (activeTab === 'home' && !focusedCardId)}
            onClose={() => {
              setCardsModalOpen(false);
              setFocusedCardId(null);
            }}
            onSaveCard={handleSaveCard}
            onDeleteCard={handleDeleteCard}
            onPayCreditCard={handlePayCreditCard}
          />

          <AutomationModal
            isOpen={automationModalOpen}
            state={viewState}
            todayKey={todayKey}
            initialEditRuleId={focusedAutomationId}
            onClose={() => {
              setAutomationModalOpen(false);
              setFocusedAutomationId(null);
            }}
            onSaveAutomation={handleSaveAutomation}
            onToggleAllAutomations={handleToggleAllAutomations}
            onToggleAutomation={handleToggleAutomation}
            onDeleteAutomation={handleDeleteAutomation}
            onSaveCategory={handleSaveCategory}
          />

          <DeficitRescueModal
            isOpen={deficitRescueTarget !== null}
            target={deficitRescueTarget}
            todayKey={todayKey}
            cards={activeCards}
            financeTransactions={viewState.financeTransactions ?? []}
            transactions={viewState.transactions}
            friends={viewState.friends ?? []}
            apps={viewState.apps ?? []}
            defaultSavingsAppId={viewState.defaultSavingsAppId}
            hiddenIds={hiddenIds}
            onClose={() => setDeficitRescueTarget(null)}
            onSaveCreditCardCharge={handleSaveCreditCardCharge}
            onSaveLoan={handleSaveLoan}
          />
        </>
      )}

      <TimeMachinePlansModal
        isOpen={plansModalOpen}
        plans={state.timeMachinePlans ?? []}
        isTimeMachineActive={isTimeMachineActive}
        activeDateKey={todayKey}
        onToggleActivate={handleToggleTimeMachinePlan}
        onDeletePlan={handleDeleteTimeMachinePlan}
        onClose={() => setPlansModalOpen(false)}
      />

      <OfflineIndicator />
    </div>
  );
}
