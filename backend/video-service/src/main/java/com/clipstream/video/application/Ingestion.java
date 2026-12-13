package com.clipstream.video.application;

import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.IOException;
import java.nio.file.*;
import java.security.DigestInputStream;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Instant;
import java.util.*;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.server.ResponseStatusException;

@Service
public class Ingestion {
    private final JdbcClient jdbc;
    private final TransactionTemplate tx;
    private final MediaProbe probe;
    private final ObjectMapper json;
    private final Path media;
    private final long maxSourceMs;
    private final java.util.concurrent.Semaphore uploadSlots = new java.util.concurrent.Semaphore(2);

    public Ingestion(JdbcClient jdbc, TransactionTemplate tx, MediaProbe probe, ObjectMapper json,
                     @Value("${clipstream.media.root}") Path media,
                     @Value("${clipstream.media.max-source-ms}") long maxSourceMs) {
        this.jdbc = jdbc;
        this.tx = tx;
        this.probe = probe;
        this.json = json;
        this.media = media.toAbsolutePath();
        this.maxSourceMs = maxSourceMs;
    }

    public Job upload(String creator, MultipartFile file, String caption, String category,
                      String hashtags, long start, Long end) throws IOException, InterruptedException {
        if (file.isEmpty() || caption.length() > 400 || !Set.of("outdoors", "cinematography",
                "creative-process", "technology",
                "animation", "beauty-fashion", "comedy", "dance", "education",
                "fitness", "food", "gaming", "lifestyle", "music",
                "pets", "sports", "travel").contains(category) || hashtags.length() > 400) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Check the file, caption, category and hashtags.");
        }
        var tags = Arrays.stream(hashtags.toLowerCase(Locale.ROOT).split("[,\\s]+"))
                .filter(tag -> !tag.isEmpty()).map(tag -> tag.replaceFirst("^#", "")).distinct().toList();
        if (tags.size() > 10 || tags.stream().anyMatch(tag -> !tag.matches("[a-z0-9_]{1,32}"))) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Use up to ten hashtags with letters, digits or underscores.");
        }
        if (!uploadSlots.tryAcquire()) {
            throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS, "Upload slots are busy. Try again shortly.");
        }
        try {
            return accept(creator, file, caption, category, tags, start, end);
        } finally {
            uploadSlots.release();
        }
    }

    private Job accept(String creator, MultipartFile file, String caption, String category,
                       List<String> tags, long start, Long end) throws IOException, InterruptedException {
        Files.createDirectories(media);
        Path temp = Files.createTempFile(media, "upload-", ".part");
        String video = UUID.randomUUID().toString();
        String job = UUID.randomUUID().toString();
        String original = video + ".source";
        Path destination = media.resolve(original);
        boolean committed = false;
        try {
            var digest = sha256();
            try (var input = new DigestInputStream(file.getInputStream(), digest)) {
                Files.copy(input, temp, StandardCopyOption.REPLACE_EXISTING);
            }
            String sha = HexFormat.of().formatHex(digest.digest());
            var source = probe.inspect(temp);
            long finish = end == null ? source.durationMs() : end;
            if (source.durationMs() > maxSourceMs || start < 0 || finish < start ||
                    finish > source.durationMs() || finish - start < 3000 || finish - start > 60000) {
                throw new ResponseStatusException(HttpStatus.UNPROCESSABLE_ENTITY,
                        "Choose a 3–60 second range within the allowed source duration.");
            }
            String event = UUID.randomUUID().toString();
            String payload = json.writeValueAsString(Map.of("eventId", event, "eventType", "video.processing.requested",
                    "version", 1, "source", "video-service", "occurredAt", Instant.now().toString(),
                    "aggregateId", video, "aggregateVersion", 1, "correlationId", UUID.randomUUID(),
                    "payload", Map.of("videoId", video, "jobId", job)));
            String tagJson = json.writeValueAsString(tags);

            Files.move(temp, destination, StandardCopyOption.ATOMIC_MOVE);
            try {
                tx.executeWithoutResult(transaction -> {
                    jdbc.sql("""
                            INSERT INTO videos (id, creator_id, caption, category, hashtags, source_width,
                                source_height, duration_ms, trim_start_ms, original_size_bytes, original_path, sha256)
                            VALUES (:id,:creator,:caption,:category,:tags,:width,:height,:duration,:start,:size,:path,:sha)
                            """).param("id", video).param("creator", creator).param("caption", caption)
                            .param("category", category).param("tags", tagJson).param("width", source.width())
                            .param("height", source.height()).param("duration", finish - start).param("start", start)
                            .param("size", file.getSize()).param("path", original).param("sha", sha).update();
                    jdbc.sql("INSERT INTO processing_jobs (id, video_id, status) VALUES (:id,:video,'QUEUED')")
                            .param("id", job).param("video", video).update();
                    jdbc.sql("""
                            INSERT INTO outbox_events (event_id, event_type, aggregate_id, aggregate_version, payload)
                            VALUES (:id,'video.processing.requested',:video,1,:payload)
                            """).param("id", event).param("video", video).param("payload", payload).update();
                });
                committed = true;
            } catch (DuplicateKeyException exception) {
                throw new ResponseStatusException(HttpStatus.CONFLICT, "You have already uploaded this file.");
            }
            return new Job(video, job, "QUEUED", 0, null, false);
        } finally {
            Files.deleteIfExists(temp);
            if (!committed) Files.deleteIfExists(destination);
        }
    }

    public Job status(String id, String caller, boolean admin) {
        return jdbc.sql("""
                SELECT v.id AS video_id, j.id AS job_id, j.status, j.progress, j.error_code,
                       (j.status = 'FAILED' AND j.attempt < 3) AS retry_eligible
                FROM videos v JOIN processing_jobs j ON v.id = j.video_id
                WHERE v.id = :id AND (v.creator_id = :caller OR :admin)
                """).param("id", id).param("caller", caller).param("admin", admin).query(Job.class).optional()
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Video job not found."));
    }

    public Job retry(String id, String caller, boolean admin) {
        status(id, caller, admin);
        int updated = jdbc.sql("""
                UPDATE processing_jobs j JOIN videos v ON j.video_id = v.id
                SET j.status = 'QUEUED', j.progress = 0, j.error_code = NULL, j.lease_until = NULL
                WHERE v.id = :id AND (v.creator_id = :caller OR :admin)
                    AND j.status = 'FAILED' AND j.attempt < 3
                """).param("id", id).param("caller", caller).param("admin", admin).update();
        if (updated == 0) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "This job cannot be retried.");
        }
        return status(id, caller, admin);
    }

    private static MessageDigest sha256() {
        try {
            return MessageDigest.getInstance("SHA-256");
        } catch (NoSuchAlgorithmException exception) {
            throw new IllegalStateException(exception);
        }
    }

    public record Job(String videoId, String jobId, String status, int progress, String errorCode, boolean retryEligible) {}
}
