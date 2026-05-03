module.exports = {
  // 数据库配置
  database: {
    host: process.env.DB_HOST || 'localhost',
    port: process.env.DB_PORT || 3306,
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
    database: process.env.DB_NAME || 'ca28_game',
    connectionLimit: 20,
    timezone: '+08:00'
  },

  // Redis配置 (用于缓存和会话)
  redis: {
    host: process.env.REDIS_HOST || 'localhost',
    port: process.env.REDIS_PORT || 6379,
    password: process.env.REDIS_PASSWORD || '',
    db: 0
  },

  // Telegram Bot配置
  telegram: {
    botToken: process.env.TG_BOT_TOKEN || '',
    webhookUrl: process.env.TG_WEBHOOK_URL || '',
    adminIds: process.env.TG_ADMIN_IDS ? process.env.TG_ADMIN_IDS.split(',').map(id => parseInt(id)) : []
  },

  // JWT认证配置
  jwt: {
    secret: process.env.JWT_SECRET || 'your-super-secret-jwt-key-change-in-production',
    expiresIn: '7d',
    refreshExpiresIn: '30d'
  },

  // 安全配置
  security: {
    bcryptRounds: 10,
    maxLoginAttempts: 5,
    lockoutDuration: 15 * 60 * 1000 // 15分钟
  },

  // 投注限制
  betting: {
    minAmount: parseFloat(process.env.MIN_BET_AMOUNT) || 1.00,
    maxAmount: parseFloat(process.env.MAX_BET_AMOUNT) || 10000.00,
    maxBetPerRound: parseInt(process.env.MAX_BET_PER_ROUND) || 100,
    cooldownPeriod: parseInt(process.env.BET_COOLDOWN_MS) || 1000 // 1秒冷却
  },

  // 赔率配置 (可从数据库动态加载)
  odds: {
    big: 1.96,
    small: 1.96,
    odd: 1.96,
    even: 1.96,
    red: 1.96,
    green: 1.96,
    blue: 1.96,
    number_0: 9.00,
    number_28: 9.00,
    specific_number: 9.00
  },

  // 反水配置
  rebate: {
    enabled: true,
    percentage: 0.005, // 0.5%
    minAmount: 100, // 最低反水门槛
    maxAmount: 5000 // 单次最高反水
  },

  // 风控配置
  riskControl: {
    enabled: true,
    thresholds: {
      largeBet: 5000, // 大额投注预警
      frequentLoss: 10, // 连续亏损次数
      rapidBet: 20, // 短时间内下注次数
      winRate: 0.8 // 异常高胜率预警
    }
  },

  // API限流配置
  rateLimit: {
    windowMs: 60 * 1000, // 1分钟
    maxRequests: 100
  },

  // 日志配置
  logging: {
    level: process.env.LOG_LEVEL || 'info',
    directory: './logs'
  },

  // 环境
  env: process.env.NODE_ENV || 'development',
  port: process.env.PORT || 3000
};
