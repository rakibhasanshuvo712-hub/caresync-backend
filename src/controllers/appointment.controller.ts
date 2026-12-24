import crypto from 'crypto';
import { Types } from 'mongoose';
import { Appointment } from '../models/Appointment';
import { Doctor } from '../models/Doctor';
import { TimeSlot } from '../models/TimeSlot';
import { User } from '../models/User';
import { releaseExpiredReservedSlots } from '../services/payment.service';
import { AppError } from '../utils/AppError';
import { asyncHandler } from '../utils/asyncHandler';
import { streamConsultationInvoicePdf } from '../utils/invoicePdf';

/**
 * Challenge 2: Slot Collision & Double-Booking Prevention
 * POST /api/appointments
 */
export const createAppointment = asyncHandler(async (req, res) => {
  const { doctorId, slotId, symptoms = '', medicalHistory = '' } = req.body as {
    doctorId: string;
    slotId: string;
    symptoms?: string;
    medicalHistory?: string;
  };

  if (!Types.ObjectId.isValid(doctorId) || !Types.ObjectId.isValid(slotId)) {
    throw new AppError('Invalid doctorId or slotId', 400, 'INVALID_ID');
  }

  await releaseExpiredReservedSlots();

  const [patient, doctor, slot] = await Promise.all([
    User.findById(req.user!.userId).lean(),
    Doctor.findById(doctorId).lean(),
    TimeSlot.findById(slotId),
  ]);

  if (!patient) throw new AppError('Patient account not found', 404);
  if (!doctor) throw new AppError('Doctor not found', 404);
  if (!slot) throw new AppError('Time slot not found', 404);

  if (!doctor.isVerified || doctor.verificationStatus !== 'verified') {
    throw new AppError(
      'This specialist is not currently verified or accepting bookings.',
      403,
      'DOCTOR_NOT_VERIFIED',
    );
  }

  if (doctor.userId.toString() === req.user!.userId) {
    throw new AppError(
      'You cannot book an appointment with yourself.',
      400,
      'CANNOT_BOOK_SELF',
    );
  }

  const doctorAccount = await User.findById(doctor.userId)
    .select('role isActive')
    .lean();
  if (
    !doctorAccount ||
    !doctorAccount.isActive ||
    doctorAccount.role !== 'operator'
  ) {
    throw new AppError(
      'This specialist is temporarily unavailable for booking.',
      403,
      'DOCTOR_UNAVAILABLE',
    );
  }

  if (slot.doctorId.toString() !== doctor._id.toString()) {
    throw new AppError('Slot does not belong to the specified doctor.', 400);
  }

  // Explicit collision check: doctor/date/startTime not already Confirmed or Reserved
  const collision = await Appointment.findOne({
    doctorId: doctor._id,
    date: slot.date,
    startTime: slot.startTime,
    status: { $in: ['Confirmed', 'In-Progress', 'Completed'] },
  });

  if (collision) {
    throw new AppError(
      'This consultation slot is already booked with a Confirmed status.',
      409,
      'SLOT_COLLISION',
    );
  }

  // Atomic slot reservation prevents race-condition double booking
  const reservedSlot = await TimeSlot.findOneAndUpdate(
    { _id: slot._id, status: 'Available' },
    { $set: { status: 'Reserved', reservedAt: new Date() } },
    { new: true },
  );

  if (!reservedSlot) {
    throw new AppError(
      'This slot is already reserved or booked. Please choose another time.',
      409,
      'SLOT_UNAVAILABLE',
    );
  }

  const bookingReference = `CS-${new Date().getFullYear()}-${crypto
    .randomBytes(3)
    .toString('hex')
    .toUpperCase()}`;

  const appointment = await Appointment.create({
    bookingReference,
    patientId: patient._id,
    patientName: patient.name,
    patientEmail: patient.email,
    patientPhone: patient.phone || '',
    doctorId: doctor._id,
    doctorUserId: doctor.userId,
    doctorName: doctor.name,
    doctorSpecialty: doctor.specialty,
    doctorRegistrationNumber: doctor.registrationNumber,
    clinicAffiliation: doctor.clinicName,
    department: doctor.department,
    slotId: reservedSlot._id,
    date: reservedSlot.date,
    startTime: reservedSlot.startTime,
    endTime: reservedSlot.endTime,
    mode: reservedSlot.mode,
    fee: reservedSlot.consultationFee,
    symptoms,
    medicalHistory,
    status: 'Pending',
    attendance: 'Pending',
    paymentStatus: 'Unpaid',
  });

  await TimeSlot.findByIdAndUpdate(reservedSlot._id, {
    $set: { appointmentId: appointment._id },
  });

  res.status(201).json({ appointment });
});

export const getMyAppointments = asyncHandler(async (req, res) => {
  const appointments = await Appointment.find({ patientId: req.user!.userId })
    .sort({ date: -1, startTime: -1 })
    .lean();
  res.status(200).json({ appointments });
});

export const getOperatorAppointments = asyncHandler(async (req, res) => {
  const filter =
    req.user!.role === 'admin' ? {} : { doctorUserId: req.user!.userId };
  const appointments = await Appointment.find(filter)
    .sort({ date: 1, startTime: 1 })
    .lean();
  res.status(200).json({ appointments });
});

