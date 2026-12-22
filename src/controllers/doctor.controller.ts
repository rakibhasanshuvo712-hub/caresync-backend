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

  const filter: FilterQuery<IDoctor> = {
    verificationStatus: { $ne: 'suspended' },
  };

  if (verifiedOnly !== 'false') {
    filter.isVerified = true;
    filter.verificationStatus = 'verified';
  }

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
    Doctor.find(filter).sort(sortObj).skip(skip).limit(limitNum).lean(),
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

  res.setHeader(
    'Cache-Control',
    'public, s-maxage=60, stale-while-revalidate=300',
  );
  res.status(200).json({ doctor });
});

export const getMyDoctorProfile = asyncHandler(async (req, res) => {
  const doctor = await Doctor.findOne({ userId: req.user!.userId }).lean();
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

  let doctor = await Doctor.findOne({ userId: req.user!.userId });

  if (!doctor) {
    doctor = await Doctor.create({
      userId: user._id,
      name: (name || user.name).trim(),
      email: user.email,
      avatar: user.avatar,
      department: department.trim(),
      specialty: specialty.trim(),
      qualifications: parsedQuals.length > 0 ? parsedQuals : ['MBBS'],
      registrationNumber: registrationNumber.trim(),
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
    doctor.name = (name || doctor.name || user.name).trim();
    doctor.department = department.trim();
    doctor.specialty = specialty.trim();
    doctor.qualifications = parsedQuals.length > 0 ? parsedQuals : ['MBBS'];
    doctor.registrationNumber = registrationNumber.trim();
    doctor.experienceYears = Number(experienceYears) || 1;
    doctor.clinicName = clinicName.trim();
    doctor.location = location.trim();
    doctor.consultationFee = Number(consultationFee) || 800;
    doctor.bio = (bio || '').trim();
    if (licenseDocumentUrl !== undefined) {
      doctor.licenseDocumentUrl = licenseDocumentUrl.trim();
    }
    doctor.consultationModes = safeModes;

    // If previously rejected, re-submitting puts application back into pending review
    if (doctor.verificationStatus === 'rejected') {
      doctor.verificationStatus = 'pending';
      doctor.isVerified = false;
    }

    await doctor.save();
  }

  res.status(200).json({
    doctor,
    message:
      doctor.verificationStatus === 'verified'
        ? 'Doctor profile updated successfully.'
        : 'Doctor application submitted for admin review.',
  });
});
