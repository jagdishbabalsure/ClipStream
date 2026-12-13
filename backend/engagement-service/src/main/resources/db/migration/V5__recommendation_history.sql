CREATE TABLE recommendation_watches (
    user_id CHAR(36) NOT NULL,
    video_id CHAR(36) NOT NULL,
    progress_percent TINYINT UNSIGNED NOT NULL CHECK (progress_percent BETWEEN 1 AND 100),
    watched_at TIMESTAMP(6) NOT NULL,
    PRIMARY KEY (user_id, video_id),
    INDEX idx_recommendation_watch_time (user_id, watched_at DESC),
    FOREIGN KEY (video_id) REFERENCES engagement_videos(id)
);

CREATE INDEX idx_likes_user_time ON likes (user_id, created_at DESC);
