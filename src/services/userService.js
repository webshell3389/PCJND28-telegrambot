const db = require('../services/database');

class UserService {
  /**
   * 获取用户完整统计信息 (重构版)
   * 包含：投注次数、中奖率、盈亏详情等
   */
  async getUserStats(userId, filters = {}) {
    const { startDate, endDate } = filters;
    
    const dateCondition = startDate && endDate 
      ? 'AND b.created_at BETWEEN ? AND ?' 
      : '';
    const params = dateCondition ? [userId, userId, startDate, endDate] : [userId, userId];

    const sql = `
      SELECT 
        u.id,
        u.telegram_id,
        u.username,
        u.balance,
        u.total_deposit,
        u.total_withdraw,
        u.total_bet,
        u.total_win,
        u.total_profit,
        u.bet_count,
        u.win_count,
        u.risk_level,
        u.status,
        u.created_at,
        -- 计算中奖率
        CASE 
          WHEN u.bet_count > 0 THEN ROUND((u.win_count / u.bet_count) * 100, 2)
          ELSE 0 
        END AS win_rate,
        -- 时间段内投注次数
        COUNT(b.id) AS period_bet_count,
        -- 时间段内投注总额
        COALESCE(SUM(b.amount), 0) AS period_bet_amount,
        -- 时间段内中奖次数
        SUM(CASE WHEN b.status = 1 THEN 1 ELSE 0 END) AS period_win_count,
        -- 时间段内实际派奖
        COALESCE(SUM(b.payout), 0) AS period_payout,
        -- 时间段内平台盈亏
        COALESCE(SUM(b.platform_profit), 0) AS period_platform_profit
      FROM users u
      LEFT JOIN bets b ON u.id = b.user_id ${dateCondition}
      WHERE u.id = ?
      GROUP BY u.id
    `;

    const rows = await db.query(sql, params);
    return rows[0] || null;
  }

  /**
   * 获取用户列表 (带分页和完整统计)
   */
  async getUserList(page = 1, limit = 20, filters = {}) {
    const offset = (page - 1) * limit;
    const { status, riskLevel, keyword } = filters;

    let whereClause = 'WHERE 1=1';
    const params = [];

    if (status !== undefined) {
      whereClause += ' AND u.status = ?';
      params.push(status);
    }

    if (riskLevel !== undefined) {
      whereClause += ' AND u.risk_level = ?';
      params.push(riskLevel);
    }

    if (keyword) {
      whereClause += ' AND (u.username LIKE ? OR u.telegram_id LIKE ?)';
      params.push(`%${keyword}%`, `%${keyword}%`);
    }

    // 获取总数
    const countSql = `SELECT COUNT(*) as total FROM users u ${whereClause}`;
    const countResult = await db.query(countSql, params);
    const total = countResult[0].total;

    // 获取用户列表
    const sql = `
      SELECT 
        u.id,
        u.telegram_id,
        u.username,
        u.first_name,
        u.last_name,
        u.balance,
        u.frozen_balance,
        u.total_deposit,
        u.total_withdraw,
        u.total_bet,
        u.total_win,
        u.total_profit,
        u.bet_count,
        u.win_count,
        CASE 
          WHEN u.bet_count > 0 THEN ROUND((u.win_count / u.bet_count) * 100, 2)
          ELSE 0 
        END AS win_rate,
        u.risk_level,
        u.status,
        u.last_login_ip,
        u.created_at,
        u.updated_at
      FROM users u
      ${whereClause}
      ORDER BY u.created_at DESC
      LIMIT ? OFFSET ?
    `;

    const users = await db.query(sql, [...params, limit, offset]);

    return {
      data: users,
      pagination: {
        page: parseInt(page),
        limit: parseInt(limit),
        total,
        totalPages: Math.ceil(total / limit)
      }
    };
  }

  /**
   * 更新用户余额 (使用乐观锁防止并发问题)
   */
  async updateBalance(userId, amount, type, bizType, bizId, txConnection = null) {
    const executeQuery = async (sql, params) => {
      if (txConnection) {
        const [rows] = await txConnection.execute(sql, params);
        return rows;
      }
      return await db.query(sql, params);
    };

    // 获取当前用户信息
    const userSql = 'SELECT balance, version FROM users WHERE id = ? FOR UPDATE';
    const users = await executeQuery(userSql, [userId]);
    
    if (!users || users.length === 0) {
      throw new Error('用户不存在');
    }

    const user = users[0];
    const newBalance = parseFloat(user.balance) + parseFloat(amount);

    if (newBalance < 0) {
      throw new Error('余额不足');
    }

    // 更新余额 (乐观锁检查)
    const updateSql = `
      UPDATE users 
      SET balance = ?, version = version + 1 
      WHERE id = ? AND version = ?
    `;
    
    const result = await executeQuery(updateSql, [newBalance, userId, user.version]);
    
    if (result.affectedRows === 0) {
      throw new Error('并发冲突，请重试');
    }

    // 记录流水
    const transSql = `
      INSERT INTO transactions 
      (user_id, type, amount, balance_before, balance_after, biz_type, biz_id, remark)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `;
    
    await executeQuery(transSql, [
      userId,
      type,
      amount,
      user.balance,
      newBalance,
      bizType,
      bizId,
      `${bizType}操作`
    ]);

    return newBalance;
  }

