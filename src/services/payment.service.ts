import { env } from '../config/env';
import { Appointment } from '../models/Appointment';
import { TimeSlot } from '../models/TimeSlot';
import { type ITransaction, Transaction } from '../models/Transaction';

export const RESERVED_SLOT_TTL_MS = 15 * 60 * 1000; // 15 minutes

export const getSslBaseUrl = () =>
  env.sslcommerz.isLive
    ? 'https://securepay.sslcommerz.com'
    : 'https://sandbox.sslcommerz.com';

export function logPaymentEvent(
  level: 'info' | 'warn' | 'error',
  event: string,
  details: Record<string, unknown>,
): void {
  const entry = JSON.stringify({
    scope: 'sslcommerz',
    event,
    isLive: env.sslcommerz.isLive,
    timestamp: new Date().toISOString(),
    ...details,
  });
  if (level === 'error') {
    console.error(entry);
  } else if (level === 'warn') {
    console.warn(entry);
  } else {
    console.log(entry);
  }
}

/**
 * Releases any TimeSlots stuck in 'Reserved' longer than the TTL (default 15 min)
 * without a paid appointment back to 'Available'.
 */
export async function releaseExpiredReservedSlots(): Promise<number> {
  const cutoff = new Date(Date.now() - RESERVED_SLOT_TTL_MS);
  const result = await TimeSlot.updateMany(
    {
      status: 'Reserved',
      $or: [
        { reservedAt: { $lte: cutoff } },
        { reservedAt: null, updatedAt: { $lte: cutoff } },
      ],
    },
    {
      $set: { status: 'Available', reservedAt: null, appointmentId: null },
    },
  );
  if (result.modifiedCount > 0) {
    logPaymentEvent('info', 'expired_reserved_slots_released', {
      releasedCount: result.modifiedCount,
    });
  }
  return result.modifiedCount;
}

export interface SslValidationResult {
  valid: boolean;
  reason?: string;
}

export async function verifySslTransaction(
  valId: string,
  tx: Pick<ITransaction, 'transactionId' | 'amount'>,
): Promise<SslValidationResult> {
  if (!valId) {
    return { valid: false, reason: 'Missing val_id from gateway callback.' };
  }

  if (!env.sslcommerz.storeId || !env.sslcommerz.storePass) {
    return { valid: false, reason: 'SSLCommerz credentials are not configured.' };
  }

  const verifyUrl =
    `${getSslBaseUrl()}/validator/api/validationserverAPI.php` +
    `?val_id=${encodeURIComponent(valId)}` +
    `&store_id=${encodeURIComponent(env.sslcommerz.storeId)}` +
    `&store_passwd=${encodeURIComponent(env.sslcommerz.storePass)}` +
    '&format=json';

  let verifyRes: Response;
  try {
    verifyRes = await fetch(verifyUrl);
  } catch {
    return { valid: false, reason: 'Failed to reach SSLCommerz validation API.' };
  }

  if (!verifyRes.ok) {
    return { valid: false, reason: 'SSLCommerz validation request failed.' };
  }

  let verifyData: {
    status?: string;
    amount?: string | number;
    currency?: string;
    tran_id?: string;
  };
  try {
    verifyData = (await verifyRes.json()) as typeof verifyData;
  } catch {
    return { valid: false, reason: 'Invalid JSON from SSLCommerz validation API.' };
  }

  const status = String(verifyData.status || '').toUpperCase();
  if (status !== 'VALID' && status !== 'VALIDATED') {
    return { valid: false, reason: `Invalid validation status: ${status || 'UNKNOWN'}.` };
  }

  if (verifyData.tran_id && verifyData.tran_id !== tx.transactionId) {
    return { valid: false, reason: 'Transaction ID mismatch.' };
  }

  const validatedAmount = Number(verifyData.amount);
  if (
    !Number.isFinite(validatedAmount) ||
    Math.abs(validatedAmount - tx.amount) > 0.01
  ) {
    return { valid: false, reason: 'Payment amount mismatch.' };
  }

  return { valid: true };
}

export async function finalizePaidTransaction(tranId: string) {
  const tx = await Transaction.findOne({ transactionId: tranId });
  if (!tx) return null;

  if (tx.status !== 'Paid') {
    tx.status = 'Paid';
    tx.paidAt = new Date();
    await tx.save();
  }

  const appointment = await Appointment.findByIdAndUpdate(
    tx.appointmentId,
    {
      $set: {
        paymentStatus: 'Paid',
        status: 'Confirmed',
        transactionId: tranId,
      },
    },
    { new: true },
  );

  if (appointment) {
    await TimeSlot.findOneAndUpdate(
      { _id: appointment.slotId, status: { $in: ['Available', 'Reserved'] } },
      { $set: { status: 'Booked', reservedAt: null } },
    );
  }

  return { transaction: tx, appointment };
}

export async function markTransactionFailedOrCancelled(
  tranId: string,
  nextStatus: 'Failed' | 'Cancelled',
) {
  const tx = await Transaction.findOne({ transactionId: tranId });
  if (!tx) return null;

  if (tx.status !== 'Paid') {
    tx.status = nextStatus;
    await tx.save();

    const appointment = await Appointment.findById(tx.appointmentId);
    if (appointment && appointment.paymentStatus !== 'Paid') {
      appointment.paymentStatus = nextStatus;
      await appointment.save();

      if (nextStatus === 'Cancelled' && appointment.status === 'Pending') {
        await TimeSlot.findOneAndUpdate(
          { _id: appointment.slotId, status: 'Reserved' },
          { $set: { status: 'Available', reservedAt: null, appointmentId: null } },
        );
      }
    }
  }

  return tx;
}
