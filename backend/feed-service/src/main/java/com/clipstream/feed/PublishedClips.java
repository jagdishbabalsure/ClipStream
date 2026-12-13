package com.clipstream.feed;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.rabbitmq.client.Channel;
import java.io.IOException;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.format.DateTimeParseException;
import java.util.UUID;
import org.springframework.amqp.rabbit.annotation.RabbitListener;
import org.springframework.amqp.support.AmqpHeaders;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.messaging.handler.annotation.Header;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionTemplate;

@Component
class PublishedClips {
    private final JdbcClient jdbc;
    private final TransactionTemplate tx;
    private final ObjectMapper json;

    PublishedClips(JdbcClient jdbc, TransactionTemplate tx, ObjectMapper json) {
        this.jdbc = jdbc;
        this.tx = tx;
        this.json = json;
    }

    @RabbitListener(queues = "clipstream.feed.video")
    void receive(byte[] message, Channel channel, @Header(AmqpHeaders.DELIVERY_TAG) long tag) throws IOException {
        var event = json.readTree(message);
        if (event != null && "video.visibility.changed".equals(event.path("eventType").asText())) {
            var payload = event.path("payload");
            if (!payload.path("removed").isBoolean() || event.path("aggregateVersion").asLong() < 3) {
                channel.basicReject(tag, false);
                return;
            }
            String id;
            try {
                id = UUID.fromString(payload.path("videoId").asText()).toString();
            } catch (IllegalArgumentException exception) {
                channel.basicReject(tag, false);
                return;
            }
            try {
                jdbc.sql("""
                        INSERT INTO clip_visibility (id,removed,version) VALUES (:id,:removed,:version) AS incoming
                        ON DUPLICATE KEY UPDATE
                            removed=IF(incoming.version>clip_visibility.version,incoming.removed,clip_visibility.removed),
                            version=GREATEST(incoming.version,clip_visibility.version)
                        """).param("id", id).param("removed", payload.path("removed").asBoolean())
                        .param("version", event.path("aggregateVersion").asLong()).update();
            } catch (RuntimeException exception) {
                channel.basicNack(tag, false, true);
                return;
            }
            channel.basicAck(tag, false);
            return;
        }
        Clip clip;
        try {
            clip = parse(message);
        } catch (IOException | IllegalArgumentException | DateTimeParseException exception) {
            channel.basicReject(tag, false);
            return;
        }
        try {
            tx.executeWithoutResult(transaction -> jdbc.sql("""
                    INSERT INTO published_clips (id,creator_id,caption,category,duration_ms,published_at,version,hashtags)
                    VALUES (:id,:creator,:caption,:category,:duration,:published,:version,:hashtags) AS incoming
                    ON DUPLICATE KEY UPDATE
                      caption = IF(incoming.version > published_clips.version, incoming.caption, published_clips.caption),
                      category = IF(incoming.version > published_clips.version, incoming.category, published_clips.category),
                      duration_ms = IF(incoming.version > published_clips.version, incoming.duration_ms, published_clips.duration_ms),
                      hashtags = IF(incoming.version >= published_clips.version, incoming.hashtags, published_clips.hashtags),
                      version = GREATEST(published_clips.version, incoming.version)
                    """).param("id", clip.id()).param("creator", clip.creatorId()).param("caption", clip.caption())
                    .param("hashtags", clip.hashtags()).param("category", clip.category()).param("duration", clip.durationMs())
                    .param("published", Timestamp.from(clip.publishedAt())).param("version", clip.version()).update());
        } catch (RuntimeException exception) {
            // Pause the consumer briefly before returning the durable event for redelivery.
            try {
                Thread.sleep(1000);
            } catch (InterruptedException interrupted) {
                Thread.currentThread().interrupt();
            }
            channel.basicNack(tag, false, true);
            return;
        }
        channel.basicAck(tag, false);
    }

    private Clip parse(byte[] message) throws IOException {
        var event = json.readTree(message);
        var payload = event.path("payload");
        String id = UUID.fromString(payload.path("videoId").asText()).toString();
        String creator = UUID.fromString(payload.path("creatorId").asText()).toString();
        String caption = payload.path("caption").asText();
        String category = payload.path("category").asText();
        long duration = payload.path("durationMs").asLong();
        long version = event.path("aggregateVersion").asLong();
        if (!"video.published".equals(event.path("eventType").asText()) || duration <= 0 ||
                version <= 0 || category.isBlank() || category.length() > 40 || caption.length() > 400) {
            throw new IllegalArgumentException("Invalid publication");
        }
        return new Clip(id, creator, caption, category, duration,
                Instant.parse(event.path("occurredAt").asText()), version,
                payload.path("hashtags").isArray() ? payload.path("hashtags").toString() : "[]");
    }

    private record Clip(String id, String creatorId, String caption, String category,
                        long durationMs, Instant publishedAt, long version, String hashtags) {}
}
