import { Router } from 'express';
import { z } from 'zod';
import {
  cancelAppointment,
  createAppointment,
  downloadInvoice,
  getAppointmentById,
  getMyAppointments,
  getOperatorAppointments,
  updateAppointmentNotes,
  updateAppointmentStatus,
} from '../controllers/appointment.controller';
import { authenticate, authorize } from '../middleware/auth';
import { validateBody } from '../middleware/validate';

const router = Router();

const createAppointmentSchema = z.object({
  doctorId: z.string().min(1),
  slotId: z.string().min(1),
  symptoms: z.string().trim().max(2000).optional(),
  medicalHistory: z.string().trim().max(2000).optional(),
});

const statusSchema = z.object({
  status: z
    .enum(['Pending', 'Confirmed', 'In-Progress', 'Completed', 'Cancelled'])
    .optional(),
  attendance: z.enum(['Pending', 'Present', 'No-Show']).optional(),
});

const notesSchema = z.object({
  consultationNotes: z.string().trim().max(4000).optional(),
  prescription: z
    .array(
      z.object({
        medicine: z.string().trim().min(1),
        dosage: z.string().trim().min(1),
        frequency: z.string().trim().min(1),
        duration: z.string().trim().min(1),
        notes: z.string().trim().optional(),
      }),
    )
    .optional(),
});

router.use(authenticate);

router.post('/', validateBody(createAppointmentSchema), createAppointment);
router.get('/my', getMyAppointments);
router.get('/operator', authorize('operator', 'admin'), getOperatorAppointments);
router.get('/:id', getAppointmentById);
router.get('/:id/invoice', downloadInvoice);
router.patch('/:id/cancel', cancelAppointment);
router.patch(
  '/:id/status',
  authorize('operator', 'admin'),
  validateBody(statusSchema),
  updateAppointmentStatus,
);
router.patch(
  '/:id/notes',
  authorize('operator', 'admin'),
  validateBody(notesSchema),
  updateAppointmentNotes,
);

export const appointmentRoutes = router;
