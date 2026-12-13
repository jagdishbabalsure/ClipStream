package com.clipstream.feed;

import java.util.List;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@RestController
class RecommendationTopics {
    private final JdbcClient jdbc;

    RecommendationTopics(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    @PostMapping("/internal/recommendation-topics")
    List<Topic> topics(@RequestBody List<UUID> ids) {
        if (ids.size() > 150 || ids.contains(null)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Invalid clip IDs.");
        }
        if (ids.isEmpty()) return List.of();
        return jdbc.sql("""
                SELECT p.id, p.creator_id, p.category FROM published_clips p
                WHERE p.id IN (:ids)
                  AND NOT EXISTS (SELECT 1 FROM clip_visibility v WHERE v.id=p.id AND v.removed)
                """).param("ids", ids.stream().map(UUID::toString).toList())
                .query(Topic.class).list();
    }

    record Topic(String id, String creatorId, String category) {}
}
