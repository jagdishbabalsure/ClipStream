package com.clipstream.engagement;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.rabbitmq.client.Channel;
import java.io.IOException;
import java.util.UUID;
import org.springframework.amqp.core.*;
import org.springframework.amqp.rabbit.annotation.RabbitListener;
import org.springframework.amqp.support.AmqpHeaders;
import org.springframework.context.annotation.Bean;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.messaging.handler.annotation.Header;
import org.springframework.stereotype.Component;

@Component
class PublicationConsumer {
    private static final String QUEUE = "clipstream.engagement.video";
    private final JdbcClient jdbc;
    private final ObjectMapper json;

    PublicationConsumer(JdbcClient jdbc, ObjectMapper json) {
        this.jdbc = jdbc;
        this.json = json;
    }

    @Bean
    static Declarables engagementVideoBindings() {
        var exchange = new TopicExchange("clipstream.events", true, false);
        var queue = QueueBuilder.durable(QUEUE).build();
        return new Declarables(exchange, queue, BindingBuilder.bind(queue).to(exchange).with("video.published"));
    }

    @RabbitListener(queues = QUEUE)
    void receive(byte[] message, Channel channel, @Header(AmqpHeaders.DELIVERY_TAG) long tag) throws IOException {
        String creator;
        String video;
        try {
            var event = json.readTree(message);
            if (event == null || !"video.published".equals(event.path("eventType").asText())) {
                channel.basicReject(tag, false);
                return;
            }
            var payload = event.path("payload");
            video = UUID.fromString(payload.path("videoId").asText()).toString();
            creator = UUID.fromString(payload.path("creatorId").asText()).toString();
        } catch (com.fasterxml.jackson.core.JsonProcessingException | IllegalArgumentException exception) {
            channel.basicReject(tag, false);
            return;
        }
        try {
            jdbc.sql("""
                    INSERT INTO engagement_videos (id,creator_id) VALUES (:video,:creator)
                    ON DUPLICATE KEY UPDATE id=engagement_videos.id
                    """).param("video", video).param("creator", creator).update();
        } catch (RuntimeException exception) {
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
}
