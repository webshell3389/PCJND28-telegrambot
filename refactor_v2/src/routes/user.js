import express from 'express';
import UserService from '../services/userService.js';

const router = express.Router();

/**
 * GET /api/user/:telegramId
 * Get or create user by Telegram ID
 */
router.get('/:telegramId', async (req, res) => {
  try {
    const { telegramId } = req.params;
    const { username, firstName, lastName } = req.query;
    
    const result = await UserService.getOrCreateUser(telegramId, {
      username,
      firstName,
      lastName
    });
    
    res.json({
      success: true,
      data: result.user,
      isNew: result.isNew
    });
    
  } catch (error) {
    res.status(400).json({
      success: false,
      message: error.message
    });
  }
});

/**
 * GET /api/user/:userId/balance
 * Get user balance
 */
router.get('/:userId/balance', async (req, res) => {
  try {
    const { userId } = req.params;
    
    const balance = await UserService.getBalance(parseInt(userId));
    
    res.json({
      success: true,
      data: balance
    });
    
  } catch (error) {
    res.status(400).json({
      success: false,
      message: error.message
    });
  }
});

/**
 * GET /api/user/:userId/stats
 * Get user statistics
 */
router.get('/:userId/stats', async (req, res) => {
  try {
    const { userId } = req.params;
    
    const stats = await UserService.getStats(parseInt(userId));
    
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
 * POST /api/user/:userId/deposit
 * Add balance to user (admin only)
 */
router.post('/:userId/deposit', async (req, res) => {
  try {
    const { userId } = req.params;
    const { amount, description, adminId } = req.body;
    
    if (!amount || amount <= 0) {
      return res.status(400).json({
        success: false,
        message: 'Invalid amount'
      });
    }
    
    const result = await UserService.addBalance(
      parseInt(userId), 
      amount, 
      description || 'Deposit',
      adminId
    );
    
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
 * POST /api/user/:userId/withdraw
 * Deduct balance from user
 */
router.post('/:userId/withdraw', async (req, res) => {
  try {
    const { userId } = req.params;
    const { amount, description, adminId } = req.body;
    
    if (!amount || amount <= 0) {
      return res.status(400).json({
        success: false,
        message: 'Invalid amount'
      });
    }
    
    const result = await UserService.deductBalance(
      parseInt(userId),
      amount,
      description || 'Withdrawal',
      adminId
    );
    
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
 * GET /api/user/list
 * Get all users (admin only)
 */
router.get('/list', async (req, res) => {
  try {
    const { limit = 100, offset = 0 } = req.query;
    
    const result = await UserService.getAllUsers(
      parseInt(limit),
      parseInt(offset)
    );
    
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
 * PUT /api/user/:userId/block
 * Block/unblock user (admin only)
 */
router.put('/:userId/block', async (req, res) => {
  try {
    const { userId } = req.params;
    const { blocked } = req.body;
    
    const result = await UserService.setUserBlocked(
      parseInt(userId),
      blocked === true || blocked === 'true'
    );
    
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
 * PUT /api/user/:userId/vip
 * Set VIP status for user (admin only)
 */
router.put('/:userId/vip', async (req, res) => {
  try {
    const { userId } = req.params;
    const { isVip, vipLevel = 0 } = req.body;
    
    const result = await UserService.setUserVIP(
      parseInt(userId),
      isVip === true || isVip === 'true',
      parseInt(vipLevel)
    );
    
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

export default router;
