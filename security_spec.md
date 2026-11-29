# PesoLedger Firestore Security Specification

## 1. Data Invariants
1. **Strict Account Isolation**: Every user document (`/users/{userId}`) and every subcollection document (`transactions`, `salaries`, `apps`, `categories`, `friends`) is strictly owned by `userId == request.auth.uid` with a verified email (`request.auth.token.email_verified == true`).
2. **No Cross-User Listing or PII Leakage by Regular Users**: Listing `/users` and reading other users' `/users/{userId}` docs are strictly forbidden for regular users; only verified whitelisted admin tokens may read/list `/users` for the Admin Users directory.
3. **Master Gate Integrity**: No subcollection record (`transactions`, `salaries`, `apps`, `categories`, `friends`) may be created, updated, or deleted unless the parent `/users/{userId}` document exists.
4. **Immutable Ownership & Timestamps**: `userId`/`uid`, `id`, and `createdAt`/`serverCreatedAt` are immutable after creation. Every create and update enforces server timestamps (`request.time`).
5. **Strict Schema & Bounds**: Every write validates exact required and allowed keys (`hasAll` + `hasOnly`), type checks, regex ID checks (`^[a-zA-Z0-9_\-]+$`, max 128 chars), string length bounds, numeric non-negativity, and bounded lists/maps.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Cross-User Transaction Read/List**: User B attempts `getDoc` or `getDocs` on `/users/userA/transactions`. -> **PERMISSION_DENIED**
2. **Cross-User Account Creation (Identity Spoofing)**: User B attempts `setDoc` on `/users/userA` or sets `uid: "userA"` inside `/users/userB`. -> **PERMISSION_DENIED**
3. **Unverified Email Write**: Authenticated user with `email_verified: false` attempts to create `/users/{uid}/transactions/tx1`. -> **PERMISSION_DENIED**
4. **Shadow Field Injection on UserAccount**: Owner attempts to inject `"isAdmin": true` or `"role": "admin"` on `/users/{uid}`. -> **PERMISSION_DENIED**
5. **Shadow Field Injection on Transaction**: Owner attempts to inject `"verifiedBySystem": true` on `/users/{uid}/transactions/tx1`. -> **PERMISSION_DENIED**
6. **Negative Amount Poisoning**: Owner attempts to create a transaction with `amount: -5000`. -> **PERMISSION_DENIED**
7. **Invalid Transaction Status / Type**: Owner attempts to create a transaction with `type: "admin_credit"` or `status: "hacked"`. -> **PERMISSION_DENIED**
8. **ID Poisoning / Resource Exhaustion**: Owner attempts to create a category with a 2KB document ID or 50KB `description` string. -> **PERMISSION_DENIED**
9. **Client Timestamp Forgery**: Owner attempts to create a transaction with `serverCreatedAt: new Date('2020-01-01')` instead of `serverTimestamp()`. -> **PERMISSION_DENIED**
10. **Immutable Owner Reassignment on Update**: Owner attempts to update `userId` on an existing `UserApp` document. -> **PERMISSION_DENIED**
11. **Unbounded Array / List Poisoning**: Owner attempts to write `suppressedSalaryMonths` with > 500 elements or non-string first element `[12345]`. -> **PERMISSION_DENIED**
12. **PII Directory Scraping**: Authenticated user attempts `getDocs(collection(db, 'users'))`. -> **PERMISSION_DENIED**

## 3. Verification Runner
See `firestore.rules.test.ts` for the complete `@firebase/rules-unit-testing` test suite verifying all 12 payloads return `PERMISSION_DENIED`.
