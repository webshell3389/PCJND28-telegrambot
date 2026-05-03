const db = require('../services/database');

class BetService {
  /**
   * 下注 (核心业务逻辑)
   * 使用事务确保资金安全
   */
  async placeBet(userId, period, betType, betContent, amount, odds) {
    const config = require('../config');
    
    // 验证投注金额
    if (amount < config.betting.minAmount) {
      throw new Error(`最小下注金额为 ${config.betting.minAmount}`);
    }
    if (amount > config.betting.maxAmount) {
      throw new Error(`最大下注金额为 ${config.betting.maxAmount}`);
    }

    // 计算预期奖金
    const potentialWin = amount * odds;

    return await db.transaction(async (connection) => {
      // 1. 检查用户余额并冻结
      const userSql = 'SELECT balance, frozen_balance, status FROM users WHERE id = ? FOR UPDATE';
      const [users] = await connection.execute(userSql, [userId]);
      
      if (!users || users.length === 0) {
        throw new Error('用户不存在');
      }

      const user = users[0];
      if (user.status !== 1) {
        throw new Error('账户已被封禁');
      }

      const availableBalance = parseFloat(user.balance);
      if (availableBalance < amount) {
        throw new Error('余额不足');
      }

      // 2. 冻结资金
      const newBalance = availableBalance - amount;
      const newFrozenBalance = parseFloat(user.frozen_balance) + amount;

      const updateUserSql = `
        UPDATE users 
        SET balance = ?, frozen_balance = ?, version = version + 1
        WHERE id = ? AND version = ?
      `;
      const [updateResult] = await connection.execute(updateUserSql, [
        newBalance, 
        newFrozenBalance, 
        userId, 
        user.version
      ]);

      if (updateResult.affectedRows === 0) {
        throw new Error('并发冲突，请重试');
      }

      // 3. 记录资金流水 (冻结)
      const transSql = `
        INSERT INTO transactions 
        (user_id, type, amount, balance_before, balance_after, biz_type, biz_id, remark)
        VALUES (?, 3, ?, ?, ?, 'bet', NULL, '下注冻结')
      `;
      await connection.execute(transSql, [
        userId, 
        -amount, 
        user.balance, 
        newBalance
      ]);

      // 4. 创建投注记录
      const betSql = `
        INSERT INTO bets 
        (user_id, period, game_type, bet_type, bet_content, amount, odds, potential_win, status, platform_profit)
        VALUES (?, ?, 'CA28', ?, ?, ?, ?, ?, 0, ?)
      `;
      const [betResult] = await connection.execute(betSql, [
        userId,
        period,
        betType,
        betContent,
        amount,
        odds,
        potentialWin,
        amount // 平台初始盈利 (假设用户输)
      ]);

      // 5. 更新用户累计投注统计
      await connection.execute(
        'UPDATE users SET total_bet = total_bet + ?, bet_count = bet_count + 1 WHERE id = ?',
        [amount, userId]
      );

      // 6. 更新期数总投注额
      await connection.execute(
        'UPDATE game_rounds SET total_bet_amount = total_bet_amount + ? WHERE period = ?',
        [amount, period]
      );

      return {
        betId: betResult.insertId,
        amount,
        potentialWin,
        newBalance
      };
    });
  }

