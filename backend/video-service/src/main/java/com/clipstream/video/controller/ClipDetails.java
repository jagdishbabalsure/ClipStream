package com.clipstream.video.controller;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.sql.SQLException;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@RestController
class ClipDetails {
    private final JdbcClient jdbc;
    private final ObjectMapper json;

    ClipDetails(JdbcClient jdbc, ObjectMapper json) {
        this.jdbc = jdbc;
        this.json = json;
    }

    @GetMapping("/api/videos/{id}")
    Clip details(@PathVariable UUID id) {
        return jdbc.sql("""
                SELECT v.id,v.creator_id,v.caption,v.category,v.duration_ms,v.hashtags,v.published_at,
                       v.source_width,v.source_height
                FROM videos v JOIN processing_jobs j ON v.id=j.video_id
                WHERE v.id=:id AND v.published_at IS NOT NULL AND v.removed_at IS NULL AND j.status='PUBLISHED'
                """).param("id", id.toString()).query((row, index) -> new Clip(row.getString("id"),
                row.getString("creator_id"), row.getString("caption"), row.getString("category"),
                row.getLong("duration_ms"), row.getTimestamp("published_at").toInstant(),
                row.getInt("source_width"), row.getInt("source_height"), tags(row.getString("hashtags"))))
                .optional().orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Published clip not found."));
    }

    private List<String> tags(String value) throws SQLException {
        try {
            return json.readValue(value, new TypeReference<List<String>>() {});
        } catch (com.fasterxml.jackson.core.JsonProcessingException exception) {
            throw new SQLException("Invalid clip tags in storage", exception);
        }
    }

    record Clip(String id, String creatorId, String caption, String category, long durationMs,
                Instant publishedAt, int sourceWidth, int sourceHeight, List<String> hashtags) {}
}
