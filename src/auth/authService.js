const jwt = require('jsonwebtoken');
const User = require('../models/User');
const config = require('../config/config');
const logger = require('../utils/logger');

class AuthService {
  static generateToken(user) {
    const payload = {
      id: user.id,
      username: user.username,
      email: user.email,
      role: user.role
    };

    return jwt.sign(payload, config.jwt.secret, {
      expiresIn: config.jwt.expiresIn
    });
  }

  static verifyToken(token) {
    try {
      return jwt.verify(token, config.jwt.secret);
    } catch (error) {
      logger.error('Token verification failed:', error);
      return null;
    }
  }

  static async login(username, password) {
    try {
      // Find user by username or email
      let user = await User.findByUsername(username);
      if (!user) {
        user = await User.findByEmail(username);
      }

      if (!user) {
        throw new Error('Invalid credentials');
      }

      if (!user.isActive) {
        throw new Error('Account is deactivated');
      }

      // Validate password
      const isValidPassword = await user.validatePassword(password);
      if (!isValidPassword) {
        throw new Error('Invalid credentials');
      }

      // Update last login
      await user.updateLastLogin();

      // Generate token
      const token = this.generateToken(user);

      logger.info(`User ${user.username} logged in successfully`);

      return {
        user: user.toJSON(),
        token,
        expiresIn: config.jwt.expiresIn
      };
    } catch (error) {
      logger.error('Login failed:', error);
      throw error;
    }
  }

  static async register(userData) {
    try {
      // Check if user already exists
      const existingUser = await User.findByUsername(userData.username);
      if (existingUser) {
        throw new Error('Username already exists');
      }

      const existingEmail = await User.findByEmail(userData.email);
      if (existingEmail) {
        throw new Error('Email already exists');
      }

      // Create new user
      const user = new User({
        username: userData.username,
        email: userData.email,
        role: userData.role || 'user',
        isActive: true
      });

      // Set password
      await user.setPassword(userData.password);

      // Save user
      await user.save();

      logger.info(`User ${user.username} registered successfully`);

      return user.toJSON();
    } catch (error) {
      logger.error('Registration failed:', error);
      throw error;
    }
  }

  static async authenticateToken(req, res, next) {
    try {
      const authHeader = req.headers.authorization;
      const token = authHeader && authHeader.split(' ')[1]; // Bearer TOKEN

      if (!token) {
        return res.status(401).json({ error: 'Access token required' });
      }

      const decoded = this.verifyToken(token);
      if (!decoded) {
        return res.status(403).json({ error: 'Invalid or expired token' });
      }

      // Get user from database
      const user = await User.findById(decoded.id);
      if (!user || !user.isActive) {
        return res.status(403).json({ error: 'User not found or inactive' });
      }

      req.user = user;
      next();
    } catch (error) {
      logger.error('Authentication error:', error);
      return res.status(500).json({ error: 'Authentication failed' });
    }
  }

  static async requireRole(roles) {
    return (req, res, next) => {
      if (!req.user) {
        return res.status(401).json({ error: 'Authentication required' });
      }

      const userRole = req.user.role;
      const allowedRoles = Array.isArray(roles) ? roles : [roles];

      if (!allowedRoles.includes(userRole)) {
        return res.status(403).json({ 
          error: 'Insufficient permissions',
          required: allowedRoles,
          current: userRole
        });
      }

      next();
    };
  }

  static async refreshToken(req, res) {
    try {
      const { refreshToken } = req.body;
      
      if (!refreshToken) {
        return res.status(400).json({ error: 'Refresh token required' });
      }

      const decoded = this.verifyToken(refreshToken);
      if (!decoded) {
        return res.status(403).json({ error: 'Invalid refresh token' });
      }

      const user = await User.findById(decoded.id);
      if (!user || !user.isActive) {
        return res.status(403).json({ error: 'User not found or inactive' });
      }

      const newToken = this.generateToken(user);

      res.json({
        token: newToken,
        expiresIn: config.jwt.expiresIn
      });
    } catch (error) {
      logger.error('Token refresh failed:', error);
      res.status(500).json({ error: 'Token refresh failed' });
    }
  }

  static async changePassword(userId, currentPassword, newPassword) {
    try {
      const user = await User.findById(userId);
      if (!user) {
        throw new Error('User not found');
      }

      const isValidPassword = await user.validatePassword(currentPassword);
      if (!isValidPassword) {
        throw new Error('Current password is incorrect');
      }

      await user.setPassword(newPassword);
      await user.save();

      logger.info(`Password changed for user ${user.username}`);
      return true;
    } catch (error) {
      logger.error('Password change failed:', error);
      throw error;
    }
  }

  static async deactivateUser(userId) {
    try {
      const user = await User.findById(userId);
      if (!user) {
        throw new Error('User not found');
      }

      user.isActive = false;
      await user.save();

      logger.info(`User ${user.username} deactivated`);
      return true;
    } catch (error) {
      logger.error('User deactivation failed:', error);
      throw error;
    }
  }
}

module.exports = AuthService;
