package com.clipstream.video.infrastructure;

import java.nio.charset.StandardCharsets;
import java.util.concurrent.TimeUnit;
import org.springframework.amqp.core.MessageBuilder;
import org.springframework.amqp.core.MessageDeliveryMode;
import org.springframework.amqp.rabbit.connection.CorrelationData;
import org.springframework.amqp.rabbit.core.RabbitTemplate;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.scheduling.annotation.EnableScheduling;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionTemplate;

@Component
@EnableScheduling
class ProcessingOutbox {
    private final JdbcClient jdbc;
    private final TransactionTemplate tx;
    private final RabbitTemplate rabbit;

    ProcessingOutbox(JdbcClient jdbc, TransactionTemplate tx, RabbitTemplate rabbit) {
        this.jdbc = jdbc;
        this.tx = tx;
        this.rabbit = rabbit;
    }

    @Scheduled(fixedDelay = 1000)
    void dispatch() {
        tx.executeWithoutResult(transaction -> jdbc.sql("""
                SELECT event_id, event_type, payload, attempts FROM outbox_events
                WHERE published_at IS NULL AND next_attempt_at <= CURRENT_TIMESTAMP(6)
                ORDER BY next_attempt_at, created_at LIMIT 1 FOR UPDATE SKIP LOCKED
                """).query(Event.class).optional().ifPresent(this::publish));
    }

    private void publish(Event event) {
        var correlation = new CorrelationData(event.eventId());
        var message = MessageBuilder.withBody(event.payload().getBytes(StandardCharsets.UTF_8))
                .setContentType("application/json").setDeliveryMode(MessageDeliveryMode.PERSISTENT)
                .setMessageId(event.eventId()).build();
        try {
            rabbit.send(ProcessingTopology.EVENTS_EXCHANGE, event.eventType(), message, correlation);
            if (correlation.getFuture().get(4, TimeUnit.SECONDS).isAck() && correlation.getReturned() == null) {
                jdbc.sql("UPDATE outbox_events SET published_at = CURRENT_TIMESTAMP(6) WHERE event_id = :id")
                        .param("id", event.eventId()).update();
                return;
            }
        } catch (InterruptedException exception) {
            Thread.currentThread().interrupt();
        } catch (org.springframework.amqp.AmqpException | java.util.concurrent.ExecutionException |
                 java.util.concurrent.TimeoutException exception) {
            // The durable outbox record remains eligible for redelivery.
        }
        int delay = 1 << Math.min(event.attempts(), 6);
        jdbc.sql("""
                UPDATE outbox_events SET attempts = attempts + 1,
                    next_attempt_at = TIMESTAMPADD(SECOND, :delay, CURRENT_TIMESTAMP(6)) WHERE event_id = :id
                """).param("delay", delay).param("id", event.eventId()).update();
    }

    record Event(String eventId, String eventType, String payload, int attempts) {}
}
