package com.clipstream.engagement;

import java.util.List;
import java.util.UUID;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/engagement")
class SavedVideos {
    private final JdbcClient jdbc;

    SavedVideos(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    @GetMapping("/videos/{id}/save")
    ResponseEntity<State> status(@PathVariable UUID id, @AuthenticationPrincipal Jwt viewer) {
        boolean saved = jdbc.sql("SELECT EXISTS(SELECT 1 FROM saved_videos WHERE user_id=:user AND video_id=:video)")
                .param("user", viewer.getSubject()).param("video", id.toString()).query(Boolean.class).single();
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(new State(saved));
    }

    @PutMapping("/videos/{id}/save")
    State save(@PathVariable UUID id, @AuthenticationPrincipal Jwt viewer) {
        int updated = jdbc.sql("""
                INSERT INTO saved_videos (user_id,video_id)
                SELECT :user,id FROM engagement_videos WHERE id=:video
                ON DUPLICATE KEY UPDATE saved_videos.video_id=saved_videos.video_id
                """).param("user", viewer.getSubject()).param("video", id.toString()).update();
        if (updated == 0 && !status(id, viewer).getBody().saved()) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Published video not found.");
        }
        return new State(true);
    }

    @DeleteMapping("/videos/{id}/save")
    State remove(@PathVariable UUID id, @AuthenticationPrincipal Jwt viewer) {
        jdbc.sql("DELETE FROM saved_videos WHERE user_id=:user AND video_id=:video")
                .param("user", viewer.getSubject()).param("video", id.toString()).update();
        return new State(false);
    }

    @GetMapping("/saved")
    ResponseEntity<Page> list(@AuthenticationPrincipal Jwt viewer, @RequestParam(required = false) UUID cursor,
                              @RequestParam(defaultValue = "20") int limit) {
        if (limit < 1 || limit > 30) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Invalid page size.");
        String user = viewer.getSubject();
        String boundary = "";
        if (cursor != null) {
            jdbc.sql("SELECT video_id FROM saved_videos WHERE user_id=:user AND video_id=:cursor")
                    .param("user", user).param("cursor", cursor.toString()).query(String.class).optional()
                    .orElseThrow(() -> new ResponseStatusException(HttpStatus.BAD_REQUEST, "Invalid saved clips cursor."));
            boundary = """
                    AND (created_at,video_id) < (SELECT b.created_at,b.video_id FROM saved_videos b
                        WHERE b.user_id=:user AND b.video_id=:cursor)
                    """;
        }
        var query = jdbc.sql("SELECT video_id FROM saved_videos WHERE user_id=:user " + boundary
                + " ORDER BY created_at DESC,video_id DESC LIMIT :limit").param("user", user).param("limit", limit + 1);
        if (cursor != null) query.param("cursor", cursor.toString());
        List<String> rows = query.query(String.class).list();
        String next = rows.size() > limit ? rows.get(limit - 1) : null;
        var items = rows.stream().limit(limit).map(id -> new Item(id, "/api/media/" + id + "/thumbnail.jpg")).toList();
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(new Page(items, next));
    }

    record State(boolean saved) {}
    record Item(String id, String thumbnailUrl) {}
    record Page(List<Item> items, String nextCursor) {}
}
