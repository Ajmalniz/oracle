const bcrypt = require('bcryptjs');
const dbManager = require('../config/database');
const config = require('../config/config');
const logger = require('../utils/logger');

class User {
  constructor(userData) {
    this.id = userData.id;
    this.username = userData.username;
    this.email = userData.email;
    this.password = userData.password;
    this.role = userData.role || 'user';
    this.isActive = userData.isActive !== undefined ? userData.isActive : true;
    this.createdAt = userData.createdAt;
    this.updatedAt = userData.updatedAt;
    this.lastLogin = userData.lastLogin;
  }

  async save() {
    const connection = await dbManager.getTargetConnection();
    const schemaName = config.database.target.schema;
    
    try {
      if (this.id) {
        // Update existing user
        const updateSQL = `
          UPDATE ${schemaName}.users 
          SET username = :username, email = :email, role = :role, 
              is_active = :isActive, updated_at = SYSDATE
          WHERE id = :id
        `;
        
        await connection.execute(updateSQL, {
          id: this.id,
          username: this.username,
          email: this.email,
          role: this.role,
          isActive: this.isActive ? 1 : 0
        });
      } else {
        // Create new user
        const insertSQL = `
          INSERT INTO ${schemaName}.users 
          (username, email, password, role, is_active, created_at, updated_at)
          VALUES (:username, :email, :password, :role, :isActive, SYSDATE, SYSDATE)
          RETURNING id INTO :id
        `;
        
        const result = await connection.execute(insertSQL, {
          username: this.username,
          email: this.email,
          password: this.password,
          role: this.role,
          isActive: this.isActive ? 1 : 0,
          id: { type: dbManager.oracledb.NUMBER, dir: dbManager.oracledb.BIND_OUT }
        });
        
        this.id = result.outBinds.id[0];
      }
      
      await connection.commit();
      logger.info(`User ${this.username} saved successfully`);
      return this;
    } catch (error) {
      await connection.rollback();
      logger.error('Error saving user:', error);
      throw error;
    } finally {
      await connection.close();
    }
  }

  async setPassword(password) {
    this.password = await bcrypt.hash(password, config.security.bcryptRounds);
  }

  async validatePassword(password) {
    return await bcrypt.compare(password, this.password);
  }

  async updateLastLogin() {
    const connection = await dbManager.getTargetConnection();
    const schemaName = config.database.target.schema;
    
    try {
      const updateSQL = `
        UPDATE ${schemaName}.users 
        SET last_login = SYSDATE 
        WHERE id = :id
      `;
      
      await connection.execute(updateSQL, { id: this.id });
      await connection.commit();
      this.lastLogin = new Date();
    } catch (error) {
      logger.error('Error updating last login:', error);
      throw error;
    } finally {
      await connection.close();
    }
  }

  toJSON() {
    const { password, ...userWithoutPassword } = this;
    return userWithoutPassword;
  }

  static async findById(id) {
    const connection = await dbManager.getTargetConnection();
    const schemaName = config.database.target.schema;
    
    try {
      const result = await connection.execute(`
        SELECT * FROM ${schemaName}.users WHERE id = :id
      `, { id });
      
      if (result.rows.length === 0) {
        return null;
      }
      
      return new User(result.rows[0]);
    } catch (error) {
      logger.error('Error finding user by ID:', error);
      throw error;
    } finally {
      await connection.close();
    }
  }

  static async findByUsername(username) {
    const connection = await dbManager.getTargetConnection();
    const schemaName = config.database.target.schema;
    
    try {
      const result = await connection.execute(`
        SELECT * FROM ${schemaName}.users WHERE username = :username
      `, { username });
      
      if (result.rows.length === 0) {
        return null;
      }
      
      return new User(result.rows[0]);
    } catch (error) {
      logger.error('Error finding user by username:', error);
      throw error;
    } finally {
      await connection.close();
    }
  }

  static async findByEmail(email) {
    const connection = await dbManager.getTargetConnection();
    const schemaName = config.database.target.schema;
    
    try {
      const result = await connection.execute(`
        SELECT * FROM ${schemaName}.users WHERE email = :email
      `, { email });
      
      if (result.rows.length === 0) {
        return null;
      }
      
      return new User(result.rows[0]);
    } catch (error) {
      logger.error('Error finding user by email:', error);
      throw error;
    } finally {
      await connection.close();
    }
  }

  static async findAll(limit = 100, offset = 0) {
    const connection = await dbManager.getTargetConnection();
    const schemaName = config.database.target.schema;
    
    try {
      const result = await connection.execute(`
        SELECT * FROM ${schemaName}.users 
        ORDER BY created_at DESC
        OFFSET :offset ROWS FETCH NEXT :limit ROWS ONLY
      `, { limit, offset });
      
      return result.rows.map(row => new User(row));
    } catch (error) {
      logger.error('Error finding all users:', error);
      throw error;
    } finally {
      await connection.close();
    }
  }

  static async delete(id) {
    const connection = await dbManager.getTargetConnection();
    const schemaName = config.database.target.schema;
    
    try {
      await connection.execute(`
        DELETE FROM ${schemaName}.users WHERE id = :id
      `, { id });
      
      await connection.commit();
      logger.info(`User with ID ${id} deleted successfully`);
      return true;
    } catch (error) {
      await connection.rollback();
      logger.error('Error deleting user:', error);
      throw error;
    } finally {
      await connection.close();
    }
  }

  static async createUsersTable() {
    const connection = await dbManager.getTargetConnection();
    const schemaName = config.database.target.schema;
    
    try {
      // Check if table exists
      const tableExists = await connection.execute(`
        SELECT COUNT(*) as count 
        FROM user_tables 
        WHERE table_name = 'USERS'
      `);
      
      if (tableExists.rows[0].COUNT > 0) {
        logger.info('Users table already exists');
        return;
      }

      // Create users table
      const createTableSQL = `
        CREATE TABLE ${schemaName}.users (
          id NUMBER GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
          username VARCHAR2(50) UNIQUE NOT NULL,
          email VARCHAR2(100) UNIQUE NOT NULL,
          password VARCHAR2(255) NOT NULL,
          role VARCHAR2(20) DEFAULT 'user' CHECK (role IN ('admin', 'user', 'viewer')),
          is_active NUMBER(1) DEFAULT 1 CHECK (is_active IN (0, 1)),
          created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
          updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
          last_login TIMESTAMP
        )
      `;

      await connection.execute(createTableSQL);
      
      // Create indexes
      await connection.execute(`
        CREATE INDEX idx_users_username ON ${schemaName}.users(username)
      `);
      
      await connection.execute(`
        CREATE INDEX idx_users_email ON ${schemaName}.users(email)
      `);
      
      await connection.execute(`
        CREATE INDEX idx_users_role ON ${schemaName}.users(role)
      `);

      await connection.commit();
      logger.info('Users table created successfully');
    } catch (error) {
      await connection.rollback();
      logger.error('Error creating users table:', error);
      throw error;
    } finally {
      await connection.close();
    }
  }
}

module.exports = User;
