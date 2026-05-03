import rateLimit from 'express-rate-limit';
import dotenv from 'dotenv';

dotenv.config();

export const apiLimiter = rateLimit({
  windowMs: parseInt(process.env.RATE_LIMIT_WINDOW_MS) || 15 * 60 * 1000,
  max: parseInt(process.env.RATE_LIMIT_MAX_REQUESTS) || 100,
  message: {
    success: false,
    message: 'Too many requests from this IP, please try again later.'
  },
  standardHeaders: true,
  legacyHeaders: false,
});

export const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 5,
  message: {
    success: false,
    message: 'Too many login attempts, please try again after 15 minutes.'
  },
  standardHeaders: true,
  legacyHeaders: false,
});

export const betLimiter = rateLimit({
  windowMs: 1000,
  max: 3,
  message: {
    success: false,
    message: 'Betting too fast. Please slow down.'
  },
  standardHeaders: true,
  legacyHeaders: false,
});
