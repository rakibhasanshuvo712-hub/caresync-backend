import { Router } from 'express';
import { z } from 'zod';
import {
  getSavedDoctors,
  toggleSavedDoctor,
  updateProfile,
} from '../controllers/user.controller';
import { authenticate } from '../middleware/auth';
import { validateBody } from '../middleware/validate';

const router = Router();

const safeAvatarUrl = z
  .string()
  .trim()
  .url()
  .refine(
    (val) => val.startsWith('https://') || val.startsWith('http://'),
    'Avatar URL must start with https:// or http://',
  );

const updateProfileSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  phone: z.string().trim().max(30).optional(),
  bio: z.string().trim().max(1000).optional(),
  avatar: safeAvatarUrl.optional().or(z.literal('')),
  clinicAffiliation: z.string().trim().max(160).optional(),
  location: z.string().trim().max(160).optional(),
});

router.use(authenticate);

router.patch('/profile', validateBody(updateProfileSchema), updateProfile);
router.get('/saved-doctors', getSavedDoctors);
router.patch('/saved-doctors/:doctorId', toggleSavedDoctor);

export const userRoutes = router;
