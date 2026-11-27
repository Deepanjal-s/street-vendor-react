import express from 'express';
import User from '../models/User.js';
import Vendor from '../models/Vendor.js';
import jwt from 'jsonwebtoken';
import { authLimiter } from '../middleware/rateLimit.js';

const router = express.Router();
const limiter = authLimiter();

const isNonEmptyString = (v) => typeof v === 'string' && v.trim() !== '';
// Passwords are compared as typed (spaces included), so only the type and emptiness are checked.
const isPassword = (v) => typeof v === 'string' && v !== '';

// Generate JWT Token
const generateToken = (id) => {
  return jwt.sign({ id }, process.env.JWT_SECRET, {
    expiresIn: '30d'
  });
};

// @route   POST /api/users/register
// @desc    Register a new user
// @access  Public
router.post('/register', limiter, async (req, res, next) => {
  try {
    const { name, email, password, role, phone, address, businessName, description, cuisine, location } = req.body;
    if (!isNonEmptyString(email) || !isPassword(password)) {
      return res.status(400).json({ message: 'Email and password must be text' });
    }

    // Check if user exists
    const userExists = await User.findOne({ email });

    if (userExists) {
      return res.status(400).json({ message: 'User already exists' });
    }

    // Create user
    const user = await User.create({
      name,
      email,
      password,
      role,
      phone: phone || '',
      address: address || ''
    });

    // If vendor, create vendor profile
    if (role === 'vendor') {
      await Vendor.create({
        userId: user._id,
        businessName: businessName || name + "'s Food Stall",
        description: description || '',
        cuisine: cuisine || 'Multi-cuisine',
        location: location || address || 'Not specified'
      });
    }

    if (user) {
      res.status(201).json({
        _id: user._id,
        name: user.name,
        email: user.email,
        role: user.role,
        token: generateToken(user._id)
      });
    } else {
      res.status(400).json({ message: 'Invalid user data' });
    }
  } catch (error) {
    return next(error);
  }
});

// @route   POST /api/users/login
// @desc    Login user
// @access  Public
router.post('/login', limiter, async (req, res, next) => {
  try {
    const { email, password } = req.body;
    // Only plain strings reach the query: an object such as { "$ne": null } would be read as a query operator.
    if (!isNonEmptyString(email) || !isPassword(password)) {
      return res.status(400).json({ message: 'Email and password must be text' });
    }

    // Check for user email
    const user = await User.findOne({ email });

    if (user && (await user.matchPassword(password))) {
      res.json({
        _id: user._id,
        name: user.name,
        email: user.email,
        role: user.role,
        token: generateToken(user._id)
      });
    } else {
      res.status(401).json({ message: 'Invalid email or password' });
    }
  } catch (error) {
    return next(error);
  }
});

export default router;
