CREATE TABLE saved_videos (
    user_id CHAR(36) NOT NULL,
    video_id CHAR(36) NOT NULL,
    created_at TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    PRIMARY KEY (user_id, video_id),
    INDEX idx_saved_page (user_id, created_at DESC, video_id DESC),
    FOREIGN KEY (video_id) REFERENCES engagement_videos(id)
);
