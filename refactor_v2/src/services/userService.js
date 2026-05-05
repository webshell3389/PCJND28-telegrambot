import pool from '../config/database.js';

/**
 * User management service
 */
export class UserService {
  /**
   * Get or create user by Telegram ID
   */
  static async getOrCreateUser(telegramId, userData = {}) {
    const connection = await pool.getConnection();
    
    try {
      // Try to find existing user
      const [users] = await connection.query(
        'SELECT * FROM users WHERE telegram_id = ?',
        [telegramId]
      );
      
      if (users[0]) {
        // Update last login
        await connection.query(
          'UPDATE users SET last_login_at = NOW() WHERE telegram_id = ?',
          [telegramId]
        );
        return { user: users[0], isNew: false };
      }
      
      // Create new user
      const [result] = await connection.query(
        `INSERT INTO users (telegram_id, username, first_name, last_name, 
         rebate_rate, created_at, last_login_at)
         VALUES (?, ?, ?, ?, 0.0050, NOW(), NOW())`,
        [telegramId, userData.username, userData.firstName, userData.lastName]
      );
      
      const [newUser] = await connection.query(
        'SELECT * FROM users WHERE id = ?',
        [result.insertId]
      );
      
      return { user: newUser[0], isNew: true };
      
    } finally {
      connection.release();
    }
  }
  
  /**
   * Get user balance
   */
  static async getBalance(userId) {
    const [users] = await pool.query(
      'SELECT balance, total_deposit, total_withdraw, total_bet, total_win FROM users WHERE id = ?',
      [userId]
    );
    
    if (!users[0]) {
      throw new Error('User not found');
    }
    
    return users[0];
  }
  
  /**
   * Add balance to user (deposit/admin credit)
   */
  static async addBalance(userId, amount, description = 'Balance adjustment', adminId = null) {
    const connection = await pool.getConnection();
    
    try {
      await connection.query('START TRANSACTION');
      
      // Get current balance
      const [users] = await connection.query(
        'SELECT balance FROM users WHERE id = ? FOR UPDATE',
        [userId]
      );
      
      if (!users[0]) {
        throw new Error('User not found');
      }
      
      const oldBalance = users[0].balance;
      const newBalance = parseFloat(oldBalance) + parseFloat(amount);
      
      // Update balance
      await connection.query(
        'UPDATE users SET balance = ?, total_deposit = total_deposit + ? WHERE id = ?',
        [newBalance, amount, userId]
      );
      
      // Record transaction
      await connection.query(
        `INSERT INTO transactions (user_id, type, amount, balance_before, balance_after,
         description, status, admin_id, created_at)
         VALUES (?, 'deposit', ?, ?, ?, ?, 'completed', ?, NOW())`,
        [userId, amount, oldBalance, newBalance, description, adminId]
      );
      
      await connection.query('COMMIT');
      
      return { success: true, newBalance, oldBalance };
      
    } catch (error) {
      await connection.query('ROLLBACK');
      throw error;
    } finally {
      connection.release();
    }
  }
  
  /**
   * Deduct balance from user (withdrawal)
   */
  static async deductBalance(userId, amount, description = 'Balance deduction', adminId = null) {
    const connection = await pool.getConnection();
    
    try {
      await connection.query('START TRANSACTION');
      
      // Get current balance
      const [users] = await connection.query(
        'SELECT balance FROM users WHERE id = ? FOR UPDATE',
        [userId]
      );
      
      if (!users[0]) {
        throw new Error('User not found');
      }
      
      const oldBalance = users[0].balance;
      
      if (oldBalance < amount) {
        throw new Error('Insufficient balance');
      }
      
      const newBalance = parseFloat(oldBalance) - parseFloat(amount);
      
      // Update balance
      await connection.query(
        'UPDATE users SET balance = ?, total_withdraw = total_withdraw + ? WHERE id = ?',
        [newBalance, amount, userId]
      );
      
      // Record transaction
      await connection.query(
        `INSERT INTO transactions (user_id, type, amount, balance_before, balance_after,
         description, status, admin_id, created_at)
         VALUES (?, 'withdraw', ?, ?, ?, ?, 'completed', ?, NOW())`,
        [userId, amount, oldBalance, newBalance, description, adminId]
      );
      
      await connection.query('COMMIT');
      
      return { success: true, newBalance, oldBalance };
      
    } catch (error) {
      await connection.query('ROLLBACK');
      throw error;
    } finally {
      connection.release();
    }
  }
  
