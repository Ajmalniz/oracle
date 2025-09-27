const cron = require('node-cron');
const dbManager = require('../config/database');
const config = require('../config/config');
const logger = require('../utils/logger');

class ReplicationService {
  constructor() {
    this.isRunning = false;
    this.lastSyncTime = null;
    this.syncInterval = null;
    this.retryCount = 0;
    this.tablesToReplicate = [
      'users',
      'transactions',
      'orders',
      'products',
      'inventory',
      'logs'
    ];
  }

  async start() {
    if (this.isRunning) {
      logger.warn('Replication service is already running');
      return;
    }

    try {
      // Test database connections
      const connectionsOk = await dbManager.testConnections();
      if (!connectionsOk) {
        throw new Error('Database connections failed');
      }

      // Initialize target schema
      await this.initializeTargetSchema();

      // Start replication process
      this.isRunning = true;
      logger.info('Starting replication service...');

      // Initial full sync
      await this.performFullSync();

      // Schedule periodic incremental sync
      this.syncInterval = setInterval(async () => {
        await this.performIncrementalSync();
      }, config.replication.interval);

      logger.info(`Replication service started with ${config.replication.interval}ms interval`);
    } catch (error) {
      logger.error('Failed to start replication service:', error);
      this.isRunning = false;
      throw error;
    }
  }

  async stop() {
    if (!this.isRunning) {
      logger.warn('Replication service is not running');
      return;
    }

    this.isRunning = false;
    if (this.syncInterval) {
      clearInterval(this.syncInterval);
      this.syncInterval = null;
    }

    logger.info('Replication service stopped');
  }

  async initializeTargetSchema() {
    const targetConn = await dbManager.getTargetConnection();
    
    try {
      // Create schema if it doesn't exist
      await targetConn.execute(`
        CREATE USER ${config.database.target.schema} 
        IDENTIFIED BY "${config.database.target.password}"
        DEFAULT TABLESPACE USERS
        TEMPORARY TABLESPACE TEMP
      `);
      
      // Grant necessary privileges
      await targetConn.execute(`GRANT CONNECT, RESOURCE TO ${config.database.target.schema}`);
      await targetConn.execute(`GRANT CREATE TABLE, CREATE VIEW, CREATE SEQUENCE TO ${config.database.target.schema}`);
      
      logger.info(`Target schema ${config.database.target.schema} initialized`);
    } catch (error) {
      if (error.message.includes('name is already used')) {
        logger.info(`Schema ${config.database.target.schema} already exists`);
      } else {
        throw error;
      }
    } finally {
      await targetConn.close();
    }
  }

  async performFullSync() {
    logger.info('Starting full synchronization...');
    
    for (const tableName of this.tablesToReplicate) {
      try {
        await this.syncTable(tableName, true);
        logger.info(`Full sync completed for table: ${tableName}`);
      } catch (error) {
        logger.error(`Full sync failed for table ${tableName}:`, error);
        await this.handleSyncError(tableName, error);
      }
    }

    this.lastSyncTime = new Date();
    logger.info('Full synchronization completed');
  }

  async performIncrementalSync() {
    if (!this.isRunning) return;

    logger.debug('Starting incremental synchronization...');
    
    for (const tableName of this.tablesToReplicate) {
      try {
        await this.syncTable(tableName, false);
        logger.debug(`Incremental sync completed for table: ${tableName}`);
      } catch (error) {
        logger.error(`Incremental sync failed for table ${tableName}:`, error);
        await this.handleSyncError(tableName, error);
      }
    }

    this.lastSyncTime = new Date();
    logger.debug('Incremental synchronization completed');
  }

  async syncTable(tableName, isFullSync = false) {
    const sourceConn = await dbManager.getSourceConnection();
    const targetConn = await dbManager.getTargetConnection();

    try {
      // Check if table exists in source
      const tableExists = await this.checkTableExists(sourceConn, tableName);
      if (!tableExists) {
        logger.warn(`Table ${tableName} does not exist in source database`);
        return;
      }

      // Get table structure
      const tableStructure = await this.getTableStructure(sourceConn, tableName);
      
      // Create table in target if it doesn't exist
      await this.createTableInTarget(targetConn, tableName, tableStructure);

      if (isFullSync) {
        // Full sync: truncate and reload
        await this.fullTableSync(sourceConn, targetConn, tableName, tableStructure);
      } else {
        // Incremental sync: sync only new/changed records
        await this.incrementalTableSync(sourceConn, targetConn, tableName, tableStructure);
      }

    } finally {
      await sourceConn.close();
      await targetConn.close();
    }
  }

