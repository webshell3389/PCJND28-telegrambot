const mysql = require('mysql2/promise');
const config = require('../config');

class Database {
  constructor() {
    this.pool = null;
  }

  async init() {
    this.pool = mysql.createPool({
      host: config.database.host,
      port: config.database.port,
      user: config.database.user,
      password: config.database.password,
      database: config.database.database,
      connectionLimit: config.database.connectionLimit,
      timezone: config.database.timezone,
      charset: 'utf8mb4',
      waitForConnections: true,
      queueLimit: 0
    });

    // 测试连接
    try {
      const connection = await this.pool.getConnection();
      console.log('✅ 数据库连接成功');
      connection.release();
    } catch (error) {
      console.error('❌ 数据库连接失败:', error.message);
      throw error;
    }
  }

  async query(sql, params = []) {
    if (!this.pool) {
      throw new Error('数据库未初始化');
    }
    
    // 参数化查询，防止SQL注入
    const [rows] = await this.pool.execute(sql, params);
    return rows;
  }

  async transaction(callback) {
    if (!this.pool) {
      throw new Error('数据库未初始化');
    }

    const connection = await this.pool.getConnection();
    try {
      await connection.beginTransaction();
      const result = await callback(connection);
      await connection.commit();
      return result;
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }
  }

  async close() {
    if (this.pool) {
      await this.pool.end();
      console.log('数据库连接已关闭');
    }
  }
}

module.exports = new Database();
