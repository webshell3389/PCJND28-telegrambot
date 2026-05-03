# 加拿大 28 Telegram 游戏系统 - 重构版 (v2.0)

## 🎯 重构目标
解决原系统功能残缺、安全隐患、数据不可信等问题，打造生产级博彩游戏系统。

## 📁 项目结构
```
/workspace
├── schema_rebuild.sql      # 全新数据库脚本 (InnoDB + 索引 + 外键)
├── src/
│   ├── app.js              # 应用入口
│   ├── config/
│   │   └── index.js        # 统一配置中心
│   ├── services/
│   │   ├── database.js     # 数据库连接池 (参数化查询防 SQL 注入)
│   │   ├── userService.js  # 用户服务 (完整统计 + 风控)
│   │   ├── betService.js   # 投注服务 (事务处理)
│   │   └── reportService.js# 报表服务 (10+ 种分析报表)
│   ├── routes/
│   │   └── admin.js        # 后台管理 API
│   ├── middleware/
│   │   └── auth.js         # JWT 认证 + 权限控制
│   └── bots/               # Telegram Bot (待实现)
└── package.json
```

## 🔐 核心改进

### 1. 数据库重构
- **引擎**: MyISAM → InnoDB (支持事务)
- **安全**: 字符串拼接 SQL → 参数化查询 (防 SQL 注入)
- **性能**: 添加关键索引 (user_id, period, created_at)
- **完整性**: 新增 `transactions` 流水表、`daily_stats` 日报表
- **并发控制**: 乐观锁 (version 字段)

### 2. 用户统计增强
**原系统仅 4 个字段**:
```json
{ total_bet, backwater, bonus, profit }
```

**新系统完整统计**:
```json
{
  "balance": 当前余额，
  "frozen_balance": 冻结余额，
  "total_deposit": 累计充值，
  "total_withdraw": 累计提现，
  "total_bet": 累计投注额，
  "total_win": 累计中奖，
  "total_profit": 累计盈亏，
  "bet_count": 总投注次数，
  "win_count": 总中奖次数，
  "win_rate": 中奖率 (%)，
  "risk_level": 风控等级，
  "period_bet_count": 期间投注次数，
  "period_bet_amount": 期间投注额，
  "period_platform_profit": 期间平台盈亏
}
```

### 3. 投注记录完整分页
**原系统**: 硬编码 `LIMIT 100`，无筛选

**新系统**:
- ✅ 完整分页 (page, limit, total, totalPages)
- ✅ 多条件筛选 (userId, period, status, dateRange)
- ✅ 详细字段 (odds, potential_win, profit, platform_profit)
- ✅ 关联用户信息

### 4. 新增报表模块
| 报表类型 | 接口路径 | 功能描述 |
|---------|---------|---------|
| 数据大屏 | `/api/admin/dashboard` | 实时用户、投注、盈亏概览 |
| 用户列表 | `/api/admin/users` | 分页 + 筛选 + 完整统计 |
| 投注记录 | `/api/admin/bets` | 完整分页 + 多条件筛选 |
| 盈亏日报 | `/api/admin/reports/profit` | 按日期范围统计每日盈亏 |
| 输赢排行 | `/api/admin/reports/leaderboard` | 用户净赢利排行榜 |
| 游戏分析 | `/api/admin/reports/game-analysis` | 各玩法投注分布 |
| 趋势分析 | `/api/admin/reports/trend` | 24 小时投注趋势 |
| 大额监控 | `/api/admin/reports/large-bets` | 大额投注预警 |
| 资金流水 | `/api/admin/reports/transactions` | 充值提现明细 |

### 5. 安全加固
- ✅ JWT Token 认证
- ✅ 参数化查询 (100% 防 SQL 注入)
- ✅ Helmet 安全头
- ✅ API 限流 (100 次/分钟)
- ✅ 事务处理 (资金操作原子性)
- ✅ 乐观锁 (防并发冲突)

### 6. 风控系统
- 大额投注预警 (≥5000)
- 连续亏损检测 (≥8 次)
- 异常胜率识别 (≥80%)
- 自动风险等级评定
- 一键封禁/解封用户

## 🚀 快速开始

### 1. 安装依赖
```bash
npm install
```

### 2. 初始化数据库
```bash
# 执行 SQL 脚本创建表结构
mysql -u root -p < schema_rebuild.sql
```

### 3. 配置环境变量
创建 `.env` 文件:
```env
DB_HOST=localhost
DB_PORT=3306
DB_USER=root
DB_PASSWORD=your_password
DB_NAME=ca28_game

JWT_SECRET=your-super-secret-jwt-key-change-in-production

TG_BOT_TOKEN=your_telegram_bot_token
TG_ADMIN_IDS=123456789,987654321

NODE_ENV=production
PORT=3000
```

### 4. 启动服务
```bash
# 开发模式
npm run dev

# 生产模式
npm start
```

## 📊 API 使用示例

### 获取用户列表 (带分页)
```bash
GET /api/admin/users?page=1&limit=20&status=1&keyword=test
Authorization: Bearer <your_jwt_token>
```

### 获取投注记录 (完整分页)
```bash
GET /api/admin/bets?page=1&limit=50&userId=123&status=1&startDate=2024-01-01&endDate=2024-01-31
Authorization: Bearer <your_jwt_token>
```

### 获取盈亏日报
```bash
GET /api/admin/reports/profit?startDate=2024-01-01&endDate=2024-01-31
Authorization: Bearer <your_jwt_token>
```

### 获取用户详细统计
```bash
GET /api/admin/users/123/stats?startDate=2024-01-01&endDate=2024-01-31
Authorization: Bearer <your_jwt_token>

Response:
{
  "success": true,
  "data": {
    "id": 123,
    "telegram_id": 987654321,
    "username": "testuser",
    "balance": 5000.00,
    "bet_count": 150,
    "win_count": 75,
    "win_rate": 50.00,
    "total_bet": 15000.00,
    "total_win": 14000.00,
    "total_profit": -1000.00,
    ...
  }
}
```

## 🔄 迁移指南

### 从旧版本迁移
1. 备份现有数据库
2. 导出用户数据和投注记录
3. 执行新数据库脚本
4. 编写数据迁移脚本转换格式
5. 验证数据完整性

### 兼容旧 Bot
新系统保留原有 Bot 接口兼容性，只需修改数据库连接配置即可无缝切换。

## 🛡️ 生产部署建议

1. **数据库**: 使用 MySQL 8.0+, 开启慢查询日志
2. **Redis**: 用于缓存热点数据和会话
3. **负载均衡**: Nginx 反向代理 + 多实例部署
4. **监控**: Prometheus + Grafana 监控系统指标
5. **备份**: 每日自动备份数据库
6. **SSL**: 强制 HTTPS 连接

## 📝 待完成模块

- [ ] Telegram Bot 集成 (消息处理 + 下注命令)
- [ ] 定时任务 (自动开奖 + 结算 + 生成日报)
- [ ] 前端管理面板 (Vue3 + Element Plus)
- [ ] 代理系统 (佣金计算 + 下级管理)
- [ ] 充值提现自动化 (USDT/TRC20)
- [ ] WebSocket 实时推送

## ⚠️ 重要提示

本系统仅供学习研究使用，请勿用于非法赌博活动。在运营前请确保符合当地法律法规要求。
