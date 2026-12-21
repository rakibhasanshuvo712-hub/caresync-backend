import crypto from 'crypto';
import { Types } from 'mongoose';
import { env } from '../config/env';
import { Appointment } from '../models/Appointment';
import { TimeSlot } from '../models/TimeSlot';
import { Transaction } from '../models/Transaction';
import {
  finalizePaidTransaction,
  getSslBaseUrl,
  markTransactionFailedOrCancelled,
} from '../services/payment.service';
import { AppError } from '../utils/AppError';
import { asyncHandler } from '../utils/asyncHandler';

export const initPayment = asyncHandler(async (req, res) => {
  const { appointmentId } = req.body as { appointmentId: string };
  if (!Types.ObjectId.isValid(appointmentId)) {
    throw new AppError('Invalid appointment ID', 400, 'INVALID_ID');
  }

  const appointment = await Appointment.findById(appointmentId);
  if (!appointment) throw new AppError('Appointment not found', 404);

  if (
    req.user!.role !== 'admin' &&
    appointment.patientId.toString() !== req.user!.userId
  ) {
    throw new AppError('Not authorized to pay for this appointment.', 403, 'FORBIDDEN');
  }

  if (appointment.paymentStatus === 'Paid') {
    throw new AppError('Appointment is already paid.', 409, 'ALREADY_PAID');
  }

  const transactionId = `CSTX-${Date.now()}-${crypto
    .randomBytes(3)
    .toString('hex')
    .toUpperCase()}`;

  await Transaction.create({
    transactionId,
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

  await TimeSlot.findOneAndUpdate(
    { _id: appointment.slotId, status: { $in: ['Available', 'Reserved'] } },
    { $set: { status: 'Reserved' } },
  );

  // If SSLCommerz sandbox keys are not configured, provide a local sandbox confirm link
  if (!env.sslcommerz.storeId || !env.sslcommerz.storePass) {
    res.status(200).json({
      paymentUrl: `${env.serverUrl}/api/payments/sslcommerz/sandbox-confirm?tran_id=${encodeURIComponent(transactionId)}`,
      transactionId,
    });
    return;
  }

  const formData = new URLSearchParams({
    store_id: env.sslcommerz.storeId,
    store_passwd: env.sslcommerz.storePass,
    total_amount: appointment.fee.toFixed(2),
    currency: 'BDT',
    tran_id: transactionId,
    success_url: `${env.serverUrl}/api/payments/sslcommerz/success?tran_id=${encodeURIComponent(transactionId)}`,
    fail_url: `${env.serverUrl}/api/payments/sslcommerz/fail?tran_id=${encodeURIComponent(transactionId)}`,
    cancel_url: `${env.serverUrl}/api/payments/sslcommerz/cancel?tran_id=${encodeURIComponent(transactionId)}`,
    shipping_method: 'NO',
    product_name: `Consultation with ${appointment.doctorName}`,
    product_category: appointment.department,
    product_profile: 'general',
    cus_name: appointment.patientName,
    cus_email: appointment.patientEmail,
    cus_add1: 'Dhaka',
    cus_city: 'Dhaka',
    cus_country: 'Bangladesh',
    cus_phone: appointment.patientPhone || '01700000000',
  });

  const sslRes = await fetch(`${getSslBaseUrl()}/gwprocess/v4/api.php`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: formData.toString(),
  });

  const sslData = (await sslRes.json()) as {
    GatewayPageURL?: string;
    failedreason?: string;
  };

  if (!sslRes.ok || !sslData.GatewayPageURL) {
    throw new AppError(
      sslData.failedreason || 'Failed to initialize SSLCommerz session.',
      502,
      'GATEWAY_ERROR',
    );
  }

  res.status(200).json({
    paymentUrl: sslData.GatewayPageURL,
    transactionId,
  });
});

export const sslSandboxConfirm = asyncHandler(async (req, res) => {
  if (env.sslcommerz.storeId && env.sslcommerz.storePass) {
    throw new AppError('Sandbox simulation disabled when keys are set.', 403);
  }
  const tranId = String(req.query.tran_id || '');
  const result = await finalizePaidTransaction(tranId);
  if (!result?.appointment) {
    res.redirect(`${env.clientUrl}/payment/fail?reason=transaction_not_found`);
    return;
  }
  const { transaction, appointment } = result;
  res.redirect(
    `${env.clientUrl}/payment/success?tranId=${encodeURIComponent(transaction.transactionId)}` +
      `&ref=${encodeURIComponent(appointment.bookingReference)}` +
      `&appointmentId=${encodeURIComponent(appointment._id.toString())}`,
  );
});

export const sslSuccess = asyncHandler(async (req, res) => {
  const payload = { ...req.query, ...req.body } as Record<string, unknown>;
  const tranId = String(payload.tran_id || '');
  if (!tranId) {
    res.redirect(`${env.clientUrl}/payment/fail?reason=missing_tran_id`);
    return;
  }

  const valId = typeof payload.val_id === 'string' ? payload.val_id : '';
  if (valId && env.sslcommerz.storeId && env.sslcommerz.storePass) {
    const verifyUrl =
      `${getSslBaseUrl()}/validator/api/validationserverAPI.php` +
      `?val_id=${encodeURIComponent(valId)}` +
      `&store_id=${encodeURIComponent(env.sslcommerz.storeId)}` +
      `&store_passwd=${encodeURIComponent(env.sslcommerz.storePass)}&format=json`;
    const verifyRes = await fetch(verifyUrl);
    if (verifyRes.ok) {
      const verifyData = (await verifyRes.json()) as { status?: string };
      if (!['VALID', 'VALIDATED'].includes(verifyData.status || '')) {
        await markTransactionFailedOrCancelled(tranId, 'Failed');
        res.redirect(`${env.clientUrl}/payment/fail?reason=validation_failed`);
        return;
      }
    }
  }

  const result = await finalizePaidTransaction(tranId);
  if (!result?.appointment) {
    res.redirect(`${env.clientUrl}/payment/fail?reason=transaction_not_found`);
    return;
  }

  res.redirect(
    `${env.clientUrl}/payment/success?tranId=${encodeURIComponent(result.transaction.transactionId)}` +
      `&ref=${encodeURIComponent(result.appointment.bookingReference)}` +
      `&appointmentId=${encodeURIComponent(result.appointment._id.toString())}`,
  );
});

export const sslFail = asyncHandler(async (req, res) => {
  const payload = { ...req.query, ...req.body } as Record<string, unknown>;
  const tranId = String(payload.tran_id || '');
  const reason = String(payload.error || 'payment_failed');
  if (tranId) {
    await markTransactionFailedOrCancelled(tranId, 'Failed');
  }
  res.redirect(`${env.clientUrl}/payment/fail?reason=${encodeURIComponent(reason)}`);
});

export const sslCancel = asyncHandler(async (req, res) => {
  const payload = { ...req.query, ...req.body } as Record<string, unknown>;
  const tranId = String(payload.tran_id || '');
  if (tranId) {
    await markTransactionFailedOrCancelled(tranId, 'Cancelled');
  }
  res.redirect(`${env.clientUrl}/payment/cancel`);
});

export const getMyTransactions = asyncHandler(async (req, res) => {
  const transactions = await Transaction.find({ patientId: req.user!.userId })
    .sort({ createdAt: -1 })
    .lean();
  res.status(200).json({ transactions });
});
