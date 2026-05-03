# Canada 28 Refactored System - V2

## 重构说明

这是一个完全重构的加拿大 28 Telegram 游戏系统后端，解决了原系统的所有核心问题：

### 主要改进

**1. 安全性提升**
- ✅ 参数化查询防止 SQL 注入
- ✅ JWT 认证和角色权限控制
- ✅ API 限流防护
- ✅ Helmet 安全头
- ✅ 事务处理确保数据一致性

**2. 数据库优化**
- ✅ InnoDB 引擎支持事务
- ✅ 完整索引优化查询性能
- ✅ 外键约束保证数据完整性
- ✅ 统计表缓存提升报表速度

**3. 功能增强**
- ✅ 完整用户统计（投注次数、中奖率、盈亏）
- ✅ 分页投注记录（支持筛选、排序）
- ✅ 10+ 种报表功能
- ✅ 实时平台概览
- ✅ 风控监控（大额投注预警）
- ✅ 代理佣金结算

**4. 代码质量**
- ✅ ES6+ 模块化架构
- ✅ Service 层业务逻辑封装
- ✅ 统一错误处理
- ✅ 结构化日志记录
- ✅ RESTful API 设计

## 项目结构

```
refactor_v2/
├── src/
│   ├── config/          # 配置文件
│   │   └── database.js  # 数据库连接池
│   ├── controllers/     # 控制器层
│   ├── models/          # 数据模型
│   ├── routes/          # 路由定义
│   │   └── admin.js     # 管理后台 API
│   ├── middleware/      # 中间件
│   │   ├── auth.js      # JWT 认证
│   │   └── rateLimit.js # API 限流
│   ├── services/        # 业务逻辑层
│   │   ├── userService.js    # 用户服务
│   │   └── reportService.js  # 报表服务
│   ├── database/        # 数据库脚本
│   │   └── init.js      # 初始化表结构
│   ├── telegram/        # Telegram Bot 集成
│   ├── utils/           # 工具函数
│   └── index.js         # 应用入口
├── package.json
└── .env.example
```

## 快速开始

### 1. 安装依赖

```bash
cd refactor_v2
npm install
```

### 2. 配置环境变量

```bash
cp .env.example .env
# 编辑 .env 文件，填入数据库配置、JWT 密钥等
```

### 3. 初始化数据库

```bash
npm run db:init
```

### 4. 启动服务

开发模式：
```bash
npm run dev
```

生产模式：
```bash
npm start
```

## API 接口文档

### 用户管理

| 接口 | 方法 | 描述 |
|------|------|------|
| `/api/admin/users` | GET | 获取用户列表（分页、筛选） |
| `/api/admin/users/:id/stats` | GET | 获取用户完整统计 |
| `/api/admin/users/:id/bets` | GET | 获取用户投注记录（分页） |

### 报表系统

| 接口 | 方法 | 描述 |
|------|------|------|
| `/api/admin/reports/overview` | GET | 实时平台概览 |
| `/api/admin/reports/daily` | GET | 每日汇总报表 |
| `/api/admin/reports/profit-ranking` | GET | 用户盈亏排行榜 |
| `/api/admin/reports/game-types` | GET | 游戏类型统计 |
| `/api/admin/reports/hourly-trend` | GET | 小时趋势分析 |
| `/api/admin/reports/large-bets` | GET | 大额投注监控 |
| `/api/admin/reports/agent-commission` | GET | 代理佣金报表 |
| `/api/admin/reports/transactions` | GET | 充值提现分析 |

## 对比原系统

| 功能 | 原系统 | 重构后 |
|------|--------|--------|
| SQL 安全 | ❌ 字符串拼接 | ✅ 参数化查询 |
| 投注记录 | ❌ 硬编码 100 条 | ✅ 完整分页 |
| 用户统计 | ❌ 4 个字段 | ✅ 15+ 字段 |
| 中奖率 | ❌ 无 | ✅ 精确计算 |
| 报表功能 | ❌ 基础 4 个 | ✅ 10+ 种 |
| 权限控制 | ❌ 无 | ✅ RBAC |
| 事务处理 | ❌ 无 | ✅ 完整支持 |
| API 限流 | ❌ 无 | ✅ 多层限流 |

## 下一步计划

1. **Telegram Bot 集成** - 在 `src/telegram/` 目录下实现机器人逻辑
2. **前端管理面板** - Vue3 + Element Plus 开发可视化后台
3. **Redis 缓存** - 提升高频查询性能
4. **定时任务** - 自动结算、报表生成
5. **WebSocket** - 实时数据推送

## 注意事项

⚠️ **生产环境部署前必须：**
- 修改 `.env` 中的默认密钥
- 配置 HTTPS
- 设置合适的数据库连接池大小
- 配置日志轮转
- 设置防火墙规则
