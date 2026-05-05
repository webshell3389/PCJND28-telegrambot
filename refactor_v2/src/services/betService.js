import pool from '../config/database.js';
import { GameResultCalculator } from './gameService.js';

/**
 * Bet management service
 */
export class BetService {
  /**
   * Place a bet for a user
   */
  static async placeBet(userId, gamePeriod, bets) {
    const connection = await pool.getConnection();
    
    try {
      await connection.query('START TRANSACTION');
      
      // Get user balance
      const [users] = await connection.query(
        'SELECT * FROM users WHERE id = ? FOR UPDATE',
        [userId]
      );
      
      if (!users[0]) {
        throw new Error('User not found');
      }
      
      const user = users[0];
      const totalAmount = bets.reduce((sum, bet) => sum + bet.amount, 0);
      
      // Check balance
      if (user.balance < totalAmount) {
        throw new Error('Insufficient balance');
      }
      
      // Insert bets
      const betIds = [];
      for (const bet of bets) {
        const [result] = await connection.query(
          `INSERT INTO bets (user_id, game_period, game_type, bet_amount, expected_win, created_at)
           VALUES (?, ?, ?, ?, ?, NOW())`,
          [userId, gamePeriod, bet.type, bet.amount, bet.expectedWin || 0]
        );
        betIds.push(result.insertId);
      }
      
      // Deduct balance
      await connection.query(
        'UPDATE users SET balance = balance - ? WHERE id = ?',
        [totalAmount, userId]
      );
      
      // Record transaction
      await connection.query(
        `INSERT INTO transactions (user_id, type, amount, balance_before, balance_after, 
         reference_id, reference_type, description, status, created_at)
         VALUES (?, 'bet', ?, ?, ?, ?, 'bet', 'Place bet for period ?', 'completed', NOW())`,
        [userId, totalAmount, user.balance, user.balance - totalAmount, 
         betIds.join(','), gamePeriod]
      );
      
      await connection.query('COMMIT');
      
      return {
        success: true,
        betIds,
        totalAmount,
        newBalance: user.balance - totalAmount
      };
      
    } catch (error) {
      await connection.query('ROLLBACK');
      throw error;
    } finally {
      connection.release();
    }
  }
  
  /**
   * Cancel bets for a user in a specific period
   */
  static async cancelBets(userId, gamePeriod) {
    const connection = await pool.getConnection();
    
    try {
      await connection.query('START TRANSACTION');
      
      // Get active bets
      const [bets] = await connection.query(
        'SELECT * FROM bets WHERE user_id = ? AND game_period = ? AND status = "active" FOR UPDATE',
        [userId, gamePeriod]
      );
      
      if (!bets.length) {
        return { success: false, message: 'No active bets found' };
      }
      
      const totalRefund = bets.reduce((sum, bet) => sum + bet.bet_amount, 0);
      
      // Update bets status
      await connection.query(
        'UPDATE bets SET status = "cancelled" WHERE user_id = ? AND game_period = ?',
        [userId, gamePeriod]
      );
      
      // Refund balance
      await connection.query(
        'UPDATE users SET balance = balance + ? WHERE id = ?',
        [totalRefund, userId]
      );
      
      // Record refund transaction
      await connection.query(
        `INSERT INTO transactions (user_id, type, amount, balance_before, balance_after,
         reference_id, reference_type, description, status, created_at)
         VALUES (?, 'adjustment', ?, ?, ?, ?, 'bet', 'Cancel bets for period ?', 'completed', NOW())`,
        [userId, totalRefund, user.balance, user.balance + totalRefund,
         bets.map(b => b.id).join(','), gamePeriod]
      );
      
      await connection.query('COMMIT');
      
      return {
        success: true,
        refundedAmount: totalRefund,
        cancelledBets: bets.length
      };
      
    } catch (error) {
      await connection.query('ROLLBACK');
      throw error;
    } finally {
      connection.release();
    }
  }
  
