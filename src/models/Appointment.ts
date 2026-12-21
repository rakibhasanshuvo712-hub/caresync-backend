import mongoose, { type Document, Schema, type Types } from 'mongoose';
import type { ConsultationMode } from './Doctor';

export type AppointmentStatus =
  | 'Pending'
  | 'Confirmed'
  | 'In-Progress'
  | 'Completed'
  | 'Cancelled';

export type AttendanceStatus = 'Pending' | 'Present' | 'No-Show';

export type PaymentStatus =
  | 'Unpaid'
  | 'Paid'
  | 'Failed'
  | 'Cancelled'
  | 'Refunded';

export interface IPrescriptionItem {
  medicine: string;
  dosage: string;
  frequency: string;
  duration: string;
  notes?: string;
}

export interface IAppointment extends Document {
  _id: Types.ObjectId;
  bookingReference: string;
  patientId: Types.ObjectId;
  patientName: string;
  patientEmail: string;
  patientPhone?: string;
  doctorId: Types.ObjectId;
  doctorUserId: Types.ObjectId;
  doctorName: string;
  doctorSpecialty: string;
  doctorRegistrationNumber: string;
  clinicAffiliation: string;
  department: string;
  slotId: Types.ObjectId;
  date: string; // YYYY-MM-DD
  startTime: string; // HH:mm
  endTime: string; // HH:mm
  mode: ConsultationMode;
  fee: number;
  symptoms: string;
  medicalHistory?: string;
  status: AppointmentStatus;
  attendance: AttendanceStatus;
  paymentStatus: PaymentStatus;
  transactionId?: string;
  prescription: IPrescriptionItem[];
  consultationNotes?: string;
  rating?: number;
  feedback?: string;
  createdAt: Date;
  updatedAt: Date;
}

const prescriptionItemSchema = new Schema<IPrescriptionItem>(
  {
    medicine: { type: String, required: true, trim: true },
    dosage: { type: String, required: true, trim: true },
    frequency: { type: String, required: true, trim: true },
    duration: { type: String, required: true, trim: true },
    notes: { type: String, trim: true },
  },
  { _id: false },
);

const appointmentSchema = new Schema<IAppointment>(
  {
    bookingReference: {
      type: String,
      required: true,
      unique: true,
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
    patientPhone: { type: String, trim: true },
    doctorId: {
      type: Schema.Types.ObjectId,
      ref: 'Doctor',
      required: true,
      index: true,
    },
    doctorUserId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    doctorName: { type: String, required: true, trim: true },
    doctorSpecialty: { type: String, required: true, trim: true },
    doctorRegistrationNumber: { type: String, required: true, trim: true },
    clinicAffiliation: { type: String, required: true, trim: true },
    department: { type: String, required: true, trim: true },
    slotId: {
      type: Schema.Types.ObjectId,
      ref: 'TimeSlot',
      required: true,
      index: true,
    },
    date: {
      type: String,
      required: true,
      match: /^\d{4}-\d{2}-\d{2}$/,
      index: true,
    },
    startTime: { type: String, required: true },
    endTime: { type: String, required: true },
    mode: {
      type: String,
      enum: ['In-Person', 'Online'],
      required: true,
    },
    fee: {
      type: Number,
      required: true,
      min: 0,
    },
    symptoms: { type: String, default: '', maxlength: 2000 },
    medicalHistory: { type: String, default: '', maxlength: 2000 },
    status: {
      type: String,
      enum: ['Pending', 'Confirmed', 'In-Progress', 'Completed', 'Cancelled'],
      default: 'Pending',
      index: true,
    },
    attendance: {
      type: String,
      enum: ['Pending', 'Present', 'No-Show'],
      default: 'Pending',
    },
    paymentStatus: {
      type: String,
      enum: ['Unpaid', 'Paid', 'Failed', 'Cancelled', 'Refunded'],
      default: 'Unpaid',
      index: true,
    },
    transactionId: { type: String, trim: true, index: true },
    prescription: {
      type: [prescriptionItemSchema],
      default: [],
    },
    consultationNotes: { type: String, default: '', maxlength: 4000 },
    rating: { type: Number, min: 1, max: 5 },
    feedback: { type: String, trim: true, maxlength: 1000 },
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

// Challenge 2: Index for collision checks on doctorId + date + startTime + status
appointmentSchema.index({ doctorId: 1, date: 1, startTime: 1, status: 1 });

export const Appointment = mongoose.model<IAppointment>(
  'Appointment',
  appointmentSchema,
);
