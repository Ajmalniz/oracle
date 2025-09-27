const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const WebSocket = require('ws');
const http = require('http');

const config = require('./config/config');
const dbManager = require('./config/database');
const logger = require('./utils/logger');
const ReplicationService = require('./replication/replicationService');
const User = require('./models/User');

// Import routes
const authRoutes = require('./routes/auth');
const dashboardRoutes = require('./routes/dashboard');

const app = express();
const server = http.createServer(app);

// WebSocket server for real-time updates
const wss = new WebSocket.Server({ server });

// Middleware
app.use(helmet());
app.use(cors({
  origin: process.env.FRONTEND_URL || 'http://localhost:3000',
  credentials: true
}));

// Rate limiting
const limiter = rateLimit({
  windowMs: config.security.rateLimitWindowMs,
  max: config.security.rateLimitMax,
  message: 'Too many requests from this IP, please try again later.'
});
app.use(limiter);

app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));

// Request logging
app.use((req, res, next) => {
  logger.info(`${req.method} ${req.path} - ${req.ip}`);
  next();
});

// Routes
app.use('/api/auth', authRoutes);
app.use('/api/dashboard', dashboardRoutes);

// Health check endpoint
app.get('/health', async (req, res) => {
  try {
    const dbStatus = await dbManager.testConnections();
    res.json({
      status: 'healthy',
      timestamp: new Date().toISOString(),
      database: dbStatus ? 'connected' : 'disconnected',
      uptime: process.uptime()
    });
  } catch (error) {
    res.status(500).json({
      status: 'unhealthy',
      timestamp: new Date().toISOString(),
      error: error.message
    });
  }
});

// Root endpoint
app.get('/', (req, res) => {
  res.json({
    message: 'Oracle Replication Dashboard API',
    version: '1.0.0',
    endpoints: {
      auth: '/api/auth',
      dashboard: '/api/dashboard',
      health: '/health',
      websocket: '/ws'
    }
  });
});

// WebSocket connection handling
wss.on('connection', (ws, req) => {
  logger.info('New WebSocket connection established');
  
  ws.on('message', (message) => {
    try {
      const data = JSON.parse(message);
      
      if (data.type === 'subscribe') {
        // Handle subscription to specific data streams
        ws.subscribedChannels = data.channels || [];
        ws.send(JSON.stringify({
          type: 'subscribed',
          channels: ws.subscribedChannels
        }));
      }
    } catch (error) {
      logger.error('WebSocket message error:', error);
    }
  });
  
  ws.on('close', () => {
    logger.info('WebSocket connection closed');
  });
  
  ws.on('error', (error) => {
    logger.error('WebSocket error:', error);
  });
});

// Broadcast function for real-time updates
function broadcastUpdate(channel, data) {
  wss.clients.forEach((client) => {
    if (client.readyState === WebSocket.OPEN && 
        client.subscribedChannels && 
        client.subscribedChannels.includes(channel)) {
      client.send(JSON.stringify({
        type: 'update',
        channel,
        data,
        timestamp: new Date().toISOString()
      }));
    }
  });
}

// Initialize replication service
const replicationService = new ReplicationService();

// Graceful shutdown
process.on('SIGINT', async () => {
  logger.info('Received SIGINT, shutting down gracefully...');
  
  try {
    await replicationService.stop();
    await dbManager.closeAllConnections();
    server.close(() => {
      logger.info('Server closed');
      process.exit(0);
    });
  } catch (error) {
    logger.error('Error during shutdown:', error);
    process.exit(1);
  }
});

process.on('SIGTERM', async () => {
  logger.info('Received SIGTERM, shutting down gracefully...');
  
  try {
    await replicationService.stop();
    await dbManager.closeAllConnections();
    server.close(() => {
      logger.info('Server closed');
      process.exit(0);
    });
  } catch (error) {
    logger.error('Error during shutdown:', error);
    process.exit(1);
  }
});

// Error handling middleware
app.use((error, req, res, next) => {
  logger.error('Unhandled error:', error);
  res.status(500).json({
    error: 'Internal server error',
    message: config.nodeEnv === 'development' ? error.message : 'Something went wrong'
  });
});

// 404 handler
app.use('*', (req, res) => {
  res.status(404).json({
    error: 'Not found',
    message: `Route ${req.originalUrl} not found`
  });
});

// Start server
async function startServer() {
  try {
    // Test database connections
    logger.info('Testing database connections...');
    const dbStatus = await dbManager.testConnections();
    if (!dbStatus) {
      throw new Error('Database connections failed');
    }

    // Initialize user table
    logger.info('Initializing user table...');
    await User.createUsersTable();

    // Start replication service
    logger.info('Starting replication service...');
    await replicationService.start();

    // Start HTTP server
    server.listen(config.port, () => {
      logger.info(`Server running on port ${config.port}`);
      logger.info(`WebSocket server running on ws://localhost:${config.port}/ws`);
      logger.info(`Health check available at http://localhost:${config.port}/health`);
    });

    // Set up periodic status updates
    setInterval(() => {
      const status = replicationService.getStatus();
      broadcastUpdate('replication_status', status);
    }, 30000); // Every 30 seconds

  } catch (error) {
    logger.error('Failed to start server:', error);
    process.exit(1);
  }
}

// Start the server
startServer();

module.exports = { app, server, replicationService, broadcastUpdate };
