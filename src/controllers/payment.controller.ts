import { Types } from 'mongoose';
import { env } from '../config/env';
import { Appointment } from '../models/Appointment';
import { TimeSlot } from '../models/TimeSlot';
import { Transaction } from '../models/Transaction';
import {
  finalizePaidTransaction,
  getSslBaseUrl,
  logPaymentEvent,
  markTransactionFailedOrCancelled,
  releaseExpiredReservedSlots,
  verifySslTransaction,
} from '../services/payment.service';
import { AppError } from '../utils/AppError';
import { asyncHandler } from '../utils/asyncHandler';

const getCallbackPayload = (req: {
  query: Record<string, unknown>;
  body: unknown;
}): Record<string, unknown> => ({
  ...(req.query || {}),
  ...(req.body && typeof req.body === 'object'
    ? (req.body as Record<string, unknown>)
    : {}),
});

const buildSuccessRedirect = (
  tranId: string,
  bookingReference: string,
  appointmentId: string,
) =>
  `${env.clientUrl}/payment/success?tranId=${encodeURIComponent(tranId)}` +
  `&ref=${encodeURIComponent(bookingReference)}` +
  `&appointmentId=${encodeURIComponent(appointmentId)}`;

const buildFailRedirect = (reason: string) =>
  `${env.clientUrl}/payment/fail?reason=${encodeURIComponent(reason)}`;

export const initPayment = asyncHandler(async (req, res) => {
  const { appointmentId } = req.body as { appointmentId: string };
  if (!Types.ObjectId.isValid(appointmentId)) {
    throw new AppError('Invalid appointment ID', 400, 'INVALID_ID');
  }

  const appointment = await Appointment.findById(appointmentId);
  if (!appointment) {
    throw new AppError('Appointment not found', 404, 'NOT_FOUND');
  }

  if (
    req.user!.role !== 'admin' &&
    appointment.patientId.toString() !== req.user!.userId
  ) {
    throw new AppError(
      'Not authorized to pay for this appointment.',
      403,
      'FORBIDDEN',
    );
  }

  if (appointment.paymentStatus === 'Paid') {
    throw new AppError('Appointment is already paid.', 409, 'ALREADY_PAID');
  }

  if (appointment.status === 'Cancelled') {
    throw new AppError(
      'Cannot initiate payment for a cancelled appointment.',
      409,
      'APPOINTMENT_CANCELLED',
    );
  }

  if (!env.sslcommerz.storeId || !env.sslcommerz.storePass) {
    logPaymentEvent('error', 'init_missing_credentials', {
      appointmentId,
    });
    throw new AppError(
      'SSLCommerz credentials are not configured on the server.',
      500,
      'GATEWAY_NOT_CONFIGURED',
    );
  }

  await releaseExpiredReservedSlots();

  const shortId = appointment._id.toString().slice(-6).toUpperCase();
  const tranId = `CS_${shortId}_${Date.now()}`;
  const appointmentIdStr = appointment._id.toString();

  const formData = new URLSearchParams({
    store_id: env.sslcommerz.storeId,
    store_passwd: env.sslcommerz.storePass,
    total_amount: appointment.fee.toFixed(2),
    currency: 'BDT',
    tran_id: tranId,
    success_url: `${env.serverUrl}/api/payments/success?tran_id=${encodeURIComponent(tranId)}&appointmentId=${encodeURIComponent(appointmentIdStr)}`,
    fail_url: `${env.serverUrl}/api/payments/fail?tran_id=${encodeURIComponent(tranId)}&appointmentId=${encodeURIComponent(appointmentIdStr)}`,
    cancel_url: `${env.serverUrl}/api/payments/cancel?tran_id=${encodeURIComponent(tranId)}&appointmentId=${encodeURIComponent(appointmentIdStr)}`,
    ipn_url: `${env.serverUrl}/api/payments/ipn`,
    shipping_method: 'NO',
    product_name: 'Doctor Consultation',
    product_category: 'Healthcare',
    product_profile: 'general',
    cus_name: appointment.patientName,
    cus_email: appointment.patientEmail,
    cus_phone: appointment.patientPhone || '01700000000',
    cus_add1: 'Dhaka',
    cus_city: 'Dhaka',
    cus_postcode: '1212',
    cus_country: 'Bangladesh',
  });

  await Transaction.create({
    transactionId: tranId,
    bookingReference: appointment.bookingReference,
    appointmentId: appointment._id,
    patientId: appointment.patientId,
    patientName: appointment.patientName,
    patientEmail: appointment.patientEmail,
    doctorName: appointment.doctorName,
    amount: appointment.fee,
    currency: 'BDT',
    gateway: 'SSLCommerz',
    status: 'Unpaid',
  });

  appointment.transactionId = tranId;
  await appointment.save();

  await TimeSlot.findOneAndUpdate(
    { _id: appointment.slotId, status: { $in: ['Available', 'Reserved'] } },
    { $set: { status: 'Reserved', reservedAt: new Date() } },
  );

  let sslRes: Response;
  try {
    sslRes = await fetch(`${getSslBaseUrl()}/gwprocess/v4/api.php`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: formData.toString(),
    });
  } catch (err) {
    logPaymentEvent('error', 'init_network_error', {
      tranId,
      appointmentId: appointmentIdStr,
      error: err instanceof Error ? err.message : String(err),
    });
    await markTransactionFailedOrCancelled(tranId, 'Failed');
    res.status(502).json({
      message: 'Failed to connect to SSLCommerz payment gateway.',
    });
    return;
  }

  let sslData: {
    status?: string;
    GatewayPageURL?: string;
    failedreason?: string;
  } = {};
  try {
    sslData = (await sslRes.json()) as typeof sslData;
  } catch (err) {
    logPaymentEvent('error', 'init_invalid_json', {
      tranId,
      appointmentId: appointmentIdStr,
      httpStatus: sslRes.status,
      error: err instanceof Error ? err.message : String(err),
    });
    await markTransactionFailedOrCancelled(tranId, 'Failed');
    res.status(502).json({
      message: 'Invalid response from SSLCommerz payment gateway.',
    });
    return;
  }

  if (!sslRes.ok || sslData.status !== 'SUCCESS' || !sslData.GatewayPageURL) {
    logPaymentEvent('error', 'init_rejected', {
      tranId,
      appointmentId: appointmentIdStr,
      httpStatus: sslRes.status,
      gatewayStatus: sslData.status || 'UNKNOWN',
      failedReason: sslData.failedreason || null,
    });
    await markTransactionFailedOrCancelled(tranId, 'Failed');
    res.status(sslRes.ok ? 400 : 502).json({
      message:
        sslData.failedreason || 'Failed to initiate SSLCommerz payment',
    });
    return;
  }

  logPaymentEvent('info', 'init_success', {
    tranId,
    appointmentId: appointmentIdStr,
    amount: appointment.fee,
  });

  res.status(200).json({
    paymentUrl: sslData.GatewayPageURL,
    transactionId: tranId,
  });
});

