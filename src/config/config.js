require('dotenv').config();

const config = {
  // Server configuration
  port: process.env.PORT || 3000,
  nodeEnv: process.env.NODE_ENV || 'development',
  
  // Database configuration
  database: {
    source: {
      host: process.env.ORACLE_HOST || 'localhost',
      port: process.env.ORACLE_PORT || 1521,
      serviceName: process.env.ORACLE_SERVICE_NAME || 'ORCL',
      username: process.env.ORACLE_USERNAME,
      password: process.env.ORACLE_PASSWORD,
      connectionString: process.env.ORACLE_CONNECTION_STRING
    },
    target: {
      host: process.env.TARGET_DB_HOST || 'localhost',
      port: process.env.TARGET_DB_PORT || 1521,
      serviceName: process.env.TARGET_DB_SERVICE_NAME || 'ORCL',
      username: process.env.TARGET_DB_USERNAME,
      password: process.env.TARGET_DB_PASSWORD,
      schema: process.env.TARGET_DB_SCHEMA || 'REPLICATION_SCHEMA'
    }
  },

  // JWT configuration
  jwt: {
    secret: process.env.JWT_SECRET || 'your_super_secret_jwt_key_here',
    expiresIn: process.env.JWT_EXPIRES_IN || '24h'
  },

  // Replication configuration
  replication: {
    interval: parseInt(process.env.REPLICATION_INTERVAL) || 5000, // milliseconds
    batchSize: parseInt(process.env.BATCH_SIZE) || 1000,
    maxRetries: parseInt(process.env.MAX_RETRIES) || 3
  },

  // Logging configuration
  logging: {
    level: process.env.LOG_LEVEL || 'info',
    file: process.env.LOG_FILE || 'logs/app.log'
  },

  // Security configuration
  security: {
    bcryptRounds: 12,
    rateLimitWindowMs: 15 * 60 * 1000, // 15 minutes
    rateLimitMax: 100 // limit each IP to 100 requests per windowMs
  }
};

module.exports = config;