  /**
   * Settle bets for a game period
   */
  static async settleBets(gamePeriod, result) {
    const connection = await pool.getConnection();
    
    try {
      await connection.query('START TRANSACTION');
      
      // Get all active bets for this period
      const [bets] = await connection.query(
        'SELECT * FROM bets WHERE game_period = ? AND status = "active"',
        [gamePeriod]
      );
      
      let totalPayout = 0;
      const settlements = [];
      
      for (const bet of bets) {
        const payout = this.calculatePayout(bet, result);
        const profit = payout - bet.bet_amount;
        
        // Update bet result
        await connection.query(
          `UPDATE bets SET result = ?, actual_win = ?, profit = ?, 
           period_result = ?, status = 'settled', settled_at = NOW()
           WHERE id = ?`,
          [payout > 0 ? 'win' : (payout === bet.bet_amount ? 'tie' : 'lose'),
           payout, profit, JSON.stringify(result), bet.id]
        );
        
        if (payout > 0) {
          totalPayout += payout;
          
          // Update user balance
          await connection.query(
            'UPDATE users SET balance = balance + ?, total_win = total_win + ?, win_count = win_count + 1 WHERE id = ?',
            [payout, payout, bet.user_id]
          );
          
          // Record win transaction
          await connection.query(
            `INSERT INTO transactions (user_id, type, amount, balance_before, balance_after,
             reference_id, reference_type, description, status, created_at)
             VALUES (?, 'win', ?, ?, ?, ?, 'bet', 'Win from period ?', 'completed', NOW())`,
            [bet.user_id, payout, bet.bet_amount, bet.bet_amount + payout,
             bet.id, gamePeriod]
          );
        }
        
        // Update bet statistics
        await connection.query(
          'UPDATE users SET total_bet = total_bet + ?, bet_count = bet_count + 1 WHERE id = ?',
          [bet.bet_amount, bet.user_id]
        );
        
        if (profit < 0) {
          await connection.query(
            'UPDATE users SET total_loss = total_loss + ?, loss_count = loss_count + 1 WHERE id = ?',
            [Math.abs(profit), bet.user_id]
          );
        }
        
        settlements.push({
          betId: bet.id,
          userId: bet.user_id,
          betAmount: bet.bet_amount,
          payout,
          profit
        });
      }
      
      // Update game period status
      await connection.query(
        `UPDATE game_periods SET result_value = ?, result_type = ?, 
         status = 'settled', settled_at = NOW(),
         total_bet_amount = (SELECT SUM(bet_amount) FROM bets WHERE game_period = ?),
         total_win_amount = ?,
         profit = total_bet_amount - total_win_amount
         WHERE period_number = ?`,
        [result.sum, result.type.join(','), gamePeriod, totalPayout, gamePeriod]
      );
      
      await connection.query('COMMIT');
      
      return {
        success: true,
        totalBets: bets.length,
        totalPayout,
        settlements
      };
      
    } catch (error) {
      await connection.query('ROLLBACK');
      throw error;
    } finally {
      connection.release();
    }
  }
  
  /**
   * Calculate payout for a single bet
   */
  static calculatePayout(bet, result) {
    const multiplier = GameResultCalculator.getPayoutMultiplier(bet.game_type);
    
    // Check if bet wins
    let isWin = false;
    
    switch (bet.game_type) {
      case '大':
        isWin = result.isBig && !result.isSpecialReturn;
        break;
      case '小':
        isWin = result.isSmall && !result.isSpecialReturn;
        break;
      case '单':
        isWin = result.isOdd && !result.isSpecialReturn;
        break;
      case '双':
        isWin = result.isEven && !result.isSpecialReturn;
        break;
      case '大单':
        isWin = result.isBig && result.isOdd && !result.isSpecialReturn;
        break;
      case '小单':
        isWin = result.isSmall && result.isOdd && !result.isSpecialReturn;
        break;
      case '大双':
        isWin = result.isBig && result.isEven && !result.isSpecialReturn;
        break;
      case '小双':
        isWin = result.isSmall && result.isEven && !result.isSpecialReturn;
        break;
      case '极大':
        isWin = result.isJiDa;
        break;
      case '极小':
        isWin = result.isJiXiao;
        break;
      case '豹子':
        isWin = result.isBaozi;
        break;
      case '顺子':
        isWin = result.isShunzi;
        break;
      case '对子':
        isWin = result.isDuizi;
        break;
    }
    
    if (isWin) {
      return bet.bet_amount * multiplier;
    } else if (result.isSpecialReturn) {
      // Return bet amount for special cases
      return bet.bet_amount;
    }
    
    return 0;
  }
  
  /**
   * Get user's bets for a period
   */
  static async getUserBets(userId, gamePeriod = null, limit = 10) {
    let query = 'SELECT * FROM bets WHERE user_id = ?';
    const params = [userId];
    
    if (gamePeriod) {
      query += ' AND game_period = ?';
      params.push(gamePeriod);
    }
    
    query += ' ORDER BY created_at DESC LIMIT ?';
    params.push(limit);
    
    const [bets] = await pool.query(query, params);
    return bets;
  }
  
  /**
   * Get today's betting statistics for a user
   */
  static async getTodayStats(userId) {
    const [stats] = await pool.query(
      `SELECT 
        COUNT(*) as bet_count,
        COALESCE(SUM(bet_amount), 0) as total_bet,
        COALESCE(SUM(CASE WHEN result = 'win' THEN actual_win ELSE 0 END), 0) as total_win,
        COALESCE(SUM(CASE WHEN status = 'active' THEN bet_amount ELSE 0 END), 0) as pending_bet
       FROM bets 
       WHERE user_id = ? AND DATE(created_at) = CURDATE()`,
      [userId]
    );
    
    return stats[0];
  }
}

export default BetService;
