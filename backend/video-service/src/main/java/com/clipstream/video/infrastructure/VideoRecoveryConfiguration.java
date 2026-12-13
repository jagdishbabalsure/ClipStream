package com.clipstream.video.infrastructure;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.scheduling.concurrent.ThreadPoolTaskScheduler;

@Configuration(proxyBeanMethods = false)
class VideoRecoveryConfiguration {
    @Bean("videoRecoveryScheduler")
    ThreadPoolTaskScheduler recoveryScheduler() {
        return new ThreadPoolTaskScheduler();
    }

    @Bean("taskScheduler")
    ThreadPoolTaskScheduler applicationScheduler() {
        return new ThreadPoolTaskScheduler();
    }
}
