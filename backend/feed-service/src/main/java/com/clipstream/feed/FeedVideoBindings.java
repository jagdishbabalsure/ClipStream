package com.clipstream.feed;

import org.springframework.amqp.core.BindingBuilder;
import org.springframework.amqp.core.Declarables;
import org.springframework.amqp.core.QueueBuilder;
import org.springframework.amqp.core.TopicExchange;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

@Configuration(proxyBeanMethods = false)
class FeedVideoBindings {
    @Bean
    Declarables publishedVideoBindings() {
        var queue = QueueBuilder.durable("clipstream.feed.video").build();
        var exchange = new TopicExchange("clipstream.events", true, false);
        return new Declarables(queue, exchange, BindingBuilder.bind(queue).to(exchange).with("video.published"),
                BindingBuilder.bind(queue).to(exchange).with("video.visibility.changed"));
    }
}
