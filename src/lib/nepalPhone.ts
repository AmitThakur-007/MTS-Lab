/**
 * Nepal Mobile Phone Validator and Normalizer
 * Mobile prefixes in Nepal: 98, 97, 96 (NTC, Ncell, SmartCell)
 */

export interface NepalPhoneValidationResult {
  isValid: boolean;
  raw: string;
  normalized: string; // 10 digits, e.g. "9812345678"
  international: string; // "+9779812345678"
  whatsappPhone: string; // "9779812345678"
  displayFormatted: string; // "+977 9812-345678"
  error?: string;
}

export function validateAndFormatNepalPhone(rawPhone: string | null | undefined): NepalPhoneValidationResult {
  const raw = String(rawPhone || '').trim();
  if (!raw) {
    return {
      isValid: false,
      raw: '',
      normalized: '',
      international: '',
      whatsappPhone: '',
      displayFormatted: '',
      error: 'Customer phone number is missing. Please update customer information before sending notification.',
    };
  }

  let cleaned = raw.replace(/\D/g, '');

  // Strip country code 977 if present
  if (cleaned.startsWith('977') && cleaned.length >= 12) {
    cleaned = cleaned.substring(3);
  }

  // Strip leading 0 if entered with trunk prefix (e.g. 098XXXXXXXX)
  if (cleaned.startsWith('0') && cleaned.length === 11) {
    cleaned = cleaned.substring(1);
  }

  // Must be 10 digits starting with 98, 97, or 96
  const nepalMobileRegex = /^9[678]\d{8}$/;

  if (!nepalMobileRegex.test(cleaned)) {
    return {
      isValid: false,
      raw,
      normalized: cleaned,
      international: '',
      whatsappPhone: '',
      displayFormatted: raw,
      error: 'Invalid Nepal mobile number. Must be a 10-digit number starting with 98, 97, or 96.',
    };
  }

  return {
    isValid: true,
    raw,
    normalized: cleaned,
    international: `+977${cleaned}`,
    whatsappPhone: `977${cleaned}`,
    displayFormatted: `+977 ${cleaned.slice(0, 4)}-${cleaned.slice(4)}`,
  };
}

export interface NepalDialNormalized {
  isCallable: boolean;
  hasWhatsApp: boolean;
  telHref: string;
  whatsappDigits: string;
  displayPhone: string;
}

/**
 * Normalizes any Nepal mobile (96/97/98 + 8 digits) or landline (e.g. 01-5364307)
 * into clean international tel: format (+977...) without duplicating country codes.
 */
export function normalizeNepalDialPhone(rawPhone: string | null | undefined): NepalDialNormalized {
  const raw = String(rawPhone || '').trim();
  if (!raw) {
    return {
      isCallable: false,
      hasWhatsApp: false,
      telHref: '',
      whatsappDigits: '',
      displayPhone: '',
    };
  }

  // Check mobile first
  const mobile = validateAndFormatNepalPhone(raw);
  if (mobile.isValid) {
    return {
      isCallable: true,
      hasWhatsApp: true,
      telHref: `tel:${mobile.international}`,
      whatsappDigits: mobile.whatsappPhone,
      displayPhone: mobile.normalized,
    };
  }

  let cleaned = raw.replace(/\D/g, '');
  if (!cleaned) {
    return {
      isCallable: false,
      hasWhatsApp: false,
      telHref: '',
      whatsappDigits: '',
      displayPhone: raw,
    };
  }

  // Prevent duplicating country code 977
  if (cleaned.startsWith('977') && cleaned.length >= 10) {
    cleaned = cleaned.substring(3);
  }
  // Strip single leading 0 on Nepal area codes (e.g. 015364307 -> 15364307)
  if (cleaned.startsWith('0') && cleaned.length >= 9 && cleaned.length <= 11) {
    cleaned = cleaned.substring(1);
  }

  if (cleaned.length >= 7 && cleaned.length <= 10) {
    return {
      isCallable: true,
      hasWhatsApp: false, // Landlines generally do not support WhatsApp mobile chat
      telHref: `tel:+977${cleaned}`,
      whatsappDigits: '',
      displayPhone: raw,
    };
  }

  return {
    isCallable: false,
    hasWhatsApp: false,
    telHref: '',
    whatsappDigits: '',
    displayPhone: raw,
  };
}

export interface CustomerContactLinks {
  isCallable: boolean;
  hasWhatsApp: boolean;
  telHref: string;
  whatsappHref: string;
  displayPhone: string;
}

export function buildCustomerContactLinks(params: {
  phone?: string | null;
  customerName?: string | null;
  deviceName?: string | null;
  repairNumber?: string | null;
  status?: string | null;
}): CustomerContactLinks {
  const dial = normalizeNepalDialPhone(params.phone);
  const name = (params.customerName || 'Valued Customer').trim();
  const device = (params.deviceName || 'device').trim();
  const ref = (params.repairNumber || '').trim();
  const refPart = ref ? ` (${ref.startsWith('#') ? ref : `#${ref}`})` : '';
  const statusText = String(params.status || '').trim();
  const message = statusText
    ? `Namaste ${name}, regarding your ${device} repair${refPart}, your current repair status is ${statusText}. Thank you for choosing MTS LAB.`
    : `Namaste ${name}, regarding your ${device} repair${refPart}, this is MTS LAB. Please contact us for further information.`;

  return {
    isCallable: dial.isCallable,
    hasWhatsApp: dial.hasWhatsApp,
    telHref: dial.telHref,
    whatsappHref: dial.hasWhatsApp
      ? `https://wa.me/${dial.whatsappDigits}?text=${encodeURIComponent(message)}`
      : '',
    displayPhone: dial.displayPhone || String(params.phone || '').trim() || 'N/A',
  };
}