export const sslSuccess = asyncHandler(async (req, res) => {
  const payload = getCallbackPayload(req);
  const tranId = String(payload.tran_id || '').trim();
  const valId = String(payload.val_id || '').trim();

  if (!tranId) {
    res.redirect(302, buildFailRedirect('Payment verification failed.'));
    return;
  }

  const tx = await Transaction.findOne({ transactionId: tranId });
  if (!tx) {
    res.redirect(302, buildFailRedirect('Payment verification failed.'));
    return;
  }

  if (tx.status === 'Paid') {
    const appointment = await Appointment.findById(tx.appointmentId);
    if (!appointment) {
      res.redirect(302, buildFailRedirect('Payment verification failed.'));
      return;
    }
    res.redirect(
      302,
      buildSuccessRedirect(
        tx.transactionId,
        appointment.bookingReference,
        appointment._id.toString(),
      ),
    );
    return;
  }

  const verification = await verifySslTransaction(valId, tx);
  if (!verification.valid) {
    logPaymentEvent('warn', 'callback_validation_failed', {
      source: 'success',
      tranId,
      hasValId: Boolean(valId),
      reason: verification.reason || 'unknown',
    });
    await markTransactionFailedOrCancelled(tranId, 'Failed');
    res.redirect(302, buildFailRedirect('Payment verification failed.'));
    return;
  }

  const result = await finalizePaidTransaction(tranId);
  if (!result?.appointment) {
    res.redirect(302, buildFailRedirect('Payment verification failed.'));
    return;
  }

  res.redirect(
    302,
    buildSuccessRedirect(
      result.transaction.transactionId,
      result.appointment.bookingReference,
      result.appointment._id.toString(),
    ),
  );
});

export const sslFail = asyncHandler(async (req, res) => {
  const payload = getCallbackPayload(req);
  const tranId = String(payload.tran_id || '').trim();
  const reason = String(
    payload.error || 'Payment was declined by the gateway.',
  );

  if (tranId) {
    await markTransactionFailedOrCancelled(tranId, 'Failed');
  }

  res.redirect(302, buildFailRedirect(reason));
});

export const sslCancel = asyncHandler(async (req, res) => {
  const payload = getCallbackPayload(req);
  const tranId = String(payload.tran_id || '').trim();

  if (tranId) {
    await markTransactionFailedOrCancelled(tranId, 'Cancelled');
  }

  res.redirect(302, `${env.clientUrl}/payment/cancel`);
});

export const sslIpn = asyncHandler(async (req, res) => {
  const payload = getCallbackPayload(req);
  const tranId = String(payload.tran_id || '').trim();
  const valId = String(payload.val_id || '').trim();
  const rawStatus = String(payload.status || '').toUpperCase();

  if (!tranId) {
    res.status(200).json({ received: true, processed: false });
    return;
  }

  const tx = await Transaction.findOne({ transactionId: tranId });
  if (!tx) {
    res.status(200).json({ received: true, processed: false });
    return;
  }

  // Idempotent: already Paid
  if (tx.status === 'Paid') {
    res.status(200).json({ received: true, status: 'Paid' });
    return;
  }

  if (rawStatus === 'FAILED') {
    await markTransactionFailedOrCancelled(tranId, 'Failed');
    res.status(200).json({ received: true, status: 'Failed' });
    return;
  }

  if (rawStatus === 'CANCELLED') {
    await markTransactionFailedOrCancelled(tranId, 'Cancelled');
    res.status(200).json({ received: true, status: 'Cancelled' });
    return;
  }

  if (!valId) {
    res.status(200).json({ received: true, processed: false });
    return;
  }

  const verification = await verifySslTransaction(valId, tx);
  if (!verification.valid) {
    logPaymentEvent('warn', 'callback_validation_failed', {
      source: 'ipn',
      tranId,
      hasValId: Boolean(valId),
      reason: verification.reason || 'unknown',
    });
    await markTransactionFailedOrCancelled(tranId, 'Failed');
    res.status(200).json({
      received: true,
      processed: false,
      reason: verification.reason,
    });
    return;
  }

  await finalizePaidTransaction(tranId);
  res.status(200).json({ received: true, status: 'Paid' });
});

export const getMyTransactions = asyncHandler(async (req, res) => {
  const transactions = await Transaction.find({ patientId: req.user!.userId })
    .sort({ createdAt: -1 })
    .lean();
  res.status(200).json({ transactions });
});
