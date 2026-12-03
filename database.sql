CREATE DATABASE IF NOT EXISTS ballot_voting
    CHARACTER SET utf8mb4
    COLLATE utf8mb4_unicode_ci;

USE ballot_voting;

CREATE TABLE IF NOT EXISTS users (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    first_name VARCHAR(60) NOT NULL,
    last_name VARCHAR(60) NOT NULL,
    email VARCHAR(254) NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    role ENUM('voter', 'candidate', 'auditor', 'admin') NOT NULL DEFAULT 'voter',
    approval_status ENUM('pending', 'approved', 'rejected') NOT NULL DEFAULT 'pending',
    eligibility_status ENUM('pending', 'verified', 'rejected') NOT NULL DEFAULT 'pending',
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    admin_guard TINYINT GENERATED ALWAYS AS (CASE WHEN role = 'admin' THEN 1 ELSE NULL END) STORED,
    PRIMARY KEY (id),
    UNIQUE KEY uq_users_email (email),
    UNIQUE KEY uq_users_single_admin (admin_guard)
) ENGINE=InnoDB
  DEFAULT CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

DELIMITER //
CREATE PROCEDURE migrate_ballot_user_accounts()
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.COLUMNS
        WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users' AND COLUMN_NAME = 'approval_status'
    ) THEN
        ALTER TABLE users
            ADD COLUMN approval_status ENUM('pending', 'approved', 'rejected') NOT NULL DEFAULT 'approved'
            AFTER role;
    END IF;

    ALTER TABLE users
        MODIFY COLUMN approval_status ENUM('pending', 'approved', 'rejected') NOT NULL DEFAULT 'pending';

    IF NOT EXISTS (
        SELECT 1 FROM information_schema.COLUMNS
        WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users' AND COLUMN_NAME = 'admin_guard'
    ) THEN
        ALTER TABLE users
            ADD COLUMN admin_guard TINYINT
            GENERATED ALWAYS AS (CASE WHEN role = 'admin' THEN 1 ELSE NULL END) STORED;
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM information_schema.STATISTICS
        WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users' AND INDEX_NAME = 'uq_users_single_admin'
    ) THEN
        ALTER TABLE users ADD UNIQUE KEY uq_users_single_admin (admin_guard);
    END IF;
END//
DELIMITER ;

CALL migrate_ballot_user_accounts();
DROP PROCEDURE migrate_ballot_user_accounts;

CREATE TABLE IF NOT EXISTS elections (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    title VARCHAR(160) NOT NULL,
    description TEXT NOT NULL,
    opens_at DATETIME NOT NULL,
    closes_at DATETIME NOT NULL,
    status ENUM('draft', 'open', 'closed') NOT NULL DEFAULT 'draft',
    results_published_at DATETIME NULL,
    created_by BIGINT UNSIGNED NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    KEY idx_elections_status_dates (status, opens_at, closes_at),
    CONSTRAINT fk_elections_created_by FOREIGN KEY (created_by) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB
  DEFAULT CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS candidates (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    election_id BIGINT UNSIGNED NOT NULL,
    name VARCHAR(120) NOT NULL,
    position VARCHAR(120) NOT NULL DEFAULT 'Candidate',
    affiliation VARCHAR(120) NOT NULL DEFAULT 'Independent',
    statement TEXT NOT NULL,
    status ENUM('pending', 'approved', 'rejected') NOT NULL DEFAULT 'pending',
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    KEY idx_candidates_election_status (election_id, status),
    CONSTRAINT fk_candidates_election FOREIGN KEY (election_id) REFERENCES elections (id) ON DELETE CASCADE
) ENGINE=InnoDB
  DEFAULT CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS voter_participation (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    election_id BIGINT UNSIGNED NOT NULL,
    voter_id BIGINT UNSIGNED NOT NULL,
    cast_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uq_voter_participation (election_id, voter_id),
    CONSTRAINT fk_participation_election FOREIGN KEY (election_id) REFERENCES elections (id) ON DELETE CASCADE,
    CONSTRAINT fk_participation_voter FOREIGN KEY (voter_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB
  DEFAULT CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS ballots (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    election_id BIGINT UNSIGNED NOT NULL,
    candidate_id BIGINT UNSIGNED NOT NULL,
    recorded_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    KEY idx_ballots_election_candidate (election_id, candidate_id),
    CONSTRAINT fk_ballots_election FOREIGN KEY (election_id) REFERENCES elections (id) ON DELETE CASCADE,
    CONSTRAINT fk_ballots_candidate FOREIGN KEY (candidate_id) REFERENCES candidates (id) ON DELETE CASCADE
) ENGINE=InnoDB
  DEFAULT CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS audit_log (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    actor_id BIGINT UNSIGNED NULL,
    action VARCHAR(100) NOT NULL,
    details VARCHAR(500) NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    KEY idx_audit_log_created (created_at),
    CONSTRAINT fk_audit_actor FOREIGN KEY (actor_id) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB
  DEFAULT CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

INSERT INTO elections (title, description, opens_at, closes_at, status)
SELECT 'Community Council Election 2026',
       'Choose a representative for the 2026–2028 community council term.',
       '2026-11-01 09:00:00',
       '2026-11-12 17:00:00',
       'open'
WHERE NOT EXISTS (
    SELECT 1 FROM elections WHERE title = 'Community Council Election 2026'
);

INSERT INTO candidates (election_id, name, position, affiliation, statement, status)
SELECT e.id, seed.name, seed.position, seed.affiliation, seed.statement, 'approved'
FROM elections e
CROSS JOIN (
    SELECT 'Amara Okafor' AS name, 'Community advocate' AS position, 'Independent' AS affiliation,
           'Focused on accessible services, stronger community connections, and transparent local decision-making.' AS statement
    UNION ALL
    SELECT 'Daniel Chen', 'Educator and volunteer', 'Forward Together',
           'Committed to practical solutions, inclusive programs, and responsible stewardship of community resources.'
    UNION ALL
    SELECT 'Sofia Martinez', 'Small business owner', 'Community First',
           'Working toward a thriving local economy, opportunity for everyone, and a community that listens.'
) seed
WHERE e.title = 'Community Council Election 2026'
  AND NOT EXISTS (
      SELECT 1 FROM candidates c
      WHERE c.election_id = e.id AND c.name = seed.name
  );