  /**
   * 获取用户投注排行榜
   */
  async getBetLeaderboard(period = 'all', limit = 50) {
    let dateCondition = '';
    const params = [limit];

    if (period === 'today') {
      dateCondition = 'DATE(created_at) = CURDATE()';
    } else if (period === 'week') {
      dateCondition = 'created_at >= DATE_SUB(NOW(), INTERVAL 7 DAY)';
    } else if (period === 'month') {
      dateCondition = 'created_at >= DATE_SUB(NOW(), INTERVAL 30 DAY)';
    }

    const whereClause = dateCondition ? `WHERE ${dateCondition}` : '';

    const sql = `
      SELECT 
        u.id,
        u.telegram_id,
        u.username,
        COUNT(b.id) AS bet_count,
        SUM(b.amount) AS total_bet,
        SUM(b.payout) AS total_payout,
        SUM(b.platform_profit) AS platform_profit,
        ROUND((SUM(CASE WHEN b.status = 1 THEN 1 ELSE 0 END) / COUNT(b.id)) * 100, 2) AS win_rate
      FROM users u
      INNER JOIN bets b ON u.id = b.user_id
      ${whereClause}
      GROUP BY u.id
      ORDER BY total_bet DESC
      LIMIT ?
    `;

    return await db.query(sql, params);
  }

  /**
   * 风控检查
   */
  async checkUserRisk(userId) {
    const config = require('../config');
    const thresholds = config.riskControl.thresholds;

    // 检查今日大额投注
    const largeBetSql = `
      SELECT COUNT(*) as count 
      FROM bets 
      WHERE user_id = ? 
      AND amount >= ? 
      AND DATE(created_at) = CURDATE()
    `;
    const largeBets = await db.query(largeBetSql, [userId, thresholds.largeBet]);

    // 检查连续亏损
    const lossStreakSql = `
      SELECT COUNT(*) as count 
      FROM (
        SELECT @row := @row + 1 as row_num, status
        FROM bets, (SELECT @row := 0) r
        WHERE user_id = ?
        ORDER BY created_at DESC
        LIMIT 20
      ) t
      WHERE t.status = 2 AND t.row_num <= ?
    `;
    
    // 简化版：检查最近10次是否全输
    const recentLossSql = `
      SELECT COUNT(*) as loss_count 
      FROM bets 
      WHERE user_id = ? 
      AND status = 2 
      ORDER BY created_at DESC 
      LIMIT 10
    `;
    const recentLosses = await db.query(recentLossSql, [userId]);

    // 检查异常胜率
    const winRateSql = `
      SELECT 
        COUNT(*) as total_bets,
        SUM(CASE WHEN status = 1 THEN 1 ELSE 0 END) as wins
      FROM bets 
      WHERE user_id = ? 
      AND DATE(created_at) >= DATE_SUB(CURDATE(), INTERVAL 7 DAY)
    `;
    const winStats = await db.query(winRateSql, [userId]);
    
    let riskLevel = 0;
    const reasons = [];

    if (largeBets[0].count >= 3) {
      riskLevel = Math.max(riskLevel, 2);
      reasons.push('大额投注频繁');
    }

    if (recentLosses[0].loss_count >= 8) {
      riskLevel = Math.max(riskLevel, 1);
      reasons.push('连续亏损');
    }

    if (winStats[0].total_bets >= 10) {
      const winRate = winStats[0].wins / winStats[0].total_bets;
      if (winRate >= thresholds.winRate) {
        riskLevel = Math.max(riskLevel, 2);
        reasons.push('异常高胜率');
      }
    }

    // 更新用户风险等级
    if (riskLevel > 0) {
      await db.query(
        'UPDATE users SET risk_level = ? WHERE id = ?',
        [riskLevel, userId]
      );
    }

    return { riskLevel, reasons };
  }
}

module.exports = new UserService();
