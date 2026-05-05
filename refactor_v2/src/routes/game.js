import express from 'express';
import { BetService } from '../services/betService.js';
import UserService from '../services/userService.js';
import { GameResultCalculator, BetValidator } from '../services/game/gameService.js';

const router = express.Router();

/**
 * POST /api/game/bet
 * Place a bet
 */
router.post('/bet', async (req, res) => {
  try {
    const { userId, gamePeriod, bets } = req.body;
    
    if (!userId || !gamePeriod || !bets || !Array.isArray(bets)) {
      return res.status(400).json({
        success: false,
        message: 'Missing required fields: userId, gamePeriod, bets'
      });
    }
    
    // Validate all bets
    for (const bet of bets) {
      if (!bet.type || !bet.amount) {
        return res.status(400).json({
          success: false,
          message: 'Each bet must have type and amount'
        });
      }
    }
    
    const result = await BetService.placeBet(userId, gamePeriod, bets);
    
    res.json({
      success: true,
      data: result
    });
    
  } catch (error) {
    res.status(400).json({
      success: false,
      message: error.message
    });
  }
});

/**
 * POST /api/game/bet/cancel
 * Cancel bets for current period
 */
router.post('/bet/cancel', async (req, res) => {
  try {
    const { userId, gamePeriod } = req.body;
    
    if (!userId || !gamePeriod) {
      return res.status(400).json({
        success: false,
        message: 'Missing required fields: userId, gamePeriod'
      });
    }
    
    const result = await BetService.cancelBets(userId, gamePeriod);
    
    res.json({
      success: true,
      data: result
    });
    
  } catch (error) {
    res.status(400).json({
      success: false,
      message: error.message
    });
  }
});

/**
 * GET /api/game/bets/:userId
 * Get user's bets
 */
router.get('/bets/:userId', async (req, res) => {
  try {
    const { userId } = req.params;
    const { gamePeriod, limit = 10 } = req.query;
    
    const bets = await BetService.getUserBets(
      parseInt(userId), 
      gamePeriod, 
      parseInt(limit)
    );
    
    res.json({
      success: true,
      data: bets
    });
    
  } catch (error) {
    res.status(400).json({
      success: false,
      message: error.message
    });
  }
});

/**
 * GET /api/game/stats/today/:userId
 * Get today's betting statistics
 */
router.get('/stats/today/:userId', async (req, res) => {
  try {
    const { userId } = req.params;
    
    const stats = await BetService.getTodayStats(parseInt(userId));
    
    res.json({
      success: true,
      data: stats
    });
    
  } catch (error) {
    res.status(400).json({
      success: false,
      message: error.message
    });
  }
});

/**
 * POST /api/game/result
 * Set game result and settle bets (admin only)
 */
router.post('/result', async (req, res) => {
  try {
    const { gamePeriod, numbers } = req.body;
    
    if (!gamePeriod || !numbers || !Array.isArray(numbers) || numbers.length !== 3) {
      return res.status(400).json({
        success: false,
        message: 'Missing required fields: gamePeriod, numbers (array of 3)'
      });
    }
    
    // Calculate result
    const result = GameResultCalculator.calculate(numbers[0], numbers[1], numbers[2]);
    
    // Settle bets
    const settlement = await BetService.settleBets(gamePeriod, result);
    
    res.json({
      success: true,
      data: {
        result,
        settlement
      }
    });
    
  } catch (error) {
    res.status(400).json({
      success: false,
      message: error.message
    });
  }
});

/**
 * GET /api/game/period/current
 * Get current game period
 */
router.get('/period/current', async (req, res) => {
  try {
    const now = new Date();
    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, '0');
    const day = String(now.getDate()).padStart(2, '0');
    const periodNum = Math.floor((now.getHours() * 60 + now.getMinutes()) / 3) + 1;
    const periodNumber = `${year}${month}${day}${String(periodNum).padStart(3, '0')}`;
    
    // Get period info from database
    const pool = await import('../config/database.js');
    const [periods] = await pool.default.query(
      'SELECT * FROM game_periods WHERE period_number = ?',
      [periodNumber]
    );
    
    res.json({
      success: true,
      data: {
        periodNumber,
        period: periods[0] || null,
        nextCloseTime: periods[0]?.close_time || null
      }
    });
    
  } catch (error) {
    res.status(400).json({
      success: false,
      message: error.message
    });
  }
});

/**
 * GET /api/game/history
 * Get recent game results
 */
router.get('/history', async (req, res) => {
  try {
    const { limit = 10 } = req.query;
    
    const pool = await import('../config/database.js');
    const [results] = await pool.default.query(
      `SELECT * FROM game_periods 
       WHERE status = 'settled' 
       ORDER BY settled_at DESC 
       LIMIT ?`,
      [parseInt(limit)]
    );
    
    res.json({
      success: true,
      data: results
    });
    
  } catch (error) {
    res.status(400).json({
      success: false,
      message: error.message
    });
  }
});

export default router;
