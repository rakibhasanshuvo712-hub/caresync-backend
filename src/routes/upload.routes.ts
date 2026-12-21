import { type NextFunction, type Request, type Response, Router } from 'express';
import multer from 'multer';
import { env } from '../config/env';
import { authenticate } from '../middleware/auth';
import { uploadLimiter } from '../middleware/rateLimiters';
import { AppError } from '../utils/AppError';
import { asyncHandler } from '../utils/asyncHandler';

const router = Router();

const ALLOWED_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
]);

const MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_FILE_SIZE_BYTES,
  },
  fileFilter(_req, file, cb) {
    if (!ALLOWED_MIME_TYPES.has(file.mimetype)) {
      cb(
        new AppError(
          'Unsupported file type. Allowed formats: JPEG, PNG, WebP, GIF.',
          400,
          'INVALID_FILE_TYPE',
        ),
      );
      return;
    }
    cb(null, true);
  },
});

function handleSingleImageUpload(
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  upload.single('image')(req, res, (err: unknown) => {
    if (!err) {
      next();
      return;
    }
    if (err instanceof multer.MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        next(
          new AppError(
            'Image exceeds maximum allowed size of 5 MB.',
            400,
            'FILE_TOO_LARGE',
          ),
        );
        return;
      }
      next(new AppError(err.message, 400, 'UPLOAD_ERROR'));
      return;
    }
    next(err);
  });
}

/**
 * POST /api/uploads/image
 * Authenticated & rate-limited endpoint to upload avatars or license certificates to ImgBB.
 */
router.post(
  '/image',
  authenticate,
  uploadLimiter,
  handleSingleImageUpload,
  asyncHandler(async (req, res) => {
    if (!env.imgbbApiKey) {
      throw new AppError(
        'Image upload service is not configured.',
        503,
        'UPLOAD_SERVICE_UNAVAILABLE',
      );
    }

    if (!req.file) {
      throw new AppError(
        'No image file provided. Send multipart/form-data with field name "image".',
        400,
        'FILE_REQUIRED',
      );
    }

    const base64Image = req.file.buffer.toString('base64');
    const formData = new FormData();
    formData.append('image', base64Image);

    let imgbbResponse: globalThis.Response;
    try {
      imgbbResponse = await fetch(
        `https://api.imgbb.com/1/upload?key=${encodeURIComponent(env.imgbbApiKey)}`,
        {
          method: 'POST',
          body: formData,
        },
      );
    } catch {
      throw new AppError(
        'Failed to reach image hosting provider.',
        502,
        'IMGBB_NETWORK_ERROR',
      );
    }

    let payload: {
      success?: boolean;
      data?: { url?: string; delete_url?: string };
      error?: { message?: string };
    } = {};

    try {
      payload = (await imgbbResponse.json()) as typeof payload;
    } catch {
      throw new AppError(
        'Received invalid response from image hosting provider.',
        502,
        'IMGBB_BAD_RESPONSE',
      );
    }

    if (
      !imgbbResponse.ok ||
      !payload.success ||
      !payload.data?.url
    ) {
      throw new AppError(
        'Image upload failed. Please try again with a valid image.',
        502,
        'IMGBB_UPLOAD_FAILED',
      );
    }

    res.status(201).json({
      url: payload.data.url,
      deleteUrl: payload.data.delete_url || null,
    });
  }),
);

export const uploadRoutes = router;
