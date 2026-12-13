package com.clipstream.gateway;

import java.time.Duration;
import org.springframework.cloud.gateway.config.HttpClientCustomizer;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

@Configuration(proxyBeanMethods = false)
class ContainerDnsConfiguration {
    @Bean
    HttpClientCustomizer containerDnsCache() {
        // A recreated Compose service can receive a different IP address.
        return client -> client.resolver(spec -> spec.cacheMaxTimeToLive(Duration.ofSeconds(5)));
    }
}
