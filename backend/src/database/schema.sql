-- Schema MySQL 8.0 para o sistema nassauTickets
-- Laboratório de Análises Clínicas

CREATE DATABASE IF NOT EXISTS nassau_tickets
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE nassau_tickets;

CREATE TABLE IF NOT EXISTS users (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(120) NOT NULL,
  username VARCHAR(60) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  role ENUM('ATTENDANT', 'MANAGER') NOT NULL DEFAULT 'ATTENDANT',
  active TINYINT(1) NOT NULL DEFAULT 1,
  -- Garante no nível do banco que exista no máximo 1 gestor ativo
  active_manager_guard TINYINT GENERATED ALWAYS AS (
    CASE WHEN role = 'MANAGER' AND active = 1 THEN 1 ELSE NULL END
  ) STORED,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  UNIQUE KEY uq_single_active_manager (active_manager_guard)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS counters (
  id INT AUTO_INCREMENT PRIMARY KEY,
  number INT NOT NULL UNIQUE,
  name VARCHAR(80) NOT NULL,
  active TINYINT(1) NOT NULL DEFAULT 1,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS daily_sequences (
  date_key CHAR(6) NOT NULL,
  ticket_type ENUM('SP', 'SG', 'SE') NOT NULL,
  last_seq INT NOT NULL DEFAULT 0,
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (date_key, ticket_type)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS queue_state (
  id TINYINT NOT NULL PRIMARY KEY,
  last_slot_type ENUM('SP', 'NON_SP') NULL DEFAULT NULL,
  last_ticket_type ENUM('SP', 'SG', 'SE') NULL DEFAULT NULL,
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3)
) ENGINE=InnoDB;

INSERT IGNORE INTO queue_state (id, last_slot_type, last_ticket_type) VALUES (1, NULL, NULL);

CREATE TABLE IF NOT EXISTS tickets (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  code VARCHAR(16) NOT NULL UNIQUE,
  date_key CHAR(6) NOT NULL,
  type ENUM('SP', 'SG', 'SE') NOT NULL,
  seq INT NOT NULL,
  status ENUM(
    'EMITIDA',
    'AGUARDANDO',
    'CHAMADA',
    'CHAMADA_NOVAMENTE',
    'EM_ATENDIMENTO',
    'ATENDIDA',
    'NÃO_COMPARECEU',
    'DESCARTADA'
  ) NOT NULL DEFAULT 'EMITIDA',
  call_count TINYINT NOT NULL DEFAULT 0,
  counter_id INT NULL,
  attendant_id INT NULL,
  issued_at DATETIME(3) NOT NULL,
  first_called_at DATETIME(3) NULL,
  second_called_at DATETIME(3) NULL,
  service_started_at DATETIME(3) NULL,
  finished_at DATETIME(3) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  CONSTRAINT fk_tickets_counter FOREIGN KEY (counter_id) REFERENCES counters(id),
  CONSTRAINT fk_tickets_attendant FOREIGN KEY (attendant_id) REFERENCES users(id),
  INDEX idx_tickets_queue (status, type, issued_at),
  INDEX idx_tickets_date (date_key, type),
  INDEX idx_tickets_issued_at (issued_at),
  INDEX idx_tickets_called (first_called_at, second_called_at)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS ticket_state_history (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  ticket_id BIGINT NOT NULL,
  from_status VARCHAR(32) NULL,
  to_status VARCHAR(32) NOT NULL,
  changed_by_user_id INT NULL,
  counter_id INT NULL,
  reason VARCHAR(160) NULL,
  changed_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  CONSTRAINT fk_history_ticket FOREIGN KEY (ticket_id) REFERENCES tickets(id) ON DELETE CASCADE,
  CONSTRAINT fk_history_user FOREIGN KEY (changed_by_user_id) REFERENCES users(id),
  CONSTRAINT fk_history_counter FOREIGN KEY (counter_id) REFERENCES counters(id),
  INDEX idx_history_ticket (ticket_id, changed_at)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS audit_logs (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  actor_user_id INT NULL,
  actor_role VARCHAR(32) NOT NULL,
  action VARCHAR(80) NOT NULL,
  entity_type VARCHAR(40) NOT NULL,
  entity_id VARCHAR(64) NULL,
  details JSON NULL,
  ip_address VARCHAR(64) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  CONSTRAINT fk_audit_user FOREIGN KEY (actor_user_id) REFERENCES users(id),
  INDEX idx_audit_created (created_at),
  INDEX idx_audit_action (action)
) ENGINE=InnoDB;
