import { Transaction, TransactionStatus, TransactionType } from '../types/ledger';
import {
  buildDateInMonth,
  getDaysInMonth,
  isValidDateKey,
  isValidMonthKey,
  MAX_YEAR,
  MIN_YEAR,
  parseMonthKey,
  toMonthKey,
} from './date';

export interface ParsedLineItem {
  lineNumber: number;
  raw: string;
  valid: boolean;
  error?: string;
  date?: string; // YYYY-MM-DD
  amount?: number;
  description?: string;
  type: TransactionType;
  status?: TransactionStatus;
  clampedDayNote?: string;
}

const MONTH_NAME_MAP: Record<string, number> = {
  jan: 1,
  january: 1,
  feb: 2,
  february: 2,
  mar: 3,
  march: 3,
  apr: 4,
  april: 4,
  may: 5,
  jun: 6,
  june: 6,
  jul: 7,
  july: 7,
  aug: 8,
  august: 8,
  sep: 9,
  sept: 9,
  september: 9,
  oct: 10,
  october: 10,
  nov: 11,
  november: 11,
  dec: 12,
  december: 12,
};

function extractStatusFromText(text: string): {
  status?: TransactionStatus;
  cleaned: string;
} {
  let status: TransactionStatus | undefined;
  let cleaned = text;
  if (cleaned.includes('✅')) {
    status = 'confirmed';
    cleaned = cleaned.replace(/✅/g, '');
  } else if (cleaned.includes('❓')) {
    status = 'pending';
    cleaned = cleaned.replace(/❓/g, '');
  } else if (cleaned.includes('❌')) {
    status = 'missed';
    cleaned = cleaned.replace(/❌/g, '');
  }
  return { status, cleaned: cleaned.trim() };
}

function resolveCalendarDate(
  year: number,
  month: number,
  day: number
): { dateKey?: string; error?: string; clampedDayNote?: string } {
  if (year < MIN_YEAR || year > MAX_YEAR) {
    return { error: `Year "${year}" must be between ${MIN_YEAR} and ${MAX_YEAR}.` };
  }
  if (month < 1 || month > 12) {
    return { error: `Month "${month}" must be between 1 and 12.` };
  }
  if (day < 1 || day > 31) {
    return { error: `Day "${day}" must be between 1 and 31.` };
  }
  const ym = toMonthKey(year, month);
  const maxDay = getDaysInMonth(year, month);
  const dateKey = buildDateInMonth(ym, day);
  if (!isValidDateKey(dateKey)) {
    return { error: `Invalid calendar date "${ym}-${String(day).padStart(2, '0')}".` };
  }
  return {
    dateKey,
    clampedDayNote: day > maxDay ? `Day ${day} adjusted to ${dateKey}` : undefined,
  };
}

/**
 * Parses a single line with flexible date formats (with or without month/dashes):
 * - "2026-11-05: 45000 Salary" / "2026/11/05 45000 Salary"
 * - "11/05/2026: 45000 Salary" / "11-05-2026 45000 Salary"
 * - "11-05: 45000 Salary" / "11/05 45000 Salary" (uses selected year)
 * - "Nov 15: 45000 Salary" / "15 Nov 2026: 45000 Salary"
 * - "05: 45000 Salary" / "5 - 1500 Groceries" / "15 5000 Rent"
 */
