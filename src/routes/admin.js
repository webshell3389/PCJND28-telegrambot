const express = require('express');
const router = express.Router();
const userService = require('../services/userService');
const reportService = require('../services/reportService');
const { authMiddleware, adminMiddleware } = require('../middleware/auth');

// 所有路由都需要认证和管理员权限
router.use(authMiddleware);
router.use(adminMiddleware);

/**
 * GET /api/admin/dashboard
 * 获取后台数据大屏概览
 */
router.get('/dashboard', async (req, res) => {
  try {
    const { period = 'today' } = req.query;
    const data = await reportService.getDashboardOverview(period);
    
    res.json({
      success: true,
      data
    });
  } catch (error) {
    console.error('Dashboard error:', error);
    res.status(500).json({
      success: false,
      message: error.message
    });
  }
});

/**
 * GET /api/admin/users
 * 获取用户列表 (分页 + 筛选)
 */
router.get('/users', async (req, res) => {
  try {
    const { page = 1, limit = 20, status, riskLevel, keyword } = req.query;
    
    const filters = {};
    if (status !== undefined) filters.status = parseInt(status);
    if (riskLevel !== undefined) filters.riskLevel = parseInt(riskLevel);
    if (keyword) filters.keyword = keyword;

    const result = await userService.getUserList(page, limit, filters);
    
    res.json({
      success: true,
      data: result.data,
      pagination: result.pagination
    });
  } catch (error) {
    console.error('Get users error:', error);
    res.status(500).json({
      success: false,
      message: error.message
    });
  }
});

/**
 * GET /api/admin/users/:id/stats
 * 获取单个用户详细统计
 */
router.get('/users/:id/stats', async (req, res) => {
  try {
    const userId = parseInt(req.params.id);
    const { startDate, endDate } = req.query;
    
    const filters = {};
    if (startDate && endDate) {
      filters.startDate = startDate;
      filters.endDate = endDate;
    }

    const stats = await userService.getUserStats(userId, filters);
    
    if (!stats) {
      return res.status(404).json({
        success: false,
        message: '用户不存在'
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
      message: error.message
    });
  }
});

/**
 * GET /api/admin/bets
 * 获取投注记录 (完整分页)
 */
router.get('/bets', async (req, res) => {
  try {
    const betService = require('../services/betService');
    const { page = 1, limit = 50, userId, period, status, startDate, endDate } = req.query;
    
    const filters = {};
    if (userId) filters.userId = parseInt(userId);
    if (period) filters.period = period;
    if (status !== undefined) filters.status = parseInt(status);
    if (startDate && endDate) {
      filters.startDate = startDate;
      filters.endDate = endDate;
    }

    const result = await betService.getBetRecords(page, limit, filters);
    
    res.json({
      success: true,
      data: result.data,
      pagination: result.pagination
    });
  } catch (error) {
    console.error('Get bets error:', error);
    res.status(500).json({
      success: false,
      message: error.message
    });
  }
});

/**
 * GET /api/admin/reports/profit
 * 盈亏日报表
 */
router.get('/reports/profit', async (req, res) => {
  try {
    const { startDate, endDate } = req.query;
    
    if (!startDate || !endDate) {
      return res.status(400).json({
        success: false,
        message: '请提供 startDate 和 endDate'
      });
    }

    const report = await reportService.getProfitReport(startDate, endDate);
    
    res.json({
      success: true,
      data: report
    });
  } catch (error) {
    console.error('Profit report error:', error);
    res.status(500).json({
      success: false,
      message: error.message
    });
  }
});

/**
 * GET /api/admin/reports/leaderboard
 * 用户输赢排行榜
 */
router.get('/reports/leaderboard', async (req, res) => {
  try {
    const { period = 'all', limit = 100 } = req.query;
    const leaderboard = await reportService.getUserProfitLeaderboard(period, parseInt(limit));
    
    res.json({
      success: true,
      data: leaderboard
    });
  } catch (error) {
    console.error('Leaderboard error:', error);
    res.status(500).json({
      success: false,
      message: error.message
    });
  }
});

/**
 * GET /api/admin/reports/game-analysis
 * 游戏类型分析
 */
router.get('/reports/game-analysis', async (req, res) => {
  try {
    const { startDate, endDate } = req.query;
    
    if (!startDate || !endDate) {
      return res.status(400).json({
        success: false,
        message: '请提供 startDate 和 endDate'
      });
    }

    const analysis = await reportService.getGameTypeAnalysis(startDate, endDate);
    
    res.json({
      success: true,
      data: analysis
    });
  } catch (error) {
    console.error('Game analysis error:', error);
    res.status(500).json({
      success: false,
      message: error.message
    });
  }
});

/**
 * GET /api/admin/reports/trend
 * 投注趋势 (小时级)
 */
router.get('/reports/trend', async (req, res) => {
  try {
    const { date } = req.query;
    
    if (!date) {
      return res.status(400).json({
        success: false,
        message: '请提供 date (格式：YYYY-MM-DD)'
      });
    }

    const trend = await reportService.getBetTrendByHour(date);
    
    res.json({
      success: true,
      data: trend
    });
  } catch (error) {
    console.error('Trend report error:', error);
    res.status(500).json({
      success: false,
      message: error.message
    });
  }
});

/**
 * GET /api/admin/reports/large-bets
 * 大额投注监控
 */
router.get('/reports/large-bets', async (req, res) => {
  try {
    const { threshold = 1000, limit = 100 } = req.query;
    const largeBets = await reportService.getLargeBetReport(parseFloat(threshold), parseInt(limit));
    
    res.json({
      success: true,
      data: largeBets
    });
  } catch (error) {
    console.error('Large bets error:', error);
    res.status(500).json({
      success: false,
      message: error.message
    });
  }
});

/**
 * GET /api/admin/reports/transactions
 * 充值提现明细
 */
router.get('/reports/transactions', async (req, res) => {
  try {
    const { type, startDate, endDate, userId, page = 1, limit = 50 } = req.query;
    
    const filters = {
      page: parseInt(page),
      limit: parseInt(limit)
    };
    
    if (type) filters.type = parseInt(type);
    if (startDate && endDate) {
      filters.startDate = startDate;
      filters.endDate = endDate;
    }
    if (userId) filters.userId = parseInt(userId);

    const report = await reportService.getTransactionReport(filters);
    
    res.json({
      success: true,
      data: report.data,
      pagination: report.pagination
    });
  } catch (error) {
    console.error('Transaction report error:', error);
    res.status(500).json({
      success: false,
      message: error.message
    });
  }
});

/**
 * POST /api/admin/users/:id/ban
 * 封禁/解封用户
 */
router.post('/users/:id/ban', async (req, res) => {
  try {
    const db = require('../services/database');
    const userId = parseInt(req.params.id);
    const { action } = req.body; // 'ban' or 'unban'

    if (!action || !['ban', 'unban'].includes(action)) {
      return res.status(400).json({
        success: false,
        message: '无效的操作，必须是 ban 或 unban'
      });
    }

    const newStatus = action === 'ban' ? 0 : 1;
    
    await db.query(
      'UPDATE users SET status = ? WHERE id = ?',
      [newStatus, userId]
    );

    res.json({
      success: true,
      message: `用户已${action === 'ban' ? '封禁' : '解封'}`
    });
  } catch (error) {
    console.error('Ban user error:', error);
    res.status(500).json({
      success: false,
      message: error.message
    });
  }
});

module.exports = router;
