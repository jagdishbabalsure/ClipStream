package com.clipstream.engagement;

import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/engagement")
class Comments {
    private final JdbcClient jdbc;
    private final TransactionTemplate tx;

    Comments(JdbcClient jdbc, TransactionTemplate tx) {
        this.jdbc = jdbc;
        this.tx = tx;
    }

    @GetMapping("/videos/{id}/comments")
    ResponseEntity<Page> list(@PathVariable UUID id, @RequestParam(required = false) UUID cursor,
                              @RequestParam(defaultValue = "20") int limit, @AuthenticationPrincipal Jwt viewer) {
        if (limit < 1 || limit > 30) throw error(HttpStatus.BAD_REQUEST, "Choose a page size between 1 and 30.");
        requireVideo(id, false);
        var sql = new StringBuilder("""
                SELECT c.id,c.body,c.created_at,c.user_id FROM comments c
                WHERE c.video_id=:video AND c.deleted_at IS NULL
                """);
        if (cursor != null) {
            jdbc.sql("SELECT id FROM comments WHERE video_id=:video AND id=:cursor")
                    .param("video", id.toString()).param("cursor", cursor.toString())
                    .query(String.class).optional().orElseThrow(() -> error(HttpStatus.BAD_REQUEST, "Invalid comment cursor."));
            sql.append("""
                    AND (c.created_at,c.id) < (SELECT b.created_at,b.id FROM comments b WHERE b.id=:cursor)
                    """);
        }
        sql.append(" ORDER BY c.created_at DESC,c.id DESC LIMIT :size");
        var query = jdbc.sql(sql.toString()).param("video", id.toString()).param("size", limit + 1);
        if (cursor != null) query.param("cursor", cursor.toString());
        var rows = query.query((rs, row) -> new Comment(rs.getString("id"), rs.getString("body"),
                rs.getTimestamp("created_at").toInstant(), canDelete(viewer, rs.getString("user_id")))).list();
        String next = rows.size() > limit ? rows.get(limit - 1).id() : null;
        return ResponseEntity.ok().cacheControl(CacheControl.noStore())
                .body(new Page(List.copyOf(rows.subList(0, Math.min(rows.size(), limit))), next));
    }

    @PostMapping("/videos/{id}/comments")
    @ResponseStatus(HttpStatus.CREATED)
    Comment post(@PathVariable UUID id, @RequestBody NewComment input, @AuthenticationPrincipal Jwt viewer) {
        String body = input.body() == null ? "" : input.body().strip();
        if (body.isEmpty() || body.length() > 500) throw error(HttpStatus.BAD_REQUEST, "Enter a comment of up to 500 characters.");

        return tx.execute(status -> {
            requireVideo(id, true);
            long recent = jdbc.sql("""
                    SELECT COUNT(*) FROM comments WHERE video_id=:video AND user_id=:user
                        AND created_at > TIMESTAMPADD(MINUTE,-1,CURRENT_TIMESTAMP(6))
                    """).param("video", id.toString()).param("user", viewer.getSubject()).query(Long.class).single();
            if (recent >= 5) throw error(HttpStatus.TOO_MANY_REQUESTS, "Wait before posting another comment.");
            String comment = UUID.randomUUID().toString();
            jdbc.sql("INSERT INTO comments (id,video_id,user_id,body) VALUES (:id,:video,:user,:body)")
                    .param("id", comment).param("video", id.toString())
                    .param("user", viewer.getSubject()).param("body", body).update();
            return jdbc.sql("SELECT created_at FROM comments WHERE id=:id").param("id", comment)
                    .query((rs, row) -> new Comment(comment, body, rs.getTimestamp("created_at").toInstant(), true)).single();
        });
    }

    @DeleteMapping("/comments/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void delete(@PathVariable UUID id, @AuthenticationPrincipal Jwt viewer) {
        tx.executeWithoutResult(status -> {
            String owner = jdbc.sql("SELECT user_id FROM comments WHERE id=:id FOR UPDATE").param("id", id.toString())
                    .query(String.class).optional().orElseThrow(() -> error(HttpStatus.NOT_FOUND, "Comment not found."));
            if (!canDelete(viewer, owner)) throw error(HttpStatus.FORBIDDEN, "You cannot delete this comment.");
            jdbc.sql("UPDATE comments SET deleted_at=CURRENT_TIMESTAMP(6) WHERE id=:id AND deleted_at IS NULL")
                    .param("id", id.toString()).update();
        });
    }

    private void requireVideo(UUID video, boolean lock) {
        String query = "SELECT id FROM engagement_videos WHERE id=:id";
        jdbc.sql(lock ? query + " FOR UPDATE" : query).param("id", video.toString()).query(String.class)
                .optional().orElseThrow(() -> error(HttpStatus.NOT_FOUND, "Published video not found."));
    }

    private static boolean canDelete(Jwt viewer, String owner) {
        return viewer != null && (owner.equals(viewer.getSubject()) || "ADMIN".equals(viewer.getClaimAsString("role")));
    }

    private static ResponseStatusException error(HttpStatus status, String detail) {
        return new ResponseStatusException(status, detail);
    }

    record NewComment(String body) {}
    record Comment(String id, String body, Instant createdAt, boolean canDelete) {}
    record Page(List<Comment> items, String nextCursor) {}
}
