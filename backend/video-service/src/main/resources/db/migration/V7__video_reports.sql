CREATE TABLE video_reports (
    id CHAR(36) PRIMARY KEY,
    video_id CHAR(36) NOT NULL,
    reporter_id CHAR(36) NOT NULL,
    reason VARCHAR(400) NOT NULL,
    status VARCHAR(12) NOT NULL DEFAULT 'PENDING',
    reviewed_by CHAR(36),
    review_reason VARCHAR(400),
    reviewed_at TIMESTAMP(6),
    created_at TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    FOREIGN KEY (video_id) REFERENCES videos(id),
    UNIQUE KEY uq_video_reporter (video_id, reporter_id),
    INDEX idx_report_status (status, created_at DESC)
);
