const db = require('../services/database');

class ReportService {
  /**
   * 获取综合数据大屏 (后台首页)
   */
  async getDashboardOverview(period = 'today') {
    let dateCondition = '';
    const params = [];

    if (period === 'today') {
      dateCondition = 'DATE(created_at) = CURDATE()';
    } else if (period === 'week') {
      dateCondition = 'created_at >= DATE_SUB(NOW(), INTERVAL 7 DAY)';
    } else if (period === 'month') {
      dateCondition = 'created_at >= DATE_SUB(NOW(), INTERVAL 30 DAY)';
    } else if (period === 'all') {
      dateCondition = '1=1';
    }

    // 用户统计
    const userStatsSql = `
      SELECT 
        COUNT(*) as total_users,
        SUM(CASE WHEN status = 1 THEN 1 ELSE 0 END) as active_users,
        SUM(CASE WHEN risk_level >= 2 THEN 1 ELSE 0 END) as high_risk_users,
        ${dateCondition ? `SUM(CASE WHEN ${dateCondition.replace('WHERE ', '')} THEN 1 ELSE 0 END) as new_users` : '0 as new_users'}
      FROM users
    `;
    const userStats = await db.query(userStatsSql, params);

    // 投注统计
    const betWhereClause = dateCondition ? `WHERE ${dateCondition}` : '';
    const betStatsSql = `
      SELECT
        COUNT(*) as total_bets,
        COUNT(DISTINCT user_id) as betting_users,
        SUM(amount) as total_bet_amount,
        SUM(payout) as total_payout,
        SUM(platform_profit) as platform_profit,
        ROUND((SUM(CASE WHEN status = 1 THEN 1 ELSE 0 END) / COUNT(*)) * 100, 2) as win_rate
      FROM bets
      ${betWhereClause}
    `;
    const betStats = await db.query(betStatsSql, params);

    // 充值提现统计
    const transStatsSql = `
      SELECT
        SUM(CASE WHEN type = 1 THEN amount ELSE 0 END) as total_deposit,
        COUNT(CASE WHEN type = 1 THEN 1 END) as deposit_count,
        SUM(CASE WHEN type = 2 THEN amount ELSE 0 END) as total_withdraw,
        COUNT(CASE WHEN type = 2 THEN 1 END) as withdraw_count
      FROM transactions
      WHERE 1=1 ${dateCondition ? `AND ${dateCondition.replace('WHERE ', '')}` : ''}
    `;
    const transStats = await db.query(transStatsSql, params);

    // 实时在线用户 (最近5分钟有操作的)
    const onlineSql = `
      SELECT COUNT(DISTINCT user_id) as online_users
      FROM bets
      WHERE created_at >= DATE_SUB(NOW(), INTERVAL 5 MINUTE)
    `;
    const onlineStats = await db.query(onlineSql);

    return {
      users: userStats[0],
      bets: betStats[0],
      transactions: transStats[0],
      online: onlineStats[0]
    };
  }

  /**
   * 盈亏日报表 (按日期范围)
   */
  async getProfitReport(startDate, endDate) {
    const sql = `
      SELECT 
        DATE(created_at) as stat_date,
        COUNT(*) as total_bets,
        COUNT(DISTINCT user_id) as unique_users,
        SUM(amount) as total_bet_amount,
        SUM(payout) as total_payout,
        SUM(platform_profit) as platform_profit,
        ROUND((SUM(CASE WHEN status = 1 THEN 1 ELSE 0 END) / COUNT(*)) * 100, 2) as win_rate,
        AVG(amount) as avg_bet_amount
      FROM bets
      WHERE DATE(created_at) BETWEEN ? AND ?
      GROUP BY DATE(created_at)
      ORDER BY stat_date DESC
    `;

    return await db.query(sql, [startDate, endDate]);
  }

