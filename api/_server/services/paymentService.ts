import { v4 as uuidv4 } from 'uuid';
import { supabaseAdmin } from '../config/supabase';
import { logAudit } from './auditService';
import { financialStorage, FinancialActor } from './financialStorage';
import { broadcastServerChange } from './realtimeSync';
import { formatNPR, roundFinancial } from '../../../src/lib/format';
import { isValidUuid } from '../utils/securityHelpers';

export const ALLOWED_PAYMENT_METHODS = new Set([
  'CASH',
  'ESEWA',
  'KHALTI',
  'BANK',
  'BANK_TRANSFER',
  'CARD',
  'OTHER',
]);

export const ALLOWED_PAYMENT_TYPES = new Set(['SETTLEMENT', 'ADVANCE', 'PARTIAL']);

export interface RecordRepairPaymentInput {
  repairId: unknown;
  amount: unknown;
  method?: unknown;
  reference?: unknown;
  notes?: unknown;
  type?: unknown;
  rawIdempotencyKey?: unknown;
  actorUser: {
    id: string;
    name: string;
    role: string;
  };
  financialActor?: FinancialActor;
}

export interface RecordRepairPaymentResult {
  status: number;
  body: Record<string, any>;
  outcome?: 'RECORDED' | 'IDEMPOTENT_REPLAY';
  storedPayment?: {
    id: string;
    repairId: string;
    amount: number;
    method: string;
    reference: string | null;
    newTotalPaid: number;
    paymentStatus: string;
  };
  notes?: string | null;
}

export async function recordRepairPaymentAtomic(
  input: RecordRepairPaymentInput
): Promise<RecordRepairPaymentResult> {
  const { repairId, amount, method, reference, notes, type, rawIdempotencyKey, actorUser, financialActor } = input;

  if (typeof repairId !== 'string' || !isValidUuid(repairId)) {
    return { status: 400, body: { error: 'Valid repair UUID is required.' } };
  }

  if (amount === undefined || amount === null || amount === '' || typeof amount === 'boolean') {
    return { status: 400, body: { error: 'Payment amount must be a valid finite number.' } };
  }
  const rawPayAmount = Number(amount);
  if (!Number.isFinite(rawPayAmount) || rawPayAmount <= 0 || rawPayAmount > 100_000_000) {
    return { status: 400, body: { error: 'Payment amount must be greater than 0 and within valid financial bounds.' } };
  }
  const payAmount = roundFinancial(rawPayAmount, 2);

  const normalizedMethod = String(method || 'CASH').trim().toUpperCase();
  if (!ALLOWED_PAYMENT_METHODS.has(normalizedMethod)) {
    return { status: 400, body: { error: 'Unsupported payment method.' } };
  }

  const normalizedType = type ? String(type).trim().toUpperCase() : 'SETTLEMENT';
  if (!ALLOWED_PAYMENT_TYPES.has(normalizedType)) {
    return { status: 400, body: { error: 'Invalid payment type.' } };
  }

  const normalizedRef = reference !== undefined && reference !== null ? String(reference).trim() : null;
  if (normalizedRef && normalizedRef.length > 120) {
    return { status: 400, body: { error: 'Payment reference must be 120 characters or fewer.' } };
  }

  const normalizedNotes = notes !== undefined && notes !== null ? String(notes).trim() : null;
  if (normalizedNotes && normalizedNotes.length > 500) {
    return { status: 400, body: { error: 'Payment notes must be 500 characters or fewer.' } };
  }

  let normalizedIdempotencyKey: string | null = null;
  if (rawIdempotencyKey !== undefined && rawIdempotencyKey !== null && rawIdempotencyKey !== '') {
    if (typeof rawIdempotencyKey !== 'string') {
      return { status: 400, body: { error: 'Idempotency key must be a string.' } };
    }
    const trimmedKey = rawIdempotencyKey.trim();
    if (trimmedKey.length > 128) {
      return { status: 400, body: { error: 'Idempotency key must be 128 characters or fewer.' } };
    }
    normalizedIdempotencyKey = trimmedKey || null;
  }

  const paymentId = uuidv4();
  const nowIso = new Date().toISOString();
  const { data: rpcRows, error: rpcErr } = await supabaseAdmin.rpc('record_repair_payment', {
    p_repair_id: repairId,
    p_payment_id: paymentId,
    p_amount: payAmount,
    p_method: normalizedMethod,
    p_reference: normalizedRef || null,
    p_type: normalizedType,
    p_idempotency_key: normalizedIdempotencyKey,
    p_created_at: nowIso,
  });

  if (rpcErr) {
    console.error('[RECORD PAYMENT RPC ERROR]', rpcErr);
    return {
      status: 503,
      body: { error: 'Payment service temporarily unavailable. Please retry safely.' },
    };
  }

  const rpcResult: any = Array.isArray(rpcRows) ? rpcRows[0] : rpcRows;
  const outcome = rpcResult?.outcome;

  if (!rpcResult || !outcome) {
    return { status: 503, body: { error: 'Payment service returned an unexpected response.' } };
  }

  if (outcome === 'INVALID_INPUT') {
    return { status: 400, body: { error: 'Invalid payment request.' } };
  }

  if (outcome === 'NOT_FOUND') {
    return { status: 404, body: { error: 'Repair record not found.' } };
  }

  if (outcome === 'DUPLICATE_10S') {
    return {
      status: 409,
      body: { error: 'Duplicate payment submission detected. Please wait a few seconds before retrying.' },
    };
  }

  if (outcome === 'IDEMPOTENCY_CONFLICT') {
    return {
      status: 409,
      body: { error: 'Idempotency key has already been used for a different repair or payment amount.' },
    };
  }

  if (outcome !== 'RECORDED' && outcome !== 'IDEMPOTENT_REPLAY') {
    return { status: 503, body: { error: 'Payment service returned an unexpected outcome.' } };
  }

  const storedPaymentId = String(rpcResult.payment_id || paymentId);
  const storedAmount = roundFinancial(Number(rpcResult.amount ?? payAmount), 2);
  const storedMethod = String(rpcResult.method || normalizedMethod);
  const storedRef = rpcResult.reference !== undefined ? rpcResult.reference : (normalizedRef || null);
  const previousTotalPaid = Number(rpcResult.previous_total_paid || 0);
  const newTotalPaid = roundFinancial(Number(rpcResult.new_total_paid || 0), 2);
  const newPaymentStatus = String(rpcResult.payment_status || 'UNPAID');
  const repairNumber = rpcResult.repair_number || '';
  const customerName = rpcResult.customer_name || '';

  if (outcome === 'RECORDED') {
    await logAudit({
      userId: actorUser.id,
      userName: actorUser.name,
      userRole: actorUser.role,
      action: 'PAYMENT_RECORDED',
      resource: 'Repair',
      resourceId: repairId,
      details: {
        repairNumber,
        customerName,
        paymentAmount: storedAmount,
        previousTotalPaid,
        newTotalPaid,
        method: storedMethod,
        type: normalizedType,
        reference: storedRef,
        notes: normalizedNotes,
        paymentStatus: newPaymentStatus,
      },
    });

    await financialStorage.recordPaymentAudit(
      {
        paymentId: storedPaymentId,
        repairId,
        repairNumber,
        amount: storedAmount,
        method: storedMethod,
        previousTotalPaid,
        newTotalPaid,
        paymentStatus: newPaymentStatus,
        notes: normalizedNotes,
      },
      financialActor
    );

    broadcastServerChange('repair', 'UPDATE', repairId, {
      totalPaid: newTotalPaid,
      paymentStatus: newPaymentStatus,
    });
  }

  const storedPayment = {
    id: storedPaymentId,
    repairId,
    amount: storedAmount,
    method: storedMethod,
    reference: storedRef,
    newTotalPaid,
    paymentStatus: newPaymentStatus,
  };

  return {
    status: 200,
    outcome,
    storedPayment,
    notes: normalizedNotes,
    body: {
      success: true,
      message: `Payment of ${formatNPR(storedAmount)} recorded successfully for ${repairNumber}.`,
      payment: storedPayment,
    },
  };
}

