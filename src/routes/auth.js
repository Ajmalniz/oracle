const express = require('express');
const rateLimit = require('express-rate-limit');
const Joi = require('joi');
const AuthService = require('../auth/authService');
const logger = require('../utils/logger');

const router = express.Router();

// Rate limiting for auth endpoints
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 5, // limit each IP to 5 requests per windowMs
  message: 'Too many authentication attempts, please try again later',
  standardHeaders: true,
  legacyHeaders: false,
});

// Validation schemas
const loginSchema = Joi.object({
  username: Joi.string().alphanum().min(3).max(30).required(),
  password: Joi.string().min(6).required()
});

const registerSchema = Joi.object({
  username: Joi.string().alphanum().min(3).max(30).required(),
  email: Joi.string().email().required(),
  password: Joi.string().min(6).required(),
  role: Joi.string().valid('admin', 'user', 'viewer').optional()
});

const changePasswordSchema = Joi.object({
  currentPassword: Joi.string().required(),
  newPassword: Joi.string().min(6).required()
});

// Login endpoint
router.post('/login', authLimiter, async (req, res) => {
  try {
    const { error, value } = loginSchema.validate(req.body);
    if (error) {
      return res.status(400).json({ 
        error: 'Validation error', 
        details: error.details[0].message 
      });
    }

    const { username, password } = value;
    const result = await AuthService.login(username, password);
    
    res.json({
      success: true,
      message: 'Login successful',
      data: result
    });
  } catch (error) {
    logger.error('Login endpoint error:', error);
    res.status(401).json({ 
      error: 'Login failed', 
      message: error.message 
    });
  }
});

// Register endpoint
router.post('/register', async (req, res) => {
  try {
    const { error, value } = registerSchema.validate(req.body);
    if (error) {
      return res.status(400).json({ 
        error: 'Validation error', 
        details: error.details[0].message 
      });
    }

    const user = await AuthService.register(value);
    
    res.status(201).json({
      success: true,
      message: 'User registered successfully',
      data: { user }
    });
  } catch (error) {
    logger.error('Registration endpoint error:', error);
    res.status(400).json({ 
      error: 'Registration failed', 
      message: error.message 
    });
  }
});

// Refresh token endpoint
router.post('/refresh', async (req, res) => {
  try {
    await AuthService.refreshToken(req, res);
  } catch (error) {
    logger.error('Token refresh endpoint error:', error);
    res.status(500).json({ 
      error: 'Token refresh failed', 
      message: error.message 
    });
  }
});

// Change password endpoint
router.post('/change-password', AuthService.authenticateToken, async (req, res) => {
  try {
    const { error, value } = changePasswordSchema.validate(req.body);
    if (error) {
      return res.status(400).json({ 
        error: 'Validation error', 
        details: error.details[0].message 
      });
    }

    const { currentPassword, newPassword } = value;
    await AuthService.changePassword(req.user.id, currentPassword, newPassword);
    
    res.json({
      success: true,
      message: 'Password changed successfully'
    });
  } catch (error) {
    logger.error('Change password endpoint error:', error);
    res.status(400).json({ 
      error: 'Password change failed', 
      message: error.message 
    });
  }
});

// Get current user profile
router.get('/profile', AuthService.authenticateToken, async (req, res) => {
  try {
    res.json({
      success: true,
      data: { user: req.user }
    });
  } catch (error) {
    logger.error('Profile endpoint error:', error);
    res.status(500).json({ 
      error: 'Failed to get profile', 
      message: error.message 
    });
  }
});

// Update user profile
router.put('/profile', AuthService.authenticateToken, async (req, res) => {
  try {
    const { username, email, role } = req.body;
    const user = req.user;

    if (username) user.username = username;
    if (email) user.email = email;
    if (role && req.user.role === 'admin') user.role = role;

    await user.save();
    
    res.json({
      success: true,
      message: 'Profile updated successfully',
      data: { user: user.toJSON() }
    });
  } catch (error) {
    logger.error('Profile update endpoint error:', error);
    res.status(400).json({ 
      error: 'Profile update failed', 
      message: error.message 
    });
  }
});

// Logout endpoint (client-side token removal)
router.post('/logout', AuthService.authenticateToken, async (req, res) => {
  try {
    // In a more sophisticated setup, you might want to blacklist the token
    // For now, we'll just return success as the client should remove the token
    res.json({
      success: true,
      message: 'Logout successful'
    });
  } catch (error) {
    logger.error('Logout endpoint error:', error);
    res.status(500).json({ 
      error: 'Logout failed', 
      message: error.message 
    });
  }
});

module.exports = router;
