import { ComputedTransactionRow, TransactionType, UserCard } from '../types/ledger';
import { buildDateForMonthDay, isCardScheduledDueDate } from './cardManagement';

export type CashflowTimelineItem =
  | {
      kind: 'tx';
      key: string;
      date: string;
      monthKey: string;
      row: ComputedTransactionRow;
    }
  | {
      kind: 'today';
      key: string;
      date: string;
      monthKey: string;
      runningBalance: number;
    }
  | {
      kind: 'start';
      key: string;
      date: string;
      monthKey: string;
      balance: number;
      label: string;
    };

export interface ResolvedRowTag {
  tagKey: string;
  tagName: string;
}

export interface CashflowMergedGroupEntry {
  kind: 'group';
  /**
   * 'card-due' for a user-made card's due date row (1+ due-to-pay outflows on that card's due date);
   * 'date' when all entries on a past date (< todayKey) are merged into 1 row;
   * 'tag' for same-tag same-type merges on today/future dates.
   */
  groupKind: 'tag' | 'date' | 'card-due';
  /** Linked user card ID when groupKind === 'card-due' */
  cardId?: string;
  /** Linked user card display name when groupKind === 'card-due' */
  cardName?: string;
  key: string;
  date: string;
  monthKey: string;
  tagKey: string;
  tagName: string;
  /** True when a merged past-date group combines different tags or untagged rows */
  hasMultipleTags: boolean;
  /** True when a merged past-date group contains both inflows and outflows */
  hasMixedTypes: boolean;
  /** Net cashflow delta (+inflow - outflow) across the group's children */
  netDelta: number;
  type: TransactionType;
  children: ComputedTransactionRow[];
  sumAmount: number;
  endingBalance: number;
  isNegativeBalance: boolean;
  allCardCreditCharge: boolean;
  hasLoanOutflow: boolean;
  hasLoanInflow: boolean;
  hasBusinessLoan: boolean;
  allHearted: boolean;
  anyHearted: boolean;
  isAllAutomation: boolean;
  selectableIds: string[];
  descriptionPreview: string;
  highlightedDescription: string;
  compactDescription: string;
}

export type GroupedTimelineEntry =
  | CashflowTimelineItem
  | CashflowMergedGroupEntry;

function roundPeso(value: number): number {
  return Math.round(value * 100) / 100;
}

function buildCompactDescriptionList(
  children: ComputedTransactionRow[]
): string {
  const distinct: string[] = [];
  const seen = new Set<string>();

  for (const child of children) {
    const desc = child.description.trim();
    if (!desc) continue;
    const lower = desc.toLowerCase();
    if (seen.has(lower)) continue;
    seen.add(lower);
    distinct.push(desc);
  }

  if (distinct.length === 0) return '';

  const shown = distinct.slice(0, 2);
  const suffix = distinct.length > 2 ? ` +${distinct.length - 2} more` : '';
  return `${shown.join(', ')}${suffix}`;
}

function buildDescriptionPreview(
  children: ComputedTransactionRow[],
  tagName: string,
  ignoreTagMatch = false
): string {
  const normalizedTag = tagName.trim().toLowerCase();
  const distinct: string[] = [];
  const seen = new Set<string>();

  for (const child of children) {
    const desc = child.description.trim();
    if (!desc) continue;
    const lower = desc.toLowerCase();
    if (seen.has(lower)) continue;
    seen.add(lower);
    distinct.push(desc);
  }

  if (distinct.length === 0) return '';
  if (!ignoreTagMatch && distinct.length === 1 && distinct[0].toLowerCase() === normalizedTag) {
    return '';
  }

  const shown = distinct.slice(0, 2);
  const suffix = distinct.length > 2 ? ` +${distinct.length - 2} more` : '';
  return `${shown.join(', ')}${suffix}`;
}

/**
 * Groups Cashflow timeline entries within continuous segments (separated by `today`
 * or `monthKey` boundaries):
 *
 * 1. User-made Card Due Dates (`cards` provided):
 *    Whenever 1+ active due-to-pay outflows for a user-made card fall on that card's
 *    exact monthly due date (`buildDateForMonthDay(monthKey, card.dueDay ?? 20)`),
 *    they collapse into a single thinner, card-colored collapsible row showing the
 *    combined to-pay amount for that card on that due date. Only appears if there is
 *    at least 1 active transaction due on that specific due date.
 *
 * 2. Past dates (`todayKey` provided and `row.date < todayKey`):
 *    Whenever 2+ remaining active entries occur on the same past date, ALL entries
 *    on that date merge into 1 collapsible row, with net amount and ending Net Balance.
 *
 * 3. Today & future dates (or when `todayKey` is omitted):
 *    Groups 2+ remaining active entries whenever they share:
 *    - the exact same `date` (YYYY-MM-DD)
 *    - the exact same resolved tag (`tagKey`, covering same tag name or logo)
 *    - the exact same transaction `type` ('inflow' with inflows, 'outflow' with outflows)
 *
 * Hidden entries, credit-display-only entries, and `today` markers always remain unmerged.
 */
