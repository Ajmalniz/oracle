const express = require('express');
const dbManager = require('../config/database');
const config = require('../config/config');
const AuthService = require('../auth/authService');
const logger = require('../utils/logger');

const router = express.Router();

// Get dashboard statistics
router.get('/stats', AuthService.authenticateToken, async (req, res) => {
  try {
    const connection = await dbManager.getTargetConnection();
    const schemaName = config.database.target.schema;
    
    // Get various statistics from replicated tables
    const stats = {};
    
    // Count total records in each replicated table
    const tables = ['users', 'transactions', 'orders', 'products', 'inventory', 'logs'];
    
    for (const table of tables) {
      try {
        const result = await connection.execute(`
          SELECT COUNT(*) as count FROM ${schemaName}.${table}
        `);
        stats[`${table}_count`] = result.rows[0].COUNT;
      } catch (error) {
        // Table might not exist yet
        stats[`${table}_count`] = 0;
      }
    }
    
    // Get recent activity (last 24 hours)
    const recentActivity = await connection.execute(`
      SELECT 
        'users' as table_name,
        COUNT(*) as recent_count
      FROM ${schemaName}.users 
      WHERE created_at >= SYSDATE - 1
      UNION ALL
      SELECT 
        'transactions' as table_name,
        COUNT(*) as recent_count
      FROM ${schemaName}.transactions 
      WHERE created_at >= SYSDATE - 1
    `);
    
    stats.recent_activity = recentActivity.rows;
    
    // Get system health
    stats.last_sync = new Date();
    stats.database_status = 'connected';
    
    await connection.close();
    
    res.json({
      success: true,
      data: stats
    });
  } catch (error) {
    logger.error('Dashboard stats error:', error);
    res.status(500).json({ 
      error: 'Failed to get dashboard statistics', 
      message: error.message 
    });
  }
});

// Get table data with pagination
router.get('/data/:table', AuthService.authenticateToken, async (req, res) => {
  try {
    const { table } = req.params;
    const { page = 1, limit = 50, search = '', sortBy = 'id', sortOrder = 'ASC' } = req.query;
    
    const connection = await dbManager.getTargetConnection();
    const schemaName = config.database.target.schema;
    const offset = (page - 1) * limit;
    
    // Validate table name to prevent SQL injection
    const allowedTables = ['users', 'transactions', 'orders', 'products', 'inventory', 'logs'];
    if (!allowedTables.includes(table)) {
      return res.status(400).json({ error: 'Invalid table name' });
    }
    
    // Build search condition
    let searchCondition = '';
    if (search) {
      // Get table columns to build search
      const columnsResult = await connection.execute(`
        SELECT column_name, data_type 
        FROM user_tab_columns 
        WHERE table_name = UPPER(:tableName)
        AND data_type IN ('VARCHAR2', 'CHAR', 'NUMBER')
      `, { tableName: table });
      
      const searchableColumns = columnsResult.rows.map(col => col.COLUMN_NAME);
      const searchConditions = searchableColumns.map(col => 
        `${col} LIKE :search`
      ).join(' OR ');
      
      if (searchConditions) {
        searchCondition = `WHERE ${searchConditions}`;
      }
    }
    
    // Get total count
    const countResult = await connection.execute(`
      SELECT COUNT(*) as total 
      FROM ${schemaName}.${table} 
      ${searchCondition}
    `, search ? { search: `%${search}%` } : {});
    
    const total = countResult.rows[0].TOTAL;
    
    // Get paginated data
    const dataResult = await connection.execute(`
      SELECT * FROM (
        SELECT a.*, ROWNUM rnum FROM (
          SELECT * FROM ${schemaName}.${table} 
          ${searchCondition}
          ORDER BY ${sortBy} ${sortOrder}
        ) a WHERE ROWNUM <= :endRow
      ) WHERE rnum > :startRow
    `, {
      endRow: offset + parseInt(limit),
      startRow: offset,
      ...(search ? { search: `%${search}%` } : {})
    });
    
    await connection.close();
    
    res.json({
      success: true,
      data: {
        records: dataResult.rows,
        pagination: {
          page: parseInt(page),
          limit: parseInt(limit),
          total,
          pages: Math.ceil(total / limit)
        }
      }
    });
  } catch (error) {
    logger.error('Dashboard data error:', error);
    res.status(500).json({ 
      error: 'Failed to get table data', 
      message: error.message 
    });
  }
});

// Get real-time updates via WebSocket
router.get('/realtime', AuthService.authenticateToken, (req, res) => {
  // This endpoint would be used to establish WebSocket connection
  // The actual WebSocket handling would be in the main server file
  res.json({
    success: true,
    message: 'WebSocket endpoint ready',
    wsUrl: `ws://localhost:${config.port}/ws`
  });
});

// Get replication status
router.get('/replication-status', AuthService.authenticateToken, AuthService.requireRole(['admin']), async (req, res) => {
  try {
    // This would get the actual replication service status
    // For now, return mock data
    res.json({
      success: true,
      data: {
        isRunning: true,
        lastSyncTime: new Date(),
        tablesToReplicate: ['users', 'transactions', 'orders', 'products', 'inventory', 'logs'],
        retryCount: 0,
        nextSyncIn: 5000 // milliseconds
      }
    });
  } catch (error) {
    logger.error('Replication status error:', error);
    res.status(500).json({ 
      error: 'Failed to get replication status', 
      message: error.message 
    });
  }
});

// Export data
router.get('/export/:table', AuthService.authenticateToken, AuthService.requireRole(['admin', 'user']), async (req, res) => {
  try {
    const { table } = req.params;
    const { format = 'json' } = req.query;
    
    const connection = await dbManager.getTargetConnection();
    const schemaName = config.database.target.schema;
    
    // Validate table name
    const allowedTables = ['users', 'transactions', 'orders', 'products', 'inventory', 'logs'];
    if (!allowedTables.includes(table)) {
      return res.status(400).json({ error: 'Invalid table name' });
    }
    
    const result = await connection.execute(`SELECT * FROM ${schemaName}.${table}`);
    
    await connection.close();
    
    if (format === 'csv') {
      // Convert to CSV format
      const csv = convertToCSV(result.rows);
      res.setHeader('Content-Type', 'text/csv');
      res.setHeader('Content-Disposition', `attachment; filename="${table}_export.csv"`);
      res.send(csv);
    } else {
      // Return as JSON
      res.json({
        success: true,
        data: result.rows,
        count: result.rows.length
      });
    }
  } catch (error) {
    logger.error('Export error:', error);
    res.status(500).json({ 
      error: 'Export failed', 
      message: error.message 
    });
  }
});

// Helper function to convert data to CSV
function convertToCSV(data) {
  if (data.length === 0) return '';
  
  const headers = Object.keys(data[0]);
  const csvContent = [
    headers.join(','),
    ...data.map(row => 
      headers.map(header => {
        const value = row[header];
        // Escape commas and quotes in CSV
        if (typeof value === 'string' && (value.includes(',') || value.includes('"'))) {
          return `"${value.replace(/"/g, '""')}"`;
        }
        return value;
      }).join(',')
    )
  ].join('\n');
  
  return csvContent;
}

module.exports = router;
