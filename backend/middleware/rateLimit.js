import { rateLimit } from 'express-rate-limit';

/**
 * Per-IP limiter for credential and OTP endpoints. The limit is read from
 * AUTH_RATE_LIMIT (requests per 15 minutes) when the limiter is created.
 */
export const authLimiter = ({ limit = Number(process.env.AUTH_RATE_LIMIT) || 20, windowMs = 15 * 60 * 1000 } = {}) =>
  rateLimit({
    windowMs,
    limit,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { message: 'Too many attempts. Please try again in a few minutes.' },
  });
