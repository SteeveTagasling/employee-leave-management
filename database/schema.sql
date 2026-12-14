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

CREATE TABLE IF NOT EXISTS attendance_records (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  employee_id BIGINT UNSIGNED NOT NULL,
  attendance_date DATE NOT NULL,
  time_in TIME NULL,
  time_out TIME NULL,
  status ENUM('present','late','absent') NOT NULL,
  recorded_by BIGINT UNSIGNED NOT NULL,
  updated_by BIGINT UNSIGNED NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_attendance_employee_date (employee_id, attendance_date),
  CONSTRAINT fk_attendance_employee FOREIGN KEY (employee_id) REFERENCES employee_records(id) ON DELETE CASCADE,
  CONSTRAINT fk_attendance_recorder FOREIGN KEY (recorded_by) REFERENCES users(id),
  CONSTRAINT fk_attendance_updater FOREIGN KEY (updated_by) REFERENCES users(id)
) ENGINE=InnoDB;

