CREATE TABLE profile_avatars (
    user_id CHAR(36) PRIMARY KEY,
    image MEDIUMBLOB NOT NULL,
    CONSTRAINT fk_avatar_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
);
