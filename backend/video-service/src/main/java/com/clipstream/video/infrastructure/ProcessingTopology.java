package com.clipstream.video.infrastructure;

import org.springframework.amqp.core.BindingBuilder;
import org.springframework.amqp.core.Declarables;
import org.springframework.amqp.core.QueueBuilder;
import org.springframework.amqp.core.TopicExchange;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

@Configuration(proxyBeanMethods = false)
public class ProcessingTopology {

    public static final String EVENTS_EXCHANGE = "clipstream.events";
    public static final String PROCESSING_QUEUE = "clipstream.video.processing";
    public static final String PROCESSING_REQUESTED = "video.processing.requested";

    @Bean
    Declarables processingBindings() {
        var events = new TopicExchange(EVENTS_EXCHANGE, true, false);
        var dead = new TopicExchange("clipstream.dead", true, false);
        var rejected = QueueBuilder.durable("clipstream.video.processing.dead").build();
        var processing = QueueBuilder.durable(PROCESSING_QUEUE)
                .deadLetterExchange(dead.getName())
                .deadLetterRoutingKey(PROCESSING_REQUESTED)
                .build();
        var bindings = new java.util.ArrayList<org.springframework.amqp.core.Declarable>(java.util.List.of(events, dead, rejected, processing,
                BindingBuilder.bind(processing).to(events).with(PROCESSING_REQUESTED),
                BindingBuilder.bind(rejected).to(dead).with(PROCESSING_REQUESTED)));
        for (String service : java.util.List.of("feed", "engagement", "analytics")) {
            var queue = QueueBuilder.durable("clipstream." + service + ".video").build();
            bindings.add(queue);
            bindings.add(BindingBuilder.bind(queue).to(events).with("video.published"));
        }
        return new Declarables(bindings);
    }
}
