export const MIN_YEAR = 1970;
export const MAX_YEAR = 2999;

const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

const SHORT_MONTH_NAMES = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

export function isValidMonthKey(ym: string): boolean {
  const match = /^(\d{4})-(\d{2})$/.exec(ym);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  return year >= MIN_YEAR && year <= MAX_YEAR && month >= 1 && month <= 12;
}

export function getDaysInMonth(year: number, month: number): number {
  // month is 1-12
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export function isValidDateKey(ymd: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (year < MIN_YEAR || year > MAX_YEAR || month < 1 || month > 12) return false;
  const maxDay = getDaysInMonth(year, month);
  return day >= 1 && day <= maxDay;
}

export function parseMonthKey(ym: string): { year: number; month: number } {
  const [y, m] = ym.split('-').map(Number);
  return { year: y, month: m };
}

export function toMonthKey(year: number, month: number): string {
  const clampedYear = Math.min(MAX_YEAR, Math.max(MIN_YEAR, year));
  const clampedMonth = Math.min(12, Math.max(1, month));
  return `${String(clampedYear).padStart(4, '0')}-${String(clampedMonth).padStart(2, '0')}`;
}

export function monthToIndex(ym: string): number {
  const { year, month } = parseMonthKey(ym);
  return year * 12 + (month - 1);
}

export function indexToMonth(idx: number): string {
  const minIdx = MIN_YEAR * 12;
  const maxIdx = MAX_YEAR * 12 + 11;
  const clamped = Math.min(maxIdx, Math.max(minIdx, idx));
  const year = Math.floor(clamped / 12);
  const month = (clamped % 12) + 1;
  return toMonthKey(year, month);
}

export function addMonths(ym: string, offset: number): string {
  return indexToMonth(monthToIndex(ym) + offset);
}

export function compareMonths(a: string, b: string): number {
  if (a === b) return 0;
  return a < b ? -1 : 1;
}

export function minMonth(months: string[]): string {
  return months.reduce((acc, m) => (m < acc ? m : acc), months[0]);
}

export function maxMonth(months: string[]): string {
  return months.reduce((acc, m) => (m > acc ? m : acc), months[0]);
}

export function formatMonthLabel(ym: string, short = false): string {
  if (!isValidMonthKey(ym)) return ym;
  const { year, month } = parseMonthKey(ym);
  const name = short ? SHORT_MONTH_NAMES[month - 1] : MONTH_NAMES[month - 1];
  return `${name} ${year}`;
}

export function getMonthName(monthNum: number, short = false): string {
  const idx = Math.min(12, Math.max(1, monthNum)) - 1;
  return short ? SHORT_MONTH_NAMES[idx] : MONTH_NAMES[idx];
}

export function getTodayDateKey(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getCurrentMonthKey(): string {
  return getTodayDateKey().slice(0, 7);
}

/**
 * Clones a YYYY-MM-DD source date forward by `monthOffset` months,
 * automatically adjusting valid month-end dates (28/29/30/31).
 */
export function cloneDateToOffsetMonth(sourceDate: string, monthOffset: number): string {
  const [yStr, mStr, dStr] = sourceDate.split('-');
  const sourceYear = Number(yStr);
  const sourceMonth = Number(mStr);
  const sourceDay = Number(dStr);

  const targetYm = addMonths(toMonthKey(sourceYear, sourceMonth), monthOffset);
  const { year: targetYear, month: targetMonth } = parseMonthKey(targetYm);
  const maxDay = getDaysInMonth(targetYear, targetMonth);
  const clampedDay = Math.min(sourceDay, maxDay);

  return `${targetYm}-${String(clampedDay).padStart(2, '0')}`;
}

export function buildDateInMonth(ym: string, day: number): string {
  const { year, month } = parseMonthKey(ym);
  const maxDay = getDaysInMonth(year, month);
  const clampedDay = Math.min(Math.max(1, day), maxDay);
  return `${ym}-${String(clampedDay).padStart(2, '0')}`;
}

/**
 * Subtracts `days` calendar days from a YYYY-MM-DD date string using UTC arithmetic
 * so month boundaries, leap years, and year rollovers are exact.
 */
export function subtractDaysFromDateKey(ymd: string, days: number): string {
  if (!isValidDateKey(ymd)) return ymd;
  const [y, m, d] = ymd.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d - Math.round(days)));
  const ny = dt.getUTCFullYear();
  const nm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const nd = String(dt.getUTCDate()).padStart(2, '0');
  return `${String(ny).padStart(4, '0')}-${nm}-${nd}`;
}

/**
 * Adds `days` calendar days to a YYYY-MM-DD date string using UTC arithmetic
 * so month boundaries, leap years, and year rollovers are exact.
 */
export function addDaysToDateKey(ymd: string, days: number): string {
  if (!isValidDateKey(ymd)) return ymd;
  const [y, m, d] = ymd.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + Math.round(days)));
  const ny = dt.getUTCFullYear();
  const nm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const nd = String(dt.getUTCDate()).padStart(2, '0');
  return `${String(ny).padStart(4, '0')}-${nm}-${nd}`;
}

/**
 * Returns the exact signed number of calendar days from `fromYmd` to `toYmd` (UTC).
 */
export function diffDaysBetweenDateKeys(fromYmd: string, toYmd: string): number {
  if (!isValidDateKey(fromYmd) || !isValidDateKey(toYmd)) return 0;
  const [fy, fm, fd] = fromYmd.split('-').map(Number);
  const [ty, tm, td] = toYmd.split('-').map(Number);
  const fromMs = Date.UTC(fy, fm - 1, fd);
  const toMs = Date.UTC(ty, tm - 1, td);
  return Math.round((toMs - fromMs) / 86_400_000);
}
