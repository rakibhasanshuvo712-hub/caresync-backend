import { Router } from 'express';
import { z } from 'zod';
import {
  getDoctorById,
  getMyDoctorProfile,
  listDoctors,
  upsertMyDoctorApplication,
} from '../controllers/doctor.controller';
import { authenticate, authorize } from '../middleware/auth';
import { validateBody } from '../middleware/validate';

const router = Router();

const applicationSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  department: z.string().trim().min(2).max(80),
  specialty: z.string().trim().min(2).max(120),
  qualifications: z.union([z.array(z.string()), z.string()]).optional(),
  registrationNumber: z.string().trim().min(3).max(80),
  experienceYears: z.coerce.number().min(0).max(80),
  clinicName: z.string().trim().min(2).max(160),
  location: z.string().trim().min(2).max(160),
  consultationFee: z.coerce.number().min(50).max(50000),
  bio: z.string().trim().max(1500).optional(),
  licenseDocumentUrl: z.string().trim().url().optional().or(z.literal('')),
  consultationModes: z.array(z.enum(['In-Person', 'Online'])).optional(),
});

router.get('/me', authenticate, authorize('operator', 'admin'), getMyDoctorProfile);
router.put(
  '/me',
  authenticate,
  authorize('operator', 'admin'),
  validateBody(applicationSchema),
  upsertMyDoctorApplication,
);

router.get('/', listDoctors);
router.get('/:id', getDoctorById);

export const doctorRoutes = router;
