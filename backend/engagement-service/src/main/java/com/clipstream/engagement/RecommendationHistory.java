package com.clipstream.engagement;

import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Objects;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.ParameterizedTypeReference;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.client.RestClient;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/engagement/recommendations/{accountId}")
class RecommendationHistory {
    private static final int LIMIT = 150;
    private final JdbcClient jdbc;
    private final TransactionTemplate transactions;
    private final RestClient feed;

    RecommendationHistory(JdbcClient jdbc, TransactionTemplate transactions,
                          @Value("${FEED_SERVICE_URL:http://feed-service:8083}") String feedUrl) {
        this.jdbc = jdbc;
        this.transactions = transactions;
        var requests = new SimpleClientHttpRequestFactory();
        requests.setConnectTimeout(Duration.ofSeconds(1));
        requests.setReadTimeout(Duration.ofSeconds(2));
        this.feed = RestClient.builder().baseUrl(feedUrl).requestFactory(requests).build();
    }

    @GetMapping
    ResponseEntity<List<Signal>> read(@PathVariable UUID accountId, @AuthenticationPrincipal Jwt viewer) {
        String user = ownAccount(accountId, viewer);
        var rows = jdbc.sql("""
                SELECT id, MAX(progress) AS progress, MAX(liked) AS liked, MAX(saved) AS saved,
                       MAX(occurred_at) AS updated_at
                FROM (
                    SELECT video_id AS id, progress_percent AS progress, 0 AS liked, 0 AS saved, watched_at AS occurred_at
                    FROM recommendation_watches WHERE user_id=:user AND watched_at >= UTC_TIMESTAMP(6) - INTERVAL 30 DAY
                    UNION ALL
                    SELECT video_id, 0, 1, 0, created_at
                    FROM likes WHERE user_id=:user AND created_at >= UTC_TIMESTAMP(6) - INTERVAL 30 DAY
                    UNION ALL
                    SELECT video_id, 0, 0, 1, created_at
                    FROM saved_videos WHERE user_id=:user AND created_at >= UTC_TIMESTAMP(6) - INTERVAL 30 DAY
                ) signals
                GROUP BY id ORDER BY updated_at DESC, id DESC LIMIT :limit
                """).param("user", user).param("limit", LIMIT).query((row, index) -> new Row(
                        row.getString("id"), row.getInt("progress"), row.getBoolean("liked"), row.getBoolean("saved"),
                        row.getTimestamp("updated_at").toInstant())).list();

        if (rows.isEmpty()) return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(List.of());

        List<Topic> topics = feed.post().uri("/internal/recommendation-topics")
                .body(rows.stream().map(Row::id).toList()).retrieve()
                .body(new ParameterizedTypeReference<List<Topic>>() {});
        var byId = Objects.requireNonNull(topics).stream().collect(Collectors.toMap(Topic::id, Function.identity()));
        var signals = rows.stream().filter(row -> byId.containsKey(row.id())).map(row -> {
            Topic topic = byId.get(row.id());
            return new Signal(row.id(), topic.creatorId(), topic.category(), row.progress() / 100.0,
                    row.liked(), row.saved(), row.updatedAt().toEpochMilli());
        }).toList();
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(signals);
    }

    @PutMapping("/watches")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void watch(@PathVariable UUID accountId, @AuthenticationPrincipal Jwt viewer, @RequestBody List<Watch> watches) {
        String user = ownAccount(accountId, viewer);
        if (watches.size() > LIMIT || watches.stream().anyMatch(watch -> watch == null || watch.videoId() == null
                || watch.progressPercent() < 1 || watch.progressPercent() > 100)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Invalid watch history.");
        }
        Instant now = Instant.now();
        Instant oldest = now.minus(Duration.ofDays(30));
        // Acquire records in the same order across overlapping requests.
        var ordered = watches.stream().sorted(java.util.Comparator.comparing(Watch::videoId)).toList();
        transactions.executeWithoutResult(status -> {
            for (Watch watch : ordered) {
                Instant timestamp = watch.watchedAt() == null ? now : Instant.ofEpochMilli(watch.watchedAt());
                if (timestamp.isBefore(oldest)) continue;
                if (timestamp.isAfter(now)) timestamp = now;
                jdbc.sql("""
                        INSERT INTO recommendation_watches (user_id, video_id, progress_percent, watched_at)
                        SELECT :user, id, :progress, :time FROM engagement_videos WHERE id=:video
                        ON DUPLICATE KEY UPDATE
                            progress_percent=IF(GREATEST(watched_at, :time) - INTERVAL 30 DAY > LEAST(watched_at, :time),
                                IF(:time > watched_at, :progress, progress_percent), GREATEST(progress_percent, :progress)),
                            watched_at=GREATEST(watched_at, :time)
                        """).param("user", user).param("video", watch.videoId().toString())
                        .param("progress", watch.progressPercent()).param("time", java.sql.Timestamp.from(timestamp)).update();
            }
        });
    }

    private String ownAccount(UUID id, Jwt viewer) {
        if (!id.toString().equals(viewer.getSubject())) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Recommendation history is private.");
        }
        return viewer.getSubject();
    }

    record Watch(UUID videoId, int progressPercent, Long watchedAt) {}
    record Topic(String id, String creatorId, String category) {}
    record Row(String id, int progress, boolean liked, boolean saved, Instant updatedAt) {}
    record Signal(String id, String creatorId, String category, double watch,
                  boolean liked, boolean saved, long updatedAt) {}
}