export function parseSingleLine(
  rawLine: string,
  lineNumber: number,
  type: TransactionType,
  fallbackMonth: string | null
): ParsedLineItem {
  const trimmed = rawLine.trim();
  const { status, cleaned } = extractStatusFromText(trimmed);

  const fallbackParsed =
    fallbackMonth && isValidMonthKey(fallbackMonth) ? parseMonthKey(fallbackMonth) : null;

  let dateKey: string | undefined;
  let remainder = '';
  let clampedDayNote: string | undefined;

  // 1. YYYY-MM-DD or YYYY/MM/DD
  const ymdMatch = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:\s*[:|\-–—]\s*|\s+)(.+)$/.exec(cleaned);
  if (ymdMatch) {
    const res = resolveCalendarDate(
      Number(ymdMatch[1]),
      Number(ymdMatch[2]),
      Number(ymdMatch[3])
    );
    if (res.error) {
      return { lineNumber, raw: rawLine, valid: false, type, error: res.error };
    }
    dateKey = res.dateKey;
    clampedDayNote = res.clampedDayNote;
    remainder = ymdMatch[4].trim();
  }

  // 2. MM/DD/YYYY or MM-DD-YYYY (or DD/MM/YYYY if first > 12)
  if (!dateKey) {
    const mdyMatch = /^(\d{1,2})[-/](\d{1,2})[-/](\d{4})(?:\s*[:|\-–—]\s*|\s+)(.+)$/.exec(
      cleaned
    );
    if (mdyMatch) {
      const p1 = Number(mdyMatch[1]);
      const p2 = Number(mdyMatch[2]);
      const yr = Number(mdyMatch[3]);
      const month = p1 > 12 && p2 <= 12 ? p2 : p1;
      const day = p1 > 12 && p2 <= 12 ? p1 : p2;
      const res = resolveCalendarDate(yr, month, day);
      if (res.error) {
        return { lineNumber, raw: rawLine, valid: false, type, error: res.error };
      }
      dateKey = res.dateKey;
      clampedDayNote = res.clampedDayNote;
      remainder = mdyMatch[4].trim();
    }
  }

  // 3. MonthName DD[, YYYY] (e.g., "Nov 15: 5000 Rent" or "November 15 2026 5000 Rent")
  if (!dateKey) {
    const monthNameFirstMatch =
      /^([A-Za-z]+)[\s-]+(\d{1,2})(?:st|nd|rd|th)?(?:,?\s+(\d{4}))?(?:\s*[:|\-–—]\s*|\s+)(.+)$/.exec(
        cleaned
      );
    if (monthNameFirstMatch) {
      const mNum = MONTH_NAME_MAP[monthNameFirstMatch[1].toLowerCase()];
      if (mNum) {
        const yr = monthNameFirstMatch[3]
          ? Number(monthNameFirstMatch[3])
          : fallbackParsed?.year;
        if (!yr) {
          return {
            lineNumber,
            raw: rawLine,
            valid: false,
            type,
            error: 'Select a target Month & Year or include a 4-digit year.',
          };
        }
        const res = resolveCalendarDate(yr, mNum, Number(monthNameFirstMatch[2]));
        if (res.error) {
          return { lineNumber, raw: rawLine, valid: false, type, error: res.error };
        }
        dateKey = res.dateKey;
        clampedDayNote = res.clampedDayNote;
        remainder = monthNameFirstMatch[4].trim();
      }
    }
  }

  // 4. DD MonthName [YYYY] (e.g., "15 Nov: 5000 Rent")
  if (!dateKey) {
    const dayFirstMonthNameMatch =
      /^(\d{1,2})(?:st|nd|rd|th)?[\s-]+([A-Za-z]+)(?:,?\s+(\d{4}))?(?:\s*[:|\-–—]\s*|\s+)(.+)$/.exec(
        cleaned
      );
    if (dayFirstMonthNameMatch) {
      const mNum = MONTH_NAME_MAP[dayFirstMonthNameMatch[2].toLowerCase()];
      if (mNum) {
        const yr = dayFirstMonthNameMatch[3]
          ? Number(dayFirstMonthNameMatch[3])
          : fallbackParsed?.year;
        if (!yr) {
          return {
            lineNumber,
            raw: rawLine,
            valid: false,
            type,
            error: 'Select a target Month & Year or include a 4-digit year.',
          };
        }
        const res = resolveCalendarDate(yr, mNum, Number(dayFirstMonthNameMatch[1]));
        if (res.error) {
          return { lineNumber, raw: rawLine, valid: false, type, error: res.error };
        }
        dateKey = res.dateKey;
        clampedDayNote = res.clampedDayNote;
        remainder = dayFirstMonthNameMatch[4].trim();
      }
    }
  }

  // 5. MM-DD or MM/DD (without year, e.g., "11-15: 5000 Rent" or "11/15 5000 Rent")
  // Only treated as month+day if both numbers are valid day/month ranges (<= 31)
  if (!dateKey) {
    const mdMatch = /^(\d{1,2})[-/](\d{1,2})(?:\s*[:|\-–—]\s*|\s+)(.+)$/.exec(cleaned);
    if (mdMatch) {
      const p1 = Number(mdMatch[1]);
      const p2 = Number(mdMatch[2]);
      if (p1 >= 1 && p1 <= 31 && p2 >= 1 && p2 <= 31 && (p1 <= 12 || p2 <= 12)) {
        if (!fallbackParsed) {
          return {
            lineNumber,
            raw: rawLine,
            valid: false,
            type,
            error: 'Select a target Month & Year to resolve MM-DD dates.',
          };
        }
        const month = p1 > 12 && p2 <= 12 ? p2 : p1;
        const day = p1 > 12 && p2 <= 12 ? p1 : p2;
        const res = resolveCalendarDate(fallbackParsed.year, month, day);
        if (res.error) {
          return { lineNumber, raw: rawLine, valid: false, type, error: res.error };
        }
        dateKey = res.dateKey;
        clampedDayNote = res.clampedDayNote;
        remainder = mdMatch[3].trim();
      }
    }
  }

  // 6. Space-separated "MM DD: amount desc" (with explicit delimiter after DD)
  if (!dateKey) {
    const mSpaceDMatch = /^(\d{1,2})\s+(\d{1,2})\s*[:|\-–—]\s*(.+)$/.exec(cleaned);
    if (mSpaceDMatch) {
      const p1 = Number(mSpaceDMatch[1]);
      const p2 = Number(mSpaceDMatch[2]);
      if (p1 >= 1 && p1 <= 12 && p2 >= 1 && p2 <= 31 && fallbackParsed) {
        const res = resolveCalendarDate(fallbackParsed.year, p1, p2);
        if (!res.error) {
          dateKey = res.dateKey;
          clampedDayNote = res.clampedDayNote;
          remainder = mSpaceDMatch[3].trim();
        }
      }
    }
  }

  // 7. Day-only: "15: 5000 Rent", "15 - 5000 Rent", "15 5000 Rent", "15-5000 Rent"
  if (!dateKey) {
    const dayOnlyMatch = /^(\d{1,2})(?:\s*[:|\-–—]\s*|\s+)(.+)$/.exec(cleaned);
    if (!dayOnlyMatch) {
      return {
        lineNumber,
        raw: rawLine,
        valid: false,
        type,
        error: 'Expected a date before the amount (e.g. "15: 5000 Rent", "11-15 5000 Rent", or "2026-11-15: 5000 Rent").',
      };
    }
    if (!fallbackParsed) {
      return {
        lineNumber,
        raw: rawLine,
        valid: false,
        type,
        error: 'Day-only format (DD:) requires a selected month or YYYY-MM header.',
      };
    }
    const dayNum = Number(dayOnlyMatch[1]);
    const res = resolveCalendarDate(fallbackParsed.year, fallbackParsed.month, dayNum);
    if (res.error) {
      return { lineNumber, raw: rawLine, valid: false, type, error: res.error };
    }
    dateKey = res.dateKey;
    clampedDayNote = res.clampedDayNote;
    remainder = dayOnlyMatch[2].trim();
  }

  // Parse amount at start of remainder (supports ₱, PHP, $, commas, decimals, optional leading +/-)
  const amountMatch =
    /^(?:[+-]\s*)?(?:₱|PHP|php|\$)?\s*([0-9][0-9,]*(?:\.\d{1,2})?)\s*(?:[:|\-–—]\s*|\s+)?(.*)$/.exec(
      remainder
    );

  if (!amountMatch) {
    return {
      lineNumber,
      raw: rawLine,
      valid: false,
      type,
      error: 'Could not read a valid numeric amount after the date.',
    };
  }

  const amount = Number(amountMatch[1].replace(/,/g, ''));
  if (!Number.isFinite(amount) || amount <= 0) {
    return {
      lineNumber,
      raw: rawLine,
      valid: false,
      type,
      error: 'Amount must be greater than zero.',
    };
  }

  const description = amountMatch[2].trim() || (type === 'inflow' ? 'Inflow' : 'Outflow');

  return {
    lineNumber,
    raw: rawLine,
    valid: true,
    date: dateKey,
    amount,
    description,
    type,
    status,
    clampedDayNote,
  };
}

