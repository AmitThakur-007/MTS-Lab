export const NEPAL_TIMEZONE = 'Asia/Kathmandu';

export const CUSTOMER_TRACKING_MESSAGES = {
  MISSING_REQUIRED_FIELDS: 'Please enter your repair number and registered phone number.',
  INVALID_INPUT: 'Please check the information and try again.',
  NOT_FOUND:
    "We couldn't find a repair matching those details. Please check your repair number and phone number.",
  SERVICE_UNAVAILABLE:
    "We're temporarily unable to retrieve your repair information. Please try again shortly.",
  CONNECTION_PROBLEM:
    'Connection problem. Please check your internet connection and try again.',
  RATE_LIMITED: 'Too many tracking attempts. Please wait a minute and try again.',
  UNEXPECTED_ERROR: 'Something went wrong while checking your repair status. Please try again.',
} as const;

const INTERNAL_ERROR_LEAK_PATTERNS = [
  /FUNCTION_INVOCATION_FAILED/i,
  /ERR_MODULE_NOT_FOUND/i,
  /bom1::|iad1::|sfo1::|sin1::|hnd1::/i,
  /<!doctype|<html/i,
  /PGRST\d*/i,
  /ECONNREFUSED|ECONNRESET|ENOTFOUND/i,
  /SyntaxError|TypeError|ReferenceError/i,
  /\bat\s+[A-Za-z0-9_./\\-]+\s*\(/i,
  /supabase|postgres|relation\s+"[^"]+"/i,
];

export function isTechnicalErrorLeak(message?: string | null): boolean {
  if (!message) return false;
  return INTERNAL_ERROR_LEAK_PATTERNS.some((pattern) => pattern.test(message));
}

export function validateTrackingFormInputs(
  repairNumberRaw: string,
  phoneNumberRaw: string
): { valid: boolean; cleanRepairNumber: string; cleanPhone: string; errorMessage?: string } {
  const repairTrimmed = String(repairNumberRaw || '').trim();
  const phoneTrimmed = String(phoneNumberRaw || '').trim();

  if (!repairTrimmed || !phoneTrimmed) {
    return {
      valid: false,
      cleanRepairNumber: '',
      cleanPhone: '',
      errorMessage: CUSTOMER_TRACKING_MESSAGES.MISSING_REQUIRED_FIELDS,
    };
  }

  const cleanRepairNumber = repairTrimmed.replace(/^#+/, '').replace(/\s+/g, '').trim();
  const repairValid =
    cleanRepairNumber.length >= 2 &&
    cleanRepairNumber.length <= 40 &&
    /^[A-Za-z0-9][A-Za-z0-9._\-\/]{1,39}$/.test(cleanRepairNumber);

  const phoneAllowedChars = /^[+\d\s().-]+$/.test(phoneTrimmed);
  const cleanPhone = phoneTrimmed.replace(/\D/g, '');
  const phoneValid = phoneAllowedChars && cleanPhone.length >= 7 && cleanPhone.length <= 15;

  if (!repairValid || !phoneValid) {
    return {
      valid: false,
      cleanRepairNumber,
      cleanPhone,
      errorMessage: CUSTOMER_TRACKING_MESSAGES.INVALID_INPUT,
    };
  }

  return {
    valid: true,
    cleanRepairNumber,
    cleanPhone,
  };
}

export function toCustomerFriendlyTrackingError(err: any): {
  title: string;
  message: string;
  retryable: boolean;
} {
  const errorCode = String(err?.errorCode || '').toUpperCase();
  const status = Number(err?.status || err?.code || 0);
  const rawMessage = String(err?.message || '').trim();

  if (errorCode === 'MISSING_REQUIRED_FIELDS') {
    return {
      title: 'Missing Details',
      message: CUSTOMER_TRACKING_MESSAGES.MISSING_REQUIRED_FIELDS,
      retryable: false,
    };
  }

  if (errorCode === 'INVALID_INPUT' || status === 400) {
    return {
      title: 'Check Your Details',
      message: CUSTOMER_TRACKING_MESSAGES.INVALID_INPUT,
      retryable: false,
    };
  }

  if (errorCode === 'REPAIR_NOT_FOUND' || errorCode === 'REPAIR_EXPIRED_OR_NOT_FOUND' || status === 404) {
    return {
      title: 'No Matching Repair Found',
      message: CUSTOMER_TRACKING_MESSAGES.NOT_FOUND,
      retryable: false,
    };
  }

  if (errorCode === 'RATE_LIMITED' || status === 429) {
    return {
      title: 'Please Wait a Moment',
      message: CUSTOMER_TRACKING_MESSAGES.RATE_LIMITED,
      retryable: true,
    };
  }

  if (
    errorCode === 'TIMEOUT' ||
    errorCode === 'NETWORK_ERROR' ||
    err?.name === 'AbortError' ||
    /Unable to connect to the API server|timed out|Failed to fetch|NetworkError/i.test(rawMessage)
  ) {
    return {
      title: 'Connection Problem',
      message: CUSTOMER_TRACKING_MESSAGES.CONNECTION_PROBLEM,
      retryable: true,
    };
  }

  if (errorCode === 'SERVICE_UNAVAILABLE' || status === 502 || status === 503 || status === 504) {
    return {
      title: 'Service Temporarily Unavailable',
      message: CUSTOMER_TRACKING_MESSAGES.SERVICE_UNAVAILABLE,
      retryable: true,
    };
  }

  if (status >= 500 || isTechnicalErrorLeak(rawMessage)) {
    return {
      title: 'Unable to Check Status',
      message: CUSTOMER_TRACKING_MESSAGES.UNEXPECTED_ERROR,
      retryable: true,
    };
  }

  return {
    title: 'Unable to Check Status',
    message: rawMessage || CUSTOMER_TRACKING_MESSAGES.UNEXPECTED_ERROR,
    retryable: true,
  };
}

export function formatNepalDateOnly(dateStr?: string | null): string {
  if (!dateStr) return '';
  try {
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return '';
    return new Intl.DateTimeFormat('en-GB', {
      timeZone: NEPAL_TIMEZONE,
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    }).format(d);
  } catch {
    return '';
  }
}

export function formatNepalDateTime(dateStr?: string | null): string {
  if (!dateStr) return '';
  try {
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return '';
    return (
      new Intl.DateTimeFormat('en-GB', {
        timeZone: NEPAL_TIMEZONE,
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        hour12: true,
      }).format(d) + ' NPT'
    );
  } catch {
    return '';
  }
}

export function sortChronologicalLogs<T extends { status?: string; createdAt?: string | null }>(
  logs: T[] | null | undefined
): T[] {
  if (!Array.isArray(logs)) return [];
  const indexed = logs.map((item, idx) => ({ item, idx }));
  indexed.sort((a, b) => {
    const ta = a.item?.createdAt ? new Date(a.item.createdAt).getTime() : NaN;
    const tb = b.item?.createdAt ? new Date(b.item.createdAt).getTime() : NaN;
    if (!Number.isNaN(ta) && !Number.isNaN(tb) && ta !== tb) {
      return ta - tb;
    }
    return a.idx - b.idx;
  });

  // Deduplicate consecutive identical statuses while keeping oldest -> newest chronological sequence
  return indexed
    .map((entry) => entry.item)
    .filter((log, index, arr) => {
      if (index === 0) return true;
      const prevStatus = String(arr[index - 1]?.status || '').toUpperCase().trim();
      const currStatus = String(log?.status || '').toUpperCase().trim();
      return prevStatus !== currStatus;
    });
}
