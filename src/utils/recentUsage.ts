import { useEffect, useMemo, useState } from 'react';
import { LedgerState } from '../types/ledger';

export type RecentUsageKind = 'card' | 'friend' | 'app' | 'category';

const RECENT_USAGE_STORAGE_KEY = 'pesoledger_recent_usage_v1';
const RECENT_USAGE_EVENT = 'pesoledger:recent-usage';

let memoryUsageMap: Record<string, number> | null = null;

function makeKey(kind: RecentUsageKind, id: string): string {
  return `${kind}:${id}`;
}

function readStoredUsageMap(): Record<string, number> {
  if (memoryUsageMap) return memoryUsageMap;
  const loaded: Record<string, number> = {};
  if (typeof window !== 'undefined') {
    try {
      const raw = window.localStorage.getItem(RECENT_USAGE_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as unknown;
        if (parsed && typeof parsed === 'object') {
          for (const [key, val] of Object.entries(parsed as Record<string, unknown>)) {
            if (typeof val === 'number' && Number.isFinite(val) && val > 0) {
              loaded[key] = val;
            }
          }
        }
      }
    } catch {
      // Ignore malformed storage
    }
  }
  memoryUsageMap = loaded;
  return loaded;
}

function persistUsageMap(map: Record<string, number>): void {
  memoryUsageMap = map;
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(RECENT_USAGE_STORAGE_KEY, JSON.stringify(map));
    } catch {
      // Ignore storage quota issues
    }
    window.dispatchEvent(new CustomEvent(RECENT_USAGE_EVENT));
  }
}

export function getRecentUsageMap(): Record<string, number> {
  return readStoredUsageMap();
}

export function restoreRecentUsageMap(incoming: Record<string, number>): void {
  const current = readStoredUsageMap();
  const merged: Record<string, number> = { ...current };
  let changed = false;

  for (const [key, val] of Object.entries(incoming)) {
    if (
      /^(card|friend|app|category):[a-zA-Z0-9_\-]{1,128}$/.test(key) &&
      typeof val === 'number' &&
      Number.isFinite(val) &&
      val > 0
    ) {
      if (val > (merged[key] ?? 0)) {
        merged[key] = val;
        changed = true;
      }
    }
  }

  if (changed) {
    persistUsageMap(merged);
  }
}

export function getRecentUseTimestamp(
  kind: RecentUsageKind,
  id: string,
  map: Record<string, number> = readStoredUsageMap()
): number {
  if (!id) return 0;
  return map[makeKey(kind, id)] ?? 0;
}

export function recordRecentUse(
  kind: RecentUsageKind,
  id: string | null | undefined,
  at: number = Date.now()
): void {
  if (!id) return;
  const current = readStoredUsageMap();
  const key = makeKey(kind, id);
  const nextTs = Math.max(at, (current[key] ?? 0) + 1);
  persistUsageMap({ ...current, [key]: nextTs });
}

export function recordRecentUseMany(
  entries: ReadonlyArray<{ kind: RecentUsageKind; id?: string | null }>,
  at: number = Date.now()
): void {
  const valid = entries.filter(
    (entry): entry is { kind: RecentUsageKind; id: string } => Boolean(entry.id)
  );
  if (valid.length === 0) return;

  const current = readStoredUsageMap();
  const next = { ...current };
  let changed = false;
  let offset = 0;

  for (const entry of valid) {
    const key = makeKey(entry.kind, entry.id);
    const ts = Math.max(at + offset, (next[key] ?? 0) + 1);
    offset += 1;
    if (ts !== next[key]) {
      next[key] = ts;
      changed = true;
    }
  }

  if (changed) {
    persistUsageMap(next);
  }
}

function parseDateFallbackMs(dateKey?: string): number {
  if (!dateKey || !/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) return 0;
  const parsed = Date.parse(`${dateKey}T00:00:00Z`);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}

function resolveEventTimestamp(
  primaryMs?: number,
  secondaryMs?: number,
  dateKey?: string
): number {
  if (typeof primaryMs === 'number' && Number.isFinite(primaryMs) && primaryMs > 0) {
    return primaryMs;
  }
  if (typeof secondaryMs === 'number' && Number.isFinite(secondaryMs) && secondaryMs > 0) {
    return secondaryMs;
  }
  return parseDateFallbackMs(dateKey);
}

/**
 * Computes latest usage timestamps for cards, friends, apps, and categories from LedgerState.
 */
