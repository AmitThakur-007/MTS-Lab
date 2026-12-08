export interface FormatNPROptions {
  decimals?: number;
}

/**
 * Round a numeric value cleanly for display or 2-decimal currency storage.
 * Keeps full precision in calculation functions; only round at display or persistence boundaries.
 */
export function roundFinancial(value: number, decimals: number = 2): number {
  if (!Number.isFinite(value)) return 0;
  const factor = Math.pow(10, decimals);
  const sign = value < 0 ? -1 : 1;
  const absRounded = Math.round((Math.abs(value) + 1e-12) * factor) / factor;
  const result = sign * absRounded;
  return Object.is(result, -0) ? 0 : result;
}

/**
 * Formats a number into Nepalese Rupee (NPR) standard format:
 * e.g., NPR 2,500.00 or -NPR 10,000.00
 */
export const formatNPR = (
  amount: number | string | null | undefined,
  options: FormatNPROptions = {}
): string => {
  const decimals = typeof options.decimals === 'number' && options.decimals >= 0 ? options.decimals : 2;
  const parsed = typeof amount === 'string' ? parseFloat(amount) : Number(amount);

  if (amount === null || amount === undefined || amount === '' || !Number.isFinite(parsed)) {
    const zeroFormatted = (0).toLocaleString('en-US', {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    });
    return `NPR ${zeroFormatted}`;
  }

  const rounded = roundFinancial(parsed, decimals);
  const isNegative = rounded < 0;
  const absFormatted = Math.abs(rounded).toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });

  return isNegative ? `-NPR ${absFormatted}` : `NPR ${absFormatted}`;
};

/**
 * Safely formats a repair cost.
 * If the cost is blank (null, undefined, empty string, or NaN), returns the provided placeholder.
 * If valid number, returns formatted string (e.g. "NPR 2,500.00").
 */
export const formatRepairCost = (
  amount?: number | string | null,
  placeholder: string = '—',
  options: FormatNPROptions = {}
): string => {
  if (amount === null || amount === undefined || amount === '') return placeholder;
  const num = typeof amount === 'string' ? parseFloat(amount) : amount;
  if (typeof num !== 'number' || !Number.isFinite(num)) return placeholder;
  return formatNPR(num, options);
};

/**
 * Safely formats a percentage value without NaN/Infinity leakage.
 */
export const formatPercent = (
  value: number | null | undefined,
  decimals: number = 2,
  fallback: string = 'N/A'
): string => {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return fallback;
  }
  const rounded = roundFinancial(value, decimals);
  return `${rounded.toFixed(decimals)}%`;
};

/**
 * Validates and formats a Nepalese phone number
 * @param phone Phone number string
 * @returns Formatted phone number (10 digits)
 */
export const formatNepalPhone = (phone: string) => {
  const cleaned = phone.replace(/\D/g, '');

  if (cleaned.startsWith('977')) {
    return cleaned.substring(3, 13);
  }

  if (cleaned.startsWith('9')) {
    return cleaned.substring(0, 10);
  }

  return cleaned.substring(0, 10);
};

export const isValidNepalPhone = (phone: string) => {
  const regex = /^9[678]\d{8}$/;
  return regex.test(phone);
};
