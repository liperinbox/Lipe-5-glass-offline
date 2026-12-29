import type { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type DocumentReference,
  type FieldValue,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../firebase';
import type {
  AutomationRule,
  BusinessLoanRecord,
  CalendarEvent,
  DeficitBankTransaction,
  FinanceBankTransaction,
  LedgerState,
  SalaryConfig,
  SellBusinessRecord,
  TimeMachinePlan,
  Transaction,
  UserApp,
  UserCard,
  UserCategory,
  UserFriend,
  UserProfile,
} from '../types/ledger';
import { getCardPreset, VALID_CARD_PRESET_IDS } from './cardManagement';
import { isValidDateKey, isValidMonthKey } from './date';
import {
  EMPTY_LEDGER_STATE,
  ensureValidId,
  sanitizeDescriptionTags,
  sanitizeLedgerState,
} from './storage';
import { isWhitelistedAdminEmail, resolveUserRole, type UserRole } from './adminAuth';

const VALID_ID_REGEX = /^[a-zA-Z0-9_\-]{1,128}$/;
const VALID_SHORT_ID_REGEX = /^[a-zA-Z0-9_\-]{1,64}$/;
const HEX_COLOR_REGEX = /^#[0-9a-fA-F]{6}$/;
export const USERNAME_REGEX = /^[a-z0-9_]{3,24}$/;

export function normalizeUsernameInput(raw: string): string {
  return raw.trim().replace(/^@+/, '').toLowerCase();
}

export function validateUsername(
  raw: string
): { ok: true; username: string } | { ok: false; error: string } {
  const normalized = normalizeUsernameInput(raw);
  if (!normalized) {
    return { ok: false, error: 'Please enter a username.' };
  }
  if (normalized.length < 3) {
    return { ok: false, error: 'Username must be at least 3 characters.' };
  }
  if (normalized.length > 24) {
    return { ok: false, error: 'Username must be 24 characters or fewer.' };
  }
  if (!USERNAME_REGEX.test(normalized)) {
    return {
      ok: false,
      error: 'Use only lowercase letters, numbers, and underscores (_).',
    };
  }
  return { ok: true, username: normalized };
}

function sanitizeProfile(profile?: UserProfile): {
  name: string;
  username?: string;
  logoId?: string;
  logoColor?: string;
} {
  const name = typeof profile?.name === 'string' ? profile.name.trim().slice(0, 100) : '';
  const rawUsername =
    typeof profile?.username === 'string' ? normalizeUsernameInput(profile.username) : '';
  const username = USERNAME_REGEX.test(rawUsername) ? rawUsername : undefined;
  const logoId =
    typeof profile?.logoId === 'string' && VALID_SHORT_ID_REGEX.test(profile.logoId.trim())
      ? profile.logoId.trim()
      : undefined;
  const logoColor =
    typeof profile?.logoColor === 'string' && HEX_COLOR_REGEX.test(profile.logoColor.trim())
      ? profile.logoColor.trim()
      : undefined;
  return {
    name,
    ...(username ? { username } : {}),
    ...(logoId ? { logoId } : {}),
    ...(logoColor ? { logoColor } : {}),
  };
}

function sanitizeManualOverrides(
  input?: Record<string, number>
): Record<string, number> {
  const out: Record<string, number> = {};
  if (!input) return out;
  let count = 0;
  for (const [k, v] of Object.entries(input)) {
    if (count >= 240) break;
    const num = Number(v);
    if (isValidMonthKey(k) && Number.isFinite(num)) {
      out[k] = num;
      count++;
    }
  }
  return out;
}

function sanitizeStartingDates(
  input?: Record<string, string>
): Record<string, string> {
  const out: Record<string, string> = {};
  if (!input) return out;
  let count = 0;
  for (const [k, v] of Object.entries(input)) {
    if (count >= 240) break;
    if (isValidMonthKey(k) && typeof v === 'string' && isValidDateKey(v.trim())) {
      out[k] = v.trim();
      count++;
    }
  }
  return out;
}

function sanitizeSuppressedMonths(input?: string[]): string[] {
  if (!Array.isArray(input)) return [];
  return input
    .filter((s): s is string => typeof s === 'string' && s.length > 0 && s.length <= 160)
    .slice(0, 500);
}

function buildRootFields(state: LedgerState) {
  const rootMonth =
    state.rootMonth && isValidMonthKey(state.rootMonth) ? state.rootMonth : '';
  const rootDate =
    state.rootDate && isValidDateKey(state.rootDate) ? state.rootDate : undefined;
  const rootBalance = Number.isFinite(state.rootBalance) ? state.rootBalance : 0;
  const defaultSavingsAppId =
    typeof state.defaultSavingsAppId === 'string' &&
    VALID_ID_REGEX.test(state.defaultSavingsAppId.trim())
      ? state.defaultSavingsAppId.trim()
      : undefined;

  return {
    profile: sanitizeProfile(state.profile),
    rootMonth,
    rootDate,
    rootBalance,
    manualOverrides: sanitizeManualOverrides(state.manualOverrides),
    startingDates: sanitizeStartingDates(state.startingDates),
    suppressedSalaryMonths: sanitizeSuppressedMonths(state.suppressedSalaryMonths),
    suppressedAutomationSlots: sanitizeSuppressedMonths(state.suppressedAutomationSlots),
    defaultSavingsAppId,
    automationsEnabled: state.automationsEnabled !== false,
    cardsCashflowSyncEnabled: state.cardsCashflowSyncEnabled !== false,
    businessLoanEnabled: state.businessLoanEnabled !== false,
    calendarEnabled: state.calendarEnabled !== false,
  };
}

export function isPermissionDeniedError(err: unknown): boolean {
  const raw = err instanceof Error ? err.message : String(err ?? '');
  const lower = raw.toLowerCase();
  return (
    lower.includes('permission-denied') ||
    lower.includes('missing or insufficient permissions')
  );
}

export function formatFriendlyFirestoreError(
  err: unknown,
  fallback = 'Unable to sync with cloud right now.'
): string {
  const raw = err instanceof Error ? err.message : String(err ?? '');
  if (!raw) return fallback;

  let extracted = raw;
  if (raw.trim().startsWith('{')) {
    try {
      const parsed = JSON.parse(raw) as { error?: unknown };
      if (typeof parsed.error === 'string' && parsed.error.trim()) {
        extracted = parsed.error.trim();
      }
    } catch {
      // Not valid JSON; keep raw message
    }
  }

  if (
    extracted.toLowerCase().includes('missing or insufficient permissions') ||
    extracted.toLowerCase().includes('permission-denied')
  ) {
    return 'Cloud permissions are refreshing. Your changes stay safe locally and will sync automatically.';
  }

  return extracted.length > 220 ? fallback : extracted;
}

const inFlightEnsureUserDoc = new Map<string, Promise<{ role: UserRole; isAdmin: boolean }>>();

async function executeEnsureUserAccountDoc(
  user: User
): Promise<{ role: UserRole; isAdmin: boolean }> {
  const userPath = `users/${user.uid}`;
  const userRef = doc(db, 'users', user.uid);

  const email = (user.email ?? '').slice(0, 320);
  const rawPhone = typeof user.phoneNumber === 'string' ? user.phoneNumber.trim() : '';
  const phoneNumber = /^\+[1-9]\d{6,14}$/.test(rawPhone) ? rawPhone : '';
  const { role, isAdmin } = resolveUserRole(email, Boolean(user.emailVerified));

  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(userRef);

      if (!snap.exists()) {
        const initialProfile = sanitizeProfile({
          name: user.displayName ?? '',
        });
        tx.set(userRef, {
          uid: user.uid,
          email,
          ...(phoneNumber ? { phoneNumber } : {}),
          role,
          isAdmin,
          profile: initialProfile,
          rootMonth: '',
          rootBalance: 0,
          manualOverrides: {},
          startingDates: {},
          suppressedSalaryMonths: [],
          suppressedAutomationSlots: [],
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        return;
      }

      const data = snap.data() as Record<string, unknown>;
      const updates: Record<string, unknown> = {};
      if (email && data.email !== email) {
        updates.email = email;
      }
      if (phoneNumber && data.phoneNumber !== phoneNumber) {
        updates.phoneNumber = phoneNumber;
      }
      if (data.role !== role) {
        updates.role = role;
      }
      if (data.isAdmin !== isAdmin) {
        updates.isAdmin = isAdmin;
      }
      if (!data.profile || typeof data.profile !== 'object') {
        updates.profile = sanitizeProfile({ name: user.displayName ?? '' });
      }
      if (typeof data.rootMonth !== 'string') {
        updates.rootMonth = '';
      }
      if (typeof data.rootBalance !== 'number' || !Number.isFinite(data.rootBalance)) {
        updates.rootBalance = 0;
      }
      if (!data.manualOverrides || typeof data.manualOverrides !== 'object') {
        updates.manualOverrides = {};
      }
      if (!data.startingDates || typeof data.startingDates !== 'object') {
        updates.startingDates = {};
      }
      if (!Array.isArray(data.suppressedSalaryMonths)) {
        updates.suppressedSalaryMonths = [];
      }

      if (Object.keys(updates).length > 0) {
        updates.updatedAt = serverTimestamp();
        tx.update(userRef, updates);
      }
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, userPath);
  }

  return { role, isAdmin };
}

export async function ensureUserAccountDoc(
  user: User
): Promise<{ role: UserRole; isAdmin: boolean }> {
  const existing = inFlightEnsureUserDoc.get(user.uid);
  if (existing) {
    return existing;
  }

  const runPromise = (async () => {
    try {
      return await executeEnsureUserAccountDoc(user);
    } catch (firstError) {
      if (isPermissionDeniedError(firstError)) {
        try {
          await user.getIdToken(true);
          return await executeEnsureUserAccountDoc(user);
        } catch (retryError) {
          throw retryError;
        }
      }
      throw firstError;
    }
  })().finally(() => {
    if (inFlightEnsureUserDoc.get(user.uid) === runPromise) {
      inFlightEnsureUserDoc.delete(user.uid);
    }
  });

  inFlightEnsureUserDoc.set(user.uid, runPromise);
  return runPromise;
}

export function subscribeToUsernameAvailability(
  rawUsername: string,
  currentUserId: string,
  callbacks: {
    onStatus: (status: { state: 'available' | 'taken' | 'owned'; ownerUid?: string }) => void;
    onError: (err: Error) => void;
  }
): () => void {
  const normalized = normalizeUsernameInput(rawUsername);
  if (!USERNAME_REGEX.test(normalized)) {
    return () => {};
  }

  const path = `usernames/${normalized}`;
  return onSnapshot(
    doc(db, 'usernames', normalized),
    (snapshot) => {
      if (!snapshot.exists()) {
        callbacks.onStatus({ state: 'available' });
        return;
      }
      const data = snapshot.data() as { uid?: string };
      if (data?.uid === currentUserId) {
        callbacks.onStatus({ state: 'owned', ownerUid: data.uid });
      } else {
        callbacks.onStatus({ state: 'taken', ownerUid: data?.uid });
      }
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.GET, path);
      } catch (wrapped) {
        callbacks.onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export async function claimUniqueUsername(
  user: User,
  rawUsername: string,
  previousUsername?: string
): Promise<{ ok: true; username: string } | { ok: false; error: string }> {
  const validation = validateUsername(rawUsername);
  if (!validation.ok) {
    return validation;
  }
  const targetUsername = validation.username;
  const normalizedPrev = previousUsername ? normalizeUsernameInput(previousUsername) : '';

  await ensureUserAccountDoc(user);

  const usernamePath = `usernames/${targetUsername}`;
  const usernameRef = doc(db, 'usernames', targetUsername);
  const userRef = doc(db, 'users', user.uid);
  const prevRef =
    normalizedPrev &&
    normalizedPrev !== targetUsername &&
    USERNAME_REGEX.test(normalizedPrev)
      ? doc(db, 'usernames', normalizedPrev)
      : null;

  try {
    const result = await runTransaction(db, async (tx) => {
      const targetSnap = await tx.get(usernameRef);
      const userSnap = await tx.get(userRef);
      const prevSnap = prevRef ? await tx.get(prevRef) : null;

      if (targetSnap.exists()) {
        const existingData = targetSnap.data() as { uid?: string };
        if (existingData.uid !== user.uid) {
          return {
            ok: false as const,
            error: `@${targetUsername} is already taken. Please choose another username.`,
          };
        }
      } else {
        tx.set(usernameRef, {
          username: targetUsername,
          uid: user.uid,
          createdAt: serverTimestamp(),
        });
      }

      if (prevRef && prevSnap?.exists()) {
        const prevData = prevSnap.data() as { uid?: string };
        if (prevData.uid === user.uid) {
          tx.delete(prevRef);
        }
      }

      if (userSnap.exists()) {
        const userData = userSnap.data() as { profile?: UserProfile };
        const nextProfile = sanitizeProfile({
          ...(userData.profile ?? { name: user.displayName ?? '' }),
          username: targetUsername,
        });
        tx.update(userRef, {
          profile: nextProfile,
          updatedAt: serverTimestamp(),
        });
      }

      return { ok: true as const, username: targetUsername };
    });

    return result;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, usernamePath);
  }
}

export function subscribeToUserLedger(
  userId: string,
  callbacks: {
    onData: (state: LedgerState) => void;
    onError: (err: Error) => void;
  }
): () => void {
  const allowAdminCollections =
    Boolean(auth.currentUser?.emailVerified) &&
    isWhitelistedAdminEmail(auth.currentUser?.email);
  let rootDocData: Record<string, unknown> | null = null;
  let txList: Transaction[] = [];
  let salaryList: SalaryConfig[] = [];
  let appList: UserApp[] = [];
  let categoryList: UserCategory[] = [];
  let friendList: UserFriend[] = [];
  let calendarEventList: CalendarEvent[] = [];
  let deficitTxList: DeficitBankTransaction[] = [];
  let timeMachinePlanList: TimeMachinePlan[] = [];
  let cardList: UserCard[] = [];
  let automationList: AutomationRule[] = [];
  let financeTxList: FinanceBankTransaction[] = [];
  let businessLoanList: BusinessLoanRecord[] = [];
  let sellBusinessList: SellBusinessRecord[] = [];

  const ready = {
    root: false,
    tx: false,
    salary: false,
    app: false,
    category: false,
    friend: false,
    calendarEvent: false,
    deficitTx: false,
    timeMachinePlan: false,
    card: !allowAdminCollections,
    automation: !allowAdminCollections,
    financeTx: !allowAdminCollections,
    businessLoan: !allowAdminCollections,
    sellBusiness: !allowAdminCollections,
  };

  const emitIfReady = () => {
    if (
      !ready.root ||
      !ready.tx ||
      !ready.salary ||
      !ready.app ||
      !ready.category ||
      !ready.friend ||
      !ready.calendarEvent ||
      !ready.deficitTx ||
      !ready.timeMachinePlan ||
      !ready.card ||
      !ready.automation ||
      !ready.financeTx ||
      !ready.businessLoan ||
      !ready.sellBusiness
    ) {
      return;
    }

    const rawRootMonth =
      rootDocData && typeof rootDocData.rootMonth === 'string' && rootDocData.rootMonth
        ? rootDocData.rootMonth
        : null;

    const combined = sanitizeLedgerState({
      rootMonth: rawRootMonth,
      rootDate: rootDocData?.rootDate,
      rootBalance: rootDocData?.rootBalance ?? 0,
      manualOverrides: rootDocData?.manualOverrides ?? {},
      startingDates: rootDocData?.startingDates ?? {},
      suppressedSalaryMonths: rootDocData?.suppressedSalaryMonths ?? [],
      suppressedAutomationSlots: rootDocData?.suppressedAutomationSlots ?? [],
      defaultSavingsAppId: rootDocData?.defaultSavingsAppId,
      automationsEnabled: rootDocData?.automationsEnabled,
      cardsCashflowSyncEnabled: rootDocData?.cardsCashflowSyncEnabled,
      businessLoanEnabled: rootDocData?.businessLoanEnabled,
      calendarEnabled: rootDocData?.calendarEnabled,
      profile: rootDocData?.profile ?? { name: '' },
      transactions: txList,
      salaries: salaryList,
      apps: appList,
      categories: categoryList,
      friends: friendList,
      calendarEvents: calendarEventList,
      deficitBankTransactions: deficitTxList,
      timeMachinePlans: timeMachinePlanList,
      cards: cardList,
      automations: automationList,
      financeTransactions: financeTxList,
      businessLoans: businessLoanList,
      sellBusinesses: sellBusinessList,
    });

    callbacks.onData(combined);
  };

  const userPath = `users/${userId}`;
  const unsubRoot = onSnapshot(
    doc(db, 'users', userId),
    (snapshot) => {
      rootDocData = snapshot.exists() ? (snapshot.data() as Record<string, unknown>) : null;
      ready.root = true;
      emitIfReady();
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.GET, userPath);
      } catch (wrapped) {
        callbacks.onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );

  const txPath = `users/${userId}/transactions`;
  const unsubTx = onSnapshot(
    query(collection(db, 'users', userId, 'transactions'), where('userId', '==', userId), limit(2000)),
    (snapshot) => {
      txList = snapshot.docs.map((d) => d.data() as Transaction);
      ready.tx = true;
      emitIfReady();
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, txPath);
      } catch (wrapped) {
        callbacks.onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );

  const salaryPath = `users/${userId}/salaries`;
  const unsubSalaries = onSnapshot(
    query(collection(db, 'users', userId, 'salaries'), where('userId', '==', userId), limit(500)),
    (snapshot) => {
      salaryList = snapshot.docs.map((d) => d.data() as SalaryConfig);
      ready.salary = true;
      emitIfReady();
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, salaryPath);
      } catch (wrapped) {
        callbacks.onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );

  const appPath = `users/${userId}/apps`;
  const unsubApps = onSnapshot(
    query(collection(db, 'users', userId, 'apps'), where('userId', '==', userId), limit(500)),
    (snapshot) => {
      appList = snapshot.docs
        .map((d) => d.data() as UserApp)
        .sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0));
      ready.app = true;
      emitIfReady();
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, appPath);
      } catch (wrapped) {
        callbacks.onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );

  const categoryPath = `users/${userId}/categories`;
  const unsubCategories = onSnapshot(
    query(collection(db, 'users', userId, 'categories'), where('userId', '==', userId), limit(500)),
    (snapshot) => {
      categoryList = snapshot.docs
        .map((d) => d.data() as UserCategory)
        .sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0));
      ready.category = true;
      emitIfReady();
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, categoryPath);
      } catch (wrapped) {
        callbacks.onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );

  const friendPath = `users/${userId}/friends`;
  const unsubFriends = onSnapshot(
    query(collection(db, 'users', userId, 'friends'), where('userId', '==', userId), limit(500)),
    (snapshot) => {
      friendList = snapshot.docs
        .map((d) => d.data() as UserFriend)
        .sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0));
      ready.friend = true;
      emitIfReady();
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, friendPath);
      } catch (wrapped) {
        callbacks.onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );

  const calPath = `users/${userId}/calendarEvents`;
  const unsubCalendar = onSnapshot(
    query(collection(db, 'users', userId, 'calendarEvents'), where('userId', '==', userId), limit(1000)),
    (snapshot) => {
      calendarEventList = snapshot.docs
        .map((d) => d.data() as CalendarEvent)
        .sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0));
      ready.calendarEvent = true;
      emitIfReady();
    },
    (error) => {
      if (isPermissionDeniedError(error)) {
        calendarEventList = [];
        ready.calendarEvent = true;
        emitIfReady();
        return;
      }
      try {
        handleFirestoreError(error, OperationType.LIST, calPath);
      } catch (wrapped) {
        callbacks.onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );

  const deficitPath = `users/${userId}/deficitBankTransactions`;
  const unsubDeficit = onSnapshot(
    query(
      collection(db, 'users', userId, 'deficitBankTransactions'),
      where('userId', '==', userId),
      limit(1000)
    ),
    (snapshot) => {
      deficitTxList = snapshot.docs
        .map((d) => d.data() as DeficitBankTransaction)
        .sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0));
      ready.deficitTx = true;
      emitIfReady();
    },
    (error) => {
      if (isPermissionDeniedError(error)) {
        deficitTxList = [];
        ready.deficitTx = true;
        emitIfReady();
        return;
      }
      try {
        handleFirestoreError(error, OperationType.LIST, deficitPath);
      } catch (wrapped) {
        callbacks.onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );

  const plansPath = `users/${userId}/timeMachinePlans`;
  const unsubPlans = onSnapshot(
    query(
      collection(db, 'users', userId, 'timeMachinePlans'),
      where('userId', '==', userId),
      limit(500)
    ),
    (snapshot) => {
      timeMachinePlanList = snapshot.docs
        .map((d) => d.data() as TimeMachinePlan)
        .sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0));
      ready.timeMachinePlan = true;
      emitIfReady();
    },
    (error) => {
      if (isPermissionDeniedError(error)) {
        timeMachinePlanList = [];
        ready.timeMachinePlan = true;
        emitIfReady();
        return;
      }
      try {
        handleFirestoreError(error, OperationType.LIST, plansPath);
      } catch (wrapped) {
        callbacks.onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );

  let unsubCards: (() => void) | null = null;
  let unsubAutomations: (() => void) | null = null;
  let unsubFinanceTxs: (() => void) | null = null;
  let unsubBusinessLoans: (() => void) | null = null;
  let unsubSellBusinesses: (() => void) | null = null;
  if (allowAdminCollections) {
    const cardPath = `users/${userId}/cards`;
    unsubCards = onSnapshot(
      query(collection(db, 'users', userId, 'cards'), where('userId', '==', userId), limit(200)),
      (snapshot) => {
        cardList = snapshot.docs
          .map((d) => d.data() as UserCard)
          .sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0));
        ready.card = true;
        emitIfReady();
      },
      (error) => {
        if (isPermissionDeniedError(error)) {
          cardList = [];
          ready.card = true;
          emitIfReady();
          return;
        }
        try {
          handleFirestoreError(error, OperationType.LIST, cardPath);
        } catch (wrapped) {
          callbacks.onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
        }
      }
    );

    const autoPath = `users/${userId}/automations`;
    unsubAutomations = onSnapshot(
      query(collection(db, 'users', userId, 'automations'), where('userId', '==', userId), limit(200)),
      (snapshot) => {
        automationList = snapshot.docs
          .map((d) => d.data() as AutomationRule)
          .sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0));
        ready.automation = true;
        emitIfReady();
      },
      (error) => {
        if (isPermissionDeniedError(error)) {
          automationList = [];
          ready.automation = true;
          emitIfReady();
          return;
        }
        try {
          handleFirestoreError(error, OperationType.LIST, autoPath);
        } catch (wrapped) {
          callbacks.onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
        }
      }
    );

    const financeTxPath = `users/${userId}/financeTransactions`;
    unsubFinanceTxs = onSnapshot(
      query(
        collection(db, 'users', userId, 'financeTransactions'),
        where('userId', '==', userId),
        limit(2000)
      ),
      (snapshot) => {
        financeTxList = snapshot.docs
          .map((d) => d.data() as FinanceBankTransaction)
          .sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0));
        ready.financeTx = true;
        emitIfReady();
      },
      (error) => {
        if (isPermissionDeniedError(error)) {
          financeTxList = [];
          ready.financeTx = true;
          emitIfReady();
          return;
        }
        try {
          handleFirestoreError(error, OperationType.LIST, financeTxPath);
        } catch (wrapped) {
          callbacks.onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
        }
      }
    );

    const bizLoanPath = `users/${userId}/businessLoans`;
    unsubBusinessLoans = onSnapshot(
      query(collection(db, 'users', userId, 'businessLoans'), where('userId', '==', userId), limit(500)),
      (snapshot) => {
        businessLoanList = snapshot.docs
          .map((d) => d.data() as BusinessLoanRecord)
          .sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0));
        ready.businessLoan = true;
        emitIfReady();
      },
      (error) => {
        if (isPermissionDeniedError(error)) {
          businessLoanList = [];
          ready.businessLoan = true;
          emitIfReady();
          return;
        }
        try {
          handleFirestoreError(error, OperationType.LIST, bizLoanPath);
        } catch (wrapped) {
          callbacks.onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
        }
      }
    );

    const sellBizPath = `users/${userId}/sellBusinesses`;
    unsubSellBusinesses = onSnapshot(
      query(collection(db, 'users', userId, 'sellBusinesses'), where('userId', '==', userId), limit(200)),
      (snapshot) => {
        sellBusinessList = snapshot.docs
          .map((d) => d.data() as SellBusinessRecord)
          .sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0));
        ready.sellBusiness = true;
        emitIfReady();
      },
      (error) => {
        if (isPermissionDeniedError(error)) {
          sellBusinessList = [];
          ready.sellBusiness = true;
          emitIfReady();
          return;
        }
        try {
          handleFirestoreError(error, OperationType.LIST, sellBizPath);
        } catch (wrapped) {
          callbacks.onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
        }
      }
    );
  }

  return () => {
    unsubRoot();
    unsubTx();
    unsubSalaries();
    unsubApps();
    unsubCategories();
    unsubFriends();
    unsubCalendar();
    unsubDeficit();
    unsubPlans();
    if (unsubCards) unsubCards();
    if (unsubAutomations) unsubAutomations();
    if (unsubFinanceTxs) unsubFinanceTxs();
    if (unsubBusinessLoans) unsubBusinessLoans();
    if (unsubSellBusinesses) unsubSellBusinesses();
  };
}

