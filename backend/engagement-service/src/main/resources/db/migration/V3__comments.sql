CREATE TABLE comments (
    id CHAR(36) PRIMARY KEY,
    video_id CHAR(36) NOT NULL,
    user_id CHAR(36) NOT NULL,
    body VARCHAR(500) NOT NULL,
    created_at TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    deleted_at TIMESTAMP(6),
    FOREIGN KEY (video_id) REFERENCES engagement_videos(id),
    INDEX idx_comments_page (video_id, deleted_at, created_at DESC, id DESC),
    INDEX idx_comments_rate (video_id, user_id, created_at)
);
