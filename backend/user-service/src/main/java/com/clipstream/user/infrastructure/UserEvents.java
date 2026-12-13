package com.clipstream.user.infrastructure;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.time.Instant;
import java.util.Map;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

@Component
public class UserEvents {
    private final JdbcClient jdbc;
    private final ObjectMapper json;

    public UserEvents(JdbcClient jdbc, ObjectMapper json) {
        this.jdbc = jdbc;
        this.json = json;
    }

    public void append(String type, String userId, long version, UUID correlationId, Map<String, ?> payload) {
        String eventId = UUID.randomUUID().toString();
        var event = Map.of("eventId", eventId, "eventType", type, "version", 1,
                "occurredAt", Instant.now().toString(), "source", "user-service",
                "aggregateId", userId, "aggregateVersion", version, "correlationId", correlationId,
                "payload", payload);
        try {
            jdbc.sql("""
                    INSERT INTO outbox_events (event_id, event_type, aggregate_id, aggregate_version, payload)
                    VALUES (:id, :type, :userId, :version, :payload)
                    """).param("id", eventId).param("type", type).param("userId", userId)
                    .param("version", version).param("payload", json.writeValueAsString(event)).update();
        } catch (JsonProcessingException exception) {
            throw new IllegalStateException("Could not serialize user event", exception);
        }
    }
}
