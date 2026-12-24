import { Router } from 'express';
import { z } from 'zod';
import { getMe, googleAuth, login, logout, register } from '../controllers/auth.controller';
import { authenticate } from '../middleware/auth';
import { validateBody } from '../middleware/validate';

const router = Router();

const passwordSchema = z
  .string()
  .min(6, 'Password must be at least 6 characters')
  .regex(/[A-Z]/, 'Password must contain at least one uppercase letter')
  .regex(/[a-z]/, 'Password must contain at least one lowercase letter');

const safeAvatarUrl = z
  .string()
  .trim()
  .url()
  .refine(
    (val) => val.startsWith('https://') || val.startsWith('http://'),
    'Avatar URL must start with https:// or http://',
  );

const registerSchema = z.object({
  name: z.string().trim().min(2).max(120),
  email: z.string().trim().email().toLowerCase(),
  password: passwordSchema,
  role: z.enum(['user', 'operator']).default('user'),
  avatar: safeAvatarUrl.optional().or(z.literal('')),
});

const loginSchema = z.object({
  email: z.string().trim().email().toLowerCase(),
  password: z.string().min(1, 'Password is required'),
});

const googleSchema = z.object({
  idToken: z.string().min(1, 'Google ID token is required'),
  role: z.enum(['user', 'operator']).optional(),
});

router.post('/register', validateBody(registerSchema), register);
router.post('/login', validateBody(loginSchema), login);
router.post('/google', validateBody(googleSchema), googleAuth);
router.get('/me', authenticate, getMe);
router.post('/logout', logout);

export const authRoutes = router;