export function buildGroupedTimelineEntries(
  entries: CashflowTimelineItem[],
  resolveTag: (row: ComputedTransactionRow) => ResolvedRowTag | null,
  hiddenIds?: Set<string>,
  todayKey?: string,
  cards?: UserCard[]
): GroupedTimelineEntry[] {
  const dueCardById = new Map<string, { card: UserCard; dueDay: number }>();
  if (cards && cards.length > 0) {
    for (const c of cards) {
      if (c.kind === 'credit') {
        dueCardById.set(c.id, { card: c, dueDay: c.dueDay ?? 20 });
      } else if (
        typeof c.dueDay === 'number' &&
        Number.isInteger(c.dueDay) &&
        c.dueDay >= 1 &&
        c.dueDay <= 31
      ) {
        dueCardById.set(c.id, { card: c, dueDay: c.dueDay });
      }
    }
  }

  const result: GroupedTimelineEntry[] = [];

  // Process continuous runs that share no `today` or month boundary crossings
  let segmentStart = 0;
  while (segmentStart < entries.length) {
    const first = entries[segmentStart];
    if (first.kind === 'today' || first.kind === 'start') {
      result.push(first);
      segmentStart += 1;
      continue;
    }

    const segmentMonth = first.monthKey;
    let segmentEnd = segmentStart + 1;
    while (
      segmentEnd < entries.length &&
      entries[segmentEnd].kind === 'tx' &&
      entries[segmentEnd].monthKey === segmentMonth
    ) {
      segmentEnd += 1;
    }

    const segment = entries.slice(segmentStart, segmentEnd) as Array<
      Extract<CashflowTimelineItem, { kind: 'tx' }>
    >;

    const buckets = new Map<
      string,
      {
        groupKind: 'tag' | 'date' | 'card-due';
        cardId?: string;
        cardName?: string;
        tagKey: string;
        tagName: string;
        date: string;
        monthKey: string;
        type: TransactionType;
        children: ComputedTransactionRow[];
        resolvedTags: Array<ResolvedRowTag | null>;
        lastIndex: number;
      }
    >();

    segment.forEach((item, idx) => {
      const { row } = item;
      const isHidden = Boolean(row.isHidden || hiddenIds?.has(row.id));
      if (isHidden || row.isCreditDisplayOnly) return;

      const resolved = resolveTag(row);

      // Priority 1: User-made card due-date outflows (1+ items -> single card-colored collapsible row)
      const candidateCardId = row.cardId ?? row.cardPaymentForCardId;
      if (
        dueCardById.size > 0 &&
        candidateCardId &&
        row.type === 'outflow' &&
        !row.isCardCreditCharge
      ) {
        const dueCardInfo = dueCardById.get(candidateCardId);
        if (dueCardInfo) {
          const matchesDueDate =
            dueCardInfo.card.kind === 'credit'
              ? isCardScheduledDueDate(dueCardInfo.card, row.date)
              : row.date === buildDateForMonthDay(row.monthKey, dueCardInfo.dueDay);
          if (matchesDueDate) {
            const bucketKey = `card-due::${row.date}::${dueCardInfo.card.id}`;
            const existing = buckets.get(bucketKey);
            if (existing) {
              existing.children.push(row);
              existing.resolvedTags.push(resolved);
              existing.lastIndex = idx;
            } else {
              buckets.set(bucketKey, {
                groupKind: 'card-due',
                cardId: dueCardInfo.card.id,
                cardName: dueCardInfo.card.name,
                tagKey: `card-due:${dueCardInfo.card.id}`,
                tagName: dueCardInfo.card.name,
                date: row.date,
                monthKey: row.monthKey,
                type: 'outflow',
                children: [row],
                resolvedTags: [resolved],
                lastIndex: idx,
              });
            }
            return;
          }
        }
      }

      const isPastDate = Boolean(todayKey && row.date < todayKey);

      if (isPastDate) {
        const bucketKey = `past-date::${row.date}`;
        const existing = buckets.get(bucketKey);
        if (existing) {
          existing.children.push(row);
          existing.resolvedTags.push(resolved);
          existing.lastIndex = idx;
        } else {
          buckets.set(bucketKey, {
            groupKind: 'date',
            tagKey: resolved?.tagKey ?? `past-date:${row.date}`,
            tagName: resolved?.tagName ?? 'Day summary',
            date: row.date,
            monthKey: row.monthKey,
            type: row.type,
            children: [row],
            resolvedTags: [resolved],
            lastIndex: idx,
          });
        }
        return;
      }

      if (!resolved) return;

      const bucketKey = `${row.date}::${resolved.tagKey}::${row.type}`;
      const existing = buckets.get(bucketKey);
      if (existing) {
        existing.children.push(row);
        existing.resolvedTags.push(resolved);
        existing.lastIndex = idx;
      } else {
        buckets.set(bucketKey, {
          groupKind: 'tag',
          tagKey: resolved.tagKey,
          tagName: resolved.tagName,
          date: row.date,
          monthKey: row.monthKey,
          type: row.type,
          children: [row],
          resolvedTags: [resolved],
          lastIndex: idx,
        });
      }
    });

    const groupedRowIds = new Set<string>();
    const groupByAnchorIndex = new Map<number, CashflowMergedGroupEntry>();

    for (const [bucketKey, bucket] of buckets.entries()) {
      const minGroupSize = bucket.groupKind === 'card-due' ? 1 : 2;
      if (bucket.children.length < minGroupSize) continue;

      const lastChild = bucket.children[bucket.children.length - 1];
      let totalInflow = 0;
      let totalOutflow = 0;
      for (const child of bucket.children) {
        if (child.type === 'inflow') {
          totalInflow = roundPeso(totalInflow + child.amount);
        } else {
          totalOutflow = roundPeso(totalOutflow + child.amount);
        }
      }

      const hasMixedTypes = totalInflow > 0 && totalOutflow > 0;
      const netDelta = roundPeso(totalInflow - totalOutflow);
      const effectiveType: TransactionType = hasMixedTypes
        ? netDelta >= 0
          ? 'inflow'
          : 'outflow'
        : totalInflow > 0
          ? 'inflow'
          : 'outflow';
      const sumAmount = hasMixedTypes
        ? roundPeso(Math.abs(netDelta))
        : effectiveType === 'inflow'
          ? totalInflow
          : totalOutflow;

      // Determine whether all children in a past-date group share the same single tag
      let hasMultipleTags = false;
      let resolvedTagKey = bucket.tagKey;
      let resolvedTagName = bucket.tagName;
      if (bucket.groupKind === 'date') {
        const distinctTagKeys = new Set(
          bucket.resolvedTags.map((t) => (t ? t.tagKey : '__untagged__'))
        );
        const firstTag = bucket.resolvedTags[0];
        if (distinctTagKeys.size === 1 && firstTag) {
          hasMultipleTags = false;
          resolvedTagKey = firstTag.tagKey;
          resolvedTagName = firstTag.tagName;
        } else {
          hasMultipleTags = true;
          resolvedTagKey = `past-date:${bucket.date}`;
          resolvedTagName = 'Day summary';
        }
      }

      for (const child of bucket.children) {
        groupedRowIds.add(child.id);
      }

      const highlightedChildren = bucket.children.filter((c) => Boolean(c.hearted));
      const normalChildren = bucket.children.filter((c) => !c.hearted);
      const highlightedDescription = buildCompactDescriptionList(highlightedChildren);
      const compactDescription = buildCompactDescriptionList(normalChildren);

      groupByAnchorIndex.set(bucket.lastIndex, {
        kind: 'group',
        groupKind: bucket.groupKind,
        ...(bucket.cardId ? { cardId: bucket.cardId } : {}),
        ...(bucket.cardName ? { cardName: bucket.cardName } : {}),
        key: `group:${bucketKey}`,
        date: bucket.date,
        monthKey: bucket.monthKey,
        tagKey: resolvedTagKey,
        tagName: resolvedTagName,
        hasMultipleTags,
        hasMixedTypes,
        netDelta,
        type: effectiveType,
        children: bucket.children,
        sumAmount,
        endingBalance: lastChild.runningBalance,
        isNegativeBalance: lastChild.isNegativeBalance,
        allCardCreditCharge: bucket.children.every((c) => Boolean(c.isCardCreditCharge)),
        hasLoanOutflow: bucket.children.some((c) => Boolean(c.isLoan && c.type === 'outflow')),
        hasLoanInflow: bucket.children.some((c) => Boolean(c.isLoan && c.type === 'inflow')),
        hasBusinessLoan: bucket.children.some((c) => Boolean(c.businessLoanId)),
        allHearted: bucket.children.every((c) => Boolean(c.hearted)),
        anyHearted: bucket.children.some((c) => Boolean(c.hearted)),
        isAllAutomation: bucket.children.every((c) => Boolean(c.automationId || c.deficitBankTxId)),
        selectableIds: bucket.children
          .filter((c) => !c.automationId && !c.deficitBankTxId)
          .map((c) => c.id),
        descriptionPreview: buildDescriptionPreview(
          bucket.children,
          resolvedTagName,
          hasMultipleTags
        ),
        highlightedDescription,
        compactDescription,
      });
    }

    segment.forEach((item, idx) => {
      const anchoredGroup = groupByAnchorIndex.get(idx);
      if (anchoredGroup) {
        result.push(anchoredGroup);
        return;
      }
      if (!groupedRowIds.has(item.row.id)) {
        result.push(item);
      }
    });

    segmentStart = segmentEnd;
  }

  return result;
}