  /**
   * 用户输赢排行榜
   */
  async getUserProfitLeaderboard(period = 'all', limit = 100) {
    let dateCondition = '';
    const params = [limit];

    if (period === 'today') {
      dateCondition = 'DATE(b.created_at) = CURDATE()';
    } else if (period === 'week') {
      dateCondition = 'b.created_at >= DATE_SUB(NOW(), INTERVAL 7 DAY)';
    } else if (period === 'month') {
      dateCondition = 'b.created_at >= DATE_SUB(NOW(), INTERVAL 30 DAY)';
    }

    const whereClause = dateCondition ? `WHERE ${dateCondition}` : '';

    const sql = `
      SELECT 
        u.id,
        u.telegram_id,
        u.username,
        COUNT(b.id) as bet_count,
        SUM(b.amount) as total_bet,
        SUM(b.payout) as total_payout,
        SUM(b.profit) as net_profit,
        SUM(b.platform_profit) as platform_profit,
        ROUND((SUM(CASE WHEN b.status = 1 THEN 1 ELSE 0 END) / COUNT(b.id)) * 100, 2) as win_rate,
        u.balance,
        u.risk_level
      FROM users u
      INNER JOIN bets b ON u.id = b.user_id
      ${whereClause}
      GROUP BY u.id
      ORDER BY net_profit DESC
      LIMIT ?
    `;

    return await db.query(sql, params);
  }

  /**
   * 游戏类型分析报表
   */
  async getGameTypeAnalysis(startDate, endDate) {
    const sql = `
      SELECT 
        bet_type,
        COUNT(*) as bet_count,
        SUM(amount) as total_amount,
        SUM(payout) as total_payout,
        SUM(platform_profit) as platform_profit,
        ROUND((SUM(CASE WHEN status = 1 THEN 1 ELSE 0 END) / COUNT(*)) * 100, 2) as win_rate,
        AVG(amount) as avg_bet
      FROM bets
      WHERE DATE(created_at) BETWEEN ? AND ?
      GROUP BY bet_type
      ORDER BY total_amount DESC
    `;

    return await db.query(sql, [startDate, endDate]);
  }

  /**
   * 时间段投注趋势 (小时级)
   */
  async getBetTrendByHour(date) {
    const sql = `
      SELECT 
        HOUR(created_at) as hour,
        COUNT(*) as bet_count,
        SUM(amount) as total_amount,
        SUM(platform_profit) as platform_profit,
        COUNT(DISTINCT user_id) as unique_users
      FROM bets
      WHERE DATE(created_at) = ?
      GROUP BY HOUR(created_at)
      ORDER BY hour
    `;

    // 补全 24 小时数据
    const rows = await db.query(sql, [date]);
    const hourlyData = Array(24).fill(null).map((_, i) => ({
      hour: i,
      bet_count: 0,
      total_amount: 0,
      platform_profit: 0,
      unique_users: 0
    }));

    rows.forEach(row => {
      hourlyData[row.hour] = row;
    });

    return hourlyData;
  }

  /**
   * 大额投注监控报表
   */
  async getLargeBetReport(threshold = 1000, limit = 100) {
    const sql = `
      SELECT 
        b.id,
        b.period,
        u.telegram_id,
        u.username,
        b.bet_type,
        b.bet_content,
        b.amount,
        b.odds,
        b.potential_win,
        b.status,
        b.payout,
        b.platform_profit,
        b.created_at,
        u.risk_level
      FROM bets b
      INNER JOIN users u ON b.user_id = u.id
      WHERE b.amount >= ?
      ORDER BY b.created_at DESC
      LIMIT ?
    `;

    return await db.query(sql, [threshold, limit]);
  }

  /**
   * 代理佣金结算报表
   */
  async getAgentCommissionReport(agentId, startDate, endDate) {
    const sql = `
      SELECT 
        u.id as agent_id,
        u.username as agent_name,
        COUNT(DISTINCT b.user_id) as referred_users,
        SUM(b.amount) as total_bet,
        SUM(b.platform_profit) as platform_profit,
        ROUND(SUM(b.platform_profit) * 0.3, 2) as commission_30_percent,
        ROUND(SUM(b.platform_profit) * 0.5, 2) as commission_50_percent
      FROM users u
      LEFT JOIN bets b ON b.user_id IN (
        SELECT id FROM users WHERE telegram_id IN (
          SELECT telegram_id FROM users WHERE role = 1 AND id = ?
        )
      )
      WHERE u.role = 1 AND u.id = ?
      AND DATE(b.created_at) BETWEEN ? AND ?
      GROUP BY u.id
    `;

    return await db.query(sql, [agentId, agentId, startDate, endDate]);
  }

