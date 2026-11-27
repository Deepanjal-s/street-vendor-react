import express from 'express';
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import Otp from '../models/Otp.js';
import User from '../models/User.js';
import { authLimiter } from '../middleware/rateLimit.js';

const router = express.Router();
const limiter = authLimiter();

const normalizePhone = (phone) => String(phone || '').replace(/[^\d+]/g, '').trim();

// Cryptographically secure 6-digit code (Math.random is predictable).
const generateOtp = () => String(crypto.randomInt(100000, 1000000));

const MAX_ATTEMPTS = 5;

// There is no SMS provider yet, so for demos the code can be returned in the
// response. This must be switched on explicitly; it is never on by default.
const echoOtp = () => process.env.OTP_DEV_ECHO === 'true';

const generateToken = (id) =>
  jwt.sign({ id }, process.env.JWT_SECRET, {
    expiresIn: '30d',
  });

// POST /api/auth/otp/request
router.post('/otp/request', limiter, async (req, res, next) => {
  try {
    const phone = normalizePhone(req.body.phone);
    if (!phone) return res.status(400).json({ message: 'Phone is required' });

    const code = generateOtp();
    const codeHash = await bcrypt.hash(code, 10);
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000); // 10 minutes

    await Otp.findOneAndUpdate(
      { phone },
      { phone, codeHash, expiresAt, attempts: 0 },
      { upsert: true, new: true },
    );

    // Dev-only: return OTP so you can test without SMS provider
    const payload = echoOtp() ? { message: 'OTP sent (dev)', devOtp: code } : { message: 'OTP sent' };

    return res.json(payload);
  } catch (error) {
    return next(error);
  }
});

// POST /api/auth/otp/verify
router.post('/otp/verify', limiter, async (req, res, next) => {
  try {
    const phone = normalizePhone(req.body.phone);
    const otp = String(req.body.otp || '').trim();
    const name = String(req.body.name || '').trim();

    if (!phone) return res.status(400).json({ message: 'Phone is required' });
    if (!otp) return res.status(400).json({ message: 'OTP is required' });

    const otpDoc = await Otp.findOne({ phone });
    if (!otpDoc) return res.status(400).json({ message: 'OTP not found. Please request again.' });
    if (otpDoc.expiresAt.getTime() < Date.now())
      return res.status(400).json({ message: 'OTP expired. Please request again.' });

    // Count the attempt atomically *before* checking, so parallel guesses can't
    // slip past the limit.
    // Both steps are tied to this exact code (codeHash): a code re-issued meanwhile is a new challenge.
    const counted = await Otp.findOneAndUpdate(
      { _id: otpDoc._id, codeHash: otpDoc.codeHash, attempts: { $lt: MAX_ATTEMPTS } },
      { $inc: { attempts: 1 } },
      { new: true },
    );
    if (!counted) {
      return res.status(429).json({ message: 'Too many wrong attempts. Please request a new OTP.' });
    }

    const ok = await bcrypt.compare(otp, otpDoc.codeHash);
    if (!ok) return res.status(400).json({ message: 'Invalid OTP' });

    // Consume atomically: of two parallel verifications with the right code only one deletes it and gets a token,
    // and a newer code issued in between is left alone.
    const consumed = await Otp.findOneAndDelete({ _id: otpDoc._id, codeHash: otpDoc.codeHash });
    if (!consumed) return res.status(400).json({ message: 'OTP already used or replaced. Please request again.' });

    let user = await User.findOne({ phone });
    if (user && user.role !== 'customer') {
      // Phone OTP is only for customer checkout; staff accounts use email + password.
      return res.status(403).json({ message: 'Please sign in with your email and password' });
    }
    if (!user) {
      // Create a "customer" account behind the scenes (guest → verified customer)
      const guestEmail = `guest_${phone.replace(/[^\d]/g, '')}@guest.local`;
      const randomPassword = crypto.randomBytes(24).toString('hex');

      user = await User.create({
        name: name || 'Guest Customer',
        email: guestEmail,
        password: randomPassword,
        role: 'customer',
        phone,
      });
    }

    return res.json({
      _id: user._id,
      name: user.name,
      email: user.email,
      role: user.role,
      token: generateToken(user._id),
    });
  } catch (error) {
    return next(error);
  }
});

export default router;

