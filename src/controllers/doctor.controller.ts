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

  res.status(200).json({ doctor });
});
