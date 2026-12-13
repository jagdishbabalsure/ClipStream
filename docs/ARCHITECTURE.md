# ClipStream architecture

## Runtime and request routing

```mermaid
flowchart LR
    B[Browser] --> N[Nginx and React]
    N -->|API and HLS requests| G[Spring Cloud Gateway]
    G --> U[User]
    G --> V[Video]
    G --> F[Feed]
    G --> E[Engagement]
    G --> A[Analytics]
    U --> DB[(MySQL)]
    V --> DB
    F --> DB
    E --> DB
    A --> DB
    U --> K[(Signing keys)]
    V --> M[(Media volume)]
    V -->|Jobs and lifecycle events| Q[RabbitMQ]
    Q -->|Transcode jobs| V
    Q -->|Publication and visibility| F
    Q -->|Publication and visibility| E
```

Nginx serves the single-page application and proxies requests to the gateway on the same origin. The gateway routes API requests to internal Spring services. Each stateful service owns its own MySQL schema and Flyway migrations. The Video service owns media paths and runs the transcode worker. Redis is provisioned as an infrastructure dependency. The current latest and search queries use the Feed service’s MySQL projection.

| Owner | Responsibility | Main records |
| --- | --- | --- |
| User | Identity, sessions, profiles, follows, admin account actions | Users, profiles, interests, follows, refresh families and tokens |
| Video | Uploads, processing, media, reports, visibility | Videos, processing jobs, renditions, reports, moderation actions, and outbox |
| Feed | Search and chronological feed | Published clips, clip visibility, and processed event IDs |
| Engagement | Likes, comments, and saves | Engagement video projection, likes, comments, and saved clips |
| Analytics | Service and schema foundation | See [implementation status](PROGRESS.md) for dashboard scope |

## Recommendation history

See the [For You guide](RECOMMENDATIONS.md) for the data flow, ranking signals, and steps to verify cross-device behavior.

Engagement stores signed-in watch progress in MySQL by account and clip. It combines recent watch records with the account’s existing likes and saves and obtains clip topics from the Feed service over the internal network. The Home feed ranks candidates using those signals and the member’s profile interests. Watch updates are safe to replay, and the signed-in account must match the requested history. Guest viewing signals stay in the current browser tab.

## Upload to playback

```mermaid
sequenceDiagram
    actor Creator
    participant Web as React or API client
    participant Video as Video service
    participant Files as Media volume
    participant Broker as RabbitMQ
    participant Worker as FFmpeg worker
    participant Feed as Feed service

    Creator->>Web: Select source and post
    Web->>Video: Authenticated multipart upload
    Video->>Video: Validate source
    Video->>Files: Store original
    Video->>Video: Commit job and processing request to MySQL
    Video-->>Web: 202 Accepted with job
    Video->>Broker: Publish durable processing job
    Broker->>Worker: Deliver job
    Worker->>Files: Write thumbnail, playlists and segments
    Worker->>Video: Persist renditions and publication event
    Video->>Broker: Deliver publication from outbox
    Broker->>Feed: Project clip into latest and search
    Web->>Feed: Request clips
    Web->>Video: Fetch HLS master, variants and segments
    Video->>Files: Read public rendition
    Video-->>Web: Return media
```

Gateway hops are omitted for readability. The Video service probes the source, validates constraints, and stores the accepted original. Its worker generates HLS media with MPEG-TS segments and a JPEG thumbnail. The standard rendition ladder includes 360p, 480p, 720p, and 1080p. Source dimensions determine which ladder entries are eligible. Browser playback uses hls.js where supported and native HLS where available.

Processing job and lifecycle messages use durable messaging. The Video outbox keeps undelivered lifecycle events eligible for retry. The feed applies lifecycle events to its projection using event IDs and tracks clip visibility. Feed visibility is eventually consistent with the Video service. The media controller checks visibility when serving public assets.

## Sign-in and protected actions

```mermaid
sequenceDiagram
    participant B as Browser
    participant G as Gateway
    participant U as User service
    participant S as Protected service
    B->>G: Sign in with credentials
    G->>U: Forward sign-in
    U-->>B: Access token and HttpOnly refresh cookie
    B->>G: Request with bearer access token
    G->>S: Route authenticated request
    S-->>B: Response after ownership or role check
    B->>G: Refresh with session cookie
    G->>U: Forward refresh
    U-->>B: New access token and rotated refresh cookie
```

User signs access tokens with RS256 and exposes public verification keys internally. The gateway and services enforce the configured authentication and authorization rules. Refresh and logout check the browser origin. The refresh cookie uses SameSite Strict. Set the Secure flag when serving ClipStream over HTTPS.

## Data relationships

```mermaid
erDiagram
    USERS ||--|| PROFILES : owns
    USERS ||--o{ REFRESH_FAMILIES : starts
    REFRESH_FAMILIES ||--o{ REFRESH_TOKENS : rotates
    USERS ||--o{ FOLLOWS : follows
    USERS ||--o{ VIDEOS : creates
    VIDEOS ||--o{ PROCESSING_JOBS : processes
    VIDEOS ||--o{ VIDEO_RENDITIONS : generates
    VIDEOS ||--o{ VIDEO_REPORTS : receives
    VIDEOS ||--o| PUBLISHED_CLIPS : projects
    VIDEOS ||--o{ COMMENTS : receives
    VIDEOS ||--o{ LIKES : receives
    VIDEOS ||--o{ SAVED_VIDEOS : appears_in
```

This is a logical product diagram. Relationships across service boundaries use identifiers and projections. See the [identity schema reference](database/IDENTITY.md) and service Flyway migrations for physical constraints.
