package com.clipstream.video.controller;

import java.util.List;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/videos/admin")
class AdminVideos {
    private final JdbcClient jdbc;
    private final TransactionTemplate tx;

    AdminVideos(JdbcClient jdbc, TransactionTemplate tx) {
        this.jdbc = jdbc;
        this.tx = tx;
    }

    @GetMapping("/jobs")
    List<Job> jobs(@RequestParam(defaultValue = "") String q, @RequestParam(required = false) UUID after, @RequestParam(defaultValue = "") String jobState) {
        return jdbc.sql("""
                SELECT v.id,v.caption,v.creator_id,j.status,j.progress,j.attempt,j.error_code,
                       (v.removed_at IS NOT NULL) AS removed
                FROM videos v JOIN processing_jobs j ON j.video_id=v.id
                WHERE (:q='' OR LOCATE(:q,v.caption)>0 OR v.id=:q OR v.creator_id=:q OR j.id=:q OR j.status=:q OR LOCATE(:q,v.category)>0)
                  AND (:state='' OR (:state='REMOVED' AND v.removed_at IS NOT NULL)
                       OR (j.status=:state AND v.removed_at IS NULL))
                  AND (:after IS NULL OR (v.created_at,v.id) < (SELECT created_at,id FROM videos WHERE id=:after))
                ORDER BY v.created_at DESC,v.id DESC LIMIT 50
                """).param("q", q.strip()).param("state", jobState).param("after", after == null ? null : after.toString(), java.sql.Types.VARCHAR).query(Job.class).list();
    }

    @PatchMapping("/videos/{id}/visibility")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void visibility(@PathVariable UUID id, @RequestBody Decision decision, @AuthenticationPrincipal Jwt actor) {
        String reason = decision.reason() == null ? "" : decision.reason().strip();
        if (decision.removed() == null || reason.isEmpty() || reason.length() > 400) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "A moderation reason is required.");
        }
        tx.executeWithoutResult(status -> {
            String video = id.toString();
            var existing = jdbc.sql("""
                    SELECT (removed_at IS NOT NULL) FROM videos
                    WHERE id=:id AND published_at IS NOT NULL FOR UPDATE
                    """).param("id", video).query(Boolean.class).optional()
                    .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Published clip not found."));
            if (existing.equals(decision.removed())) return;
            String sql = decision.removed() ? "UPDATE videos SET removed_at=CURRENT_TIMESTAMP(6) WHERE id=:id"
                    : "UPDATE videos SET removed_at=NULL WHERE id=:id";
            jdbc.sql(sql).param("id", video).update();
            jdbc.sql("""
                    INSERT INTO video_moderation_actions (id,video_id,actor_id,action,reason)
                    VALUES (:actionId,:video,:actor,:action,:reason)
                    """).param("actionId", UUID.randomUUID().toString()).param("video", video)
                    .param("actor", actor.getSubject()).param("action", decision.removed() ? "REMOVE" : "RESTORE")
                    .param("reason", reason).update();
            String event = UUID.randomUUID().toString();
            jdbc.sql("""
                    INSERT INTO outbox_events (event_id,event_type,aggregate_id,aggregate_version,payload)
                    SELECT :event,'video.visibility.changed',v.id,2+COUNT(a.id),
                        JSON_OBJECT('eventId',:event,'eventType','video.visibility.changed','aggregateId',v.id,
                            'aggregateVersion',2+COUNT(a.id),'payload',JSON_OBJECT('videoId',v.id,
                            'removed',IF(:removed,CAST('true' AS JSON),CAST('false' AS JSON))))
                    FROM videos v JOIN video_moderation_actions a ON a.video_id=v.id
                    WHERE v.id=:id GROUP BY v.id
                    """).param("event", event).param("id", video).param("removed", decision.removed()).update();
        });
    }

    record Decision(Boolean removed, String reason) {}
    record Job(String id, String caption, String creatorId, String status, int progress, int attempt,
               String errorCode, boolean removed) {}
}
