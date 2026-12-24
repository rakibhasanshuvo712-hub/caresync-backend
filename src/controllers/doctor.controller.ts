import { User } from '../models/User';
import { type FilterQuery, Types } from 'mongoose';
import { Doctor, type IDoctor } from '../models/Doctor';
import { AppError } from '../utils/AppError';
import { asyncHandler } from '../utils/asyncHandler';

const escapeRegex = (val: string) =>
  val.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Challenge 4: Compound Query, Pagination & Filtering
 * GET /api/doctors?search=&department=&location=&minFee=&maxFee=&sort=rating_desc|fee_asc|fee_desc|experience_desc&page=1&limit=9&verifiedOnly=true
 */
export const listDoctors = asyncHandler(async (req, res) => {
  const {
    search,
    department,
    location,
    minFee,
    maxFee,
    sort = 'rating_desc',
    page = '1',
    limit = '9',
    verifiedOnly = 'true',
  } = req.query as Record<string, string | undefined>;

  const nonOperatorUserIds = await User.find({
    $or: [{ role: { $ne: 'operator' } }, { isActive: false }],
  }).distinct('_id');

  const filter: FilterQuery<IDoctor> = {
    isVerified: true,
    verificationStatus: 'verified',
    userId: { $nin: nonOperatorUserIds },
  };

  void verifiedOnly;

  if (department && department.toLowerCase() !== 'all') {
    filter.department = {
      $regex: `^${escapeRegex(department.trim())}$`,
      $options: 'i',
    };
  }

  if (location && location.trim()) {
    filter.location = { $regex: escapeRegex(location.trim()), $options: 'i' };
  }

  if (minFee !== undefined || maxFee !== undefined) {
    const feeQuery: Record<string, number> = {};
    if (minFee !== undefined && minFee !== '') {
      const n = Number(minFee);
      if (!Number.isNaN(n)) feeQuery.$gte = n;
    }
    if (maxFee !== undefined && maxFee !== '') {
      const n = Number(maxFee);
      if (!Number.isNaN(n)) feeQuery.$lte = n;
    }
    if (Object.keys(feeQuery).length > 0) {
      filter.consultationFee = feeQuery;
    }
  }

  if (search && search.trim()) {
    const regex = new RegExp(escapeRegex(search.trim()), 'i');
    filter.$or = [
      { name: regex },
      { department: regex },
      { specialty: regex },
      { clinicName: regex },
      { location: regex },
      { bio: regex },
    ];
  }

  const sortMap: Record<string, Record<string, 1 | -1>> = {
    rating_desc: { rating: -1, reviewCount: -1 },
    fee_asc: { consultationFee: 1 },
    fee_desc: { consultationFee: -1 },
    experience_desc: { experienceYears: -1 },
  };
  const sortObj = sortMap[sort] || sortMap.rating_desc;

  const pageNum = Math.max(1, parseInt(page, 10) || 1);
  const limitNum = Math.min(50, Math.max(1, parseInt(limit, 10) || 9));
  const skip = (pageNum - 1) * limitNum;

  const [items, total] = await Promise.all([
    Doctor.find(filter)
      .select('-email -licenseDocumentUrl -rejectionReason')
      .sort(sortObj)
      .skip(skip)
      .limit(limitNum)
      .lean(),
    Doctor.countDocuments(filter),
  ]);

  res.setHeader(
    'Cache-Control',
    'public, s-maxage=60, stale-while-revalidate=300',
  );
  res.status(200).json({
    items,
    total,
    page: pageNum,
    limit: limitNum,
    totalPages: Math.ceil(total / limitNum),
  });
});

export const getDoctorById = asyncHandler(async (req, res) => {
  const id = String(req.params.id);
  if (!Types.ObjectId.isValid(id)) {
    throw new AppError('Invalid doctor ID', 400, 'INVALID_ID');
  }

  const doctor = await Doctor.findById(id).lean();
  if (!doctor) {
    throw new AppError('Doctor not found', 404, 'NOT_FOUND');
  }

  const isAdmin = req.user?.role === 'admin';
  const isOwner = req.user?.userId === doctor.userId.toString();
  const owner = await User.findById(doctor.userId)
    .select('role isActive')
    .lean();
  const isPubliclyVisible =
    doctor.isVerified &&
    doctor.verificationStatus === 'verified' &&
    owner?.role === 'operator' &&
    owner?.isActive === true;

  if (!isPubliclyVisible && !isAdmin && !isOwner) {
    throw new AppError('Doctor not found', 404, 'NOT_FOUND');
  }

  if (isAdmin || isOwner) {
    res.setHeader('Cache-Control', 'private, no-store');
    res.status(200).json({ doctor });
    return;
  }

  const { email: _email, licenseDocumentUrl: _license, rejectionReason: _reason, ...publicDoctor } = doctor;
  void _email;
  void _license;
  void _reason;

  res.setHeader(
    'Cache-Control',
    'private, no-store',
  );
  res.status(200).json({ doctor: publicDoctor });
});