export interface RecordRepairPaymentAdjustmentInput {
  repairId: unknown;
  amount: unknown;
  method?: unknown;
  reason: unknown;
  rawIdempotencyKey: unknown;
  actorUser: {
    id: string;
    name: string;
    role: string;
  };
  financialActor?: FinancialActor;
}

export async function recordRepairPaymentAdjustmentAtomic(
  input: RecordRepairPaymentAdjustmentInput
): Promise<RecordRepairPaymentResult> {
  const { repairId, amount, method, reason, rawIdempotencyKey, actorUser, financialActor } = input;

  if (typeof repairId !== 'string' || !isValidUuid(repairId)) {
    return { status: 400, body: { error: 'Valid repair UUID is required.' } };
  }

  if (amount === undefined || amount === null || amount === '' || typeof amount === 'boolean') {
    return { status: 400, body: { error: 'Adjustment amount must be a valid finite non-zero number.' } };
  }
  const rawAdjAmount = Number(amount);
  if (!Number.isFinite(rawAdjAmount) || rawAdjAmount === 0 || Math.abs(rawAdjAmount) > 100_000_000) {
    return { status: 400, body: { error: 'Adjustment amount must be non-zero and within valid financial bounds.' } };
  }
  const adjAmount = roundFinancial(rawAdjAmount, 2);
  if (adjAmount === 0) {
    return { status: 400, body: { error: 'Adjustment amount must be non-zero after rounding to 2 decimals.' } };
  }

  const normalizedMethod = String(method || 'OTHER').trim().toUpperCase();
  if (!ALLOWED_PAYMENT_METHODS.has(normalizedMethod)) {
    return { status: 400, body: { error: 'Unsupported payment method.' } };
  }

  if (typeof reason !== 'string' || !reason.trim()) {
    return { status: 400, body: { error: 'A clear reason is required for payment adjustments.' } };
  }
  const normalizedReason = reason.trim();
  if (normalizedReason.length > 500) {
    return { status: 400, body: { error: 'Adjustment reason must be 500 characters or fewer.' } };
  }

  if (typeof rawIdempotencyKey !== 'string' || !rawIdempotencyKey.trim()) {
    return { status: 400, body: { error: 'An idempotency key is required for payment adjustments.' } };
  }
  const normalizedIdempotencyKey = rawIdempotencyKey.trim();
  if (normalizedIdempotencyKey.length > 128) {
    return { status: 400, body: { error: 'Idempotency key must be 128 characters or fewer.' } };
  }

  const paymentId = uuidv4();
  const nowIso = new Date().toISOString();
  const { data: rpcRows, error: rpcErr } = await supabaseAdmin.rpc('record_repair_payment_adjustment', {
    p_repair_id: repairId,
    p_payment_id: paymentId,
    p_amount: adjAmount,
    p_method: normalizedMethod,
    p_reason: normalizedReason,
    p_idempotency_key: normalizedIdempotencyKey,
    p_created_at: nowIso,
  });

  if (rpcErr) {
    console.error('[PAYMENT ADJUSTMENT RPC ERROR]', rpcErr);
    return {
      status: 503,
      body: { error: 'Payment adjustment service temporarily unavailable. Please retry safely.' },
    };
  }

  const rpcResult: any = Array.isArray(rpcRows) ? rpcRows[0] : rpcRows;
  const outcome = rpcResult?.outcome;

  if (!rpcResult || !outcome) {
    return { status: 503, body: { error: 'Payment adjustment service returned an unexpected response.' } };
  }

  if (outcome === 'INVALID_INPUT') {
    return { status: 400, body: { error: 'Invalid payment adjustment request.' } };
  }

  if (outcome === 'NOT_FOUND') {
    return { status: 404, body: { error: 'Repair record not found.' } };
  }

  if (outcome === 'WOULD_GO_NEGATIVE') {
    return {
      status: 409,
      body: { error: 'Adjustment would reduce total paid below zero.' },
    };
  }

  if (outcome === 'IDEMPOTENCY_CONFLICT') {
    return {
      status: 409,
      body: { error: 'Idempotency key has already been used for a different repair or adjustment amount.' },
    };
  }

  if (outcome !== 'RECORDED' && outcome !== 'IDEMPOTENT_REPLAY') {
    return { status: 503, body: { error: 'Payment adjustment service returned an unexpected outcome.' } };
  }

  const storedPaymentId = String(rpcResult.payment_id || paymentId);
  const storedAmount = roundFinancial(Number(rpcResult.amount ?? adjAmount), 2);
  const storedMethod = String(rpcResult.method || normalizedMethod);
  const storedRef = rpcResult.reference !== undefined ? rpcResult.reference : `ADJ: ${normalizedReason}`.slice(0, 120);
  const previousTotalPaid = Number(rpcResult.previous_total_paid || 0);
  const newTotalPaid = roundFinancial(Number(rpcResult.new_total_paid || 0), 2);
  const newPaymentStatus = String(rpcResult.payment_status || 'UNPAID');
  const repairNumber = rpcResult.repair_number || '';
  const customerName = rpcResult.customer_name || '';

  if (outcome === 'RECORDED') {
    await logAudit({
      userId: actorUser.id,
      userName: actorUser.name,
      userRole: actorUser.role,
      action: 'PAYMENT_ADJUSTED',
      resource: 'Repair',
      resourceId: repairId,
      details: {
        repairNumber,
        customerName,
        adjustmentAmount: storedAmount,
        previousTotalPaid,
        newTotalPaid,
        method: storedMethod,
        reason: normalizedReason,
        reference: storedRef,
        idempotencyKey: normalizedIdempotencyKey,
        paymentId: storedPaymentId,
        paymentStatus: newPaymentStatus,
      },
    });

    await financialStorage.recordPaymentAudit(
      {
        paymentId: storedPaymentId,
        repairId,
        repairNumber,
        amount: storedAmount,
        method: storedMethod,
        previousTotalPaid,
        newTotalPaid,
        paymentStatus: newPaymentStatus,
        notes: `[ADJUSTMENT] ${normalizedReason}`,
      },
      financialActor
    );

    broadcastServerChange('repair', 'UPDATE', repairId, {
      totalPaid: newTotalPaid,
      paymentStatus: newPaymentStatus,
    });
  }

  const storedPayment = {
    id: storedPaymentId,
    repairId,
    amount: storedAmount,
    method: storedMethod,
    reference: storedRef,
    newTotalPaid,
    paymentStatus: newPaymentStatus,
  };

  return {
    status: 200,
    outcome,
    storedPayment,
    notes: normalizedReason,
    body: {
      success: true,
      message: `Payment adjustment of ${formatNPR(storedAmount)} recorded successfully for ${repairNumber}.`,
      adjustment: storedPayment,
      payment: storedPayment,
    },
  };
}
