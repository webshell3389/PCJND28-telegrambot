# Canada 28 Refactored Backend System

## 项目概述

本项目是将原有的 `app.js` Telegram 机器人应用完全重构为现代化的后端服务架构。新系统采用模块化设计，具有更好的可维护性、可扩展性和性能。

## 架构特点

### 1. 分层架构
```
src/
├── config/          # 配置文件
│   └── database.js  # 数据库连接配置
├── routes/          # API 路由
│   ├── admin.js     # 管理后台 API
│   ├── game.js      # 游戏相关 API
│   └── user.js      # 用户相关 API
├── services/        # 业务逻辑层
│   ├── betService.js       # 投注服务
│   ├── userService.js      # 用户服务
│   ├── game/
│   │   └── gameService.js  # 游戏核心逻辑
│   └── cron/
│       └── scheduler.js    # 定时任务调度
├── middleware/      # 中间件
│   ├── auth.js      # 认证中间件
│   └── rateLimit.js # 限流中间件
├── database/        # 数据库相关
│   └── init.js      # 数据库初始化
└── index.js         # 应用入口
```

### 2. 核心功能模块

#### 游戏服务 (gameService.js)
- **GameResultCalculator**: 游戏结果计算
  - 大小单双判断
  - 豹子、顺子、对子检测
  - 极值（极大/极小）判断
  - 赔率计算

- **BetValidator**: 投注验证
  - 金额验证
  - 余额检查
  - 命令解析

#### 投注服务 (betService.js)
- 投注下单
- 投注取消
- 开奖结算
- 赔率计算
- 投注记录查询

#### 用户服务 (userService.js)
- 用户创建/获取
- 余额管理
- 存款/取款
- 返水分发
- 用户统计
- VIP 管理

#### 定时任务 (scheduler.js)
- 每日 23:59 自动返水
- 每日 00:01 统计重置
- 每 3 分钟生成新期数
- 每周日清理旧数据

### 3. 数据库设计

使用 InnoDB 引擎，支持事务和外键约束：

**主要表结构:**
- `users`: 用户信息（余额、统计、VIP 状态等）
- `bets`: 投注记录
- `game_periods`: 期数管理
- `transactions`: 交易流水
- `daily_stats`: 每日统计
- `user_period_stats`: 用户周期统计
- `admins`: 管理员账户
- `system_settings`: 系统设置

### 4. API 接口

#### 游戏 API (`/api/game`)
```
POST   /bet              # 下注
POST   /bet/cancel       # 取消投注
GET    /bets/:userId     # 查询投注记录
GET    /stats/today/:userId  # 今日统计
POST   /result           # 设置开奖结果
GET    /period/current   # 当前期数
GET    /history          # 历史开奖
```

#### 用户 API (`/api/user`)
```
GET    /:telegramId           # 获取/创建用户
GET    /:userId/balance       # 查询余额
GET    /:userId/stats         # 用户统计
POST   /:userId/deposit       # 存款
POST   /:userId/withdraw      # 取款
GET    /list                  # 用户列表
PUT    /:userId/block         # 封禁用户
PUT    /:userId/vip           # VIP 设置
```

#### 管理 API (`/api/admin`)
```
# 管理后台相关接口
```

### 5. 安全特性

- Helmet.js 安全头
- CORS 跨域控制
- JWT 认证
- 请求速率限制
- SQL 注入防护（参数化查询）
- 输入验证

### 6. 日志与监控

使用 Winston 日志库：
- 控制台输出
- 错误日志文件
- 综合日志文件
- JSON 格式便于分析

## 安装部署

### 环境要求
- Node.js >= 18.0.0
- MySQL >= 8.0
- Redis (可选，用于缓存)

### 安装步骤

```bash
cd refactor_v2

# 安装依赖
npm install

# 配置环境变量
cp .env.example .env
# 编辑 .env 文件配置数据库等信息

# 初始化数据库
npm run db:init

# 启动服务
npm start

# 开发模式
npm run dev
```

### 环境变量 (.env)

```env
# 服务器
PORT=3000
NODE_ENV=development

# 数据库
DB_HOST=localhost
DB_PORT=3306
DB_USER=root
DB_PASSWORD=your_password
DB_NAME=canada28_v2

# Redis (可选)
REDIS_HOST=localhost
REDIS_PORT=6379

# JWT
JWT_SECRET=your_jwt_secret
JWT_EXPIRES_IN=7d

# Telegram Bot
TELEGRAM_BOT_TOKEN=your_bot_token
```

## 与原 app.js 的对比

| 特性 | 原 app.js | 重构后 |
|------|----------|--------|
| 架构 | 单文件 | 模块化 |
| 数据库 | 回调 | Promise/async-await |
| 错误处理 | console.log | Winston 日志 |
| 代码行数 | ~3700 行 | ~800 行核心 |
| 可测试性 | 低 | 高 |
| 可维护性 | 低 | 高 |
| API 接口 | 无 | RESTful |
| 定时任务 | setInterval | node-cron |

## 开发指南

### 添加新功能

1. 在 `services/` 创建业务逻辑
2. 在 `routes/` 添加 API 端点
3. 在 `database/init.js` 更新表结构（如需要）
4. 编写单元测试

### 代码规范

- 使用 ES6+ 语法
- async/await 处理异步
- JSDoc 注释
- 统一的错误处理

## 后续计划

- [ ] Telegram Bot 集成
- [ ] WebSocket 实时推送
- [ ] 管理后台前端
- [ ] 单元测试覆盖
- [ ] Docker 容器化
- [ ] CI/CD 流程

## 许可证

MIT License
