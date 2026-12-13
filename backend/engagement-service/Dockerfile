FROM eclipse-temurin:21-jdk-jammy@sha256:d8f38a1b0dd10ea48bfdd161614157d29ef6154ca86371446dcd54cadcda8faf AS build
WORKDIR /build
COPY backend/ .
RUN --mount=type=cache,target=/root/.m2 sh ./mvnw -B package -DskipTests

FROM eclipse-temurin:21-jre-jammy@sha256:a1f290685211bdddc1bae17d9de360807e6e2c21db84111d9420416786905e9c
RUN apt-get update && apt-get install -y --no-install-recommends curl \
    && rm -rf /var/lib/apt/lists/* \
    && useradd --system --uid 10001 --create-home clipstream \
    && install -d -o clipstream -g clipstream /srv/clipstream/media
WORKDIR /app
COPY --from=build /build/engagement-service/target/engagement-service-*.jar app.jar
USER clipstream
ENTRYPOINT ["java", "-jar", "app.jar"]
