CREATE TABLE video_renditions (
    video_id CHAR(36) NOT NULL,
    quality_label VARCHAR(8) NOT NULL,
    width INT NOT NULL CHECK (width > 0),
    height INT NOT NULL CHECK (height > 0),
    average_bandwidth BIGINT NOT NULL CHECK (average_bandwidth > 0),
    peak_bandwidth BIGINT NOT NULL,
    playlist_path VARCHAR(100) NOT NULL,
    segment_count INT NOT NULL CHECK (segment_count > 0),
    size_bytes BIGINT NOT NULL CHECK (size_bytes > 0),
    PRIMARY KEY (video_id, quality_label),
    CONSTRAINT chk_rendition_peak CHECK (peak_bandwidth >= average_bandwidth),
    FOREIGN KEY (video_id) REFERENCES videos(id)
);
