const oracledb = require('oracledb');
require('dotenv').config();

// Oracle database configuration
const oracleConfig = {
  user: process.env.ORACLE_USERNAME,
  password: process.env.ORACLE_PASSWORD,
  connectString: process.env.ORACLE_CONNECTION_STRING,
  poolMin: 2,
  poolMax: 10,
  poolIncrement: 1,
  poolTimeout: 60,
  stmtCacheSize: 30
};

// Target database configuration for replicated data
const targetConfig = {
  user: process.env.TARGET_DB_USERNAME,
  password: process.env.TARGET_DB_PASSWORD,
  connectString: `${process.env.TARGET_DB_HOST}:${process.env.TARGET_DB_PORT}/${process.env.TARGET_DB_SERVICE_NAME}`,
  poolMin: 2,
  poolMax: 10,
  poolIncrement: 1,
  poolTimeout: 60,
  stmtCacheSize: 30
};

// Initialize Oracle client
oracledb.initOracleClient();
oracledb.outFormat = oracledb.OUT_FORMAT_OBJECT;

class DatabaseManager {
  constructor() {
    this.sourcePool = null;
    this.targetPool = null;
  }

  async initializeSourceConnection() {
    try {
      this.sourcePool = await oracledb.createPool(oracleConfig);
      console.log('Source Oracle database pool created successfully');
      return this.sourcePool;
    } catch (error) {
      console.error('Error creating source database pool:', error);
      throw error;
    }
  }

  async initializeTargetConnection() {
    try {
      this.targetPool = await oracledb.createPool(targetConfig);
      console.log('Target Oracle database pool created successfully');
      return this.targetPool;
    } catch (error) {
      console.error('Error creating target database pool:', error);
      throw error;
    }
  }

  async getSourceConnection() {
    if (!this.sourcePool) {
      await this.initializeSourceConnection();
    }
    return await this.sourcePool.getConnection();
  }

  async getTargetConnection() {
    if (!this.targetPool) {
      await this.initializeTargetConnection();
    }
    return await this.targetPool.getConnection();
  }

  async closeAllConnections() {
    try {
      if (this.sourcePool) {
        await this.sourcePool.close();
        console.log('Source database pool closed');
      }
      if (this.targetPool) {
        await this.targetPool.close();
        console.log('Target database pool closed');
      }
    } catch (error) {
      console.error('Error closing database pools:', error);
    }
  }

  async testConnections() {
    try {
      const sourceConn = await this.getSourceConnection();
      await sourceConn.execute('SELECT 1 FROM DUAL');
      await sourceConn.close();
      console.log('Source database connection test successful');

      const targetConn = await this.getTargetConnection();
      await targetConn.execute('SELECT 1 FROM DUAL');
      await targetConn.close();
      console.log('Target database connection test successful');

      return true;
    } catch (error) {
      console.error('Database connection test failed:', error);
      return false;
    }
  }
}

module.exports = new DatabaseManager();