export async function loadUserLedgerOnce(userId: string): Promise<{
  exists: boolean;
  state: LedgerState;
}> {
  const allowAdminCollections =
    Boolean(auth.currentUser?.emailVerified) &&
    isWhitelistedAdminEmail(auth.currentUser?.email);
  const userPath = `users/${userId}`;
  let rootSnap;
  try {
    rootSnap = await getDoc(doc(db, 'users', userId));
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, userPath);
  }

  const rootDocData = rootSnap?.exists()
    ? (rootSnap.data() as Record<string, unknown>)
    : null;

  const safeList = async <T,>(subcol: string, maxDocs: number, ignoreDenied = false): Promise<T[]> => {
    const subPath = `users/${userId}/${subcol}`;
    try {
      const snap = await getDocs(
        query(collection(db, 'users', userId, subcol), where('userId', '==', userId), limit(maxDocs))
      );
      return snap.docs.map((d) => d.data() as T);
    } catch (error) {
      if (ignoreDenied && isPermissionDeniedError(error)) {
        return [];
      }
      handleFirestoreError(error, OperationType.LIST, subPath);
    }
  };

  const [
    txList,
    salaryList,
    appList,
    categoryList,
    friendList,
    calendarEventList,
    deficitTxList,
    timeMachinePlanList,
    cardList,
    automationList,
    financeTxList,
    businessLoanList,
    sellBusinessList,
  ] = await Promise.all([
    safeList<Transaction>('transactions', 2000),
    safeList<SalaryConfig>('salaries', 500),
    safeList<UserApp>('apps', 500),
    safeList<UserCategory>('categories', 500),
    safeList<UserFriend>('friends', 500),
    safeList<CalendarEvent>('calendarEvents', 1000, true),
    safeList<DeficitBankTransaction>('deficitBankTransactions', 1000, true),
    safeList<TimeMachinePlan>('timeMachinePlans', 500, true),
    allowAdminCollections ? safeList<UserCard>('cards', 200, true) : Promise.resolve([]),
    allowAdminCollections ? safeList<AutomationRule>('automations', 200, true) : Promise.resolve([]),
    allowAdminCollections
      ? safeList<FinanceBankTransaction>('financeTransactions', 2000, true)
      : Promise.resolve([]),
    allowAdminCollections
      ? safeList<BusinessLoanRecord>('businessLoans', 500, true)
      : Promise.resolve([]),
    allowAdminCollections
      ? safeList<SellBusinessRecord>('sellBusinesses', 200, true)
      : Promise.resolve([]),
  ]);

  const rawRootMonth =
    rootDocData && typeof rootDocData.rootMonth === 'string' && rootDocData.rootMonth
      ? rootDocData.rootMonth
      : null;

  const combined = sanitizeLedgerState({
    rootMonth: rawRootMonth,
    rootDate: rootDocData?.rootDate,
    rootBalance: rootDocData?.rootBalance ?? 0,
    manualOverrides: rootDocData?.manualOverrides ?? {},
    startingDates: rootDocData?.startingDates ?? {},
    suppressedSalaryMonths: rootDocData?.suppressedSalaryMonths ?? [],
    suppressedAutomationSlots: rootDocData?.suppressedAutomationSlots ?? [],
    defaultSavingsAppId: rootDocData?.defaultSavingsAppId,
    automationsEnabled: rootDocData?.automationsEnabled,
    cardsCashflowSyncEnabled: rootDocData?.cardsCashflowSyncEnabled,
    businessLoanEnabled: rootDocData?.businessLoanEnabled,
    calendarEnabled: rootDocData?.calendarEnabled,
    profile: rootDocData?.profile ?? { name: '' },
    transactions: txList,
    salaries: salaryList,
    apps: appList,
    categories: categoryList,
    friends: friendList,
    calendarEvents: calendarEventList,
    deficitBankTransactions: deficitTxList,
    timeMachinePlans: timeMachinePlanList,
    cards: cardList,
    automations: automationList,
    financeTransactions: financeTxList,
    businessLoans: businessLoanList,
    sellBusinesses: sellBusinessList,
  });

  const hasData =
    combined.rootMonth !== null ||
    combined.transactions.length > 0 ||
    (combined.apps?.length ?? 0) > 0 ||
    (combined.cards?.length ?? 0) > 0 ||
    (combined.businessLoans?.length ?? 0) > 0 ||
    (combined.sellBusinesses?.length ?? 0) > 0;

  return { exists: Boolean(rootDocData) && hasData, state: combined };
}