  async checkTableExists(connection, tableName) {
    const result = await connection.execute(`
      SELECT COUNT(*) as count 
      FROM user_tables 
      WHERE table_name = UPPER(:tableName)
    `, [tableName]);
    
    return result.rows[0].COUNT > 0;
  }

  async getTableStructure(connection, tableName) {
    const result = await connection.execute(`
      SELECT column_name, data_type, data_length, nullable, data_default
      FROM user_tab_columns 
      WHERE table_name = UPPER(:tableName)
      ORDER BY column_id
    `, [tableName]);

    return result.rows;
  }

  async createTableInTarget(connection, tableName, structure) {
    const schemaName = config.database.target.schema;
    
    // Check if table exists in target
    const tableExists = await this.checkTableExists(connection, tableName);
    if (tableExists) {
      return;
    }

    // Build CREATE TABLE statement
    const columns = structure.map(col => {
      let columnDef = `${col.COLUMN_NAME} ${col.DATA_TYPE}`;
      
      if (col.DATA_TYPE === 'VARCHAR2') {
        columnDef += `(${col.DATA_LENGTH})`;
      }
      
      if (col.NULLABLE === 'N') {
        columnDef += ' NOT NULL';
      }
      
      if (col.DATA_DEFAULT) {
        columnDef += ` DEFAULT ${col.DATA_DEFAULT}`;
      }
      
      return columnDef;
    }).join(', ');

    const createTableSQL = `
      CREATE TABLE ${schemaName}.${tableName} (
        ${columns}
      )
    `;

    await connection.execute(createTableSQL);
    logger.info(`Table ${tableName} created in target schema`);
  }

  async fullTableSync(sourceConn, targetConn, tableName, structure) {
    const schemaName = config.database.target.schema;
    
    // Truncate target table
    await targetConn.execute(`TRUNCATE TABLE ${schemaName}.${tableName}`);

    // Get all data from source
    const sourceResult = await sourceConn.execute(`SELECT * FROM ${tableName}`);
    
    if (sourceResult.rows.length === 0) {
      logger.info(`No data to sync for table ${tableName}`);
      return;
    }

    // Insert data into target in batches
    await this.insertDataInBatches(targetConn, tableName, sourceResult.rows, structure);
    
    logger.info(`Full sync completed for ${tableName}: ${sourceResult.rows.length} records`);
  }

  async incrementalTableSync(sourceConn, targetConn, tableName, structure) {
    const schemaName = config.database.target.schema;
    
    // Get last sync time for this table
    const lastSync = this.lastSyncTime || new Date(Date.now() - 24 * 60 * 60 * 1000); // Default to 24 hours ago
    
    // Check if table has timestamp columns for incremental sync
    const hasTimestamp = structure.some(col => 
      col.DATA_TYPE === 'TIMESTAMP' || col.COLUMN_NAME.toLowerCase().includes('created') || 
      col.COLUMN_NAME.toLowerCase().includes('updated') || col.COLUMN_NAME.toLowerCase().includes('modified')
    );

    if (!hasTimestamp) {
      // If no timestamp column, do full sync
      await this.fullTableSync(sourceConn, targetConn, tableName, structure);
      return;
    }

    // Find the best timestamp column
    const timestampColumn = structure.find(col => 
      col.COLUMN_NAME.toLowerCase().includes('updated') || 
      col.COLUMN_NAME.toLowerCase().includes('modified')
    ) || structure.find(col => 
      col.COLUMN_NAME.toLowerCase().includes('created')
    );

    if (!timestampColumn) {
      logger.warn(`No suitable timestamp column found for incremental sync of ${tableName}`);
      return;
    }

    // Get new/updated records from source
    const sourceResult = await sourceConn.execute(`
      SELECT * FROM ${tableName} 
      WHERE ${timestampColumn.COLUMN_NAME} > :lastSync
      ORDER BY ${timestampColumn.COLUMN_NAME}
    `, [lastSync]);

    if (sourceResult.rows.length === 0) {
      logger.debug(`No new records to sync for table ${tableName}`);
      return;
    }

    // Insert/update data in target
    await this.upsertDataInBatches(targetConn, tableName, sourceResult.rows, structure);
    
    logger.info(`Incremental sync completed for ${tableName}: ${sourceResult.rows.length} records`);
  }

