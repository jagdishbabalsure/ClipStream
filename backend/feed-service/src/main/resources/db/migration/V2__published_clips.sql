CREATE TABLE published_clips (
    id CHAR(36) PRIMARY KEY,
    creator_id CHAR(36) NOT NULL,
    caption VARCHAR(400) NOT NULL,
    category VARCHAR(40) NOT NULL,
    duration_ms BIGINT NOT NULL CHECK (duration_ms > 0),
    published_at TIMESTAMP(6) NOT NULL,
    version BIGINT NOT NULL,
    INDEX idx_clips_published (published_at DESC, id DESC)
);
