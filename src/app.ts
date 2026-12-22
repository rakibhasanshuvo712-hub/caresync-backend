import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import mongoose from 'mongoose';
import morgan from 'morgan';
import { allowedOrigins, env } from './config/env';
import { errorHandler, notFoundHandler } from './middleware/errorHandler';
import { authLimiter, generalLimiter } from './middleware/rateLimiters';
import { adminRoutes } from './routes/admin.routes';
import { aiRoutes } from './routes/ai.routes';
import { analyticsRoutes } from './routes/analytics.routes';
import { appointmentRoutes } from './routes/appointment.routes';
import { authRoutes } from './routes/auth.routes';
import { departmentRoutes } from './routes/department.routes';
import { doctorRoutes } from './routes/doctor.routes';
import { paymentRoutes } from './routes/payment.routes';
import { reviewRoutes } from './routes/review.routes';
import { slotRoutes } from './routes/slot.routes';
import { supportRoutes } from './routes/support.routes';
import { uploadRoutes } from './routes/upload.routes';
import { userRoutes } from './routes/user.routes';

const app = express();

app.set('trust proxy', 1);

app.use(helmet());
const PAYMENT_CALLBACK_PATHS = new Set([
  '/api/payments/success',
  '/api/payments/fail',
  '/api/payments/cancel',
  '/api/payments/ipn',
]);

const corsMiddleware = cors({
  origin(origin, callback) {
    if (!origin || allowedOrigins.includes(origin)) {
      callback(null, true);
      return;
    }
    if (!env.isProduction) {
      callback(null, true);
      return;
    }
    callback(new Error(`Origin ${origin} is not allowed by CORS`));
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization'],
});

app.use((req, res, next) => {
  // Payment gateway redirects/callbacks can originate from SSLCommerz or bank ACS domains
  if (PAYMENT_CALLBACK_PATHS.has(req.path)) {
    next();
    return;
  }
  corsMiddleware(req, res, next);
});

app.use(express.json({ limit: '2mb' }));
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());

app.use(morgan(env.isProduction ? 'combined' : 'dev'));
app.use('/api', generalLimiter);

app.get('/', (_req, res) => {
  res.json({
    success: true,
    service: 'CareSync Backend API',
    version: '1.0.0',
    status: 'operational',
    health: '/api/health',
  });
});

app.get('/api/health', (_req, res) => {
  const dbConnected = mongoose.connection.readyState === 1;
  res.json({
    status: 'ok',
    db: dbConnected ? 'connected' : 'disconnected',
  });
});

app.use('/api/auth', authLimiter, authRoutes);
app.use('/api/users', userRoutes);
app.use('/api/doctors', doctorRoutes);
app.use('/api/departments', departmentRoutes);
app.use('/api/slots', slotRoutes);
app.use('/api/appointments', appointmentRoutes);
app.use('/api/payments', paymentRoutes);
app.use('/api/analytics', analyticsRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/ai', aiRoutes);
app.use('/api/support', supportRoutes);
app.use('/api/reviews', reviewRoutes);
app.use('/api/uploads', uploadRoutes);

app.use(notFoundHandler);
app.use(errorHandler);

export default app;
