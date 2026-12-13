CREATE TABLE clip_visibility (
    id CHAR(36) PRIMARY KEY,
    removed BOOLEAN NOT NULL,
    version BIGINT NOT NULL
);
