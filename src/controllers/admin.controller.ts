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
  res.setHeader('Cache-Control', 'private, no-store');
  res.status(200).json({ doctors });
});

export const verifyDoctor = asyncHandler(async (req, res) => {
  const id = String(req.params.id);
  if (!Types.ObjectId.isValid(id)) {
    throw new AppError('Invalid doctor ID', 400, 'INVALID_ID');
  }

  const { verificationStatus, rejectionReason } = req.body as {
    verificationStatus: 'pending' | 'verified' | 'rejected' | 'suspended';
    rejectionReason?: string;
  };

  const existingDoctor = await Doctor.findById(id);
  if (!existingDoctor) throw new AppError('Doctor not found', 404);

  const owner = await User.findById(existingDoctor.userId);
  if (verificationStatus === 'verified') {
    if (!owner) {
      throw new AppError('Associated user account not found.', 404, 'USER_NOT_FOUND');
    }
    if (!owner.isActive) {
      throw new AppError(
        'Cannot verify a banned user account. Unban the user in Users & Access first.',
        409,
        'ACCOUNT_BANNED',
      );
    }
    if (owner.role === 'admin') {
      throw new AppError(
        'Admin accounts cannot be verified as public doctors. Use a separate doctor (operator) account.',
        400,
        'ADMIN_CANNOT_BE_DOCTOR',
      );
    }
    if (owner.role === 'user') {
      owner.role = 'operator';
      await owner.save();
    }
  }

  existingDoctor.verificationStatus = verificationStatus;
  existingDoctor.isVerified = verificationStatus === 'verified';
  if (verificationStatus === 'rejected') {
    existingDoctor.rejectionReason = rejectionReason?.trim() || undefined;
  } else {
    existingDoctor.rejectionReason = undefined;
  }
  await existingDoctor.save();

  res.status(200).json({
    verificationStatus: existingDoctor.verificationStatus,
    isVerified: existingDoctor.isVerified,
    doctor: existingDoctor,
  });
});

export const getAdminUsers = asyncHandler(async (_req, res) => {
  const users = await User.find()
    .select('-passwordHash')
    .sort({ createdAt: -1 })
    .lean();
  res.setHeader('Cache-Control', 'private, no-store');
  res.status(200).json({ users });
});

export const updateUserRole = asyncHandler(async (req, res) => {
  const id = String(req.params.id);
  if (!Types.ObjectId.isValid(id)) {
    throw new AppError('Invalid user ID', 400, 'INVALID_ID');
  }

  const { role } = req.body as { role: 'user' | 'operator' | 'admin' };
  if (id === req.user!.userId && role !== 'admin') {
    throw new AppError(
      'You cannot remove your own admin privileges.',
      400,
      'CANNOT_DEMOTE_SELF',
    );
  }

  const existingUser = await User.findById(id);
  if (!existingUser) throw new AppError('User not found', 404);

  if (role === 'admin' && !existingUser.isActive) {
    throw new AppError(
      'Cannot grant admin privileges to a banned user account.',
      400,
      'ACCOUNT_BANNED',
    );
  }

  existingUser.role = role;
  await existingUser.save();

  // Moving a specialist to patient or admin suspends any public doctor listing immediately
  if (role !== 'operator') {
    await Doctor.findOneAndUpdate(
      { userId: existingUser._id },
      { $set: { verificationStatus: 'suspended', isVerified: false } },
    );
  }

  res.status(200).json({ role: existingUser.role, user: existingUser.toJSON() });
});

export const updateUserStatus = asyncHandler(async (req, res) => {
  const id = String(req.params.id);
  if (!Types.ObjectId.isValid(id)) {
    throw new AppError('Invalid user ID', 400, 'INVALID_ID');
  }

  if (id === req.user!.userId) {
    throw new AppError(
      'You cannot ban your own admin account.',
      400,
      'CANNOT_BAN_SELF',
    );
  }

  const { isActive } = req.body as { isActive: boolean };
  const user = await User.findByIdAndUpdate(
    id,
    { $set: { isActive } },
    { new: true, runValidators: true },
  );
  if (!user) throw new AppError('User not found', 404);

  let doctorSuspended = false;
  if (!isActive && user.role === 'operator') {
    await Doctor.findOneAndUpdate(
      { userId: user._id },
      { $set: { verificationStatus: 'suspended', isVerified: false } },
    );
  } else if (isActive && user.role === 'operator') {
    const doc = await Doctor.findOne({ userId: user._id })
      .select('verificationStatus')
      .lean();
    doctorSuspended = doc?.verificationStatus === 'suspended';
  }

  res.status(200).json({
    isActive: user.isActive,
    user: user.toJSON(),
    message: isActive
      ? doctorSuspended
        ? `${user.name} has been unbanned. Reactivate their listing in Doctor Verification if approved.`
        : `${user.name} has been unbanned.`
      : `${user.name} has been banned.`,
  });
});

export const getAdminTransactions = asyncHandler(async (_req, res) => {
  const transactions = await Transaction.find().sort({ createdAt: -1 }).lean();
  res.status(200).json({ transactions });
});
