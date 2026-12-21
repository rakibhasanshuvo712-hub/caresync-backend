import mongoose, { type Document, Schema, type Types } from 'mongoose';
import type { PaymentStatus } from './Appointment';

export interface ITransaction extends Document {
  _id: Types.ObjectId;
  transactionId: string;
  bookingReference: string;
  appointmentId: Types.ObjectId;
  patientId: Types.ObjectId;
  patientName: string;
  patientEmail: string;
  doctorName: string;
  amount: number;
  currency: string;
  gateway: 'SSLCommerz' | 'Stripe';
  status: PaymentStatus;
  paidAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const transactionSchema = new Schema<ITransaction>(
  {
    transactionId: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    bookingReference: {
      type: String,
      required: true,
      index: true,
    },
    appointmentId: {
      type: Schema.Types.ObjectId,
      ref: 'Appointment',
      required: true,
      index: true,
    },
    patientId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    patientName: { type: String, required: true, trim: true },
    patientEmail: { type: String, required: true, lowercase: true, trim: true },
    doctorName: { type: String, required: true, trim: true },
    amount: {
      type: Number,
      required: true,
      min: 0,
    },
    currency: {
      type: String,
      default: 'BDT',
      uppercase: true,
    },
    gateway: {
      type: String,
      enum: ['SSLCommerz', 'Stripe'],
      default: 'SSLCommerz',
    },
    status: {
      type: String,
      enum: ['Unpaid', 'Paid', 'Failed', 'Cancelled', 'Refunded'],
      default: 'Unpaid',
      index: true,
    },
    paidAt: { type: Date },
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc, ret: Record<string, unknown>) {
        delete ret.__v;
        return ret;
      },
    },
  },
);

export const Transaction = mongoose.model<ITransaction>(
  'Transaction',
  transactionSchema,
);
