CREATE TABLE videos (
    id CHAR(36) PRIMARY KEY,
    creator_id CHAR(36) NOT NULL,
    caption VARCHAR(400) NOT NULL,
    category VARCHAR(40) NOT NULL,
    hashtags JSON NOT NULL,
    source_width INT NOT NULL,
    source_height INT NOT NULL,
    duration_ms BIGINT NOT NULL,
    trim_start_ms BIGINT NOT NULL,
    original_size_bytes BIGINT NOT NULL,
    original_path VARCHAR(255) NOT NULL,
    sha256 CHAR(64) NOT NULL,
    created_at TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    UNIQUE KEY uq_creator_digest (creator_id, sha256),
    INDEX idx_creator_created (creator_id, created_at)
);

CREATE TABLE processing_jobs (
    id CHAR(36) PRIMARY KEY,
    video_id CHAR(36) NOT NULL UNIQUE,
    status VARCHAR(20) NOT NULL,
    attempt INT NOT NULL DEFAULT 0,
    progress INT NOT NULL DEFAULT 0 CHECK (progress BETWEEN 0 AND 100),
    lease_until TIMESTAMP(6),
    error_code VARCHAR(60),
    created_at TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    INDEX idx_job_status_lease (status, lease_until),
    FOREIGN KEY (video_id) REFERENCES videos(id)
);
