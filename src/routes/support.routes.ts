import { Router } from 'express';
import { z } from 'zod';
import { createSupportTicket } from '../controllers/misc.controller';
import { validateBody } from '../middleware/validate';

const router = Router();

const ticketSchema = z.object({
  name: z.string().trim().min(2).max(120),
  email: z.string().trim().email().toLowerCase(),
  subject: z.string().trim().min(3).max(200),
  message: z.string().trim().min(10).max(3000),
});

router.post('/tickets', validateBody(ticketSchema), createSupportTicket);

export const supportRoutes = router;
