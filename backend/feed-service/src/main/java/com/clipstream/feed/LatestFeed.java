package com.clipstream.feed;

import java.nio.charset.StandardCharsets;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.format.DateTimeParseException;
import java.util.Base64;
import java.util.List;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@RestController
class LatestFeed {
    private final JdbcClient jdbc;

    LatestFeed(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    @GetMapping({"/api/feed/latest", "/api/search"})
    Page latest(@RequestParam(defaultValue = "12") int limit, @RequestParam(required = false) String cursor,
                @RequestParam(defaultValue = "") String q,
                @RequestParam(required = false) UUID creator) {
        if (limit < 1 || limit > 30) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Choose a page size between 1 and 30.");
        }
        String keyword = q.strip();
        if (keyword.length() > 100) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Search is limited to 100 characters.");
        String[] terms = keyword.isEmpty() ? new String[0] : keyword.split("\\s+");
        if (terms.length > 8) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Use up to eight search terms.");
        var conditions = new StringBuilder();
        for (int index = 0; index < terms.length; index++) {
            String parameter = ":term" + index;
            if (terms[index].startsWith("#")) {
                terms[index] = terms[index].substring(1);
                conditions.append(" AND JSON_CONTAINS(hashtags, JSON_QUOTE(").append(parameter).append("))");
            } else {
                conditions.append(" AND (LOCATE(").append(parameter).append(",caption)>0 OR LOCATE(")
                    .append(parameter).append(",category)>0 OR id=").append(parameter)
                    .append(" OR creator_id=").append(parameter)
                    .append(" OR JSON_CONTAINS(hashtags, JSON_QUOTE(").append(parameter).append(")))");
            }
        }
        var boundary = cursor == null ? new Boundary(Instant.parse("2038-01-19T03:14:07Z"),
                "ffffffff-ffff-ffff-ffff-ffffffffffff") : decode(cursor);

        var query = jdbc.sql("""
                SELECT id, creator_id, caption, category, duration_ms, published_at
                FROM published_clips
                WHERE NOT EXISTS (SELECT 1 FROM clip_visibility v WHERE v.id=published_clips.id AND v.removed)
                  AND (published_at < :published OR (published_at = :published AND id < :id))
                  AND (:creator IS NULL OR creator_id = :creator)
                %s
                ORDER BY published_at DESC, id DESC LIMIT :size
                """.formatted(conditions)).param("published", Timestamp.from(boundary.publishedAt()))
                .param("id", boundary.id()).param("size", limit + 1)
                .param("creator", creator == null ? null : creator.toString(), java.sql.Types.VARCHAR);
        for (int index = 0; index < terms.length; index++) query.param("term" + index, terms[index].toLowerCase(java.util.Locale.ROOT));
        var rows = query
                .query((row, index) -> {
                    String id = row.getString("id");
                    String media = "/api/media/" + id;
                    return new Item(id, row.getString("creator_id"), row.getString("caption"),
                            row.getString("category"), row.getLong("duration_ms"),
                            row.getTimestamp("published_at").toInstant(), media + "/thumbnail.jpg", media + "/master.m3u8");
                }).list();

        var items = List.copyOf(rows.subList(0, Math.min(limit, rows.size())));
        String next = null;
        if (rows.size() > limit) {
            var last = items.getLast();
            next = Base64.getUrlEncoder().withoutPadding().encodeToString(
                    (last.publishedAt() + "|" + last.id()).getBytes(StandardCharsets.US_ASCII));
        }
        return new Page(items, next);
    }

    private Boundary decode(String cursor) {
        try {
            if (cursor.length() > 128) throw new IllegalArgumentException();
            String[] fields = new String(Base64.getUrlDecoder().decode(cursor), StandardCharsets.US_ASCII).split("\\|", -1);
            if (fields.length != 2) throw new IllegalArgumentException();
            Instant time = Instant.parse(fields[0]);
            if (time.getEpochSecond() < 1 || time.getEpochSecond() > 2147483647) throw new IllegalArgumentException();
            return new Boundary(time, UUID.fromString(fields[1]).toString());
        } catch (IllegalArgumentException | DateTimeParseException exception) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Invalid feed cursor.");
        }
    }

    record Boundary(Instant publishedAt, String id) {}
    record Item(String id, String creatorId, String caption, String category, long durationMs,
                Instant publishedAt, String thumbnailUrl, String masterPlaylistUrl) {}
    record Page(List<Item> items, String nextCursor) {}
}
