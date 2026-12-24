import { type FilterQuery, Types } from 'mongoose';
import { Doctor } from '../models/Doctor';
import { type ITimeSlot, TimeSlot } from '../models/TimeSlot';
import { User } from '../models/User';
import { releaseExpiredReservedSlots } from '../services/payment.service';
import { AppError } from '../utils/AppError';
import { asyncHandler } from '../utils/asyncHandler';

export const listSlots = asyncHandler(async (req, res) => {
  await releaseExpiredReservedSlots();

  const { doctorId, date, mode, status } = req.query as Record<
    string,
    string | undefined
  >;

  const filter: FilterQuery<ITimeSlot> = {};
  if (doctorId) {
    if (!Types.ObjectId.isValid(doctorId)) {
      throw new AppError('Invalid doctorId', 400, 'INVALID_ID');
    }
    const doctor = await Doctor.findById(doctorId)
      .select('userId isVerified verificationStatus')
      .lean();
    if (!doctor || !doctor.isVerified || doctor.verificationStatus !== 'verified') {
      res.status(200).json({ slots: [] });
      return;
    }
    const owner = await User.findById(doctor.userId)
      .select('role isActive')
      .lean();
    if (!owner || owner.role !== 'operator' || !owner.isActive) {
      res.status(200).json({ slots: [] });
      return;
    }
    filter.doctorId = new Types.ObjectId(doctorId);
  } else {
    const activeOperators = await User.find({
      role: 'operator',
      isActive: true,
    }).distinct('_id');
    const verifiedDoctors = await Doctor.find({
      isVerified: true,
      verificationStatus: 'verified',
      userId: { $in: activeOperators },
    })
      .select('_id')
      .lean();
    filter.doctorId = { $in: verifiedDoctors.map((d) => d._id) };
  }
  if (date) filter.date = date;
  if (mode && ['In-Person', 'Online'].includes(mode)) {
    filter.mode = mode as 'In-Person' | 'Online';
  }
  if (status && ['Available', 'Reserved', 'Booked', 'Blocked'].includes(status)) {
    filter.status = status as ITimeSlot['status'];
  }

  const slots = await TimeSlot.find(filter)
    .sort({ date: 1, startTime: 1 })
    .lean();

  res.status(200).json({ slots });
});

export const getMySlots = asyncHandler(async (req, res) => {
  await releaseExpiredReservedSlots();

  const filter: FilterQuery<ITimeSlot> =
    req.user!.role === 'admin'
      ? {}
      : { doctorUserId: new Types.ObjectId(req.user!.userId) };

  const slots = await TimeSlot.find(filter)
    .sort({ date: 1, startTime: 1 })
    .lean();

  res.setHeader('Cache-Control', 'private, no-store');
  res.status(200).json({ slots });
});

export const createSlot = asyncHandler(async (req, res) => {
  const { date, startTime, endTime, consultationFee, mode, doctorId } = req.body as {
    date: string;
    startTime: string;
    endTime: string;
    consultationFee: number;
    mode: 'In-Person' | 'Online';
    doctorId?: string;
  };

  let doctor =
    req.user!.role === 'admin'
      ? doctorId && Types.ObjectId.isValid(doctorId)
        ? await Doctor.findById(doctorId)
        : null
      : await Doctor.findOne({ userId: req.user!.userId });

  if (!doctor) {
    throw new AppError(
      req.user!.role === 'admin'
        ? 'Select a valid verified doctor account when creating slots as admin.'
        : 'Doctor profile not found for this account. Please submit your doctor application first.',
      404,
      'DOCTOR_NOT_FOUND',
    );
  }

  if (
    req.user!.role !== 'admin' &&
    (!doctor.isVerified || doctor.verificationStatus !== 'verified')
  ) {
    throw new AppError(
      'Your doctor application must be approved by an admin before publishing time slots.',
      403,
      'DOCTOR_NOT_VERIFIED',
    );
  }

  // Prevent overlapping slots for the same doctor and date
  const overlapping = await TimeSlot.findOne({
    doctorId: doctor._id,
    date,
    startTime: { $lt: endTime },
    endTime: { $gt: startTime },
  });

  if (overlapping) {
    throw new AppError(
      `Time slot overlaps with existing slot (${overlapping.startTime} - ${overlapping.endTime}) on ${date}.`,
      409,
      'SLOT_OVERLAP',
    );
  }

  // Automatically inject doctorId, doctorName, and clinicAffiliation from session
  const slot = await TimeSlot.create({
    doctorId: doctor._id,
    doctorUserId: doctor.userId,
    doctorName: doctor.name,
    clinicAffiliation: doctor.clinicName,
    date,
    startTime,
    endTime,
    consultationFee,
    mode,
    status: 'Available',
  });

  res.status(201).json({ slot });
});

export const deleteSlot = asyncHandler(async (req, res) => {
  const id = String(req.params.id);
  if (!Types.ObjectId.isValid(id)) {
    throw new AppError('Invalid slot ID', 400, 'INVALID_ID');
  }

  const slot = await TimeSlot.findById(id);
  if (!slot) throw new AppError('Time slot not found', 404, 'NOT_FOUND');

  if (
    req.user!.role !== 'admin' &&
    slot.doctorUserId.toString() !== req.user!.userId
  ) {
    throw new AppError('Not authorized to delete this slot.', 403, 'FORBIDDEN');
  }

  if (slot.status !== 'Available') {
    throw new AppError(
      'Only available slots can be deleted.',
      409,
      'SLOT_NOT_AVAILABLE',
    );
  }

  await slot.deleteOne();
  res.status(200).json({ success: true, message: 'Slot deleted successfully' });
});
