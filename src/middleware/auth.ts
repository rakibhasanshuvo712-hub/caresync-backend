import type { NextFunction, Request, Response } from 'express';
import { User } from '../models/User';
import type { UserRole } from '../types/express';
import { AppError } from '../utils/AppError';
import { AUTH_COOKIE_NAME, verifyToken } from '../utils/jwt';

function extractToken(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice(7).trim();
    if (token) return token;
  }

  const cookieToken = req.cookies?.[AUTH_COOKIE_NAME];
  if (typeof cookieToken === 'string' && cookieToken.trim()) {
    return cookieToken.trim();
  }

  return null;
}

/**
 * Challenge 3: JWT Authentication Middleware.
 * Reads Authorization: Bearer <token> or httpOnly cookie; returns 401 if missing/invalid.
 */
export async function authenticate(
  req: Request,
  _res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const token = extractToken(req);
    if (!token) {
      throw new AppError(
        'Authentication required. Please log in.',
        401,
        'UNAUTHORIZED',
      );
    }

    const decoded = verifyToken(token);
    const user = await User.findById(decoded.userId).select('name email role isActive');
    if (!user) {
      throw new AppError('Account no longer exists.', 401, 'UNAUTHORIZED');
    }
    if (!user.isActive) {
      throw new AppError(
        'Your account has been suspended. Please contact support.',
        403,
        'ACCOUNT_SUSPENDED',
      );
    }

    req.user = {
      userId: user._id.toString(),
      email: user.email,
      role: user.role,
      name: user.name,
    };

    next();
  } catch (err) {
    if (err instanceof AppError) {
      next(err);
      return;
    }
    next(
      new AppError(
        'Invalid or expired authentication token.',
        401,
        'INVALID_TOKEN',
      ),
    );
  }
}

/**
 * Optional JWT Authentication Middleware.
 * Populates req.user when a valid active token is present; otherwise continues anonymously.
 */
export async function optionalAuthenticate(
  req: Request,
  _res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const token = extractToken(req);
    if (!token) {
      next();
      return;
    }

    const decoded = verifyToken(token);
    const user = await User.findById(decoded.userId).select('name email role isActive');
    if (user && user.isActive) {
      req.user = {
        userId: user._id.toString(),
        email: user.email,
        role: user.role,
        name: user.name,
      };
    }
  } catch {
    // Treat invalid/expired optional tokens as anonymous
  }
  next();
}

/**
 * Challenge 3: Role-Based Authorization Middleware.
 * Checks req.user.role (user | operator | admin); returns 403 if unauthorized.
 */
export function authorize(...roles: UserRole[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.user) {
      next(new AppError('Authentication required.', 401, 'UNAUTHORIZED'));
      return;
    }
    if (!roles.includes(req.user.role)) {
      next(
        new AppError(
          `Access denied. Requires role: ${roles.join(' or ')}.`,
          403,
          'FORBIDDEN',
        ),
      );
      return;
    }
    next();
  };
}