export const getMyDoctorProfile = asyncHandler(async (req, res) => {
  const doctor = await Doctor.findOne({ userId: req.user!.userId }).lean();
  res.setHeader('Cache-Control', 'private, no-store');
  res.status(200).json({ doctor: doctor || null });
});

export const upsertMyDoctorApplication = asyncHandler(async (req, res) => {
  const {
    name,
    department,
    specialty,
    qualifications,
    registrationNumber,
    experienceYears,
    clinicName,
    location,
    consultationFee,
    bio,
    licenseDocumentUrl,
    consultationModes,
  } = req.body as {
    name?: string;
    department: string;
    specialty: string;
    qualifications?: string[] | string;
    registrationNumber: string;
    experienceYears: number;
    clinicName: string;
    location: string;
    consultationFee: number;
    bio?: string;
    licenseDocumentUrl?: string;
    consultationModes?: ('In-Person' | 'Online')[];
  };

  const user = await User.findById(req.user!.userId);
  if (!user) {
    throw new AppError('User account not found', 404, 'NOT_FOUND');
  }
  if (user.role !== 'operator') {
    throw new AppError(
      'Only specialist (operator) accounts can submit or edit a doctor profile.',
      403,
      'FORBIDDEN',
    );
  }

  const parsedQuals = Array.isArray(qualifications)
    ? qualifications.map((q) => q.trim()).filter(Boolean)
    : typeof qualifications === 'string'
      ? qualifications
          .split(',')
          .map((q) => q.trim())
          .filter(Boolean)
      : ['MBBS'];

  const safeModes: ('In-Person' | 'Online')[] =
    Array.isArray(consultationModes) && consultationModes.length > 0
      ? consultationModes
      : ['In-Person', 'Online'];

  const cleanRegNo = registrationNumber.trim();
  if (cleanRegNo.toUpperCase().startsWith('PENDING-')) {
    throw new AppError(
      'Please enter your actual BMDC / medical registration number.',
      400,
      'INVALID_REGISTRATION_NUMBER',
    );
  }

  let doctor = await Doctor.findOne({ userId: req.user!.userId });
  let statusMessage = 'Doctor application submitted for admin review.';

  if (!doctor) {
    doctor = await Doctor.create({
      userId: user._id,
      name: (name || user.name).trim(),
      email: user.email,
      avatar: user.avatar,
      department: department.trim(),
      specialty: specialty.trim(),
      qualifications: parsedQuals.length > 0 ? parsedQuals : ['MBBS'],
      registrationNumber: cleanRegNo,
      experienceYears: Number(experienceYears) || 1,
      clinicName: clinicName.trim(),
      location: location.trim(),
      consultationFee: Number(consultationFee) || 800,
      bio: (bio || '').trim(),
      licenseDocumentUrl: (licenseDocumentUrl || '').trim(),
      consultationModes: safeModes,
      isVerified: false,
      verificationStatus: 'pending',
    });
  } else {
    if (doctor.verificationStatus === 'suspended' && req.user!.role !== 'admin') {
      throw new AppError(
        'Your specialist profile is currently suspended. Please contact CareSync support.',
        403,
        'DOCTOR_SUSPENDED',
      );
    }

    const wasRejected = doctor.verificationStatus === 'rejected';
    const wasDraft = doctor.registrationNumber.toUpperCase().startsWith('PENDING-');
    const regChanged =
      doctor.verificationStatus === 'verified' &&
      doctor.registrationNumber.trim().toLowerCase() !== cleanRegNo.toLowerCase();

    doctor.name = (name || doctor.name || user.name).trim();
    doctor.department = department.trim();
    doctor.specialty = specialty.trim();
    doctor.qualifications = parsedQuals.length > 0 ? parsedQuals : ['MBBS'];
    doctor.registrationNumber = cleanRegNo;
    doctor.experienceYears = Number(experienceYears) || 1;
    doctor.clinicName = clinicName.trim();
    doctor.location = location.trim();
    doctor.consultationFee = Number(consultationFee) || 800;
    doctor.bio = (bio || '').trim();
    if (licenseDocumentUrl !== undefined) {
      doctor.licenseDocumentUrl = licenseDocumentUrl.trim();
    }
    doctor.consultationModes = safeModes;

    if (wasRejected || wasDraft || regChanged) {
      doctor.verificationStatus = 'pending';
      doctor.isVerified = false;
      doctor.rejectionReason = undefined;
      if (regChanged) {
        statusMessage =
          'Registration number changed. Your profile has been sent back for admin re-verification.';
      } else if (wasRejected) {
        statusMessage = 'Application re-submitted for admin review.';
      }
    } else if (doctor.verificationStatus === 'verified') {
      statusMessage = 'Doctor profile updated successfully.';
    }

    await doctor.save();
  }

  user.name = doctor.name;
  user.clinicAffiliation = doctor.clinicName;
  user.location = doctor.location;
  if (doctor.bio) user.bio = doctor.bio;
  await user.save();

  res.status(200).json({
    doctor,
    message: statusMessage,
  });
});
