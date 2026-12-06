CREATE DATABASE IF NOT EXISTS employee_leave_management
  CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE employee_leave_management;

CREATE TABLE employee_records (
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

CREATE TABLE users (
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

CREATE TABLE api_tokens (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id BIGINT UNSIGNED NOT NULL,
  token_hash CHAR(64) NOT NULL UNIQUE,
  expires_at DATETIME NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_tokens_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  INDEX idx_tokens_expiry (expires_at)
) ENGINE=InnoDB;

CREATE TABLE employee_leaves (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  employee_id BIGINT UNSIGNED NOT NULL,
  created_by BIGINT UNSIGNED NOT NULL,
  leave_type ENUM('annual','sick','maternity','paternity','unpaid','other') NOT NULL,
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

-- Default local administrator account:
-- Username: admin
-- Password: admin
-- Change this password before exposing the application beyond localhost.
INSERT INTO users (username, display_name, password_hash, role, is_active)
VALUES (
  'admin',
  'System Administrator',
  '$2y$10$gjgp9EhSUq8aTprV3DzpOunILbfevm.l3xq2wG6C2d45YJOy.ZVqK',
  'admin',
  TRUE
);
