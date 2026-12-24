import { Types } from 'mongoose';
import { Appointment } from '../models/Appointment';
import { Doctor } from '../models/Doctor';
import { Review } from '../models/Review';
import { Transaction } from '../models/Transaction';
import { User } from '../models/User';

/**
 * Challenge 1: MongoDB Aggregation Pipeline
 * Uses $match, $group, and $project to compute operator analytics.
 */
export async function getOperatorAnalyticsData(
  role: 'operator' | 'admin',
  userId: string,
  doctorIdParam?: string,
) {
  let matchFilter: Record<string, unknown> = {};
  let reviewMatchFilter: Record<string, unknown> = {};
  let doctorRating = 4.8;

  if (role === 'operator') {
    const doctorUserId = new Types.ObjectId(userId);
    matchFilter = { doctorUserId };
    const doc = await Doctor.findOne({ userId: doctorUserId })
      .select('_id rating')
      .lean();
    if (doc) {
      doctorRating = doc.rating;
      reviewMatchFilter = { doctorId: doc._id };
    } else {
      reviewMatchFilter = { doctorId: { $in: [] } };
    }
  } else if (doctorIdParam && Types.ObjectId.isValid(doctorIdParam)) {
    const doctorObjId = new Types.ObjectId(doctorIdParam);
    matchFilter = { doctorId: doctorObjId };
    reviewMatchFilter = { doctorId: doctorObjId };
    const doc = await Doctor.findById(doctorObjId).select('rating').lean();
    if (doc) doctorRating = doc.rating;
  }

  const [summaryAgg, monthlyVolume, modeBreakdown, ratingAgg] = await Promise.all([
    Appointment.aggregate([
      { $match: matchFilter },
      {
        $group: {
          _id: null,
          totalAppointments: { $sum: 1 },
          completedAppointments: {
            $sum: { $cond: [{ $eq: ['$status', 'Completed'] }, 1, 0] },
          },
          cancelledAppointments: {
            $sum: { $cond: [{ $eq: ['$status', 'Cancelled'] }, 1, 0] },
          },
          totalRevenue: {
            $sum: {
              $cond: [{ $eq: ['$paymentStatus', 'Paid'] }, '$fee', 0],
            },
          },
          uniquePatientsSet: { $addToSet: '$patientId' },
        },
      },
      {
        $project: {
          _id: 0,
          totalAppointments: 1,
          completedAppointments: 1,
          cancelledAppointments: 1,
          totalRevenue: { $round: ['$totalRevenue', 2] },
          uniquePatients: { $size: '$uniquePatientsSet' },
        },
      },
    ]),
    Appointment.aggregate([
      { $match: matchFilter },
      {
        $group: {
          _id: { $substr: ['$date', 0, 7] },
          appointments: { $sum: 1 },
          revenue: {
            $sum: {
              $cond: [{ $eq: ['$paymentStatus', 'Paid'] }, '$fee', 0],
            },
          },
        },
      },
      {
        $project: {
          _id: 0,
          month: '$_id',
          appointments: 1,
          revenue: { $round: ['$revenue', 2] },
        },
      },
      { $sort: { month: 1 } },
    ]),
    Appointment.aggregate([
      { $match: matchFilter },
      {
        $group: {
          _id: '$mode',
          count: { $sum: 1 },
        },
      },
      {
        $project: {
          _id: 0,
          mode: '$_id',
          count: 1,
        },
      },
    ]),
    Review.aggregate([
      { $match: reviewMatchFilter },
      {
        $group: {
          _id: null,
          averageRating: { $avg: '$rating' },
        },
      },
      {
        $project: {
          _id: 0,
          averageRating: { $round: ['$averageRating', 2] },
        },
      },
    ]),
  ]);

  const summary = summaryAgg[0] || {
    totalAppointments: 0,
    completedAppointments: 0,
    cancelledAppointments: 0,
    totalRevenue: 0,
    uniquePatients: 0,
  };

  return {
    totalAppointments: summary.totalAppointments,
    completedAppointments: summary.completedAppointments,
    cancelledAppointments: summary.cancelledAppointments,
    totalRevenue: summary.totalRevenue,
    averageRating: ratingAgg[0]?.averageRating ?? doctorRating,
    uniquePatients: summary.uniquePatients,
    monthlyVolume,
    modeBreakdown,
  };
}

export async function getAdminAnalyticsData() {
  const [
    revenueAgg,
    totalUsers,
    totalDoctors,
    verifiedDoctors,
    pendingVerifications,
    activeAppointments,
    totalTransactions,
    monthlyRevenue,
    topSpecialties,
  ] = await Promise.all([
    Transaction.aggregate([
      { $match: { status: 'Paid' } },
      {
        $group: {
          _id: null,
          totalRevenue: { $sum: '$amount' },
        },
      },
      {
        $project: {
          _id: 0,
          totalRevenue: { $round: ['$totalRevenue', 2] },
        },
      },
    ]),
    User.countDocuments(),
    Doctor.countDocuments(),
    Doctor.countDocuments({ isVerified: true, verificationStatus: 'verified' }),
    Doctor.countDocuments({
      verificationStatus: 'pending',
      registrationNumber: { $not: /^PENDING-/i },
      userId: {
        $nin: await User.find({ role: { $ne: 'operator' } }).distinct('_id'),
      },
    }),
    Appointment.countDocuments({
      status: { $in: ['Pending', 'Confirmed', 'In-Progress'] },
    }),
    Transaction.countDocuments(),
    Transaction.aggregate([
      { $match: { status: 'Paid', paidAt: { $exists: true } } },
      {
        $group: {
          _id: { $dateToString: { format: '%Y-%m', date: '$paidAt' } },
          revenue: { $sum: '$amount' },
          transactions: { $sum: 1 },
        },
      },
      {
        $project: {
          _id: 0,
          month: '$_id',
          revenue: { $round: ['$revenue', 2] },
          transactions: 1,
          appointments: '$transactions',
        },
      },
      { $sort: { month: 1 } },
    ]),
    Appointment.aggregate([
      {
        $group: {
          _id: '$department',
          bookings: { $sum: 1 },
          revenue: {
            $sum: {
              $cond: [{ $eq: ['$paymentStatus', 'Paid'] }, '$fee', 0],
            },
          },
        },
      },
      {
        $project: {
          _id: 0,
          department: '$_id',
          bookings: 1,
          appointments: '$bookings',
          revenue: { $round: ['$revenue', 2] },
        },
      },
      { $sort: { bookings: -1 } },
      { $limit: 8 },
    ]),
  ]);

  return {
    totalRevenue: revenueAgg[0]?.totalRevenue ?? 0,
    totalUsers,
    totalDoctors,
    verifiedDoctors,
    pendingVerifications,
    activeAppointments,
    totalTransactions,
    monthlyRevenue,
    topSpecialties,
  };
}
