import { getOperatorAnalyticsData } from '../services/analytics.service';
import { runHealthTriage } from '../services/ai.service';
import { SupportTicket } from '../models/SupportTicket';
import { asyncHandler } from '../utils/asyncHandler';

export const getOperatorAnalytics = asyncHandler(async (req, res) => {
  const role = req.user!.role === 'admin' ? 'admin' : 'operator';
  const doctorId = req.query.doctorId as string | undefined;
  const data = await getOperatorAnalyticsData(role, req.user!.userId, doctorId);
  res.status(200).json(data);
});

export const aiChat = asyncHandler(async (req, res) => {
  const result = await runHealthTriage(req.body);
  res.status(200).json(result);
});

export const createSupportTicket = asyncHandler(async (req, res) => {
  const { name, email, subject, message } = req.body as {
    name: string;
    email: string;
    subject: string;
    message: string;
  };
  const ticket = await SupportTicket.create({
    name,
    email,
    subject,
    message,
    status: 'open',
  });
  res.status(201).json({ ticket });
});
