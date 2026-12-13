package com.clipstream.video.controller;

import java.nio.file.Path;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/videos/admin")
class AdminLibrary {
    private final JdbcClient jdbc;
    private final Path media;

    AdminLibrary(JdbcClient jdbc, @Value("${clipstream.media.root}") Path media) {
        this.jdbc = jdbc;
        this.media = media.toAbsolutePath().normalize();
    }

    @GetMapping("/summary")
    Summary summary() {
        return jdbc.sql("""
                SELECT COUNT(*) AS posts,
                    COUNT(CASE WHEN v.published_at IS NOT NULL AND v.removed_at IS NULL THEN 1 END) AS published,
                    COUNT(CASE WHEN v.removed_at IS NOT NULL THEN 1 END) AS removed,
                    COUNT(CASE WHEN j.status IN ('QUEUED','PROCESSING') THEN 1 END) AS processing,
                    COUNT(CASE WHEN j.status='FAILED' THEN 1 END) AS failed,
                    COALESCE(SUM(v.original_size_bytes),0) AS source_bytes,
                    (SELECT COALESCE(SUM(size_bytes),0) FROM video_renditions) AS segment_bytes,
                    (SELECT COUNT(*) FROM video_renditions) AS renditions,
                    (SELECT COUNT(*) FROM video_reports WHERE status='PENDING') AS pending_reports
                FROM videos v JOIN processing_jobs j ON j.video_id=v.id
                """).query(Summary.class).single();
    }

    @GetMapping("/videos/{id}/storage")
    Storage storage(@PathVariable UUID id) {
        var clip = jdbc.sql("""
                SELECT v.caption,v.creator_id,v.original_size_bytes,v.original_path,v.playback_path,
                      v.duration_ms,v.created_at,v.published_at
                FROM videos v WHERE v.id=:id
                """).param("id", id.toString()).query((row, index) -> {
                    var published = row.getTimestamp("published_at");
                    return new Source(row.getString("caption"), row.getString("creator_id"),
                            row.getLong("original_size_bytes"), row.getString("original_path"),
                            row.getString("playback_path"), row.getLong("duration_ms"),
                            row.getTimestamp("created_at").toInstant(), published == null ? null : published.toInstant());
                }).optional()
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Clip not found."));
        var renditions = jdbc.sql("""
                SELECT quality_label,width,height,average_bandwidth,peak_bandwidth,segment_count,size_bytes
                FROM video_renditions WHERE video_id=:id ORDER BY LEAST(width,height),quality_label
                """).param("id", id.toString()).query(Rendition.class).list();
        return new Storage(clip.caption(), clip.creatorId(), clip.originalSizeBytes(), originalFormat(clip.originalPath()),
                clip.durationMs(), clip.createdAt(), clip.publishedAt(), clip.playbackPath() != null, renditions);
    }

    private String originalFormat(String name) {
        Path path = media.resolve(name).normalize();
        if (!path.startsWith(media) || !java.nio.file.Files.isRegularFile(path, java.nio.file.LinkOption.NOFOLLOW_LINKS)) {
            return "Source unavailable";
        }
        try (var input = java.nio.file.Files.newInputStream(path)) {
            byte[] head = input.readNBytes(4096);
            String header = new String(head, java.nio.charset.StandardCharsets.ISO_8859_1);
            if (header.length() >= 12 && header.startsWith("ftyp", 4)) {
                String brand = header.substring(8, 12);
                return brand.equals("qt  ") ? "QuickTime MOV" : "ISO base media (MP4 family)";
            }
            if (head.length >= 4 && head[0] == 0x1a && head[1] == 0x45 && head[2] == (byte) 0xdf && head[3] == (byte) 0xa3) {
                return header.contains("webm") ? "WebM" : "Matroska";
            }
            return "Original container not identified";
        } catch (java.io.IOException exception) {
            return "Source unavailable";
        }
    }

    record Source(String caption, String creatorId, long originalSizeBytes, String originalPath, String playbackPath,
                  long durationMs, Instant createdAt, Instant publishedAt) {}
    record Summary(long posts, long published, long removed, long processing, long failed, long sourceBytes,
                   long segmentBytes, long renditions, long pendingReports) {}
    record Rendition(String qualityLabel, int width, int height, long averageBandwidth,
                     long peakBandwidth, int segmentCount, long sizeBytes) {}
    record Storage(String caption, String creatorId, long originalSizeBytes, String originalFormat, long durationMs,
                   Instant createdAt, Instant publishedAt, boolean hasPlayback, List<Rendition> renditions) {}
}
