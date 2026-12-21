import mongoose, { type Document, Schema, type Types } from 'mongoose';

export type VerificationStatus = 'pending' | 'verified' | 'rejected' | 'suspended';
export type ConsultationMode = 'In-Person' | 'Online';

export interface IDoctor extends Document {
  _id: Types.ObjectId;
  userId: Types.ObjectId;
  name: string;
  email: string;
  avatar: string;
  department: string;
  specialty: string;
  qualifications: string[];
  registrationNumber: string;
  experienceYears: number;
  clinicName: string;
  location: string;
  consultationFee: number;
  rating: number;
  reviewCount: number;
  languages: string[];
  bio: string;
  consultationModes: ConsultationMode[];
  isVerified: boolean;
  verificationStatus: VerificationStatus;
  licenseDocumentUrl?: string;
  rejectionReason?: string;
  createdAt: Date;
  updatedAt: Date;
}

const doctorSchema = new Schema<IDoctor>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      unique: true,
      index: true,
    },
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, lowercase: true, trim: true },
    avatar: { type: String, default: '' },
    department: { type: String, required: true, trim: true, index: true },
    specialty: { type: String, required: true, trim: true },
    qualifications: { type: [String], default: ['MBBS'] },
    registrationNumber: { type: String, required: true, trim: true },
    experienceYears: { type: Number, default: 1, min: 0, max: 70 },
    clinicName: { type: String, required: true, trim: true },
    location: { type: String, required: true, trim: true, index: true },
    consultationFee: { type: Number, required: true, min: 0, index: true },
    rating: { type: Number, default: 4.8, min: 0, max: 5 },
    reviewCount: { type: Number, default: 0, min: 0 },
    languages: { type: [String], default: ['English', 'Bengali'] },
    bio: { type: String, default: '', maxlength: 2000 },
    consultationModes: {
      type: [String],
      enum: ['In-Person', 'Online'],
      default: ['In-Person', 'Online'],
    },
    isVerified: { type: Boolean, default: false, index: true },
    verificationStatus: {
      type: String,
      enum: ['pending', 'verified', 'rejected', 'suspended'],
      default: 'pending',
      index: true,
    },
    licenseDocumentUrl: { type: String, trim: true },
    rejectionReason: { type: String, trim: true },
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

// Compound index for Challenge 4 multi-field filtering & sorting
doctorSchema.index({
  department: 1,
  consultationFee: 1,
  location: 1,
  isVerified: 1,
  rating: -1,
});

export const Doctor = mongoose.model<IDoctor>('Doctor', doctorSchema);
