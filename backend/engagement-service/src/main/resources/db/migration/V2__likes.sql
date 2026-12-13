CREATE TABLE engagement_videos (
    id CHAR(36) PRIMARY KEY,
    creator_id CHAR(36) NOT NULL,
    like_count BIGINT NOT NULL DEFAULT 0 CHECK (like_count >= 0),
    version BIGINT NOT NULL DEFAULT 0
);
CREATE TABLE likes (
    video_id CHAR(36) NOT NULL,
    user_id CHAR(36) NOT NULL,
    created_at TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    PRIMARY KEY (video_id, user_id),
    FOREIGN KEY (video_id) REFERENCES engagement_videos(id)
);
