import { Types } from 'mongoose';
import { Doctor } from '../models/Doctor';
import { Transaction } from '../models/Transaction';
import { User } from '../models/User';
import { getAdminAnalyticsData } from '../services/analytics.service';
import { AppError } from '../utils/AppError';
import { asyncHandler } from '../utils/asyncHandler';

export const getAdminAnalytics = asyncHandler(async (_req, res) => {
  const data = await getAdminAnalyticsData();
  res.status(200).json(data);
});

export const getAdminDoctors = asyncHandler(async (req, res) => {
  const { status } = req.query as { status?: string };
  const filter: Record<string, unknown> = {};
  if (status && ['pending', 'verified', 'rejected', 'suspended'].includes(status)) {
    filter.verificationStatus = status;
  }

  const doctors = await Doctor.find(filter).sort({ createdAt: -1 }).lean();
  res.status(200).json({ doctors });
});

export const verifyDoctor = asyncHandler(async (req, res) => {
  const id = String(req.params.id);
  if (!Types.ObjectId.isValid(id)) {
    throw new AppError('Invalid doctor ID', 400, 'INVALID_ID');
  }

  const { verificationStatus, isVerified } = req.body as {
    verificationStatus: 'pending' | 'verified' | 'rejected' | 'suspended';
    isVerified?: boolean;
  };

  const nextIsVerified =
    isVerified !== undefined ? isVerified : verificationStatus === 'verified';

  const doctor = await Doctor.findByIdAndUpdate(
    id,
    {
      $set: {
        verificationStatus,
        isVerified: nextIsVerified,
      },
    },
    { new: true, runValidators: true },
  );

  if (!doctor) throw new AppError('Doctor not found', 404);

  if (verificationStatus === 'suspended') {
    await User.findByIdAndUpdate(doctor.userId, { $set: { isActive: false } });
  } else if (verificationStatus === 'verified') {
    await User.findByIdAndUpdate(doctor.userId, { $set: { isActive: true } });
  }

  res.status(200).json({
    verificationStatus: doctor.verificationStatus,
    isVerified: doctor.isVerified,
    doctor,
  });
});

export const getAdminUsers = asyncHandler(async (_req, res) => {
  const users = await User.find().sort({ createdAt: -1 }).lean();
  res.status(200).json({ users });
});

export const updateUserRole = asyncHandler(async (req, res) => {
  const id = String(req.params.id);
  if (!Types.ObjectId.isValid(id)) {
    throw new AppError('Invalid user ID', 400, 'INVALID_ID');
  }

  const { role } = req.body as { role: 'user' | 'operator' | 'admin' };
  const user = await User.findByIdAndUpdate(
    id,
    { $set: { role } },
    { new: true, runValidators: true },
  );
  if (!user) throw new AppError('User not found', 404);

  res.status(200).json({ role: user.role, user: user.toJSON() });
});

export const getAdminTransactions = asyncHandler(async (_req, res) => {
  const transactions = await Transaction.find().sort({ createdAt: -1 }).lean();
  res.status(200).json({ transactions });
});
