import mongoose, { type Document, Schema, type Types } from 'mongoose';
import type { ConsultationMode } from './Doctor';

export type SlotStatus = 'Available' | 'Reserved' | 'Booked' | 'Blocked';

export interface ITimeSlot extends Document {
  _id: Types.ObjectId;
  doctorId: Types.ObjectId;
  doctorUserId: Types.ObjectId;
  doctorName: string;
  clinicAffiliation: string;
  date: string; // YYYY-MM-DD
  startTime: string; // HH:mm
  endTime: string; // HH:mm
  consultationFee: number;
  mode: ConsultationMode;
  status: SlotStatus;
  reservedAt?: Date | null;
  appointmentId?: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const timeSlotSchema = new Schema<ITimeSlot>(
  {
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
    clinicAffiliation: { type: String, required: true, trim: true },
    date: {
      type: String,
      required: true,
      match: /^\d{4}-\d{2}-\d{2}$/,
      index: true,
    },
    startTime: {
      type: String,
      required: true,
      match: /^([01]\d|2[0-3]):[0-5]\d$/,
    },
    endTime: {
      type: String,
      required: true,
      match: /^([01]\d|2[0-3]):[0-5]\d$/,
    },
    consultationFee: {
      type: Number,
      required: true,
      min: 0,
    },
    mode: {
      type: String,
      enum: ['In-Person', 'Online'],
      required: true,
      default: 'Online',
    },
    status: {
      type: String,
      enum: ['Available', 'Reserved', 'Booked', 'Blocked'],
      default: 'Available',
      index: true,
    },
    reservedAt: {
      type: Date,
      default: null,
      index: true,
    },
    appointmentId: {
      type: Schema.Types.ObjectId,
      ref: 'Appointment',
    },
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

timeSlotSchema.index(
  { doctorId: 1, date: 1, startTime: 1, endTime: 1 },
  { unique: true },
);

export const TimeSlot = mongoose.model<ITimeSlot>('TimeSlot', timeSlotSchema);
