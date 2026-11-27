-- PyStudio Cloud IDE - MySQL Schema
-- Compatible with MySQL 8.0+ and MariaDB 10.4+ (XAMPP)

CREATE DATABASE IF NOT EXISTS pyprovider
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE pyprovider;

CREATE TABLE IF NOT EXISTS users (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(120) NOT NULL,
  email VARCHAR(190) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  role ENUM('user', 'admin') NOT NULL DEFAULT 'user',
  storage_quota_mb INT UNSIGNED NOT NULL DEFAULT 512,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS auth_tokens (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id BIGINT UNSIGNED NOT NULL,
  token_hash CHAR(64) NOT NULL UNIQUE,
  expires_at DATETIME NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_auth_tokens_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  INDEX idx_auth_tokens_expires (expires_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS projects (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  public_id CHAR(24) NOT NULL UNIQUE,
  user_id BIGINT UNSIGNED NULL,
  guest_token VARCHAR(64) NULL,
  name VARCHAR(140) NOT NULL,
  description VARCHAR(500) NOT NULL DEFAULT '',
  template_key VARCHAR(64) NOT NULL DEFAULT 'signal-plotter',
  entrypoint VARCHAR(255) NOT NULL DEFAULT 'main.py',
  python_version VARCHAR(24) NOT NULL DEFAULT '3.12',
  venv_status ENUM('base', 'provisioning', 'ready', 'installing', 'error') NOT NULL DEFAULT 'base',
  is_public TINYINT(1) NOT NULL DEFAULT 0,
  share_token VARCHAR(48) NULL UNIQUE,
  last_run_at DATETIME NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_projects_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  INDEX idx_projects_user (user_id, updated_at),
  INDEX idx_projects_guest (guest_token),
  INDEX idx_projects_share (share_token)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS project_files (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  project_id BIGINT UNSIGNED NOT NULL,
  path VARCHAR(255) NOT NULL,
  language VARCHAR(32) NOT NULL DEFAULT 'python',
  size_bytes INT UNSIGNED NOT NULL DEFAULT 0,
  content LONGTEXT NOT NULL,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_project_files_project FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
  UNIQUE KEY uq_project_file_path (project_id, path),
  INDEX idx_project_files_project (project_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS project_packages (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  project_id BIGINT UNSIGNED NOT NULL,
  package_name VARCHAR(120) NOT NULL,
  version_spec VARCHAR(64) NOT NULL DEFAULT '',
  installed_version VARCHAR(64) NOT NULL DEFAULT '',
  source ENUM('base', 'pip', 'requirements') NOT NULL DEFAULT 'pip',
  status ENUM('installed', 'installing', 'failed') NOT NULL DEFAULT 'installed',
  installed_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_project_packages_project FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
  UNIQUE KEY uq_project_pkg (project_id, package_name),
  INDEX idx_project_packages_project (project_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS execution_runs (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  run_uid CHAR(24) NOT NULL UNIQUE,
  project_id BIGINT UNSIGNED NOT NULL,
  user_id BIGINT UNSIGNED NULL,
  entrypoint VARCHAR(255) NOT NULL,
  status ENUM('running', 'completed', 'failed', 'timeout', 'stopped') NOT NULL DEFAULT 'running',
  exit_code INT NULL,
  duration_ms INT UNSIGNED NULL,
  stdout_excerpt MEDIUMTEXT NULL,
  stderr_excerpt MEDIUMTEXT NULL,
  rich_outputs_json JSON NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  finished_at DATETIME NULL,
  CONSTRAINT fk_runs_project FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
  CONSTRAINT fk_runs_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL,
  INDEX idx_runs_project_created (project_id, created_at DESC)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

