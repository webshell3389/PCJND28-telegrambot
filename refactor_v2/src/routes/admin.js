import { Router } from 'express';
import { UserService } from '../services/userService.js';
import { ReportService } from '../services/reportService.js';
import { authMiddleware, roleMiddleware } from '../middleware/auth.js';
import { apiLimiter } from '../middleware/rateLimit.js';

const router = Router();

// Apply rate limiting to all routes
router.use(apiLimiter);

/**
 * @route GET /api/admin/users
 * @description Get all users with pagination and filters
 * @access Admin only
 */
router.get('/users', authMiddleware, roleMiddleware('super_admin', 'admin', 'operator'), async (req, res) => {
  try {
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 50;
    const filters = {
      isBlocked: req.query.isBlocked,
      isAgent: req.query.isAgent,
      minBalance: req.query.minBalance,
      search: req.query.search
    };

    const result = await UserService.getAllUsers(page, limit, filters);
    
    res.json({
      success: true,
      ...result
    });
  } catch (error) {
    console.error('Get users error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch users',
      error: error.message
    });
  }
});

/**
 * @route GET /api/admin/users/:id/stats
 * @description Get complete user statistics including bet counts and win rates
 * @access Admin only
 */
router.get('/users/:id/stats', authMiddleware, roleMiddleware('super_admin', 'admin', 'operator'), async (req, res) => {
  try {
    const userId = parseInt(req.params.id);
    const stats = await UserService.getUserStats(userId);
    
    if (!stats) {
      return res.status(404).json({
        success: false,
        message: 'User not found'
      });
    }

    res.json({
      success: true,
      data: stats
    });
  } catch (error) {
    console.error('Get user stats error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch user statistics',
      error: error.message
    });
  }
});

/**
 * @route GET /api/admin/users/:id/bets
 * @description Get paginated bet records for a user
 * @access Admin only
 */
router.get('/users/:id/bets', authMiddleware, roleMiddleware('super_admin', 'admin', 'operator'), async (req, res) => {
  try {
    const userId = parseInt(req.params.id);
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 50;
    const filters = {
      status: req.query.status,
      result: req.query.result,
      gameType: req.query.game_type,
      startDate: req.query.start_date,
      endDate: req.query.end_date
    };

    const result = await UserService.getUserBets(userId, page, limit, filters);
    
    res.json({
      success: true,
      ...result
    });
  } catch (error) {
    console.error('Get user bets error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch bet records',
      error: error.message
    });
  }
});

/**
 * @route GET /api/admin/reports/daily
 * @description Get daily summary report
 * @access Admin only
 */
router.get('/reports/daily', authMiddleware, roleMiddleware('super_admin', 'admin', 'operator', 'viewer'), async (req, res) => {
  try {
    const date = req.query.date || null;
    const summary = await ReportService.getDailySummary(date);
    
    res.json({
      success: true,
      data: summary
    });
  } catch (error) {
    console.error('Get daily report error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch daily report',
      error: error.message
    });
  }
});

/**
 * @route GET /api/admin/reports/profit-ranking
 * @description Get user profit/loss ranking
 * @access Admin only
 */
router.get('/reports/profit-ranking', authMiddleware, roleMiddleware('super_admin', 'admin', 'operator', 'viewer'), async (req, res) => {
  try {
    const period = req.query.period || 'today';
    const limit = parseInt(req.query.limit) || 50;
    const rankings = await ReportService.getUserProfitRanking(period, limit);
    
    res.json({
      success: true,
      data: rankings
    });
  } catch (error) {
    console.error('Get profit ranking error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch profit ranking',
      error: error.message
    });
  }
});

/**
 * @route GET /api/admin/reports/game-types
 * @description Get game type statistics
 * @access Admin only
 */
router.get('/reports/game-types', authMiddleware, roleMiddleware('super_admin', 'admin', 'operator', 'viewer'), async (req, res) => {
  try {
    const date = req.query.date || null;
    const stats = await ReportService.getGameTypeStats(date);
    
    res.json({
      success: true,
      data: stats
    });
  } catch (error) {
    console.error('Get game type stats error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch game type statistics',
      error: error.message
    });
  }
});

/**
 * @route GET /api/admin/reports/hourly-trend
 * @description Get hourly betting trend
 * @access Admin only
 */
router.get('/reports/hourly-trend', authMiddleware, roleMiddleware('super_admin', 'admin', 'operator', 'viewer'), async (req, res) => {
  try {
    const date = req.query.date || null;
    const trends = await ReportService.getHourlyTrend(date);
    
    res.json({
      success: true,
      data: trends
    });
  } catch (error) {
    console.error('Get hourly trend error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch hourly trend',
      error: error.message
    });
  }
});

/**
 * @route GET /api/admin/reports/large-bets
 * @description Get large bet monitoring (risk control)
 * @access Admin only
 */
router.get('/reports/large-bets', authMiddleware, roleMiddleware('super_admin', 'admin', 'operator'), async (req, res) => {
  try {
    const threshold = parseFloat(req.query.threshold) || 1000;
    const date = req.query.date || null;
    const largeBets = await ReportService.getLargeBets(threshold, date);
    
    res.json({
      success: true,
      data: largeBets
    });
  } catch (error) {
    console.error('Get large bets error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch large bets',
      error: error.message
    });
  }
});

/**
 * @route GET /api/admin/reports/agent-commission
 * @description Get agent commission report
 * @access Admin only
 */
router.get('/reports/agent-commission', authMiddleware, roleMiddleware('super_admin', 'admin', 'operator'), async (req, res) => {
  try {
    const agentId = req.query.agent_id ? parseInt(req.query.agent_id) : null;
    const date = req.query.date || null;
    const report = await ReportService.getAgentCommissionReport(agentId, date);
    
    res.json({
      success: true,
      data: report
    });
  } catch (error) {
    console.error('Get agent commission error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch agent commission report',
      error: error.message
    });
  }
});

/**
 * @route GET /api/admin/reports/transactions
 * @description Get deposit/withdraw analysis
 * @access Admin only
 */
router.get('/reports/transactions', authMiddleware, roleMiddleware('super_admin', 'admin', 'operator'), async (req, res) => {
  try {
    const startDate = req.query.start_date;
    const endDate = req.query.end_date;
    
    if (!startDate || !endDate) {
      return res.status(400).json({
        success: false,
        message: 'start_date and end_date are required'
      });
    }
    
    const analysis = await ReportService.getTransactionAnalysis(startDate, endDate);
    
    res.json({
      success: true,
      data: analysis
    });
  } catch (error) {
    console.error('Get transaction analysis error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch transaction analysis',
      error: error.message
    });
  }
});

/**
 * @route GET /api/admin/reports/overview
 * @description Get real-time platform overview
 * @access Admin only
 */
router.get('/reports/overview', authMiddleware, roleMiddleware('super_admin', 'admin', 'operator', 'viewer'), async (req, res) => {
  try {
    const overview = await ReportService.getRealTimeOverview();
    
    res.json({
      success: true,
      data: overview
    });
  } catch (error) {
    console.error('Get overview error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch platform overview',
      error: error.message
    });
  }
});

export default router;