/**
 * Parses a block of lines for a specific transaction type (inflow or outflow),
 * supporting optional YYYY-MM header lines (e.g., "2026-11" or "Month: 2026-11").
 */
export function parseTypedBlock(
  text: string,
  type: TransactionType,
  initialFallbackMonth: string | null
): { items: ParsedLineItem[]; detectedHeaderMonth: string | null } {
  const lines = text.split(/\r?\n/);
  let currentMonth = initialFallbackMonth;
  let firstHeader: string | null = null;
  const items: ParsedLineItem[] = [];

  lines.forEach((rawLine, index) => {
    const trimmed = rawLine.trim();
    if (!trimmed) return;

    // Detect standalone YYYY-MM header (e.g., "2026-11", "# 2026-11", "Month: 2026-11")
    const headerMatch = /^(?:#\s*|month\s*:\s*)?(\d{4}-\d{2})\s*:?$/i.exec(trimmed);
    if (headerMatch && isValidMonthKey(headerMatch[1])) {
      currentMonth = headerMatch[1];
      if (!firstHeader) firstHeader = currentMonth;
      return;
    }

    // Ignore obvious section headers if pasted inside
    if (/^(receivables|inflows?|income|payables|outflows?|expenses?)\s*:?$/i.test(trimmed)) {
      return;
    }

    items.push(parseSingleLine(rawLine, index + 1, type, currentMonth));
  });

  return { items, detectedHeaderMonth: firstHeader };
}

/**
 * Parses a single mixed text block containing optional section headers:
 * Receivables/Inflows and Payables/Outflows, plus optional YYYY-MM header.
 */
export function parseMixedBlock(
  text: string,
  initialFallbackMonth: string | null
): { items: ParsedLineItem[]; detectedHeaderMonth: string | null } {
  const lines = text.split(/\r?\n/);
  let currentMonth = initialFallbackMonth;
  let currentType: TransactionType = 'inflow';
  let firstHeader: string | null = null;
  const items: ParsedLineItem[] = [];

  lines.forEach((rawLine, index) => {
    const trimmed = rawLine.trim();
    if (!trimmed) return;

    const headerMatch = /^(?:#\s*|month\s*:\s*)?(\d{4}-\d{2})\s*:?$/i.exec(trimmed);
    if (headerMatch && isValidMonthKey(headerMatch[1])) {
      currentMonth = headerMatch[1];
      if (!firstHeader) firstHeader = currentMonth;
      return;
    }

    if (/^(?:#\s*)?(receivables|inflows?|income)\s*:?$/i.test(trimmed)) {
      currentType = 'inflow';
      return;
    }
    if (/^(?:#\s*)?(payables|outflows?|expenses?)\s*:?$/i.test(trimmed)) {
      currentType = 'outflow';
      return;
    }

    items.push(parseSingleLine(rawLine, index + 1, currentType, currentMonth));
  });

  return { items, detectedHeaderMonth: firstHeader };
}

/**
 * Increments installment counters inside descriptions when cloning across months.
 * Examples:
 *  - "Car Loan 8/12" with offset 1 -> "Car Loan 9/12"
 */
export function incrementInstallmentDescription(
  description: string,
  monthOffset: number
): { text: string; reachedLimit: boolean; hasInstallment: boolean } {
  const regex = /(\b)(\d{1,3})\s*\/\s*(\d{1,3})(\b)/g;
  let hasInstallment = false;
  let reachedLimit = false;

  const updated = description.replace(regex, (full, pre, numStr, denStr, post) => {
    const num = Number(numStr);
    const den = Number(denStr);
    if (den >= 2 && den <= 360 && num >= 1 && num <= den) {
      hasInstallment = true;
      const nextNum = num + monthOffset;
      if (nextNum > den) {
        reachedLimit = true;
      }
      const padded =
        numStr.length > 1 && numStr.startsWith('0')
          ? String(nextNum).padStart(numStr.length, '0')
          : String(nextNum);
      return `${pre}${padded}/${denStr}${post}`;
    }
    return full;
  });

  return { text: updated, reachedLimit, hasInstallment };
}

export function createTransactionId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `tx_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 9)}`;
}

export function resolveDefaultStatusForDate(
  dateKey: string,
  mode: 'auto' | TransactionStatus,
  todayKey: string
): TransactionStatus {
  if (mode !== 'auto') return mode;
  return dateKey <= todayKey ? 'confirmed' : 'pending';
}

export function parsedItemsToTransactions(
  items: ParsedLineItem[],
  statusMode: 'auto' | TransactionStatus,
  todayKey: string
): Transaction[] {
  const baseTime = Date.now();
  return items
    .filter((i) => i.valid && i.date && i.amount !== undefined && i.description)
    .map((item, idx) => ({
      id: createTransactionId(),
      date: item.date!,
      description: item.description!,
      type: item.type,
      amount: item.amount!,
      status: item.status ?? resolveDefaultStatusForDate(item.date!, statusMode, todayKey),
      createdAt: baseTime + idx,
    }));
}
