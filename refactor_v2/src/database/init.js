import pool from './database.js';

/**
 * Initialize database schema with proper indexes and InnoDB engine
 */
export async function initializeDatabase() {
  const connection = await pool.getConnection();
  
  try {
    await connection.query('START TRANSACTION');

    // Users table - enhanced with more fields
    await connection.query(`
      CREATE TABLE IF NOT EXISTS users (
        id INT PRIMARY KEY AUTO_INCREMENT,
        telegram_id BIGINT UNIQUE NOT NULL,
        username VARCHAR(100),
        first_name VARCHAR(100),
        last_name VARCHAR(100),
        balance DECIMAL(20, 2) DEFAULT 0.00,
        total_deposit DECIMAL(20, 2) DEFAULT 0.00,
        total_withdraw DECIMAL(20, 2) DEFAULT 0.00,
        total_bet DECIMAL(20, 2) DEFAULT 0.00,
        total_win DECIMAL(20, 2) DEFAULT 0.00,
        total_loss DECIMAL(20, 2) DEFAULT 0.00,
        bet_count INT DEFAULT 0,
        win_count INT DEFAULT 0,
        loss_count INT DEFAULT 0,
        rebate_rate DECIMAL(5, 4) DEFAULT 0.0050,
        total_rebate DECIMAL(20, 2) DEFAULT 0.00,
        is_vip BOOLEAN DEFAULT FALSE,
        vip_level INT DEFAULT 0,
        is_blocked BOOLEAN DEFAULT FALSE,
        is_agent BOOLEAN DEFAULT FALSE,
        agent_id INT DEFAULT NULL,
        commission_rate DECIMAL(5, 4) DEFAULT 0.0000,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        last_login_at TIMESTAMP NULL,
        INDEX idx_telegram_id (telegram_id),
        INDEX idx_balance (balance),
        INDEX idx_created_at (created_at),
        INDEX idx_agent_id (agent_id)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);

    // Bets table - complete betting records
    await connection.query(`
      CREATE TABLE IF NOT EXISTS bets (
        id BIGINT PRIMARY KEY AUTO_INCREMENT,
        user_id INT NOT NULL,
        game_period VARCHAR(20) NOT NULL,
        game_type ENUM('dx', 'xiao', 'dan', 'shuang', 'combination') NOT NULL,
        bet_amount DECIMAL(20, 2) NOT NULL,
        expected_win DECIMAL(20, 2) DEFAULT 0.00,
        result ENUM('win', 'lose', 'tie', 'pending') DEFAULT 'pending',
        actual_win DECIMAL(20, 2) DEFAULT 0.00,
        profit DECIMAL(20, 2) DEFAULT 0.00,
        period_result VARCHAR(10),
        status ENUM('active', 'settled', 'cancelled', 'refunded') DEFAULT 'active',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        settled_at TIMESTAMP NULL,
        INDEX idx_user_id (user_id),
        INDEX idx_game_period (game_period),
        INDEX idx_status (status),
        INDEX idx_created_at (created_at),
        INDEX idx_result (result),
        CONSTRAINT fk_bets_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);

    // Game periods table
    await connection.query(`
      CREATE TABLE IF NOT EXISTS game_periods (
        id INT PRIMARY KEY AUTO_INCREMENT,
        period_number VARCHAR(20) UNIQUE NOT NULL,
        open_time DATETIME NOT NULL,
        close_time DATETIME NOT NULL,
        result_value INT,
        result_type ENUM('dx', 'xiao', 'dan', 'shuang'),
        status ENUM('open', 'closed', 'settling', 'settled') DEFAULT 'open',
        total_bet_amount DECIMAL(20, 2) DEFAULT 0.00,
        total_win_amount DECIMAL(20, 2) DEFAULT 0.00,
        profit DECIMAL(20, 2) DEFAULT 0.00,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        settled_at TIMESTAMP NULL,
        INDEX idx_period_number (period_number),
        INDEX idx_status (status),
        INDEX idx_open_time (open_time)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);

    // Transactions table - all money flows
    await connection.query(`
      CREATE TABLE IF NOT EXISTS transactions (
        id BIGINT PRIMARY KEY AUTO_INCREMENT,
        user_id INT NOT NULL,
        type ENUM('deposit', 'withdraw', 'bet', 'win', 'rebate', 'commission', 'adjustment') NOT NULL,
        amount DECIMAL(20, 2) NOT NULL,
        balance_before DECIMAL(20, 2) NOT NULL,
        balance_after DECIMAL(20, 2) NOT NULL,
        reference_id VARCHAR(100),
        reference_type VARCHAR(50),
        description TEXT,
        status ENUM('pending', 'completed', 'failed', 'cancelled') DEFAULT 'pending',
        admin_id INT DEFAULT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        processed_at TIMESTAMP NULL,
        INDEX idx_user_id (user_id),
        INDEX idx_type (type),
        INDEX idx_status (status),
        INDEX idx_created_at (created_at),
        INDEX idx_reference (reference_id, reference_type),
        CONSTRAINT fk_transactions_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);

    // Daily statistics cache table
    await connection.query(`
      CREATE TABLE IF NOT EXISTS daily_stats (
        id INT PRIMARY KEY AUTO_INCREMENT,
        stat_date DATE NOT NULL UNIQUE,
        total_users INT DEFAULT 0,
        active_users INT DEFAULT 0,
        new_users INT DEFAULT 0,
        total_bets INT DEFAULT 0,
        total_bet_amount DECIMAL(20, 2) DEFAULT 0.00,
        total_wins INT DEFAULT 0,
        total_win_amount DECIMAL(20, 2) DEFAULT 0.00,
        platform_profit DECIMAL(20, 2) DEFAULT 0.00,
        total_deposits DECIMAL(20, 2) DEFAULT 0.00,
        total_withdraws DECIMAL(20, 2) DEFAULT 0.00,
        deposit_count INT DEFAULT 0,
        withdraw_count INT DEFAULT 0,
        rebate_total DECIMAL(20, 2) DEFAULT 0.00,
        commission_total DECIMAL(20, 2) DEFAULT 0.00,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        INDEX idx_stat_date (stat_date)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);

    // User session statistics (for real-time dashboards)
    await connection.query(`
      CREATE TABLE IF NOT EXISTS user_period_stats (
        id BIGINT PRIMARY KEY AUTO_INCREMENT,
        user_id INT NOT NULL,
        period_date DATE NOT NULL,
        bet_count INT DEFAULT 0,
        bet_amount DECIMAL(20, 2) DEFAULT 0.00,
        win_count INT DEFAULT 0,
        win_amount DECIMAL(20, 2) DEFAULT 0.00,
        loss_count INT DEFAULT 0,
        loss_amount DECIMAL(20, 2) DEFAULT 0.00,
        profit DECIMAL(20, 2) DEFAULT 0.00,
        rebate_amount DECIMAL(20, 2) DEFAULT 0.00,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        UNIQUE KEY unique_user_period (user_id, period_date),
        INDEX idx_user_id (user_id),
        INDEX idx_period_date (period_date),
        CONSTRAINT fk_stats_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);

    // Admin users table
    await connection.query(`
      CREATE TABLE IF NOT EXISTS admins (
        id INT PRIMARY KEY AUTO_INCREMENT,
        username VARCHAR(50) UNIQUE NOT NULL,
        password_hash VARCHAR(255) NOT NULL,
        email VARCHAR(100),
        role ENUM('super_admin', 'admin', 'operator', 'viewer') DEFAULT 'viewer',
        permissions JSON,
        is_active BOOLEAN DEFAULT TRUE,
        last_login_at TIMESTAMP NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_username (username),
        INDEX idx_role (role)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);

    // System settings table
    await connection.query(`
      CREATE TABLE IF NOT EXISTS system_settings (
        id INT PRIMARY KEY AUTO_INCREMENT,
        setting_key VARCHAR(100) UNIQUE NOT NULL,
        setting_value TEXT,
        setting_type ENUM('string', 'number', 'boolean', 'json') DEFAULT 'string',
        description VARCHAR(255),
        updated_by INT DEFAULT NULL,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        INDEX idx_setting_key (setting_key)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);

    await connection.query('COMMIT');
    console.log('✓ Database schema initialized successfully');
    
  } catch (error) {
    await connection.query('ROLLBACK');
    console.error('✗ Database initialization failed:', error);
    throw error;
  } finally {
    connection.release();
  }
}
