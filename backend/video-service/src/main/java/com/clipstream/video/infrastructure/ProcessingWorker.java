package com.clipstream.video.infrastructure;

import com.clipstream.video.application.Transcoder;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.rabbitmq.client.Channel;
import java.io.IOException;
import java.nio.file.*;
import java.util.Comparator;
import java.util.UUID;
import org.slf4j.LoggerFactory;
import org.springframework.amqp.rabbit.annotation.RabbitListener;
import org.springframework.amqp.support.AmqpHeaders;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.messaging.handler.annotation.Header;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionTemplate;

@Component
class ProcessingWorker {
    private final JdbcClient jdbc;
    private final TransactionTemplate tx;
    private final Transcoder transcoder;
    private final Path media;
    private final ObjectMapper json;

    ProcessingWorker(JdbcClient jdbc, TransactionTemplate tx, Transcoder transcoder,
                     @Value("${clipstream.media.root}") Path media, ObjectMapper json) {
        this.jdbc = jdbc;
        this.tx = tx;
        this.transcoder = transcoder;
        this.media = media.toAbsolutePath();
        this.json = json;
    }

    @RabbitListener(queues = ProcessingTopology.PROCESSING_QUEUE)
    void receive(byte[] message, Channel channel, @Header(AmqpHeaders.DELIVERY_TAG) long tag) throws IOException {
        String id;
        try {
            id = UUID.fromString(json.readTree(message).path("payload").path("jobId").asText()).toString();
        } catch (IOException | IllegalArgumentException exception) {
            channel.basicReject(tag, false);
            return;
        }
        try {
            process(id);
            channel.basicAck(tag, false);
        } catch (RuntimeException exception) {
            channel.basicReject(tag, false);
            throw exception;
        }
    }

    @Scheduled(fixedDelay = 5000, initialDelay = 5000, scheduler = "videoRecoveryScheduler")
    void recover() {
        jdbc.sql("""
                SELECT id FROM processing_jobs
                WHERE status = 'QUEUED' OR (status = 'PROCESSING' AND lease_until <= CURRENT_TIMESTAMP(6))
                ORDER BY created_at LIMIT 1
                """).query(String.class).optional().ifPresent(this::process);
    }

    private synchronized void process(String id) {
        var attempt = tx.execute(transaction -> {
            var row = jdbc.sql("""
                    SELECT j.id, v.id AS video_id, v.original_path, v.trim_start_ms, v.duration_ms, j.attempt
                    FROM processing_jobs j JOIN videos v ON j.video_id = v.id
                    WHERE j.id = :id AND (j.status = 'QUEUED' OR
                        (j.status = 'PROCESSING' AND j.lease_until <= CURRENT_TIMESTAMP(6)))
                    FOR UPDATE
                    """).param("id", id).query(Attempt.class).optional();
            if (row.isEmpty()) return null;
            var job = row.get();
            if (job.attempt() >= 3) {
                finish(job, "FAILED", "ATTEMPTS_EXHAUSTED");
                return null;
            }
            jdbc.sql("""
                    UPDATE processing_jobs SET status = 'PROCESSING', progress = 10, attempt = attempt + 1,
                        lease_until = TIMESTAMPADD(MINUTE, 10, CURRENT_TIMESTAMP(6)) WHERE id = :id
                    """).param("id", id).update();
            return new Attempt(job.id(), job.videoId(), job.originalPath(), job.trimStartMs(),
                    job.durationMs(), job.attempt() + 1);
        });
        if (attempt == null) return;

        String directory = attempt.videoId() + "-" + UUID.randomUUID();
        Path staged = media.resolve(directory + ".part");
        Path published = media.resolve(directory);
        java.util.List<Transcoder.Rendition> renditions;
        try {
            renditions = transcoder.encode(media.resolve(attempt.originalPath()), staged, attempt.trimStartMs(), attempt.durationMs());
            Files.move(staged, published, StandardCopyOption.ATOMIC_MOVE);
        } catch (IOException exception) {
            LoggerFactory.getLogger(ProcessingWorker.class).warn("Video encoding failed for job {}", id, exception);
            finish(attempt, "FAILED", "ENCODING_FAILED");
            clear(staged);
            return;
        } catch (InterruptedException exception) {
            Thread.currentThread().interrupt();
            clear(staged);
            return;
        }
        boolean committed = Boolean.TRUE.equals(tx.execute(transaction -> {
            int updated = finish(attempt, "PUBLISHED", null);
            if (updated == 0) return false;
            jdbc.sql("UPDATE videos SET playback_path = :path, published_at = CURRENT_TIMESTAMP(6) WHERE id = :id")
                    .param("path", directory).param("id", attempt.videoId()).update();
            for (var rendition : renditions) {
                jdbc.sql("""
                        INSERT INTO video_renditions (video_id, quality_label, width, height,
                            average_bandwidth, peak_bandwidth, playlist_path, segment_count, size_bytes)
                        VALUES (:video, :label, :width, :height, :average, :peak, :path, :segments, :bytes)
                        """).param("video", attempt.videoId()).param("label", rendition.label())
                        .param("width", rendition.width()).param("height", rendition.height())
                        .param("average", rendition.averageBandwidth()).param("peak", rendition.peakBandwidth())
                        .param("path", rendition.playlist()).param("segments", rendition.segments())
                        .param("bytes", rendition.bytes()).update();
            }
            appendPublication(attempt.videoId());
            return true;
        }));
        if (!committed) clear(published);
    }

    private void appendPublication(String videoId) {
        String eventId = UUID.randomUUID().toString();
        jdbc.sql("""
                INSERT INTO outbox_events (event_id, event_type, aggregate_id, aggregate_version, payload)
                SELECT :eventId, 'video.published', id, 2,
                    JSON_OBJECT('eventId', :eventId, 'eventType', 'video.published', 'version', 1,
                        'source', 'video-service', 'occurredAt', DATE_FORMAT(published_at, '%Y-%m-%dT%H:%i:%s.%fZ'),
                        'correlationId', :eventId, 'aggregateId', id, 'aggregateVersion', 2,
                        'payload', JSON_OBJECT('videoId', id, 'creatorId', creator_id, 'caption', caption,
                            'category', category, 'hashtags', hashtags, 'durationMs', duration_ms,
                            'masterPlaylistUrl', CONCAT('/api/media/', id, '/master.m3u8'),
                            'thumbnailUrl', CONCAT('/api/media/', id, '/thumbnail.jpg'), 'version', 2))
                FROM videos WHERE id = :videoId
                """).param("eventId", eventId).param("videoId", videoId).update();
    }

    private int finish(Attempt job, String status, String error) {
        return jdbc.sql("""
                UPDATE processing_jobs SET status = :status, progress = :progress,
                    lease_until = NULL, error_code = :error
                WHERE id = :id AND attempt = :attempt
                """).param("status", status).param("progress", status.equals("PUBLISHED") ? 100 : 0)
                .param("error", error).param("id", job.id()).param("attempt", job.attempt()).update();
    }

    private void clear(Path path) {
        if (!Files.exists(path)) return;
        try (var files = Files.walk(path)) {
            for (Path item : files.sorted(Comparator.reverseOrder()).toList()) Files.deleteIfExists(item);
        } catch (IOException exception) {
            LoggerFactory.getLogger(ProcessingWorker.class).warn("Could not remove an encoding attempt", exception);
        }
    }

    record Attempt(String id, String videoId, String originalPath, long trimStartMs, long durationMs, int attempt) {}
}