  /**
   * 充值提现明细报表
   */
  async getTransactionReport(filters = {}) {
    const { type, startDate, endDate, userId, page = 1, limit = 50 } = filters;
    const offset = (page - 1) * limit;

    let whereClause = 'WHERE 1=1';
    const params = [];

    if (type) {
      whereClause += ' AND t.type = ?';
      params.push(type);
    }

    if (startDate && endDate) {
      whereClause += ' AND DATE(t.created_at) BETWEEN ? AND ?';
      params.push(startDate, endDate);
    }

    if (userId) {
      whereClause += ' AND t.user_id = ?';
      params.push(userId);
    }

    // 总数
    const countSql = `SELECT COUNT(*) as total FROM transactions t ${whereClause}`;
    const countResult = await db.query(countSql, params);
    const total = countResult[0].total;

    // 明细
    const sql = `
      SELECT 
        t.id,
        t.user_id,
        u.username,
        u.telegram_id,
        t.type,
        t.amount,
        t.balance_before,
        t.balance_after,
        t.biz_type,
        t.biz_id,
        t.remark,
        t.created_at
      FROM transactions t
      LEFT JOIN users u ON t.user_id = u.id
      ${whereClause}
      ORDER BY t.created_at DESC
      LIMIT ? OFFSET ?
    `;

    const records = await db.query(sql, [...params, limit, offset]);

    return {
      data: records,
      pagination: {
        page: parseInt(page),
        limit: parseInt(limit),
        total,
        totalPages: Math.ceil(total / limit)
      }
    };
  }

  /**
   * 生成每日统计 (定时任务调用)
   */
  async generateDailyStats(date) {
    const targetDate = date || new Date().toISOString().split('T')[0];

    const sql = `
      INSERT INTO daily_stats 
      (stat_date, new_users, active_users, total_bet_amount, total_bet_count, 
       total_payout, platform_profit, total_deposit, total_withdraw, 
       deposit_count, withdraw_count)
      SELECT 
        ? as stat_date,
        (SELECT COUNT(*) FROM users WHERE DATE(created_at) = ?) as new_users,
        (SELECT COUNT(DISTINCT user_id) FROM bets WHERE DATE(created_at) = ?) as active_users,
        COALESCE((SELECT SUM(amount) FROM bets WHERE DATE(created_at) = ?), 0) as total_bet_amount,
        COALESCE((SELECT COUNT(*) FROM bets WHERE DATE(created_at) = ?), 0) as total_bet_count,
        COALESCE((SELECT SUM(payout) FROM bets WHERE DATE(created_at) = ?), 0) as total_payout,
        COALESCE((SELECT SUM(platform_profit) FROM bets WHERE DATE(created_at) = ?), 0) as platform_profit,
        COALESCE((SELECT SUM(amount) FROM transactions WHERE type = 1 AND DATE(created_at) = ?), 0) as total_deposit,
        COALESCE((SELECT SUM(amount) FROM transactions WHERE type = 2 AND DATE(created_at) = ?), 0) as total_withdraw,
        COALESCE((SELECT COUNT(*) FROM transactions WHERE type = 1 AND DATE(created_at) = ?), 0) as deposit_count,
        COALESCE((SELECT COUNT(*) FROM transactions WHERE type = 2 AND DATE(created_at) = ?), 0) as withdraw_count
      FROM DUAL
      ON DUPLICATE KEY UPDATE
        new_users = VALUES(new_users),
        active_users = VALUES(active_users),
        total_bet_amount = VALUES(total_bet_amount),
        total_bet_count = VALUES(total_bet_count),
        total_payout = VALUES(total_payout),
        platform_profit = VALUES(platform_profit),
        total_deposit = VALUES(total_deposit),
        total_withdraw = VALUES(total_withdraw),
        deposit_count = VALUES(deposit_count),
        withdraw_count = VALUES(withdraw_count)
    `;

    await db.query(sql, Array(11).fill(targetDate));
  }
}

module.exports = new ReportService();
