-- ==========================================
-- 加拿大28 Telegram游戏系统 - 重构版数据库脚本
-- 目标：生产级安全、高性能报表、完整审计
-- ==========================================

SET NAMES utf8mb4;
SET FOREIGN_KEY_CHECKS = 0;

-- 1. 用户表 (Users)
-- 改进：增加乐观锁(version)、风控字段、精确的资金记录
DROP TABLE IF EXISTS `users`;
CREATE TABLE `users` (
  `id` bigint(20) NOT NULL AUTO_INCREMENT,
  `telegram_id` bigint(20) NOT NULL COMMENT 'TG ID',
  `username` varchar(100) DEFAULT NULL COMMENT 'TG用户名',
  `first_name` varchar(100) DEFAULT NULL,
  `last_name` varchar(100) DEFAULT NULL,
  `balance` decimal(20,2) NOT NULL DEFAULT '0.00' COMMENT '当前余额',
  `frozen_balance` decimal(20,2) NOT NULL DEFAULT '0.00' COMMENT '冻结余额(下注中)',
  `total_deposit` decimal(20,2) NOT NULL DEFAULT '0.00' COMMENT '累计充值',
  `total_withdraw` decimal(20,2) NOT NULL DEFAULT '0.00' COMMENT '累计提现',
  `total_bet` decimal(20,2) NOT NULL DEFAULT '0.00' COMMENT '累计投注额',
  `total_win` decimal(20,2) NOT NULL DEFAULT '0.00' COMMENT '累计中奖',
  `total_profit` decimal(20,2) NOT NULL DEFAULT '0.00' COMMENT '累计盈亏(平台视角: 输为正,赢为负)',
  `bet_count` int(11) NOT NULL DEFAULT '0' COMMENT '总投注次数',
  `win_count` int(11) NOT NULL DEFAULT '0' COMMENT '总中奖次数',
  `role` tinyint(4) NOT NULL DEFAULT '0' COMMENT '0:用户 1:代理 99:管理员',
  `status` tinyint(4) NOT NULL DEFAULT '1' COMMENT '1:正常 0:封禁',
  `risk_level` tinyint(4) DEFAULT '0' COMMENT '风控等级 0:低 1:中 2:高',
  `last_login_ip` varchar(45) DEFAULT NULL,
  `created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  `version` int(11) NOT NULL DEFAULT '0' COMMENT '乐观锁版本号',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_telegram_id` (`telegram_id`),
  KEY `idx_status` (`status`),
  KEY `idx_risk` (`risk_level`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='用户账户表';

-- 2. 游戏期数表 (Game Rounds)
-- 改进：明确状态机，记录开奖详情
DROP TABLE IF EXISTS `game_rounds`;
CREATE TABLE `game_rounds` (
  `id` bigint(20) NOT NULL AUTO_INCREMENT,
  `period` varchar(20) NOT NULL COMMENT '期号 (如 20231027001)',
  `game_type` varchar(20) NOT NULL DEFAULT 'CA28' COMMENT '游戏类型',
  `status` tinyint(4) NOT NULL DEFAULT '0' COMMENT '0:待下注 1:停止下注 2:已开奖 3:已结算',
  `result_number` int(11) DEFAULT NULL COMMENT '开奖数字 (0-27)',
  `result_detail` json DEFAULT NULL COMMENT '开奖详情 {sum: 13, big: true, odd: true, color: red}',
  `start_time` datetime NOT NULL,
  `end_time` datetime NOT NULL COMMENT '截止下注时间',
  `settle_time` datetime DEFAULT NULL COMMENT '结算完成时间',
  `total_bet_amount` decimal(20,2) DEFAULT '0.00' COMMENT '本期总投注额',
  `total_payout` decimal(20,2) DEFAULT '0.00' COMMENT '本期总派奖',
  `platform_profit` decimal(20,2) DEFAULT '0.00' COMMENT '本期平台盈亏',
  `created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_period` (`period`),
  KEY `idx_status_time` (`status`, `end_time`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='游戏期数表';

-- 3. 投注记录表 (Bets) - 核心表
-- 改进：完整记录下注快照，支持复杂查询和报表
DROP TABLE IF EXISTS `bets`;
CREATE TABLE `bets` (
  `id` bigint(20) NOT NULL AUTO_INCREMENT,
  `user_id` bigint(20) NOT NULL,
  `period` varchar(20) NOT NULL COMMENT '期号',
  `game_type` varchar(20) NOT NULL,
  `bet_type` varchar(50) NOT NULL COMMENT '下注类型 (e.g., big, small, 28, specific_number)',
  `bet_content` varchar(100) NOT NULL COMMENT '下注具体内容描述',
  `amount` decimal(20,2) NOT NULL COMMENT '下注金额',
  `odds` decimal(10,4) NOT NULL COMMENT '下注时赔率',
  `potential_win` decimal(20,2) NOT NULL COMMENT '预期奖金',
  `status` tinyint(4) NOT NULL DEFAULT '0' COMMENT '0:处理中 1:中奖 2:未中奖 3:撤销/无效',
  `payout` decimal(20,2) DEFAULT '0.00' COMMENT '实际派奖金额',
  `profit` decimal(20,2) DEFAULT '0.00' COMMENT '用户盈亏 (正为赢,负为输)',
  `platform_profit` decimal(20,2) DEFAULT '0.00' COMMENT '平台盈亏 (正为赢,负为输)',
  `ip_address` varchar(45) DEFAULT NULL,
  `created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `settled_at` timestamp NULL DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_user_period` (`user_id`, `period`),
  KEY `idx_period_status` (`period`, `status`),
  KEY `idx_created_at` (`created_at`),
  CONSTRAINT `fk_bets_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='投注记录表';

-- 4. 资金流水表 (Transactions)
-- 改进：每一笔资金变动都有据可查，关联业务ID
DROP TABLE IF EXISTS `transactions`;
CREATE TABLE `transactions` (
  `id` bigint(20) NOT NULL AUTO_INCREMENT,
  `user_id` bigint(20) NOT NULL,
  `type` tinyint(4) NOT NULL COMMENT '1:充值 2:提现 3:下注冻结 4:下注结算(退本) 5:中奖派发 6:反水 7:管理员调整',
  `amount` decimal(20,2) NOT NULL,
  `balance_before` decimal(20,2) NOT NULL,
  `balance_after` decimal(20,2) NOT NULL,
  `biz_type` varchar(20) DEFAULT NULL COMMENT '业务类型: deposit, withdraw, bet, game_result',
  `biz_id` bigint(20) DEFAULT NULL COMMENT '关联业务ID (如bet_id, withdraw_id)',
  `remark` varchar(255) DEFAULT NULL,
  `operator_id` bigint(20) DEFAULT NULL COMMENT '操作人ID (0为系统)',
  `created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_user_type` (`user_id`, `type`),
  KEY `idx_biz` (`biz_type`, `biz_id`),
  CONSTRAINT `fk_trans_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='资金流水表';

-- 5. 每日统计报表表 (Daily Stats) - 用于加速后台报表
-- 改进：定时任务每晚生成，后台直接查此表，无需聚合计算
DROP TABLE IF EXISTS `daily_stats`;
CREATE TABLE `daily_stats` (
  `id` bigint(20) NOT NULL AUTO_INCREMENT,
  `stat_date` date NOT NULL,
  `new_users` int(11) NOT NULL DEFAULT '0',
  `active_users` int(11) NOT NULL DEFAULT '0',
  `total_bet_amount` decimal(20,2) NOT NULL DEFAULT '0.00',
  `total_bet_count` int(11) NOT NULL DEFAULT '0',
  `total_payout` decimal(20,2) NOT NULL DEFAULT '0.00',
  `platform_profit` decimal(20,2) NOT NULL DEFAULT '0.00',
  `total_deposit` decimal(20,2) NOT NULL DEFAULT '0.00',
  `total_withdraw` decimal(20,2) NOT NULL DEFAULT '0.00',
  `deposit_count` int(11) NOT NULL DEFAULT '0',
  `withdraw_count` int(11) NOT NULL DEFAULT '0',
  `created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_stat_date` (`stat_date`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='每日运营统计报表';

-- 6. 系统配置表 (Config)
-- 改进：动态配置赔率、开关，无需改代码
DROP TABLE IF EXISTS `system_config`;
CREATE TABLE `system_config` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `config_key` varchar(50) NOT NULL,
  `config_value` text,
  `description` varchar(255) DEFAULT NULL,
  `updated_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_key` (`config_key`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='系统配置表';

-- 初始化默认配置
INSERT INTO `system_config` (`config_key`, `config_value`, `description`) VALUES 
('bot_status', 'running', '机器人运行状态: running, stopped'),
('min_bet_amount', '1.00', '最小下注金额'),
('max_bet_amount', '10000.00', '最大下注金额'),
('maintenance_mode', 'false', '维护模式开关');

SET FOREIGN_KEY_CHECKS = 1;
