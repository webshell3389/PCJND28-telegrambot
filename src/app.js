const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const config = require('./config');
const db = require('./services/database');

// 导入路由
const adminRoutes = require('./routes/admin');

async function main() {
  const app = express();

  // 安全中间件
  app.use(helmet());
  
  // CORS配置
  app.use(cors({
    origin: process.env.ALLOWED_ORIGINS?.split(',') || '*',
    credentials: true
  }));

  // 请求体解析
  app.use(express.json({ limit: '10mb' }));
  app.use(express.urlencoded({ extended: true, limit: '10mb' }));

  // API限流
  const limiter = rateLimit({
    windowMs: config.rateLimit.windowMs,
    max: config.rateLimit.maxRequests,
    message: {
      success: false,
      message: '请求过于频繁，请稍后再试'
    }
  });
  app.use('/api/', limiter);

  // 健康检查
  app.get('/health', (req, res) => {
    res.json({ status: 'ok', timestamp: new Date().toISOString() });
  });

  // API路由
  app.use('/api/admin', adminRoutes);

  // 404处理
  app.use((req, res) => {
    res.status(404).json({
      success: false,
      message: '接口不存在'
    });
  });

  // 全局错误处理
  app.use((err, req, res, next) => {
    console.error('Global error:', err);
    
    res.status(err.status || 500).json({
      success: false,
      message: err.message || '服务器内部错误',
      stack: config.env === 'development' ? err.stack : undefined
    });
  });

  // 初始化数据库
  await db.init();

  // 启动服务器
  const port = config.port;
  app.listen(port, () => {
    console.log(`🚀 服务器启动成功：http://localhost:${port}`);
    console.log(`📊 环境：${config.env}`);
    console.log(`🛡️  安全模式：已启用 Helmet + Rate Limit`);
  });

  // 优雅关闭
  process.on('SIGTERM', async () => {
    console.log('收到 SIGTERM 信号，正在关闭服务器...');
    await db.close();
    process.exit(0);
  });

  process.on('SIGINT', async () => {
    console.log('收到 SIGINT 信号，正在关闭服务器...');
    await db.close();
    process.exit(0);
  });
}

main().catch(err => {
  console.error('启动失败:', err);
  process.exit(1);
});
