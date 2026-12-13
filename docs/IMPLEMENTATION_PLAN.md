# Implementation plan

See the [project report](PROJECT_REPORT.md) for the current product and [implementation status](PROGRESS.md) for available features and remaining scope. Verification history is recorded in [test results](TEST_RESULTS.md).

| Phase | Deliverable | Evidence required |
|---|---|---|
| 0 Discovery | Host inventory, isolated repository, architecture and compatibility decisions | Record versions, ports, disk and blockers |
| 1 Design | Responsive clickable prototype, tokens, screen flows and states | Browser checks and user approval |
| 2 Infrastructure | Maven reactor, React workspace, Flyway schemas, Compose, MySQL, RabbitMQ, Redis and health checks | Valid Compose config and healthy startup |
| 3 Identity | Register, refresh rotation, login/logout, interests, profiles, follows and role checks | Real gateway sign-in and authorization tests |
| 4 Ingestion | Bounded multipart upload and FFprobe, persistent original, durable processing job and status | Valid upload, validation errors and restart recovery |
| 5 HLS | Trim, safe rendition ladder, aligned segments, thumbnail, measured bandwidth, publication and protected media routes | Actual playable streams and source matrix |
| 6 Vertical slice | React recording/upload and job polling, HLS.js player and native fallback | Upload-to-watch walkthrough and real ABR network trace |
| 7 Engagement | Likes, comments, saves, sharing and notifications | Concurrent idempotency and delivery evidence |
| 8 Feed | Projection-backed For You, Following and Trending, search, stable cursors, ranking and Redis cache | Ranking fixtures, duplicate-free pagination and fallback |
| 9 Analytics | Watch and QoE ingestion, deduplication, daily aggregation and dashboards | Real playback changes metrics, replay remains idempotent |
| 10 Moderation | Reporting, removal, user suspension and audit | Direct media denial, role enforcement and feed convergence |
| 11 Reliability | Confirmed outbox, DLQ, replay, recovery and failure isolation | Restart, broker failure and duplicate delivery tests |
| 12 Packaging | Persistent Compose bundle, reverse proxy, migrations, fixture seed, smoke and setup guides | Fresh start and restart persistence |
| 13 Evaluation | E2E, JMeter, accessibility, network throttling and two usability methods | Raw results and measured limits, human tests pending if volunteers are unavailable |
| 14 Product documentation | HLD/LLD, ER and sequence diagrams, API, event and deployment contracts, future architecture and demo | End-to-end rehearsal and traceability review |

The gateway owns routing and authentication enforcement, with no business database. User owns identity and the social graph. Video owns clip metadata, media, moderation reports and the FFmpeg worker. Feed owns discovery projections and Redis caching. Engagement owns interactions and notifications. Analytics owns watch sessions and QoE. Each service owns its MySQL schema and migrations. RabbitMQ distributes versioned events from transactional outboxes.

Define the ER models, public route and event contracts, and the media publication state machine before implementing their respective services. Use the upload-to-play path as the first integration milestone. Object storage, CDN and other large-scale infrastructure remain future architecture proposals.
