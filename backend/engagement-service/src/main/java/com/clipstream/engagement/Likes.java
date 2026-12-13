package com.clipstream.engagement;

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
@RequestMapping("/api/engagement/videos/{id}/like")
class Likes {
    private final JdbcClient jdbc;
    private final TransactionTemplate tx;

    Likes(JdbcClient jdbc, TransactionTemplate tx) {
        this.jdbc = jdbc;
        this.tx = tx;
    }

    @GetMapping
    ResponseEntity<State> read(@PathVariable UUID id, @AuthenticationPrincipal Jwt viewer) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore())
                .body(state(id, viewer == null ? null : viewer.getSubject()));
    }

    @PutMapping
    State like(@PathVariable UUID id, @AuthenticationPrincipal Jwt viewer) {
        return change(id, viewer.getSubject(), true);
    }

    @DeleteMapping
    State unlike(@PathVariable UUID id, @AuthenticationPrincipal Jwt viewer) {
        return change(id, viewer.getSubject(), false);
    }

    private State change(UUID id, String user, boolean liked) {
        return tx.execute(status -> {
            String video = id.toString();
            jdbc.sql("SELECT id FROM engagement_videos WHERE id=:video FOR UPDATE").param("video", video)
                    .query(String.class).optional().orElseThrow(this::missing);
            boolean existing = state(id, user).liked();
            if (existing == liked) return state(id, user);
            String sql = liked ? "INSERT INTO likes (video_id,user_id) VALUES (:video,:user)"
                    : "DELETE FROM likes WHERE video_id=:video AND user_id=:user";
            jdbc.sql(sql).param("video", video).param("user", user).update();
            jdbc.sql("UPDATE engagement_videos SET like_count = like_count + :delta, version = version + 1 WHERE id=:video")
                    .param("delta", liked ? 1 : -1).param("video", video).update();
            appendEvent(video, user, liked ? "video.liked" : "video.unliked");
            return state(id, user);
        });
    }

    private State state(UUID id, String user) {
        return jdbc.sql("""
                SELECT v.like_count AS count, EXISTS(SELECT 1 FROM likes l WHERE l.video_id=v.id AND l.user_id=:user) AS liked
                FROM engagement_videos v WHERE v.id=:video
                """).param("user", user, java.sql.Types.VARCHAR).param("video", id.toString())
                .query(State.class).optional().orElseThrow(this::missing);
    }

    private void appendEvent(String video, String user, String type) {
        String event = UUID.randomUUID().toString();
        jdbc.sql("""
                INSERT INTO outbox_events (event_id,event_type,aggregate_id,aggregate_version,payload)
                SELECT :event,:type,id,version,
                    JSON_OBJECT('eventId', :event, 'eventType', :type, 'version', 1, 'source', 'engagement-service',
                        'occurredAt', DATE_FORMAT(UTC_TIMESTAMP(6), '%Y-%m-%dT%H:%i:%s.%fZ'),
                        'correlationId', :event, 'aggregateId', id, 'aggregateVersion', version,
                        'payload', JSON_OBJECT('videoId',id,'creatorId',creator_id,'actorId',:user,'count',like_count,'version',version))
                FROM engagement_videos WHERE id=:video
                """).param("event", event).param("type", type).param("user", user).param("video", video).update();
    }

    private ResponseStatusException missing() {
        return new ResponseStatusException(HttpStatus.NOT_FOUND, "Published video not found.");
    }

    record State(boolean liked, long count) {}
}
