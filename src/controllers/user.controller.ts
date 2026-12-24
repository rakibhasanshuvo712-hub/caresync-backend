import { Types } from 'mongoose';
import { Doctor } from '../models/Doctor';
import { User } from '../models/User';
import { AppError } from '../utils/AppError';
import { asyncHandler } from '../utils/asyncHandler';

export const updateProfile = asyncHandler(async (req, res) => {
  // Never allow editing email or role
  const { name, phone, bio, avatar, clinicAffiliation, location } = req.body as {
    name?: string;
    phone?: string;
    bio?: string;
    avatar?: string;
    clinicAffiliation?: string;
    location?: string;
  };

  const updates: Record<string, string> = {};
  if (name !== undefined) updates.name = name;
  if (phone !== undefined) updates.phone = phone;
  if (bio !== undefined) updates.bio = bio;
  if (avatar !== undefined) updates.avatar = avatar;
  if (clinicAffiliation !== undefined) updates.clinicAffiliation = clinicAffiliation;
  if (location !== undefined) updates.location = location;

  const user = await User.findByIdAndUpdate(
    req.user!.userId,
    { $set: updates },
    { new: true, runValidators: true },
  );
  if (!user) throw new AppError('User not found', 404, 'NOT_FOUND');

  if (user.role === 'operator') {
    const docSync: Record<string, string> = {};
    if (updates.name) docSync.name = updates.name;
    if (updates.avatar) docSync.avatar = updates.avatar;
    if (updates.clinicAffiliation) docSync.clinicName = updates.clinicAffiliation;
    if (updates.location) docSync.location = updates.location;
    if (updates.bio) docSync.bio = updates.bio;
    if (Object.keys(docSync).length > 0) {
      await Doctor.findOneAndUpdate({ userId: user._id }, { $set: docSync });
    }
  }

  res.status(200).json({ user: user.toJSON() });
});

export const getSavedDoctors = asyncHandler(async (req, res) => {
  const user = await User.findById(req.user!.userId).populate({
    path: 'savedDoctors',
    match: { isVerified: true, verificationStatus: 'verified' },
    select: '-email -licenseDocumentUrl -rejectionReason',
  });
  if (!user) throw new AppError('User not found', 404, 'NOT_FOUND');
  res.status(200).json({ doctors: user.savedDoctors });
});

export const toggleSavedDoctor = asyncHandler(async (req, res) => {
  const doctorId = String(req.params.doctorId);
  if (!Types.ObjectId.isValid(doctorId)) {
    throw new AppError('Invalid doctor ID', 400, 'INVALID_ID');
  }

  const user = await User.findById(req.user!.userId);
  if (!user) throw new AppError('User not found', 404, 'NOT_FOUND');

  const idx = user.savedDoctors.findIndex((id) => id.toString() === doctorId);
  let saved: boolean;
  if (idx >= 0) {
    user.savedDoctors.splice(idx, 1);
    saved = false;
  } else {
    const doctor = await Doctor.findById(doctorId)
      .select('isVerified verificationStatus')
      .lean();
    if (!doctor || !doctor.isVerified || doctor.verificationStatus !== 'verified') {
      throw new AppError('Doctor not found or not verified.', 404, 'NOT_FOUND');
    }
    user.savedDoctors.push(new Types.ObjectId(doctorId));
    saved = true;
  }
  await user.save();

  res.status(200).json({ savedDoctors: user.savedDoctors, saved });
});
