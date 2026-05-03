import pool from '../config/database.js';

/**
 * User Service - All user-related operations with parameterized queries
 */
export class UserService {
  
  /**
   * Get or create user by Telegram ID
   */
  static async findByTelegramId(telegramId, userData = {}) {
    const [existing] = await pool.query(
      'SELECT * FROM users WHERE telegram_id = ?',
      [telegramId]
    );

    if (existing.length > 0) {
      return existing[0];
    }

    // Create new user
    const [result] = await pool.query(
      `INSERT INTO users (telegram_id, username, first_name, last_name, agent_id) 
       VALUES (?, ?, ?, ?, ?)`,
      [
        telegramId,
        userData.username || null,
        userData.first_name || null,
        userData.last_name || null,
        userData.agent_id || null
      ]
    );

    return { id: result.insertId, telegram_id: telegramId, ...userData };
  }

  /**
   * Get complete user statistics including bet counts and win rates
   */
  static async getUserStats(userId) {
    const [[user]] = await pool.query(
      `SELECT 
        u.*,
        COALESCE(SUM(CASE WHEN b.result = 'win' THEN 1 ELSE 0 END), 0) as actual_win_count,
        COALESCE(SUM(CASE WHEN b.result = 'lose' THEN 1 ELSE 0 END), 0) as actual_loss_count,
        COALESCE(COUNT(b.id), 0) as total_bet_records,
        COALESCE(SUM(b.bet_amount), 0) as calculated_total_bet,
        COALESCE(SUM(b.actual_win), 0) as calculated_total_win,
        COALESCE(SUM(b.profit), 0) as calculated_total_profit
      FROM users u
      LEFT JOIN bets b ON u.id = b.user_id
      WHERE u.id = ?
      GROUP BY u.id`,
      [userId]
    );

    if (!user) return null;

    // Calculate win rate
    const winRate = user.total_bet_records > 0 
      ? ((user.actual_win_count / user.total_bet_records) * 100).toFixed(2)
      : 0;

    return {
      ...user,
      win_rate: parseFloat(winRate),
      loss_rate: parseFloat((100 - winRate).toFixed(2))
    };
  }

  /**
   * Get paginated bet records for a user with complete details
   */
  static async getUserBets(userId, page = 1, limit = 50, filters = {}) {
    const offset = (page - 1) * limit;
    
    let whereClause = 'WHERE b.user_id = ?';
    let params = [userId];

    if (filters.status) {
      whereClause += ' AND b.status = ?';
      params.push(filters.status);
    }

    if (filters.result) {
      whereClause += ' AND b.result = ?';
      params.push(filters.result);
    }

    if (filters.gameType) {
      whereClause += ' AND b.game_type = ?';
      params.push(filters.gameType);
    }

    if (filters.startDate) {
      whereClause += ' AND b.created_at >= ?';
      params.push(filters.startDate);
    }

    if (filters.endDate) {
      whereClause += ' AND b.created_at <= ?';
      params.push(filters.endDate);
    }

    const [[{ total }]] = await pool.query(
      `SELECT COUNT(*) as total FROM bets b ${whereClause}`,
      params
    );

    const [rows] = await pool.query(
      `SELECT 
        b.id,
        b.game_period,
        b.game_type,
        b.bet_amount,
        b.expected_win,
        b.result,
        b.actual_win,
        b.profit,
        b.period_result,
        b.status,
        b.created_at,
        b.settled_at
      FROM bets b
      ${whereClause}
      ORDER BY b.created_at DESC
      LIMIT ? OFFSET ?`,
      [...params, parseInt(limit), parseInt(offset)]
    );

    return {
      data: rows,
      pagination: {
        current_page: page,
        per_page: limit,
        total,
        total_pages: Math.ceil(total / limit),
        has_next: page < Math.ceil(total / limit),
        has_prev: page > 1
      }
    };
  }

  /**
   * Update user balance with transaction logging
   */
  static async updateBalance(userId, amount, type, description = '', referenceId = null, referenceType = null) {
    const connection = await pool.getConnection();
    
    try {
      await connection.query('START TRANSACTION');

      // Get current balance
      const [[user]] = await connection.query(
        'SELECT balance FROM users WHERE id = ? FOR UPDATE',
        [userId]
      );

      if (!user) {
        throw new Error('User not found');
      }

      const balanceBefore = parseFloat(user.balance);
      const balanceAfter = balanceBefore + parseFloat(amount);

      if (balanceAfter < 0) {
        throw new Error('Insufficient balance');
      }

      // Update user balance
      await connection.query(
        'UPDATE users SET balance = ? WHERE id = ?',
        [balanceAfter, userId]
      );

      // Log transaction
      await connection.query(
        `INSERT INTO transactions 
         (user_id, type, amount, balance_before, balance_after, reference_id, reference_type, description, status)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'completed')`,
        [userId, type, amount, balanceBefore, balanceAfter, referenceId, referenceType, description]
      );

      await connection.query('COMMIT');

      return { success: true, balance: balanceAfter };
    } catch (error) {
      await connection.query('ROLLBACK');
      throw error;
    } finally {
      connection.release();
    }
  }

  /**
   * Get all users with pagination and filters
   */
  static async getAllUsers(page = 1, limit = 50, filters = {}) {
    const offset = (page - 1) * limit;
    
    let whereClause = 'WHERE 1=1';
    let params = [];

    if (filters.isBlocked !== undefined) {
      whereClause += ' AND is_blocked = ?';
      params.push(filters.isBlocked ? 1 : 0);
    }

    if (filters.isAgent !== undefined) {
      whereClause += ' AND is_agent = ?';
      params.push(filters.isAgent ? 1 : 0);
    }

    if (filters.minBalance !== undefined) {
      whereClause += ' AND balance >= ?';
      params.push(filters.minBalance);
    }

    if (filters.search) {
      whereClause += ' AND (username LIKE ? OR telegram_id LIKE ?)';
      const searchTerm = `%${filters.search}%`;
      params.push(searchTerm, searchTerm);
    }

    const [[{ total }]] = await pool.query(
      `SELECT COUNT(*) as total FROM users ${whereClause}`,
      params
    );

    const [rows] = await pool.query(
      `SELECT 
        id, telegram_id, username, first_name, last_name,
        balance, total_deposit, total_withdraw, total_bet, total_win, total_loss,
        bet_count, win_count, loss_count, rebate_rate, total_rebate,
        is_vip, vip_level, is_blocked, is_agent, agent_id, commission_rate,
        created_at, last_login_at
      FROM users
      ${whereClause}
      ORDER BY created_at DESC
      LIMIT ? OFFSET ?`,
      [...params, parseInt(limit), parseInt(offset)]
    );

    // Calculate win rates for each user
    const usersWithStats = rows.map(user => ({
      ...user,
      win_rate: user.bet_count > 0 ? ((user.win_count / user.bet_count) * 100).toFixed(2) : 0
    }));

    return {
      data: usersWithStats,
      pagination: {
        current_page: page,
        per_page: limit,
        total,
        total_pages: Math.ceil(total / limit)
      }
    };
  }
}
