ALTER TABLE videos ADD COLUMN removed_at TIMESTAMP(6);

CREATE TABLE video_moderation_actions (
    id CHAR(36) PRIMARY KEY,
    video_id CHAR(36) NOT NULL,
    actor_id CHAR(36) NOT NULL,
    action VARCHAR(16) NOT NULL,
    reason VARCHAR(400) NOT NULL,
    created_at TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    FOREIGN KEY (video_id) REFERENCES videos(id)
);
