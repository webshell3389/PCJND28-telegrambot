import pool from '../config/database.js';

/**
 * Report Service - Comprehensive analytics and reporting
 */
export class ReportService {

  /**
   * Get platform daily summary
   */
  static async getDailySummary(date = null) {
    const targetDate = date || new Date().toISOString().split('T')[0];
    
    const [[summary]] = await pool.query(
      `SELECT 
        COALESCE(SUM(bet_amount), 0) as total_bet_amount,
        COUNT(*) as total_bets,
        COALESCE(SUM(CASE WHEN result = 'win' THEN actual_win ELSE 0 END), 0) as total_payout,
        COALESCE(SUM(profit), 0) as platform_profit,
        COUNT(DISTINCT user_id) as active_users
      FROM bets 
      WHERE DATE(created_at) = ?`,
      [targetDate]
    );

    const [[depositStats]] = await pool.query(
      `SELECT 
        COALESCE(SUM(amount), 0) as total_deposits,
        COUNT(*) as deposit_count
      FROM transactions 
      WHERE type = 'deposit' AND DATE(created_at) = ? AND status = 'completed'`,
      [targetDate]
    );

    const [[withdrawStats]] = await pool.query(
      `SELECT 
        COALESCE(SUM(amount), 0) as total_withdraws,
        COUNT(*) as withdraw_count
      FROM transactions 
      WHERE type = 'withdraw' AND DATE(created_at) = ? AND status = 'completed'`,
      [targetDate]
    );

    return {
      date: targetDate,
      ...summary,
      ...depositStats,
      ...withdrawStats,
      net_flow: parseFloat(depositStats.total_deposits) - parseFloat(withdrawStats.total_withdraws)
    };
  }

  /**
   * Get user profit/loss ranking
   */
  static async getUserProfitRanking(period = 'today', limit = 50) {
    let dateCondition;
    const today = new Date().toISOString().split('T')[0];
    
    switch (period) {
      case 'today':
        dateCondition = 'DATE(b.created_at) = ?';
        break;
      case 'week':
        dateCondition = 'b.created_at >= DATE_SUB(?, INTERVAL 7 DAY)';
        break;
      case 'month':
        dateCondition = 'b.created_at >= DATE_SUB(?, INTERVAL 30 DAY)';
        break;
      case 'all':
        dateCondition = '1=1';
        break;
      default:
        dateCondition = 'DATE(b.created_at) = ?';
    }

    const params = period === 'all' ? [limit] : [today, limit];

    const [rankings] = await pool.query(
      `SELECT 
        u.id,
        u.telegram_id,
        u.username,
        u.first_name,
        COUNT(b.id) as bet_count,
        SUM(b.bet_amount) as total_bet,
        SUM(b.actual_win) as total_win,
        SUM(b.profit) as net_profit,
        ROUND((SUM(CASE WHEN b.result = 'win' THEN 1 ELSE 0 END) / COUNT(b.id)) * 100, 2) as win_rate
      FROM users u
      INNER JOIN bets b ON u.id = b.user_id
      WHERE ${dateCondition} AND b.status = 'settled'
      GROUP BY u.id
      ORDER BY net_profit DESC
      LIMIT ?`,
      params
    );

    return rankings;
  }

  /**
   * Get game type statistics
   */
  static async getGameTypeStats(date = null) {
    const dateCondition = date ? 'DATE(b.created_at) = ?' : '1=1';
    const params = date ? [date] : [];

    const [stats] = await pool.query(
      `SELECT 
        b.game_type,
        COUNT(*) as bet_count,
        SUM(b.bet_amount) as total_bet,
        SUM(b.actual_win) as total_payout,
        SUM(b.profit) as platform_profit,
        ROUND((SUM(CASE WHEN b.result = 'win' THEN 1 ELSE 0 END) / COUNT(*)) * 100, 2) as player_win_rate
      FROM bets b
      WHERE ${dateCondition} AND b.status = 'settled'
      GROUP BY b.game_type
      ORDER BY total_bet DESC`,
      params
    );

    return stats;
  }

  /**
   * Get hourly betting trend for a specific day
   */
  static async getHourlyTrend(date = null) {
    const targetDate = date || new Date().toISOString().split('T')[0];

    const [trends] = await pool.query(
      `SELECT 
        HOUR(created_at) as hour,
        COUNT(*) as bet_count,
        SUM(bet_amount) as total_bet,
        SUM(actual_win) as total_payout,
        SUM(profit) as platform_profit,
        COUNT(DISTINCT user_id) as unique_users
      FROM bets 
      WHERE DATE(created_at) = ?
      GROUP BY HOUR(created_at)
      ORDER BY hour`,
      [targetDate]
    );

    // Fill in missing hours
    const hourlyData = [];
    for (let i = 0; i < 24; i++) {
      const existing = trends.find(t => t.hour === i);
      hourlyData.push({
        hour: i,
        bet_count: existing ? existing.bet_count : 0,
        total_bet: existing ? parseFloat(existing.total_bet) : 0,
        total_payout: existing ? parseFloat(existing.total_payout) : 0,
        platform_profit: existing ? parseFloat(existing.platform_profit) : 0,
        unique_users: existing ? existing.unique_users : 0
      });
    }

    return hourlyData;
  }

