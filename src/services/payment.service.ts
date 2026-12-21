import { env } from '../config/env';
import { Appointment } from '../models/Appointment';
import { TimeSlot } from '../models/TimeSlot';
import { Transaction } from '../models/Transaction';

export const getSslBaseUrl = () =>
  env.sslcommerz.isLive
    ? 'https://securepay.sslcommerz.com'
    : 'https://sandbox.sslcommerz.com';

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
    await TimeSlot.findByIdAndUpdate(appointment.slotId, {
      $set: { status: 'Booked' },
    });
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
        await TimeSlot.findByIdAndUpdate(appointment.slotId, {
          $set: { status: 'Available' },
        });
      }
    }
  }

  return tx;
}