  /**
   * 结算投注 (开奖后调用)
   */
  async settleBets(period, resultNumber, resultDetail) {
    return await db.transaction(async (connection) => {
      // 1. 获取该期所有未结算投注
      const betsSql = `
        SELECT b.*, u.telegram_id 
        FROM bets b
        JOIN users u ON b.user_id = u.id
        WHERE b.period = ? AND b.status = 0
        FOR UPDATE
      `;
      const bets = await connection.query(betsSql, [period]);

      let totalPayout = 0;
      let totalPlatformProfit = 0;

      // 2. 判断每注是否中奖
      for (const bet of bets) {
        const isWin = this.checkWin(bet.bet_type, bet.bet_content, resultNumber, resultDetail);
        let payout = 0;
        let profit = -bet.amount; // 默认输掉本金
        let platformProfit = bet.amount; // 默认平台赢
        let status = 2; // 未中奖

        if (isWin) {
          payout = bet.potential_win;
          profit = payout - bet.amount; // 净赢利
          platformProfit = bet.amount - payout; // 平台亏损
          status = 1; // 中奖
          totalPayout += payout;
        }

        totalPlatformProfit += platformProfit;

        // 3. 更新投注记录
        const updateBetSql = `
          UPDATE bets 
          SET status = ?, payout = ?, profit = ?, platform_profit = ?, settled_at = NOW()
          WHERE id = ?
        `;
        await connection.execute(updateBetSql, [status, payout, profit, platformProfit, bet.id]);

        // 4. 如果中奖，解冻资金 + 派发奖金
        if (isWin) {
          // 解冻本金 + 派发奖金
          const totalReturn = bet.amount + payout;
          
          const userSql = 'SELECT balance, frozen_balance, version FROM users WHERE id = ? FOR UPDATE';
          const [users] = await connection.execute(userSql, [bet.user_id]);
          const user = users[0];

          const newBalance = parseFloat(user.balance) + totalReturn;
          const newFrozenBalance = parseFloat(user.frozen_balance) - bet.amount;

          const updateUserSql = `
            UPDATE users 
            SET balance = ?, frozen_balance = ?, total_win = total_win + ?, win_count = win_count + 1, version = version + 1
            WHERE id = ? AND version = ?
          `;
          await connection.execute(updateUserSql, [
            newBalance,
            newFrozenBalance,
            payout,
            bet.user_id,
            user.version
          ]);

          // 记录中奖流水
          const transSql = `
            INSERT INTO transactions 
            (user_id, type, amount, balance_before, balance_after, biz_type, biz_id, remark)
            VALUES (?, 5, ?, ?, ?, 'game_result', ?, '中奖派发')
          `;
          await connection.execute(transSql, [
            bet.user_id,
            payout,
            user.balance,
            newBalance,
            bet.id
          ]);
        } else {
          // 未中奖，只解冻本金 (已在上面扣除)
          const userSql = 'SELECT frozen_balance, version FROM users WHERE id = ? FOR UPDATE';
          const [users] = await connection.execute(userSql, [bet.user_id]);
          const user = users[0];

          const newFrozenBalance = parseFloat(user.frozen_balance) - bet.amount;

          await connection.execute(
            'UPDATE users SET frozen_balance = ?, version = version + 1 WHERE id = ? AND version = ?',
            [newFrozenBalance, bet.user_id, user.version]
          );
        }
      }

      // 5. 更新期数统计
      const updateRoundSql = `
        UPDATE game_rounds 
        SET status = 3, total_payout = ?, platform_profit = ?, settle_time = NOW()
        WHERE period = ?
      `;
      await connection.execute(updateRoundSql, [totalPayout, totalPlatformProfit, period]);

      // 6. 更新用户累计盈亏
      await connection.execute(
        `UPDATE users u
         JOIN (
           SELECT user_id, SUM(profit) as total_profit_change
           FROM bets 
           WHERE period = ? 
           GROUP BY user_id
         ) t ON u.id = t.user_id
         SET u.total_profit = u.total_profit + t.total_profit_change`,
        [period]
      );

      return {
        totalBets: bets.length,
        totalPayout,
        totalPlatformProfit
      };
    });
  }

  /**
   * 判断是否中奖
   */
  checkWin(betType, betContent, resultNumber, resultDetail) {
    const sum = resultDetail.sum;
    const isBig = sum >= 14;
    const isSmall = sum < 14;
    const isOdd = sum % 2 === 1;
    const isEven = sum % 2 === 0;

    switch (betType.toLowerCase()) {
      case 'big':
        return isBig;
      case 'small':
        return isSmall;
      case 'odd':
        return isOdd;
      case 'even':
        return isEven;
      case 'red':
        return resultDetail.color === 'red';
      case 'green':
        return resultDetail.color === 'green';
      case 'blue':
        return resultDetail.color === 'blue';
      case 'number_0':
        return resultNumber === 0;
      case 'number_28':
        return resultNumber === 28;
      case 'specific_number':
        return resultNumber === parseInt(betContent);
      default:
        return false;
    }
  }

  /**
   * 获取投注记录 (完整分页版)
   */
  async getBetRecords(page = 1, limit = 50, filters = {}) {
    const offset = (page - 1) * limit;
    const { userId, period, status, startDate, endDate } = filters;

    let whereClause = 'WHERE 1=1';
    const params = [];

    if (userId) {
      whereClause += ' AND b.user_id = ?';
      params.push(userId);
    }

    if (period) {
      whereClause += ' AND b.period = ?';
      params.push(period);
    }

    if (status !== undefined) {
      whereClause += ' AND b.status = ?';
      params.push(status);
    }

    if (startDate && endDate) {
      whereClause += ' AND b.created_at BETWEEN ? AND ?';
      params.push(startDate, endDate);
    }

    // 获取总数
    const countSql = `SELECT COUNT(*) as total FROM bets b ${whereClause}`;
    const countResult = await db.query(countSql, params);
    const total = countResult[0].total;

    // 获取记录
    const sql = `
      SELECT 
        b.id,
        b.user_id,
        u.telegram_id,
        u.username,
        b.period,
        b.game_type,
        b.bet_type,
        b.bet_content,
        b.amount,
        b.odds,
        b.potential_win,
        b.status,
        b.payout,
        b.profit,
        b.platform_profit,
        b.ip_address,
        b.created_at,
        b.settled_at
      FROM bets b
      LEFT JOIN users u ON b.user_id = u.id
      ${whereClause}
      ORDER BY b.created_at DESC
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
   * 获取投注统计分析
   */
  async getBetAnalytics(period = 'today') {
    let dateCondition = '';
    const params = [];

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
        COUNT(*) as total_bets,
        COUNT(DISTINCT user_id) as unique_users,
        SUM(amount) as total_amount,
        SUM(payout) as total_payout,
        SUM(platform_profit) as total_platform_profit,
        AVG(amount) as avg_bet_amount,
        SUM(CASE WHEN status = 1 THEN 1 ELSE 0 END) as win_count,
        ROUND((SUM(CASE WHEN status = 1 THEN 1 ELSE 0 END) / COUNT(*)) * 100, 2) as overall_win_rate
      FROM bets
      ${whereClause}
    `;

    const stats = await db.query(sql, params);
    return stats[0];
  }
}

module.exports = new BetService();
