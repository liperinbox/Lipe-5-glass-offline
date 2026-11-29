import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import { readFileSync } from 'node:fs';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';

let testEnv: RulesTestEnvironment;

beforeAll(async () => {
  testEnv = await initializeTestEnvironment({
    projectId: 'pesoledger-security-test',
    firestore: {
      rules: readFileSync('firestore.rules', 'utf8'),
    },
  });
});

afterAll(async () => {
  await testEnv.cleanup();
});

beforeEach(async () => {
  await testEnv.clearFirestore();
});

function authedUser(uid: string, emailVerified = true) {
  return testEnv
    .authenticatedContext(uid, {
      email: `${uid}@example.com`,
      email_verified: emailVerified,
    })
    .firestore();
}

async function seedUser(uid: string) {
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, 'users', uid), {
      uid,
      email: `${uid}@example.com`,
      profile: { name: 'Test User' },
      rootMonth: '2026-11',
      rootBalance: 10000,
      manualOverrides: {},
      startingDates: {},
      suppressedSalaryMonths: [],
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  });
}

describe('PesoLedger Hardened Firestore Rules — Dirty Dozen', () => {
  test('1. Cross-User Transaction Read/List is denied', async () => {
    await seedUser('userA');
    const dbB = authedUser('userB');
    await assertFails(getDocs(collection(dbB, 'users', 'userA', 'transactions')));
  });

  test('2. Cross-User Account Creation / Identity Spoofing is denied', async () => {
    const dbB = authedUser('userB');
    await assertFails(
      setDoc(doc(dbB, 'users', 'userA'), {
        uid: 'userA',
        email: 'userB@example.com',
        profile: { name: 'Spoofer' },
        rootMonth: '2026-11',
        rootBalance: 0,
        manualOverrides: {},
        startingDates: {},
        suppressedSalaryMonths: [],
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
  });

  test('3. Unverified Email Write is denied', async () => {
    await seedUser('userA');
    const dbUnverified = authedUser('userA', false);
    await assertFails(
      setDoc(doc(dbUnverified, 'users', 'userA', 'transactions', 'tx1'), {
        userId: 'userA',
        id: 'tx1',
        date: '2026-11-15',
        description: 'Salary',
        type: 'inflow',
        amount: 5000,
        status: 'confirmed',
        createdAt: 1700000000000,
        serverCreatedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
  });

  test('4. Shadow Field Injection on UserAccount is denied', async () => {
    const dbA = authedUser('userA');
    await assertFails(
      setDoc(doc(dbA, 'users', 'userA'), {
        uid: 'userA',
        email: 'userA@example.com',
        profile: { name: 'Test' },
        rootMonth: '2026-11',
        rootBalance: 0,
        manualOverrides: {},
        startingDates: {},
        suppressedSalaryMonths: [],
        isAdmin: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
  });

  test('5. Shadow Field Injection on Transaction is denied', async () => {
    await seedUser('userA');
    const dbA = authedUser('userA');
    await assertFails(
      setDoc(doc(dbA, 'users', 'userA', 'transactions', 'tx1'), {
        userId: 'userA',
        id: 'tx1',
        date: '2026-11-15',
        description: 'Salary',
        type: 'inflow',
        amount: 5000,
        status: 'confirmed',
        createdAt: 1700000000000,
        verifiedBySystem: true,
        serverCreatedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
  });

  test('6. Negative Amount Poisoning is denied', async () => {
    await seedUser('userA');
    const dbA = authedUser('userA');
    await assertFails(
      setDoc(doc(dbA, 'users', 'userA', 'transactions', 'tx1'), {
        userId: 'userA',
        id: 'tx1',
        date: '2026-11-15',
        description: 'Negative exploit',
        type: 'inflow',
        amount: -5000,
        status: 'confirmed',
        createdAt: 1700000000000,
        serverCreatedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
  });

  test('7. Invalid Transaction Type/Status is denied', async () => {
    await seedUser('userA');
    const dbA = authedUser('userA');
    await assertFails(
      setDoc(doc(dbA, 'users', 'userA', 'transactions', 'tx1'), {
        userId: 'userA',
        id: 'tx1',
        date: '2026-11-15',
        description: 'Bad enum',
        type: 'admin_credit',
        amount: 100,
        status: 'hacked',
        createdAt: 1700000000000,
        serverCreatedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
  });

  test('8. ID Poisoning / Resource Exhaustion is denied', async () => {
    await seedUser('userA');
    const dbA = authedUser('userA');
    const longId = 'a'.repeat(200);
    await assertFails(
      setDoc(doc(dbA, 'users', 'userA', 'categories', longId), {
        userId: 'userA',
        id: longId,
        name: 'Food',
        color: '#27AEF9',
        createdAt: 1700000000000,
        serverCreatedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
  });

  test('9. Client Timestamp Forgery is denied', async () => {
    await seedUser('userA');
    const dbA = authedUser('userA');
    await assertFails(
      setDoc(doc(dbA, 'users', 'userA', 'transactions', 'tx1'), {
        userId: 'userA',
        id: 'tx1',
        date: '2026-11-15',
        description: 'Backdated timestamp',
        type: 'inflow',
        amount: 1000,
        status: 'confirmed',
        createdAt: 1700000000000,
        serverCreatedAt: new Date('2020-01-01T00:00:00Z'),
        updatedAt: serverTimestamp(),
      })
    );
  });

  test('10. Immutable Owner Reassignment on Update is denied', async () => {
    await seedUser('userA');
    const dbA = authedUser('userA');
    await assertSucceeds(
      setDoc(doc(dbA, 'users', 'userA', 'apps', 'app1'), {
        userId: 'userA',
        id: 'app1',
        kind: 'savings',
        name: 'GCash',
        color: '#27AEF9',
        createdAt: 1700000000000,
        serverCreatedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
    await assertFails(
      updateDoc(doc(dbA, 'users', 'userA', 'apps', 'app1'), {
        userId: 'userB',
        updatedAt: serverTimestamp(),
      })
    );
  });

  test('11. Unbounded Array / List Poisoning is denied', async () => {
    await seedUser('userA');
    const dbA = authedUser('userA');
    await assertFails(
      updateDoc(doc(dbA, 'users', 'userA'), {
        suppressedSalaryMonths: [12345],
        updatedAt: serverTimestamp(),
      })
    );
  });

  test('12. PII Directory Scraping on /users collection is denied', async () => {
    await seedUser('userA');
    const dbB = authedUser('userB');
    await assertFails(getDocs(collection(dbB, 'users')));
    await assertFails(getDoc(doc(dbB, 'users', 'userA')));
  });
});
