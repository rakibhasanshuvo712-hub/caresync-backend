import { Router } from 'express';
import { z } from 'zod';
import { authenticate, authorize } from '../middleware/auth';
import { validateBody } from '../middleware/validate';
import { Department } from '../models/Department';
import { AppError } from '../utils/AppError';
import { asyncHandler } from '../utils/asyncHandler';

const router = Router();

const departmentSchema = z.object({
  name: z.string().trim().min(2).max(80),
  description: z.string().trim().min(5).max(500),
  icon: z.string().trim().max(50).optional(),
  isActive: z.boolean().optional(),
});

const toSlug = (name: string) =>
  name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

router.get(
  '/',
  asyncHandler(async (_req, res) => {
    const departments = await Department.find({ isActive: true })
      .sort({ name: 1 })
      .lean();
    res.setHeader(
      'Cache-Control',
      'public, s-maxage=300, stale-while-revalidate=600',
    );
    res.status(200).json({ departments });
  }),
);

router.post(
  '/',
  authenticate,
  authorize('admin'),
  validateBody(departmentSchema),
  asyncHandler(async (req, res) => {
    const { name, description, icon, isActive } = req.body as z.infer<
      typeof departmentSchema
    >;
    const department = await Department.create({
      name,
      slug: toSlug(name),
      description,
      icon: icon || 'Stethoscope',
      isActive: isActive ?? true,
    });
    res.status(201).json({ department });
  }),
);

router.patch(
  '/:id',
  authenticate,
  authorize('admin'),
  validateBody(departmentSchema.partial()),
  asyncHandler(async (req, res) => {
    const updates = {
      ...(req.body as Partial<z.infer<typeof departmentSchema>>),
    } as Record<string, unknown>;
    if (typeof updates.name === 'string') {
      updates.slug = toSlug(updates.name);
    }
    const department = await Department.findByIdAndUpdate(
      req.params.id,
      { $set: updates },
      { new: true, runValidators: true },
    );
    if (!department) throw new AppError('Department not found', 404);
    res.status(200).json({ department });
  }),
);

router.delete(
  '/:id',
  authenticate,
  authorize('admin'),
  asyncHandler(async (req, res) => {
    const department = await Department.findByIdAndDelete(req.params.id);
    if (!department) throw new AppError('Department not found', 404);
    res.status(200).json({ success: true, message: 'Department deleted' });
  }),
);

export const departmentRoutes = router;
