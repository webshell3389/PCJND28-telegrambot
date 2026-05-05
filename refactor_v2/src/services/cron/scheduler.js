import cron from 'node-cron';
import pool from '../config/database.js';
import { GameResultCalculator } from './game/gameService.js';
import BetService from './betService.js';
import UserService from './userService.js';

/**
 * Cron job scheduler for game operations
 */
export class CronService {
  constructor() {
    this.jobs = [];
  }

  /**
   * Initialize all scheduled jobs
   */
  start() {
    console.log('🕐 Starting cron services...');

    // Daily rebate distribution at 23:59
    const rebateJob = cron.schedule('59 23 * * *', async () => {
      console.log('⏰ Running daily rebate distribution...');
      await this.distributeDailyRebates();
    });
    this.jobs.push(rebateJob);

    // Reset daily statistics at 00:01
    const resetJob = cron.schedule('1 0 * * *', async () => {
      console.log('⏰ Resetting daily statistics...');
      await this.resetDailyStats();
    });
    this.jobs.push(resetJob);

    // Generate next game period every 3 minutes
    const periodJob = cron.schedule('*/3 * * * *', async () => {
      console.log('⏰ Generating next game period...');
      await this.generateNextPeriod();
    });
    this.jobs.push(periodJob);

    // Cleanup old data weekly (Sunday 3 AM)
    const cleanupJob = cron.schedule('0 3 * * 0', async () => {
      console.log('🧹 Cleaning up old data...');
      await this.cleanupOldData();
    });
    this.jobs.push(cleanupJob);

    console.log('✅ All cron jobs started');
  }

  /**
   * Stop all cron jobs
   */
  stop() {
    this.jobs.forEach(job => job.stop());
    console.log('⏸️  All cron jobs stopped');
  }

  /**
   * Distribute daily rebates to all users
   */
  async distributeDailyRebates() {
    const connection = await pool.getConnection();
    
    try {
      await connection.query('START TRANSACTION');

      // Get all users with today's betting activity
      const [users] = await connection.query(`
        SELECT u.id, u.telegram_id, u.rebate_rate, 
               COALESCE(SUM(b.bet_amount), 0) as today_bet
        FROM users u
        LEFT JOIN bets b ON u.id = b.user_id 
          AND DATE(b.created_at) = CURDATE()
          AND b.status = 'settled'
        WHERE u.is_blocked = FALSE
        GROUP BY u.id
        HAVING today_bet > 0
      `);

      let totalRebate = 0;
      const rebateRecords = [];

      for (const user of users) {
        const rebateAmount = parseFloat(user.today_bet) * parseFloat(user.rebate_rate || 0.005);
        
        if (rebateAmount > 0) {
          // Update user balance and rebate total
          await connection.query(
            'UPDATE users SET balance = balance + ?, total_rebate = total_rebate + ? WHERE id = ?',
            [rebateAmount, rebateAmount, user.id]
          );

          // Record rebate transaction
          await connection.query(
            `INSERT INTO transactions (user_id, type, amount, balance_before, balance_after,
             description, status, created_at)
             VALUES (?, 'rebate', ?, 
              (SELECT balance FROM users WHERE id = ?) - ?,
              (SELECT balance FROM users WHERE id = ?),
              'Daily rebate for ' || CURDATE(), 'completed', NOW())`,
            [user.id, rebateAmount, user.id, rebateAmount, user.id]
          );

          totalRebate += rebateAmount;
          rebateRecords.push({
            userId: user.id,
            telegramId: user.telegram_id,
            betAmount: user.today_bet,
            rebateAmount
          });
        }
      }

      await connection.query('COMMIT');
      
      console.log(`✅ Distributed rebates to ${rebateRecords.length} users, total: ${totalRebate.toFixed(2)}`);
      
      return { success: true, totalRebate, userCount: rebateRecords.length, records: rebateRecords };

    } catch (error) {
      await connection.query('ROLLBACK');
      console.error('❌ Rebate distribution failed:', error);
      throw error;
    } finally {
      connection.release();
    }
  }

  /**
   * Reset daily statistics
   */
  async resetDailyStats() {
    try {
      // Archive yesterday's stats if needed
      // This is handled by the daily_stats table automatically
      
      // Reset any temporary counters
      await pool.query(`
        INSERT INTO daily_stats (stat_date, created_at)
        SELECT CURDATE(), NOW()
        FROM DUAL
        WHERE NOT EXISTS (
          SELECT 1 FROM daily_stats WHERE stat_date = CURDATE()
        )
      `);

      console.log('✅ Daily stats reset complete');
    } catch (error) {
      console.error('❌ Daily stats reset failed:', error);
      throw error;
    }
  }

  /**
   * Generate next game period
   */
  async generateNextPeriod() {
    const connection = await pool.getConnection();
    
    try {
      const now = new Date();
      const nextPeriod = this.generatePeriodNumber(now);
      const closeTime = new Date(now.getTime() + 3 * 60 * 1000); // 3 minutes
      const openTime = new Date(closeTime.getTime() + 30 * 1000); // 30 seconds after close

      // Check if period already exists
      const [existing] = await connection.query(
        'SELECT id FROM game_periods WHERE period_number = ?',
        [nextPeriod]
      );

      if (!existing.length) {
        await connection.query(
          `INSERT INTO game_periods (period_number, open_time, close_time, status, created_at)
           VALUES (?, ?, ?, 'open', NOW())`,
          [nextPeriod, openTime, closeTime]
        );
        console.log(`✅ Created period ${nextPeriod}`);
      }

    } catch (error) {
      console.error('❌ Period generation failed:', error);
    } finally {
      connection.release();
    }
  }

  /**
   * Generate period number based on current time
   */
  generatePeriodNumber(date) {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    
    // Calculate period number for the day (every 3 minutes = 480 periods per day)
    const hours = date.getHours();
    const minutes = date.getMinutes();
    const periodNum = Math.floor((hours * 60 + minutes) / 3) + 1;
    
    return `${year}${month}${day}${String(periodNum).padStart(3, '0')}`;
  }

  /**
   * Cleanup old data (keep last 90 days)
   */
  async cleanupOldData() {
    try {
      // Delete old settled bets (keep 90 days)
      const [betsResult] = await pool.query(`
        DELETE FROM bets 
        WHERE status = 'settled' 
          AND settled_at < DATE_SUB(NOW(), INTERVAL 90 DAY)
      `);
      
      // Delete old transactions (keep 90 days)
      const [txResult] = await pool.query(`
        DELETE FROM transactions 
        WHERE created_at < DATE_SUB(NOW(), INTERVAL 90 DAY)
          AND status = 'completed'
      `);

      // Delete old game periods (keep 90 days)
      const [periodsResult] = await pool.query(`
        DELETE FROM game_periods 
        WHERE status = 'settled' 
          AND settled_at < DATE_SUB(NOW(), INTERVAL 90 DAY)
      `);

      console.log(`🧹 Cleanup complete: ${betsResult.affectedRows} bets, ${txResult.affectedRows} transactions, ${periodsResult.affectedRows} periods`);
      
    } catch (error) {
      console.error('❌ Cleanup failed:', error);
    }
  }

  /**
   * Manually trigger rebate distribution (for testing/admin)
   */
  async triggerRebateDistribution() {
    return await this.distributeDailyRebates();
  }
}

export default new CronService();
