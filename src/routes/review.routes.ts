import { Router } from 'express';
import { Types } from 'mongoose';
import { z } from 'zod';
import { authenticate, authorize } from '../middleware/auth';
import { validateBody } from '../middleware/validate';
import { Appointment } from '../models/Appointment';
import { Doctor } from '../models/Doctor';
import { Review } from '../models/Review';
import { AppError } from '../utils/AppError';
import { asyncHandler } from '../utils/asyncHandler';

const router = Router();

const createReviewSchema = z.object({
  appointmentId: z.string().min(1),
  rating: z.coerce.number().int().min(1).max(5),
  comment: z.string().trim().min(5).max(1000),
});

router.get(
  '/testimonials',
  asyncHandler(async (_req, res) => {
    const testimonials = await Review.find({ rating: { $gte: 4 } })
      .populate('patientId', 'name avatar')
      .populate('doctorId', 'name department specialty')
      .sort({ isFeatured: -1, rating: -1, createdAt: -1 })
      .limit(10)
      .lean();
    res.status(200).json({ testimonials });
  }),
);

router.get(
  '/doctor/:doctorId',
  asyncHandler(async (req, res) => {
    const doctorId = String(req.params.doctorId);
    if (!Types.ObjectId.isValid(doctorId)) {
      throw new AppError('Invalid doctor ID', 400, 'INVALID_ID');
    }
    const reviews = await Review.find({ doctorId })
      .populate('patientId', 'name avatar')
      .sort({ createdAt: -1 })
      .lean();
    res.status(200).json({ reviews });
  }),
);

router.post(
  '/',
  authenticate,
  authorize('user'),
  validateBody(createReviewSchema),
  asyncHandler(async (req, res) => {
    const { appointmentId, rating, comment } = req.body as z.infer<
      typeof createReviewSchema
    >;
    if (!Types.ObjectId.isValid(appointmentId)) {
      throw new AppError('Invalid appointment ID', 400, 'INVALID_ID');
    }

    const appointment = await Appointment.findById(appointmentId);
    if (!appointment) throw new AppError('Appointment not found', 404);
    if (appointment.patientId.toString() !== req.user!.userId) {
      throw new AppError('Not authorized to review this appointment.', 403);
    }
    if (appointment.status !== 'Completed') {
      throw new AppError('Only completed appointments can be reviewed.', 400);
    }

    const existing = await Review.findOne({ appointmentId });
    if (existing) {
      throw new AppError('Review already submitted for this appointment.', 409);
    }

    const review = await Review.create({
      appointmentId: appointment._id,
      patientId: req.user!.userId,
      doctorId: appointment.doctorId,
      rating,
      comment,
    });

    const stats = await Review.aggregate([
      { $match: { doctorId: appointment.doctorId } },
      {
        $group: {
          _id: '$doctorId',
          avgRating: { $avg: '$rating' },
          reviewCount: { $sum: 1 },
        },
      },
    ]);

    if (stats.length > 0) {
      await Doctor.findByIdAndUpdate(appointment.doctorId, {
        $set: {
          rating: Math.round(stats[0].avgRating * 10) / 10,
          reviewCount: stats[0].reviewCount,
        },
      });
    }

    res.status(201).json({ review });
  }),
);

export const reviewRoutes = router;