  /**
   * Calculate and distribute rebate to user
   */
  static async distributeRebate(userId, betAmount) {
    const connection = await pool.getConnection();
    
    try {
      await connection.query('START TRANSACTION');
      
      // Get user with rebate rate
      const [users] = await connection.query(
        'SELECT * FROM users WHERE id = ? FOR UPDATE',
        [userId]
      );
      
      if (!users[0]) {
        throw new Error('User not found');
      }
      
      const user = users[0];
      const rebateAmount = parseFloat(betAmount) * parseFloat(user.rebate_rate || 0.005);
      
      // Update user rebate totals
      await connection.query(
        'UPDATE users SET total_rebate = total_rebate + ? WHERE id = ?',
        [rebateAmount, userId]
      );
      
      // Record rebate transaction
      const [currentBalance] = await connection.query(
        'SELECT balance FROM users WHERE id = ?',
        [userId]
      );
      
      const newBalance = parseFloat(currentBalance[0].balance) + rebateAmount;
      
      await connection.query(
        'UPDATE users SET balance = ? WHERE id = ?',
        [newBalance, userId]
      );
      
      await connection.query(
        `INSERT INTO transactions (user_id, type, amount, balance_before, balance_after,
         description, status, created_at)
         VALUES (?, 'rebate', ?, ?, ?, 'Daily rebate', 'completed', NOW())`,
        [userId, rebateAmount, currentBalance[0].balance, newBalance]
      );
      
      await connection.query('COMMIT');
      
      return { success: true, rebateAmount, newBalance };
      
    } catch (error) {
      await connection.query('ROLLBACK');
      throw error;
    } finally {
      connection.release();
    }
  }
  
  /**
   * Get user statistics
   */
  static async getStats(userId) {
    const [stats] = await pool.query(
      `SELECT 
        u.*,
        COUNT(DISTINCT b.id) as total_bets_count,
        COALESCE(SUM(b.bet_amount), 0) as lifetime_bet,
        COALESCE(SUM(CASE WHEN b.result = 'win' THEN b.actual_win ELSE 0 END), 0) as lifetime_win
       FROM users u
       LEFT JOIN bets b ON u.id = b.user_id
       WHERE u.id = ?
       GROUP BY u.id`,
      [userId]
    );
    
    return stats[0];
  }
  
  /**
   * Get all users (for admin)
   */
  static async getAllUsers(limit = 100, offset = 0) {
    const [users] = await pool.query(
      'SELECT * FROM users ORDER BY created_at DESC LIMIT ? OFFSET ?',
      [limit, offset]
    );
    
    const [countResult] = await pool.query('SELECT COUNT(*) as total FROM users');
    
    return {
      users,
      total: countResult[0].total,
      limit,
      offset
    };
  }
  
  /**
   * Block/unblock user
   */
  static async setUserBlocked(userId, blocked) {
    await pool.query(
      'UPDATE users SET is_blocked = ? WHERE id = ?',
      [blocked, userId]
    );
    
    return { success: true, blocked };
  }
  
  /**
   * Set user as VIP
   */
  static async setUserVIP(userId, isVip, vipLevel = 0) {
    await pool.query(
      'UPDATE users SET is_vip = ?, vip_level = ? WHERE id = ?',
      [isVip, vipLevel, userId]
    );
    
    return { success: true, isVip, vipLevel };
  }
}

export default UserService;
