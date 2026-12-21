import { Router } from 'express';
import { z } from 'zod';
import {
  createSlot,
  deleteSlot,
  getMySlots,
  listSlots,
} from '../controllers/slot.controller';
import { authenticate, authorize } from '../middleware/auth';
import { validateBody } from '../middleware/validate';

const router = Router();

const timeRegex = /^([01]\d|2[0-3]):[0-5]\d$/;

const createSlotSchema = z
  .object({
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be YYYY-MM-DD'),
    startTime: z.string().regex(timeRegex, 'Start time must be HH:mm'),
    endTime: z.string().regex(timeRegex, 'End time must be HH:mm'),
    consultationFee: z.coerce.number().min(0),
    mode: z.enum(['In-Person', 'Online']),
    doctorId: z.string().optional(),
  })
  .refine((d) => d.startTime < d.endTime, {
    message: 'End time must be after start time',
    path: ['endTime'],
  });

router.get('/', listSlots);
router.get('/my', authenticate, authorize('operator', 'admin'), getMySlots);
router.post(
  '/',
  authenticate,
  authorize('operator', 'admin'),
  validateBody(createSlotSchema),
  createSlot,
);
router.delete('/:id', authenticate, authorize('operator', 'admin'), deleteSlot);

export const slotRoutes = router;
