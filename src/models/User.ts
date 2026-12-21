import bcrypt from 'bcryptjs';
import mongoose, { type Document, Schema, type Types } from 'mongoose';
import type { UserRole } from '../types/express';

export interface IUser extends Document {
  _id: Types.ObjectId;
  name: string;
  email: string;
  passwordHash?: string;
  role: UserRole;
  avatar: string;
  phone?: string;
  bio?: string;
  clinicAffiliation?: string;
  location?: string;
  authProvider: 'local' | 'google';
  googleId?: string;
  isActive: boolean;
  savedDoctors: Types.ObjectId[];
  createdAt: Date;
  updatedAt: Date;
  comparePassword(candidatePassword: string): Promise<boolean>;
}

const userSchema = new Schema<IUser>(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 120,
    },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      index: true,
    },
    passwordHash: {
      type: String,
      select: false,
    },
    role: {
      type: String,
      enum: ['user', 'operator', 'admin'],
      default: 'user',
      index: true,
    },
    avatar: {
      type: String,
      default:
        'https://ui-avatars.com/api/?name=CareSync+User&background=0D9488&color=fff',
    },
    phone: {
      type: String,
      trim: true,
    },
    bio: {
      type: String,
      trim: true,
      maxlength: 1000,
    },
    clinicAffiliation: {
      type: String,
      trim: true,
      maxlength: 160,
    },
    location: {
      type: String,
      trim: true,
      maxlength: 160,
    },
    authProvider: {
      type: String,
      enum: ['local', 'google'],
      default: 'local',
    },
    googleId: {
      type: String,
      sparse: true,
    },
    isActive: {
      type: Boolean,
      default: true,
    },
    savedDoctors: [
      {
        type: Schema.Types.ObjectId,
        ref: 'Doctor',
      },
    ],
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc, ret: Record<string, unknown>) {
        delete ret.passwordHash;
        delete ret.__v;
        return ret;
      },
    },
  },
);

userSchema.methods.comparePassword = async function comparePassword(
  candidatePassword: string,
): Promise<boolean> {
  if (!this.passwordHash) return false;
  return bcrypt.compare(candidatePassword, this.passwordHash);
};

export const User = mongoose.model<IUser>('User', userSchema);
