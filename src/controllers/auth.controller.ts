import bcrypt from 'bcryptjs';
import { OAuth2Client } from 'google-auth-library';
import { env } from '../config/env';
import { Doctor } from '../models/Doctor';
import { User } from '../models/User';
import { AppError } from '../utils/AppError';
import { asyncHandler } from '../utils/asyncHandler';
import { AUTH_COOKIE_NAME, getCookieOptions, signToken } from '../utils/jwt';

const googleClient = env.googleClientId
  ? new OAuth2Client(env.googleClientId)
  : null;

export const register = asyncHandler(async (req, res) => {
  const { name, email, password, role = 'user', avatar } = req.body as {
    name: string;
    email: string;
    password: string;
    role?: 'user' | 'operator';
    avatar?: string;
  };

  const existing = await User.findOne({ email });
  if (existing) {
    throw new AppError(
      'An account with this email already exists.',
      409,
      'EMAIL_EXISTS',
    );
  }

  const assignedRole: 'user' | 'operator' =
    role === 'operator' ? 'operator' : 'user';

  const passwordHash = await bcrypt.hash(password, 10);
  const avatarUrl =
    avatar ||
    `https://ui-avatars.com/api/?name=${encodeURIComponent(name)}&background=0D9488&color=fff`;

  const user = await User.create({
    name,
    email,
    passwordHash,
    role: assignedRole,
    avatar: avatarUrl,
    authProvider: 'local',
  });

  if (assignedRole === 'operator') {
    await Doctor.create({
      userId: user._id,
      name: user.name,
      email: user.email,
      avatar: user.avatar,
      department: 'General Medicine',
      specialty: 'Medical Specialist',
      qualifications: ['MBBS'],
      registrationNumber: `PENDING-${Date.now().toString().slice(-6)}`,
      experienceYears: 1,
      clinicName: 'CareSync Partner Clinic',
      location: 'Dhaka, Bangladesh',
      consultationFee: 1000,
      rating: 4.8,
      reviewCount: 0,
      bio: '',
      consultationModes: ['In-Person', 'Online'],
      isVerified: false,
      verificationStatus: 'pending',
    });
  }

  const token = signToken({
    userId: user._id.toString(),
    email: user.email,
    role: user.role,
    name: user.name,
  });

  res.cookie(AUTH_COOKIE_NAME, token, getCookieOptions());
  res.status(201).json({ token, user: user.toJSON() });
});

export const login = asyncHandler(async (req, res) => {
  const { email, password } = req.body as { email: string; password: string };

  const user = await User.findOne({ email }).select('+passwordHash');
  if (!user) {
    throw new AppError('Invalid email or password.', 401, 'INVALID_CREDENTIALS');
  }

  if (!user.isActive) {
    throw new AppError(
      'Your account has been suspended. Please contact support.',
      403,
      'ACCOUNT_SUSPENDED',
    );
  }

  const isMatch = await user.comparePassword(password);
  if (!isMatch) {
    throw new AppError('Invalid email or password.', 401, 'INVALID_CREDENTIALS');
  }

  const token = signToken({
    userId: user._id.toString(),
    email: user.email,
    role: user.role,
    name: user.name,
  });

  res.cookie(AUTH_COOKIE_NAME, token, getCookieOptions());
  res.status(200).json({ token, user: user.toJSON() });
});

export const googleAuth = asyncHandler(async (req, res) => {
  const { idToken, role } = req.body as {
    idToken: string;
    role?: 'user' | 'operator';
  };

  let payload:
    | {
        sub?: string;
        email?: string;
        email_verified?: boolean | string;
        name?: string;
        picture?: string;
      }
    | undefined;

  if (googleClient) {
    try {
      const ticket = await googleClient.verifyIdToken({
        idToken,
        audience: env.googleClientId,
      });
      payload = ticket.getPayload();
    } catch {
      throw new AppError(
        'Invalid or expired Google ID token.',
        401,
        'INVALID_GOOGLE_TOKEN',
      );
    }
  } else {
    let verifyRes: Response;
    try {
      verifyRes = await fetch(
        `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(idToken)}`,
      );
    } catch {
      throw new AppError(
        'Unable to verify Google ID token.',
        401,
        'INVALID_GOOGLE_TOKEN',
      );
    }
    if (!verifyRes.ok) {
      throw new AppError(
        'Invalid or expired Google ID token.',
        401,
        'INVALID_GOOGLE_TOKEN',
      );
    }
    payload = (await verifyRes.json()) as {
      sub?: string;
      email?: string;
      email_verified?: boolean | string;
      name?: string;
      picture?: string;
    };
  }

  if (!payload?.email) {
    throw new AppError(
      'Unable to extract email from Google ID token.',
      401,
      'INVALID_GOOGLE_TOKEN',
    );
  }

  const isEmailVerified =
    payload.email_verified === true || payload.email_verified === 'true';
  if (!isEmailVerified) {
    throw new AppError(
      'Google account email is not verified.',
      401,
      'INVALID_GOOGLE_TOKEN',
    );
  }

  const email = payload.email.toLowerCase();
  let user = await User.findOne({ email });

  if (!user) {
    const assignedRole = role === 'operator' ? 'operator' : 'user';
    const displayName = payload.name || email.split('@')[0];
    user = await User.create({
      name: displayName,
      email,
      role: assignedRole,
      authProvider: 'google',
      googleId: payload.sub,
      avatar:
        payload.picture ||
        `https://ui-avatars.com/api/?name=${encodeURIComponent(displayName)}&background=0D9488&color=fff`,
    });

    if (assignedRole === 'operator') {
      await Doctor.create({
        userId: user._id,
        name: user.name,
        email: user.email,
        avatar: user.avatar,
        department: 'General Medicine',
        specialty: 'Medical Specialist',
        qualifications: ['MBBS'],
        registrationNumber: `PENDING-${Date.now().toString().slice(-6)}`,
        experienceYears: 1,
        clinicName: 'CareSync Partner Clinic',
        location: 'Dhaka, Bangladesh',
        consultationFee: 1000,
        rating: 4.8,
        reviewCount: 0,
        isVerified: false,
        verificationStatus: 'pending',
      });
    }
  } else if (!user.googleId && payload.sub) {
    user.googleId = payload.sub;
    await user.save();
  }

  if (!user.isActive) {
    throw new AppError(
      'Your account has been suspended. Please contact support.',
      403,
      'ACCOUNT_SUSPENDED',
    );
  }

  const token = signToken({
    userId: user._id.toString(),
    email: user.email,
    role: user.role,
    name: user.name,
  });

  res.cookie(AUTH_COOKIE_NAME, token, getCookieOptions());
  res.status(200).json({ token, user: user.toJSON() });
});

export const getMe = asyncHandler(async (req, res) => {
  const user = await User.findById(req.user!.userId).populate(
    'savedDoctors',
    'name department specialty avatar consultationFee location rating isVerified',
  );
  if (!user) {
    throw new AppError('User not found', 404, 'NOT_FOUND');
  }
  res.status(200).json({ user: user.toJSON() });
});

export const logout = asyncHandler(async (_req, res) => {
  res.clearCookie(AUTH_COOKIE_NAME, {
    httpOnly: true,
    secure: env.isProduction,
    sameSite: env.isProduction ? 'none' : 'lax',
    path: '/',
  });
  res.status(200).json({ success: true, message: 'Logged out successfully' });
});