  async insertDataInBatches(connection, tableName, data, structure) {
    const schemaName = config.database.target.schema;
    const batchSize = config.replication.batchSize;
    
    for (let i = 0; i < data.length; i += batchSize) {
      const batch = data.slice(i, i + batchSize);
      const columns = structure.map(col => col.COLUMN_NAME);
      const placeholders = columns.map(() => '?').join(', ');
      
      const insertSQL = `
        INSERT INTO ${schemaName}.${tableName} (${columns.join(', ')})
        VALUES (${placeholders})
      `;

      try {
        await connection.executeMany(insertSQL, batch);
        await connection.commit();
      } catch (error) {
        logger.error(`Error inserting batch for ${tableName}:`, error);
        throw error;
      }
    }
  }

  async upsertDataInBatches(connection, tableName, data, structure) {
    const schemaName = config.database.target.schema;
    const batchSize = config.replication.batchSize;
    
    // For simplicity, we'll use MERGE statement for upsert
    // This assumes there's a primary key or unique identifier
    const primaryKeyColumn = structure.find(col => 
      col.COLUMN_NAME.toLowerCase().includes('id') || 
      col.COLUMN_NAME.toLowerCase().includes('key')
    );

    if (!primaryKeyColumn) {
      // If no primary key, just insert
      await this.insertDataInBatches(connection, tableName, data, structure);
      return;
    }

    for (let i = 0; i < data.length; i += batchSize) {
      const batch = data.slice(i, i + batchSize);
      
      for (const row of batch) {
        try {
          await this.upsertSingleRecord(connection, tableName, row, structure, primaryKeyColumn);
        } catch (error) {
          logger.error(`Error upserting record for ${tableName}:`, error);
          // Continue with next record
        }
      }
      
      await connection.commit();
    }
  }

  async upsertSingleRecord(connection, tableName, record, structure, primaryKeyColumn) {
    const schemaName = config.database.target.schema;
    const columns = structure.map(col => col.COLUMN_NAME);
    const values = columns.map(col => record[col] || null);
    
    // Build MERGE statement
    const updateColumns = columns.filter(col => col !== primaryKeyColumn.COLUMN_NAME);
    const updateClause = updateColumns.map(col => `${col} = :${col}`).join(', ');
    const insertColumns = columns.join(', ');
    const insertValues = columns.map(col => `:${col}`).join(', ');
    
    const mergeSQL = `
      MERGE INTO ${schemaName}.${tableName} t
      USING (SELECT :${primaryKeyColumn.COLUMN_NAME} as ${primaryKeyColumn.COLUMN_NAME} FROM DUAL) s
      ON (t.${primaryKeyColumn.COLUMN_NAME} = s.${primaryKeyColumn.COLUMN_NAME})
      WHEN MATCHED THEN
        UPDATE SET ${updateClause}
      WHEN NOT MATCHED THEN
        INSERT (${insertColumns}) VALUES (${insertValues})
    `;

    const bindVars = {};
    columns.forEach(col => {
      bindVars[col] = record[col] || null;
    });

    await connection.execute(mergeSQL, bindVars);
  }

  async handleSyncError(tableName, error) {
    this.retryCount++;
    
    if (this.retryCount <= config.replication.maxRetries) {
      logger.warn(`Retrying sync for ${tableName} (attempt ${this.retryCount}/${config.replication.maxRetries})`);
      setTimeout(() => {
        this.syncTable(tableName, false);
      }, 5000 * this.retryCount); // Exponential backoff
    } else {
      logger.error(`Max retries exceeded for ${tableName}. Stopping sync for this table.`);
      this.retryCount = 0;
    }
  }

  getStatus() {
    return {
      isRunning: this.isRunning,
      lastSyncTime: this.lastSyncTime,
      tablesToReplicate: this.tablesToReplicate,
      retryCount: this.retryCount
    };
  }
}

module.exports = ReplicationService;