export const getAppointmentById = asyncHandler(async (req, res) => {
  const id = String(req.params.id);
  if (!Types.ObjectId.isValid(id)) {
    throw new AppError('Invalid appointment ID', 400, 'INVALID_ID');
  }

  const appointment = await Appointment.findById(id).lean();
  if (!appointment) throw new AppError('Appointment not found', 404);

  const isAllowed =
    appointment.patientId.toString() === req.user!.userId ||
    appointment.doctorUserId.toString() === req.user!.userId ||
    req.user!.role === 'admin';

  if (!isAllowed) {
    throw new AppError('Not authorized to view this appointment.', 403, 'FORBIDDEN');
  }

  res.status(200).json({ appointment });
});

export const cancelAppointment = asyncHandler(async (req, res) => {
  const id = String(req.params.id);
  if (!Types.ObjectId.isValid(id)) {
    throw new AppError('Invalid appointment ID', 400, 'INVALID_ID');
  }

  const appointment = await Appointment.findById(id);
  if (!appointment) throw new AppError('Appointment not found', 404);

  if (
    req.user!.role !== 'admin' &&
    appointment.patientId.toString() !== req.user!.userId
  ) {
    throw new AppError('Not authorized to cancel this appointment.', 403, 'FORBIDDEN');
  }

  if (appointment.status !== 'Pending') {
    throw new AppError(
      'Only Pending appointments can be cancelled.',
      409,
      'CANNOT_CANCEL',
    );
  }

  appointment.status = 'Cancelled';
  await appointment.save();

  await TimeSlot.findByIdAndUpdate(appointment.slotId, {
    $set: { status: 'Available', reservedAt: null, appointmentId: null },
  });

  res.status(200).json({ appointment });
});

export const updateAppointmentStatus = asyncHandler(async (req, res) => {
  const id = String(req.params.id);
  if (!Types.ObjectId.isValid(id)) {
    throw new AppError('Invalid appointment ID', 400, 'INVALID_ID');
  }

  const appointment = await Appointment.findById(id);
  if (!appointment) throw new AppError('Appointment not found', 404);

  if (
    req.user!.role !== 'admin' &&
    appointment.doctorUserId.toString() !== req.user!.userId
  ) {
    throw new AppError('Not authorized to update this appointment.', 403, 'FORBIDDEN');
  }

  const { status, attendance } = req.body as {
    status?: 'Pending' | 'Confirmed' | 'In-Progress' | 'Completed' | 'Cancelled';
    attendance?: 'Pending' | 'Present' | 'No-Show';
  };

  if (status && req.user!.role !== 'admin') {
    if (appointment.status === 'Cancelled' && status !== 'Cancelled') {
      throw new AppError(
        'Cancelled appointments cannot be reopened.',
        409,
        'INVALID_STATUS_TRANSITION',
      );
    }
    if (
      appointment.status === 'Completed' &&
      status !== 'Completed'
    ) {
      throw new AppError(
        'Completed appointments cannot be reverted.',
        409,
        'INVALID_STATUS_TRANSITION',
      );
    }
  }

  if (status) appointment.status = status;
  if (attendance) appointment.attendance = attendance;
  await appointment.save();

  if (status === 'Cancelled') {
    await TimeSlot.findByIdAndUpdate(appointment.slotId, {
      $set: { status: 'Available', reservedAt: null, appointmentId: null },
    });
  }

  res.status(200).json({ appointment });
});

export const updateAppointmentNotes = asyncHandler(async (req, res) => {
  const id = String(req.params.id);
  if (!Types.ObjectId.isValid(id)) {
    throw new AppError('Invalid appointment ID', 400, 'INVALID_ID');
  }

  const appointment = await Appointment.findById(id);
  if (!appointment) throw new AppError('Appointment not found', 404);

  if (
    req.user!.role !== 'admin' &&
    appointment.doctorUserId.toString() !== req.user!.userId
  ) {
    throw new AppError(
      'Not authorized to add notes to this appointment.',
      403,
      'FORBIDDEN',
    );
  }

  const { consultationNotes, prescription } = req.body as {
    consultationNotes?: string;
    prescription?: Array<{
      medicine: string;
      dosage: string;
      frequency: string;
      duration: string;
      notes?: string;
    }>;
  };

  if (consultationNotes !== undefined) {
    appointment.consultationNotes = consultationNotes;
  }
  if (prescription !== undefined) {
    appointment.prescription = prescription;
  }
  await appointment.save();

  res.status(200).json({ appointment });
});

export const downloadInvoice = asyncHandler(async (req, res) => {
  const id = String(req.params.id);
  if (!Types.ObjectId.isValid(id)) {
    throw new AppError('Invalid appointment ID', 400, 'INVALID_ID');
  }

  const appointment = await Appointment.findById(id);
  if (!appointment) throw new AppError('Appointment not found', 404);

  const isAllowed =
    appointment.patientId.toString() === req.user!.userId ||
    appointment.doctorUserId.toString() === req.user!.userId ||
    req.user!.role === 'admin';

  if (!isAllowed) {
    throw new AppError('Not authorized to download this invoice.', 403, 'FORBIDDEN');
  }

  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader(
    'Content-Disposition',
    `attachment; filename="CareSync-Invoice-${appointment.bookingReference}.pdf"`,
  );
  streamConsultationInvoicePdf(appointment, res);
});
