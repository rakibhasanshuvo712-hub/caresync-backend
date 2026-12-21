import { Router } from 'express';
import { z } from 'zod';
import { aiChat } from '../controllers/misc.controller';
import { aiLimiter } from '../middleware/rateLimiters';
import { validateBody } from '../middleware/validate';

const router = Router();

const chatSchema = z.object({
  message: z.string().trim().min(2).max(2000),
  history: z
    .array(
      z.object({
        role: z.enum(['user', 'assistant']),
        content: z.string().max(2000),
      }),
    )
    .max(12)
    .optional(),
});

router.post('/chat', aiLimiter, validateBody(chatSchema), aiChat);

export const aiRoutes = router;
