export function formatPeso(amount: number, showDecimals = true): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  const isNeg = safe < 0;
  const abs = Math.abs(safe);
  const formatted = abs.toLocaleString('en-PH', {
    minimumFractionDigits: showDecimals ? 2 : 0,
    maximumFractionDigits: showDecimals ? 2 : 0,
  });
  return `${isNeg ? '-' : ''}₱${formatted}`;
}

export function formatSignedPeso(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  if (safe === 0) return '₱0.00';
  const sign = safe > 0 ? '+' : '-';
  const formatted = Math.abs(safe).toLocaleString('en-PH', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return `${sign}₱${formatted}`;
}

export function formatCompactPeso(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  const isNeg = safe < 0;
  const abs = Math.abs(safe);
  if (abs >= 1_000_000) {
    return `${isNeg ? '-' : ''}₱${(abs / 1_000_000).toFixed(2)}M`;
  }
  if (abs >= 10_000) {
    return `${isNeg ? '-' : ''}₱${(abs / 1_000).toFixed(1)}k`;
  }
  return formatPeso(safe, false);
}

export function parseNumericInput(raw: string): number {
  const cleaned = raw.replace(/[₱$,\s]/g, '').replace(/php/gi, '');
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : 0;
}
