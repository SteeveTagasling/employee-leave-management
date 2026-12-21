CREATE DATABASE IF NOT EXISTS employee_leave_management
  CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE employee_leave_management;

CREATE TABLE IF NOT EXISTS employee_records (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  employee_no VARCHAR(40) NOT NULL UNIQUE,
  full_name VARCHAR(150) NOT NULL,
  email VARCHAR(254) NULL,
  phone_number VARCHAR(40) NULL,
  department VARCHAR(120) NULL,
  job_title VARCHAR(120) NULL,
  date_hired DATE NULL,
  employment_status ENUM('active','inactive') NOT NULL DEFAULT 'active',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS users (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  employee_id BIGINT UNSIGNED NULL,
  username VARCHAR(60) NOT NULL UNIQUE,
  display_name VARCHAR(150) NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  role ENUM('employee','admin') NOT NULL DEFAULT 'employee',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_users_employee_id (employee_id),
  CONSTRAINT fk_users_employee_record FOREIGN KEY (employee_id) REFERENCES employee_records(id) ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS api_tokens (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id BIGINT UNSIGNED NOT NULL,
  token_hash CHAR(64) NOT NULL UNIQUE,
  expires_at DATETIME NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_tokens_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  INDEX idx_tokens_expiry (expires_at)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS leave_types (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(80) NOT NULL UNIQUE,
  points DECIMAL(6,2) NOT NULL DEFAULT 0.00,
  deduct_from ENUM('none','vacation','sick') NOT NULL DEFAULT 'none',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

SET @leave_type_points_exists = (
  SELECT COUNT(*)
  FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE()
    AND TABLE_NAME = 'leave_types'
    AND COLUMN_NAME = 'points'
);

SET @leave_type_points_statement = IF(
  @leave_type_points_exists = 0,
  'ALTER TABLE leave_types ADD COLUMN points DECIMAL(6,2) NOT NULL DEFAULT 0.00 AFTER name',
  'SELECT 1'
);

PREPARE leave_type_points_migration FROM @leave_type_points_statement;
EXECUTE leave_type_points_migration;
DEALLOCATE PREPARE leave_type_points_migration;

SET @add_deduction = NOT EXISTS (
  SELECT 1 FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'leave_types' AND COLUMN_NAME = 'deduct_from'
);
SET @deduction_sql = IF(@add_deduction,
  'ALTER TABLE leave_types ADD COLUMN deduct_from ENUM(''none'',''vacation'',''sick'') NOT NULL DEFAULT ''none'' AFTER points',
  'SELECT 1'
);
PREPARE deduction_migration FROM @deduction_sql;
EXECUTE deduction_migration;
DEALLOCATE PREPARE deduction_migration;

UPDATE leave_types
SET deduct_from = CASE
  WHEN LOWER(TRIM(name)) IN ('annual', 'annual leave', 'vacation', 'vacation leave', 'vl') THEN 'vacation'
  WHEN LOWER(TRIM(name)) IN ('sick', 'sick leave', 'sl') THEN 'sick'
  ELSE 'none'
END
WHERE @add_deduction = 1;

CREATE TABLE IF NOT EXISTS employee_leave_types (
  employee_id BIGINT UNSIGNED NOT NULL,
  leave_type_id BIGINT UNSIGNED NOT NULL,
  days_allowed SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  assigned_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (employee_id, leave_type_id),
  CONSTRAINT fk_employee_leave_types_employee FOREIGN KEY (employee_id) REFERENCES employee_records(id) ON DELETE CASCADE,
  CONSTRAINT fk_employee_leave_types_type FOREIGN KEY (leave_type_id) REFERENCES leave_types(id) ON DELETE CASCADE
) ENGINE=InnoDB;

SET @employee_leave_days_exists = (
  SELECT COUNT(*)
  FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE()
    AND TABLE_NAME = 'employee_leave_types'
    AND COLUMN_NAME = 'days_allowed'
);

SET @employee_leave_days_statement = IF(
  @employee_leave_days_exists = 0,
  'ALTER TABLE employee_leave_types ADD COLUMN days_allowed SMALLINT UNSIGNED NOT NULL DEFAULT 0 AFTER leave_type_id',
  'SELECT 1'
);

PREPARE employee_leave_days_migration FROM @employee_leave_days_statement;
EXECUTE employee_leave_days_migration;
DEALLOCATE PREPARE employee_leave_days_migration;

CREATE TABLE IF NOT EXISTS employee_leaves (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  employee_id BIGINT UNSIGNED NOT NULL,
  created_by BIGINT UNSIGNED NOT NULL,
  leave_type VARCHAR(80) NOT NULL,
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  reason TEXT NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_employee_leaves_employee FOREIGN KEY (employee_id) REFERENCES employee_records(id),
  CONSTRAINT fk_employee_leaves_creator FOREIGN KEY (created_by) REFERENCES users(id),
  INDEX idx_employee_leaves_employee (employee_id, start_date),
  INDEX idx_employee_leaves_dates (start_date, end_date),
  CHECK (end_date >= start_date)
) ENGINE=InnoDB;

ALTER TABLE employee_leaves
  MODIFY leave_type VARCHAR(80) NOT NULL;

CREATE TABLE IF NOT EXISTS leave_card_entries (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  employee_id BIGINT UNSIGNED NOT NULL,
  leave_id BIGINT UNSIGNED NULL UNIQUE,
  start_date DATE NULL,
  end_date DATE NULL,
  particulars VARCHAR(255) NULL,
  allocations JSON NULL,
  remarks TEXT NULL,
  vacation_earned DECIMAL(9,3) NULL,
  vacation_paid DECIMAL(9,3) NULL,
  vacation_unpaid DECIMAL(9,3) NULL,
  sick_earned DECIMAL(9,3) NULL,
  sick_paid DECIMAL(9,3) NULL,
  sick_unpaid DECIMAL(9,3) NULL,
  updated_by BIGINT UNSIGNED NOT NULL,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_card_employee FOREIGN KEY (employee_id) REFERENCES employee_records(id),
  CONSTRAINT fk_card_leave FOREIGN KEY (leave_id) REFERENCES employee_leaves(id) ON DELETE CASCADE,
  CONSTRAINT fk_card_editor FOREIGN KEY (updated_by) REFERENCES users(id),
  CHECK (leave_id IS NOT NULL OR (start_date IS NOT NULL AND end_date >= start_date AND particulars IS NOT NULL))
) ENGINE=InnoDB;

SET @allocation_sql = IF(
  EXISTS (SELECT 1 FROM information_schema.COLUMNS
          WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'leave_card_entries' AND COLUMN_NAME = 'allocations'),
  'SELECT 1',
  'ALTER TABLE leave_card_entries ADD COLUMN allocations JSON NULL AFTER particulars'
);
PREPARE allocation_migration FROM @allocation_sql;
EXECUTE allocation_migration;
DEALLOCATE PREPARE allocation_migration;

CREATE TABLE IF NOT EXISTS leave_card_history (
  employee_id BIGINT UNSIGNED NOT NULL,
  source_row INT UNSIGNED NOT NULL,
  card_year SMALLINT UNSIGNED NOT NULL,
  period_label VARCHAR(255) NOT NULL,
  particulars VARCHAR(255) NULL,
  vacation_earned DECIMAL(9,3) NULL,
  vacation_paid DECIMAL(9,3) NULL,
  vacation_unpaid DECIMAL(9,3) NULL,
  vacation_balance DECIMAL(9,3) NULL,
  sick_earned DECIMAL(9,3) NULL,
  sick_paid DECIMAL(9,3) NULL,
  sick_unpaid DECIMAL(9,3) NULL,
  sick_balance DECIMAL(9,3) NULL,
  remarks TEXT NULL,
  vacation_error BOOLEAN NOT NULL DEFAULT FALSE,
  sick_error BOOLEAN NOT NULL DEFAULT FALSE,
  PRIMARY KEY (employee_id, source_row),
  CONSTRAINT fk_card_history_employee FOREIGN KEY (employee_id) REFERENCES employee_records(id)
) ENGINE=InnoDB;