export function buildRecentUsageFromLedgerState(state: LedgerState): Record<string, number> {
  const derived: Record<string, number> = {};
  const cardIdSet = new Set((state.cards ?? []).map((c) => c.id));

  const touch = (kind: RecentUsageKind, id: string | undefined, ts: number) => {
    if (!id || ts <= 0) return;
    const key = makeKey(kind, id);
    if (ts > (derived[key] ?? 0)) {
      derived[key] = ts;
    }
  };

  for (const tx of state.transactions ?? []) {
    const ts = resolveEventTimestamp(tx.createdAt, undefined, tx.date);
    if (tx.sourceKind && tx.sourceId) {
      touch(tx.sourceKind, tx.sourceId, ts);
    }
    if (tx.descriptionTags && tx.descriptionTags.length > 0) {
      for (const rawKey of tx.descriptionTags) {
        const sep = rawKey.indexOf(':');
        if (sep <= 0) continue;
        const kind = rawKey.slice(0, sep);
        const id = rawKey.slice(sep + 1);
        if (kind === 'app' || kind === 'category' || kind === 'friend') {
          touch(kind, id, ts);
        }
      }
    }
    if (tx.cardId) touch('card', tx.cardId, ts);
    if (tx.cardPaymentForCardId) touch('card', tx.cardPaymentForCardId, ts);
    if (tx.paymentMethodAppId) touch('app', tx.paymentMethodAppId, ts);
    if (tx.loanDepositBankId) touch('app', tx.loanDepositBankId, ts);
  }

  for (const ft of state.financeTransactions ?? []) {
    const ts = resolveEventTimestamp(ft.createdAt, undefined, ft.date);
    if (ft.bankAppId) {
      touch(cardIdSet.has(ft.bankAppId) ? 'card' : 'app', ft.bankAppId, ts);
    }
    if (ft.sourceKind && ft.sourceId) {
      touch(ft.sourceKind, ft.sourceId, ts);
    }
    if (ft.paymentSourceAppId) touch('app', ft.paymentSourceAppId, ts);
    if (ft.cashLoanDepositBankId) touch('app', ft.cashLoanDepositBankId, ts);
  }

  for (const loan of state.businessLoans ?? []) {
    const ts = resolveEventTimestamp(loan.updatedAt, loan.createdAt, loan.happeningDate);
    touch('friend', loan.borrowerFriendId, ts);
    touch(loan.fundingSourceKind === 'card' ? 'card' : 'app', loan.fundingSourceId, ts);
  }

  for (const biz of state.sellBusinesses ?? []) {
    for (const batch of biz.batches ?? []) {
      const ts = resolveEventTimestamp(batch.updatedAt, batch.createdAt, batch.purchaseDate);
      touch('card', batch.cardId, ts);
    }
    for (const sale of biz.sales ?? []) {
      const ts = resolveEventTimestamp(sale.createdAt, undefined, sale.date);
      touch('friend', sale.buyerFriendId, ts);
    }
  }

  for (const ev of state.calendarEvents ?? []) {
    const ts = resolveEventTimestamp(ev.updatedAt, ev.createdAt, ev.date);
    if (ev.sourceKind && ev.sourceId) {
      touch(ev.sourceKind, ev.sourceId, ts);
    }
  }

  for (const rule of state.automations ?? []) {
    const ts = resolveEventTimestamp(rule.createdAt);
    if (rule.sourceKind && rule.sourceId) {
      touch(rule.sourceKind, rule.sourceId, ts);
    }
    if (rule.categoryId) touch('category', rule.categoryId, ts);
    if (rule.loanCardId) touch('card', rule.loanCardId, ts);
    if (rule.loanDepositBankId) touch('app', rule.loanDepositBankId, ts);
  }

  return derived;
}

/**
 * Merges usage timestamps derived from LedgerState into the persisted recent-usage map.
 */
export function syncRecentUsageFromLedgerState(state: LedgerState): void {
  const derived = buildRecentUsageFromLedgerState(state);
  const current = readStoredUsageMap();
  let changed = false;
  const merged = { ...current };

  for (const [key, ts] of Object.entries(derived)) {
    if (ts > (merged[key] ?? 0)) {
      merged[key] = ts;
      changed = true;
    }
  }

  if (changed) {
    persistUsageMap(merged);
  }
}

export function sortByRecentUse<T extends { id: string }>(
  items: readonly T[],
  kind: RecentUsageKind,
  usageMap: Record<string, number> = readStoredUsageMap()
): T[] {
  if (items.length <= 1) return [...items];
  return items
    .map((item, index) => ({
      item,
      index,
      ts: getRecentUseTimestamp(kind, item.id, usageMap),
    }))
    .sort((a, b) => {
      if (b.ts !== a.ts) return b.ts - a.ts;
      return a.index - b.index;
    })
    .map((entry) => entry.item);
}

export function sortMixedByRecentUse<T extends { kind: RecentUsageKind; id: string }>(
  items: readonly T[],
  usageMap: Record<string, number> = readStoredUsageMap()
): T[] {
  if (items.length <= 1) return [...items];
  return items
    .map((item, index) => ({
      item,
      index,
      ts: getRecentUseTimestamp(item.kind, item.id, usageMap),
    }))
    .sort((a, b) => {
      if (b.ts !== a.ts) return b.ts - a.ts;
      return a.index - b.index;
    })
    .map((entry) => entry.item);
}

export function useRecentUsageVersion(): number {
  const [version, setVersion] = useState(0);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleUpdate = () => setVersion((v) => v + 1);
    window.addEventListener(RECENT_USAGE_EVENT, handleUpdate);
    return () => window.removeEventListener(RECENT_USAGE_EVENT, handleUpdate);
  }, []);

  return version;
}

export function useSortedByRecentUse<T extends { id: string }>(
  items: readonly T[],
  kind: RecentUsageKind
): T[] {
  const version = useRecentUsageVersion();
  return useMemo(() => {
    void version;
    return sortByRecentUse(items, kind);
  }, [items, kind, version]);
}

export function useSortedMixedByRecentUse<T extends { kind: RecentUsageKind; id: string }>(
  items: readonly T[]
): T[] {
  const version = useRecentUsageVersion();
  return useMemo(() => {
    void version;
    return sortMixedByRecentUse(items);
  }, [items, version]);
}