  /**
   * Get large bet monitoring (risk control)
   */
  static async getLargeBets(threshold = 1000, date = null) {
    const dateCondition = date ? 'DATE(b.created_at) = ?' : '1=1';
    const params = date ? [date, threshold] : [threshold];

    const [largeBets] = await pool.query(
      `SELECT 
        b.id,
        b.game_period,
        b.game_type,
        b.bet_amount,
        b.expected_win,
        b.result,
        b.actual_win,
        b.profit,
        b.created_at,
        u.telegram_id,
        u.username,
        u.balance as current_balance
      FROM bets b
      INNER JOIN users u ON b.user_id = u.id
      WHERE ${dateCondition} AND b.bet_amount >= ?
      ORDER BY b.bet_amount DESC`,
      params
    );

    return largeBets;
  }

  /**
   * Get agent commission report
   */
  static async getAgentCommissionReport(agentId = null, date = null) {
    const agentCondition = agentId ? 'u.agent_id = ?' : 'u.agent_id IS NOT NULL';
    const params = agentId ? [agentId] : [];

    if (date) {
      params.push(date);
    }

    const dateCondition = date ? 'AND DATE(b.created_at) = ?' : '';

    const [report] = await pool.query(
      `SELECT 
        u.id as agent_id,
        u.telegram_id,
        u.username,
        u.commission_rate,
        COUNT(DISTINCT sub_u.id) as subordinate_count,
        COALESCE(SUM(sub_b.bet_amount), 0) as total_subordinate_bet,
        COALESCE(SUM(sub_b.profit), 0) as total_subordinate_loss,
        COALESCE(SUM(sub_b.bet_amount) * u.commission_rate, 0) as estimated_commission
      FROM users u
      LEFT JOIN users sub_u ON u.id = sub_u.agent_id
      LEFT JOIN bets sub_b ON sub_u.id = sub_b.user_id AND sub_b.status = 'settled' ${dateCondition}
      WHERE ${agentCondition}
      GROUP BY u.id
      ORDER BY estimated_commission DESC`,
      params
    );

    return report;
  }

  /**
   * Get deposit/withdraw analysis
   */
  static async getTransactionAnalysis(startDate, endDate) {
    const [deposits] = await pool.query(
      `SELECT 
        DATE(created_at) as date,
        COUNT(*) as count,
        SUM(amount) as total,
        AVG(amount) as avg_amount
      FROM transactions
      WHERE type = 'deposit' 
        AND status = 'completed'
        AND DATE(created_at) BETWEEN ? AND ?
      GROUP BY DATE(created_at)
      ORDER BY date`,
      [startDate, endDate]
    );

    const [withdraws] = await pool.query(
      `SELECT 
        DATE(created_at) as date,
        COUNT(*) as count,
        SUM(amount) as total,
        AVG(amount) as avg_amount
      FROM transactions
      WHERE type = 'withdraw' 
        AND status = 'completed'
        AND DATE(created_at) BETWEEN ? AND ?
      GROUP BY DATE(created_at)
      ORDER BY date`,
      [startDate, endDate]
    );

    return { deposits, withdraws };
  }

  /**
   * Get real-time platform overview
   */
  static async getRealTimeOverview() {
    const [[overview]] = await pool.query(
      `SELECT 
        (SELECT COUNT(*) FROM users WHERE is_blocked = 0) as total_users,
        (SELECT COUNT(*) FROM users WHERE is_blocked = 0 AND DATE(last_login_at) = CURDATE()) as online_today,
        (SELECT COUNT(*) FROM bets WHERE DATE(created_at) = CURDATE()) as bets_today,
        (SELECT COALESCE(SUM(bet_amount), 0) FROM bets WHERE DATE(created_at) = CURDATE()) as volume_today,
        (SELECT COALESCE(SUM(profit), 0) FROM bets WHERE DATE(created_at) = CURDATE()) as profit_today,
        (SELECT COALESCE(SUM(balance), 0) FROM users WHERE is_blocked = 0) as total_user_balance,
        (SELECT COUNT(*) FROM bets WHERE status = 'pending') as pending_bets`
    );

    return overview;
  }
}