function buildTransactionCreateDoc(userId: string, tx: Transaction) {
  const id = ensureValidId(tx.id);
  const salaryId =
    tx.salaryId && VALID_ID_REGEX.test(tx.salaryId) ? tx.salaryId : undefined;
  const sourceKind =
    tx.sourceKind === 'app' || tx.sourceKind === 'category' || tx.sourceKind === 'friend'
      ? tx.sourceKind
      : undefined;
  const sourceId =
    sourceKind && tx.sourceId && VALID_ID_REGEX.test(tx.sourceId) ? tx.sourceId : undefined;
  const loanGroupId =
    tx.loanGroupId && VALID_ID_REGEX.test(tx.loanGroupId) ? tx.loanGroupId : undefined;
  const loanInterestPct =
    typeof tx.loanInterestPct === 'number' &&
    Number.isFinite(tx.loanInterestPct) &&
    tx.loanInterestPct >= 0
      ? tx.loanInterestPct
      : undefined;
  const cardId =
    tx.cardId && VALID_ID_REGEX.test(tx.cardId) ? tx.cardId : undefined;
  const paymentMethodAppId =
    tx.paymentMethodAppId && VALID_ID_REGEX.test(tx.paymentMethodAppId)
      ? tx.paymentMethodAppId
      : undefined;
  const cardPaymentForCardId =
    tx.cardPaymentForCardId && VALID_ID_REGEX.test(tx.cardPaymentForCardId)
      ? tx.cardPaymentForCardId
      : undefined;
  const automationId =
    tx.automationId && VALID_ID_REGEX.test(tx.automationId) ? tx.automationId : undefined;
  const automationMonthKey =
    tx.automationMonthKey && isValidMonthKey(tx.automationMonthKey)
      ? tx.automationMonthKey
      : undefined;
  const linkedFinanceTxId =
    tx.linkedFinanceTxId && VALID_ID_REGEX.test(tx.linkedFinanceTxId)
      ? tx.linkedFinanceTxId
      : undefined;
  const descriptionTags = sanitizeDescriptionTags(tx.descriptionTags);

  return {
    userId,
    id,
    date: isValidDateKey(tx.date) ? tx.date : '1970-01-01',
    description: (tx.description.trim() || 'Transaction').slice(0, 300),
    type: tx.type === 'inflow' ? 'inflow' : 'outflow',
    amount: Math.max(0, Number.isFinite(tx.amount) ? tx.amount : 0),
    status:
      tx.status === 'confirmed' || tx.status === 'missed' ? tx.status : 'pending',
    createdAt: Number.isFinite(tx.createdAt) && tx.createdAt >= 0 ? tx.createdAt : Date.now(),
    ...(salaryId ? { salaryId } : {}),
    ...(tx.salaryEdited === true ? { salaryEdited: true } : {}),
    ...(sourceKind && sourceId ? { sourceKind, sourceId } : {}),
    ...(descriptionTags ? { descriptionTags } : {}),
    ...(tx.hearted === true ? { hearted: true } : {}),
    ...(tx.hidden === true ? { hidden: true } : {}),
    ...(tx.isLoan === true ? { isLoan: true } : {}),
    ...(loanGroupId ? { loanGroupId } : {}),
    ...(loanInterestPct !== undefined ? { loanInterestPct } : {}),
    ...(cardId ? { cardId } : {}),
    ...(paymentMethodAppId ? { paymentMethodAppId } : {}),
    ...(tx.isCardCreditCharge === true ? { isCardCreditCharge: true } : {}),
    ...(tx.isCreditDisplayOnly === true ? { isCreditDisplayOnly: true } : {}),
    ...(tx.loanDepositBankId && VALID_ID_REGEX.test(tx.loanDepositBankId)
      ? { loanDepositBankId: tx.loanDepositBankId }
      : {}),
    ...(cardPaymentForCardId ? { cardPaymentForCardId } : {}),
    ...(automationId ? { automationId } : {}),
    ...(automationMonthKey ? { automationMonthKey } : {}),
    ...(tx.automationEdited === true ? { automationEdited: true } : {}),
    ...(linkedFinanceTxId ? { linkedFinanceTxId } : {}),
    ...(typeof tx.loanPrincipalAmount === 'number' &&
    Number.isFinite(tx.loanPrincipalAmount) &&
    tx.loanPrincipalAmount >= 0
      ? { loanPrincipalAmount: tx.loanPrincipalAmount }
      : {}),
    ...(typeof tx.loanTerms === 'number' &&
    Number.isFinite(tx.loanTerms) &&
    tx.loanTerms >= 1 &&
    tx.loanTerms <= 600
      ? { loanTerms: Math.round(tx.loanTerms) }
      : {}),
    ...(tx.businessLoanId && VALID_ID_REGEX.test(tx.businessLoanId)
      ? { businessLoanId: tx.businessLoanId }
      : {}),
    ...(tx.businessLoanRole === 'borrower_inflow' || tx.businessLoanRole === 'card_outflow'
      ? { businessLoanRole: tx.businessLoanRole }
      : {}),
    ...(tx.sellBusinessId && VALID_ID_REGEX.test(tx.sellBusinessId)
      ? { sellBusinessId: tx.sellBusinessId }
      : {}),
    ...(tx.sellBatchId && VALID_ID_REGEX.test(tx.sellBatchId)
      ? { sellBatchId: tx.sellBatchId }
      : {}),
    ...(tx.calendarEventId && VALID_ID_REGEX.test(tx.calendarEventId)
      ? { calendarEventId: tx.calendarEventId }
      : {}),
    ...(tx.deficitBankTxId && VALID_ID_REGEX.test(tx.deficitBankTxId)
      ? { deficitBankTxId: tx.deficitBankTxId }
      : {}),
    serverCreatedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
}

function buildTransactionUpdateDoc(prevTx: Transaction, nextTx: Transaction) {
  const salaryId =
    nextTx.salaryId && VALID_ID_REGEX.test(nextTx.salaryId) ? nextTx.salaryId : undefined;
  const sourceKind =
    nextTx.sourceKind === 'app' ||
    nextTx.sourceKind === 'category' ||
    nextTx.sourceKind === 'friend'
      ? nextTx.sourceKind
      : undefined;
  const sourceId =
    sourceKind && nextTx.sourceId && VALID_ID_REGEX.test(nextTx.sourceId)
      ? nextTx.sourceId
      : undefined;
  const loanGroupId =
    nextTx.loanGroupId && VALID_ID_REGEX.test(nextTx.loanGroupId)
      ? nextTx.loanGroupId
      : undefined;
  const loanInterestPct =
    typeof nextTx.loanInterestPct === 'number' &&
    Number.isFinite(nextTx.loanInterestPct) &&
    nextTx.loanInterestPct >= 0
      ? nextTx.loanInterestPct
      : undefined;
  const cardId =
    nextTx.cardId && VALID_ID_REGEX.test(nextTx.cardId) ? nextTx.cardId : undefined;
  const paymentMethodAppId =
    nextTx.paymentMethodAppId && VALID_ID_REGEX.test(nextTx.paymentMethodAppId)
      ? nextTx.paymentMethodAppId
      : undefined;
  const cardPaymentForCardId =
    nextTx.cardPaymentForCardId && VALID_ID_REGEX.test(nextTx.cardPaymentForCardId)
      ? nextTx.cardPaymentForCardId
      : undefined;

  const payload: Record<string, unknown | FieldValue> = {
    date: isValidDateKey(nextTx.date) ? nextTx.date : '1970-01-01',
    description: (nextTx.description.trim() || 'Transaction').slice(0, 300),
    type: nextTx.type === 'inflow' ? 'inflow' : 'outflow',
    amount: Math.max(0, Number.isFinite(nextTx.amount) ? nextTx.amount : 0),
    status:
      nextTx.status === 'confirmed' || nextTx.status === 'missed'
        ? nextTx.status
        : 'pending',
    createdAt:
      Number.isFinite(nextTx.createdAt) && nextTx.createdAt >= 0
        ? nextTx.createdAt
        : Date.now(),
    updatedAt: serverTimestamp(),
  };

  if (salaryId) payload.salaryId = salaryId;
  else if (prevTx.salaryId !== undefined) payload.salaryId = deleteField();

  if (nextTx.salaryEdited === true) payload.salaryEdited = true;
  else if (prevTx.salaryEdited !== undefined) payload.salaryEdited = deleteField();

  if (sourceKind && sourceId) {
    payload.sourceKind = sourceKind;
    payload.sourceId = sourceId;
  } else {
    if (prevTx.sourceKind !== undefined) payload.sourceKind = deleteField();
    if (prevTx.sourceId !== undefined) payload.sourceId = deleteField();
  }

  const descriptionTags = sanitizeDescriptionTags(nextTx.descriptionTags);
  if (descriptionTags) payload.descriptionTags = descriptionTags;
  else if (prevTx.descriptionTags !== undefined) payload.descriptionTags = deleteField();

  if (nextTx.hearted === true) payload.hearted = true;
  else if (prevTx.hearted !== undefined) payload.hearted = deleteField();

  if (nextTx.hidden === true) payload.hidden = true;
  else if (prevTx.hidden !== undefined) payload.hidden = deleteField();

  if (nextTx.isLoan === true) payload.isLoan = true;
  else if (prevTx.isLoan !== undefined) payload.isLoan = deleteField();

  if (loanGroupId) payload.loanGroupId = loanGroupId;
  else if (prevTx.loanGroupId !== undefined) payload.loanGroupId = deleteField();

  if (loanInterestPct !== undefined) payload.loanInterestPct = loanInterestPct;
  else if (prevTx.loanInterestPct !== undefined) payload.loanInterestPct = deleteField();

  if (cardId) payload.cardId = cardId;
  else if (prevTx.cardId !== undefined) payload.cardId = deleteField();

  if (paymentMethodAppId) payload.paymentMethodAppId = paymentMethodAppId;
  else if (prevTx.paymentMethodAppId !== undefined) payload.paymentMethodAppId = deleteField();

  if (nextTx.isCardCreditCharge === true) payload.isCardCreditCharge = true;
  else if (prevTx.isCardCreditCharge !== undefined) payload.isCardCreditCharge = deleteField();

  if (nextTx.isCreditDisplayOnly === true) payload.isCreditDisplayOnly = true;
  else if (prevTx.isCreditDisplayOnly !== undefined) payload.isCreditDisplayOnly = deleteField();

  const loanDepositBankId =
    nextTx.loanDepositBankId && VALID_ID_REGEX.test(nextTx.loanDepositBankId)
      ? nextTx.loanDepositBankId
      : undefined;
  if (loanDepositBankId) payload.loanDepositBankId = loanDepositBankId;
  else if (prevTx.loanDepositBankId !== undefined) payload.loanDepositBankId = deleteField();

  if (cardPaymentForCardId) payload.cardPaymentForCardId = cardPaymentForCardId;
  else if (prevTx.cardPaymentForCardId !== undefined) payload.cardPaymentForCardId = deleteField();

  const automationId =
    nextTx.automationId && VALID_ID_REGEX.test(nextTx.automationId)
      ? nextTx.automationId
      : undefined;
  if (automationId) payload.automationId = automationId;
  else if (prevTx.automationId !== undefined) payload.automationId = deleteField();

  const automationMonthKey =
    nextTx.automationMonthKey && isValidMonthKey(nextTx.automationMonthKey)
      ? nextTx.automationMonthKey
      : undefined;
  if (automationMonthKey) payload.automationMonthKey = automationMonthKey;
  else if (prevTx.automationMonthKey !== undefined) payload.automationMonthKey = deleteField();

  if (nextTx.automationEdited === true) payload.automationEdited = true;
  else if (prevTx.automationEdited !== undefined) payload.automationEdited = deleteField();

  const linkedFinanceTxId =
    nextTx.linkedFinanceTxId && VALID_ID_REGEX.test(nextTx.linkedFinanceTxId)
      ? nextTx.linkedFinanceTxId
      : undefined;
  if (linkedFinanceTxId) payload.linkedFinanceTxId = linkedFinanceTxId;
  else if (prevTx.linkedFinanceTxId !== undefined) payload.linkedFinanceTxId = deleteField();

  const loanPrincipalAmount =
    typeof nextTx.loanPrincipalAmount === 'number' &&
    Number.isFinite(nextTx.loanPrincipalAmount) &&
    nextTx.loanPrincipalAmount >= 0
      ? nextTx.loanPrincipalAmount
      : undefined;
  if (loanPrincipalAmount !== undefined) payload.loanPrincipalAmount = loanPrincipalAmount;
  else if (prevTx.loanPrincipalAmount !== undefined) payload.loanPrincipalAmount = deleteField();

  const loanTerms =
    typeof nextTx.loanTerms === 'number' &&
    Number.isFinite(nextTx.loanTerms) &&
    nextTx.loanTerms >= 1 &&
    nextTx.loanTerms <= 600
      ? Math.round(nextTx.loanTerms)
      : undefined;
  if (loanTerms !== undefined) payload.loanTerms = loanTerms;
  else if (prevTx.loanTerms !== undefined) payload.loanTerms = deleteField();

  const businessLoanId =
    nextTx.businessLoanId && VALID_ID_REGEX.test(nextTx.businessLoanId)
      ? nextTx.businessLoanId
      : undefined;
  if (businessLoanId) payload.businessLoanId = businessLoanId;
  else if (prevTx.businessLoanId !== undefined) payload.businessLoanId = deleteField();

  const businessLoanRole =
    nextTx.businessLoanRole === 'borrower_inflow' || nextTx.businessLoanRole === 'card_outflow'
      ? nextTx.businessLoanRole
      : undefined;
  if (businessLoanRole) payload.businessLoanRole = businessLoanRole;
  else if (prevTx.businessLoanRole !== undefined) payload.businessLoanRole = deleteField();

  const sellBusinessId =
    nextTx.sellBusinessId && VALID_ID_REGEX.test(nextTx.sellBusinessId)
      ? nextTx.sellBusinessId
      : undefined;
  if (sellBusinessId) payload.sellBusinessId = sellBusinessId;
  else if (prevTx.sellBusinessId !== undefined) payload.sellBusinessId = deleteField();

  const sellBatchId =
    nextTx.sellBatchId && VALID_ID_REGEX.test(nextTx.sellBatchId)
      ? nextTx.sellBatchId
      : undefined;
  if (sellBatchId) payload.sellBatchId = sellBatchId;
  else if (prevTx.sellBatchId !== undefined) payload.sellBatchId = deleteField();

  const calendarEventId =
    nextTx.calendarEventId && VALID_ID_REGEX.test(nextTx.calendarEventId)
      ? nextTx.calendarEventId
      : undefined;
  if (calendarEventId) payload.calendarEventId = calendarEventId;
  else if (prevTx.calendarEventId !== undefined) payload.calendarEventId = deleteField();

  const deficitBankTxId =
    nextTx.deficitBankTxId && VALID_ID_REGEX.test(nextTx.deficitBankTxId)
      ? nextTx.deficitBankTxId
      : undefined;
  if (deficitBankTxId) payload.deficitBankTxId = deficitBankTxId;
  else if (prevTx.deficitBankTxId !== undefined) payload.deficitBankTxId = deleteField();

  return payload;
}

function buildSalaryCreateDoc(userId: string, salary: SalaryConfig) {
  return {
    userId,
    id: ensureValidId(salary.id),
    name: (salary.name.trim() || 'Salary').slice(0, 100),
    dayOfMonth: Math.min(31, Math.max(1, Math.round(salary.dayOfMonth || 1))),
    amount: Math.max(0, Number.isFinite(salary.amount) ? salary.amount : 0),
    enabled: Boolean(salary.enabled),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
}

function buildSalaryUpdateDoc(salary: SalaryConfig) {
  return {
    name: (salary.name.trim() || 'Salary').slice(0, 100),
    dayOfMonth: Math.min(31, Math.max(1, Math.round(salary.dayOfMonth || 1))),
    amount: Math.max(0, Number.isFinite(salary.amount) ? salary.amount : 0),
    enabled: Boolean(salary.enabled),
    updatedAt: serverTimestamp(),
  };
}

function buildAppCreateDoc(userId: string, app: UserApp) {
  const kind = app.kind === 'debt' ? 'debt' : 'savings';
  const presetId =
    app.presetId && VALID_ID_REGEX.test(app.presetId) ? app.presetId : undefined;
  const color = HEX_COLOR_REGEX.test(app.color) ? app.color : '#31b5ff';
  return {
    userId,
    id: ensureValidId(app.id),
    kind,
    name: (app.name.trim() || 'App').slice(0, 100),
    color,
    ...(presetId ? { presetId } : {}),
    ...(kind === 'debt' && app.creditLimit !== undefined && Number.isFinite(app.creditLimit)
      ? { creditLimit: Math.max(0, app.creditLimit) }
      : {}),
    ...(kind === 'debt' &&
    app.statementDay !== undefined &&
    Number.isInteger(app.statementDay) &&
    app.statementDay >= 1 &&
    app.statementDay <= 31
      ? { statementDay: app.statementDay }
      : {}),
    ...(kind === 'debt' &&
    app.dueDay !== undefined &&
    Number.isInteger(app.dueDay) &&
    app.dueDay >= 1 &&
    app.dueDay <= 31
      ? { dueDay: app.dueDay }
      : {}),
    createdAt: Number.isFinite(app.createdAt) && app.createdAt >= 0 ? app.createdAt : Date.now(),
    serverCreatedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
}

function buildAppUpdateDoc(prevApp: UserApp, nextApp: UserApp) {
  const kind = nextApp.kind === 'debt' ? 'debt' : 'savings';
  const presetId =
    nextApp.presetId && VALID_ID_REGEX.test(nextApp.presetId) ? nextApp.presetId : undefined;
  const color = HEX_COLOR_REGEX.test(nextApp.color) ? nextApp.color : '#31b5ff';

  const payload: Record<string, unknown | FieldValue> = {
    kind,
    name: (nextApp.name.trim() || 'App').slice(0, 100),
    color,
    updatedAt: serverTimestamp(),
  };

  if (presetId) payload.presetId = presetId;
  else if (prevApp.presetId !== undefined) payload.presetId = deleteField();

  if (kind === 'debt' && nextApp.creditLimit !== undefined && Number.isFinite(nextApp.creditLimit)) {
    payload.creditLimit = Math.max(0, nextApp.creditLimit);
  } else if (prevApp.creditLimit !== undefined) {
    payload.creditLimit = deleteField();
  }

  if (
    kind === 'debt' &&
    nextApp.statementDay !== undefined &&
    Number.isInteger(nextApp.statementDay) &&
    nextApp.statementDay >= 1 &&
    nextApp.statementDay <= 31
  ) {
    payload.statementDay = nextApp.statementDay;
  } else if (prevApp.statementDay !== undefined) {
    payload.statementDay = deleteField();
  }

  if (
    kind === 'debt' &&
    nextApp.dueDay !== undefined &&
    Number.isInteger(nextApp.dueDay) &&
    nextApp.dueDay >= 1 &&
    nextApp.dueDay <= 31
  ) {
    payload.dueDay = nextApp.dueDay;
  } else if (prevApp.dueDay !== undefined) {
    payload.dueDay = deleteField();
  }

  return payload;
}

function buildCategoryCreateDoc(userId: string, cat: UserCategory) {
  const color = HEX_COLOR_REGEX.test(cat.color) ? cat.color : '#31b5ff';
  const description = cat.description?.trim().slice(0, 300);
  const iconId =
    cat.iconId && VALID_SHORT_ID_REGEX.test(cat.iconId) ? cat.iconId : undefined;
  return {
    userId,
    id: ensureValidId(cat.id),
    name: (cat.name.trim() || 'Category').slice(0, 100),
    ...(description ? { description } : {}),
    color,
    ...(iconId ? { iconId } : {}),
    createdAt: Number.isFinite(cat.createdAt) && cat.createdAt >= 0 ? cat.createdAt : Date.now(),
    serverCreatedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
}

function buildCategoryUpdateDoc(prevCat: UserCategory, nextCat: UserCategory) {
  const color = HEX_COLOR_REGEX.test(nextCat.color) ? nextCat.color : '#31b5ff';
  const description = nextCat.description?.trim().slice(0, 300);
  const iconId =
    nextCat.iconId && VALID_SHORT_ID_REGEX.test(nextCat.iconId) ? nextCat.iconId : undefined;

  const payload: Record<string, unknown | FieldValue> = {
    name: (nextCat.name.trim() || 'Category').slice(0, 100),
    color,
    updatedAt: serverTimestamp(),
  };

  if (description) payload.description = description;
  else if (prevCat.description !== undefined) payload.description = deleteField();

  if (iconId) payload.iconId = iconId;
  else if (prevCat.iconId !== undefined) payload.iconId = deleteField();

  return payload;
}

function buildFriendCreateDoc(userId: string, friend: UserFriend) {
  const color = HEX_COLOR_REGEX.test(friend.color) ? friend.color : '#31b5ff';
  const logoId = VALID_SHORT_ID_REGEX.test(friend.logoId) ? friend.logoId : 'funny-01';
  return {
    userId,
    id: ensureValidId(friend.id),
    name: (friend.name.trim() || 'Friend').slice(0, 100),
    logoId,
    color,
    createdAt:
      Number.isFinite(friend.createdAt) && friend.createdAt >= 0 ? friend.createdAt : Date.now(),
    serverCreatedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
}

function buildFriendUpdateDoc(friend: UserFriend) {
  const color = HEX_COLOR_REGEX.test(friend.color) ? friend.color : '#31b5ff';
  const logoId = VALID_SHORT_ID_REGEX.test(friend.logoId) ? friend.logoId : 'funny-01';
  return {
    name: (friend.name.trim() || 'Friend').slice(0, 100),
    logoId,
    color,
    updatedAt: serverTimestamp(),
  };
}

function clampCardDay(val?: number): number | undefined {
  if (val === undefined) return undefined;
  const n = Math.round(Number(val));
  return Number.isInteger(n) && n >= 1 && n <= 31 ? n : undefined;
}

function buildCardCreateDoc(userId: string, card: UserCard) {
  const preset = getCardPreset(card.presetId);
  const presetId = VALID_CARD_PRESET_IDS.has(card.presetId)
    ? card.presetId
    : 'credit-obsidian';
  const kind = preset?.kind ?? (card.kind === 'debit' ? 'debit' : 'credit');
  const variantColor = HEX_COLOR_REGEX.test(card.variantColor)
    ? card.variantColor
    : preset?.variantColor ?? '#121212';
  const linkedAppId =
    kind === 'debit' && card.linkedAppId && VALID_ID_REGEX.test(card.linkedAppId)
      ? card.linkedAppId
      : undefined;
  const bStart = kind === 'credit' ? clampCardDay(card.billingCycleStartDay) : undefined;
  const bEnd = kind === 'credit' ? clampCardDay(card.billingCycleEndDay) : undefined;
  const sDay = kind === 'credit' ? clampCardDay(card.statementDay) : undefined;
  const dDay = kind === 'credit' ? clampCardDay(card.dueDay) : undefined;
  const graceRaw = card.gracePeriodDays !== undefined ? Math.round(Number(card.gracePeriodDays)) : NaN;
  const gDays =
    kind === 'credit' && Number.isInteger(graceRaw) && graceRaw >= 1 && graceRaw <= 90
      ? graceRaw
      : undefined;
  const interestRaw =
    card.defaultMonthlyInterestPct !== undefined ? Number(card.defaultMonthlyInterestPct) : NaN;
  const defaultInterest =
    kind === 'credit' && Number.isFinite(interestRaw) && interestRaw >= 0 && interestRaw <= 1000
      ? Math.round(interestRaw * 10000) / 10000
      : undefined;
  const usageMode =
    kind === 'credit' &&
    (card.creditUsageMode === 'credit' ||
      card.creditUsageMode === 'cash_loan' ||
      card.creditUsageMode === 'both')
      ? card.creditUsageMode
      : undefined;

  return {
    userId,
    id: ensureValidId(card.id),
    presetId,
    kind,
    name: (card.name.trim() || preset?.name || 'Card').slice(0, 100),
    variantColor,
    ...(kind === 'credit' && card.creditLimit !== undefined && Number.isFinite(card.creditLimit)
      ? { creditLimit: Math.max(0, card.creditLimit) }
      : {}),
    ...(bStart !== undefined ? { billingCycleStartDay: bStart } : {}),
    ...(bEnd !== undefined ? { billingCycleEndDay: bEnd } : {}),
    ...(sDay !== undefined ? { statementDay: sDay } : {}),
    ...(dDay !== undefined ? { dueDay: dDay } : {}),
    ...(gDays !== undefined ? { gracePeriodDays: gDays } : {}),
    ...(defaultInterest !== undefined ? { defaultMonthlyInterestPct: defaultInterest } : {}),
    ...(usageMode !== undefined ? { creditUsageMode: usageMode } : {}),
    ...(linkedAppId ? { linkedAppId } : {}),
    ...(typeof card.cashflowSyncEnabled === 'boolean'
      ? { cashflowSyncEnabled: card.cashflowSyncEnabled }
      : {}),
    createdAt: Number.isFinite(card.createdAt) && card.createdAt >= 0 ? card.createdAt : Date.now(),
    serverCreatedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
}

function buildCardUpdateDoc(prevCard: UserCard, nextCard: UserCard) {
  const preset = getCardPreset(nextCard.presetId);
  const presetId = VALID_CARD_PRESET_IDS.has(nextCard.presetId)
    ? nextCard.presetId
    : 'credit-obsidian';
  const kind = preset?.kind ?? (nextCard.kind === 'debit' ? 'debit' : 'credit');
  const variantColor = HEX_COLOR_REGEX.test(nextCard.variantColor)
    ? nextCard.variantColor
    : preset?.variantColor ?? '#121212';

  const payload: Record<string, unknown | FieldValue> = {
    presetId,
    kind,
    name: (nextCard.name.trim() || preset?.name || 'Card').slice(0, 100),
    variantColor,
    updatedAt: serverTimestamp(),
  };

  if (kind === 'credit' && nextCard.creditLimit !== undefined && Number.isFinite(nextCard.creditLimit)) {
    payload.creditLimit = Math.max(0, nextCard.creditLimit);
  } else if (prevCard.creditLimit !== undefined) {
    payload.creditLimit = deleteField();
  }

  const bStart = kind === 'credit' ? clampCardDay(nextCard.billingCycleStartDay) : undefined;
  if (bStart !== undefined) payload.billingCycleStartDay = bStart;
  else if (prevCard.billingCycleStartDay !== undefined) payload.billingCycleStartDay = deleteField();

  const bEnd = kind === 'credit' ? clampCardDay(nextCard.billingCycleEndDay) : undefined;
  if (bEnd !== undefined) payload.billingCycleEndDay = bEnd;
  else if (prevCard.billingCycleEndDay !== undefined) payload.billingCycleEndDay = deleteField();

  const sDay = kind === 'credit' ? clampCardDay(nextCard.statementDay) : undefined;
  if (sDay !== undefined) payload.statementDay = sDay;
  else if (prevCard.statementDay !== undefined) payload.statementDay = deleteField();

  const dDay = kind === 'credit' ? clampCardDay(nextCard.dueDay) : undefined;
  if (dDay !== undefined) payload.dueDay = dDay;
  else if (prevCard.dueDay !== undefined) payload.dueDay = deleteField();

  const graceRaw =
    nextCard.gracePeriodDays !== undefined ? Math.round(Number(nextCard.gracePeriodDays)) : NaN;
  const gDays =
    kind === 'credit' && Number.isInteger(graceRaw) && graceRaw >= 1 && graceRaw <= 90
      ? graceRaw
      : undefined;
  if (gDays !== undefined) payload.gracePeriodDays = gDays;
  else if (prevCard.gracePeriodDays !== undefined) payload.gracePeriodDays = deleteField();

  const interestRaw =
    nextCard.defaultMonthlyInterestPct !== undefined
      ? Number(nextCard.defaultMonthlyInterestPct)
      : NaN;
  const defaultInterest =
    kind === 'credit' && Number.isFinite(interestRaw) && interestRaw >= 0 && interestRaw <= 1000
      ? Math.round(interestRaw * 10000) / 10000
      : undefined;
  if (defaultInterest !== undefined) payload.defaultMonthlyInterestPct = defaultInterest;
  else if (prevCard.defaultMonthlyInterestPct !== undefined) {
    payload.defaultMonthlyInterestPct = deleteField();
  }

  const usageMode =
    kind === 'credit' &&
    (nextCard.creditUsageMode === 'credit' ||
      nextCard.creditUsageMode === 'cash_loan' ||
      nextCard.creditUsageMode === 'both')
      ? nextCard.creditUsageMode
      : undefined;
  if (usageMode !== undefined) payload.creditUsageMode = usageMode;
  else if (prevCard.creditUsageMode !== undefined) payload.creditUsageMode = deleteField();

  const linkedAppId =
    kind === 'debit' && nextCard.linkedAppId && VALID_ID_REGEX.test(nextCard.linkedAppId)
      ? nextCard.linkedAppId
      : undefined;
  if (linkedAppId) payload.linkedAppId = linkedAppId;
  else if (prevCard.linkedAppId !== undefined) payload.linkedAppId = deleteField();

  if (typeof nextCard.cashflowSyncEnabled === 'boolean') {
    payload.cashflowSyncEnabled = nextCard.cashflowSyncEnabled;
  } else if (prevCard.cashflowSyncEnabled !== undefined) {
    payload.cashflowSyncEnabled = deleteField();
  }

  return payload;
}

function sanitizeAutomationMonthsList(months: number[]): number[] {
  const unique = Array.from(
    new Set(
      (Array.isArray(months) ? months : [])
        .map((m) => Math.round(Number(m)))
        .filter((m) => Number.isInteger(m) && m >= 1 && m <= 12)
    )
  )
    .sort((a, b) => a - b)
    .slice(0, 12);
  return unique.length > 0 ? unique : [1];
}

function buildAutomationCreateDoc(userId: string, rule: AutomationRule) {
  const iconId = VALID_SHORT_ID_REGEX.test(rule.iconId) ? rule.iconId : 'bills';
  const categoryId =
    rule.categoryId && VALID_ID_REGEX.test(rule.categoryId) ? rule.categoryId : undefined;
  const sourceKind =
    rule.sourceKind === 'app' || rule.sourceKind === 'category' || rule.sourceKind === 'friend'
      ? rule.sourceKind
      : undefined;
  const sourceId =
    sourceKind && rule.sourceId && VALID_ID_REGEX.test(rule.sourceId) ? rule.sourceId : undefined;
  const isLoanAutomation = rule.isLoanAutomation === true ? true : undefined;
  const loanAutomationMode =
    isLoanAutomation && (rule.loanAutomationMode === 'cash' || rule.loanAutomationMode === 'credit')
      ? rule.loanAutomationMode
      : isLoanAutomation
        ? 'cash'
        : undefined;
  const loanInterestPct =
    isLoanAutomation && Number.isFinite(rule.loanInterestPct) && (rule.loanInterestPct ?? 0) >= 0
      ? Math.round((rule.loanInterestPct ?? 0) * 10000) / 10000
      : isLoanAutomation
        ? 0
        : undefined;
  const loanTerms =
    isLoanAutomation && Number.isFinite(rule.loanTerms)
      ? Math.max(1, Math.min(60, Math.round(rule.loanTerms ?? 1)))
      : isLoanAutomation
        ? 1
        : undefined;
  const loanCardId =
    isLoanAutomation && rule.loanCardId && VALID_ID_REGEX.test(rule.loanCardId)
      ? rule.loanCardId
      : undefined;
  const loanDepositBankId =
    isLoanAutomation && rule.loanDepositBankId && VALID_ID_REGEX.test(rule.loanDepositBankId)
      ? rule.loanDepositBankId
      : undefined;
  const yearNum = Math.round(Number(rule.year));
  const year =
    Number.isInteger(yearNum) && yearNum >= 1970 && yearNum <= 2999
      ? yearNum
      : new Date().getFullYear();

  return {
    userId,
    id: ensureValidId(rule.id),
    type: rule.type === 'inflow' ? 'inflow' : 'outflow',
    tagName: (rule.tagName.trim() || 'Automation').slice(0, 100),
    iconId,
    ...(categoryId ? { categoryId } : {}),
    ...(sourceKind && sourceId ? { sourceKind, sourceId } : {}),
    ...(isLoanAutomation ? { isLoanAutomation } : {}),
    ...(loanAutomationMode ? { loanAutomationMode } : {}),
    ...(loanInterestPct !== undefined ? { loanInterestPct } : {}),
    ...(loanTerms !== undefined ? { loanTerms } : {}),
    ...(loanCardId ? { loanCardId } : {}),
    ...(loanDepositBankId ? { loanDepositBankId } : {}),
    amount: Math.max(0, Number.isFinite(rule.amount) ? rule.amount : 0),
    dayOfMonth: Math.min(31, Math.max(1, Math.round(rule.dayOfMonth || 1))),
    year,
    months: sanitizeAutomationMonthsList(rule.months),
    enabled: Boolean(rule.enabled),
    createdAt: Number.isFinite(rule.createdAt) && rule.createdAt >= 0 ? rule.createdAt : Date.now(),
    serverCreatedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
}

function buildAutomationUpdateDoc(prevRule: AutomationRule, nextRule: AutomationRule) {
  const iconId = VALID_SHORT_ID_REGEX.test(nextRule.iconId) ? nextRule.iconId : 'bills';
  const categoryId =
    nextRule.categoryId && VALID_ID_REGEX.test(nextRule.categoryId)
      ? nextRule.categoryId
      : undefined;
  const sourceKind =
    nextRule.sourceKind === 'app' ||
    nextRule.sourceKind === 'category' ||
    nextRule.sourceKind === 'friend'
      ? nextRule.sourceKind
      : undefined;
  const sourceId =
    sourceKind && nextRule.sourceId && VALID_ID_REGEX.test(nextRule.sourceId)
      ? nextRule.sourceId
      : undefined;
  const isLoanAutomation = nextRule.isLoanAutomation === true ? true : undefined;
  const loanAutomationMode =
    isLoanAutomation &&
    (nextRule.loanAutomationMode === 'cash' || nextRule.loanAutomationMode === 'credit')
      ? nextRule.loanAutomationMode
      : isLoanAutomation
        ? 'cash'
        : undefined;
  const loanInterestPct =
    isLoanAutomation &&
    Number.isFinite(nextRule.loanInterestPct) &&
    (nextRule.loanInterestPct ?? 0) >= 0
      ? Math.round((nextRule.loanInterestPct ?? 0) * 10000) / 10000
      : isLoanAutomation
        ? 0
        : undefined;
  const loanTerms =
    isLoanAutomation && Number.isFinite(nextRule.loanTerms)
      ? Math.max(1, Math.min(60, Math.round(nextRule.loanTerms ?? 1)))
      : isLoanAutomation
        ? 1
        : undefined;
  const loanCardId =
    isLoanAutomation && nextRule.loanCardId && VALID_ID_REGEX.test(nextRule.loanCardId)
      ? nextRule.loanCardId
      : undefined;
  const loanDepositBankId =
    isLoanAutomation &&
    nextRule.loanDepositBankId &&
    VALID_ID_REGEX.test(nextRule.loanDepositBankId)
      ? nextRule.loanDepositBankId
      : undefined;
  const yearNum = Math.round(Number(nextRule.year));
  const year =
    Number.isInteger(yearNum) && yearNum >= 1970 && yearNum <= 2999
      ? yearNum
      : new Date().getFullYear();

  const payload: Record<string, unknown | FieldValue> = {
    type: nextRule.type === 'inflow' ? 'inflow' : 'outflow',
    tagName: (nextRule.tagName.trim() || 'Automation').slice(0, 100),
    iconId,
    amount: Math.max(0, Number.isFinite(nextRule.amount) ? nextRule.amount : 0),
    dayOfMonth: Math.min(31, Math.max(1, Math.round(nextRule.dayOfMonth || 1))),
    year,
    months: sanitizeAutomationMonthsList(nextRule.months),
    enabled: Boolean(nextRule.enabled),
    updatedAt: serverTimestamp(),
  };

  if (categoryId) payload.categoryId = categoryId;
  else if (prevRule.categoryId !== undefined) payload.categoryId = deleteField();

  if (sourceKind && sourceId) {
    payload.sourceKind = sourceKind;
    payload.sourceId = sourceId;
  } else {
    if (prevRule.sourceKind !== undefined) payload.sourceKind = deleteField();
    if (prevRule.sourceId !== undefined) payload.sourceId = deleteField();
  }

  if (isLoanAutomation) {
    payload.isLoanAutomation = true;
    payload.loanAutomationMode = loanAutomationMode ?? 'cash';
    payload.loanInterestPct = loanInterestPct ?? 0;
    payload.loanTerms = loanTerms ?? 1;
    if (loanCardId) payload.loanCardId = loanCardId;
    else if (prevRule.loanCardId !== undefined) payload.loanCardId = deleteField();
    if (loanDepositBankId) payload.loanDepositBankId = loanDepositBankId;
    else if (prevRule.loanDepositBankId !== undefined) payload.loanDepositBankId = deleteField();
  } else {
    if (prevRule.isLoanAutomation !== undefined) payload.isLoanAutomation = deleteField();
    if (prevRule.loanAutomationMode !== undefined) payload.loanAutomationMode = deleteField();
    if (prevRule.loanInterestPct !== undefined) payload.loanInterestPct = deleteField();
    if (prevRule.loanTerms !== undefined) payload.loanTerms = deleteField();
    if (prevRule.loanCardId !== undefined) payload.loanCardId = deleteField();
    if (prevRule.loanDepositBankId !== undefined) payload.loanDepositBankId = deleteField();
  }

  return payload;
}

function buildFinanceTxCreateDoc(userId: string, ft: FinanceBankTransaction) {
  const type =
    ft.type === 'inflow' || ft.type === 'outflow' || ft.type === 'adjustment'
      ? ft.type
      : 'inflow';
  const delta = Number.isFinite(ft.delta) ? Math.round(ft.delta * 100) / 100 : 0;
  const amount = Math.max(
    0,
    Number.isFinite(ft.amount) ? Math.round(ft.amount * 100) / 100 : Math.abs(delta)
  );
  const category = (
    ft.category?.trim() ||
    (type === 'adjustment' ? 'Balance Adjustment' : type === 'inflow' ? 'Deposit' : 'Withdrawal')
  ).slice(0, 60);
  const note = ft.note?.trim().slice(0, 300);
  const sourceKind =
    ft.sourceKind === 'app' || ft.sourceKind === 'category' || ft.sourceKind === 'friend'
      ? ft.sourceKind
      : undefined;
  const sourceId =
    sourceKind && ft.sourceId && VALID_ID_REGEX.test(ft.sourceId) ? ft.sourceId : undefined;
  const paymentSourceAppId =
    ft.paymentSourceAppId && VALID_ID_REGEX.test(ft.paymentSourceAppId)
      ? ft.paymentSourceAppId
      : undefined;
  const pairedEntryId =
    ft.pairedEntryId && VALID_ID_REGEX.test(ft.pairedEntryId) ? ft.pairedEntryId : undefined;
  const dueDate = ft.dueDate && isValidDateKey(ft.dueDate) ? ft.dueDate : undefined;
  const linkedCashflowTxId =
    ft.linkedCashflowTxId && VALID_ID_REGEX.test(ft.linkedCashflowTxId)
      ? ft.linkedCashflowTxId
      : undefined;

  return {
    userId,
    id: ensureValidId(ft.id),
    bankAppId: ensureValidId(ft.bankAppId),
    date: isValidDateKey(ft.date) ? ft.date : '1970-01-01',
    type,
    category,
    amount,
    delta,
    ...(note ? { note } : {}),
    ...(sourceKind && sourceId ? { sourceKind, sourceId } : {}),
    ...(paymentSourceAppId ? { paymentSourceAppId } : {}),
    ...(pairedEntryId ? { pairedEntryId } : {}),
    ...(dueDate ? { dueDate } : {}),
    ...(ft.hidden === true ? { hidden: true } : {}),
    ...(linkedCashflowTxId ? { linkedCashflowTxId } : {}),
    ...(ft.installmentGroupId && VALID_ID_REGEX.test(ft.installmentGroupId)
      ? { installmentGroupId: ft.installmentGroupId }
      : {}),
    ...(typeof ft.installmentIndex === 'number' &&
    Number.isFinite(ft.installmentIndex) &&
    ft.installmentIndex >= 1 &&
    ft.installmentIndex <= 600
      ? { installmentIndex: Math.round(ft.installmentIndex) }
      : {}),
    ...(typeof ft.installmentTerms === 'number' &&
    Number.isFinite(ft.installmentTerms) &&
    ft.installmentTerms >= 1 &&
    ft.installmentTerms <= 600
      ? { installmentTerms: Math.round(ft.installmentTerms) }
      : {}),
    ...(typeof ft.interestPct === 'number' &&
    Number.isFinite(ft.interestPct) &&
    ft.interestPct >= 0
      ? { interestPct: ft.interestPct }
      : {}),
    ...(typeof ft.principalAmount === 'number' &&
    Number.isFinite(ft.principalAmount) &&
    ft.principalAmount >= 0
      ? { principalAmount: ft.principalAmount }
      : {}),
    ...(ft.businessLoanId && VALID_ID_REGEX.test(ft.businessLoanId)
      ? { businessLoanId: ft.businessLoanId }
      : {}),
    ...(ft.sellBusinessId && VALID_ID_REGEX.test(ft.sellBusinessId)
      ? { sellBusinessId: ft.sellBusinessId }
      : {}),
    ...(ft.sellBatchId && VALID_ID_REGEX.test(ft.sellBatchId)
      ? { sellBatchId: ft.sellBatchId }
      : {}),
    ...(ft.isCashLoan === true ? { isCashLoan: true } : {}),
    ...(ft.cashLoanDepositBankId && VALID_ID_REGEX.test(ft.cashLoanDepositBankId)
      ? { cashLoanDepositBankId: ft.cashLoanDepositBankId }
      : {}),
    ...(ft.cashLoanInflowTxId && VALID_ID_REGEX.test(ft.cashLoanInflowTxId)
      ? { cashLoanInflowTxId: ft.cashLoanInflowTxId }
      : {}),
    createdAt: Number.isFinite(ft.createdAt) && ft.createdAt >= 0 ? ft.createdAt : Date.now(),
    serverCreatedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
}

function buildFinanceTxUpdateDoc(
  prevFt: FinanceBankTransaction,
  nextFt: FinanceBankTransaction
) {
  const type =
    nextFt.type === 'inflow' || nextFt.type === 'outflow' || nextFt.type === 'adjustment'
      ? nextFt.type
      : 'inflow';
  const delta = Number.isFinite(nextFt.delta) ? Math.round(nextFt.delta * 100) / 100 : 0;
  const amount = Math.max(
    0,
    Number.isFinite(nextFt.amount) ? Math.round(nextFt.amount * 100) / 100 : Math.abs(delta)
  );
  const category = (
    nextFt.category?.trim() ||
    (type === 'adjustment' ? 'Balance Adjustment' : type === 'inflow' ? 'Deposit' : 'Withdrawal')
  ).slice(0, 60);
  const note = nextFt.note?.trim().slice(0, 300);
  const sourceKind =
    nextFt.sourceKind === 'app' ||
    nextFt.sourceKind === 'category' ||
    nextFt.sourceKind === 'friend'
      ? nextFt.sourceKind
      : undefined;
  const sourceId =
    sourceKind && nextFt.sourceId && VALID_ID_REGEX.test(nextFt.sourceId)
      ? nextFt.sourceId
      : undefined;
  const paymentSourceAppId =
    nextFt.paymentSourceAppId && VALID_ID_REGEX.test(nextFt.paymentSourceAppId)
      ? nextFt.paymentSourceAppId
      : undefined;
  const pairedEntryId =
    nextFt.pairedEntryId && VALID_ID_REGEX.test(nextFt.pairedEntryId)
      ? nextFt.pairedEntryId
      : undefined;
  const dueDate = nextFt.dueDate && isValidDateKey(nextFt.dueDate) ? nextFt.dueDate : undefined;
  const linkedCashflowTxId =
    nextFt.linkedCashflowTxId && VALID_ID_REGEX.test(nextFt.linkedCashflowTxId)
      ? nextFt.linkedCashflowTxId
      : undefined;

  const payload: Record<string, unknown | FieldValue> = {
    bankAppId: ensureValidId(nextFt.bankAppId),
    date: isValidDateKey(nextFt.date) ? nextFt.date : '1970-01-01',
    type,
    category,
    amount,
    delta,
    updatedAt: serverTimestamp(),
  };

  if (note) payload.note = note;
  else if (prevFt.note !== undefined) payload.note = deleteField();

  if (sourceKind && sourceId) {
    payload.sourceKind = sourceKind;
    payload.sourceId = sourceId;
  } else {
    if (prevFt.sourceKind !== undefined) payload.sourceKind = deleteField();
    if (prevFt.sourceId !== undefined) payload.sourceId = deleteField();
  }

  if (paymentSourceAppId) payload.paymentSourceAppId = paymentSourceAppId;
  else if (prevFt.paymentSourceAppId !== undefined) payload.paymentSourceAppId = deleteField();

  if (pairedEntryId) payload.pairedEntryId = pairedEntryId;
  else if (prevFt.pairedEntryId !== undefined) payload.pairedEntryId = deleteField();

  if (dueDate) payload.dueDate = dueDate;
  else if (prevFt.dueDate !== undefined) payload.dueDate = deleteField();

  if (nextFt.hidden === true) payload.hidden = true;
  else if (prevFt.hidden !== undefined) payload.hidden = deleteField();

  if (linkedCashflowTxId) payload.linkedCashflowTxId = linkedCashflowTxId;
  else if (prevFt.linkedCashflowTxId !== undefined) payload.linkedCashflowTxId = deleteField();

  const installmentGroupId =
    nextFt.installmentGroupId && VALID_ID_REGEX.test(nextFt.installmentGroupId)
      ? nextFt.installmentGroupId
      : undefined;
  if (installmentGroupId) payload.installmentGroupId = installmentGroupId;
  else if (prevFt.installmentGroupId !== undefined) payload.installmentGroupId = deleteField();

  const installmentIndex =
    typeof nextFt.installmentIndex === 'number' &&
    Number.isFinite(nextFt.installmentIndex) &&
    nextFt.installmentIndex >= 1 &&
    nextFt.installmentIndex <= 600
      ? Math.round(nextFt.installmentIndex)
      : undefined;
  if (installmentIndex !== undefined) payload.installmentIndex = installmentIndex;
  else if (prevFt.installmentIndex !== undefined) payload.installmentIndex = deleteField();

  const installmentTerms =
    typeof nextFt.installmentTerms === 'number' &&
    Number.isFinite(nextFt.installmentTerms) &&
    nextFt.installmentTerms >= 1 &&
    nextFt.installmentTerms <= 600
      ? Math.round(nextFt.installmentTerms)
      : undefined;
  if (installmentTerms !== undefined) payload.installmentTerms = installmentTerms;
  else if (prevFt.installmentTerms !== undefined) payload.installmentTerms = deleteField();

  const interestPct =
    typeof nextFt.interestPct === 'number' &&
    Number.isFinite(nextFt.interestPct) &&
    nextFt.interestPct >= 0
      ? nextFt.interestPct
      : undefined;
  if (interestPct !== undefined) payload.interestPct = interestPct;
  else if (prevFt.interestPct !== undefined) payload.interestPct = deleteField();

  const principalAmount =
    typeof nextFt.principalAmount === 'number' &&
    Number.isFinite(nextFt.principalAmount) &&
    nextFt.principalAmount >= 0
      ? nextFt.principalAmount
      : undefined;
  if (principalAmount !== undefined) payload.principalAmount = principalAmount;
  else if (prevFt.principalAmount !== undefined) payload.principalAmount = deleteField();

  const businessLoanId =
    nextFt.businessLoanId && VALID_ID_REGEX.test(nextFt.businessLoanId)
      ? nextFt.businessLoanId
      : undefined;
  if (businessLoanId) payload.businessLoanId = businessLoanId;
  else if (prevFt.businessLoanId !== undefined) payload.businessLoanId = deleteField();

  const sellBusinessId =
    nextFt.sellBusinessId && VALID_ID_REGEX.test(nextFt.sellBusinessId)
      ? nextFt.sellBusinessId
      : undefined;
  if (sellBusinessId) payload.sellBusinessId = sellBusinessId;
  else if (prevFt.sellBusinessId !== undefined) payload.sellBusinessId = deleteField();

  const sellBatchId =
    nextFt.sellBatchId && VALID_ID_REGEX.test(nextFt.sellBatchId)
      ? nextFt.sellBatchId
      : undefined;
  if (sellBatchId) payload.sellBatchId = sellBatchId;
  else if (prevFt.sellBatchId !== undefined) payload.sellBatchId = deleteField();

  if (nextFt.isCashLoan === true) payload.isCashLoan = true;
  else if (prevFt.isCashLoan !== undefined) payload.isCashLoan = deleteField();

  const cashLoanDepositBankId =
    nextFt.cashLoanDepositBankId && VALID_ID_REGEX.test(nextFt.cashLoanDepositBankId)
      ? nextFt.cashLoanDepositBankId
      : undefined;
  if (cashLoanDepositBankId) payload.cashLoanDepositBankId = cashLoanDepositBankId;
  else if (prevFt.cashLoanDepositBankId !== undefined)
    payload.cashLoanDepositBankId = deleteField();

  const cashLoanInflowTxId =
    nextFt.cashLoanInflowTxId && VALID_ID_REGEX.test(nextFt.cashLoanInflowTxId)
      ? nextFt.cashLoanInflowTxId
      : undefined;
  if (cashLoanInflowTxId) payload.cashLoanInflowTxId = cashLoanInflowTxId;
  else if (prevFt.cashLoanInflowTxId !== undefined) payload.cashLoanInflowTxId = deleteField();

  return payload;
}

function stripUndefinedDeep<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function buildBusinessLoanCreateDoc(userId: string, loan: BusinessLoanRecord) {
  return {
    userId,
    id: ensureValidId(loan.id),
    borrowerFriendId: ensureValidId(loan.borrowerFriendId),
    name: (loan.name.trim() || 'Business Loan').slice(0, 120),
    principalAmount: Math.max(0, Number.isFinite(loan.principalAmount) ? loan.principalAmount : 0),
    happeningDate: isValidDateKey(loan.happeningDate) ? loan.happeningDate : '1970-01-01',
    fundingSourceKind: loan.fundingSourceKind === 'app' ? 'app' : 'card',
    fundingSourceId: ensureValidId(loan.fundingSourceId),
    cardInterestPct: Math.max(0, Number.isFinite(loan.cardInterestPct) ? loan.cardInterestPct : 0),
    profitInterestPct: Math.max(
      0,
      Number.isFinite(loan.profitInterestPct) ? loan.profitInterestPct : 0
    ),
    terms: Math.max(1, Math.min(60, Math.round(Number(loan.terms) || 1))),
    createdAt: Number.isFinite(loan.createdAt) && loan.createdAt >= 0 ? loan.createdAt : Date.now(),
    serverCreatedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
}

function buildBusinessLoanUpdateDoc(loan: BusinessLoanRecord) {
  return {
    borrowerFriendId: ensureValidId(loan.borrowerFriendId),
    name: (loan.name.trim() || 'Business Loan').slice(0, 120),
    principalAmount: Math.max(0, Number.isFinite(loan.principalAmount) ? loan.principalAmount : 0),
    happeningDate: isValidDateKey(loan.happeningDate) ? loan.happeningDate : '1970-01-01',
    fundingSourceKind: loan.fundingSourceKind === 'app' ? 'app' : 'card',
    fundingSourceId: ensureValidId(loan.fundingSourceId),
    cardInterestPct: Math.max(0, Number.isFinite(loan.cardInterestPct) ? loan.cardInterestPct : 0),
    profitInterestPct: Math.max(
      0,
      Number.isFinite(loan.profitInterestPct) ? loan.profitInterestPct : 0
    ),
    terms: Math.max(1, Math.min(60, Math.round(Number(loan.terms) || 1))),
    updatedAt: serverTimestamp(),
  };
}

function buildSellBusinessCreateDoc(userId: string, biz: SellBusinessRecord) {
  const batches = stripUndefinedDeep((Array.isArray(biz.batches) ? biz.batches : []).slice(0, 200));
  const sales = Array.isArray(biz.sales)
    ? stripUndefinedDeep(biz.sales.slice(0, 500))
    : undefined;
  const catalog = Array.isArray(biz.catalog)
    ? stripUndefinedDeep(biz.catalog.slice(0, 500))
    : undefined;
  return {
    userId,
    id: ensureValidId(biz.id),
    name: (biz.name.trim() || 'Sell Business').slice(0, 120),
    batches,
    ...(sales && sales.length > 0 ? { sales } : {}),
    ...(catalog && catalog.length > 0 ? { catalog } : {}),
    createdAt: Number.isFinite(biz.createdAt) && biz.createdAt >= 0 ? biz.createdAt : Date.now(),
    serverCreatedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
}

function buildSellBusinessUpdateDoc(prevBiz: SellBusinessRecord, nextBiz: SellBusinessRecord) {
  const batches = stripUndefinedDeep(
    (Array.isArray(nextBiz.batches) ? nextBiz.batches : []).slice(0, 200)
  );
  const sales = Array.isArray(nextBiz.sales)
    ? stripUndefinedDeep(nextBiz.sales.slice(0, 500))
    : undefined;
  const catalog = Array.isArray(nextBiz.catalog)
    ? stripUndefinedDeep(nextBiz.catalog.slice(0, 500))
    : undefined;
  const payload: Record<string, unknown | FieldValue> = {
    name: (nextBiz.name.trim() || 'Sell Business').slice(0, 120),
    batches,
    updatedAt: serverTimestamp(),
  };
  if (sales && sales.length > 0) {
    payload.sales = sales;
  } else if (prevBiz.sales !== undefined) {
    payload.sales = deleteField();
  }
  if (catalog && catalog.length > 0) {
    payload.catalog = catalog;
  } else if (prevBiz.catalog !== undefined) {
    payload.catalog = deleteField();
  }
  return payload;
}

const VALID_TIME_REGEX = /^([01]\d|2[0-3]):[0-5]\d$/;

function buildCalendarEventCreateDoc(userId: string, ev: CalendarEvent) {
  const time = ev.time && VALID_TIME_REGEX.test(ev.time.trim()) ? ev.time.trim() : undefined;
  const notes = ev.notes?.trim().slice(0, 500);
  const sourceKind =
    ev.sourceKind === 'app' || ev.sourceKind === 'category' || ev.sourceKind === 'friend'
      ? ev.sourceKind
      : undefined;
  const sourceId =
    sourceKind && ev.sourceId && VALID_ID_REGEX.test(ev.sourceId) ? ev.sourceId : undefined;
  const txType = ev.txType === 'inflow' || ev.txType === 'outflow' ? ev.txType : undefined;
  const amount =
    typeof ev.amount === 'number' && Number.isFinite(ev.amount) && ev.amount >= 0
      ? ev.amount
      : undefined;
  const savedAmount =
    typeof ev.savedAmount === 'number' && Number.isFinite(ev.savedAmount) && ev.savedAmount >= 0
      ? Math.round(ev.savedAmount * 100) / 100
      : undefined;
  return {
    userId,
    id: ensureValidId(ev.id),
    date: isValidDateKey(ev.date) ? ev.date : '1970-01-01',
    title: (ev.title.trim() || 'Event').slice(0, 160),
    ...(time ? { time } : {}),
    ...(notes ? { notes } : {}),
    ...(ev.reflectInCashflow === true ? { reflectInCashflow: true } : {}),
    ...(txType ? { txType } : {}),
    ...(amount !== undefined ? { amount } : {}),
    ...(savedAmount !== undefined ? { savedAmount } : {}),
    ...(sourceKind && sourceId ? { sourceKind, sourceId } : {}),
    createdAt: Number.isFinite(ev.createdAt) && ev.createdAt >= 0 ? ev.createdAt : Date.now(),
    serverCreatedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
}

function buildCalendarEventUpdateDoc(prevEv: CalendarEvent, nextEv: CalendarEvent) {
  const time = nextEv.time && VALID_TIME_REGEX.test(nextEv.time.trim()) ? nextEv.time.trim() : undefined;
  const notes = nextEv.notes?.trim().slice(0, 500);
  const sourceKind =
    nextEv.sourceKind === 'app' || nextEv.sourceKind === 'category' || nextEv.sourceKind === 'friend'
      ? nextEv.sourceKind
      : undefined;
  const sourceId =
    sourceKind && nextEv.sourceId && VALID_ID_REGEX.test(nextEv.sourceId)
      ? nextEv.sourceId
      : undefined;
  const txType =
    nextEv.txType === 'inflow' || nextEv.txType === 'outflow' ? nextEv.txType : undefined;
  const amount =
    typeof nextEv.amount === 'number' && Number.isFinite(nextEv.amount) && nextEv.amount >= 0
      ? nextEv.amount
      : undefined;
  const savedAmount =
    typeof nextEv.savedAmount === 'number' &&
    Number.isFinite(nextEv.savedAmount) &&
    nextEv.savedAmount >= 0
      ? Math.round(nextEv.savedAmount * 100) / 100
      : undefined;

  const payload: Record<string, unknown | FieldValue> = {
    date: isValidDateKey(nextEv.date) ? nextEv.date : '1970-01-01',
    title: (nextEv.title.trim() || 'Event').slice(0, 160),
    updatedAt: serverTimestamp(),
  };

  if (time) payload.time = time;
  else if (prevEv.time !== undefined) payload.time = deleteField();

  if (notes) payload.notes = notes;
  else if (prevEv.notes !== undefined) payload.notes = deleteField();

  if (nextEv.reflectInCashflow === true) payload.reflectInCashflow = true;
  else if (prevEv.reflectInCashflow !== undefined) payload.reflectInCashflow = deleteField();

  if (txType) payload.txType = txType;
  else if (prevEv.txType !== undefined) payload.txType = deleteField();

  if (amount !== undefined) payload.amount = amount;
  else if (prevEv.amount !== undefined) payload.amount = deleteField();

  if (savedAmount !== undefined) payload.savedAmount = savedAmount;
  else if (prevEv.savedAmount !== undefined) payload.savedAmount = deleteField();

  if (sourceKind && sourceId) {
    payload.sourceKind = sourceKind;
    payload.sourceId = sourceId;
  } else {
    if (prevEv.sourceKind !== undefined) payload.sourceKind = deleteField();
    if (prevEv.sourceId !== undefined) payload.sourceId = deleteField();
  }

  return payload;
}

function buildDeficitBankTxCreateDoc(userId: string, dtx: DeficitBankTransaction) {
  return {
    userId,
    id: ensureValidId(dtx.id),
    date: isValidDateKey(dtx.date) ? dtx.date : '1970-01-01',
    type: dtx.type === 'outflow' ? 'outflow' : 'inflow',
    amount: Math.max(0, Number.isFinite(dtx.amount) ? dtx.amount : 0),
    description: (dtx.description.trim() || 'Deficit Bank').slice(0, 200),
    createdAt: Number.isFinite(dtx.createdAt) && dtx.createdAt >= 0 ? dtx.createdAt : Date.now(),
    serverCreatedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
}

function buildDeficitBankTxUpdateDoc(dtx: DeficitBankTransaction) {
  return {
    date: isValidDateKey(dtx.date) ? dtx.date : '1970-01-01',
    type: dtx.type === 'outflow' ? 'outflow' : 'inflow',
    amount: Math.max(0, Number.isFinite(dtx.amount) ? dtx.amount : 0),
    description: (dtx.description.trim() || 'Deficit Bank').slice(0, 200),
    updatedAt: serverTimestamp(),
  };
}

function buildTimeMachinePlanCreateDoc(userId: string, plan: TimeMachinePlan) {
  return {
    userId,
    id: ensureValidId(plan.id),
    actionType: plan.actionType || 'other',
    actionLabel: (plan.actionLabel.trim() || 'Planned Change').slice(0, 120),
    title: (plan.title.trim() || 'Ledger Update').slice(0, 200),
    description: (plan.description ?? '').trim().slice(0, 2000),
    date: isValidDateKey(plan.date) ? plan.date : '1970-01-01',
    timeMachineDate: isValidDateKey(plan.timeMachineDate) ? plan.timeMachineDate : '1970-01-01',
    amount: Math.max(0, Number.isFinite(plan.amount) ? plan.amount : 0),
    ...(plan.txType === 'inflow' || plan.txType === 'outflow' ? { txType: plan.txType } : {}),
    activated: plan.activated === true,
    ...(plan.activated &&
    typeof plan.activatedAt === 'number' &&
    Number.isFinite(plan.activatedAt) &&
    plan.activatedAt >= 0
      ? { activatedAt: plan.activatedAt }
      : {}),
    patchJson: (plan.patchJson ?? '').slice(0, 100000),
    createdAt: Number.isFinite(plan.createdAt) && plan.createdAt >= 0 ? plan.createdAt : Date.now(),
    serverCreatedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
}

function buildTimeMachinePlanUpdateDoc(prevPlan: TimeMachinePlan, nextPlan: TimeMachinePlan) {
  const payload: Record<string, unknown> = {
    activated: nextPlan.activated === true,
    updatedAt: serverTimestamp(),
  };
  if (
    nextPlan.activated &&
    typeof nextPlan.activatedAt === 'number' &&
    Number.isFinite(nextPlan.activatedAt) &&
    nextPlan.activatedAt >= 0
  ) {
    payload.activatedAt = nextPlan.activatedAt;
  } else if (prevPlan.activatedAt !== undefined) {
    payload.activatedAt = deleteField();
  }
  return payload;
}

type BatchOp =
  | { kind: 'set'; ref: DocumentReference; data: Record<string, unknown>; path: string }
  | { kind: 'update'; ref: DocumentReference; data: Record<string, unknown>; path: string }
  | { kind: 'delete'; ref: DocumentReference; path: string };

async function commitOpsInBatches(ops: BatchOp[]): Promise<void> {
  const CHUNK_SIZE = 400;
  for (let i = 0; i < ops.length; i += CHUNK_SIZE) {
    const slice = ops.slice(i, i + CHUNK_SIZE);
    const batch = writeBatch(db);
    for (const op of slice) {
      if (op.kind === 'set') batch.set(op.ref, op.data);
      else if (op.kind === 'update') batch.update(op.ref, op.data);
      else batch.delete(op.ref);
    }
    try {
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, slice[0]?.path ?? 'users');
    }
  }
}

export async function syncLedgerChangesToFirestore(
  userId: string,
  email: string,
  prevState: LedgerState,
  nextState: LedgerState
): Promise<void> {
  const prevRoot = buildRootFields(prevState);
  const nextRoot = buildRootFields(nextState);
  const userPath = `users/${userId}`;
  const userRef = doc(db, 'users', userId);

  const rootChanged = JSON.stringify(prevRoot) !== JSON.stringify(nextRoot);

  // Ensure root doc exists and is updated first so Master Gate exists() succeeds for subcollections
  let rootSnap;
  try {
    rootSnap = await getDoc(userRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, userPath);
  }

  if (!rootSnap.exists()) {
    const effectiveEmail = auth.currentUser?.email ?? email;
    const effectiveVerified = auth.currentUser ? Boolean(auth.currentUser.emailVerified) : true;
    const { role, isAdmin } = resolveUserRole(effectiveEmail, effectiveVerified);
    try {
      await setDoc(userRef, {
        uid: userId,
        email: effectiveEmail.slice(0, 320),
        role,
        isAdmin,
        profile: nextRoot.profile,
        rootMonth: nextRoot.rootMonth,
        ...(nextRoot.rootDate ? { rootDate: nextRoot.rootDate } : {}),
        rootBalance: nextRoot.rootBalance,
        manualOverrides: nextRoot.manualOverrides,
        startingDates: nextRoot.startingDates,
        suppressedSalaryMonths: nextRoot.suppressedSalaryMonths,
        suppressedAutomationSlots: nextRoot.suppressedAutomationSlots,
        ...(nextRoot.defaultSavingsAppId
          ? { defaultSavingsAppId: nextRoot.defaultSavingsAppId }
          : {}),
        automationsEnabled: nextRoot.automationsEnabled,
        cardsCashflowSyncEnabled: nextRoot.cardsCashflowSyncEnabled,
        businessLoanEnabled: nextRoot.businessLoanEnabled,
        calendarEnabled: nextRoot.calendarEnabled,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, userPath);
    }
  } else if (rootChanged) {
    const updatePayload: Record<string, unknown | FieldValue> = {
      profile: nextRoot.profile,
      rootMonth: nextRoot.rootMonth,
      rootBalance: nextRoot.rootBalance,
      manualOverrides: nextRoot.manualOverrides,
      startingDates: nextRoot.startingDates,
      suppressedSalaryMonths: nextRoot.suppressedSalaryMonths,
      suppressedAutomationSlots: nextRoot.suppressedAutomationSlots,
      automationsEnabled: nextRoot.automationsEnabled,
      cardsCashflowSyncEnabled: nextRoot.cardsCashflowSyncEnabled,
      businessLoanEnabled: nextRoot.businessLoanEnabled,
      calendarEnabled: nextRoot.calendarEnabled,
      updatedAt: serverTimestamp(),
    };
    if (nextRoot.rootDate) {
      updatePayload.rootDate = nextRoot.rootDate;
    } else if (prevRoot.rootDate !== undefined || rootSnap.data().rootDate !== undefined) {
      updatePayload.rootDate = deleteField();
    }
    if (nextRoot.defaultSavingsAppId) {
      updatePayload.defaultSavingsAppId = nextRoot.defaultSavingsAppId;
    } else if (
      prevRoot.defaultSavingsAppId !== undefined ||
      rootSnap.data().defaultSavingsAppId !== undefined
    ) {
      updatePayload.defaultSavingsAppId = deleteField();
    }

    try {
      await updateDoc(userRef, updatePayload);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, userPath);
    }
  }

  const ops: BatchOp[] = [];

  // 1. Transactions diff
  const prevTxMap = new Map(prevState.transactions.map((t) => [t.id, t]));
  const nextTxMap = new Map(nextState.transactions.map((t) => [t.id, t]));
  for (const [id] of prevTxMap) {
    if (!nextTxMap.has(id)) {
      ops.push({
        kind: 'delete',
        ref: doc(db, 'users', userId, 'transactions', id),
        path: `users/${userId}/transactions/${id}`,
      });
    }
  }
  for (const [id, nextTx] of nextTxMap) {
    const prevTx = prevTxMap.get(id);
    if (!prevTx) {
      ops.push({
        kind: 'set',
        ref: doc(db, 'users', userId, 'transactions', id),
        data: buildTransactionCreateDoc(userId, nextTx),
        path: `users/${userId}/transactions/${id}`,
      });
    } else if (JSON.stringify(prevTx) !== JSON.stringify(nextTx)) {
      ops.push({
        kind: 'update',
        ref: doc(db, 'users', userId, 'transactions', id),
        data: buildTransactionUpdateDoc(prevTx, nextTx),
        path: `users/${userId}/transactions/${id}`,
      });
    }
  }

  // 2. Salaries diff
  const prevSalMap = new Map((prevState.salaries ?? []).map((s) => [s.id, s]));
  const nextSalMap = new Map((nextState.salaries ?? []).map((s) => [s.id, s]));
  for (const [id] of prevSalMap) {
    if (!nextSalMap.has(id)) {
      ops.push({
        kind: 'delete',
        ref: doc(db, 'users', userId, 'salaries', id),
        path: `users/${userId}/salaries/${id}`,
      });
    }
  }
  for (const [id, nextSal] of nextSalMap) {
    const prevSal = prevSalMap.get(id);
    if (!prevSal) {
      ops.push({
        kind: 'set',
        ref: doc(db, 'users', userId, 'salaries', id),
        data: buildSalaryCreateDoc(userId, nextSal),
        path: `users/${userId}/salaries/${id}`,
      });
    } else if (JSON.stringify(prevSal) !== JSON.stringify(nextSal)) {
      ops.push({
        kind: 'update',
        ref: doc(db, 'users', userId, 'salaries', id),
        data: buildSalaryUpdateDoc(nextSal),
        path: `users/${userId}/salaries/${id}`,
      });
    }
  }

  // 3. Apps diff
  const prevAppMap = new Map((prevState.apps ?? []).map((a) => [a.id, a]));
  const nextAppMap = new Map((nextState.apps ?? []).map((a) => [a.id, a]));
  for (const [id] of prevAppMap) {
    if (!nextAppMap.has(id)) {
      ops.push({
        kind: 'delete',
        ref: doc(db, 'users', userId, 'apps', id),
        path: `users/${userId}/apps/${id}`,
      });
    }
  }
  for (const [id, nextApp] of nextAppMap) {
    const prevApp = prevAppMap.get(id);
    if (!prevApp) {
      ops.push({
        kind: 'set',
        ref: doc(db, 'users', userId, 'apps', id),
        data: buildAppCreateDoc(userId, nextApp),
        path: `users/${userId}/apps/${id}`,
      });
    } else if (JSON.stringify(prevApp) !== JSON.stringify(nextApp)) {
      ops.push({
        kind: 'update',
        ref: doc(db, 'users', userId, 'apps', id),
        data: buildAppUpdateDoc(prevApp, nextApp),
        path: `users/${userId}/apps/${id}`,
      });
    }
  }

  // 4. Categories diff
  const prevCatMap = new Map((prevState.categories ?? []).map((c) => [c.id, c]));
  const nextCatMap = new Map((nextState.categories ?? []).map((c) => [c.id, c]));
  for (const [id] of prevCatMap) {
    if (!nextCatMap.has(id)) {
      ops.push({
        kind: 'delete',
        ref: doc(db, 'users', userId, 'categories', id),
        path: `users/${userId}/categories/${id}`,
      });
    }
  }
  for (const [id, nextCat] of nextCatMap) {
    const prevCat = prevCatMap.get(id);
    if (!prevCat) {
      ops.push({
        kind: 'set',
        ref: doc(db, 'users', userId, 'categories', id),
        data: buildCategoryCreateDoc(userId, nextCat),
        path: `users/${userId}/categories/${id}`,
      });
    } else if (JSON.stringify(prevCat) !== JSON.stringify(nextCat)) {
      ops.push({
        kind: 'update',
        ref: doc(db, 'users', userId, 'categories', id),
        data: buildCategoryUpdateDoc(prevCat, nextCat),
        path: `users/${userId}/categories/${id}`,
      });
    }
  }

  // 5. Friends diff
  const prevFriendMap = new Map((prevState.friends ?? []).map((f) => [f.id, f]));
  const nextFriendMap = new Map((nextState.friends ?? []).map((f) => [f.id, f]));
  for (const [id] of prevFriendMap) {
    if (!nextFriendMap.has(id)) {
      ops.push({
        kind: 'delete',
        ref: doc(db, 'users', userId, 'friends', id),
        path: `users/${userId}/friends/${id}`,
      });
    }
  }
  for (const [id, nextFriend] of nextFriendMap) {
    const prevFriend = prevFriendMap.get(id);
    if (!prevFriend) {
      ops.push({
        kind: 'set',
        ref: doc(db, 'users', userId, 'friends', id),
        data: buildFriendCreateDoc(userId, nextFriend),
        path: `users/${userId}/friends/${id}`,
      });
    } else if (JSON.stringify(prevFriend) !== JSON.stringify(nextFriend)) {
      ops.push({
        kind: 'update',
        ref: doc(db, 'users', userId, 'friends', id),
        data: buildFriendUpdateDoc(nextFriend),
        path: `users/${userId}/friends/${id}`,
      });
    }
  }

  // 5b. Calendar Events diff
  const prevCalMap = new Map((prevState.calendarEvents ?? []).map((e) => [e.id, e]));
  const nextCalMap = new Map((nextState.calendarEvents ?? []).map((e) => [e.id, e]));
  for (const [id] of prevCalMap) {
    if (!nextCalMap.has(id)) {
      ops.push({
        kind: 'delete',
        ref: doc(db, 'users', userId, 'calendarEvents', id),
        path: `users/${userId}/calendarEvents/${id}`,
      });
    }
  }
  for (const [id, nextEv] of nextCalMap) {
    const prevEv = prevCalMap.get(id);
    if (!prevEv) {
      ops.push({
        kind: 'set',
        ref: doc(db, 'users', userId, 'calendarEvents', id),
        data: buildCalendarEventCreateDoc(userId, nextEv),
        path: `users/${userId}/calendarEvents/${id}`,
      });
    } else if (JSON.stringify(prevEv) !== JSON.stringify(nextEv)) {
      ops.push({
        kind: 'update',
        ref: doc(db, 'users', userId, 'calendarEvents', id),
        data: buildCalendarEventUpdateDoc(prevEv, nextEv),
        path: `users/${userId}/calendarEvents/${id}`,
      });
    }
  }

  // 5c. Deficit Bank Transactions diff
  const prevDefMap = new Map((prevState.deficitBankTransactions ?? []).map((d) => [d.id, d]));
  const nextDefMap = new Map((nextState.deficitBankTransactions ?? []).map((d) => [d.id, d]));
  for (const [id] of prevDefMap) {
    if (!nextDefMap.has(id)) {
      ops.push({
        kind: 'delete',
        ref: doc(db, 'users', userId, 'deficitBankTransactions', id),
        path: `users/${userId}/deficitBankTransactions/${id}`,
      });
    }
  }
  for (const [id, nextDtx] of nextDefMap) {
    const prevDtx = prevDefMap.get(id);
    if (!prevDtx) {
      ops.push({
        kind: 'set',
        ref: doc(db, 'users', userId, 'deficitBankTransactions', id),
        data: buildDeficitBankTxCreateDoc(userId, nextDtx),
        path: `users/${userId}/deficitBankTransactions/${id}`,
      });
    } else if (JSON.stringify(prevDtx) !== JSON.stringify(nextDtx)) {
      ops.push({
        kind: 'update',
        ref: doc(db, 'users', userId, 'deficitBankTransactions', id),
        data: buildDeficitBankTxUpdateDoc(nextDtx),
        path: `users/${userId}/deficitBankTransactions/${id}`,
      });
    }
  }

  // 5d. Time Machine Plans diff
  const prevPlanMap = new Map((prevState.timeMachinePlans ?? []).map((p) => [p.id, p]));
  const nextPlanMap = new Map((nextState.timeMachinePlans ?? []).map((p) => [p.id, p]));
  for (const [id] of prevPlanMap) {
    if (!nextPlanMap.has(id)) {
      ops.push({
        kind: 'delete',
        ref: doc(db, 'users', userId, 'timeMachinePlans', id),
        path: `users/${userId}/timeMachinePlans/${id}`,
      });
    }
  }
  for (const [id, nextPlan] of nextPlanMap) {
    const prevPlan = prevPlanMap.get(id);
    if (!prevPlan) {
      ops.push({
        kind: 'set',
        ref: doc(db, 'users', userId, 'timeMachinePlans', id),
        data: buildTimeMachinePlanCreateDoc(userId, nextPlan),
        path: `users/${userId}/timeMachinePlans/${id}`,
      });
    } else if (
      prevPlan.activated !== nextPlan.activated ||
      prevPlan.activatedAt !== nextPlan.activatedAt
    ) {
      ops.push({
        kind: 'update',
        ref: doc(db, 'users', userId, 'timeMachinePlans', id),
        data: buildTimeMachinePlanUpdateDoc(prevPlan, nextPlan),
        path: `users/${userId}/timeMachinePlans/${id}`,
      });
    }
  }

  // 6. Admin-only collections diff (requires verified whitelisted admin token)
  const canWriteAdminCollections =
    Boolean(auth.currentUser?.emailVerified) &&
    isWhitelistedAdminEmail(auth.currentUser?.email ?? email);

  if (canWriteAdminCollections) {
    const prevCardMap = new Map((prevState.cards ?? []).map((c) => [c.id, c]));
    const nextCardMap = new Map((nextState.cards ?? []).map((c) => [c.id, c]));
    for (const [id] of prevCardMap) {
      if (!nextCardMap.has(id)) {
        ops.push({
          kind: 'delete',
          ref: doc(db, 'users', userId, 'cards', id),
          path: `users/${userId}/cards/${id}`,
        });
      }
    }
    for (const [id, nextCard] of nextCardMap) {
      const prevCard = prevCardMap.get(id);
      if (!prevCard) {
        ops.push({
          kind: 'set',
          ref: doc(db, 'users', userId, 'cards', id),
          data: buildCardCreateDoc(userId, nextCard),
          path: `users/${userId}/cards/${id}`,
        });
      } else if (JSON.stringify(prevCard) !== JSON.stringify(nextCard)) {
        ops.push({
          kind: 'update',
          ref: doc(db, 'users', userId, 'cards', id),
          data: buildCardUpdateDoc(prevCard, nextCard),
          path: `users/${userId}/cards/${id}`,
        });
      }
    }

    // 7. Admin-only Automations diff
    const prevAutoMap = new Map((prevState.automations ?? []).map((a) => [a.id, a]));
    const nextAutoMap = new Map((nextState.automations ?? []).map((a) => [a.id, a]));
    for (const [id] of prevAutoMap) {
      if (!nextAutoMap.has(id)) {
        ops.push({
          kind: 'delete',
          ref: doc(db, 'users', userId, 'automations', id),
          path: `users/${userId}/automations/${id}`,
        });
      }
    }
    for (const [id, nextAuto] of nextAutoMap) {
      const prevAuto = prevAutoMap.get(id);
      if (!prevAuto) {
        ops.push({
          kind: 'set',
          ref: doc(db, 'users', userId, 'automations', id),
          data: buildAutomationCreateDoc(userId, nextAuto),
          path: `users/${userId}/automations/${id}`,
        });
      } else if (JSON.stringify(prevAuto) !== JSON.stringify(nextAuto)) {
        ops.push({
          kind: 'update',
          ref: doc(db, 'users', userId, 'automations', id),
          data: buildAutomationUpdateDoc(prevAuto, nextAuto),
          path: `users/${userId}/automations/${id}`,
        });
      }
    }

    // 8. Admin-only Finance Bank Transactions diff
    const prevFinMap = new Map((prevState.financeTransactions ?? []).map((f) => [f.id, f]));
    const nextFinMap = new Map((nextState.financeTransactions ?? []).map((f) => [f.id, f]));
    for (const [id] of prevFinMap) {
      if (!nextFinMap.has(id)) {
        ops.push({
          kind: 'delete',
          ref: doc(db, 'users', userId, 'financeTransactions', id),
          path: `users/${userId}/financeTransactions/${id}`,
        });
      }
    }
    for (const [id, nextFin] of nextFinMap) {
      const prevFin = prevFinMap.get(id);
      if (!prevFin) {
        ops.push({
          kind: 'set',
          ref: doc(db, 'users', userId, 'financeTransactions', id),
          data: buildFinanceTxCreateDoc(userId, nextFin),
          path: `users/${userId}/financeTransactions/${id}`,
        });
      } else if (JSON.stringify(prevFin) !== JSON.stringify(nextFin)) {
        ops.push({
          kind: 'update',
          ref: doc(db, 'users', userId, 'financeTransactions', id),
          data: buildFinanceTxUpdateDoc(prevFin, nextFin),
          path: `users/${userId}/financeTransactions/${id}`,
        });
      }
    }

    // 9. Admin-only Business Loans diff
    const prevBizLoanMap = new Map((prevState.businessLoans ?? []).map((b) => [b.id, b]));
    const nextBizLoanMap = new Map((nextState.businessLoans ?? []).map((b) => [b.id, b]));
    for (const [id] of prevBizLoanMap) {
      if (!nextBizLoanMap.has(id)) {
        ops.push({
          kind: 'delete',
          ref: doc(db, 'users', userId, 'businessLoans', id),
          path: `users/${userId}/businessLoans/${id}`,
        });
      }
    }
    for (const [id, nextLoan] of nextBizLoanMap) {
      const prevLoan = prevBizLoanMap.get(id);
      if (!prevLoan) {
        ops.push({
          kind: 'set',
          ref: doc(db, 'users', userId, 'businessLoans', id),
          data: buildBusinessLoanCreateDoc(userId, nextLoan),
          path: `users/${userId}/businessLoans/${id}`,
        });
      } else if (JSON.stringify(prevLoan) !== JSON.stringify(nextLoan)) {
        ops.push({
          kind: 'update',
          ref: doc(db, 'users', userId, 'businessLoans', id),
          data: buildBusinessLoanUpdateDoc(nextLoan),
          path: `users/${userId}/businessLoans/${id}`,
        });
      }
    }

    // 10. Admin-only Sell Businesses diff
    const prevSellMap = new Map((prevState.sellBusinesses ?? []).map((s) => [s.id, s]));
    const nextSellMap = new Map((nextState.sellBusinesses ?? []).map((s) => [s.id, s]));
    for (const [id] of prevSellMap) {
      if (!nextSellMap.has(id)) {
        ops.push({
          kind: 'delete',
          ref: doc(db, 'users', userId, 'sellBusinesses', id),
          path: `users/${userId}/sellBusinesses/${id}`,
        });
      }
    }
    for (const [id, nextSell] of nextSellMap) {
      const prevSell = prevSellMap.get(id);
      if (!prevSell) {
        ops.push({
          kind: 'set',
          ref: doc(db, 'users', userId, 'sellBusinesses', id),
          data: buildSellBusinessCreateDoc(userId, nextSell),
          path: `users/${userId}/sellBusinesses/${id}`,
        });
      } else if (JSON.stringify(prevSell) !== JSON.stringify(nextSell)) {
        ops.push({
          kind: 'update',
          ref: doc(db, 'users', userId, 'sellBusinesses', id),
          data: buildSellBusinessUpdateDoc(prevSell, nextSell),
          path: `users/${userId}/sellBusinesses/${id}`,
        });
      }
    }
  }

  if (ops.length > 0) {
    await commitOpsInBatches(ops);
  }
}

export async function pushFullLedgerToFirestore(
  userId: string,
  email: string,
  nextState: LedgerState
): Promise<void> {
  const remote = await loadUserLedgerOnce(userId);
  await syncLedgerChangesToFirestore(userId, email, remote.state, nextState);
}

export async function resetUserLedgerInFirestore(
  userId: string,
  email: string,
  currentState: LedgerState
): Promise<void> {
  await syncLedgerChangesToFirestore(userId, email, currentState, EMPTY_LEDGER_STATE);
}

const USER_SUBCOLLECTIONS = [
  'transactions',
  'salaries',
  'apps',
  'categories',
  'friends',
  'calendarEvents',
  'deficitBankTransactions',
  'timeMachinePlans',
] as const;

export async function deleteAllUserDataFromFirestore(
  userId: string,
  knownUsername?: string
): Promise<void> {
  const userPath = `users/${userId}`;
  const userRef = doc(db, 'users', userId);

  let rootSnap;
  try {
    rootSnap = await getDoc(userRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, userPath);
  }

  const rootExists = Boolean(rootSnap?.exists());
  const rawRootUsername = rootExists
    ? (rootSnap?.data() as { profile?: { username?: unknown } } | undefined)?.profile?.username
    : undefined;

  const candidateUsernames = new Set<string>();
  if (typeof rawRootUsername === 'string') {
    const normalized = normalizeUsernameInput(rawRootUsername);
    if (USERNAME_REGEX.test(normalized)) candidateUsernames.add(normalized);
  }
  if (typeof knownUsername === 'string') {
    const normalized = normalizeUsernameInput(knownUsername);
    if (USERNAME_REGEX.test(normalized)) candidateUsernames.add(normalized);
  }

  const deleteOps: BatchOp[] = [];

  // 1. Collect all subcollection documents FIRST (subcollection delete rules require userExists(userId))
  if (rootExists) {
    for (const subcol of USER_SUBCOLLECTIONS) {
      const subcolPath = `users/${userId}/${subcol}`;
      let snap;
      try {
        snap = await getDocs(
          query(collection(db, 'users', userId, subcol), where('userId', '==', userId), limit(2000))
        );
      } catch (error) {
        handleFirestoreError(error, OperationType.LIST, subcolPath);
      }

      if (snap) {
        for (const docSnap of snap.docs) {
          deleteOps.push({
            kind: 'delete',
            ref: docSnap.ref,
            path: `${subcolPath}/${docSnap.id}`,
          });
        }
      }
    }
  }

  // 1.5 Collect admin subcollection documents if this account is a verified whitelisted admin
  const rawRootEmail = rootExists
    ? (rootSnap?.data() as { email?: unknown } | undefined)?.email
    : undefined;
  if (
    rootExists &&
    Boolean(auth.currentUser?.emailVerified) &&
    typeof rawRootEmail === 'string' &&
    isWhitelistedAdminEmail(rawRootEmail)
  ) {
    for (const adminSubcol of [
      'adminNotes',
      'cards',
      'automations',
      'financeTransactions',
      'businessLoans',
      'sellBusinesses',
    ] as const) {
      const adminSubPath = `users/${userId}/${adminSubcol}`;
      let adminSnap;
      try {
        adminSnap = await getDocs(
          query(collection(db, 'users', userId, adminSubcol), where('userId', '==', userId), limit(2000))
        );
      } catch (error) {
        handleFirestoreError(error, OperationType.LIST, adminSubPath);
      }
      if (adminSnap) {
        for (const docSnap of adminSnap.docs) {
          deleteOps.push({
            kind: 'delete',
            ref: docSnap.ref,
            path: `${adminSubPath}/${docSnap.id}`,
          });
        }
      }
    }
  }

  // 2. Collect any global username reservation owned by this user
  for (const username of candidateUsernames) {
    const usernamePath = `usernames/${username}`;
    const usernameRef = doc(db, 'usernames', username);
    let usernameSnap;
    try {
      usernameSnap = await getDoc(usernameRef);
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, usernamePath);
    }

    if (usernameSnap?.exists()) {
      const data = usernameSnap.data() as { uid?: string } | undefined;
      if (data?.uid === userId) {
        deleteOps.push({
          kind: 'delete',
          ref: usernameRef,
          path: usernamePath,
        });
      }
    }
  }

  if (deleteOps.length > 0) {
    await commitOpsInBatches(deleteOps);
  }

  // 3. Delete the root user document AFTER all subcollection docs have been removed
  if (rootExists) {
    try {
      await deleteDoc(userRef);
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, userPath);
    }
  }
}

const ADMIN_NOTEPAD_ID = 'notepad';
const MAX_ADMIN_NOTE_LENGTH = 10000;

export interface RegisteredUserSummary {
  uid: string;
  name: string;
  nickname: string | null;
  logoId?: string;
  logoColor?: string;
  isAdmin: boolean;
  registeredAtMs: number | null;
}

function extractMillis(ts: unknown): number | null {
  if (!ts || typeof ts !== 'object') return null;
  const record = ts as { toMillis?: () => number; seconds?: number };
  if (typeof record.toMillis === 'function') {
    const ms = record.toMillis();
    return Number.isFinite(ms) ? ms : null;
  }
  if (typeof record.seconds === 'number' && Number.isFinite(record.seconds)) {
    return record.seconds * 1000;
  }
  return null;
}

export function subscribeToRegisteredUsers(callbacks: {
  onData: (users: RegisteredUserSummary[]) => void;
  onError: (err: Error) => void;
}): () => void {
  const usersPath = 'users';
  return onSnapshot(
    collection(db, 'users'),
    (snapshot) => {
      const list: RegisteredUserSummary[] = snapshot.docs.map((docSnap) => {
        const data = docSnap.data() as Record<string, unknown>;
        const profile = (data.profile ?? {}) as Record<string, unknown>;
        const rawEmail = typeof data.email === 'string' ? data.email.trim() : '';
        const rawName = typeof profile.name === 'string' ? profile.name.trim() : '';
        const rawUsername =
          typeof profile.username === 'string' ? normalizeUsernameInput(profile.username) : '';
        const nickname = USERNAME_REGEX.test(rawUsername) ? rawUsername : null;
        const emailAlias = rawEmail.includes('@') ? rawEmail.split('@')[0] : rawEmail;
        const name = rawName || (nickname ? `@${nickname}` : emailAlias || 'Registered User');
        const logoId =
          typeof profile.logoId === 'string' && VALID_SHORT_ID_REGEX.test(profile.logoId.trim())
            ? profile.logoId.trim()
            : undefined;
        const logoColor =
          typeof profile.logoColor === 'string' && HEX_COLOR_REGEX.test(profile.logoColor.trim())
            ? profile.logoColor.trim()
            : undefined;
        const isAdmin =
          data.isAdmin === true ||
          data.role === 'admin' ||
          isWhitelistedAdminEmail(rawEmail);

        return {
          uid: typeof data.uid === 'string' && data.uid ? data.uid : docSnap.id,
          name,
          nickname,
          logoId,
          logoColor,
          isAdmin,
          registeredAtMs: extractMillis(data.createdAt),
        };
      });

      list.sort((a, b) => {
        const ta = a.registeredAtMs ?? 0;
        const tb = b.registeredAtMs ?? 0;
        if (tb !== ta) return tb - ta;
        return a.name.localeCompare(b.name);
      });

      callbacks.onData(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, usersPath);
      } catch (wrapped) {
        callbacks.onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export interface AdminFeatureNote {
  id: string;
  content: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export function subscribeToAdminFeatureNotes(
  userId: string,
  callbacks: {
    onData: (notes: AdminFeatureNote[]) => void;
    onError: (err: Error) => void;
  }
): () => void {
  const notesPath = `users/${userId}/adminNotes`;
  const q = query(collection(db, 'users', userId, 'adminNotes'), where('userId', '==', userId));

  return onSnapshot(
    q,
    (snapshot) => {
      const notes: AdminFeatureNote[] = snapshot.docs
        .map((docSnap) => {
          const data = docSnap.data() as Record<string, unknown>;
          const content = typeof data.content === 'string' ? data.content : '';
          const createdAtMs = extractMillis(data.createdAt) ?? 0;
          const updatedAtMs = extractMillis(data.updatedAt) ?? createdAtMs;
          return {
            id: typeof data.id === 'string' && data.id ? data.id : docSnap.id,
            content,
            createdAtMs,
            updatedAtMs,
          };
        })
        .filter((note) => note.content.trim().length > 0);

      notes.sort((a, b) => {
        if (a.createdAtMs !== b.createdAtMs) return a.createdAtMs - b.createdAtMs;
        return a.id.localeCompare(b.id);
      });

      callbacks.onData(notes);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, notesPath);
      } catch (wrapped) {
        callbacks.onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export async function createAdminFeatureNote(
  userId: string,
  rawContent: string
): Promise<string> {
  const id = `feature_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const notePath = `users/${userId}/adminNotes/${id}`;
  const noteRef = doc(db, 'users', userId, 'adminNotes', id);
  const content = rawContent.trim().slice(0, MAX_ADMIN_NOTE_LENGTH);

  try {
    await setDoc(noteRef, {
      userId,
      id,
      content,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, notePath);
  }

  return id;
}

export async function updateAdminFeatureNote(
  userId: string,
  noteId: string,
  rawContent: string
): Promise<void> {
  const safeId = ensureValidId(noteId);
  const notePath = `users/${userId}/adminNotes/${safeId}`;
  const noteRef = doc(db, 'users', userId, 'adminNotes', safeId);
  const content = rawContent.trim().slice(0, MAX_ADMIN_NOTE_LENGTH);

  try {
    await updateDoc(noteRef, {
      content,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, notePath);
  }
}

export function subscribeToAdminNote(
  userId: string,
  callbacks: {
    onData: (content: string) => void;
    onError: (err: Error) => void;
  }
): () => void {
  const notePath = `users/${userId}/adminNotes/${ADMIN_NOTEPAD_ID}`;
  const noteRef = doc(db, 'users', userId, 'adminNotes', ADMIN_NOTEPAD_ID);

  return onSnapshot(
    noteRef,
    (snapshot) => {
      if (!snapshot.exists()) {
        callbacks.onData('');
        return;
      }
      const data = snapshot.data() as { content?: unknown };
      callbacks.onData(typeof data.content === 'string' ? data.content : '');
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.GET, notePath);
      } catch (wrapped) {
        callbacks.onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export async function saveAdminNote(userId: string, rawContent: string): Promise<void> {
  const notePath = `users/${userId}/adminNotes/${ADMIN_NOTEPAD_ID}`;
  const noteRef = doc(db, 'users', userId, 'adminNotes', ADMIN_NOTEPAD_ID);
  const content = rawContent.slice(0, MAX_ADMIN_NOTE_LENGTH);

  let snap;
  try {
    snap = await getDoc(noteRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, notePath);
  }

  if (!snap?.exists()) {
    try {
      await setDoc(noteRef, {
        userId,
        id: ADMIN_NOTEPAD_ID,
        content,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, notePath);
    }
  } else {
    try {
      await updateDoc(noteRef, {
        content,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, notePath);
    }
  }
}

