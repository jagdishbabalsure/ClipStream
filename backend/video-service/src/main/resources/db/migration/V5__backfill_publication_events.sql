-- The video UUID is also the stable event ID for this one-time legacy backfill.
INSERT INTO outbox_events (event_id, event_type, aggregate_id, aggregate_version, payload)
SELECT v.id, 'video.published', v.id, 2,
       JSON_OBJECT(
           'eventId', v.id,
           'eventType', 'video.published',
           'version', 1,
           'source', 'video-service',
           'occurredAt', DATE_FORMAT(v.published_at, '%Y-%m-%dT%H:%i:%s.%fZ'),
           'correlationId', v.id,
           'aggregateId', v.id,
           'aggregateVersion', 2,
           'payload', JSON_OBJECT(
               'videoId', v.id,
               'creatorId', v.creator_id,
               'caption', v.caption,
               'category', v.category,
               'hashtags', v.hashtags,
               'durationMs', v.duration_ms,
               'masterPlaylistUrl', CONCAT('/api/media/', v.id, '/master.m3u8'),
               'thumbnailUrl', CONCAT('/api/media/', v.id, '/thumbnail.jpg'),
               'version', 2
           )
       )
FROM videos v
JOIN processing_jobs j ON j.video_id = v.id AND j.status = 'PUBLISHED'
WHERE v.published_at IS NOT NULL
  AND v.playback_path IS NOT NULL
  AND NOT EXISTS (
      SELECT 1 FROM outbox_events o
      WHERE o.aggregate_id = v.id AND o.event_type = 'video.published'
  );
